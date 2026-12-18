package rest.service.impl;

import commonTasks.dto.ArticleDTO;
import dal.TUser;
import enumeration.MargeEnum;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.DataReporingService;
import rest.service.ProduitService;

/**
 * Plan du 17/12, point 5 : liste des articles invendus, « Désactiver » (tout le resultat de la recherche, toutes les
 * pages, memes filtres que « Créer inventaire ») et « Annuler une désactivation » (n'importe quel lot).
 * <ul>
 * <li>administrateur ou super administrateur seulement, depuis l'officine principale (emplacement 1) : la desactivation
 * vaut pour toute l'officine ;</li>
 * <li>seuls les produits a stock nul sur tous les emplacements sont desactives ({@link DesactivationInvendus}) ;</li>
 * <li>chaque produit passe par la desactivation existante (fiche, liens grossiste, journal, notification) ;</li>
 * <li>le nombre annonce dans le bouton est renvoye : s'il a change entre les deux clics, rien n'est fait.</li>
 * </ul>
 */
@Stateless
public class DesactivationInvendusService {

    private static final Logger LOG = Logger.getLogger(DesactivationInvendusService.class.getName());
    static final String EMPLACEMENT_PRINCIPAL = "1";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private DataReporingService dataReporingService;
    @EJB
    private ProduitService produitService;
    @Resource
    private SessionContext sessionContext;

    /** Filtres de la recherche des invendus (ceux de l'ecran). */
    public static final class Filtres {
        public String dtStart, dtEnd, codeFamile, query, codeRayon, codeGrossiste;
        public int stock, nombreMois;
        public MargeEnum stockFiltre;

        String texte() {
            StringBuilder s = new StringBuilder("du ").append(dtStart).append(" au ").append(dtEnd);
            ajouter(s, "recherche", query);
            ajouter(s, "rayon", codeRayon);
            ajouter(s, "grossiste", codeGrossiste);
            ajouter(s, "famille", codeFamile);
            if (stockFiltre != null && stockFiltre != MargeEnum.ALL) {
                s.append(", stock ").append(stockFiltre).append(' ').append(stock);
            }
            if (nombreMois > 0) {
                s.append(", non vendus ").append(nombreMois).append(" mois apres entree");
            }
            return StringUtils.left(s.toString(), 1000);
        }

        private static void ajouter(StringBuilder s, String nom, String v) {
            if (StringUtils.isNotBlank(v)) {
                s.append(", ").append(nom).append(' ').append(v.trim());
            }
        }
    }

    /** Refus de droit, ou null. */
    public String refus(TUser u) {
        if (u == null || !bll.userManagement.user.estAdminOuSuperAdmin(u)) {
            return "Réservé aux administrateurs et super administrateurs.";
        }
        if (u.getLgEMPLACEMENTID() == null
                || !EMPLACEMENT_PRINCIPAL.equals(u.getLgEMPLACEMENTID().getLgEMPLACEMENTID())) {
            return "La désactivation vaut pour toute l'officine : elle se fait depuis l'officine principale.";
        }
        return null;
    }

    /** Compte avant le premier clic : a desactiver, gardes (avec stock), deja inactifs. */
    public JSONObject apercu(Filtres f, TUser u) {
        String refus = refus(u);
        if (refus != null) {
            return new JSONObject().put("success", false).put("msg", refus);
        }
        DesactivationInvendus.Partage p = partage(f, u, null);
        return new JSONObject().put("success", true).put("aDesactiver", p.aDesactiver.size())
                .put("avecStock", p.avecStock.size()).put("dejaInactifs", p.dejaInactifs.size())
                .put("question", DesactivationInvendus.question(p.aDesactiver.size(), p.avecStock.size()));
    }

    /** Second clic : desactivation du lot, si le nombre n'a pas change. Tout ou rien. */
    public JSONObject desactiver(Filtres f, int attendu, TUser u) {
        String refus = refus(u);
        if (refus != null) {
            return new JSONObject().put("success", false).put("msg", refus);
        }
        Map<String, String[]> noms = new HashMap<>();
        DesactivationInvendus.Partage p = partage(f, u, noms);
        if (p.aDesactiver.isEmpty()) {
            return new JSONObject().put("success", false).put("msg",
                    "Aucun produit à stock nul à désactiver dans cette recherche.");
        }
        if (p.aDesactiver.size() != attendu) {
            return new JSONObject().put("success", false).put("change", true).put("aDesactiver", p.aDesactiver.size())
                    .put("msg", "La liste a changé : " + p.aDesactiver.size()
                            + " produit(s) à désactiver à présent. Rien n'a été désactivé, recliquez.");
        }
        String lot = UUID.randomUUID().toString();
        em.createNativeQuery(
                "INSERT INTO t_desactivation_invendus_lot (id, dt_created, user_id, poste, filtres, nb_desactives,"
                        + " nb_avec_stock) VALUES (?1, NOW(), ?2, ?3, ?4, ?5, ?6)")
                .setParameter(1, lot).setParameter(2, u.getLgUSERID()).setParameter(3, poste())
                .setParameter(4, f.texte()).setParameter(5, p.aDesactiver.size()).setParameter(6, p.avecStock.size())
                .executeUpdate();
        for (String id : p.aDesactiver) {
            JSONObject r = produitService.desactiverProduitDesactive(id, u);
            if (!r.optBoolean("success")) {
                sessionContext.setRollbackOnly();
                return new JSONObject().put("success", false).put("msg",
                        "Désactivation impossible (" + nom(noms, id) + ") : rien n'a été désactivé.");
            }
            String[] n = noms.get(id);
            em.createNativeQuery("INSERT INTO t_desactivation_invendus_produit (lot_id, famille_id, cip, nom)"
                    + " VALUES (?1, ?2, ?3, ?4)").setParameter(1, lot).setParameter(2, id)
                    .setParameter(3, n == null ? null : n[0])
                    .setParameter(4, n == null ? null : StringUtils.left(n[1], 255)).executeUpdate();
        }
        LOG.log(Level.INFO, "invendus : lot {0}, {1} produit(s) desactive(s), {2} garde(s) avec stock, par {3}",
                new Object[] { lot, p.aDesactiver.size(), p.avecStock.size(), u.getStrLOGIN() });
        return new JSONObject().put("success", true).put("lotId", lot).put("desactives", p.aDesactiver.size())
                .put("avecStock", p.avecStock.size()).put("msg", p.aDesactiver.size() + " produit(s) désactivé(s)"
                        + (p.avecStock.isEmpty() ? "" : ", " + p.avecStock.size() + " gardé(s) avec stock") + ".");
    }

    /** Les lots, du plus recent au plus ancien (50 au plus). */
    @SuppressWarnings("unchecked")
    public JSONObject lots(TUser u) {
        String refus = refus(u);
        if (refus != null) {
            return new JSONObject().put("success", false).put("msg", refus);
        }
        JSONArray l = new JSONArray();
        for (Object[] r : (List<Object[]>) em
                .createNativeQuery("SELECT l.id, DATE_FORMAT(l.dt_created, '%d/%m/%Y %H:%i'),"
                        + " CONCAT_WS(' ', u.str_FIRST_NAME, u.str_LAST_NAME), l.filtres, l.nb_desactives, l.nb_avec_stock,"
                        + " DATE_FORMAT(l.dt_annule, '%d/%m/%Y %H:%i'), l.nb_reactives,"
                        + " (SELECT COUNT(*) FROM t_desactivation_invendus_produit p JOIN t_famille f ON f.lg_FAMILLE_ID = p.famille_id"
                        /* encore desactives par CE lot : un produit repris par un lot plus recent n'y compte plus */
                        + " WHERE p.lot_id = l.id AND f.str_STATUT = 'disable' AND p.lot_id = (SELECT p2.lot_id"
                        + " FROM t_desactivation_invendus_produit p2 JOIN t_desactivation_invendus_lot l2 ON l2.id = p2.lot_id"
                        + " WHERE p2.famille_id = p.famille_id AND (l2.dt_annule IS NULL OR l2.id = l.id)"
                        + " ORDER BY l2.dt_created DESC, l2.id = l.id DESC LIMIT 1)), l.poste, l.annule_poste,"
                        + " CONCAT_WS(' ', ua.str_FIRST_NAME, ua.str_LAST_NAME)"
                        + " FROM t_desactivation_invendus_lot l LEFT JOIN t_user u ON u.lg_USER_ID = l.user_id"
                        + " LEFT JOIN t_user ua ON ua.lg_USER_ID = l.annule_par"
                        + " ORDER BY l.dt_created DESC LIMIT 50")
                .getResultList()) {
            l.put(new JSONObject().put("id", r[0]).put("date", r[1])
                    .put("par", StringUtils.defaultString((String) r[2]))
                    .put("filtres", StringUtils.defaultString((String) r[3])).put("desactives", nombre(r[4]))
                    .put("avecStock", nombre(r[5])).put("annuleLe", r[6] == null ? JSONObject.NULL : r[6])
                    .put("reactives", r[7] == null ? JSONObject.NULL : nombre(r[7]))
                    .put("encoreDesactives", nombre(r[8])).put("poste", StringUtils.defaultString((String) r[9]))
                    .put("annulePoste", StringUtils.defaultString((String) r[10]))
                    .put("annulePar", StringUtils.defaultString((String) r[11]).trim()));
        }
        return new JSONObject().put("success", true).put("data", l);
    }

    /** Annulation d'un lot : reactive ses produits encore desactives. Un lot ne s'annule qu'une fois. */
    @SuppressWarnings("unchecked")
    public JSONObject annuler(String lotId, TUser u) {
        String refus = refus(u);
        if (refus != null) {
            return new JSONObject().put("success", false).put("msg", refus);
        }
        List<Object[]> lot = em
                .createNativeQuery(
                        "SELECT id, dt_annule FROM t_desactivation_invendus_lot WHERE id = ?1" + " FOR UPDATE")
                .setParameter(1, lotId).getResultList();
        if (lot.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Désactivation introuvable.");
        }
        if (lot.get(0)[1] != null) {
            return new JSONObject().put("success", false).put("msg", "Cette désactivation a déjà été annulée.");
        }
        Map<String, String> statuts = new LinkedHashMap<>();
        Map<String, String> dernierLot = new HashMap<>();
        /* derniere desactivation non annulee de chaque produit du lot (un lot plus recent garde sa decision) */
        for (Object[] r : (List<Object[]>) em.createNativeQuery("SELECT p.famille_id, f.str_STATUT,"
                + " (SELECT p2.lot_id FROM t_desactivation_invendus_produit p2 JOIN t_desactivation_invendus_lot l2"
                + " ON l2.id = p2.lot_id WHERE p2.famille_id = p.famille_id AND l2.dt_annule IS NULL"
                + " ORDER BY l2.dt_created DESC, l2.id = ?1 DESC LIMIT 1)"
                + " FROM t_desactivation_invendus_produit p LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = p.famille_id"
                + " WHERE p.lot_id = ?1").setParameter(1, lotId).getResultList()) {
            statuts.put((String) r[0], (String) r[1]);
            if (r[2] != null) {
                dernierLot.put((String) r[0], (String) r[2]);
            }
        }
        List<String> ids = DesactivationInvendus.aReactiver(lotId, statuts.keySet(), statuts, dernierLot);
        for (String id : ids) {
            JSONObject r = produitService.activerProduitDesactive(id, u);
            if (!r.optBoolean("success")) {
                sessionContext.setRollbackOnly();
                return new JSONObject().put("success", false).put("msg",
                        "Réactivation impossible : rien n'a été réactivé.");
            }
        }
        em.createNativeQuery("UPDATE t_desactivation_invendus_lot SET dt_annule = NOW(), annule_par = ?2,"
                + " nb_reactives = ?3, annule_poste = ?4 WHERE id = ?1").setParameter(1, lotId)
                .setParameter(2, u.getLgUSERID()).setParameter(3, ids.size()).setParameter(4, poste()).executeUpdate();
        int restes = statuts.size() - ids.size();
        return new JSONObject().put("success", true).put("reactives", ids.size()).put("ignores", restes).put("msg",
                ids.size() + " produit(s) réactivé(s)" + (restes > 0 ? ", " + restes
                        + " déjà réactivé(s), supprimé(s) ou désactivé(s) depuis par une désactivation plus récente"
                        : "") + ".");
    }

    /** Resultat de la recherche partage selon le statut et le stock total ; noms (CIP, libelle) si demandes. */
    @SuppressWarnings("unchecked")
    private DesactivationInvendus.Partage partage(Filtres f, TUser u, Map<String, String[]> noms) {
        List<ArticleDTO> articles = dataReporingService.articlesInvendusTous(f.dtStart, f.dtEnd, f.codeFamile, f.query,
                u, f.codeRayon, f.codeGrossiste, f.stock, f.stockFiltre, f.nombreMois);
        List<String> ids = new ArrayList<>();
        for (ArticleDTO a : articles) {
            if (a.getId() != null && !ids.contains(a.getId())) {
                ids.add(a.getId());
            }
        }
        Map<String, DesactivationInvendus.Candidat> parId = new HashMap<>();
        for (int i = 0; i < ids.size(); i += 500) {
            List<String> tranche = ids.subList(i, Math.min(ids.size(), i + 500));
            for (Object[] r : (List<Object[]>) em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.str_STATUT,"
                    /* stock hors compensation : nul seulement si chaque emplacement est a 0 (Codex, 18/12) */
                    + " (SELECT IFNULL(SUM(ABS(s.int_NUMBER_AVAILABLE)), 0) FROM t_famille_stock s"
                    + " WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID), f.int_CIP, f.str_NAME FROM t_famille f"
                    + " WHERE f.lg_FAMILLE_ID IN (?1)").setParameter(1, tranche).getResultList()) {
                parId.put((String) r[0],
                        new DesactivationInvendus.Candidat((String) r[0], (String) r[1], nombre(r[2])));
                if (noms != null) {
                    noms.put((String) r[0], new String[] { (String) r[3], (String) r[4] });
                }
            }
        }
        List<DesactivationInvendus.Candidat> candidats = new ArrayList<>();
        for (String id : ids) {
            if (parId.containsKey(id)) {
                candidats.add(parId.get(id));
            }
        }
        return DesactivationInvendus.partager(candidats);
    }

    /** Q4 bis : poste de la demande (nom declare ou resolu, sinon adresse), 100 caracteres au plus. */
    private static String poste() {
        String p = StringUtils.defaultIfBlank(util.ContexteRequete.poste(), util.ContexteRequete.ip());
        return StringUtils.left(p, 100);
    }

    private static String nom(Map<String, String[]> noms, String id) {
        String[] n = noms.get(id);
        return n == null ? id : n[0] + " " + n[1];
    }

    private static long nombre(Object o) {
        return o instanceof Number ? ((Number) o).longValue() : 0L;
    }
}
