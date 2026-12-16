package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;

import org.junit.jupiter.api.Test;

/**
 * Plan du 14/12, point 3 : etat de stock, choix du stock compare (rayon ou reserve) et suggestion creee depuis la
 * recherche. Regles verifiees sur 20 000 cas tires avec une graine fixe :
 * <ul>
 * <li>seul « RESERVE » (quelle que soit la casse, espaces autour) choisit la reserve ; tout le reste, vide et null
 * compris, garde le rayon (comportement historique de l'ecran) ;</li>
 * <li>quantite suggeree, cible rayon : identique a l'ancienne regle, max(1, seuil de reappro - stock rayon), et
 * independante de la reserve ;</li>
 * <li>quantite suggeree, cible reserve : max(1, seuil reserve - stock reserve), independante du rayon ;</li>
 * <li>jamais moins de 1 ; un seuil nul ou absent donne 1 ; une reserve negative est lue comme 0 ;</li>
 * </ul>
 */
class CibleStockEtatCoherenceTest {

    private static final String[] VARIANTES = { "RESERVE", "reserve", " Reserve ", "RAYON", "rayon", "", null, "TOTAL",
            "RESERV", "RÉSERVE" };

    @Test
    void reglesSurVingtMilleCas() {
        Random r = new Random(20261214L);
        for (int i = 0; i < 20000; i++) {
            String v = VARIANTES[r.nextInt(VARIANTES.length)];
            boolean attenduReserve = v != null && v.trim().equalsIgnoreCase("RESERVE");
            assertEquals(attenduReserve ? CibleStockEtat.RESERVE : CibleStockEtat.RAYON, CibleStockEtat.lire(v),
                    "lire(" + v + ")");
            assertEquals(attenduReserve, CibleStockEtat.reserve(v), "reserve(" + v + ")");

            Integer seuilMin = r.nextInt(5) == 0 ? null : r.nextInt(40) - 5;
            Integer seuilReserve = r.nextInt(5) == 0 ? null : r.nextInt(40) - 5;
            int rayon = r.nextInt(60) - 10;
            int reserve = r.nextInt(60) - 10;

            int qRayon = CibleStockEtat.quantiteSuggeree(CibleStockEtat.RAYON, seuilMin, seuilReserve, rayon, reserve);
            int ancienne = Math.max(1, (seuilMin != null ? seuilMin : 0) - rayon);
            assertEquals(ancienne, qRayon, "rayon : ancienne regle");
            assertEquals(qRayon, CibleStockEtat.quantiteSuggeree(CibleStockEtat.RAYON, seuilMin, r.nextInt(100), rayon,
                    r.nextInt(100)), "rayon : independant de la reserve");

            int qReserve = CibleStockEtat.quantiteSuggeree(CibleStockEtat.RESERVE, seuilMin, seuilReserve, rayon,
                    reserve);
            int attendu = Math.max(1, (seuilReserve != null ? seuilReserve : 0) - Math.max(0, reserve));
            assertEquals(attendu, qReserve, "reserve : seuil reserve - stock reserve");
            assertEquals(qReserve, CibleStockEtat.quantiteSuggeree(CibleStockEtat.RESERVE, r.nextInt(100), seuilReserve,
                    r.nextInt(100), reserve), "reserve : independant du rayon");
            assertTrue(qRayon >= 1 && qReserve >= 1, "jamais moins de 1");
        }
    }
}
