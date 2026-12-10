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
 * is_Process --ecran quitte sans mise en attente ni validation--> retire de la base (10/12)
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

    public static final String MISE_EN_ATTENTE = "MISE_EN_ATTENTE";
    public static final String REFUS = "REFUS";
    public static final String REMISE_EN_ATTENTE = "REMISE_EN_ATTENTE";
    public static final String ABANDON = "ABANDON";
    public static final String VALIDATION = "VALIDATION";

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
        return !VALIDE.equals(statut) && !ABANDONNE.equals(statut);
    }

    /** Un retour refuse est corrige par son auteur, ou par un profil qui a le droit de validation (choix 1). */
    public static boolean peutCorriger(String utilisateurId, String auteurId, String auteurAttenteId,
            boolean valideur) {
        return valideur || (StringUtils.isNotBlank(utilisateurId)
                && (utilisateurId.equals(auteurId) || utilisateurId.equals(auteurAttenteId)));
    }

    /**
     * Retour du 10/12 : seules les boites sorties du stock (retour valide) ou engagees (retour en attente de
     * validation) comptent dans le plafond d'une ligne de BL. Un retour seulement commence (en saisie), refuse ou
     * abandonne ne reserve rien : un essai non valide n'est pas un retour fait.
     */
    public static boolean compteDansPlafond(String statut) {
        return VALIDE.equals(statut) || EN_ATTENTE.equals(statut);
    }

    /** Depassement : des boites sont deja sur d'autres retours qui comptent, et le total passe la quantite recue. */
    public static boolean depasse(int quantite, int ailleurs, int recue) {
        return ailleurs > 0 && ailleurs + quantite > recue;
    }

    public static String messagePlafond(int quantite, int recue, int ailleurs) {
        return "Quantité à retourner (" + quantite + ") supérieure à ce qui reste à retourner sur ce BL : " + recue
                + " reçue(s), " + ailleurs + " déjà sur d'autres retours validés ou en attente de validation.";
    }

    /**
     * Une saisie se retire de la base tant qu'elle n'a engage personne : en saisie, jamais mise en attente, jamais
     * envoyee au grossiste (PharmaML), et pas un retour des manquants (cree par la reception).
     */
    public static boolean saisieRetirable(String statut, boolean miseEnAttente, String envoiPharmaMl,
            boolean sansSortieStock) {
        return SAISIE.equals(statut) && !miseEnAttente && StringUtils.isBlank(envoiPharmaMl) && !sansSortieStock;
    }

    /**
     * Plafond reverifie quand le retour s'engage (mise en attente, remise en attente, validation) : entre la saisie et
     * ce moment, un autre retour de la meme ligne de BL a pu etre mis en attente ou valide. Les lignes de BL du retour
     * sont verrouillees jusqu'a la fin de la transaction. Rend le message du premier depassement, ou null.
     */
    @SuppressWarnings("unchecked")
    public static String depassement(EntityManager em, String retourId) {
        em.createNativeQuery("SELECT b.lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail b"
                + " WHERE b.lg_BON_LIVRAISON_DETAIL IN (SELECT d.bonLivraisonDetail_id"
                + " FROM t_retour_fournisseur_detail d WHERE d.lg_RETOUR_FRS_ID = ?1)"
                + " ORDER BY b.lg_BON_LIVRAISON_DETAIL FOR UPDATE").setParameter(1, retourId).getResultList();
        java.util.List<Object[]> lignes = em
                .createNativeQuery("SELECT f.str_NAME, COALESCE(b.int_QTE_RECUE, 0),"
                        + " SUM(COALESCE(d.int_NUMBER_RETURN, 0)), (SELECT COALESCE(SUM(d2.int_NUMBER_RETURN), 0)"
                        + " FROM t_retour_fournisseur_detail d2 JOIN t_retour_fournisseur r2"
                        + " ON r2.lg_RETOUR_FRS_ID = d2.lg_RETOUR_FRS_ID"
                        + " WHERE d2.bonLivraisonDetail_id = b.lg_BON_LIVRAISON_DETAIL AND r2.lg_RETOUR_FRS_ID <> ?1"
                        + " AND r2.str_STATUT IN ('" + VALIDE + "', '" + EN_ATTENTE + "'))"
                        + " FROM t_retour_fournisseur_detail d JOIN t_bon_livraison_detail b"
                        + " ON b.lg_BON_LIVRAISON_DETAIL = d.bonLivraisonDetail_id"
                        + " LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_RETOUR_FRS_ID = ?1"
                        + " GROUP BY b.lg_BON_LIVRAISON_DETAIL, f.str_NAME, b.int_QTE_RECUE ORDER BY f.str_NAME")
                .setParameter(1, retourId).getResultList();
        for (Object[] l : lignes) {
            int recue = ((Number) l[1]).intValue(), ici = ((Number) l[2]).intValue(),
                    ailleurs = ((Number) l[3]).intValue();
            if (depasse(ici, ailleurs, recue)) {
                return StringUtils.defaultString(l[0] == null ? null : String.valueOf(l[0])) + " : "
                        + messagePlafond(ici, recue, ailleurs);
            }
        }
        return null;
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
        String a = null;
        if (REFUSE.equals(statut)) {
            a = refusPar;
        } else if (EN_ATTENTE.equals(statut)) {
            a = attentePar;
        } else if (ABANDONNE.equals(statut)) {
            a = abandonPar;
        } else if (VALIDE.equals(statut)) {
            a = validePar;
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
