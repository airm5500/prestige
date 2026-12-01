package util.vente;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Garde de nuit (demande du 01/12) : une vente commencée avant minuit reste « du jour » jusqu'à la fin de la garde.
 */
class JourVenteCoherenceTest {

    private static final LocalTime G = JourVente.DEFAUT;

    /** Le cas de la demande : vente commencée à 23:59, reprise à 00:01, puis le matin. */
    @Test
    void venteDe23h59() {
        LocalDateTime vente = LocalDateTime.of(2026, 12, 1, 23, 59);
        assertTrue(JourVente.duJour(vente, LocalDateTime.of(2026, 12, 2, 0, 1), G), "00:01 : reprenable");
        assertTrue(JourVente.duJour(vente, LocalDateTime.of(2026, 12, 2, 6, 9), G), "06:09 : reprenable");
        assertFalse(JourVente.duJour(vente, LocalDateTime.of(2026, 12, 2, 6, 10), G), "06:10 : fin de la garde");
        /* une vente de la nuit (03:00) reste du jour après la fin de garde : elle est du nouveau jour de calendrier */
        assertTrue(JourVente.duJour(LocalDateTime.of(2026, 12, 2, 3, 0), LocalDateTime.of(2026, 12, 2, 9, 0), G));
        /* l'avant-veille, jamais */
        assertFalse(JourVente.duJour(LocalDateTime.of(2026, 11, 30, 23, 59), LocalDateTime.of(2026, 12, 2, 0, 1), G));
    }

    @Test
    void parametre() {
        assertEquals(G, JourVente.lire(null));
        assertEquals(G, JourVente.lire(" "));
        assertEquals(G, JourVente.lire("demain"));
        assertEquals(G, JourVente.lire("24:00"), "heure impossible : valeur par défaut");
        assertEquals(LocalTime.of(13, 0), JourVente.lire("13:00"));
        assertEquals(LocalTime.of(8, 0), JourVente.lire("08:00"));
        assertEquals(LocalTime.of(8, 0), JourVente.lire("8:00"));
        assertEquals(LocalTime.MIDNIGHT, JourVente.lire("00:00"));
        assertEquals("IF(CURTIME() < '06:10:00', CURDATE() - INTERVAL 1 DAY, CURDATE())", JourVente.debutSql(G));
        assertEquals("IF(CURTIME() < '00:00:00', CURDATE() - INTERVAL 1 DAY, CURDATE())",
                JourVente.debutSql(LocalTime.MIDNIGHT));
    }

    /** Fin de garde à 00:00 : exactement la règle d'avant (même jour de calendrier). */
    @Test
    void sansGardeRegleDAvant() {
        Random r = new Random(1_12L);
        for (int i = 0; i < 20_000; i++) {
            LocalDateTime maintenant = instant(r);
            LocalDateTime modif = maintenant.minusMinutes(r.nextInt(4 * 24 * 60));
            assertEquals(modif.toLocalDate().equals(maintenant.toLocalDate()),
                    JourVente.duJour(modif, maintenant, LocalTime.MIDNIGHT), modif + " / " + maintenant);
        }
    }

    /**
     * 50 000 cas tirés au hasard (graine fixe), fin de garde de 00:00 à 23:59 :
     * <ul>
     * <li>le jour de vente est le jour même ou la veille, jamais plus loin ; la veille seulement avant la fin de garde
     * ;</li>
     * <li>une vente du jour de calendrier est toujours du jour (la garde n'ôte rien) ;</li>
     * <li>une vente de la veille est du jour si et seulement si on est avant la fin de garde ;</li>
     * <li>plus ancienne que la veille : jamais ;</li>
     * <li>le début du jour de vente précède toujours l'instant, de moins de 48 h (fin de garde jusqu'à 23:59).</li>
     * </ul>
     */
    @Test
    void casAuHasard() {
        Random r = new Random(1_120L);
        int nuit = 0, veilleGardee = 0;
        for (int i = 0; i < 50_000; i++) {
            LocalTime fin = LocalTime.of(r.nextInt(24), r.nextInt(60));
            LocalDateTime maintenant = instant(r);
            LocalDateTime modif = maintenant.minusMinutes(r.nextInt(3 * 24 * 60));
            LocalDate jour = JourVente.jour(maintenant, fin);
            boolean avantFin = maintenant.toLocalTime().isBefore(fin);
            assertEquals(avantFin ? maintenant.toLocalDate().minusDays(1) : maintenant.toLocalDate(), jour);
            LocalDateTime debut = JourVente.debut(maintenant, fin);
            assertTrue(!debut.isAfter(maintenant) && Duration.between(debut, maintenant).toHours() < 48);
            boolean d = JourVente.duJour(modif, maintenant, fin);
            if (modif.toLocalDate().equals(maintenant.toLocalDate())) {
                assertTrue(d, "cas " + i);
            } else if (modif.toLocalDate().equals(maintenant.toLocalDate().minusDays(1))) {
                assertEquals(avantFin, d, "cas " + i);
                if (d) {
                    veilleGardee++;
                }
            } else {
                assertFalse(d, "cas " + i);
            }
            if (avantFin) {
                nuit++;
            }
        }
        assertTrue(nuit > 5000 && veilleGardee > 1000, nuit + " / " + veilleGardee);
    }

    @Test
    void valeurGardeeUneMinute() {
        JourVente.oublier();
        int[] lectures = { 0 };
        for (int i = 0; i < 100; i++) {
            assertEquals(LocalTime.of(7, 30), JourVente.fin(() -> {
                lectures[0]++;
                return "07:30";
            }));
        }
        assertEquals(1, lectures[0], "une seule lecture du paramètre");
        JourVente.oublier();
        assertEquals(G, JourVente.fin(() -> {
            throw new IllegalStateException("base injoignable");
        }));
        JourVente.oublier();
    }

    private static LocalDateTime instant(Random r) {
        return LocalDateTime.of(2026, 1, 1, 0, 0).plusMinutes(r.nextInt(365 * 24 * 60));
    }
}
