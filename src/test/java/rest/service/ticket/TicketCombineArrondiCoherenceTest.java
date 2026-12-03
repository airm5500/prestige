package rest.service.ticket;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import rest.service.vente.LigneComptant;
import util.NumberUtils;

/**
 * Retour du 03/12 (test de rapprochement ligne comptant) : sur le ticket combine, part du client et comptant = ceux de
 * l'ecran et de la caisse. Ecran : net = part client de toute la vente arrondie comme le net de la caisse, comptant
 * arrondi au multiple de 5 superieur, part du client = net - comptant.
 */
class TicketCombineArrondiCoherenceTest {

    @Test
    @DisplayName("Cas du 03/12 : part assurance 2737, comptant 4147 -> 2735 et 4150 (net 6885), comme l'écran")
    void casDuRapprochement() {
        assertArrayEquals(new int[] { 2735, 4150 }, TicketCombine.montantsArrondis(2737, 4147));
    }

    @Test
    @DisplayName("Cas variés : zéro, multiples de 5, comptant seul, part seule, négatifs bornés à 0")
    void casVaries() {
        assertArrayEquals(new int[] { 0, 0 }, TicketCombine.montantsArrondis(0, 0));
        assertArrayEquals(new int[] { 1000, 500 }, TicketCombine.montantsArrondis(1000, 500));
        assertArrayEquals(new int[] { 0, 4150 }, TicketCombine.montantsArrondis(0, 4147));
        assertArrayEquals(new int[] { 2735, 0 }, TicketCombine.montantsArrondis(2737, 0));
        assertArrayEquals(new int[] { 0, 0 }, TicketCombine.montantsArrondis(-30, -12));
        /* comptant arrondi au-dessus du net : la part du client ne devient jamais negative */
        assertArrayEquals(new int[] { 0, 5 }, TicketCombine.montantsArrondis(0, 1));
    }

    @Test
    @DisplayName("10 000 ventes tirées (graine fixe) : comptant = arrondi supérieur, part + comptant = net de l'écran, jamais négatif")
    void reglesSurTirages() {
        Random r = new Random(20261203L);
        for (int i = 0; i < 10_000; i++) {
            int part = r.nextInt(8) == 0 ? 0 : r.nextInt(200_000);
            int comptant = r.nextInt(8) == 0 ? 0 : (r.nextInt(5) == 0 ? 5 * r.nextInt(20_000) : r.nextInt(100_000));
            int[] m = TicketCombine.montantsArrondis(part, comptant);
            String cas = part + " / " + comptant + " -> " + m[0] + " / " + m[1];
            assertTrue(m[0] >= 0 && m[1] >= 0, cas);
            assertEquals(LigneComptant.arrondi5(comptant), m[1], "comptant de l'écran : " + cas);
            assertEquals(0, m[1] % 5, cas);
            assertTrue(m[1] >= comptant && m[1] - comptant < 5, cas);
            int netEcran = part + comptant == 0 ? 0 : NumberUtils.arrondiModuloOfNumber(part + comptant, 5);
            assertEquals(Math.max(0, netEcran - m[1]), m[0], "part du client = net de l'écran - comptant : " + cas);
            if (netEcran >= m[1]) {
                assertEquals(netEcran, m[0] + m[1], "net du ticket = net de l'écran : " + cas);
            }
            assertEquals(0, m[0] % 5, "part du client multiple de 5 : " + cas);
        }
    }
}
