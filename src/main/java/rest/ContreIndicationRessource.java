package rest;

import dal.TUser;
import javax.ejb.EJB;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.impl.ContreIndicationService;

/**
 * Contre-indications a la vente (demande du 05/12/2026). API REST seulement (pas de JSP).
 * <ul>
 * <li>GET vente/{vente}?clientId= : alertes du dossier du client pour les produits de la vente (tout utilisateur
 * connecte : c'est l'ecran de vente) ;</li>
 * <li>POST vente/{vente}/levee {clientId, produitId, regleId} : passer outre une contre-indication absolue en mode B
 * (droit P_CONTRE_INDICATION_LEVER), trace ;</li>
 * <li>GET regles, POST regles, POST regles/{id}/actif, POST regles/apercu : menu « Contre-indications » (droit
 * P_CONTRE_INDICATION_REGLES).</li>
 * </ul>
 */
@Path("v1/contre-indications")
@Produces(MediaType.APPLICATION_JSON)
public class ContreIndicationRessource {

    private static final String LIBELLE_LEVER = "Contre-indications : vendre quand même";
    private static final String LIBELLE_REGLES = "Contre-indications : gérer les règles";

    @EJB
    private ContreIndicationService service;
    @Context
    private HttpServletRequest servletRequest;

    private static Response ok(JSONObject o) {
        return Response.ok(o.toString()).build();
    }

    private static JSONObject corps(String c) {
        try {
            return new JSONObject(c == null || c.isEmpty() ? "{}" : c);
        } catch (JSONException e) {
            return null;
        }
    }

    private static Response illisible() {
        return ok(new JSONObject().put("success", false).put("msg", "Demande illisible."));
    }

    @GET
    @Path("vente/{vente}")
    public Response alertesVente(@PathParam("vente") String vente, @QueryParam("clientId") String clientId) {
        TUser u = Droits.utilisateur(servletRequest);
        if (u == null) {
            return Droits.refus(servletRequest, LIBELLE_LEVER);
        }
        return ok(service.alertesVente(vente, clientId,
                Droits.a(servletRequest, ContreIndicationService.PRIVILEGE_LEVER)));
    }

    @POST
    @Path("vente/{vente}/levee")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response lever(@PathParam("vente") String vente, String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE_LEVER, ContreIndicationService.PRIVILEGE_LEVER);
        if (refus != null) {
            return refus;
        }
        JSONObject q = corps(corps);
        if (q == null) {
            return illisible();
        }
        return ok(service.lever(vente, q.optString("clientId", null), q.optString("produitId", ""),
                q.optString("regleId", ""), Droits.utilisateur(servletRequest).getLgUSERID()));
    }

    @GET
    @Path("regles")
    public Response regles() {
        Response refus = Droits.refus(servletRequest, LIBELLE_REGLES, ContreIndicationService.PRIVILEGE_REGLES);
        return refus != null ? refus : ok(service.lister());
    }

    @POST
    @Path("regles")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response enregistrer(String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE_REGLES, ContreIndicationService.PRIVILEGE_REGLES);
        if (refus != null) {
            return refus;
        }
        JSONObject q = corps(corps);
        return q == null ? illisible() : ok(service.enregistrer(q, Droits.utilisateur(servletRequest).getLgUSERID()));
    }

    @POST
    @Path("regles/{id}/actif")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response activer(@PathParam("id") String id, String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE_REGLES, ContreIndicationService.PRIVILEGE_REGLES);
        if (refus != null) {
            return refus;
        }
        JSONObject q = corps(corps);
        return q == null ? illisible() : ok(
                service.activer(id, q.optBoolean("actif", true), Droits.utilisateur(servletRequest).getLgUSERID()));
    }

    @POST
    @Path("regles/apercu")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response apercu(String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE_REGLES, ContreIndicationService.PRIVILEGE_REGLES);
        if (refus != null) {
            return refus;
        }
        JSONObject q = corps(corps);
        return q == null ? illisible() : ok(service.apercu(q));
    }
}
