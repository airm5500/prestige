package rest.service.extranet.tedis;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.extranet.commun.ExtranetException;
import rest.service.extranet.commun.FauxExtranet.Reponse;
import rest.service.extranet.commun.FauxTedis;
import rest.service.extranet.commun.TransportExtranet;
import rest.service.extranet.ubipharm.ListesUbipharmParseur.Ligne;

/**
 * Les 10 listes TEDIS contre un faux site local, aux formats du programme public releve le 27/12. Rapprochement :
 * chaque objet source est compare a sa ligne lue, cellule par cellule ; refus de toute reponse incomplete.
 */
class ListesTedisLecteurTest {

    private static final LocalDate JOUR = LocalDate.of(2026, 12, 27);

    private static Reponse json(Object o) {
        return Reponse.json(o.toString());
    }

    private static FauxTedis site() throws Exception {
        return new FauxTedis().operation("en_ligne_catalogue_filtres",
                p -> json(new JSONObject().put("agence_defaut", 3).put("agences",
                        new JSONArray().put(new JSONObject().put("id", 2).put("nom", "VRIDI"))
                                .put(new JSONObject().put("id", 3).put("nom", "GAGNOA")))));
    }

    /** Produit aux valeurs variees : prix entiers, decimaux ou en texte, famille et CIP parfois absents. */
    private static JSONObject produit(Random r, int i) {
        JSONObject o = new JSONObject().put("id", 281474976700000L + i)
                .put("cip1", i % 7 == 0 ? JSONObject.NULL : String.valueOf(3400000000000L + i))
                .put("ean", String.valueOf(3400000000000L + i))
                .put("designation", "PRODUIT " + i + (i % 5 == 0 ? " <b>B/10</b>" : " CPR"))
                .put("prix_cession_ht",
                        i % 3 == 0 ? (Object) (100 + r.nextInt(50000) + ".500000")
                                : i % 3 == 1 ? (Object) (r.nextInt(20000000) / 4.0) : (Object) r.nextInt(50000))
                .put("prix_public_ttc", 150 + r.nextInt(80000)).put("disponible", r.nextBoolean())
                .put("laboratoire", "LABO " + i % 13).put("colisage", 1 + r.nextInt(300))
                .put("date", "2026-12-" + (10 + i % 15));
        return i % 9 == 0 ? o : o.put("famille", "MEDICAMENT");
    }

    private static String montant(Object v) {
        BigDecimal b = new BigDecimal(v.toString());
        return b.signum() == 0 ? "0" : b.stripTrailingZeros().toPlainString();
    }

    private static List<String> attendu(JSONObject p, String statut) {
        return Arrays.asList("GAGNOA", "", p.getString("designation").replaceAll("</?b>", ""),
                p.isNull("cip1") ? "" : p.getString("cip1"), p.getString("ean"), statut, p.optString("famille", ""), "",
                p.getString("laboratoire"), p.getBoolean("disponible") ? "Oui" : "Non",
                montant(p.get("prix_cession_ht")), montant(p.get("prix_public_ttc")),
                String.valueOf(p.getInt("colisage")));
    }

    private static List<Ligne> lire(FauxTedis f, ListeTedis l) throws ExtranetException {
        List<Ligne> r = ListesTedisLecteur.lire(f.transport(), l, JOUR).lignes;
        for (int i = 0; i < r.size(); i++) {
            assertEquals(i, r.get(i).position, "positions continues");
            assertEquals(l.description().getJSONArray("colonnes").length(), r.get(i).cellules.size());
            assertTrue(r.get(i).agence == null || r.get(i).agence.length() <= 20, "colonne agence de la base");
        }
        return r;
    }

    @Test
    void catalogueEntierQuelleQueSoitLaPageDuServeur() throws Exception {
        for (int plafond : new int[] { 50, 333, 1000 }) {
            Random r = new Random(20261227 + plafond);
            List<JSONObject> tous = new ArrayList<>();
            for (int i = 0; i < 2345; i++) {
                tous.add(produit(r, i));
            }
            try (FauxTedis f = site()) {
                f.operation("en_ligne_catalogue", p -> {
                    assertEquals(3, p.getInt("p_agence_id"));
                    int d = p.getInt("p_offset"), n = Math.min(plafond, p.getInt("p_limite"));
                    return json(new JSONObject().put("total", tous.size()).put("lignes",
                            new JSONArray(tous.subList(d, Math.min(tous.size(), d + n)))));
                });
                List<Ligne> lu = lire(f, ListeTedis.TEDIS_CATALOGUE);
                assertEquals(tous.size(), lu.size());
                for (int i = 0; i < lu.size(); i++) {
                    JSONObject p = tous.get(i);
                    assertEquals(attendu(p, ""), lu.get(i).cellules);
                    assertEquals(p.isNull("cip1") ? null : p.getString("cip1"), lu.get(i).cip);
                    assertNull(lu.get(i).pscode, "jamais l'identifiant interne pris pour une reference");
                    assertEquals("GAGNOA", lu.get(i).agence);
                }
            }
        }
    }

    @Test
    void catalogueIncompletRefuse() throws Exception {
        Random r = new Random(5);
        JSONObject a = produit(r, 1), b = produit(r, 2);
        JSONObject[][] pages = {
                /* page vide avant le total */
                { reponse(3, a, b), reponse(3) },
                /* total qui change */
                { reponse(3, a), reponse(4, b) },
                /* produit lu deux fois */
                { reponse(3, a, b), reponse(3, b) },
                /* plus de lignes que le total */
                { reponse(1, a, b) },
                /* total absent, lignes absentes */
                { new JSONObject().put("lignes", new JSONArray()) }, { new JSONObject().put("total", 2) } };
        for (JSONObject[] suite : pages) {
            try (FauxTedis f = site()) {
                int[] n = { 0 };
                f.operation("en_ligne_catalogue", p -> json(suite[Math.min(n[0]++, suite.length - 1)]));
                assertThrows(ExtranetException.class, () -> lire(f, ListeTedis.TEDIS_CATALOGUE),
                        Arrays.toString(suite));
            }
        }
    }

    private static JSONObject reponse(int total, JSONObject... lignes) {
        return new JSONObject().put("total", total).put("lignes", new JSONArray(Arrays.asList(lignes)));
    }

    @Test
    void rubriquesEtPromotions() throws Exception {
        Random r = new Random(9);
        List<JSONObject> tous = new ArrayList<>();
        for (int i = 0; i < 700; i++) {
            tous.add(produit(r, i).put("date_debut", "2026-12-01").put("date_fin", "20270115"));
        }
        JSONObject rep = new JSONObject().put("lignes", new JSONArray(tous));
        try (FauxTedis f = site()) {
            f.operation("en_ligne_liste_produits_rubrique",
                    p -> Arrays.asList("nouveaux", "reappro").contains(p.getString("p_rubrique"))
                            && p.getInt("p_agence_id") == 3 ? json(rep) : null);
            f.operation("en_ligne_promotions",
                    p -> p.getInt("p_type") == 1 ? json(rep) : json(new JSONObject().put("lignes", JSONObject.NULL)));
            List<Ligne> mep = lire(f, ListeTedis.TEDIS_MISES_EN_PLACE),
                    sorties = lire(f, ListeTedis.TEDIS_SORTIES_RUPTURE), promos = lire(f, ListeTedis.TEDIS_PROMOS_LABO);
            assertEquals(700, mep.size());
            assertEquals(700, sorties.size());
            assertEquals(700, promos.size());
            for (int i = 0; i < 700; i++) {
                JSONObject p = tous.get(i);
                List<String> c = attendu(p, "MISE EN PLACE");
                assertEquals(c, mep.get(i).cellules);
                assertEquals(Arrays.asList("GAGNOA", p.getString("date"), c.get(2), c.get(3), c.get(4), c.get(6), "",
                        c.get(8), c.get(9), c.get(10), c.get(11), c.get(12)), sorties.get(i).cellules);
                assertEquals(Arrays.asList(c.get(2), c.get(3), c.get(4), c.get(8), "2026-12-01", "2027-01-15",
                        c.get(10), c.get(11)), promos.get(i).cellules);
            }
            assertTrue(lire(f, ListeTedis.TEDIS_PROMOS_EXCLUSIVES).isEmpty());
        }
    }

    private static JSONObject document(int i) {
        return new JSONObject().put("id", "bl-" + i).put("numero", "26296" + i + "-BKE")
                .put("date", "2026-12-1" + i % 9).put("type", i % 6 == 0 ? "AVOIR" : "FACTURE")
                .put("total_ht", 1000.5 * i).put("total_remise", i).put("total_tva", "18.00")
                .put("total_ttc", 1180 * i);
    }

    @Test
    void blParQuinzaineEtFactures() throws Exception {
        try (FauxTedis f = site()) {
            f.operation("en_ligne_quinzaines", p -> json(new JSONArray()
                    .put(new JSONObject().put("id", "2026-12-2").put("libelle", "Deuxième quinzaine de décembre 2026"))
                    .put(new JSONObject().put("id", "2026-12-1").put("libelle", "Première quinzaine"))));
            f.operation("en_ligne_bl_quinzaine", p -> {
                boolean deux = "2026-12-2".equals(p.getString("p_quinzaine_id"));
                JSONArray a = new JSONArray();
                for (int i = deux ? 0 : 20; i < (deux ? 20 : 33); i++) {
                    a.put(document(i));
                }
                return json(new JSONObject().put("bons", a));
            });
            List<Ligne> bl = lire(f, ListeTedis.TEDIS_BL_QUINZAINE);
            assertEquals(33, bl.size());
            for (int i = 0; i < 33; i++) {
                JSONObject d = document(i);
                assertEquals(Arrays.asList(i < 20 ? "Deuxième quinzaine de décembre 2026" : "Première quinzaine",
                        d.getString("date"), d.getString("type"), d.getString("numero"), montant(d.get("total_ht")),
                        montant(d.get("total_remise")), "18", montant(d.get("total_ttc"))), bl.get(i).cellules);
                assertEquals(Collections.singletonMap("IDFACTURECLIENT", "bl-" + i), bl.get(i).document);
            }
            f.operation("en_ligne_releves",
                    p -> p.getInt("p_annee") == 2026
                            ? json(new JSONArray().put(document(1).put("periode", "Q1 12/2026").put("protocole", "P-7"))
                                    .put(document(2).put("periode", JSONObject.NULL).put("protocole", JSONObject.NULL)))
                            : Reponse.json(p.getInt("p_annee") == 2025 ? "null" : "[]"));
            List<Ligne> fac = lire(f, ListeTedis.TEDIS_FACTURES_QUINZAINE);
            assertEquals(2, fac.size());
            assertEquals(Arrays.asList("2026", "2026-12-11", "Q1 12/2026", "Oui", "1000.5", "1", "18", "1180"),
                    fac.get(0).cellules);
            assertEquals(Arrays.asList("2026", "2026-12-12", "262962-BKE", "", "2001", "2", "18", "2360"),
                    fac.get(1).cellules);
            assertEquals(3, f.appels("/rest/v1/rpc/en_ligne_releves").size(), "trois annees");
        }
    }

    @Test
    void commandesEtReclamations() throws Exception {
        try (FauxTedis f = site()) {
            f.operation("en_ligne_commandes_attente_liste",
                    p -> json(new JSONArray()
                            .put(new JSONObject().put("id", 7).put("created_at", "2026-12-26T23:05:33.12+00:00"))
                            .put(new JSONObject().put("id", "uuid-8").put("created_at", "2026-12-27T01:00:00+01:00"))));
            f.operation("en_ligne_commande_attente_detail", p -> {
                boolean sept = Integer.valueOf(7).equals(p.get("p_id"));
                return json(new JSONArray().put(new JSONObject().put("designation", sept ? "A" : "B")
                        .put("cip1", "3400000000012").put("qte_commandee", sept ? 30 : 12).put("prix_cession_ht", 3982)
                        .put("prix_public_ttc", 4770.0)));
            });
            List<Ligne> att = lire(f, ListeTedis.TEDIS_COMMANDES_ATTENTE);
            assertEquals(Arrays.asList("26/12/2026 23:05", "A", "30", "3982", "4770"), att.get(0).cellules);
            assertEquals(Arrays.asList("27/12/2026 00:00", "B", "12", "3982", "4770"), att.get(1).cellules);
            assertEquals("3400000000012", att.get(0).cip, "rattachee au produit dans les suggestions");

            f.operation("en_ligne_historique_commandes", p -> {
                assertEquals("2026-09-28", p.getString("p_debut"));
                assertEquals("2026-12-27", p.getString("p_fin"));
                return json(new JSONObject().put("commandes",
                        new JSONArray()
                                .put(document(3).put("type", 2).put("canal", "pharmaml").put("etape", "LIVRÉE")
                                        .put("nb_lignes", 4).put("nb_boites", 40))
                                .put(document(4).put("type", 1).put("canal", "application_mobile")
                                        .put("etape", JSONObject.NULL).put("nb_lignes", 1).put("nb_boites", 0))));
            });
            List<Ligne> h = lire(f, ListeTedis.TEDIS_HISTORIQUE_COMMANDES);
            assertEquals(Arrays.asList("13/12/2026", "262963-BKE", "SPÉCIALE", "PHARMAML", "LIVRÉE", "3001.5", "3",
                    "18", "3540", "4", "40"), h.get(0).cellules);
            assertEquals(Arrays.asList("14/12/2026", "262964-BKE", "NORMALE", "APPLICATION MOBILE", "", "4002", "4",
                    "18", "4720", "1", "0"), h.get(1).cellules);

            f.operation("en_ligne_reclamations", p -> json(new JSONArray().put(document(5).put("statut", "EN COURS"))));
            assertEquals(Arrays.asList("15/12/2026", "262965-BKE", "EN COURS", "5002.5", "5", "18", "5900"),
                    lire(f, ListeTedis.TEDIS_RECLAMATIONS).get(0).cellules);
        }
    }

    /** Un BL sans identifiant ne pourrait plus donner son fichier : liste refusee, jamais gardee ainsi. */
    @Test
    void blSansIdentifiantRefuse() throws Exception {
        for (Object id : new Object[] { JSONObject.NULL, "", "a b" }) {
            try (FauxTedis f = site()) {
                f.operation("en_ligne_quinzaines",
                        p -> json(new JSONArray().put(new JSONObject().put("id", "Q1").put("libelle", "Q1"))));
                f.operation("en_ligne_bl_quinzaine", p -> json(
                        new JSONObject().put("bons", new JSONArray().put(document(1)).put(document(2).put("id", id)))));
                assertTrue(assertThrows(ExtranetException.class, () -> lire(f, ListeTedis.TEDIS_BL_QUINZAINE), "" + id)
                        .getMessage().contains("« id »"));
            }
        }
    }

    @Test
    void champObligatoireAbsentNomme() throws Exception {
        try (FauxTedis f = site()) {
            f.operation("en_ligne_promotions", p -> json(new JSONObject().put("lignes",
                    new JSONArray().put(new JSONObject().put("designation", "SECRET")))));
            ExtranetException e = assertThrows(ExtranetException.class, () -> lire(f, ListeTedis.TEDIS_PROMOS_LABO));
            assertTrue(e.getMessage().contains("« cip1 » absent") && !e.getMessage().contains("SECRET"),
                    e.getMessage());
        }
        for (ListeTedis l : ListeTedis.values()) {
            assertTrue(TransportExtranet.OPERATIONS.contains(l.operation), l.name());
        }
    }
}
