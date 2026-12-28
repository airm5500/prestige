/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.CaisseParamsDTO;
import commonTasks.dto.MvtCaisseDTO;
import commonTasks.dto.Params;
import dal.TPrivilege;
import dal.TUser;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.BalanceService;
import rest.service.CaisseService;
import rest.service.GenerateTicketService;
import rest.service.ListCaisseService;
import rest.service.dto.BalanceParamsDTO;
import rest.service.dto.CoffreCaisseDTO;
import rest.service.dto.MvtCaisseSummaryDTO;
import rest.service.exception.CaisseUsingExeception;
import util.DateConverter;
import util.Constant;

/**
 *
 * @author Kobena
 */
@Path("v1/caisse")
@Produces("application/json")
@Consumes("application/json")
public class CaisseRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private CaisseService caisseService;

    @EJB
    GenerateTicketService generateTicketService;
    @EJB
    private BalanceService balanceService;
    @EJB
    private ListCaisseService listCaisseService;
    @EJB
    private rest.service.utils.ReportExcelExportService reportExcelExportService;

    public TUser getUser() {
        return Utils.getConnectedUser(servletRequest);
    }

    @GET
    @Path("listecaisse")
    public Response geListeCaisse(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "page") int p, @QueryParam(value = "user") String lgUserId,
            @QueryParam(value = "reglement") String lgTypeReglementId,
            @QueryParam(value = "startDate") String dtDateDebut, @QueryParam(value = "endDate") String dtDateFin,
            @QueryParam(value = "startH") String hdebut, @QueryParam(value = "endH") String hfin,
            @QueryParam(value = "findClient") boolean findClient) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        CaisseParamsDTO caisseParams = new CaisseParamsDTO();
        caisseParams.setLimit(limit);
        caisseParams.setStart(start);
        caisseParams.setAll(false);

        if (!StringUtils.isEmpty(dtDateFin)) {
            caisseParams.setEnd(LocalDate.parse(dtDateFin));
        }
        if (!StringUtils.isEmpty(dtDateDebut)) {
            caisseParams.setStartDate(LocalDate.parse(dtDateDebut));
        }
        if (!StringUtils.isEmpty(hdebut)) {
            caisseParams.setStartHour(LocalTime.parse(hdebut));
        }
        if (!StringUtils.isEmpty(hfin)) {
            caisseParams.setStartEnd(LocalTime.parse(hfin));
        }
        if (!StringUtils.isEmpty(lgTypeReglementId)) {
            caisseParams.setTypeReglementId(lgTypeReglementId);
        }
        if (!StringUtils.isEmpty(lgUserId)) {
            caisseParams.setUtilisateurId(lgUserId);
        }
        caisseParams.setFindClient(findClient);
        caisseParams.setEmplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());

        JSONObject json = listCaisseService.donneeCaisses(caisseParams);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Plan du 19/11, point 15 : export CSV ou Excel de « Liste de caisse » et de « Visualiser la caisse ». Memes
     * criteres et memes donnees que l'ecran (meme service), mais toute la periode et non la seule page affichee : les
     * mouvements, puis les totaux par mode de reglement de la barre du bas.
     */
    @GET
    @Path("listecaisse/export")
    public Response exporterListeCaisse(@QueryParam("format") String format, @QueryParam("ecran") String ecran,
            @QueryParam(value = "user") String lgUserId, @QueryParam(value = "reglement") String lgTypeReglementId,
            @QueryParam(value = "startDate") String dtDateDebut, @QueryParam(value = "endDate") String dtDateFin,
            @QueryParam(value = "startH") String hdebut, @QueryParam(value = "endH") String hfin,
            @QueryParam("reglementLibelle") String reglementLibelle,
            @QueryParam("utilisateurLibelle") String utilisateurLibelle) throws java.io.IOException {
        TUser tu = getUser();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        CaisseParamsDTO caisseParams = new CaisseParamsDTO();
        caisseParams.setAll(true);
        LocalDate debut = StringUtils.isEmpty(dtDateDebut) ? LocalDate.now() : LocalDate.parse(dtDateDebut);
        LocalDate fin = StringUtils.isEmpty(dtDateFin) ? LocalDate.now() : LocalDate.parse(dtDateFin);
        caisseParams.setStartDate(debut);
        caisseParams.setEnd(fin);
        if (!StringUtils.isEmpty(hdebut)) {
            caisseParams.setStartHour(LocalTime.parse(hdebut));
        }
        if (!StringUtils.isEmpty(hfin)) {
            caisseParams.setStartEnd(LocalTime.parse(hfin));
        }
        if (!StringUtils.isEmpty(lgTypeReglementId)) {
            caisseParams.setTypeReglementId(lgTypeReglementId);
        }
        if (!StringUtils.isEmpty(lgUserId)) {
            caisseParams.setUtilisateurId(lgUserId);
        }
        caisseParams.setEmplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        List<rest.service.v2.dto.VisualisationCaisseDTO> mouvements = listCaisseService.fetchAllExport(caisseParams);
        /* comme l'ecran : sans mouvement, pas de totaux */
        List<commonTasks.dto.SumCaisseDTO> totaux = mouvements.isEmpty() ? java.util.Collections.emptyList()
                : listCaisseService.fetchSummary(caisseParams);
        List<rest.report.excel.ListeCaisseExport.Ligne> lignes = rest.report.excel.ListeCaisseExport.lignes(mouvements,
                totaux);
        boolean visualisation = "visualisation".equalsIgnoreCase(ecran);
        String nom = (visualisation ? "visualisation_caisse_" : "liste_caisse_") + debut + "_" + fin;
        if ("csv".equalsIgnoreCase(format)) {
            return Response.ok(rest.report.excel.ListeCaisseExport.csv(lignes), "text/csv; charset=UTF-8")
                    .header("Content-Disposition", "attachment; filename=\"" + nom + ".csv\"").build();
        }
        java.time.format.DateTimeFormatter f = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");
        List<String> criteres = new java.util.ArrayList<>();
        criteres.add("Période : du " + debut.format(f) + (StringUtils.isEmpty(hdebut) ? "" : " " + hdebut) + " au "
                + fin.format(f) + (StringUtils.isEmpty(hfin) ? "" : " " + hfin));
        if (!StringUtils.isEmpty(lgTypeReglementId)) {
            criteres.add("Type de règlement : "
                    + (StringUtils.isEmpty(reglementLibelle) ? lgTypeReglementId : reglementLibelle));
        }
        if (!StringUtils.isEmpty(lgUserId)) {
            criteres.add("Utilisateur : " + (StringUtils.isEmpty(utilisateurLibelle) ? lgUserId : utilisateurLibelle));
        }
        byte[] data = rest.report.excel.ListeCaisseExport.excel(lignes,
                visualisation ? "Visualisation de la caisse" : "Liste de caisse", criteres);
        return Response.ok(data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                .header("Content-Disposition", "attachment; filename=\"" + nom + ".xlsx\"").build();
    }

    @GET
    @Path("balancesalecash")
    public Response balanceCaisse(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject json = balanceService.getBalanceVenteCaisseDataView(BalanceParamsDTO.builder().dtStart(dtStart)
                .dtEnd(dtEnd).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build());
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("point-mobile-money/autorisation")
    public Response pointMobileMoneyAutorisation() {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        boolean authorize = (tu != null) && caisseService.hasPointMobileMoneyPrivilege(tu);
        return Response.ok().entity(new JSONObject().put("authorize", authorize).toString()).build();
    }

    @GET
    @Path("point-mobile-money")
    public Response pointMobileMoney() {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        if (!caisseService.hasPointMobileMoneyPrivilege(tu)) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("message", "Vous n'avez pas le privilège requis pour le point mobile money").toString())
                    .build();
        }
        return Response.ok().entity(caisseService.pointMobileMoney(tu).toString()).build();
    }

    @PUT
    @Path("validatecloture/{id}")
    public Response closeResumeCaisse(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = caisseService.closeCaisse(tu, id);
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("rollbackclose/{id}")
    public Response rolBack(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = caisseService.rollbackcloseCaisse(tu, id);
        return Response.ok().entity(json.toString()).build();
    }

    /** Retours du 10/10 (section 16) : analyse des ecarts de caisse (negatif = manquant). */
    @GET
    @Path("analyse-ecarts")
    public Response analyseEcarts(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "userId") String userId,
            @QueryParam(value = "tolerance") Long tolerance) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        LocalDate fin = LocalDate.now(), debut = fin.minusMonths(5).withDayOfMonth(1);
        try {
            if (StringUtils.isNotBlank(dtStart)) {
                debut = LocalDate.parse(dtStart.trim());
            }
            if (StringUtils.isNotBlank(dtEnd)) {
                fin = LocalDate.parse(dtEnd.trim());
            }
        } catch (Exception e) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Dates invalides.").toString()).build();
        }
        if (debut.isAfter(fin)) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("msg", "La date de début doit précéder la date de fin.").toString()).build();
        }
        @SuppressWarnings("unchecked")
        List<TPrivilege> lstTPrivilege = (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        boolean allActivitis = Constant.hasAuthorityByName(lstTPrivilege, Constant.P_SHOW_ALL_ACTIVITY);
        long tol = tolerance == null ? 0 : Math.max(0, Math.min(tolerance, 1_000_000));
        return Response.ok().entity(caisseService.analyseEcarts(debut, fin, tu, allActivitis, userId, tol).toString())
                .build();
    }

    @GET
    @Path("resumecaisse")
    public Response resumecaisse(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "userId") String userId,
            @QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        /* « Au » seul etait ignore (audit du 24/12) ; meme regle dans l'edition, Balance.gestionCaissepdf */
        util.PeriodeSaisie periode = util.PeriodeSaisie.lire(dtStart, dtEnd);
        LocalDate dtSt = periode.debut;
        LocalDate dtEn = periode.fin;
        List<TPrivilege> lstTPrivilege = (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        boolean cancel = DateConverter.hasAuthorityByName(lstTPrivilege, Constant.P_BT_ANNULER_CLOTURE_CAISSE);
        boolean allActivitis = Constant.hasAuthorityByName(lstTPrivilege, Constant.P_SHOW_ALL_ACTIVITY);
        JSONObject json = caisseService.getResumeCaisse(dtSt, dtEn, tu, cancel, allActivitis, start, limit, false,
                userId);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("tableauboard")
    public Response tableauBoard(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd,
            @DefaultValue("false") @QueryParam(value = "monthly") boolean monthly) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject json = this.balanceService.tableauBoardDatas(BalanceParamsDTO.builder().dtStart(dtStart).dtEnd(dtEnd)
                .byMonth(monthly).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build());

        return Response.ok().entity(json.toString()).build();
    }

    /** Plan du 12/11 : types de reglement actifs et leurs modes, pour la fenetre « Mouvement de caisse ». */
    @GET
    @Path("mvt-caisse/modes")
    public Response modesMvtCaisse() {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(caisseService.modesMvtCaisse().toString()).build();
    }

    @POST
    @Path("addmvtCaisse")
    public Response addMvtCaisse(MvtCaisseDTO caisseDTO) throws Exception {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject json = caisseService.createMvt(caisseDTO, tu);
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("attribuerfondcaisse/{id}")
    public Response attribuerFondCaisse(@PathParam("id") String id, Params p) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = caisseService.attribuerFondDeCaisse(id, tu, p.getValue());
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Plan du 14/11, point 5 : l'ecran unique « Ouverture / clôture de caisse » garde a chaque cote le droit de son
     * ancien menu (P_SM_OUVERTURECAISSE pour l'ouverture, P_SM_CAISSE pour la cloture).
     */
    @GET
    @Path("droits-ecran")
    public Response droitsEcranCaisse() throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        @SuppressWarnings("unchecked")
        List<TPrivilege> privileges = (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        boolean ouverture = privileges != null && DateConverter.hasAuthorityByName(privileges, "P_SM_OUVERTURECAISSE");
        boolean cloture = privileges != null && DateConverter.hasAuthorityByName(privileges, "P_SM_CAISSE");
        return Response.ok().entity(
                new JSONObject().put("success", true).put("ouverture", ouverture).put("cloture", cloture).toString())
                .build();
    }

    @POST
    @Path("ouvrir-caisse")
    public Response validationFondCaisse(CoffreCaisseDTO coffreCaisse) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = new JSONObject();
        try {
            json.put("mvtId", caisseService.ouvrirCaisse(tu, coffreCaisse));
        } catch (CaisseUsingExeception e) {
            // Caisse deja ouverte ou fond deja attribue : ce n'est pas une panne, c'est une situation que la
            // caissiere doit lire et corriger. Le motif remonte a l'ecran au lieu d'une erreur 500.
            return Response.ok().entity(ResultFactory.getFailResult(e.getMessage())).build();
        }
        json.put("success", true);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("rapport-gestion")
    public Response rapportGestion(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Params p = new Params();
        p.setDtStart(dtStart);
        p.setDtEnd(dtEnd);
        p.setOperateur(tu);
        JSONObject json = caisseService.rapportGestionViewData(p);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("tickez")
    public Response ticketZ(Params params) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        params.setOperateur(tu);
        JSONObject json = generateTicketService.ticketZ(params);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("mvtcaisses")
    public Response mvtcaisses(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "user") String lgUSERID, @QueryParam(value = "dtStart") String dtDebut,
            @QueryParam(value = "dtEnd") String dtFin, @QueryParam(value = "typeMvtId") String typeMvtId) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        CaisseParamsDTO caisseParams = new CaisseParamsDTO();
        caisseParams.setLimit(limit);
        caisseParams.setStart(start);

        if (!StringUtils.isEmpty(dtFin)) {
            caisseParams.setEnd(LocalDate.parse(dtFin));
        }
        if (!StringUtils.isEmpty(dtDebut)) {
            caisseParams.setStartDate(LocalDate.parse(dtDebut));
        }
        if (!StringUtils.isEmpty(lgUSERID)) {
            caisseParams.setUtilisateurId(lgUSERID);
        }
        if (!StringUtils.isEmpty(typeMvtId)) {
            caisseParams.setTypeMvtId(typeMvtId);
        }

        caisseParams.setEmplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());

        JSONObject json = caisseService.mouvementCaisses(caisseParams);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Export Excel du journal de caisse, sur EXACTEMENT les criteres de la liste affichee.
     *
     * <p>
     * L'ecran n'offrait que l'impression PDF : retravailler les chiffres -- filtrer, totaliser, rapprocher -- imposait
     * de les ressaisir a la main.
     * </p>
     */
    @GET
    @Path("mvtcaisses/excel")
    @Produces("application/vnd.ms-excel")
    public Response mvtcaissesExcel(@QueryParam(value = "user") String lgUSERID,
            @QueryParam(value = "dtStart") String dtDebut, @QueryParam(value = "dtEnd") String dtFin,
            @QueryParam(value = "typeMvtId") String typeMvtId) throws java.io.IOException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        CaisseParamsDTO caisseParams = new CaisseParamsDTO();
        // Pas de pagination : l'export porte sur toute la periode, pas sur la page affichee. Une
        // exportation qui ne rendrait que les vingt lignes visibles serait un piege silencieux.
        caisseParams.setStart(0);
        caisseParams.setLimit(Integer.MAX_VALUE);
        if (!StringUtils.isEmpty(dtFin)) {
            caisseParams.setEnd(LocalDate.parse(dtFin));
        }
        if (!StringUtils.isEmpty(dtDebut)) {
            caisseParams.setStartDate(LocalDate.parse(dtDebut));
        }
        if (!StringUtils.isEmpty(lgUSERID)) {
            caisseParams.setUtilisateurId(lgUSERID);
        }
        if (!StringUtils.isEmpty(typeMvtId)) {
            caisseParams.setTypeMvtId(typeMvtId);
        }
        caisseParams.setEmplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());

        JSONObject json = caisseService.mouvementCaisses(caisseParams);
        org.json.JSONArray lignes = json.optJSONArray("data") == null ? new org.json.JSONArray()
                : json.getJSONArray("data");
        java.util.List<JSONObject> donnees = new java.util.ArrayList<>();
        for (int i = 0; i < lignes.length(); i++) {
            donnees.add(lignes.getJSONObject(i));
        }
        String titre = "JOURNAL DE CAISSE" + (StringUtils.isEmpty(dtDebut) ? ""
                : " - du " + dtDebut + " au " + StringUtils.defaultString(dtFin, dtDebut));
        byte[] data = reportExcelExportService.createExcelReport(titre, ENTETES_JOURNAL_CAISSE, donnees, (row, o) -> {
            int col = 0;
            row.createCell(col++).setCellValue(o.optString("dateMvt"));
            row.createCell(col++).setCellValue(o.optString("libelleTypeMvt"));
            row.createCell(col++).setCellValue(o.optString("libelleRegl"));
            row.createCell(col++).setCellValue(o.optString("refTicket"));
            row.createCell(col++).setCellValue(o.optString("numPieceComptable"));
            row.createCell(col++).setCellValue(o.optString("banque"));
            row.createCell(col++).setCellValue(o.optString("lieux"));
            row.createCell(col++).setCellValue(o.optString("userFullName"));
            row.createCell(col++).setCellValue(o.optString("commentaire"));
            row.createCell(col).setCellValue(o.optLong("amount", 0L));
        });
        String nomFichier = "journal_caisse_" + java.time.LocalDateTime.now()
                .format(java.time.format.DateTimeFormatter.ofPattern("dd_MM_yyyy_H_mm_ss")) + ".xls";
        return Response.ok(data, "application/vnd.ms-excel").encoding("UTF-8")
                .header("content-disposition", "attachment; filename = " + nomFichier).build();
    }

    /** En-tetes du journal de caisse, dans l'ordre des colonnes de l'ecran. */
    private static final String[] ENTETES_JOURNAL_CAISSE = { "Date", "Type de mouvement", "Mode de règlement",
            "Référence", "Pièce comptable", "Banque", "Lieu", "Opérateur", "Commentaire", "Montant" };

    @GET
    @Path("ca/ug")
    public Response ugs(@QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "query") String query, @DefaultValue("0") @QueryParam(value = "start") int start,
            @DefaultValue("0") @QueryParam(value = "limit") int limit) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        LocalDate dtSt = LocalDate.now(), dtEn = dtSt;
        try {
            dtSt = LocalDate.parse(dtStart);
            dtEn = LocalDate.parse(dtEnd);
        } catch (Exception e) {
        }
        // plan du 06/11, point 13 : recherche (CIP, nom, reference) et vraie pagination
        JSONObject json = caisseService.venteUg(dtSt, dtEn, StringUtils.trimToNull(query), start, limit);
        return Response.ok().entity(json.toString()).build();
    }

    /** Plan du 06/11, point 13 : impression des ventes en unites gratuites, avec le vendeur, comme l'ecran. */
    @GET
    @Path("ca/ug/pdf")
    @Produces("application/pdf")
    public Response ugsPdf(@QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "query") String query) {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        LocalDate dtSt = LocalDate.now(), dtEn = dtSt;
        try {
            dtSt = LocalDate.parse(dtStart);
            dtEn = LocalDate.parse(dtEnd);
        } catch (Exception e) {
            // periode du jour
        }
        java.time.format.DateTimeFormatter fr = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");
        List<commonTasks.dto.VenteDetailsDTO> lignes = caisseService.venteUgDTO(dtSt, dtEn,
                StringUtils.trimToNull(query));
        java.util.List<String[]> l = new java.util.ArrayList<>();
        long montant = 0, ug = 0;
        for (commonTasks.dto.VenteDetailsDTO d : lignes) {
            l.add(new String[] { d.getDateHeure(), d.getStrREF(), StringUtils.defaultString(d.getVendeur()),
                    d.getIntCIP(), d.getStrNAME(), milliers(d.getIntQUANTITY()), milliers(d.getUniteGratuite()),
                    milliers(d.getStockUg()), milliers(d.getMontantUg()) });
            montant += d.getMontantUg();
            ug += d.getUniteGratuite();
        }
        l.add(new String[] { "TOTAL", lignes.size() + " ligne(s)", "", "", "", "", milliers(ug), "",
                milliers(montant) });
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        e.officine = caisseService.findOfficine() != null ? caisseService.findOfficine().getStrNOMCOMPLET() : "";
        e.titre = "VENTES UNITÉS GRATUITES";
        e.sousTitre = "Du " + dtSt.format(fr) + " au " + dtEn.format(fr)
                + (StringUtils.isBlank(query) ? "" : " ; recherche : " + query.trim());
        e.imprimePar = (StringUtils.defaultString(tu.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(tu.getStrLASTNAME())).trim();
        e.entetes = new String[] { "Date", "Référence vente", "Vendeur", "CIP", "Libellé", "Qté vente", "Qté UG",
                "Qté UG restante", "Montant UG" };
        e.largeurs = new float[] { 11, 10, 12, 8, 25, 7, 7, 8, 9 };
        e.droite = new boolean[] { false, false, false, false, false, true, true, true, true };
        return Response.ok(rest.report.pdf.TableauPdf.generer(e, l), "application/pdf")
                .header("Content-Disposition", "inline; filename=ventes_unites_gratuites.pdf").build();
    }

    private static String milliers(long v) {
        String s = String.valueOf(Math.abs(v)).replaceAll("\\B(?=(\\d{3})+(?!\\d))", " ");
        return (v < 0 ? "-" : "") + s;
    }

    @GET
    @Path("balancesalecash/carnet")
    public Response balanceCaisseCarnet(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject json = balanceService.getBalanceVenteCaisseDataView(BalanceParamsDTO.builder().dtStart(dtStart)
                .dtEnd(dtEnd).showAllAmount(true).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build());
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("balancesalecash/carnet-depot")
    public Response balanceCaisseCarnetDepot(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {

        TUser tu = getUser();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject json = balanceService.getBalanceVenteCaisseDataView(BalanceParamsDTO.builder().dtStart(dtStart)
                .dtEnd(dtEnd).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).showAllAmount(true).build());

        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Types demandes par l'ecran, ou les trois natures du journal de caisse quand il n'en demande aucun.
     *
     * <p>
     * L'ecran envoyait lui-meme la liste des trois identifiants, tiree de sa liste deroulante. Tant que celle-ci
     * n'etait pas chargee, il n'envoyait rien et le journal montrait TOUTES les natures - acomptes, avoirs, reglements
     * differes compris. Le filtre par defaut est desormais pose ici : il ne depend plus de l'ordre d'arrivee des
     * requetes de l'ecran. Un type explicitement choisi reste prioritaire.
     */
    private String typesDuJournal(String typeMvtId) {
        return typeMvtId == null || typeMvtId.trim().isEmpty() ? caisseService.typesDuJournalCaisse() : typeMvtId;
    }

    @GET
    @Path("mvts-others")
    public Response fetchMvtcaisses(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "user") String lgUSERID, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "userId") String userId, @QueryParam(value = "checked") boolean checked,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "typeMvtId") String typeMvtId) {
        JSONObject json = caisseService.getAllMvtCaisses(dtStart, dtEnd, checked, userId, typesDuJournal(typeMvtId),
                limit, start);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("mvts-others-summary")
    public Response fetchMvtcaisseSummary(@QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit, @QueryParam(value = "user") String lgUSERID,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "userId") String userId,
            @QueryParam(value = "checked") boolean checked, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "typeMvtId") String typeMvtId) {
        JSONObject json = new JSONObject();
        // Meme filtre par defaut que la liste : sans cela les totaux porteraient sur des natures
        // que la grille n'affiche pas, et ne correspondraient plus a ce qui est sous les yeux.
        MvtCaisseSummaryDTO caisseSummary = caisseService.getAllMvtCaissesSummary(dtStart, dtEnd, userId,
                typesDuJournal(typeMvtId), checked);
        json.put("data", new JSONObject(caisseSummary));
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("ticke-mvt-caisse")
    public Response ticketMvtCaisse(@QueryParam(value = "mvtCaisseId") String mvtCaisseId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        try {
            generateTicketService.printMvtCaisse(mvtCaisseId, tu);
        } catch (rest.service.impl.TicketNonImprimeException e) {
            /* rapport d'exploitation du 13/11, point 1 : le mouvement est enregistre, seul le ticket manque */
            return Response.ok().entity(new JSONObject().put("success", false).put("imprime", false)
                    .put("msg", e.getMessage()).put("sansImprimante", e.isSansImprimante()).toString()).build();
        }
        return Response.ok().entity(new JSONObject().put("success", true).put("imprime", true).toString()).build();
    }

    @POST
    @Path("fetch-tickez")
    public Response fetchTicketZ(Params params) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        params.setOperateur(tu);
        JSONObject json = generateTicketService.fetchTicketZ(params);
        return Response.ok().entity(json.toString()).build();
    }

    @EJB
    private rest.report.ReportUtil reportUtil;

    /**
     * Suite du plan du 27/12, point 10 : aperçu du ticket Z en PDF (rp_ticketz_apercu), memes donnees et memes filtres
     * que l'ecran ; « commentaire » n'est pas lu, le nom de l'utilisateur filtre vient de l'ecran. Rend {success, url}.
     */
    @POST
    @Path("ticketz/apercu")
    public Response apercuTicketZ(Params params, @QueryParam("filtres") String filtres) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        params.setOperateur(tu);
        rest.service.dto.TicketRecapWrapper recap = generateTicketService.buildTicketZ(params);
        if (recap == null) {
            return Response.ok(new JSONObject().put("success", false)
                    .put("msg", "Aucun mouvement sur la période : rien à éditer.").toString()).build();
        }
        java.util.Map<String, Object> p = reportUtil.officineData(tu);
        p.put("P_PERIODE",
                "Période : du " + rest.report.EditionSections.date(params.getDtStart()) + " "
                        + StringUtils.defaultString(params.getHrStart()) + " au "
                        + rest.report.EditionSections.date(params.getDtEnd()) + " "
                        + StringUtils.defaultString(params.getHrEnd()));
        p.put("P_FILTRES", StringUtils.abbreviate(StringUtils.defaultString(filtres), 200));
        p.put("P_TOTAL_LIBELLES", recap.getTotaux().stream().map(rest.service.dto.ModePaymentAmount::getModeLibelle)
                .collect(java.util.stream.Collectors.joining("\n")));
        p.put("P_TOTAL_MONTANTS", recap.getTotaux().stream().map(m -> String.valueOf(m.getMontant()))
                .collect(java.util.stream.Collectors.joining("\n")));
        List<List<commonTasks.dto.LigneTicketZDTO>> caissiers = new java.util.ArrayList<>();
        recap.getDatas().forEach(o -> {
            List<commonTasks.dto.LigneTicketZDTO> lignes = new java.util.ArrayList<>();
            o.getModePaymentAmounts().forEach(m -> lignes.add(new commonTasks.dto.LigneTicketZDTO(o.getUser(),
                    m.getModeLibelle(), String.valueOf(m.getMontant()), false)));
            o.getTotaux().forEach(m -> lignes.add(new commonTasks.dto.LigneTicketZDTO(o.getUser(), m.getModeLibelle(),
                    String.valueOf(m.getMontant()), true)));
            caissiers.add(lignes);
        });
        String url = reportUtil.buildReport(p, "rp_ticketz_apercu",
                commonTasks.dto.PaireTicketZDTO.deuxParRang(caissiers));
        if (!reportUtil.editionEcrite(url)) {
            return Response.ok(
                    new JSONObject().put("success", false).put("msg", "L'aperçu n'a pas pu être généré.").toString())
                    .build();
        }
        return Response.ok(new JSONObject().put("success", true).put("url", url).toString()).build();
    }

    @POST
    @Path("send-sms")
    public Response sendSms(Params params) throws JSONException {
        /*
         * plan du 21/11, point 8.1 : l'etat reel de l'envoi, affiche dans le bouton (avant : toujours « SMS envoyé »)
         */
        String statut = generateTicketService.sendToSms(params);
        return Response.ok().entity(new JSONObject().put("success", "Envoyé".equals(statut))
                .put("statut", statut == null ? "Échec" : statut).toString()).build();
    }

    /** Plan du 08/11, point 19 : ticket Z par WhatsApp, au numero du SMS, texte seul. */
    @POST
    @Path("send-whatsapp")
    public Response sendWhatsApp(Params params) throws JSONException {
        return Response.ok().entity(generateTicketService.sendToWhatsApp(params).toString()).build();
    }
}
