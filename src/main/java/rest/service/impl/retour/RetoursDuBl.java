package rest.service.impl.retour;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.persistence.EntityManager;
import rest.service.impl.RetourEtats;

/**
 * Demande du 30/12 : un BL entre en stock dont des boites sont deja parties en retour fournisseur ne s'annule plus en
 * entier. L'annulation ressort toute la quantite recue : les boites deja retournees sortaient deux fois du stock.
 * <p>
 * Comptent les memes retours que dans le plafond d'une ligne de BL ({@link RetourEtats#compteDansPlafond}) : valides,
 * ou en attente de validation. Un retour en saisie, refuse, abandonne ou annule (stock rendu) n'empeche rien, ni le
 * retour des manquants (boites jamais recues).
 */
public final class RetoursDuBl {

    private static final int PAQUET = 500;

    /** Un retour engage sur un BL. */
    public static final class Engage {

        final String reference;
        final String statut;
        final String jour;
        final int boites;

        public Engage(String reference, String statut, String jour, int boites) {
            this.reference = reference;
            this.statut = statut;
            this.jour = jour;
            this.boites = boites;
        }
    }

    /*
     * Le BL d'une boite retournee est celui de sa ligne ; les anciens retours, sans lien vers la ligne, ont celui de
     * leur en-tete.
     */
    private static final String FILTRE = " AND r.str_STATUT IN (?2, ?3) AND COALESCE(r.bool_SANS_SORTIE_STOCK, 0) = 0"
            + " AND d.int_NUMBER_RETURN > 0";
    private static final String COLONNES = " AS bl, r.lg_RETOUR_FRS_ID AS id, r.str_REF_RETOUR_FRS AS ref,"
            + " r.str_STATUT AS statut, r.dt_CREATED AS cree, d.int_NUMBER_RETURN AS qte";
    private static final String SQL = "SELECT t.bl, t.ref, t.statut, DATE_FORMAT(t.cree, '%d/%m/%Y'), SUM(t.qte) FROM ("
            + "SELECT b.lg_BON_LIVRAISON_ID" + COLONNES + " FROM t_bon_livraison_detail b"
            + " JOIN t_retour_fournisseur_detail d ON d.bonLivraisonDetail_id = b.lg_BON_LIVRAISON_DETAIL"
            + " JOIN t_retour_fournisseur r ON r.lg_RETOUR_FRS_ID = d.lg_RETOUR_FRS_ID"
            + " WHERE b.lg_BON_LIVRAISON_ID IN (?1)" + FILTRE + " UNION ALL SELECT r.lg_BON_LIVRAISON_ID" + COLONNES
            + " FROM t_retour_fournisseur r"
            + " JOIN t_retour_fournisseur_detail d ON d.lg_RETOUR_FRS_ID = r.lg_RETOUR_FRS_ID"
            + " WHERE r.lg_BON_LIVRAISON_ID IN (?1) AND d.bonLivraisonDetail_id IS NULL" + FILTRE
            + ") t GROUP BY t.bl, t.id, t.ref, t.statut, t.cree ORDER BY t.cree, t.id";

    private RetoursDuBl() {
    }

    /** Refus de l'annulation complete, par BL ; un BL absent de la reponse peut etre annule. */
    @SuppressWarnings("unchecked")
    public static Map<String, String> refus(EntityManager em, Collection<String> blIds) {
        List<String> ids = new ArrayList<>(blIds);
        Map<String, List<Engage>> parBl = new HashMap<>();
        for (int i = 0; i < ids.size(); i += PAQUET) {
            List<Object[]> l = em.createNativeQuery(SQL)
                    .setParameter(1, ids.subList(i, Math.min(ids.size(), i + PAQUET)))
                    .setParameter(2, RetourEtats.VALIDE).setParameter(3, RetourEtats.EN_ATTENTE).getResultList();
            for (Object[] o : l) {
                parBl.computeIfAbsent(String.valueOf(o[0]), k -> new ArrayList<>())
                        .add(new Engage(o[1] == null ? "" : String.valueOf(o[1]), String.valueOf(o[2]),
                                o[3] == null ? "" : String.valueOf(o[3]), ((Number) o[4]).intValue()));
            }
        }
        Map<String, String> messages = new HashMap<>();
        parBl.forEach((bl, retours) -> messages.put(bl, message(retours)));
        return messages;
    }

    /**
     * Meme question au moment d'annuler. A appeler en tout premier dans la transaction : le BL (comme avant), puis ses
     * lignes sont verrouilles, comme le font la mise en attente et la validation d'un retour, avant toute lecture
     * ordinaire ; un retour valide au meme instant sur un autre poste est donc vu, ou attend la fin de l'annulation.
     */
    public static String refusAnnulation(EntityManager em, String blId) {
        em.createNativeQuery(
                "SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = ?1 FOR UPDATE")
                .setParameter(1, blId).getResultList();
        em.createNativeQuery("SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = ?1"
                + " ORDER BY lg_BON_LIVRAISON_DETAIL FOR UPDATE").setParameter(1, blId).getResultList();
        /* un seul BL demande : la base ignore la casse de l'identifiant, sa reponse n'est pas comparee a blId */
        return refus(em, List.of(blId)).values().stream().findFirst().orElse(null);
    }

    /** Texte affiche (infobulle, message du refus) ; null sans retour engage. */
    public static String message(List<Engage> retours) {
        int sorties = 0;
        int attente = 0;
        List<String> noms = new ArrayList<>();
        for (Engage e : retours) {
            if (!RetourEtats.compteDansPlafond(e.statut) || e.boites <= 0) {
                continue;
            }
            boolean valide = RetourEtats.VALIDE.equals(e.statut);
            sorties += valide ? e.boites : 0;
            attente += valide ? 0 : e.boites;
            noms.add(e.reference + (e.jour.isEmpty() ? "" : " du " + e.jour));
        }
        if (noms.isEmpty()) {
            return null;
        }
        List<String> faits = new ArrayList<>();
        if (sorties > 0) {
            faits.add(sorties + " boîte(s) déjà retournée(s) au fournisseur");
        }
        if (attente > 0) {
            faits.add(attente + " boîte(s) sur un retour en attente de validation");
        }
        return "Ce BL ne peut pas être annulé : " + String.join(", ", faits) + " (retour " + String.join(", ", noms)
                + "). Pour rendre le reste, utilisez « Retour fournisseur ».";
    }
}
