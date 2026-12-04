package rest;

import dal.TUser;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.BilletageService;
import rest.service.dto.BilletageDTO;
import util.Constant;
import util.DateConverter;
import dal.TPrivilege;
import java.util.List;
import rest.service.impl.caisse.CorrectionBilletage;
import rest.service.impl.caisse.CorrectionBilletageService;

/**
 *
 * @author koben
 */
@Path("v1/billetage")
@Produces("application/json")
@Consumes("application/json")
public class BilletageServiceRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private BilletageService billetageService;
    @EJB
    private CorrectionBilletageService correctionBilletageService;

    @GET
    @Path("/cloture-data")
    public Response getClotureData(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "hStart") String hStart,
            @QueryParam(value = "hEnd") String hEnd) {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = new JSONObject();
        try {
            json.put("data", new JSONObject(billetageService.getUserCaisseData(dtStart, dtEnd, hStart, hEnd, tu)));
        } catch (rest.service.exception.CaisseNotFoundExeception e) {
            /* cas normal (07/10) : l'utilisateur n'a pas de caisse ouverte ; ce n'est pas une panne */
            return Response.ok()
                    .entity(ResultFactory.getFailResult("Aucune caisse ouverte à votre nom : rien à clôturer."))
                    .build();
        }
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("/ouventure-data")
    public Response getOuvertureData(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "hStart") String hStart,
            @QueryParam(value = "hEnd") String hEnd) {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = new JSONObject();

        json.put("data", new JSONObject(billetageService.getUserCoffreCaisse(dtStart, dtEnd, hStart, hEnd, tu)));
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("/cloture")
    public Response doBillatage(BilletageDTO billetage) {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        try {
            this.billetageService.cloturerCaisse(billetage, tu);
        } catch (rest.service.exception.CaisseUsingExeception e) {
            // gestion de caisse G1 : refus lisible par la caissiere (avant : erreur 500 et evenement de support)
            return Response.ok().entity(ResultFactory.getFailResult(e.getMessage())).build();
        }
        return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();
    }

    @GET
    @Path("/list-fond-caisse")
    public Response getListFondCaisse(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "search") String search,
            @QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit) {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        return Response.ok()
                .entity(this.billetageService.getListCoffreCaisses(dtStart, dtEnd, search, start, limit).toString())
                .build();
    }

    /** Plan du 03/12, point 20 : l'utilisateur connecte a-t-il le droit de corriger un billetage ? */
    private boolean droitCorrection(HttpSession hs) {
        @SuppressWarnings("unchecked")
        List<TPrivilege> privileges = (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        return privileges != null && DateConverter.hasAuthorityByName(privileges, CorrectionBilletage.DROIT);
    }

    /** Plan du 03/12, point 20 : billetage d'une caisse cloturee et ses versions (lecture seule). */
    @GET
    @Path("/{caisseId}/versions")
    public Response versions(@PathParam("caisseId") String caisseId) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(correctionBilletageService.versions(caisseId, droitCorrection(hs)).toString())
                .build();
    }

    /**
     * Plan du 03/12, point 20 : correction du billetage apres cloture (droit P_BT_CORRIGER_BILLETAGE, 3 au plus,
     * commentaire obligatoire). Corps : dixMille, cinqMille, deuxMille, mille, cinqCent, autre, commentaire.
     */
    @POST
    @Path("/{caisseId}/correction")
    public Response corriger(@PathParam("caisseId") String caisseId, String corps) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        int[] apres;
        String commentaire;
        try {
            JSONObject o = new JSONObject(corps == null ? "{}" : corps);
            apres = new int[] { o.getInt("dixMille"), o.getInt("cinqMille"), o.getInt("deuxMille"), o.getInt("mille"),
                    o.getInt("cinqCent"), o.getInt("autre") };
            commentaire = o.optString("commentaire", "");
        } catch (RuntimeException e) {
            return Response.ok().entity(
                    ResultFactory.getFailResult("Billetage invalide : chaque coupure doit être un nombre entier."))
                    .build();
        }
        return Response.ok().entity(
                correctionBilletageService.corriger(caisseId, apres, commentaire, tu, droitCorrection(hs)).toString())
                .build();
    }
}
