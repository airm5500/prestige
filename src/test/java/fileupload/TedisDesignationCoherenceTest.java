package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.io.StringReader;
import java.util.Random;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVRecord;
import org.junit.jupiter.api.Test;

/**
 * Plan du 21/12, point 4 : BL Tedis a 8 colonnes (ancien) ou 10 colonnes (designation et indicateur). La designation
 * est lue quand elle existe, sans deplacer les huit premieres colonnes.
 */
public class TedisDesignationCoherenceTest {

    private static CSVRecord lire(String ligne) throws Exception {
        return CSVFormat.DEFAULT.withDelimiter(';').parse(new StringReader(ligne)).iterator().next();
    }

    @Test
    public void ancienEtNouveauModele() throws Exception {
        Random h = new Random(21122026L);
        for (int i = 0; i < 5000; i++) {
            String huit = (i + 1) + ";" + (1000000 + h.nextInt(8999999)) + ";" + h.nextInt(50000) + ";" + h.nextInt(200)
                    + ";0;" + h.nextInt(70000) + ";LOT" + h.nextInt(9999) + ";20280531";
            String nom = "PRODUIT " + h.nextInt(1000) + (h.nextBoolean() ? " 1000MG/125MG CPR B/16" : "");
            CSVRecord ancien = lire(huit), nouveau = lire(huit + ";" + nom + ";" + h.nextInt(2));
            assertNull(DesignationTedis.lire(ancien));
            assertEquals(nom, DesignationTedis.lire(nouveau));
            for (int c = 0; c < 8; c++) {
                assertEquals(ancien.get(c), nouveau.get(c));
            }
        }
        assertNull(DesignationTedis.lire(lire("1;2;3;4;0;5;L;20280531; ;0")), "designation vide");
    }
}
