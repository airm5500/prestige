package rest.service.impl.fusion;

import dal.TFamille;
import dal.TUser;
import dal.enumeration.TypeLog;
import java.sql.Timestamp;
import java.text.SimpleDateFormat;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.LogService;

/**
 * Fusion de produits (notice docs/notices/NOTICE_FUSION_PRODUITS.md). Une fiche source est absorbee par une fiche cible
 * : stock par emplacement (mouvements 16 et 17 ; le 15 est « UG RATTRAPEE »), reserve, lots et codes passent sur la
 * cible ; la source est desactivee, jamais supprimee ; l'historique reste ou il est. Annulation par les mouvements
 * inverses (18 et 19) tant que rien n'a bouge sur la cible. Calcul pur : {@link FusionPlan}.
 */
@Stateless
public class FusionProduitService {

    private static final Logger LOG = Logger.getLogger(FusionProduitService.class.getName());

    public static final String MVT_FUSION_SORTIE = "16";
    public static final String MVT_FUSION_ENTREE = "17";
    public static final String MVT_ANNUL_FUSION_ENTREE = "18";
    public static final String MVT_ANNUL_FUSION_SORTIE = "19";
    public static final String ETAT_FAITE = "FAITE";
    public static final String ETAT_ANNULEE = "ANNULEE";

    /**
     * Fiche absorbee par une fusion non annulee, parmi celles donnees : son CIP, sinon null. Les operations qui
     * corrigeraient encore son stock ou son prix moyen (rattrapage d'UG sur un ancien BL, annulation d'une facture de
     * livre non facture) sont refusees : ses boites sont passees sur la fiche gardee.
     * <p>
     * Codex 5, point 12 : lecture verrouillante. Appelee apres l'attente du verrou de la fiche, une lecture ordinaire
     * (REPEATABLE-READ) lit la vue prise a la premiere lecture de la transaction et ne voit pas une fusion validee
     * pendant l'attente.
     */
    public static String ficheAbsorbee(javax.persistence.EntityManager em, java.util.Collection<String> familles) {
        if (familles == null || familles.isEmpty()) {
            return null;
        }
        List<?> l = em
                .createNativeQuery("SELECT " + NOM_ABSORBEE + " FROM t_fusion_produit f WHERE f.source_id IN ?1"
                        + " AND f.etat = ?2 ORDER BY f.date_fusion LIMIT 1 LOCK IN SHARE MODE")
                .setParameter(1, familles).setParameter(2, ETAT_FAITE).getResultList();
        return l.isEmpty() ? null : String.valueOf(l.get(0));
    }

    static final String EMPLACEMENT_OFFICINE = "1";

    /** Designation de la fiche absorbee, jamais nulle : une fiche sans code CIP est absorbee comme une autre. */
    private static final String NOM_ABSORBEE = "COALESCE(NULLIF(f.source_cip, ''), NULLIF(f.source_nom, ''), f.source_id)";

    /**
     * Codex 3 (lot fusion) : meme ordre que la vente (MvtProduitServiceImpl.verrouillerArticles), par produit trie : sa
     * fiche, puis son stock. Toutes les fiches puis tous les stocks s'interbloquaient avec la vente d'un detail, qui
     * tient le stock de la boite sans sa fiche et demande ensuite la fiche du produit suivant (erreur 1213).
     */
    static void verrouillerProduits(EntityManager em, java.util.Collection<String> familles) {
        for (String id : new java.util.TreeSet<>(familles)) {
            em.createNativeQuery("SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.lg_FAMILLE_ID = ?1 FOR UPDATE")
                    .setParameter(1, id).getResultList();
            em.createNativeQuery("SELECT s.lg_FAMILLE_STOCK_ID FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = ?1"
                    + " ORDER BY s.lg_EMPLACEMENT_ID FOR UPDATE").setParameter(1, id).getResultList();
        }
    }

    /** Refus pour un utilisateur qui n'est pas de l'officine (point 14 de Codex 5), sinon null. */
    public static String refusEmplacement(TUser user) {
        String emp = user == null || user.getLgEMPLACEMENTID() == null ? null
                : user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        return EMPLACEMENT_OFFICINE.equals(emp) ? null
                : "La fusion de produits se fait depuis l'officine : elle touche le stock de tous les emplacements.";
    }

    /**
     * BL dont une ligne porte une fiche absorbee par une fusion non annulee (point 6 de Codex 5) : BL -> CIP de la
     * fiche. L'annulation complete du BL ressortirait les boites de la fiche absorbee, passees sur la fiche gardee.
     */
    @SuppressWarnings("unchecked")
    public static Map<String, String> blAvecFicheAbsorbee(EntityManager em, java.util.Collection<String> bls) {
        Map<String, String> out = new java.util.HashMap<>();
        List<String> l = new java.util.ArrayList<>(bls == null ? List.of() : bls);
        for (int i = 0; i < l.size(); i += 500) {
            for (Object o : em
                    .createNativeQuery("SELECT d.lg_BON_LIVRAISON_ID, MIN(" + NOM_ABSORBEE + ")"
                            + " FROM t_bon_livraison_detail d JOIN t_fusion_produit f ON f.source_id = d.lg_FAMILLE_ID"
                            + " WHERE d.lg_BON_LIVRAISON_ID IN ?1 AND f.etat = ?2 GROUP BY d.lg_BON_LIVRAISON_ID")
                    .setParameter(1, l.subList(i, Math.min(l.size(), i + 500))).setParameter(2, ETAT_FAITE)
                    .getResultList()) {
                Object[] r = (Object[]) o;
                out.put(String.valueOf(r[0]), String.valueOf(r[1]));
            }
        }
        return out;
    }

    /**
     * Annulation complete d'un BL (lot fusion du 31/12) : les produits du BL sont verrouilles (fiche puis stock, par
     * produit trie), puis la fusion est cherchee en lecture verrouillante. Une fusion en cours sur l'une d'elles est
     * donc attendue, puis vue : avant, la fusion validee pendant l'annulation n'etait pas vue et les deux operations
     * reussissaient. CIP de la fiche absorbee, sinon null.
     */
    public static String ficheAbsorbeeDuBlVerrouille(EntityManager em, String blId) {
        List<String> familles = new java.util.ArrayList<>();
        for (Object o : em
                .createNativeQuery("SELECT d.lg_FAMILLE_ID FROM t_bon_livraison_detail d"
                        + " WHERE d.lg_BON_LIVRAISON_ID = ?1 LOCK IN SHARE MODE")
                .setParameter(1, blId).getResultList()) {
            if (o != null) {
                familles.add(String.valueOf(o));
            }
        }
        verrouillerProduits(em, familles);
        List<?> l = em
                .createNativeQuery("SELECT MIN(" + NOM_ABSORBEE + ") FROM t_bon_livraison_detail d"
                        + " JOIN t_fusion_produit f ON f.source_id = d.lg_FAMILLE_ID"
                        + " WHERE d.lg_BON_LIVRAISON_ID = ?1 AND f.etat = ?2 LOCK IN SHARE MODE")
                .setParameter(1, blId).setParameter(2, ETAT_FAITE).getResultList();
        return l.isEmpty() || l.get(0) == null ? null : String.valueOf(l.get(0));
    }

    /** Texte du refus d'annulation complete d'un BL portant une fiche absorbee. */
    public static String messageBlFicheAbsorbee(String cip) {
        return "Ce BL ne peut pas être annulé en entier : le produit " + cip + " a été fusionné dans une autre fiche"
                + " (ses boîtes sont sur la fiche gardée). Pour rendre des boîtes, utilisez « Retour fournisseur »"
                + " depuis la fiche gardée.";
    }

    static final String TYPE_STOCK_RESERVE = "2";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @Resource
    private SessionContext ctx;
    @EJB
    private LogService logService;

    // ------------------------------------------------------------------ lecture

    private static String s(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    private static int n(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }

    @SuppressWarnings("unchecked")
    private List<Object[]> lignes(String sql, Object... params) {
        Query q = em.createNativeQuery(sql);
        for (int i = 0; i < params.length; i++) {
            q.setParameter(i + 1, params[i]);
        }
        List<?> l = q.getResultList();
        List<Object[]> r = new ArrayList<>();
        for (Object o : l) {
            r.add(o instanceof Object[] ? (Object[]) o : new Object[] { o });
        }
        return r;
    }

    private int executer(String sql, Object... params) {
        Query q = em.createNativeQuery(sql);
        for (int i = 0; i < params.length; i++) {
            q.setParameter(i + 1, params[i]);
        }
        return q.executeUpdate();
    }

    private long compte(String sql, Object... params) {
        List<Object[]> l = lignes(sql, params);
        return l.isEmpty() || l.get(0)[0] == null ? 0 : ((Number) l.get(0)[0]).longValue();
    }

    /** Fiche brute d'un produit, ou null. */
    Map<String, Object> fiche(String id, boolean verrou) {
        List<Object[]> l = lignes(
                "SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, f.int_PRICE, f.int_PAF, f.lg_CODE_TVA_ID,"
                        + " f.str_STATUT, f.str_DESCRIPTION, f.int_CIP2, f.int_EAN13, f.bool_DECONDITIONNE,"
                        + " f.bool_DECONDITIONNE_EXIST, f.dt_CREATED, t.int_VALUE"
                        + " FROM t_famille f LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID"
                        + " WHERE f.lg_FAMILLE_ID = ?1" + (verrou ? " FOR UPDATE" : ""),
                id);
        if (l.isEmpty()) {
            return null;
        }
        Object[] r = l.get(0);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s(r[0]));
        m.put("cip", s(r[1]));
        m.put("nom", s(r[2]));
        m.put("prix", n(r[3]));
        m.put("paf", n(r[4]));
        m.put("tva", s(r[5]));
        m.put("statut", s(r[6]));
        m.put("description", s(r[7]));
        m.put("cip2", s(r[8]));
        m.put("ean", s(r[9]));
        m.put("detail", n(r[10]) == 1);
        m.put("parentDetail", n(r[11]) == 1);
        m.put("creation", r[12] == null ? null : new SimpleDateFormat("dd/MM/yyyy").format((Date) r[12]));
        m.put("tauxTva", r[13] == null ? null : n(r[13]));
        return m;
    }

    /** Etat d'une fiche pour le calcul (stocks, reserve, lots, codes). */
    FusionPlan.Fiche etat(String id, Map<String, Object> f, boolean verrou) {
        FusionPlan.Fiche e = new FusionPlan.Fiche();
        for (Object[] r : lignes("SELECT lg_EMPLACEMENT_ID, int_NUMBER_AVAILABLE FROM t_famille_stock"
                + " WHERE lg_FAMILLE_ID = ?1 ORDER BY lg_EMPLACEMENT_ID" + (verrou ? " FOR UPDATE" : ""), id)) {
            e.stocks.put(s(r[0]), n(r[1]));
        }
        e.reserve = (int) compte(
                "SELECT COALESCE(SUM(int_NUMBER),0) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = ?1"
                        + " AND lg_TYPE_STOCK_ID = ?2 AND lg_EMPLACEMENT_ID = ?3",
                id, TYPE_STOCK_RESERVE, EMPLACEMENT_OFFICINE);
        for (Object[] r : lignes("SELECT lg_LOT_ID, int_NUM_LOT, COALESCE(current_stock,0),"
                + " DATE_FORMAT(dt_PEREMPTION, '%Y-%m-%d') FROM t_lot"
                + " WHERE lg_FAMILLE_ID = ?1 ORDER BY dt_CREATED, lg_LOT_ID", id)) {
            e.lots.add(new FusionPlan.Lot(s(r[0]), s(r[1]), n(r[2]), s(r[3])));
        }
        for (Object[] r : lignes(
                "SELECT lg_FAMILLE_GROSSISTE_ID, lg_GROSSISTE_ID, str_CODE_ARTICLE FROM t_famille_grossiste"
                        + " WHERE lg_FAMILLE_ID = ?1 AND str_STATUT = 'enable' ORDER BY dt_CREATED, lg_FAMILLE_GROSSISTE_ID",
                id)) {
            e.codes.add(new FusionPlan.Code(s(r[0]), s(r[1]), s(r[2])));
        }
        e.cip = (String) f.get("cip");
        e.cip2 = (String) f.get("cip2");
        e.ean = (String) f.get("ean");
        return e;
    }

    /** Fiche complete pour l'ecran (un cote de la comparaison). */
    public JSONObject ficheEcran(String id) {
        Map<String, Object> f = fiche(id, false);
        if (f == null) {
            return new JSONObject().put("success", false).put("msg", "Produit introuvable");
        }
        JSONObject o = new JSONObject(f);
        JSONArray stocks = new JSONArray();
        for (Object[] r : lignes(
                "SELECT s.lg_EMPLACEMENT_ID, e.str_DESCRIPTION, s.int_NUMBER_AVAILABLE FROM t_famille_stock s"
                        + " LEFT JOIN t_emplacement e ON e.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID WHERE s.lg_FAMILLE_ID = ?1"
                        + " ORDER BY s.lg_EMPLACEMENT_ID",
                id)) {
            stocks.put(
                    new JSONObject().put("emplacementId", s(r[0])).put("emplacement", s(r[1])).put("stock", n(r[2])));
        }
        o.put("stocks", stocks);
        FusionPlan.Fiche e = etat(id, f, false);
        o.put("reserve", e.reserve);
        JSONArray lots = new JSONArray();
        for (Object[] r : lignes(
                "SELECT int_NUM_LOT, COALESCE(current_stock,0), dt_PEREMPTION FROM t_lot WHERE lg_FAMILLE_ID = ?1"
                        + " AND COALESCE(current_stock,0) <> 0 ORDER BY dt_PEREMPTION",
                id)) {
            lots.put(new JSONObject().put("numero", s(r[0])).put("stock", n(r[1])).put("peremption",
                    r[2] == null ? "" : new SimpleDateFormat("dd/MM/yyyy").format((Date) r[2])));
        }
        o.put("lots", lots);
        JSONArray codes = new JSONArray();
        for (Object[] r : lignes("SELECT g.str_LIBELLE, fg.str_CODE_ARTICLE FROM t_famille_grossiste fg"
                + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = fg.lg_GROSSISTE_ID"
                + " WHERE fg.lg_FAMILLE_ID = ?1 AND fg.str_STATUT = 'enable' ORDER BY g.str_LIBELLE", id)) {
            codes.put(new JSONObject().put("grossiste", s(r[0])).put("code", s(r[1])));
        }
        o.put("codes", codes);
        List<Object[]> v = lignes("SELECT COUNT(DISTINCT d.lg_PREENREGISTREMENT_ID), MAX(p.dt_UPDATED)"
                + " FROM t_preenregistrement_detail d JOIN t_preenregistrement p"
                + " ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID"
                + " WHERE d.lg_FAMILLE_ID = ?1 AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0", id);
        o.put("nbVentes", v.isEmpty() ? 0 : n(v.get(0)[0]));
        Object der = v.isEmpty() ? null : v.get(0)[1];
        o.put("derniereVente", der == null ? "" : new SimpleDateFormat("dd/MM/yyyy HH:mm").format((Date) der));
        JSONObject fusion = fusionActiveCommeSource(id);
        o.put("fusionneeDans", fusion == null ? JSONObject.NULL : fusion);
        return new JSONObject().put("success", true).put("data", o);
    }

    private JSONObject fusionActiveCommeSource(String id) {
        List<Object[]> l = lignes(
                "SELECT fp.id, fp.cible_id, fp.cible_cip, fp.cible_nom, fp.date_fusion, u.str_LOGIN AS login_fusion"
                        + " FROM t_fusion_produit fp LEFT JOIN t_user u ON u.lg_USER_ID = fp.user_id"
                        + " WHERE fp.source_id = ?1 AND fp.etat = ?2 ORDER BY fp.date_fusion DESC LIMIT 1",
                id, ETAT_FAITE);
        if (l.isEmpty()) {
            return null;
        }
        Object[] r = l.get(0);
        return new JSONObject().put("fusionId", s(r[0])).put("cibleId", s(r[1])).put("cibleCip", s(r[2]))
                .put("cibleNom", s(r[3])).put("date", new SimpleDateFormat("dd/MM/yyyy HH:mm").format((Date) r[4]))
                .put("utilisateur", s(r[5]));
    }

    /** Recherche d'une fiche active par code ou nom (combo de l'ecran). */
    public JSONObject recherche(String q) {
        JSONArray a = new JSONArray();
        String like = "%" + StringUtils.defaultString(q).trim() + "%";
        for (Object[] r : lignes("SELECT f.lg_FAMILLE_ID, TRIM(f.int_CIP), f.str_NAME, f.int_PRICE, f.dt_CREATED,"
                + " (SELECT COALESCE(SUM(s.int_NUMBER_AVAILABLE),0) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID)"
                + " FROM t_famille f WHERE f.str_STATUT = 'enable' AND (f.int_CIP LIKE ?1 OR f.str_NAME LIKE ?1)"
                + " ORDER BY f.str_NAME, f.dt_CREATED LIMIT 50", like)) {
            a.put(new JSONObject().put("id", s(r[0])).put("cip", s(r[1])).put("nom", s(r[2])).put("prix", n(r[3]))
                    .put("creation", r[4] == null ? "" : new SimpleDateFormat("dd/MM/yyyy").format((Date) r[4]))
                    .put("stock", n(r[5])));
        }
        return new JSONObject().put("success", true).put("data", a);
    }

    // ------------------------------------------------------------------ refus

    /** Refus prealables (liste vide : la fusion est possible). */
    List<String> refus(Map<String, Object> source, Map<String, Object> cible, FusionPlan.Fiche es,
            FusionPlan.Fiche ec) {
        List<String> r = new ArrayList<>();
        if (source == null || cible == null) {
            r.add("Produit introuvable.");
            return r;
        }
        String sid = (String) source.get("id"), cid = (String) cible.get("id");
        if (sid.equals(cid)) {
            r.add("La fiche à absorber et la fiche gardée sont la même fiche.");
            return r;
        }
        if (!"enable".equals(source.get("statut"))) {
            r.add("La fiche à absorber n'est plus active (déjà fusionnée ou désactivée).");
        }
        if (!"enable".equals(cible.get("statut"))) {
            r.add("La fiche gardée n'est plus active (déjà fusionnée ou désactivée).");
        }
        if (compte("SELECT COUNT(*) FROM t_fusion_produit WHERE source_id IN (?1, ?2) AND etat = ?3", sid, cid,
                ETAT_FAITE) > 0) {
            r.add("L'une des deux fiches a déjà été fusionnée dans une autre.");
        }
        for (Map<String, Object> f : List.of(source, cible)) {
            if (Boolean.TRUE.equals(f.get("detail")) || Boolean.TRUE.equals(f.get("parentDetail"))) {
                r.add("La fiche " + f.get("cip") + " est liée à un détail (boîte ou détail) : fusion impossible.");
            }
        }
        if (compte(
                "SELECT COUNT(*) FROM t_inventaire_famille i JOIN t_inventaire v ON v.lg_INVENTAIRE_ID = i.lg_INVENTAIRE_ID"
                        + " WHERE i.lg_FAMILLE_ID IN (?1, ?2) AND v.str_STATUT <> 'is_Closed'",
                sid, cid) > 0) {
            r.add("Un inventaire en cours porte l'une des deux fiches.");
        }
        if (compte("SELECT COUNT(*) FROM kit_composant c JOIN kit k ON k.id = c.kit_id WHERE c.lg_FAMILLE_ID = ?1"
                + " AND k.statut NOT IN ('ARCHIVE', 'SUPPRIME')", sid) > 0) {
            r.add("La fiche à absorber est un composant d'un kit actif : la retirer du kit d'abord.");
        }
        if (compte("SELECT COUNT(*) FROM t_preenregistrement_detail d JOIN t_preenregistrement p"
                + " ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID WHERE d.lg_FAMILLE_ID = ?1"
                + " AND p.str_STATUT IN ('is_Process', 'pending')", sid) > 0) {
            r.add("Une vente en attente porte la fiche à absorber.");
        }
        if (compte(
                "SELECT COUNT(*) FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID"
                        + " WHERE d.lg_FAMILLE_ID = ?1 AND o.str_STATUT NOT IN ('is_Closed', 'disable', 'delete')",
                sid) > 0) {
            r.add("Une commande ouverte porte la fiche à absorber.");
        }
        if (compte("SELECT COUNT(*) FROM t_bon_livraison_detail d JOIN t_bon_livraison b"
                + " ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID WHERE d.lg_FAMILLE_ID = ?1"
                + " AND b.str_STATUT NOT IN ('is_Closed', 'disable', 'delete')", sid) > 0) {
            r.add("Un BL non clôturé porte la fiche à absorber.");
        }
        if (compte("SELECT COUNT(*) FROM t_retour_fournisseur_detail d JOIN t_retour_fournisseur rf"
                + " ON rf.lg_RETOUR_FRS_ID = d.lg_RETOUR_FRS_ID WHERE d.lg_FAMILLE_ID = ?1 AND rf.str_STATUT = 'is_Process'",
                sid) > 0) {
            r.add("Un retour fournisseur en cours porte la fiche à absorber.");
        }
        if (compte(
                "SELECT COUNT(*) FROM t_ajustement_detail d JOIN t_ajustement a ON a.lg_AJUSTEMENT_ID = d.lg_AJUSTEMENT_ID"
                        + " WHERE d.lg_FAMILLE_ID = ?1 AND a.str_STATUT = 'is_Process'",
                sid) > 0) {
            r.add("Un ajustement en cours porte la fiche à absorber.");
        }
        /*
         * tables liees au produit depuis le 13/12 : ce qui reste a faire sur la fiche absorbee (annulation d'un
         * rattrapage, facture ou reprise d'un livre non facture, validation d'une mise a jour ou d'une suggestion de la
         * reserve) corrigerait une fiche desactivee dont les boites sont passees sur l'autre. Cote fiche gardee, rien a
         * refuser : la fusion ne change pas le prix moyen, son rejeu (RattrapageUgService, LivreNonFactureService)
         * reste juste.
         */
        if (compte("SELECT COUNT(*) FROM t_ug_rattrapage WHERE famille_id = ?1 AND annule_le IS NULL", sid) > 0) {
            r.add("Un rattrapage d'unités gratuites non annulé porte la fiche à absorber : fusionner dans l'autre sens.");
        }
        if (compte("SELECT COUNT(*) FROM t_bl_non_facture n JOIN t_bon_livraison_detail d"
                + " ON d.lg_BON_LIVRAISON_DETAIL = n.detail_id WHERE d.lg_FAMILLE_ID = ?1 AND n.quantite_entree > IFNULL((SELECT"
                + " SUM(o.quantite) FROM t_bl_non_facture_operation o WHERE o.ligne_id = n.id AND o.annule_le IS NULL), 0)",
                sid) > 0) {
            r.add("Des boîtes livrées non facturées de la fiche à absorber attendent leur facture ou leur reprise.");
        }
        if (compte("SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE ?1 IN (lg_FAMILLE_ID, lg_FAMILLE_SOURCE_ID)"
                + " AND statut = 'A_VALIDER'", sid) > 0) {
            r.add("Une mise à jour rapide de la réserve à valider porte la fiche à absorber.");
        }
        if (compte("SELECT COUNT(*) FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s"
                + " ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID WHERE d.lg_FAMILLE_ID = ?1"
                + " AND s.str_STATUT IN ('A_TRAITER', 'EN_COURS') AND d.str_ETAT IN ('PROPOSEE', 'MODIFIEE', 'ECHEC')",
                sid) > 0) {
            r.add("Une suggestion de réserve à traiter porte la fiche à absorber.");
        }
        for (FusionPlan.Fiche e : List.of(es, ec)) {
            if (e.stocks.values().stream().anyMatch(q -> q != null && q < 0) || e.reserve < 0) {
                r.add("Stock négatif sur la fiche " + (e == es ? source.get("cip") : cible.get("cip"))
                        + " : corriger le stock avant de fusionner.");
            }
        }
        return r;
    }

    /** Valeurs a choisir : prix de vente, prix d'achat, TVA differents. */
    static List<String> champsADifferencier(Map<String, Object> source, Map<String, Object> cible) {
        List<String> l = new ArrayList<>();
        if (!Objects.equals(source.get("prix"), cible.get("prix"))) {
            l.add("prix");
        }
        if (!Objects.equals(source.get("paf"), cible.get("paf"))) {
            l.add("paf");
        }
        if (!Objects.equals(source.get("tva"), cible.get("tva"))) {
            l.add("tva");
        }
        return l;
    }

    /**
     * Valeurs gardees : celles de la cible quand elles sont egales, sinon le choix explicite de l'utilisateur, qui doit
     * etre la valeur de l'une des deux fiches. Retourne un message d'erreur, ou null.
     */
    static String choix(Map<String, Object> source, Map<String, Object> cible, JSONObject p,
            Map<String, Object> retenu) {
        for (String champ : new String[] { "prix", "paf", "tva" }) {
            Object vs = source.get(champ), vc = cible.get(champ);
            if (Objects.equals(vs, vc)) {
                retenu.put(champ, vc);
                continue;
            }
            if (p == null || !p.has(champ) || p.isNull(champ)) {
                return "Les fiches n'ont pas le même " + libelle(champ) + " : choisir la valeur gardée.";
            }
            Object v = "tva".equals(champ) ? p.optString(champ) : (Object) p.optInt(champ, Integer.MIN_VALUE);
            if (!Objects.equals(String.valueOf(v), String.valueOf(vs))
                    && !Objects.equals(String.valueOf(v), String.valueOf(vc))) {
                return "La valeur choisie pour le " + libelle(champ) + " n'est celle d'aucune des deux fiches.";
            }
            retenu.put(champ, "tva".equals(champ) ? v : Integer.valueOf((Integer) v));
        }
        return null;
    }

    private static String libelle(String champ) {
        switch (champ) {
        case "prix":
            return "prix de vente";
        case "paf":
            return "prix d'achat";
        default:
            return "code TVA";
        }
    }

    // ------------------------------------------------------------------ apercu

    /** Apercu chiffre, sans rien ecrire. */
    public JSONObject apercu(String sourceId, String cibleId, JSONObject p) {
        Map<String, Object> src = fiche(sourceId, false), cib = fiche(cibleId, false);
        if (src == null || cib == null) {
            return new JSONObject().put("success", false).put("refus", new JSONArray().put("Produit introuvable."));
        }
        FusionPlan.Fiche es = etat(sourceId, src, false), ec = etat(cibleId, cib, false);
        List<String> refus = refus(src, cib, es, ec);
        JSONObject o = new JSONObject().put("success", refus.isEmpty()).put("refus", new JSONArray(refus));
        o.put("aChoisir", new JSONArray(champsADifferencier(src, cib)));
        o.put("source", new JSONObject(src)).put("cible", new JSONObject(cib));
        if (es.stocks.values().stream().anyMatch(q -> q != null && q < 0) || es.reserve < 0) {
            return o;
        }
        FusionPlan plan = FusionPlan.calculer(es, ec);
        o.put("plan", planJson(plan, ec));
        o.put("suggestionsSource",
                compte("SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_FAMILLE_ID = ?1", sourceId));
        return o;
    }

    private JSONObject planJson(FusionPlan plan, FusionPlan.Fiche ec) {
        JSONArray tr = new JSONArray();
        for (FusionPlan.Transfert t : plan.transferts) {
            tr.put(new JSONObject().put("emplacementId", t.emplacement)
                    .put("emplacement", nomEmplacement(t.emplacement)).put("quantite", t.quantite)
                    .put("sourceAvant", t.sourceAvant).put("sourceApres", t.sourceApres())
                    .put("cibleAvant", t.cibleAvant).put("cibleApres", t.cibleApres()));
        }
        JSONArray lots = new JSONArray();
        for (FusionPlan.LotAction l : plan.lots) {
            lots.put(new JSONObject().put("numero", l.lot.numero).put("stock", l.lot.stock).put("additionne",
                    l.additionne()));
        }
        JSONArray codes = new JSONArray();
        for (FusionPlan.CodeAction c : plan.codes) {
            codes.put(new JSONObject().put("grossisteId", c.code.grossisteId)
                    .put("grossiste", nomGrossiste(c.code.grossisteId)).put("code", c.codeNettoye)
                    .put("deplace", c.deplace()).put("codeCibleApres", c.deplace() ? c.codeNettoye : c.codeCibleApres));
        }
        return new JSONObject().put("transferts", tr).put("quantiteTotale", plan.quantiteTotale())
                .put("reserve", plan.reserveTransferee).put("lots", lots).put("codes", codes)
                .put("cip2", plan.cip2CibleApres == null ? JSONObject.NULL : plan.cip2CibleApres)
                .put("ean", plan.eanCibleApres == null ? JSONObject.NULL : plan.eanCibleApres)
                .put("cipSource", plan.cipSourceNettoye == null ? JSONObject.NULL : plan.cipSourceNettoye);
    }

    private String nomEmplacement(String id) {
        List<Object[]> l = lignes("SELECT str_DESCRIPTION FROM t_emplacement WHERE lg_EMPLACEMENT_ID = ?1", id);
        return l.isEmpty() || l.get(0)[0] == null ? id : s(l.get(0)[0]);
    }

    private String nomGrossiste(String id) {
        List<Object[]> l = lignes("SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = ?1", id);
        return l.isEmpty() || l.get(0)[0] == null ? id : s(l.get(0)[0]);
    }

    // ------------------------------------------------------------------ execution

    /**
     * Point 18 de Codex 5 : une reference par mouvement (fusion, type, emplacement), une base qui a garde l'index
     * unique sur hmvtproduit.pkey refusait le deuxieme mouvement d'une meme fusion. Les fusions d'avant ce changement
     * ont pkey = identifiant de la fusion : les lectures acceptent les deux.
     */
    static String pkey(String fusionId, String type, String emplacement) {
        return fusionId + "-" + type + "-" + emplacement;
    }

    private void mouvement(String fusionId, String type, String familleId, String emplacement, String userId, int qte,
            int debut, int fin, int prixUn, int paf, Timestamp quand) {
        executer(
                "INSERT INTO hmvtproduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale,"
                        + " qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)"
                        + " VALUES (?1, 1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0, ?10, ?11, ?12, ?13, 0)",
                UUID.randomUUID().toString(), quand, new java.sql.Date(quand.getTime()),
                pkey(fusionId, type, emplacement), paf, prixUn, debut, fin, qte, emplacement, familleId, userId, type);
    }

    private void ligne(String fusionId, String nature, String ref, String refCible, String libelle, Integer qte,
            Integer srcAvant, Integer cibAvant, String avant, String apres) {
        executer(
                "INSERT INTO t_fusion_produit_ligne (id, fusion_id, nature, reference_id, reference_cible, libelle, quantite,"
                        + " stock_source_avant, stock_cible_avant, valeur_avant, valeur_apres)"
                        + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
                UUID.randomUUID().toString(), fusionId, nature, ref, refCible, StringUtils.left(libelle, 100), qte,
                srcAvant, cibAvant, StringUtils.left(avant, 100), StringUtils.left(apres, 100));
    }

    private void ajouterStock(String familleId, String emplacement, int delta, Timestamp quand) {
        int maj = executer("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = int_NUMBER_AVAILABLE + ?1,"
                + " int_NUMBER = int_NUMBER_AVAILABLE, dt_UPDATED = ?2, VERSION = COALESCE(VERSION,0) + 1"
                + " WHERE lg_FAMILLE_ID = ?3 AND lg_EMPLACEMENT_ID = ?4", delta, quand, familleId, emplacement);
        if (maj == 0) {
            executer(
                    "INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE,"
                            + " dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION)"
                            + " VALUES (?1, ?2, ?3, ?3, ?4, ?4, ?5, 'enable', 0, 0)",
                    UUID.randomUUID().toString(), familleId, delta, quand, emplacement);
        }
    }

    /** Origine des mouvements de reserve ecrits par une fusion ou son annulation (t_mouvement_reserve.str_ORIGINE). */
    public static final String ORIGINE_RESERVE = "FUSION";

    private int reserve(String familleId) {
        return (int) compte(
                "SELECT COALESCE(SUM(int_NUMBER),0) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = ?1"
                        + " AND lg_TYPE_STOCK_ID = ?2 AND lg_EMPLACEMENT_ID = ?3",
                familleId, TYPE_STOCK_RESERVE, EMPLACEMENT_OFFICINE);
    }

    /** Ajustement de reserve d'origine FUSION, avant / apres ; le rayon (officine, deja a jour) ne change pas. */
    /**
     * Mouvement de reserve ecrit par la fusion (a la date de la fusion) pour cette fiche, pas encore defait ; ou null.
     */
    private String mouvementReserveFusion(String familleId, Timestamp dateFusion) {
        List<Object[]> l = lignes(
                "SELECT m.lg_MOUVEMENT_ID, m.dt_CREATED FROM t_mouvement_reserve m"
                        + " WHERE m.lg_FAMILLE_ID = ?1 AND m.str_ORIGINE = ?2 AND m.dt_CREATED = ?3"
                        + " AND m.lg_MOUVEMENT_SOURCE_ID IS NULL AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve a"
                        + " WHERE a.lg_MOUVEMENT_SOURCE_ID = m.lg_MOUVEMENT_ID) ORDER BY m.lg_MOUVEMENT_ID LIMIT 1",
                familleId, ORIGINE_RESERVE, dateFusion);
        return l.isEmpty() ? null : s(l.get(0)[0]);
    }

    private void mouvementReserve(String familleId, String userId, int avant, int apres, Timestamp quand,
            String commentaire, String mouvementDefait) {
        int rayon = (int) compte("SELECT COALESCE(SUM(int_NUMBER_AVAILABLE),0) FROM t_famille_stock"
                + " WHERE lg_FAMILLE_ID = ?1 AND lg_EMPLACEMENT_ID = ?2", familleId, EMPLACEMENT_OFFICINE);
        executer(
                "INSERT INTO t_mouvement_reserve (lg_MOUVEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, lg_EMPLACEMENT_ID,"
                        + " str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT, int_STOCK_RAYON_APRES,"
                        + " int_STOCK_RESERVE_APRES, dt_CREATED, str_ORIGINE, str_COMMENTAIRE, lg_MOUVEMENT_SOURCE_ID)"
                        + " VALUES (?1, ?2, ?3, ?4, 'AJUSTEMENT', ?5, ?6, ?7, ?6, ?8, ?9, ?10, ?11, ?12)",
                UUID.randomUUID().toString(), familleId, userId, EMPLACEMENT_OFFICINE, Math.abs(apres - avant), rayon,
                avant, apres, quand, ORIGINE_RESERVE, StringUtils.left(commentaire, 255), mouvementDefait);
    }

    private void ajouterUg(String familleId, String emplacement, int delta) {
        if (delta != 0) {
            executer("UPDATE t_famille_stock SET int_UG = GREATEST(0, COALESCE(int_UG,0) + ?1)"
                    + " WHERE lg_FAMILLE_ID = ?2 AND lg_EMPLACEMENT_ID = ?3", delta, familleId, emplacement);
        }
    }

    private void ajouterReserve(String familleId, String modeleId, int delta, Timestamp quand) {
        int maj = executer(
                "UPDATE t_type_stock_famille SET int_NUMBER = COALESCE(int_NUMBER,0) + ?1, dt_UPDATED = ?2"
                        + " WHERE lg_FAMILLE_ID = ?3 AND lg_TYPE_STOCK_ID = ?4 AND lg_EMPLACEMENT_ID = ?5",
                delta, quand, familleId, TYPE_STOCK_RESERVE, EMPLACEMENT_OFFICINE);
        if (maj == 0) {
            executer("INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID,"
                    + " lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)"
                    + " SELECT ?1, ?2, ?3, ?4, m.str_NAME, m.str_DESCRIPTION, ?5, ?5, 'enable', ?6"
                    + " FROM t_type_stock_famille m WHERE m.lg_FAMILLE_ID = ?7 AND m.lg_TYPE_STOCK_ID = ?3"
                    + " AND m.lg_EMPLACEMENT_ID = ?4 LIMIT 1", UUID.randomUUID().toString(), familleId,
                    TYPE_STOCK_RESERVE, EMPLACEMENT_OFFICINE, quand, delta, modeleId);
        }
    }

    private static String nomUtilisateur(TUser u) {
        String nom = (StringUtils.defaultString(u.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(u.getStrLASTNAME())).trim();
        return nom.isEmpty() ? u.getStrLOGIN() : nom;
    }

    /** Mention portee par la source (str_DESCRIPTION, 60 caracteres au plus). */
    static String mention(String cipCible, Date quand, String utilisateur) {
        String m = "Fusionnée dans " + StringUtils.defaultString(cipCible) + " le "
                + new SimpleDateFormat("dd/MM/yyyy").format(quand) + " par " + StringUtils.defaultString(utilisateur);
        return StringUtils.left(m, 60);
    }

    /** Execute la fusion, en une transaction, sous verrou des deux fiches. */
    public JSONObject executer(TUser user, String sourceId, String cibleId, JSONObject p) {
        if (user == null) {
            return new JSONObject().put("success", false).put("msg", "Veuillez vous connecter");
        }
        if (sourceId == null || cibleId == null) {
            return new JSONObject().put("success", false).put("msg", "Choisir les deux fiches.");
        }
        try {
            // verrou dans un ordre fixe, pour ne pas s'interbloquer avec une fusion croisee
            String premier = sourceId.compareTo(cibleId) <= 0 ? sourceId : cibleId;
            String second = premier.equals(sourceId) ? cibleId : sourceId;
            verrouillerProduits(em, List.of(sourceId, cibleId));
            Map<String, Object> f1 = fiche(premier, true), f2 = fiche(second, true);
            Map<String, Object> src = premier.equals(sourceId) ? f1 : f2, cib = premier.equals(sourceId) ? f2 : f1;
            if (src == null || cib == null) {
                return new JSONObject().put("success", false).put("msg", "Produit introuvable.");
            }
            FusionPlan.Fiche es = etat(sourceId, src, true), ec = etat(cibleId, cib, true);
            List<String> refus = refus(src, cib, es, ec);
            if (!refus.isEmpty()) {
                return new JSONObject().put("success", false).put("msg", String.join(" ", refus)).put("refus",
                        new JSONArray(refus));
            }
            Map<String, Object> retenu = new LinkedHashMap<>();
            String err = choix(src, cib, p, retenu);
            if (err != null) {
                return new JSONObject().put("success", false).put("msg", err);
            }
            FusionPlan plan = FusionPlan.calculer(es, ec);
            String fusionId = UUID.randomUUID().toString();
            Timestamp quand = Timestamp.valueOf(LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS));
            String userId = user.getLgUSERID();

            executer(
                    "INSERT INTO t_fusion_produit (id, source_id, cible_id, source_cip, cible_cip, source_nom, cible_nom,"
                            + " date_fusion, user_id, etat, prix_avant, paf_avant, tva_avant, prix_choisi, paf_choisi, tva_choisie,"
                            + " source_statut_avant, source_desc_avant, source_cip_avant, cible_cip2_avant, cible_ean_avant)"
                            + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)",
                    fusionId, sourceId, cibleId, FusionPlan.nettoyer((String) src.get("cip")),
                    FusionPlan.nettoyer((String) cib.get("cip")), src.get("nom"), cib.get("nom"), quand, userId,
                    ETAT_FAITE, cib.get("prix"), cib.get("paf"), cib.get("tva"), retenu.get("prix"), retenu.get("paf"),
                    retenu.get("tva"), src.get("statut"), src.get("description"), src.get("cip"), cib.get("cip2"),
                    cib.get("ean"));

            int prixCible = (Integer) retenu.get("prix"), pafCible = (Integer) retenu.get("paf");
            for (FusionPlan.Transfert t : plan.transferts) {
                int ug = (int) compte("SELECT COALESCE(SUM(COALESCE(int_UG,0)),0) FROM t_famille_stock"
                        + " WHERE lg_FAMILLE_ID = ?1 AND lg_EMPLACEMENT_ID = ?2", sourceId, t.emplacement);
                ug = Math.max(0, Math.min(ug, t.quantite));
                ajouterStock(sourceId, t.emplacement, -t.quantite, quand);
                ajouterStock(cibleId, t.emplacement, t.quantite, quand);
                ajouterUg(sourceId, t.emplacement, -ug);
                ajouterUg(cibleId, t.emplacement, ug);
                mouvement(fusionId, MVT_FUSION_SORTIE, sourceId, t.emplacement, userId, t.quantite, t.sourceAvant,
                        t.sourceApres(), (Integer) src.get("prix"), (Integer) src.get("paf"), quand);
                mouvement(fusionId, MVT_FUSION_ENTREE, cibleId, t.emplacement, userId, t.quantite, t.cibleAvant,
                        t.cibleApres(), prixCible, pafCible, quand);
                // valeur_avant : unites gratuites transferees, rendues a l'annulation
                ligne(fusionId, "STOCK", t.emplacement, null, nomEmplacement(t.emplacement), t.quantite, t.sourceAvant,
                        t.cibleAvant, String.valueOf(ug), null);
            }
            if (plan.reserveTransferee > 0) {
                ajouterReserve(cibleId, sourceId, plan.reserveTransferee, quand);
                ajouterReserve(sourceId, sourceId, -plan.reserveTransferee, quand);
                // trace de reserve (point 10) : la reserve a une date se lit dans t_mouvement_reserve
                mouvementReserve(cibleId, userId, ec.reserve, ec.reserve + plan.reserveTransferee, quand,
                        "Fusion : réserve reçue de " + src.get("cip"), null);
                mouvementReserve(sourceId, userId, es.reserve, es.reserve - plan.reserveTransferee, quand,
                        "Fusion dans " + cib.get("cip") + " : réserve transférée", null);
                ligne(fusionId, "RESERVE", EMPLACEMENT_OFFICINE, null, "Réserve", plan.reserveTransferee, es.reserve,
                        ec.reserve, null, null);
            }
            for (FusionPlan.LotAction l : plan.lots) {
                if (l.additionne()) {
                    executer("UPDATE t_lot SET current_stock = COALESCE(current_stock,0) + ?1, dt_UPDATED = ?2"
                            + " WHERE lg_LOT_ID = ?3", l.lot.stock, quand, l.lotCibleId);
                    executer("UPDATE t_lot SET current_stock = 0, dt_UPDATED = ?1 WHERE lg_LOT_ID = ?2", quand,
                            l.lot.id);
                } else {
                    executer("UPDATE t_lot SET lg_FAMILLE_ID = ?1, dt_UPDATED = ?2 WHERE lg_LOT_ID = ?3", cibleId,
                            quand, l.lot.id);
                }
                ligne(fusionId, "LOT", l.lot.id, l.lotCibleId, "Lot " + StringUtils.defaultString(l.lot.numero),
                        l.lot.stock, l.lot.stock, l.additionne() ? l.stockLotCibleAvant : null, null, null);
            }
            for (FusionPlan.CodeAction c : plan.codes) {
                if (c.deplace()) {
                    executer("UPDATE t_famille_grossiste SET lg_FAMILLE_ID = ?1, str_CODE_ARTICLE = ?2, dt_UPDATED = ?3"
                            + " WHERE lg_FAMILLE_GROSSISTE_ID = ?4", cibleId, c.codeNettoye, quand, c.code.id);
                    ligne(fusionId, "CODE_GROSSISTE", c.code.id, null, nomGrossiste(c.code.grossisteId), null, null,
                            null, c.code.code, c.codeNettoye);
                } else {
                    executer("UPDATE t_famille_grossiste SET str_STATUT = 'disable', dt_UPDATED = ?1"
                            + " WHERE lg_FAMILLE_GROSSISTE_ID = ?2", quand, c.code.id);
                    // valeur d'avant la fusion (et non la valeur intermediaire laissee par une autre ligne de la
                    // source)
                    String avantCible = codeAvant(c.ligneCible.id, es, ec);
                    if (!Objects.equals(avantCible, c.codeCibleApres)) {
                        executer(
                                "UPDATE t_famille_grossiste SET str_CODE_ARTICLE = ?1, dt_UPDATED = ?2"
                                        + " WHERE lg_FAMILLE_GROSSISTE_ID = ?3",
                                c.codeCibleApres, quand, c.ligneCible.id);
                    }
                    ligne(fusionId, "CODE_REMPLACE", c.code.id, c.ligneCible.id, nomGrossiste(c.code.grossisteId), null,
                            null, null, avantCible, c.codeCibleApres);
                    if (c.codeNettoye != null && !c.codeNettoye.equals(c.codeCibleApres)) {
                        ligne(fusionId, "CODE_SECONDAIRE", c.code.id, null, nomGrossiste(c.code.grossisteId), null,
                                null, null, c.code.code, c.codeNettoye);
                    }
                }
            }
            if (plan.cip2CibleApres != null) {
                executer("UPDATE t_famille SET int_CIP2 = ?1 WHERE lg_FAMILLE_ID = ?2", plan.cip2CibleApres, cibleId);
                ligne(fusionId, "CODE_SECONDAIRE", sourceId, cibleId, "Code de la fiche absorbée", null, null, null,
                        (String) cib.get("cip2"), plan.cip2CibleApres);
            }
            if (plan.eanCibleApres != null) {
                executer("UPDATE t_famille SET int_EAN13 = ?1 WHERE lg_FAMILLE_ID = ?2", plan.eanCibleApres, cibleId);
                ligne(fusionId, "EAN", sourceId, cibleId, "EAN", null, null, null, (String) cib.get("ean"),
                        plan.eanCibleApres);
            }
            executer(
                    "UPDATE t_famille SET int_PRICE = ?1, int_PAF = ?2, lg_CODE_TVA_ID = ?3, dt_UPDATED = ?4,"
                            + " VERSION = COALESCE(VERSION,0) + 1 WHERE lg_FAMILLE_ID = ?5",
                    prixCible, pafCible, retenu.get("tva"), quand, cibleId);
            executer(
                    "UPDATE t_famille SET str_STATUT = 'disable', int_CIP = ?1, str_DESCRIPTION = ?2, dt_UPDATED = ?3,"
                            + " VERSION = COALESCE(VERSION,0) + 1 WHERE lg_FAMILLE_ID = ?4",
                    plan.cipSourceNettoye == null ? src.get("cip") : plan.cipSourceNettoye,
                    mention(FusionPlan.nettoyer((String) cib.get("cip")), quand, nomUtilisateur(user)), quand,
                    sourceId);

            String desc = "Fusion de la fiche " + src.get("cip") + " " + src.get("nom") + " dans " + cib.get("cip")
                    + " " + cib.get("nom") + " (" + plan.quantiteTotale() + " unité(s) transférée(s))";
            journal(user, fusionId, sourceId, cibleId, desc);
            return new JSONObject().put("success", true).put("fusionId", fusionId).put("msg", desc);
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "fusion " + sourceId + " -> " + cibleId, e);
            ctx.setRollbackOnly();
            return new JSONObject().put("success", false).put("msg", "La fusion n'a pas pu être enregistrée.");
        }
    }

    /**
     * Journal des evenements : une ligne par fiche (reference = identifiant de la fiche), pour qu'elle sorte dans
     * l'historique de la cible comme de la source ; l'identifiant de la fusion est dans le texte.
     */
    private void journal(TUser user, String fusionId, String sourceId, String cibleId, String desc) {
        TFamille cible = em.find(TFamille.class, cibleId);
        logService.journaliser(user, cibleId, desc + " - fusion " + fusionId, TypeLog.FUSION_PRODUIT, cible, null);
        logService.journaliser(user, sourceId, desc + " - fusion " + fusionId, TypeLog.FUSION_PRODUIT, cible, null);
    }

    private static String codeAvant(String ligneId, FusionPlan.Fiche es, FusionPlan.Fiche ec) {
        for (FusionPlan.Fiche f : List.of(ec, es)) {
            for (FusionPlan.Code c : f.codes) {
                if (c.id.equals(ligneId)) {
                    return c.code;
                }
            }
        }
        return null;
    }

    private String lireCode(String familleGrossisteId) {
        List<Object[]> l = lignes("SELECT str_CODE_ARTICLE FROM t_famille_grossiste WHERE lg_FAMILLE_GROSSISTE_ID = ?1",
                familleGrossisteId);
        return l.isEmpty() ? null : s(l.get(0)[0]);
    }

    // ------------------------------------------------------------------ annulation

    /** Raison qui empeche l'annulation, ou null. */
    String refusAnnulation(Object[] f) {
        String id = s(f[0]), sourceId = s(f[1]), cibleId = s(f[2]);
        Timestamp quand = (Timestamp) f[3];
        if (!ETAT_FAITE.equals(s(f[4]))) {
            return "Cette fusion est déjà annulée.";
        }
        if (compte("SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (?1, ?2) AND createdAt >= ?3"
                + " AND NOT ((pkey = ?4 OR pkey LIKE CONCAT(?4, '-%')) AND typeMvt IN ('" + MVT_FUSION_SORTIE + "','"
                + MVT_FUSION_ENTREE + "'))", cibleId, sourceId, quand, id) > 0) {
            return "Le stock de la fiche gardée a bougé depuis la fusion : annulation impossible.";
        }
        if (compte(
                "SELECT COUNT(*) FROM t_fusion_produit WHERE id <> ?1 AND etat = ?2 AND date_fusion >= ?3"
                        + " AND (source_id IN (?4, ?5) OR cible_id IN (?4, ?5))",
                id, ETAT_FAITE, quand, sourceId, cibleId) > 0) {
            return "Une autre fusion a eu lieu depuis sur l'une des deux fiches : l'annuler d'abord.";
        }
        String modifiee = ficheModifieeDepuis(id, sourceId, cibleId);
        if (modifiee != null) {
            return modifiee;
        }
        for (Object[] l : lignes(
                "SELECT reference_id, quantite, stock_source_avant, stock_cible_avant FROM t_fusion_produit_ligne"
                        + " WHERE fusion_id = ?1 AND nature = 'STOCK'",
                id)) {
            long stockCible = compte("SELECT COALESCE(SUM(int_NUMBER_AVAILABLE),0) FROM t_famille_stock"
                    + " WHERE lg_FAMILLE_ID = ?1 AND lg_EMPLACEMENT_ID = ?2", cibleId, s(l[0]));
            long stockSource = compte("SELECT COALESCE(SUM(int_NUMBER_AVAILABLE),0) FROM t_famille_stock"
                    + " WHERE lg_FAMILLE_ID = ?1 AND lg_EMPLACEMENT_ID = ?2", sourceId, s(l[0]));
            if (stockCible != n(l[3]) + n(l[1]) || stockSource != n(l[2]) - n(l[1])) {
                return "Le stock a changé depuis la fusion : annulation impossible.";
            }
        }
        return null;
    }

    /**
     * Contre-verification du 13/12, point 4 : l'annulation reecrit le prix, la TVA, le code secondaire, l'EAN de la
     * fiche gardee, la reserve et la fiche absorbee. Si l'une de ces valeurs a change depuis la fusion, l'annulation
     * ecraserait une saisie posterieure : elle est refusee.
     */
    private String ficheModifieeDepuis(String id, String sourceId, String cibleId) {
        List<Object[]> fp = lignes("SELECT prix_choisi, paf_choisi, tva_choisie, cible_cip2_avant, cible_ean_avant"
                + " FROM t_fusion_produit WHERE id = ?1", id);
        List<Object[]> fc = lignes("SELECT int_PRICE, int_PAF, lg_CODE_TVA_ID, int_CIP2, int_EAN13 FROM t_famille"
                + " WHERE lg_FAMILLE_ID = ?1", cibleId);
        List<Object[]> fs = lignes("SELECT str_STATUT FROM t_famille WHERE lg_FAMILLE_ID = ?1", sourceId);
        if (fp.isEmpty() || fc.isEmpty() || fs.isEmpty()) {
            return "Fiche introuvable : annulation impossible.";
        }
        Object[] t = fp.get(0), c = fc.get(0);
        String cip2 = s(t[3]), ean = s(t[4]);
        Integer reserveCible = null, reserveSource = null;
        for (Object[] l : lignes("SELECT nature, reference_id, valeur_apres, quantite, stock_source_avant,"
                + " stock_cible_avant FROM t_fusion_produit_ligne WHERE fusion_id = ?1"
                + " AND nature IN ('CODE_SECONDAIRE', 'EAN', 'RESERVE')", id)) {
            if ("EAN".equals(s(l[0]))) {
                ean = s(l[2]);
            } else if ("CODE_SECONDAIRE".equals(s(l[0])) && sourceId.equals(s(l[1]))) {
                cip2 = s(l[2]);
            } else if ("RESERVE".equals(s(l[0]))) {
                reserveCible = n(l[5]) + n(l[3]);
                reserveSource = n(l[4]) - n(l[3]);
            }
        }
        boolean change = n(c[0]) != n(t[0]) || n(c[1]) != n(t[1]) || !Objects.equals(s(c[2]), s(t[2]))
                || !Objects.equals(StringUtils.trimToNull(s(c[3])), StringUtils.trimToNull(cip2))
                || !Objects.equals(StringUtils.trimToNull(s(c[4])), StringUtils.trimToNull(ean))
                || !"disable".equals(s(fs.get(0)[0]));
        if (!change && reserveCible != null) {
            String r = "SELECT COALESCE(SUM(int_NUMBER),0) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = ?1"
                    + " AND lg_TYPE_STOCK_ID = ?2 AND lg_EMPLACEMENT_ID = ?3";
            change = compte(r, cibleId, TYPE_STOCK_RESERVE, EMPLACEMENT_OFFICINE) != reserveCible
                    || compte(r, sourceId, TYPE_STOCK_RESERVE, EMPLACEMENT_OFFICINE) != reserveSource;
        }
        return change
                ? "Une des deux fiches a été modifiée depuis la fusion (prix, TVA, codes, EAN, réserve ou statut) :"
                        + " annulation impossible."
                : null;
    }

    /**
     * Fiches source et cible d'une fusion (elles ne changent jamais), lues dans une transaction a part : l'annulation
     * prend ensuite ses verrous (fiches, puis fusion) sans que cette lecture fige la vue de sa transaction avant
     * l'attente des verrous (le controle « le stock a bouge depuis la fusion » doit voir ce qui a ete valide pendant).
     */
    @javax.ejb.TransactionAttribute(javax.ejb.TransactionAttributeType.REQUIRES_NEW)
    public String[] fichesDeLaFusion(String fusionId) {
        List<Object[]> l = lignes("SELECT source_id, cible_id FROM t_fusion_produit WHERE id = ?1", fusionId);
        return l.isEmpty() ? null : new String[] { s(l.get(0)[0]), s(l.get(0)[1]) };
    }

    /** Annule une fusion par les mouvements inverses, tant que rien n'a bouge sur la cible. */
    public JSONObject annuler(TUser user, String fusionId) {
        if (user == null) {
            return new JSONObject().put("success", false).put("msg", "Veuillez vous connecter");
        }
        try {
            /*
             * Codex 6 : les fiches d'abord, la fusion ensuite, comme la fusion, le rattrapage d'UG et l'annulation
             * d'une facture (fiche verrouillee, puis fusion en lecture verrouillante). Dans l'ordre inverse, une
             * annulation de fusion et un rattrapage d'UG simultanes s'interbloquaient (erreur 1213, transaction
             * interrompue).
             */
            String[] deux = ctx.getBusinessObject(FusionProduitService.class).fichesDeLaFusion(fusionId);
            if (deux == null) {
                return new JSONObject().put("success", false).put("msg", "Fusion introuvable.");
            }
            String sourceId = deux[0], cibleId = deux[1];
            verrouillerProduits(em, List.of(sourceId, cibleId));
            List<Object[]> l = lignes(
                    "SELECT id, source_id, cible_id, date_fusion, etat, prix_avant, paf_avant, tva_avant,"
                            + " source_statut_avant, source_desc_avant, source_cip_avant, cible_cip2_avant, cible_ean_avant,"
                            + " prix_choisi, paf_choisi FROM t_fusion_produit WHERE id = ?1 FOR UPDATE",
                    fusionId);
            if (l.isEmpty()) {
                return new JSONObject().put("success", false).put("msg", "Fusion introuvable.");
            }
            Object[] f = l.get(0);
            etat(sourceId, fiche(sourceId, false), true);
            etat(cibleId, fiche(cibleId, false), true);
            String refus = refusAnnulation(f);
            if (refus != null) {
                return new JSONObject().put("success", false).put("msg", refus);
            }
            Timestamp quand = Timestamp.valueOf(LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS));
            if (!quand.after((Timestamp) f[3])) {
                quand = new Timestamp(((Timestamp) f[3]).getTime() + 1000);
            }
            String userId = user.getLgUSERID();
            Map<String, Object> src = fiche(sourceId, false);
            for (Object[] li : lignes("SELECT nature, reference_id, reference_cible, quantite, stock_source_avant,"
                    + " stock_cible_avant, valeur_avant, valeur_apres FROM t_fusion_produit_ligne WHERE fusion_id = ?1"
                    + " ORDER BY CASE nature WHEN 'CODE_REMPLACE' THEN 0 WHEN 'CODE_GROSSISTE' THEN 1 ELSE 2 END",
                    fusionId)) {
                String nature = s(li[0]), ref = s(li[1]), refCible = s(li[2]);
                int q = n(li[3]);
                switch (nature) {
                case "STOCK":
                    int cibAvant = n(li[5]) + q, srcAvant = n(li[4]) - q;
                    ajouterStock(cibleId, ref, -q, quand);
                    ajouterStock(sourceId, ref, q, quand);
                    int ugRendue = s(li[6]) == null ? 0 : Integer.parseInt(s(li[6]));
                    ajouterUg(cibleId, ref, -ugRendue);
                    ajouterUg(sourceId, ref, ugRendue);
                    mouvement(fusionId, MVT_ANNUL_FUSION_ENTREE, cibleId, ref, userId, q, cibAvant, cibAvant - q,
                            n(f[13]), n(f[14]), quand);
                    mouvement(fusionId, MVT_ANNUL_FUSION_SORTIE, sourceId, ref, userId, q, srcAvant, srcAvant + q,
                            (Integer) src.get("prix"), (Integer) src.get("paf"), quand);
                    break;
                case "RESERVE":
                    int resCible = reserve(cibleId), resSource = reserve(sourceId);
                    ajouterReserve(cibleId, cibleId, -q, quand);
                    ajouterReserve(sourceId, cibleId, q, quand);
                    // chaque mouvement inverse porte le mouvement de fusion qu'il defait (filtre Annule / Annulation)
                    mouvementReserve(cibleId, userId, resCible, resCible - q, quand,
                            "Annulation de fusion : réserve rendue", mouvementReserveFusion(cibleId, (Timestamp) f[3]));
                    mouvementReserve(sourceId, userId, resSource, resSource + q, quand,
                            "Annulation de fusion : réserve revenue",
                            mouvementReserveFusion(sourceId, (Timestamp) f[3]));
                    break;
                case "LOT":
                    if (refCible != null) {
                        executer("UPDATE t_lot SET current_stock = COALESCE(current_stock,0) - ?1, dt_UPDATED = ?2"
                                + " WHERE lg_LOT_ID = ?3", q, quand, refCible);
                        executer("UPDATE t_lot SET current_stock = ?1, dt_UPDATED = ?2 WHERE lg_LOT_ID = ?3", q, quand,
                                ref);
                    } else {
                        executer("UPDATE t_lot SET lg_FAMILLE_ID = ?1, dt_UPDATED = ?2 WHERE lg_LOT_ID = ?3", sourceId,
                                quand, ref);
                    }
                    break;
                case "CODE_GROSSISTE":
                    executer("UPDATE t_famille_grossiste SET lg_FAMILLE_ID = ?1, str_CODE_ARTICLE = ?2, dt_UPDATED = ?3"
                            + " WHERE lg_FAMILLE_GROSSISTE_ID = ?4", sourceId, s(li[6]), quand, ref);
                    break;
                case "CODE_REMPLACE":
                    executer("UPDATE t_famille_grossiste SET str_STATUT = 'enable', dt_UPDATED = ?1"
                            + " WHERE lg_FAMILLE_GROSSISTE_ID = ?2", quand, ref);
                    executer("UPDATE t_famille_grossiste SET str_CODE_ARTICLE = ?1, dt_UPDATED = ?2"
                            + " WHERE lg_FAMILLE_GROSSISTE_ID = ?3", s(li[6]), quand, refCible);
                    break;
                default:
                    break;
                }
            }
            executer(
                    "UPDATE t_famille SET int_PRICE = ?1, int_PAF = ?2, lg_CODE_TVA_ID = ?3, int_CIP2 = ?4, int_EAN13 = ?5,"
                            + " dt_UPDATED = ?6, VERSION = COALESCE(VERSION,0) + 1 WHERE lg_FAMILLE_ID = ?7",
                    f[5], f[6], f[7], f[11], f[12], quand, cibleId);
            executer(
                    "UPDATE t_famille SET str_STATUT = ?1, str_DESCRIPTION = ?2, int_CIP = ?3, dt_UPDATED = ?4,"
                            + " VERSION = COALESCE(VERSION,0) + 1 WHERE lg_FAMILLE_ID = ?5",
                    f[8], f[9], f[10], quand, sourceId);
            executer(
                    "UPDATE t_fusion_produit SET etat = ?1, date_annulation = ?2, user_annulation_id = ?3 WHERE id = ?4",
                    ETAT_ANNULEE, quand, userId, fusionId);
            String desc = "Annulation de la fusion de la fiche " + src.get("cip") + " " + src.get("nom");
            journal(user, fusionId, sourceId, cibleId, desc);
            return new JSONObject().put("success", true).put("msg", desc);
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "annulation fusion " + fusionId, e);
            ctx.setRollbackOnly();
            return new JSONObject().put("success", false).put("msg", "L'annulation n'a pas pu être enregistrée.");
        }
    }

    // ------------------------------------------------------------------ historique

    /** Fusions ou la fiche est cible ou source, avec leurs lignes, et si l'annulation est encore possible. */
    public JSONObject historique(String produitId) {
        JSONArray a = new JSONArray();
        for (Object[] f : lignes("SELECT fp.id, fp.source_id, fp.cible_id, fp.date_fusion, fp.etat, fp.source_cip,"
                + " fp.source_nom, fp.cible_cip, fp.cible_nom, u.str_LOGIN AS login_fusion, fp.date_annulation, ua.str_LOGIN AS login_annulation,"
                + " fp.prix_avant, fp.prix_choisi, fp.paf_avant, fp.paf_choisi, fp.tva_avant, fp.tva_choisie"
                + " FROM t_fusion_produit fp LEFT JOIN t_user u ON u.lg_USER_ID = fp.user_id"
                + " LEFT JOIN t_user ua ON ua.lg_USER_ID = fp.user_annulation_id"
                + " WHERE fp.source_id = ?1 OR fp.cible_id = ?1 ORDER BY fp.date_fusion DESC", produitId)) {
            SimpleDateFormat fmt = new SimpleDateFormat("dd/MM/yyyy HH:mm");
            JSONObject o = new JSONObject().put("id", s(f[0])).put("sourceId", s(f[1])).put("cibleId", s(f[2]))
                    .put("date", fmt.format((Date) f[3])).put("etat", s(f[4])).put("sourceCip", s(f[5]))
                    .put("sourceNom", s(f[6])).put("cibleCip", s(f[7])).put("cibleNom", s(f[8]))
                    .put("utilisateur", s(f[9])).put("dateAnnulation", f[10] == null ? "" : fmt.format((Date) f[10]))
                    .put("utilisateurAnnulation", s(f[11])).put("role", produitId.equals(s(f[2])) ? "cible" : "source")
                    .put("prixAvant", n(f[12])).put("prixChoisi", n(f[13])).put("pafAvant", n(f[14]))
                    .put("pafChoisi", n(f[15])).put("tvaAvant", s(f[16])).put("tvaChoisie", s(f[17]));
            JSONArray lignes = new JSONArray();
            for (Object[] li : lignes(
                    "SELECT nature, libelle, quantite, valeur_avant, valeur_apres FROM t_fusion_produit_ligne"
                            + " WHERE fusion_id = ?1 ORDER BY nature, libelle",
                    s(f[0]))) {
                lignes.put(new JSONObject().put("nature", s(li[0])).put("libelle", s(li[1]))
                        .put("quantite", li[2] == null ? JSONObject.NULL : n(li[2]))
                        .put("avant", s(li[3]) == null ? "" : s(li[3])).put("apres", s(li[4]) == null ? "" : s(li[4])));
            }
            o.put("lignes", lignes);
            o.put("annulable", false);
            if (ETAT_FAITE.equals(s(f[4]))) {
                List<Object[]> brut = lignes(
                        "SELECT id, source_id, cible_id, date_fusion, etat FROM t_fusion_produit WHERE id = ?1",
                        s(f[0]));
                String r = refusAnnulation(brut.get(0));
                o.put("annulable", r == null).put("refusAnnulation", r == null ? "" : r);
            }
            a.put(o);
        }
        return new JSONObject().put("success", true).put("data", a);
    }

    /** Identifiants des fiches fusionnees (actives) dans ce produit, pour les statistiques « fiches fusionnees ». */
    public List<String> fichesFusionnees(String cibleId) {
        // en chaine : A fusionnee dans B, puis B dans C, donne A et B pour C, une fois chacune
        List<String> ids = new ArrayList<>();
        java.util.Deque<String> a = new java.util.ArrayDeque<>(List.of(cibleId));
        java.util.Set<String> vus = new java.util.HashSet<>(List.of(cibleId));
        while (!a.isEmpty()) {
            for (Object[] r : lignes("SELECT source_id FROM t_fusion_produit WHERE cible_id = ?1 AND etat = ?2",
                    a.poll(), ETAT_FAITE)) {
                if (vus.add(s(r[0]))) {
                    ids.add(s(r[0]));
                    a.add(s(r[0]));
                }
            }
        }
        return ids;
    }
}
