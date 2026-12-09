package job;

import config.AppConfig;
import javax.inject.Inject;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import rest.service.LogService;

/**
 * Retours du 10/10 (journal) : conservation parametrable du fichier journal. Chaque nuit, les lignes plus anciennes que
 * KEY_JOURNAL_CONSERVATION_MOIS (3 mois au moins) sont supprimees ; 0 (defaut) = tout garder.
 */
@Singleton
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class JournalPurgeScheduler {

    private static final Logger LOG = Logger.getLogger(JournalPurgeScheduler.class.getName());

    @EJB
    private LogService logService;
    @Inject
    private AppConfig appConfig;

    @Schedule(hour = "3", minute = "27", second = "0", persistent = false)
    public void purger() {
        try {
            if (!appConfig.isServerMode()) {
                return; // retour du 18/11 : travail sur toute la base, fait une seule fois, sur le poste serveur
            }
            logService.purger();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Purge du journal", e);
        }
    }
}
