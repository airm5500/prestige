package rest.service.impl.fusion;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Case « Inclure les fiches fusionnees » : la somme, annee par annee et mois par mois, des ventes de la fiche gardee et
 * des fiches absorbees ; aucune vente perdue ni comptee deux fois (milliers de cas, graine fixe).
 */
class VentesFusionneesCoherenceTest {

    private static final String[] MOIS = { "January", "February", "March", "April", "May", "June", "July", "August",
            "September", "October", "November", "December" };

    @Test
    void sommeParAnneeEtParMois() {
        Random r = new Random(20261213L);
        for (int k = 0; k < 3000; k++) {
            int n = 1 + r.nextInt(4);
            List<JSONArray> tableaux = new ArrayList<>();
            Map<String, Long> attendu = new HashMap<>();
            long total = 0;
            for (int i = 0; i < n; i++) {
                JSONArray t = new JSONArray();
                int annees = r.nextInt(4);
                for (int a = 0; a < annees; a++) {
                    int annee = 2023 + r.nextInt(4);
                    JSONObject o = new JSONObject().put("int_YEAR", annee);
                    for (String m : MOIS) {
                        if (r.nextInt(3) > 0) {
                            int v = r.nextInt(500);
                            o.put(m, String.valueOf(v));
                            attendu.merge(annee + m, (long) v, Long::sum);
                            total += v;
                        }
                    }
                    t.put(o);
                }
                tableaux.add(t);
            }
            JSONArray res = VentesFusionnees.additionner(tableaux);
            long somme = 0;
            int anneePrecedente = Integer.MAX_VALUE;
            for (int i = 0; i < res.length(); i++) {
                JSONObject o = res.getJSONObject(i);
                int annee = o.getInt("int_YEAR");
                assertEquals(true, annee < anneePrecedente, "une ligne par annee, la plus recente en premier");
                anneePrecedente = annee;
                for (String m : MOIS) {
                    if (o.has(m)) {
                        long v = Long.parseLong(o.getString(m));
                        assertEquals((long) attendu.getOrDefault(annee + m, 0L), v, "cas " + k + " " + annee + " " + m);
                        somme += v;
                    }
                }
            }
            assertEquals(total, somme, "aucune vente perdue ni comptee deux fois, cas " + k);
        }
    }
}
