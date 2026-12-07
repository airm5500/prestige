package rest.service.impl;

import dal.GammeProduit;
import dal.Laboratoire;
import dal.TBonLivraison;
import dal.TBonLivraisonDetail;
import dal.TBonLivraison_;
import dal.TCodeActe;
import dal.TCodeGestion;
import dal.TCodeTva;
import dal.TFabriquant;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TFamilleStock_;
import dal.TFamille_;
import dal.TFamillearticle;
import dal.TGrossiste;
import dal.TIndicateurReapprovisionnement;
import dal.TInventaire;
import dal.TInventaireFamille;
import dal.TInventaire_;
import dal.TParameters;
import dal.TPreenregistrement;
import dal.TPreenregistrementDetail;
import dal.TPreenregistrement_;
import dal.TPrivilege;
import dal.TRemise;
import dal.TTypeetiquette;
import dal.TUser;
import dal.TZoneGeographique;
import java.time.LocalDate;
import java.util.Collections;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.ProductStateService;
import rest.service.SearchProduitServcie;
import toolkits.utils.date;
import util.Constant;
import util.DateConverter;
import util.DateUtil;

/**
 *
 * @author koben
 */
@Stateless
public class SearchProduitServcieImpl implements SearchProduitServcie {

    private static final Logger LOG = Logger.getLogger(SearchProduitServcieImpl.class.getName());
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @EJB
    private ProductStateService productStateService;

    @Override
    public JSONObject fetchProduits(List<TPrivilege> usersPrivileges, TUser user, String produitId, String search,
            String diciId, String type, String zoneGeoId, String stockOperator, String stockValue, String tvaId,
            int limit, int start) {
        boolean checkExpirationdate = checkDatePeremption();
        JSONObject data = new JSONObject();
        Object[] objs = getPrivilegeProductByUser(user.getLgUSERID());
        boolean canceledBtn = Constant.hasAuthorityByName(usersPrivileges, Constant.ACTION_DESACTIVE_PRODUIT);
        JSONArray arrayObj = new JSONArray();
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        if (StringUtils.isNotEmpty(produitId)) {
            TFamille famille = this.em.find(TFamille.class, produitId);
            if (famille != null) {
                Integer stockResult = getStock(famille.getLgFAMILLEID(), empl);
                int stock = stockResult != null ? stockResult : 0;
                Object[] tuple = new Object[] { famille, stock, famille.getGamme(), famille.getLaboratoire(),
                        famille.getLgFAMILLEARTICLEID(), famille.getLgGROSSISTEID(), famille.getLgZONEGEOID(),
                        famille.getLgTYPEETIQUETTEID(), famille.getLgCODEACTEID(), famille.getLgCODEGESTIONID(),
                        famille.getLgFABRIQUANTID(), famille.getLgINDICATEURREAPPROVISIONNEMENTID(),
                        famille.getLgREMISEID(), famille.getLgCODETVAID() };
                arrayObj.put(buildProduitData(canceledBtn, tuple, objs, user, empl, checkExpirationdate));
            }
            data.put("total", 1);
        } else {
            // Fiche article uniquement : le mode "contient" place un joker devant le texte.
            // Les autres ecrans (commande, vente) passent par les memes requetes sans cette transformation.
            String motif = rest.RechercheArticle.motif(search, modeRechercheFicheArticle());
            List<Object[]> tuples = getAllLite(false, motif, diciId, empl, type, zoneGeoId, stockOperator, stockValue,
                    tvaId, true, start, limit);
            // Etat produit (en commande, en suggestion, entree en stock) calcule EN UNE PASSE
            // pour toute la page : trois requetes par ligne rendaient la recherche lente.
            List<String> ids = new java.util.ArrayList<>();
            for (Object[] tuple : tuples) {
                ids.add(((TFamille) tuple[0]).getLgFAMILLEID());
            }
            java.util.Map<String, rest.service.dto.EtatProduit> etats = productStateService.getEtatProduits(ids);
            for (Object[] tuple : tuples) {
                arrayObj.put(buildProduitDataLite(canceledBtn, tuple, objs, empl, checkExpirationdate,
                        etats.get(((TFamille) tuple[0]).getLgFAMILLEID())));
            }
            data.put("total",
                    getAllCount(motif, diciId, empl, type, zoneGeoId, stockOperator, stockValue, tvaId, true));
        }
        data.put("results", arrayObj);
        return data;
    }

    /**
     * Retour du 22/11 (lot 9) : auteur de la creation d'un article, lu sur la notification « Ajout de nouveau produit »
     * (type 21, entity_ref = l'article) ecrite a chaque creation, par la fiche comme par les commandes ; a defaut (les
     * notifications ne sont pas gardees), la ligne du journal de la creation (voir {@link CreateurArticle}). Vide pour
     * un article importe ou cree avant le journal.
     */
    public String createurArticle(String familleId) {
        try {
            /* retours du 23/11 : notification, sinon journal (les notifications ne sont pas gardees) */
            @SuppressWarnings("unchecked")
            List<Object[]> r = em.createNativeQuery(
                    "SELECT f.int_CIP, f.str_NAME, f.dt_CREATED FROM t_famille f" + " WHERE f.lg_FAMILLE_ID = ?1")
                    .setParameter(1, familleId).getResultList();
            if (r.isEmpty()) {
                return "";
            }
            Object[] l = r.get(0);
            return StringUtils
                    .trimToEmpty(
                            CreateurArticle
                                    .auteurs(em,
                                            java.util.Collections.singletonList(new CreateurArticle.Fiche(familleId,
                                                    (String) l[0], (String) l[1], (java.util.Date) l[2])))
                                    .get(familleId));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Auteur de la creation de l'article non lu", e);
            return "";
        }
    }

    /**
     * Apercu d'un article pour le bandeau de la fiche article : consommation mensuelle sur 13 mois (les douze
     * precedents plus le mois en cours, pour qu'un debut d'annee garde une annee complete de recul), lots dont la
     * peremption approche, et les reperes de gestion (derniere vente, derniere entree avec sa quantite et son
     * grossiste, classe, TVA, contenance).
     *
     * Tout est ramene en un seul appel : le bandeau se rafraichit a chaque clic de ligne, un aller-retour par
     * information serait trop couteux.
     */
    @Override
    public JSONObject apercuProduit(TUser user, String produitId) {
        JSONObject o = new JSONObject();
        try {
            TFamille t = em.find(TFamille.class, produitId);
            if (t == null) {
                return new JSONObject().put("success", false);
            }
            o.put("cip", t.getIntCIP() != null ? t.getIntCIP() : "");
            o.put("nom", t.getStrNAME() != null ? t.getStrNAME() : "");
            /* retour du 22/11 (lot 9) : date de creation de la fiche et son auteur, comme dans le detail */
            o.put("creeLe", t.getDtCREATED() == null ? ""
                    : new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(t.getDtCREATED()));
            o.put("creePar", createurArticle(produitId));
            o.put("classe", abcLettre(t.getLgCLASSEABCID()));
            o.put("tva", t.getLgCODETVAID() != null && t.getLgCODETVAID().getStrNAME() != null
                    ? t.getLgCODETVAID().getStrNAME() : "");
            // Retours du 12/09 : le taux de marque de la fiche (enregistre a l'entree en stock, calcule a defaut)
            Integer tauxMarque = t.getIntTAUXMARQUE() != null && t.getIntTAUXMARQUE() != 0 ? t.getIntTAUXMARQUE()
                    : TauxMarque.calculer(t.getIntPRICE(), t.getIntPAF());
            o.put("tauxMarque", tauxMarque == null ? "" : String.valueOf(tauxMarque));
            boolean decond = (t.getBoolDECONDITIONNE() != null && t.getBoolDECONDITIONNE() == 1)
                    || (t.getBoolDECONDITIONNEEXIST() != null && t.getBoolDECONDITIONNEEXIST() == 1);
            o.put("deconditionnable", decond);
            // Contenance : n'a de sens que pour un article deconditionnable et renseigne.
            if (decond && t.getIntNUMBERDETAIL() != null && t.getIntNUMBERDETAIL() > 0) {
                o.put("contenance", t.getIntNUMBERDETAIL().intValue());
            }

            // --- consommation des 13 derniers mois ---
            java.util.Calendar cal = java.util.Calendar.getInstance();
            cal.set(java.util.Calendar.DAY_OF_MONTH, 1);
            cal.set(java.util.Calendar.HOUR_OF_DAY, 0);
            cal.set(java.util.Calendar.MINUTE, 0);
            cal.set(java.util.Calendar.SECOND, 0);
            cal.add(java.util.Calendar.MONTH, -12);
            java.util.Date depuis = cal.getTime();

            Query qc = em.createNativeQuery("SELECT YEAR(p.dt_UPDATED), MONTH(p.dt_UPDATED), SUM(d.int_QUANTITY) "
                    + "FROM t_preenregistrement p "
                    + "INNER JOIN t_preenregistrement_detail d ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID "
                    + "WHERE d.lg_FAMILLE_ID = ?1 AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 "
                    + "AND p.lg_TYPE_VENTE_ID <> '5' AND d.int_QUANTITY > 0 AND p.str_STATUT = 'is_Closed' "
                    + "AND p.dt_UPDATED >= ?2 GROUP BY 1, 2");
            qc.setParameter(1, produitId);
            qc.setParameter(2, depuis);
            java.util.Map<String, Long> parMois = new java.util.HashMap<>();
            for (Object obj : qc.getResultList()) {
                Object[] r = (Object[]) obj;
                parMois.put(((Number) r[0]).intValue() + "-" + ((Number) r[1]).intValue(),
                        r[2] != null ? ((Number) r[2]).longValue() : 0L);
            }
            String[] moisCourts = { "Jan", "F\u00e9v", "Mar", "Avr", "Mai", "Juin", "Juil", "Ao\u00fbt", "Sep", "Oct",
                    "Nov", "D\u00e9c" };
            JSONArray conso = new JSONArray();
            java.util.Calendar c2 = java.util.Calendar.getInstance();
            c2.setTime(depuis);
            long totalConso = 0L;
            for (int i = 0; i < 13; i++) {
                int an = c2.get(java.util.Calendar.YEAR);
                int mo = c2.get(java.util.Calendar.MONTH) + 1;
                Long v = parMois.get(an + "-" + mo);
                long q = v != null ? v : 0L;
                totalConso += q;
                conso.put(new JSONObject().put("libelle", moisCourts[mo - 1] + " " + String.valueOf(an).substring(2))
                        .put("qte", q));
                c2.add(java.util.Calendar.MONTH, 1);
            }
            o.put("conso", conso);
            o.put("consoTotal", totalConso);

            // --- retours du 10/10 (Q1) : ventes moyennes sur les 90 derniers jours glissants (meme perimetre) ---
            Query qm = em.createNativeQuery("SELECT COALESCE(SUM(d.int_QUANTITY), 0) FROM t_preenregistrement p "
                    + "INNER JOIN t_preenregistrement_detail d ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID "
                    + "WHERE d.lg_FAMILLE_ID = ?1 AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 "
                    + "AND p.lg_TYPE_VENTE_ID <> '5' AND d.int_QUANTITY > 0 AND p.str_STATUT = 'is_Closed' "
                    + "AND p.dt_UPDATED >= ?2");
            qm.setParameter(1, produitId);
            qm.setParameter(2, java.sql.Timestamp.valueOf(java.time.LocalDate.now()
                    .minusDays(rest.service.impl.stat.MoyennesVente.JOURS - 1L).atStartOfDay()));
            Object total90 = qm.getSingleResult();
            o.put("moyennes",
                    rest.service.impl.stat.MoyennesVente.json(total90 == null ? 0L : ((Number) total90).longValue()));

            // --- achats du produit sur la meme periode ---
            // Quantites REELLEMENT RECUES, regroupees par mois de livraison : c'est ce qui
            // est entre en stock, donc la seule grandeur comparable aux sorties. Une
            // quantite commandee mais non livree ne constitue pas un achat.
            Query qa = em.createNativeQuery("SELECT YEAR(bl.dt_DATE_LIVRAISON), MONTH(bl.dt_DATE_LIVRAISON), "
                    + "SUM(bld.int_QTE_RECUE) FROM t_bon_livraison_detail bld "
                    + "INNER JOIN t_bon_livraison bl ON bl.lg_BON_LIVRAISON_ID = bld.lg_BON_LIVRAISON_ID "
                    // retours du 10/10 : BL entres en stock seulement (ni en cours de saisie, ni supprimes)
                    + "WHERE bld.lg_FAMILLE_ID = ?1 AND bl.str_STATUT = 'is_Closed' AND bl.dt_DATE_LIVRAISON >= ?2 "
                    + "GROUP BY 1, 2");
            qa.setParameter(1, produitId);
            qa.setParameter(2, depuis);
            java.util.Map<String, Long> achatsParMois = new java.util.HashMap<>();
            for (Object obj : qa.getResultList()) {
                Object[] r = (Object[]) obj;
                achatsParMois.put(((Number) r[0]).intValue() + "-" + ((Number) r[1]).intValue(),
                        r[2] != null ? ((Number) r[2]).longValue() : 0L);
            }
            JSONArray achats = new JSONArray();
            java.util.Calendar c3 = java.util.Calendar.getInstance();
            c3.setTime(depuis);
            long totalAchats = 0L;
            for (int i = 0; i < 13; i++) {
                Long v = achatsParMois
                        .get(c3.get(java.util.Calendar.YEAR) + "-" + (c3.get(java.util.Calendar.MONTH) + 1));
                long q = v != null ? v : 0L;
                totalAchats += q;
                achats.put(q);
                c3.add(java.util.Calendar.MONTH, 1);
            }
            o.put("achats", achats);
            o.put("achatsTotal", totalAchats);

            // --- derniere vente ---
            Query qv = em.createNativeQuery("SELECT MAX(p.dt_UPDATED) FROM t_preenregistrement p "
                    + "INNER JOIN t_preenregistrement_detail d ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID "
                    + "WHERE d.lg_FAMILLE_ID = ?1 AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 "
                    + "AND p.lg_TYPE_VENTE_ID <> '5' AND d.int_QUANTITY > 0 AND p.str_STATUT = 'is_Closed'");
            qv.setParameter(1, produitId);
            Object dv = qv.getSingleResult();
            if (dv != null) {
                java.util.Date d = (java.util.Date) dv;
                o.put("derniereVente", new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(d));
                // Une date posterieure a aujourd'hui (donnee incoherente) est signalee par
                // une valeur negative : l'ecran affiche alors la date sans mention trompeuse.
                o.put("joursSansVente", (System.currentTimeMillis() - d.getTime()) / 86400000L);
            }

            // --- derniere entree : date de mise en stock, date du BL, quantite recue, grossiste ---
            // Retours du 10/10 : la date affichee etait celle du BL (dt_DATE_LIVRAISON), BL non entres en stock
            // compris. C'est maintenant la date de MISE EN STOCK, et seulement pour un BL entre en stock : celle du
            // mouvement « entree en stock » de la ligne (jamais modifie ensuite), a defaut la date de cloture du BL.
            // La date du BL suit, en second.
            List<Object[]> entrees = derniereEntree(produitId);
            if (!entrees.isEmpty()) {
                Object[] e = entrees.get(0);
                if (e[0] != null) {
                    o.put("derniereEntree",
                            new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format((java.util.Date) e[0]));
                }
                if (e[1] != null) {
                    o.put("dateBl", new java.text.SimpleDateFormat("dd/MM/yyyy").format((java.util.Date) e[1]));
                }
                o.put("qteEntree", e[2] != null ? ((Number) e[2]).intValue() : 0);
                o.put("grossiste", e[3] != null ? e[3].toString() : "");
            }

            // --- lots dont la peremption approche ---
            Query ql = em.createNativeQuery("SELECT l.int_NUM_LOT, "
                    + "IFNULL(l.current_stock, l.int_NUMBER) AS qte, l.dt_PEREMPTION FROM t_lot l "
                    + "WHERE l.lg_FAMILLE_ID = ?1 AND l.dt_PEREMPTION IS NOT NULL "
                    + "AND IFNULL(l.current_stock, l.int_NUMBER) > 0 ORDER BY l.dt_PEREMPTION ASC");
            ql.setParameter(1, produitId);
            ql.setMaxResults(6);
            JSONArray lots = new JSONArray();
            java.text.SimpleDateFormat jour = new java.text.SimpleDateFormat("dd/MM/yyyy");
            for (Object obj : ql.getResultList()) {
                Object[] r = (Object[]) obj;
                java.util.Date dp = (java.util.Date) r[2];
                long j = (dp.getTime() - System.currentTimeMillis()) / 86400000L;
                lots.put(new JSONObject().put("lot", r[0] != null ? r[0].toString() : "")
                        .put("qte", r[1] != null ? ((Number) r[1]).intValue() : 0).put("peremption", jour.format(dp))
                        .put("jours", j));
            }
            o.put("lots", lots);
            o.put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "apercuProduit", e);
            try {
                o = new JSONObject().put("success", false);
            } catch (Exception ignore) {
            }
        }
        return o;
    }

    /** "ABC_CLASSE_C" -> "C" ; vide si l'article n'est pas classe. */
    private String abcLettre(String id) {
        if (id == null || id.isEmpty()) {
            return "";
        }
        String[] parts = id.split("_");
        return parts[parts.length - 1];
    }

    @Override
    public List<String> fetchProduitIds(TUser user, String search, String diciId, String type, String zoneGeoId,
            String stockOperator, String stockValue, String tvaId, boolean onlyReserve) {
        try {
            String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            StringBuilder sql = new StringBuilder();
            sql.append("SELECT t.lg_FAMILLE_ID FROM t_famille t ");
            sql.append("INNER JOIN t_famille_stock fs ON t.lg_FAMILLE_ID = fs.lg_FAMILLE_ID ");
            sql.append("WHERE t.str_STATUT = 'enable' AND fs.lg_EMPLACEMENT_ID = :emplacementId ");

            // L'inventaire cree depuis la fiche article doit porter sur la MEME liste que celle
            // affichee : la recherche suit donc le meme mode ("contient" ou "commence par").
            String motif = rest.RechercheArticle.motif(search, modeRechercheFicheArticle());
            applyFilters(sql, motif, diciId, type, zoneGeoId, stockOperator, stockValue, tvaId, true);
            if (onlyReserve) {
                sql.append("AND t.bool_RESERVE = 1 ");
            }

            Query q = em.createNativeQuery(sql.toString());
            setFilterParameters(q, empl, motif, diciId, zoneGeoId, stockOperator, stockValue, tvaId);

            List<?> rows = q.getResultList();
            List<String> ids = new java.util.ArrayList<>();
            for (Object r : rows) {
                if (r != null) {
                    ids.add(String.valueOf(r));
                }
            }
            return ids;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject fetchOrderProduits(TUser user, String produitId, String search, int limit, int start) {
        JSONArray arrayObj = new JSONArray();
        JSONObject data = new JSONObject();
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        if (StringUtils.isNotEmpty(produitId)) {
            TFamille famille = this.em.find(TFamille.class, produitId);
            if (famille != null) {
                Integer stockResult = getStock(famille.getLgFAMILLEID(), empl);
                int stock = stockResult != null ? stockResult : 0;
                Object[] tuple = new Object[] { famille, stock, famille.getGamme(), famille.getLaboratoire(),
                        famille.getLgFAMILLEARTICLEID(), famille.getLgGROSSISTEID(), famille.getLgZONEGEOID(),
                        famille.getLgTYPEETIQUETTEID(), famille.getLgCODEACTEID(), famille.getLgCODEGESTIONID(),
                        famille.getLgFABRIQUANTID(), famille.getLgINDICATEURREAPPROVISIONNEMENTID(),
                        famille.getLgREMISEID(), famille.getLgCODETVAID() };
                arrayObj.put(buildProduitData(tuple, empl));
            }
            data.put("total", 1);
        } else {
            long count = getAllCount(search, null, empl, null, null, null, null, null, false);
            if (count == 0) {
                JSONObject jSONObject = new JSONObject();
                jSONObject.put("lg_FAMILLE_ID", "0");
                jSONObject.put("CIP", "0");
                jSONObject.put("int_CIP", 0);
                jSONObject.put("str_DESCRIPTION", "Ajouter un nouvel article");
                jSONObject.put("str_DESCRIPTION_PLUS", "Ajouter un nouvel article");
                arrayObj.put(jSONObject);
            } else {
                getAll(false, search, null, empl, null, null, null, null, false, start, limit)
                        .forEach(tuple -> arrayObj.put(buildProduitData(tuple, empl)));
            }

            data.put("total", count);
        }
        data.put("data", arrayObj);
        return data;
    }

    private boolean checkDatePeremption() {
        try {
            return Integer.parseInt(
                    em.getReference(TParameters.class, "KEY_ACTIVATE_PEREMPTION_DATE").getStrVALUE().trim()) == 1;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Mode de recherche de la fiche article. Parametre absent ou illisible : le defaut ("contient") s'applique, la
     * regle de repli etant portee par {@link rest.RechercheArticle}.
     */
    private String modeRechercheFicheArticle() {
        try {
            TParameters parametre = em.find(TParameters.class, rest.RechercheArticle.PARAMETRE);
            return parametre != null ? parametre.getStrVALUE() : null;
        } catch (Exception e) {
            return null;
        }
    }

    /*
     * Plan du 19/11, point 6 b : les huit droits de la fiche en UNE lecture. La procedure
     * proc_getprivilege_user_for_product recreait a chaque appel une table temporaire (DROP puis CREATE TEMPORARY
     * TABLE, fichiers sur disque sous Windows), puis huit lectures et une insertion. Meme regle : un droit est accorde
     * si l'utilisateur a au moins un role qui porte le privilege actif de ce nom. Meme forme de resultat : { "1", huit
     * Boolean }, dans l'ordre de la procedure.
     */
    static final String[] DROITS_PRODUIT = { "P_BT_DELETE", "P_BT_UPDATE", "P_UPDATE_PAF", "P_UPDATE_PRIXVENTE",
            "P_UPDATE_CODETABLEAU", "P_UPDATE_CODEREMISE", "P_UPDATE_CIP", "P_UPDATE_DESIGNATION" };
    static final String DROITS_PRODUIT_SQL;
    static {
        StringBuilder sb = new StringBuilder("SELECT ");
        for (int i = 0; i < DROITS_PRODUIT.length; i++) {
            sb.append(i > 0 ? ", " : "").append("COALESCE(SUM(p.str_NAME = '").append(DROITS_PRODUIT[i])
                    .append("'), 0)");
        }
        DROITS_PRODUIT_SQL = sb.append(" FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID")
                .append(" JOIN t_role r ON r.lg_ROLE_ID = ru.lg_ROLE_ID")
                .append(" JOIN t_role_privelege rp ON rp.lg_ROLE_ID = r.lg_ROLE_ID")
                .append(" JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID")
                .append(" WHERE u.lg_USER_ID = ?1 AND p.str_STATUT = 'enable' AND p.str_NAME IN ('")
                .append(String.join("', '", DROITS_PRODUIT)).append("')").toString();
    }

    public Object[] getPrivilegeProductByUser(String userId) {
        try {
            Object[] compte = (Object[]) em.createNativeQuery(DROITS_PRODUIT_SQL).setParameter(1, userId)
                    .getSingleResult();
            Object[] droits = new Object[DROITS_PRODUIT.length + 1];
            droits[0] = "1";
            for (int i = 0; i < DROITS_PRODUIT.length; i++) {
                droits[i + 1] = compte[i] instanceof Number && ((Number) compte[i]).longValue() > 0;
            }
            return droits;
        } catch (Exception e) {
            LOG.log(Level.FINE, "droits produit : repli sur la procedure", e);
            try {
                return (Object[]) em.createNativeQuery("call proc_getprivilege_user_for_product(?)")
                        .setParameter(1, userId).getSingleResult();
            } catch (Exception e2) {
                return null;
            }
        }
    }

    private List<Object[]> getAll(boolean all, String search, String diciId, String emplacementId, String type,
            String zoneGeoId, String stockOperator, String stockValue, boolean checkDeconditionne, int start,
            int limit) {
        try {
            StringBuilder sql = new StringBuilder();
            sql.append("SELECT {t.*}, fs.int_NUMBER_AVAILABLE as stock, ");
            sql.append("{gamme.*}, {labo.*}, {farticle.*}, {grossiste.*}, {zone.*}, ");
            sql.append("{etiquette.*}, {acte.*}, {gestion.*}, {fabriquant.*}, ");
            sql.append("{indicateur.*}, {remise.*}, {tva.*} ");
            sql.append("FROM t_famille t ");
            sql.append("INNER JOIN t_famille_stock fs ON t.lg_FAMILLE_ID = fs.lg_FAMILLE_ID ");
            sql.append("LEFT JOIN gamme_produit gamme ON t.gamme_id = gamme.id ");
            sql.append("LEFT JOIN laboratoire labo ON t.laboratoire_id = labo.id ");
            sql.append(
                    "LEFT JOIN t_famillearticle farticle ON t.lg_FAMILLEARTICLE_ID = farticle.lg_FAMILLEARTICLE_ID ");
            sql.append("LEFT JOIN t_grossiste grossiste ON t.lg_GROSSISTE_ID = grossiste.lg_GROSSISTE_ID ");
            sql.append("LEFT JOIN t_zone_geographique zone ON t.lg_ZONE_GEO_ID = zone.lg_ZONE_GEO_ID ");
            sql.append("LEFT JOIN t_typeetiquette etiquette ON t.lg_TYPEETIQUETTE_ID = etiquette.lg_TYPEETIQUETTE_ID ");
            sql.append("LEFT JOIN t_code_acte acte ON t.lg_CODE_ACTE_ID = acte.lg_CODE_ACTE_ID ");
            sql.append("LEFT JOIN t_code_gestion gestion ON t.lg_CODE_GESTION_ID = gestion.lg_CODE_GESTION_ID ");
            sql.append("LEFT JOIN t_fabriquant fabriquant ON t.lg_FABRIQUANT_ID = fabriquant.lg_FABRIQUANT_ID ");
            sql.append(
                    "LEFT JOIN t_indicateur_reapprovisionnement indicateur ON t.lg_INDICATEUR_REAPPROVISIONNEMENT_ID = indicateur.lg_INDICATEUR_REAPPROVISIONNEMENT_ID ");
            sql.append("LEFT JOIN t_remise remise ON t.lg_REMISE_ID = remise.lg_REMISE_ID ");
            sql.append("LEFT JOIN t_code_tva tva ON t.lg_CODE_TVA_ID = tva.lg_CODE_TVA_ID ");
            sql.append("WHERE t.str_STATUT = 'enable' AND fs.lg_EMPLACEMENT_ID = :emplacementId ");

            // Apply centralized filters
            applyFilters(sql, search, diciId, type, zoneGeoId, stockOperator, stockValue, null, checkDeconditionne);

            sql.append(" ORDER BY t.str_DESCRIPTION ASC");

            org.hibernate.query.NativeQuery q = (org.hibernate.query.NativeQuery) em.createNativeQuery(sql.toString())
                    .unwrap(org.hibernate.query.NativeQuery.class).addEntity("t", TFamille.class)
                    .addScalar("stock", org.hibernate.type.IntegerType.INSTANCE)
                    .addEntity("gamme", dal.GammeProduit.class).addEntity("labo", dal.Laboratoire.class)
                    .addEntity("farticle", dal.TFamillearticle.class).addEntity("grossiste", dal.TGrossiste.class)
                    .addEntity("zone", dal.TZoneGeographique.class).addEntity("etiquette", dal.TTypeetiquette.class)
                    .addEntity("acte", dal.TCodeActe.class).addEntity("gestion", dal.TCodeGestion.class)
                    .addEntity("fabriquant", dal.TFabriquant.class)
                    .addEntity("indicateur", dal.TIndicateurReapprovisionnement.class)
                    .addEntity("remise", dal.TRemise.class).addEntity("tva", dal.TCodeTva.class);

            // Set centralized filter parameters
            setFilterParameters(q, emplacementId, search, diciId, zoneGeoId, stockOperator, stockValue, null);

            if (!all) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
            }
            return q.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    /**
     * Lite version of getAll - returns only essential data: TFamille, stock, and TZoneGeographique Tuple structure:
     * [0]=TFamille, [1]=stock(Integer), [2]=TZoneGeographique Use this for better performance when full relationship
     * data is not needed
     */
    private List<Object[]> getAllLite(boolean all, String search, String diciId, String emplacementId, String type,
            String zoneGeoId, String stockOperator, String stockValue, String tvaId, boolean checkDeconditionne,
            int start, int limit) {
        try {
            StringBuilder sql = new StringBuilder();
            sql.append("SELECT {t.*}, fs.int_NUMBER_AVAILABLE as stock, {zone.*} ");
            sql.append("FROM t_famille t ");
            sql.append("INNER JOIN t_famille_stock fs ON t.lg_FAMILLE_ID = fs.lg_FAMILLE_ID ");
            sql.append("LEFT JOIN t_zone_geographique zone ON t.lg_ZONE_GEO_ID = zone.lg_ZONE_GEO_ID ");
            sql.append("WHERE t.str_STATUT = 'enable' AND fs.lg_EMPLACEMENT_ID = :emplacementId ");

            // Apply centralized filters
            applyFilters(sql, search, diciId, type, zoneGeoId, stockOperator, stockValue, tvaId, checkDeconditionne);

            sql.append(" ORDER BY t.str_DESCRIPTION ASC");

            org.hibernate.query.NativeQuery q = (org.hibernate.query.NativeQuery) em.createNativeQuery(sql.toString())
                    .unwrap(org.hibernate.query.NativeQuery.class).addEntity("t", TFamille.class)
                    .addScalar("stock", org.hibernate.type.IntegerType.INSTANCE)
                    .addEntity("zone", dal.TZoneGeographique.class);

            // Set centralized filter parameters
            setFilterParameters(q, emplacementId, search, diciId, zoneGeoId, stockOperator, stockValue, tvaId);

            if (!all) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
            }
            return q.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private long getAllCount(String search, String diciId, String emplacementId, String type, String zoneGeoId,
            String stockOperator, String stockValue, String tvaId, boolean checkDeconditionne) {
        try {
            StringBuilder sql = new StringBuilder();
            sql.append("SELECT COUNT(*) FROM t_famille t ");
            sql.append("INNER JOIN t_famille_stock fs ON t.lg_FAMILLE_ID = fs.lg_FAMILLE_ID ");
            sql.append("WHERE t.str_STATUT = 'enable' AND fs.lg_EMPLACEMENT_ID = :emplacementId ");

            // Apply centralized filters
            applyFilters(sql, search, diciId, type, zoneGeoId, stockOperator, stockValue, tvaId, checkDeconditionne);

            Query q = em.createNativeQuery(sql.toString());

            // Set centralized filter parameters
            setFilterParameters(q, emplacementId, search, diciId, zoneGeoId, stockOperator, stockValue, tvaId);

            return ((Number) q.getSingleResult()).longValue();

        } catch (Exception e) {

            LOG.log(Level.SEVERE, null, e);
            return 0l;
        }
    }

    /**
     * Centralized method to apply common filters to product queries
     */
    private void applyFilters(StringBuilder sql, String search, String diciId, String type, String zoneGeoId,
            String stockOperator, String stockValue, String tvaId, boolean checkDeconditionne) {
        // Retours du 10/10 (recherche DCI lente) : grossistes et DCI en EXISTS plutot qu'en jointures. Une jointure
        // donnait une ligne par grossiste (et par lien DCI) qu'un DISTINCT sur toutes les colonnes de l'article devait
        // ensuite fusionner. Meme resultat : l'article doit toujours avoir au moins un grossiste ; la recherche sur le
        // code article porte sur n'importe lequel de ses grossistes.
        sql.append("AND EXISTS (SELECT 1 FROM t_famille_grossiste fg WHERE fg.lg_FAMILLE_ID = t.lg_FAMILLE_ID) ");
        if (StringUtils.isNotEmpty(search)) {
            sql.append("AND (t.int_CIP LIKE :search OR EXISTS (SELECT 1 FROM t_famille_grossiste fgc ")
                    .append("WHERE fgc.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND fgc.str_CODE_ARTICLE LIKE :search) ")
                    .append("OR t.int_EAN13 LIKE :search OR t.str_NAME LIKE :search OR t.code_ean_fabriquant LIKE :search ")
                    // plan du 06/11, point 15 : reference Ubipharm (PSCODE) de la fiche article
                    .append("OR t.str_PSCODE LIKE :search ) ");
        }
        if (!checkDeconditionne) {
            sql.append("AND t.bool_DECONDITIONNE = 0 ");
        }
        if (StringUtils.isNotEmpty(diciId)) {
            sql.append("AND EXISTS (SELECT 1 FROM t_famille_dci fd WHERE fd.lg_FAMILLE_ID = t.lg_FAMILLE_ID ")
                    .append("AND fd.lg_DCI_ID = :diciId) ");
        }
        if (util.FiltreListe.actif(zoneGeoId)) {
            /* 13/10 : rayons coches (filtre multiple) */
            sql.append("AND t.lg_ZONE_GEO_ID IN (:zoneGeoId) ");
        }
        if (StringUtils.isNotEmpty(tvaId) && !"ALL".equalsIgnoreCase(tvaId)) {
            sql.append("AND t.lg_CODE_TVA_ID = :tvaId ");
        }
        String stockSymbol = resolveStockOperator(stockOperator);
        if (stockSymbol != null && parseStockValue(stockValue) != null) {
            sql.append("AND fs.int_NUMBER_AVAILABLE ").append(stockSymbol).append(" :stockValue ");
        }
        if (StringUtils.isNotEmpty(type)) {
            switch (type) {
            case "DECONDITIONNE":
                sql.append("AND t.bool_DECONDITIONNE = 1 AND t.bool_DECONDITIONNE_EXIST = 1 ");
                break;
            case "DECONDITION":
                sql.append("AND t.bool_DECONDITIONNE = 0 AND t.bool_DECONDITIONNE_EXIST = 1 ");
                break;
            case "SANSEMPLACEMENT":
                sql.append("AND t.lg_ZONE_GEO_ID = '1' ");
                break;
            case "RESERVE":
                sql.append("AND t.bool_RESERVE = 1 ");
                break;
            default:
                break;
            }
        }
    }

    /**
     * Centralized method to set filter parameters on queries
     */
    private void setFilterParameters(Query q, String emplacementId, String search, String diciId, String zoneGeoId,
            String stockOperator, String stockValue, String tvaId) {
        q.setParameter("emplacementId", emplacementId);
        if (StringUtils.isNotEmpty(search)) {
            q.setParameter("search", search + "%");
        }
        if (StringUtils.isNotEmpty(diciId)) {
            q.setParameter("diciId", diciId);
        }
        if (util.FiltreListe.actif(zoneGeoId)) {
            q.setParameter("zoneGeoId", util.FiltreListe.valeurs(zoneGeoId));
        }
        if (StringUtils.isNotEmpty(tvaId) && !"ALL".equalsIgnoreCase(tvaId)) {
            q.setParameter("tvaId", tvaId);
        }
        Integer stockNumber = parseStockValue(stockValue);
        if (resolveStockOperator(stockOperator) != null && stockNumber != null) {
            q.setParameter("stockValue", stockNumber);
        }
    }

    /**
     * Maps the stock filter operator code sent by the UI to its SQL comparison symbol. Returns {@code null} for an
     * unknown/empty operator so that no stock filter is applied (whitelist approach, prevents SQL injection since the
     * symbol is concatenated into the query).
     */
    private String resolveStockOperator(String stockOperator) {
        if (StringUtils.isEmpty(stockOperator)) {
            return null;
        }
        switch (stockOperator) {
        case "LESS":
            return "<";
        case "MORE":
            return ">";
        case "EQUAL":
            return "=";
        case "LESSOREQUAL":
            return "<=";
        case "MOREOREQUAL":
            return ">=";
        default:
            return null;
        }
    }

    /**
     * Safely parses the stock value sent by the UI. Returns {@code null} when empty or not a valid integer.
     */
    private Integer parseStockValue(String stockValue) {
        if (StringUtils.isEmpty(stockValue)) {
            return null;
        }
        try {
            return Integer.valueOf(stockValue.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * Lite version for simple product data (used with getAllLite) Tuple: [0]=TFamille, [1]=stock, [2]=TZoneGeographique
     */
    private JSONObject buildProduitDataLite(Object[] tuple, String empl) {
        JSONObject json = new JSONObject();
        TFamille t = (TFamille) tuple[0];
        int stock = ((Number) tuple[1]).intValue();
        TZoneGeographique zone = tuple.length > 2 ? (TZoneGeographique) tuple[2] : null;

        json.put("int_NUMBER", stock);
        json.put("lg_FAMILLE_ID", t.getLgFAMILLEID());
        json.put("int_NUMBER_AVAILABLE", stock);
        json.put("str_NAME", t.getStrNAME());
        json.put("STATUS", t.getIntORERSTATUS());
        json.put("str_DESCRIPTION", t.getStrDESCRIPTION());
        // Retour du 09/09 : la classe ABC, affichee en bleu apres la designation quand elle existe.
        json.put("classe", abcLettre(t.getLgCLASSEABCID()));
        json.put("int_PRICE", t.getIntPRICE());
        json.put("int_EAN13", t.getIntEAN13());
        json.put("int_CIP", t.getIntCIP());
        json.put("CIP", t.getIntCIP());
        json.put("int_PAF", t.getIntPAF());
        json.put("int_PAT", t.getIntPAT());
        if (zone != null && zone.getStrLIBELLEE() != null) {
            json.put("lg_ZONE_GEO_ID", zone.getStrLIBELLEE());
        } else {
            json.put("lg_ZONE_GEO_ID", "");
        }
        // Identifiant reel de l'emplacement, a cote du libelle : voir le commentaire ci-dessous.
        json.put("lg_ZONE_GEO_ID_REEL", zone != null ? StringUtils.defaultString(zone.getLgZONEGEOID()) : "");
        // Grossiste par defaut : association EAGER, deja hydratee avec la famille
        json.put("lg_GROSSISTE_ID",
                t.getLgGROSSISTEID() != null ? StringUtils.defaultString(t.getLgGROSSISTEID().getStrLIBELLE()) : "");
        json.put("codeEanFabriquant", t.getCodeEanFabriquant());
        json.put("str_PSCODE", StringUtils.defaultString(t.getStrPSCODE()));
        return json;
    }

    /**
     * Original version for backward compatibility (delegates to lite version)
     */
    /** Plan du 03/12, point 19 : valeur de la TVA (t_code_tva.int_VALUE, ex. 18), vide si le produit n'en a pas. */
    static Object tauxTva(TCodeTva tva) {
        return tva != null && tva.getIntVALUE() != null ? (Object) tva.getIntVALUE() : JSONObject.NULL;
    }

    private JSONObject buildProduitData(Object[] tuple, String empl) {
        return buildProduitDataLite(tuple, empl);
    }

    /**
     * Complete lite version for detailed product data (used with getAllLite) Tuple: [0]=TFamille, [1]=stock,
     * [2]=TZoneGeographique Uses lazy loading only for critical relationships (grossiste, familleArticle) Skips
     * optional relationships for better performance
     */
    private JSONObject buildProduitDataLite(boolean canceledAction, Object[] tuple, Object[] objArray, String empl,
            boolean checkExpirationdate) {
        return buildProduitDataLite(canceledAction, tuple, objArray, empl, checkExpirationdate, null);
    }

    /** Variante avec l'etat produit deja calcule (par lot) : aucun aller-retour supplementaire par ligne. */
    private JSONObject buildProduitDataLite(boolean canceledAction, Object[] tuple, Object[] objArray, String empl,
            boolean checkExpirationdate, rest.service.dto.EtatProduit etatPrecharge) {
        JSONObject json = new JSONObject();
        try {
            TFamille t = (TFamille) tuple[0];
            int stock = ((Number) tuple[1]).intValue();
            TZoneGeographique zone = tuple.length > 2 ? (TZoneGeographique) tuple[2] : null;

            json.put("ACTION_DESACTIVE_PRODUIT", canceledAction);
            json.put("BTNDELETE", Boolean.valueOf(objArray[1].toString()));
            json.put("P_BT_UPDATE", Boolean.valueOf(objArray[2].toString()));
            json.put("P_UPDATE_PAF", Boolean.valueOf(objArray[3].toString()));
            json.put("P_UPDATE_PRIXVENTE", Boolean.valueOf(objArray[4].toString()));
            json.put("P_UPDATE_CODETABLEAU", Boolean.valueOf(objArray[5].toString()));
            json.put("P_UPDATE_CODEREMISE", Boolean.valueOf(objArray[6].toString()));
            json.put("P_UPDATE_CIP", Boolean.valueOf(objArray[7].toString()));
            json.put("P_UPDATE_DESIGNATION", Boolean.valueOf(objArray[8].toString()));
            json.put("lg_FAMILLE_ID", t.getLgFAMILLEID());
            json.put("scheduled", t.isScheduled());
            json.put("sensible", t.isSensible());
            json.put("cmu_price", 0);
            json.put("codeEanFabriquant", t.getCodeEanFabriquant());
            json.put("str_PSCODE", StringUtils.defaultString(t.getStrPSCODE()));

            json.put("str_NAME", t.getStrNAME());
            json.put("STATUS", t.getIntORERSTATUS());
            json.put("str_DESCRIPTION", t.getStrDESCRIPTION());
            json.put("classe", abcLettre(t.getLgCLASSEABCID()));
            json.put("int_PRICE", t.getIntPRICE());

            json.put("int_CIP", t.getIntCIP());
            json.put("int_PAF", t.getIntPAF());
            json.put("int_PAT", t.getIntPAT());
            json.put("int_QTE_REAPPROVISIONNEMENT",
                    (t.getIntQTEREAPPROVISIONNEMENT() != null ? t.getIntQTEREAPPROVISIONNEMENT() : 0));
            json.put("int_STOCK_REAPROVISONEMENT", (t.getIntSEUILMIN() != null ? t.getIntSEUILMIN() : 0));
            json.put("int_EAN13", t.getIntEAN13());
            json.put("int_S", t.getIntS());
            json.put("int_T", t.getIntT());
            json.put("int_SEUIL_MIN", (t.getIntSEUILMIN() != null ? t.getIntSEUILMIN() : 0));

            // Use zone from tuple (no lazy loading)
            if (zone != null && zone.getStrLIBELLEE() != null) {
                json.put("lg_ZONE_GEO_ID", zone.getStrLIBELLEE());
            } else {
                json.put("lg_ZONE_GEO_ID", "");
            }
            // Identifiant REEL de l'emplacement, en plus du libelle. « lg_ZONE_GEO_ID » porte
            // historiquement le libelle - les colonnes des grilles en vivent, on n'y touche pas -
            // mais la fiche article a besoin de l'identifiant pour reafficher l'emplacement et le
            // renvoyer tel quel. Sans lui, le formulaire renvoyait un libelle, que le serveur
            // devait rechercher parmi les libelles : deux emplacements homonymes suffisaient a
            // faire echouer l'enregistrement.
            json.put("lg_ZONE_GEO_ID_REEL", zone != null ? StringUtils.defaultString(zone.getLgZONEGEOID()) : "");

            // Grossiste par defaut de l'article : l'association @ManyToOne est EAGER, le
            // grossiste est deja hydrate avec la famille (aucune requete en plus). Sans ce
            // champ, la fenetre 'Gerer Grossiste' affichait un grossiste par defaut vide.
            json.put("lg_GROSSISTE_ID", t.getLgGROSSISTEID() != null
                    ? StringUtils.defaultString(t.getLgGROSSISTEID().getStrLIBELLE()) : "");

            if (t.getBoolDECONDITIONNE() == 0 && t.getBoolDECONDITIONNEEXIST() == 1) {
                Object[] deconditionnement = getDecondionneParent(t.getLgFAMILLEID());
                if (deconditionnement != null) {
                    json.put("lg_FAMILLE_DECONDITION_ID", deconditionnement[0]);
                    json.put("str_DESCRIPTION_DECONDITION", deconditionnement[1]);
                    json.put("int_NUMBER_AVAILABLE_DECONDITION", deconditionnement[2]);
                }
            }
            json.put("int_NUMBERDETAIL", t.getIntNUMBERDETAIL());

            json.put("int_PRICE_TIPS", t.getIntPRICETIPS());
            json.put("int_TAUX_MARQUE", t.getIntTAUXMARQUE());

            // Optional relationship fields - skipped in lite version
            // lg_TYPEETIQUETTE_ID, lg_CODE_ACTE_ID, lg_CODE_GESTION_ID,
            // lg_FABRIQUANT_ID, lg_INDICATEUR_REAPPROVISIONNEMENT_ID skipped
            json.put("str_CODE_TAUX_REMBOURSEMENT", t.getStrCODETAUXREMBOURSEMENT());
            json.put("str_CODE_REMISE", t.getStrCODEREMISE());
            // lg_REMISE_ID skipped in lite version

            json.put("bool_DECONDITIONNE", t.getBoolDECONDITIONNE());
            json.put("bool_DECONDITIONNE_EXIST", t.getBoolDECONDITIONNEEXIST());

            // lg_CODE_TVA_ID skipped in lite version ; plan du 03/12 (point 19) : la valeur de la TVA (colonne TVA)
            json.put("int_TVA", tauxTva(t.getLgCODETVAID()));
            json.put("int_NUMBER", stock);
            json.put("int_NUMBER_AVAILABLE", stock);
            json.put("str_STATUT", t.getStrSTATUT());

            json.put("bool_RESERVE", t.getBoolRESERVE());
            if (t.getBoolRESERVE() != null && t.getBoolRESERVE()) {
                json.put("int_SEUIL_RESERVE", t.getIntSEUILRESERVE() != null ? t.getIntSEUILRESERVE() : 0);
                json.put("int_SEUIL_MINI_RAYON",
                        t.getIntSEUILMINIRAYON() != null ? t.getIntSEUILMINIRAYON() : JSONObject.NULL);
                Integer reserveStock = getReserveStockNumber(t.getLgFAMILLEID(), empl);
                json.put("int_STOCK_RESERVE", reserveStock != null ? reserveStock : 0);
            }

            json.put("dt_CREATED", DateUtil.convertDateToDD_MM_YYYY_HH_mm(t.getDtCREATED()));
            json.put("dt_UPDATED", DateUtil.convertDateToDD_MM_YYYY_HH_mm(t.getDtUPDATED()));

            json.put("lg_EMPLACEMENT_ID", empl);
            if (checkExpirationdate) {
                json.put("checkExpirationdate", t.getBoolCHECKEXPIRATIONDATE());
            } else {
                json.put("checkExpirationdate", false);
            }

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }

        TFamille t = (TFamille) tuple[0];

        json.put("produitState", new JSONObject(
                etatPrecharge != null ? etatPrecharge : productStateService.getEtatProduit(t.getLgFAMILLEID())));

        return json;
    }

    private JSONObject buildProduitData(boolean canceledAction, Object[] tuple, Object[] objArray, TUser user,
            String empl, boolean checkExpirationdate) {
        return buildProduitData(canceledAction, tuple, objArray, user, empl, checkExpirationdate, true);
    }

    /**
     * @param complet
     *            false pour le formulaire « Modifier » : ni dernier inventaire, derniere vente, peremption proche,
     *            derniere entree, date de livraison, ni etat des commandes (lenteurs d'appaul, 12/11 : la moitie du
     *            temps de la fiche, pour des champs que ce formulaire n'affiche pas)
     */
    private JSONObject buildProduitData(boolean canceledAction, Object[] tuple, Object[] objArray, TUser user,
            String empl, boolean checkExpirationdate, boolean complet) {
        JSONObject json = new JSONObject();
        Object[] datesGroupees = null;
        try {
            TFamille t = (TFamille) tuple[0];
            int stock = ((Number) tuple[1]).intValue();
            GammeProduit gamme = tuple.length > 2 ? (GammeProduit) tuple[2] : null;
            Laboratoire labo = tuple.length > 3 ? (Laboratoire) tuple[3] : null;
            TFamillearticle familleArticle = tuple.length > 4 ? (TFamillearticle) tuple[4] : null;
            TGrossiste grossiste = tuple.length > 5 ? (TGrossiste) tuple[5] : null;
            TZoneGeographique zone = tuple.length > 6 ? (TZoneGeographique) tuple[6] : null;
            TTypeetiquette etiquette = tuple.length > 7 ? (TTypeetiquette) tuple[7] : null;
            TCodeActe codeActe = tuple.length > 8 ? (TCodeActe) tuple[8] : null;
            TCodeGestion codeGestion = tuple.length > 9 ? (TCodeGestion) tuple[9] : null;
            TFabriquant fabriquant = tuple.length > 10 ? (TFabriquant) tuple[10] : null;
            TIndicateurReapprovisionnement indicateur = tuple.length > 11 ? (TIndicateurReapprovisionnement) tuple[11]
                    : null;
            TRemise remise = tuple.length > 12 ? (TRemise) tuple[12] : null;
            TCodeTva codeTva = tuple.length > 13 ? (TCodeTva) tuple[13] : null;

            json.put("ACTION_DESACTIVE_PRODUIT", canceledAction);
            json.put("BTNDELETE", Boolean.valueOf(objArray[1].toString()));
            json.put("P_BT_UPDATE", Boolean.valueOf(objArray[2].toString()));
            json.put("P_UPDATE_PAF", Boolean.valueOf(objArray[3].toString()));
            json.put("P_UPDATE_PRIXVENTE", Boolean.valueOf(objArray[4].toString()));
            json.put("P_UPDATE_CODETABLEAU", Boolean.valueOf(objArray[5].toString()));
            json.put("P_UPDATE_CODEREMISE", Boolean.valueOf(objArray[6].toString()));
            json.put("P_UPDATE_CIP", Boolean.valueOf(objArray[7].toString()));
            json.put("P_UPDATE_DESIGNATION", Boolean.valueOf(objArray[8].toString()));
            json.put("lg_FAMILLE_ID", t.getLgFAMILLEID());
            json.put("scheduled", t.isScheduled());
            json.put("sensible", t.isSensible());
            json.put("codeEanFabriquant", t.getCodeEanFabriquant());
            json.put("str_PSCODE", StringUtils.defaultString(t.getStrPSCODE()));

            try {
                if (gamme != null) {
                    json.put("gammeId", gamme.getId());
                }
            } catch (Exception e) {
            }
            try {
                if (labo != null) {
                    json.put("laboratoireId", labo.getId());
                }
            } catch (Exception e) {
            }
            json.put("dt_Peremtion",
                    (t.getDtPEREMPTION() != null ? date.formatterShort.format(t.getDtPEREMPTION()) : ""));
            json.put("dtPEREMPTION", (t.getDtPEREMPTION() != null ? date.formatterMysqlShort.format(t.getDtPEREMPTION())
                    : LocalDate.now().toString()));
            if (familleArticle != null) {
                json.put("lg_FAMILLEARTICLE_ID", familleArticle.getStrLIBELLE());
            }
            json.put("str_NAME", t.getStrNAME());
            json.put("STATUS", t.getIntORERSTATUS());
            json.put("str_DESCRIPTION", t.getStrDESCRIPTION());
            json.put("classe", abcLettre(t.getLgCLASSEABCID()));
            json.put("int_PRICE", t.getIntPRICE());
            if (grossiste != null) {
                json.put("lg_GROSSISTE_ID", grossiste.getStrLIBELLE());
            }
            json.put("int_CIP", t.getIntCIP());
            json.put("int_PAF", t.getIntPAF());
            json.put("int_PAT", t.getIntPAT());
            json.put("int_QTE_REAPPROVISIONNEMENT",
                    (t.getIntQTEREAPPROVISIONNEMENT() != null ? t.getIntQTEREAPPROVISIONNEMENT() : 0));
            json.put("int_STOCK_REAPROVISONEMENT", (t.getIntSEUILMIN() != null ? t.getIntSEUILMIN() : 0));
            json.put("int_EAN13", t.getIntEAN13());
            json.put("int_S", t.getIntS());
            json.put("int_T", t.getIntT());
            json.put("int_SEUIL_MIN", (t.getIntSEUILMIN() != null ? t.getIntSEUILMIN() : 0));
            if (zone != null && zone.getStrLIBELLEE() != null) {
                json.put("lg_ZONE_GEO_ID", zone.getStrLIBELLEE());
            } else {
                json.put("lg_ZONE_GEO_ID", "");
            }
            // Identifiant REEL de l'emplacement, en plus du libelle. « lg_ZONE_GEO_ID » porte
            // historiquement le libelle - les colonnes des grilles en vivent, on n'y touche pas -
            // mais la fiche article a besoin de l'identifiant pour reafficher l'emplacement et le
            // renvoyer tel quel. Sans lui, le formulaire renvoyait un libelle, que le serveur
            // devait rechercher parmi les libelles : deux emplacements homonymes suffisaient a
            // faire echouer l'enregistrement.
            json.put("lg_ZONE_GEO_ID_REEL", zone != null ? StringUtils.defaultString(zone.getLgZONEGEOID()) : "");
            if (t.getBoolDECONDITIONNE() == 0 && t.getBoolDECONDITIONNEEXIST() == 1) {
                Object[] deconditionnement = getDecondionneParent(t.getLgFAMILLEID());
                if (deconditionnement != null) {
                    json.put("lg_FAMILLE_DECONDITION_ID", deconditionnement[0]);
                    json.put("str_DESCRIPTION_DECONDITION", deconditionnement[1]);
                    json.put("int_NUMBER_AVAILABLE_DECONDITION", deconditionnement[2]);
                }
            }
            json.put("int_NUMBERDETAIL", t.getIntNUMBERDETAIL());
            // gestion des details, lot 1 (04/12) : seuil de suggestion de deconditionnement (NULL vaut 0)
            json.put("int_SEUILDETAIL", rest.service.impl.details.SeuilDetail.valeur(t.getIntSEUILDETAIL()));

            // Socle ABC (Lot 0) : code geo (editable) + classe ABC (lecture seule sur la fiche)
            json.put("str_CODE_GEO_ARTICLE", t.getStrCODEGEOARTICLE() != null ? t.getStrCODEGEOARTICLE() : "");
            json.put("str_CODE_GEO_ARTICLE_RESERVE", StringUtils.defaultString(t.getStrCODEGEOARTICLERESERVE()));
            json.put("int_COLISAGE", t.getIntCOLISAGE() != null ? t.getIntCOLISAGE() : "");
            json.put("lg_CLASSE_ABC_ID", t.getLgCLASSEABCID() != null ? t.getLgCLASSEABCID() : "");
            // Reappro par produit + flags (Phase A). NULL -> true / valeur vide cote front.
            json.put("bool_CALCUL_SEUIL", t.getBoolCALCULSEUIL() == null ? true : t.getBoolCALCULSEUIL());
            json.put("bool_SUGGERABLE", t.getBoolSUGGERABLE() == null ? true : t.getBoolSUGGERABLE());
            json.put("bool_REMISE", t.getBoolREMISE() == null ? true : t.getBoolREMISE());
            json.put("int_Q1_SEUIL_REAPPRO", t.getIntQ1SEUILREAPPRO() != null ? t.getIntQ1SEUILREAPPRO() : "");
            json.put("int_Q2_QTE_REAPPRO", t.getIntQ2QTEREAPPRO() != null ? t.getIntQ2QTEREAPPRO() : "");

            json.put("int_PRICE_TIPS", t.getIntPRICETIPS());
            json.put("int_TAUX_MARQUE", t.getIntTAUXMARQUE());
            try {
                if (etiquette != null) {
                    json.put("lg_TYPEETIQUETTE_ID", etiquette.getStrDESCRIPTION());
                }
            } catch (Exception e) {
            }
            try {
                if (codeActe != null) {
                    json.put("lg_CODE_ACTE_ID", codeActe.getStrLIBELLEE());
                }
            } catch (Exception e) {
            }
            try {
                if (codeGestion != null) {
                    json.put("lg_CODE_GESTION_ID", codeGestion.getStrCODEBAREME());
                }
            } catch (Exception e) {
            }
            try {
                if (fabriquant != null) {
                    json.put("lg_FABRIQUANT_ID", fabriquant.getStrNAME());
                }
            } catch (Exception e) {

            }
            try {
                if (indicateur != null) {
                    json.put("lg_INDICATEUR_REAPPROVISIONNEMENT_ID", indicateur.getStrLIBELLEINDICATEUR());
                }
            } catch (Exception e) {

            }
            json.put("str_CODE_TAUX_REMBOURSEMENT", t.getStrCODETAUXREMBOURSEMENT());

            try {
                json.put("str_CODE_REMISE", t.getStrCODEREMISE());
                if (remise != null) {
                    json.put("lg_REMISE_ID", remise.getStrNAME());
                }
            } catch (Exception e) {

            }

            json.put("bool_DECONDITIONNE", t.getBoolDECONDITIONNE());
            json.put("bool_DECONDITIONNE_EXIST", t.getBoolDECONDITIONNEEXIST());

            // plan du 03/12 (point 19) : la valeur de la TVA, comme la liste
            json.put("int_TVA", tauxTva(codeTva != null ? codeTva : t.getLgCODETVAID()));
            try {
                if (codeTva != null) {
                    json.put("lg_CODE_TVA_ID", codeTva.getStrNAME());
                }
            } catch (Exception e) {

            }

            json.put("int_NUMBER", stock);
            json.put("int_NUMBER_AVAILABLE", stock);
            json.put("str_STATUT", t.getStrSTATUT());

            json.put("bool_RESERVE", t.getBoolRESERVE());

            if (t.getBoolRESERVE()) {
                json.put("int_SEUIL_RESERVE", t.getIntSEUILRESERVE() != null ? t.getIntSEUILRESERVE() : 0);
                json.put("int_SEUIL_MINI_RAYON",
                        t.getIntSEUILMINIRAYON() != null ? t.getIntSEUILMINIRAYON() : JSONObject.NULL);
                if ("1".equals(empl)) {
                    Integer reserveStock = getReserveStockNumber(t.getLgFAMILLEID(), empl);
                    if (reserveStock != null) {
                        json.put("int_STOCK_RESERVE", reserveStock);
                    }
                }
            }

            json.put("dt_CREATED", DateUtil.convertDateToDD_MM_YYYY_HH_mm(t.getDtCREATED()));
            json.put("dt_UPDATED", DateUtil.convertDateToDD_MM_YYYY_HH_mm(t.getDtUPDATED()));

            json.put("lg_EMPLACEMENT_ID", empl);
            if (checkExpirationdate) {
                json.put("checkExpirationdate", t.getBoolCHECKEXPIRATIONDATE());
            } else {
                json.put("checkExpirationdate", false);
            }
            if (!complet) {
                return json;
            }
            /* retour du 22/11 (lot 9) : qui a cree l'article (notification « Ajout de nouveau produit ») */
            json.put("str_CREE_PAR", createurArticle(t.getLgFAMILLEID()));
            /* plan du 19/11, point 6 b : une lecture pour les quatre dates, repli sur les lectures separees */
            datesGroupees = datesFiche(t.getLgFAMILLEID(), empl);
            if (datesGroupees != null) {
                json.put("dt_LAST_INVENTAIRE", datesGroupees[0]);
                json.put("dt_LAST_VENTE", datesGroupees[1]);
            } else {
                try {

                    json.put("dt_LAST_INVENTAIRE", dateDerniereInventare(t.getLgFAMILLEID(), user));
                } catch (Exception e) {
                    LOG.log(Level.SEVERE, null, e);
                }

                try {

                    String dateVente = dateDerniereVente(t.getLgFAMILLEID(), user);

                    json.put("dt_LAST_VENTE", dateVente);

                } catch (Exception e) {
                    LOG.log(Level.SEVERE, null, e);
                }
            }
            // Vue details de la fiche article : date de peremption la plus proche (lot en stock, sinon fiche)
            // avec le numero du lot et sa quantite en stock
            Object[] proche = peremptionProche(t);
            json.put("dt_PEREMPTION_PROCHE", proche[0]);
            json.put("lot_PEREMPTION_PROCHE", proche[1]);
            json.put("qte_PEREMPTION_PROCHE", proche[2]);

            if (datesGroupees != null) {
                json.put("dt_LAST_ENTREE", datesGroupees[2]);
            } else {
                try {

                    String dateEntree = dateEntree(t.getLgFAMILLEID());

                    json.put("dt_LAST_ENTREE", dateEntree);

                } catch (Exception e) {
                    LOG.log(Level.SEVERE, null, e);
                }
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }

        TFamille t = (TFamille) tuple[0];
        if (datesGroupees != null) {
            if (datesGroupees[3] != null) {
                json.put("dt_DATE_LIVRAISON", datesGroupees[3]);
            }
        } else {
            java.util.Date deliveryDate = findLatestDeliveryDate(t.getLgFAMILLEID());

            if (deliveryDate != null) {
                json.put("dt_DATE_LIVRAISON", DateConverter.convertDateToDD_MM_YYYY(deliveryDate));
            }
        }

        json.put("produitState", new JSONObject(productStateService.getEtatProduit(t.getLgFAMILLEID())));

        return json;
    }

    /**
     * Returns deconditioning parent product data: [lg_FAMILLE_ID, str_DESCRIPTION, int_NUMBER_AVAILABLE]
     */
    public Object[] getDecondionneParent(String produitId) {
        try {
            String sql = "SELECT f.lg_FAMILLE_ID, f.str_DESCRIPTION, fs.int_NUMBER_AVAILABLE "
                    + "FROM t_famille_stock fs " + "INNER JOIN t_famille f ON fs.lg_FAMILLE_ID = f.lg_FAMILLE_ID "
                    + "WHERE f.lg_FAMILLE_PARENT_ID = ?1 ";

            Query q = em.createNativeQuery(sql);
            q.setParameter(1, produitId);
            q.setMaxResults(1);

            return (Object[]) q.getSingleResult();

        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Returns the latest delivery date for a given product
     */
    private java.util.Date findLatestDeliveryDate(String familleId) {
        try {
            String sql = "SELECT bl.dt_DATE_LIVRAISON " + "FROM t_bon_livraison_detail bld "
                    + "INNER JOIN t_bon_livraison bl ON bld.lg_BON_LIVRAISON_ID = bl.lg_BON_LIVRAISON_ID "
                    + "WHERE bld.lg_FAMILLE_ID = ?1 AND bl.str_STATUT = 'is_Closed' "
                    + "ORDER BY bl.dt_DATE_LIVRAISON DESC ";

            Query q = em.createNativeQuery(sql);
            q.setParameter(1, familleId);
            q.setMaxResults(1);

            return (java.util.Date) q.getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.INFO, "Delivery date not found for famille: " + familleId);
            return null;
        }
    }

    public Integer getStock(String lgFAMILLEID, String lgEMPLACEMENT) {
        try {

            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaQuery<Integer> cq = cb.createQuery(Integer.class);
            Root<TFamilleStock> root = cq.from(TFamilleStock.class);
            cq.select(root.get(TFamilleStock_.intNUMBERAVAILABLE));
            cq.where(cb.and(cb.equal(root.get("lgFAMILLEID").get("lgFAMILLEID"), lgFAMILLEID)),
                    cb.equal(root.get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), lgEMPLACEMENT));
            Query q = em.createQuery(cq);
            q.setMaxResults(1);
            return (Integer) q.getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }
        return null;
    }

    /**
     * Date du dernier mouvement d'entree en stock de l'article, pour une ligne d'un BL clos (?1 : l'article). Par
     * l'index idx_hmvt_fam_type_created (V7.6.41.13) : une ligne lue.
     */
    static final String DERNIER_MOUVEMENT_ENTREE_SQL = "SELECT h.createdAt FROM hmvtproduit h"
            + " WHERE h.lg_FAMILLE_ID = ?1 AND h.typeMvt = '01' AND h.createdAt IS NOT NULL AND EXISTS (SELECT 1"
            + " FROM t_bon_livraison_detail d JOIN t_bon_livraison l ON l.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID"
            + " WHERE d.lg_BON_LIVRAISON_DETAIL = h.pkey AND d.lg_FAMILLE_ID = ?1 AND l.str_STATUT = 'is_Closed')"
            + " ORDER BY h.createdAt DESC LIMIT 1";

    /**
     * Cloture la plus recente d'un BL clos dont la ligne de l'article n'a pas de mouvement d'entree, plus recente que
     * y.a (le dernier mouvement d'entree) ; seules ces lignes peuvent l'emporter sur lui.
     */
    static final String ENTREE_SANS_MOUVEMENT_SQL = "SELECT MAX(bl.dt_UPDATED) FROM t_bon_livraison_detail bld"
            + " JOIN t_bon_livraison bl ON bl.lg_BON_LIVRAISON_ID = bld.lg_BON_LIVRAISON_ID WHERE bld.lg_FAMILLE_ID = ?1"
            + " AND bl.str_STATUT = 'is_Closed' AND bl.dt_UPDATED > COALESCE(y.a, '1000-01-01') AND NOT EXISTS (SELECT 1"
            + " FROM hmvtproduit h2 WHERE h2.pkey = bld.lg_BON_LIVRAISON_DETAIL AND h2.typeMvt = '01'"
            + " AND h2.createdAt IS NOT NULL)";

    /**
     * Ligne de la derniere entree en stock de l'apercu : { date d'entree, date du BL, quantite recue, grossiste }, ou
     * liste vide. Meme regle que la fiche (entree = mouvement « entree en stock » de la ligne, a defaut cloture du BL),
     * lue par l'index au lieu de relire chaque ligne de BL de l'article (lenteurs d'appaul, 12/11).
     */
    @SuppressWarnings("unchecked")
    private List<Object[]> derniereEntree(String produitId) {
        List<Object[]> a = em.createNativeQuery(
                DERNIER_MOUVEMENT_ENTREE_SQL.replace("SELECT h.createdAt FROM", "SELECT h.createdAt, h.pkey FROM"))
                .setParameter(1, produitId).getResultList();
        Object[] mouvement = a.isEmpty() ? null : a.get(0);
        String sansMouvement = ENTREE_SANS_MOUVEMENT_SQL
                .replace("SELECT MAX(bl.dt_UPDATED) FROM", "SELECT bl.dt_UPDATED, bld.lg_BON_LIVRAISON_DETAIL FROM")
                .replace(" AND bl.dt_UPDATED > COALESCE(y.a, '1000-01-01')",
                        mouvement == null ? "" : " AND bl.dt_UPDATED > ?2")
                + " AND bl.dt_UPDATED IS NOT NULL ORDER BY bl.dt_UPDATED DESC LIMIT 1";
        Query qb = em.createNativeQuery(sansMouvement).setParameter(1, produitId);
        if (mouvement != null) {
            qb.setParameter(2, mouvement[0]);
        }
        List<Object[]> b = qb.getResultList();
        Object[] retenue = b.isEmpty() ? mouvement : b.get(0);
        if (retenue == null) {
            return java.util.Collections.emptyList();
        }
        List<Object[]> ligne = em.createNativeQuery("SELECT bl.dt_DATE_LIVRAISON, bld.int_QTE_RECUE, g.str_LIBELLE"
                + " FROM t_bon_livraison_detail bld JOIN t_bon_livraison bl ON bl.lg_BON_LIVRAISON_ID = bld.lg_BON_LIVRAISON_ID"
                + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = bld.lg_GROSSISTE_ID WHERE bld.lg_BON_LIVRAISON_DETAIL = ?1")
                .setParameter(1, retenue[1]).setMaxResults(1).getResultList();
        Object[] d = ligne.isEmpty() ? new Object[3] : ligne.get(0);
        return java.util.Collections.singletonList(new Object[] { retenue[0], d[0], d[1], d[2] });
    }

    /**
     * Date de mise en stock la plus recente (jj/mm/aaaa hh:mm), BL entres en stock seulement : date du mouvement «
     * entree en stock » de la ligne, a defaut date de cloture du BL. Meme regle que l'apercu (retours du 10/10).
     */
    private String dateEntree(String lgFAMILLEID) {
        try {
            /*
             * Lenteurs d'appaul (12/11) : la regle ne change pas, seule la lecture change. Avant, chaque ligne de BL de
             * l'article et son mouvement etaient relus (177 a 470 lignes, 334 a 1 664 lectures disque a froid). Le
             * maximum vient soit du dernier mouvement d'entree (index article, type, date : une ligne lue), soit d'une
             * ligne sans mouvement, dont seule la cloture du BL compte, et qui n'importe que si elle est plus recente.
             */
            Query q = em.createNativeQuery("SELECT DATE_FORMAT(GREATEST(COALESCE(z.a, z.b), COALESCE(z.b, z.a)), "
                    + "'%d/%m/%Y %H:%i') FROM (SELECT y.a, (" + ENTREE_SANS_MOUVEMENT_SQL + ") AS b FROM (" + "SELECT ("
                    + DERNIER_MOUVEMENT_ENTREE_SQL + ") AS a) y) z");
            q.setParameter(1, lgFAMILLEID);
            List<?> r = q.getResultList();
            return r.isEmpty() || r.get(0) == null ? "" : r.get(0).toString();
        } catch (Exception e) {
            LOG.log(Level.FINE, "dateEntree", e);
            return "";
        }
    }

    /**
     * Date de peremption la plus proche d'un produit : le lot en stock qui perime le premier (perime compris, c'est
     * justement ce qu'il faut voir), sinon la date de peremption portee par la fiche. Vide s'il n'y en a aucune.
     */
    public String datePeremptionProche(TFamille t) {
        return (String) peremptionProche(t)[0];
    }

    /** [date jj/mm/aaaa ou "", numero de lot ou "", quantite en stock du lot ou ""]. */
    @Override
    @javax.ejb.TransactionAttribute(javax.ejb.TransactionAttributeType.SUPPORTS)
    public Object[] peremptionProche(String produitId) {
        /*
         * rapport d'exploitation du 13/11, point 2 : information facultative de l'ecran de vente. Sans transaction
         * (pure lecture), une connexion en echec n'entraine pas d'annulation, et l'echec rend une peremption vide au
         * lieu d'une erreur technique (caisse 4 le 13/11 a 18:37 : « Communications link failure » apres 42 s).
         */
        if (produitId == null || produitId.trim().isEmpty()) {
            return new Object[] { "", "", "" };
        }
        TFamille t;
        try {
            t = em.find(TFamille.class, produitId.trim());
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "peremptionProche : lecture du produit impossible", e);
            return new Object[] { "", "", "" };
        }
        return t == null ? new Object[] { "", "", "" } : peremptionProche(t);
    }

    public Object[] peremptionProche(TFamille t) {
        try {
            List<Object[]> lots = em.createQuery("SELECT l.dtPEREMPTION, l.intNUMLOT, l.currentStock FROM TLot l"
                    + " WHERE l.lgFAMILLEID.lgFAMILLEID = ?1 AND l.dtPEREMPTION IS NOT NULL AND l.currentStock > 0"
                    + " ORDER BY l.dtPEREMPTION ASC", Object[].class).setParameter(1, t.getLgFAMILLEID())
                    .setMaxResults(1).getResultList();
            java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("dd/MM/yyyy");
            if (!lots.isEmpty()) {
                Object[] l = lots.get(0);
                return new Object[] { f.format((java.util.Date) l[0]), l[1] == null ? "" : String.valueOf(l[1]),
                        l[2] == null ? "" : String.valueOf(l[2]) };
            }
            return new Object[] { t.getDtPEREMPTION() == null ? "" : f.format(t.getDtPEREMPTION()), "", "" };
        } catch (Exception e) {
            LOG.log(Level.WARNING, "peremptionProche", e);
            return new Object[] { "", "", "" };
        }
    }

    /*
     * Retour du 15/10 (lenteur a l'ouverture de « Modification » et « Detail sur l'article ») : l'ancien calcul
     * joignait TOUTES les lignes de vente de l'article puis triait (22 000 lignes pour un gros vendeur du banc, 118 ms
     * a chaud, bien plus a froid). Meme resultat, en deux lectures courtes appuyees sur l'index (lg_FAMILLE_ID,
     * dt_CREATED) (migration V7.1.8) : 1. la vente valide de la ligne la plus recente de l'article (lecture a rebours,
     * arret a la premiere valide) ; 2. une vente valide de l'article cloturee APRES celle-ci (vente restee en attente
     * puis cloturee plus tard) : la plus recente l'emporte. Le resultat est donc exactement le maximum des dates de
     * vente, comme avant.
     */
    private static final String VENTE_VALIDE = " JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID"
            + " WHERE u.lg_EMPLACEMENT_ID = ?2 AND p.b_IS_CANCEL = 0 AND p.str_STATUT = 'is_Closed' AND p.int_PRICE > 0";

    /*
     * Plan du 19/11, point 6 b : les deux lectures de dateDerniereVente en une instruction (meme regle : la vente de la
     * ligne la plus recente, sinon une vente valide cloturee apres elle). ?1 article, ?2 emplacement.
     */
    static final String DERNIERE_VENTE_SQL = "SELECT DATE_FORMAT(COALESCE((SELECT MAX(p.dt_UPDATED)"
            + " FROM t_preenregistrement p JOIN t_preenregistrement_detail d"
            + " ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID AND d.lg_FAMILLE_ID = ?1" + VENTE_VALIDE
            + " AND p.dt_UPDATED > v.a), v.a), '%d/%m/%Y %H:%i') FROM (SELECT (SELECT p.dt_UPDATED"
            + " FROM t_preenregistrement_detail d"
            + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID" + VENTE_VALIDE
            + " AND d.lg_FAMILLE_ID = ?1 ORDER BY d.dt_CREATED DESC LIMIT 1) AS a) v";

    /*
     * Plan du 19/11, point 6 b : dates de la fiche « Detail » en UNE lecture (dernier inventaire clos de l'emplacement,
     * derniere vente, derniere entree, derniere livraison) ; avant, cinq lectures separees. Chaque sous-requete reprend
     * la regle de la methode qui la calculait seule (dateDerniereInventare, dateDerniereVente, dateEntree,
     * findLatestDeliveryDate). Colonne 1 : 1 si un inventaire clos existe (sa date peut etre nulle).
     */
    static final String DATES_FICHE_SQL = "SELECT EXISTS (SELECT 1 FROM t_inventaire_famille f"
            + " JOIN t_inventaire i ON i.lg_INVENTAIRE_ID = f.lg_INVENTAIRE_ID JOIN t_user ui ON ui.lg_USER_ID = i.lg_USER_ID"
            + " WHERE ui.lg_EMPLACEMENT_ID = ?2 AND i.str_STATUT = 'is_Closed' AND f.lg_FAMILLE_ID = ?1),"
            + " (SELECT DATE_FORMAT(i.dt_UPDATED, '%d/%m/%Y %H:%i') FROM t_inventaire_famille f"
            + " JOIN t_inventaire i ON i.lg_INVENTAIRE_ID = f.lg_INVENTAIRE_ID JOIN t_user ui ON ui.lg_USER_ID = i.lg_USER_ID"
            + " WHERE ui.lg_EMPLACEMENT_ID = ?2 AND i.str_STATUT = 'is_Closed' AND f.lg_FAMILLE_ID = ?1"
            + " ORDER BY i.dt_UPDATED DESC LIMIT 1)," + " (" + DERNIERE_VENTE_SQL + "),"
            + " (SELECT DATE_FORMAT(GREATEST(COALESCE(z.a, z.b), COALESCE(z.b, z.a)), '%d/%m/%Y %H:%i') FROM (SELECT y.a, ("
            + ENTREE_SANS_MOUVEMENT_SQL + ") AS b FROM (SELECT (" + DERNIER_MOUVEMENT_ENTREE_SQL + ") AS a) y) z),"
            + " (SELECT DATE_FORMAT(bl.dt_DATE_LIVRAISON, '%d/%m/%Y') FROM t_bon_livraison_detail bld"
            + " INNER JOIN t_bon_livraison bl ON bld.lg_BON_LIVRAISON_ID = bl.lg_BON_LIVRAISON_ID"
            + " WHERE bld.lg_FAMILLE_ID = ?1 AND bl.str_STATUT = 'is_Closed' ORDER BY bl.dt_DATE_LIVRAISON DESC LIMIT 1)";

    /**
     * { dt_LAST_INVENTAIRE, dt_LAST_VENTE, dt_LAST_ENTREE, dt_DATE_LIVRAISON } comme les quatre methodes separees
     * (inventaire : "" sans inventaire clos ; vente et entree : "" ; livraison : null si aucune), ou null si la lecture
     * groupee echoue (l'appelant revient alors aux methodes separees).
     */
    Object[] datesFiche(String produitId, String empl) {
        try {
            Object[] r = (Object[]) em.createNativeQuery(DATES_FICHE_SQL).setParameter(1, produitId)
                    .setParameter(2, empl).getSingleResult();
            boolean inventaire = r[0] instanceof Number ? ((Number) r[0]).intValue() != 0 : Boolean.TRUE.equals(r[0]);
            return new Object[] { inventaire ? (r[1] == null ? null : r[1].toString()) : "",
                    r[2] == null ? "" : r[2].toString(), r[3] == null ? "" : r[3].toString(),
                    r[4] == null ? null : r[4].toString() };
        } catch (Exception e) {
            LOG.log(Level.WARNING, "datesFiche : repli sur les lectures separees", e);
            return null;
        }
    }

    public String dateDerniereVente(String lgFAMILLEID, TUser user) {
        try {
            String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            @SuppressWarnings("unchecked")
            List<Object> l = em
                    .createNativeQuery("SELECT p.dt_UPDATED FROM t_preenregistrement_detail d"
                            + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID"
                            + VENTE_VALIDE + " AND d.lg_FAMILLE_ID = ?1 ORDER BY d.dt_CREATED DESC LIMIT 1")
                    .setParameter(1, lgFAMILLEID).setParameter(2, empl).getResultList();
            if (l.isEmpty() || l.get(0) == null) {
                return "";
            }
            java.util.Date derniere = (java.util.Date) l.get(0);
            Object plusTard = em.createNativeQuery("SELECT MAX(p.dt_UPDATED) FROM t_preenregistrement p"
                    + " JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
                    + " AND d.lg_FAMILLE_ID = ?1" + VENTE_VALIDE + " AND p.dt_UPDATED > ?3")
                    .setParameter(1, lgFAMILLEID).setParameter(2, empl).setParameter(3, derniere).getSingleResult();
            if (plusTard instanceof java.util.Date) {
                derniere = (java.util.Date) plusTard;
            }
            return new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(derniere);
        } catch (Exception e) {
            LOG.log(Level.FINE, "Derniere vente non calculee", e);
            return "";
        }
    }

    public String dateDerniereInventare(String lgFAMILLEID, TUser user) {
        String date = "";
        try {

            CriteriaBuilder cb = em.getCriteriaBuilder();
            CriteriaQuery<String> cq = cb.createQuery(String.class);
            Root<TInventaireFamille> root = cq.from(TInventaireFamille.class);
            Join<TInventaireFamille, TInventaire> jp = root.join("lgINVENTAIREID", JoinType.INNER);
            Join<TInventaireFamille, TFamille> jf = root.join("lgFAMILLEID", JoinType.INNER);
            Predicate predicate = cb.conjunction();
            predicate = cb.and(predicate, cb.equal(jp.get("lgUSERID").get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"),
                    user.getLgEMPLACEMENTID().getLgEMPLACEMENTID()));

            predicate = cb.and(predicate, cb.equal(jp.get(TInventaire_.strSTATUT), "is_Closed"));

            predicate = cb.and(predicate, cb.equal(jf.get(TFamille_.lgFAMILLEID), lgFAMILLEID));
            cq.select(cb.function("DATE_FORMAT", String.class, jp.get(TInventaire_.dtUPDATED),
                    cb.literal("%d/%m/%Y %H:%i"))).orderBy(cb.desc(jp.get(TInventaire_.dtUPDATED)));

            cq.where(predicate);
            Query q = em.createQuery(cq);

            q.setFirstResult(0);
            q.setMaxResults(1);
            date = (String) q.getSingleResult();

        } catch (Exception e) {
            LOG.info(e.getLocalizedMessage());
        }
        return date;
    }

    /**
     * Returns the reserve stock number for a product
     */
    private Integer getReserveStockNumber(String produitId, String empl) {
        try {
            String sql = "SELECT tsf.int_NUMBER " + "FROM t_type_stock_famille tsf "
                    + "WHERE tsf.lg_TYPE_STOCK_ID = '2' " + "AND tsf.lg_FAMILLE_ID = ?1 "
                    + "AND tsf.lg_EMPLACEMENT_ID = ?2";

            Query q = em.createNativeQuery(sql);
            q.setParameter(1, produitId);
            q.setParameter(2, empl);
            q.setMaxResults(1);

            Object result = q.getSingleResult();
            return result != null ? ((Number) result).intValue() : null;

        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public JSONObject fetchOne(List<TPrivilege> usersPrivileges, TUser user, String produitId) {
        return fetchOne(usersPrivileges, user, produitId, true);
    }

    @Override
    public JSONObject fetchOneModification(List<TPrivilege> usersPrivileges, TUser user, String produitId) {
        return fetchOne(usersPrivileges, user, produitId, false);
    }

    private JSONObject fetchOne(List<TPrivilege> usersPrivileges, TUser user, String produitId, boolean complet) {
        boolean checkExpirationdate = checkDatePeremption();
        JSONObject data = new JSONObject();
        Object[] objs = getPrivilegeProductByUser(user.getLgUSERID());
        boolean canceledBtn = Constant.hasAuthorityByName(usersPrivileges, Constant.ACTION_DESACTIVE_PRODUIT);

        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();

        TFamille famille = this.em.find(TFamille.class, produitId);
        if (famille == null) {
            return data;
        }
        Integer stockResult = getStock(famille.getLgFAMILLEID(), empl);
        int stock = stockResult != null ? stockResult : 0;
        Object[] tuple = new Object[] { famille, stock, famille.getGamme(), famille.getLaboratoire(),
                famille.getLgFAMILLEARTICLEID(), famille.getLgGROSSISTEID(), famille.getLgZONEGEOID(),
                famille.getLgTYPEETIQUETTEID(), famille.getLgCODEACTEID(), famille.getLgCODEGESTIONID(),
                famille.getLgFABRIQUANTID(), famille.getLgINDICATEURREAPPROVISIONNEMENTID(), famille.getLgREMISEID(),
                famille.getLgCODETVAID() };

        return data.put("data", buildProduitData(canceledBtn, tuple, objs, user, empl, checkExpirationdate, complet));
    }
}
