package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import filter.ServerTimingFilter;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Sonde des gels 2.0 (16/12) : nom du poste obligatoire et stable, identifiant d'appel renvoye par l'API, autre sonde
 * signalee, memoire absente sous Firefox.
 */
class SondeGelsPoste1612Test {

    private static JSONObject corps(String saisi, String auto) {
        JSONObject o = new JSONObject();
        if (saisi != null) {
            o.put("posteSaisi", saisi);
        }
        if (auto != null) {
            o.put("posteAuto", auto);
        }
        return o;
    }

    @Test
    void posteSaisiPuisMachinePuisIdentifiantDuNavigateurJamaisUneAdresse() {
        assertArrayEquals(new String[] { "CAISSE 2", "saisi" },
                SondeGelsJournal.poste("CAISSE 2", corps(null, "auto-ab12cd34"), true, "DESKTOP-1"));
        /* sendBeacon perd l'en-tete : le nom saisi vient du corps */
        assertArrayEquals(new String[] { "CAISSE 2", "saisi" },
                SondeGelsJournal.poste(null, corps("CAISSE 2", "auto-ab12cd34"), false, "SERVEUR"));
        /* poste du Payara : son nom de machine */
        assertArrayEquals(new String[] { "DESKTOP-1", "machine" },
                SondeGelsJournal.poste(null, corps(null, "auto-ab12cd34"), true, "DESKTOP-1"));
        /* poste distant sans nom saisi : l'identifiant garde par son navigateur, le meme en IPv4 et en IPv6 */
        assertArrayEquals(new String[] { "auto-ab12cd34", "auto" },
                SondeGelsJournal.poste("", corps("", "auto-ab12cd34"), false, "SERVEUR"));
        assertArrayEquals(new String[] { "inconnu", "inconnu" },
                SondeGelsJournal.poste(null, corps(null, "fe80::2%2"), false, "SERVEUR"));
        assertArrayEquals(new String[] { "inconnu", "inconnu" }, SondeGelsJournal.poste(null, null, false, "SERVEUR"));
        /* saisie nettoyee : ni balise ni signe */
        assertEquals("scriptCAISSE", SondeGelsJournal.poste("<script>CAISSE", null, false, "S")[0]);
    }

    @Test
    void sourceStableSurMilleRequetesDuMemePosteEnIpv4EtIpv6() {
        Random r = new Random(1612L);
        String[] adresses = { "192.0.2.21", "fe80:0:0:0:0:0:0:2%2", "192.0.2.22" };
        for (int i = 0; i < 1000; i++) {
            String a = adresses[r.nextInt(adresses.length)];
            boolean locale = SondeGelsJournal.requeteLocale(a, "192.0.2.10");
            String[] p = SondeGelsJournal.poste(null, corps(null, "auto-0a1b2c3d"), locale, "SERVEUR");
            assertArrayEquals(new String[] { "auto-0a1b2c3d", "auto" }, p, a);
            assertFalse(p[0].matches(".*[0-9]+\\.[0-9]+\\.[0-9]+.*|.*:.*"), "adresse en guise de poste : " + p[0]);
        }
        assertTrue(SondeGelsJournal.requeteLocale("127.0.0.1", "127.0.0.1"));
        assertTrue(SondeGelsJournal.requeteLocale("0:0:0:0:0:0:0:1", "0:0:0:0:0:0:0:1"));
        assertTrue(SondeGelsJournal.requeteLocale("192.0.2.10", "192.0.2.10"));
        assertFalse(SondeGelsJournal.requeteLocale("192.0.2.11", "192.0.2.10"));
        assertFalse(SondeGelsJournal.requeteLocale(null, "192.0.2.10"));
    }

    @Test
    void identifiantDAppelRenvoyeSeulementSousSaForme() {
        assertEquals("mxq1ab2c4f-12", ServerTimingFilter.identifiantSonde("mxq1ab2c4f-12"));
        assertNull(ServerTimingFilter.identifiantSonde(null));
        assertNull(ServerTimingFilter.identifiantSonde("DUPONT-1"));
        assertNull(ServerTimingFilter.identifiantSonde("abc-1"));
        assertNull(ServerTimingFilter.identifiantSonde("mxq1ab2c4f-12\r\nSet-Cookie: x"));
        assertNull(ServerTimingFilter.identifiantSonde("mxq1ab2c4f-1234567890"));
    }

    @Test
    void autreSondeSignaleeEtMemoireAbsenteQuandLeNavigateurNeLaDonnePas() {
        JSONObject l = SondeGelsJournal.nettoyer(
                new JSONObject().put("version", "2.0").put("autreSonde", true).put("compteurs",
                        new JSONArray().put(new JSONObject().put("heure", "10:00:00").put("noeuds", 5))
                                .put(new JSONObject().put("heure", "10:10:00").put("memoireKo", 51200))),
                "d", "p", "u", "n");
        assertTrue(l.getBoolean("autreSonde"));
        assertEquals("2.0", l.getString("version"));
        assertFalse(l.getJSONArray("compteurs").getJSONObject(0).has("memoireKo"), "memoire absente (Firefox)");
        assertEquals(51200, l.getJSONArray("compteurs").getJSONObject(1).getLong("memoireKo"));
        assertFalse(SondeGelsJournal.nettoyer(new JSONObject(), "d", "p", "u", "n").has("autreSonde"));
    }

    /* retours de Codex du 16/12 */

    @Test
    void cheminDejaNettoyeParLaSondeGardeSonIdEtSonAction() {
        String[] cas = { "api/v1/vente-saisie/{id}/attente", "../api/v1/vente-saisie/{id}/attente",
                "/prestige/api/v1/vente-saisie/3f2b8a10-1c2d-4e5f-8a9b-0c1d2e3f4a5b/attente" };
        for (String u : cas) {
            assertEquals("api/v1/vente-saisie/{id}/attente", SondeGelsJournal.chemin(new JSONObject().put("u", u)), u);
        }
        /* une seconde passe ne change rien */
        String une = SondeGelsJournal.chemin(new JSONObject().put("u", "api/v1/ordonnance/{id}/{id}/pieces"));
        assertEquals(une, SondeGelsJournal.chemin(new JSONObject().put("u", une)));
        assertEquals("api/v1/ordonnance/{id}/{id}/pieces", une);
    }

    @Test
    void adresseSaisieCommeNomDePosteRefusee() {
        String[] adresses = { "192.0.2.25", " 198.51.100.7 ", "fe80::2%2", "2001:db8::1", "[2001:db8::1]", "::1",
                "192.0.2.25:8080" };
        JSONObject auto = new JSONObject().put("posteAuto", "auto-ab12cd34");
        for (String a : adresses) {
            assertArrayEquals(new String[] { "auto-ab12cd34", "auto" },
                    SondeGelsJournal.poste(a, auto, false, "CAISSE1"), "en-tete " + a);
            assertArrayEquals(new String[] { "auto-ab12cd34", "auto" }, SondeGelsJournal.poste(null,
                    new JSONObject(auto.toString()).put("posteSaisi", a), false, "CAISSE1"), "corps " + a);
        }
        /* de vrais noms restent acceptes */
        String[] noms = { "Caisse 2", "CAISSE-1", "poste.accueil", "Caisse 1.2", "PC2024" };
        for (String n : noms) {
            assertEquals(n, SondeGelsJournal.poste(n, auto, false, "")[0], n);
        }
    }

    @Test
    void parametreIllisibleNArretePasLaSonde() {
        /* coupure entre la caisse et la base : getParameter rend null ; seule une valeur lue autre que 1 arrete */
        assertTrue(rest.SondeGelsRessource.recevoirActif(null));
        assertTrue(rest.SondeGelsRessource.recevoirActif("1"));
        assertTrue(rest.SondeGelsRessource.recevoirActif(" 1 "));
        assertFalse(rest.SondeGelsRessource.recevoirActif("0"));
        assertFalse(rest.SondeGelsRessource.recevoirActif(""));
    }
}
