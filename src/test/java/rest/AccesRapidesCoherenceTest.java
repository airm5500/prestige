package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.HashSet;
import java.util.Set;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Suite du plan du 27/12, point 8 : chaque acces suit son droit, dans les 32 combinaisons possibles. */
class AccesRapidesCoherenceTest {

    @Test
    void unAccesParDroit() {
        String[] d = { "P_SM_MVT_CAISSE", "P_SM_VENTE", "P_SM_CAISSE", "P_SM_CAISSE_OUVERTURE_CLOTURE",
                "P_SM_CLOTURER_CAISSE" };
        for (int c = 0; c < 32; c++) {
            Set<String> droits = new HashSet<>();
            for (int i = 0; i < d.length; i++) {
                if ((c >> i & 1) == 1) {
                    droits.add(d[i]);
                }
            }
            JSONObject r = AccesRapidesRessource.acces(droits::contains);
            StringBuilder s = new StringBuilder();
            r.getJSONArray("actions").forEach(a -> s.append(((JSONObject) a).getString("id")).append(':')
                    .append(((JSONObject) a).getString("ecran")).append(' '));
            String attendu = (droits.contains(d[0]) ? "mouvement: " : "")
                    + (droits.contains(d[1]) ? "ventes:ventemanager " : "") + (droits.contains(d[2])
                            ? "cloture:caissemanger " : droits.contains(d[3]) ? "cloture:caisseouverturecloture " : "");
            assertEquals(attendu, s.toString(), droits.toString());
            assertEquals(droits.contains(d[4]), r.getBoolean("vente"));
        }
    }
}
