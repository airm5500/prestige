package rest.service.impl.retour;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/** Retour fournisseur (28/12) : part du rayon + part de la reserve = quantite, jamais plus que le stock. */
class RepartitionRetourCoherenceTest {

    private static final int CAS = 20000;

    @Test
    void laPropositionPrendLeRayonDAbordEtTientToujoursDansLeStock() {
        Random h = new Random(28122026);
        for (int i = 0; i < CAS; i++) {
            int rayon = h.nextInt(20) - 2, reserve = h.nextInt(15), recue = h.nextInt(25), deja = h.nextInt(recue + 1);
            int max = RepartitionRetour.maximum(recue, deja, rayon, reserve);
            assertTrue(max >= 0 && max <= recue - deja && max <= Math.max(0, rayon) + reserve);
            for (int q = 0; q <= max; q++) {
                int r = RepartitionRetour.reserveProposee(q, rayon, reserve);
                assertTrue(r >= 0 && r <= q && r <= reserve, "part de la reserve");
                assertTrue(q - r <= Math.max(0, rayon), "part du rayon");
                if (r > 0) {
                    assertEquals(Math.max(0, rayon), q - r, "la reserve ne sert qu'une fois le rayon epuise");
                }
                assertNull(RepartitionRetour.manque(q - r, r, Math.max(0, rayon), reserve));
            }
        }
    }

    @Test
    void uneSortieReduiteGardeLeRayonEtRendLaReserveDAbord() {
        Random h = new Random(921);
        for (int i = 0; i < CAS; i++) {
            int demandee = 1 + h.nextInt(30), reserve = h.nextInt(demandee + 1), sortie = h.nextInt(demandee + 1);
            int r = RepartitionRetour.reserveApresReduction(demandee, reserve, sortie);
            assertTrue(r >= 0 && r <= reserve && r <= sortie);
            assertEquals(Math.min(sortie, demandee - reserve), sortie - r, "rayon d'abord");
        }
        assertEquals(4, RepartitionRetour.reserveApresReduction(10, 4, 10));
        assertEquals(0, RepartitionRetour.reserveApresReduction(10, 4, 0));
    }

    @Test
    void sansReserveLaRegleEstCelleDAvant() {
        for (int q = 0; q < 30; q++) {
            for (int dispo = 0; dispo < 30; dispo++) {
                assertEquals(q > dispo, RepartitionRetour.manque(q, 0, dispo, 99) != null);
            }
            assertEquals(0, RepartitionRetour.reserveApresReduction(q, 0, q / 2));
        }
        assertEquals("5 en stock, 7 à retourner", RepartitionRetour.manque(7, 0, 5, 0));
        assertNotNull(RepartitionRetour.manque(2, 4, 2, 3));
        assertNull(RepartitionRetour.manque(0, 4, -1, 4), "rayon negatif : tout de la reserve reste possible");
        assertEquals(0, RepartitionRetour.borner(null, 5));
        assertEquals(5, RepartitionRetour.borner(9, 5));
    }
}
