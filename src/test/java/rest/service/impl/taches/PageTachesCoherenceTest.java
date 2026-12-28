package rest.service.impl.taches;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Pages des taches en attente : aucune tache perdue ni en double, tri sur toute la liste, « Vider » sur toute la liste.
 */
class PageTachesCoherenceTest {

    private static final String[] TYPES = { TachesInternes.DECONDITIONNEMENT, TachesInternes.PRIX_MODIFIE,
            TachesInternes.VENTE_STOCK_NUL, TachesInternes.BL_TVA };
    private static final String[] ETATS = { TachesInternes.EN_ATTENTE, TachesInternes.FAITE, TachesInternes.ANNULEE };
    private static final String[] CHAMPS = { "", "libelle", "stockRayon", "creeLe" };

    private static JSONObject liste(Random r, int n) {
        JSONArray data = new JSONArray();
        for (int i = 0; i < n; i++) {
            data.put(new JSONObject().put("id", "T" + i).put("type", TYPES[r.nextInt(4)])
                    .put("statut", ETATS[r.nextInt(3)]).put("libelle", "Article " + (char) ('A' + r.nextInt(26)))
                    .put("stockRayon", r.nextInt(5) == 0 ? JSONObject.NULL : r.nextInt(400) - 20)
                    .put("creeLe", String.format("2026-12-%02d 10:00", 1 + r.nextInt(28))));
        }
        return new JSONObject().put("success", true).put("data", data).put("total", n).put("delai", 120);
    }

    @Test
    void lesPagesRassembleesRendentLaListeEntiere() {
        Random r = new Random(28122026L);
        for (int cas = 0; cas < 2000; cas++) {
            int n = r.nextInt(180);
            int taille = 1 + r.nextInt(60);
            String champ = CHAMPS[r.nextInt(CHAMPS.length)];
            boolean desc = r.nextBoolean();
            String tri = champ.isEmpty() ? null : new JSONArray()
                    .put(new JSONObject().put("property", champ).put("direction", desc ? "DESC" : "ASC")).toString();
            JSONObject liste = liste(r, n);
            Set<String> attendusAVider = new HashSet<>();
            for (int i = 0; i < n; i++) {
                JSONObject t = liste.getJSONArray("data").getJSONObject(i);
                if ("EN_ATTENTE".equals(t.getString("statut")) && !"BL_TVA".equals(t.getString("type"))) {
                    attendusAVider.add(t.getString("id"));
                }
            }
            List<JSONObject> vus = new ArrayList<>();
            for (int de = 0; de < Math.max(1, n); de += taille) {
                JSONObject p = PageTaches.page(liste, de, taille, tri, null);
                assertEquals(n, p.getInt("total"));
                assertEquals(120, p.getInt("delai"));
                assertTrue(p.getJSONArray("data").length() <= taille);
                Set<String> aVider = new HashSet<>();
                p.getJSONArray("aVider").forEach(x -> aVider.add(x.toString()));
                assertEquals(attendusAVider, aVider);
                p.getJSONArray("data").forEach(x -> vus.add((JSONObject) x));
            }
            Set<String> ids = new HashSet<>();
            vus.forEach(x -> ids.add(x.getString("id")));
            assertEquals(n, vus.size());
            assertEquals(n, ids.size());
            for (int i = 1; i < vus.size(); i++) {
                if (champ.isEmpty()) {
                    assertEquals("T" + i, vus.get(i).getString("id"), "sans tri, l'ordre du service");
                } else {
                    int c = PageTaches.comparer(vus.get(i - 1).opt(champ), vus.get(i).opt(champ));
                    assertTrue(desc ? c >= 0 : c <= 0);
                }
            }
            if (n > 0) {
                String id = "T" + r.nextInt(n);
                JSONObject p = PageTaches.page(liste, 0, taille, tri, id);
                assertEquals(0, p.getInt("debut") % taille);
                assertTrue(p.getJSONArray("data").toString().contains("\"" + id + "\""));
            }
        }
    }

    @Test
    void demandesHorsLimitesOuIllisibles() {
        JSONObject liste = liste(new Random(1), 10);
        assertEquals(0, PageTaches.page(liste, 500, 50, null, null).getJSONArray("data").length());
        assertEquals(10,
                PageTaches.page(liste, -5, Integer.MAX_VALUE, "pas du json", "inconnue").getJSONArray("data").length());
        assertEquals(10, PageTaches.page(liste, 0, 50, "[]", "").getInt("total"));
    }
}
