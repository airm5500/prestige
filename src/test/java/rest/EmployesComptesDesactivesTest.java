package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Plan du 21/12, point 6 : employes d'un utilisateur desactive retires, sauf avec « Afficher les inactifs ». */
public class EmployesComptesDesactivesTest {

    @Test
    public void totalEgalAuxLignesGardees() {
        Random h = new Random(6L);
        for (int essai = 0; essai < 3000; essai++) {
            JSONArray a = new JSONArray();
            int n = h.nextInt(30), gardes = 0;
            for (int i = 0; i < n; i++) {
                boolean d = h.nextInt(4) == 0;
                gardes += d ? 0 : 1;
                a.put(new JSONObject().put("id", "E" + i).put("compteDesactive", d));
            }
            boolean inactifs = h.nextBoolean();
            JSONObject r = RhRessource.sansComptesDesactives(new JSONObject().put("data", a).put("total", n), inactifs);
            assertEquals(inactifs ? n : gardes, r.getInt("total"));
            assertEquals(r.getInt("total"), r.getJSONArray("data").length());
            for (int i = 0; !inactifs && i < r.getJSONArray("data").length(); i++) {
                assertFalse(r.getJSONArray("data").getJSONObject(i).getBoolean("compteDesactive"));
            }
        }
        assertFalse(
                RhRessource.sansComptesDesactives(new JSONObject().put("success", false), false).getBoolean("success"));
    }
}
