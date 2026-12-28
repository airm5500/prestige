/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.RetourDetailsDTO;
import commonTasks.dto.RetourFournisseurDTO;
import dal.TUser;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.HeaderParam;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import rest.service.RetourFournisseurService;
import rest.service.RefusMetier;
import rest.service.mobile.MobileClientRefService;
import rest.service.dto.UpdateRetourDTO;
import rest.service.dto.UpdateRetourItemDTO;

/**
 *
 * @author koben
 */
@Path("v1/retourfournisseur")
@Produces("application/json")
@Consumes("application/json")
public class RetourFournisseurRessource {

    @EJB
    private RetourFournisseurService retourFournisseurService;
    @EJB
    private MobileClientRefService mobileClientRefService;
    @EJB
    private rest.service.MvtProduitService mvtProduitService;
    @EJB
    private rest.service.InventaireService inventaireService;
    @EJB
    private rest.service.utils.ReportExcelExportService reportExcelExportService;

    @Inject
    private HttpServletRequest servletRequest;

    private TUser utilisateur() {
        HttpSession hs = servletRequest.getSession(false);
        return hs == null ? null : (TUser) hs.getAttribute(util.Constant.AIRTIME_USER);
    }

    private boolean peutValider() {
        HttpSession hs = servletRequest.getSession(false);
        return hs != null && util.DateConverter.hasAuthorityByName(
                (List<dal.TPrivilege>) hs.getAttribute(util.Constant.USER_LIST_PRIVILEGE),
                util.DateConverter.P_VALIDER_RETOUR_FRS);
    }

    /* retours du 13/10 (point 1) : l'ecran sait s'il valide le retour ou s'il le met en attente */
    @GET
    @Path("droits")
    public Response droits() throws org.json.JSONException {
        if (utilisateur() == null) {
            return Response.ok().entity(ResultFactory.getFailResult(util.Constant.DECONNECTED_MESSAGE)).build();
        }
        boolean valideur = peutValider();
        org.json.JSONObject r = new org.json.JSONObject().put("success", true).put("peutValider", valideur);
        /* transmission du 07/11 : rappel discret a la connexion (compteur du valideur, retours refuses a corriger) */
        r.put("enAttente", valideur ? retourAttente.nombreEnAttente() : 0);
        r.put("refusesACorriger", retourAttente.nombreRefusesDe(utilisateur().getLgUSERID()));
        return Response.ok().entity(r.toString()).build();
    }

    @EJB
    private rest.service.impl.RetourAttenteService retourAttente;

    private static Response repondre(org.json.JSONObject r) {
        int status = r.optInt("status", 200);
        r.remove("status");
        return Response.status(status).type("application/json").entity(r.toString()).build();
    }

    /**
     * Transmission du 07/11 : refus d'un retour en attente (droit de validation, motif obligatoire), sans sortie de
     * stock. Corps : {motif}.
     */
    @POST
    @Path("refuser/{id}")
    public Response refuser(@PathParam("id") String id, String corps) {
        Response refus = Droits.refus(servletRequest, "Valider un retour fournisseur", "P_VALIDER_RETOUR_FRS");
        if (refus != null) {
            return refus;
        }
        String motif;
        try {
            motif = corps == null || corps.isBlank() ? null : new org.json.JSONObject(corps).optString("motif", null);
        } catch (org.json.JSONException e) {
            motif = null;
        }
        return repondre(retourAttente.refuser(id, motif, utilisateur()));
    }

    /** Transmission du 07/11 : retour refuse, corrige, remis en attente (auteur ou valideur). */
    @POST
    @Path("remettre-en-attente/{id}")
    public Response remettreEnAttente(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS", "P_VALIDER_RETOUR_FRS");
        if (refus != null) {
            return refus;
        }
        return repondre(retourAttente.remettreEnAttente(id, utilisateur(), peutValider()));
    }

    /** Choix 2 du 08/11 : un retour refuse est clos sans suite (« Abandonner »), sans sortie de stock. */
    @POST
    @Path("abandonner/{id}")
    public Response abandonner(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS", "P_VALIDER_RETOUR_FRS");
        if (refus != null) {
            return refus;
        }
        return repondre(retourAttente.abandonner(id, utilisateur(), peutValider()));
    }

    /**
     * Retour du 10/12 : l'ecran quitte un retour commence, sans validation ni mise en attente ; la saisie est retiree
     * de la base. POST : appelable a la fermeture de la page (sendBeacon).
     */
    @POST
    @Path("retirer-saisie/{id}")
    public Response retirerSaisie(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS", "P_VALIDER_RETOUR_FRS");
        if (refus != null) {
            return refus;
        }
        return repondre(retourAttente.retirerSaisie(id, utilisateur(), peutValider()));
    }

    /**
     * Transmission du 07/11 : nombre de retours en attente (compteur et pastille), pour le valideur seulement.
     * <p>
     * Rapport d'exploitation du 13/11, point 8 : sans le droit, la reponse est {@code {"autorise":false}} et non un
     * refus 403. Le compteur est interroge par tous les postes a la connexion : chaque 403 devenait un evenement
     * FRONTEND (53 le 13/11) alors que rien n'etait anormal. Le nombre n'est pas donne a qui n'a pas le droit.
     * </p>
     */
    @GET
    @Path("en-attente/nombre")
    public Response nombreEnAttente() {
        if (utilisateur() == null) {
            return ReceptionMobileRessource.sansSession();
        }
        if (!Droits.a(servletRequest, "P_VALIDER_RETOUR_FRS")) {
            return Response.ok().entity(
                    new org.json.JSONObject().put("success", true).put("autorise", false).put("nombre", 0).toString())
                    .build();
        }
        return Response.ok().entity(new org.json.JSONObject().put("success", true).put("autorise", true)
                .put("nombre", retourAttente.nombreEnAttente()).toString()).build();
    }

    /**
     * Transmission du 07/11 : historique d'un retour (mise en attente, refus, remise en attente, abandon, validation).
     */
    @GET
    @Path("{id}/historique")
    public Response historique(@PathParam("id") String id) {
        if (utilisateur() == null) {
            return ReceptionMobileRessource.sansSession();
        }
        return repondre(retourAttente.historique(id));
    }

    /* retours du 13/10 (point 1) : sans le droit de validation, le retour est mis en attente ; rien ne sort du stock */
    @POST
    @Path("mettre-en-attente")
    public Response mettreEnAttente(commonTasks.dto.Params params) throws org.json.JSONException {
        // demandes des applications mobiles (3) : preparation reservee au menu « Retours fournisseur »
        Response refusDroit = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS",
                "P_VALIDER_RETOUR_FRS");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser tu = utilisateur();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(util.Constant.DECONNECTED_MESSAGE)).build();
        }
        params.setOperateur(tu);
        return Response.ok().entity(mvtProduitService.mettreRetourEnAttente(params).toString()).build();
    }

    private String defaultDate(String date) {
        return org.apache.commons.lang3.StringUtils.isEmpty(date) ? java.time.LocalDate.now().toString() : date;
    }

    private List<RetourDetailsDTO> loadDetails(String dtStart, String dtEnd, String fourId, String query,
            String filtre) {
        return mvtProduitService.loadretoursFournisseur(defaultDate(dtStart), defaultDate(dtEnd), fourId, query,
                filtre);
    }

    private java.util.Set<String> produitIds(String dtStart, String dtEnd, String fourId, String query, String filtre) {
        return loadDetails(dtStart, dtEnd, fourId, query, filtre).stream().map(RetourDetailsDTO::getProduitId)
                .filter(org.apache.commons.lang3.StringUtils::isNotEmpty)
                .collect(java.util.stream.Collectors.toCollection(java.util.LinkedHashSet::new));
    }

    // Nombre de produits distincts des retours affiches (controle avant confirmation)
    @GET
    @Path("produits/count")
    public Response produitsCount(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "fourId") String fourId,
            @QueryParam(value = "query") String query, @QueryParam(value = "filtre") String filtre)
            throws org.json.JSONException {
        int count = produitIds(dtStart, dtEnd, fourId, query, filtre).size();
        return Response.ok().entity(new org.json.JSONObject().put("success", true).put("count", count).toString())
                .build();
    }

    // Creation d'inventaire a partir des produits des retours fournisseur affiches
    @POST
    @Path("create-inventaire")
    public Response createInventaire(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "fourId") String fourId,
            @QueryParam(value = "query") String query, @QueryParam(value = "filtre") String filtre)
            throws org.json.JSONException {
        java.util.Set<String> ids = produitIds(dtStart, dtEnd, fourId, query, filtre);
        if (ids.isEmpty()) {
            return Response.ok().entity(new org.json.JSONObject().put("success", false)
                    .put("message", "Aucun produit dans les retours affiches").toString()).build();
        }
        String name = "INVENTAIRE RETOURS FOURNISSEUR " + java.time.LocalDateTime.now()
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
        int count = inventaireService.create(ids, name, name);
        return Response.ok().entity(new org.json.JSONObject().put("success", true).put("count", count).toString())
                .build();
    }

    // Export Excel des produits des retours affiches (memes filtres que la liste)
    @GET
    @Path("export-excel")
    @Produces("application/vnd.ms-excel")
    public Response exportExcel(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "fourId") String fourId,
            @QueryParam(value = "query") String query, @QueryParam(value = "filtre") String filtre,
            @QueryParam(value = "userId") String userId, @QueryParam(value = "etat") String etat) throws Exception {
        /*
         * partie 2 de la demande 59 : avec le parametre etat (l'ecran l'envoie toujours, TOUS par defaut), l'export
         * suit le filtre d'etat de la liste et porte l'etat, le motif du refus, l'auteur et la date de l'etat ; sans
         * lui, l'export reste celui des retours valides de la periode.
         */
        List<RetourDetailsDTO> details = mvtProduitService.loadretoursFournisseur(defaultDate(dtStart),
                defaultDate(dtEnd), fourId, query, filtre, userId, etat);
        java.util.Map<String, org.json.JSONObject> infos = retourAttente
                .infos(details.stream().map(RetourDetailsDTO::getLgRETOURFRSID).filter(java.util.Objects::nonNull)
                        .collect(java.util.stream.Collectors.toSet()));
        String[] headers = new String[] { "N° BL", "Date retour", "Heure", "Fournisseur", "Code produit", "Libelle",
                "Quantite retournee", "Utilisateur", "Etat", "Motif du refus", "Auteur de l'etat", "Date de l'etat",
                "Reference du retour" };
        String title = "Produits des retours fournisseur du " + defaultDate(dtStart) + " au " + defaultDate(dtEnd);
        byte[] data = reportExcelExportService.createExcelReport(title, headers, details, (row, dto) -> {
            row.createCell(0).setCellValue(dto.getReferenceBl() == null ? "" : dto.getReferenceBl());
            row.createCell(1).setCellValue(dto.getDtCREATED() == null ? "" : dto.getDtCREATED());
            row.createCell(2).setCellValue(dto.getHEURE() == null ? "" : dto.getHEURE());
            row.createCell(3).setCellValue(dto.getStrLIBELLE() == null ? "" : dto.getStrLIBELLE());
            row.createCell(4).setCellValue(dto.getIntCIP() == null ? "" : dto.getIntCIP());
            row.createCell(5).setCellValue(dto.getStrNAME() == null ? "" : dto.getStrNAME());
            row.createCell(6).setCellValue(dto.getIntNUMBERRETURN() == null ? 0 : dto.getIntNUMBERRETURN());
            row.createCell(7).setCellValue(dto.getOperateur() == null ? "" : dto.getOperateur());
            org.json.JSONObject x = infos.getOrDefault(dto.getLgRETOURFRSID(), new org.json.JSONObject());
            row.createCell(8).setCellValue(x.optString("etat"));
            row.createCell(9).setCellValue(x.optString("motifRefus"));
            row.createCell(10).setCellValue(x.optString("auteur"));
            row.createCell(11).setCellValue(x.optString("dateEtat"));
            row.createCell(12).setCellValue(dto.getStrREFRETOURFRS() == null ? "" : dto.getStrREFRETOURFRS());
        });
        return Response.ok(data)
                .header("Content-Disposition", "attachment; filename=\"retours_fournisseur_produits.xls\"").build();
    }

    /** Retours du 10/10 (point 7) : tableau de bord (par mois, produits les plus retournes, motifs). */
    @GET
    @Path("tableau-bord")
    public Response tableauBord(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "fourId") String fourId,
            @QueryParam(value = "limite") Integer limite, @QueryParam(value = "userId") String userId) {
        String debut = defaultDate(dtStart), fin = defaultDate(dtEnd);
        try {
            java.time.LocalDate.parse(debut);
            java.time.LocalDate.parse(fin);
        } catch (java.time.format.DateTimeParseException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity(new org.json.JSONObject().put("success", false)
                    .put("msg", "Date invalide (attendu AAAA-MM-JJ)").toString()).build();
        }
        if (debut.compareTo(fin) > 0) {
            return Response.status(Response.Status.BAD_REQUEST).entity(new org.json.JSONObject().put("success", false)
                    .put("msg", "La date de début doit précéder la date de fin").toString()).build();
        }
        int n = limite == null || limite <= 0 ? 20 : Math.min(limite, 200);
        return Response.ok().entity(
                retourFournisseurService.tableauBord(debut, fin, fourId, n, userId).put("success", true).toString())
                .build();
    }

    /**
     * Demande du 29/10 (point 1) : export Excel du tableau de bord affiche (memes filtres), une feuille par rubrique :
     * synthese, par mois, produits, motifs, utilisateurs.
     */
    @GET
    @Path("tableau-bord/excel")
    @Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    public Response tableauBordExcel(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "fourId") String fourId,
            @QueryParam(value = "limite") Integer limite, @QueryParam(value = "userId") String userId)
            throws java.io.IOException {
        String debut = defaultDate(dtStart), fin = defaultDate(dtEnd);
        try {
            java.time.LocalDate.parse(debut);
            java.time.LocalDate.parse(fin);
        } catch (java.time.format.DateTimeParseException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity("Date invalide (attendu AAAA-MM-JJ)").build();
        }
        int n = limite == null || limite <= 0 ? 20 : Math.min(limite, 200);
        org.json.JSONObject t = retourFournisseurService.tableauBord(debut, fin, fourId, n, userId);
        byte[] data = rest.service.impl.retour.TableauRetourFournisseurExcel.classeur(t,
                "Retours fournisseurs du " + debut + " au " + fin);
        return Response.ok(data).header("Content-Disposition",
                "attachment; filename=\"tableau_retours_fournisseur_" + debut + "_" + fin + ".xlsx\"").build();
    }

    @EJB
    private rest.report.ReportUtil reportUtil;

    /**
     * Plan du 08/11, point 7 : le tableau de bord affiche, en PDF (rp_edition_sections.jrxml) au lieu de l'impression
     * du navigateur. Memes filtres et meme service que l'ecran ; « filtres » est le libelle des filtres tel que l'ecran
     * l'affiche (grossiste, utilisateur), repris en tete. Rend {success, url}.
     */
    @GET
    @Path("tableau-bord/pdf")
    public Response tableauBordPdf(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "fourId") String fourId,
            @QueryParam(value = "limite") Integer limite, @QueryParam(value = "userId") String userId,
            @QueryParam(value = "filtres") String filtres) {
        TUser user = utilisateur();
        if (user == null) {
            return Response.ok().entity(new org.json.JSONObject().put("success", false)
                    .put("msg", util.Constant.DECONNECTED_MESSAGE).toString()).build();
        }
        String debut = defaultDate(dtStart), fin = defaultDate(dtEnd);
        try {
            java.time.LocalDate.parse(debut);
            java.time.LocalDate.parse(fin);
        } catch (java.time.format.DateTimeParseException e) {
            return Response.status(Response.Status.BAD_REQUEST).entity(new org.json.JSONObject().put("success", false)
                    .put("msg", "Date invalide (attendu AAAA-MM-JJ)").toString()).build();
        }
        if (debut.compareTo(fin) > 0) {
            return Response.status(Response.Status.BAD_REQUEST).entity(new org.json.JSONObject().put("success", false)
                    .put("msg", "La date de début doit précéder la date de fin").toString()).build();
        }
        int n = limite == null || limite <= 0 ? 20 : Math.min(limite, 200);
        org.json.JSONObject t = retourFournisseurService.tableauBord(debut, fin, fourId, n, userId);
        java.util.Map<String, Object> params = reportUtil.officineData(user);
        params.put("P_H_CLT_INFOS", "TABLEAU DE BORD DES RETOURS FOURNISSEURS");
        String complement = filtres == null ? "" : filtres.trim();
        if (complement.length() > 300) {
            complement = complement.substring(0, 300);
        }
        params.put("P_PERIODE", "Du " + rest.report.EditionSections.date(debut) + " au "
                + rest.report.EditionSections.date(fin) + (complement.isEmpty() ? "" : " · " + complement));
        params.put("P_INDICATEURS", rest.report.EditionSections.indicateursRetours(t));
        String url = reportUtil.buildReport(params, "rp_edition_sections",
                rest.report.EditionSections.tableauRetours(t), "rp_tableau_bord_retours_fournisseur");
        if (!reportUtil.editionEcrite(url)) {
            return Response.ok(new org.json.JSONObject().put("success", false)
                    .put("msg", "L'édition n'a pas pu être générée.").toString()).build();
        }
        return Response.ok(new org.json.JSONObject().put("success", true).put("url", url).toString()).build();
    }

    @GET
    @Path("retours-items")
    public Response loadDetailsRetouFournisseurs(@QueryParam(value = "retourId") String retourId) {

        List<RetourDetailsDTO> data = retourFournisseurService.loadDetailRetourFournisseur(retourId);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @POST
    @Path("new")
    public Response create(RetourFournisseurDTO params, @HeaderParam("X-Client-Ref") String clientRef) {
        // demandes des applications mobiles (3) : preparation reservee au menu « Retours fournisseur »
        Response refusDroit = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS",
                "P_VALIDER_RETOUR_FRS");
        if (refusDroit != null) {
            return refusDroit;
        }
        /* retour du 10/12 : les saisies sans activite depuis 24 h ne restent pas en base (transaction a part) */
        retourAttente.retirerSaisiesAnciennes();
        try {
            return creer(params, clientRef);
        } catch (RefusMetier e) {
            // produit absent du BL, quantite ou stock insuffisants : message lisible, rien d'enregistre
            return Response.ok().entity(ResultFactory.getFailResult(e.getMessage())).build();
        }
    }

    private Response creer(RetourFournisseurDTO params, String clientRef) {

        RetourFournisseurDTO data;
        if (MobileClientRefService.normaliser(clientRef) == null) {
            data = retourFournisseurService.createRetour(params);
        } else {
            // H4 (Prestige Mobile) : meme cle = meme retour ; la creation n'est jamais refaite.
            String[] refus = new String[1];
            data = mobileClientRefService.executer(clientRef, MobileClientRefService.TYPE_RETOUR_FOURNISSEUR,
                    () -> retourFournisseurService.createRetour(params),
                    d -> d.getLgRETOURFRSID() == null ? null
                            : new MobileClientRefService.Cree(d.getLgRETOURFRSID(), d.getStrREFRETOURFRS(), null),
                    e -> mobileClientRefService.retour(e.entityId), msg -> {
                        refus[0] = msg;
                        return null;
                    });
            if (data == null && refus[0] != null) {
                return Response.ok().entity(ResultFactory.getFailResult(refus[0])).build();
            }
        }
        if (data != null) {
            return Response.ok().entity(ResultFactory.getSuccessResult(data, 1)).build();
        }
        return Response.ok()
                .entity(ResultFactory.getFailResult("L'opération a échoué . Veuillez vérifier la quantité à retourner"))
                .build();
    }

    @POST
    @Path("add-item")
    public Response addItem(RetourDetailsDTO params, @HeaderParam("X-Client-Ref") String clientRef) {
        // demandes des applications mobiles (3) : preparation reservee au menu « Retours fournisseur »
        Response refusDroit = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS",
                "P_VALIDER_RETOUR_FRS");
        if (refusDroit != null) {
            return refusDroit;
        }

        org.json.JSONObject etatLignes = retourAttente.controlerLignes(params.getLgRETOURFRSID(), null);
        if (etatLignes != null) {
            return repondre(etatLignes);
        }
        /* D17 : la meme cle d'evenement (X-Client-Ref ou clientEventId) n'ajoute la ligne qu'une fois */
        String cle = org.apache.commons.lang3.StringUtils.defaultIfBlank(clientRef, params.getClientEventId());
        if (MobileClientRefService.normaliser(cle) == null) {
            return ajouterLigne(params);
        }
        String[] refus = new String[1];
        RetourDetailsDTO data;
        try {
            data = mobileClientRefService.executer(cle, "RETOUR_ITEM", () -> retourFournisseurService.addItem(params),
                    d -> d == null ? null : new MobileClientRefService.Cree(d.getLgRETOURFRSDETAIL(), null, null),
                    e -> retourFournisseurService.loadDetailRetourFournisseur(params.getLgRETOURFRSID()).stream()
                            .filter(x -> e.entityId.equals(x.getLgRETOURFRSDETAIL())).findFirst().orElse(null),
                    msg -> {
                        refus[0] = msg;
                        return null;
                    });
        } catch (RefusMetier e) {
            // refus metier (lot non recu, quantite, stock) : rien d'enregistre, la cle reste libre
            return Response.ok().entity(ResultFactory.getFailResult(e.getMessage())).build();
        }
        if (data != null) {
            return Response.ok().entity(ResultFactory.getSuccessResult(data, 1)).build();
        }
        return Response.ok().entity(ResultFactory.getFailResult(
                refus[0] != null ? refus[0] : "L'opération a échoué . Veuillez vérifier la quantité à retourner"))
                .build();
    }

    private Response ajouterLigne(RetourDetailsDTO params) {
        RetourDetailsDTO data;
        try {
            data = retourFournisseurService.addItem(params);
        } catch (RefusMetier e) {
            return Response.ok().entity(ResultFactory.getFailResult(e.getMessage())).build();
        }
        if (data != null) {
            return Response.ok().entity(ResultFactory.getSuccessResult(data, 1)).build();
        }
        return Response.ok()
                .entity(ResultFactory.getFailResult("L'opération a échoué . Veuillez vérifier la quantité à retourner"))
                .build();
    }

    @POST
    @Path("update-item")
    public Response updateItem(RetourDetailsDTO params) {
        // demandes des applications mobiles (3) : preparation reservee au menu « Retours fournisseur »
        Response refusDroit = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS",
                "P_VALIDER_RETOUR_FRS");
        if (refusDroit != null) {
            return refusDroit;
        }

        org.json.JSONObject etatLignes = retourAttente.controlerLignes(null, params.getLgRETOURFRSDETAIL());
        if (etatLignes != null) {
            return repondre(etatLignes);
        }
        RetourDetailsDTO data;
        try {
            data = retourFournisseurService.updateItem(params);
        } catch (RefusMetier e) {
            return Response.ok().entity(ResultFactory.getFailResult(e.getMessage())).build();
        }
        if (data != null) {
            return Response.ok().entity(ResultFactory.getSuccessResult(data, 1)).build();
        }
        return Response.ok()
                .entity(ResultFactory.getFailResult("L'opération a échoué . Veuillez vérifier la quantité à retourner"))
                .build();
    }

    @DELETE
    @Path("remove-item/{id}")
    public Response removeItem(@PathParam("id") String id) {
        // demandes des applications mobiles (3) : preparation reservee au menu « Retours fournisseur »
        Response refusDroit = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS",
                "P_VALIDER_RETOUR_FRS");
        if (refusDroit != null) {
            return refusDroit;
        }

        org.json.JSONObject etatLignes = retourAttente.controlerLignes(null, id);
        if (etatLignes != null) {
            return repondre(etatLignes);
        }
        retourFournisseurService.removeItem(id);
        return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();

    }

    @PUT
    @Path("full-bl/{id}")
    public Response returnFullBonLivraison(@PathParam("id") String id, RetourDetailsDTO params)
            throws CloneNotSupportedException {
        /*
         * retours du 13/10 (point 1) : le retour du bon complet sort aussitot du stock : reserve au droit de validation
         */
        if (!peutValider()) {
            return Response.ok().entity(ResultFactory.getFailResult(
                    "Vous n'avez pas le droit de valider un retour : saisissez-le ligne par ligne pour le mettre en attente"))
                    .build();
        }
        try {
            retourFournisseurService.returnFullBonLivraison(id, params == null ? null : params.getLgMOTIFRETOUR());
        } catch (RefusMetier e) {
            return Response.ok().entity(ResultFactory.getFailResult(e.getMessage())).build();
        }

        return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();
    }

    @POST
    @Path("update-item-response")
    public Response updateQuantiteReponse(UpdateRetourItemDTO retourItem) throws CloneNotSupportedException {
        // demandes des applications mobiles (3) : preparation reservee au menu « Retours fournisseur »
        Response refusDroit = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS",
                "P_VALIDER_RETOUR_FRS");
        if (refusDroit != null) {
            return refusDroit;
        }

        try {
            retourFournisseurService.updateQuantiteReponse(retourItem);
        } catch (RefusMetier e) {
            return Response.ok().entity(ResultFactory.getFailResult(e.getMessage())).build();
        }

        return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();
    }

    @POST
    @Path("finaliser-retour-response")
    public Response finaliserRetourFournisseur(UpdateRetourDTO updateRetourDTO) throws CloneNotSupportedException {
        // demandes des applications mobiles (3) : preparation reservee au menu « Retours fournisseur »
        Response refusDroit = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS",
                "P_VALIDER_RETOUR_FRS");
        if (refusDroit != null) {
            return refusDroit;
        }

        try {
            retourFournisseurService.finaliserRetourFournisseur(updateRetourDTO);
        } catch (RefusMetier e) {
            return Response.ok().entity(ResultFactory.getFailResult(e.getMessage())).build();
        }

        return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();
    }

    @javax.ejb.EJB
    private rest.service.impl.ReceptionMobileService receptionMobile;

    @EJB
    private rest.service.impl.retour.RetourSaisieService retourSaisie;

    /** Fenetre du retour (28/12) : un retour (id), ou un BL pour un nouveau retour (blId), avec produits et motifs. */
    @GET
    @Path("saisie")
    public Response lireSaisie(@QueryParam("id") String id, @QueryParam("blId") String blId) {
        Response refus = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS", "P_VALIDER_RETOUR_FRS");
        if (refus != null) {
            return refus;
        }
        try {
            return repondre(retourSaisie.lire(id, blId, utilisateur(), peutValider()));
        } catch (RefusMetier e) {
            return repondre(new org.json.JSONObject().put("success", false).put("msg", e.getMessage()));
        }
    }

    /** Fenetre du retour (28/12) : choix du BL, par une partie de son numero ou du grossiste. */
    @GET
    @Path("saisie/bons")
    public Response bonsSaisie(@QueryParam("query") String query) {
        Response refus = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS", "P_VALIDER_RETOUR_FRS");
        return refus != null ? refus : repondre(retourSaisie.bons(query));
    }

    /** Fenetre du retour (28/12) : tout le retour enregistre en une fois, tout ou rien ; rien ne sort du stock. */
    @POST
    @Path("saisie")
    public Response enregistrerSaisie(String corps) {
        Response refus = Droits.refus(servletRequest, "Retours fournisseur", "P_SM_RETOUR_FRS", "P_VALIDER_RETOUR_FRS");
        if (refus != null) {
            return refus;
        }
        try {
            org.json.JSONObject c = new org.json.JSONObject(corps == null ? "" : corps);
            if (c.optString("id", "").isEmpty()) {
                retourAttente.retirerSaisiesAnciennes();
            }
            return repondre(retourSaisie.enregistrer(c, utilisateur(), peutValider()));
        } catch (RefusMetier e) {
            return repondre(new org.json.JSONObject().put("success", false).put("msg", e.getMessage()));
        } catch (org.json.JSONException e) {
            return repondre(new org.json.JSONObject().put("status", 400).put("success", false).put("msg",
                    "Demande illisible : rien n'a été enregistré."));
        }
    }

    /** D15 : retours encore en preparation, sur un BL ou d'un utilisateur. */
    @GET
    @Path("en-preparation")
    public Response enPreparation(@QueryParam("blId") String blId, @QueryParam("utilisateur") String utilisateur) {
        if (Droits.utilisateur(servletRequest) == null) {
            return ReceptionMobileRessource.sansSession();
        }
        /* retour du 10/12 : une saisie sans activite depuis 24 h ne se reprend plus ; elle est retiree */
        retourAttente.retirerSaisiesAnciennes();
        return ReceptionMobileRessource.repondre(receptionMobile.retoursEnPreparation(blId, utilisateur));
    }

}
