package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Suivis de la seconde contre-verification (B.3, B.4, B.5, B.7, 19/12) : chacun d'abord rouge. */
class RapportJourSuivisTest {

    private static final LocalDate J = LocalDate.of(2026, 12, 18);

    private static String releve(String poste, String source, String adresse, String onglet, String ch, int seq,
            int gels) {
        JSONArray g = new JSONArray();
        for (int i = 0; i < gels; i++) {
            g.put(new JSONObject().put("dureeMs", 600 + i).put("heure", "10:0" + i + ":00").put("cause", "grille"));
        }
        return new JSONObject().put("date", J + "T10:00:00").put("poste", poste).put("posteSource", source)
                .put("adresse", adresse).put("onglet", onglet).put("sequence", seq)
                .put("chargement", new JSONObject().put("id", ch).put("numero", 1).put("heure", "09:00:00"))
                .put("cumul", new JSONObject().put("gels", gels)).put("gels", g).toString();
    }

    private static Map<String, JSONObject> lignes(RapportJour.Sources s) {
        s.machine = "SERVEUR";
        JSONArray p = RapportJour.construire(J, s, LocalDateTime.of(2026, 12, 19, 0, 20)).getJSONArray("postes");
        Map<String, JSONObject> m = new HashMap<>();
        for (int i = 0; i < p.length(); i++) {
            assertEquals(null, m.put(p.getJSONObject(i).getString("poste"), p.getJSONObject(i)), "ligne en double");
        }
        return m;
    }

    /**
     * B.3 : deux postes au meme onglet / chargement / sequence gardent chacun leur releve ; une copie exacte compte une
     * fois.
     */
    @Test
    void memeTripletDeuxPostes() {
        RapportJour.Sources s = new RapportJour.Sources();
        String a = releve("CAISSE 1", "saisi", "192.168.1.20", "abcd1234", "ch0001", 1, 2);
        s.sonde.add(a);
        s.sonde.add(releve("CAISSE 2", "saisi", "192.168.1.21", "abcd1234", "ch0001", 1, 3));
        s.sonde.add(a);
        Map<String, JSONObject> m = lignes(s);
        assertEquals(2, m.get("CAISSE 1").getLong("gels"));
        assertEquals(1, m.get("CAISSE 1").getLong("releves"));
        assertEquals(3, m.get("CAISSE 2").getLong("gels"));
    }

    /** B.4 : un poste saisi « AUTO-AAAAAAAA » et un auto « auto-aaaaaaaa » restent deux lignes. */
    @Test
    void saisiQuiRessembleAAuto() {
        RapportJour.Sources s = new RapportJour.Sources();
        s.sonde.add(releve("AUTO-AAAAAAAA", "saisi", "192.168.1.20", "o1aa", "c1aa", 1, 2));
        s.sonde.add(releve("auto-aaaaaaaa", "auto", "192.168.1.30", "o2bb", "c2bb", 1, 3));
        Map<String, JSONObject> m = lignes(s);
        assertEquals(3, m.size(), m.keySet().toString());
        long somme = 0;
        for (JSONObject o : m.values()) {
            somme += o.getLong("gels");
        }
        assertEquals(5, somme);
        assertEquals(3, m.get("auto-aaaaaaaa").getLong("gels"));
    }

    /** B.5 : IPv4 dans IPv6 sous ses formes ; boucle locale et octet invalide refuses. */
    @Test
    void adressesEncapsulees() {
        assertEquals("192.168.1.20", RapportJour.adresseRegroupable("::ffff:192.168.1.20"));
        assertEquals("192.168.1.20", RapportJour.adresseRegroupable("0:0:0:0:0:ffff:192.168.1.20"));
        assertEquals("192.168.1.20", RapportJour.adresseRegroupable("0000:0000:0000:0000:0000:FFFF:192.168.1.20"));
        assertEquals("192.168.1.20", RapportJour.adresseRegroupable("::FFFF:c0a8:0114"));
        assertEquals("", RapportJour.adresseRegroupable("::ffff:127.0.0.1"));
        assertEquals("", RapportJour.adresseRegroupable("0:0:0:0:0:ffff:127.0.0.1"));
        assertEquals("", RapportJour.adresseRegroupable("::ffff:192.168.1.300"));
        assertEquals("", RapportJour.adresseRegroupable("fe80::1%3"));
    }

    /** B.7 : 1500 anciens identifiants renouveles a une meme adresse, journal de 1500 lignes : construction rapide. */
    @Test
    void renouvelesNombreux() {
        RapportJour.Sources s = new RapportJour.Sources();
        for (int i = 0; i < 1500; i++) {
            s.sonde.add(releve(String.format("auto-n%07d", i), "auto", "192.168.1.20", "o" + i + "xyz", "c" + i + "xyz",
                    1, 0));
            String ancien = String.format("auto-a%07d", i);
            s.postesConnus.add(ancien);
            s.adressesConnues.put(ancien, "192.168.1.20");
        }
        s.machine = "SERVEUR";
        long t = System.nanoTime();
        JSONObject r = RapportJour.construire(J, s, LocalDateTime.of(2026, 12, 19, 0, 20));
        long ms = (System.nanoTime() - t) / 1_000_000;
        assertEquals(1500, r.getJSONArray("postesRenouveles").length());
        assertEquals(1500, r.getJSONArray("postesRenouveles").getJSONObject(0).getJSONArray("nouveaux").length());
        assertTrue(ms < 3000, ms + " ms");
    }
}
