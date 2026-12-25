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

    /** Boites qui s'engagent pour une ligne : la quantite acceptee par le grossiste (PharmaML) si elle est moindre. */
    public static int quantiteEngagee(int demandee, Integer acceptee) {
        return acceptee != null && acceptee < demandee ? Math.max(0, acceptee) : demandee;
    }

    /**
     * Verrou des lignes de BL d'un retour (et de ses propres lignes) jusqu'a la fin de la transaction. A prendre AVANT
     * toute lecture ordinaire de la transaction : sous REPEATABLE READ, la premiere lecture ordinaire fige ce que la
     * transaction voit ; prise apres, elle ne verrait pas le retour qu'un autre poste vient d'engager pendant l'attente
     * du verrou, et deux retours passeraient ensemble le plafond. Jointure (pas de sous-requete) : lecture
     * verrouillante de bout en bout.
     */
    public static void verrouillerLignesBl(EntityManager em, String retourId) {
        em.createNativeQuery("SELECT b.lg_BON_LIVRAISON_DETAIL FROM t_retour_fournisseur_detail d"
                + " JOIN t_bon_livraison_detail b ON b.lg_BON_LIVRAISON_DETAIL = d.bonLivraisonDetail_id"
                + " WHERE d.lg_RETOUR_FRS_ID = ?1 ORDER BY b.lg_BON_LIVRAISON_DETAIL FOR UPDATE")
                .setParameter(1, retourId).getResultList();
    }

    /**
     * Boites d'une ligne de BL deja sur d'AUTRES retours qui comptent (valides ou en attente). Les retours des
     * manquants (sans sortie de stock) n'entrent pas : leurs boites n'ont jamais ete recues, elles ne prennent rien sur
     * la quantite recue.
     */
    public static int ailleurs(EntityManager em, String ligneBlId, String retourId) {
        Object n = em
                .createNativeQuery("SELECT COALESCE(SUM(d.int_NUMBER_RETURN), 0)"
                        + " FROM t_retour_fournisseur_detail d JOIN t_retour_fournisseur r"
                        + " ON r.lg_RETOUR_FRS_ID = d.lg_RETOUR_FRS_ID WHERE d.bonLivraisonDetail_id = ?1"
                        + " AND r.lg_RETOUR_FRS_ID <> ?2 AND r.str_STATUT IN (?3, ?4) AND r.bool_SANS_SORTIE_STOCK = 0")
                .setParameter(1, ligneBlId).setParameter(2, StringUtils.defaultString(retourId)).setParameter(3, VALIDE)
                .setParameter(4, EN_ATTENTE).getSingleResult();
        return n == null ? 0 : ((Number) n).intValue();
    }

    /**
     * Plafond reverifie quand le retour s'engage (mise en attente, remise en attente, validation) : entre la saisie et
     * ce moment, un autre retour de la meme ligne de BL a pu etre mis en attente ou valide. L'appelant a pris
     * {@link #verrouillerLignesBl} en debut de transaction. Rend le message du premier depassement, ou null.
     *
     * @param acceptees
     *            quantites acceptees par le grossiste, par ligne de retour (validation) ; null : quantites saisies
     */
    @SuppressWarnings("unchecked")
    public static String depassement(EntityManager em, String retourId, java.util.Map<String, Integer> acceptees) {
        java.util.List<Object[]> lignes = em.createNativeQuery("SELECT d.lg_RETOUR_FRS_DETAIL,"
                + " b.lg_BON_LIVRAISON_DETAIL, COALESCE(d.int_NUMBER_RETURN, 0), COALESCE(b.int_QTE_RECUE, 0),"
                + " f.str_NAME FROM t_retour_fournisseur_detail d JOIN t_bon_livraison_detail b"
                + " ON b.lg_BON_LIVRAISON_DETAIL = d.bonLivraisonDetail_id"
                + " LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_RETOUR_FRS_ID = ?1"
                + " ORDER BY f.str_NAME, b.lg_BON_LIVRAISON_DETAIL").setParameter(1, retourId).getResultList();
        java.util.Map<String, Object[]> parLigneBl = new java.util.LinkedHashMap<>();
        for (Object[] l : lignes) {
            int qte = quantiteEngagee(((Number) l[2]).intValue(),
                    acceptees == null ? null : acceptees.get(String.valueOf(l[0])));
            Object[] t = parLigneBl.computeIfAbsent(String.valueOf(l[1]),
                    k -> new Object[] { 0, ((Number) l[3]).intValue(), l[4] == null ? "" : String.valueOf(l[4]) });
            t[0] = (Integer) t[0] + qte;
        }
        for (java.util.Map.Entry<String, Object[]> e : parLigneBl.entrySet()) {
            int ici = (Integer) e.getValue()[0], recue = (Integer) e.getValue()[1];
            if (ici == 0) {
                continue;
            }
            int deja = ailleurs(em, e.getKey(), retourId);
            if (depasse(ici, deja, recue)) {
                return e.getValue()[2] + " : " + messagePlafond(ici, recue, deja);
            }
            String nonFacturees = rest.service.impl.achats.LivreNonFactureService.refusRetour(em, e.getKey(), recue,
                    ici, deja);
            if (nonFacturees != null) {
                return e.getValue()[2] + " : " + nonFacturees;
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
