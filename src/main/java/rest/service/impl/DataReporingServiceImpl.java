/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.ArticleDTO;
import commonTasks.dto.FamilleArticleStatDTO;
import dal.GammeProduit_;
import dal.Laboratoire_;
import dal.TEmplacement;
import dal.TEmplacement_;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TFamilleStock_;
import dal.TFamille_;
import dal.TFamillearticle_;
import dal.TGrossiste_;
import dal.TPreenregistrement;
import dal.TPreenregistrementDetail;
import dal.TPreenregistrementDetail_;
import dal.TPreenregistrement_;
import dal.TTypeVente_;
import dal.TUser;
import dal.TUser_;
import dal.TZoneGeographique_;
import enumeration.MargeEnum;
import java.io.IOException;
import java.sql.Timestamp;
import java.util.HashMap;
import java.util.Map;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.LinkedList;
import java.util.List;
import java.util.Queue;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.AbstractQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import javax.persistence.criteria.Subquery;
import dal.TWarehouse;
import static enumeration.MargeEnum.EQUAL;
import static enumeration.MargeEnum.GREATER;
import static enumeration.MargeEnum.GREATER_EQUAL;
import static enumeration.MargeEnum.LESS;
import static enumeration.MargeEnum.LESS_EQUAL;
import static enumeration.MargeEnum.NOT;
import java.util.Calendar;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.DataReporingService;
import util.DateConverter;
import rest.service.InventaireService;
import rest.service.utils.CsvExportService;
import rest.service.utils.ReportExcelExportService;
import java.io.IOException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;

/**
 *
 * @author DICI
 */
@Stateless
public class DataReporingServiceImpl implements DataReporingService {

    private static final Logger LOG = Logger.getLogger(DataReporingServiceImpl.class.getName());

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    public EntityManager getEntityManager() {
        return em;
    }

    @EJB
    private CsvExportService csvExportService;

    @EJB
    private ReportExcelExportService reportExcelExportService;
    @EJB
    private InventaireService inventaireService;

    private List<Predicate> margesPredicats(CriteriaBuilder cb, Root<TPreenregistrementDetail> root,
            Join<TPreenregistrementDetail, TPreenregistrement> join, LocalDate dtStart, LocalDate dtEnd, String query,
            String codeFamille, TUser u, String codeRayon, String codeGrossiste) {
        List<Predicate> predicates = new ArrayList<>();
        TEmplacement emp = u.getLgEMPLACEMENTID();
        Predicate btw = cb.and(
                cb.greaterThanOrEqualTo(join.get(TPreenregistrement_.dtUPDATED),
                        Timestamp.valueOf(dtStart.atStartOfDay())),
                cb.lessThan(join.get(TPreenregistrement_.dtUPDATED),
                        Timestamp.valueOf(dtEnd.plusDays(1).atStartOfDay())));
        predicates.add(btw);
        predicates.add(cb.equal(join.get(TPreenregistrement_.lgUSERID).get(TUser_.lgEMPLACEMENTID), emp));
        predicates.add(cb.equal(join.get(TPreenregistrement_.strSTATUT), DateConverter.STATUT_IS_CLOSED));
        predicates.add(cb.isFalse(join.get(TPreenregistrement_.bISCANCEL)));
        predicates.add(cb.greaterThan(join.get(TPreenregistrement_.intPRICE), 0));
        predicates.add(cb.notLike(join.get(TPreenregistrement_.lgTYPEVENTEID).get(TTypeVente_.lgTYPEVENTEID),
                DateConverter.DEPOT_EXTENSION));
        if (!StringUtils.isEmpty(query)) {
            predicates.add(cb.or(
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP), query + "%"),
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME), query + "%")));
        }
        if (util.FiltreListe.actif(codeFamille)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.lgFAMILLEARTICLEID), codeFamille));
        }
        if (util.FiltreListe.actif(codeRayon)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID), codeRayon));
        }
        if (util.FiltreListe.actif(codeGrossiste)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID), codeGrossiste));
        }

        return predicates;
    }

    private Long countMargeProduisVendus(String dtStart, String dtEnd, String codeFamille, String query, TUser u,
            String codeRayon, String codeGrossiste) throws Exception {
        CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
        CriteriaQuery<Long> cq = cb.createQuery(Long.class);
        Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
        Join<TPreenregistrementDetail, TPreenregistrement> join = root
                .join(TPreenregistrementDetail_.lgPREENREGISTREMENTID, JoinType.INNER);
        cq.select(cb.countDistinct(root.get(TPreenregistrementDetail_.lgFAMILLEID)));
        List<Predicate> predicates = margesPredicats(cb, root, join, LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                query, codeFamille, u, codeRayon, codeGrossiste);
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        Query q = getEntityManager().createQuery(cq);
        return (Long) q.getSingleResult();
    }

    @Override
    public Pair<Long, List<FamilleArticleStatDTO>> margeProduitsVendus(String dtStart, String dtEnd, String codeFamille,
            Integer critere, String query, TUser u, String codeRayon, String codeGrossiste, int start, int limit,
            boolean all, MargeEnum filtre) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<FamilleArticleStatDTO> cq = cb.createQuery(FamilleArticleStatDTO.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> join = root
                    .join(TPreenregistrementDetail_.lgPREENREGISTREMENTID, JoinType.INNER);
            cq.select(cb.construct(FamilleArticleStatDTO.class,
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEID),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME),
                    cb.sum(root.get(TPreenregistrementDetail_.intPRICE)),
                    cb.sum(cb.prod(root.get(TPreenregistrementDetail_.prixAchat),
                            root.get(TPreenregistrementDetail_.intQUANTITY))),
                    cb.sum(root.get(TPreenregistrementDetail_.montantTva)),
                    cb.sum(root.get(TPreenregistrementDetail_.intPRICEREMISE)),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intPAF),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intPRICE),
                    cb.sum(root.get(TPreenregistrementDetail_.intQUANTITY))))
                    .groupBy(root.get(TPreenregistrementDetail_.lgFAMILLEID))
                    .orderBy(cb.asc(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME)));

            List<Predicate> predicates = margesPredicats(cb, root, join, LocalDate.parse(dtStart),
                    LocalDate.parse(dtEnd), query, codeFamille, u, codeRayon, codeGrossiste);

            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<FamilleArticleStatDTO> q = getEntityManager().createQuery(cq);
            Long count = 0l;
            if (critere == null || filtre == MargeEnum.ALL) {
                if (!all) {
                    q.setFirstResult(start);
                    q.setMaxResults(limit);
                    count = countMargeProduisVendus(dtStart, dtEnd, codeFamille, query, u, codeRayon, codeGrossiste);
                }

                return Pair.of(count, q.getResultList());
            } else {
                List<FamilleArticleStatDTO> l = new ArrayList<>();
                long critere0 = Long.valueOf(critere);
                switch (filtre) {

                case EQUAL:
                    l = q.getResultList().stream().filter(x -> x.getPourcentageCumulMage() == critere0)
                            .collect(Collectors.toList());
                    break;
                case GREATER:
                    l = q.getResultList().stream().filter(x -> x.getPourcentageCumulMage() > critere0)
                            .collect(Collectors.toList());
                    break;
                case GREATER_EQUAL:
                    l = q.getResultList().stream().filter(x -> x.getPourcentageCumulMage() >= critere0)
                            .collect(Collectors.toList());
                    break;
                case LESS:
                    l = q.getResultList().stream().filter(x -> x.getPourcentageCumulMage() < critere0)
                            .collect(Collectors.toList());
                    break;
                case LESS_EQUAL:
                    l = q.getResultList().stream().filter(x -> x.getPourcentageCumulMage() <= critere0)
                            .collect(Collectors.toList());
                    break;
                case NOT:
                    l = q.getResultList().stream().filter(x -> x.getPourcentageCumulMage() != critere0)
                            .collect(Collectors.toList());
                    break;

                }

                if (!all) {
                    count = (long) l.size();
                    l.sort(Comparator.comparing(FamilleArticleStatDTO::getLibelle));
                    int limit0 = limit + start;
                    return Pair.of(count, l.subList(start, (limit0 <= l.size()) ? limit0 : l.size()));
                } else {
                    return Pair.of(0L, l);
                }

            }

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "statsUnintesVenduesparGamme ---->> ", e);
            return Pair.of(0l, Collections.emptyList());
        }
    }

    @Override
    public JSONObject margeProduitsVendus(String dtStart, String dtEnd, String codeFamile, Integer critere,
            String query, TUser u, String codeRayon, String codeGrossiste, int start, int limit, MargeEnum filtre)
            throws JSONException {
        try {
            Pair<Long, List<FamilleArticleStatDTO>> margeProduit = margeProduitsVendus(dtStart, dtEnd, codeFamile,
                    critere, query, u, codeRayon, codeGrossiste, start, limit, false, filtre);
            return new JSONObject().put("total", margeProduit.getLeft()).put("data",
                    new JSONArray(margeProduit.getRight()));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "statsUnintesVenduesparGamme ---->> ", e);
            return new JSONObject().put("total", 0).put("data", new JSONArray());
        }
    }

    private List<Predicate> unitesVenduePredicats(CriteriaBuilder cb, Root<TPreenregistrementDetail> root,
            Join<TPreenregistrementDetail, TPreenregistrement> join, LocalDate dtStart, LocalDate dtEnd, String query,
            String codeFamille, TUser u, String codeRayon, String codeGrossiste) {
        List<Predicate> predicates = new ArrayList<>();
        TEmplacement emp = u.getLgEMPLACEMENTID();
        Predicate btw = cb.and(
                cb.greaterThanOrEqualTo(join.get(TPreenregistrement_.dtUPDATED),
                        Timestamp.valueOf(dtStart.atStartOfDay())),
                cb.lessThan(join.get(TPreenregistrement_.dtUPDATED),
                        Timestamp.valueOf(dtEnd.plusDays(1).atStartOfDay())));
        predicates.add(btw);
        predicates.add(cb.equal(join.get(TPreenregistrement_.lgUSERID).get(TUser_.lgEMPLACEMENTID), emp));
        predicates.add(cb.equal(join.get(TPreenregistrement_.strSTATUT), DateConverter.STATUT_IS_CLOSED));
        predicates.add(cb.isFalse(join.get(TPreenregistrement_.bISCANCEL)));
        predicates.add(cb.greaterThan(join.get(TPreenregistrement_.intPRICE), 0));
        predicates.add(cb.notLike(join.get(TPreenregistrement_.lgTYPEVENTEID).get(TTypeVente_.lgTYPEVENTEID),
                DateConverter.DEPOT_EXTENSION));
        if (!StringUtils.isEmpty(query)) {
            predicates.add(cb.or(
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP), query + "%"),
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME), query + "%")));
        }
        if (util.FiltreListe.actif(codeFamille)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.lgFAMILLEARTICLEID), codeFamille));
        }
        if (util.FiltreListe.actif(codeRayon)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID), codeRayon));
        }
        if (util.FiltreListe.actif(codeGrossiste)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID), codeGrossiste));
        }

        return predicates;
    }

    @Override
    public Pair<Long, List<FamilleArticleStatDTO>> statsUnintesVenduesparGamme(String dtStart, String dtEnd,
            String codeFamile, String query, TUser u, String codeRayon, String codeGrossiste, String gammeId, int start,
            int limit, boolean all) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<FamilleArticleStatDTO> cq = cb.createQuery(FamilleArticleStatDTO.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> join = root
                    .join(TPreenregistrementDetail_.lgPREENREGISTREMENTID, JoinType.INNER);
            cq.select(cb.construct(FamilleArticleStatDTO.class,
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.gamme).get(GammeProduit_.id),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.gamme).get(GammeProduit_.libelle),
                    cb.sum(root.get(TPreenregistrementDetail_.intPRICE)),
                    cb.sum(cb.prod(root.get(TPreenregistrementDetail_.prixAchat),
                            root.get(TPreenregistrementDetail_.intQUANTITY))),
                    cb.sum(root.get(TPreenregistrementDetail_.montantTva)),
                    cb.sum(root.get(TPreenregistrementDetail_.intPRICEREMISE)),
                    cb.sum(root.get(TPreenregistrementDetail_.intQUANTITY))))
                    .groupBy(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.gamme))
                    .orderBy(cb.asc(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.gamme)
                            .get(GammeProduit_.libelle)));

            List<Predicate> predicates = unitesVenduePredicatsGamme(cb, root, join, LocalDate.parse(dtStart),
                    LocalDate.parse(dtEnd), query, codeFamile, u, codeRayon, codeGrossiste, gammeId);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<FamilleArticleStatDTO> q = getEntityManager().createQuery(cq);
            Long count = 0l;
            if (!all) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
                count = countStatsUnintesVenduesGamme(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste,
                        gammeId);
            }
            List<FamilleArticleStatDTO> data = q.getResultList();
            return Pair.of(count, data);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "statsUnintesVenduesparGamme ---->> ", e);
            return Pair.of(0l, Collections.emptyList());
        }
    }

    @Override
    public Pair<Long, List<FamilleArticleStatDTO>> statsUnintesVenduesparLaboratoire(String dtStart, String dtEnd,
            String codeFamile, String query, TUser u, String codeRayon, String codeGrossiste, String laboratoireId,
            int start, int limit, boolean all) {
        try {
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<FamilleArticleStatDTO> cq = cb.createQuery(FamilleArticleStatDTO.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> join = root
                    .join(TPreenregistrementDetail_.lgPREENREGISTREMENTID, JoinType.INNER);
            cq.select(cb.construct(FamilleArticleStatDTO.class,
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.laboratoire).get(Laboratoire_.id),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.laboratoire)
                            .get(Laboratoire_.libelle),
                    cb.sum(root.get(TPreenregistrementDetail_.intPRICE)),
                    cb.sum(cb.prod(root.get(TPreenregistrementDetail_.prixAchat),
                            root.get(TPreenregistrementDetail_.intQUANTITY))),
                    cb.sum(root.get(TPreenregistrementDetail_.montantTva)),
                    cb.sum(root.get(TPreenregistrementDetail_.intPRICEREMISE)),
                    cb.sum(root.get(TPreenregistrementDetail_.intQUANTITY))))
                    .groupBy(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.laboratoire))

                    .orderBy(cb.asc(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.laboratoire)
                            .get(Laboratoire_.libelle)));

            List<Predicate> predicates = unitesVenduePredicatsLaboratoires(cb, root, join, LocalDate.parse(dtStart),
                    LocalDate.parse(dtEnd), query, codeFamile, u, codeRayon, codeGrossiste, laboratoireId);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<FamilleArticleStatDTO> q = getEntityManager().createQuery(cq);
            Long count = 0l;
            if (!all) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
                count = countStatsUnintesVenduesLaboratoires(dtStart, dtEnd, codeFamile, query, u, codeRayon,
                        codeGrossiste, laboratoireId);

            }
            List<FamilleArticleStatDTO> data = q.getResultList();
            return Pair.of(count, data);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "statsUnintesVenduesparLaboratoire ---->> ", e);
            return Pair.of(0l, Collections.emptyList());
        }
    }

    private List<Predicate> unitesVenduePredicatsGamme(CriteriaBuilder cb, Root<TPreenregistrementDetail> root,
            Join<TPreenregistrementDetail, TPreenregistrement> join, LocalDate dtStart, LocalDate dtEnd, String query,
            String codeFamille, TUser u, String codeRayon, String codeGrossiste, String gammeId) {
        List<Predicate> predicates = new ArrayList<>();
        TEmplacement emp = u.getLgEMPLACEMENTID();
        Predicate btw = cb.and(
                cb.greaterThanOrEqualTo(join.get(TPreenregistrement_.dtUPDATED),
                        Timestamp.valueOf(dtStart.atStartOfDay())),
                cb.lessThan(join.get(TPreenregistrement_.dtUPDATED),
                        Timestamp.valueOf(dtEnd.plusDays(1).atStartOfDay())));
        predicates.add(btw);
        predicates.add(cb.isNotNull(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.gamme)));
        predicates.add(cb.equal(join.get(TPreenregistrement_.lgUSERID).get(TUser_.lgEMPLACEMENTID), emp));
        predicates.add(cb.equal(join.get(TPreenregistrement_.strSTATUT), DateConverter.STATUT_IS_CLOSED));
        predicates.add(cb.isFalse(join.get(TPreenregistrement_.bISCANCEL)));
        predicates.add(cb.greaterThan(join.get(TPreenregistrement_.intPRICE), 0));
        predicates.add(cb.notLike(join.get(TPreenregistrement_.lgTYPEVENTEID).get(TTypeVente_.lgTYPEVENTEID),
                DateConverter.DEPOT_EXTENSION));
        if (!StringUtils.isEmpty(query)) {
            predicates.add(cb.or(
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP), query + "%"),
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME), query + "%")));
        }
        if (util.FiltreListe.actif(codeFamille)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.lgFAMILLEARTICLEID), codeFamille));
        }
        if (util.FiltreListe.actif(codeRayon)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID), codeRayon));
        }
        if (util.FiltreListe.actif(codeGrossiste)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID), codeGrossiste));
        }
        if (!StringUtils.isEmpty(gammeId)) {
            predicates.add(
                    cb.equal(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.gamme).get(GammeProduit_.id),
                            gammeId));
        }
        return predicates;
    }

    private List<Predicate> unitesVenduePredicatsLaboratoires(CriteriaBuilder cb, Root<TPreenregistrementDetail> root,
            Join<TPreenregistrementDetail, TPreenregistrement> join, LocalDate dtStart, LocalDate dtEnd, String query,
            String codeFamille, TUser u, String codeRayon, String codeGrossiste, String laboratoireId) {
        List<Predicate> predicates = new ArrayList<>();
        TEmplacement emp = u.getLgEMPLACEMENTID();
        Predicate btw = cb.and(
                cb.greaterThanOrEqualTo(join.get(TPreenregistrement_.dtUPDATED),
                        Timestamp.valueOf(dtStart.atStartOfDay())),
                cb.lessThan(join.get(TPreenregistrement_.dtUPDATED),
                        Timestamp.valueOf(dtEnd.plusDays(1).atStartOfDay())));
        predicates.add(btw);
        predicates.add(cb.isNotNull(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.laboratoire)));
        predicates.add(cb.equal(join.get(TPreenregistrement_.lgUSERID).get(TUser_.lgEMPLACEMENTID), emp));
        predicates.add(cb.equal(join.get(TPreenregistrement_.strSTATUT), DateConverter.STATUT_IS_CLOSED));
        predicates.add(cb.isFalse(join.get(TPreenregistrement_.bISCANCEL)));
        predicates.add(cb.greaterThan(join.get(TPreenregistrement_.intPRICE), 0));
        predicates.add(cb.notLike(join.get(TPreenregistrement_.lgTYPEVENTEID).get(TTypeVente_.lgTYPEVENTEID),
                DateConverter.DEPOT_EXTENSION));
        if (!StringUtils.isEmpty(query)) {
            predicates.add(cb.or(
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP), query + "%"),
                    cb.like(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME), query + "%")));
        }
        if (util.FiltreListe.actif(codeFamille)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.lgFAMILLEARTICLEID), codeFamille));
        }
        if (util.FiltreListe.actif(codeRayon)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.lgZONEGEOID), codeRayon));
        }
        if (util.FiltreListe.actif(codeGrossiste)) {
            predicates.add(util.FiltreListe.predicat(root.get(TPreenregistrementDetail_.lgFAMILLEID)
                    .get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID), codeGrossiste));
        }
        if (!StringUtils.isEmpty(laboratoireId)) {
            predicates.add(cb.equal(
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.laboratoire).get(Laboratoire_.id),
                    laboratoireId));
        }
        return predicates;
    }

    /** Stock rayon (premier stock actif de l'emplacement) de chaque article, par lots de 500. */
    private Map<String, Integer> stocksProduits(List<String> ids, String empl) {
        Map<String, Integer> out = new java.util.HashMap<>();
        for (int i = 0; i < ids.size(); i += 500) {
            List<String> lot = ids.subList(i, Math.min(i + 500, ids.size()));
            getEntityManager()
                    .createQuery("SELECT o.lgFAMILLEID.lgFAMILLEID, o.intNUMBERAVAILABLE FROM TFamilleStock o"
                            + " WHERE o.strSTATUT = 'enable' AND o.lgEMPLACEMENTID.lgEMPLACEMENTID = :empl"
                            + " AND o.lgFAMILLEID.lgFAMILLEID IN :ids", Object[].class)
                    .setParameter("empl", empl).setParameter("ids", lot).getResultList().forEach(r -> {
                        if (!out.containsKey((String) r[0])) {
                            out.put((String) r[0], (Integer) r[1]);
                        }
                    });
        }
        return out;
    }

    private Long countStatsUnintesVendues(String dtStart, String dtEnd, String codeFamille, String query, TUser u,
            String codeRayon, String codeGrossiste) throws Exception {
        CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
        CriteriaQuery<Long> cq = cb.createQuery(Long.class);
        Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
        Join<TPreenregistrementDetail, TPreenregistrement> join = root
                .join(TPreenregistrementDetail_.lgPREENREGISTREMENTID, JoinType.INNER);
        cq.select(cb.countDistinct(root.get(TPreenregistrementDetail_.lgFAMILLEID)));
        List<Predicate> predicates = unitesVenduePredicats(cb, root, join, LocalDate.parse(dtStart),
                LocalDate.parse(dtEnd), query, codeFamille, u, codeRayon, codeGrossiste);
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        Query q = getEntityManager().createQuery(cq);
        return (Long) q.getSingleResult();
    }

    private Long countStatsUnintesVenduesGamme(String dtStart, String dtEnd, String codeFamille, String query, TUser u,
            String codeRayon, String codeGrossiste, String gammeId) throws Exception {
        CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
        CriteriaQuery<Long> cq = cb.createQuery(Long.class);
        Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
        Join<TPreenregistrementDetail, TPreenregistrement> join = root
                .join(TPreenregistrementDetail_.lgPREENREGISTREMENTID, JoinType.INNER);
        cq.select(cb.countDistinct(root.get(TPreenregistrementDetail_.lgFAMILLEID)));
        List<Predicate> predicates = unitesVenduePredicatsGamme(cb, root, join, LocalDate.parse(dtStart),
                LocalDate.parse(dtEnd), query, codeFamille, u, codeRayon, codeGrossiste, gammeId);
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        Query q = getEntityManager().createQuery(cq);
        return (Long) q.getSingleResult();
    }

    private Long countStatsUnintesVenduesLaboratoires(String dtStart, String dtEnd, String codeFamille, String query,
            TUser u, String codeRayon, String codeGrossiste, String laboratoireId) throws Exception {
        CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
        CriteriaQuery<Long> cq = cb.createQuery(Long.class);
        Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
        Join<TPreenregistrementDetail, TPreenregistrement> join = root
                .join(TPreenregistrementDetail_.lgPREENREGISTREMENTID, JoinType.INNER);
        cq.select(cb.countDistinct(root.get(TPreenregistrementDetail_.lgFAMILLEID)));
        List<Predicate> predicates = unitesVenduePredicatsLaboratoires(cb, root, join, LocalDate.parse(dtStart),
                LocalDate.parse(dtEnd), query, codeFamille, u, codeRayon, codeGrossiste, laboratoireId);
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        Query q = getEntityManager().createQuery(cq);
        return (Long) q.getSingleResult();
    }

    @Override
    public Pair<Long, List<FamilleArticleStatDTO>> statsUnintesVendues(String dtStart, String dtEnd, String codeFamile,
            String query, TUser u, String codeRayon, String codeGrossiste, int start, int limit, boolean all) {
        try {
            String empId = u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<FamilleArticleStatDTO> cq = cb.createQuery(FamilleArticleStatDTO.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> join = root
                    .join(TPreenregistrementDetail_.lgPREENREGISTREMENTID, JoinType.INNER);
            cq.select(cb.construct(FamilleArticleStatDTO.class,
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEID),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intCIP),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEARTICLEID)
                            .get(TFamillearticle_.strCODEFAMILLE),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEARTICLEID)
                            .get(TFamillearticle_.strLIBELLE),
                    /*
                     * demande du 16/10 : quantite des ventes au comptant et quantite des ventes VO, ligne par ligne.
                     * Avant, le total de l'article etait range d'un cote ou de l'autre selon le type d'une seule vente,
                     * prise au hasard parmi les siennes (colonne non groupee).
                     */
                    cb.sum(cb.<Integer> selectCase()
                            .when(cb.equal(join.get(TPreenregistrement_.lgTYPEVENTEID).get(TTypeVente_.lgTYPEVENTEID),
                                    DateConverter.VENTE_COMPTANT_ID), root.get(TPreenregistrementDetail_.intQUANTITY))
                            .otherwise(0)),
                    cb.sum(cb.<Integer> selectCase()
                            .when(cb.equal(join.get(TPreenregistrement_.strTYPEVENTE), DateConverter.VENTE_ASSURANCE),
                                    root.get(TPreenregistrementDetail_.intQUANTITY))
                            .otherwise(0)),
                    cb.sum(root.get(TPreenregistrementDetail_.intQUANTITY)),
                    cb.countDistinct(join.get(TPreenregistrement_.lgPREENREGISTREMENTID)),
                    cb.sum(root.get(TPreenregistrementDetail_.intPRICE)),
                    root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.intSEUILMIN)))
                    .groupBy(root.get(TPreenregistrementDetail_.lgFAMILLEID)).orderBy(
                            cb.asc(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEARTICLEID)
                                    .get(TFamillearticle_.strLIBELLE)),
                            cb.asc(root.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.strNAME)));
            List<Predicate> predicates = unitesVenduePredicats(cb, root, join, LocalDate.parse(dtStart),
                    LocalDate.parse(dtEnd), query, codeFamile, u, codeRayon, codeGrossiste);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<FamilleArticleStatDTO> q = getEntityManager().createQuery(cq);
            Long count = 0l;
            List<FamilleArticleStatDTO> data = new ArrayList<>();
            Queue<FamilleArticleStatDTO> l;
            if (!all) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
                count = countStatsUnintesVendues(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste);
                l = new LinkedList<>(q.getResultList());

            } else {
                l = new LinkedList<>(q.getResultList());
            }
            /* audit des exports (journal du 15/10) : stocks lus par lots de 500 articles, plus un par article */
            Map<String, Integer> stocks = stocksProduits(l.stream().map(FamilleArticleStatDTO::getId).distinct()
                    .collect(java.util.stream.Collectors.toList()), empId);
            l.stream().forEach(x -> {
                Integer stock = stocks.get(x.getId());
                x.setMontantCumulTva(stock == null ? 0 : stock);
                data.add(x);
            });
            return Pair.of(count, data);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "statsUnintesVendues ---->> ", e);
            return Pair.of(0l, Collections.emptyList());
        }
    }

    @Override
    public JSONObject statsUnintesVendues(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste, int start, int limit) throws JSONException {
        try {
            Pair<Long, List<FamilleArticleStatDTO>> p = statsUnintesVendues(dtStart, dtEnd, codeFamile, query, u,
                    codeRayon, codeGrossiste, start, limit, false);
            return new JSONObject().put("total", p.getLeft()).put("data", new JSONArray(p.getRight()));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "statsUnintesVenduesparGamme ---->> ", e);
            return new JSONObject().put("total", 0).put("data", new JSONArray());
        }
    }

    @Override
    public JSONObject statsUnintesVenduesparLaboratoire(String dtStart, String dtEnd, String codeFamile, String query,
            TUser u, String codeRayon, String codeGrossiste, String laboratoireId, int start, int limit)
            throws JSONException {
        try {
            Pair<Long, List<FamilleArticleStatDTO>> p = statsUnintesVenduesparLaboratoire(dtStart, dtEnd, codeFamile,
                    query, u, codeRayon, codeGrossiste, laboratoireId, start, limit, false);
            return new JSONObject().put("total", p.getLeft()).put("data", new JSONArray(p.getRight()));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "statsUnintesVenduesparGamme ---->> ", e);
            return new JSONObject().put("total", 0).put("data", new JSONArray());
        }
    }

    @Override
    public JSONObject statsUnintesVenduesparGamme(String dtStart, String dtEnd, String codeFamile, String query,
            TUser u, String codeRayon, String codeGrossiste, String gammeId, int start, int limit)
            throws JSONException {
        try {
            Pair<Long, List<FamilleArticleStatDTO>> p = statsUnintesVenduesparGamme(dtStart, dtEnd, codeFamile, query,
                    u, codeRayon, codeGrossiste, gammeId, start, limit, false);
            return new JSONObject().put("total", p.getLeft()).put("data", new JSONArray(p.getRight()));
        } catch (Exception e) {

            return new JSONObject().put("total", 0).put("data", new JSONArray());
        }
    }

    @Override
    public List<ArticleDTO> statsArticlesInvendus(String dtStart, String dtEnd, String codeFamile, String query,
            TUser u, String codeRayon, String codeGrossiste, final int stock, MargeEnum stockFiltre, int start,
            int limit, boolean all) {
        return statsArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste, stock, stockFiltre,
                start, limit, all, 0);
    }

    public List<ArticleDTO> statsArticlesInvendus(String dtStart, String dtEnd, String codeFamile, String query,
            TUser u, String codeRayon, String codeGrossiste, final int stock, MargeEnum stockFiltre, int start,
            int limit, boolean all, int nombreMois) {
        return statsArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste, stock, stockFiltre,
                start, limit, all, nombreMois, null);
    }

    private List<ArticleDTO> statsArticlesInvendus(String dtStart, String dtEnd, String codeFamile, String query,
            TUser u, String codeRayon, String codeGrossiste, final int stock, MargeEnum stockFiltre, int start,
            int limit, boolean all, int nombreMois, List<String> eligiblesDejaCalcules) {
        try {
            String empId = u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<ArticleDTO> cq = cb.createQuery(ArticleDTO.class);
            Root<TFamille> root = cq.from(TFamille.class);
            Join<TFamille, TFamilleStock> fa = root.join("tFamilleStockCollection", JoinType.INNER);
            if ((StringUtils.isEmpty(codeFamile) || codeFamile.equals(DateConverter.TOUT))
                    && (StringUtils.isEmpty(codeGrossiste) || codeGrossiste.equals(DateConverter.TOUT))) {
                cq.select(cb.construct(ArticleDTO.class, root.get(TFamille_.intCIP), root.get(TFamille_.strNAME),
                        root.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.strCODE),
                        root.get(TFamille_.lgZONEGEOID).get(TZoneGeographique_.strLIBELLEE), root.get(TFamille_.intPAF),
                        root.get(TFamille_.intPRICE), root.get(TFamille_.lgFAMILLEID),
                        root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID))).distinct(true)
                        .orderBy(cb.asc(root.get(TFamille_.strNAME)));
            } else {
                if (!StringUtils.isEmpty(codeFamile)) {
                    cq.select(cb.construct(ArticleDTO.class, root.get(TFamille_.intCIP), root.get(TFamille_.strNAME),
                            root.get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.strCODEFAMILLE),
                            root.get(TFamille_.lgFAMILLEARTICLEID).get(TFamillearticle_.strLIBELLE),
                            root.get(TFamille_.intPAF), root.get(TFamille_.intPRICE), root.get(TFamille_.lgFAMILLEID),
                            root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID))).distinct(true)
                            .orderBy(cb.asc(root.get(TFamille_.strNAME)));
                } else if (!StringUtils.isEmpty(codeGrossiste)) {
                    cq.select(cb.construct(ArticleDTO.class, root.get(TFamille_.intCIP), root.get(TFamille_.strNAME),
                            root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.strCODE),
                            root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.strLIBELLE), root.get(TFamille_.intPAF),
                            root.get(TFamille_.intPRICE), root.get(TFamille_.lgFAMILLEID),
                            root.get(TFamille_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID))).distinct(true)
                            .orderBy(cb.asc(root.get(TFamille_.strNAME)));
                }
            }
            Subquery<String> sub = cq.subquery(String.class);
            Root<TPreenregistrementDetail> subroot = sub.from(TPreenregistrementDetail.class);
            sub.select(subroot.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEID));
            List<Predicate> predicatesSubQuery = statsArticlesInvendusSubQueryPredicats(cb, subroot, dtStart, dtEnd,
                    empId);
            sub.where(predicatesSubQuery.toArray(Predicate[]::new));
            List<Predicate> predicates = statsArticlesInvendusPredicats(cb, root, fa, query, codeFamile, codeRayon,
                    codeGrossiste, empId, stockFiltre, stock);
            predicates.add(cb.not(cb.in(root.get(TFamille_.lgFAMILLEID)).value(sub)));
            addMoisDerniereEntreePredicate(cb, root, empId, nombreMois, dtEnd, predicates, eligiblesDejaCalcules);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<ArticleDTO> q = getEntityManager().createQuery(cq);
            if (!all) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
            }
            // Derniere vente, stock et derniere entree etaient lus PRODUIT PAR PRODUIT : trois
            // requetes par ligne, soit plus de trois mille requetes pour l'edition complete du
            // PDF. Les trois lectures sont maintenant faites en lot pour l'ensemble des lignes
            // ramenees, puis distribuees. Les valeurs obtenues sont les memes.
            return completerLignesInvendus(q.getResultList(), empId);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "statsArticlesInvendus ---->> ", e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject statsArticlesInvendus(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste, int stock, MargeEnum stockFiltre, int start, int limit)
            throws JSONException {
        return statsArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste, stock, stockFiltre,
                start, limit, 0);
    }

    @Override
    public JSONObject statsArticlesInvendus(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste, int stock, MargeEnum stockFiltre, int start, int limit,
            int nombreMois) throws JSONException {
        // La regle "non vendu pendant N mois" est calculee UNE SEULE FOIS ici, puis servie au
        // comptage et a la page. Elle etait auparavant rejouee pour chacun des deux, soit deux
        // balayages complets de l'historique d'entrees a chaque affichage de la liste.
        List<String> eligibles = nombreMois > 0
                ? famillesSansVenteApresDerniereEntree(u.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), nombreMois, dtEnd)
                : null;
        long total = statsArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste, stock,
                stockFiltre, nombreMois, eligibles);
        if (total == 0) {
            return new JSONObject().put("total", total).put("data", new JSONArray());
        }
        List<ArticleDTO> datas = statsArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste,
                stock, stockFiltre, start, limit, false, nombreMois, eligibles);
        return new JSONObject().put("total", total).put("data", new JSONArray(datas));
    }

    private List<Predicate> statsArticlesInvendusPredicats(CriteriaBuilder cb, Root<TFamille> root,
            Join<TFamille, TFamilleStock> fa, String query, String codeFamille, String codeRayon, String codeGrossiste,
            String emplacementId, MargeEnum stockFiltre, int stock) {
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
            default:
                break;
            }
        }
        return predicates;
    }

    private List<Predicate> statsArticlesInvendusSubQueryPredicats(CriteriaBuilder cb,
            Root<TPreenregistrementDetail> root, String dtStart, String dtEnd, String emplacementId) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(
                cb.equal(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.strSTATUT),
                        DateConverter.STATUT_IS_CLOSED));
        predicates.add(cb
                .isFalse(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.bISCANCEL)));
        predicates.add(cb.greaterThan(
                root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.intPRICE), 0));
        Predicate btw = cb.and(
                cb.greaterThanOrEqualTo(
                        root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.dtUPDATED),
                        Timestamp.valueOf(LocalDate.parse(dtStart).atStartOfDay())),
                cb.lessThan(
                        root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.dtUPDATED),
                        Timestamp.valueOf(LocalDate.parse(dtEnd).plusDays(1).atStartOfDay())));
        predicates.add(btw);
        predicates.add(
                cb.equal(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID).get(TPreenregistrement_.lgUSERID)
                        .get(TUser_.lgEMPLACEMENTID).get(TEmplacement_.lgEMPLACEMENTID), emplacementId));

        return predicates;
    }

    private Date dateDerniereVente(String idProduit, String empl) {
        try {
            Query q = getEntityManager().createQuery(
                    "SELECT o.lgPREENREGISTREMENTID.dtUPDATED FROM TPreenregistrementDetail o WHERE o.lgPREENREGISTREMENTID.strSTATUT= 'is_Closed' AND o.lgPREENREGISTREMENTID.lgUSERID.lgEMPLACEMENTID.lgEMPLACEMENTID =?1 AND o.lgFAMILLEID.lgFAMILLEID=?2 ORDER BY o.lgPREENREGISTREMENTID.dtUPDATED DESC");
            q.setMaxResults(1);
            q.setParameter(1, empl);
            q.setParameter(2, idProduit);
            return (Date) q.getSingleResult();
        } catch (Exception e) {

            return null;
        }
    }

    /** Taille maximale d'une clause IN pour les lectures en lot des invendus. */
    private static final int LOT_INVENDUS = 500;

    /**
     * Complete les lignes d'invendus avec la derniere vente, le stock et la derniere entree.
     *
     * <p>
     * Les trois informations sont chargees en lot pour toutes les lignes a la fois, la ou elles etaient lues produit
     * par produit. Les regles de lecture sont reprises a l'identique des methodes unitaires : derniere vente = vente la
     * plus recente cloturee sur l'emplacement, stock = fiche de stock active, derniere entree = entree la plus recente
     * sur l'emplacement.
     */
    private List<ArticleDTO> completerLignesInvendus(List<ArticleDTO> lignes, String empId) {
        if (lignes == null || lignes.isEmpty()) {
            return lignes == null ? Collections.emptyList() : lignes;
        }
        List<String> ids = new ArrayList<>();
        for (ArticleDTO a : lignes) {
            if (a.getId() != null && !ids.contains(a.getId())) {
                ids.add(a.getId());
            }
        }
        Map<String, Date> dernieresVentes = lireEnLot(ids, empId,
                "SELECT d.lg_FAMILLE_ID, MAX(p.dt_UPDATED) FROM t_preenregistrement_detail d"
                        + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID"
                        + " JOIN t_user pu ON pu.lg_USER_ID = p.lg_USER_ID"
                        + " WHERE pu.lg_EMPLACEMENT_ID = ?1 AND p.str_STATUT = '" + DateConverter.STATUT_IS_CLOSED
                        + "' AND d.lg_FAMILLE_ID IN ({ids}) GROUP BY d.lg_FAMILLE_ID",
                true);
        Map<String, Date> dernieresEntrees = lireEnLot(ids, empId,
                "SELECT w.lg_FAMILLE_ID, MAX(w.dt_CREATED) FROM t_warehouse w"
                        + " JOIN t_user wu ON wu.lg_USER_ID = w.lg_USER_ID"
                        + " WHERE wu.lg_EMPLACEMENT_ID = ?1 AND w.lg_FAMILLE_ID IN ({ids})"
                        + " GROUP BY w.lg_FAMILLE_ID",
                true);
        Map<String, Date> stocksBruts = lireEnLot(ids, empId,
                "SELECT s.lg_FAMILLE_ID, s.int_NUMBER_AVAILABLE FROM t_famille_stock s"
                        + " WHERE s.str_STATUT = 'enable' AND s.lg_EMPLACEMENT_ID = ?1"
                        + " AND s.lg_FAMILLE_ID IN ({ids})",
                false);

        for (ArticleDTO a : lignes) {
            String id = a.getId();
            a.lastDate(dernieresVentes.get(id));
            Object stock = stocksBruts.get(id);
            a.stock(stock instanceof Number ? ((Number) stock).intValue() : 0);
            a.dateEntree(dernieresEntrees.get(id));
        }
        return lignes;
    }

    /**
     * Execute une requete "identifiant, valeur" par paquets d'identifiants et rassemble le resultat.
     *
     * @param dates
     *            true si la seconde colonne est une date ; sinon la valeur brute est conservee
     */
    @SuppressWarnings({ "unchecked", "rawtypes" })
    private Map lireEnLot(List<String> ids, String empId, String modeleSql, boolean dates) {
        Map resultat = new HashMap();
        for (int debut = 0; debut < ids.size(); debut += LOT_INVENDUS) {
            List<String> paquet = ids.subList(debut, Math.min(ids.size(), debut + LOT_INVENDUS));
            StringBuilder placeholders = new StringBuilder();
            for (int i = 0; i < paquet.size(); i++) {
                placeholders.append(i == 0 ? "?" : ",?").append(i + 2);
            }
            try {
                Query q = getEntityManager().createNativeQuery(modeleSql.replace("{ids}", placeholders.toString()));
                q.setParameter(1, empId);
                for (int i = 0; i < paquet.size(); i++) {
                    q.setParameter(i + 2, paquet.get(i));
                }
                List<Object[]> rows = q.getResultList();
                for (Object[] r : rows) {
                    if (r[0] == null || r[1] == null) {
                        continue;
                    }
                    // Le chemin unitaire retenait la premiere ligne rencontree : on conserve ce choix.
                    resultat.putIfAbsent(String.valueOf(r[0]), dates ? toDate(r[1]) : r[1]);
                }
            } catch (Exception e) {
                LOG.log(Level.SEVERE, "lireEnLot", e);
            }
        }
        return resultat;
    }

    private Date toDate(Object valeur) {
        if (valeur instanceof Timestamp) {
            return new Date(((Timestamp) valeur).getTime());
        }
        return valeur instanceof Date ? (Date) valeur : null;
    }

    // Date de la derniere entree en stock d'un produit pour l'emplacement de l'utilisateur
    private Date dateDerniereEntree(String idProduit, String empl) {
        try {
            Query q = getEntityManager().createQuery(
                    "SELECT t.dtCREATED FROM TWarehouse t WHERE t.lgUSERID.lgEMPLACEMENTID.lgEMPLACEMENTID = ?1 AND t.lgFAMILLEID.lgFAMILLEID = ?2 ORDER BY t.dtCREATED DESC");
            q.setMaxResults(1);
            q.setParameter(1, empl);
            q.setParameter(2, idProduit);
            return (Date) q.getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Restreint la liste aux produits restes SANS VENTE pendant N mois a partir de LEUR PROPRE derniere entree.
     *
     * <p>
     * La regle est individuelle : chaque produit a sa fenetre, qui commence a sa derniere entree en stock et dure N
     * mois. Le produit n'est retenu que si aucune vente cloturee, non annulee et positive n'y figure.
     *
     * <p>
     * Deux exclusions volontaires :
     * <ul>
     * <li>un produit SANS AUCUNE entree en stock n'a pas de fenetre calculable : il est ecarte ;</li>
     * <li>un produit dont les N mois ne sont pas ENTIEREMENT ECOULES a la date de fin ne peut pas etre declare non
     * vendu pendant N mois - sans cela un produit entre hier serait classe a tort.</li>
     * </ul>
     *
     * <p>
     * Le resultat est une liste d'identifiants, appliquee a l'identique a la liste paginee ET au comptage : la
     * pagination reste ainsi coherente avec les lignes affichees.
     */
    private List<String> famillesSansVenteApresDerniereEntree(String empId, int nombreMois, String dtEnd) {
        String sql = "SELECT e.lg_FAMILLE_ID FROM ("
                + "   SELECT w.lg_FAMILLE_ID AS lg_FAMILLE_ID, MAX(w.dt_CREATED) AS derniere"
                + "     FROM t_warehouse w" + "     JOIN t_user wu ON wu.lg_USER_ID = w.lg_USER_ID"
                + "    WHERE wu.lg_EMPLACEMENT_ID = ?1" + "    GROUP BY w.lg_FAMILLE_ID"
                // Les N mois doivent etre entierement ecoules a la date de fin du rapport. Ce filtre
                // est pose ICI, sur le regroupement, et non plus dans le WHERE exterieur : les produits
                // dont la fenetre n'est pas close sont ainsi ecartes AVANT la recherche de vente, qui
                // ne s'execute donc que sur les produits reellement candidats. Regle inchangee.
                + "   HAVING DATE_ADD(MAX(w.dt_CREATED), INTERVAL ?2 MONTH) <= ?3" + ") e" + " WHERE NOT EXISTS ("
                + "       SELECT 1 FROM t_preenregistrement_detail d"
                + "         JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID"
                + "         JOIN t_user pu ON pu.lg_USER_ID = p.lg_USER_ID"
                + "        WHERE d.lg_FAMILLE_ID = e.lg_FAMILLE_ID" + "          AND pu.lg_EMPLACEMENT_ID = ?1"
                + "          AND p.str_STATUT = '" + DateConverter.STATUT_IS_CLOSED + "'"
                + "          AND p.b_IS_CANCEL = 0" + "          AND p.int_PRICE > 0"
                + "          AND p.dt_UPDATED >= e.derniere"
                + "          AND p.dt_UPDATED < DATE_ADD(e.derniere, INTERVAL ?2 MONTH))";
        try {
            Query q = getEntityManager().createNativeQuery(sql);
            q.setParameter(1, empId);
            q.setParameter(2, nombreMois);
            q.setParameter(3, Timestamp.valueOf(LocalDate.parse(dtEnd).plusDays(1).atStartOfDay()));
            @SuppressWarnings("unchecked")
            List<Object> rows = q.getResultList();
            List<String> ids = new ArrayList<>(rows.size());
            for (Object r : rows) {
                if (r != null) {
                    ids.add(String.valueOf(r));
                }
            }
            return ids;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "famillesSansVenteApresDerniereEntree", e);
            return new ArrayList<>();
        }
    }

    /**
     * Ajoute la restriction "non vendu pendant N mois apres l'entree", si un nombre de mois est demande.
     *
     * <p>
     * Aucun produit eligible signifie une liste vide, et non une absence de filtre : la condition posee est alors
     * toujours fausse.
     */
    private void addMoisDerniereEntreePredicate(CriteriaBuilder cb, Root<TFamille> root, String empId, int nombreMois,
            String dtEnd, List<Predicate> predicates, List<String> eligiblesDejaCalcules) {
        if (nombreMois <= 0) {
            return;
        }
        // Le comptage et la page appliquent la MEME liste. Quand l'appelant l'a deja calculee, on la
        // reutilise telle quelle : sans cela la regle etait evaluee deux fois par affichage.
        List<String> eligibles = eligiblesDejaCalcules != null ? eligiblesDejaCalcules
                : famillesSansVenteApresDerniereEntree(empId, nombreMois, dtEnd);
        if (eligibles.isEmpty()) {
            predicates.add(cb.disjunction());
            return;
        }
        predicates.add(root.get(TFamille_.lgFAMILLEID).in(eligibles));
    }

    public Long statsArticlesInvendus(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste, final int stock, MargeEnum stockFiltre) {
        return statsArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste, stock, stockFiltre,
                0);
    }

    public Long statsArticlesInvendus(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste, final int stock, MargeEnum stockFiltre, int nombreMois) {
        return statsArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste, stock, stockFiltre,
                nombreMois, null);
    }

    private Long statsArticlesInvendus(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste, final int stock, MargeEnum stockFiltre, int nombreMois,
            List<String> eligiblesDejaCalcules) {
        try {
            String empId = u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            CriteriaBuilder cb = getEntityManager().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TFamille> root = cq.from(TFamille.class);
            Join<TFamille, TFamilleStock> fa = root.join("tFamilleStockCollection", JoinType.INNER);
            cq.select(cb.countDistinct(root));
            Subquery<String> sub = cq.subquery(String.class);
            Root<TPreenregistrementDetail> subroot = sub.from(TPreenregistrementDetail.class);
            sub.select(subroot.get(TPreenregistrementDetail_.lgFAMILLEID).get(TFamille_.lgFAMILLEID));
            List<Predicate> predicatesSubQuery = statsArticlesInvendusSubQueryPredicats(cb, subroot, dtStart, dtEnd,
                    empId);
            sub.where(predicatesSubQuery.toArray(Predicate[]::new));
            List<Predicate> predicates = statsArticlesInvendusPredicats(cb, root, fa, query, codeFamile, codeRayon,
                    codeGrossiste, empId, stockFiltre, stock);
            predicates.add(cb.not(cb.in(root.get(TFamille_.lgFAMILLEID)).value(sub)));
            addMoisDerniereEntreePredicate(cb, root, empId, nombreMois, dtEnd, predicates, eligiblesDejaCalcules);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = getEntityManager().createQuery(cq);
            // getSingleResult() etait appele deux fois : la requete de comptage partait donc en
            // double a chaque affichage. Une seule execution suffit.
            Object resultat = q.getSingleResult();
            return resultat != null ? (Long) resultat : 0L;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "statsArticlesInvendus ---->> ", e);
            return 0l;
        }
    }

    @Override
    public List<ArticleDTO> articlesInvendusTous(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste, int stock, MargeEnum stockFiltre, int nombreMois) {
        return findAllArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste, stock,
                stockFiltre, nombreMois);
    }

    private List<ArticleDTO> findAllArticlesInvendus(String dtStart, String dtEnd, String codeFamile, String query,
            TUser u, String codeRayon, String codeGrossiste, int stock, MargeEnum stockFiltre, int nombreMois) {

        // all = true pour ignorer start/limit
        return statsArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste, stock, stockFiltre,
                0, 0, true, nombreMois);
    }

    private List<String> getArticlesInvendusIds(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste, int stock, MargeEnum stockFiltre, int nombreMois) {

        return findAllArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste, stock,
                stockFiltre, nombreMois).stream().map(ArticleDTO::getId) // ArticleDTO a déjà getId() (tu l’utilises
                                                                         // dans
                        // dateDerniereVente/stockProduit)
                        .collect(Collectors.toList());
    }

    @Override
    public byte[] exportArticlesInvendusCsv(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste, int stock, MargeEnum stockFiltre, int nombreMois)
            throws IOException {

        List<ArticleDTO> data = findAllArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste,
                stock, stockFiltre, nombreMois);

        LocalDate d1 = LocalDate.parse(dtStart); // "yyyy-MM-dd"
        LocalDate d2 = LocalDate.parse(dtEnd);

        String title = "Articles invendus du " + d1.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + " au "
                + d2.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));

        String[] headers = { "Code CIP", "Libellé", "Prix vente", "Prix achat", "Stock", "Date dernière vente",
                "Heure dernière vente" };

        byte[] csvData = csvExportService.createCsvReport(title, headers, data, dto -> new String[] { dto.getCode(), // CIP
                dto.getLibelle(), // Libellé
                String.valueOf(dto.getPrixVente()), // Prix vente
                String.valueOf(dto.getPrixAchat()), // Prix achat
                String.valueOf(dto.getStock()), // Stock
                dto.getLastDate() != null ? dto.getLastDate() : "",
                dto.getLastHour() != null ? dto.getLastHour() : "" });

        return csvExportService.addUtf8Bom(csvData);
    }

    @Override
    public byte[] exportArticlesInvendusExcel(String dtStart, String dtEnd, String codeFamile, String query, TUser u,
            String codeRayon, String codeGrossiste, int stock, MargeEnum stockFiltre, int nombreMois)
            throws IOException {

        List<ArticleDTO> data = findAllArticlesInvendus(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste,
                stock, stockFiltre, nombreMois);

        LocalDate d1 = LocalDate.parse(dtStart);
        LocalDate d2 = LocalDate.parse(dtEnd);

        String title = "Articles invendus du " + d1.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + " au "
                + d2.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));

        // Date et heure reunies en une seule colonne, comme sur l'edition PDF : deux colonnes
        // pour une meme information prenaient de la place sans rien apporter. La derniere entree
        // en stock, deja calculee et affichee a l'ecran, manquait a l'export.
        String[] headers = { "Code CIP", "Libellé", "Prix vente", "Prix achat", "Stock", "Dernière entrée",
                "Dernière vente" };

        return reportExcelExportService.createExcelReport(title, headers, data, (row, dto) -> {
            int col = 0;
            row.createCell(col++).setCellValue(dto.getCode());
            row.createCell(col++).setCellValue(dto.getLibelle());
            row.createCell(col++).setCellValue(dto.getPrixVente());
            row.createCell(col++).setCellValue(dto.getPrixAchat());
            row.createCell(col++).setCellValue(dto.getStock());
            row.createCell(col++).setCellValue(dto.getDateEntree() != null ? dto.getDateEntree() : "");
            row.createCell(col++).setCellValue(dateEtHeure(dto.getLastDate(), dto.getLastHour()));
        });
    }

    /** "06/11/2025" + "18:18" -> "06/11/2025 18:18". Sans date, la cellule reste vide. */
    private String dateEtHeure(String date, String heure) {
        if (StringUtils.isBlank(date)) {
            return "";
        }
        return StringUtils.isBlank(heure) ? date : date + " " + heure;
    }

    @Override
    public JSONObject createInventaireArticlesInvendus(String dtStart, String dtEnd, String codeFamile, String query,
            TUser u, String codeRayon, String codeGrossiste, int stock, MargeEnum stockFiltre, int nombreMois)
            throws JSONException {

        List<String> ids = getArticlesInvendusIds(dtStart, dtEnd, codeFamile, query, u, codeRayon, codeGrossiste, stock,
                stockFiltre, nombreMois);

        if (ids.isEmpty()) {
            return new JSONObject().put("count", 0);
        }

        LocalDate d1 = LocalDate.parse(dtStart);
        LocalDate d2 = LocalDate.parse(dtEnd);

        String title = "Inventaire articles invendus du " + d1.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))
                + " au " + d2.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));

        int count = inventaireService.create(Set.copyOf(ids), title);

        return new JSONObject().put("count", count);
    }

}
