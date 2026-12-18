package rest;

import dal.TUser;
import enumeration.MargeEnum;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.impl.DesactivationInvendusService;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 * Plan du 17/12, point 5 : liste des articles invendus, « Désactiver » et « Annuler une désactivation ». Memes filtres
 * que la liste ({@code datareporting/articleInvendus}). Droit verifie ici, pas seulement par l'ecran : administrateur
 * ou super administrateur, depuis l'officine principale.
 */
@Path("v1/invendus-desactivation")
@Produces("application/json")
public class DesactivationInvendusRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private DesactivationInvendusService service;

    private TUser utilisateur() {
        return servletRequest.getSession() == null ? null
                : (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
    }

    private static Response deconnecte() {
        return Response.ok()
                .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                .build();
    }

    private static Response interdit(String msg) {
        return Response.status(Response.Status.FORBIDDEN)
                .entity(new JSONObject().put("success", false).put("msg", msg).toString()).build();
    }

    private static DesactivationInvendusService.Filtres filtres(String dtStart, String dtEnd, String codeFamile,
            String query, String codeRayon, String codeGrossiste, int stock, MargeEnum stockFiltre, int nombreMois) {
        DesactivationInvendusService.Filtres f = new DesactivationInvendusService.Filtres();
        f.dtStart = dtStart;
        f.dtEnd = dtEnd;
        f.codeFamile = codeFamile;
        f.query = query;
        f.codeRayon = codeRayon;
        f.codeGrossiste = codeGrossiste;
        f.stock = stock;
        f.stockFiltre = stockFiltre;
        f.nombreMois = nombreMois;
        return f;
    }

    @GET
    @Path("apercu")
    public Response apercu(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("codeFamile") String codeFamile, @QueryParam("query") String query,
            @QueryParam("codeRayon") String codeRayon, @QueryParam("codeGrossiste") String codeGrossiste,
            @QueryParam("stock") int stock, @QueryParam("stockFiltre") MargeEnum stockFiltre,
            @QueryParam("nombreMois") int nombreMois) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        if (service.refus(u) != null) {
            return interdit(service.refus(u));
        }
        return Response.ok().entity(service.apercu(
                filtres(dtStart, dtEnd, codeFamile, query, codeRayon, codeGrossiste, stock, stockFiltre, nombreMois), u)
                .toString()).build();
    }

    @POST
    @Path("desactiver")
    public Response desactiver(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("codeFamile") String codeFamile, @QueryParam("query") String query,
            @QueryParam("codeRayon") String codeRayon, @QueryParam("codeGrossiste") String codeGrossiste,
            @QueryParam("stock") int stock, @QueryParam("stockFiltre") MargeEnum stockFiltre,
            @QueryParam("nombreMois") int nombreMois, @QueryParam("attendu") int attendu) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        if (service.refus(u) != null) {
            return interdit(service.refus(u));
        }
        return Response.ok().entity(service.desactiver(
                filtres(dtStart, dtEnd, codeFamile, query, codeRayon, codeGrossiste, stock, stockFiltre, nombreMois),
                attendu, u).toString()).build();
    }

    @GET
    @Path("lots")
    public Response lots() {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        if (service.refus(u) != null) {
            return interdit(service.refus(u));
        }
        return Response.ok().entity(service.lots(u).toString()).build();
    }

    @POST
    @Path("lots/{id}/annuler")
    public Response annuler(@PathParam("id") String id) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        if (service.refus(u) != null) {
            return interdit(service.refus(u));
        }
        return Response.ok().entity(service.annuler(id, u).toString()).build();
    }
}
