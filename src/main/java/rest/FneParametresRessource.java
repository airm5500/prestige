package rest;

import java.util.function.Supplier;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.core.Response;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.exception.FneExeception;
import rest.service.fne.ComptesFneService;
import rest.service.fne.ModeFne;

/**
 * Menu « Paramètres FNE » (PARAMETRAGES, demande du 22/12) : comptes Production et Test, bascule manuelle, historique.
 * Droit P_SM_PARAMETRES_FNE, sauf la lecture du mode, utile au bandeau de tous les postes.
 */
@Path("v1/fne-parametres")
@Produces("application/json")
@Consumes("application/json")
public class FneParametresRessource {

    static final String DROIT = "P_SM_PARAMETRES_FNE";

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private ComptesFneService comptes;

    @GET
    @Path("mode")
    public Response mode() {
        if (Droits.utilisateur(servletRequest) == null) {
            return Droits.refus(servletRequest, "Paramètres FNE", DROIT);
        }
        return Response.ok(comptes.etatMode().toString()).build();
    }

    @GET
    public Response lire() {
        return executer(comptes::lire);
    }

    @POST
    @Path("comptes/{mode}")
    public Response enregistrer(@PathParam("mode") String mode, String corps) {
        return executer(() -> {
            JSONObject j = new JSONObject(corps);
            return comptes.enregistrer(exiger(mode), j.optString("url", null), j.optString("pointDeVente", null),
                    j.optString("cle", null), Droits.utilisateur(servletRequest));
        });
    }

    @POST
    @Path("bascule")
    public Response basculer(String corps) {
        return executer(() -> {
            JSONObject j = new JSONObject(corps);
            return comptes.basculer(exiger(j.optString("depuis", null)), exiger(j.optString("vers", null)),
                    Droits.utilisateur(servletRequest));
        });
    }

    private static ModeFne exiger(String texte) {
        ModeFne m = ModeFne.lire(texte);
        if (m == null) {
            throw new FneExeception("Mode FNE inconnu : PRODUCTION ou TEST attendu.");
        }
        return m;
    }

    private Response executer(Supplier<JSONObject> action) {
        Response refus = Droits.refus(servletRequest, "Paramètres FNE", DROIT);
        if (refus != null) {
            return refus;
        }
        try {
            return Response.ok(action.get().put("success", true).toString()).build();
        } catch (FneExeception e) {
            return erreur(e.getMessage());
        } catch (JSONException | NullPointerException e) {
            return erreur("Demande illisible.");
        }
    }

    private static Response erreur(String message) {
        return Response.status(Response.Status.BAD_REQUEST)
                .entity(new JSONObject().put("success", false).put("message", message).toString()).build();
    }
}
