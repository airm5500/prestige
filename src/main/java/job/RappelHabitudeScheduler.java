package job;

import config.AppConfig;
import java.time.LocalDate;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.inject.Inject;
import rest.service.RappelHabitudeService;
import rest.service.SmsService;

/**
 * Rappels de traitement habituel (plan d'octobre, section 4.1), une fois par jour, sur le poste serveur seulement : la
 * liste « à préparer » est recalculee ; les SMS ne partent automatiquement que si KEY_RAPPEL_HABITUDE_ACTIF vaut 1.
 */
@Singleton
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class RappelHabitudeScheduler {

    private static final Logger LOG = Logger.getLogger(RappelHabitudeScheduler.class.getName());

    @Inject
    private AppConfig appConfig;

    @EJB
    private RappelHabitudeService rappels;

    @EJB
    private SmsService smsService;

    @Schedule(hour = "7", minute = "13", second = "0", persistent = false)
    public void run() {
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            List<String> ids = rappels.rappelsAutomatiques(LocalDate.now());
            for (String id : ids) {
                smsService.sendSMSByNotificationIdAsync(id);
            }
            LOG.log(Level.INFO, "Rappels de traitement habituel : {0} SMS", ids.size());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "rappels de traitement habituel", e);
        }
    }
}
