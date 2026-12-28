package fileupload;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/** Plan du 21/12, point 4 : les avoirs Tedis sont reconnus a leur nom, aucun BL ne l'est. */
public class AvoirTedisCoherenceTest {

    @Test
    public void avoirsRefusesBlAcceptes() {
        Random h = new Random(22122026L);
        String[] agences = { "GNA", "BKE", "TRE", "AV", "" };
        for (int i = 0; i < 5000; i++) {
            long n = 2600000000L + h.nextInt(99999999);
            String fin = "-" + agences[h.nextInt(agences.length)] + (h.nextBoolean() ? ".csv" : " (1).csv");
            assertTrue(AvoirTedis.estAvoir("BLV_AV-" + n + fin));
            assertTrue(AvoirTedis.estAvoir("C:\\fakepath\\blv_av-" + n + fin));
            assertTrue(AvoirTedis.estAvoir("AV-" + n + fin));
            /* site reconstruit (27/12) : « 26000021-AV-GNA », et « 26000124-FC-GNA » pour une facture */
            String c = String.format("%08d", 26000000 + h.nextInt(999999)), ag = agences[h.nextInt(3)];
            assertTrue(AvoirTedis.estAvoir("BLV_" + c + "-AV-" + ag + ".csv"), c);
            assertTrue(AvoirTedis.estAvoir("TEDIS_BLV_" + c + "-av-" + ag + " (1).csv"), c);
            assertFalse(AvoirTedis.estAvoir("TEDIS_BLV_" + c + "-FC-" + ag + ".csv"), c);
            assertFalse(AvoirTedis.estAvoir("BLV_" + n + fin), n + fin);
            assertFalse(AvoirTedis.estAvoir("BLV_" + n + "-FC" + fin), n + fin);
            assertFalse(AvoirTedis.estAvoir("C:\\AV-1\\BLV_" + n + fin));
        }
        assertFalse(AvoirTedis.estAvoir(null));
        assertFalse(AvoirTedis.estAvoir("BLV_CLAV-12.csv"));
    }
}
