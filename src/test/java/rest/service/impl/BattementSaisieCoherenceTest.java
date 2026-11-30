package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.sql.SQLException;
import java.sql.SQLTransactionRollbackException;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.function.Supplier;
import javax.ejb.EJBException;
import javax.persistence.PersistenceException;
import org.junit.jupiter.api.Test;

/**
 * Journal support du 28/11, capitale (J28-4) : POST vente-saisie/{id}/signal pris dans un interblocage de MariaDB
 * remontait en 500 (événement au journal support, bandeau « Une erreur interne est survenue » à la caissière).
 * <p>
 * Règles vérifiées sur 20 000 suites d'appels tirées au hasard (graine fixe), erreurs construites comme celles que
 * Payara rend (EJBException, PersistenceException, exception du pilote) :
 * <ul>
 * <li>jamais plus de deux appels au service ;</li>
 * <li>premier appel réussi : sa réponse, un seul appel ;</li>
 * <li>interblocage puis réussite : la réponse du second appel ;</li>
 * <li>deux interblocages : battement sauté (non admis, sans état ni message, pas « libre »), aucune exception ;</li>
 * <li>toute autre erreur (délai de verrou dépassé, erreur SQL, erreur de programme) remonte telle quelle, sans reprise
 * si elle vient du premier appel.</li>
 * </ul>
 */
class BattementSaisieCoherenceTest {

    private enum Issue {
        ADMIS, REFUS, INTERBLOCAGE_ETAT, INTERBLOCAGE_CODE, DELAI_VERROU, AUTRE_SQL, PROGRAMME
    }

    private static boolean estInterblocage(Issue i) {
        return i == Issue.INTERBLOCAGE_ETAT || i == Issue.INTERBLOCAGE_CODE;
    }

    /** Erreur telle que Payara la rend à la ressource. */
    private static RuntimeException erreur(Issue i) {
        SQLException sql;
        switch (i) {
        case INTERBLOCAGE_ETAT:
            sql = new SQLTransactionRollbackException(
                    "Deadlock found when trying to get lock; try restarting transaction", "40001", 1213);
            break;
        case INTERBLOCAGE_CODE:
            sql = new SQLException("Deadlock found when trying to get lock; try restarting transaction", "HY000", 1213);
            break;
        case DELAI_VERROU:
            sql = new SQLException("Lock wait timeout exceeded; try restarting transaction", "HY000", 1205);
            break;
        case AUTRE_SQL:
            sql = new SQLException("Essai : autre erreur de la base", "45000", 1644);
            break;
        default:
            return new EJBException(new IllegalStateException("erreur de programme"));
        }
        return new EJBException(new PersistenceException("Exception [EclipseLink-4002]", sql));
    }

    private static final class Service {
        final List<Issue> issues;
        final List<Object> rendus = new ArrayList<>();
        int appels;

        Service(List<Issue> issues) {
            this.issues = issues;
        }

        Supplier<VenteSaisieService.Reponse> appel() {
            return () -> {
                Issue i = issues.get(appels++);
                if (i == Issue.ADMIS || i == Issue.REFUS) {
                    VenteSaisieService.Reponse r = new VenteSaisieService.Reponse(i == Issue.ADMIS,
                            util.vente.EtatsSaisieVente.Etat.EN_COURS, i == Issue.REFUS ? "autre poste" : null, false);
                    rendus.add(r);
                    return r;
                }
                RuntimeException e = erreur(i);
                rendus.add(e);
                throw e;
            };
        }
    }

    @Test
    void suitesAuHasard() {
        Random r = new Random(20261128L);
        Issue[] toutes = Issue.values();
        for (int cas = 0; cas < 20_000; cas++) {
            List<Issue> issues = new ArrayList<>();
            for (int k = 0; k < 3; k++) {
                issues.add(toutes[r.nextInt(toutes.length)]);
            }
            Service s = new Service(issues);
            Object obtenu;
            try {
                obtenu = BattementSaisie.avecReprise(s.appel());
            } catch (RuntimeException e) {
                obtenu = e;
            }
            String d = "cas " + cas + " " + issues;
            assertTrue(s.appels >= 1 && s.appels <= 2, d + " : " + s.appels + " appels");
            Issue premier = issues.get(0);
            if (!estInterblocage(premier)) {
                assertEquals(1, s.appels, d);
                assertSame(s.rendus.get(0), obtenu, d + " : premier appel rendu tel quel");
                continue;
            }
            assertEquals(2, s.appels, d + " : interblocage rejoué une fois");
            Issue second = issues.get(1);
            if (estInterblocage(second)) {
                assertTrue(obtenu instanceof VenteSaisieService.Reponse, d + " : aucune exception");
                VenteSaisieService.Reponse rep = (VenteSaisieService.Reponse) obtenu;
                assertFalse(rep.admis, d);
                assertNull(rep.etat, d);
                assertNull(rep.motif, d);
                assertFalse(rep.libre, d);
            } else {
                assertSame(s.rendus.get(1), obtenu, d + " : second appel rendu tel quel");
            }
        }
    }

    @Test
    void interblocageReconnuDansLaChaineDesCauses() {
        assertTrue(BattementSaisie.interblocage(erreur(Issue.INTERBLOCAGE_ETAT)));
        assertTrue(BattementSaisie.interblocage(erreur(Issue.INTERBLOCAGE_CODE)));
        assertFalse(BattementSaisie.interblocage(erreur(Issue.DELAI_VERROU)));
        assertFalse(BattementSaisie.interblocage(erreur(Issue.AUTRE_SQL)));
        assertFalse(BattementSaisie.interblocage(erreur(Issue.PROGRAMME)));
        assertFalse(BattementSaisie.interblocage(null));
    }

    @Test
    void chaineDeCausesEnBoucleSansFin() {
        RuntimeException a = new RuntimeException("a");
        RuntimeException b = new RuntimeException("b", a);
        a.initCause(b);
        try {
            assertFalse(BattementSaisie.interblocage(b));
        } catch (StackOverflowError e) {
            fail("boucle des causes");
        }
    }
}
