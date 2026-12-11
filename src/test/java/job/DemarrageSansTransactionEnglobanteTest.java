package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import javax.annotation.PostConstruct;
import javax.ejb.Singleton;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.ejb.TransactionManagement;
import javax.ejb.TransactionManagementType;
import javax.inject.Inject;
import org.junit.jupiter.api.Test;

/**
 * Demarrage bloque du 11/12 (copie leana) : la transaction du conteneur du @PostConstruct de
 * StartupOrchestrationService englobait tout le pipeline. La purge des suggestions (etape Calendrier, declencheur de
 * V8.4.2 → proc_indicateur_sugges → UPDATE t_famille) gardait les fiches verrouillees jusqu'a la fin du pipeline, et
 * SEMOIS (transactions gerees par le bean, autre connexion) attendait ces verrous. Parcours reel :
 * src/test/e2e/support/test-demarrage-purge-semois-1112.js.
 *
 * Regles verifiees : le pipeline tourne sans transaction ; chaque etape est un EJB appele par le conteneur, qui ouvre
 * et valide sa propre transaction (ou la gere lui-meme) ; aucune etape ne suppose une transaction de l'appelant.
 */
class DemarrageSansTransactionEnglobanteTest {

    @Test
    void lePipelineDuDemarrageTourneSansTransaction() throws Exception {
        Method m = StartupOrchestrationService.class.getMethod("onStartup");
        assertNotNull(m.getAnnotation(PostConstruct.class), "onStartup est le @PostConstruct du demarrage");
        TransactionAttribute ta = m.getAnnotation(TransactionAttribute.class);
        assertNotNull(ta, "onStartup doit declarer son attribut de transaction");
        assertEquals(TransactionAttributeType.NOT_SUPPORTED, ta.value(),
                "une transaction englobant le pipeline garde les verrous de la purge pendant SEMOIS");
    }

    /** Appele par le proxy (futur appelant), le pipeline ne doit pas non plus recreer de transaction englobante. */
    @Test
    void lePipelineAppeleDeLExterieurTourneAussiSansTransaction() throws Exception {
        TransactionAttribute ta = StartupOrchestrationService.class.getMethod("executePipeline", String.class)
                .getAnnotation(TransactionAttribute.class);
        assertNotNull(ta, "executePipeline doit declarer son attribut de transaction");
        assertEquals(TransactionAttributeType.NOT_SUPPORTED, ta.value());
    }

    /**
     * Methodes reellement appelees par le pipeline sur un bean gere par le conteneur : chacune ouvre et valide sa
     * propre transaction (REQUIRED ou REQUIRES_NEW, ou pas d'attribut = REQUIRED), ou n'en veut aucune (NOT_SUPPORTED,
     * sans ecriture attendue) ; jamais MANDATORY ni SUPPORTS, qui dependent de la transaction de l'appelant.
     */
    @Test
    void lesMethodesAppeleesParLePipelineOuvrentLeurPropreTransaction() throws Exception {
        String[][] appels = { { "JobCalendar", "exec" }, { "JobCalendar", "removeFacture" },
                { "JobCalendar", "removeSuggestionO" }, { "StockReapproJob", "runOnStartup" }, { "JobLot", "execute" },
                { "StockDailyScheduler", "runOnStartup" }, { "PilotageAgregatScheduler", "runOnStartup" },
                { "NotificationScheduler", "runSmsOnStartup" }, { "NotificationScheduler", "runEmailOnStartup" },
                { "SemoisService", "execute" } };
        for (String[] a : appels) {
            Class<?> c = Class.forName("job." + a[0]);
            Method m = c.getMethod(a[1]);
            TransactionManagement tm = c.getAnnotation(TransactionManagement.class);
            if (tm != null && tm.value() == TransactionManagementType.BEAN) {
                continue;
            }
            TransactionAttribute ta = m.getAnnotation(TransactionAttribute.class);
            if (ta == null) {
                ta = c.getAnnotation(TransactionAttribute.class);
            }
            TransactionAttributeType t = ta == null ? TransactionAttributeType.REQUIRED : ta.value();
            assertTrue(t == TransactionAttributeType.REQUIRED || t == TransactionAttributeType.REQUIRES_NEW
                    || t == TransactionAttributeType.NOT_SUPPORTED, a[0] + "." + a[1] + " : " + t);
        }
    }

    @Test
    void chaqueEtapeEstUnEjbQuiPorteSaPropreTransaction() {
        int etapes = 0;
        for (Field f : StartupOrchestrationService.class.getDeclaredFields()) {
            if (f.getAnnotation(Inject.class) == null || f.getType().getName().startsWith("config.")) {
                continue;
            }
            Class<?> c = f.getType();
            etapes++;
            assertTrue(c.isAnnotationPresent(Singleton.class) || c.isAnnotationPresent(Stateless.class),
                    c.getSimpleName() + " : une etape doit etre un EJB, appele par le conteneur");
            TransactionManagement tm = c.getAnnotation(TransactionManagement.class);
            if (tm != null && tm.value() == TransactionManagementType.BEAN) {
                continue;
            }
            /* gestion par le conteneur : aucune methode ne peut exiger une transaction de l'appelant */
            for (Method m : c.getDeclaredMethods()) {
                TransactionAttribute ta = m.getAnnotation(TransactionAttribute.class);
                if (ta == null) {
                    ta = c.getAnnotation(TransactionAttribute.class);
                }
                assertTrue(ta == null || ta.value() != TransactionAttributeType.MANDATORY,
                        c.getSimpleName() + "." + m.getName() + " exige une transaction de l'appelant");
            }
        }
        assertEquals(7, etapes,
                "etapes du pipeline injectees (calendrier, stock, pilotage, notifications, reappro, lots, SEMOIS)");
    }
}
