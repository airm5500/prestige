package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Plan du 27/12, points 7 et 8 : periode, etat « déjà en commande », saisie manuelle des ruptures (graine fixe). */
class RupturesPlan2712CoherenceTest {

    private static final LocalDate JOUR = LocalDate.of(2026, 12, 27);

    @Test
    void periodeToujoursDansLOrdre() {
        Random r = new Random(20261227L);
        for (int c = 0; c < 5000; c++) {
            LocalDate jour = JOUR.minusDays(r.nextInt(1500));
            int n = 1 + r.nextInt(24);
            assertEquals(jour.minusDays(n), RupturesASuggererService.debut(n, null, jour));
            assertEquals(jour.minusMonths(n), RupturesASuggererService.debut(null, n, jour));
            assertEquals(jour.minusMonths(n), RupturesASuggererService.debut(r.nextInt(700), n, jour), "mois saisi");
            assertFalse(RupturesASuggererService.debut(r.nextInt(), r.nextInt(), jour).isAfter(jour));
        }
        assertEquals(JOUR.minusDays(90), RupturesASuggererService.debut(null, null, JOUR));
        assertEquals(JOUR.minusDays(90), RupturesASuggererService.debut(0, -2, JOUR));
        assertEquals(JOUR.minusDays(730), RupturesASuggererService.debut(99999, null, JOUR));
        assertEquals(JOUR.minusMonths(24), RupturesASuggererService.debut(null, 99999, JOUR));
    }

    @Test
    void laCommandeLEmporteSurLaSuggestion() {
        assertEquals("commande", RupturesASuggererService.etat(true, true));
        assertEquals("commande", RupturesASuggererService.etat(true, false));
        assertEquals("suggestion", RupturesASuggererService.etat(false, true));
        assertEquals("", RupturesASuggererService.etat(false, false));
    }

    @Test
    void saisieAccepteeSeulementSiComplete() {
        Random r = new Random(20261229L);
        int acceptees = 0;
        for (int c = 0; c < 10000; c++) {
            String produit = r.nextInt(5) == 0 ? " " : "P", grossiste = r.nextInt(5) == 0 ? null : "G";
            LocalDate date = r.nextInt(8) == 0 ? null : JOUR.plusDays(r.nextInt(6) - 4);
            int qte = r.nextInt(12) - 1;
            String commentaire = "c".repeat(r.nextInt(3) == 0 ? 250 + r.nextInt(10) : r.nextInt(50));
            boolean valide = "P".equals(produit) && grossiste != null && date != null && !date.isAfter(JOUR) && qte >= 1
                    && commentaire.length() <= 255;
            String refus = RuptureManuelleService.refus(produit, grossiste, date, qte, commentaire, JOUR);
            assertEquals(valide, refus == null, refus);
            acceptees += valide ? 1 : 0;
        }
        assertTrue(acceptees > 1000);
        assertNotNull(RuptureManuelleService.refus("P", "G", JOUR, 100000, "", JOUR));
        assertNull(RuptureManuelleService.refus("P", "G", JOUR, 99999, null, JOUR));
    }

    /** Relecture : -01 retiree, la suivante est -03, pas une seconde -02. */
    @Test
    void referenceJamaisReprise() {
        assertEquals(0, RuptureManuelleService.dernierRang(java.util.List.of()));
        assertEquals(2, RuptureManuelleService.dernierRang(java.util.List.of("M261227-02")));
        assertEquals(12,
                RuptureManuelleService.dernierRang(java.util.Arrays.asList("M261227-12", null, "M261227-3", "x")));
    }

    @Test
    void referencesDuJourToutesDifferentes() {
        Set<String> vues = new HashSet<>();
        for (int j = 0; j < 400; j++) {
            for (int n = 0; n < 5; n++) {
                assertTrue(vues.add(RuptureManuelleService.reference(JOUR.minusDays(j), n)));
            }
        }
        assertEquals("M261227-01", RuptureManuelleService.reference(JOUR, 0));
    }
}
