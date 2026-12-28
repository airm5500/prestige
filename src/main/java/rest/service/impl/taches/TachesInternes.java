package rest.service.impl.taches;

import java.util.Date;

/**
 * Plan du 14/12, point 9 : regles des taches internes creees a la vente (sans base, verifiees par
 * TachesInternesCoherenceTest).
 * <ul>
 * <li>trois types : boite ouverte a la validation (DECONDITIONNEMENT), prix change a la vente (PRIX_MODIFIE), vente
 * forcee sans stock (VENTE_STOCK_NUL) ;</li>
 * <li>une tache par type, vente et produit (reference) ;</li>
 * <li>statut montre : la vente non close (abandonnee, en cours) cache la tache, la vente annulee la montre « annulée »
 * ; seule une tache montree « en attente » se traite ;</li>
 * <li>retard : minutes ecoulees depuis la creation au moins egales au delai (parametre, 120 par defaut).</li>
 * </ul>
 */
public final class TachesInternes {

    public static final String DECONDITIONNEMENT = "DECONDITIONNEMENT";
    public static final String PRIX_MODIFIE = "PRIX_MODIFIE";
    public static final String VENTE_STOCK_NUL = "VENTE_STOCK_NUL";
    /** Demande du 28/12, point 6 : bon de livraison dont la TVA ne correspond pas a ses produits. */
    public static final String BL_TVA = "BL_TVA";
    /** Identifiant d'une tache BL : ce prefixe puis celui du bon ; elle se lit sur le bon, rien n'est duplique. */
    public static final String PREFIXE_BL_TVA = "TVA:";
    public static final String EN_ATTENTE = "EN_ATTENTE";
    public static final String FAITE = "FAITE";
    public static final String ANNULEE = "ANNULEE";
    public static final String TOUTES = "TOUTES";
    public static final int DELAI_DEFAUT_MIN = 120;
    /** Plafond du delai : 30 jours. */
    public static final int DELAI_MAX_MIN = 43200;

    private TachesInternes() {
    }

    public static boolean typeConnu(String type) {
        return DECONDITIONNEMENT.equals(type) || PRIX_MODIFIE.equals(type) || VENTE_STOCK_NUL.equals(type)
                || BL_TVA.equals(type);
    }

    /** Reference d'unicite d'une tache de vente : un seul signalement par type, vente et produit. */
    public static String reference(String venteId, String produitId) {
        return venteId + ":" + produitId;
    }

    /** Delai en minutes depuis la valeur du parametre : entier de 0 a 30 jours, sinon 120. */
    public static int delai(String valeur) {
        if (valeur == null) {
            return DELAI_DEFAUT_MIN;
        }
        try {
            int d = Integer.parseInt(valeur.trim());
            return d < 0 || d > DELAI_MAX_MIN ? DELAI_DEFAUT_MIN : d;
        } catch (NumberFormatException e) {
            return DELAI_DEFAUT_MIN;
        }
    }

    /** Vrai si la tache en attente a depasse le delai : minutes ecoulees au moins egales au delai. */
    public static boolean enRetard(Date creeLe, Date maintenant, int delaiMin) {
        if (creeLe == null || maintenant == null) {
            return false;
        }
        long ecoule = maintenant.getTime() - creeLe.getTime();
        return ecoule >= delaiMin * 60_000L;
    }

    /**
     * Boites ouvertes par le deconditionnement de la validation : stock de la boite avant moins apres, jamais negatif.
     */
    public static int boitesOuvertes(Integer boiteAvant, Integer boiteApres) {
        if (boiteAvant == null || boiteApres == null) {
            return 0;
        }
        return Math.max(0, boiteAvant - boiteApres);
    }

    /** Vente forcee : le stock disponible (apres le deconditionnement eventuel) ne couvre pas la quantite vendue. */
    public static boolean venteForcee(Integer stockAvant, Integer quantite) {
        return stockAvant != null && quantite != null && quantite > 0 && stockAvant < quantite;
    }

    /** Prix change a la vente : prix de la ligne different de celui de la fiche. */
    public static boolean prixModifie(Integer prixFiche, Integer prixVente) {
        return prixFiche != null && prixVente != null && prixFiche.intValue() != prixVente.intValue();
    }

    /** Le prix de la fiche n'est plus celui que l'utilisateur avait sous les yeux ; rien a comparer : faux. */
    public static boolean prixFicheChange(Integer vu, Integer actuel) {
        return vu != null && !vu.equals(actuel);
    }

    public static String messagePrixChange(Integer vu, Integer actuel) {
        return "Le prix de la fiche a changé entre-temps : " + (actuel == null ? "aucun prix" : actuel) + " au lieu de "
                + vu + ". Rien n'a été fait : choisissez de nouveau.";
    }

    /**
     * Statut montre : null si la vente n'est pas close (tache cachee), ANNULEE si la vente est annulee, sinon le statut
     * enregistre.
     */
    public static String statutMontre(String statut, boolean venteClose, boolean venteAnnulee) {
        if (venteAnnulee) {
            return ANNULEE;
        }
        if (!venteClose) {
            return null;
        }
        return statut;
    }

    /** Seule une tache montree « en attente » se traite. */
    public static boolean peutTraiter(String statutMontre) {
        return EN_ATTENTE.equals(statutMontre);
    }

    /** Filtre de statut de la liste : la valeur est connue ou vaut « toutes ». */
    public static String filtreStatut(String statut) {
        if (EN_ATTENTE.equals(statut) || FAITE.equals(statut) || ANNULEE.equals(statut)) {
            return statut;
        }
        return TOUTES;
    }

    /** Bon vise par l'identifiant d'une tache BL ; null pour une tache de vente. */
    public static String bonVise(String id) {
        return id != null && id.startsWith(PREFIXE_BL_TVA) && id.length() > PREFIXE_BL_TVA.length()
                ? id.substring(PREFIXE_BL_TVA.length()) : null;
    }

    /** Message d'une tache BL ; motif vide : encore a traiter. */
    public static String messageTva(String numero, String grossiste, long tva, long attendue, String motif) {
        String s = "TVA du BL " + numero + " (" + grossiste + ") : " + tva + " F saisis, " + attendue
                + " F d'après ses produits";
        return motif == null || motif.trim().isEmpty() ? s + " ; corriger le bon, ou garder cette TVA"
                : s + " ; TVA gardée : " + motif.trim();
    }

    /** Message redige par le systeme pour les charges de commande. */
    public static String message(String type, String libelle, int quantite, Integer ancienPrix, Integer nouveauPrix,
            Integer stockAvant, String detail, String caissiere, String venteRef) {
        String vente = " (vente " + (venteRef == null ? "" : venteRef) + ", " + caissiere + ")";
        if (DECONDITIONNEMENT.equals(type)) {
            return "Boîte ouverte à la caisse : " + quantite + " boîte" + (quantite > 1 ? "s" : "") + " de " + libelle
                    + (detail == null || detail.isEmpty() ? "" : " pour " + detail)
                    + " ; apporter une boîte de la réserve au rayon si besoin" + vente;
        }
        if (PRIX_MODIFIE.equals(type)) {
            return "Prix modifié à la vente : " + libelle + " vendu " + nouveauPrix + " au lieu de " + ancienPrix
                    + " (quantité " + quantite + ") ; garder ce prix ou laisser celui de la fiche" + vente;
        }
        return "Vente à stock nul : " + libelle + " vendu en quantité " + quantite + " avec un stock de "
                + (stockAvant == null ? 0 : stockAvant) + " ; vérifier le stock et la commande" + vente;
    }
}
