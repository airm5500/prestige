package rest;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Suite du plan du 27/12, point 8 : bulle d'acces rapide de l'ecran de vente et bouton « Nouvelle vente » de l'en-tete.
 * Chaque acces suit le droit du menu qu'il ouvre ; les ecrans et les services gardent leurs propres controles.
 */
@Path("v1/acces-rapides")
@Produces("application/json")
public class AccesRapidesRessource {

    @Inject
    private HttpServletRequest servletRequest;

    /** {vente, actions} selon les droits. */
    static JSONObject acces(Predicate<String> droit) {
        Map<String, String[]> tous = new LinkedHashMap<>();
        tous.put("mouvement", new String[] { "Mouvement de caisse", "", "P_SM_MVT_CAISSE" });
        tous.put("ventes", new String[] { "Ventes terminées", "ventemanager", "P_SM_VENTE" });
        /* deux ecrans de cloture existent : le premier permis */
        tous.put("cloture", droit.test("P_SM_CAISSE")
                ? new String[] { "Clôture de caisse", "caissemanger", "P_SM_CAISSE" }
                : new String[] { "Clôture de caisse", "caisseouverturecloture", "P_SM_CAISSE_OUVERTURE_CLOTURE" });
        JSONArray actions = new JSONArray();
        tous.forEach((id, a) -> {
            if (droit.test(a[2])) {
                actions.put(new JSONObject().put("id", id).put("libelle", a[0]).put("ecran", a[1]));
            }
        });
        return new JSONObject().put("success", true).put("vente", droit.test("P_SM_CLOTURER_CAISSE")).put("actions",
                actions);
    }

    @GET
    public Response lire() {
        if (Droits.utilisateur(servletRequest) == null) {
            return Response.status(Response.Status.UNAUTHORIZED)
                    .entity(new JSONObject().put("success", false).put("actions", new JSONArray()).toString()).build();
        }
        return Response.ok(acces(p -> Droits.a(servletRequest, p)).toString()).build();
    }
}
