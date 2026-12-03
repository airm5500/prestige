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

    /**
     * Retour du 03/12 : ventes en attente du 02/12 (12:30 à 17:53) encore listées jusque vers 1 h. À minuit, seules
     * restent les ventes du jour et celle à cheval sur minuit.
     */
    @Test
    void listeAMinuitRetour0312() {
        LocalDateTime nuit = LocalDateTime.of(2026, 12, 3, 0, 30);
        for (int[] hm : new int[][] { { 12, 30 }, { 16, 7 }, { 17, 14 }, { 17, 22 }, { 17, 35 }, { 17, 42 },
                { 17, 53 } }) {
            LocalDateTime v = LocalDateTime.of(2026, 12, 2, hm[0], hm[1]);
            assertTrue(JourVente.duJour(v, nuit, G), "garde : toujours reprenable par son ticket");
            assertFalse(JourVente.visibleEnAttente(v, null, nuit, G), v + " ne doit plus être listée à 00:30");
            assertFalse(JourVente.visibleEnAttente(v, v.plusMinutes(3), nuit, G), "signal ancien");
        }
        /* à cheval : saisie encore ouverte à minuit (signal à 00:00:20), ou mise en attente à 23:59 */
        LocalDateTime soir = LocalDateTime.of(2026, 12, 2, 23, 40);
        assertTrue(JourVente.visibleEnAttente(soir, LocalDateTime.of(2026, 12, 3, 0, 0, 20), nuit, G));
        assertTrue(JourVente.visibleEnAttente(LocalDateTime.of(2026, 12, 2, 23, 59), null, nuit, G));
        assertTrue(JourVente.visibleEnAttente(LocalDateTime.of(2026, 12, 2, 23, 58), null, nuit, G), "borne : 2 min");
        assertFalse(JourVente.visibleEnAttente(LocalDateTime.of(2026, 12, 2, 23, 57, 59), null, nuit, G));
        /* après la garde, plus rien de la veille, même à cheval */
        assertFalse(JourVente.visibleEnAttente(LocalDateTime.of(2026, 12, 2, 23, 59), null,
                LocalDateTime.of(2026, 12, 3, 6, 10), G));
        assertTrue(JourVente.visibleEnAttente(LocalDateTime.of(2026, 12, 3, 0, 5), null, nuit, G), "vente de la nuit");
        assertEquals(" p.dt_UPDATED >= IF(CURTIME() < '06:10:00', CURDATE() - INTERVAL 1 DAY, CURDATE())"
                + " AND (p.dt_UPDATED >= CURDATE() OR GREATEST(p.dt_UPDATED, COALESCE(p.saisie_signal, p.dt_UPDATED))"
                + " >= CURDATE() - INTERVAL 120 SECOND) ", JourVente.visibleEnAttenteSql(G));
    }

    /**
     * 50 000 cas (graine fixe) : visible = du jour de calendrier, ou de la veille pendant la garde avec une activité
     * dans les 2 minutes avant minuit ou après ; visible implique duJour ; jamais l'avant-veille ; garde 00:00 = jour
     * de calendrier seul.
     */
    @Test
    void listeCasAuHasard() {
        Random r = new Random(3_12L);
        int cheval = 0, cachees = 0;
        for (int i = 0; i < 50_000; i++) {
            LocalTime fin = r.nextInt(5) == 0 ? LocalTime.MIDNIGHT : LocalTime.of(r.nextInt(24), r.nextInt(60));
            LocalDateTime maintenant = instant(r);
            LocalDateTime modif = maintenant.minusSeconds(r.nextInt(3 * 24 * 3600));
            LocalDateTime signal = r.nextBoolean() ? null : modif.plusSeconds(r.nextInt(6 * 3600));
            if (signal != null && signal.isAfter(maintenant)) {
                signal = maintenant;
            }
            boolean vu = JourVente.visibleEnAttente(modif, signal, maintenant, fin);
            LocalDateTime minuit = maintenant.toLocalDate().atStartOfDay();
            LocalDateTime act = signal != null && signal.isAfter(modif) ? signal : modif;
            boolean attendu = !modif.isBefore(minuit) || (JourVente.duJour(modif, maintenant, fin)
                    && !act.isBefore(minuit.minusSeconds(JourVente.CHEVAL_SECONDES)));
            assertEquals(attendu, vu, modif + " / " + signal + " / " + maintenant + " / " + fin);
            if (vu) {
                assertTrue(JourVente.duJour(modif, maintenant, fin));
                assertFalse(modif.toLocalDate().isBefore(maintenant.toLocalDate().minusDays(1)));
            }
            if (fin.equals(LocalTime.MIDNIGHT)) {
                assertEquals(modif.toLocalDate().equals(maintenant.toLocalDate()), vu);
            }
            if (vu && modif.isBefore(minuit)) {
                cheval++;
            }
            if (!vu && JourVente.duJour(modif, maintenant, fin)) {
                cachees++;
            }
        }
        assertTrue(cheval > 50 && cachees > 500, cheval + " / " + cachees);
    }
}
