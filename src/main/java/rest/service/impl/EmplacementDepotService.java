package rest.service.impl;

import java.util.List;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import util.Constant;

/** Plan du 31/12, point 1 : lectures de l'ecran « Emplacements / Dépôts » (l'officine n'y figure pas). */
@Stateless
public class EmplacementDepotService {

    private static final String FILTRE = " FROM t_emplacement e JOIN t_typedepot t ON t.lg_TYPEDEPOT_ID = e.lg_TYPEDEPOT_ID"
            + " WHERE e.str_STATUT = 'enable' AND e.lg_EMPLACEMENT_ID <> '1'"
            + " AND (?1 = '' OR e.str_NAME LIKE ?2 OR e.str_DESCRIPTION LIKE ?2 OR e.str_LOCALITE LIKE ?2"
            + " OR e.str_FIRST_NAME LIKE ?2 OR e.str_LAST_NAME LIKE ?2 OR e.str_PHONE LIKE ?2)"
            + " AND (?3 = '' OR e.lg_TYPEDEPOT_ID = ?3)";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private Query filtrer(Query q, String recherche, String type) {
        String r = StringUtils.trimToEmpty(recherche);
        String motif = r.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        return q.setParameter(1, r).setParameter(2, "%" + motif + "%").setParameter(3, StringUtils.trimToEmpty(type));
    }

    @SuppressWarnings("unchecked")
    public JSONObject liste(String recherche, String type, int start, int limit) {
        long total = ((Number) filtrer(em.createNativeQuery("SELECT COUNT(*)" + FILTRE), recherche, type)
                .getSingleResult()).longValue();
        List<Object[]> lignes = filtrer(em.createNativeQuery(
                "SELECT e.lg_EMPLACEMENT_ID, e.str_NAME, e.str_DESCRIPTION, e.lg_TYPEDEPOT_ID, t.str_DESCRIPTION AS typeDepot,"
                        + " e.str_LOCALITE, e.str_FIRST_NAME, e.str_LAST_NAME, e.str_PHONE,"
                        + " IF(e.bool_SAME_LOCATION, 1, 0) AS memeLieu,"
                        + " (SELECT COUNT(*) FROM t_user u WHERE u.lg_EMPLACEMENT_ID = e.lg_EMPLACEMENT_ID"
                        + " AND u.str_STATUT = 'enable') AS utilisateurs,"
                        + " (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_EMPLACEMENT_ID = e.lg_EMPLACEMENT_ID"
                        + " AND s.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE > 0) AS produits,"
                        + " (SELECT IFNULL(SUM(s.int_NUMBER_AVAILABLE), 0) FROM t_famille_stock s"
                        + " WHERE s.lg_EMPLACEMENT_ID = e.lg_EMPLACEMENT_ID AND s.str_STATUT = 'enable'"
                        + " AND s.int_NUMBER_AVAILABLE > 0) AS boites" + FILTRE
                        + " ORDER BY e.str_NAME, e.lg_EMPLACEMENT_ID"),
                recherche, type).setFirstResult(Math.max(0, start)).setMaxResults(limit > 0 ? Math.min(limit, 200) : 20)
                        .getResultList();
        JSONArray data = new JSONArray();
        for (Object[] l : lignes) {
            data.put(new JSONObject().put("id", l[0]).put("libelle", texte(l[1])).put("designation", texte(l[2]))
                    .put("typeDepotId", l[3]).put("typeDepot", texte(l[4])).put("localite", texte(l[5]))
                    .put("nom", texte(l[6])).put("prenom", texte(l[7])).put("telephone", texte(l[8]))
                    .put("memeLieu", ((Number) l[9]).intValue() == 1).put("utilisateurs", ((Number) l[10]).intValue())
                    .put("produits", ((Number) l[11]).intValue()).put("boites", ((Number) l[12]).longValue()));
        }
        return new JSONObject().put("success", true).put("total", total).put("data", data);
    }

    @SuppressWarnings("unchecked")
    public JSONObject types() {
        List<Object[]> l = em
                .createNativeQuery("SELECT lg_TYPEDEPOT_ID, str_DESCRIPTION FROM t_typedepot"
                        + " WHERE str_STATUT = 'enable' AND lg_TYPEDEPOT_ID <> '0' ORDER BY str_DESCRIPTION")
                .getResultList();
        JSONArray data = new JSONArray();
        for (Object[] x : l) {
            data.put(new JSONObject().put("id", x[0]).put("libelle", texte(x[1])));
        }
        return new JSONObject().put("success", true).put("data", data);
    }

    /** Depot actif (jamais l'officine) : libelle et designation actuels, ou null. */
    @SuppressWarnings("unchecked")
    public String[] actif(String id) {
        List<Object[]> l = em
                .createNativeQuery("SELECT str_NAME, str_DESCRIPTION FROM t_emplacement WHERE lg_EMPLACEMENT_ID = ?1"
                        + " AND str_STATUT = 'enable' AND lg_EMPLACEMENT_ID <> ?2")
                .setParameter(1, StringUtils.defaultString(id)).setParameter(2, Constant.EMPLACEMENT).getResultList();
        return l.isEmpty() ? null : new String[] { texte(l.get(0)[0]), texte(l.get(0)[1]) };
    }

    /**
     * Vrai si un autre emplacement actif porte deja ce libelle ou cette designation (les ventes le cherchent par nom).
     */
    public boolean nomPris(String nom, String saufId) {
        return ((Number) em
                .createNativeQuery("SELECT COUNT(*) FROM t_emplacement WHERE str_STATUT = 'enable'"
                        + " AND lg_EMPLACEMENT_ID <> ?2 AND (TRIM(str_NAME) = ?1 OR TRIM(str_DESCRIPTION) = ?1)")
                .setParameter(1, nom).setParameter(2, StringUtils.defaultString(saufId)).getSingleResult())
                        .intValue() > 0;
    }

    public boolean typeConnu(String typeId) {
        return ((Number) em
                .createNativeQuery("SELECT COUNT(*) FROM t_typedepot WHERE lg_TYPEDEPOT_ID = ?1"
                        + " AND str_STATUT = 'enable' AND lg_TYPEDEPOT_ID <> '0'")
                .setParameter(1, typeId).getSingleResult()).intValue() == 1;
    }

    private static String texte(Object o) {
        return o == null ? "" : o.toString();
    }
}
