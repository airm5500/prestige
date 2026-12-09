package job;

import config.AppConfig;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.inject.Inject;
import rest.service.RhPointageService;

/**
 * Photos de controle des pointages par badge (point 31) : une fois par jour, sur le poste serveur, les photos plus
 * anciennes que KEY_RH_PHOTO_RETENTION_JOURS sont retirees ; les pointages restent.
 */
@Singleton
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class PointagePhotoPurgeScheduler {

    private static final Logger LOG = Logger.getLogger(PointagePhotoPurgeScheduler.class.getName());

    @Inject
    private AppConfig appConfig;

    @EJB
    private RhPointageService pointages;

    @Schedule(hour = "3", minute = "47", second = "0", persistent = false)
    public void run() {
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            LOG.log(Level.INFO, "Photos de pointage purgees : {0}", pointages.purgerPhotos());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "purge des photos de pointage", e);
        }
    }
}
