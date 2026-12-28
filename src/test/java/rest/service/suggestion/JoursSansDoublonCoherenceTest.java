package rest.service.suggestion;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Random;
import org.junit.jupiter.api.Test;

/** 28/12 : duree reglable pendant laquelle une vente n'ajoute pas en double un produit deja remis. */
class JoursSansDoublonCoherenceTest {

    @Test
    void valeursIllisiblesOuAbsentes() {
        for (String v : new String[] { null, "", "  ", "abc", "7,5", "7.5", "99999999999999999999" }) {
            assertEquals(15, SousSeuilADecider.joursSansDoublon(v), String.valueOf(v));
        }
    }

    @Test
    void bornes() {
        assertEquals(0, SousSeuilADecider.joursSansDoublon("0"));
        assertEquals(0, SousSeuilADecider.joursSansDoublon("-3"));
        assertEquals(1, SousSeuilADecider.joursSansDoublon(" 1 "));
        assertEquals(365, SousSeuilADecider.joursSansDoublon("366"));
    }

    @Test
    void toujoursEntreZeroEt365() {
        Random h = new Random(20261228);
        for (int i = 0; i < 5000; i++) {
            int n = h.nextInt(3000) - 1000;
            int attendu = n < 0 ? 0 : n > 365 ? 365 : n;
            assertEquals(attendu, SousSeuilADecider.joursSansDoublon(String.valueOf(n)));
        }
    }
}
