package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.serveur.RapportCaisses.Caisse;
import rest.service.impl.serveur.RapportCaisses.Etat;
import rest.service.impl.serveur.RapportCaisses.Reponse;

/** Points de la contre-verification de Codex du 19/12 (rapports des caisses), chacun d'abord rouge. */
class RapportCaissesContreVerificationTest {

    /** 4.4 : une caisse enregistree sans nom se relit et se reenregistre. */
    @Test
    void libelleAutomatiqueReenregistrable() {
        List<Caisse> l = RapportCaisses
                .lireListe(new JSONArray().put(new JSONObject().put("adresse", "192.168.1.20").put("port", 8080)));
        assertDoesNotThrow(() -> RapportCaisses.lireListe(RapportCaisses.versJson(l)));
        String longue = "a" + "b".repeat(98);
        List<Caisse> l2 = RapportCaisses
                .lireListe(new JSONArray().put(new JSONObject().put("adresse", longue).put("port", 65535)));
        assertDoesNotThrow(() -> RapportCaisses.lireListe(RapportCaisses.versJson(l2)));
        assertEquals("", l2.get(0).nom, "nom vide garde vide en base (colonne de 60)");
    }

    /** 4.5 : un corps sans liste n'efface pas la liste ; une liste vide explicite reste permise. */
    @Test
    void corpsSansListeRefuse() {
        assertThrows(IllegalArgumentException.class, () -> RapportCaisses.listeDuCorps("{}"));
        assertThrows(IllegalArgumentException.class, () -> RapportCaisses.listeDuCorps("{\"caisses\":\"invalide\"}"));
        assertThrows(IllegalArgumentException.class, () -> RapportCaisses.listeDuCorps(""));
        assertTrue(RapportCaisses.listeDuCorps("{\"caisses\":[]}").isEmpty());
    }

    /** 2.1 : le compte de l'utilisateur ne passe pas d'un poste a l'autre. */
    @Test
    void rienDeNominatifEntrePostes() {
        JSONObject r = new JSONObject().put("requetesLentes", new JSONObject().put("liste",
                new JSONArray().put(new JSONObject().put("utilisateur", "prenom.nom").put("route", "api/x"))));
        String s = RapportCaisses.sansNominatif(new JSONObject().put("rapport", r)).toString();
        assertFalse(s.contains("prenom.nom"), s);
        assertTrue(s.contains("api/x"));
        JSONObject p = new JSONObject().put("postes", new JSONArray().put(new JSONObject().put("poste", "C1")));
        assertEquals(p.toString(), RapportCaisses.sansNominatif(new JSONObject(p.toString())).toString());
    }

    private static HttpServer serveur(String corps, int attenteMs) throws Exception {
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/", x -> {
            try {
                Thread.sleep(attenteMs);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            byte[] b = corps.getBytes(StandardCharsets.UTF_8);
            x.sendResponseHeaders(200, b.length);
            x.getResponseBody().write(b);
            x.close();
        });
        s.setExecutor(Executors.newFixedThreadPool(64));
        s.start();
        return s;
    }

    /** 3.4 : une reponse « success » sans contenu n'est pas une caisse joignable. */
    @Test
    void reponseVideRefusee() throws Exception {
        HttpServer s = serveur("{\"success\":true}", 0);
        try {
            List<Caisse> l = List.of(new Caisse("127.0.0.1", s.getAddress().getPort(), "Vide"));
            assertEquals(Etat.ERREUR,
                    RapportCaissesService.appelerToutes(l, "periode?du=2026-12-19&au=2026-12-19", "k").get(0).etat);
            assertEquals(Etat.ERREUR, RapportCaissesService.appelerToutes(l, "jour?jour=2026-12-19", "k").get(0).etat);
        } finally {
            s.stop(0);
        }
    }

    /** 4.1 : trente caisses muettes ne retiennent pas l'ecran plus de 12 s ; trente rapides sont toutes lues. */
    @Test
    void trenteCaisses() throws Exception {
        HttpServer muet = serveur("{}", 20000);
        String bon = new JSONObject().put("success", true).put("machine", "M").put("domaine", "d")
                .put("postes", new JSONArray()).put("jours", new JSONArray()).toString();
        HttpServer rapide = serveur(bon, 300);
        try {
            List<Caisse> m = new ArrayList<>(), r = new ArrayList<>();
            for (int i = 0; i < 30; i++) {
                m.add(new Caisse("127.0.0.1", muet.getAddress().getPort(), "M" + i));
                r.add(new Caisse("127.0.0.1", rapide.getAddress().getPort(), "R" + i));
            }
            long t0 = System.currentTimeMillis();
            List<Reponse> rm = RapportCaissesService.appelerToutes(m, "periode?du=2026-12-19&au=2026-12-19", "k");
            long d = System.currentTimeMillis() - t0;
            assertTrue(d < 12000, "trente muettes : " + d + " ms");
            assertEquals(30, rm.size());
            assertTrue(rm.stream().allMatch(x -> x.etat == Etat.INJOIGNABLE));
            t0 = System.currentTimeMillis();
            List<Reponse> rr = RapportCaissesService.appelerToutes(r, "periode?du=2026-12-19&au=2026-12-19", "k");
            d = System.currentTimeMillis() - t0;
            assertEquals(30, rr.size());
            assertTrue(rr.stream().allMatch(x -> x.etat == Etat.OK), "trente rapides toutes OK");
            assertTrue(d < 5000, "trente rapides : " + d + " ms");
        } finally {
            muet.stop(0);
            rapide.stop(0);
        }
    }
}
