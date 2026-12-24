package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.time.LocalDate;
import java.util.Random;
import org.junit.jupiter.api.Test;

/** Audit du 24/12 : periode « Du / Au » d'un ecran, sur des dates tirees au hasard (graine fixe). */
class PeriodeSaisieCoherenceTest {

    private static final LocalDate JOUR = LocalDate.of(2026, 12, 24);

    private static void verifier(String du, String au, LocalDate debut, LocalDate fin) {
        PeriodeSaisie p = PeriodeSaisie.lire(du, au, JOUR);
        assertEquals(debut, p.debut, du + " / " + au);
        assertEquals(fin, p.fin, du + " / " + au);
    }

    @Test
    void chaqueDateSaisieEstRespectee() {
        Random r = new Random(20261224L);
        String[] vides = { null, "", "  ", "null", "31/12/2026" };
        for (int i = 0; i < 5000; i++) {
            LocalDate a = JOUR.minusDays(r.nextInt(2000));
            LocalDate b = a.plusDays(r.nextInt(60));
            String vide = vides[r.nextInt(vides.length)];
            verifier(a.toString(), b.toString(), a, b);
            verifier(vide, b.toString(), b, b);
            verifier(a.toString(), vide, a, JOUR);
            verifier(vide, vide, JOUR, JOUR);
            assertFalse(PeriodeSaisie.lire(vide, b.toString(), JOUR).debut.isAfter(b));
        }
    }
}
