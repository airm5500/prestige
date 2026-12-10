package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;

import org.junit.jupiter.api.Test;

/**
 * Support du 08/12 : « 0/-1 produits mis a jour » a l'import d'une commande sans ligne de produit. Le nombre de lignes
 * annonce n'est jamais negatif, et vaut les lignes lues moins l'en-tete quand il y en a.
 */
class DecompteLignesImportCoherenceTest {

    @Test
    void fichierVideOuEnteteSeulZeroLigne() {
        assertEquals(0, DecompteLignes.apresEntete(0));
        assertEquals(0, DecompteLignes.apresEntete(1));
    }

    @Test
    void jamaisNegatifEtEnteteRetire() {
        Random r = new Random(812);
        for (int k = 0; k < 5000; k++) {
            int lues = r.nextInt(3) == 0 ? r.nextInt(3) : r.nextInt(100000);
            int lignes = DecompteLignes.apresEntete(lues);
            assertTrue(lignes >= 0, "negatif pour " + lues);
            assertEquals(lues == 0 ? 0 : lues - 1, lignes, "lues " + lues);
            assertTrue(lignes <= lues, "plus de lignes que lues pour " + lues);
        }
    }
}
