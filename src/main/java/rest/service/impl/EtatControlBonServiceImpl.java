package rest.service.impl;

import commonTasks.dto.VenteTiersPayantsDTO;
import dal.MvtTransaction;
import dal.TBonLivraison;
import dal.TBonLivraisonDetail;
import dal.TBonLivraisonDetail_;
import dal.TBonLivraison_;
import dal.TUser_;
import dal.TFamille_;
import dal.TGrossiste;
import dal.TGrossiste_;
import dal.TOrder;
import dal.TOrder_;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Map;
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
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import javax.persistence.metamodel.SingularAttribute;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.EtatControlBonService;
import rest.service.ExcelGeneratorService;
import rest.service.dto.AchatGrossisteMensuelDTO;
import rest.service.dto.EtatAnnuelDTO;
import rest.service.dto.EtatAnnuelWrapperDTO;
import rest.service.dto.EtatControlAnnuelDTO;
import rest.service.dto.EtatControlAnnuelWrapperDTO;
import rest.service.dto.EtatControlBon;
import rest.service.dto.EtatControlBonEditDto;
import rest.service.dto.GenericExcelDTO;
import rest.service.dto.ResumeLignes;
import rest.service.dto.builder.EtatControlBonBuilder;
import util.Constant;
import dal.enumeration.TypeLog;
import rest.service.impl.achats.ModificationBl;
import util.FunctionUtils;

/**
 *
 * @author koben
 */
@Stateless
public class EtatControlBonServiceImpl implements EtatControlBonService {

    private static final Logger LOG = Logger.getLogger(EtatControlBonServiceImpl.class.getName());
    // Bornes de dates comparees directement a la colonne (>= debut, < fin+1j) pour rester "sargable"
    // (utilisation de l'index sur dt_DATE_LIVRAISON), conformement au standard du projet.
    // La table derivee "item" est filtree sur la meme periode/statut afin de ne plus agreger
    // tout l'historique de t_bon_livraison_detail (cause principale de la lenteur).
    // LEFT JOIN groupefournisseur : un grossiste sans groupe reste inclus dans l'etat.
    private static final String BON_ANNUEL_SQL = " SELECT {groupByLibelle} AS groupByLibelle, SUM(b.`int_MHT`) AS montantHtaxe,SUM(b.`int_TVA`) montantTaxe, SUM(b.`int_HTTC`) montantTtc,COUNT(b.`lg_BON_LIVRAISON_ID`) AS nbreBon, IFNULL(SUM(item.itemPrixVente),0) AS montantVenteTtc, IFNULL(SUM(item.itemAvoir),0) AS montantAvoir "
            + " FROM t_bon_livraison b JOIN t_order o ON b.`lg_ORDER_ID`=o.`lg_ORDER_ID` JOIN t_grossiste g ON o.`lg_GROSSISTE_ID`=g.`lg_GROSSISTE_ID` LEFT JOIN groupefournisseur gp ON g.`groupeId`=gp.id "
            + " LEFT JOIN (SELECT d.`lg_BON_LIVRAISON_ID` AS bonId, SUM(d.`int_PRIX_VENTE`* d.`int_QTE_RECUE`) AS itemPrixVente, SUM(IFNULL(d.`int_QTE_RETURN`,0)* d.`int_PAF`) AS itemAvoir FROM t_bon_livraison_detail d JOIN t_bon_livraison b2 ON d.`lg_BON_LIVRAISON_ID`=b2.`lg_BON_LIVRAISON_ID` WHERE b2.`dt_DATE_LIVRAISON` >= ?1 AND b2.`dt_DATE_LIVRAISON` < ?2 AND b2.`str_STATUT`='is_Closed' GROUP BY bonId) AS item ON item.bonId=b.`lg_BON_LIVRAISON_ID` "
            + " WHERE b.`dt_DATE_LIVRAISON` >= ?3 AND b.`dt_DATE_LIVRAISON` < ?4 AND b.`str_STATUT`='is_Closed'"
            /* livre non facture : une facture recue est un BL sans ligne ; les autres BL gardent la regle d'avant */
            + " AND (item.bonId IS NOT NULL OR EXISTS (SELECT 1 FROM t_bl_non_facture_operation nf WHERE nf.bl_facture_id = b.`lg_BON_LIVRAISON_ID`))"
            + " {grossisteIdClose} {groupeIdClose} GROUP BY groupByLibelle ";

    private static final String ACHAT_MENSUEL_SQL = " SELECT g.`lg_GROSSISTE_ID` AS grossisteId, g.`str_LIBELLE` AS libelle, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=1 THEN b.{amountColumn} ELSE 0 END) AS janvier, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=2 THEN b.{amountColumn} ELSE 0 END) AS fevrier, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=3 THEN b.{amountColumn} ELSE 0 END) AS mars, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=4 THEN b.{amountColumn} ELSE 0 END) AS avril, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=5 THEN b.{amountColumn} ELSE 0 END) AS mai, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=6 THEN b.{amountColumn} ELSE 0 END) AS juin, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=7 THEN b.{amountColumn} ELSE 0 END) AS juillet, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=8 THEN b.{amountColumn} ELSE 0 END) AS aout, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=9 THEN b.{amountColumn} ELSE 0 END) AS septembre, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=10 THEN b.{amountColumn} ELSE 0 END) AS octobre, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=11 THEN b.{amountColumn} ELSE 0 END) AS novembre, "
            + " SUM(CASE WHEN MONTH(b.`dt_DATE_LIVRAISON`)=12 THEN b.{amountColumn} ELSE 0 END) AS decembre, "
            + " SUM(b.{amountColumn}) AS total "
            + " FROM t_bon_livraison b JOIN t_order o ON b.`lg_ORDER_ID`=o.`lg_ORDER_ID` JOIN t_grossiste g ON o.`lg_GROSSISTE_ID`=g.`lg_GROSSISTE_ID` "
            + " WHERE b.`dt_DATE_LIVRAISON` >= ?1 AND b.`dt_DATE_LIVRAISON` < ?2 AND b.`str_STATUT`='is_Closed' "
            + " GROUP BY g.`lg_GROSSISTE_ID`, g.`str_LIBELLE` ORDER BY libelle ";
    private static final String BON_ETATANNUEL_SQL = "SELECT YEAR(b.`dt_DATE_LIVRAISON`) AS annee, MONTH(b.`dt_DATE_LIVRAISON`) AS mois, SUM(b.`int_MHT`) AS montantHtaxe,SUM(b.`int_TVA`) montantTaxe, sum(b.`int_HTTC`) montantTtc  FROM  t_bon_livraison b\n"
            + " WHERE  YEAR(b.`dt_DATE_LIVRAISON`) BETWEEN  ?1 AND ?2  AND b.`str_STATUT`='is_Closed' GROUP BY annee,mois";
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private static final String DELETE = "delete";
    // Type de filtre sur la date : "ENTREE" => dt_CREATED (date d'entree en stock),
    // sinon (defaut) => dt_DATE_LIVRAISON (date du BL). Pas de regression : valeur absente = comportement actuel.
    private static final String DATE_TYPE_ENTREE = "ENTREE";
    @EJB
    private ExcelGeneratorService excelGeneratorService;
    /** Plan du 19/11, point 16 : « Regler les BL » passe par le cumul et l'historique des reglements fournisseurs. */
    @EJB
    private rest.service.ReglementFournisseurService reglementFournisseurService;
    @EJB
    private HorlogeVeille horlogeVeille;
    @EJB
    private ControleTvaBlService controleTvaBl;

    /**
     * Journal du support du 03/11 : une date videe a l'ecran (ou absente) donnait une erreur. Elle vaut la date du
     * jour, comme a l'ouverture de l'ecran.
     */
    static LocalDate jour(String date) {
        return StringUtils.isBlank(date) ? LocalDate.now() : LocalDate.parse(date.trim());
    }

    /** Bornes de la periode : du debut du premier jour (inclus) au debut du lendemain du dernier (exclu). */
    static Date[] bornes(LocalDate debut, LocalDate fin) {
        return new Date[] { java.sql.Timestamp.valueOf(debut.atStartOfDay()),
                java.sql.Timestamp.valueOf(fin.plusDays(1).atStartOfDay()) };
    }

    /**
     * Periode rappelee en tete de l'impression : les dates retenues par la liste (une date videe vaut la date du jour),
     * et non les dates saisies, faute de quoi l'etat imprimait « Periode du au ».
     */
    public static String periode(String dtStart, String dtEnd) {
        return "Période du " + jour(dtStart) + " au " + jour(dtEnd);
    }

    private SingularAttribute<TBonLivraison, Date> dateAttribute(String dateType) {
        return DATE_TYPE_ENTREE.equalsIgnoreCase(dateType) ? TBonLivraison_.dtCREATED : TBonLivraison_.dtDATELIVRAISON;
    }

    @Override
    public List<EtatControlBon> list(boolean fullAuth, String search, String dtStart, String dtEnd, String grossisteId,
            int start, int limit, boolean all, String dateType) {
        return lister(fullAuth, search, dtStart, dtEnd, grossisteId, start, limit, all, dateType, null, true, false);
    }

    /**
     * @param avecLignes
     *            false (demande du 14/11) : en-tetes seuls, sans les lignes ni les produits ; le statut du controle,
     *            l'avoir, l'ecart et le nombre de lignes sont agreges en base (voir {@link #resumes}).
     */
    private List<EtatControlBon> lister(boolean fullAuth, String search, String dtStart, String dtEnd,
            String grossisteId, int start, int limit, boolean all, String dateType, String userId, boolean avecLignes,
            boolean croissant) {

        SingularAttribute<TBonLivraison, Date> dateAttr = dateAttribute(dateType);
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<TBonLivraison> cq = cb.createQuery(TBonLivraison.class);
        Root<TBonLivraison> root = cq.from(TBonLivraison.class);
        cq.select(root).distinct(true).orderBy(ordre(cb, root, dateAttr, croissant));
        List<Predicate> predicates = listPredicates(cb, root, jour(dtStart), jour(dtEnd), grossisteId, search, dateAttr,
                userId);
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        TypedQuery<TBonLivraison> q = em.createQuery(cq);
        if (!all) {
            q.setFirstResult(start);
            q.setMaxResults(limit);

        }
        return mettreEnForme(q.getResultList(), fullAuth, avecLignes);
    }

    /**
     * Demande du 14/11 : la date du BL n'a pas d'heure (minuit) ; triee sur elle seule, une page de 20 sur des BL du
     * meme jour n'avait pas d'ordre garanti et un BL pouvait paraitre sur deux pages, ou sur aucune. Departage par la
     * date d'entree, puis par l'identifiant.
     */
    private static List<javax.persistence.criteria.Order> ordre(CriteriaBuilder cb, Root<TBonLivraison> root,
            SingularAttribute<TBonLivraison, Date> dateAttr, boolean croissant) {
        /* demande du 28/12 : sens au choix ; les departages suivent, l'ordre croissant est l'exact inverse */
        if (croissant) {
            return java.util.Arrays.asList(cb.asc(root.get(dateAttr)), cb.asc(root.get(TBonLivraison_.dtCREATED)),
                    cb.asc(root.get(TBonLivraison_.lgBONLIVRAISONID)));
        }
        return java.util.Arrays.asList(cb.desc(root.get(dateAttr)), cb.desc(root.get(TBonLivraison_.dtCREATED)),
                cb.desc(root.get(TBonLivraison_.lgBONLIVRAISONID)));
    }

    private List<EtatControlBon> mettreEnForme(List<TBonLivraison> trouves, boolean fullAuth, boolean avecLignes) {
        // Un bon dont la commande a disparu est ecarte plutot que de faire echouer tout l'ecran
        // (voir EtatControlBonBuilder.build).
        Map<String, ResumeLignes> resumes = avecLignes ? null
                : resumes(trouves.stream().map(TBonLivraison::getLgBONLIVRAISONID).collect(Collectors.toList()));
        List<EtatControlBon> bons = trouves.stream()
                .map(b -> avecLignes ? EtatControlBonBuilder.build(b)
                        : EtatControlBonBuilder.buildEntete(b, resumes.get(b.getLgBONLIVRAISONID())))
                .filter(Objects::nonNull)
                .peek(e1 -> e1.setReturnFullBl((!DELETE.equals(e1.getStrSTATUT()) && e1.getIntHTTC() > 0) && fullAuth))
                .collect(Collectors.toList());
        /* 30/12 : un BL dont des boites sont en retour fournisseur ne s'annule plus en entier */
        List<String> annulables = bons.stream().filter(EtatControlBon::isReturnFullBl)
                .map(EtatControlBon::getLgBONLIVRAISONID).collect(Collectors.toList());
        Map<String, String> refus = rest.service.impl.retour.RetoursDuBl.refus(em, annulables);
        /* Codex 5, point 6 : BL portant une fiche absorbee par une fusion, refuse avant le clic */
        rest.service.impl.fusion.FusionProduitService.blAvecFicheAbsorbee(em, annulables).forEach((bl, cip) -> refus
                .putIfAbsent(bl, rest.service.impl.fusion.FusionProduitService.messageBlFicheAbsorbee(cip)));
        for (EtatControlBon b : bons) {
            String r = refus.get(b.getLgBONLIVRAISONID());
            if (r != null) {
                b.setReturnFullBl(false);
                b.setRefusAnnulation(r);
            }
        }
        /* retours du 10/10 (Q11) : qui a controle (application mobile), quand, combien d'ecarts */
        Map<String, org.json.JSONObject> controles = rest.service.impl.controle.ControleBl.parBl(em,
                bons.stream().map(EtatControlBon::getLgBONLIVRAISONID).collect(Collectors.toList()));
        for (EtatControlBon b : bons) {
            org.json.JSONObject c = controles.get(b.getLgBONLIVRAISONID());
            if (c != null) {
                b.setControleResume(rest.service.impl.controle.ControleBl.resume(c));
                b.setControlePar(c.optString("par"));
                b.setControleLe(c.optString("le"));
                b.setControleEcarts(c.optInt("ecarts"));
            }
        }
        /*
         * plan du 08/11, point 20 : le controleur de chaque ligne, pour la fenetre « Voir le detail du controle »
         * (en-tetes seuls : lu avec les lignes, a l'ouverture du detail)
         */
        Map<String, org.json.JSONObject> parLigne = !avecLignes ? new java.util.HashMap<>()
                : rest.service.impl.controle.ControleBl.parLigne(em,
                        bons.stream().map(EtatControlBon::getLgBONLIVRAISONID).collect(Collectors.toList()));
        for (EtatControlBon b : bons) {
            if (b.getBonLivraisonDetails() == null) {
                continue;
            }
            for (rest.service.dto.BonLivraisonDetail d : b.getBonLivraisonDetails()) {
                org.json.JSONObject c = parLigne.get(d.getLgBONLIVRAISONDETAIL());
                if (c != null) {
                    d.setControlePar(c.optString("par"));
                    d.setControleLe(c.optString("le"));
                }
            }
        }
        manquants(bons);
        /* plan du 19/11, point 16 : reste a payer, meme regle que l'onglet « Reglements fournisseurs » */
        LocalDate depart = rest.service.impl.achats.ReglementFournisseurServiceImpl.depart(em);
        Map<String, TBonLivraison> parId = new java.util.HashMap<>();
        trouves.forEach(t -> parId.put(t.getLgBONLIVRAISONID(), t));
        for (EtatControlBon b : bons) {
            TBonLivraison t = parId.get(b.getLgBONLIVRAISONID());
            b.setResteAPayer(rest.service.impl.achats.ReglementFournisseurServiceImpl.restantAffiche(t, depart));
            b.setAvantSuivi(t != null && t.getDtDATELIVRAISON() != null && b.getResteAPayer() != null
                    && jourDe(t.getDtDATELIVRAISON()).isBefore(depart));
        }
        return bons;
    }

    /**
     * Rapport du 26/10, § 21, L23 : avec un filtre de statut ou d'ecart, toute la periode etait chargee et mise en
     * forme (bons, lignes, produits et leurs rattachements) avant d'etre filtree puis paginee : plus de 20 s sur une
     * longue periode. Le statut et l'ecart se calculent desormais sur une lecture legere des lignes (quatre colonnes),
     * avec les memes regles ; seuls les bons de la page affichee sont ensuite charges et mis en forme.
     *
     * <p>
     * Les bons que la mise en forme ecarte (grossiste ou operateur introuvable, voir EtatControlBonBuilder.build) le
     * sont ici des la requete, pour garder le meme total.
     */
    private List<String> idsFiltres(rest.service.filtre.FiltresControleAchat filtres, String search, String dtStart,
            String dtEnd, String grossisteId, String dateType, String userId) {
        SingularAttribute<TBonLivraison, Date> dateAttr = dateAttribute(dateType);
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Tuple> cq = cb.createTupleQuery();
        Root<TBonLivraison> root = cq.from(TBonLivraison.class);
        cq.multiselect(root.get(TBonLivraison_.lgBONLIVRAISONID), root.get(dateAttr),
                root.get(TBonLivraison_.dtCREATED)).distinct(true)
                .orderBy(ordre(cb, root, dateAttr, filtres.isCroissant()));
        List<Predicate> predicates = listPredicates(cb, root, jour(dtStart), jour(dtEnd), grossisteId, search, dateAttr,
                userId);
        predicates.add(cb
                .isNotNull(root.get(TBonLivraison_.lgORDERID).get(TOrder_.lgGROSSISTEID).get(TGrossiste_.strLIBELLE)));
        predicates.add(cb.isNotNull(root.get(TBonLivraison_.lgUSERID).get(TUser_.strLASTNAME)));
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        List<String> ids = em.createQuery(cq).getResultList().stream().map(t -> t.get(0, String.class))
                .collect(Collectors.toList());

        /* demande du 14/11 : statut et ecart agreges en base (memes regles, voir ResumeLignes) */
        Map<String, ResumeLignes> resumes = resumes(ids);
        List<EtatControlBon> legers = new ArrayList<>(ids.size());
        for (String id : ids) {
            ResumeLignes r = resumes.getOrDefault(id, ResumeLignes.VIDE);
            legers.add(
                    EtatControlBon.builder().lgBONLIVRAISONID(id).checked(r.statut()).avecEcart(r.isEcart()).build());
        }
        return filtres.appliquer(legers).stream().map(EtatControlBon::getLgBONLIVRAISONID).collect(Collectors.toList());
    }

    /** Les bons demandes, mis en forme, dans l'ordre des identifiants. */
    private List<EtatControlBon> charger(List<String> ids, boolean fullAuth, boolean avecLignes) {
        if (ids.isEmpty()) {
            return new ArrayList<>();
        }
        Map<String, TBonLivraison> parId = em
                .createQuery("SELECT b FROM TBonLivraison b WHERE b.lgBONLIVRAISONID IN :ids", TBonLivraison.class)
                .setParameter("ids", ids).getResultList().stream()
                .collect(Collectors.toMap(TBonLivraison::getLgBONLIVRAISONID, b -> b));
        return mettreEnForme(ids.stream().map(parId::get).filter(Objects::nonNull).collect(Collectors.toList()),
                fullAuth, avecLignes);
    }

    /**
     * Resume des lignes de chaque bon (statut du controle, avoir, ecart, nombre de lignes), en une requete par paquet
     * de 500 bons. Memes regles que EtatControlBonBuilder et FiltresControleAchat : voir {@link ResumeLignes}. Un bon
     * sans ligne n'a pas d'entree.
     */
    @SuppressWarnings("unchecked")
    private Map<String, ResumeLignes> resumes(List<String> bonIds) {
        Map<String, ResumeLignes> r = new java.util.HashMap<>();
        for (int i = 0; i < bonIds.size(); i += 500) {
            List<String> paquet = bonIds.subList(i, Math.min(bonIds.size(), i + 500));
            List<Object[]> lignes = em.createNativeQuery(RESUME_LIGNES_SQL).setParameter(1, paquet).getResultList();
            for (Object[] l : lignes) {
                r.put(String.valueOf(l[0]), new ResumeLignes(entier(l[1]), entier(l[2]) > 0, entier(l[3]) > 0,
                        entier(l[4]), entier(l[5]) > 0));
            }
        }
        return r;
    }

    private static int entier(Object o) {
        if (o instanceof Boolean) {
            return ((Boolean) o) ? 1 : 0;
        }
        return o == null ? 0 : ((Number) o).intValue();
    }

    static final String RESUME_LIGNES_SQL = "SELECT d.lg_BON_LIVRAISON_ID, COUNT(*),"
            + " MAX(CASE WHEN d.`checked` = 1 OR d.quantite_controle > 0 THEN 1 ELSE 0 END),"
            + " MIN(CASE WHEN d.`checked` = 1 OR (d.quantite_controle IS NOT NULL AND d.int_QTE_RECUE IS NOT NULL"
            + " AND d.quantite_controle >= d.int_QTE_RECUE) THEN 1 ELSE 0 END),"
            + " SUM(CASE WHEN d.int_QTE_RETURN IS NOT NULL THEN d.int_QTE_RETURN * d.int_PAF ELSE 0 END),"
            + " MAX(CASE WHEN d.quantite_controle > 0 AND d.int_QTE_RECUE IS NOT NULL"
            + " AND d.quantite_controle <> d.int_QTE_RECUE THEN 1 ELSE 0 END)"
            + " FROM t_bon_livraison_detail d WHERE d.lg_BON_LIVRAISON_ID IN (?1) GROUP BY d.lg_BON_LIVRAISON_ID";

    /**
     * Lignes d'un bon, chargees a la demande quand on ouvre son detail (demande du 14/11). Une seule requete : la
     * ligne, son produit et son emplacement ; memes champs que les lignes que portait la liste complete, controleur de
     * la ligne compris (plan du 08/11, point 20).
     */
    @Override
    @SuppressWarnings("unchecked")
    public JSONObject lignesDuBon(String bonId) {
        org.json.JSONArray data = new org.json.JSONArray();
        if (StringUtils.isBlank(bonId)) {
            return new JSONObject().put("success", false).put("total", 0).put("data", data);
        }
        List<Object[]> lignes = em.createNativeQuery(LIGNES_DU_BON_SQL).setParameter(1, bonId.trim()).getResultList();
        Map<String, org.json.JSONObject> controleurs = rest.service.impl.controle.ControleBl.parLigne(em,
                java.util.Collections.singletonList(bonId.trim()));
        /* demande 89 : explication de l'ecart donnee au pointage */
        Map<String, rest.service.impl.controle.ExplicationsBl.Explication> explications = rest.service.impl.controle.ExplicationsBl
                .parLigne(em, bonId.trim());
        for (Object[] l : lignes) {
            JSONObject produit = new JSONObject().put("intCIP", texte(l[1])).put("strNAME", texte(l[2]))
                    .put("strDESCRIPTION", texte(l[3])).put("intEAN13", texte(l[4]));
            JSONObject ligne = new JSONObject().put("lgBONLIVRAISONDETAIL", l[0]).put("produit", produit)
                    .put("intQTECMDE", nombre(l[5])).put("intQTERECUE", nombre(l[6])).put("intQTEUG", nombre(l[7]))
                    .put("intQTERETURN", nombre(l[8])).put("intQTEMANQUANT", nombre(l[9])).put("intPAF", nombre(l[10]))
                    .put("intPAREEL", nombre(l[11])).put("intPRIXVENTE", nombre(l[12]))
                    .put("intPRIXREFERENCE", nombre(l[13])).put("intINITSTOCK", nombre(l[14]))
                    .put("prixTarif", nombre(l[15])).put("prixUni", nombre(l[16]))
                    .put("quantiteControle", nombre(l[17])).put("checked", entier(l[18]) > 0)
                    .put("lgZONEGEONom", texte(l[19]));
            if (l[8] != null && l[10] != null) {
                ligne.put("montantAvoir", entier(l[8]) * entier(l[10]));
            }
            org.json.JSONObject c = controleurs.get(String.valueOf(l[0]));
            if (c != null) {
                ligne.put("controlePar", c.optString("par")).put("controleLe", c.optString("le"));
            }
            rest.service.impl.controle.ExplicationsBl.Explication x = explications.get(String.valueOf(l[0]));
            if (x != null) {
                ligne.put("explication", x.ecran());
            }
            data.put(ligne);
        }
        return new JSONObject().put("success", true).put("total", data.length()).put("data", data);
    }

    @Override
    public JSONObject enteteDuBon(String bonId) {
        if (StringUtils.isBlank(bonId)) {
            return null;
        }
        @SuppressWarnings("unchecked")
        List<Object[]> r = em.createNativeQuery("SELECT b.str_REF_LIVRAISON,"
                + " DATE_FORMAT(b.dt_DATE_LIVRAISON, '%d/%m/%Y'), g.str_LIBELLE FROM t_bon_livraison b"
                + " LEFT JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
                + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                + " WHERE b.lg_BON_LIVRAISON_ID = ?1").setParameter(1, bonId.trim()).getResultList();
        if (r.isEmpty()) {
            return null;
        }
        Object[] l = r.get(0);
        return new JSONObject().put("reference", l[0] == null ? "" : String.valueOf(l[0]))
                .put("date", l[1] == null ? "" : String.valueOf(l[1]))
                .put("grossiste", l[2] == null ? "" : String.valueOf(l[2]));
    }

    static final String LIGNES_DU_BON_SQL = "SELECT d.lg_BON_LIVRAISON_DETAIL, f.int_CIP, f.str_NAME,"
            + " f.str_DESCRIPTION, f.int_EAN13, d.int_QTE_CMDE, d.int_QTE_RECUE, d.int_QTE_UG, d.int_QTE_RETURN,"
            + " d.int_QTE_MANQUANT, d.int_PAF, d.int_PA_REEL, d.int_PRIX_VENTE, d.int_PRIX_REFERENCE,"
            + " d.int_INITSTOCK, d.prixTarif, d.prixUni, d.quantite_controle, d.`checked`, z.str_LIBELLEE"
            + " FROM t_bon_livraison_detail d LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
            + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = d.lg_ZONE_GEO_ID"
            + " WHERE d.lg_BON_LIVRAISON_ID = ?1 ORDER BY d.lg_BON_LIVRAISON_DETAIL";

    private static Object nombre(Object o) {
        return o == null ? JSONObject.NULL : ((Number) o).longValue();
    }

    private static Object texte(Object o) {
        return o == null ? JSONObject.NULL : String.valueOf(o);
    }

    /**
     * Demande 59 : manquants des BL entres au reçu (int_MANQUANT_RECEPTION renseigne), memes lignes que GET
     * v1/reception/{blId}/ecarts (reçu &lt; commande).
     */
    @SuppressWarnings("unchecked")
    private void manquants(List<EtatControlBon> bons) {
        Map<String, EtatControlBon> parId = new java.util.HashMap<>();
        bons.forEach(b -> parId.put(b.getLgBONLIVRAISONID(), b));
        List<String> ids = new ArrayList<>(parId.keySet());
        for (int i = 0; i < ids.size(); i += 500) {
            List<String> paquet = ids.subList(i, Math.min(ids.size(), i + 500));
            for (Object[] r : (List<Object[]>) em.createNativeQuery("SELECT d.lg_BON_LIVRAISON_ID,"
                    + " SUM(COALESCE(d.int_QTE_MANQUANT, 0)), COUNT(*),"
                    + " GROUP_CONCAT(CONCAT(f.str_NAME, ' : ', COALESCE(d.int_QTE_MANQUANT, 0))"
                    + "   ORDER BY f.str_NAME, d.lg_BON_LIVRAISON_DETAIL SEPARATOR ' ; ')"
                    + " FROM t_bon_livraison_detail d JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID"
                    + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                    + " WHERE d.lg_BON_LIVRAISON_ID IN (?1) AND b.int_MANQUANT_RECEPTION IS NOT NULL"
                    + " AND COALESCE(d.int_QTE_RECUE, 0) < COALESCE(d.int_QTE_CMDE, 0)"
                    + " GROUP BY d.lg_BON_LIVRAISON_ID").setParameter(1, paquet).getResultList()) {
                EtatControlBon b = parId.get(String.valueOf(r[0]));
                if (b != null) {
                    b.setManquants(((Number) r[1]).intValue());
                    b.setLignesManquantes(((Number) r[2]).intValue());
                    b.setManquantsDetail(r[3] == null ? "" : String.valueOf(r[3]));
                }
            }
        }
    }

    private long count(String search, String dtStart, String dtEnd, String grossisteId, String dateType,
            String userId) {
        CriteriaBuilder cb = em.getCriteriaBuilder();
        CriteriaQuery<Long> cq = cb.createQuery(Long.class);
        Root<TBonLivraison> root = cq.from(TBonLivraison.class);
        cq.select(cb.countDistinct(root));
        List<Predicate> predicates = listPredicates(cb, root, jour(dtStart), jour(dtEnd), grossisteId, search,
                dateAttribute(dateType), userId);
        cq.where(cb.and(predicates.toArray(Predicate[]::new)));
        TypedQuery<Long> q = em.createQuery(cq);
        return Objects.isNull(q.getSingleResult()) ? 0 : q.getSingleResult();

    }

    private List<Predicate> listPredicates(CriteriaBuilder cb, Root<TBonLivraison> root, LocalDate dtStart,
            LocalDate dtEnd, String grossisteId, String search, SingularAttribute<TBonLivraison, Date> dateAttr,
            String userId) {
        List<Predicate> predicates = new ArrayList<>();
        // Demandes des applications mobiles (point 26) : BL saisis par l'utilisateur choisi
        if (StringUtils.isNotBlank(userId) && !"ALL".equalsIgnoreCase(userId.trim())) {
            predicates.add(cb.equal(root.get(TBonLivraison_.lgUSERID).get(TUser_.lgUSERID), userId.trim()));
        }

        // On compare directement la colonne (TIMESTAMP) avec des bornes, sans l'envelopper dans DATE(...).
        // Cela rend le predicat "sargable" : MySQL peut utiliser l'index sur la colonne de date
        // au lieu de scanner toute la table (cause de la lenteur au chargement et en recherche).
        Date[] periode = bornes(dtStart, dtEnd);
        Date startInclusive = periode[0];
        Date endExclusive = periode[1];
        // Jointure INTERNE sur la commande : un bon dont la commande a disparu de la base ne peut
        // pas etre mis en forme (le grossiste se lit sur la commande), et le chargement paresseux
        // levait alors une exception qui remontait jusqu'a la ressource - l'ecran ENTIER repartait
        // en erreur a cause d'un seul bon incoherent. La jointure les ecarte des la requete, ce
        // qu'un rattrapage en Java ne peut pas faire : l'exception survient au commit.
        // Le meme predicat sert a la liste et au comptage : les deux doivent voir le meme ensemble.
        root.join(TBonLivraison_.lgORDERID, javax.persistence.criteria.JoinType.INNER);
        predicates.add(cb.equal(root.get(TBonLivraison_.strSTATUT), Constant.STATUT_IS_CLOSED));
        predicates.add(cb.greaterThanOrEqualTo(root.get(dateAttr), startInclusive));
        predicates.add(cb.lessThan(root.get(dateAttr), endExclusive));
        if (StringUtils.isNotEmpty(grossisteId)) {
            /* retours du 10/10 : filtre par groupe de grossistes = liste d'identifiants separes par des virgules */
            if (grossisteId.indexOf(',') >= 0) {
                predicates.add(root.get(TBonLivraison_.lgORDERID).get(TOrder_.lgGROSSISTEID)
                        .get(TGrossiste_.lgGROSSISTEID).in(java.util.Arrays.asList(grossisteId.split(","))));
            } else {
                predicates.add(cb.equal(
                        root.get(TBonLivraison_.lgORDERID).get(TOrder_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID),
                        grossisteId));
            }
        }
        if (StringUtils.isNotEmpty(search)) {
            /* retour du 31/10 : recherche « contient » (et non plus « commence par ») */
            search = "%" + search + "%";
            Join<TBonLivraison, TBonLivraisonDetail> join = root.join(TBonLivraison_.tBonLivraisonDetailCollection);
            predicates.add(cb.or(cb.like(root.get(TBonLivraison_.strREFLIVRAISON), search),
                    cb.like(root.get(TBonLivraison_.lgORDERID).get(TOrder_.strREFORDER), search),
                    cb.like(join.get(TBonLivraisonDetail_.lgFAMILLEID).get(TFamille_.intCIP), search),
                    cb.like(join.get(TBonLivraisonDetail_.lgFAMILLEID).get(TFamille_.strNAME), search)));
        }
        return predicates;
    }

    @Override
    public JSONObject list(boolean fullAuth, String search, String dtStart, String dtEnd, String grossisteId, int start,
            int limit, String dateType) {
        return listePaginee(fullAuth, search, dtStart, dtEnd, grossisteId, start, limit, dateType, null, true, false);
    }

    private JSONObject listePaginee(boolean fullAuth, String search, String dtStart, String dtEnd, String grossisteId,
            int start, int limit, String dateType, String userId, boolean avecLignes, boolean croissant) {
        long count = count(search, dtStart, dtEnd, grossisteId, dateType, userId);
        return FunctionUtils.returnData(lister(fullAuth, search, dtStart, dtEnd, grossisteId, start, limit, false,
                dateType, userId, avecLignes, croissant), count);
    }

    /**
     * Meme liste, filtree en outre par statut de controle et par presence d'ecarts (point 17).
     *
     * <p>
     * Ces deux criteres ne peuvent pas etre poses en base : le statut est calcule apres coup a partir des lignes du
     * bon, et l'ecart se lit en comparant la quantite controlee a la quantite recue. La liste complete est donc
     * chargee, filtree, PUIS paginee ; sans quoi les pages seraient inegales et le total faux. Sans critere, on retombe
     * sur la pagination en base, bien plus econome.
     */
    @Override
    public JSONObject list(boolean fullAuth, String search, String dtStart, String dtEnd, String grossisteId, int start,
            int limit, String dateType, String statutControle, String ecart) {
        return list(fullAuth, search, dtStart, dtEnd, grossisteId, start, limit, dateType, statutControle, ecart, null);
    }

    @Override
    public JSONObject list(boolean fullAuth, String search, String dtStart, String dtEnd, String grossisteId, int start,
            int limit, String dateType, String statutControle, String ecart, String userId) {
        return list(fullAuth, search, dtStart, dtEnd, grossisteId, start, limit, dateType, statutControle, ecart,
                userId, true);
    }

    @Override
    public JSONObject list(boolean fullAuth, String search, String dtStart, String dtEnd, String grossisteId, int start,
            int limit, String dateType, String statutControle, String ecart, String userId, boolean avecLignes) {
        return list(fullAuth, search, dtStart, dtEnd, grossisteId, start, limit, dateType,
                new rest.service.filtre.FiltresControleAchat(statutControle, ecart), userId, avecLignes);
    }

    @Override
    public java.util.Set<String> bonsTvaIncoherente(String dtStart, String dtEnd, String dateType,
            String emplacementId) {
        return controleTvaBl.idsATraiter(jour(dtStart), jour(dtEnd).plusDays(1),
                DATE_TYPE_ENTREE.equalsIgnoreCase(dateType), emplacementId);
    }

    @Override
    public JSONObject list(boolean fullAuth, String search, String dtStart, String dtEnd, String grossisteId, int start,
            int limit, String dateType, rest.service.filtre.FiltresControleAchat filtres, String userId,
            boolean avecLignes) {
        if (filtres.inactif()) {
            return listePaginee(fullAuth, search, dtStart, dtEnd, grossisteId, start, limit, dateType, userId,
                    avecLignes, filtres.isCroissant());
        }
        List<String> retenus = idsFiltres(filtres, search, dtStart, dtEnd, grossisteId, dateType, userId);
        int debut = Math.max(0, Math.min(start, retenus.size()));
        int fin = limit > 0 ? Math.min(debut + limit, retenus.size()) : retenus.size();
        return FunctionUtils.returnData(charger(retenus.subList(debut, fin), fullAuth, avecLignes), retenus.size());
    }

    /**
     * Nombre de BL que montre la liste avec les memes criteres (point 29 : accueil des applications), sans charger les
     * bons quand aucun filtre calcule (statut, ecart) n'est demande.
     */
    @Override
    public long nombre(String search, String dtStart, String dtEnd, String grossisteId, String dateType,
            String statutControle, String ecart, String userId) {
        rest.service.filtre.FiltresControleAchat filtres = new rest.service.filtre.FiltresControleAchat(statutControle,
                ecart);
        if (filtres.inactif()) {
            return count(search, dtStart, dtEnd, grossisteId, dateType, userId);
        }
        return idsFiltres(filtres, search, dtStart, dtEnd, grossisteId, dateType, userId).size();
    }

    /** Toutes les lignes retenues par les criteres, sans pagination : pour l'impression et l'export. */
    @Override
    public List<EtatControlBon> tous(boolean fullAuth, String search, String dtStart, String dtEnd, String grossisteId,
            String dateType, String statutControle, String ecart) {
        return tous(fullAuth, search, dtStart, dtEnd, grossisteId, dateType,
                new rest.service.filtre.FiltresControleAchat(statutControle, ecart));
    }

    @Override
    public List<EtatControlBon> tous(boolean fullAuth, String search, String dtStart, String dtEnd, String grossisteId,
            String dateType, rest.service.filtre.FiltresControleAchat filtres) {
        /* demande du 14/11 : l'impression n'imprime que l'en-tete des bons, statut et ecart compris */
        return filtres.appliquer(lister(fullAuth, search, dtStart, dtEnd, grossisteId, 0, 0, true, dateType, null,
                false, filtres.isCroissant()));
    }

    @Override
    public EtatControlAnnuelWrapperDTO listBonAnnuel(String groupBy, String dtStart, String dtEnd, String grossisteId,
            Integer groupeId) {

        List<EtatControlAnnuelDTO> list = listBonsAnnuel(groupBy, dtStart, dtEnd, grossisteId, groupeId);
        // Les totaux sont la somme des lignes groupees (meme filtre) : on les calcule en Java
        // au lieu de relancer une seconde requete identique sur la base.
        EtatControlAnnuelWrapperDTO annuelSummary = EtatControlAnnuelWrapperDTO.builder()
                .summary(buildEtatControlAnnuelSummaryDTO(list)).build();
        annuelSummary.setEtatControlAnnuels(list.stream().peek(
                el -> el.setPourcentage(computePercent(el.getMontantTtc(), annuelSummary.getSummary().getTotalTtc())))
                .sorted(Comparator.comparing(EtatControlAnnuelDTO::getGroupByLibelle)).collect(Collectors.toList()));

        return annuelSummary;

    }

    private float computePercent(long montantTTC, long totalTTC) {
        if (totalTTC == 0) {
            return 0;
        }
        return BigDecimal.valueOf((montantTTC * 100) / Double.valueOf(totalTTC)).setScale(2, RoundingMode.HALF_UP)
                .floatValue();
    }

    private long toLong(Tuple tuple, String alias) {
        Number value = tuple.get(alias, Number.class);
        return Objects.isNull(value) ? 0 : value.longValue();
    }

    private EtatControlAnnuelDTO buildEtatControlAnnuels(Tuple tuple) {
        long montantTtc = toLong(tuple, "montantTtc");
        long montantVenteTtc = toLong(tuple, "montantVenteTtc");
        long montantTaxe = toLong(tuple, "montantTaxe");
        long marge = montantVenteTtc - montantTtc;
        return EtatControlAnnuelDTO.builder().montantMarge(marge).montantHtaxe(toLong(tuple, "montantHtaxe"))
                .nbreBon(tuple.get("nbreBon", BigInteger.class).intValue()).montantTtc(montantTtc)
                .montantTaxe(montantTaxe).groupByLibelle(tuple.get("groupByLibelle", String.class))
                .montantAvoir(toLong(tuple, "montantAvoir")).montantVenteTtc(montantVenteTtc).build();
    }

    private List<EtatControlAnnuelDTO> listBonsAnnuel(String groupBy, String dtStart, String dtEnd, String grossisteId,
            Integer groupeId) {
        String sql = BON_ANNUEL_SQL;
        boolean withGrossiste = StringUtils.isNotEmpty(grossisteId);
        boolean withGroupe = Objects.nonNull(groupeId) && groupeId != 0;
        int paramIndex = 5;
        int grossisteParamIndex = 0;
        int groupeParamIndex = 0;
        if (withGrossiste) {
            grossisteParamIndex = paramIndex++;
            sql = sql.replace("{grossisteIdClose}", " AND g.`lg_GROSSISTE_ID`= ?" + grossisteParamIndex + " ");
        } else {
            sql = sql.replace("{grossisteIdClose}", " ");
        }
        if (withGroupe) {
            groupeParamIndex = paramIndex;
            sql = sql.replace("{groupeIdClose}", " AND gp.id= ?" + groupeParamIndex + " ");
        } else {
            sql = sql.replace("{groupeIdClose}", " ");
        }

        if ("GROUP".equals(groupBy)) {
            sql = sql.replace("{groupByLibelle}", " IFNULL(gp.libelle,'SANS GROUPE') ");
        } else {
            sql = sql.replace("{groupByLibelle}", " g.`str_LIBELLE` ");
        }

        LOG.log(Level.INFO, "sql--- listBonAnnuel  {0}", sql);
        try {
            java.sql.Timestamp startInclusive = java.sql.Timestamp.valueOf(LocalDate.parse(dtStart).atStartOfDay());
            java.sql.Timestamp endExclusive = java.sql.Timestamp
                    .valueOf(LocalDate.parse(dtEnd).plusDays(1).atStartOfDay());
            Query query = em.createNativeQuery(sql, Tuple.class).setParameter(1, startInclusive)
                    .setParameter(2, endExclusive).setParameter(3, startInclusive).setParameter(4, endExclusive);
            if (withGrossiste) {
                query.setParameter(grossisteParamIndex, grossisteId);
            }
            if (withGroupe) {
                query.setParameter(groupeParamIndex, groupeId);
            }
            List<Tuple> list = query.getResultList();
            return list.stream().map(this::buildEtatControlAnnuels).collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private EtatControlAnnuelWrapperDTO.EtatControlAnnuelSummary buildEtatControlAnnuelSummaryDTO(
            List<EtatControlAnnuelDTO> list) {
        long montantTtc = list.stream().mapToLong(EtatControlAnnuelDTO::getMontantTtc).sum();
        long montantVenteTtc = list.stream().mapToLong(EtatControlAnnuelDTO::getMontantVenteTtc).sum();
        return EtatControlAnnuelWrapperDTO.EtatControlAnnuelSummary.builder().totalMarge(montantVenteTtc - montantTtc)
                .totaltHtaxe(list.stream().mapToLong(EtatControlAnnuelDTO::getMontantHtaxe).sum())
                .totalNbreBon(list.stream().mapToInt(EtatControlAnnuelDTO::getNbreBon).sum()).totalTtc(montantTtc)
                .totalTaxe(list.stream().mapToLong(EtatControlAnnuelDTO::getMontantTaxe).sum())
                .totalAvoir(list.stream().mapToLong(EtatControlAnnuelDTO::getMontantAvoir).sum())
                .totalVenteTtc(montantVenteTtc).build();
    }

    @Override
    public JSONObject listBonAnnuelView(String groupBy, String dtStart, String dtEnd, String grossisteId,
            Integer groupeId) {
        EtatControlAnnuelWrapperDTO annuelSummary = listBonAnnuel(groupBy, dtStart, dtEnd, grossisteId, groupeId);
        List<EtatControlAnnuelDTO> annuels = annuelSummary.getEtatControlAnnuels();
        return FunctionUtils.returnData(annuels, annuels.size(), annuelSummary.getSummary());
    }

    @Override
    public List<AchatGrossisteMensuelDTO> listAchatsMensuels(String dtStart, String dtEnd, String type) {
        // type = "HT" => int_MHT, sinon TTC (int_HTTC) par defaut.
        String sql = ACHAT_MENSUEL_SQL.replace("{amountColumn}",
                "HT".equalsIgnoreCase(type) ? "`int_MHT`" : "`int_HTTC`");
        try {
            java.sql.Timestamp startInclusive = java.sql.Timestamp.valueOf(LocalDate.parse(dtStart).atStartOfDay());
            java.sql.Timestamp endExclusive = java.sql.Timestamp
                    .valueOf(LocalDate.parse(dtEnd).plusDays(1).atStartOfDay());
            Query query = em.createNativeQuery(sql, Tuple.class).setParameter(1, startInclusive).setParameter(2,
                    endExclusive);
            List<Tuple> list = query.getResultList();
            return list.stream().map(this::buildAchatGrossisteMensuel).collect(Collectors.toList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private AchatGrossisteMensuelDTO buildAchatGrossisteMensuel(Tuple tuple) {
        return AchatGrossisteMensuelDTO.builder().grossisteId(tuple.get("grossisteId", String.class))
                .libelle(tuple.get("libelle", String.class)).janvier(toLong(tuple, "janvier"))
                .fevrier(toLong(tuple, "fevrier")).mars(toLong(tuple, "mars")).avril(toLong(tuple, "avril"))
                .mai(toLong(tuple, "mai")).juin(toLong(tuple, "juin")).juillet(toLong(tuple, "juillet"))
                .aout(toLong(tuple, "aout")).septembre(toLong(tuple, "septembre")).octobre(toLong(tuple, "octobre"))
                .novembre(toLong(tuple, "novembre")).decembre(toLong(tuple, "decembre")).total(toLong(tuple, "total"))
                .build();
    }

    @Override
    public JSONObject achatsMensuelsView(String dtStart, String dtEnd, String type) {
        List<AchatGrossisteMensuelDTO> achats = listAchatsMensuels(dtStart, dtEnd, type);
        return FunctionUtils.returnData(achats, achats.size());
    }

    @Override
    public JSONObject etatLastThreeYears() {
        EtatAnnuelWrapperDTO annuelWrapper = new EtatAnnuelWrapperDTO();
        LocalDate now = LocalDate.now();
        Map<Integer, List<EtatAnnuelDTO>> map = etatBonAnnuelQuery().stream()
                .collect(Collectors.groupingBy(EtatAnnuelDTO::getAnnee));
        map.forEach((annee, value) -> {
            EtatAnnuelDTO annuel = new EtatAnnuelDTO();
            annuel.setAnnee(annee);
            value.forEach(e -> {
                annuel.setJanvier(annuel.getJanvier() + e.getJanvier());
                annuel.setFevrier(annuel.getFevrier() + e.getFevrier());
                annuel.setMars(annuel.getMars() + e.getMars());
                annuel.setAvril(annuel.getAvril() + e.getAvril());
                annuel.setMai(annuel.getMai() + e.getMai());
                annuel.setJuin(annuel.getJuin() + e.getJuin());
                annuel.setJuillet(annuel.getJuillet() + e.getJuillet());
                annuel.setAout(annuel.getAout() + e.getAout());
                annuel.setSeptembre(annuel.getSeptembre() + e.getSeptembre());
                annuel.setOctobre(annuel.getOctobre() + e.getOctobre());
                annuel.setNovembre(annuel.getNovembre() + e.getNovembre());
                annuel.setDecembre(annuel.getDecembre() + e.getDecembre());
            });
            if (annee == now.getYear()) {
                annuelWrapper.setCurrentYear(annuel);
            } else if (annee == now.minusYears(1).getYear()) {
                annuelWrapper.setYearMinusOne(annuel);
            } else if (annee == now.minusYears(2).getYear()) {
                annuelWrapper.setYearMinusTwo(annuel);
            }
        });
        return new JSONObject(annuelWrapper);
    }

    private List<EtatAnnuelDTO> etatBonAnnuelQuery() {
        LocalDate now = LocalDate.now();
        try {
            Query query = em.createNativeQuery(BON_ETATANNUEL_SQL, Tuple.class)
                    .setParameter(1, now.minusYears(2).getYear()).setParameter(2, now.getYear());
            return ((List<Tuple>) query.getResultList()).stream().map(this::buildEtatAnnuelDTO)
                    .collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private EtatAnnuelDTO buildEtatAnnuelDTO(Tuple tuple) {
        EtatAnnuelDTO annuel = new EtatAnnuelDTO();
        annuel.setAnnee(tuple.get("annee", Integer.class));
        int mois = tuple.get("mois", Integer.class);
        long montantTtc = tuple.get("montantTtc", BigDecimal.class).longValue();
        switch (mois) {
        case 1:
            annuel.setJanvier(montantTtc);
            break;
        case 2:
            annuel.setFevrier(montantTtc);
            break;
        case 3:
            annuel.setMars(montantTtc);
            break;
        case 4:
            annuel.setAvril(montantTtc);
            break;
        case 5:
            annuel.setMai(montantTtc);
            break;
        case 6:
            annuel.setJuin(montantTtc);
            break;
        case 7:
            annuel.setJuillet(montantTtc);
            break;
        case 8:
            annuel.setAout(montantTtc);
            break;
        case 9:
            annuel.setSeptembre(montantTtc);
            break;
        case 10:
            annuel.setOctobre(montantTtc);
            break;
        case 11:
            annuel.setNovembre(montantTtc);
            break;
        case 12:
            annuel.setDecembre(montantTtc);
            break;
        default:
            break;
        }
        return annuel;
    }

    @Override
    public java.util.Set<String> produitsDesBons(List<String> bonIds) {
        if (bonIds == null || bonIds.isEmpty()) {
            return java.util.Collections.emptySet();
        }
        try {
            /*
             * La liste des produits est resolue ICI et non dans le navigateur : un bon peut porter des centaines de
             * lignes, et l'ecran n'a a envoyer que les identifiants des bons coches. LinkedHashSet : sans doublon - un
             * produit livre sur deux bons ne donne qu'une ligne d'inventaire - et dans un ordre stable.
             */
            List<String> ids = em
                    .createQuery("SELECT DISTINCT d.lgFAMILLEID.lgFAMILLEID FROM TBonLivraisonDetail d"
                            + " WHERE d.lgBONLIVRAISONID.lgBONLIVRAISONID IN :bons", String.class)
                    .setParameter("bons", bonIds).getResultList();
            return new java.util.LinkedHashSet<>(ids);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "produitsDesBons", e);
            return java.util.Collections.emptySet();
        }
    }

    @Override
    public String referenceDuBon(String bonId) {
        List<String> r = em.createQuery("SELECT b.strREFLIVRAISON FROM TBonLivraison b WHERE b.lgBONLIVRAISONID = :id",
                String.class).setParameter("id", bonId).getResultList();
        return r.isEmpty() || r.get(0) == null ? bonId : r.get(0);
    }

    /** Les trois seuls etats qu'un bon puisse porter, ecrits tels que la table les attend. */
    static final String NON_REGLE = "NON REGLE";
    static final String REGLE_EN_PARTIE = "REGLE EN PARTIE";
    static final String REGLE = "REGLE";

    /**
     * Etat demande par l'ecran, ramene a l'une des trois valeurs connues.
     *
     * <p>
     * Rien d'autre ne doit pouvoir entrer en base : la colonne est lue telle quelle par les listes et les etats, une
     * valeur inattendue y resterait sans que personne ne la voie.
     */
    static String statutDeReglement(String demande) {
        String valeur = StringUtils.trimToEmpty(demande).toUpperCase();
        if (REGLE_EN_PARTIE.equals(valeur)) {
            return REGLE_EN_PARTIE;
        }
        if (REGLE.equals(valeur) || "REGLE TOTALEMENT".equals(valeur)) {
            return REGLE;
        }
        return NON_REGLE;
    }

    @Override
    public JSONObject reglerBons(List<String> bonIds, String statut, String dateReglement, Integer montantRegle) {
        return reglerBons(bonIds, statut, dateReglement, montantRegle, null);
    }

    @Override
    public JSONObject reglerBons(List<String> bonIds, String statut, String dateReglement, Integer montantRegle,
            dal.TUser user) {
        JSONObject json = new JSONObject();
        if (bonIds == null || bonIds.isEmpty()) {
            return json.put("success", false).put("msg", "Veuillez sélectionner au moins un bon de livraison.");
        }
        String etat = statutDeReglement(statut);
        Date date = null;
        if (!NON_REGLE.equals(etat)) {
            try {
                date = java.sql.Date.valueOf(LocalDate.parse(StringUtils.trimToEmpty(dateReglement)));
            } catch (RuntimeException e) {
                return json.put("success", false).put("msg", "Veuillez indiquer une date de règlement valide.");
            }
        }
        if (REGLE_EN_PARTIE.equals(etat) && (montantRegle == null || montantRegle <= 0)) {
            return json.put("success", false).put("msg", "Veuillez indiquer le montant réglé.");
        }
        int marques = 0;
        /*
         * Plan du 19/11, point 16 : avec un utilisateur (ecran), le montant regle voulu passe par le cumul et
         * l'historique des reglements fournisseurs ; une baisse sous les reglements de l'onglet est refusee pour tout
         * le lot, avant toute ecriture.
         */
        if (user != null) {
            List<String> refus = new ArrayList<>();
            for (String id : bonIds) {
                TBonLivraison bon = getById(id);
                if (bon != null) {
                    String r = reglementFournisseurService.refusAncienEcran(id, cible(bon, etat, montantRegle));
                    if (r != null) {
                        refus.add(r);
                    }
                }
            }
            if (!refus.isEmpty()) {
                return json.put("success", false).put("msg", String.join(" ", refus));
            }
        }
        try {
            for (String id : bonIds) {
                TBonLivraison bon = getById(id);
                if (bon == null) {
                    continue;
                }
                /*
                 * Le montant de reference est le TTC du bon. Le reste a payer se DEDUIT du montant verse : le laisser
                 * saisir a la main, c'est accepter qu'il ne corresponde pas au bon.
                 */
                int ttc = bon.getIntHTTC() != null ? bon.getIntHTTC() : 0;
                String statutAvant = bon.getSTATUS();
                Integer regleAvant = bon.getIntMONTANTREGLE();
                Integer resteAvant = bon.getIntMONTANTRESTANT();
                Date dateAvant = bon.getDtREGLEMENTDATE();
                if (user != null) {
                    reglementFournisseurService.ajusterAncienEcran(user, id, cible(bon, etat, montantRegle),
                            date == null ? null : jourDe(date));
                } else {
                    bon.setSTATUS(etat);
                    bon.setDtREGLEMENTDATE(date);
                    if (NON_REGLE.equals(etat)) {
                        bon.setIntMONTANTREGLE(0);
                        bon.setIntMONTANTRESTANT(ttc);
                    } else if (REGLE_EN_PARTIE.equals(etat)) {
                        int verse = Math.min(montantRegle, ttc);
                        bon.setIntMONTANTREGLE(verse);
                        bon.setIntMONTANTRESTANT(ttc - verse);
                    } else {
                        bon.setIntMONTANTREGLE(ttc);
                        bon.setIntMONTANTRESTANT(0);
                    }
                    em.merge(bon);
                }
                /* plan du 19/11, point 12 : le reglement est trace au journal, avant / apres */
                List<ModificationBl.Champ> champs = new ArrayList<>();
                ModificationBl.ajouter(champs, ModificationBl.STATUT, ModificationBl.texte(statutAvant),
                        ModificationBl.texte(bon.getSTATUS()));
                ModificationBl.ajouter(champs, ModificationBl.MONTANT_REGLE,
                        ModificationBl.montant(regleAvant == null ? 0 : regleAvant),
                        ModificationBl.montant(bon.getIntMONTANTREGLE()));
                ModificationBl.ajouter(champs, ModificationBl.RESTANT, ModificationBl.montant(resteAvant),
                        ModificationBl.montant(bon.getIntMONTANTRESTANT()));
                ModificationBl.ajouter(champs, ModificationBl.REGLE_LE, ModificationBl.date(jourDe(dateAvant)),
                        ModificationBl.date(jourDe(bon.getDtREGLEMENTDATE())));
                tracer(em, user, bon, TypeLog.REGLEMENT_BL, "Règlement du BL", champs);
                marques++;
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "reglerBons", e);
            return json.put("success", false).put("msg", "Le règlement n'a pas pu être enregistré.");
        }
        if (marques == 0) {
            return json.put("success", false).put("msg", "Aucun des bons sélectionnés n'a été retrouvé.");
        }
        return json.put("success", true).put("count", marques).put("statut", etat);
    }

    /** Montant regle voulu par « Regler les BL » : 0, la partie saisie (au plus le TTC), ou le TTC. */
    private static int cible(TBonLivraison bon, String etat, Integer montantRegle) {
        int ttc = bon.getIntHTTC() != null ? Math.max(0, bon.getIntHTTC()) : 0;
        if (NON_REGLE.equals(etat)) {
            return 0;
        }
        return REGLE_EN_PARTIE.equals(etat) ? Math.min(montantRegle == null ? 0 : montantRegle, ttc) : ttc;
    }

    @Override
    public JSONObject updateBon(EtatControlBonEditDto bonEdit) {
        return updateBon(bonEdit, null);
    }

    @Override
    public JSONObject updateBon(EtatControlBonEditDto bonEdit, dal.TUser user) {
        JSONObject json = new JSONObject();
        /*
         * support du 12/12 (point 20) : date de livraison apres aujourd'hui (heure reelle du serveur) refusee ; elle
         * datait le mouvement d'achat dans le futur. Une date passee corrige toujours un BL deja date dans le futur.
         */
        LocalDate jourLivraison = util.horloge.DatesFutures.jour(bonEdit.getDateLivraison());
        String refusDate = jourLivraison == null ? null : util.horloge.DatesFutures.refusJour(jourLivraison,
                horlogeVeille.maintenantReel().toLocalDate(), "livraison");
        if (refusDate != null) {
            return json.put("status", 0).put("message", refusDate);
        }

        TBonLivraison bonLivraison = getById(bonEdit.getBonId());
        if (rest.service.impl.achats.LivreNonFactureService.estRegularisation(em, bonLivraison.getLgBONLIVRAISONID())) {
            return json.put("status", 0).put("message", "Cette facture régularise des produits livrés non facturés :"
                    + " annulez-la depuis le menu « Livré non facturé », puis ressaisissez-la.");
        }
        TGrossiste grossiste = getByNameOrId(bonEdit.getGrossisteId());
        MvtTransaction mt = getByPkey(bonLivraison.getLgBONLIVRAISONID());
        TOrder order = bonLivraison.getLgORDERID();
        /* plan du 19/11, point 12 : etat avant, pour le journal */
        TGrossiste grossisteAvant = order.getLgGROSSISTEID();
        ModificationBl.Etat avant = new ModificationBl.Etat(bonLivraison.getStrREFLIVRAISON(),
                jourDe(bonLivraison.getDtDATELIVRAISON()), bonLivraison.getIntMHT(), bonLivraison.getIntTVA(),
                grossisteAvant == null ? null : grossisteAvant.getStrLIBELLE());
        Integer resteAvant = bonLivraison.getIntMONTANTRESTANT();

        /*
         * retour du 06/12/2026 : un nouveau numero a caractere special est refuse ; un BL existant qui en porte deja un
         * se modifie toujours tant que son numero ne change pas
         */
        if (!fileupload.RegleNumeroBl.memeNumero(bonEdit.getReferenceBon(), bonLivraison.getStrREFLIVRAISON())) {
            String refus = fileupload.RegleNumeroBl.refusCaracteres(bonEdit.getReferenceBon());
            if (refus != null) {
                return json.put("status", 0).put("message", refus);
            }
        }
        long amount = getDetailsAmount(new ArrayList<>(bonLivraison.getTBonLivraisonDetailCollection()),
                rest.service.impl.achats.LivreNonFactureService.quantites(em, bonLivraison.getLgBONLIVRAISONID()));
        /*
         * demande du 24/12 : le HT du bon comprend ses frais d'expedition, les lignes non ; sans eux, un BL avec frais
         * ne pouvait plus etre modifie (ou perdait ses frais)
         */
        long frais = fileupload.FraisExpedition.duBon(em, bonLivraison.getLgBONLIVRAISONID());
        if (bonEdit.getMontantHt() != fileupload.FraisExpedition.montantAttendu(amount, frais)) {
            json.put("status", 0).put("message",
                    "Le montant HT saisie est différent du montant HT de la somme des différents articles du BL qui est : "
                            + amount + (frais == 0 ? ""
                                    : ", plus les frais d'expédition " + frais + ", soit " + (amount + frais)));
            return json;
        }
        /* demande du 26/12 : TVA changee hors de celle des produits : a corriger, ou a garder avec une raison */
        ControleTvaBlService.Verification tva = controleTvaBl.verifierBon(bonEdit.isControleTva(),
                bonLivraison.getLgBONLIVRAISONID(), bonEdit.getMontantHt(), bonEdit.getTva(), bonEdit.getMotifTva(),
                user);
        if (tva != null && tva.refusee()) {
            return tva.refus(json.put("status", 0).put("message", tva.message()));
        }
        String ancienneRaison = controleTvaBl.modifier(bonLivraison.getLgBONLIVRAISONID(), tva,
                Objects.requireNonNullElse(bonLivraison.getIntTVA(), 0), bonEdit.getTva(), user);
        order.setLgGROSSISTEID(grossiste);
        bonLivraison.setDtDATELIVRAISON(java.sql.Date.valueOf(bonEdit.getDateLivraison()));
        bonLivraison.setIntMHT(bonEdit.getMontantHt());
        bonLivraison.setIntTVA(bonEdit.getTva());
        bonLivraison.setIntHTTC(bonEdit.getTva() + bonEdit.getMontantHt());
        bonLivraison.setStrREFLIVRAISON(bonEdit.getReferenceBon() == null ? null
                : bonEdit.getReferenceBon().trim().toUpperCase(java.util.Locale.FRENCH)); // retours du 10/10
        mt.setGrossiste(grossiste);
        mt.setReference(bonLivraison.getStrREFLIVRAISON());
        mt.setMontant(bonLivraison.getIntHTTC());
        mt.setMontantNet(bonLivraison.getIntMHT());
        mt.setMontantTva(bonLivraison.getIntTVA());
        /*
         * plan du 19/11, point 12 : le reste a payer etait remis au TTC, meme pour un BL deja regle. Le montant regle
         * est garde ; reste a payer et statut en decoulent (BL et mouvement).
         */
        Object[] reglement = ModificationBl.reglement(bonLivraison.getIntHTTC(), bonLivraison.getIntMONTANTREGLE(),
                bonLivraison.getSTATUS(), bonLivraison.getIntMONTANTRESTANT());
        bonLivraison.setIntMONTANTRESTANT((Integer) reglement[0]);
        bonLivraison.setSTATUS((String) reglement[1]);
        int regle = bonLivraison.getIntMONTANTREGLE() == null ? 0 : bonLivraison.getIntMONTANTREGLE();
        mt.setMontantRestant(regle > 0 && reglement[0] != null ? (Integer) reglement[0] : bonLivraison.getIntHTTC());
        mt.setMontantAcc(bonLivraison.getIntMHT());
        mt.setMvtDate(LocalDate.parse(bonEdit.getDateLivraison()));
        mt.setCreatedAt(mt.getMvtDate().atStartOfDay());
        em.merge(bonLivraison);
        em.merge(order);
        em.merge(mt);
        ModificationBl.Etat apres = new ModificationBl.Etat(bonLivraison.getStrREFLIVRAISON(),
                jourDe(bonLivraison.getDtDATELIVRAISON()), bonLivraison.getIntMHT(), bonLivraison.getIntTVA(),
                grossiste == null ? null : grossiste.getStrLIBELLE());
        List<ModificationBl.Champ> champs = ModificationBl.differences(avant, apres);
        ModificationBl.ajouter(champs, ModificationBl.RESTANT, ModificationBl.montant(resteAvant),
                ModificationBl.montant(bonLivraison.getIntMONTANTRESTANT()));
        if (tva != null || ancienneRaison != null) {
            ModificationBl.ajouter(champs, ModificationBl.RAISON_TVA, ModificationBl.texte(ancienneRaison),
                    ModificationBl.texte(tva == null ? null : tva.raison()));
        }
        tracer(em, user, bonLivraison, TypeLog.MODIFICATION_BL, "Modification du BL", champs);

        return json.put("status", 1).put("message", "Le BL mis à jour avec succès");
    }

    private static LocalDate jourDe(Date d) {
        if (d == null) {
            return null;
        }
        return d instanceof java.sql.Date ? ((java.sql.Date) d).toLocalDate()
                : d.toInstant().atZone(java.time.ZoneId.systemDefault()).toLocalDate();
    }

    /**
     * Plan du 19/11, point 12 : une ligne de journal par operation sur un BL, si quelque chose a change. Reference
     * (str_TYPE_LOG) = identifiant du BL ; detail = un champ par ligne (relu par l'onglet « Modifications des BL »).
     */
    static void tracer(EntityManager em, dal.TUser user, TBonLivraison bon, TypeLog type, String quoi,
            List<ModificationBl.Champ> champs) {
        if (user == null || champs.isEmpty()) {
            return;
        }
        TOrder order = bon.getLgORDERID();
        String grossiste = order != null && order.getLgGROSSISTEID() != null ? order.getLgGROSSISTEID().getStrLIBELLE()
                : "";
        StringBuilder libelles = new StringBuilder();
        for (ModificationBl.Champ c : champs) {
            libelles.append(libelles.length() == 0 ? "" : ", ").append(c.libelle.toLowerCase(java.util.Locale.FRENCH));
        }
        dal.TEventLog log = new dal.TEventLog(java.util.UUID.randomUUID().toString());
        log.setLgUSERID(em.find(dal.TUser.class, user.getLgUSERID()));
        log.setDtCREATED(new Date());
        log.setDtUPDATED(log.getDtCREATED());
        log.setStrCREATEDBY(user.getStrLOGIN());
        log.setStrSTATUT(Constant.STATUT_ENABLE);
        log.setStrTABLECONCERN("t_bon_livraison");
        log.setTypeLog(type);
        log.setStrDESCRIPTION(StringUtils.left(quoi + " n° " + bon.getStrREFLIVRAISON() + " (" + grossiste + ") par "
                + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME() + " : " + libelles, 255));
        log.setStrTYPELOG(bon.getLgBONLIVRAISONID());
        log.setStrDETAIL(ModificationBl.detail(champs));
        em.persist(log);
    }

    @Override
    public JSONObject modificationsBl(String search, String dtStart, String dtEnd) {
        LocalDate debut = jour(dtStart);
        LocalDate fin = jour(dtEnd);
        String r = StringUtils.trimToEmpty(search);
        @SuppressWarnings("unchecked")
        List<Object[]> lignes = em.createNativeQuery("SELECT e.lg_EVENT_LOG_ID, e.dt_CREATED, e.typeLog, e.str_DETAIL,"
                + " CONCAT(u.str_FIRST_NAME, ' ', u.str_LAST_NAME), b.lg_BON_LIVRAISON_ID, b.str_REF_LIVRAISON,"
                + " g.str_LIBELLE, b.int_HTTC FROM t_event_log e JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = e.str_TYPE_LOG"
                + " LEFT JOIN t_user u ON u.lg_USER_ID = e.lg_USER_ID LEFT JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
                + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                + " WHERE e.typeLog IN (?1, ?2) AND e.dt_CREATED >= ?3 AND e.dt_CREATED < ?4"
                + " AND (?5 = '' OR b.str_REF_LIVRAISON LIKE ?6 OR g.str_LIBELLE LIKE ?6 OR e.str_DETAIL LIKE ?6)"
                + " ORDER BY e.dt_CREATED DESC, e.lg_EVENT_LOG_ID").setParameter(1, TypeLog.MODIFICATION_BL.ordinal())
                .setParameter(2, TypeLog.REGLEMENT_BL.ordinal())
                .setParameter(3, java.sql.Timestamp.valueOf(debut.atStartOfDay()))
                .setParameter(4, java.sql.Timestamp.valueOf(fin.plusDays(1).atStartOfDay())).setParameter(5, r)
                .setParameter(6, "%" + r + "%").getResultList();
        org.json.JSONArray data = new org.json.JSONArray();
        java.time.format.DateTimeFormatter f = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
        int operations = 0;
        for (Object[] l : lignes) {
            operations++;
            boolean modification = ((Number) l[2]).intValue() == TypeLog.MODIFICATION_BL.ordinal();
            java.time.LocalDateTime quand = ((java.sql.Timestamp) l[1]).toLocalDateTime();
            for (ModificationBl.Champ c : ModificationBl.lire((String) l[3])) {
                data.put(new JSONObject().put("logId", l[0]).put("groupe", quand + "|" + l[0])
                        .put("date", quand.format(f)).put("tri", quand.toString())
                        .put("operation", modification ? "Modification" : "Règlement")
                        .put("utilisateur", l[4] == null ? "" : l[4]).put("bonId", l[5])
                        .put("numero", l[6] == null ? "" : l[6]).put("grossiste", l[7] == null ? "" : l[7])
                        .put("champ", c.libelle).put("avant", c.avant).put("apres", c.apres));
            }
        }
        return new JSONObject().put("success", true).put("total", data.length()).put("operations", operations)
                .put("data", data);
    }

    private TBonLivraison getById(String bonId) {
        return em.find(TBonLivraison.class, bonId);
    }

    private TGrossiste getByNameOrId(String nameOrId) {
        TypedQuery<TGrossiste> q = em.createQuery(
                "SELECT o FROM TGrossiste o WHERE (o.lgGROSSISTEID=:nameOrId OR o.strLIBELLE=:nameOrId)",
                TGrossiste.class);
        q.setParameter("nameOrId", nameOrId.trim());
        q.setMaxResults(1);
        return q.getSingleResult();
    }

    private MvtTransaction getByPkey(String bonId) {
        TypedQuery<MvtTransaction> q = em.createQuery("SELECT o FROM MvtTransaction o WHERE o.pkey=?1",
                MvtTransaction.class);
        q.setParameter(1, bonId);
        q.setMaxResults(1);
        return q.getSingleResult();
    }

    /** Somme des lignes, boites livrees non facturees exclues (25/12). */
    private long getDetailsAmount(List<TBonLivraisonDetail> bonLivraisonDetails,
            java.util.Map<String, Integer> nonFacturees) {
        return bonLivraisonDetails.stream().mapToLong((value) -> {
            return rest.service.impl.achats.LivreNonFacture.montantFacture(value.getIntQTECMDE(),
                    nonFacturees.getOrDefault(value.getLgBONLIVRAISONDETAIL(), 0), value.getIntPAF());
        }).sum();
    }

    @Override
    public byte[] generate(String search, String dtStart, String dtEnd, String grossisteId, String dateType,
            rest.service.filtre.FiltresControleAchat filtres) throws IOException {
        return this.excelGeneratorService
                .generate(buildExeclData(search, dtStart, dtEnd, grossisteId, dateType, filtres), "bordereau");
    }

    @Override
    public byte[] generate(String groupBy, String dtStart, String dtEnd, String grossisteId, Integer groupeId)
            throws IOException {
        return this.excelGeneratorService.generate(buildExeclData(groupBy, dtStart, dtEnd, grossisteId, groupeId),
                "bordereau_annuel");
    }

    private GenericExcelDTO buildExeclData(String search, String dtStart, String dtEnd, String grossisteId,
            String dateType, rest.service.filtre.FiltresControleAchat filtres) {
        GenericExcelDTO genericExcel = new GenericExcelDTO();
        List<EtatControlBon> data = tous(false, search, dtStart, dtEnd, grossisteId, dateType, filtres);

        genericExcel.addColumn("Grossiste", "No Commande", "Réf Bon", "Montant Ht", "Montant Tva", "Montant Ttc",
                "Date livraison", "Date d'entrée", "Montant avoir", "Opérateur");
        genericExcel.addWidths(12000, 6000, 6000, 6000, 6000, 6000, 6000, 6000, 6000, 6000);
        data.forEach(d -> {

            Object[] row = { d.getFournisseurLibelle(), d.getOrderRef(), d.getStrREFLIVRAISON(), d.getIntMHT(),
                    d.getIntTVA(), d.getIntHTTC(), d.getDtDATELIVRAISON(), d.getDtCREATED(), d.getMontantAvoir(),
                    d.getUserName() };
            genericExcel.addRow(row);
        });

        return genericExcel;
    }

    private GenericExcelDTO buildExeclData(String groupBy, String dtStart, String dtEnd, String grossisteId,
            Integer groupeId) {
        GenericExcelDTO genericExcel = new GenericExcelDTO();
        EtatControlAnnuelWrapperDTO annuelSummary = listBonAnnuel(groupBy, dtStart, dtEnd, grossisteId, groupeId);
        List<EtatControlAnnuelDTO> annuels = annuelSummary.getEtatControlAnnuels();
        genericExcel.addColumn("Libellé", "Total Ht", "Total Tva", "Avoir", "Total Ttc", "Total vente Ttc",
                "Total marge", "Nombre de bon", "Ttc%");
        genericExcel.addWidths(12000, 6000, 6000, 6000, 6000, 6000, 6000, 6000, 6000);
        annuels.forEach(d -> {

            Object[] row = { d.getGroupByLibelle(), d.getMontantHtaxe(), d.getMontantTaxe(), d.getMontantAvoir(),
                    d.getMontantTtc(), d.getMontantVenteTtc(), d.getMontantMarge(), d.getNbreBon(),
                    d.getPourcentage() };
            genericExcel.addRow(row);
        });

        return genericExcel;
    }

    /**
     * Retours du 10/10 : grossistes d'un groupe, pour le filtre « groupe de grossistes » (identifiants separes par des
     * virgules, toujours au moins une virgule pour etre lus comme une liste ; un groupe vide ne ramene rien).
     */
    @Override
    public String grossistesDuGroupe(String groupeId) {
        List<?> ids = em.createNativeQuery("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE groupeId = ?1")
                .setParameter(1, groupeId).getResultList();
        StringBuilder s = new StringBuilder();
        for (Object o : ids) {
            s.append(o).append(',');
        }
        return s.length() == 0 ? "-,-" : s.toString();
    }

    /**
     * Retour du 31/10 : BL annules (retour complet du BL) de la periode, par date d'annulation. Le BL annule passe en
     * statut delete et garde son montant ; sa contre-passation (meme reference, meme commande, montant negatif) porte
     * l'operateur qui a annule. Recherche « contient » sur la reference du BL, de la commande et le grossiste.
     */
    @Override
    @SuppressWarnings("unchecked")
    public JSONObject blAnnules(String search, String dtStart, String dtEnd, String grossisteId) {
        LocalDate debut = StringUtils.isBlank(dtStart) ? LocalDate.now().withDayOfMonth(1) : LocalDate.parse(dtStart);
        LocalDate fin = StringUtils.isBlank(dtEnd) ? LocalDate.now() : LocalDate.parse(dtEnd);
        StringBuilder sql = new StringBuilder("SELECT b.lg_BON_LIVRAISON_ID, b.str_REF_LIVRAISON, o.str_REF_ORDER,"
                + " g.str_LIBELLE, DATE_FORMAT(b.dt_DATE_LIVRAISON, '%d/%m/%Y'), DATE_FORMAT(b.dt_CREATED, '%d/%m/%Y %H:%i'),"
                + " DATE_FORMAT(b.dt_UPDATED, '%d/%m/%Y %H:%i'), b.int_MHT, b.int_HTTC,"
                + " (SELECT TRIM(CONCAT(IFNULL(u.str_FIRST_NAME, ''), ' ', IFNULL(u.str_LAST_NAME, '')))"
                + " FROM t_bon_livraison c JOIN t_user u ON u.lg_USER_ID = c.lg_USER_ID WHERE c.lg_ORDER_ID = b.lg_ORDER_ID"
                + " AND c.str_REF_LIVRAISON = b.str_REF_LIVRAISON AND c.int_HTTC < 0 ORDER BY c.dt_CREATED DESC LIMIT 1)"
                + " FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
                + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                + " WHERE b.str_STATUT = 'delete' AND b.int_HTTC > 0 AND b.dt_UPDATED >= ?1 AND b.dt_UPDATED < ?2");
        if (StringUtils.isNotBlank(search)) {
            sql.append(" AND (b.str_REF_LIVRAISON LIKE ?3 OR o.str_REF_ORDER LIKE ?3 OR g.str_LIBELLE LIKE ?3)");
        }
        List<String> grossistes = StringUtils.isBlank(grossisteId) ? java.util.Collections.emptyList()
                : java.util.Arrays.asList(grossisteId.split(","));
        if (!grossistes.isEmpty()) {
            sql.append(" AND o.lg_GROSSISTE_ID IN ?4");
        }
        sql.append(" ORDER BY b.dt_UPDATED DESC");
        javax.persistence.Query q = em.createNativeQuery(sql.toString())
                .setParameter(1, java.sql.Timestamp.valueOf(debut.atStartOfDay()))
                .setParameter(2, java.sql.Timestamp.valueOf(fin.plusDays(1).atStartOfDay()));
        if (StringUtils.isNotBlank(search)) {
            q.setParameter(3, "%" + search.trim() + "%");
        }
        if (!grossistes.isEmpty()) {
            q.setParameter(4, grossistes);
        }
        org.json.JSONArray data = new org.json.JSONArray();
        long montant = 0;
        for (Object[] r : (List<Object[]>) q.getResultList()) {
            long ttc = r[8] == null ? 0 : ((Number) r[8]).longValue();
            montant += ttc;
            data.put(new JSONObject().put("id", r[0]).put("refBl", r[1]).put("refCommande", r[2]).put("grossiste", r[3])
                    .put("dateBl", r[4]).put("saisiLe", r[5]).put("annuleLe", r[6])
                    .put("montantHt", r[7] == null ? 0 : ((Number) r[7]).longValue()).put("montantTtc", ttc)
                    .put("annulePar", StringUtils.defaultString((String) r[9])));
        }
        return new JSONObject().put("success", true).put("total", data.length()).put("montantTtc", montant).put("data",
                data);
    }

    /** Parametre du delai de saisie des BL (jours) : au-dela, le BL est saisi en retard. */
    static final String CLE_DELAI_SAISIE = "KEY_CONTROLE_ACHAT_DELAI_SAISIE_JOURS";

    @Override
    public int delaiSaisie() {
        List<?> r = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                .setParameter(1, CLE_DELAI_SAISIE).getResultList();
        try {
            return r.isEmpty() || r.get(0) == null ? 1 : Math.max(0, Integer.parseInt(String.valueOf(r.get(0)).trim()));
        } catch (NumberFormatException e) {
            return 1;
        }
    }

    @Override
    public JSONObject enregistrerDelaiSaisie(int jours) {
        if (jours < 0 || jours > 60) {
            return new JSONObject().put("success", false).put("msg", "Délai de saisie : entre 0 et 60 jours.");
        }
        int n = em.createNativeQuery("UPDATE t_parameters SET str_VALUE = ?1, dt_UPDATED = NOW() WHERE str_KEY = ?2")
                .setParameter(1, String.valueOf(jours)).setParameter(2, CLE_DELAI_SAISIE).executeUpdate();
        if (n == 0) {
            em.createNativeQuery("INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT,"
                    + " dt_CREATED, dt_UPDATED) VALUES (?1, ?2, 'Controle des achats : delai de saisie des BL (jours)',"
                    + " 'SYSTEME', 'enable', NOW(), NOW())").setParameter(1, CLE_DELAI_SAISIE)
                    .setParameter(2, String.valueOf(jours)).executeUpdate();
        }
        return new JSONObject().put("success", true).put("delai", jours);
    }

    /**
     * Retours du 10/10 (Q7) : tableau de bord du controle des achats sur les BL de la periode (memes criteres que la
     * liste). Delai de saisie = date de saisie du BL − date du BL du grossiste, en jours ; au plus le seuil = bon,
     * au-dela = en retard. Controle = controle termine. Repartition par groupe de grossistes et par grossiste du
     * groupe.
     */
    @Override
    public JSONObject tableauBord(boolean fullAuth, String dtStart, String dtEnd, String grossisteId, String dateType) {
        List<EtatControlBon> bons = lister(fullAuth, null, dtStart, dtEnd, grossisteId, 0, 0, true, dateType, null,
                false, false);
        int seuil = delaiSaisie();
        Map<String, Integer> delais = new java.util.HashMap<>();
        List<String> ids = bons.stream().map(EtatControlBon::getLgBONLIVRAISONID).collect(Collectors.toList());
        for (int i = 0; i < ids.size(); i += 500) {
            List<String> paquet = ids.subList(i, Math.min(ids.size(), i + 500));
            for (Object o : em
                    .createNativeQuery("SELECT lg_BON_LIVRAISON_ID, DATEDIFF(dt_CREATED, dt_DATE_LIVRAISON)"
                            + " FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (?1)")
                    .setParameter(1, paquet).getResultList()) {
                Object[] r = (Object[]) o;
                if (r[1] != null) {
                    delais.put(String.valueOf(r[0]), ((Number) r[1]).intValue());
                }
            }
        }
        rest.service.impl.controle.TableauControleAchat t = new rest.service.impl.controle.TableauControleAchat(seuil);
        for (EtatControlBon b : bons) {
            commonTasks.dto.ErpFournisseur f = b.getFournisseur();
            t.ajouter(f == null ? "" : f.getGroupeId(), f == null ? "" : f.getGroupeLibelle(),
                    f == null ? "" : f.getFournisseurId(),
                    f == null ? b.getFournisseurLibelle() : f.getFournisseurLibelle(), "TERMINE".equals(b.getChecked()),
                    delais.get(b.getLgBONLIVRAISONID()), b.getIntHTTC());
        }
        return t.json().put("success", true).put("seuil", seuil);
    }
}
