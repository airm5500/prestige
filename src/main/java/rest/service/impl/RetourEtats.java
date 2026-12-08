package rest.service.impl;

import java.util.UUID;
import javax.persistence.EntityManager;
import org.apache.commons.lang3.StringUtils;

/**
 * Transmission du 07/11 : etats d'un retour fournisseur et transitions permises. Regles pures (verifiees par
 * {@code RetourEtatsCoherenceTest}) et trace de l'historique.
 *
 * <pre>
 * is_Process --mettre en attente--> is_Waiting --valider--> enable (seule sortie de stock)
 *                                   is_Waiting --refuser--> is_Refused --remettre en attente--> is_Waiting
 *                                                           is_Refused --abandonner--> is_Abandoned
 * </pre>
 */
public final class RetourEtats {

    public static final String SAISIE = "is_Process";
    public static final String EN_ATTENTE = "is_Waiting";
    public static final String REFUSE = "is_Refused";
    public static final String ABANDONNE = "is_Abandoned";
    public static final String VALIDE = "enable";
    /** Plan du 08/12, point 10 : retour valide puis annule, stock rendu par le mouvement inverse. */
    public static final String ANNULE = "cancel";

    public static final String MISE_EN_ATTENTE = "MISE_EN_ATTENTE";
    public static final String REFUS = "REFUS";
    public static final String REMISE_EN_ATTENTE = "REMISE_EN_ATTENTE";
    public static final String ABANDON = "ABANDON";
    public static final String VALIDATION = "VALIDATION";
    public static final String ANNULATION = "ANNULATION";

    /** Longueur maximale du motif de refus (colonne str_MOTIF_REFUS). */
    public static final int MOTIF_MAX = 500;

    private RetourEtats() {
    }

    /** Validation (sortie du stock) : en saisie ou en attente, comme avant ; jamais un retour refuse ou abandonne. */
    public static boolean peutValider(String statut) {
        return SAISIE.equals(statut) || EN_ATTENTE.equals(statut);
    }

    public static boolean peutRefuser(String statut) {
        return EN_ATTENTE.equals(statut);
    }

    public static boolean peutRemettreEnAttente(String statut) {
        return REFUSE.equals(statut);
    }

    public static boolean peutAbandonner(String statut) {
        return REFUSE.equals(statut);
    }

    /**
     * Lignes (ajout, quantite, suppression) : modifiables tant que le retour n'est ni valide (le stock est deja sorti)
     * ni abandonne (clos sans suite). En saisie, en attente et refuse (correction) : comme avant.
     */
    public static boolean peutModifierLignes(String statut) {
        return !VALIDE.equals(statut) && !ABANDONNE.equals(statut) && !ANNULE.equals(statut);
    }

    /** Un retour refuse est corrige par son auteur, ou par un profil qui a le droit de validation (choix 1). */
    public static boolean peutCorriger(String utilisateurId, String auteurId, String auteurAttenteId,
            boolean valideur) {
        return valideur || (StringUtils.isNotBlank(utilisateurId)
                && (utilisateurId.equals(auteurId) || utilisateurId.equals(auteurAttenteId)));
    }

    /** Motif nettoye, ou null s'il est vide (le refus exige un motif). */
    public static String motif(String brut) {
        String m = StringUtils.trimToNull(brut);
        return m == null ? null : StringUtils.left(m, MOTIF_MAX);
    }

    /** Libelle de l'etat, tel que la liste le montre. */
    public static String libelle(String statut) {
        if (EN_ATTENTE.equals(statut)) {
            return "En attente de validation";
        }
        if (REFUSE.equals(statut)) {
            return "Refusé";
        }
        if (ABANDONNE.equals(statut)) {
            return "Abandonné";
        }
        if (SAISIE.equals(statut)) {
            return "En saisie";
        }
        if (ANNULE.equals(statut)) {
            return "Annulé";
        }
        return VALIDE.equals(statut) ? "Validé" : StringUtils.defaultString(statut);
    }

    /**
     * Partie 2 de la demande 59 : auteur de l'etat actuel, le meme dans la liste, l'infobulle, le tableau de bord,
     * l'export Excel et la reponse mobile. Refuse : le valideur qui a refuse ; en attente : qui l'a mis (ou remis) en
     * attente ; abandonne : qui l'a abandonne (historique) ; valide : qui l'a valide (historique). A defaut,
     * l'operateur du retour.
     */
    public static String auteur(String statut, String refusPar, String attentePar, String abandonPar, String validePar,
            String operateur) {
        return auteur(statut, refusPar, attentePar, abandonPar, validePar, null, operateur);
    }

    /** Plan du 08/12, point 10 : annule, l'auteur est celui qui a annule (historique). */
    public static String auteur(String statut, String refusPar, String attentePar, String abandonPar, String validePar,
            String annulePar, String operateur) {
        String a = null;
        if (REFUSE.equals(statut)) {
            a = refusPar;
        } else if (EN_ATTENTE.equals(statut)) {
            a = attentePar;
        } else if (ABANDONNE.equals(statut)) {
            a = abandonPar;
        } else if (VALIDE.equals(statut)) {
            a = validePar;
        } else if (ANNULE.equals(statut)) {
            a = annulePar;
        }
        return StringUtils.isNotBlank(a) ? a.trim() : StringUtils.trimToEmpty(operateur);
    }

    /** Une ligne d'historique, dans la transaction en cours. */
    public static void tracer(EntityManager em, String retourId, String action, String motif, String userId) {
        em.createNativeQuery("INSERT INTO t_retour_fournisseur_historique (id, lg_RETOUR_FRS_ID, action, motif,"
                + " lg_USER_ID, dt_ACTION) VALUES (?1, ?2, ?3, ?4, ?5, NOW())")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, retourId).setParameter(3, action)
                .setParameter(4, motif).setParameter(5, userId).executeUpdate();
    }
}
