package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.function.Supplier;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Etape C3 du plan des sondes (16/12) : le surveillant (toutes les 2 min) ouvrait 3 connexions TCP vers MariaDB a
 * chaque passage, 2 160 par jour et par Payara, chacune ecrivant deux lignes « Aborted connection » (107 Mo de journal
 * a capitale). Regles verifiees sur des journees tirees au hasard (graine fixe) :
 * <ul>
 * <li>au plus une mesure toutes les 10 min (30 s de tolerance) et jamais plus de 12 min 30 sans mesure ;</li>
 * <li>une connexion par mesure, deux seulement quand la premiere echoue (l'echec est confirme) ;</li>
 * <li>sur une journee : au plus 2 x 150 connexions (avant : 2 160) ;</li>
 * <li>l'ecran de stabilite (actualise toutes les 15 s) : une mesure par minute au plus (avant : 3 connexions toutes les
 * 15 s).</li>
 * </ul>
 */
class TrajetBaseEspacementTest {

    @BeforeEach
    @AfterEach
    void oublier() {
        TrajetBase.oublier();
    }

    @Test
    void uneJourneeDuSurveillantOuvreAuPlusCentCinquanteMesures() {
        int[] connexions = { 0 };
        Supplier<Double> c = () -> {
            connexions[0]++;
            return 1.5;
        };
        long t = 0;
        int mesures = 0;
        for (int i = 0; i < 720; i++, t += 120_000L) {
            if (TrajetBase.releveDuSurveillant(t, c) != null) {
                mesures++;
            }
        }
        assertTrue(mesures >= 140 && mesures <= 150, "mesures : " + mesures);
        assertEquals(mesures, connexions[0], "une connexion par mesure");
        assertTrue(connexions[0] <= 150, "connexions par jour : " + connexions[0] + " (avant : 2 160)");
    }

    @Test
    void reglesSurDesJourneesTireesAuHasard() {
        Random r = new Random(20261216L);
        for (int jour = 0; jour < 2000; jour++) {
            TrajetBase.oublier();
            double echec = r.nextDouble() * 0.6;
            int[] connexions = { 0 };
            boolean[] derniereEchouee = { false };
            Supplier<Double> c = () -> {
                connexions[0]++;
                derniereEchouee[0] = r.nextDouble() < echec;
                return derniereEchouee[0] ? null : r.nextDouble() * 40;
            };
            List<Long> heures = new ArrayList<>();
            int mesuresEchouees = 0;
            long t = r.nextInt(1_000_000);
            long debut = t;
            int passages = 1 + r.nextInt(720);
            for (int i = 0; i < passages; i++) {
                int avant = connexions[0];
                Double v = TrajetBase.releveDuSurveillant(t, c);
                int ouvertes = connexions[0] - avant;
                if (ouvertes > 0) {
                    heures.add(t);
                    assertTrue(ouvertes <= 2, "au plus deux connexions par mesure");
                    if (ouvertes == 2) {
                        mesuresEchouees++;
                    }
                    assertEquals(ouvertes == 2 && derniereEchouee[0], v == null,
                            "null seulement si les deux connexions echouent");
                } else {
                    assertNull(v, "rien de mesure, rien de rendu");
                }
                /* passage toutes les 2 min, a quelques secondes pres */
                t += 120_000L + r.nextInt(10_001) - 5_000;
            }
            assertTrue(!heures.isEmpty() && heures.get(0) == debut, "le premier passage mesure");
            for (int i = 1; i < heures.size(); i++) {
                long ecart = heures.get(i) - heures.get(i - 1);
                assertTrue(ecart >= TrajetBase.INTERVALLE_SURVEILLANT_MS - TrajetBase.TOLERANCE_MS,
                        "deux mesures trop proches : " + ecart);
                assertTrue(ecart <= TrajetBase.INTERVALLE_SURVEILLANT_MS + 150_000L, "trou de mesure : " + ecart);
            }
            assertTrue(connexions[0] <= heures.size() + mesuresEchouees);
            assertTrue(connexions[0] <= 2 * (passages / 4 + 1),
                    passages + " passages, " + connexions[0] + " connexions");
        }
    }

    @Test
    void ecranActualiseToutesLesQuinzeSecondes() {
        int[] connexions = { 0 };
        Supplier<Double> c = () -> {
            connexions[0]++;
            return 2.0;
        };
        Double premier = null;
        for (long t = 0; t < 3_600_000L; t += 15_000L) {
            Double v = TrajetBase.releveEcran(t, c);
            assertNotNull(v);
            premier = premier == null ? v : premier;
        }
        assertEquals(60, connexions[0], "une mesure par minute (avant : 720 connexions par heure)");
    }
}
