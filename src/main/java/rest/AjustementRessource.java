/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.Params;
import commonTasks.dto.SalesStatsParams;
import dal.TUser;
import java.time.LocalDate;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.HeaderParam;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.AjustementAnalyseService;
import rest.service.LotService;
import rest.service.MvtProduitService;
import rest.service.mobile.MobileClientRefService;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 *
 * @author DICI
 */
@Path("v1/ajustement")
@Produces("application/json")
@Consumes("application/json")
public class AjustementRessource {

    /* demandes des applications mobiles (1) : droit du menu « Ajustement du stock », verifie par le serveur */
    private static final String DROIT = "P_SM_AJUSTEMENT";
    private static final String LIBELLE = "Ajustement du stock";

    private static final String X_CLIENT_REF = "X-Client-Ref";
    @EJB
    private MobileClientRefService mobileClientRefService;

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    MvtProduitService mvtProduitService;
    @EJB
    private LotService lotService;
    @EJB
    private AjustementAnalyseService ajustementAnalyseService;
    @EJB
    private rest.service.ReserveService reserveService;
    @EJB
    private rest.service.SuggestionReserveService suggestionReserveService;

    private TUser getUser() {
        HttpSession hs = servletRequest.getSession();
        return (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
    }

    @POST
    @Path("creeation")
    public Response createAjustement(Params params, @HeaderParam(X_CLIENT_REF) String clientRef) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        params.setOperateur(tu);
        String json = uneFois(clientRef, MobileClientRefService.TYPE_AJUSTEMENT,
                () -> mvtProduitService.creerAjustement(params), r -> {
                    JSONObject data = r.optJSONObject("data");
                    return data == null ? null : data.optString("lgAJUSTEMENTID", null);
                });
        return Response.ok().entity(json).build();
    }

    @PUT
    @Path("{id}")
    public Response cloreAjustement(@PathParam("id") String id, Params params,
            @HeaderParam(X_CLIENT_REF) String clientRef) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        params.setRefParent(id);
        String json = uneFois(clientRef, MobileClientRefService.TYPE_CLOTURE_AJUSTEMENT,
                () -> mvtProduitService.cloreAjustement(params), r -> id);
        return Response.ok().entity(json).build();
    }

    /* Demandes des applications mobiles (1, 13) : meme X-Client-Ref = meme reponse, rien de refait. */
    private String uneFois(String clientRef, String type, java.util.function.Supplier<JSONObject> operation,
            java.util.function.Function<JSONObject, String> identifiant) {
        return mobileClientRefService.uneFois(clientRef, type, operation, identifiant);
    }

    /** audit 06 AJ-02 : lots du produit encore en stock (liste « Lot » de la ligne d'ajustement) */
    @GET
    @Path("lots/{produitId}")
    public Response lotsAjustement(@PathParam("produitId") String produitId) throws JSONException {
        return Response.ok().entity(lotService.lotsEnStock(produitId).toString()).build();
    }

    @POST
    @Path("add/item")
    public Response ajusterProduitAjustement(Params params) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        JSONObject json = mvtProduitService.ajusterProduitAjustement(params);
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("item/{id}")
    public Response modifierProduitAjustement(@PathParam("id") String id, Params params) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        params.setRef(id);
        JSONObject json = mvtProduitService.modifierProduitAjustement(params);
        return Response.ok().entity(json.toString()).build();
    }

    @DELETE
    @Path("item/{id}")
    public Response modifierProduitAjustement(@PathParam("id") String id) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        JSONObject json = mvtProduitService.removeAjustementDetail(id);
        return Response.ok().entity(json.toString()).build();
    }

    @DELETE
    @Path("{id}")
    public Response annulerAjustement(@PathParam("id") String id) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        TUser moi = Droits.utilisateur(servletRequest);
        if (!moi.getLgUSERID().equals(mvtProduitService.createurAjustement(id))
                && !Droits.a(servletRequest, "ACTION_DELETE_AJUSTEMENT")) {
            return Droits.interdit("Suppression d'un ajustement d'un autre utilisateur");
        }
        JSONObject json = mvtProduitService.annulerAjustement(id);
        return Response.ok().entity(json.toString()).build();
    }
    //

    @GET
    @Path("items")
    public Response ajsutementsDetails(@QueryParam(value = "query") String query,
            @QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "ajustementId") String ajustementId) throws JSONException {

        SalesStatsParams body = new SalesStatsParams();
        body.setAll(false);
        body.setQuery(query);
        body.setLimit(limit);
        body.setStart(start);
        JSONObject jsono = mvtProduitService.ajsutementsDetails(body, ajustementId);
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Cree un inventaire reserve sur les produits d'un ajustement.
     *
     * <p>
     * Enchainement naturel : on vient de corriger des quantites, on veut les recompter.
     */
    @POST
    @Path("{id}/inventaire")
    public Response inventaireDepuisAjustement(@PathParam("id") String id) throws JSONException {
        TUser user = getUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        java.util.Set<String> produits = mvtProduitService.produitsDeLAjustement(id);
        if (produits.isEmpty()) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("message", "Cet ajustement ne contient aucun produit.").toString()).build();
        }
        JSONObject json = reserveService.createInventaireFromSelection(user, produits,
                "Inventaire issu de l'ajustement " + id);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Cree une suggestion de reserve sur les produits d'un ajustement.
     *
     * <p>
     * Le sens et la quantite proposee restent calcules par le service des suggestions : l'ajustement ne fournit que la
     * liste des produits.
     */
    @POST
    @Path("{id}/suggestion")
    public Response suggestionDepuisAjustement(@PathParam("id") String id, String body) throws JSONException {
        TUser user = getUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        String categorie = in.optString("categorie", null);
        Integer motifId = in.has("motifId") && !in.isNull("motifId") ? in.optInt("motifId") : null;
        String commentaire = in.optString("commentaire", "Suggestion issue de l'ajustement " + id);

        java.util.Set<String> produits = mvtProduitService.produitsDeLAjustement(id);
        if (produits.isEmpty()) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("message", "Cet ajustement ne contient aucun produit.").toString()).build();
        }
        java.util.List<JSONObject> items = new java.util.ArrayList<>();
        for (String familleId : produits) {
            items.add(new JSONObject().put("lg_FAMILLE_ID", familleId));
        }
        JSONObject json = suggestionReserveService.creer(user, categorie, motifId, commentaire, items);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    public Response allAjustement(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "typeFiltre") String typeFiltre,
            @QueryParam(value = "zone") String zone, @QueryParam(value = "nature") String nature)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        /*
         * Un ajustement cloture ne s'annule jamais (refus serveur, code ETAT) : la liste n'offre aucune annulation.
         * L'ancien calcul comparait un NOM de privilege a son identifiant ("030920172") et valait donc toujours faux ;
         * la valeur est maintenant fixee explicitement, sans changement de comportement (15/10).
         */
        SalesStatsParams body = new SalesStatsParams();
        body.setLimit(limit);
        body.setStart(start);
        body.setQuery(query);
        body.setCanCancel(false);
        body.setShowAll(true);
        body.setAll(false);
        body.setUserId(tu);
        body.setTypeFiltre(typeFiltre);
        body.setZone(zone);
        body.setNature(nature);
        try {
            body.setDtEnd(LocalDate.parse(dtEnd));
            body.setDtStart(LocalDate.parse(dtStart));
        } catch (Exception e) {
        }

        JSONObject jsono = mvtProduitService.ajsutements(body);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("analyse")
    public Response analyse(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "motifId") String motifId) throws JSONException {
        TUser tu = getUser();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = ajustementAnalyseService.fetchAnalyse(tu, dtStart, dtEnd, motifId, start, limit);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("analyse/details")
    public Response analyseDetails(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "familleId") String familleId, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "motifId") String motifId)
            throws JSONException {
        TUser tu = getUser();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = ajustementAnalyseService.fetchAnalyseDetails(tu, familleId, dtStart, dtEnd, motifId, start,
                limit);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("analyse/csv")
    @Produces("text/csv")
    public Response analyseCsv(@QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "motifId") String motifId) throws Exception {
        TUser tu = getUser();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        byte[] data = ajustementAnalyseService.exportCsv(tu, dtStart, dtEnd, motifId);
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"analyse_ajustements.csv\"")
                .build();
    }

    @GET
    @Path("analyse/excel")
    @Produces("application/vnd.ms-excel")
    public Response analyseExcel(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "motifId") String motifId) throws Exception {
        TUser tu = getUser();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        byte[] data = ajustementAnalyseService.exportExcel(tu, dtStart, dtEnd, motifId);
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"analyse_ajustements.xls\"")
                .build();
    }

    @GET
    @Path("analyse/suggestion")
    public Response analyseSuggestion(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "motifId") String motifId)
            throws JSONException {
        TUser tu = getUser();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = ajustementAnalyseService.createSuggestion(tu, dtStart, dtEnd, motifId);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("analyse/inventaire")
    public Response analyseInventaire(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "motifId") String motifId)
            throws JSONException {
        TUser tu = getUser();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = ajustementAnalyseService.createInventaire(tu, dtStart, dtEnd, motifId);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("analyse/pdf")
    public Response analysePdf(@QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "motifId") String motifId) throws JSONException {
        TUser tu = getUser();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        String file = ajustementAnalyseService.printPdf(tu, dtStart, dtEnd, motifId);
        // redirection vers le PDF genere (meme principe que BalancePdfServlet)
        return Response.status(Response.Status.FOUND)
                .location(java.net.URI.create(servletRequest.getContextPath() + file)).build();
    }
}
