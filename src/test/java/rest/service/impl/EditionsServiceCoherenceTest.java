package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashMap;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;

/** Suite du plan du 27/12, point 2 : regles de calcul et de confidentialite des nouveaux etats. */
class EditionsServiceCoherenceTest {

    private static long total(Object lignes) {
        long t = 0;
        for (String l : String.valueOf(lignes).split("\n")) {
            t += Long.parseLong(l.replaceAll("[^0-9-]", ""));
        }
        return t;
    }

    @Test
    void htPlusTvaEgaleTtcParTauxEtAuTotal() {
        Random h = new Random(27122026L);
        for (int i = 0; i < 20000; i++) {
            Map<Integer, double[]> parTaux = new HashMap<>();
            long brut = 0;
            double ht = 0;
            for (int n = 1 + h.nextInt(12); n > 0; n--) {
                int taux = new int[] { 0, 9, 18 }[h.nextInt(3)], ttc = h.nextInt(4) == 0 ? 0 : h.nextInt(500000);
                double[] t = parTaux.computeIfAbsent(taux, k -> new double[2]);
                t[0] += ttc / (1 + taux / 100d);
                t[1] += ttc;
                brut += ttc;
                ht += ttc / (1 + taux / 100d);
            }
            Map<String, Object> p = new HashMap<>();
            long tva = EditionsService.poserTva(p, parTaux);
            assertEquals(brut, total(p.get("P_TVA_TTC")));
            assertEquals(tva, total(p.get("P_TVA_MONTANT")));
            /* meme TVA totale que l'ancienne facture : ecart tronque, jamais arrondi au-dessus */
            assertTrue(Math.abs(tva - (brut - ht)) < 1.001 && tva <= brut - ht + 1e-6,
                    "TVA " + tva + " pour " + (brut - ht));
            assertEquals(brut - tva, total(p.get("P_TVA_HT")));
            assertTrue(tva >= 0 && tva <= brut * 18 / 118 + 2, "TVA hors bornes : " + tva + " pour " + brut);
        }
    }

    @Test
    void sansDroitLeStockMachineNeSortJamais() {
        Random h = new Random(5L);
        for (int i = 0; i < 5000; i++) {
            int initial = h.nextInt(60) - 5, compte = h.nextInt(60);
            boolean resultat = h.nextBoolean(), montrer = h.nextBoolean(), reserve = h.nextBoolean();
            Map<String, Object> m = new HashMap<>();
            m.put("initial", initial);
            m.put("compte", compte);
            EditionsService.preparer(m, resultat, montrer, reserve);
            if (montrer) {
                assertEquals(initial, m.get("stock"));
                if (resultat) {
                    assertEquals((long) compte - initial, m.get("ecart"));
                }
            } else {
                assertNull(m.get("stock"));
                assertNull(m.get("ecart"));
                assertFalse(initial != compte && Integer.valueOf(initial).equals(m.get("initial")));
            }
        }
    }

    @Test
    void filtresEtSignes() {
        assertEquals("<=", EditionsService.signe("LESSOREQUAL"));
        assertNull(EditionsService.signe("; DROP"));
        assertNull(EditionsService.signe(null));
        assertEquals("", EditionsService.conditionFiltre("ALL"));
        assertEquals("", EditionsService.conditionFiltre(null));
        assertEquals(" AND 1 = 0", EditionsService.conditionFiltre("AUTRE"));
        assertEquals("Tous les écarts", EditionsService.libelleFiltre("MANQUANTSURPLUS"));
        assertEquals("Inventaire_ete_n_1_", EditionsService.nomFichier("Inventaire été n° 1"));
        assertEquals("", EditionsService.nomFichier(null));
    }

    @Test
    void ligneDeRequete() {
        Map<String, Object> m = EditionsService.ligne(new String[] { "cip", "prix:n", "vide", "code" },
                new Object[] { " 123 ", 45, null, 7 });
        assertEquals("123", m.get("cip"));
        assertEquals(45, m.get("prix"));
        assertNull(m.get("vide"));
        assertEquals("7", m.get("code"));
    }
}
