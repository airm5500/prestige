package rest.service.extranet.commun;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URI;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.extranet.commun.ExtranetException.Nature;
import rest.service.extranet.commun.FauxExtranet.Appel;
import rest.service.extranet.commun.FauxExtranet.Reponse;

/** Connexion et lecture du site TEDIS reconstruit (27/12), contre un faux site local. */
class ConnexionTedisTest {

    private static final String OP = "en_ligne_quinzaines";

    @Test
    void connexionPuisLectureSansCookie() throws Exception {
        try (FauxTedis f = new FauxTedis()) {
            f.operation(OP, p -> Reponse.json("[]"));
            TransportExtranet t = f.transport();
            assertEquals("[]", t.operation(OP, new JSONObject()));
            assertEquals("[]", t.operation(OP, new JSONObject()));
            assertEquals(1, f.appels("/auth").size(), "une seule connexion pour deux lectures");
            assertEquals(SessionExtranet.Etat.VALIDE, t.session().etat());
            JSONObject p = t.session().publique();
            assertTrue(p.getBoolean("definie"));
            assertEquals("CONNEXION", p.getString("mode"));
            assertFalse(p.toString().contains("jeton-essai") || p.toString().contains(FauxTedis.CLE));
            assertEquals("", t.session().enTeteCookie());
            for (Appel a : f.serveur.appels()) {
                assertNull(a.cookie);
                assertFalse((a.chemin + a.requete).contains("Mdp"), "mot de passe jamais dans l'adresse");
            }
        }
    }

    @Test
    void jetonExpireUneSeuleReconnexion() throws Exception {
        try (FauxTedis f = new FauxTedis()) {
            f.operation(OP, p -> Reponse.json("[1]"));
            TransportExtranet t = f.transport();
            t.operation(OP, new JSONObject());
            f.jetons.incrementAndGet(); /* le jeton garde n'est plus valable */
            assertEquals("[1]", t.operation(OP, new JSONObject()));
            assertEquals(2, f.appels("/auth").size());
            f.operation(OP, p -> FauxTedis.erreur(401, "{}"));
            assertEquals(Nature.SESSION_EXPIREE,
                    assertThrows(ExtranetException.class, () -> t.operation(OP, new JSONObject())).nature());
            assertEquals(3, f.appels("/auth").size(), "jamais de boucle");
        }
    }

    @Test
    void refusNonRetente() throws Exception {
        try (FauxTedis f = new FauxTedis()) {
            TransportExtranet t = f.transport("mauvais");
            for (int i = 0; i < 2; i++) {
                ExtranetException e = assertThrows(ExtranetException.class, () -> t.operation(OP, new JSONObject()));
                assertEquals(Nature.CONNEXION_REFUSEE, e.nature());
                assertFalse(e.getMessage().contains("mauvais") || e.getMessage().contains("SECRET"));
            }
            assertEquals(1, f.appels("/auth").size(), "compte jamais bloque par des essais repetes");
        }
    }

    @Test
    void panneOuTropDEssaisNeBloquentPas() throws Exception {
        for (int statut : new int[] { 429, 500, 503 }) {
            try (FauxTedis f = new FauxTedis()) {
                f.serveur.route("/auth/v1/token", FauxTedis.erreur(statut, "{}"));
                TransportExtranet t = f.transport();
                for (int i = 0; i < 2; i++) {
                    assertEquals(Nature.TRANSPORT,
                            assertThrows(ExtranetException.class, () -> t.operation(OP, new JSONObject())).nature());
                }
                assertEquals(2, f.appels("/auth").size(), "nouvel essai permis apres " + statut);
            }
        }
    }

    @Test
    void siteChangeOuServeurEtranger() throws Exception {
        for (String d : new String[] { "https://pirate.example", "http://api.tpci.gpharma.cloud",
                "https://gpharma.cloud.pirate.example", "https://x@api.gpharma.cloud", "https://api.gpharma.cloud:8443",
                "https://api.gpharma.cloud/x", "pas une adresse" }) {
            try (FauxTedis f = new FauxTedis(d)) {
                ExtranetException e = assertThrows(ExtranetException.class,
                        () -> f.transport().operation(OP, new JSONObject()), d);
                assertTrue(e.getMessage().contains("a changé"), d + " : " + e.getMessage());
            }
        }
        assertTrue(ConnexionTedis.serveurAdmis(URI.create("https://www.tedispharma-ci.com/"),
                URI.create("https://api.tpci.gpharma.cloud")));
        assertNull(ConnexionTedis.programme("<html><form><input type=password></form></html>"));
    }

    @Test
    void erreursDeLecture() throws Exception {
        Object[][] cas = { { 403, "{\"code\":\"42501\"}", Nature.REPONSE_INATTENDUE, "pas accès" },
                { 404, "{\"code\":\"PGRST202\"}", Nature.REPONSE_INATTENDUE, "à adapter" },
                { 500, "panne", Nature.TRANSPORT, "indisponible" } };
        for (Object[] c : cas) {
            try (FauxTedis f = new FauxTedis()) {
                f.operation(OP, p -> FauxTedis.erreur((int) c[0], (String) c[1]));
                ExtranetException e = assertThrows(ExtranetException.class,
                        () -> f.transport().operation(OP, new JSONObject()));
                assertEquals(c[2], e.nature());
                assertTrue(e.getMessage().contains((String) c[3]), e.getMessage());
                assertEquals(1, f.appels("/auth").size());
            }
        }
    }

    @Test
    void lectureSeule() throws Exception {
        try (FauxTedis f = new FauxTedis()) {
            TransportExtranet t = f.transport();
            for (String n : new String[] { "en_ligne_commande", "en_ligne_panier_ajouter", "en_ligne_panier_vider",
                    "en_ligne_reclamation_soumettre", "en_ligne_commande_attente_supprimer",
                    "en_ligne_commande_attente_reintegrer", "en_ligne_changer_mot_de_passe",
                    "en_ligne_enregistrer_compte", "en_ligne_quinzaines/../en_ligne_commande", null, "" }) {
                assertThrows(Exception.class, () -> t.operation(n, new JSONObject()), String.valueOf(n));
            }
            assertTrue(f.serveur.appels().isEmpty(), "refuse avant tout appel, connexion comprise");
            for (String n : TransportExtranet.OPERATIONS) {
                assertFalse(n.matches(".*(ajouter|modifier|supprimer|vider|soumettre|enregistrer|importer|mettre|"
                        + "reintegrer|reprendre|integrer|changer|objectif).*|en_ligne_commande"), n);
            }
        }
        assertThrows(ExtranetException.class,
                () -> new FauxExtranet().transport(SourceExtranet.DPCI, 0, "a=b").operation(OP, new JSONObject()),
                "operations reservees a TEDIS");
    }

    @Test
    void cookieRefuse() {
        SessionExtranet s = new SessionExtranet(SourceExtranet.TEDIS);
        assertNotNull(s.definir("a=b", "test"));
        assertFalse(s.utilisable());
        assertNull(new SessionExtranet(SourceExtranet.DPCI).definir("a=b", "test"));
    }

    /** Retour de Codex (28/12) : lectures simultanees, une seule connexion ; jamais le jeton d'une autre efface. */
    @Test
    void lecturesSimultaneesUneSeuleConnexion() throws Exception {
        for (boolean perdue : new boolean[] { false, true }) {
            try (FauxTedis f = new FauxTedis()) {
                f.operation("en_ligne_quinzaines", p -> FauxExtranet.Reponse.json("[]"));
                TransportExtranet t = f.transport();
                if (perdue) {
                    t.operation("en_ligne_quinzaines", new org.json.JSONObject());
                    f.jetons.incrementAndGet();
                }
                int avant = f.appels("/auth/").size();
                java.util.concurrent.ExecutorService ex = java.util.concurrent.Executors.newFixedThreadPool(8);
                try {
                    java.util.concurrent.CyclicBarrier depart = new java.util.concurrent.CyclicBarrier(8);
                    java.util.List<java.util.concurrent.Future<String>> l = new java.util.ArrayList<>();
                    for (int i = 0; i < 8; i++) {
                        l.add(ex.submit(() -> {
                            depart.await();
                            return t.operation("en_ligne_quinzaines", new org.json.JSONObject());
                        }));
                    }
                    for (java.util.concurrent.Future<String> x : l) {
                        assertEquals("[]", x.get());
                    }
                } finally {
                    ex.shutdownNow();
                }
                assertEquals(1, f.appels("/auth/").size() - avant, "session perdue : " + perdue);
                assertTrue(t.session().utilisable());
            }
        }
    }

    /** Session effacee pendant une lecture : la reponse tardive ne la dit pas « valide ». */
    @Test
    void sessionEffaceePendantLaLecture() throws Exception {
        try (FauxTedis f = new FauxTedis()) {
            TransportExtranet[] t = new TransportExtranet[1];
            f.operation("en_ligne_quinzaines", p -> {
                t[0].session().effacer();
                return FauxExtranet.Reponse.json("[]");
            });
            t[0] = f.transport();
            assertEquals("[]", t[0].operation("en_ligne_quinzaines", new org.json.JSONObject()));
            assertEquals("NON_CONFIGUREE", t[0].session().publique().getString("etat"));
        }
    }
}
