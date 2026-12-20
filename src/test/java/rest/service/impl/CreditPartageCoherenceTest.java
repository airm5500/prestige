package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Defaut soupconne par Codex le 20/12 (point 3), confirme par caisse/test-credit-differe-solde-2012.js : vente a credit
 * dont la part client est entierement versee en mode differe (4) ; le reste enregistre sur le mouvement de caisse
 * restait egal a toute la part client.
 *
 * <p>
 * Regles, en especes (1) et en differe (4) : regle = min(part, verse) quand part et verse sont positifs, 0 sinon ;
 * reste = part - regle ; reste jamais negatif ; regle + reste = part.
 */
class CreditPartageCoherenceTest {

    @Test
    void partEntierementVerseeEnDiffereNeLaissePasDeReste() {
        assertArrayEquals(new int[] { 2000, 0 }, SalesServiceImpl.partageCredit(2000, 2000, 2000, "4"));
        assertArrayEquals(new int[] { 600, 0 }, SalesServiceImpl.partageCredit(600, 600, 600, "4"));
        // versement superieur a la part (monnaie rendue) : regle plafonne, rien ne reste
        assertArrayEquals(new int[] { 1350, 0 }, SalesServiceImpl.partageCredit(1350, 2000, 1350, "4"));
        assertArrayEquals(new int[] { 2000, 0 }, SalesServiceImpl.partageCredit(2000, 2500, 2000, "1"));
    }

    @Test
    void temoinsVersementPartielOuNul() {
        assertArrayEquals(new int[] { 675, 675 }, SalesServiceImpl.partageCredit(1350, 675, 675, "4"));
        assertArrayEquals(new int[] { 0, 600 }, SalesServiceImpl.partageCredit(600, 0, 0, "4"));
        assertArrayEquals(new int[] { 0, 0 }, SalesServiceImpl.partageCredit(0, 0, 0, "4"));
    }

    @Test
    void autresModesRegleLeMontantPaye() {
        assertEquals(1200, SalesServiceImpl.partageCredit(1200, 1200, 1200, "10")[0]);
        assertEquals(800, SalesServiceImpl.partageCredit(1200, 800, 800, "7")[0]);
    }

    @Test
    void coherenceSurDesMilliersDeCas() {
        Random r = new Random(20122026L);
        for (int i = 0; i < 5000; i++) {
            int part = r.nextInt(5) == 0 ? 0 : 5 * r.nextInt(4000);
            int verse;
            switch (r.nextInt(4)) {
            case 0:
                verse = 0;
                break;
            case 1:
                verse = part;
                break;
            case 2:
                verse = part + 5 * r.nextInt(500);
                break;
            default:
                verse = part == 0 ? 0 : 5 * r.nextInt(part / 5 + 1);
            }
            String mode = r.nextBoolean() ? "1" : "4";
            int[] x = SalesServiceImpl.partageCredit(part, verse, Math.min(part, verse), mode);
            String cas = "part " + part + ", verse " + verse + ", mode " + mode;
            int regleAttendu = part > 0 && verse > 0 ? Math.min(part, verse) : 0;
            assertEquals(regleAttendu, x[0], "regle, " + cas);
            assertEquals(part - regleAttendu, x[1], "reste, " + cas);
            assertTrue(x[1] >= 0, "reste jamais negatif, " + cas);
            assertEquals(part, x[0] + x[1], "regle + reste = part, " + cas);
        }
    }
}
