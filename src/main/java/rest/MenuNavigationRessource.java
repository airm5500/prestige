package rest;

import dal.TPrivilege;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.ejb.Stateless;
import javax.inject.Inject;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONObject;
import util.CommonUtils;
import util.Constant;

/**
 * Menu de navigation (retours du 06/12 : le menu passe par l'API REST au lieu de
 * webservices/menumanagement/ws_tree_menu.jsp, gardee pour les anciens appels). Reponse identique a la JSP, champ par
 * champ : menus actifs du module 1 par priorite, rendus si la session porte leur droit, meme sans sous-menu permis
 * (children vide) ; sous-menus actifs par priorite, rendus si la session porte leur droit ; id = composant, text, aide
 * (str_VALUE plus long que le libelle de plus de 5 caracteres), leaf = "true", iconCls si renseigne.
 *
 * <p>
 * Lecture en SQL direct : la JSP relisait la base a chaque appel ; une modification du menu (statut, libelle, droit)
 * est donc vue tout de suite, sans cache d'entites. GET v1/menu-navigation -> tableau JSON ; sans session : 401, comme
 * la JSP.
 */
@Path("v1/menu-navigation")
@Produces("application/json; charset=UTF-8")
@Stateless
public class MenuNavigationRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @GET
    public Response arbre() {
        if (Droits.utilisateur(servletRequest) == null) {
            return Response.status(Response.Status.UNAUTHORIZED).entity(new JSONObject().put("success", false)
                    .put("msg", Constant.DECONNECTED_MESSAGE).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        return Response.ok(construire(Droits.privileges(servletRequest)).toString()).build();
    }

    JSONArray construire(List<TPrivilege> droits) {
        @SuppressWarnings("unchecked")
        List<Object[]> menus = em.createNativeQuery("SELECT m.lg_MENU_ID, m.str_DESCRIPTION, m.str_IMAGE_CSS, m.P_KEY"
                + " FROM t_menu m WHERE m.str_Status LIKE 'enable' AND m.lg_MODULE_ID LIKE '1'"
                + " ORDER BY m.int_PRIORITY ASC").getResultList();
        @SuppressWarnings("unchecked")
        List<Object[]> sousMenus = em.createNativeQuery(
                "SELECT s.lg_MENU_ID, s.str_COMPOSANT, s.str_DESCRIPTION, s.str_VALUE, s.str_IMAGE_CSS, s.P_KEY"
                        + " FROM t_sous_menu s JOIN t_menu m ON m.lg_MENU_ID = s.lg_MENU_ID"
                        + " WHERE s.str_Status = 'enable' AND m.str_Status = 'enable' AND m.lg_MODULE_ID = '1'"
                        + " ORDER BY s.int_PRIORITY ASC")
                .getResultList();
        return construire(droits, menus, sousMenus);
    }

    /** Regles de la JSP, sur les lignes lues (separees de la lecture pour le test de coherence). */
    static JSONArray construire(List<TPrivilege> droits, List<Object[]> menus, List<Object[]> sousMenus) {
        Map<String, List<Object[]>> parMenu = new HashMap<>();
        for (Object[] s : sousMenus) {
            parMenu.computeIfAbsent((String) s[0], k -> new ArrayList<>()).add(s);
        }
        JSONArray arbre = new JSONArray();
        for (Object[] m : menus) {
            if (!CommonUtils.hasAuthorityByName(droits, (String) m[3])) {
                continue;
            }
            JSONObject menu = new JSONObject();
            menu.put("text", m[1]);
            if (m[2] != null) {
                menu.put("iconCls", m[2]);
            }
            JSONArray enfants = new JSONArray();
            for (Object[] s : parMenu.getOrDefault((String) m[0], new ArrayList<>())) {
                if (!CommonUtils.hasAuthorityByName(droits, (String) s[5])) {
                    continue;
                }
                JSONObject sous = new JSONObject();
                sous.put("id", s[1]);
                sous.put("text", s[2]);
                String aide = (String) s[3], libelle = (String) s[2];
                if (aide != null && libelle != null && aide.trim().length() > libelle.trim().length() + 5) {
                    sous.put("aide", aide.trim());
                }
                sous.put("leaf", "true");
                if (s[4] != null) {
                    sous.put("iconCls", s[4]);
                }
                enfants.put(sous);
            }
            menu.put("children", enfants);
            arbre.put(menu);
        }
        return arbre;
    }
}
