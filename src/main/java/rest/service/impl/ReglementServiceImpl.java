/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.DelayedDTO;
import commonTasks.dto.Params;
import commonTasks.dto.ReglementCarnetDTO;
import dal.MotifReglement;
import dal.MvtTransaction;
import dal.Notification;
import dal.ReglementCarnet;
import dal.TClient;
import dal.TClient_;
import dal.TCompteClient;
import dal.TCompteClient_;
import dal.TDossierReglement;
import dal.TDossierReglementDetail;
import dal.TEmplacement_;
import dal.TModeReglement;
import dal.TMotifReglement;
import dal.TMvtCaisse;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClient;
import dal.TPreenregistrementCompteClient_;
import dal.TPreenregistrement_;
import dal.TReglement;
import dal.TResumeCaisse;
import dal.TTiersPayant;
import dal.TTypeMvtCaisse;
import dal.TTypeReglement;
import dal.TUser;
import dal.TUser_;
import dal.enumeration.CategoryTransaction;
import dal.enumeration.TypeLog;
import dal.enumeration.TypeNotification;
import dal.enumeration.TypeReglementCarnet;
import dal.enumeration.TypeTiersPayant;
import dal.enumeration.TypeTransaction;
import java.text.SimpleDateFormat;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.LongAdder;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TemporalType;
import javax.persistence.Tuple;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import org.apache.commons.collections.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.LogService;
import rest.service.NotificationService;
import rest.service.ReglementService;
import rest.service.SessionHelperService;
import rest.service.TransactionService;
import rest.service.dto.DossierReglementDTO;
import util.Constant;
import static util.Constant.MODE_ORANGE;
import util.DateCommonUtils;
import util.DateConverter;
import util.NotificationUtils;
import util.NumberUtils;

/**
 *
 * @author DICI
 */
@Stateless
public class ReglementServiceImpl implements ReglementService {

    private static final Logger LOG = Logger.getLogger(ReglementServiceImpl.class.getName());

    @EJB
    private TransactionService transactionService;
    @EJB
    private LogService logService;
    @EJB
    private NotificationService notificationService;
    @EJB
    private SessionHelperService sessionHelperService;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @Resource
    private SessionContext sessionContext;

    public EntityManager getEmg() {
        return em;
    }

    @Override
    public boolean checkCaisse(TUser ooTUser) {
        try {
            TypedQuery<TResumeCaisse> q = getEmg().createQuery(
                    "SELECT t FROM TResumeCaisse t WHERE t.lgUSERID.lgUSERID = ?1  AND t.strSTATUT = ?2 ",
                    TResumeCaisse.class);
            q.setParameter(1, ooTUser.getLgUSERID()).setParameter(2, DateConverter.STATUT_IS_IN_USE).setMaxResults(1);
            return (q.getSingleResult() != null);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return false;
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
    public JSONObject listeDifferesData(Params params, boolean pairclient) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            List<DelayedDTO> list = listeDifferes(params, pairclient);
            json.put("total", list.size()).put("data", new JSONArray(list));
        } catch (Exception e) {
        }
        return json;

    }

    Comparator<DelayedDTO> comparator = Comparator.comparing(DelayedDTO::getDate);

    private TPreenregistrementCompteClient findById(String id) {
        return getEmg().find(TPreenregistrementCompteClient.class, id);
    }

    private TClient findClientById(String id) {
        try {
            return getEmg().find(TClient.class, id);
        } catch (Exception e) {
            return null;
        }

    }

    @Override
    public List<DelayedDTO> listeDifferes(Params params, boolean pairclient) {
        try {
            params.setOperateur(this.sessionHelperService.getCurrentUser());
            EntityManager emg = this.getEmg();
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<TPreenregistrementCompteClient> cq = cb.createQuery(TPreenregistrementCompteClient.class);
            Root<TPreenregistrementCompteClient> root = cq.from(TPreenregistrementCompteClient.class);

            List<Predicate> predicates = new ArrayList<>();

            predicates.add(cb.equal(root.get(TPreenregistrementCompteClient_.strSTATUT), Constant.STATUT_IS_CLOSED));
            predicates.add(cb.isFalse(root.get(TPreenregistrementCompteClient_.lgPREENREGISTREMENTID)
                    .get(TPreenregistrement_.bISCANCEL)));
            predicates.add(cb.equal(
                    root.get(TPreenregistrementCompteClient_.lgUSERID).get(TUser_.lgEMPLACEMENTID)
                            .get(TEmplacement_.lgEMPLACEMENTID),
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID()));

            if (params.getDescription() != null) {
                var clientPath = root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID)
                        .get(TCompteClient_.lgCLIENTID);
                String pattern = params.getDescription() + "%";
                predicates.add(cb.or(cb.like(clientPath.get(TClient_.strFIRSTNAME), pattern),
                        cb.like(clientPath.get(TClient_.strLASTNAME), pattern),
                        cb.like(cb.concat(cb.concat(clientPath.get(TClient_.strFIRSTNAME), " "),
                                clientPath.get(TClient_.strLASTNAME)), pattern)));
            }

            // Le filtre par client s'applique indépendamment de pairclient
            if (params.getRef() != null) {
                predicates.add(cb.equal(root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID)
                        .get(TCompteClient_.lgCLIENTID).get(TClient_.lgCLIENTID), params.getRef()));
            }

            predicates.add(
                    cb.between(cb.function("DATE", Date.class, root.get(TPreenregistrementCompteClient_.dtUPDATED)),
                            java.sql.Date.valueOf(params.getDtStart()), java.sql.Date.valueOf(params.getDtEnd())));
            /*
             * retours du 07/10 : filtre reglé / non reglé / reglé partiellement ; par defaut, comme avant, les differes
             * non soldes (non regles et partiels)
             */
            var reste = root.get(TPreenregistrementCompteClient_.intPRICERESTE);
            var du = root.get(TPreenregistrementCompteClient_.intPRICE);
            String etat = params.getEtatDiffere() == null ? "" : params.getEtatDiffere().trim().toUpperCase();
            switch (etat) {
            case "NON_REGLES":
                predicates.add(cb.greaterThan(reste, 0));
                predicates.add(cb.greaterThanOrEqualTo(reste, du));
                break;
            case "PARTIELS":
                predicates.add(cb.greaterThan(reste, 0));
                predicates.add(cb.lessThan(reste, du));
                break;
            case "REGLES":
                predicates.add(cb.lessThanOrEqualTo(reste, 0));
                break;
            case "TOUS":
                break;
            default:
                predicates.add(cb.greaterThan(reste, 0));
            }

            cq.select(root).where(cb.and(predicates.toArray(Predicate[]::new)))
                    .orderBy(cb.asc(root.get(TPreenregistrementCompteClient_.dtUPDATED)));

            return emg.createQuery(cq).getResultList().stream().map(DelayedDTO::new).collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private TCompteClient getByClientId(String id) {
        TypedQuery<TCompteClient> q = getEmg()
                .createQuery("SELECT t FROM TCompteClient t WHERE t.lgCLIENTID.lgCLIENTID = ?1", TCompteClient.class)
                .setMaxResults(1).setParameter(1, id);
        return q.getSingleResult();
    }

    private TModeReglement findByIdMod(String id) {
        return getEmg().find(TModeReglement.class, id);
    }

    private TModeReglement findModeReglement(String idTypeRegl) {
        TModeReglement modeReglement;
        switch (idTypeRegl) {
        case "1":
        case "4":
            modeReglement = findByIdMod("1");
            break;
        case "2":
            modeReglement = findByIdMod("2");
            break;
        case "3":
            modeReglement = findByIdMod("5");
            break;
        case "6":
            modeReglement = findByIdMod("7");
            break;
        case "5":
            modeReglement = findByIdMod("6");
            break;
        case "7":
            modeReglement = findByIdMod(MODE_ORANGE);
            break;
        case "8":
            modeReglement = findByIdMod("8");
            break;
        case "9":
            modeReglement = findByIdMod("9");
            break;
        case "10":
            modeReglement = findByIdMod("11");
            break;
        default:
            modeReglement = findByIdMod(idTypeRegl);
            break;

        }
        return modeReglement;
    }

    private TMotifReglement findMotifReglement(String id) {
        return getEmg().find(TMotifReglement.class, id);
    }

    public TMvtCaisse mvtCaisse(TTypeMvtCaisse oTTypeMvtCaisse, TUser u, TModeReglement modeReglement,
            String strNUMCOMPTE, String strNUMPIECECOMPTABLE, TReglement reglement, int intAMOUNT, Date dtDATEMVT,
            String pKEY) {
        TMvtCaisse oTMvtCaisse = new TMvtCaisse();
        oTMvtCaisse.setLgMVTCAISSEID(UUID.randomUUID().toString());
        oTMvtCaisse.setLgTYPEMVTCAISSEID(oTTypeMvtCaisse);
        oTMvtCaisse.setLgMODEREGLEMENTID(modeReglement);
        oTMvtCaisse.setStrNUMCOMPTE(strNUMCOMPTE);
        oTMvtCaisse.setStrNUMPIECECOMPTABLE(strNUMPIECECOMPTABLE);
        oTMvtCaisse.setIntAMOUNT(Double.valueOf(intAMOUNT));
        oTMvtCaisse.setStrCOMMENTAIRE("");
        oTMvtCaisse.setStrSTATUT(Constant.STATUT_ENABLE);
        oTMvtCaisse.setDtDATEMVT(dtDATEMVT);
        oTMvtCaisse.setStrCREATEDBY(u);
        oTMvtCaisse.setDtCREATED(reglement.getDtCREATED());
        oTMvtCaisse.setPKey(pKEY);
        oTMvtCaisse.setDtUPDATED(reglement.getDtCREATED());
        oTMvtCaisse.setStrREFTICKET(DateConverter.getShortId(10));
        oTMvtCaisse.setLgUSERID(u.getLgUSERID());
        oTMvtCaisse.setBoolCHECKED(true);
        getEmg().persist(oTMvtCaisse);
        return oTMvtCaisse;
    }

    private TDossierReglementDetail createDossierReglementDetail(String ref, TDossierReglement dossierReglement,
            int montant) {
        TDossierReglementDetail dossierReglementDetail = new TDossierReglementDetail(UUID.randomUUID().toString());
        dossierReglementDetail.setDblAMOUNT(Double.valueOf(montant));
        dossierReglementDetail.setLgDOSSIERREGLEMENTID(dossierReglement);
        dossierReglementDetail.setDtCREATED(dossierReglement.getDtCREATED());
        dossierReglementDetail.setStrREF(ref);
        dossierReglementDetail.setDtUPDATED(dossierReglement.getDtCREATED());
        dossierReglementDetail.setStrSTATUT(DateConverter.STATUT_IS_CLOSED);
        getEmg().persist(dossierReglementDetail);
        return dossierReglementDetail;
    }

    private JSONObject reglerDiffereAllOld(ClotureVenteParams clotureVenteParams) throws JSONException {
        JSONObject json = new JSONObject();
        SimpleDateFormat dateFormat = new SimpleDateFormat("yyyy-MM-dd");
        try {

            if (checkCaisse(clotureVenteParams.getUserId())) {
                TTypeMvtCaisse oTTypeMvtCaisse = getEmg().find(TTypeMvtCaisse.class,
                        Constant.KEY_PARAM_MVT_REGLEMENT_DIFFERES);
                TCompteClient compteClient = getByClientId(clotureVenteParams.getClientId());
                List<TPreenregistrementCompteClient> listpreenregistrementCompteClient = getPreenregistrementCompteClients(
                        clotureVenteParams.getUserVendeurId(), clotureVenteParams.getCompteClientId(),
                        compteClient.getLgCOMPTECLIENTID());
                if (listpreenregistrementCompteClient.isEmpty()) {
                    return json.put("success", false).put("msg", "La lisse des vente est vide");
                }
                TModeReglement modeReglement = findModeReglement(clotureVenteParams.getTypeRegleId());
                TDossierReglement dossierReglement = createDossierReglements(clotureVenteParams.getClientId(),
                        clotureVenteParams.getUserId(), clotureVenteParams.getMontantPaye(), "DIFFERE",
                        dateFormat.parse(clotureVenteParams.getNatureVenteId()), clotureVenteParams.getTotalRecap(),
                        new Date());
                TReglement reglement = createTReglement(compteClient.getLgCOMPTECLIENTID(),
                        clotureVenteParams.getUserId(), dossierReglement.getLgDOSSIERREGLEMENTID(),
                        clotureVenteParams.getBanque(), clotureVenteParams.getLieux(), "", modeReglement,
                        clotureVenteParams.getMontantPaye(), clotureVenteParams.getNom(),
                        dateFormat.parse(clotureVenteParams.getNatureVenteId()), new Date());
                TMvtCaisse caisse = mvtCaisse(oTTypeMvtCaisse, clotureVenteParams.getUserId(), modeReglement,
                        oTTypeMvtCaisse.getStrCODECOMPTABLE(), dossierReglement.getLgDOSSIERREGLEMENTID(), reglement,
                        clotureVenteParams.getMontantPaye(), dossierReglement.getDtREGLEMENT(),
                        clotureVenteParams.getNom());

                String description = "Reglement de différé  " + dossierReglement.getDblAMOUNT() + " Type de mouvement "
                        + oTTypeMvtCaisse.getStrDESCRIPTION() + " PAR "
                        + clotureVenteParams.getUserId().getStrFIRSTNAME() + " "
                        + clotureVenteParams.getUserId().getStrLASTNAME();

                transactionService.addTransaction(clotureVenteParams.getUserId(), clotureVenteParams.getUserId(),
                        dossierReglement.getLgDOSSIERREGLEMENTID(), clotureVenteParams.getMontantPaye(),
                        clotureVenteParams.getTotalRecap(), clotureVenteParams.getMontantPaye(),
                        clotureVenteParams.getMontantRecu(), Boolean.TRUE, CategoryTransaction.CREDIT,
                        TypeTransaction.ENTREE, modeReglement.getLgTYPEREGLEMENTID(), oTTypeMvtCaisse, getEmg(),
                        clotureVenteParams.getMontantPaye(), 0, 0, caisse.getStrREFTICKET(),
                        compteClient.getLgCLIENTID().getLgCLIENTID(),
                        clotureVenteParams.getTotalRecap() - clotureVenteParams.getMontantPaye());

                listpreenregistrementCompteClient.forEach(a -> {
                    createDossierReglementDetail(a.getLgPREENREGISTREMENTCOMPTECLIENTID(), dossierReglement,
                            a.getIntPRICERESTE());
                    a.setIntPRICERESTE(0);
                    a.setDtUPDATED(new Date());
                    getEmg().merge(a);
                });
                logService.updateItem(clotureVenteParams.getUserId(), caisse.getLgMVTCAISSEID(), description,
                        TypeLog.MVT_DE_CAISSE, caisse);
                /*
                 * notificationService .save(new
                 * Notification().canal(Canal.SMS_EMAIL).typeNotification(TypeNotification.MVT_DE_CAISSE)
                 * .message(description).addUser(clotureVenteParams.getUserId()));
                 */

                Map<String, Object> donneesMap = new HashMap<>();
                donneesMap.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.MVT_DE_CAISSE_REGLEMENT_DIFFERE.getValue());
                donneesMap.put(NotificationUtils.USER.getId(), clotureVenteParams.getUserId().getStrFIRSTNAME() + " "
                        + clotureVenteParams.getUserId().getStrLASTNAME());
                donneesMap.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
                donneesMap.put(NotificationUtils.MONTANT.getId(),
                        NumberUtils.formatIntToString(dossierReglement.getDblAMOUNT()));
                createNotification(description, TypeNotification.MVT_DE_CAISSE, clotureVenteParams.getUserId(),
                        donneesMap, caisse.getLgMVTCAISSEID());

                return json.put("success", true).put("msg", "Opération effectuée").put("ref",
                        dossierReglement.getLgDOSSIERREGLEMENTID());
            }

            return json.put("success", false).put("msg", "Votre caisse est fermée");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    private MotifReglement fromId(Integer id) {
        if (Objects.nonNull(id)) {
            MotifReglement motifReglement = new MotifReglement();
            motifReglement.setId(id);
            return motifReglement;
        }
        return null;
    }

    /**
     * Demande du 28/10 (point 19) : reglement d'un carnet depot. Un montant negatif ou nul etait accepte (et augmentait
     * le solde du carnet) et le motif etait facultatif. Rend le message a afficher, ou null si la saisie est correcte.
     */
    static String controleReglementCarnetDepot(ReglementCarnetDTO r, boolean motifsConfigures) {
        if (r.getMontantPaye() == null || r.getMontantPaye() <= 0) {
            return "Le montant du règlement doit être supérieur à zéro (montant négatif ou nul refusé).";
        }
        // le motif n'est exige que si l'officine a des motifs configures (sinon aucun reglement ne serait possible)
        if (motifsConfigures && (r.getMotifId() == null || r.getMotifId() == 0)) {
            return "Veuillez renseigner le motif du règlement.";
        }
        return null;
    }

    /** Point 19 : au moins un motif de reglement configure (table motif_reglement). */
    private boolean motifsConfigures() {
        try {
            Long n = getEmg().createQuery("SELECT COUNT(m) FROM MotifReglement m", Long.class).getSingleResult();
            return n != null && n > 0;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "motifsConfigures", e);
            return false;
        }
    }

    /**
     * Demande du 13/12 (ferke) : compare le montant saisi aux 20 derniers reglements du carnet (regle dans
     * MontantReglementCarnet). Lecture seule ; l'ecran demande alors une confirmation dans le bouton.
     */
    @Override
    public JSONObject controleMontantCarnetDepot(String tiersPayantId, long montant) {
        JSONObject json = new JSONObject().put("success", true);
        TTiersPayant payant = StringUtils.isBlank(tiersPayantId) ? null
                : getEmg().find(TTiersPayant.class, tiersPayantId);
        if (payant == null) {
            return json.put("success", false).put("msg", "Tiers payant introuvable.");
        }
        @SuppressWarnings("unchecked")
        List<Object> lus = getEmg()
                .createNativeQuery("SELECT r.montant_paye FROM reglement_carnet r"
                        + " WHERE r.tierspayant_id = ?1 AND r.type_reglement = 'REGLEMENT'"
                        + " ORDER BY r.createdAt DESC, r.id DESC LIMIT " + MontantReglementCarnet.HISTORIQUE)
                .setParameter(1, tiersPayantId).getResultList();
        List<Long> derniers = new ArrayList<>();
        for (Object o : lus) {
            if (o instanceof Number) {
                derniers.add(((Number) o).longValue());
            }
        }
        long solde = payant.getAccount() == null ? 0 : payant.getAccount().longValue();
        String alerte = MontantReglementCarnet.alerte(montant, solde, derniers);
        return json.put("inhabituel", alerte != null).put("msg", alerte == null ? "" : alerte).put("solde", solde)
                .put("historique", derniers.size());
    }

    @Override
    public JSONObject faireReglementCarnetDepot(ReglementCarnetDTO reglementCarnetDTO, TUser user) {
        JSONObject json = new JSONObject();
        if (!this.checkCaisse(user)) {
            return json.put("success", false).put("msg", "Votre caisse est fermée");
        }
        /*
         * montant negatif ou nul refuse (audit CA-06 : il AUGMENTAIT le solde du carnet depot), motif exige (point 19)
         */
        String saisieInvalide = controleReglementCarnetDepot(reglementCarnetDTO, motifsConfigures());
        if (saisieInvalide != null) {
            return json.put("success", false).put("msg", saisieInvalide);
        }
        TTypeMvtCaisse oTTypeMvtCaisse = getEmg().find(TTypeMvtCaisse.class, Constant.MVT_REGLE_TP);
        TTypeReglement typeReglement = getEmg().find(TTypeReglement.class, reglementCarnetDTO.getTypeReglement());
        TModeReglement modeReglement = findModeReglement(typeReglement.getLgTYPEREGLEMENTID());
        TTiersPayant payant = getEmg().find(TTiersPayant.class, reglementCarnetDTO.getTiersPayantId());
        if (payant.getAccount().intValue() < reglementCarnetDTO.getMontantPaye()) {
            return json.put("success", false).put("msg", "VEUILLEZ SAISIR UN MONTANT EGAL OU INFERIEUR AU SOLDE");
        }
        ReglementCarnet carnet = new ReglementCarnet();
        if (Objects.nonNull(reglementCarnetDTO.getMotifId()) && reglementCarnetDTO.getMotifId() != 0) {
            carnet.setMotifReglement(fromId(reglementCarnetDTO.getMotifId()));
        }
        // createdAt porte la date de reglement : celle choisie par l'operateur si elle est renseignee, sinon
        // maintenant. C'est elle qui alimente le dossier de reglement, le mouvement de caisse et le ticket.
        // dateCreation, elle, garde l'instant reel de la saisie : sans quoi un reglement saisi aujourd'hui pour
        // une date passee serait indiscernable d'un reglement saisi ce jour-la.
        LocalDateTime maintenant = LocalDateTime.now();
        if (StringUtils.isNotEmpty(reglementCarnetDTO.getDateReglement())) {
            carnet.setCreatedAt(DateCommonUtils
                    .convertLocalDateToLocalDateTime(LocalDate.parse(reglementCarnetDTO.getDateReglement())));

        } else {
            carnet.setCreatedAt(maintenant);
        }
        carnet.setDateCreation(maintenant);
        carnet.setTypeReglement(typeReglement);

        carnet.setUser(user);
        carnet.setTiersPayant(payant);
        if (!payant.getIsDepot()) {
            carnet.setTypeTiersPayant(TypeTiersPayant.TIERS_PAYANT_EXCLUS);
        }
        Date evtDate = DateCommonUtils.convertLocalDateTimeToDate(carnet.getCreatedAt());
        carnet.setDescription(reglementCarnetDTO.getDescription());
        carnet.setMontantPaye(reglementCarnetDTO.getMontantPaye());
        carnet.setMontantPayer(payant.getAccount().intValue());
        carnet.setMontantRestant(carnet.getMontantPayer() - carnet.getMontantPaye());
        if (Objects.nonNull(reglementCarnetDTO.getTypeReglementCarnet())) {
            carnet.setTypeReglementCarnet(reglementCarnetDTO.getTypeReglementCarnet());
        } else {
            carnet.setTypeReglementCarnet(TypeReglementCarnet.REGLEMENT);
        }

        getEmg().persist(carnet);
        payant.setAccount(payant.getAccount() - carnet.getMontantPaye());
        carnet.setReference(findLastReference() + 1);
        TDossierReglement dossierReglement = createDossierReglements(payant.getLgTIERSPAYANTID(), user,
                carnet.getMontantPaye(), oTTypeMvtCaisse.getStrNAME(), evtDate, carnet.getMontantPayer(), evtDate);
        carnet.setIdDossier(dossierReglement.getLgDOSSIERREGLEMENTID());
        TReglement reglement = createTReglement(payant.getLgTIERSPAYANTID(), user,
                dossierReglement.getLgDOSSIERREGLEMENTID(), "", "", "", modeReglement, carnet.getMontantPaye(), "",
                evtDate, evtDate);
        TMvtCaisse caisse = mvtCaisse(oTTypeMvtCaisse, user, modeReglement, oTTypeMvtCaisse.getStrCODECOMPTABLE(),
                dossierReglement.getLgDOSSIERREGLEMENTID(), reglement, carnet.getMontantPaye(),
                dossierReglement.getDtREGLEMENT(), "");

        String description = "Reglement de   " + dossierReglement.getDblAMOUNT() + " Type de mouvement "
                + oTTypeMvtCaisse.getStrDESCRIPTION() + " PAR " + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME();
        addTransaction(user, carnet, caisse, dossierReglement.getLgDOSSIERREGLEMENTID(), typeReglement,
                payant.getLgTIERSPAYANTID());
        logService.updateItem(user, caisse.getLgMVTCAISSEID(), description, TypeLog.MVT_DE_CAISSE, caisse, evtDate);

        getEmg().persist(carnet);
        getEmg().merge(payant);

        Map<String, Object> donneesMap = new HashMap<>();
        donneesMap.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.MVT_DE_CAISSE_REGLEMENT_DEPOT.getValue());
        donneesMap.put(NotificationUtils.USER.getId(), user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
        donneesMap.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
        donneesMap.put(NotificationUtils.MONTANT.getId(),
                NumberUtils.formatIntToString(dossierReglement.getDblAMOUNT()));
        createNotification(description, TypeNotification.MVT_DE_CAISSE, user, donneesMap, caisse.getLgMVTCAISSEID());

        /*
         * Retour du 08/09 : le solde du carnet est rendu avec la reponse. L'ecran l'affichait tel qu'il l'avait recu a
         * la selection du carnet et ne le relisait jamais : il fallait sortir du menu et y revenir pour voir la
         * nouvelle valeur.
         */
        return json.put("success", true).put("msg", "Opération effectuée")
                .put("ref", dossierReglement.getLgDOSSIERREGLEMENTID()).put("solde", payant.getAccount());

    }

    private int findLastReference() {
        try {
            TypedQuery<Integer> query = getEmg().createQuery("SELECT MAX(o.reference) FROM ReglementCarnet o ",
                    Integer.class);
            return query.getSingleResult();
        } catch (Exception e) {

            return 0;
        }
    }

    public void addTransaction(TUser ooTUser, ReglementCarnet carnet, TMvtCaisse caisse, String pkey,
            TTypeReglement typeReglement, String organisme) {
        MvtTransaction transaction = new MvtTransaction();
        transaction.setUuid(UUID.randomUUID().toString());
        transaction.setUser(ooTUser);
        transaction.setCreatedAt(carnet.getCreatedAt());
        transaction.setPkey(pkey);
        transaction.setMvtDate(carnet.getCreatedAt().toLocalDate());
        transaction.setAvoidAmount(carnet.getMontantPaye());
        transaction.setMontant(carnet.getMontantPaye());
        transaction.setMagasin(ooTUser.getLgEMPLACEMENTID());
        transaction.setCaisse(ooTUser);
        transaction.setMontantCredit(0);
        transaction.setMontantVerse(0);
        transaction.setMontantRegle(carnet.getMontantPaye());
        transaction.setMontantPaye(carnet.getMontantPaye());
        transaction.setMontantNet(carnet.getMontantPaye());
        transaction.settTypeMvtCaisse(caisse.getLgTYPEMVTCAISSEID());
        transaction.setReglement(typeReglement);
        transaction.setMontantRestant(0);
        transaction.setMontantRemise(0);
        transaction.setMontantTva(0);
        transaction.setMarge(0);
        transaction.setCategoryTransaction(CategoryTransaction.CREDIT);
        transaction.setTypeTransaction(TypeTransaction.ENTREE);
        transaction.setChecked(Boolean.TRUE);
        transaction.setReference(caisse.getStrREFTICKET());
        transaction.setOrganisme(organisme);
        getEmg().persist(transaction);
    }

    private JSONObject reglerDiffereOld(ClotureVenteParams clotureVenteParams) throws JSONException {

        JSONObject json = new JSONObject();
        SimpleDateFormat dateFormat = new SimpleDateFormat("yyyy-MM-dd");
        try {
            if (checkCaisse(clotureVenteParams.getUserId())) {
                TTypeMvtCaisse oTTypeMvtCaisse = getEmg().find(TTypeMvtCaisse.class,
                        Constant.KEY_PARAM_MVT_REGLEMENT_DIFFERES);
                TCompteClient compteClient = getByClientId(clotureVenteParams.getClientId());
                JSONArray array = new JSONArray(clotureVenteParams.getCommentaire());
                if (array.isEmpty()) {
                    return json.put("success", false).put("msg", "Veuillez séléction au moins un dossier");
                }
                TModeReglement modeReglement = findModeReglement(clotureVenteParams.getTypeRegleId());
                TDossierReglement dossierReglement = createDossierReglements(clotureVenteParams.getClientId(),
                        clotureVenteParams.getUserId(), clotureVenteParams.getMontantPaye(), "DIFFERE",
                        dateFormat.parse(clotureVenteParams.getNatureVenteId()), clotureVenteParams.getTotalRecap(),
                        new Date());
                TReglement reglement = createTReglement(compteClient.getLgCOMPTECLIENTID(),
                        clotureVenteParams.getUserId(), dossierReglement.getLgDOSSIERREGLEMENTID(),
                        clotureVenteParams.getBanque(), clotureVenteParams.getLieux(), "", modeReglement,
                        clotureVenteParams.getMontantPaye(), clotureVenteParams.getNom(),
                        dateFormat.parse(clotureVenteParams.getNatureVenteId()), new Date());
                TMvtCaisse caisse = mvtCaisse(oTTypeMvtCaisse, clotureVenteParams.getUserId(), modeReglement,
                        oTTypeMvtCaisse.getStrCODECOMPTABLE(), dossierReglement.getLgDOSSIERREGLEMENTID(), reglement,
                        clotureVenteParams.getMontantPaye(), dossierReglement.getDtREGLEMENT(),
                        clotureVenteParams.getNom());

                String description = "Reglement de différé  " + dossierReglement.getDblAMOUNT() + " Type de mouvement "
                        + oTTypeMvtCaisse.getStrDESCRIPTION() + " PAR "
                        + clotureVenteParams.getUserId().getStrFIRSTNAME() + " "
                        + clotureVenteParams.getUserId().getStrLASTNAME();
                transactionService.addTransaction(clotureVenteParams.getUserId(), clotureVenteParams.getUserId(),
                        dossierReglement.getLgDOSSIERREGLEMENTID(), clotureVenteParams.getMontantPaye(),
                        clotureVenteParams.getTotalRecap(), clotureVenteParams.getMontantPaye(),
                        clotureVenteParams.getMontantRecu(), Boolean.TRUE, CategoryTransaction.CREDIT,
                        TypeTransaction.ENTREE, modeReglement.getLgTYPEREGLEMENTID(), oTTypeMvtCaisse, getEmg(),
                        clotureVenteParams.getMontantPaye(), 0, 0, caisse.getStrREFTICKET(),
                        compteClient.getLgCLIENTID().getLgCLIENTID(),
                        clotureVenteParams.getTotalRecap() - clotureVenteParams.getMontantPaye());
                LongAdder montant = new LongAdder();
                montant.add(clotureVenteParams.getMontantPaye());
                array.forEach(a -> {
                    TPreenregistrementCompteClient tp = getEmg().find(TPreenregistrementCompteClient.class, a);
                    int resteMontant = tp.getIntPRICERESTE();
                    int total = (int) montant.sumThenReset();
                    if (total > 0 && total >= resteMontant) {
                        createDossierReglementDetail(tp.getLgPREENREGISTREMENTCOMPTECLIENTID(), dossierReglement,
                                tp.getIntPRICERESTE());
                        tp.setIntPRICERESTE(0);
                        tp.setDtUPDATED(new Date());
                        getEmg().merge(tp);
                        total -= resteMontant;
                        montant.add(total);
                    } else if (total > 0 && total < resteMontant) {
                        createDossierReglementDetail(tp.getLgPREENREGISTREMENTCOMPTECLIENTID(), dossierReglement,
                                total);
                        tp.setIntPRICERESTE(resteMontant - total);
                        tp.setDtUPDATED(new Date());
                        getEmg().merge(tp);
                        montant.reset();
                    }
                });
                logService.updateItem(clotureVenteParams.getUserId(), caisse.getLgMVTCAISSEID(), description,
                        TypeLog.MVT_DE_CAISSE, caisse);

                Map<String, Object> donneesMap = new HashMap<>();
                donneesMap.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.MVT_DE_CAISSE_REGLEMENT_DIFFERE.getValue());
                donneesMap.put(NotificationUtils.USER.getId(), clotureVenteParams.getUserId().getStrFIRSTNAME() + " "
                        + clotureVenteParams.getUserId().getStrLASTNAME());
                donneesMap.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
                donneesMap.put(NotificationUtils.MONTANT.getId(),
                        NumberUtils.formatIntToString(dossierReglement.getDblAMOUNT()));
                createNotification(description, TypeNotification.MVT_DE_CAISSE, clotureVenteParams.getUserId(),
                        donneesMap, caisse.getLgMVTCAISSEID());

                return json.put("success", true).put("msg", "Opération effectuée").put("ref",
                        dossierReglement.getLgDOSSIERREGLEMENTID());
            }

            return json.put("success", false).put("msg", "Votre caisse est fermée");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRED)
    public JSONObject reglerDiffereAllV2(ClotureVenteParams p) throws JSONException {

        JSONObject json = new JSONObject();
        try {
            p.setUserId(sessionHelperService.getCurrentUser());
            if (!checkCaisse(p.getUserId())) {
                return json.put("success", false).put("msg", "Votre caisse est fermée");
            }
            TCompteClient compteClient = getByClientId(p.getClientId());
            String emplacement = p.getUserId().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            /*
             * retours du 09/10 (1) : memes ventes que la liste de l'ecran (non annulees, de l'emplacement), lues sous
             * verrou ; la caisse encaisse exactement ce qui est retire des dettes, verifie contre le total affiche
             */
            List<TPreenregistrementCompteClient> listPreEnreg = verrouiller(getPreenregistrementCompteClients(
                    p.getUserVendeurId(), p.getCompteClientId(), compteClient.getLgCOMPTECLIENTID())
                            .stream()
                            .filter(a -> !Boolean.TRUE.equals(a.getLgPREENREGISTREMENTID().getBISCANCEL())
                                    && a.getLgUSERID() != null && a.getLgUSERID().getLgEMPLACEMENTID() != null
                                    && emplacement.equals(a.getLgUSERID().getLgEMPLACEMENTID().getLgEMPLACEMENTID()))
                            .collect(Collectors.toList()));
            listPreEnreg.removeIf(a -> a.getIntPRICERESTE() == null || a.getIntPRICERESTE() <= 0);
            ReglementDiffereControle.Resultat controle = ReglementDiffereControle.total(lignesControle(listPreEnreg),
                    p.getClientId(), p.getTotalRecap(), p.getMontantRecu() == null ? 0 : p.getMontantRecu());
            if (!controle.valide()) {
                sessionContext.setRollbackOnly();
                return json.put("success", false).put("msg", controle.erreur);
            }
            p.setMontantPaye(controle.encaisse);
            p.setMontantRecu(p.getMontantRecu() == null ? controle.encaisse : p.getMontantRecu());
            p.setMontantRemis(Math.max(0, p.getMontantRecu() - controle.encaisse));
            p.setTotalRecap(controle.encaisse);
            TTypeMvtCaisse typeMvt = getEmg().find(TTypeMvtCaisse.class, Constant.KEY_PARAM_MVT_REGLEMENT_DIFFERES);
            TModeReglement modeReglement = findModeReglement(StringUtils.defaultString(p.getTypeRegleId()).trim());
            /* un differe ne se regle pas « en differe » ; un mode inconnu ne devient pas des especes */
            if (modeReglement == null || "4".equals(StringUtils.trim(p.getTypeRegleId()))) {
                sessionContext.setRollbackOnly();
                return json.put("success", false).put("msg",
                        "Mode de règlement non accepté pour un règlement de différé.");
            }
            Date dateReglement = java.sql.Date.valueOf(LocalDate.parse(p.getNatureVenteId()));
            Date now = new Date();
            TDossierReglement dossierReglement = createDossierReglements(p.getClientId(), p.getUserId(),
                    p.getMontantPaye(), "DIFFERE", dateReglement, p.getTotalRecap(), now);
            TReglement reglement = createTReglement(compteClient.getLgCOMPTECLIENTID(), p.getUserId(),
                    dossierReglement.getLgDOSSIERREGLEMENTID(), p.getBanque(), p.getLieux(), "", modeReglement,
                    p.getMontantPaye(), p.getNom(), dateReglement, now);
            TMvtCaisse caisse = mvtCaisse(typeMvt, p.getUserId(), modeReglement, typeMvt.getStrCODECOMPTABLE(),
                    dossierReglement.getLgDOSSIERREGLEMENTID(), reglement, p.getMontantPaye(),
                    dossierReglement.getDtREGLEMENT(), p.getNom());
            String description = buildDescription(dossierReglement.getDblAMOUNT(), typeMvt.getStrDESCRIPTION(),
                    p.getUserId());
            transactionService.addTransaction(p.getUserId(), p.getUserId(), dossierReglement.getLgDOSSIERREGLEMENTID(),
                    p.getMontantPaye(), p.getTotalRecap(), p.getMontantPaye(), p.getMontantRecu(), Boolean.TRUE,
                    CategoryTransaction.CREDIT, TypeTransaction.ENTREE, modeReglement.getLgTYPEREGLEMENTID(), typeMvt,
                    getEmg(), p.getMontantPaye(), 0, 0, caisse.getStrREFTICKET(),
                    compteClient.getLgCLIENTID().getLgCLIENTID(), p.getTotalRecap() - p.getMontantPaye());
            appliquer(controle, listPreEnreg, dossierReglement, now);
            logService.updateItem(p.getUserId(), caisse.getLgMVTCAISSEID(), description, TypeLog.MVT_DE_CAISSE, caisse);
            createNotification(description, TypeNotification.MVT_DE_CAISSE, p.getUserId(),
                    buildDonneesMapDiffere(p.getUserId(), dossierReglement.getDblAMOUNT()), caisse.getLgMVTCAISSEID());
            if (Objects.isNull(dossierReglement.getDblAMOUNT())
                    || dossierReglement.getDblAMOUNT().compareTo(0.0) == 0) {
                sessionContext.setRollbackOnly();
                return new JSONObject().put("success", false).put("msg", "Une erreur est survenue lors du règlement");
            }
            return json.put("success", true).put("msg", "Opération effectuée").put("ref",
                    dossierReglement.getLgDOSSIERREGLEMENTID());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            sessionContext.setRollbackOnly();
            return new JSONObject().put("success", false).put("msg", "Une erreur est survenue lors du règlement");
        }
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRED)
    public JSONObject reglerDiffereV2(ClotureVenteParams p) throws JSONException {

        p.setUserId(sessionHelperService.getCurrentUser());
        JSONObject json = new JSONObject();
        try {
            if (!checkCaisse(p.getUserId())) {
                return json.put("success", false).put("msg", "Votre caisse est fermée");
            }
            TCompteClient compteClient = getByClientId(p.getClientId());
            JSONArray array = new JSONArray(p.getCommentaire());
            if (array.isEmpty()) {
                return json.put("success", false).put("msg", "Veuillez sélectionner au moins un dossier");
            }
            /*
             * retours du 09/10 (1) : ventes choisies lues sous verrou et controlees avant toute ecriture (appartenance
             * au client, restes vus a l'ecran, montant <= du)
             */
            List<String> ids = new ArrayList<>();
            for (int i = 0; i < array.length(); i++) {
                if (!ids.contains(array.getString(i))) {
                    ids.add(array.getString(i));
                }
            }
            List<TPreenregistrementCompteClient> choisies = new ArrayList<>();
            for (String id : ids.stream().sorted().collect(Collectors.toList())) {
                choisies.add(getEmg().find(TPreenregistrementCompteClient.class, id,
                        javax.persistence.LockModeType.PESSIMISTIC_WRITE));
            }
            Map<String, TPreenregistrementCompteClient> parId = new HashMap<>();
            choisies.stream().filter(Objects::nonNull)
                    .forEach(t -> parId.put(t.getLgPREENREGISTREMENTCOMPTECLIENTID(), t));
            List<TPreenregistrementCompteClient> ordonnees = new ArrayList<>();
            ids.forEach(id -> ordonnees.add(parId.get(id)));
            /*
             * Audit DIF-09 (reproduit le 25/10) : un reglement partiel etait ventile dans l'ordre des clics (la vente
             * recente soldee, l'ancienne laissee due). Ventilation de la plus ancienne a la plus recente.
             */
            ordonnees
                    .sort(Comparator
                            .nullsLast(
                                    Comparator
                                            .comparing(
                                                    (TPreenregistrementCompteClient t) -> t
                                                            .getLgPREENREGISTREMENTID() == null ? null
                                                                    : t.getLgPREENREGISTREMENTID().getDtUPDATED(),
                                                    Comparator.nullsLast(Comparator.naturalOrder()))
                                            .thenComparing(TPreenregistrementCompteClient::getDtCREATED,
                                                    Comparator.nullsLast(Comparator.naturalOrder()))));
            /*
             * Audit DIF-07 (reproduit le 25/10, appel direct) : « 1 F recu » pour 2 755 F payes etait accepte, et le
             * montant regle de la transaction devenait faux. Le montant recu doit couvrir le montant paye.
             */
            if (p.getMontantRecu() != null && p.getMontantPaye() != null && p.getMontantRecu() < p.getMontantPaye()) {
                sessionContext.setRollbackOnly();
                return json.put("success", false).put("msg", "Le montant reçu (" + p.getMontantRecu()
                        + " F) est inférieur au montant réglé (" + p.getMontantPaye() + " F).");
            }
            ReglementDiffereControle.Resultat controle = ReglementDiffereControle.partiel(lignesControle(ordonnees),
                    p.getClientId(), restesAttendus(p.getRestesAttendus()),
                    p.getMontantPaye() == null ? 0 : p.getMontantPaye());
            if (!controle.valide()) {
                sessionContext.setRollbackOnly();
                return json.put("success", false).put("msg", controle.erreur);
            }
            TTypeMvtCaisse typeMvt = getEmg().find(TTypeMvtCaisse.class, Constant.KEY_PARAM_MVT_REGLEMENT_DIFFERES);
            TModeReglement modeReglement = findModeReglement(StringUtils.defaultString(p.getTypeRegleId()).trim());
            /* un differe ne se regle pas « en differe » ; un mode inconnu ne devient pas des especes */
            if (modeReglement == null || "4".equals(StringUtils.trim(p.getTypeRegleId()))) {
                sessionContext.setRollbackOnly();
                return json.put("success", false).put("msg",
                        "Mode de règlement non accepté pour un règlement de différé.");
            }
            Date dateReglement = java.sql.Date.valueOf(LocalDate.parse(p.getNatureVenteId()));
            Date now = new Date();
            TDossierReglement dossierReglement = createDossierReglements(p.getClientId(), p.getUserId(),
                    p.getMontantPaye(), "DIFFERE", dateReglement, p.getTotalRecap(), now);
            TReglement reglement = createTReglement(compteClient.getLgCOMPTECLIENTID(), p.getUserId(),
                    dossierReglement.getLgDOSSIERREGLEMENTID(), p.getBanque(), p.getLieux(), "", modeReglement,
                    p.getMontantPaye(), p.getNom(), dateReglement, now);
            TMvtCaisse caisse = mvtCaisse(typeMvt, p.getUserId(), modeReglement, typeMvt.getStrCODECOMPTABLE(),
                    dossierReglement.getLgDOSSIERREGLEMENTID(), reglement, p.getMontantPaye(),
                    dossierReglement.getDtREGLEMENT(), p.getNom());
            String description = buildDescription(dossierReglement.getDblAMOUNT(), typeMvt.getStrDESCRIPTION(),
                    p.getUserId());
            transactionService.addTransaction(p.getUserId(), p.getUserId(), dossierReglement.getLgDOSSIERREGLEMENTID(),
                    p.getMontantPaye(), p.getTotalRecap(), p.getMontantPaye(), p.getMontantRecu(), Boolean.TRUE,
                    CategoryTransaction.CREDIT, TypeTransaction.ENTREE, modeReglement.getLgTYPEREGLEMENTID(), typeMvt,
                    getEmg(), p.getMontantPaye(), 0, 0, caisse.getStrREFTICKET(),
                    compteClient.getLgCLIENTID().getLgCLIENTID(), p.getTotalRecap() - p.getMontantPaye());
            appliquer(controle, ordonnees, dossierReglement, now);
            logService.updateItem(p.getUserId(), caisse.getLgMVTCAISSEID(), description, TypeLog.MVT_DE_CAISSE, caisse);
            createNotification(description, TypeNotification.MVT_DE_CAISSE, p.getUserId(),
                    buildDonneesMapDiffere(p.getUserId(), dossierReglement.getDblAMOUNT()), caisse.getLgMVTCAISSEID());
            if (Objects.isNull(dossierReglement.getDblAMOUNT())
                    || dossierReglement.getDblAMOUNT().compareTo(0.0) == 0) {
                sessionContext.setRollbackOnly();
                return new JSONObject().put("success", false).put("msg", "Une erreur est survenue lors du règlement");
            }
            return json.put("success", true).put("msg", "Opération effectuée").put("ref",
                    dossierReglement.getLgDOSSIERREGLEMENTID());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            sessionContext.setRollbackOnly();
            return new JSONObject().put("success", false).put("msg", "Une erreur est survenue lors du règlement");
        }
    }

    /** Lignes relues sous verrou (deux encaissements simultanes ne lisent pas le meme reste). */
    private List<TPreenregistrementCompteClient> verrouiller(List<TPreenregistrementCompteClient> lignes) {
        List<TPreenregistrementCompteClient> triees = new ArrayList<>(lignes);
        triees.sort(Comparator.comparing(TPreenregistrementCompteClient::getLgPREENREGISTREMENTCOMPTECLIENTID));
        for (TPreenregistrementCompteClient t : triees) {
            getEmg().refresh(t, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        }
        return new ArrayList<>(lignes);
    }

    private List<ReglementDiffereControle.Ligne> lignesControle(List<TPreenregistrementCompteClient> lignes) {
        List<ReglementDiffereControle.Ligne> l = new ArrayList<>();
        for (TPreenregistrementCompteClient t : lignes) {
            if (t == null) {
                l.add(null);
                continue;
            }
            String client = t.getLgCOMPTECLIENTID() == null || t.getLgCOMPTECLIENTID().getLgCLIENTID() == null ? null
                    : t.getLgCOMPTECLIENTID().getLgCLIENTID().getLgCLIENTID();
            TPreenregistrement v = t.getLgPREENREGISTREMENTID();
            /*
             * Audit DIF-01 (reproduit le 25/10) : une vente en cours de modification restait reglable ; le reglement,
             * fait sur la ligne d'origine, etait ignore a la cloture de la copie (le client devait encore tout). Une
             * copie de modification ouverte compte comme une vente « modifiee » : le controle refuse le reglement.
             */
            l.add(new ReglementDiffereControle.Ligne(t.getLgPREENREGISTREMENTCOMPTECLIENTID(), client, t.getStrSTATUT(),
                    v == null || Boolean.TRUE.equals(v.getBISCANCEL()) || modificationEnCours(v),
                    t.getIntPRICERESTE() == null ? 0 : t.getIntPRICERESTE()));
        }
        return l;
    }

    /** Une copie de modification de cette vente est-elle ouverte (copy = 1, en cours) ? */
    private boolean modificationEnCours(TPreenregistrement vente) {
        Long n = getEmg().createQuery(
                "SELECT COUNT(o) FROM TPreenregistrement o WHERE o.lgPARENTID = ?1 AND o.copy = TRUE AND o.strSTATUT = ?2",
                Long.class).setParameter(1, vente.getLgPREENREGISTREMENTID())
                .setParameter(2, Constant.STATUT_IS_PROGRESS).getSingleResult();
        return n != null && n > 0;
    }

    /** {"id": reste vu a l'ecran, ...} ; null si l'ecran ne l'envoie pas (pas de controle de fraicheur). */
    private static Map<String, Integer> restesAttendus(String json) {
        if (StringUtils.isBlank(json)) {
            return null;
        }
        try {
            JSONObject o = new JSONObject(json);
            Map<String, Integer> m = new HashMap<>();
            for (String k : o.keySet()) {
                m.put(k, o.getInt(k));
            }
            return m;
        } catch (Exception e) {
            return null;
        }
    }

    private void appliquer(ReglementDiffereControle.Resultat controle, List<TPreenregistrementCompteClient> lignes,
            TDossierReglement dossierReglement, Date now) {
        Map<String, TPreenregistrementCompteClient> parId = new HashMap<>();
        lignes.forEach(t -> parId.put(t.getLgPREENREGISTREMENTCOMPTECLIENTID(), t));
        for (ReglementDiffereControle.Affectation a : controle.affectations) {
            TPreenregistrementCompteClient tp = parId.get(a.id);
            createDossierReglementDetail(a.id, dossierReglement, a.montant);
            tp.setIntPRICERESTE(a.nouveauReste);
            // audit DIF-08 (reproduit le 25/10) : la date de la ligne sert de « date de la vente » (liste, tri, filtre)
            // ;
            // le reglement ne la reecrit plus (le dossier de reglement porte sa propre date)
            getEmg().merge(tp);
        }
    }

    private void distributePayment(JSONArray array, TDossierReglement dossierReglement, int montantPaye, Date now)
            throws org.json.JSONException {
        int remaining = montantPaye;
        for (int i = 0; i < array.length() && remaining > 0; i++) {
            String id = array.getString(i);
            TPreenregistrementCompteClient tp = getEmg().find(TPreenregistrementCompteClient.class, id);
            if (tp == null) {
                continue;
            }
            int dette = tp.getIntPRICERESTE();
            if (remaining >= dette) {
                createDossierReglementDetail(tp.getLgPREENREGISTREMENTCOMPTECLIENTID(), dossierReglement, dette);
                tp.setIntPRICERESTE(0);
                remaining -= dette;
            } else {
                createDossierReglementDetail(tp.getLgPREENREGISTREMENTCOMPTECLIENTID(), dossierReglement, remaining);
                tp.setIntPRICERESTE(dette - remaining);
                remaining = 0;
            }
            // audit DIF-08 : la date de la vente n'est plus reecrite par le reglement
            getEmg().merge(tp);
        }
    }

    private String buildDescription(double amount, String typeMvtDescription, TUser user) {
        return "Reglement de différé  " + amount + " Type de mouvement " + typeMvtDescription + " PAR "
                + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME();
    }

    private Map<String, Object> buildDonneesMapDiffere(TUser user, double amount) {
        Map<String, Object> donneesMap = new HashMap<>();
        donneesMap.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.MVT_DE_CAISSE_REGLEMENT_DIFFERE.getValue());
        donneesMap.put(NotificationUtils.USER.getId(), user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
        donneesMap.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
        donneesMap.put(NotificationUtils.MONTANT.getId(), NumberUtils.formatIntToString(amount));
        return donneesMap;
    }

    public TReglement createTReglement(String strREFCOMPTECLIENT, TUser u, String strREFRESSOURCE, String strBANQUE,
            String strLIEU, String strCOMMENTAIRE, TModeReglement oTModeReglement, int intAMOUNT, String nom,
            Date dtReglement, Date evt) {
        TReglement oTReglement = new TReglement();
        oTReglement.setLgREGLEMENTID(UUID.randomUUID().toString());
        oTReglement.setStrBANQUE(strBANQUE);
        oTReglement.setStrCODEMONNAIE("FR");
        oTReglement.setStrCOMMENTAIRE(strCOMMENTAIRE);
        oTReglement.setStrLIEU(strLIEU);
        oTReglement.setStrFIRSTLASTNAME(nom);
        oTReglement.setStrREFRESSOURCE(strREFRESSOURCE);
        oTReglement.setIntTAUX(0);
        oTReglement.setDtCREATED(evt);
        oTReglement.setDtUPDATED(evt);
        oTReglement.setLgMODEREGLEMENTID(oTModeReglement);
        oTReglement.setDtREGLEMENT(dtReglement);
        oTReglement.setLgUSERID(u);
        oTReglement.setBoolCHECKED(true);
        oTReglement.setBISFACTURE(false);
        oTReglement.setStrSTATUT(Constant.STATUT_IS_CLOSED);
        getEmg().persist(oTReglement);
        return oTReglement;
    }

    private TDossierReglement createDossierReglements(String lgCLIENTID, TUser u, Integer amount, String natureDossier,
            Date dtreglement, Integer montantattendu, Date evt) {

        TDossierReglement oTDossierReglement = new TDossierReglement();
        oTDossierReglement.setLgDOSSIERREGLEMENTID(UUID.randomUUID().toString());
        oTDossierReglement.setDblAMOUNT(Double.valueOf(amount));
        oTDossierReglement.setLgUSERID(u);
        oTDossierReglement.setStrNATUREDOSSIER(natureDossier);
        oTDossierReglement.setStrORGANISMEID(lgCLIENTID);
        oTDossierReglement.setDtREGLEMENT(dtreglement);
        oTDossierReglement.setDtCREATED(evt);
        oTDossierReglement.setDtUPDATED(evt);
        oTDossierReglement.setDblMONTANTATTENDU(Double.valueOf(montantattendu));
        oTDossierReglement.setStrSTATUT(Constant.STATUT_IS_CLOSED);
        getEmg().persist(oTDossierReglement);

        return oTDossierReglement;

    }

    public List<TPreenregistrementCompteClient> getPreenregistrementCompteClients(String dtDebut, String dtFin,
            String cmpt) {

        EntityManager emg = this.getEmg();
        List<Predicate> predicates = new ArrayList<>();
        CriteriaBuilder cb = emg.getCriteriaBuilder();
        CriteriaQuery<TPreenregistrementCompteClient> cq = cb.createQuery(TPreenregistrementCompteClient.class);
        Root<TPreenregistrementCompteClient> root = cq.from(TPreenregistrementCompteClient.class);
        cq.select(root);
        predicates.add(cb.and(cb.equal(
                root.get(TPreenregistrementCompteClient_.lgCOMPTECLIENTID).get(TCompteClient_.lgCOMPTECLIENTID),
                cmpt)));
        Predicate btw = cb.between(cb.function("DATE", Date.class, root.get(TPreenregistrementCompteClient_.dtUPDATED)),
                java.sql.Date.valueOf(dtDebut), java.sql.Date.valueOf(dtFin));
        predicates.add(cb.and(btw));
        predicates
                .add(cb.and(cb.equal(root.get(TPreenregistrementCompteClient_.strSTATUT), Constant.STATUT_IS_CLOSED)));
        predicates.add(cb.and(cb.greaterThan(root.get(TPreenregistrementCompteClient_.intPRICERESTE), 0)));
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        TypedQuery<TPreenregistrementCompteClient> q = emg.createQuery(cq);
        return q.getResultList();

    }

    private List<MvtTransaction> listeReglement(LocalDate dtStart, LocalDate dtEnd, boolean checked,
            String emplacementId, String typeMvt, String clientId) {
        String sql = StringUtils.isEmpty(clientId)
                ? "SELECT o FROM MvtTransaction o WHERE o.mvtDate BETWEEN ?1 AND ?2 AND o.magasin.lgEMPLACEMENTID=?3 AND o.checked=?4 AND o.tTypeMvtCaisse.lgTYPEMVTCAISSEID=?5   ORDER BY o.createdAt ASC "
                : "SELECT o FROM MvtTransaction o WHERE o.mvtDate BETWEEN ?1 AND ?2 AND o.magasin.lgEMPLACEMENTID=?3 AND o.checked=?4 AND o.tTypeMvtCaisse.lgTYPEMVTCAISSEID=?5 AND o.organisme=?6  ORDER BY o.createdAt ASC";
        try {
            TypedQuery<MvtTransaction> query = getEmg().createQuery(sql, MvtTransaction.class);
            query.setParameter(1, dtStart);
            query.setParameter(2, dtEnd);
            query.setParameter(3, emplacementId);
            query.setParameter(4, checked);
            query.setParameter(5, typeMvt);
            if (StringUtils.isNotEmpty(clientId)) {
                query.setParameter(6, clientId);
            }
            return query.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject reglementsDifferes(LocalDate dtStart, LocalDate dtEnd, boolean checked, String clientId)
            throws JSONException {
        List<DelayedDTO> list = reglementsDifferesDto(dtStart, dtEnd, checked,
                sessionHelperService.getCurrentUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), clientId);
        return new JSONObject().put("total", list.size()).put("data", new JSONArray(list));
    }

    private class Solde {

        private final String clientFullName;
        private final int montantRestant;

        public Solde(String clientFullName, int montantRestant) {

            this.clientFullName = clientFullName;
            this.montantRestant = montantRestant;
        }

        public String getClientFullName() {
            return clientFullName;
        }

        public int getMontantRestant() {
            return montantRestant;
        }

    }

    private Map<String, Solde> getSoldeByClient(Set<String> ids) {
        if (CollectionUtils.isEmpty(ids)) {
            return Map.of();
        }
        try {
            Query query = em.createNativeQuery(
                    "SELECT cl.lg_CLIENT_ID AS clientId,CONCAT(cl.str_FIRST_NAME,' ',cl.str_LAST_NAME) AS clientFullName, COALESCE(SUM(o.int_PRICE_RESTE) ,0) AS solde  FROM t_client cl  JOIN t_compte_client cp ON cl.lg_CLIENT_ID=cp.lg_CLIENT_ID LEFT JOIN t_preenregistrement_compte_client o ON o.lg_COMPTE_CLIENT_ID=cp.lg_COMPTE_CLIENT_ID  JOIN t_preenregistrement p  ON p.lg_PREENREGISTREMENT_ID=o.lg_PREENREGISTREMENT_ID WHERE p.b_IS_CANCEL =FALSE AND  p.int_PRICE >0 AND o.str_STATUT = 'is_Closed' AND cl.lg_CLIENT_ID IN(?1) GROUP BY cl.lg_CLIENT_ID,clientFullName",
                    Tuple.class).setParameter(1, ids);

            List<Tuple> results = query.getResultList();
            if (CollectionUtils.isEmpty(results)) {
                return Map.of();
            }
            Map<String, Solde> maps = new HashMap<>();
            for (Tuple result : results) {
                String clientId = result.get("clientId", String.class);
                String clientFullName = result.get("clientFullName", String.class);
                Number solde = result.get("solde", Number.class);
                maps.put(clientId, new Solde(clientFullName, solde.intValue()));
            }
            return maps;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Map.of();
        }
    }

    @Override
    public List<DelayedDTO> reglementsDifferesDto(LocalDate dtStart, LocalDate dtEnd, boolean checked,
            String emplacementId, String clientId) {

        try {

            List<MvtTransaction> mvtTransactions = listeReglement(dtStart, dtEnd, checked, emplacementId,
                    Constant.MVT_REGLE_DIFF, clientId);
            Map<String, List<MvtTransaction>> map = mvtTransactions.stream()
                    .collect(Collectors.groupingBy(MvtTransaction::getOrganisme));
            List<DelayedDTO> delayedDTOs = new ArrayList<>();
            Set<String> ids = new HashSet<>();
            DateTimeFormatter dateTimeFormatter = DateTimeFormatter.ofPattern("dd/MM/yyyy");
            DateTimeFormatter dateTime = DateTimeFormatter.ofPattern("HH:mm");
            map.forEach((key, mvts) -> {
                ids.add(key);

                mvts.forEach(tp -> {
                    DelayedDTO delayed = new DelayedDTO();
                    delayed.setClientId(key);
                    delayed.setDateOperation(tp.getMvtDate());
                    LocalDateTime localDateTime = tp.getCreatedAt();
                    delayed.setDateOp(localDateTime.format(dateTimeFormatter));
                    delayed.setHeure(localDateTime.format(dateTime));
                    delayed.setMontantAttendu(tp.getAvoidAmount());
                    delayed.setMontantRegle(tp.getMontantRegle());
                    delayed.setLibelleRegl(tp.getReglement().getStrNAME());
                    delayed.setMontantRestant(tp.getMontantRestant());
                    TUser user = tp.getUser();
                    delayed.setUserFullName(user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
                    delayed.setDate(localDateTime);
                    delayed.setReference(tp.getPkey());
                    delayedDTOs.add(delayed);

                });

            });
            List<DelayedDTO> delayeds = new ArrayList<>();
            Map<String, Solde> soldes = getSoldeByClient(ids);
            for (DelayedDTO delayedDTO : delayedDTOs) {
                /*
                 * Audit D3 (reproduit le 25/10) : un client qui a un reglement mais plus aucun differe en cours (vente
                 * annulee, modifiee) n'a pas de ligne de solde ; l'erreur qui suivait vidait la liste pour TOUS les
                 * clients. Son solde vaut 0 et son nom est lu sur sa fiche.
                 */
                Solde solde = soldes.get(delayedDTO.getClientId());
                if (solde == null) {
                    TClient client = delayedDTO.getClientId() == null ? null
                            : getEmg().find(TClient.class, delayedDTO.getClientId());
                    solde = new Solde(client == null ? "" : StringUtils.defaultString(client.getStrFIRSTNAME()) + " "
                            + StringUtils.defaultString(client.getStrLASTNAME()), 0);
                }
                delayedDTO.setClientFullName(solde.getClientFullName());
                delayedDTO.setSolde(solde.getMontantRestant());
                delayedDTO.setSoldeFormated(NumberUtils.formatIntToString(solde.getMontantRestant()));
                delayeds.add(delayedDTO);
            }

            return delayeds;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private List<DelayedDTO> detailsReglmentDifferes(String refReglement) {
        try {
            TypedQuery<TDossierReglementDetail> q = getEmg().createQuery(
                    "SELECT o FROM TDossierReglementDetail o WHERE o.lgDOSSIERREGLEMENTID.lgDOSSIERREGLEMENTID=?1",
                    TDossierReglementDetail.class);
            q.setParameter(1, refReglement);
            return q.getResultList().stream().map(x -> new DelayedDTO(x, findById(x.getStrREF())))
                    .collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject detailsReglmentDiffere(String refReglement) throws JSONException {
        List<DelayedDTO> list = detailsReglmentDifferes(refReglement);
        return new JSONObject().put("total", list.size()).put("data", new JSONArray(list));
    }

    @Override
    public List<DossierReglementDTO> listeReglementFactures(String dtStart, String dtEnd, String tiersPayantId) {

        if (StringUtils.isNotEmpty(tiersPayantId)) {
            TTiersPayant payant = getEmg().find(TTiersPayant.class, tiersPayantId);
            TypedQuery<TDossierReglement> q = getEmg().createQuery(
                    "SELECT o FROM TDossierReglement o WHERE FUNCTION('DATE',o.dtREGLEMENT) BETWEEN ?1 AND ?2 AND o.strORGANISMEID=?3",
                    TDossierReglement.class);
            q.setParameter(1, java.sql.Date.valueOf(dtStart), TemporalType.DATE);
            q.setParameter(2, java.sql.Date.valueOf(dtEnd), TemporalType.DATE);
            q.setParameter(3, tiersPayantId);
            return q.getResultList().stream().map(e -> new DossierReglementDTO(e, payant)).collect(Collectors.toList());
        }
        TypedQuery<TDossierReglement> q = getEmg().createQuery(
                "SELECT o FROM TDossierReglement o WHERE FUNCTION('DATE',o.dtREGLEMENT) BETWEEN ?1 AND ?2 AND o.lgFACTUREID IS NOT NULL",
                TDossierReglement.class);
        q.setParameter(1, java.sql.Date.valueOf(dtStart), TemporalType.DATE);
        q.setParameter(2, java.sql.Date.valueOf(dtEnd), TemporalType.DATE);
        return q.getResultList().stream()
                .map(e -> new DossierReglementDTO(e, getEmg().find(TTiersPayant.class, e.getStrORGANISMEID())))
                .collect(Collectors.toList());
    }

    /* ------------------------------------------------------------------ releve des differes (retours du 07/10) */

    /**
     * Montant mis en differe par une vente : sa part (int_PRICE) moins ce qui a ete paye a la cloture (acompte, montant
     * paye de la transaction de la vente). Audit D4 (reproduit le 25/10) : le releve debitait le prix entier et ne
     * creditait jamais l'acompte (solde 5 510 pour un reste du de 2 755).
     */
    private static final String DETTE_DIFFEREE = "GREATEST(0, tp.int_PRICE - COALESCE((SELECT SUM(m.montantPaye)"
            + " FROM mvttransaction m WHERE m.pkey = tp.lg_PREENREGISTREMENT_ID), 0))";

    /** Ventes mises en differe : montant du (int_PRICE de la part differee), date de la vente. */
    private static final String VENTES_DIFFEREES = " FROM t_preenregistrement_compte_client tp"
            + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = tp.lg_PREENREGISTREMENT_ID"
            + " JOIN t_compte_client cc ON cc.lg_COMPTE_CLIENT_ID = tp.lg_COMPTE_CLIENT_ID"
            + " JOIN t_client c ON c.lg_CLIENT_ID = cc.lg_CLIENT_ID JOIN t_user u ON u.lg_USER_ID = tp.lg_USER_ID"
            + " WHERE tp.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND u.lg_EMPLACEMENT_ID = ?1"
            + " AND (?2 = '' OR c.lg_CLIENT_ID = ?2)";

    /**
     * Part differee d'une vente, comme a sa creation (SalesServiceImpl.addDiffere) : l'annulation remet la ligne a 0.
     */
    private static final String PART_DIFFEREE = "(CASE WHEN p.int_CUST_PART = 0 THEN p.int_PRICE - p.int_PRICE_REMISE"
            + " ELSE p.int_CUST_PART - p.int_PRICE_REMISE END)";

    /**
     * Demande du 28/10 (point 16) : ventes differees ANNULEES (annulation ou modification de la vente). Elles etaient
     * absentes du releve ; elles y figurent maintenant deux fois : la vente (debit, a sa date) et son annulation
     * (credit, a la date d'annulation).
     */
    private static final String VENTES_ANNULEES = " FROM t_preenregistrement_compte_client tp"
            + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = tp.lg_PREENREGISTREMENT_ID"
            + " JOIN t_compte_client cc ON cc.lg_COMPTE_CLIENT_ID = tp.lg_COMPTE_CLIENT_ID"
            + " JOIN t_client c ON c.lg_CLIENT_ID = cc.lg_CLIENT_ID JOIN t_user u ON u.lg_USER_ID = tp.lg_USER_ID"
            + " WHERE tp.str_STATUT IN ('delete', 'is_Closed') AND p.b_IS_CANCEL = 1 AND p.int_PRICE > 0"
            + " AND p.str_STATUT = 'is_Closed' AND p.dt_ANNULER IS NOT NULL AND " + PART_DIFFEREE + " > 0"
            + " AND u.lg_EMPLACEMENT_ID = ?1 AND (?2 = '' OR c.lg_CLIENT_ID = ?2)";

    /** Reglements de differes : mouvements de type « Reglements differes », client = organisme. */
    private static final String REGLEMENTS = " FROM mvttransaction m LEFT JOIN t_client c ON c.lg_CLIENT_ID = m.organisme"
            + " WHERE m.typeMvtCaisseId = '" + Constant.MVT_REGLE_DIFF + "' AND m.checked = 1"
            + " AND m.lg_EMPLACEMENT_ID = ?1 AND (?2 = '' OR m.organisme = ?2)";

    /**
     * Plan du 10/11, point 4 : solde de chaque client au debut de la periode, par identifiant de client (deux clients
     * de meme nom restent separes), calcule exactement comme le solde global (ventes : part differee moins l'acompte,
     * DETTE_DIFFEREE) : la somme des soldes des clients est le solde au debut du releve. Remplit aussi les noms.
     */
    @SuppressWarnings("unchecked")
    private static java.util.Map<String, Long> soldesDebutParIdClient(EntityManager em, String emplacement,
            String client, java.sql.Timestamp debut, java.util.Map<String, String> noms) {
        java.util.Map<String, Long> soldes = new java.util.HashMap<>();
        String nom = "CONCAT_WS(' ', c.str_FIRST_NAME, c.str_LAST_NAME)";
        java.util.function.BiConsumer<String, Integer> cumuler = (sql, signe) -> {
            for (Object[] r : (List<Object[]>) em.createNativeQuery(sql).setParameter(1, emplacement)
                    .setParameter(2, client).setParameter(3, debut).getResultList()) {
                String id = r[0] == null ? "" : (String) r[0];
                soldes.merge(id, signe * ((Number) r[2]).longValue(), Long::sum);
                if (r[1] != null) {
                    noms.putIfAbsent(id, (String) r[1]);
                }
            }
        };
        cumuler.accept("SELECT c.lg_CLIENT_ID, " + nom + ", COALESCE(SUM(" + DETTE_DIFFEREE + "), 0)" + VENTES_DIFFEREES
                + " AND p.dt_UPDATED < ?3 GROUP BY c.lg_CLIENT_ID", 1);
        cumuler.accept("SELECT c.lg_CLIENT_ID, " + nom + ", COALESCE(SUM(" + PART_DIFFEREE + "), 0)" + VENTES_ANNULEES
                + " AND p.dt_UPDATED < ?3 GROUP BY c.lg_CLIENT_ID", 1);
        cumuler.accept("SELECT c.lg_CLIENT_ID, " + nom + ", COALESCE(SUM(" + PART_DIFFEREE + "), 0)" + VENTES_ANNULEES
                + " AND p.dt_ANNULER < ?3 GROUP BY c.lg_CLIENT_ID", -1);
        cumuler.accept("SELECT m.organisme, MAX(" + nom + "), COALESCE(SUM(m.montantRegle), 0)" + REGLEMENTS
                + " AND m.createdAt < ?3 GROUP BY m.organisme", -1);
        return soldes;
    }

    private static long nombre(Object o) {
        return o == null ? 0 : Math.round(((Number) o).doubleValue());
    }

    /**
     * Plan du 10/11, point 4 : produits d'une vente differee (ou annulee) du releve, pour le volet de droite. Limite a
     * l'emplacement de l'utilisateur, comme le releve.
     */
    @Override
    @SuppressWarnings("unchecked")
    public JSONObject detailVenteReleve(String venteId) {
        try {
            String emplacement = sessionHelperService.getCurrentUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            EntityManager em = getEmg();
            List<Object[]> v = em.createNativeQuery("SELECT p.str_REF, DATE_FORMAT(p.dt_UPDATED, '%d/%m/%Y %H:%i'),"
                    + " p.int_PRICE AS montant_vente, p.int_PRICE_REMISE AS remise, p.b_IS_CANCEL AS annulee, tp.int_PRICE AS part_differee,"
                    + " tp.int_PRICE_RESTE AS reste," + " CONCAT_WS(' ', c.str_FIRST_NAME, c.str_LAST_NAME)"
                    + " FROM t_preenregistrement p JOIN t_preenregistrement_compte_client tp"
                    + " ON tp.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
                    + " JOIN t_compte_client cc ON cc.lg_COMPTE_CLIENT_ID = tp.lg_COMPTE_CLIENT_ID"
                    + " JOIN t_client c ON c.lg_CLIENT_ID = cc.lg_CLIENT_ID JOIN t_user u ON u.lg_USER_ID = tp.lg_USER_ID"
                    + " WHERE p.lg_PREENREGISTREMENT_ID = ?1 AND u.lg_EMPLACEMENT_ID = ?2").setParameter(1, venteId)
                    .setParameter(2, emplacement).setMaxResults(1).getResultList();
            if (v.isEmpty()) {
                return new JSONObject().put("success", false).put("msg", "Vente introuvable.");
            }
            Object[] e = v.get(0);
            JSONArray produits = new JSONArray();
            long total = 0;
            for (Object[] l : (List<Object[]>) em
                    .createNativeQuery("SELECT f.int_CIP, f.str_NAME, d.int_QUANTITY, d.int_PRICE_UNITAIR, d.int_PRICE"
                            + " FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                            + " WHERE d.lg_PREENREGISTREMENT_ID = ?1 ORDER BY d.dt_CREATED, d.lg_PREENREGISTREMENT_DETAIL_ID")
                    .setParameter(1, venteId).getResultList()) {
                produits.put(new JSONObject().put("cip", l[0] == null ? "" : l[0])
                        .put("libelle", l[1] == null ? "" : l[1]).put("quantite", nombre(l[2]))
                        .put("prixUnitaire", nombre(l[3])).put("montant", nombre(l[4])));
                total += nombre(l[4]);
            }
            return new JSONObject().put("success", true).put("type", "VENTE").put("reference", e[0]).put("date", e[1])
                    .put("montant", nombre(e[2])).put("remise", nombre(e[3]))
                    .put("annulee", e[4] instanceof Boolean ? (Boolean) e[4] : nombre(e[4]) != 0)
                    .put("partDifferee", nombre(e[5])).put("reste", nombre(e[6]))
                    .put("client", e[7] == null ? "" : e[7]).put("totalProduits", total).put("produits", produits);
        } catch (Exception ex) {
            LOG.log(Level.SEVERE, "detail de vente du releve", ex);
            return new JSONObject().put("success", false).put("msg", "Le détail n'a pas pu être lu.");
        }
    }

    /**
     * Plan du 10/11, point 4 : detail d'un reglement de differe du releve (dossier de reglement) : montant, date, mode,
     * operateur, et une ligne par vente reglee (numero, date, part reglee). Limite a l'emplacement de l'utilisateur.
     */
    @Override
    @SuppressWarnings("unchecked")
    public JSONObject detailReglementReleve(String dossierId) {
        try {
            String emplacement = sessionHelperService.getCurrentUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            EntityManager em = getEmg();
            List<Object[]> v = em
                    .createNativeQuery("SELECT dr.dbl_AMOUNT, DATE_FORMAT(dr.dt_CREATED, '%d/%m/%Y %H:%i'),"
                            + " CONCAT_WS(' ', u.str_FIRST_NAME, u.str_LAST_NAME),"
                            + " (SELECT mr.str_NAME FROM t_reglement r JOIN t_mode_reglement mr ON mr.lg_MODE_REGLEMENT_ID = r.lg_MODE_REGLEMENT_ID"
                            + " WHERE r.str_REF_RESSOURCE = dr.lg_DOSSIER_REGLEMENT_ID LIMIT 1), m.montantRegle, m.reference"
                            + " FROM t_dossier_reglement dr JOIN mvttransaction m ON m.pkey = dr.lg_DOSSIER_REGLEMENT_ID"
                            + " LEFT JOIN t_user u ON u.lg_USER_ID = dr.lg_USER_ID"
                            + " WHERE dr.lg_DOSSIER_REGLEMENT_ID = ?1 AND m.lg_EMPLACEMENT_ID = ?2")
                    .setParameter(1, dossierId).setParameter(2, emplacement).setMaxResults(1).getResultList();
            if (v.isEmpty()) {
                return new JSONObject().put("success", false).put("msg", "Règlement introuvable.");
            }
            Object[] e = v.get(0);
            JSONArray ventes = new JSONArray();
            long total = 0;
            for (Object[] l : (List<Object[]>) em.createNativeQuery(
                    "SELECT p.str_REF, DATE_FORMAT(p.dt_UPDATED, '%d/%m/%Y'), d.dbl_AMOUNT, tp.int_PRICE_RESTE,"
                            + " p.lg_PREENREGISTREMENT_ID FROM t_dossier_reglement_detail d"
                            + " JOIN t_preenregistrement_compte_client tp ON tp.lg_PREENREGISTREMENT_COMPTE_CLIENT_ID = d.str_REF"
                            + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = tp.lg_PREENREGISTREMENT_ID"
                            + " WHERE d.lg_DOSSIER_REGLEMENT_ID = ?1 ORDER BY p.dt_UPDATED, p.str_REF")
                    .setParameter(1, dossierId).getResultList()) {
                ventes.put(new JSONObject().put("reference", l[0]).put("date", l[1]).put("montant", nombre(l[2]))
                        .put("resteActuel", nombre(l[3])).put("venteId", l[4]));
                total += nombre(l[2]);
            }
            return new JSONObject().put("success", true).put("type", "REGLEMENT").put("montant", nombre(e[0]))
                    .put("date", e[1]).put("operateur", e[2] == null ? "" : e[2]).put("mode", e[3] == null ? "" : e[3])
                    .put("montantRegle", nombre(e[4])).put("reference", e[5] == null ? "" : e[5])
                    .put("totalVentes", total).put("ventes", ventes);
        } catch (Exception ex) {
            LOG.log(Level.SEVERE, "detail de reglement du releve", ex);
            return new JSONObject().put("success", false).put("msg", "Le détail n'a pas pu être lu.");
        }
    }

    /**
     * Plan du 19/11 (BFR) : ce que les clients doivent au titre des differes, tous clients, a cet instant ; meme calcul
     * que le solde global du releve des differes (ventes differees moins acompte, moins reglements).
     */
    static long soldeDifferes(EntityManager em, String emplacement) {
        Number ventes = (Number) em
                .createNativeQuery("SELECT COALESCE(SUM(" + DETTE_DIFFEREE + "), 0)" + VENTES_DIFFEREES)
                .setParameter(1, emplacement).setParameter(2, "").getSingleResult();
        Number regles = (Number) em.createNativeQuery("SELECT COALESCE(SUM(m.montantRegle), 0)" + REGLEMENTS)
                .setParameter(1, emplacement).setParameter(2, "").getSingleResult();
        return ventes.longValue() - regles.longValue();
    }

    /** Point 16 : solde de chaque client au debut de la periode (ventes, annulations, reglements anterieurs). */
    @SuppressWarnings("unchecked")
    private static java.util.Map<String, Long> soldesDebutParClient(EntityManager em, String emplacement, String client,
            java.sql.Timestamp debut) {
        java.util.Map<String, Long> soldes = new java.util.HashMap<>();
        String nom = "CONCAT_WS(' ', c.str_FIRST_NAME, c.str_LAST_NAME)";
        java.util.function.BiConsumer<String, Integer> cumuler = (sql, signe) -> {
            for (Object[] r : (List<Object[]>) em.createNativeQuery(sql).setParameter(1, emplacement)
                    .setParameter(2, client).setParameter(3, debut).getResultList()) {
                soldes.merge(r[0] == null ? "" : (String) r[0], signe * ((Number) r[1]).longValue(), Long::sum);
            }
        };
        cumuler.accept("SELECT " + nom + ", COALESCE(SUM(tp.int_PRICE), 0)" + VENTES_DIFFEREES
                + " AND p.dt_UPDATED < ?3 GROUP BY c.lg_CLIENT_ID", 1);
        cumuler.accept("SELECT " + nom + ", COALESCE(SUM(" + PART_DIFFEREE + "), 0)" + VENTES_ANNULEES
                + " AND p.dt_UPDATED < ?3 GROUP BY c.lg_CLIENT_ID", 1);
        cumuler.accept("SELECT " + nom + ", COALESCE(SUM(" + PART_DIFFEREE + "), 0)" + VENTES_ANNULEES
                + " AND p.dt_ANNULER < ?3 GROUP BY c.lg_CLIENT_ID", -1);
        cumuler.accept("SELECT " + nom + ", COALESCE(SUM(m.montantRegle), 0)" + REGLEMENTS
                + " AND m.createdAt < ?3 GROUP BY m.organisme", -1);
        return soldes;
    }

    @Override
    @SuppressWarnings("unchecked")
    public JSONObject releveDifferes(LocalDate du, LocalDate au, String clientId) {
        try {
            String emplacement = sessionHelperService.getCurrentUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            String client = clientId == null ? "" : clientId.trim();
            java.sql.Timestamp debut = java.sql.Timestamp.valueOf(du.atStartOfDay());
            java.sql.Timestamp fin = java.sql.Timestamp.valueOf(au.plusDays(1).atStartOfDay());
            EntityManager em = getEmg();
            Number ventesAvant = (Number) em
                    .createNativeQuery("SELECT COALESCE(SUM(" + DETTE_DIFFEREE + "), 0)" + VENTES_DIFFEREES
                            + " AND p.dt_UPDATED < ?3")
                    .setParameter(1, emplacement).setParameter(2, client).setParameter(3, debut).getSingleResult();
            Number reglesAvant = (Number) em
                    .createNativeQuery("SELECT COALESCE(SUM(m.montantRegle), 0)" + REGLEMENTS + " AND m.createdAt < ?3")
                    .setParameter(1, emplacement).setParameter(2, client).setParameter(3, debut).getSingleResult();
            List<ReleveDifferes.Operation> ops = new ArrayList<>();
            for (Object[] r : (List<Object[]>) em
                    .createNativeQuery(
                            "SELECT p.dt_UPDATED, p.str_REF," + " CONCAT_WS(' ', c.str_FIRST_NAME, c.str_LAST_NAME), "
                                    + DETTE_DIFFEREE + ", c.lg_CLIENT_ID, p.lg_PREENREGISTREMENT_ID" + VENTES_DIFFEREES
                                    + " AND p.dt_UPDATED >= ?3 AND p.dt_UPDATED < ?4")
                    .setParameter(1, emplacement).setParameter(2, client).setParameter(3, debut).setParameter(4, fin)
                    .setMaxResults(20000).getResultList()) {
                ops.add(new ReleveDifferes.Operation(((java.sql.Timestamp) r[0]).toLocalDateTime(), "Vente différée",
                        (String) r[1], (String) r[2], ((Number) r[3]).longValue(), 0).de((String) r[4], (String) r[5]));
            }
            for (Object[] r : (List<Object[]>) em
                    .createNativeQuery("SELECT m.createdAt, m.reference,"
                            + " CONCAT_WS(' ', c.str_FIRST_NAME, c.str_LAST_NAME), m.montantRegle, m.organisme, m.pkey"
                            + REGLEMENTS + " AND m.createdAt >= ?3 AND m.createdAt < ?4")
                    .setParameter(1, emplacement).setParameter(2, client).setParameter(3, debut).setParameter(4, fin)
                    .setMaxResults(20000).getResultList()) {
                ops.add(new ReleveDifferes.Operation(((java.sql.Timestamp) r[0]).toLocalDateTime(), "Règlement",
                        (String) r[1], (String) r[2], 0, r[3] == null ? 0 : ((Number) r[3]).longValue())
                                .de((String) r[4], (String) r[5]));
            }
            /* point 16 : ventes annulees, vente puis annulation */
            Number annuleesAvant = (Number) em
                    .createNativeQuery("SELECT COALESCE(SUM(" + PART_DIFFEREE + "), 0)" + VENTES_ANNULEES
                            + " AND p.dt_UPDATED < ?3")
                    .setParameter(1, emplacement).setParameter(2, client).setParameter(3, debut).getSingleResult();
            Number annulationsAvant = (Number) em
                    .createNativeQuery("SELECT COALESCE(SUM(" + PART_DIFFEREE + "), 0)" + VENTES_ANNULEES
                            + " AND p.dt_ANNULER < ?3")
                    .setParameter(1, emplacement).setParameter(2, client).setParameter(3, debut).getSingleResult();
            for (Object[] r : (List<Object[]>) em.createNativeQuery("SELECT p.dt_UPDATED, p.dt_ANNULER, p.str_REF,"
                    + " CONCAT_WS(' ', c.str_FIRST_NAME, c.str_LAST_NAME), " + PART_DIFFEREE
                    + ", c.lg_CLIENT_ID, p.lg_PREENREGISTREMENT_ID" + VENTES_ANNULEES
                    + " AND ((p.dt_UPDATED >= ?3 AND p.dt_UPDATED < ?4) OR (p.dt_ANNULER >= ?3 AND p.dt_ANNULER < ?4))")
                    .setParameter(1, emplacement).setParameter(2, client).setParameter(3, debut).setParameter(4, fin)
                    .setMaxResults(20000).getResultList()) {
                LocalDateTime vente = ((java.sql.Timestamp) r[0]).toLocalDateTime();
                LocalDateTime annulation = ((java.sql.Timestamp) r[1]).toLocalDateTime();
                long montant = ((Number) r[4]).longValue();
                if (!vente.isBefore(debut.toLocalDateTime()) && vente.isBefore(fin.toLocalDateTime())) {
                    ops.add(new ReleveDifferes.Operation(vente, "Vente différée (annulée ensuite)", (String) r[2],
                            (String) r[3], montant, 0, "VENTE").de((String) r[5], (String) r[6]));
                }
                if (!annulation.isBefore(debut.toLocalDateTime()) && annulation.isBefore(fin.toLocalDateTime())) {
                    ops.add(new ReleveDifferes.Operation(annulation, "Annulation de la vente", (String) r[2],
                            (String) r[3], 0, montant, "ANNULATION").de((String) r[5], (String) r[6]));
                }
            }
            long soldeInitial = ventesAvant.longValue() + annuleesAvant.longValue() - annulationsAvant.longValue()
                    - reglesAvant.longValue();
            /*
             * plan du 10/11, point 4 : releve groupe par client (ecran, PDF et Excel) ; le solde au debut reste le
             * solde global, la somme des soldes des clients doit lui etre egale
             */
            java.util.Map<String, String> noms = new java.util.HashMap<>();
            JSONObject releve = ReleveDifferes
                    .releveParClient(soldesDebutParIdClient(em, emplacement, client, debut, noms), noms, ops);
            if (releve.getLong("soldeInitial") != soldeInitial) {
                LOG.log(Level.WARNING, "releve des differes : somme des soldes des clients {0} <> solde global {1}",
                        new Object[] { releve.getLong("soldeInitial"), soldeInitial });
            }
            releve.put("soldeGlobalDebut", soldeInitial);
            return releve;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "releve des differes", e);
            return new JSONObject().put("success", false).put("msg", "Le relevé n'a pas pu être calculé.");
        }
    }
}
