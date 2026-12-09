package job;

import config.AppConfig;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.inject.Inject;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import rest.service.PharmaMlService;

/**
 * PharmaML, reponses differees (retours du 08/10) : toutes les 5 minutes, sur le poste serveur seulement, les
 * grossistes ayant un envoi en attente (reponse « FIN_SERVICE ») sont interroges par une demande de vidage, si
 * KEY_PHARMAML_VIDAGE_AUTO vaut 1. Rien n'est envoye s'il n'y a aucun envoi en attente.
 */
@Singleton
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class PharmaMlVidageScheduler {

    private static final Logger LOG = Logger.getLogger(PharmaMlVidageScheduler.class.getName());

    @Inject
    private AppConfig appConfig;

    @EJB
    private PharmaMlService pharmaMl;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private long dernierVidageMessages;

    @SuppressWarnings("unchecked")
    private int intervalleMessages() {
        List<Object> p = em
                .createNativeQuery(
                        "SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_PHARMAML_VIDAGE_MESSAGES_MIN'")
                .getResultList();
        try {
            return p.isEmpty() ? 30 : Math.max(0, Integer.parseInt(String.valueOf(p.get(0)).trim()));
        } catch (NumberFormatException e) {
            return 30;
        }
    }

    @Schedule(hour = "*", minute = "*/5", second = "20", persistent = false)
    @SuppressWarnings("unchecked")
    public void run() {
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            List<Object> p = em
                    .createNativeQuery(
                            "SELECT str_VALUE FROM t_parameters" + " WHERE str_KEY = 'KEY_PHARMAML_VIDAGE_AUTO'")
                    .getResultList();
            if (!p.isEmpty() && "0".equals(String.valueOf(p.get(0)).trim())) {
                return;
            }
            Number n = (Number) em
                    .createNativeQuery("SELECT COUNT(*) FROM t_pharmaml_attente"
                            + " WHERE str_STATUT = 'EN_ATTENTE' AND dt_ENVOI > NOW() - INTERVAL 15 DAY")
                    .getSingleResult();
            if (n.intValue() > 0) {
                pharmaMl.recupererReponses(null, true);
            }
            /*
             * retours du 08/10 (11) : bons de livraison valorises et alertes deposes sans demande de l'officine ;
             * grossistes actifs videes tous les KEY_PHARMAML_VIDAGE_MESSAGES_MIN minutes (regle des 30 s respectee par
             * le vidage lui-meme)
             */
            int intervalle = intervalleMessages();
            long maintenant = System.currentTimeMillis();
            if (intervalle > 0 && maintenant - dernierVidageMessages >= intervalle * 60_000L - 30_000L) {
                dernierVidageMessages = maintenant;
                pharmaMl.recupererMessages();
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "PharmaML : recuperation automatique des reponses", e);
        }
    }
}
