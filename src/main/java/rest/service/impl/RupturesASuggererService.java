package rest.service.impl;

import commonTasks.dto.VenteDetailsDTO;
import dal.TFamille;
import dal.TUser;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.SuggestionService;

/**
 * Plan du 27/12, point 7 : produits a stock zero du tableau de bord, sur la periode choisie, a cocher puis a suggerer.
 * Memes produits que la tuile « Ruptures » (stock nul ou negatif, actifs, hors articles detail, vendus sur la periode).
 * Un produit deja en commande ou en suggestion est signale ; la quantite est le calcul habituel de reapprovisionnement
 * (seuil, code gestion), modifiable ensuite dans la suggestion.
 */
@Stateless
public class RupturesASuggererService {

    /** Lignes montrees au plus ; au-dela, l'ecran le dit et invite a reduire la periode. */
    static final int MAX_LIGNES = 1000;
    /** Une suggestion exportee ou envoyee vaut commande pendant ce nombre de jours (KEY_PREVISION_JOURS_EN_COURS). */
    static final int JOURS_COMMANDEE = 45;
    static final int JOURS_PAR_DEFAUT = 90;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @EJB
    private SuggestionService suggestionService;

    /** Periode lue : absente = les 90 jours de la tuile ; bornes inversees remises dans l'ordre. */
    static LocalDate[] periode(String du, String au, LocalDate aujourdhui) {
        LocalDate a = RuptureManuelleService.date(au), d = RuptureManuelleService.date(du);
        a = a == null ? aujourdhui : a;
        d = d == null ? a.minusDays(JOURS_PAR_DEFAUT) : d;
        return d.isAfter(a) ? new LocalDate[] { a, d } : new LocalDate[] { d, a };
    }

    /** « commande » l'emporte sur « suggestion » ; vide = libre. */
    static String etat(boolean enCommande, boolean enSuggestion) {
        return enCommande ? "commande" : enSuggestion ? "suggestion" : "";
    }

    @SuppressWarnings("unchecked")
    public JSONObject liste(String emplacementId, String du, String au) {
        LocalDate[] p = periode(du, au, LocalDate.now());
        List<Object[]> lus = em.createNativeQuery(
                "SELECT f.lg_FAMILLE_ID, f.str_NAME, f.int_CIP, x.derniere, x.vendu, g.str_LIBELLE, s.int_NUMBER_AVAILABLE"
                        + " FROM (SELECT d.lg_FAMILLE_ID AS famille, MAX(p.dt_UPDATED) AS derniere, SUM(d.int_QUANTITY) AS vendu"
                        + "   FROM t_preenregistrement p"
                        + "   JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
                        + "   WHERE p.dt_UPDATED >= ?2 AND p.dt_UPDATED < ?3 AND p.str_STATUT = 'is_Closed'"
                        + "   AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 GROUP BY d.lg_FAMILLE_ID) x"
                        + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = x.famille AND s.lg_EMPLACEMENT_ID = ?1"
                        + "   AND s.int_NUMBER_AVAILABLE <= 0"
                        + " JOIN t_famille f ON f.lg_FAMILLE_ID = x.famille AND f.str_STATUT = 'enable'"
                        + "   AND COALESCE(f.bool_DECONDITIONNE, 0) = 0"
                        + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID"
                        + " ORDER BY x.derniere DESC, f.str_NAME LIMIT " + (MAX_LIGNES + 1))
                .setParameter(1, emplacementId).setParameter(2, Timestamp.valueOf(p[0].atStartOfDay()))
                .setParameter(3, Timestamp.valueOf(p[1].plusDays(1).atStartOfDay())).getResultList();
        boolean tronque = lus.size() > MAX_LIGNES;
        if (tronque) {
            lus = lus.subList(0, MAX_LIGNES);
        }
        List<String> ids = new ArrayList<>();
        lus.forEach(r -> ids.add(String.valueOf(r[0])));
        Map<String, String> etats = etats(ids);
        JSONArray a = new JSONArray();
        for (Object[] r : lus) {
            a.put(new JSONObject().put("id", r[0]).put("libelle", texte(r[1])).put("cip", texte(r[2]))
                    .put("derniereVente",
                            r[3] == null ? "" : ((Timestamp) r[3]).toLocalDateTime().toLocalDate().toString())
                    .put("vendu", entier(r[4])).put("grossiste", texte(r[5])).put("stock", entier(r[6]))
                    .put("etat", etats.getOrDefault(String.valueOf(r[0]), "")));
        }
        return new JSONObject().put("success", true).put("du", p[0].toString()).put("au", p[1].toString())
                .put("tronque", tronque).put("data", a);
    }

    /**
     * Deja en commande : ligne d'une commande active non recue (meme regle que la suggestion automatique), bon de
     * livraison pas encore entre en stock, ou suggestion deja commandee depuis peu. En suggestion : ligne d'une
     * suggestion pas encore commandee.
     */
    private Map<String, String> etats(Collection<String> ids) {
        Map<String, String> e = new HashMap<>();
        if (ids.isEmpty()) {
            return e;
        }
        List<String> enCommande = produits("SELECT DISTINCT d.lg_FAMILLE_ID FROM t_order_detail d"
                + " JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID WHERE d.lg_FAMILLE_ID IN ?1"
                + " AND o.str_STATUT IN ('is_Process', 'pharma') AND COALESCE(o.recu, 0) = 0", ids);
        enCommande.addAll(produits("SELECT DISTINCT d.lg_FAMILLE_ID FROM t_bon_livraison_detail d"
                + " JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID"
                + " WHERE d.lg_FAMILLE_ID IN ?1 AND b.str_STATUT = 'enable'", ids));
        enCommande.addAll(produits("SELECT DISTINCT d.lg_FAMILLE_ID FROM t_suggestion_order_details d"
                + " JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID"
                + " WHERE d.lg_FAMILLE_ID IN ?1 AND s.str_STATUT = 'commandee' AND s.dt_COMMANDEE >= NOW() - INTERVAL "
                + JOURS_COMMANDEE + " DAY", ids));
        List<String> enSuggestion = produits("SELECT DISTINCT d.lg_FAMILLE_ID FROM t_suggestion_order_details d"
                + " JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID"
                + " WHERE d.lg_FAMILLE_ID IN ?1 AND s.str_STATUT <> 'commandee'", ids);
        for (String id : ids) {
            e.put(id, etat(enCommande.contains(id), enSuggestion.contains(id)));
        }
        return e;
    }

    @SuppressWarnings("unchecked")
    private List<String> produits(String sql, Collection<String> ids) {
        List<String> r = new ArrayList<>();
        em.createNativeQuery(sql).setParameter(1, ids).getResultList().forEach(x -> r.add(String.valueOf(x)));
        return r;
    }

    /** Une suggestion par grossiste principal ; les produits ecartes reviennent avec leur motif. */
    public JSONObject suggerer(TUser user, JSONArray ids) {
        LinkedHashSet<String> uniques = new LinkedHashSet<>();
        for (int i = 0; ids != null && i < ids.length(); i++) {
            if (StringUtils.isNotBlank(ids.optString(i))) {
                uniques.add(ids.optString(i));
            }
        }
        if (uniques.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Cochez au moins un produit.");
        }
        if (uniques.size() > MAX_LIGNES) {
            return new JSONObject().put("success", false).put("msg", "Au plus " + MAX_LIGNES + " produits à la fois.");
        }
        List<VenteDetailsDTO> datas = new ArrayList<>();
        for (String id : uniques) {
            TFamille f = em.find(TFamille.class, id);
            VenteDetailsDTO d = new VenteDetailsDTO();
            d.setLgFAMILLEID(id);
            d.setLgPREENREGISTREMENTDETAILID(id);
            d.setTypeVente(f == null || f.getLgGROSSISTEID() == null ? null : f.getLgGROSSISTEID().getLgGROSSISTEID());
            d.setIntQUANTITY(Math.max(1, suggestionService.quantiteProposee(id, user.getLgEMPLACEMENTID())));
            datas.add(d);
        }
        return suggestionService.makeSuggestion(datas);
    }

    private static String texte(Object o) {
        return o == null ? "" : o.toString();
    }

    private static int entier(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }
}
