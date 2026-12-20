package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.serveur.RapportCaisses.Caisse;
import rest.service.impl.serveur.RapportCaisses.Etat;
import rest.service.impl.serveur.RapportCaisses.Reponse;

/**
 * Rapports des caisses rassembles au serveur (19/12) : coherence de la fusion sur des periodes tirees au hasard (graine
 * fixe). Regles :
 * <ul>
 * <li>une ligne par jour, par poste et par source ; une ligne vue deux fois dans une source ne compte qu'une fois
 * ;</li>
 * <li>une caisse deja comptee (meme machine et meme domaine que le serveur ou qu'une autre caisse) passe a DOUBLON et
 * n'ajoute rien ;</li>
 * <li>totaux du jour = somme des totaux des sources retenues ; jamais negatifs ;</li>
 * <li>caisse injoignable, trop ancienne ou refusee : signalee, aucune ligne, aucun total ;</li>
 * <li>chaque caisse de la liste apparait une fois dans l'etat, dans l'ordre de la liste.</li>
 * </ul>
 */
class RapportCaissesCoherenceTest {

    private static final String[] POSTES = { "CAISSE1", "CAISSE2", "COMPTOIR", "BUREAU", "RESERVE" };

    private static JSONObject periode(Random h, String machine, String domaine, List<String> jours) {
        JSONArray lignes = new JSONArray(), js = new JSONArray();
        for (String j : jours) {
            JSONObject t = new JSONObject();
            for (String k : RapportCaisses.TOTAUX) {
                t.put(k, (long) h.nextInt(40));
            }
            js.put(new JSONObject().put("jour", j).put("totaux", t));
            if (h.nextInt(8) == 0) { /* jour en double renvoye par une caisse : compte une fois */
                js.put(new JSONObject().put("jour", j).put("totaux", t));
            }
            int n = h.nextInt(4);
            for (int p = 0; p < n; p++) {
                JSONObject l = new JSONObject().put("jour", j).put("poste", POSTES[h.nextInt(POSTES.length)])
                        .put("gels", h.nextInt(9)).put("payara", h.nextBoolean());
                lignes.put(l);
            }
        }
        return new JSONObject().put("machine", machine).put("domaine", domaine).put("postes", lignes).put("jours", js);
    }

    @Test
    void fusionsTireesAuHasard() {
        Random h = new Random(20261219L);
        LocalDate debut = LocalDate.of(2026, 12, 1);
        for (int essai = 0; essai < 5000; essai++) {
            int nj = 1 + h.nextInt(5);
            List<String> jours = new ArrayList<>();
            for (int i = 0; i < nj; i++) {
                jours.add(debut.plusDays(i).toString());
            }
            JSONObject local = periode(h, "SERVEUR", "domain1", jours);
            int nc = h.nextInt(6);
            List<Reponse> rep = new ArrayList<>();
            Set<String> machinesVues = new HashSet<>();
            machinesVues.add("serveur|domain1");
            Map<String, long[]> attendu = new HashMap<>();
            ajouterAttendu(attendu, local);
            int lignesAttendues = lignesDistinctes(local);
            List<Etat> etatsAttendus = new ArrayList<>();
            for (int c = 0; c < nc; c++) {
                Caisse ca = new Caisse("10.0.0." + (10 + c), 8080 + h.nextInt(2), h.nextBoolean() ? "Caisse " + c : "");
                int tirage = h.nextInt(10);
                if (tirage < 6) {
                    /* une fois sur six : la caisse est le serveur lui-meme, ou une caisse deja vue */
                    String m = h.nextInt(6) == 0 ? (h.nextBoolean() ? "SERVEUR" : "POSTE" + h.nextInt(Math.max(1, c)))
                            : "POSTE" + c;
                    String d = m.equals("SERVEUR") ? "domain1" : "domain1";
                    JSONObject p = periode(h, m, d, jours.subList(0, 1 + h.nextInt(jours.size())));
                    rep.add(new Reponse(ca, Etat.OK, p, ""));
                    if (machinesVues.add(m.toLowerCase() + "|" + d)) {
                        ajouterAttendu(attendu, p);
                        lignesAttendues += lignesDistinctes(p);
                        etatsAttendus.add(Etat.OK);
                    } else {
                        etatsAttendus.add(Etat.DOUBLON);
                    }
                } else {
                    Etat e = new Etat[] { Etat.INJOIGNABLE, Etat.ANCIENNE, Etat.REFUSEE, Etat.ERREUR }[tirage - 6];
                    rep.add(new Reponse(ca, e, null, "délai dépassé"));
                    etatsAttendus.add(e);
                }
            }
            JSONObject f = RapportCaisses.fusionner(local, rep, jours.get(0), jours.get(nj - 1));
            String ctx = "essai " + essai;
            assertEquals(lignesAttendues, f.getJSONArray("postes").length(), ctx + " : lignes");
            /* unicite (jour, poste, source) */
            Set<String> cles = new HashSet<>();
            JSONArray lg = f.getJSONArray("postes");
            for (int i = 0; i < lg.length(); i++) {
                JSONObject l = lg.getJSONObject(i);
                assertTrue(cles.add(l.getString("jour") + "|" + l.getString("poste") + "|" + l.getString("source")),
                        ctx + " : ligne en double");
                assertFalse(l.getString("sourceLibelle").isEmpty(), ctx);
            }
            /* totaux = somme des sources retenues, jours tries */
            JSONArray js = f.getJSONArray("jours");
            assertEquals(attendu.size(), js.length(), ctx + " : jours");
            String avant = "";
            for (int i = 0; i < js.length(); i++) {
                JSONObject o = js.getJSONObject(i);
                assertTrue(o.getString("jour").compareTo(avant) > 0, ctx + " : jours tries");
                avant = o.getString("jour");
                long[] a = attendu.get(o.getString("jour"));
                for (int k = 0; k < RapportCaisses.TOTAUX.length; k++) {
                    long v = o.getJSONObject("totaux").getLong(RapportCaisses.TOTAUX[k]);
                    assertEquals(a[k], v, ctx + " : total " + RapportCaisses.TOTAUX[k] + " du " + avant);
                    assertTrue(v >= 0, ctx);
                }
            }
            /* etat de chaque caisse, dans l'ordre */
            JSONArray cs = f.getJSONArray("caisses");
            assertEquals(nc, cs.length(), ctx);
            for (int c = 0; c < nc; c++) {
                assertEquals(etatsAttendus.get(c).name(), cs.getJSONObject(c).getString("etat"), ctx + " caisse " + c);
                if (etatsAttendus.get(c) != Etat.OK) {
                    String src = cs.getJSONObject(c).getString("source");
                    for (int i = 0; i < lg.length(); i++) {
                        assertFalse(src.equals(lg.getJSONObject(i).getString("source"))
                                && etatsAttendus.get(c) != Etat.DOUBLON, ctx + " : caisse absente comptee");
                    }
                }
            }
        }
    }

    private static int lignesDistinctes(JSONObject p) {
        Set<String> s = new HashSet<>();
        JSONArray a = p.getJSONArray("postes");
        for (int i = 0; i < a.length(); i++) {
            s.add(a.getJSONObject(i).getString("jour") + "|" + a.getJSONObject(i).getString("poste"));
        }
        return s.size();
    }

    private static void ajouterAttendu(Map<String, long[]> attendu, JSONObject p) {
        Set<String> vus = new HashSet<>();
        JSONArray js = p.getJSONArray("jours");
        for (int i = 0; i < js.length(); i++) {
            JSONObject o = js.getJSONObject(i);
            if (!vus.add(o.getString("jour"))) {
                continue;
            }
            long[] a = attendu.computeIfAbsent(o.getString("jour"), k -> new long[RapportCaisses.TOTAUX.length]);
            for (int k = 0; k < a.length; k++) {
                a[k] += o.getJSONObject("totaux").getLong(RapportCaisses.TOTAUX[k]);
            }
        }
    }

    @Test
    void listeDesCaisses() {
        JSONArray a = new JSONArray().put(new JSONObject().put("adresse", "192.168.1.20").put("port", 8080))
                .put(new JSONObject().put("adresse", "CAISSE-2").put("port", 8080).put("libelle", "Caisse 2"))
                .put(new JSONObject().put("adresse", "192.168.1.20").put("port", 8080));
        List<Caisse> l = RapportCaisses.lireListe(a);
        assertEquals(2, l.size(), "doublon ecarte");
        assertEquals("192.168.1.20:8080", l.get(0).libelle);
        for (String mauvaise : new String[] { "", "a b", "http://x", "x/../y", "1.2.3.4:80", "-x", "a..b" }) {
            assertThrows(IllegalArgumentException.class,
                    () -> RapportCaisses.lireListe(
                            new JSONArray().put(new JSONObject().put("adresse", mauvaise).put("port", 8080))),
                    mauvaise);
        }
        for (int port : new int[] { 0, -1, 65536 }) {
            assertThrows(IllegalArgumentException.class, () -> RapportCaisses
                    .lireListe(new JSONArray().put(new JSONObject().put("adresse", "x").put("port", port))));
        }
        assertThrows(IllegalArgumentException.class, () -> RapportCaisses.lireListe(
                new JSONArray().put(new JSONObject().put("adresse", "x").put("port", 80).put("libelle", "<script>"))));
        JSONArray trop = new JSONArray();
        for (int i = 0; i <= RapportCaisses.CAISSES_MAX; i++) {
            trop.put(new JSONObject().put("adresse", "10.0.0." + i).put("port", 8080));
        }
        assertThrows(IllegalArgumentException.class, () -> RapportCaisses.lireListe(trop));
    }

    @Test
    void signatureEntrePostes() {
        Random h = new Random(19122026L);
        for (int i = 0; i < 2000; i++) {
            String cle = Long.toHexString(h.nextLong()) + Long.toHexString(h.nextLong());
            String route = "periode?du=2026-12-" + (10 + h.nextInt(9)) + "&au=2026-12-19";
            long t = 1_800_000_000L + h.nextInt(1_000_000);
            String s = RapportCaisses.signature(cle, route, t);
            long ecart = h.nextInt(700) - 350;
            assertEquals(Math.abs(ecart) <= RapportCaisses.SIGNATURE_VALIDITE_S,
                    RapportCaisses.verifier(cle, route, String.valueOf(t), s, t + ecart), "ecart " + ecart);
            assertFalse(RapportCaisses.verifier(cle + "x", route, String.valueOf(t), s, t), "autre cle");
            assertFalse(RapportCaisses.verifier(cle, route + "1", String.valueOf(t), s, t), "autre route");
            assertFalse(RapportCaisses.verifier("", route, String.valueOf(t), s, t), "cle vide = ferme");
            assertFalse(s.contains(cle), "la cle ne circule pas");
        }
        assertFalse(RapportCaisses.verifier("k", "r", "abc", "x", 0));
        assertFalse(RapportCaisses.verifier("k", "r", null, null, 0));
    }
}
