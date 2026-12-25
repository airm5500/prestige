package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Contre-verification du 21/12 : la fenetre de traitement envoie les lignes qu'elle affiche ({"lignes_vues": [...]}).
 * Sans corps, ou sans la cle (ancien client, mobile), aucun controle : {@code null}. Avec la cle, l'ensemble exact des
 * identifiants, vides ignores ; une liste vide reste un controle (rien n'a ete vu).
 */
class SuggestionReserveLignesVuesTest {

    @Test
    void sansCorpsOuSansCle_pasDeControle() {
        assertNull(SuggestionReserveRessource.lignesVues(null));
        assertNull(SuggestionReserveRessource.lignesVues(""));
        assertNull(SuggestionReserveRessource.lignesVues("   "));
        assertNull(SuggestionReserveRessource.lignesVues("{}"));
        assertNull(SuggestionReserveRessource.lignesVues("{\"autre\": [1]}"));
        assertNull(SuggestionReserveRessource.lignesVues("pas du json"));
    }

    @Test
    void listeVide_resteUnControle() {
        Set<String> s = SuggestionReserveRessource.lignesVues("{\"lignes_vues\": []}");
        assertTrue(s != null && s.isEmpty());
    }

    @Test
    void ensembleExact_surDesTiragesAuHasard() {
        Random r = new Random(2112);
        for (int i = 0; i < 3000; i++) {
            int n = r.nextInt(40);
            Set<String> attendu = new HashSet<>();
            JSONArray a = new JSONArray();
            for (int k = 0; k < n; k++) {
                int t = r.nextInt(10);
                if (t == 0) {
                    a.put("");
                } else {
                    String id = "ZZE2E-" + r.nextInt(25);
                    a.put(id);
                    attendu.add(id);
                }
            }
            Set<String> lu = SuggestionReserveRessource.lignesVues(new JSONObject().put("lignes_vues", a).toString());
            assertEquals(attendu, lu, "tirage " + i);
        }
    }
}
