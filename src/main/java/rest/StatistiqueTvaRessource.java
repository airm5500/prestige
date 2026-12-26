package rest;

import commonTasks.dto.Params;
import dal.TUser;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONException;
import org.json.JSONObject;
import rest.report.ReportUtil;
import rest.service.BalanceService;
import rest.service.RecapTvaService;
import toolkits.parameters.commonparameter;
import rest.service.TvaDataService;
import rest.service.dto.BalanceParamsDTO;
import rest.service.tva.LigneRecapTva;
import rest.service.tva.MemoireRecapTva;
import rest.service.tva.RecapTva;
import util.Constant;

/**
 *
 * @author koben
 */
@Path("v3")
@Produces("application/json")
@Consumes("application/json")
public class StatistiqueTvaRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private TvaDataService dataService;
    @EJB
    private BalanceService balanceService;
    @EJB
    private RecapTvaService recapTvaService;
    @EJB
    private ReportUtil reportUtil;
    @EJB
    private rest.service.impl.ControleTvaBlService controleTvaBl;
    @EJB
    private rest.service.ExcelGeneratorService excelGenerator;

    @GET
    @Path("tvas/criterion")
    public Response tvastatCriterion(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json;
        if (!this.balanceService.useLastUpdateStats()) {
            Params params = new Params();
            params.setDtEnd(dtEnd);
            params.setDtStart(dtStart);
            params.setOperateur(tu);
            json = dataService.statistiqueTvaViewSomeCriteria(params);
        } else {
            json = this.balanceService.statistiqueTvaView(BalanceParamsDTO.builder().dtEnd(dtEnd).dtStart(dtStart)
                    .emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build());
        }

        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("tvas")
    public Response tvastat(@QueryParam(value = "typeVente") String typeVente,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        if (this.balanceService.useLastUpdateStats()) {
            boolean isTvaVNO = StringUtils.isNotBlank(typeVente) && !typeVente.equalsIgnoreCase("TOUT");

            return Response.ok()
                    .entity(this.balanceService
                            .statistiqueTvaView(
                                    BalanceParamsDTO.builder().dtEnd(dtEnd).dtStart(dtStart).vnoOnly(isTvaVNO)
                                            .emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build())
                            .toString())
                    .build();
        }
        Params params = new Params();
        params.setDtEnd(dtEnd);
        params.setDtStart(dtStart);
        params.setOperateur(tu);
        JSONObject json;
        if (StringUtils.isNotBlank(typeVente) && !typeVente.equalsIgnoreCase("TOUT")) {
            json = dataService.statistiqueTvaVnoOnlyView(params);
        } else {
            json = dataService.statistiqueTvaView(params);
        }

        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("tvamobile")
    public Response tvastats(@QueryParam(value = "typeVente") String typeVente,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd)
            throws JSONException {
        String TEmplacement = Constant.EMPLACEMENT;
        if (this.balanceService.useLastUpdateStats()) {
            boolean isTvaVNO = StringUtils.isNotBlank(typeVente) && !typeVente.equalsIgnoreCase("TOUT");

            return Response.ok()
                    .entity(this.balanceService.statistiqueTvaView(BalanceParamsDTO.builder().dtEnd(dtEnd)
                            .dtStart(dtStart).vnoOnly(isTvaVNO).emplacementId(TEmplacement).build()).toString())
                    .build();
        }
        Params params = new Params();
        params.setDtEnd(dtEnd);
        params.setDtStart(dtStart);
        JSONObject json;
        if (StringUtils.isNotBlank(typeVente) && !typeVente.equalsIgnoreCase("TOUT")) {
            json = dataService.statistiqueTvaVnoOnlyView(params);
        } else {
            json = dataService.statistiqueTvaView(params);
        }

        return Response.ok().entity(json.toString()).build();
    }

    /** Recap TVA de l'annee (plan du 24/12, point 8) : « lignes » et « total » pour l'etat annuel, « parTaux ». */
    @GET
    @Path("tvas/recap-annuel")
    public Response recapAnnuel(@QueryParam(value = "annee") String annee) {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Integer an = anneeValide(annee);
        if (an == null) {
            return echec("Année non valide");
        }
        RecapTva recap = calculer(an, tu);
        return Response.ok().entity(new JSONObject(recap).put("success", true).toString()).build();
    }

    /** PDF de la presentation affichee : TAUX (« Par taux »), sinon l'etat annuel ; msg = URL du fichier. */
    @GET
    @Path("tvas/recap-annuel/print")
    public Response imprimerRecapAnnuel(@QueryParam(value = "annee") String annee,
            @QueryParam(value = "presentation") String presentation) {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Integer an = anneeValide(annee);
        if (an == null) {
            return echec("Année non valide");
        }
        /* demande du 26/12 : l'ecran vient de calculer cette annee, l'edition reprend son resultat */
        RecapTva recap = MemoireRecapTva.relire(servletRequest.getSession().getAttribute(MemoireRecapTva.CLE), an,
                tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), tu.getLgUSERID(), System.currentTimeMillis());
        if (recap == null) {
            recap = calculer(an, tu);
        }
        Map<String, Object> parametres = reportUtil.officineData(tu);
        String url;
        if ("TAUX".equalsIgnoreCase(presentation)) {
            parametres.put("P_H_CLT_INFOS", "RECAPITULATIF ANNUEL DE LA TVA PAR TAUX " + an);
            url = reportUtil.buildReport(parametres, "recap_tva_taux", recap.getParTaux());
        } else {
            parametres.put("P_H_CLT_INFOS", "ETAT  ANNUEL  DES  TAXES  EXIGIBLES, DEDUCTIBLES, ET PAYEES " + an);
            List<LigneRecapTva> lignes = new ArrayList<>(recap.getLignes());
            lignes.add(recap.getTotal());
            url = reportUtil.buildReport(parametres, "recap_tva_annuel", lignes);
        }
        if (!reportUtil.editionEcrite(url)) {
            return echec("Impossible de générer le PDF");
        }
        /* les chiffres du PDF, pour que l'ecran affiche les memes */
        return Response.ok().entity(
                new JSONObject().put("success", true).put("msg", url).put("recap", new JSONObject(recap)).toString())
                .build();
    }

    private RecapTva calculer(int annee, TUser tu) {
        String emplacement = tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        RecapTva recap = recapTvaService.recap(annee, emplacement);
        servletRequest.getSession().setAttribute(MemoireRecapTva.CLE,
                new MemoireRecapTva(recap, emplacement, tu.getLgUSERID(), System.currentTimeMillis()));
        return recap;
    }

    /** Demande du 26/12 : bons de l'annee dont la TVA ne correspond pas a leurs produits, charges a part. */
    @GET
    @Path("tvas/recap-annuel/bons-a-verifier")
    public Response bonsAVerifier(@QueryParam(value = "annee") String annee) {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Integer an = anneeValide(annee);
        if (an == null) {
            return echec("Année non valide");
        }
        return Response.ok().entity(controleTvaBl.vue(an, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).toString())
                .build();
    }

    @GET
    @Path("tvas/recap-annuel/bons-a-verifier/excel")
    @Produces("application/vnd.ms-excel")
    public Response bonsAVerifierExcel(@QueryParam(value = "annee") String annee) throws java.io.IOException {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
        Integer an = anneeValide(annee);
        if (tu == null || an == null) {
            return Response.status(tu == null ? Response.Status.UNAUTHORIZED : Response.Status.BAD_REQUEST).build();
        }
        return Response
                .ok(excelGenerator.generate(controleTvaBl.classeur(an, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()),
                        "Bons à vérifier"))
                .header("Content-Disposition", "attachment; filename=bons_tva_a_verifier_" + an + ".xls").build();
    }

    private static Response echec(String message) {
        return Response.ok().entity(new JSONObject().put("success", false).put("msg", message).toString()).build();
    }

    /** Annee demandee, de 2000 a l'annee en cours ; vide : l'annee en cours ; sinon null. */
    static Integer anneeValide(String annee) {
        int courante = java.time.LocalDate.now().getYear();
        if (StringUtils.isBlank(annee)) {
            return courante;
        }
        try {
            int an = Integer.parseInt(annee.trim());
            return an >= 2000 && an <= courante ? an : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

}
