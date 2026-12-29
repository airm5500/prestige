/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import bll.report.Dashboard;
import dal.TUser;
import dal.dataManager;
import java.time.LocalDate;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.function.Supplier;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.CacheControl;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.report.ReportUtil;
import rest.report.pdf.EditionRecapActivite;
import rest.service.DashBoardService;
import rest.service.dto.BalanceParamsDTO;
import toolkits.parameters.commonparameter;
import toolkits.utils.Util;
import toolkits.utils.date;
import util.Constant;

/**
 *
 * @author DICI
 */
@Path("v1/recap")
@Produces("application/json")
@Consumes("application/json")
public class DashBoardRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    DashBoardService dashBoardService;
    @EJB
    private ReportUtil reportUtil;
    /** demande du 28/12 : part reprise d'un autre logiciel dans le recapitulatif d'activite */
    @EJB
    private rest.service.BalanceService balanceService;

    // Cache memoire court pour les agregats les plus lourds du tableau de bord (scans annuels/mensuels).
    // Les donnees sont globales a l'officine : une entree par endpoint suffit.
    private static final Map<String, CachedPayload> DASHBOARD_CACHE = new ConcurrentHashMap<>();

    private static final class CachedPayload {

        final String payload;
        final long expiresAt;

        CachedPayload(String payload, long expiresAt) {
            this.payload = payload;
            this.expiresAt = expiresAt;
        }
    }

    private String cachedPayload(String key, long ttlMillis, Supplier<String> loader) {
        long now = System.currentTimeMillis();
        CachedPayload entry = DASHBOARD_CACHE.get(key);
        if (entry != null && entry.expiresAt > now) {
            return entry.payload;
        }
        String payload = loader.get();
        DASHBOARD_CACHE.put(key, new CachedPayload(payload, now + ttlMillis));
        return payload;
    }

    @GET
    @Path("credits")
    public Response donneesCreditAccordes(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "start") int start,
            @QueryParam(value = "query") String query, @QueryParam(value = "limit") int limit) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject jsono = dashBoardService.donneesCreditAccordesView(BalanceParamsDTO.builder().dtStart(dtStart)
                .all(false).start(start).query(query).limi(limit).dtEnd(dtEnd).showAllAmount(true)
                .emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build());
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("credits/totaux")
    public Response donneesRecapTotataux(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "query") String query) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = new JSONObject(dashBoardService
                .donneesRecapTotataux(BalanceParamsDTO.builder().dtStart(dtStart).query(query).dtEnd(dtEnd)
                        .showAllAmount(true).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build()));
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("credits/totauxmob")
    public Response donneesRecapTotaux(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "query") String query) throws JSONException {
        String TEmplacement = Constant.EMPLACEMENT;
        JSONObject jsono = new JSONObject(dashBoardService.donneesRecapTotaux(BalanceParamsDTO.builder()
                .dtStart(dtStart).query(query).dtEnd(dtEnd).showAllAmount(true).emplacementId(TEmplacement).build()));
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("creditsmob")
    public Response donneesCreditsAccordes(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "start") int start,
            @QueryParam(value = "query") String query, @QueryParam(value = "limit") int limit) throws JSONException {
        String TEmplacement = "1";

        JSONObject jsono = dashBoardService
                .donneesCreditAccordesView(BalanceParamsDTO.builder().dtStart(dtStart).all(false).start(start)
                        .query(query).limi(limit).dtEnd(dtEnd).showAllAmount(true).emplacementId(TEmplacement).build());
        return Response.ok().entity(jsono.toString()).build();

    }

    @GET
    @Path("reglements")
    public Response reglements(@QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "start") int start, @QueryParam(value = "query") String query,
            @QueryParam(value = "limit") int limit) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject jsono = dashBoardService.donneesReglementsTpView(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), tu, query, start, limit, false);
        return Response.ok().entity(jsono.toString()).build();
    }

    // ---- Editions des onglets du rapport d'activite : PDF servi en flux, dans l'onglet ouvert par le clic ----

    private static LocalDate jour(String s) {
        try {
            return LocalDate.parse(s);
        } catch (Exception e) {
            return LocalDate.now();
        }
    }

    private Response pdfTableau(TUser tu, String dtStart, String dtEnd, String query,
            Function<Map<String, Object>, List<EditionRecapActivite.Ligne>> lignes, String nomFichier) {
        LocalDate dtSt = jour(dtStart), dtEn = jour(dtEnd);
        Map<String, Object> parametres = reportUtil.officineData(tu);
        parametres.put("P_PERIODE", EditionRecapActivite.periode(dtSt, dtEn));
        parametres.put("P_FILTRES", EditionRecapActivite.filtre(query));
        List<EditionRecapActivite.Ligne> donnees = lignes.apply(parametres);
        String url = reportUtil.buildReport(parametres, EditionRecapActivite.MODELE, donnees, nomFichier);
        if (!reportUtil.editionEcrite(url)) {
            return Response.status(Response.Status.INTERNAL_SERVER_ERROR).type("text/html;charset=UTF-8")
                    .entity("<html><head><meta charset=\"UTF-8\"></head><body style=\"font-family:Arial,sans-serif;"
                            + "padding:30px;\"><h3 style=\"color:#C00000;\">L'édition n'a pas pu être générée.</h3>"
                            + "</body></html>")
                    .build();
        }
        java.io.File fichier = new java.io.File(reportUtil.getReportDirectory(url.substring(url.lastIndexOf('/') + 1)));
        return Response.ok(fichier, "application/pdf")
                .header("Content-Disposition", "inline; filename=\"" + fichier.getName() + "\"").build();
    }

    @GET
    @Path("achats/pdf")
    @Produces({ "application/pdf", "text/html" })
    public Response achatsPdf(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        return pdfTableau(tu, dtStart, dtEnd, null, p -> EditionRecapActivite.lignesAchats(p, dashBoardService
                .donneesRecapActivite(jour(dtStart), jour(dtEnd), tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), tu)
                .getAchats()), "recap_achats");
    }

    @GET
    @Path("credits/pdf")
    @Produces({ "application/pdf", "text/html" })
    public Response creditsPdf(@QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "query") String query) {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        BalanceParamsDTO b = BalanceParamsDTO.builder().dtStart(jour(dtStart).toString()).dtEnd(jour(dtEnd).toString())
                .query(query).all(true).showAllAmount(true).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID())
                .build();
        return pdfTableau(tu, dtStart, dtEnd, query, p -> {
            commonTasks.dto.RecapActiviteCreditDTO total = dashBoardService.donneesRecapTotaux(b);
            p.put("P_TOTAL_1", total.getNbreBons());
            p.put("P_TOTAL_3", total.getNbreClient());
            return EditionRecapActivite.lignesCredits(p, dashBoardService.donneesCreditAccordes(b));
        }, "recap_credits");
    }

    @GET
    @Path("reglements/pdf")
    @Produces({ "application/pdf", "text/html" })
    public Response reglementsPdf(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "query") String query) {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        return pdfTableau(tu, dtStart, dtEnd, query,
                p -> EditionRecapActivite.lignesReglements(p,
                        dashBoardService.donneesReglementsTp(jour(dtStart), jour(dtEnd),
                                tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), tu, query, 0, 0, true)),
                "recap_reglements");
    }

    /**
     * Ecran « Recapitulatif activite » (activitiessummary) : remplace l'ancienne page JSP, dont la methode de calcul
     * n'existe plus (erreur 500). Memes chiffres que le Rapport de gestion, au format attendu par l'ecran.
     */
    @GET
    @Path("activites")
    public Response recapActivites(@QueryParam(value = "dt_start") String dtStart,
            @QueryParam(value = "dt_end") String dtEnd) throws JSONException {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        LocalDate debut = jourOuAujourdhui(dtStart), fin = jourOuAujourdhui(dtEnd);
        if (fin.isBefore(debut)) {
            LocalDate t = debut;
            debut = fin;
            fin = t;
        }
        commonTasks.dto.RecapActiviteDTO r = dashBoardService.donneesRecapActivite(debut, fin,
                tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), tu);
        java.util.function.LongFunction<String> f = util.NumberUtils::formatLongToString;
        JSONArray recettes = new JSONArray();
        r.getReglements().forEach(x -> recettes
                .put(new JSONObject().put("name", x.getLibelle()).put("montant", f.apply(x.getMontant()))));
        JSONObject o = new JSONObject().put("montTTC", f.apply(r.getMontantTTC()))
                .put("montHT", f.apply(r.getMontantHT())).put("remiseHT", f.apply(r.getMontantRemise()))
                .put("montantHTCNET", f.apply(r.getMontantNet()))
                .put("VO", f.apply(r.getMontantCredit()) + " (" + r.getPourcentageCredit() + "%)")
                .put("VNO", f.apply(r.getMontantComptant()) + " (" + r.getPourcentageComptant() + "%)")
                .put("datatva",
                        new JSONArray().put(new JSONObject().put("name", "TVA")
                                .put("montant", f.apply(r.getMontantTVA())).put("value", 18)))
                .put("recettes", recettes).put("achats",
                        new JSONObject().put("th", f.apply(r.getMontantTotalHT()))
                                .put("ttc", f.apply(r.getMontantTotalTTC())).put("tva", f.apply(r.getMontantTotalTVA()))
                                .put("marge", f.apply(r.getMarge())).put("ratio", r.getRatio()));
        /*
         * demande du 28/12 : les mois repris d'un autre logiciel, a part ; le CA TTC et les achats TTC ci-dessus
         * restent ceux de Prestige, le total « Prestige + repris » les ajoute
         */
        o.put("reprise",
                balanceService.reprise(debut.toString(), fin.toString(), r.getMontantTTC(), r.getMontantTotalTTC()));
        return Response.ok().entity(new JSONObject().put("data", new JSONArray().put(o)).put("total", 1).toString())
                .build();
    }

    /** Date AAAA-MM-JJ, ou aujourd'hui si absente ou illisible (saisie libre a l'ecran). */
    private static LocalDate jourOuAujourdhui(String s) {
        try {
            return s == null || s.trim().isEmpty() ? LocalDate.now() : LocalDate.parse(s.trim());
        } catch (java.time.format.DateTimeParseException e) {
            return LocalDate.now();
        }
    }

    @GET
    @Path("dashboard")
    public Response donneesRecaps(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = dashBoardService.donneesRecapActiviteView(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), tu, "");
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("dashboardmob")
    public Response donneesRecap(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws JSONException {

        String TEmplacement = "1";
        JSONObject jsono = dashBoardService.donneesRecapActiviteView(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                TEmplacement, "");
        return Response.ok().entity(jsono.toString()).build();
    }

    // Endpoints utilisés par general/dashboard.html pour remplacer les anciens JSP webservices/dashboard/*.jsp.
    @GET
    @Path("dashboard/daily")
    public Response getDashboardDaily() {
        TUser tu = connectedUser();
        if (tu == null) {
            return okDashboard(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE));
        }
        return okDashboard(dashboardDailyData().toString());
    }

    @GET
    @Path("dashboard/ca-graphe")
    public Response getDashboardCaGraphe() {
        TUser tu = connectedUser();
        if (tu == null) {
            return okDashboard(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE));
        }
        return okDashboard(cachedPayload("ca-graphe", 180_000, this::buildCaGraphePayload));
    }

    private String buildCaGraphePayload() {
        JSONArray data = avecDashboard(Dashboard::getCaGrapheData);
        int thisYear = Integer.valueOf(date.FORMATTERYEAR.format(new Date()));
        JSONObject json = new JSONObject();
        long janv = 0, fev = 0, mars = 0, mai = 0, avril = 0, juin = 0, juillet = 0, aout = 0, sept = 0, oct = 0,
                nov = 0, dec = 0;

        for (int i = 0; i < data.length(); i++) {
            JSONObject object = data.getJSONObject(i);
            if (object.get("MONTH").equals("01/" + thisYear)) {
                janv = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("02/" + thisYear)) {
                fev = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("03/" + thisYear)) {
                mars = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("04/" + thisYear)) {
                avril = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("05/" + thisYear)) {
                mai = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("06/" + thisYear)) {
                juin = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("07/" + thisYear)) {
                juillet = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("08/" + thisYear)) {
                aout = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("09/" + thisYear)) {
                sept = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("10/" + thisYear)) {
                oct = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("11/" + thisYear)) {
                nov = object.getLong("MONTHCA");
            }
            if (object.get("MONTH").equals("12/" + thisYear)) {
                dec = object.getLong("MONTHCA");
            }
        }
        json.put("jan", janv);
        json.put("fev", fev);
        json.put("mars", mars);
        json.put("avril", avril);
        json.put("mai", mai);
        json.put("juin", juin);
        json.put("juillet", juillet);
        json.put("aout", aout);
        json.put("sept", sept);
        json.put("oct", oct);
        json.put("nov", nov);
        json.put("dec", dec);
        return json.toString();
    }

    @GET
    @Path("dashboard/top5-qty")
    public Response getDashboardTop5Quantity() {
        TUser tu = connectedUser();
        if (tu == null) {
            return okDashboard(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE));
        }
        return dashboardDataResponse(avecDashboard(Dashboard::getTOP5ArticleVendueQTY));
    }

    @GET
    @Path("dashboard/top5-ca")
    public Response getDashboardTop5Ca() {
        TUser tu = connectedUser();
        if (tu == null) {
            return okDashboard(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE));
        }
        return dashboardDataResponse(avecDashboard(Dashboard::getTOP5ArticleVendueCA));
    }

    @GET
    @Path("dashboard/achat-grossiste")
    public Response getDashboardAchatGrossiste() {
        TUser tu = connectedUser();
        if (tu == null) {
            return okDashboard(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE));
        }
        return okDashboard(cachedPayload("achat-grossiste", 120_000, () -> {
            JSONObject json = new JSONObject();
            json.put("data", avecDashboard(Dashboard::getValeurAchatByGrossiste));
            return json.toString();
        }));
    }

    @GET
    @Path("dashboard/achats-grossistes")
    public Response getDashboardAchatsGrossistes() {
        TUser tu = connectedUser();
        if (tu == null) {
            return okDashboard(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE));
        }
        return dashboardDataResponse(avecDashboard(Dashboard::getAllAchatByGrossiste));
    }

    @GET
    @Path("dashboard/best-clients")
    public Response getDashboardBestClients() {
        TUser tu = connectedUser();
        if (tu == null) {
            return okDashboard(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE));
        }
        return dashboardDataResponse(avecDashboard(Dashboard::getBestClients));
    }

    @GET
    @Path("dashboard/mouvements")
    public Response getDashboardMouvements() {
        TUser tu = connectedUser();
        if (tu == null) {
            return okDashboard(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE));
        }
        return dashboardDataResponse(avecDashboard(Dashboard::getListMVT));
    }

    private JSONObject dashboardDailyData() {
        return avecDashboard(this::construireDonneesJournalieres);
    }

    private JSONObject construireDonneesJournalieres(Dashboard dashboard) {
        JSONObject data = dashboard.getDailyCA_AND_SalesCount();
        JSONObject achat = dashboard.getAchatAmount();
        JSONObject panierMoyen = dashboard.getPanierMoyen();
        JSONObject margeNet = dashboard.getCANetAndMargeNet();
        data.put("MARGENET", Util.getFormattedLongValue(margeNet.getLong("MARGENET")));
        data.put("panierMYVNO", Util.getFormattedDoubleValue(panierMoyen.getDouble("panierMYVNO")));
        data.put("PanierMYVO", Util.getFormattedDoubleValue(panierMoyen.getDouble("PanierMYVO")));
        data.put("PanierMY", Util.getFormattedDoubleValue(panierMoyen.getDouble("PanierMY")));
        data.put("MONTANTVO", panierMoyen.getDouble("MONTANTVO"));
        data.put("MONTANTVNO", panierMoyen.getDouble("MONTANTVNO"));
        data.put("DailyAchatAmount", Util.getFormattedDoubleValue(achat.getDouble("DailyAchatAmount")));
        data.put("DailyAchatCount", Util.getFormattedDoubleValue(achat.getDouble("DailyAchatCount")));
        data.put("MONTANTDEPO", panierMoyen.getDouble("MONTANTDEPO"));
        return data;
    }

    private Response dashboardDataResponse(JSONArray data) {
        JSONObject json = new JSONObject();
        json.put("data", data);
        return okDashboard(json.toString());
    }

    /**
     * Execute une lecture du tableau de bord puis FERME l'EntityManager dans tous les cas. Ces endpoints sont
     * rafraichis en continu par le tableau de bord : sans fermeture, chaque rafraichissement abandonnait un
     * EntityManager ouvert, au risque de confisquer peu a peu les connexions du pool partage jdbc/__laborex_pool
     * (symptome : plus aucune donnee dans toute l'application jusqu'au redemarrage).
     */
    private <T> T avecDashboard(Function<Dashboard, T> action) {
        dataManager odm = new dataManager();
        try {
            return action.apply(new Dashboard(odm));
        } finally {
            odm.closeEntityManager();
        }
    }

    private TUser connectedUser() {
        HttpSession hs = servletRequest.getSession();
        return (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
    }

    private Response okDashboard(Object entity) {
        CacheControl cacheControl = new CacheControl();
        cacheControl.setNoCache(true);
        cacheControl.setNoStore(true);
        cacheControl.setMustRevalidate(true);
        return Response.ok().cacheControl(cacheControl).entity(entity).build();
    }

}
