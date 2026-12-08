package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Retours du 07/12, point 3 : lignes d'unites gratuites (prix a 0) d'un BL DPCI dans la liste des produits a creer. Cas
 * de l'officine (DICLO SUPPO 100MG BT10 : 10 payees a 1506 / 2305 et 1 UG), puis des milliers de listes tirees au
 * hasard (graine fixe) : lignes payees et d'UG dans tous les ordres, codes repetes, code sans ligne payee, code vide,
 * quantites de 0 a 40, UG deja portees par une ligne (import en masse).
 * <p>
 * Regles : par code, total des boites payees inchange et total des UG (UG + quantite des lignes d'UG) inchange ; une
 * ligne d'UG n'a jamais de boite payee ; aucune ligne d'UG ne reste a cote d'une ligne payee du meme code ; un code
 * sans ligne payee garde une seule ligne ; les lignes payees restent toutes, dans l'ordre ; l'entree n'est pas
 * modifiee.
 */
class FusionUgReconciliationCoherenceTest {

    private static final long GRAINE = 20261207L;

    private static JSONObject ligne(String cip, int cmdeL, int ug, int pa, int pv) {
        return new JSONObject().put("cip", cip).put("libelle", "P " + cip).put("cmde", cmdeL).put("cmdeL", cmdeL)
                .put("ug", ug).put("prixAchat", pa).put("prixUn", pv);
    }

    @Test
    @DisplayName("Cas de l'officine : DICLO SUPPO, une seule ligne, 10 payées et 1 UG")
    void casOfficine() {
        JSONArray entree = new JSONArray().put(ligne("8530140", 1, 0, 0, 0)).put(ligne("8530140", 10, 0, 1506, 2305));
        String avant = entree.toString();
        JSONArray s = FusionUgReconciliation.dpci(entree);
        assertEquals(1, s.length(), s.toString());
        JSONObject l = s.getJSONObject(0);
        assertEquals(10, l.getInt("cmdeL"));
        assertEquals(1, l.getInt("ug"));
        assertEquals(1506, l.getInt("prixAchat"));
        assertEquals(2305, l.getInt("prixUn"));
        assertEquals(avant, entree.toString(), "l'entrée n'est pas modifiée");
    }

    @Test
    @DisplayName("Code sans ligne payée : une seule ligne, UG cumulées, aucune boîte payée")
    void ugSeules() {
        JSONArray s = FusionUgReconciliation.dpci(new JSONArray().put(ligne("111", 2, 0, 0, 0))
                .put(ligne("222", 3, 0, 5, 7)).put(ligne("111", 4, 0, 0, 0)));
        assertEquals(2, s.length(), s.toString());
        assertEquals("111", s.getJSONObject(0).getString("cip"));
        assertEquals(0, s.getJSONObject(0).getInt("cmdeL"));
        assertEquals(6, s.getJSONObject(0).getInt("ug"));
        assertEquals(3, s.getJSONObject(1).getInt("cmdeL"));
        assertEquals(0, s.getJSONObject(1).getInt("ug"));
    }

    @Test
    @DisplayName("Code vide et lignes payées répétées : jamais fusionnées")
    void codeVideEtPayeesRepetees() {
        JSONArray s = FusionUgReconciliation.dpci(new JSONArray().put(ligne("", 1, 0, 0, 0)).put(ligne("", 2, 0, 0, 0))
                .put(ligne("333", 1, 0, 9, 9)).put(ligne("333", 2, 0, 8, 8)).put(ligne("333", 5, 0, 0, 0)));
        assertEquals(4, s.length(), s.toString());
        assertEquals(5, s.getJSONObject(2).getInt("ug"), "UG sur la première ligne payée");
        assertEquals(0, s.getJSONObject(3).getInt("ug"));
    }

    @Test
    @DisplayName("Marqueur « ligneUg » de la lecture du fichier : il prime sur les prix tronqués (0,5 lu, 0 affiché)")
    void marqueurLigneUg() {
        /* contre-verification Codex du 07/12 : ligne payee a 0.5 / 0.5, prix tronques a 0 dans la liste */
        JSONObject payee = ligne("444", 4, 0, 0, 0).put("ligneUg", false);
        JSONObject ug = ligne("444", 2, 0, 0, 0).put("ligneUg", true);
        JSONArray s = FusionUgReconciliation.dpci(new JSONArray().put(payee).put(ug));
        assertEquals(1, s.length(), s.toString());
        assertEquals(4, s.getJSONObject(0).getInt("cmdeL"));
        assertEquals(2, s.getJSONObject(0).getInt("ug"));
        /* sans marqueur (reconciliation enregistree avant), la regle des prix nuls s'applique comme avant */
        JSONArray t = FusionUgReconciliation.dpci(new JSONArray().put(ligne("555", 3, 0, 0, 0)));
        assertEquals(0, t.getJSONObject(0).getInt("cmdeL"));
        assertEquals(3, t.getJSONObject(0).getInt("ug"));
        /* marqueur faux sur une ligne a prix non nuls, vrai sur une ligne a prix non nuls : le marqueur decide */
        JSONArray u = FusionUgReconciliation.dpci(new JSONArray().put(ligne("666", 5, 0, 7, 9).put("ligneUg", true)));
        assertEquals(0, u.getJSONObject(0).getInt("cmdeL"));
        assertEquals(5, u.getJSONObject(0).getInt("ug"));
    }

    @Test
    @DisplayName("Liste vide ou absente")
    void vide() {
        assertEquals(0, FusionUgReconciliation.dpci(new JSONArray()).length());
        assertEquals(0, FusionUgReconciliation.dpci(null).length());
    }

    @Test
    @DisplayName("Milliers de listes tirées au hasard : totaux par code conservés, une ligne d'UG jamais à côté d'une payée")
    void hasard() {
        Random r = new Random(GRAINE);
        String[] codes = { "8530140", "3232018", "37373701", "1000001", "" };
        int cas = 0, fusions = 0;
        for (int t = 0; t < 5000; t++) {
            int n = r.nextInt(9);
            JSONArray e = new JSONArray();
            for (int i = 0; i < n; i++) {
                String c = codes[r.nextInt(codes.length)];
                boolean ug = r.nextInt(3) == 0;
                int q = r.nextInt(41);
                /* import en masse : une ligne peut deja porter des UG (et une ligne payee peut en avoir) */
                int g = r.nextInt(4) == 0 ? r.nextInt(6) : 0;
                int pa = ug ? 0 : 1 + r.nextInt(5000), pv = ug ? 0 : pa + r.nextInt(3000);
                e.put(ligne(c, q, g, pa, pv));
            }
            String avant = e.toString();
            JSONArray s = FusionUgReconciliation.dpci(e);
            assertEquals(avant, e.toString(), "entrée intacte");
            cas++;
            if (s.length() < e.length()) {
                fusions++;
            }
            Map<String, int[]> totE = new HashMap<>(), totS = new HashMap<>();
            List<String> payeesE = new ArrayList<>(), payeesS = new ArrayList<>();
            for (int i = 0; i < e.length(); i++) {
                JSONObject l = e.getJSONObject(i);
                boolean ug = FusionUgReconciliation.ligneUg(l);
                int[] a = totE.computeIfAbsent(l.getString("cip").trim(), k -> new int[2]);
                a[0] += ug ? 0 : l.getInt("cmdeL");
                a[1] += l.getInt("ug") + (ug ? l.getInt("cmdeL") : 0);
                if (!ug) {
                    payeesE.add(l.getString("cip") + "/" + l.getInt("cmdeL") + "/" + l.getInt("prixAchat"));
                }
            }
            Set<String> avecPayee = new HashSet<>();
            Map<String, Integer> lignesUg = new HashMap<>();
            for (int i = 0; i < s.length(); i++) {
                JSONObject l = s.getJSONObject(i);
                boolean ug = FusionUgReconciliation.ligneUg(l);
                String k = l.getString("cip").trim();
                int[] a = totS.computeIfAbsent(k, x -> new int[2]);
                a[0] += l.getInt("cmdeL");
                a[1] += l.getInt("ug");
                assertTrue(l.getInt("cmdeL") >= 0 && l.getInt("ug") >= 0, "jamais négatif");
                if (ug) {
                    assertEquals(0, l.getInt("cmdeL"), "une ligne d'UG n'a aucune boîte payée : " + s);
                    lignesUg.merge(k, 1, Integer::sum);
                } else {
                    avecPayee.add(k);
                    payeesS.add(l.getString("cip") + "/" + l.getInt("cmdeL") + "/" + l.getInt("prixAchat"));
                }
            }
            for (Map.Entry<String, int[]> x : totE.entrySet()) {
                int[] o = totS.get(x.getKey());
                assertEquals(x.getValue()[0], o[0], "boîtes payées du code " + x.getKey() + " : " + e + " -> " + s);
                assertEquals(x.getValue()[1], o[1], "UG du code " + x.getKey() + " : " + e + " -> " + s);
            }
            for (Map.Entry<String, Integer> x : lignesUg.entrySet()) {
                if (!x.getKey().isEmpty()) {
                    assertFalse(avecPayee.contains(x.getKey()), "ligne d'UG à côté d'une payée : " + s);
                    assertEquals(1, x.getValue().intValue(), "une seule ligne d'UG par code : " + s);
                }
            }
            assertEquals(payeesE, payeesS, "lignes payées toutes conservées, dans l'ordre");
        }
        assertEquals(5000, cas);
        assertTrue(fusions > 1000, "assez de cas avec fusion : " + fusions);
    }
}
