package rest.service.impl.caisse;

/**
 * Plan du 03/12/2026, point 20 : regles de la correction du billetage apres cloture. Classe pure, sans base.
 * <ul>
 * <li>ecart = billetage − attendu, l'attendu etant la valeur absolue du solde du soir (meme regle que la Gestion de
 * caisse, {@code ResumeCaisseDTO}) : negatif = manquant, positif = surplus ;</li>
 * <li>total = somme des coupures (10 000, 5 000, 2 000, 1 000, 500) plus le montant des pieces (« autre ») ;</li>
 * <li>au plus {@link #MAX_CORRECTIONS} corrections par caisse, commentaire obligatoire, coupures positives ou nulles,
 * billetage different du billetage courant.</li>
 * </ul>
 */
public final class CorrectionBilletage {

    public static final int MAX_CORRECTIONS = 3;
    public static final int COMMENTAIRE_MIN = 3;
    public static final int COMMENTAIRE_MAX = 500;
    public static final String DROIT = "P_BT_CORRIGER_BILLETAGE";

    /** Coupures dans l'ordre : 10 000, 5 000, 2 000, 1 000, 500, autre (montant des pieces). */
    public static final int[] VALEURS = { 10000, 5000, 2000, 1000, 500, 1 };

    private CorrectionBilletage() {
    }

    /** Total exact ; ArithmeticException si le total ne tient pas dans un entier (faute de frappe). */
    public static int total(int[] coupures) {
        long t = 0;
        for (int i = 0; i < VALEURS.length; i++) {
            t += (long) VALEURS[i] * coupures[i];
        }
        return Math.toIntExact(t);
    }

    public static int attendu(int soldeSoir) {
        return Math.abs(soldeSoir);
    }

    public static int ecart(int billetage, int soldeSoir) {
        return billetage - attendu(soldeSoir);
    }

    /**
     * Motif du refus, ou null si la correction est recevable.
     *
     * @param droit
     *            l'utilisateur a le droit {@link #DROIT}
     * @param caisseFermee
     *            la caisse est cloturee (billetage enregistre)
     * @param dejaFaites
     *            nombre de corrections deja enregistrees
     * @param avant
     *            billetage courant (6 coupures)
     * @param apres
     *            billetage saisi (6 coupures)
     */
    public static String refus(boolean droit, boolean caisseFermee, int dejaFaites, String commentaire, int[] avant,
            int[] apres) {
        if (!droit) {
            return "Vous n'avez pas le droit de corriger un billetage.";
        }
        if (!caisseFermee) {
            return "Cette caisse n'est pas clôturée : son billetage n'existe pas encore.";
        }
        if (dejaFaites >= MAX_CORRECTIONS) {
            return "Ce billetage a déjà été corrigé " + MAX_CORRECTIONS + " fois : plus aucune correction possible.";
        }
        String c = commentaire == null ? "" : commentaire.trim();
        if (c.length() < COMMENTAIRE_MIN) {
            return "Le commentaire est obligatoire : indiquez la raison de la correction.";
        }
        if (c.length() > COMMENTAIRE_MAX) {
            return "Le commentaire ne doit pas dépasser " + COMMENTAIRE_MAX + " caractères.";
        }
        if (apres == null || apres.length != VALEURS.length) {
            return "Billetage incomplet.";
        }
        for (int n : apres) {
            if (n < 0) {
                return "Billetage invalide : les nombres de billets et le montant des pièces ne peuvent pas être"
                        + " négatifs.";
            }
        }
        try {
            total(apres);
        } catch (ArithmeticException e) {
            return "Billetage invalide : le total dépasse ce que la caisse peut enregistrer. Vérifiez les nombres"
                    + " de billets saisis.";
        }
        if (java.util.Arrays.equals(avant, apres)) {
            return "Aucun changement : le billetage saisi est identique au billetage actuel.";
        }
        return null;
    }
}
