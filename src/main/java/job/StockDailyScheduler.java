
package job;

import java.time.LocalDate;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.inject.Inject;
import rest.service.impl.DailyStockService;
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
public class StockDailyScheduler {

    private static final Logger LOG = Logger.getLogger(StockDailyScheduler.class.getName());

    @Inject
    private DailyStockService dailyStockService;

    @Inject
    private AppConfig appConfig;

    public void runOnStartup() {
        // Rattrapage : ne releve la journee que si le declenchement de 00:05 n'a pas eu lieu (serveur eteint cette
        // nuit-la). Si elle a deja ete relevee, on ne la reecrit pas : un redemarrage a 15 h remplacerait le stock a
        // la cloture de la veille par un stock de milieu de journee.
        dailyStockService.processAsync(LocalDate.now(), true);
        // La valorisation n'etait relancee que par le declenchement de 00:05. Dans une officine qui eteint le serveur
        // la nuit, cette heure n'arrive jamais : stock_daily_value restait vide et le Centre de Support signalait
        // « valorisation quotidienne en retard » sans que rien ne puisse jamais la rattraper. Le traitement n'ecrit
        // que les journees manquantes (les quatre dernieres), il est donc sans effet quand la nuit s'est bien passee.
        dailyStockService.updateStockDailyValueOnStartup();
    }

    @Schedule(hour = "0", minute = "5", second = "0", persistent = false)
    public void run() {
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            // Genere le snapshot par produit (stock_snapshot_day et, le temps de la periode de securite,
            // stock_snapshot.stock_journalier) chaque jour, sans dependre d'un redemarrage du serveur. processAsync
            // est garde par isEnabled() (KEY_VALORISATION_JOURNALIERE).
            dailyStockService.processAsync(LocalDate.now(), false);
            dailyStockService.updateStockDailyValueAsync();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "releve journalier du stock", e);
        }
    }

}
