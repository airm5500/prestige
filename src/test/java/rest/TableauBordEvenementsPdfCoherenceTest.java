package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.report.pdf.TableauPdf;
import rest.service.impl.AlertesEvenements;

/**
 * Plan du 29/11, point 4 : le PDF d'une nouvelle alerte reprend la fenetre ligne par ligne : une section par groupe,
 * dans le meme ordre et avec le meme titre, chaque cellule de la fenetre (nombres en milliers), puis une ligne TOTAL
 * qui porte le nombre de lignes et les totaux du groupe. Milliers de listes tirees au hasard (graine fixe).
 */
class TableauBordEvenementsPdfCoherenceTest {

    private static final String[] TYPES = { "retours", "annulees", "ajustements", "prix" };

    @Test
    void sectionsIdentiquesALaFenetre() {
        Random r = new Random(20261129L);
        for (int cas = 0; cas < 2000; cas++) {
            String type = TYPES[cas % TYPES.length];
            int ncol = "retours".equals(type) ? 7 : "annulees".equals(type) ? 4 : 6;
            JSONArray col = new JSONArray();
            JSONArray dr = new JSONArray();
            for (int i = 0; i < ncol; i++) {
                col.put("C" + i);
                dr.put(i >= 2);
            }
            List<AlertesEvenements.Ligne> l = new ArrayList<>();
            int n = r.nextInt(40);
            for (int i = 0; i < n; i++) {
                JSONArray c = new JSONArray().put("CIP" + r.nextInt(99)).put("Produit " + i);
                for (int k = 2; k < ncol; k++) {
                    c.put((long) (r.nextInt(3) == 0 ? -r.nextInt(5000) : r.nextInt(2_000_000)));
                }
                String cle = "G" + r.nextInt(6);
                l.add(new AlertesEvenements.Ligne(cle, new JSONObject().put("titre", "Groupe " + cle),
                        new JSONObject().put("cellules", c), 1 + r.nextInt(9), r.nextInt(100000) - 2000));
            }
            JSONObject g = AlertesEvenements.grouper(l);
            JSONObject o = new JSONObject().put("type", type).put("colonnes", col).put("droite", dr).put("jours", 7);
            for (String k : JSONObject.getNames(g)) {
                o.put(k, g.get(k));
            }
            List<TableauPdf.Section> s = TableauBordRessource.sectionsEvenements(o);
            JSONArray gs = o.getJSONArray("groupes");
            assertEquals(gs.length(), s.size());
            int lignes = 0;
            for (int k = 0; k < s.size(); k++) {
                JSONObject x = gs.getJSONObject(k);
                TableauPdf.Section sec = s.get(k);
                assertEquals(x.getString("titre"), sec.titre);
                assertEquals(ncol, sec.entetes.length);
                JSONArray li = x.getJSONArray("lignes");
                assertEquals(li.length() + 1, sec.lignes.size(), "lignes du groupe + TOTAL");
                for (int j = 0; j < li.length(); j++) {
                    JSONArray c = li.getJSONObject(j).getJSONArray("cellules");
                    for (int i = 0; i < ncol; i++) {
                        Object v = c.get(i);
                        String attendu = v instanceof Number ? TableauBordRessource.milliers(((Number) v).longValue())
                                : v.toString();
                        assertEquals(attendu, sec.lignes.get(j)[i]);
                    }
                }
                String[] t = sec.lignes.get(li.length());
                assertEquals("TOTAL", t[0]);
                assertEquals(li.length() + " ligne(s)", t[1]);
                String q = TableauBordRessource.milliers(x.getLong("quantite"));
                String m = TableauBordRessource.milliers(x.getLong("montant"));
                if ("retours".equals(type)) {
                    assertEquals(q, t[4]);
                    assertEquals(m, t[6]);
                } else if ("annulees".equals(type)) {
                    assertEquals(q, t[2]);
                    assertEquals(m, t[3]);
                } else if ("ajustements".equals(type)) {
                    assertEquals(q, t[3]);
                } else {
                    assertEquals(m, t[ncol - 1]);
                }
                lignes += li.length();
            }
            assertEquals(n, lignes);
            String st = TableauBordRessource.sousTitreEvenements(o);
            assertTrue(st.contains(gs.length() + ("retours".equals(type) ? " BL" : "")), st);
            assertTrue(st.endsWith(n + " ligne(s)"), st);
            if (cas < 20) {
                assertTrue(TableauPdf.genererSections(new TableauPdf.Edition(), s).length > 0);
            }
        }
    }

    @Test
    void sousTitreDesImpayes() {
        JSONObject o = new JSONObject().put("type", "impayes").put("seuil", 3).put("nombreGroupes", 2)
                .put("montant", 1234567).put("impayes", new JSONObject().put("factures", 9).put("partielles",
                        new JSONObject().put("factures", 4).put("regle", 15000).put("reste", 25000)));
        assertEquals(
                "Organismes ayant au moins 3 facture(s) impayée(s) ; 2 organisme(s), 9 facture(s) impayée(s), reste"
                        + " 1 234 567 ; réglées en partie (tous organismes) : 4 facture(s), réglé 15 000, reste 25 000",
                TableauBordRessource.sousTitreEvenements(o));
    }
}
