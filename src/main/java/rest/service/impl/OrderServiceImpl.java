/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.ArticleDTO;
import commonTasks.dto.EntreeStockDetailFiltre;
import commonTasks.dto.GenererFactureDTO;
import commonTasks.dto.Params;
import commonTasks.dto.RuptureDTO;
import commonTasks.dto.RuptureDetailDTO;
import dal.*;
import dal.enumeration.TypeLog;
import dal.enumeration.TypeNotification;
import java.math.BigDecimal;
import java.math.BigInteger;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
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
import rest.service.LogService;
import rest.service.NotificationService;
import rest.service.OrderService;
import rest.service.SessionHelperService;
import rest.service.dto.*;
import static rest.service.dto.CommandeFiltre.ALL;
import static rest.service.dto.CommandeFiltre.PRIX_VENTE_DIFF;
import static rest.service.dto.CommandeFiltre.PRIX_VENTE_PLUS_30;
import util.*;

/**
 * @author DICI
 */
@Stateless
public class OrderServiceImpl implements OrderService {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private LogService logService;
    @EJB
    private NotificationService notificationService;
    @EJB
    private SessionHelperService sessionHelperService;
    @EJB
    private HorlogeVeille horlogeVeille;
    @EJB
    private ControleTvaBlService controleTvaBl;
    @EJB
    private rest.service.FicheArticleService ficheArticleService;

    private static final String QUERY = "SELECT g.`str_TELEPHONE` AS telephone,g.`str_MOBILE` AS mobile,g.str_URL_PHARMAML AS urlPharma,g.str_URL_EXTRANET AS urlExtranet, o.`lg_ORDER_ID` AS orderId, u.`str_FIRST_NAME` AS userName,u.`str_LAST_NAME` AS userLastName, SUM(d.`int_PRICE_DETAIL` * d.`int_NUMBER`) AS montantVente, SUM(d.`int_PRICE`) AS montantAchat, o.`str_REF_ORDER` AS refernceOrder, o.`str_REF_BL_IMPORT` AS numeroBl, o.`lg_GROSSISTE_ID` AS grossisteId,g.str_LIBELLE AS libelleGrossiste, DATE_FORMAT(o.`dt_CREATED`, '%d/%m/%Y') AS dateCreation,\n"
            + " DATE_FORMAT(o.`dt_CREATED`, '%k:%i:%s') AS heureCreation, o.`lg_ORDER_ID`, o.`str_STATUT` AS status,COUNT(d.`lg_ORDERDETAIL_ID`) AS itemCount,SUM(d.`int_NUMBER`)AS productCount  FROM  t_order o JOIN t_grossiste g ON g.`lg_GROSSISTE_ID`=o.`lg_GROSSISTE_ID` JOIN t_user u ON u.`lg_USER_ID`=o.`lg_USER_ID`  JOIN t_order_detail d ON o.`lg_ORDER_ID`=d.`lg_ORDER_ID`\n"
            + " JOIN t_famille p ON p.`lg_FAMILLE_ID`=d.`lg_FAMILLE_ID` WHERE o.`str_STATUT` IN (?1) {searchPlaceHolder} GROUP  BY o.`lg_ORDER_ID` ORDER BY o.`dt_UPDATED`  DESC ";
    private static final String QUERY_COUNT = "SELECT COUNT( distinct o.`lg_ORDER_ID`)  FROM  t_order o JOIN t_grossiste g ON g.`lg_GROSSISTE_ID`=o.`lg_GROSSISTE_ID` JOIN t_user u ON u.`lg_USER_ID`=o.`lg_USER_ID`  JOIN t_order_detail d ON o.`lg_ORDER_ID`=d.`lg_ORDER_ID`\n"
            + " JOIN t_famille p ON p.`lg_FAMILLE_ID`=d.`lg_FAMILLE_ID`  WHERE o.`str_STATUT` IN (?1) {searchPlaceHolder} ";

    public EntityManager getEmg() {
        return em;
    }

    private TFamilleStock getTProductItemStock(String produitId) {
        try {
            TypedQuery<TFamilleStock> q = getEmg().createQuery(
                    "SELECT t FROM TFamilleStock t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1   AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT ='enable' ",
                    TFamilleStock.class).setParameter(1, produitId).setParameter(2, "1");
            q.setMaxResults(1);
            return q.getSingleResult();
        } catch (Exception e) {
            return null;
        }

    }

    /** Stock actif de l'emplacement de chaque produit actif des lignes, en requetes de 500 produits au plus. */
    private Map<String, TFamilleStock> stocksDesProduits(List<TOrderDetail> lignes, String emp) {
        List<String> produits = lignes.stream().map(d -> d.getLgFAMILLEID().getLgFAMILLEID()).distinct()
                .collect(Collectors.toList());
        Map<String, TFamilleStock> stocks = new java.util.HashMap<>();
        for (int i = 0; i < produits.size(); i += 500) {
            List<TFamilleStock> lus = getEmg().createQuery(
                    "SELECT t FROM TFamilleStock t WHERE t.lgFAMILLEID.lgFAMILLEID IN :produits AND t.lgFAMILLEID.strSTATUT='enable'  AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = :emp AND t.strSTATUT ='enable' ",
                    TFamilleStock.class)
                    .setParameter("produits", produits.subList(i, Math.min(i + 500, produits.size())))
                    .setParameter("emp", emp).getResultList();
            for (TFamilleStock t : lus) {
                stocks.putIfAbsent(t.getLgFAMILLEID().getLgFAMILLEID(), t);
            }
        }
        return stocks;
    }

    @Override
    public JSONObject creerBonLivraison(Params params) throws JSONException {
        return creerBonLivraison(params, false);
    }

    @Override
    public JSONObject creerBonLivraison(Params params, boolean fraisPlusTard) throws JSONException {
        JSONObject json = new JSONObject();
        params.setOperateur(this.sessionHelperService.getCurrentUser());
        List<String> erro = new ArrayList<>();
        /*
         * support du 12/12 (point 20) : BL GNA/397028 date du 30/08/2028 ; son mouvement d'achat, date du jour de
         * livraison, faisait afficher « La date ou l'heure n'est pas bonne » sur tous les postes. Une date de livraison
         * apres aujourd'hui (heure reelle du serveur) est refusee, avant toute lecture ou verrou.
         */
        String refusDate = refusDateLivraison(params.getDtStart());
        if (refusDate != null) {
            return json.put("success", false).put("msg", refusDate);
        }

        /* audit 06, EN-04 : la commande est verrouillee le temps de la creation : deux postes ne creent pas deux BL */
        TOrder order = getEmg().find(TOrder.class, params.getRefParent(),
                javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (order == null) {
            return json.put("success", false).put("msg", "Echec: La commande n'existe pas");
        }
        String blExistant = blDeLaCommande(order.getLgORDERID());
        if (blExistant != null) {
            return json.put("success", false).put("msg",
                    "Le bon de livraison de cette commande a déjà été créé (BL " + blExistant + ").");
        }
        TGrossiste grossiste = order.getLgGROSSISTEID();
        // Retours du 10/10 : reference du BL enregistree en majuscules (espaces de bord retires).
        params.setRef(params.getRef() == null ? null : params.getRef().trim().toUpperCase(java.util.Locale.FRENCH));
        /* demande mobile 17 D6 : reference obligatoire (20 caracteres, taille de la colonne), date lisible */
        if (StringUtils.isEmpty(params.getRef())) {
            return json.put("success", false).put("msg", "La référence du BL est obligatoire.");
        }
        if (params.getRef().length() > 20) {
            return json.put("success", false).put("msg", "La référence du BL fait 20 caractères au plus.");
        }
        /* retour du 06/12/2026 : numero a caractere special refuse (« N°01812420 ») ; aussi pour la creation en lot */
        String refusCaracteres = fileupload.RegleNumeroBl.refusCaracteres(params.getRef());
        if (refusCaracteres != null) {
            return json.put("success", false).put("code", fileupload.RegleNumeroBl.CODE_CARACTERES).put("msg",
                    refusCaracteres);
        }
        LocalDate dateBl;
        try {
            dateBl = LocalDate.parse(StringUtils.trimToEmpty(params.getDtStart()));
        } catch (java.time.format.DateTimeParseException e) {
            return json.put("success", false).put("msg", "Date du BL illisible (attendu AAAA-MM-JJ).");
        }
        /*
         * demande du 24/12 : case « Ajout frais d'expédition » du grossiste cochee, les frais sont obligatoires (0
         * admis) : saisis, sinon ceux lus a l'import. Case non cochee : rien ne change.
         */
        boolean fraisDemandes = fileupload.FraisExpedition.du(getEmg(), grossiste.getLgGROSSISTEID()).isActif();
        Long frais = fileupload.FraisExpedition.deLaCommande(getEmg(), order.getLgORDERID());
        if (fraisDemandes && params.getFraisExpedition() != null) {
            frais = params.getFraisExpedition().longValue();
        }
        /* meme regle pour les frais repris de la commande ; HT absent de la demande (D6) : pas de comparaison */
        if (fraisDemandes && frais != null && (params.getFraisExpedition() != null || params.getValue() != null)) {
            String refusFrais = fileupload.FraisExpedition.refusSaisie(frais,
                    Objects.requireNonNullElse(params.getValue(), 0));
            if (refusFrais != null) {
                return json.put("success", false).put("code", fileupload.FraisExpedition.CODE_INVALIDES).put("msg",
                        refusFrais);
            }
        }
        if (fraisDemandes && frais == null && !fraisPlusTard) {
            return json.put("success", false).put("code", fileupload.FraisExpedition.CODE_OBLIGATOIRES).put("msg",
                    fileupload.FraisExpedition.MSG_OBLIGATOIRES);
        }
        /*
         * demande du 01/12 : l'unicite du numero de BL se controle ici (« Créer BL » et creation en lot), plus a
         * l'import. Le grossiste est verrouille le temps de la creation : de deux commandes au meme numero creees en
         * meme temps, la seconde voit le BL de la premiere et est refusee. Meme numero (fileupload.RegleNumeroBl) :
         * seuls la casse et les espaces de bord sont ignores ; R7-123 et R7123, 00123 et 123 sont deux numeros.
         */
        getEmg().createNativeQuery("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE lg_GROSSISTE_ID = ?1 FOR UPDATE")
                .setParameter(1, grossiste.getLgGROSSISTEID()).getResultList();
        String[] dejaPris = null;
        String[] semblable = null;
        for (String[] b : blsSemblables(params.getRef(), grossiste.getLgGROSSISTEID())) {
            if (fileupload.RegleNumeroBl.memeNumero(params.getRef(), b[0])) {
                dejaPris = dejaPris == null ? b : dejaPris;
            } else if (semblable == null) {
                semblable = b;
            }
        }
        if (dejaPris != null) {
            return json.put("success", false).put("code", "NUMERO_BL_PRIS").put("msg",
                    fileupload.RegleNumeroBl.refusCreation(params.getRef(), dejaPris[0], dejaPris[1]));
        }
        /*
         * demande du 01/12 : un BL au numero semblable (R7-123 pour R7123, BKE/765220 pour BKE-765220) n'est pas le
         * meme numero ; l'ecran l'affiche et demande « Créer quand même ? » dans le bouton, puis renvoie la demande
         * confirmee. Sans confirmation, rien n'est cree.
         */
        if (semblable != null && !params.isConfirmerSemblable()) {
            return json.put("success", false).put("code", "NUMERO_BL_SEMBLABLE").put("semblable", semblable[0]).put(
                    "msg", fileupload.RegleNumeroBl.questionSemblable(params.getRef(), semblable[0], semblable[1]));
        }
        /*
         * demande du 26/12 : TVA saisie comparee a celle des produits ; hors tolerance, elle se corrige ou se garde
         * avec une raison. Un appel qui n'annonce pas ce controle (mobile, creation en lot) passe comme avant.
         */
        ControleTvaBlService.Verification tva = controleTvaBl.verifierCommande(params.isControleTva(),
                order.getLgORDERID(), params.getRefTwo(), params.getValue(), frais,
                Objects.requireNonNullElse(params.getValueTwo(), 0), params.getMotifTva(), params.getOperateur());
        if (tva != null && tva.refusee()) {
            return tva.refus(json.put("success", false).put("msg", tva.message()));
        }
        TEmplacement emplacement = params.getOperateur().getLgEMPLACEMENTID();
        String emp = emplacement.getLgEMPLACEMENTID();
        List<TOrderDetail> listTOrderDetail = new ArrayList<>(order.getTOrderDetailCollection());
        /* D6 : montant HT ou TVA absent -> 0 (avant : erreur) */
        TBonLivraison oBonLivraison = createBL(order, params.getOperateur(), params.getRef(),
                DateCommonUtils.convertLocalDateToDate(dateBl), Objects.requireNonNullElse(params.getValue(), 0),
                Objects.requireNonNullElse(params.getValueTwo(), 0), frais);

        int montant = 0;
        int count = 0;
        int count2 = 0;
        /* retours du 08/10 (11) : bon de livraison valorise PharmaML choisi -> quantites recues pre-remplies */
        String blvId = StringUtils.trimToNull(params.getRefTwo());
        Map<String, Integer> livrees = BlvPharmaMl.quantitesLivrees(getEmg(), blvId);
        /*
         * Journal de Pontmain (13/11, creerbl bloque 32 s) : lire le stock ligne par ligne faisait reverifier par
         * Hibernate, a chaque lecture, tout ce que la boucle avait deja cree, d'ou un temps qui croit comme le carre du
         * nombre de lignes. Les stocks de la commande sont lus une fois, avant la boucle, avec la meme regle (produit
         * actif, stock actif de l'emplacement) ; la boucle ne cree ni ne modifie aucun stock, et les entites lues sont
         * celles que la lecture ligne par ligne rendait.
         */
        Map<String, TFamilleStock> stocks = stocksDesProduits(listTOrderDetail, emp);
        /* demande du 28/12 : taux du fichier importe mis sur la fiche des produits du bon, s'il en differe */
        Map<String, Integer> tauxFichier = fileupload.TauxTvaBl.aCorriger(getEmg(), order.getLgORDERID());
        Set<String> duBon = new HashSet<>();
        listTOrderDetail.forEach(d -> duBon.add(d.getLgFAMILLEID().getLgFAMILLEID()));
        duBon.retainAll(stocks.keySet());
        tauxFichier.keySet().retainAll(duBon);
        JSONArray fichesTva = ficheArticleService.appliquerTvaDuBl(tauxFichier,
                tauxFichier.isEmpty() ? tauxFichier.keySet()
                        : fileupload.TauxTvaBl.deLaCommande(getEmg(), order.getLgORDERID()).keySet(),
                params.getRef(), params.getOperateur());
        for (TOrderDetail d : listTOrderDetail) {
            TFamille famille = d.getLgFAMILLEID();
            TFamilleStock stock = stocks.get(famille.getLgFAMILLEID());
            if (stock != null) {
                createBLDetail(oBonLivraison, grossiste, famille, d, famille.getLgZONEGEOID(),
                        stock.getIntNUMBERAVAILABLE(), livrees.get(famille.getLgFAMILLEID()));
                d.setStrSTATUT(Constant.STATUT_ENTREE_STOCK);
                d.setDtUPDATED(new Date());
                d.setIntORERSTATUS((short) 4);
                getEmg().merge(d);
                count++;
                montant += d.getIntPRICE();
            } else {
                count2++;
                erro.add(famille.getIntCIP());
            }

        }
        order.setStrSTATUT(Constant.STATUT_IS_CLOSED);
        order.setIntPRICE(montant);
        order.setDtUPDATED(new Date());
        getEmg().merge(order);
        if (blvId != null) {
            BlvPharmaMl.marquerUtilise(getEmg(), blvId, order.getLgORDERID(), oBonLivraison.getLgBONLIVRAISONID());
        }
        /* retours du 09/10 (5) : N° de sequence client, facultatif ; ignore s'il est mal forme (jamais bloquant) */
        String sequence = StringUtils.trimToNull(params.getSequence());
        String remarque = "";
        if (sequence != null) {
            if (sequence.matches("[A-Za-z0-9 ./-]{1,20}")) {
                getEmg().flush();
                getEmg().createNativeQuery(
                        "UPDATE t_bon_livraison SET str_SEQ_CLIENT = ?1 WHERE lg_BON_LIVRAISON_ID = ?2")
                        .setParameter(1, sequence).setParameter(2, oBonLivraison.getLgBONLIVRAISONID()).executeUpdate();
            } else {
                remarque = " (N° de séquence ignoré : 20 caractères au plus, chiffres et lettres)";
            }
        }
        controleTvaBl.enregistrer(oBonLivraison.getLgBONLIVRAISONID(), tva, params.getOperateur());
        /* plan avoir du 08/11 (6) : la pre-saisie de ce BL (meme grossiste, meme numero) passe a « Traite » */
        rest.service.presaisie.PresaisieBlService.marquerTraite(getEmg(), grossiste.getLgGROSSISTEID(), params.getRef(),
                oBonLivraison.getLgBONLIVRAISONID(), params.getOperateur().getLgUSERID());
        return json.put("success", true).put("count", count).put("nb", count2).put("data", new JSONArray(erro))
                .put("fichesTva", fichesTva).put("msg", "Opération effectuée avec success" + remarque);
    }

    private TBonLivraisonDetail createBLDetail(TBonLivraison oTBonLivraison, TGrossiste oTGrossiste, TFamille oTFamille,
            TOrderDetail d, TZoneGeographique oTZoneGeographique, int initStock, Integer qteLivreeBlv) {
        TUser user = oTBonLivraison.getLgUSERID();

        TOrder order = oTBonLivraison.getLgORDERID();
        TGrossiste grossiste = order.getLgGROSSISTEID();
        TBonLivraisonDetail oTBonLivraisonDetail = new TBonLivraisonDetail();
        oTBonLivraisonDetail.setLgBONLIVRAISONDETAIL(UUID.randomUUID().toString());
        oTBonLivraisonDetail.setLgBONLIVRAISONID(oTBonLivraison);
        oTBonLivraisonDetail.setLgGROSSISTEID(oTGrossiste);
        oTBonLivraisonDetail.setLgFAMILLEID(oTFamille);
        oTBonLivraisonDetail.setLgZONEGEOID(oTZoneGeographique);
        oTBonLivraisonDetail.setIntQTECMDE(d.getIntNUMBER());
        int qteCmd = Objects.requireNonNullElse(d.getIntNUMBER(), 0);
        int qteRecu = qteLivreeBlv != null ? qteLivreeBlv : Objects.requireNonNullElse(d.getIntQTEREPGROSSISTE(), 0);
        oTBonLivraisonDetail.setIntQTERECUE(qteRecu);

        oTBonLivraisonDetail.setIntPRIXREFERENCE(d.getIntPRICEDETAIL());
        oTBonLivraisonDetail.setIntPRIXVENTE(d.getIntPRICEDETAIL());
        oTBonLivraisonDetail.setIntPAF(d.getIntPAFDETAIL());
        oTBonLivraisonDetail.setIntPAREEL(d.getIntPAFDETAIL());
        oTBonLivraisonDetail.setPrixUni(d.getPrixUnitaire());
        oTBonLivraisonDetail.setPrixTarif(d.getPrixAchat());
        oTBonLivraisonDetail.setStrETATARTICLE("");
        oTBonLivraisonDetail.setStrLIVRAISONADP("");
        oTBonLivraisonDetail.setStrMANQUEFORCES("");
        oTBonLivraisonDetail.setIntINITSTOCK(initStock);
        oTBonLivraisonDetail.setIntQTEMANQUANT(qteRecu < qteCmd ? qteCmd - qteRecu : 0);
        oTBonLivraisonDetail.setDtCREATED(new Date());
        oTBonLivraisonDetail.setDtUPDATED(oTBonLivraisonDetail.getDtCREATED());
        oTBonLivraisonDetail.setStrSTATUT(Constant.STATUT_ENABLE);
        oTBonLivraisonDetail.setLots(d.getLots());
        TTypeetiquette tTypeetiquette = oTFamille.getLgTYPEETIQUETTEID() == null
                ? em.find(TTypeetiquette.class, Constant.DEFAUL_TYPEETIQUETTE) : oTFamille.getLgTYPEETIQUETTEID();
        List<OrderDetailLot> lots = oTBonLivraisonDetail.getLots();
        if (!CollectionUtils.isEmpty(lots)) {
            lots.forEach(lotDTO -> {
                LocalDate dtpremption = DateUtil.fromString(lotDTO.getDatePeremption());
                Date dtp = DateUtil.from(dtpremption);

                TEtiquette etiquette = createEtiquette(oTBonLivraisonDetail, user, tTypeetiquette, dtp, oTFamille,
                        String.valueOf(lotDTO.getQuantity() + lotDTO.getQuantityGratuit()));
                createTLot(lotDTO, user, oTFamille, oTBonLivraison.getStrREFLIVRAISON(), grossiste,
                        order.getStrREFORDER(), dtp, dtpremption, etiquette);

            });
        }

        getEmg().persist(oTBonLivraisonDetail);
        /*
         * Plan du 19/11, point 2 : les unites gratuites lues a l'import (lots de la commande) arrivent dans la colonne
         * UG de la gestion des entrees, comme si elles avaient ete saisies dans le lot (addFreeQty) : UG = gratuites,
         * recu = payees + gratuites. Un declencheur remet int_QTE_UG a 0 a l'insertion : la valeur est ecrite apres.
         */
        int gratuites = UgReception.gratuitesDesLots(lots);
        if (gratuites > 0) {
            getEmg().flush();
            oTBonLivraisonDetail.setIntQTEUG(gratuites);
            oTBonLivraisonDetail.setIntQTERECUE(qteRecu + gratuites);
        }
        return oTBonLivraisonDetail;

    }

    private void createTLot(OrderDetailLot orderDetailLot, TUser u, TFamille oFamille, String strRELIVRAISON,
            TGrossiste grossiste, String strREFORDER, Date peremption, LocalDate dtpremption, TEtiquette etiquette) {

        TLot lot = new TLot(UUID.randomUUID().toString());
        lot.setDtCREATED(new Date());
        lot.setLgUSERID(u);
        lot.setLgFAMILLEID(oFamille);
        /* plan du 19/11, point 2 : un lot compte payees + gratuites (meme regle que la saisie d'un lot, addFreeQty) */
        lot.setIntNUMBER(UgReception.quantiteLot(orderDetailLot));
        lot.setDtSORTIEUSINE(lot.getDtCREATED());
        lot.setStrREFLIVRAISON(strRELIVRAISON);
        lot.setLgGROSSISTEID(grossiste);
        lot.setDtUPDATED(lot.getDtCREATED());
        lot.setStrREFORDER(strREFORDER);
        lot.setIntNUMBERGRATUIT(orderDetailLot.getQuantityGratuit());
        lot.setStrSTATUT(Constant.STATUT_ENABLE);
        lot.setIntQTYVENDUE(0);
        lot.setIntNUMLOT(orderDetailLot.getNumeroLot());
        lot.setDtPEREMPTION(peremption);

        LocalDate tonow = LocalDate.now();

        if ((Objects.nonNull(dtpremption)) && (dtpremption.isBefore(tonow) || dtpremption.isEqual(tonow))) {
            lot.setStrSTATUT(Constant.STATUT_PERIME);
        } else {

            if (tonow.plusMonths(getNombreMois()).isBefore(tonow)) {
                lot.setStrSTATUT(Constant.STATUT_ENCOURS_PEREMPTION);
            }

        }

        getEmg().persist(lot);
        addWarehouse(u, oFamille, lot, grossiste, etiquette);

    }

    private int getNombreMois() {
        try {
            return Integer.parseInt(getEmg().find(TParameters.class, Constant.KEY_MONTH_PERIME).getStrVALUE().trim());
        } catch (Exception e) {
            return 1000;
        }
    }

    private TEtiquette createEtiquette(TBonLivraisonDetail bn, TUser u, TTypeetiquette oTypeetiquette,
            Date dtPeremption, TFamille oFamille, String intNUMBER) {
        TEtiquette etiquette = null;
        String result;
        try {
            String typeEtiquetteName = oTypeetiquette.getStrNAME();
            if (typeEtiquetteName.equalsIgnoreCase("CIP")) {
                result = oFamille.getIntCIP();
            } else if (typeEtiquetteName.equalsIgnoreCase("CIP_PRIX")) {
                result = DateConverter.getShortId(4) + "-" + oFamille.getIntCIP() + "-" + bn.getIntPRIXVENTE();
            } else if (typeEtiquetteName.equalsIgnoreCase("CIP_DESIGNATION")) {
                result = DateConverter.getShortId(4) + "-" + oFamille.getIntCIP() + "-" + oFamille.getStrNAME();
            } else if (typeEtiquetteName.equalsIgnoreCase("CIP_PRIX_DESIGNATION")) {
                result = DateConverter.getShortId(4) + "-" + oFamille.getIntCIP() + "-" + bn.getIntPRIXVENTE() + "-"
                        + oFamille.getStrNAME();
            } else if (typeEtiquetteName.equalsIgnoreCase("POSITION")) {
                result = DateConverter.getShortId(4) + "-" + oFamille.getLgZONEGEOID().getStrLIBELLEE();
            } else {
                result = DateConverter.getShortId(4) + "-" + oFamille.getIntCIP() + "-" + bn.getIntPRIXVENTE() + "-"
                        + oFamille.getStrNAME();
            }
            etiquette = createEtiquette(u, dtPeremption, oTypeetiquette, result, typeEtiquetteName, oFamille,
                    intNUMBER);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }
        return etiquette;
    }

    private TEtiquette createEtiquette(TUser u, Date dtPeremption, TTypeetiquette typeetiquette, String strCODE,
            String strNAME, TFamille oTFamille, String intNUMBER) {
        TEtiquette tEtiquette = null;
        try {
            tEtiquette = new TEtiquette();
            tEtiquette.setLgETIQUETTEID(UUID.randomUUID().toString());
            tEtiquette.setStrCODE(strCODE);
            tEtiquette.setStrNAME(strNAME);
            tEtiquette.setDtPEROMPTION(dtPeremption);
            tEtiquette.setLgFAMILLEID(oTFamille);
            tEtiquette.setStrSTATUT(Constant.STATUT_ENABLE);
            tEtiquette.setDtCREATED(new Date());
            tEtiquette.setIntNUMBER(intNUMBER);
            tEtiquette.setLgTYPEETIQUETTEID(typeetiquette);
            tEtiquette.setLgEMPLACEMENTID(u.getLgEMPLACEMENTID());
            this.getEmg().persist(tEtiquette);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return tEtiquette;
    }

    /** Numero du BL non annule deja cree pour cette commande, ou null (audit 06, EN-04). */
    private String blDeLaCommande(String orderId) {
        List<String> refs = getEmg()
                .createQuery("SELECT t.strREFLIVRAISON FROM TBonLivraison t WHERE t.lgORDERID.lgORDERID = ?1"
                        + " AND t.strSTATUT <> ?2", String.class)
                .setParameter(1, orderId).setParameter(2, Constant.STATUT_DELETE).setMaxResults(1).getResultList();
        return refs.isEmpty() ? null : refs.get(0);
    }

    /**
     * BL non annules du grossiste dont le numero est le meme ou semblable (meme cle que
     * {@link fileupload.NumeroBlImport#cle}) : {numero du BL, reference de sa commande}. Les BL annules (statut delete,
     * y compris leur contre-passation) ne comptent pas : un numero annule - souvent une erreur de saisie - doit pouvoir
     * etre ressaisi. La base retient les candidats (sans separateur, zeros de tete retires), la cle est verifiee ici.
     */
    @SuppressWarnings("unchecked")
    private List<String[]> blsSemblables(String ref, String idGrossiste) {
        List<String[]> out = new ArrayList<>();
        String cle = fileupload.NumeroBlImport.cle(ref);
        if (cle == null) {
            return out;
        }
        List<Object[]> l = getEmg()
                .createNativeQuery("SELECT b.str_REF_LIVRAISON, o.str_REF_ORDER FROM t_bon_livraison b"
                        + " JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID WHERE o.lg_GROSSISTE_ID = ?1 AND b.str_STATUT <> ?2"
                        + " AND TRIM(LEADING '0' FROM REGEXP_REPLACE(UPPER(b.str_REF_LIVRAISON), '[^A-Z0-9]', '')) = ?3")
                .setParameter(1, idGrossiste).setParameter(2, Constant.STATUT_DELETE)
                .setParameter(3, cle.replaceFirst("^0+", "")).getResultList();
        for (Object[] o : l) {
            String numero = (String) o[0];
            if (cle.equals(fileupload.NumeroBlImport.cle(numero))) {
                out.add(new String[] { numero, (String) o[1] });
            }
        }
        return out;
    }

    /** Date de livraison illisible : laissee au controle existant (message d'origine) ; future : refusee. */
    private String refusDateLivraison(String saisie) {
        LocalDate jour = util.horloge.DatesFutures.jour(saisie);
        return jour == null ? null
                : util.horloge.DatesFutures.refusJour(jour, horlogeVeille.maintenantReel().toLocalDate(), "livraison");
    }

    private TBonLivraison createBL(TOrder order, TUser user, String strREFLIVRAISON, Date dtDATELIVRAISON, int intMHT,
            int intTVA, Long frais) {
        TBonLivraison bonLivraison = new TBonLivraison(UUID.randomUUID().toString());
        bonLivraison.setStrREFLIVRAISON(strREFLIVRAISON);
        bonLivraison.setDtDATELIVRAISON(dtDATELIVRAISON);
        bonLivraison.setIntMHT(intMHT);
        bonLivraison.setLgUSERID(user);
        bonLivraison.setIntTVA(intTVA);
        bonLivraison.setLgORDERID(order);
        bonLivraison.setIntHTTC(bonLivraison.getIntMHT() + bonLivraison.getIntTVA());
        bonLivraison.setStrSTATUT(Constant.STATUT_ENABLE);
        bonLivraison.setDtCREATED(new Date());
        bonLivraison.setDtUPDATED(dtDATELIVRAISON);
        bonLivraison.setDirectImport(order.getDirectImport());
        getEmg().persist(bonLivraison);
        /*
         * plan du 17/12, point 7 : frais d'expedition lus a l'import de la commande (ligne de frais du grossiste) ou
         * saisis (demande du 24/12), gardes sur le bon ; ils sont compris dans son montant HT (celui de la facture)
         */
        getEmg().flush();
        if (frais != null) {
            fileupload.FraisExpedition.enregistrerSurBon(getEmg(), bonLivraison.getLgBONLIVRAISONID(),
                    order.getLgORDERID(), frais);
        }
        return bonLivraison;

    }

    @Override
    public JSONObject fraisExpeditionCommande(String orderId) throws JSONException {
        TOrder order = orderId == null ? null : getEmg().find(TOrder.class, orderId);
        if (order == null) {
            return new JSONObject().put("success", false).put("msg", "Commande introuvable.");
        }
        Long frais = fileupload.FraisExpedition.deLaCommande(getEmg(), orderId);
        return new JSONObject().put("success", true)
                .put("actif",
                        fileupload.FraisExpedition.du(getEmg(), order.getLgGROSSISTEID().getLgGROSSISTEID()).isActif())
                .put("frais", frais == null ? JSONObject.NULL : frais);
    }

    @Override
    public JSONObject fraisExpeditionBon(String bonId) throws JSONException {
        TBonLivraison bon = bonId == null ? null : getEmg().find(TBonLivraison.class, bonId);
        if (bon == null) {
            return new JSONObject().put("success", false).put("msg", "Bon de livraison introuvable.");
        }
        return etatFrais(bon);
    }

    private JSONObject etatFrais(TBonLivraison bon) {
        TOrder order = bon.getLgORDERID();
        boolean actif = fileupload.FraisExpedition.du(getEmg(), order.getLgGROSSISTEID().getLgGROSSISTEID()).isActif();
        Long commande = fileupload.FraisExpedition.deLaCommande(getEmg(), order.getLgORDERID());
        long frais = fileupload.FraisExpedition.duBon(getEmg(), bon.getLgBONLIVRAISONID());
        return new JSONObject().put("success", true).put("actif", actif)
                .put("ouvert", Constant.STATUT_ENABLE.equals(bon.getStrSTATUT()))
                .put("frais", commande == null && frais == 0 ? JSONObject.NULL : frais)
                .put("ht", Objects.requireNonNullElse(bon.getIntMHT(), 0))
                .put("ttc", Objects.requireNonNullElse(bon.getIntHTTC(), 0));
    }

    /**
     * Demande du 24/12 : frais d'expedition saisis a l'entree en stock d'un bon deja cree (sans frais, ou a corriger).
     * Le HT suit la regle {@link fileupload.FraisExpedition#htApres} ; le changement est trace comme une modification
     * du BL.
     */
    @Override
    public JSONObject enregistrerFraisExpedition(String bonId, Integer frais, TUser user) throws JSONException {
        JSONObject json = new JSONObject().put("success", false);
        TBonLivraison bon = bonId == null ? null
                : getEmg().find(TBonLivraison.class, bonId, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (bon == null) {
            return json.put("msg", "Bon de livraison introuvable.");
        }
        getEmg().refresh(bon);
        JSONObject etat = etatFrais(bon);
        if (!etat.getBoolean("ouvert")) {
            return json.put("msg", "Ce bon est déjà entré en stock : ses frais ne changent plus.");
        }
        if (!etat.getBoolean("actif")) {
            return json.put("msg", "Les frais d'expédition ne sont pas activés sur la fiche de ce grossiste.");
        }
        if (frais == null) {
            return json.put("code", fileupload.FraisExpedition.CODE_OBLIGATOIRES).put("msg",
                    fileupload.FraisExpedition.MSG_OBLIGATOIRES);
        }
        Long avant = etat.isNull("frais") ? null : etat.getLong("frais");
        ResumeBon resume = resumerLignesDesBons(List.of(bonId)).getOrDefault(bonId, ResumeBon.VIDE);
        int htAvant = Objects.requireNonNullElse(bon.getIntMHT(), 0);
        long ht = fileupload.FraisExpedition.htApres(htAvant, resume.prixAchat, avant, frais);
        int ttcAvant = Objects.requireNonNullElse(bon.getIntHTTC(), 0);
        long ttc = ttcAvant + ht - htAvant;
        String refus = Math.max(ht, ttc) > Integer.MAX_VALUE ? "Frais d'expédition invalides : montant trop grand."
                : fileupload.FraisExpedition.refusSaisie(frais, ht);
        if (refus != null) {
            return json.put("code", fileupload.FraisExpedition.CODE_INVALIDES).put("msg", refus);
        }
        if (avant == null || avant.longValue() != frais) {
            bon.setIntMHT((int) ht);
            bon.setIntHTTC((int) ttc);
            /*
             * bon encore ouvert mais deja regle (aucun ecran ne le propose, le service l'accepte) : le montant regle
             * est garde, le reste a payer suit le nouveau TTC, comme a la modification du BL ; jamais regle : inchange
             */
            Integer resteAvant = bon.getIntMONTANTRESTANT();
            Object[] reglement = rest.service.impl.achats.ModificationBl.reglement((int) ttc, bon.getIntMONTANTREGLE(),
                    bon.getSTATUS(), resteAvant);
            bon.setIntMONTANTRESTANT((Integer) reglement[0]);
            bon.setSTATUS((String) reglement[1]);
            getEmg().flush();
            fileupload.FraisExpedition.enregistrerSurBon(getEmg(), bonId, bon.getLgORDERID().getLgORDERID(), frais);
            List<rest.service.impl.achats.ModificationBl.Champ> champs = new ArrayList<>();
            rest.service.impl.achats.ModificationBl.ajouter(champs, rest.service.impl.achats.ModificationBl.FRAIS,
                    rest.service.impl.achats.ModificationBl.montant(avant == null ? null : avant.intValue()),
                    rest.service.impl.achats.ModificationBl.montant(frais));
            rest.service.impl.achats.ModificationBl.ajouter(champs, rest.service.impl.achats.ModificationBl.HT,
                    rest.service.impl.achats.ModificationBl.montant(htAvant),
                    rest.service.impl.achats.ModificationBl.montant(bon.getIntMHT()));
            rest.service.impl.achats.ModificationBl.ajouter(champs, rest.service.impl.achats.ModificationBl.RESTANT,
                    rest.service.impl.achats.ModificationBl.montant(resteAvant),
                    rest.service.impl.achats.ModificationBl.montant(bon.getIntMONTANTRESTANT()));
            EtatControlBonServiceImpl.tracer(getEmg(), user, bon, TypeLog.MODIFICATION_BL, "Frais d'expédition du BL",
                    champs);
        }
        return json.put("success", true).put("frais", frais).put("ht", bon.getIntMHT()).put("ttc", bon.getIntHTTC());
    }

    @Override
    public TOrder findByRef(String reference, String idCommande) {
        if (!StringUtils.isEmpty(idCommande)) {
            return getEmg().find(TOrder.class, idCommande);
        }
        TypedQuery<TOrder> q = getEmg().createQuery("SELECT o FROM TOrder o WHERE o.strREFORDER=?1", TOrder.class);
        q.setParameter(1, reference);
        return q.getSingleResult();
    }

    @Override
    public List<TOrderDetail> findByOrderId(String idCommande) {
        TypedQuery<TOrderDetail> q = getEmg()
                .createQuery("SELECT o FROM TOrderDetail o WHERE o.lgORDERID.lgORDERID= ?1", TOrderDetail.class);
        q.setParameter(1, idCommande);
        return q.getResultList();
    }

    @Override
    public TOrderDetail findByCipAndOrderId(String codeCip, String idCommande) {
        try {
            TypedQuery<TOrderDetail> q = getEmg().createQuery(
                    "SELECT o FROM TOrderDetail o WHERE o.lgFAMILLEID.intCIP=?1 AND  o.lgORDERID.lgORDERID= ?2",
                    TOrderDetail.class);
            q.setParameter(1, codeCip);
            q.setParameter(2, idCommande);
            q.setMaxResults(1);
            return q.getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public Rupture creerRupture(TOrder order) {
        Rupture rupture = new Rupture();
        TGrossiste grossiste = order.getLgGROSSISTEID();
        rupture.setGrossiste(grossiste);
        rupture.setReference(order.getStrREFORDER());
        getEmg().persist(rupture);
        return rupture;

    }

    @Override
    public RuptureDetail creerRuptureItem(Rupture rupture, TFamille famille, int qty) {
        RuptureDetail ruptureDetail = new RuptureDetail();
        ruptureDetail.setProduit(famille);
        ruptureDetail.setRupture(rupture);
        ruptureDetail.setQty(qty);
        ruptureDetail.setPrixAchat(famille.getIntPAF());
        ruptureDetail.setPrixVente(famille.getIntPRICE());
        getEmg().persist(ruptureDetail);
        return ruptureDetail;
    }

    @Override
    public JSONObject removeRupture(String id) {
        Rupture r = getEmg().find(Rupture.class, id);
        removeRutureItems(r);
        getEmg().remove(r);
        return new JSONObject().put("success", true);
    }

    public void removeRutureItems(Rupture r) {
        try {
            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaDelete<RuptureDetail> cq = cb.createCriteriaDelete(RuptureDetail.class);
            Root<RuptureDetail> root = cq.from(RuptureDetail.class);
            cq.where(cb.equal(root.get(RuptureDetail_.rupture), r));
            getEmg().createQuery(cq).executeUpdate();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }
    }

    @Override
    public List<RuptureDTO> listeRuptures(LocalDate dtStart, LocalDate dtEnd, String query, String grossisteId,
            int start, int limit, boolean all) {

        if (StringUtils.isEmpty(query)) {
            return listeRuptures(dtStart, dtEnd, grossisteId, start, limit, all);
        }
        return listeRupturesByRuptureDetails(dtStart, dtEnd, query, grossisteId, start, limit, all);

    }

    private List<Predicate> predicats(CriteriaBuilder cb, Root<Rupture> root, LocalDate dtStart, LocalDate dtEnd,
            String grossisteId) {
        List<Predicate> predicates = new ArrayList<>();
        Predicate btw = cb.between(root.get(Rupture_.dtCreated), dtStart, dtEnd);
        predicates.add(btw);
        if (!StringUtils.isEmpty(grossisteId)) {
            predicates.add(cb.equal(root.get(Rupture_.grossiste).get(TGrossiste_.lgGROSSISTEID), grossisteId));
        }
        return predicates;
    }

    private List<Predicate> predicats(CriteriaBuilder cb, Root<RuptureDetail> root, LocalDate dtStart, LocalDate dtEnd,
            String grossisteId, String query) {
        List<Predicate> predicates = new ArrayList<>();
        Predicate btw = cb.between(root.get(RuptureDetail_.rupture).get(Rupture_.dtCreated), dtStart, dtEnd);
        predicates.add(btw);
        if (!StringUtils.isEmpty(grossisteId)) {
            predicates.add(
                    cb.equal(root.get(RuptureDetail_.rupture).get(Rupture_.grossiste).get(TGrossiste_.lgGROSSISTEID),
                            grossisteId));
        }
        if (!StringUtils.isEmpty(query)) {
            predicates.add(cb.or(cb.like(root.get(RuptureDetail_.produit).get(TFamille_.intCIP), query + "%"),
                    cb.like(root.get(RuptureDetail_.produit).get(TFamille_.strNAME), query + "%")));
        }
        return predicates;
    }

    long listeRupturesByRuptureDetails(LocalDate dtStart, LocalDate dtEnd, String grossisteId, String query) {
        try {
            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<RuptureDetail> root = cq.from(RuptureDetail.class);
            cq.select(cb.countDistinct(root.get(RuptureDetail_.rupture)));
            List<Predicate> predicates = predicats(cb, root, dtStart, dtEnd, grossisteId, query);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEmg().createQuery(cq);
            return (long) q.getSingleResult();
        } catch (Exception e) {
            return 0l;
        }
    }

    List<RuptureDTO> listeRupturesByRuptureDetails(LocalDate dtStart, LocalDate dtEnd, String grossisteId, String query,
            int start, int limit, boolean all) {
        try {
            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<Rupture> cq = cb.createQuery(Rupture.class);
            Root<RuptureDetail> root = cq.from(RuptureDetail.class);
            cq.select(root.get(RuptureDetail_.rupture)).distinct(true)
                    .orderBy(cb.desc(root.get(RuptureDetail_.rupture).get(Rupture_.dtUpdated)));
            List<Predicate> predicates = predicats(cb, root, dtStart, dtEnd, grossisteId, query);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<Rupture> q = getEmg().createQuery(cq);
            if (!all) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
            }
            return q.getResultList().stream().map(x -> new RuptureDTO(x, ruptureDetaisDtoByRupture(x.getId()).stream()
                    .map(RuptureDetailDTO::new).collect(Collectors.toList()))).collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    List<RuptureDTO> listeRuptures(LocalDate dtStart, LocalDate dtEnd, String grossisteId, int start, int limit,
            boolean all) {
        try {
            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<Rupture> cq = cb.createQuery(Rupture.class);
            Root<Rupture> root = cq.from(Rupture.class);
            cq.select(root).orderBy(cb.desc(root.get(Rupture_.dtUpdated)));
            List<Predicate> predicates = predicats(cb, root, dtStart, dtEnd, grossisteId);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<Rupture> q = getEmg().createQuery(cq);
            if (!all) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
            }
            return q.getResultList().stream()
                    .map(x -> new RuptureDTO(x,
                            ruptureDetaisDtoByRupture(x.getId()).stream().map(RuptureDetailDTO::new)
                                    .collect(Collectors.toList())))
                    .filter(e -> e.getNbreProduit() > 0).collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    @Override
    public JSONObject listeRuptures(LocalDate dtStart, LocalDate dtEnd, String query, String grossisteId, int start,
            int limit) throws JSONException {
        if (StringUtils.isEmpty(query)) {
            List<RuptureDTO> data = listeRuptures(dtStart, dtEnd, grossisteId, start, limit, true);
            return new JSONObject().put("total", data.size()).put("data", new JSONArray(data));
        }
        return new JSONObject().put("total", listeRupturesByRuptureDetails(dtStart, dtEnd, grossisteId, query)).put(
                "data",
                new JSONArray(listeRupturesByRuptureDetails(dtStart, dtEnd, grossisteId, query, start, limit, false)));
    }

    @Override
    public List<RuptureDetail> ruptureDetaisDtoByRupture(String idRupture) {
        TypedQuery<RuptureDetail> q = getEmg().createQuery("SELECT o FROM RuptureDetail o WHERE o.rupture.id =?1",
                RuptureDetail.class);
        q.setParameter(1, idRupture);
        return q.getResultList();
    }

    @Override
    public RuptureDetail ruptureDetaisByRuptureAndProduitId(String idRupture, String produitId) {
        TypedQuery<RuptureDetail> q = getEmg().createQuery(
                "SELECT o FROM RuptureDetail o WHERE o.rupture.id =?1 AND o.produit.lgFAMILLEID =?2 ",
                RuptureDetail.class);
        q.setParameter(1, idRupture);
        q.setParameter(2, produitId);
        q.setMaxResults(1);
        return q.getSingleResult();
    }

    @Override
    public List<RuptureDetailDTO> listeRuptures(LocalDate dtStart, LocalDate dtEnd, String query, String grossisteId,
            String emplacementId) {
        try {
            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<RuptureDetail> cq = cb.createQuery(RuptureDetail.class);
            Root<RuptureDetail> root = cq.from(RuptureDetail.class);
            cq.select(root).orderBy(cb.asc(root.get(RuptureDetail_.produit).get(TFamille_.strNAME)));
            List<Predicate> predicates = predicats(cb, root, dtStart, dtEnd, grossisteId, query);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<RuptureDetail> q = getEmg().createQuery(cq);
            return q.getResultList().stream()
                    .map(x -> new RuptureDetailDTO(x, findProduitStock(x.getProduit().getLgFAMILLEID(), emplacementId)))
                    .collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public int findProduitStock(String idProduit, String emplacementId) {
        try {
            Query q = this.getEmg().createQuery(
                    "SELECT o.intNUMBERAVAILABLE FROM TFamilleStock o WHERE o.lgFAMILLEID.lgFAMILLEID=?1 AND o.lgEMPLACEMENTID.lgEMPLACEMENTID=?2 AND o.strSTATUT='enable' ");
            q.setParameter(1, idProduit);
            q.setParameter(2, emplacementId);
            q.setMaxResults(1);
            return ((Integer) q.getSingleResult());
        } catch (Exception e) {

            return 0;
        }
    }

    @Override
    public JSONObject creerRupture(GenererFactureDTO datas) throws JSONException {
        try {
            List<RuptureDetail> ruptureDetails = new ArrayList<>();

            TGrossiste grossiste = this.getEmg().find(TGrossiste.class, datas.getOrganismeId());
            Rupture rupture = new Rupture();
            rupture.setGrossiste(grossiste);
            rupture.setReference(genererReferenceCommande());
            getEmg().persist(rupture);
            datas.getDatas().forEach(s -> ruptureDetails.addAll(ruptureDetaisDtoByRupture(s)));
            Map<TFamille, List<RuptureDetail>> map = ruptureDetails.stream()
                    .collect(Collectors.groupingBy(RuptureDetail::getProduit));
            map.forEach((k, v) -> {
                RuptureDetail rd = v.get(0);
                if (v.size() > 1) {
                    int sumQty = v.stream().filter(obj -> !obj.equals(rd)).peek(o -> {
                        this.getEmg().refresh(o);
                    }).map(RuptureDetail::getQty).reduce(0, Integer::sum);
                    rd.setQty(rd.getQty() + sumQty);

                }
                TFamilleGrossiste familleGrossiste = findOrCreateFamilleGrossiste(k, grossiste);
                if (familleGrossiste != null) {
                    rd.setPrixAchat(familleGrossiste.getIntPAF());
                    rd.setPrixVente(familleGrossiste.getIntPRICE());
                    rd.setRupture(rupture);

                } else {
                    rd.setRupture(rupture);
                }

                this.getEmg().merge(rd);
            });

            datas.getDatas().forEach(s -> {

                this.getEmg().remove(this.getEmg().find(Rupture.class, s));
            });
            return new JSONObject().put("success", true).put("ruptureId", rupture.getId());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("success", false);
        }

    }

    public String genererReferenceCommande() {
        // demande du 09/12 : compteur verrouille jusqu'a la fin de la transaction (deux postes, deux numeros)
        TParameters oTParameters = util.CompteurCommande.verrouiller(this.getEmg());
        TParameters param = this.getEmg().find(TParameters.class, "KEY_SIZE_ORDER_NUMBER");
        JSONArray jsonArray = new JSONArray(oTParameters.getStrVALUE());
        JSONObject jsonObject = jsonArray.getJSONObject(0);
        LocalDate date = LocalDate.parse(jsonObject.getString("str_last_date"),
                DateTimeFormatter.ofPattern("yyyy/MM/dd"));
        int lastCode = 0;
        if (date.equals(LocalDate.now())) {
            lastCode = Integer.parseInt(jsonObject.getString("int_last_code"));
        } else {
            date = LocalDate.now();
        }
        lastCode++;

        String left = StringUtils.leftPad("" + lastCode, Integer.parseInt(param.getStrVALUE()), '0');
        jsonObject.put("int_last_code", left);
        jsonObject.put("str_last_date", date.format(DateTimeFormatter.ofPattern("yyyy/MM/dd")));
        jsonArray = new JSONArray();
        jsonArray.put(jsonObject);
        oTParameters.setStrVALUE(jsonArray.toString());
        this.getEmg().merge(oTParameters);
        return LocalDate.now().format(DateTimeFormatter.ofPattern("ddMMyyyy")).concat("_") + left;
    }

    @Override
    public TFamilleGrossiste findOrCreateFamilleGrossiste(TFamille famille, TGrossiste grossiste) {
        try {
            TFamilleGrossiste familleGrossiste = finFamilleGrossisteByIdFamilleAndIdGrossiste(famille.getLgFAMILLEID(),
                    grossiste.getLgGROSSISTEID());
            if (familleGrossiste != null) {
                return familleGrossiste;
            }
            familleGrossiste = new TFamilleGrossiste();
            familleGrossiste.setLgFAMILLEID(famille);
            familleGrossiste.setLgGROSSISTEID(grossiste);
            familleGrossiste.setIntPAF(famille.getIntPAF());
            familleGrossiste.setIntPRICE(famille.getIntPRICE());
            familleGrossiste.setStrCODEARTICLE(famille.getIntCIP());
            this.getEmg().persist(familleGrossiste);
            return familleGrossiste;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    @Override
    public TFamilleGrossiste finFamilleGrossisteByFamilleCipAndIdGrossiste(String cip, String grossisteId) {
        try {
            TypedQuery<TFamilleGrossiste> q = this.getEmg().createQuery(
                    "SELECT OBJECT(o) FROM TFamilleGrossiste o WHERE o.lgFAMILLEID.intCIP =?1 AND o.lgGROSSISTEID.lgGROSSISTEID=?2 AND o.strSTATUT='enable' ",
                    TFamilleGrossiste.class);
            q.setParameter(1, cip);
            q.setParameter(2, grossisteId);
            q.setMaxResults(1);
            return q.getSingleResult();
        } catch (Exception e) {

            return null;
        }
    }

    @Override
    public TFamilleGrossiste finFamilleGrossisteByIdFamilleAndIdGrossiste(String id, String grossisteId) {
        try {
            TypedQuery<TFamilleGrossiste> q = this.getEmg().createQuery(
                    "SELECT OBJECT(o) FROM TFamilleGrossiste o WHERE o.lgFAMILLEID.lgFAMILLEID=?1 AND o.lgGROSSISTEID.lgGROSSISTEID=?2 AND o.strSTATUT='enable' ",
                    TFamilleGrossiste.class);
            q.setParameter(1, id);
            q.setParameter(2, grossisteId);
            q.setMaxResults(1);
            return q.getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    private static final Logger LOG = Logger.getLogger(OrderServiceImpl.class.getName());

    @Override
    public TOrder createOrder(TGrossiste grossiste, TUser u) {
        TOrder order = new TOrder(new KeyUtilGen().getComplexId());
        order.setDtCREATED(new Date());
        order.setDtUPDATED(order.getDtCREATED());
        order.setLgGROSSISTEID(grossiste);
        order.setStrREFORDER(genererReferenceCommande());
        order.setStrSTATUT(Constant.STATUT_PASSED);
        order.setIntPRICE(0);
        order.setLgUSERID(u);
        return order;

    }

    /**
     * Plan du 12/11 : « Modifier Article » du detail d'un BL (le JSP appele ne compilait plus depuis le 18/10). Comme
     * l'ancien traitement : les quatre prix et la zone de la ligne, le montant du bon (part de la ligne au nouveau
     * PAF), et tout de suite la fiche article (prix de vente, TIPS, PAF, PA tarif, taux de marque) et le prix chez le
     * grossiste. Un bon deja entre en stock n'est plus modifiable. La modification est tracee ; un changement de prix
     * de vente entre dans l'historique des prix.
     */
    @Override
    public JSONObject modifierPrixLigneBl(String detailId, rest.service.dto.PrixLigneBlDTO dto, TUser user) {
        JSONObject json = new JSONObject();
        TBonLivraisonDetail detail = detailId == null ? null : getEmg().find(TBonLivraisonDetail.class, detailId);
        if (detail == null) {
            return json.put("success", false).put("msg", "Ligne du bon introuvable.");
        }
        TBonLivraison bon = detail.getLgBONLIVRAISONID();
        if (Constant.STATUT_IS_CLOSED.equals(bon.getStrSTATUT())
                || Constant.STATUT_IS_CLOSED.equals(detail.getStrSTATUT())) {
            return json.put("success", false).put("msg", "Ce bon est déjà entré en stock : ses prix ne changent plus.");
        }
        String refus = PrixLigneBl.refus(dto.getPrixVente(), dto.getPrixTips(), dto.getPrixAchatFacture(),
                dto.getPrixAchatTarif());
        if (refus != null) {
            return json.put("success", false).put("msg", refus);
        }
        /* livre non facture (25/12) : le montant du BL ne compte que les boites facturees de la ligne */
        int quantite = Objects.requireNonNullElse(detail.getIntQTECMDE(), 0)
                - rest.service.impl.achats.LivreNonFactureService.quantites(getEmg(), bon.getLgBONLIVRAISONID())
                        .getOrDefault(detailId, 0);
        int ancienPaf = Objects.requireNonNullElse(detail.getIntPAF(), 0);
        bon.setIntMHT(PrixLigneBl.montantApres(Objects.requireNonNullElse(bon.getIntMHT(), 0), ancienPaf,
                dto.getPrixAchatFacture(), quantite));
        bon.setIntHTTC(PrixLigneBl.montantApres(Objects.requireNonNullElse(bon.getIntHTTC(), 0), ancienPaf,
                dto.getPrixAchatFacture(), quantite));
        bon.setDtUPDATED(new Date());
        detail.setIntPRIXVENTE(dto.getPrixVente());
        detail.setIntPRIXREFERENCE(dto.getPrixTips());
        detail.setIntPAF(dto.getPrixAchatFacture());
        detail.setIntPAREEL(dto.getPrixAchatTarif());
        if (StringUtils.isNotBlank(dto.getZoneId())) {
            TZoneGeographique zone = getEmg().find(TZoneGeographique.class, dto.getZoneId());
            if (zone != null) {
                detail.setLgZONEGEOID(zone);
            }
        }
        detail.setDtUPDATED(bon.getDtUPDATED());
        rest.service.impl.achats.LivreNonFactureService.prixChange(getEmg(), detailId, dto.getPrixAchatFacture());

        TFamille f = detail.getLgFAMILLEID();
        int ancienPrix = Objects.requireNonNullElse(f.getIntPRICE(), 0);
        int ancienPafFiche = Objects.requireNonNullElse(f.getIntPAF(), 0);
        int ancienPat = Objects.requireNonNullElse(f.getIntPAT(), 0);
        int ancienTips = f.getIntPRICETIPS() != null ? f.getIntPRICETIPS() : ancienPrix;
        f.setIntPRICE(dto.getPrixVente());
        f.setIntPRICETIPS(dto.getPrixTips());
        f.setIntPAF(dto.getPrixAchatFacture());
        f.setIntPAT(dto.getPrixAchatTarif());
        Integer tauxMarque = TauxMarque.calculer(f.getIntPRICE(), f.getIntPAF());
        if (tauxMarque != null) {
            f.setIntTAUXMARQUE(tauxMarque);
        }
        f.setDtUPDATED(bon.getDtUPDATED());
        TGrossiste grossiste = bon.getLgORDERID() == null ? null : bon.getLgORDERID().getLgGROSSISTEID();
        TFamilleGrossiste fg = grossiste == null ? null
                : findFamilleGrossiste(f.getLgFAMILLEID(), grossiste.getLgGROSSISTEID());
        if (fg != null) {
            fg.setIntPRICE(dto.getPrixVente());
            fg.setIntPAF(dto.getPrixAchatFacture());
        }
        if (ancienPrix != dto.getPrixVente() || ancienPafFiche != dto.getPrixAchatFacture()
                || ancienPat != dto.getPrixAchatTarif() || ancienTips != dto.getPrixTips()) {
            String desc = "Modification de prix au bon de livraison " + bon.getStrREFLIVRAISON() + " du produit "
                    + f.getIntCIP() + " " + f.getStrNAME() + " : prix de vente " + ancienPrix + " -> "
                    + dto.getPrixVente() + ", prix TIPS " + ancienTips + " -> " + dto.getPrixTips() + ", PAF "
                    + ancienPafFiche + " -> " + dto.getPrixAchatFacture() + ", PA tarif " + ancienPat + " -> "
                    + dto.getPrixAchatTarif() + ".";
            logService.updateItem(user, f.getIntCIP(), desc, TypeLog.MODIFICATION_INFO_PRODUIT_COMMANDE, f);
        }
        if (ancienPrix != dto.getPrixVente()) {
            saveMouvementPrice(f, dto.getPrixVente(), ancienPrix, f.getIntCIP(), user);
        }
        return json.put("success", true).put("montantHT", bon.getIntMHT()).put("montantTTC", bon.getIntHTTC());
    }

    @Override
    public TOrderDetail modificationProduitCommandeEncours(ArticleDTO dto, TUser user) {

        TOrderDetail detail = this.getEmg().find(TOrderDetail.class, dto.getId());
        TFamille f = detail.getLgFAMILLEID();
        TOrder order = detail.getLgORDERID();
        TFamilleGrossiste produitGrossiste = findOrCreateFamilleGrossiste(f, order.getLgGROSSISTEID());
        if (dto.getPrixAchat() != produitGrossiste.getIntPAF()) {
            String desc = "Modification du prix d'achat du produit : " + f.getIntCIP() + " " + f.getStrNAME()
                    + " ancien prix: " + produitGrossiste.getIntPAF() + " nouveau prix :" + dto.getPrixAchat();
            logService.updateItem(user, produitGrossiste.getStrCODEARTICLE(), desc,
                    TypeLog.MODIFICATION_INFO_PRODUIT_COMMANDE, f);

            saveMouvementPrice(f, dto.getPrixAchat(), produitGrossiste.getIntPAF(), f.getIntCIP(), user);

            Map<String, Object> donnee = new HashMap<>();
            donnee.put(NotificationUtils.PRIX_ACHAT_INIT.getId(),
                    NumberUtils.formatIntToString(produitGrossiste.getIntPAF()));
            donnee.put(NotificationUtils.PRIX_ACHAT_FINAL.getId(), NumberUtils.formatIntToString(dto.getPrixAchat()));
            donnee.put(NotificationUtils.ITEM_KEY.getId(), f.getIntCIP());
            donnee.put(NotificationUtils.ITEM_DESC.getId(), f.getStrNAME());
            donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.MODIFICATION_PA_PRODUIT_COMMANDE.getValue());
            donnee.put(NotificationUtils.USER.getId(), user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
            donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
            createNotification(desc, TypeNotification.MODIFICATION_INFO_PRODUIT_COMMANDE, user, donnee,
                    f.getLgFAMILLEID());
        }

        detail.setIntNUMBER(dto.getStock());
        detail.setIntQTEREPGROSSISTE(dto.getStock());
        detail.setIntQTEMANQUANT(dto.getStock());
        detail.setIntPRICE(dto.getStock() * dto.getPrixAchat());
        detail.setIntPAFDETAIL(dto.getPrixAchat());

        detail.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        detail.setDtUPDATED(new Date());
        detail.setPrixAchat(produitGrossiste.getIntPAF());

        this.getEmg().merge(detail);
        order.setDtUPDATED(detail.getDtUPDATED());
        this.getEmg().merge(order);
        return detail;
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

    private void saveMouvementPrice(TFamille famille, int prix, int oldPrice, String ref, TUser u) {

        try {
            TMouvementprice mouvementprice = new TMouvementprice(UUID.randomUUID().toString());
            mouvementprice.setLgUSERID(u);
            mouvementprice.setStrACTION(Constant.ACTION_COMMANDE);
            mouvementprice.setDtUPDATED(new Date());
            // date de creation = date de mise a jour (se recopiait elle-meme et restait vide)
            mouvementprice.setDtCREATED(mouvementprice.getDtUPDATED());
            mouvementprice.setIntPRICENEW(prix);
            mouvementprice.setIntPRICEOLD(oldPrice);
            mouvementprice.setStrREF(ref);
            mouvementprice.setDtDAY(new Date());
            mouvementprice.setStrSTATUT(Constant.STATUT_ENABLE);
            mouvementprice.setLgFAMILLEID(famille);
            this.getEmg().persist(mouvementprice);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }

    }

    @Override
    public TFamilleGrossiste findOrCreateFamilleGrossisteByFamilleAndGrossiste(TFamille famille, TGrossiste grossiste) {
        try {
            TFamilleGrossiste familleGrossiste = finFamilleGrossisteByByFamilleAndIdGrossiste(famille.getLgFAMILLEID(),
                    grossiste.getLgGROSSISTEID());
            if (familleGrossiste != null) {
                return familleGrossiste;
            }

            familleGrossiste = new TFamilleGrossiste();
            familleGrossiste.setLgFAMILLEID(famille);
            familleGrossiste.setLgGROSSISTEID(grossiste);
            familleGrossiste.setIntPAF(famille.getIntPAF());
            familleGrossiste.setIntPRICE(famille.getIntPRICE());
            familleGrossiste.setStrCODEARTICLE(famille.getIntCIP());
            this.getEmg().persist(familleGrossiste);
            return familleGrossiste;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    @Override
    public TFamilleGrossiste finFamilleGrossisteByByFamilleAndIdGrossiste(String idFamille, String grossisteId) {
        try {
            TypedQuery<TFamilleGrossiste> q = this.getEmg().createQuery(
                    "SELECT OBJECT(o) FROM TFamilleGrossiste o WHERE o.lgFAMILLEID.lgFAMILLEID =?1 AND o.lgGROSSISTEID.lgGROSSISTEID=?2 AND o.strSTATUT='enable' ",
                    TFamilleGrossiste.class);
            q.setParameter(1, idFamille);
            q.setParameter(2, grossisteId);
            q.setMaxResults(1);
            return q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    @Override
    public TGrossiste findGrossiste(String id) {
        return getEmg().find(TGrossiste.class, id);
    }

    @Override
    public JSONObject updateScheduled(String idProduit, boolean scheduled) throws JSONException {
        try {
            TFamille famille = getEmg().find(TFamille.class, idProduit);
            famille.setScheduled(scheduled);
            getEmg().merge(famille);
            return new JSONObject().put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("success", false);
        }
    }

    @Override
    public List<CommandeEncourDetailDTO> fetchOrderItems(CommandeFiltre filtre, String orderId, String query, int start,
            int limit, boolean all) {
        try {

            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<TOrderDetail> cq = cb.createQuery(TOrderDetail.class);
            Root<TOrderDetail> root = cq.from(TOrderDetail.class);
            cq.select(root).orderBy(cb.desc(root.get(TOrderDetail_.dtUPDATED)),
                    cb.asc(root.get(TOrderDetail_.lgFAMILLEID).get(TFamille_.strNAME)));
            List<Predicate> predicates = fetchOrderItemsPredicats(cb, root, orderId, filtre, query);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TOrderDetail> q = getEmg().createQuery(cq);
            if (!all && filtre != CommandeFiltre.PRIX_VENTE_PLUS_30) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
            }
            if (filtre == CommandeFiltre.PRIX_VENTE_PLUS_30) {
                return q.getResultList().stream().filter(FunctionUtils.ECART_PRIX_VENTE_30)
                        .map(CommandeEncourDetailDTO::new).collect(Collectors.toList());
            }
            List<TOrderDetail> lignes = q.getResultList();
            Map<String, TFamilleStock> stocks = stocksDesLignes(lignes);
            return lignes.stream()
                    .map(e -> new CommandeEncourDetailDTO(e, stocks.get(e.getLgFAMILLEID().getLgFAMILLEID())))
                    .collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    /** Journaux d'appaul du 24/12 : le stock etait relu produit par produit ; une seule lecture pour la page. */
    private Map<String, TFamilleStock> stocksDesLignes(List<TOrderDetail> lignes) {
        Map<String, TFamilleStock> stocks = new HashMap<>();
        List<String> produits = lignes.stream().map(e -> e.getLgFAMILLEID().getLgFAMILLEID()).distinct()
                .collect(Collectors.toList());
        try {
            for (int i = 0; i < produits.size(); i += 500) {
                getEmg().createQuery(
                        "SELECT t FROM TFamilleStock t WHERE t.lgFAMILLEID.lgFAMILLEID IN ?1"
                                + " AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT ='enable'",
                        TFamilleStock.class).setParameter(1, produits.subList(i, Math.min(produits.size(), i + 500)))
                        .setParameter(2, "1").getResultList()
                        .forEach(s -> stocks.putIfAbsent(s.getLgFAMILLEID().getLgFAMILLEID(), s));
            }
        } catch (RuntimeException e) {
            /* comme avant : stock illisible, la ligne reste affichee avec un stock a 0 */
            LOG.log(Level.SEVERE, "stock des lignes de la commande", e);
        }
        return stocks;
    }

    private List<Predicate> fetchOrderItemsPredicats(CriteriaBuilder cb, Root<TOrderDetail> root, String orderId,
            CommandeFiltre filtre, String query) {
        List<Predicate> predicates = new ArrayList<>();

        predicates.add(cb.equal(root.get(TOrderDetail_.lgORDERID).get(TOrder_.lgORDERID), orderId));

        CommandeFiltre commandeFiltre = Objects.isNull(filtre) ? CommandeFiltre.ALL : filtre;

        switch (commandeFiltre) {
        case PRIX_VENTE_DIFF:
            predicates.add(cb.notEqual(root.get(TOrderDetail_.intPRICEDETAIL),
                    root.get(TOrderDetail_.lgFAMILLEID).get(TFamille_.intPRICE)));
            break;
        case PRIX_VENTE_PLUS_30:
        case ALL:
            break;
        default:
            break;
        }
        if (StringUtils.isNotEmpty(query)) {
            predicates.add(cb.or(cb.like(root.get(TOrderDetail_.lgFAMILLEID).get(TFamille_.intCIP), query + "%"),
                    cb.like(root.get(TOrderDetail_.lgFAMILLEID).get(TFamille_.strNAME), query + "%")));
        }
        return predicates;
    }

    @Override
    public JSONObject fetchOrderItems(CommandeFiltre filtre, String orderId, String query, int start, int limit) {
        List<CommandeEncourDetailDTO> data = this.fetchOrderItems(filtre, orderId, query, start, limit, false);
        if (filtre == CommandeFiltre.PRIX_VENTE_PLUS_30) {
            return FunctionUtils.returnData(data);
        }
        return FunctionUtils.returnData(data, fetchOrderItemsCount(filtre, orderId, query));
    }

    @Override
    public String modifierProduitPrixVenteCommandeEnCours(ArticleDTO dto, TUser utilisateurSession) {
        /* demande du 24/12 : connexion par en-tetes, sans session : la modification echouait faute d'utilisateur */
        TUser user = AuteurCommandeListener.auteur(utilisateurSession, sessionHelperService.getCurrentUser());

        TOrderDetail detail = this.getEmg().find(TOrderDetail.class, dto.getId());
        TFamille f = detail.getLgFAMILLEID();
        TOrder order = detail.getLgORDERID();
        TFamilleGrossiste produitGrossiste = findOrCreateFamilleGrossiste(f, order.getLgGROSSISTEID());

        String desc = "Modification du prix de vente du produit :" + f.getStrNAME() + " prix importé: "
                + detail.getIntPRICEDETAIL() + " nouveau prix :" + dto.getPrixVente();
        int prixInitial = detail.getIntPRICEDETAIL();
        logService.updateItem(user, produitGrossiste.getStrCODEARTICLE(), desc,
                TypeLog.MODIFICATION_INFO_PRODUIT_COMMANDE, f);

        saveMouvementPrice(f, dto.getPrixVente(), detail.getIntPRICEDETAIL(), f.getIntCIP(), user);
        detail.setIntPRICEDETAIL(dto.getPrixVente());
        detail.setStrSTATUT(DateConverter.STATUT_PROCESS);
        detail.setDtUPDATED(new Date());
        detail.setPrixUnitaire(dto.getPrixVente());
        this.getEmg().merge(detail);
        order.setDtUPDATED(detail.getDtUPDATED());
        order.setLgUSERID(AuteurCommandeListener.auteur(user, order.getLgUSERID()));
        this.getEmg().merge(order);
        Map<String, Object> donnee = new HashMap<>();
        donnee.put(NotificationUtils.PRIX_INIT.getId(), NumberUtils.formatIntToString(prixInitial));
        donnee.put(NotificationUtils.PRIX_FINAL.getId(), NumberUtils.formatIntToString(dto.getPrixVente()));
        donnee.put(NotificationUtils.ITEM_KEY.getId(), f.getIntCIP());
        donnee.put(NotificationUtils.ITEM_DESC.getId(), f.getStrNAME());
        donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.MODIFICATION_PU_PRODUIT_COMMANDE.getValue());
        donnee.put(NotificationUtils.USER.getId(), user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
        donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
        createNotification(desc, TypeNotification.MODIFICATION_INFO_PRODUIT_COMMANDE, user, donnee, f.getLgFAMILLEID());
        return order.getLgORDERID();
    }

    private long fetchOrderItemsCount(CommandeFiltre filtre, String orderId, String query) {
        try {

            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TOrderDetail> root = cq.from(TOrderDetail.class);
            cq.select(cb.count(root));
            List<Predicate> predicates = fetchOrderItemsPredicats(cb, root, orderId, filtre, query);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<Long> q = getEmg().createQuery(cq);

            return q.getSingleResult().intValue();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    @Override
    public JSONObject fetch(String search, Set<String> status, int start, int limit) {
        long count = getOrderCount(search, status);
        return FunctionUtils.returnData(getOrders(search, status, start, limit), count);

    }

    private TFamilleGrossiste findFamilleGrossiste(String familleId, String grossisteId) {

        try {
            Query qry = getEmg().createQuery(
                    "SELECT DISTINCT t FROM TFamilleGrossiste t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgGROSSISTEID.lgGROSSISTEID = ?2  AND t.strSTATUT = ?3 ")
                    .setParameter(1, familleId).setParameter(2, grossisteId).setParameter(3, Constant.STATUT_ENABLE);
            qry.setMaxResults(1);
            return (TFamilleGrossiste) qry.getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.INFO, null, e.getMessage());
            return null;

        }
    }

    @Override
    public void removeItem(String itemId) {
        TOrderDetail item = getEmg().find(TOrderDetail.class, itemId);
        TOrder order = item.getLgORDERID();
        tracerCommandeSupprimee("od.lg_ORDERDETAIL_ID", itemId);
        if (CollectionUtils.isNotEmpty(order.getTOrderDetailCollection())
                && order.getTOrderDetailCollection().size() == 1) {
            getEmg().remove(item);
            getEmg().remove(order);
        } else {
            getEmg().remove(item);
            order.setDtUPDATED(new Date());
            getEmg().persist(order);
        }

    }

    @Override
    public JSONObject getCommandeAmount(String commandeId) {

        try {
            long montantAchat = 0;
            long montantVente = 0;
            TOrder order = getEmg().find(TOrder.class, commandeId);
            for (TOrderDetail item : order.getTOrderDetailCollection()) {
                montantAchat += item.getIntPRICE();
                montantVente += ((long) item.getIntNUMBER() * item.getIntPRICEDETAIL());
            }
            return new JSONObject().put("orderRef", order.getStrREFORDER()).put("success", true)
                    .put("prixAchat", montantAchat).put("prixVente", montantVente);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject();
        }

    }

    @Override
    public JSONObject addItem(OrderDetailDTO orderDetail, TUser user) {
        Objects.requireNonNull(orderDetail.getQte(), "La quantité ne doit pas être null");
        JSONObject json = new JSONObject();
        if (StringUtils.isNotEmpty(orderDetail.getOrderId()) && !orderDetail.getOrderId().equals("0")) {
            find(orderDetail.getOrderId()).ifPresent(order -> {
                createOrUpdate(orderDetail, order);
                json.put("orderId", order.getLgORDERID());
            });
        } else {
            TOrder tOrder = createOrder(orderDetail, user);
            json.put("orderId", tOrder.getLgORDERID());
        }

        return json;
    }

    private TOrder createOrder(OrderDetailDTO orderDetail, TUser user) {

        TGrossiste grossiste = this.getEmg().find(TGrossiste.class, orderDetail.getGrossisteId());
        KeyUtilGen keyUtilGen = new KeyUtilGen();

        TOrder order = new TOrder();
        order.setLgORDERID(keyUtilGen.getComplexId());
        order.setLgUSERID(user);
        order.setLgGROSSISTEID(grossiste);
        order.setStrREFORDER(this.buildCommandeRef(new Date(), keyUtilGen));
        order.setStrSTATUT(orderDetail.getStatut());
        order.setDtCREATED(new Date());
        order.setDtUPDATED(order.getDtCREATED());
        this.getEmg().persist(order);
        createOrderItem(order, orderDetail, keyUtilGen);
        return order;

    }

    private String buildCommandeRef(Date date, KeyUtilGen keyUtilGen) {
        // demande du 09/12 : compteur verrouille jusqu'a la fin de la transaction (deux postes, deux numeros)
        TParameters parameters = util.CompteurCommande.verrouiller(this.getEmg());
        TParameters parameters1 = this.getEmg().find(TParameters.class, "KEY_SIZE_ORDER_NUMBER");
        String jsondata = parameters.getStrVALUE();
        int int_last_code = 0;
        int_last_code = int_last_code + 1;

        try {
            JSONArray jsonArray = new JSONArray(jsondata);
            JSONObject jsonObject = jsonArray.getJSONObject(0);
            int_last_code = Integer.parseInt(jsonObject.getString("int_last_code"));
            Date dt_last_date = keyUtilGen.stringToDate(jsonObject.getString("str_last_date"),
                    keyUtilGen.formatterMysqlShort2);

            String str_lasd = KeyUtilGen.dateToString(dt_last_date, keyUtilGen.formatterMysqlShort2);
            String str_actd = KeyUtilGen.dateToString(date, keyUtilGen.formatterMysqlShort2);

            if (!str_lasd.equals(str_actd)) {
                int_last_code = 0;
            }

        } catch (Exception e) {

        }

        Calendar now = Calendar.getInstance();
        int hh = now.get(Calendar.HOUR_OF_DAY);
        int mois = now.get(Calendar.MONTH) + 1;
        int jour = now.get(Calendar.DAY_OF_MONTH);
        String mois_tostring = "";

        int intsize = ((int_last_code + 1) + "").length();
        int intsize_tobuild = Integer.parseInt(parameters1.getStrVALUE());
        String str_last_code = "";
        for (int i = 0; i < (intsize_tobuild - intsize); i++) {
            str_last_code = str_last_code + "0";
        }

        str_last_code = str_last_code + (int_last_code + 1) + "";
        if (mois < 10) {
            mois_tostring = "0" + mois;
        } else {
            mois_tostring = String.valueOf(mois);
        }
        String str_code = jour + "" + mois_tostring + "" + keyUtilGen.getYear(date) + "_" + str_last_code;
        JSONObject json = new JSONObject();
        JSONArray arrayObj = new JSONArray();
        json.put("int_last_code", str_last_code);
        json.put("str_last_date", KeyUtilGen.dateToString(date, keyUtilGen.formatterMysqlShort2));
        arrayObj.put(json);
        String jsonData = arrayObj.toString();

        parameters.setStrVALUE(jsonData);
        this.getEmg().persist(parameters);

        return str_code;
    }

    private Optional<TOrder> find(String id) {
        try {
            return Optional.ofNullable(this.getEmg().find(TOrder.class, id));
        } catch (Exception e) {
            return Optional.empty();

        }
    }

    private TFamilleGrossiste createIfNotExist(OrderDetailDTO orderDetailDTO, TOrder order) {
        TFamilleGrossiste familleGrossiste = findFamilleGrossiste(orderDetailDTO.getFamilleId(),
                order.getLgGROSSISTEID().getLgGROSSISTEID());
        if (familleGrossiste == null) {
            TFamille famille = this.getEmg().find(TFamille.class, orderDetailDTO.getFamilleId());
            familleGrossiste = new TFamilleGrossiste();
            familleGrossiste.setLgFAMILLEID(famille);
            familleGrossiste.setLgGROSSISTEID(order.getLgGROSSISTEID());
            familleGrossiste.setIntPAF(famille.getIntPAF());
            familleGrossiste.setIntPRICE(famille.getIntPRICE());
            familleGrossiste.setStrCODEARTICLE("");
            getEmg().persist(familleGrossiste);

        }
        return familleGrossiste;
    }

    private void createOrderItem(TOrder order, OrderDetailDTO orderDetailDTO, KeyUtilGen keyUtilGen) {
        TFamilleGrossiste familleGrossiste = createIfNotExist(orderDetailDTO, order);

        TFamille famille = familleGrossiste.getLgFAMILLEID();
        TOrderDetail detail = new TOrderDetail();
        detail.setLgORDERDETAILID(keyUtilGen.getComplexId());
        detail.setLgORDERID(order);
        detail.setIntNUMBER(orderDetailDTO.getQte());
        detail.setIntQTEREPGROSSISTE(detail.getIntNUMBER());
        detail.setIntQTEMANQUANT(detail.getIntNUMBER());
        detail.setIntPAFDETAIL(familleGrossiste.getIntPAF());
        detail.setIntPRICEDETAIL(familleGrossiste.getIntPRICE());
        detail.setIntPRICE(detail.getIntPAFDETAIL() * detail.getIntNUMBER());
        detail.setLgFAMILLEID(famille);
        detail.setLgGROSSISTEID(order.getLgGROSSISTEID());
        detail.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        detail.setDtCREATED(new Date());
        detail.setDtUPDATED(detail.getDtCREATED());
        detail.setIntORERSTATUS((short) 2);
        detail.setPrixAchat(familleGrossiste.getIntPAF());
        this.getEmg().persist(detail);

    }

    private void updateItem(TOrderDetail detail, int qte) {
        detail.setIntNUMBER(detail.getIntNUMBER() + qte);
        detail.setIntQTEREPGROSSISTE(detail.getIntNUMBER());
        detail.setIntQTEMANQUANT(detail.getIntNUMBER());
        detail.setIntPRICE(detail.getIntPAFDETAIL() * detail.getIntNUMBER());
        detail.setDtUPDATED(new Date());
        this.getEmg().merge(detail);
    }

    private void createOrUpdate(OrderDetailDTO orderDetailDTO, TOrder order) {
        findOne(orderDetailDTO.getFamilleId(), order.getLgORDERID()).ifPresentOrElse(
                it -> updateItem(it, orderDetailDTO.getQte()),
                () -> createOrderItem(order, orderDetailDTO, new KeyUtilGen()));

    }

    private Optional<TOrderDetail> findOne(String lgFamilleId, String orderId) {

        try {
            return Optional.ofNullable(this.getEmg().createQuery(
                    "SELECT t FROM TOrderDetail t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgORDERID.lgORDERID = ?2",
                    TOrderDetail.class).setParameter(1, lgFamilleId).setParameter(2, orderId).setMaxResults(1)
                    .getSingleResult());

        } catch (Exception e) {
            return Optional.empty();

        }

    }

    private CommandeCsvDTO buildFromOrderDetail(TOrderDetail d) {
        TFamille famille = d.getLgFAMILLEID();
        TFamilleGrossiste tfg = FormatCommande.estEan13(famille.getIntEAN13()) ? null : findFamilleGrossiste(
                famille.getLgFAMILLEID(), d.getLgORDERID().getLgGROSSISTEID().getLgGROSSISTEID());
        return new CommandeCsvDTO(FormatCommande.code(famille.getIntEAN13(),
                tfg == null ? null : tfg.getStrCODEARTICLE(), famille.getIntCIP()), d.getIntNUMBER());

    }

    @Override
    public Map<String, List<CommandeCsvDTO>> commandeEncoursCsv(String idCommande) {
        TOrder order = idCommande == null ? null : this.getEmg().find(TOrder.class, idCommande);
        if (order == null) {
            return Map.of("commande-introuvable", List.of());
        }
        return Map.of(order.getStrREFORDER(), order.getTOrderDetailCollection().stream().map(this::buildFromOrderDetail)
                .collect(Collectors.toList()));

    }

    @Override
    public void passerLaCommande(String orderId) {

        changeOrderStatuts(this.getEmg().find(TOrder.class, orderId), Constant.STATUT_PASSED);
    }

    @Override
    public void changerEnCommandeEnCours(String orderId) {
        changeOrderStatuts(this.getEmg().find(TOrder.class, orderId), Constant.STATUT_IS_PROGRESS);
    }

    private void changeOrderStatuts(TOrder order, String status) {
        Date toDay = new Date();

        order.getTOrderDetailCollection().forEach(it -> {
            updateOrderItemStatut(it, status, toDay);

        });
        order.setDtUPDATED(toDay);
        order.setStrSTATUT(status);
        getEmg().merge(order);

    }

    private void updateOrderItemStatut(TOrderDetail detail, String status, Date date) {
        detail.setStrSTATUT(status);
        detail.setDtUPDATED(date);
        getEmg().merge(detail);

    }

    private TOrder createOrderFromSuggession(TGrossiste grossiste, TUser u, KeyUtilGen keyUtilGen) {
        TOrder order = new TOrder(keyUtilGen.getComplexId());
        order.setDtCREATED(new Date());
        order.setDtUPDATED(order.getDtCREATED());
        order.setLgGROSSISTEID(grossiste);
        order.setStrREFORDER(genererReferenceCommande());
        order.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        order.setIntPRICE(0);
        order.setLgUSERID(u);
        this.em.persist(order);
        return order;

    }

    @Override
    public void transformSuggestionToOrder(String suggestionId, TUser user) {
        KeyUtilGen keyUtilGen = new KeyUtilGen();
        TSuggestionOrder suggestionOrder = em.find(TSuggestionOrder.class, suggestionId);
        TGrossiste grossiste = suggestionOrder.getLgGROSSISTEID();
        TOrder order = createOrderFromSuggession(grossiste, user, keyUtilGen);
        for (TSuggestionOrderDetails details : suggestionOrder.getTSuggestionOrderDetailsCollection()) {
            createOrderDetail(order, details, grossiste, keyUtilGen);
        }
        em.remove(suggestionOrder);
    }

    private void createOrderDetail(TOrder order, TSuggestionOrderDetails details, TGrossiste grossiste,
            KeyUtilGen keyUtilGen) {
        createOrderDetail(order, details, grossiste, keyUtilGen, true);
    }

    /**
     * Plan d'octobre 1.5 : « Commander par PharmaML » depuis la liste des suggestions. Meme creation de commande que
     * transformSuggestionToOrder (memes lignes, memes prix), mais la suggestion et ses lignes sont CONSERVEES : elle
     * passera « Commandée » une fois l'envoi reussi. Rend l'identifiant de la commande creee.
     */
    @Override
    public String creerCommandeDepuisSuggestion(String suggestionId, TUser user) {
        KeyUtilGen keyUtilGen = new KeyUtilGen();
        TSuggestionOrder suggestionOrder = em.find(TSuggestionOrder.class, suggestionId);
        TGrossiste grossiste = suggestionOrder.getLgGROSSISTEID();
        TOrder order = createOrderFromSuggession(grossiste, user, keyUtilGen);
        for (TSuggestionOrderDetails details : suggestionOrder.getTSuggestionOrderDetailsCollection()) {
            createOrderDetail(order, details, grossiste, keyUtilGen, false);
        }
        return order.getLgORDERID();
    }

    private void createOrderDetail(TOrder order, TSuggestionOrderDetails details, TGrossiste grossiste,
            KeyUtilGen keyUtilGen, boolean retirerDeLaSuggestion) {
        TFamille famille = details.getLgFAMILLEID();

        TOrderDetail orderDetail = new TOrderDetail();
        orderDetail.setLgORDERDETAILID(keyUtilGen.getComplexId());
        orderDetail.setLgORDERID(order);
        orderDetail.setIntNUMBER(details.getIntNUMBER());
        orderDetail.setIntQTEREPGROSSISTE(orderDetail.getIntNUMBER());
        orderDetail.setIntQTEMANQUANT(orderDetail.getIntNUMBER());
        /* retours du 08/10 : prix absents de la ligne de suggestion -> prix de la fiche article */
        orderDetail.setIntPAFDETAIL(details.getIntPAFDETAIL() != null ? details.getIntPAFDETAIL()
                : (famille.getIntPAF() == null ? 0 : famille.getIntPAF()));
        orderDetail.setIntPRICEDETAIL(details.getIntPRICEDETAIL() != null ? details.getIntPRICEDETAIL()
                : (famille.getIntPRICE() == null ? 0 : famille.getIntPRICE()));
        orderDetail.setIntPRICE(orderDetail.getIntNUMBER() * orderDetail.getIntPAFDETAIL());
        orderDetail.setLgFAMILLEID(famille);
        orderDetail.setLgGROSSISTEID(grossiste);
        orderDetail.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        orderDetail.setDtCREATED(order.getDtCREATED());
        orderDetail.setDtUPDATED(order.getDtCREATED());
        em.persist(orderDetail);
        if (retirerDeLaSuggestion) {
            em.remove(details);
        }
    }

    @Override
    public void removeOrder(String orderId) {
        /*
         * journal du 16/10 : suppression envoyee deux fois (double clic). La ligne est verrouillee, le second appel
         * attend le premier puis trouve la commande deja supprimee : rien a faire, sans erreur 500.
         */
        TOrder order = em.find(TOrder.class, orderId, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (order == null) {
            return;
        }
        tracerCommandeSupprimee("od.lg_ORDER_ID", orderId);
        em.remove(order);
    }

    /**
     * 09/12 : les lignes d'une commande non recue que l'on supprime sont tracees avec les produits retires des
     * suggestions. Leurs produits, s'ils sont sous leur seuil, ne sont resuggeres qu'a la prochaine vente : la liste «
     * sous seuil, a decider » dit ainsi pourquoi ils ne sont plus couverts. La colonne est une constante du code.
     */
    private void tracerCommandeSupprimee(String colonne, String id) {
        em.createNativeQuery("INSERT INTO t_suggestion_ligne_retiree (lg_ID, lg_SUGGESTION_ORDER_ID, lg_FAMILLE_ID,"
                + " int_NUMBER, int_PAF_DETAIL, int_PRICE_DETAIL, str_MOTIF, dt_RETRAIT) SELECT UUID(), od.lg_ORDER_ID,"
                + " od.lg_FAMILLE_ID, COALESCE(od.int_NUMBER, 0), od.int_PAF_DETAIL, od.int_PRICE_DETAIL, :motif, NOW()"
                + " FROM t_order_detail od JOIN t_order o ON o.lg_ORDER_ID = od.lg_ORDER_ID WHERE " + colonne
                + " = :id AND o.recu = 0")
                .setParameter("motif", rest.service.suggestion.SousSeuilADecider.MOTIF_COMMANDE_SUPPRIMEE)
                .setParameter("id", id).executeUpdate();
    }

    /**
     * Audit du 24/12 : reference, grossiste, ou un produit de la commande (CIP, nom, EAN). Le produit est cherche dans
     * une sous-requete : filtrer les lignes jointes ne laissait que les lignes trouvees dans le nombre de lignes, la
     * quantite et les montants de la commande.
     */
    static final String RECHERCHE_COMMANDE = " AND (o.`str_REF_ORDER` LIKE ?2 OR g.`str_LIBELLE` LIKE ?2"
            + " OR EXISTS (SELECT 1 FROM t_order_detail dr JOIN t_famille pr ON pr.`lg_FAMILLE_ID`=dr.`lg_FAMILLE_ID`"
            + " WHERE dr.`lg_ORDER_ID`=o.`lg_ORDER_ID` AND (pr.`int_CIP` LIKE ?2 OR pr.`str_NAME` LIKE ?2"
            + " OR pr.`int_EAN13` LIKE ?2))) ";

    /** Demande mobile 86.3 : la saisie est un parametre (?2), jamais collee dans la requete. */
    private Query requeteCommandes(String search, Set<String> status, String sql, Class<?> type) {
        boolean cherche = StringUtils.isNotEmpty(search);
        String texte = sql.replace("{searchPlaceHolder}", cherche ? RECHERCHE_COMMANDE : " ");
        Query q = (type == null ? em.createNativeQuery(texte) : em.createNativeQuery(texte, type)).setParameter(1,
                status);
        return cherche ? q.setParameter(2, search + "%") : q;
    }

    private List<Tuple> getListOrder(String search, Set<String> status, int start, int limit) {
        try {
            Query q = requeteCommandes(search, status, QUERY, Tuple.class);
            q.setFirstResult(start);
            q.setMaxResults(limit);
            return q.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new ArrayList<>();
        }
    }

    private int getOrderCount(String query, Set<String> status) {
        try {
            Query q = requeteCommandes(query, status, QUERY_COUNT, null);

            return ((Number) q.getSingleResult()).intValue();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    /** Statuts listes dans la fiche grossiste (comme l'ancienne page JSP). */
    static final List<String> STATUTS_FICHE_GROSSISTE = java.util.Arrays.asList("is_Process", "is_Partial", "passed",
            "is_Closed");

    @Override
    @SuppressWarnings("unchecked")
    public JSONObject commandesDuGrossiste(String grossisteId, int start, int limit) {
        JSONArray resultats = new JSONArray();
        long total = 0;
        try {
            total = ((Number) getEmg()
                    .createNativeQuery(
                            "SELECT COUNT(*) FROM t_order o WHERE o.lg_GROSSISTE_ID = ?1 AND o.str_STATUT IN ?2")
                    .setParameter(1, grossisteId).setParameter(2, STATUTS_FICHE_GROSSISTE).getSingleResult())
                            .longValue();
            List<Object[]> commandes = getEmg().createNativeQuery(
                    "SELECT o.lg_ORDER_ID, o.str_REF_ORDER, o.str_STATUT, o.dt_CREATED, o.dt_UPDATED, g.lg_GROSSISTE_ID,"
                            + " g.str_LIBELLE FROM t_order o LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                            + " WHERE o.lg_GROSSISTE_ID = ?1 AND o.str_STATUT IN ?2 ORDER BY o.dt_CREATED DESC")
                    .setParameter(1, grossisteId).setParameter(2, STATUTS_FICHE_GROSSISTE)
                    .setFirstResult(Math.max(0, start)).setMaxResults(limit > 0 ? limit : 20).getResultList();
            for (Object[] c : commandes) {
                /* lignes au statut de la commande, comme l'ancienne page ; lues sans charger la colonne « lots » */
                List<Object[]> lignes = getEmg().createNativeQuery(
                        "SELECT f.int_CIP, f.str_NAME, d.int_PAF_DETAIL, d.int_QTE_REP_GROSSISTE, d.int_PRICE, d.int_PRICE_DETAIL"
                                + " FROM t_order_detail d LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                                + " WHERE d.lg_ORDER_ID = ?1 AND d.str_STATUT = ?2 ORDER BY d.dt_UPDATED DESC, f.str_DESCRIPTION ASC")
                        .setParameter(1, c[0]).setParameter(2, c[2]).getResultList();
                StringBuilder produits = new StringBuilder();
                int nb = 0, achat = 0, vente = 0;
                for (Object[] l : lignes) {
                    int qte = entier(l[3]);
                    produits.insert(0,
                            "<b>" + echapperHtml(l[0]) + "&nbsp;&nbsp;&nbsp;-&nbsp;&nbsp;&nbsp;"
                                    + echapperHtml(l[1] == null ? "(produit retiré)" : l[1])
                                    + "&nbsp;&nbsp;&nbsp;-&nbsp;&nbsp;&nbsp;"
                                    + toolkits.utils.conversion.AmountFormat(entier(l[2]), '.')
                                    + " F CFA&nbsp;&nbsp; :  (" + qte + ")</b><br> ");
                    nb += qte;
                    achat += entier(l[4]);
                    vente += entier(l[5]) * qte;
                }
                JSONObject o = new JSONObject().put("lg_ORDER_ID", c[0]).put("str_REF_ORDER", c[1] == null ? "" : c[1])
                        .put("int_LINE", lignes.size()).put("lg_GROSSISTE_ID", c[5] == null ? "" : c[5])
                        .put("str_GROSSISTE_LIBELLE", c[6] == null ? "" : c[6])
                        .put("str_FAMILLE_ITEM", produits.toString()).put("int_NBRE_PRODUIT", nb)
                        .put("PRIX_ACHAT_TOTAL", toolkits.utils.conversion.AmountFormat(achat, '.'))
                        .put("PRIX_VENTE_TOTAL", toolkits.utils.conversion.AmountFormat(vente, '.'))
                        .put("str_STATUT", c[2] == null ? "" : c[2]);
                if (c[3] instanceof java.util.Date) {
                    o.put("dt_CREATED",
                            new java.text.SimpleDateFormat("dd-MM-yyyy HH:mm:ss").format((java.util.Date) c[3]));
                }
                if (c[4] instanceof java.util.Date) {
                    o.put("dt_UPDATED",
                            new java.text.SimpleDateFormat("dd-MM-yyyy HH:mm:ss").format((java.util.Date) c[4]));
                }
                resultats.put(o);
            }
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "commandes du grossiste", e);
        }
        return new JSONObject().put("total", total).put("results", resultats);
    }

    private static String echapperHtml(Object v) {
        return v == null ? "" : String.valueOf(v).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    private List<CommandeDTO> getOrders(String search, Set<String> status, int start, int limit) {
        return getListOrder(search, status, start, limit).stream().map(this::buildFromTuple)
                .collect(Collectors.toList());
    }

    private CommandeDTO buildFromTuple(Tuple t) {

        CommandeDTO commande = new CommandeDTO();
        commande.setMobile(t.get("mobile", String.class));
        commande.setTelephone(t.get("telephone", String.class));
        commande.setLgGROSSISTEID(t.get("grossisteId", String.class));
        commande.setLgORDERID(t.get("orderId", String.class));
        commande.setLibelleGrossiste(t.get("libelleGrossiste", String.class));
        commande.setUrlPharma(t.get("urlPharma", String.class));
        commande.setUrlExtranet(t.get("urlExtranet", String.class));
        // Prenom potentiellement vide ou null (ex. utilisateur cree par un import de BL) :
        // charAt(0) sur une chaine vide levait StringIndexOutOfBounds et vidait tout l'ecran
        // des commandes en cours (une seule ligne fautive faisait echouer la liste entiere).
        String prenom = StringUtils.trimToEmpty(t.get("userName", String.class));
        String nom = StringUtils.trimToEmpty(t.get("userLastName", String.class));
        commande.setUserFullName((prenom.isEmpty() ? "" : prenom.charAt(0) + ".") + nom);
        commande.setDtCREATED(t.get("dateCreation", String.class));
        commande.setDtUPDATED(t.get("heureCreation", String.class));
        commande.setStrSTATUT(t.get("status", String.class));
        commande.setStrRefOrder(t.get("refernceOrder", String.class));
        /* demande du 01/12 : numero de BL lu a l'import (vide sinon) */
        commande.setNumeroBl(t.get("numeroBl", String.class));
        /*
         * retours du 08/10 : une ligne sans prix rendait la somme NULL -> NullPointerException, et toute la liste des
         * commandes en cours ne s'affichait plus. Somme absente = 0.
         */
        commande.setNbreLigne(entier(t.get("itemCount")));
        commande.setTotalQty(entier(t.get("productCount")));
        commande.setMontantAchat(entier(t.get("montantAchat")));
        commande.setMontantVente(entier(t.get("montantVente")));
        commande.setStatutTraitement(getCommandStatut(commande.getLgORDERID()));
        envoiPharmaMl(commande);

        return commande;
    }

    private TOrderDetail createMergeOrderDetail(TOrder order, TOrderDetail tod, TGrossiste grossiste,
            KeyUtilGen keyUtilGen) {
        TFamille famille = tod.getLgFAMILLEID();

        TOrderDetail orderDetail = new TOrderDetail();
        orderDetail.setLgORDERDETAILID(keyUtilGen.getComplexId());
        orderDetail.setLgORDERID(order);
        orderDetail.setIntNUMBER(tod.getIntNUMBER());
        orderDetail.setIntQTEREPGROSSISTE(orderDetail.getIntNUMBER());
        orderDetail.setIntQTEMANQUANT(orderDetail.getIntNUMBER());
        orderDetail.setIntPAFDETAIL(tod.getIntPAFDETAIL());
        orderDetail.setIntPRICEDETAIL(tod.getIntPRICEDETAIL());
        orderDetail.setIntPRICE(orderDetail.getIntNUMBER() * orderDetail.getIntPAFDETAIL());
        orderDetail.setLgFAMILLEID(famille);
        orderDetail.setLgGROSSISTEID(grossiste);
        orderDetail.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        orderDetail.setDtCREATED(order.getDtCREATED());
        orderDetail.setDtUPDATED(order.getDtCREATED());
        em.persist(orderDetail);
        return orderDetail;
    }

    @Override
    public void mergeOrder(CommandeIdsDTO commandeIds) {
        String[] orderIds = commandeIds.getOrderId();
        String firstId = orderIds[0];
        TOrder order = this.em.find(TOrder.class, firstId);
        TGrossiste grossiste = order.getLgGROSSISTEID();
        Collection<TOrderDetail> tOrderDetailCollection = order.getTOrderDetailCollection();

        KeyUtilGen keyUtilGen = new KeyUtilGen();
        for (String id : orderIds) {
            if (!firstId.equals(id)) {
                TOrder order0 = this.em.find(TOrder.class, id);
                for (TOrderDetail tOrderDetail : order0.getTOrderDetailCollection()) {
                    TFamille famille = tOrderDetail.getLgFAMILLEID();
                    boolean isExist = false;
                    for (TOrderDetail o : tOrderDetailCollection) {
                        if (famille.getLgFAMILLEID().equals(o.getLgFAMILLEID().getLgFAMILLEID())) {
                            o.setIntNUMBER(o.getIntNUMBER() + tOrderDetail.getIntNUMBER());
                            this.em.merge(o);

                            isExist = true;
                            break;
                        }
                    }
                    if (!isExist) {
                        TOrderDetail orderDetail = createMergeOrderDetail(order, tOrderDetail, grossiste, keyUtilGen);
                        tOrderDetailCollection.add(orderDetail);

                    }
                }
                this.em.remove(order0);
                order.setDtUPDATED(new Date());
                this.em.merge(order);

            }
        }
    }

    private TOrder createClonedOrder(TGrossiste grossiste, TUser user, KeyUtilGen keyUtilGen) {
        TOrder order = new TOrder(keyUtilGen.getComplexId());
        order.setDtCREATED(new Date());
        order.setDtUPDATED(order.getDtCREATED());
        order.setLgGROSSISTEID(grossiste);
        order.setStrREFORDER(genererReferenceCommande());
        order.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        order.setIntPRICE(0);
        order.setLgUSERID(user);

        this.em.persist(order);

        return order;
    }

    private TOrderDetail cloneOrderDetail(TOrder newOrder, TOrderDetail sourceDetail, TGrossiste grossiste,
            KeyUtilGen keyUtilGen) {

        TOrderDetail detail = new TOrderDetail();

        detail.setLgORDERDETAILID(keyUtilGen.getComplexId());
        detail.setLgORDERID(newOrder);
        detail.setLgFAMILLEID(sourceDetail.getLgFAMILLEID());
        detail.setLgGROSSISTEID(grossiste);

        detail.setIntNUMBER(sourceDetail.getIntNUMBER());
        detail.setIntQTEREPGROSSISTE(sourceDetail.getIntQTEREPGROSSISTE());
        detail.setIntQTEMANQUANT(sourceDetail.getIntQTEMANQUANT());

        detail.setIntPAFDETAIL(sourceDetail.getIntPAFDETAIL());
        detail.setIntPRICEDETAIL(sourceDetail.getIntPRICEDETAIL());
        detail.setIntPRICE(sourceDetail.getIntPRICE());

        detail.setPrixAchat(sourceDetail.getPrixAchat());
        detail.setPrixUnitaire(sourceDetail.getPrixUnitaire());
        // detail.setPrixTarif(sourceDetail.getPrixTarif());

        detail.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        detail.setDtCREATED(newOrder.getDtCREATED());
        detail.setDtUPDATED(newOrder.getDtCREATED());

        detail.setIntORERSTATUS((short) 2);

        detail.setChecked(false);
        detail.setCheckedQuantity(0);

        this.em.persist(detail);

        return detail;
    }

    @Override
    public JSONObject cloneCommande(String orderId, TUser user) throws JSONException {
        JSONObject json = new JSONObject();

        try {
            TOrder sourceOrder = this.em.find(TOrder.class, orderId);

            if (sourceOrder == null) {
                return json.put("success", false).put("msg", "La commande à cloner est introuvable");
            }

            TGrossiste grossiste = sourceOrder.getLgGROSSISTEID();

            if (grossiste == null) {
                return json.put("success", false).put("msg",
                        "Impossible de cloner cette commande : grossiste introuvable");
            }

            Collection<TOrderDetail> sourceDetails = sourceOrder.getTOrderDetailCollection();

            if (sourceDetails == null || sourceDetails.isEmpty()) {
                return json.put("success", false).put("msg", "Impossible de cloner une commande sans produit");
            }

            KeyUtilGen keyUtilGen = new KeyUtilGen();

            TOrder newOrder = createClonedOrder(grossiste, user, keyUtilGen);

            int montantAchat = 0;
            int nombreLignes = 0;
            int quantiteTotale = 0;

            for (TOrderDetail sourceDetail : sourceDetails) {
                TOrderDetail detail = cloneOrderDetail(newOrder, sourceDetail, grossiste, keyUtilGen);

                montantAchat += detail.getIntPRICE();
                quantiteTotale += detail.getIntNUMBER();
                nombreLignes++;
            }

            newOrder.setIntPRICE(montantAchat);
            newOrder.setDtUPDATED(new Date());
            this.em.merge(newOrder);

            JSONObject data = new JSONObject();
            data.put("lg_ORDER_ID", newOrder.getLgORDERID());
            data.put("str_REF_ORDER", newOrder.getStrREFORDER());
            data.put("lg_GROSSISTE_ID", grossiste.getLgGROSSISTEID());
            data.put("str_GROSSISTE_LIBELLE", grossiste.getStrLIBELLE());
            data.put("int_PRICE", montantAchat);
            data.put("nbreLigne", nombreLignes);
            data.put("totalQty", quantiteTotale);

            return json.put("success", true).put("msg", "Commande clonée avec succès").put("data", data);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "cloneCommande ===>> ", e);
            return json.put("success", false).put("msg", "Erreur lors du clonage de la commande");
        }
    }

    private TOrderDetail cloneSuggestionDetail(TOrder newOrder, TSuggestionOrderDetails sourceDetail,
            TGrossiste grossiste, KeyUtilGen keyUtilGen) {

        TFamille famille = sourceDetail.getLgFAMILLEID();

        TOrderDetail detail = new TOrderDetail();

        detail.setLgORDERDETAILID(keyUtilGen.getComplexId());
        detail.setLgORDERID(newOrder);
        detail.setLgFAMILLEID(famille);
        detail.setLgGROSSISTEID(grossiste);

        detail.setIntNUMBER(sourceDetail.getIntNUMBER());
        detail.setIntQTEREPGROSSISTE(sourceDetail.getIntNUMBER());
        detail.setIntQTEMANQUANT(sourceDetail.getIntNUMBER());

        detail.setIntPAFDETAIL(sourceDetail.getIntPAFDETAIL());
        detail.setIntPRICEDETAIL(sourceDetail.getIntPRICEDETAIL());
        detail.setIntPRICE(sourceDetail.getIntNUMBER() * sourceDetail.getIntPAFDETAIL());

        detail.setPrixAchat(sourceDetail.getIntPAFDETAIL());
        detail.setPrixUnitaire(sourceDetail.getIntPRICEDETAIL());
        // detail.setPrixTarif(sourceDetail.getIntPAFDETAIL());

        detail.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        detail.setDtCREATED(newOrder.getDtCREATED());
        detail.setDtUPDATED(newOrder.getDtCREATED());

        detail.setIntORERSTATUS((short) 2);

        detail.setChecked(false);
        detail.setCheckedQuantity(0);

        this.em.persist(detail);

        return detail;
    }

    @Override
    public void changeGrossiste(String idCommande, String grossisteId) {
        try {
            TOrder order = em.find(TOrder.class, idCommande);
            TGrossiste grossiste = em.find(TGrossiste.class, grossisteId);
            order.setLgGROSSISTEID(grossiste);
            updateOrderItemGrossiste(grossiste, order);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }

    }

    // Les details ne devraient pas avoir de relation avec le grossiste, juste pour faire ISO avec l'existant
    private void updateOrderItemGrossiste(TGrossiste grossiste, TOrder order) {
        try {
            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaUpdate<TOrderDetail> cq = cb.createCriteriaUpdate(TOrderDetail.class);
            Root<TOrderDetail> root = cq.from(TOrderDetail.class);
            cq.set(root.get(TOrderDetail_.lgGROSSISTEID), grossiste);
            cq.where(cb.equal(root.get(TOrderDetail_.lgORDERID), order));
            em.createQuery(cq).executeUpdate();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
    }

    @Override
    public JSONObject getListBons(String statut, String search, int start, int limit, String dtStart, String dtEnd) {
        JSONObject json = new JSONObject();
        int count = getListBonsCount(statut, search, dtStart, dtEnd);

        json.put("total", count);
        return json.put("data", buildListBons(statut, search, start, limit, dtStart, dtEnd));

    }

    private List<Predicate> getListBonsPredicats(CriteriaBuilder cb, CriteriaQuery<?> cq, Root<TBonLivraison> root,
            String statut, String search, String dtStart, String dtEnd) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.equal(root.get(TBonLivraison_.strSTATUT), statut));
        if (StringUtils.isNotEmpty(search)) {
            /* audit du 24/12 : le bon, ou un produit du bon (CIP, nom, EAN) ; sous-requete : chaque bon une fois */
            String debut = search + "%";
            Subquery<Integer> produits = cq.subquery(Integer.class);
            Root<TBonLivraisonDetail> ligne = produits.from(TBonLivraisonDetail.class);
            Join<TBonLivraisonDetail, TFamille> produit = ligne.join(TBonLivraisonDetail_.lgFAMILLEID);
            produits.select(cb.literal(1)).where(cb.equal(ligne.get(TBonLivraisonDetail_.lgBONLIVRAISONID), root),
                    cb.or(cb.like(produit.get(TFamille_.intCIP), debut), cb.like(produit.get(TFamille_.strNAME), debut),
                            cb.like(produit.get(TFamille_.strDESCRIPTION), debut),
                            cb.like(produit.get(TFamille_.intEAN13), debut)));
            predicates.add(cb.or(cb.like(root.get(TBonLivraison_.strREFLIVRAISON), debut), cb.exists(produits)));
        }
        if (StringUtils.isNotEmpty(dtStart) && StringUtils.isNotEmpty(dtEnd)) {
            // Comparaison sur la colonne elle-meme, entre le debut du premier jour et la fin du dernier. Enveloppee
            // dans DATE(), la colonne cessait d'etre indexable et le SGBD relisait toute la table a chaque filtre.
            predicates.add(cb.between(root.get(TBonLivraison_.dtUPDATED), DateCommonUtils.from(dtStart),
                    DateCommonUtils.toDateAtEndOfDay(dtEnd)));
        }

        return predicates;
    }

    private int getListBonsCount(String statut, String search, String dtStart, String dtEnd) {
        try {

            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TBonLivraison> root = cq.from(TBonLivraison.class);
            cq.select(cb.count(root));
            List<Predicate> predicates = getListBonsPredicats(cb, cq, root, statut, search, dtStart, dtEnd);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<Long> q = getEmg().createQuery(cq);

            return q.getSingleResult().intValue();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    private List<TBonLivraison> fetchListBons(String statut, int start, int limit, String search, String dtStart,
            String dtEnd) {
        try {

            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<TBonLivraison> cq = cb.createQuery(TBonLivraison.class);
            Root<TBonLivraison> root = cq.from(TBonLivraison.class);

            // L'ecran affiche pour chaque bon l'operateur, la reference de commande et le grossiste. Sans ces
            // jointures, chaque ligne allait les rechercher une par une : trois requetes de plus par bon affiche.
            root.fetch(TBonLivraison_.lgUSERID, JoinType.LEFT);
            root.fetch(TBonLivraison_.lgORDERID, JoinType.LEFT).fetch(TOrder_.lgGROSSISTEID, JoinType.LEFT);

            cq.select(root).orderBy(cb.desc(root.get(TBonLivraison_.dtUPDATED)));
            List<Predicate> predicates = getListBonsPredicats(cb, cq, root, statut, search, dtStart, dtEnd);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TBonLivraison> q = getEmg().createQuery(cq);
            if (limit != 0) {

                q.setFirstResult(start);
                q.setMaxResults(limit);
            }

            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return List.of();
        }
    }

    private boolean checkDatePeremption() {
        try {
            TParameters p = getEmg().find(TParameters.class, Constant.KEY_ACTIVATE_PEREMPTION_DATE);
            return p.getStrVALUE().trim().equals("1");
        } catch (Exception e) {
            return false;
        }

    }

    /**
     * Chiffres d'un bon calcules par le SGBD : nombre de lignes, quantite totale, prix d'achat total et avancement du
     * pointage. Donnee inerte, une instance par bon de la page.
     */
    private static final class ResumeBon {

        private final int lignes;
        private final int quantite;
        private final long prixAchat;
        private final int pointees;
        private final int nonPointees;

        private ResumeBon(int lignes, int quantite, long prixAchat, int pointees, int nonPointees) {
            this.lignes = lignes;
            this.quantite = quantite;
            this.prixAchat = prixAchat;
            this.pointees = pointees;
            this.nonPointees = nonPointees;
        }

        /** Bon dont aucune ligne n'a ete trouvee : tout a zero, comme le parcours d'une collection vide. */
        private static final ResumeBon VIDE = new ResumeBon(0, 0, 0L, 0, 0);

        private StatutTraitement statutTraitement() {
            return OrderServiceImpl.statutTraitement(pointees, nonPointees);
        }
    }

    /**
     * Resume de toutes les lignes des bons d'une page, en UNE requete.
     *
     * <p>
     * L'ecran ne montre que des totaux, mais les obtenait en chargeant en memoire la collection complete des lignes de
     * chaque bon - une trentaine d'objets par bon, cent bons par page - puis en interrogeant une seconde fois la base
     * pour l'avancement du pointage. Trois cents allers-retours pour cinq nombres par ligne affichee. Le SGBD sait
     * faire ces totaux lui-meme, sur l'index de la cle etrangere.
     * </p>
     *
     * <p>
     * Les deux comptages de pointage reprennent exactement les expressions de l'ancienne requete par bon : une ligne
     * dont le pointage n'est pas renseigne n'est comptee ni comme pointee ni comme restante.
     * </p>
     */
    private Map<String, ResumeBon> resumerLignesDesBons(List<String> bonIds) {
        Map<String, ResumeBon> resumes = new HashMap<>();
        if (CollectionUtils.isEmpty(bonIds)) {
            return resumes;
        }
        try {
            Query q = getEmg().createNativeQuery(
                    "SELECT d.lg_BON_LIVRAISON_ID," + " COUNT(*) AS lignes," + " SUM(d.int_QTE_CMDE) AS quantite,"
                            + " SUM(d.int_PAF * (d.int_QTE_CMDE - IFNULL(n.quantite, 0))) AS prixAchat,"
                            + " SUM(CASE WHEN d.checked THEN 1 ELSE 0 END) AS pointees,"
                            + " SUM(CASE WHEN d.checked IS FALSE THEN 1 ELSE 0 END) AS nonPointees"
                            + " FROM t_bon_livraison_detail d LEFT JOIN t_bl_non_facture n"
                            + " ON n.detail_id = d.lg_BON_LIVRAISON_DETAIL WHERE d.lg_BON_LIVRAISON_ID IN (?1)"
                            + " GROUP BY d.lg_BON_LIVRAISON_ID");
            q.setParameter(1, bonIds);
            for (Object ligne : q.getResultList()) {
                Object[] colonnes = (Object[]) ligne;
                resumes.put(String.valueOf(colonnes[0]), new ResumeBon(entier(colonnes[1]), entier(colonnes[2]),
                        entierLong(colonnes[3]), entier(colonnes[4]), entier(colonnes[5])));
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "resume des lignes des bons", e);
        }
        return resumes;
    }

    /** Plan du 17/12, point 7 : frais d'expedition des bons de la page (seuls ceux qui en ont). */
    private Map<String, Long> fraisExpeditionDesBons(List<String> bonIds) {
        Map<String, Long> frais = new HashMap<>();
        if (bonIds == null || bonIds.isEmpty()) {
            return frais;
        }
        try {
            for (Object ligne : getEmg()
                    .createNativeQuery("SELECT lg_BON_LIVRAISON_ID, int_FRAIS_EXPEDITION"
                            + " FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (?1) AND int_FRAIS_EXPEDITION <> 0")
                    .setParameter(1, bonIds).getResultList()) {
                Object[] c = (Object[]) ligne;
                frais.put(String.valueOf(c[0]), entierLong(c[1]));
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "frais d'expedition des bons", e);
        }
        return frais;
    }

    private static int entier(Object valeur) {
        return valeur instanceof Number ? ((Number) valeur).intValue() : 0;
    }

    private static long entierLong(Object valeur) {
        return valeur instanceof Number ? ((Number) valeur).longValue() : 0L;
    }

    private JSONArray buildListBons(String statut, String search, int start, int limit, String dtStart, String dtEnd) {
        try {
            JSONArray array = new JSONArray();
            List<TBonLivraison> datats = fetchListBons(statut, start, limit, search, dtStart, dtEnd);
            Map<String, ResumeBon> resumes = resumerLignesDesBons(
                    datats.stream().map(TBonLivraison::getLgBONLIVRAISONID).collect(Collectors.toList()));
            // Le filtre de peremption est un reglage de l'officine, identique pour toute la page : il etait relu a
            // chaque ligne.
            boolean afficherFiltre = !checkDatePeremption();
            Map<String, Long> frais = fraisExpeditionDesBons(
                    datats.stream().map(TBonLivraison::getLgBONLIVRAISONID).collect(Collectors.toList()));

            for (TBonLivraison bonLivraison : datats) {
                JSONObject json = new JSONObject();
                json.put("directImport", bonLivraison.getDirectImport());
                json.put("lg_BON_LIVRAISON_ID", bonLivraison.getLgBONLIVRAISONID());
                json.put("str_REF_LIVRAISON", bonLivraison.getStrREFLIVRAISON());

                json.put("lg_USER_ID", bonLivraison.getLgUSERID().getStrFIRSTNAME() + " "
                        + bonLivraison.getLgUSERID().getStrLASTNAME());
                json.put("str_REF_ORDER", bonLivraison.getLgORDERID().getStrREFORDER());
                json.put("lg_GROSSISTE_ID", bonLivraison.getLgORDERID().getLgGROSSISTEID().getLgGROSSISTEID());
                json.put("str_GROSSISTE_LIBELLE", bonLivraison.getLgORDERID().getLgGROSSISTEID().getStrLIBELLE());

                json.put("int_MHT", bonLivraison.getIntMHT());
                json.put("int_TVA", bonLivraison.getIntTVA());
                json.put("int_HTTC", bonLivraison.getIntHTTC());
                ResumeBon resume = resumes.getOrDefault(bonLivraison.getLgBONLIVRAISONID(), ResumeBon.VIDE);
                json.put("int_NBRE_LIGNE_BL_DETAIL", resume.lignes);
                json.put("int_NBRE_PRODUIT", resume.quantite);

                json.put("PRIX_ACHAT_TOTAL", resume.prixAchat);
                /* plan du 17/12, point 7 : frais d'expedition compris dans int_MHT */
                json.put("int_FRAIS_EXPEDITION", frais.getOrDefault(bonLivraison.getLgBONLIVRAISONID(), 0L));
                json.put("DISPLAYFILTER", afficherFiltre);

                json.put("str_STATUT", bonLivraison.getStrSTATUT());
                json.put("dt_DATE_LIVRAISON", DateUtil.convertDateToDD_MM_YYYY(bonLivraison.getDtDATELIVRAISON()));
                json.put("dt_CREATED", DateUtil.convertDateToDD_MM_YYYY(bonLivraison.getDtCREATED()));
                json.put("dt_CREATED", DateUtil.convertDateToDD_MM_YYYY(bonLivraison.getDtUPDATED()));
                json.put("statutTraitement", resume.statutTraitement());
                array.put(json);
            }
            return array;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONArray();
        }
    }

    @Override
    public void deleteBonLivraison(String id) {
        TBonLivraison bonLivraison = getEmg().find(TBonLivraison.class, id);
        String refus = rest.service.impl.achats.LivreNonFactureService.refusSuppression(getEmg(), id);
        if (refus != null) {
            throw new rest.service.RefusMetier(refus);
        }
        bonLivraison.getTBonLivraisonDetailCollection().forEach(getEmg()::remove);
        rest.service.impl.achats.LivreNonFactureService.supprimerDeclarations(getEmg(), id);
        /* demande 89 : les explications d'ecarts partent avec les lignes du BL */
        getEmg().createNativeQuery("DELETE FROM t_reception_explication WHERE lg_BON_LIVRAISON_ID = ?1")
                .setParameter(1, id).executeUpdate();
        deleteLots(bonLivraison.getStrREFLIVRAISON(),
                bonLivraison.getLgORDERID().getLgGROSSISTEID().getLgGROSSISTEID());
        TOrder order = bonLivraison.getLgORDERID();
        order.getTOrderDetailCollection().forEach(d -> {

            d.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
            getEmg().merge(d);
        });
        order.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        getEmg().remove(bonLivraison);
        getEmg().merge(order);
    }

    /* audit 06, EN-02 : seulement les lots de CE BL (numero et grossiste), pas ceux du meme numero chez un autre */
    private void deleteLots(String blRef, String grossisteId) {

        try {
            List<TLot> lot = getEmg()
                    .createQuery(
                            "SELECT o FROM  TLot o WHERE o.strREFLIVRAISON=?1 AND o.lgGROSSISTEID.lgGROSSISTEID=?2")
                    .setParameter(1, blRef).setParameter(2, grossisteId).getResultList();
            lot.forEach(getEmg()::remove);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }

    }

    @Override
    public JSONObject getListBonsDetails(String bonId, String search, int start, int limit,
            EntreeStockDetailFiltre filtre, Boolean checkDatePeremption, String sort, String dir) {
        JSONObject json = new JSONObject();
        /*
         * Journal du 21/10 (5,5 s) ; 43 s sur le banc pour un BL de 492 lignes : chaque petite requete de la boucle
         * (lots, code article du grossiste, stock) faisait d'abord reverifier par Hibernate toutes les lignes et tous
         * les produits deja charges, d'ou un temps qui croit comme le carre du nombre de lignes. Lecture seule : rien a
         * ecrire avant ces requetes, la verification est suspendue le temps de la lecture.
         */
        javax.persistence.FlushModeType mode = getEmg().getFlushMode();
        getEmg().setFlushMode(javax.persistence.FlushModeType.COMMIT);
        try {
            int count = getListBonsDetailsCount(bonId, search, filtre, checkDatePeremption, sort, dir);

            json.put("total", count);
            return json.put("data", buildListBonsDetails(
                    fetchListBonsDetails(bonId, search, start, limit, filtre, checkDatePeremption, sort, dir)));
        } finally {
            getEmg().setFlushMode(mode);
        }
    }

    private static final String RECHERCHE_LIGNE_BL = " AND (t.lgFAMILLEID.intCIP LIKE ?2"
            + " OR t.lgFAMILLEID.intEAN13 LIKE ?2 OR t.lgFAMILLEID.strDESCRIPTION LIKE ?2) ";

    /**
     * Audit du 24/12 : condition commune au nombre et a la liste des lignes d'un bon. « Quantite recue a zero » et le
     * controle de la date de peremption n'etaient appliques qu'avec le filtre des prix.
     */
    static String conditionFiltreLignes(EntreeStockDetailFiltre filtre, boolean checkDate) {
        StringBuilder condition = new StringBuilder();
        if (filtre == EntreeStockDetailFiltre.QTEZERO || filtre == EntreeStockDetailFiltre.PRIX) {
            condition.append(" AND t.intQTERECUE = 0");
        }
        if (filtre == EntreeStockDetailFiltre.PRIX) {
            condition.append(" AND t.intPRIXVENTE <> t.lgFAMILLEID.intPRICE");
        }
        if (checkDate) {
            condition.append(" AND t.lgFAMILLEID.boolCHECKEXPIRATIONDATE=TRUE");
        }
        return condition.append(' ').toString();
    }

    private int getListBonsDetailsCount(String bonId, String search, EntreeStockDetailFiltre filtre,
            Boolean checkDatePeremption, String sort, String dir) {
        boolean checkDate = Objects.requireNonNullElse(checkDatePeremption, false);
        /* demande mobile 86.3 : la saisie est un parametre (?2), jamais collee dans la requete */
        String searchQueryFinal = StringUtils.isNotEmpty(search) ? RECHERCHE_LIGNE_BL : "";

        try {
            String query = "SELECT COUNT(t) FROM TBonLivraisonDetail t WHERE t.lgBONLIVRAISONID.lgBONLIVRAISONID = ?1 %s "
                    + conditionFiltreLignes(filtre, checkDate);

            Query q = getEmg().createQuery(String.format(query, searchQueryFinal)).setParameter(1, bonId);
            if (!searchQueryFinal.isEmpty()) {
                q.setParameter(2, search + "%");
            }
            return ((Number) q.getSingleResult()).intValue();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    private List<TBonLivraisonDetail> fetchListBonsDetails(String bonId, String search, int start, int limit,
            EntreeStockDetailFiltre filtre, Boolean checkDatePeremption, String sort, String dir) {
        try {
            boolean checkDate = Objects.requireNonNullElse(checkDatePeremption, false);

            /* demande mobile 86.3 : la saisie est un parametre (?2), jamais collee dans la requete */
            String searchQueryFinal = StringUtils.isNotEmpty(search) ? RECHERCHE_LIGNE_BL : "";

            // Base SANS ORDER BY en dur
            String base = "SELECT t FROM TBonLivraisonDetail t WHERE t.lgBONLIVRAISONID.lgBONLIVRAISONID = ?1 %s"
                    + conditionFiltreLignes(filtre, checkDate);

            // champs triables
            String sortField;
            if ("lg_FAMILLE_NAME".equalsIgnoreCase(sort)) {
                sortField = "t.lgFAMILLEID.strNAME";
            } else if ("lg_FAMILLE_CIP".equalsIgnoreCase(sort)) {
                sortField = "t.lgFAMILLEID.intCIP";
            } else if ("int_PAF".equalsIgnoreCase(sort)) {
                sortField = "t.intPAF";
            } else if ("int_PRIX_VENTE".equalsIgnoreCase(sort)) {
                sortField = "t.intPRIXVENTE";
            } else if ("dbl_PRIX_MOYEN_PONDERE".equalsIgnoreCase(sort)) {
                sortField = "t.lgFAMILLEID.dblPRIXMOYENPONDERE";
            } else if ("int_QTE_CMDE".equalsIgnoreCase(sort)) {
                sortField = "t.intQTECMDE";
            } else {
                sortField = "t.dtUPDATED"; // fallback si sort inconnu/absent
            }

            String direction = "DESC".equalsIgnoreCase(dir) ? "DESC" : "ASC";
            String orderBy = " ORDER BY " + sortField + " " + direction;

            String jpql = String.format(base, searchQueryFinal) + orderBy;

            TypedQuery<TBonLivraisonDetail> q = getEmg().createQuery(jpql, TBonLivraisonDetail.class).setParameter(1,
                    bonId);
            if (!searchQueryFinal.isEmpty()) {
                q.setParameter(2, search + "%");
            }
            return q.setFirstResult(start).setMaxResults(limit).getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return List.of();
        }

    }

    /** Lots du produit sur ce BL : son numero ET son grossiste (audit 06, EN-02). */
    private List<TLot> getLot(String idProduit, String bonRef, String grossisteId) {
        try {
            TypedQuery<TLot> query = em.createNamedQuery("TLot.findByProduitBonRefEtGrossiste", TLot.class);
            query.setParameter("lgFAMILLEID", idProduit);
            query.setParameter("strREFLIVRAISON", bonRef);
            query.setParameter("lgGROSSISTEID", grossisteId);
            return LotsBonLivraison.actifs(query.getResultList());
        } catch (Exception e) {
            return List.of();
        }
    }

    private String getPeremption(List<TLot> lots) {
        return String.join(" | ", lots.stream().filter(lot -> Objects.nonNull(lot.getDtPEREMPTION())).map(l -> {
            return DateCommonUtils.format(l.getDtPEREMPTION());
        }).distinct().collect(Collectors.toList()));
    }

    private String getLot(List<TLot> lots) {
        return String.join(" | ", lots.stream().filter(lot -> StringUtils.isNoneEmpty(lot.getIntNUMLOT())).map(l -> {
            return l.getIntNUMLOT();
        }).distinct().collect(Collectors.toList()));
    }

    private int getLotQty(List<TLot> lots) {
        return lots.stream().mapToInt(TLot::getIntNUMBER).sum();
    }

    private JSONArray buildListBonsDetails(List<TBonLivraisonDetail> bonLivraisonDetails) {
        try {
            JSONArray array = new JSONArray();
            TBonLivraison bonLivraison = bonLivraisonDetails.get(0).getLgBONLIVRAISONID();
            String grossiste = bonLivraison.getLgORDERID().getLgGROSSISTEID().getLgGROSSISTEID();
            boolean checkDatePeremption = checkDatePeremption();
            Map<String, Integer> nonFacturees = rest.service.impl.achats.LivreNonFactureService.quantites(getEmg(),
                    bonLivraison.getLgBONLIVRAISONID());
            for (TBonLivraisonDetail bonLivraisonDetail : bonLivraisonDetails) {
                TFamille famille = bonLivraisonDetail.getLgFAMILLEID();
                List<TLot> lots = getLot(famille.getLgFAMILLEID(), bonLivraison.getStrREFLIVRAISON(), grossiste);
                JSONObject json = new JSONObject();

                TFamilleGrossiste oTFamilleGrossiste = findFamilleGrossiste(famille.getLgFAMILLEID(), grossiste);
                String datePeremption = getPeremption(lots);
                json.put("lg_BON_LIVRAISON_DETAIL", bonLivraisonDetail.getLgBONLIVRAISONDETAIL());
                json.put("int_QTE_CMDE", bonLivraisonDetail.getIntQTECMDE());
                json.put("nonFacturee", nonFacturees.getOrDefault(bonLivraisonDetail.getLgBONLIVRAISONDETAIL(), 0));
                json.put("datePeremption", datePeremption);
                json.put("lots", getLot(lots));
                json.put("quantiteSaisie", getLotQty(lots));

                json.put("int_QTE_RECUE_REEL", (bonLivraisonDetail.getIntQTERECUE() > 0
                        ? bonLivraisonDetail.getIntQTERECUE() - bonLivraisonDetail.getIntQTEUG() : "-"));
                json.put("int_QTE_RECUE_BIS", (bonLivraisonDetail.getIntQTERECUE() > 0
                        ? bonLivraisonDetail.getIntQTERECUE() - bonLivraisonDetail.getIntQTEUG() : -1));
                json.put("str_LIVRAISON_ADP", bonLivraisonDetail.getStrLIVRAISONADP());
                json.put("str_MANQUE_FORCES", bonLivraisonDetail.getStrMANQUEFORCES());
                json.put("str_ETAT_ARTICLE", bonLivraisonDetail.getStrETATARTICLE());
                json.put("int_PRIX_REFERENCE", bonLivraisonDetail.getIntPRIXREFERENCE());
                json.put("int_PRIX_VENTE", bonLivraisonDetail.getIntPRIXVENTE());

                json.put("int_PAF", bonLivraisonDetail.getIntPAF());
                json.put("int_PA_REEL", bonLivraisonDetail.getIntPAREEL());
                json.put("lg_FAMILLE_PRIX_ACHAT", bonLivraisonDetail.getIntQTEUG());

                json.put("lg_FAMILLE_ID", famille.getLgFAMILLEID());
                json.put("lg_FAMILLE_NAME", famille.getStrNAME());

                json.put("lg_FAMILLE_CIP",
                        (oTFamilleGrossiste != null ? oTFamilleGrossiste.getStrCODEARTICLE() : famille.getIntCIP()));

                json.put("str_REF_LIVRAISON", bonLivraison.getStrREFLIVRAISON());

                json.put("int_SEUIL", famille.getIntSEUILMIN());
                json.put("hasLots", isExistLot(bonLivraison.getStrREFLIVRAISON(), famille.getLgFAMILLEID()));
                json.put("existLots", hasExistLot(bonLivraison.getStrREFLIVRAISON(), famille.getLgFAMILLEID()));
                json.put("freeQty", bonLivraisonDetail.getIntQTEUG());
                json.put("Stock_Init", bonLivraisonDetail.getIntINITSTOCK());
                // dbl_PRIX_MOYEN_PONDERE
                json.put("dbl_PRIX_MOYEN_PONDERE", (bonLivraisonDetail.getLgFAMILLEID().getDblPRIXMOYENPONDERE() != null
                        ? bonLivraisonDetail.getLgFAMILLEID().getDblPRIXMOYENPONDERE() : 0));

                try {

                    TFamille oTFamille = bonLivraisonDetail.getLgFAMILLEID();

                    TFamilleStock oTFamilleStock = getTProductItemStock(oTFamille.getLgFAMILLEID());

                    int qteStock = oTFamilleStock.getIntNUMBERAVAILABLE();
                    json.put("lg_FAMILLE_QTE_STOCK", qteStock);
                    json.put("prixDiff", bonLivraisonDetail.getIntPRIXVENTE().compareTo(oTFamille.getIntPRICE()) != 0);

                } catch (Exception E) {

                }

                try {
                    json.put("lg_ZONE_GEO_ID", bonLivraisonDetail.getLgZONEGEOID().getLgZONEGEOID());
                    json.put("lg_ZONE_GEO_NAME", bonLivraisonDetail.getLgZONEGEOID().getStrLIBELLEE());
                } catch (Exception e) {

                }
                try {
                    json.put("lg_GROSSISTE_ID", bonLivraisonDetail.getLgGROSSISTEID().getStrLIBELLE());
                } catch (Exception e) {
                }

                try {
                    json.put("lg_BON_LIVRAISON_ID", bonLivraisonDetail.getLgBONLIVRAISONID().getStrREFLIVRAISON());
                    json.put("str_REF_ORDER", bonLivraisonDetail.getLgBONLIVRAISONID().getLgORDERID().getStrREFORDER());

                    json.put("str_STATUT", bonLivraisonDetail.getStrSTATUT());

                } catch (Exception e) {
                }

                json.put("lg_FAMILLE_CIP", (oTFamilleGrossiste != null ? oTFamilleGrossiste.getStrCODEARTICLE()
                        : bonLivraisonDetail.getLgFAMILLEID().getIntCIP()));
                json.put("int_NUMBERDETAIL", bonLivraisonDetail.getLgFAMILLEID().getIntNUMBERDETAIL());
                json.put("bool_DECONDITIONNE", bonLivraisonDetail.getLgFAMILLEID().getBoolDECONDITIONNE());
                json.put("bool_DECONDITIONNE_EXIST", bonLivraisonDetail.getLgFAMILLEID().getBoolDECONDITIONNEEXIST());

                boolean checkExpirationdate = Objects.requireNonNullElse(famille.getBoolCHECKEXPIRATIONDATE(), false)
                        && checkDatePeremption;

                json.put("checkExpirationdate", checkExpirationdate);
                json.put("DISPLAYFILTER", checkExpirationdate);
                json.put("int_QTE_RECUE", getQteRecu(checkExpirationdate, bonLivraisonDetail));
                if (checkExpirationdate) {
                    json.put("int_QTE_RECUE", bonLivraisonDetail.getIntQTECMDE());
                }
                json.put("int_QTE_MANQUANT", Math.max(getQteManquante(bonLivraisonDetail), 0));
                json.put("checked", bonLivraisonDetail.isChecked());
                json.put("checkedQuantity", bonLivraisonDetail.getCheckedQuantity());
                array.put(json);
            }
            return array;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONArray();
        }
    }

    private int getQteManquante(TBonLivraisonDetail bonLivraisonDetail) {

        return Objects.requireNonNullElse(bonLivraisonDetail.getIntQTECMDE(), 0)
                - Objects.requireNonNullElse(bonLivraisonDetail.getIntQTERECUE(), 0);

    }

    private int getQteRecu(boolean checkExpirationdate, TBonLivraisonDetail bonLivraisonDetail) {
        if (checkExpirationdate) {
            return Objects.requireNonNullElse(bonLivraisonDetail.getIntQTERECUE(), 0)
                    - Objects.requireNonNullElse(bonLivraisonDetail.getIntQTEUG(), 0);
        }
        return Objects.requireNonNullElse(bonLivraisonDetail.getIntQTECMDE(), 0);
    }

    private boolean hasExistLot(String bonNum, String produitId) {
        try {
            Query q = this.em.createNativeQuery(
                    "SELECT COUNT(o.lg_LOT_ID)>0 FROM t_lot o WHERE o.str_REF_LIVRAISON =?1 AND o.lg_FAMILLE_ID=?2 AND (o.int_NUM_LOT IS NOT NULL AND o.int_NUM_LOT <>'') "
                            + " AND (o.str_STATUT IS NULL OR o.str_STATUT <> 'delete')");
            q.setParameter(1, bonNum);
            q.setParameter(2, produitId);
            return ((Integer) q.getSingleResult()) > 0;
        } catch (Exception e) {

            return false;
        }
    }

    private boolean isExistLot(String bonNum, String produitId) {
        try {
            Query q = this.em.createNativeQuery(
                    "SELECT COUNT(o.lg_LOT_ID)>0 FROM t_lot o WHERE o.str_REF_LIVRAISON =?1 AND o.lg_FAMILLE_ID=?2"
                            + " AND (o.str_STATUT IS NULL OR o.str_STATUT <> 'delete')");
            q.setParameter(1, bonNum);
            q.setParameter(2, produitId);
            return ((Integer) q.getSingleResult()) > 0;
        } catch (Exception e) {

            return false;
        }
    }

    private void addWarehouse(TUser user, TFamille oTFamille, TLot lot, TGrossiste oGrossiste, TEtiquette etiquette) {

        TWarehouse warehouse = new TWarehouse();
        warehouse.setLgWAREHOUSEID(UUID.randomUUID().toString());
        warehouse.setLgUSERID(user);
        warehouse.setLgFAMILLEID(oTFamille);
        warehouse.setIntNUMBER(lot.getIntNUMBER());
        warehouse.setDtPEREMPTION(lot.getDtPEREMPTION());
        warehouse.setDtSORTIEUSINE(lot.getDtSORTIEUSINE());
        warehouse.setStrREFLIVRAISON(lot.getStrREFLIVRAISON());
        warehouse.setLgGROSSISTEID(oGrossiste);
        warehouse.setStrREFORDER(lot.getStrREFORDER());
        warehouse.setDtCREATED(new Date());
        warehouse.setDtUPDATED(warehouse.getDtCREATED());
        warehouse.setIntNUMLOT(lot.getIntNUMLOT());
        warehouse.setIntNUMBERGRATUIT(lot.getIntNUMBERGRATUIT());
        warehouse.setStrSTATUT(Constant.STATUT_ENABLE);
        warehouse.setLgTYPEETIQUETTEID(etiquette.getLgTYPEETIQUETTEID());
        warehouse.setStrCODEETIQUETTE(etiquette.getStrCODE());
        this.getEmg().persist(warehouse);

    }

    @Override
    public void removeLot(DeleteLot deleteLot) {
        TBonLivraisonDetail bonLivraisonDetail = getEmg().find(TBonLivraisonDetail.class, deleteLot.getIdBonDetail());

        int freeQty = 0;
        String grossisteId = bonLivraisonDetail.getLgBONLIVRAISONID().getLgORDERID().getLgGROSSISTEID()
                .getLgGROSSISTEID();
        List<TLot> lots;
        if (deleteLot.isRemoveLot()) {
            lots = getLotByIdProduitAndNumLot(deleteLot, grossisteId);
        } else {
            lots = getLotByIdProduitAndRefBon(deleteLot, grossisteId);
        }

        for (TLot lot : lots) {

            freeQty += Objects.requireNonNullElse(lot.getIntNUMBERGRATUIT(), 0);
            getEmg().remove(lot);
        }
        getWSByIdProduitAndRefBon(deleteLot, grossisteId).forEach(this.getEmg()::remove);
        bonLivraisonDetail.setIntQTERECUE(bonLivraisonDetail.getIntQTERECUE() - freeQty);

        bonLivraisonDetail.setIntQTEUG(bonLivraisonDetail.getIntQTEUG() - freeQty);
        bonLivraisonDetail.setDtUPDATED(new Date());
        getEmg().merge(bonLivraisonDetail);
    }

    private List<TLot> getLotByIdProduitAndRefBon(DeleteLot deleteLot, String grossisteId) {
        TypedQuery<TLot> typedQuery = getEmg()
                .createQuery("SELECT o FROM TLot o WHERE o.strREFLIVRAISON=?1 AND o.lgFAMILLEID.lgFAMILLEID=?2"
                        + " AND o.lgGROSSISTEID.lgGROSSISTEID=?3" + ACTIF, TLot.class);
        typedQuery.setParameter(1, deleteLot.getRefBon());
        typedQuery.setParameter(2, deleteLot.getIdProduit());
        typedQuery.setParameter(3, grossisteId);
        return typedQuery.getResultList();
    }

    /*
     * Demandes des applications mobiles (16, D1) : le lot est toujours cherche SUR CE BL. Avant, il l'etait par numero
     * + produit seulement : le meme numero de lot etait supprime sur tous les BL, y compris ceux deja entres en stock.
     */
    private List<TLot> getLotByIdProduitAndNumLot(DeleteLot deleteLot, String grossisteId) {
        TypedQuery<TLot> typedQuery = getEmg().createQuery(
                "SELECT o FROM TLot o WHERE o.intNUMLOT =?1 AND o.lgFAMILLEID.lgFAMILLEID=?2 AND o.strREFLIVRAISON=?3"
                        + " AND o.lgGROSSISTEID.lgGROSSISTEID=?4" + ACTIF,
                TLot.class);
        typedQuery.setParameter(1, deleteLot.getNumLot());
        typedQuery.setParameter(2, deleteLot.getIdProduit());
        typedQuery.setParameter(3, deleteLot.getRefBon());
        typedQuery.setParameter(4, grossisteId);
        return typedQuery.getResultList();
    }

    /*
     * Lignes d'entrepot du BL (n° de BL, et n° de lot si un seul lot est retire). Avant, le n° de BL etait compare au
     * numero de lot : elles n'etaient jamais retirees.
     */
    private List<TWarehouse> getWSByIdProduitAndRefBon(DeleteLot deleteLot, String grossisteId) {
        boolean unLot = deleteLot.isRemoveLot() && StringUtils.isNotEmpty(deleteLot.getNumLot());
        TypedQuery<TWarehouse> typedQuery = getEmg().createQuery(
                "SELECT o FROM TWarehouse o WHERE o.strREFLIVRAISON =?1 AND o.lgFAMILLEID.lgFAMILLEID=?2"
                        + " AND o.lgGROSSISTEID.lgGROSSISTEID=?3" + (unLot ? " AND o.intNUMLOT=?4" : ""),
                TWarehouse.class);
        typedQuery.setParameter(1, deleteLot.getRefBon());
        typedQuery.setParameter(2, deleteLot.getIdProduit());
        typedQuery.setParameter(3, grossisteId);
        if (unLot) {
            typedQuery.setParameter(4, deleteLot.getNumLot());
        }
        return typedQuery.getResultList();
    }

    private TParameters getParamettre(String key) {
        try {
            return getEmg().find(TParameters.class, key);
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public JSONObject addLot(AddLot lot) {
        TUser tUser = this.sessionHelperService.getCurrentUser();
        TBonLivraisonDetail bonLivraisonDetail = getEmg().find(TBonLivraisonDetail.class, lot.getIdBonDetail());
        TBonLivraison bonLivraison = bonLivraisonDetail.getLgBONLIVRAISONID();
        /*
         * D18 (reception mobile) : une boite dont le numero de serie DataMatrix a deja ete scanne est refusee. Sans
         * serie, rien ne change.
         */
        String serie = StringUtils.trimToNull(lot.getSerie());
        String gtin = null;
        if (serie != null) {
            TFamille produit = bonLivraisonDetail.getLgFAMILLEID();
            gtin = StringUtils.left(StringUtils.defaultIfBlank(StringUtils.trimToNull(lot.getGtin()),
                    StringUtils.defaultIfBlank(produit.getIntEAN13(), produit.getIntCIP())), 20);
            serie = StringUtils.left(serie, 40);
            if (!getEmg().createNativeQuery("SELECT 1 FROM t_serie_consommee WHERE gtin = ?1 AND serie = ?2")
                    .setParameter(1, gtin).setParameter(2, serie).getResultList().isEmpty()) {
                return new JSONObject().put("success", false).put("code", "SERIE_DEJA_CONSOMMEE").put("msg",
                        "Boîte déjà scannée");
            }
        }
        JSONObject r = ajouterLot(lot, tUser, bonLivraisonDetail, bonLivraison);
        if (serie != null && r.optBoolean("success", false) && getEmg().createNativeQuery(
                "INSERT IGNORE INTO t_serie_consommee (gtin, serie, lg_BON_LIVRAISON_DETAIL, lg_USER_ID, created_at)"
                        + " VALUES (?1, ?2, ?3, ?4, NOW())")
                .setParameter(1, gtin).setParameter(2, serie).setParameter(3, lot.getIdBonDetail())
                .setParameter(4, tUser == null ? null : tUser.getLgUSERID()).executeUpdate() == 0) {
            // meme boite scannee au meme instant sur un autre terminal : ce lot-ci est annule
            throw new rest.service.RefusMetier("Boîte déjà scannée");
        }
        return r;
    }

    private JSONObject ajouterLot(AddLot lot, TUser tUser, TBonLivraisonDetail bonLivraisonDetail,
            TBonLivraison bonLivraison) {

        if (!lot.isDirectImport()) {
            return addNewLot(lot, bonLivraisonDetail, tUser, bonLivraison, false);
        } else {
            Optional<TLot> enOptionl = getLotByProduitIdAndBon(bonLivraisonDetail.getLgFAMILLEID().getLgFAMILLEID(),
                    bonLivraison);
            if (enOptionl.isPresent()) {
                addFreeQty(enOptionl.get(), lot, bonLivraisonDetail, bonLivraison.getStrREFLIVRAISON());
            } else {
                return addNewLot(lot, bonLivraisonDetail, tUser, bonLivraison, false);
            }

        }

        return new JSONObject().put("success", true);
    }

    private JSONObject addNewLot(AddLot lot, TBonLivraisonDetail bonLivraisonDetai, TUser tUser,
            TBonLivraison bonLivraison, boolean isFreeQty) {

        TFamille famille = bonLivraisonDetai.getLgFAMILLEID();
        TOrder order = bonLivraison.getLgORDERID();
        TGrossiste grossiste = order.getLgGROSSISTEID();
        /*
         * audit 06, EN-05 : seules les quantites payantes se comparent a la quantite commandee ; les UG d'un lot deja
         * saisi ne comptent plus (avant : une livraison avec UG passait ou non selon le lot qui portait les UG).
         */
        int qty = getQtyLot(famille.getLgFAMILLEID(), bonLivraison.getStrREFLIVRAISON(), grossiste.getLgGROSSISTEID())
                + lot.getQty();
        if (bonLivraisonDetai.getIntQTECMDE() < qty && !isFreeQty) {
            return new JSONObject().put("msg", "La quantité réçue est supérieure à la quantité commantée.")
                    .put("success", false);

        }
        TTypeetiquette tTypeetiquette = getEmg().find(TTypeetiquette.class, Constant.DEFAUL_TYPEETIQUETTE);

        TLot oTLot = new TLot();
        oTLot.setLgTYPEETIQUETTEID(tTypeetiquette);

        oTLot.setLgLOTID(new KeyUtilGen().getComplexId());
        oTLot.setLgUSERID(tUser);
        oTLot.setStrSTATUT(Constant.STATUT_ENABLE);
        oTLot.setLgFAMILLEID(famille);
        oTLot.setIntNUMBER(lot.getQty() + lot.getFreeQty());
        if (isFreeQty) {
            oTLot.setIntNUMBER(bonLivraisonDetai.getIntQTERECUE() + lot.getFreeQty());
        }
        if (StringUtils.isNotEmpty(lot.getDatePeremption())) {
            Date dtPEREMPTION = java.sql.Date.valueOf(lot.getDatePeremption());
            oTLot.setDtPEREMPTION(dtPEREMPTION);
            LocalDate tonow = LocalDate.now();
            LocalDate dtpremption = LocalDate.parse(lot.getDatePeremption());
            if (dtpremption.isBefore(tonow) || dtpremption.isEqual(tonow)) {
                oTLot.setStrSTATUT(Constant.STATUT_PERIME);
            } else {
                TParameters parameters = getParamettre(Constant.KEY_MONTH_PERIME);
                int nbr = 0;
                if (parameters != null) {
                    nbr = Integer.parseInt(parameters.getStrVALUE());
                }
                LocalDate peremption = tonow.plusMonths(nbr);
                if (dtpremption.isBefore(peremption) || dtpremption.isEqual(peremption)) {
                    oTLot.setStrSTATUT(Constant.STATUT_ENCOURS_PEREMPTION);
                }

            }

        }
        if (StringUtils.isNotEmpty(lot.getDateUsine())) {
            LocalDate dtSORTIEUSINE = LocalDate.parse(lot.getDateUsine());
            oTLot.setDtSORTIEUSINE(java.sql.Date.valueOf(dtSORTIEUSINE));
        }
        oTLot.setStrREFLIVRAISON(bonLivraison.getStrREFLIVRAISON());
        oTLot.setLgGROSSISTEID(grossiste);
        oTLot.setDtCREATED(new Date());
        oTLot.setDtUPDATED(oTLot.getDtCREATED());
        oTLot.setStrREFORDER(order.getStrREFORDER());
        oTLot.setIntNUMLOT(lot.getNumLot());
        oTLot.setIntNUMBERGRATUIT(lot.getFreeQty());
        oTLot.setIntQTYVENDUE(0);
        getEmg().persist(oTLot);
        updateTBonLivraisonDetailFromBonLivraison(bonLivraisonDetai, lot.getFreeQty(), lot.getFreeQty());
        addWarehouse(bonLivraisonDetai, oTLot, lot);
        return new JSONObject().put("success", true);
    }

    private void addFreeQty(TLot entityLot, AddLot lot, TBonLivraisonDetail bonLivraisonDetail, String bonNum) {

        String famille = bonLivraisonDetail.getLgFAMILLEID().getLgFAMILLEID();

        if (StringUtils.isNotEmpty(lot.getNumLot())) {
            entityLot.setIntNUMLOT(lot.getNumLot());
        }
        entityLot.setIntNUMBER((Objects.requireNonNullElse(entityLot.getIntNUMBER(), 0)
                - Objects.requireNonNullElse(entityLot.getIntNUMBERGRATUIT(), 0)) + lot.getFreeQty());
        entityLot.setIntNUMBERGRATUIT(lot.getFreeQty());
        entityLot.setDtUPDATED(new Date());
        if (StringUtils.isNoneBlank(lot.getDatePeremption())) {
            Date dtPEREMPTION = java.sql.Date.valueOf(lot.getDatePeremption());
            entityLot.setDtPEREMPTION(dtPEREMPTION);
        }

        bonLivraisonDetail.setIntQTERECUE(
                (bonLivraisonDetail.getIntQTERECUE() - bonLivraisonDetail.getIntQTEUG()) + lot.getFreeQty());
        bonLivraisonDetail.setIntQTEUG(lot.getFreeQty());
        bonLivraisonDetail.setDtUPDATED(new Date());
        getEmg().merge(bonLivraisonDetail);
        getEmg().merge(entityLot);
        TWarehouse tWarehouse = getOneByProduitIdAndBon(famille, bonNum);
        tWarehouse.setIntNUMBERGRATUIT(lot.getFreeQty());
        tWarehouse.setIntNUMBER(bonLivraisonDetail.getIntQTERECUE());
        tWarehouse.setDtUPDATED(new Date());
        getEmg().merge(tWarehouse);

    }

    private void updateTBonLivraisonDetailFromBonLivraison(TBonLivraisonDetail bonLivraisonDetai, int qteLivree,
            int freeQty) {

        bonLivraisonDetai.setIntQTERECUE(bonLivraisonDetai.getIntQTERECUE() + qteLivree);
        bonLivraisonDetai.setIntQTEMANQUANT(bonLivraisonDetai.getIntQTEMANQUANT() - (qteLivree - freeQty));
        bonLivraisonDetai.setIntQTEUG(bonLivraisonDetai.getIntQTEUG() + freeQty);
        bonLivraisonDetai.setDtUPDATED(new Date());
        getEmg().merge(bonLivraisonDetai);

    }

    private int getQtyLot(String idProduit, String refBon, String grossisteId) {
        try {

            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TLot> root = cq.from(TLot.class);
            Join<TLot, TFamille> or = root.join("lgFAMILLEID", JoinType.INNER);
            Predicate criteria = cb.conjunction();
            criteria = cb.and(criteria, cb.equal(or.get(TFamille_.lgFAMILLEID), idProduit));
            criteria = cb.and(criteria, cb.equal(root.get(TLot_.strREFLIVRAISON), refBon));
            criteria = cb.and(criteria,
                    cb.equal(root.get(TLot_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID), grossisteId));
            criteria = cb.and(criteria, cb.or(cb.isNull(root.get(TLot_.strSTATUT)),
                    cb.notEqual(root.get(TLot_.strSTATUT), LotsBonLivraison.HORS_SERVICE)));
            /* quantites payantes : lot moins ses UG (audit 06, EN-05) */
            cq.select(cb.sumAsLong(cb.diff(cb.coalesce(root.get(TLot_.intNUMBER), 0),
                    cb.coalesce(root.get(TLot_.intNUMBERGRATUIT), 0))));
            cq.where(criteria);
            Query q = em.createQuery(cq);
            Long somme = (Long) q.getSingleResult();
            return somme == null ? 0 : somme.intValue();

        } catch (Exception e) {
            return 0;
        }
    }

    /** Lots d'un BL annule exclus (voir LotsBonLivraison). */
    private static final String ACTIF = " AND (o.strSTATUT IS NULL OR o.strSTATUT <> '" + LotsBonLivraison.HORS_SERVICE
            + "')";

    /* audit 06, EN-02 : lot de CE BL (numero et grossiste) */
    private Optional<TLot> getLotByProduitIdAndBon(String produitId, TBonLivraison bon) {
        try {
            TypedQuery<TLot> q = em
                    .createQuery("SELECT o FROM TLot o WHERE o.lgFAMILLEID.lgFAMILLEID=?1 AND o.strREFLIVRAISON=?2"
                            + " AND o.lgGROSSISTEID.lgGROSSISTEID=?3" + ACTIF, TLot.class);
            q.setParameter(1, produitId);
            q.setParameter(2, bon.getStrREFLIVRAISON());
            q.setParameter(3, bon.getLgORDERID().getLgGROSSISTEID().getLgGROSSISTEID());
            q.setMaxResults(1);
            return Optional.ofNullable(q.getSingleResult());
        } catch (Exception e) {
            return Optional.empty();
        }

    }

    private TWarehouse getOneByProduitIdAndBon(String produitId, String bonNum) {
        TypedQuery<TWarehouse> q = em.createQuery(
                "SELECT o FROM TWarehouse o WHERE o.lgFAMILLEID.lgFAMILLEID=?1 AND o.strREFLIVRAISON=?2",
                TWarehouse.class);
        q.setParameter(1, produitId);
        q.setParameter(2, bonNum);
        q.setMaxResults(1);
        return q.getSingleResult();
    }

    private void addWarehouse(TBonLivraisonDetail bonLivraisonDetail, TLot lot, AddLot lotDto) {

        Date now = new Date();
        TWarehouse oTWarehouse = new TWarehouse();
        oTWarehouse.setLgWAREHOUSEID(new KeyUtilGen().getComplexId());
        oTWarehouse.setLgUSERID(lot.getLgUSERID());
        oTWarehouse.setLgFAMILLEID(lot.getLgFAMILLEID());
        oTWarehouse.setIntNUMBER(bonLivraisonDetail.getIntQTERECUE());
        oTWarehouse.setDtPEREMPTION(lot.getDtPEREMPTION());
        oTWarehouse.setDtSORTIEUSINE(lot.getDtSORTIEUSINE());
        oTWarehouse.setStrREFLIVRAISON(lot.getStrREFLIVRAISON());
        oTWarehouse.setLgGROSSISTEID(lot.getLgGROSSISTEID());
        oTWarehouse.setStrREFORDER(lot.getStrREFORDER());
        oTWarehouse.setDtCREATED(now);
        oTWarehouse.setDtUPDATED(now);
        oTWarehouse.setIntNUMLOT(lot.getIntNUMLOT());
        oTWarehouse.setIntNUMBERGRATUIT(lotDto.getFreeQty());
        oTWarehouse.setStrSTATUT(Constant.STATUT_ENABLE);
        oTWarehouse.setLgTYPEETIQUETTEID(lot.getLgTYPEETIQUETTEID());
        TEtiquette oTEtiquette = createEtiquetteBis(bonLivraisonDetail, oTWarehouse,
                String.valueOf(oTWarehouse.getIntNUMBER()));
        oTWarehouse.setStrCODEETIQUETTE(oTEtiquette.getStrCODE());
        em.persist(oTWarehouse);

    }

    public TEtiquette createEtiquette(TWarehouse oTWarehouse, String code, String etiqueteName, String qty) {

        TEtiquette oTEtiquette = new TEtiquette();
        oTEtiquette.setLgETIQUETTEID(new KeyUtilGen().getComplexId());
        oTEtiquette.setStrCODE(code);
        oTEtiquette.setStrNAME(etiqueteName);
        oTEtiquette.setDtPEROMPTION(oTWarehouse.getDtPEREMPTION());
        oTEtiquette.setLgFAMILLEID(oTWarehouse.getLgFAMILLEID());
        oTEtiquette.setStrSTATUT(Constant.STATUT_ENABLE);
        oTEtiquette.setDtCREATED(new Date());
        oTEtiquette.setIntNUMBER(qty);
        oTEtiquette.setLgTYPEETIQUETTEID(oTWarehouse.getLgTYPEETIQUETTEID());
        oTEtiquette.setLgEMPLACEMENTID(this.sessionHelperService.getCurrentUser().getLgEMPLACEMENTID());
        em.persist(oTEtiquette);

        return oTEtiquette;
    }

    public TEtiquette createEtiquetteBis(TBonLivraisonDetail bonLivraisonDetail, TWarehouse warehouse, String qty) {

        String result;
        TFamille famille = warehouse.getLgFAMILLEID();

        String typeEtiquetteName = warehouse.getLgTYPEETIQUETTEID().getStrNAME();
        if (typeEtiquetteName.equalsIgnoreCase("CIP")) {
            result = famille.getIntCIP();
        } else if (typeEtiquetteName.equalsIgnoreCase("CIP_PRIX")) {
            result = new KeyUtilGen().getShortId(4) + "-" + famille.getIntCIP() + "-"
                    + bonLivraisonDetail.getIntPRIXVENTE();
        } else if (typeEtiquetteName.equalsIgnoreCase("CIP_DESIGNATION")) {
            result = new KeyUtilGen().getShortId(4) + "-" + famille.getIntCIP() + "-" + famille.getStrNAME();
        } else if (typeEtiquetteName.equalsIgnoreCase("CIP_PRIX_DESIGNATION")) {
            result = new KeyUtilGen().getShortId(4) + "-" + famille.getIntCIP() + "-"
                    + bonLivraisonDetail.getIntPRIXVENTE() + "-" + famille.getStrNAME();
        } else if (typeEtiquetteName.equalsIgnoreCase("POSITION")) {
            result = new KeyUtilGen().getShortId(4) + "-" + famille.getLgZONEGEOID().getStrLIBELLEE();
        } else {
            result = new KeyUtilGen().getShortId(4) + "-" + famille.getIntCIP() + "-"
                    + bonLivraisonDetail.getIntPRIXVENTE() + "-" + famille.getStrNAME();
        }
        return createEtiquette(warehouse, result, typeEtiquetteName, qty);

    }

    private List<Predicate> getListBonsDetailsByPredictes(CriteriaBuilder cb, Root<TBonLivraisonDetail> root,
            String produitId, String search, String dtStart, String dtEnd, String grossisteId) {

        List<Predicate> predicate = new ArrayList<>();
        predicate.add(cb.equal(root.get(TBonLivraisonDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEID), produitId));
        predicate.add(cb.equal(root.get(TBonLivraisonDetail_.lgBONLIVRAISONID).get(TBonLivraison_.strSTATUT),
                Constant.STATUT_IS_CLOSED));
        if (StringUtils.isNotEmpty(grossisteId)) {
            predicate.add(
                    cb.equal(root.get(TBonLivraisonDetail_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID), grossisteId));
        }
        if (StringUtils.isNotEmpty(search)) {
            predicate.add(cb.like(root.get(TBonLivraisonDetail_.lgBONLIVRAISONID).get(TBonLivraison_.strREFLIVRAISON),
                    search + "%"));
        }
        if (StringUtils.isEmpty(dtStart)) {
            dtStart = LocalDate.now().toString();
        }
        if (StringUtils.isEmpty(dtEnd)) {
            dtEnd = LocalDate.now().toString();
        }

        predicate.add(cb.between(
                cb.function("DATE", Date.class,
                        root.get(TBonLivraisonDetail_.lgBONLIVRAISONID).get(TBonLivraison_.dtUPDATED)),
                java.sql.Date.valueOf(dtStart), java.sql.Date.valueOf(dtEnd)));
        return predicate;
    }

    private long getListBonsDetailsByProduitsCount(String produitId, String search, String dtStart, String dtEnd,
            String grossisteId) {
        try {

            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TBonLivraisonDetail> root = cq.from(TBonLivraisonDetail.class);
            cq.select(cb.count(root));
            List<Predicate> predicates = getListBonsDetailsByPredictes(cb, root, produitId, search, dtStart, dtEnd,
                    grossisteId);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<Long> q = getEmg().createQuery(cq);

            return q.getSingleResult().intValue();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    private List<TBonLivraisonDetail> getListBonsDetailsByProduits(String produitId, String search, String dtStart,
            String dtEnd, String grossisteId) {
        try {

            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<TBonLivraisonDetail> cq = cb.createQuery(TBonLivraisonDetail.class);
            Root<TBonLivraisonDetail> root = cq.from(TBonLivraisonDetail.class);
            cq.select(root);
            List<Predicate> predicates = getListBonsDetailsByPredictes(cb, root, produitId, search, dtStart, dtEnd,
                    grossisteId);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TBonLivraisonDetail> q = getEmg().createQuery(cq);

            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return List.of();
        }
    }

    private JSONArray buildBonsDetailsByProduits(List<TBonLivraisonDetail> bonLivraisonDetails) {
        JSONArray array = new JSONArray();
        bonLivraisonDetails.forEach(t -> {

            JSONObject json = new JSONObject();

            json.put("dt_PEREMPTION", DateUtil.convertDateToDD_MM_YYYY(t.getLgBONLIVRAISONID().getDtDATELIVRAISON()));
            json.put("int_NUM_LOT", t.getLgBONLIVRAISONID().getStrREFLIVRAISON());
            json.put("lg_GROSSISTE_ID", t.getLgGROSSISTEID().getStrLIBELLE());
            json.put("int_NUMBER", t.getIntQTECMDE());
            json.put("lg_FAMILLE_ID", t.getLgFAMILLEID().getLgFAMILLEID());
            json.put("str_NAME", t.getLgFAMILLEID().getStrDESCRIPTION());
            json.put("lg_ZONE_GEO_ID", t.getLgFAMILLEID().getLgZONEGEOID().getStrLIBELLEE());
            json.put("int_CIP", t.getLgFAMILLEID().getIntCIP());
            json.put("int_STOCK_REAPROVISONEMENT", t.getIntQTERECUE());
            json.put("int_VALUE1", t.getIntQTEUG());
            json.put("int_VALUE2", NumberUtils.formatIntToString(t.getIntPAF()));
            json.put("dt_ENTREE", DateUtil.convertDateToDD_MM_YYYY_HH_mm(t.getLgBONLIVRAISONID().getDtUPDATED()));
            array.put(json);
        });
        return array;

    }

    @Override
    public JSONObject getListBonsDetailsByProduits(String produitId, String search, String dtStart, String dtEnd,
            int start, int limit, String grossisteId) {
        long total = getListBonsDetailsByProduitsCount(produitId, search, dtStart, dtEnd, grossisteId);
        return new JSONObject().put("total", total).put("data", buildBonsDetailsByProduits(
                getListBonsDetailsByProduits(produitId, search, dtStart, dtEnd, grossisteId)));
    }

    @Override
    public JSONObject produitReapproInfos(String produitId, String empl) {
        JSONObject o = new JSONObject();
        try {
            java.time.LocalDate first = java.time.LocalDate.now().withDayOfMonth(1);
            java.util.Date startD = java.sql.Timestamp.valueOf(first.atStartOfDay());
            java.util.Date endD = java.sql.Timestamp.valueOf(first.plusMonths(1).atStartOfDay());

            // Frequence d'achat (nb de BL distincts) + quantite totale entree, mois courant
            Object[] agg = (Object[]) getEmg().createQuery(
                    "SELECT COUNT(DISTINCT bld.lgBONLIVRAISONID.lgBONLIVRAISONID), COALESCE(SUM(bld.intQTERECUE),0) "
                            + "FROM TBonLivraisonDetail bld WHERE bld.lgFAMILLEID.lgFAMILLEID = :id "
                            + "AND bld.lgBONLIVRAISONID.strSTATUT = 'is_Closed' "
                            + "AND bld.lgBONLIVRAISONID.dtUPDATED >= :start AND bld.lgBONLIVRAISONID.dtUPDATED < :end")
                    .setParameter("id", produitId)
                    .setParameter("start", startD, javax.persistence.TemporalType.TIMESTAMP)
                    .setParameter("end", endD, javax.persistence.TemporalType.TIMESTAMP).getSingleResult();
            long freq = (agg != null && agg[0] != null) ? ((Number) agg[0]).longValue() : 0;
            long qteMois = (agg != null && agg[1] != null) ? ((Number) agg[1]).longValue() : 0;

            // Moyenne d'achat des 3 derniers mois FERMES : somme des quantites recues / 3
            java.util.Date start3D = java.sql.Timestamp.valueOf(first.minusMonths(3).atStartOfDay());
            Object s3 = getEmg()
                    .createQuery("SELECT COALESCE(SUM(bld.intQTERECUE),0) FROM TBonLivraisonDetail bld "
                            + "WHERE bld.lgFAMILLEID.lgFAMILLEID = :id "
                            + "AND bld.lgBONLIVRAISONID.strSTATUT = 'is_Closed' "
                            + "AND bld.lgBONLIVRAISONID.dtUPDATED >= :start AND bld.lgBONLIVRAISONID.dtUPDATED < :end")
                    .setParameter("id", produitId)
                    .setParameter("start", start3D, javax.persistence.TemporalType.TIMESTAMP)
                    .setParameter("end", startD, javax.persistence.TemporalType.TIMESTAMP).getSingleResult();
            long achat3Mois = (s3 != null) ? ((Number) s3).longValue() : 0;
            double moyenneAchat3Mois = achat3Mois / 3.0;

            // Derniere entree (date + quantite recue)
            String derniereDate = "";
            long derniereQte = 0;
            // Retours du 10/10 : BL entres en stock seulement ; date de mise en stock (mouvement d'entree de la
            // ligne, a defaut cloture du BL), comme la « Dern. entrée » de la fiche article.
            List<Object[]> last = getEmg().createNativeQuery("SELECT x.entree, x.qte FROM ("
                    + "SELECT IFNULL((SELECT MAX(h.createdAt) FROM hmvtproduit h WHERE h.pkey = bld.lg_BON_LIVRAISON_DETAIL "
                    + "AND h.typeMvt = '01'), bl.dt_UPDATED) AS entree, bld.int_QTE_RECUE AS qte "
                    + "FROM t_bon_livraison_detail bld "
                    + "INNER JOIN t_bon_livraison bl ON bl.lg_BON_LIVRAISON_ID = bld.lg_BON_LIVRAISON_ID "
                    + "WHERE bld.lg_FAMILLE_ID = ?1 AND bl.str_STATUT = 'is_Closed') x "
                    + "WHERE x.entree IS NOT NULL ORDER BY x.entree DESC").setParameter(1, produitId).setMaxResults(1)
                    .getResultList();
            if (!last.isEmpty()) {
                Object[] r = last.get(0);
                if (r[0] != null) {
                    derniereDate = DateUtil.convertDateToDD_MM_YYYY_HH_mm((java.util.Date) r[0]);
                }
                if (r[1] != null) {
                    derniereQte = ((Number) r[1]).longValue();
                }
            }

            // Stock reserve (type stock '2') pour l'emplacement courant
            int stockReserve = 0;
            try {
                Query qr = getEmg().createNativeQuery("SELECT tsf.int_NUMBER FROM t_type_stock_famille tsf "
                        + "WHERE tsf.lg_TYPE_STOCK_ID='2' AND tsf.lg_FAMILLE_ID=?1 AND tsf.lg_EMPLACEMENT_ID=?2");
                qr.setParameter(1, produitId).setParameter(2, empl != null ? empl : "");
                qr.setMaxResults(1);
                Object rr = qr.getSingleResult();
                if (rr != null) {
                    stockReserve = ((Number) rr).intValue();
                }
            } catch (Exception ex) {
                stockReserve = 0;
            }

            double moyenneAchat = (freq > 0) ? ((double) qteMois / freq) : 0d;
            /*
             * Plan du 08/11, point 11.6 : VMJ = la meme que la fenetre Prevision (prevu du mois / 30, table
             * t_prevision_produit) ; couverture = (rayon + reserve) / VMJ, en jours, -1 si rien ne se vend.
             */
            int stockRayon = 0;
            Double vmj = null;
            try {
                List<Object[]> pr = getEmg().createNativeQuery("SELECT"
                        + " (SELECT COALESCE(SUM(s.int_NUMBER_AVAILABLE), 0) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = ?1"
                        + "   AND s.lg_EMPLACEMENT_ID = ?2),"
                        + " (SELECT p.prevu_mois FROM t_prevision_produit p WHERE p.lg_FAMILLE_ID = ?1 AND p.lg_EMPLACEMENT_ID = ?2)")
                        .setParameter(1, produitId).setParameter(2, empl != null ? empl : "").getResultList();
                if (!pr.isEmpty()) {
                    stockRayon = pr.get(0)[0] == null ? 0 : ((Number) pr.get(0)[0]).intValue();
                    vmj = pr.get(0)[1] == null ? null : ((Number) pr.get(0)[1]).doubleValue() / 30.0;
                }
            } catch (Exception ex) {
                LOG.log(Level.WARNING, "produitReapproInfos : VMJ", ex);
            }
            o.put("stockRayon", stockRayon).put("vmj", vmj == null ? JSONObject.NULL : vmjAffichee(vmj))
                    .put("couvertureJours", couvertureReappro(stockRayon, stockReserve, vmj));
            o.put("derniereEntreeDate", derniereDate).put("derniereEntreeQte", derniereQte)
                    .put("frequenceAchatMois", freq).put("qteEntreeMois", qteMois).put("stockReserve", stockReserve)
                    .put("moyenneAchatMois", moyenneAchat).put("moyenneAchat3Mois", moyenneAchat3Mois);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "produitReapproInfos", e);
        }
        return o;
    }

    /** Plan du 08/11, point 11.6 : VMJ a deux decimales, comme la fenetre Prevision (calcul.parJour). */
    static double vmjAffichee(double vmj) {
        return Math.round(vmj * 100) / 100.0;
    }

    /**
     * Plan du 08/11, point 11.6 : couverture en jours = (rayon + reserve) / VMJ ; -1 sans vente, null sans prevision.
     */
    static Integer couvertureReappro(int rayon, int reserve, Double vmj) {
        if (vmj == null) {
            return null;
        }
        return rest.service.impl.prevision.Recommandation.couverture(Math.max(0, rayon) + Math.max(0, reserve), 0, vmj);
    }

    @Override
    public JSONObject addFreeQty(AddLot lot) {
        if (lot.getFreeQty() < 0) {
            return new JSONObject().put("success", false);
        }
        TUser tUser = this.sessionHelperService.getCurrentUser();
        TBonLivraisonDetail bonLivraisonDetail = getEmg().find(TBonLivraisonDetail.class, lot.getIdBonDetail());
        TBonLivraison bonLivraison = bonLivraisonDetail.getLgBONLIVRAISONID();
        Optional<TLot> enOptionl = getLotByProduitIdAndBon(bonLivraisonDetail.getLgFAMILLEID().getLgFAMILLEID(),
                bonLivraison);
        if (enOptionl.isPresent()) {
            addFreeQty(enOptionl.get(), lot, bonLivraisonDetail, bonLivraison.getStrREFLIVRAISON());
        } else {
            return addNewLot(lot, bonLivraisonDetail, tUser, bonLivraison, true);
        }
        return new JSONObject().put("success", true);
    }

    @Override
    public List<TBonLivraisonDetail> getBonItems(String bonId) {
        TypedQuery<TBonLivraisonDetail> q = em.createQuery(
                "SELECT o FROM  TBonLivraisonDetail o where o.lgBONLIVRAISONID.lgBONLIVRAISONID=?1",
                TBonLivraisonDetail.class);
        q.setParameter(1, bonId);
        return q.getResultList();
    }

    @Override
    public void addCheckedQuantity(AddCheckedQuantity addCheckedQuantity) {
        TOrderDetail orderDetail = getEmg().find(TOrderDetail.class, addCheckedQuantity.getId());
        orderDetail.setChecked(true);
        orderDetail.setCheckedQuantity(addCheckedQuantity.getCheckedQuantity());
        getEmg().merge(orderDetail);

    }

    @Override
    public void addBonItemCheckedQuantity(AddCheckedQuantity addCheckedQuantity) {
        addBonItemCheckedQuantity(addCheckedQuantity, null);
    }

    /** Retours du 10/10 (Q11) : en plus, qui a controle la ligne et quand (application mobile ou ecran). */
    @Override
    public void addBonItemCheckedQuantity(AddCheckedQuantity addCheckedQuantity, String userId) {
        TBonLivraisonDetail bonLivraisonDetail = getEmg().find(TBonLivraisonDetail.class, addCheckedQuantity.getId());
        bonLivraisonDetail.setChecked(true);
        bonLivraisonDetail.setCheckedQuantity(addCheckedQuantity.getCheckedQuantity());
        getEmg().merge(bonLivraisonDetail);
        getEmg().flush();
        getEmg().createNativeQuery("UPDATE t_bon_livraison_detail SET dt_CONTROLE = NOW(), lg_CONTROLE_USER = ?1"
                + " WHERE lg_BON_LIVRAISON_DETAIL = ?2").setParameter(1, userId)
                .setParameter(2, addCheckedQuantity.getId()).executeUpdate();
    }

    /** Retours du 08/10 : dernier envoi PharmaML de la commande (liste des commandes). */
    @SuppressWarnings("unchecked")
    private void envoiPharmaMl(CommandeDTO commande) {
        try {
            String[] e = StatutEnvoiPharmaMl.dernierEnvoi(getEmg(), commande.getLgORDERID());
            if (e != null) {
                commande.setEnvoiPharmaMl(e[0], e[1], e[2]);
                /* retours du 08/10 (7) : equivalents proposes par le grossiste, en attente de decision */
                commande.setPropositionsADecider(
                        PharmaMlServiceImpl.propositionsADecider(getEmg(), commande.getLgORDERID()));
                /* retours du 08/10 (10) : dernier avancement connu (tableau 11) */
                org.json.JSONObject a = PharmaMlServiceImpl.avancement(getEmg(), commande.getLgORDERID());
                commande.setAvancement(a.optString("etat"), a.optString("libelle"), a.optString("dateLivraison"),
                        a.optInt("annulees"), a.optString("date"));
            }
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "statut d''envoi PharmaML : {0}", e.getMessage());
        }
    }

    private StatutTraitement getCommandStatut(String id) {
        Query q = getEmg().createNativeQuery(
                "SELECT SUM(CASE WHEN d.checked THEN 1 ELSE 0 END) AS checkedCount,SUM(CASE WHEN d.checked IS FALSE THEN 1 ELSE 0 END) AS uncheckedCount FROM t_order_detail d WHERE  d.lg_ORDER_ID=?1");
        q.setParameter(1, id);

        Object[] result = (Object[]) q.getSingleResult();

        return getStatutTraitement(result);
    }

    /**
     * Avancement du pointage a partir des deux comptages.
     *
     * <p>
     * Les SUM sont lus sans supposer qu'ils rendent un nombre : sur un dossier sans aucune ligne, le SGBD rend NULL et
     * la lecture directe faisait echouer tout l'ecran. L'officine a 500 commandes sans ligne de detail au journal du
     * support ; c'est exactement ce cas.
     * </p>
     */
    private StatutTraitement getStatutTraitement(Object[] result) {
        return statutTraitement(entier(result[0]), entier(result[1]));
    }

    static StatutTraitement statutTraitement(int pointees, int nonPointees) {
        if (nonPointees == 0) {
            return StatutTraitement.TERMINE;
        }
        if (pointees == 0) {
            return StatutTraitement.A_FAIRE;
        }
        return StatutTraitement.EN_COURS;
    }

    @Override
    public JSONObject cloneSuggestionOrder(String suggestionId, TUser user) throws JSONException {
        JSONObject json = new JSONObject();

        try {
            TSuggestionOrder sourceSuggestion = this.em.find(TSuggestionOrder.class, suggestionId);

            if (sourceSuggestion == null) {
                return json.put("success", false).put("msg", "La suggestion à cloner est introuvable");
            }

            TGrossiste grossiste = sourceSuggestion.getLgGROSSISTEID();

            if (grossiste == null) {
                return json.put("success", false).put("msg",
                        "Impossible de cloner cette suggestion : grossiste introuvable");
            }

            Collection<TSuggestionOrderDetails> sourceDetails = sourceSuggestion.getTSuggestionOrderDetailsCollection();

            if (sourceDetails == null || sourceDetails.isEmpty()) {
                return json.put("success", false).put("msg", "Impossible de cloner une suggestion sans produit");
            }

            KeyUtilGen keyUtilGen = new KeyUtilGen();

            TSuggestionOrder newSuggestion = new TSuggestionOrder(keyUtilGen.getComplexId());
            newSuggestion.setLgGROSSISTEID(grossiste);

            // Important : garder le même statut que la suggestion clonée
            newSuggestion.setStrSTATUT(sourceSuggestion.getStrSTATUT());

            // Important : renseigner la référence pour que la vue puisse l'afficher
            newSuggestion.setStrREF(sourceSuggestion.getStrREF());

            newSuggestion.setDtCREATED(new Date());
            newSuggestion.setDtUPDATED(newSuggestion.getDtCREATED());

            this.em.persist(newSuggestion);

            int montantAchat = 0;
            int nombreLignes = 0;
            int quantiteTotale = 0;

            for (TSuggestionOrderDetails sourceDetail : sourceDetails) {
                TSuggestionOrderDetails newDetail = new TSuggestionOrderDetails(keyUtilGen.getComplexId());

                int qte = Objects.requireNonNullElse(sourceDetail.getIntNUMBER(), 0);
                int paf = Objects.requireNonNullElse(sourceDetail.getIntPAFDETAIL(), 0);
                int prixVente = Objects.requireNonNullElse(sourceDetail.getIntPRICEDETAIL(), 0);

                newDetail.setLgSUGGESTIONORDERID(newSuggestion);
                newDetail.setLgFAMILLEID(sourceDetail.getLgFAMILLEID());
                newDetail.setLgGROSSISTEID(grossiste);

                newDetail.setIntNUMBER(qte);
                newDetail.setIntPAFDETAIL(paf);
                newDetail.setIntPRICEDETAIL(prixVente);

                // Important : garder le statut du détail source
                newDetail.setStrSTATUT(sourceDetail.getStrSTATUT());

                newDetail.setDtCREATED(newSuggestion.getDtCREATED());
                newDetail.setDtUPDATED(newSuggestion.getDtCREATED());

                this.em.persist(newDetail);

                montantAchat += qte * paf;
                quantiteTotale += qte;
                nombreLignes++;
            }

            /*
             * Codex 21/12 (contre-verification 2, point 3.8) : la copie d'une suggestion qui contient des lignes deja
             * commandees garde le meme garde-fou (commande en deux clics)
             */
            this.em.flush();
            SuggestionImpl.heriterDejaCommandee(this.em, suggestionId,
                    java.util.Collections.singletonList(newSuggestion.getLgSUGGESTIONORDERID()));

            JSONObject data = new JSONObject();
            data.put("lg_SUGGESTION_ORDER_ID", newSuggestion.getLgSUGGESTIONORDERID());
            data.put("str_REF", newSuggestion.getStrREF());
            data.put("str_STATUT", newSuggestion.getStrSTATUT());
            data.put("lg_GROSSISTE_ID", grossiste.getLgGROSSISTEID());
            data.put("str_GROSSISTE_LIBELLE", grossiste.getStrLIBELLE());
            data.put("int_PRICE", montantAchat);
            data.put("nbreLigne", nombreLignes);
            data.put("totalQty", quantiteTotale);

            return json.put("success", true).put("msg", "Suggestion clonée avec succès").put("data", data);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "cloneSuggestionOrder ===>> ", e);
            return json.put("success", false).put("msg", "Erreur lors du clonage de la suggestion");
        }
    }
}