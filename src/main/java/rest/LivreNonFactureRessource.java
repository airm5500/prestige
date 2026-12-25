package rest;

import dal.TUser;
import javax.ejb.EJB;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.Response;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.CommandeService;
import rest.service.impl.achats.LivreNonFactureService;

/**
 * Livre non facture (25/12) : declaration sur une ligne de BL ouvert (droit de l'entree en stock), puis facture recue
 * ou reprise par le grossiste (menu « Livré non facturé », droit P_SM_LIVRE_NON_FACTURE).
 */
@Path("v1/livre-non-facture")
@Produces("application/json")
@Consumes("application/json")
public class LivreNonFactureRessource {

    static final String DROIT = "P_SM_LIVRE_NON_FACTURE";
    static final String DROIT_RETOUR = util.DateConverter.P_VALIDER_RETOUR_FRS;
    static final String LIBELLE = "Livré non facturé";

    @Context
    private HttpServletRequest servletRequest;
    @EJB
    private LivreNonFactureService service;
    @EJB
    private CommandeService commandeService;

    /** Corps {"quantite": 3} ; 0 retire la declaration. */
    @PUT
    @Path("lignes-bl/{detailId}")
    public Response declarer(@PathParam("detailId") String detailId, String corps) {
        TUser u = Droits.utilisateur(servletRequest);
        if (u == null) {
            return Droits.refus(servletRequest, LIBELLE, DROIT);
        }
        if (!commandeService.hasEntreeStockPrivilege()) {
            return ok(refus("Vous n'avez pas le privilège requis pour faire une entrée en stock"));
        }
        Integer quantite = null;
        try {
            quantite = new java.math.BigDecimal(corps(corps).get("quantite").toString().trim()).intValueExact();
        } catch (JSONException | ArithmeticException | NumberFormatException e) {
            /* quantite absente ou illisible : refusee par le service */
        }
        return ok(service.declarer(detailId, quantite, u));
    }

    @GET
    @Path("a-regulariser")
    public Response aRegulariser(@QueryParam("grossisteId") String grossisteId, @QueryParam("query") String recherche,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.aRegulariser(grossisteId, recherche, start, limit,
                Droits.utilisateur(servletRequest).getLgEMPLACEMENTID().getLgEMPLACEMENTID()));
    }

    @GET
    @Path("operations")
    public Response operations(@QueryParam("grossisteId") String grossisteId, @QueryParam("query") String recherche,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.operations(grossisteId, recherche, start, limit));
    }

    @GET
    @Path("grossistes")
    public Response grossistes() {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.grossistes());
    }

    @POST
    @Path("factures")
    public Response facturer(String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.facturer(corps(corps), Droits.utilisateur(servletRequest)));
    }

    @POST
    @Path("factures/{id}/annuler")
    public Response annulerFacture(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.annulerFacture(id, Droits.utilisateur(servletRequest)));
    }

    @POST
    @Path("reprises")
    public Response reprendre(String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus == null) {
            /* la reprise sort du stock aussitot : meme droit que la validation d'un retour fournisseur */
            refus = Droits.refus(servletRequest, "Valider un retour fournisseur", DROIT_RETOUR);
        }
        return refus != null ? refus : ok(service.reprendre(corps(corps), Droits.utilisateur(servletRequest)));
    }

    private static JSONObject corps(String corps) {
        try {
            return new JSONObject(corps == null || corps.isBlank() ? "{}" : corps);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    private static Response ok(JSONObject o) {
        return Response.ok(o.toString()).build();
    }
}
