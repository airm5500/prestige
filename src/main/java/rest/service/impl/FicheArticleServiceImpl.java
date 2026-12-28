/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.AddLot;
import commonTasks.dto.ArticleDTO;
import commonTasks.dto.FamilleDTO;
import commonTasks.dto.VenteDetailsDTO;
import dal.TBonLivraisonDetail;
import dal.TEmplacement;
import dal.TEmplacement_;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TFamilleStock_;
import dal.TFamille_;
import dal.TFamillearticle;
import dal.TFamillearticle_;
import dal.TGrossiste;
import dal.TGrossiste_;
import dal.TInventaire;
import dal.TInventaireFamille;
import dal.TInventaire_;
import dal.TLot;
import dal.TLot_;
import dal.TPreenregistrementDetail;
import dal.TPreenregistrementDetail_;
import dal.TPreenregistrement_;
import dal.TUser;
import dal.TUser_;
import dal.TWarehouse;
import dal.TWarehouse_;
import dal.TZoneGeographique;
import dal.TZoneGeographique_;
import enumeration.MargeEnum;
import static enumeration.MargeEnum.EQUAL;
import static enumeration.MargeEnum.GREATER;
import static enumeration.MargeEnum.GREATER_EQUAL;
import static enumeration.MargeEnum.LESS;
import static enumeration.MargeEnum.LESS_EQUAL;
import static enumeration.MargeEnum.NOT;
import static enumeration.MargeEnum.STOCK_LESS_THAN_SEUIL;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CollectionJoin;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Expression;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import dal.enumeration.TypeLog;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.FicheArticleService;
import rest.service.SessionHelperService;
import rest.service.dto.UpdateProduit;
import util.Constant;
import util.DateCommonUtils;
import util.DateConverter;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import rest.service.InventaireService;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Objects;
import java.util.Set;
import org.json.JSONException;
import rest.service.utils.CsvExportService;
import rest.service.utils.ReportExcelExportService;
import rest.service.InventaireService;
import rest.service.utils.CsvExportService;
import rest.service.utils.ReportExcelExportService;
import java.io.IOException;
import rest.service.LotService;

/**
 *
 * @author DICI
 */
@Stateless
public class FicheArticleServiceImpl implements FicheArticleService {

    private static final Logger LOG = Logger.getLogger(FicheArticleServiceImpl.class.getName());
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private SessionHelperService sessionHelperService;

    public EntityManager getEntityManager() {
        return em;
    }

    @EJB
    private CsvExportService csvExportService;

    @EJB
    private rest.service.impl.grossiste.MiseAJourGrossisteService miseAJourGrossiste;

    @EJB
    private ReportExcelExportService reportExcelExportService;

    @EJB
    private InventaireService inventaireService;
    @EJB
    private rest.service.LogService logService;
    @EJB
    private LotService lotService;

    @Override
    public JSONObject produitPerimes(String query, int nbreMois, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste, int start, int limit) throws JSONException {
        /*
         * Plan du 21/11, point 17 : nombre et totaux lus en une seule passe (ils etaient lus par deux requetes), puis
         * la page, seulement s'il y a des lots. Memes conditions, memes valeurs.
         */
        TEmplacement emp = sessionHelperService.getCurrentUser().getLgEMPLACEMENTID();
        long total = 0;
        commonTasks.dto.LotDTO totaux = null;
        try {
            Object[] agregats = agregatsPerimes(query, nbreMois, dtStart, dtEnd, emp, codeFamile, codeRayon,
                    codeGrossiste);
            total = agregats[0] == null ? 0L : ((Number) agregats[0]).longValue();
            totaux = new commonTasks.dto.LotDTO(entierLong(agregats[1]), entierLong(agregats[2]),
                    entierLong(agregats[3]));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "produitPerimes", e);
        }
        List<commonTasks.dto.LotDTO> data = Collections.emptyList();
        if (total > 0) {
            try {
                data = listePerimes(query, nbreMois, dtStart, dtEnd, emp, codeFamile, codeRayon, codeGrossiste, start,
                        limit, false);
            } catch (Exception e) {
                LOG.log(Level.SEVERE, "produitPerimes", e);
            }
        }
        commonTasks.dto.LotDTO metaData = data.isEmpty() || totaux == null ? new commonTasks.dto.LotDTO() : totaux;
        return new JSONObject().put("total", total).put("data", new JSONArray(data)).put("metaData",
                new JSONObject(metaData));
    }

    private static Long entierLong(Object valeur) {
        return valeur == null ? null : ((Number) valeur).longValue();
    }

    /**
     * Nombre de lots perimes et totaux (stock, valeur d'achat, valeur de vente) en une seule lecture : le compte, puis
     * les trois sommes de l'ancienne requete des totaux.
     */
    private Object[] agregatsPerimes(String query, int nbreMois, String dtStart, String dtEnd, TEmplacement emp,
            String codeFamille, String codeRayon, String codeGrossiste) {
        CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
        CriteriaQuery<Object[]> cq = cb.createQuery(Object[].class);
        Root<TLot> root = cq.from(TLot.class);
        Join<TLot, TFamille> joinLot = root.join(TLot_.lgFAMILLEID);
        Join<TFamille, TFamilleStock> fa = joinLot.join(TFamille_.tFamilleStockCollection);
        Join<TFamille, TFamillearticle> joinFa = joinLot.join(TFamille_.lgFAMILLEARTICLEID,
                javax.persistence.criteria.JoinType.LEFT);
        Join<TFamille, TGrossiste> joinFaG = joinLot.join(TFamille_.lgGROSSISTEID,
                javax.persistence.criteria.JoinType.LEFT);
        Join<TFamille, TZoneGeographique> joinFaz = joinLot.join(TFamille_.lgZONEGEOID,
                javax.persistence.criteria.JoinType.LEFT);
        List<Predicate> predicates = perimePredicat(cb, root, fa, joinLot, joinFa, joinFaG, joinFaz, query, nbreMois,
                dtStart, dtEnd, codeFamille, codeRayon, codeGrossiste, emp);
        cq.multiselect(cb.count(root), cb.sum(root.get(TLot_.currentStock)),
                cb.sum(cb.prod(root.get(TLot_.currentStock), joinLot.get(TFamille_.intPAF))),
                cb.sum(cb.prod(root.get(TLot_.currentStock), joinLot.get(TFamille_.intPRICE))));
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        OrdreLectureVentes.activerLots();
        try {
            return getEntityManager().createQuery(cq).getSingleResult();
        } finally {
            OrdreLectureVentes.desactiverLots();
        }
    }

    @Override
    public Pair<commonTasks.dto.LotDTO, List<commonTasks.dto.LotDTO>> produitPerimes(String query, int nbreMois,
            String dtStart, String dtEnd, String codeFamille, String codeRayon, String codeGrossiste, int start,
            int limit, boolean all) {
        try {
            TEmplacement emp = sessionHelperService.getCurrentUser().getLgEMPLACEMENTID();
            List<commonTasks.dto.LotDTO> l = listePerimes(query, nbreMois, dtStart, dtEnd, emp, codeFamille, codeRayon,
                    codeGrossiste, start, limit, all);
            if (l.isEmpty()) {
                return Pair.of(new commonTasks.dto.LotDTO(), Collections.emptyList());
            }
            Object[] agregats = agregatsPerimes(query, nbreMois, dtStart, dtEnd, emp, codeFamille, codeRayon,
                    codeGrossiste);
            return Pair.of(new commonTasks.dto.LotDTO(entierLong(agregats[1]), entierLong(agregats[2]),
                    entierLong(agregats[3])), l);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "produitPerimes", e);
            return Pair.of(new commonTasks.dto.LotDTO(), Collections.emptyList());
        }
    }

    /** Lots perimes, tries par rayon puis par date de peremption ; une page, ou tous (all). */
    private List<commonTasks.dto.LotDTO> listePerimes(String query, int nbreMois, String dtStart, String dtEnd,
            TEmplacement emp, String codeFamille, String codeRayon, String codeGrossiste, int start, int limit,
            boolean all) {
        CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
        CriteriaQuery<commonTasks.dto.LotDTO> cq = cb.createQuery(commonTasks.dto.LotDTO.class);
        Root<TLot> root = cq.from(TLot.class);
        Join<TLot, TFamille> joinLot = root.join(TLot_.lgFAMILLEID);
        Join<TFamille, TFamilleStock> fa = joinLot.join(TFamille_.tFamilleStockCollection);
        Join<TFamille, TFamillearticle> joinFa = joinLot.join(TFamille_.lgFAMILLEARTICLEID,
                javax.persistence.criteria.JoinType.LEFT);
        Join<TFamille, TGrossiste> joinFaG = joinLot.join(TFamille_.lgGROSSISTEID,
                javax.persistence.criteria.JoinType.LEFT);
        Join<TFamille, TZoneGeographique> joinFaz = joinLot.join(TFamille_.lgZONEGEOID,
                javax.persistence.criteria.JoinType.LEFT);

        List<Predicate> predicates = perimePredicat(cb, root, fa, joinLot, joinFa, joinFaG, joinFaz, query, nbreMois,
                dtStart, dtEnd, codeFamille, codeRayon, codeGrossiste, emp);
        cq.select(cb.construct(commonTasks.dto.LotDTO.class, root.get(TLot_.lgLOTID), joinLot.get(TFamille_.intCIP),
                // plan du 21/11, point 17 : produit sans famille, rayon ou grossiste, liste quand meme
                cb.coalesce(joinFa.get(TFamillearticle_.strLIBELLE), "(sans famille)"),
                cb.coalesce(joinFaz.get(TZoneGeographique_.strLIBELLEE), "(sans rayon)"),
                joinLot.get(TFamille_.strNAME), root.get(TLot_.intNUMLOT), root.get(TLot_.dtPEREMPTION),
                cb.coalesce(joinFaG.get(TGrossiste_.strLIBELLE), "(sans grossiste)"), root.get(TLot_.intNUMBER),
                cb.prod(root.get(TLot_.intNUMBER), joinLot.get(TFamille_.intPAF)),
                cb.prod(root.get(TLot_.intNUMBER), joinLot.get(TFamille_.intPRICE)), root.get(TLot_.currentStock)))

                .orderBy(cb.asc(joinFaz.get(TZoneGeographique_.strLIBELLEE)), cb.asc(root.get(TLot_.dtPEREMPTION)));

        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        Query q = getEntityManager().createQuery(cq);
        if (!all) {
            q.setFirstResult(start);
            q.setMaxResults(limit);
        }
        OrdreLectureVentes.activerLots();
        try {
            return q.getResultList();
        } finally {
            OrdreLectureVentes.desactiverLots();
        }
    }

    /* ---- Visualisation des perimes (peremptionquery) : exports + inventaire ---- */

    private String perimesTitre(int nbreMois, String dtStart, String dtEnd) {
        StringBuilder titre = new StringBuilder("Peremptions proches");
        if (nbreMois > 0) {
            titre.append(" (").append(nbreMois).append(" mois)");
        } else if (!StringUtils.isEmpty(dtStart) && !StringUtils.isEmpty(dtEnd)) {
            titre.append(" du ").append(dtStart).append(" au ").append(dtEnd);
        }
        return titre.toString();
    }

    /* demande du 28/10 (point 6) : quantite saisie a l'entree du lot, puis stock restant du lot */
    private static final String[] PERIMES_HEADERS = { "Numéro lot", "Code CIP", "Libellé", "Famille", "Emplacement",
            "Grossiste", "Quantité saisie", "Quantité restante", "Valeur achat", "Valeur vente", "Date péremption",
            "Statut" };

    private String nvl(String value) {
        return value == null ? "" : value;
    }

    @Override
    public byte[] exportPerimesCsv(String query, int nbreMois, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste) throws java.io.IOException {
        List<commonTasks.dto.LotDTO> data = produitPerimes(query, nbreMois, dtStart, dtEnd, codeFamile, codeRayon,
                codeGrossiste, 0, 0, true).getRight();
        byte[] csvData = csvExportService.createCsvReport(perimesTitre(nbreMois, dtStart, dtEnd), PERIMES_HEADERS, data,
                dto -> new String[] { nvl(dto.getNumLot()), nvl(dto.getCodeCip()), nvl(dto.getLibelle()),
                        nvl(dto.getLibelleFamille()), nvl(dto.getLibelleRayon()), nvl(dto.getLibelleGrossiste()),
                        String.valueOf(dto.getQuantiteLot() == null ? 0 : dto.getQuantiteLot()),
                        String.valueOf(dto.getQuantiteRestante() == null ? 0 : dto.getQuantiteRestante()),
                        String.valueOf(dto.getValeurAchat() == null ? 0 : dto.getValeurAchat()),
                        String.valueOf(dto.getValeurVente() == null ? 0 : dto.getValeurVente()),
                        nvl(dto.getDatePerement()), nvl(dto.getStatut()) });
        return csvExportService.addUtf8Bom(csvData);
    }

    @Override
    public byte[] exportPerimesExcel(String query, int nbreMois, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste) throws java.io.IOException {
        List<commonTasks.dto.LotDTO> data = produitPerimes(query, nbreMois, dtStart, dtEnd, codeFamile, codeRayon,
                codeGrossiste, 0, 0, true).getRight();
        return reportExcelExportService.createExcelReport(perimesTitre(nbreMois, dtStart, dtEnd), PERIMES_HEADERS, data,
                (row, dto) -> {
                    int col = 0;
                    row.createCell(col++).setCellValue(nvl(dto.getNumLot()));
                    row.createCell(col++).setCellValue(nvl(dto.getCodeCip()));
                    row.createCell(col++).setCellValue(nvl(dto.getLibelle()));
                    row.createCell(col++).setCellValue(nvl(dto.getLibelleFamille()));
                    row.createCell(col++).setCellValue(nvl(dto.getLibelleRayon()));
                    row.createCell(col++).setCellValue(nvl(dto.getLibelleGrossiste()));
                    row.createCell(col++).setCellValue(dto.getQuantiteLot() == null ? 0 : dto.getQuantiteLot());
                    row.createCell(col++)
                            .setCellValue(dto.getQuantiteRestante() == null ? 0 : dto.getQuantiteRestante());
                    row.createCell(col++).setCellValue(dto.getValeurAchat() == null ? 0 : dto.getValeurAchat());
                    row.createCell(col++).setCellValue(dto.getValeurVente() == null ? 0 : dto.getValeurVente());
                    row.createCell(col++).setCellValue(nvl(dto.getDatePerement()));
                    row.createCell(col++).setCellValue(nvl(dto.getStatut()));
                });
    }

    @Override
    public java.util.Set<String> perimesProduitIds(String query, int nbreMois, String dtStart, String dtEnd,
            String codeFamile, String codeRayon, String codeGrossiste) {
        try {
            TEmplacement emp = sessionHelperService.getCurrentUser().getLgEMPLACEMENTID();
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<String> cq = cb.createQuery(String.class);
            Root<TLot> root = cq.from(TLot.class);
            Join<TLot, TFamille> joinLot = root.join(TLot_.lgFAMILLEID);
            Join<TFamille, TFamilleStock> fa = joinLot.join(TFamille_.tFamilleStockCollection);
            Join<TFamille, TFamillearticle> joinFa = joinLot.join(TFamille_.lgFAMILLEARTICLEID,
                    javax.persistence.criteria.JoinType.LEFT);
            Join<TFamille, TGrossiste> joinFaG = joinLot.join(TFamille_.lgGROSSISTEID,
                    javax.persistence.criteria.JoinType.LEFT);
            Join<TFamille, TZoneGeographique> joinFaz = joinLot.join(TFamille_.lgZONEGEOID,
                    javax.persistence.criteria.JoinType.LEFT);
            List<Predicate> predicates = perimePredicat(cb, root, fa, joinLot, joinFa, joinFaG, joinFaz, query,
                    nbreMois, dtStart, dtEnd, codeFamile, codeRayon, codeGrossiste, emp);
            cq.select(joinLot.get(TFamille_.lgFAMILLEID)).distinct(true)
                    .where(cb.and(predicates.toArray(Predicate[]::new)));
            OrdreLectureVentes.activerLots();
            try {
                return new java.util.LinkedHashSet<>(getEntityManager().createQuery(cq).getResultList());
            } finally {
                OrdreLectureVentes.desactiverLots();
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "perimesProduitIds", e);
            return java.util.Collections.emptySet();
        }
    }

    @Override
    public JSONObject createInventairePerimes(String query, int nbreMois, String dtStart, String dtEnd,
            String codeFamile, String codeRayon, String codeGrossiste) throws JSONException {
        java.util.Set<String> ids = perimesProduitIds(query, nbreMois, dtStart, dtEnd, codeFamile, codeRayon,
                codeGrossiste);
        if (ids.isEmpty()) {
            return new JSONObject().put("success", false).put("count", 0).put("message",
                    "Aucun produit perime avec ces criteres");
        }
        String name = "INVENTAIRE PEREMPTIONS PROCHES "
                + java.time.LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
        int count = inventaireService.create(ids, name, name);
        return new JSONObject().put("success", true).put("count", count).put("name", name);
    }

    private List<Predicate> perimePredicat(CriteriaBuilder cb, Root<TLot> root, Join<TFamille, TFamilleStock> fa,
            Join<TLot, TFamille> joinLot, Join<TFamille, TFamillearticle> joinFa, Join<TFamille, TGrossiste> joinFaG,
            Join<TFamille, TZoneGeographique> joinFaz, String query, int nbreMois, String dtStart, String dtEnd,
            String codeFamille, String codeRayon, String codeGrossiste, TEmplacement emp) {
        LocalDate today = LocalDate.now();
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.isNotNull(root.get(TLot_.dtPEREMPTION)));
        predicates.add(cb.isNotNull(root.get(TLot_.intNUMLOT)));
        // predicates.add(cb.greaterThan(cb.diff(root.get(TLot_.intNUMBER), root.get(TLot_.intQTYVENDUE)), 0));
        predicates.add(cb.greaterThan(root.get(TLot_.currentStock), 0));
        predicates.add(cb.equal(joinLot.get(TFamille_.strSTATUT), Constant.STATUT_ENABLE));
        predicates.add(cb.greaterThan(fa.get(TFamilleStock_.intNUMBERAVAILABLE), 0));
        predicates.add(cb.equal(fa.get(TFamilleStock_.strSTATUT), Constant.STATUT_ENABLE));
        predicates.add(cb.equal(fa.get(TFamilleStock_.lgEMPLACEMENTID).get(TEmplacement_.lgEMPLACEMENTID),
                emp.getLgEMPLACEMENTID()));
        if (!StringUtils.isEmpty(query)) {
            query = query + "%";
            predicates.add(cb.or(cb.like(joinLot.get(TFamille_.intCIP), query),
                    cb.like(joinLot.get(TFamille_.strNAME), query)));
        }
        if (util.FiltreListe.actif(codeFamille)) {
            predicates.add(util.FiltreListe.predicat(joinFa.get(TFamillearticle_.lgFAMILLEARTICLEID), codeFamille));
        }
        if (util.FiltreListe.actif(codeRayon)) {
            predicates.add(util.FiltreListe.predicat(joinFaz.get(TZoneGeographique_.lgZONEGEOID), codeRayon));
        }
        if (util.FiltreListe.actif(codeGrossiste)) {
            predicates.add(util.FiltreListe.predicat(joinFaG.get(TGrossiste_.lgGROSSISTEID), codeGrossiste));
        }
        // Bornes appliquees DIRECTEMENT sur la colonne dt_PEREMPTION (memes resultats que
        // l'ancien DATE(dt_PEREMPTION), qui interdisait tout usage d'index : chaque appel
        // parcourait la table t_lot entiere — jusqu'a saturer les threads HTTP du serveur
        // via le rafraichissement de la cloche de notifications).
        // Rappel : DATE(col) <= J <=> col < J+1 jour ; DATE(col) = J <=> J <= col < J+1.
        if (nbreMois > 0) {
            predicates.add(cb.greaterThanOrEqualTo(root.get(TLot_.dtPEREMPTION), java.sql.Date.valueOf(today)));
            predicates.add(cb.lessThan(root.get(TLot_.dtPEREMPTION),
                    java.sql.Date.valueOf(today.plusMonths(nbreMois).plusDays(1))));
        } else {
            if (StringUtils.isEmpty(dtEnd) && StringUtils.isEmpty(dtStart)) {
                predicates.add(cb.lessThan(root.get(TLot_.dtPEREMPTION), java.sql.Date.valueOf(today.plusDays(1))));
            } else {
                if (!StringUtils.isEmpty(dtEnd) && !StringUtils.isEmpty(dtStart)) {
                    predicates
                            .add(cb.greaterThanOrEqualTo(root.get(TLot_.dtPEREMPTION), java.sql.Date.valueOf(dtStart)));
                    predicates.add(cb.lessThan(root.get(TLot_.dtPEREMPTION),
                            java.sql.Date.valueOf(LocalDate.parse(dtEnd).plusDays(1))));
                } else {
                    if (!StringUtils.isEmpty(dtStart)) {
                        predicates.add(
                                cb.greaterThanOrEqualTo(root.get(TLot_.dtPEREMPTION), java.sql.Date.valueOf(dtStart)));
                        predicates.add(cb.lessThan(root.get(TLot_.dtPEREMPTION),
                                java.sql.Date.valueOf(LocalDate.parse(dtStart).plusDays(1))));
                    } else if (!StringUtils.isEmpty(dtEnd)) {
                        predicates.add(
                                cb.greaterThanOrEqualTo(root.get(TLot_.dtPEREMPTION), java.sql.Date.valueOf(dtEnd)));
                        predicates.add(cb.lessThan(root.get(TLot_.dtPEREMPTION),
                                java.sql.Date.valueOf(LocalDate.parse(dtEnd).plusDays(1))));
                    }
                }

            }
        }
        return predicates;
    }

    @Override
    public JSONObject modifierArticleDatePeremption(String lgFAMILLEID, String dtperemption) throws JSONException {
        try {
            TFamille famille = getEntityManager().find(TFamille.class, lgFAMILLEID);
            famille.setDtPEREMPTION(DateCommonUtils.convertLocalDateToDate(LocalDate.parse(dtperemption)));
            getEntityManager().merge(famille);
            return new JSONObject().put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("success", false);
        }
    }

    @Override
    public JSONObject lireCodeEan(String lgFAMILLEID) throws JSONException {
        try {
            TFamille famille = getEntityManager().find(TFamille.class, lgFAMILLEID);
            if (famille == null) {
                return new JSONObject().put("success", false).put("message", "Article introuvable.");
            }
            String racine = rest.CodeEanUtil.identifiantDeGroupe(famille.getLgFAMILLEID(),
                    famille.getLgFAMILLEPARENTID());
            Long taille = getEntityManager()
                    .createQuery("SELECT COUNT(f) FROM TFamille f WHERE f.lgFAMILLEID = ?1 OR f.lgFAMILLEPARENTID = ?1",
                            Long.class)
                    .setParameter(1, racine).getSingleResult();
            return new JSONObject().put("success", true)
                    .put("codeEan", rest.CodeEanUtil.normaliser(famille.getIntEAN13()))
                    .put("nombre", taille == null ? 1 : taille.intValue());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "lecture du code EAN de " + lgFAMILLEID, e);
            return new JSONObject().put("success", false).put("message", "Lecture impossible.");
        }
    }

    @Override
    public JSONObject corrigerTva(String lgFAMILLEID, String codeTvaId, Integer affiche, String orderId, TUser user)
            throws JSONException {
        TFamille famille = StringUtils.isBlank(lgFAMILLEID) ? null
                : em.find(TFamille.class, lgFAMILLEID, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (famille == null) {
            return new JSONObject().put("success", false).put("msg", "Article introuvable");
        }
        em.refresh(famille);
        dal.TCodeTva nouveau = StringUtils.isBlank(codeTvaId) ? null : em.find(dal.TCodeTva.class, codeTvaId);
        if (nouveau == null || !Constant.STATUT_ENABLE.equals(nouveau.getStrSTATUT())) {
            return new JSONObject().put("success", false).put("msg", "Ce taux de TVA n'existe plus.");
        }
        Integer actuel = famille.getLgCODETVAID() == null ? null : famille.getLgCODETVAID().getIntVALUE();
        if (!java.util.Objects.equals(actuel, affiche)) {
            return new JSONObject().put("success", false).put("msg", "La TVA de ce produit a changé entre-temps : "
                    + (actuel == null ? "aucun taux" : actuel + " %") + ". Vérifiez avant de la corriger.");
        }
        /* demande du 28/12 : la correction faite a la main prime sur le taux du fichier importe */
        if (StringUtils.isNotBlank(orderId)) {
            fileupload.TauxTvaBl.oublier(em, orderId, famille.getLgFAMILLEID());
        }
        if (!memeTva(famille, nouveau.getIntVALUE())) {
            changerTva(famille, nouveau, null, user);
        }
        return new JSONObject().put("success", true).put("tva", nouveau.getIntVALUE());
    }

    private void changerTva(TFamille famille, dal.TCodeTva nouveau, String origine, TUser user) {
        java.util.Map<String, String> avant = rest.service.impl.journal.ModificationFiche.photo(famille);
        famille.setLgCODETVAID(nouveau);
        famille.setDtUPDATED(new java.util.Date());
        java.util.List<rest.service.impl.achats.ModificationBl.Champ> champs = rest.service.impl.journal.ModificationFiche
                .ecarts(avant, rest.service.impl.journal.ModificationFiche.photo(famille));
        if (user != null && !champs.isEmpty()) {
            logService.journaliser(user, famille.getLgFAMILLEID(),
                    rest.service.impl.journal.ModificationFiche.description(famille.getIntCIP(), famille.getStrNAME(),
                            user.getStrFIRSTNAME() + " " + user.getStrLASTNAME()
                                    + (origine == null ? "" : " (" + origine + ")"),
                            champs),
                    TypeLog.MODIFICATION_FICHE_PRODUIT, famille,
                    rest.service.impl.achats.ModificationBl.detail(champs));
        }
    }

    @Override
    public org.json.JSONArray appliquerTvaDuBl(java.util.Map<String, Integer> taux, java.util.Set<String> duFichier,
            String numeroBl, TUser user) throws JSONException {
        org.json.JSONArray faits = new org.json.JSONArray();
        if (taux.isEmpty()) {
            return faits;
        }
        java.util.Map<Integer, String> codes = fileupload.TvaImport.table(em);
        /* le detail de la meme boite garde le meme taux qu'elle, sauf si le fichier donne aussi le sien */
        java.util.Map<String, List<TFamille>> details = em
                .createQuery("SELECT f FROM TFamille f WHERE f.lgFAMILLEPARENTID IN ?1", TFamille.class)
                .setParameter(1, taux.keySet()).getResultList().stream()
                .filter(f -> !f.getLgFAMILLEID().equals(f.getLgFAMILLEPARENTID())
                        && !duFichier.contains(f.getLgFAMILLEID()))
                .collect(Collectors.groupingBy(TFamille::getLgFAMILLEPARENTID));
        /*
         * toutes les fiches, details compris, verrouillees dans l'ordre des identifiants : deux BL crees ensemble ne
         * s'interbloquent pas
         */
        java.util.Set<String> aVerrouiller = new java.util.TreeSet<>(taux.keySet());
        details.values().forEach(l -> l.forEach(f -> aVerrouiller.add(f.getLgFAMILLEID())));
        for (String id : aVerrouiller) {
            TFamille f = em.find(TFamille.class, id);
            if (f != null) {
                em.refresh(f, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
            }
        }
        for (java.util.Map.Entry<String, Integer> t : new java.util.TreeMap<>(taux).entrySet()) {
            TFamille famille = em.find(TFamille.class, t.getKey());
            if (famille == null || !codes.containsKey(t.getValue())) {
                continue;
            }
            if (memeTva(famille, t.getValue())) {
                continue;
            }
            dal.TCodeTva nouveau = em.find(dal.TCodeTva.class, codes.get(t.getValue()));
            Integer avant = valeurTva(famille);
            changerTva(famille, nouveau, "BL " + numeroBl, user);
            for (TFamille detail : details.getOrDefault(famille.getLgFAMILLEID(), java.util.List.of())) {
                if (java.util.Objects.equals(valeurTva(detail), avant)) {
                    changerTva(detail, nouveau, "BL " + numeroBl, user);
                }
            }
            faits.put(new JSONObject().put("nom", famille.getStrNAME())
                    .put("avant", avant == null ? JSONObject.NULL : avant).put("apres", t.getValue()));
        }
        return faits;
    }

    private static Integer valeurTva(TFamille f) {
        return f.getLgCODETVAID() == null ? null : f.getLgCODETVAID().getIntVALUE();
    }

    private static boolean memeTva(TFamille f, Integer taux) {
        return java.util.Objects.equals(valeurTva(f), taux);
    }

    @Override
    public JSONObject modifierCodeEanFabricant(String lgFAMILLEID, String code) throws JSONException {
        String valeur = code == null ? "" : code.trim();
        String refus = util.ControleSaisie.longueur("Le code EAN fabricant", valeur, 40);
        if (refus != null) {
            return new JSONObject().put("success", false).put("msg", refus);
        }
        TFamille famille = lgFAMILLEID == null ? null : em.find(TFamille.class, lgFAMILLEID);
        if (famille == null) {
            return new JSONObject().put("success", false).put("msg", "Article introuvable");
        }
        famille.setCodeEanFabriquant(valeur.isEmpty() ? null : valeur);
        famille.setDtUPDATED(new java.util.Date());
        return new JSONObject().put("success", true).put("codeEanFabriquant", valeur);
    }

    @Override
    public JSONObject modifierCodeEan(String lgFAMILLEID, String codeEan) throws JSONException {
        String code = rest.CodeEanUtil.normaliser(codeEan);
        if (!rest.CodeEanUtil.estRenseigne(code)) {
            return new JSONObject().put("success", false).put("message",
                    "Aucun code saisi. Le code EAN actuel n'a pas ete touche.");
        }
        try {
            TFamille famille = getEntityManager().find(TFamille.class, lgFAMILLEID);
            if (famille == null) {
                return new JSONObject().put("success", false).put("message", "Article introuvable.");
            }

            // Le produit et ses deconditionnes, pris ensemble : la meme boite, donc le meme code.
            String racine = rest.CodeEanUtil.identifiantDeGroupe(famille.getLgFAMILLEID(),
                    famille.getLgFAMILLEPARENTID());
            List<TFamille> groupe = getEntityManager()
                    .createQuery("SELECT f FROM TFamille f WHERE f.lgFAMILLEID = ?1 OR f.lgFAMILLEPARENTID = ?1",
                            TFamille.class)
                    .setParameter(1, racine).getResultList();
            if (groupe.isEmpty()) {
                groupe = java.util.Collections.singletonList(famille);
            }
            List<String> duGroupe = groupe.stream().map(TFamille::getLgFAMILLEID).collect(Collectors.toList());

            // Le code appartient-il deja a un article etranger au groupe ?
            List<TFamille> porteurs = getEntityManager()
                    .createQuery("SELECT f FROM TFamille f WHERE f.intEAN13 = ?1 AND f.lgFAMILLEID NOT IN ?2",
                            TFamille.class)
                    .setParameter(1, code).setParameter(2, duGroupe).setMaxResults(3).getResultList();
            if (!porteurs.isEmpty()) {
                TFamille autre = porteurs.get(0);
                String detail = autre.getStrNAME() + (autre.getIntCIP() == null || autre.getIntCIP().isEmpty() ? ""
                        : " (CIP " + autre.getIntCIP() + ")");
                return new JSONObject().put("success", false).put("message",
                        "Ce code EAN est deja porte par : " + detail + ". Rien n'a ete modifie.");
            }

            for (TFamille membre : groupe) {
                membre.setIntEAN13(code);
                membre.setDtUPDATED(new Date());
                getEntityManager().merge(membre);
            }
            return new JSONObject().put("success", true).put("nombre", groupe.size()).put("codeEan", code).put(
                    "message",
                    groupe.size() > 1 ? "Code EAN mis a jour sur le produit et son detail." : "Code EAN mis a jour.");

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "mise a jour du code EAN de " + lgFAMILLEID, e);
            return new JSONObject().put("success", false).put("message", "La mise a jour a echoue.");
        }
    }

    @Override
    public List<ArticleDTO> articleSurStock(TUser u, String query, String codeFamile, String codeRayon,
            String codeGrossiste, int nbreMois, int nbreConsommation, int start, int limit, boolean all) {
        try {
            final String emId = u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Object[]> cq = cb.createQuery(Object[].class);
            Root<TFamille> root = cq.from(TFamille.class);
            CollectionJoin<TFamille, TFamilleStock> stock = root.join(TFamille_.tFamilleStockCollection,
                    JoinType.INNER);
            CollectionJoin<TFamille, TPreenregistrementDetail> item = root
                    .join(TFamille_.tPreenregistrementDetailCollection, JoinType.INNER);
            Expression sumConsom = cb.sum(item.get(TPreenregistrementDetail_.INT_QU_AN_TI_TY));
            Expression quantiteVente = cb.quot(cb.sumAsDouble(item.get(TPreenregistrementDetail_.INT_QU_AN_TI_TY)),
                    nbreMois);
            if (!StringUtils.isEmpty(codeFamile) || codeFamile.equals(DateConverter.ALL)) {
                cq.multiselect(root.get(TFamille_.lgFAMILLEID), root.get(TFamille_.intCIP), root.get(TFamille_.strNAME),
                        root.get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.strCODEFAMILLE),
                        root.get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.strLIBELLE),
                        root.get(TFamille_.intPAF), root.get(TFamille_.intPRICE),
                        root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.strCODE),
                        stock.get(TFamilleStock_.intNUMBERAVAILABLE), sumConsom, quantiteVente,
                        root.get(TFamille_.dtPEREMPTION))
                        .having(cb.greaterThan(stock.get(TFamilleStock_.INT_NU_MB_ER_AV_AI_LA_BL_E), sumConsom));
                cq.distinct(true).groupBy(root.get(TFamille_.lgFAMILLEID)).orderBy(cb.asc(root.get(TFamille_.strNAME)));
            } else if (!StringUtils.isEmpty(codeGrossiste) || codeGrossiste.equals(DateConverter.ALL)) {
                cq.multiselect(root.get(TFamille_.lgFAMILLEID), root.get(TFamille_.intCIP), root.get(TFamille_.strNAME),
                        root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.strCODE),
                        root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.strLIBELLE), root.get(TFamille_.intPAF),
                        root.get(TFamille_.intPRICE), root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.strCODE),
                        stock.get(TFamilleStock_.intNUMBERAVAILABLE), sumConsom, quantiteVente,
                        root.get(TFamille_.dtPEREMPTION))
                        .having(cb.greaterThan(stock.get(TFamilleStock_.INT_NU_MB_ER_AV_AI_LA_BL_E), sumConsom));
                cq.distinct(true).groupBy(root.get(TFamille_.lgFAMILLEID)).orderBy(cb.asc(root.get(TFamille_.strNAME)));
            } else if (!StringUtils.isEmpty(codeRayon) || codeRayon.equals(DateConverter.ALL)) {
                cq.multiselect(root.get(TFamille_.lgFAMILLEID), root.get(TFamille_.intCIP), root.get(TFamille_.strNAME),
                        root.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.strCODE),
                        root.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.strLIBELLEE), root.get(TFamille_.intPAF),
                        root.get(TFamille_.intPRICE), root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.strCODE),
                        stock.get(TFamilleStock_.intNUMBERAVAILABLE), sumConsom, quantiteVente.alias("coefficient"),
                        root.get(TFamille_.dtPEREMPTION))
                        .having(cb.greaterThan(stock.get(TFamilleStock_.INT_NU_MB_ER_AV_AI_LA_BL_E), sumConsom));
                cq.distinct(true).groupBy(root.get(TFamille_.lgFAMILLEID)).orderBy(cb.asc(root.get(TFamille_.strNAME)));
            } else {
                cq.multiselect(root.get(TFamille_.lgFAMILLEID), root.get(TFamille_.intCIP), root.get(TFamille_.strNAME),
                        root.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.strCODE),
                        root.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.strLIBELLEE), root.get(TFamille_.intPAF),
                        root.get(TFamille_.intPRICE), root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.strCODE),
                        stock.get(TFamilleStock_.intNUMBERAVAILABLE), sumConsom, quantiteVente.alias("coefficient"),
                        root.get(TFamille_.dtPEREMPTION))
                        .having(cb.greaterThan(stock.get(TFamilleStock_.INT_NU_MB_ER_AV_AI_LA_BL_E), sumConsom));
                cq.distinct(true).groupBy(root.get(TFamille_.lgFAMILLEID)).orderBy(cb.asc(root.get(TFamille_.strNAME)));
            }

            List<Predicate> predicates = surStockPredicats(cb, root, item, stock, query, codeFamile, codeRayon,
                    codeGrossiste, emId, nbreMois);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<Object[]> typedQuery = getEntityManager().createQuery(cq);

            List<Object[]> resultList = typedQuery.getResultList();
            /* audit des exports (journal du 15/10) : consommations lues par lots, plus une requete par article */
            Map<String, Map<String, Integer>> consommations = consommationsEnLot(
                    resultList.stream().map(x -> x[0] + "").distinct().collect(Collectors.toList()), emId,
                    nbreConsommation);

            return resultList.stream().map(x -> {
                Map<String, Integer> conso = consommations.getOrDefault(x[0] + "", Collections.emptyMap());
                return new ArticleDTO().id(x[0] + "").code(x[1] + "").libelle(x[2] + "").filterId(x[3] + "")
                        .filterLibelle(x[4] + "").prixAchat(Integer.parseInt(x[5] + ""))
                        .prixVente(Integer.parseInt(x[6] + "")).codeGrossiste(x[7] + "")
                        .stock(Integer.parseInt(x[8] + "")).consommation(Integer.parseInt(x[9] + ""))
                        .datePeremption(x[11] + "")
                        .consommationUn(
                                conso.getOrDefault(LocalDate.now().format(DateTimeFormatter.ofPattern("yyyy-MM")), 0))
                        .consommationsOne(conso.getOrDefault(
                                LocalDate.now().minusMonths(1).format(DateTimeFormatter.ofPattern("yyyy-MM")), 0))
                        .consommationsTwo(conso.getOrDefault(
                                LocalDate.now().minusMonths(2).format(DateTimeFormatter.ofPattern("yyyy-MM")), 0))
                        .consommationsThree(conso.getOrDefault(
                                LocalDate.now().minusMonths(3).format(DateTimeFormatter.ofPattern("yyyy-MM")), 0))
                        .stockMoyen(nbreConsommation)
                        // .stockMoyen(Integer.valueOf(x[9] + "") / nbreConsommation)
                        .qteSurplus(nbreMois).coefficient(Double.valueOf(nbreConsommation));
            }).filter(x -> x.getQteSurplus() >= 0).collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    @Override
    public JSONObject articleSurStock(TUser u, String query, String codeFamile, String codeRayon, String codeGrossiste,
            int nbreMois, int nbreConsommation, int start, int limit) throws JSONException {
        List<ArticleDTO> datas = articleSurStock(u, query, codeFamile, codeRayon, codeGrossiste, nbreMois,
                nbreConsommation, start, limit, false);
        return new JSONObject().put("total", datas.size()).put("data", new JSONArray(datas));
    }

    private List<Predicate> surStockPredicats(CriteriaBuilder cb, Root<TFamille> root,
            CollectionJoin<TFamille, TPreenregistrementDetail> item, CollectionJoin<TFamille, TFamilleStock> fa,
            String query, String codeFamille, String codeRayon, String codeGrossiste, String emplacementId,
            int nbreMois) {

        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.equal(root.get(TFamille_.strSTATUT), DateConverter.STATUT_ENABLE));
        predicates.add(cb.equal(fa.get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), emplacementId));
        predicates.add(
                cb.equal(item.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.strSTATUT),
                        DateConverter.STATUT_IS_CLOSED));
        predicates.add(cb
                .isFalse(item.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.bISCANCEL)));
        predicates.add(cb.greaterThan(
                item.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.intPRICE), 0));
        predicates.add(cb.equal(root.get(TFamille_.boolDECONDITIONNE), 0));
        Predicate btw = cb
                .between(
                        cb.function("DATE", Date.class,
                                item.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                                        .get(TPreenregistrement_.dtUPDATED)),
                        java.sql.Date.valueOf(LocalDate.now().minusMonths(nbreMois).toString()),
                        java.sql.Date.valueOf(LocalDate.now().toString()));
        predicates.add(btw);
        predicates.add(
                cb.equal(item.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.lgUSERID)
                        .get(TUser_.lgEMPLACEMENTID).get(TEmplacement_.lgEMPLACEMENTID), emplacementId));

        if (!StringUtils.isEmpty(query)) {
            predicates.add(cb.or(cb.like(root.get(TFamille_.intCIP), query + "%"),
                    cb.like(root.get(TFamille_.strNAME), query + "%")));
        }
        if (util.FiltreListe.actif(codeFamille)) {
            predicates.add(util.FiltreListe.predicat(
                    root.get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.lgFAMILLEARTICLEID), codeFamille));
        }
        if (util.FiltreListe.actif(codeRayon)) {
            predicates.add(util.FiltreListe
                    .predicat(root.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID), codeRayon));
        }
        if (util.FiltreListe.actif(codeGrossiste)) {
            predicates.add(util.FiltreListe.predicat(root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID),
                    codeGrossiste));
        }

        return predicates;
    }

    private Map<String, Integer> consomationArticle(String idProduit, String emplId, int nbreMois) {
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Object[]> cq = cb.createQuery(Object[].class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            cq.multiselect(
                    cb.function("DATE_FORMAT", String.class,
                            root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                                    .get(TPreenregistrement_.dtUPDATED),
                            cb.literal("%Y-%m")),
                    cb.sum(root.get(TPreenregistrementDetail_.intQUANTITY)))
                    .groupBy(cb.function("DATE_FORMAT", String.class, root
                            .get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.dtUPDATED),
                            cb.literal("%Y-%m")));
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(
                    cb.equal(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEID), idProduit));
            predicates.add(cb.equal(
                    root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.strSTATUT),
                    DateConverter.STATUT_IS_CLOSED));
            predicates.add(cb.isFalse(
                    root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.bISCANCEL)));
            predicates.add(cb.greaterThan(
                    root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.intPRICE), 0));
            Predicate btw = cb.between(
                    cb.function("DATE", Date.class,
                            root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                                    .get(TPreenregistrement_.dtUPDATED)),
                    java.sql.Date.valueOf(LocalDate.now().minusMonths(nbreMois).toString()),
                    java.sql.Date.valueOf(LocalDate.now().toString()));
            predicates.add(btw);
            predicates.add(
                    cb.equal(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.lgUSERID)
                            .get(TUser_.lgEMPLACEMENTID).get(TEmplacement_.lgEMPLACEMENTID), emplId));

            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<Object[]> typedQuery = getEntityManager().createQuery(cq);

            List<Object[]> resultList = typedQuery.getResultList();
            return resultList.stream().collect(Collectors.toMap(e -> e[0] + "", e -> Integer.valueOf(e[1] + "")));

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyMap();
        }
    }

    @Override
    public JSONObject comparaisonStock(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil,
            String codeFamile, String codeRayon, String codeGrossiste, int stock, int seuil, int start, int limit)
            throws JSONException {

        long total = comparaisonStock(filtreStock, filtreSeuil, query, codeFamile, codeRayon, codeGrossiste,
                u.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), stock, seuil);

        if (total == 0) {
            return new JSONObject().put("total", 0).put("data", new JSONArray());
        }

        return new JSONObject().put("total", total).put("data", new JSONArray(comparaisonStock(u, query, filtreStock,
                filtreSeuil, codeFamile, codeRayon, codeGrossiste, stock, seuil, start, limit, false)));
    }

    private Long produitAccounts(String query, TUser u, String rayon, String filtre, String grossiste) {
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TFamilleStock> root = cq.from(TFamilleStock.class);
            Join<TFamilleStock, TFamille> stock = root.join(TFamilleStock_.lgFAMILLEID, JoinType.INNER);
            cq.select(cb.count(root));
            List<Predicate> predicates = produitAccounts(cb, root, stock, query, rayon, filtre, grossiste, u);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            return q.getSingleResult() != null ? (Long) q.getSingleResult() : 0;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "produitAccounts ---->> ", e);
            return 0l;
        }
    }

    private List<Predicate> produitAccounts(CriteriaBuilder cb, Root<TFamilleStock> root,
            Join<TFamilleStock, TFamille> stock, String query, String rayon, String filtre, String grossiste, TUser u) {
        List<Predicate> predicates = new ArrayList<>();
        /* filtre par grossiste (retours du 07/10) ; « ALL » = tous, comme les autres listes */
        if (!StringUtils.isEmpty(grossiste) && !"ALL".equals(grossiste)) {
            predicates.add(cb.equal(stock.get(TFamille_.lgGROSSISTEID).get(dal.TGrossiste_.lgGROSSISTEID), grossiste));
        }
        predicates.add(cb.equal(root.get(TFamilleStock_.lgEMPLACEMENTID), u.getLgEMPLACEMENTID()));
        predicates.add(cb.equal(stock.get(TFamille_.strSTATUT), DateConverter.STATUT_ENABLE));
        predicates.add(cb.equal(root.get(TFamilleStock_.strSTATUT), DateConverter.STATUT_ENABLE));
        if (!StringUtils.isEmpty(query)) {
            predicates.add(cb.or(cb.like(stock.get(TFamille_.intCIP), query + "%"),
                    cb.like(stock.get(TFamille_.strNAME), query + "%")));
        }
        /* « ALL » = tous les emplacements (audit du 24/12), comme la liste des grossistes */
        if (!StringUtils.isEmpty(rayon) && !"ALL".equals(rayon)) {
            predicates.add(cb.equal(stock.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID), rayon));
        }
        if (!StringUtils.isEmpty(filtre) && !filtre.equals("A")) {
            if (filtre.equals("Y")) {
                predicates.add(cb.isFalse(stock.get(TFamille_.boolACCOUNT)));
            } else {
                predicates.add(cb.isTrue(stock.get(TFamille_.boolACCOUNT)));
            }
        }
        return predicates;
    }

    @Override
    public JSONObject produitAccounts(String query, String rayon, String filtre, TUser u, int start, int limit)
            throws JSONException {
        return produitAccounts(query, rayon, filtre, null, u, start, limit);
    }

    @Override
    public JSONObject produitAccounts(String query, String rayon, String filtre, String grossiste, TUser u, int start,
            int limit) throws JSONException {
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<FamilleDTO> cq = cb.createQuery(FamilleDTO.class);
            Root<TFamilleStock> root = cq.from(TFamilleStock.class);
            Join<TFamilleStock, TFamille> stock = root.join(TFamilleStock_.lgFAMILLEID, JoinType.INNER);
            // String id,String cip, String libelle, int prixAchat, int prixUni, int stock, boolean chiffre
            cq.select(cb.construct(FamilleDTO.class, stock.get(TFamille_.lgFAMILLEID), stock.get(TFamille_.intCIP),
                    stock.get(TFamille_.strNAME), stock.get(TFamille_.intPAF), stock.get(TFamille_.intPRICE),
                    root.get(TFamilleStock_.intNUMBERAVAILABLE), stock.get(TFamille_.boolACCOUNT)))
                    .orderBy(cb.asc(stock.get(TFamille_.strNAME)));
            List<Predicate> predicates = produitAccounts(cb, root, stock, query, rayon, filtre, grossiste, u);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<FamilleDTO> typedQuery = getEntityManager().createQuery(cq);
            typedQuery.setFirstResult(start);
            typedQuery.setMaxResults(limit);

            List<FamilleDTO> resultList = typedQuery.getResultList();
            Long total = produitAccounts(query, u, rayon, filtre, grossiste);
            return new JSONObject().put("total", total).put("data", new JSONArray(resultList));
        } catch (Exception e) {

            return new JSONObject().put("total", 0).put("data", new JSONArray());
        }
    }

    /**
     * Comparaison de stock sans aucune lecture ligne a ligne : on rend les articles retenus avec leurs stocks rayon et
     * reserve, et rien d'autre.
     *
     * <p>
     * L'enrichissement de comparaisonStock (consommation des six derniers mois, bons de livraison, inventaires,
     * derniere vente) coute SIX requetes PAR ARTICLE. Sur un catalogue entier cela fait des dizaines de milliers de
     * requetes : l'officine a vu l'edition de la reserve bloquer un fil HTTP pendant 327 secondes. Cette edition
     * n'affiche aucun de ces champs - elle ne doit donc pas les payer.
     */
    @Override
    public List<ArticleDTO> comparaisonStockSansEnrichissement(TUser u, String query, MargeEnum filtreStock,
            MargeEnum filtreSeuil, String codeFamile, String codeRayon, String codeGrossiste, int stock, int seuil) {
        return comparaisonStock(u, query, filtreStock, filtreSeuil, codeFamile, codeRayon, codeGrossiste, stock, seuil,
                0, 0, true, false);
    }

    @Override
    public List<ArticleDTO> comparaisonStock(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil,
            String codeFamile, String codeRayon, String codeGrossiste, int qty, int seuil, int start, int limit,
            boolean all) {
        return comparaisonStock(u, query, filtreStock, filtreSeuil, codeFamile, codeRayon, codeGrossiste, qty, seuil,
                start, limit, all, true);
    }

    private List<ArticleDTO> comparaisonStock(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil,
            String codeFamile, String codeRayon, String codeGrossiste, int qty, int seuil, int start, int limit,
            boolean all, boolean enrichir) {

        try {
            final String emId = u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            /*
             * mesures du 22/11 (point 8, LE5) : « new ArticleDTO(article, ...) » ne lisait que l'identifiant de
             * l'article, puis Hibernate rechargeait chaque article par une requete a part (8 030 requetes pour l'export
             * des articles en stock). Les colonnes sont lues d'abord, puis les articles par lots (articlesParId), et
             * chaque ligne est construite comme avant, dans le meme ordre.
             */
            CriteriaQuery<javax.persistence.Tuple> cq = cb.createTupleQuery();
            Root<TFamille> root = cq.from(TFamille.class);
            CollectionJoin<TFamille, TFamilleStock> stock = root.join(TFamille_.tFamilleStockCollection,
                    JoinType.INNER);

            Expression<String> filtreCode;
            Expression<String> filtreLibelle;
            if (!StringUtils.isEmpty(codeFamile) || codeFamile.equals(DateConverter.ALL)) {
                filtreCode = root.get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.strCODEFAMILLE);
                filtreLibelle = root.get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.strLIBELLE);
            } else if (!StringUtils.isEmpty(codeGrossiste) || codeGrossiste.equals(DateConverter.ALL)) {
                filtreCode = root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.strCODE);
                filtreLibelle = root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.strLIBELLE);
            } else {
                filtreCode = root.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.strCODE);
                filtreLibelle = root.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.strLIBELLEE);
            }
            cq.multiselect(root.get(TFamille_.lgFAMILLEID), stock.get(TFamilleStock_.intNUMBERAVAILABLE), filtreCode,
                    filtreLibelle).groupBy(root.get(TFamille_.lgFAMILLEID))
                    .orderBy(cb.asc(root.get(TFamille_.strNAME)));

            List<Predicate> predicates = comparaisonStock(cb, root, stock, filtreStock, filtreSeuil, query, codeFamile,
                    codeRayon, codeGrossiste, emId, qty, seuil);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<javax.persistence.Tuple> typedQuery = getEntityManager().createQuery(cq);
            if (!all) {
                typedQuery.setFirstResult(start);
                typedQuery.setMaxResults(limit);
            }
            List<javax.persistence.Tuple> tuples = typedQuery.getResultList();
            Map<String, TFamille> articles = articlesParId(
                    tuples.stream().map(t -> t.get(0, String.class)).collect(Collectors.toList()));
            List<ArticleDTO> lignes = new ArrayList<>(tuples.size());
            for (javax.persistence.Tuple t : tuples) {
                lignes.add(new ArticleDTO(articles.get(t.get(0, String.class)), t.get(1, Integer.class),
                        t.get(2, String.class), t.get(3, String.class)));
            }
            // avecStockReserve : une seule requete pour toute la page (ou tout l'export), plutot qu'une
            // lecture par ligne. Le stock deja porte par resultList est le stock RAYON.
            List<ArticleDTO> resultList = avecStockReserve(lignes, emId);
            if (!enrichir) {
                // Aucune lecture ligne a ligne : c'est tout l'objet de cette variante.
                return resultList;
            }
            if (all) {
                /* exports et impressions : lectures groupees, plus six requetes par article (journal du 15/10) */
                return enrichirEnLot(resultList, emId);
            }
            return resultList.stream()
                    .map(x -> x.dateBon(getDateBonLivraison(x.getId())).dateEntree(getDateEntreeStock(x.getId()))
                            .dateInventaire(getDateInventaire(x.getId(), emId))
                            .lastDateVente(getDateDerniereVente(x.getId(), emId)).grossisteId(x.getGrossisteId()))
                    .collect(Collectors.toList());

        } catch (Exception e) {
            e.printStackTrace(System.err);
            return Collections.emptyList();
        }

    }

    /**
     * Articles des identifiants donnes, par lots de 500 (une requete par lot au lieu d'une par article). Lecture seule,
     * faite avant toute ecriture de la transaction.
     */
    private Map<String, TFamille> articlesParId(List<String> ids) {
        Map<String, TFamille> articles = new HashMap<>();
        List<String> distincts = ids.stream().filter(StringUtils::isNotBlank).distinct().collect(Collectors.toList());
        for (int debut = 0; debut < distincts.size(); debut += TAILLE_LOT_IN) {
            List<String> lot = distincts.subList(debut, Math.min(debut + TAILLE_LOT_IN, distincts.size()));
            getEntityManager().createQuery("SELECT f FROM TFamille f WHERE f.lgFAMILLEID IN :ids", TFamille.class)
                    .setParameter("ids", lot).setFlushMode(javax.persistence.FlushModeType.COMMIT).getResultList()
                    .forEach(f -> articles.put(f.getLgFAMILLEID(), f));
        }
        return articles;
    }

    /** Type de stock « reserve » dans t_type_stock (1 = rayon, 2 = reserve, 3 = depot). */
    private static final String TYPE_STOCK_RESERVE = "2";

    /** Au-dela, la clause IN est decoupee : certains pilotes refusent des listes de parametres trop longues. */
    private static final int TAILLE_LOT_IN = 500;

    /**
     * Stock de reserve des articles donnes, en UNE requete par lot de 500 plutot qu'une par article : l'export de
     * l'ecran porte sur plusieurs milliers de lignes, et une lecture par ligne y couterait plus cher que toute la
     * requete principale.
     *
     * <p>
     * Un article sans ligne de reserve n'apparait pas dans le resultat : il vaut zero, ce qui est le cas de la grande
     * majorite des articles d'une officine qui n'utilise pas la reserve.
     * </p>
     */
    private Map<String, Integer> stocksReserve(Collection<String> articleIds, String emplacementId) {
        Map<String, Integer> reserves = new HashMap<>();
        List<String> ids = articleIds.stream().filter(StringUtils::isNotBlank).distinct().collect(Collectors.toList());
        for (int debut = 0; debut < ids.size(); debut += TAILLE_LOT_IN) {
            List<String> lot = ids.subList(debut, Math.min(debut + TAILLE_LOT_IN, ids.size()));
            try {
                // Les identifiants sont ecrits un par un dans la clause IN, et restent des parametres lies :
                // un parametre unique portant la collection n'est pas eclate par tous les fournisseurs JPA.
                StringBuilder places = new StringBuilder();
                for (int i = 0; i < lot.size(); i++) {
                    places.append(i == 0 ? "" : ", ").append('?').append(i + 3);
                }
                javax.persistence.Query requete = getEntityManager()
                        .createNativeQuery("SELECT t.lg_FAMILLE_ID, t.int_NUMBER FROM t_type_stock_famille t"
                                + " WHERE t.lg_TYPE_STOCK_ID = ?1 AND t.lg_EMPLACEMENT_ID = ?2"
                                + " AND t.str_STATUT = 'enable' AND t.lg_FAMILLE_ID IN (" + places + ")")
                        .setParameter(1, TYPE_STOCK_RESERVE).setParameter(2, emplacementId)
                        .setFlushMode(javax.persistence.FlushModeType.COMMIT);
                for (int i = 0; i < lot.size(); i++) {
                    requete.setParameter(i + 3, lot.get(i));
                }
                @SuppressWarnings("unchecked")
                List<Object[]> lignes = requete.getResultList();
                for (Object[] ligne : lignes) {
                    if (ligne[0] != null) {
                        reserves.put(String.valueOf(ligne[0]), ligne[1] == null ? 0 : ((Number) ligne[1]).intValue());
                    }
                }
            } catch (Exception e) {
                LOG.log(Level.WARNING, "Lecture du stock de reserve impossible, zero utilise", e);
            }
        }
        return reserves;
    }

    /**
     * Journal du 15/10 (« BLOCAGE DETECTE ... comparaison/excel ») : lignes des exports de la comparaison stock. Le
     * fichier ne montre, en plus des colonnes de la requete principale, que la date de derniere vente : elle est lue en
     * une requete par lot de 500 articles, au lieu des six lectures par article (consommations sur 6 mois, bons de
     * livraison, inventaire, derniere vente) qui faisaient durer l'export plusieurs minutes. Meme regle que
     * {@link #getDateDerniereVente} : vente cloturee, saisie par un utilisateur de l'emplacement.
     */
    private List<ArticleDTO> comparaisonPourExport(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil,
            String codeFamile, String codeRayon, String codeGrossiste, int stock, int seuil) {
        List<ArticleDTO> lignes = comparaisonStock(u, query, filtreStock, filtreSeuil, codeFamile, codeRayon,
                codeGrossiste, stock, seuil, 0, 0, true, false);
        if (lignes.isEmpty()) {
            return lignes;
        }
        String emId = u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        Map<String, Date> ventes = new HashMap<>();
        for (Object[] l : parLots("SELECT d.lg_FAMILLE_ID, MAX(p.dt_UPDATED)" + SQL_VENTES_CLOTUREES,
                " GROUP BY d.lg_FAMILLE_ID", List.of(emId), identifiants(lignes))) {
            if (l[1] instanceof Date) {
                ventes.put(String.valueOf(l[0]), (Date) l[1]);
            }
        }
        lignes.forEach(x -> x.lastDateVente(ventes.get(String.valueOf(x.getId()))));
        return lignes;
    }

    /** Lignes de vente cloturees saisies par un utilisateur de l'emplacement ?1 ; suivi de « d.lg_FAMILLE_ID IN ». */
    private static final String SQL_VENTES_CLOTUREES = " FROM t_preenregistrement_detail d"
            + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID"
            + " JOIN t_user us ON us.lg_USER_ID = p.lg_USER_ID"
            + " WHERE p.str_STATUT = 'is_Closed' AND us.lg_EMPLACEMENT_ID = ?1 AND d.lg_FAMILLE_ID IN ";

    private static List<String> identifiants(List<ArticleDTO> lignes) {
        return lignes.stream().map(x -> String.valueOf(x.getId())).distinct().collect(Collectors.toList());
    }

    /**
     * Requete native {@code avantIn (?, ?, ...) apresIn} executee par lots de 500 identifiants : les parametres
     * {@code params} sont ?1..?n, les identifiants les suivent.
     */
    @SuppressWarnings("unchecked")
    private List<Object[]> parLots(String avantIn, String apresIn, List<Object> params, List<String> ids) {
        List<Object[]> tout = new ArrayList<>();
        for (int debut = 0; debut < ids.size(); debut += TAILLE_LOT_IN) {
            List<String> lot = ids.subList(debut, Math.min(debut + TAILLE_LOT_IN, ids.size()));
            StringBuilder places = new StringBuilder("(");
            for (int i = 0; i < lot.size(); i++) {
                places.append(i == 0 ? "" : ", ").append('?').append(params.size() + i + 1);
            }
            /*
             * mesures du 22/11 (point 8, LE5) : lecture seule, faite avant toute ecriture de la transaction ; sans
             * cela, Hibernate revérifie avant chaque lot tous les articles deja charges (8 000 et plus a l'export)
             */
            javax.persistence.Query q = getEntityManager().createNativeQuery(avantIn + places + ")" + apresIn)
                    .setFlushMode(javax.persistence.FlushModeType.COMMIT);
            for (int i = 0; i < params.size(); i++) {
                q.setParameter(i + 1, params.get(i));
            }
            for (int i = 0; i < lot.size(); i++) {
                q.setParameter(params.size() + i + 1, lot.get(i));
            }
            tout.addAll(q.getResultList());
        }
        return tout;
    }

    private static int entier(Object o) {
        return o instanceof Number ? ((Number) o).intValue() : 0;
    }

    /**
     * Consommations mensuelles (« yyyy-MM » -> quantite) des articles sur les {@code nbreMois} derniers mois, par lots
     * : meme regle que {@link #consomationArticle} (ventes cloturees, non annulees, de montant positif, de
     * l'emplacement).
     */
    private Map<String, Map<String, Integer>> consommationsEnLot(List<String> ids, String emId, int nbreMois) {
        Map<String, Map<String, Integer>> conso = new HashMap<>();
        LocalDate aujourdhui = LocalDate.now();
        for (Object[] l : parLots(
                "SELECT d.lg_FAMILLE_ID, DATE_FORMAT(p.dt_UPDATED, '%Y-%m'), SUM(d.int_QUANTITY)"
                        + SQL_VENTES_CLOTUREES,
                " AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND DATE(p.dt_UPDATED) BETWEEN ?2 AND ?3"
                        + " GROUP BY d.lg_FAMILLE_ID, DATE_FORMAT(p.dt_UPDATED, '%Y-%m')",
                List.of(emId, java.sql.Date.valueOf(aujourdhui.minusMonths(nbreMois)),
                        java.sql.Date.valueOf(aujourdhui)),
                ids)) {
            conso.computeIfAbsent(String.valueOf(l[0]), k -> new HashMap<>()).put(String.valueOf(l[1]), entier(l[2]));
        }
        return conso;
    }

    /**
     * Journal du 15/10 : memes informations que la lecture article par article de la comparaison stock (impression PDF,
     * suggestion), lues par lots de 500 articles. Memes regles : consommations des 6 derniers mois (ventes cloturees,
     * non annulees, de montant positif, de l'emplacement), dernier bon de livraison cloture (date de livraison la plus
     * recente), dernier inventaire cloture et derniere vente de l'emplacement.
     */
    private List<ArticleDTO> enrichirEnLot(List<ArticleDTO> lignes, String emId) {
        if (lignes.isEmpty()) {
            return lignes;
        }
        List<String> ids = identifiants(lignes);
        LocalDate aujourdhui = LocalDate.now();
        DateTimeFormatter mois = DateTimeFormatter.ofPattern("yyyy-MM");

        Map<String, Map<String, Integer>> conso = consommationsEnLot(ids, emId, 6);
        Map<String, Date> ventes = new HashMap<>();
        for (Object[] l : parLots("SELECT d.lg_FAMILLE_ID, MAX(p.dt_UPDATED)" + SQL_VENTES_CLOTUREES,
                " GROUP BY d.lg_FAMILLE_ID", List.of(emId), ids)) {
            ventes.put(String.valueOf(l[0]), (Date) l[1]);
        }
        Map<String, Object[]> bons = new HashMap<>();
        for (Object[] l : parLots("SELECT x.lg_FAMILLE_ID, x.dt_DATE_LIVRAISON, x.dt_UPDATED, x.int_QTE_RECUE FROM ("
                + "SELECT d.lg_FAMILLE_ID, b.dt_DATE_LIVRAISON, b.dt_UPDATED, d.int_QTE_RECUE, ROW_NUMBER() OVER"
                + " (PARTITION BY d.lg_FAMILLE_ID ORDER BY b.dt_DATE_LIVRAISON DESC, b.dt_UPDATED DESC,"
                + " d.dt_UPDATED DESC, d.lg_BON_LIVRAISON_DETAIL DESC) AS rang"
                + " FROM t_bon_livraison_detail d JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID"
                + " WHERE b.str_STATUT = 'is_Closed' AND d.lg_FAMILLE_ID IN ", ") x WHERE x.rang = 1", List.of(),
                ids)) {
            bons.put(String.valueOf(l[0]), l);
        }
        Map<String, Date> inventaires = new HashMap<>();
        for (Object[] l : parLots(
                "SELECT f.lg_FAMILLE_ID, MAX(i.dt_UPDATED) FROM t_inventaire_famille f"
                        + " JOIN t_inventaire i ON i.lg_INVENTAIRE_ID = f.lg_INVENTAIRE_ID"
                        + " JOIN t_user us ON us.lg_USER_ID = i.lg_USER_ID"
                        + " WHERE i.str_STATUT = 'is_Closed' AND us.lg_EMPLACEMENT_ID = ?1 AND f.lg_FAMILLE_ID IN ",
                " GROUP BY f.lg_FAMILLE_ID", List.of(emId), ids)) {
            inventaires.put(String.valueOf(l[0]), (Date) l[1]);
        }
        for (ArticleDTO x : lignes) {
            String id = String.valueOf(x.getId());
            Map<String, Integer> c = conso.getOrDefault(id, Collections.emptyMap());
            Object[] bon = bons.get(id);
            x.dateBon(bon == null ? null : (Date) bon[1]).dateEntree(bon == null ? null : (Date) bon[2])
                    .qtyEntree(bon == null ? 0 : entier(bon[3])).dateInventaire(inventaires.get(id))
                    .lastDateVente(ventes.get(id)).consommationUn(c.getOrDefault(aujourdhui.format(mois), 0))
                    .consommationsOne(c.getOrDefault(aujourdhui.minusMonths(1).format(mois), 0))
                    .consommationsTwo(c.getOrDefault(aujourdhui.minusMonths(2).format(mois), 0))
                    .consommationsThree(c.getOrDefault(aujourdhui.minusMonths(3).format(mois), 0))
                    .consommationsFour(c.getOrDefault(aujourdhui.minusMonths(4).format(mois), 0))
                    .consommationsFive(c.getOrDefault(aujourdhui.minusMonths(5).format(mois), 0))
                    .consommationsSix(c.getOrDefault(aujourdhui.minusMonths(6).format(mois), 0));
        }
        return lignes;
    }

    /** Reporte le stock de reserve sur les lignes retournees. Le stock total s'en deduit dans le DTO. */
    private List<ArticleDTO> avecStockReserve(List<ArticleDTO> lignes, String emplacementId) {
        if (lignes.isEmpty()) {
            return lignes;
        }
        Map<String, Integer> reserves = stocksReserve(
                lignes.stream().map(x -> String.valueOf(x.getId())).collect(Collectors.toList()), emplacementId);
        lignes.forEach(x -> x.setStockReserve(reserves.getOrDefault(String.valueOf(x.getId()), 0)));
        return lignes;
    }

    public Long comparaisonStock(MargeEnum stockFiltre, MargeEnum filtreSeuil, String query, String codeFamile,
            String codeRayon, String codeGrossiste, String emplacementId, int stock, int seuil) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TFamille> root = cq.from(TFamille.class);
            CollectionJoin<TFamille, TFamilleStock> fa = root.join(TFamille_.tFamilleStockCollection, JoinType.INNER);
            cq.select(cb.countDistinct(root));
            List<Predicate> predicates = comparaisonStock(cb, root, fa, stockFiltre, filtreSeuil, query, codeFamile,
                    codeRayon, codeGrossiste, emplacementId, stock, seuil);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            return (q.getSingleResult() != null ? (Long) q.getSingleResult() : 0);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "comparaisonStock ---->> ", e);
            return 0l;
        }
    }

    private List<Predicate> comparaisonStock(CriteriaBuilder cb, Root<TFamille> root,
            CollectionJoin<TFamille, TFamilleStock> fa, MargeEnum stockFiltre, MargeEnum filtreSeuil, String query,
            String codeFamille, String codeRayon, String codeGrossiste, String emplacementId, int stock, int seuil) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.equal(root.get(TFamille_.strSTATUT), DateConverter.STATUT_ENABLE));
        predicates.add(cb.equal(fa.get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), emplacementId));

        if (!StringUtils.isEmpty(query)) {
            predicates.add(cb.or(cb.like(root.get(TFamille_.intCIP), query + "%"),
                    cb.like(root.get(TFamille_.strNAME), query + "%")));
        }
        if (util.FiltreListe.actif(codeFamille)) {
            predicates.add(util.FiltreListe.predicat(
                    root.get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.lgFAMILLEARTICLEID), codeFamille));
        }
        if (util.FiltreListe.actif(codeRayon)) {
            predicates.add(util.FiltreListe
                    .predicat(root.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID), codeRayon));
        }
        if (util.FiltreListe.actif(codeGrossiste)) {
            predicates.add(util.FiltreListe.predicat(root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID),
                    codeGrossiste));
        }

        if (stockFiltre != null && stockFiltre != MargeEnum.ALL) {
            switch (stockFiltre) {

            case EQUAL:
                predicates.add(cb.equal(fa.get(TFamilleStock_.intNUMBERAVAILABLE), stock));
                break;
            case GREATER:
                predicates.add(cb.greaterThan(fa.get(TFamilleStock_.intNUMBERAVAILABLE), stock));
                break;
            case GREATER_EQUAL:
                predicates.add(cb.greaterThanOrEqualTo(fa.get(TFamilleStock_.intNUMBERAVAILABLE), stock));
                break;
            case LESS:
                predicates.add(cb.lessThan(fa.get(TFamilleStock_.intNUMBERAVAILABLE), stock));
                break;

            case LESS_EQUAL:
                predicates.add(cb.lessThanOrEqualTo(fa.get(TFamilleStock_.intNUMBERAVAILABLE), stock));
                break;
            case NOT:
                predicates.add(cb.notEqual(fa.get(TFamilleStock_.intNUMBERAVAILABLE), stock));
                break;
            case STOCK_LESS_THAN_SEUIL:
                // retours du 23/11 : seuil de reference (celui de la fiche et des suggestions)
                predicates.add(cb.lessThan(fa.get(TFamilleStock_.intNUMBERAVAILABLE), root.get(TFamille_.intSEUILMIN)));
                break;
            default:
                break;
            }
        }

        if (filtreSeuil != null && filtreSeuil != MargeEnum.ALL) {
            switch (filtreSeuil) {

            case EQUAL:
                predicates.add(cb.equal(root.get(TFamille_.intSEUILMIN), seuil));
                break;
            case GREATER:
                predicates.add(cb.greaterThan(root.get(TFamille_.intSEUILMIN), seuil));
                break;
            case GREATER_EQUAL:
                predicates.add(cb.greaterThanOrEqualTo(root.get(TFamille_.intSEUILMIN), seuil));
                break;
            case LESS:
                predicates.add(cb.lessThan(root.get(TFamille_.intSEUILMIN), seuil));
                break;

            case LESS_EQUAL:
                predicates.add(cb.lessThanOrEqualTo(root.get(TFamille_.intSEUILMIN), seuil));
                break;
            case NOT:
                predicates.add(cb.notEqual(root.get(TFamille_.intSEUILMIN), seuil));
                break;

            default:
                break;
            }
        }

        return predicates;
    }

    @Override
    public Date getDateDerniereVente(String idProduit, String empl) {
        try {
            Query q = getEntityManager().createQuery(
                    "SELECT o.lgPREENREGISTREMENTID.dtUPDATED FROM TPreenregistrementDetail o WHERE o.lgPREENREGISTREMENTID.strSTATUT= 'is_Closed' AND o.lgPREENREGISTREMENTID.lgUSERID.lgEMPLACEMENTID.lgEMPLACEMENTID =?1 AND o.lgFAMILLEID.lgFAMILLEID=?2 ORDER BY o.lgPREENREGISTREMENTID.dtUPDATED DESC");
            q.setMaxResults(1);
            q.setParameter(1, empl);
            q.setParameter(2, idProduit);
            return (Date) q.getSingleResult();
        } catch (Exception e) {
            // e.printStackTrace(System.err);
            return null;
        }
    }

    @Override
    public Date getDateEntreeStock(String idProduit) {
        try {
            return bonLivraisonByArticleId(idProduit).getDtUPDATED();

        } catch (Exception e) {
            // e.printStackTrace();
            return null;

        }
    }

    @Override
    public Date getDateBonLivraison(String idProduit) {
        try {

            return bonLivraisonByArticleId(idProduit).getLgBONLIVRAISONID().getDtDATELIVRAISON();

        } catch (Exception e) {

            return null;
        }
    }

    private TBonLivraisonDetail bonLivraisonByArticleId(String id) {
        try {
            TypedQuery<TBonLivraisonDetail> q = this.getEntityManager().createQuery(
                    "SELECT o FROM TBonLivraisonDetail o where o.lgFAMILLEID.lgFAMILLEID=?1 AND o.lgBONLIVRAISONID.strSTATUT='is_Closed' ORDER BY o.lgBONLIVRAISONID.dtDATELIVRAISON DESC  ",
                    TBonLivraisonDetail.class);
            q.setMaxResults(1);
            q.setParameter(1, id);
            return q.getSingleResult();

        } catch (Exception e) {

            return null;
        }
    }

    @Override
    public Date getDateInventaire(String idProduit, String empl) {
        try {

            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaQuery<Date> cq = cb.createQuery(Date.class);
            Root<TInventaireFamille> root = cq.from(TInventaireFamille.class);
            Join<TInventaireFamille, TInventaire> jp = root.join("lgINVENTAIREID", JoinType.INNER);
            Join<TInventaireFamille, TFamille> jf = root.join("lgFAMILLEID", JoinType.INNER);
            Predicate predicate = cb.conjunction();
            predicate = cb.and(predicate,
                    cb.equal(jp.get("lgUSERID").get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), empl));

            predicate = cb.and(predicate, cb.equal(jp.get(TInventaire_.strSTATUT), "is_Closed"));

            predicate = cb.and(predicate, cb.equal(jf.get(TFamille_.lgFAMILLEID), idProduit));
            cq.select(jp.get(TInventaire_.dtUPDATED)).orderBy(cb.desc(jp.get(TInventaire_.dtUPDATED)));

            cq.where(predicate);
            Query q = getEntityManager().createQuery(cq);

            q.setFirstResult(0);
            q.setMaxResults(1);
            return (Date) q.getSingleResult();

        } catch (Exception e) {
            // e.printStackTrace();
            return null;
        }
    }

    @Override
    public JSONObject produitConsomamation(TUser u, String query, String dtStart, String dtEnd, String id, int start,
            int limit) throws JSONException {
        List<VenteDetailsDTO> data = produitConsomamation(u, query, dtStart, dtEnd, id);
        return new JSONObject().put("total", data.size()).put("data", new JSONArray(data));
    }

    @Override
    public List<VenteDetailsDTO> produitConsomamation(TUser u, String query, String dtStart, String dtEnd, String id) {
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TPreenregistrementDetail> cq = cb.createQuery(TPreenregistrementDetail.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            cq.select(root).orderBy(cb.desc(
                    root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.dtUPDATED)));
            List<Predicate> predicates = new ArrayList<>();
            predicates.add(cb.equal(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEID), id));
            predicates.add(cb.equal(
                    root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.strSTATUT),
                    DateConverter.STATUT_IS_CLOSED));
            predicates.add(cb.isFalse(
                    root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.bISCANCEL)));
            predicates.add(cb.greaterThan(
                    root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.intPRICE), 0));
            Predicate btw = cb.between(
                    cb.function("DATE", Date.class,
                            root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                                    .get(TPreenregistrement_.dtUPDATED)),
                    java.sql.Date.valueOf(dtStart), java.sql.Date.valueOf(dtEnd));
            predicates.add(btw);
            predicates.add(cb.equal(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                    .get(TPreenregistrement_.lgUSERID).get(TUser_.lgEMPLACEMENTID), u.getLgEMPLACEMENTID()));
            if (!StringUtils.isEmpty(query)) {
                predicates.add(cb.or(
                        cb.like(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                                .get(TPreenregistrement_.strREF), query + "%"),
                        cb.like(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                                .get(TPreenregistrement_.strREFTICKET), query + "%")));
            }

            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TPreenregistrementDetail> typedQuery = getEntityManager().createQuery(cq);

            List<TPreenregistrementDetail> resultList = typedQuery.getResultList();
            return resultList.stream()
                    .map(x -> new VenteDetailsDTO().dateHeure(x.getLgPREENREGISTREMENTID().getDtUPDATED())
                            .operateur(x.getLgPREENREGISTREMENTID().getLgUSERCAISSIERID())
                            .strREF(x.getLgPREENREGISTREMENTID().getStrREF()).intQUANTITY(x.getIntQUANTITY())
                            .intPRICEUNITAIR(x.getIntPRICEUNITAIR()))
                    .collect(Collectors.toList());

        } catch (Exception e) {
            e.printStackTrace(System.err);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject cocherProduitAccounts(String query, String rayon, String filtre, String grossiste, TUser u,
            boolean coche, boolean simuler) {
        /*
         * « Cocher tout le resultat » (retours du 07/10) : TOUS les articles de la recherche courante, sur toutes les
         * pages, avec les memes criteres que la liste. Coche a l'ecran = bool_ACCOUNT a 0 (meme regle que la case d'une
         * ligne, voir updateProduitAccount). simuler : rend seulement le nombre concerne, pour la confirmation.
         */
        CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
        CriteriaQuery<String> cq = cb.createQuery(String.class);
        Root<TFamilleStock> root = cq.from(TFamilleStock.class);
        Join<TFamilleStock, TFamille> stock = root.join(TFamilleStock_.lgFAMILLEID, JoinType.INNER);
        cq.select(stock.get(TFamille_.lgFAMILLEID)).distinct(true);
        cq.where(
                cb.and(produitAccounts(cb, root, stock, query, rayon, filtre, grossiste, u).toArray(Predicate[]::new)));
        List<String> ids = getEntityManager().createQuery(cq).getResultList();
        if (simuler || ids.isEmpty()) {
            return new JSONObject().put("success", true).put("nombre", ids.size());
        }
        // retours du 23/11 : une ligne de journal par article change
        List<rest.service.impl.journal.TraceLot.Colonne> suivies = rest.service.impl.journal.TraceLot
                .colonnes(rest.service.impl.journal.TraceLot.RETENU);
        java.util.Map<String, rest.service.impl.journal.TraceLot.Photo> avant = rest.service.impl.journal.TraceLot
                .lire(getEntityManager(), ids, suivies);
        int n = 0;
        for (int i = 0; i < ids.size(); i += 500) {
            n += getEntityManager()
                    .createNativeQuery("UPDATE t_famille SET bool_ACCOUNT = ?1 WHERE lg_FAMILLE_ID IN ?2")
                    .setParameter(1, coche ? 0 : 1).setParameter(2, ids.subList(i, Math.min(ids.size(), i + 500)))
                    .executeUpdate();
        }
        rest.service.impl.journal.TraceLot.ecrire(getEntityManager(), u, "Gestion des articles", avant,
                rest.service.impl.journal.TraceLot.lire(getEntityManager(), ids, suivies));
        return new JSONObject().put("success", true).put("nombre", n);
    }

    // ----------------- Ordonnancier : produits ordonnancier / sensibles (cas 3 du 03/11/2026) -----------------

    private static boolean champSensible(String champ) {
        return "sensible".equalsIgnoreCase(champ);
    }

    private static String libelleChamp(String champ) {
        return champSensible(champ) ? "sensible" : "ordonnancier";
    }

    /** Les criteres communs a la liste et au lot : articles actifs de l'emplacement, recherche, rayon, filtre coche. */
    private List<Predicate> produitsOrdonnancier(CriteriaBuilder cb, Root<TFamilleStock> root,
            Join<TFamilleStock, TFamille> famille, String query, String rayon, String filtre, String champ, TUser u) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.equal(root.get(TFamilleStock_.lgEMPLACEMENTID), u.getLgEMPLACEMENTID()));
        predicates.add(cb.equal(famille.get(TFamille_.strSTATUT), DateConverter.STATUT_ENABLE));
        predicates.add(cb.equal(root.get(TFamilleStock_.strSTATUT), DateConverter.STATUT_ENABLE));
        if (StringUtils.isNotBlank(query)) {
            String q = query.trim() + "%";
            predicates
                    .add(cb.or(cb.like(famille.get(TFamille_.intCIP), q), cb.like(famille.get(TFamille_.strNAME), q)));
        }
        if (StringUtils.isNotBlank(rayon) && !"ALL".equals(rayon)) {
            predicates.add(cb.equal(famille.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID), rayon));
        }
        javax.persistence.criteria.Path<Boolean> coche = champSensible(champ) ? famille.get(TFamille_.sensible)
                : famille.get(TFamille_.scheduled);
        if ("coches".equalsIgnoreCase(filtre)) {
            predicates.add(cb.isTrue(coche));
        } else if ("noncoches".equalsIgnoreCase(filtre)) {
            predicates.add(cb.isFalse(coche));
        }
        return predicates;
    }

    @Override
    public JSONObject produitsOrdonnancier(String query, String rayon, String filtre, String champ, TUser u, int start,
            int limit) throws JSONException {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<javax.persistence.Tuple> cq = cb.createTupleQuery();
            Root<TFamilleStock> root = cq.from(TFamilleStock.class);
            Join<TFamilleStock, TFamille> f = root.join(TFamilleStock_.lgFAMILLEID, JoinType.INNER);
            cq.multiselect(f.get(TFamille_.lgFAMILLEID), f.get(TFamille_.intCIP), f.get(TFamille_.strNAME),
                    f.get(TFamille_.intPRICE), root.get(TFamilleStock_.intNUMBERAVAILABLE), f.get(TFamille_.scheduled),
                    f.get(TFamille_.intT), f.get(TFamille_.sensible)).orderBy(cb.asc(f.get(TFamille_.strNAME)));
            cq.where(cb
                    .and(produitsOrdonnancier(cb, root, f, query, rayon, filtre, champ, u).toArray(Predicate[]::new)));
            TypedQuery<javax.persistence.Tuple> tq = getEntityManager().createQuery(cq);
            tq.setFirstResult(start);
            tq.setMaxResults(limit);
            JSONArray data = new JSONArray();
            for (javax.persistence.Tuple t : tq.getResultList()) {
                data.put(new JSONObject().put("lgFAMILLEID", t.get(0)).put("intCIP", t.get(1)).put("strNAME", t.get(2))
                        .put("intPRICE", t.get(3) == null ? 0 : t.get(3)).put("stock", t.get(4) == null ? 0 : t.get(4))
                        .put("scheduled", Boolean.TRUE.equals(t.get(5)))
                        .put("intT", t.get(6) == null ? "" : String.valueOf(t.get(6)).trim())
                        .put("sensible", Boolean.TRUE.equals(t.get(7))));
            }
            CriteriaQuery<Long> cc = cb.createQuery(Long.class);
            Root<TFamilleStock> rc = cc.from(TFamilleStock.class);
            Join<TFamilleStock, TFamille> fc = rc.join(TFamilleStock_.lgFAMILLEID, JoinType.INNER);
            cc.select(cb.count(rc));
            cc.where(
                    cb.and(produitsOrdonnancier(cb, rc, fc, query, rayon, filtre, champ, u).toArray(Predicate[]::new)));
            Long total = getEntityManager().createQuery(cc).getSingleResult();
            return new JSONObject().put("success", true).put("total", total).put("data", data);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "produitsOrdonnancier", e);
            return new JSONObject().put("success", false).put("total", 0).put("data", new JSONArray());
        }
    }

    @Override
    public boolean cocherProduitOrdonnancier(String id, String champ, boolean valeur, TUser u) {
        TFamille famille = getEntityManager().find(TFamille.class, id);
        if (famille == null) {
            return false;
        }
        if (champSensible(champ)) {
            famille.setSensible(valeur);
        } else {
            famille.setScheduled(valeur);
        }
        getEntityManager().merge(famille);
        // Journal d'audit (Q3.5) : qui a coche quoi ; aucune donnee de patient.
        logService.updateItem(u, id,
                "Produit " + StringUtils.defaultString(famille.getIntCIP()) + " "
                        + StringUtils.defaultString(famille.getStrNAME()) + (valeur ? " coché " : " décoché ")
                        + libelleChamp(champ),
                TypeLog.ORDONNANCIER_PRODUIT, famille);
        return true;
    }

    @Override
    public JSONObject cocherProduitsOrdonnancierLot(String query, String rayon, String filtre, String champ,
            boolean valeur, boolean simuler, TUser u) throws JSONException {
        CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
        CriteriaQuery<String> cq = cb.createQuery(String.class);
        Root<TFamilleStock> root = cq.from(TFamilleStock.class);
        Join<TFamilleStock, TFamille> f = root.join(TFamilleStock_.lgFAMILLEID, JoinType.INNER);
        cq.select(f.get(TFamille_.lgFAMILLEID)).distinct(true);
        cq.where(cb.and(produitsOrdonnancier(cb, root, f, query, rayon, filtre, champ, u).toArray(Predicate[]::new)));
        List<String> ids = getEntityManager().createQuery(cq).getResultList();
        if (simuler || ids.isEmpty()) {
            return new JSONObject().put("success", true).put("nombre", ids.size());
        }
        String colonne = champSensible(champ) ? "is_sensible" : "is_scheduled";
        // retours du 23/11 : une ligne de journal par article change, en plus de la ligne du lot
        List<rest.service.impl.journal.TraceLot.Colonne> suivies = rest.service.impl.journal.TraceLot
                .colonnes(champSensible(champ) ? rest.service.impl.journal.TraceLot.SENSIBLE
                        : rest.service.impl.journal.TraceLot.ORDONNANCIER);
        java.util.Map<String, rest.service.impl.journal.TraceLot.Photo> avant = rest.service.impl.journal.TraceLot
                .lire(getEntityManager(), ids, suivies);
        int n = 0;
        for (int i = 0; i < ids.size(); i += 500) {
            n += getEntityManager()
                    .createNativeQuery("UPDATE t_famille SET " + colonne + " = ?1 WHERE lg_FAMILLE_ID IN ?2")
                    .setParameter(1, valeur ? 1 : 0).setParameter(2, ids.subList(i, Math.min(ids.size(), i + 500)))
                    .executeUpdate();
        }
        logService.updateItem(u, "lot",
                n + " produit(s) " + (valeur ? "coché(s) " : "décoché(s) ") + libelleChamp(champ)
                        + " en lot (recherche « " + StringUtils.defaultString(query).trim() + " », filtre "
                        + StringUtils.defaultString(filtre, "tous") + ")",
                TypeLog.ORDONNANCIER_PRODUIT, new TFamille());
        rest.service.impl.journal.TraceLot.ecrire(getEntityManager(), u, "Ordonnancier", avant,
                rest.service.impl.journal.TraceLot.lire(getEntityManager(), ids, suivies));
        return new JSONObject().put("success", true).put("nombre", n);
    }

    @Override
    public boolean updateProduitAccount(String id, boolean account) {
        TFamille famille = getEntityManager().find(TFamille.class, id);
        famille.setBoolACCOUNT(!account);
        getEntityManager().merge(famille);
        return true;
    }

    @Override
    public JSONObject saisiePerimes(String query, String dtStart, String dtEnd, TUser u, String codeFamile,
            String codeRayon, String codeGrossiste, int start, int limit) throws JSONException {
        long count = saisiePerimes(query, dtStart, dtEnd, codeFamile, codeRayon, codeGrossiste);
        if (count == 0) {
            return new JSONObject().put("total", 0).put("data", new JSONArray());
        }
        List<VenteDetailsDTO> data = saisiePerimes(query, dtStart, dtEnd, codeFamile, codeRayon, codeGrossiste, null,
                start, limit, false);

        return new JSONObject().put("total", count).put("data", new JSONArray(data));

    }

    private List<Predicate> saisiePerimesPredicat(CriteriaBuilder cb, Root<TWarehouse> root,
            Join<TWarehouse, TFamille> fa, String query, String dtStart, String dtEnd, String codeFamille,
            String codeRayon, String codeGrossiste) {
        List<Predicate> predicates = new ArrayList<>();
        LocalDate toDay = LocalDate.now();
        LocalDate dayEnd = toDay;
        predicates.add(cb.equal(root.get(TWarehouse_.strSTATUT), Constant.STATUT_DELETE));
        if (!StringUtils.isEmpty(query)) {
            /*
             * audit du 24/12 : comme avant, le texte ou qu'il soit, grossiste compris (un article peut ne pas en avoir)
             */
            String contient = "%" + query + "%";
            predicates.add(cb.or(cb.like(fa.get(TFamille_.intCIP), contient),
                    cb.like(fa.get(TFamille_.strNAME), contient), cb.like(root.get(TWarehouse_.intNUMLOT), contient),
                    cb.like(fa.join(TFamille_.lgGROSSISTEID, JoinType.LEFT).get(TGrossiste_.strLIBELLE), contient)));
        }
        if (util.FiltreListe.actif(codeFamille)) {
            predicates.add(util.FiltreListe.predicat(
                    fa.get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.lgFAMILLEARTICLEID), codeFamille));
        }
        if (util.FiltreListe.actif(codeRayon)) {
            predicates.add(util.FiltreListe.predicat(fa.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID),
                    codeRayon));
        }
        if (util.FiltreListe.actif(codeGrossiste)) {
            predicates.add(util.FiltreListe.predicat(fa.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID),
                    codeGrossiste));

        }
        try {
            toDay = LocalDate.parse(dtStart);
        } catch (Exception e) {
        }
        try {
            dayEnd = LocalDate.parse(dtEnd);
        } catch (Exception e) {
        }
        predicates.add(cb.or(
                cb.between(cb.function("DATE", Date.class, root.get(TWarehouse_.dtCREATED)),
                        java.sql.Date.valueOf(toDay), java.sql.Date.valueOf(dayEnd)),
                cb.between(cb.function("DATE", Date.class, root.get(TWarehouse_.dtPEREMPTION)),
                        java.sql.Date.valueOf(toDay), java.sql.Date.valueOf(dayEnd))));

        return predicates;
    }

    @Override
    public List<VenteDetailsDTO> saisiePerimes(String query, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste, Integer grouby, int start, int limit, boolean all) {
        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<TWarehouse> cq = cb.createQuery(TWarehouse.class);
            Root<TWarehouse> root = cq.from(TWarehouse.class);
            Join<TWarehouse, TFamille> fa = root.join(TWarehouse_.lgFAMILLEID, JoinType.INNER);
            // List<Predicate> predicates = saisiePerimesPredicat(cb, root, fa, query, dtStart, dtEnd, codeFamile,
            // codeRayon, codeGrossiste);
            List<Predicate> predicates = saisiePerimesPredicat(cb, root, fa, query, dtStart, dtEnd, codeFamile,
                    codeRayon, codeGrossiste);
            cq.select(root).orderBy(cb.desc(root.get(TWarehouse_.dtCREATED)));

            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TWarehouse> q = getEntityManager().createQuery(cq);
            if (!all) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
            }

            return q.getResultList().stream().map(x -> new VenteDetailsDTO(x, grouby)).collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "saisiePerimes", e);
            return Collections.emptyList();
        }
    }

    private long saisiePerimes(String query, String dtStart, String dtEnd, String codeFamile, String codeRayon,
            String codeGrossiste) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TWarehouse> root = cq.from(TWarehouse.class);
            Join<TWarehouse, TFamille> fa = root.join(TWarehouse_.lgFAMILLEID, JoinType.INNER);
            List<Predicate> predicates = saisiePerimesPredicat(cb, root, fa, query, dtStart, dtEnd, codeFamile,
                    codeRayon, codeGrossiste);
            cq.select(cb.count(root));
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            return (Long) q.getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "saisiePerimes", e);
            return 0;
        }
    }

    private List<VenteDetailsDTO> saisiePerimesAll(String query, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste) {

        // all = true, start/limit = 0 ignorés
        return saisiePerimes(query, dtStart, dtEnd, codeFamile, codeRayon, codeGrossiste, null, 0, 0, true);
    }

    @Override
    public void addLot(AddLot addLot) {
        lotService.addLot(addLot);
    }

    @Override
    public JSONObject lotsDuProduit(String produitId) {
        CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
        CriteriaQuery<commonTasks.dto.LotDTO> cq = cb.createQuery(commonTasks.dto.LotDTO.class);
        Root<TLot> root = cq.from(TLot.class);
        Join<TLot, TFamille> joinLot = root.join(TLot_.lgFAMILLEID);
        Join<TFamille, TFamillearticle> joinFa = joinLot.join(TFamille_.lgFAMILLEARTICLEID,
                javax.persistence.criteria.JoinType.LEFT);
        Join<TFamille, TGrossiste> joinFaG = joinLot.join(TFamille_.lgGROSSISTEID,
                javax.persistence.criteria.JoinType.LEFT);
        Join<TFamille, TZoneGeographique> joinFaz = joinLot.join(TFamille_.lgZONEGEOID,
                javax.persistence.criteria.JoinType.LEFT);
        cq.select(cb.construct(commonTasks.dto.LotDTO.class, root.get(TLot_.lgLOTID), joinLot.get(TFamille_.intCIP),
                cb.coalesce(joinFa.get(TFamillearticle_.strLIBELLE), "(sans famille)"),
                cb.coalesce(joinFaz.get(TZoneGeographique_.strLIBELLEE), "(sans rayon)"),
                joinLot.get(TFamille_.strNAME), root.get(TLot_.intNUMLOT), root.get(TLot_.dtPEREMPTION),
                cb.coalesce(joinFaG.get(TGrossiste_.strLIBELLE), "(sans grossiste)"), root.get(TLot_.intNUMBER),
                cb.prod(root.get(TLot_.intNUMBER), joinLot.get(TFamille_.intPAF)),
                cb.prod(root.get(TLot_.intNUMBER), joinLot.get(TFamille_.intPRICE)), root.get(TLot_.currentStock)))
                .where(cb.equal(joinLot.get(TFamille_.lgFAMILLEID), produitId),
                        cb.isNotNull(root.get(TLot_.dtPEREMPTION)), cb.isNotNull(root.get(TLot_.intNUMLOT)),
                        cb.greaterThan(root.get(TLot_.currentStock), 0))
                .orderBy(cb.asc(root.get(TLot_.dtPEREMPTION)), cb.asc(root.get(TLot_.dtCREATED)));
        List<commonTasks.dto.LotDTO> data;
        OrdreLectureVentes.activerLots();
        try {
            data = getEntityManager().createQuery(cq).getResultList();
        } finally {
            OrdreLectureVentes.desactiverLots();
        }
        return new JSONObject().put("total", data.size()).put("data", new JSONArray(data));
    }

    @Override
    public void updateProduitLiteInfo(UpdateProduit updateProduit) {
        updateProduitLiteInfo(updateProduit, null);
    }

    @Override
    public String refusLiteInfo(UpdateProduit updateProduit) {
        if (produitLiteInfo(updateProduit) == null) {
            return PRODUIT_INCONNU;
        }
        if (StringUtils.isNotBlank(updateProduit.getRayonId()) && zoneLiteInfo(updateProduit) == null) {
            return EMPLACEMENT_INCONNU;
        }
        return null;
    }

    /** Demande 84 : produit vise, null s'il n'existe pas (id absent : jamais em.find(null), qui leve une erreur). */
    private TFamille produitLiteInfo(UpdateProduit updateProduit) {
        return updateProduit == null || StringUtils.isBlank(updateProduit.getId()) ? null
                : em.find(TFamille.class, updateProduit.getId());
    }

    /**
     * Demande 84 : zone geographique demandee, null si aucune ne porte exactement cet identifiant (ALL compris).
     * MariaDB ignore les espaces finaux et la casse en comparaison (« 1 » et « 1␣ » se valent), et l'entite rendue par
     * em.find porte alors l'identifiant demande (constate sous Payara le 18/12) : l'existence est donc verifiee par une
     * comparaison binaire, a l'octet pres.
     */
    private TZoneGeographique zoneLiteInfo(UpdateProduit updateProduit) {
        String id = updateProduit.getRayonId();
        java.util.List<?> exact = em
                .createNativeQuery("SELECT z.lg_ZONE_GEO_ID FROM t_zone_geographique z WHERE z.lg_ZONE_GEO_ID = ?1"
                        + " AND BINARY z.lg_ZONE_GEO_ID = BINARY ?2")
                .setParameter(1, id).setParameter(2, id).getResultList();
        return exact.isEmpty() ? null : em.find(TZoneGeographique.class, id);
    }

    @Override
    public String updateProduitLiteInfo(UpdateProduit updateProduit, TUser user) {
        /* demande 84 : tout est verifie avant la premiere ecriture (rien d'ecrit, aucune trace sur un refus) */
        TFamille famille = produitLiteInfo(updateProduit);
        if (famille == null) {
            return PRODUIT_INCONNU;
        }
        TZoneGeographique geographique = null;
        /* rayonId absent, vide ou blanc : emplacement inchange */
        if (StringUtils.isNotBlank(updateProduit.getRayonId())) {
            geographique = zoneLiteInfo(updateProduit);
            if (geographique == null) {
                return EMPLACEMENT_INCONNU;
            }
        }
        java.util.Map<String, String> avant = rest.service.impl.journal.ModificationFiche.photo(famille);
        if (StringUtils.isNotEmpty(updateProduit.getCodeEanFabriquant())) {
            famille.setCodeEanFabriquant(updateProduit.getCodeEanFabriquant());
        }
        if (geographique != null) {
            famille.setLgZONEGEOID(geographique);
        }
        // Code Geo article (localisation fine - socle ABC Lot 0).
        // != null : une chaine vide permet d'effacer la valeur existante.
        /*
         * plan du 29/11, point 6 : un code deja porte par un autre produit n'est pas enregistre (controle de l'ecran
         * contourne ou deux postes en meme temps)
         */
        if (updateProduit.getCodeGeoArticle() != null && conflitCodeGeo(famille.getLgFAMILLEID(), COLONNE_GEO_RAYON,
                updateProduit.getCodeGeoArticle()) == null) {
            famille.setStrCODEGEOARTICLE(updateProduit.getCodeGeoArticle().trim());
        }
        /* Plan d'octobre (6) : code geo de la reserve et colisage, memes regles (null = inchange). */
        if (updateProduit.getCodeGeoReserve() != null && conflitCodeGeo(famille.getLgFAMILLEID(), COLONNE_GEO_RESERVE,
                updateProduit.getCodeGeoReserve()) == null) {
            String r = updateProduit.getCodeGeoReserve().trim();
            famille.setStrCODEGEOARTICLERESERVE(r.isEmpty() ? null : StringUtils.left(r, 50));
        }
        if (updateProduit.getColisage() != null) {
            famille.setIntCOLISAGE(updateProduit.getColisage() > 0 ? updateProduit.getColisage() : null);
        }
        em.merge(famille);
        java.util.List<rest.service.impl.achats.ModificationBl.Champ> champs = rest.service.impl.journal.ModificationFiche
                .ecarts(avant, rest.service.impl.journal.ModificationFiche.photo(famille));
        if (user != null && !champs.isEmpty()) {
            logService.journaliser(user, famille.getLgFAMILLEID(),
                    rest.service.impl.journal.ModificationFiche.description(famille.getIntCIP(), famille.getStrNAME(),
                            user.getStrFIRSTNAME() + " " + user.getStrLASTNAME(), champs),
                    TypeLog.MODIFICATION_FICHE_PRODUIT, famille,
                    rest.service.impl.achats.ModificationBl.detail(champs));
        }
        return null;
    }

    /** Plan du 29/11, point 6 : colonnes controlees (liste fermee : jamais de nom de colonne venu de l'ecran). */
    static final String COLONNE_GEO_RAYON = "str_CODE_GEO_ARTICLE";
    static final String COLONNE_GEO_RESERVE = "str_CODE_GEO_ARTICLE_RESERVE";

    /** Plan du 29/11, point 6 : « Code géo rayon « A12 » déjà utilisé par 1234567 DOLIPRANE 1000 ». */
    static String messageConflit(String colonne, String code, java.util.List<Object[]> autres) {
        if (autres == null || autres.isEmpty()) {
            return null;
        }
        StringBuilder par = new StringBuilder();
        for (Object[] a : autres) {
            if (par.length() > 0) {
                par.append(", ");
            }
            par.append(StringUtils.trimToEmpty(a[0] == null ? "" : String.valueOf(a[0]))).append(' ')
                    .append(StringUtils.trimToEmpty(a[1] == null ? "" : String.valueOf(a[1])));
        }
        return (COLONNE_GEO_RESERVE.equals(colonne) ? "Code géo réserve" : "Code géo rayon") + " « " + code.trim()
                + " » déjà utilisé par " + par.toString().trim();
    }

    /**
     * Plan du 29/11, point 6 : message si le code est deja porte par un autre produit actif ; null sinon. Comparaison
     * sans tenir compte de la casse ni des espaces autour. Code vide ou identique a celui du produit : jamais refuse
     * (les doublons anciens ne bloquent pas l'enregistrement des autres champs). Un produit deconditionne (detail) est
     * range avec son produit parent : il en reprend les codes, et n'entre pas dans le controle (comme dans la liste des
     * produits par code geo).
     */
    String conflitCodeGeo(String produitId, String colonne, String code) {
        if (!COLONNE_GEO_RAYON.equals(colonne) && !COLONNE_GEO_RESERVE.equals(colonne)) {
            throw new IllegalArgumentException(colonne);
        }
        String c = StringUtils.trimToEmpty(code);
        if (c.isEmpty()) {
            return null;
        }
        if (StringUtils.isNotBlank(produitId)) {
            TFamille actuel = em.find(TFamille.class, produitId);
            String porte = actuel == null ? null : (COLONNE_GEO_RAYON.equals(colonne) ? actuel.getStrCODEGEOARTICLE()
                    : actuel.getStrCODEGEOARTICLERESERVE());
            if (porte != null && porte.trim().equalsIgnoreCase(c)) {
                return null;
            }
            if (actuel != null && actuel.getBoolDECONDITIONNE() != null && actuel.getBoolDECONDITIONNE() == 1) {
                return null;
            }
        }
        @SuppressWarnings("unchecked")
        java.util.List<Object[]> autres = em
                .createNativeQuery("SELECT f.int_CIP, f.str_NAME FROM t_famille f WHERE f.str_STATUT = 'enable'"
                        + " AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND UPPER(TRIM(f." + colonne
                        + ")) = UPPER(?1) AND f.lg_FAMILLE_ID <> ?2" + " ORDER BY f.str_NAME LIMIT 3")
                .setParameter(1, c).setParameter(2, StringUtils.defaultString(produitId)).getResultList();
        return messageConflit(colonne, c, autres);
    }

    @Override
    public JSONObject controlerCodesGeo(String produitId, String codeGeo, String codeGeoReserve) {
        JSONArray conflits = new JSONArray();
        String rayon = codeGeo == null ? null : conflitCodeGeo(produitId, COLONNE_GEO_RAYON, codeGeo);
        if (rayon != null) {
            conflits.put(new JSONObject().put("champ", "str_CODE_GEO_ARTICLE").put("code", codeGeo.trim()).put("msg",
                    rayon));
        }
        String reserve = codeGeoReserve == null ? null : conflitCodeGeo(produitId, COLONNE_GEO_RESERVE, codeGeoReserve);
        if (reserve != null) {
            conflits.put(new JSONObject().put("champ", "str_CODE_GEO_ARTICLE_RESERVE")
                    .put("code", codeGeoReserve.trim()).put("msg", reserve));
        }
        return new JSONObject().put("success", conflits.length() == 0).put("conflits", conflits).put("msg",
                conflits.length() == 0 ? "" : conflits.getJSONObject(0).getString("msg"));
    }

    // ----------------------- MAJ SEUIL groupee (Q1/Q2 par produit) -----------------------

    /** Construit la clause WHERE (famille, emplacement, classe ABC + recherche) commune liste/ids. */
    private String majSeuilWhere(String codeFamille, String zoneGeoId, String search, String classeAbcId) {
        StringBuilder w = new StringBuilder(" WHERE f.str_STATUT='enable' ");
        if (StringUtils.isNotBlank(codeFamille)) {
            w.append(" AND f.lg_FAMILLEARTICLE_ID = :fam ");
        }
        if (StringUtils.isNotBlank(zoneGeoId)) {
            w.append(" AND f.lg_ZONE_GEO_ID = :zone ");
        }
        if (StringUtils.isNotBlank(classeAbcId)) {
            w.append(" AND f.lg_CLASSE_ABC_ID = :classeAbc ");
        }
        if (StringUtils.isNotBlank(search)) {
            w.append(" AND (f.int_CIP LIKE :s OR f.str_NAME LIKE :s) ");
        }
        return w.toString();
    }

    private void majSeuilParams(Query q, String codeFamille, String zoneGeoId, String search, String classeAbcId) {
        if (StringUtils.isNotBlank(codeFamille)) {
            q.setParameter("fam", codeFamille);
        }
        if (StringUtils.isNotBlank(zoneGeoId)) {
            q.setParameter("zone", zoneGeoId);
        }
        if (StringUtils.isNotBlank(classeAbcId)) {
            q.setParameter("classeAbc", classeAbcId);
        }
        if (StringUtils.isNotBlank(search)) {
            q.setParameter("s", "%" + search.trim() + "%");
        }
    }

    @Override
    public JSONObject majSeuilList(String codeFamille, String zoneGeoId, String search, String classeAbcId, int start,
            int limit) {
        JSONObject data = new JSONObject();
        JSONArray arr = new JSONArray();
        try {
            String where = majSeuilWhere(codeFamille, zoneGeoId, search, classeAbcId);
            Query q = em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, "
                    + "f.int_Q1_SEUIL_REAPPRO, f.int_Q2_QTE_REAPPRO FROM t_famille f " + where
                    + " ORDER BY f.str_NAME ASC");
            majSeuilParams(q, codeFamille, zoneGeoId, search, classeAbcId);
            if (limit > 0) {
                q.setFirstResult(Math.max(0, start));
                q.setMaxResults(limit);
            }
            for (Object[] r : (List<Object[]>) q.getResultList()) {
                arr.put(new JSONObject().put("lg_FAMILLE_ID", r[0] != null ? r[0].toString() : "")
                        .put("int_CIP", r[1] != null ? r[1] : "").put("str_NAME", r[2] != null ? r[2] : "")
                        .put("int_Q1_SEUIL_REAPPRO", r[3] != null ? r[3] : "")
                        .put("int_Q2_QTE_REAPPRO", r[4] != null ? r[4] : ""));
            }
            Query qc = em.createNativeQuery("SELECT COUNT(*) FROM t_famille f " + where);
            majSeuilParams(qc, codeFamille, zoneGeoId, search, classeAbcId);
            long total = ((Number) qc.getSingleResult()).longValue();
            data.put("total", total).put("data", arr);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "majSeuilList", e);
            data.put("total", 0).put("data", arr);
        }
        return data;
    }

    @Override
    public JSONObject majSeuilApply(String mode, String codeFamille, String zoneGeoId, String search,
            String classeAbcId, List<String> ids, List<String> uncheckedIds, Integer q1, Integer q2) {
        return majSeuilApply(mode, codeFamille, zoneGeoId, search, classeAbcId, ids, uncheckedIds, q1, q2, null);
    }

    @Override
    public JSONObject majSeuilApply(String mode, String codeFamille, String zoneGeoId, String search,
            String classeAbcId, List<String> ids, List<String> uncheckedIds, Integer q1, Integer q2, TUser u) {
        JSONObject res = new JSONObject();
        try {
            List<String> targets;
            if ("ALL".equalsIgnoreCase(mode)) {
                String where = majSeuilWhere(codeFamille, zoneGeoId, search, classeAbcId);
                Query q = em.createNativeQuery("SELECT f.lg_FAMILLE_ID FROM t_famille f " + where);
                majSeuilParams(q, codeFamille, zoneGeoId, search, classeAbcId);
                targets = new java.util.ArrayList<>();
                for (Object o : q.getResultList()) {
                    if (o != null) {
                        targets.add(o.toString());
                    }
                }
                if (uncheckedIds != null && !uncheckedIds.isEmpty()) {
                    targets.removeAll(uncheckedIds);
                }
            } else {
                targets = (ids != null) ? new java.util.ArrayList<>(ids) : new java.util.ArrayList<>();
            }
            // retours du 23/11 : valeurs d'avant, pour la trace de chaque article change
            List<rest.service.impl.journal.TraceLot.Colonne> suivies = rest.service.impl.journal.TraceLot
                    .colonnes(rest.service.impl.journal.TraceLot.Q1, rest.service.impl.journal.TraceLot.Q2);
            java.util.Map<String, rest.service.impl.journal.TraceLot.Photo> avant = u == null ? null
                    : rest.service.impl.journal.TraceLot.lire(em, targets, suivies);
            int count = 0;
            int chunk = 1000;
            for (int i = 0; i < targets.size(); i += chunk) {
                List<String> sub = targets.subList(i, Math.min(targets.size(), i + chunk));
                if (sub.isEmpty()) {
                    continue;
                }
                count += em
                        .createQuery("UPDATE TFamille f SET f.intQ1SEUILREAPPRO = :q1, "
                                + "f.intQ2QTEREAPPRO = :q2 WHERE f.lgFAMILLEID IN :ids")
                        .setParameter("q1", q1).setParameter("q2", q2).setParameter("ids", sub).executeUpdate();
            }
            if (avant != null) {
                res.put("traces", rest.service.impl.journal.TraceLot.ecrire(em, u, "MAJ seuil", avant,
                        rest.service.impl.journal.TraceLot.lire(em, targets, suivies)));
            }
            res.put("success", true).put("count", count);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "majSeuilApply", e);
            res.put("success", false).put("count", 0);
        }
        return res;
    }

    // ----------------------- MAJ SELECTIVE (une donnee, plusieurs produits) -----------------------

    /** Champs modifiables par la MAJ selective. Une seule operation a la fois : l'ecran n'en propose qu'un. */
    private static final String CHAMP_GROSSISTE = "GROSSISTE";
    private static final String CHAMP_FAMILLE = "FAMILLE";
    private static final String CHAMP_TVA = "TVA";
    private static final String CHAMP_CODE_REMISE = "CODE_REMISE";
    private static final String CHAMP_CODE_TABLEAU = "CODE_TABLEAU";
    private static final String CHAMP_LABORATOIRE = "LABORATOIRE";
    private static final String CHAMP_GAMME = "GAMME";
    /** Deux reglages oui / non, transmis « 1 » ou « 0 » : une chaine vide serait refusee en amont. */
    private static final String CHAMP_ORDONNANCIER = "ORDONNANCIER";
    private static final String CHAMP_REMISE = "REMISE";

    /**
     * Les combos « Tous » des services communs renvoient la valeur ALL - ou, pour les laboratoires et les gammes, un
     * simple espace. Dans les deux cas c'est l'absence de filtre, pas un identifiant : la confondre avec un identifiant
     * reel ne ramenerait aucune ligne, et l'utilisateur croirait le fichier vide.
     */
    static boolean filtreActif(String valeur) {
        return StringUtils.isNotBlank(valeur) && !"ALL".equalsIgnoreCase(valeur.trim());
    }

    private String majSelectiveWhere(String zoneGeoId, String codeFamille, String codeTableau, String codeTvaId,
            String codeRemise, String laboratoireId, String gammeId, String search) {
        StringBuilder w = new StringBuilder(" WHERE f.str_STATUT='enable' ");
        if (filtreActif(laboratoireId)) {
            w.append(" AND f.laboratoire_id = :labo ");
        }
        if (filtreActif(gammeId)) {
            w.append(" AND f.gamme_id = :gamme ");
        }
        if (filtreActif(zoneGeoId)) {
            w.append(" AND f.lg_ZONE_GEO_ID = :zone ");
        }
        if (filtreActif(codeFamille)) {
            w.append(" AND f.lg_FAMILLEARTICLE_ID = :fam ");
        }
        if (filtreActif(codeTableau)) {
            w.append(" AND f.int_T = :tableau ");
        }
        if (filtreActif(codeTvaId)) {
            w.append(" AND f.lg_CODE_TVA_ID = :tva ");
        }
        // Le code remise est vide sur une grande partie du fichier : « (vide) » doit rester selectionnable.
        if (filtreActif(codeRemise)) {
            w.append("VIDE".equalsIgnoreCase(codeRemise.trim())
                    ? " AND (f.str_CODE_REMISE IS NULL OR f.str_CODE_REMISE = '') "
                    : " AND f.str_CODE_REMISE = :remise ");
        }
        if (StringUtils.isNotBlank(search)) {
            w.append(" AND (f.int_CIP LIKE :s OR f.str_NAME LIKE :s) ");
        }
        return w.toString();
    }

    private void majSelectiveParams(Query q, String zoneGeoId, String codeFamille, String codeTableau, String codeTvaId,
            String codeRemise, String laboratoireId, String gammeId, String search) {
        if (filtreActif(laboratoireId)) {
            q.setParameter("labo", laboratoireId);
        }
        if (filtreActif(gammeId)) {
            q.setParameter("gamme", gammeId);
        }
        if (filtreActif(zoneGeoId)) {
            q.setParameter("zone", zoneGeoId);
        }
        if (filtreActif(codeFamille)) {
            q.setParameter("fam", codeFamille);
        }
        if (filtreActif(codeTableau)) {
            q.setParameter("tableau", codeTableau);
        }
        if (filtreActif(codeTvaId)) {
            q.setParameter("tva", codeTvaId);
        }
        if (filtreActif(codeRemise) && !"VIDE".equalsIgnoreCase(codeRemise.trim())) {
            q.setParameter("remise", codeRemise.trim());
        }
        if (StringUtils.isNotBlank(search)) {
            q.setParameter("s", "%" + search.trim() + "%");
        }
    }

    private static String texteDe(Object valeur) {
        return valeur != null ? valeur.toString() : "";
    }

    @Override
    @SuppressWarnings("unchecked")
    public JSONObject majSelectiveList(String zoneGeoId, String codeFamille, String codeTableau, String codeTvaId,
            String codeRemise, String laboratoireId, String gammeId, String search, int start, int limit) {
        JSONObject data = new JSONObject();
        JSONArray arr = new JSONArray();
        try {
            String where = majSelectiveWhere(zoneGeoId, codeFamille, codeTableau, codeTvaId, codeRemise, laboratoireId,
                    gammeId, search);
            // Jointures externes : un article sans emplacement, sans famille ou sans grossiste doit rester
            // visible et modifiable - c'est meme souvent celui que l'on cherche a corriger.
            // Alias explicites : sans eux str_NAME (article et TVA) puis str_LIBELLE (famille et grossiste)
            // apparaissent deux fois, et la requete native est rejetee au lieu de rendre des lignes.
            Query q = em.createNativeQuery("SELECT f.lg_FAMILLE_ID AS id, f.int_CIP AS cip, f.str_NAME AS nom,"
                    + " z.str_LIBELLEE AS emplacement, fa.str_LIBELLE AS famille, t.str_NAME AS tva,"
                    + " f.str_CODE_REMISE AS remise, f.int_T AS tableau, g.str_LIBELLE AS grossiste,"
                    + " lab.libelle AS laboratoire, gam.libelle AS gamme" + " FROM t_famille f"
                    + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
                    + " LEFT JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID"
                    + " LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID"
                    + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID"
                    + " LEFT JOIN laboratoire lab ON lab.id = f.laboratoire_id"
                    + " LEFT JOIN gamme_produit gam ON gam.id = f.gamme_id" + where + " ORDER BY f.str_NAME ASC");
            majSelectiveParams(q, zoneGeoId, codeFamille, codeTableau, codeTvaId, codeRemise, laboratoireId, gammeId,
                    search);
            if (limit > 0) {
                q.setFirstResult(Math.max(0, start));
                q.setMaxResults(limit);
            }
            for (Object[] r : (List<Object[]>) q.getResultList()) {
                arr.put(new JSONObject().put("lg_FAMILLE_ID", texteDe(r[0])).put("int_CIP", texteDe(r[1]))
                        .put("str_NAME", texteDe(r[2])).put("emplacement", texteDe(r[3])).put("famille", texteDe(r[4]))
                        .put("tva", texteDe(r[5])).put("codeRemise", texteDe(r[6])).put("codeTableau", texteDe(r[7]))
                        .put("grossiste", texteDe(r[8])).put("laboratoire", texteDe(r[9]))
                        .put("gamme", texteDe(r[10])));
            }
            Query qc = em.createNativeQuery("SELECT COUNT(*) FROM t_famille f " + where);
            majSelectiveParams(qc, zoneGeoId, codeFamille, codeTableau, codeTvaId, codeRemise, laboratoireId, gammeId,
                    search);
            data.put("total", ((Number) qc.getSingleResult()).longValue()).put("data", arr);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "majSelectiveList", e);
            data.put("total", 0).put("data", arr);
        }
        return data;
    }

    @Override
    public JSONObject majSelectiveCodesTableau() {
        JSONObject data = new JSONObject();
        JSONArray arr = new JSONArray();
        try {
            List<?> valeurs = em.createNativeQuery("SELECT DISTINCT f.int_T FROM t_famille f"
                    + " WHERE f.str_STATUT='enable' AND f.int_T IS NOT NULL AND f.int_T <> ''"
                    + " ORDER BY f.int_T ASC").getResultList();
            for (Object valeur : valeurs) {
                String code = texteDe(valeur);
                arr.put(new JSONObject().put("id", code).put("libelle", code));
            }
            data.put("total", arr.length()).put("data", arr);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "majSelectiveCodesTableau", e);
            data.put("total", 0).put("data", arr);
        }
        return data;
    }

    /** Produits vises par l'operation : les coches, ou tout le filtre moins les exceptions decochees. */
    @SuppressWarnings("unchecked")
    private List<String> majSelectiveCibles(String mode, String zoneGeoId, String codeFamille, String codeTableau,
            String codeTvaId, String codeRemise, String laboratoireId, String gammeId, String search, List<String> ids,
            List<String> uncheckedIds) {
        if (!"ALL".equalsIgnoreCase(mode)) {
            return (ids != null) ? new java.util.ArrayList<>(ids) : new java.util.ArrayList<>();
        }
        String where = majSelectiveWhere(zoneGeoId, codeFamille, codeTableau, codeTvaId, codeRemise, laboratoireId,
                gammeId, search);
        Query q = em.createNativeQuery("SELECT f.lg_FAMILLE_ID FROM t_famille f " + where);
        majSelectiveParams(q, zoneGeoId, codeFamille, codeTableau, codeTvaId, codeRemise, laboratoireId, gammeId,
                search);
        List<String> cibles = new java.util.ArrayList<>();
        for (Object o : (List<Object>) q.getResultList()) {
            if (o != null) {
                cibles.add(o.toString());
            }
        }
        if (uncheckedIds != null && !uncheckedIds.isEmpty()) {
            cibles.removeAll(uncheckedIds);
        }
        return cibles;
    }

    @Override
    public JSONObject majSelectiveApply(String mode, String zoneGeoId, String codeFamille, String codeTableau,
            String codeTvaId, String codeRemise, String laboratoireId, String gammeId, String search, List<String> ids,
            List<String> uncheckedIds, String champ, String valeur) {
        return majSelectiveApply(mode, zoneGeoId, codeFamille, codeTableau, codeTvaId, codeRemise, laboratoireId,
                gammeId, search, ids, uncheckedIds, champ, valeur, null);
    }

    /** Colonne suivie par la trace pour chaque donnee de la MAJ selective. */
    private static rest.service.impl.journal.TraceLot.Colonne colonneSelective(String champ) {
        switch (champ) {
        case CHAMP_GROSSISTE:
            return rest.service.impl.journal.TraceLot.GROSSISTE;
        case CHAMP_FAMILLE:
            return rest.service.impl.journal.TraceLot.FAMILLE;
        case CHAMP_TVA:
            return rest.service.impl.journal.TraceLot.TVA;
        case CHAMP_CODE_REMISE:
            return rest.service.impl.journal.TraceLot.CODE_REMISE;
        case CHAMP_CODE_TABLEAU:
            return rest.service.impl.journal.TraceLot.TABLEAU;
        case CHAMP_LABORATOIRE:
            return rest.service.impl.journal.TraceLot.LABORATOIRE;
        case CHAMP_GAMME:
            return rest.service.impl.journal.TraceLot.GAMME;
        case CHAMP_ORDONNANCIER:
            return rest.service.impl.journal.TraceLot.ORDONNANCIER;
        default:
            return rest.service.impl.journal.TraceLot.REMISE;
        }
    }

    @Override
    public JSONObject majSelectiveApply(String mode, String zoneGeoId, String codeFamille, String codeTableau,
            String codeTvaId, String codeRemise, String laboratoireId, String gammeId, String search, List<String> ids,
            List<String> uncheckedIds, String champ, String valeur, TUser u) {
        JSONObject res = new JSONObject();
        try {
            String cible = StringUtils.trimToEmpty(champ).toUpperCase();
            String valeurSaisie = StringUtils.trimToEmpty(valeur);
            String jpql;
            Object valeurAffectee;
            /*
             * Les trois premiers champs referencent une autre table : on resout la reference AVANT d'ecrire quoi que ce
             * soit. Affecter un identifiant inexistant a des centaines d'articles d'un seul geste laisserait un fichier
             * articles casse, sans moyen simple de retrouver l'etat d'avant.
             */
            switch (cible) {
            case CHAMP_GROSSISTE:
                valeurAffectee = em.find(TGrossiste.class, valeurSaisie);
                jpql = "UPDATE TFamille f SET f.lgGROSSISTEID = :valeur WHERE f.lgFAMILLEID IN :ids";
                break;
            case CHAMP_FAMILLE:
                valeurAffectee = em.find(TFamillearticle.class, valeurSaisie);
                jpql = "UPDATE TFamille f SET f.lgFAMILLEARTICLEID = :valeur WHERE f.lgFAMILLEID IN :ids";
                break;
            case CHAMP_TVA:
                valeurAffectee = em.find(dal.TCodeTva.class, valeurSaisie);
                jpql = "UPDATE TFamille f SET f.lgCODETVAID = :valeur WHERE f.lgFAMILLEID IN :ids";
                break;
            case CHAMP_CODE_REMISE:
                valeurAffectee = valeurSaisie;
                jpql = "UPDATE TFamille f SET f.strCODEREMISE = :valeur WHERE f.lgFAMILLEID IN :ids";
                break;
            case CHAMP_CODE_TABLEAU:
                valeurAffectee = valeurSaisie;
                jpql = "UPDATE TFamille f SET f.intT = :valeur WHERE f.lgFAMILLEID IN :ids";
                break;
            case CHAMP_LABORATOIRE:
                valeurAffectee = em.find(dal.Laboratoire.class, valeurSaisie);
                jpql = "UPDATE TFamille f SET f.laboratoire = :valeur WHERE f.lgFAMILLEID IN :ids";
                break;
            case CHAMP_GAMME:
                valeurAffectee = em.find(dal.GammeProduit.class, valeurSaisie);
                jpql = "UPDATE TFamille f SET f.gamme = :valeur WHERE f.lgFAMILLEID IN :ids";
                break;
            case CHAMP_ORDONNANCIER:
                valeurAffectee = Boolean.valueOf("1".equals(valeurSaisie) || "true".equalsIgnoreCase(valeurSaisie));
                jpql = "UPDATE TFamille f SET f.scheduled = :valeur WHERE f.lgFAMILLEID IN :ids";
                break;
            case CHAMP_REMISE:
                valeurAffectee = Boolean.valueOf("1".equals(valeurSaisie) || "true".equalsIgnoreCase(valeurSaisie));
                jpql = "UPDATE TFamille f SET f.boolREMISE = :valeur WHERE f.lgFAMILLEID IN :ids";
                break;
            default:
                return res.put("success", false).put("count", 0).put("message",
                        "Donnée à mettre à jour inconnue : " + champ);
            }
            if (valeurAffectee == null) {
                return res.put("success", false).put("count", 0).put("message",
                        "La valeur choisie n'existe plus. Rafraîchissez la liste puis recommencez.");
            }
            List<String> cibles = majSelectiveCibles(mode, zoneGeoId, codeFamille, codeTableau, codeTvaId, codeRemise,
                    laboratoireId, gammeId, search, ids, uncheckedIds);
            if (cibles.isEmpty()) {
                return res.put("success", false).put("count", 0).put("message", "Aucun produit retenu.");
            }
            if (CHAMP_GROSSISTE.equals(cible)) {
                return majSelectiveGrossiste(valeurSaisie, cibles, u);
            }
            // retours du 23/11 : valeurs d'avant, pour la trace de chaque article change
            List<rest.service.impl.journal.TraceLot.Colonne> suivies = rest.service.impl.journal.TraceLot
                    .colonnes(colonneSelective(cible));
            java.util.Map<String, rest.service.impl.journal.TraceLot.Photo> avant = u == null ? null
                    : rest.service.impl.journal.TraceLot.lire(em, cibles, suivies);
            int count = 0;
            int chunk = 1000;
            for (int i = 0; i < cibles.size(); i += chunk) {
                List<String> sub = cibles.subList(i, Math.min(cibles.size(), i + chunk));
                count += em.createQuery(jpql).setParameter("valeur", valeurAffectee).setParameter("ids", sub)
                        .executeUpdate();
            }
            if (avant != null) {
                res.put("traces", rest.service.impl.journal.TraceLot.ecrire(em, u, "Mise à jour des articles", avant,
                        rest.service.impl.journal.TraceLot.lire(em, cibles, suivies)));
            }
            LOG.log(Level.INFO, "MAJ selective : {0} = {1} sur {2} produit(s)",
                    new Object[] { cible, valeurSaisie, count });
            res.put("success", true).put("count", count);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "majSelectiveApply", e);
            res.put("success", false).put("count", 0).put("message", "La mise à jour a échoué.");
        }
        return res;
    }

    /**
     * Plan du 03/12 : changer le grossiste principal sans fiche chez le nouveau grossiste laissait le produit hors de
     * la suggestion, de son export et de la commande. La MAJ selective passe donc par la meme bascule que l'onglet «
     * Mise a jour grossiste » : fiche gardee, reactivee ou creee avec le meme code, code deja pris chez lui = echec (le
     * produit garde son grossiste), produits detail avec leur parent, une trace par fiche changee.
     * <p>
     * count : produits demandes desormais chez ce grossiste (changes ou deja chez lui), comme avant ; les echecs sont
     * comptes a part et detailles dans le message.
     */
    private JSONObject majSelectiveGrossiste(String grossisteId, List<String> cibles, TUser u) {
        JSONObject b = miseAJourGrossiste.appliquer(grossisteId, false, null, cibles, null, u,
                "Mise à jour des articles");
        JSONObject res = new JSONObject();
        if (!b.optBoolean("success")) {
            return res.put("success", false).put("count", 0).put("message",
                    b.optString("msg", "La mise à jour a échoué."));
        }
        int echecs = b.optInt("echecs");
        res.put("success", true).put("count", b.optInt("demandes") - echecs).put("echecs", echecs)
                .put("fichesCreees", b.optInt("fichesCreees")).put("fichesReactivees", b.optInt("fichesReactivees"))
                .put("details", b.optInt("details")).put("traces", b.optInt("traces"));
        if (echecs > 0) {
            StringBuilder m = new StringBuilder(echecs + " produit(s) non modifié(s) :");
            JSONArray lignes = b.optJSONArray("lignes");
            int montres = 0;
            for (int i = 0; lignes != null && i < lignes.length(); i++) {
                JSONObject l = lignes.getJSONObject(i);
                if ("Échec".equals(l.optString("resultat")) && montres++ < 10) {
                    m.append('\n').append(l.optString("cip")).append(' ').append(l.optString("nom")).append(" : ")
                            .append(l.optString("detail"));
                }
            }
            if (echecs > 10) {
                m.append("\n…");
            }
            res.put("message", m.toString());
        }
        LOG.log(Level.INFO, "MAJ selective : GROSSISTE = {0} sur {1} produit(s), {2} echec(s)",
                new Object[] { grossisteId, cibles.size(), echecs });
        return res;
    }

    @Override
    public long produitPerimesCount(String query, int nbreMois, String dtStart, String dtEnd, String codeFamille,
            String codeRayon, String codeGrossiste) {
        return produitPerimesCount(query, nbreMois, dtStart, dtEnd, codeFamille, codeRayon, codeGrossiste,
                sessionHelperService.getCurrentUser().getLgEMPLACEMENTID());
    }

    private long produitPerimesCount(String query, int nbreMois, String dtStart, String dtEnd, String codeFamille,
            String codeRayon, String codeGrossiste, TEmplacement emp) {

        try {

            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TLot> root = cq.from(TLot.class);
            Join<TLot, TFamille> joinLot = root.join(TLot_.lgFAMILLEID);
            Join<TFamille, TFamilleStock> fa = joinLot.join(TFamille_.tFamilleStockCollection);
            Join<TFamille, TFamillearticle> joinFa = joinLot.join(TFamille_.lgFAMILLEARTICLEID,
                    javax.persistence.criteria.JoinType.LEFT);
            Join<TFamille, TGrossiste> joinFaG = joinLot.join(TFamille_.lgGROSSISTEID,
                    javax.persistence.criteria.JoinType.LEFT);
            Join<TFamille, TZoneGeographique> joinFaz = joinLot.join(TFamille_.lgZONEGEOID,
                    javax.persistence.criteria.JoinType.LEFT);

            cq.select(cb.count(root));
            List<Predicate> predicates = perimePredicat(cb, root, fa, joinLot, joinFa, joinFaG, joinFaz, query,
                    nbreMois, dtStart, dtEnd, codeFamille, codeRayon, codeGrossiste, emp);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            OrdreLectureVentes.activerLots();
            try {
                return (Long) q.getSingleResult();
            } finally {
                OrdreLectureVentes.desactiverLots();
            }

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0l;
        }

    }

    @Override
    public byte[] buildComparaisonExcel(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil,
            String codeFamile, String codeRayon, String codeGrossiste, int stock, int seuil) throws JSONException {

        List<ArticleDTO> datas = comparaisonPourExport(u, query, filtreStock, filtreSeuil, codeFamile, codeRayon,
                codeGrossiste, stock, seuil);

        if (datas.isEmpty()) {
            return new byte[0];
        }

        String title = "Comparaison stock du " + LocalDate.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));

        String[] headers = new String[] { "CIP", "Libellé", "Prix vente", "Prix achat", "Stock rayon", "Stock réserve",
                "Stock total", "Stock moyen", "Seuil réappro", "Rayon", "Famille", "Dernière vente" };

        try {
            return reportExcelExportService.createExcelReport(title, headers, datas, (row, dto) -> {
                int col = 0;
                row.createCell(col++).setCellValue(dto.getCode());
                row.createCell(col++).setCellValue(dto.getLibelle());
                row.createCell(col++).setCellValue(dto.getPrixVente());
                row.createCell(col++).setCellValue(dto.getPrixAchat());
                row.createCell(col++).setCellValue(dto.getStock());
                row.createCell(col++).setCellValue(dto.getStockReserve());
                row.createCell(col++).setCellValue(dto.getStockTotal());
                row.createCell(col++).setCellValue(dto.getStockMoyen());
                row.createCell(col++).setCellValue(dto.getSeuiRappro());
                row.createCell(col++).setCellValue(dto.getFilterLibelle());
                row.createCell(col++).setCellValue(dto.getFamilleLibelle());
                row.createCell(col++).setCellValue(dto.getLastDateVente() != null ? dto.getLastDateVente() : "");
            });
        } catch (IOException e) {
            LOG.log(Level.SEVERE, "buildComparaisonExcel error", e);
            return new byte[0];
        }
    }

    @Override
    public byte[] buildComparaisonCsv(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil,
            String codeFamile, String codeRayon, String codeGrossiste, int stock, int seuil) throws JSONException {

        List<ArticleDTO> datas = comparaisonPourExport(u, query, filtreStock, filtreSeuil, codeFamile, codeRayon,
                codeGrossiste, stock, seuil);

        if (datas.isEmpty()) {
            return new byte[0];
        }

        String title = "Comparaison stock du " + LocalDate.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));

        String[] headers = new String[] { "CIP", "Libellé", "Prix vente", "Prix achat", "Stock rayon", "Stock réserve",
                "Stock total", "Stock moyen", "Seuil réappro", "Rayon", "Famille", "Dernière vente" };

        try {
            byte[] raw = csvExportService.createCsvReport(title, headers, datas,
                    dto -> new String[] { dto.getCode(), dto.getLibelle(), String.valueOf(dto.getPrixVente()),
                            String.valueOf(dto.getPrixAchat()), String.valueOf(dto.getStock()),
                            String.valueOf(dto.getStockReserve()), String.valueOf(dto.getStockTotal()),
                            String.valueOf(dto.getStockMoyen()), String.valueOf(dto.getSeuiRappro()),
                            dto.getFilterLibelle(), dto.getFamilleLibelle(),
                            dto.getLastDateVente() != null ? dto.getLastDateVente() : "" });

            return csvExportService.addUtf8Bom(raw);
        } catch (IOException e) {
            LOG.log(Level.SEVERE, "buildComparaisonCsv error", e);
            return new byte[0];
        }
    }

    @Override
    public JSONObject createInventaireComparaison(TUser u, String query, MargeEnum filtreStock, MargeEnum filtreSeuil,
            String codeFamile, String codeRayon, String codeGrossiste, int stock, int seuil) throws JSONException {

        /* seuls les identifiants servent : aucune lecture article par article (journal du 15/10) */
        List<ArticleDTO> datas = comparaisonStock(u, query, filtreStock, filtreSeuil, codeFamile, codeRayon,
                codeGrossiste, stock, seuil, 0, 0, true, false);

        if (datas.isEmpty()) {
            return new JSONObject().put("count", 0);
        }

        java.util.Set<String> ids = datas.stream().map(ArticleDTO::getId).collect(Collectors.toSet());

        String title = "INVENTAIRE COMPARAISON STOCK DU "
                + LocalDate.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));

        int count = inventaireService.create(ids, title);

        return new JSONObject().put("count", count);
    }

    @Override
    public byte[] exportSaisiePerimesCsv(String query, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste) throws IOException {

        List<VenteDetailsDTO> data = saisiePerimesAll(query, dtStart, dtEnd, codeFamile, codeRayon, codeGrossiste);

        LocalDate d1 = null;
        LocalDate d2 = null;
        try {
            d1 = LocalDate.parse(dtStart);
        } catch (Exception e) {
        }
        try {
            d2 = LocalDate.parse(dtEnd);
        } catch (Exception e) {
        }

        String periode;
        if (d1 != null && d2 != null) {
            periode = "du " + d1.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + " au "
                    + d2.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        } else {
            periode = "";
        }

        String title = "Saisie des périmés " + periode;

        String[] headers = { "Id", "Code CIP", "Libellé", "Qté", "Montant", "Stock", "Avoir", "Emplacement" };

        // On réutilise le même mapping que pour les articles vendus (VenteDetailsDTO)
        byte[] csvData = csvExportService.createCsvReport(title, headers, data,
                dto -> new String[] { dto.getLgFAMILLEID(), // Id produit
                        dto.getIntCIP(), // Code CIP
                        dto.getStrNAME(), // Libellé
                        String.valueOf(dto.getIntQUANTITY()), // Quantité (ici : quantité périmée)
                        String.valueOf(dto.getIntPRICE()), // Montant (ou prix total)
                        String.valueOf(dto.getCurrentStock()), // Stock courant
                        String.valueOf(dto.getIntAVOIR()), // Avoir (si utilisé, sinon 0)
                        dto.getLibelleRayon() // Emplacement / rayon
                });

        return csvExportService.addUtf8Bom(csvData);
    }

    @Override
    public byte[] exportSaisiePerimesExcel(String query, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste) throws IOException {

        List<VenteDetailsDTO> data = saisiePerimesAll(query, dtStart, dtEnd, codeFamile, codeRayon, codeGrossiste);

        LocalDate d1 = null;
        LocalDate d2 = null;
        try {
            d1 = LocalDate.parse(dtStart);
        } catch (Exception e) {
        }
        try {
            d2 = LocalDate.parse(dtEnd);
        } catch (Exception e) {
        }

        String periode;
        if (d1 != null && d2 != null) {
            periode = "du " + d1.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + " au "
                    + d2.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        } else {
            periode = "";
        }

        String title = "Saisie des périmés " + periode;

        String[] headers = { "Id", "Code CIP", "Libellé", "Qté", "Montant", "Stock", "Avoir", "Emplacement" };

        return reportExcelExportService.createExcelReport(title, headers, data, (row, dto) -> {
            int col = 0;
            row.createCell(col++).setCellValue(dto.getLgFAMILLEID());
            row.createCell(col++).setCellValue(dto.getIntCIP());
            row.createCell(col++).setCellValue(dto.getStrNAME());
            row.createCell(col++).setCellValue(dto.getIntQUANTITY());
            row.createCell(col++).setCellValue(dto.getIntPRICE());
            row.createCell(col++).setCellValue(dto.getCurrentStock());
            row.createCell(col++).setCellValue(dto.getIntAVOIR());
            row.createCell(col++).setCellValue(dto.getLibelleRayon());
        });
    }

    @Override
    public JSONObject createInventaireSaisiePerimes(String query, String dtStart, String dtEnd, String codeFamile,
            String codeRayon, String codeGrossiste) throws JSONException {

        List<VenteDetailsDTO> data = saisiePerimesAll(query, dtStart, dtEnd, codeFamile, codeRayon, codeGrossiste);

        if (data.isEmpty()) {
            return new JSONObject().put("count", 0);
        }

        java.util.Set<String> ids = data.stream().map(VenteDetailsDTO::getLgFAMILLEID).collect(Collectors.toSet());

        LocalDate d1 = null;
        LocalDate d2 = null;
        try {
            d1 = LocalDate.parse(dtStart);
        } catch (Exception e) {
        }
        try {
            d2 = LocalDate.parse(dtEnd);
        } catch (Exception e) {
        }

        String periode;
        if (d1 != null && d2 != null) {
            periode = "du " + d1.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + " au "
                    + d2.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        } else {
            periode = "";
        }

        String title = "INVENTAIRE PRODUITS SAISIE PERIMES " + periode;

        int count = inventaireService.create(ids, title);

        return new JSONObject().put("count", count);
    }

    // ---------------- Configuration des actions de ligne de la fiche article ----------------

    /**
     * Ordre des actions et nombre d'icones. Le parametrage est officine : il vit dans t_parameters, aux cotes des
     * autres options d'affichage. Tant qu'il n'a pas ete pose, on renvoie l'ordre livre par defaut, dont les quatre
     * premieres actions reproduisent l'affichage d'origine de l'ecran.
     */
    @Override
    public JSONObject actionsConfig() {
        JSONObject json = new JSONObject();
        try {
            String ordre = valeurParametre(Constant.PARAM_FICHE_ARTICLE_ORDRE_ACTIONS);
            if (ordre == null || ordre.trim().isEmpty()) {
                ordre = Constant.FICHE_ARTICLE_ACTIONS_DEFAUT;
            }
            int nb = Constant.FICHE_ARTICLE_NB_ICONES_DEFAUT;
            String valeurNb = valeurParametre(Constant.PARAM_FICHE_ARTICLE_NB_ICONES);
            if (valeurNb != null && !valeurNb.trim().isEmpty()) {
                try {
                    nb = Integer.parseInt(valeurNb.trim());
                } catch (NumberFormatException e) {
                    // valeur illisible en base : on garde le defaut plutot que d'echouer
                    nb = Constant.FICHE_ARTICLE_NB_ICONES_DEFAUT;
                }
            }
            json.put("ordre", ordre);
            json.put("nbIcones", nb);
            json.put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "actionsConfig", e);
            try {
                json = new JSONObject().put("success", true).put("ordre", Constant.FICHE_ARTICLE_ACTIONS_DEFAUT)
                        .put("nbIcones", Constant.FICHE_ARTICLE_NB_ICONES_DEFAUT);
            } catch (Exception ignore) {
            }
        }
        return json;
    }

    @Override
    public JSONObject enregistrerActionsConfig(String ordre, int nbIcones) {
        JSONObject json = new JSONObject();
        try {
            if (ordre == null || ordre.trim().isEmpty()) {
                return json.put("success", false).put("message", "L'ordre des actions est vide.");
            }
            // On n'accepte que des codes connus, sans doublon : une valeur fantaisiste en
            // base ferait disparaitre des actions de l'ecran sans explication.
            java.util.List<String> connus = java.util.Arrays.asList(Constant.FICHE_ARTICLE_ACTIONS_DEFAUT.split(","));
            java.util.LinkedHashSet<String> retenus = new java.util.LinkedHashSet<>();
            for (String code : ordre.split(",")) {
                String c = code.trim();
                if (!c.isEmpty() && connus.contains(c)) {
                    retenus.add(c);
                }
            }
            if (retenus.size() != connus.size()) {
                return json.put("success", false).put("message",
                        "La liste des actions est incomplete ou contient un code inconnu.");
            }
            int nb = nbIcones;
            if (nb < 0) {
                nb = Constant.FICHE_ARTICLE_NB_ICONES_DEFAUT;
            }
            if (nb > retenus.size()) {
                nb = retenus.size();
            }
            poserParametre(Constant.PARAM_FICHE_ARTICLE_ORDRE_ACTIONS, String.join(",", retenus),
                    "Fiche article : ordre des actions de ligne");
            poserParametre(Constant.PARAM_FICHE_ARTICLE_NB_ICONES, String.valueOf(nb),
                    "Fiche article : nombre d'actions affichees en icone");
            return json.put("success", true).put("ordre", String.join(",", retenus)).put("nbIcones", nb);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "enregistrerActionsConfig", e);
            try {
                return new JSONObject().put("success", false).put("message",
                        "L'enregistrement a echoue. Veuillez consulter les logs du serveur.");
            } catch (Exception ignore) {
                return json;
            }
        }
    }

    private String valeurParametre(String cle) {
        try {
            dal.TParameters p = em.find(dal.TParameters.class, cle);
            return p != null ? p.getStrVALUE() : null;
        } catch (Exception e) {
            return null;
        }
    }

    /** Cree le parametre s'il n'existe pas encore, sinon met a jour sa valeur. */
    private void poserParametre(String cle, String valeur, String description) {
        dal.TParameters p = em.find(dal.TParameters.class, cle);
        if (p == null) {
            p = new dal.TParameters();
            p.setStrKEY(cle);
            p.setStrDESCRIPTION(description);
            p.setStrTYPE("STRING");
            p.setStrSTATUT("enable");
            p.setStrVALUE(valeur);
            em.persist(p);
        } else {
            p.setStrVALUE(valeur);
            em.merge(p);
        }
        em.flush();
    }
}
