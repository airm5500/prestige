package rest.service.impl.retour;

/**
 * Retour fournisseur (28/12) : d'ou sortent les boites retournees, rayon d'abord, reserve ensuite. Regles pures,
 * reprises a l'identique par l'ecran (RetourFournisseurFenetre.js).
 */
public final class RepartitionRetour {

    private RepartitionRetour() {
    }

    /** Part proposee pour la reserve : ce que le rayon ne peut pas donner, sans depasser la reserve. */
    public static int reserveProposee(int quantite, int rayon, int reserve) {
        return Math.max(0, Math.min(Math.max(0, reserve), quantite - Math.max(0, rayon)));
    }

    /** Boites qu'on peut encore retourner : non retournees ailleurs, et presentes au rayon ou en reserve. */
    public static int maximum(int recue, int dejaRetournee, int rayon, int reserve) {
        return Math.max(0, Math.min(recue - dejaRetournee, Math.max(0, rayon) + Math.max(0, reserve)));
    }

    /**
     * Part de la reserve quand moins de boites sortent que demande (quantite corrigee, ou acceptee par le grossiste) :
     * celles du rayon partent d'abord.
     */
    public static int reserveApresReduction(int demandee, int reserve, int sortie) {
        int duRayon = demandee - borner(reserve, demandee);
        return Math.max(0, Math.min(sortie, demandee) - duRayon);
    }

    /** Part de la reserve ramenee entre 0 et la quantite. */
    public static int borner(Integer reserve, int quantite) {
        return reserve == null ? 0 : Math.max(0, Math.min(reserve, Math.max(0, quantite)));
    }

    /**
     * Stock insuffisant pour un produit, toutes ses lignes reunies ; null si tout peut sortir.
     *
     * @param duRayon
     *            boites prises au rayon
     * @param deLaReserve
     *            boites prises en reserve
     */
    public static String manque(int duRayon, int deLaReserve, int rayon, int reserve) {
        if (deLaReserve <= 0) {
            return duRayon > rayon ? rayon + " en stock, " + duRayon + " à retourner" : null;
        }
        if (duRayon > 0 && duRayon > rayon) {
            return rayon + " au rayon, " + duRayon + " à y prendre";
        }
        return deLaReserve > reserve ? reserve + " en réserve, " + deLaReserve + " à y prendre" : null;
    }
}
