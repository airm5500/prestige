package rest.service.impl;

import util.FunctionUtils;

/**
 * Plan du 17/12, point 9 : prix de vente d'une ligne de BL a l'entree en stock. Regle de report sur la fiche
 * (inchangee, reprise de CommandeServiceImpl.cloturerBonLivraison) et motif quand le prix du BL differe sans etre
 * reporte.
 */
public final class PrixVenteNonReporte {

    /** Prix du BL plus bas que celui de la fiche : la fiche garde le sien. */
    public static final String BL_PLUS_BAS = "BL_PLUS_BAS";
    /** Ecart de 30 entre le BL et la fiche (prix « tableau ») : la fiche garde le sien. */
    public static final String ECART_30 = "ECART_30";
    /** Produit marque « tableau » (int_T) : la fiche garde son prix. */
    public static final String TABLEAU = "TABLEAU";

    private PrixVenteNonReporte() {
    }

    /** Ligne « tableau » : produit marque int_T, ou ecart de 30 exactement entre le BL et la fiche. */
    public static boolean tableau(boolean marqueTableau, int prixBl, int prixFiche) {
        return marqueTableau || Math.abs(prixBl - prixFiche) == FunctionUtils.VALEUR_TABLEAU;
    }

    /**
     * Le prix du BL est reporte sur la fiche : prix modifie dans la commande, ou prix du BL plus haut sur une ligne qui
     * n'est pas « tableau ».
     */
    public static boolean reporte(boolean prixModifieEnCommande, boolean marqueTableau, int prixBl, int prixFiche) {
        return prixModifieEnCommande || (!tableau(marqueTableau, prixBl, prixFiche) && prixBl > prixFiche);
    }

    /** Motif du non-report, ou null quand le prix est reporte ou deja egal a celui de la fiche. */
    public static String motif(boolean prixModifieEnCommande, boolean marqueTableau, int prixBl, int prixFiche) {
        if (prixBl == prixFiche || reporte(prixModifieEnCommande, marqueTableau, prixBl, prixFiche)) {
            return null;
        }
        if (marqueTableau) {
            return TABLEAU;
        }
        if (Math.abs(prixBl - prixFiche) == FunctionUtils.VALEUR_TABLEAU) {
            return ECART_30;
        }
        return BL_PLUS_BAS;
    }

    /** Libelle affiche (ecran, PDF, export). */
    public static String libelle(String motif) {
        if (BL_PLUS_BAS.equals(motif)) {
            return "Prix BL plus bas";
        }
        if (ECART_30.equals(motif)) {
            return "Écart de 30 (tableau)";
        }
        if (TABLEAU.equals(motif)) {
            return "Produit tableau";
        }
        return motif == null ? "" : motif;
    }
}
