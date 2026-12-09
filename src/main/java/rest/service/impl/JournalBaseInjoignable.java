package rest.service.impl;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.logging.Level;
import java.util.logging.Logger;
import org.apache.commons.lang3.StringUtils;

/**
 * Journaux des postes de capitale, 08/12 (defaut G) : sans base, le support ecrivait a chaque essai une ligne GRAVE
 * avec la pile entiere (170 par heure sur CAISSE6, un tiers d'un journal de 6 Mo par heure). Une erreur qui dit
 * seulement « la base ne repond pas » donne ici au plus une ligne courte par endroit et par minute, avec le nombre
 * d'echecs tus depuis la ligne precedente ; toute autre erreur garde sa ligne GRAVE et sa pile.
 */
public final class JournalBaseInjoignable {

    /** Delai minimal entre deux lignes d'un meme endroit. */
    static final long INTERVALLE_MS = 60_000L;

    private static final String[] SIGNES = { "communications link failure", "connection refused",
            "unable to acquire jdbc connection", "error in allocating a connection", "socket fail to connect",
            "could not create connection", "connect timed out", "no route to host", "could not connect",
            "connection could not be allocated" };

    private final long intervalleMs;
    private final Map<String, Long> derniere = new ConcurrentHashMap<>();
    private final Map<String, AtomicInteger> tus = new ConcurrentHashMap<>();

    public JournalBaseInjoignable() {
        this(INTERVALLE_MS);
    }

    JournalBaseInjoignable(long intervalleMs) {
        this.intervalleMs = intervalleMs;
    }

    /** Vrai si l'erreur, ou l'une de ses causes, dit seulement que la base n'est pas joignable. */
    public static boolean baseInjoignable(Throwable e) {
        int profondeur = 0;
        for (Throwable t = e; t != null && profondeur < 20; t = t.getCause(), profondeur++) {
            if (t instanceof java.net.ConnectException || t instanceof java.net.NoRouteToHostException
                    || t instanceof java.net.SocketTimeoutException
                    || t instanceof java.sql.SQLNonTransientConnectionException
                    || t instanceof java.sql.SQLTransientConnectionException
                    || t.getClass().getName().endsWith("JDBCConnectionException")
                    || t.getClass().getName().endsWith("CommunicationsException")) {
                return true;
            }
            String m = StringUtils.lowerCase(t.getMessage());
            if (m != null) {
                for (String s : SIGNES) {
                    if (m.contains(s)) {
                        return true;
                    }
                }
            }
            if (t.getCause() == t) {
                break;
            }
        }
        return false;
    }

    /** Journalise l'erreur d'un endroit : ligne courte espacee si la base est injoignable, GRAVE avec pile sinon. */
    public void journaliser(Logger log, String endroit, Throwable e) {
        journaliser(log, endroit, e, System.currentTimeMillis());
    }

    void journaliser(Logger log, String endroit, Throwable e, long maintenant) {
        if (!baseInjoignable(e)) {
            log.log(Level.SEVERE, endroit, e);
            return;
        }
        Long d = derniere.get(endroit);
        AtomicInteger compte = tus.computeIfAbsent(endroit, k -> new AtomicInteger());
        if (d != null && maintenant - d < intervalleMs) {
            compte.incrementAndGet();
            return;
        }
        derniere.put(endroit, maintenant);
        int n = compte.getAndSet(0);
        log.warning(endroit
                + " : base injoignable (" + causeCourte(e) + ")" + (n > 0 ? " ; " + n + " echec" + (n > 1 ? "s" : "")
                        + " semblable" + (n > 1 ? "s" : "") + " depuis la ligne precedente" : "")
                + " ; une ligne par minute au plus");
    }

    /** Message de la cause la plus profonde, sur une ligne, borne. */
    static String causeCourte(Throwable e) {
        Throwable t = e;
        int profondeur = 0;
        while (t.getCause() != null && t.getCause() != t && profondeur++ < 20) {
            t = t.getCause();
        }
        String m = t.getClass().getSimpleName() + ": " + StringUtils.defaultString(t.getMessage());
        return StringUtils.abbreviate(m.replaceAll("\\s+", " "), 200);
    }
}
