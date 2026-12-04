package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import fileupload.DecoupageBl;
import java.util.Arrays;
import java.util.List;
import org.json.JSONObject;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Plan du 03/12, point 4 : la ligne non reconnue de l'import de BL en masse garde la TVA du fichier ; une valeur
 * illisible donne une TVA vide (avant : 0, soit « TVA 0 » a la creation du produit).
 */
class NonReconnuTvaTest {

    private static List<String> dpci(String taux) {
        return Arrays.asList("3", "PRODUIT ESSAI", "1234567", "1150.0", "1370.0", taux, "4", "0", "R1", "");
    }

    private static List<String> ubipharm(String taux) {
        return Arrays.asList("E1", "F1", "2", "1234567", "PRODUIT ESSAI", "4", "0", "4", "1150.0", "1370.0", "CMD",
                taux);
    }

    private static JSONObject nonReconnu(String modele, List<String> c) {
        DecoupageBl.Ligne l = DecoupageBl.ligne(modele, 2, c);
        return ImportBlMasseService.nonReconnu(modele, l);
    }

    @Test
    @DisplayName("DPCI et Ubipharm : 18.0, 0.0 et 9.0 sont gardes")
    void tauxLus() {
        assertEquals(18.0, nonReconnu("DPCI", dpci("18.0")).getDouble("tva"));
        assertEquals(0.0, nonReconnu("DPCI", dpci("0.0")).getDouble("tva"));
        assertEquals(9.0, nonReconnu("LABOREX", ubipharm("9.0")).getDouble("tva"));
    }

    @Test
    @DisplayName("Valeur illisible : TVA vide, jamais 0")
    void tauxIllisible() {
        for (String s : new String[] { "", "abc", "TVA" }) {
            assertTrue(nonReconnu("DPCI", dpci(s)).isNull("tva"), "DPCI « " + s + " »");
            assertTrue(nonReconnu("LABOREX", ubipharm(s)).isNull("tva"), "UBIPHARM « " + s + " »");
        }
    }
}
