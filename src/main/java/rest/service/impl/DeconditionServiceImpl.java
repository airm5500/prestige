/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.SalesParams;
import dal.Notification;
import dal.TDeconditionnement;
import dal.TEmplacement;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TMouvement;
import dal.TMouvementSnapshot;
import dal.TUser;
import dal.enumeration.TypeLog;
import dal.enumeration.TypeNotification;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.TemporalType;
import javax.persistence.TypedQuery;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.DeconditionService;
import rest.service.LogService;
import rest.service.MouvementProduitService;
import rest.service.NotificationService;
import rest.service.SuggestionService;
import rest.service.v2.dto.DeconditionnementParamsDTO;
import util.Constant;
import util.DateCommonUtils;
import util.NotificationUtils;

/**
 *
 * @author Kobena
 */
@Stateless
public class DeconditionServiceImpl implements DeconditionService {

    private static final Logger LOG = Logger.getLogger(DeconditionServiceImpl.class.getName());
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private SuggestionService suggestionService;
    @EJB
    private MouvementProduitService mouvementProduitService;
    @EJB
    private LogService logService;
    @EJB
    private NotificationService notificationService;

    public EntityManager getEntityManager() {
        return em;
    }

    private Optional<TMouvement> findByDay(TFamille tFamille, String lgEmpl) {
        try {
            TypedQuery<TMouvement> query = getEntityManager().createQuery(
                    "SELECT o FROM TMouvement o  WHERE o.dtDAY =?1 AND o.lgFAMILLEID.lgFAMILLEID =?2 AND o.lgEMPLACEMENTID.lgEMPLACEMENTID=?3 AND o.strACTION =?4",
                    TMouvement.class);
            query.setParameter(1, new Date(), TemporalType.DATE);
            query.setParameter(2, tFamille.getLgFAMILLEID());
            query.setParameter(3, lgEmpl);
            query.setParameter(4, Constant.ACTION_DECONDITIONNEMENT);
            query.setFirstResult(0).setMaxResults(1);
            return Optional.ofNullable(query.getSingleResult());
        } catch (Exception e) {
            return Optional.empty();
        }

    }

    private TFamilleStock getTProductItemStock(String produitId, String empl) {

        TypedQuery<TFamilleStock> q = getEntityManager().createQuery(
                "SELECT t FROM TFamilleStock t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT='enable'",
                TFamilleStock.class);
        return q.setParameter(1, produitId).setParameter(2, empl).setFirstResult(0).setMaxResults(1).getSingleResult();
    }

    public void updateTMouvement(TMouvement mouvement, Integer quantity) {
        mouvement.setStrSTATUT(Constant.STATUT_ENABLE);
        mouvement.setDtUPDATED(new Date());
        mouvement.setIntNUMBERTRANSACTION(mouvement.getIntNUMBERTRANSACTION() + 1);
        mouvement.setIntNUMBER(mouvement.getIntNUMBER() + quantity);
        getEntityManager().merge(mouvement);

    }

    public void createTMouvement(TFamille fam, TEmplacement empl, String typeAction, String action, Integer quantity,
            TUser user) throws Exception {

        TMouvement mouvement = new TMouvement();
        mouvement.setLgMOUVEMENTID(UUID.randomUUID().toString());
        mouvement.setDtDAY(new Date());
        mouvement.setStrSTATUT(Constant.STATUT_ENABLE);
        mouvement.setLgFAMILLEID(fam);
        mouvement.setLgUSERID(user);
        mouvement.setPKey("");
        mouvement.setStrACTION(action);
        mouvement.setStrTYPEACTION(typeAction);
        mouvement.setDtCREATED(mouvement.getDtDAY());
        mouvement.setDtUPDATED(mouvement.getDtDAY());
        mouvement.setLgEMPLACEMENTID(empl);
        mouvement.setIntNUMBERTRANSACTION(1);
        mouvement.setIntNUMBER(quantity);
        getEntityManager().persist(mouvement);

    }

    private Optional<TMouvementSnapshot> findMouvementSnapshotByDay(TFamille oFamille, String lgEmpl) {
        try {
            TypedQuery<TMouvementSnapshot> query = getEntityManager().createQuery(
                    "SELECT o FROM TMouvementSnapshot o  WHERE o.dtDAY =?1 AND o.lgFAMILLEID.lgFAMILLEID =?2 AND o.lgEMPLACEMENTID.lgEMPLACEMENTID=?3 AND o.strSTATUT='enable' ",
                    TMouvementSnapshot.class);
            query.setParameter(1, new Date(), TemporalType.DATE);
            query.setParameter(2, oFamille.getLgFAMILLEID());
            query.setParameter(3, lgEmpl);
            query.setFirstResult(0).setMaxResults(1);
            return Optional.ofNullable(query.getSingleResult());
        } catch (Exception e) {
            return Optional.empty();
        }

    }

    public void updateSnapshotMouvementArticle(TMouvementSnapshot oMouvementSnapshot, int quantity) {
        oMouvementSnapshot.setDtUPDATED(new Date());
        oMouvementSnapshot.setIntNUMBERTRANSACTION(oMouvementSnapshot.getIntNUMBERTRANSACTION() + 1);
        oMouvementSnapshot.setIntSTOCKJOUR(oMouvementSnapshot.getIntSTOCKJOUR() + quantity);
        getEntityManager().merge(oMouvementSnapshot);
    }

    @Override
    public JSONObject deconditionnementVente(SalesParams params) throws JSONException {
        int numberToDecondition = 1;
        JSONObject json = new JSONObject();
        try {
            TUser tu = params.getUserId();
            TEmplacement te = tu.getLgEMPLACEMENTID();
            TFamille oTFamilleChild = params.getProduitId() == null ? null
                    : getEntityManager().find(TFamille.class, params.getProduitId());
            TFamille oTFamilleParent = oTFamilleChild == null || oTFamilleChild.getLgFAMILLEPARENTID() == null ? null
                    : getEntityManager().find(TFamille.class, oTFamilleChild.getLgFAMILLEPARENTID());
            if (oTFamilleParent == null) {
                json.put("success", false);
                json.put("msg", "Boîte introuvable : le lien boîte / détail est rompu.");
                return json;
            }
            Integer qtyDetail = oTFamilleParent.getIntNUMBERDETAIL();
            TFamilleStock oTFamilleStockParent = getTProductItemStock(oTFamilleParent.getLgFAMILLEID(),
                    te.getLgEMPLACEMENTID());
            TFamilleStock oTFamilleStockChild = getTProductItemStock(oTFamilleChild.getLgFAMILLEID(),
                    te.getLgEMPLACEMENTID());
            Integer stockInitDetail = oTFamilleStockChild == null ? null : oTFamilleStockChild.getIntNUMBERAVAILABLE();
            Integer stockInit = oTFamilleStockParent == null ? null : oTFamilleStockParent.getIntNUMBERAVAILABLE();
            /*
             * Defaut n° 5 (Codex 06/12) : contenance vide, 0 ou 1, quantite nulle ou negative, stock detail negatif
             * (boites sorties au-dela du stock, ou boucle sans fin si la contenance vaut 0) : refus avant toute
             * ecriture. Le nombre de boites est celui de l'ancienne boucle, calcule sans boucle.
             */
            String refus = rest.service.impl.details.ControleDeconditionnement.refusVente(params.getQte(), qtyDetail,
                    stockInit, stockInitDetail);
            if (refus != null) {
                json.put("success", false);
                json.put("msg", refus);
                return json;
            }
            numberToDecondition = (int) rest.service.impl.details.ControleDeconditionnement.boitesVente(params.getQte(),
                    qtyDetail, stockInitDetail);
            oTFamilleStockParent
                    .setIntNUMBERAVAILABLE(oTFamilleStockParent.getIntNUMBERAVAILABLE() - numberToDecondition);
            oTFamilleStockParent.setIntNUMBER(oTFamilleStockParent.getIntNUMBERAVAILABLE());
            oTFamilleStockParent.setDtUPDATED(new Date());
            oTFamilleStockChild.setIntNUMBERAVAILABLE(
                    oTFamilleStockChild.getIntNUMBERAVAILABLE() + (numberToDecondition * qtyDetail));
            oTFamilleStockChild.setIntNUMBER(oTFamilleStockChild.getIntNUMBERAVAILABLE());
            oTFamilleStockChild.setDtUPDATED(new Date());
            getEntityManager().merge(oTFamilleStockParent);
            getEntityManager().merge(oTFamilleStockChild);
            createDecondtionne(oTFamilleParent, numberToDecondition, params.getUserId());
            createDecondtionne(oTFamilleChild, (numberToDecondition * qtyDetail), params.getUserId());
            Optional<TMouvement> opChild = findByDay(oTFamilleChild, te.getLgEMPLACEMENTID());
            if (opChild.isPresent()) {
                updateTMouvement(opChild.get(), (numberToDecondition * qtyDetail));
            } else {
                createTMouvement(oTFamilleChild, te, Constant.ADD, Constant.ACTION_DECONDITIONNEMENT,
                        (numberToDecondition * qtyDetail), params.getUserId());
            }
            Optional<TMouvement> opParent = findByDay(oTFamilleParent, te.getLgEMPLACEMENTID());
            if (opParent.isPresent()) {
                updateTMouvement(opParent.get(), numberToDecondition);
            } else {
                createTMouvement(oTFamilleParent, te, Constant.REMOVE, Constant.ACTION_DECONDITIONNEMENT,
                        numberToDecondition, params.getUserId());
            }
            Optional<TMouvementSnapshot> mvtChild = findMouvementSnapshotByDay(oTFamilleChild, te.getLgEMPLACEMENTID());
            if (mvtChild.isPresent()) {
                updateSnapshotMouvementArticle(mvtChild.get(), (numberToDecondition * qtyDetail));
            } else {
                createSnapshotMouvementArticle(oTFamilleChild, oTFamilleStockChild.getIntNUMBERAVAILABLE(),
                        stockInitDetail, te);
            }
            Optional<TMouvementSnapshot> mvtparent = findMouvementSnapshotByDay(oTFamilleParent,
                    te.getLgEMPLACEMENTID());
            if (mvtparent.isPresent()) {
                /* defaut n° 2 (Codex 06/12), meme correction que doDeconditionnementStock : la boite SORT */
                updateSnapshotMouvementArticle(mvtparent.get(), -numberToDecondition);
            } else {
                createSnapshotMouvementArticle(oTFamilleParent, oTFamilleStockParent.getIntNUMBERAVAILABLE(), stockInit,
                        te);
            }
            json.put("success", true);
            json.put("msg", "opération effectuée avec success");
            suggestionService.makeSuggestionAuto(oTFamilleStockParent, oTFamilleParent);
            return json;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("success", false);
            json.put("msg", "L'opération a échoué");
            return json;
        }
    }

    public void createSnapshotMouvementArticle(TFamille famille, int quantity, int stockDebut,
            TEmplacement emplacement) {

        TMouvementSnapshot mouvementSnapshot = new TMouvementSnapshot();
        mouvementSnapshot.setLgMOUVEMENTSNAPSHOTID(UUID.randomUUID().toString());
        mouvementSnapshot.setLgFAMILLEID(famille);
        mouvementSnapshot.setDtDAY(new Date());
        mouvementSnapshot.setDtCREATED(mouvementSnapshot.getDtDAY());
        mouvementSnapshot.setDtUPDATED(mouvementSnapshot.getDtDAY());
        mouvementSnapshot.setStrSTATUT(Constant.STATUT_ENABLE);
        mouvementSnapshot.setIntNUMBERTRANSACTION(1);
        mouvementSnapshot.setIntSTOCKJOUR(quantity);
        mouvementSnapshot.setIntSTOCKDEBUT(stockDebut);
        mouvementSnapshot.setLgEMPLACEMENTID(emplacement);
        getEntityManager().persist(mouvementSnapshot);
    }

    private TDeconditionnement createDecondtionne(TFamille famille, int quantity, TUser tUser) {

        TDeconditionnement deconditionnement = new TDeconditionnement();
        deconditionnement.setLgDECONDITIONNEMENTID(UUID.randomUUID().toString());
        deconditionnement.setLgFAMILLEID(famille);
        deconditionnement.setLgUSERID(tUser);
        deconditionnement.setIntNUMBER(quantity);
        deconditionnement.setDtCREATED(new Date());
        deconditionnement.setStrSTATUT(Constant.STATUT_ENABLE);
        getEntityManager().persist(deconditionnement);
        return deconditionnement;
    }

    @Override
    public JSONObject deconditionner(DeconditionnementParamsDTO paramsDTO, TUser user) throws Exception {
        return doDeconditionnementStock(paramsDTO, user);
    }

    /** Cle d'idempotence : celle des ecrans (UUID), comme le lot de creation en serie. */
    private static final java.util.regex.Pattern CLE = java.util.regex.Pattern.compile("[A-Za-z0-9_-]{8,64}");

    /**
     * Stock du produit sur l'emplacement, verrouille jusqu'a la fin de la transaction (SELECT ... FOR UPDATE) : deux
     * deconditionnements de la meme boite passent l'un apres l'autre, le second lit le stock deja diminue. Toujours la
     * boite d'abord, puis le detail : pas d'interblocage entre deux deconditionnements. Null si aucun stock.
     */
    private TFamilleStock stockVerrouille(String produitId, String empl) {
        java.util.List<TFamilleStock> l = em.createQuery(
                "SELECT t FROM TFamilleStock t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT='enable'",
                TFamilleStock.class).setParameter(1, produitId).setParameter(2, empl)
                .setLockMode(javax.persistence.LockModeType.PESSIMISTIC_WRITE).setFirstResult(0).setMaxResults(1)
                .getResultList();
        if (l.isEmpty()) {
            return null;
        }
        TFamilleStock st = l.get(0);
        /*
         * relecture VERROUILLEE (SELECT ... FOR UPDATE) : une relecture simple rendrait l'instantane de la transaction
         * (REPEATABLE READ), pris avant l'attente du verrou, donc le stock d'avant l'operation concurrente (constate
         * par le test de concurrence : 23 lu au lieu de 11)
         */
        em.refresh(st, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        return st;
    }

    @Override
    public JSONObject operation(String cle, TUser user, String detailId) {
        if (cle == null || !CLE.matcher(cle.trim()).matches() || user == null || user.getLgEMPLACEMENTID() == null) {
            return null;
        }
        java.util.List<?> l = em
                .createNativeQuery("SELECT o.boites AS boites, o.contenance AS contenance, o.unites AS unites,"
                        + " o.stock_boite_avant AS sba, o.stock_boite_apres AS sbp, o.stock_detail_avant AS sda,"
                        + " o.stock_detail_apres AS sdp, o.lg_FAMILLE_ID AS did, o.lg_FAMILLE_PARENT_ID AS bid, o.source AS src"
                        + " FROM t_deconditionnement_operation o WHERE o.cle = ?1 AND o.lg_USER_ID = ?2"
                        + " AND o.lg_EMPLACEMENT_ID = ?3 AND (?4 IS NULL OR o.lg_FAMILLE_ID = ?4)")
                .setParameter(1, cle.trim()).setParameter(2, user.getLgUSERID())
                .setParameter(3, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).setParameter(4, detailId)
                .getResultList();
        if (l.isEmpty()) {
            return null;
        }
        Object[] r = (Object[]) l.get(0);
        return resultat(cle.trim(), (String) r[7], (String) r[8], ((Number) r[0]).intValue(),
                ((Number) r[1]).intValue(), ((Number) r[3]).intValue(), ((Number) r[4]).intValue(),
                ((Number) r[5]).intValue(), ((Number) r[6]).intValue()).put("source", r[9]);
    }

    static JSONObject resultat(String cle, String detailId, String boiteId, int boites, int contenance,
            int stockBoiteAvant, int stockBoiteApres, int stockDetailAvant, int stockDetailApres) {
        int unites = boites * contenance;
        return new JSONObject().put("success", true).put("cle", cle == null ? JSONObject.NULL : cle)
                .put("detailId", detailId).put("boiteId", boiteId).put("boites", boites).put("contenance", contenance)
                .put("unites", unites).put("stockBoiteAvant", stockBoiteAvant).put("stockBoiteApres", stockBoiteApres)
                .put("stockDetailAvant", stockDetailAvant).put("stockDetailApres", stockDetailApres).put("msg",
                        "Déconditionnement effectué : " + boites + " boîte(s) → +" + unites + " unité(s) ; stock boîte "
                                + stockBoiteAvant + " → " + stockBoiteApres + ", stock détail " + stockDetailAvant
                                + " → " + stockDetailApres + ".");
    }

    private JSONObject doDeconditionnementStock(DeconditionnementParamsDTO params, TUser user) throws Exception {
        String cle = params.getCle() == null || params.getCle().trim().isEmpty() ? null : params.getCle().trim();
        if (cle != null) {
            if (!CLE.matcher(cle).matches()) {
                throw new rest.service.impl.details.DeconditionnementRefuse("Clé d'opération invalide.");
            }
            /* D4 : la meme cle (double clic, relance) rend l'operation deja faite, sans rien ecrire */
            JSONObject deja = operation(cle, user, params.getProduitId());
            if (deja != null) {
                return deja.put("rejoue", true);
            }
            /* defaut n° 3 : cle deja prise par une autre operation (autre utilisateur, emplacement ou produit) */
            if (!em.createNativeQuery("SELECT 1 FROM t_deconditionnement_operation WHERE cle = ?1").setParameter(1, cle)
                    .getResultList().isEmpty()) {
                throw new rest.service.impl.details.DeconditionnementRefuse(
                        "Cette clé d'opération a déjà servi à une autre opération : rien n'a été déconditionné.");
            }
        }
        String produitId = params.getProduitId();
        int quantity = params.getQuantity();
        TEmplacement oEmplacement = user.getLgEMPLACEMENTID();
        /*
         * Lot 5 (Q11) : controles avant toute ecriture, sous verrou des deux stocks. D1 : stock insuffisant,
         * l'operation sortait sans rien dire (reponse vide, l'ecran annoncait un succes) ; D2 : contenance vide, 0 ou 1
         * (boites sorties sans unite en entree) ; nombre de boites nul ou negatif. Chaque refus porte sa cause.
         */
        TFamille oTFamilleChild = produitId == null ? null : em.find(TFamille.class, produitId);
        String parentId = oTFamilleChild == null ? null : oTFamilleChild.getLgFAMILLEPARENTID();
        TFamille oTFamilleParent = parentId == null || parentId.isEmpty() ? null : em.find(TFamille.class, parentId);
        boolean estDetail = oTFamilleChild != null && oTFamilleChild.getBoolDECONDITIONNE() != null
                && oTFamilleChild.getBoolDECONDITIONNE() == 1;
        TFamilleStock oTFamilleStockParent = oTFamilleParent == null || !estDetail ? null
                : stockVerrouille(oTFamilleParent.getLgFAMILLEID(), oEmplacement.getLgEMPLACEMENTID());
        TFamilleStock oTFamilleStockChild = oTFamilleParent == null || !estDetail ? null
                : stockVerrouille(oTFamilleChild.getLgFAMILLEID(), oEmplacement.getLgEMPLACEMENTID());
        if (oTFamilleParent != null) {
            em.refresh(oTFamilleParent);
        }
        rest.service.impl.details.ControleDeconditionnement.Donnees controle = new rest.service.impl.details.ControleDeconditionnement.Donnees(
                quantity, oTFamilleChild != null, estDetail, oTFamilleParent != null,
                oTFamilleParent == null ? null : oTFamilleParent.getIntNUMBERDETAIL(),
                oTFamilleStockParent == null ? null : oTFamilleStockParent.getIntNUMBERAVAILABLE(),
                oTFamilleStockChild == null ? null : oTFamilleStockChild.getIntNUMBERAVAILABLE());
        String refus = rest.service.impl.details.ControleDeconditionnement.refus(controle);
        if (refus != null) {
            throw new rest.service.impl.details.DeconditionnementRefuse(refus);
        }
        Integer qtyDetail = oTFamilleParent.getIntNUMBERDETAIL();
        Integer stockInitDetail = oTFamilleStockChild.getIntNUMBERAVAILABLE();
        Integer stockInit = oTFamilleStockParent.getIntNUMBERAVAILABLE();
        TDeconditionnement p;
        TDeconditionnement child;
        try {

            oTFamilleStockParent.setIntNUMBERAVAILABLE(oTFamilleStockParent.getIntNUMBERAVAILABLE() - quantity);
            oTFamilleStockParent.setIntNUMBER(oTFamilleStockParent.getIntNUMBERAVAILABLE());
            oTFamilleStockParent.setDtUPDATED(new Date());

            oTFamilleStockChild
                    .setIntNUMBERAVAILABLE(oTFamilleStockChild.getIntNUMBERAVAILABLE() + (quantity * qtyDetail));
            oTFamilleStockChild.setIntNUMBER(oTFamilleStockChild.getIntNUMBERAVAILABLE());
            oTFamilleStockChild.setDtUPDATED(new Date());
            em.merge(oTFamilleStockParent);
            em.merge(oTFamilleStockChild);
            p = createDecondtionne(oTFamilleParent, quantity, user);
            child = createDecondtionne(oTFamilleChild, (quantity * qtyDetail), user);
            mouvementProduitService.saveMvtProduit(p.getLgDECONDITIONNEMENTID(), Constant.DECONDTIONNEMENT_NEGATIF,
                    oTFamilleParent, user, oEmplacement, quantity, stockInit, stockInit - quantity, 0);
            /*
             * D3 (decision du 05/12, option 2) : le mouvement du detail porte les unites entrees (boites x contenance),
             * comme le deconditionnement automatique a la vente ; il portait le nombre de boites, et le suivi des
             * mouvements affichait alors une entree qui ne valait pas la variation du stock. Les mouvements deja ecrits
             * ne changent pas.
             */
            mouvementProduitService.saveMvtProduit(child.getLgDECONDITIONNEMENTID(), Constant.DECONDTIONNEMENT_POSITIF,
                    oTFamilleChild, user, oEmplacement, quantity * qtyDetail, stockInitDetail,
                    stockInitDetail + (quantity * qtyDetail), 0);
            String desc = "Déconditionnement du produit " + oTFamilleParent.getIntCIP() + " "
                    + oTFamilleParent.getStrNAME() + " nombre de boîtes = " + quantity + " nombre de détails ="
                    + (quantity * qtyDetail) + " opérateur " + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME();
            logService.updateItem(user, oTFamilleParent.getIntCIP(), desc, TypeLog.DECONDITIONNEMENT, oTFamilleParent,
                    new Date());
            JSONArray items = new JSONArray();
            JSONObject jsonItemUg = new JSONObject();
            jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), oTFamilleParent.getIntCIP());
            jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), oTFamilleParent.getStrNAME());
            jsonItemUg.put(NotificationUtils.ITEM_QTY.getId(), quantity);
            jsonItemUg.put(NotificationUtils.ITEM_QTY_INIT.getId(), stockInit);
            jsonItemUg.put(NotificationUtils.ITEM_QTY_FINALE.getId(), stockInit - quantity);

            JSONObject detail = new JSONObject();
            detail.put(NotificationUtils.ITEM_KEY.getId(), oTFamilleChild.getIntCIP());
            detail.put(NotificationUtils.ITEM_DESC.getId(), oTFamilleChild.getStrNAME());
            detail.put(NotificationUtils.ITEM_QTY.getId(), (quantity * qtyDetail));
            detail.put(NotificationUtils.ITEM_QTY_INIT.getId(), stockInitDetail);
            detail.put(NotificationUtils.ITEM_QTY_FINALE.getId(), stockInitDetail + (quantity * qtyDetail));
            jsonItemUg.put(NotificationUtils.ITEMS.getId(), new JSONArray().put(detail));
            items.put(jsonItemUg);

            /*
             * notificationService.save(new Notification().canal(Canal.SMS_EMAIL)
             * .typeNotification(TypeNotification.DECONDITIONNEMENT).message(desc).addUser(user));
             */
            Map<String, Object> donnee = new HashMap<>();
            donnee.put(NotificationUtils.ITEMS.getId(), items);
            donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.DECONDITIONNEMENT.getValue());
            donnee.put(NotificationUtils.USER.getId(), user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
            donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());

            createNotification(desc, TypeNotification.DECONDITIONNEMENT, user, donnee,
                    oTFamilleParent.getLgFAMILLEID());

            /*
             * Cumuls du jour, detail et boite traites chacun a part, comme deconditionnementVente (defaut n° 1 releve
             * par Codex le 06/12, present depuis 2024) : un seul try pour les deux mettait a jour la ligne du detail,
             * echouait sur la boite sans ligne du jour, puis recreait les DEUX lignes ; l'entree du detail etait
             * comptee deux fois, et une boite deja suivie recevait une seconde ligne.
             */
            Optional<TMouvement> mvtDetail = findByDay(oTFamilleChild, oEmplacement.getLgEMPLACEMENTID());
            if (mvtDetail.isPresent()) {
                updateTMouvement(mvtDetail.get(), (quantity * qtyDetail));
            } else {
                createTMouvement(oTFamilleChild, oEmplacement, Constant.ADD, Constant.ACTION_DECONDITIONNEMENT,
                        (quantity * qtyDetail), user);
            }
            Optional<TMouvement> mvtBoite = findByDay(oTFamilleParent, oEmplacement.getLgEMPLACEMENTID());
            if (mvtBoite.isPresent()) {
                updateTMouvement(mvtBoite.get(), quantity);
            } else {
                createTMouvement(oTFamilleParent, oEmplacement, Constant.REMOVE, Constant.ACTION_DECONDITIONNEMENT,
                        quantity, user);
            }
            try {
                TMouvementSnapshot mouvementSnapshot = findMouvementSnapshotByDay(oTFamilleChild,
                        oEmplacement.getLgEMPLACEMENTID()).get();
                updateSnapshotMouvementArticle(mouvementSnapshot, (quantity * qtyDetail));
            } catch (Exception e) {
                createSnapshotMouvementArticle(oTFamilleChild, oTFamilleStockChild.getIntNUMBERAVAILABLE(),
                        stockInitDetail, oEmplacement);
                LOG.log(Level.INFO, null, e);
            }
            try {
                TMouvementSnapshot mouvementSnapshot = findMouvementSnapshotByDay(oTFamilleParent,
                        oEmplacement.getLgEMPLACEMENTID()).get();
                /*
                 * defaut n° 2 (Codex 06/12, present depuis 2024) : les boites SORTENT, le stock du jour de la boite
                 * baisse (comme une vente, un BL ou un depot : entree +, sortie -) ; il augmentait de la quantite.
                 */
                updateSnapshotMouvementArticle(mouvementSnapshot, -quantity);
            } catch (Exception e) {
                createSnapshotMouvementArticle(oTFamilleParent, oTFamilleStockParent.getIntNUMBERAVAILABLE(), stockInit,
                        oEmplacement);
                LOG.log(Level.INFO, "---------------------- mouvementSnapshot -------------->>>", e);
            }

            if (oEmplacement.getLgEMPLACEMENTID().equalsIgnoreCase(Constant.PROCESS_SUCCESS)) {

                this.suggestionService.makeSuggestionAuto(oTFamilleStockParent, oTFamilleParent);
            }

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            throw e;

        }
        if (cle != null) {
            /*
             * D4 : trace de l'operation, cle unique. Deux envois simultanes de la meme cle : le second attend le verrou
             * des stocks, puis echoue ici sur la cle (transaction annulee) ; la ressource relit alors l'operation du
             * premier et la rend.
             */
            em.createNativeQuery("INSERT INTO t_deconditionnement_operation (cle, source, lg_FAMILLE_ID,"
                    + " lg_FAMILLE_PARENT_ID, lg_EMPLACEMENT_ID, lg_USER_ID, boites, contenance, unites,"
                    + " stock_boite_avant, stock_boite_apres, stock_detail_avant, stock_detail_apres,"
                    + " lg_DECONDITIONNEMENT_BOITE_ID, lg_DECONDITIONNEMENT_DETAIL_ID, dt_CREATED)"
                    + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, NOW())")
                    .setParameter(1, cle).setParameter(2, params.getSource() == null ? "fiche" : params.getSource())
                    .setParameter(3, oTFamilleChild.getLgFAMILLEID()).setParameter(4, oTFamilleParent.getLgFAMILLEID())
                    .setParameter(5, oEmplacement.getLgEMPLACEMENTID()).setParameter(6, user.getLgUSERID())
                    .setParameter(7, quantity).setParameter(8, qtyDetail).setParameter(9, quantity * qtyDetail)
                    .setParameter(10, stockInit).setParameter(11, stockInit - quantity)
                    .setParameter(12, stockInitDetail).setParameter(13, stockInitDetail + quantity * qtyDetail)
                    .setParameter(14, p.getLgDECONDITIONNEMENTID()).setParameter(15, child.getLgDECONDITIONNEMENTID())
                    .executeUpdate();
        }
        return resultat(cle, oTFamilleChild.getLgFAMILLEID(), oTFamilleParent.getLgFAMILLEID(), quantity, qtyDetail,
                stockInit, stockInit - quantity, stockInitDetail, stockInitDetail + quantity * qtyDetail);
    }

    private void createNotification(String msg, TypeNotification typeNotification, TUser user,
            Map<String, Object> donneesMap, String entityRef) {
        try {
            notificationService.save(
                    new Notification().entityRef(entityRef).donnees(this.notificationService.buildDonnees(donneesMap))
                            .setCategorieNotification(notificationService.getOneByName(typeNotification)).message(msg)
                            .addUser(user));
        } catch (Exception ex) {
            LOG.log(Level.SEVERE, null, ex);
        }

    }
}
