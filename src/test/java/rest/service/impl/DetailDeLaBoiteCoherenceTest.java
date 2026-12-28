package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.Random;
import org.junit.jupiter.api.Test;

/** Demande du 28/12 : le code du produit au detail suit celui de sa boite. */
public class DetailDeLaBoiteCoherenceTest {

    @Test
    public void leDetailSuitLaBoiteEtRevientAvecElle() {
        Random r = new Random(2812);
        for (int i = 0; i < 5000; i++) {
            String a = code(r), b = code(r), detail = a + "D";
            String suivi = DetailDeLaBoite.nouveauCode(detail, a, b);
            if (a.equals(b) || b.length() >= 20) {
                assertNull(suivi);
                continue;
            }
            assertEquals(b + "D", suivi);
            /* « Defaire » : retour au code d'avant */
            assertEquals(a.length() >= 20 ? null : detail, DetailDeLaBoite.nouveauCode(suivi, b, a));
            /* un detail au code different n'est pas touche */
            assertNull(DetailDeLaBoite.nouveauCode("X" + detail, a, b));
            assertNull(DetailDeLaBoite.nouveauCode(a, a, b));
        }
    }

    @Test
    public void codesAbsents() {
        assertNull(DetailDeLaBoite.nouveauCode(null, "1234567", "7654321"));
        assertNull(DetailDeLaBoite.nouveauCode("D", "", "7654321"));
        assertNull(DetailDeLaBoite.nouveauCode("D", null, "7654321"));
        assertNull(DetailDeLaBoite.nouveauCode("1234567D", "1234567", " "));
        assertNull(DetailDeLaBoite.nouveauCode("1234567D", "1234567", null));
    }

    private static String code(Random r) {
        StringBuilder s = new StringBuilder();
        for (int n = 6 + r.nextInt(15); n > 0; n--) {
            s.append(r.nextInt(10));
        }
        return s.toString();
    }
}
