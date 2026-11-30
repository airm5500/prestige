/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.EmplacementReportDTO;
import commonTasks.dto.StockDailyValueDTO;
import dal.TUser;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONException;
import org.json.JSONObject;
import rest.report.ReportUtil;
import rest.service.ErpService;
import rest.service.InventaireService;
import rest.service.RetourFournisseurService;
import rest.service.impl.DataExportService;
import rest.service.inventaire.dto.UpdateInventaireDetailDTO;
import util.Constant;

/**
 *
 * @author koben
 */
@Path("v1")
@Produces("application/json")
@Consumes("application/json")
public class ErpRessource {

    @EJB
    private ErpService erpService;
    @EJB
    private RetourFournisseurService retourFournisseurService;
    @EJB
    private DataExportService dataExportService;
    @EJB
    private InventaireService inventaireService;
    @EJB
    private ReportUtil reportUtil;
    @Inject
    private HttpServletRequest servletRequest;

    @GET
    @Path("valorisation")
    public Response valorisation(@QueryParam(value = "dtJour") String dtJour) {
        return Response.ok().entity(erpService.valorisation(dtJour)).build();
    }

    @GET
    @Path("valorisation/all")
    public Response valorisationAll(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "granularite") String granularite) {
        return Response.ok().entity(evolution(dtStart, dtEnd, granularite)).build();
    }

    /** Evolution du stock par jour (defaut) ou par mois (« mois » : valeur du dernier jour connu de chaque mois). */
    private List<StockDailyValueDTO> evolution(String dtStart, String dtEnd, String granularite) {
        List<StockDailyValueDTO> jours = erpService.valorisationAll(dtStart, dtEnd);
        return "mois".equalsIgnoreCase(granularite) ? rest.service.impl.EvolutionStockMois.parMois(jours) : jours;
    }

    // Edition PDF (JasperReports) de l'evolution du stock : rp_evolution_stock.jrxml
    @GET
    @Path("valorisation/all/pdf")
    public Response valorisationAllPdf(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "granularite") String granularite)
            throws JSONException {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        Map<String, Object> params = reportUtil.officineData(tu);
        params.put("P_H_CLT_INFOS", "EVOLUTION DU STOCK" + ("mois".equalsIgnoreCase(granularite) ? " PAR MOIS" : "")
                + " - PERIODE DU " + formatDate(dtStart) + " AU " + formatDate(dtEnd));
        List<StockDailyValueDTO> data = evolution(dtStart, dtEnd, granularite);
        // Page(s) 1 : tableau (portrait) puis page suivante : courbe (paysage), dans un seul PDF
        String url = servletRequest.getContextPath() + reportUtil.buildReportMulti(params,
                java.util.Arrays.asList("rp_evolution_stock", "rp_evolution_stock_chart"), data);
        return Response.ok().entity(new JSONObject().put("success", true).put("url", url).toString()).build();
    }

    // Edition PDF (JasperReports) de la feuille de comptage des emplacements : rp_emplacements_comptage.jrxml
    @GET
    @Path("emplacements/pdf")
    public Response emplacementsPdf(@QueryParam(value = "tri") String tri) throws JSONException {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        Map<String, Object> params = reportUtil.officineData(tu);
        String libTri = "nom".equalsIgnoreCase(tri) ? "NOM" : "CODE";
        params.put("P_H_CLT_INFOS", "FEUILLE DE COMPTAGE DES EMPLACEMENTS (TRI PAR " + libTri + ")");
        List<EmplacementReportDTO> data = erpService.emplacementsComptage(tri);
        String url = servletRequest.getContextPath() + reportUtil.buildReport(params, "rp_emplacements_comptage", data);
        return Response.ok().entity(new JSONObject().put("success", true).put("url", url).toString()).build();
    }

    // Variante directe : l'onglet est ouvert par window.open dans le clic utilisateur puis redirige vers le
    // PDF genere (302). Evite le blocage de popup rencontre avec le flux Ajax + window.open differe.
    @GET
    @Path("emplacements/pdf-direct")
    public Response emplacementsPdfDirect(@QueryParam(value = "tri") String tri) throws JSONException {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        Map<String, Object> params = reportUtil.officineData(tu);
        String libTri = "nom".equalsIgnoreCase(tri) ? "NOM" : "CODE";
        params.put("P_H_CLT_INFOS", "FEUILLE DE COMPTAGE DES EMPLACEMENTS (TRI PAR " + libTri + ")");
        List<EmplacementReportDTO> data = erpService.emplacementsComptage(tri);
        String url = servletRequest.getContextPath() + reportUtil.buildReport(params, "rp_emplacements_comptage", data);
        return Response.status(Response.Status.FOUND).header("Location", url).build();
    }

    private String formatDate(String d) {
        try {
            return LocalDate.parse(d).format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        } catch (Exception e) {
            return d;
        }
    }

    @GET
    @Path("ca-comptant")
    public Response caComptant(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        return Response.ok().entity(erpService.caComptant(dtStart, dtEnd)).build();
    }

    @GET
    @Path("ca-all")
    public Response caAll(@QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd) {
        return Response.ok().entity(erpService.caAll(dtStart, dtEnd)).build();
    }

    /*
     * Demande 67 (20/11) : start, limit, query et tiersPayant sont facultatifs. Sans eux, la reponse reste la liste
     * d'aujourd'hui. Avec limit : { total, montant, clients, tiersPayants, data } (voir PageCaCredit).
     */
    @GET
    @Path("ca-credit")
    public Response caCredis(@QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "start") Integer start, @QueryParam(value = "limit") Integer limit,
            @QueryParam(value = "query") String query, @QueryParam(value = "tiersPayant") String tiersPayant) {
        if (limit == null) {
            return Response.ok().entity(
                    rest.service.impl.PageCaCredit.liste(erpService.rrpTiersPayant(dtStart, dtEnd), query, tiersPayant))
                    .build();
        }
        /*
         * Pages suivantes et recherches : la periode lue est gardee 60 s apres la derniere page servie, sinon chaque
         * page de 50 relirait toute la periode. start=0 sans recherche (premiere page, ou tirer pour rafraichir) relit
         * la base, sauf si une lecture de la meme periode est deja en cours : elle est alors partagee.
         */
        boolean premiere = (start == null || start <= 0) && org.apache.commons.lang3.StringUtils.isBlank(query)
                && org.apache.commons.lang3.StringUtils.isBlank(tiersPayant);
        rest.service.impl.PeriodesCaCredit.Lecture<commonTasks.dto.ErpTiersPayantDTO> lu = PERIODES_CA_CREDIT
                .lire(dtStart + "|" + dtEnd, premiere, () -> erpService.rrpTiersPayant(dtStart, dtEnd));
        java.util.Map<String, Object> page = rest.service.impl.PageCaCredit.page(lu.lignes, start, limit, query,
                tiersPayant);
        page.put("luLe", lu.luLe); // retour du 20/11 : repere de la lecture, change a chaque relecture
        return Response.ok().entity(page).build();
    }

    /*
     * Retour du 20/11 : periode gardee 60 s apres la derniere page servie (duree glissante), repere luLe, lecture
     * partagee entre deux demandes simultanees (voir PeriodesCaCredit).
     */
    private static final rest.service.impl.PeriodesCaCredit<commonTasks.dto.ErpTiersPayantDTO> PERIODES_CA_CREDIT = new rest.service.impl.PeriodesCaCredit<>(
            System::currentTimeMillis);

    @GET
    @Path("reglements")
    public Response reglements(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        return Response.ok().entity(erpService.erpReglements(dtStart, dtEnd)).build();
    }

    @GET
    @Path("factures")
    public Response erpFactures(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        return Response.ok().entity(erpService.erpFactures(dtStart, dtEnd)).build();
    }

    @GET
    @Path("fournisseurs")
    public Response fournisseurs() {
        return Response.ok().entity(erpService.fournisseurs()).build();
    }

    @GET
    @Path("produits")
    public Response produits() {
        return Response.ok().entity(erpService.produits()).build();
    }

    @GET
    @Path("checkproduit")
    public Response checkproduit(@QueryParam(value = "nompdt") String nompdt) {
        return Response.ok().entity(erpService.checkproduit(nompdt)).build();
    }

    @GET
    @Path("achats-fournisseurs")
    public Response achatsFournisseurs(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        return Response.ok().entity(erpService.achatsFournisseurs(dtStart, dtEnd)).build();
    }

    @GET
    @Path("stock")
    public Response export() {
        return Response.ok().entity(dataExportService.listProduits()).build();
    }

    @GET
    @Path("tierspayants")
    public Response allTiersPayants() {
        return Response.ok().entity(erpService.allTiersPayants()).build();
    }

    @GET
    @Path("avoirs-fournisseurs")
    public Response avoirFournisseurs(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        return Response.ok().entity(retourFournisseurService.erpAvoirsFournisseurs(dtStart, dtEnd)).build();
    }

    @GET
    @Path("whareouse-vno")
    public Response getVenteVNO(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        return Response.ok().entity(dataExportService.listVentes(dtStart, dtEnd, "VNO")).build();
    }

    @GET
    @Path("whareouse-maxmin")
    public Response geMmaxmin() {
        return Response.ok().entity(dataExportService.getMaxAndMinDate()).build();
    }

    @GET
    @Path("ws/groupe-tierspayants")
    public Response allGroupeTiersPayants() {
        return Response.ok().entity(erpService.allGroupeTiersPayants()).build();
    }

    @GET
    @Path("ws/tierspayants")
    public Response allWsTiersPayants() {
        return Response.ok().entity(erpService.allWsTiersPayants()).build();
    }

    @GET
    @Path("ws/clients")
    public Response allWsClients() {
        return Response.ok().entity(erpService.allWsClients()).build();
    }

    @GET
    @Path("ws/ca-achats-ventes")
    public Response getCaAchatVente(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        return Response.ok().entity(erpService.getCaAchatVente(dtStart, dtEnd)).build();
    }

    @GET
    @Path("ws/inventaires")
    public Response fetchInventaire(@QueryParam(value = "maxResult") Integer maxResult) {
        return Response.ok().entity(inventaireService.fetch(maxResult)).build();
    }

    @GET
    @Path("ws/inventaires/rayons")
    public Response fetchRayon(@QueryParam(value = "idInventaire") String idInventaire,
            @QueryParam(value = "page") Integer page, @QueryParam(value = "maxResult") Integer maxResult) {
        return Response.ok().entity(inventaireService.fetchRayon(idInventaire, page, maxResult)).build();
    }

    /**
     * Etat de comptage de tous les rayons d'un inventaire (point 30) : session exigee, 410 si l'inventaire n'existe
     * pas.
     */
    @GET
    @Path("ws/inventaires/{idInventaire}/rayons/etat")
    public Response etatRayons(@PathParam("idInventaire") String idInventaire,
            @QueryParam(value = "avecAuteurs") String avecAuteurs) {
        if (servletRequest.getSession(false) == null
                || servletRequest.getSession(false).getAttribute(Constant.AIRTIME_USER) == null) {
            return Response.status(Response.Status.UNAUTHORIZED)
                    .entity(new JSONObject().put("success", 0).put("code", "SESSION").toString()).build();
        }
        org.json.JSONArray etat = inventaireService.etatRayons(idInventaire,
                "1".equals(avecAuteurs) || "true".equalsIgnoreCase(avecAuteurs));
        if (etat == null) {
            return Response.status(Response.Status.GONE)
                    .entity(new JSONObject().put("success", 0).put("code", "INVENTAIRE_INCONNU").toString()).build();
        }
        return Response.ok().entity(etat.toString()).build();
    }

    /** Demande 75 B : droits de voir le stock theorique et la quantite deja comptee des lignes d'inventaire. */
    public static final String P_INVENTAIRE_VOIR_STOCK_THEORIQUE = "P_INVENTAIRE_VOIR_STOCK_THEORIQUE";
    public static final String P_INVENTAIRE_VOIR_DEJA_COMPTE = "P_INVENTAIRE_VOIR_DEJA_COMPTE";

    /**
     * Demande 75 B : sans le droit, les lignes lues par Prestige Inventaire n'ont pas de stock theorique
     * (quantiteInitiale) ni de quantite deja comptee (quantiteSaisie) ; avec lui, rien ne change.
     */
    private java.util.List<rest.service.inventaire.dto.DetailInventaireDTO> masquer(
            java.util.List<rest.service.inventaire.dto.DetailInventaireDTO> lignes) {
        boolean stock = !Droits.a(servletRequest, P_INVENTAIRE_VOIR_STOCK_THEORIQUE);
        boolean compte = !Droits.a(servletRequest, P_INVENTAIRE_VOIR_DEJA_COMPTE);
        if ((stock || compte) && lignes != null) {
            lignes.forEach(l -> l.masquer(stock, compte));
        }
        return lignes;
    }

    @GET
    @Path("ws/inventaires/details")
    public Response fetchDetails(@QueryParam(value = "idInventaire") String idInventaire,
            @QueryParam(value = "idRayon") String idRayon, @QueryParam(value = "query") @DefaultValue("") String query,
            @QueryParam(value = "page") Integer page, @QueryParam(value = "maxResult") Integer maxResult) {

        return Response.ok()
                .entity(masquer(inventaireService.fetchDetails(idInventaire, idRayon, query, page, maxResult))).build();
    }

    @GET
    @Path("ws/inventaires/detailsUntouchedRayon")
    public Response fetchDetailsUntouchedRayon(@QueryParam(value = "idInventaire") String idInventaire,
            @QueryParam(value = "idRayon") String idRayon, @QueryParam(value = "query") @DefaultValue("") String query,
            @QueryParam(value = "page") Integer page, @QueryParam(value = "maxResult") Integer maxResult) {

        return Response.ok()
                .entity(masquer(
                        inventaireService.fetchDetailsUntouchedRayon(idInventaire, idRayon, query, page, maxResult)))
                .build();
    }

    @GET
    @Path("ws/inventaires/detailsTouchedRayon")
    public Response fetchDetailsTouchedRayon(@QueryParam(value = "idInventaire") String idInventaire,
            @QueryParam(value = "idRayon") String idRayon, @QueryParam(value = "query") @DefaultValue("") String query,
            @QueryParam(value = "page") Integer page, @QueryParam(value = "maxResult") Integer maxResult) {

        return Response.ok()
                .entity(masquer(
                        inventaireService.fetchDetailsTouchedRayon(idInventaire, idRayon, query, page, maxResult)))
                .build();
    }

    @GET
    @Path("ws/inventaires/detailsAll")
    public Response fetchDetailsAll(@QueryParam(value = "idInventaire") String idInventaire,
            @QueryParam(value = "query") @DefaultValue("") String query, @QueryParam(value = "page") Integer page,
            @QueryParam(value = "maxResult") Integer maxResult) {

        return Response.ok().entity(masquer(inventaireService.fetchDetailsAll(idInventaire, query, page, maxResult)))
                .build();
    }

    @GET
    @Path("ws/inventaires/detailsAllUntouched")
    public Response fetchDetailsAllUntouched(@QueryParam(value = "idInventaire") String idInventaire,
            @QueryParam(value = "query") @DefaultValue("") String query, @QueryParam(value = "page") Integer page,
            @QueryParam(value = "maxResult") Integer maxResult) {

        return Response.ok()
                .entity(masquer(inventaireService.fetchDetailsAllUntouched(idInventaire, query, page, maxResult)))
                .build();
    }

    @GET
    @Path("ws/inventaires/detailsAllTouched")
    public Response fetchDetailsAllTouched(@QueryParam(value = "idInventaire") String idInventaire,
            @QueryParam(value = "query") @DefaultValue("") String query, @QueryParam(value = "page") Integer page,
            @QueryParam(value = "maxResult") Integer maxResult) {

        return Response.ok()
                .entity(masquer(inventaireService.fetchDetailsAllTouched(idInventaire, query, page, maxResult)))
                .build();
    }

    @GET
    @Path("ws/inventaires/detailsAllEcarts")
    public Response fetchDetailsAllEcarts(@QueryParam(value = "idInventaire") String idInventaire,
            @QueryParam(value = "query") @DefaultValue("") String query, @QueryParam(value = "page") Integer page,
            @QueryParam(value = "maxResult") Integer maxResult) {

        return Response.ok()
                .entity(masquer(inventaireService.fetchDetailsAllEcarts(idInventaire, query, page, maxResult))).build();
    }

    @PUT
    @Path("ws/inventaires/details")
    public Response updateDetailQuantity(UpdateInventaireDetailDTO updateInventaire) {
        org.json.JSONObject r = inventaireService.updateDetailQuantity(updateInventaire);
        int status = r.optInt("status", 200);
        if (status == 200) {
            return Response.ok().type("application/json").entity(confirmationSaisie(updateInventaire.getId(), r))
                    .build();
        }
        return Response.status(status).type("application/json").entity(new org.json.JSONObject().put("success", 0)
                .put("code", r.optString("code")).put("message", r.optString("message")).toString()).build();
    }

    /**
     * Demande 72 (Prestige Inventaire 5.0.3) : corps de la reponse a une saisie enregistree. Avant : 200 sans corps,
     * que le terminal ne distinguait pas d'un intermediaire (portail captif, relais) repondant 200 sans corps. Les
     * anciens terminaux ne lisent que le code HTTP.
     *
     * @return {"success":1,"id":id de la ligne recu,"quantite":quantite enregistree}
     */
    static String confirmationSaisie(Long id, org.json.JSONObject enregistre) {
        return new org.json.JSONObject().put("success", 1).put("id", id).put("quantite", enregistre.getInt("quantite"))
                .toString();
    }
}
