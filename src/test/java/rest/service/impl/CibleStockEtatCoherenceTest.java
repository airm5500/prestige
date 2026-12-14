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
 * <li>comparaison : chaque operateur de l'ecran (LESS, MORE, EQUAL, LESSOREQUAL, MOREOREQUAL) suit sa definition, un
 * operateur vide ou inconnu retient tout.</li>
 * </ul>
 */
class CibleStockEtatCoherenceTest {

    private static final String[] VARIANTES = { "RESERVE", "reserve", " Reserve ", "RAYON", "rayon", "", null, "TOTAL",
            "RESERV", "RÉSERVE" };
    private static final String[] OPERATEURS = { "LESS", "MORE", "EQUAL", "LESSOREQUAL", "MOREOREQUAL", "", "%%",
            "SEUIL", "AUTRE" };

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

            String op = OPERATEURS[r.nextInt(OPERATEURS.length)];
            int stock = r.nextInt(30) - 5;
            int valeur = r.nextInt(30) - 5;
            boolean retenu;
            switch (op) {
            case "LESS":
                retenu = stock < valeur;
                break;
            case "MORE":
                retenu = stock > valeur;
                break;
            case "EQUAL":
                retenu = stock == valeur;
                break;
            case "LESSOREQUAL":
                retenu = stock <= valeur;
                break;
            case "MOREOREQUAL":
                retenu = stock >= valeur;
                break;
            default:
                retenu = true;
            }
            if (!"SEUIL".equals(op)) {
                assertEquals(retenu, CibleStockEtat.retenu(op, valeur, stock, null), op + " " + stock + " " + valeur);
            }
        }
        // seuil atteint : stock <= seuil (seuil de reappro pour le rayon, seuil reserve pour la reserve)
        assertTrue(CibleStockEtat.retenu("SEUIL", 0, 4, 4));
        assertTrue(!CibleStockEtat.retenu("SEUIL", 0, 5, 4));
        assertTrue(CibleStockEtat.retenu("SEUIL", 0, 0, null));
    }
}
