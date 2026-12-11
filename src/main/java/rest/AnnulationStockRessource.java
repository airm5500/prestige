package rest;

import dal.TUser;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.impl.annulation.AnnulationStockService;

/**
 * Plan du 08/12, point 10 : annulation d'un ajustement cloture ou d'un retour fournisseur valide par le mouvement
 * inverse (motif obligatoire, droit dedie), et suppression d'un retour non valide. Les ecrans passent par ces routes,
 * plus par les anciennes JSP.
 */
@Path("v1/annulation-stock")
@Produces("application/json")
@Consumes("application/json")
public class AnnulationStockRessource {

    public static final String P_ANNULER_AJUSTEMENT = "P_ANNULER_AJUSTEMENT";
    public static final String P_ANNULER_RETOUR_FRS = "P_ANNULER_RETOUR_FRS";
    /** Droit historique du bouton « Supprimer » des retours. */
    public static final String ACTION_DELETE_RETOUR = "ACTION_DELETE_RETOUR";

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private AnnulationStockService annulationStockService;

    private static Response json(JSONObject o) {
        return Response.ok().entity(o.toString()).build();
    }

    private static JSONObject corps(String corps) {
        try {
            return corps == null || corps.isBlank() ? new JSONObject() : new JSONObject(corps);
        } catch (RuntimeException e) {
            return new JSONObject();
        }
    }

    @GET
    @Path("motifs")
    public Response motifs() {
        if (Droits.utilisateur(servletRequest) == null) {
            return Droits.refus(servletRequest, "Annulation");
        }
        return json(new JSONObject().put("success", true).put("data", annulationStockService.motifs()));
    }

    /** Ce que l'utilisateur peut faire, pour afficher ou masquer les boutons. */
    @GET
    @Path("droits")
    public Response droits() {
        if (Droits.utilisateur(servletRequest) == null) {
            return Droits.refus(servletRequest, "Annulation");
        }
        return json(
                new JSONObject().put("success", true).put("ajustement", Droits.a(servletRequest, P_ANNULER_AJUSTEMENT))
                        .put("retour", Droits.a(servletRequest, P_ANNULER_RETOUR_FRS))
                        .put("supprimerRetour", Droits.a(servletRequest, ACTION_DELETE_RETOUR)));
    }

    @POST
    @Path("ajustement/{id}")
    public Response annulerAjustement(@PathParam("id") String id, String corps) {
        Response refus = Droits.refus(servletRequest, "Annuler un ajustement clôturé", P_ANNULER_AJUSTEMENT);
        if (refus != null) {
            return refus;
        }
        TUser u = Droits.utilisateur(servletRequest);
        JSONObject p = corps(corps);
        return json(annulationStockService.annulerAjustement(u, id, p.optString("motifId", null),
                p.optString("commentaire", null)));
    }

    @POST
    @Path("retour/{id}")
    public Response annulerRetour(@PathParam("id") String id, String corps) {
        Response refus = Droits.refus(servletRequest, "Annuler un retour fournisseur validé", P_ANNULER_RETOUR_FRS);
        if (refus != null) {
            return refus;
        }
        TUser u = Droits.utilisateur(servletRequest);
        JSONObject p = corps(corps);
        return json(annulationStockService.annulerRetour(u, id, p.optString("motifId", null),
                p.optString("commentaire", null)));
    }

    /** Suppression d'un retour pas encore sorti du stock (meme droit que l'ancien bouton « Supprimer »). */
    @DELETE
    @Path("retour/{id}")
    public Response supprimerRetour(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, "Supprimer un retour fournisseur", ACTION_DELETE_RETOUR);
        if (refus != null) {
            return refus;
        }
        return json(annulationStockService.supprimerRetour(Droits.utilisateur(servletRequest), id));
    }

    /** Trace d'annulation d'une operation (pour l'infobulle des listes). */
    @GET
    @Path("trace/{type}/{id}")
    public Response trace(@PathParam("type") String type, @PathParam("id") String id) {
        if (Droits.utilisateur(servletRequest) == null) {
            return Droits.refus(servletRequest, "Annulation");
        }
        JSONObject t = annulationStockService.trace(type, id);
        return json(new JSONObject().put("success", true).put("annule", t != null).putOpt("trace", t));
    }
}
