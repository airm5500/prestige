/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.CodeFactureDTO;
import commonTasks.dto.GenererFactureDTO;
import commonTasks.dto.Mode;
import commonTasks.dto.ModelFactureDTO;
import dal.TUser;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.*;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.qualifier.Facturation;
import rest.service.FacturationService;
import rest.service.GenerateTicketService;
import rest.service.GenererFactureService;
import rest.service.facture.AuteurFacture;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 *
 * @author kkoffi
 */
@Path("v1/facturation")
@Produces("application/json")
@Consumes("application/json")
public class FacturationRessouce {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private FacturationService facturationService;
    @EJB
    private rest.report.ReportUtil reportUtil;
    @Inject
    @Facturation
    private GenererFactureService genererFactureService;
    @EJB
    private GenerateTicketService generateTicketService;

    @PUT
    @Path("modelfacture/{id}")
    public Response updateModelFacture(@PathParam("id") String id, ModelFactureDTO o) throws JSONException {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject json = facturationService.update(id, o);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("modelfacture")
    public Response modelfacture() throws JSONException {
        JSONObject jsono = new JSONObject();
        List<ModelFactureDTO> data = facturationService.getAll();
        jsono.put("total", data.size()).put("data", new JSONArray(data));
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Modèles de facture de la liste déroulante de la fiche tiers payant.
     *
     * Remplace la page ws_data_model.jsp. La forme de la réponse est celle que l'écran lit déjà — {@code total} et
     * {@code results}, avec les mêmes noms de colonnes — pour que la liste se comporte exactement comme avant.
     *
     * {@code search_value} est accepté en plus de {@code query} : c'est le nom que lisait l'ancienne page.
     */
    @GET
    @Path("modelfacture/liste")
    public Response modelfactureListe(@QueryParam("query") String query, @QueryParam("search_value") String searchValue,
            @QueryParam("start") @DefaultValue("0") int start, @QueryParam("limit") @DefaultValue("20") int limit)
            throws JSONException {
        String recherche = query != null && !query.trim().isEmpty() ? query : searchValue;
        return Response.ok()
                .entity(facturationService.modelFacturesPourListeDeroulante(recherche, start, limit).toString())
                .build();
    }

    @GET
    @Path("groupetierspayant")
    public Response groupetierspayant(@QueryParam("query") String query) throws JSONException {
        JSONObject jsono = facturationService.groupetierspayant(query);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("provisoires")
    public Response provisoires(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query, @QueryParam(value = "tpid") String tpid,
            @QueryParam(value = "codegroup") String codegroup, @QueryParam(value = "typetp") String typetp,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "groupTp") String groupTp, @QueryParam(value = "mode") Mode mode,
            @DefaultValue("false") @QueryParam(value = "carnetDepot") boolean carnetDepot) throws JSONException {
        /*
         * carnetDepot absent = circuit normal (RG-08). La valeur par defaut permet aux appelants existants de continuer
         * sans rien changer, tout en ecartant d'office les carnets depot de l'affichage ordinaire.
         */
        JSONObject jsono = facturationService.provisoires(mode, groupTp, typetp, tpid, codegroup, dtStart, dtEnd, query,
                start, limit, carnetDepot);

        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("summary/provisoires")
    public Response provisoires10(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "tpid") String tpid, @QueryParam(value = "codegroup") String codegroup,
            @QueryParam(value = "typetp") String typetp, @QueryParam(value = "groupTp") String groupTp,
            @DefaultValue("false") @QueryParam(value = "carnetDepot") boolean carnetDepot) throws JSONException {
        JSONObject jsono = facturationService.provisoires10(groupTp, typetp, tpid, codegroup, true, start, limit,
                carnetDepot);

        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Factures des carnets depot (onglet FACTURES de « Gerer carnet depot »).
     *
     * <p>
     * Point d'entree dedie : il ne rend QUE les factures dont le tiers payant est marque {@code is_depot}, quel que
     * soit l'ecran depuis lequel elles ont ete creees - le classement depend du tiers payant rattache, pas du chemin de
     * creation (RG-06). Le filtre {@code tpid} restreint a un carnet precis ; sans lui, tous les carnets.
     * </p>
     */
    @GET
    @Path("summary/carnet-depot")
    public Response facturesCarnetDepot(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "tpid") String tpid, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "query") String query) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        if (hs.getAttribute(commonparameter.AIRTIME_USER) == null) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        // Point 17 : la periode et le numero de facture filtrent la liste, comme le tiers payant.
        JSONObject jsono = facturationService.facturesCarnetDepot(tpid, dtStart, dtEnd, query, start,
                limit <= 0 ? 18 : limit);
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Le recapitulatif des factures de carnet depot affichees dans l'onglet Factures (retour des tests du 09/09, point
     * 7) : memes criteres que la liste (carnet, periode, numero), sur son propre modele
     * facture_carnet_depot_recap.jrxml, rendu en flux dans l'onglet ouvert par le clic.
     */
    @GET
    @Path("carnet-depot/recap/pdf")
    @Produces("application/pdf")
    public Response recapFacturesCarnetDepotPdf(@QueryParam(value = "tpid") String tpid,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "query") String query) {
        HttpSession hs = servletRequest.getSession();
        TUser utilisateur = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (utilisateur == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        JSONObject liste = facturationService.facturesCarnetDepot(tpid, dtStart, dtEnd, query, 0, 100000);
        java.util.List<rest.service.dto.FactureCarnetDepotRecapLigneDTO> lignes = new java.util.ArrayList<>();
        org.json.JSONArray data = liste.optJSONArray("data");
        for (int i = 0; data != null && i < data.length(); i++) {
            lignes.add(new rest.service.dto.FactureCarnetDepotRecapLigneDTO(data.getJSONObject(i)));
        }
        java.util.Map<String, Object> parametres = reportUtil.officineData(utilisateur);
        StringBuilder criteres = new StringBuilder();
        if (dtStart != null && !dtStart.trim().isEmpty() && dtEnd != null && !dtEnd.trim().isEmpty()) {
            criteres.append("Période du ").append(dateLisible(dtStart)).append(" au ").append(dateLisible(dtEnd));
        }
        if (tpid != null && !tpid.trim().isEmpty() && !"TOUT".equals(tpid) && !lignes.isEmpty()) {
            criteres.append(criteres.length() > 0 ? "  -  " : "").append("Carnet : ")
                    .append(lignes.get(0).getTiersPayant());
        } else {
            criteres.append(criteres.length() > 0 ? "  -  " : "").append("Tous les carnets");
        }
        if (query != null && !query.trim().isEmpty()) {
            criteres.append("  -  Recherche : ").append(query.trim());
        }
        parametres.put("P_CRITERES", criteres.toString());
        String url = reportUtil.buildReport(parametres, "facture_carnet_depot_recap", lignes);
        java.io.File fichier = reportUtil.editionEcrite(url)
                ? new java.io.File(reportUtil.getReportDirectory(url.substring(url.lastIndexOf('/') + 1))) : null;
        if (fichier == null || !fichier.exists()) {
            return Response.ok(
                    "<html><head><meta charset=\"UTF-8\"></head>"
                            + "<body style=\"font-family:Arial,sans-serif;padding:30px;\">"
                            + "<h3 style=\"color:#C00000;\">L'édition n'a pas pu être générée.</h3></body></html>",
                    "text/html;charset=UTF-8").build();
        }
        return Response.ok(fichier, "application/pdf")
                .header("Content-Disposition", "inline; filename=recap_factures_carnet_depot.pdf").build();
    }

    private static String dateLisible(String iso) {
        try {
            return java.time.LocalDate.parse(iso.trim())
                    .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        } catch (RuntimeException e) {
            return iso;
        }
    }

    /**
     * Edition d'une facture de carnet depot, SANS le detail des medicaments (point 17).
     *
     * <p>
     * Une seule ligne par bon, la date en tete et le tri par date, ni « M.TOTAL » ni « M.ADHER », et aucune premiere
     * page recapitulative. Les seize modeles jasper de l'officine ne sont pas touches : ils servent les autres tiers
     * payants, dont les factures continuent de sortir exactement comme avant.
     * </p>
     */
    @GET
    @Path("facture/{id}/carnet-depot/pdf")
    @Produces("application/pdf")
    public Response factureCarnetDepotPdf(@PathParam("id") String factureId) {
        HttpSession hs = servletRequest.getSession();
        TUser utilisateur = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (utilisateur == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        dal.TFacture facture = facturationService.findFactureById(factureId);
        if (facture == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        java.text.SimpleDateFormat jour = new java.text.SimpleDateFormat("dd/MM/yyyy");
        java.util.Map<String, Object> parametres = reportUtil.officineData(utilisateur);
        /*
         * Retour du 09/09 : le meme modele que l'edition detaillee (facture_carnet_depot_simple.jrxml, derive de
         * facture_detail_articles.jrxml), une ligne par vente avec la reference de la vente et le numero de bon, plus
         * l'identifiant technique de la ligne. Le PDF est rendu en flux, dans l'onglet ouvert par le clic : aucune
         * fenetre surgissante.
         */
        parametres.put("P_CODE_FACTURE", "FACTURE N° " + facture.getStrCODEFACTURE());
        parametres.put("P_TIERS_PAYANT_NAME",
                facture.getTiersPayant() == null ? "" : facture.getTiersPayant().getStrFULLNAME());
        parametres.put("P_H_CLT_INFOS", "PERIODE DU " + jour.format(facture.getDtDEBUTFACTURE()) + " AU "
                + jour.format(facture.getDtFINFACTURE()));
        java.util.List<commonTasks.dto.FactureDetailDTO> lignes = facturationService
                .findFacturesDetailsByFactureId(factureId);
        lignes.sort(java.util.Comparator
                .comparing((commonTasks.dto.FactureDetailDTO l) -> l.getDateVente() == null ? "" : l.getDateVente())
                .thenComparing(l -> l.getStrREFVENTE() == null ? "" : l.getStrREFVENTE()));
        String url = reportUtil.buildReport(parametres, "facture_carnet_depot_simple", lignes);
        java.io.File fichier = reportUtil.editionEcrite(url)
                ? new java.io.File(reportUtil.getReportDirectory(url.substring(url.lastIndexOf('/') + 1))) : null;
        if (fichier == null || !fichier.exists()) {
            return Response.ok(
                    "<html><head><meta charset=\"UTF-8\"></head>"
                            + "<body style=\"font-family:Arial,sans-serif;padding:30px;\">"
                            + "<h3 style=\"color:#C00000;\">L'édition n'a pas pu être générée.</h3></body></html>",
                    "text/html;charset=UTF-8").build();
        }
        return Response.ok(fichier, "application/pdf")
                .header("Content-Disposition", "inline; filename=facture_" + facture.getStrCODEFACTURE() + ".pdf")
                .build();
    }

    /**
     * Les ventes (bons) d'une facture, paginees, avec le beneficiaire (retour du 09/09 : visualisation du contenu).
     */
    @GET
    @Path("facture/{id}/bons")
    public Response bonsDeFacture(@PathParam("id") String factureId,
            @DefaultValue("") @QueryParam("query") String query, @DefaultValue("0") @QueryParam("start") int start,
            @DefaultValue("25") @QueryParam("limit") int limit) {
        java.util.List<commonTasks.dto.FactureDetailDTO> lignes = facturationService
                .findFacturesDetailsByFactureId(factureId);
        String motif = query == null ? "" : query.trim().toLowerCase();
        java.util.List<commonTasks.dto.FactureDetailDTO> retenues = new java.util.ArrayList<>();
        for (commonTasks.dto.FactureDetailDTO l : lignes) {
            String texte = (l.getStrREFVENTE() + " " + l.getStrREFBON() + " " + l.getClientFirstName() + " "
                    + l.getClientLastName() + " " + l.getClientNumAssurance()).toLowerCase();
            if (motif.isEmpty() || texte.contains(motif)) {
                retenues.add(l);
            }
        }
        retenues.sort(java.util.Comparator
                .comparing((commonTasks.dto.FactureDetailDTO l) -> l.getDateVente() == null ? "" : l.getDateVente())
                .thenComparing(l -> l.getStrREFVENTE() == null ? "" : l.getStrREFVENTE()));
        JSONArray data = new JSONArray();
        int fin = limit > 0 ? Math.min(retenues.size(), Math.max(0, start) + limit) : retenues.size();
        for (int i = Math.max(0, start); i < fin; i++) {
            commonTasks.dto.FactureDetailDTO l = retenues.get(i);
            data.put(new JSONObject().put("id", l.getLgFACTUREDETAILID()).put("venteId", l.getVenteId())
                    .put("strREFVENTE", l.getStrREFVENTE()).put("strREFBON", l.getStrREFBON())
                    .put("dateVente", l.getDateVente())
                    .put("client",
                            ((l.getClientFirstName() == null ? "" : l.getClientFirstName()) + " "
                                    + (l.getClientLastName() == null ? "" : l.getClientLastName())).trim())
                    .put("matricule", l.getClientNumAssurance() == null ? "" : l.getClientNumAssurance())
                    .put("montant", l.getDblMONTANT() == null ? 0 : l.getDblMONTANT()));
        }
        long total = 0L;
        for (commonTasks.dto.FactureDetailDTO l : retenues) {
            total += l.getDblMONTANT() == null ? 0 : l.getDblMONTANT();
        }
        return Response.ok().entity(new JSONObject().put("success", true).put("total", retenues.size())
                .put("montantTotal", total).put("data", data).toString()).build();
    }

    /** Les medicaments d'une vente d'une facture, pagines (retour du 09/09 : visualisation du contenu). */
    @GET
    @Path("facture/{id}/bons/{venteId}/articles")
    public Response articlesDeBon(@PathParam("id") String factureId, @PathParam("venteId") String venteId,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("25") @QueryParam("limit") int limit) {
        java.util.List<commonTasks.dto.VenteDetailsDTO> articles = facturationService
                .findArticleByFactureDetailsId(venteId);
        JSONArray data = new JSONArray();
        int fin = limit > 0 ? Math.min(articles.size(), Math.max(0, start) + limit) : articles.size();
        for (int i = Math.max(0, start); i < fin; i++) {
            commonTasks.dto.VenteDetailsDTO a = articles.get(i);
            data.put(new JSONObject().put("intCIP", a.getIntCIP()).put("strNAME", a.getStrNAME())
                    .put("intQUANTITY", a.getIntQUANTITY()).put("intPRICEUNITAIR", a.getIntPRICEUNITAIR())
                    .put("intPRICE", a.getIntPRICE()));
        }
        return Response.ok().entity(
                new JSONObject().put("success", true).put("total", articles.size()).put("data", data).toString())
                .build();
    }

    /** Demande du 31/12 : les boutons « Créer une facture » ne s'affichent qu'avec ce droit. */
    @GET
    @Path("generation/autorisation")
    public Response generationAutorisation() {
        return Response.ok()
                .entity(new JSONObject().put("authorize", Droits.a(servletRequest, AuteurFacture.PRIVILEGE)).toString())
                .build();
    }

    /**
     * Generation des factures de carnet depot (retour du 08/09) : definitives et numerotees d'un coup, sans passer par
     * une provisoire ni par le choix d'un modele. Seuls les bons des carnets depot sont retenus.
     */
    @POST
    @Path("carnet-depot/generer")
    public Response genererFacturesCarnetDepot(GenererFactureDTO datas) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        Response refus = Droits.refus(servletRequest, AuteurFacture.LIBELLE_DROIT, AuteurFacture.PRIVILEGE);
        if (refus != null) {
            return refus;
        }
        java.util.LinkedHashSet<CodeFactureDTO> factures = genererFactureService
                .genererFactureCarnetDepot(datas.setOperateur(tu));
        JSONArray codes = new JSONArray();
        for (CodeFactureDTO f : factures) {
            codes.put(new JSONObject().put("id", f.getFactureId()).put("code", f.getCode()));
        }
        return Response.ok().entity(
                new JSONObject().put("success", true).put("total", factures.size()).put("factures", codes).toString())
                .build();
    }

    /** Suppression simple de factures de carnet depot : les bons redeviennent facturables (retour du 08/09). */
    @POST
    @Path("carnet-depot/supprimer")
    public Response supprimerFacturesCarnetDepot(String body) {
        HttpSession hs = servletRequest.getSession();
        if (hs.getAttribute(commonparameter.AIRTIME_USER) == null) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        JSONArray recus = in.optJSONArray("ids");
        List<String> ids = new java.util.ArrayList<>();
        for (int i = 0; recus != null && i < recus.length(); i++) {
            ids.add(recus.optString(i));
        }
        return Response.ok().entity(facturationService.supprimerFacturesCarnetDepot(ids).toString()).build();
    }

    @POST
    @Path("summary/generer")
    public Response genererFactureTemporaire(GenererFactureDTO datas) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        Response refus = Droits.refus(servletRequest, AuteurFacture.LIBELLE_DROIT, AuteurFacture.PRIVILEGE);
        if (refus != null) {
            return refus;
        }
        List<CodeFactureDTO> os = genererFactureService.genererFactureTemporaire(datas);
        hs.setAttribute("codefacturedto", os);
        JSONObject jsono = new JSONObject();
        jsono.put("success", true);
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Nombre de factures provisoires d'une periode, AVANT toute suppression : c'est ce nombre que la question de
     * confirmation annonce, pour qu'on ne purge pas une periode a l'aveugle.
     */
    @GET
    @Path("provisoires/periode")
    public Response compterProvisoiresPeriode(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("tpid") String tpid, @QueryParam("groupTp") String groupTp, @QueryParam("typetp") String typetp,
            @QueryParam("codegroup") String codegroup,
            @DefaultValue("false") @QueryParam("carnetDepot") boolean carnetDepot) {
        HttpSession hs = servletRequest.getSession();
        if (hs.getAttribute(commonparameter.AIRTIME_USER) == null) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        List<commonTasks.dto.FactureDTO> factures = facturationService.provisoiresDeLaPeriode(groupTp, typetp, tpid,
                codegroup, dtStart, dtEnd, carnetDepot);
        JSONArray ids = new JSONArray();
        double montant = 0;
        int dossiers = 0;
        for (commonTasks.dto.FactureDTO f : factures) {
            ids.put(f.getLgFACTUREID());
            montant += f.getDblMONTANTCMDE() == null ? 0 : f.getDblMONTANTCMDE();
            dossiers += f.getNbDossier() == null ? 0 : f.getNbDossier();
        }
        return Response.ok().entity(new JSONObject().put("success", true).put("total", factures.size())
                .put("dossiers", dossiers).put("montant", montant).put("ids", ids).toString()).build();
    }

    /**
     * Suppression en masse de factures PROVISOIRES, meme geste que le bouton ligne a ligne. Le corps porte la liste des
     * identifiants ; le serveur refuse une par une celles qui ne sont plus provisoires.
     */
    @POST
    @Path("provisoires/supprimer")
    public Response supprimerProvisoires(String body) {
        HttpSession hs = servletRequest.getSession();
        if (hs.getAttribute(commonparameter.AIRTIME_USER) == null) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        JSONArray recus = in.optJSONArray("ids");
        List<String> ids = new java.util.ArrayList<>();
        for (int i = 0; recus != null && i < recus.length(); i++) {
            ids.add(recus.optString(i));
        }
        return Response.ok().entity(facturationService.supprimerProvisoires(ids).toString()).build();
    }

    @DELETE
    @Path("{id}")
    public Response delete(@PathParam("id") String id) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        String refus = facturationService.removeFacture(id);
        if (refus != null) {
            return Response.ok().entity(ResultFactory.getFailResult(refus)).build();
        }
        return Response.ok().build();
    }

    @GET
    @Path("invoices")
    public Response invoices(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query, @QueryParam(value = "tpid") String tpid,
            @QueryParam(value = "codegroup") String codegroup, @QueryParam(value = "typetp") String typetp,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "groupTp") String groupTp, @QueryParam(value = "mode") Mode mode,
            @DefaultValue("false") @QueryParam(value = "carnetDepot") boolean carnetDepot) throws JSONException {
        return provisoires(start, limit, query, tpid, codegroup, typetp, dtEnd, dtStart, groupTp, mode, carnetDepot);
    }

    /**
     * Edition d'une facture AVEC le detail des medicaments de chaque vente.
     *
     * <p>
     * Le modele retenu est le premier modele ACTIF dont le type d'affichage est DETAIL_ARTICLE ; faute de nom de
     * fichier sur ce modele, on prend celui embarque dans le war. La page d'impression historique s'y renvoie quand
     * elle recoit {@code details=true} : elle ne peut pas resoudre les beans elle-meme, n'etant pas dans une archive
     * CDI, et le calcul a de toute facon sa place ici.
     * </p>
     */
    @GET
    @Path("facture/{id}/detail-articles")
    public Response factureDetailArticles(@PathParam("id") String factureId) {
        HttpSession hs = servletRequest.getSession();
        TUser utilisateur = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (utilisateur == null) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        try {
            dal.TFacture facture = facturationService.findFactureById(factureId);
            if (facture == null) {
                return Response.ok()
                        .entity(new JSONObject().put("success", false).put("msg", "Facture introuvable").toString())
                        .build();
            }
            dal.TModelFacture modele = facturationService.modeleDetailArticleActif();
            if (modele == null) {
                return Response.ok().entity(new JSONObject().put("success", false)
                        .put("msg", "Aucun modèle de facture actif de type DETAIL_ARTICLE n'est configuré.").toString())
                        .build();
            }
            java.util.List<commonTasks.dto.VenteDetailsDTO> articles = facturationService
                    .findArticleByFacturId(factureId);
            java.util.Map<String, Object> parametres = reportUtil.officineData(utilisateur);
            java.text.SimpleDateFormat jour = new java.text.SimpleDateFormat("dd/MM/yyyy");
            parametres.put("P_H_CLT_INFOS", "PERIODE DU " + jour.format(facture.getDtDEBUTFACTURE()) + " AU "
                    + jour.format(facture.getDtFINFACTURE()));
            parametres.put("P_CODE_FACTURE", "FACTURE N° " + facture.getStrCODEFACTURE());
            parametres.put("P_TIERS_PAYANT_NAME",
                    facture.getTiersPayant() == null ? "" : facture.getTiersPayant().getStrFULLNAME());
            String nomModele = modele.getNomFichier() == null || modele.getNomFichier().trim().isEmpty()
                    ? "facture_detail_articles" : modele.getNomFichier().trim();
            String url = reportUtil.buildReport(parametres, nomModele, articles);
            if (org.apache.commons.lang3.StringUtils.isBlank(url)) {
                return Response.ok()
                        .entity(new JSONObject().put("success", false)
                                .put("msg",
                                        "Le modèle « " + nomModele + " » est introuvable ou n'a pas pu être compilé.")
                                .toString())
                        .build();
            }
            apposerEntete(url);
            return Response.ok()
                    .entity(new JSONObject().put("success", true).put("msg", url).put("url", url).toString()).build();
        } catch (Exception e) {
            java.util.logging.Logger.getLogger(FacturationRessouce.class.getName()).log(java.util.logging.Level.SEVERE,
                    "edition detaillee d'une facture", e);
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("msg", "L'édition détaillée a échoué").toString())
                    .build();
        }
    }

    /**
     * Meme edition, servie DIRECTEMENT en PDF : c'est ce que la page d'impression appelle, le navigateur devant
     * afficher le document et non un objet JSON portant son adresse.
     */
    /** En-tete et pied de page propres a la pharmacie (plan du 14/11, point 2) ; sans image, edition inchangee. */
    private void apposerEntete(String url) {
        if (!reportUtil.editionEcrite(url)) {
            return;
        }
        dal.dataManager odm = new dal.dataManager();
        try {
            odm.initEntityManager();
            rest.service.impl.facture.EnteteFacture.apposerSiRegle(odm.getEm(),
                    reportUtil.getReportDirectory(url.substring(url.lastIndexOf('/') + 1)));
        } catch (Exception e) {
            java.util.logging.Logger.getLogger(FacturationRessouce.class.getName()).log(java.util.logging.Level.WARNING,
                    "en-tête de facture non apposé", e);
        } finally {
            odm.closeEntityManager();
        }
    }

    @GET
    @Path("facture/{id}/detail-articles/pdf")
    @Produces("application/pdf")
    public Response factureDetailArticlesPdf(@PathParam("id") String factureId) {
        JSONObject json = new JSONObject(String.valueOf(factureDetailArticles(factureId).getEntity()));
        if (!json.optBoolean("success")) {
            // Le motif est rendu en clair : l'utilisateur doit savoir ce qui manque, pas voir une page blanche.
            return Response.ok(
                    "<html><head><meta charset=\"UTF-8\"><title>Impression détaillée impossible</title></head>"
                            + "<body style=\"font-family:Arial,sans-serif;padding:30px;\">"
                            + "<h3 style=\"color:#C00000;\">Impression détaillée impossible</h3><p>"
                            + json.optString("msg", "L'édition détaillée a échoué") + "</p>"
                            + "<p>L'impression des bons seuls, elle, reste disponible.</p></body></html>",
                    "text/html;charset=UTF-8").build();
        }
        String url = json.optString("msg");
        java.io.File fichier = new java.io.File(reportUtil.getReportDirectory(url.substring(url.lastIndexOf('/') + 1)));
        if (!fichier.exists()) {
            return Response.ok("<html><head><meta charset=\"UTF-8\"></head>"
                    + "<body style=\"font-family:Arial,sans-serif;padding:30px;\">"
                    + "<h3 style=\"color:#C00000;\">Le document n'a pas été écrit sur le disque.</h3>"
                    + "</body></html>", "text/html;charset=UTF-8").build();
        }
        return Response.ok(fichier, "application/pdf")
                .header("Content-Disposition", "inline; filename=" + fichier.getName()).build();
    }

    @GET
    @Path("ticket-facture/{dossier-facture-id}")
    public Response printTicketReglementFacture(@PathParam("dossier-facture-id") String lgDossierReglementId) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok(generateTicketService.printReglementFacture(lgDossierReglementId, tu).toString()).build();
    }
}
