package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 4 : regles des nouvelles alertes du tableau de bord, verifiees sur des milliers de cas tires au
 * hasard (graine fixe) : regroupement (chaque ligne dans le groupe de sa cle, ordre de premiere apparition, totaux =
 * somme des groupes = somme des lignes), impayes (impayee = rien de regle, partielle jamais comptee impayee, organisme
 * retenu si au moins « seuil » impayees, montant = somme des restes, partielles de tous les organismes, ordre).
 */
class AlertesEvenementsCoherenceTest {

    private static final long GRAINE = 20261129L;

    @Test
    void regroupementSurDesMilliersDeListes() {
        Random r = new Random(GRAINE);
        for (int cas = 0; cas < 4000; cas++) {
            int n = r.nextInt(60);
            int cles = 1 + r.nextInt(8);
            List<AlertesEvenements.Ligne> l = new ArrayList<>();
            List<String> attendu = new ArrayList<>();
            Map<String, long[]> parCle = new LinkedHashMap<>();
            long q = 0;
            long m = 0;
            for (int i = 0; i < n; i++) {
                String c = r.nextInt(10) == 0 ? "" : "K" + r.nextInt(cles);
                long qi = r.nextInt(5) == 0 ? 0 : 1 + r.nextInt(40);
                long mi = r.nextInt(6) == 0 ? -r.nextInt(5000) : r.nextInt(90000);
                if (!attendu.contains(c)) {
                    attendu.add(c);
                }
                long[] t = parCle.computeIfAbsent(c, k -> new long[3]);
                t[0]++;
                t[1] += qi;
                t[2] += mi;
                q += qi;
                m += mi;
                l.add(new AlertesEvenements.Ligne(c, new JSONObject().put("titre", "T" + c),
                        new JSONObject().put("i", i).put("cle", c), qi, mi));
            }
            JSONObject g = AlertesEvenements.grouper(l);
            assertEquals(n, g.getInt("nombreLignes"));
            assertEquals(attendu.size(), g.getInt("nombreGroupes"));
            assertEquals(q, g.getLong("quantite"));
            assertEquals(m, g.getLong("montant"));
            JSONArray gs = g.getJSONArray("groupes");
            long somme = 0;
            int dernier = -1;
            for (int k = 0; k < gs.length(); k++) {
                JSONObject x = gs.getJSONObject(k);
                String c = x.getString("cle");
                assertEquals(attendu.get(k), c, "ordre de premiere apparition");
                assertEquals("T" + c, x.getString("titre"));
                long[] t = parCle.get(c);
                assertEquals(t[0], x.getInt("nombreLignes"));
                assertEquals(x.getJSONArray("lignes").length(), x.getInt("nombreLignes"));
                assertEquals(t[1], x.getLong("quantite"));
                assertEquals(t[2], x.getLong("montant"));
                int avant = -1;
                for (int j = 0; j < x.getJSONArray("lignes").length(); j++) {
                    JSONObject li = x.getJSONArray("lignes").getJSONObject(j);
                    assertEquals(c, li.getString("cle"), "ligne dans le groupe de sa cle");
                    assertTrue(li.getInt("i") > avant, "ordre de lecture garde dans le groupe");
                    avant = li.getInt("i");
                }
                somme += x.getInt("nombreLignes");
                dernier = k;
            }
            assertEquals(n, somme);
            assertEquals(attendu.size() - 1, dernier);
        }
    }

    @Test
    void etatDUneFacture() {
        assertEquals("IMPAYEE", AlertesEvenements.etat(0, 100));
        assertEquals("PARTIELLE", AlertesEvenements.etat(1, 99));
        assertEquals("SOLDEE", AlertesEvenements.etat(100, 0));
        assertEquals("SOLDEE", AlertesEvenements.etat(0, 0));
        assertEquals("SOLDEE", AlertesEvenements.etat(120, -20));
    }

    @Test
    void impayesSurDesMilliersDeJeux() {
        Random r = new Random(GRAINE + 1);
        for (int cas = 0; cas < 3000; cas++) {
            int seuil = r.nextInt(7) == 0 ? (r.nextBoolean() ? 0 : 1) : 1 + r.nextInt(5);
            int s = Math.max(1, seuil);
            int organismes = 1 + r.nextInt(12);
            List<AlertesEvenements.Facture> f = new ArrayList<>();
            Map<String, int[]> imp = new HashMap<>();
            Map<String, long[]> reste = new HashMap<>();
            long partN = 0;
            long partR = 0;
            long partS = 0;
            int nb = r.nextInt(80);
            for (int i = 0; i < nb; i++) {
                String o = "O" + r.nextInt(organismes);
                long montant = 1 + r.nextInt(500000);
                int e = r.nextInt(3);
                long regle = e == 0 ? 0 : e == 1 ? 1 + r.nextInt((int) Math.max(1, montant - 1)) : montant;
                if (e == 1 && regle >= montant) {
                    regle = montant - 1;
                }
                long rs = montant - regle;
                f.add(new AlertesEvenements.Facture(o, "Organisme " + o, "F" + i, "01/01/2026", montant, regle, rs));
                String etat = AlertesEvenements.etat(regle, rs);
                if ("IMPAYEE".equals(etat)) {
                    imp.computeIfAbsent(o, k -> new int[1])[0]++;
                    reste.computeIfAbsent(o, k -> new long[1])[0] += rs;
                } else if ("PARTIELLE".equals(etat)) {
                    partN++;
                    partR += regle;
                    partS += rs;
                }
            }
            JSONObject x = AlertesEvenements.impayes(f, seuil);
            assertEquals(s, x.getInt("seuil"));
            long retenus = 0;
            long factures = 0;
            long montant = 0;
            for (Map.Entry<String, int[]> e : imp.entrySet()) {
                if (e.getValue()[0] >= s) {
                    retenus++;
                    factures += e.getValue()[0];
                    montant += reste.get(e.getKey())[0];
                }
            }
            assertEquals(retenus, x.getInt("organismes"));
            assertEquals(factures, x.getLong("factures"));
            assertEquals(montant, x.getLong("montant"));
            JSONObject p = x.getJSONObject("partielles");
            assertEquals(partN, p.getLong("factures"));
            assertEquals(partR, p.getLong("regle"));
            assertEquals(partS, p.getLong("reste"));
            JSONArray d = x.getJSONArray("detail");
            assertEquals(retenus, d.length());
            long sommeF = 0;
            long sommeM = 0;
            long precedent = Long.MAX_VALUE;
            for (int k = 0; k < d.length(); k++) {
                JSONObject o = d.getJSONObject(k);
                assertTrue(o.getInt("nombreImpayees") >= s, "organisme sous le seuil retenu");
                assertEquals(o.getJSONArray("impayees").length(), o.getInt("nombreImpayees"));
                assertEquals(o.getJSONArray("partielles").length(), o.getInt("nombrePartielles"));
                long rs = 0;
                for (int j = 0; j < o.getJSONArray("impayees").length(); j++) {
                    JSONObject fi = o.getJSONArray("impayees").getJSONObject(j);
                    assertEquals(0, fi.getLong("regle"), "une impayee n'a rien de regle");
                    assertTrue(fi.getLong("reste") > 0);
                    assertEquals(fi.getLong("montant"), fi.getLong("reste"));
                    rs += fi.getLong("reste");
                }
                assertEquals(rs, o.getLong("resteImpaye"));
                long rp = 0;
                long sp = 0;
                for (int j = 0; j < o.getJSONArray("partielles").length(); j++) {
                    JSONObject fi = o.getJSONArray("partielles").getJSONObject(j);
                    assertTrue(fi.getLong("regle") > 0 && fi.getLong("reste") > 0, "partielle : regle et reste");
                    assertEquals(fi.getLong("montant"), fi.getLong("regle") + fi.getLong("reste"));
                    rp += fi.getLong("regle");
                    sp += fi.getLong("reste");
                }
                assertEquals(rp, o.getLong("reglePartiel"));
                assertEquals(sp, o.getLong("restePartiel"));
                assertTrue(o.getLong("resteImpaye") <= precedent, "ordre : reste impaye decroissant");
                precedent = o.getLong("resteImpaye");
                sommeF += o.getInt("nombreImpayees");
                sommeM += o.getLong("resteImpaye");
                assertTrue(o.getLong("resteImpaye") >= 0);
            }
            assertEquals(factures, sommeF);
            assertEquals(montant, sommeM);
        }
    }

    @Test
    void partielleJamaisCompteeImpayee() {
        List<AlertesEvenements.Facture> f = Arrays.asList(new AlertesEvenements.Facture("A", "A", "1", "", 100, 0, 100),
                new AlertesEvenements.Facture("A", "A", "2", "", 100, 0, 100),
                new AlertesEvenements.Facture("A", "A", "3", "", 100, 50, 50),
                new AlertesEvenements.Facture("A", "A", "4", "", 100, 50, 50),
                new AlertesEvenements.Facture("B", "B", "5", "", 70, 0, 70),
                new AlertesEvenements.Facture("B", "B", "6", "", 80, 0, 80),
                new AlertesEvenements.Facture("B", "B", "7", "", 90, 0, 90),
                new AlertesEvenements.Facture("B", "B", "8", "", 90, 90, 0));
        JSONObject x = AlertesEvenements.impayes(f, 3);
        /* A : 2 impayees + 2 partielles : pas retenu ; B : 3 impayees, la soldee ne compte pas */
        assertEquals(1, x.getInt("organismes"));
        assertEquals(3, x.getLong("factures"));
        assertEquals(240, x.getLong("montant"));
        assertEquals(2, x.getJSONObject("partielles").getLong("factures"));
        assertEquals(100, x.getJSONObject("partielles").getLong("regle"));
        assertEquals(100, x.getJSONObject("partielles").getLong("reste"));
        assertEquals("B", x.getJSONArray("detail").getJSONObject(0).getString("id"));
        JSONObject seuil2 = AlertesEvenements.impayes(f, 2);
        assertEquals(2, seuil2.getInt("organismes"));
        assertEquals("B", seuil2.getJSONArray("detail").getJSONObject(0).getString("id"), "240 avant 200");
        assertEquals(2, seuil2.getJSONArray("detail").getJSONObject(1).getInt("nombrePartielles"));
        assertEquals(0, AlertesEvenements.impayes(new ArrayList<>(), 3).getInt("organismes"));
    }

    @Test
    void alertesDecochees() {
        Set<String> d = AlertesEvenements.decochees(" retours, prix ,inconnue,,impayes,prix");
        assertEquals(Arrays.asList("retours", "prix", "impayes"), new ArrayList<>(d));
        assertTrue(AlertesEvenements.decochees(null).isEmpty());
        assertTrue(AlertesEvenements.decochees("").isEmpty());
        for (String k : AlertesEvenements.CLES) {
            assertEquals(1, AlertesEvenements.decochees(k).size(), k);
        }
        assertFalse(AlertesEvenements.decochees("RUPTURES").contains("ruptures"), "cles exactes");
    }

    @Test
    void periodeDepuisMinuit() {
        java.time.LocalDate auj = java.time.LocalDate.now();
        assertEquals(auj.atStartOfDay(), AlertesEvenementsService.debut(1).toLocalDateTime());
        assertEquals(auj.atStartOfDay(), AlertesEvenementsService.debut(0).toLocalDateTime());
        assertEquals(auj.minusDays(6).atStartOfDay(), AlertesEvenementsService.debut(7).toLocalDateTime());
        assertEquals("1 234 567", AlertesEvenementsService.milliers(1234567));
        assertEquals("-1 000", AlertesEvenementsService.milliers(-1000));
        assertEquals("Fiche article", AlertesEvenementsService.origine("FICHEARTICLE"));
        assertEquals("Autre", AlertesEvenementsService.origine(null));
    }
}
