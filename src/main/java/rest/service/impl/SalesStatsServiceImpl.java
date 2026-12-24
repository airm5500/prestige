/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.AyantDroitDTO;
import commonTasks.dto.ClientDTO;
import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.MagasinDTO;
import commonTasks.dto.Params;
import commonTasks.dto.SalesStatsParams;
import commonTasks.dto.SummaryDTO;
import commonTasks.dto.TicketDTO;
import commonTasks.dto.TiersPayantParams;
import commonTasks.dto.TvaDTO;
import commonTasks.dto.VenteDTO;
import commonTasks.dto.VenteDetailsDTO;
import dal.HMvtProduit;
import dal.Medecin_;
import dal.MvtTransaction;
import dal.MvtTransaction_;
import dal.TAyantDroit;
import dal.TClient;
import dal.TClient_;
import dal.TCompteClientTiersPayant;
import dal.TCompteClientTiersPayant_;
import dal.TEmplacement;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TFamilleStock_;
import dal.TFamille_;
import dal.TGrossiste_;
import dal.TNatureVente_;
import dal.TParameters;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClient;
import dal.TPreenregistrementCompteClientTiersPayent;
import dal.TPreenregistrementCompteClientTiersPayent_;
import dal.TPreenregistrementDetail;
import dal.TPreenregistrementDetail_;
import dal.TPreenregistrement_;
import dal.TTiersPayant_;
import dal.TTypeReglement_;
import dal.TTypeVente_;
import dal.TUser;
import dal.TUser_;
import dal.TZoneGeographique_;
import dal.enumeration.TypeTransaction;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.ListIterator;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.LongAdder;
import java.util.Objects;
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
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaDelete;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.CriteriaUpdate;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import javax.persistence.criteria.Subquery;
import org.apache.commons.collections4.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.CaisseService;
import rest.service.InventaireService;
import rest.service.SalesStatsService;
import rest.service.SessionHelperService;
import rest.service.SuggestionService;
import rest.service.VenteReglementService;
import rest.service.dto.builder.VenteDTOBuilder;
import rest.service.utils.CsvExportService;
import rest.service.utils.ReportExcelExportService;
import util.Constant;

/**
 *
 * @author Kobena
 */
@Stateless
public class SalesStatsServiceImpl implements SalesStatsService {

    private static final Logger LOG = Logger.getLogger(SalesStatsServiceImpl.class.getName());
    /*
     * Optimisation liste des préventes (affichage qui prenait ~13 s) : - dt_UPDATED >= CURDATE() AND < CURDATE()+1 jour
     * au lieu de DATE(dt_UPDATED)=DATE(NOW()) : la fonction sur la colonne empêchait MySQL d'utiliser un index et
     * forçait le balayage complet de la table - EXISTS sur t_preenregistrement_detail au lieu d'un JOIN + DISTINCT :
     * même filtre « au moins un article » sans multiplier puis dédoublonner Sémantique inchangée : préventes du jour,
     * statut demandé, nature <> 3, ayant au moins une ligne d'article.
     */
    /**
     * Ce qui fait qu'une vente est une VENTE EN ATTENTE, independamment de la periode observee.
     *
     * Definie ici une seule fois car DEUX traitements en dependent : l'ecran, qui affiche celles du jour, et le
     * traitement de nuit, qui archive puis supprime celles de la veille. Les ecrire deux fois les exposait a diverger
     * en silence - un statut ajoute d'un cote laisserait des ventes jamais tracees, une exclusion retiree de l'autre
     * ferait supprimer des devis. Aucun test ne signalerait l'ecart.
     *
     * Deux conditions :
     * <ul>
     * <li>nature de vente '3' exclue : un devis n'est pas une vente en attente ;</li>
     * <li>au moins une ligne de detail : une vente sans produit n'a rien a montrer ni a tracer.</li>
     * </ul>
     *
     * Les STATUTS, eux, sont partages via {@link #STATUTS_VENTE_ATTENTE}.
     */
    private static final String VENTE_ATTENTE_CONDITIONS = " AND p.lg_NATURE_VENTE_ID <> '3'"
            + " AND EXISTS (SELECT 1 FROM t_preenregistrement_detail dd"
            + " WHERE dd.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID)";

    /** Statuts d'une vente en attente. Meme jeu de valeurs pour l'ecran et pour le traitement de nuit. */
    public static final Set<String> STATUTS_VENTE_ATTENTE = Set.of(Constant.STATUT_IS_PROGRESS,
            Constant.STATUT_PENDING);

    private static final String PREVENTE_SQL = "SELECT p.lg_PREENREGISTREMENT_ID AS id, p.str_REF AS ref,p.int_PRICE AS montant,DATE_FORMAT(p.dt_UPDATED, '%d/%m/%Y') AS dateVente,DATE_FORMAT(p.dt_UPDATED, '%H:%i:%s') AS heureVente, p.str_TYPE_VENTE AS typeVente,CONCAT(vendeur.str_FIRST_NAME,' ',vendeur.str_LAST_NAME) AS userVendeur,p.int_PRICE_REMISE AS  discount,p.remise AS remiseId,p.str_REF_TICKET AS transactionNumber,p.lg_TYPE_VENTE_ID AS typeVenteId,p.str_STATUT AS statut FROM  t_preenregistrement p JOIN t_user vendeur ON vendeur.lg_USER_ID=p.lg_USER_VENDEUR_ID {user_join} WHERE p.str_STATUT IN(?1)"
            + VENTE_ATTENTE_CONDITIONS
            /*
             * cahier du 24/11 : une vente en cours de saisie sur un poste, ou interrompue, n'est pas « en attente » ;
             * une vente sans état (d'avant la mise à jour, ou d'un autre chemin) reste visible comme avant
             */
            + " AND (p.etat_saisie IS NULL OR p.etat_saisie = 'EN_ATTENTE')"
            /*
             * garde de nuit (01/12), retour du 03/12 : le jour de calendrier, plus la seule vente de la veille à cheval
             * sur minuit (util.vente.JourVente.visibleEnAttente) ; avant, toute la veille restait jusqu'à 06:10
             */
            + " AND {visible} AND p.dt_UPDATED < CURDATE() + INTERVAL 1 DAY ";
    private static final String VENTE_SQL = "SELECT {distinct} p.lg_PREENREGISTREMENT_ID as lgPREENREGISTREMENTID,p.str_REF as strREF,p.str_REF_TICKET as strREFTICKET,p.int_PRICE as intPRICE,p.int_CUST_PART as intCUSTPART,p.int_PRICE_REMISE as intPRICEREMISE,p.str_STATUT as strSTATUT,p.dt_CREATED as dtCREATED, p.dt_UPDATED as dtUPDATED,p.str_TYPE_VENTE as strTYPEVENTE,p.b_IS_AVOIR as avoir,p.b_IS_CANCEL as cancel,p.b_WITHOUT_BON as sansbon, p.lg_TYPE_VENTE_ID as lgTYPEVENTEID,p.copy as copy,"
            /*
             * Montant differe encore du sur la vente. Il vit dans t_preenregistrement_compte_client, une ligne par
             * vente mise au compte du client, et il DIMINUE a chaque reglement jusqu'a zero : la colonne montre donc ce
             * qu'il reste a encaisser, pas ce qui avait ete differe le jour de la vente. Sous-requete et non jointure,
             * pour qu'une vente portant deux lignes de compte ne ressorte pas en double dans la liste.
             */
            + "(SELECT SUM(pcc.int_PRICE_RESTE) FROM t_preenregistrement_compte_client pcc"
            + " WHERE pcc.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID) as intPRICERESTE,"
            + "p.str_POSTE_SAISIE as posteSaisie,p.str_POSTE as posteEncaissement,p.dt_ANNULER as dtANNULER,p.lg_USER_CAISSIER_ID as lgUSERCAISSIERID,CONCAT(caissier.str_FIRST_NAME,' ',caissier.str_LAST_NAME) AS userCaissierName,CONCAT(c.str_FIRST_NAME,' ',c.str_LAST_NAME) AS clientFullName, CONCAT(vendeur.str_FIRST_NAME,' ',vendeur.str_LAST_NAME) AS userVendeurName,CONCAT(op.str_FIRST_NAME,' ',op.str_LAST_NAME) AS userValidateur,p.dt_CLOTURE_AVOIR as dtClotureAvoir,em.lg_EMPLACEMENT_ID AS  pkBrand from {select_placeholder} INNER JOIN t_user caissier ON caissier.lg_USER_ID=p.lg_USER_CAISSIER_ID LEFT JOIN t_user vendeur ON vendeur.lg_USER_ID=p.lg_USER_VENDEUR_ID LEFT JOIN t_user op ON op.lg_USER_ID=p.lg_USER_ID LEFT  JOIN  t_client c ON p.lg_CLIENT_ID=c.lg_CLIENT_ID "
            + " LEFT JOIN t_emplacement em ON em.lg_EMPLACEMENT_ID=p.PK_BRAND {produit_join} where p.dt_UPDATED >=:dtStart and p.dt_UPDATED <=:dtEnd and p.str_STATUT=:status";
    private static final String NATURE_CLOSE2 = " and p.lg_NATURE_VENTE_ID=:natureVente";
    private static final String TYPE_CLOSE = " and p.str_TYPE_VENTE=:typeVente";
    /** Categorie de la vente : au comptant, assurance, carnet, depot... */
    private static final String TYPE_VENTE_CLOSE = " and p.lg_TYPE_VENTE_ID=:lgTypeVenteId";
    /*
     * Mode de reglement. Une vente peut etre reglee en plusieurs fois et de plusieurs facons : vente_reglement porte
     * alors une ligne par mode. La vente ressort donc sous CHACUN des modes qui l'ont soldee, ce qui est le
     * comportement attendu - filtrer sur « WAVE » doit montrer toute vente ayant recu du WAVE, meme partiellement.
     * EXISTS, et non une jointure, pour ne pas dupliquer la ligne quand deux reglements portent le meme mode.
     */
    private static final String MODE_REGLEMENT_CLOSE = " and exists (select 1 from vente_reglement vr"
            + " where vr.vente_id=p.lg_PREENREGISTREMENT_ID and vr.type_regelement=:modeReglementId)";
    private static final String SEARCH_CLOSE2 = " and (f.int_CIP like :searchTerm or p.str_REF_TICKET like :searchTerm or p.str_REF like :searchTerm or f.str_NAME like :searchTerm or f.int_EAN13 like :searchTerm) ";
    /*
     * Retour du 14/10 (recherche dans les ventes terminees : 6,5 s sur 30 jours avec 3 ans de donnees) : sans produit
     * precis, la vente est retenue si sa reference ou son ticket correspond, ou si l'un de ses produits correspond
     * (EXISTS). La requete part ainsi des ventes de la periode (index sur la date) au lieu de relire toutes les lignes
     * de vente de tous les produits depuis l'origine. Memes ventes retenues que la jointure + DISTINCT.
     */
    private static final String SEARCH_CLOSE_VENTE = " and (p.str_REF_TICKET like :searchTerm or p.str_REF like :searchTerm"
            + " or exists (select 1 from t_preenregistrement_detail dq join t_famille fq on fq.lg_FAMILLE_ID=dq.lg_FAMILLE_ID"
            + " where dq.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID and (fq.int_CIP like :searchTerm"
            + " or fq.str_NAME like :searchTerm or fq.int_EAN13 like :searchTerm))) ";
    private static final String SELECT_P = " t_preenregistrement p ";
    private static final String ORDER_BY = " order by p.dt_UPDATED ";
    private static final String LIMIT = " LIMIT :start,:limit";
    private static final String PRODUIT_JOIN = "  JOIN t_famille f ON  f.lg_FAMILLE_ID=tpreenregi0_.lg_FAMILLE_ID ";
    private static final String SELECT_DETAIL = " t_preenregistrement_detail tpreenregi0_ inner join t_preenregistrement p  on tpreenregi0_.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID ";

    private static final String VENTE_SQL_COUNT = "SELECT COUNT({distinct} p.lg_PREENREGISTREMENT_ID)  from {select_placeholder} INNER JOIN t_user caissier ON caissier.lg_USER_ID=p.lg_USER_CAISSIER_ID LEFT  JOIN  t_client c ON p.lg_CLIENT_ID=c.lg_CLIENT_ID "
            + " LEFT JOIN t_emplacement em ON em.lg_EMPLACEMENT_ID=p.PK_BRAND {produit_join} where p.dt_UPDATED >=:dtStart and p.dt_UPDATED <=:dtEnd and p.str_STATUT=:status";

    static final String VENTE_SQL_MONTANT = VENTE_SQL_COUNT.replace("COUNT({distinct} p.lg_PREENREGISTREMENT_ID)",
            "SUM(p.int_PRICE)");

    /*
     * Compteur des avoirs non clôturés SANS borne de période : destiné au badge de la cloche (rafraîchi toutes les 60
     * s). Le drapeau b_IS_AVOIR suffit — un avoir ouvert reste à signaler quel que soit son âge.
     */
    private static final String OPEN_AVOIRS_COUNT_SQL = "SELECT COUNT(p.lg_PREENREGISTREMENT_ID) FROM t_preenregistrement p WHERE p.str_STATUT=:status AND p.b_IS_AVOIR=TRUE";

    private final SimpleDateFormat dateFormat = new SimpleDateFormat("dd/MM/yyyy");
    private final SimpleDateFormat heureFormat = new SimpleDateFormat("HH:mm");

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    CaisseService caisseService;
    @EJB
    private SuggestionService suggestionService;
    @EJB
    private VenteReglementService venteReglementService;
    @EJB
    private SessionHelperService sessionHelperService;
    @EJB
    private rest.service.VenteSuppressionService venteSuppressionService;
    @EJB
    private VenteSaisieService venteSaisie;
    @EJB
    private CsvExportService csvExportService;

    @EJB
    private ReportExcelExportService reportExcelExportService;
    @EJB
    private InventaireService inventaireService;

    public EntityManager getEntityManager() {
        return em;
    }

    private TEmplacement findEmplacementById(String id) {
        return getEntityManager().find(TEmplacement.class, id);
    }

    /** Cas 1 du 03/11/2026 : reference de la vente nee de la meme saisie, pour l'affichage du detail. */
    private void completerVenteLiee(VenteDTO dto, TPreenregistrement p) {
        try {
            if (dto == null || p == null || StringUtils.isBlank(p.getLgVENTELIEEID())) {
                return;
            }
            TPreenregistrement liee = findById(p.getLgVENTELIEEID());
            if (liee != null) {
                dto.setVenteLieeRef(liee.getStrREF());
            }
        } catch (RuntimeException e) {
            LOG.log(Level.FINE, "vente liee", e);
        }
    }

    private TPreenregistrement findById(String id) {
        return lireAJour(getEntityManager(), TPreenregistrement.class, id);
    }

    /**
     * Journal support du 28/11, capitale (J28-3) : `refresh` d'une vente absente levait « Attempt to generate refresh
     * event with null object » (erreur 500 sur `ventestats/{id}`, 12 fois depuis le mobile). Vente absente ou
     * identifiant vide : null, sans refresh.
     */
    static <T> T lireAJour(EntityManager em, Class<T> type, String id) {
        if (StringUtils.isBlank(id)) {
            return null;
        }
        T t = em.find(type, id);
        if (t != null) {
            em.refresh(t);
        }
        return t;
    }

    /** Reponse d'une vente absente (supprimee, ou identifiant errone) : lisible, sans erreur technique. */
    static JSONObject venteIntrouvable() throws JSONException {
        return new JSONObject().put("success", false).put("msg",
                "Vente introuvable : elle a peut-être été supprimée. Actualisez la liste.");
    }

    List<Predicate> predicatesVentesAnnulees(SalesStatsParams params, CriteriaBuilder cb,
            Root<TPreenregistrementDetail> root, Join<TPreenregistrementDetail, TPreenregistrement> st) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.and(cb.isTrue(st.get(TPreenregistrement_.bISCANCEL))));
        Predicate btw = cb.between(cb.function("DATE", Date.class, st.get(TPreenregistrement_.dtANNULER)),
                java.sql.Date.valueOf(params.getDtStart()), java.sql.Date.valueOf(params.getDtEnd()));
        predicates.add(cb.and(btw));

        predicates.add(cb.and(cb.equal(st.get(TPreenregistrement_.strSTATUT), params.getStatut())));

        if (params.getQuery() != null && !"".equals(params.getQuery())) {
            Predicate predicate = cb.and(cb.or(
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP),
                            params.getQuery() + "%"),
                    cb.like(st.get(TPreenregistrement_.strREFTICKET), params.getQuery() + "%"),
                    cb.like(st.get(TPreenregistrement_.strREF), params.getQuery() + "%"),
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME),
                            params.getQuery() + "%"),
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intEAN13),
                            params.getQuery() + "%")));
            predicates.add(predicate);
        }
        if (!params.isShowAll()) {
            predicates.add(cb.and(cb.equal(st.get(TPreenregistrement_.lgUSERID).get(TUser_.lgUSERID),
                    params.getUserId().getLgUSERID())));
        }
        if (!params.isShowAllActivities()) {
            TEmplacement te = params.getUserId().getLgEMPLACEMENTID();
            predicates.add(cb.and(
                    cb.equal(st.get(TPreenregistrement_.lgUSERID).get(TUser_.lgEMPLACEMENTID).get("lgEMPLACEMENTID"),
                            te.getLgEMPLACEMENTID())));
        }
        return predicates;
    }

    @Override
    public long montantVenteAnnulees(SalesStatsParams params) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<String> cq = cb.createQuery(String.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            cq.select(st.get(TPreenregistrement_.lgPREENREGISTREMENTID)).distinct(true);
            cq.where(cb.and(predicatesVentesAnnulees(params, cb, root, st).toArray(Predicate[]::new)));
            return montantAnnuleesEspeces(params, new HashSet<>(getEntityManager().createQuery(cq).getResultList()));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }

    }

    @Override
    public JSONObject annulations(SalesStatsParams params) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            long count = countListeAnnulations(params);
            if (count == 0) {
                json.put("total", count);
                json.put("data", new JSONArray());
                return json;
            }

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrement> cq = cb.createQuery(TPreenregistrement.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            cq.select(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)).distinct(true)
                    .orderBy(cb.asc(st.get(TPreenregistrement_.dtUPDATED)));
            List<Predicate> predicates = predicatesVentesAnnulees(params, cb, root, st);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            if (!params.isAll()) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }
            List<TPreenregistrement> list = q.getResultList();
            List<VenteDTO> data = list.stream().map(v -> new VenteDTO(findById(v.getLgPREENREGISTREMENTID()),
                    findByParent(v.getLgPREENREGISTREMENTID()))).collect(Collectors.toList());

            json.put("total", count);
            json.put("data", new JSONArray(data)).put("metaData", montantVenteAnnulees(params));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    /** Libelle du motif d'annulation de chaque vente (ventes sans motif absentes). */
    Map<String, String> motifsAnnulation(Collection<String> ventes) {
        Map<String, String> m = new HashMap<>();
        List<String> l = new ArrayList<>(ventes);
        for (int i = 0; i < l.size(); i += 500) {
            @SuppressWarnings("unchecked")
            List<Object[]> r = getEntityManager().createNativeQuery("SELECT vente_id, motif_libelle FROM vente_motif"
                    + " WHERE type_operation = 'ANNULATION' AND statut = 'VALIDEE' AND vente_id IN ?1 ORDER BY created_at")
                    .setParameter(1, l.subList(i, Math.min(l.size(), i + 500))).getResultList();
            r.forEach(x -> m.put((String) x[0], (String) x[1]));
        }
        return m;
    }

    /**
     * Plan du 14/11, point 10 : ventes gardees (motif donne : seulement celles de ce motif) et ordre (tri : le motif le
     * plus utilise d'abord, a egalite par libelle, sans motif en dernier ; l'ordre d'origine est garde a l'interieur
     * d'un motif). Aucune vente perdue ni doublee.
     */
    static List<String> ordonnerParMotif(List<String> ventes, Map<String, String> motifs, String motif, boolean tri) {
        List<String> l = ventes.stream().distinct()
                .filter(v -> StringUtils.isBlank(motif) || motif.equals(motifs.get(v))).collect(Collectors.toList());
        if (!tri) {
            return l;
        }
        Map<String, Long> usage = l.stream().filter(motifs::containsKey)
                .collect(Collectors.groupingBy(motifs::get, Collectors.counting()));
        Comparator<String> c = Comparator.comparing((String v) -> motifs.containsKey(v) ? 0 : 1)
                .thenComparing(v -> -usage.getOrDefault(motifs.get(v), 0L))
                .thenComparing(v -> StringUtils.defaultString(motifs.get(v)));
        List<String> r = new ArrayList<>(l);
        r.sort(c);
        return r;
    }

    @Override
    public JSONObject annulations(SalesStatsParams params, String motif, boolean triMotif) throws JSONException {
        if (StringUtils.isBlank(motif) && !triMotif) {
            JSONObject json = annulations(params);
            JSONArray data = json.optJSONArray("data");
            if (data != null && data.length() > 0) {
                List<String> ids = new ArrayList<>();
                for (int i = 0; i < data.length(); i++) {
                    ids.add(data.getJSONObject(i).optString("lgPREENREGISTREMENTID"));
                }
                Map<String, String> m = motifsAnnulation(ids);
                for (int i = 0; i < data.length(); i++) {
                    JSONObject v = data.getJSONObject(i);
                    v.put("motif", StringUtils.defaultString(m.get(v.optString("lgPREENREGISTREMENTID"))));
                }
            }
            return json;
        }
        JSONObject json = new JSONObject();
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrement> cq = cb.createQuery(TPreenregistrement.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            cq.select(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)).distinct(true)
                    .orderBy(cb.asc(st.get(TPreenregistrement_.dtUPDATED)));
            cq.where(cb.and(predicatesVentesAnnulees(params, cb, root, st).toArray(Predicate[]::new)));
            @SuppressWarnings("unchecked")
            List<TPreenregistrement> toutes = getEntityManager().createQuery(cq).getResultList();
            List<String> ids = toutes.stream().map(TPreenregistrement::getLgPREENREGISTREMENTID)
                    .collect(Collectors.toList());
            Map<String, String> m = motifsAnnulation(ids);
            List<String> gardees = ordonnerParMotif(ids, m, StringUtils.trimToNull(motif), triMotif);
            int debut = Math.min(Math.max(0, params.getStart()), gardees.size());
            int fin = params.isAll() || params.getLimit() <= 0 ? gardees.size()
                    : Math.min(gardees.size(), debut + params.getLimit());
            JSONArray data = new JSONArray();
            for (String id : gardees.subList(debut, fin)) {
                JSONObject v = new JSONObject(new VenteDTO(findById(id), findByParent(id)));
                data.put(v.put("motif", StringUtils.defaultString(m.get(id))));
            }
            json.put("total", gardees.size()).put("data", data).put("metaData", StringUtils.isBlank(motif)
                    ? montantVenteAnnulees(params) : montantAnnuleesEspeces(params, new HashSet<>(gardees)));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    /**
     * Montant en especes rendu pour les ventes annulees donnees : la part ESPECES de chaque vente (defaut 3 du 19/11 :
     * une vente especes + mobile money etait comptee tout entiere en especes, une vente mobile + complement especes pas
     * du tout). Meme regle que PartsParMode, en SQL, par paquets de 500 ventes.
     */
    private long montantAnnuleesEspeces(SalesStatsParams params, Set<String> ventes) {
        if (ventes.isEmpty()) {
            return 0;
        }
        List<String> ids = new ArrayList<>(ventes);
        long total = 0;
        for (int debut = 0; debut < ids.size(); debut += 500) {
            Object s = getEntityManager()
                    .createNativeQuery("SELECT COALESCE(SUM("
                            + rest.service.vente.PartsParMode.sqlPart("m", "montantPaye", Constant.MODE_ESP)
                            + "), 0) FROM mvttransaction m WHERE m.montantPaye > 0 AND m.pkey IN (?1)")
                    .setParameter(1, ids.subList(debut, Math.min(debut + 500, ids.size()))).getSingleResult();
            total += s == null ? 0 : ((Number) s).longValue();
        }
        return total;
    }

    private MvtTransaction findByVente(String id) {
        try {
            TypedQuery<MvtTransaction> q = getEntityManager()
                    .createQuery("SELECT o FROM MvtTransaction o WHERE o.pkey=?1 ", MvtTransaction.class);
            q.setParameter(1, id);
            q.setMaxResults(1);
            return q.getSingleResult();
        } catch (Exception e) {

            return null;
        }
    }

    @Override
    public List<VenteDTO> annulationVente(SalesStatsParams params) {
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrement> cq = cb.createQuery(TPreenregistrement.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            cq.select(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)).distinct(true)
                    .orderBy(cb.asc(st.get(TPreenregistrement_.dtUPDATED)));
            List<Predicate> predicates = predicatesVentesAnnulees(params, cb, root, st);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);

            List<TPreenregistrement> list = q.getResultList();
            return list.stream()
                    .map(v -> new VenteDTO(findById(v.getLgPREENREGISTREMENTID()),
                            findByParent(v.getLgPREENREGISTREMENTID()), findByVente(v.getLgPREENREGISTREMENTID())))
                    .collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public long countListeAnnulations(SalesStatsParams params) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            cq.select(cb.countDistinct(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)));
            List<Predicate> predicates = predicatesVentesAnnulees(params, cb, root, st);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            return (Long) q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    private void listePreenregistrement(SalesStatsParams params, CriteriaBuilder cb, CriteriaQuery<?> cq,
            Root<TPreenregistrement> root, List<Predicate> predicates) {
        params.setUserId(this.sessionHelperService.getCurrentUser());

        predicates.add(cb.between(cb.function("DATE", Date.class, root.get(TPreenregistrement_.dtUPDATED)),
                java.sql.Date.valueOf(params.getDtStart()), java.sql.Date.valueOf(params.getDtEnd())));
        if (params.isDepotOnly()) {
            predicates.add(cb.notEqual(root.get(TPreenregistrement_.pkBrand), ""));
        } else {
            predicates.add(cb.notEqual(root.get(TPreenregistrement_.lgNATUREVENTEID).get("lgNATUREVENTEID"),
                    Constant.KEY_NATURE_VENTE_DEPOT));
        }
        if (params.getStatut().equals(Constant.ALL)) {
            predicates.add(cb.or(cb.equal(root.get(TPreenregistrement_.strSTATUT), Constant.STATUT_IS_PROGRESS),
                    cb.equal(root.get(TPreenregistrement_.strSTATUT), Constant.STATUT_PENDING)));
        } else {

            predicates.add(cb.equal(root.get(TPreenregistrement_.strSTATUT), params.getStatut()));
        }
        if (StringUtils.isNotEmpty(params.getQuery())) {
            var search = params.getQuery() + "%";
            /* audit du 24/12 : sous-requete ; la jointure comptait et montrait une vente par ligne trouvee */
            Subquery<Integer> produits = cq.subquery(Integer.class);
            Root<TPreenregistrementDetail> ligne = produits.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TFamille> produit = ligne.join(TPreenregistrementDetail_.lgFAMILLEID);
            produits.select(cb.literal(1)).where(
                    cb.equal(ligne.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID), root),
                    cb.or(cb.like(produit.get(TFamille_.intCIP), search),
                            cb.like(produit.get(TFamille_.strNAME), search),
                            cb.like(produit.get(TFamille_.intEAN13), search)));
            predicates.add(cb.or(cb.like(root.get(TPreenregistrement_.strREF), search), cb.exists(produits)));

        }
        if (StringUtils.isNotEmpty(params.getTypeVenteId())) {

            predicates.add(cb.equal(root.get(TPreenregistrement_.strTYPEVENTE), params.getTypeVenteId()));
        }
        if (!this.sessionHelperService.getData().isShowAllVente()) {
            predicates.add(cb.equal(root.get(TPreenregistrement_.lgUSERID).get(TUser_.lgUSERID),
                    params.getUserId().getLgUSERID()));
        }
        if (!this.sessionHelperService.getData().isShowAllActivity()) {
            TEmplacement te = params.getUserId().getLgEMPLACEMENTID();
            predicates.add(
                    cb.equal(root.get(TPreenregistrement_.lgUSERID).get(TUser_.lgEMPLACEMENTID).get("lgEMPLACEMENTID"),
                            te.getLgEMPLACEMENTID()));
        }
    }

    @Override
    public long countListeTPreenregistrement(SalesStatsParams params) {
        try {
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TPreenregistrement> root = cq.from(TPreenregistrement.class);
            cq.select(cb.count(root));
            listePreenregistrement(params, cb, cq, root, predicates);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            return (Long) q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }

    }

    @Override
    public JSONObject getListeTPreenregistrement(SalesStatsParams params) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            long count = countListeTPreenregistrement(params);
            if (count == 0) {
                json.put("total", count);
                json.put("data", new JSONArray());
                return json;
            }
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrement> cq = cb.createQuery(TPreenregistrement.class);
            Root<TPreenregistrement> root = cq.from(TPreenregistrement.class);
            cq.select(root).orderBy(cb.asc(root.get(TPreenregistrement_.dtUPDATED)));
            listePreenregistrement(params, cb, cq, root, predicates);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            if (!params.isAll()) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }
            List<TPreenregistrement> list = q.getResultList();
            List<VenteDTO> data;
            if (!params.isDepotOnly()) {
                data = list.stream().map(v -> {
                    Collection<TPreenregistrementCompteClientTiersPayent> prs = v
                            .getTPreenregistrementCompteClientTiersPayentCollection();
                    List<TPreenregistrementDetail> items = new ArrayList<>(v.getTPreenregistrementDetailCollection());
                    List<TiersPayantParams> details = new ArrayList<>();
                    if (CollectionUtils.isNotEmpty(prs)) {
                        details = prs.stream().map(TiersPayantParams::new).collect(Collectors.toList());
                    }

                    return new VenteDTO(v, (v.getStrTYPEVENTE().equals("VO") ? details : Collections.emptyList()),
                            (v.getAyantDroit() != null ? new AyantDroitDTO(v.getAyantDroit()) : null),
                            (v.getClient() != null ? new ClientDTO(v.getClient()) : null), items);

                }).collect(Collectors.toList());
            } else {
                data = list.stream().map(v -> {

                    List<TPreenregistrementDetail> items = new ArrayList<>(v.getTPreenregistrementDetailCollection());
                    return new VenteDTO(v, new MagasinDTO(findEmplacementById(v.getPkBrand())), items);
                }).collect(Collectors.toList());
            }
            json.put("total", count);
            json.put("data", new JSONArray(data));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    private List<TPreenregistrementCompteClientTiersPayent> findClientTiersPayents(String idVente) {
        return getEntityManager().createQuery(
                "SELECT o FROM TPreenregistrementCompteClientTiersPayent o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?1 ")
                .setParameter(1, idVente).getResultList();
    }

    private List<TPreenregistrementDetail> findByParent(String idVente) {
        return getEntityManager().createQuery(
                "SELECT o FROM TPreenregistrementDetail o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?1 ")
                .setParameter(1, idVente).getResultList();
    }

    public void updateItemsBulk(String venteId, String statut) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaUpdate<TPreenregistrementDetail> cq = cb.createCriteriaUpdate(TPreenregistrementDetail.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            cq.set(root.get(TPreenregistrementDetail_.strSTATUT), statut);
            cq.where(cb.equal(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get("lgPREENREGISTREMENTID"),
                    venteId));
            getEntityManager().createQuery(cq).executeUpdate();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
    }

    public void deleteCompteClientBulk(String venteId) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaDelete<TPreenregistrementCompteClientTiersPayent> cq = cb
                    .createCriteriaDelete(TPreenregistrementCompteClientTiersPayent.class);
            Root<TPreenregistrementCompteClientTiersPayent> root = cq
                    .from(TPreenregistrementCompteClientTiersPayent.class);
            cq.where(cb.equal(root.get(TPreenregistrementCompteClientTiersPayent_.lgPREENREGISTREMENTID)
                    .get("lgPREENREGISTREMENTID"), venteId));
            getEntityManager().createQuery(cq).executeUpdate();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
    }

    public void updateCompteClientBulk(String venteId, String statut) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaUpdate<TPreenregistrementCompteClientTiersPayent> cq = cb
                    .createCriteriaUpdate(TPreenregistrementCompteClientTiersPayent.class);
            Root<TPreenregistrementCompteClientTiersPayent> root = cq
                    .from(TPreenregistrementCompteClientTiersPayent.class);
            cq.set(root.get(TPreenregistrementCompteClientTiersPayent_.strSTATUT), statut);
            cq.where(cb.equal(root.get(TPreenregistrementCompteClientTiersPayent_.lgPREENREGISTREMENTID)
                    .get("lgPREENREGISTREMENTID"), venteId));
            getEntityManager().createQuery(cq).executeUpdate();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
    }

    @Override
    public JSONObject delete(String venteId) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement tp = getEntityManager().find(TPreenregistrement.class, venteId);
            LOG.log(Level.INFO, "{0} {1}", new Object[] { venteId, tp });
            // Tracabilite : vente abandonnee (ecran "Suppressions de vente")
            venteSuppressionService.logVenteSuppression(tp, this.sessionHelperService.getCurrentUser());
            supprimerVenteEtDependances(tp, venteId);
            json.put("success", true);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

            json.put("success", false);
        }
        return json;
    }

    /**
     * Suppression physique d'une vente en attente et de ce qui en depend. Extrait de {@link #delete} pour que la
     * suppression manuelle et la suppression automatique du changement de journee suivent EXACTEMENT le meme chemin :
     * seule la trace differe (auteur reel ou "Systeme").
     */
    private void supprimerVenteEtDependances(TPreenregistrement tp, String venteId) {
        Collection<TPreenregistrementDetail> items = tp.getTPreenregistrementDetailCollection();
        if (CollectionUtils.isNotEmpty(items)) {
            items.forEach(em::remove);
        }
        deleteCompteClientBulk(venteId);
        getEntityManager().remove(tp);
    }

    /**
     * Ventes en attente de LA VEILLE, jamais validees : elles disparaissaient de l'ecran au changement de journee sans
     * laisser aucune trace, car la liste ne montre que le jour courant. Rien ne les supprimait : elles restaient
     * indefiniment en base, invisibles.
     *
     * Chacune est desormais tracee dans "Suppressions de vente" avec ses produits et leurs quantites, sous l'operateur
     * "Systeme", puis reellement supprimee - le meme traitement que si un utilisateur l'avait supprimee lui-meme.
     *
     * Perimetre volontairement limite a la VEILLE. Les ventes plus anciennes, accumulees depuis des annees sur une
     * installation en exploitation, ne sont pas touchees : les traiter d'un bloc au premier passage aurait produit des
     * milliers de suppressions irreversibles en une transaction.
     *
     * Demande du 29/11 : serveur eteint a 00:10 (officine fermee le week-end), seule la veille du rattrapage etait
     * traitee ; les attentes des jours precedents restaient invisibles et sans trace. Sont traites desormais tous les
     * jours depuis le dernier passage ({@link #debutAttentesExpirees}), au plus {@value #JOURS_RATTRAPAGE_MAX} jours ;
     * jamais passe : la veille seule, comme avant.
     *
     * Idempotent par construction : une vente traitee n'existe plus, un second passage ne la retrouve pas.
     *
     * @return nombre de ventes archivees puis supprimees
     */
    @Override
    public int supprimerVentesAttenteExpirees() {
        int traitees = 0;
        try {
            /*
             * garde de nuit (01/12) : « aujourd'hui » est le jour de vente ; avant la fin de garde, la veille n'est pas
             * encore passée et ses ventes restent reprenables
             */
            java.time.LocalTime fin = finGarde();
            java.time.LocalDate aujourdhui = util.vente.JourVente.jour(java.time.LocalDateTime.now(), fin);
            java.time.LocalDate dernier = dernierPassageAttentes(fin);
            java.time.LocalDate debut = debutAttentesExpirees(dernier, aujourdhui);
            /* une saisie encore active au passage précédent a été gardée : elle est reprise au passage suivant */
            if (dernier != null && debut.isAfter(aujourdhui.minusDays(2))) {
                debut = aujourdhui.minusDays(2);
            }
            @SuppressWarnings("unchecked")
            List<String> ids = getEntityManager()
                    .createNativeQuery("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p"
                            + " WHERE p.str_STATUT IN (?1)" + VENTE_ATTENTE_CONDITIONS
                            // Seule difference avec l'ecran : les jours passes non traites au lieu du jour courant.
                            + " AND p.dt_UPDATED >= ?2 AND p.dt_UPDATED < ?3"
                            /*
                             * garde de nuit (01/12) : jamais une saisie encore active (signal de l'écran de vente
                             * depuis moins de 2 minutes, colonnes déjà tenues par la saisie : rien de plus à la caisse)
                             */
                            + " AND NOT (p.etat_saisie = 'EN_COURS' AND p.saisie_signal >= NOW() - INTERVAL 2 MINUTE)")
                    .setParameter(1, STATUTS_VENTE_ATTENTE).setParameter(2, java.sql.Date.valueOf(debut))
                    .setParameter(3, java.sql.Date.valueOf(aujourdhui)).getResultList();
            for (String venteId : ids) {
                try {
                    TPreenregistrement tp = getEntityManager().find(TPreenregistrement.class, venteId);
                    if (tp == null) {
                        continue;
                    }
                    venteSuppressionService.logVenteSuppressionSysteme(tp);
                    /* cahier du 24/11 : l'abandon au changement de jour est inscrit au journal de preuve */
                    venteSaisie.expirer(venteId);
                    supprimerVenteEtDependances(tp, venteId);
                    traitees++;
                } catch (Exception e) {
                    // Une vente en echec ne doit pas empecher le traitement des suivantes.
                    LOG.log(Level.SEVERE, "suppression vente en attente expiree " + venteId, e);
                }
            }
            if (traitees > 0) {
                LOG.log(Level.INFO, "Ventes en attente de la veille archivees puis supprimees : {0}", traitees);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "supprimerVentesAttenteExpirees", e);
        }
        return traitees;
    }

    /** Plafond du rattrapage des ventes en attente (jours). */
    static final int JOURS_RATTRAPAGE_MAX = 31;

    /**
     * Premier jour a traiter : celui du dernier passage (il a traite la veille de ce jour-la), au plus
     * JOURS_RATTRAPAGE_MAX jours en arriere ; jamais passe : la veille.
     */
    static java.time.LocalDate debutAttentesExpirees(java.time.LocalDate dernierPassage,
            java.time.LocalDate aujourdhui) {
        java.time.LocalDate veille = aujourdhui.minusDays(1);
        if (dernierPassage == null || !dernierPassage.isBefore(aujourdhui)) {
            return dernierPassage == null ? veille : aujourdhui;
        }
        java.time.LocalDate plancher = aujourdhui.minusDays(JOURS_RATTRAPAGE_MAX);
        java.time.LocalDate d = dernierPassage.isBefore(plancher) ? plancher : dernierPassage;
        return d.isAfter(veille) ? veille : d;
    }

    /** Fin de la garde de nuit (paramètre VENTE_FIN_GARDE, relu au plus une fois par minute). */
    private java.time.LocalTime finGarde() {
        return util.vente.JourVente.fin(() -> {
            dal.TParameters p = getEntityManager().find(dal.TParameters.class, util.vente.JourVente.CLE);
            return p == null ? null : p.getStrVALUE();
        });
    }

    /** Jour de vente du dernier passage (un passage de 00:10 traite le jour de vente de la veille). */
    private java.time.LocalDate dernierPassageAttentes(java.time.LocalTime fin) {
        java.time.LocalDateTime t = dernierPassageAttentesInstant();
        return t == null ? null : util.vente.JourVente.jour(t, fin);
    }

    private java.time.LocalDateTime dernierPassageAttentesInstant() {
        try {
            List<?> l = getEntityManager()
                    .createNativeQuery(
                            "SELECT last_run_at FROM t_support_job_run WHERE code = 'VENTES_ATTENTE_EXPIREES'")
                    .getResultList();
            Object o = l.isEmpty() ? null : l.get(0);
            return o instanceof java.sql.Timestamp ? ((java.sql.Timestamp) o).toLocalDateTime() : null;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "dernier passage des ventes en attente", e);
            return null;
        }
    }

    @Override
    public JSONObject trash(String venteId, String statut) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement tp = getEntityManager().find(TPreenregistrement.class, venteId);
            updateItemsBulk(venteId, statut);
            updateCompteClientBulk(venteId, statut);
            tp.setStrSTATUT(statut);
            getEntityManager().merge(tp);
            json.put("success", true);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

            json.put("success", false);
        }
        return json;
    }

    Comparator<TiersPayantParams> comparator = Comparator.comparingInt(TiersPayantParams::getOrder);

    /**
     * Memes regles que les deux listes d'ou part l'impression : ses propres ventes sans le droit de voir celles des
     * autres ; pour les ventes a un depot, celles de son emplacement sans le droit de voir toute l'activite.
     */
    private boolean visiblePourControle(TPreenregistrement p) {
        dal.TUser moi = this.sessionHelperService.getCurrentUser();
        dal.TUser auteur = p.getLgUSERID();
        if (moi == null || auteur == null) {
            return false;
        }
        if (!this.sessionHelperService.getData().isShowAllVente() && !moi.getLgUSERID().equals(auteur.getLgUSERID())) {
            return false;
        }
        return StringUtils.isBlank(p.getPkBrand()) || this.sessionHelperService.getData().isShowAllActivity()
                || (moi.getLgEMPLACEMENTID() != null && moi.getLgEMPLACEMENTID().equals(auteur.getLgEMPLACEMENTID()));
    }

    @Override
    public rest.report.pdf.BonControleVentePdf.Vente bonControle(String venteId) {
        TPreenregistrement p = findById(venteId);
        if (p == null || !STATUTS_VENTE_ATTENTE.contains(p.getStrSTATUT()) || !visiblePourControle(p)) {
            return null;
        }
        rest.report.pdf.BonControleVentePdf.Vente v = new rest.report.pdf.BonControleVentePdf.Vente();
        v.reference = StringUtils.defaultString(p.getStrREF());
        java.util.Date quand = p.getDtUPDATED() != null ? p.getDtUPDATED() : p.getDtCREATED();
        v.date = quand == null ? "" : new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(quand);
        dal.TUser vendeur = p.getLgUSERVENDEURID() != null ? p.getLgUSERVENDEURID() : p.getLgUSERID();
        v.vendeur = vendeur == null ? "" : (StringUtils.defaultString(vendeur.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(vendeur.getStrLASTNAME())).trim();
        TEmplacement depot = StringUtils.isBlank(p.getPkBrand()) ? null : findEmplacementById(p.getPkBrand());
        if (depot != null) {
            v.titre = "BON DE CONTRÔLE - VENTE À UN DÉPÔT";
            v.destinataireLibelle = "Dépôt";
            v.destinataire = StringUtils.defaultString(depot.getStrNAME());
        } else {
            v.titre = "BON DE CONTRÔLE - VENTE EN ATTENTE";
            TClient client = p.getClient();
            v.destinataireLibelle = "Client";
            v.destinataire = client == null ? "" : (StringUtils.defaultString(client.getStrFIRSTNAME()) + " "
                    + StringUtils.defaultString(client.getStrLASTNAME())).trim();
        }
        v.lignes = getEntityManager().createQuery(
                "SELECT o FROM TPreenregistrementDetail o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1"
                        + " ORDER BY o.lgFAMILLEID.strNAME, o.lgPREENREGISTREMENTDETAILID",
                TPreenregistrementDetail.class).setParameter(1, venteId).getResultList().stream().map(d -> {
                    rest.report.pdf.BonControleVentePdf.Ligne l = new rest.report.pdf.BonControleVentePdf.Ligne();
                    l.cip = StringUtils.defaultString(d.getLgFAMILLEID().getIntCIP());
                    l.designation = StringUtils.defaultString(d.getLgFAMILLEID().getStrNAME());
                    l.quantite = d.getIntQUANTITY() == null ? 0 : d.getIntQUANTITY();
                    l.prix = d.getIntPRICEUNITAIR() == null ? 0 : d.getIntPRICEUNITAIR();
                    l.montant = d.getIntPRICE() == null ? 0 : d.getIntPRICE();
                    return l;
                }).collect(Collectors.toList());
        return v;
    }

    @Override
    public JSONObject findVenteById(String venteId) throws JSONException {
        JSONObject json = new JSONObject();
        TPreenregistrement p = findById(venteId);
        if (p == null) {
            return venteIntrouvable();
        }
        json.put("success", true).put("data",
                new JSONObject(new VenteDTO(p, new MagasinDTO(findEmplacementById(p.getPkBrand())))));
        return json;
    }

    private List<TiersPayantParams> findTiersPayantByClientId(String clientId) {
        try {
            TypedQuery<TCompteClientTiersPayant> query = getEntityManager().createQuery(
                    "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID=?1",
                    TCompteClientTiersPayant.class);
            query.setParameter(1, clientId);
            return query.getResultList().stream().map(TiersPayantParams::new).sorted(comparator)
                    .collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private List<AyantDroitDTO> findAyantDroitByClientId(String clientId) {
        try {
            TypedQuery<TAyantDroit> query = getEntityManager()
                    .createQuery("SELECT o FROM TAyantDroit o WHERE o.lgCLIENTID.lgCLIENTID=?1", TAyantDroit.class);
            query.setParameter(1, clientId);
            return query.getResultList().stream().map(AyantDroitDTO::new).collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject chargerClientLorsModificationVnete(String venteId) throws JSONException {
        JSONObject json = new JSONObject();
        TPreenregistrement p = findById(venteId);
        if (p == null) {
            return venteIntrouvable();
        }
        List<TiersPayantParams> venteTps = findClientTiersPayents(p.getLgPREENREGISTREMENTID()).stream()
                .map(TiersPayantParams::new).collect(Collectors.toList());
        TClient cl = p.getClient();

        json.put("success", true).put("data",
                new JSONObject(new ClientDTO(cl, findTiersPayantByClientId(cl.getLgCLIENTID()), venteTps,
                        findAyantDroitByClientId(cl.getLgCLIENTID()))));
        return json;
    }

    @Override
    public JSONObject setModeReglementAttente(String venteId, String typeReglementId) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement tp = getEntityManager().find(TPreenregistrement.class, venteId);
            tp.setStrTYPEREGLEMENTATTENTE(typeReglementId);
            getEntityManager().merge(tp);
            json.put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("success", false);
        }
        return json;
    }

    @Override
    public JSONObject reloadVenteById(String venteId) throws JSONException {
        JSONObject json = new JSONObject();
        TPreenregistrement p = findById(venteId);
        if (p == null) {
            return venteIntrouvable();
        }
        ClientDTO o = null;
        TClient cl = p.getClient();

        List<TiersPayantParams> venteTps = Collections.emptyList();
        if (p.getStrTYPEVENTE().equals("VO")) {
            venteTps = findClientTiersPayents(p.getLgPREENREGISTREMENTID()).stream().map(TiersPayantParams::new)
                    .collect(Collectors.toList());
        }
        if (cl != null) {
            o = new ClientDTO(cl, findTiersPayantByClientId(cl.getLgCLIENTID()), venteTps,
                    findAyantDroitByClientId(cl.getLgCLIENTID()));
        }
        VenteDTO data = new VenteDTO(p, venteTps,
                (p.getAyantDroit() != null ? new AyantDroitDTO(p.getAyantDroit()) : null), o);
        completerVenteLiee(data, p);
        if (CollectionUtils.isNotEmpty(p.getVenteReglements())) {
            data.setReglements(this.venteReglementService.buildFromEntities(p.getVenteReglements()));
        } else {
            TPreenregistrement parent = StringUtils.isNotEmpty(p.getLgPARENTID()) ? findById(p.getLgPARENTID()) : null;
            if (parent != null) {
                data.setReglements(this.venteReglementService.buildFromEntities(parent.getVenteReglements()));
            }

        }

        JSONObject donnees = new JSONObject(data);
        /*
         * Demande du 28/10 (point 17) : vente reglee en differe (ligne de dette active, sur la vente ou sur la vente
         * qu'elle copie) ; l'ecran de vente rouvre alors la vente en « Différé », meme sans reglement enregistre.
         */
        donnees.put("differe", estDiffere(p));
        json.put("success", true).put("data", donnees);
        return json;
    }

    private boolean estDiffere(TPreenregistrement p) {
        try {
            List<String> ventes = new ArrayList<>();
            ventes.add(p.getLgPREENREGISTREMENTID());
            if (StringUtils.isNotEmpty(p.getLgPARENTID())) {
                ventes.add(p.getLgPARENTID());
            }
            Long n = getEntityManager()
                    .createQuery("SELECT COUNT(c) FROM TPreenregistrementCompteClient c"
                            + " WHERE c.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID IN :ventes AND c.intPRICE > 0"
                            + " AND (c.strSTATUT IS NULL OR c.strSTATUT <> 'delete')", Long.class)
                    .setParameter("ventes", ventes).getSingleResult();
            return n != null && n > 0;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "estDiffere", e);
            return false;
        }
    }

    private TPreenregistrementCompteClient findPreenregistrementCompteClient(String id) {
        try {
            TypedQuery<TPreenregistrementCompteClient> q = this.getEntityManager().createQuery(
                    "SELECT OBJECT(o) FROM TPreenregistrementCompteClient o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?1  ",
                    TPreenregistrementCompteClient.class);
            q.setParameter(1, id);
            q.setMaxResults(1);
            return q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.INFO, "not found");
        }
        return null;
    }

    @Override
    public JSONObject listeVentes(SalesStatsParams params) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            long count = countListeVentes(params);
            if (count == 0) {
                json.put("total", count);
                json.put("data", new JSONArray());
                return json;
            }
            List<VenteDTO> datas = listVentes(params);
            json.put("total", count);
            json.put("data", new JSONArray(datas));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    private boolean findpermission() {
        try {
            TParameters parameters = getEntityManager().find(TParameters.class, "KEY_EXPORT_VENTE_AS_STOCK");
            return Integer.parseInt(parameters.getStrVALUE().trim()) == 1;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public List<VenteDTO> listVentes(SalesStatsParams params) {

        boolean canexport = findpermission();
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrement> cq = cb.createQuery(TPreenregistrement.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            cq.select(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)).distinct(true)
                    .orderBy(cb.asc(st.get(TPreenregistrement_.dtUPDATED)));

            List<Predicate> predicates = predicatesVentes(params, cb, root, st);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            if (!params.isAll()) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }
            List<TPreenregistrement> list = q.getResultList();
            if (params.isDepotOnly()) {
                return list.stream().map(v -> {

                    List<TPreenregistrementDetail> items = new ArrayList<>(v.getTPreenregistrementDetailCollection());
                    return new VenteDTO(v, new MagasinDTO(findEmplacementById(v.getPkBrand())), items);
                }).collect(Collectors.toList());
            }
            return list.stream().map(v -> {
                // Collection<TPreenregistrementCompteClientTiersPayent> prs =
                // v.getTPreenregistrementCompteClientTiersPayentCollection();
                List<TPreenregistrementDetail> items = new ArrayList<>(v.getTPreenregistrementDetailCollection());
                /*
                 * List<TiersPayantParams> details = new ArrayList<>(); if (CollectionUtils.isNotEmpty(prs)) { details =
                 * prs.stream() .map(TiersPayantParams::new).collect(Collectors.toList()); }
                 */
                return new VenteDTO(v, items, params.isCanCancel(), params,
                        findPreenregistrementCompteClient(v.getLgPREENREGISTREMENTID())).canexport(canexport)
                                .setModificationVenteDate(params.isModificationVenteDate());

            }).collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<VenteDTO> listeVentesReport(SalesStatsParams params) {
        try {
            // DateTimeFormatter formatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrement> cq = cb.createQuery(TPreenregistrement.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            cq.select(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)).distinct(true)
                    .orderBy(cb.asc(st.get(TPreenregistrement_.dtUPDATED)));
            if (params.isSansBon()) {
                predicates.add(cb.and(cb.isTrue(st.get(TPreenregistrement_.bWITHOUTBON))));
                predicates.add(cb.and(cb.isFalse(st.get(TPreenregistrement_.bISCANCEL))));
            }
            Date dtStart = java.sql.Timestamp.valueOf(LocalDateTime.of(params.getDtStart(), params.gethStart()));
            Date dtEnd = java.sql.Timestamp
                    .valueOf(LocalDateTime.of(params.getDtEnd(), params.gethEnd()).withSecond(59));
            if (params.isOnlyAvoir()) {
                // Impression alignee sur la grille : meme filtre et meme colonne de date par onglet
                predicates.add(cb.and(cb.isFalse(st.get(TPreenregistrement_.bISCANCEL))));
                if (params.isAvoirCloture()) {
                    predicates.add(cb.isTrue(st.get(TPreenregistrement_.bHASAVOIR)));
                    predicates.add(cb.isFalse(st.get(TPreenregistrement_.bISAVOIR)));
                    predicates.add(cb.greaterThanOrEqualTo(st.get(TPreenregistrement_.dtCLOTUREAVOIR), dtStart));
                    predicates.add(cb.lessThanOrEqualTo(st.get(TPreenregistrement_.dtCLOTUREAVOIR), dtEnd));
                } else {
                    predicates.add(cb.isTrue(st.get(TPreenregistrement_.bISAVOIR)));
                    predicates.add(cb.greaterThanOrEqualTo(st.get(TPreenregistrement_.dtUPDATED), dtStart));
                    predicates.add(cb.lessThanOrEqualTo(st.get(TPreenregistrement_.dtUPDATED), dtEnd));
                }
            } else {
                predicates.add(cb.greaterThanOrEqualTo(st.get(TPreenregistrement_.dtUPDATED), dtStart));
                predicates.add(cb.lessThanOrEqualTo(st.get(TPreenregistrement_.dtUPDATED), dtEnd));
            }

            predicates.add(cb.and(cb.equal(st.get(TPreenregistrement_.strSTATUT), Constant.STATUT_IS_CLOSED)));
            if (StringUtils.isNotEmpty(params.getCaissierId())) {
                predicates.add(cb.equal(st.get(TPreenregistrement_.lgUSERCAISSIERID).get(TUser_.lgUSERID),
                        params.getCaissierId()));
            }
            if (params.getTypeVenteId() != null && !"".equals(params.getTypeVenteId())) {
                predicates.add(cb.and(cb.equal(st.get(TPreenregistrement_.strTYPEVENTE), params.getTypeVenteId())));
            }
            if (params.getQuery() != null && !"".equals(params.getQuery())) {
                Predicate predicate = cb.and(cb.or(
                        cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP),
                                params.getQuery() + "%"),
                        cb.like(st.get(TPreenregistrement_.strREFTICKET), params.getQuery() + "%"),
                        cb.like(st.get(TPreenregistrement_.strREF), params.getQuery() + "%"),
                        cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME),
                                params.getQuery() + "%"),
                        cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intEAN13),
                                params.getQuery() + "%")));
                predicates.add(predicate);
            }
            if (!params.isShowAll()) {
                predicates.add(cb.and(cb.equal(st.get(TPreenregistrement_.lgUSERID).get(TUser_.lgUSERID),
                        params.getUserId().getLgUSERID())));
            }
            if (!params.isShowAllActivities()) {
                TEmplacement te = params.getUserId().getLgEMPLACEMENTID();
                predicates.add(cb.and(cb.equal(
                        st.get(TPreenregistrement_.lgUSERID).get(TUser_.lgEMPLACEMENTID).get("lgEMPLACEMENTID"),
                        te.getLgEMPLACEMENTID())));
            }
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            if (!params.isAll()) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }
            List<TPreenregistrement> list = q.getResultList();
            return list
                    .stream().map(
                            v -> new VenteDTO()
                                    .buildAvoirs(findById(v.getLgPREENREGISTREMENTID()),
                                            findByParent(v.getLgPREENREGISTREMENTID()).stream()
                                                    .map(VenteDetailsDTO::new).collect(Collectors.toList())))
                    .collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public long countListeVentes(SalesStatsParams params) {

        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            cq.select(cb.countDistinct(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)));
            List<Predicate> predicates = predicatesVentes(params, cb, root, st);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            return (Long) q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    @Override
    public JSONObject tvasViewData(Params params) throws JSONException {
        JSONObject json = new JSONObject();
        List<TvaDTO> datas;
        if (StringUtils.isNotBlank(params.getRef()) && !params.getRef().equalsIgnoreCase("TOUT")) {
            datas = tvasRapportVNO(params);
        } else {
            datas = tvasRapport(params);
        }
        json.put("total", datas.size());
        json.put("data", new JSONArray(datas));
        return json;
    }

    private List<HMvtProduit> donneesTvas(LocalDate dtStart, LocalDate dtEnd, boolean checked, String emplacementId) {
        try {
            TypedQuery<HMvtProduit> query = getEntityManager().createQuery(
                    "SELECT o FROM HMvtProduit o WHERE o.mvtDate BETWEEN :dtStart AND :dtEnd AND o.emplacement.lgEMPLACEMENTID=:empl AND o.checked=:checked AND o.typemvtproduit.id IN :categ GROUP BY o.pkey ",
                    HMvtProduit.class);
            query.setParameter("dtStart", dtStart);
            query.setParameter("dtEnd", dtEnd);
            query.setParameter("empl", emplacementId);
            query.setParameter("checked", checked);
            query.setParameter("categ", Arrays.asList(Constant.VENTE, Constant.ANNULATION_DE_VENTE));
            return query.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    private List<HMvtProduit> donneesTvas(LocalDate dtStart, LocalDate dtEnd, boolean checked, String emplacementId,
            String venteType) {
        try {
            TypedQuery<HMvtProduit> query = getEntityManager().createQuery(
                    "SELECT o FROM HMvtProduit o WHERE o.mvtDate BETWEEN :dtStart AND :dtEnd AND o.emplacement.lgEMPLACEMENTID=:empl AND o.checked=:checked AND o.typemvtproduit.id IN :categ AND EXISTS (SELECT e.lgPREENREGISTREMENTDETAILID FROM TPreenregistrementDetail e WHERE e.lgPREENREGISTREMENTDETAILID = o.pkey AND e.lgPREENREGISTREMENTID.strTYPEVENTE=:typeVente)",
                    HMvtProduit.class);
            query.setParameter("dtStart", dtStart);
            query.setParameter("dtEnd", dtEnd);
            query.setParameter("empl", emplacementId);
            query.setParameter("checked", checked);
            query.setParameter("categ", Arrays.asList(Constant.VENTE, Constant.ANNULATION_DE_VENTE));
            query.setParameter("typeVente", venteType);
            return query.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    private List<TvaDTO> donneesTvaV2(LocalDate dtStart, LocalDate dtEnd, boolean checked, String emplacementId) {
        try {
            TypedQuery<TvaDTO> query = getEntityManager().createQuery(
                    "SELECT new commonTasks.dto.TvaDTO(o.valeurTva,SUM(o.montantHt),SUM(o.montantTtc)) FROM HMvtProduit o WHERE o.mvtDate BETWEEN :dtStart AND :dtEnd AND o.emplacement.lgEMPLACEMENTID=:empl AND o.checked=:checked AND o.typemvtproduit.id IN :categ GROUP BY o.valeurTva",
                    TvaDTO.class);
            query.setParameter("dtStart", dtStart);
            query.setParameter("dtEnd", dtEnd);
            query.setParameter("empl", emplacementId);
            query.setParameter("checked", checked);
            query.setParameter("categ", Arrays.asList(Constant.VENTE, Constant.ANNULATION_DE_VENTE));
            return query.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    private TvaDTO donneesTvasVO(LocalDate dtStart, LocalDate dtEnd, boolean checked, String emplacementId,
            String venteType) {
        try {
            TypedQuery<TvaDTO> query = getEntityManager().createQuery(
                    "SELECT new commonTasks.dto.TvaDTO(SUM(o.prixUn*o.qteMvt)) FROM HMvtProduit o WHERE o.mvtDate BETWEEN :dtStart AND :dtEnd AND o.emplacement.lgEMPLACEMENTID=:empl AND o.checked=:checked AND o.typemvtproduit.id IN :categ AND EXISTS (SELECT e.lgPREENREGISTREMENTDETAILID FROM TPreenregistrementDetail e WHERE e.lgPREENREGISTREMENTDETAILID = o.pkey AND e.lgPREENREGISTREMENTID.strTYPEVENTE=:typeVente)",
                    TvaDTO.class);
            query.setParameter("dtStart", dtStart);
            query.setParameter("dtEnd", dtEnd);
            query.setParameter("empl", emplacementId);
            query.setParameter("checked", checked);
            query.setParameter("typeVente", venteType);
            query.setParameter("categ", Arrays.asList(Constant.VENTE, Constant.ANNULATION_DE_VENTE));
            return query.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    @Override
    public List<TvaDTO> tvasRapportVNO(Params params) {
        List<HMvtProduit> details = donneesTvas(LocalDate.parse(params.getDtStart()),
                LocalDate.parse(params.getDtEnd()), true,
                params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), "VNO");
        List<TvaDTO> datas = new ArrayList<>();
        try {
            Map<Integer, List<HMvtProduit>> tvamap = details.stream()
                    .collect(Collectors.groupingBy(HMvtProduit::getValeurTva));
            tvamap.forEach((k, v) -> {
                TvaDTO otva = new TvaDTO();
                otva.setTaux(k);
                LongAdder ht = new LongAdder();
                LongAdder ttc = new LongAdder();
                LongAdder tva = new LongAdder();
                v.stream().forEach(l -> {
                    Integer mttc = l.getPrixUn() * l.getQteMvt();
                    Double valeurTva = 1 + (Double.valueOf(k) / 100);
                    Integer htAmont = (int) Math.ceil(mttc / valeurTva);
                    Integer montantTva = mttc - htAmont;
                    ht.add(htAmont);
                    ttc.add(mttc);
                    tva.add(montantTva);
                });
                otva.setMontantHt(ht.longValue());
                otva.setMontantTtc(ttc.longValue());
                otva.setMontantTva(tva.longValue());
                if (k == 0) {
                    TvaDTO VO = donneesTvasVO(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()),
                            true, params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), "VO");
                    if (VO != null) {
                        otva.setMontantTtc(otva.getMontantTtc() + VO.getMontantTtc());
                        otva.setMontantHt(otva.getMontantHt() + VO.getMontantTtc());
                    }
                    TvaDTO ajdust = donneesTvasRattrapage(LocalDate.parse(params.getDtStart()),
                            LocalDate.parse(params.getDtEnd()), true,
                            params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
                    if (ajdust != null) {
                        otva.setMontantTtc(otva.getMontantTtc() + ajdust.getMontantTtc());
                        otva.setMontantHt(otva.getMontantHt() + ajdust.getMontantTtc());
                    }
                }
                datas.add(otva);
            });
            datas.sort(Comparator.comparing(TvaDTO::getTaux));
            return datas;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<TvaDTO> tvasRapport(Params params) {
        if (caisseService.getKeyTakeIntoAccount() || caisseService.getKeyParams()) {
            return tvasRapport0(params);
        }
        List<TvaDTO> datas = new ArrayList<>();

        try {

            List<HMvtProduit> details = donneesTvas(LocalDate.parse(params.getDtStart()),
                    LocalDate.parse(params.getDtEnd()), true,
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            Map<Integer, List<HMvtProduit>> tvamap = details.stream()
                    .collect(Collectors.groupingBy(HMvtProduit::getValeurTva));
            tvamap.forEach((k, v) -> {
                TvaDTO otva = new TvaDTO();
                otva.setTaux(k);
                LongAdder ht = new LongAdder();
                LongAdder ttc = new LongAdder();
                LongAdder tva = new LongAdder();
                v.stream().forEach(l -> {
                    Integer mttc = l.getPrixUn() * l.getQteMvt();
                    Double valeurTva = 1 + (Double.valueOf(k) / 100);
                    Integer htAmont = (int) Math.ceil(mttc / valeurTva);
                    Integer montantTva = mttc - htAmont;
                    ht.add(htAmont);
                    ttc.add(mttc);
                    tva.add(montantTva);
                });
                otva.setMontantHt(ht.longValue());
                otva.setMontantTtc(ttc.longValue());
                otva.setMontantTva(tva.longValue());
                datas.add(otva);
            });

            return datas;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<VenteDetailsDTO> venteDetailsByVenteId(String venteId) {
        try {
            TypedQuery<TPreenregistrementDetail> q = getEntityManager().createQuery(
                    "SELECT o FROM TPreenregistrementDetail o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?1",
                    TPreenregistrementDetail.class);
            q.setParameter(1, venteId);
            List<TPreenregistrementDetail> details = q.getResultList();
            return details.stream().map(VenteDetailsDTO::new).collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public TPreenregistrement findOneById(String venteId) {
        try {
            return getEntityManager().find(TPreenregistrement.class, venteId);

        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public JSONObject modifiertypevente(String venteId, ClotureVenteParams params) throws JSONException {
        try {
            TPreenregistrement tp = findOneById(venteId);
            final TCompteClientTiersPayant clientTiersPayant = getEntityManager().find(TCompteClientTiersPayant.class,
                    params.getCompteTpNouveau().getCompteTp());
            List<TPreenregistrementCompteClientTiersPayent> clientTiersPayents = findClientTiersPayents(venteId);
            Optional<TPreenregistrementCompteClientTiersPayent> p = clientTiersPayents.stream()
                    .filter(t -> t.getLgCOMPTECLIENTTIERSPAYANTID().getLgCOMPTECLIENTTIERSPAYANTID()
                            .equals(params.getCompteTp().getCompteTp()))
                    .findFirst();
            p.ifPresent(x -> {
                x.setLgCOMPTECLIENTTIERSPAYANTID(clientTiersPayant);
                x.setIntPERCENT(params.getCompteTpNouveau().getTaux());
                x.setLgUSERID(params.getUserId());
                getEntityManager().merge(x);

            });
            tp.setLgUSERID(params.getUserId());
            getEntityManager().merge(tp);
            return new JSONObject().put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("success", false).put("msg", "Désolé: l'opération a échoué");
        }
    }

    @Override
    public List<TiersPayantParams> venteTierspayantData(String venteId) {
        return findClientTiersPayents(venteId).stream().map(TiersPayantParams::new).collect(Collectors.toList());
    }

    @Override
    public TicketDTO getVenteById(String venteId) {
        TPreenregistrement p = findById(venteId);

        return new TicketDTO(p, findByParent(venteId).stream().map(VenteDetailsDTO::new).collect(Collectors.toList()),
                findByVente(venteId),
                (p.getStrTYPEVENTE().equals(Constant.VENTE_ASSURANCE) ? findClientTiersPayents(venteId).stream()
                        .map(TiersPayantParams::new).collect(Collectors.toList()) : Collections.emptyList()),
                (!StringUtils.isEmpty(p.getPkBrand()) ? findEmplacementById(p.getPkBrand()) : null));
    }

    @Override
    public TicketDTO getVenteById(TPreenregistrement p) {
        return new TicketDTO(p,
                findByParent(p.getLgPREENREGISTREMENTID())
                        .stream().map(VenteDetailsDTO::new).collect(Collectors.toList()),
                findByVente(p.getLgPREENREGISTREMENTID()),
                (p.getStrTYPEVENTE().equals(Constant.VENTE_ASSURANCE)
                        ? findClientTiersPayents(p.getLgPREENREGISTREMENTID()).stream().map(TiersPayantParams::new)
                                .collect(Collectors.toList())
                        : Collections.emptyList()),
                (!StringUtils.isEmpty(p.getPkBrand()) ? findEmplacementById(p.getPkBrand()) : null));
    }

    @Override
    public List<TvaDTO> tvasRapportJournalier(Params params) {
        List<TvaDTO> datas = new ArrayList<>();
        List<HMvtProduit> details;
        if (StringUtils.isNotBlank(params.getRef()) && !params.getRef().equalsIgnoreCase("TOUT")) {
            details = donneesTvas(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()), true,
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), params.getRef());
        } else {
            details = donneesTvas(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()), true,
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        }

        Map<LocalDate, List<HMvtProduit>> datemap = details.stream()
                .collect(Collectors.groupingBy(HMvtProduit::getMvtDate));
        datemap.forEach((key, values) -> {
            Map<Integer, List<HMvtProduit>> tvamap = values.stream()
                    .collect(Collectors.groupingBy(HMvtProduit::getValeurTva));
            tvamap.forEach((k, v) -> {
                TvaDTO otva = new TvaDTO();
                otva.setLocalOperation(key);
                otva.setDateOperation(key.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")));
                otva.setTaux(k);
                LongAdder ht = new LongAdder();
                LongAdder ttc = new LongAdder();
                LongAdder tva = new LongAdder();
                v.stream().forEach(l -> {
                    long mttc = l.getPrixUn() * l.getQteMvt();
                    Double valeurTva = 1 + (Double.valueOf(k) / 100);
                    long htAmont = (long) Math.ceil(mttc / valeurTva);
                    long montantTva = mttc - htAmont;
                    ht.add(htAmont);
                    ttc.add(mttc);
                    tva.add(montantTva);
                });
                otva.setMontantHt(ht.longValue());
                otva.setMontantTtc(ttc.longValue());
                otva.setMontantTva(tva.longValue());
                datas.add(otva);
            });
        });
        return datas;

    }

    @Override
    public JSONObject findAllVenteOrdonnancier(String medecinId, String dtStart, String dtEnd, String query, int start,
            int limit) throws JSONException {
        try {
            // La grille n'affiche pas les produits : elle les demande vente par vente, au clic sur
            // « Voir detail ». Les embarquer ici alourdirait chaque chargement de periode pour rien.
            List<VenteDTO> l = findAllVenteOrdonnancier(medecinId, dtStart, dtEnd, query, false);
            return new JSONObject().put("total", l.size()).put("data", new JSONArray(l));
        } catch (Exception e) {
            return new JSONObject().put("total", 0).put("data", new JSONArray());
        }
    }

    @Override
    public List<VenteDTO> findAllVenteOrdonnancier(String medecinId, String dtStart, String dtEnd) {
        return findAllVenteOrdonnancier(medecinId, dtStart, dtEnd, null);
    }

    @Override
    public List<VenteDTO> findAllVenteOrdonnancier(String medecinId, String dtStart, String dtEnd, String query) {
        return findAllVenteOrdonnancier(medecinId, dtStart, dtEnd, query, true);
    }

    @Override
    public List<VenteDTO> findAllVenteOrdonnancier(String medecinId, String dtStart, String dtEnd, String query,
            boolean avecProduits) {
        try {

            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrement> cq = cb.createQuery(TPreenregistrement.class);
            Root<TPreenregistrement> root = cq.from(TPreenregistrement.class);
            cq.select(root).orderBy(cb.asc(root.get(TPreenregistrement_.dtUPDATED)));
            predicates.add(cb.isNotNull(root.get(TPreenregistrement_.medecin).get(Medecin_.id)));
            Predicate btw = cb.between(cb.function("DATE", Date.class, root.get(TPreenregistrement_.dtUPDATED)),
                    java.sql.Date.valueOf(dtStart), java.sql.Date.valueOf(dtEnd));
            predicates.add(btw);
            predicates.add(cb.equal(root.get(TPreenregistrement_.strSTATUT), Constant.STATUT_IS_CLOSED));

            if (!StringUtils.isEmpty(medecinId)) {
                predicates.add(cb.equal(root.get(TPreenregistrement_.medecin).get(Medecin_.id), medecinId));
            }
            // Recherche par nom de client. Retrouver une delivrance quand on a le nom du patient et
            // pas la reference etait impossible : il fallait derouler la periode entiere a l'oeil.
            // La reference est cherchee en meme temps, parce qu'un utilisateur qui l'a sous les yeux
            // la tape naturellement dans le meme champ.
            if (StringUtils.isNotBlank(query)) {
                String recherche = "%" + query.trim().toUpperCase() + "%";
                // LEFT : une vente sans client rattache ne doit pas disparaitre de la recherche par
                // reference simplement parce qu'elle n'a pas de nom a comparer.
                Join<TPreenregistrement, TClient> client = root.join(TPreenregistrement_.client, JoinType.LEFT);
                predicates.add(cb.or(cb.like(cb.upper(client.get(TClient_.strFIRSTNAME)), recherche),
                        cb.like(cb.upper(client.get(TClient_.strLASTNAME)), recherche),
                        cb.like(cb.upper(cb.concat(cb.concat(cb.coalesce(client.get(TClient_.strFIRSTNAME), ""), " "),
                                cb.coalesce(client.get(TClient_.strLASTNAME), ""))), recherche),
                        cb.like(cb.upper(root.get(TPreenregistrement_.strREF)), recherche)));
            }

            cq.where(cb.and(predicates.toArray(new Predicate[0])));
            Query q = getEntityManager().createQuery(cq);

            List<TPreenregistrement> list = q.getResultList();
            // Sans produits, on evite une requete de detail PAR VENTE : sur un mois de registre cela
            // fait des centaines d'aller-retour pour des lignes que la grille n'affiche meme pas.
            List<VenteDTO> ventes = list.stream()
                    .map(v -> new VenteDTO().buildOrdonnanciers(v, avecProduits
                            ? produitsOrdonnancier(v.getLgPREENREGISTREMENTID()) : Collections.emptyList()))
                    .collect(Collectors.toList());
            // plan du 29/11, point 14 : numero du registre, une requete pour toute la periode
            java.util.Map<String, Integer> numeros = RegistreOrdonnancier.numeros(getEntityManager(),
                    ventes.stream().map(VenteDTO::getLgPREENREGISTREMENTID).collect(Collectors.toList()));
            ventes.forEach(d -> d.setNumeroRegistre(numeros.get(d.getLgPREENREGISTREMENTID())));
            return ventes;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject historiqueOrdonnancier(java.time.LocalDate du, java.time.LocalDate au, String produit,
            String categorie, int start, int limit) {
        HistoriqueOrdonnancier.Criteres c = HistoriqueOrdonnancier.criteres(du, au, produit, categorie);
        Query compte = getEntityManager()
                .createNativeQuery("SELECT COUNT(*)" + HistoriqueOrdonnancier.FROM + c.getWhere());
        Query lignes = getEntityManager()
                .createNativeQuery(HistoriqueOrdonnancier.COLONNES + HistoriqueOrdonnancier.FROM
                        + HistoriqueOrdonnancier.JOINTURES + c.getWhere() + HistoriqueOrdonnancier.ORDRE);
        for (int i = 0; i < c.getParametres().size(); i++) {
            compte.setParameter(i + 1, c.getParametres().get(i));
            lignes.setParameter(i + 1, c.getParametres().get(i));
        }
        if (limit > 0) {
            lignes.setFirstResult(Math.max(0, start)).setMaxResults(limit);
        }
        boolean voirReference = false;
        try {
            TParameters p = getEntityManager().find(TParameters.class, Constant.KEY_SHOW_NUMERO_TICKET);
            voirReference = p != null && "1".equals(StringUtils.trim(p.getStrVALUE()));
        } catch (Exception e) {
            // parametre absent : le ticket porte son numero de ticket
        }
        JSONArray data = new JSONArray();
        for (Object o : lignes.getResultList()) {
            data.put(HistoriqueOrdonnancier.ligne((Object[]) o, voirReference));
        }
        return new JSONObject().put("success", true).put("total", ((Number) compte.getSingleResult()).longValue())
                .put("data", data);
    }

    /**
     * Les produits d'une vente qui entrent dans l'ordonnancier : soumis a ordonnance ET porteurs d'un code tableau, ou
     * coches « sensible » (cas 3 du 03/11/2026).
     *
     * <p>
     * La regle est celle de TFamille.estProduitOrdonnancier, la meme qu'a la cloture de vente. Un produit soumis a
     * ordonnance sans code tableau n'a pas de rubrique ou figurer dans le registre ; un code tableau sur un produit
     * libre de prescription n'y a rien a faire non plus ; un produit sensible y entre dans tous les cas.
     * </p>
     */
    @Override
    public List<VenteDetailsDTO> produitsOrdonnancier(String venteId) {
        return findByParent(venteId).stream()
                .filter(el -> el.getLgFAMILLEID() != null && el.getLgFAMILLEID().estProduitOrdonnancier())
                .map(VenteDetailsDTO::new).collect(Collectors.toList());
    }

    @Override
    public List<TvaDTO> tvaRapport(Params params) {
        if (caisseService.getKeyTakeIntoAccount() || caisseService.getKeyParams()) {
            return tvasRapport0(params);
        }

        List<TvaDTO> datas = new ArrayList<>();
        List<HMvtProduit> details;
        try {
            if (StringUtils.isNoneBlank(params.getRef())) {
                details = donneesTvas(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()), true,
                        params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), params.getRef());
            } else {
                details = donneesTvas(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()), true,
                        params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            }

            Map<Integer, List<HMvtProduit>> tvamap = details.stream()
                    .collect(Collectors.groupingBy(HMvtProduit::getValeurTva));
            tvamap.forEach((k, v) -> {
                TvaDTO otva = new TvaDTO();
                otva.setTaux(k);
                LongAdder ht = new LongAdder();
                LongAdder ttc = new LongAdder();
                LongAdder tva = new LongAdder();
                v.stream().forEach(l -> {
                    long mttc = l.getPrixUn() * (l.getQteMvt() - l.getUg());
                    Double valeurTva = 1 + (Double.valueOf(k) / 100);
                    long htAmont = (long) Math.ceil(mttc / valeurTva);
                    long montantTva = mttc - htAmont;
                    ht.add(htAmont);
                    ttc.add(mttc);
                    tva.add(montantTva);

                });
                otva.setMontantHt(ht.longValue());
                otva.setMontantTtc(ttc.longValue());
                otva.setMontantTva(tva.longValue());
                datas.add(otva);
            });

            return datas;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<TvaDTO> tvaRapportJournalier(Params params) {
        List<TvaDTO> datas = new ArrayList<>();
        List<HMvtProduit> details;
        if (StringUtils.isNotBlank(params.getRef()) && !params.getRef().equalsIgnoreCase("TOUT")) {
            details = donneesTvas(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()), true,
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), params.getRef());
        } else {
            details = donneesTvas(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()), true,
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        }

        Map<LocalDate, List<HMvtProduit>> datemap = details.stream()
                .collect(Collectors.groupingBy(HMvtProduit::getMvtDate));
        datemap.forEach((key, values) -> {
            Map<Integer, List<HMvtProduit>> tvamap = values.stream()
                    .collect(Collectors.groupingBy(HMvtProduit::getValeurTva));
            tvamap.forEach((k, v) -> {
                TvaDTO otva = new TvaDTO();
                otva.setLocalOperation(key);
                otva.setDateOperation(key.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")));
                otva.setTaux(k);
                LongAdder ht = new LongAdder();
                LongAdder ttc = new LongAdder();
                LongAdder tva = new LongAdder();
                v.stream().forEach(l -> {
                    long mttc = l.getPrixUn() * (l.getQteMvt() - l.getUg());
                    Double valeurTva = 1 + (Double.valueOf(k) / 100);
                    long htAmont = (long) Math.ceil(mttc / valeurTva);
                    long montantTva = mttc - htAmont;
                    ht.add(htAmont);
                    ttc.add(mttc);
                    tva.add(montantTva);
                });
                otva.setMontantHt(ht.longValue());
                otva.setMontantTtc(ttc.longValue());
                otva.setMontantTva(tva.longValue());
                datas.add(otva);
            });
        });
        return datas;

    }

    @Override
    public JSONObject tvasData(Params params) throws JSONException {
        JSONObject json = new JSONObject();
        List<TvaDTO> datas = tvaRapport(params);
        json.put("total", datas.size());
        json.put("data", new JSONArray(datas));
        return json;
    }

    /** Type de stock « reserve » dans t_type_stock_famille. */
    private static final String TYPE_STOCK_RESERVE = "2";

    /**
     * Complete chaque ligne avec son stock reserve (une seule requete pour la page) et pose le marqueur « couvert par
     * la reserve » : filtre stock actif SANS prise en compte de la reserve, et stock total (rayon + reserve) superieur
     * au seuil du filtre — la ligne sort au filtre rayon mais la reserve la couvre (mise en evidence a l'ecran et sur
     * le PDF).
     */
    private void enrichirStockReserve(List<VenteDetailsDTO> data, SalesStatsParams params) {
        if (data == null || data.isEmpty()) {
            return;
        }
        TUser current = this.sessionHelperService.getCurrentUser();
        if (current == null) {
            current = params.getUserId();
        }
        String empl = current.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        java.util.Set<String> familleIds = data.stream().map(VenteDetailsDTO::getLgFAMILLEID).filter(Objects::nonNull)
                .collect(Collectors.toSet());
        if (familleIds.isEmpty()) {
            return;
        }
        java.util.Map<String, Integer> reserveParFamille = new java.util.HashMap<>();
        try {
            List<Object[]> rows = getEntityManager()
                    .createQuery("SELECT t.lgFAMILLEID.lgFAMILLEID, t.intNUMBER FROM TTypeStockFamille t "
                            + "WHERE t.lgTYPESTOCKID.lgTYPESTOCKID = :type AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = :empl "
                            + "AND t.lgFAMILLEID.lgFAMILLEID IN :ids", Object[].class)
                    .setParameter("type", TYPE_STOCK_RESERVE).setParameter("empl", empl).setParameter("ids", familleIds)
                    .getResultList();
            for (Object[] row : rows) {
                reserveParFamille.put((String) row[0], row[1] == null ? 0 : ((Number) row[1]).intValue());
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "enrichirStockReserve", e);
        }
        boolean marquer = !params.isAvecStockReserve() && !StringUtils.isEmpty(params.getStockFiltre())
                && params.getStock() != null;
        for (VenteDetailsDTO dto : data) {
            int reserve = reserveParFamille.getOrDefault(dto.getLgFAMILLEID(), 0);
            dto.setStockReserve(reserve);
            dto.setCouvertParReserve(marquer && (dto.getCurrentStock() + reserve) > params.getStock());
        }
    }

    /**
     * Vrai si tous les utilisateurs sont rattaches a cet emplacement (cas d'une officine sans depot) : le filtre par
     * l'emplacement du vendeur ne retire alors aucune vente.
     */
    boolean seulEmplacement(String lgEmplacementId) {
        try {
            Number autres = (Number) getEntityManager()
                    .createNativeQuery(
                            "SELECT COUNT(*) FROM t_user WHERE lg_EMPLACEMENT_ID IS NULL OR lg_EMPLACEMENT_ID <> ?1")
                    .setParameter(1, lgEmplacementId).getSingleResult();
            return autres.longValue() == 0;
        } catch (Exception e) {
            LOG.log(Level.FINE, "seulEmplacement", e);
            return false;
        }
    }

    List<Predicate> articlesVendusSpecialisation(CriteriaBuilder cb, Root<TPreenregistrementDetail> root,
            Join<TPreenregistrementDetail, TPreenregistrement> jp, Join<TPreenregistrementDetail, TFamille> jf,
            Join<TFamille, TFamilleStock> st, SalesStatsParams param) {
        // L'utilisateur vient du filtre d'authentification REST (ThreadLocal) quand la
        // requete passe par l'API. L'impression (SockServlet) ne traverse PAS ce filtre :
        // sans le repli sur param.getUserId() — que la servlet renseigne — la generation
        // du PDF partait en NPE et imprimait une liste vide.
        TUser currentUser = this.sessionHelperService.getCurrentUser();
        if (currentUser == null) {
            currentUser = param.getUserId();
        }
        String lgEmplacementId = currentUser.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        List<Predicate> predicates = new ArrayList<>();
        if (seulEmplacement(lgEmplacementId)) {
            // Rapport d'exploitation du 13/11, point 5 (suggestion 27 s) : quand tous les utilisateurs sont sur cet
            // emplacement, le filtre par l'emplacement du vendeur ne retire aucune vente, mais sa jointure sur
            // t_user faisait partir MariaDB des vendeurs (toutes leurs ventes, toutes dates) au lieu de l'index de
            // date : 4,2 s contre 1,0 s sur 3,5 mois chez appaul, memes lignes. Une vente sans vendeur reste exclue.
            predicates.add(cb.isNotNull(jp.get(TPreenregistrement_.lgUSERID)));
        } else {
            predicates.add(cb.equal(jp.get("lgUSERID").get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), lgEmplacementId));
        }
        predicates.add(cb.equal(jp.get(TPreenregistrement_.bISCANCEL), Boolean.FALSE));
        predicates.add(cb.equal(jp.get(TPreenregistrement_.strSTATUT), "is_Closed"));
        predicates.add(cb.greaterThan(jp.get(TPreenregistrement_.intPRICE), 0));
        if (!StringUtils.isEmpty(param.getProduitId())) {
            predicates.add(cb.equal(jf.get(TFamille_.lgFAMILLEID), param.getProduitId()));
        }
        if (!StringUtils.isEmpty(param.getQuery())) {
            var searchQ = param.getQuery() + "%";
            predicates.add(cb.or(cb.like(jf.get(TFamille_.strDESCRIPTION), searchQ),
                    cb.like(jf.get(TFamille_.intCIP), searchQ), cb.like(jf.get(TFamille_.intEAN13), searchQ)));
        }
        Date dtStart = java.sql.Timestamp.valueOf(LocalDateTime.of(param.getDtStart(), param.gethStart()));
        Date dtEnd = java.sql.Timestamp.valueOf(LocalDateTime.of(param.getDtEnd(), param.gethEnd()).withSecond(59));
        predicates.add(cb.greaterThanOrEqualTo(jp.get(TPreenregistrement_.dtUPDATED), dtStart));
        predicates.add(cb.lessThanOrEqualTo(jp.get(TPreenregistrement_.dtUPDATED), dtEnd));

        if (!StringUtils.isEmpty(param.getUser())) {
            predicates.add(cb.equal(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                    .get(TPreenregistrement_.lgUSERCAISSIERID).get(TUser_.lgUSERID), param.getUser()));
        }
        if (util.FiltreListe.actif(param.getRayonId())) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID), param.getRayonId()));
        }

        if (util.FiltreListe.actif(param.getGrossisteId())) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID), param.getGrossisteId()));
        }

        predicates.add(cb.equal(st.get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), lgEmplacementId));
        if (!StringUtils.isEmpty(param.getTypeTransaction())) {
            switch (param.getTypeTransaction()) {
            case Constant.LESS:
                predicates.add(cb.lessThan(jf.get(TFamille_.intSEUILMIN), param.getNbre()));

                break;
            case Constant.EQUAL:
                predicates.add(cb.equal(jf.get(TFamille_.intSEUILMIN), param.getNbre()));

                break;
            case Constant.SEUIL:
                predicates.add(
                        cb.lessThanOrEqualTo(st.get(TFamilleStock_.intNUMBERAVAILABLE), jf.get(TFamille_.intSEUILMIN)));

                break;
            case Constant.MORE:
                predicates.add(cb.greaterThan(jf.get(TFamille_.intSEUILMIN), param.getNbre()));

                break;
            case Constant.MOREOREQUAL:
                predicates.add(cb.greaterThanOrEqualTo(jf.get(TFamille_.intSEUILMIN), param.getNbre()));

                break;
            case Constant.LESSOREQUAL:
                predicates.add(cb.lessThanOrEqualTo(jf.get(TFamille_.intSEUILMIN), param.getNbre()));

                break;
            default:
                break;
            }
        }
        if (!StringUtils.isEmpty(param.getPrixachatFiltre())) {
            switch (param.getPrixachatFiltre()) {
            case Constant.LESS:
                predicates.add(cb.lessThan(jf.get(TFamille_.intPRICE), jf.get(TFamille_.intPAF)));

                break;
            case Constant.EQUAL:
                predicates.add(cb.equal(jf.get(TFamille_.intPRICE), jf.get(TFamille_.intPAF)));

                break;
            case Constant.MORE:
                predicates.add(cb.greaterThan(jf.get(TFamille_.intPRICE), jf.get(TFamille_.intPAF)));

                break;
            default:
                break;
            }
        }
        if (!StringUtils.isEmpty(param.getStockFiltre()) && param.getStock() != null) {
            // Base de comparaison du filtre stock : stock rayon seul (comportement
            // historique) ou stock total rayon + reserve, selon la case « Inclure le
            // stock reserve » de l'ecran. La jointure reserve (LEFT + coalesce 0 :
            // un article sans ligne de reserve garde le comportement rayon seul)
            // n'est ajoutee que lorsque le filtre en a besoin.
            javax.persistence.criteria.Expression<Integer> stockCompare = st.get(TFamilleStock_.intNUMBERAVAILABLE);
            if (param.isAvecStockReserve()) {
                Join<TFamille, dal.TTypeStockFamille> rs = jf.join("tTypeStockFamilleCollection", JoinType.LEFT);
                rs.on(cb.equal(rs.get("lgTYPESTOCKID").get("lgTYPESTOCKID"), TYPE_STOCK_RESERVE),
                        cb.equal(rs.get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), lgEmplacementId));
                stockCompare = cb.sum(stockCompare, cb.coalesce(rs.get("intNUMBER").as(Integer.class), 0));
            }
            switch (param.getStockFiltre()) {
            case Constant.LESS:
                predicates.add(cb.lessThan(stockCompare, param.getStock()));

                break;
            case Constant.EQUAL:
                predicates.add(cb.equal(stockCompare, param.getStock()));

                break;
            case Constant.DIFF:
                predicates.add(cb.notEqual(stockCompare, param.getStock()));

                break;
            case Constant.MORE:
                predicates.add(cb.greaterThan(stockCompare, param.getStock()));

                break;
            case Constant.MOREOREQUAL:
                predicates.add(cb.greaterThanOrEqualTo(stockCompare, param.getStock()));
                break;
            case Constant.LESSOREQUAL:
                predicates.add(cb.lessThanOrEqualTo(stockCompare, param.getStock()));

                break;
            default:
                break;

            }
        }
        // Historique : quantite de CHAQUE ligne, avec l'operateur du stock. Remplace par le filtre sur le total vendu
        // (filtreQteVendue, en HAVING) quand l'ecran envoie son propre operateur.
        if (StringUtils.isEmpty(param.getQteVenduFiltre()) && !StringUtils.isEmpty(param.getStockFiltre())
                && param.getQteVendu() != null) {
            switch (param.getStockFiltre()) {
            case Constant.LESS:
                predicates.add(cb.lessThan(root.get(TPreenregistrementDetail_.intQUANTITY), param.getQteVendu()));

                break;
            case Constant.EQUAL:
                predicates.add(cb.equal(root.get(TPreenregistrementDetail_.intQUANTITY), param.getQteVendu()));

                break;
            case Constant.DIFF:
                predicates.add(cb.notEqual(root.get(TPreenregistrementDetail_.intQUANTITY), param.getQteVendu()));

                break;
            case Constant.MORE:
                predicates.add(cb.greaterThan(root.get(TPreenregistrementDetail_.intQUANTITY), param.getQteVendu()));

                break;
            case Constant.MOREOREQUAL:
                predicates.add(
                        cb.greaterThanOrEqualTo(root.get(TPreenregistrementDetail_.intQUANTITY), param.getQteVendu()));
                break;
            case Constant.LESSOREQUAL:
                predicates.add(
                        cb.lessThanOrEqualTo(root.get(TPreenregistrementDetail_.intQUANTITY), param.getQteVendu()));

                break;
            default:
                break;

            }
        }
        return predicates;

    }

    /**
     * Filtre sur la quantite TOTALE vendue par produit (demande du 05/10), pour les requetes groupees par produit :
     * condition HAVING sur la somme, avec l'operateur choisi a l'ecran. Null si l'ecran n'en demande pas.
     */
    javax.persistence.criteria.Predicate filtreQteVendue(CriteriaBuilder cb, Root<TPreenregistrementDetail> root,
            SalesStatsParams param) {
        if (StringUtils.isEmpty(param.getQteVenduFiltre()) || param.getQteVendu() == null) {
            return null;
        }
        javax.persistence.criteria.Expression<Long> total = cb
                .sumAsLong(root.get(TPreenregistrementDetail_.intQUANTITY));
        long valeur = param.getQteVendu();
        switch (param.getQteVenduFiltre()) {
        case Constant.LESS:
            return cb.lessThan(total, valeur);
        case Constant.EQUAL:
            return cb.equal(total, valeur);
        case Constant.DIFF:
            return cb.notEqual(total, valeur);
        case Constant.MORE:
            return cb.greaterThan(total, valeur);
        case Constant.MOREOREQUAL:
            return cb.greaterThanOrEqualTo(total, valeur);
        case Constant.LESSOREQUAL:
            return cb.lessThanOrEqualTo(total, valeur);
        default:
            return null;
        }
    }

    /**
     * Montant d'achat des quantites vendues (retour du 02/11) : prix d'achat enregistre sur la ligne de vente, ou a
     * defaut (lignes anciennes, a 0) le prix d'achat actuel de l'article. Somme calculee dans la meme requete groupee :
     * ni jointure ni lecture de plus.
     */
    private javax.persistence.criteria.Expression<Long> montantAchat(CriteriaBuilder cb,
            Root<TPreenregistrementDetail> root, Join<TPreenregistrementDetail, TFamille> jf) {
        javax.persistence.criteria.Expression<Integer> prix = cb.<Integer> selectCase()
                .when(cb.gt(root.get(TPreenregistrementDetail_.prixAchat), 0),
                        root.get(TPreenregistrementDetail_.prixAchat))
                .otherwise(jf.get(TFamille_.intPAF));
        return cb.sumAsLong(cb.prod(root.get(TPreenregistrementDetail_.intQUANTITY), prix));
    }

    /**
     * Conditions sur les totaux par produit (HAVING) : quantite totale vendue, et « marge negative » du filtre prix
     * d'achat (montant vendu inferieur au montant d'achat sur la periode). Null si l'ecran n'en demande aucune.
     */
    javax.persistence.criteria.Predicate filtresSurTotaux(CriteriaBuilder cb, Root<TPreenregistrementDetail> root,
            Join<TPreenregistrementDetail, TFamille> jf, SalesStatsParams param) {
        javax.persistence.criteria.Predicate qte = filtreQteVendue(cb, root, param);
        if (!Constant.MARGE_NEGATIVE.equals(param.getPrixachatFiltre())) {
            return qte;
        }
        javax.persistence.criteria.Predicate perte = cb
                .lessThan(cb.sumAsLong(root.get(TPreenregistrementDetail_.intPRICE)), montantAchat(cb, root, jf));
        return qte == null ? perte : cb.and(qte, perte);
    }

    @Override
    public List<VenteDetailsDTO> getArticlesVendus(SalesStatsParams params) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<VenteDetailsDTO> cq = cb.createQuery(VenteDetailsDTO.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> jp = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            Join<TPreenregistrementDetail, TFamille> jf = root.join("lgFAMILLEID", JoinType.INNER);
            Join<TFamille, TFamilleStock> st = jf.joinCollection("tFamilleStockCollection", JoinType.INNER);
            cq.select(cb.construct(VenteDetailsDTO.class, jf.get(TFamille_.lgFAMILLEID), jf.get(TFamille_.strNAME),
                    jf.get(TFamille_.intCIP), jp.get(TPreenregistrement_.dtUPDATED),
                    jp.get(TPreenregistrement_.lgUSERID), jp.get(TPreenregistrement_.lgUSERCAISSIERID),
                    jf.get(TFamille_.intSEUILMIN), st.get(TFamilleStock_.intNUMBERAVAILABLE),
                    root.get(TPreenregistrementDetail_.intQUANTITY), root.get(TPreenregistrementDetail_.intAVOIR),
                    jp.get(TPreenregistrement_.strREF), jp.get(TPreenregistrement_.strTYPEVENTE),
                    jf.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID),
                    jf.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.strLIBELLEE),
                    root.get(TPreenregistrementDetail_.intPRICE), jp.get(TPreenregistrement_.strREFTICKET)))
                    .orderBy(cb.asc(jp.get(TPreenregistrement_.dtUPDATED)));
            List<Predicate> predicates = articlesVendusSpecialisation(cb, root, jp, jf, st, params);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<VenteDetailsDTO> q = getEntityManager().createQuery(cq);
            if (!params.isAll()) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());

            }
            List<VenteDetailsDTO> resultats = q.getResultList();
            enrichirStockReserve(resultats, params);
            return resultats;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject articlesVendus(SalesStatsParams params) throws JSONException {
        params.setUserId(this.sessionHelperService.getCurrentUser());
        JSONObject json = new JSONObject();
        long count = getArticlesVendusCount(params);
        if (count == 0) {
            json.put("total", count);
            json.put("data", new JSONArray()).put("metaData", new JSONObject().put("montantTotal", 0));
            return json;
        }
        List<VenteDetailsDTO> data = getArticlesVendus(params);
        json.put("total", count);
        json.put("data", new JSONArray(data)).put("metaData",
                new JSONObject().put("montantTotal", totalMontantArticleVendus(params)));
        return json;
    }

    private long getArticlesVendusCount(SalesStatsParams params) {
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> jp = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            Join<TPreenregistrementDetail, TFamille> jf = root.join("lgFAMILLEID", JoinType.INNER);
            Join<TFamille, TFamilleStock> st = jf.joinCollection("tFamilleStockCollection", JoinType.INNER);
            List<Predicate> predicates = articlesVendusSpecialisation(cb, root, jp, jf, st, params);
            cq.select(cb.count(root));
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            return (long) q.getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }

    }

    private long totalMontantArticleVendus(SalesStatsParams params) {
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> jp = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            Join<TPreenregistrementDetail, TFamille> jf = root.join("lgFAMILLEID", JoinType.INNER);
            Join<TFamille, TFamilleStock> st = jf.joinCollection("tFamilleStockCollection", JoinType.INNER);
            List<Predicate> predicates = articlesVendusSpecialisation(cb, root, jp, jf, st, params);
            cq.select(cb.sumAsLong(root.get(TPreenregistrementDetail_.intPRICE)));
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            return (long) q.getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }

    }

    /*
     * Lecture des ventes par la date (OrdreLectureVentes) : seuils mesures le 05/10 sur le banc. Le gain est net tant
     * que la periode ne couvre qu'une partie des ventes (un an sur trois : liste 8,5 s -> 6 s, resume 7,8 s -> 3,2 s,
     * un an pour un caissier 7,5 s -> 2,6 s, memes resultats) ; au-dela (liste vers la moitie des ventes, resume vers
     * les trois quarts), l'ordre choisi par MariaDB redevient meilleur et on le laisse.
     */
    private static final double PART_MAX_LISTE = 0.40;
    private static final double PART_MAX_RESUME = 0.60;
    private static volatile LocalDateTime premiereVente;
    private static volatile long premiereVenteLue = 0;
    private static volatile Boolean indexVentesPresent;

    /**
     * Part (estimee par les dates) de l'historique des ventes couverte par la periode (0 a 1), ou -1 si la lecture par
     * la date ne doit pas etre imposee : filtre produit, recherche, rayon ou grossiste (l'optimiseur part alors d'un
     * petit nombre de produits, a bon escient), index absent, ou lecture impossible.
     */
    double partDesVentesDeLaPeriode(SalesStatsParams params) {
        try {
            // Uniquement sans filtre selectif sur les produits : avec un produit, une recherche, un rayon, un
            // grossiste,
            // un filtre de stock, de seuil ou de prix d'achat, l'optimiseur part a bon escient des produits retenus
            // (mesure : stock = 0 sur un an, 4 s par les produits).
            if (!StringUtils.isEmpty(params.getProduitId()) || !StringUtils.isEmpty(params.getQuery())
                    || (!StringUtils.isEmpty(params.getRayonId()) && !"ALL".equals(params.getRayonId()))
                    || (!StringUtils.isEmpty(params.getGrossisteId()) && !"ALL".equals(params.getGrossisteId()))
                    || !StringUtils.isEmpty(params.getStockFiltre())
                    || !StringUtils.isEmpty(params.getTypeTransaction())
                    || (!StringUtils.isEmpty(params.getPrixachatFiltre())
                            && !Constant.MARGE_NEGATIVE.equals(params.getPrixachatFiltre()))) {
                // « marge negative » ne retient aucun produit a l'avance (HAVING sur les totaux) : meme lecture
                // que sans filtre
                return -1;
            }
            if (indexVentesPresent == null) {
                indexVentesPresent = ((Number) getEntityManager()
                        .createNativeQuery(
                                "SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()"
                                        + " AND TABLE_NAME = 't_preenregistrement' AND INDEX_NAME = ?1")
                        .setParameter(1, OrdreLectureVentes.INDEX).getSingleResult()).longValue() > 0;
            }
            if (!indexVentesPresent) {
                return -1;
            }
            // Part estimee par les DATES (aucune requete par appel : un comptage des ventes de la periode coutait
            // jusqu'a
            // plusieurs secondes sur tout l'historique) : duree de la periode rapportee a celle de l'historique, depuis
            // la premiere vente (lue une fois par heure, par l'index de date).
            long maintenant = System.currentTimeMillis();
            if (premiereVente == null || maintenant - premiereVenteLue > 60 * 60 * 1000L) {
                Object min = getEntityManager().createNativeQuery("SELECT MIN(dt_UPDATED) FROM t_preenregistrement")
                        .getSingleResult();
                if (min == null) {
                    return -1;
                }
                premiereVente = ((java.sql.Timestamp) min).toLocalDateTime();
                premiereVenteLue = maintenant;
            }
            LocalDateTime fin = LocalDateTime.now();
            LocalDateTime debut = LocalDateTime.of(params.getDtStart(), params.gethStart());
            LocalDateTime finPeriode = LocalDateTime.of(params.getDtEnd(), params.gethEnd());
            if (debut.isBefore(premiereVente)) {
                debut = premiereVente;
            }
            if (finPeriode.isAfter(fin)) {
                finPeriode = fin;
            }
            double historique = java.time.Duration.between(premiereVente, fin).toMinutes();
            if (historique <= 0) {
                return -1;
            }
            double periode = Math.max(0, java.time.Duration.between(debut, finPeriode).toMinutes());
            return Math.min(1d, periode / historique);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "part des ventes de la periode", e);
            return -1;
        }
    }

    /** Execute la lecture en imposant l'ordre « ventes d'abord » si la periode le justifie (seuil donne). */
    private <T> T lireVentesParDate(SalesStatsParams params, double seuil, java.util.function.Supplier<T> lecture) {
        double part = partDesVentesDeLaPeriode(params);
        if (part < 0 || part > seuil) {
            return lecture.get();
        }
        OrdreLectureVentes.activer();
        try {
            return lecture.get();
        } finally {
            OrdreLectureVentes.desactiver();
        }
    }

    @Override
    public List<VenteDetailsDTO> getArticlesVendusRecap(SalesStatsParams params) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<VenteDetailsDTO> cq = cb.createQuery(VenteDetailsDTO.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> jp = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            Join<TPreenregistrementDetail, TFamille> jf = root.join("lgFAMILLEID", JoinType.INNER);
            Join<TFamille, TFamilleStock> st = jf.joinCollection("tFamilleStockCollection", JoinType.INNER);
            cq.select(cb.construct(VenteDetailsDTO.class, jf.get(TFamille_.lgFAMILLEID), jf.get(TFamille_.strNAME),
                    jf.get(TFamille_.intCIP), jp.get(TPreenregistrement_.lgUSERID),
                    jp.get(TPreenregistrement_.lgUSERCAISSIERID), st.get(TFamilleStock_.intNUMBERAVAILABLE),
                    cb.sumAsLong(root.get(TPreenregistrementDetail_.intQUANTITY)),
                    cb.sumAsLong(root.get(TPreenregistrementDetail_.intAVOIR)),
                    jf.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID),
                    jf.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.strLIBELLEE),
                    cb.sumAsLong(root.get(TPreenregistrementDetail_.intPRICE)), jf.get(TFamille_.intPAF),
                    montantAchat(cb, root, jf))).groupBy(root.get(TPreenregistrementDetail_.lgFAMILLEID))
                    /*
                     * plan du 03/12 : deux produits de meme designation sortaient dans un ordre quelconque (ecran,
                     * pages, exports differents) ; l'identifiant du produit les departage
                     */
                    .orderBy(cb.asc(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME)),
                            cb.asc(jf.get(TFamille_.lgFAMILLEID)));
            List<Predicate> predicates = articlesVendusSpecialisation(cb, root, jp, jf, st, params);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            javax.persistence.criteria.Predicate totalVendu = filtresSurTotaux(cb, root, jf, params);
            if (totalVendu != null) {
                cq.having(totalVendu);
            }
            TypedQuery<VenteDetailsDTO> q = getEntityManager().createQuery(cq);
            if (!params.isAll()) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }
            List<VenteDetailsDTO> resultats = lireVentesParDate(params, PART_MAX_LISTE, q::getResultList);
            enrichirStockReserve(resultats, params);
            return resultats;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    /**
     * Nombre de produits et montant du recapitulatif quand le filtre porte sur la quantite TOTALE vendue : la condition
     * est un HAVING, on compte donc les groupes retenus (un par produit).
     */
    @SuppressWarnings("unchecked")
    private long[] resumeRecapParTotalVendu(SalesStatsParams params) {
        CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
        CriteriaQuery<Tuple> cq = cb.createTupleQuery();
        Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
        Join<TPreenregistrementDetail, TPreenregistrement> jp = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
        Join<TPreenregistrementDetail, TFamille> jf = root.join("lgFAMILLEID", JoinType.INNER);
        Join<TFamille, TFamilleStock> st = jf.joinCollection("tFamilleStockCollection", JoinType.INNER);
        List<Predicate> predicates = articlesVendusSpecialisation(cb, root, jp, jf, st, params);
        cq.multiselect(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEID).alias("produit"),
                cb.coalesce(cb.sumAsLong(root.get(TPreenregistrementDetail_.intPRICE)), 0L).alias("montant"))
                .groupBy(root.get(TPreenregistrementDetail_.lgFAMILLEID));
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        cq.having(filtresSurTotaux(cb, root, jf, params));
        long nombre = 0;
        long montant = 0;
        TypedQuery<Tuple> requete = getEntityManager().createQuery(cq);
        for (Tuple t : lireVentesParDate(params, PART_MAX_LISTE, requete::getResultList)) {
            nombre++;
            montant += t.get("montant", Long.class);
        }
        return new long[] { nombre, montant };
    }

    private long[] getArticlesVendusRecapSummary(SalesStatsParams params) {
        try {
            if ((!StringUtils.isEmpty(params.getQteVenduFiltre()) && params.getQteVendu() != null)
                    || Constant.MARGE_NEGATIVE.equals(params.getPrixachatFiltre())) {
                return resumeRecapParTotalVendu(params);
            }

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            // CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            CriteriaQuery<Tuple> cq = cb.createTupleQuery();
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> jp = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            Join<TPreenregistrementDetail, TFamille> jf = root.join("lgFAMILLEID", JoinType.INNER);
            Join<TFamille, TFamilleStock> st = jf.joinCollection("tFamilleStockCollection", JoinType.INNER);
            List<Predicate> predicates = articlesVendusSpecialisation(cb, root, jp, jf, st, params);
            cq.multiselect(cb.countDistinct(root.get(TPreenregistrementDetail_.lgFAMILLEID)).alias("count"),
                    cb.coalesce(cb.sumAsLong(root.get(TPreenregistrementDetail_.intPRICE)), 0L).alias("montantTotal"));
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<Tuple> requete = getEntityManager().createQuery(cq);
            Tuple tuple = lireVentesParDate(params, PART_MAX_RESUME, requete::getSingleResult);
            return new long[] { tuple.get("count", Long.class), tuple.get("montantTotal", Long.class) };

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

            return new long[] { 0, 0 };
        }

    }

    @Override
    public JSONObject articlesVendusRecap(SalesStatsParams params) throws JSONException {
        params.setUserId(this.sessionHelperService.getCurrentUser());
        JSONObject json = new JSONObject();
        long[] summary = getArticlesVendusRecapSummary(params);
        long count = summary[0];

        if (count == 0) {
            json.put("total", count);
            json.put("data", new JSONArray()).put("metaData", new JSONObject().put("montantTotal", 0));
            return json;
        }
        List<VenteDetailsDTO> data = getArticlesVendusRecap(params);
        json.put("total", count);
        json.put("data", new JSONArray(data)).put("metaData", new JSONObject().put("montantTotal", summary[1]));
        return json;
    }

    @Override
    public JSONObject articleVendusASuggerer(SalesStatsParams params, boolean isReappro) throws JSONException {
        if (isReappro) {
            return suggestionService.suggererQteReappro(articlesVendusASuggerer(params));
        }
        return suggestionService.makeSuggestion(articlesVendusASuggerer(params));
    }

    private Set<VenteDetailsDTO> articlesVendusASuggerer(SalesStatsParams params) {
        List<VenteDetailsDTO> datas;
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<VenteDetailsDTO> cq = cb.createQuery(VenteDetailsDTO.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> jp = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            Join<TPreenregistrementDetail, TFamille> jf = root.join("lgFAMILLEID", JoinType.INNER);
            Join<TFamille, TFamilleStock> st = jf.joinCollection("tFamilleStockCollection", JoinType.INNER);
            cq.select(cb.construct(VenteDetailsDTO.class, jf.get(TFamille_.lgFAMILLEID),
                    cb.sumAsLong(root.get(TPreenregistrementDetail_.intQUANTITY)),
                    jf.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID), jf.get(TFamille_.boolDECONDITIONNE),
                    jf.get(TFamille_.lgFAMILLEPARENTID))).groupBy(root.get(TPreenregistrementDetail_.lgFAMILLEID));
            List<Predicate> predicates = articlesVendusSpecialisation(cb, root, jp, jf, st, params);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            javax.persistence.criteria.Predicate totalVendu = filtresSurTotaux(cb, root, jf, params);
            if (totalVendu != null) {
                cq.having(totalVendu);
            }
            TypedQuery<VenteDetailsDTO> q = getEntityManager().createQuery(cq);
            datas = q.getResultList();
            List<VenteDetailsDTO> details = new ArrayList<>();
            Iterator<VenteDetailsDTO> iterator = datas.iterator();
            while (iterator.hasNext()) {
                VenteDetailsDTO next = iterator.next();
                if (next.isDeconditionne()) {
                    details.add(next);
                    iterator.remove();

                }

            }
            Set<VenteDetailsDTO> datasFinal = datas.stream().collect(Collectors.toSet());
            Map<String, Integer> map = details.stream().collect(Collectors.groupingBy(
                    VenteDetailsDTO::getLgFAMILLEPARENTID, Collectors.summingInt(VenteDetailsDTO::getIntQUANTITY)));
            for (Map.Entry<String, Integer> entry : map.entrySet()) {
                String key = entry.getKey();
                Integer val = entry.getValue();
                TFamille famille = getById(key);
                if (famille == null) {
                    LOG.log(Level.WARNING, "Suggestion articles vendus: boite CH introuvable pour le produit {0}", key);
                    continue;
                }
                Integer numberDetail = famille.getIntNUMBERDETAIL();
                if (numberDetail == null || numberDetail <= 0) {
                    LOG.log(Level.WARNING, "Suggestion articles vendus: nombre de details invalide pour la boite {0}",
                            key);
                    continue;
                }
                int qty = (int) Math.ceil(Double.valueOf(val) / numberDetail);
                VenteDetailsDTO d = new VenteDetailsDTO();
                d.setLgFAMILLEID(key);
                d.setLgPREENREGISTREMENTDETAILID(key);
                d.setIntQUANTITY(qty);
                d.setTypeVente(
                        famille.getLgGROSSISTEID() != null ? famille.getLgGROSSISTEID().getLgGROSSISTEID() : null);
                Set<VenteDetailsDTO> setD = new HashSet<>();
                if (datasFinal.contains(d)) {
                    Iterator<VenteDetailsDTO> iterator1 = datasFinal.iterator();
                    while (iterator1.hasNext()) {
                        VenteDetailsDTO next = iterator1.next();
                        if (next.equals(d)) {
                            iterator1.remove();
                            next.setIntQUANTITY(next.getIntQUANTITY() + qty);
                            setD.add(next);
                        }

                    }
                } else {
                    datasFinal.add(d);
                }
                datasFinal.addAll(setD);
            }
            return datasFinal;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptySet();
        }
    }

    private TFamille getById(String id) {
        try {
            return getEntityManager().find(TFamille.class, id);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return null;
    }

    @Override
    public List<TPreenregistrementDetail> venteDetailByVenteId(String venteId) {
        try {
            TypedQuery<TPreenregistrementDetail> q = getEntityManager().createQuery(
                    "SELECT o FROM TPreenregistrementDetail o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?1",
                    TPreenregistrementDetail.class);
            q.setParameter(1, venteId);
            return q.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public VenteDTO findVenteDTOById(String idVente) {
        TPreenregistrement preenregistrement = getEntityManager().find(TPreenregistrement.class, idVente);
        return new VenteDTO(preenregistrement,
                venteDetailByVenteId(idVente).stream().map(VenteDetailsDTO::new).collect(Collectors.toList()),
                new ClientDTO(preenregistrement.getClient()));
    }

    @Override
    public List<VenteDetailsDTO> annulationVentePlus(SalesStatsParams params) {
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrementDetail> cq = cb.createQuery(TPreenregistrementDetail.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root
                    .join(TPreenregistrementDetail_.lgPREENREGISTREMENTID, JoinType.INNER);
            cq.select(root).orderBy(cb.asc(st.get(TPreenregistrement_.dtUPDATED)));
            List<Predicate> predicates = predicatesVentesAnnulees(params, cb, root, st);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TPreenregistrementDetail> q = getEntityManager().createQuery(cq);
            return q.getResultList().stream().map(v -> new VenteDetailsDTO(v, true)).collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private List<TPreenregistrementDetail> effectivesSales(LocalDate dtStart, LocalDate dtEnd, boolean checked,
            String emplacementId) {
        try {
            TypedQuery<TPreenregistrementDetail> query = getEntityManager().createQuery(
                    "SELECT o FROM TPreenregistrementDetail o,TPreenregistrement p WHERE  p.lgPREENREGISTREMENTID=o.lgPREENREGISTREMENTID AND p.lgPREENREGISTREMENTID IN (SELECT o.pkey FROM MvtTransaction o WHERE o.mvtDate BETWEEN ?1 AND ?2 AND o.magasin.lgEMPLACEMENTID=?3 AND o.checked=?4 )",
                    TPreenregistrementDetail.class);
            query.setParameter(1, dtStart);
            query.setParameter(2, dtEnd);
            query.setParameter(3, emplacementId);
            query.setParameter(4, checked);
            return query.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    // @Override
    public List<TvaDTO> tvasRapportcc(Params params) {
        if (caisseService.getKeyTakeIntoAccount() || caisseService.getKeyParams()) {
            return tvasRapport0(params);
        }
        List<TvaDTO> datas = new ArrayList<>();

        try {
            List<TPreenregistrementDetail> details = effectivesSales(LocalDate.parse(params.getDtStart()),
                    LocalDate.parse(params.getDtEnd()), true,
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            Map<Integer, List<TPreenregistrementDetail>> tvamap = details.stream()
                    .collect(Collectors.groupingBy(TPreenregistrementDetail::getValeurTva));
            tvamap.forEach((k, v) -> {
                TvaDTO otva = new TvaDTO();
                otva.setTaux(k);
                Double ht = 0d;
                long ttc = 0;
                Double tva = 0d;
                for (TPreenregistrementDetail op : v) {

                    double mttc = op.getIntPRICE();
                    double valeurTva = 1 + (Double.valueOf(k) / 100);
                    double htAmont = Math.ceil(mttc / valeurTva);
                    double montantTva = mttc - htAmont;
                    ht += htAmont;
                    ttc += op.getIntPRICE();
                    tva += montantTva;

                }

                otva.setMontantHt(ht.longValue());
                otva.setMontantTtc(ttc);
                otva.setMontantTva(tva.longValue());
                datas.add(otva);
            });

            return datas;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<TvaDTO> tvasDataReport(Params params) {
        if (caisseService.getKeyTakeIntoAccount() || caisseService.getKeyParams()) {
            return tvasRapport0(params);
        }
        return donneesTvaV2(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()), true,
                params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());

    }

    private TvaDTO donneesTvasRattrapage(LocalDate dtStart, LocalDate dtEnd, boolean checked, String emplacementId) {
        try {
            TypedQuery<TvaDTO> query = getEntityManager().createQuery(
                    "SELECT new commonTasks.dto.TvaDTO(SUM(o.prixUn*o.qteMvt)) FROM HMvtProduit o WHERE o.mvtDate BETWEEN :dtStart AND :dtEnd AND o.emplacement.lgEMPLACEMENTID=:empl AND o.checked=:checked AND o.typemvtproduit.id IN :categ AND o.pkey NOT IN (SELECT e.lgPREENREGISTREMENTDETAILID FROM TPreenregistrementDetail e )",
                    TvaDTO.class);
            query.setParameter("dtStart", dtStart);
            query.setParameter("dtEnd", dtEnd);
            query.setParameter("empl", emplacementId);
            query.setParameter("checked", checked);
            query.setParameter("categ", Arrays.asList(Constant.VENTE, Constant.ANNULATION_DE_VENTE));
            return query.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    @Override
    public List<TvaDTO> tvasRapport0(Params params) {
        List<TvaDTO> datas = new ArrayList<>();
        try {
            long montant = caisseService.montantAccount(LocalDate.parse(params.getDtStart()),
                    LocalDate.parse(params.getDtEnd()), params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID(),
                    TypeTransaction.VENTE_COMPTANT, Constant.MODE_ESP, Constant.MVT_REGLE_VNO);

            List<HMvtProduit> details = donneesTvas(LocalDate.parse(params.getDtStart()),
                    LocalDate.parse(params.getDtEnd()), true,
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            Map<Integer, List<HMvtProduit>> tvamap = details.stream()
                    .collect(Collectors.groupingBy(HMvtProduit::getValeurTva));
            LongAdder adder = new LongAdder();
            LongAdder ttt = new LongAdder();
            tvamap.forEach((k, v) -> {
                TvaDTO otva = new TvaDTO();
                otva.setTaux(k);
                LongAdder ht = new LongAdder();
                LongAdder ttc = new LongAdder();
                LongAdder tva = new LongAdder();
                v.stream().forEach(l -> {
                    ttt.add(l.getPrixUn() * l.getQteMvt());
                    long mttc = l.getPrixUn() * (l.getQteMvt() - l.getUg());
                    Double valeurTva = 1 + (Double.valueOf(k) / 100);
                    long htAmont = (long) Math.ceil(mttc / valeurTva);
                    long montantTva = mttc - htAmont;
                    ht.add(htAmont);
                    ttc.add(mttc);
                    adder.add(mttc);
                    tva.add(montantTva);

                });

                otva.setMontantHt(ht.longValue());
                otva.setMontantTtc(ttc.longValue());
                otva.setMontantTva(tva.longValue());
                datas.add(otva);
            });

            // long mtn = adder.longValue() - montant;
            if (montant != 0) {
                ListIterator listIterator = datas.listIterator();
                while (listIterator.hasNext()) {
                    TvaDTO next = (TvaDTO) listIterator.next();
                    if (next.getTaux() == 0) {
                        TvaDTO e = new TvaDTO();
                        e.setTaux(next.getTaux());
                        e.setMontantHt(next.getMontantHt() - montant);
                        e.setMontantTtc(next.getMontantTtc() - montant);
                        e.setMontantTva(next.getMontantTva());
                        listIterator.set(e);

                    }

                }
            }

            return datas;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject tvasViewData2(Params params) throws JSONException {
        JSONObject json = new JSONObject();
        List<TvaDTO> datas;
        if (StringUtils.isNotBlank(params.getRef()) && !params.getRef().equalsIgnoreCase("TOUT")) {
            datas = tvasRapportVNO2(params);
        } else {
            datas = tvasRapport2(params);
        }
        json.put("total", datas.size());
        json.put("data", new JSONArray(datas));
        return json;
    }

    @Override
    public List<TvaDTO> donneesTvas2(LocalDate dtStart, LocalDate dtEnd, boolean checked, String emplacementId) {
        try {
            TypedQuery<TvaDTO> query = getEntityManager().createQuery(
                    "SELECT new commonTasks.dto.TvaDTO(o.valeurTva,SUM(o.prixUn*o.qteMvt)) FROM HMvtProduit o WHERE o.mvtDate BETWEEN :dtStart AND :dtEnd AND o.emplacement.lgEMPLACEMENTID=:empl AND o.checked=:checked AND o.typemvtproduit.id IN :categ GROUP BY o.valeurTva",
                    TvaDTO.class);
            query.setParameter("dtStart", dtStart);
            query.setParameter("dtEnd", dtEnd);
            query.setParameter("empl", emplacementId);
            query.setParameter("checked", checked);
            query.setParameter("categ", Arrays.asList(Constant.VENTE, Constant.ANNULATION_DE_VENTE));
            return query.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    @Override
    public List<TvaDTO> tvasRapport2(Params params) {
        if (caisseService.getKeyTakeIntoAccount() || caisseService.getKeyParams()) {
            return tvasRapport20(params);
        }

        try {
            List<TvaDTO> details = donneesTvas2(LocalDate.parse(params.getDtStart()),
                    LocalDate.parse(params.getDtEnd()), true,
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            details.forEach(v -> {
                Double valeurTva = 1 + (Double.valueOf(v.getTaux()) / 100);
                long htAmont = (long) Math.ceil(v.getMontantTtc() / valeurTva);
                long montantTva = v.getMontantTtc() - htAmont;
                v.setMontantHt(htAmont);
                v.setMontantTva(montantTva);
            });
            details.sort(Comparator.comparing(TvaDTO::getTaux));
            return details;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<TvaDTO> tvasRapport20(Params params) {
        try {
            long montant = caisseService.montantAccount(LocalDate.parse(params.getDtStart()),
                    LocalDate.parse(params.getDtEnd()), true,
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), TypeTransaction.VENTE_COMPTANT,
                    Constant.MODE_ESP, Constant.MVT_REGLE_VNO);
            List<TvaDTO> details = donneesTvas2(LocalDate.parse(params.getDtStart()),
                    LocalDate.parse(params.getDtEnd()), true,
                    params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            details.forEach(v -> {
                Double valeurTva = 1 + (Double.valueOf(v.getTaux()) / 100);
                long htAmont = (long) Math.ceil(v.getMontantTtc() / valeurTva);
                long montantTva = v.getMontantTtc() - htAmont;
                v.setMontantHt(htAmont);
                v.setMontantTva(montantTva);
                if (v.getTaux() == 0) {
                    v.setMontantHt(v.getMontantHt() - montant);
                    v.setMontantTtc(v.getMontantTtc() - montant);
                }
            });
            details.sort(Comparator.comparing(TvaDTO::getTaux));
            return details;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<TvaDTO> tvasRapportVNO2(Params params) {
        List<TvaDTO> details = donneesTvaV2(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()),
                true, params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), "VNO");
        try {
            for (TvaDTO v : details) {
                Double valeurTva = 1 + (Double.valueOf(v.getTaux()) / 100);
                long htAmont = (long) Math.ceil(v.getMontantTtc() / valeurTva);
                long montantTva = v.getMontantTtc() - htAmont;
                v.setMontantHt(htAmont);
                v.setMontantTva(montantTva);
                if (v.getTaux() == 0) {
                    TvaDTO VO = donneesTvasVO(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()),
                            true, params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), "VO");
                    if (VO != null) {
                        v.setMontantTtc(v.getMontantTtc() + VO.getMontantTtc());
                        v.setMontantHt(v.getMontantHt() + VO.getMontantTtc());
                    }
                    TvaDTO ajdust = donneesTvasRattrapage(LocalDate.parse(params.getDtStart()),
                            LocalDate.parse(params.getDtEnd()), true,
                            params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
                    if (ajdust != null) {
                        v.setMontantTtc(v.getMontantTtc() + ajdust.getMontantTtc());
                        v.setMontantHt(v.getMontantHt() + ajdust.getMontantTtc());
                    }
                }
            }
            details.sort(Comparator.comparing(TvaDTO::getTaux));
            return details;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private List<TvaDTO> donneesTvaV2(LocalDate dtStart, LocalDate dtEnd, boolean checked, String emplacementId,
            String venteType) {
        try {

            TypedQuery<TvaDTO> query = getEntityManager().createQuery(
                    "SELECT new commonTasks.dto.TvaDTO(o.valeurTva,SUM(o.qteMvt*o.prixUn)) FROM HMvtProduit o WHERE o.mvtDate BETWEEN :dtStart AND :dtEnd AND o.emplacement.lgEMPLACEMENTID=:empl AND o.checked=:checked AND o.typemvtproduit.id IN :categ AND EXISTS (SELECT e.lgPREENREGISTREMENTDETAILID FROM TPreenregistrementDetail e WHERE e.lgPREENREGISTREMENTDETAILID = o.pkey AND e.lgPREENREGISTREMENTID.strTYPEVENTE=:typeVente) GROUP BY o.valeurTva",
                    TvaDTO.class);
            query.setParameter("dtStart", dtStart);
            query.setParameter("dtEnd", dtEnd);
            query.setParameter("empl", emplacementId);
            query.setParameter("checked", checked);
            query.setParameter("categ", Arrays.asList(Constant.VENTE, Constant.ANNULATION_DE_VENTE));
            query.setParameter("typeVente", venteType);
            return query.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<TvaDTO> tvaRapport2(Params params) {
        if (caisseService.getKeyTakeIntoAccount() || caisseService.getKeyParams()) {
            return tvasRapport20(params);
        }
        List<TvaDTO> datas;
        try {
            if (StringUtils.isNoneBlank(params.getRef())) {
                datas = donneesTvas2(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()), true,
                        params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID(), params.getRef());
            } else {
                datas = donneesTvas2(LocalDate.parse(params.getDtStart()), LocalDate.parse(params.getDtEnd()), true,
                        params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            }

            datas.forEach(v -> {
                Double valeurTva = 1 + (Double.valueOf(v.getTaux()) / 100);
                long htAmont = (long) Math.ceil(v.getMontantTtc() / valeurTva);
                long montantTva = v.getMontantTtc() - htAmont;
                v.setMontantHt(htAmont);
                v.setMontantTva(montantTva);
            });
            datas.sort(Comparator.comparing(TvaDTO::getTaux));

            return datas;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private List<TvaDTO> donneesTvas2(LocalDate dtStart, LocalDate dtEnd, boolean checked, String emplacementId,
            String venteType) {
        try {
            TypedQuery<TvaDTO> query = getEntityManager().createQuery(
                    "SELECT new commonTasks.dto.TvaDTO(o.valeurTva,SUM(o.prixUn*o.qteMvt)) FROM HMvtProduit o WHERE o.mvtDate BETWEEN :dtStart AND :dtEnd AND o.emplacement.lgEMPLACEMENTID=:empl AND o.checked=:checked AND o.typemvtproduit.id IN :categ AND EXISTS (SELECT e.lgPREENREGISTREMENTDETAILID FROM TPreenregistrementDetail e WHERE e.lgPREENREGISTREMENTDETAILID = o.pkey AND e.lgPREENREGISTREMENTID.strTYPEVENTE=:typeVente) GROUP BY o.valeurTva",
                    TvaDTO.class);
            query.setParameter("dtStart", dtStart);
            query.setParameter("dtEnd", dtEnd);
            query.setParameter("empl", emplacementId);
            query.setParameter("checked", checked);
            query.setParameter("categ", Arrays.asList(Constant.VENTE, Constant.ANNULATION_DE_VENTE));
            query.setParameter("typeVente", venteType);
            return query.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<TvaDTO> tvasRapportJournalier2(Params params) {
        List<TvaDTO> datas = donneesTvaGrouperParJour(LocalDate.parse(params.getDtStart()),
                LocalDate.parse(params.getDtEnd()), true,
                params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());

        for (TvaDTO v : datas) {
            Double valeurTva = 1 + (Double.valueOf(v.getTaux()) / 100);
            long htAmont = (long) Math.ceil(v.getMontantTtc() / valeurTva);
            long montantTva = v.getMontantTtc() - htAmont;
            v.setMontantHt(htAmont);
            v.setMontantTva(montantTva);
            v.setDateOperation(v.getLocalOperation().format(DateTimeFormatter.ofPattern("dd/MM/yyyy")));

        }
        datas.sort(Comparator.comparing(TvaDTO::getLocalOperation));

        return datas;
    }

    private List<TvaDTO> donneesTvaGrouperParJour(LocalDate dtStart, LocalDate dtEnd, boolean checked,
            String emplacementId) {
        try {
            TypedQuery<TvaDTO> query = getEntityManager().createQuery(
                    "SELECT new commonTasks.dto.TvaDTO(o.valeurTva,SUM(o.prixUn*o.qteMvt),o.mvtDate) FROM HMvtProduit o WHERE o.mvtDate BETWEEN :dtStart AND :dtEnd AND o.emplacement.lgEMPLACEMENTID=:empl AND o.checked=:checked AND o.typemvtproduit.id IN :categ GROUP BY o.valeurTva,o.mvtDate",
                    TvaDTO.class);
            query.setParameter("dtStart", dtStart);
            query.setParameter("dtEnd", dtEnd);
            query.setParameter("empl", emplacementId);
            query.setParameter("checked", checked);
            query.setParameter("categ", Arrays.asList(Constant.VENTE, Constant.ANNULATION_DE_VENTE));
            return query.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    List<Predicate> predicatesVentes(SalesStatsParams params, CriteriaBuilder cb, Root<TPreenregistrementDetail> root,
            Join<TPreenregistrementDetail, TPreenregistrement> st) {
        List<Predicate> predicates = new ArrayList<>();
        // DateTimeFormatter formatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
        Date dtStart = java.sql.Timestamp.valueOf(LocalDateTime.of(params.getDtStart(), params.gethStart()));
        Date dtEnd = java.sql.Timestamp.valueOf(LocalDateTime.of(params.getDtEnd(), params.gethEnd()).withSecond(59));

        if (params.isDepotOnly()) {
            CriteriaBuilder.In<String> types = cb
                    .in(st.get(TPreenregistrement_.lgTYPEVENTEID).get(TTypeVente_.lgTYPEVENTEID));
            if (StringUtils.isEmpty(params.getTypeDepotId())) {
                Set.of(Constant.VENTE_DEPOT_AGREE, Constant.VENTE_DEPOT_EXTENSION).forEach(types::value);
            } else {
                Set.of(params.getTypeDepotId()).forEach(types::value);
            }

            predicates.add(types);
            if (StringUtils.isNotEmpty(params.getDepotId())) {
                predicates.add(cb.equal(st.get(TPreenregistrement_.pkBrand), params.getDepotId()));
            }
        }
        if (params.isSansBon()) {
            predicates.add(cb.and(cb.isTrue(st.get(TPreenregistrement_.bWITHOUTBON))));
            predicates.add(cb.and(cb.isFalse(st.get(TPreenregistrement_.bISCANCEL))));
        }
        if (params.isOnlyAvoir()) {
            predicates.add(cb.and(cb.isFalse(st.get(TPreenregistrement_.bISCANCEL))));
            if (params.isAvoirCloture()) {
                // Onglet "Avoir cloture" : avoirs historises et desormais fermes,
                // filtres sur la date de cloture de l'avoir
                predicates.add(cb.isTrue(st.get(TPreenregistrement_.bHASAVOIR)));
                predicates.add(cb.isFalse(st.get(TPreenregistrement_.bISAVOIR)));
                predicates.add(cb.greaterThanOrEqualTo(st.get(TPreenregistrement_.dtCLOTUREAVOIR), dtStart));
                predicates.add(cb.lessThanOrEqualTo(st.get(TPreenregistrement_.dtCLOTUREAVOIR), dtEnd));
            } else {
                // Onglet "Avoir en cours" : avoirs ouverts, filtres sur la date de vente
                predicates.add(cb.isTrue(st.get(TPreenregistrement_.bISAVOIR)));
                predicates.add(cb.greaterThanOrEqualTo(st.get(TPreenregistrement_.completionDate), dtStart));
                predicates.add(cb.lessThanOrEqualTo(st.get(TPreenregistrement_.completionDate), dtEnd));
            }

        } else {
            predicates.add(cb.greaterThanOrEqualTo(st.get(TPreenregistrement_.dtUPDATED), dtStart));
            predicates.add(cb.lessThanOrEqualTo(st.get(TPreenregistrement_.dtUPDATED), dtEnd));

        }

        predicates.add(cb.equal(st.get(TPreenregistrement_.strSTATUT), Constant.STATUT_IS_CLOSED));
        if (StringUtils.isNoneEmpty(params.getTypeVenteId())) {
            predicates.add(cb.equal(st.get(TPreenregistrement_.strTYPEVENTE), params.getTypeVenteId()));
        }
        if (StringUtils.isNoneEmpty(params.getQuery())) {
            String search = params.getQuery() + "%";
            Predicate predicate = cb
                    .and(cb.or(cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP), search),
                            cb.like(st.get(TPreenregistrement_.strREFTICKET), search),
                            cb.like(st.get(TPreenregistrement_.strREF), search),
                            cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME), search),
                            cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intEAN13), search)));
            predicates.add(predicate);
        }
        TUser currentUser = params.getUserId();
        if (!params.isShowAll()) {
            predicates.add(cb.equal(st.get(TPreenregistrement_.lgUSERID), currentUser));
        }
        if (!params.isShowAllActivities()) {
            TEmplacement te = currentUser.getLgEMPLACEMENTID();
            predicates.add(cb.equal(st.get(TPreenregistrement_.lgUSERID).get(TUser_.lgEMPLACEMENTID), te));
        }
        if (params.isDiscountStat()) {
            predicates.add(cb.notEqual(st.get(TPreenregistrement_.intPRICEREMISE), 0));

        }
        if (StringUtils.isNoneEmpty(params.getTiersPayantId())) {
            Join<TPreenregistrement, TPreenregistrementCompteClientTiersPayent> stp = st
                    .join(TPreenregistrement_.tPreenregistrementCompteClientTiersPayentCollection, JoinType.INNER);
            predicates.add(cb.equal(
                    stp.get(TPreenregistrementCompteClientTiersPayent_.lgCOMPTECLIENTTIERSPAYANTID)
                            .get(TCompteClientTiersPayant_.lgTIERSPAYANTID).get(TTiersPayant_.lgTIERSPAYANTID),
                    params.getTiersPayantId()));
        }
        if (StringUtils.isNoneEmpty(params.getNature())) {
            predicates.add(cb.equal(st.get(TPreenregistrement_.lgNATUREVENTEID).get(TNatureVente_.lgNATUREVENTEID),
                    params.getNature()));
        }
        return predicates;
    }

    @Override
    public SummaryDTO summarySales(SalesStatsParams params) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrement> cq = cb.createQuery(TPreenregistrement.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            cq.select(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)).distinct(true);
            List<Predicate> predicates = predicatesVentes(params, cb, root, st);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TPreenregistrement> q = getEntityManager().createQuery(cq);
            return buildFromPreenregistrement(q.getResultList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new SummaryDTO();
        }

    }

    @Override
    public List<VenteDTO> venteAvecRemise(SalesStatsParams params) {
        boolean canexport = findpermission();
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrement> cq = cb.createQuery(TPreenregistrement.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> st = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            cq.select(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)).distinct(true)
                    .orderBy(cb.asc(st.get(TPreenregistrement_.dtUPDATED)));

            List<Predicate> predicates = predicatesVentes(params, cb, root, st);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            if (!params.isAll()) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }
            List<TPreenregistrement> list = q.getResultList();
            return list.stream()
                    .map(v -> new VenteDTO(findById(v.getLgPREENREGISTREMENTID()),
                            findByParent(v.getLgPREENREGISTREMENTID()), params,
                            findPreenregistrementCompteClient(v.getLgPREENREGISTREMENTID())).canexport(canexport))
                    .collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    /*
     * Audit du 24/12 : somme des ventes de la liste, avec exactement les memes conditions qu'elle (requete du
     * compteur). L'ancienne somme portait sur les lignes de vente : une recherche par produit ne comptait que ses
     * lignes.
     */
    @Override
    public long montantDepot(SalesStatsParams params) {
        try {
            Query query = getEntityManager().createNativeQuery(buildWhereClose(params, VENTE_SQL_MONTANT).toString());
            buildParameters(query, params);
            Number montant = (Number) query.getSingleResult();
            return montant == null ? 0 : montant.longValue();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    private SummaryDTO buildFromPreenregistrement(List<TPreenregistrement> preenregistrements) {

        long montantTTC = 0;
        long montantRemise = 0;
        for (TPreenregistrement preenregistrement : preenregistrements) {
            montantTTC += preenregistrement.getIntPRICE();
            montantRemise += preenregistrement.getIntPRICEREMISE();
        }
        SummaryDTO dTO = new SummaryDTO();
        dTO.setMontantTTC(montantTTC);
        dTO.setMontantRemise(montantRemise);
        return dTO;
    }

    @Override
    public rest.service.dto.VenteDTO getOne(String id) {
        TPreenregistrement tp = this.getEntityManager().find(TPreenregistrement.class, id);
        MvtTransaction mt = findByVente(id);
        rest.service.dto.VenteDTO dto = VenteDTOBuilder.buildVenteDTO(tp, mt);
        // cas 1 du 03/11 : la vente liee (assurance <-> comptant) est lue par le detail de vente ; defaut confirme le
        // 05/11 par le test de rapprochement : la colonne lg_VENTE_LIEE_ID etait ecrite et jamais relue ici
        if (tp != null && StringUtils.isNotBlank(tp.getLgVENTELIEEID())) {
            dto.setVenteLiee(tp.getLgVENTELIEEID());
            TPreenregistrement liee = this.getEntityManager().find(TPreenregistrement.class, tp.getLgVENTELIEEID());
            if (liee != null) {
                dto.setVenteLieeRef(liee.getStrREF());
            }
        }
        return dto;

    }

    private VenteDTO buldFromTuple(Tuple t) {
        VenteDTO v = new VenteDTO();
        v.setLgPREENREGISTREMENTID(t.get("id", String.class));
        v.setStrREF(t.get("ref", String.class));
        v.setIntPRICE(t.get("montant", Integer.class));
        v.setIntPRICEREMISE(t.get("discount", Integer.class));
        v.setStrREFTICKET(t.get("transactionNumber", String.class));
        v.setLgTYPEVENTEID(t.get("typeVenteId", String.class));
        v.setStrSTATUT(t.get("statut", String.class));
        v.setLgREMISEID(t.get("remiseId", String.class));
        v.setDtUPDATED(t.get("dateVente", String.class));
        v.setHeure(t.get("heureVente", String.class));
        v.setStrTYPEVENTE(t.get("typeVente", String.class));
        v.setUserFullName(t.get("userVendeur", String.class));
        return v;
    }

    @Override
    public List<VenteDTO> listePreVentes(SalesStatsParams params) {
        return getPreventeTuples(params).stream().map(this::buldFromTuple).collect(Collectors.toList());
    }

    @Override
    public JSONObject getPreVentes(SalesStatsParams params) throws JSONException {
        JSONObject json = new JSONObject();
        try {

            List<VenteDTO> data = listePreVentes(params);

            json.put("total", data.size());
            json.put("data", new JSONArray(data));

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    private List<Tuple> getPreventeTuples(SalesStatsParams params) {
        try {
            Query q = this.getEntityManager().createNativeQuery(buildPreVentesQuery(params), Tuple.class);
            if ("ALL".equals(params.getStatut())) {
                q.setParameter(1, STATUTS_VENTE_ATTENTE);
            } else {
                q.setParameter(1, Set.of(params.getStatut()));
            }
            /*
             * retour du 25/10 : utilisateur, nature et texte cherche passent en parametres (plus de texte saisi dans la
             * requete), numerotes dans l'ordre ou buildPreVentesQuery les ajoute
             */
            int n = 2;
            if (!this.sessionHelperService.getData().isShowAllVente()) {
                q.setParameter(n++, this.sessionHelperService.getCurrentUser().getLgUSERID());
            }
            if (StringUtils.isNotEmpty(params.getTypeVenteId())) {
                q.setParameter(n++, params.getTypeVenteId());
            }
            if (StringUtils.isNotEmpty(params.getQuery())) {
                q.setParameter(n, params.getQuery() + "%");
            }

            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return List.of();
        }
    }

    @Override
    public List<rest.service.dto.PreventeProduitDTO> preventesProduits(SalesStatsParams params, boolean parVente) {
        try {
            List<Tuple> ventes = getPreventeTuples(params);
            if (ventes.isEmpty()) {
                return List.of();
            }
            Map<String, Tuple> ventesById = new java.util.LinkedHashMap<>();
            for (Tuple t : ventes) {
                ventesById.put(t.get("id", String.class), t);
            }
            List<rest.service.dto.PreventeProduitDTO> rows = new ArrayList<>();
            TypedQuery<TPreenregistrementDetail> q = this.getEntityManager().createQuery(
                    "SELECT o FROM TPreenregistrementDetail o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID IN :ids",
                    TPreenregistrementDetail.class);
            q.setParameter("ids", ventesById.keySet());
            for (TPreenregistrementDetail detail : q.getResultList()) {
                Tuple vente = ventesById.get(detail.getLgPREENREGISTREMENTID().getLgPREENREGISTREMENTID());
                if (vente == null || detail.getLgFAMILLEID() == null) {
                    continue;
                }
                rest.service.dto.PreventeProduitDTO row = new rest.service.dto.PreventeProduitDTO();
                row.setVenteId(vente.get("id", String.class));
                row.setVenteRef(vente.get("ref", String.class));
                row.setDateVente(vente.get("dateVente", String.class));
                row.setHeure(vente.get("heureVente", String.class));
                row.setVendeur(vente.get("userVendeur", String.class));
                row.setProduitId(detail.getLgFAMILLEID().getLgFAMILLEID());
                row.setProduitCip(detail.getLgFAMILLEID().getIntCIP());
                row.setProduitLibelle(detail.getLgFAMILLEID().getStrNAME());
                row.setQuantite(detail.getIntQUANTITY() == null ? 0 : detail.getIntQUANTITY());
                rows.add(row);
            }
            Comparator<rest.service.dto.PreventeProduitDTO> byProduit = Comparator
                    .comparing(r -> StringUtils.defaultString(r.getProduitLibelle()));
            if (parVente) {
                // Ventes classees par ordre chronologique, produits regroupes par vente
                rows.sort(Comparator
                        .comparing((rest.service.dto.PreventeProduitDTO r) -> StringUtils.defaultString(r.getHeure()))
                        .thenComparing(r -> StringUtils.defaultString(r.getVenteRef())).thenComparing(byProduit));
            } else {
                // Liste complete par ordre alphabetique, numero de vente sur chaque ligne
                rows.sort(byProduit.thenComparing(r -> StringUtils.defaultString(r.getVenteRef())));
            }
            return rows;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "preventesProduits", e);
            return List.of();
        }
    }

    @Override
    public Set<String> preventesProduitIds(SalesStatsParams params) {
        return preventesProduits(params, false).stream().map(rest.service.dto.PreventeProduitDTO::getProduitId)
                .filter(StringUtils::isNotEmpty).collect(Collectors.toCollection(java.util.LinkedHashSet::new));
    }

    private String buildPreVentesQuery(SalesStatsParams params) {

        String query = PREVENTE_SQL.replace("{user_join}", "").replace("{visible}",
                util.vente.JourVente.visibleEnAttenteSql(finGarde()));

        /* parametres numerotes a la suite de ?1 (statuts), sans trou : Hibernate l'exige */
        int n = 2;
        if (!this.sessionHelperService.getData().isShowAllVente()) {
            query = query.concat(" AND p.lg_USER_ID = ?" + n++ + " ");
        }
        if (StringUtils.isNotEmpty(params.getTypeVenteId())) {
            query = query.concat(" AND p.str_TYPE_VENTE = ?" + n++ + " ");
        }
        if (StringUtils.isNotEmpty(params.getQuery())) {
            String r = "?" + n;
            query = query.concat(" AND ((p.lg_PREENREGISTREMENT_ID IN (SELECT d.lg_PREENREGISTREMENT_ID"
                    + " FROM t_preenregistrement_detail d JOIN t_famille f ON d.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                    + " WHERE f.int_CIP LIKE " + r + " OR f.str_NAME LIKE " + r + ")) OR p.str_REF LIKE " + r + ") ");
        }

        return query;
    }

    @Override
    public JSONObject getOpenAvoirsCount(TUser user, boolean showAll, boolean showAllActivities) {
        JSONObject json = new JSONObject();
        try {
            // Memes regles de visibilite que la liste des avoirs ouverts (str_SHOW_VENTE
            // puis P_SHOW_ALL_ACTIVITY) : badge et panneau de la cloche restent coherents.
            String sql = OPEN_AVOIRS_COUNT_SQL;
            boolean filtreUtilisateur = !showAll && user != null;
            boolean filtreEmplacement = showAll && !showAllActivities && user != null;
            if (filtreUtilisateur) {
                sql += " AND p.lg_USER_ID=:connectedUserId";
            }
            if (filtreEmplacement) {
                sql += " AND EXISTS (SELECT 1 FROM t_user uop WHERE uop.lg_USER_ID=p.lg_USER_ID"
                        + " AND uop.lg_EMPLACEMENT_ID=:connectedEmplacementId)";
            }
            Query q = getEntityManager().createNativeQuery(sql);
            q.setParameter("status", Constant.STATUT_IS_CLOSED);
            if (filtreUtilisateur) {
                q.setParameter("connectedUserId", user.getLgUSERID());
            }
            if (filtreEmplacement) {
                q.setParameter("connectedEmplacementId", user.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            }
            int total = ((Number) q.getSingleResult()).intValue();
            json.put("total", total);
            json.put("data", new JSONArray());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            try {
                json.put("total", 0);
                json.put("data", new JSONArray());
            } catch (JSONException ex) {
            }
        }
        return json;
    }

    @Override
    public JSONObject getVenteTerminees(SalesStatsParams params) {
        JSONObject json = new JSONObject();
        try {
            long count = getVenteTermineesCount(params);

            List<VenteDTO> datas = getListTerminees(params);
            json.put("total", count);
            json.put("data", new JSONArray(datas));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("total", 0);
            json.put("data", new JSONArray());
        }
        return json;
    }

    @Override
    public List<VenteDTO> getListTerminees(SalesStatsParams params) {
        boolean canexport = findpermission();
        try {

            return getTransformTuple(fetchTuples(params), canexport, params);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject postesDesVentes() {
        JSONArray data = new JSONArray();
        try {
            @SuppressWarnings("unchecked")
            List<Object> postes = getEntityManager().createNativeQuery("SELECT x.poste FROM ("
                    + " SELECT str_POSTE poste, MAX(dt_UPDATED) d FROM t_preenregistrement"
                    + " WHERE dt_UPDATED >= NOW() - INTERVAL 6 MONTH AND str_POSTE IS NOT NULL GROUP BY str_POSTE"
                    + " UNION ALL SELECT str_POSTE_SAISIE, MAX(dt_UPDATED) FROM t_preenregistrement"
                    + " WHERE dt_UPDATED >= NOW() - INTERVAL 6 MONTH AND str_POSTE_SAISIE IS NOT NULL GROUP BY str_POSTE_SAISIE"
                    + ") x GROUP BY x.poste ORDER BY MAX(x.d) DESC LIMIT 200").getResultList();
            postes.forEach(p -> data.put(new JSONObject().put("poste", String.valueOf(p))));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "postesDesVentes", e);
        }
        return new JSONObject().put("success", true).put("data", data);
    }

    private List<Tuple> fetchTuples(SalesStatsParams params) {
        try {
            String sql = buildSqlQuery(params);
            Query query = getEntityManager().createNativeQuery(sql, Tuple.class);

            buildParameters(query, params);
            if (!params.isAll()) {
                query.setParameter("start", params.getStart());
                query.setParameter("limit", params.getLimit());
            }

            return query.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private int getVenteTermineesCount(SalesStatsParams params) {
        try {
            String sql = buildSqlCountQuery(params);
            Query query = getEntityManager().createNativeQuery(sql);

            buildParameters(query, params);

            return ((Number) query.getSingleResult()).intValue();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    private void buildParameters(Query query, SalesStatsParams params) {

        query.setParameter("dtStart", java.sql.Timestamp
                .valueOf(params.getDtStart().atTime(LocalTime.parse(params.gethStart().toString().concat(":00")))));
        query.setParameter("dtEnd", java.sql.Timestamp
                .valueOf(params.getDtEnd().atTime(LocalTime.parse(params.gethEnd().toString().concat(":59")))));
        query.setParameter("status", params.getStatut());

        if (StringUtils.isNotEmpty(params.getNature())) {
            query.setParameter("natureVente", params.getNature());
        }
        if (StringUtils.isNotEmpty(params.getTypeVenteId())) {
            query.setParameter("typeVente", params.getTypeVenteId());
        }
        if (StringUtils.isNotEmpty(params.getLgTypeVenteId())) {
            query.setParameter("lgTypeVenteId", params.getLgTypeVenteId());
        }
        if (StringUtils.isNotEmpty(params.getModeReglementId())) {
            query.setParameter("modeReglementId", params.getModeReglementId());
        }
        if (StringUtils.isNotEmpty(params.getQuery())) {
            query.setParameter("searchTerm", params.getQuery() + "%");
        }
        String userId = params.getUser();

        if (userId != null) {
            query.setParameter("userId", userId);
        }
        if (!params.isShowAll() && params.getUserId() != null) {
            query.setParameter("connectedUserId", params.getUserId().getLgUSERID());
        }
        if (params.isShowAll() && !params.isShowAllActivities() && params.getUserId() != null) {
            query.setParameter("connectedEmplacementId", params.getUserId().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        }

        if (StringUtils.isNotEmpty(params.getDepotId())) {
            query.setParameter("depotId", params.getDepotId());
        }
        if (StringUtils.isNotEmpty(params.getTypeDepotId())) {
            query.setParameter("typeDepotId", params.getTypeDepotId());
        }
        if (StringUtils.isNotEmpty(params.getCaissierId())) {
            query.setParameter("caissierId", params.getCaissierId());
        }
        if (StringUtils.isNotBlank(params.getPoste())) {
            query.setParameter("poste", params.getPoste().trim());
        }
    }

    private List<VenteDTO> getTransformTuple(List<Tuple> tuples, boolean canexport, SalesStatsParams params) {
        if (CollectionUtils.isEmpty(tuples)) {
            return Collections.emptyList();
        }
        List<VenteDTO> ventes = tuples.stream().map(tuple -> tupleToVenteDTO(tuple, canexport, params))
                .collect(Collectors.toList());
        marquerVentesLiees(ventes);
        if (params.isOnlyAvoir()) {
            // Les produits en avoir sont ramenes pour toute la page en une fois : voir avoirItems.
            Map<String, List<VenteDetailsDTO>> parVente = avoirItems(
                    ventes.stream().map(VenteDTO::getLgPREENREGISTREMENTID).collect(Collectors.toList()));
            ventes.forEach(vente -> vente
                    .setItems(parVente.getOrDefault(vente.getLgPREENREGISTREMENTID(), Collections.emptyList())));
            /* plan du 21/11, point 11 : etat du message d'avoir de chaque vente, pour toute la page en une fois */
            Map<String, AvoirMessage.Etat> messages = AvoirMessage.etats(getEntityManager(),
                    ventes.stream().map(VenteDTO::getLgPREENREGISTREMENTID).collect(Collectors.toList()));
            java.text.SimpleDateFormat jour = new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm");
            ventes.forEach(vente -> {
                AvoirMessage.Etat m = messages.get(vente.getLgPREENREGISTREMENTID());
                if (m != null) {
                    vente.setMessageEtat(m.etat);
                    vente.setMessageCanal(m.canal);
                    vente.setMessageDate(m.date == null ? null : jour.format(m.date));
                    vente.setMessageMotif(m.motif);
                }
            });
        }
        return ventes;
    }

    /**
     * Plan du 08/11, point 4 : vente scindee (assurance + comptant, cas 1 du 03/11). Chaque vente du couple porte
     * l'identifiant et la reference de l'autre (lg_VENTE_LIEE_ID, pose sur les deux ventes) : la liste affiche un
     * repere sur les deux. Une seule requete pour toute la page ; aucune erreur de lecture ne vide la liste.
     */
    void marquerVentesLiees(List<VenteDTO> ventes) {
        List<String> ids = ventes.stream().map(VenteDTO::getLgPREENREGISTREMENTID).filter(Objects::nonNull)
                .collect(Collectors.toList());
        if (ids.isEmpty()) {
            return;
        }
        try {
            StringBuilder marques = new StringBuilder();
            for (int i = 0; i < ids.size(); i++) {
                marques.append(i == 0 ? "?" : ", ?").append(i + 1);
            }
            Query q = getEntityManager().createNativeQuery(
                    "SELECT p.lg_PREENREGISTREMENT_ID AS vente, l.lg_PREENREGISTREMENT_ID AS liee, l.str_REF AS ref_liee"
                            + " FROM t_preenregistrement p JOIN t_preenregistrement l ON l.lg_PREENREGISTREMENT_ID = p.lg_VENTE_LIEE_ID"
                            + " WHERE p.lg_PREENREGISTREMENT_ID IN (" + marques + ")");
            for (int i = 0; i < ids.size(); i++) {
                q.setParameter(i + 1, ids.get(i));
            }
            Map<String, Object[]> liees = new HashMap<>();
            for (Object o : q.getResultList()) {
                Object[] r = (Object[]) o;
                liees.put(String.valueOf(r[0]), r);
            }
            ventes.forEach(v -> {
                Object[] r = liees.get(v.getLgPREENREGISTREMENTID());
                if (r != null) {
                    v.setVenteLiee(String.valueOf(r[1]));
                    v.setVenteLieeRef(r[2] != null ? String.valueOf(r[2]) : null);
                }
            });
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "ventes liees de la liste des ventes terminees", e);
        }
    }

    /**
     * Montant differe d'une vente, tel qu'il revient de la somme SQL.
     *
     * <p>
     * La somme vaut null pour toute vente jamais mise au compte du client - c'est-a-dire la quasi-totalite d'entre
     * elles - et l'ecran attend un nombre, pas un vide. Le type concret varie par ailleurs selon le pilote : la somme
     * d'une colonne entiere revient en BigDecimal sous MySQL, d'ou la lecture en Number.
     */
    static int montantDiffere(Number sommeSql) {
        return sommeSql != null ? sommeSql.intValue() : 0;
    }

    private VenteDTO tupleToVenteDTO(Tuple tuple, boolean canexport, SalesStatsParams params) {
        VenteDTO venteDTO = new VenteDTO();
        venteDTO.setLgPREENREGISTREMENTID(tuple.get("lgPREENREGISTREMENTID", String.class));
        venteDTO.setStrREF(tuple.get("strREF", String.class));
        venteDTO.setStrREFTICKET(tuple.get("strREFTICKET", String.class));
        venteDTO.setIntPRICE(tuple.get("intPRICE", Integer.class));
        venteDTO.setIntCUSTPART(tuple.get("intCUSTPART", Integer.class));
        venteDTO.setIntPRICEREMISE(tuple.get("intPRICEREMISE", Integer.class));
        venteDTO.setStrSTATUT(tuple.get("strSTATUT", String.class));
        venteDTO.setUserVendeurName(tuple.get("userVendeurName", String.class));
        venteDTO.setCanexport(canexport);
        venteDTO.setBeCancel(params.isCanCancel());

        venteDTO.setModificationVenteDate(params.isModificationVenteDate());
        Date dtUpdated = tuple.get("dtUPDATED", Date.class);
        if (dtUpdated != null) {
            venteDTO.setDtUPDATED(dateFormat.format(dtUpdated));
            venteDTO.setHeure(heureFormat.format(dtUpdated));
        }

        Date dtCreated = tuple.get("dtCREATED", Date.class);
        if (dtCreated != null) {
            venteDTO.setDtCREATED(dateFormat.format(dtCreated));
        }

        venteDTO.setStrTYPEVENTE(tuple.get("strTYPEVENTE", String.class));
        Boolean avoir = tuple.get("avoir", Boolean.class);
        if (avoir != null) {
            venteDTO.setAvoir(avoir);
        }
        Boolean cancel = tuple.get("cancel", Boolean.class);
        if (cancel != null) {
            venteDTO.setCancel(cancel);
        }
        Boolean sansbon = tuple.get("sansbon", Boolean.class);
        if (sansbon != null) {
            venteDTO.setSansbon(sansbon);
        }

        venteDTO.setLgTYPEVENTEID(tuple.get("lgTYPEVENTEID", String.class));
        venteDTO.setPosteSaisie(tuple.get("posteSaisie", String.class));
        venteDTO.setPosteEncaissement(tuple.get("posteEncaissement", String.class));
        Boolean copy = tuple.get("copy", Boolean.class);
        if (copy != null) {
            venteDTO.setCopy(copy);
        }

        Date dtAnnuler = tuple.get("dtANNULER", Date.class);
        if (dtAnnuler != null) {
            venteDTO.setDateAnnulation(dateFormat.format(dtAnnuler));
            venteDTO.setHeureAnnulation(heureFormat.format(dtAnnuler));
        }

        venteDTO.setIntPRICERESTE(montantDiffere(tuple.get("intPRICERESTE", Number.class)));
        venteDTO.setLgUSERCAISSIERID(tuple.get("lgUSERCAISSIERID", String.class));
        venteDTO.setUserCaissierName(tuple.get("userCaissierName", String.class));
        venteDTO.setClientFullName(tuple.get("clientFullName", String.class));

        // Utilisateur ayant valide (cloture) l'avoir : porte par lg_USER_ID
        venteDTO.setUserValidateur(tuple.get("userValidateur", String.class));
        Date dtClotureAvoir = tuple.get("dtClotureAvoir", Date.class);
        if (dtClotureAvoir != null) {
            venteDTO.setDtCLOTUREAVOIR(dateFormat.format(dtClotureAvoir) + " " + heureFormat.format(dtClotureAvoir));
        }
        String pkBrand = tuple.get("pkBrand", String.class);
        if (StringUtils.isNotEmpty(pkBrand)) {
            MagasinDTO magasin = new MagasinDTO(findEmplacementById(pkBrand));
            venteDTO.setMagasin(magasin);
        }
        venteDTO.setModification(params.isModification());
        venteDTO.setModificationClientTp(params.isModificationClientTp());
        return venteDTO;
    }

    /**
     * Lignes effectivement en avoir (quantite courante ou historisee > 0) des ventes d'une page, groupees par vente.
     *
     * <p>
     * Ces produits alimentent la cloche des avoirs, que chaque poste rafraichit toutes les 60 secondes. Ils etaient
     * cherches vente par vente, et le detail de chaque ligne allait ensuite chercher sa vente puis son article : pour
     * cinquante avoirs affiches, plus de cent soixante-dix allers-retours a la base, quatre fois par heure et par
     * poste. Une seule requete les ramene maintenant tous, avec la vente et l'article dont le detail a besoin.
     * </p>
     */
    private Map<String, List<VenteDetailsDTO>> avoirItems(List<String> venteIds) {
        if (CollectionUtils.isEmpty(venteIds)) {
            return Collections.emptyMap();
        }
        try {
            List<TPreenregistrementDetail> lines = getEntityManager()
                    .createQuery("SELECT d FROM TPreenregistrementDetail d"
                            + " JOIN FETCH d.lgPREENREGISTREMENTID v JOIN FETCH d.lgFAMILLEID"
                            + " WHERE v.lgPREENREGISTREMENTID IN :ids"
                            + " AND (d.intAVOIR > 0 OR d.intAVOIRINITIAL > 0)", TPreenregistrementDetail.class)
                    .setParameter("ids", venteIds).getResultList();
            Map<String, List<VenteDetailsDTO>> parVente = new HashMap<>();
            for (TPreenregistrementDetail ligne : lines) {
                parVente.computeIfAbsent(ligne.getLgPREENREGISTREMENTID().getLgPREENREGISTREMENTID(),
                        cle -> new ArrayList<>()).add(new VenteDetailsDTO(ligne));
            }
            return parVente;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyMap();
        }
    }

    private String buildSqlCountQuery(SalesStatsParams params) {
        return buildWhereClose(params, VENTE_SQL_COUNT).toString();
    }

    private String buildSqlQuery(SalesStatsParams params) {
        StringBuilder finalSql = buildWhereClose(params, VENTE_SQL).append(ORDER_BY);

        finalSql.append(LIMIT);

        return finalSql.toString();
    }

    private StringBuilder buildWhereClose(SalesStatsParams params, String sqlQ) {
        String produitJoin = "";
        String selectPlaceholder;
        /* jointure aux lignes de vente seulement quand un produit precis est demande avec la recherche */
        boolean rechercheVente = StringUtils.isNotEmpty(params.getQuery())
                && StringUtils.isEmpty(params.getProduitId());
        boolean hasProductCriteria = StringUtils.isNotEmpty(params.getQuery()) && !rechercheVente;

        if (hasProductCriteria) {
            selectPlaceholder = SELECT_DETAIL;
            produitJoin = PRODUIT_JOIN;
        } else {
            selectPlaceholder = SELECT_P;
        }
        String sql = sqlQ.replace("{select_placeholder}", selectPlaceholder);
        if (hasProductCriteria) {
            sql = sql.replace("{produit_join}", produitJoin);
            sql = sql.replace("{distinct}", "distinct");
        } else {
            sql = sql.replace("{produit_join}", "");
            sql = sql.replace("{distinct}", "");
            /*
             * Retours du 22/11 (lot 10, liste des avoirs en cours : 1,39 s pour 9 ventes) : MariaDB partait des
             * caissiers et relisait les ventes de chacun par l'index du caissier (1,4 s pour le comptage des avoirs,
             * 3,5 s pour une page de trois mois de ventes, copie appaul). Les ventes d'abord, par leur index de date ou
             * d'avoir, puis le caissier par sa cle : moins d'une milliseconde, memes ventes (jointure interne).
             */
            sql = sql.replace("INNER JOIN t_user caissier", "STRAIGHT_JOIN t_user caissier");
        }

        // Onglet "Avoir cloture" : on filtre la periode sur la date de cloture
        // de l'avoir (et non sur la date de mise a jour de la vente).
        if (params.isOnlyAvoir() && params.isAvoirCloture()) {
            sql = sql.replace("p.dt_UPDATED >=:dtStart and p.dt_UPDATED <=:dtEnd",
                    "p.dt_CLOTURE_AVOIR >=:dtStart and p.dt_CLOTURE_AVOIR <=:dtEnd");
        }

        StringBuilder finalSql = new StringBuilder(sql);

        if (StringUtils.isNotEmpty(params.getNature())) {
            finalSql.append(NATURE_CLOSE2);
        }
        if (StringUtils.isNotEmpty(params.getTypeVenteId())) {
            finalSql.append(TYPE_CLOSE);
        }
        if (StringUtils.isNotEmpty(params.getLgTypeVenteId())) {
            finalSql.append(TYPE_VENTE_CLOSE);
        }
        if (StringUtils.isNotEmpty(params.getModeReglementId())) {
            finalSql.append(MODE_REGLEMENT_CLOSE);
        }
        if (rechercheVente) {
            finalSql.append(SEARCH_CLOSE_VENTE);
        } else if (StringUtils.isNotEmpty(params.getQuery())) {
            finalSql.append(SEARCH_CLOSE2);
        }

        if (StringUtils.isNotEmpty(params.getUser())) {
            finalSql.append(" AND p.lg_USER_ID=:userId ");
        }
        // Regles de visibilite historiques de l'ecran (perdues lors de l'optimisation de la
        // requete des ventes terminees), memes flags que l'ancien chemin JPA du service :
        // - privilege str_SHOW_VENTE ('Afficher les ventes de tous les utilisateurs') absent
        // -> l'utilisateur connecte ne voit que SES ventes ;
        // - privilege P_SHOW_ALL_ACTIVITY absent -> uniquement les ventes de son emplacement.
        if (!params.isShowAll() && params.getUserId() != null) {
            finalSql.append(" AND p.lg_USER_ID=:connectedUserId ");
        }
        if (params.isShowAll() && !params.isShowAllActivities() && params.getUserId() != null) {
            finalSql.append(" AND EXISTS (SELECT 1 FROM t_user uop WHERE uop.lg_USER_ID=p.lg_USER_ID"
                    + " AND uop.lg_EMPLACEMENT_ID=:connectedEmplacementId) ");
        }
        if (params.isDepotOnly()) {
            finalSql.append(" AND p.lg_NATURE_VENTE_ID = '3' ");
        }
        if (params.isSansBon()) {
            finalSql.append(" AND p.b_WITHOUT_BON=TRUE ");
        }
        if (params.isOnlyAvoir()) {
            if (params.isAvoirCloture()) {
                // Avoirs historises et desormais fermes
                finalSql.append(" AND p.b_HAS_AVOIR=TRUE AND p.b_IS_AVOIR=FALSE ");
            } else {
                /*
                 * Avoirs encore ouverts. Retours du 22/11 (lot 10) : sans les ventes annulees, comme l'alerte du
                 * tableau de bord et l'analyse des avoirs (une vente annulee n'a plus de produit du au client).
                 */
                finalSql.append(" AND p.b_IS_AVOIR=TRUE AND p.b_IS_CANCEL=FALSE ");
            }
        }
        if (StringUtils.isNotEmpty(params.getCaissierId())) {
            finalSql.append(" AND p.lg_USER_CAISSIER_ID=:caissierId ");
        }
        if (StringUtils.isNotBlank(params.getPoste())) {
            finalSql.append(" AND (p.str_POSTE=:poste OR p.str_POSTE_SAISIE=:poste OR p.str_IP=:poste) ");
        }
        if (StringUtils.isNotEmpty(params.getProduitId())) {
            finalSql.append(" AND tpreenregi0_.lg_FAMILLE_ID=:produitId ");
        }

        if (StringUtils.isNotEmpty(params.getDepotId())) {
            finalSql.append(" AND p.pk_BRAND=:depotId ");
        }
        /* type de depot des ventes aux depots (audit du 24/12) : porte par le type de vente */
        if (StringUtils.isNotEmpty(params.getTypeDepotId())) {
            finalSql.append(" AND p.lg_TYPE_VENTE_ID=:typeDepotId ");
        }
        return finalSql;

    }

    @Override
    public byte[] exportArticlesVendusRecapCsv(SalesStatsParams params) throws IOException {
        params.setUserId(this.sessionHelperService.getCurrentUser());
        params.setAll(true);
        List<VenteDetailsDTO> data = getArticlesVendusRecap(params);

        String title = "Recapitulatif articles vendus du  - "
                + params.getDtStart().format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + " au "
                + params.getDtEnd().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        String[] headers = { "Id", "Code CIP", "Libellé", "Qté Vendue", "Montant", "Stock", "Avoir", "Emplacement" };

        byte[] csvData = csvExportService.createCsvReport(title, headers, data,
                dto -> new String[] { dto.getLgFAMILLEID(), dto.getIntCIP(), dto.getStrNAME(),
                        String.valueOf(dto.getIntQUANTITY()), String.valueOf(dto.getIntPRICE()),
                        String.valueOf(dto.getCurrentStock()), String.valueOf(dto.getIntAVOIR()), dto.getLibelleRayon()

                });

        return csvExportService.addUtf8Bom(csvData);

    }

    @Override
    public byte[] exportArticlesVendusRecapExcel(SalesStatsParams params) throws IOException {
        params.setAll(true);
        params.setUserId(this.sessionHelperService.getCurrentUser());
        List<VenteDetailsDTO> data = getArticlesVendusRecap(params);
        String title = "Recapitulatif articles vendus du  - "
                + params.getDtStart().format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + " au "
                + params.getDtEnd().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        String[] headers = { "Id", "Code CIP", "Libellé", "Qté Vendue", "Montant", "Stock", "Avoir", "Emplacement" };
        return reportExcelExportService.createExcelReport(title, headers, data, (row, dto) -> {
            row.createCell(0).setCellValue(dto.getLgFAMILLEID());
            row.createCell(1).setCellValue(dto.getIntCIP());
            row.createCell(2).setCellValue(dto.getStrNAME());
            row.createCell(3).setCellValue(dto.getIntQUANTITY());
            row.createCell(4).setCellValue(dto.getIntPRICE());
            row.createCell(5).setCellValue(dto.getCurrentStock());
            row.createCell(6).setCellValue(dto.getIntAVOIR());
            row.createCell(7).setCellValue(dto.getLibelleRayon());
        });
    }

    /**
     * Plan du 03/12, point 18 : le fichier de l'export d'une suggestion (CIP;QTE), avec la quantite vendue de chaque
     * produit de la liste (memes filtres, meme ordre). Code : EAN 13, sinon code chez le grossiste (celui du filtre,
     * sinon le grossiste principal du produit), sinon CIP.
     */
    @Override
    public byte[] exportArticlesVendusRecapFormatCommande(SalesStatsParams params) throws IOException {
        params.setUserId(this.sessionHelperService.getCurrentUser());
        params.setAll(true);
        List<VenteDetailsDTO> data = getArticlesVendusRecap(params);
        List<FormatCommande.Vendu> vendus = new ArrayList<>();
        List<String> ids = new ArrayList<>();
        for (VenteDetailsDTO d : data) {
            vendus.add(new FormatCommande.Vendu(d.getLgFAMILLEID(), d.getIntCIP(), d.getIntQUANTITY()));
            if (d.getIntQUANTITY() > 0 && d.getLgFAMILLEID() != null) {
                ids.add(d.getLgFAMILLEID());
            }
        }
        String grossiste = FormatCommande.grossisteDuFiltre(params.getGrossisteId());
        Map<String, String[]> codes = new HashMap<>();
        for (int i = 0; i < ids.size(); i += 1000) {
            List<String> paquet = ids.subList(i, Math.min(ids.size(), i + 1000));
            @SuppressWarnings("unchecked")
            List<Object[]> rs = getEntityManager().createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_EAN13,"
                    + " (SELECT fg.str_CODE_ARTICLE FROM t_famille_grossiste fg WHERE fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                    + " AND fg.lg_GROSSISTE_ID = COALESCE(?1, f.lg_GROSSISTE_ID)"
                    + " ORDER BY (fg.str_STATUT = 'enable') DESC, fg.dt_CREATED LIMIT 1)"
                    + " FROM t_famille f WHERE f.lg_FAMILLE_ID IN ?2").setParameter(1, grossiste)
                    .setParameter(2, paquet).getResultList();
            for (Object[] r : rs) {
                codes.put(String.valueOf(r[0]), new String[] { r[1] == null ? null : String.valueOf(r[1]),
                        r[2] == null ? null : String.valueOf(r[2]) });
            }
        }
        return FormatCommande.csv(FormatCommande.lignes(vendus, codes));
    }

    public List<String> getArticlesVendusIds(SalesStatsParams params) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<String> cq = cb.createQuery(String.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> jp = root.join("lgPREENREGISTREMENTID", JoinType.INNER);
            Join<TPreenregistrementDetail, TFamille> jf = root.join("lgFAMILLEID", JoinType.INNER);
            Join<TFamille, TFamilleStock> st = jf.joinCollection("tFamilleStockCollection", JoinType.INNER);
            cq.select(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEID))
                    .groupBy(root.get(TPreenregistrementDetail_.lgFAMILLEID));
            List<Predicate> predicates = articlesVendusSpecialisation(cb, root, jp, jf, st, params);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            javax.persistence.criteria.Predicate totalVendu = filtresSurTotaux(cb, root, jf, params);
            if (totalVendu != null) {
                cq.having(totalVendu);
            }
            TypedQuery<String> q = getEntityManager().createQuery(cq);

            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject createInventaire(SalesStatsParams params) {
        params.setAll(true);
        params.setUserId(this.sessionHelperService.getCurrentUser());
        List<String> data = getArticlesVendusIds(params);
        if (CollectionUtils.isEmpty(data)) {
            return new JSONObject().put("count", 0);
        }
        String title = "INVENTAIRE ARTICLES VENDUS DU "
                + params.getDtStart().format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + " au "
                + params.getDtEnd().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        int count = inventaireService.create(Set.copyOf(data), title);
        return new JSONObject().put("count", count);

    }

    private List<TPreenregistrementDetail> findDetailsByDevisId(String devisId) {
        // on réutilise la requête déjà existante
        return venteDetailByVenteId(devisId);
    }

    private JSONObject createInventaireFromFamilles(TUser u, String libelle, List<String> famillesIds) {
        try {
            if (CollectionUtils.isEmpty(famillesIds)) {
                return new JSONObject().put("count", 0);
            }
            // on enlève les doublons au cas où
            int count = inventaireService.create(Set.copyOf(famillesIds), libelle);
            return new JSONObject().put("count", count);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("count", 0);
        }
    }

    @Override
    public JSONObject createInventaireFromOneDevis(TUser u, String devisId) throws JSONException {

        TPreenregistrement devis = em.find(TPreenregistrement.class, devisId);
        if (devis == null) {
            // gérer le cas où l'id est invalide
            return new JSONObject().put("count", 0);
        }
        // 1. Récupérer les lignes du devis
        List<TPreenregistrementDetail> details = findDetailsByDevisId(devisId);

        // 2. Extraire la liste des IDs de familles (distinct)
        List<String> famillesIds = details.stream().map(d -> d.getLgFAMILLEID().getLgFAMILLEID()).distinct()
                .collect(Collectors.toList());

        // 3. Libellé d’inventaire
        // String libelle = "INVENTAIRE PROFORMA " + devisId;
        String libelle = "INVENTAIRE PROFORMA " + devis.getStrREF();

        // 4. Créer l’inventaire à partir des familles
        return createInventaireFromFamilles(u, libelle, famillesIds);
    }

}
