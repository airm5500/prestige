/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.CategorieAyantdroitDTO;
import commonTasks.dto.ComboDTO;
import commonTasks.dto.ReglementDTO;
import commonTasks.dto.RemiseDTO;
import commonTasks.dto.RisqueDTO;
import commonTasks.dto.TypeRemiseDTO;
import commonTasks.dto.UserDTO;
import dal.TEmplacement;
import dal.TMotifRetour;
import dal.TNatureVente;
import dal.TPrivilege;
import dal.TTypeVente;
import dal.TUser;
import dal.TVille;
import dal.MotifAjustement;
import dal.MotifRetourCarnet;
import java.time.LocalDate;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.CacheControl;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.CommonService;
import rest.service.LogService;
import util.CommonUtils;

import util.Constant;

/**
 *
 * @author Kobena
 */
@Path("v1/common")
@Produces("application/json")
@Consumes("application/json")
public class CommonRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    CommonService commonService;
    @EJB
    LogService logService;

    @GET
    @Path("reglement")
    public Response getAll() {
        List<ReglementDTO> data = commonService.findReglements();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("groupefournisseurs")
    public Response getGroupefournisseurs() {
        List<ComboDTO> data = new java.util.ArrayList<>(
                commonService.loadGroupeFournisseur()); /* liste modifiable : « Tous » y est ajoute */
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("autorisation-prix-vente")
    public Response autorisationPrixVente() {
        HttpSession hs = servletRequest.getSession();
        Boolean hasAutority = (Boolean) hs.getAttribute(Constant.UPDATE_PRICE);
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(hasAutority, 1)).build();
    }

    @GET
    @Path("natures")
    public Response natures() {
        List<TNatureVente> data = commonService.findNatureVente();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("alltypeventes")
    public Response findAlltypeVentes() {
        List<TTypeVente> data = commonService.findAllTypeVente();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("typeventes")
    public Response typeVentes() {
        List<TTypeVente> data = commonService.findTypeVente();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("typeremises")
    public Response typeRemises() {
        List<TypeRemiseDTO> data = commonService.findAllTTypeRemises();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("remises-client")
    public Response remisesclient() {
        List<RemiseDTO> data = commonService.findAllRemise();
        data.add(new RemiseDTO(null, "SANS REMISE"));
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("remises")
    public Response remises(@QueryParam("typeId") String typeId) {
        List<RemiseDTO> data = commonService.findAllRemise(typeId);
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("users")
    public Response getUsers(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query,
            @QueryParam(value = "excludeAdmin") @DefaultValue("false") boolean excludeAdmin) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        // On exclut les profils Administrateur / Super Administrateur uniquement si l'ecran le demande
        // (excludeAdmin=true) ET que l'utilisateur connecte n'est pas lui-meme admin / super admin.
        boolean effectiveExclude = excludeAdmin && !connectedIsAdmin(tu);
        TEmplacement emplacement = tu.getLgEMPLACEMENTID();
        long total = commonService.findUsers(query, emplacement.getLgEMPLACEMENTID(), effectiveExclude);
        List<UserDTO> data = commonService.findUsers(start, limit, query, emplacement.getLgEMPLACEMENTID(),
                effectiveExclude);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, total)).build();
    }

    /**
     * Vrai si l'utilisateur connecte a un profil Administrateur ou Super Administrateur (droit P_PROFIL_* du profil).
     */
    private boolean connectedIsAdmin(TUser tu) {
        try {
            for (dal.TRoleUser ru : tu.getTRoleUserCollection()) {
                dal.TRole r = ru.getLgROLEID();
                if (r != null && Constant.STATUT_ENABLE.equalsIgnoreCase(r.getStrSTATUT())) {
                    if (bll.userManagement.user.estRoleAdmin(r) || bll.userManagement.user.estRoleSuperAdmin(r)) {
                        return true;
                    }
                }
            }
        } catch (Exception ignore) {
        }
        return false;
    }

    @GET
    @Path("villes")
    public Response getVille(@QueryParam(value = "query") String query) {
        List<TVille> data = commonService.findVilles(query);
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("categorie-ayant-droit")
    public Response getCategorieAyantDroits(@QueryParam(value = "query") String query) {
        List<CategorieAyantdroitDTO> data = commonService.findCategorieAyantdroits(query);
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("risques")
    public Response getRisques(@QueryParam(value = "query") String query) {
        List<RisqueDTO> data = commonService.findRisques(query);
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("vente-sansbon")
    public Response venteSansBon() {
        Boolean btn = commonService.sansBon();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(btn, 1)).build();
    }

    @GET
    @Path("maximun-produit")
    public Response maximunproduit() throws JSONException {
        Integer maxi = commonService.maximunproduit();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        JSONObject json = new JSONObject();
        json.put("data", maxi).put("success", true);
        return Response.ok().cacheControl(cc).entity(json.toString()).build();
    }

    @GET
    @Path("reglement-differes")
    public Response listeReglementDifferes() {
        List<ReglementDTO> data = commonService.findReglements("");
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("typedevis")
    public Response typedevis() {
        List<TTypeVente> data = commonService.typeventeDevis();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("log-filtres")
    public Response logFilters(@QueryParam(value = "query") String query) throws JSONException {

        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        JSONObject json = logService.filtres(query);

        return Response.ok().cacheControl(cc).entity(json.toString()).build();
    }

    @GET
    @Path("logs")
    public Response logs(@QueryParam(value = "query") String query, @QueryParam(value = "userId") String userId,
            @QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "criteria") int criteria, @QueryParam(value = "poste") String poste)
            throws JSONException {
        LocalDate dtSt = LocalDate.now();
        LocalDate dtEd = dtSt;
        if (dtStart != null && !"".equals(dtStart)) {
            dtSt = LocalDate.parse(dtStart);
        }
        if (dtEnd != null && !"".equals(dtEnd)) {
            dtEd = LocalDate.parse(dtEnd);
        }
        JSONObject json = logService.logs(query, dtSt, dtEd, start, limit, userId, criteria, poste);
        return Response.ok().entity(json.toString()).build();
    }

    /** Retours du 10/10 : alertes du journal (annulations en serie, operations hors horaires) sur la periode. */
    @GET
    @Path("logs/alertes")
    public Response logsAlertes(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        LocalDate fin = dtEnd == null || dtEnd.isEmpty() ? LocalDate.now() : LocalDate.parse(dtEnd);
        LocalDate debut = dtStart == null || dtStart.isEmpty() ? fin : LocalDate.parse(dtStart);
        if (debut.isAfter(fin)) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("msg", "La date de début doit précéder la date de fin.").toString()).build();
        }
        return Response.ok().entity(logService.alertes(debut, fin).toString()).build();
    }

    /** Retours du 10/10 : postes connus du journal (filtre). */
    @GET
    @Path("logs/postes")
    public Response logsPostes() {
        return Response.ok().entity(logService.postes().toString()).build();
    }

    /**
     * Export Excel du fichier journal (point 14) : memes criteres que la liste, mais toutes les lignes du resultat et
     * non la seule page affichee.
     */
    @GET
    @Path("logs/export-excel")
    @Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    public Response logsExportExcel(@QueryParam(value = "query") String query,
            @QueryParam(value = "userId") String userId, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "criteria") int criteria,
            @QueryParam(value = "poste") String poste) throws java.io.IOException {
        LocalDate dtSt = LocalDate.now();
        LocalDate dtEd = dtSt;
        if (dtStart != null && !"".equals(dtStart)) {
            dtSt = LocalDate.parse(dtStart);
        }
        if (dtEnd != null && !"".equals(dtEnd)) {
            dtEd = LocalDate.parse(dtEnd);
        }
        byte[] data = logService.exportExcel(query, dtSt, dtEd, userId, criteria, poste);
        String nom = "fichier_journal_"
                + java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("ddMMyyyy_HHmmss"))
                + ".xlsx";
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"" + nom + "\"").build();
    }

    @GET
    @Path("grossiste")
    public Response loadFournisseur(@QueryParam(value = "query") String query) throws JSONException {
        List<ComboDTO> data = new java.util.ArrayList<>(
                commonService.loadFournisseur(query)); /* liste modifiable : « Tous » y est ajoute */
        data.add(new ComboDTO("ALL", "Tous"));
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("rayons")
    public Response loadRayons(@QueryParam(value = "query") String query) throws JSONException {
        List<ComboDTO> data = new java.util.ArrayList<>(
                commonService.loadRayons(query)); /* liste modifiable : « Tous » y est ajoute */
        data.add(new ComboDTO("ALL", "Tous"));
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("emplacement")
    public Response loadEmplacement(@QueryParam(value = "query") String query) throws JSONException {
        List<ComboDTO> data = new java.util.ArrayList<>(
                commonService.loadRayons(query)); /* liste modifiable : « Tous » y est ajoute */
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    /**
     * Codes TVA actifs, format historique {total, results} (remplacant rapide de ws_data_codetva.jsp : memes noms de
     * champs, les combos existants basculent en changeant seulement l'URL).
     */
    @GET
    @Path("tvas")
    public Response loadTvas(@QueryParam(value = "query") String query,
            @QueryParam(value = "search_value") String searchValue) throws JSONException {
        JSONObject json = commonService.loadTvas(StringUtils.isNotEmpty(query) ? query : searchValue);
        CacheControl cc = new CacheControl();
        cc.setMaxAge(3600);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(json.toString()).build();
    }

    /** DCI actifs pagines, format historique {total, results} (remplacant rapide des ws_data.jsp DCI). */
    @GET
    @Path("dcis")
    public Response loadDcis(@QueryParam(value = "query") String query,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        JSONObject json = commonService.loadDcis(StringUtils.isNotEmpty(query) ? query : searchValue, start, limit);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Familles d'articles actives, memes cles JSON que la JSP historique ({total, results:[{lg_FAMILLEARTICLE_ID,
     * str_LIBELLE...}]}) : utilisable en remplacement direct dans les combos des ecrans (etat de stock...).
     */
    @GET
    @Path("famille-articles")
    public Response loadFamillesArticles(@QueryParam(value = "query") String query,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        JSONObject json = commonService.loadFamillesArticles(StringUtils.isNotEmpty(query) ? query : searchValue, start,
                limit);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("famillearticles")
    public Response familleArticles(@QueryParam(value = "query") String query) throws JSONException {
        List<ComboDTO> data = new java.util.ArrayList<>(
                commonService.familleArticles(query)); /* liste modifiable : « Tous » y est ajoute */
        data.add(new ComboDTO("ALL", "Tous"));
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("famillearticle")
    public Response familleArticle(@QueryParam(value = "query") String query) throws JSONException {
        List<ComboDTO> data = new java.util.ArrayList<>(
                commonService.familleArticles(query)); /* liste modifiable : « Tous » y est ajoute */
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("laboratoireproduits")
    public Response laboratoireproduits(@QueryParam(value = "query") String query) throws JSONException {
        List<ComboDTO> data = new java.util.ArrayList<>(
                commonService.laboratoiresProduits(query)); /* liste modifiable : « Tous » y est ajoute */
        data.add(new ComboDTO(" ", "Tous"));
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("gammeproduits")
    public Response gammeProduits(@QueryParam(value = "query") String query) throws JSONException {
        List<ComboDTO> data = new java.util.ArrayList<>(
                commonService.gammeProduits(query)); /* liste modifiable : « Tous » y est ajoute */
        data.add(new ComboDTO(" ", "Tous"));
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("datemisajour")
    public Response datemisajour() throws JSONException {
        JSONObject json = commonService.findDateMiseAJour();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(json.toString()).build();
    }

    @GET
    @Path("autorisations/showstock")
    public Response autorisationAfficherStock() {
        HttpSession hs = servletRequest.getSession();
        List<TPrivilege> lstTPrivilege = (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        boolean afficherStockVente = CommonUtils.hasAuthorityByName(lstTPrivilege,
                Constant.P_AFFICHER_STOCK_A_LA_VENTE);
        return Response.ok().entity(ResultFactory.getSuccessResult(afficherStockVente, 1)).build();
    }

    @GET
    @Path("checkug")
    public Response checkUg() throws JSONException {
        boolean checkug = commonService.checkUg();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(checkug, 1)).build();
    }

    @GET
    @Path("motifs-retour")
    public Response motifRetour() {
        List<TMotifRetour> data = commonService.motifsRetour();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("type-ajustements")
    public Response allTypeAjustement() {
        List<MotifAjustement> data = commonService.findAllTypeAjustements();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("motif-retour-carnet")
    public Response motifRetourcarnet() {
        List<MotifRetourCarnet> data = commonService.motifRetourCarnets();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("common")
    public Response gestionParticuliere() throws JSONException {
        boolean checkug = commonService.isNormalUse();
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(checkug, 1)).build();
    }

    @GET
    @Path("type-reglements")
    public Response listeTypeReglements() {
        List<ComboDTO> data = new java.util.ArrayList<>(
                commonService.findAllTypeReglement()); /* liste modifiable : « Tous » y est ajoute */
        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("is-authorized")
    public Response checkAction(@QueryParam(value = "action") String action) {
        HttpSession hs = servletRequest.getSession();
        List<TPrivilege> lstTPrivilege = (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE);
        boolean allowed = CommonUtils.hasAuthorityByName(lstTPrivilege, action);

        CacheControl cc = new CacheControl();
        cc.setMaxAge(86400);
        cc.setPrivate(true);
        return Response.ok().cacheControl(cc).entity(ResultFactory.getSuccessResult(allowed)).build();

    }

    /**
     * Villes actives (memes cles JSON que la JSP historique ville/ws_data.jsp). Chemin "referentiel/..." car un
     * endpoint "villes" au format ComboDTO existe deja plus haut.
     */
    @GET
    @Path("referentiel/villes")
    public Response villes(@QueryParam(value = "query") String query,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "lg_VILLE_ID") String villeId,
            @QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit) throws JSONException {
        return Response.ok().entity(commonService.loadVilles(query, searchValue, villeId, start, limit).toString())
                .build();
    }

    /**
     * Plan du 24/12, point 4 : types de reglement (memes lignes et memes cles que typereglement/ws_data.jsp).
     */
    @GET
    @Path("referentiel/types-reglement")
    public Response typesReglement(@QueryParam(value = "query") String query,
            @QueryParam(value = "search_value") String searchValue,
            @QueryParam(value = "lg_TYPE_REGLEMENT_ID") String typeReglementId,
            @QueryParam(value = "str_FLAG") String flag, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        String q = query != null ? query : searchValue;
        return Response.ok().entity(commonService.loadTypesReglement(q, typeReglementId, flag, start, limit).toString())
                .build();
    }

    /** Types de client actifs, filtrables par str_TYPE (memes cles que typeclient/ws_data.jsp). */
    @GET
    @Path("types-client")
    public Response typesClient(@QueryParam(value = "str_TYPE") String type, @QueryParam(value = "query") String query,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        String q = StringUtils.isNotEmpty(query) ? query : searchValue;
        return Response.ok().entity(commonService.loadTypesClient(type, q, start, limit).toString()).build();
    }

    /** Categories d'ayant droit actives (memes cles que categorieayantdroit/ws_data.jsp). */
    @GET
    @Path("categories-ayant-droit")
    public Response categoriesAyantDroit(@QueryParam(value = "query") String query,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        String q = StringUtils.isNotEmpty(query) ? query : searchValue;
        return Response.ok().entity(commonService.loadCategoriesAyantDroit(q, start, limit).toString()).build();
    }

    /** Types de tiers payant actifs (memes cles que typetierspayant/ws_data.jsp). */
    @GET
    @Path("types-tiers-payant")
    public Response typesTiersPayant(@QueryParam(value = "query") String query,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        String q = StringUtils.isNotEmpty(query) ? query : searchValue;
        return Response.ok().entity(commonService.loadTypesTiersPayant(q, start, limit).toString()).build();
    }

    /**
     * Risques actifs (memes cles que risque/ws_data.jsp). Chemin "referentiel/..." car un endpoint "risques" au format
     * ComboDTO existe deja plus haut.
     */
    @GET
    @Path("referentiel/risques")
    public Response risques(@QueryParam(value = "query") String query,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        String q = StringUtils.isNotEmpty(query) ? query : searchValue;
        return Response.ok().entity(commonService.loadRisques(q, start, limit).toString()).build();
    }
}
