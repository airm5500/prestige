package rest.service.impl.details;

/**
 * Gestion des details, lot 1 (04/12/2026) : seuil de suggestion de deconditionnement, en unites de detail, porte par la
 * fiche du produit detail (colonne int_SEUILDETAIL, jusqu'ici inutilisee).
 * <p>
 * 0 (ou une fiche jamais renseignee) : suggestion desactivee. Un entier de 1 a {@link #MAX} : seuil actif. Negatif,
 * decimal, texte, ou au-dela de la borne : refuse, rien n'est ecrit. Distinct du seuil de reapprovisionnement aupres du
 * grossiste.
 */
public final class SeuilDetail {

    /** Borne haute retenue le 04/12 (proposition Q10 de l'analyse). */
    public static final int MAX = 100_000;
    /** Libelle de l'ecran, du journal de la fiche et de la liste des produits detailles. */
    public static final String LIBELLE = "Seuil de suggestion détail";
    /** Affichage d'un seuil nul : la suggestion est desactivee. */
    public static final String DESACTIVE = "0 — Suggestion désactivée";

    private SeuilDetail() {
    }

    /**
     * Motif du refus d'une saisie, ou {@code null} si elle est acceptable. Une saisie absente ou vide est acceptable :
     * le seuil n'est alors pas modifie.
     */
    public static String refus(String saisie) {
        if (saisie == null || saisie.trim().isEmpty()) {
            return null;
        }
        String s = saisie.trim();
        if (!s.matches("[0-9]{1,9}")) {
            return LIBELLE + " : un nombre entier d'unités, sans signe ni décimale (0 désactive la suggestion).";
        }
        if (Integer.parseInt(s) > MAX) {
            return LIBELLE + " : au plus " + MAX + " unités.";
        }
        return null;
    }

    /** Valeur d'une saisie acceptee ({@link #refus} nul), ou {@code null} si la saisie est absente ou vide. */
    public static Integer lire(String saisie) {
        if (saisie == null || saisie.trim().isEmpty() || refus(saisie) != null) {
            return null;
        }
        return Integer.valueOf(saisie.trim());
    }

    /** Seuil effectif d'une fiche : une valeur jamais renseignee (NULL) vaut 0, suggestion desactivee. */
    public static int valeur(Integer stocke) {
        return stocke == null || stocke < 0 ? 0 : stocke;
    }

    /** Seuil tel qu'il s'affiche (fiche, liste, journal de la fiche) : « 0 — Suggestion désactivée » ou le nombre. */
    public static String affichage(Integer stocke) {
        int v = valeur(stocke);
        return v == 0 ? DESACTIVE : String.valueOf(v);
    }
}
