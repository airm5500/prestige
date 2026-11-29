package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 29/11 : le chiffre d'affaires d'une longue periode est lu par morceaux disjoints, en parallele, puis les
 * lignes de meme regroupement sont additionnees. Regles verifiees (graine fixe, milliers de cas) : les morceaux
 * couvrent la periode jour pour jour, sans trou ni recouvrement, six au plus, d'un seul tenant sous quatre mois ; la
 * fusion des morceaux donne, cle par cle, les memes sommes qu'une requete unique (valeurs nulles ignorees, decimales
 * conservees jusqu'a la conversion).
 */
public class CaZoneGeoMorceauxCoherenceTest {

    @Test
    public void lesMorceauxCouvrentLaPeriodeSansTrouNiRecouvrement() {
        Random r = new Random(29112026L);
        for (int cas = 0; cas < 5000; cas++) {
            LocalDate debut = LocalDate.of(2020, 1, 1).plusDays(r.nextInt(2500));
            LocalDate fin = debut.plusDays(r.nextInt(cas % 5 == 0 ? 120 : 1500));
            List<LocalDate[]> m = CaZoneGeoServiceImpl.morceaux(debut, fin);
            assertTrue(m.size() >= 1 && m.size() <= 6, "cas " + cas + " : " + m.size() + " morceaux");
            assertEquals(debut, m.get(0)[0], "cas " + cas);
            assertEquals(fin, m.get(m.size() - 1)[1], "cas " + cas);
            for (int i = 0; i < m.size(); i++) {
                assertTrue(!m.get(i)[1].isBefore(m.get(i)[0]), "cas " + cas + " : morceau vide");
                if (i > 0) {
                    assertEquals(m.get(i - 1)[1].plusDays(1), m.get(i)[0], "cas " + cas + " : trou ou recouvrement");
                    assertEquals(1, m.get(i)[0].getDayOfMonth(), "cas " + cas + " : un morceau commence un 1er");
                }
            }
            long mois = java.time.temporal.ChronoUnit.MONTHS.between(debut.withDayOfMonth(1), fin.withDayOfMonth(1))
                    + 1;
            if (mois < 4) {
                assertEquals(1, m.size(), "cas " + cas + " : courte periode d'un seul tenant");
            }
        }
    }

    /** Une ligne de la requete : 5 colonnes de cle, 5 sommes (ca, qte, tva, achat, remise), 4 colonnes de cle. */
    private static Object[] ligne(Random r, String[] cle) {
        Object[] l = new Object[14];
        for (int i = 0; i < 5; i++) {
            l[i] = cle[i];
        }
        l[5] = BigDecimal.valueOf(r.nextInt(2_000_000) - 100_000);
        l[6] = BigDecimal.valueOf(r.nextInt(50));
        l[7] = r.nextInt(10) == 0 ? null : BigDecimal.valueOf(r.nextInt(300_000), 2); // TVA avec decimales
        l[8] = BigDecimal.valueOf(r.nextInt(1_500_000), r.nextInt(3));
        l[9] = r.nextInt(5) == 0 ? BigDecimal.ZERO : BigDecimal.valueOf(r.nextInt(20_000));
        for (int i = 10; i < 14; i++) {
            l[i] = cle[i - 5];
        }
        return l;
    }

    @Test
    public void laFusionDesMorceauxEgaleLaSommeUnique() {
        Random r = new Random(2911L);
        String[] zones = { "Z1", "Z2", null };
        String[] familles = { "F1", "F2", "F3" };
        String[] tranches = { "2024", "2025", "2026" };
        for (int cas = 0; cas < 3000; cas++) {
            int nbMorceaux = 1 + r.nextInt(6);
            List<List<Object[]>> morceaux = new ArrayList<>();
            Map<List<Object>, BigDecimal[]> attendu = new LinkedHashMap<>();
            for (int m = 0; m < nbMorceaux; m++) {
                List<Object[]> lignes = new ArrayList<>();
                Map<String, Boolean> vues = new LinkedHashMap<>();
                for (int i = 0; i < r.nextInt(15); i++) {
                    String[] cle = { zones[r.nextInt(3)], "z", familles[r.nextInt(3)], "f", tranches[r.nextInt(3)],
                            r.nextBoolean() ? "G1" : null, "g", "L1", "l" };
                    if (vues.put(Arrays.toString(cle), true) != null) {
                        continue; // un morceau n'a qu'une ligne par cle, comme un GROUP BY
                    }
                    Object[] l = ligne(r, cle);
                    lignes.add(l);
                    List<Object> k = new ArrayList<>(Arrays.asList(l).subList(0, 5));
                    k.addAll(Arrays.asList(l).subList(10, 14));
                    BigDecimal[] somme = attendu.computeIfAbsent(k, x -> new BigDecimal[5]);
                    for (int c = 0; c < 5; c++) {
                        BigDecimal v = (BigDecimal) l[5 + c];
                        somme[c] = somme[c] == null ? v : v == null ? somme[c] : somme[c].add(v);
                    }
                }
                morceaux.add(lignes);
            }
            List<Object[]> fusion = CaZoneGeoServiceImpl.fusionner(morceaux);
            assertEquals(attendu.size(), fusion.size(), "cas " + cas + " : une ligne par cle");
            for (Object[] l : fusion) {
                List<Object> k = new ArrayList<>(Arrays.asList(l).subList(0, 5));
                k.addAll(Arrays.asList(l).subList(10, 14));
                BigDecimal[] somme = attendu.get(k);
                for (int c = 0; c < 5; c++) {
                    assertEquals(somme[c], l[5 + c], "cas " + cas + " colonne " + (5 + c));
                }
            }
        }
    }
}
