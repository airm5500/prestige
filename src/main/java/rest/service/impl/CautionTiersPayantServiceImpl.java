package rest.service.impl;

import commonTasks.dto.MvtCaisseDTO;
import commonTasks.dto.VenteDTO;
import dal.Caution;
import dal.CautionHistorique;
import dal.Caution_;
import dal.TClient;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClientTiersPayent;
import dal.TTiersPayant;
import dal.TTiersPayant_;
import dal.TTypeMvtCaisse;
import dal.TUser;
import java.text.SimpleDateFormat;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import org.apache.commons.collections4.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.CaisseService;
import rest.service.CautionTiersPayantService;
import rest.service.SessionHelperService;
import rest.service.dto.AddCautionDTO;
import rest.service.dto.CautionDTO;
import rest.service.dto.CautionHistoriqueDTO;
import util.Constant;
import util.DateUtil;
import util.FunctionUtils;
import util.NumberUtils;

/**
 *
 * @author koben
 */
@Stateless
public class CautionTiersPayantServiceImpl implements CautionTiersPayantService {

    private final SimpleDateFormat dateFormat = new SimpleDateFormat("dd/MM/yyyy");
    private final SimpleDateFormat heureFormat = new SimpleDateFormat("HH:mm");
    private static final Logger LOG = Logger.getLogger(CautionTiersPayantServiceImpl.class.getName());
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private SessionHelperService sessionHelperService;
    @EJB
    private CaisseService caisseService;

    @Override
    public JSONObject addCaution(AddCautionDTO addCaution) throws Exception {

        TTiersPayant tTiersPayant = this.em.find(TTiersPayant.class, addCaution.getTiersPayantId());

        Caution caution = tTiersPayant.getCaution();
        if (caution != null) {
            verrouiller(caution);
        }
        int amount = addCaution.getMontant();
        /* contre-verification Codex (13/12) : un versement est positif ; une baisse passe par « Modifier » (update) */
        if (amount <= 0) {
            return new JSONObject().put("success", false).put("msg",
                    "Le versement doit être supérieur à 0 : pour baisser une caution, utilisez « Ajouter » sur sa ligne avec un montant négatif.");
        }
        /*
         * plan du 24/12, point 1 : un second versement ne change jamais le type ; refuse avant le mouvement de caisse
         */
        String refus = refusVersement(caution == null ? null : caution.isDeductible(), addCaution.getDeductible());
        if (refus != null) {
            return new JSONObject().put("success", false).put("msg", refus);
        }
        /* demande du 13/12 : le mouvement de caisse d'abord ; refuse (caisse fermee...), la caution ne change pas */
        JSONObject mvt = caisseService.createMvt(buildCaisseDTO(amount), sessionHelperService.getCurrentUser());
        if (!mvt.optBoolean("success")) {
            return mvt;
        }
        if (Objects.isNull(caution)) {
            createNewCaution(tTiersPayant, amount, !Boolean.FALSE.equals(addCaution.getDeductible()));
        } else {
            addCautionHistorique(caution, amount);
            caution.setMontant(caution.getMontant() + amount);
            caution.setUpdatedAt(LocalDateTime.now());
            em.merge(caution);
        }
        return mvt;
    }

    @Override
    public JSONObject update(AddCautionDTO addCaution) throws Exception {
        JSONObject json = new JSONObject();
        int amount = addCaution.getMontant();
        if (amount == 0) {
            return json.put("success", false).put("msg", "Le montant 0 n'est pas permis");
        }
        Caution caution = this.em.find(Caution.class, addCaution.getIdCaution());
        verrouiller(caution);
        int montant = caution.getMontant() + amount;
        String refus = refusAjustement(caution.getMontant(), amount);
        if (refus != null) {
            return json.put("success", false).put("msg", refus);
        }

        /*
         * demande du 13/12 (ferke) : une baisse (-2000) etait refusee par la caisse (« montant superieur a 0 ») APRES
         * que la caution eut ete baissee et l'historique ecrit : caution modifiee sans trace en caisse. Le mouvement
         * est fait d'abord (en sortie pour une baisse) ; refuse, la caution ne change pas.
         */
        JSONObject mvt = caisseService.createMvt(buildCaisseDTO(amount), sessionHelperService.getCurrentUser());
        if (!mvt.optBoolean("success")) {
            return mvt;
        }
        addCautionHistorique(caution, amount);
        caution.setMontant(montant);
        caution.setUpdatedAt(LocalDateTime.now());
        em.merge(caution);
        return mvt;

    }

    /*
     * Une caution ne passe plus sous 0 (retour du 02/11) : un retrait au-dela du solde est refuse, un versement est
     * toujours accepte (avant, une caution negative ne pouvait meme plus etre remontee).
     */
    static String refusAjustement(int solde, int ajustement) {
        if (ajustement >= 0 || solde + ajustement >= 0) {
            return null;
        }
        return "La caution ne peut pas passer sous 0 : solde " + NumberUtils.formatLongToString(solde)
                + " F, retrait demandé " + NumberUtils.formatLongToString(-ajustement) + " F.";
    }

    /** Part de la vente prise sur la caution : jamais plus que le solde, jamais negative. */
    static int partCaution(int solde, int montantVente) {
        return Math.max(0, Math.min(solde, montantVente));
    }

    /**
     * Refus de cloturer quand la part caution depasse le solde (consomme entre-temps, par exemple sur un autre poste).
     */
    static String refusVente(int solde, int partCaution) {
        if (partCaution <= solde) {
            return null;
        }
        return "Caution insuffisante : solde " + NumberUtils.formatLongToString(Math.max(0, solde))
                + " F, part caution de la vente " + NumberUtils.formatLongToString(partCaution)
                + " F. Recalculez le net de la vente.";
    }

    /**
     * Part que la vente d'origine rend a la caution quand sa modification est cloturee : elle compte comme disponible
     * pour la nouvelle vente, sinon le client paie une seconde fois ce que la caution avait deja paye. Zero hors de ce
     * cas : vente ordinaire, origine deja annulee (part deja rendue), autre caution ou caution informative.
     */
    static int partRendue(EntityManager em, TPreenregistrement vente, Caution caution) {
        if (caution == null || !Boolean.TRUE.equals(vente.getCopy()) || vente.getLgPARENTID() == null) {
            return 0;
        }
        TPreenregistrement origine = em.find(TPreenregistrement.class, vente.getLgPARENTID());
        if (origine == null || origine.getCaution() == null) {
            return 0;
        }
        Number part = (Number) em.createQuery(
                "SELECT SUM(o.intPRICE) FROM TPreenregistrementCompteClientTiersPayent o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1")
                .setParameter(1, origine.getLgPREENREGISTREMENTID()).getSingleResult();
        return partRendue(caution.isDeductible(), caution.getId(), origine.getCaution().getId(),
                Boolean.TRUE.equals(origine.getBISCANCEL()), part == null ? 0 : part.intValue());
    }

    static int partRendue(boolean deductible, String caution, String cautionOrigine, boolean origineAnnulee, int part) {
        return deductible && !origineAnnulee && Objects.equals(caution, cautionOrigine) ? Math.max(0, part) : 0;
    }

    static final String TYPE_DEDUCTIBLE = "DEDUCTIBLE";
    static final String TYPE_INFORMATIVE = "INFORMATIVE";

    static String libelleType(boolean deductible) {
        return deductible ? "déductible" : "informative";
    }

    /** Filtre par type : vrai deductibles, faux informatives, null toutes (vide ou valeur inconnue). */
    static Boolean filtreType(String type) {
        if (TYPE_DEDUCTIBLE.equalsIgnoreCase(StringUtils.trim(type))) {
            return Boolean.TRUE;
        }
        return TYPE_INFORMATIVE.equalsIgnoreCase(StringUtils.trim(type)) ? Boolean.FALSE : null;
    }

    /**
     * Refus d'un versement dont le type demande n'est pas celui de la caution existante ; type absent (anciens postes,
     * mobile) : accepte, la caution garde son type.
     */
    static String refusVersement(Boolean typeActuel, Boolean typeDemande) {
        if (typeActuel == null || typeDemande == null || typeActuel.equals(typeDemande)) {
            return null;
        }
        return "Ce tiers-payant a déjà une caution " + libelleType(typeActuel) + " : versez avec le type « "
                + libelleType(typeActuel) + " », ou changez d'abord le type de la caution dans la liste.";
    }

    /** Refus de changer le type d'une caution deja consommee par des ventes. */
    static String refusChangementType(int conso) {
        if (conso == 0) {
            return null;
        }
        return "Le type ne peut plus changer : des ventes ont déjà été prises sur cette caution ("
                + NumberUtils.formatLongToString(conso) + " F).";
    }

    /** Refus de cloturer une vente calculee sur une caution devenue informative depuis. */
    static String refusCautionInformative(boolean deductible) {
        return deductible ? null : "La caution de ce compte est maintenant informative. Recalculez le net de la vente.";
    }

    @Override
    public JSONObject changerType(String idCaution, Boolean deductible) {
        JSONObject json = new JSONObject();
        if (deductible == null) {
            return json.put("success", false).put("msg", "Type de caution non précisé");
        }
        /* verrou : une vente en cours de cloture et le changement de type passent l'un apres l'autre */
        Caution caution = em.find(Caution.class, idCaution);
        if (caution == null) {
            return json.put("success", false).put("msg", "Caution introuvable : rechargez la liste");
        }
        verrouiller(caution);
        if (caution.isDeductible() == deductible) {
            return json.put("success", true).put("msg", "La caution est déjà " + libelleType(deductible));
        }
        String refus = refusChangementType(caution.getConso());
        if (refus != null) {
            return json.put("success", false).put("msg", refus);
        }
        caution.setDeductible(deductible);
        caution.setUpdatedAt(LocalDateTime.now());
        em.merge(caution);
        return json.put("success", true).put("msg", "Caution " + libelleType(deductible));
    }

    private void addCautionHistorique(Caution caution, int amount) {
        CautionHistorique cautionHistorique = new CautionHistorique();
        cautionHistorique.setCaution(caution);
        cautionHistorique.setMontant(amount);
        cautionHistorique.setUser(sessionHelperService.getCurrentUser());
        em.persist(cautionHistorique);
    }

    private void createNewCaution(TTiersPayant tTiersPayant, int amount, boolean deductible) {
        if (amount > 0) {
            Caution caution = new Caution();
            caution.setId(tTiersPayant.getLgTIERSPAYANTID());
            caution.setTiersPayant(tTiersPayant);
            caution.setMontant(amount);
            caution.setConso(0);
            caution.setDeductible(deductible);
            caution.setUser(sessionHelperService.getCurrentUser());

            CautionHistorique cautionHistorique = new CautionHistorique();
            cautionHistorique.setCaution(caution);
            cautionHistorique.setUser(caution.getUser());
            cautionHistorique.setMontant(caution.getMontant());
            caution.getHistoriques().add(cautionHistorique);
            em.persist(caution);
        }

    }

    @Override
    public JSONObject supprimerCaution(String idCaution) throws Exception {
        JSONObject json = new JSONObject();
        Caution caution = this.em.find(Caution.class, idCaution);
        verrouiller(caution);
        if (caution.getConso() > 0) {
            return json.put("success", false).put("msg", "Impossible de supprimer il y a des ventes liées");
        }
        /*
         * contre-verification Codex (13/12) : le refus de la caisse (caisse fermee) etait ignore et la caution
         * supprimee sans trace ; la sortie de caisse est faite d'abord, refusee la caution est gardee
         */
        if (caution.getMontant() > 0) {
            JSONObject mvt = caisseService.createMvt(buildCaisseDTO((-1) * caution.getMontant()),
                    sessionHelperService.getCurrentUser());
            if (!mvt.optBoolean("success")) {
                return mvt;
            }
        }
        em.remove(caution);
        return json.put("success", true).put("msg", "Opération effectuée");

    }

    @Override
    public void verrouiller(Caution caution) {
        em.refresh(caution, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
    }

    @Override
    public void updateCaution(Caution caution, int saleAmount) {
        caution.setMontant(caution.getMontant() - saleAmount);
        caution.setConso(caution.getConso() + saleAmount);
        caution.setUpdatedAt(LocalDateTime.now());
        em.merge(caution);
    }

    @Override
    public List<CautionDTO> fetch(String tiersPayantId, String type, int start, int limit, boolean all) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Caution> cq = cb.createQuery(Caution.class);
        Root<Caution> root = cq.from(Caution.class);
        cq.select(root).orderBy(cb.desc(root.get(Caution_.updatedAt)));
        List<Predicate> predicates = buidPredicates(cb, root, tiersPayantId, type);
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));

        TypedQuery<Caution> q = em.createQuery(cq);
        if (!all) {
            q.setFirstResult(start);
            q.setMaxResults(limit);
        }
        return q.getResultStream().map(this::buildFromEntity).collect(Collectors.toList());
    }

    @Override
    public JSONObject fetch(String tiersPayantId, String type, int start, int limit) {
        return FunctionUtils.returnData(fetch(tiersPayantId, type, start, limit, true),
                fetchCount(tiersPayantId, type));
    }

    private List<Predicate> buidPredicates(CriteriaBuilder cb, Root<Caution> root, String tiersPayantId, String type) {
        List<Predicate> predicates = new ArrayList<>();
        if (!StringUtils.isEmpty(tiersPayantId)) {
            predicates.add(cb.equal(root.get(Caution_.tiersPayant).get(TTiersPayant_.lgTIERSPAYANTID), tiersPayantId));
        }
        Boolean deductible = filtreType(type);
        if (deductible != null) {
            predicates.add(cb.equal(root.get("deductible"), deductible));
        }
        return predicates;
    }

    private long fetchCount(String tiersPayantId, String type) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Long> cq = cb.createQuery(Long.class);
        Root<Caution> root = cq.from(Caution.class);
        cq.select(cb.count(root));
        List<Predicate> predicates = buidPredicates(cb, root, tiersPayantId, type);
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));

        TypedQuery<Long> q = em.createQuery(cq);

        return q.getSingleResult();
    }

    private CautionDTO buildFromEntity(Caution c) {
        TTiersPayant payant = c.getTiersPayant();
        TUser user = c.getUser();
        CautionDTO caution = new CautionDTO();
        caution.setId(c.getId());
        caution.setConso(c.getConso());
        caution.setMontant(c.getMontant());
        caution.setDeductible(c.isDeductible());
        caution.setTiersPayantName(payant.getStrNAME());
        caution.setMvtDate(c.getMvtDate().format(DateTimeFormatter.ofPattern("dd/MM/YYYY HH:mm")));
        caution.setUpdatedAt(c.getUpdatedAt().format(DateTimeFormatter.ofPattern("dd/MM/YYYY HH:mm")));
        caution.setUser(user.getStrFIRSTNAME().concat(" ").concat(user.getStrLASTNAME()));
        caution.setCautionHistoriques(c.getHistoriques().stream()
                .sorted(Comparator.comparing(CautionHistorique::getMvtDate, Comparator.reverseOrder()))
                .map(this::buildCautionHistoriqueFromEntity).collect(Collectors.toList()));
        return caution;

    }

    private CautionHistoriqueDTO buildCautionHistoriqueFromEntity(CautionHistorique c) {
        TUser user = c.getUser();
        CautionHistoriqueDTO caution = new CautionHistoriqueDTO();
        caution.setMontant(c.getMontant());
        caution.setMvtDate(c.getMvtDate().format(DateTimeFormatter.ofPattern("dd/MM/YYYY HH:mm")));
        caution.setUser(user.getStrFIRSTNAME().concat(" ").concat(user.getStrLASTNAME()));
        return caution;

    }

    @Override
    public List<VenteDTO> getVentes(String idCaution, String dtStart, String dtEnd) {
        if (StringUtils.isEmpty(dtStart)) {
            dtStart = LocalDate.now().minusYears(1).toString();
        }
        if (StringUtils.isEmpty(dtEnd)) {
            dtEnd = LocalDate.now().toString();
        }
        TypedQuery<TPreenregistrement> query = em.createQuery(
                "SELECT o FROM TPreenregistrement o WHERE o.caution.id=?1 AND FUNCTION('DATE',o.dtUPDATED) BETWEEN ?2 AND ?3 AND o.strSTATUT=?4",
                TPreenregistrement.class);
        query.setParameter(1, idCaution);
        query.setParameter(2, dateOu(dtStart, LocalDate.now().minusYears(1)));
        query.setParameter(3, dateOu(dtEnd, LocalDate.now()));
        query.setParameter(4, Constant.STATUT_IS_CLOSED);
        return query.getResultStream()
                .sorted(Comparator.comparing(TPreenregistrement::getDtUPDATED, Comparator.reverseOrder()))
                .map(this::buildVente).collect(Collectors.toList());
    }

    @Override
    public JSONObject getVentesView(String idCaution, String dtStart, String dtEnd) {
        return FunctionUtils.returnData(getVentes(idCaution, dtStart, dtEnd));
    }

    private VenteDTO buildVente(TPreenregistrement tp) {
        VenteDTO vente = new VenteDTO();
        vente.setLgPREENREGISTREMENTID(tp.getLgPREENREGISTREMENTID());
        vente.setStrREF(tp.getStrREF());
        vente.setStrREFTICKET(tp.getStrREFTICKET());
        vente.setIntPRICE(tp.getIntPRICE());
        vente.setIntPRICEREMISE(tp.getIntPRICEREMISE());
        vente.setStrTYPEVENTE(tp.getStrTYPEVENTE());
        vente.setIntCUSTPART(tp.getIntCUSTPART());
        vente.setDtUPDATED(dateFormat.format(tp.getDtUPDATED()));
        vente.setHeure(heureFormat.format(tp.getDtUPDATED()));
        vente.setDtCREATED(dateFormat.format(tp.getDtUPDATED()));
        vente.setHEUREVENTE(heureFormat.format(tp.getDtUPDATED()));
        vente.setStrSTATUT(tp.getStrSTATUT());
        vente.setAvoir(tp.getBISAVOIR());
        vente.setCancel(tp.getBISCANCEL());
        vente.setSansbon(tp.getBWITHOUTBON());
        vente.setLgTYPEVENTEID(tp.getLgTYPEVENTEID().getLgTYPEVENTEID());
        vente.setCopy(tp.getCopy());
        vente.setMvdate(DateUtil.convertDateToDD_MM_YYYY(tp.getDtUPDATED()));
        TUser u = tp.getLgUSERCAISSIERID();
        vente.setUserCaissierName(u.getStrFIRSTNAME() + " " + u.getStrLASTNAME());
        TClient cl = tp.getClient();
        if (cl != null) {
            vente.setClientFullName(cl.getStrFIRSTNAME() + " " + cl.getStrLASTNAME());
        }
        try {

            vente.setDateAnnulation(dateFormat.format(tp.getDtANNULER()));
            vente.setHeureAnnulation(heureFormat.format(tp.getDtANNULER()));
        } catch (Exception e) {
        }
        Collection<TPreenregistrementCompteClientTiersPayent> c = tp
                .getTPreenregistrementCompteClientTiersPayentCollection();
        if (CollectionUtils.isNotEmpty(c)) {
            c.stream().findFirst().ifPresent(e -> {
                vente.setCaution(e.getIntPRICE());

            });
        }
        return vente;

    }

    private CautionHistoriqueDTO buildHistoriques(CautionHistorique cautionHistorique) {
        CautionHistoriqueDTO historique = new CautionHistoriqueDTO();
        historique.setId(cautionHistorique.getId());
        historique.setMontant(cautionHistorique.getMontant());
        historique.setMvtDate(cautionHistorique.getMvtDate().format(DateTimeFormatter.ofPattern("dd/MM/YYYY HH:mm")));
        TUser user = cautionHistorique.getUser();
        historique.setUser(user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
        return historique;
    }

    @Override
    public List<CautionHistoriqueDTO> getHistoriques(String idCaution, String dtStart, String dtEnd) {
        if (StringUtils.isEmpty(dtStart)) {
            dtStart = LocalDate.now().minusYears(1).toString();
        }
        if (StringUtils.isEmpty(dtEnd)) {
            dtEnd = LocalDate.now().toString();
        }
        TypedQuery<CautionHistorique> query = em.createQuery(
                "SELECT o FROM CautionHistorique o WHERE o.caution.id=?1 AND FUNCTION('DATE',o.mvtDate) BETWEEN ?2 AND ?3",
                CautionHistorique.class);
        query.setParameter(1, idCaution);
        query.setParameter(2, dateOu(dtStart, LocalDate.now().minusYears(1)));
        query.setParameter(3, dateOu(dtEnd, LocalDate.now()));
        return query.getResultStream()
                .sorted(Comparator.comparing(CautionHistorique::getMvtDate, Comparator.reverseOrder()))
                .map(this::buildHistoriques).collect(Collectors.toList());
    }

    @Override
    public JSONObject getHistoriquesView(String idCaution, String dtStart, String dtEnd) {
        return FunctionUtils.returnData(getHistoriques(idCaution, dtStart, dtEnd));
    }

    @Override
    public Caution getCautionById(String idCaution) {
        return em.find(Caution.class, idCaution);
    }

    private MvtCaisseDTO buildCaisseDTO(int montant) {

        MvtCaisseDTO caisse = new MvtCaisseDTO();
        caisse.setIdTypeMvt(Constant.CAUTION_ID);
        caisse.setBanque("");
        caisse.setLieux("");
        caisse.setNumPieceComptable("");
        caisse.setTaux(0);
        /* demande du 13/12 : un retrait part en sortie avec un montant positif (regle G2 : le type donne le sens) */
        caisse.setAmount(Math.abs(montant));
        caisse.setRetraitCaution(montant < 0);
        caisse.setCommentaire(montant < 0 ? "Retrait de caution" : "Versement de caution");
        caisse.setCodeMonnaie("Fr");
        caisse.setMvtDate(LocalDate.now().toString());
        caisse.setDateMvt(caisse.getMvtDate());
        caisse.setIdModeRegle(Constant.MODE_ESP);
        caisse.setIdTypeRegl(Constant.TYPE_REGLEMENT_ESPECE);
        return caisse;

    }

    /** Date saisie (AAAA-MM-JJ) ; vide ou illisible : la valeur par defaut de l'ecran (controle de saisie du 07/10). */
    private static java.sql.Date dateOu(String valeur, LocalDate defaut) {
        try {
            return java.sql.Date.valueOf(LocalDate.parse(valeur.trim()));
        } catch (Exception e) {
            return java.sql.Date.valueOf(defaut);
        }
    }
}
