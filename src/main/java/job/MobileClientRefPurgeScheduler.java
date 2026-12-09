package job;

import config.AppConfig;
import javax.inject.Inject;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import rest.service.mobile.MobileClientRefService;

/**
 * Prestige Mobile H4 : chaque nuit, les cles client (X-Client-Ref) de plus de 90 jours sont supprimees de
 * mobile_client_ref (elles ne servent qu'a reprendre un envoi dont la reponse a ete perdue).
 */
@Singleton
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class MobileClientRefPurgeScheduler {

    private static final Logger LOG = Logger.getLogger(MobileClientRefPurgeScheduler.class.getName());

    @EJB
    private MobileClientRefService service;
    @Inject
    private AppConfig appConfig;

    @Schedule(hour = "3", minute = "33", second = "0", persistent = false)
    public void purger() {
        try {
            if (!appConfig.isServerMode()) {
                return; // retour du 18/11 : travail sur toute la base, fait une seule fois, sur le poste serveur
            }
            int n = service.purger();
            if (n > 0) {
                LOG.log(Level.INFO, "Cles client mobiles purgees : {0}", n);
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Purge des cles client mobiles", e);
        }
    }
}
