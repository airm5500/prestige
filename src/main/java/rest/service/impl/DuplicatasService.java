package rest.service.impl;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.List;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Suite du plan du 27/12, point 9 : controle des reimpressions de tickets de vente (« DUPLICATA »), depuis la trace
 * {@code ticket_edition} : qui reimprime, combien de fois, quelles ventes. Lecture seule.
 * <p>
 * La trace est en utf8mb4 et les ventes en utf8mb3 : sans conversion, la jointure lit toute la table des ventes (plus
 * de deux minutes sur une base reelle, 0,1 s avec).
 */
@Stateless
public class DuplicatasService {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private static String cle(String colonne) {
        return "CONVERT(" + colonne + " USING utf8mb3) COLLATE utf8mb3_general_ci";
    }

    private static final String TICKETS = " t.document IN ('VENTE', 'DEPOT') AND t.created_at >= ?1 AND t.created_at < ?2";
    /**
     * Auteurs de l'emplacement de la personne connectee, et impressions sans auteur connu des ventes de cet
     * emplacement.
     */
    private static final String EMPLACEMENT = " AND (u.lg_EMPLACEMENT_ID = ?3 OR (u.lg_USER_ID IS NULL"
            + " AND EXISTS (SELECT 1 FROM t_preenregistrement pv JOIN t_user uv ON uv.lg_USER_ID = pv.lg_USER_ID"
            + " WHERE pv.lg_PREENREGISTREMENT_ID = " + cle("t.document_id") + " AND uv.lg_EMPLACEMENT_ID = ?3)))";
    private static final String NOM = "IFNULL(NULLIF(TRIM(CONCAT_WS(' ', u.str_FIRST_NAME, u.str_LAST_NAME)), ''), 'Inconnu')";

    private Query periode(String sql, LocalDate du, LocalDate au, String emplacement) {
        return em.createNativeQuery(sql).setParameter(1, Timestamp.valueOf(du.atStartOfDay()))
                .setParameter(2, Timestamp.valueOf(au.plusDays(1).atStartOfDay())).setParameter(3, emplacement);
    }

    private static String auteur(String userId) {
        return userId == null ? "" : " AND t.user_id = ?4";
    }

    /** Alerte du tableau de bord : reimpressions du jour, memes conditions que la liste. */
    public JSONObject duJour(LocalDate jour, String emplacement) {
        long nombre = 0;
        JSONArray l = utilisateurs(jour, jour, emplacement, null);
        for (int i = 0; i < l.length(); i++) {
            nombre += l.getJSONObject(i).getLong("reimpressions");
        }
        return new JSONObject().put("success", true).put("nombre", nombre).put("utilisateurs", l.length());
    }

    private static long n(Object o) {
        return o == null ? 0 : ((Number) o).longValue();
    }

    /**
     * Part des reimpressions dans tous les tickets sortis, en % avec une decimale.
     */
    static double part(long reimpressions, long originaux) {
        long total = reimpressions + originaux;
        return total <= 0 ? 0 : Math.round(reimpressions * 1000.0 / total) / 10.0;
    }

    /** Une ligne par utilisateur, celui qui reimprime le plus d'abord ; {@code userId} null : tous. */
    public JSONArray utilisateurs(LocalDate du, LocalDate au, String emplacement, String userId) {
        String sql = "SELECT x.user_id, x.nom, SUM(x.reimpressions), SUM(x.originaux),"
                + " SUM(x.reimpressions > 0), SUM(x.reimpressions > 1),"
                + " SUM(IF(x.reimpressions > 0, IFNULL(p.int_PRICE, 0), 0)) FROM (SELECT t.user_id, " + NOM + " nom, "
                + cle("t.document_id") + " vente, SUM(t.type = 'DUPLICATA') reimpressions,"
                + " SUM(t.type = 'ORIGINAL') originaux FROM ticket_edition t LEFT JOIN t_user u ON u.lg_USER_ID = "
                + cle("t.user_id") + " WHERE" + TICKETS + EMPLACEMENT + auteur(userId)
                + " GROUP BY t.user_id, nom, vente) x LEFT JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = x.vente"
                + " GROUP BY x.user_id, x.nom HAVING SUM(x.reimpressions) > 0"
                + " ORDER BY SUM(x.reimpressions) DESC, x.nom";
        Query q = periode(sql, du, au, emplacement);
        if (userId != null) {
            q.setParameter(4, userId);
        }
        JSONArray a = new JSONArray();
        for (Object o : (List<?>) q.getResultList()) {
            Object[] r = (Object[]) o;
            a.put(new JSONObject().put("userId", String.valueOf(r[0])).put("nom", r[1]).put("reimpressions", n(r[2]))
                    .put("originaux", n(r[3])).put("part", part(n(r[2]), n(r[3]))).put("ventes", n(r[4]))
                    .put("ventesRepetees", n(r[5])).put("montant", n(r[6])));
        }
        return a;
    }

    /**
     * Une ligne par vente et par auteur, les plus reimprimees d'abord ; {@code userId} null : tous les utilisateurs.
     */
    public JSONArray ventes(LocalDate du, LocalDate au, String emplacement, String userId) {
        String sql = "SELECT x.vente, p.str_REF, DATE_FORMAT(p.dt_UPDATED, '%d/%m/%Y %H:%i'), IFNULL(p.int_PRICE, 0),"
                + " TRIM(CONCAT_WS(' ', c.str_FIRST_NAME, c.str_LAST_NAME)), x.nom, x.fois,"
                + " DATE_FORMAT(x.derniere, '%d/%m/%Y %H:%i'), TIMESTAMPDIFF(MINUTE, p.dt_UPDATED, x.derniere),"
                + " IFNULL(p.b_IS_CANCEL, 0) FROM (SELECT " + cle("t.document_id") + " vente, t.user_id, " + NOM
                + " nom, COUNT(*) fois, MAX(t.created_at) derniere FROM ticket_edition t LEFT JOIN t_user u ON u.lg_USER_ID = "
                + cle("t.user_id") + " WHERE" + TICKETS + EMPLACEMENT + " AND t.type = 'DUPLICATA'" + auteur(userId)
                + " GROUP BY vente, t.user_id, nom) x LEFT JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = x.vente"
                + " LEFT JOIN t_user c ON c.lg_USER_ID = p.lg_USER_CAISSIER_ID ORDER BY x.fois DESC, x.derniere DESC";
        Query q = periode(sql, du, au, emplacement);
        if (userId != null) {
            q.setParameter(4, userId);
        }
        JSONArray a = new JSONArray();
        for (Object o : (List<?>) q.getResultList()) {
            Object[] r = (Object[]) o;
            a.put(new JSONObject().put("venteId", r[0]).put("reference", StringUtils.defaultString((String) r[1]))
                    .put("dateVente", StringUtils.defaultString((String) r[2])).put("montant", n(r[3]))
                    .put("caissier", StringUtils.defaultString((String) r[4])).put("reimprimePar", r[5])
                    .put("fois", n(r[6])).put("derniere", r[7]).put("delai", r[8] == null ? -1 : n(r[8]))
                    .put("annulee", n(r[9]) == 1));
        }
        return a;
    }

    /** Date de mise en service de la trace (jj/mm/aaaa) : rien n'est connu avant. */
    public String debutSuivi() {
        List<?> l = em
                .createNativeQuery("SELECT DATE_FORMAT(created_at, '%d/%m/%Y') FROM ticket_edition WHERE id = 'DEBUT'")
                .getResultList();
        return l.isEmpty() ? "" : String.valueOf(l.get(0));
    }
}
