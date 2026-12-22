
package job;

import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Resource;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.ejb.Timeout;
import javax.ejb.TimerConfig;
import javax.ejb.TimerService;
import javax.inject.Inject;
import config.AppConfig;
import rest.service.impl.PilotageAgregats;
import rest.service.impl.PilotageSuiviService;

/**
 * Prepare les agregats du menu de pilotage AVANT qu'on ouvre l'ecran.
 *
 * <p>
 * Le menu de pilotage lit des mois deja calcules : c'est ce qui le rend rapide. Restait un trou : le tout premier
 * affichage d'un mois, lui, le calculait - dans la requete de l'operateur, qui attendait. Le journal du support du
 * 20/09 le montre onglet par onglet, plus de cinq secondes au premier passage et quelques millisecondes ensuite.
 *
 * <p>
 * Ce traitement bouche le trou : au demarrage du serveur, puis chaque nuit apres la valorisation du stock, les mois
 * clos manquants sont calcules pendant que personne ne regarde. Il ne recalcule rien de ce qui existe deja, il ne
 * remplit que les trous : sur une officine a jour, il ne fait rien et ne coute rien.
 *
 * <p>
 * Il passe APRES la valorisation quotidienne (00h05), parce que l'onglet Stock lit ce releve-la.
 */
@Singleton
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class PilotageAgregatScheduler {

    @Inject
    private PilotageAgregats agregats;

    @Inject
    private AppConfig appConfig;

    /** Courbes de l'onglet « A suivre », calculees apres les agregats qu'elles lisent (demande du 02/11). */
    @Inject
    private PilotageSuiviService suivi;

    /**
     * Lenteurs d'appaul (12/11) : le deploiement attendait aussi les courbes « A suivre » (4 min 11 a 4 min 40 sur la
     * copie d'appaul, 1 min sur le poste local). Ce n'est qu'un cache en memoire : il est calcule en tache de fond,
     * apres les agregats qu'il lit. Sans executeur, ou s'il refuse, calcul sur place comme avant.
     */
    @Resource(name = "concurrent/__defaultManagedExecutorService")
    private Executor executeur;

    private static final Logger LOG = Logger.getLogger(PilotageAgregatScheduler.class.getName());

    /** Base absente au demarrage : le calcul d'avance est repris apres ce delai, tant qu'elle manque. */
    static final long DELAI_REPRISE_MS = 5L * 60L * 1000L;
    static final String INFO_REPRISE = "pilotage-reprise";

    @Resource
    private TimerService timerService;

    /**
     * Tenena, 21/12/2026 : base demarree 29 minutes apres Payara. Le calcul s'arrete au premier echec de connexion (le
     * demarrage n'attend plus 11 minutes pour rien) et il est repris en tache de fond quand la base est revenue.
     */
    public void runOnStartup() {
        if (!agregatsCalcules()) {
            reprogrammer();
            return;
        }
        lancerLesCourbes();
    }

    /** Faux si la base ne repondait pas : le calcul est a reprendre. */
    private boolean agregatsCalcules() {
        int pannes = PilotageAgregats.pannesDeBase();
        agregats.prechauffer();
        return PilotageAgregats.pannesDeBase() == pannes;
    }

    /** Une seule reprise en attente, meme si le demarrage et la nuit echouent pendant la meme coupure. */
    private boolean repriseProgrammee;

    private void reprogrammer() {
        if (repriseProgrammee) {
            return;
        }
        try {
            timerService.createSingleActionTimer(DELAI_REPRISE_MS, new TimerConfig(INFO_REPRISE, false));
            repriseProgrammee = true;
            LOG.log(Level.WARNING, "Pilotage : base injoignable, calcul d''avance repris dans {0} min",
                    DELAI_REPRISE_MS / 60000L);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "pilotage : reprise du calcul d'avance impossible a programmer", e);
        }
    }

    @Timeout
    public void reprendre() {
        repriseProgrammee = false;
        try {
            runOnStartup();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "pilotage : reprise du calcul d'avance", e);
        }
    }

    private void lancerLesCourbes() {
        Runnable courbes = () -> {
            long t0 = System.currentTimeMillis();
            suivi.prechauffer();
            LOG.log(Level.INFO, "Pilotage : courbes « A suivre » calculees d''avance en tache de fond ({0} ms)",
                    System.currentTimeMillis() - t0);
        };
        if (executeur == null) {
            courbes.run();
            return;
        }
        try {
            executeur.execute(courbes);
        } catch (RejectedExecutionException e) {
            courbes.run();
        }
    }

    @Schedule(hour = "0", minute = "25", second = "0", persistent = false)
    public void run() {
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            /* Le mois qui vient de finir est clos : on le calcule cette nuit, pour que personne ne l'attende demain. */
            if (!agregatsCalcules()) {
                reprogrammer();
                return;
            }
            /* nouvelle journee : le cache des courbes repart de zero, on le remplit avant l'ouverture */
            suivi.prechauffer();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "agregats du pilotage de la nuit", e);
        }
    }
}
