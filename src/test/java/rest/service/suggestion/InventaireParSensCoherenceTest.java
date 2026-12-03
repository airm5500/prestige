package rest.service.suggestion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Plan du 03/12, point 1 : « Créer inventaire » depuis les suggestions réserve. Le type d'inventaire suit le sens
 * (réserve → rayon : inventaire rayon ; rayon → réserve : inventaire réserve), les lignes supprimées sont écartées, et
 * des suggestions de sens différents donnent deux inventaires. Règles vérifiées sur 20 000 tirages (graine fixe).
 */
class InventaireParSensCoherenceTest {

    private static final String[] ETATS = { "PROPOSEE", "MODIFIEE", "SUPPRIMEE", "TRAITEE", "ECHEC", "ANNULEE" };

    @Test
    void typeSelonLeSens() {
        assertEquals("rayon", InventaireParSens.typeInventaire("RAYON"));
        assertEquals("reserve", InventaireParSens.typeInventaire("RESERVE"));
        assertEquals("reserve", InventaireParSens.typeInventaire(null), "sens inconnu : comportement historique");
    }

    @Test
    void exempleDeuxSens() {
        List<InventaireParSens.Ligne> lignes = new ArrayList<>();
        lignes.add(new InventaireParSens.Ligne("RAYON", "P1", "TRAITEE"));
        lignes.add(new InventaireParSens.Ligne("RAYON", "P2", "SUPPRIMEE"));
        lignes.add(new InventaireParSens.Ligne("RESERVE", "P3", "PROPOSEE"));
        lignes.add(new InventaireParSens.Ligne("RESERVE", "P1", "MODIFIEE"));
        Map<String, Set<String>> g = InventaireParSens.repartir(lignes, null);
        assertEquals(2, g.size());
        assertEquals(new ArrayList<>(List.of("RAYON", "RESERVE")), new ArrayList<>(g.keySet()), "rayon d'abord");
        assertEquals(Set.of("P1"), g.get("RAYON"));
        assertEquals(Set.of("P3", "P1"), g.get("RESERVE"));
        String annonce = InventaireParSens.annonce(g);
        assertTrue(annonce.startsWith("2 inventaires seront créés"), annonce);
        assertTrue(annonce.contains("inventaire rayon (1 produit)"), annonce);
        assertTrue(annonce.contains("inventaire réserve (2 produits)"), annonce);
        // un seul sens : aucun message de double creation
        g.remove("RESERVE");
        assertEquals("1 inventaire sera créé : inventaire rayon (1 produit).", InventaireParSens.annonce(g));
    }

    @Test
    void vingtMilleTirages() {
        Random r = new Random(20261203L);
        for (int t = 0; t < 20000; t++) {
            List<InventaireParSens.Ligne> lignes = new ArrayList<>();
            int n = r.nextInt(12); // zero ligne compris
            for (int i = 0; i < n; i++) {
                String sens = r.nextBoolean() ? "RAYON" : "RESERVE";
                lignes.add(new InventaireParSens.Ligne(sens, "P" + r.nextInt(8), ETATS[r.nextInt(ETATS.length)]));
            }
            Set<String> retenus = null;
            if (r.nextInt(3) == 0) {
                retenus = new HashSet<>();
                for (int i = 0; i < 8; i++) {
                    if (r.nextBoolean()) {
                        retenus.add("P" + i);
                    }
                }
            }
            String cas = "tirage " + t + " lignes=" + lignes + " retenus=" + retenus;
            Map<String, Set<String>> g = InventaireParSens.repartir(lignes, retenus);

            // jamais plus de deux inventaires, jamais un inventaire vide
            assertTrue(g.size() <= 2, cas);
            for (Map.Entry<String, Set<String>> e : g.entrySet()) {
                assertFalse(e.getValue().isEmpty(), cas);
                assertTrue("RAYON".equals(e.getKey()) || "RESERVE".equals(e.getKey()), cas);
            }
            // chaque produit attendu (ligne non supprimee, retenue) est dans l'inventaire de son sens, et seulement eux
            for (String sens : new String[] { "RAYON", "RESERVE" }) {
                Set<String> attendus = new LinkedHashSet<>();
                for (InventaireParSens.Ligne l : lignes) {
                    if (l.sens.equals(sens) && !"SUPPRIMEE".equals(l.etat)
                            && (retenus == null || retenus.contains(l.produit))) {
                        attendus.add(l.produit);
                    }
                }
                assertEquals(attendus, g.getOrDefault(sens, new LinkedHashSet<>()), cas + " sens=" + sens);
            }
            // l'annonce dit le bon nombre d'inventaires
            String a = InventaireParSens.annonce(g);
            if (g.size() == 2) {
                assertTrue(a.startsWith("2 inventaires seront créés"), cas + " " + a);
            } else if (g.size() == 1) {
                assertTrue(a.startsWith("1 inventaire sera créé"), cas + " " + a);
            } else {
                assertEquals("Aucun produit à inventorier.", a, cas);
            }
        }
    }
}
