package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Sonde des gels (10/12) : ce que le serveur ecrit dans logs/sonde-gels-*.log. Coherence sur 5 000 resumes tires au
 * hasard (graine fixe) : les nombres sont gardes (bornes, jamais negatifs), tranches = total quand le navigateur est
 * coherent, et rien de saisi (touche, nom, parametre d'appel, champ inconnu) ne passe, meme injecte dans chaque champ
 * texte.
 */
class SondeGelsJournalTest {

    private static final String[] SAISIES = { "DUPONT Marie", "a", "Espace", "0707070707", "ordonnance 12/3",
            "<script>", "x\"y", "nom=KOUASSI", "é", "1 250", "KOUASSI", "Marie-Claire", "Jean-Paul-Marc" };
    private static final String[] CHAMPS = { "montantRecu-inputEl", "textfield-1234-inputEl", "produit-inputEl",
            "gridview-1045", "button-1102-btnEl", "" };
    private static final String[] ECRANS = { "doventemanager", "listeBonLivraison", "fichearticle", "" };

    private static JSONObject resume(Random r, boolean injecter) {
        String[] tr = { "moins100", "de100a300", "de300a1000", "plus1000" };
        JSONObject t = new JSONObject();
        long total = 0, pire = 0;
        for (String c : tr) {
            int n = r.nextInt(r.nextBoolean() ? 1 : 50);
            t.put(c, n);
            total += n;
        }
        pire = total == 0 ? 0 : r.nextInt(5000);
        t.put("total", total).put("pireMs", pire);
        JSONObject o = new JSONObject().put("sequence", r.nextInt(1000)).put("periodeMs", 60000)
                .put("ecran", ECRANS[r.nextInt(ECRANS.length)]).put("touches", t);
        JSONObject pe = new JSONObject();
        pe.put(ECRANS[r.nextInt(3)], new JSONObject().put("touches", total).put("lentes", r.nextInt(5))
                .put("plus1000", 0).put("pireMs", pire));
        o.put("parEcran", pe);
        JSONArray lentes = new JSONArray();
        for (int i = r.nextInt(5); i > 0; i--) {
            JSONObject l = new JSONObject().put("heure", "10:0" + r.nextInt(10) + ":1" + r.nextInt(10))
                    .put("delaiMs", 300 + r.nextInt(4000)).put("champ", CHAMPS[r.nextInt(CHAMPS.length)])
                    .put("ecran", ECRANS[r.nextInt(ECRANS.length)]);
            if (injecter) {
                l.put("touche", SAISIES[r.nextInt(SAISIES.length)]).put("champ", SAISIES[r.nextInt(SAISIES.length)]);
            }
            lentes.put(l);
        }
        o.put("lentes", lentes);
        JSONArray gels = new JSONArray();
        for (int i = r.nextInt(3); i > 0; i--) {
            JSONArray av = new JSONArray()
                    .put(new JSONObject().put("m", "get").put("ms", r.nextInt(3000)).put("statut", 200).put("u",
                            injecter ? "/prestige/api/v1/client/search?nom=" + SAISIES[r.nextInt(SAISIES.length)]
                                    : "/prestige/api/v1/vente/" + (100000 + r.nextInt(900000)) + "/lignes"));
            gels.put(new JSONObject().put("heure", "11:22:33").put("dureeMs", 1000 + r.nextInt(5000))
                    .put("ecran", "doventemanager")
                    .put("champActif", injecter ? SAISIES[r.nextInt(SAISIES.length)] : "montantRecu-inputEl")
                    .put("noeudsDom", 12000).put("appelsAvant", av).put("appelsEnCours", new JSONArray())
                    .put("texte", injecter ? SAISIES[r.nextInt(SAISIES.length)] : "x"));
        }
        o.put("gels", gels);
        if (injecter) {
            o.put("touche", "DUPONT Marie").put("toutesLesTouches", new JSONArray().put("DUPONT Marie"));
        }
        return o;
    }

    @Test
    void coherenceSurMilleResumesTiresAuHasard() {
        Random r = new Random(20261210L);
        for (int i = 0; i < 5000; i++) {
            boolean injecter = i % 2 == 1;
            JSONObject recu = resume(r, injecter);
            JSONObject l = SondeGelsJournal.nettoyer(recu, "2026-12-10T10:00:00", "POSTE1", "caisse1", "Firefox 128");
            JSONObject t = l.getJSONObject("touches");
            long somme = t.getLong("moins100") + t.getLong("de100a300") + t.getLong("de300a1000")
                    + t.getLong("plus1000");
            assertEquals(recu.getJSONObject("touches").getLong("total"), t.getLong("total"));
            assertEquals(t.getLong("total"), somme, "tranches = total");
            assertEquals(recu.getJSONObject("touches").getLong("pireMs"), t.getLong("pireMs"));
            assertEquals(recu.getJSONArray("lentes").length(), l.getJSONArray("lentes").length());
            assertEquals(recu.getJSONArray("gels").length(), l.getJSONArray("gels").length());
            for (int k = 0; k < l.getJSONArray("lentes").length(); k++) {
                JSONObject a = recu.getJSONArray("lentes").getJSONObject(k),
                        b = l.getJSONArray("lentes").getJSONObject(k);
                assertEquals(a.getLong("delaiMs"), b.getLong("delaiMs"));
                assertEquals(a.getString("heure"), b.getString("heure"));
                assertEquals(a.getString("ecran"), b.getString("ecran"));
                assertFalse(b.has("touche"));
                if (!injecter) {
                    assertEquals(a.getString("champ"), b.getString("champ"), "identifiant de champ garde");
                }
            }
            String ligne = l.toString();
            for (String s : SAISIES) {
                if (!s.equals("a")) {
                    assertFalse(ligne.contains(s), "saisie passee au journal : " + s + " dans " + ligne);
                }
            }
            assertFalse(ligne.contains("?"), "parametre d'appel passe au journal : " + ligne);
            assertFalse(
                    ligne.contains("toutesLesTouches") || ligne.contains("\"touche\"") || ligne.contains("\"texte\""),
                    ligne);
            assertFalse(ligne.matches(".*\\d{6}.*/lignes.*"), "identifiant de vente garde : " + ligne);
        }
    }

    private static final String[] FONCTIONS = { "mise en page", "VenteCtr.onQtySpecialKey",
            "VenteCtr.montantRecuFrappe", "App.onLoadNewComponent" };

    /*
     * Fiabilite de la sonde (12/12) : onglet, moment du gel (demarrage / travail), ou est passe le temps, temps par
     * fonction. 4 000 resumes tires au hasard (graine fixe), la moitie avec des saisies injectees dans chaque champ :
     * les noms de fonctions et les nombres sont gardes tels quels, rien de saisi ne passe, les bornes tiennent.
     */
    @Test
    void ongletMomentEtFonctionsGardesSansRienDeSaisi() {
        Random r = new Random(20261212L);
        for (int i = 0; i < 4000; i++) {
            boolean injecter = i % 2 == 1;
            String onglet = Long.toString(1_700_000_000_000L + r.nextInt(1_000_000), 36) + "ab" + r.nextInt(10);
            String moment = r.nextBoolean() ? "demarrage" : "travail";
            JSONArray plusLongues = new JSONArray();
            int nPl = r.nextInt(9);
            for (int k = 0; k < nPl; k++) {
                plusLongues.put((20 + r.nextInt(3000)) + " ms " + FONCTIONS[r.nextInt(FONCTIONS.length)]
                        + (r.nextBoolean() ? " > " + FONCTIONS[r.nextInt(FONCTIONS.length)] : ""));
            }
            if (injecter) {
                plusLongues.put("12 ms " + SAISIES[r.nextInt(SAISIES.length)]);
            }
            long mep = r.nextInt(5000);
            JSONObject olt = new JSONObject().put("misesEnPageMs", mep).put("plusLongues", plusLongues);
            JSONObject pf = new JSONObject();
            int nF = r.nextInt(FONCTIONS.length + 1);
            for (int k = 0; k < nF; k++) {
                pf.put(FONCTIONS[k], new JSONObject().put("appels", 1 + r.nextInt(500)).put("ms", r.nextInt(90000))
                        .put("pireMs", r.nextInt(5000)));
            }
            if (injecter) {
                pf.put(SAISIES[r.nextInt(SAISIES.length)], new JSONObject().put("appels", 1).put("ms", 30));
            }
            JSONObject recu = new JSONObject().put("onglet", injecter && r.nextBoolean() ? "DUPONT Marie" : onglet)
                    .put("touches", new JSONObject().put("total", 0))
                    .put("gels",
                            new JSONArray().put(new JSONObject().put("heure", "11:22:33").put("dureeMs", 1500)
                                    .put("moment",
                                            injecter && r.nextBoolean() ? SAISIES[r.nextInt(SAISIES.length)] : moment)
                                    .put("ouLeTemps", olt)))
                    .put("lentes", new JSONArray()
                            .put(new JSONObject().put("heure", "11:22:34").put("delaiMs", 400).put("ouLeTemps", olt)))
                    .put("parFonction", pf);
            JSONObject l = SondeGelsJournal.nettoyer(recu, "2026-12-12T10:00:00", "CAISSE 1", "caisse1", "Chrome 120");
            JSONObject g = l.getJSONArray("gels").getJSONObject(0);
            String m = g.getString("moment");
            assertTrue(m.equals(moment) || (injecter && m.isEmpty()), "moment : " + m);
            String o = l.getString("onglet");
            assertTrue(o.equals(onglet) || (injecter && o.isEmpty()), "onglet : " + o);
            for (JSONObject x : List.of(g.getJSONObject("ouLeTemps"),
                    l.getJSONArray("lentes").getJSONObject(0).getJSONObject("ouLeTemps"))) {
                assertEquals(mep, x.getLong("misesEnPageMs"));
                JSONArray pl = x.getJSONArray("plusLongues");
                assertEquals(Math.min(SondeGelsJournal.MAX_PLUS_LONGUES, nPl), pl.length(), "fonctions gardees");
                for (int k = 0; k < pl.length(); k++) {
                    assertEquals(plusLongues.getString(k), pl.getString(k));
                }
            }
            JSONObject pfl = l.getJSONObject("parFonction");
            assertEquals(nF, pfl.length());
            for (int k = 0; k < nF; k++) {
                JSONObject a = pf.getJSONObject(FONCTIONS[k]), b = pfl.getJSONObject(FONCTIONS[k]);
                assertEquals(a.getLong("appels"), b.getLong("appels"));
                assertEquals(a.getLong("ms"), b.getLong("ms"));
                assertEquals(a.getLong("pireMs"), b.getLong("pireMs"));
            }
            String ligne = l.toString();
            for (String s : SAISIES) {
                if (!s.equals("a") && !s.equals("é")) {
                    assertFalse(ligne.contains(s), "saisie passee au journal : " + s + " dans " + ligne);
                }
            }
        }
        /* bornes : nombres negatifs ou demesures ramenes, plus de 40 fonctions coupees */
        JSONObject trop = new JSONObject();
        for (int k = 0; k < 60; k++) {
            trop.put("Ctr.f" + k, new JSONObject().put("appels", -3).put("ms", 9e15).put("pireMs", 9e12));
        }
        JSONObject l = SondeGelsJournal.nettoyer(new JSONObject().put("parFonction", trop), "d", "p", "u", "n");
        assertEquals(SondeGelsJournal.MAX_FONCTIONS, l.getJSONObject("parFonction").length());
        JSONObject f = l.getJSONObject("parFonction").getJSONObject(l.getJSONObject("parFonction").keys().next());
        assertEquals(0, f.getLong("appels"));
        assertEquals(SondeGelsJournal.MAX_MS * 1000, f.getLong("ms"));
        assertEquals(SondeGelsJournal.MAX_MS, f.getLong("pireMs"));
    }

    @Test
    void valeursHorsBornesOuNegativesRamenees() {
        JSONObject recu = new JSONObject().put("touches", new JSONObject().put("total", -5).put("pireMs", 9e12))
                .put("lentes", new JSONArray().put(new JSONObject().put("delaiMs", -1).put("heure", "demain")))
                .put("parEcran", new JSONObject().put("DUPONT Marie", new JSONObject().put("touches", 3)));
        JSONObject l = SondeGelsJournal.nettoyer(recu, "d", "p", "u", "n");
        assertEquals(0, l.getJSONObject("touches").getLong("total"));
        assertEquals(SondeGelsJournal.MAX_MS, l.getJSONObject("touches").getLong("pireMs"));
        assertEquals(0, l.getJSONArray("lentes").getJSONObject(0).getLong("delaiMs"));
        assertEquals("", l.getJSONArray("lentes").getJSONObject(0).getString("heure"));
        assertEquals(0, l.getJSONObject("parEcran").length(), "ecran qui n'est pas un identifiant ecarte");
        assertEquals(0, SondeGelsJournal.nettoyer(null, "d", "p", "u", "n").getJSONObject("touches").getLong("total"));
    }

    @Test
    void navigateurFamilleEtVersionSeulement() {
        assertEquals("Firefox 128", SondeGelsJournal
                .navigateur("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0"));
        assertEquals("Edge 120", SondeGelsJournal
                .navigateur("Mozilla/5.0 AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36 Edg/120.0.2210.91"));
        assertEquals("Chrome 120",
                SondeGelsJournal.navigateur("Mozilla/5.0 AppleWebKit/537.36 (KHTML) Chrome/120.0.0.0 Safari/537.36"));
        assertEquals("", SondeGelsJournal.navigateur(null));
    }

    @Test
    void fichierDuJourPlafonneEtLigneDePlafondUneSeuleFois(@TempDir Path d) throws Exception {
        LocalDate j = LocalDate.of(2026, 12, 10);
        String ligne = "{\"x\":\"" + "a".repeat(80) + "\"}";
        int ecrites = 0;
        for (int i = 0; i < 30; i++) {
            ecrites += SondeGelsJournal.ecrire(d, j, ligne, 1000) ? 1 : 0;
        }
        List<String> l = Files.readAllLines(SondeGelsJournal.fichier(d, j), StandardCharsets.UTF_8);
        assertEquals(ecrites + 1, l.size());
        assertEquals("{\"plafond\":1000}", l.get(l.size() - 1));
        assertEquals(1, l.stream().filter(s -> s.contains("plafond")).count());
        assertTrue(Files.size(SondeGelsJournal.fichier(d, j)) <= 1000 + 20);
        assertTrue(SondeGelsJournal.ecrire(d, j.plusDays(1), ligne, 1000), "nouveau jour, nouveau fichier");
    }

    @Test
    void purgeAuDelaDeTrenteJoursSeulement(@TempDir Path d) throws Exception {
        LocalDate j = LocalDate.of(2026, 12, 10);
        Files.write(SondeGelsJournal.fichier(d, j.minusDays(31)), new byte[] { 1 });
        Files.write(SondeGelsJournal.fichier(d, j.minusDays(30)), new byte[] { 1 });
        Files.write(d.resolve("server.log"), new byte[] { 1 });
        assertEquals(1, SondeGelsJournal.purger(d, j));
        assertFalse(Files.exists(SondeGelsJournal.fichier(d, j.minusDays(31))));
        assertTrue(Files.exists(SondeGelsJournal.fichier(d, j.minusDays(30))));
        assertTrue(Files.exists(d.resolve("server.log")));
    }

    /* Retour de Codex du 10/12 : un segment libre de chemin pouvait porter un texte saisi */
    @Test
    void cheminRameneARessourceEtActionSansSegmentLibre() {
        java.util.function.Function<String, String> c = u -> SondeGelsJournal.chemin(new JSONObject().put("u", u));
        assertEquals("api/v1/client/recherche", c.apply("/prestige/api/v1/client/recherche/DUPONT"));
        assertEquals("api/v1/vente/add", c.apply("../api/v1/vente/add/vno"));
        assertEquals("api/v1/vente/:x", c.apply("../api/v1/vente/KOUASSI"));
        assertEquals("api/v1/produit/:x", c.apply("http://h:8080/prestige/api/v1/produit/1234567?nom=X"));
        assertEquals("api/v1/x/y", c.apply("//autre.hote/api/v1/x/y/z"));
        assertEquals("general/:x", c.apply("../general/Marie.jsp"));
        assertFalse(c.apply("/api/v1/paracetamol-Dupont/x").contains("Dupont"));
    }

    @Test
    void apresLeMarqueurDePlafondPlusRienMemeUnePetiteLigne(@TempDir Path d) throws Exception {
        LocalDate j = LocalDate.of(2026, 12, 10);
        assertTrue(SondeGelsJournal.ecrire(d, j, "a".repeat(500), 1000));
        assertFalse(SondeGelsJournal.ecrire(d, j, "b".repeat(600), 1000));
        assertFalse(SondeGelsJournal.ecrire(d, j, "c", 1000), "petite ligne apres le marqueur refusee");
        assertFalse(SondeGelsJournal.ecrire(d, j, "d".repeat(600), 1000));
        List<String> l = Files.readAllLines(SondeGelsJournal.fichier(d, j), StandardCharsets.UTF_8);
        assertEquals(2, l.size(), l.toString());
    }

    @Test
    void purgeNonInterrompueParUnNomADateImpossible(@TempDir Path d) throws Exception {
        LocalDate j = LocalDate.of(2026, 12, 10);
        Files.write(d.resolve("sonde-gels-2026-00-31.log"), new byte[] { 1 });
        Files.write(d.resolve("sonde-gels-2026-01-01.log"), new byte[] { 1 });
        Files.write(d.resolve("sonde-gels-2026-01-02.log"), new byte[] { 1 });
        assertEquals(2, SondeGelsJournal.purger(d, j));
        assertTrue(Files.exists(d.resolve("sonde-gels-2026-00-31.log")));
    }

    @Test
    void adresseDuPosteGardeeEnFormeIpSeulement() {
        assertEquals("192.168.1.24", SondeGelsJournal.adresse("192.168.1.24"));
        assertEquals("0:0:0:0:0:0:0:1", SondeGelsJournal.adresse("0:0:0:0:0:0:0:1"));
        assertEquals("", SondeGelsJournal.adresse("DUPONT"));
        assertEquals("", SondeGelsJournal.adresse(null));
    }

    /* Demande du 11/12 : operations de la vente (ajout, suppression, modification, net, attente, validation) */
    @Test
    void operationsGardeesParActionConnueSeulement() {
        Random r = new Random(1112L);
        String[] actions = { "ajout", "suppression", "modification", "net", "attente", "validation" };
        for (int i = 0; i < 3000; i++) {
            JSONObject ops = new JSONObject();
            JSONArray lentes = new JSONArray();
            long somme = 0;
            for (String a : actions) {
                if (r.nextBoolean()) {
                    int n = 1 + r.nextInt(20), l = r.nextInt(n + 1);
                    ops.put(a, new JSONObject().put("n", n).put("lentes", l).put("totalMs", n * 300L).put("pireMs",
                            900 + r.nextInt(4000)));
                    for (int k = 0; k < l; k++) {
                        int total = 1000 + r.nextInt(5000), serveur = r.nextInt(total + 1);
                        lentes.put(new JSONObject().put("heure", "10:11:12").put("action", a).put("totalMs", total)
                                .put("serveurMs", serveur).put("navigateurMs", total - serveur).put("statut", 200)
                                .put("ecran", "doventemanager").put("produit", "DUPONT Marie"));
                    }
                    somme += l;
                }
            }
            ops.put("DUPONT Marie", new JSONObject().put("n", 3));
            lentes.put(new JSONObject().put("action", "KOUASSI").put("totalMs", 5000));
            JSONObject l = SondeGelsJournal.nettoyer(
                    new JSONObject().put("operations", ops).put("operationsLentes", lentes), "d", "p", "u", "n");
            JSONObject o = l.getJSONObject("operations");
            assertFalse(o.has("DUPONT Marie"));
            for (String a : actions) {
                assertEquals(ops.has(a), o.has(a));
                if (o.has(a)) {
                    assertEquals(ops.getJSONObject(a).getLong("n"), o.getJSONObject(a).getLong("n"));
                    assertEquals(ops.getJSONObject(a).getLong("lentes"), o.getJSONObject(a).getLong("lentes"));
                    assertEquals(ops.getJSONObject(a).getLong("pireMs"), o.getJSONObject(a).getLong("pireMs"));
                }
            }
            JSONArray ol = l.getJSONArray("operationsLentes");
            assertEquals(Math.min(somme, SondeGelsJournal.MAX_OPERATIONS_LENTES), ol.length(),
                    "action inconnue ecartee");
            for (int k = 0; k < ol.length(); k++) {
                JSONObject x = ol.getJSONObject(k);
                assertEquals(x.getLong("totalMs"), x.getLong("serveurMs") + x.getLong("navigateurMs"),
                        "total = serveur + navigateur");
                assertTrue(x.getLong("serveurMs") >= 0 && x.getLong("navigateurMs") >= 0);
            }
            assertFalse(l.toString().contains("DUPONT") || l.toString().contains("KOUASSI")
                    || l.toString().contains("produit"));
        }
    }

    /*
     * Endurance (13/12, sanwi : fluide le matin, lent le soir) : compteurs du navigateur releves toutes les 10 min et
     * chargement de la page (relance). Coherence sur 3 000 resumes tires au hasard (graine fixe) : nombres gardes tels
     * quels dans leurs bornes, jamais negatifs, au plus MAX_COMPTEURS releves, type de chargement connu seulement, rien
     * d'autre (cle inconnue, texte saisi injecte) ne passe.
     */
    @Test
    void compteursDuNavigateurEtChargementGardesBornesSansRienDeSaisi() {
        Random r = new Random(1312L);
        String[] cles = { "composants", "magasins", "cache", "noeuds", "memoireKo", "ventes", "depuisChargementMin" };
        String[] types = { "navigate", "reload", "back_forward", "prerender", "DUPONT Marie", "" };
        for (int i = 0; i < 3000; i++) {
            JSONArray cs = new JSONArray();
            /* jusqu'a 15 releves : le 12e est garde, les suivants coupes (retour de Codex du 13/12) */
            int n = r.nextInt(16);
            for (int k = 0; k < n; k++) {
                int h = r.nextInt(8);
                JSONObject c = new JSONObject().put("heure", h == 0 ? "DUPONT"
                        : h == 1 ? "8:2:0" : "1" + r.nextInt(10) + ":2" + r.nextInt(10) + ":0" + r.nextInt(10));
                for (String cle : cles) {
                    int choix = r.nextInt(10);
                    c.put(cle, choix == 0 ? -5
                            : choix == 1 ? 5_000_000_000L : choix == 2 ? (Object) "12" : r.nextInt(2_000_000));
                }
                c.put("nom", SAISIES[r.nextInt(SAISIES.length)]).put("ecran",
                        r.nextInt(4) == 0 ? "3400930000000" : "doventemanager");
                cs.put(c);
            }
            String type = types[r.nextInt(types.length)];
            JSONObject ch = new JSONObject().put("type", type).put("numero", r.nextInt(50) - 3)
                    .put("sessionNeuve", r.nextBoolean()).put("heure", "08:01:02").put("texte", "KOUASSI");
            JSONObject l = SondeGelsJournal.nettoyer(new JSONObject().put("compteurs", cs).put("chargement", ch), "d",
                    "p", "u", "n");
            JSONArray lc = l.getJSONArray("compteurs");
            assertEquals(Math.min(n, SondeGelsJournal.MAX_COMPTEURS), lc.length(), "un releve garde par releve recu");
            for (int k = 0; k < lc.length(); k++) {
                JSONObject recu = cs.getJSONObject(k), g = lc.getJSONObject(k);
                String hr = recu.getString("heure");
                assertEquals(hr.matches("\\d{2}:\\d{2}:\\d{2}") ? hr : "", g.getString("heure"),
                        "heure mal formee videe");
                assertEquals("doventemanager".equals(recu.getString("ecran")) ? "doventemanager" : "",
                        g.getString("ecran"), "ecran fait de chiffres (CIP) vide");
                for (String cle : cles) {
                    Object v = recu.get(cle);
                    long attendu = v instanceof Number ? Math.max(0, Math.min(100_000_000L, ((Number) v).longValue()))
                            : 0;
                    assertEquals(attendu, g.getLong(cle), cle);
                    assertTrue(g.getLong(cle) >= 0);
                }
                assertFalse(g.has("nom"));
            }
            JSONObject lch = l.getJSONObject("chargement");
            boolean connu = type.matches("navigate|reload|back_forward|prerender");
            assertEquals(connu ? type : "", lch.getString("type"));
            assertEquals(Math.max(0, ch.getInt("numero")), lch.getLong("numero"));
            assertEquals(ch.getBoolean("sessionNeuve"), lch.getBoolean("sessionNeuve"));
            assertEquals("08:01:02", lch.getString("heure"));
            String s = l.toString();
            assertFalse(s.contains("DUPONT") || s.contains("KOUASSI") || s.contains("\"nom\"") || s.contains("texte"));
            for (String saisie : SAISIES) {
                assertFalse(saisie.length() > 3 && s.contains(saisie), saisie);
            }
        }
        /* resume sans compteurs (ancienne sonde) : liste vide et chargement vide, rien d'invente */
        JSONObject vide = SondeGelsJournal.nettoyer(new JSONObject(), "d", "p", "u", "n");
        assertEquals(0, vide.getJSONArray("compteurs").length());
        assertEquals("", vide.getJSONObject("chargement").getString("type"));
        assertEquals(0, vide.getJSONObject("chargement").getLong("numero"));
    }

    /* Retour de Codex du 11/12 : un CIP (que des chiffres) ne passe pas comme ecran */
    @Test
    void ecranFaitDeChiffresRefuse() {
        JSONObject l = SondeGelsJournal.nettoyer(
                new JSONObject().put("ecran", "1234567").put("operationsLentes",
                        new JSONArray().put(
                                new JSONObject().put("action", "ajout").put("totalMs", 1500).put("ecran", "1234567"))),
                "d", "p", "u", "n");
        assertEquals("", l.getString("ecran"));
        assertEquals("", l.getJSONArray("operationsLentes").getJSONObject(0).getString("ecran"));
        assertFalse(l.toString().contains("1234567"));
    }
}
