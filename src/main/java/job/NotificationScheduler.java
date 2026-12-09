package job;

import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.inject.Inject;
import config.AppConfig;

/**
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
public class NotificationScheduler {

    private static final Logger LOG = Logger.getLogger(NotificationScheduler.class.getName());

    @Inject
    private NotificationScheduledService notificationScheduledService;

    @Inject
    private AppConfig appConfig;

    public void runSmsOnStartup() {
        notificationScheduledService.sendPendingSmsAsync();
    }

    public void runEmailOnStartup() {
        notificationScheduledService.sendPendingEmailsAsync();
    }

    @Schedule(hour = "9,13,17,21", minute = "20", second = "0", persistent = false)
    public void smsJob() {
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            notificationScheduledService.sendPendingSmsAsync();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "envoi des SMS en attente", e);
        }
    }

    @Schedule(hour = "9,12,17", minute = "0", second = "0", persistent = false)
    public void emailJob() {
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            notificationScheduledService.sendPendingEmailsAsync();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "envoi des courriels en attente", e);
        }
    }
}
