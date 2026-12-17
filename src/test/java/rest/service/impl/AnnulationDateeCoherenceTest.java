package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 16/12 : « Annuler à la date de la vente ». Regles de la date d'effet, verifiees sur des milliers de cas
 * tires au hasard (graine fixe) :
 * <ul>
 * <li>l'instant d'effet est le jour meme de la vente, jamais avant la fin de la vente, jamais apres 23:59:59 ;</li>
 * <li>refus si la vente est du jour (ou future), ou si le recul depasse le plafond ; accord sinon (plafond 0 compris :
 * tout est refuse).</li>
 * </ul>
 */
class AnnulationDateeCoherenceTest {

    private static final long GRAINE = 20261216L;
    private static final int CAS = 20000;

    @Test
    void instantEffetToujoursLeJourDeLaVente() {
        Random r = new Random(GRAINE);
        for (int i = 0; i < CAS; i++) {
            LocalDateTime fin = LocalDate.of(2026, 1, 1).plusDays(r.nextInt(365)).atStartOfDay()
                    .plusSeconds(r.nextInt(86400)).plusNanos(r.nextInt(1_000_000_000));
            LocalDateTime effet = SalesServiceImpl.instantEffetAnnulation(fin);
            assertEquals(fin.toLocalDate(), effet.toLocalDate(), "jour d'effet " + fin);
            assertFalse(effet.isBefore(fin.withNano(0)), "effet avant la vente " + fin);
            assertFalse(effet.isAfter(fin.toLocalDate().atTime(23, 59, 59)), "effet apres 23:59:59 " + fin);
            assertTrue(ChronoUnit.SECONDS.between(fin.withNano(0), effet) <= 60, "plus d'une minute " + fin);
        }
        // cas limites
        assertEquals(LocalDateTime.of(2026, 12, 14, 23, 59, 59),
                SalesServiceImpl.instantEffetAnnulation(LocalDateTime.of(2026, 12, 14, 23, 59, 30)));
        assertEquals(LocalDateTime.of(2026, 12, 14, 10, 1, 0),
                SalesServiceImpl.instantEffetAnnulation(LocalDateTime.of(2026, 12, 14, 10, 0, 0)));
    }

    @Test
    void refusSelonJourEtPlafond() {
        Random r = new Random(GRAINE + 1);
        LocalDate aujourdhui = LocalDate.of(2026, 12, 16);
        int acceptes = 0, refuses = 0;
        for (int i = 0; i < CAS; i++) {
            int plafond = r.nextInt(5) == 0 ? 0 : r.nextInt(40);
            LocalDate jour = aujourdhui.minusDays(r.nextInt(60) - 3); // futur, jour meme et passe
            String refus = SalesServiceImpl.refusAnnulationDatee(jour, aujourdhui, plafond);
            long recul = ChronoUnit.DAYS.between(jour, aujourdhui);
            boolean attendu = recul >= 1 && recul <= plafond;
            assertEquals(attendu, refus == null, "jour " + jour + " plafond " + plafond + " : " + refus);
            if (refus == null) {
                acceptes++;
            } else {
                refuses++;
                assertFalse(refus.isBlank());
            }
        }
        assertTrue(acceptes > 1000 && refuses > 1000, "jeux varies " + acceptes + "/" + refuses);
        assertNotNull(SalesServiceImpl.refusAnnulationDatee(null, aujourdhui, 7));
        assertNull(SalesServiceImpl.refusAnnulationDatee(LocalDate.of(2026, 12, 14), aujourdhui, 7));
        assertTrue(SalesServiceImpl.refusAnnulationDatee(aujourdhui, aujourdhui, 7).contains("du jour"));
        assertTrue(SalesServiceImpl.refusAnnulationDatee(LocalDate.of(2026, 12, 1), aujourdhui, 7).contains("7 jour"));
    }
}
