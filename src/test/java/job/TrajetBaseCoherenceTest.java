package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.ServerSocket;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Releve du trajet vers la base (pontmain, 03/12). Regles : la mediane ignore les mesures ratees (null, negatives,
 * NaN), est comprise entre le min et le max des mesures valides, laisse au plus la moitie des valeurs de chaque cote,
 * vaut null s'il n'y a aucune mesure valide ; une connexion vers un port ouvert donne une duree positive inferieure au
 * delai, vers un port ferme null (base injoignable, jamais 0).
 */
class TrajetBaseCoherenceTest {

    @Test
    void medianeSurDesSeriesTireesAuHasard() {
        Random r = new Random(20261203L);
        for (int i = 0; i < 20000; i++) {
            int n = r.nextInt(7);
            List<Double> serie = new ArrayList<>(), valides = new ArrayList<>();
            for (int j = 0; j < n; j++) {
                int t = r.nextInt(10);
                Double v = t == 0 ? null
                        : t == 1 ? -1.0 : t == 2 ? Double.NaN : r.nextInt(4) == 0 ? 0.0 : r.nextDouble() * 5000;
                serie.add(v);
                if (v != null && !v.isNaN() && v >= 0) {
                    valides.add(v);
                }
            }
            Double m = TrajetBase.mediane(serie);
            if (valides.isEmpty()) {
                assertNull(m, serie.toString());
                continue;
            }
            assertNotNull(m, serie.toString());
            Collections.sort(valides);
            assertTrue(m >= valides.get(0) && m <= valides.get(valides.size() - 1), serie.toString());
            long dessous = valides.stream().filter(v -> v < m).count(),
                    dessus = valides.stream().filter(v -> v > m).count();
            /* valeurs egales possibles : au plus la moitie strictement de chaque cote */
            assertTrue(2 * dessous <= valides.size() && 2 * dessus <= valides.size(), serie + " -> " + m);
        }
        assertEquals(2.5, TrajetBase.mediane(Arrays.asList(4.0, 1.0, null, 3.0, 2.0)));
        assertEquals(3.0, TrajetBase.mediane(Arrays.asList(5.0, 3.0, 1.0)));
    }

    @Test
    void medianeDeTroisEssaisMemeSiUnEchoue() {
        double[] mesures = { 12.0, Double.NaN, 8.0 };
        int[] i = { 0 };
        assertEquals(10.0, TrajetBase.medianeDe(3, () -> mesures[i[0]++]));
        assertNull(TrajetBase.medianeMs(() -> {
            throw new IllegalStateException("base injoignable");
        }));
    }

    @Test
    void connexionVersUnPortOuvertPuisFerme() throws Exception {
        int port;
        try (ServerSocket s = new ServerSocket(0)) {
            port = s.getLocalPort();
            Double ms = TrajetBase.tcpMs("127.0.0.1", port, TrajetBase.DELAI_MS);
            assertNotNull(ms);
            assertTrue(ms >= 0 && ms < TrajetBase.DELAI_MS, String.valueOf(ms));
        }
        assertNull(TrajetBase.tcpMs("127.0.0.1", port, 500));
    }
}
