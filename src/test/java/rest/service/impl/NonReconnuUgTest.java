package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import fileupload.DecoupageBl;
import fileupload.FusionUgReconciliation;
import java.util.Arrays;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Retours du 07/12, point 3 : import de BL en masse, produit inconnu au modele DPCI. La ligne d'unites gratuites (prix
 * a 0) ne porte aucune boite payee (avant : « Qte liv. » = UG, et la reconciliation ajoutait ces UG a la commande comme
 * payees ET comme UG) ; elle rejoint la ligne payee du meme code.
 */
class NonReconnuUgTest {

    private static JSONObject dpci(String code, String pa, String pv, String qte) {
        List<String> c = Arrays.asList("3", "DICLO SUPPO 100MG BT10", code, pa, pv, "0.0", qte, "0", "R1", "");
        return ImportBlMasseService.nonReconnu("DPCI", DecoupageBl.ligne("DPCI", 2, c));
    }

    @Test
    @DisplayName("Ligne d'UG DPCI : 0 boîte payée, la quantité en UG")
    void ligneUg() {
        JSONObject o = dpci("8530140", "0.0", "0.0", "1");
        assertEquals(0, o.getInt("cmdeL"));
        assertEquals(1, o.getInt("ug"));
    }

    @Test
    @DisplayName("Ligne payée DPCI : les boîtes payées, 0 UG")
    void lignePayee() {
        JSONObject o = dpci("8530140", "1506.0", "2305.0", "10");
        assertEquals(10, o.getInt("cmdeL"));
        assertEquals(0, o.getInt("ug"));
    }

    @Test
    @DisplayName("Prix décimaux 0,5 : ligne payée (tronquée à 0 pour l'affichage), sa ligne d'UG la rejoint")
    void prixDecimaux() {
        /*
         * contre-verification Codex du 07/12 : PA et PV a 0.5, tronques a 0 dans la liste ; la fusion reclassait la
         * ligne payee en ligne d'UG (4 payees devenaient 4 UG, puis 6 UG avec la vraie ligne d'UG)
         */
        JSONObject payee = dpci("8530141", "0.5", "0.5", "4");
        assertEquals(4, payee.getInt("cmdeL"));
        assertEquals(0, payee.getInt("ug"));
        assertEquals(false, payee.getBoolean("ligneUg"));
        assertEquals(true, dpci("8530141", "0.0", "0.0", "2").getBoolean("ligneUg"));
        JSONArray s = FusionUgReconciliation.dpci(new JSONArray().put(payee).put(dpci("8530141", "0.0", "0.0", "2"))
                .put(dpci("8530142", "0.5", "0.9", "3")));
        assertEquals(2, s.length(), s.toString());
        assertEquals(4, s.getJSONObject(0).getInt("cmdeL"), s.toString());
        assertEquals(2, s.getJSONObject(0).getInt("ug"), s.toString());
        assertEquals(3, s.getJSONObject(1).getInt("cmdeL"), s.toString());
        assertEquals(0, s.getJSONObject(1).getInt("ug"), s.toString());
    }

    @Test
    @DisplayName("Cas de l'officine : une seule ligne à créer, 10 payées et 1 UG")
    void fusion() {
        JSONArray s = FusionUgReconciliation.dpci(
                new JSONArray().put(dpci("8530140", "0.0", "0.0", "1")).put(dpci("8530140", "1506.0", "2305.0", "10")));
        assertEquals(1, s.length(), s.toString());
        assertEquals(10, s.getJSONObject(0).getInt("cmdeL"));
        assertEquals(1, s.getJSONObject(0).getInt("ug"));
        assertEquals(1506, s.getJSONObject(0).getInt("prixAchat"));
    }
}
