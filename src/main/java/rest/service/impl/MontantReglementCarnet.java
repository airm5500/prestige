package rest.service.impl;

import java.util.List;
import util.NumberUtils;

/**
 * Demande du 13/12 (ferke) : un reglement de carnet depot saisi avec trois zeros de trop (2 250 000 au lieu de 225 000)
 * est passe sans alerte, le solde du carnet etant plus grand. Le montant saisi est compare aux reglements habituels du
 * depot ; s'il s'en eloigne trop, l'ecran demande une confirmation dans le bouton (pas de fenetre).
 *
 * Regle (verifiee sur un an de reglements de ferke : 5 alertes sur 845, dont l'erreur du 18/11) : - au moins 3
 * reglements precedents : alerte au-dela de 3 fois le plus gros des 20 derniers ; - moins de 3 : alerte a partir de la
 * moitie du solde du carnet.
 */
public final class MontantReglementCarnet {

    static final int HISTORIQUE = 20;
    static final int MINIMUM_HISTORIQUE = 3;
    static final int FACTEUR = 3;

    private MontantReglementCarnet() {
    }

    /** Message d'alerte, ou null si le montant est dans les habitudes du depot. */
    public static String alerte(long montant, long solde, List<Long> derniers) {
        if (montant <= 0) {
            return null;
        }
        if (derniers != null && derniers.size() >= MINIMUM_HISTORIQUE) {
            long plusGros = 0;
            for (Long m : derniers) {
                if (m != null && m > plusGros) {
                    plusGros = m;
                }
            }
            if (plusGros > 0 && montant > FACTEUR * plusGros) {
                long fois = Math.round((double) montant / plusGros);
                return "Montant inhabituel : " + f(montant) + " F, soit " + fois + " fois le plus gros des "
                        + derniers.size() + " derniers règlements (" + f(plusGros) + " F).";
            }
            return null;
        }
        if (solde > 0 && 2 * montant >= solde) {
            return "Montant inhabituel : " + f(montant) + " F, soit " + Math.round(100d * montant / solde)
                    + " % du solde du carnet (" + f(solde) + " F).";
        }
        return null;
    }

    private static String f(long v) {
        return NumberUtils.formatLongToString(v);
    }
}
