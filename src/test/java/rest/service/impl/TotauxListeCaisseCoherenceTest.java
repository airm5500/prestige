package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.SumCaisseDTO;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.v2.dto.VisualisationCaisseDTO;

/**
 * Reponse de « Liste de caisse » et « Visualisation de la caisse » : les totaux sont toujours presents, meme vides, et
 * repris sans perte ni changement.
 */
class TotauxListeCaisseCoherenceTest {

    @Test
    void sansMouvementLesTotauxSontPresentsEtVides() {
        JSONObject json = new JSONObject(ListCaisseServiceImpl.reponse(0, List.of(), List.of()).toString());
        assertEquals(0, json.getLong("total"));
        assertEquals(0, json.getJSONArray("data").length());
        assertTrue(json.has("metaData"), "sans metaData, l'ecran garde les totaux precedents");
        assertEquals(0, json.getJSONArray("metaData").length());
    }

    @Test
    void lesTotauxSontReprisSansPerte() {
        Random hasard = new Random(20261228L);
        for (int cas = 0; cas < 5000; cas++) {
            List<SumCaisseDTO> totaux = new ArrayList<>();
            long somme = 0;
            for (int i = hasard.nextInt(8); i > 0; i--) {
                SumCaisseDTO t = new SumCaisseDTO();
                t.setModeReglement("Mode " + i);
                t.setAmount(hasard.nextInt(2_000_001) - 500_000L);
                somme += t.getAmount();
                totaux.add(t);
            }
            List<VisualisationCaisseDTO> page = new ArrayList<>();
            for (int i = hasard.nextInt(21); i > 0; i--) {
                page.add(new VisualisationCaisseDTO());
            }
            long total = page.size() + hasard.nextInt(500);

            JSONObject json = new JSONObject(ListCaisseServiceImpl.reponse(total, page, totaux).toString());

            JSONArray lus = json.getJSONArray("metaData");
            assertEquals(totaux.size(), lus.length());
            long sommeLue = 0;
            for (int i = 0; i < lus.length(); i++) {
                assertEquals(totaux.get(i).getModeReglement(), lus.getJSONObject(i).getString("modeReglement"));
                assertEquals(totaux.get(i).getAmount(), lus.getJSONObject(i).getLong("amount"));
                sommeLue += lus.getJSONObject(i).getLong("amount");
            }
            assertEquals(somme, sommeLue);
            assertEquals(total, json.getLong("total"));
            assertEquals(page.size(), json.getJSONArray("data").length());
        }
    }
}
