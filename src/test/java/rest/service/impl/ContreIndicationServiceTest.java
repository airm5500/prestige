package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Contre-indications a la vente : saisie d'une regle (menu « Contre-indications »). */
public class ContreIndicationServiceTest {

    private static JSONObject regle() {
        return new JSONObject().put("terrainId", "TERRAIN_ULCERE").put("typeCible", "MOT")
                .put("cible", "IBUPROFENE, ADVIL").put("libelle", "AINS").put("gravite", 3)
                .put("message", "AINS contre-indiqués.");
    }

    @Test
    public void saisieValable() {
        assertNull(ContreIndicationService.valider(regle()));
        assertNull(ContreIndicationService.valider(regle().put("typeCible", "DCI").put("cible", "D1")));
    }

    @Test
    public void saisiesRefusees() {
        assertTrue(ContreIndicationService.valider(regle().put("terrainId", " ")).contains("terrain"));
        assertTrue(ContreIndicationService.valider(regle().put("cible", " , ; ")).contains("mot"));
        assertTrue(ContreIndicationService.valider(regle().put("cible", "--")).contains("mot"));
        assertTrue(ContreIndicationService.valider(regle().put("typeCible", "ARTICLE").put("cible", ""))
                .contains("article"));
        assertTrue(ContreIndicationService.valider(regle().put("libelle", "")).contains("cible"));
        assertTrue(ContreIndicationService.valider(regle().put("gravite", 0)).contains("gravité"));
        assertTrue(ContreIndicationService.valider(regle().put("gravite", 4)).contains("gravité"));
        assertTrue(ContreIndicationService.valider(regle().put("message", "  ")).contains("message"));
        assertTrue(ContreIndicationService.valider(regle().put("message", "x".repeat(501))).contains("500"));
        assertTrue(ContreIndicationService.valider(regle().put("libelle", "x".repeat(81))).contains("80"));
    }
}
