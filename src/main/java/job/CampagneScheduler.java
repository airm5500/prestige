package job;

import config.AppConfig;
import java.time.LocalDate;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.inject.Inject;
import org.json.JSONObject;
import rest.service.impl.campagne.CampagneService;

/**
 * Campagnes (besoins du 11/10, lot 4) : chaque matin, sur le poste serveur, les propositions du jour (anniversaires,
 * fetes) sont PREPAREES si KEY_CAMPAGNE_AUTO_ACTIF vaut 1 (0 par defaut). Rien n'est envoye : la proposition attend sa
 * validation dans l'ecran Campagnes, et son nombre de messages s'affiche dans la cloche.
 */
@Singleton
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class CampagneScheduler {

    private static final Logger LOG = Logger.getLogger(CampagneScheduler.class.getName());

    @Inject
    private AppConfig appConfig;

    @EJB
    private CampagneService campagnes;

    @Schedule(hour = "7", minute = "29", second = "0", persistent = false)
    public void run() {
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            JSONObject o = campagnes.genererPropositions(LocalDate.now(), false);
            LOG.log(Level.INFO, "Campagnes : {0} message(s) proposé(s), {1} proposition(s) expirée(s)",
                    new Object[] { o.optInt("proposes"), o.optInt("expirees") });
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Campagnes : préparation des propositions", e);
        }
    }
}
