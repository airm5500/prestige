/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package job;

import config.AppConfig;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.inject.Inject;
import rest.service.SupportCoherenceService;
import rest.service.SupportEventService;

/**
 * Passe quotidienne du veilleur de coherence du Centre de Support. Execute les controles SQL actifs et journalise les
 * anomalies (+ ticket de synthese pour les controles non dry_run). Purement en lecture : n'impacte pas les flux metier.
 *
 * @author koben
 */
@Singleton
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class SupportCoherenceScheduler {

    private static final Logger LOG = Logger.getLogger(SupportCoherenceScheduler.class.getName());

    @EJB
    private SupportCoherenceService supportCoherenceService;
    @EJB
    private SupportEventService supportEventService;
    @Inject
    private AppConfig appConfig;

    @Schedule(hour = "4", minute = "15", second = "0", persistent = false)
    public void run() {
        /*
         * rapport du 26/10 (SC3) : chaque caisse fait tourner son propre serveur sur la base commune ; ce travail sur
         * toute la base ne se fait qu'une fois, sur le poste serveur, comme les taches metier (JobLot, releve de stock)
         */
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            supportCoherenceService.runActiveChecks();
            supportEventService.recordJobRun("COHERENCE_SUPPORT");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "run", e);
        }
    }
}
