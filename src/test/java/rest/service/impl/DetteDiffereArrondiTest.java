package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Defaut du 20/12 (observe au point 3, juge reel par Codex), confirme par caisse/test-dette-arrondi-differe-2012.js :
 * le net affiche est la part client arrondie a 5 F (1 484 affiche 1 485) ; verser tout le net affiche en mode differe
 * laissait une dette de -1 F, lue -1 par la gestion des differes et 0 par le releve.
 *
 * <p>
 * Regles : dette = max(0, part - paye) ; jamais negative ; dette + min(part, paye) = part.
 */
class DetteDiffereArrondiTest {

    @Test
    void partArrondieVerseeNeLaissePasDeDetteNegative() {
        assertEquals(0, SalesServiceImpl.detteDiffere(1484, 1485));
        assertEquals(0, SalesServiceImpl.detteDiffere(1133, 1135));
        assertEquals(0, SalesServiceImpl.detteDiffere(1350, 2000));
    }

    @Test
    void temoins() {
        assertEquals(0, SalesServiceImpl.detteDiffere(1485, 1485));
        assertEquals(742, SalesServiceImpl.detteDiffere(1484, 742));
        assertEquals(1484, SalesServiceImpl.detteDiffere(1484, 0));
        // part affichee arrondie vers le bas (1 136 affiche 1 135) : le franc d'arrondi reste du
        assertEquals(1, SalesServiceImpl.detteDiffere(1136, 1135));
        assertEquals(0, SalesServiceImpl.detteDiffere(0, 0));
    }

    @Test
    void coherenceSurCinqMilleCasTiresAuHasard() {
        Random r = new Random(20122026L);
        for (int i = 0; i < 5000; i++) {
            int part = r.nextInt(4) == 0 ? 0 : r.nextInt(200000);
            int arrondi = part % 10 % 5 <= 2 ? part - part % 10 % 5 : part - part % 10 % 5 + 5;
            int paye;
            switch (r.nextInt(4)) {
            case 0:
                paye = arrondi;
                break;
            case 1:
                paye = part;
                break;
            case 2:
                paye = r.nextInt(part + 1);
                break;
            default:
                paye = part + r.nextInt(5000);
                break;
            }
            int dette = SalesServiceImpl.detteDiffere(part, paye);
            String cas = "part " + part + ", paye " + paye;
            assertTrue(dette >= 0, "dette negative : " + cas + " -> " + dette);
            assertEquals(Math.max(0, part - paye), dette, cas);
            assertEquals(part, dette + Math.min(part, paye), "dette + regle = part : " + cas);
        }
    }
}
