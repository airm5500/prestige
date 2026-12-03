package rest.service.suggestion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 03/12, point 2 : contrôle d'une suggestion traitée par pointage. Par produit : quantité sortie, stock
 * théorique de la destination (information), stock réel compté. Le rapport s'appuie sur le stock réel : écart = réel −
 * théorique, somme des écarts = somme des réels − somme des théoriques, conformes + écarts = lignes. Saisie refusée si
 * un réel manque, est négatif ou démesuré. Vérifié sur 20 000 tirages (graine fixe).
 */
class PointageControleCoherenceTest {

    @Test
    void exemple() {
        List<PointageControle.Ligne> l = new ArrayList<>();
        l.add(new PointageControle.Ligne(4, 9, 9));
        l.add(new PointageControle.Ligne(3, 12, 10));
        l.add(new PointageControle.Ligne(1, 0, 2));
        PointageControle.Bilan b = PointageControle.bilan(l);
        assertEquals(3, b.lignes);
        assertEquals(1, b.conformes);
        assertEquals(2, b.ecarts);
        assertEquals(8, b.totalSorti);
        assertEquals(21, b.totalTheorique);
        assertEquals(21, b.totalReel);
        assertEquals(0, b.totalEcart, "−2 et +2 se compensent au total");
        assertEquals(-2, l.get(1).ecart());
        assertEquals("Écart", l.get(1).verdict());
        assertEquals("Conforme", l.get(0).verdict());
    }

    @Test
    void saisieRefusee() {
        assertNotNull(PointageControle.refusSaisie(null), "réel manquant");
        assertNotNull(PointageControle.refusSaisie(-1), "négatif");
        assertNotNull(PointageControle.refusSaisie(PointageControle.REEL_MAX + 1), "démesuré");
        assertNull(PointageControle.refusSaisie(0), "zéro admis");
        assertNull(PointageControle.refusSaisie(PointageControle.REEL_MAX));
    }

    @Test
    void vingtMilleTirages() {
        Random r = new Random(20261203L);
        for (int t = 0; t < 20000; t++) {
            int n = 1 + r.nextInt(15);
            List<PointageControle.Ligne> l = new ArrayList<>();
            long sorti = 0, theo = 0, reel = 0;
            int conformes = 0;
            for (int i = 0; i < n; i++) {
                int s = 1 + r.nextInt(r.nextBoolean() ? 3 : 200);
                int th = r.nextInt(6) == 0 ? 0 : r.nextInt(500);
                int re = r.nextInt(3) == 0 ? th : (r.nextInt(6) == 0 ? 0 : r.nextInt(500));
                l.add(new PointageControle.Ligne(s, th, re));
                sorti += s;
                theo += th;
                reel += re;
                if (th == re) {
                    conformes++;
                }
            }
            String cas = "tirage " + t;
            PointageControle.Bilan b = PointageControle.bilan(l);
            assertEquals(n, b.lignes, cas);
            assertEquals(n, b.conformes + b.ecarts, cas);
            assertEquals(conformes, b.conformes, cas);
            assertEquals(sorti, b.totalSorti, cas);
            assertEquals(theo, b.totalTheorique, cas);
            assertEquals(reel, b.totalReel, cas);
            assertEquals(reel - theo, b.totalEcart, cas);
            long somme = 0;
            for (PointageControle.Ligne x : l) {
                assertEquals(x.reel - x.theorique, x.ecart(), cas);
                assertTrue(x.reel >= 0 && x.theorique >= 0, cas);
                somme += x.ecart();
            }
            assertEquals(b.totalEcart, somme, cas);
        }
    }
}
