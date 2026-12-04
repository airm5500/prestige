package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Plan du 03/12, point 6 : grossiste obligatoire a l'import initial. Modes du document, puis 5 000 tirages (graine
 * fixe) : le grossiste choisi l'emporte toujours pour un produit cree ; un produit existant mis a jour par la fusion
 * garde le sien ; sans choix, rien ne change.
 */
class ImportInitialGrossisteCoherenceTest {

    @Test
    @DisplayName("Champ obligatoire : basculement, installation, fusions ; masque : mise a jour UBIPHARM, DCI")
    void modes() {
        for (String m : new String[] { "BASCULEMENT", "INSTALLATION", "UPDATEDATAWITHSTOCK", "UPDATEDATAWITHOUTSTOCK",
                " basculement " }) {
            assertTrue(ImportInitialGrossiste.exige(m), m);
        }
        for (String m : new String[] { "UPDATEDATA", "IMPORTFAMILLEDCI", "", null, "AUTRE" }) {
            assertFalse(ImportInitialGrossiste.exige(m), String.valueOf(m));
        }
    }

    @Test
    @DisplayName("5 000 tirages : produit cree = grossiste choisi ; sans choix = colonne du fichier ou defaut")
    void tirages() {
        Random r = new Random(20261203L);
        for (int i = 0; i < 5000; i++) {
            String colonne = r.nextInt(5) == 0 ? "001" : "G" + r.nextInt(50);
            int k = r.nextInt(4);
            String choisi = k == 0 ? null : k == 1 ? "  " : "C" + r.nextInt(50);
            String attendu = k >= 2 ? choisi : colonne;
            assertEquals(attendu, ImportInitialGrossiste.grossisteDuProduitCree(choisi, colonne));
            /* produit existant mis a jour par la fusion : il garde son grossiste si un grossiste est choisi */
            String actuel = r.nextInt(6) == 0 ? null : "A" + r.nextInt(50);
            String maj = ImportInitialGrossiste.grossisteDuProduitMisAJour(choisi, actuel, colonne);
            assertEquals(k >= 2 && actuel != null ? actuel : colonne, maj);
            if (k >= 2 && actuel != null) {
                assertEquals(actuel, maj, "jamais le grossiste choisi ni la colonne pour un produit existant");
            }
        }
    }
}
