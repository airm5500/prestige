package job;

import java.lang.management.ManagementFactory;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.PostConstruct;
import javax.annotation.PreDestroy;
import javax.annotation.Resource;
import javax.annotation.security.PermitAll;
import javax.ejb.ConcurrencyManagement;
import javax.ejb.ConcurrencyManagementType;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.ejb.Startup;
import javax.ejb.TransactionManagement;
import javax.ejb.TransactionManagementType;
import javax.sql.DataSource;
import rest.service.impl.serveur.GardeJournal;
import rest.service.impl.serveur.JournalJour;

/**
 * Mesures cote serveur (etapes C3 et D du plan des sondes, 16/12) : gardien local de chaque Payara.
 * <ul>
 * <li>chaque minute, une ligne dans {@code logs/garde-AAAA-MM-JJ.log} ({@link GardeJournal}) : processeur, memoire,
 * disque, ramasse-miettes et reponse de la base par une connexion DEJA ouverte du pool. Aucune connexion TCP nouvelle
 * vers MariaDB (le releve TCP du surveillant en ouvrait 3 toutes les 2 min par poste, soit 30 000 lignes « Aborted
 * connection » par jour dans le journal de MariaDB de capitale) ;</li>
 * <li>demarrage et arret de l'application, pour les redemarrages du rapport du jour ;</li>
 * <li>a 00:20, rapport de la veille ({@link rest.service.impl.serveur.RapportJourService}).</li>
 * </ul>
 * Rien n'est ecrit en base. Le bean n'a ni verrou ni transaction du conteneur : une mesure bloquee par une coupure ne
 * retient pas la suivante, qui note la coupure.
 */
@Singleton
@Startup
@PermitAll
@ConcurrencyManagement(ConcurrencyManagementType.BEAN)
@TransactionManagement(TransactionManagementType.BEAN)
public class GardeMachine {

    private static final Logger LOG = Logger.getLogger(GardeMachine.class.getName());

    @Resource(lookup = "jdbc/__laborex_pool")
    private DataSource dataSource;
    @EJB
    private rest.service.impl.serveur.RapportJourService rapports;

    private final AtomicBoolean enCours = new AtomicBoolean();
    private volatile ExecutorService appels;
    private volatile Future<Double> appelBase;
    private volatile LocalDate dernierePurge;

    @PostConstruct
    public void demarrage() {
        appels = Executors.newSingleThreadExecutor(r -> {
            Thread t = new Thread(r, "garde-machine-base");
            t.setDaemon(true);
            return t;
        });
        ecrire(GardeJournal.demarrage(LocalDateTime.now(), ManagementFactory.getRuntimeMXBean().getUptime())
                .toString());
    }

    @PreDestroy
    public void arret() {
        ecrire(GardeJournal.arret(LocalDateTime.now()).toString());
        ExecutorService e = appels;
        if (e != null) {
            e.shutdownNow();
        }
    }

    @Schedule(hour = "*", minute = "*", persistent = false)
    public void minute() {
        /* hors de Payara (tests), le journal irait dans le dossier courant : aucune mesure */
        if (System.getProperty("com.sun.aas.instanceRoot") == null || !enCours.compareAndSet(false, true)) {
            return;
        }
        try {
            LocalDateTime maintenant = LocalDateTime.now();
            Path dossier = JournalJour.dossier();
            rest.service.impl.serveur.ServeurVieService.Mesure m = rest.service.impl.serveur.MesureServeur.releve();
            long[] gc = GardeJournal.gcDepuisPrecedent();
            Double disque = GardeJournal.ecritureDisqueMs(dossier);
            Long libre = GardeJournal.disqueLibreMo(dossier);
            String[] raison = new String[1];
            Double base = allerRetourBase(raison);
            ecrire(GardeJournal.mesure(maintenant, m, libre, disque, base, raison[0], gc[0], gc[1]).toString());
            purger(dossier, maintenant.toLocalDate());
        } catch (Exception e) {
            LOG.log(Level.FINE, "garde machine", e);
        } finally {
            enCours.set(false);
        }
    }

    /** Rapport de la veille, produit chaque nuit hors ouverture. */
    @Schedule(hour = "0", minute = "20", persistent = false)
    public void rapportDeLaVeille() {
        try {
            if (rapports != null) {
                rapports.produireEtGarder(LocalDate.now().minusDays(1));
            }
        } catch (Exception e) {
            LOG.log(Level.INFO, "rapport du jour non produit : {0}", e.getClass().getSimpleName());
        }
    }

    /**
     * SELECT 1 par le pool, borne a {@link GardeJournal#DELAI_BASE_MS} ; null sans reponse (raison[0] dit pourquoi). Un
     * appel encore bloque par une coupure n'est pas relance : la minute est notee coupure.
     */
    Double allerRetourBase(String[] raison) {
        Future<Double> precedent = appelBase;
        if (precedent != null && !precedent.isDone()) {
            raison[0] = "appel precedent bloque";
            return null;
        }
        if (dataSource == null || appels == null) {
            raison[0] = "pool absent";
            return null;
        }
        Future<Double> f = appels.submit(() -> {
            try (Connection c = dataSource.getConnection(); Statement s = c.createStatement()) {
                s.setQueryTimeout((int) (GardeJournal.DELAI_BASE_MS / 1000));
                long t0 = System.nanoTime();
                try (ResultSet r = s.executeQuery("SELECT 1")) {
                    r.next();
                }
                return (System.nanoTime() - t0) / 1_000_000.0;
            }
        });
        appelBase = f;
        try {
            return f.get(GardeJournal.DELAI_BASE_MS, TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            raison[0] = "pas de reponse en " + (GardeJournal.DELAI_BASE_MS / 1000) + " s";
            return null;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            raison[0] = "interrompu";
            return null;
        } catch (Exception e) {
            raison[0] = rest.service.impl.JournalBaseInjoignable.baseInjoignable(e) ? "base injoignable" : "erreur";
            return null;
        }
    }

    private void purger(Path dossier, LocalDate jour) {
        if (!jour.equals(dernierePurge)) {
            dernierePurge = jour;
            JournalJour.purger(dossier, GardeJournal.PREFIXE, jour, JournalJour.JOURS_GARDES);
        }
    }

    private static void ecrire(String ligne) {
        try {
            JournalJour.ecrire(JournalJour.dossier(), GardeJournal.PREFIXE, LocalDate.now(), ligne);
        } catch (Exception e) {
            LOG.log(Level.FINE, "garde machine : ecriture", e);
        }
    }
}
