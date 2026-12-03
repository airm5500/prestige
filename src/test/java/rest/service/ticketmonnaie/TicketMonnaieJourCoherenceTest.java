package rest.service.ticketmonnaie;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import org.json.JSONObject;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Retour du 03/12 : rapport du ticket monnaie dans la carte « Mouvements de caisse du jour ». Sur 3 000 journees tirees
 * au hasard (graine fixe), des tickets vivent sur plusieurs jours (creation, utilisations partielles, remboursements,
 * annulation, corrections dans les deux sens, jamais de solde negatif) :
 * <ul>
 * <li>encours de debut = somme des soldes de la veille au soir ; encours de fin = somme des soldes du soir ;</li>
 * <li>fin = debut + crees - utilises - rembourses - annules + corrections ;</li>
 * <li>nombres et montants par type = mouvements du jour ; encours jamais negatif.</li>
 * </ul>
 */
class TicketMonnaieJourCoherenceTest {

    static final String[] TYPES = { "CREATION", "UTILISATION", "REMBOURSEMENT", "ANNULATION", "CORRECTION" };

    @Test
    @DisplayName("Coherence : 3 000 journees, encours de fin = debut + mouvements du jour = somme des soldes")
    void journees() {
        Random r = new Random(20261203L);
        int avecCorrection = 0, avecAnnulation = 0, vides = 0;
        for (int essai = 0; essai < 3000; essai++) {
            int jours = 1 + r.nextInt(4), jour = r.nextInt(jours);
            List<long[]> soldes = new ArrayList<>(); // {solde}
            long debut = 0;
            Map<String, long[]> attendu = new LinkedHashMap<>(); // type -> {nombre, montant, signe}
            List<Object[]> lignes = new ArrayList<>();
            for (int d = 0; d <= jour; d++) {
                if (d == jour) {
                    debut = soldes.stream().mapToLong(x -> x[0]).sum();
                }
                int n = r.nextInt(7);
                for (int k = 0; k < n; k++) {
                    String type;
                    long montant, sens;
                    long[] t = soldes.isEmpty() || r.nextInt(3) == 0 ? null : soldes.get(r.nextInt(soldes.size()));
                    if (t == null) {
                        t = new long[] { 0 };
                        soldes.add(t);
                        type = "CREATION";
                        montant = 25 + 25 * r.nextInt(80);
                        sens = 1;
                    } else if (t[0] == 0) {
                        type = "CORRECTION";
                        montant = 5 + r.nextInt(500);
                        sens = 1;
                    } else {
                        int c = r.nextInt(10);
                        type = c < 5 ? "UTILISATION" : c < 7 ? "REMBOURSEMENT" : c < 8 ? "ANNULATION" : "CORRECTION";
                        sens = "CORRECTION".equals(type) && r.nextBoolean() ? 1 : -1;
                        montant = "ANNULATION".equals(type) ? t[0]
                                : sens > 0 ? 1 + r.nextInt(300) : 1 + (long) r.nextInt((int) t[0]);
                    }
                    t[0] += sens * montant;
                    assertTrue(t[0] >= 0);
                    if (d == jour) {
                        long[] a = attendu.computeIfAbsent(type, x -> new long[3]);
                        a[0]++;
                        a[1] += montant;
                        a[2] += sens * montant;
                    }
                }
            }
            for (Map.Entry<String, long[]> e : attendu.entrySet()) {
                // comme la requete : SUM rend un decimal, COUNT un entier long
                lignes.add(new Object[] { e.getKey(), e.getValue()[0], new java.math.BigDecimal(e.getValue()[1]),
                        new java.math.BigDecimal(e.getValue()[2]) });
            }
            JSONObject b = TicketMonnaieJour.bilan(debut, lignes);
            long fin = soldes.stream().mapToLong(x -> x[0]).sum();
            assertEquals(debut, b.getLong("encoursDebut"), "essai " + essai);
            assertEquals(fin, b.getLong("encoursFin"), "essai " + essai);
            assertTrue(b.getLong("encoursFin") >= 0);
            assertEquals(b.getLong("encoursFin"), b.getLong("encoursDebut")
                    + b.getJSONObject("crees").getLong("montant") - b.getJSONObject("utilises").getLong("montant")
                    - b.getJSONObject("rembourses").getLong("montant") - b.getJSONObject("annules").getLong("montant")
                    + b.getJSONObject("corrections").getLong("montant"), "essai " + essai);
            String[] cles = { "crees", "utilises", "rembourses", "annules", "corrections" };
            for (int i = 0; i < TYPES.length; i++) {
                long[] a = attendu.getOrDefault(TYPES[i], new long[3]);
                assertEquals(a[0], b.getJSONObject(cles[i]).getLong("nombre"));
                assertEquals(i == 4 ? a[2] : a[1], b.getJSONObject(cles[i]).getLong("montant"));
            }
            avecCorrection += attendu.containsKey("CORRECTION") ? 1 : 0;
            avecAnnulation += attendu.containsKey("ANNULATION") ? 1 : 0;
            vides += attendu.isEmpty() ? 1 : 0;
        }
        assertTrue(avecCorrection > 200 && avecAnnulation > 200 && vides > 100,
                avecCorrection + "/" + avecAnnulation + "/" + vides);
    }

    @Test
    @DisplayName("Journee sans mouvement : tout a zero, encours de fin = debut")
    void sansMouvement() {
        JSONObject b = TicketMonnaieJour.bilan(4250, new ArrayList<>());
        assertEquals(4250, b.getLong("encoursFin"));
        assertEquals(0, b.getLong("variation"));
        assertEquals(0, b.getJSONObject("crees").getLong("nombre"));
    }
}
