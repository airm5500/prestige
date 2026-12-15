package rest.service.impl.mouvements;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;

/**
 * Demande mobile 81 : bornes de la periode, lues et rendues en ISO 8601 avec fuseau, converties a l'heure du serveur
 * (celle des dates de hmvtproduit et de t_mouvement_reserve).
 */
public final class PeriodeMouvements {

    private PeriodeMouvements() {
    }

    /**
     * Debut de la periode demande par le terminal : instant ISO 8601 (avec fuseau ; sans fuseau, UTC, comme
     * l'application l'envoie). Absent, illisible ou dans le futur : {@code maintenant} (periode vide, 0 / 0).
     */
    public static LocalDateTime depuis(String iso, ZoneId zone, LocalDateTime maintenant) {
        if (iso == null || iso.trim().isEmpty()) {
            return maintenant;
        }
        LocalDateTime d;
        String v = iso.trim();
        try {
            d = OffsetDateTime.parse(v).atZoneSameInstant(zone).toLocalDateTime();
        } catch (DateTimeParseException e) {
            try {
                d = Instant.parse(v).atZone(zone).toLocalDateTime();
            } catch (DateTimeParseException e2) {
                try {
                    d = LocalDateTime.parse(v).atOffset(ZoneOffset.UTC).atZoneSameInstant(zone).toLocalDateTime();
                } catch (DateTimeParseException e3) {
                    return maintenant;
                }
            }
        }
        return d.isAfter(maintenant) ? maintenant : d;
    }

    /** Heure du serveur rendue en ISO 8601 avec fuseau, a la seconde (« 2026-12-15T10:42:07Z »). */
    public static String iso(LocalDateTime t, ZoneId zone) {
        return t == null ? null : t.truncatedTo(ChronoUnit.SECONDS).atZone(zone).toOffsetDateTime()
                .format(DateTimeFormatter.ISO_OFFSET_DATE_TIME);
    }
}
