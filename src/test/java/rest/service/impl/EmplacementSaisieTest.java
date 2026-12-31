package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Plan du 31/12, point 1 : fiche d'un depot, champs obligatoires et longueurs. */
class EmplacementSaisieTest {

    private static final String[] CHAMPS = { "libelle", "designation", "typeDepotId", "localite", "nom", "prenom",
            "telephone" };
    private static final int[] MAX = { 50, 255, 40, 255, 50, 50, 20 };

    private static JSONObject fiche() {
        JSONObject o = new JSONObject();
        for (String c : CHAMPS) {
            o.put(c, "2");
        }
        return o;
    }

    @Test
    void ficheCompleteAcceptee() {
        assertNull(EmplacementSaisie.lire(fiche()).refus());
        assertTrue(EmplacementSaisie.lire(fiche().put("memeLieu", true)).memeLieu);
        assertEquals("DEPOT A", EmplacementSaisie.lire(fiche().put("libelle", "  DEPOT   A ")).libelle);
    }

    @Test
    void chaqueChampEstObligatoireEtBorne() {
        for (int i = 0; i < CHAMPS.length; i++) {
            for (Object vide : new Object[] { "", "   ", JSONObject.NULL }) {
                String r = EmplacementSaisie.lire(fiche().put(CHAMPS[i], vide)).refus();
                assertNotNull(r, CHAMPS[i]);
                assertTrue(r.startsWith("Renseignez "), r);
            }
            assertNull(EmplacementSaisie.lire(fiche().put(CHAMPS[i], StringUtils.repeat('9', MAX[i]))).refus());
            assertNotNull(EmplacementSaisie.lire(fiche().put(CHAMPS[i], StringUtils.repeat('9', MAX[i] + 1))).refus());
        }
        assertNotNull(EmplacementSaisie.lire(fiche().put("typeDepotId", "0")).refus());
    }
}
