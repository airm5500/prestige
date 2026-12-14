package dal;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.logging.Filter;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.servlet.ServletContextEvent;
import javax.servlet.ServletContextListener;
import javax.servlet.annotation.WebListener;

/**
 * Libere les ressources globales a l'arret/undeploy de l'application.
 *
 * Indispensable pour les redeploiements a chaud sous GlassFish/Payara : la factory JPA partagee
 * (dataManager.SHARED_EMF) est enregistree dans le SessionManager d'EclipseLink, qui vit au niveau du serveur. Si elle
 * n'est pas fermee au undeploy, le deploiement suivant recupere la session de l'ancienne application et ses entites
 * chargees par l'ancien classloader, ce qui provoque des ClassCastException du type "dal.TSousMenu cannot be cast to
 * dal.TSousMenu".
 */
@WebListener
public class AppContextListener implements ServletContextListener {

    /**
     * Supprime le bruit "le client a raccroche" du log serveur : quand le navigateur abandonne une requete en cours
     * (changement d'ecran qui detruit le tableau de bord et ses rafraichissements, timeout Ext, F5...), Jersey ne peut
     * plus ecrire la reponse et journalise un SEVERE "An I/O error has occurred while writing a response message
     * entity" cause par IOException "Connection is closed". Le traitement metier, lui, s'est termine normalement : ces
     * entrees n'ont aucune valeur diagnostique et noient les vraies erreurs. Ce filtre ne retire QUE les
     * enregistrements dont la cause est un abandon de connexion par le client ; toute autre erreur reste journalisee.
     */
    private static final Filter FILTRE_ABANDON_CLIENT = record -> {
        for (Throwable t = record.getThrown(); t != null; t = t.getCause()) {
            if (t.getClass().getName().endsWith("ClientAbortException")) {
                return false;
            }
            if (t instanceof IOException && t.getMessage() != null) {
                String message = t.getMessage();
                if (message.contains("Connection is closed") || message.contains("Broken pipe")
                        || message.contains("Connection reset") || message.contains("connexion")
                        || message.contains("abandonn")) {
                    return false;
                }
            }
        }
        return true;
    };

    // Reference forte : le LogManager ne garde que des references faibles sur les loggers,
    // sans elle le filtre pourrait disparaitre silencieusement au premier passage du GC.
    private static Logger jerseyServerRuntimeLogger;

    @Override
    public void contextInitialized(ServletContextEvent sce) {
        try {
            jerseyServerRuntimeLogger = Logger.getLogger("org.glassfish.jersey.server.ServerRuntime");
            jerseyServerRuntimeLogger.setFilter(FILTRE_ABANDON_CLIENT);
        } catch (RuntimeException e) {
            // la configuration du log ne doit jamais empecher le demarrage
        }
        creerDossierPdf(sce);
        // Prechauffage de la factory JPA partagee, en arriere-plan pour ne pas retarder le
        // deploiement : sa construction (20-30 s sur un poste d'officine, EclipseLink relit
        // toutes les classes du war) se paie ainsi PENDANT le demarrage du serveur, et non a
        // la premiere requete d'un utilisateur - ou elle bloquait le menu et toutes les
        // tuiles du tableau de bord derriere le verrou de dataManager (blocage vu au watchdog).
        // Rapport du 13/11, point 4 : la page de connexion attend la fin des deux etapes (api/v1/app/info)
        util.EtatDemarrage.commencer("jpa", "scripts");
        Thread prechauffage = new Thread(() -> {
            try {
                dataManager.prechaufferSharedEntityManagerFactory();
            } finally {
                util.EtatDemarrage.terminer("jpa");
            }
        }, "prechauffage-factory-jpa");
        prechauffage.setDaemon(true);
        prechauffage.start();
        // Premiere connexion apres un deploiement ou un redemarrage (14/12) : le serveur ne s'ouvre qu'une fois PRET.
        // Il s'ouvrait avant la fin des prechauffages (pret a 03:00:55, factory finie a 03:01:05) : la premiere
        // connexion attendait derriere le verrou de dataManager (identifiants 1,3 a 2,4 s, menu 2,7 a 3,8 s).
        // Pendant que la factory se construit (fil ci-dessus), ce fil-ci prepare :
        // - le paquet des scripts d'ecran (api/v1/ecrans/scripts.js ; fabrique a la premiere demande, il laissait la
        // page d'accueil blanche 11,5 s). Dans CE fil : prepare dans un fil a part pendant que celui-ci attendait,
        // il restait bloque jusqu'a la fin du demarrage de l'application (64 s mesurees sur domain8) ;
        // - les pages d'entree et d'accueil, compilees (0,7 a 1,5 s payes sinon par le premier utilisateur) ;
        // puis attend la factory. L'attente a un plafond : passe ce delai (base injoignable, poste tres lent), le
        // serveur s'ouvre quand meme et la page de connexion garde la demande jusqu'a la fin du prechauffage
        // (api/v1/app/info), comme avant.
        try {
            rest.EcransScriptsRessource.prechauffer(sce.getServletContext());
        } finally {
            util.EtatDemarrage.terminer("scripts");
        }
        util.PrecompilationJsp.compiler(sce.getServletContext(), util.PrecompilationJsp.PAGES);
        boolean pret = attendre(PLAFOND_ATTENTE_PRECHAUFFAGE_MS, prechauffage);
        // Puis une lecture a blanc (lecture seule) des identifiants, du menu et des cartes de la premiere page du
        // tableau de bord : le premier utilisateur trouve un code chaud et des cartes deja lues (cartes a froid : 4 a
        // 13,6 s). Elle se fait avant l'ouverture, avec son propre plafond : au-dela, le serveur s'ouvre et elle
        // continue en arriere-plan. Seulement si la factory est prete : sinon le serveur s'ouvre sans plus attendre.
        if (pret) {
            attendre(PLAFOND_LECTURE_AVANCE_MS, PrechauffageConnexion.lancer());
        } else {
            PrechauffageConnexion.lancer();
        }
    }

    /**
     * Plafond de l'attente des prechauffages au demarrage (la factory prend 3 a 6 s sur ce poste, 20 a 30 s au pire).
     */
    static final long PLAFOND_ATTENTE_PRECHAUFFAGE_MS = 60_000L;

    /** Plafond de la lecture a blanc avant l'ouverture (5 a 7 s sur la copie d'appaul). */
    static final long PLAFOND_LECTURE_AVANCE_MS = 20_000L;

    /**
     * Attend la fin des fils, sans depasser le plafond (pour l'ensemble). Rend vrai s'ils sont tous finis. Une
     * interruption arrete l'attente (le demarrage continue).
     */
    static boolean attendre(long plafondMs, Thread... fils) {
        long debut = System.currentTimeMillis();
        long limite = debut + plafondMs;
        try {
            for (Thread f : fils) {
                long reste = limite - System.currentTimeMillis();
                if (reste > 0) {
                    f.join(reste);
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        boolean finis = java.util.Arrays.stream(fils).noneMatch(Thread::isAlive);
        Logger.getLogger(AppContextListener.class.getName()).log(finis ? Level.INFO : Level.WARNING,
                finis ? "Prechauffage du demarrage attendu {0} ms : le serveur s'ouvre pret"
                        : "Prechauffage du demarrage encore en cours apres {0} ms : le serveur s'ouvre quand meme,"
                                + " la page de connexion attendra sa fin",
                System.currentTimeMillis() - debut);
        return finis;
    }

    /**
     * Le dossier des editions PDF (data/reports/pdf) n'est pas dans le war : il manquait apres chaque deploiement, et
     * toutes les editions PDF echouaient (FileNotFoundException). Il est cree ici, dans l'application deployee. Un
     * echec est journalise sans bloquer le demarrage.
     */
    private static void creerDossierPdf(ServletContextEvent sce) {
        /* getRealPath d'un dossier absent rend null sous Payara : on part de la racine de l'application */
        String racine = sce.getServletContext().getRealPath("/");
        creerDossier(racine == null ? null : Paths.get(racine, "data", "reports", "pdf").toString());
    }

    private static void creerDossier(String chemin) {
        if (chemin == null || chemin.trim().isEmpty()) {
            Logger.getLogger(AppContextListener.class.getName()).log(Level.WARNING,
                    "Dossier des editions PDF : emplacement inconnu, rien n'est cree");
            return;
        }
        try {
            Path dossier = Files.createDirectories(Paths.get(chemin.trim()));
            Logger.getLogger(AppContextListener.class.getName()).log(Level.INFO, "Dossier des editions PDF : {0}",
                    dossier.toAbsolutePath());
        } catch (IOException | RuntimeException e) {
            Logger.getLogger(AppContextListener.class.getName()).log(Level.WARNING,
                    "Dossier des editions PDF impossible a creer : {0} ({1})", new Object[] { chemin, e.toString() });
        }
    }

    @Override
    public void contextDestroyed(ServletContextEvent sce) {
        // Retire le filtre du logger (qui vit au niveau du serveur) pour ne pas retenir le
        // classloader de ce deploiement apres un undeploy.
        try {
            Logger logger = jerseyServerRuntimeLogger;
            if (logger != null && logger.getFilter() == FILTRE_ABANDON_CLIENT) {
                logger.setFilter(null);
            }
            jerseyServerRuntimeLogger = null;
        } catch (RuntimeException e) {
            // rien : l'application s'arrete
        }
        PrechauffageConnexion.arreter();
        dataManager.closeSharedEntityManagerFactory();
    }
}
