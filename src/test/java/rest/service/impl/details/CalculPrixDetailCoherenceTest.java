package rest.service.impl.details;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Gestion des details, lot 2 : prix d'une fiche detail, sur 50 000 boites tirees au hasard (graine fixe). Regles : prix
 * d'achat detail = partie entiere du quotient (pafDet x c <= PAF boite < (pafDet + 1) x c) ; prix propose multiple de
 * 5, au moins le quotient exact, a moins de 5 F de lui ; un quotient deja multiple de 5 est inchange ; le theorique est
 * le quotient exact a 4 decimales ; contenance hors de 2 a 5 000 refusee.
 */
class CalculPrixDetailCoherenceTest {

    @Test
    void cinquanteMilleBoites() {
        Random r = new Random(20261204L);
        int multiplesExacts = 0, pafAvecReste = 0, grandesContenances = 0;
        for (int i = 0; i < 50_000; i++) {
            int c = tirerContenance(r);
            int paf = tirerPrix(r);
            int prix = tirerPrix(r);
            String cas = "cas " + i + " : paf " + paf + ", prix " + prix + ", contenance " + c;
            assertNull(CalculPrixDetail.refusContenance(c), cas);

            int pafDet = CalculPrixDetail.pafDetail(paf, c);
            assertTrue((long) pafDet * c <= paf && paf < (long) (pafDet + 1) * c, cas + " : PAF detail " + pafDet);
            assertTrue(pafDet >= 0, cas);
            pafAvecReste += paf % c != 0 ? 1 : 0;

            BigDecimal exact = BigDecimal.valueOf(prix).divide(BigDecimal.valueOf(c), 10, RoundingMode.HALF_UP);
            int propose = CalculPrixDetail.prixPropose(prix, c);
            assertEquals(0, propose % 5, cas + " : multiple de 5 (" + propose + ")");
            assertTrue(BigDecimal.valueOf(propose).compareTo(exact) >= 0, cas + " : propose " + propose + " < exact");
            assertTrue(BigDecimal.valueOf(propose).subtract(exact).compareTo(BigDecimal.valueOf(5)) < 0,
                    cas + " : propose " + propose + " trop haut");
            if (prix % (5 * c) == 0) {
                assertEquals(prix / c, propose, cas + " : multiple de 5 exact inchange");
                multiplesExacts++;
            }
            assertEquals(BigDecimal.valueOf(prix).divide(BigDecimal.valueOf(c), 4, RoundingMode.HALF_UP),
                    CalculPrixDetail.prixTheorique(prix, c), cas);
            assertEquals(propose % 5 == 0, CalculPrixDetail.multipleDeCinq(propose));
            grandesContenances += c > 1000 ? 1 : 0;
        }
        assertTrue(multiplesExacts > 100 && pafAvecReste > 30_000 && grandesContenances > 500,
                multiplesExacts + " / " + pafAvecReste + " / " + grandesContenances);
    }

    private static int tirerContenance(Random r) {
        int k = r.nextInt(10);
        if (k < 3) {
            return new int[] { 2, 5, 10, 20, 30, 50, 100 }[r.nextInt(7)];
        }
        if (k < 9) {
            return 2 + r.nextInt(199);
        }
        return 2 + r.nextInt(CalculPrixDetail.CONTENANCE_MAX - 1);
    }

    private static int tirerPrix(Random r) {
        int k = r.nextInt(10);
        if (k == 0) {
            return 0;
        }
        if (k < 4) {
            return 5 * (1 + r.nextInt(4000)); // prix ronds, frequents en officine
        }
        return 1 + r.nextInt(500_000);
    }

    @Test
    void exemplesDuCahier() {
        // 6.2 : 101 -> 105, 103 -> 105, 105 -> 105, 106 -> 110 (quotients obtenus avec une contenance de 1 x 10)
        assertEquals(105, CalculPrixDetail.prixPropose(1010, 10));
        assertEquals(105, CalculPrixDetail.prixPropose(1030, 10));
        assertEquals(105, CalculPrixDetail.prixPropose(1050, 10));
        assertEquals(110, CalculPrixDetail.prixPropose(1060, 10));
        assertEquals(105, CalculPrixDetail.prixPropose(1001, 10)); // 100,1 -> 105
        assertEquals(100, CalculPrixDetail.prixPropose(1000, 10));
        // decision du 04/12 (Q1) : partie entiere, aucun arrondi
        assertEquals(100, CalculPrixDetail.pafDetail(1005, 10));
        assertEquals(100, CalculPrixDetail.pafDetail(1009, 10));
        assertEquals(0, CalculPrixDetail.pafDetail(9, 10));
        assertEquals(new BigDecimal("100.5000"), CalculPrixDetail.prixTheorique(1005, 10));
    }

    @Test
    void contenancesEtPrixRefuses() {
        for (Integer c : new Integer[] { null, -5, 0, 1, CalculPrixDetail.CONTENANCE_MAX + 1 }) {
            assertNotNull(CalculPrixDetail.refusContenance(c), "contenance " + c);
        }
        assertNull(CalculPrixDetail.refusContenance(2));
        assertNull(CalculPrixDetail.refusContenance(CalculPrixDetail.CONTENANCE_MAX));
        for (Integer p : new Integer[] { null, -1, 0, CalculPrixDetail.PRIX_MAX + 1 }) {
            assertNotNull(CalculPrixDetail.refusPrix(p), "prix " + p);
        }
        assertNull(CalculPrixDetail.refusPrix(1));
        assertNull(CalculPrixDetail.refusPrix(CalculPrixDetail.PRIX_MAX));
    }
}
