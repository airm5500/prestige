/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.SalesParams;
import dal.TUser;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.core.Response;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.DeconditionService;
import rest.service.v2.dto.DeconditionnementParamsDTO;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 *
 * @author Kobena
 */
@Path("v1/decondition")
@Produces("application/json")
@Consumes("application/json")
public class DeconditionRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    DeconditionService deconditionService;

    @POST
    @Path("vente")
    public Response add(SalesParams params) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        params.setUserId(tu);
        JSONObject json = deconditionService.deconditionnementVente(params);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("deconditionner")
    public Response deconditionner(DeconditionnementParamsDTO params) throws Exception {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(executer(deconditionService, params, tu).toString()).build();
    }

    /**
     * Gestion des details, lot 5 : resultat en JSON ({success, msg, stocks avant et apres}). D1, D2 : un refus est
     * rendu avec sa cause, plus jamais une reponse vide prise pour un succes. D4 : un echec avec une cle deja
     * enregistree (double clic ou relance concurrente) rend l'operation faite par l'autre envoi. Partage avec l'onglet
     * « Suggestion détail ».
     */
    public static JSONObject executer(DeconditionService service, DeconditionnementParamsDTO params, TUser tu) {
        try {
            return service.deconditionner(params, tu);
        } catch (rest.service.impl.details.DeconditionnementRefuse e) {
            JSONObject deja = service.operation(params.getCle(), tu, params.getProduitId());
            if (deja != null) {
                return deja.put("rejoue", true);
            }
            return new JSONObject().put("success", false).put("msg", e.getMessage());
        } catch (Exception e) {
            JSONObject deja = service.operation(params.getCle(), tu, params.getProduitId());
            if (deja != null) {
                return deja.put("rejoue", true);
            }
            java.util.logging.Logger.getLogger(DeconditionRessource.class.getName()).log(java.util.logging.Level.SEVERE,
                    "deconditionnement", e);
            return new JSONObject().put("success", false).put("msg",
                    "L'opération a échoué : rien n'a été déconditionné. Réessayez.");
        }
    }
}
