package rest.service.impl;

import dal.TEmplacement;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TGrossiste;
import dal.TMouvementReserve;
import dal.TSuggestionReserve;
import dal.TTypeStockFamille;
import dal.TUser;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.Comparator;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Resource;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.LockTimeoutException;
import javax.persistence.OptimisticLockException;
import javax.persistence.PersistenceContext;
import javax.persistence.PessimisticLockException;
import javax.persistence.Query;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.ReserveService;
import static rest.service.ReserveService.PRIVILEGE_ANNULATION;

/**
 * Implementation du service de reserve. Chaque mutation rayon/reserve s'execute dans sa PROPRE transaction JTA
 * (REQUIRES_NEW) : validation prealable, verrou pessimiste sur la ligne de stock reserve, et trace systematique dans
 * t_mouvement_reserve.
 */
@Stateless
public class ReserveServiceImpl implements ReserveService {

    private static final Logger LOG = Logger.getLogger(ReserveServiceImpl.class.getName());

    private static final String TYPE_STOCK_RAYON = "1";
    private static final String TYPE_STOCK_RESERVE = "2";

    /** Recherche des listes de la reserve : nom, CIP, EAN ou code chez un grossiste (audit du 24/12). */
    static final String RECHERCHE_ARTICLE = "AND (f.str_NAME LIKE ?2 OR f.str_DESCRIPTION LIKE ?2 OR f.int_CIP LIKE ?2"
            + " OR f.int_EAN13 LIKE ?2 OR EXISTS (SELECT 1 FROM t_famille_grossiste gr WHERE gr.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
            + " AND gr.str_STATUT = 'enable' AND gr.str_CODE_ARTICLE LIKE ?2)) ";
    private static final int DEFAULT_DELAI_REAPPRO = 3;
    private static final int DEFAULT_COEF_SECURITY = 1;

    // Codes d'echec exploitables par l'interface (compte rendu detaille des traitements).
    private static final String CODE_ARTICLE_INTROUVABLE = "ARTICLE_INTROUVABLE";
    private static final String CODE_QUANTITE_INVALIDE = "QUANTITE_INVALIDE";
    private static final String CODE_CONFIG_INCOMPLETE = "CONFIG_STOCK_INCOMPLETE";
    private static final String CODE_STOCK_RAYON_INSUFFISANT = "STOCK_RAYON_INSUFFISANT";
    private static final String CODE_STOCK_RESERVE_INSUFFISANT = "STOCK_RESERVE_INSUFFISANT";
    private static final String CODE_CONFLIT_CONCURRENCE = "CONFLIT_CONCURRENCE";
    private static final String CODE_ERREUR_TECHNIQUE = "ERREUR_TECHNIQUE";
    private static final String CODE_PRIVILEGE_MANQUANT = "PRIVILEGE_MANQUANT";
    private static final String CODE_MOUVEMENT_INTROUVABLE = "MOUVEMENT_INTROUVABLE";
    private static final String CODE_DEJA_ANNULE = "DEJA_ANNULE";
    private static final String CODE_ANNULER_AJUSTEMENT = "ANNULER_PAR_AJUSTEMENT";

    // Delai d'attente maximal du verrou sur la ligne de stock reserve. Si le moteur ne sait pas honorer ce hint
    // (cas de MySQL/InnoDB), c'est le innodb_lock_wait_timeout du serveur qui s'applique.
    private static final String LOCK_TIMEOUT_HINT = "javax.persistence.lock.timeout";
    private static final int LOCK_TIMEOUT_MS = 5000;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @Resource
    private SessionContext sessionContext;

    @javax.ejb.EJB
    private rest.service.InventaireService inventaireService;

    @javax.ejb.EJB
    private rest.service.utils.ReportExcelExportService reportExcelExportService;

    @javax.ejb.EJB
    private rest.service.LotService lotService;

    // ----------------------------------------------------------------- LISTING

    @Override
    public JSONObject listArticles(TUser user, String search, String type, int start, int limit) {
        LOG.log(Level.INFO, "listArticles type={0} search={1} start={2} limit={3} user={4}",
                new Object[] { type, search, start, limit, user.getLgUSERID() });
        // Compatibilite : "REASSORT" historique = articles a reassortir (suggestions reassort rayon)
        if ("REASSORT".equalsIgnoreCase(type)) {
            return suggestions(user, search, start, limit);
        }
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String like = (search == null || search.trim().isEmpty()) ? "%" : "%" + search.trim() + "%";

        // Clause de filtre supplementaire selon l'onglet
        String extra = "";
        boolean reapproSuggestion = false;
        if ("REAPPRO".equalsIgnoreCase(type)) {
            // rayon -> reserve : stock_rayon > int_SEUIL_RESERVE (non null et > 0)
            extra = " AND f.int_SEUIL_RESERVE IS NOT NULL AND f.int_SEUIL_RESERVE > 0 "
                    + " AND fs.int_NUMBER_AVAILABLE > f.int_SEUIL_RESERVE ";
            reapproSuggestion = true;
        } else if ("REASSORT_RAYON".equalsIgnoreCase(type)) {
            // reserve -> rayon : stock_rayon <= seuil_mini_rayon ET stock_reserve > 0
            extra = " AND f.int_SEUIL_MINI_RAYON IS NOT NULL "
                    + " AND fs.int_NUMBER_AVAILABLE <= f.int_SEUIL_MINI_RAYON " + " AND tsf.int_NUMBER > 0 ";
        }

        try {
            String base = "FROM t_type_stock_famille tsf " + "JOIN t_famille f ON f.lg_FAMILLE_ID = tsf.lg_FAMILLE_ID "
                    + "JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = tsf.lg_FAMILLE_ID "
                    + "  AND fs.lg_EMPLACEMENT_ID = tsf.lg_EMPLACEMENT_ID AND fs.str_STATUT = 'enable' "
                    + "WHERE tsf.lg_TYPE_STOCK_ID = '" + TYPE_STOCK_RESERVE + "' "
                    + "AND tsf.lg_EMPLACEMENT_ID = ?1 AND tsf.str_STATUT = 'enable' " + "AND f.bool_RESERVE = 1 "
                    + RECHERCHE_ARTICLE + extra;

            Query countQ = em.createNativeQuery("SELECT COUNT(DISTINCT tsf.lg_FAMILLE_ID) " + base);
            countQ.setParameter(1, empl);
            countQ.setParameter(2, like);
            long total = ((Number) countQ.getSingleResult()).longValue();

            Query q = em
                    .createNativeQuery("SELECT DISTINCT tsf.lg_FAMILLE_ID " + base + " ORDER BY f.str_DESCRIPTION ASC");
            q.setParameter(1, empl);
            q.setParameter(2, like);
            if (limit > 0) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
            }
            @SuppressWarnings("unchecked")
            List<String> ids = q.getResultList();

            LOG.log(Level.INFO, "listArticles empl={0} type={1} total={2}", new Object[] { empl, type, total });

            // Les produits et leurs stocks sont ramenes en DEUX requetes pour toute la page. Auparavant
            // chaque ligne coutait un chargement de produit plus deux lectures de stock, soit une
            // soixantaine d'aller-retours pour vingt lignes : c'etait la cause de la lenteur.
            java.util.Map<String, TFamille> produits = chargerFamilles(ids);
            java.util.Map<String, int[]> stocks = chargerStocks(ids, empl);

            JSONArray results = new JSONArray();
            for (String familleId : ids) {
                TFamille f = produits.get(familleId);
                if (f == null) {
                    LOG.log(Level.WARNING, "listArticles: TFamille introuvable pour id={0}", familleId);
                    continue;
                }
                int[] st = stocks.get(familleId);
                JSONObject json = buildArticleJson(f, st == null ? 0 : st[0], st == null ? 0 : st[1], true);
                if (reapproSuggestion) {
                    // REAPPRO rayon->reserve : suggestion = stock_rayon - int_SEUIL_RESERVE
                    int sr = json.optInt("int_STOCK_RAYON", 0);
                    int seuil = json.optInt("int_SEUIL_RESERVE", 0);
                    json.put("int_QTE_SUGGEREE", Math.max(0, sr - seuil));
                } else if ("REASSORT_RAYON".equalsIgnoreCase(type)) {
                    // REASSORT reserve->rayon : suggestion = int_SEUIL_RESERVE - stock_rayon,
                    // plafonnée au stock réserve disponible (cohérent avec suggestions()).
                    int sr = json.optInt("int_STOCK_RAYON", 0);
                    int seuil = json.optInt("int_SEUIL_RESERVE", 0);
                    int stockReserve = json.optInt("int_STOCK_RESERVE", 0);
                    json.put("int_QTE_SUGGEREE", Math.min(stockReserve, Math.max(0, seuil - sr)));
                }
                results.put(json);
            }
            LOG.log(Level.INFO, "listArticles retourne {0} articles", results.length());
            return new JSONObject().put("total", total).put("results", results);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "listArticles ECHEC type=" + type + " user=" + user.getLgUSERID(), e);
            return new JSONObject().put("total", 0).put("results", new JSONArray());
        }
    }

    /** Charge en UNE requete les produits d'une page, plutot qu'un par un. */
    private java.util.Map<String, TFamille> chargerFamilles(List<String> ids) {
        java.util.Map<String, TFamille> out = new java.util.HashMap<>();
        if (ids == null || ids.isEmpty()) {
            return out;
        }
        try {
            List<TFamille> familles = em
                    .createQuery("SELECT f FROM TFamille f WHERE f.lgFAMILLEID IN :ids", TFamille.class)
                    .setParameter("ids", ids).getResultList();
            for (TFamille f : familles) {
                out.put(f.getLgFAMILLEID(), f);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "chargerFamilles", e);
        }
        return out;
    }

    /**
     * Charge en UNE requete le stock rayon et le stock reserve de toute une page.
     *
     * @return pour chaque produit, un couple {stock rayon, stock reserve}
     */
    private java.util.Map<String, int[]> chargerStocks(List<String> ids, String empl) {
        java.util.Map<String, int[]> out = new java.util.HashMap<>();
        if (ids == null || ids.isEmpty()) {
            return out;
        }
        try {
            StringBuilder in = new StringBuilder();
            for (int i = 0; i < ids.size(); i++) {
                in.append(i == 0 ? "?" : ",?").append(i + 2);
            }
            Query q = em.createNativeQuery("SELECT f.lg_FAMILLE_ID, "
                    + "COALESCE(MAX(fs.int_NUMBER_AVAILABLE), 0), COALESCE(MAX(tsf.int_NUMBER), 0) "
                    + "FROM t_famille f " + "LEFT JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = f.lg_FAMILLE_ID "
                    + "  AND fs.lg_EMPLACEMENT_ID = ?1 AND fs.str_STATUT = 'enable' "
                    + "LEFT JOIN t_type_stock_famille tsf ON tsf.lg_FAMILLE_ID = f.lg_FAMILLE_ID "
                    + "  AND tsf.lg_EMPLACEMENT_ID = ?1 AND tsf.lg_TYPE_STOCK_ID = '" + TYPE_STOCK_RESERVE + "' "
                    + "WHERE f.lg_FAMILLE_ID IN (" + in + ") GROUP BY f.lg_FAMILLE_ID");
            q.setParameter(1, empl);
            for (int i = 0; i < ids.size(); i++) {
                q.setParameter(i + 2, ids.get(i));
            }
            @SuppressWarnings("unchecked")
            List<Object[]> rows = q.getResultList();
            for (Object[] r : rows) {
                out.put(String.valueOf(r[0]), new int[] { nombre(r[1]), nombre(r[2]) });
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "chargerStocks", e);
        }
        return out;
    }

    // ------------------------------------------------------------ SUGGESTIONS

    @Override
    public JSONObject suggestions(TUser user, String search, int start, int limit) {
        LOG.log(Level.FINE, "suggestions (reassort rayon) search={0} start={1} limit={2} user={3}",
                new Object[] { search, start, limit, user.getLgUSERID() });
        // Une SEULE requete ensembliste : l'ancienne version listait tous les articles en
        // reserve puis executait 3 requetes PAR article (em.find + stock rayon + stock
        // reserve) pour n'en garder que quelques-uns. Rafraichie en continu par la cloche
        // de notifications, elle prenait plusieurs secondes et encombrait les threads HTTP.
        // Regles et cles JSON strictement identiques.
        List<JSONObject> suggested = lignesSuggestions(user, search);

        long total = suggested.size();
        JSONArray results = new JSONArray();
        int from = Math.max(0, start);
        int to = (limit > 0) ? Math.min(suggested.size(), from + limit) : suggested.size();
        for (int i = from; i < to; i++) {
            results.put(suggested.get(i));
        }
        return new JSONObject().put("total", total).put("results", results);
    }

    @Override
    public long suggestionsCount(TUser user, String search) {
        // Compteur pour le badge de la cloche : meme regle metier, sans construire la liste JSON paginee.
        return lignesSuggestions(user, search).size();
    }

    /**
     * Lignes de suggestion de reassort du rayon, calculees en une seule requete SQL. Declencheur identique a
     * l'historique : stock_rayon <= seuil_mini_rayon ET stock_reserve > 0 ET min(stock_reserve, max(0, seuil_reserve -
     * stock_rayon)) > 0, tri par designation.
     */
    private List<JSONObject> lignesSuggestions(TUser user, String search) {
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String like = (search == null || search.trim().isEmpty()) ? "%" : "%" + search.trim() + "%";

        Query q = em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, f.str_DESCRIPTION, "
                + "COALESCE(z.str_LIBELLEE, '') AS zone_libelle, "
                + "COALESCE(MAX(fs.int_NUMBER_AVAILABLE), 0) AS stock_rayon, "
                + "COALESCE(MAX(tsf.int_NUMBER), 0) AS stock_reserve, "
                + "COALESCE(f.int_SEUIL_RESERVE, 0) AS seuil_reserve, " + "f.int_SEUIL_MINI_RAYON AS seuil_mini, "
                + "COALESCE(f.int_PAF, 0) AS paf, " + "COALESCE(f.int_PRICE, 0) AS prix, "
                + "f.str_CODE_GEO_ARTICLE_RESERVE AS code_geo_reserve " + "FROM t_type_stock_famille tsf "
                + "JOIN t_famille f ON f.lg_FAMILLE_ID = tsf.lg_FAMILLE_ID "
                + "LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID "
                + "LEFT JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = tsf.lg_FAMILLE_ID "
                + "  AND fs.lg_EMPLACEMENT_ID = tsf.lg_EMPLACEMENT_ID AND fs.str_STATUT = 'enable' "
                + "WHERE tsf.lg_TYPE_STOCK_ID = '" + TYPE_STOCK_RESERVE + "' "
                + "AND tsf.lg_EMPLACEMENT_ID = ?1 AND tsf.str_STATUT = 'enable' " + "AND f.bool_RESERVE = 1 "
                + "AND f.int_SEUIL_MINI_RAYON IS NOT NULL " + RECHERCHE_ARTICLE
                + "GROUP BY f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, f.str_DESCRIPTION, z.str_LIBELLEE, "
                + "f.int_SEUIL_RESERVE, f.int_SEUIL_MINI_RAYON, f.int_PAF, f.int_PRICE, f.str_CODE_GEO_ARTICLE_RESERVE "
                + "HAVING stock_rayon <= seuil_mini AND stock_reserve > 0 "
                + "AND LEAST(stock_reserve, GREATEST(0, seuil_reserve - stock_rayon)) > 0 "
                + "ORDER BY f.str_DESCRIPTION ASC");
        q.setParameter(1, empl);
        q.setParameter(2, like);
        @SuppressWarnings("unchecked")
        List<Object[]> rows = q.getResultList();

        List<JSONObject> suggested = new ArrayList<>();
        for (Object[] row : rows) {
            int stockRayon = row[5] != null ? ((Number) row[5]).intValue() : 0;
            int stockReserve = row[6] != null ? ((Number) row[6]).intValue() : 0;
            int seuilReserve = row[7] != null ? ((Number) row[7]).intValue() : 0;
            int sugg = Math.min(stockReserve, Math.max(0, seuilReserve - stockRayon));
            JSONObject json = new JSONObject();
            json.put("lg_FAMILLE_ID", (String) row[0]);
            json.put("int_CIP", row[1] != null ? String.valueOf(row[1]) : "");
            json.put("str_NAME", row[2] != null ? String.valueOf(row[2]) : "");
            json.put("str_DESCRIPTION", row[3] != null ? String.valueOf(row[3]) : "");
            json.put("lg_ZONE_GEO_ID", row[4] != null ? String.valueOf(row[4]) : "");
            json.put(CODE_GEO_RESERVE, codeGeoReserve(row[11] != null ? String.valueOf(row[11]) : null));
            json.put("int_STOCK_RAYON", stockRayon);
            json.put("int_STOCK_RESERVE", stockReserve);
            json.put("int_SEUIL_RESERVE", seuilReserve);
            json.put("int_SEUIL_MINI_RAYON", row[8] != null ? ((Number) row[8]).intValue() : JSONObject.NULL);
            json.put("int_PAF", row[9] != null ? ((Number) row[9]).intValue() : 0);
            json.put("int_PRICE", row[10] != null ? ((Number) row[10]).intValue() : 0);
            json.put("bool_RESERVE", true);
            json.put("int_QTE_SUGGEREE", sugg);
            suggested.add(json);
        }
        return suggested;
    }

    @Override
    public JSONObject suggestionsReappro(TUser user, String search, int start, int limit) {
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String like = (search == null || search.trim().isEmpty()) ? "%" : "%" + search.trim() + "%";

        String base = "FROM t_type_stock_famille tsf " + "JOIN t_famille f ON f.lg_FAMILLE_ID = tsf.lg_FAMILLE_ID "
                + "JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = tsf.lg_FAMILLE_ID "
                + "  AND fs.lg_EMPLACEMENT_ID = tsf.lg_EMPLACEMENT_ID AND fs.str_STATUT = 'enable' "
                + "WHERE tsf.lg_TYPE_STOCK_ID = '" + TYPE_STOCK_RESERVE + "' "
                + "AND tsf.lg_EMPLACEMENT_ID = ?1 AND tsf.str_STATUT = 'enable' " + "AND f.bool_RESERVE = 1 "
                + "AND f.int_SEUIL_RESERVE IS NOT NULL AND f.int_SEUIL_RESERVE > 0 "
                + "AND fs.int_NUMBER_AVAILABLE > f.int_SEUIL_RESERVE " + RECHERCHE_ARTICLE;

        Query q = em.createNativeQuery("SELECT DISTINCT tsf.lg_FAMILLE_ID " + base + " ORDER BY f.str_DESCRIPTION ASC");
        q.setParameter(1, empl);
        q.setParameter(2, like);
        @SuppressWarnings("unchecked")
        List<String> ids = q.getResultList();

        // Produits et stocks charges en DEUX requetes pour toute la liste. Auparavant chaque
        // article coutait un chargement plus deux lectures de stock : pour 83 articles, plus de
        // deux cents aller-retours, d'ou la seconde et demie d'attente.
        java.util.Map<String, TFamille> produits = chargerFamilles(ids);
        java.util.Map<String, int[]> stocks = chargerStocks(ids, empl);

        // suggestion reappro = max(0, stock_rayon - seuil_reserve), on garde > 0
        List<JSONObject> suggested = new ArrayList<>();
        for (String familleId : ids) {
            TFamille f = produits.get(familleId);
            if (f == null) {
                continue;
            }
            int[] st = stocks.get(familleId);
            JSONObject json = buildArticleJson(f, st == null ? 0 : st[0], st == null ? 0 : st[1], true);
            int sugg = Math.max(0, json.optInt("int_STOCK_RAYON", 0) - json.optInt("int_SEUIL_RESERVE", 0));
            json.put("int_QTE_SUGGEREE", sugg);
            if (sugg > 0) {
                suggested.add(json);
            }
        }

        long total = suggested.size();
        JSONArray results = new JSONArray();
        int from = Math.max(0, start);
        int to = (limit > 0) ? Math.min(suggested.size(), from + limit) : suggested.size();
        for (int i = from; i < to; i++) {
            results.put(suggested.get(i));
        }
        return new JSONObject().put("total", total).put("results", results);
    }

    // -------------------------------------------------------------- MUTATIONS

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject assort(TUser user, String familleId, int qte) {
        LOG.log(Level.INFO, "assort famille={0} qte={1} user={2}", new Object[] { familleId, qte, user.getLgUSERID() });
        return doMove(user, familleId, qte, TMouvementReserve.TYPE_ASSORT, true);
    }

    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject reassort(TUser user, String familleId, int qte) {
        LOG.log(Level.INFO, "reassort famille={0} qte={1} user={2}",
                new Object[] { familleId, qte, user.getLgUSERID() });
        return doMove(user, familleId, qte, TMouvementReserve.TYPE_REASSORT);
    }

    @Override
    public JSONObject reassortBatch(TUser user, List<JSONObject> items) {
        return doBatch(user, items, TMouvementReserve.TYPE_REASSORT, "reassortBatch");
    }

    @Override
    public JSONObject assortBatch(TUser user, List<JSONObject> items) {
        return doBatch(user, items, TMouvementReserve.TYPE_ASSORT, "assortBatch");
    }

    /**
     * Traitement en lot. Chaque ligne s'execute dans sa PROPRE transaction (REQUIRES_NEW) via le proxy du bean : une
     * ligne en echec n'annule plus les lignes deja passees, et le verrou pris sur la ligne de stock est relache
     * immediatement (pas un seul verrou geant tenu jusqu'a la fin du lot).
     *
     * <p>
     * Les lignes sont triees par identifiant produit : l'ordre d'acquisition des verrous est ainsi deterministe et
     * identique d'un lot a l'autre, ce qui supprime tout risque d'interblocage entre deux lots concurrents.
     */
    private JSONObject doBatch(TUser user, List<JSONObject> items, String typeMouvement, String label) {
        int total = (items == null) ? 0 : items.size();
        LOG.log(Level.INFO, "{0} {1} articles user={2}", new Object[] { label, total, user.getLgUSERID() });
        JSONArray details = new JSONArray();
        if (total == 0) {
            return new JSONObject().put("success", true).put("traites", 0).put("total", 0).put("echecs", 0)
                    .put("details", details);
        }

        List<JSONObject> ordonnes = new ArrayList<>(items);
        ordonnes.sort(Comparator.comparing((JSONObject i) -> i.optString("lg_FAMILLE_ID", "")));

        ReserveService self = sessionContext.getBusinessObject(ReserveService.class);
        int ok = 0;
        for (JSONObject item : ordonnes) {
            String familleId = item.optString("lg_FAMILLE_ID", null);
            int qte = item.optInt("int_QTE", 0);
            JSONObject r;
            try {
                r = TMouvementReserve.TYPE_ASSORT.equals(typeMouvement) ? self.assort(user, familleId, qte)
                        : self.reassort(user, familleId, qte);
            } catch (Exception e) {
                // Echec au commit de la transaction isolee : on confine l'erreur a cette ligne et on continue.
                LOG.log(Level.SEVERE, label + " echec commit famille=" + familleId, e);
                r = fail(CODE_ERREUR_TECHNIQUE, "Echec technique sur cet article.").put("lg_FAMILLE_ID", familleId);
            }
            if (r.optBoolean("success", false)) {
                ok++;
            } else {
                LOG.log(Level.WARNING, "{0} echec article famille={1}: {2}",
                        new Object[] { label, familleId, r.optString("message") });
            }
            details.put(r);
        }
        LOG.log(Level.INFO, "{0} termine: {1}/{2} ok", new Object[] { label, ok, total });
        return new JSONObject().put("success", ok == total).put("traites", ok).put("total", total)
                .put("echecs", total - ok).put("details", details);
    }

    /**
     * Coeur transactionnel, execute dans la transaction REQUIRES_NEW de {@link #assort} / {@link #reassort}.
     *
     * <p>
     * La ligne de stock reserve est lue SOUS VERROU EXCLUSIF (PESSIMISTIC_WRITE) : la lecture du disponible et
     * l'ecriture qui en decoule sont donc serialisees, ce qui interdit qu'un mouvement concurrent consomme deux fois le
     * meme stock ou rende la reserve negative. Le stock rayon reste protege par son @Version (verrou optimiste
     * existant), volontairement inchange pour ne pas serialiser le flux de vente.
     *
     * <p>
     * Une erreur metier retourne un echec sans avoir touche au stock. Une erreur technique marque la transaction en
     * rollback : aucune ecriture partielle ne peut etre validee.
     */
    private JSONObject doMove(TUser user, String familleId, int qte, String typeMouvement) {
        return doMove(user, familleId, qte, typeMouvement, true);
    }

    /**
     * @param remettreCompteur
     *            false pour une MAJ rapide (plan du 08/12, point 4) : le compteur de ventes n'est jamais touche
     */
    private JSONObject doMove(TUser user, String familleId, int qte, String typeMouvement, boolean remettreCompteur) {
        LOG.log(Level.INFO, "doMove type={0} famille={1} qte={2} user={3}",
                new Object[] { typeMouvement, familleId, qte, user.getLgUSERID() });
        if (familleId == null || familleId.trim().isEmpty()) {
            LOG.log(Level.WARNING, "doMove: familleId null ou vide");
            return fail(CODE_ARTICLE_INTROUVABLE, "Article introuvable.");
        }
        if (qte <= 0) {
            LOG.log(Level.WARNING, "doMove: qte invalide ({0})", qte);
            return fail(CODE_QUANTITE_INVALIDE, "La quantite doit etre superieure a zero.").put("lg_FAMILLE_ID",
                    familleId);
        }
        try {
            String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            TFamille famille = em.find(TFamille.class, familleId);
            if (famille == null) {
                LOG.log(Level.WARNING, "doMove: TFamille introuvable pour id={0}", familleId);
                return fail(CODE_ARTICLE_INTROUVABLE, "Article introuvable.").put("lg_FAMILLE_ID", familleId);
            }
            TFamilleStock stockRayon = findFamilleStock(familleId, empl);
            TTypeStockFamille typeRayon = findTypeStock(TYPE_STOCK_RAYON, familleId, empl);
            // Verrou exclusif sur la ligne reserve : tout autre mouvement sur ce produit attend ici.
            TTypeStockFamille typeReserve = findTypeStockForUpdate(TYPE_STOCK_RESERVE, familleId, empl);
            if (stockRayon == null || typeRayon == null || typeReserve == null) {
                LOG.log(Level.WARNING,
                        "doMove: config stock incomplete famille={0} empl={1} stockRayon={2} typeRayon={3} typeReserve={4}",
                        new Object[] { familleId, empl, stockRayon, typeRayon, typeReserve });
                return fail(CODE_CONFIG_INCOMPLETE, "Configuration de stock incomplete pour cet article.")
                        .put("lg_FAMILLE_ID", familleId);
            }

            int rayonAvant = nz(stockRayon.getIntNUMBERAVAILABLE());
            int reserveAvant = nz(typeReserve.getIntNUMBER());
            LOG.log(Level.INFO, "doMove avant: famille={0} rayonAvant={1} reserveAvant={2} qte={3}",
                    new Object[] { familleId, rayonAvant, reserveAvant, qte });

            if (TMouvementReserve.TYPE_ASSORT.equals(typeMouvement)) {
                // rayon -> reserve : on retire du rayon, on ajoute en reserve
                if (rayonAvant < qte) {
                    LOG.log(Level.WARNING, "doMove ASSORT: stock rayon insuffisant famille={0} rayon={1} qte={2}",
                            new Object[] { familleId, rayonAvant, qte });
                    return fail(CODE_STOCK_RAYON_INSUFFISANT,
                            "Stock rayon insuffisant (" + rayonAvant + " disponible).").put("lg_FAMILLE_ID", familleId)
                                    .put("int_DISPONIBLE", rayonAvant);
                }
                stockRayon.setIntNUMBERAVAILABLE(rayonAvant - qte);
                stockRayon.setIntNUMBER(nz(stockRayon.getIntNUMBER()) - qte);
                typeRayon.setIntNUMBER(stockRayon.getIntNUMBERAVAILABLE());
                typeReserve.setIntNUMBER(reserveAvant + qte);
            } else {
                // reserve -> rayon : on retire de la reserve, on ajoute au rayon
                if (reserveAvant < qte) {
                    LOG.log(Level.WARNING, "doMove REASSORT: stock reserve insuffisant famille={0} reserve={1} qte={2}",
                            new Object[] { familleId, reserveAvant, qte });
                    return fail(CODE_STOCK_RESERVE_INSUFFISANT,
                            "Stock reserve insuffisant (" + reserveAvant + " disponible).")
                                    .put("lg_FAMILLE_ID", familleId).put("int_DISPONIBLE", reserveAvant);
                }
                stockRayon.setIntNUMBERAVAILABLE(rayonAvant + qte);
                stockRayon.setIntNUMBER(nz(stockRayon.getIntNUMBER()) + qte);
                typeRayon.setIntNUMBER(stockRayon.getIntNUMBERAVAILABLE());
                typeReserve.setIntNUMBER(reserveAvant - qte);
                // un reassort remet le compteur de ventes a zero (comportement existant), sauf la MAJ rapide
                if (remettreCompteur) {
                    famille.setIntNOMBREVENTES(0);
                    em.merge(famille);
                }
            }

            Date now = new Date();
            stockRayon.setDtUPDATED(now);
            typeRayon.setDtUPDATED(now);
            typeReserve.setDtUPDATED(now);
            em.merge(stockRayon);
            em.merge(typeRayon);
            em.merge(typeReserve);

            String mouvementId = recordMouvement(famille, user, stockRayon.getLgEMPLACEMENTID(), typeMouvement, qte,
                    rayonAvant, reserveAvant, stockRayon.getIntNUMBERAVAILABLE(), typeReserve.getIntNUMBER());

            LOG.log(Level.INFO, "doMove apres: famille={0} rayonApres={1} reserveApres={2}",
                    new Object[] { familleId, stockRayon.getIntNUMBERAVAILABLE(), typeReserve.getIntNUMBER() });
            return new JSONObject().put("success", true).put("message", "Operation effectuee avec succes.")
                    .put("lg_FAMILLE_ID", familleId).put("int_NUMBER", stockRayon.getIntNUMBERAVAILABLE())
                    .put("int_STOCK_RESERVE", typeReserve.getIntNUMBER())
                    // Permet a une suggestion de rattacher sa ligne au mouvement genere (tracabilite, annulation).
                    .put("lg_MOUVEMENT_ID", mouvementId).put("int_QTE", qte);
        } catch (PessimisticLockException | LockTimeoutException | OptimisticLockException e) {
            // Un autre traitement (vente, cloture d'inventaire, autre mouvement) detient la ligne ou l'a modifiee
            // entre-temps : rien n'est ecrit, l'utilisateur peut simplement reessayer.
            LOG.log(Level.WARNING, "doMove CONFLIT type=" + typeMouvement + " famille=" + familleId + " qte=" + qte, e);
            markRollback();
            return fail(CODE_CONFLIT_CONCURRENCE,
                    "Cet article est en cours de modification par un autre traitement. Veuillez reessayer.")
                            .put("lg_FAMILLE_ID", familleId);
        } catch (Exception e) {
            // Erreur technique : on annule explicitement la transaction pour interdire toute ecriture partielle.
            LOG.log(Level.SEVERE, "doMove ECHEC type=" + typeMouvement + " famille=" + familleId + " qte=" + qte, e);
            markRollback();
            return fail(CODE_ERREUR_TECHNIQUE, "Echec de l'operation: " + e.getMessage()).put("lg_FAMILLE_ID",
                    familleId);
        }
    }

    /** Marque la transaction courante en rollback (aucune ecriture partielle ne sera validee). */
    private void markRollback() {
        try {
            sessionContext.setRollbackOnly();
        } catch (Exception ignore) {
            LOG.log(Level.FINE, "markRollback: pas de transaction active");
        }
    }

    /**
     * Volontairement SANS REQUIRES_NEW : ce deplacement rejoint la transaction de l'appelant pour que le mouvement de
     * stock et ce que l'appelant en fait (mise a jour d'une ligne de suggestion) soient valides ou annules ensemble.
     */
    @Override
    public JSONObject deplacer(TUser user, String familleId, int qte, String categorie) {
        String type = TSuggestionReserve.CATEGORIE_RESERVE.equalsIgnoreCase(categorie) ? TMouvementReserve.TYPE_ASSORT
                : TMouvementReserve.TYPE_REASSORT;
        return doMove(user, familleId, qte, type);
    }

    @Override
    public JSONObject deplacerPourRetour(TUser user, String familleId, int qte, boolean versRayon, String commentaire) {
        JSONObject r = doMove(user, familleId, qte,
                versRayon ? TMouvementReserve.TYPE_REASSORT : TMouvementReserve.TYPE_ASSORT, false);
        if (r.optBoolean("success", false)) {
            em.flush();
            em.createNativeQuery("UPDATE t_mouvement_reserve SET str_ORIGINE = 'RETOUR_FRS', str_COMMENTAIRE = ?1"
                    + " WHERE lg_MOUVEMENT_ID = ?2")
                    .setParameter(1, org.apache.commons.lang3.StringUtils.left(commentaire, 255))
                    .setParameter(2, r.getString("lg_MOUVEMENT_ID")).executeUpdate();
        }
        return r;
    }

    // ------------------------------------------------------------ PROPOSITION

    @Override
    public int stockReserve(TUser user, String familleId) {
        if (user == null || familleId == null || familleId.trim().isEmpty()) {
            return 0;
        }
        try {
            String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            TTypeStockFamille t = findTypeStock(TYPE_STOCK_RESERVE, familleId.trim(), empl);
            return t == null ? 0 : nz(t.getIntNUMBER());
        } catch (Exception e) {
            LOG.log(Level.WARNING, "stockReserve famille=" + familleId, e);
            return 0;
        }
    }

    @Override
    public JSONObject proposition(TUser user, String familleId, String categorie) {
        TFamille f = em.find(TFamille.class, familleId);
        if (f == null) {
            return null;
        }
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        int stockRayon = nz(getNumberAvailable(familleId, empl));
        int stockReserve = nz(getTypeStockNumber(TYPE_STOCK_RESERVE, familleId, empl));
        return calculProposition(familleId, stockRayon, stockReserve, nz(f.getIntSEUILRESERVE()),
                f.getIntSEUILMINIRAYON(), categorie);
    }

    /**
     * Retour du 03/11 : meme calcul que {@link #proposition}, pour tous les produits d'une suggestion en deux requetes
     * (stock rayon, stock reserve) au lieu de trois par ligne : une grosse suggestion automatique s'ouvre en une
     * seconde au lieu de depasser le delai du navigateur (« Chargement impossible »).
     */
    @Override
    public java.util.Map<String, JSONObject> propositions(TUser user, java.util.Collection<TFamille> familles,
            String categorie) {
        java.util.Map<String, JSONObject> res = new java.util.HashMap<>();
        if (familles == null || familles.isEmpty()) {
            return res;
        }
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        java.util.Map<String, TFamille> parId = new java.util.LinkedHashMap<>();
        for (TFamille f : familles) {
            if (f != null) {
                parId.put(f.getLgFAMILLEID(), f);
            }
        }
        java.util.Map<String, Integer> rayon = new java.util.HashMap<>();
        java.util.Map<String, Integer> reserve = new java.util.HashMap<>();
        List<String> ids = new ArrayList<>(parId.keySet());
        for (int i = 0; i < ids.size(); i += 500) {
            List<String> lot = ids.subList(i, Math.min(ids.size(), i + 500));
            lireStocks(em.createNativeQuery("SELECT t.lg_FAMILLE_ID, t.int_NUMBER_AVAILABLE FROM t_famille_stock t "
                    + "WHERE t.lg_EMPLACEMENT_ID = ?1 AND t.str_STATUT = 'enable' AND t.lg_FAMILLE_ID IN ("
                    + marques(lot.size(), 2) + ")"), empl, lot, rayon);
            Query q = em.createNativeQuery("SELECT t.lg_FAMILLE_ID, t.int_NUMBER FROM t_type_stock_famille t "
                    + "WHERE t.lg_EMPLACEMENT_ID = ?1 AND t.lg_TYPE_STOCK_ID = '" + TYPE_STOCK_RESERVE
                    + "' AND t.lg_FAMILLE_ID IN (" + marques(lot.size(), 2) + ")");
            lireStocks(q, empl, lot, reserve);
        }
        for (TFamille f : parId.values()) {
            String id = f.getLgFAMILLEID();
            res.put(id, calculProposition(id, nz(rayon.get(id)), nz(reserve.get(id)), nz(f.getIntSEUILRESERVE()),
                    f.getIntSEUILMINIRAYON(), categorie));
        }
        return res;
    }

    private static String marques(int n, int premier) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < n; i++) {
            b.append(i == 0 ? "" : ",").append('?').append(premier + i);
        }
        return b.toString();
    }

    /** Premiere valeur trouvee par produit, comme getSingleResult avec setMaxResults(1). */
    private static void lireStocks(Query q, String empl, List<String> ids, java.util.Map<String, Integer> sortie) {
        q.setParameter(1, empl);
        for (int i = 0; i < ids.size(); i++) {
            q.setParameter(i + 2, ids.get(i));
        }
        for (Object o : q.getResultList()) {
            Object[] r = (Object[]) o;
            if (r[0] != null && r[1] != null && !sortie.containsKey(String.valueOf(r[0]))) {
                sortie.put(String.valueOf(r[0]), ((Number) r[1]).intValue());
            }
        }
    }

    /** Le calcul de la proposition, sans acces a la base (une seule formule pour les deux chemins). */
    static JSONObject calculProposition(String familleId, int stockRayon, int stockReserve, int seuilReserve,
            Integer seuilMini, String categorie) {
        JSONObject json = new JSONObject();
        json.put("lg_FAMILLE_ID", familleId);
        json.put("int_STOCK_RAYON", stockRayon);
        json.put("int_STOCK_RESERVE", stockReserve);

        if (TSuggestionReserve.CATEGORIE_RESERVE.equalsIgnoreCase(categorie)) {
            // Excedent en rayon : on range le trop-plein en reserve. Meme formule que l'onglet REAPPRO.
            int proposition = Math.max(0, stockRayon - seuilReserve);
            json.put("declencheur", "Excedent en rayon");
            json.put("int_SEUIL_DECLENCHEUR", seuilReserve);
            json.put("int_CIBLE", seuilReserve);
            json.put("int_DISPONIBLE", stockRayon);
            json.put("int_PROPOSITION", proposition);
            // Phrase lisible plutot qu'une formule : l'utilisateur doit comprendre le calcul sans
            // avoir a le dechiffrer. Les valeurs sont celles CONSTATEES A LA CREATION.
            json.put("str_FORMULE", "A la creation : rayon " + stockRayon + ", seuil reserve " + seuilReserve
                    + ". Le rayon depasse le seuil de " + proposition + " : on range " + proposition + " en reserve.");
        } else {
            // Rayon sous le seuil mini : on regarnit depuis la reserve, sans jamais depasser le disponible.
            // Meme formule que lignesSuggestions() et que l'onglet REASSORT.
            int manque = Math.max(0, seuilReserve - stockRayon);
            int proposition = Math.min(stockReserve, manque);
            json.put("declencheur", "Rayon sous le seuil mini");
            json.put("int_SEUIL_DECLENCHEUR", seuilMini != null ? seuilMini : JSONObject.NULL);
            json.put("int_CIBLE", seuilReserve);
            json.put("int_DISPONIBLE", stockReserve);
            json.put("int_PROPOSITION", proposition);
            json.put("str_FORMULE",
                    "A la creation : rayon " + stockRayon + ", seuil reserve " + seuilReserve + ", reserve "
                            + stockReserve + ". Il manque " + manque + " en rayon et la reserve en contient "
                            + stockReserve + " : on envoie le plus petit des deux, " + proposition + ".");
        }
        return json;
    }

    // ----------------------------------------------------------------- EXPORT

    @Override
    public byte[] exportExcel(TUser user, String search, String type) throws java.io.IOException {
        // On repasse par listArticles : l'export contient exactement les memes lignes et les memes quantites
        // suggerees que la grille, avec le meme filtre de recherche. Aucune regle n'est dupliquee ici.
        JSONObject data = listArticles(user, search, type, 0, 0);
        JSONArray results = data.optJSONArray("results");
        List<JSONObject> lignes = new ArrayList<>();
        if (results != null) {
            for (int i = 0; i < results.length(); i++) {
                lignes.add(results.getJSONObject(i));
            }
        }
        LOG.log(Level.INFO, "exportExcel type={0} lignes={1} user={2}",
                new Object[] { type, lignes.size(), user.getLgUSERID() });
        if (lignes.isEmpty()) {
            return new byte[0];
        }
        String[] entetes = { "CIP", "Designation", "Emplacement", "Stock rayon", "Stock reserve", "Seuil reserve",
                "Seuil mini rayon", "Suggere", "Prix achat", "Prix vente" };
        return reportExcelExportService.createExcelReport(titreExport(type), entetes, lignes, (row, o) -> {
            int col = 0;
            row.createCell(col++).setCellValue(o.optString("int_CIP", ""));
            row.createCell(col++).setCellValue(o.optString("str_NAME", ""));
            row.createCell(col++).setCellValue(o.optString("lg_ZONE_GEO_ID", ""));
            row.createCell(col++).setCellValue(o.optInt("int_STOCK_RAYON", 0));
            row.createCell(col++).setCellValue(o.optInt("int_STOCK_RESERVE", 0));
            row.createCell(col++).setCellValue(o.optInt("int_SEUIL_RESERVE", 0));
            row.createCell(col++).setCellValue(o.optInt("int_SEUIL_MINI_RAYON", 0));
            row.createCell(col++).setCellValue(o.optInt("int_QTE_SUGGEREE", 0));
            row.createCell(col++).setCellValue(o.optInt("int_PAF", 0));
            row.createCell(col).setCellValue(o.optInt("int_PRICE", 0));
        });
    }

    /** Titre du classeur, aligne sur le libelle de l'onglet d'ou part l'export. */
    private static String titreExport(String type) {
        if ("REAPPRO".equalsIgnoreCase(type)) {
            return "Reappro reserve (envoi en reserve)";
        }
        if ("REASSORT_RAYON".equalsIgnoreCase(type) || "REASSORT".equalsIgnoreCase(type)) {
            return "Reappro rayon (envoi en rayon)";
        }
        return "Articles en reserve";
    }

    // ------------------------------------------------------ AJUSTEMENT RESERVE

    @Override
    public JSONObject ajusterReserve(TUser user, String familleId, int delta, String motif) {
        if (familleId == null || familleId.trim().isEmpty()) {
            return fail(CODE_ARTICLE_INTROUVABLE, "Article introuvable.");
        }
        if (delta == 0) {
            return fail(CODE_QUANTITE_INVALIDE, "La quantite d'ajustement ne peut pas etre nulle.").put("lg_FAMILLE_ID",
                    familleId);
        }
        try {
            String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            TFamille famille = em.find(TFamille.class, familleId);
            if (famille == null) {
                return fail(CODE_ARTICLE_INTROUVABLE, "Article introuvable.").put("lg_FAMILLE_ID", familleId);
            }
            // Meme verrou que pour un mouvement ordinaire : lecture et ecriture du disponible sont serialisees.
            TTypeStockFamille typeReserve = findTypeStockForUpdate(TYPE_STOCK_RESERVE, familleId, empl);
            if (typeReserve == null) {
                return fail(CODE_CONFIG_INCOMPLETE, "Cet article n'a pas de stock reserve configure.")
                        .put("lg_FAMILLE_ID", familleId);
            }

            int avant = nz(typeReserve.getIntNUMBER());
            int apres = avant + delta;
            if (apres < 0) {
                return fail(CODE_STOCK_RESERVE_INSUFFISANT, "Stock reserve insuffisant (" + avant
                        + " disponible, retrait de " + Math.abs(delta) + " demande).").put("lg_FAMILLE_ID", familleId)
                                .put("int_DISPONIBLE", avant);
            }

            typeReserve.setIntNUMBER(apres);
            typeReserve.setDtUPDATED(new Date());
            em.merge(typeReserve);

            // Le rayon n'est pas touche : ses valeurs avant et apres sont identiques dans la trace.
            int rayon = nz(getNumberAvailable(familleId, empl));
            String mouvementId = recordMouvement(famille, user, user.getLgEMPLACEMENTID(),
                    TMouvementReserve.TYPE_AJUSTEMENT, Math.abs(delta), rayon, avant, rayon, apres);
            if (mouvementId != null && motif != null && !motif.trim().isEmpty()) {
                TMouvementReserve m = em.find(TMouvementReserve.class, mouvementId);
                if (m != null) {
                    m.setStrMOTIFANNULATION(motif.trim());
                    em.merge(m);
                }
            }

            LOG.log(Level.INFO, "ajusterReserve famille={0} avant={1} apres={2} user={3}",
                    new Object[] { familleId, avant, apres, user.getLgUSERID() });
            return new JSONObject().put("success", true).put("message", "Stock reserve ajuste.")
                    .put("lg_FAMILLE_ID", familleId).put("int_AVANT", avant).put("int_APRES", apres)
                    .put("lg_MOUVEMENT_ID", mouvementId);
        } catch (PessimisticLockException | LockTimeoutException | OptimisticLockException e) {
            LOG.log(Level.WARNING, "ajusterReserve CONFLIT famille=" + familleId, e);
            markRollback();
            return fail(CODE_CONFLIT_CONCURRENCE,
                    "Cet article est en cours de modification par un autre traitement. Veuillez reessayer.")
                            .put("lg_FAMILLE_ID", familleId);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "ajusterReserve ECHEC famille=" + familleId, e);
            markRollback();
            return fail(CODE_ERREUR_TECHNIQUE, "Echec de l'ajustement: " + e.getMessage()).put("lg_FAMILLE_ID",
                    familleId);
        }
    }

    // ------------------------------------------------- MAJ RAPIDES (plan du 08/12, point 4)

    static final String ORIGINE_MAJ_RAPIDE = "MAJ_RAPIDE";
    /** Valeur du filtre « type » de l'historique qui ne garde que les MAJ rapides (retours du 11/12, point B). */
    static final String TYPE_FILTRE_MAJ_RAPIDE = "MAJ_RAPIDE";
    static final String CODE_MAJ_RAPIDE_NON_ANNULABLE = "MAJ_RAPIDE_NON_ANNULABLE";
    static final String CODE_MAJ_RAPIDE_REFUS = "MAJ_RAPIDE_REFUS";
    static final int COMMENTAIRE_MAX = 255;

    private String origineMouvement(String mouvementId) {
        try {
            List<?> r = em.createNativeQuery("SELECT str_ORIGINE FROM t_mouvement_reserve WHERE lg_MOUVEMENT_ID = ?1")
                    .setParameter(1, mouvementId).getResultList();
            return r.isEmpty() || r.get(0) == null ? null : String.valueOf(r.get(0));
        } catch (Exception e) {
            // Colonne absente (base sans V8.3.6) : aucun mouvement ne vient d'une MAJ rapide.
            LOG.log(Level.FINE, "origineMouvement " + mouvementId, e);
            return null;
        }
    }

    @Override
    public JSONArray motifsMajRapide() {
        JSONArray out = new JSONArray();
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em
                .createNativeQuery(
                        "SELECT id, libelle FROM motif_maj_rapide_reserve WHERE actif = 1 ORDER BY ordre, libelle")
                .getResultList();
        for (Object[] r : rows) {
            out.put(new JSONObject().put("id", nombre(r[0])).put("libelle", String.valueOf(r[1])));
        }
        return out;
    }

    @Override
    public JSONObject produitsMajRapide(TUser user, String query, int limit) {
        JSONObject data = listArticles(user, query, "ALL", 0, Math.max(1, Math.min(limit, 50)));
        JSONArray source = data.optJSONArray("results");
        JSONArray out = new JSONArray();
        /*
         * Retours du 11/12, point A7 : un code scanne (CIP ou EAN13, zeros de tete et espaces ignores) designe un
         * produit exactement ; il passe en tete, marque « exact », meme si la recherche par nom ou CIP ne le trouvait
         * pas (EAN13).
         */
        List<String> exacts = codesExactsMajRapide(user, query);
        java.util.Set<String> vus = new java.util.HashSet<>();
        if (!exacts.isEmpty()) {
            java.util.Map<String, TFamille> familles = chargerFamilles(exacts);
            java.util.Map<String, int[]> stocks = chargerStocks(exacts, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            for (String id : exacts) {
                TFamille f = familles.get(id);
                if (f == null) {
                    continue;
                }
                int[] st = stocks.get(id);
                vus.add(id);
                out.put(new JSONObject().put("id", id).put("cip", f.getIntCIP() == null ? "" : f.getIntCIP())
                        .put("designation", f.getStrNAME() == null ? "" : f.getStrNAME())
                        .put("rayon", st == null ? 0 : st[0]).put("reserve", st == null ? 0 : st[1])
                        .put("exact", true));
            }
        }
        if (source != null) {
            for (int i = 0; i < source.length(); i++) {
                JSONObject a = source.getJSONObject(i);
                if (vus.contains(a.optString("lg_FAMILLE_ID", ""))) {
                    continue;
                }
                out.put(new JSONObject().put("id", a.optString("lg_FAMILLE_ID", ""))
                        .put("cip", a.optString("int_CIP", "")).put("designation", a.optString("str_NAME", ""))
                        .put("rayon", a.optInt("int_STOCK_RAYON", 0)).put("reserve", a.optInt("int_STOCK_RESERVE", 0))
                        .put("exact", false));
            }
        }
        return new JSONObject().put("total", Math.max(data.optLong("total", 0), out.length())).put("data", out);
    }

    /**
     * Nettoie un code saisi ou scanne : espaces retires, zeros de tete ignores ; null s'il ne ressemble pas a un code.
     */
    static String codeNormalise(String query) {
        if (query == null) {
            return null;
        }
        String c = query.replace(" ", "").trim();
        if (!c.matches("[0-9A-Za-z]{4,20}")) {
            return null;
        }
        String sansZeros = c.replaceFirst("^0+", "");
        return sansZeros.isEmpty() ? null : sansZeros;
    }

    /** Produits suivis en reserve dont le CIP ou l'EAN13 vaut exactement le code (zeros de tete ignores). */
    @SuppressWarnings("unchecked")
    private List<String> codesExactsMajRapide(TUser user, String query) {
        String code = codeNormalise(query);
        if (code == null) {
            return new ArrayList<>();
        }
        try {
            return em.createNativeQuery("SELECT DISTINCT tsf.lg_FAMILLE_ID FROM t_type_stock_famille tsf "
                    + "JOIN t_famille f ON f.lg_FAMILLE_ID = tsf.lg_FAMILLE_ID "
                    + "JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = tsf.lg_FAMILLE_ID "
                    + "  AND fs.lg_EMPLACEMENT_ID = tsf.lg_EMPLACEMENT_ID AND fs.str_STATUT = 'enable' "
                    + "WHERE tsf.lg_TYPE_STOCK_ID = '" + TYPE_STOCK_RESERVE + "' AND tsf.lg_EMPLACEMENT_ID = ?1 "
                    + "AND tsf.str_STATUT = 'enable' AND f.bool_RESERVE = 1 "
                    + "AND (TRIM(LEADING '0' FROM REPLACE(CAST(f.int_CIP AS CHAR), ' ', '')) = ?2 "
                    + "  OR TRIM(LEADING '0' FROM REPLACE(CAST(f.int_EAN13 AS CHAR), ' ', '')) = ?2) "
                    + "ORDER BY tsf.lg_FAMILLE_ID LIMIT 5")
                    .setParameter(1, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).setParameter(2, code)
                    .getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "codesExactsMajRapide", e);
            return new ArrayList<>();
        }
    }

    private static Integer entierOuNull(JSONObject o, String cle) {
        if (o == null || !o.has(cle) || o.isNull(cle)) {
            return null;
        }
        Object v = o.get(cle);
        if (v instanceof Number) {
            return ((Number) v).intValue();
        }
        String t = String.valueOf(v).trim();
        if (t.isEmpty()) {
            return null;
        }
        try {
            return Integer.valueOf(t);
        } catch (NumberFormatException e) {
            return Integer.MIN_VALUE;
        }
    }

    private JSONObject refusMaj(String familleId, String message, Integer rayon, Integer reserve) {
        JSONObject r = fail(CODE_MAJ_RAPIDE_REFUS, message).put("lg_FAMILLE_ID", familleId);
        if (rayon != null) {
            r.put("int_RAYON", rayon);
        }
        if (reserve != null) {
            r.put("int_RESERVE", reserve);
        }
        return r;
    }

    /**
     * Une ligne du panier, dans sa propre transaction : verrou sur la reserve, controle des valeurs vues, calcul
     * (MajRapideReserve), mouvement ASSORT ou REASSORT sans toucher au compteur de ventes, puis trace de l'origine, du
     * motif (libelle fige) et du commentaire.
     */
    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject majRapide(TUser user, JSONObject ligne) {
        String familleId = ligne == null ? null : ligne.optString("lg_FAMILLE_ID", null);
        if (familleId == null || familleId.trim().isEmpty()) {
            return fail(CODE_ARTICLE_INTROUVABLE, "Article introuvable.");
        }
        int motifId = ligne.optInt("motifId", 0);
        String commentaire = ligne.optString("commentaire", "").trim();
        if (commentaire.length() > COMMENTAIRE_MAX) {
            return refusMaj(familleId, "Commentaire trop long (" + COMMENTAIRE_MAX + " caractères au plus).", null,
                    null);
        }
        Integer rayonCible = entierOuNull(ligne, "rayon");
        Integer reserveCible = entierOuNull(ligne, "reserve");
        Integer rayonVu = entierOuNull(ligne, "rayonVu");
        Integer reserveVu = entierOuNull(ligne, "reserveVu");
        if (Integer.valueOf(Integer.MIN_VALUE).equals(rayonCible)
                || Integer.valueOf(Integer.MIN_VALUE).equals(reserveCible)
                || Integer.valueOf(Integer.MIN_VALUE).equals(rayonVu)
                || Integer.valueOf(Integer.MIN_VALUE).equals(reserveVu)) {
            return refusMaj(familleId, "Quantité invalide : nombre entier attendu.", null, null);
        }
        try {
            String motif = null;
            if (motifId > 0) {
                List<?> m = em
                        .createNativeQuery("SELECT libelle FROM motif_maj_rapide_reserve WHERE id = ?1 AND actif = 1")
                        .setParameter(1, motifId).getResultList();
                motif = m.isEmpty() ? null : String.valueOf(m.get(0));
            }
            if (motif == null) {
                return refusMaj(familleId, "Choisissez un motif.", null, null);
            }
            String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            /*
             * Contre-verification Codex : ligne d'une MAJ enregistree. Son en-tete est lu sous verrou partage AVANT le
             * stock (meme ordre que l'annulation, qui le prend en exclusif) : une annulation en cours attend la fin de
             * cette validation, et une validation commencee apres une annulation voit la MAJ annulee. La MAJ doit etre
             * en cours, de cet operateur et de cet emplacement.
             */
            long majLigneId = ligne.optLong("majLigneId", 0L);
            if (majLigneId > 0) {
                @SuppressWarnings("unchecked")
                List<Object[]> en = em
                        .createNativeQuery("SELECT m.statut, m.lg_USER_ID, m.lg_EMPLACEMENT_ID"
                                + " FROM maj_rapide_reserve m JOIN maj_rapide_reserve_ligne l ON l.maj_id = m.id"
                                + " WHERE l.id = ?1 AND l.lg_FAMILLE_ID = ?2 LOCK IN SHARE MODE")
                        .setParameter(1, majLigneId).setParameter(2, familleId).getResultList();
                if (en.isEmpty() || !"EN_COURS".equals(String.valueOf(en.get(0)[0]))
                        || !user.getLgUSERID().equals(String.valueOf(en.get(0)[1]))
                        || !empl.equals(String.valueOf(en.get(0)[2]))) {
                    return refusMaj(familleId, "Cette ligne n'appartient pas à une de vos MAJ en cours.", null, null);
                }
            }
            TTypeStockFamille typeReserve = findTypeStockForUpdate(TYPE_STOCK_RESERVE, familleId, empl);
            TFamilleStock stockRayon = findFamilleStock(familleId, empl);
            if (typeReserve == null || stockRayon == null) {
                return fail(CODE_CONFIG_INCOMPLETE, "Ce produit n'a pas de stock réserve configuré.")
                        .put("lg_FAMILLE_ID", familleId);
            }
            int rayonActuel = nz(stockRayon.getIntNUMBERAVAILABLE());
            int reserveActuel = nz(typeReserve.getIntNUMBER());
            MajRapideReserve.Resultat calc = MajRapideReserve.calculer(rayonVu, reserveVu, rayonActuel, reserveActuel,
                    rayonCible, reserveCible);
            if (!calc.accepte()) {
                return refusMaj(familleId, calc.refus, rayonActuel, reserveActuel);
            }
            JSONObject r = doMove(user, familleId, calc.quantite,
                    calc.versRayon ? TMouvementReserve.TYPE_REASSORT : TMouvementReserve.TYPE_ASSORT, false);
            if (!r.optBoolean("success", false)) {
                return r.put("int_RAYON", rayonActuel).put("int_RESERVE", reserveActuel);
            }
            String mouvementId = r.optString("lg_MOUVEMENT_ID", null);
            em.flush();
            em.createNativeQuery("UPDATE t_mouvement_reserve SET str_ORIGINE = ?1, int_MOTIF_MAJ_ID = ?2, "
                    + "str_MOTIF_MAJ = ?3, str_COMMENTAIRE = ?4 WHERE lg_MOUVEMENT_ID = ?5")
                    .setParameter(1, ORIGINE_MAJ_RAPIDE).setParameter(2, motifId).setParameter(3, motif)
                    .setParameter(4, commentaire.isEmpty() ? null : commentaire).setParameter(5, mouvementId)
                    .executeUpdate();
            /*
             * Demande du 11/12 : ligne d'une MAJ rapide enregistree. Elle passe a VALIDEE dans la meme transaction que
             * son mouvement (avant / apres, mouvement, operateur, date et heure) : jamais l'un sans l'autre. Deja
             * validee par ailleurs (deux postes, double clic) : tout est defait.
             */
            if (majLigneId > 0) {
                int maj = em
                        .createNativeQuery("UPDATE maj_rapide_reserve_ligne SET statut = 'VALIDEE', str_ETAT = NULL,"
                                + " int_RAYON_VU = ?1, int_RESERVE_VU = ?2, int_RAYON = ?3, int_RESERVE = ?4, int_MOTIF_ID = ?5,"
                                + " str_COMMENTAIRE = ?6, lg_MOUVEMENT_ID = ?7, lg_USER_VALIDATION = ?8, dt_VALIDATION = NOW(),"
                                + " dt_UPDATED = NOW() WHERE id = ?9 AND lg_FAMILLE_ID = ?10 AND statut = 'A_VALIDER'")
                        .setParameter(1, rayonActuel).setParameter(2, reserveActuel).setParameter(3, calc.rayonApres)
                        .setParameter(4, calc.reserveApres).setParameter(5, motifId)
                        .setParameter(6, commentaire.isEmpty() ? null : commentaire).setParameter(7, mouvementId)
                        .setParameter(8, user.getLgUSERID()).setParameter(9, majLigneId).setParameter(10, familleId)
                        .executeUpdate();
                if (maj != 1) {
                    markRollback();
                    return refusMaj(familleId, "Cette ligne a déjà été validée ou retirée de la MAJ.", null, null);
                }
            }
            LOG.log(Level.INFO, "majRapide famille={0} rayon {1}->{2} reserve {3}->{4} motif={5} user={6}",
                    new Object[] { familleId, rayonActuel, calc.rayonApres, reserveActuel, calc.reserveApres, motifId,
                            user.getLgUSERID() });
            return new JSONObject().put("success", true).put("lg_FAMILLE_ID", familleId)
                    .put("int_RAYON", r.optInt("int_NUMBER")).put("int_RESERVE", r.optInt("int_STOCK_RESERVE"))
                    .put("lg_MOUVEMENT_ID", mouvementId).put("int_QTE", calc.quantite)
                    .put("str_SENS", calc.versRayon ? "RAYON" : "RESERVE");
        } catch (PessimisticLockException | LockTimeoutException | OptimisticLockException e) {
            LOG.log(Level.WARNING, "majRapide CONFLIT famille=" + familleId, e);
            markRollback();
            return fail(CODE_CONFLIT_CONCURRENCE,
                    "Ce produit est en cours de modification par un autre traitement. Validez de nouveau.")
                            .put("lg_FAMILLE_ID", familleId);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "majRapide ECHEC famille=" + familleId, e);
            markRollback();
            return fail(CODE_ERREUR_TECHNIQUE, "Échec de la mise à jour.").put("lg_FAMILLE_ID", familleId);
        }
    }

    /** Le panier : chaque produit dans sa propre transaction, refus ligne par ligne, ordre deterministe des verrous. */
    @Override
    public JSONObject majRapideLot(TUser user, List<JSONObject> lignes) {
        JSONArray details = new JSONArray();
        int total = lignes == null ? 0 : lignes.size();
        int ok = 0;
        if (total > 0) {
            List<JSONObject> ordonnes = new ArrayList<>(lignes);
            ordonnes.sort(Comparator.comparing((JSONObject i) -> i.optString("lg_FAMILLE_ID", "")));
            ReserveService self = sessionContext.getBusinessObject(ReserveService.class);
            for (JSONObject l : ordonnes) {
                JSONObject r;
                try {
                    r = self.majRapide(user, l);
                } catch (Exception e) {
                    LOG.log(Level.SEVERE, "majRapideLot echec commit famille=" + l.optString("lg_FAMILLE_ID"), e);
                    r = fail(CODE_ERREUR_TECHNIQUE, "Échec technique sur ce produit.").put("lg_FAMILLE_ID",
                            l.optString("lg_FAMILLE_ID", ""));
                }
                if (r.optBoolean("success", false)) {
                    ok++;
                }
                details.put(r);
            }
        }
        return new JSONObject().put("success", ok == total).put("traites", ok).put("total", total)
                .put("refus", total - ok).put("details", details);
    }

    /**
     * Demande du 11/12 : annulation d'une MAJ rapide enregistree (droit P_RESERVE_MAJ_RAPIDE_ANNULER verifie par la
     * ressource). Chaque ligne validee est defaite par le mouvement inverse (meme quantite, sens contraire, rattache a
     * son mouvement d'origine). Tout ou rien : si une ligne ne peut plus etre defaite (stock insuffisant, mouvement
     * deja annule), rien n'est fait et ces lignes sont rendues. La MAJ est verrouillee : deux annulations simultanees
     * ne passent pas deux fois.
     */
    @Override
    public JSONObject annulerMajRapide(TUser user, int majId, String motif) {
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String motifAnnulation = motif == null || motif.trim().isEmpty() ? "Annulation de la MAJ rapide n° " + majId
                : motif.trim();
        if (motifAnnulation.length() > 255) {
            motifAnnulation = motifAnnulation.substring(0, 255);
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> etat = em
                    .createNativeQuery("SELECT m.statut, m.lg_INVENTAIRE_ID, (SELECT v.str_NAME FROM t_inventaire v"
                            + " WHERE v.lg_INVENTAIRE_ID = m.lg_INVENTAIRE_ID) FROM maj_rapide_reserve m"
                            + " WHERE m.id = ?1 AND m.lg_EMPLACEMENT_ID = ?2 FOR UPDATE")
                    .setParameter(1, majId).setParameter(2, empl).getResultList();
            if (etat.isEmpty()) {
                return fail(CODE_MOUVEMENT_INTROUVABLE, "MAJ rapide introuvable.");
            }
            /* cahier des charges du 13/12 : la MAJ ecrite par la cloture d'un inventaire ne s'annule pas */
            if (etat.get(0)[1] != null) {
                return fail(CODE_MAJ_RAPIDE_REFUS, "Cette MAJ rapide vient de la clôture de l'inventaire « "
                        + etat.get(0)[2] + " » : elle ne peut pas être annulée.");
            }
            if ("ANNULEE".equals(String.valueOf(etat.get(0)[0]))) {
                return fail(CODE_DEJA_ANNULE, "Cette MAJ rapide est déjà annulée.");
            }
            @SuppressWarnings("unchecked")
            List<Object[]> lignes = em
                    .createNativeQuery("SELECT l.id, l.lg_MOUVEMENT_ID, f.int_CIP, f.str_NAME, l.lg_FAMILLE_SOURCE_ID"
                            + " FROM maj_rapide_reserve_ligne l JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID"
                            + " WHERE l.maj_id = ?1 AND l.statut = 'VALIDEE' ORDER BY l.lg_FAMILLE_ID")
                    .setParameter(1, majId).getResultList();
            if (lignes.isEmpty()) {
                return fail(CODE_MOUVEMENT_INTROUVABLE,
                        "Aucune ligne validée : rien à annuler (une MAJ en cours s'abandonne depuis sa saisie).");
            }
            JSONArray refus = new JSONArray();
            int defaits = 0;
            for (Object[] l : lignes) {
                String mouvementId = l[1] == null ? null : String.valueOf(l[1]);
                TMouvementReserve source = mouvementId == null ? null : em.find(TMouvementReserve.class, mouvementId);
                String produit = (l[2] == null ? "" : l[2]) + " " + (l[3] == null ? "" : l[3]);
                /* demande du 12/12 : ligne de mise en place (fiche R -> reserve du principal), defaite a l'identique */
                if (l[4] != null) {
                    String raison = annulerLigneMiseEnPlace(user, majId, ((Number) l[0]).longValue(), mouvementId,
                            String.valueOf(l[4]), motifAnnulation);
                    if (raison != null) {
                        refus.put(new JSONObject().put("produit", produit).put("raison", raison));
                    } else {
                        defaits++;
                    }
                    continue;
                }
                if (source == null || source.getLgFAMILLEID() == null || nz(source.getIntQTE()) <= 0) {
                    refus.put(new JSONObject().put("produit", produit).put("raison", "mouvement introuvable"));
                    continue;
                }
                if (dejaAnnule(mouvementId)) {
                    refus.put(new JSONObject().put("produit", produit).put("raison", "mouvement déjà annulé"));
                    continue;
                }
                String typeInverse = TMouvementReserve.TYPE_ASSORT.equals(source.getStrTYPE())
                        ? TMouvementReserve.TYPE_REASSORT : TMouvementReserve.TYPE_ASSORT;
                /* contre-verification Codex : comme la validation, l'inverse ne touche jamais le compteur de ventes */
                JSONObject r = doMove(user, source.getLgFAMILLEID().getLgFAMILLEID(), nz(source.getIntQTE()),
                        typeInverse, false);
                if (!r.optBoolean("success", false)) {
                    refus.put(new JSONObject().put("produit", produit).put("raison",
                            r.optString("message", r.optString("msg", "mouvement inverse refusé"))));
                    continue;
                }
                String inverseId = r.optString("lg_MOUVEMENT_ID", null);
                em.flush();
                em.createNativeQuery("UPDATE t_mouvement_reserve SET lg_MOUVEMENT_SOURCE_ID = ?1,"
                        + " str_MOTIF_ANNULATION = ?2, str_ORIGINE = ?3 WHERE lg_MOUVEMENT_ID = ?4")
                        .setParameter(1, mouvementId).setParameter(2, motifAnnulation)
                        .setParameter(3, ORIGINE_MAJ_RAPIDE).setParameter(4, inverseId).executeUpdate();
                em.createNativeQuery("UPDATE maj_rapide_reserve_ligne SET statut = 'ANNULEE',"
                        + " lg_MOUVEMENT_ANNULATION_ID = ?1, dt_UPDATED = NOW() WHERE id = ?2")
                        .setParameter(1, inverseId).setParameter(2, ((Number) l[0]).longValue()).executeUpdate();
                defaits++;
            }
            if (refus.length() > 0) {
                markRollback();
                return fail(CODE_MAJ_RAPIDE_REFUS,
                        "Annulation impossible : " + refus.length()
                                + " ligne(s) ne peuvent plus être défaites. Rien n'a été modifié.").put("lignes",
                                        refus);
            }
            em.createNativeQuery("UPDATE maj_rapide_reserve SET statut = 'ANNULEE', lg_USER_ANNULATION = ?1,"
                    + " dt_ANNULATION = NOW(), str_MOTIF_ANNULATION = ?2, dt_UPDATED = NOW() WHERE id = ?3")
                    .setParameter(1, user.getLgUSERID()).setParameter(2, motifAnnulation).setParameter(3, majId)
                    .executeUpdate();
            /* lignes jamais validees : elles n'ont rien deplace, elles sont retirees */
            em.createNativeQuery("DELETE FROM maj_rapide_reserve_ligne WHERE maj_id = ?1 AND statut = 'A_VALIDER'")
                    .setParameter(1, majId).executeUpdate();
            LOG.log(Level.INFO, "annulerMajRapide maj={0} lignes={1} user={2}",
                    new Object[] { majId, defaits, user.getLgUSERID() });
            return new JSONObject().put("success", true).put("defaits", defaits).put("msg",
                    "MAJ rapide n° " + majId + " annulée : " + defaits + " mouvement(s) défait(s).");
        } catch (PessimisticLockException | LockTimeoutException | OptimisticLockException e) {
            LOG.log(Level.WARNING, "annulerMajRapide CONFLIT maj=" + majId, e);
            markRollback();
            return fail(CODE_CONFLIT_CONCURRENCE, "Un produit de cette MAJ est en cours de modification : réessayez.");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "annulerMajRapide ECHEC maj=" + majId, e);
            markRollback();
            return fail(CODE_ERREUR_TECHNIQUE, "Échec de l'annulation : rien n'a été modifié.");
        }
    }

    // ------------------------------------------------- MISE EN PLACE DE LA RESERVE (demande du 12/12, ferke)

    /** Libelle du motif des lignes de mise en place (motif_maj_rapide_reserve, id 4 a l'installation). */
    static final String MOTIF_MISE_EN_PLACE = "Mise en place de la réserve";
    static final String TYPE_MAJ_MISE_EN_PLACE = "MISE_EN_PLACE";

    private int motifMiseEnPlace() {
        @SuppressWarnings("unchecked")
        List<Object> m = em.createNativeQuery("SELECT id FROM motif_maj_rapide_reserve WHERE libelle = ?1 LIMIT 1")
                .setParameter(1, MOTIF_MISE_EN_PLACE).getResultList();
        return m.isEmpty() ? 4 : ((Number) m.get(0)).intValue();
    }

    /** Ligne de stock (rayon) verrouillee, lue a jour en base. */
    private TFamilleStock stockVerrouille(String familleId, String empl) {
        @SuppressWarnings("unchecked")
        List<Object> ids = em
                .createNativeQuery("SELECT lg_FAMILLE_STOCK_ID FROM t_famille_stock WHERE lg_FAMILLE_ID = ?1"
                        + " AND lg_EMPLACEMENT_ID = ?2 AND str_STATUT = 'enable' ORDER BY lg_FAMILLE_STOCK_ID LIMIT 1")
                .setParameter(1, familleId).setParameter(2, empl).getResultList();
        if (ids.isEmpty()) {
            return null;
        }
        java.util.Map<String, Object> hints = new java.util.HashMap<>();
        hints.put(LOCK_TIMEOUT_HINT, LOCK_TIMEOUT_MS);
        TFamilleStock fs = em.find(TFamilleStock.class, String.valueOf(ids.get(0)), LockModeType.PESSIMISTIC_WRITE,
                hints);
        if (fs != null) {
            em.refresh(fs);
        }
        return fs;
    }

    /** Ligne de reserve du produit, creee a 0 si elle n'existe pas (premiere mise en place), verrouillee. */
    private TTypeStockFamille reserveVerrouilleeOuCreee(TFamille famille, TEmplacement emplacement) {
        TTypeStockFamille t = findTypeStockForUpdate(TYPE_STOCK_RESERVE, famille.getLgFAMILLEID(),
                emplacement.getLgEMPLACEMENTID());
        if (t != null) {
            return t;
        }
        t = new TTypeStockFamille();
        t.setLgTYPESTOCKFAMILLEID(UUID.randomUUID().toString());
        t.setLgFAMILLEID(famille);
        t.setLgTYPESTOCKID(em.find(dal.TTypeStock.class, TYPE_STOCK_RESERVE));
        t.setLgEMPLACEMENTID(emplacement);
        String nom = (famille.getStrNAME() == null ? "" : famille.getStrNAME()) + " RESERVE";
        t.setStrNAME(nom);
        t.setStrDESCRIPTION(nom);
        t.setIntNUMBER(0);
        t.setDtCREATED(new Date());
        t.setDtUPDATED(new Date());
        t.setStrSTATUT("enable");
        em.persist(t);
        em.flush();
        return t;
    }

    /** Trace d'un mouvement general (suivi des mouvements) : ajustement de la fiche R. */
    private void traceAjustement(TFamille famille, TUser user, TEmplacement emplacement, String pkey, String type,
            int qteMvt, int qteDebut, int qteFinale) {
        dal.HMvtProduit h = new dal.HMvtProduit();
        h.setUuid(UUID.randomUUID().toString());
        h.setCreatedAt(java.time.LocalDateTime.now());
        h.setMvtDate(java.time.LocalDate.now());
        h.setEmplacement(emplacement);
        h.setLgUSERID(user);
        h.setPkey(pkey);
        h.setFamille(famille);
        h.setPrixUn(famille.getIntPRICE());
        h.setPrixAchat(famille.getIntPAF());
        h.setValeurTva(0);
        h.setTypemvtproduit(em.find(dal.Typemvtproduit.class, type));
        h.setQteMvt(qteMvt);
        h.setQteDebut(qteDebut);
        h.setQteFinale(qteFinale);
        h.setChecked(true);
        em.persist(h);
    }

    /**
     * Plan du 14/12, point 2 : une MAJ rapide (mise en place de la reserve) porte UN seul ajustement, qui recoit une
     * ligne par fiche R ; avant, chaque ligne validee creait son propre ajustement (265 ajustements pour 4 MAJ a
     * ferke). L'ajustement est cree a la premiere ligne et note sur la MAJ (colonne lg_AJUSTEMENT_ID a la validation,
     * lg_AJUSTEMENT_ANNULATION_ID a l'annulation) ; la ligne de la MAJ est deja verrouillee par l'appelant. Type
     * MAJ_RAPIDE (filtre du menu des ajustements).
     */
    private dal.TAjustement ajustementDeLaMaj(int majId, boolean annulation, TUser user, String libelle) {
        String colonne = annulation ? "lg_AJUSTEMENT_ANNULATION_ID" : "lg_AJUSTEMENT_ID";
        @SuppressWarnings("unchecked")
        List<Object> deja = em.createNativeQuery("SELECT " + colonne + " FROM maj_rapide_reserve WHERE id = ?1")
                .setParameter(1, majId).getResultList();
        if (!deja.isEmpty() && deja.get(0) != null) {
            dal.TAjustement a = em.find(dal.TAjustement.class, String.valueOf(deja.get(0)));
            if (a != null) {
                return a;
            }
        }
        Date now = new Date();
        dal.TAjustement a = new dal.TAjustement();
        a.setLgAJUSTEMENTID(UUID.randomUUID().toString());
        a.setLgUSERID(user);
        a.setStrNAME(tronquer(libelle + " du " + new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(now), 100));
        a.setStrCOMMENTAIRE(tronquer((annulation ? "Annulation de la MAJ rapide n° " : "MAJ rapide n° ") + majId
                + " (mise en place de la réserve)", 100));
        a.setStrSTATUT("enable");
        a.setDtCREATED(now);
        a.setDtUPDATED(now);
        em.persist(a);
        em.flush();
        em.createNativeQuery("UPDATE t_ajustement SET str_TYPE = ?1 WHERE lg_AJUSTEMENT_ID = ?2")
                .setParameter(1, dal.TAjustement.TYPE_MAJ_RAPIDE).setParameter(2, a.getLgAJUSTEMENTID())
                .executeUpdate();
        em.createNativeQuery("UPDATE maj_rapide_reserve SET " + colonne + " = ?1 WHERE id = ?2")
                .setParameter(1, a.getLgAJUSTEMENTID()).setParameter(2, majId).executeUpdate();
        return a;
    }

    private String ajustementFicheR(dal.TAjustement a, TFamille source, int quantite, int avant) {
        Date now = new Date();
        a.setDtUPDATED(now);
        em.merge(a);
        dal.TAjustementDetail d = new dal.TAjustementDetail();
        d.setLgAJUSTEMENTDETAILID(UUID.randomUUID().toString());
        d.setLgAJUSTEMENTID(a);
        d.setLgFAMILLEID(source);
        d.setIntNUMBER(quantite);
        d.setIntNUMBERCURRENTSTOCK(avant);
        d.setIntNUMBERAFTERSTOCK(avant + quantite);
        d.setStrSTATUT("enable");
        d.setDtCREATED(now);
        d.setDtUPDATED(now);
        em.persist(d);
        return d.getLgAJUSTEMENTDETAILID();
    }

    private static String tronquer(String s, int max) {
        return s == null ? null : s.length() <= max ? s : s.substring(0, max);
    }

    /**
     * Validation d'une ligne de mise en place (sa propre transaction) : le stock de la fiche R est ajoute a la reserve
     * du produit principal, la fiche R passe a 0. Fiche R : ajustement negatif (menu des ajustements, suivi des
     * mouvements, lots sortis) ; principal : ajustement de reserve (rayon inchange, ligne de reserve creee au besoin,
     * produit marque suivi en reserve), motif « Mise en place de la réserve ». Verrous dans l'ordre des identifiants.
     * Rien n'est ecrit si un controle echoue (MiseEnPlaceReserve.calculer).
     */
    @Override
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public JSONObject miseEnPlace(TUser user, long ligneId) {
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> en = em.createNativeQuery("SELECT m.id, m.statut, m.lg_USER_ID, m.lg_EMPLACEMENT_ID,"
                    + " m.str_TYPE FROM maj_rapide_reserve m JOIN maj_rapide_reserve_ligne l ON l.maj_id = m.id"
                    /*
                     * plan du 14/12, point 2 : verrou exclusif (et non partage) sur la MAJ, pris avant les stocks :
                     * l'ajustement unique de la MAJ y est cree ou relu (deux lignes de la meme MAJ en meme temps ne
                     * creent pas deux ajustements, et ne s'interbloquent pas en montant d'un verrou partage)
                     */
                    + " WHERE l.id = ?1 FOR UPDATE").setParameter(1, ligneId).getResultList();
            if (en.isEmpty() || !"EN_COURS".equals(String.valueOf(en.get(0)[1]))
                    || !user.getLgUSERID().equals(String.valueOf(en.get(0)[2]))
                    || !empl.equals(String.valueOf(en.get(0)[3]))
                    || !TYPE_MAJ_MISE_EN_PLACE.equals(String.valueOf(en.get(0)[4]))) {
                return fail(CODE_MAJ_RAPIDE_REFUS, "Cette ligne n'appartient pas à une de vos mises en place en cours.")
                        .put("ligneId", ligneId);
            }
            int majId = ((Number) en.get(0)[0]).intValue();
            @SuppressWarnings("unchecked")
            List<Object[]> li = em.createNativeQuery("SELECT lg_FAMILLE_ID, lg_FAMILLE_SOURCE_ID, int_SOURCE_VU,"
                    + " int_RAYON_VU, int_RESERVE_VU, str_FIABILITE, bool_CONFIRME, statut FROM maj_rapide_reserve_ligne"
                    + " WHERE id = ?1 FOR UPDATE").setParameter(1, ligneId).getResultList();
            if (li.isEmpty() || li.get(0)[1] == null) {
                return fail(CODE_MAJ_RAPIDE_REFUS, "Ligne de mise en place introuvable.").put("ligneId", ligneId);
            }
            Object[] l = li.get(0);
            String principalId = String.valueOf(l[0]);
            String sourceId = String.valueOf(l[1]);
            if (!"A_VALIDER".equals(String.valueOf(l[7]))) {
                return fail(CODE_MAJ_RAPIDE_REFUS, "Cette ligne a déjà été validée ou retirée.").put("ligneId",
                        ligneId);
            }
            String fiabilite = l[5] == null ? MiseEnPlaceReserve.FIABLE : String.valueOf(l[5]);
            boolean sansPrincipal = principalId.equals(sourceId) || MiseEnPlaceReserve.SANS_PRINCIPAL.equals(fiabilite);
            boolean confirme = Boolean.TRUE.equals(l[6]) || (l[6] instanceof Number && ((Number) l[6]).intValue() == 1);
            Integer sourceVu = l[2] == null ? null : ((Number) l[2]).intValue();
            Integer rayonVu = l[3] == null ? null : ((Number) l[3]).intValue();
            Integer reserveVu = l[4] == null ? null : ((Number) l[4]).intValue();
            if (sansPrincipal) {
                MiseEnPlaceReserve.Resultat c = MiseEnPlaceReserve.calculer(true, fiabilite, confirme, sourceVu, 0, 0,
                        rayonVu, reserveVu, 0, 0);
                return fail(CODE_MAJ_RAPIDE_REFUS, c.refus).put("ligneId", ligneId);
            }
            TFamille source = em.find(TFamille.class, sourceId);
            TFamille principal = em.find(TFamille.class, principalId);
            if (source == null || principal == null) {
                return fail(CODE_ARTICLE_INTROUVABLE, "Fiche R ou produit principal introuvable.").put("ligneId",
                        ligneId);
            }
            /* verrous toujours dans le meme ordre (identifiants croissants) : pas d'interblocage entre deux postes */
            boolean sourceDabord = sourceId.compareTo(principalId) < 0;
            TFamilleStock fsSource;
            TFamilleStock fsPrincipal;
            if (sourceDabord) {
                fsSource = stockVerrouille(sourceId, empl);
                fsPrincipal = stockVerrouille(principalId, empl);
            } else {
                fsPrincipal = stockVerrouille(principalId, empl);
                fsSource = stockVerrouille(sourceId, empl);
            }
            if (fsSource == null || fsPrincipal == null) {
                /* demande du 13/12 : la cause la plus frequente (principal desactive, son stock aussi) est nommee */
                List<?> st = fsPrincipal == null
                        ? em.createNativeQuery("SELECT str_STATUT FROM t_famille" + " WHERE lg_FAMILLE_ID = ?1")
                                .setParameter(1, principalId).getResultList()
                        : java.util.Collections.emptyList();
                if (!st.isEmpty() && !"enable".equals(String.valueOf(st.get(0)))) {
                    return fail(CODE_MAJ_RAPIDE_REFUS,
                            "Le produit principal est désactivé : réactivez-le"
                                    + " (« Réactiver le principal » sur la ligne), puis validez.").put("ligneId",
                                            ligneId);
                }
                return fail(CODE_CONFIG_INCOMPLETE, "Stock introuvable pour la fiche R ou le produit principal.")
                        .put("ligneId", ligneId);
            }
            TTypeStockFamille resSource = findTypeStockForUpdate(TYPE_STOCK_RESERVE, sourceId, empl);
            TTypeStockFamille resPrincipal = findTypeStockForUpdate(TYPE_STOCK_RESERVE, principalId, empl);
            int sourceActuel = nz(fsSource.getIntNUMBERAVAILABLE());
            int rayon = nz(fsPrincipal.getIntNUMBERAVAILABLE());
            int reserve = resPrincipal == null ? 0 : nz(resPrincipal.getIntNUMBER());
            MiseEnPlaceReserve.Resultat calc = MiseEnPlaceReserve.calculer(false, fiabilite, confirme, sourceVu,
                    sourceActuel, resSource == null ? 0 : nz(resSource.getIntNUMBER()), rayonVu, reserveVu, rayon,
                    reserve);
            if (!calc.accepte()) {
                return fail(CODE_MAJ_RAPIDE_REFUS, calc.refus).put("ligneId", ligneId).put("int_SOURCE", sourceActuel)
                        .put("int_RAYON", rayon).put("int_RESERVE", reserve);
            }
            int q = calc.quantite;
            TEmplacement emplacement = fsPrincipal.getLgEMPLACEMENTID();
            String cipSource = MiseEnPlaceReserve.cip(source.getIntCIP());
            Date now = new Date();
            /* fiche R : ajustement negatif, stock a 0, lots sortis */
            String detailId = ajustementFicheR(ajustementDeLaMaj(majId, false, user, "Mise en place réserve"), source,
                    -q, sourceActuel);
            fsSource.setIntNUMBERAVAILABLE(0);
            fsSource.setIntNUMBER(0);
            fsSource.setDtUPDATED(now);
            em.merge(fsSource);
            TTypeStockFamille rayonSource = findTypeStock(TYPE_STOCK_RAYON, sourceId, empl);
            if (rayonSource != null) {
                rayonSource.setIntNUMBER(0);
                rayonSource.setDtUPDATED(now);
                em.merge(rayonSource);
            }
            lotService.sortirLots(sourceId, null, q);
            traceAjustement(source, user, emplacement, detailId, util.DateConverter.AJUSTEMENT_NEGATIF, -q,
                    sourceActuel, 0);
            /* principal : reserve + q, rayon inchange */
            if (resPrincipal == null) {
                resPrincipal = reserveVerrouilleeOuCreee(principal, emplacement);
            }
            resPrincipal.setIntNUMBER(calc.reserveApres);
            resPrincipal.setStrSTATUT("enable");
            resPrincipal.setDtUPDATED(now);
            em.merge(resPrincipal);
            if (!Boolean.TRUE.equals(principal.getBoolRESERVE())) {
                principal.setBoolRESERVE(Boolean.TRUE);
                em.merge(principal);
            }
            String mouvementId = recordMouvement(principal, user, emplacement, TMouvementReserve.TYPE_AJUSTEMENT, q,
                    rayon, reserve, rayon, calc.reserveApres);
            em.flush();
            int motifId = motifMiseEnPlace();
            em.createNativeQuery("UPDATE t_mouvement_reserve SET str_ORIGINE = ?1, int_MOTIF_MAJ_ID = ?2,"
                    + " str_MOTIF_MAJ = ?3, str_COMMENTAIRE = ?4 WHERE lg_MOUVEMENT_ID = ?5")
                    .setParameter(1, ORIGINE_MAJ_RAPIDE).setParameter(2, motifId).setParameter(3, MOTIF_MISE_EN_PLACE)
                    .setParameter(4, tronquer("Mise en place de la réserve : fiche " + cipSource + " (" + q + ")", 255))
                    .setParameter(5, mouvementId).executeUpdate();
            int n = em.createNativeQuery("UPDATE maj_rapide_reserve_ligne SET statut = 'VALIDEE', str_ETAT = NULL,"
                    + " int_SOURCE_VU = ?1, int_RAYON_VU = ?2, int_RESERVE_VU = ?3, int_RAYON = ?4, int_RESERVE = ?5,"
                    + " int_MOTIF_ID = ?6, lg_MOUVEMENT_ID = ?7, lg_AJUSTEMENT_DETAIL_ID = ?8, lg_USER_VALIDATION = ?9,"
                    + " dt_VALIDATION = NOW(), dt_UPDATED = NOW() WHERE id = ?10 AND statut = 'A_VALIDER'")
                    .setParameter(1, sourceActuel).setParameter(2, rayon).setParameter(3, reserve)
                    .setParameter(4, calc.rayonApres).setParameter(5, calc.reserveApres).setParameter(6, motifId)
                    .setParameter(7, mouvementId).setParameter(8, detailId).setParameter(9, user.getLgUSERID())
                    .setParameter(10, ligneId).executeUpdate();
            if (n != 1) {
                markRollback();
                return fail(CODE_MAJ_RAPIDE_REFUS, "Cette ligne a déjà été validée ou retirée.").put("ligneId",
                        ligneId);
            }
            LOG.log(Level.INFO, "miseEnPlace ligne={0} source={1} principal={2} qte={3} reserve {4}->{5} user={6}",
                    new Object[] { ligneId, sourceId, principalId, q, reserve, calc.reserveApres, user.getLgUSERID() });
            return new JSONObject().put("success", true).put("ligneId", ligneId).put("lg_FAMILLE_ID", principalId)
                    .put("int_QTE", q).put("int_RAYON", rayon).put("int_RESERVE", calc.reserveApres)
                    .put("lg_MOUVEMENT_ID", mouvementId);
        } catch (PessimisticLockException | LockTimeoutException | OptimisticLockException e) {
            LOG.log(Level.WARNING, "miseEnPlace CONFLIT ligne=" + ligneId, e);
            markRollback();
            return fail(CODE_CONFLIT_CONCURRENCE,
                    "Un des deux produits est en cours de modification par un autre traitement. Validez de nouveau.")
                            .put("ligneId", ligneId);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "miseEnPlace ECHEC ligne=" + ligneId, e);
            markRollback();
            return fail(CODE_ERREUR_TECHNIQUE, "Échec de la mise en place : rien n'a été modifié.").put("ligneId",
                    ligneId);
        }
    }

    /** Validation de plusieurs lignes de mise en place : chacune dans sa transaction, refus ligne par ligne. */
    @Override
    public JSONObject miseEnPlaceLot(TUser user, List<Long> ligneIds) {
        JSONArray details = new JSONArray();
        int ok = 0;
        ReserveService self = sessionContext.getBusinessObject(ReserveService.class);
        List<Long> ordre = new ArrayList<>(ligneIds == null ? new ArrayList<>() : ligneIds);
        java.util.Collections.sort(ordre);
        for (Long id : ordre) {
            JSONObject r;
            try {
                r = self.miseEnPlace(user, id);
            } catch (Exception e) {
                LOG.log(Level.SEVERE, "miseEnPlaceLot echec commit ligne=" + id, e);
                r = fail(CODE_ERREUR_TECHNIQUE, "Échec technique sur cette ligne.").put("ligneId", id);
            }
            if (r.optBoolean("success", false)) {
                ok++;
            }
            details.put(r);
        }
        return new JSONObject().put("success", ok == ordre.size()).put("traites", ok).put("total", ordre.size())
                .put("refus", ordre.size() - ok).put("details", details);
    }

    /**
     * Annulation d'une ligne de mise en place validee (appelee par annulerMajRapide, dans sa transaction) : la fiche R
     * retrouve sa quantite (ajustement positif) et redevient active si elle avait ete desactivee ; la reserve du
     * principal perd la quantite (ajustement de reserve inverse, rattache au mouvement d'origine). Renvoie null si la
     * ligne est defaite, sinon la raison du refus (rien n'est alors ecrit par l'appelant, tout ou rien).
     */
    private String annulerLigneMiseEnPlace(TUser user, int majId, long ligneId, String mouvementId, String sourceId,
            String motifAnnulation) {
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        TMouvementReserve origine = mouvementId == null ? null : em.find(TMouvementReserve.class, mouvementId);
        if (origine == null || origine.getLgFAMILLEID() == null || nz(origine.getIntQTE()) <= 0) {
            return "mouvement introuvable";
        }
        if (dejaAnnule(mouvementId)) {
            return "mouvement déjà annulé";
        }
        int q = nz(origine.getIntQTE());
        TFamille principal = origine.getLgFAMILLEID();
        TFamille source = em.find(TFamille.class, sourceId);
        if (source == null) {
            return "fiche R introuvable";
        }
        boolean sourceDabord = sourceId.compareTo(principal.getLgFAMILLEID()) < 0;
        /*
         * contre-verification du 13/12 : lignes de stock des deux fiches verrouillees d'abord, dans l'ordre des
         * identifiants (meme ordre que la validation), quel que soit leur statut ; puis la fiche R desactivee PAR CETTE
         * mise en place est reactivee, avec seulement les stocks et codes grossiste actifs avant sa desactivation
         * (str_SOURCE_ACTIFS) ; un refus plus bas annule tout (markRollback)
         */
        verrouillerLignesStock(sourceDabord ? sourceId : principal.getLgFAMILLEID(), empl);
        verrouillerLignesStock(sourceDabord ? principal.getLgFAMILLEID() : sourceId, empl);
        Object[] etatSource = (Object[]) em.createNativeQuery(
                "SELECT dt_SOURCE_DESACTIVEE, str_SOURCE_ACTIFS" + " FROM maj_rapide_reserve_ligne WHERE id = ?1")
                .setParameter(1, ligneId).getSingleResult();
        if (etatSource[0] != null) {
            reactiverSource(source, empl, etatSource[1] == null ? null : String.valueOf(etatSource[1]));
        }
        TFamilleStock fsSource;
        TFamilleStock fsPrincipal;
        if (sourceDabord) {
            fsSource = stockVerrouille(sourceId, empl);
            fsPrincipal = stockVerrouille(principal.getLgFAMILLEID(), empl);
        } else {
            fsPrincipal = stockVerrouille(principal.getLgFAMILLEID(), empl);
            fsSource = stockVerrouille(sourceId, empl);
        }
        TTypeStockFamille resPrincipal = findTypeStockForUpdate(TYPE_STOCK_RESERVE, principal.getLgFAMILLEID(), empl);
        if (fsSource == null || fsPrincipal == null || resPrincipal == null) {
            return "stock introuvable";
        }
        int reserve = nz(resPrincipal.getIntNUMBER());
        if (reserve < q) {
            return "réserve du principal insuffisante (" + reserve + " pour " + q + " à rendre)";
        }
        int sourceAvant = nz(fsSource.getIntNUMBERAVAILABLE());
        int rayon = nz(fsPrincipal.getIntNUMBERAVAILABLE());
        Date now = new Date();
        String detailId = ajustementFicheR(ajustementDeLaMaj(majId, true, user, "Annulation mise en place réserve"),
                source, q, sourceAvant);
        fsSource.setIntNUMBERAVAILABLE(sourceAvant + q);
        fsSource.setIntNUMBER(sourceAvant + q);
        fsSource.setDtUPDATED(now);
        em.merge(fsSource);
        TTypeStockFamille rayonSource = findTypeStock(TYPE_STOCK_RAYON, sourceId, empl);
        if (rayonSource != null) {
            rayonSource.setIntNUMBER(sourceAvant + q);
            rayonSource.setDtUPDATED(now);
            em.merge(rayonSource);
        }
        traceAjustement(source, user, fsSource.getLgEMPLACEMENTID(), detailId, util.DateConverter.AJUSTEMENT_POSITIF, q,
                sourceAvant, sourceAvant + q);
        /* contre-verification du 13/12 : les boites sorties des lots a la validation y reviennent */
        rendreAuxLots(sourceId, q);
        resPrincipal.setIntNUMBER(reserve - q);
        resPrincipal.setDtUPDATED(now);
        em.merge(resPrincipal);
        String inverseId = recordMouvement(principal, user, fsPrincipal.getLgEMPLACEMENTID(),
                TMouvementReserve.TYPE_AJUSTEMENT, q, rayon, reserve, rayon, reserve - q);
        em.flush();
        em.createNativeQuery("UPDATE t_mouvement_reserve SET lg_MOUVEMENT_SOURCE_ID = ?1, str_MOTIF_ANNULATION = ?2,"
                + " str_ORIGINE = ?3 WHERE lg_MOUVEMENT_ID = ?4").setParameter(1, mouvementId)
                .setParameter(2, motifAnnulation).setParameter(3, ORIGINE_MAJ_RAPIDE).setParameter(4, inverseId)
                .executeUpdate();
        em.createNativeQuery("UPDATE maj_rapide_reserve_ligne SET statut = 'ANNULEE', lg_MOUVEMENT_ANNULATION_ID = ?1,"
                + " dt_SOURCE_DESACTIVEE = NULL, str_SOURCE_ACTIFS = NULL, dt_UPDATED = NOW() WHERE id = ?2")
                .setParameter(1, inverseId).setParameter(2, ligneId).executeUpdate();
        return null;
    }

    /**
     * Verrou des lignes de stock d'une fiche au magasin, quel que soit leur statut (annulation d'une mise en place).
     */
    private void verrouillerLignesStock(String familleId, String empl) {
        em.createNativeQuery("SELECT lg_FAMILLE_STOCK_ID FROM t_famille_stock WHERE lg_FAMILLE_ID = ?1"
                + " AND lg_EMPLACEMENT_ID = ?2 ORDER BY lg_FAMILLE_STOCK_ID FOR UPDATE").setParameter(1, familleId)
                .setParameter(2, empl).getResultList();
    }

    /**
     * Reactive la fiche R desactivee par la mise en place : la fiche, et seulement ses lignes de stock et codes
     * grossiste notes actifs avant la desactivation (« S:id,...;G:id,... ») ; sans relevé (ligne d'avant le 13/12),
     * seule la ligne de stock du magasin.
     */
    private void reactiverSource(TFamille source, String empl, String actifs) {
        String sourceId = source.getLgFAMILLEID();
        List<String> stocks = new ArrayList<>();
        List<String> codes = new ArrayList<>();
        if (actifs == null) {
            em.createNativeQuery("UPDATE t_famille_stock SET str_STATUT = 'enable', dt_UPDATED = NOW()"
                    + " WHERE lg_FAMILLE_ID = ?1 AND lg_EMPLACEMENT_ID = ?2").setParameter(1, sourceId)
                    .setParameter(2, empl).executeUpdate();
        } else {
            for (String partie : actifs.split(";")) {
                List<String> cible = partie.startsWith("S:") ? stocks : partie.startsWith("G:") ? codes : null;
                if (cible != null) {
                    for (String id : partie.substring(2).split(",")) {
                        if (!id.trim().isEmpty()) {
                            cible.add(id.trim());
                        }
                    }
                }
            }
        }
        for (String id : stocks) {
            em.createNativeQuery("UPDATE t_famille_stock SET str_STATUT = 'enable', dt_UPDATED = NOW()"
                    + " WHERE lg_FAMILLE_STOCK_ID = ?1 AND lg_FAMILLE_ID = ?2").setParameter(1, id)
                    .setParameter(2, sourceId).executeUpdate();
        }
        for (String id : codes) {
            em.createNativeQuery("UPDATE t_famille_grossiste SET str_STATUT = 'enable', dt_UPDATED = NOW()"
                    + " WHERE lg_FAMILLE_GROSSISTE_ID = ?1 AND lg_FAMILLE_ID = ?2").setParameter(1, id)
                    .setParameter(2, sourceId).executeUpdate();
        }
        if (!"enable".equals(source.getStrSTATUT())) {
            source.setStrSTATUT("enable");
            source.setDtUPDATED(new Date());
            em.merge(source);
        }
        em.flush();
    }

    /**
     * Rend aux lots de la fiche R les boites sorties a la validation (sortie generale : lots numerotes et dates, non
     * perimes d'abord), meme regle que les autres annulations (RegleAnnulationStock.remiseAuxLots) : chaque lot au plus
     * jusqu'a sa quantite recue.
     */
    private void rendreAuxLots(String familleId, int quantite) {
        @SuppressWarnings("unchecked")
        List<Object[]> lots = em
                .createNativeQuery("SELECT lg_LOT_ID, COALESCE(current_stock, 0), COALESCE(int_NUMBER, 0)"
                        + " FROM t_lot WHERE lg_FAMILLE_ID = ?1 AND dt_PEREMPTION IS NOT NULL AND int_NUM_LOT IS NOT NULL"
                        + " ORDER BY dt_PEREMPTION <= NOW(), dt_PEREMPTION FOR UPDATE")
                .setParameter(1, familleId).getResultList();
        int[] courants = new int[lots.size()];
        int[] recus = new int[lots.size()];
        for (int i = 0; i < lots.size(); i++) {
            courants[i] = ((Number) lots.get(i)[1]).intValue();
            recus[i] = ((Number) lots.get(i)[2]).intValue();
        }
        int[] rendus = rest.service.impl.annulation.RegleAnnulationStock.remiseAuxLots(quantite, courants, recus);
        for (int i = 0; i < lots.size(); i++) {
            if (rendus[i] > 0) {
                em.createNativeQuery("UPDATE t_lot SET current_stock = COALESCE(current_stock, 0) + ?1,"
                        + " dt_UPDATED = NOW() WHERE lg_LOT_ID = ?2").setParameter(1, rendus[i])
                        .setParameter(2, lots.get(i)[0]).executeUpdate();
            }
        }
    }

    // ----------------------------------------------------------- ANNULATION

    @Override
    public boolean peutAnnuler(TUser user) {
        return user != null && hasPrivilege(user, PRIVILEGE_ANNULATION);
    }

    /**
     * Meme chaine de verification que le reste de l'application : t_role_user -> t_user -> t_role -> t_role_privelege
     * -> t_privilege.
     */
    private boolean hasPrivilege(TUser user, String privilegeName) {
        try {
            Object result = em.createNativeQuery("SELECT COUNT(t_privilege.str_NAME) FROM t_role_user "
                    + "INNER JOIN t_user ON t_role_user.lg_USER_ID = t_user.lg_USER_ID "
                    + "INNER JOIN t_role ON t_role_user.lg_ROLE_ID = t_role.lg_ROLE_ID "
                    + "INNER JOIN t_role_privelege ON t_role.lg_ROLE_ID = t_role_privelege.lg_ROLE_ID "
                    + "INNER JOIN t_privilege ON t_role_privelege.lg_PRIVILEGE_ID = t_privilege.lg_PRIVELEGE_ID "
                    + "WHERE t_user.lg_USER_ID = ?1 AND t_privilege.str_NAME = ?2 "
                    + "AND t_privilege.str_STATUT = 'enable'").setParameter(1, user.getLgUSERID())
                    .setParameter(2, privilegeName).getSingleResult();
            return result != null && ((Number) result).intValue() > 0;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "hasPrivilege " + privilegeName, e);
            return false;
        }
    }

    @Override
    public JSONObject annulerMouvement(TUser user, String mouvementId, String motif) {
        if (!peutAnnuler(user)) {
            return fail(CODE_PRIVILEGE_MANQUANT,
                    "Vous n'avez pas le privilege requis pour annuler un mouvement de reserve.");
        }
        if (mouvementId == null || mouvementId.trim().isEmpty()) {
            return fail(CODE_MOUVEMENT_INTROUVABLE, "Mouvement introuvable.");
        }
        TMouvementReserve source = em.find(TMouvementReserve.class, mouvementId.trim());
        if (source == null) {
            return fail(CODE_MOUVEMENT_INTROUVABLE, "Mouvement introuvable.");
        }
        // Un mouvement d'annulation n'est pas lui-meme annulable : on n'empile pas les allers-retours.
        if (source.getLgMOUVEMENTSOURCEID() != null) {
            return fail(CODE_DEJA_ANNULE, "Ce mouvement est lui-meme une annulation : il ne peut pas etre annule.")
                    .put("lg_MOUVEMENT_ID", mouvementId);
        }
        /*
         * Plan du 08/12, point 10 : un AJUSTEMENT de reserve s'annule par l'ajustement inverse (liste des ajustements),
         * qui le marque annule. Ici, il etait inverse en ASSORT : la quantite partait du rayon vers la reserve au lieu
         * de retirer (ou rendre) la reserve seule, et l'ajustement restait annulable une seconde fois.
         */
        /* Analyse Leana du 11/12 : l'ecart d'un inventaire de reserve n'est pas dans la liste des ajustements. */
        /* Fusion de produits (13/12) : la reserve d'une fusion revient par l'annulation de la fusion, jamais seule. */
        if (rest.service.impl.fusion.FusionProduitService.ORIGINE_RESERVE
                .equals(origineMouvement(source.getLgMOUVEMENTID()))) {
            return fail(CODE_ANNULER_AJUSTEMENT,
                    "Ce mouvement vient d'une fusion de produits : annulez la fusion (écran « Fusion de produits »).")
                            .put("lg_MOUVEMENT_ID", mouvementId);
        }
        if (ClotureInventaireSql.ORIGINE_INVENTAIRE.equals(origineMouvement(source.getLgMOUVEMENTID()))) {
            return fail(CODE_ANNULER_AJUSTEMENT,
                    "Un écart d'inventaire de réserve ne s'annule pas : refaites un inventaire de réserve"
                            + " ou un ajustement de réserve.").put("lg_MOUVEMENT_ID", mouvementId);
        }
        if (TMouvementReserve.TYPE_AJUSTEMENT.equals(source.getStrTYPE())) {
            return fail(CODE_ANNULER_AJUSTEMENT,
                    "Un ajustement de réserve s'annule depuis la liste des ajustements"
                            + " (« Annuler ») : la réserve y est rendue par un ajustement inverse.")
                                    .put("lg_MOUVEMENT_ID", mouvementId);
        }
        if (dejaAnnule(source.getLgMOUVEMENTID())) {
            return fail(CODE_DEJA_ANNULE, "Ce mouvement a deja ete annule.").put("lg_MOUVEMENT_ID", mouvementId);
        }
        // Plan du 08/12, point 4 : une MAJ rapide ne s'annule pas, on refait le mouvement contraire.
        if (ORIGINE_MAJ_RAPIDE.equals(origineMouvement(source.getLgMOUVEMENTID()))) {
            return fail(CODE_MAJ_RAPIDE_NON_ANNULABLE,
                    "Une MAJ rapide ne s'annule pas : refaites le mouvement contraire dans l'onglet MAJ RAPIDES.")
                            .put("lg_MOUVEMENT_ID", mouvementId);
        }

        String familleId = source.getLgFAMILLEID() != null ? source.getLgFAMILLEID().getLgFAMILLEID() : null;
        int qte = nz(source.getIntQTE());
        if (familleId == null || qte <= 0) {
            return fail(CODE_MOUVEMENT_INTROUVABLE, "Ce mouvement ne peut pas etre annule : donnees incompletes.")
                    .put("lg_MOUVEMENT_ID", mouvementId);
        }

        // Sens inverse : ce qui etait parti du rayon y revient, et reciproquement.
        String typeInverse = TMouvementReserve.TYPE_ASSORT.equals(source.getStrTYPE()) ? TMouvementReserve.TYPE_REASSORT
                : TMouvementReserve.TYPE_ASSORT;

        // doMove applique le meme controle de disponible et le meme verrou que tout autre mouvement :
        // une annulation ne peut pas davantage rendre un stock negatif.
        JSONObject r = doMove(user, familleId, qte, typeInverse);
        if (!r.optBoolean("success", false)) {
            return r.put("lg_MOUVEMENT_ID", mouvementId);
        }

        // Rattachement du mouvement inverse a son mouvement d'origine.
        String inverseId = r.optString("lg_MOUVEMENT_ID", null);
        if (inverseId != null) {
            TMouvementReserve inverse = em.find(TMouvementReserve.class, inverseId);
            if (inverse != null) {
                inverse.setLgMOUVEMENTSOURCEID(source.getLgMOUVEMENTID());
                inverse.setStrMOTIFANNULATION(motif == null || motif.trim().isEmpty() ? "Annulation" : motif.trim());
                em.merge(inverse);
            }
        }
        LOG.log(Level.INFO, "annulation mouvement={0} par inverse={1} user={2}",
                new Object[] { mouvementId, inverseId, user.getLgUSERID() });
        return new JSONObject().put("success", true).put("message", "Mouvement annule.")
                .put("lg_MOUVEMENT_ID", mouvementId).put("lg_MOUVEMENT_INVERSE_ID", inverseId).put("int_QTE", qte)
                .put("lg_FAMILLE_ID", familleId);
    }

    /** Un mouvement est deja annule des lors qu'un autre mouvement pointe vers lui. */
    private boolean dejaAnnule(String mouvementId) {
        try {
            Query q = em
                    .createNativeQuery("SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_MOUVEMENT_SOURCE_ID = ?1");
            q.setParameter(1, mouvementId);
            return ((Number) q.getSingleResult()).intValue() > 0;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "dejaAnnule " + mouvementId, e);
            // Dans le doute on bloque : mieux vaut refuser une annulation legitime que d'en passer deux.
            return true;
        }
    }

    // ------------------------------------------------------ HISTORIQUE COMPLET

    /**
     * Libelles metier des types techniques : l'utilisateur ne voit jamais ASSORT ni REASSORT. Visibilite paquet pour
     * les tests unitaires.
     */
    static String libelleMouvement(String type) {
        if (TMouvementReserve.TYPE_ASSORT.equals(type)) {
            return "REAPPRO RESERVE";
        }
        if (TMouvementReserve.TYPE_REASSORT.equals(type)) {
            return "REAPPRO RAYON";
        }
        if (TMouvementReserve.TYPE_AJUSTEMENT.equals(type)) {
            return "AJUSTEMENT RESERVE";
        }
        return type == null ? "" : type;
    }

    /**
     * Construit la clause de filtrage de l'historique, partagee par la liste et par l'export : les deux voient donc
     * rigoureusement les memes lignes.
     */
    private String clauseHistorique(String search, String type, String dtStart, String dtEnd, Integer heureDebut,
            Integer heureFin, String userId, String annulation) {
        StringBuilder w = new StringBuilder(" WHERE m.lg_EMPLACEMENT_ID = ?1 ");
        if (notBlank(search)) {
            w.append(" AND (f.str_NAME LIKE ?2 OR CAST(f.int_CIP AS CHAR) LIKE ?2) ");
        }
        if (TYPE_FILTRE_MAJ_RAPIDE.equalsIgnoreCase(type == null ? "" : type.trim())) {
            /* retours du 11/12, point B : filtre « MAJ rapides » (origine du mouvement, quel que soit son sens) */
            w.append(" AND m.str_ORIGINE = '").append(ORIGINE_MAJ_RAPIDE).append("' ");
        } else if (notBlank(type) && !"ALL".equalsIgnoreCase(type)) {
            w.append(" AND m.str_TYPE = '").append(type.trim().toUpperCase().replace("'", "")).append("' ");
        }
        if (notBlank(dtStart)) {
            w.append(" AND DATE(m.dt_CREATED) >= '").append(nettoyerDate(dtStart)).append("' ");
        }
        if (notBlank(dtEnd)) {
            w.append(" AND DATE(m.dt_CREATED) <= '").append(nettoyerDate(dtEnd)).append("' ");
        }
        if (heureDebut != null) {
            w.append(" AND HOUR(m.dt_CREATED) >= ").append(Math.max(0, Math.min(23, heureDebut))).append(" ");
        }
        if (heureFin != null) {
            w.append(" AND HOUR(m.dt_CREATED) <= ").append(Math.max(0, Math.min(23, heureFin))).append(" ");
        }
        if (notBlank(userId)) {
            w.append(" AND m.lg_USER_ID = '").append(userId.trim().replace("'", "")).append("' ");
        }
        // Deux angles differents : le mouvement qui DEFAIT, ou celui qui A ETE defait.
        if ("ANNULATION".equalsIgnoreCase(annulation)) {
            w.append(" AND m.lg_MOUVEMENT_SOURCE_ID IS NOT NULL ");
        } else if ("ANNULE".equalsIgnoreCase(annulation)) {
            w.append(" AND EXISTS (SELECT 1 FROM t_mouvement_reserve a"
                    + " WHERE a.lg_MOUVEMENT_SOURCE_ID = m.lg_MOUVEMENT_ID) ");
        } else if ("NORMAL".equalsIgnoreCase(annulation)) {
            w.append(" AND m.lg_MOUVEMENT_SOURCE_ID IS NULL" + " AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve a"
                    + " WHERE a.lg_MOUVEMENT_SOURCE_ID = m.lg_MOUVEMENT_ID) ");
        }
        return w.toString();
    }

    /** Ne laisse passer qu'une date ISO : rien d'autre ne peut atteindre la requete. */
    private static String nettoyerDate(String iso) {
        String s = iso.trim();
        return s.matches("\\d{4}-\\d{2}-\\d{2}") ? s : "1900-01-01";
    }

    private static final String HISTORIQUE_FROM = " FROM t_mouvement_reserve m "
            + "JOIN t_famille f ON f.lg_FAMILLE_ID = m.lg_FAMILLE_ID "
            + "LEFT JOIN t_user u ON u.lg_USER_ID = m.lg_USER_ID ";

    /** Colonnes communes a l'historique et au detail du suivi complet : les deux ecrans lisent la meme chose. */
    private static final String HISTORIQUE_SELECT = "SELECT m.dt_CREATED, CAST(f.int_CIP AS CHAR), f.str_NAME, m.str_TYPE, "
            + "m.int_QTE, m.int_STOCK_RAYON_AVANT, m.int_STOCK_RAYON_APRES, "
            + "m.int_STOCK_RESERVE_AVANT, m.int_STOCK_RESERVE_APRES, "
            + "TRIM(CONCAT(COALESCE(u.str_FIRST_NAME,''),' ',COALESCE(u.str_LAST_NAME,''))), "
            + "m.lg_MOUVEMENT_ID, m.lg_MOUVEMENT_SOURCE_ID, m.str_MOTIF_ANNULATION, "
            + "EXISTS (SELECT 1 FROM t_mouvement_reserve a"
            + "        WHERE a.lg_MOUVEMENT_SOURCE_ID = m.lg_MOUVEMENT_ID), "
            /* plan du 08/12, point 4 : origine, motif et commentaire d'une MAJ rapide */
            + "m.str_ORIGINE, m.str_MOTIF_MAJ, m.str_COMMENTAIRE";

    /**
     * Transforme les lignes de HISTORIQUE_SELECT en JSON, libelles metier et drapeaux d'annulation compris. Visibilite
     * paquet pour les tests unitaires.
     */
    static JSONArray lignesHistoriqueJson(List<Object[]> rows) {
        JSONArray results = new JSONArray();
        java.text.SimpleDateFormat fmt = new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm");
        for (Object[] r : rows) {
            String typeTechnique = r[3] == null ? "" : String.valueOf(r[3]);
            boolean majRapide = r.length > 14 && ORIGINE_MAJ_RAPIDE.equals(r[14]);
            String motifMaj = r.length > 15 && r[15] != null ? String.valueOf(r[15]) : "";
            String commentaire = r.length > 16 && r[16] != null ? String.valueOf(r[16]) : "";
            results.put(new JSONObject().put("dt_CREATED", r[0] == null ? "" : fmt.format((java.util.Date) r[0]))
                    .put("bl_MAJ_RAPIDE", majRapide).put("str_MOTIF_MAJ", motifMaj).put("str_COMMENTAIRE", commentaire)
                    .put("int_CIP", r[1] == null ? "" : String.valueOf(r[1]))
                    .put("str_NAME", r[2] == null ? "" : String.valueOf(r[2])).put("str_TYPE", typeTechnique)
                    .put("str_MOUVEMENT", libelleMouvement(typeTechnique) + (majRapide ? " (MAJ rapide)" : "")
                            + (r.length > 14 && ClotureInventaireSql.ORIGINE_INVENTAIRE.equals(r[14]) ? " (inventaire)"
                                    : r.length > 14 && rest.service.impl.fusion.FusionProduitService.ORIGINE_RESERVE
                                            .equals(r[14]) ? " (fusion)" : ""))
                    .put("int_QTE", nombre(r[4])).put("int_STOCK_RAYON_AVANT", nombre(r[5]))
                    .put("int_STOCK_RAYON_APRES", nombre(r[6])).put("int_STOCK_RESERVE_AVANT", nombre(r[7]))
                    .put("int_STOCK_RESERVE_APRES", nombre(r[8]))
                    .put("str_USER", r[9] == null ? "" : String.valueOf(r[9]))
                    .put("lg_MOUVEMENT_ID", r[10] == null ? "" : String.valueOf(r[10]))
                    // Deux informations distinctes : cette ligne DEFAIT un mouvement anterieur,
                    // ou cette ligne A ETE defaite par une ligne posterieure.
                    .put("lg_MOUVEMENT_SOURCE_ID", r[11] == null ? "" : String.valueOf(r[11]))
                    .put("str_MOTIF_ANNULATION", r[12] == null ? "" : String.valueOf(r[12]))
                    .put("bl_EST_ANNULATION", r[11] != null).put("bl_ANNULE", nombre(r[13]) == 1));
        }
        return results;
    }

    @Override
    public JSONObject mouvementsSuivi(TUser user, String familleId, String dtStart, String dtEnd, int start,
            int limit) {
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        try {
            StringBuilder where = new StringBuilder(" WHERE m.lg_EMPLACEMENT_ID = ?1 AND m.lg_FAMILLE_ID = ?2 ");
            if (notBlank(dtStart)) {
                where.append(" AND DATE(m.dt_CREATED) >= '").append(nettoyerDate(dtStart)).append("' ");
            }
            if (notBlank(dtEnd)) {
                where.append(" AND DATE(m.dt_CREATED) <= '").append(nettoyerDate(dtEnd)).append("' ");
            }
            Query countQ = em.createNativeQuery("SELECT COUNT(*)" + HISTORIQUE_FROM + where);
            countQ.setParameter(1, empl);
            countQ.setParameter(2, familleId);
            long total = ((Number) countQ.getSingleResult()).longValue();

            Query q = em.createNativeQuery(HISTORIQUE_SELECT + HISTORIQUE_FROM + where + " ORDER BY m.dt_CREATED DESC");
            q.setParameter(1, empl);
            q.setParameter(2, familleId);
            if (limit > 0) {
                q.setFirstResult(Math.max(0, start));
                q.setMaxResults(limit);
            }
            @SuppressWarnings("unchecked")
            List<Object[]> rows = q.getResultList();
            return new JSONObject().put("total", total).put("results", lignesHistoriqueJson(rows));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "mouvementsSuivi", e);
            return new JSONObject().put("total", 0).put("results", new JSONArray());
        }
    }

    @Override
    public JSONObject historique(TUser user, String search, String type, String dtStart, String dtEnd,
            Integer heureDebut, Integer heureFin, String userId, String annulation, int start, int limit) {
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String where = clauseHistorique(search, type, dtStart, dtEnd, heureDebut, heureFin, userId, annulation);
        try {
            Query countQ = em.createNativeQuery("SELECT COUNT(*)" + HISTORIQUE_FROM + where);
            countQ.setParameter(1, empl);
            if (notBlank(search)) {
                countQ.setParameter(2, "%" + search.trim() + "%");
            }
            long total = ((Number) countQ.getSingleResult()).longValue();

            Query q = em.createNativeQuery(HISTORIQUE_SELECT + HISTORIQUE_FROM + where + " ORDER BY m.dt_CREATED DESC");
            q.setParameter(1, empl);
            if (notBlank(search)) {
                q.setParameter(2, "%" + search.trim() + "%");
            }
            if (limit > 0) {
                q.setFirstResult(Math.max(0, start));
                q.setMaxResults(limit);
            }
            @SuppressWarnings("unchecked")
            List<Object[]> rows = q.getResultList();
            return new JSONObject().put("total", total).put("results", lignesHistoriqueJson(rows));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "historique", e);
            return new JSONObject().put("total", 0).put("results", new JSONArray());
        }
    }

    @Override
    public byte[] exportHistoriqueExcel(TUser user, String search, String type, String dtStart, String dtEnd,
            Integer heureDebut, Integer heureFin, String userId, String annulation) throws java.io.IOException {
        // limit a 0 : l'export porte sur TOUTES les lignes filtrees, pas sur la seule page affichee.
        JSONObject data = historique(user, search, type, dtStart, dtEnd, heureDebut, heureFin, userId, annulation, 0,
                0);
        JSONArray results = data.optJSONArray("results");
        List<JSONObject> lignes = new ArrayList<>();
        if (results != null) {
            for (int i = 0; i < results.length(); i++) {
                lignes.add(results.getJSONObject(i));
            }
        }
        if (lignes.isEmpty()) {
            return new byte[0];
        }
        String[] entetes = { "Date", "CIP", "Designation", "Mouvement", "Quantite", "Rayon avant", "Rayon apres",
                "Reserve avant", "Reserve apres", "Utilisateur", "Annulation", "Motif de l'annulation",
                "Motif MAJ rapide", "Commentaire" };
        return reportExcelExportService.createExcelReport("Historique des mouvements de reserve", entetes, lignes,
                (row, o) -> {
                    int col = 0;
                    row.createCell(col++).setCellValue(o.optString("dt_CREATED", ""));
                    row.createCell(col++).setCellValue(o.optString("int_CIP", ""));
                    row.createCell(col++).setCellValue(o.optString("str_NAME", ""));
                    row.createCell(col++).setCellValue(o.optString("str_MOUVEMENT", ""));
                    row.createCell(col++).setCellValue(o.optInt("int_QTE", 0));
                    row.createCell(col++).setCellValue(o.optInt("int_STOCK_RAYON_AVANT", 0));
                    row.createCell(col++).setCellValue(o.optInt("int_STOCK_RAYON_APRES", 0));
                    row.createCell(col++).setCellValue(o.optInt("int_STOCK_RESERVE_AVANT", 0));
                    row.createCell(col++).setCellValue(o.optInt("int_STOCK_RESERVE_APRES", 0));
                    row.createCell(col++).setCellValue(o.optString("str_USER", ""));
                    row.createCell(col++).setCellValue(libelleAnnulation(o));
                    row.createCell(col++).setCellValue(o.optString("str_MOTIF_ANNULATION", ""));
                    row.createCell(col++).setCellValue(o.optString("str_MOTIF_MAJ", ""));
                    row.createCell(col).setCellValue(o.optString("str_COMMENTAIRE", ""));
                });
    }

    /** Dit, en clair, si la ligne defait un mouvement anterieur ou si elle a elle-meme ete defaite. */
    private static String libelleAnnulation(JSONObject o) {
        if (o.optBoolean("bl_EST_ANNULATION", false)) {
            return "ANNULATION";
        }
        return o.optBoolean("bl_ANNULE", false) ? "Annule" : "";
    }

    @Override
    public JSONObject produitsHistorique(TUser user, String search, String type, String dtStart, String dtEnd,
            Integer heureDebut, Integer heureFin, String userId, String annulation, int start, int limit) {
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String where = clauseHistorique(search, type, dtStart, dtEnd, heureDebut, heureFin, userId, annulation);
        try {
            // DISTINCT : un produit deplace dix fois ne doit apparaitre qu'une seule fois dans la
            // liste a inventorier.
            Query countQ = em.createNativeQuery("SELECT COUNT(DISTINCT m.lg_FAMILLE_ID)" + HISTORIQUE_FROM + where);
            countQ.setParameter(1, empl);
            if (notBlank(search)) {
                countQ.setParameter(2, "%" + search.trim() + "%");
            }
            long total = ((Number) countQ.getSingleResult()).longValue();

            Query q = em.createNativeQuery(
                    "SELECT DISTINCT m.lg_FAMILLE_ID" + HISTORIQUE_FROM + where + " ORDER BY m.lg_FAMILLE_ID");
            q.setParameter(1, empl);
            if (notBlank(search)) {
                q.setParameter(2, "%" + search.trim() + "%");
            }
            if (limit > 0) {
                q.setFirstResult(Math.max(0, start));
                q.setMaxResults(limit);
            }
            @SuppressWarnings("unchecked")
            List<String> ids = q.getResultList();
            return new JSONObject().put("total", total).put("results", articlesJson(ids, empl));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "produitsHistorique", e);
            return new JSONObject().put("total", 0).put("results", new JSONArray());
        }
    }

    @Override
    public JSONArray articlesJson(List<String> familleIds, TUser user) {
        if (user == null) {
            return new JSONArray();
        }
        return articlesJson(familleIds, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
    }

    /** Construit la liste JSON d'articles a partir d'identifiants, en deux requetes pour tout le lot. */
    private JSONArray articlesJson(List<String> ids, String empl) {
        JSONArray results = new JSONArray();
        if (ids == null || ids.isEmpty()) {
            return results;
        }
        java.util.Map<String, TFamille> produits = chargerFamilles(ids);
        java.util.Map<String, int[]> stocks = chargerStocks(ids, empl);
        for (String familleId : ids) {
            TFamille f = produits.get(familleId);
            if (f == null) {
                continue;
            }
            int[] st = stocks.get(familleId);
            results.put(buildArticleJson(f, st == null ? 0 : st[0], st == null ? 0 : st[1], false));
        }
        return results;
    }

    @Override
    public JSONObject rechercheProduitsReserve(TUser user, String query, int start, int limit) {
        // On s'appuie sur la liste des articles en reserve, deja filtree sur bool_RESERVE et sur
        // l'emplacement : un produit non suivi en reserve n'a pas de stock reserve a corriger et
        // n'a donc rien a faire dans cette recherche.
        JSONObject data = listArticles(user, query, "ALL", start, limit);
        JSONArray source = data.optJSONArray("results");
        JSONArray out = new JSONArray();
        if (source != null) {
            for (int i = 0; i < source.length(); i++) {
                JSONObject a = source.getJSONObject(i);
                // Meme forme que la recherche de la vente, pour que l'ecran n'ait rien a adapter.
                // intNUMBERAVAILABLE porte ici le stock RESERVE : c'est celui que l'on ajuste.
                out.put(new JSONObject().put("lgFAMILLEID", a.optString("lg_FAMILLE_ID", ""))
                        .put("intCIP", a.optString("int_CIP", "")).put("strNAME", a.optString("str_NAME", ""))
                        .put("strLIBELLEE", a.optString("str_NAME", ""))
                        .put("intNUMBERAVAILABLE", a.optInt("int_STOCK_RESERVE", 0))
                        .put("intPRICE", a.optInt("int_PRICE", 0)).put("intPAF", a.optInt("int_PAF", 0)));
            }
        }
        return new JSONObject().put("total", data.optLong("total", 0)).put("data", out);
    }

    @Override
    public JSONArray utilisateursMouvements(TUser user) {
        JSONArray out = new JSONArray();
        try {
            Query q = em.createNativeQuery("SELECT DISTINCT u.lg_USER_ID, "
                    + "TRIM(CONCAT(COALESCE(u.str_FIRST_NAME,''),' ',COALESCE(u.str_LAST_NAME,''))) AS nom "
                    + "FROM t_mouvement_reserve m JOIN t_user u ON u.lg_USER_ID = m.lg_USER_ID "
                    + "WHERE m.lg_EMPLACEMENT_ID = ?1 ORDER BY nom ASC");
            q.setParameter(1, user.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            @SuppressWarnings("unchecked")
            List<Object[]> rows = q.getResultList();
            for (Object[] r : rows) {
                out.put(new JSONObject().put("lg_USER_ID", String.valueOf(r[0])).put("nom",
                        r[1] == null ? "" : String.valueOf(r[1])));
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "utilisateursMouvements", e);
        }
        return out;
    }

    private static int nombre(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }

    private static boolean notBlank(String s) {
        return s != null && !s.trim().isEmpty();
    }

    // ---------------------------------------------------------------- HISTORY

    private java.util.Date parseDate(String iso) {
        if (iso == null || iso.trim().isEmpty())
            return null;
        try {
            return new java.text.SimpleDateFormat("yyyy-MM-dd").parse(iso.trim());
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public JSONObject mouvements(String familleId, String dtStart, String dtEnd, int start, int limit) {
        java.util.Date dStart = parseDate(dtStart);
        java.util.Date dEnd = parseDate(dtEnd);
        // extend dEnd to end-of-day
        if (dEnd != null) {
            dEnd = new java.util.Date(dEnd.getTime() + 86399999L);
        }

        StringBuilder jpql = new StringBuilder(
                "SELECT t FROM TMouvementReserve t WHERE t.lgFAMILLEID.lgFAMILLEID = :fid");
        if (dStart != null)
            jpql.append(" AND t.dtCREATED >= :dStart");
        if (dEnd != null)
            jpql.append(" AND t.dtCREATED <= :dEnd");
        jpql.append(" ORDER BY t.dtCREATED DESC");

        Query q = em.createQuery(jpql.toString());
        q.setParameter("fid", familleId);
        if (dStart != null)
            q.setParameter("dStart", dStart, javax.persistence.TemporalType.TIMESTAMP);
        if (dEnd != null)
            q.setParameter("dEnd", dEnd, javax.persistence.TemporalType.TIMESTAMP);
        if (limit > 0) {
            q.setFirstResult(start);
            q.setMaxResults(limit);
        }

        @SuppressWarnings("unchecked")
        List<TMouvementReserve> list = q.getResultList();
        JSONArray results = new JSONArray();
        for (TMouvementReserve m : list) {
            results.put(new JSONObject().put("lg_MOUVEMENT_ID", m.getLgMOUVEMENTID()).put("str_TYPE", m.getStrTYPE())
                    .put("int_QTE", nz(m.getIntQTE())).put("int_STOCK_RAYON_AVANT", nz(m.getIntSTOCKRAYONAVANT()))
                    .put("int_STOCK_RESERVE_AVANT", nz(m.getIntSTOCKRESERVEAVANT()))
                    .put("int_STOCK_RAYON_APRES", nz(m.getIntSTOCKRAYONAPRES()))
                    .put("int_STOCK_RESERVE_APRES", nz(m.getIntSTOCKRESERVEAPRES()))
                    .put("str_USER", userLabel(m.getLgUSERID()))
                    .put("dt_CREATED", m.getDtCREATED() != null ? m.getDtCREATED().toString() : ""));
        }
        return new JSONObject().put("total", results.length()).put("results", results);
    }

    @Override
    public JSONObject allMouvements(String type, String dtStart, String dtEnd, String search, int start, int limit) {
        java.util.Date dStart = parseDate(dtStart);
        java.util.Date dEnd = parseDate(dtEnd);
        if (dEnd != null) {
            dEnd = new java.util.Date(dEnd.getTime() + 86399999L);
        }

        boolean hasType = type != null && !type.trim().isEmpty() && !"ALL".equalsIgnoreCase(type);
        boolean hasSearch = search != null && !search.trim().isEmpty();
        StringBuilder jpql = new StringBuilder("SELECT t FROM TMouvementReserve t WHERE 1=1");
        if (hasType)
            jpql.append(" AND t.strTYPE = :type");
        // Recherche par produit : designation ou code CIP.
        if (hasSearch)
            jpql.append(" AND (t.lgFAMILLEID.strNAME LIKE :search OR t.lgFAMILLEID.intCIP LIKE :search)");
        if (dStart != null)
            jpql.append(" AND t.dtCREATED >= :dStart");
        if (dEnd != null)
            jpql.append(" AND t.dtCREATED <= :dEnd");
        jpql.append(" ORDER BY t.dtCREATED DESC");

        Query q = em.createQuery(jpql.toString());
        if (hasType)
            q.setParameter("type", type);
        if (hasSearch)
            q.setParameter("search", "%" + search.trim() + "%");
        if (dStart != null)
            q.setParameter("dStart", dStart, javax.persistence.TemporalType.TIMESTAMP);
        if (dEnd != null)
            q.setParameter("dEnd", dEnd, javax.persistence.TemporalType.TIMESTAMP);
        if (limit > 0) {
            q.setFirstResult(start);
            q.setMaxResults(limit);
        }

        @SuppressWarnings("unchecked")
        List<TMouvementReserve> list = q.getResultList();
        JSONArray results = new JSONArray();
        for (TMouvementReserve m : list) {
            String name = "";
            String cip = "";
            try {
                name = m.getLgFAMILLEID() != null ? m.getLgFAMILLEID().getStrNAME() : "";
                cip = m.getLgFAMILLEID() != null && m.getLgFAMILLEID().getIntCIP() != null
                        ? m.getLgFAMILLEID().getIntCIP() : "";
            } catch (Exception e) {
            }
            results.put(new JSONObject().put("lg_MOUVEMENT_ID", m.getLgMOUVEMENTID()).put("str_NAME", name)
                    .put("int_CIP", cip).put("str_TYPE", m.getStrTYPE()).put("int_QTE", nz(m.getIntQTE()))
                    .put("int_STOCK_RAYON_AVANT", nz(m.getIntSTOCKRAYONAVANT()))
                    .put("int_STOCK_RESERVE_AVANT", nz(m.getIntSTOCKRESERVEAVANT()))
                    .put("int_STOCK_RAYON_APRES", nz(m.getIntSTOCKRAYONAPRES()))
                    .put("int_STOCK_RESERVE_APRES", nz(m.getIntSTOCKRESERVEAPRES()))
                    .put("str_USER", userLabel(m.getLgUSERID()))
                    .put("dt_CREATED", m.getDtCREATED() != null ? m.getDtCREATED().toString() : ""));
        }
        return new JSONObject().put("total", results.length()).put("results", results);
    }

    @Override
    public JSONObject createInventaire(TUser user, String search, String type) {
        // Recupere tous les IDs affiches dans l'onglet (sans pagination)
        JSONObject listing = listArticles(user, search, type, 0, 0);
        JSONArray arr = listing.optJSONArray("results");
        java.util.Set<String> ids = new java.util.HashSet<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                String id = arr.getJSONObject(i).optString("lg_FAMILLE_ID", null);
                if (id != null && !id.isEmpty()) {
                    ids.add(id);
                }
            }
        }
        if (ids.isEmpty()) {
            return new JSONObject().put("count", 0).put("message", "Aucun produit a inventorier.");
        }
        String title = buildInventaireName(type);
        JSONObject cr = inventaireService.createReserveInventaireDetaille(ids, title, title);
        return cr.put("message", title);
    }

    @Override
    public JSONObject createInventaireFromSelection(TUser user, java.util.Set<String> ids, String commentaire) {
        return createInventaireFromSelection(user, ids, commentaire, null);
    }

    @Override
    public JSONObject createInventaireFromSelection(TUser user, java.util.Set<String> ids, String commentaire,
            String titre) {
        if (ids == null || ids.isEmpty()) {
            return new JSONObject().put("count", 0).put("success", false).put("message", "Aucun produit selectionne.")
                    .put("msg", "Aucun produit sélectionné.");
        }
        String title = (titre != null && !titre.trim().isEmpty()) ? titre.trim() : buildInventaireName();
        String description = (commentaire != null && !commentaire.trim().isEmpty()) ? commentaire.trim() : title;
        JSONObject cr = inventaireService.createReserveInventaireDetaille(ids, title, description);
        int inventories = cr.optInt("count", 0);
        // Le compte rendu ne portait ni « success » ni « msg » : les ecrans qui les lisaient
        // annoncaient donc un echec A CHAQUE FOIS, y compris quand l'inventaire venait d'etre cree.
        // Les deux cles sont ajoutees ; « message » reste en place pour les appelants existants.
        return cr.put("message", title).put("success", inventories > 0).put("msg",
                inventories > 0 ? "Inventaire créé : " + inventories + " produit(s) en compte."
                        : "Aucun produit n'a pu être inventorié.");
    }

    /**
     * Nom de l'inventaire reserve : {@code Inventaire reserve-<PORTEE> ddMMyyyy-HHmmssS}.
     *
     * <p>
     * La portee reprend le filtre de l'ecran au moment de la creation : RAYON, RESERVE, ou TOUS quand aucun filtre
     * n'est pose. Elle est indispensable pour relire la liste des inventaires : deux inventaires crees le meme jour ne
     * se distinguent autrement que par l'heure.
     *
     * <p>
     * L'horodatage descend a la milliseconde : deux inventaires lances dans la meme seconde restent distincts.
     */
    private String buildInventaireName(String type) {
        Date maintenant = new Date();
        String jour = new java.text.SimpleDateFormat("ddMMyyyy").format(maintenant);
        String heure = new java.text.SimpleDateFormat("HHmmssS").format(maintenant);
        return "Inventaire reserve-" + porteeInventaire(type) + " " + jour + "-" + heure;
    }

    private String buildInventaireName() {
        return buildInventaireName(null);
    }

    /** Libelle de portee affiche dans le nom : le filtre de l'ecran, ou TOUS a defaut. */
    private String porteeInventaire(String type) {
        if (type == null || type.trim().isEmpty() || "ALL".equalsIgnoreCase(type.trim())) {
            return "TOUS";
        }
        return type.trim().toUpperCase();
    }

    // ----------------------------------------------------------------- HELPERS

    private JSONObject buildArticleJson(TFamille f, String empl, boolean withSuggestion) {
        // Chemin unitaire : deux requetes de stock pour ce seul produit. Reserve aux appels isoles ;
        // les listes passent par la surcharge ci-dessous, qui recoit les stocks deja charges en lot.
        return buildArticleJson(f, nz(getNumberAvailable(f.getLgFAMILLEID(), empl)),
                nz(getTypeStockNumber(TYPE_STOCK_RESERVE, f.getLgFAMILLEID(), empl)), withSuggestion);
    }

    /**
     * Variante recevant les stocks DEJA CONNUS.
     *
     * <p>
     * C'est ce qui permet aux listes de ne plus interroger la base produit par produit : les stocks de toute la page
     * sont ramenes en une seule requete, puis distribues ici. Le contenu produit est rigoureusement identique a celui
     * de la version unitaire.
     */
    private JSONObject buildArticleJson(TFamille f, int stockRayon, int stockReserve, boolean withSuggestion) {
        JSONObject json = new JSONObject();
        json.put("lg_FAMILLE_ID", f.getLgFAMILLEID());
        json.put("int_CIP", f.getIntCIP());
        json.put("str_NAME", f.getStrNAME());
        json.put("str_DESCRIPTION", f.getStrDESCRIPTION());
        json.put("lg_ZONE_GEO_ID", zoneLibelle(f));
        json.put(CODE_GEO_RESERVE, codeGeoReserve(f.getStrCODEGEOARTICLERESERVE()));
        json.put("int_STOCK_RAYON", stockRayon);
        json.put("int_STOCK_RESERVE", stockReserve);
        json.put("int_SEUIL_RESERVE", nz(f.getIntSEUILRESERVE()));
        json.put("int_SEUIL_MINI_RAYON", f.getIntSEUILMINIRAYON() != null ? f.getIntSEUILMINIRAYON() : JSONObject.NULL);
        json.put("int_PAF", nz(f.getIntPAF())); // prix d'achat
        json.put("int_PRICE", nz(f.getIntPRICE())); // prix de vente
        json.put("bool_RESERVE", f.getBoolRESERVE());

        if (withSuggestion) {
            int suggestion = calculerSuggestion(f, stockRayon, stockReserve);
            json.put("int_QTE_SUGGEREE", suggestion);
            json.put("int_SEUIL_DYNAMIQUE", calculerSeuilDynamique(f));
        }
        return json;
    }

    /**
     * Quantite suggeree a monter de la reserve vers le rayon.
     *
     * <pre>
     * seuil_dynamique = max(seuil_manuel, nb_ventes * coef_securite * delai/...)
     * manque_rayon    = max(0, seuil_dynamique - stock_rayon)
     * suggestion      = min(manque_rayon, stock_reserve)
     * </pre>
     */
    private int calculerSuggestion(TFamille f, int stockRayon, int stockReserve) {
        int seuilDynamique = calculerSeuilDynamique(f);
        int manqueRayon = Math.max(0, seuilDynamique - stockRayon);
        return Math.min(manqueRayon, stockReserve);
    }

    private int calculerSeuilDynamique(TFamille f) {
        int seuilManuel = nz(f.getIntSEUILRESERVE());
        int nbVentes = nz(f.getIntNOMBREVENTES());
        int coef = DEFAULT_COEF_SECURITY;
        int delai = DEFAULT_DELAI_REAPPRO;
        TGrossiste grossiste = f.getLgGROSSISTEID();
        if (grossiste != null) {
            if (grossiste.getIntCOEFSECURITY() != null && grossiste.getIntCOEFSECURITY() > 0) {
                coef = grossiste.getIntCOEFSECURITY();
            }
            if (grossiste.getIntDELAIREAPPROVISIONNEMENT() != null && grossiste.getIntDELAIREAPPROVISIONNEMENT() > 0) {
                delai = grossiste.getIntDELAIREAPPROVISIONNEMENT();
            }
        }
        // estimation simple basee sur intNOMBREVENTES (fenetre depuis le dernier reassort)
        int seuilVentes = nbVentes * coef;
        return Math.max(seuilManuel, seuilVentes);
    }

    /** @return l'identifiant du mouvement cree, pour que l'appelant puisse s'y rattacher. */
    private String recordMouvement(TFamille famille, TUser user, TEmplacement emplacement, String type, int qte,
            int rayonAvant, int reserveAvant, int rayonApres, int reserveApres) {
        TMouvementReserve m = new TMouvementReserve();
        m.setLgMOUVEMENTID(UUID.randomUUID().toString());
        m.setLgFAMILLEID(famille);
        m.setLgUSERID(user);
        m.setLgEMPLACEMENTID(emplacement);
        m.setStrTYPE(type);
        m.setIntQTE(qte);
        m.setIntSTOCKRAYONAVANT(rayonAvant);
        m.setIntSTOCKRESERVEAVANT(reserveAvant);
        m.setIntSTOCKRAYONAPRES(rayonApres);
        m.setIntSTOCKRESERVEAPRES(reserveApres);
        m.setDtCREATED(new Date());
        em.persist(m);
        return m.getLgMOUVEMENTID();
    }

    private TFamilleStock findFamilleStock(String familleId, String empl) {
        try {
            Query q = em.createQuery("SELECT t FROM TFamilleStock t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1 "
                    + "AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT = 'enable'");
            q.setParameter(1, familleId);
            q.setParameter(2, empl);
            q.setMaxResults(1);
            return (TFamilleStock) q.getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    private TTypeStockFamille findTypeStock(String typeStockId, String familleId, String empl) {
        try {
            Query q = em.createQuery("SELECT t FROM TTypeStockFamille t WHERE t.lgTYPESTOCKID.lgTYPESTOCKID = ?1 "
                    + "AND t.lgFAMILLEID.lgFAMILLEID = ?2 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?3");
            q.setParameter(1, typeStockId);
            q.setParameter(2, familleId);
            q.setParameter(3, empl);
            q.setMaxResults(1);
            return (TTypeStockFamille) q.getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Identique a {@link #findTypeStock} mais pose un VERROU EXCLUSIF sur la ligne (SELECT ... FOR UPDATE). Tout autre
     * traitement voulant modifier cette meme ligne attend la fin de la transaction courante : la sequence
     * lecture-du-disponible puis ecriture devient atomique.
     *
     * <p>
     * Les exceptions de verrou sont volontairement PROPAGEES (elles ne doivent pas etre confondues avec une
     * configuration de stock absente) : {@link #doMove} les traduit en conflit de concurrence.
     */
    private TTypeStockFamille findTypeStockForUpdate(String typeStockId, String familleId, String empl) {
        Query q = em.createQuery("SELECT t FROM TTypeStockFamille t WHERE t.lgTYPESTOCKID.lgTYPESTOCKID = ?1 "
                + "AND t.lgFAMILLEID.lgFAMILLEID = ?2 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?3");
        q.setParameter(1, typeStockId);
        q.setParameter(2, familleId);
        q.setParameter(3, empl);
        q.setMaxResults(1);
        q.setLockMode(LockModeType.PESSIMISTIC_WRITE);
        q.setHint(LOCK_TIMEOUT_HINT, LOCK_TIMEOUT_MS);
        try {
            return (TTypeStockFamille) q.getSingleResult();
        } catch (javax.persistence.NoResultException | javax.persistence.NonUniqueResultException e) {
            // Absence de ligne de stock reserve : c'est un probleme de configuration, pas un conflit.
            return null;
        }
    }

    private Integer getNumberAvailable(String familleId, String empl) {
        try {
            Query q = em.createNativeQuery(
                    "SELECT t.int_NUMBER_AVAILABLE FROM t_famille_stock t WHERE t.lg_FAMILLE_ID = ?1 "
                            + "AND t.lg_EMPLACEMENT_ID = ?2 AND t.str_STATUT = 'enable'");
            q.setParameter(1, familleId);
            q.setParameter(2, empl);
            q.setMaxResults(1);
            Object result = q.getSingleResult();
            return result != null ? ((Number) result).intValue() : null;
        } catch (Exception e) {
            return null;
        }
    }

    private Integer getTypeStockNumber(String typeStockId, String familleId, String empl) {
        try {
            Query q = em
                    .createNativeQuery("SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_TYPE_STOCK_ID = ?1 "
                            + "AND t.lg_FAMILLE_ID = ?2 AND t.lg_EMPLACEMENT_ID = ?3");
            q.setParameter(1, typeStockId);
            q.setParameter(2, familleId);
            q.setParameter(3, empl);
            q.setMaxResults(1);
            Object result = q.getSingleResult();
            return result != null ? ((Number) result).intValue() : null;
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Demande 74 des applications (29/11) : emplacement du produit dans la RESERVE (fiche article,
     * {@code t_famille.str_CODE_GEO_ARTICLE_RESERVE}, V6.9.78), a cote de la zone du rayon ({@code lg_ZONE_GEO_ID}),
     * pour afficher les deux bouts du mouvement (« Reserve : R-03 -> Rayon : A12 »). Vide si la fiche ne le porte pas.
     */
    public static final String CODE_GEO_RESERVE = "str_CODE_GEO_ARTICLE_RESERVE";

    static String codeGeoReserve(String valeur) {
        return valeur == null ? "" : valeur.trim();
    }

    static String zoneLibelle(TFamille f) {
        try {
            return f.getLgZONEGEOID() != null ? f.getLgZONEGEOID().getStrLIBELLEE() : "";
        } catch (Exception e) {
            return "";
        }
    }

    private static int nz(Integer value) {
        return value != null ? value : 0;
    }

    /**
     * Libelle lisible de l'utilisateur : "Prenom Nom", a defaut le login, a defaut l'identifiant technique.
     */
    private static String userLabel(TUser user) {
        if (user == null) {
            return "";
        }
        String first = user.getStrFIRSTNAME();
        String last = user.getStrLASTNAME();
        StringBuilder sb = new StringBuilder();
        if (first != null && !first.trim().isEmpty()) {
            sb.append(first.trim());
        }
        if (last != null && !last.trim().isEmpty()) {
            if (sb.length() > 0) {
                sb.append(' ');
            }
            sb.append(last.trim());
        }
        if (sb.length() > 0) {
            return sb.toString();
        }
        if (user.getStrLOGIN() != null && !user.getStrLOGIN().trim().isEmpty()) {
            return user.getStrLOGIN();
        }
        return user.getLgUSERID();
    }

    /**
     * Echec avec un code exploitable par l'interface (compte rendu detaille). Le champ {@code message} reste present et
     * inchange dans sa forme : les ecrans existants continuent de fonctionner sans modification.
     */
    private static JSONObject fail(String code, String message) {
        return new JSONObject().put("success", false).put("code", code).put("message", message);
    }

    // ---------------------------------------------- IMPORT DU PANIER DE REAPPRO

    @Override
    public JSONObject importLignesReappro(TUser user, String categorie, String fileName, java.io.InputStream contenu) {
        boolean versReserve = !"RAYON".equalsIgnoreCase(categorie);
        String empl = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String libelleStock = versReserve ? "stock rayon" : "stock réserve";
        JSONArray rejets = new JSONArray();
        JSONArray ajustements = new JSONArray();
        try {
            List<Object[]> lignesFichier = lireLignesFichier(fileName, contenu);
            if (lignesFichier.isEmpty()) {
                return fail("FICHIER_VIDE", "Le fichier ne contient aucune ligne exploitable.");
            }

            // Resolution en bloc : tous les CIP du fichier en une requete, articles eligibles
            // (suivis en reserve pour l'emplacement) et articles connus mais non eligibles.
            java.util.Set<String> cips = new java.util.LinkedHashSet<>();
            for (Object[] l : lignesFichier) {
                if (l[1] != null && !((String) l[1]).isEmpty()) {
                    cips.add((String) l[1]);
                }
            }
            java.util.Map<String, String> familleParCip = resoudreCips(cips, empl, true);
            java.util.Map<String, String> familleConnueParCip = resoudreCips(cips, empl, false);

            List<String> ids = new ArrayList<>(new java.util.LinkedHashSet<>(familleParCip.values()));
            java.util.Map<String, TFamille> produits = chargerFamilles(ids);
            java.util.Map<String, int[]> stocks = chargerStocks(ids, empl);

            // Cumul des quantites par article (un meme CIP peut apparaitre plusieurs fois)
            java.util.Map<String, Integer> quantites = new java.util.LinkedHashMap<>();
            java.util.Map<String, List<Integer>> lignesParFamille = new java.util.LinkedHashMap<>();

            for (Object[] l : lignesFichier) {
                int numLigne = (Integer) l[0];
                String cip = (String) l[1];
                String qteBrute = (String) l[2];
                if (cip == null || cip.isEmpty()) {
                    rejets.put(new JSONObject().put("ligne", numLigne).put("cip", "").put("quantite", qteBrute)
                            .put("designation", "").put("stock", "").put("motif", "Ligne illisible : CIP absent"));
                    continue;
                }
                int qte;
                try {
                    qte = (int) Double.parseDouble(qteBrute.replace(",", ".").trim());
                } catch (Exception e) {
                    rejets.put(new JSONObject().put("ligne", numLigne).put("cip", cip).put("quantite", qteBrute)
                            .put("designation", "").put("stock", "").put("motif", "Quantité invalide"));
                    continue;
                }
                if (qte <= 0) {
                    rejets.put(new JSONObject().put("ligne", numLigne).put("cip", cip).put("quantite", qteBrute)
                            .put("designation", "").put("stock", "")
                            .put("motif", "Quantité invalide (doit être supérieure à zéro)"));
                    continue;
                }
                String familleId = familleParCip.get(cip);
                if (familleId == null) {
                    boolean connu = familleConnueParCip.containsKey(cip);
                    rejets.put(new JSONObject().put("ligne", numLigne).put("cip", cip).put("quantite", qteBrute)
                            .put("designation", "").put("stock", "")
                            .put("motif", connu ? "Article non suivi en réserve" : "CIP inconnu"));
                    continue;
                }
                quantites.merge(familleId, qte, Integer::sum);
                lignesParFamille.computeIfAbsent(familleId, k -> new ArrayList<>()).add(numLigne);
            }

            // Plafonnement au stock disponible du sens demande, rejet si epuise
            JSONArray lignes = new JSONArray();
            for (java.util.Map.Entry<String, Integer> e : quantites.entrySet()) {
                String familleId = e.getKey();
                TFamille f = produits.get(familleId);
                int[] st = stocks.get(familleId);
                int dispo = (st == null) ? 0 : (versReserve ? st[0] : st[1]);
                String cip = (f == null) ? "" : f.getIntCIP();
                String nom = (f == null) ? "" : f.getStrNAME();
                String numLignes = lignesParFamille.get(familleId).toString().replaceAll("[\\[\\]]", "");
                if (f == null) {
                    continue;
                }
                if (dispo <= 0) {
                    // motif : version ecran (nom inclus). motifCourt : version impression/export
                    // ou la designation a sa propre colonne. ecart = stock disponible - qte lue.
                    String motifCourtEpuise = versReserve ? "Stock rayon épuisé" : "Stock réserve épuisé";
                    rejets.put(new JSONObject().put("ligne", numLignes).put("cip", cip)
                            .put("quantite", String.valueOf(e.getValue())).put("designation", nom)
                            .put("stock", String.valueOf(dispo)).put("ecart", String.valueOf(dispo - e.getValue()))
                            .put("motifCourt", motifCourtEpuise).put("motif", motifCourtEpuise + " — " + nom));
                    continue;
                }
                int qte = e.getValue();
                if (qte > dispo) {
                    String motifCourtAjuste = "Quantité ramenée de " + qte + " à " + dispo + " (" + libelleStock
                            + " disponible)";
                    ajustements.put(new JSONObject().put("ligne", numLignes).put("cip", cip)
                            .put("quantite", String.valueOf(qte)).put("designation", nom)
                            .put("stock", String.valueOf(dispo)).put("ecart", String.valueOf(dispo - qte))
                            .put("motifCourt", motifCourtAjuste).put("motif", motifCourtAjuste + " — " + nom));
                    qte = dispo;
                }
                lignes.put(new JSONObject().put("lg_FAMILLE_ID", familleId).put("str_NAME", nom).put("int_CIP", cip)
                        .put("int_QTE", qte).put("available", dispo));
            }

            LOG.log(Level.INFO, "importLignesReappro categorie={0} fichier={1} lignes={2} rejets={3} user={4}",
                    new Object[] { categorie, fileName, lignes.length(), rejets.length(), user.getLgUSERID() });
            return new JSONObject().put("success", true).put("lignes", lignes).put("rejets", rejets)
                    .put("ajustements", ajustements).put("totalFichier", lignesFichier.size());
        } catch (Exception ex) {
            LOG.log(Level.SEVERE, "importLignesReappro fichier=" + fileName, ex);
            return fail("IMPORT_ECHEC",
                    "Lecture du fichier impossible. Formats acceptés : CSV (CIP;QUANTITE), XLS ou XLSX.");
        }
    }

    /**
     * Articles correspondant aux CIP (ou EAN13) fournis. Avec {@code eligiblesSeulement}, seuls les articles suivis en
     * reserve pour l'emplacement sont retenus : c'est la meme regle d'eligibilite que la recherche de la fenetre de
     * reappro manuel.
     */
    private java.util.Map<String, String> resoudreCips(java.util.Collection<String> cips, String empl,
            boolean eligiblesSeulement) {
        java.util.Map<String, String> out = new java.util.LinkedHashMap<>();
        if (cips.isEmpty()) {
            return out;
        }
        List<String> liste = new ArrayList<>(cips);
        StringBuilder in = new StringBuilder();
        for (int i = 0; i < liste.size(); i++) {
            in.append(i == 0 ? "?" : ",?").append(i + 2);
        }
        String sql;
        if (eligiblesSeulement) {
            sql = "SELECT f.int_CIP, f.int_EAN13, f.lg_FAMILLE_ID FROM t_type_stock_famille tsf "
                    + "JOIN t_famille f ON f.lg_FAMILLE_ID = tsf.lg_FAMILLE_ID " + "WHERE tsf.lg_TYPE_STOCK_ID = '"
                    + TYPE_STOCK_RESERVE + "' AND tsf.lg_EMPLACEMENT_ID = ?1 AND tsf.str_STATUT = 'enable' "
                    + "AND f.bool_RESERVE = 1 AND (f.int_CIP IN (" + in + ") OR f.int_EAN13 IN (" + in + "))";
        } else {
            sql = "SELECT f.int_CIP, f.int_EAN13, f.lg_FAMILLE_ID FROM t_famille f "
                    + "WHERE '' <> ?1 AND (f.int_CIP IN (" + in + ") OR f.int_EAN13 IN (" + in + "))";
        }
        Query q = em.createNativeQuery(sql);
        q.setParameter(1, empl);
        for (int i = 0; i < liste.size(); i++) {
            q.setParameter(i + 2, liste.get(i));
        }
        @SuppressWarnings("unchecked")
        List<Object[]> rows = q.getResultList();
        for (Object[] r : rows) {
            String familleId = String.valueOf(r[2]);
            if (r[0] != null) {
                out.putIfAbsent(String.valueOf(r[0]), familleId);
            }
            if (r[1] != null) {
                out.putIfAbsent(String.valueOf(r[1]), familleId);
            }
        }
        return out;
    }

    /**
     * Lignes exploitables du fichier : tableaux {numero de ligne, CIP, quantite brute}. CSV (separateur ; , ou
     * tabulation) et Excel (.xls/.xlsx, deux premieres colonnes de la premiere feuille) sont acceptes ; une eventuelle
     * ligne d'en-tete est ignoree.
     */
    private List<Object[]> lireLignesFichier(String fileName, java.io.InputStream contenu) throws java.io.IOException {
        List<Object[]> out = new ArrayList<>();
        String nom = fileName == null ? "" : fileName.toLowerCase();
        if (nom.endsWith(".xls") || nom.endsWith(".xlsx")) {
            try (org.apache.poi.ss.usermodel.Workbook wb = org.apache.poi.ss.usermodel.WorkbookFactory
                    .create(contenu)) {
                org.apache.poi.ss.usermodel.Sheet sheet = wb.getSheetAt(0);
                for (org.apache.poi.ss.usermodel.Row row : sheet) {
                    String cip = celluleTexte(row.getCell(0));
                    String qte = celluleTexte(row.getCell(1));
                    if (cip.isEmpty() && qte.isEmpty()) {
                        continue;
                    }
                    out.add(new Object[] { row.getRowNum() + 1, cip, qte });
                }
            }
        } else {
            try (java.io.BufferedReader lecteur = new java.io.BufferedReader(
                    new java.io.InputStreamReader(contenu, java.nio.charset.StandardCharsets.UTF_8))) {
                String ligne;
                int num = 0;
                while ((ligne = lecteur.readLine()) != null) {
                    num++;
                    if (ligne.trim().isEmpty()) {
                        continue;
                    }
                    String[] cols = ligne.split("[;,\\t]");
                    String cip = cols.length > 0 ? cols[0].replace("\"", "").trim() : "";
                    String qte = cols.length > 1 ? cols[1].replace("\"", "").trim() : "";
                    out.add(new Object[] { num, cip, qte });
                }
            }
        }
        // Une ligne d'en-tete eventuelle (quantite non numerique en premiere ligne) est ignoree
        if (!out.isEmpty()) {
            String qte = (String) out.get(0)[2];
            try {
                Double.parseDouble(qte.replace(",", ".").trim());
            } catch (Exception e) {
                out.remove(0);
            }
        }
        return out;
    }

    /** Contenu d'une cellule Excel sous forme de texte, sans le .0 des nombres entiers. */
    private static String celluleTexte(org.apache.poi.ss.usermodel.Cell cell) {
        if (cell == null) {
            return "";
        }
        try {
            if (cell.getCellType() == org.apache.poi.ss.usermodel.CellType.NUMERIC) {
                double d = cell.getNumericCellValue();
                if (d == Math.floor(d)) {
                    return String.valueOf((long) d);
                }
                return String.valueOf(d);
            }
            return cell.toString().trim();
        } catch (Exception e) {
            return cell.toString().trim();
        }
    }
}
