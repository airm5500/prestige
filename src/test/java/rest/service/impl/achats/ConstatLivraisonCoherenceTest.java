package rest.service.impl.achats;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Suite du plan du 27/12, point 6 : controle d'un constat de livraison. */
class ConstatLivraisonCoherenceTest {

    private static final LocalDate JOUR = LocalDate.of(2026, 12, 27);

    private static JSONObject ligne(Object quantite, String motif) {
        return new JSONObject().put("produitId", "p").put("quantite", quantite).put("motif", motif);
    }

    private static JSONObject constat(JSONObject... lignes) {
        return new JSONObject().put("grossisteId", "g").put("transmisLe", "2026-12-27").put("lignes",
                new JSONArray(java.util.List.of(lignes)));
    }

    @Test
    void constatValable() {
        assertNull(ConstatLivraisonService.controler(constat(ligne(2, "ABIME"), ligne("3", "AUTRE")), JOUR));
        assertNull(ConstatLivraisonService.controler(constat(ligne(1, "PRIX")).put("bl", "").put("livreur", ""), JOUR),
                "BL et livreur facultatifs");
    }

    @Test
    void refus() {
        assertNotNull(ConstatLivraisonService.controler(new JSONObject(), JOUR));
        assertNotNull(ConstatLivraisonService.controler(constat(), JOUR));
        assertNotNull(ConstatLivraisonService.controler(constat(ligne(1, "ABIME")).put("grossisteId", " "), JOUR));
        assertNotNull(
                ConstatLivraisonService.controler(constat(ligne(1, "ABIME")).put("transmisLe", "2026-12-28"), JOUR));
        assertNotNull(
                ConstatLivraisonService.controler(constat(ligne(1, "ABIME")).put("transmisLe", "27/12/2026"), JOUR));
        assertNotNull(ConstatLivraisonService.controler(constat(ligne(1, "INCONNU")), JOUR));
        assertNotNull(
                ConstatLivraisonService.controler(constat(ligne(1, "ABIME")).put("livreur", "x".repeat(81)), JOUR));
        for (Object q : new Object[] { 0, -1, 1.5, "abc", "", JSONObject.NULL, 10_000_000 }) {
            assertNotNull(ConstatLivraisonService.controler(constat(ligne(q, "ABIME")), JOUR), String.valueOf(q));
        }
    }

    /** 4 000 constats : accepte si et seulement si toutes les lignes ont une quantite permise et un motif connu. */
    @Test
    void coherenceAuHasard() {
        Random h = new Random(62712L);
        String[] motifs = ConstatLivraisonService.MOTIFS.keySet().toArray(new String[0]);
        for (int i = 0; i < 4000; i++) {
            int n = 1 + h.nextInt(6);
            boolean bon = true;
            int fausse = -1;
            JSONObject[] l = new JSONObject[n];
            for (int k = 0; k < n; k++) {
                int q = h.nextInt(12) - 1;
                boolean m = h.nextInt(10) > 0;
                l[k] = ligne(q, m ? motifs[h.nextInt(motifs.length)] : "?");
                if (bon && (q < 1 || !m)) {
                    bon = false;
                    fausse = k + 1;
                }
            }
            String r = ConstatLivraisonService.controler(constat(l), JOUR);
            assertEquals(bon, r == null);
            assertTrue(bon || r.startsWith("Ligne " + fausse + " "), r);
        }
    }

    @Test
    void numeroLisible() {
        assertEquals("CL-00012", ConstatLivraisonService.numero(12));
        assertEquals("CL-123456", ConstatLivraisonService.numero(123456L));
    }
}
