package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Sonde des gels 2.0 (etape B du plan des sondes, 16/12) : ce que le Payara du poste ecrit pour chaque releve.
 * Coherence sur 6 000 releves tires au hasard (graine fixe), envoyes par la sonde 2.0 ou par une sonde plus ancienne :
 * <ul>
 * <li>classement exclusif : un gel garde dure de 0 a 30 s ; tout « gel » de plus de 30 s devient une veille ; gels
 * gardes + veilles reclassees = gels recus (dans les plafonds) ; ecartes.veilles = veilles comptees par la sonde +
 * reclassees ;</li>
 * <li>version, identifiant de chargement, identifiants d'appel et cause gardes seulement s'ils ont leur forme ;</li>
 * <li>duree cote serveur jamais plus que l'appel vu du navigateur ; reseau + serveur = appel ;</li>
 * <li>cumul, ecarts et touches bloquees : nombres bornes, jamais negatifs ; aucune touche ni texte saisi ;</li>
 * <li>chemins : aucun UUID ne reste, il devient {id}.</li>
 * </ul>
 * Echoue sur le code d'avant la 2.0 (gels de 240 s gardes, champs absents, UUID gardes).
 */
class SondeGelsCoherence1612Test {

    private static final String[] SAISIES = { "DUPONT Marie", "Espace", "0707070707", "<script>", "KOUASSI",
            "nom=KOUASSI", "Marie-Claire" };
    private static final String[] CAUSES = { "retour Ajax", "grille", "mise en page", "controleur", "hors ExtJS",
            "DUPONT", "" };

    private static String uuid(Random r) {
        String h = "0123456789abcdef";
        StringBuilder b = new StringBuilder();
        int[] parts = { 8, 4, 4, 4, 12 };
        for (int p = 0; p < parts.length; p++) {
            if (p > 0) {
                b.append('-');
            }
            for (int i = 0; i < parts[p]; i++) {
                b.append(h.charAt(r.nextInt(16)));
            }
        }
        return b.toString();
    }

    private static Object nombreOuPas(Random r, long max) {
        int c = r.nextInt(12);
        return c == 0 ? (Object) (-3 - r.nextInt(100))
                : c == 1 ? (Object) "12" : c == 2 ? 9_000_000_000L : r.nextInt((int) max);
    }

    private static JSONObject releve(Random r, boolean v2, boolean injecter) {
        JSONObject o = new JSONObject().put("sequence", 1 + r.nextInt(500)).put("periodeMs", 60000).put("ecran",
                "doventemanager");
        if (v2) {
            o.put("version", r.nextInt(8) == 0 ? "DUPONT" : "2.0");
            o.put("chargement",
                    new JSONObject().put("id", r.nextInt(8) == 0 ? "Marie Claire" : "mxq1ab2c" + r.nextInt(9999))
                            .put("type", "navigate").put("numero", 1 + r.nextInt(9)));
            o.put("ecartes", new JSONObject().put("caches", nombreOuPas(r, 50)).put("veilles", nombreOuPas(r, 5)));
            JSONObject cu = new JSONObject();
            for (String c : new String[] { "gels", "gelsDemarrage", "ecartsCaches", "veilles", "touchesBloquees",
                    "repetitionsBloquees", "touches", "envois" }) {
                cu.put(c, nombreOuPas(r, 100000));
            }
            o.put("cumul", cu);
            JSONArray vs = new JSONArray();
            for (int i = r.nextInt(4); i > 0; i--) {
                vs.put(new JSONObject().put("heure", "12:0" + r.nextInt(10) + ":00").put("dureeMs",
                        30001 + r.nextInt(r.nextBoolean() ? 100000 : 100_000_000)));
            }
            o.put("veilles", vs);
            JSONArray bl = new JSONArray();
            for (int i = r.nextInt(3); i > 0; i--) {
                JSONObject b = new JSONObject().put("heure", "12:10:00").put("repetitions", 1 + r.nextInt(30000))
                        .put("dureeMs", 500 + r.nextInt(60000)).put("champ", "produit-inputEl")
                        .put("ecran", "doventemanager");
                if (injecter) {
                    b.put("touche", SAISIES[r.nextInt(SAISIES.length)]).put("champ",
                            SAISIES[r.nextInt(SAISIES.length)]);
                }
                b.put("frappes", b.getLong("repetitions") + 15);
                bl.put(b);
            }
            o.put("bloquees", bl);
            o.put("touches", new JSONObject().put("total", 10).put("moins100", 10).put("bloquees", r.nextInt(500)));
        }
        JSONArray gels = new JSONArray();
        int ng = r.nextInt(r.nextInt(10) == 0 ? 70 : 6);
        for (int i = 0; i < ng; i++) {
            /* anciennes sondes : jusqu'a 600 s (veilles comptees comme gels) ; 2.0 : 30 s au plus */
            long duree = v2 ? 1001 + r.nextInt(29000) : 1001 + r.nextInt(r.nextBoolean() ? 29000 : 700_000);
            if (r.nextInt(20) == 0) {
                duree = 30000 + r.nextInt(3) - 1; /* autour du seuil */
            }
            String cause = CAUSES[r.nextInt(CAUSES.length)];
            JSONArray av = new JSONArray();
            for (int k = r.nextInt(3); k > 0; k--) {
                long ms = r.nextInt(4000);
                JSONObject a = new JSONObject().put("m", "GET").put("ms", ms).put("statut", 200).put("u",
                        "../api/v1/"
                                + (r.nextBoolean() ? "suggestion/" + uuid(r) : "vente-saisie/" + uuid(r) + "/attente")
                                + (injecter ? "?nom=" + SAISIES[r.nextInt(SAISIES.length)] : ""));
                if (v2) {
                    a.put("id", r.nextInt(6) == 0 ? "KOUASSI-1" : "mxq1ab2c-" + r.nextInt(5000));
                    a.put("dureeServeurMs", r.nextInt(5) == 0 ? -1 : r.nextInt(6000));
                }
                av.put(a);
            }
            JSONObject g = new JSONObject().put("heure", "11:22:33").put("dureeMs", duree).put("moment", "travail")
                    .put("ecran", "doventemanager").put("appelsAvant", av).put("appelsEnCours", new JSONArray());
            if (v2) {
                g.put("cause", cause).put("causeChemin", "../api/v1/produit/" + uuid(r));
            }
            if (injecter) {
                g.put("texte", SAISIES[r.nextInt(SAISIES.length)]).put("champActif",
                        SAISIES[r.nextInt(SAISIES.length)]);
            }
            gels.put(g);
        }
        o.put("gels", gels);
        JSONArray ol = new JSONArray();
        for (int i = r.nextInt(3); i > 0; i--) {
            long total = 1000 + r.nextInt(8000), serveur = r.nextInt((int) total);
            JSONObject x = new JSONObject().put("heure", "10:00:00").put("action", "ajout").put("totalMs", total)
                    .put("serveurMs", serveur).put("statut", 200).put("ecran", "doventemanager");
            if (v2) {
                x.put("id", "mxq1ab2c-" + r.nextInt(99)).put("dureeServeurMs",
                        r.nextInt(7) == 0 ? serveur + 500 : r.nextInt((int) serveur + 1));
            }
            ol.put(x);
        }
        o.put("operationsLentes", ol);
        if (injecter) {
            o.put("touche", "DUPONT Marie").put("posteSaisi", "<script>");
        }
        return o;
    }

    @Test
    void classementGelVeilleEtChampsDeLaVersion2SurSixMilleReleves() {
        Random r = new Random(16122026L);
        int veillesReclassees = 0, gelsGardes = 0;
        for (int i = 0; i < 6000; i++) {
            boolean v2 = i % 3 != 0, injecter = i % 2 == 1;
            JSONObject recu = releve(r, v2, injecter);
            JSONObject l = SondeGelsJournal.nettoyer(recu, "2026-12-16T10:00:00", "CAISSE1", "caisse1", "Firefox 128");
            JSONArray gr = recu.getJSONArray("gels"), gl = l.getJSONArray("gels");
            JSONArray vl = l.optJSONArray("veilles");
            assertTrue(vl != null, "liste des veilles absente : " + l);
            /* classement exclusif dans les plafonds */
            int attendusGels = 0, attendusVeilles = 0;
            for (int k = 0; k < gr.length() && attendusGels < 50; k++) {
                if (gr.getJSONObject(k).getLong("dureeMs") > 30000) {
                    attendusVeilles++;
                } else {
                    attendusGels++;
                }
            }
            assertEquals(attendusGels, gl.length(), "gels gardes");
            for (int k = 0; k < gl.length(); k++) {
                JSONObject g = gl.getJSONObject(k);
                assertTrue(g.getLong("dureeMs") > 0 && g.getLong("dureeMs") <= 30000, "gel de plus de 30 s : " + g);
                assertTrue(List.of("retour Ajax", "grille", "mise en page", "controleur", "hors ExtJS", "")
                        .contains(g.getString("cause")), g.getString("cause"));
                if (!"retour Ajax".equals(g.getString("cause"))) {
                    assertEquals("", g.getString("causeChemin"));
                } else {
                    assertEquals("api/v1/produit/{id}", g.getString("causeChemin"));
                }
                JSONArray av = g.getJSONArray("appelsAvant");
                for (int a = 0; a < av.length(); a++) {
                    JSONObject x = av.getJSONObject(a);
                    assertTrue(x.getString("u").matches("api/v1/(suggestion/\\{id\\}|vente-saisie/\\{id\\}/attente)"),
                            x.getString("u"));
                    if (x.has("dureeServeurMs")) {
                        assertTrue(x.getLong("dureeServeurMs") >= 0 && x.getLong("dureeServeurMs") <= x.getLong("ms"));
                    }
                    if (x.has("id")) {
                        assertTrue(x.getString("id").matches("[a-z0-9]{4,20}-\\d{1,9}"), x.getString("id"));
                    }
                }
                gelsGardes++;
            }
            long recuesVeilles = 0;
            JSONArray vr = recu.optJSONArray("veilles");
            for (int k = 0; vr != null && k < vr.length(); k++) {
                recuesVeilles++;
            }
            assertEquals(Math.min(20, recuesVeilles + attendusVeilles), vl.length(), "veilles (recues + reclassees)");
            for (int k = 0; k < vl.length(); k++) {
                long d = vl.getJSONObject(k).getLong("dureeMs");
                assertTrue(d > 30000 && d <= 86_400_000L, "veille hors bornes : " + d);
            }
            veillesReclassees += attendusVeilles;
            JSONObject ec = l.getJSONObject("ecartes");
            JSONObject er = recu.optJSONObject("ecartes");
            long vrc = er != null && er.opt("veilles") instanceof Number
                    ? Math.max(0, Math.min(100_000_000L, er.getLong("veilles"))) : 0;
            assertEquals(Math.min(100_000_000L, vrc + attendusVeilles), ec.getLong("veilles"), "ecartes.veilles");
            assertTrue(ec.getLong("caches") >= 0);
            /* version 2.0 : champs gardes s'ils ont leur forme */
            assertEquals(v2 && "2.0".equals(recu.optString("version")) ? "2.0" : "", l.getString("version"));
            String idCh = recu.optJSONObject("chargement") == null ? ""
                    : recu.getJSONObject("chargement").getString("id");
            assertEquals(idCh.matches("[a-z0-9]{4,20}") ? idCh : "", l.getJSONObject("chargement").getString("id"));
            JSONObject cu = l.getJSONObject("cumul");
            for (String c : new String[] { "gels", "gelsDemarrage", "ecartsCaches", "veilles", "touchesBloquees",
                    "repetitionsBloquees", "touches", "envois" }) {
                assertTrue(cu.getLong(c) >= 0 && cu.getLong(c) <= 100_000_000L, c);
            }
            JSONArray bl = l.getJSONArray("bloquees");
            JSONArray blr = recu.optJSONArray("bloquees");
            assertEquals(blr == null ? 0 : blr.length(), bl.length());
            for (int k = 0; k < bl.length(); k++) {
                assertFalse(bl.getJSONObject(k).has("touche"));
                /* repetitions = frappes ecartees, frappes = toute la rafale (15 frappes avant la detection) */
                assertTrue(bl.getJSONObject(k).getLong("repetitions") >= 1);
                assertEquals(blr.getJSONObject(k).getLong("frappes"), bl.getJSONObject(k).getLong("frappes"));
                assertEquals(15, bl.getJSONObject(k).getLong("frappes") - bl.getJSONObject(k).getLong("repetitions"));
            }
            assertEquals(v2 ? recu.getJSONObject("touches").getLong("bloquees") : 0,
                    l.getJSONObject("touches").getLong("bloquees"));
            JSONArray ol = l.getJSONArray("operationsLentes");
            for (int k = 0; k < ol.length(); k++) {
                JSONObject x = ol.getJSONObject(k);
                if (x.has("dureeServeurMs")) {
                    assertTrue(x.getLong("dureeServeurMs") <= x.getLong("serveurMs"));
                    assertEquals(x.getLong("serveurMs"), x.getLong("dureeServeurMs") + x.getLong("reseauMs"),
                            "reseau + serveur = appel");
                } else {
                    assertFalse(v2, "duree serveur perdue : " + x);
                }
            }
            String s = l.toString();
            for (String saisie : SAISIES) {
                assertFalse(s.contains(saisie), "saisie passee : " + saisie + " dans " + s);
            }
            assertFalse(s.matches("(?s).*[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}.*"),
                    "UUID garde : " + s);
            assertFalse(s.contains("\"touche\""), s);
        }
        assertTrue(veillesReclassees > 1000 && gelsGardes > 10000, veillesReclassees + " / " + gelsGardes);
    }

    @Test
    void cheminAvecUuidRameneAId() {
        java.util.function.Function<String, String> c = u -> SondeGelsJournal.chemin(new JSONObject().put("u", u));
        assertEquals("api/v1/suggestion/{id}", c.apply("../api/v1/suggestion/cdec4e8e-1234-4abc-9def-0123456789ab"));
        assertEquals("api/v1/suggestion/{id}", c.apply("../api/v1/suggestion/1dec4e8e-1234-4abc-9def-0123456789ab"));
        assertEquals("api/v1/vente-saisie/{id}/attente",
                c.apply("../api/v1/vente-saisie/eb65b2c6-0000-4abc-9def-0123456789ab/attente?x=1"));
        assertEquals("api/v1/produit/:x", c.apply("http://h:8080/prestige/api/v1/produit/1234567?nom=X"));
    }
}
