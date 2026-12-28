/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.MvtArticleParams;
import commonTasks.dto.Params;
import commonTasks.dto.QueryDTO;
import dal.TPrivilege;
import dal.TUser;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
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
import commonTasks.dto.ArticleDTO;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.Set;
import rest.service.MvtProduitService;
import rest.service.ProduitService;
import rest.service.ReserveService;
import rest.service.SuggestionService;
import rest.service.impl.StockSnapshotBackfillService;
import rest.service.dto.CreationProduitDTO;
import util.DateConverter;
import util.Constant;

/**
 *
 * @author DICI
 */
@Path("v1/produit")
@Produces("application/json")
@Consumes("application/json")
public class ProduitRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    ProduitService produitService;
    @EJB
    MvtProduitService mvtProduitService;
    @EJB
    rest.service.impl.RetourAttenteService retourAttente;
    @EJB
    SuggestionService suggestionService;
    @EJB
    ReserveService reserveService;
    @EJB
    StockSnapshotBackfillService backfillService;
    @EJB
    rest.service.impl.PointageBLService pointage;

    @GET
    @Path("produit-desactives")
    public Response produitDesactives(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query, @QueryParam("stock") String stock) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        QueryDTO body = criteresDesactives(tu, query, stock);
        body.setLimit(limit);
        body.setStart(start);
        JSONObject jsono = produitService.produitDesactives(body, false);
        return Response.ok().entity(jsono.toString()).build();
    }

    private static QueryDTO criteresDesactives(TUser tu, String query, String stock) {
        QueryDTO body = new QueryDTO();
        body.setQuery(query);
        body.setStock(stock);
        body.setStatut(Constant.STATUT_DISABLE);
        body.setEmplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return body;
    }

    /** Toute la liste (pas la seule page affichee), aux memes criteres que l'ecran. */
    private java.util.List<JSONObject> tousDesactives(TUser tu, String query, String stock) {
        org.json.JSONArray a = produitService.produitDesactives(criteresDesactives(tu, query, stock), true)
                .getJSONArray("data");
        java.util.List<JSONObject> l = new java.util.ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            l.add(a.getJSONObject(i));
        }
        return l;
    }

    private static String critereDesactives(String query, String stock) {
        String s = "POSITIF".equals(stock) ? "en stock"
                : "ZERO".equals(stock) ? "stock à zéro" : "NEGATIF".equals(stock) ? "stock négatif" : "tous les stocks";
        return "Filtre : " + s + (StringUtils.isBlank(query) ? "" : " - Recherche : " + query.trim());
    }

    private TUser connecte() {
        HttpSession hs = servletRequest.getSession(false);
        return hs == null ? null : (TUser) hs.getAttribute(Constant.AIRTIME_USER);
    }

    /** Suite du plan du 27/12, point 4 : impression de la liste des articles desactives. */
    @GET
    @Path("produit-desactives/pdf")
    @Produces("application/pdf")
    public Response produitDesactivesPdf(@QueryParam("query") String query, @QueryParam("stock") String stock) {
        TUser tu = connecte();
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        java.util.List<String[]> lignes = new java.util.ArrayList<>();
        for (JSONObject o : tousDesactives(tu, query, stock)) {
            lignes.add(new String[] { o.optString("intCIP"), o.optString("strNAME"), nombre(o.optInt("intPRICE")),
                    nombre(o.optInt("intPAF")), nombre(o.optInt("intNUMBERAVAILABLE")), o.optString("displayDate"),
                    o.optString("desactivation") });
        }
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        e.officine = pointage.officine();
        e.titre = "Liste des articles désactivés";
        e.sousTitre = critereDesactives(query, stock) + " - " + lignes.size() + " article(s)";
        e.imprimePar = (StringUtils.defaultString(tu.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(tu.getStrLASTNAME())).trim();
        e.entetes = new String[] { "CIP", "Désignation", "Prix de vente", "Prix d'achat", "Stock", "Date",
                "Désactivé le · par · poste" };
        e.largeurs = new float[] { 10f, 32f, 9f, 9f, 7f, 11f, 22f };
        e.droite = new boolean[] { false, false, true, true, true, false, false };
        return Response.ok(rest.report.pdf.TableauPdf.generer(e, lignes))
                .header("Content-Disposition", "inline; filename=\"articles-desactives.pdf\"").build();
    }

    /** Suite du plan du 27/12, point 4 : export Excel de la meme liste. */
    @GET
    @Path("produit-desactives/excel")
    @Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    public Response produitDesactivesExcel(@QueryParam("query") String query, @QueryParam("stock") String stock)
            throws java.io.IOException {
        TUser tu = connecte();
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        byte[] data = new rest.report.excel.ClasseurExcel<JSONObject>("Articles désactivés")
                .titre("Liste des articles désactivés").critere(critereDesactives(query, stock))
                .texte("CIP", o -> o.optString("intCIP")).texte("Désignation", o -> o.optString("strNAME"))
                .nombre("Prix de vente", o -> o.optInt("intPRICE")).nombre("Prix d'achat", o -> o.optInt("intPAF"))
                .nombre("Stock", o -> o.optInt("intNUMBERAVAILABLE")).texte("Date", o -> o.optString("displayDate"))
                .texte("Désactivé le · par · poste", o -> o.optString("desactivation"))
                .construire(tousDesactives(tu, query, stock));
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"articles-desactives.xlsx\"")
                .build();
    }

    private static String nombre(int v) {
        return String.format(java.util.Locale.FRANCE, "%,d", v).replace('\u202f', ' ').replace('\u00a0', ' ');
    }

    @POST
    @Path("enable-desactives/{id}")
    public Response activerProduitDesactiver(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = produitService.activerProduitDesactive(id, tu);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("disable-produit/{id}")
    public Response desactiverProduitDesactiver(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = produitService.desactiverProduitDesactive(id, tu);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("remove-desactive/{id}")
    public Response removeProduitDesactiver(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = produitService.supprimerProduitDesactive(id, tu);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("validerretourfour")
    public Response validerRetourFournisseur(Params params) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        /* retours du 13/10 (point 1) : seul un profil qui porte le droit fait sortir le retour du stock */
        List<TPrivilege> privileges = (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        if (!DateConverter.hasAuthorityByName(privileges, DateConverter.P_VALIDER_RETOUR_FRS)) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg",
                            "Vous n'avez pas le droit de valider un retour : mettez-le en attente de validation")
                            .toString())
                    .build();
        }
        params.setOperateur(tu);
        JSONObject json = mvtProduitService.validerRetourFournisseur(params);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("fabricants")
    public Response fabricants(@QueryParam(value = "query") String query) throws JSONException {
        JSONObject jsono = produitService.findAllFabricants(query);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("familles")
    public Response familles(@QueryParam(value = "query") String query) throws JSONException {
        JSONObject jsono = produitService.findAllFamilleArticle(query);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("rayons")
    public Response rayons(@QueryParam(value = "query") String query) throws JSONException {
        JSONObject jsono = produitService.findAllRayons(query);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoring")
    public Response suivitMvtArticles(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "search") String search, @QueryParam(value = "categorieId") String categorieId,
            @QueryParam(value = "fabricantId") String fabricantId, @QueryParam(value = "rayonId") String rayonId
    // @QueryParam(value = "produitId") String produitId
    ) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        MvtArticleParams params = new MvtArticleParams();
        params.setAll(false);
        params.setCategorieId(categorieId);
        params.setFabricantId(fabricantId);
        params.setSearch(search);
        params.setRayonId(rayonId);
        params.setLimit(limit);
        params.setStart(start);
        params.setDtEnd(LocalDate.parse(dtEnd));
        params.setDtStart(LocalDate.parse(dtStart));
        params.setMagasinId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        JSONObject jsono = produitService.suivitMvtArcticleViewDatas(params);
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Suivi mouvement article COMPLET : suivi general + mouvements internes rayon/reserve + stocks rayon/reserve/total.
     * Ecran separe, l'endpoint "monitoring" du suivi 2 reste inchange.
     */
    @GET
    @Path("monitoring-complet")
    public Response suivitMvtArticlesComplet(@QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "search") String search,
            @QueryParam(value = "categorieId") String categorieId,
            @QueryParam(value = "fabricantId") String fabricantId, @QueryParam(value = "rayonId") String rayonId)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        MvtArticleParams params = new MvtArticleParams();
        params.setAll(false);
        params.setCategorieId(categorieId);
        params.setFabricantId(fabricantId);
        params.setSearch(search);
        params.setRayonId(rayonId);
        params.setLimit(limit);
        params.setStart(start);
        params.setDtEnd(LocalDate.parse(dtEnd));
        params.setDtStart(LocalDate.parse(dtStart));
        params.setMagasinId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        JSONObject jsono = produitService.suivitMvtArticleCompletViewDatas(params);
        return Response.ok().entity(jsono.toString()).build();
    }

    /** Export Excel du suivi complet, sur l'ensemble des lignes filtrees. */
    @GET
    @Path("monitoring-complet/excel")
    @Produces("application/vnd.ms-excel")
    public Response suivitMvtArticlesCompletExcel(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "search") String search,
            @QueryParam(value = "categorieId") String categorieId,
            @QueryParam(value = "fabricantId") String fabricantId, @QueryParam(value = "rayonId") String rayonId)
            throws Exception {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        MvtArticleParams params = new MvtArticleParams();
        params.setAll(true);
        params.setCategorieId(categorieId);
        params.setFabricantId(fabricantId);
        params.setSearch(search);
        params.setRayonId(rayonId);
        params.setDtEnd(LocalDate.parse(dtEnd));
        params.setDtStart(LocalDate.parse(dtStart));
        params.setMagasinId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        byte[] data = produitService.exportSuiviMvtArticleComplet(params);
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"suivi_mvt_article_complet.xls\"")
                .build();
    }

    /**
     * Detail du suivi d'un article sans periode (ticket TCK-20260824-BF981EA1) : refus lisible au lieu d'une
     * NullPointerException « text », et d'un evenement au centre de support.
     */
    private static final String PERIODE_MANQUANTE = "Période manquante : choisissez les dates puis relancez la recherche.";

    /** Detail jour par jour du suivi complet : mouvements generaux + mouvements internes reserve. */
    @GET
    @Path("monitoringproduct-complet")
    public Response detailMvtComplet(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "produitId") String produitId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        if (StringUtils.isBlank(dtStart) || StringUtils.isBlank(dtEnd)) {
            return Response.ok().entity(ResultFactory.getFailResult(PERIODE_MANQUANTE)).build();
        }
        JSONObject jsono = produitService.suivitEclateCompletViewDatas(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                produitId, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(jsono.toString()).build();
    }

    /** Impression PDF du suivi complet, A4 paysage, ouverte dans le navigateur. */
    @GET
    @Path("monitoring-complet/pdf")
    @Produces("application/pdf")
    public Response suivitMvtArticlesCompletPdf(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "search") String search,
            @QueryParam(value = "categorieId") String categorieId,
            @QueryParam(value = "fabricantId") String fabricantId, @QueryParam(value = "rayonId") String rayonId)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        MvtArticleParams params = new MvtArticleParams();
        params.setAll(true);
        params.setCategorieId(categorieId);
        params.setFabricantId(fabricantId);
        params.setSearch(search);
        params.setRayonId(rayonId);
        params.setDtEnd(LocalDate.parse(dtEnd));
        params.setDtStart(LocalDate.parse(dtStart));
        params.setMagasinId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        byte[] data = produitService.exportSuiviMvtArticleCompletPdf(params, tu);
        return Response.ok(data).header("Content-Disposition", "inline; filename=\"suivi_mvt_article_complet.pdf\"")
                .build();
    }

    /** Fiche PDF A4 paysage des mouvements d'un article, reserve comprise (detail jour par jour). */
    @GET
    @Path("monitoringproduct-complet/pdf")
    @Produces("application/pdf")
    public Response ficheMvtArticleCompletPdf(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "produitId") String produitId)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        MvtArticleParams params = new MvtArticleParams();
        params.setProduitId(produitId);
        params.setDtEnd(LocalDate.parse(dtEnd));
        params.setDtStart(LocalDate.parse(dtStart));
        params.setMagasinId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        byte[] data = produitService.exportFicheArticleCompletPdf(params, tu);
        return Response.ok(data).header("Content-Disposition", "inline; filename=\"fiche_mvt_article_complet.pdf\"")
                .build();
    }

    /**
     * Detail des mouvements internes rayon/reserve d'un article, pour la fenetre de detail du suivi complet.
     * L'emplacement applique est TOUJOURS celui de l'utilisateur connecte, jamais un parametre du navigateur.
     */
    @GET
    @Path("monitoring-reserve")
    public Response monitoringReserve(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "produitId") String produitId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = reserveService.mouvementsSuivi(tu, produitId, dtStart, dtEnd, start, limit);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoringproduct")
    public Response detailMvt(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "produitId") String produitId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        if (StringUtils.isBlank(dtStart) || StringUtils.isBlank(dtEnd)) {
            return Response.ok().entity(ResultFactory.getFailResult(PERIODE_MANQUANTE)).build();
        }
        JSONObject jsono = produitService.suivitEclateViewDatas(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                produitId, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoring-vente")
    public Response detailVentes(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "produitId") String produitId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.suivitEclateVentes(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                produitId, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoring-ajust")
    public Response detailmonitoringajustpositif(@QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "produitId") String produitId,
            @QueryParam(value = "positif") boolean positif) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.suivitEclateAjustement(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                produitId, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), positif);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoring-decon")
    public Response monitoringdecon(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "produitId") String produitId, @QueryParam(value = "positif") boolean positif)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.suivitEclateDecond(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                produitId, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), positif);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoring-retour")
    public Response monitoringretour(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "produitId") String produitId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.suivitEclateRetourFour(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                produitId, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoringentresbl")
    public Response monitoringentresbl(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "produitId") String produitId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.suivitEclateEntree(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                produitId, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoringinventaire")
    public Response monitoringinventaire(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "produitId") String produitId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.suivitEclateInv(LocalDate.parse(dtStart), LocalDate.parse(dtEnd), produitId,
                tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoring-vente-annule")
    public Response monitoringventeannule(@QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "produitId") String produitId)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.suivitEclateAnnulation(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                produitId, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoringperimes")
    public Response monitoringperimes(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "produitId") String produitId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.suivitEclatePerime(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                produitId, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("monitoring-retourdepot")
    public Response monitoringretourdepot(@QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "produitId") String produitId)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.suivitEclateRetourDepot(LocalDate.parse(dtStart), LocalDate.parse(dtEnd),
                produitId, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("valorisation")
    public Response valorisationStock(@QueryParam(value = "mode") int mode,
            @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "lgFAMILLEARTICLEID") String lgFAMILLEARTICLEID,
            @QueryParam(value = "lgGROSSISTEID") String lgGROSSISTEID,
            @QueryParam(value = "lgZONEGEOID") String lgZONEGEOID, @QueryParam(value = "END") String end,
            @QueryParam(value = "BEGIN") String begin) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.valorisationStock(mode, LocalDate.parse(dtStart), lgGROSSISTEID,
                lgFAMILLEARTICLEID, lgZONEGEOID, end, begin, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        jsono.put("user", tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME()).put("dtCREATED",
                LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")));

        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Compare, pour une date passee, la valorisation calculee depuis l'archive JSON et celle calculee depuis le releve
     * relationnel. Sert a valider la migration avant de basculer la lecture (parametre KEY_VALORISATION_SOURCE).
     *
     * <p>
     * Le calcul JSON parcourt l'historique complet de tous les produits : l'appel dure une dizaine de secondes. C'est
     * une action de verification volontaire, a lancer hors affluence, pas un ecran de consultation.
     * </p>
     */
    @GET
    @Path("valorisation/comparaison")
    public Response comparaisonValorisation(@QueryParam(value = "mode") int mode,
            @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "lgFAMILLEARTICLEID") String lgFAMILLEARTICLEID,
            @QueryParam(value = "lgGROSSISTEID") String lgGROSSISTEID,
            @QueryParam(value = "lgZONEGEOID") String lgZONEGEOID, @QueryParam(value = "END") String end,
            @QueryParam(value = "BEGIN") String begin, @QueryParam(value = "typeStock") String typeStock)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = produitService.comparerValorisationHistorique(mode, LocalDate.parse(dtStart), lgGROSSISTEID,
                lgFAMILLEARTICLEID, lgZONEGEOID, end, begin, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), typeStock);
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Declenche immediatement la reprise de l'historique de valorisation, sans attendre le passage planifie de 01:30.
     *
     * <p>
     * La reprise part en tache de fond : la reponse est immediate. Elle memorise sa progression et se declare terminee
     * une fois l'historique repris, de sorte qu'un appel repete ne refait rien. Pour la rejouer volontairement,
     * remettre termine a 0 dans stock_snapshot_backfill.
     * </p>
     */
    @GET
    @Path("valorisation/reprise")
    public Response lancerRepriseValorisation() throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        backfillService.executerAsync();
        return Response.ok()
                .entity(new JSONObject().put("success", true)
                        .put("msg",
                                "Reprise de l'historique lancee en tache de fond. "
                                        + "Suivre l'avancement dans la table stock_snapshot_backfill.")
                        .toString())
                .build();
    }

    // Suivi UG : produits ayant du stock d'unites gratuites (intUG > 0)
    @GET
    @Path("suivi-ug")
    public Response suiviUg(@QueryParam(value = "query") String query, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(produitService.suiviUg(tu, query, start, limit).toString()).build();
    }

    // Suivi UG : generer une suggestion a partir des produits a UG
    @GET
    @Path("suivi-ug/suggestion")
    public Response suiviUgSuggestion(@QueryParam(value = "query") String query) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = suggestionService
                .makeSuggestionFromArticleInvendus(produitService.suiviUgArticles(tu, query), tu);
        return Response.ok().entity(jsono.toString()).build();
    }

    // Suivi UG : creer un inventaire nomme "Inventaire unites gratuites du ..." a partir des produits a UG
    @GET
    @Path("suivi-ug/create-inventaire")
    public Response suiviUgInventaire(@QueryParam(value = "query") String query) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Set<String> ids = new LinkedHashSet<>();
        for (ArticleDTO a : produitService.suiviUgArticles(tu, query)) {
            if (a.getId() != null && !a.getId().isEmpty()) {
                ids.add(a.getId());
            }
        }
        String titre = "Inventaire unites gratuites du " + new SimpleDateFormat("dd/MM/yyyy HH:mm").format(new Date());
        JSONObject json = reserveService.createInventaireFromSelection(tu, ids, null, titre);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("retours-data")
    public Response loadRetouFournisseurs(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit, @QueryParam(value = "fourId") String fourId,
            @QueryParam(value = "query") String query, @QueryParam(value = "filtre") String filtre,
            @QueryParam(value = "userId") String userId, @QueryParam(value = "etat") String etat) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        if (StringUtils.isEmpty(dtEnd)) {
            dtEnd = LocalDate.now().toString();
        }
        if (StringUtils.isEmpty(dtStart)) {
            dtStart = LocalDate.now().toString();
        }
        List<TPrivilege> lstTPrivilege = (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        boolean asAuthority = DateConverter.hasAuthorityByName(lstTPrivilege, DateConverter.ACTION_DELETE_RETOUR);
        // demande du 29/10 (point 1) : filtre utilisateur ; transmission du 07/11 : filtre par etat
        JSONObject json = mvtProduitService.loadetourFournisseur(dtStart, dtEnd, start, limit, fourId, query,
                asAuthority, filtre, userId, etat);
        /* transmission du 07/11 : etat lisible, motif, auteur et date du refus et de la mise en attente */
        org.json.JSONArray results = json.optJSONArray("results");
        if (results != null && results.length() > 0) {
            List<String> ids = new java.util.ArrayList<>();
            for (int i = 0; i < results.length(); i++) {
                ids.add(results.getJSONObject(i).optString("lg_RETOUR_FRS_ID"));
            }
            java.util.Map<String, JSONObject> infos = retourAttente.infos(ids);
            boolean valideur = DateConverter.hasAuthorityByName(lstTPrivilege, DateConverter.P_VALIDER_RETOUR_FRS);
            for (int i = 0; i < results.length(); i++) {
                JSONObject r = results.getJSONObject(i);
                JSONObject x = infos.getOrDefault(r.optString("lg_RETOUR_FRS_ID"), new JSONObject());
                for (String k : x.keySet()) {
                    r.put(k, x.get(k));
                }
                r.put("etat", rest.service.impl.RetourEtats.libelle(r.optString("str_STATUT")));
                r.put("peutCorriger", rest.service.impl.RetourEtats.peutCorriger(tu.getLgUSERID(),
                        r.optString("lgUSERID"), x.optString("auteurAttenteId"), valideur));
            }
        }
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("create-detail")
    public Response createProduitDetail(CreationProduitDTO produit) {
        return Response.ok().entity(produitService.createProduitDetail(produit, Droits.utilisateur(servletRequest),
                Droits.a(servletRequest, bll.common.Parameter.P_UPDATE_PAF)).toString()).build();
    }

    @POST
    @Path("create")
    public Response createProduit(CreationProduitDTO produit) {
        return Response.ok().entity(produitService.createProduit(produit).toString()).build();
    }

    @PUT
    @Path("update-cip/{familleId}")
    public Response updateCodeCip(@PathParam("familleId") String familleId, rest.service.dto.UpdateCipDTO dto) {
        return Response.ok().entity(produitService.updateCodeCip(familleId, dto).toString()).build();
    }

    @PUT
    @Path("create-detail/{id}")
    public Response updateProduitDetail(@PathParam("id") String id, CreationProduitDTO produit) {
        return Response.ok().entity(produitService.updateProduitDetail(produit, id).toString()).build();
    }

}
