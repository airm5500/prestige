/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import rest.service.RefusMetier;

import commonTasks.dto.ErpAvoir;
import commonTasks.dto.RetourDetailsDTO;
import commonTasks.dto.RetourFournisseurDTO;
import dal.MvtTransaction;
import dal.TBonLivraison;
import dal.TBonLivraisonDetail;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TGrossiste;
import dal.TMotifRetour;
import dal.TRetourFournisseur;
import dal.TRetourFournisseurDetail;
import dal.TUser;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.TemporalType;
import javax.persistence.TypedQuery;
import org.apache.commons.lang3.StringUtils;
import rest.service.MvtProduitService;
import rest.service.RetourFournisseurService;
import rest.service.SessionHelperService;
import rest.service.dto.UpdateRetourDTO;
import rest.service.dto.UpdateRetourItemDTO;
import rest.service.impl.retour.RepartitionRetour;
import util.Constant;
import util.DateConverter;

/**
 *
 * @author koben
 */
@Stateless
public class RetourFournisseurServiceImpl implements RetourFournisseurService {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private MvtProduitService mvtProduitService;
    @EJB
    private SessionHelperService sessionHelperService;
    @EJB
    private RetourAttenteService retourAttente;

    public EntityManager getEntityManager() {
        return em;
    }

    @Override
    public List<RetourDetailsDTO> loadDetailRetourFournisseur(String retourId) {
        TypedQuery<TRetourFournisseurDetail> q = getEntityManager().createQuery(
                "SELECT o FROM TRetourFournisseurDetail o WHERE o.lgRETOURFRSID.lgRETOURFRSID=?1 ORDER BY o.dtCREATED DESC",
                TRetourFournisseurDetail.class);
        q.setParameter(1, retourId);
        return q.getResultList().stream().map(RetourDetailsDTO::new).collect(Collectors.toList());
    }

    private TRetourFournisseur create(RetourFournisseurDTO params) {
        params.setUser(sessionHelperService.getCurrentUser());
        if (params.getItems() == null || params.getItems().isEmpty()) {
            // 09/11 : avant, erreur technique (get(0) sur une liste vide)
            throw new RefusMetier("Aucune ligne à retourner.");
        }
        TBonLivraison bonLivraison = bonVise(params);
        boolean ancienAppel = StringUtils.isBlank(params.getBlId()) && StringUtils.isBlank(params.getLgGROSSISTEID());
        TRetourFournisseurDetail item = newItem(params.getItems().get(0), bonLivraison,
                params.getUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), 0, ancienAppel);
        if (item == null) {
            return null;
        }
        TRetourFournisseur fournisseur = createRetourFournisseur(params.getUser(), params.getStrCOMMENTAIRE(),
                params.getStrREPONSEFRS(), bonLivraison);
        getEntityManager().persist(fournisseur);
        item.setLgRETOURFRSID(fournisseur);
        getEntityManager().persist(item);
        /*
         * 09/11 : les lignes suivantes (client mobile) etaient ignorees sans message. Elles suivent les regles de
         * add-item (meme produit et meme motif : quantites ajoutees ; autre motif : nouvelle ligne ; plafond du recu ;
         * stock). Une seule refusee : RefusMetier annule la transaction, rien n'est cree.
         */
        for (int i = 1; i < params.getItems().size(); i++) {
            getEntityManager().flush();
            RetourDetailsDTO suivante = params.getItems().get(i);
            suivante.setLgRETOURFRSID(fournisseur.getLgRETOURFRSID());
            if (addItem(suivante) == null) {
                throw new RefusMetier(
                        "Ligne " + (i + 1) + " : quantité à retourner supérieure à la quantité reçue sur ce BL.");
            }
        }
        return fournisseur;
    }

    @Override
    public RetourFournisseurDTO createRetour(RetourFournisseurDTO params) {
        TRetourFournisseur fournisseur = create(params);
        if (fournisseur != null) {
            return new RetourFournisseurDTO(fournisseur);
        }
        return null;

    }

    @Override
    public RetourDetailsDTO addItem(RetourDetailsDTO params) {
        // journal du support du 03/11 : sans retour (identifiant absent ou retour supprime), erreur technique
        TRetourFournisseur fournisseur = StringUtils.isBlank(params.getLgRETOURFRSID()) ? null
                : getEntityManager().find(TRetourFournisseur.class, params.getLgRETOURFRSID());
        if (fournisseur == null) {
            throw new RefusMetier("Retour fournisseur introuvable : rouvrez-le depuis la liste.");
        }
        /*
         * Decision 17 D7 du pharmacien : une ligne par produit, motif et lot. Meme motif et meme lot : la quantite
         * s'ajoute a la ligne (comme avant) ; autre motif : nouvelle ligne, avec un message. Le total du produit sur le
         * retour ne depasse jamais la quantite recue.
         */
        List<TRetourFournisseurDetail> lignes = lignesDuProduit(params.getLgRETOURFRSID(), params.getProduitId());
        TRetourFournisseurDetail item = lignes.stream().filter(l -> memeMotifEtLot(l, params)).findFirst().orElse(null);
        if (item == null) {
            int dejaRetourne = lignes.stream().mapToInt(l -> Objects.requireNonNullElse(l.getIntNUMBERRETURN(), 0))
                    .sum();
            /* D8 : la ligne vient du BL du retour, pas d'un BL homonyme d'un autre grossiste */
            item = newItem(params, fournisseur.getLgBONLIVRAISONID(),
                    fournisseur.getLgUSERID().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), dejaRetourne, true);
            if (item != null) {
                item.setLgRETOURFRSID(fournisseur);
                getEntityManager().persist(item);
                RetourDetailsDTO dto = new RetourDetailsDTO(item);
                if (lignes.stream().anyMatch(l -> !memeMotif(l, params))) {
                    dto.setMessage(Constant.MSG_RETOUR_MOTIF_DIFFERENT);
                }
                return dto;
            }
            return null;

        } else {
            boolean r = updateItem(item, params);
            if (r) {
                return new RetourDetailsDTO(item);
            }
            return null;
        }

    }

    private boolean updateItem(TRetourFournisseurDetail item, RetourDetailsDTO params) {
        TBonLivraisonDetail bonLivraisonDetail = item.getBonLivraisonDetail();
        /* toutes les lignes du produit sur ce retour (une par motif et lot depuis la decision 17 D7) */
        int total = lignesDuProduit(item.getLgRETOURFRSID().getLgRETOURFRSID(), item.getLgFAMILLEID().getLgFAMILLEID())
                .stream().mapToInt(l -> Objects.requireNonNullElse(l.getIntNUMBERRETURN(), 0)).sum()
                + params.getIntNUMBERRETURN();
        if (total > bonLivraisonDetail.getIntQTERECUE()) {
            return false;
        }
        controlerPlafond(bonLivraisonDetail, item.getLgRETOURFRSID().getLgRETOURFRSID(), total);
        controlerStock(item.getLgFAMILLEID().getLgFAMILLEID(),
                item.getLgRETOURFRSID().getLgUSERID().getLgEMPLACEMENTID().getLgEMPLACEMENTID(),
                total - reservees(item.getLgRETOURFRSID().getLgRETOURFRSID(), item.getLgFAMILLEID().getLgFAMILLEID()));
        item.setIntNUMBERRETURN(item.getIntNUMBERRETURN() + params.getIntNUMBERRETURN());
        item.setDtUPDATED(new Date());
        getEntityManager().merge(item);
        return true;
    }

    @Override
    public RetourDetailsDTO updateItem(RetourDetailsDTO params) {
        TRetourFournisseurDetail item = getEntityManager().find(TRetourFournisseurDetail.class,
                params.getLgRETOURFRSDETAIL());
        TBonLivraisonDetail bonLivraisonDetail = item.getBonLivraisonDetail();
        if (params.getIntNUMBERRETURN() > bonLivraisonDetail.getIntQTERECUE()) {
            return null;
        }
        /* 28/12 : un produit peut tenir plusieurs lignes (motif, lot) : la quantite recue plafonne leur total */
        List<TRetourFournisseurDetail> lignes = lignesDuProduit(item.getLgRETOURFRSID().getLgRETOURFRSID(),
                item.getLgFAMILLEID().getLgFAMILLEID());
        int autres = lignes.stream()
                .filter(l -> !l.equals(item) && bonLivraisonDetail.equals(l.getBonLivraisonDetail()))
                .mapToInt(l -> Objects.requireNonNullElse(l.getIntNUMBERRETURN(), 0)).sum();
        if (params.getIntNUMBERRETURN() + autres > bonLivraisonDetail.getIntQTERECUE()) {
            return null;
        }
        controlerPlafond(bonLivraisonDetail, item.getLgRETOURFRSID().getLgRETOURFRSID(),
                params.getIntNUMBERRETURN() + autres);
        /* quantite changee par un appel qui ne connait pas la reserve : les boites du rayon sortent d'abord */
        int reserve = RepartitionRetour.reserveApresReduction(Objects.requireNonNullElse(item.getIntNUMBERRETURN(), 0),
                item.getIntQTERESERVE(), params.getIntNUMBERRETURN());
        controlerStock(item.getLgFAMILLEID().getLgFAMILLEID(),
                item.getLgRETOURFRSID().getLgUSERID().getLgEMPLACEMENTID().getLgEMPLACEMENTID(),
                params.getIntNUMBERRETURN() - reserve);
        item.setIntQTERESERVE(reserve);
        item.setIntNUMBERRETURN(params.getIntNUMBERRETURN());
        item.setDtUPDATED(new Date());
        getEntityManager().merge(item);
        return new RetourDetailsDTO(item);
    }

    @Override
    public void removeItem(String id) {
        TRetourFournisseurDetail item = getEntityManager().find(TRetourFournisseurDetail.class, id);
        getEntityManager().remove(item);
    }

    @Override
    public void cloture(RetourFournisseurDTO params) {
        throw new UnsupportedOperationException("Not supported yet."); // To change body of generated methods, choose
        // Tools | Templates.
    }

    private TBonLivraisonDetail getTBonLivraisonDetailLast(String lgBONLIVRAISONID, String lgFAMILLEID) {
        TypedQuery<TBonLivraisonDetail> qry = getEntityManager().createQuery(
                /* retours du 08/10 : numero de bon repris (homonymes) -> le bon le plus recent, au lieu d'une erreur */
                "SELECT t FROM TBonLivraisonDetail t WHERE t.lgBONLIVRAISONID.strREFLIVRAISON = ?1  AND t.lgFAMILLEID.lgFAMILLEID = ?2"
                        + " ORDER BY t.lgBONLIVRAISONID.dtCREATED DESC",
                TBonLivraisonDetail.class).setParameter(1, lgBONLIVRAISONID).setParameter(2, lgFAMILLEID);
        qry.setMaxResults(1);
        // demandes des applications mobiles (D2) : produit absent du BL -> null (avant : NoResultException, erreur 500)
        List<TBonLivraisonDetail> l = qry.getResultList();
        return l.isEmpty() ? null : l.get(0);

    }

    private TFamille getFamille(String produitId) {
        return getEntityManager().find(TFamille.class, produitId);
    }

    private TFamilleStock getFamilleStock(String produitId, String emplacementId) {
        TypedQuery<TFamilleStock> q = getEntityManager().createQuery(
                "SELECT o FROM TFamilleStock o WHERE o.lgFAMILLEID.lgFAMILLEID=?1 AND o.lgEMPLACEMENTID.lgEMPLACEMENTID=?2 AND o.strSTATUT='enable'",
                TFamilleStock.class);
        q.setParameter(1, produitId).setParameter(2, emplacementId);
        q.setMaxResults(1);
        List<TFamilleStock> l = q.getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    /** Stock disponible du produit dans l'emplacement (0 sans fiche de stock). */
    private int stockDisponible(String produitId, String emplacementId) {
        TFamilleStock st = getFamilleStock(produitId, emplacementId);
        return st == null || st.getIntNUMBERAVAILABLE() == null ? 0 : st.getIntNUMBERAVAILABLE();
    }

    /**
     * Audit 06 RF-03 : la quantite recue d'une ligne de BL plafonne ses retours. Les boites de cette ligne deja sur
     * d'autres retours valides ou en attente de validation sont deduites. Retour du 10/12 : un retour seulement
     * commence (en saisie), refuse ou abandonne ne compte plus (avant : tout sauf « delete », et un essai non valide
     * bloquait le retour suivant) ; les retours des manquants, jamais recus, ne comptent pas non plus ; le plafond est
     * reverifie quand le retour s'engage (RetourEtats.depassement).
     *
     * @param quantite
     *            boites de ce produit sur le retour en cours, apres l'ajout
     */
    private void controlerPlafond(TBonLivraisonDetail ligne, String retourId, int quantite) {
        int deja = RetourEtats.ailleurs(getEntityManager(), ligne.getLgBONLIVRAISONDETAIL(), retourId);
        int recue = Objects.requireNonNullElse(ligne.getIntQTERECUE(), 0);
        if (RetourEtats.depasse(quantite, deja, recue)) {
            throw new RefusMetier(RetourEtats.messagePlafond(quantite, recue, deja));
        }
        String nonFacturees = rest.service.impl.achats.LivreNonFactureService.refusRetour(getEntityManager(),
                ligne.getLgBONLIVRAISONDETAIL(), recue, quantite, deja);
        if (nonFacturees != null) {
            throw new RefusMetier(nonFacturees);
        }
    }

    /* demandes des applications mobiles (3, D4) : une ligne de retour ne depasse jamais le stock disponible */
    private void controlerStock(String produitId, String emplacementId, int quantite) {
        int dispo = stockDisponible(produitId, emplacementId);
        if (quantite > dispo) {
            throw new RefusMetier(
                    "Stock disponible insuffisant : " + dispo + " en stock, " + quantite + " à retourner.");
        }
    }

    /**
     * Demande mobile 17 D8 : le BL vise par un nouveau retour. blId (identifiant) d'abord ; sinon le numero et le
     * grossiste (deux grossistes peuvent avoir le meme numero) ; sinon le numero seul, le plus recent (comme avant).
     */
    private TBonLivraison bonVise(RetourFournisseurDTO params) {
        if (StringUtils.isNotBlank(params.getBlId())) {
            TBonLivraison b = getEntityManager().find(TBonLivraison.class, params.getBlId().trim());
            if (b == null) {
                throw new RefusMetier("BL introuvable.");
            }
            return b;
        }
        if (StringUtils.isNotBlank(params.getLgGROSSISTEID())) {
            List<TBonLivraison> l = getEntityManager().createQuery(
                    "SELECT t FROM TBonLivraison t WHERE t.strREFLIVRAISON = ?1 AND t.lgORDERID.lgGROSSISTEID.lgGROSSISTEID = ?2"
                            + " ORDER BY t.dtCREATED DESC",
                    TBonLivraison.class).setParameter(1, params.getLgBONLIVRAISONID())
                    .setParameter(2, params.getLgGROSSISTEID().trim()).setMaxResults(1).getResultList();
            if (l.isEmpty()) {
                throw new RefusMetier("Aucun BL n° " + params.getLgBONLIVRAISONID() + " pour ce grossiste.");
            }
            return l.get(0);
        }
        List<TBonLivraison> l = getEntityManager()
                .createQuery("SELECT t FROM TBonLivraison t WHERE t.strREFLIVRAISON = ?1 ORDER BY t.dtCREATED DESC",
                        TBonLivraison.class)
                .setParameter(1, params.getLgBONLIVRAISONID()).setMaxResults(1).getResultList();
        if (l.isEmpty()) {
            /* numero inconnu : meme refus qu'avant le 19/10 (le produit n'etait pas trouve sur ce BL) */
            throw new RefusMetier("Ce produit n'est pas sur le BL n° " + params.getLgBONLIVRAISONID() + ".");
        }
        return l.get(0);
    }

    /** Ligne du produit sur ce BL precis (null s'il n'y est pas). */
    private TBonLivraisonDetail ligneDuBl(TBonLivraison bl, String produitId) {
        List<TBonLivraisonDetail> l = getEntityManager().createQuery(
                "SELECT t FROM TBonLivraisonDetail t WHERE t.lgBONLIVRAISONID.lgBONLIVRAISONID = ?1 AND t.lgFAMILLEID.lgFAMILLEID = ?2",
                TBonLivraisonDetail.class).setParameter(1, bl.getLgBONLIVRAISONID()).setParameter(2, produitId)
                .setMaxResults(1).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    /**
     * @param dejaRetourne
     *            boites du meme produit deja sur d'autres lignes de ce retour (autre motif ou lot)
     */
    /**
     * @param repliParNumero
     *            produit absent de ce BL : chercher, comme avant le 19/10, sur le BL le plus recent portant ce numero
     *            (anciens appels, sans blId ni grossiste)
     */
    private TRetourFournisseurDetail newItem(RetourDetailsDTO item, TBonLivraison bl, String emplacementId,
            int dejaRetourne, boolean repliParNumero) {
        String bonId = bl.getStrREFLIVRAISON();
        TBonLivraisonDetail bonLivraisonDetail = ligneDuBl(bl, item.getProduitId());
        if (bonLivraisonDetail == null && repliParNumero) {
            bonLivraisonDetail = getTBonLivraisonDetailLast(bonId, item.getProduitId());
        }
        if (bonLivraisonDetail == null) {
            throw new RefusMetier("Ce produit n'est pas sur le BL n° " + bonId + ".");
        }
        if (dejaRetourne + item.getIntNUMBERRETURN() > bonLivraisonDetail.getIntQTERECUE()) {
            throw new RefusMetier("Quantité à retourner (" + (dejaRetourne + item.getIntNUMBERRETURN())
                    + ") supérieure à la quantité reçue sur ce BL (" + bonLivraisonDetail.getIntQTERECUE() + ").");
        }
        controlerPlafond(bonLivraisonDetail, item.getLgRETOURFRSID(), dejaRetourne + item.getIntNUMBERRETURN());
        controlerStock(item.getProduitId(), emplacementId, dejaRetourne + item.getIntNUMBERRETURN()
                - (dejaRetourne == 0 ? 0 : reservees(item.getLgRETOURFRSID(), item.getProduitId())));
        TRetourFournisseurDetail oTRetourFournisseurDetail = new TRetourFournisseurDetail(UUID.randomUUID().toString());
        oTRetourFournisseurDetail.setIntNUMBERRETURN(item.getIntNUMBERRETURN());
        oTRetourFournisseurDetail.setIntNUMBERANSWER(0);
        oTRetourFournisseurDetail.setIntPAF(bonLivraisonDetail.getIntPAF());
        oTRetourFournisseurDetail.setBonLivraisonDetail(bonLivraisonDetail);
        oTRetourFournisseurDetail.setDtCREATED(new Date());
        oTRetourFournisseurDetail.setDtUPDATED(oTRetourFournisseurDetail.getDtCREATED());
        oTRetourFournisseurDetail.setStrSTATUT(DateConverter.STATUT_PROCESS);
        oTRetourFournisseurDetail.setLgFAMILLEID(getFamille(item.getProduitId()));
        oTRetourFournisseurDetail.setIntSTOCK(stockDisponible(item.getProduitId(), emplacementId));
        oTRetourFournisseurDetail.setLgMOTIFRETOUR(getFromId(item.getLgMOTIFRETOUR()));
        appliquerLot(oTRetourFournisseurDetail, item, bonLivraisonDetail);

        return oTRetourFournisseurDetail;
    }

    /**
     * D14 : lot retourne, donne par son identifiant (liste des lots recus sur la ligne) ou par son numero (DataMatrix).
     * Le lot doit appartenir a ce BL et a ce produit ; sans lot, rien ne change.
     */
    private void appliquerLot(TRetourFournisseurDetail d, RetourDetailsDTO item, TBonLivraisonDetail ligne) {
        String lotId = StringUtils.trimToNull(item.getLotId());
        String numLot = StringUtils.trimToNull(item.getNumLot());
        if (lotId == null && numLot == null) {
            return;
        }
        @SuppressWarnings("unchecked")
        List<Object[]> lots = getEntityManager()
                .createNativeQuery("SELECT lg_LOT_ID, int_NUM_LOT FROM t_lot"
                        + " WHERE str_REF_LIVRAISON = ?1 AND lg_FAMILLE_ID = ?2"
                        + (lotId != null ? " AND lg_LOT_ID = ?3" : " AND int_NUM_LOT = ?3") + " ORDER BY dt_CREATED")
                .setParameter(1, ligne.getLgBONLIVRAISONID().getStrREFLIVRAISON())
                .setParameter(2, ligne.getLgFAMILLEID().getLgFAMILLEID())
                .setParameter(3, lotId != null ? lotId : numLot).getResultList();
        if (lots.isEmpty()) {
            throw new RefusMetier(
                    "Le lot " + (numLot != null ? numLot : lotId) + " n'a pas été reçu sur ce BL pour ce produit.");
        }
        d.setLgLOTID(String.valueOf(lots.get(0)[0]));
        d.setNumLot(lots.get(0)[1] == null ? numLot : String.valueOf(lots.get(0)[1]));
    }

    private TMotifRetour getFromId(String id) {
        if (StringUtils.isEmpty(id)) {
            return new TMotifRetour("01");
        }
        return new TMotifRetour(id);
    }

    private List<TRetourFournisseurDetail> lignesDuProduit(String lgRetourId, String lgFAMILLEID) {
        return getEntityManager().createQuery(
                "SELECT t FROM TRetourFournisseurDetail t WHERE t.lgRETOURFRSID.lgRETOURFRSID = ?1 AND t.lgFAMILLEID.lgFAMILLEID = ?2"
                        + " ORDER BY t.dtCREATED",
                TRetourFournisseurDetail.class).setParameter(1, lgRetourId).setParameter(2, lgFAMILLEID)
                .getResultList();
    }

    /** Boites de ce produit que le retour prend deja en reserve : elles ne comptent pas dans le stock du rayon. */
    private int reservees(String retourId, String produitId) {
        return lignesDuProduit(retourId, produitId).stream().mapToInt(TRetourFournisseurDetail::getIntQTERESERVE).sum();
    }

    private static boolean memeMotif(TRetourFournisseurDetail l, RetourDetailsDTO p) {
        String motif = l.getLgMOTIFRETOUR() == null ? null : l.getLgMOTIFRETOUR().getLgMOTIFRETOUR();
        return Objects.equals(StringUtils.trimToNull(motif), StringUtils.trimToNull(p.getLgMOTIFRETOUR()));
    }

    /** meme motif et meme lot (identifiant du lot, a defaut son numero ; sans lot des deux cotes : meme lot) */
    private static boolean memeMotifEtLot(TRetourFournisseurDetail l, RetourDetailsDTO p) {
        if (!memeMotif(l, p)) {
            return false;
        }
        if (StringUtils.isNotBlank(p.getLotId())) {
            return p.getLotId().equals(l.getLgLOTID());
        }
        return Objects.equals(StringUtils.trimToNull(p.getNumLot()), StringUtils.trimToNull(l.getNumLot()));
    }

    @Override
    public List<ErpAvoir> erpAvoirsFournisseurs(String dtStart, String dtEnd) {
        return getEntityManager().createQuery(
                "SELECT new commonTasks.dto.ErpAvoir(o) FROM TRetourFournisseurDetail o WHERE o.strSTATUT='enable' AND FUNCTION('DATE',o.dtUPDATED) BETWEEN ?1 AND ?2",
                ErpAvoir.class).setParameter(1, java.sql.Date.valueOf(dtStart), TemporalType.DATE)
                .setParameter(2, java.sql.Date.valueOf(dtEnd), TemporalType.DATE).getResultList();
    }

    @Override
    public void returnFullBonLivraison(String bonId, String motifId) throws CloneNotSupportedException {

        /* 30/12 : en tout premier (verrou), des boites deja en retour fournisseur sortiraient deux fois du stock */
        String refusRetours = StringUtils.isBlank(bonId) ? null
                : rest.service.impl.retour.RetoursDuBl.refusAnnulation(this.getEntityManager(), bonId);
        if (refusRetours != null) {
            throw new RefusMetier(refusRetours);
        }
        /*
         * Codex 5, point 6 : une fiche absorbee par une fusion passerait en stock negatif (ses boites sont sur la
         * gardee)
         */
        String absorbee = StringUtils.isBlank(bonId) ? null
                : rest.service.impl.fusion.FusionProduitService
                        .blAvecFicheAbsorbee(this.getEntityManager(), List.of(bonId)).values().stream().findFirst()
                        .orElse(null);
        if (absorbee != null) {
            throw new RefusMetier(rest.service.impl.fusion.FusionProduitService.messageBlFicheAbsorbee(absorbee));
        }
        // journal du support du 03/11 : un BL introuvable (supprime entre-temps) donnait une erreur technique
        TBonLivraison bonLivraison = StringUtils.isBlank(bonId) ? null
                : this.getEntityManager().find(TBonLivraison.class, bonId);
        if (bonLivraison == null) {
            throw new RefusMetier("BL introuvable : il a peut-être été supprimé. Actualisez la liste.");
        }
        /* livre non facture (25/12) : boites deja facturees ou reprises, ou facture de regularisation */
        String refusNonFacture = rest.service.impl.achats.LivreNonFactureService
                .refusAnnulationBl(this.getEntityManager(), bonId);
        if (refusNonFacture != null) {
            throw new RefusMetier(refusNonFacture);
        }
        TRetourFournisseur retourFournisseur = createRetourFournisseur(this.sessionHelperService.getCurrentUser(), "",
                null, bonLivraison);
        retourFournisseur.setStrSTATUT(Constant.STATUT_ENABLE);
        TMotifRetour motifRetour = getFromId(motifId);
        ArrayList<TBonLivraisonDetail> bonLivraisonDetails = new ArrayList<>(
                bonLivraison.getTBonLivraisonDetailCollection());
        cloneBl(bonLivraison, this.sessionHelperService.getCurrentUser(), bonLivraisonDetails);
        retourFournisseur.setLgBONLIVRAISONID(bonLivraison);
        mvtProduitService.validerFullBlRetourFournisseur(retourFournisseur, motifRetour, bonLivraisonDetails);
        deleteMvtTransactionByPkey(bonId);
        lotsHorsService(bonLivraison, bonLivraisonDetails);
        this.getEntityManager().merge(bonLivraison);

    }

    /**
     * Lots du BL annule mis hors service : sans cela, un BL ressaisi sous le meme numero pour le meme grossiste les
     * retrouve et les compte (cloture refusee ou quantite faussee). Voir docs/notices/ANALYSE_ANNULATION_BL.md.
     */
    private void lotsHorsService(TBonLivraison bonLivraison, List<TBonLivraisonDetail> bonLivraisonDetails) {
        List<String> produits = bonLivraisonDetails.stream().map(d -> d.getLgFAMILLEID().getLgFAMILLEID()).distinct()
                .collect(java.util.stream.Collectors.toList());
        if (produits.isEmpty()) {
            return;
        }
        this.getEntityManager().createQuery(
                "UPDATE TLot o SET o.strSTATUT = :hs, o.dtUPDATED = :maintenant WHERE o.strREFLIVRAISON = :ref"
                        + " AND o.lgGROSSISTEID.lgGROSSISTEID = :grossiste AND o.lgFAMILLEID.lgFAMILLEID IN :produits"
                        + " AND (o.strSTATUT IS NULL OR o.strSTATUT <> :hs)")
                .setParameter("hs", LotsBonLivraison.HORS_SERVICE).setParameter("maintenant", new Date())
                .setParameter("ref", bonLivraison.getStrREFLIVRAISON())
                .setParameter("grossiste", bonLivraison.getLgORDERID().getLgGROSSISTEID().getLgGROSSISTEID())
                .setParameter("produits", produits).executeUpdate();
    }

    private void cloneBl(TBonLivraison bonLivraison, TUser user, ArrayList<TBonLivraisonDetail> bonLivraisonDetails)
            throws CloneNotSupportedException {
        bonLivraison.setDtUPDATED(new Date());
        bonLivraison.setSTATUS(DateConverter.STATUT_DELETE);
        bonLivraison.setStrSTATUT(DateConverter.STATUT_DELETE);
        TBonLivraison cloneBl = (TBonLivraison) bonLivraison.clone();
        cloneBl.setTBonLivraisonDetailCollection(new ArrayList<>());
        cloneBl.setTRetourFournisseurCollection(new ArrayList<>());
        cloneBl.setLgBONLIVRAISONID(UUID.randomUUID().toString());
        cloneBl.setDtCREATED(new Date());
        cloneBl.setDtUPDATED(cloneBl.getDtCREATED());
        cloneBl.setLgUSERID(user);
        cloneBl.setIntHTTC(cloneBl.getIntHTTC() * (-1));
        cloneBl.setIntMHT(cloneBl.getIntMHT() * (-1));
        cloneBl.setIntTVA(cloneBl.getIntTVA() * (-1));
        cloneTBonLivraisonDetails(cloneBl, bonLivraisonDetails);
        this.getEntityManager().merge(bonLivraison);

    }

    private final Function<TBonLivraisonDetail, TBonLivraisonDetail> cloneTBonLivraisonDetail = (
            bonLivraisonDetail) -> {
        TBonLivraisonDetail copy = (TBonLivraisonDetail) bonLivraisonDetail.clone();
        copy.setLgBONLIVRAISONDETAIL(UUID.randomUUID().toString());
        copy.setDtCREATED(new Date());
        copy.setDtUPDATED(bonLivraisonDetail.getDtCREATED());
        copy.setLgBONLIVRAISONID(new TBonLivraison());
        return copy;
    };

    private void cloneTBonLivraisonDetails(TBonLivraison cloneBl, ArrayList<TBonLivraisonDetail> bonLivraisonDetails) {

        bonLivraisonDetails.stream().map(this.cloneTBonLivraisonDetail).forEach(bonLivraisonDetail -> {
            bonLivraisonDetail.setLgBONLIVRAISONID(cloneBl);
            cloneBl.getTBonLivraisonDetailCollection().add(bonLivraisonDetail);
        });
        this.getEntityManager().persist(cloneBl);
        cloneBl.getTBonLivraisonDetailCollection().stream().forEach(this.getEntityManager()::persist);
    }

    private TRetourFournisseur createRetourFournisseur(TUser tUser, String comment, String response,
            TBonLivraison bonLivraison) {
        TRetourFournisseur retourFournisseur = new TRetourFournisseur(UUID.randomUUID().toString());
        retourFournisseur.setDtCREATED(new Date());
        retourFournisseur.setDtDATE(retourFournisseur.getDtCREATED());
        retourFournisseur.setLgUSERID(tUser);
        retourFournisseur.setDtUPDATED(retourFournisseur.getDtCREATED());
        retourFournisseur.setDlAMOUNT(0.0);
        retourFournisseur.setStrREFRETOURFRS(DateConverter.getShortId(8));
        retourFournisseur.setStrCOMMENTAIRE(comment);
        if (StringUtils.isEmpty(response)) {
            retourFournisseur.setStrREPONSEFRS("");
        } else {
            retourFournisseur.setStrREPONSEFRS(response);
        }

        TGrossiste grossite = bonLivraison.getLgORDERID().getLgGROSSISTEID();
        retourFournisseur.setLgBONLIVRAISONID(bonLivraison);
        retourFournisseur.setLgGROSSISTEID(grossite);
        retourFournisseur.setStrSTATUT(DateConverter.STATUT_PROCESS);
        return retourFournisseur;
    }

    @Override
    public void updateQuantiteReponse(UpdateRetourItemDTO retourItem) {
        TRetourFournisseurDetail retourFournisseurDetail = this.getEntityManager().find(TRetourFournisseurDetail.class,
                retourItem.getRetourtItemId());
        refuserAvoirReprise(retourFournisseurDetail.getLgRETOURFRSID().getLgRETOURFRSID());
        refuserAvoirNonFacture(retourFournisseurDetail, retourItem.getQuantity());
        retourFournisseurDetail.setIntNUMBERANSWER(retourItem.getQuantity());
        this.getEntityManager().merge(retourFournisseurDetail);
    }

    @Override
    public void finaliserRetourFournisseur(UpdateRetourDTO updateRetour) {
        TRetourFournisseur retourFournisseur = this.getEntityManager().find(TRetourFournisseur.class,
                updateRetour.getRetourId());
        refuserAvoirReprise(retourFournisseur.getLgRETOURFRSID());
        retourFournisseur.setDlAMOUNT(0.0);
        retourFournisseur.getTRetourFournisseurDetailCollection().forEach(retourFournisseurDetail -> {
            TBonLivraisonDetail bonLivraisonDetail = retourFournisseurDetail.getBonLivraisonDetail();
            refuserAvoirNonFacture(retourFournisseurDetail, retourFournisseurDetail.getIntNUMBERANSWER());
            bonLivraisonDetail.setIntQTERETURN(Objects.requireNonNullElse(bonLivraisonDetail.getIntQTERETURN(), 0)
                    + retourFournisseurDetail.getIntNUMBERANSWER());
            this.getEntityManager().merge(bonLivraisonDetail);
            retourFournisseur.setDlAMOUNT(retourFournisseur.getDlAMOUNT()
                    + (retourFournisseurDetail.getIntNUMBERANSWER() * retourFournisseurDetail.getIntPAF()));

        });
        retourFournisseur.setDtUPDATED(new Date());
        retourFournisseur.setStrREPONSEFRS(updateRetour.getComment());
        retourFournisseur.setLgUSERID(this.sessionHelperService.getCurrentUser());
        this.getEntityManager().merge(retourFournisseur);
    }

    /** BL annule en entier : pas d'avoir sur ses boites jamais facturees. */
    private void refuserAvoirNonFacture(TRetourFournisseurDetail ligne, Integer acceptees) {
        TBonLivraisonDetail bl = ligne.getBonLivraisonDetail();
        String refus = bl == null ? null
                : rest.service.impl.achats.LivreNonFactureService.refusReponse(this.getEntityManager(),
                        bl.getLgBONLIVRAISONDETAIL(), Objects.requireNonNullElse(bl.getIntQTERECUE(), 0),
                        Objects.requireNonNullElse(acceptees, 0));
        if (refus != null) {
            throw new RefusMetier(refus);
        }
    }

    /** Reprise de boites jamais facturees : le grossiste ne doit aucun avoir. */
    private void refuserAvoirReprise(String retourId) {
        if (rest.service.impl.achats.LivreNonFactureService.estReprise(this.getEntityManager(), retourId)) {
            throw new RefusMetier("Reprise de produits livrés non facturés : aucun avoir à attendre.");
        }
    }

    private void deleteMvtTransactionByPkey(String bonId) {
        TypedQuery<MvtTransaction> typedQuery = em.createQuery("SELECT o FROM MvtTransaction o WHERE o.pkey=?1",
                MvtTransaction.class);
        typedQuery.setParameter(1, bonId);
        MvtTransaction mt = typedQuery.getSingleResult();
        em.remove(mt);
    }

    @Override
    @SuppressWarnings("unchecked")
    public org.json.JSONObject tableauBord(String dtStart, String dtEnd, String fourId, int nbProduits) {
        return tableauBord(dtStart, dtEnd, fourId, nbProduits, null);
    }

    @Override
    @SuppressWarnings("unchecked")
    public org.json.JSONObject tableauBord(String dtStart, String dtEnd, String fourId, int nbProduits, String userId) {
        boolean parGrossiste = fourId != null && !fourId.isEmpty();
        boolean parUtilisateur = userId != null && !userId.trim().isEmpty();
        javax.persistence.Query q = em
                .createNativeQuery("SELECT DATE_FORMAT(r.dt_UPDATED, '%Y-%m'), r.lg_RETOUR_FRS_ID,"
                        + " d.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, d.lg_MOTIF_RETOUR, m.str_LIBELLE, COALESCE(d.int_NUMBER_RETURN, 0),"
                        + " COALESCE(d.int_NUMBER_ANSWER, 0), COALESCE(d.int_PAF, 0),"
                        + " r.lg_USER_ID, TRIM(CONCAT_WS(' ', u.str_FIRST_NAME, u.str_LAST_NAME))"
                        + " FROM t_retour_fournisseur r JOIN t_retour_fournisseur_detail d ON d.lg_RETOUR_FRS_ID = r.lg_RETOUR_FRS_ID"
                        + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                        + " LEFT JOIN t_motif_retour m ON m.lg_MOTIF_RETOUR = d.lg_MOTIF_RETOUR"
                        + " LEFT JOIN t_user u ON u.lg_USER_ID = r.lg_USER_ID"
                        + " WHERE r.str_STATUT = 'enable' AND DATE(r.dt_UPDATED) BETWEEN ?1 AND ?2"
                        + (parGrossiste ? " AND r.lg_GROSSISTE_ID = ?3" : "")
                        + (parUtilisateur ? " AND r.lg_USER_ID = ?" + (parGrossiste ? 4 : 3) : ""))
                .setParameter(1, java.sql.Date.valueOf(dtStart)).setParameter(2, java.sql.Date.valueOf(dtEnd));
        if (parGrossiste) {
            q.setParameter(3, fourId);
        }
        if (parUtilisateur) {
            q.setParameter(parGrossiste ? 4 : 3, userId.trim());
        }
        rest.service.impl.retour.TableauRetourFournisseur t = new rest.service.impl.retour.TableauRetourFournisseur();
        for (Object[] r : (List<Object[]>) q.getResultList()) {
            t.ajouter(s(r[0]), s(r[1]), s(r[2]), s(r[3]), s(r[4]), s(r[5]), s(r[6]), n(r[7]), n(r[8]), n(r[9]));
            t.utilisateur(s(r[1]), s(r[10]), s(r[11]), n(r[7]), n(r[8]), (long) n(r[7]) * n(r[9]));
        }
        return t.json(nbProduits).put("debut", dtStart).put("fin", dtEnd).put("etats",
                etats(dtStart, dtEnd, parGrossiste ? fourId : null, parUtilisateur ? userId.trim() : null));
    }

    /**
     * Partie 2 de la demande 59 : retours par etat, avec la regle de la liste par defaut (valides et abandonnes de la
     * periode ; en attente et refuses quelle que soit leur date). Seuls les retours valides entrent dans les autres
     * rubriques du tableau : un retour refuse ou abandonne n'est jamais compte comme valide. « aTraiter » detaille les
     * retours en attente, refuses et abandonnes (etat, motif du refus, auteur et date de l'etat, comme la liste).
     */
    @SuppressWarnings("unchecked")
    private org.json.JSONObject etats(String dtStart, String dtEnd, String fourId, String userId) {
        javax.persistence.Query q = em
                .createNativeQuery("SELECT r.lg_RETOUR_FRS_ID, r.str_REF_RETOUR_FRS, r.str_STATUT,"
                        + " COUNT(d.lg_RETOUR_FRS_DETAIL), COALESCE(SUM(d.int_NUMBER_RETURN), 0), MAX(r.dt_UPDATED)"
                        + " FROM t_retour_fournisseur r LEFT JOIN t_retour_fournisseur_detail d ON d.lg_RETOUR_FRS_ID = r.lg_RETOUR_FRS_ID"
                        + " WHERE ((r.str_STATUT IN ('enable', 'is_Abandoned') AND DATE(r.dt_UPDATED) BETWEEN ?1 AND ?2)"
                        + " OR r.str_STATUT IN ('is_Waiting', 'is_Refused'))"
                        /* parametres numerotes sans trou (filtre utilisateur seul : ?3) */
                        + (fourId != null ? " AND r.lg_GROSSISTE_ID = ?3" : "")
                        + (userId != null ? " AND r.lg_USER_ID = ?" + (fourId != null ? 4 : 3) : "")
                        + " GROUP BY r.lg_RETOUR_FRS_ID, r.str_REF_RETOUR_FRS, r.str_STATUT ORDER BY MAX(r.dt_UPDATED) DESC")
                .setParameter(1, java.sql.Date.valueOf(dtStart)).setParameter(2, java.sql.Date.valueOf(dtEnd));
        if (fourId != null) {
            q.setParameter(3, fourId);
        }
        if (userId != null) {
            q.setParameter(fourId != null ? 4 : 3, userId);
        }
        List<Object[]> lignes = q.getResultList();
        java.util.Map<String, int[]> parEtat = new java.util.LinkedHashMap<>();
        for (String e : new String[] { "attente", "refuse", "abandonne", "valide" }) {
            parEtat.put(e, new int[3]);
        }
        List<Object[]> aTraiter = new java.util.ArrayList<>();
        for (Object[] r : lignes) {
            String cle = cleEtat(s(r[2]));
            int[] c = parEtat.get(cle);
            c[0]++;
            c[1] += n(r[3]);
            c[2] += n(r[4]);
            if (!"valide".equals(cle) && aTraiter.size() < 200) {
                aTraiter.add(r);
            }
        }
        org.json.JSONObject o = new org.json.JSONObject();
        for (java.util.Map.Entry<String, int[]> e : parEtat.entrySet()) {
            o.put(e.getKey(), new org.json.JSONObject().put("retours", e.getValue()[0]).put("lignes", e.getValue()[1])
                    .put("quantite", e.getValue()[2]));
        }
        java.util.Map<String, org.json.JSONObject> infos = retourAttente
                .infos(aTraiter.stream().map(r -> s(r[0])).collect(java.util.stream.Collectors.toList()));
        org.json.JSONArray liste = new org.json.JSONArray();
        for (Object[] r : aTraiter) {
            org.json.JSONObject x = infos.getOrDefault(s(r[0]), new org.json.JSONObject());
            liste.put(new org.json.JSONObject().put("id", s(r[0])).put("ref", s(r[1])).put("statut", s(r[2]))
                    .put("etat", RetourEtats.libelle(s(r[2]))).put("motifRefus", x.optString("motifRefus"))
                    .put("auteur", x.optString("auteur")).put("dateEtat", x.optString("dateEtat"))
                    .put("lignes", n(r[3])).put("quantite", n(r[4])));
        }
        return o.put("aTraiter", liste);
    }

    /** Cle de l'etat dans le tableau de bord ; un retour en saisie n'y figure pas (filtre de la requete). */
    static String cleEtat(String statut) {
        if (RetourEtats.EN_ATTENTE.equals(statut)) {
            return "attente";
        }
        if (RetourEtats.REFUSE.equals(statut)) {
            return "refuse";
        }
        return RetourEtats.ABANDONNE.equals(statut) ? "abandonne" : "valide";
    }

    private static String s(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    private static int n(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }
}
