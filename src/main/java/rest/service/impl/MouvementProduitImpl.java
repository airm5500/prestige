/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.AjustementDTO;
import commonTasks.dto.AjustementDetailDTO;
import commonTasks.dto.Params;
import commonTasks.dto.SalesStatsParams;
import dal.HMvtProduit;
import dal.Notification;
import dal.TAjustement;
import dal.TAjustementDetail;
import dal.TAjustementDetail_;
import dal.TLot;
import dal.TAjustement_;
import dal.TCodeTva;
import dal.TDeconditionnement;
import dal.TEmplacement;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TFamille_;
import dal.TPreenregistrement;
import dal.TPreenregistrementDetail;
import dal.TUser;
import dal.TUser_;
import dal.Typemvtproduit;
import dal.enumeration.TypeLog;
import dal.enumeration.TypeNotification;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.LogService;
import rest.service.LotService;
import rest.service.MouvementProduitService;
import rest.service.NotificationService;
import rest.service.SuggestionService;
import toolkits.parameters.commonparameter;
import util.Constant;
import util.DateCommonUtils;
import util.DateConverter;
import util.NotificationUtils;

/**
 *
 * @author DICI
 */
@Stateless
public class MouvementProduitImpl implements MouvementProduitService {

    /** Plan du 23/12, point 4 : une operation annoncee en echec ne laisse rien en base. */
    @Resource
    private javax.ejb.SessionContext contexte;

    private static final Logger LOG = Logger.getLogger(MouvementProduitImpl.class.getName());
    @EJB
    SuggestionService suggestionService;
    @EJB
    LogService logService;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    NotificationService notificationService;
    @EJB
    LotService lotService;

    public EntityManager getEmg() {
        return em;
    }

    @Override
    public void updateStockDepot(TUser user, TPreenregistrement tp, TEmplacement OTEmplacement, EntityManager emg)
            throws Exception {
        List<TPreenregistrementDetail> list = getTPreenregistrementDetail(tp, emg);
        user = (user == null) ? tp.getLgUSERID() : user;
        for (TPreenregistrementDetail d : list) {
            TFamille tFamille = d.getLgFAMILLEID();
            updateStockDepot(user, tFamille, d.getIntQUANTITYSERVED(), OTEmplacement, emg);
        }
    }

    @Override
    public Typemvtproduit getTypemvtproduitByID(String id) {
        return this.getEmg().find(Typemvtproduit.class, id);
    }

    @Override
    public void saveMvtProduit(String pkey, Typemvtproduit typemvtproduit, TFamille famille, TUser lgUSERID,
            TEmplacement emplacement, Integer qteMvt, Integer qteDebut, Integer qteFinale, EntityManager emg,
            Integer valeurTva, boolean checked) {
        HMvtProduit h = new HMvtProduit();
        h.setUuid(UUID.randomUUID().toString());
        h.setCreatedAt(LocalDateTime.now());
        h.setEmplacement(emplacement);
        h.setLgUSERID(lgUSERID);
        h.setFamille(famille);
        h.setMvtDate(LocalDate.now());
        h.setValeurTva(valeurTva);
        h.setTypemvtproduit(typemvtproduit);
        h.setPrixUn(famille.getIntPRICE());
        h.setPrixAchat(famille.getIntPAF());
        h.setQteMvt(qteMvt);
        h.setQteDebut(qteDebut);
        h.setChecked(checked);
        h.setPkey(pkey);
        h.setQteFinale(qteFinale);
        emg.persist(h);
    }

    @Override
    public void saveMvtProduit(Integer prixUn, TPreenregistrementDetail preenregistrementDetail,
            Typemvtproduit typemvtproduit, TFamille famille, TUser lgUSERID, TEmplacement emplacement, Integer qteMvt,
            Integer qteDebut, Integer qteFinale, Integer valeurTva, boolean checked, int ug) {
        HMvtProduit h = new HMvtProduit();
        h.setUuid(UUID.randomUUID().toString());
        h.setCreatedAt(LocalDateTime.now());
        h.setEmplacement(emplacement);
        h.setLgUSERID(lgUSERID);
        h.setFamille(famille);
        h.setMvtDate(LocalDate.now());
        h.setTypemvtproduit(typemvtproduit);
        h.setQteMvt(qteMvt);
        h.setValeurTva(valeurTva);
        h.setQteDebut(qteDebut);
        h.setPrixUn(prixUn);
        h.setChecked(checked);
        h.setPrixAchat(famille.getIntPAF());
        h.setPkey(preenregistrementDetail.getLgPREENREGISTREMENTDETAILID());
        h.setQteFinale(qteFinale);
        h.setPreenregistrementDetail(preenregistrementDetail);
        h.setUg(ug);
        this.getEmg().persist(h);
    }

    @Override
    public void saveMvtProduit2(Integer prixUn, String pkey, Typemvtproduit typemvtproduit, TFamille famille,
            TUser lgUSERID, TEmplacement emplacement, Integer qteMvt, Integer qteDebut, Integer qteFinale,
            Integer valeurTva, boolean checked, int ug) {
        HMvtProduit h = new HMvtProduit();
        h.setUuid(UUID.randomUUID().toString());
        h.setCreatedAt(LocalDateTime.now());
        h.setEmplacement(emplacement);
        h.setLgUSERID(lgUSERID);
        h.setFamille(famille);
        h.setMvtDate(LocalDate.now());
        h.setTypemvtproduit(typemvtproduit);
        h.setQteMvt(qteMvt);
        h.setValeurTva(valeurTva);
        h.setQteDebut(qteDebut);
        h.setPrixUn(prixUn);
        h.setChecked(checked);
        h.setPrixAchat(famille.getIntPAF());
        h.setPkey(pkey);
        h.setQteFinale(qteFinale);
        h.setUg(ug);
        this.getEmg().persist(h);
    }

    @Override
    public void saveMvtProduit(String pkey, String typemvtproduit, TFamille famille, TUser lgUSERID,
            TEmplacement emplacement, Integer qteMvt, Integer qteDebut, Integer qteFinale, Integer valeurTva) {
        HMvtProduit h = new HMvtProduit();
        h.setUuid(UUID.randomUUID().toString());
        h.setCreatedAt(LocalDateTime.now());
        h.setEmplacement(emplacement);
        h.setLgUSERID(lgUSERID);
        h.setFamille(famille);
        h.setMvtDate(LocalDate.now());
        h.setTypemvtproduit(getTypemvtproduitByID(typemvtproduit));
        h.setQteMvt(qteMvt);
        h.setValeurTva(valeurTva);
        h.setQteDebut(qteDebut);
        h.setPrixUn(famille.getIntPRICE());
        h.setPrixAchat(famille.getIntPAF());
        h.setPkey(pkey);
        h.setChecked(true);
        h.setQteFinale(qteFinale);
        this.getEmg().persist(h);
    }

    @Override
    public void saveMvtProduit(Integer prixUn, Integer prixAchat, String pkey, String typemvtproduit, TFamille famille,
            TUser lgUSERID, TEmplacement emplacement, Integer qteMvt, Integer qteDebut, Integer qteFinale,
            Integer valeurTva) {
        HMvtProduit h = new HMvtProduit();
        h.setUuid(UUID.randomUUID().toString());
        h.setCreatedAt(LocalDateTime.now());
        h.setEmplacement(emplacement);
        h.setLgUSERID(lgUSERID);
        h.setFamille(famille);
        h.setValeurTva(valeurTva);
        h.setMvtDate(LocalDate.now());
        h.setTypemvtproduit(getTypemvtproduitByID(typemvtproduit));
        h.setQteMvt(qteMvt);
        h.setQteDebut(qteDebut);
        h.setPrixUn(prixUn);
        h.setPrixAchat(prixAchat);
        h.setPkey(pkey);
        h.setChecked(true);
        h.setQteFinale(qteFinale);
        this.getEmg().persist(h);
    }

    @Override
    public void saveMvtProduit(String pkey, Typemvtproduit typemvtproduit, TFamilleStock familleStock, TUser lgUSERID,
            TEmplacement emplacement, Integer qteMvt, Integer qteDebut, EntityManager emg, Integer valeurTva) {
        HMvtProduit h = new HMvtProduit();
        TFamille famille = familleStock.getLgFAMILLEID();
        h.setUuid(UUID.randomUUID().toString());
        h.setCreatedAt(LocalDateTime.now());
        h.setEmplacement(emplacement);
        h.setLgUSERID(lgUSERID);
        h.setPkey(pkey);
        h.setFamille(famille);
        h.setPrixUn(famille.getIntPRICE());
        h.setPrixAchat(famille.getIntPAF());
        h.setMvtDate(LocalDate.now());
        h.setValeurTva(valeurTva);
        h.setTypemvtproduit(typemvtproduit);
        h.setQteMvt(qteMvt);
        h.setQteDebut(qteDebut);
        h.setChecked(true);
        h.setQteFinale(familleStock.getIntNUMBERAVAILABLE());
        emg.persist(h);

    }

    private void ajusterProduitAjustement(Params params, TAjustement ajustement) {
        /* audit 06 AJ-02 : lot choisi sur la ligne (mobile) ; une ligne par produit et par lot */
        TLot lot = lotService.trouverLot(params.getRefTwo(), params.getLotId());
        TAjustementDetail aTAjustementDetail = updateAjustementDetail(params, lot);
        if (aTAjustementDetail == null) {
            TEmplacement emplacement = ajustement.getLgUSERID().getLgEMPLACEMENTID();
            TFamilleStock familleStock = findByProduitId(params.getRefTwo(), emplacement.getLgEMPLACEMENTID());
            Integer currentStock = familleStock.getIntNUMBERAVAILABLE();
            aTAjustementDetail = new TAjustementDetail();
            aTAjustementDetail.setLgAJUSTEMENTDETAILID(UUID.randomUUID().toString());
            aTAjustementDetail.setLgAJUSTEMENTID(ajustement);
            aTAjustementDetail.setLgFAMILLEID(familleStock.getLgFAMILLEID());
            aTAjustementDetail.setIntNUMBER(params.getValue());
            aTAjustementDetail.setIntNUMBERCURRENTSTOCK(currentStock);
            aTAjustementDetail.setIntNUMBERAFTERSTOCK(params.getValue() + currentStock);
            aTAjustementDetail.setDtCREATED(new Date());
            aTAjustementDetail.setDtUPDATED(new Date());
            aTAjustementDetail.setLot(lot);
            aTAjustementDetail.setStrSTATUT(commonparameter.statut_is_Process);
            em.persist(aTAjustementDetail);
        }
    }

    @Override
    public JSONObject creerAjustement(Params params) throws JSONException {

        JSONObject json = new JSONObject();
        try {
            String str_NAME = "Ajustement du "
                    + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy H:mm"));
            TAjustement OTAjustement = new TAjustement();
            OTAjustement.setLgAJUSTEMENTID(UUID.randomUUID().toString());
            OTAjustement.setLgUSERID(params.getOperateur());
            OTAjustement.setStrNAME(str_NAME);
            OTAjustement.setStrCOMMENTAIRE(params.getDescription());
            OTAjustement.setDtCREATED(new Date());
            OTAjustement.setDtUPDATED(new Date());
            OTAjustement.setStrSTATUT(commonparameter.statut_is_Process);
            this.getEmg().persist(OTAjustement);
            ajusterProduitAjustement(params, OTAjustement);

            json.put("success", true).put("msg", "L'opération effectuée avec success");
            json.put("data", new JSONObject().put("lgAJUSTEMENTID", OTAjustement.getLgAJUSTEMENTID()));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            contexte.setRollbackOnly();
            json.put("success", false).put("msg", "L'opération a échoué");
        }
        return json;
    }

    @Override
    public JSONObject ajusterProduitAjustement(Params params) throws JSONException {
        EntityManager emg = this.getEmg();
        JSONObject json = new JSONObject();
        try {
            TAjustement ajustement = emg.find(TAjustement.class, params.getRefParent());
            ajusterProduitAjustement(params, ajustement);
            json.put("success", true).put("msg", "L'opération effectuée avec success");
            json.put("data", new JSONObject().put("lgAJUSTEMENTID", ajustement.getLgAJUSTEMENTID()));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("success", false).put("msg", "L'opération a échoué");

        }
        return json;
    }

    @Override
    public JSONObject modifierProduitAjustement(Params params) throws JSONException {
        EntityManager emg = this.getEmg();
        JSONObject json = new JSONObject();
        try {

            TAjustementDetail ajustementDetail = emg.find(TAjustementDetail.class, params.getRef());
            if (ajustementDetail == null) {

                json.put("success", false).put("msg", "L'opération a échoué");
                return json;
            }

            ajustementDetail.setIntNUMBER(params.getValue());
            ajustementDetail.setIntNUMBERAFTERSTOCK(params.getValue() + params.getValueTwo());
            ajustementDetail.setDtUPDATED(new Date());
            emg.merge(ajustementDetail);

            json.put("success", true).put("msg", "L'opération effectuée avec success");
            json.put("data",
                    new JSONObject().put("lgAJUSTEMENTID", ajustementDetail.getLgAJUSTEMENTID().getLgAJUSTEMENTID()));

            return json;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("success", false).put("msg", "L'opération a échoué");
            return json;
        }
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

    @Override
    public JSONObject cloreAjustement(Params params) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        try {

            // meme regle que v1 (demandes des applications mobiles, 13) : une seule cloture
            TAjustement ajustement = emg.find(TAjustement.class, params.getRefParent(),
                    javax.persistence.LockModeType.PESSIMISTIC_WRITE);
            if (ajustement == null) {

                json.put("success", false).put("msg", "L'opération a échoué");
                return json;
            }
            if (!util.Constant.STATUT_IS_PROGRESS.equals(ajustement.getStrSTATUT())) {
                return json.put("success", false).put("code", "ETAT").put("msg",
                        "Ajustement déjà clôturé : le stock n'a pas été corrigé une seconde fois.");
            }
            /* Codex 6 : v2 ne sait corriger que le rayon ; un ajustement de la reserve (saisi en v1) s'y appliquait */
            if (dal.TAjustement.ZONE_RESERVE.equalsIgnoreCase(ajustement.getStrZONE())) {
                return json.put("success", false).put("code", "ZONE").put("msg",
                        "Ajustement de la réserve : clôturez-le depuis l'écran des ajustements (le rayon n'a pas été modifié).");
            }
            TUser tUser = ajustement.getLgUSERID();
            TEmplacement emplacement = tUser.getLgEMPLACEMENTID();

            List<TAjustementDetail> ajustementDetails = findAjustementDetailsByParenId(ajustement.getLgAJUSTEMENTID(),
                    emg);
            JSONArray items = new JSONArray();
            List<String> refus = new ArrayList<>();
            ajustementDetails.forEach(it -> {
                TFamille famille = it.getLgFAMILLEID();
                TFamilleStock familleStock = findByProduitId(famille.getLgFAMILLEID(),
                        emplacement.getLgEMPLACEMENTID());
                Integer initStock = familleStock.getIntNUMBERAVAILABLE();
                /*
                 * Codex 5, point 9 : meme regle que v1 (MvtProduitServiceImpl.cloreAjustement). Le stock final est
                 * recalcule sur le stock courant (stock courant + quantite), pas repris de la saisie : une vente ou une
                 * fusion entre la saisie et la cloture etait effacee. Un resultat negatif refuse la ligne, qui reste
                 * non validee et est nommee dans le message ; les autres lignes s'appliquent.
                 */
                if (it.getIntNUMBER() == null || initStock == null || initStock + it.getIntNUMBER() < 0) {
                    refus.add(famille.getIntCIP() + " " + famille.getStrNAME() + " : stock insuffisant (" + initStock
                            + " en stock, ajustement de " + it.getIntNUMBER() + ")");
                    return;
                }
                it.setIntNUMBERCURRENTSTOCK(initStock);
                it.setIntNUMBERAFTERSTOCK(initStock + it.getIntNUMBER());
                familleStock.setIntNUMBERAVAILABLE(it.getIntNUMBERAFTERSTOCK());
                familleStock.setIntNUMBER(familleStock.getIntNUMBERAVAILABLE());
                familleStock.setDtUPDATED(new Date());
                emg.merge(familleStock);
                /* audit 06 AJ-02 : un ajustement negatif sort aussi des lots, le lot choisi d'abord */
                if (initStock > it.getIntNUMBERAFTERSTOCK()) {
                    lotService.sortirLots(famille.getLgFAMILLEID(), it.getLot(),
                            initStock - it.getIntNUMBERAFTERSTOCK());
                }
                int compare = initStock.compareTo(it.getIntNUMBERAFTERSTOCK());
                String action = (compare < 0) ? DateConverter.AJUSTEMENT_POSITIF : DateConverter.AJUSTEMENT_NEGATIF;
                int qteFinale = (initStock + it.getIntNUMBER());
                saveMvtProduit(it.getLgAJUSTEMENTDETAILID(), getTypemvtproduitByID(action), familleStock, tUser,
                        emplacement, it.getIntNUMBER(), initStock, emg, 0);
                suggestionService.makeSuggestionAuto(familleStock, famille);
                String desc = "Ajustement du produit :[  " + famille.getIntCIP() + "  " + famille.getStrNAME()
                        + " ] : Quantité initiale : [ " + initStock + " ] : Quantité ajustée [ " + it.getIntNUMBER()
                        + " ] :Quantité finale [ " + qteFinale + " ]";
                logService.updateItem(tUser, famille.getIntCIP(), desc, TypeLog.AJUSTEMENT_DE_PRODUIT, famille);
                it.setStrSTATUT(Constant.STATUT_ENABLE);
                it.setDtUPDATED(new Date());
                emg.merge(it);
                JSONObject jsonItemUg = new JSONObject();
                jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), famille.getIntCIP());
                jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), famille.getStrNAME());
                jsonItemUg.put(NotificationUtils.ITEM_QTY.getId(), it.getIntNUMBER());
                jsonItemUg.put(NotificationUtils.ITEM_QTY_INIT.getId(), initStock);
                jsonItemUg.put(NotificationUtils.ITEM_QTY_FINALE.getId(), qteFinale);
                items.put(jsonItemUg);

            });
            /*
             * Toutes les lignes refusees : rien n'est applique, l'ajustement reste ouvert (on peut recommencer) et
             * l'appel echoue avec la liste des refus (le mobile n'annonce plus une reussite).
             */
            if (!refus.isEmpty() && refus.size() == ajustementDetails.size()) {
                StringBuilder msg = new StringBuilder("Aucune ligne appliquee, l'ajustement reste ouvert :");
                refus.forEach(d -> msg.append("<br>- ").append(d));
                return json.put("success", false).put("code", "REFUS").put("avecRefus", true)
                        .put("nbRefus", refus.size()).put("msg", msg.toString());
            }
            Map<String, Object> donnee = new HashMap<>();
            donnee.put(NotificationUtils.ITEMS.getId(), items);
            donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.AJUSTEMENT_DE_PRODUIT.getValue());
            donnee.put(NotificationUtils.USER.getId(), tUser.getStrFIRSTNAME() + " " + tUser.getStrLASTNAME());
            donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());

            createNotification("", TypeNotification.AJUSTEMENT_DE_PRODUIT, tUser, donnee,
                    ajustement.getLgAJUSTEMENTID());
            ajustement.setStrCOMMENTAIRE(params.getDescription());
            ajustement.setDtUPDATED(new Date());
            ajustement.setStrSTATUT(Constant.STATUT_ENABLE);
            emg.merge(ajustement);
            // emg.getTransaction().commit();
            if (!refus.isEmpty()) {
                StringBuilder msg = new StringBuilder("Cloture effectuee, mais ");
                msg.append(refus.size()).append(" ligne(s) N'ONT PAS ete appliquees :");
                refus.forEach(d -> msg.append("<br>- ").append(d));
                return json.put("success", true).put("avecRefus", true).put("nbRefus", refus.size()).put("msg",
                        msg.toString());
            }
            json.put("success", true).put("msg", "L'opération effectuée avec success");
            return json;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            contexte.setRollbackOnly();

            json.put("success", false).put("msg", "L'opération a échoué");
            return json;
        }
    }

    private List<TAjustementDetail> findAjustementDetailsByParenId(String idParent, EntityManager em) {
        return em.createQuery("SELECT o FROM TAjustementDetail o WHERE o.lgAJUSTEMENTID.lgAJUSTEMENTID=?1 ",
                TAjustementDetail.class).setParameter(1, idParent).getResultList();
    }

    @Override
    public void updatefamillenbvente(TFamille famille, Integer qty, boolean updatable) {
        if (updatable) {
            famille.setDtLASTMOUVEMENT(new Date());
            famille.setIntQTERESERVEE(famille.getIntNBRESORTIE() + qty);
            this.getEmg().merge(famille);
        }

    }

    private long countAjustement(SalesStatsParams params, EntityManager emg) {
        try {
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TAjustementDetail> root = cq.from(TAjustementDetail.class);
            Join<TAjustementDetail, TAjustement> st = root.join("lgAJUSTEMENTID", JoinType.INNER);
            cq.select(cb.countDistinct(root.get(TAjustementDetail_.lgAJUSTEMENTID)));

            Predicate btw = cb.between(cb.function("DATE", Date.class, st.get(TAjustement_.dtUPDATED)),
                    java.sql.Date.valueOf(params.getDtStart()), java.sql.Date.valueOf(params.getDtEnd()));

            predicates.add(cb.and(btw));
            predicates.add(cb.and(cb.equal(st.get(TAjustement_.strSTATUT), commonparameter.statut_enable)));

            if (params.getQuery() != null && !"".equals(params.getQuery())) {
                Predicate predicate = cb.and(cb.or(
                        cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intCIP),
                                params.getQuery() + "%"),
                        cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.strNAME),
                                params.getQuery() + "%"),
                        cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intEAN13),
                                params.getQuery() + "%")));
                predicates.add(predicate);
            }
            if (!params.isShowAll()) {
                predicates.add(cb.and(cb.equal(st.get(TAjustement_.lgUSERID).get(TUser_.lgUSERID),
                        params.getUserId().getLgUSERID())));
            }
            cq.where(cb.and(predicates.toArray(new Predicate[0])));
            Query q = emg.createQuery(cq);
            return (Long) q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    @Override
    public JSONObject ajsutements(SalesStatsParams params) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        try {
            long count = countAjustement(params, emg);
            if (count == 0) {
                json.put("total", count);
                json.put("data", new JSONArray());
                return json;
            }
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<TAjustement> cq = cb.createQuery(TAjustement.class);
            Root<TAjustementDetail> root = cq.from(TAjustementDetail.class);
            Join<TAjustementDetail, TAjustement> st = root.join("lgAJUSTEMENTID", JoinType.INNER);
            cq.select(root.get(TAjustementDetail_.lgAJUSTEMENTID)).distinct(true)
                    .orderBy(cb.asc(st.get(TAjustement_.dtUPDATED)));
            Predicate btw = cb.between(cb.function("DATE", Date.class, st.get(TAjustement_.dtUPDATED)),
                    java.sql.Date.valueOf(params.getDtStart()), java.sql.Date.valueOf(params.getDtEnd()));
            predicates.add(cb.and(btw));
            predicates.add(cb.and(cb.equal(st.get(TAjustement_.strSTATUT), commonparameter.statut_enable)));

            if (params.getQuery() != null && !"".equals(params.getQuery())) {
                Predicate predicate = cb.and(cb.or(
                        cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intCIP),
                                params.getQuery() + "%"),
                        cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.strNAME),
                                params.getQuery() + "%"),
                        cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intEAN13),
                                params.getQuery() + "%")));
                predicates.add(predicate);
            }
            if (!params.isShowAll()) {
                predicates.add(cb.and(cb.equal(st.get(TAjustement_.lgUSERID).get(TUser_.lgUSERID),
                        params.getUserId().getLgUSERID())));
            }
            cq.where(cb.and(predicates.toArray(new Predicate[predicates.size()])));
            Query q = emg.createQuery(cq);
            if (!params.isAll()) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }
            List<TAjustement> list = q.getResultList();
            List<AjustementDTO> data = list.stream().map(v -> new AjustementDTO(v,
                    findAjustementDetailsByParenId(v.getLgAJUSTEMENTID(), emg), params.isCanCancel()))
                    .collect(Collectors.toList());

            json.put("total", count);
            json.put("data", new JSONArray(data));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("total", 0);
            json.put("data", new JSONArray());
        }
        return json;
    }

    private TFamilleStock findByProduitId(String produitId, String emplecementId) {
        TFamilleStock familleStock = null;
        try {
            TypedQuery<TFamilleStock> query = em.createQuery(
                    "SELECT t FROM TFamilleStock t WHERE  t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT='enable' ORDER BY t.dtCREATED DESC",
                    TFamilleStock.class);
            query.setParameter(1, produitId);
            query.setParameter(2, emplecementId);
            query.setMaxResults(1);
            familleStock = query.getSingleResult();
        } catch (Exception e) {
            // e.printStackTrace(System.err);
        }
        return familleStock;
    }

    public TFamille findByParent(String parentId, EntityManager emg) {
        TFamille famille = null;
        try {
            TypedQuery<TFamille> query = emg.createQuery(
                    "SELECT t FROM TFamille t WHERE  t.lgFAMILLEPARENTID = ?1  ORDER BY t.dtCREATED DESC",
                    TFamille.class);
            query.setParameter(1, parentId);
            query.setMaxResults(1);
            famille = query.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return famille;
    }

    private TFamilleStock createStock(TFamille OTFamille, Integer qte, TEmplacement OTEmplacement, EntityManager emg) {
        TFamilleStock OTFamilleStock = new TFamilleStock();
        OTFamilleStock.setLgFAMILLESTOCKID(UUID.randomUUID().toString());
        OTFamilleStock.setIntNUMBER(qte);
        OTFamilleStock.setIntNUMBERAVAILABLE(qte);
        OTFamilleStock.setLgEMPLACEMENTID(OTEmplacement);
        OTFamilleStock.setLgFAMILLEID(OTFamille);
        OTFamilleStock.setStrSTATUT(commonparameter.statut_enable);
        OTFamilleStock.setDtCREATED(new Date());
        OTFamilleStock.setDtUPDATED(new Date());
        OTFamilleStock.setIntUG(0);
        OTFamilleStock.setLgEMPLACEMENTID(OTEmplacement);
        emg.persist(OTFamilleStock);
        return OTFamilleStock;

    }

    private TAjustementDetail updateAjustementDetail(Params params, TLot lot) {
        try {
            if (params.getRef() == null) {
                return null;
            }
            TAjustementDetail ajustementDetail = em.find(TAjustementDetail.class, params.getRef());
            if (ajustementDetail == null) {
                return null;
            }
            ajustementDetail.setIntNUMBER(ajustementDetail.getIntNUMBER() + params.getValue());
            ajustementDetail.setIntNUMBERAFTERSTOCK(ajustementDetail.getIntNUMBERAFTERSTOCK() + params.getValue());
            if (lot != null) {
                ajustementDetail.setLot(lot);
            }
            ajustementDetail.setDtUPDATED(new Date());
            return em.merge(ajustementDetail);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    @Override
    public JSONObject removeAjustementDetail(String id) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        try {

            TAjustementDetail ajustementDetail = emg.find(TAjustementDetail.class, id);

            emg.remove(ajustementDetail);

            return json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return json.put("success", false).put("msg", "Opération a échoué");
        }
    }

    @Override
    public JSONObject ajsutementsDetails(SalesStatsParams params, String idAjustement) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        try {
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<TAjustementDetail> cq = cb.createQuery(TAjustementDetail.class);
            Root<TAjustementDetail> root = cq.from(TAjustementDetail.class);
            Join<TAjustementDetail, TAjustement> st = root.join("lgAJUSTEMENTID", JoinType.INNER);
            cq.select(root).orderBy(cb.asc(root.get(TAjustementDetail_.dtUPDATED)));
            predicates.add(cb.and(cb.equal(st.get(TAjustement_.lgAJUSTEMENTID), idAjustement)));
            if (params.getQuery() != null && !"".equals(params.getQuery())) {
                Predicate predicate = cb.and(cb.or(
                        cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intCIP),
                                params.getQuery() + "%"),
                        cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.strNAME),
                                params.getQuery() + "%"),
                        cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intEAN13),
                                params.getQuery() + "%")));
                predicates.add(predicate);
            }
            cq.where(cb.and(predicates.toArray(new Predicate[0])));
            Query q = emg.createQuery(cq);
            if (!params.isAll()) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }
            List<TAjustementDetail> list = q.getResultList();
            List<AjustementDetailDTO> data = list.stream().map(AjustementDetailDTO::new).collect(Collectors.toList());
            json.put("total", list.size());
            json.put("data", new JSONArray(data));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("total", 0);
            json.put("data", new JSONArray());
        }
        return json;
    }

    @Override
    public JSONObject annulerAjustement(String id) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        try {

            TAjustement ajustement = emg.find(TAjustement.class, id, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
            // meme regle que v1 (demandes des applications mobiles, 14) : un ajustement cloture ne s'annule pas
            if (ajustement != null && !util.Constant.STATUT_IS_PROGRESS.equals(ajustement.getStrSTATUT())) {
                return json.put("success", false).put("code", "ETAT").put("msg",
                        "Ajustement clôturé : il ne s'annule pas (le stock a déjà été corrigé).");
            }
            List<TAjustementDetail> ajustementDetails = findAjustementDetailsByParenId(id, emg);

            ajustementDetails.forEach(c -> {
                emg.remove(c);
            });
            emg.remove(ajustement);

            return json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            contexte.setRollbackOnly();
            return json.put("success", false).put("msg", "Opération a échoué");
        }
    }

    public boolean checkIsVentePossible(TFamilleStock OTFamilleStock, int qte) {
        return OTFamilleStock.getIntNUMBERAVAILABLE() >= qte;
    }

    private List<TPreenregistrementDetail> getTPreenregistrementDetail(TPreenregistrement tp, EntityManager emg) {
        try {
            return emg.createQuery(
                    "SELECT t FROM TPreenregistrementDetail t WHERE  t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1")
                    .setParameter(1, tp.getLgPREENREGISTREMENTID()).getResultList();

        } catch (Exception ex) {
            return Collections.emptyList();
        }

    }

    public TFamilleStock findByParent(String parentId, String emplecementId, EntityManager emg) {
        TFamilleStock familleStock = null;
        try {
            TypedQuery<TFamilleStock> query = emg.createQuery(
                    "SELECT t FROM TFamilleStock t WHERE  t.lgFAMILLEID.lgFAMILLEPARENTID = ?1 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT='enable' ORDER BY t.dtCREATED DESC",
                    TFamilleStock.class);
            query.setParameter(1, parentId);
            query.setParameter(2, emplecementId);
            query.setMaxResults(1);
            familleStock = query.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return familleStock;
    }

    private void updateStockDepot(TUser ooTUser, TFamille tFamille, Integer qty, TEmplacement tmplacement,
            EntityManager emg) {
        Integer initStock = 0, qteFinale = 0;
        TFamilleStock familleStock;

        boolean isDetail = (tFamille.getLgFAMILLEPARENTID() != null && !"".equals(tFamille.getLgFAMILLEPARENTID()));
        familleStock = findByProduitId(tFamille.getLgFAMILLEID(), tmplacement.getLgEMPLACEMENTID());
        if (familleStock != null) {
            initStock = familleStock.getIntNUMBERAVAILABLE();
            familleStock.setIntNUMBERAVAILABLE(familleStock.getIntNUMBERAVAILABLE() + qty);
            qteFinale = familleStock.getIntNUMBERAVAILABLE();
            familleStock.setIntNUMBER(familleStock.getIntNUMBERAVAILABLE());
            familleStock.setDtUPDATED(new Date());
            emg.merge(familleStock);
        }
        if (familleStock == null) {
            if (isDetail) {
                familleStock = findByParent(tFamille.getLgFAMILLEPARENTID(), tmplacement.getLgEMPLACEMENTID(), emg);
                if (familleStock == null) {
                    createStock(tFamille, qty, tmplacement, emg);
                    qteFinale = qty;
                } else {
                    initStock = familleStock.getIntNUMBERAVAILABLE();
                    familleStock.setIntNUMBERAVAILABLE(familleStock.getIntNUMBERAVAILABLE() + qty);
                    familleStock.setIntNUMBER(familleStock.getIntNUMBERAVAILABLE());
                    familleStock.setDtUPDATED(new Date());
                    emg.merge(familleStock);
                    qteFinale = familleStock.getIntNUMBERAVAILABLE();
                }
            } else {
                familleStock = createStock(tFamille, qty, tmplacement, emg);
                qteFinale = qty;
                TFamille child = findByParent(tFamille.getLgFAMILLEID(), emg);
                if (child != null) {
                    familleStock = findByParent(tFamille.getLgFAMILLEID(), tmplacement.getLgEMPLACEMENTID(), emg);
                    if (familleStock == null) {
                        createStock(child, 0, tmplacement, emg);
                    }
                }

            }

        }
        saveMvtProduit(familleStock.getLgFAMILLESTOCKID(), getTypemvtproduitByID(DateConverter.ENTREE_EN_STOCK),
                tFamille, ooTUser, tmplacement, qty, initStock, qteFinale, emg, 0, true);
    }

    @Override
    public TFamilleStock findStock(String oTFamille, TEmplacement emplacement) {
        try {
            Query query = this.getEmg().createQuery(
                    "SELECT t FROM TFamilleStock t WHERE  t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT='enable' ORDER BY t.dtCREATED DESC");
            query.setParameter(1, oTFamille);
            query.setParameter(2, emplacement.getLgEMPLACEMENTID());
            query.setMaxResults(1);
            TFamilleStock familleStock = (TFamilleStock) query.getSingleResult();
            LOG.log(Level.INFO, "familleStock {0} ", new Object[] { familleStock });
            return familleStock;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    private HMvtProduit findByItemVenteId(String idVenteItem) {
        TypedQuery<HMvtProduit> tq = getEmg().createQuery("SELECT o FROM HMvtProduit o WHERE o.pkey=?1 ",
                HMvtProduit.class);
        tq.setParameter(1, idVenteItem);
        tq.setMaxResults(1);
        return tq.getSingleResult();
    }

    @Override
    public void updateVenteStock(TUser tu, List<TPreenregistrementDetail> list) throws Exception {
        list.stream().forEach(it -> {
            HMvtProduit old = findByItemVenteId(it.getLgPREENREGISTREMENTDETAILID());
            saveMvtProduit(it.getLgPREENREGISTREMENTDETAILID(), old, tu);
            updatefamillenbvente(old.getFamille(), old.getQteMvt(), true);
        });
    }

    public void saveMvtProduit(String pkey, HMvtProduit old, TUser lgUSERID) {
        HMvtProduit h = new HMvtProduit();
        h.setUuid(UUID.randomUUID().toString());
        h.setCreatedAt(old.getCreatedAt());
        h.setEmplacement(old.getEmplacement());
        h.setLgUSERID(lgUSERID);
        h.setFamille(old.getFamille());
        h.setMvtDate(old.getMvtDate());
        h.setValeurTva(old.getValeurTva());
        h.setTypemvtproduit(old.getTypemvtproduit());
        h.setPrixUn(old.getPrixUn());
        h.setPrixAchat(old.getPrixAchat());
        h.setQteMvt(old.getQteMvt());
        h.setQteDebut(old.getQteDebut());
        h.setChecked(old.getChecked());
        h.setPkey(pkey);
        h.setQteFinale(old.getQteFinale());
        getEmg().persist(h);
    }

    @Override
    public void saveMvtProduit(String venteId, LocalDateTime dateVente, TFamille famille, TUser lgUSERID,
            TEmplacement emplacement, Integer qteMvt, Integer qteDebut, Integer qteFinale, Integer valeurTva,
            boolean checked) {
        HMvtProduit h = new HMvtProduit();
        h.setUuid(UUID.randomUUID().toString());
        h.setCreatedAt(dateVente);
        h.setEmplacement(emplacement);
        h.setLgUSERID(lgUSERID);
        h.setFamille(famille);
        h.setMvtDate(dateVente.toLocalDate());
        h.setValeurTva(valeurTva);
        h.setTypemvtproduit(getTypemvtproduitByID(DateConverter.VENTE));
        h.setPrixUn(famille.getIntPRICE());
        h.setPrixAchat(famille.getIntPAF());
        h.setQteMvt(qteMvt);
        h.setQteDebut(qteDebut);
        h.setChecked(checked);
        h.setPkey(venteId);
        h.setQteFinale(qteFinale);
        getEmg().persist(h);
    }
}
