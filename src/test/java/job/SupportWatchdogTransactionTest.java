package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.lang.reflect.Method;
import javax.annotation.PostConstruct;
import javax.ejb.Schedule;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionManagement;
import javax.ejb.TransactionManagementType;
import org.junit.jupiter.api.Test;

/**
 * Journaux des postes de capitale, 08/12 (defaut F), essai sur domain10 : demarre sans base, le surveillant echoue ; un
 * appel en echec (parametre illisible) marque la transaction du conteneur pour annulation, le battement se termine sur
 * « Client's transaction aborted », Payara le rejoue une fois, puis ne declenche plus jamais le battement. La base
 * revenue, le surveillant reste mort jusqu'au redemarrage (CAISSE6 du 06/12 au 07/12).
 *
 * Deuxieme essai du 08/12 : avec NOT_SUPPORTED pose sur la classe et sur les methodes, le battement tournait encore
 * dans une transaction du conteneur (« Client's transaction aborted » a demarrage appele par battement), et le minuteur
 * est mort de la meme facon. Regle : le surveillant gere lui-meme ses transactions (il n'en ouvre aucune) ; le
 * conteneur ne lui en donne jamais, chaque appel a un service ouvre la sienne, un echec n'annule plus le battement.
 */
class SupportWatchdogTransactionTest {

    @Test
    void surveillantSansTransactionDuConteneur() throws Exception {
        Method battement = SupportWatchdog.class.getMethod("battement");
        Method demarrage = SupportWatchdog.class.getMethod("demarrage");
        Method arret = SupportWatchdog.class.getMethod("arret");
        assertNotNull(battement.getAnnotation(Schedule.class), "battement planifie");
        assertNotNull(demarrage.getAnnotation(PostConstruct.class), "demarrage au lancement");
        assertNotNull(arret.getAnnotation(javax.annotation.PreDestroy.class), "arret");
        TransactionManagement tm = SupportWatchdog.class.getAnnotation(TransactionManagement.class);
        assertNotNull(tm, "transactions gerees par le bean : sinon le conteneur ouvre une transaction au battement");
        assertEquals(TransactionManagementType.BEAN, tm.value());
        /*
         * un attribut de transaction n'a pas de sens en gestion par le bean : il ne doit pas laisser croire le
         * contraire
         */
        assertNull(SupportWatchdog.class.getAnnotation(TransactionAttribute.class), "classe");
        for (Method m : new Method[] { battement, demarrage, arret }) {
            assertNull(m.getAnnotation(TransactionAttribute.class), m.getName());
        }
    }
}
