package rest.service.impl.annulation;

import java.util.ArrayList;
import java.util.List;
import org.apache.commons.lang3.StringUtils;

/**
 * Plan du 08/12, point 10 : regles pures de l'annulation d'un ajustement cloture ou d'un retour fournisseur valide par
 * le mouvement inverse. Sans base ni EJB : verifiees par {@code RegleAnnulationStockCoherenceTest} sur des milliers de
 * cas tires au hasard.
 *
 * <p>
 * Une annulation rend exactement ce que l'operation a fait, ligne par ligne, a l'emplacement ou elle l'a fait : le
 * stock apres l'annulation vaut le stock avant plus la quantite inverse, la somme des mouvements de l'operation et de
 * son inverse est nulle, et le stock ne devient jamais negatif. Elle est refusee tout entiere (rien n'est modifie) des
 * qu'une seule ligne ne peut pas etre inversee.
 * </p>
 */
public final class RegleAnnulationStock {

    public static final String AJUSTEMENT = "AJUSTEMENT";
    public static final String RETOUR_FRS = "RETOUR_FRS";

    public static final String TYPE_AJUSTEMENT_NEGATIF = "07";
    public static final String TYPE_AJUSTEMENT_POSITIF = "08";
    public static final String TYPE_RETOUR_FOURNISSEUR = "09";

    /** Longueur maximale du commentaire du motif (colonne commentaire). */
    public static final int COMMENTAIRE_MAX = 255;

    private RegleAnnulationStock() {
    }

    /**
     * Type du mouvement inverse : un ajustement negatif s'annule par un positif et inversement ; un retour reste 09.
     */
    public static String typeInverse(String type) {
        if (TYPE_AJUSTEMENT_NEGATIF.equals(type)) {
            return TYPE_AJUSTEMENT_POSITIF;
        }
        if (TYPE_AJUSTEMENT_POSITIF.equals(type)) {
            return TYPE_AJUSTEMENT_NEGATIF;
        }
        if (TYPE_RETOUR_FOURNISSEUR.equals(type)) {
            return TYPE_RETOUR_FOURNISSEUR;
        }
        throw new IllegalArgumentException("Type de mouvement non annulable : " + type);
    }

    /**
     * Effet de l'operation d'origine sur le stock, a partir de son mouvement : un ajustement porte sa quantite signee
     * (07 negative, 08 positive), un retour sort sa quantite (09 positive).
     */
    public static int effetSurStock(String type, int quantiteMouvement) {
        if (TYPE_RETOUR_FOURNISSEUR.equals(type)) {
            return -quantiteMouvement;
        }
        if (TYPE_AJUSTEMENT_NEGATIF.equals(type) || TYPE_AJUSTEMENT_POSITIF.equals(type)) {
            return quantiteMouvement;
        }
        throw new IllegalArgumentException("Type de mouvement non annulable : " + type);
    }

    /** Effet de l'annulation sur le stock : l'oppose exact de l'operation. */
    public static int effetInverse(String type, int quantiteMouvement) {
        return -effetSurStock(type, quantiteMouvement);
    }

    /**
     * Quantite ecrite sur le mouvement inverse, avec la convention de son type : ajustement inverse = effet signe ;
     * retour inverse = quantite retournee negative (la somme des retours du produit devient nette).
     */
    public static int quantiteMouvementInverse(String type, int quantiteMouvement) {
        if (TYPE_RETOUR_FOURNISSEUR.equals(type)) {
            return -quantiteMouvement;
        }
        return effetInverse(type, quantiteMouvement);
    }

    /** Stock apres l'annulation, ou null si elle le rendrait negatif (ligne refusee). */
    public static Integer stockApres(int stockActuel, String type, int quantiteMouvement) {
        long apres = (long) stockActuel + effetInverse(type, quantiteMouvement);
        return apres < 0 || apres > Integer.MAX_VALUE ? null : (int) apres;
    }

    /**
     * Indicateur lu en base (tinyint(1)) : le pilote le rend en Boolean ou en nombre selon la requete ; null = faux.
     */
    public static boolean vrai(Object indicateur) {
        if (indicateur instanceof Boolean) {
            return (Boolean) indicateur;
        }
        return indicateur instanceof Number && ((Number) indicateur).intValue() != 0;
    }

    /**
     * Repartition de la quantite rendue aux lots, dans l'ordre donne : chaque lot recoit au plus ce qui lui manque pour
     * revenir a sa quantite recue (jamais au-dela, jamais negatif) ; le reste, s'il n'a pas de place, n'est pas
     * reparti. Somme des parts = min(quantite, places libres).
     */
    public static int[] remiseAuxLots(int quantite, int[] courants, int[] recus) {
        int[] rendus = new int[courants.length];
        int reste = Math.max(0, quantite);
        for (int i = 0; i < courants.length && reste > 0; i++) {
            int place = Math.max(0, recus[i] - Math.max(0, courants[i]));
            rendus[i] = Math.min(reste, place);
            reste -= rendus[i];
        }
        return rendus;
    }

    /** Prefixe de la cle du mouvement inverse d'une ligne de retour. */
    public static final String PREFIXE_CLE_INVERSE = "ANNUL-";

    /**
     * Cle du mouvement inverse d'une ligne de retour. La cle des mouvements (hmvtproduit.pkey, 100 caracteres) est
     * unique dans la plupart des bases (pkey_unq) et la ligne porte deja le mouvement d'origine : la cle est prefixee,
     * comme pour les retours carnet (« RC- »). Elle reste lisible : prefixe + identifiant de la ligne.
     */
    public static String cleMouvementInverse(String ligneId) {
        if (StringUtils.isBlank(ligneId)) {
            throw new IllegalArgumentException("Ligne de retour sans identifiant");
        }
        return PREFIXE_CLE_INVERSE + ligneId;
    }

    /** Motif nettoye (null s'il manque) ; « Autre » exige un texte. */
    public static String commentaire(String brut) {
        String c = StringUtils.trimToNull(brut);
        return c == null ? null : StringUtils.left(c, COMMENTAIRE_MAX);
    }

    /** L'avoir du fournisseur est-il recu (reference, montant, date ou pointage sur le releve) ? */
    public static boolean avoirRecu(String referenceAvoir, Number montantAvoir, Object dateAvoir, Object datePointage) {
        return StringUtils.isNotBlank(referenceAvoir) || montantAvoir != null || dateAvoir != null
                || datePointage != null;
    }

    /** Le fournisseur a-t-il repondu (reponse saisie a la finalisation, ou bon de retour PharmaML) ? */
    public static boolean reponseFournisseur(String statutPharmaMl, long quantitesRepondues) {
        return "REPONDU".equalsIgnoreCase(StringUtils.trimToEmpty(statutPharmaMl)) || quantitesRepondues > 0;
    }

    /** Raisons qui interdisent d'annuler un retour, avant meme de regarder ses lignes (liste vide : autorise). */
    public static List<String> refusRetour(String statut, boolean dejaAnnule, boolean avoirRecu,
            boolean reponseFournisseur, boolean blRetire) {
        List<String> r = new ArrayList<>();
        if (dejaAnnule || "cancel".equals(statut)) {
            r.add("Ce retour a déjà été annulé : le stock a déjà été rendu.");
            return r;
        }
        if (!"enable".equals(statut)) {
            r.add("Seul un retour validé s'annule ; un retour en saisie, en attente ou refusé se supprime.");
            return r;
        }
        if (avoirRecu) {
            r.add("L'avoir du fournisseur est reçu pour ce retour : il ne s'annule plus. Régularisez avec le fournisseur"
                    + " puis faites un ajustement si le stock doit changer.");
        }
        if (reponseFournisseur) {
            r.add("Le fournisseur a déjà répondu à ce retour : il ne s'annule plus. Régularisez avec le fournisseur"
                    + " puis faites un ajustement si le stock doit changer.");
        }
        if (blRetire) {
            r.add("Retour complet du BL : le BL a été retiré des achats ; cette annulation se fait à la main"
                    + " (nouveau BL ou ajustement).");
        }
        return r;
    }

    /** Raisons qui interdisent d'annuler un ajustement, avant ses lignes (liste vide : autorise). */
    public static List<String> refusAjustement(String statut, boolean dejaAnnule, boolean estUneAnnulation) {
        List<String> r = new ArrayList<>();
        if (estUneAnnulation) {
            r.add("Cet ajustement est lui-même une annulation : il ne s'annule pas.");
        } else if (dejaAnnule) {
            r.add("Cet ajustement a déjà été annulé : le stock a déjà été rendu.");
        } else if (!"enable".equals(statut)) {
            r.add("Seul un ajustement clôturé s'annule ; un ajustement en cours se supprime.");
        }
        return r;
    }

    /** Message de refus d'une ligne : un inventaire a ete cloture apres l'operation. */
    public static String refusInventaire(String produit, String dateInventaire) {
        return produit + " : inventorié le " + dateInventaire
                + " après l'opération ; l'annulation fausserait le stock compté. Corrigez à la main (ajustement).";
    }

    /** Message de refus d'une ligne : le stock ne suffit plus pour retirer ce que l'operation avait ajoute. */
    public static String refusStock(String produit, int stockActuel, int retrait) {
        return produit + " : " + stockActuel + " en stock, il faudrait en retirer " + retrait + ".";
    }

    /** Message complet d'un refus (rien n'a ete modifie). */
    public static String message(List<String> raisons) {
        if (raisons.size() == 1) {
            return raisons.get(0) + " Rien n'a été modifié.";
        }
        /* texte brut : les ecrans l'affichent ligne a ligne (jamais comme du HTML) */
        return "Annulation refusée, rien n'a été modifié :\n- " + String.join("\n- ", raisons);
    }
}
