package rest.service.impl;

/**
 * Plan du 14/12, point 3 : stock compare par l'etat de stock (« Stock comparé » : rayon ou reserve) et quantite
 * pre-alimentee de la suggestion creee depuis la recherche. Regles pures, verifiees par CibleStockEtatCoherenceTest.
 */
public final class CibleStockEtat {

    public static final String RAYON = "RAYON";
    public static final String RESERVE = "RESERVE";

    private CibleStockEtat() {
    }

    /** Seul « RESERVE » choisit la reserve ; tout le reste (vide, null, inconnu) garde le rayon, comme avant. */
    public static String lire(String valeur) {
        return valeur != null && RESERVE.equalsIgnoreCase(valeur.trim()) ? RESERVE : RAYON;
    }

    public static boolean reserve(String valeur) {
        return RESERVE.equals(lire(valeur));
    }

    /**
     * Quantite pre-alimentee d'une ligne de suggestion (modifiable ensuite). Rayon : regle historique, seuil de reappro
     * - stock rayon. Reserve : seuil reserve - stock reserve. Jamais moins de 1.
     */
    public static int quantiteSuggeree(String cible, Integer seuilMin, Integer seuilReserve, int rayon, int reserve) {
        if (reserve(cible)) {
            return Math.max(1, (seuilReserve != null ? seuilReserve : 0) - Math.max(0, reserve));
        }
        return Math.max(1, (seuilMin != null ? seuilMin : 0) - rayon);
    }

    /** Comparaison de l'ecran (memes codes que la liste « Filtre stock ») ; operateur vide ou inconnu : tout passe. */
    public static boolean retenu(String operateur, int valeur, int stock, Integer seuil) {
        if (operateur == null) {
            return true;
        }
        switch (operateur) {
        case "LESS":
            return stock < valeur;
        case "MORE":
            return stock > valeur;
        case "EQUAL":
            return stock == valeur;
        case "LESSOREQUAL":
            return stock <= valeur;
        case "MOREOREQUAL":
            return stock >= valeur;
        case "SEUIL":
            return stock <= (seuil != null ? seuil : 0);
        default:
            return true;
        }
    }

    /** Rappel du critere dans les editions. */
    public static String libelle(String cible) {
        return reserve(cible) ? "Stock comparé : réserve" : "Stock comparé : rayon";
    }
}
