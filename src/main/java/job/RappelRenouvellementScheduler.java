package job;

import config.AppConfig;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.inject.Inject;
import rest.service.SmsService;
import rest.service.impl.OrdonnanceRenouvellementService;

/**
 * Rappel SMS des RENOUVELLEMENTS d'ordonnance (retour du 30/09), une fois par jour, sur le poste serveur seulement.
 *
 * <p>
 * Les notifications sont preparees dans leur propre transaction (validee au retour du service), puis envoyees par le
 * module SMS existant, comme les campagnes clients. Desactivable par le parametre KEY_SMS_RAPPEL_RENOUVELLEMENT.
 */
@Singleton
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class RappelRenouvellementScheduler {

    private static final Logger LOG = Logger.getLogger(RappelRenouvellementScheduler.class.getName());

    @Inject
    private AppConfig appConfig;

    @EJB
    private OrdonnanceRenouvellementService renouvellements;

    @EJB
    private SmsService smsService;

    @Schedule(hour = "10", minute = "7", second = "0", persistent = false)
    public void run() {
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            List<String> ids = renouvellements.preparerRappelsDuJour();
            for (String id : ids) {
                smsService.sendSMSByNotificationIdAsync(id);
            }
            LOG.log(Level.INFO, "Rappels de renouvellement d''ordonnance : {0} SMS", ids.size());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "rappels de renouvellement d'ordonnance", e);
        }
    }
}
