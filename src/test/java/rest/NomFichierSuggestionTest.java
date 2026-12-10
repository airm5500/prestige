package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 10/12 : le fichier d'export d'une suggestion porte le nom du grossiste de la suggestion
 * ({@code Suggestion_<grossiste>_AAAA-MM-JJ_HH-mm-ss.csv}) au lieu de {@code Suggestion_PRESTIGE_du_...}.
 */
class NomFichierSuggestionTest {

    private static final LocalDateTime T = LocalDateTime.of(2026, 12, 9, 23, 31, 56);

    @Test
    void nomDuGrossisteDansLeFichier() {
        assertEquals("Suggestion_DPCI_2026-12-09_23-31-56.csv", SuggestionRessource.nomFichier("DPCI", T));
        assertEquals("Suggestion_Ubipharm_2026-12-09_23-31-56.csv", SuggestionRessource.nomFichier("Ubipharm", T));
    }

    @Test
    void nomNettoyePourUnFichier() {
        assertEquals("Suggestion_COPHARMED_CI_2026-12-09_23-31-56.csv",
                SuggestionRessource.nomFichier("  COPHARMED / CI ", T));
        assertEquals("Suggestion_Laborex_Ete_2026-12-09_23-31-56.csv",
                SuggestionRessource.nomFichier("Laborex \"Été\";", T));
        assertEquals("Suggestion_TEDIS_PHARMA_2026-12-09_23-31-56.csv",
                SuggestionRessource.nomFichier("TEDIS\tPHARMA\r\n", T));
    }

    @Test
    void sansGrossisteOnGardeUnNomValide() {
        assertEquals("Suggestion_grossiste_2026-12-09_23-31-56.csv", SuggestionRessource.nomFichier(null, T));
        assertEquals("Suggestion_grossiste_2026-12-09_23-31-56.csv", SuggestionRessource.nomFichier("  ", T));
        assertEquals("Suggestion_grossiste_2026-12-09_23-31-56.csv", SuggestionRessource.nomFichier("///", T));
    }

    /** Coherence : quel que soit le libelle, le nom ne contient que des caracteres surs et garde sa forme. */
    @Test
    void toujoursUnNomSur() {
        Random r = new Random(20261210L);
        String alphabet = "abcXYZ019 éèçàÉ/\\:*?\"<>|;,.'\t\r\n-_()&%";
        for (int i = 0; i < 5000; i++) {
            StringBuilder sb = new StringBuilder();
            int n = r.nextInt(40);
            for (int j = 0; j < n; j++) {
                sb.append(alphabet.charAt(r.nextInt(alphabet.length())));
            }
            String nom = SuggestionRessource.nomFichier(sb.toString(), T);
            assertTrue(nom.matches("Suggestion_[A-Za-z0-9_-]+_2026-12-09_23-31-56\\.csv"), nom);
            assertTrue(!nom.contains("__"), nom);
            assertTrue(nom.length() <= 120, nom);
        }
    }
}
