package job;

import java.time.LocalDate;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.security.PermitAll;
import javax.ejb.Asynchronous;
import javax.ejb.ConcurrencyManagement;
import javax.ejb.ConcurrencyManagementType;
import javax.ejb.EJB;
import javax.ejb.Singleton;
import rest.service.SupportEventService;
import rest.service.impl.VenteSaisieService;
import util.vente.ControleChaine;
import util.vente.NettoyageJournal;

/**
 * Nettoyage du journal des ventes en saisie au changement de jour (demande du 29/11) : les lignes des ventes validées
 * sans incident, de TOUS les jours passés non encore traités, sont retirées ; la chaîne d'empreintes est rescellée
 * (util.vente.NettoyageJournal).
 *
 * <p>
 * Lancé par le traitement de nuit des ventes en attente (00:10) et, serveur éteint à cette heure-là, par son rattrapage
 * au démarrage (SupportNightlyCatchUp). Tâche de fond : par paquets de {@link #TAILLE} lignes, chacun dans sa
 * transaction et sous le verrou d'écriture du journal, avec une courte pause entre deux paquets ; la connexion et les
 * ventes ne l'attendent jamais plus que la durée d'un paquet. Plafond de {@link #PLAFOND} paquets par passage ; le
 * reste est repris au passage suivant.
 * </p>
 * Une chaîne rompue (ligne retouchée en base) arrête le nettoyage avant toute écriture et est signalée au Centre de
 * support.
 */
@Singleton
@PermitAll
@ConcurrencyManagement(ConcurrencyManagementType.BEAN)
public class JournalSaisieNettoyage {

    private static final Logger LOG = Logger.getLogger(JournalSaisieNettoyage.class.getName());

    public static final String CODE_JOB = "NETTOYAGE_JOURNAL_SAISIE";
    static final int TAILLE = 2000;
    static final int PLAFOND = 1000;
    static final long PAUSE_MS = 50;
    /** Contrôle avant le passage : morceaux de lignes, chacun sous le verrou de lecture, et courte pause. */
    static final int MORCEAU = 5000;
    static final long PAUSE_CONTROLE_MS = 10;

    private final AtomicBoolean enCours = new AtomicBoolean();

    @EJB
    private VenteSaisieService venteSaisie;
    @EJB
    private SupportEventService supportEventService;

    /** Un passage ; sans effet si un passage tourne déjà. */
    @Asynchronous
    public void lancer() {
        if (!enCours.compareAndSet(false, true)) {
            return;
        }
        long debut = System.currentTimeMillis();
        long retirees = 0, rescellees = 0;
        int paquets = 0;
        try {
            /* chaîne rompue : rien n'est retiré (aucune retouche n'est rescellée ni noyée dans le nettoyage) */
            long rompue = NettoyageJournal.rupture((apres, attendue, max) -> {
                ControleChaine.Morceau m = venteSaisie.verifierMorceau(apres, attendue, max);
                pause();
                return m;
            }, MORCEAU);
            if (rompue >= 0) {
                signalerRupture(rompue);
                return;
            }
            while (paquets < PLAFOND) {
                NettoyageJournal.Bilan b = venteSaisie.nettoyerPaquet(TAILLE);
                paquets++;
                retirees += b.retirees;
                rescellees += b.rescellees;
                if (b.rupture >= 0) {
                    signalerRupture(b.rupture);
                    return;
                }
                if (b.fini) {
                    supportEventService.recordJobRun(CODE_JOB);
                    break;
                }
                Thread.sleep(PAUSE_MS);
            }
            LOG.log(Level.INFO,
                    "Journal des ventes en saisie nettoye : {0} lignes retirees, {1} rescellees,"
                            + " {2} paquets, {3} ms",
                    new Object[] { retirees, rescellees, paquets, System.currentTimeMillis() - debut });
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "nettoyage du journal des ventes en saisie", e);
        } finally {
            enCours.set(false);
        }
    }

    private void signalerRupture(long ligne) {
        supportEventService.recordServerIncident("JOURNAL_SAISIE_ROMPU-" + LocalDate.now(), "ERROR",
                "Journal des ventes en saisie : chaîne d'empreintes rompue à la ligne n° " + ligne
                        + " ; nettoyage de nuit arrêté, rien n'a été retiré.",
                "ligne " + ligne);
        LOG.log(Level.SEVERE, "Journal des ventes en saisie : chaine rompue a la ligne {0}, nettoyage arrete", ligne);
    }

    private static void pause() {
        try {
            Thread.sleep(PAUSE_CONTROLE_MS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("nettoyage interrompu", e);
        }
    }
}
