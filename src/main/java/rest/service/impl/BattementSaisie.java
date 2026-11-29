package rest.service.impl;

import java.sql.SQLException;
import java.util.IdentityHashMap;
import java.util.Map;
import java.util.function.Supplier;
import java.util.logging.Level;
import java.util.logging.Logger;

/**
 * Signal d'une vente en saisie (battement de l'écran, toutes les 30 s) pris dans un interblocage de MariaDB : journal
 * support du 28/11, capitale (J28-4).
 * <p>
 * L'UPDATE de {@code saisie_signal} touche la ligne de la vente ; si une autre transaction la verrouille au même moment
 * (enregistrement de la vente), MariaDB choisit une victime et répond « Deadlock found when trying to get lock ; try
 * restarting transaction ». L'erreur remontait en 500 : événement au journal support et bandeau « Une erreur interne
 * est survenue » à la caissière, pour un simple battement.
 * <p>
 * Règle : un interblocage (SQLSTATE 40001 ou erreur 1213) est rejoué une fois, dans une transaction neuve (chaque appel
 * au service en ouvre une). S'il se reproduit, le battement est sauté sans erreur : réponse non admise, sans message,
 * l'écran n'affiche rien et le battement suivant rattrape (la saisie n'est déclarée interrompue qu'après 120 s sans
 * signal). Toute autre erreur remonte telle quelle.
 */
public final class BattementSaisie {

    private static final Logger LOG = Logger.getLogger(BattementSaisie.class.getName());

    /** Code MariaDB de l'interblocage (ER_LOCK_DEADLOCK). */
    static final int ER_LOCK_DEADLOCK = 1213;

    private BattementSaisie() {
    }

    /** Réponse d'un battement sauté : non admis, sans état ni message. */
    static VenteSaisieService.Reponse saute() {
        return new VenteSaisieService.Reponse(false, null, null, false);
    }

    public static VenteSaisieService.Reponse avecReprise(Supplier<VenteSaisieService.Reponse> appel) {
        try {
            return appel.get();
        } catch (RuntimeException e) {
            if (!interblocage(e)) {
                throw e;
            }
            LOG.log(Level.FINE, "Signal de saisie : interblocage, battement rejoue");
        }
        try {
            return appel.get();
        } catch (RuntimeException e) {
            if (!interblocage(e)) {
                throw e;
            }
            LOG.log(Level.FINE, "Signal de saisie : interblocage repete, battement saute");
            return saute();
        }
    }

    /** Vrai si la chaîne des causes contient un interblocage de la base. */
    static boolean interblocage(Throwable e) {
        Map<Throwable, Boolean> vus = new IdentityHashMap<>();
        for (Throwable t = e; t != null && vus.put(t, Boolean.TRUE) == null; t = t.getCause()) {
            if (t instanceof SQLException) {
                SQLException s = (SQLException) t;
                if ("40001".equals(s.getSQLState()) || s.getErrorCode() == ER_LOCK_DEADLOCK) {
                    return true;
                }
            }
        }
        return false;
    }
}
