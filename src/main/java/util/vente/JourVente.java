package util.vente;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.function.Supplier;

/**
 * Jour de vente et garde de nuit (demande du 01/12) : une vente commencée ou mise en attente avant minuit reste « du
 * jour » jusqu'à la fin de la garde (paramètre {@value #CLE}, 06:10 par défaut). Avant cette heure, le jour de vente
 * est encore la veille : la vente se reprend, se rappelle par son ticket et figure dans la liste des ventes en attente
 * ; le traitement des ventes en attente expirées ne la retire qu'après.
 * <p>
 * Fin de garde à 00:00 : aucune garde, le jour de vente est le jour du calendrier (règle d'avant le 01/12).
 */
public final class JourVente {

    public static final String CLE = "VENTE_FIN_GARDE";
    public static final LocalTime DEFAUT = LocalTime.of(6, 10);
    /** Durée de vie de la valeur lue (le paramètre n'est relu qu'une fois par minute). */
    static final long CACHE_MS = 60_000L;

    private static volatile LocalTime cache;
    private static volatile long lueA;

    private JourVente() {
    }

    /** Fin de garde lue dans le texte du paramètre (HH:mm, 00:00 à 23:59) ; vide ou illisible : 06:10. */
    public static LocalTime lire(String valeur) {
        if (valeur == null || valeur.trim().isEmpty()) {
            return DEFAUT;
        }
        try {
            LocalTime t = LocalTime.parse(valeur.trim().length() == 4 ? "0" + valeur.trim() : valeur.trim());
            return t.withSecond(0).withNano(0);
        } catch (DateTimeParseException e) {
            return DEFAUT;
        }
    }

    /** Fin de garde, relue au plus une fois par minute ; une lecture en échec garde la dernière valeur. */
    public static LocalTime fin(Supplier<String> parametre) {
        long t = System.currentTimeMillis();
        LocalTime c = cache;
        if (c != null && t - lueA < CACHE_MS) {
            return c;
        }
        try {
            c = lire(parametre.get());
        } catch (RuntimeException e) {
            c = cache == null ? DEFAUT : cache;
        }
        cache = c;
        lueA = t;
        return c;
    }

    /** Oublie la valeur gardée (tests, changement du paramètre). */
    public static void oublier() {
        cache = null;
    }

    /** Jour de vente en cours : avant la fin de garde, la veille ; ensuite, le jour même. */
    public static LocalDate jour(LocalDateTime maintenant, LocalTime finGarde) {
        LocalDate j = maintenant.toLocalDate();
        return maintenant.toLocalTime().isBefore(finGarde) ? j.minusDays(1) : j;
    }

    /** Début du jour de vente en cours (minuit du jour de vente). */
    public static LocalDateTime debut(LocalDateTime maintenant, LocalTime finGarde) {
        return jour(maintenant, finGarde).atStartOfDay();
    }

    /** Vente modifiée pour la dernière fois pendant le jour de vente en cours (ou après). */
    public static boolean duJour(LocalDateTime derniereModification, LocalDateTime maintenant, LocalTime finGarde) {
        return derniereModification != null && !derniereModification.isBefore(debut(maintenant, finGarde));
    }

    /**
     * Même début en SQL, calculé par le serveur de base (expression constante : l'index sur dt_UPDATED reste utilisé).
     */
    public static String debutSql(LocalTime finGarde) {
        return "IF(CURTIME() < '" + finGarde.withSecond(0).withNano(0) + ":00', CURDATE() - INTERVAL 1 DAY, CURDATE())";
    }

    /**
     * Retour du 03/12 : la liste des ventes en attente ne garde pas toute la veille pendant la garde. À minuit, les
     * ventes en attente de la veille en sortent, sauf celle qui est à cheval sur minuit : sa dernière activité (mise à
     * jour ou signal de l'écran de saisie) est postérieure à minuit moins {@value #CHEVAL_SECONDES} secondes (le délai
     * au-delà duquel une saisie sans signal est tenue pour interrompue).
     */
    public static final int CHEVAL_SECONDES = 120;

    /** Vente à cheval sur minuit : encore active à minuit (à {@value #CHEVAL_SECONDES} secondes près). */
    public static boolean aCheval(LocalDateTime derniereModification, LocalDateTime signal, LocalDateTime maintenant) {
        LocalDateTime activite = derniereModification;
        if (signal != null && (activite == null || signal.isAfter(activite))) {
            activite = signal;
        }
        return activite != null
                && !activite.isBefore(maintenant.toLocalDate().atStartOfDay().minusSeconds(CHEVAL_SECONDES));
    }

    /**
     * Vente en attente visible dans la liste : du jour de calendrier, ou de la veille pendant la garde si elle est à
     * cheval sur minuit. Jamais plus ancienne que le début du jour de vente.
     */
    public static boolean visibleEnAttente(LocalDateTime derniereModification, LocalDateTime signal,
            LocalDateTime maintenant, LocalTime finGarde) {
        if (!duJour(derniereModification, maintenant, finGarde)) {
            return false;
        }
        return !derniereModification.isBefore(maintenant.toLocalDate().atStartOfDay())
                || aCheval(derniereModification, signal, maintenant);
    }

    /** Même règle en SQL (alias {@code p} de t_preenregistrement), bornée par le début du jour de vente. */
    public static String visibleEnAttenteSql(LocalTime finGarde) {
        return " p.dt_UPDATED >= " + debutSql(finGarde) + " AND (p.dt_UPDATED >= CURDATE()"
                + " OR GREATEST(p.dt_UPDATED, COALESCE(p.saisie_signal, p.dt_UPDATED)) >= CURDATE() - INTERVAL "
                + CHEVAL_SECONDES + " SECOND) ";
    }
}
