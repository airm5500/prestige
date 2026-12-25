package util;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;

/**
 * Periode « Du / Au » d'un ecran, dates au format aaaa-mm-jj (audit du 24/12). Sans date : la journee. « Au » seul : ce
 * jour-la. « Du » seul : de ce jour a aujourd'hui.
 */
public final class PeriodeSaisie {

    public final LocalDate debut;
    public final LocalDate fin;

    private PeriodeSaisie(LocalDate debut, LocalDate fin) {
        this.debut = debut;
        this.fin = fin;
    }

    public static PeriodeSaisie lire(String du, String au) {
        return lire(du, au, LocalDate.now());
    }

    static PeriodeSaisie lire(String du, String au, LocalDate aujourdhui) {
        LocalDate debut = date(du);
        LocalDate fin = date(au);
        if (fin == null) {
            fin = aujourdhui;
        }
        return new PeriodeSaisie(debut == null ? fin : debut, fin);
    }

    private static LocalDate date(String texte) {
        try {
            return texte == null || texte.trim().isEmpty() ? null : LocalDate.parse(texte.trim());
        } catch (DateTimeParseException e) {
            return null;
        }
    }
}
