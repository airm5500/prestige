package rest.service.kit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.kit.KitRegles.Composant;

/**
 * Vente par kit : regles verifiees sur des milliers de kits tires au hasard (graine fixe, un echec se rejoue a
 * l'identique). Disponibilite = min(stock / quantite), lignes = quantite x nombre, kit complet ou ecart signale,
 * montant = somme des lignes, composants refuses (doublon, quantite hors bornes, moins de deux boites), codes.
 */
class KitReglesCoherenceTest {

    private static final long GRAINE = 20261205L;
    private static final int CAS = 5000;

    private static List<Composant> kitAuHasard(Random r) {
        int n = 1 + r.nextInt(6);
        List<Composant> l = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            // quantites differentes d'un composant a l'autre, souvent superieures a 1
            l.add(new Composant("P" + i + "-" + r.nextInt(1000), 1 + r.nextInt(r.nextBoolean() ? 3 : 12)));
        }
        if (n == 1 && l.get(0).quantite == 1) {
            l.set(0, new Composant(l.get(0).produitId, 2));
        }
        return l;
    }

    @Test
    void disponibiliteEstLePlusGrandNombreDeKitsQueLeStockPermet() {
        Random r = new Random(GRAINE);
        for (int k = 0; k < CAS; k++) {
            List<Composant> kit = kitAuHasard(r);
            List<Integer> stocks = new ArrayList<>();
            List<Integer> quantites = new ArrayList<>();
            for (Composant c : kit) {
                // stock nul, negatif (ecart d'inventaire), juste suffisant ou large
                int choix = r.nextInt(5);
                stocks.add(choix == 0 ? 0
                        : choix == 1 ? -r.nextInt(5) : choix == 2 ? c.quantite * r.nextInt(4) : r.nextInt(400));
                quantites.add(c.quantite);
            }
            int d = KitRegles.disponibilite(stocks, quantites);
            String cas = "cas " + k + " stocks " + stocks + " quantites " + quantites;
            assertTrue(d >= 0, cas);
            boolean unBloque = false;
            for (int i = 0; i < stocks.size(); i++) {
                int s = Math.max(0, stocks.get(i));
                assertTrue(s >= d * quantites.get(i), "stock insuffisant pour " + d + " kits : " + cas);
                unBloque |= s < (d + 1) * quantites.get(i);
            }
            assertTrue(unBloque, "un kit de plus serait possible : " + cas);
        }
    }

    @Test
    void lignesAttenduesEtKitCompletOuEcartSignale() {
        Random r = new Random(GRAINE + 1);
        for (int k = 0; k < CAS; k++) {
            List<Composant> kit = kitAuHasard(r);
            assertNull(KitRegles.refusComposants(kit), "kit valable refuse : " + kit);
            int nombre = 1 + r.nextInt(r.nextBoolean() ? 3 : 50);
            Map<String, Integer> lignes = new HashMap<>(KitRegles.lignesAttendues(kit, nombre));
            for (Composant c : kit) {
                assertEquals(c.quantite * nombre, lignes.get(c.produitId).intValue(), "quantite x nombre : " + kit);
            }
            assertEquals(kit.size(), lignes.size());
            assertTrue(KitRegles.ecarts(kit, nombre, lignes).isEmpty(), "kit complet signale en ecart : " + kit);
            // kit casse : une quantite changee seule, une ligne retiree, ou un produit etranger
            Composant cible = kit.get(r.nextInt(kit.size()));
            switch (r.nextInt(4)) {
            case 0:
                lignes.put(cible.produitId, lignes.get(cible.produitId) + 1 + r.nextInt(3));
                break;
            case 1:
                lignes.put(cible.produitId, lignes.get(cible.produitId) - 1);
                break;
            case 2:
                lignes.remove(cible.produitId);
                break;
            default:
                lignes.put("ETRANGER" + k, 1 + r.nextInt(3));
            }
            assertFalse(KitRegles.ecarts(kit, nombre, lignes).isEmpty(),
                    "kit casse non signale : " + kit + " " + lignes);
            // le meme kit pour un autre nombre de kits n'est pas complet
            Map<String, Integer> autre = KitRegles.lignesAttendues(kit, nombre + 1);
            assertFalse(KitRegles.ecarts(kit, nombre, autre).isEmpty());
        }
    }

    @Test
    void montantEstLaSommeDesLignesSansDepassementSilencieux() {
        Random r = new Random(GRAINE + 2);
        for (int k = 0; k < CAS; k++) {
            List<Integer> m = new ArrayList<>();
            long attendu = 0;
            for (int i = 0, n = 1 + r.nextInt(8); i < n; i++) {
                int v = r.nextInt(5) == 0 ? 0 : 5 * (1 + r.nextInt(20000));
                m.add(v);
                attendu += v;
            }
            assertEquals(attendu, KitRegles.montant(m));
            assertTrue(KitRegles.montant(m) >= 0);
        }
        assertThrows(ArithmeticException.class, () -> KitRegles.montant(List.of(Integer.MAX_VALUE, 1)));
        assertThrows(ArithmeticException.class,
                () -> KitRegles.lignesAttendues(List.of(new Composant("A", 999)), Integer.MAX_VALUE));
    }

    @Test
    void composantsRefusesQuandLeKitEstMalForme() {
        Random r = new Random(GRAINE + 3);
        for (int k = 0; k < CAS; k++) {
            List<Composant> kit = new ArrayList<>(kitAuHasard(r));
            switch (r.nextInt(4)) {
            case 0: // doublon
                kit.add(new Composant(kit.get(r.nextInt(kit.size())).produitId, 1 + r.nextInt(3)));
                break;
            case 1: // quantite nulle ou negative
                kit.set(r.nextInt(kit.size()), new Composant("Z" + k, -r.nextInt(3)));
                break;
            case 2: // quantite au-dela du plafond
                kit.set(r.nextInt(kit.size()), new Composant("Z" + k, KitRegles.QUANTITE_MAX + 1 + r.nextInt(50)));
                break;
            default: // produit absent
                kit.set(r.nextInt(kit.size()), new Composant(r.nextBoolean() ? null : " ", 1));
            }
            assertNotNull(KitRegles.refusComposants(kit), "kit mal forme accepte : " + kit);
        }
        assertNotNull(KitRegles.refusComposants(Collections.emptyList()));
        assertNotNull(KitRegles.refusComposants(List.of(new Composant("A", 1))), "une seule boite n'est pas un kit");
        assertNull(KitRegles.refusComposants(List.of(new Composant("A", 2))), "deux boites du meme produit : un kit");
        assertNull(KitRegles.refusComposants(List.of(new Composant("A", 1), new Composant("B", 1))));
    }

    @Test
    void memesComposantsQuelQueSoitLOrdre() {
        Random r = new Random(GRAINE + 4);
        for (int k = 0; k < CAS; k++) {
            List<Composant> kit = kitAuHasard(r);
            List<Composant> melange = new ArrayList<>(kit);
            Collections.shuffle(melange, r);
            assertTrue(KitRegles.memesComposants(kit, melange));
            List<Composant> change = new ArrayList<>(melange);
            Composant c = change.get(0);
            change.set(0, new Composant(c.produitId, c.quantite + 1));
            assertFalse(KitRegles.memesComposants(kit, change), "quantite changee non vue : " + kit);
        }
    }

    @Test
    void codesNombresEtTypesDeVente() {
        Random r = new Random(GRAINE + 5);
        String alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._ /é%'";
        for (int k = 0; k < CAS; k++) {
            StringBuilder b = new StringBuilder();
            for (int i = 0, n = r.nextInt(45); i < n; i++) {
                b.append(alphabet.charAt(r.nextInt(alphabet.length())));
            }
            String brut = (r.nextBoolean() ? "  " : "") + b + (r.nextBoolean() ? " " : "");
            String c = KitRegles.normaliserCode(brut);
            assertEquals(c, KitRegles.normaliserCode(c), "normalisation idempotente");
            boolean valable = KitRegles.refusCode(brut) == null;
            assertEquals(c.matches("[A-Z0-9][A-Z0-9._-]{2,39}"), valable, "code " + brut);
        }
        assertNull(KitRegles.refusCode(" kit-rhume.01 "));
        assertNotNull(KitRegles.refusCode("KIT RHUME"));
        assertNotNull(KitRegles.refusCode("KI"));
        assertNotNull(KitRegles.refusNombre(0));
        assertNotNull(KitRegles.refusNombre(KitRegles.NOMBRE_MAX + 1));
        assertNull(KitRegles.refusNombre(1));
        assertTrue(KitRegles.typeVenteAutorise("1"));
        assertTrue(KitRegles.typeVenteAutorise("3"));
        assertFalse(KitRegles.typeVenteAutorise("2"), "jamais en assurance");
        assertFalse(KitRegles.typeVenteAutorise("5"), "jamais en depot");
        assertFalse(KitRegles.typeVenteAutorise(null));
        assertNotNull(KitRegles.refusLibelle(" "));
        assertNotNull(KitRegles.refusLibelle("x".repeat(KitRegles.LIBELLE_MAX + 1)));
        assertNull(KitRegles.refusLibelle("Kit rhume"));
    }

    /**
     * Une seule ligne par produit (cle un_vente_produit) : sur des milliers de ventes tirees au hasard (jusqu'a trois
     * kits partageant des produits, boites ajoutees hors kit, nombre de kits change, kit retire, quantite tapee), la
     * ligne vaut toujours boites hors kit + somme des parts des kits, jamais negative ; elle disparait exactement quand
     * elle tombe a 0 ; une quantite tapee sous la part des kits est refusee ; montant du kit = somme de ses parts x pu,
     * somme des montants des kits <= montant des lignes.
     */
    @Test
    void ligneUniqueParProduit() {
        Random r = new Random(GRAINE + 7);
        for (int cas = 0; cas < CAS; cas++) {
            String[] produits = { "A", "B", "C", "D" };
            Map<String, Integer> pu = new HashMap<>();
            for (String p : produits) {
                pu.put(p, 100 + r.nextInt(9000));
            }
            int nbKits = 1 + r.nextInt(3);
            List<Map<String, Integer>> composants = new ArrayList<>();
            for (int k = 0; k < nbKits; k++) {
                Map<String, Integer> c = new HashMap<>();
                for (String p : produits) {
                    if (r.nextInt(3) > 0) {
                        c.put(p, 1 + r.nextInt(r.nextBoolean() ? 2 : 6));
                    }
                }
                if (c.isEmpty()) {
                    c.put("A", 2);
                }
                composants.add(c);
            }
            int[] nombre = new int[nbKits];
            Map<String, Integer> ligne = new HashMap<>();
            Map<String, Integer> horsKit = new HashMap<>();
            List<Map<String, Integer>> parts = new ArrayList<>();
            for (int k = 0; k < nbKits; k++) {
                parts.add(new HashMap<>());
            }
            for (int op = 0; op < 25; op++) {
                int choix = r.nextInt(4);
                if (choix == 0) { // boites hors kit (ajout ou quantite tapee)
                    String p = produits[r.nextInt(produits.length)];
                    int part = 0;
                    for (Map<String, Integer> pk : parts) {
                        part += pk.getOrDefault(p, 0);
                    }
                    int tapee = r.nextInt(12);
                    boolean acceptee = KitRegles.quantiteLigneAcceptee(tapee, part);
                    assertEquals(tapee >= part && tapee > 0, acceptee, "quantite tapee " + tapee + " / part " + part);
                    if (acceptee && part > 0) {
                        ligne.put(p, tapee);
                        horsKit.put(p, tapee - part);
                    } else if (part == 0 && tapee > 0) {
                        ligne.put(p, tapee);
                        horsKit.put(p, tapee);
                    }
                } else { // nombre de kits change (0 : kit retire)
                    int k = r.nextInt(nbKits);
                    int n = choix == 1 ? 0 : 1 + r.nextInt(5);
                    for (Map.Entry<String, Integer> c : composants.get(k).entrySet()) {
                        int ancien = parts.get(k).getOrDefault(c.getKey(), 0);
                        int nouveau = KitRegles
                                .lignesAttendues(Collections.singletonList(new Composant(c.getKey(), c.getValue())), n)
                                .get(c.getKey());
                        int q = KitRegles.quantiteLigne(ligne.getOrDefault(c.getKey(), 0), ancien, nouveau);
                        if (q == 0) {
                            ligne.remove(c.getKey());
                        } else {
                            ligne.put(c.getKey(), q);
                        }
                        if (nouveau == 0) {
                            parts.get(k).remove(c.getKey());
                        } else {
                            parts.get(k).put(c.getKey(), nouveau);
                        }
                    }
                    nombre[k] = n;
                }
                int montantLignes = 0;
                int montantKits = 0;
                for (String p : produits) {
                    int somme = horsKit.getOrDefault(p, 0);
                    for (Map<String, Integer> pk : parts) {
                        somme += pk.getOrDefault(p, 0);
                    }
                    assertEquals(somme, (int) ligne.getOrDefault(p, 0), "cas " + cas + " op " + op + " produit " + p);
                    assertTrue(somme >= 0);
                    assertEquals(somme > 0, ligne.containsKey(p));
                    montantLignes += somme * pu.get(p);
                }
                for (int k = 0; k < nbKits; k++) {
                    List<Integer> m = new ArrayList<>();
                    for (Map.Entry<String, Integer> e : parts.get(k).entrySet()) {
                        m.add(e.getValue() * pu.get(e.getKey()));
                    }
                    int montant = KitRegles.montant(m);
                    int attendu = 0;
                    for (Map.Entry<String, Integer> c : composants.get(k).entrySet()) {
                        attendu += c.getValue() * nombre[k] * pu.get(c.getKey());
                    }
                    assertEquals(attendu, montant, "montant du kit " + k);
                    montantKits += montant;
                }
                assertTrue(montantKits <= montantLignes);
            }
        }
        assertThrows(IllegalArgumentException.class, () -> KitRegles.quantiteLigne(3, 4, 1));
        assertThrows(IllegalArgumentException.class, () -> KitRegles.quantiteLigne(3, 1, -1));
    }
}
