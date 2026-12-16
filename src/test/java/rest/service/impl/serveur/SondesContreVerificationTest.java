package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import rest.service.impl.serveur.ReglagesServeur.Niveau;
import rest.service.impl.serveur.ReglagesServeur.Reglage;

/**
 * Contre-verification par Codex des etapes C et D (16/12) : chaque point reconfirme dans le code est prouve ici par un
 * cas qui echouait sur la premiere version (docs/notices/SONDES_SERVEUR_RAPPORT_JOUR.md, paragraphe 4).
 */
class SondesContreVerificationTest {

    private static final DateTimeFormatter D = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss");
    private static final LocalDate JOUR = LocalDate.of(2026, 12, 15);

    private static JSONObject construire(RapportJour.Sources s) {
        return RapportJour.construire(JOUR, s, LocalDateTime.of(2026, 12, 16, 0, 20));
    }

    /** Releve de la sonde : un chargement, une sequence, des gels de travail (heure, duree). */
    private static String releve(String poste, int sequence, Object[]... gels) {
        JSONArray g = new JSONArray();
        for (Object[] x : gels) {
            g.put(new JSONObject().put("heure", x[0]).put("dureeMs", x[1]).put("moment", "travail")
                    .put("cause", "retour Ajax").put("ecran", "vente"));
        }
        return new JSONObject().put("date", JOUR.atTime(10, 0).format(D)).put("poste", poste).put("onglet", "o1")
                .put("sequence", sequence).put("chargement", new JSONObject().put("id", "ch1").put("numero", 1))
                .put("gels", g).put("cumul", new JSONObject().put("gels", 0)).toString();
    }

    private static String lente(String poste, String debut, long ms) {
        return new JSONObject().put("date", JOUR + "T" + debut).put("methode", "GET").put("route", "api/v1/vente/net")
                .put("ms", ms).put("statut", 200).put("utilisateur", "CAISSE").put("poste", poste).toString();
    }

    private static String origine(JSONObject r, String heure) {
        JSONArray g = r.getJSONArray("gels");
        for (int i = 0; i < g.length(); i++) {
            if (g.getJSONObject(i).getString("heure").startsWith(heure)) {
                return g.getJSONObject(i).getString("origine");
            }
        }
        return null;
    }

    // ------------------------------------------------------------------ B1 : jamais une valeur SQL

    @Test
    void natureSansValeurNiCommentaire() {
        assertEquals("SELECT t_client", RapportJour.nature("SELECT 'FROM DUPONT' AS x FROM t_client"));
        assertEquals("UPDATE t_client", RapportJour.nature("/* FROM DUPONT */ UPDATE t_client SET x=1"));
        assertEquals("SELECT t_vente", RapportJour.nature("SELECT \"JOIN dupont\" , 1 FROM t_vente"));
        assertEquals("SELECT t_vente", RapportJour.nature("SELECT 'it''s FROM dupont' FROM t_vente"));
        assertEquals("DELETE t_ligne", RapportJour.nature("-- FROM dupont\nDELETE FROM t_ligne WHERE id = 3"));
        assertEquals("SELECT t_produit",
                RapportJour.nature("SELECT 1 # FROM dupont\n FROM `laborex`.`t_produit` WHERE nom = 'DUPONT'"));
        for (String sql : Arrays.asList("SELECT 'FROM DUPONT' AS x FROM t_client", "/* JOIN DUPONT */ SELECT 1",
                "SELECT 'INTO dupont'", "UPDATE t_x SET n = 'UPDATE dupont'")) {
            assertFalse(RapportJour.nature(sql).toLowerCase().contains("dupont"), sql);
        }
    }

    // ------------------------------------------------------------------ B2 / B7 : routes sans texte libre, completes

    @Test
    void routeDuModeleJaxRsSansValeur() {
        assertEquals("api/v1/support/serveur/historique",
                RequetesLentesJournal.routeDuModele(Arrays.asList("/historique", "/v1/support/serveur")));
        assertEquals("api/v1/produit/{id}/lots/{code}",
                RequetesLentesJournal.routeDuModele(Arrays.asList("lots/{code: [A-Z0-9]+}", "/v1/produit/{id}")));
        assertEquals("api/v1/recherche/{texte}",
                RequetesLentesJournal.routeDuModele(Arrays.asList("/{texte}", "v1/recherche")));
        assertEquals(null, RequetesLentesJournal.routeDuModele(Collections.emptyList()));
        assertEquals(null, RequetesLentesJournal.routeDuModele(null));
    }

    @Test
    void routeSansModeleNeGardeAucunTexteLibre() {
        for (String uri : Arrays.asList("/prestige/api/v1/recherche/dupont", "/prestige/api/v1/client/dupont/ventes",
                "/prestige/api/v1/recherche/dupont-marie")) {
            String r = RequetesLentesJournal.route(uri);
            assertFalse(r.contains("dupont"), uri + " -> " + r);
            assertTrue(r.startsWith("api/v1/"), r);
        }
        assertEquals("api/v1/recherche/:x", RequetesLentesJournal.route("/prestige/api/v1/recherche/dupont"));
        assertEquals("api/v1/vente", RequetesLentesJournal.route("/prestige/api/v1/vente"));
        /* le modele JAX-RS passe avant l'adresse */
        JSONObject l = RequetesLentesJournal.ligne(JOUR.atTime(10, 0), "GET", "/prestige/api/v1/recherche/dupont", 1500,
                200, "caisse", "CAISSE1", false, "SERVEUR", null, "SERVEUR", "domain1", "api/v1/recherche/{texte}");
        assertEquals("api/v1/recherche/{texte}", l.getString("route"));
    }

    // ------------------------------------------------------------------ B3 : le gel finit a son heure

    @Test
    void gelRecouvertParUneRequeteDuMemePoste() {
        RapportJour.Sources s = new RapportJour.Sources();
        /* gel reel de 10:00:02 a 10:00:10, note par la sonde a 10:00:10 ; requete du poste de 10:00:03 a 10:00:06 */
        s.sonde.add(releve("CAISSE1", 1, new Object[] { "10:00:10", 8000 }));
        s.requetesLentes.add(lente("CAISSE1", "10:00:03", 3000));
        assertEquals("serveur", origine(construire(s), "10:00:10"));
        /* une requete commencee apres la fin du gel n'en est pas l'origine */
        s = new RapportJour.Sources();
        s.sonde.add(releve("CAISSE1", 1, new Object[] { "10:00:10", 8000 }));
        s.requetesLentes.add(lente("CAISSE1", "10:00:14", 3000));
        assertEquals("navigateur", origine(construire(s), "10:00:10"));
        /* requete MariaDB pendant le gel : base */
        s = new RapportJour.Sources();
        s.sonde.add(releve("CAISSE1", 1, new Object[] { "10:00:10", 8000 }));
        RapportJour.RequeteBase b = new RapportJour.RequeteBase();
        b.debut = JOUR.atTime(10, 0, 2);
        b.dureeS = 3;
        b.client = "CAISSE1";
        b.nature = "SELECT t_x";
        s.mariadb.add(b);
        assertEquals("base", origine(construire(s), "10:00:10"));
    }

    // ------------------------------------------------------------------ B4 : une erreur du pool n'est pas une coupure

    @Test
    void seulesLesVraiesCoupuresComptent() {
        assertEquals("coupure", GardeJournal
                .mesure(JOUR.atTime(10, 0), null, 1L, 1.0, null, "pas de reponse en 5 s", 0, 0).getString("base"));
        assertEquals("coupure", GardeJournal.mesure(JOUR.atTime(10, 0), null, 1L, 1.0, null, "base injoignable", 0, 0)
                .getString("base"));
        assertEquals("coupure", GardeJournal
                .mesure(JOUR.atTime(10, 0), null, 1L, 1.0, null, "appel precedent bloque", 0, 0).getString("base"));
        for (String r : Arrays.asList("pool absent", "erreur", "interrompu")) {
            assertEquals("erreur",
                    GardeJournal.mesure(JOUR.atTime(10, 0), null, 1L, 1.0, null, r, 0, 0).getString("base"), r);
        }
        RapportJour.Sources s = new RapportJour.Sources();
        s.garde.add(GardeJournal.mesure(JOUR.atTime(10, 0), null, 1L, 1.0, null, "pool absent", 0, 0).toString());
        s.sonde.add(releve("CAISSE1", 1, new Object[] { "10:00:30", 2000 }));
        JSONObject r = construire(s);
        assertEquals(0, r.getInt("minutesCoupure"));
        assertEquals("navigateur", origine(r, "10:00:30"));
    }

    // ------------------------------------------------------------------ redemarrages, coupures, fenetres

    @Test
    void unRedeploiementNEstPasUnRedemarrage() {
        RapportJour.Sources s = new RapportJour.Sources();
        s.garde.add(GardeJournal.demarrage(JOUR.atTime(10, 0), 3_600_000L).toString());
        JSONObject r = construire(s);
        assertEquals(1, r.getJSONArray("redemarrages").length(), "l'evenement reste dans la liste");
        assertEquals(0, r.getJSONObject("totaux").getInt("redemarrages"));
        s = new RapportJour.Sources();
        s.garde.add(new JSONObject().put("date", JOUR.atTime(9, 59).format(D)).put("type", "arret").toString());
        s.garde.add(GardeJournal.demarrage(JOUR.atTime(10, 0), 30_000L).toString());
        assertEquals(1, construire(s).getJSONObject("totaux").getInt("redemarrages"));
    }

    @Test
    void deuxMesuresDeLaMemeMinuteFontUneSeuleCoupure() {
        RapportJour.Sources s = new RapportJour.Sources();
        for (String h : Arrays.asList("10:40:05", "10:40:50", "10:41:20")) {
            s.garde.add(GardeJournal
                    .mesure(LocalDateTime.parse(JOUR + "T" + h), null, 1L, 1.0, null, "base injoignable", 0, 0)
                    .toString());
        }
        JSONObject r = construire(s);
        assertEquals(2, r.getInt("minutesCoupure"));
        assertEquals(1, r.getJSONArray("coupures").length());
        assertEquals(2, r.getJSONArray("coupures").getJSONObject(0).getInt("minutes"));
    }

    @Test
    void lesFenetresVoientLesGelsAuDelaDuTroisCentieme() {
        RapportJour.Sources s = new RapportJour.Sources();
        int seq = 1;
        List<Object[]> lot = new ArrayList<>();
        for (int i = 0; i < 300; i++) {
            lot.add(new Object[] { String.format("%02d:%02d:00", 7 + i / 60, i % 60), 1500 });
            if (lot.size() == 50) {
                s.sonde.add(releve("CAISSE1", seq++, lot.toArray(new Object[0][])));
                lot.clear();
            }
        }
        for (int i = 0; i < 50; i++) {
            lot.add(new Object[] { String.format("16:00:%02d", i), 1500 });
        }
        s.sonde.add(releve("CAISSE1", seq, lot.toArray(new Object[0][])));
        JSONObject r = construire(s);
        assertEquals(350, r.getJSONObject("totaux").getInt("gels"));
        JSONObject seize = null;
        JSONArray f = r.getJSONArray("fenetres");
        for (int i = 0; i < f.length(); i++) {
            if ("16:00".equals(f.getJSONObject(i).getString("minute"))) {
                seize = f.getJSONObject(i);
            }
        }
        assertTrue(seize != null, "fenetre de 16:00");
        assertEquals(50, seize.getInt("gels"));
    }

    // ------------------------------------------------------------------ lecture des journaux

    @Test
    void uneLigneMariadbMalformeeNInvalidePasLesAutres() {
        long ts = LocalDateTime.of(2026, 12, 15, 11, 48, 3).toEpochSecond(ZoneOffset.UTC);
        List<String> l = Arrays.asList("# User@Host: root[root] @ CAISSE4 [192.168.1.54]",
                "# Query_time: 5.5  Lock_time: 0.1  Rows_sent: 1  Rows_examined: 12", "SET timestamp=" + ts + ";",
                "SELECT 1 FROM t_a;", "# User@Host: root[root] @ CAISSE5 [192.168.1.55]",
                "# Query_time: 1..2  Lock_time: 0  Rows_sent: 1  Rows_examined: 1", "SET timestamp=" + (ts + 5) + ";",
                "SELECT 1 FROM t_b;", "# User@Host: root[root] @ CAISSE6 [192.168.1.56]",
                "# Query_time: 2.5  Lock_time: 0  Rows_sent: 1  Rows_examined: 3", "SET timestamp=" + (ts + 9) + ";",
                "SELECT 1 FROM t_c;");
        List<RapportJour.RequeteBase> r = RapportJour.lireJournalMariadb(l, JOUR, ZoneOffset.UTC);
        assertEquals(2, r.size());
        assertEquals("CAISSE4", r.get(0).client);
        assertEquals("CAISSE6", r.get(1).client);
    }

    @Test
    void journalDuRamasseMiettesSurUnAutreLecteur() {
        Path d = Paths.get("logs");
        assertEquals(Paths.get("D:/diagnostic/gc.log").toAbsolutePath(),
                RapportJourService.journalGc(d, Arrays.asList("-Xlog:gc*:file=D:/diagnostic/gc.log:time")));
        assertEquals(Paths.get("D:\\Program Files\\payara\\gc.log").toAbsolutePath(), RapportJourService.journalGc(d,
                Arrays.asList("-Xlog:gc*:file=\"D:\\Program Files\\payara\\gc.log\":time,uptime")));
        assertEquals(Paths.get("logs/gc.log").toAbsolutePath(),
                RapportJourService.journalGc(d, Arrays.asList("-Xlog:gc*:file=logs/gc.log:time")));
        assertEquals(d.resolve("gc.log"), RapportJourService.journalGc(d, Arrays.asList("-Xmx2g")));
    }

    // ------------------------------------------------------------------ rapport garde : un producteur a la fois

    @Test
    void deuxProducteursDuMemeRapportNeLaissentJamaisUnFichierCoupe(@TempDir Path dossier) throws Exception {
        StringBuilder gros = new StringBuilder();
        for (int i = 0; i < 40_000; i++) {
            gros.append("abcdefghij");
        }
        ExecutorService ex = Executors.newFixedThreadPool(8);
        try {
            for (int tour = 0; tour < 30; tour++) {
                List<Future<?>> l = new ArrayList<>();
                for (int p = 0; p < 8; p++) {
                    final int n = p;
                    l.add(ex.submit(() -> RapportJourService.garder(dossier, JOUR,
                            new JSONObject().put("producteur", n).put("contenu", gros.toString()))));
                }
                for (Future<?> f : l) {
                    f.get();
                }
                String t = new String(Files.readAllBytes(RapportJourService.fichierRapport(dossier, JOUR)),
                        StandardCharsets.UTF_8);
                JSONObject o = new JSONObject(t);
                assertEquals(400_000, o.getString("contenu").length(), "tour " + tour);
            }
        } finally {
            ex.shutdownNow();
        }
        try (java.util.stream.Stream<Path> s = Files.list(dossier)) {
            assertEquals(1, s.count(), "aucun fichier temporaire laisse");
        }
    }

    // ------------------------------------------------------------------ reglages et liste fermee

    @Test
    void seuilDecimalDeMariadbNonTronque() {
        Map<String, String> v = new HashMap<>();
        v.put("slow_query_log", "ON");
        v.put("long_query_time", "1.900000");
        List<Reglage> l = ReglagesServeur.comparer(16 * ReglagesServeur.GO, 8, 3 * ReglagesServeur.GO, v, 4, 50);
        Reglage r = l.stream().filter(x -> x.cle.equals("long_query_time")).findFirst().get();
        assertEquals(Niveau.A_AJUSTER, r.niveau);
        v.put("long_query_time", "1.000000");
        l = ReglagesServeur.comparer(16 * ReglagesServeur.GO, 8, 3 * ReglagesServeur.GO, v, 4, 50);
        assertEquals(Niveau.OK, l.stream().filter(x -> x.cle.equals("long_query_time")).findFirst().get().niveau);
    }

    @Test
    void listeFermeeLimiteeAuxValeursConseillees() {
        for (String c : Arrays.asList("asadmin set-log-attributes " + ConfigPayara.CLE_ROTATION + "=1000000",
                "asadmin set-log-attributes " + ConfigPayara.CLE_ROTATION + "=999999999", "asadmin set-log-attributes "
                        + ConfigPayara.CLE_ROTATION + "=20971520:" + ConfigPayara.CLE_HISTORIQUE + "=1")) {
            assertFalse(ApplicationPayara.autorisee(ApplicationPayara.decouper(c)), c);
        }
        assertTrue(ApplicationPayara.autorisee(ApplicationPayara.decouper("asadmin set-log-attributes "
                + ConfigPayara.CLE_ROTATION + "=20971520:" + ConfigPayara.CLE_HISTORIQUE + "=30")));
    }
}
