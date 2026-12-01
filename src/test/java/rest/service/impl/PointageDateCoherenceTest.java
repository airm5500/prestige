package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Demande 76 (Prestige Pointage) : chaque pointage de « mes pointages » porte « date » (yyyy-MM-dd), le jour de
 * l'horodatage ; « heure », « sens » et « source » sont inchangés.
 */
class PointageDateCoherenceTest {

    /**
     * Le cas de la demande : entrée à 23:30 la veille, sortie à 07:55 : même affichage d'heure possible, dates
     * différentes.
     */
    @Test
    void entreeDeLaVeilleEtSortieDuMatin() {
        JSONObject entree = MobileServiceImpl.pointage(LocalDateTime.of(2026, 11, 30, 23, 30), "ENTREE", "MOBILE");
        JSONObject sortie = MobileServiceImpl.pointage(LocalDateTime.of(2026, 12, 1, 7, 55), "SORTIE", "BORNE");
        assertEquals("2026-11-30", entree.getString("date"));
        assertEquals("23:30", entree.getString("heure"));
        assertEquals("2026-12-01", sortie.getString("date"));
        assertEquals("07:55", sortie.getString("heure"));
        assertNotEquals(entree.getString("date"), sortie.getString("date"));
        /* minuit pile : jour qui commence */
        assertEquals("2026-12-01",
                MobileServiceImpl.pointage(LocalDateTime.of(2026, 12, 1, 0, 0), "ENTREE", null).getString("date"));
    }

    /** Aucune autre clé ne change : heure, sens, source comme avant, plus date ; source absente reste absente. */
    @Test
    void clesInchangees() {
        JSONObject o = MobileServiceImpl.pointage(LocalDateTime.of(2026, 2, 28, 9, 5, 59), "SORTIE", "MOBILE");
        assertEquals(new TreeSet<>(Set.of("date", "heure", "sens", "source")), new TreeSet<>(o.keySet()));
        assertEquals("SORTIE", o.get("sens"));
        assertEquals("MOBILE", o.get("source"));
        assertEquals("09:05", o.getString("heure"), "secondes non montrées, comme DATE_FORMAT %H:%i");
        JSONObject sansSource = MobileServiceImpl.pointage(LocalDateTime.of(2026, 2, 28, 9, 5), "ENTREE", null);
        assertFalse(sansSource.has("source"), "comme avant : une source nulle n'est pas écrite");
    }

    /**
     * 20 000 horodatages tirés au hasard (graine fixe), années bissextiles et changements d'année compris : date = jour
     * de l'horodatage, heure = HH:mm de l'horodatage ; deux pointages de jours différents ont des dates différentes, de
     * même jour la même date ; l'ordre des dates suit celui des horodatages.
     */
    @Test
    void vingtMilleCas() {
        Random r = new Random(76_2026L);
        LocalDateTime base = LocalDateTime.of(2023, 12, 31, 0, 0);
        for (int i = 0; i < 20_000; i++) {
            LocalDateTime a = base.plusMinutes(r.nextInt(3 * 366 * 24 * 60)).withSecond(r.nextInt(60));
            LocalDateTime b = a.plusMinutes(r.nextInt(16 * 60 + 1));
            JSONObject ja = MobileServiceImpl.pointage(a, "ENTREE", "MOBILE");
            JSONObject jb = MobileServiceImpl.pointage(b, "SORTIE", "MOBILE");
            assertEquals(a.toLocalDate(), LocalDate.parse(ja.getString("date")), "cas " + i);
            assertEquals(String.format("%02d:%02d", a.getHour(), a.getMinute()), ja.getString("heure"), "cas " + i);
            assertEquals(a.toLocalDate().equals(b.toLocalDate()), ja.getString("date").equals(jb.getString("date")),
                    "cas " + i);
            assertFalse(LocalDate.parse(jb.getString("date")).isBefore(LocalDate.parse(ja.getString("date"))),
                    "cas " + i);
        }
    }
}
