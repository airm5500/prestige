package rest;

import dal.TUser;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.*;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.BalanceService;
import rest.service.dto.BalanceParamsDTO;

import util.Constant;

/**
 *
 * @author koben
 */
@Path("v1/tableau-board")
@Produces("application/json")
@Consumes("application/json")
public class TableauBoardRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private BalanceService balanceService;

    @GET
    @Path("/carnet")
    public Response getTableauCarnet(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd,
            @DefaultValue("false") @QueryParam(value = "monthly") boolean monthly) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = this.balanceService
                .tableauBoardDatas(BalanceParamsDTO.builder().dtStart(dtStart).dtEnd(dtEnd).byMonth(monthly)
                        .showAllAmount(true).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build());

        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("/tableau")
    public Response getTableau(@QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @DefaultValue("false") @QueryParam(value = "monthly") boolean monthly) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        JSONObject json = this.balanceService
                .tableauBoardDatas(BalanceParamsDTO.builder().dtStart(dtStart).dtEnd(dtEnd).byMonth(monthly)
                        .showAllAmount(false).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build());
        /*
         * demande du 28/12 : part reprise d'un autre logiciel, sous les totaux Prestige (CA NET, ACHAT NET) ; seulement
         * ce tableau de l'officine, pas celui du carnet
         */
        JSONObject m = json.optJSONObject("metaData");
        json.put("reprise", balanceService.reprise(dtStart, dtEnd, m == null ? 0 : m.optLong("montantNet"),
                m == null ? 0 : m.optLong("montantAchat")));
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Plan du 03/12, point 22 : « Évolution du CA » (CA net et clients par jour, taux par rapport aux mêmes jours de la
     * semaine précédente). Les chiffres sont ceux du tableau ci-dessus (même calcul, mêmes paramètres), lus sur la
     * semaine affichée et la précédente. {@code jour} : aujourd'hui par défaut.
     */
    @GET
    @Path("/evolution-ca")
    public Response getEvolutionCa(@QueryParam(value = "jour") String jour) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        java.time.LocalDate j;
        try {
            j = jour == null || jour.trim().isEmpty() ? java.time.LocalDate.now()
                    : java.time.LocalDate.parse(jour.trim());
        } catch (java.time.format.DateTimeParseException e) {
            return Response.ok().entity(new JSONObject().put("success", false).put("msg", "Date invalide.").toString())
                    .build();
        }
        java.time.LocalDate debut = rest.service.impl.EvolutionCa.debut(j).minusWeeks(1),
                fin = rest.service.impl.EvolutionCa.fin(j);
        java.util.Map<java.time.LocalDate, long[]> parJour = new java.util.HashMap<>();
        this.balanceService.getTableauBoardData(
                BalanceParamsDTO.builder().dtStart(debut.toString()).dtEnd(fin.toString()).byMonth(false)
                        .showAllAmount(false).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build())
                .values().forEach(liste -> liste.forEach(l -> {
                    if (l.getMvtDate() != null) {
                        parJour.put(l.getMvtDate(), new long[] { l.getMontantNet() == null ? 0 : l.getMontantNet(),
                                l.getNbreVente() == null ? 0 : l.getNbreVente() });
                    }
                }));
        return Response.ok().entity(rest.service.impl.EvolutionCa.construire(j, parJour).toString()).build();
    }
}
