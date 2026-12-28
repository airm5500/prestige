/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.AddLot;
import commonTasks.dto.ArticleDTO;
import commonTasks.dto.Params;
import dal.TUser;
import enumeration.MargeEnum;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.FormParam;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.utils.CacheEtats;
import rest.service.FicheArticleService;
import rest.service.SuggestionService;
import rest.service.dto.UpdateProduit;
import toolkits.parameters.commonparameter;
import util.Constant;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import org.json.JSONException;

/**
 *
 * @author DICI
 */
@Path("v1/fichearticle")
@Produces("application/json")
@Consumes("application/json")
public class FicheArticleRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private rest.service.impl.LibellesFiltres libellesFiltres;
    @EJB
    private FicheArticleService ficheArticleService;
    @EJB
    private SuggestionService suggestionService;
    @EJB
    private rest.service.impl.StockReserveEditionService stockReserveEditionService;
    @EJB
    private rest.service.impl.TracesFicheService tracesFicheService;
    @EJB
    private rest.report.ReportUtil reportUtil;

    private static final java.util.logging.Logger LOG = java.util.logging.Logger
            .getLogger(FicheArticleRessource.class.getName());

    @GET
    @Path("perimes")
    public Response produitPerimes(@QueryParam(value = "nbreMois") int nbreMois,
            @QueryParam(value = "codeFamile") String codeFamile, @QueryParam(value = "query") String query,
            @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit, @QueryParam(value = "produitId") String produitId)
            throws JSONException {
        /*
         * plan du 29/11, point 5 : le bouton des dates de peremption d'un produit liste TOUS ses lots qui ont encore
         * une quantite, quelle que soit leur date (au-dela de 24 mois, ou deja passee) : la recherche par debut de CIP,
         * bornee a 24 mois et a 200 lignes, en cachait une partie.
         */
        if (produitId != null && !produitId.trim().isEmpty()) {
            return Response.ok().entity(ficheArticleService.lotsDuProduit(produitId.trim()).toString()).build();
        }
        JSONObject jsono = ficheArticleService.produitPerimes(query, nbreMois, dtStart, dtEnd, codeFamile, codeRayon,
                codeGrossiste, start, limit);
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Compteur leger pour le badge de la cloche de notifications : une seule requete COUNT, sans la liste ni le resume
     * valorise que calcule l'endpoint complet ci-dessus.
     */
    @GET
    @Path("perimes/count")
    public Response produitPerimesCount(@QueryParam(value = "nbreMois") int nbreMois,
            @QueryParam(value = "codeFamile") String codeFamile, @QueryParam(value = "query") String query,
            @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws JSONException {
        long total = ficheArticleService.produitPerimesCount(query, nbreMois, dtStart, dtEnd, codeFamile, codeRayon,
                codeGrossiste);
        return Response.ok().entity(new JSONObject().put("total", total).toString()).build();
    }

    @PUT
    @Path("dateperemption/{id}/{date}")
    public Response modifierDatePeremption(@PathParam("id") String id, @PathParam("date") String datePeremption)
            throws JSONException {

        return Response.ok().entity(ficheArticleService.modifierArticleDatePeremption(id, datePeremption).toString())
                .build();
    }

    /**
     * Corrige le code EAN d'un article depuis la saisie de commande. Le code voyage en parametre et non dans le chemin
     * : un code mal saisi peut contenir n'importe quoi, y compris une barre oblique.
     */
    @PUT
    @Path("code-ean/{id}")
    public Response modifierCodeEan(@PathParam("id") String id, @QueryParam(value = "ean") String ean)
            throws JSONException {

        return Response.ok().entity(ficheArticleService.modifierCodeEan(id, ean).toString()).build();
    }

    /**
     * Code EAN fabricant saisi depuis le detail de l'article : ajoute, modifie, ou efface quand il arrive vide. Meme
     * droit que le bouton « Modifier » de la fiche.
     */
    @POST
    @Path("{id}/code-ean-fabricant")
    public Response modifierCodeEanFabricant(@PathParam("id") String id, String body) throws JSONException {
        Response refus = Droits.refus(servletRequest, "Modifier un article", "P_BT_UPDATE");
        if (refus != null) {
            return refus;
        }
        JSONObject in = body == null || body.isBlank() ? new JSONObject() : new JSONObject(body);
        return Response.ok()
                .entity(ficheArticleService.modifierCodeEanFabricant(id, in.optString("code", "")).toString()).build();
    }

    /** Demande du 27/12 : taux de TVA corrige depuis une commande en cours. Meme droit que « Modifier » de la fiche. */
    @POST
    @Path("{id}/tva")
    public Response corrigerTva(@PathParam("id") String id, String body) throws JSONException {
        Response refus = Droits.refus(servletRequest, "Modifier un article", "P_BT_UPDATE");
        if (refus != null) {
            return refus;
        }
        JSONObject in = body == null || body.isBlank() ? new JSONObject() : new JSONObject(body);
        return Response.ok()
                .entity(ficheArticleService.corrigerTva(id, in.optString("codeTvaId", ""),
                        in.isNull("affiche") ? null : in.optInt("affiche", -1), in.optString("commande", ""),
                        Droits.utilisateur(servletRequest)).toString())
                .build();
    }

    /** Code EAN actuel d'un article, presente avant correction. */
    @GET
    @Path("code-ean/{id}")
    public Response lireCodeEan(@PathParam("id") String id) throws JSONException {

        return Response.ok().entity(ficheArticleService.lireCodeEan(id).toString()).build();
    }

    @GET
    @Path("surstocks")
    public Response articleSurStock(@QueryParam(value = "nbreMois") int nbreMois,
            @QueryParam(value = "codeFamile") String codeFamile, @QueryParam(value = "query") String query,
            @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste,
            @QueryParam(value = "nbreConsommation") int nbreConsommation) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        /* garde pour l'impression (demande du 02/11) : le PDF reprend ces lignes au lieu de les recalculer */
        List<ArticleDTO> datas = CacheEtats.ecranObjet(hs.getId(), CacheEtats.SURSTOCK,
                () -> ficheArticleService.articleSurStock(tu, query, codeFamile, codeRayon, codeGrossiste, nbreMois,
                        nbreConsommation, 0, 0, false),
                tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), query, codeFamile, codeRayon, codeGrossiste, nbreMois,
                nbreConsommation);
        JSONObject jsono = new JSONObject().put("total", datas.size()).put("data", new JSONArray(datas));
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("comparaison")
    public Response comparaisonStock(@QueryParam(value = "seuil") int seuil,
            @QueryParam(value = "codeFamile") String codeFamile, @QueryParam(value = "query") String query,
            @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste,
            @QueryParam(value = "filtreSeuil") MargeEnum filtreSeuil,
            @QueryParam(value = "filtreStock") MargeEnum filtreStock, @QueryParam(value = "stock") int stock,
            @QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = ficheArticleService.comparaisonStock(tu, query, filtreStock, filtreSeuil, codeFamile,
                codeRayon, codeGrossiste, stock, seuil, start, limit);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("comparaison/details/{id}")
    public Response produitConsomamation(@PathParam("id") String id, @QueryParam(value = "query") String query,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = ficheArticleService.produitConsomamation(tu, query, dtStart, dtEnd, id, 0, 0);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("comparaison/suggestion")
    public Response suggestion(@QueryParam(value = "seuil") int seuil,
            @QueryParam(value = "codeFamile") String codeFamile, @QueryParam(value = "query") String query,
            @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste,
            @QueryParam(value = "filtreSeuil") MargeEnum filtreSeuil,
            @QueryParam(value = "filtreStock") MargeEnum filtreStock, @QueryParam(value = "stock") int stock,
            @QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        List<ArticleDTO> datas = ficheArticleService.comparaisonStock(tu, query, filtreStock, filtreSeuil, codeFamile,
                codeRayon, codeGrossiste, stock, seuil, 0, 0, true);
        JSONObject json = suggestionService.makeSuggestionFromArticleInvendus(datas, tu);
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("account/{id}")
    public Response updateProduct(@PathParam("id") String id, Params account) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        boolean res = ficheArticleService.updateProduitAccount(id, account.isCheckug());
        return Response.ok().entity(new JSONObject().put("success", res).toString()).build();
    }

    @GET
    @Path("account")
    public Response getProducts(@QueryParam(value = "query") String query, @QueryParam(value = "rayon") String rayon,
            @QueryParam(value = "filtre") String filtre, @QueryParam(value = "grossiste") String grossiste,
            @QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = ficheArticleService.produitAccounts(query, rayon, filtre, grossiste, tu, Math.max(0, start),
                limit <= 0 ? 20 : Math.min(limit, 1000));
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Cocher (ou decocher) TOUT le resultat de la recherche courante, toutes pages (retours du 07/10). simuler=1 rend
     * le nombre d'articles concernes, pour la confirmation.
     */
    @PUT
    @Path("account-lot")
    @Consumes(javax.ws.rs.core.MediaType.APPLICATION_JSON)
    public Response cocherTout(String corps) throws JSONException {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject c;
        try {
            c = new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
        } catch (Exception e) {
            return Response.ok().entity(ResultFactory.getFailResult("Demande illisible.")).build();
        }
        return Response.ok().entity(ficheArticleService
                .cocherProduitAccounts(c.optString("query", ""), c.optString("rayon", ""), c.optString("filtre", ""),
                        c.optString("grossiste", ""), tu, c.optBoolean("coche", true), c.optBoolean("simuler", false))
                .toString()).build();
    }

    // ----------------- Ordonnancier : produits ordonnancier / sensibles (cas 3 du 03/11/2026) -----------------

    /** Lecture et ecriture sous le droit du menu Ordonnancier (Q3.4 : pas de droit distinct). */
    private TUser utilisateurOrdonnancier(JSONObject refus) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            refus.put("success", false).put("msg", Constant.DECONNECTED_MESSAGE);
            return null;
        }
        @SuppressWarnings("unchecked")
        List<dal.TPrivilege> privileges = (List<dal.TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        if (!hasPrivilege(privileges, "P_SM_ORDONNANCIER")) {
            refus.put("success", false).put("msg", "Vous n'avez pas le droit d'accéder à l'ordonnancier.");
            return null;
        }
        return tu;
    }

    /**
     * Plan du 24/12, point 3 : actions proposees au filtre de l'historique (codes et libelles de la colonne « Action
     * »).
     */
    @GET
    @Path("historique-actions")
    public Response historiqueActions() throws JSONException {
        if (servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER) == null) {
            return Response.ok().entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE)
                    .put("data", new JSONArray()).toString()).build();
        }
        JSONArray a = new JSONArray();
        rest.service.impl.journal.HistoriqueFiche.actions()
                .forEach((code, libelle) -> a.put(new JSONObject().put("code", code).put("libelle", libelle)));
        return Response.ok().entity(new JSONObject().put("success", true).put("data", a).toString()).build();
    }

    /** Retours du 23/11 : onglet « Historique » de la fiche article (lecture seule, utilisateur connecte). */
    @GET
    @Path("historique/{id}")
    public Response historiqueFiche(@PathParam("id") String id, @QueryParam("dtStart") String du,
            @QueryParam("dtEnd") String au, @QueryParam("actions") String actions) throws JSONException {
        if (servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER) == null) {
            return Response.ok().entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE)
                    .put("data", new JSONArray()).toString()).build();
        }
        java.time.LocalDate[] p = periodeHistorique(du, au);
        if (p == null) {
            return Response.ok().entity(new JSONObject().put("success", false).put("msg", "Période invalide.")
                    .put("data", new JSONArray()).toString()).build();
        }
        java.util.Set<String> choix = rest.service.impl.journal.HistoriqueFiche.filtre(actions);
        if (choix == null) {
            return Response.ok().entity(new JSONObject().put("success", false).put("msg", "Action inconnue.")
                    .put("data", new JSONArray()).toString()).build();
        }
        return Response.ok().entity(tracesFicheService.historique(id, p[0], p[1], choix).toString()).build();
    }

    /**
     * Demande du 02/12 : impression et export de l'historique (bouton « Historique » de la liste des articles), sur la
     * periode choisie. format : pdf, excel ou csv.
     */
    @GET
    @Path("historique/{id}/{format: pdf|excel|csv}")
    @Produces({ "application/pdf", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/csv",
            "application/json" })
    public Response historiqueExport(@PathParam("id") String id, @PathParam("format") String format,
            @QueryParam("dtStart") String du, @QueryParam("dtEnd") String au, @QueryParam("actions") String actions)
            throws IOException {
        TUser u = (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
        if (u == null) {
            return Response.ok().type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        java.time.LocalDate[] p = periodeHistorique(du, au);
        if (p == null) {
            return Response.ok().type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", "Période invalide.").toString()).build();
        }
        java.util.Set<String> choix = rest.service.impl.journal.HistoriqueFiche.filtre(actions);
        if (choix == null) {
            return Response.ok().type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", "Action inconnue.").toString()).build();
        }
        JSONObject h = tracesFicheService.historique(id, p[0], p[1], choix);
        if (!h.optBoolean("success")) {
            return Response.ok().type("application/json").entity(h.toString()).build();
        }
        JSONArray data = h.getJSONArray("data");
        String titre = rest.service.impl.journal.HistoriqueFicheExport.titre(h.optString("cip"), h.optString("nom"));
        /* les exports disent quelles actions ils portent */
        String periode = libellePeriodeHistorique(p)
                + (choix.isEmpty() ? "" : " ; actions : " + String.join(", ", choix));
        String nom = "historique_fiche_" + h.optString("cip", "").replaceAll("[^A-Za-z0-9_-]", "");
        if ("csv".equals(format)) {
            return Response.ok(rest.service.impl.journal.HistoriqueFicheExport.csv(data, titre, periode))
                    .type("text/csv; charset=UTF-8")
                    .header("Content-Disposition", "attachment; filename=\"" + nom + ".csv\"").build();
        }
        if ("excel".equals(format)) {
            return Response.ok(rest.service.impl.journal.HistoriqueFicheExport.excel(data, titre, periode))
                    .type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                    .header("Content-Disposition", "attachment; filename=\"" + nom + ".xlsx\"").build();
        }
        java.util.Map<String, Object> o = reportUtil.officineData(u);
        byte[] pdf = rest.service.impl.journal.HistoriqueFicheExport.pdf(data, String.valueOf(o.get("P_H_INSTITUTION")),
                titre, periode, String.valueOf(o.get("P_PRINTED_BY")).trim());
        return Response.ok(pdf).type("application/pdf")
                .header("Content-Disposition", "inline; filename=\"" + nom + ".pdf\"").build();
    }

    /**
     * Periode de l'historique : dates aaaa-mm-jj, l'une ou l'autre vide = sans borne ; null si illisible ou inversee.
     */
    static java.time.LocalDate[] periodeHistorique(String du, String au) {
        try {
            java.time.LocalDate d = du == null || du.trim().isEmpty() ? null : java.time.LocalDate.parse(du.trim());
            java.time.LocalDate a = au == null || au.trim().isEmpty() ? null : java.time.LocalDate.parse(au.trim());
            if (d != null && a != null && d.isAfter(a)) {
                return null;
            }
            return new java.time.LocalDate[] { d, a };
        } catch (java.time.format.DateTimeParseException e) {
            return null;
        }
    }

    static String libellePeriodeHistorique(java.time.LocalDate[] p) {
        java.time.format.DateTimeFormatter f = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");
        if (p[0] == null && p[1] == null) {
            return "Toute la période";
        }
        return (p[0] == null ? "Jusqu'au " + p[1].format(f)
                : p[1] == null ? "Depuis le " + p[0].format(f) : "Du " + p[0].format(f) + " au " + p[1].format(f));
    }

    /**
     * Retours du 23/11 : a la creation d'un article, fiches desactivees ou supprimees qui ont deja le CIP ou l'EAN
     * saisi (lecture seule, utilisateur connecte).
     */
    @GET
    @Path("fiches-inactives")
    public Response fichesInactives(@QueryParam("cip") String cip, @QueryParam("ean") String ean) throws JSONException {
        if (servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER) == null) {
            return Response.ok().entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE)
                    .put("data", new JSONArray()).toString()).build();
        }
        return Response.ok().entity(tracesFicheService.fichesInactives(cip, ean).toString()).build();
    }

    /**
     * Demande du 02/12 : a la creation, articles actifs au nom ou au CIP semblable (information ; la creation demande
     * confirmation dans le bouton). Lecture seule, appelee pendant la saisie.
     */
    /**
     * Plan du 03/12, point 6 : import initial des articles depuis la fiche article (memes modes et meme traitement que
     * l'ancien service webservices/sm_user/migration, sous le meme droit P_BTN_IMPORT_ARTICLE), avec le grossiste
     * choisi : obligatoire pour basculement, installation et fusions, il devient le grossiste principal des produits
     * crees. Multipart : str_TYPE_TRANSACTION_IMPORT, lg_GROSSISTE_ID, str_FILE. Reponse texte (envoi de fichier ExtJS
     * par cadre cache) : { success: "1" | "0", errors: message }.
     */
    @POST
    @Path("import-initial")
    @Consumes(javax.ws.rs.core.MediaType.MULTIPART_FORM_DATA)
    @Produces(javax.ws.rs.core.MediaType.TEXT_HTML)
    public Response importInitial() {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return reponseImport(false, Constant.DECONNECTED_MESSAGE);
        }
        @SuppressWarnings("unchecked")
        List<dal.TPrivilege> privileges = (List<dal.TPrivilege>) hs.getAttribute(commonparameter.USER_LIST_PRIVILEGE);
        if (privileges == null
                || !util.DateConverter.hasAuthorityByName(privileges, util.Constant.P_BTN_IMPORT_ARTICLE)) {
            return reponseImport(false, "Vous n'avez pas le privilège requis pour importer des articles");
        }
        String mode = null;
        String grossiste = null;
        org.apache.commons.fileupload.FileItem fichier = null;
        try {
            for (org.apache.commons.fileupload.FileItem item : new org.apache.commons.fileupload.servlet.ServletFileUpload(
                    new org.apache.commons.fileupload.disk.DiskFileItemFactory()).parseRequest(servletRequest)) {
                if (item.isFormField() && "str_TYPE_TRANSACTION_IMPORT".equals(item.getFieldName())) {
                    mode = item.getString("UTF-8").trim();
                } else if (item.isFormField() && "lg_GROSSISTE_ID".equals(item.getFieldName())) {
                    grossiste = org.apache.commons.lang3.StringUtils.trimToNull(item.getString("UTF-8"));
                } else if (!item.isFormField() && "str_FILE".equals(item.getFieldName())) {
                    fichier = item;
                }
            }
        } catch (Exception e) {
            return reponseImport(false, "Lecture du fichier impossible.");
        }
        if (mode == null || mode.isEmpty()) {
            return reponseImport(false, "Choisissez le type d'action.");
        }
        if (fichier == null || fichier.getName() == null || fichier.getName().lastIndexOf('.') < 0) {
            return reponseImport(false, "Choisissez un fichier EXCEL ou CSV.");
        }
        String nom = new java.io.File(fichier.getName()).getName();
        String extension = nom.substring(nom.lastIndexOf('.'));
        if (!(".csv".equalsIgnoreCase(extension) || ".xls".equalsIgnoreCase(extension)
                || ".xlsx".equalsIgnoreCase(extension))) {
            return reponseImport(false, "Le fichier doit être au format CSV, XLS ou XLSX.");
        }
        dal.dataManager donnees = new dal.dataManager();
        donnees.initEntityManager();
        if (util.ImportInitialGrossiste.exige(mode)) {
            dal.TGrossiste g = grossiste == null ? null : donnees.getEm().find(dal.TGrossiste.class, grossiste);
            if (g == null || !commonparameter.statut_enable.equals(g.getStrSTATUT())) {
                return reponseImport(false,
                        "Choisissez le grossiste : il devient le grossiste principal des produits importés.");
            }
        } else {
            grossiste = null; // mise a jour UBIPHARM, DCI : le grossiste n'intervient pas
        }
        try {
            toolkits.utils.jdom.InitRessource();
            java.io.File dossier = new java.io.File(toolkits.utils.jdom.path_file_generate_absolute_imported + "csv/");
            if (!dossier.isDirectory() && !dossier.mkdirs()) {
                return reponseImport(false, "Dossier d'import introuvable.");
            }
            java.io.File copie = new java.io.File(dossier, nom);
            fichier.write(copie);
            TUser user = donnees.getEm().find(TUser.class, tu.getLgUSERID());
            bll.migration.MigrationManager migration = new bll.migration.MigrationManager(donnees, user);
            migration.ImportDataToDataBase(bll.common.Parameter.TABLE_FAMILLE, copie.getAbsolutePath(), extension, mode,
                    grossiste);
            return reponseImport(commonparameter.PROCESS_SUCCESS.equals(migration.getMessage()),
                    migration.getDetailmessage());
        } catch (Exception e) {
            java.util.logging.Logger.getLogger(FicheArticleRessource.class.getName())
                    .log(java.util.logging.Level.SEVERE, "import initial des articles", e);
            return reponseImport(false, "Erreur lors de l'importation du fichier.");
        }
    }

    private static Response reponseImport(boolean succes, String message) {
        return Response.ok(new JSONObject().put("success", succes ? "1" : "0")
                .put("errors", message == null ? "" : message).toString())
                .type(javax.ws.rs.core.MediaType.TEXT_HTML + ";charset=UTF-8").build();
    }

    @GET
    @Path("semblables")
    public Response semblables(@QueryParam("cip") String cip, @QueryParam("nom") String nom) throws JSONException {
        if (servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER) == null) {
            return Response.ok().entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE)
                    .put("data", new JSONArray()).toString()).build();
        }
        return Response.ok().entity(tracesFicheService.semblables(cip, nom, true).toString()).build();
    }

    /**
     * Plan du 14/11, point 7 : la fiche produit coche « Ordonnancier » et « Sensible » sous le meme droit que le menu
     * Ordonnancier ; l'ecran grise les deux cases sans ce droit.
     */
    @GET
    @Path("ordonnancier/droit")
    public Response droitOrdonnancier() throws JSONException {
        JSONObject refus = new JSONObject();
        TUser tu = utilisateurOrdonnancier(refus);
        return Response.ok().entity(new JSONObject().put("success", true).put("droit", tu != null).toString()).build();
    }

    @GET
    @Path("ordonnancier")
    public Response produitsOrdonnancier(@QueryParam(value = "query") String query,
            @QueryParam(value = "rayon") String rayon, @QueryParam(value = "filtre") String filtre,
            @QueryParam(value = "champ") String champ, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        JSONObject refus = new JSONObject();
        TUser tu = utilisateurOrdonnancier(refus);
        if (tu == null) {
            return Response.ok().entity(refus.put("total", 0).put("data", new JSONArray()).toString()).build();
        }
        JSONObject json = ficheArticleService.produitsOrdonnancier(query, rayon, filtre, champ, tu, Math.max(0, start),
                limit <= 0 ? 20 : Math.min(limit, 1000));
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("ordonnancier/{id}")
    public Response cocherProduitOrdonnancier(@PathParam("id") String id, String corps) throws JSONException {
        JSONObject refus = new JSONObject();
        TUser tu = utilisateurOrdonnancier(refus);
        if (tu == null) {
            return Response.ok().entity(refus.toString()).build();
        }
        JSONObject c;
        try {
            c = new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
        } catch (Exception e) {
            return Response.ok().entity(ResultFactory.getFailResult("Demande illisible.")).build();
        }
        boolean res = ficheArticleService.cocherProduitOrdonnancier(id, c.optString("champ", "ordonnancier"),
                c.optBoolean("valeur", false), tu);
        return Response.ok()
                .entity(new JSONObject().put("success", res).put("msg", res ? "" : "Produit introuvable.").toString())
                .build();
    }

    /**
     * Cocher (ou decocher) TOUT le resultat de la recherche courante, toutes pages. simuler rend le nombre concerne,
     * pour la confirmation dans le bouton.
     */
    @PUT
    @Path("ordonnancier/lot")
    public Response cocherProduitsOrdonnancierLot(String corps) throws JSONException {
        JSONObject refus = new JSONObject();
        TUser tu = utilisateurOrdonnancier(refus);
        if (tu == null) {
            return Response.ok().entity(refus.toString()).build();
        }
        JSONObject c;
        try {
            c = new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
        } catch (Exception e) {
            return Response.ok().entity(ResultFactory.getFailResult("Demande illisible.")).build();
        }
        return Response.ok()
                .entity(ficheArticleService.cocherProduitsOrdonnancierLot(c.optString("query", ""),
                        c.optString("rayon", ""), c.optString("filtre", ""), c.optString("champ", "ordonnancier"),
                        c.optBoolean("valeur", true), c.optBoolean("simuler", false), tu).toString())
                .build();
    }

    @GET
    @Path("saisieperimes")
    public Response saisiePerimes(@QueryParam(value = "codeFamile") String codeFamile,
            @QueryParam(value = "query") String query, @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = ficheArticleService.saisiePerimes(query, dtStart, dtEnd, tu, codeFamile, codeRayon,
                codeGrossiste, start, limit);
        return Response.ok().entity(jsono.toString()).build();
    }

    /*
     * Visualisation des perimes (peremptionquery) : exports CSV/Excel et creation d'inventaire sur la liste filtree.
     * nbreMois recu en String pour tolerer une valeur vide (equivalent 0 = filtre par periode/dates).
     */
    private int parseNbreMois(String nbreMois) {
        try {
            return Integer.parseInt(nbreMois.trim());
        } catch (Exception e) {
            return 0;
        }
    }

    @GET
    @Path("perimes/csv")
    @Produces("text/csv")
    public Response exportPerimesCsv(@QueryParam(value = "nbreMois") String nbreMois,
            @QueryParam(value = "codeFamile") String codeFamile, @QueryParam(value = "query") String query,
            @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws IOException, JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        byte[] data = ficheArticleService.exportPerimesCsv(query, parseNbreMois(nbreMois), dtStart, dtEnd, codeFamile,
                codeRayon, codeGrossiste);
        String filename = "peremptions-proches_"
                + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd_MM_yyyy_HH_mm_ss")) + ".csv";
        return Response.ok(data, "text/csv; charset=UTF-8").encoding("UTF-8")
                .header("content-disposition", "attachment; filename=" + filename).build();
    }

    @GET
    @Path("perimes/excel")
    @Produces("application/vnd.ms-excel")
    public Response exportPerimesExcel(@QueryParam(value = "nbreMois") String nbreMois,
            @QueryParam(value = "codeFamile") String codeFamile, @QueryParam(value = "query") String query,
            @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws IOException, JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        byte[] data = ficheArticleService.exportPerimesExcel(query, parseNbreMois(nbreMois), dtStart, dtEnd, codeFamile,
                codeRayon, codeGrossiste);
        String filename = "peremptions-proches_"
                + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd_MM_yyyy_HH_mm_ss")) + ".xls";
        return Response.ok(data, "application/vnd.ms-excel").encoding("UTF-8")
                .header("content-disposition", "attachment; filename=" + filename).build();
    }

    // Nombre de produits distincts (controle avant confirmation de creation d'inventaire)
    @GET
    @Path("perimes/produits/count")
    public Response perimesProduitsCount(@QueryParam(value = "nbreMois") String nbreMois,
            @QueryParam(value = "codeFamile") String codeFamile, @QueryParam(value = "query") String query,
            @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        int count = ficheArticleService
                .perimesProduitIds(query, parseNbreMois(nbreMois), dtStart, dtEnd, codeFamile, codeRayon, codeGrossiste)
                .size();
        return Response.ok().entity(new JSONObject().put("success", true).put("count", count).toString()).build();
    }

    // Creation d'inventaire "Inventaire peremptions proches yyyy-MM-dd HH:mm:ss"
    @POST
    @Path("perimes/create-inventaire")
    public Response perimesCreateInventaire(@QueryParam(value = "nbreMois") String nbreMois,
            @QueryParam(value = "codeFamile") String codeFamile, @QueryParam(value = "query") String query,
            @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = ficheArticleService.createInventairePerimes(query, parseNbreMois(nbreMois), dtStart, dtEnd,
                codeFamile, codeRayon, codeGrossiste);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("saisieperimes/csv")
    @Produces("text/csv")
    public Response exportSaisiePerimesCsv(@QueryParam(value = "codeFamile") String codeFamile,
            @QueryParam(value = "query") String query, @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws IOException, JSONException {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        byte[] data = ficheArticleService.exportSaisiePerimesCsv(query, dtStart, dtEnd, codeFamile, codeRayon,
                codeGrossiste);

        String filename = "saisie-perimes_"
                + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd_MM_yyyy_HH_mm_ss")) + ".csv";

        return Response.ok(data, "text/csv; charset=UTF-8").encoding("UTF-8")
                .header("content-disposition", "attachment; filename=" + filename).build();
    }

    @GET
    @Path("saisieperimes/excel")
    @Produces("application/vnd.ms-excel")
    public Response exportSaisiePerimesExcel(@QueryParam(value = "codeFamile") String codeFamile,
            @QueryParam(value = "query") String query, @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws IOException, JSONException {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        byte[] data = ficheArticleService.exportSaisiePerimesExcel(query, dtStart, dtEnd, codeFamile, codeRayon,
                codeGrossiste);

        String filename = "saisie-perimes_"
                + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd_MM_yyyy_HH_mm_ss")) + ".xls";

        return Response.ok(data, "application/vnd.ms-excel").encoding("UTF-8")
                .header("content-disposition", "attachment; filename=" + filename).build();
    }

    @GET
    @Path("saisieperimes/create-inventaire")
    public Response createInventaireSaisiePerimes(@QueryParam(value = "codeFamile") String codeFamile,
            @QueryParam(value = "query") String query, @QueryParam(value = "codeRayon") String codeRayon,
            @QueryParam(value = "codeGrossiste") String codeGrossiste, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) throws JSONException {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject json = ficheArticleService.createInventaireSaisiePerimes(query, dtStart, dtEnd, codeFamile,
                codeRayon, codeGrossiste);

        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("add-lot")
    public Response addLot(AddLot addLot) {
        /*
         * plan du 29/11, point 5 : memes regles que la commande en cours (01/27, 0127, 010127...), date passee refusee
         */
        JSONObject refus = refusLot(addLot, java.time.LocalDate.now());
        if (refus != null) {
            return Response.status(Response.Status.BAD_REQUEST).entity(refus.toString()).build();
        }
        ficheArticleService.addLot(addLot);
        return Response.accepted().entity(
                new JSONObject().put("success", true).put("datePeremption", addLot.getDatePeremption()).toString())
                .build();
    }

    /**
     * Plan du 29/11, point 5 : controle de la saisie d'un lot depuis la fiche article. La date est lue comme a la
     * commande en cours (util.PeremptionSaisie), ou au format aaaa-mm-jj envoye par l'ecran ; une date passee,
     * impossible ou illisible, ou un numero de lot vide, est refusee avec son motif et le champ en cause. La date
     * acceptee est remise au format aaaa-mm-jj pour l'enregistrement. Null : saisie acceptee.
     */
    static JSONObject refusLot(AddLot a, java.time.LocalDate aujourdhui) {
        if (a == null || a.getProduitId() == null || a.getProduitId().trim().isEmpty()) {
            return new JSONObject().put("success", false).put("champ", "produit").put("message", "Produit manquant.");
        }
        if (a.getNumLot() == null || a.getNumLot().trim().isEmpty()) {
            return new JSONObject().put("success", false).put("champ", "numLot").put("message", "Numéro de lot vide.");
        }
        String saisie = a.getDatePeremption() == null ? "" : a.getDatePeremption().trim();
        java.time.LocalDate date = null;
        String motif = null;
        if (saisie.matches("\\d{4}-\\d{2}-\\d{2}")) {
            try {
                date = java.time.LocalDate.parse(saisie);
            } catch (java.time.DateTimeException e) {
                motif = "Date impossible : « " + saisie + " ».";
            }
            if (date != null && date.isBefore(aujourdhui)) {
                motif = "Date passée : " + date.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + ".";
                date = null;
            }
        } else {
            util.PeremptionSaisie.Resultat lu = util.PeremptionSaisie.lire(saisie, aujourdhui);
            date = lu.getDate();
            motif = lu.getMotif();
        }
        if (date == null) {
            return new JSONObject().put("success", false).put("champ", "datePeremption").put("message",
                    motif == null ? "Date de péremption vide." : motif);
        }
        a.setNumLot(a.getNumLot().trim());
        a.setDatePeremption(date.toString());
        return null;
    }

    @POST
    @Path("produit/update-lite-info")
    public Response updateProduit(UpdateProduit updateProduit) {
        /*
         * Demande 84 : session (401), puis droit de changer l'emplacement (403), puis produit (404) et emplacement
         * (400), tous verifies avant la moindre ecriture. Le droit ne porte que sur rayonId : la fiche article web
         * n'envoie que les codes geo et le colisage, sans emplacement.
         */
        TUser utilisateur = Droits.utilisateur(servletRequest);
        if (utilisateur == null) {
            return Response.status(Response.Status.UNAUTHORIZED).type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", "Veuillez vous connecter").toString())
                    .build();
        }
        if (updateProduit == null) {
            updateProduit = new UpdateProduit();
        }
        if (org.apache.commons.lang3.StringUtils.isNotBlank(updateProduit.getRayonId())
                && privilegesEnBase.actif(P_MAJ_EMPLACEMENT) && !Droits.a(servletRequest, P_MAJ_EMPLACEMENT)) {
            return refusLiteInfo(Response.Status.FORBIDDEN, MSG_SANS_DROIT_EMPLACEMENT);
        }
        String refus = ficheArticleService.refusLiteInfo(updateProduit);
        if (refus != null) {
            return refusLiteInfo(FicheArticleService.PRODUIT_INCONNU.equals(refus) ? Response.Status.NOT_FOUND
                    : Response.Status.BAD_REQUEST, refus);
        }
        /* plan du 29/11, point 6 : codes geo deja pris signales dans la reponse (et non enregistres) */
        JSONObject controle = ficheArticleService.controlerCodesGeo(updateProduit.getId(),
                updateProduit.getCodeGeoArticle(), updateProduit.getCodeGeoReserve());
        // retours du 23/11 : la modification est tracee au nom de l'utilisateur connecte
        refus = ficheArticleService.updateProduitLiteInfo(updateProduit, utilisateur);
        if (refus != null) {
            /* produit supprime ou emplacement retire entre le controle et l'ecriture : rien n'a ete ecrit */
            return refusLiteInfo(FicheArticleService.PRODUIT_INCONNU.equals(refus) ? Response.Status.NOT_FOUND
                    : Response.Status.BAD_REQUEST, refus);
        }
        return Response.accepted().entity(controle.toString()).build();
    }

    /** Demande 84 : droit de changer l'emplacement d'un produit (route update-lite-info, web et mobile). */
    public static final String P_MAJ_EMPLACEMENT = "P_MAJ_EMPLACEMENT";
    static final String MSG_SANS_DROIT_EMPLACEMENT = "Vous n'avez pas le droit de modifier l'emplacement des produits.";

    @EJB
    private rest.service.impl.PrivilegesEnBase privilegesEnBase;

    private static Response refusLiteInfo(Response.Status statut, String msg) {
        return Response.status(statut).type("application/json")
                .entity(new JSONObject().put("success", false).put("msg", msg).toString()).build();
    }

    /** Plan du 29/11, point 6 : controle des codes geo avant l'enregistrement de la fiche (id vide en creation). */
    @GET
    @Path("produit/codes-geo/controle")
    public Response controlerCodesGeo(@QueryParam("id") String id, @QueryParam("codeGeo") String codeGeo,
            @QueryParam("codeGeoReserve") String codeGeoReserve) {
        if (servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER) == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(ficheArticleService.controlerCodesGeo(id, codeGeo, codeGeoReserve).toString())
                .build();
    }

    // ----------------------- Privileges des boutons de la fiche article -----------------------
    /**
     * Droits de l'utilisateur connecte sur les boutons de l'ecran fiche article, lus en un seul appel a l'ouverture de
     * l'ecran (memes privileges que ceux verifies cote serveur sur les operations correspondantes).
     */
    @GET
    @Path("privileges-boutons")
    public Response privilegesBoutons() {
        HttpSession hs = servletRequest.getSession();
        TUser user = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (user == null) {
            return Response.ok().entity(new JSONObject().put("success", false).toString()).build();
        }
        @SuppressWarnings("unchecked")
        List<dal.TPrivilege> privileges = (List<dal.TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        JSONObject json = new JSONObject().put("success", true);
        json.put(Constant.P_BTN_CREER_ARTICLE, hasPrivilege(privileges, Constant.P_BTN_CREER_ARTICLE));
        json.put(Constant.P_BTN_RECALCULER_SEUILS, hasPrivilege(privileges, Constant.P_BTN_RECALCULER_SEUILS));
        json.put(Constant.P_BTN_MAJ_SEUIL, hasPrivilege(privileges, Constant.P_BTN_MAJ_SEUIL));
        json.put(Constant.P_BTN_IMPORT_ARTICLE, hasPrivilege(privileges, Constant.P_BTN_IMPORT_ARTICLE));
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Configuration des actions de ligne de la fiche article : ordre complet des actions et nombre d'entre elles
     * presentees en icone, le reste passant dans le menu "...".
     *
     * Le reglage vaut pour toute l'officine : il est range dans t_parameters, comme les autres options d'affichage. La
     * reponse indique aussi si l'utilisateur courant a le droit de le modifier, pour que l'ecran n'affiche le bouton de
     * configuration qu'aux personnes concernees ; l'ecriture est de toute facon re-controlee ci-dessous.
     */
    @GET
    @Path("actions-config")
    public Response actionsConfig() throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser user = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (user == null) {
            return Response.ok().entity(new JSONObject().put("success", false).toString()).build();
        }
        @SuppressWarnings("unchecked")
        List<dal.TPrivilege> privileges = (List<dal.TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        JSONObject json = ficheArticleService.actionsConfig();
        json.put("modifiable", hasPrivilege(privileges, Constant.P_SM_PARAMETER_MANAGER));
        return Response.ok().entity(json.toString()).build();
    }

    /** Enregistrement de la configuration ci-dessus. Reserve au privilege de parametrage. */
    @POST
    @Path("actions-config")
    public Response enregistrerActionsConfig(String body) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser user = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (user == null) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        @SuppressWarnings("unchecked")
        List<dal.TPrivilege> privileges = (List<dal.TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        if (!hasPrivilege(privileges, Constant.P_SM_PARAMETER_MANAGER)) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("message", "Vous n'avez pas le droit de modifier ce parametrage.").toString()).build();
        }
        JSONObject in = new JSONObject(body == null ? "{}" : body);
        return Response.ok()
                .entity(ficheArticleService
                        .enregistrerActionsConfig(in.optString("ordre", ""), in.optInt("nbIcones", -1)).toString())
                .build();
    }

    private static boolean hasPrivilege(List<dal.TPrivilege> privileges, String name) {
        return privileges != null && util.DateConverter.hasAuthorityByName(privileges, name);
    }

    // ----------------------- Enregistrement de la fiche article (create / update) -----------------------

    private static String texte(String v, String defaut) {
        return (v == null || v.isEmpty()) ? defaut : v;
    }

    private static int entier(String v, int defaut) {
        try {
            return (v == null || v.isEmpty()) ? defaut : Integer.parseInt(v.trim());
        } catch (Exception e) {
            return defaut;
        }
    }

    private static Integer entierOuNull(String v) {
        try {
            return (v == null || v.isEmpty()) ? null : Integer.valueOf(v.trim());
        } catch (Exception e) {
            return null;
        }
    }

    private static Boolean booleenOuNull(String v) {
        return (v == null || v.isEmpty()) ? null : Boolean.parseBoolean(v);
    }

    /**
     * Enregistrement de la fiche article : bouton 'Enregistrer' de la fenetre creer/modifier. Remplace les modes create
     * et update de webservices/sm_user/famille/ws_transaction.jsp : MEMES methodes metier
     * (familleManagement.createProduct / update), memes valeurs par defaut et meme reponse {success, errors_code, ref,
     * errors}. La creation exige le privilege P_BTN_CREER_ARTICLE, comme la JSP.
     */
    @POST
    @Path("enregistrer")
    @Consumes(javax.ws.rs.core.MediaType.APPLICATION_FORM_URLENCODED)
    public Response enregistrerArticle(@QueryParam("mode") String mode,
            @QueryParam("lg_FAMILLE_ID") String familleIdQuery, @FormParam("lg_FAMILLE_ID") String familleIdForm,
            @FormParam("str_DESCRIPTION") String strDescription, @FormParam("gammeId") String gammeId,
            @FormParam("laboratoireId") String laboratoireId, @FormParam("cmu_price") String cmuPrice,
            @FormParam("lg_GROSSISTE_ID") String grossisteId,
            @FormParam("lg_FAMILLEARTICLE_ID") String familleArticleId,
            @FormParam("int_NUMBER_AVAILABLE") String numberAvailable,
            @FormParam("int_QUANTITY_STOCK") String quantityStock, @FormParam("int_CIP") String intCip,
            @FormParam("dt_Peremtion") String dtPeremtion, @FormParam("lg_FORME_ARTICLE_ID") String formeArticleId,
            @FormParam("lg_FABRIQUANT_ID") String fabriquantId, @FormParam("bool_RESERVE") String boolReserve,
            @FormParam("int_EAN13") String intEan13, @FormParam("int_PRICE") String intPrice,
            @FormParam("int_STOCK_REAPROVISONEMENT") String stockReappro, @FormParam("int_PAF") String intPaf,
            @FormParam("int_PAT") String intPat, @FormParam("int_SEUIL_RESERVE") String seuilReserve,
            @FormParam("int_SEUIL_MINI_RAYON") String seuilMiniRayon,
            @FormParam("bool_DECONDITIONNE") String boolDeconditionne, @FormParam("int_S") String intS,
            @FormParam("int_T") String intT, @FormParam("int_PRICE_TIPS") String intPriceTips,
            @FormParam("int_QTE_REAPPROVISIONNEMENT") String qteReappro,
            @FormParam("int_TAUX_MARQUE") String tauxMarque, @FormParam("int_PRICE_DETAIL") String priceDetail,
            @FormParam("int_QTEDETAIL") String qteDetail, @FormParam("lg_CODE_ACTE_ID") String codeActeId,
            @FormParam("lg_CODE_GESTION_ID") String codeGestionId, @FormParam("lg_CODE_TVA_ID") String codeTvaId,
            @FormParam("lg_TYPEETIQUETTE_ID") String typeEtiquetteId, @FormParam("lg_REMISE_ID") String remiseId,
            @FormParam("str_CODE_REMISE") String codeRemise,
            @FormParam("str_CODE_TAUX_REMBOURSEMENT") String codeTauxRemboursement,
            @FormParam("lg_ZONE_GEO_ID") String zoneGeoId, @FormParam("bool_CALCUL_SEUIL") String boolCalculSeuil,
            @FormParam("bool_SUGGERABLE") String boolSuggerable, @FormParam("bool_REMISE") String boolRemise,
            @FormParam("int_Q1_SEUIL_REAPPRO") String q1SeuilReappro,
            @FormParam("int_Q2_QTE_REAPPRO") String q2QteReappro,
            @FormParam("code_EAN_FABRIQUANT") String codeEanFabriquant, @FormParam("str_PSCODE") String psCode,
            @FormParam("int_SEUILDETAIL") String seuilDetail) {
        HttpSession hs = servletRequest.getSession();
        TUser sessionUser = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (sessionUser == null) {
            return reponseEnregistrement(commonparameter.PROCESS_FAILED, "", Constant.DECONNECTED_MESSAGE);
        }
        @SuppressWarnings("unchecked")
        List<dal.TPrivilege> privileges = (List<dal.TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);

        // MEMES valeurs par defaut que la JSP historique
        String familleId = texte(familleIdQuery, texte(familleIdForm, ""));
        // demande du 28/10 (point 20) : designation sans espace de bord ni espaces consecutifs
        String description = util.NomSaisi.normaliser(texte(strDescription, ""));
        /*
         * Controle de saisie (07/10) : un prix en lettres devenait 0, un prix negatif ou demesure etait enregistre, un
         * libelle trop long faisait echouer l'ecriture sans message clair. Refus explicite, rien n'est ecrit.
         */
        String refus = util.ControleSaisie.premier(util.ControleSaisie.longueur("Le libellé", description, 60),
                util.ControleSaisie.longueur("Le code CIP", intCip, 20),
                util.ControleSaisie.longueur("Le code EAN", intEan13, 50),
                util.ControleSaisie.longueur("Le code EAN fabricant", codeEanFabriquant, 40),
                util.ControleSaisie.longueur("Le PSCODE", psCode == null ? null : psCode.trim(), 20),
                psCode != null && !psCode.trim().matches("[A-Za-z0-9-]*")
                        ? "Le PSCODE ne contient que des lettres, des chiffres et des tirets." : null,
                util.ControleSaisie.montant("Le prix de vente", intPrice),
                util.ControleSaisie.montant("Le prix d'achat", intPaf),
                util.ControleSaisie.montant("Le prix d'achat tarif", intPat),
                util.ControleSaisie.montant("Le prix conseillé", intPriceTips),
                util.ControleSaisie.montant("Le prix CMU", cmuPrice),
                util.ControleSaisie.montant("Le prix au détail", priceDetail),
                // gestion des details, lot 1 (04/12) : seuil de suggestion detail, entier de 0 a la borne
                rest.service.impl.details.SeuilDetail.refus(seuilDetail));
        if (refus != null && ("create".equals(mode) || "update".equals(mode))) {
            return reponseEnregistrement(commonparameter.PROCESS_FAILED, familleId, refus);
        }
        dal.dataManager odm = new dal.dataManager();
        odm.initEntityManager();
        try {
            TUser user = odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            bll.configManagement.familleManagement ofm = new bll.configManagement.familleManagement(odm, user);
            ofm.setUsersPrivileges(privileges);

            if ("create".equals(mode)) {
                // Meme controle que la JSP : privilege obligatoire cote serveur
                if (!hasPrivilege(privileges, Constant.P_BTN_CREER_ARTICLE)) {
                    return reponseEnregistrement(commonparameter.PROCESS_FAILED, "",
                            "Vous n'avez pas le privilège requis pour créer un article");
                }
                short deconditionne = (short) entier(boolDeconditionne, 0);
                dal.TFamille famille = null;
                if (deconditionne == 1 && ofm.isDeconditionExist(texte(intCip, ""))) {
                    famille = null;
                } else {
                    famille = ofm.createProduct(description, description, entier(intPrice, 0), entier(intPriceTips, 0),
                            entier(tauxMarque, 0), entier(intPaf, 0), entier(intPat, 0), entier(intS, 0),
                            texte(intT, ""), texte(intCip, ""), texte(intEan13, ""), texte(grossisteId, ""),
                            texte(familleArticleId, ""), texte(codeActeId, "0"), texte(codeGestionId, ""),
                            texte(codeRemise, ""), texte(codeTauxRemboursement, "0"),
                            texte(zoneGeoId, bll.common.Parameter.DEFAUL_ZONE_GEOGRAPHIQUE), entier(numberAvailable, 0),
                            entier(qteDetail, 0), texte(formeArticleId, ""), texte(fabriquantId, ""), deconditionne,
                            texte(typeEtiquetteId, "2"), texte(remiseId, ""), texte(codeTvaId, ""),
                            Boolean.parseBoolean(texte(boolReserve, "false")), entier(seuilReserve, 0), "",
                            entier(stockReappro, 0), entier(qteReappro, 0), entier(quantityStock, 0),
                            texte(dtPeremtion, ""), texte(gammeId, ""), texte(laboratoireId, ""),
                            entierOuNull(cmuPrice), entierOuNull(seuilMiniRayon), booleenOuNull(boolCalculSeuil),
                            booleenOuNull(boolSuggerable), booleenOuNull(boolRemise), entierOuNull(q1SeuilReappro),
                            entierOuNull(q2QteReappro));
                }
                String ref = "";
                try {
                    ref = famille.getLgFAMILLEID();
                } catch (Exception e) {
                }
                if (famille != null) {
                    enregistrerEanFabricant(odm, ofm.getMessage(), ref, codeEanFabriquant);
                    enregistrerPsCode(odm, ofm.getMessage(), ref, psCode);
                }
                return reponseEnregistrement(ofm.getMessage(), ref, ofm.getDetailmessage());
            }
            if ("update".equals(mode)) {
                /*
                 * Gestion des details, lot 1 (04/12) : la fenetre n'envoie pas la quantite detail de la fiche d'un
                 * DETAIL ; elle valait alors 0 et chaque « Enregistrer » remettait la fiche detail a 0 (constate par
                 * test-seuil-detail-0412). Pour une fiche detail, un champ absent garde la valeur en place.
                 */
                String qteDetailRetenue = qteDetail;
                if (qteDetail == null || qteDetail.trim().isEmpty()) {
                    dal.TFamille actuelle = odm.getEm().find(dal.TFamille.class, familleId);
                    if (actuelle != null && actuelle.getBoolDECONDITIONNE() != null
                            && actuelle.getBoolDECONDITIONNE() == 1 && actuelle.getIntNUMBERDETAIL() != null) {
                        qteDetailRetenue = String.valueOf(actuelle.getIntNUMBERDETAIL());
                    }
                }
                ofm.setDifferJournalFiche(true); // retours du 23/11 : une trace pour tout l'enregistrement
                ofm.update(familleId, description, "", "", "", description, entier(intPrice, 0),
                        entier(intPriceTips, 0), entier(tauxMarque, 0), entier(intPaf, 0), entier(intPat, 0),
                        entier(intS, 0), texte(intT, ""), texte(intCip, ""), texte(intEan13, ""),
                        texte(grossisteId, ""), texte(familleArticleId, ""), texte(codeActeId, "0"),
                        texte(codeGestionId, ""), texte(codeRemise, ""), texte(codeTauxRemboursement, "0"),
                        texte(zoneGeoId, bll.common.Parameter.DEFAUL_ZONE_GEOGRAPHIQUE), entier(qteDetailRetenue, 0),
                        entier(priceDetail, 0), texte(typeEtiquetteId, "2"), texte(remiseId, ""), texte(codeTvaId, ""),
                        Boolean.parseBoolean(texte(boolReserve, "false")), entier(seuilReserve, 0),
                        entier(stockReappro, 0), entier(qteReappro, 0), texte(dtPeremtion, ""), texte(gammeId, ""),
                        texte(laboratoireId, ""), entierOuNull(cmuPrice), entierOuNull(seuilMiniRayon),
                        booleenOuNull(boolCalculSeuil), booleenOuNull(boolSuggerable), booleenOuNull(boolRemise),
                        entierOuNull(q1SeuilReappro), entierOuNull(q2QteReappro));
                enregistrerEanFabricant(odm, ofm.getMessage(), familleId, codeEanFabriquant);
                enregistrerPsCode(odm, ofm.getMessage(), familleId, psCode);
                enregistrerSeuilDetail(odm, ofm.getMessage(), familleId, seuilDetail);
                ofm.journaliserFicheDifferee(familleId);
                return reponseEnregistrement(ofm.getMessage(), familleId, ofm.getDetailmessage());
            }
            return reponseEnregistrement(commonparameter.PROCESS_FAILED, familleId, "PAS D'ACTION");
        } catch (Exception e) {
            java.util.logging.Logger.getLogger(FicheArticleRessource.class.getName())
                    .log(java.util.logging.Level.SEVERE, "enregistrerArticle", e);
            return reponseEnregistrement(commonparameter.PROCESS_FAILED, familleId,
                    "Echec de l'enregistrement de l'article");
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Changement d'emplacement seul (fenetre « updatezonegeo », produit d'un depot) : remplace le mode
     * updateonlyzonegeo de ws_transaction.jsp, MEME methode metier (familleManagement.updateFamilleZone), meme
     * emplacement par defaut quand rien n'est choisi, meme reponse.
     */
    @POST
    @Path("enregistrer-emplacement")
    @Consumes(javax.ws.rs.core.MediaType.APPLICATION_FORM_URLENCODED)
    public Response enregistrerEmplacement(@FormParam("lg_FAMILLE_ID") String familleId,
            @FormParam("lg_ZONE_GEO_ID") String zoneGeoId) {
        HttpSession hs = servletRequest.getSession();
        TUser sessionUser = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (sessionUser == null) {
            return reponseEnregistrement(commonparameter.PROCESS_FAILED, "", Constant.DECONNECTED_MESSAGE);
        }
        dal.dataManager odm = new dal.dataManager();
        odm.initEntityManager();
        try {
            TUser user = odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            bll.configManagement.familleManagement ofm = new bll.configManagement.familleManagement(odm, user);
            @SuppressWarnings("unchecked")
            List<dal.TPrivilege> privileges = (List<dal.TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
            ofm.setUsersPrivileges(privileges);
            ofm.updateFamilleZone(texte(familleId, ""),
                    texte(zoneGeoId, bll.common.Parameter.DEFAUL_ZONE_GEOGRAPHIQUE));
            return reponseEnregistrement(ofm.getMessage(), texte(familleId, ""), ofm.getDetailmessage());
        } catch (Exception e) {
            java.util.logging.Logger.getLogger(FicheArticleRessource.class.getName())
                    .log(java.util.logging.Level.SEVERE, "enregistrerEmplacement", e);
            return reponseEnregistrement(commonparameter.PROCESS_FAILED, familleId,
                    "Echec de la mise à jour de l'emplacement");
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Code EAN fabricant de la fiche article : absent de la requete, il reste tel quel (anciens appels) ; vide, il est
     * efface ; sinon il est enregistre sans les espaces autour. Ecrit seulement si l'article a bien ete enregistre.
     */
    private static void enregistrerEanFabricant(dal.dataManager odm, String resultat, String familleId,
            String codeEanFabriquant) {
        if (codeEanFabriquant == null || !commonparameter.PROCESS_SUCCESS.equals(resultat) || familleId == null
                || familleId.isEmpty()) {
            return;
        }
        String code = codeEanFabriquant.trim();
        dal.TFamille famille = odm.getEm().find(dal.TFamille.class, familleId);
        if (famille == null) {
            return;
        }
        odm.beginTransaction();
        famille.setCodeEanFabriquant(code.isEmpty() ? null : code);
        odm.closeTransaction();
        odm.getEm().getEntityManagerFactory().getCache().evict(dal.TFamille.class, familleId);
    }

    /**
     * Plan du 06/11, point 15 : PSCODE (reference Ubipharm) de la fiche article. Absent de la requete, il reste tel
     * quel (anciens appels) ; vide, il est efface ; sinon il est enregistre en majuscules, sans les espaces autour.
     * Ecrit seulement si l'article a bien ete enregistre.
     */
    static String normaliserPsCode(String psCode) {
        if (psCode == null) {
            return null;
        }
        String code = psCode.trim().toUpperCase(java.util.Locale.ROOT);
        return code.isEmpty() ? "" : code;
    }

    private static void enregistrerPsCode(dal.dataManager odm, String resultat, String familleId, String psCode) {
        String code = normaliserPsCode(psCode);
        if (code == null || !commonparameter.PROCESS_SUCCESS.equals(resultat) || familleId == null
                || familleId.isEmpty()) {
            return;
        }
        dal.TFamille famille = odm.getEm().find(dal.TFamille.class, familleId);
        if (famille == null) {
            return;
        }
        odm.beginTransaction();
        famille.setStrPSCODE(code.isEmpty() ? null : code);
        odm.closeTransaction();
        odm.getEm().getEntityManagerFactory().getCache().evict(dal.TFamille.class, familleId);
    }

    /**
     * Gestion des details, lot 1 (04/12) : seuil de suggestion de deconditionnement, sur la fiche d'un produit detail
     * seulement. Ecrit apres la modification reussie et avant la trace differee : le changement figure dans
     * l'historique de la fiche. Une fiche jamais renseignee (NULL) laissee a 0 n'est pas reecrite (rien a tracer).
     */
    private static void enregistrerSeuilDetail(dal.dataManager odm, String resultat, String familleId,
            String seuilDetail) {
        Integer seuil = rest.service.impl.details.SeuilDetail.lire(seuilDetail);
        if (seuil == null || !commonparameter.PROCESS_SUCCESS.equals(resultat) || familleId == null
                || familleId.isEmpty()) {
            return;
        }
        dal.TFamille famille = odm.getEm().find(dal.TFamille.class, familleId);
        if (famille == null || famille.getBoolDECONDITIONNE() == null || famille.getBoolDECONDITIONNE() != 1
                || rest.service.impl.details.SeuilDetail.valeur(famille.getIntSEUILDETAIL()) == seuil) {
            return;
        }
        odm.beginTransaction();
        famille.setIntSEUILDETAIL(seuil);
        odm.closeTransaction();
        odm.getEm().getEntityManagerFactory().getCache().evict(dal.TFamille.class, familleId);
    }

    private static Response reponseEnregistrement(String success, String ref, String errors) {
        return Response.ok()
                .entity(new JSONObject().put("success", success).put("errors_code", success)
                        .put("ref", ref == null ? "" : ref).put("errors", errors == null ? "" : errors).toString())
                .build();
    }

    // ----------------------- MAJ SEUIL groupee (Q1/Q2 par produit) -----------------------
    @GET
    @Path("maj-seuil/list")
    public Response majSeuilList(@QueryParam("codeFamille") String codeFamille,
            @QueryParam("zoneGeoId") String zoneGeoId, @QueryParam("search") String search,
            @QueryParam("classeAbcId") String classeAbcId, @QueryParam("start") int start,
            @QueryParam("limit") int limit) {
        int lim = (limit > 0) ? limit : 15;
        return Response.ok().entity(
                ficheArticleService.majSeuilList(codeFamille, zoneGeoId, search, classeAbcId, start, lim).toString())
                .build();
    }

    @POST
    @Path("maj-seuil/apply")
    public Response majSeuilApply(String body) {
        // Meme controle que le bouton 'MAJ SEUIL' de l'ecran : privilege obligatoire cote serveur
        HttpSession hs = servletRequest.getSession();
        @SuppressWarnings("unchecked")
        List<dal.TPrivilege> privileges = (List<dal.TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        if (!hasPrivilege(privileges, Constant.P_BTN_MAJ_SEUIL)) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false)
                            .put("message", "Vous n'avez pas le privilège requis pour cette opération").toString())
                    .build();
        }
        JSONObject in = new JSONObject(body);
        String mode = in.optString("mode", "SELECTED");
        String codeFamille = in.optString("codeFamille", "");
        String zoneGeoId = in.optString("zoneGeoId", "");
        String search = in.optString("search", "");
        String classeAbcId = in.optString("classeAbcId", "");
        Integer q1 = (in.has("q1") && !in.isNull("q1")) ? in.getInt("q1") : null;
        Integer q2 = (in.has("q2") && !in.isNull("q2")) ? in.getInt("q2") : null;
        List<String> ids = jsonArrToList(in.optJSONArray("ids"));
        List<String> unchecked = jsonArrToList(in.optJSONArray("uncheckedIds"));
        return Response.ok().entity(ficheArticleService.majSeuilApply(mode, codeFamille, zoneGeoId, search, classeAbcId,
                ids, unchecked, q1, q2, (TUser) hs.getAttribute(commonparameter.AIRTIME_USER)).toString()).build();
    }

    // ----------------------- MAJ SELECTIVE (une donnee, plusieurs produits) -----------------------
    @GET
    @Path("maj-selective/list")
    public Response majSelectiveList(@QueryParam("zoneGeoId") String zoneGeoId,
            @QueryParam("codeFamille") String codeFamille, @QueryParam("codeTableau") String codeTableau,
            @QueryParam("codeTvaId") String codeTvaId, @QueryParam("codeRemise") String codeRemise,
            @QueryParam("laboratoireId") String laboratoireId, @QueryParam("gammeId") String gammeId,
            @QueryParam("search") String search, @QueryParam("start") int start, @QueryParam("limit") int limit) {
        int lim = (limit > 0) ? limit : 15;
        return Response.ok().entity(ficheArticleService.majSelectiveList(zoneGeoId, codeFamille, codeTableau, codeTvaId,
                codeRemise, laboratoireId, gammeId, search, start, lim).toString()).build();
    }

    /** Codes tableau presents dans le fichier articles : le champ est libre, la liste vient donc des donnees. */
    @GET
    @Path("maj-selective/codes-tableau")
    public Response majSelectiveCodesTableau() {
        return Response.ok().entity(ficheArticleService.majSelectiveCodesTableau().toString()).build();
    }

    @POST
    @Path("maj-selective/apply")
    public Response majSelectiveApply(String body) {
        // Meme privilege que MAJ SEUIL, controle cote serveur comme pour lui : masquer le bouton ne suffit pas.
        HttpSession hs = servletRequest.getSession();
        @SuppressWarnings("unchecked")
        List<dal.TPrivilege> privileges = (List<dal.TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        if (!hasPrivilege(privileges, Constant.P_BTN_MAJ_SEUIL)) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false)
                            .put("message", "Vous n'avez pas le privilège requis pour cette opération").toString())
                    .build();
        }
        JSONObject in = new JSONObject(body);
        return Response.ok().entity(ficheArticleService.majSelectiveApply(in.optString("mode", "SELECTED"),
                in.optString("zoneGeoId", ""), in.optString("codeFamille", ""), in.optString("codeTableau", ""),
                in.optString("codeTvaId", ""), in.optString("codeRemise", ""), in.optString("laboratoireId", ""),
                in.optString("gammeId", ""), in.optString("search", ""), jsonArrToList(in.optJSONArray("ids")),
                jsonArrToList(in.optJSONArray("uncheckedIds")), in.optString("champ", ""), in.optString("valeur", ""),
                (TUser) hs.getAttribute(commonparameter.AIRTIME_USER)).toString()).build();
    }

    private static List<String> jsonArrToList(org.json.JSONArray a) {
        List<String> l = new java.util.ArrayList<>();
        if (a != null) {
            for (int i = 0; i < a.length(); i++) {
                String s = a.optString(i, null);
                if (s != null && !s.isEmpty()) {
                    l.add(s);
                }
            }
        }
        return l;
    }

    @GET
    @Path("comparaison/csv")
    @Produces("text/csv")
    public Response exportComparaisonCsv(@QueryParam("seuil") int seuil, @QueryParam("codeFamile") String codeFamile,
            @QueryParam("query") String query, @QueryParam("codeRayon") String codeRayon,
            @QueryParam("codeGrossiste") String codeGrossiste, @QueryParam("filtreSeuil") MargeEnum filtreSeuil,
            @QueryParam("filtreStock") MargeEnum filtreStock, @QueryParam("stock") int stock) throws JSONException {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        byte[] data = ficheArticleService.buildComparaisonCsv(tu, query, filtreStock, filtreSeuil, codeFamile,
                codeRayon, codeGrossiste, stock, seuil);

        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"comparaison_stock.csv\"")
                .build();
    }

    /**
     * Edition « avec reserve » : nouvelle edition, servie a cote de l'edition historique de l'ecran
     * (rp_comparaison_surstock, modele installe sur site), qui n'est pas modifiee. Le PDF part en flux dans l'onglet
     * ouvert par le clic : aucune fenetre intermediaire, aucun fichier temporaire.
     */
    @GET
    @Path("comparaison/pdf-reserve")
    @Produces("application/pdf")
    public Response comparaisonPdfReserve(@QueryParam("seuil") int seuil, @QueryParam("codeFamile") String codeFamile,
            @QueryParam("query") String query, @QueryParam("codeRayon") String codeRayon,
            @QueryParam("codeGrossiste") String codeGrossiste, @QueryParam("filtreSeuil") MargeEnum filtreSeuil,
            @QueryParam("filtreStock") MargeEnum filtreStock, @QueryParam("stock") int stock) {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        try {
            // Sans enrichissement : cette edition n'affiche ni consommation, ni bon de livraison, ni
            // inventaire, ni derniere vente. Les demander coutait SIX requetes par article - 327 secondes de
            // blocage constatees chez l'officine sur un catalogue entier.
            java.util.List<commonTasks.dto.ArticleDTO> articles = ficheArticleService
                    .comparaisonStockSansEnrichissement(tu, query, filtreStock, filtreSeuil, codeFamile, codeRayon,
                            codeGrossiste, stock, seuil);
            byte[] pdf = stockReserveEditionService.editer(tu, "COMPARAISON DE STOCK - RAYON, RESERVE ET TOTAL",
                    criteresComparaison(query, codeFamile, codeRayon, codeGrossiste),
                    stockReserveEditionService.lignesComparaison(articles));
            return Response.ok(pdf, "application/pdf")
                    .header("Content-Disposition", "inline; filename=\"comparaison_stock_reserve.pdf\"").build();
        } catch (Exception e) {
            LOG.log(java.util.logging.Level.SEVERE, "edition comparaison de stock avec reserve", e);
            return Response.serverError().build();
        }
    }

    /** Rappel des criteres en sous-titre : une edition sans ses criteres n'est pas relisible un mois plus tard. */
    /** 13/10 : NOMS des rayons, familles et grossistes filtres (avant : leurs identifiants). */
    private String criteresComparaison(String query, String codeFamile, String codeRayon, String codeGrossiste) {
        StringBuilder sb = new StringBuilder();
        if (org.apache.commons.lang3.StringUtils.isNotBlank(query)) {
            sb.append("Recherche : ").append(query);
        }
        String filtres = libellesFiltres.ligne(codeRayon, codeFamile, codeGrossiste);
        if (!filtres.isEmpty()) {
            sb.append(sb.length() > 0 ? " - " : "").append(filtres);
        }
        return sb.length() == 0 ? "Tous les articles" : sb.toString();
    }

    @GET
    @Path("comparaison/excel")
    @Produces("application/vnd.ms-excel")
    public Response exportComparaisonExcel(@QueryParam("seuil") int seuil, @QueryParam("codeFamile") String codeFamile,
            @QueryParam("query") String query, @QueryParam("codeRayon") String codeRayon,
            @QueryParam("codeGrossiste") String codeGrossiste, @QueryParam("filtreSeuil") MargeEnum filtreSeuil,
            @QueryParam("filtreStock") MargeEnum filtreStock, @QueryParam("stock") int stock) throws JSONException {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        byte[] data = ficheArticleService.buildComparaisonExcel(tu, query, filtreStock, filtreSeuil, codeFamile,
                codeRayon, codeGrossiste, stock, seuil);

        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"comparaison_stock.xls\"")
                .build();
    }

    @GET
    @Path("comparaison/inventaire")
    @Produces("application/json")
    public Response createInventaireComparaison(@QueryParam("seuil") int seuil,
            @QueryParam("codeFamile") String codeFamile, @QueryParam("query") String query,
            @QueryParam("codeRayon") String codeRayon, @QueryParam("codeGrossiste") String codeGrossiste,
            @QueryParam("filtreSeuil") MargeEnum filtreSeuil, @QueryParam("filtreStock") MargeEnum filtreStock,
            @QueryParam("stock") int stock) throws JSONException {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject json = ficheArticleService.createInventaireComparaison(tu, query, filtreStock, filtreSeuil,
                codeFamile, codeRayon, codeGrossiste, stock, seuil);

        return Response.ok(json.toString()).build();
    }

}
