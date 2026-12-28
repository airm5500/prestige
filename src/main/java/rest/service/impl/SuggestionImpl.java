/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.ArticleDTO;
import commonTasks.dto.VenteDetailsDTO;
import dal.*;
import dal.enumeration.TypeLog;
import java.math.BigDecimal;
import java.math.BigInteger;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.LongAdder;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.FlushModeType;
import javax.persistence.NoResultException;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.Tuple;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.*;

import org.apache.commons.collections4.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.ProductStateService;
import rest.service.SessionHelperService;
import rest.service.SuggestionService;
import rest.service.dto.ArticleCsvDTO;
import rest.service.dto.SuggestionDTO;
import rest.service.dto.SuggestionOrderDetailDTO;

import rest.service.dto.SuggestionsDTO;
import util.Constant;
import static util.Constant.*;
import util.DateConverter;

import util.FunctionUtils;

/**
 * @author Kobena
 */
@Stateless
public class SuggestionImpl implements SuggestionService {

    private static final Logger LOG = Logger.getLogger(SuggestionImpl.class.getName());

    /** Plan du 20/12, point 2 : annulation de toute la fusion en cas d'echec (voir mergeSuggestionSelection). */
    @javax.annotation.Resource
    private javax.ejb.SessionContext contexteFusion;
    /**
     * Plan du 20/12, point 2 : provenance du dernier lot de fusion dont la suggestion est la cible (reference, statut
     * et mode d'origine de chaque suggestion fusionnee, dans l'ordre), null si elle n'est pas issue d'une fusion. Relue
     * par FusionSuggestions.decoder pour la bulle (i).
     */
    static final String PROVENANCE_CIBLE = "(SELECT GROUP_CONCAT(CONCAT_WS('" + FusionSuggestions.SEP_CHAMP
            + "', IFNULL(x.str_REF, ''), IFNULL(x.str_STATUT_ORIGINE, ''), IFNULL(x.str_MODE_ORIGINE, '')) ORDER BY x.int_ORDRE"
            + " SEPARATOR '" + FusionSuggestions.SEP_SOURCE + "') FROM t_suggestion_fusion x"
            + " WHERE x.lg_CIBLE_ID = o.lg_SUGGESTION_ORDER_ID AND x.str_LOT = (SELECT MAX(y.str_LOT)"
            + " FROM t_suggestion_fusion y WHERE y.lg_CIBLE_ID = o.lg_SUGGESTION_ORDER_ID))";

    /**
     * Audit du 24/12 : reference, ou un produit de la suggestion (CIP, nom, EAN), cherche dans une sous-requete :
     * filtrer les lignes jointes faussait le nombre de lignes, la quantite et les montants affiches.
     */
    static final String RECHERCHE_SUGGESTION = " (o.`str_REF` LIKE ?1 OR EXISTS (SELECT 1 FROM t_suggestion_order_details dr"
            + " JOIN t_famille fr ON fr.lg_FAMILLE_ID=dr.lg_FAMILLE_ID WHERE dr.lg_SUGGESTION_ORDER_ID=o.lg_SUGGESTION_ORDER_ID"
            + " AND (fr.int_CIP LIKE ?1 OR fr.str_NAME LIKE ?1 OR fr.int_EAN13 LIKE ?1))) ";

    private static final String SUGGESTION_QUERY = "SELECT g.int_DATE_BUTOIR_ARTICLE AS dateButoir, SUM(d.`int_NUMBER` * d.`int_PRICE_DETAIL`) AS montantVente,SUM(d.`int_NUMBER` * d.`int_PAF_DETAIL`) AS montantAchat, o.`lg_SUGGESTION_ORDER_ID` AS id,o.`str_REF` AS reference,o.`str_STATUT` AS statut, DATE_FORMAT(o.`dt_CREATED`, '%d/%m/%Y') AS dateSuggession,DATE_FORMAT(o.`dt_CREATED`, '%k:%i:%s') AS heureSuggession, COUNT(d.`lg_SUGGESTION_ORDER_DETAILS_ID`) AS itemCount , SUM(d.`int_NUMBER`) AS productCount,o.`lg_GROSSISTE_ID` AS grossisteId,g.str_LIBELLE AS libelleGrossiste, IFNULL(o.`str_COMMENTAIRE`, '') AS commentaire, DATE_FORMAT(o.`dt_COMMANDEE`, '%d/%m/%Y %H:%i') AS dateCommande, o.`str_MODE_COMMANDE` AS modeCommande, o.`lg_ORDER_ID` AS commandeId, DATE_FORMAT(o.`dt_CLOTURE`, '%d/%m/%Y %H:%i') AS dateCloture, "
            + PROVENANCE_CIBLE
            + " AS fusionSources, CAST(NULL AS CHAR) AS fusionneeDans, o.str_DEJA_COMMANDEE AS dejaCommandee FROM  t_suggestion_order_details d JOIN t_suggestion_order o ON o.`lg_SUGGESTION_ORDER_ID`=d.`lg_SUGGESTION_ORDER_ID` JOIN t_famille f ON f.`lg_FAMILLE_ID`=d.`lg_FAMILLE_ID` JOIN t_grossiste g ON o.`lg_GROSSISTE_ID`=g.`lg_GROSSISTE_ID` WHERE o.`str_STATUT` IN ('is_Process','auto','pending','cloturee','commandee') AND (?2 = '' OR o.`str_STATUT` = ?2) AND "
            + RECHERCHE_SUGGESTION + " GROUP BY id ORDER BY o.`dt_UPDATED` desc";
    /**
     * Plan du 20/12, point 2 : les suggestions fusionnees (gardees sans ligne) ne sont pas dans la liste par defaut ;
     * le filtre « Fusionnée » les montre par cette requete, recherche sur la reference seule. Memes colonnes que
     * SUGGESTION_QUERY ; fusionneeDans : reference de la cible, statut et mode d'origine, date de la fusion.
     */
    private static final String SUGGESTION_FUSIONNEES_QUERY = "SELECT g.int_DATE_BUTOIR_ARTICLE AS dateButoir, 0 AS montantVente,"
            + " 0 AS montantAchat, o.lg_SUGGESTION_ORDER_ID AS id, o.str_REF AS reference, o.str_STATUT AS statut,"
            + " DATE_FORMAT(o.dt_CREATED, '%d/%m/%Y') AS dateSuggession, DATE_FORMAT(o.dt_CREATED, '%k:%i:%s') AS heureSuggession,"
            + " 0 AS itemCount, 0 AS productCount, o.lg_GROSSISTE_ID AS grossisteId, g.str_LIBELLE AS libelleGrossiste,"
            + " IFNULL(o.str_COMMENTAIRE, '') AS commentaire, DATE_FORMAT(o.dt_COMMANDEE, '%d/%m/%Y %H:%i') AS dateCommande,"
            + " o.str_MODE_COMMANDE AS modeCommande, o.lg_ORDER_ID AS commandeId, DATE_FORMAT(o.dt_CLOTURE, '%d/%m/%Y %H:%i') AS dateCloture,"
            + " CAST(NULL AS CHAR) AS fusionSources, (SELECT CONCAT_WS('" + FusionSuggestions.SEP_CHAMP
            + "', IFNULL(x.str_REF_CIBLE, ''),"
            + " IFNULL(x.str_STATUT_ORIGINE, ''), IFNULL(x.str_MODE_ORIGINE, ''), DATE_FORMAT(x.dt_FUSION, '%d/%m/%Y %H:%i'))"
            + " FROM t_suggestion_fusion x WHERE x.lg_SOURCE_ID = o.lg_SUGGESTION_ORDER_ID AND x.lg_CIBLE_ID <> o.lg_SUGGESTION_ORDER_ID"
            + " ORDER BY x.str_LOT DESC LIMIT 1) AS fusionneeDans, CAST(NULL AS CHAR) AS dejaCommandee"
            + " FROM t_suggestion_order o JOIN t_grossiste g ON o.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID"
            + " WHERE o.str_STATUT = 'fusionnee' AND o.str_REF LIKE ?1 ORDER BY o.dt_UPDATED DESC";

    private static final String SUGGESTION_FUSIONNEES_COUNT = "SELECT COUNT(*) FROM t_suggestion_order o"
            + " JOIN t_grossiste g ON o.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID WHERE o.str_STATUT = 'fusionnee' AND o.str_REF LIKE ?1";

    private static final String SUGGESTION_QUERY_COUNT = "SELECT COUNT( distinct o.`lg_SUGGESTION_ORDER_ID`) AS COUNT_SUGGESTION  FROM  t_suggestion_order_details d JOIN t_suggestion_order o ON o.`lg_SUGGESTION_ORDER_ID`=d.`lg_SUGGESTION_ORDER_ID` JOIN t_famille f ON f.`lg_FAMILLE_ID`=d.`lg_FAMILLE_ID` JOIN t_grossiste g ON o.`lg_GROSSISTE_ID`=g.`lg_GROSSISTE_ID` WHERE o.`str_STATUT` IN ('is_Process','auto','pending','cloturee','commandee') AND (?2 = '' OR o.`str_STATUT` = ?2) AND "
            + RECHERCHE_SUGGESTION;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private ProductStateService productStateService;
    @EJB
    private SessionHelperService sessionHelperService;
    @EJB
    private rest.service.LogService logService;
    @EJB
    private EcritureSuggestionLots ecritureLots;

    public EntityManager getEmg() {
        return em;
    }

    @Override
    public Integer getQuantityReapportByCodeGestionArticle(TFamilleStock oFamilleStock, TFamille famille) {
        int result;
        int totalJourVente = 0;
        int buttoirChoisi;
        int moisHisto;
        Integer qteReappro = 0;
        int seuilMinCalcule;
        int qteVenteArticle = 0;
        int qteVenteJour;
        try {
            List<TCoefficientPonderation> lstTCoefficientPonderations;

            int dayOfMonth = LocalDate.now().getDayOfMonth();

            TCodeGestion oCodeGestion = famille.getLgCODEGESTIONID();
            moisHisto = oCodeGestion.getIntMOISHISTORIQUEVENTE();
            // choix du butoir
            if (dayOfMonth > oCodeGestion.getIntDATEBUTOIRARTICLE()) {
                buttoirChoisi = oFamilleStock.getLgFAMILLEID().getLgGROSSISTEID().getIntDATEBUTOIRARTICLE();
                result = buttoirChoisi - dayOfMonth;

                if (!(result < oCodeGestion.getIntJOURSCOUVERTURESTOCK())) {
                    result = oCodeGestion.getIntJOURSCOUVERTURESTOCK();
                }

                if (oCodeGestion.getLgOPTIMISATIONQUANTITEID().getStrCODEOPTIMISATION().equals("1")) {
                    totalJourVente = nombresJourVente(LocalDate.now().minusMonths(moisHisto)).stream()
                            .map(TCalendrier::getIntNUMBERJOUR).reduce(0, Integer::sum);
                    qteVenteArticle += quantiteVendue(LocalDate.now().minusMonths(moisHisto), LocalDate.now(),
                            famille.getLgFAMILLEID());

                    if (famille.getBoolDECONDITIONNEEXIST() == 1) {

                        try {
                            double finalQty = Math
                                    .ceil(quantiteDeconditionnesVentes(LocalDate.now().minusMonths(moisHisto),
                                            LocalDate.now(), famille) / famille.getIntNUMBERDETAIL());
                            qteVenteArticle += (int) finalQty;
                        } catch (Exception e) {
                        }

                    }

                } else if (oCodeGestion.getLgOPTIMISATIONQUANTITEID().getStrCODEOPTIMISATION().equalsIgnoreCase("2")) {
                    lstTCoefficientPonderations = getListTCoefficientPonderation(oCodeGestion.getLgCODEGESTIONID());
                    moisHisto = oCodeGestion.getIntMOISHISTORIQUEVENTE();
                    if (lstTCoefficientPonderations.size() < oCodeGestion.getIntMOISHISTORIQUEVENTE()) {
                        moisHisto = lstTCoefficientPonderations.size();
                    }
                    qteVenteArticle += quantiteVendue(LocalDate.now().minusMonths(moisHisto), LocalDate.now(),
                            famille.getLgFAMILLEID());

                    if (famille.getBoolDECONDITIONNEEXIST() == 1) {

                        try {
                            double finalQty = Math
                                    .ceil(quantiteDeconditionnesVentes(LocalDate.now().minusMonths(moisHisto),
                                            LocalDate.now(), famille) / famille.getIntNUMBERDETAIL());
                            qteVenteArticle += (int) finalQty;
                        } catch (Exception e) {
                        }

                    }
                    qteVenteArticle = qteVenteArticle * 2;// a revoir

                    totalJourVente = nombresJourVente(LocalDate.now().minusMonths(moisHisto)).stream()
                            .map(TCalendrier::getIntNUMBERJOUR).reduce(0, Integer::sum);
                }

            } else {
                buttoirChoisi = oCodeGestion.getIntDATEBUTOIRARTICLE();
                result = buttoirChoisi - dayOfMonth;
                if (oCodeGestion.getIntDATELIMITEEXTRAPOLATION() <= dayOfMonth) {
                    totalJourVente = nombresJourVente(LocalDate.now()).stream().map(TCalendrier::getIntNUMBERJOUR)
                            .reduce(0, Integer::sum);
                    qteVenteArticle += quantiteVendue(LocalDate.now().minusMonths(moisHisto), LocalDate.now(),
                            famille.getLgFAMILLEID());

                    if (famille.getBoolDECONDITIONNEEXIST() == 1) {

                        try {
                            Double finalQty = Math
                                    .ceil(quantiteDeconditionnesVentes(LocalDate.now().minusMonths(moisHisto),
                                            LocalDate.now(), famille) / famille.getIntNUMBERDETAIL());
                            qteVenteArticle += finalQty.intValue();
                        } catch (Exception e) {
                        }

                    }
                    qteVenteArticle = qteVenteArticle * oCodeGestion.getIntCOEFFICIENTPONDERATION();// a revoir
                    moisHisto++;
                }
            }
            qteVenteJour = qteVenteArticle / totalJourVente;
            seuilMinCalcule = qteVenteJour * result;
            if (oCodeGestion.getBoolOPTIMISATIONSEUILCMDE()) {
                seuilMinCalcule = qteVenteJour * famille.getLgGROSSISTEID().getIntDELAIREAPPROVISIONNEMENT();
                if (seuilMinCalcule > oFamilleStock.getIntNUMBERAVAILABLE()) {
                    qteReappro = qteVenteJour * result;
                    qteReappro = (seuilMinCalcule - oFamilleStock.getIntNUMBERAVAILABLE()) + qteReappro;

                    Double qteReappro2 = Math
                            .ceil(qteReappro + ((famille.getLgGROSSISTEID().getIntCOEFSECURITY() * qteReappro) / 100));
                    qteReappro = qteReappro2.intValue();
                }
            } else {
                if (oFamilleStock.getLgFAMILLEID().getIntSEUILMIN() > oFamilleStock.getIntNUMBERAVAILABLE()) {
                    Double qteReapp = Math
                            .ceil((famille.getIntSEUILMIN() - oFamilleStock.getIntNUMBERAVAILABLE()) + seuilMinCalcule);
                    qteReappro = qteReapp.intValue();
                }
            }
        } catch (Exception e) {
        }
        return qteReappro;
    }

    private List<TCoefficientPonderation> getListTCoefficientPonderation(String code) {
        List<TCoefficientPonderation> lst = new ArrayList<>();
        try {
            lst = this.getEmg().createQuery(
                    "SELECT t FROM TCoefficientPonderation t WHERE t.lgCODEGESTIONID.lgCODEGESTIONID = ?1 AND t.strSTATUT = ?2 ORDER BY t.intINDICEMONTH ASC")
                    .setParameter(1, code).setParameter(2, STATUT_ENABLE).getResultList();
        } catch (Exception e) {

        }
        return lst;
    }

    public TCalendrier getTCalendrier(String monthId, int year) {
        TCalendrier oTCalendrier = null;
        try {
            oTCalendrier = (TCalendrier) this.getEmg()
                    .createQuery("SELECT t FROM TCalendrier t WHERE t.lgMONTHID.lgMONTHID = ?1 AND t.intANNEE = ?2")
                    .setParameter(1, monthId).setParameter(2, year).getSingleResult();
        } catch (Exception e) {
            //
        }
        return oTCalendrier;
    }

    public TSuggestionOrder createSuggestionOrder(TGrossiste grossiste, String strSTATUT) {
        return nouvelleEntete(getEmg(), grossiste, strSTATUT);
    }

    /** En-tete de suggestion, dans le contexte de persistance donne (aussi celui d'EcritureSuggestionLots). */
    static TSuggestionOrder nouvelleEntete(EntityManager em, TGrossiste grossiste, String strSTATUT) {
        return nouvelleEntete(em, UUID.randomUUID().toString(), grossiste, strSTATUT);
    }

    /** Meme en-tete, identifiant choisi par l'appelant (EcritureSuggestionLots : cree avec sa premiere ligne). */
    static TSuggestionOrder nouvelleEntete(EntityManager em, String id, TGrossiste grossiste, String strSTATUT) {
        TSuggestionOrder suggestionOrder = new TSuggestionOrder();
        suggestionOrder.setLgSUGGESTIONORDERID(id);
        suggestionOrder.setStrREF("REF_" + DateConverter.getShortId(7));
        suggestionOrder.setLgGROSSISTEID(grossiste);
        suggestionOrder.setStrSTATUT(strSTATUT);
        suggestionOrder.setDtCREATED(new Date());
        suggestionOrder.setDtUPDATED(suggestionOrder.getDtCREATED());
        em.persist(suggestionOrder);
        return suggestionOrder;
    }

    private TSuggestionOrder checkSuggestionGrossiteExiste(String lgGROSSISTEID) {

        try {
            TypedQuery<TSuggestionOrder> q = this.getEmg().createQuery(
                    "SELECT t FROM TSuggestionOrder t WHERE t.lgGROSSISTEID.lgGROSSISTEID =?1  AND t.strSTATUT = ?2 ORDER BY t.dtUPDATED DESC ",
                    TSuggestionOrder.class);

            q.setMaxResults(1).setParameter(1, lgGROSSISTEID).setParameter(2, STATUT_AUTO);
            return q.getSingleResult();

        } catch (Exception e) {
            LOG.info(e.getLocalizedMessage());
            return null;

        }

    }

    private TSuggestionOrderDetails isProductExistInSomeSuggestion(String lgFamilleId, String suggestionOrderId) {
        TSuggestionOrderDetails oTSuggestionOrderDetails = null;
        try {
            oTSuggestionOrderDetails = (TSuggestionOrderDetails) getEmg().createQuery(
                    "SELECT t FROM TSuggestionOrderDetails t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgSUGGESTIONORDERID.lgSUGGESTIONORDERID = ?2")
                    .setParameter(1, lgFamilleId).setParameter(2, suggestionOrderId).setMaxResults(1).getSingleResult();

        } catch (Exception e) {

        }
        return oTSuggestionOrderDetails;
    }

    private TSuggestionOrderDetails addToTSuggestionOrderDetails(TFamille famille, TGrossiste oTGrossiste,
            TSuggestionOrder oTSuggestionOrder, int qteSuggere) {
        TSuggestionOrderDetails oTSuggestionOrderDetails = isProductExistInSomeSuggestion(famille.getLgFAMILLEID(),
                oTSuggestionOrder.getLgSUGGESTIONORDERID());
        if (oTSuggestionOrderDetails == null) {
            createTSuggestionOrderDetails(oTSuggestionOrder, famille, oTGrossiste, qteSuggere);
        } else {
            oTSuggestionOrderDetails.setIntNUMBER(qteSuggere);
            oTSuggestionOrderDetails.setIntPRICE(qteSuggere * oTSuggestionOrderDetails.getIntPAFDETAIL());
            oTSuggestionOrderDetails.setDtUPDATED(new Date());

            getEmg().merge(oTSuggestionOrderDetails);
        }

        return oTSuggestionOrderDetails;
    }

    @Override
    public void makeSuggestionAuto(String oTPreenregistrement) {
        EntityManager emg = this.getEmg();
        try {
            TPreenregistrement preenregistrement = emg.find(TPreenregistrement.class, oTPreenregistrement);
            TUser user = preenregistrement.getLgUSERID();
            List<TPreenregistrementDetail> list = new ArrayList<>(
                    preenregistrement.getTPreenregistrementDetailCollection());
            makeSuggestionAuto(list, user.getLgEMPLACEMENTID());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }
    }

    public TFamilleStock findStock(String oTFamille, TEmplacement emplacement) {

        try {
            Query query = this.getEmg().createQuery(
                    "SELECT t FROM TFamilleStock t WHERE  t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.strSTATUT='enable' AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2");
            query.setParameter(1, oTFamille);
            query.setParameter(2, emplacement.getLgEMPLACEMENTID());
            /*
             * un produit sans stock a cet emplacement n'est pas une erreur : null, sans trace GRAVE ; plusieurs stocks
             * actifs restent signales et donnent null, comme avant
             */
            List<?> stocks = query.setMaxResults(2).getResultList();
            if (stocks.size() > 1) {
                LOG.log(Level.WARNING, "Plusieurs stocks actifs pour le produit {0}", oTFamille);
            }
            return stocks.size() == 1 ? (TFamilleStock) stocks.get(0) : null;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    public void makeSuggestionAuto0(List<TPreenregistrementDetail> list, TEmplacement emplacementId) {

        try {

            list.forEach(item -> {
                TFamille famille = item.getLgFAMILLEID();
                TFamilleStock familleStock = findStock(famille.getLgFAMILLEID(), emplacementId);
                if (familleStock != null) {
                    makeSuggestionAuto(familleStock, famille);
                }

            });

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
    }

    @Override
    public void makeSuggestionAuto(List<TPreenregistrementDetail> list, TEmplacement emplacementId) {

        try {

            list.forEach(item -> {
                TFamille famille = item.getLgFAMILLEID();

                if (StringUtils.isNotEmpty(famille.getLgFAMILLEPARENTID()) && famille.getBoolDECONDITIONNE() == 1) {
                    famille = this.getEmg().find(TFamille.class, famille.getLgFAMILLEPARENTID());
                }

                TFamilleStock familleStock = findStock(famille.getLgFAMILLEID(), emplacementId);
                if (familleStock != null) {
                    makeSuggestionAuto(familleStock, famille);
                }

            });

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
    }

    @Override
    public void proccessSuggetion(TFamille famille, TEmplacement emplacementId) {

        if (StringUtils.isNotEmpty(famille.getLgFAMILLEPARENTID()) && famille.getBoolDECONDITIONNE() == 1) {
            famille = this.getEmg().find(TFamille.class, famille.getLgFAMILLEPARENTID());
        }
        TFamilleStock familleStock = findStock(famille.getLgFAMILLEID(), emplacementId);
        if (familleStock != null) {
            makeSuggestionAuto(familleStock, famille);
        }

    }

    @Override
    public int quantiteProposee(String familleId, TEmplacement emplacement) {
        TFamille famille = getEmg().find(TFamille.class, familleId);
        TFamilleStock stock = famille == null ? null : findStock(familleId, emplacement);
        return stock == null ? 0 : calcQteReappro(stock, famille);
    }

    @Override
    public Map<String, List<String>> creerDepuisSousSeuil(List<String> famillesIds, TEmplacement emplacement,
            String commentaire, List<String> suite) {
        Map<String, TSuggestionOrder> parGrossiste = new LinkedHashMap<>();
        for (String id : suite) {
            TSuggestionOrder s = getEmg().find(TSuggestionOrder.class, id);
            if (s != null && s.getLgGROSSISTEID() != null) {
                parGrossiste.putIfAbsent(s.getLgGROSSISTEID().getLgGROSSISTEID(), s);
            }
        }
        Map<String, List<String>> ajoutes = new LinkedHashMap<>();
        for (String id : famillesIds) {
            TFamille famille = getEmg().find(TFamille.class, id);
            TFamilleStock stock = famille == null || famille.getLgGROSSISTEID() == null ? null
                    : findStock(id, emplacement);
            if (stock == null) {
                continue;
            }
            TGrossiste grossiste = famille.getLgGROSSISTEID();
            TSuggestionOrder suggestion = parGrossiste.get(grossiste.getLgGROSSISTEID());
            if (suggestion == null) {
                suggestion = createSuggestionOrder(grossiste, STATUT_IS_PROGRESS);
                suggestion.setStrCOMMENTAIRE(commentaire);
                getEmg().flush();
                getEmg().createNativeQuery(
                        "UPDATE t_suggestion_order SET str_ORIGINE = ?1 WHERE lg_SUGGESTION_ORDER_ID = ?2")
                        .setParameter(1, rest.service.suggestion.SousSeuilADecider.ORIGINE)
                        .setParameter(2, suggestion.getLgSUGGESTIONORDERID()).executeUpdate();
                parGrossiste.put(grossiste.getLgGROSSISTEID(), suggestion);
            }
            createTSuggestionOrderDetails(suggestion, famille, grossiste, calcQteReappro(stock, famille));
            ajoutes.computeIfAbsent(suggestion.getLgSUGGESTIONORDERID(), k -> new ArrayList<>()).add(id);
        }
        return ajoutes;
    }

    /** Utilisateur de la session, ou null hors session (tache de fond). */
    private String utilisateurCourant() {
        try {
            TUser u = sessionHelperService.getCurrentUser();
            return u == null ? null : u.getLgUSERID();
        } catch (Exception e) {
            return null;
        }
    }

    private void update(TSuggestionOrder oSuggestionOrder) {
        oSuggestionOrder.setDtUPDATED(new Date());
        getEmg().merge(oSuggestionOrder);
    }

    private boolean checkQteSeuilCondition(TFamilleStock oFamilleStock, TFamille famille) {
        Integer stock = stockACommander(oFamilleStock, famille);
        // plan du 08/11 (11.2) : meme regle que « Nettoyer la suggestion » (RegleSeuilSuggestion)
        return rest.service.suggestion.RegleSeuilSuggestion.declenche(stock, famille.getIntSEUILMIN(),
                getOptionSuggestion().getValue());
    }

    /**
     * Stock a comparer au seuil de commande : rayon, plus la reserve quand le produit y est gere (retours du 13/10,
     * point 7). Un produit dont la reserve couvre le seuil ne se commande pas : c'est un reassort reserve -> rayon,
     * plafonne a la capacite du rayon (suggestions de la reserve), qui le remet en rayon.
     */
    private Integer stockACommander(TFamilleStock oFamilleStock, TFamille famille) {
        int rayon = oFamilleStock.getIntNUMBERAVAILABLE() == null ? 0 : oFamilleStock.getIntNUMBERAVAILABLE();
        if (!Boolean.TRUE.equals(famille.getBoolRESERVE()) || oFamilleStock.getLgEMPLACEMENTID() == null) {
            return rayon;
        }
        return rayon + stockReserve(famille.getLgFAMILLEID(), oFamilleStock.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
    }

    private int stockReserve(String familleId, String emplacementId) {
        try {
            Object total = getEmg()
                    .createNativeQuery("SELECT COALESCE(SUM(int_NUMBER), 0) FROM t_type_stock_famille"
                            + " WHERE lg_FAMILLE_ID = ?1 AND lg_EMPLACEMENT_ID = ?2 AND lg_TYPE_STOCK_ID = '2'"
                            + " AND str_STATUT = 'enable'")
                    .setParameter(1, familleId).setParameter(2, emplacementId).getSingleResult();
            return total == null ? 0 : Math.max(0, ((Number) total).intValue());
        } catch (Exception e) {
            LOG.log(Level.WARNING, "stockReserve " + familleId, e);
            return 0;
        }
    }

    @Override
    public void makeSuggestionAuto(TFamilleStock oFamilleStock, TFamille famille) {
        if (famille.getBoolDECONDITIONNE() == 1 || !STATUT_ENABLE.equals(famille.getStrSTATUT())) {
            return;
        }
        // bool_SUGGERABLE = false -> jamais suggere meme si le seuil est atteint
        if (famille.getBoolSUGGERABLE() != null && !famille.getBoolSUGGERABLE()) {
            return;
        }

        if (Objects.nonNull(famille.getIntSEUILMIN()) && checkQteSeuilCondition(oFamilleStock, famille)
                && !remisDepuisSousSeuil(famille.getLgFAMILLEID())) {

            int statut = verifierProduitDansLeProcessusDeCommande(famille);
            if (statut == 0 || statut == 1) {
                TSuggestionOrder oSuggestionOrder;
                int intQTEASUGGERE;
                TGrossiste grossiste = famille.getLgGROSSISTEID();
                if (grossiste != null) {
                    oSuggestionOrder = checkSuggestionGrossiteExiste(grossiste.getLgGROSSISTEID());
                    if (statut == 0) {
                        intQTEASUGGERE = calcQteReappro(oFamilleStock, famille);
                        if (oSuggestionOrder == null) {
                            oSuggestionOrder = createSuggestionOrder(grossiste, STATUT_AUTO);
                            createTSuggestionOrderDetails(oSuggestionOrder, famille, grossiste, intQTEASUGGERE);
                        } else {
                            addToTSuggestionOrderDetails(famille, grossiste, oSuggestionOrder, intQTEASUGGERE);
                            update(oSuggestionOrder);
                        }
                    } else {
                        if (oSuggestionOrder != null) {
                            intQTEASUGGERE = calcQteReappro(oFamilleStock, famille);
                            addToTSuggestionOrderDetails(famille, grossiste, oSuggestionOrder, intQTEASUGGERE);
                            update(oSuggestionOrder);
                        }

                    }
                }

            }
        }
    }

    private TFamilleGrossiste findOrCreateFamilleGrossiste(TFamille lgFAMILLEID, TGrossiste lgGROSSISTEID) {
        return findOrCreateFamilleGrossiste(getEmg(), lgFAMILLEID, lgGROSSISTEID);
    }

    private TSuggestionOrderDetails initTSuggestionOrderDetail(TSuggestionOrder suggestionOrder, TFamille famille,
            TGrossiste grossiste, int intNumber) {
        return initTSuggestionOrderDetail(getEmg(), suggestionOrder, famille, grossiste, intNumber,
                findOrCreateFamilleGrossiste(famille, grossiste));
    }

    private TSuggestionOrderDetails initTSuggestionOrderDetail(TSuggestionOrder suggestionOrder, TFamille famille,
            TGrossiste grossiste, int intNumber, Map<String, List<TFamilleGrossiste>> couples) {
        return initTSuggestionOrderDetail(getEmg(), suggestionOrder, famille, grossiste, intNumber, couples);
    }

    /*
     * Ecriture des couples et des lignes : methodes statiques sur le contexte de persistance donne, pour que
     * EcritureSuggestionLots (une transaction par produit) ecrive exactement les memes lignes que le reste du service.
     */
    static TFamilleGrossiste findOrCreateFamilleGrossiste(EntityManager em, TFamille lgFAMILLEID,
            TGrossiste lgGROSSISTEID) {
        TFamilleGrossiste oTFamilleGrossiste;
        try {
            Query qry = em.createQuery(
                    "SELECT DISTINCT t FROM TFamilleGrossiste t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgGROSSISTEID.lgGROSSISTEID = ?2  AND t.strSTATUT = ?3 ")
                    .setParameter(1, lgFAMILLEID.getLgFAMILLEID()).setParameter(2, lgGROSSISTEID.getLgGROSSISTEID())
                    .setParameter(3, STATUT_ENABLE);
            qry.setMaxResults(1);
            oTFamilleGrossiste = (TFamilleGrossiste) qry.getSingleResult();

        } catch (Exception e) {
            oTFamilleGrossiste = creerFamilleGrossiste(em, lgFAMILLEID, lgGROSSISTEID);
        }

        return oTFamilleGrossiste;
    }

    static TFamilleGrossiste creerFamilleGrossiste(EntityManager em, TFamille lgFAMILLEID, TGrossiste lgGROSSISTEID) {
        TFamilleGrossiste oTFamilleGrossiste = new TFamilleGrossiste(UUID.randomUUID().toString());
        oTFamilleGrossiste.setLgFAMILLEID(lgFAMILLEID);
        oTFamilleGrossiste.setLgGROSSISTEID(lgGROSSISTEID);
        oTFamilleGrossiste.setDtCREATED(new Date());
        oTFamilleGrossiste.setDtUPDATED(oTFamilleGrossiste.getDtCREATED());
        oTFamilleGrossiste.setIntNBRERUPTURE(0);
        oTFamilleGrossiste.setBlRUPTURE(true);
        oTFamilleGrossiste.setStrCODEARTICLE(lgFAMILLEID.getIntCIP());
        oTFamilleGrossiste.setIntPAF(lgFAMILLEID.getIntPAF());
        oTFamilleGrossiste.setStrSTATUT(STATUT_ENABLE);
        oTFamilleGrossiste.setIntPRICE(lgFAMILLEID.getIntPRICE());
        em.persist(oTFamilleGrossiste);
        return oTFamilleGrossiste;
    }

    /**
     * Meme ligne, couple produit-grossiste deja lu avec ceux du grossiste (lenteurs du 29/11) : un seul couple actif ->
     * lui ; aucun -> cree, comme findOrCreateFamilleGrossiste ; plusieurs (rare : 2 sur capitale) ou lecture groupee en
     * echec -> requete d'avant, pour garder exactement le meme choix.
     */
    static TSuggestionOrderDetails initTSuggestionOrderDetail(EntityManager em, TSuggestionOrder suggestionOrder,
            TFamille famille, TGrossiste grossiste, int intNumber, Map<String, List<TFamilleGrossiste>> couples) {
        TFamilleGrossiste familleGrossiste = null;
        if (couples != null) {
            List<TFamilleGrossiste> actifs = couples.getOrDefault(famille.getLgFAMILLEID(), Collections.emptyList())
                    .stream().filter(c -> STATUT_ENABLE.equals(c.getStrSTATUT())).collect(Collectors.toList());
            if (actifs.size() == 1) {
                familleGrossiste = actifs.get(0);
            } else if (actifs.isEmpty()) {
                familleGrossiste = creerFamilleGrossiste(em, famille, grossiste);
            }
        }
        if (familleGrossiste == null) {
            familleGrossiste = findOrCreateFamilleGrossiste(em, famille, grossiste);
        }
        return initTSuggestionOrderDetail(em, suggestionOrder, famille, grossiste, intNumber, familleGrossiste);
    }

    static TSuggestionOrderDetails initTSuggestionOrderDetail(EntityManager em, TSuggestionOrder suggestionOrder,
            TFamille famille, TGrossiste grossiste, int intNumber, TFamilleGrossiste familleGrossiste) {
        TSuggestionOrderDetails orderDetails = new TSuggestionOrderDetails();
        orderDetails.setLgSUGGESTIONORDERDETAILSID(UUID.randomUUID().toString());
        orderDetails.setLgSUGGESTIONORDERID(suggestionOrder);
        orderDetails.setLgFAMILLEID(famille);
        orderDetails.setLgGROSSISTEID(grossiste);
        orderDetails.setIntNUMBER(intNumber);
        orderDetails.setIntPRICE(
                (familleGrossiste != null && familleGrossiste.getIntPAF() != null && familleGrossiste.getIntPAF() != 0)
                        ? familleGrossiste.getIntPAF() * intNumber : famille.getIntPAF() * intNumber);
        orderDetails.setIntPAFDETAIL(
                (familleGrossiste != null && familleGrossiste.getIntPAF() != null && familleGrossiste.getIntPAF() != 0)
                        ? familleGrossiste.getIntPAF() : famille.getIntPAF());
        orderDetails.setIntPRICEDETAIL((familleGrossiste != null && familleGrossiste.getIntPRICE() != null
                && familleGrossiste.getIntPRICE() != 0) ? familleGrossiste.getIntPRICE() : famille.getIntPRICE());
        orderDetails.setStrSTATUT(STATUT_IS_PROGRESS);
        orderDetails.setDtCREATED(new Date());
        orderDetails.setDtUPDATED(orderDetails.getDtCREATED());
        em.persist(orderDetails);
        return orderDetails;

    }

    public TSuggestionOrderDetails findFamilleInTSuggestionOrderDetails(String lgSUGGESTIONORDERID,
            String lgfamilleId) {
        TSuggestionOrderDetails oTSuggestionOrderDetails = null;
        try {
            Query qry = this.getEmg().createQuery(
                    "SELECT t FROM TSuggestionOrderDetails t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgSUGGESTIONORDERID.lgSUGGESTIONORDERID = ?2 ")
                    .setParameter(2, lgSUGGESTIONORDERID).setParameter(1, lgfamilleId).setMaxResults(1);
            oTSuggestionOrderDetails = (TSuggestionOrderDetails) qry.getSingleResult();

        } catch (Exception e) {

        }
        return oTSuggestionOrderDetails;
    }

    public void createTSuggestionOrderDetails(TSuggestionOrder suggestionOrder, TFamille oTFamille,
            TGrossiste oTGrossiste, int intNUMBER) {
        initTSuggestionOrderDetail(suggestionOrder, oTFamille, oTGrossiste, intNUMBER);

    }

    private Integer quantiteVendue(LocalDate dtDEBUT, LocalDate dtFin, String produitId) {
        Integer qty = 0;
        try {
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = this.getEmg().getCriteriaBuilder();
            CriteriaQuery<Integer> cq = cb.createQuery(Integer.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            cq.select(cb.sum(root.get(TPreenregistrementDetail_.intQUANTITY)));
            predicates.add(
                    cb.and(cb.equal(root.get(TPreenregistrementDetail_.lgFAMILLEID).get("lgFAMILLEID"), produitId)));
            predicates.add(cb.and(cb.equal(root.get(TPreenregistrementDetail_.strSTATUT), STATUT_IS_CLOSED)));
            Predicate btw = cb.between(cb.function("DATE", Date.class, root.get(TPreenregistrementDetail_.dtCREATED)),
                    java.sql.Date.valueOf(dtDEBUT), java.sql.Date.valueOf(dtFin));
            predicates.add(cb.and(btw));
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = this.getEmg().createQuery(cq);
            return (Integer) q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return qty;
    }

    public int calcQteReappro(TFamilleStock oFamilleStock, TFamille tf) {
        int qteReappro = 1;
        try {
            TCodeGestion codeGestion = tf.getLgCODEGESTIONID();
            if (codeGestion != null
                    && (!codeGestion.getLgOPTIMISATIONQUANTITEID().getStrCODEOPTIMISATION().equals("0"))) {
                qteReappro = getQuantityReapportByCodeGestionArticle(oFamilleStock, tf);

            } else if (Objects.nonNull(tf.getIntQTEREAPPROVISIONNEMENT())) {

                qteReappro = (tf.getIntSEUILMIN() - stockACommander(oFamilleStock, tf))
                        + tf.getIntQTEREAPPROVISIONNEMENT();

            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }

        return (qteReappro > 0 ? qteReappro : 1);
    }

    public Integer quantiteDeconditionnesVentes(LocalDate dtDEBUT, LocalDate dtFin, TFamille produitId) {
        Integer qty = 0;
        try {
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = this.getEmg().getCriteriaBuilder();
            CriteriaQuery<Integer> cq = cb.createQuery(Integer.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            cq.select(cb.sum(root.get(TPreenregistrementDetail_.intQUANTITY)));
            predicates.add(cb.and(cb.equal(
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEPARENTID).get("lgFAMILLEID"),
                    produitId.getLgFAMILLEID())));
            predicates.add(cb.and(cb.equal(root.get(TPreenregistrementDetail_.strSTATUT), STATUT_IS_CLOSED)));
            Predicate btw = cb.between(cb.function("DATE", Date.class, root.get(TPreenregistrementDetail_.dtCREATED)),
                    java.sql.Date.valueOf(dtDEBUT), java.sql.Date.valueOf(dtFin));
            predicates.add(cb.and(btw));
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = this.getEmg().createQuery(cq);
            return (Integer) q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return qty;
    }

    @Override
    public List<TCalendrier> nombresJourVente(LocalDate begin) {
        try {
            TypedQuery<TCalendrier> tq = this.getEmg()
                    .createQuery("SELECT o FROM TCalendrier o WHERE o.lgMONTHID.lgMONTHID   =?1", TCalendrier.class);
            tq.setParameter(1, begin.getMonthValue());
            return tq.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<TSuggestionOrderDetails> findFamillesBySuggestion(String suggestionId) {
        try {
            TypedQuery<TSuggestionOrderDetails> q = getEmg().createQuery(
                    "SELECT o FROM TSuggestionOrderDetails o WHERE o.lgSUGGESTIONORDERID.lgSUGGESTIONORDERID=?1 ",
                    TSuggestionOrderDetails.class);
            q.setParameter(1, suggestionId);
            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private int verifierProduitDansLeProcessusDeCommande(TFamille famille) {
        int statut = verifierProduitCommande(famille);
        if (statut == 0) {
            statut = verifierProduitDansSuggestion(famille);
        }
        return statut;
    }

    /**
     * Le produit attend deja dans une suggestion creee par « Sous seuil, a decider » (28/12) : une vente ne l'ajoute
     * pas en plus a la suggestion automatique, il serait commande deux fois. Au-dela du nombre de jours choisi
     * (KEY_SOUS_SEUIL_JOURS, 15 par defaut) sans etre traitee, cette suggestion ne retient plus le produit.
     */
    private boolean remisDepuisSousSeuil(String familleId) {
        TParameters p = getEmg().find(TParameters.class,
                rest.service.suggestion.SousSeuilADecider.CLE_JOURS_SANS_DOUBLON);
        int jours = rest.service.suggestion.SousSeuilADecider.joursSansDoublon(p == null ? null : p.getStrVALUE());
        return jours > 0 && ((Number) getEmg()
                .createNativeQuery("SELECT COUNT(*) FROM t_suggestion_order_details d JOIN t_suggestion_order so"
                        + " ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE d.lg_FAMILLE_ID = ?1"
                        + " AND so.str_ORIGINE = ?2 AND so.str_STATUT IN ('is_Process', 'pending')"
                        + " AND so.dt_CREATED >= NOW() - INTERVAL " + jours + " DAY")
                .setParameter(1, familleId).setParameter(2, rest.service.suggestion.SousSeuilADecider.ORIGINE)
                .getSingleResult()).intValue() > 0;
    }

    private int verifierProduitDansSuggestion(TFamille famille) {
        try {
            // Seules comptent les lignes dont la suggestion parente est encore en statut "auto" (non ouverte) :
            // - produit dans une suggestion auto non traitée -> sa quantité est mise à jour dans cette suggestion ;
            // - suggestion prise en main par un utilisateur (statut pending) -> ses produits redeviennent
            // suggérables et une NOUVELLE suggestion auto est créée à la prochaine vente (comportement métier
            // historique de l'écran Suggestion).
            TypedQuery<TSuggestionOrderDetails> q = getEmg().createQuery(
                    "SELECT o FROM TSuggestionOrderDetails o WHERE o.lgFAMILLEID.lgFAMILLEID=?1 AND ( o.strSTATUT=?2 OR o.strSTATUT=?3 ) AND o.lgSUGGESTIONORDERID.strSTATUT = ?4 ",
                    TSuggestionOrderDetails.class);
            q.setParameter(1, famille.getLgFAMILLEID());
            q.setParameter(2, STATUT_AUTO);
            q.setParameter(3, STATUT_IS_PROGRESS);
            q.setParameter(4, STATUT_AUTO);

            q.setMaxResults(1);
            return q.getSingleResult() != null ? 1 : 0;

        } catch (NoResultException e) {
            return 0;
        } catch (Exception e) {
            LOG.log(Level.WARNING, "verifierProduitDansSuggestion", e);
            return 0;
        }
    }

    private int verifierProduitCommande(TFamille famille) {
        try {
            // seules les commandes réellement actives (is_Process, pharma) bloquent la
            // suggestion : une vieille commande jamais reçue mais fermée/abandonnée ne
            // doit plus empêcher le produit de remonter
            TypedQuery<TOrderDetail> q = getEmg().createQuery(
                    "SELECT o FROM TOrderDetail o WHERE o.lgFAMILLEID.lgFAMILLEID=?1 AND o.lgORDERID.recu=?2 AND o.lgORDERID.strSTATUT IN (?3, ?4) ",
                    TOrderDetail.class);
            q.setParameter(1, famille.getLgFAMILLEID());
            q.setParameter(2, Boolean.FALSE);
            q.setParameter(3, STATUT_IS_PROGRESS);
            q.setParameter(4, STATUT_PHARMA);
            q.setMaxResults(1);
            TOrderDetail detail = q.getSingleResult();

            if (detail == null) {
                return 0;
            }
            if (detail.getStrSTATUT().equals(STATUT_IS_PROGRESS)) {
                return 2;
            }

            if (detail.getStrSTATUT().equals(STATUT_IS_CLOSED)) {
                return 4;
            }
            return 0;
        } catch (NoResultException e) {
            return 0;
        } catch (Exception e) {
            LOG.log(Level.WARNING, "verifierProduitCommande", e);
            return 0;
        }
    }

    @Override
    public JSONObject makeSuggestion(List<VenteDetailsDTO> datas) throws JSONException {
        try {
            return creerSuggestionArticlesVendus(datas, false);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("success", false);
        }

    }

    @Override
    public JSONObject makeSuggestion(Set<VenteDetailsDTO> datas) throws JSONException {
        try {
            return creerSuggestionArticlesVendus(datas, false);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("success", false);
        }

    }

    /**
     * Creation des suggestions issues de la liste des articles vendus. La liste affichee garde les produits desactives,
     * mais un produit desactive, sans grossiste, ou dont le couple t_famille_grossiste n'existe qu'en disable/delete ne
     * doit pas etre suggere : il est ignore et remonte dans la reponse (ignores/detailIgnores). Un produit en erreur
     * n'empeche plus la creation des autres lignes.
     */
    private JSONObject creerSuggestionArticlesVendus(Collection<VenteDetailsDTO> datas, boolean reappro)
            throws JSONException {
        /*
         * meme cout quadratique que makeSuggestionFromArticleInvendus (rapport des performances du 28/10, § 4.1) :
         * ecriture en fin de transaction ; chaque produit n'y figure qu'une fois par grossiste (eligibles)
         */
        FlushModeType modeAvant = getEmg().getFlushMode();
        getEmg().setFlushMode(FlushModeType.COMMIT);
        try {
            return creerLignesArticlesVendus(datas, reappro);
        } finally {
            getEmg().setFlushMode(modeAvant);
        }
    }

    private JSONObject creerLignesArticlesVendus(Collection<VenteDetailsDTO> datas, boolean reappro)
            throws JSONException {
        LongAdder count = new LongAdder();
        LongAdder ignores = new LongAdder();
        JSONArray detailIgnores = new JSONArray();
        datas.stream().filter(o -> StringUtils.isEmpty(o.getTypeVente()))
                .forEach(o -> ajouterProduitIgnore(detailIgnores, ignores, o.getLgFAMILLEID(),
                        "Grossiste principal non défini"));
        Map<String, List<VenteDetailsDTO>> groupingByGrossisteId = datas.stream()
                .filter(o -> StringUtils.isNotEmpty(o.getTypeVente()))
                .collect(Collectors.groupingBy(VenteDetailsDTO::getTypeVente));
        /*
         * lenteurs du 29/11 : fiches et couples produit-grossiste lus par lots (500 par requete) au lieu de trois
         * requetes par produit ; memes regles d'exclusion et meme couple retenu
         */
        prechargerProduits(datas.stream().map(VenteDetailsDTO::getLgFAMILLEID).collect(Collectors.toList()));
        List<LigneAEcrire> aEcrire = new ArrayList<>();
        groupingByGrossisteId.forEach((k, v) -> {
            TGrossiste oGrossiste = getEmg().find(TGrossiste.class, k);
            if (oGrossiste == null) {
                v.forEach(
                        o -> ajouterProduitIgnore(detailIgnores, ignores, o.getLgFAMILLEID(), "Grossiste introuvable"));
                return;
            }
            Map<String, List<TFamilleGrossiste>> couples = couplesDuGrossiste(oGrossiste,
                    v.stream().map(VenteDetailsDTO::getLgFAMILLEID).collect(Collectors.toList()));
            Map<TFamille, Integer> eligibles = new LinkedHashMap<>();
            v.forEach(o -> {
                try {
                    TFamille oFamille = getEmg().find(TFamille.class, o.getLgFAMILLEID());
                    String motif = motifExclusionSuggestion(oFamille, oGrossiste, couples);
                    if (motif != null) {
                        ajouterProduitIgnore(detailIgnores, ignores, o.getLgFAMILLEID(), motif);
                        return;
                    }
                    int qte = reappro ? quantiteASuggererReappro(oFamille) : o.getIntQUANTITY();
                    eligibles.merge(oFamille, qte, Integer::sum);
                } catch (Exception e) {
                    LOG.log(Level.SEVERE, null, e);
                    ajouterProduitIgnore(detailIgnores, ignores, o.getLgFAMILLEID(), "Erreur technique");
                }
            });
            if (eligibles.isEmpty()) {
                return;
            }
            /*
             * en-tete cree avec la premiere ligne validee, dans sa transaction (EcritureSuggestionLots) : jamais
             * d'en-tete sans ligne, meme apres un arret au milieu (relecture Codex n° 2, point 5)
             */
            String suggestionId = UUID.randomUUID().toString();
            eligibles.forEach(
                    (oFamille, qte) -> aEcrire.add(new LigneAEcrire(suggestionId, oFamille, oGrossiste, qte, couples)));
        });
        /*
         * Interblocages du 10/12 (essai de charge a 15 postes) : les lignes sont ecrites a la fin de la transaction, et
         * chaque ligne verrouille la fiche de son produit (cle etrangere, puis etat de commande de la fiche). Ecrites
         * grossiste par grossiste, dans l'ordre d'une table de hachage, elles prenaient les fiches dans un ordre
         * quelconque pendant que les caisses les verrouillent dans l'ordre de leur identifiant
         * (MvtProduitServiceImpl.verrouillerArticles) : interblocage. Toutes les lignes, tous grossistes confondus,
         * sont desormais ecrites dans l'ordre des identifiants de produit.
         */
        Set<String> entetesCreees = new HashSet<>();
        /*
         * Puis (10/12, essai de charge rejoue apres V8.4.8) : la suggestion, une transaction de 15 a 20 s, gardait les
         * fiches et fermait un cycle avec deux caisses (compteur de references). Ecriture par lots d'une centaine de
         * produits (EcritureSuggestionLots.ecrireLot) : fiches prises en SKIP LOCKED, une fiche tenue par un autre
         * poste est sautee et repassee ; la suggestion n'attend jamais une fiche en en tenant d'autres. Une transaction
         * par produit (premier essai) etait 16 fois plus lente : une ecriture disque par validation. Dernier recours,
         * lot en erreur, ou serveur sans SKIP LOCKED : un produit par transaction, attente normale (une seule fiche
         * tenue). Un produit qui ne peut etre ecrit est signale « Erreur technique », jamais perdu.
         */
        List<List<LigneAEcrire>> reste = parProduit(ordreEcriture(aEcrire));
        List<List<LigneAEcrire>> unParUn = new ArrayList<>();
        if (ecritureLots.lotsPossibles()) {
            for (int tour = 0; tour < TOURS_LOTS && !reste.isEmpty(); tour++) {
                if (tour > 0) {
                    pauseEntreTours();
                }
                List<List<LigneAEcrire>> sautes = new ArrayList<>();
                for (List<List<LigneAEcrire>> lot : lots(reste, TAILLE_LOT)) {
                    try {
                        Set<String> sautesIds = new HashSet<>(ecritureLots.ecrireLot(lot.stream()
                                .map(produit -> produit.stream()
                                        .map(l -> ligneParIdentifiants(l, entetesCreees.contains(l.suggestion)))
                                        .collect(Collectors.toList()))
                                .collect(Collectors.toList())));
                        for (List<LigneAEcrire> produit : lot) {
                            if (sautesIds.contains(produit.get(0).famille.getLgFAMILLEID())) {
                                sautes.add(produit);
                            } else {
                                ecrit(produit, count, entetesCreees);
                            }
                        }
                    } catch (Exception e) {
                        // lot annule en entier : repris produit par produit, pour n'ecarter que le produit en cause
                        LOG.log(Level.WARNING, "Lot de suggestion annule, repris produit par produit", e);
                        unParUn.addAll(lot);
                    }
                }
                reste = sautes;
            }
        }
        unParUn.addAll(reste);
        unParUn.sort(Comparator.comparing(produit -> produit.get(0).famille.getLgFAMILLEID()));
        for (List<LigneAEcrire> produit : unParUn) {
            try {
                ecritureLots.ecrireLignesProduit(
                        produit.stream().map(l -> ligneParIdentifiants(l, entetesCreees.contains(l.suggestion)))
                                .collect(Collectors.toList()));
                ecrit(produit, count, entetesCreees);
            } catch (Exception e) {
                LOG.log(Level.SEVERE, null, e);
                produit.forEach(l -> ajouterProduitIgnore(detailIgnores, ignores, l.famille.getLgFAMILLEID(),
                        "Erreur technique"));
            }
        }
        return new JSONObject().put("success", true).put("count", count.intValue()).put("ignores", ignores.intValue())
                .put("detailIgnores", detailIgnores);
    }

    /**
     * Ligne de suggestion a ecrire (produit, grossiste, quantite), en attendant l'ecriture dans l'ordre des produits.
     */
    static final class LigneAEcrire {
        /** identifiant de l'en-tete (cree avec sa premiere ligne validee, par EcritureSuggestionLots) */
        final String suggestion;
        final TFamille famille;
        final TGrossiste grossiste;
        final int quantite;
        final Map<String, List<TFamilleGrossiste>> couples;

        LigneAEcrire(String suggestion, TFamille famille, TGrossiste grossiste, int quantite,
                Map<String, List<TFamilleGrossiste>> couples) {
            this.suggestion = suggestion;
            this.famille = famille;
            this.grossiste = grossiste;
            this.quantite = quantite;
            this.couples = couples;
        }
    }

    /**
     * Lignes deja triees (ordreEcriture), regroupees par produit consecutif : un groupe = une transaction.
     */
    static List<List<LigneAEcrire>> parProduit(List<LigneAEcrire> triees) {
        List<List<LigneAEcrire>> groupes = new ArrayList<>();
        List<LigneAEcrire> courant = null;
        for (LigneAEcrire l : triees) {
            if (courant == null || !courant.get(0).famille.getLgFAMILLEID().equals(l.famille.getLgFAMILLEID())) {
                courant = new ArrayList<>();
                groupes.add(courant);
            }
            courant.add(l);
        }
        return groupes;
    }

    /** Ligne par identifiants, couples actifs du produit chez le grossiste (null si la lecture groupee a echoue). */
    static EcritureSuggestionLots.Ligne ligneParIdentifiants(LigneAEcrire l, boolean enteteDejaCree) {
        List<String> actifs = l.couples == null ? null
                : l.couples.getOrDefault(l.famille.getLgFAMILLEID(), Collections.emptyList()).stream()
                        .filter(c -> STATUT_ENABLE.equals(c.getStrSTATUT()))
                        .map(TFamilleGrossiste::getLgFAMILLEGROSSISTEID).collect(Collectors.toList());
        return new EcritureSuggestionLots.Ligne(l.suggestion, enteteDejaCree, STATUT_IS_PROGRESS,
                l.famille.getLgFAMILLEID(), l.grossiste.getLgGROSSISTEID(), l.quantite, actifs);
    }

    /** Produits par lot d'ecriture (une validation, donc une ecriture disque, par lot). */
    static final int TAILLE_LOT = 100;
    /** Tours de lots : un produit saute (fiche tenue) est repasse ; ensuite, ecrit seul avec l'attente normale. */
    static final int TOURS_LOTS = 3;

    /** Produits consecutifs par lots de {@code taille}, dans l'ordre recu. */
    static <T> List<List<T>> lots(List<T> produits, int taille) {
        List<List<T>> r = new ArrayList<>();
        for (int i = 0; i < produits.size(); i += taille) {
            r.add(new ArrayList<>(produits.subList(i, Math.min(i + taille, produits.size()))));
        }
        return r;
    }

    private static void ecrit(List<LigneAEcrire> produit, LongAdder count, Set<String> entetesCreees) {
        produit.forEach(l -> {
            count.increment();
            entetesCreees.add(l.suggestion);
        });
    }

    /** Laisse a la caisse qui tient une fiche sautee le temps de terminer sa vente. */
    private static void pauseEntreTours() {
        try {
            Thread.sleep(250);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    /**
     * Ordre d'ecriture des lignes : identifiant du produit, puis du grossiste. Meme ordre (String.compareTo) que le
     * verrou des articles a la cloture d'une vente (TreeSet de MvtProduitServiceImpl.verrouillerArticles).
     */
    static List<LigneAEcrire> ordreEcriture(List<LigneAEcrire> lignes) {
        List<LigneAEcrire> triees = new ArrayList<>(lignes);
        triees.sort(Comparator.comparing((LigneAEcrire l) -> l.famille.getLgFAMILLEID())
                .thenComparing(l -> l.grossiste.getLgGROSSISTEID()));
        return triees;
    }

    private int quantiteASuggererReappro(TFamille oFamille) {
        Integer qteReappro = oFamille.getIntQTEREAPPROVISIONNEMENT();
        return (qteReappro != null && qteReappro > 0) ? qteReappro : 1;
    }

    private String motifExclusionSuggestion(TFamille famille, TGrossiste grossiste,
            Map<String, List<TFamilleGrossiste>> couples) {
        if (famille == null || !STATUT_ENABLE.equals(famille.getStrSTATUT()) || couples == null) {
            return motifExclusionSuggestion(famille, grossiste);
        }
        List<TFamilleGrossiste> liste = couples.getOrDefault(famille.getLgFAMILLEID(), Collections.emptyList());
        if (!liste.isEmpty() && liste.stream().noneMatch(c -> STATUT_ENABLE.equals(c.getStrSTATUT()))) {
            return "Couple produit-grossiste désactivé";
        }
        return null;
    }

    private static final int LOT = 500;

    /** Lecture groupee des fiches : les em.find qui suivent les trouvent sans requete. */
    private void prechargerProduits(Collection<String> ids) {
        List<String> liste = ids.stream().filter(Objects::nonNull).distinct().collect(Collectors.toList());
        try {
            for (int i = 0; i < liste.size(); i += LOT) {
                getEmg().createQuery("SELECT f FROM TFamille f WHERE f.lgFAMILLEID IN :ids", TFamille.class)
                        .setParameter("ids", liste.subList(i, Math.min(i + LOT, liste.size()))).getResultList();
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, null, e);
        }
    }

    /**
     * Tous les couples (tout statut) des produits donnes pour ce grossiste, par produit. null si la lecture echoue :
     * chaque produit est alors lu comme avant.
     */
    private Map<String, List<TFamilleGrossiste>> couplesDuGrossiste(TGrossiste grossiste, Collection<String> ids) {
        List<String> liste = ids.stream().filter(Objects::nonNull).distinct().collect(Collectors.toList());
        Map<String, List<TFamilleGrossiste>> couples = new java.util.HashMap<>();
        try {
            for (int i = 0; i < liste.size(); i += LOT) {
                getEmg().createQuery(
                        "SELECT t FROM TFamilleGrossiste t WHERE t.lgGROSSISTEID.lgGROSSISTEID = :g AND t.lgFAMILLEID.lgFAMILLEID IN :ids",
                        TFamilleGrossiste.class).setParameter("g", grossiste.getLgGROSSISTEID())
                        .setParameter("ids", liste.subList(i, Math.min(i + LOT, liste.size()))).getResultList()
                        .forEach(c -> couples
                                .computeIfAbsent(c.getLgFAMILLEID().getLgFAMILLEID(), x -> new ArrayList<>()).add(c));
            }
            return couples;
        } catch (Exception e) {
            LOG.log(Level.WARNING, null, e);
            return null;
        }
    }

    private String motifExclusionSuggestion(TFamille famille, TGrossiste grossiste) {
        if (famille == null) {
            return "Produit introuvable";
        }
        if (!STATUT_ENABLE.equals(famille.getStrSTATUT())) {
            return "Produit désactivé";
        }
        if (coupleFamilleGrossisteDesactive(famille, grossiste)) {
            return "Couple produit-grossiste désactivé";
        }
        return null;
    }

    /**
     * Verifie en lecture seule si le couple t_famille_grossiste existe uniquement en disable/delete. Un couple
     * inexistant reste eligible (il sera cree a la volee comme aujourd'hui) ; un couple desactive n'est jamais reactive
     * par la suggestion.
     */
    private boolean coupleFamilleGrossisteDesactive(TFamille famille, TGrossiste grossiste) {
        try {
            List<String> statuts = getEmg().createQuery(
                    "SELECT t.strSTATUT FROM TFamilleGrossiste t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgGROSSISTEID.lgGROSSISTEID = ?2",
                    String.class).setParameter(1, famille.getLgFAMILLEID())
                    .setParameter(2, grossiste.getLgGROSSISTEID()).getResultList();
            return !statuts.isEmpty() && statuts.stream().noneMatch(STATUT_ENABLE::equals);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return false;
        }
    }

    private void ajouterProduitIgnore(JSONArray detailIgnores, LongAdder ignores, String familleId, String motif) {
        ignores.increment();
        String cip = familleId;
        String nom = "";
        try {
            TFamille famille = getEmg().find(TFamille.class, familleId);
            if (famille != null) {
                cip = famille.getIntCIP();
                nom = famille.getStrNAME();
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, null, e);
        }
        try {
            detailIgnores.put(new JSONObject().put("cip", cip).put("nom", nom).put("motif", motif));
        } catch (JSONException e) {
            LOG.log(Level.WARNING, null, e);
        }
    }

    @Override
    public JSONObject makeSuggestionFromArticleInvendus(List<ArticleDTO> datas, TUser u) throws JSONException {
        /*
         * Retours du 29/10 : 4 364 produits prenaient 14 min. Chaque requete de la boucle videait d'abord le contexte
         * (FlushMode AUTO), qui grossit d'une ligne par produit : cout quadratique. Les lectures de la boucle ne
         * portent pas sur les lignes ajoutees (stock, produit-grossiste d'un produit vu une seule fois) : l'ecriture se
         * fait a la fin de la transaction.
         */
        FlushModeType modeAvant = getEmg().getFlushMode();
        getEmg().setFlushMode(FlushModeType.COMMIT);
        try {
            LongAdder count = new LongAdder();
            Map<String, List<ArticleDTO>> groupingByGrossisteId = datas.stream()
                    .collect(Collectors.groupingBy(ArticleDTO::getGrossisteId));
            groupingByGrossisteId.forEach((k, v) -> {
                TGrossiste grossiste = getEmg().find(TGrossiste.class, k);
                TSuggestionOrder suggestionOrder = createSuggestionOrder(grossiste, STATUT_IS_PROGRESS);
                /* un produit une seule fois par suggestion : sans vidage, un doublon creerait deux produit-grossiste */
                java.util.Set<String> vus = new java.util.HashSet<>();
                v.stream().filter(o -> vus.add(o.getId())).forEach(o -> {
                    TFamille otfamille = getEmg().find(TFamille.class, o.getId());
                    TFamilleStock familleStock = findStock(otfamille.getLgFAMILLEID(), u.getLgEMPLACEMENTID());
                    if (otfamille.getBoolDECONDITIONNE().compareTo(Short.valueOf("0")) == 0 && familleStock != null) {
                        initTSuggestionOrderDetail(suggestionOrder, otfamille, grossiste,
                                (otfamille.getIntQTEREAPPROVISIONNEMENT() > 0 ? otfamille.getIntQTEREAPPROVISIONNEMENT()
                                        : 0));
                        count.increment();
                    }

                });

            });
            return new JSONObject().put("success", true).put("count", count.intValue());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("success", false);
        } finally {
            getEmg().setFlushMode(modeAvant);
        }
    }

    @Override
    public JSONObject makeSuggestionDepuisGarde(Map<String, Long> quantitesParProduit, TUser u) {
        return makeSuggestionDepuisGarde(quantitesParProduit, u, null);
    }

    @Override
    public JSONObject makeSuggestionDepuisGarde(Map<String, Long> quantitesParProduit, TUser u, String commentaire) {
        try {
            int count = 0;
            int ignores = 0;
            // Une suggestion par grossiste, comme pour les invendus : on regroupe d'abord.
            Map<String, List<TFamille>> parGrossiste = new LinkedHashMap<>();
            Map<String, Long> quantites = new LinkedHashMap<>();
            for (Map.Entry<String, Long> e : quantitesParProduit.entrySet()) {
                TFamille famille = getEmg().find(TFamille.class, e.getKey());
                if (famille == null || famille.getLgGROSSISTEID() == null || e.getValue() == null || e.getValue() <= 0
                        || (famille.getBoolDECONDITIONNE() != null
                                && famille.getBoolDECONDITIONNE().compareTo(Short.valueOf("0")) != 0)) {
                    ignores++;
                    continue;
                }
                parGrossiste.computeIfAbsent(famille.getLgGROSSISTEID().getLgGROSSISTEID(), k -> new ArrayList<>())
                        .add(famille);
                quantites.put(famille.getLgFAMILLEID(), e.getValue());
            }
            List<String> references = new ArrayList<>();
            for (Map.Entry<String, List<TFamille>> e : parGrossiste.entrySet()) {
                TGrossiste grossiste = getEmg().find(TGrossiste.class, e.getKey());
                TSuggestionOrder suggestionOrder = createSuggestionOrder(grossiste, STATUT_IS_PROGRESS);
                if (commentaire != null && !commentaire.trim().isEmpty()) {
                    /* 200 caracteres : la taille de la colonne, tronquee plutot que refusee. */
                    String c = commentaire.trim();
                    suggestionOrder.setStrCOMMENTAIRE(c.length() > 200 ? c.substring(0, 200) : c);
                }
                references.add(suggestionOrder.getStrREF());
                for (TFamille famille : e.getValue()) {
                    initTSuggestionOrderDetail(suggestionOrder, famille, grossiste,
                            quantites.get(famille.getLgFAMILLEID()).intValue());
                    count++;
                }
            }
            return new JSONObject().put("success", true).put("count", count).put("ignores", ignores)
                    .put("suggestions", parGrossiste.size()).put("references", new JSONArray(references));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "suggestion depuis une garde", e);
            return new JSONObject().put("success", false).put("msg", "La suggestion n'a pas pu être créée.");
        }
    }

    @Override
    public JSONObject findCHDetailStock(String idProduit, String emplacement) {
        JSONObject json = new JSONObject();
        try {
            TypedQuery<TFamilleStock> q = getEmg().createQuery(
                    "SELECT o FROM TFamilleStock o WHERE o.lgFAMILLEID.lgFAMILLEPARENTID=?1 AND o.lgEMPLACEMENTID.lgEMPLACEMENTID=?2",
                    TFamilleStock.class);
            q.setParameter(1, idProduit);
            q.setParameter(2, emplacement);
            q.setMaxResults(1);
            TFamilleStock familleStock = q.getSingleResult();
            json.put("success", true);
            json.put("stock", familleStock.getIntNUMBERAVAILABLE());
            return json;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("success", false);
            return json;
        }
    }

    @Override
    public void removeItem(String itemId) {
        removeItem(itemId, null);
    }

    @Override
    public void removeItem(String itemId, String userId) {

        TSuggestionOrderDetails item = getItem(itemId);
        if (Objects.nonNull(item)) {
            refuserSiVerrouillee(item.getLgSUGGESTIONORDERID());
            /* Copie dans les produits retires (recuperables), dans la meme transaction que la suppression. */
            journaliserRetrait(Collections.singletonList(itemId), MOTIF_SUPPRESSION_USER, userId, null);
            getEmg().remove(item);
        }

    }

    /**
     * PRODUITS RETIRES (plan d'octobre, 1.4) : copie des lignes dans t_suggestion_ligne_retiree avant leur suppression.
     * Appele dans la transaction de la suppression : si l'une echoue, l'autre est annulee.
     */
    private void journaliserRetrait(List<String> itemIds, String motif, String userId, String reliquatId) {
        journaliserRetrait(itemIds, motif, userId, reliquatId, true);
    }

    /**
     * @param journal
     *            09/12 (produits sous seuil non suggeres, point 3) : ecrit aussi le retrait dans le journal
     *            (t_event_log, une ligne par suggestion touchee : qui, quand, quels produits). false pour un appelant
     *            qui ecrit deja sa propre ligne de journal (suppression d'une suggestion entiere).
     */
    private void journaliserRetrait(List<String> itemIds, String motif, String userId, String reliquatId,
            boolean journal) {
        if (CollectionUtils.isEmpty(itemIds)) {
            return;
        }
        if (journal) {
            journaliserRetraitAuJournal(itemIds, motif, userId);
        }
        getEmg().createNativeQuery("INSERT INTO t_suggestion_ligne_retiree (lg_ID, lg_SUGGESTION_ORDER_ID,"
                + " lg_FAMILLE_ID, int_NUMBER, int_PAF_DETAIL, int_PRICE_DETAIL, str_MOTIF, lg_USER_ID,"
                + " lg_RELIQUAT_SUGGESTION_ID, dt_RETRAIT) SELECT UUID(), d.lg_SUGGESTION_ORDER_ID, d.lg_FAMILLE_ID,"
                + " COALESCE(d.int_NUMBER, 0), d.int_PAF_DETAIL, d.int_PRICE_DETAIL, :motif, :user, :reliquat, NOW()"
                + " FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_DETAILS_ID IN (:ids)")
                .setParameter("motif", motif).setParameter("user", userId).setParameter("reliquat", reliquatId)
                .setParameter("ids", itemIds).executeUpdate();
    }

    @Override
    public JSONObject retirerLignesCouvertes(String suggestionId, Map<String, Integer> reliquats, TUser user) {
        /* plan du 20/12, point 2 (Codex 21/12, point 4.5) : suggestion en lecture seule */
        String verrouLecture = refusVerrou(getEmg(), suggestionId);
        if (verrouLecture != null) {
            return new JSONObject().put("success", false).put("code", Constant.CODE_ETAT).put("msg", verrouLecture);
        }
        TSuggestionOrder order = getEmg().find(TSuggestionOrder.class, suggestionId);
        if (order == null) {
            return new JSONObject().put("success", false).put("msg", "Suggestion introuvable");
        }
        if (estCommandee(order)) {
            return new JSONObject().put("success", false).put("msg", "La suggestion est déjà commandée");
        }
        if (reliquats == null || reliquats.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Aucune ligne à retirer");
        }
        List<String> sansReliquat = new ArrayList<>();
        List<String> avecReliquat = new ArrayList<>();
        TSuggestionOrder reliquat = null;
        for (Map.Entry<String, Integer> e : reliquats.entrySet()) {
            TSuggestionOrderDetails item = getItem(e.getKey());
            if (item == null || !suggestionId.equals(item.getLgSUGGESTIONORDERID().getLgSUGGESTIONORDERID())) {
                return new JSONObject().put("success", false).put("msg", "Ligne introuvable dans cette suggestion");
            }
            int reste = e.getValue() == null ? 0 : e.getValue();
            if (reste <= 0) {
                sansReliquat.add(e.getKey());
                continue;
            }
            if (reliquat == null) {
                /* Une seule suggestion de reliquat par operation, chez le grossiste d'origine (decision Q-G). */
                reliquat = createSuggestionOrder(order.getLgGROSSISTEID(), STATUT_IS_PROGRESS);
                String c = "Reliquat substitution — " + order.getStrREF();
                reliquat.setStrCOMMENTAIRE(c.length() > 200 ? c.substring(0, 200) : c);
            }
            initTSuggestionOrderDetail(reliquat, item.getLgFAMILLEID(), order.getLgGROSSISTEID(), reste);
            avecReliquat.add(e.getKey());
        }
        String userId = user == null ? null : user.getLgUSERID();
        journaliserRetrait(sansReliquat, MOTIF_SUPPRESSION_EQUIVALENCE_DCI, userId, null);
        journaliserRetrait(avecReliquat, MOTIF_SUPPRESSION_EQUIVALENCE_DCI, userId,
                reliquat == null ? null : reliquat.getLgSUGGESTIONORDERID());
        if (reliquat != null) {
            /* Codex 21/12 (contre-verification 2, point 4.4) : le reliquat vient de lignes de cette suggestion */
            getEmg().flush();
            heriterDejaCommandee(getEmg(), order.getLgSUGGESTIONORDERID(),
                    Collections.singletonList(reliquat.getLgSUGGESTIONORDERID()));
        }
        List<String> tous = new ArrayList<>(sansReliquat);
        tous.addAll(avecReliquat);
        getEmg().createNativeQuery(
                "DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID IN (:ids)")
                .setParameter("ids", tous).executeUpdate();
        /* decision du 21/12 : retrait ou ajout de lignes = modification (cible issue de commandees -> manuelle) */
        marquerModifiee(order);
        order.setDtUPDATED(new Date());
        getEmg().merge(order);
        JSONObject r = new JSONObject().put("success", true).put("retirees", tous.size());
        if (reliquat != null) {
            r.put("reliquatId", reliquat.getLgSUGGESTIONORDERID()).put("reliquatRef", reliquat.getStrREF())
                    .put("reliquatLignes", avecReliquat.size());
        }
        return r;
    }

    /** Lignes de la suggestion dont le produit figure dans une autre suggestion, quel que soit son statut. */
    static final String LIGNES_DEJA_EN_SUGGESTION = "SELECT d.lg_SUGGESTION_ORDER_DETAILS_ID FROM t_suggestion_order_details d"
            + " WHERE d.lg_SUGGESTION_ORDER_ID = ?1 AND EXISTS (SELECT 1 FROM t_suggestion_order_details o"
            + " WHERE o.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND o.lg_SUGGESTION_ORDER_ID <> d.lg_SUGGESTION_ORDER_ID)";

    @SuppressWarnings("unchecked")
    private List<String> lignesDejaEnSuggestion(String suggestionId) {
        List<Object> r = getEmg().createNativeQuery(LIGNES_DEJA_EN_SUGGESTION).setParameter(1, suggestionId)
                .getResultList();
        return r.stream().map(String::valueOf).collect(Collectors.toList());
    }

    @Override
    public JSONObject dejaEnSuggestion(String suggestionId) {
        if (getEmg().find(TSuggestionOrder.class, suggestionId) == null) {
            return new JSONObject().put("success", false).put("msg", "Suggestion introuvable");
        }
        return new JSONObject().put("success", true).put("nombre", lignesDejaEnSuggestion(suggestionId).size());
    }

    @Override
    public JSONObject retirerDejaEnSuggestion(String suggestionId, int attendu, TUser user) {
        /* plan du 20/12, point 2 (Codex 21/12, point 4.5) : suggestion en lecture seule */
        String verrouLecture = refusVerrou(getEmg(), suggestionId);
        if (verrouLecture != null) {
            return new JSONObject().put("success", false).put("code", Constant.CODE_ETAT).put("msg", verrouLecture);
        }
        TSuggestionOrder order = getEmg().find(TSuggestionOrder.class, suggestionId);
        if (order == null) {
            return new JSONObject().put("success", false).put("msg", "Suggestion introuvable");
        }
        if (estCommandee(order)) {
            return new JSONObject().put("success", false).put("msg", "La suggestion est déjà commandée");
        }
        List<String> ids = lignesDejaEnSuggestion(suggestionId);
        if (ids.isEmpty()) {
            return new JSONObject().put("success", false).put("msg",
                    "Aucun produit de cette suggestion n'est dans une autre suggestion");
        }
        if (ids.size() != attendu) {
            return new JSONObject().put("success", false).put("nombre", ids.size()).put("msg",
                    "Les suggestions ont changé : " + ids.size() + " produit(s) à retirer à présent, recliquez");
        }
        journaliserRetrait(ids, MOTIF_DEJA_EN_SUGGESTION, user == null ? null : user.getLgUSERID(), null);
        getEmg().createNativeQuery(
                "DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID IN (:ids)")
                .setParameter("ids", ids).executeUpdate();
        /* decision du 21/12 : retrait ou ajout de lignes = modification (cible issue de commandees -> manuelle) */
        marquerModifiee(order);
        order.setDtUPDATED(new Date());
        getEmg().merge(order);
        return new JSONObject().put("success", true).put("retirees", ids.size());
    }

    @Override
    @SuppressWarnings("unchecked")
    public JSONObject lignesRetirees(String suggestionId) {
        List<Tuple> lignes = getEmg().createNativeQuery("SELECT r.lg_ID AS id, r.lg_FAMILLE_ID AS famille,"
                + " f.int_CIP AS cip, f.str_NAME AS nom, r.int_NUMBER AS qte, r.int_PAF_DETAIL AS paf,"
                + " r.int_PRICE_DETAIL AS prix, r.str_MOTIF AS motif,"
                + " DATE_FORMAT(r.dt_RETRAIT, '%d/%m/%Y %H:%i') AS date,"
                + " TRIM(CONCAT(COALESCE(u.str_FIRST_NAME, ''), ' ', COALESCE(u.str_LAST_NAME, ''))) AS utilisateur,"
                + " s.str_REF AS reliquat,"
                + " (SELECT COALESCE(SUM(d.int_NUMBER), 0) FROM t_suggestion_order_details d"
                + "   WHERE d.lg_SUGGESTION_ORDER_ID = r.lg_SUGGESTION_ORDER_ID"
                + "   AND d.lg_FAMILLE_ID = r.lg_FAMILLE_ID) AS present"
                + " FROM t_suggestion_ligne_retiree r JOIN t_famille f ON f.lg_FAMILLE_ID = r.lg_FAMILLE_ID"
                + " LEFT JOIN t_user u ON u.lg_USER_ID = r.lg_USER_ID"
                + " LEFT JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = r.lg_RELIQUAT_SUGGESTION_ID"
                + " WHERE r.lg_SUGGESTION_ORDER_ID = :id AND r.dt_RAMENE IS NULL ORDER BY r.dt_RETRAIT DESC, f.str_NAME",
                Tuple.class).setParameter("id", suggestionId).getResultList();
        JSONArray data = new JSONArray();
        for (Tuple t : lignes) {
            data.put(new JSONObject().put("id", t.get("id")).put("familleId", t.get("famille"))
                    .put("cip", String.valueOf(t.get("cip"))).put("nom", t.get("nom"))
                    .put("quantite", nombre(t.get("qte"))).put("paf", nombre(t.get("paf")))
                    .put("prix", nombre(t.get("prix"))).put("motif", t.get("motif")).put("date", t.get("date"))
                    .put("utilisateur", StringUtils.defaultString((String) t.get("utilisateur")))
                    .put("reliquat", t.get("reliquat") == null ? "" : t.get("reliquat"))
                    .put("present", nombre(t.get("present"))));
        }
        return new JSONObject().put("success", true).put("data", data).put("total", data.length());
    }

    /**
     * Colisage des produits de la page (plan d'octobre 1.6, informatif) : une seule requete pour la page, plutot qu'une
     * par ligne. Sans valeur, le champ est vide.
     */
    @SuppressWarnings("unchecked")
    private void ajouterColisage(JSONArray lignes) {
        if (lignes.length() == 0) {
            return;
        }
        try {
            List<String> ids = new ArrayList<>();
            for (int i = 0; i < lignes.length(); i++) {
                ids.add(lignes.getJSONObject(i).getString("lg_FAMILLE_ID"));
            }
            Map<String, Object> colis = new java.util.HashMap<>();
            for (Object[] r : (List<Object[]>) getEmg()
                    .createNativeQuery(
                            "SELECT lg_FAMILLE_ID, int_COLISAGE FROM t_famille WHERE lg_FAMILLE_ID IN (:ids)")
                    .setParameter("ids", ids).getResultList()) {
                colis.put((String) r[0], r[1]);
            }
            for (int i = 0; i < lignes.length(); i++) {
                JSONObject l = lignes.getJSONObject(i);
                Object c = colis.get(l.getString("lg_FAMILLE_ID"));
                l.put("int_COLISAGE",
                        c instanceof Number && ((Number) c).intValue() > 0 ? ((Number) c).intValue() : "");
            }
        } catch (Exception e) {
            /* Information seulement : son absence ne doit jamais empecher l'affichage de la suggestion. */
            LOG.log(Level.WARNING, "colisage des lignes de suggestion", e);
        }
    }

    /** Commandee : par l'ancien chemin (enable) ou par le nouveau statut (plan d'octobre 1.3). */
    private static boolean estCommandee(TSuggestionOrder s) {
        return Constant.STATUT_ENABLE.equals(s.getStrSTATUT()) || STATUT_COMMANDEE.equals(s.getStrSTATUT());
    }

    @Override
    public JSONObject cloturer(String suggestionId) {
        TSuggestionOrder order = getEmg().find(TSuggestionOrder.class, suggestionId);
        if (order == null) {
            return new JSONObject().put("success", false).put("msg", "Suggestion introuvable");
        }
        if (estCommandee(order) || STATUT_FUSIONNEE.equals(order.getStrSTATUT())
                || refusVerrou(getEmg(), suggestionId) != null) {
            return new JSONObject().put("success", true).put("statut", order.getStrSTATUT());
        }
        getEmg().createNativeQuery(
                "UPDATE t_suggestion_order SET str_STATUT = :s, dt_CLOTURE = NOW(), dt_UPDATED = NOW()"
                        + " WHERE lg_SUGGESTION_ORDER_ID = :id")
                .setParameter("s", STATUT_CLOTUREE).setParameter("id", suggestionId).executeUpdate();
        return new JSONObject().put("success", true).put("statut", STATUT_CLOTUREE);
    }

    @Override
    public JSONObject marquerCommandee(String suggestionId, String mode, String orderId, TUser user) {
        TSuggestionOrder order = getEmg().find(TSuggestionOrder.class, suggestionId);
        if (order == null) {
            return new JSONObject().put("success", false).put("msg", "Suggestion introuvable");
        }
        if (estCommandee(order)) {
            return new JSONObject().put("success", false).put("msg", "La suggestion est déjà commandée");
        }
        String verrou = refusVerrou(getEmg(), suggestionId);
        if (verrou != null) {
            return new JSONObject().put("success", false).put("code", Constant.CODE_ETAT).put("msg", verrou);
        }
        String m = MODES_COMMANDE.contains(mode) ? mode : MODE_COMMANDE_MANUEL;
        getEmg().createNativeQuery("UPDATE t_suggestion_order SET str_STATUT = :s, dt_COMMANDEE = NOW(),"
                + " dt_CLOTURE = COALESCE(dt_CLOTURE, NOW()), lg_USER_COMMANDE_ID = :u, str_MODE_COMMANDE = :m,"
                + " lg_ORDER_ID = :o, dt_UPDATED = NOW() WHERE lg_SUGGESTION_ORDER_ID = :id")
                .setParameter("s", STATUT_COMMANDEE).setParameter("u", user == null ? null : user.getLgUSERID())
                .setParameter("m", m).setParameter("o", orderId).setParameter("id", suggestionId).executeUpdate();
        return new JSONObject().put("success", true).put("statut", STATUT_COMMANDEE).put("mode", m);
    }

    @Override
    @SuppressWarnings("unchecked")
    public JSONObject apercuCommandePharmaMl(String suggestionId) {
        List<Tuple> r = getEmg().createNativeQuery("SELECT s.str_REF AS ref, s.str_STATUT AS statut,"
                + " g.str_LIBELLE AS grossiste, COALESCE(g.str_URL_PHARMAML, '') AS url,"
                + " g.str_PHARMAML_VERSION_CMDE AS version, s.lg_ORDER_ID AS commande,"
                + " (SELECT o.str_REF_ORDER FROM t_order o WHERE o.lg_ORDER_ID = s.lg_ORDER_ID"
                + "   AND o.str_STATUT = 'is_Process') AS commandeEnCours,"
                + " (SELECT COUNT(*) FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = s.lg_SUGGESTION_ORDER_ID) AS lignes,"
                + " (SELECT COALESCE(SUM(d.int_NUMBER * d.int_PAF_DETAIL), 0) FROM t_suggestion_order_details d"
                + "   WHERE d.lg_SUGGESTION_ORDER_ID = s.lg_SUGGESTION_ORDER_ID) AS valeur"
                + " FROM t_suggestion_order s JOIN t_grossiste g ON g.lg_GROSSISTE_ID = s.lg_GROSSISTE_ID"
                + " WHERE s.lg_SUGGESTION_ORDER_ID = :id", Tuple.class).setParameter("id", suggestionId)
                .getResultList();
        if (r.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Suggestion introuvable");
        }
        String verrou = refusVerrou(getEmg(), suggestionId);
        if (verrou != null) {
            return new JSONObject().put("success", false).put("code", Constant.CODE_ETAT).put("msg", verrou);
        }
        Tuple t = r.get(0);
        String statut = (String) t.get("statut");
        return new JSONObject().put("success", true).put("reference", t.get("ref")).put("statut", statut)
                .put("commandee", STATUT_COMMANDEE.equals(statut) || Constant.STATUT_ENABLE.equals(statut))
                .put("grossiste", StringUtils.defaultString((String) t.get("grossiste")))
                .put("pharmaml", StringUtils.isNotBlank((String) t.get("url")))
                .put("version", rest.service.impl.PharmaMlMessages.version((String) t.get("version")))
                .put("lignes", ((Number) t.get("lignes")).intValue())
                .put("valeur", ((Number) t.get("valeur")).longValue())
                .put("commandeId",
                        t.get("commandeEnCours") == null ? "" : StringUtils.defaultString((String) t.get("commande")))
                .put("commandeRef", StringUtils.defaultString((String) t.get("commandeEnCours")));
    }

    @Override
    public void lierCommande(String suggestionId, String orderId) {
        getEmg().createNativeQuery("UPDATE t_suggestion_order SET lg_ORDER_ID = :o, dt_UPDATED = NOW()"
                + " WHERE lg_SUGGESTION_ORDER_ID = :id").setParameter("o", orderId).setParameter("id", suggestionId)
                .executeUpdate();
    }

    private static int nombre(Object v) {
        return v instanceof Number ? ((Number) v).intValue() : 0;
    }

    @Override
    @SuppressWarnings("unchecked")
    public JSONObject ramenerLignes(String suggestionId, Map<String, Integer> quantites) {
        /* plan du 20/12, point 2 (Codex 21/12, point 4.5) : suggestion en lecture seule */
        String verrouLecture = refusVerrou(getEmg(), suggestionId);
        if (verrouLecture != null) {
            return new JSONObject().put("success", false).put("code", Constant.CODE_ETAT).put("msg", verrouLecture);
        }
        TSuggestionOrder order = getEmg().find(TSuggestionOrder.class, suggestionId);
        if (order == null) {
            return new JSONObject().put("success", false).put("msg", "Suggestion introuvable");
        }
        if (estCommandee(order)) {
            return new JSONObject().put("success", false).put("msg", "La suggestion est déjà commandée");
        }
        if (quantites == null || quantites.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Aucun produit choisi");
        }
        int ajoutes = 0, completes = 0;
        for (Map.Entry<String, Integer> e : quantites.entrySet()) {
            List<Object[]> r = getEmg()
                    .createNativeQuery("SELECT lg_FAMILLE_ID, int_NUMBER FROM t_suggestion_ligne_retiree"
                            + " WHERE lg_ID = :id AND lg_SUGGESTION_ORDER_ID = :s AND dt_RAMENE IS NULL")
                    .setParameter("id", e.getKey()).setParameter("s", suggestionId).getResultList();
            if (r.isEmpty()) {
                return new JSONObject().put("success", false).put("msg",
                        "Un produit n'est plus dans la liste des produits retirés : rouvrez la liste");
            }
            int qte = e.getValue() != null && e.getValue() > 0 ? e.getValue() : nombre(r.get(0)[1]);
            if (qte <= 0) {
                return new JSONObject().put("success", false).put("msg", "La quantité doit être positive");
            }
            TFamille famille = getEmg().find(TFamille.class, (String) r.get(0)[0]);
            TSuggestionOrderDetails existant = isProductExist(famille.getLgFAMILLEID(), suggestionId);
            if (existant == null) {
                initTSuggestionOrderDetail(order, famille, order.getLgGROSSISTEID(), qte);
                ajoutes++;
            } else {
                /* Deja present : la quantite s'ajoute, pas de doublon. */
                existant.setIntNUMBER(existant.getIntNUMBER() + qte);
                existant.setIntPRICE(existant.getIntNUMBER() * existant.getIntPAFDETAIL());
                existant.setDtUPDATED(new Date());
                getEmg().merge(existant);
                completes++;
            }
            getEmg().createNativeQuery("UPDATE t_suggestion_ligne_retiree SET dt_RAMENE = NOW() WHERE lg_ID = :id")
                    .setParameter("id", e.getKey()).executeUpdate();
        }
        /* decision du 21/12 : retrait ou ajout de lignes = modification (cible issue de commandees -> manuelle) */
        marquerModifiee(order);
        order.setDtUPDATED(new Date());
        getEmg().merge(order);
        return new JSONObject().put("success", true).put("ajoutes", ajoutes).put("completes", completes);
    }

    @Override
    public SuggestionDTO getSuggestionAmount(String suggestionId) {
        long montantAchat = 0;
        long montantVente = 0;
        try {
            TSuggestionOrder order = getEmg().find(TSuggestionOrder.class, suggestionId);

            for (TSuggestionOrderDetails item : order.getTSuggestionOrderDetailsCollection()) {
                montantAchat += item.getIntPRICE();
                montantVente += ((long) item.getIntPRICEDETAIL() * item.getIntNUMBER());
            }

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }
        return SuggestionDTO.builder().montantAchat(montantAchat).montantVente(montantVente).build();

    }

    @Override
    public void addItem(SuggestionOrderDetailDTO suggestionOrderDetail) {

        /* 16/12 : une quantite vide donnait une erreur 500, une negative creait ou diminuait la ligne */
        refuser(refusQuantiteAjout(suggestionOrderDetail.getQte()));
        TSuggestionOrder order = getEmg().find(TSuggestionOrder.class, suggestionOrderDetail.getSuggestionId());
        refuserSiVerrouillee(order);
        TGrossiste grossiste = order.getLgGROSSISTEID();
        TFamille famille = getEmg().find(TFamille.class, suggestionOrderDetail.getFamilleId());
        TSuggestionOrderDetails suggestionOrderDetails = isProductExist(famille.getLgFAMILLEID(),
                order.getLgSUGGESTIONORDERID());
        if (Objects.isNull(suggestionOrderDetails)) {
            TSuggestionOrderDetails cree = initTSuggestionOrderDetail(order, famille, grossiste,
                    suggestionOrderDetail.getQte());
            if (cree != null && cree.getIntPAFDETAIL() != null) {
                refuser(refusMontant(suggestionOrderDetail.getQte(), cree.getIntPAFDETAIL()));
            }

        } else {
            long total = (long) suggestionOrderDetail.getQte() + suggestionOrderDetails.getIntNUMBER();
            refuser(refusMontant(total, suggestionOrderDetails.getIntPAFDETAIL()));
            suggestionOrderDetails.setIntNUMBER(suggestionOrderDetail.getQte() + suggestionOrderDetails.getIntNUMBER());
            suggestionOrderDetails
                    .setIntPRICE(suggestionOrderDetails.getIntNUMBER() * suggestionOrderDetails.getIntPAFDETAIL());
            getEmg().merge(suggestionOrderDetails);
        }

    }

    @Override
    public int rangDansSuggestion(String suggestionId, String familleId) {
        try {
            Object[] l = (Object[]) em
                    .createNativeQuery("SELECT d.lg_SUGGESTION_ORDER_DETAILS_ID, f.str_NAME"
                            + " FROM t_suggestion_order_details d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                            + " WHERE d.lg_SUGGESTION_ORDER_ID = ?1 AND d.lg_FAMILLE_ID = ?2 LIMIT 1")
                    .setParameter(1, suggestionId).setParameter(2, familleId).getSingleResult();
            Object n = em.createNativeQuery("SELECT COUNT(*) FROM t_suggestion_order_details d"
                    + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_SUGGESTION_ORDER_ID = ?1"
                    + " AND (f.str_NAME < ?2 OR (f.str_NAME = ?2 AND d.lg_SUGGESTION_ORDER_DETAILS_ID < ?3))")
                    .setParameter(1, suggestionId).setParameter(2, l[1]).setParameter(3, l[0]).getSingleResult();
            return ((Number) n).intValue();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "rangDansSuggestion {0}", e.getMessage());
            return -1;
        }
    }

    private TSuggestionOrderDetails isProductExist(String lgFamilleId, String suggId) {
        TSuggestionOrderDetails suggestionOrderDetails = null;
        try {
            suggestionOrderDetails = (TSuggestionOrderDetails) this.getEmg().createQuery(
                    "SELECT t FROM TSuggestionOrderDetails t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgSUGGESTIONORDERID.lgSUGGESTIONORDERID = ?2")
                    .setParameter(1, lgFamilleId).setParameter(2, suggId).setMaxResults(1).getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, e.getMessage());

        }
        return suggestionOrderDetails;
    }

    @Override
    public void updateItemSeuil(SuggestionOrderDetailDTO suggestionOrderDetail) {
        refuser(refusValeur(suggestionOrderDetail.getSeuil(), "le seuil"));
        TSuggestionOrderDetails suggestionOrderDetails = getItem(suggestionOrderDetail.getItemId());
        if (Objects.nonNull(suggestionOrderDetails)) {
            TFamille famille = suggestionOrderDetails.getLgFAMILLEID();
            famille.setIntSEUILMIN(suggestionOrderDetail.getSeuil());
            famille.setDtUPDATED(new Date());
            getEmg().merge(famille);
        }

    }

    /**
     * Quantite commandee d'une ligne de suggestion : refusee si absente ou negative (0 reste permis).
     *
     * @return le message de refus, ou null si la quantite est acceptable
     */
    public static String refusQuantiteCommande(Integer qte) {
        if (qte == null) {
            return "Saisissez une quantité (0 pour retirer la ligne).";
        }
        if (qte < 0) {
            return "La quantité ne peut pas être négative.";
        }
        return null;
    }

    /** Montant d'achat d'une ligne : quantite x prix d'achat (calcul inchange). */
    public static int montantAchatLigne(int qte, int prixAchat) {
        return qte * prixAchat;
    }

    /** Quantite ajoutee par le champ du haut : un entier d'au moins 1 (16/12). */
    public static String refusQuantiteAjout(Integer qte) {
        if (qte == null) {
            return "Saisissez une quantité.";
        }
        if (qte < 1) {
            return "La quantité doit être d'au moins 1.";
        }
        return null;
    }

    /** Montant d'achat d'une ligne (quantite x prix d'achat) : refuse s'il depasse la capacite de la colonne. */
    public static String refusMontant(long qte, Integer prixAchat) {
        long p = prixAchat == null ? 0L : prixAchat;
        if (qte > Integer.MAX_VALUE || qte * p > Integer.MAX_VALUE || qte * p < Integer.MIN_VALUE) {
            return "Montant trop élevé (quantité × prix d'achat) : vérifiez la quantité ou le prix.";
        }
        return null;
    }

    /** Seuil ou prix saisi dans la grille : present et jamais negatif. */
    public static String refusValeur(Integer valeur, String libelle) {
        if (valeur == null) {
            return "Saisissez " + libelle + ".";
        }
        if (valeur < 0) {
            return Character.toUpperCase(libelle.charAt(0)) + libelle.substring(1) + " ne peut pas être négatif.";
        }
        return null;
    }

    private static void refuser(String refus) {
        if (refus != null) {
            throw new SaisieSuggestionRefusee(refus);
        }
    }

    @Override
    public void updateItemQteCmde(SuggestionOrderDetailDTO suggestionOrderDetail) {
        String refus = refusQuantiteCommande(suggestionOrderDetail.getQte());
        if (refus != null) {
            throw new IllegalArgumentException(refus);
        }
        TSuggestionOrderDetails suggestionOrderDetails = getItem(suggestionOrderDetail.getItemId());
        if (Objects.nonNull(suggestionOrderDetails)) {
            refuserSiFusionnee(suggestionOrderDetails.getLgSUGGESTIONORDERID());
            refuser(refusMontant(suggestionOrderDetail.getQte(), suggestionOrderDetails.getIntPAFDETAIL()));
            if (!Objects.equals(suggestionOrderDetails.getIntNUMBER(), suggestionOrderDetail.getQte())) {
                marquerModifiee(suggestionOrderDetails.getLgSUGGESTIONORDERID());
            }
            suggestionOrderDetails.setIntNUMBER(suggestionOrderDetail.getQte());
            suggestionOrderDetails.setIntPRICE(
                    montantAchatLigne(suggestionOrderDetail.getQte(), suggestionOrderDetails.getIntPAFDETAIL()));
            suggestionOrderDetails.setDtUPDATED(new Date());
            getEmg().merge(suggestionOrderDetails);
        }

    }

    @Override
    public void updateItemQtePrixPaf(SuggestionOrderDetailDTO suggestionOrderDetail) {
        refuser(refusValeur(suggestionOrderDetail.getPrixPaf(), "le prix d'achat"));
        TSuggestionOrderDetails suggestionOrderDetails = getItem(suggestionOrderDetail.getItemId());
        if (Objects.nonNull(suggestionOrderDetails)) {
            refuserSiFusionnee(suggestionOrderDetails.getLgSUGGESTIONORDERID());
            refuser(refusMontant(
                    suggestionOrderDetails.getIntNUMBER() == null ? 0 : suggestionOrderDetails.getIntNUMBER(),
                    suggestionOrderDetail.getPrixPaf()));
            if (!Objects.equals(suggestionOrderDetails.getIntPAFDETAIL(), suggestionOrderDetail.getPrixPaf())) {
                marquerModifiee(suggestionOrderDetails.getLgSUGGESTIONORDERID());
            }
            suggestionOrderDetails.setIntPAFDETAIL(suggestionOrderDetail.getPrixPaf());
            suggestionOrderDetails
                    .setIntPRICE(suggestionOrderDetails.getIntNUMBER() * suggestionOrderDetails.getIntPAFDETAIL());
            suggestionOrderDetails.setDtUPDATED(new Date());
            getEmg().merge(suggestionOrderDetails);
        }
    }

    @Override
    public void updateItemQtePrixVente(SuggestionOrderDetailDTO suggestionOrderDetail) {
        refuser(refusValeur(suggestionOrderDetail.getPrixVente(), "le prix de vente"));
        TSuggestionOrderDetails suggestionOrderDetails = getItem(suggestionOrderDetail.getItemId());
        if (Objects.nonNull(suggestionOrderDetails)) {
            refuserSiFusionnee(suggestionOrderDetails.getLgSUGGESTIONORDERID());
            if (!Objects.equals(suggestionOrderDetails.getIntPRICEDETAIL(), suggestionOrderDetail.getPrixVente())) {
                marquerModifiee(suggestionOrderDetails.getLgSUGGESTIONORDERID());
            }
            suggestionOrderDetails.setIntPRICEDETAIL(suggestionOrderDetail.getPrixVente());
            suggestionOrderDetails.setDtUPDATED(new Date());
            getEmg().merge(suggestionOrderDetails);
        }
    }

    @Override
    public SuggestionDTO create(SuggestionDTO suggestion) {
        refuser(suggestion.getItem() == null ? "Saisissez une quantité."
                : refusQuantiteAjout(suggestion.getItem().getQte()));
        TGrossiste grossiste = this.getEmg().find(TGrossiste.class, suggestion.getGrossisteId());
        TSuggestionOrder suggestionOrder = createSuggestionOrder(grossiste, STATUT_IS_PROGRESS);
        TSuggestionOrderDetails details = addItem(suggestion.getItem(), suggestionOrder);
        if (details != null && details.getIntPAFDETAIL() != null) {
            refuser(refusMontant(details.getIntNUMBER(), details.getIntPAFDETAIL()));
        }
        return SuggestionDTO.builder().montantAchat(details.getIntPRICE())
                .montantVente((long) details.getIntPRICEDETAIL() * details.getIntNUMBER()).build();
    }

    private TSuggestionOrderDetails addItem(SuggestionOrderDetailDTO suggestionOrderDetail, TSuggestionOrder order) {
        Objects.requireNonNull(suggestionOrderDetail.getQte(), "La quantité ne doit pas être null");
        TGrossiste grossiste = order.getLgGROSSISTEID();
        TFamille famille = getEmg().find(TFamille.class, suggestionOrderDetail.getFamilleId());

        return initTSuggestionOrderDetail(order, famille, grossiste, suggestionOrderDetail.getQte());

    }

    @Override
    public JSONObject fetch(String search, int start, int limit) {
        return fetch(search, null, start, limit);
    }

    @Override
    public JSONObject fetch(String search, String statut, int start, int limit) {
        search = StringUtils.isNotEmpty(search) ? search + "%" : "%%";
        statut = StringUtils.trimToEmpty(statut);
        int count = getSuggestionCount(search, statut);

        return FunctionUtils.returnData(getListSuggestion(search, statut, start, limit).stream()
                .map(this::buildSuggestionsFromTuple).collect(Collectors.toList()), count);

    }

    private TSuggestionOrderDetails getItem(String id) {
        return getEmg().find(TSuggestionOrderDetails.class, id);
    }

    @Override
    public void setToPending(String id) {
        TSuggestionOrder order = this.getEmg().find(TSuggestionOrder.class, id);
        /* Une suggestion commandee le reste : la rouvrir ne doit pas effacer la preuve de la commande. */
        if (STATUT_COMMANDEE.equals(order.getStrSTATUT())) {
            return;
        }
        /*
         * Plan du 20/12, point 2 : rouvrir une suggestion cloturee la repassait « En cours » (aucune cloturee dans
         * plaque) ; elle reste cloturee, avec sa date. Source fusionnee : rien ne change.
         */
        if (STATUT_CLOTUREE.equals(order.getStrSTATUT()) || STATUT_FUSIONNEE.equals(order.getStrSTATUT())) {
            return;
        }
        order.setStrSTATUT(STATUT_PENDING);
        this.getEmg().merge(order);
    }

    /**
     * Diagnostic : pourquoi un produit n'est-il pas (ou plus) suggéré en suggestion auto ? Recherche tous statuts
     * confondus (enable/disable) et rejoue, pour chaque produit trouvé, les mêmes contrôles que makeSuggestionAuto dans
     * le même ordre, en expliquant la première cause bloquante rencontrée.
     */
    @Override
    public JSONObject diagnosticProduit(String query, int start, int limit) throws JSONException {
        String search = (query == null ? "" : query.trim()) + "%";
        TypedQuery<TFamille> q = getEmg().createQuery(
                "SELECT f FROM TFamille f WHERE (f.intCIP LIKE ?1 OR f.strNAME LIKE ?1 OR f.strDESCRIPTION LIKE ?1 OR f.intEAN13 LIKE ?1) ORDER BY f.strNAME",
                TFamille.class);
        q.setParameter(1, search);
        q.setFirstResult(start);
        q.setMaxResults(limit);
        TypedQuery<Long> qCount = getEmg().createQuery(
                "SELECT COUNT(f) FROM TFamille f WHERE (f.intCIP LIKE ?1 OR f.strNAME LIKE ?1 OR f.strDESCRIPTION LIKE ?1 OR f.intEAN13 LIKE ?1)",
                Long.class);
        qCount.setParameter(1, search);
        TEmplacement emplacement = sessionHelperService.getCurrentUser().getLgEMPLACEMENTID();
        JSONArray results = new JSONArray();
        for (TFamille famille : q.getResultList()) {
            results.put(buildDiagnosticProduit(famille, emplacement));
        }
        return new JSONObject().put("success", true).put("total", qCount.getSingleResult()).put("results", results);
    }

    /**
     * Liste des produits « ayant raté la suggestion auto » : stock au seuil (ou en dessous) et absents de toute
     * suggestion auto active, avec la cause pour chacun (bloqué par commande, grossiste manquant, produit inactif… ou
     * aucun blocage : simplement en attente de la prochaine vente).
     */
    @Override
    public JSONObject diagnosticManques(int start, int limit) throws JSONException {
        TEmplacement emplacement = sessionHelperService.getCurrentUser().getLgEMPLACEMENTID();
        // les produits disable/delete sont exclus de la LISTE (on sait exactement pourquoi ils ne sont pas
        // suggérés) ; ils restent trouvables via la recherche manuelle (diagnosticProduit, tous statuts)
        String base = " FROM TFamilleStock s JOIN s.lgFAMILLEID f WHERE s.strSTATUT = ?1"
                + " AND s.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND f.intSEUILMIN IS NOT NULL" + seuilAtteintJpql()
                + " AND f.strSTATUT NOT IN (?5, ?6)"
                + " AND NOT EXISTS (SELECT d FROM TSuggestionOrderDetails d WHERE d.lgFAMILLEID = f"
                + " AND (d.strSTATUT = ?3 OR d.strSTATUT = ?4) AND d.lgSUGGESTIONORDERID.strSTATUT = ?3)";
        TypedQuery<TFamille> q = getEmg().createQuery("SELECT f" + base + " ORDER BY f.strNAME", TFamille.class);
        TypedQuery<Long> qCount = getEmg().createQuery("SELECT COUNT(f)" + base, Long.class);
        for (TypedQuery<?> query : new TypedQuery<?>[] { q, qCount }) {
            query.setParameter(1, STATUT_ENABLE);
            query.setParameter(2, emplacement.getLgEMPLACEMENTID());
            query.setParameter(3, STATUT_AUTO);
            query.setParameter(4, STATUT_IS_PROGRESS);
            query.setParameter(5, STATUT_DISABLE);
            query.setParameter(6, STATUT_DELETE);
        }
        q.setFirstResult(start);
        q.setMaxResults(limit);
        JSONArray results = new JSONArray();
        for (TFamille famille : q.getResultList()) {
            results.put(buildDiagnosticProduit(famille, emplacement));
        }
        return new JSONObject().put("success", true).put("total", qCount.getSingleResult()).put("results", results);
    }

    /**
     * Crée/alimente la suggestion auto pour les produits donnés (ou, si la liste est vide, pour TOUS les produits au
     * seuil absents de toute suggestion auto active). Chaque produit repasse par proccessSuggetion, donc par les mêmes
     * contrôles que la suggestion déclenchée par une vente : seuls les produits sans blocage sont ajoutés.
     */
    @Override
    public JSONObject creerSuggestionDepuisDiagnostic(List<String> famillesIds) throws JSONException {
        TEmplacement emplacement = sessionHelperService.getCurrentUser().getLgEMPLACEMENTID();
        List<TFamille> familles = new ArrayList<>();
        if (famillesIds != null && !famillesIds.isEmpty()) {
            for (String id : famillesIds) {
                TFamille famille = getEmg().find(TFamille.class, id);
                if (famille != null) {
                    familles.add(famille);
                }
            }
        } else {
            TypedQuery<TFamille> q = getEmg().createQuery("SELECT f FROM TFamilleStock s JOIN s.lgFAMILLEID f"
                    + " WHERE s.strSTATUT = ?1 AND s.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2"
                    + " AND f.intSEUILMIN IS NOT NULL" + seuilAtteintJpql() + " AND f.strSTATUT NOT IN (?5, ?6)"
                    + " AND NOT EXISTS (SELECT d FROM TSuggestionOrderDetails d WHERE d.lgFAMILLEID = f"
                    + " AND (d.strSTATUT = ?3 OR d.strSTATUT = ?4) AND d.lgSUGGESTIONORDERID.strSTATUT = ?3)"
                    + " ORDER BY f.strNAME", TFamille.class);
            q.setParameter(1, STATUT_ENABLE);
            q.setParameter(2, emplacement.getLgEMPLACEMENTID());
            q.setParameter(3, STATUT_AUTO);
            q.setParameter(4, STATUT_IS_PROGRESS);
            q.setParameter(5, STATUT_DISABLE);
            q.setParameter(6, STATUT_DELETE);
            familles = q.getResultList();
        }
        int ajoutes = 0;
        for (TFamille famille : familles) {
            try {
                proccessSuggetion(famille, emplacement);
                if (verifierProduitDansSuggestion(famille) == 1) {
                    ajoutes++;
                }
            } catch (Exception e) {
                LOG.log(Level.WARNING, "creerSuggestionDepuisDiagnostic " + famille.getLgFAMILLEID(), e);
            }
        }
        return new JSONObject().put("success", true).put("count", ajoutes).put("traites", familles.size());
    }

    private JSONObject buildDiagnosticProduit(TFamille famille, TEmplacement emplacement) throws JSONException {
        TFamilleStock stock = findStock(famille.getLgFAMILLEID(), emplacement);
        Integer stockDispo = stock != null ? stock.getIntNUMBERAVAILABLE() : null;
        String diagnostic;
        boolean seraSuggere = false;
        // mêmes contrôles et même ordre que makeSuggestionAuto
        if (famille.getBoolDECONDITIONNE() != null && famille.getBoolDECONDITIONNE() == 1) {
            diagnostic = "Produit déconditionné : exclu de la suggestion";
        } else if (!STATUT_ENABLE.equals(famille.getStrSTATUT())) {
            diagnostic = "Produit inactif (statut « " + famille.getStrSTATUT() + " ») : exclu de la suggestion";
        } else if (famille.getBoolSUGGERABLE() != null && !famille.getBoolSUGGERABLE()) {
            diagnostic = "Produit marqué « non suggérable » dans sa fiche";
        } else if (famille.getIntSEUILMIN() == null) {
            diagnostic = "Seuil de réapprovisionnement non défini sur la fiche produit";
        } else if (stock == null) {
            diagnostic = "Stock introuvable pour l'emplacement courant";
        } else if (!checkQteSeuilCondition(stock, famille)) {
            diagnostic = "Seuil non atteint (stock " + stockDispo + ", seuil " + famille.getIntSEUILMIN()
                    + ", condition " + getOptionSuggestion() + ")";
        } else {
            int statutCommande = verifierProduitCommande(famille);
            if (statutCommande == 2 || statutCommande == 4) {
                diagnostic = "Bloqué : présent dans une commande active (en cours ou non réceptionnée)";
            } else if (famille.getLgGROSSISTEID() == null) {
                diagnostic = "Aucun grossiste par défaut sur la fiche produit : la suggestion ne peut pas être créée";
            } else if (verifierProduitDansSuggestion(famille) == 1) {
                diagnostic = "Déjà dans une suggestion auto : sa quantité sera mise à jour à la prochaine vente";
            } else {
                diagnostic = "Aucun blocage : sera suggéré à la prochaine vente";
                seraSuggere = true;
            }
        }
        JSONObject json = new JSONObject();
        json.put("lg_FAMILLE_ID", famille.getLgFAMILLEID());
        json.put("int_CIP", famille.getIntCIP());
        json.put("str_NAME", famille.getStrNAME());
        json.put("str_STATUT", famille.getStrSTATUT());
        json.put("int_SEUIL_MIN", famille.getIntSEUILMIN() != null ? famille.getIntSEUILMIN() : JSONObject.NULL);
        json.put("int_STOCK", stockDispo != null ? stockDispo : JSONObject.NULL);
        json.put("str_GROSSISTE", famille.getLgGROSSISTEID() != null ? famille.getLgGROSSISTEID().getStrLIBELLE() : "");
        json.put("str_DIAGNOSTIC", diagnostic);
        json.put("bool_OK", seraSuggere);
        return json;
    }

    private List<Tuple> getListSuggestion(String query, String statut, int start, int limit) {
        try {
            Query q = STATUT_FUSIONNEE.equals(statut)
                    ? em.createNativeQuery(SUGGESTION_FUSIONNEES_QUERY, Tuple.class).setParameter(1, query)
                    : em.createNativeQuery(SUGGESTION_QUERY, Tuple.class).setParameter(1, query).setParameter(2,
                            statut);
            q.setFirstResult(start);
            q.setMaxResults(limit);
            return q.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new ArrayList<>();
        }
    }

    private int getSuggestionCount(String query, String statut) {
        try {
            Query q = STATUT_FUSIONNEE.equals(statut)
                    ? em.createNativeQuery(SUGGESTION_FUSIONNEES_COUNT).setParameter(1, query)
                    : em.createNativeQuery(SUGGESTION_QUERY_COUNT).setParameter(1, query).setParameter(2, statut);

            return ((Number) q.getSingleResult()).intValue();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    private SuggestionsDTO buildSuggestionsFromTuple(Tuple t) {
        SuggestionsDTO suggestions = new SuggestionsDTO();
        suggestions.setDateButoir(t.get("dateButoir", Integer.class));
        suggestions.setMontantAchat(nombreAgrege(t.get("montantAchat")).longValue());
        suggestions.setMontantVente(nombreAgrege(t.get("montantVente")).longValue());
        suggestions.setLgGROSSISTEID(t.get("grossisteId", String.class));
        suggestions.setGrossisteId(t.get("libelleGrossiste", String.class));
        suggestions.setGrossisteId(t.get("libelleGrossiste", String.class));
        suggestions.setNbreLigne(nombreAgrege(t.get("itemCount")).intValue());
        suggestions.setTotalQty(nombreAgrege(t.get("productCount")).intValue());
        suggestions.setDtCREATED(t.get("dateSuggession", String.class));
        suggestions.setDtUPDATED(t.get("heureSuggession", String.class));
        suggestions.setStrREF(t.get("reference", String.class));
        suggestions.setStrSTATUT(t.get("statut", String.class));
        suggestions.setLgSUGGESTIONORDERID(t.get("id", String.class));
        suggestions.setCommentaire(t.get("commentaire", String.class));
        suggestions.setDateCommande(t.get("dateCommande", String.class));
        suggestions.setModeCommande(t.get("modeCommande", String.class));
        suggestions.setCommandeId(t.get("commandeId", String.class));
        /* Retours du 08/10 : statut du dernier envoi PharmaML de la commande liee (memes pastilles qu'en commande) */
        try {
            String[] e = StatutEnvoiPharmaMl.dernierEnvoi(em, t.get("commandeId", String.class));
            if (e != null) {
                suggestions.setEnvoiPharmaMl(e[0], e[1], e[2]);
                /* lignes reellement commandees apres la reponse (les ruptures sont retirees de la commande) */
                if ("REPONDUE".equals(e[0]) || "PARTIELLE".equals(e[0]) || "RUPTURE".equals(e[0])) {
                    Number n = (Number) em
                            .createNativeQuery("SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = ?1")
                            .setParameter(1, t.get("commandeId", String.class)).getSingleResult();
                    suggestions.setNbreLigneLivree(n.intValue());
                }
            }
        } catch (RuntimeException ex) {
            LOG.log(Level.WARNING, "statut d''envoi PharmaML : {0}", ex.getMessage());
        }
        suggestions.setDateCloture(t.get("dateCloture", String.class));
        /*
         * Plan du 20/12, point 2 : bulle (i) de la cible (provenance relue en base) ; source fusionnee en lecture
         * seule. Decision du 21/12 : la cible reste modifiable ; garde-fou (commande en deux clics) si elle contient
         * des lignes deja commandees.
         */
        List<FusionSuggestions.Source> provenance = FusionSuggestions.decoder((String) t.get("fusionSources"));
        if (!provenance.isEmpty()) {
            suggestions.setFusionInfo(FusionSuggestions.bulle(provenance));
        }
        suggestions.setGardeFou(FusionSuggestions.gardeFou((String) t.get("dejaCommandee")));
        String dans = (String) t.get("fusionneeDans");
        if (STATUT_FUSIONNEE.equals(suggestions.getStrSTATUT())) {
            String[] c = dans == null ? new String[0] : dans.split(FusionSuggestions.SEP_CHAMP, -1);
            suggestions.setFusionneeDans(c.length > 0 ? c[0] : "");
            suggestions.setFusionInfo(FusionSuggestions.bulleSource(c.length > 0 ? c[0] : "", c.length > 1 ? c[1] : "",
                    c.length > 2 ? c[2] : "", c.length > 3 ? c[3] : ""));
            suggestions.setVerrouillee(true);
        }
        return suggestions;
    }

    private static Number nombreAgrege(Object o) {
        return o instanceof Number ? (Number) o : Integer.valueOf(0);
    }

    private List<TSuggestionOrderDetails> fetchSuggestionOrderDetails(String searchValue, String suggOrder, int start,
            int limit) {

        List<TSuggestionOrderDetails> detailses = new ArrayList<>();
        try {

            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaQuery<TSuggestionOrderDetails> cq = cb.createQuery(TSuggestionOrderDetails.class);
            Root<TSuggestionOrderDetails> root = cq.from(TSuggestionOrderDetails.class);
            Join<TSuggestionOrderDetails, TSuggestionOrder> join = root.join("lgSUGGESTIONORDERID", JoinType.INNER);
            Join<TSuggestionOrderDetails, TFamille> f = root.join("lgFAMILLEID", JoinType.INNER);
            // ordre stable (nom, puis ligne) : le rang d'un produit ajoute designe toujours la meme page (11.1)
            cq.select(root).orderBy(cb.asc(f.get(TFamille_.strNAME)), cb.asc(root.get("lgSUGGESTIONORDERDETAILSID")));
            List<Predicate> predicates = fetchItemsPredicates(cb, f, join, searchValue, suggOrder);

            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TSuggestionOrderDetails> q = em.createQuery(cq);

            q.setFirstResult(start);
            q.setMaxResults(limit);

            detailses = q.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return detailses;
    }

    private List<Predicate> fetchItemsPredicates(CriteriaBuilder cb, Join<TSuggestionOrderDetails, TFamille> f,
            Join<TSuggestionOrderDetails, TSuggestionOrder> join, String searchValue, String suggOrder) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.equal(join.get(TSuggestionOrder_.lgSUGGESTIONORDERID), suggOrder));
        if (StringUtils.isNotEmpty(searchValue)) {
            searchValue = searchValue + "%";
            predicates.add(cb.or(cb.like(f.get(TFamille_.intCIP), searchValue),
                    cb.like(f.get(TFamille_.strNAME), searchValue), cb.like(f.get(TFamille_.intEAN13), searchValue)));

        }
        return predicates;
    }

    private int fetchItemsCount(String searchValue, String suggOrder) {

        try {

            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TSuggestionOrderDetails> root = cq.from(TSuggestionOrderDetails.class);
            Join<TSuggestionOrderDetails, TSuggestionOrder> join = root.join("lgSUGGESTIONORDERID", JoinType.INNER);
            Join<TSuggestionOrderDetails, TFamille> f = root.join("lgFAMILLEID", JoinType.INNER);
            cq.select(cb.count(root));
            List<Predicate> predicates = fetchItemsPredicates(cb, f, join, searchValue, suggOrder);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = em.createQuery(cq);
            return ((Long) q.getSingleResult()).intValue();

        } catch (Exception e) {

            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    /*
     * private int getProduitQuantity(String lgFamille, int month, int year, String empl) {
     *
     * try { CriteriaBuilder cb = em.getCriteriaBuilder(); CriteriaQuery<Long> cq = cb.createQuery(Long.class);
     * Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class); Join<TPreenregistrementDetail,
     * TFamille> prf = root.join("lgFAMILLEID", JoinType.INNER); Predicate criteria = cb.conjunction(); criteria =
     * cb.and(criteria, cb.equal(root.get("lgPREENREGISTREMENTID").get("bISCANCEL"), false)); criteria =
     * cb.and(criteria, cb.notLike(root.get("lgPREENREGISTREMENTID").get("lgTYPEVENTEID").get("lgTYPEVENTEID"), "5"));
     * criteria = cb.and(criteria, cb.equal(root.get("lgPREENREGISTREMENTID").get("strSTATUT"), "is_Closed")); criteria
     * = cb.and(criteria, cb.equal(
     * root.get("lgPREENREGISTREMENTID").get("lgUSERID").get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), empl));
     * Predicate pu = cb.greaterThan(root.get("lgPREENREGISTREMENTID").get("intPRICE"), 0); cb.and(criteria, pu);
     * Predicate pu2 = cb.greaterThan(root.get(TPreenregistrementDetail_.intQUANTITY), 0); criteria = cb.and(criteria,
     * cb.equal(prf.get(TFamille_.lgFAMILLEID), lgFamille)); Predicate btw = cb.equal(cb.function("MONTH",
     * Integer.class, root.get("dtCREATED")), month); Predicate btw2 = cb.equal(cb.function("YEAR", Integer.class,
     * root.get("dtCREATED")), year); cq.select(cb.sumAsLong(root.get(TPreenregistrementDetail_.intQUANTITY)));
     * cq.where(criteria, btw, pu2, btw2, pu); Query q = em.createQuery(cq); Long r = (Long) q.getSingleResult(); return
     * (r != null ? r.intValue() : 0); } catch (Exception e) { LOG.log(Level.SEVERE, null, e); return 0; }
     *
     * }
     */

    private int getProduitQuantity(String lgFamille, int month, int year, String empl) {

        try {
            LocalDate startDate = LocalDate.of(year, month, 1);
            LocalDate endDate = startDate.plusMonths(1);

            Date dateDebut = java.sql.Timestamp.valueOf(startDate.atStartOfDay());
            Date dateFin = java.sql.Timestamp.valueOf(endDate.atStartOfDay());

            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);

            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);

            Predicate criteria = cb.conjunction();

            criteria = cb.and(criteria, cb.equal(root.get("lgFAMILLEID").get("lgFAMILLEID"), lgFamille));

            criteria = cb.and(criteria, cb.equal(root.get("lgPREENREGISTREMENTID").get("bISCANCEL"), false));

            criteria = cb.and(criteria,
                    cb.notEqual(root.get("lgPREENREGISTREMENTID").get("lgTYPEVENTEID").get("lgTYPEVENTEID"), "5"));

            criteria = cb.and(criteria, cb.equal(root.get("lgPREENREGISTREMENTID").get("strSTATUT"), "is_Closed"));

            criteria = cb.and(criteria, cb.equal(
                    root.get("lgPREENREGISTREMENTID").get("lgUSERID").get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"),
                    empl));

            criteria = cb.and(criteria, cb.greaterThan(root.get("lgPREENREGISTREMENTID").get("intPRICE"), 0));

            criteria = cb.and(criteria, cb.greaterThan(root.get(TPreenregistrementDetail_.intQUANTITY), 0));

            criteria = cb.and(criteria, cb.greaterThanOrEqualTo(root.get("dtCREATED"), dateDebut));

            criteria = cb.and(criteria, cb.lessThan(root.get("dtCREATED"), dateFin));

            cq.select(cb.sumAsLong(root.get(TPreenregistrementDetail_.intQUANTITY)));
            cq.where(criteria);

            Long r = em.createQuery(cq).getSingleResult();

            return r != null ? r.intValue() : 0;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    public TFamilleStock getTProductItemStock(String lgId, String lgEMPLACEMENTID) {
        TFamilleStock productItemStock = null;

        try {
            /* un produit desactive n'a pas de stock actif : cas normal, pas une erreur (appaul, 68 piles le 22/12) */
            productItemStock = em.createQuery(
                    "SELECT t FROM TFamilleStock t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT='enable'",
                    TFamilleStock.class).setParameter(1, lgId).setParameter(2, lgEMPLACEMENTID).setFirstResult(0)
                    .setMaxResults(1).getResultList().stream().findFirst().orElse(null);

        } catch (Exception e) {

            LOG.log(Level.SEVERE, null, e);
        }
        return productItemStock;
    }

    public TFamilleGrossiste findFamilleGrossiste(String lgFAMILLEID, String lgGROSSISTEID) {
        TFamilleGrossiste familleGrossiste = null;

        try {
            Query qry = em.createQuery(
                    "SELECT DISTINCT t FROM TFamilleGrossiste t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgGROSSISTEID.lgGROSSISTEID = ?2  AND t.strSTATUT = ?3 ")
                    .setParameter(1, lgFAMILLEID).setParameter(2, lgGROSSISTEID).setParameter(3, STATUT_ENABLE);
            qry.setMaxResults(1);
            // exploitation du 14/11, S1 : un produit sans fiche chez le grossiste est un cas normal (5 186 piles SEVERE
            // dans la journee d'appaul) ; on lit la liste au lieu d'attendre une exception
            List<?> r = qry.getResultList();
            familleGrossiste = r.isEmpty() ? null : (TFamilleGrossiste) r.get(0);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "fiche du produit " + lgFAMILLEID + " chez le grossiste " + lgGROSSISTEID, e);
        }

        return familleGrossiste;
    }

    /**
     * Plan du 06/11, point 12 : stock du magasin de reserve (type de stock 2) des produits de la page, pour
     * l'emplacement du poste, en une seule requete. Meme source que « Stock Res » de la barre d'information
     * (reappro-infos).
     */
    private Map<String, Integer> stocksReserve(List<TSuggestionOrderDetails> lignes, String empl) {
        Map<String, Integer> resultat = new java.util.HashMap<>();
        List<String> ids = lignes.stream().map(d -> d.getLgFAMILLEID().getLgFAMILLEID()).distinct()
                .collect(Collectors.toList());
        if (ids.isEmpty()) {
            return resultat;
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> rows = getEmg().createNativeQuery(
                    "SELECT tsf.lg_FAMILLE_ID, tsf.int_NUMBER FROM t_type_stock_famille tsf WHERE tsf.lg_TYPE_STOCK_ID = '2'"
                            + " AND tsf.lg_EMPLACEMENT_ID = ?1 AND tsf.lg_FAMILLE_ID IN ?2")
                    .setParameter(1, empl != null ? empl : "").setParameter(2, ids).getResultList();
            for (Object[] r : rows) {
                if (r[0] != null && r[1] != null && !resultat.containsKey(r[0].toString())) {
                    resultat.put(r[0].toString(), ((Number) r[1]).intValue());
                }
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "stock reserve de la suggestion", e);
        }
        return resultat;
    }

    /**
     * Plan du 17/12, point 2 : stock des articles detail (boites ouvertes) des produits de la page, pour l'emplacement
     * du poste, en une seule requete. Cle = produit parent ; valeur = [nom du detail, stock] par detail actif, trie par
     * nom. Remplace l'ouverture de la fenetre « STOCK DETAIL » par une bulle.
     */
    private Map<String, List<Object[]>> stocksDetail(List<TSuggestionOrderDetails> lignes, String empl) {
        Map<String, List<Object[]>> resultat = new java.util.HashMap<>();
        List<String> ids = lignes.stream().map(d -> d.getLgFAMILLEID())
                .filter(f -> f.getBoolDECONDITIONNEEXIST() != null && f.getBoolDECONDITIONNEEXIST() == 1)
                .map(TFamille::getLgFAMILLEID).distinct().collect(Collectors.toList());
        if (ids.isEmpty()) {
            return resultat;
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> rows = getEmg().createNativeQuery(
                    "SELECT d.lg_FAMILLE_PARENT_ID, d.str_NAME, IFNULL(SUM(sd.int_NUMBER_AVAILABLE), 0), d.lg_FAMILLE_ID FROM t_famille d"
                            + " LEFT JOIN t_famille_stock sd ON sd.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND sd.lg_EMPLACEMENT_ID = ?1"
                            + " WHERE d.lg_FAMILLE_PARENT_ID IN ?2 AND d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable'"
                            + " GROUP BY d.lg_FAMILLE_ID, d.lg_FAMILLE_PARENT_ID, d.str_NAME ORDER BY d.str_NAME")
                    .setParameter(1, empl != null ? empl : "").setParameter(2, ids).getResultList();
            Map<String, int[]> consos = consommationsDetail(
                    rows.stream().map(r -> String.valueOf(r[3])).collect(Collectors.toList()), empl, LocalDate.now());
            for (Object[] r : rows) {
                if (r[0] != null) {
                    resultat.computeIfAbsent(r[0].toString(), k -> new ArrayList<>())
                            .add(new Object[] { r[1] != null ? r[1].toString() : "",
                                    r[2] != null ? ((Number) r[2]).intValue() : 0,
                                    consos.getOrDefault(String.valueOf(r[3]), new int[MOIS_CONSO_DETAIL]) });
                }
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "stock detail de la suggestion", e);
        }
        return resultat;
    }

    /** Plan du 27/12, point 2 : mois montres dans la bulle du detail, le mois en cours puis les trois precedents. */
    static final int MOIS_CONSO_DETAIL = 4;

    /**
     * Plan du 27/12, point 2 : unites vendues de chaque article detail, du mois en cours ([0]) au troisieme mois
     * precedent ([3]). Memes ventes retenues que les colonnes de consommation de la boite (getProduitQuantity), en une
     * seule requete pour la page.
     */
    private Map<String, int[]> consommationsDetail(List<String> ids, String empl, LocalDate jour) {
        Map<String, int[]> resultat = new java.util.HashMap<>();
        if (ids.isEmpty()) {
            return resultat;
        }
        LocalDate mois = jour.withDayOfMonth(1);
        @SuppressWarnings("unchecked")
        List<Object[]> rows = getEmg().createNativeQuery(
                "SELECT d.lg_FAMILLE_ID, YEAR(d.dt_CREATED) * 12 + MONTH(d.dt_CREATED), SUM(d.int_QUANTITY)"
                        + " FROM t_preenregistrement_detail d"
                        + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID"
                        + " JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID"
                        + " WHERE d.lg_FAMILLE_ID IN ?1 AND d.dt_CREATED >= ?2 AND d.dt_CREATED < ?3 AND d.int_QUANTITY > 0"
                        + " AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0"
                        + " AND p.lg_TYPE_VENTE_ID <> '5' AND u.lg_EMPLACEMENT_ID = ?4"
                        + " GROUP BY d.lg_FAMILLE_ID, YEAR(d.dt_CREATED) * 12 + MONTH(d.dt_CREATED)")
                .setParameter(1, ids)
                .setParameter(2, java.sql.Timestamp.valueOf(mois.minusMonths(MOIS_CONSO_DETAIL - 1L).atStartOfDay()))
                .setParameter(3, java.sql.Timestamp.valueOf(mois.plusMonths(1).atStartOfDay()))
                .setParameter(4, empl != null ? empl : "").getResultList();
        for (Object[] r : rows) {
            int rang = rangMoisDetail(mois, ((Number) r[1]).intValue());
            if (rang >= 0 && rang < MOIS_CONSO_DETAIL) {
                resultat.computeIfAbsent(r[0].toString(), k -> new int[MOIS_CONSO_DETAIL])[rang] = ((Number) r[2])
                        .intValue();
            }
        }
        return resultat;
    }

    /** Rang d'un mois (annee x 12 + mois) : 0 = mois en cours, 1 = mois precedent, y compris au passage d'annee. */
    static int rangMoisDetail(LocalDate moisCourant, int cle) {
        return moisCourant.getYear() * 12 + moisCourant.getMonthValue() - cle;
    }

    /** Champs « int_STOCK_DETAIL » (somme) et « detailStock » (nom et stock de chaque detail) d'une ligne. */
    static void ajouterStockDetail(JSONObject json, List<Object[]> details) {
        if (details == null || details.isEmpty()) {
            return;
        }
        int somme = 0;
        JSONArray liste = new JSONArray();
        for (Object[] d : details) {
            int stock = (Integer) d[1];
            somme += stock;
            JSONObject detail = new JSONObject().put("nom", d[0]).put("stock", stock);
            if (d.length > 2) {
                detail.put("conso", new JSONArray((int[]) d[2]));
            }
            liste.put(detail);
        }
        json.put("int_STOCK_DETAIL", somme);
        json.put("detailStock", liste);
    }

    @Override
    public JSONObject fetchItems(String suggestionId, String searchValue, int start, int limit) {
        // removeInBulk(supprimerLigneSuggestion(suggestionId));

        long globalStart = System.currentTimeMillis();

        TUser tUser = sessionHelperService.getCurrentUser();
        JSONObject data = new JSONObject();

        long t0 = System.currentTimeMillis();
        int count = fetchItemsCount(searchValue, suggestionId);
        LOG.fine(() -> "SUGGESTION PERF - fetchItemsCount = " + (System.currentTimeMillis() - t0) + " ms, count="
                + count);

        if (count == 0) {
            LOG.fine(
                    () -> "SUGGESTION PERF - total fetchItems = " + (System.currentTimeMillis() - globalStart) + " ms");
            return data.put("total", count).put("data", Collections.emptyList());
        }

        long t1 = System.currentTimeMillis();
        List<TSuggestionOrderDetails> detailses = fetchSuggestionOrderDetails(searchValue, suggestionId, start, limit);
        LOG.fine(() -> "SUGGESTION PERF - fetchSuggestionOrderDetails = " + (System.currentTimeMillis() - t1)
                + " ms, size=" + detailses.size());

        if (detailses.isEmpty()) {
            LOG.fine(
                    () -> "SUGGESTION PERF - total fetchItems = " + (System.currentTimeMillis() - globalStart) + " ms");
            return data.put("total", count).put("data", Collections.emptyList());
        }

        try {
            TGrossiste grossiste = detailses.get(0).getLgSUGGESTIONORDERID().getLgGROSSISTEID();

            JSONArray arrayObj = new JSONArray();
            Integer intACHAT = 0;
            Integer intVENTE = 0;
            String empl = tUser.getLgEMPLACEMENTID().getLgEMPLACEMENTID();

            LocalDate today = LocalDate.now();
            LocalDate moisUn = LocalDate.of(today.getYear(), today.getMonthValue(), 1);
            LocalDate nMoinsUn = moisUn.minusMonths(1);
            LocalDate nMoinsDeux = moisUn.minusMonths(2);
            LocalDate nMoinsTrois = moisUn.minusMonths(3);

            data.put("total", count);
            Map<String, Integer> reserves = stocksReserve(detailses, empl);
            Map<String, List<Object[]>> details = stocksDetail(detailses, empl);

            long boucleStart = System.currentTimeMillis();
            /* demande du 09/11 : produits de la page, pour les donnees de l'extranet du grossiste */
            List<rest.service.extranet.commun.InfosGrossiste.Produit> produitsExtranet = new ArrayList<>();

            for (TSuggestionOrderDetails order : detailses) {
                long lineStart = System.currentTimeMillis();

                TFamille famille = order.getLgFAMILLEID();
                JSONObject json = new JSONObject();

                long stockStart = System.currentTimeMillis();
                TFamilleStock oTFamillestock = getTProductItemStock(famille.getLgFAMILLEID(), empl);
                LOG.fine(() -> "SUGGESTION PERF - stock produit " + famille.getLgFAMILLEID() + " = "
                        + (System.currentTimeMillis() - stockStart) + " ms");

                /*
                 * journaux d'appaul du 22/12 : la ligne etait retiree de la liste sans rien dire (23 lignes de 6
                 * suggestions), mais restait dans la suggestion. Elle est montree, stock 0, marquee « sans stock actif
                 * ».
                 */
                Integer disponible = oTFamillestock == null ? null : oTFamillestock.getIntNUMBERAVAILABLE();
                int stockProduit = disponible == null ? 0 : disponible;
                json.put("sansStockActif", oTFamillestock == null);
                json.put("produitDesactive", !"enable".equals(famille.getStrSTATUT()));

                long fgStart = System.currentTimeMillis();
                TFamilleGrossiste familleGrossiste = findFamilleGrossiste(famille.getLgFAMILLEID(),
                        grossiste.getLgGROSSISTEID());
                LOG.fine(() -> "SUGGESTION PERF - familleGrossiste produit " + famille.getLgFAMILLEID() + " = "
                        + (System.currentTimeMillis() - fgStart) + " ms");

                json.put("lg_SUGGESTION_ORDER_DETAILS_ID", order.getLgSUGGESTIONORDERDETAILSID());
                json.put("lg_FAMILLE_ID", famille.getLgFAMILLEID());
                json.put("bool_DECONDITIONNE_EXIST", famille.getBoolDECONDITIONNEEXIST());
                ajouterStockDetail(json, details.get(famille.getLgFAMILLEID()));
                json.put("lg_GROSSISTE_ID", order.getLgGROSSISTEID().getLgGROSSISTEID());

                json.put("str_FAMILLE_CIP",
                        familleGrossiste != null ? familleGrossiste.getStrCODEARTICLE() : famille.getIntCIP());

                json.put("str_FAMILLE_NAME", famille.getStrDESCRIPTION());
                // plan du 21/11, point 4.5 : classe ABC de la fiche, affichee apres le nom
                json.put("str_CLASSE_ABC", rest.service.dto.ClasseAbc.lettre(famille.getLgCLASSEABCID()));
                produitsExtranet.add(new rest.service.extranet.commun.InfosGrossiste.Produit(
                        order.getLgSUGGESTIONORDERDETAILSID(), famille.getStrNAME(),
                        java.util.Arrays.asList(famille.getIntCIP(), famille.getIntCIP2(), famille.getIntCIP3(),
                                famille.getIntCIP4(), famille.getIntEAN13()),
                        java.util.Arrays.asList(famille.getStrPSCODE(),
                                familleGrossiste != null ? familleGrossiste.getStrCODEARTICLE() : null)));

                json.put("int_DATE_BUTOIR_ARTICLE", famille.getLgCODEGESTIONID() != null
                        ? famille.getLgCODEGESTIONID().getIntDATEBUTOIRARTICLE() : 0);

                json.put("int_STOCK", stockProduit);
                // plan du 06/11, point 12 : colonne RES = « Stock Res » de la barre d'information (meme source)
                json.put("int_STOCK_RESERVE", reserves.getOrDefault(famille.getLgFAMILLEID(), 0));
                json.put("int_NUMBER", order.getIntNUMBER());

                long etatStart = System.currentTimeMillis();
                json.put("produitState", new JSONObject(productStateService.getEtatProduit(famille.getLgFAMILLEID())));
                LOG.fine(() -> "SUGGESTION PERF - etatProduit produit " + famille.getLgFAMILLEID() + " = "
                        + (System.currentTimeMillis() - etatStart) + " ms");

                json.put("int_SEUIL", famille.getIntSEUILMIN());
                json.put("str_STATUT", order.getStrSTATUT());
                json.put("lg_FAMILLE_PRIX_VENTE", order.getIntPRICEDETAIL());
                json.put("lg_FAMILLE_PRIX_ACHAT", famille.getIntPAT());
                json.put("int_PAF_SUGG", order.getIntPAFDETAIL());
                json.put("int_PRIX_REFERENCE", famille.getIntPRICETIPS());
                json.put("lg_SUGGESTION_ORDER_ID", order.getLgSUGGESTIONORDERID().getLgSUGGESTIONORDERID());

                int intQTEREASSORT = 0;
                try {
                    intQTEREASSORT = stockProduit - famille.getIntSEUILMIN();

                    if (intQTEREASSORT < 0) {
                        intQTEREASSORT = -1 * intQTEREASSORT;
                    } else {
                        intQTEREASSORT = 0;
                    }
                } catch (Exception e) {
                    LOG.log(Level.SEVERE, "Erreur calcul int_QTE_REASSORT produit " + famille.getLgFAMILLEID(), e);
                }

                json.put("int_QTE_REASSORT", intQTEREASSORT);

                intACHAT = intACHAT + order.getIntPAFDETAIL();
                intVENTE = intVENTE + order.getIntPRICEDETAIL();

                json.put("int_ACHAT", intACHAT);
                json.put("int_VENTE", intVENTE);

                long q0 = System.currentTimeMillis();
                json.put("int_VALUE0",
                        getProduitQuantity(famille.getLgFAMILLEID(), moisUn.getMonthValue(), moisUn.getYear(), empl));
                LOG.fine(() -> "SUGGESTION PERF - qte mois courant produit " + famille.getLgFAMILLEID() + " = "
                        + (System.currentTimeMillis() - q0) + " ms");

                long q1 = System.currentTimeMillis();
                json.put("int_VALUE1", getProduitQuantity(famille.getLgFAMILLEID(), nMoinsUn.getMonthValue(),
                        nMoinsUn.getYear(), empl));
                LOG.fine(() -> "SUGGESTION PERF - qte M-1 produit " + famille.getLgFAMILLEID() + " = "
                        + (System.currentTimeMillis() - q1) + " ms");

                long q2 = System.currentTimeMillis();
                json.put("int_VALUE2", getProduitQuantity(famille.getLgFAMILLEID(), nMoinsDeux.getMonthValue(),
                        nMoinsDeux.getYear(), empl));
                LOG.fine(() -> "SUGGESTION PERF - qte M-2 produit " + famille.getLgFAMILLEID() + " = "
                        + (System.currentTimeMillis() - q2) + " ms");

                long q3 = System.currentTimeMillis();
                json.put("int_VALUE3", getProduitQuantity(famille.getLgFAMILLEID(), nMoinsTrois.getMonthValue(),
                        nMoinsTrois.getYear(), empl));
                LOG.fine(() -> "SUGGESTION PERF - qte M-3 produit " + famille.getLgFAMILLEID() + " = "
                        + (System.currentTimeMillis() - q3) + " ms");

                arrayObj.put(json);

                LOG.fine(() -> "SUGGESTION PERF - ligne produit " + famille.getLgFAMILLEID() + " total = "
                        + (System.currentTimeMillis() - lineStart) + " ms");
            }

            LOG.fine(() -> "SUGGESTION PERF - boucle totale = " + (System.currentTimeMillis() - boucleStart) + " ms");
            ajouterColisage(arrayObj);
            ajouterInfosExtranet(arrayObj, produitsExtranet, grossiste, data);

            data.put("data", arrayObj);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }

        LOG.fine(() -> "SUGGESTION PERF - total fetchItems = " + (System.currentTimeMillis() - globalStart) + " ms");

        return data;
    }

    /**
     * Demande du 09/11 : unites gratuites, stock (si KEY_AFFICHER_STOCK_GROSSISTE = 1) et commandes en cours lus dans
     * les listes gardees de l'extranet lie au grossiste de la suggestion. Ne bloque jamais la suggestion : sans lien ou
     * en cas d'erreur, les lignes restent telles quelles.
     */
    private void ajouterInfosExtranet(JSONArray lignes,
            List<rest.service.extranet.commun.InfosGrossiste.Produit> produits, TGrossiste grossiste, JSONObject data) {
        try {
            rest.service.extranet.commun.SourceExtranet source = grossiste == null ? null
                    : new rest.service.extranet.commun.LiaisonGrossistes(em).sourceDe(grossiste.getLgGROSSISTEID());
            if (source == null) {
                data.put("extranet", JSONObject.NULL);
                return;
            }
            boolean stock = rest.service.extranet.commun.InfosGrossiste.stockAffiche(em);
            Map<String, JSONObject> infos = rest.service.extranet.commun.InfosGrossiste.pourProduits(em, source,
                    produits, stock);
            for (int i = 0; i < lignes.length(); i++) {
                JSONObject l = lignes.getJSONObject(i);
                JSONObject o = infos.get(l.optString("lg_SUGGESTION_ORDER_DETAILS_ID"));
                if (o != null) {
                    l.put("extranet", o);
                }
            }
            data.put("extranet",
                    new JSONObject().put("source", source.name())
                            .put("libelle", rest.service.extranet.commun.LiaisonGrossistes.libelle(source))
                            .put("stockAffiche", stock));
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "Suggestion : donnees de l'extranet illisibles ({0})", e.getClass().getSimpleName());
            data.put("extranet", JSONObject.NULL);
        }
    }

    @Override
    public void deleteSuggestion(String suggestionId) {
        TSuggestionOrder suggestionOrder = em.find(TSuggestionOrder.class, suggestionId);
        if (Objects.nonNull(suggestionOrder)) {
            /*
             * 09/12 : les lignes d'une suggestion supprimee en entier sont tracees comme les lignes retirees une a une,
             * dans la meme transaction. Sans cela, ses produits sous seuil disparaissaient sans laisser de raison
             * (liste « sous seuil, a decider »).
             */
            em.createNativeQuery("INSERT INTO t_suggestion_ligne_retiree (lg_ID, lg_SUGGESTION_ORDER_ID,"
                    + " lg_FAMILLE_ID, int_NUMBER, int_PAF_DETAIL, int_PRICE_DETAIL, str_MOTIF, lg_USER_ID, dt_RETRAIT)"
                    + " SELECT UUID(), d.lg_SUGGESTION_ORDER_ID, d.lg_FAMILLE_ID, COALESCE(d.int_NUMBER, 0),"
                    + " d.int_PAF_DETAIL, d.int_PRICE_DETAIL, :motif, :user, NOW() FROM t_suggestion_order_details d"
                    + " WHERE d.lg_SUGGESTION_ORDER_ID = :id")
                    .setParameter("motif", rest.service.suggestion.SousSeuilADecider.MOTIF_SUGGESTION_SUPPRIMEE)
                    .setParameter("user", utilisateurCourant()).setParameter("id", suggestionId).executeUpdate();
            // 09/12 (produits sous seuil non suggeres, point 3) : la suppression laisse une trace dans le journal,
            // ecrite avant la suppression pour lire encore les produits
            journaliserSuppression(suggestionOrder);
            em.remove(suggestionOrder);
        }

    }

    /**
     * 09/12 (point 3) : retrait de produits d'une suggestion (0 + Entree, corbeille de la ligne, nettoyage, equivalence
     * DCI) ecrit dans le journal, une ligne par suggestion : utilisateur, reference, grossiste, statut, motif et
     * produits. Lu par l'ecran « Fichier Journal ». Un incident ici ne doit pas empecher le retrait : il est journalise
     * en avertissement.
     */
    private void journaliserRetraitAuJournal(List<String> itemIds, String motif, String userId) {
        try {
            TUser user = userId == null ? null : em.find(TUser.class, userId);
            if (user == null) {
                user = sessionHelperService.getCurrentUser();
            }
            if (user == null) {
                LOG.log(Level.WARNING, "Retrait de {0} ligne(s) de suggestion sans utilisateur : non journalise",
                        itemIds.size());
                return;
            }
            @SuppressWarnings("unchecked")
            List<Object[]> lignes = em
                    .createNativeQuery("SELECT o.str_REF, o.str_STATUT, g.str_LIBELLE, f.int_CIP,"
                            + " f.str_NAME, COALESCE(d.int_NUMBER, 0) FROM t_suggestion_order_details d"
                            + " JOIN t_suggestion_order o ON o.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID"
                            + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                            + " LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                            + " WHERE d.lg_SUGGESTION_ORDER_DETAILS_ID IN (:ids) ORDER BY o.str_REF, f.str_NAME")
                    .setParameter("ids", itemIds).getResultList();
            Map<String, List<Object[]>> parSuggestion = new LinkedHashMap<>();
            for (Object[] l : lignes) {
                parSuggestion.computeIfAbsent(String.valueOf(l[0]), k -> new ArrayList<>()).add(l);
            }
            for (Map.Entry<String, List<Object[]>> e : parSuggestion.entrySet()) {
                Object[] premiere = e.getValue().get(0);
                List<String> produits = e.getValue().stream()
                        .map(l -> StringUtils.defaultString((String) l[3]) + " "
                                + StringUtils.defaultString((String) l[4]) + " x" + ((Number) l[5]).intValue())
                        .collect(Collectors.toList());
                logService.journaliser(user, e.getKey(), descriptionRetrait(e.getKey(), (String) premiere[2],
                        (String) premiere[1], motif, user, produits), TypeLog.SUGGESTION, new TSuggestionOrder(), null);
            }
        } catch (RuntimeException ex) {
            LOG.log(Level.WARNING, "Retrait de lignes de suggestion non journalise", ex);
        }
    }

    static String descriptionRetrait(String ref, String grossiste, String statut, String motif, TUser user,
            List<String> produits) {
        StringBuilder sb = new StringBuilder("Retrait de ").append(produits.size())
                .append(produits.size() > 1 ? " produits" : " produit").append(" de la suggestion ").append(ref)
                .append(" (");
        if (grossiste != null) {
            sb.append(grossiste).append(", ");
        }
        sb.append("statut ").append(statut).append(", motif ").append(libelleMotif(motif)).append(") par ")
                .append(StringUtils.defaultString(user.getStrFIRSTNAME())).append(' ')
                .append(StringUtils.defaultString(user.getStrLASTNAME())).append(" : ");
        return ajouterProduits(sb, produits);
    }

    private static String libelleMotif(String motif) {
        if (MOTIF_SUPPRESSION_USER.equals(motif)) {
            return "retire par l'utilisateur";
        }
        if (MOTIF_SUPPRESSION_EQUIVALENCE_DCI.equals(motif)) {
            return "equivalence DCI";
        }
        if (MOTIF_DEJA_EN_SUGGESTION.equals(motif)) {
            return "deja dans une autre suggestion";
        }
        return StringUtils.defaultString(motif);
    }

    /** Ajoute les produits « CIP NOM xQTE » separes par « ; », coupes a LONGUEUR_TRACE_SUPPRESSION. */
    private static String ajouterProduits(StringBuilder sb, List<String> produits) {
        int ecrits = 0;
        for (String morceau : produits) {
            String reste = " ... et " + (produits.size() - ecrits) + " autres produits";
            if (sb.length() + morceau.length() + 3 + reste.length() > LONGUEUR_TRACE_SUPPRESSION) {
                sb.append(reste);
                return sb.toString();
            }
            if (ecrits > 0) {
                sb.append(" ; ");
            }
            sb.append(morceau);
            ecrits++;
        }
        return sb.toString();
    }

    /**
     * Plan du 17/12, point 2 : une suggestion deja commandee, supprimee par une fusion, laisse une trace au journal
     * (reference, grossiste, mode et date de commande, produits, suggestion qui la recoit, auteur).
     */
    private void journaliserFusionCommandee(TSuggestionOrder source, TSuggestionOrder cible) {
        TUser user = sessionHelperService.getCurrentUser();
        if (user == null) {
            LOG.log(Level.WARNING,
                    "Fusion de la suggestion commandee {0} sans utilisateur de session : non journalisee",
                    source.getStrREF());
            return;
        }
        logService.journaliser(user, source.getStrREF(), descriptionFusionCommandee(source, cible, user),
                TypeLog.SUGGESTION, source, null);
    }

    static String descriptionFusionCommandee(TSuggestionOrder source, TSuggestionOrder cible, TUser user) {
        String s = descriptionSuppression(source, user);
        return "Fusion d'une suggestion commandée dans " + cible.getStrREF() + " — " + s;
    }

    /** Longueur gardee pour la description du journal (colonne de 2000, la reference y est ajoutee). */
    private static final int LONGUEUR_TRACE_SUPPRESSION = 1800;

    private void journaliserSuppression(TSuggestionOrder suggestionOrder) {
        TUser user = sessionHelperService.getCurrentUser();
        if (user == null) {
            LOG.log(Level.WARNING, "Suppression de la suggestion {0} sans utilisateur de session : non journalisee",
                    suggestionOrder.getStrREF());
            return;
        }
        logService.journaliser(user, suggestionOrder.getStrREF(), descriptionSuppression(suggestionOrder, user),
                TypeLog.SUGGESTION, suggestionOrder, null);
    }

    static String descriptionSuppression(TSuggestionOrder suggestionOrder, TUser user) {
        List<TSuggestionOrderDetails> lignes = suggestionOrder.getTSuggestionOrderDetailsCollection() == null
                ? Collections.emptyList() : new ArrayList<>(suggestionOrder.getTSuggestionOrderDetailsCollection());
        StringBuilder sb = new StringBuilder("Suppression de la suggestion ").append(suggestionOrder.getStrREF());
        sb.append(" (");
        if (suggestionOrder.getLgGROSSISTEID() != null) {
            sb.append(suggestionOrder.getLgGROSSISTEID().getStrLIBELLE()).append(", ");
        }
        sb.append("statut ").append(suggestionOrder.getStrSTATUT()).append(", ").append(lignes.size())
                .append(lignes.size() > 1 ? " produits)" : " produit)");
        sb.append(" par ").append(StringUtils.defaultString(user.getStrFIRSTNAME())).append(' ')
                .append(StringUtils.defaultString(user.getStrLASTNAME())).append(" : ");
        List<String> produits = new ArrayList<>();
        for (TSuggestionOrderDetails ligne : lignes) {
            TFamille famille = ligne.getLgFAMILLEID();
            produits.add((famille == null ? "?" : StringUtils.defaultString(famille.getIntCIP()) + " "
                    + StringUtils.defaultString(famille.getStrNAME())) + " x" + ligne.getIntNUMBER());
        }
        return ajouterProduits(sb, produits);
    }

    @Override
    public int recalculerProduits(Collection<String> famillesIds, TEmplacement emplacement) {
        if (famillesIds == null || famillesIds.isEmpty() || emplacement == null) {
            return 0;
        }
        int suggeres = 0;
        for (String id : famillesIds) {
            try {
                TFamille famille = em.find(TFamille.class, id);
                if (famille == null) {
                    continue;
                }
                proccessSuggetion(famille, emplacement);
                Number n = (Number) em
                        .createNativeQuery("SELECT COUNT(*) FROM t_suggestion_order_details d"
                                + " JOIN t_suggestion_order o ON o.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID"
                                + " WHERE d.lg_FAMILLE_ID = ?1 AND o.str_STATUT = 'auto'")
                        .setParameter(1, id).getSingleResult();
                if (n != null && n.intValue() > 0) {
                    suggeres++;
                }
            } catch (RuntimeException e) {
                LOG.log(Level.WARNING, "Recalcul de la suggestion du produit " + id, e);
            }
        }
        return suggeres;
    }

    @Override
    public boolean changeGrossiste(String suggestionId, String grossisteId) {
        TSuggestionOrder suggestionOrder = suggestionId == null ? null
                : this.em.find(TSuggestionOrder.class, suggestionId);
        TGrossiste grossiste = grossisteId == null ? null : this.em.find(TGrossiste.class, grossisteId);
        if (suggestionOrder == null || grossiste == null) {
            /* suggestion ou grossiste inconnu : rien n'est change (controle de saisie du 07/10) */
            return false;
        }
        if (refusVerrou(this.em, suggestionId) != null) {
            /* plan du 20/12, point 2 : suggestion en lecture seule, rien n'est change */
            return false;
        }
        boolean existAnother = existAnotherSuggesstion(grossiste);
        /* Codex 21/12 (contre-verification 2, point 10) : changer de grossiste est une modification */
        if (!grossiste.getLgGROSSISTEID().equals(suggestionOrder.getLgGROSSISTEID() == null ? null
                : suggestionOrder.getLgGROSSISTEID().getLgGROSSISTEID())) {
            marquerModifiee(suggestionOrder);
        }
        suggestionOrder.setLgGROSSISTEID(grossiste);
        suggestionOrder.setDtUPDATED(new Date());
        this.em.merge(suggestionOrder);
        return existAnother;
    }

    private boolean existAnotherSuggesstion(TGrossiste grossiste) {
        try {
            Query count = this.em
                    .createQuery("SELECT COUNT(o) FROM TSuggestionOrder o WHERE o.lgGROSSISTEID.lgGROSSISTEID=?1")
                    .setParameter(1, grossiste.getLgGROSSISTEID());
            return ((Number) count.getSingleResult()).intValue() > 0;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return false;
        }
    }

    private List<TSuggestionOrder> getAnotherSuggesstions(TGrossiste grossiste, String suggestionId) {
        try {
            TypedQuery<TSuggestionOrder> query = this.em.createQuery(
                    "SELECT o FROM TSuggestionOrder o WHERE o.lgGROSSISTEID.lgGROSSISTEID=?1 AND o.lgSUGGESTIONORDERID <>?2 ",
                    TSuggestionOrder.class).setParameter(1, grossiste.getLgGROSSISTEID()).setParameter(2, suggestionId);
            /* plan du 20/12, point 2 : une source fusionnee (lecture seule, sans ligne) n'est pas reprise */
            return query.getResultList().stream().filter(o -> refusVerrou(this.em, o.getLgSUGGESTIONORDERID()) == null)
                    .collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public void mergeSuggestion(String suggestionId, String grossisteId) {
        if (refusVerrou(this.em, suggestionId) != null) {
            return;
        }
        TSuggestionOrder suggestionOrder = this.em.find(TSuggestionOrder.class, suggestionId);
        TGrossiste grossiste = this.em.find(TGrossiste.class, grossisteId);
        Collection<TSuggestionOrderDetails> tOrderDetailCollection = suggestionOrder
                .getTSuggestionOrderDetailsCollection();

        List<TSuggestionOrder> suggestionOrders = this.getAnotherSuggesstions(grossiste, suggestionId);

        for (TSuggestionOrder order0 : suggestionOrders) {

            for (TSuggestionOrderDetails tOrderDetail : order0.getTSuggestionOrderDetailsCollection()) {
                TFamille famille = tOrderDetail.getLgFAMILLEID();
                boolean isExist = false;
                for (TSuggestionOrderDetails ite : tOrderDetailCollection) {
                    if (famille.getLgFAMILLEID().equals(ite.getLgFAMILLEID().getLgFAMILLEID())) {
                        ite.setIntNUMBER(ite.getIntNUMBER() + tOrderDetail.getIntNUMBER());
                        this.em.merge(ite);

                        isExist = true;
                        break;
                    }
                }
                if (!isExist) {
                    TSuggestionOrderDetails orderDetail = createMergeDetails(suggestionOrder, tOrderDetail);
                    tOrderDetailCollection.add(orderDetail);

                }
            }
            /* Codex 21/12 (contre-verification 2, point 13) : les lignes absorbees emportent leur garde-fou */
            heriterDejaCommandee(this.em, order0.getLgSUGGESTIONORDERID(),
                    Collections.singletonList(suggestionOrder.getLgSUGGESTIONORDERID()));
            /*
             * Codex 21/12 (contre-verification 3, point 3.2.1) : une suggestion commandee directement (sans garde-fou
             * herite) ajoute sa propre commande (date, mode) au garde-fou de la cible, comme dans FUSIONNER
             */
            if (estCommandee(order0)) {
                ajouterCommandeDirecte(order0.getLgSUGGESTIONORDERID(), suggestionOrder.getLgSUGGESTIONORDERID());
            }
            marquerModifiee(suggestionOrder);
            this.em.remove(order0);
            suggestionOrder.setDtUPDATED(new Date());
            this.em.merge(suggestionOrder);

        }
    }

    @Override
    public JSONObject createSuggestionManuelle(String grossisteId) {
        try {
            TGrossiste grossiste = this.em.find(TGrossiste.class, grossisteId);
            if (grossiste == null) {
                return new JSONObject().put("success", false).put("msg", "Grossiste introuvable");
            }
            TSuggestionOrder suggestionOrder = createSuggestionOrder(grossiste, STATUT_IS_PROGRESS);
            return new JSONObject().put("success", true).put("suggestionId", suggestionOrder.getLgSUGGESTIONORDERID())
                    .put("ref", suggestionOrder.getStrREF());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Creation suggestion manuelle impossible", e);
            return new JSONObject().put("success", false).put("msg", "La création a échoué");
        }
    }

    /** Mode de commande enregistre (colonne non mappee de l'entite), vide si aucun. */
    private String modeCommande(String suggestionId) {
        List<?> r = this.em.createNativeQuery(
                "SELECT IFNULL(str_MODE_COMMANDE, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = ?1")
                .setParameter(1, suggestionId).getResultList();
        return r.isEmpty() || r.get(0) == null ? "" : r.get(0).toString();
    }

    /**
     * Plan du 20/12, point 2 : une ligne par suggestion fusionnee (cible en premier, ordre 0), toutes du meme lot. Le
     * lot commence par l'horodatage : le plus grand est la derniere fusion de la cible.
     */
    private void ecrireProvenance(TSuggestionOrder cible, List<TSuggestionOrder> suggestions,
            List<FusionSuggestions.Source> provenance, List<int[]> volumes) {
        String lot = new java.text.SimpleDateFormat("yyyyMMddHHmmssSSS").format(new Date()) + "-"
                + UUID.randomUUID().toString().substring(0, 8);
        String user = utilisateurCourant();
        for (int i = 0; i < suggestions.size(); i++) {
            TSuggestionOrder s = suggestions.get(i);
            FusionSuggestions.Source p = provenance.get(i);
            this.em.createNativeQuery("INSERT INTO t_suggestion_fusion (lg_ID, str_LOT, lg_CIBLE_ID, str_REF_CIBLE,"
                    + " lg_SOURCE_ID, str_REF, str_STATUT_ORIGINE, str_MODE_ORIGINE, int_ORDRE, int_LIGNES, int_QUANTITE,"
                    + " dt_FUSION, lg_USER_ID) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, NOW(), ?12)")
                    .setParameter(1, UUID.randomUUID().toString()).setParameter(2, lot)
                    .setParameter(3, cible.getLgSUGGESTIONORDERID()).setParameter(4, cible.getStrREF())
                    .setParameter(5, s.getLgSUGGESTIONORDERID()).setParameter(6, p.ref).setParameter(7, p.statut)
                    .setParameter(8, p.mode.isEmpty() ? null : p.mode).setParameter(9, i)
                    .setParameter(10, volumes.get(i)[0]).setParameter(11, volumes.get(i)[1]).setParameter(12, user)
                    .executeUpdate();
        }
    }

    /**
     * Plan du 20/12, point 2 : motif du refus si la suggestion est en lecture seule, null sinon. Lecture seule : source
     * deja fusionnee (sans ligne, sa cible porte ses produits). Decision du 21/12 : la cible d'une fusion n'est plus
     * verrouillee (modifiable, avec un garde-fou a la commande).
     */
    public static String refusVerrou(EntityManager em, String suggestionId) {
        if (suggestionId == null || suggestionId.isEmpty()) {
            return null;
        }
        List<?> r = em
                .createNativeQuery("SELECT o.str_REF, o.str_STATUT, (SELECT MAX(x.str_REF_CIBLE)"
                        + " FROM t_suggestion_fusion x WHERE x.lg_SOURCE_ID = o.lg_SUGGESTION_ORDER_ID"
                        + " AND x.lg_CIBLE_ID <> o.lg_SUGGESTION_ORDER_ID)"
                        + " FROM t_suggestion_order o WHERE o.lg_SUGGESTION_ORDER_ID = ?1")
                .setParameter(1, suggestionId).getResultList();
        if (r.isEmpty()) {
            return null;
        }
        Object[] l = (Object[]) r.get(0);
        String ref = l[0] == null ? "" : l[0].toString();
        String statut = l[1] == null ? "" : l[1].toString();
        if (STATUT_FUSIONNEE.equals(statut)) {
            return "La suggestion " + ref + " a été fusionnée" + (l[2] == null ? "" : " dans " + l[2])
                    + " : elle est en lecture seule";
        }
        return null;
    }

    /**
     * Decision du 21/12 : une cible « cloturee » qui contient des lignes deja commandees repasse « manuelle » a sa
     * premiere modification (saisie, quantite, prix, ajout ou retrait de ligne). Sa provenance (bulle (i)) et son
     * garde-fou restent. Une cible issue de suggestions seulement cloturees reste cloturee, comme toute cloturee.
     * Requete native dans la transaction de l'appelant ; renvoie le nombre de suggestions changees (0 ou 1).
     */
    public static int marquerModifiee(EntityManager em, String suggestionId) {
        if (suggestionId == null || suggestionId.isEmpty()) {
            return 0;
        }
        return em.createNativeQuery("UPDATE t_suggestion_order SET str_STATUT = ?1, dt_UPDATED = NOW()"
                + " WHERE lg_SUGGESTION_ORDER_ID = ?2 AND str_STATUT = ?3 AND IFNULL(str_DEJA_COMMANDEE, '') <> ''")
                .setParameter(1, Constant.STATUT_IS_PROGRESS).setParameter(2, suggestionId)
                .setParameter(3, STATUT_CLOTUREE).executeUpdate();
    }

    /**
     * Codex 21/12 (contre-verification 2, points 13, 14, 15, 4.4) : des lignes qui quittent une suggestion protegee
     * (ancienne fusion, eclatement, clonage, reliquat de substitution) emportent son garde-fou : la suggestion
     * d'arrivee le reunit au sien. Requetes natives dans la transaction de l'appelant (les suggestions d'arrivee
     * doivent etre ecrites : flush avant).
     */
    public static void heriterDejaCommandee(EntityManager em, String depuisId, Collection<String> versIds) {
        if (depuisId == null || versIds == null || versIds.isEmpty()) {
            return;
        }
        List<?> r = em
                .createNativeQuery(
                        "SELECT str_DEJA_COMMANDEE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = ?1")
                .setParameter(1, depuisId).getResultList();
        String garde = r.isEmpty() || r.get(0) == null ? "" : r.get(0).toString();
        if (garde.isEmpty()) {
            return;
        }
        for (String vers : versIds) {
            List<?> c = em
                    .createNativeQuery(
                            "SELECT str_DEJA_COMMANDEE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = ?1")
                    .setParameter(1, vers).getResultList();
            if (c.isEmpty()) {
                continue;
            }
            em.createNativeQuery(
                    "UPDATE t_suggestion_order SET str_DEJA_COMMANDEE = ?1 WHERE lg_SUGGESTION_ORDER_ID = ?2")
                    .setParameter(1,
                            FusionSuggestions.reunirDejaCommandee(c.get(0) == null ? "" : c.get(0).toString(), garde))
                    .setParameter(2, vers).executeUpdate();
        }
    }

    /** Ajoute au garde-fou de {@code versId} la commande (date, mode) de la suggestion commandee {@code depuisId}. */
    private void ajouterCommandeDirecte(String depuisId, String versId) {
        List<?> c = this.em
                .createNativeQuery("SELECT IFNULL(DATE_FORMAT(dt_COMMANDEE, '%d/%m/%Y'), ''),"
                        + " IFNULL(str_MODE_COMMANDE, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = ?1")
                .setParameter(1, depuisId).getResultList();
        List<?> v = this.em.createNativeQuery(
                "SELECT IFNULL(str_DEJA_COMMANDEE, '') FROM t_suggestion_order" + " WHERE lg_SUGGESTION_ORDER_ID = ?1")
                .setParameter(1, versId).getResultList();
        if (c.isEmpty() || v.isEmpty()) {
            return;
        }
        Object[] d = (Object[]) c.get(0);
        this.em.createNativeQuery(
                "UPDATE t_suggestion_order SET str_DEJA_COMMANDEE = ?1 WHERE lg_SUGGESTION_ORDER_ID = ?2")
                .setParameter(1,
                        FusionSuggestions.ajouterDejaCommandee(Objects.toString(v.get(0), ""),
                                Objects.toString(d[0], ""), Objects.toString(d[1], "")))
                .setParameter(2, versId).executeUpdate();
    }

    /** Meme regle pour une entite deja chargee (son statut en memoire suit, rien n'est reecrit par-dessus). */
    private void marquerModifiee(TSuggestionOrder order) {
        if (order == null || !STATUT_CLOTUREE.equals(order.getStrSTATUT())) {
            return;
        }
        if (marquerModifiee(this.em, order.getLgSUGGESTIONORDERID()) > 0) {
            order.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        }
    }

    @Override
    public String refusVerrou(String suggestionId) {
        return refusVerrou(this.em, suggestionId);
    }

    /** Parametre envoye par le second clic de l'ecran pour commander une suggestion qui porte un garde-fou. */
    public static final String PARAM_CONFIRME = "confirmeDejaCommandee";

    /**
     * Garde-fou cote serveur (21/12) : une suggestion qui contient des lignes deja commandees ne se commande (CSV,
     * marquer commandee, PharmaML, Commander, Cloner) qu'avec {@code confirmeDejaCommandee=1}, envoye par le second
     * clic de l'ecran. Sans garde-fou : rien ne change (null). Longueur testee explicitement (entree vide = \u001f).
     */
    public static String refusGardeFou(EntityManager em, String suggestionId, String confirme) {
        if (suggestionId == null || suggestionId.isEmpty() || "1".equals(confirme)) {
            return null;
        }
        List<?> r = em
                .createNativeQuery("SELECT str_DEJA_COMMANDEE FROM t_suggestion_order"
                        + " WHERE lg_SUGGESTION_ORDER_ID = ?1 AND LENGTH(IFNULL(str_DEJA_COMMANDEE, '')) > 0")
                .setParameter(1, suggestionId).getResultList();
        if (r.isEmpty()) {
            return null;
        }
        String texte = FusionSuggestions.gardeFou(r.get(0) == null ? null : r.get(0).toString());
        return texte.replace(" — cliquer encore pour commander", "")
                + " : rien n'a été commandé ; confirmez à l'écran par un second clic.";
    }

    @Override
    public String refusGardeFou(String suggestionId, String confirme) {
        return refusGardeFou(this.em, suggestionId, confirme);
    }

    @Override
    public String gardeFou(String suggestionId) {
        if (suggestionId == null || suggestionId.isEmpty()) {
            return "";
        }
        List<?> r = this.em
                .createNativeQuery(
                        "SELECT str_DEJA_COMMANDEE FROM t_suggestion_order" + " WHERE lg_SUGGESTION_ORDER_ID = ?1")
                .setParameter(1, suggestionId).getResultList();
        return r.isEmpty() ? "" : FusionSuggestions.gardeFou(r.get(0) == null ? null : r.get(0).toString());
    }

    /**
     * Refus de saisie (400) pour une ligne d'une suggestion en lecture seule (source fusionnee) ; sinon la saisie est
     * une modification (decision du 21/12 : cible issue de commandees repassee « manuelle »). Un refus plus loin annule
     * la transaction, ce passage compris (SaisieSuggestionRefusee : rollback).
     */
    private void refuserSiVerrouillee(TSuggestionOrder order) {
        if (order != null) {
            refuser(refusVerrou(this.em, order.getLgSUGGESTIONORDERID()));
            marquerModifiee(order);
        }
    }

    /**
     * Codex 21/12 (contre-verification 2, point 11) : refus seul. La quantite ou le prix valides sans changement
     * (Entree sur la meme valeur) ne sont pas une modification : l'appelant marque la suggestion seulement si la valeur
     * change.
     */
    private void refuserSiFusionnee(TSuggestionOrder order) {
        if (order != null) {
            refuser(refusVerrou(this.em, order.getLgSUGGESTIONORDERID()));
        }
    }

    @Override
    public JSONObject mergeSuggestionSelection(List<String> suggestionIds, String grossisteCibleId) {
        try {
            if (suggestionIds == null || suggestionIds.size() < 2) {
                return new JSONObject().put("success", false).put("msg",
                        "Sélectionnez au moins deux suggestions à fusionner");
            }
            List<TSuggestionOrder> suggestions = new ArrayList<>();
            // grossistes presents dans la selection (id -> libelle), dans l'ordre de rencontre
            java.util.LinkedHashMap<String, String> grossistes = new java.util.LinkedHashMap<>();
            for (String id : suggestionIds) {
                TSuggestionOrder s = this.em.find(TSuggestionOrder.class, id);
                if (s == null) {
                    return new JSONObject().put("success", false).put("msg", "Suggestion introuvable : " + id);
                }
                // Plan du 17/12, point 2 (reponse Q2) : fusion quel que soit le statut, commandee comprise ; une
                // source commandee versee dans une autre est tracee au journal (sa commande n'est pas perdue de vue).
                // Plan du 20/12, point 2 : une suggestion deja fusionnee (gardee sans ligne) ne se fusionne plus.
                if (STATUT_FUSIONNEE.equals(s.getStrSTATUT())) {
                    return new JSONObject().put("success", false).put("msg",
                            "La suggestion " + s.getStrREF() + " est déjà fusionnée : elle ne peut plus l'être");
                }
                if (suggestions.contains(s)) {
                    continue;
                }
                TGrossiste g = s.getLgGROSSISTEID();
                grossistes.put(g != null ? g.getLgGROSSISTEID() : "", g != null ? g.getStrLIBELLE() : "");
                suggestions.add(s);
            }
            // Plusieurs grossistes coches : l'utilisateur choisit celui qui porte la fusion
            // (retour lot 3, point 6). Sans choix transmis, on renvoie la liste a l'ecran
            // pour qu'il fasse choisir, au lieu de refuser.
            if (grossistes.size() > 1 && StringUtils.isBlank(grossisteCibleId)) {
                JSONArray choix = new JSONArray();
                for (java.util.Map.Entry<String, String> g : grossistes.entrySet()) {
                    choix.put(new JSONObject().put("id", g.getKey()).put("libelle", g.getValue()));
                }
                return new JSONObject().put("success", false).put("choixGrossisteRequis", true).put("grossistes",
                        choix);
            }
            // Cible : la premiere suggestion cochee du grossiste choisi (ou la premiere tout court).
            // Les lignes venues des autres grossistes basculent sur le grossiste de la cible
            // (createMergeDetails les rattache a la suggestion cible et a SON grossiste).
            TSuggestionOrder cible = suggestions.get(0);
            if (StringUtils.isNotBlank(grossisteCibleId)) {
                TSuggestionOrder choisie = null;
                for (TSuggestionOrder s : suggestions) {
                    if (s.getLgGROSSISTEID() != null
                            && grossisteCibleId.equals(s.getLgGROSSISTEID().getLgGROSSISTEID())) {
                        choisie = s;
                        break;
                    }
                }
                if (choisie == null) {
                    return new JSONObject().put("success", false).put("msg",
                            "Le grossiste choisi ne correspond à aucune suggestion cochée");
                }
                suggestions.remove(choisie);
                suggestions.add(0, choisie);
                cible = choisie;
            }
            if (suggestions.size() < 2) {
                return new JSONObject().put("success", false).put("msg",
                        "Sélectionnez au moins deux suggestions à fusionner");
            }
            /*
             * Plan du 20/12, point 2 : provenance relevee AVANT la fusion (statut, mode, lignes et quantites d'origine,
             * cible en premier) ; elle decide du statut de la cible et s'ecrit dans t_suggestion_fusion.
             */
            List<FusionSuggestions.Source> provenance = new ArrayList<>();
            for (TSuggestionOrder s : suggestions) {
                provenance.add(new FusionSuggestions.Source(s.getStrREF(), s.getStrSTATUT(),
                        modeCommande(s.getLgSUGGESTIONORDERID())));
            }
            List<int[]> volumes = new ArrayList<>();
            for (TSuggestionOrder s : suggestions) {
                int n = 0, qte = 0;
                for (TSuggestionOrderDetails l : s.getTSuggestionOrderDetailsCollection()) {
                    n++;
                    qte += l.getIntNUMBER() == null ? 0 : l.getIntNUMBER();
                }
                volumes.add(new int[] { n, qte });
            }
            String statutCible = FusionSuggestions.statutResultat(provenance);
            /*
             * Decision du 21/12 : garde-fou contre la commande en double. Chaque suggestion commandee apporte sa date
             * et son mode de commande ; une suggestion qui contenait deja des lignes commandees (cible d'une fusion
             * precedente) transmet les siennes. Releve avant la fusion, ecrit sur la cible apres.
             */
            String dejaCommandee = "";
            for (TSuggestionOrder s : suggestions) {
                List<?> c = this.em.createNativeQuery("SELECT IFNULL(DATE_FORMAT(dt_COMMANDEE, '%d/%m/%Y'), ''),"
                        + " IFNULL(str_MODE_COMMANDE, ''), IFNULL(str_DEJA_COMMANDEE, '') FROM t_suggestion_order"
                        + " WHERE lg_SUGGESTION_ORDER_ID = ?1").setParameter(1, s.getLgSUGGESTIONORDERID())
                        .getResultList();
                if (c.isEmpty()) {
                    continue;
                }
                Object[] v = (Object[]) c.get(0);
                dejaCommandee = FusionSuggestions.reunirDejaCommandee(dejaCommandee, Objects.toString(v[2], ""));
                if (estCommandee(s)) {
                    dejaCommandee = FusionSuggestions.ajouterDejaCommandee(dejaCommandee, Objects.toString(v[0], ""),
                            Objects.toString(v[1], ""));
                }
            }
            Date maintenant = new Date();
            Collection<TSuggestionOrderDetails> lignesCible = cible.getTSuggestionOrderDetailsCollection();
            for (int i = 1; i < suggestions.size(); i++) {
                TSuggestionOrder source = suggestions.get(i);
                for (TSuggestionOrderDetails ligne : source.getTSuggestionOrderDetailsCollection()) {
                    TFamille famille = ligne.getLgFAMILLEID();
                    boolean existe = false;
                    for (TSuggestionOrderDetails ligneCible : lignesCible) {
                        if (famille.getLgFAMILLEID().equals(ligneCible.getLgFAMILLEID().getLgFAMILLEID())) {
                            ligneCible.setIntNUMBER(ligneCible.getIntNUMBER() + ligne.getIntNUMBER());
                            ligneCible.setIntPRICE(ligneCible.getIntNUMBER() * ligneCible.getIntPAFDETAIL());
                            this.em.merge(ligneCible);
                            existe = true;
                            break;
                        }
                    }
                    if (!existe) {
                        TSuggestionOrderDetails clonee = createMergeDetails(cible, ligne);
                        lignesCible.add(clonee);
                    }
                }
                if (estCommandee(source)) {
                    journaliserFusionCommandee(source, cible);
                }
                /*
                 * Plan du 20/12, point 2 : la source n'est plus supprimee. Ses lignes, recopiees ou cumulees dans la
                 * cible, la quittent (aucune ligne en double) ; elle reste, au statut « fusionnee », pour que la
                 * provenance de la cible se verifie.
                 */
                for (TSuggestionOrderDetails ligne : new ArrayList<>(source.getTSuggestionOrderDetailsCollection())) {
                    this.em.remove(ligne);
                }
                source.getTSuggestionOrderDetailsCollection().clear();
                source.setStrSTATUT(STATUT_FUSIONNEE);
                source.setDtUPDATED(maintenant);
                this.em.merge(source);
            }
            /*
             * Plan du 20/12, point 2 : « cloturee » si aucune suggestion fusionnee n'etait encore modifiable (toutes
             * cloturees ou commandees) ; sinon manuelle, comme avant. Decision du 21/12 : modifiable dans les deux cas.
             */
            cible.setStrSTATUT(statutCible);
            cible.setDtUPDATED(maintenant);
            this.em.merge(cible);
            this.em.flush();
            if (STATUT_CLOTUREE.equals(statutCible)) {
                this.em.createNativeQuery(
                        "UPDATE t_suggestion_order SET dt_CLOTURE = NOW() WHERE lg_SUGGESTION_ORDER_ID = ?1")
                        .setParameter(1, cible.getLgSUGGESTIONORDERID()).executeUpdate();
            }
            this.em.createNativeQuery(
                    "UPDATE t_suggestion_order SET str_DEJA_COMMANDEE = ?1 WHERE lg_SUGGESTION_ORDER_ID = ?2")
                    .setParameter(1, dejaCommandee.isEmpty() ? null : dejaCommandee)
                    .setParameter(2, cible.getLgSUGGESTIONORDERID()).executeUpdate();
            ecrireProvenance(cible, suggestions, provenance, volumes);
            return new JSONObject().put("success", true).put("ref", cible.getStrREF())
                    .put("suggestionId", cible.getLgSUGGESTIONORDERID()).put("statut", statutCible)
                    .put("bulle", FusionSuggestions.bulle(provenance))
                    .put("gardeFou", FusionSuggestions.gardeFou(dejaCommandee));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Fusion des suggestions impossible", e);
            /*
             * Plan du 20/12, point 2 : lignes deplacees, statuts et provenance vont ensemble ; un echec en cours de
             * route annule tout (sinon des lignes deplacees sans provenance, ou une source sans ses lignes).
             */
            if (contexteFusion != null) {
                contexteFusion.setRollbackOnly();
            }
            return new JSONObject().put("success", false).put("msg", "La fusion a échoué");
        }
    }

    /**
     * Eclate UNE suggestion en plusieurs, decoupees par NOMBRE DE LIGNES.
     *
     * <p>
     * Demande de l'officine (retour du 17/09, point 8) : « permettre pour une commande trop grande en terme de ligne
     * d'eclater en un nombre voulu - eclater en 3 fois une commande de 1500 lignes creera 3 suggestions manuelles de
     * 500 lignes ». C'est l'inverse du bouton FUSIONNER, et le besoin est concret : un grossiste qui refuse, ou ne sait
     * pas traiter, un bon de 1 500 lignes d'un seul coup.
     *
     * <p>
     * Ce qui est garanti ici :
     * <ul>
     * <li>AUCUNE ligne perdue ni dupliquee. Les lignes sont deplacees, jamais recopiees en double : la somme des lignes
     * des morceaux egale exactement le nombre de lignes de depart. C'est la seule chose qui compte vraiment - une ligne
     * perdue, c'est un article qui ne sera pas commande, et personne ne s'en apercevra avant la rupture.</li>
     * <li>La suggestion de depart GARDE sa reference et devient le premier morceau. On ne la supprime pas pour en
     * recreer trois : sa reference circule peut-etre deja sur un papier.</li>
     * <li>Tous les morceaux portent le MEME grossiste que l'original - on decoupe un volume, on ne change pas de
     * fournisseur - et passent en suggestion MANUELLE, comme le fait deja la fusion : le contenu a ete decide par une
     * personne, il ne doit plus etre repris par le calcul automatique.</li>
     * <li>Le reste de la division est reparti sur les premiers morceaux : 1 501 lignes en 3 donnent 501, 500 et 500, et
     * non 500, 500, 500 et une ligne oubliee.</li>
     * <li>Les lignes sont decoupees dans l'ordre des designations, pour que chaque morceau soit lisible et que deux
     * eclatements de la meme suggestion donnent le meme resultat.</li>
     * </ul>
     *
     * @param suggestionId
     *            suggestion a eclater
     * @param nombre
     *            nombre de morceaux voulu, au moins deux et au plus le nombre de lignes
     */
    @Override
    public JSONObject eclaterSuggestion(String suggestionId, int nombre) {
        try {
            if (StringUtils.isBlank(suggestionId)) {
                return new JSONObject().put("success", false).put("msg", "Aucune suggestion à éclater");
            }
            if (nombre < 2) {
                return new JSONObject().put("success", false).put("msg",
                        "Indiquez en combien de suggestions éclater (au moins 2)");
            }
            TSuggestionOrder source = this.em.find(TSuggestionOrder.class, suggestionId);
            if (source == null) {
                return new JSONObject().put("success", false).put("msg", "Suggestion introuvable");
            }
            if (estCommandee(source)) {
                return new JSONObject().put("success", false).put("msg",
                        "La suggestion " + source.getStrREF() + " est déjà commandée : éclatement impossible");
            }
            String verrou = refusVerrou(this.em, suggestionId);
            if (verrou != null) {
                return new JSONObject().put("success", false).put("msg", verrou);
            }
            List<TSuggestionOrderDetails> lignes = new ArrayList<>(source.getTSuggestionOrderDetailsCollection());
            // Ordre des designations : chaque morceau est lisible, et deux eclatements de la meme
            // suggestion donnent le meme decoupage.
            lignes.sort((a, b) -> {
                String na = a.getLgFAMILLEID() == null ? ""
                        : StringUtils.defaultString(a.getLgFAMILLEID().getStrNAME());
                String nb = b.getLgFAMILLEID() == null ? ""
                        : StringUtils.defaultString(b.getLgFAMILLEID().getStrNAME());
                return na.compareToIgnoreCase(nb);
            });
            int total = lignes.size();
            if (total < 2) {
                return new JSONObject().put("success", false).put("msg",
                        total == 0 ? "Cette suggestion ne porte aucune ligne : il n'y a rien à éclater"
                                : "Cette suggestion ne porte qu'une ligne : il n'y a rien à éclater");
            }
            if (nombre > total) {
                return new JSONObject().put("success", false).put("msg",
                        "Cette suggestion porte " + total + " ligne(s) : on ne peut pas l'éclater en " + nombre);
            }

            // Tailles des morceaux : le reste de la division va aux premiers, aucune ligne ne reste dehors.
            int base = total / nombre;
            int reste = total % nombre;
            int[] tailles = new int[nombre];
            for (int i = 0; i < nombre; i++) {
                tailles[i] = base + (i < reste ? 1 : 0);
            }

            Date maintenant = new Date();
            JSONArray morceaux = new JSONArray();
            // Morceau 1 : la suggestion de depart, qui garde sa reference et ses premieres lignes.
            source.setStrSTATUT(STATUT_IS_PROGRESS);
            source.setDtUPDATED(maintenant);
            morceaux.put(new JSONObject().put("ref", source.getStrREF())
                    .put("suggestionId", source.getLgSUGGESTIONORDERID()).put("lignes", tailles[0]));

            int position = tailles[0];
            for (int i = 1; i < nombre; i++) {
                TSuggestionOrder cible = createSuggestionOrder(source.getLgGROSSISTEID(), STATUT_IS_PROGRESS);
                for (int j = 0; j < tailles[i]; j++) {
                    TSuggestionOrderDetails ligne = lignes.get(position++);
                    // DEPLACEMENT et non copie : la ligne change de suggestion, elle n'est pas dupliquee.
                    source.getTSuggestionOrderDetailsCollection().remove(ligne);
                    ligne.setLgSUGGESTIONORDERID(cible);
                    ligne.setDtUPDATED(maintenant);
                    this.em.merge(ligne);
                    cible.getTSuggestionOrderDetailsCollection().add(ligne);
                }
                cible.setDtUPDATED(maintenant);
                this.em.merge(cible);
                morceaux.put(new JSONObject().put("ref", cible.getStrREF())
                        .put("suggestionId", cible.getLgSUGGESTIONORDERID()).put("lignes", tailles[i]));
            }
            this.em.merge(source);
            /*
             * Codex 21/12 (contre-verification 2, point 14) : chaque morceau garde le garde-fou de la suggestion
             * eclatee
             */
            this.em.flush();
            List<String> nouveaux = new ArrayList<>();
            for (int i = 1; i < morceaux.length(); i++) {
                nouveaux.add(morceaux.getJSONObject(i).getString("suggestionId"));
            }
            heriterDejaCommandee(this.em, source.getLgSUGGESTIONORDERID(), nouveaux);
            return new JSONObject().put("success", true).put("total", total).put("nombre", nombre)
                    .put("ref", source.getStrREF()).put("morceaux", morceaux);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Eclatement de la suggestion " + suggestionId + " impossible", e);
            return new JSONObject().put("success", false).put("msg", "L'éclatement a échoué");
        }
    }

    private TSuggestionOrderDetails createMergeDetails(TSuggestionOrder suggestionOrder, TSuggestionOrderDetails ite) {
        TSuggestionOrderDetails cloned = ite.clone();
        cloned.setLgSUGGESTIONORDERID(suggestionOrder);
        cloned.setLgSUGGESTIONORDERDETAILSID(UUID.randomUUID().toString());
        cloned.setDtCREATED(suggestionOrder.getDtUPDATED());
        cloned.setDtUPDATED(suggestionOrder.getDtUPDATED());
        cloned.setLgGROSSISTEID(suggestionOrder.getLgGROSSISTEID());
        this.em.persist(cloned);
        return cloned;
    }

    @Override
    public List<ArticleCsvDTO> buildBySuggestion(String suggestionId) {
        List<Tuple> detailses = getSuggestionDetail(suggestionId);
        List<ArticleCsvDTO> articleCsvs = new ArrayList<>();
        detailses.forEach(t -> {
            int quantite = t.get("quantite", Integer.class);
            /* regle partagee avec la liste des articles vendus, « format commande » (plan du 03/12, point 18) */
            String codeCip = FormatCommande.code(t.get("codeEan", String.class), t.get("grossisteCip", String.class),
                    t.get("parentCip", String.class));
            articleCsvs.add(new ArticleCsvDTO(codeCip, quantite));
        });
        return articleCsvs;
    }

    @Override
    public List<String> produitsHorsFichier(String suggestionId) {
        @SuppressWarnings("unchecked")
        List<Object> noms = em
                .createNativeQuery("SELECT CONCAT(f.int_CIP, ' ', f.str_NAME) FROM t_suggestion_order_details sd"
                        + " JOIN t_famille f ON f.lg_FAMILLE_ID = sd.lg_FAMILLE_ID"
                        + " WHERE sd.lg_SUGGESTION_ORDER_ID = ?1 AND f.str_STATUT = 'disable' ORDER BY f.str_NAME")
                .setParameter(1, suggestionId).getResultList();
        return noms.stream().map(String::valueOf).collect(Collectors.toList());
    }

    @Override
    public JSONObject suggererQteReappro(Set<VenteDetailsDTO> datas) {
        try {
            return creerSuggestionArticlesVendus(datas, true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("success", false);
        }

    }

    private List<Tuple> getSuggestionDetail(String suggestionId) {
        try {
            Query q = em.createNativeQuery(
                    /*
                     * plan du 27/12, point 3 : un produit sans fiche chez le grossiste de la suggestion disparaissait
                     * du fichier sans message (jointure stricte) ; il part maintenant avec son EAN 13 ou son CIP
                     */
                    "SELECT f.int_CIP AS parentCip, f.int_EAN13 AS codeEan, (SELECT g.str_CODE_ARTICLE"
                            + " FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                            + " AND g.lg_GROSSISTE_ID = s.lg_GROSSISTE_ID"
                            + " ORDER BY (g.str_STATUT = 'enable') DESC, g.dt_CREATED LIMIT 1) AS grossisteCip,"
                            + " sd.int_NUMBER AS quantite FROM t_suggestion_order_details sd JOIN t_suggestion_order s"
                            + " ON s.lg_SUGGESTION_ORDER_ID = sd.lg_SUGGESTION_ORDER_ID"
                            + " JOIN t_famille f ON f.lg_FAMILLE_ID = sd.lg_FAMILLE_ID"
                            + " WHERE s.lg_SUGGESTION_ORDER_ID = ?1 AND f.str_STATUT <> 'disable' ORDER BY f.str_NAME",
                    Tuple.class).setParameter(1, suggestionId);

            return q.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new ArrayList<>();
        }
    }

    /**
     * 09/12 : la liste du diagnostic suit l'option de l'officine. Avec « <= » en dur, une officine reglee sur « < »
     * voyait aussi tous les produits au seuil exact (6 334 lignes au lieu de 1 854 sur la base essayee), tous « seuil
     * non atteint ».
     */
    /**
     * 09/12 : le stock compare au seuil est celui de la vente, rayon plus reserve si le produit y est gere (retours du
     * 13/10). Avant, le rayon seul passait le filtre et la reserve n'ecartait que le stock strictement au-dessus du
     * seuil : un produit au seuil exact, reserve comprise, etait liste alors que la vente ne le suggere pas (option « <
     * »), ou manquait alors qu'elle le suggere (option « = »). Parametre attendu : ?1 = statut actif.
     */
    private String seuilAtteintJpql() {
        String op = operateurSeuil();
        return " AND ((f.boolRESERVE = TRUE AND s.intNUMBERAVAILABLE + COALESCE((SELECT SUM(r.intNUMBER)"
                + " FROM TTypeStockFamille r WHERE r.lgFAMILLEID = f AND r.lgEMPLACEMENTID = s.lgEMPLACEMENTID"
                + " AND r.lgTYPESTOCKID.lgTYPESTOCKID = '2' AND r.strSTATUT = ?1), 0) " + op + " f.intSEUILMIN)"
                + " OR ((f.boolRESERVE IS NULL OR f.boolRESERVE = FALSE) AND s.intNUMBERAVAILABLE " + op
                + " f.intSEUILMIN))";
    }

    private String operateurSeuil() {
        return rest.service.suggestion.SousSeuilADecider.operateur(getOptionSuggestion().getValue());
    }

    private OptionSuggestion getOptionSuggestion() {
        try {
            TParameters tp = em.find(TParameters.class, Constant.KEY_OPTION_SUGGESTION);
            return OptionSuggestion.getByValue(tp.getStrVALUE().trim());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return OptionSuggestion.LESS_EQUALS;
        }

    }

    private enum OptionSuggestion {
        EQUALS("="), LESS("<"), LESS_EQUALS("<=");

        private final String value;

        public String getValue() {
            return value;
        }

        private OptionSuggestion(String value) {
            this.value = value;
        }

        public static OptionSuggestion getByValue(String value) {
            for (OptionSuggestion option : values()) {
                if (Objects.equals(option.value, value)) {
                    return option;
                }
            }
            return OptionSuggestion.LESS_EQUALS;
        }
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRED)
    public void cleanSuggestion(String suggestionId, TUser tUser) {
        /* plan du 20/12, point 2 (Codex 21/12, point 4.5) : rien n'est retire d'une suggestion en lecture seule */
        if (refusVerrou(this.em, suggestionId) != null) {
            return;
        }
        if (nettoyer(suggestionId, tUser) > 0) {
            marquerModifiee(this.em, suggestionId);
        }
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRED)
    public int nettoyerALOuverture(String suggestionId, TUser tUser) {
        TParameters tp = em.find(TParameters.class, "KEY_NETTOYER_SUGGESTION_OUVERTURE");
        if (tp == null || tp.getStrVALUE() == null || !"1".equals(tp.getStrVALUE().trim())) {
            return -1;
        }
        if (refusVerrou(this.em, suggestionId) != null) {
            return 0;
        }
        int retirees = nettoyer(suggestionId, tUser);
        if (retirees > 0) {
            marquerModifiee(this.em, suggestionId);
        }
        return retirees;
    }

    @Override
    public int compterANettoyer(String suggestionId, TUser tUser) {
        /*
         * Plan du 03/12, points 8 et 17 : la question « Nettoyer la suggestion ? » ne vaut que pour une suggestion
         * automatique ; une suggestion creee par l'utilisateur n'est jamais proposee. Le statut ne suffit pas (toute
         * suggestion ouverte passe en « pending », voir setToPending) : l'origine est gardee dans str_ORIGINE, posee a
         * la creation par le declencheur de V8.1.5.
         */
        List<?> origine = em
                .createNativeQuery("SELECT str_ORIGINE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = ?1")
                .setParameter(1, suggestionId).getResultList();
        if (origine.isEmpty() || !"AUTO".equals(origine.get(0))) {
            return 0;
        }
        return supprimerLigneSuggestion(suggestionId, tUser.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).size();
    }

    private int nettoyer(String suggestionId, TUser tUser) {
        // On récupère l'ID de l'emplacement de l'utilisateur
        String emplacementId = tUser.getLgEMPLACEMENTID().getLgEMPLACEMENTID();

        LOG.log(Level.INFO, "Debut du nettoyage pour la suggestion {0} pour l''emplacement {1}",
                new Object[] { suggestionId, emplacementId });

        List<String> idsToDelete = supprimerLigneSuggestion(suggestionId, emplacementId); // On passe l'ID de
        // l'emplacement

        if (CollectionUtils.isNotEmpty(idsToDelete)) {
            LOG.log(Level.INFO, "{0} lignes a supprimer pour la suggestion {1}",
                    new Object[] { idsToDelete.size(), suggestionId });
            journaliserRetrait(idsToDelete, MOTIF_SUPPRESSION_USER, tUser.getLgUSERID(), null);
            removeInBulk(idsToDelete);
            LOG.log(Level.INFO, "Nettoyage termine pour la suggestion {0}", suggestionId);
            return idsToDelete.size();
        }
        LOG.log(Level.INFO, "Aucune ligne a nettoyer pour la suggestion {0}", suggestionId);
        return 0;
    }

    /*
     * Ajout de l'emplacement
     */
    private List<String> supprimerLigneSuggestion(String suggestionId, String emplacementId) {
        try {
            // Plan du 08/11 (11.2) : le stock compare au seuil est le rayon, plus la reserve quand le produit y est
            // gere, comme a l'entree du produit dans la suggestion (RegleSeuilSuggestion). Avant, seul le rayon
            // comptait : un produit a 26 en rayon, seuil 50, mais 502 en reserve, restait dans la suggestion.
            Query q = em.createNativeQuery("SELECT sd.lg_SUGGESTION_ORDER_DETAILS_ID, stoc.int_NUMBER_AVAILABLE,"
                    + " COALESCE(f.bool_RESERVE, 0), f.int_SEUIL_MIN,"
                    + " (SELECT COALESCE(SUM(t.int_NUMBER), 0) FROM t_type_stock_famille t"
                    + " WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_EMPLACEMENT_ID = ?2"
                    + " AND t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable')"
                    + " FROM t_suggestion_order_details sd JOIN t_famille f ON f.lg_FAMILLE_ID = sd.lg_FAMILLE_ID"
                    + " JOIN t_famille_stock stoc ON f.lg_FAMILLE_ID = stoc.lg_FAMILLE_ID"
                    + " WHERE sd.lg_SUGGESTION_ORDER_ID = ?1 AND stoc.lg_EMPLACEMENT_ID = ?2"
                    + " AND f.int_SEUIL_MIN IS NOT NULL");
            q.setParameter(1, suggestionId);
            q.setParameter(2, emplacementId);
            String option = getOptionSuggestion().getValue();
            List<String> ids = new ArrayList<>();
            for (Object o : q.getResultList()) {
                Object[] l = (Object[]) o;
                int rayon = l[1] == null ? 0 : ((Number) l[1]).intValue();
                boolean gere = l[2] != null
                        && (l[2] instanceof Boolean ? (Boolean) l[2] : ((Number) l[2]).intValue() != 0);
                int seuil = ((Number) l[3]).intValue();
                int reserve = l[4] == null ? 0 : ((Number) l[4]).intValue();
                if (rest.service.suggestion.RegleSeuilSuggestion.aRetirer(rayon, reserve, gere, seuil, option)) {
                    ids.add((String) l[0]);
                }
            }
            return ids;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Erreur dans supprimerLigneSuggestion: {0}", e.getLocalizedMessage());
            return Collections.emptyList();
        }
    }

    /*
     * supprime leslignes de suggestion dont le stock mini de reaprpro n'est plus atteint du fait d'une entrée en stock
     */
    private List<String> supprimerLigneSuggestion(String suggestionId) {

        try {
            Query q = em.createNativeQuery(
                    "SELECT sd.lg_SUGGESTION_ORDER_DETAILS_ID AS id FROM  t_suggestion_order_details sd JOIN t_famille f ON f.lg_FAMILLE_ID=sd.lg_FAMILLE_ID JOIN t_famille_stock stoc ON f.lg_FAMILLE_ID=stoc.lg_FAMILLE_ID WHERE f.int_SEUIL_MIN < stoc.int_NUMBER_AVAILABLE AND sd.lg_SUGGESTION_ORDER_ID=?1;");
            q.setParameter(1, suggestionId);
            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.INFO, null, e.getLocalizedMessage());
            return List.of();
        }

    }

    private void removeInBulk(List<String> ids) {
        if (CollectionUtils.isNotEmpty(ids)) {
            try {

                CriteriaBuilder cb = em.getCriteriaBuilder();
                CriteriaDelete<TSuggestionOrderDetails> q = cb.createCriteriaDelete(TSuggestionOrderDetails.class);
                Root<TSuggestionOrderDetails> root = q.from(TSuggestionOrderDetails.class);
                q.where(root.get(TSuggestionOrderDetails_.lgSUGGESTIONORDERDETAILSID).in(ids));
                em.createQuery(q).executeUpdate();
            } catch (Exception e) {
                LOG.log(Level.SEVERE, null, e);
            }
        }

    }

}
