package rest;

import dal.TUser;
import java.util.ArrayList;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.SousSeuilADeciderService;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 * PRODUITS SOUS LEUR SEUIL, A DECIDER (09/12) : produits sous leur seuil absents de toute suggestion et de toute
 * commande en cours.
 *
 * <ul>
 * <li>GET compteur : nombre de produits, dont vendus depuis 30 jours (bouton de l'ecran des suggestions) ;</li>
 * <li>GET liste : une page, les plus vendus d'abord ;</li>
 * <li>POST remettre, reporter, ne-plus-suggerer : {"ids": [...], "jours": n} ; 200 produits au plus par appel.</li>
 * </ul>
 */
@Path("v1/sous-seuil")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class SousSeuilADeciderRessource {

    @Inject
    private HttpServletRequest servletRequest;

    @EJB
    private SousSeuilADeciderService service;

    private TUser utilisateur() {
        return (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
    }

    private static Response reponse(JSONObject json) {
        return Response.ok(json.toString()).build();
    }

    private static Response deconnecte() {
        return reponse(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE));
    }

    private static List<String> ids(JSONObject corps) {
        return liste(corps, "ids");
    }

    private static List<String> liste(JSONObject corps, String cle) {
        List<String> r = new ArrayList<>();
        JSONArray a = corps.optJSONArray(cle);
        for (int i = 0; a != null && i < a.length(); i++) {
            r.add(a.optString(i));
        }
        return r;
    }

    @GET
    @Path("compteur")
    public Response compteur() {
        TUser u = utilisateur();
        return u == null ? deconnecte() : reponse(service.compteur(u.getLgEMPLACEMENTID().getLgEMPLACEMENTID()));
    }

    @GET
    @Path("liste")
    public Response liste(@QueryParam("query") String recherche, @QueryParam("vendus") String vendus,
            @QueryParam("raison") String raison, @QueryParam("start") int debut, @QueryParam("limit") int limite) {
        TUser u = utilisateur();
        return u == null ? deconnecte()
                : reponse(service.lister(u.getLgEMPLACEMENTID(), recherche, "1".equals(vendus), raison, debut, limite));
    }

    @GET
    @Path("produits")
    public Response produits(@QueryParam("query") String recherche, @QueryParam("vendus") String vendus,
            @QueryParam("raison") String raison) {
        TUser u = utilisateur();
        return u == null ? deconnecte() : reponse(
                service.produits(u.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), recherche, "1".equals(vendus), raison));
    }

    @POST
    @Path("remettre")
    public Response remettre(String corps) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        JSONObject c = new JSONObject(corps);
        return reponse(service.remettre(ids(c), liste(c, "suggestions"), u));
    }

    @POST
    @Path("reporter")
    public Response reporter(String corps) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        JSONObject c = new JSONObject(corps);
        return reponse(service.reporter(ids(c), c.optInt("jours", 0), u));
    }

    @POST
    @Path("ne-plus-suggerer")
    public Response nePlusSuggerer(String corps) {
        TUser u = utilisateur();
        return u == null ? deconnecte() : reponse(service.nePlusSuggerer(ids(new JSONObject(corps)), u));
    }
}
