package rest.service.impl;

import dal.TEmplacement;
import dal.TFamille;
import dal.TParameters;
import dal.TUser;
import dal.enumeration.TypeLog;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.Tuple;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.LogService;
import rest.service.SuggestionService;
import rest.service.suggestion.SousSeuilADecider;
import util.Constant;

/**
 * PRODUITS SOUS LEUR SEUIL, A DECIDER (09/12).
 *
 * <p>
 * Liste calculee a la demande (rien n'est stocke) des produits sous leur seuil qui ne sont dans aucune suggestion ni
 * commande en cours, avec la raison connue (retire d'une suggestion, suggestion ou commande supprimee, sinon derniere
 * vente). Trois decisions : remettre en suggestion (memes controles que la vente), reporter, ne plus suggerer.
 */
@Stateless
public class SousSeuilADeciderService {

    private static final Logger LOG = Logger.getLogger(SousSeuilADeciderService.class.getName());
    /** Au plus ce nombre de produits par action : une action reste courte, l'ecran ne coche qu'une page. */
    public static final int MAX_PAR_ACTION = 200;
    public static final int JOURS_REPORT_MAX = 365;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @EJB
    private SuggestionService suggestionService;

    @EJB
    private LogService logService;

    /**
     * 09/12 : qui a decide. Chaque decision ecrit une ligne au journal (ecran « Fichier Journal », type « Suggestions
     * de commande ») : l'utilisateur, la date, la decision et les produits. La liste complete des produits est dans le
     * detail de la ligne ; un incident de journal n'annule pas la decision.
     */
    private void journaliser(TUser user, List<String> ids, String decision) {
        if (ids.isEmpty()) {
            return;
        }
        @SuppressWarnings("unchecked")
        List<String> noms = em
                .createNativeQuery("SELECT CONCAT(f.str_NAME, ' (', f.int_CIP, ')') FROM t_famille f"
                        + " WHERE f.lg_FAMILLE_ID IN (:ids) ORDER BY f.str_NAME")
                .setParameter("ids", ids).getResultList();
        String produits = String.join(", ", noms);
        logService.journaliserSansRisque(user, "sous-seuil", "Sous seuil, à décider : " + ids.size() + " produit(s) "
                + decision + " : " + StringUtils.abbreviate(produits, 1700), TypeLog.SUGGESTION, "t_famille", produits);
    }

    private String option() {
        try {
            TParameters p = em.find(TParameters.class, Constant.KEY_OPTION_SUGGESTION);
            return p == null || p.getStrVALUE() == null ? "<=" : p.getStrVALUE().trim();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "option de suggestion illisible", e);
            return "<=";
        }
    }

    private static int entier(Object v) {
        return v == null ? 0 : ((Number) v).intValue();
    }

    /** Nombre de produits a decider, et parmi eux ceux qui se sont vendus depuis 30 jours. */
    public JSONObject compteur(String emplacementId) {
        Object[] r = (Object[]) em
                .createNativeQuery("SELECT COUNT(*), COALESCE(SUM(v.vendus > 0), 0)" + SousSeuilADecider.DE
                        + " LEFT JOIN " + SousSeuilADecider.VENTES_30_JOURS + " v ON v.famille = f.lg_FAMILLE_ID WHERE"
                        + SousSeuilADecider.conditions(option()))
                .setParameter("emplacement", emplacementId).getSingleResult();
        TParameters p = em.find(TParameters.class, SousSeuilADecider.CLE_JOURS_SANS_DOUBLON);
        return new JSONObject().put("success", true).put("total", entier(r[0])).put("vendus30", entier(r[1]))
                .put("joursSansDoublon", SousSeuilADecider.joursSansDoublon(p == null ? null : p.getStrVALUE()));
    }

    /** Seulement le nombre de produits vendus depuis 30 jours (alerte du pilotage). */
    public int vendusSousSeuil(String emplacementId) {
        return compteur(emplacementId).getInt("vendus30");
    }

    /**
     * Une page de la liste, les plus vendus d'abord.
     *
     * @param vendusSeuls
     *            ne garder que les produits vendus depuis 30 jours
     */
    public JSONObject lister(TEmplacement emplacement, String recherche, boolean vendusSeuls, String raison, int debut,
            int limite) {
        String emplacementId = emplacement.getLgEMPLACEMENTID();
        String option = option();
        boolean cherche = StringUtils.isNotBlank(recherche);
        boolean parRaison = StringUtils.isNotBlank(raison);
        String source = source(option, cherche, vendusSeuls);
        /* le nombre par raison sert au filtre ; le total de la liste en est la somme (ou la raison choisie) */
        Query compte = em
                .createNativeQuery("SELECT t.raison, COUNT(*) FROM (SELECT " + SousSeuilADecider.RAISON + " AS raison"
                        + source + ") t GROUP BY t.raison ORDER BY COUNT(*) DESC, t.raison")
                .setParameter("emplacement", emplacementId);
        Query page = em.createNativeQuery("SELECT f.lg_FAMILLE_ID AS id, f.int_CIP AS cip, f.str_NAME AS nom,"
                + " g.str_LIBELLE AS grossiste, " + SousSeuilADecider.STOCK_COMPARE + " AS stock,"
                + " f.int_SEUIL_MIN AS seuil, COALESCE(v.vendus, 0) AS vendus,"
                + " (SELECT DATE_FORMAT(MAX(x.dt_CREATED), '%d/%m/%Y') FROM t_preenregistrement_detail x"
                + "   WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID) AS derniereVente,"
                + " (SELECT MAX(x.dt_CREATED) FROM t_preenregistrement_detail x"
                + "   WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID) AS dateVente" + source + (parRaison ? FILTRE_RAISON : "")
                + " ORDER BY COALESCE(v.vendus, 0) DESC, f.str_NAME, f.lg_FAMILLE_ID", Tuple.class)
                .setParameter("emplacement", emplacementId).setFirstResult(Math.max(0, debut))
                .setMaxResults(limite <= 0 || limite > MAX_PAR_ACTION ? 50 : limite);
        if (cherche) {
            String q = "%" + recherche.trim() + "%";
            compte.setParameter("q", q);
            page.setParameter("q", q);
        }
        if (parRaison) {
            page.setParameter("raison", raison.trim());
        }
        int total = 0;
        JSONArray raisons = new JSONArray();
        for (Object o : compte.getResultList()) {
            Object[] c = (Object[]) o;
            raisons.put(new JSONObject().put("raison", String.valueOf(c[0])).put("produits", entier(c[1])));
            if (!parRaison || raison.trim().equals(c[0])) {
                total += entier(c[1]);
            }
        }
        @SuppressWarnings("unchecked")
        List<Tuple> lignes = page.getResultList();
        List<String> ids = new ArrayList<>();
        for (Tuple t : lignes) {
            ids.add(t.get("id", String.class));
        }
        Map<String, Tuple> retraits = derniersRetraits(ids);
        JSONArray data = new JSONArray();
        for (Tuple t : lignes) {
            String id = t.get("id", String.class);
            JSONObject l = new JSONObject().put("id", id).put("cip", String.valueOf(t.get("cip")))
                    .put("nom", t.get("nom")).put("grossiste", StringUtils.defaultString((String) t.get("grossiste")))
                    .put("stock", entier(t.get("stock"))).put("seuil", entier(t.get("seuil")))
                    .put("vendus30", entier(t.get("vendus")))
                    .put("derniereVente", StringUtils.defaultString((String) t.get("derniereVente")));
            int quantite = 0;
            try {
                quantite = suggestionService.quantiteProposee(id, emplacement);
            } catch (Exception e) {
                LOG.log(Level.WARNING, "quantite proposee " + id, e);
            }
            l.put("quantite", quantite);
            /*
             * un retrait ne vaut raison que s'il est posterieur a la derniere vente : sinon la vente aurait resuggere
             */
            Tuple r = retraits.get(id);
            java.util.Date vente = (java.util.Date) t.get("dateVente");
            if (r != null && (vente == null || !((java.util.Date) r.get("quand")).before(vente))) {
                l.put("motif", r.get("motif")).put("motifDate", r.get("date")).put("motifPar",
                        StringUtils.defaultString((String) r.get("utilisateur")));
            } else {
                l.put("motif", t.get("grossiste") == null ? "SANS_GROSSISTE" : "JAMAIS_SUGGERE").put("motifDate", "")
                        .put("motifPar", "");
            }
            data.put(l);
        }
        return new JSONObject().put("success", true).put("total", total).put("data", data).put("raisons", raisons)
                .put("option", option);
    }

    private static final String FILTRE_RAISON = " AND " + SousSeuilADecider.RAISON + " = :raison";

    /**
     * Source de la liste, de ses comptes et de « tout cocher » : la meme, pour ne jamais agir sur d'autres produits.
     */
    private static String source(String option, boolean cherche, boolean vendusSeuls) {
        return SousSeuilADecider.DE + " LEFT JOIN " + SousSeuilADecider.VENTES_30_JOURS
                + " v ON v.famille = f.lg_FAMILLE_ID LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID"
                + " WHERE" + SousSeuilADecider.conditions(option)
                + (cherche ? " AND (f.int_CIP LIKE :q OR f.str_NAME LIKE :q)" : "")
                + (vendusSeuls ? " AND v.vendus > 0" : "");
    }

    /** Tous les produits de la liste filtree, dans son ordre : la case de l'en-tete coche toutes les pages (28/12). */
    public JSONObject produits(String emplacementId, String recherche, boolean vendusSeuls, String raison) {
        boolean cherche = StringUtils.isNotBlank(recherche);
        boolean parRaison = StringUtils.isNotBlank(raison);
        Query q = em
                .createNativeQuery("SELECT f.lg_FAMILLE_ID" + source(option(), cherche, vendusSeuls)
                        + (parRaison ? FILTRE_RAISON : "")
                        + " ORDER BY COALESCE(v.vendus, 0) DESC, f.str_NAME, f.lg_FAMILLE_ID")
                .setParameter("emplacement", emplacementId);
        if (cherche) {
            q.setParameter("q", "%" + recherche.trim() + "%");
        }
        if (parRaison) {
            q.setParameter("raison", raison.trim());
        }
        return new JSONObject().put("success", true).put("ids", new JSONArray(q.getResultList()));
    }

    /**
     * Plan du 11/12, point 1 (tableau de bord du charge de commande) : produits de la liste « sous seuil, a decider »
     * dont la raison est un retrait de la suggestion (ligne retiree ou suggestion / commande supprimee, non ramenee),
     * avec la regle de {@link #lister} : le retrait compte s'il n'est pas anterieur a la derniere vente. Les plus
     * vendus d'abord ; {@code limite} lignes au plus (le total est toujours complet).
     */
    public JSONObject retiresDeLaSuggestion(String emplacementId, int limite) {
        String source = SousSeuilADecider.DE + " LEFT JOIN " + SousSeuilADecider.VENTES_30_JOURS
                + " v ON v.famille = f.lg_FAMILLE_ID WHERE" + SousSeuilADecider.conditions(option())
                + " AND EXISTS (SELECT 1 FROM t_suggestion_ligne_retiree r WHERE r.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                + " AND r.dt_RAMENE IS NULL AND r.dt_RETRAIT >= COALESCE((SELECT MAX(x.dt_CREATED)"
                + " FROM t_preenregistrement_detail x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID), '1000-01-01'))";
        Object[] t = (Object[]) em.createNativeQuery("SELECT COUNT(*), COALESCE(SUM(v.vendus > 0), 0)" + source)
                .setParameter("emplacement", emplacementId).getSingleResult();
        @SuppressWarnings("unchecked")
        List<Tuple> lignes = em
                .createNativeQuery("SELECT f.lg_FAMILLE_ID AS id, f.int_CIP AS cip, f.str_NAME AS nom, "
                        + SousSeuilADecider.STOCK_COMPARE + " AS stock, f.int_SEUIL_MIN AS seuil,"
                        + " COALESCE(v.vendus, 0) AS vendus" + source
                        + " ORDER BY COALESCE(v.vendus, 0) DESC, f.str_NAME, f.lg_FAMILLE_ID", Tuple.class)
                .setParameter("emplacement", emplacementId)
                .setMaxResults(limite <= 0 || limite > MAX_PAR_ACTION ? 10 : limite).getResultList();
        List<String> ids = new ArrayList<>();
        for (Tuple l : lignes) {
            ids.add(l.get("id", String.class));
        }
        Map<String, Tuple> retraits = derniersRetraits(ids);
        JSONArray data = new JSONArray();
        for (Tuple l : lignes) {
            String id = l.get("id", String.class);
            Tuple r = retraits.get(id);
            data.put(new JSONObject().put("id", id).put("cip", String.valueOf(l.get("cip"))).put("nom", l.get("nom"))
                    .put("stock", entier(l.get("stock"))).put("seuil", entier(l.get("seuil")))
                    .put("vendus30", entier(l.get("vendus")))
                    .put("motif", r == null ? "" : String.valueOf(r.get("motif")))
                    .put("motifDate", r == null ? "" : String.valueOf(r.get("date")))
                    .put("motifPar", r == null ? "" : StringUtils.defaultString((String) r.get("utilisateur"))));
        }
        return new JSONObject().put("success", true).put("total", entier(t[0])).put("vendus30", entier(t[1]))
                .put("data", data);
    }

    /** Dernier retrait non ramene de chaque produit de la page (une requete pour la page). */
    private Map<String, Tuple> derniersRetraits(List<String> ids) {
        Map<String, Tuple> r = new HashMap<>();
        if (ids.isEmpty()) {
            return r;
        }
        @SuppressWarnings("unchecked")
        List<Tuple> lignes = em.createNativeQuery("SELECT r.lg_FAMILLE_ID AS famille, r.str_MOTIF AS motif,"
                + " r.dt_RETRAIT AS quand, DATE_FORMAT(r.dt_RETRAIT, '%d/%m/%Y %H:%i') AS date,"
                + " TRIM(CONCAT(COALESCE(u.str_FIRST_NAME, ''), ' ', COALESCE(u.str_LAST_NAME, ''))) AS utilisateur"
                + " FROM t_suggestion_ligne_retiree r LEFT JOIN t_user u ON u.lg_USER_ID = r.lg_USER_ID"
                + " WHERE r.lg_FAMILLE_ID IN (:ids) AND r.dt_RAMENE IS NULL ORDER BY r.dt_RETRAIT, r.lg_ID",
                Tuple.class).setParameter("ids", ids).getResultList();
        for (Tuple t : lignes) {
            r.put(t.get("famille", String.class), t); /* tri croissant : le dernier ecrase les precedents */
        }
        return r;
    }

    private static List<String> bornes(List<String> ids) {
        List<String> r = new ArrayList<>();
        if (ids != null) {
            for (String id : ids) {
                if (StringUtils.isNotBlank(id) && !r.contains(id) && r.size() < MAX_PAR_ACTION) {
                    r.add(id);
                }
            }
        }
        return r;
    }

    /**
     * 09/12 : une decision ne porte que sur un produit qui est dans la liste au moment ou elle arrive. Un produit
     * qu'une vente vient de resuggerer, ou un identifiant envoye hors de l'ecran, est ecarte : sa fiche, ses reports et
     * ses suggestions ne changent pas.
     */
    private List<String> encoreDansLaListe(List<String> ids, TUser user) {
        @SuppressWarnings("unchecked")
        List<String> r = em
                .createNativeQuery("SELECT f.lg_FAMILLE_ID" + SousSeuilADecider.DE + " WHERE"
                        + SousSeuilADecider.conditions(option()) + " AND f.lg_FAMILLE_ID IN (:ids)")
                .setParameter("emplacement", user.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).setParameter("ids", ids)
                .getResultList();
        List<String> garde = new ArrayList<>(ids);
        garde.retainAll(r);
        return garde;
    }

    private static JSONObject rien(int ecartes) {
        return new JSONObject().put("success", true).put("traites", 0).put("ajoutes", 0).put("refuses", 0)
                .put("ecartes", ecartes).put("destinations", new JSONArray());
    }

    /**
     * 28/12 (demande de l'officine) : les produits remis vont dans une NOUVELLE suggestion par grossiste, au statut «
     * Manuelle », reconnaissable a son commentaire. Avant, ils rejoignaient la suggestion automatique deja ouverte et
     * s'y melangeaient aux autres. Meme quantite que la suggestion automatique.
     *
     * <p>
     * Un produit sans grossiste n'est pas ajoute : il est compte dans « refuses ».
     *
     * @param suite
     *            suggestions creees par les envois precedents de la meme action (200 produits par envoi) : completees
     *            au lieu d'en creer d'autres
     */
    public JSONObject remettre(List<String> famillesIds, List<String> suite, TUser user) {
        List<String> soumis = bornes(famillesIds);
        if (soumis.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Aucun produit coché.");
        }
        /*
         * Deux postes qui remettent les memes produits : le second attend, puis ne les trouve plus dans la liste. Ce
         * verrou est la premiere lecture de la transaction, pour que les suivantes voient ce que le premier a ecrit.
         */
        em.createNativeQuery("SELECT str_KEY FROM t_parameters WHERE str_KEY = ?1 FOR UPDATE")
                .setParameter(1, Constant.KEY_OPTION_SUGGESTION).getResultList();
        List<String> ids = encoreDansLaListe(soumis, user);
        int ecartes = soumis.size() - ids.size();
        if (ids.isEmpty()) {
            return rien(ecartes);
        }
        Map<String, List<String>> crees = suggestionService.creerDepuisSousSeuil(ids, user.getLgEMPLACEMENTID(),
                DEBUT_COMMENTAIRE + new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(new java.util.Date()),
                suitesValides(suite));
        em.flush();
        List<String> remis = new ArrayList<>();
        crees.values().forEach(remis::addAll);
        journaliser(user, remis, "remis dans une nouvelle suggestion");
        em.createNativeQuery("DELETE FROM t_sous_seuil_report WHERE lg_FAMILLE_ID IN (:ids)").setParameter("ids", ids)
                .executeUpdate();
        JSONArray destinations = new JSONArray();
        if (!crees.isEmpty()) {
            @SuppressWarnings("unchecked")
            List<Tuple> ou = em
                    .createNativeQuery("SELECT so.lg_SUGGESTION_ORDER_ID AS id, so.str_REF AS ref,"
                            + " g.str_LIBELLE AS grossiste FROM t_suggestion_order so LEFT JOIN t_grossiste g"
                            + " ON g.lg_GROSSISTE_ID = so.lg_GROSSISTE_ID WHERE so.lg_SUGGESTION_ORDER_ID IN (:ids)"
                            + " ORDER BY g.str_LIBELLE", Tuple.class)
                    .setParameter("ids", crees.keySet()).getResultList();
            for (Tuple t : ou) {
                String id = t.get("id", String.class);
                destinations.put(new JSONObject().put("id", id)
                        .put("reference", StringUtils.defaultString((String) t.get("ref")))
                        .put("grossiste", StringUtils.defaultString((String) t.get("grossiste")))
                        .put("produits", crees.get(id).size()).put("nouvelle", true));
            }
        }
        return new JSONObject().put("success", true).put("traites", ids.size()).put("ajoutes", remis.size())
                .put("refuses", ids.size() - remis.size()).put("ecartes", ecartes).put("destinations", destinations);
    }

    private static final String DEBUT_COMMENTAIRE = "Sous seuil, à décider du ";

    /** Seules les suggestions creees ici depuis moins d'une heure, et pas encore prises en main, se completent. */
    private List<String> suitesValides(List<String> suite) {
        List<String> demandees = bornes(suite);
        if (demandees.isEmpty()) {
            return demandees;
        }
        @SuppressWarnings("unchecked")
        List<String> r = em
                .createNativeQuery("SELECT lg_SUGGESTION_ORDER_ID FROM t_suggestion_order"
                        + " WHERE lg_SUGGESTION_ORDER_ID IN (:ids) AND str_STATUT = 'is_Process'"
                        + " AND str_ORIGINE = :origine AND dt_CREATED >= NOW() - INTERVAL 1 HOUR FOR UPDATE")
                .setParameter("ids", demandees).setParameter("origine", SousSeuilADecider.ORIGINE).getResultList();
        return r;
    }

    /** Sort les produits de la liste pendant {@code jours} jours. */
    public JSONObject reporter(List<String> famillesIds, int jours, TUser user) {
        List<String> soumis = bornes(famillesIds);
        if (soumis.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Aucun produit coché.");
        }
        List<String> ids = encoreDansLaListe(soumis, user);
        int ecartes = soumis.size() - ids.size();
        if (ids.isEmpty()) {
            return rien(ecartes);
        }
        if (jours < 1 || jours > JOURS_REPORT_MAX) {
            return new JSONObject().put("success", false).put("msg",
                    "Le report va de 1 à " + JOURS_REPORT_MAX + " jours.");
        }
        int n = 0;
        for (String id : ids) {
            n += em.createNativeQuery("INSERT INTO t_sous_seuil_report (lg_FAMILLE_ID, dt_JUSQUAU, lg_USER_ID,"
                    + " dt_CREATED) SELECT f.lg_FAMILLE_ID, CURDATE() + INTERVAL :jours DAY, :user, NOW()"
                    + " FROM t_famille f WHERE f.lg_FAMILLE_ID = :id ON DUPLICATE KEY UPDATE"
                    + " dt_JUSQUAU = VALUES(dt_JUSQUAU), lg_USER_ID = VALUES(lg_USER_ID), dt_CREATED = NOW()")
                    .setParameter("jours", jours).setParameter("user", user.getLgUSERID()).setParameter("id", id)
                    .executeUpdate() > 0 ? 1 : 0;
        }
        journaliser(user, ids, "reporté(s) de " + jours + " jours");
        return new JSONObject().put("success", true).put("traites", n).put("jours", jours).put("ecartes", ecartes);
    }

    /** Decoche « suggerable » sur la fiche : le produit ne sera plus suggere, ni liste ici. */
    public JSONObject nePlusSuggerer(List<String> famillesIds, TUser user) {
        List<String> soumis = bornes(famillesIds);
        if (soumis.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Aucun produit coché.");
        }
        List<String> ids = encoreDansLaListe(soumis, user);
        int ecartes = soumis.size() - ids.size();
        if (ids.isEmpty()) {
            return rien(ecartes);
        }
        /* par l'entite, pas par une requete native : la vente lit la fiche dans le cache partage */
        int n = 0;
        List<String> decoches = new ArrayList<>();
        for (String id : ids) {
            TFamille famille = em.find(TFamille.class, id);
            if (famille != null && !Boolean.FALSE.equals(famille.getBoolSUGGERABLE())) {
                decoches.add(id);
                famille.setBoolSUGGERABLE(false);
                famille.setDtUPDATED(new java.util.Date());
                em.merge(famille);
                n++;
            }
        }
        em.createNativeQuery("DELETE FROM t_sous_seuil_report WHERE lg_FAMILLE_ID IN (:ids)").setParameter("ids", ids)
                .executeUpdate();
        journaliser(user, decoches, "marqué(s) « ne plus suggérer »");
        LOG.log(Level.INFO, "Sous seuil a decider : {0} produit(s) marques non suggerables par {1}",
                new Object[] { n, user.getLgUSERID() });
        return new JSONObject().put("success", true).put("traites", n).put("ecartes", ecartes);
    }
}
