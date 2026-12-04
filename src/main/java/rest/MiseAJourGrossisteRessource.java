package rest;

import dal.TUser;
import java.util.ArrayList;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.grossiste.MiseAJourGrossisteService;
import util.Constant;

/**
 * Plan du 03/12, point 5 : menu Grossiste, onglet « Mise à jour grossiste » (changement en masse du grossiste
 * principal). Regles : {@link rest.service.impl.grossiste.BasculeGrossiste}.
 */
@Path("v1/grossiste-mise-a-jour")
@Produces(MediaType.APPLICATION_JSON)
public class MiseAJourGrossisteRessource {

    private static final Logger LOG = Logger.getLogger(MiseAJourGrossisteRessource.class.getName());

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private MiseAJourGrossisteService service;

    private TUser utilisateur() {
        return (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
    }

    private static Response deconnecte() {
        return Response.ok(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE)
                .put("total", 0).put("data", new JSONArray()).toString()).build();
    }

    @GET
    @Path("produits")
    public Response produits(@QueryParam("familleId") String familleId, @QueryParam("grossisteId") String grossisteId,
            @QueryParam("rayonId") String rayonId, @QueryParam("query") String query,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("50") @QueryParam("limit") int limit) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        try {
            return Response.ok(service
                    .lister(new MiseAJourGrossisteService.Filtres(familleId, grossisteId, rayonId, query), start, limit)
                    .toString()).build();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "produits", e);
            return Response.serverError().entity(
                    new JSONObject().put("success", false).put("total", 0).put("data", new JSONArray()).toString())
                    .build();
        }
    }

    private static List<String> liste(JSONArray a) {
        List<String> l = new ArrayList<>();
        if (a != null) {
            for (int i = 0; i < a.length(); i++) {
                l.add(a.optString(i));
            }
        }
        return l;
    }

    /**
     * Corps : {grossisteId, mode: "ALL" | "SELECTION", ids: [...], exclus: [...], familleId, filtreGrossisteId,
     * rayonId, query}.
     */
    @POST
    @Path("appliquer")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response appliquer(String corps) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        try {
            JSONObject o = new JSONObject(corps == null || corps.trim().isEmpty() ? "{}" : corps);
            MiseAJourGrossisteService.Filtres f = new MiseAJourGrossisteService.Filtres(o.optString("familleId"),
                    o.optString("filtreGrossisteId"), o.optString("rayonId"), o.optString("query"));
            return Response
                    .ok(service.appliquer(o.optString("grossisteId"), "ALL".equalsIgnoreCase(o.optString("mode")), f,
                            liste(o.optJSONArray("ids")), liste(o.optJSONArray("exclus")), u).toString())
                    .build();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "appliquer", e);
            return Response.ok(new JSONObject().put("success", false)
                    .put("msg", "Mise à jour impossible : rien n'a été modifié.").toString()).build();
        }
    }
}
