package rest;

import javax.ejb.EJB;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.Response;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.RefusMetier;
import rest.service.impl.achats.RattrapageUgService;

/**
 * Menu « Rattrapage d'unités gratuites » (GESTION DU STOCK, demande du 30/12 ; V9.2.3, droit P_SM_RATTRAPAGE_UG).
 */
@Path("v1/rattrapage-ug")
@Produces("application/json")
@Consumes("application/json")
public class RattrapageUgRessource {

    static final String DROIT = "P_SM_RATTRAPAGE_UG";
    static final String LIBELLE = "Rattrapage d'unités gratuites";

    @Context
    private HttpServletRequest servletRequest;
    @EJB
    private RattrapageUgService service;

    @GET
    @Path("bons")
    public Response bons(@QueryParam("query") String recherche) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.bons(recherche, emplacement()));
    }

    @GET
    @Path("bons/{id}/lignes")
    public Response lignes(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.lignes(id, emplacement()));
    }

    @GET
    @Path("historique")
    public Response historique(@QueryParam("query") String recherche, @DefaultValue("0") @QueryParam("start") int start,
            @DefaultValue("50") @QueryParam("limit") int limit) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.historique(recherche, emplacement(), start, limit));
    }

    @POST
    public Response rattraper(String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        JSONObject saisie;
        try {
            saisie = new JSONObject(corps == null ? "" : corps);
        } catch (JSONException e) {
            return ok(refuse("Saisie illisible : actualisez l'écran."));
        }
        try {
            return ok(service.rattraper(saisie, Droits.utilisateur(servletRequest)));
        } catch (RefusMetier e) {
            return ok(refuse(e.getMessage()));
        }
    }

    @POST
    @Path("{id}/annuler")
    public Response annuler(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        try {
            return ok(service.annuler(id, service.cible(id, emplacement()), Droits.utilisateur(servletRequest)));
        } catch (RefusMetier e) {
            return ok(refuse(e.getMessage()));
        }
    }

    private String emplacement() {
        return Droits.utilisateur(servletRequest).getLgEMPLACEMENTID().getLgEMPLACEMENTID();
    }

    private static JSONObject refuse(String message) {
        return new JSONObject().put("success", false).put("msg", message);
    }

    private static Response ok(JSONObject o) {
        return Response.ok(o.toString()).build();
    }
}
