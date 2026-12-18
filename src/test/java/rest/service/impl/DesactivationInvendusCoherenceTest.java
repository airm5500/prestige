package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Plan du 17/12, point 5 : desactivation des articles invendus par lot, puis annulation d'un lot.
 * <p>
 * Regles verifiees sur des milliers de recherches tirees au hasard (graine fixe), plusieurs lots successifs sur la meme
 * base simulee :
 * <ul>
 * <li>a desactiver + avec stock + deja inactifs = produits distincts du resultat, sans recouvrement ;</li>
 * <li>aucun produit avec du stock (positif ou negatif) n'est desactive ; aucun produit deja inactif n'entre dans un lot
 * ;</li>
 * <li>annuler un lot rend chaque produit du lot a son etat d'avant (actif), sauf ceux reactives ou supprimes
 * entre-temps ; les produits des autres lots et ceux deja inactifs avant ne bougent pas ;</li>
 * <li>desactiver puis annuler tous les lots, dans n'importe quel ordre, rend la base de depart.</li>
 * </ul>
 */
class DesactivationInvendusCoherenceTest {

    private static final long GRAINE = 20261217L;

    @Test
    @DisplayName("Partage du resultat, lots et annulations : jamais de produit avec stock, retour exact a l'etat d'avant")
    void lotsAuHasard() {
        Random r = new Random(GRAINE);
        for (int base = 0; base < 400; base++) {
            int n = 20 + r.nextInt(120);
            Map<String, String> statut = new LinkedHashMap<>();
            Map<String, Long> stock = new HashMap<>();
            Set<String> compense = new HashSet<>();
            for (int i = 0; i < n; i++) {
                String id = "P" + i;
                statut.put(id, r.nextInt(6) == 0 ? "disable" : r.nextInt(30) == 0 ? "delete" : "enable");
                int t = r.nextInt(10);
                stock.put(id, t < 5 ? 0L : t < 9 ? 1L + r.nextInt(40) : -1L - r.nextInt(3));
                /* un produit sur dix a deux emplacements dont les stocks se compensent (+k / -k) */
                if (stock.get(id) == 0L && r.nextInt(10) == 0) {
                    compense.add(id);
                }
            }
            Map<String, String> depart = new HashMap<>(statut);
            List<List<String>> lots = new ArrayList<>();
            for (int k = 0; k < 1 + r.nextInt(5); k++) {
                /* resultat de recherche : sous-ensemble, avec doublons */
                List<DesactivationInvendus.Candidat> res = new ArrayList<>();
                for (int i = 0; i < n; i++) {
                    if (r.nextInt(3) == 0) {
                        String id = "P" + i;
                        long dk = 1 + r.nextInt(9);
                        DesactivationInvendus.Candidat c = compense.contains(id)
                                ? DesactivationInvendus.Candidat.parEmplacements(id, statut.get(id), dk, -dk)
                                : DesactivationInvendus.Candidat.parEmplacements(id, statut.get(id), stock.get(id));
                        res.add(c);
                        if (r.nextInt(15) == 0) {
                            res.add(c);
                        }
                    }
                }
                DesactivationInvendus.Partage p = DesactivationInvendus.partager(res);
                Set<String> distincts = new HashSet<>();
                res.forEach(c -> distincts.add(c.id));
                Set<String> union = new HashSet<>(p.aDesactiver);
                union.addAll(p.avecStock);
                union.addAll(p.dejaInactifs);
                assertEquals(distincts, union, "partage complet");
                assertEquals(distincts.size(), p.aDesactiver.size() + p.avecStock.size() + p.dejaInactifs.size(),
                        "aucun recouvrement, aucun doublon");
                for (String id : p.aDesactiver) {
                    assertEquals(0L, stock.get(id), "jamais un produit avec stock");
                    assertFalse(compense.contains(id), "jamais un produit dont les stocks se compensent");
                    assertEquals("enable", statut.get(id), "jamais un produit deja inactif");
                }
                for (String id : p.avecStock) {
                    assertTrue(stock.get(id) != 0 || compense.contains(id));
                }
                p.aDesactiver.forEach(id -> statut.put(id, "disable"));
                lots.add(new ArrayList<>(p.aDesactiver));
                /* entre-temps, un produit d'un lot est reactive a la main, ou supprime */
                if (!p.aDesactiver.isEmpty() && r.nextInt(4) == 0) {
                    statut.put(p.aDesactiver.get(r.nextInt(p.aDesactiver.size())),
                            r.nextBoolean() ? "enable" : "delete");
                }
            }
            /* annulation des lots dans un ordre quelconque */
            List<Integer> ordre = new ArrayList<>();
            for (int i = 0; i < lots.size(); i++) {
                ordre.add(i);
            }
            java.util.Collections.shuffle(ordre, r);
            Set<Integer> annules = new HashSet<>();
            for (int i : ordre) {
                Map<String, String> avant = new HashMap<>(statut);
                /* dernier lot non annule de chaque produit */
                Map<String, String> dernier = new HashMap<>();
                for (int j = 0; j < lots.size(); j++) {
                    if (!annules.contains(j)) {
                        for (String id : lots.get(j)) {
                            dernier.put(id, "L" + j);
                        }
                    }
                }
                List<String> re = DesactivationInvendus.aReactiver("L" + i, lots.get(i), statut, dernier);
                annules.add(i);
                for (String id : re) {
                    assertTrue(lots.get(i).contains(id));
                    assertEquals("disable", statut.get(id));
                    assertEquals("L" + i, dernier.get(id), "jamais la decision d'un lot plus recent");
                    statut.put(id, "enable");
                }
                for (String id : statut.keySet()) {
                    if (!lots.get(i).contains(id)) {
                        assertEquals(avant.get(id), statut.get(id), "un autre produit ne bouge pas");
                    }
                }
            }
            /* retour a la base de depart, sauf les produits supprimes entre-temps */
            for (String id : statut.keySet()) {
                if (!"delete".equals(statut.get(id)) || "delete".equals(depart.get(id))) {
                    assertEquals(depart.get(id), statut.get(id), "etat d'avant, produit " + id + ", base " + base);
                }
            }
        }
    }

    /*
     * contre-verification Codex du 18/12 : stocks +5 et -5 sur deux emplacements, total 0 : produit desactive alors que
     * 5 boites sont en rayon
     */
    @Test
    @DisplayName("Stock par emplacement : des stocks qui se compensent ne font pas un stock nul")
    void stocksQuiSeCompensent() {
        DesactivationInvendus.Partage p = DesactivationInvendus
                .partager(java.util.Arrays.asList(DesactivationInvendus.Candidat.parEmplacements("P", "enable", 5, -5),
                        DesactivationInvendus.Candidat.parEmplacements("Q", "enable", 0, 0),
                        DesactivationInvendus.Candidat.parEmplacements("R", "enable", -2),
                        DesactivationInvendus.Candidat.parEmplacements("S", "enable"),
                        DesactivationInvendus.Candidat.parEmplacements("T", "enable", 0, 3, -3, 0)));
        assertEquals(java.util.Arrays.asList("P", "R", "T"), p.avecStock, "avec stock sur au moins un emplacement");
        assertEquals(java.util.Arrays.asList("Q", "S"), p.aDesactiver, "nul partout (ou sans emplacement)");
    }

    /*
     * contre-verification Codex du 18/12 : X dans le lot 1, reactive a la main, desactive de nouveau par le lot 2 ;
     * annuler le lot 1 ne doit pas defaire la decision du lot 2
     */
    @Test
    @DisplayName("Annuler un lot ne defait pas un lot plus recent")
    void lotPlusRecent() {
        Map<String, String> statuts = new HashMap<>();
        statuts.put("X", "disable");
        statuts.put("Y", "disable");
        Map<String, String> dernier = new HashMap<>();
        dernier.put("X", "L2");
        dernier.put("Y", "L1");
        assertEquals(java.util.Arrays.asList("Y"),
                DesactivationInvendus.aReactiver("L1", java.util.Arrays.asList("X", "Y"), statuts, dernier));
        assertEquals(java.util.Arrays.asList("X"),
                DesactivationInvendus.aReactiver("L2", java.util.Arrays.asList("X"), statuts, dernier));
    }

    @Test
    @DisplayName("Texte du bouton arme")
    void question() {
        assertEquals("Désactiver 1 produit ?", DesactivationInvendus.question(1, 0));
        assertEquals("Désactiver 37 produits ? (12 avec stock gardés)", DesactivationInvendus.question(37, 12));
        assertEquals("Désactiver 2 produits ? (1 avec stock gardé)", DesactivationInvendus.question(2, 1));
        assertFalse(DesactivationInvendus.partager(new ArrayList<>()).aDesactiver.size() > 0);
    }
}
