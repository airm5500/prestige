/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import dal.TUser;
import java.util.List;
import java.util.Map;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.report.ReportUtil;
import rest.service.CautionTiersPayantService;
import rest.service.dto.AddCautionDTO;
import rest.service.dto.CautionDTO;
import util.Constant;

/**
 *
 * @author koben
 */
@Path("v1/cautions")
@Produces("application/json")
@Consumes("application/json")
public class CautionRessource {

    @EJB
    private CautionTiersPayantService cautionTiersPayantService;
    @EJB
    private ReportUtil reportUtil;
    @Inject
    private HttpServletRequest servletRequest;

    @GET
    public Response findAll(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "tiersPayantId") String tiersPayantId, @QueryParam(value = "type") String type) {

        return Response.ok().entity(cautionTiersPayantService.fetch(tiersPayantId, type, start, limit).toString())
                .build();
    }

    /** Impression de la liste avec les filtres de l'ecran (plan du 24/12, point 1) ; msg = URL du PDF. */
    @GET
    @Path("/print")
    public Response print(@QueryParam(value = "tiersPayantId") String tiersPayantId,
            @QueryParam(value = "type") String type) {
        TUser user = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        if (user == null) {
            return echec(Constant.DECONNECTED_MESSAGE);
        }
        List<CautionDTO> cautions = cautionTiersPayantService.fetch(tiersPayantId, type, 0, 0, true);
        Map<String, Object> parametres = reportUtil.officineData(user);
        parametres.put("P_H_CLT_INFOS", "LISTE DES CAUTIONS");
        String filtre = "DEDUCTIBLE".equalsIgnoreCase(type) ? "Cautions déductibles"
                : "INFORMATIVE".equalsIgnoreCase(type) ? "Cautions informatives" : "Toutes les cautions";
        parametres.put("P_FILTRE", filtre + "   |   " + cautions.size() + " caution(s)");
        String url = reportUtil.buildReport(parametres, "cautions_liste", cautions);
        if (!reportUtil.editionEcrite(url)) {
            return echec("Impossible de générer le PDF");
        }
        return Response.ok().entity(new JSONObject().put("success", true).put("msg", url).toString()).build();
    }

    private static Response echec(String message) {
        return Response.ok().entity(new JSONObject().put("success", false).put("msg", message).toString()).build();
    }

    /** Type de la caution : corps {"deductible": true|false} ; refuse des qu'une vente l'a consommee. */
    @PUT
    @Path("{id}/type")
    public Response changerType(@PathParam("id") String id, AddCautionDTO demande) {
        return Response.ok().entity(
                cautionTiersPayantService.changerType(id, demande == null ? null : demande.getDeductible()).toString())
                .build();
    }

    @POST
    public Response add(AddCautionDTO addCaution) throws Exception {

        return Response.ok().entity(cautionTiersPayantService.addCaution(addCaution).toString()).build();
    }

    @DELETE
    @Path("{id}")
    public Response supprimerCaution(@PathParam("id") String id) throws Exception {

        return Response.ok().entity(cautionTiersPayantService.supprimerCaution(id).toString()).build();
    }

    @PUT
    public Response update(AddCautionDTO addCaution) throws Exception {

        return Response.ok().entity(cautionTiersPayantService.update(addCaution).toString()).build();
    }

    @GET
    @Path("/historiques")
    public Response getHistoriques(@QueryParam(value = "idCaution") String idCaution,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "dtStart") String dtStart) {
        return Response.ok().entity(cautionTiersPayantService.getHistoriquesView(idCaution, dtStart, dtEnd).toString())
                .build();
    }

    @GET
    @Path("/ventes")
    public Response getVentes(@QueryParam(value = "idCaution") String idCaution,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "dtStart") String dtStart) {
        return Response.ok().entity(cautionTiersPayantService.getVentesView(idCaution, dtStart, dtEnd).toString())
                .build();
    }
}
