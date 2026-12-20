package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collections;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.serveur.RapportCaisses.Caisse;

/** Seconde contre-verification de Codex du 19/12 : chaque point d'abord rouge. */
class RapportCaissesContreVerification2Test {

    private static String releve(LocalDate jour, String heure, String poste, String adresse, int seq, int cumul) {
        return new JSONObject().put("date", jour + "T" + heure).put("poste", poste).put("posteSource", "auto")
                .put("adresse", adresse).put("onglet", "o1").put("sequence", seq)
                .put("chargement", new JSONObject().put("id", "c1").put("numero", 1).put("heure", "09:00:00"))
                .put("cumul", new JSONObject().put("gels", cumul)).put("gels", new JSONArray()).toString();
    }

    /** B.1 : l'adresse retenue d'un ancien identifiant est la derniere vue, pas la premiere. */
    @Test
    void derniereAdresseHistorique() throws Exception {
        Path d = Files.createTempDirectory("rj-b1");
        LocalDate auj = LocalDate.of(2026, 12, 19), hier = auj.minusDays(1);
        JournalJour.ecrire(d, "sonde-gels", hier, releve(hier, "08:00:00", "auto-aaaaaaaa", "192.168.1.20", 1, 0));
        JournalJour.ecrire(d, "sonde-gels", hier, releve(hier, "17:00:00", "auto-aaaaaaaa", "192.168.1.30", 2, 0));
        RapportJour.Sources s = RapportJourService.sources(d, auj);
        assertEquals("192.168.1.30", s.adressesConnues.get("auto-aaaaaaaa"));
        /* et sur deux jours : le plus recent l'emporte */
        LocalDate avant = auj.minusDays(2);
        JournalJour.ecrire(d, "sonde-gels", avant, releve(avant, "18:00:00", "auto-bbbbbbbb", "192.168.1.40", 1, 0));
        JournalJour.ecrire(d, "sonde-gels", hier, releve(hier, "18:00:00", "auto-bbbbbbbb", "192.168.1.41", 3, 0));
        s = RapportJourService.sources(d, auj);
        assertEquals("192.168.1.41", s.adressesConnues.get("auto-bbbbbbbb"));
    }

    /** B.2 : deux identifiants regroupes au meme chargement gardent chacun leur cumul (2 + 3 = 5). */
    @Test
    void cumulsSeparesDansLeRegroupement() {
        LocalDate j = LocalDate.of(2026, 12, 18);
        RapportJour.Sources s = new RapportJour.Sources();
        s.machine = "SERVEUR";
        s.sonde.add(releve(j, "10:00:00", "auto-aaaaaaaa", "192.168.1.20", 1, 2));
        s.sonde.add(releve(j, "10:05:00", "auto-bbbbbbbb", "192.168.1.20", 2, 3));
        JSONObject r = RapportJour.construire(j, s, LocalDateTime.of(2026, 12, 19, 0, 20));
        JSONArray p = r.getJSONArray("postes");
        JSONObject g = null;
        for (int i = 0; i < p.length(); i++) {
            if (p.getJSONObject(i).getString("poste").equals("Caisse 192.168.1.20 (auto)")) {
                assertEquals(null, g, "ligne regroupee unique");
                g = p.getJSONObject(i);
            }
        }
        assertEquals(5, g.getLong("gels"), p.toString());
        assertEquals(5, r.getJSONObject("totaux").getLong("gels"), "totaux du jour");
    }

    /** 3.4 : une reponse sans contenu reel est une erreur ; un vrai rapport sans activite est accepte. */
    @Test
    void reponsesIncompletes() {
        assertFalse(RapportCaisses.complete("jour",
                new JSONObject().put("success", true).put("rapport", new JSONObject())));
        assertFalse(RapportCaisses.complete("periode",
                new JSONObject("{\"success\":true,\"machine\":null,\"postes\":[],\"jours\":[]}")));
        assertFalse(RapportCaisses.complete("periode",
                new JSONObject("{\"success\":true,\"machine\":\"\",\"postes\":[],\"jours\":[]}")));
        assertTrue(RapportCaisses.complete("periode",
                new JSONObject("{\"success\":true,\"machine\":\"C1\",\"postes\":[],\"jours\":[]}")));
        JSONObject vide = RapportJour.construire(LocalDate.of(2026, 12, 18), new RapportJour.Sources(),
                LocalDateTime.of(2026, 12, 19, 0, 20));
        assertTrue(RapportCaisses.complete("jour", new JSONObject().put("success", true).put("rapport", vide)));
    }

    /** 4.4 : une caisse enregistree par l'ancienne version (libelle adresse:port) se reenregistre. */
    @Test
    void ancienLibelleAutomatique() {
        Caisse c = new Caisse("192.168.1.20", 8080, "192.168.1.20:8080");
        assertEquals("", c.nom);
        assertDoesNotThrow(() -> RapportCaisses.lireListe(RapportCaisses.versJson(Collections.singletonList(c))));
    }
}
