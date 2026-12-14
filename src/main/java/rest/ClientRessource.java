/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import bll.configManagement.clientManagement;
import commonTasks.dto.AyantDroitDTO;
import commonTasks.dto.ClientDTO;
import commonTasks.dto.ClientLambdaDTO;
import commonTasks.dto.TiersPayantDTO;
import commonTasks.dto.TiersPayantParams;
import dal.TClient;
import dal.TCompteClient;
import dal.TPrivilege;
import dal.TUser;
import dal.dataManager;
import java.io.IOException;
import java.util.Date;
import java.util.List;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.FormParam;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.ClientConsommationService;
import rest.service.ClientService;
import toolkits.parameters.commonparameter;
import util.CommonUtils;
import util.Constant;
import util.DateConverter;

/**
 *
 * @author Kobena
 */
@Path("v1/client")
@Produces("application/json")
@Consumes("application/json")
public class ClientRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private rest.service.RappelHabitudeService rappelHabitudeService;
    @EJB
    private ClientService clientService;
    @EJB
    private ExportExcelUtilService exportExcelUtilService;
    @EJB
    private ClientConsommationService clientConsommationService;

    @GET
    @Path("consommation")
    public Response consommation(@QueryParam(value = "clientId") String clientId,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "query") String query, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = clientConsommationService.consommation(clientId, dtStart, dtEnd, query, start, limit);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Criteres du suivi de consommation (point 2) lus sur la requete : les anciens parametres plus medicament /
     * familleId, nbAchatsOp + nbAchats, montantOp + montant, frequenceOp + frequence.
     */
    private rest.service.dto.ConsoFiltres filtresConso(String dtStart, String dtEnd, String query, String habitude,
            String typeClient, String sortBy) {
        HttpServletRequest r = servletRequest;
        return new rest.service.dto.ConsoFiltres().dtStart(dtStart).dtEnd(dtEnd).query(query).habitude(habitude)
                .typeClient(typeClient).sortBy(sortBy).medicament(r.getParameter("medicament"))
                .familleId(r.getParameter("familleId"))
                .nbAchats(r.getParameter("nbAchatsOp"), r.getParameter("nbAchats"))
                .montant(r.getParameter("montantOp"), r.getParameter("montant"))
                .frequence(r.getParameter("frequenceOp"), r.getParameter("frequence"));
    }

    @GET
    @Path("consommation/globale")
    public Response consommationGlobale(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "query") String query,
            @QueryParam(value = "habitude") String habitude, @QueryParam(value = "typeClient") String typeClient,
            @QueryParam(value = "sortBy") String sortBy, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = clientConsommationService
                .fetchClients(filtresConso(dtStart, dtEnd, query, habitude, typeClient, sortBy), start, limit);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("consommation/globale/csv")
    @Produces("text/csv")
    public Response consommationGlobaleCsv(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "query") String query,
            @QueryParam(value = "habitude") String habitude, @QueryParam(value = "typeClient") String typeClient,
            @QueryParam(value = "sortBy") String sortBy) throws Exception {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        byte[] data = clientConsommationService
                .exportClientsCsv(filtresConso(dtStart, dtEnd, query, habitude, typeClient, sortBy));
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"suivi_conso_clients.csv\"")
                .build();
    }

    @GET
    @Path("consommation/globale/excel")
    @Produces("application/vnd.ms-excel")
    public Response consommationGlobaleExcel(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "query") String query,
            @QueryParam(value = "habitude") String habitude, @QueryParam(value = "typeClient") String typeClient,
            @QueryParam(value = "sortBy") String sortBy) throws Exception {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        byte[] data = clientConsommationService
                .exportClientsExcel(filtresConso(dtStart, dtEnd, query, habitude, typeClient, sortBy));
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"suivi_conso_clients.xls\"")
                .build();
    }

    @GET
    @Path("consommation/globale/pdf")
    public Response consommationGlobalePdf(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "query") String query,
            @QueryParam(value = "habitude") String habitude, @QueryParam(value = "typeClient") String typeClient,
            @QueryParam(value = "sortBy") String sortBy) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        String file = clientConsommationService.printClients(tu,
                filtresConso(dtStart, dtEnd, query, habitude, typeClient, sortBy));
        return Response.status(Response.Status.FOUND)
                .location(java.net.URI.create(servletRequest.getContextPath() + file)).build();
    }

    /** Plan du 14/12, point 8 : interdiction de servir le client (interrupteur de la fiche) : lecture. */
    @GET
    @Path("{clientId}/interdiction")
    public Response lireInterdiction(@PathParam("clientId") String clientId) {
        HttpSession hs = servletRequest.getSession();
        if (hs.getAttribute(Constant.AIRTIME_USER) == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(clientService.lireInterdiction(clientId).toString()).build();
    }

    /** Plan du 14/12, point 8 : interdiction de servir le client : enregistrement (valeur = true / false). */
    @POST
    @Path("{clientId}/interdiction")
    public Response enregistrerInterdiction(@PathParam("clientId") String clientId,
            @QueryParam("valeur") String valeur) {
        HttpSession hs = servletRequest.getSession();
        if (hs.getAttribute(Constant.AIRTIME_USER) == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        /* valeur absente ou inconnue : refusee (avant : lue comme « non », ce qui levait l'interdiction) */
        String v = valeur == null ? "" : valeur.trim();
        if (!("true".equalsIgnoreCase(v) || "1".equals(v) || "false".equalsIgnoreCase(v) || "0".equals(v))) {
            return Response.ok().entity(ResultFactory.getFailResult("Valeur attendue : true ou false")).build();
        }
        boolean interdit = "true".equalsIgnoreCase(v) || "1".equals(v);
        return Response.ok().entity(clientService.enregistrerInterdiction(clientId, interdit).toString()).build();
    }

    /** Consentement SMS / WhatsApp de la fiche client (point 2) : lecture. */
    @GET
    @Path("{clientId}/consentement")
    public Response lireConsentement(@PathParam("clientId") String clientId) {
        HttpSession hs = servletRequest.getSession();
        if (hs.getAttribute(Constant.AIRTIME_USER) == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject r = clientService.lireConsentement(clientId);
        if (r.optBoolean("success", false)) {
            /* Plan d'octobre (4.1) : citer les medicaments dans les messages (coche par defaut). */
            r.put("msgMedicaments", rappelHabitudeService.citerMedicaments(clientId));
            /* Plan d'octobre (4.2) : consentement WhatsApp, separe du SMS (null = jamais renseigne). */
            Boolean wa = rappelHabitudeService.consentementWhatsApp(clientId);
            r.put("consentWhatsapp", wa == null ? JSONObject.NULL : wa);
        }
        return Response.ok().entity(r.toString()).build();
    }

    /** Consentement SMS / WhatsApp de la fiche client (point 2) : enregistrement (valeur = true / false). */
    @POST
    @Path("{clientId}/consentement")
    public Response enregistrerConsentement(@PathParam("clientId") String clientId, @QueryParam("valeur") String valeur,
            @QueryParam("medicaments") String medicaments) {
        HttpSession hs = servletRequest.getSession();
        if (hs.getAttribute(Constant.AIRTIME_USER) == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Boolean consent = valeur == null || valeur.isBlank() ? null
                : ("true".equalsIgnoreCase(valeur.trim()) || "1".equals(valeur.trim()));
        return Response.ok().entity(clientService.enregistrerConsentement(clientId, consent).toString()).build();
    }

    /**
     * Plan d'octobre (4.1) : « Afficher les médicaments dans les messages » de la fiche client (coche par defaut ;
     * decoche, les rappels restent neutres). Enregistrement (valeur = true / false).
     */
    /**
     * Plan d'octobre (4.2) : consentement WhatsApp de la fiche client (valeur = true / false, vide = non renseigne).
     */
    @POST
    @Path("{clientId}/consentement-whatsapp")
    public Response enregistrerConsentementWhatsApp(@PathParam("clientId") String clientId,
            @QueryParam("valeur") String valeur) {
        HttpSession hs = servletRequest.getSession();
        if (hs.getAttribute(Constant.AIRTIME_USER) == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Boolean consent = valeur == null || valeur.isBlank() ? null
                : ("true".equalsIgnoreCase(valeur.trim()) || "1".equals(valeur.trim()));
        rappelHabitudeService.enregistrerConsentementWhatsApp(clientId, consent);
        return Response.ok().entity(new JSONObject().put("success", true)
                .put("consentWhatsapp", consent == null ? JSONObject.NULL : consent).toString()).build();
    }

    @POST
    @Path("{clientId}/medicaments-messages")
    public Response enregistrerMedicamentsMessages(@PathParam("clientId") String clientId,
            @QueryParam("valeur") String valeur) {
        HttpSession hs = servletRequest.getSession();
        if (hs.getAttribute(Constant.AIRTIME_USER) == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        if (valeur == null || valeur.isBlank()) {
            return Response.ok().entity(new JSONObject().put("success", false).put("msg", "Valeur absente").toString())
                    .build();
        }
        boolean citer = "true".equalsIgnoreCase(valeur.trim()) || "1".equals(valeur.trim());
        rappelHabitudeService.enregistrerCiterMedicaments(clientId, citer);
        return Response.ok().entity(new JSONObject().put("success", true).put("msgMedicaments", citer).toString())
                .build();
    }

    /** Export Excel de la consommation par medicament d'un client (memes filtres que la grille). */
    @GET
    @Path("consommation/excel")
    @Produces("application/vnd.ms-excel")
    public Response consommationExcel(@QueryParam(value = "clientId") String clientId,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "query") String query) throws Exception {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        byte[] data = clientConsommationService.exportConsommationExcel(clientId, dtStart, dtEnd, query);
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"conso_par_medicament.xls\"")
                .build();
    }

    /** Inventaire des produits de la consommation affichee (INVENTAIRE PRODUITS CONSO CLIENTS + horodatage). */
    @POST
    @Path("consommation/inventaire")
    public Response consommationInventaire(@QueryParam(value = "clientId") String clientId,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "query") String query) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(
                clientConsommationService.createInventaireConsommation(clientId, dtStart, dtEnd, query).toString())
                .build();
    }

    @GET
    @Path("consommation/pdf")
    public Response consommationClientPdf(@QueryParam(value = "clientId") String clientId,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        String file = clientConsommationService.printClient(tu, clientId, dtStart, dtEnd);
        return Response.status(Response.Status.FOUND)
                .location(java.net.URI.create(servletRequest.getContextPath() + file)).build();
    }

    @GET
    @Path("lambda")
    public Response getUsers(@QueryParam(value = "query") String query, @QueryParam(value = "mode") String mode) {
        List<ClientLambdaDTO> data = clientService.findClientLambda(query, mode);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("delayed")
    public Response clientDifferes(@QueryParam(value = "query") String query) {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        List<ClientDTO> data = clientService.clientDifferes(query, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("differes")
    public Response differes(@QueryParam(value = "query") String query) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        List<ClientDTO> data = clientService.clientDiffere(query, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @POST
    @Path("add/lambda")
    public Response add(ClientLambdaDTO clientLambda) {
        /* Controle de saisie (07/10) : nom vide, texte trop long ou type inconnu refuses avec un message. */
        Majuscules.appliquer(clientLambda); // retours du 10/10
        String refus = clientService.controleClientRapide(clientLambda);
        if (refus != null) {
            return Response.ok().entity(ResultFactory.getFailResult(refus)).build();
        }
        TClient tc = clientService.createClient(clientLambda);
        if (tc == null) {
            return Response.ok().entity(ResultFactory.getFailResult("Le client n'a pas pu être créé.")).build();
        }
        return Response.ok().entity(ResultFactory.getSuccessResult(new ClientLambdaDTO(tc), 1)).build();
    }

    @PUT
    @Path("add/venteclientinfos/{id}")
    public Response updateVenteInfosClient(@PathParam("id") String id, ClientLambdaDTO clientLambda) {

        JSONObject json = clientService.createClient(clientLambda, id);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("all")
    public Response findAllClients(@QueryParam(value = "query") String query,
            @QueryParam(value = "typeClientId") String typeClientId, @QueryParam(value = "mode") String mode) {
        List<ClientDTO> data = clientService.findClientAssurance(query, typeClientId, mode);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("list")
    public Response fetchClients(@QueryParam(value = "query") String query,
            @QueryParam(value = "typeClientId") String typeClientId, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limi) {
        JSONObject data = clientService.fetchClients(query, typeClientId, start, limi);
        return Response.ok().entity(data.toString()).build();
    }

    @GET
    @Path("bytype/{type}")
    public Response findAllClients(@QueryParam(value = "query") String query, @PathParam("type") String id,
            @QueryParam(value = "mode") String mode, String typeClientId) {
        List<ClientDTO> data = clientService.findClientAssurance(query, typeClientId, mode);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("tiers-payants")
    public Response findAllTiersPayants(@QueryParam(value = "typetierspayant") String typeTierpayant,
            @QueryParam(value = "query") String query, @QueryParam(value = "carnetDepot") Boolean carnetDepot,
            @QueryParam(value = "groupe") String groupe) {
        // carnetDepot absent : tous, comme toujours. La facturation ordinaire envoie « false », le
        // menu du carnet depot « true » (retour du 08/09).
        List<TiersPayantDTO> data = clientService.findTiersPayants(query, typeTierpayant, carnetDepot,
                rest.service.facture.FiltreGroupe.lire(groupe));
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("tiers-payants/carnet")
    public Response findAllTiersPayantsCarnet(@QueryParam(value = "query") String query) {
        List<TiersPayantDTO> data = clientService.findTiersPayants(query, "2");
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("tiers-payants/assurance")
    public Response findAllTiersPayantsassurance(@QueryParam(value = "query") String query) {
        List<TiersPayantDTO> data = clientService.findTiersPayants(query, "1");
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("tiers-payants-associes-include")
    public Response findAllTiersPayantsByClientId(@QueryParam(value = "clientId") String clientId) {
        List<TiersPayantParams> data = clientService.findTiersPayantByClientId(clientId);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("tiers-payants-associes")
    public Response findTiersPayantByClientIdExcludeRo(@QueryParam(value = "clientId") String clientId) {
        List<TiersPayantParams> data = clientService.findTiersPayantByClientIdExcludeRo(clientId);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @POST
    @Path("add/carnet")
    public Response addclientCarnet(ClientDTO client) throws JSONException {

        JSONObject json = clientService.updateCreateClientCarnet(Majuscules.appliquer(client));
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("add/assurance")
    public Response addclientAssurance(ClientDTO client) throws JSONException {

        JSONObject json = clientService.updateOrCreateClientAssurance(Majuscules.appliquer(client));
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("ayant-droits")
    public Response ayantDroits(@QueryParam(value = "query") String query,
            @QueryParam(value = "clientId") String clientId) {
        List<AyantDroitDTO> data = clientService.findAyantDroitByClientId(clientId, query);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @POST
    @Path("ayant-droits/{id}")
    public Response addAyantDroits(@PathParam("id") String id, AyantDroitDTO ayantDroitDTO) throws JSONException {
        ayantDroitDTO.setLgCLIENTID(id);
        JSONObject json = clientService.addAyantDroitToClient(Majuscules.appliquer(ayantDroitDTO));
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("client-assurance/{id}/{venteId}")
    public Response findClientById(@PathParam("id") String id, @PathParam("venteId") String venteId)
            throws JSONException {
        JSONObject json = clientService.findClientAssuranceById(id, venteId);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("tiers-payants/{id}")
    public Response findTiersPayants(@PathParam("id") String typeTierpayant,
            @QueryParam(value = "query") String query) {
        List<TiersPayantDTO> data = clientService.findTiersPayants(query, typeTierpayant);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @GET
    @Path("tierspayantsbytype/{type}")
    public Response findByType(@PathParam("type") String type, @QueryParam(value = "query") String query) {
        List<TiersPayantDTO> data = clientService.findTiersPayants(query, type);
        return Response.ok().entity(ResultFactory.getSuccessResult(data, data.size())).build();
    }

    @POST
    @Path("add-tierspayant/{clientId}/{typetierspayantId}/{taux}")
    public Response addNewTiersPayantToClient(TiersPayantDTO tiersPayantDTO, @PathParam("clientId") String clientId,
            @PathParam("typetierspayantId") String typeTiersPayantId, @PathParam("taux") int taux)
            throws JSONException {

        JSONObject json = clientService.addNewTiersPayantToClient(Majuscules.appliquer(tiersPayantDTO), clientId,
                typeTiersPayantId, taux);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("update-infos-client/{clientId}")
    public Response updateClientInfos(ClientDTO clientDTO, @PathParam("clientId") String clientId)
            throws JSONException {

        JSONObject json = clientService.updateClientInfos(Majuscules.appliquer(clientDTO), clientId);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("update-infos-ayantdroit/{ayantDroitId}")
    public Response updateAyantDroitInfos(AyantDroitDTO ayantDroitDTO, @PathParam("ayantDroitId") String ayantDroitId)
            throws JSONException {

        ayantDroitDTO.setLgAYANTSDROITSID(ayantDroitId);
        JSONObject json = clientService.updateAyantDroitInfos(Majuscules.appliquer(ayantDroitDTO));
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("ventes-tierspayant")
    public Response ventesTiersPayants(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "tiersPayantId") String tiersPayantId, @QueryParam(value = "groupeId") String groupeId,
            @QueryParam(value = "typeTp") String typeTp, @QueryParam(value = "query") String query) {
        JSONObject json = clientService.ventesTiersPayants(query, dtStart, dtEnd, tiersPayantId, groupeId, typeTp,
                start, limit);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("export-vente-excel")
    @Produces(MediaType.APPLICATION_OCTET_STREAM)
    public Response exportToExecel(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "tiersPayantId") String tiersPayantId, @QueryParam(value = "groupeId") String groupeId,
            @QueryParam(value = "typeTp") String typeTp, @QueryParam(value = "query") String query,
            @QueryParam(value = "isGroupe") boolean isGroupe) throws IOException {

        return this.exportExcelUtilService.exportToExecel(
                clientService.generate(isGroupe, query, dtStart, dtEnd, tiersPayantId, groupeId, typeTp),
                "bordereaux_");
        /*
         * StreamingOutput output = (OutputStream out) -> { try {
         *
         * out.write(clientService.generate(isGroupe, query, dtStart, dtEnd, tiersPayantId, groupeId, typeTp));
         * out.flush();
         *
         * } catch (IOException ex) { throw new WebApplicationException("File Not Found !!"); } }; String filename =
         * "bordereaux_" + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd_MM_yyyy_H_mm_ss")) + ".xls";
         * return Response.ok(output, MediaType.APPLICATION_OCTET_STREAM) .header("content-disposition",
         * "attachment; filename = " + filename).build(); }
         */
    }

    // =============================================================================================
    // Ecran Gestion des Clients (remplace webservices/configmanagement/client/ws_data.jsp et
    // ws_transaction.jsp). La CONSULTATION passe par une requete groupee par page ; la CREATION,
    // la MODIFICATION et la DESACTIVATION deleguent aux MEMES methodes metier bll.clientManagement
    // que la JSP historique (createClient / update2 / enableOrDisableClient) : memes regles, memes
    // messages, zero changement de comportement.
    // =============================================================================================

    private static final Logger LOG_GESTION = Logger.getLogger(ClientRessource.class.getName());
    /** Valeurs par defaut historiques de ws_transaction.jsp. */
    private static final String CATEGORIE_AYANT_DROIT_DEFAUT = "555146116095894790";
    private static final String RISQUE_DEFAUT = "55181642844215217016";

    private TUser utilisateurSession() {
        return (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
    }

    @SuppressWarnings("unchecked")
    private List<TPrivilege> privilegesSession() {
        return (List<TPrivilege>) servletRequest.getSession().getAttribute(commonparameter.USER_LIST_PRIVILEGE);
    }

    private Response reponseDeconnecte() {
        return Response.ok().entity(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                .put("errors", Constant.DECONNECTED_MESSAGE).put("total", 0).toString()).build();
    }

    private Response reponseTransaction(String success, String errors) {
        return Response.ok().entity(new JSONObject().put("success", success)
                .put("errors", org.apache.commons.lang3.StringUtils.defaultString(errors)).put("total_differe", 0)
                .put("isCustSolvable", 0).put("results", new org.json.JSONArray().put(new JSONObject())).toString())
                .build();
    }

    /**
     * Import de clients standards : analyse du fichier, puis controle, puis ecriture - trois etapes distinctes.
     *
     * <p>
     * L'import historique lisait les colonnes par leur position, figee dans le code, sans aucun controle. Ici
     * l'operateur DESIGNE la colonne du nom, des prenoms et du telephone, chaque ligne est jugee separement, et le
     * rapport est connu avant toute ecriture. Les reponses sont servies en text/html : l'envoi de fichier ExtJS passe
     * par une iframe cachee, qui n'accepte pas application/json.
     * </p>
     */
    /**
     * Dit si l'operateur connecte peut importer des clients. L'ecran s'en sert pour n'afficher le bouton qu'aux profils
     * concernes ; le controle qui compte est celui des trois services d'import, qui le refont chacun.
     */
    @GET
    @Path("import/autorise")
    public Response importAutorise() {
        if (utilisateurSession() == null) {
            return reponseDeconnecte();
        }
        boolean autorise = CommonUtils.hasAuthorityByName(privilegesSession(), DateConverter.P_IMPORT_CLIENTS);
        return Response.ok().entity(new JSONObject().put("authorize", autorise).toString()).build();
    }

    /**
     * Etape 1 : lecture du fichier. Il n'est envoye QU'ICI, et garde quelques minutes sous un jeton que les deux etapes
     * suivantes reprennent - le navigateur vide le champ fichier apres chaque envoi, le faire rechoisir a chaque etape
     * serait absurde. La reponse est servie en text/html : l'envoi de fichier ExtJS passe par une iframe cachee, qui
     * n'accepte pas application/json.
     */
    @POST
    @Path("import/analyse")
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    @Produces(MediaType.TEXT_HTML)
    public Response importAnalyse() {
        TUser sessionUser = utilisateurSession();
        Response refus = refusImport(sessionUser);
        if (refus != null) {
            return refus;
        }
        try {
            org.apache.commons.fileupload.servlet.ServletFileUpload upload = new org.apache.commons.fileupload.servlet.ServletFileUpload(
                    new org.apache.commons.fileupload.disk.DiskFileItemFactory());
            java.util.List<org.apache.commons.fileupload.FileItem> items = upload.parseRequest(servletRequest);
            String nomFichier = null;
            byte[] contenu = null;
            java.util.Map<String, String> champs = new java.util.HashMap<>();
            for (org.apache.commons.fileupload.FileItem item : items) {
                if (item.isFormField()) {
                    champs.put(item.getFieldName(), item.getString("UTF-8"));
                } else if (contenu == null) {
                    nomFichier = item.getName();
                    contenu = item.get();
                }
            }
            if (contenu == null || contenu.length == 0) {
                return Response.ok()
                        .entity(new JSONObject().put("success", false).put("message", "Aucun fichier reçu.").toString())
                        .build();
            }
            return Response.ok().entity(
                    clientService.importerClients(sessionUser, nomFichier, contenu, champs, null, false).toString())
                    .build();
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "import de clients : analyse", e);
            return Response.ok()
                    .entity(new JSONObject().put("success", false)
                            .put("message", "Lecture du fichier impossible. Formats acceptés : CSV, TXT, XLS ou XLSX.")
                            .toString())
                    .build();
        }
    }

    /** Etape 2 : controle ligne a ligne, sans aucune ecriture. */
    @POST
    @Path("import/controle")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response importControle(@FormParam("jeton") String jeton, @FormParam("colonneNom") String colonneNom,
            @FormParam("colonnePrenoms") String colonnePrenoms, @FormParam("colonneTelephone") String colonneTelephone,
            @FormParam("entete") String entete) {
        return etapeImport(jeton, colonneNom, colonnePrenoms, colonneTelephone, entete, Boolean.FALSE);
    }

    /** Etape 3 : ecriture des seules lignes retenues. */
    @POST
    @Path("import/executer")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response importExecuter(@FormParam("jeton") String jeton, @FormParam("colonneNom") String colonneNom,
            @FormParam("colonnePrenoms") String colonnePrenoms, @FormParam("colonneTelephone") String colonneTelephone,
            @FormParam("entete") String entete) {
        return etapeImport(jeton, colonneNom, colonnePrenoms, colonneTelephone, entete, Boolean.TRUE);
    }

    private Response etapeImport(String jeton, String colonneNom, String colonnePrenoms, String colonneTelephone,
            String entete, Boolean ecrire) {
        TUser sessionUser = utilisateurSession();
        Response refus = refusImport(sessionUser);
        if (refus != null) {
            return refus;
        }
        java.util.Map<String, String> champs = new java.util.HashMap<>();
        champs.put("jeton", org.apache.commons.lang3.StringUtils.trimToEmpty(jeton));
        champs.put("colonneNom", org.apache.commons.lang3.StringUtils.trimToEmpty(colonneNom));
        champs.put("colonnePrenoms", org.apache.commons.lang3.StringUtils.trimToEmpty(colonnePrenoms));
        champs.put("colonneTelephone", org.apache.commons.lang3.StringUtils.trimToEmpty(colonneTelephone));
        champs.put("entete", org.apache.commons.lang3.StringUtils.trimToEmpty(entete));
        return Response.ok()
                .entity(clientService.importerClients(sessionUser, null, new byte[0], champs, ecrire, true).toString())
                .build();
    }

    /**
     * Le privilege est verifie a CHAQUE etape, et pas seulement a l'affichage du bouton : masquer un bouton n'est pas
     * un controle d'acces.
     */
    private Response refusImport(TUser sessionUser) {
        if (sessionUser == null) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        if (!CommonUtils.hasAuthorityByName(privilegesSession(), DateConverter.P_IMPORT_CLIENTS)) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("message", "Votre profil ne permet pas d'importer des clients.").toString()).build();
        }
        return null;
    }

    @GET
    @Path("gestion")
    public Response listeGestion(@QueryParam("search_value") String searchValue, @QueryParam("query") String query,
            @QueryParam("lg_TYPE_CLIENT_ID") String typeClientId,
            @DefaultValue("true") @QueryParam("actifs") boolean actifs,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit,
            @QueryParam("mode") String mode) {
        TUser user = utilisateurSession();
        if (user == null) {
            return reponseDeconnecte();
        }
        String search = (searchValue != null && !searchValue.isEmpty()) ? searchValue : query;
        List<TPrivilege> privileges = privilegesSession();
        boolean btnDelete = CommonUtils.hasAuthorityById(privileges, DateConverter.ACTIONDELETE);
        boolean btnDesactiver = CommonUtils.hasAuthorityByName(privileges, DateConverter.P_BTN_DESACTIVER_CLIENT);
        return Response.ok().entity(clientService
                .listClients(search, typeClientId, actifs, btnDelete, btnDesactiver, start, limit, mode).toString())
                .build();
    }

    /**
     * Creation d'un client standard : nom, prenoms et numero de telephone, rien d'autre. Le formulaire complet
     * (assurance, carnet, ayants droit...) reste disponible par ailleurs et n'est pas modifie.
     *
     * <p>
     * Le numero est normalise au format local a dix chiffres avant enregistrement, et il est UNIQUE parmi les clients
     * standards : un numero deja porte est refuse en nommant le client qui le detient, de sorte que l'operateur
     * retrouve la fiche existante au lieu d'en creer une seconde.
     * </p>
     */
    /**
     * Date de naissance saisie (aaaa-mm-jj), facultative : null si vide ; refusee si illisible, future ou avant 1900.
     */
    static java.util.Date dateNaissanceSaisie(String valeur) {
        String v = org.apache.commons.lang3.StringUtils.trimToEmpty(valeur);
        if (v.isEmpty()) {
            return null;
        }
        java.time.LocalDate d;
        try {
            d = java.time.LocalDate.parse(v);
        } catch (java.time.format.DateTimeParseException e) {
            throw new IllegalArgumentException("Date de naissance illisible : jj/mm/aaaa attendu.");
        }
        if (d.isAfter(java.time.LocalDate.now())) {
            throw new IllegalArgumentException("La date de naissance ne peut pas être dans le futur.");
        }
        if (d.getYear() < 1900) {
            throw new IllegalArgumentException("Date de naissance improbable.");
        }
        return java.sql.Date.valueOf(d);
    }

    @POST
    @Path("gestion/create-standard")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response creerClientStandard(@FormParam("str_FIRST_NAME") String nom,
            @FormParam("str_LAST_NAME") String prenoms, @FormParam("str_TELEPHONE") String telephone,
            @FormParam("dt_NAISSANCE") String naissance, @FormParam("str_SEXE") String sexe) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        /* retours du 13/10 (point 14) : date de naissance et sexe facultatifs, controles ici aussi */
        java.util.Date dateNaissance;
        String sexeLu = org.apache.commons.lang3.StringUtils.trimToEmpty(sexe).toUpperCase();
        try {
            dateNaissance = dateNaissanceSaisie(naissance);
        } catch (IllegalArgumentException e) {
            return Response.ok().entity(new JSONObject().put("success", false).put("champ", "dt_NAISSANCE")
                    .put("errors", e.getMessage()).toString()).build();
        }
        if (!sexeLu.isEmpty() && !"M".equals(sexeLu) && !"F".equals(sexeLu)) {
            return Response.ok().entity(new JSONObject().put("success", false).put("champ", "str_SEXE")
                    .put("errors", "Sexe attendu : Féminin ou Masculin.").toString()).build();
        }
        rest.service.impl.ClientStandardSaisie saisie = rest.service.impl.ClientStandardSaisie.controler(nom, prenoms,
                telephone);
        if (!saisie.estValide()) {
            return Response.ok().entity(new JSONObject().put("success", false).put("errors", saisie.message())
                    .put("champ", saisie.getTelephone().isEmpty() ? "str_TELEPHONE" : "str_FIRST_NAME").toString())
                    .build();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            String occupePar = clientService.clientStandardPortantLeNumero(saisie.getTelephone());
            if (org.apache.commons.lang3.StringUtils.isNotBlank(occupePar)) {
                return Response.ok()
                        .entity(new JSONObject().put("success", false).put("champ", "str_TELEPHONE")
                                .put("errors",
                                        "Ce numéro est déjà celui du client " + occupePar
                                                + ". Retrouvez sa fiche plutôt que d'en créer une seconde.")
                                .toString())
                        .build();
            }
            TUser user = odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            clientManagement ocm = new clientManagement(odm, user);
            // Meme chemin de creation que le formulaire complet : toutes les regles metier historiques
            // s'appliquent (code interne genere, compte client cree). Seuls les champs utiles sont poses.
            TCompteClient compte = ocm.createClient(saisie.getNom(), saisie.getPrenoms(), "", dateNaissance, sexeLu, "",
                    "", "", "", "", "", 0.0, 0.0, 0, rest.service.impl.ClientStandardSaisie.TYPE_CLIENT_STANDARD,
                    CATEGORIE_AYANT_DROIT_DEFAUT, RISQUE_DEFAUT, "", 0, 1, "", 0.0, "", 0, false, null);
            if (compte == null) {
                return Response.ok()
                        .entity(new JSONObject().put("success", false)
                                .put("errors", org.apache.commons.lang3.StringUtils.defaultIfBlank(
                                        ocm.getDetailmessage(), "La création du client n'a pas abouti."))
                                .toString())
                        .build();
            }
            // Le numero est pose apres la creation : la colonne generee qui porte l'unicite suit cette
            // ecriture, et un doublon concurrent serait refuse ici par l'index unique.
            String clientId = compte.getLgCLIENTID().getLgCLIENTID();
            clientService.enregistrerTelephone(clientId, saisie.getTelephone());
            return Response.ok()
                    .entity(new JSONObject().put("success", true).put("lg_CLIENT_ID", clientId)
                            .put("str_TELEPHONE", saisie.getTelephone()).put("message", "Client standard créé : "
                                    + saisie.getNom() + " " + saisie.getPrenoms() + " (" + saisie.getTelephone() + ")")
                            .toString())
                    .build();
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "creation d un client standard", e);
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("errors", "Ce numéro est peut-être déjà utilisé. Vérifiez la liste des clients.").toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    @POST
    @Path("gestion/create")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response creerGestion(@FormParam("str_FIRST_NAME") String firstName,
            @FormParam("str_LAST_NAME") String lastName,
            @FormParam("str_NUMERO_SECURITE_SOCIAL") String numeroSecuriteSocial,
            @FormParam("dt_NAISSANCE") String dtNaissance, @FormParam("str_SEXE") String sexe,
            @FormParam("str_ADRESSE") String adresse, @FormParam("str_DOMICILE") String domicile,
            @FormParam("str_AUTRE_ADRESSE") String autreAdresse, @FormParam("str_CODE_POSTAL") String codePostal,
            @FormParam("str_COMMENTAIRE") String commentaire, @FormParam("lg_VILLE_ID") String villeId,
            @DefaultValue("0") @FormParam("dbl_QUOTA_CONSO_MENSUELLE") double quotaConsoMensuelle,
            @DefaultValue("0") @FormParam("dbl_CAUTION") double caution,
            @DefaultValue("0") @FormParam("dbl_SOLDE") int solde, @FormParam("lg_TYPE_CLIENT_ID") String typeClientId,
            @FormParam("lg_CATEGORIE_AYANTDROIT_ID") String categorieAyantDroitId,
            @FormParam("lg_RISQUE_ID") String risqueId, @FormParam("lg_TIERS_PAYANT_ID") String tiersPayantId,
            @DefaultValue("0") @FormParam("int_POURCENTAGE") int pourcentage,
            @DefaultValue("1") @FormParam("int_PRIORITY") int priority,
            @FormParam("str_CODE_INTERNE") String codeInterne,
            @DefaultValue("0") @FormParam("dbl_PLAFOND") double plafond, @FormParam("lg_COMPANY_ID") String companyId,
            @DefaultValue("0") @FormParam("db_PLAFOND_ENCOURS") int plafondEncours,
            @DefaultValue("false") @FormParam("b_IsAbsolute") boolean isAbsolute,
            @FormParam("remiseId") String remiseId, @FormParam("lg_TYPE_TIERS_PAYANT_ID") String typeTiersPayantId) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TUser user = odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            clientManagement ocm = new clientManagement(odm, user);
            // Regles historiques de ws_transaction.jsp (mode=create)
            String typeClient = org.apache.commons.lang3.StringUtils.defaultString(typeClientId);
            if ("1".equals(typeTiersPayantId) || "2".equals(typeTiersPayantId)) {
                typeClient = typeTiersPayantId;
            }
            String categorie = org.apache.commons.lang3.StringUtils.isNotBlank(categorieAyantDroitId)
                    ? categorieAyantDroitId : CATEGORIE_AYANT_DROIT_DEFAUT;
            String risque = org.apache.commons.lang3.StringUtils.isNotBlank(risqueId) ? risqueId : RISQUE_DEFAUT;
            Date naissance = org.apache.commons.lang3.StringUtils.isNotBlank(dtNaissance)
                    ? new toolkits.utils.date().stringToDate(dtNaissance, toolkits.utils.date.formatterMysqlShort)
                    : null;
            // MEME appel que la JSP historique : dbl_PLAFOND est bien passe dans le meme emplacement d'argument
            TCompteClient compte = ocm.createClient(firstName, lastName, numeroSecuriteSocial, naissance, sexe, adresse,
                    domicile, autreAdresse, codePostal, commentaire, villeId, quotaConsoMensuelle, caution, solde,
                    typeClient, categorie, risque, tiersPayantId, pourcentage, priority, codeInterne, plafond,
                    companyId, plafondEncours, isAbsolute, org.apache.commons.lang3.StringUtils.trimToNull(remiseId));
            if (compte != null) {
                return reponseTransaction(commonparameter.PROCESS_SUCCESS, "Opération effectuée avec succès");
            }
            return reponseTransaction(ocm.getMessage(), ocm.getDetailmessage());
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "createClient", e);
            return reponseTransaction(commonparameter.PROCESS_FAILED, "Impossible de créer le client");
        } finally {
            odm.closeEntityManager();
        }
    }

    @POST
    @Path("gestion/update")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response modifierGestion(@FormParam("lg_CLIENT_ID") String clientId,
            @FormParam("str_CODE_INTERNE") String codeInterne, @FormParam("str_FIRST_NAME") String firstName,
            @FormParam("str_LAST_NAME") String lastName,
            @FormParam("str_NUMERO_SECURITE_SOCIAL") String numeroSecuriteSocial,
            @FormParam("dt_NAISSANCE") String dtNaissance, @FormParam("str_SEXE") String sexe,
            @FormParam("str_ADRESSE") String adresse, @FormParam("str_DOMICILE") String domicile,
            @FormParam("str_AUTRE_ADRESSE") String autreAdresse, @FormParam("str_CODE_POSTAL") String codePostal,
            @FormParam("str_COMMENTAIRE") String commentaire, @FormParam("lg_VILLE_ID") String villeId,
            @FormParam("lg_MEDECIN_ID") String medecinId,
            @DefaultValue("0") @FormParam("dbl_QUOTA_CONSO_MENSUELLE") double quotaConsoMensuelle,
            @DefaultValue("0") @FormParam("dbl_CAUTION") double caution,
            @FormParam("lg_TYPE_CLIENT_ID") String typeClientId,
            @FormParam("lg_AYANTS_DROITS_ID") String ayantsDroitsId,
            @FormParam("lg_CATEGORIE_AYANTDROIT_ID") String categorieAyantDroitId,
            @FormParam("lg_RISQUE_ID") String risqueId, @FormParam("lg_TIERS_PAYANT_ID") String tiersPayantId,
            @DefaultValue("0") @FormParam("int_POURCENTAGE") int pourcentage,
            @DefaultValue("1") @FormParam("int_PRIORITY") int priority,
            @DefaultValue("0") @FormParam("dbl_QUOTA_CONSO_VENTE") double quotaConsoVente,
            @FormParam("lg_COMPANY_ID") String companyId, @DefaultValue("0") @FormParam("dbl_PLAFOND") double plafond,
            @DefaultValue("0") @FormParam("db_PLAFOND_ENCOURS") int plafondEncours,
            @DefaultValue("false") @FormParam("b_IsAbsolute") boolean isAbsolute,
            @FormParam("remiseId") String remiseId) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TUser user = odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            clientManagement ocm = new clientManagement(odm, user);
            String categorie = org.apache.commons.lang3.StringUtils.isNotBlank(categorieAyantDroitId)
                    ? categorieAyantDroitId : CATEGORIE_AYANT_DROIT_DEFAUT;
            String risque = org.apache.commons.lang3.StringUtils.isNotBlank(risqueId) ? risqueId : RISQUE_DEFAUT;
            Date naissance = org.apache.commons.lang3.StringUtils.isNotBlank(dtNaissance)
                    ? new toolkits.utils.date().stringToDate(dtNaissance, toolkits.utils.date.formatterMysqlShort)
                    : null;
            ocm.update2(clientId, codeInterne, firstName, lastName, numeroSecuriteSocial, naissance, sexe, adresse,
                    domicile, autreAdresse, codePostal, commentaire, villeId,
                    org.apache.commons.lang3.StringUtils.defaultString(medecinId), quotaConsoMensuelle, caution,
                    typeClientId, org.apache.commons.lang3.StringUtils.defaultString(ayantsDroitsId), categorie, risque,
                    tiersPayantId, pourcentage, priority, quotaConsoVente, companyId, (int) plafond, plafondEncours,
                    isAbsolute, org.apache.commons.lang3.StringUtils.trimToNull(remiseId));
            return reponseTransaction(ocm.getMessage(), ocm.getDetailmessage());
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "updateClient", e);
            return reponseTransaction(commonparameter.PROCESS_FAILED, "Impossible de modifier le client");
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Suppression d'un client : MEME methode metier bll.clientManagement.delete que la JSP historique
     * (client/ws_transaction.jsp mode=delete), memes refus (client ayant deja realise des actions). Contrairement a la
     * JSP, aucune recherche de tiers payant associe n'est faite apres coup : cet epilogue provoquait une
     * NoResultException et le message trompeur "Le tiers payant n'est pas associe au client en cours" alors que la
     * suppression avait reussi.
     */
    @POST
    @Path("gestion/delete")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response supprimerGestion(@FormParam("lg_CLIENT_ID") String clientId) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TUser user = odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            clientManagement ocm = new clientManagement(odm, user);
            ocm.delete(org.apache.commons.lang3.StringUtils.defaultString(clientId));
            return reponseTransaction(ocm.getMessage(), ocm.getDetailmessage());
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "deleteClient", e);
            return reponseTransaction(commonparameter.PROCESS_FAILED, "Impossible de supprimer ce client");
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Tiers payants d'un client (vue Gestion des tiers payants du client) : memes cles JSON et memes regles que la JSP
     * historique webservices/configmanagement/compteclienttierspayant/ws_data.jsp, y compris le privilege BTNDELETE —
     * mais avec une garde : la JSP plantait en NullPointerException quand le privilege ne pouvait pas etre evalue.
     */
    @GET
    @Path("gestion/tiers-payants")
    public Response listeTiersPayantsClient(@QueryParam("search_value") String searchValue,
            @QueryParam("query") String query, @QueryParam("lg_COMPTE_CLIENT_ID") String compteClientId,
            @QueryParam("lg_TIERS_PAYANT_ID") String tiersPayantId, @DefaultValue("0") @QueryParam("start") int start,
            @DefaultValue("20") @QueryParam("limit") int limit) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TUser user = odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            String search = (searchValue != null && !searchValue.isEmpty()) ? searchValue
                    : org.apache.commons.lang3.StringUtils.defaultString(query);
            String compte = org.apache.commons.lang3.StringUtils.isNotBlank(compteClientId) ? compteClientId : "%%";
            String tp = org.apache.commons.lang3.StringUtils.isNotBlank(tiersPayantId) ? tiersPayantId : "%%";
            boolean btnDelete = false;
            try {
                btnDelete = new bll.userManagement.privilege(odm, user)
                        .isColonneStockMachineIsAuthorize(bll.common.Parameter.P_BT_DELETE);
            } catch (Exception e) {
                LOG_GESTION.log(java.util.logging.Level.WARNING, "privilege P_BT_DELETE indisponible", e);
            }
            List<dal.TCompteClientTiersPayant> liste = new clientManagement(odm).getTiersPayantsByClient(search, compte,
                    tp);
            // compte desactive (fiche ouverte depuis « Clients desactives ») : montrer ses tiers-payants actifs, dont
            // celui qu'on vient d'ajouter pour pouvoir le reactiver
            if (liste.isEmpty() && org.apache.commons.lang3.StringUtils.isNotBlank(compteClientId)) {
                dal.TCompteClient c = odm.getEm().find(dal.TCompteClient.class, compteClientId);
                if (c != null && commonparameter.statut_disable.equals(c.getStrSTATUT())) {
                    liste = new clientManagement(odm).getTiersPayantsCompteDesactive(compteClientId);
                }
            }
            org.json.JSONArray results = new org.json.JSONArray();
            int fin = limit > 0 ? Math.min(liste.size(), Math.max(0, start) + limit) : liste.size();
            for (int i = Math.max(0, start); i < fin; i++) {
                dal.TCompteClientTiersPayant t = liste.get(i);
                JSONObject json = new JSONObject();
                json.put("str_FIRST_NAME", t.getLgCOMPTECLIENTID().getLgCLIENTID().getStrFIRSTNAME());
                json.put("str_LAST_NAME", t.getLgCOMPTECLIENTID().getLgCLIENTID().getStrLASTNAME());
                json.put("lg_COMPTE_CLIENT_TIERS_PAYANT_ID", t.getLgCOMPTECLIENTTIERSPAYANTID());
                json.put("lg_TIERS_PAYANT_ID", t.getLgTIERSPAYANTID().getStrFULLNAME());
                json.put("str_TIERS_PAYANT_NAME", t.getLgTIERSPAYANTID().getStrFULLNAME());
                json.put("lg_COMPTE_CLIENT_ID", t.getLgCOMPTECLIENTID().getLgCOMPTECLIENTID());
                json.put("lg_CLIENT_ID", t.getLgCOMPTECLIENTID().getLgCLIENTID().getLgCLIENTID());
                json.put("int_POURCENTAGE", t.getIntPOURCENTAGE());
                json.put("int_PRIORITY", t.getIntPRIORITY());
                json.put("dbl_PLAFOND", t.getDblPLAFOND());
                json.put("db_PLAFOND_ENCOURS", t.getDbPLAFONDENCOURS());
                json.put("dbl_QUOTA_CONSO_MENSUELLE", t.getDblQUOTACONSOMENSUELLE());
                json.put("dbl_QUOTA_CONSO_VENTE", t.getDblQUOTACONSOVENTE());
                json.put("b_IsAbsolute", t.getBIsAbsolute());
                json.put("b_CANBEUSE", t.getBCANBEUSE());
                json.put("db_CONSOMMATION_MENSUELLE",
                        t.getDbCONSOMMATIONMENSUELLE() != null ? t.getDbCONSOMMATIONMENSUELLE() : 0);
                json.put("str_NUMERO_SECURITE_SOCIAL",
                        t.getStrNUMEROSECURITESOCIAL() != null ? t.getStrNUMEROSECURITESOCIAL() : "");
                json.put("BTNDELETE", btnDelete);
                json.put("str_REGIME", t.getIntPRIORITY() == 1 ? "RO" : "RC" + (t.getIntPRIORITY() - 1));
                json.put("dt_CREATED",
                        toolkits.utils.date.DateToString(t.getDtCREATED(), toolkits.utils.date.formatterShort));
                results.put(json);
            }
            return Response.ok().entity(new JSONObject().put("total", liste.size()).put("results", results).toString())
                    .build();
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "tiers payants du client", e);
            return Response.ok()
                    .entity(new JSONObject().put("total", 0).put("results", new org.json.JSONArray()).toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Ventes du client (vue Détails ventes) : MEMES methodes metier et MEMES cles JSON que la JSP historique
     * webservices/configmanagement/client/ws_vente.jsp, y compris le repli sur les ventes directes du client standard
     * quand aucune ligne tiers payant n'existe. Reponse {total, data} comme la JSP.
     */
    @GET
    @Path("gestion/ventes")
    public Response ventesClient(@QueryParam("lg_COMPTE_CLIENT_ID") String compteClientId,
            @QueryParam("dt_start_vente") String dtStart, @QueryParam("dt_end_vente") String dtEnd,
            @QueryParam("tierpayantClient") String tierPayantClient, @QueryParam("search_value") String searchValue,
            @QueryParam("query") String query, @DefaultValue("0") @QueryParam("start") int start,
            @DefaultValue("10") @QueryParam("limit") int limit) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            clientManagement m = new clientManagement(odm);
            String jour = toolkits.utils.date.formatterMysqlShort.format(new Date());
            String debut = org.apache.commons.lang3.StringUtils.isNotBlank(dtStart) ? dtStart : jour;
            String fin = org.apache.commons.lang3.StringUtils.isNotBlank(dtEnd) ? dtEnd : jour;
            String tp = org.apache.commons.lang3.StringUtils.isNotBlank(tierPayantClient) ? tierPayantClient : "%%";
            String search = org.apache.commons.lang3.StringUtils.isNotBlank(searchValue) ? searchValue
                    : (org.apache.commons.lang3.StringUtils.isNotBlank(query) ? query : "%%");
            String compte = org.apache.commons.lang3.StringUtils.defaultString(compteClientId);

            long count = m.getClientAchatsCount(compte.trim(), debut, fin, tp, search);
            List<dal.TPreenregistrementCompteClientTiersPayent> lignes = m.getClientAchats(compte, debut, fin, tp,
                    search, start, limit);
            JSONObject totaux = m.getClientAchats(compte, debut, fin, tp, search);

            org.json.JSONArray data = new org.json.JSONArray();
            for (dal.TPreenregistrementCompteClientTiersPayent o : lignes) {
                JSONObject json = new JSONObject();
                json.put("REFVENTE", o.getLgPREENREGISTREMENTID().getStrREF());
                json.put("IDVENTE", o.getLgPREENREGISTREMENTID().getLgPREENREGISTREMENTID());
                json.put("DATEVENTE",
                        toolkits.utils.date.formatterShort.format(o.getLgPREENREGISTREMENTID().getDtUPDATED()));
                json.put("MONTANTVENTE",
                        toolkits.utils.conversion.AmountFormat(o.getLgPREENREGISTREMENTID().getIntPRICE()));
                json.put("MONTANTCLIENT", o.getLgPREENREGISTREMENTID().getIntCUSTPART());
                json.put("MONTANTTP", o.getIntPRICE());
                json.put("POURCENTAGE", o.getIntPERCENT());
                json.put("REFFACTURE", m.getFatucreRef(o.getLgPREENREGISTREMENTCOMPTECLIENTPAYENTID()));
                json.put("TIERSPAYANT", o.getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID().getStrFULLNAME());
                json.put("REFBON", o.getStrREFBON());
                json.put("TOTALVENTE", totaux.get("TOTALVENTE"));
                json.put("TOTALCLIENT", totaux.get("TOTALCLIENT"));
                json.put("TOTALTTP", totaux.get("TOTALTP"));
                data.put(json);
            }

            // Clients standards : aucune ligne tiers payant -> ventes reliees directement au client
            if (count == 0) {
                count = m.getClientVentesStandardsCount(compte.trim(), debut, fin, search);
                if (count > 0) {
                    List<dal.TPreenregistrement> ventes = m.getClientVentesStandards(compte, debut, fin, search, start,
                            limit);
                    JSONObject totauxStandards = m.getClientVentesStandardsTotaux(compte, debut, fin, search);
                    for (dal.TPreenregistrement vente : ventes) {
                        JSONObject json = new JSONObject();
                        json.put("REFVENTE", vente.getStrREF());
                        json.put("IDVENTE", vente.getLgPREENREGISTREMENTID());
                        json.put("DATEVENTE", toolkits.utils.date.formatterShort.format(vente.getDtUPDATED()));
                        json.put("MONTANTVENTE", toolkits.utils.conversion.AmountFormat(vente.getIntPRICE()));
                        json.put("MONTANTCLIENT", vente.getIntPRICE());
                        json.put("MONTANTTP", 0);
                        json.put("POURCENTAGE", 0);
                        json.put("REFFACTURE", "");
                        json.put("TIERSPAYANT", "");
                        json.put("REFBON", "");
                        json.put("TOTALVENTE", totauxStandards.get("TOTALVENTE"));
                        json.put("TOTALCLIENT", totauxStandards.get("TOTALCLIENT"));
                        json.put("TOTALTTP", totauxStandards.get("TOTALTP"));
                        data.put(json);
                    }
                }
            }
            return Response.ok().entity(new JSONObject().put("data", data).put("total", count).toString()).build();
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "ventesClient", e);
            return Response.ok()
                    .entity(new JSONObject().put("data", new org.json.JSONArray()).put("total", 0).toString()).build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Tiers payants d'un client pour le filtre de la vue Détails ventes : MEMES cles JSON que la JSP historique
     * ws_clientTierspayant.jsp (reponse {total, data}).
     */
    @GET
    @Path("gestion/tiers-payants-liste")
    public Response tiersPayantsListeClient(@QueryParam("lg_COMPTE_CLIENT_ID") String compteClientId) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            clientManagement m = new clientManagement(odm);
            org.json.JSONArray data = new org.json.JSONArray();
            List<dal.TTiersPayant> liste = m
                    .getClientTiersPayants(org.apache.commons.lang3.StringUtils.defaultString(compteClientId));
            for (dal.TTiersPayant t : liste) {
                data.put(new JSONObject().put("lg_TIERS_PAYANT_ID", t.getLgTIERSPAYANTID()).put("str_TIERS_PAYANT_NAME",
                        t.getStrFULLNAME()));
            }
            return Response.ok().entity(new JSONObject().put("data", data).put("total", liste.size()).toString())
                    .build();
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "tiersPayantsListeClient", e);
            return Response.ok()
                    .entity(new JSONObject().put("data", new org.json.JSONArray()).put("total", 0).toString()).build();
        } finally {
            odm.closeEntityManager();
        }
    }

    private Response reponseSimple(String success, String errors) {
        return Response.ok().entity(new JSONObject().put("success", success)
                .put("errors", org.apache.commons.lang3.StringUtils.defaultString(errors)).toString()).build();
    }

    /** Ajout d'un tiers payant au client : MEME methode metier que la JSP ws_transaction_clt.jsp (mode=create). */
    @POST
    @Path("gestion/tiers-payants/create")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response creerTiersPayantClient(@FormParam("lg_COMPTE_CLIENT_ID") String compteClientId,
            @FormParam("lg_TIERS_PAYANT_ID") String tiersPayantId,
            @DefaultValue("0") @FormParam("int_POURCENTAGE") int pourcentage,
            @DefaultValue("1") @FormParam("int_PRIORITY") int priority,
            @DefaultValue("0") @FormParam("dbl_PLAFOND") int plafond,
            @DefaultValue("0") @FormParam("dbl_QUOTA_CONSO_VENTE") double quotaConsoVente,
            @DefaultValue("") @FormParam("str_NUMERO_SECURITE_SOCIAL") String numeroSecuriteSocial,
            @DefaultValue("0") @FormParam("db_PLAFOND_ENCOURS") int plafondEncours,
            @DefaultValue("false") @FormParam("b_IsAbsolute") boolean isAbsolute) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            bll.tierspayantManagement.tierspayantManagement otm = new bll.tierspayantManagement.tierspayantManagement(
                    odm);
            otm.create_compteclt_tierspayant(compteClientId, tiersPayantId, pourcentage, priority, plafond,
                    quotaConsoVente, numeroSecuriteSocial, plafondEncours, isAbsolute);
            return reponseSimple(otm.getMessage(), otm.getDetailmessage());
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "creerTiersPayantClient", e);
            return reponseSimple(commonparameter.PROCESS_FAILED, "Impossible d'ajouter le tiers payant au client");
        } finally {
            odm.closeEntityManager();
        }
    }

    /** Ajout d'un tiers payant a un client standard : MEME methode metier que la JSP (mode=createstandartdclient). */
    @POST
    @Path("gestion/tiers-payants/create-standard")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response creerTiersPayantClientStandard(@FormParam("lg_COMPTE_CLIENT_ID") String compteClientId,
            @FormParam("lg_TIERS_PAYANT_ID") String tiersPayantId,
            @DefaultValue("0") @FormParam("int_POURCENTAGE") int pourcentage,
            @DefaultValue("1") @FormParam("int_PRIORITY") int priority,
            @DefaultValue("") @FormParam("lg_TYPE_CLIENT_ID") String typeClientId) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            bll.tierspayantManagement.tierspayantManagement otm = new bll.tierspayantManagement.tierspayantManagement(
                    odm);
            otm.createCompteClientTiersPayant(compteClientId, tiersPayantId, pourcentage, priority, typeClientId);
            return reponseSimple(otm.getMessage(), otm.getDetailmessage());
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "creerTiersPayantClientStandard", e);
            return reponseSimple(commonparameter.PROCESS_FAILED, "Impossible d'ajouter le tiers payant au client");
        } finally {
            odm.closeEntityManager();
        }
    }

    /** Modification d'un tiers payant du client : MEME methode metier que la JSP (mode=update). */
    @POST
    @Path("gestion/tiers-payants/update")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response modifierTiersPayantClient(
            @FormParam("lg_COMPTE_CLIENT_TIERS_PAYANT_ID") String compteClientTiersPayantId,
            @FormParam("lg_COMPTE_CLIENT_ID") String compteClientId,
            @FormParam("lg_TIERS_PAYANT_ID") String tiersPayantId,
            @DefaultValue("0") @FormParam("int_POURCENTAGE") int pourcentage,
            @DefaultValue("1") @FormParam("int_PRIORITY") int priority,
            @DefaultValue("0") @FormParam("dbl_PLAFOND") int plafond,
            @DefaultValue("0") @FormParam("dbl_QUOTA_CONSO_VENTE") double quotaConsoVente,
            @DefaultValue("") @FormParam("str_NUMERO_SECURITE_SOCIAL") String numeroSecuriteSocial,
            @DefaultValue("0") @FormParam("db_PLAFOND_ENCOURS") int plafondEncours,
            @DefaultValue("false") @FormParam("modeupdate") boolean modeUpdate,
            @DefaultValue("false") @FormParam("b_IsAbsolute") boolean isAbsolute) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            bll.tierspayantManagement.tierspayantManagement otm = new bll.tierspayantManagement.tierspayantManagement(
                    odm);
            otm.updateComptecltTierspayant(compteClientTiersPayantId, compteClientId, tiersPayantId, pourcentage,
                    priority, plafond, quotaConsoVente, numeroSecuriteSocial, plafondEncours, modeUpdate, isAbsolute);
            return reponseSimple(otm.getMessage(), otm.getDetailmessage());
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "modifierTiersPayantClient", e);
            return reponseSimple(commonparameter.PROCESS_FAILED, "Impossible de modifier le tiers payant du client");
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Retrait d'un tiers payant du client. Plan « clients assures et tiers-payants » (02/11) : la regle est celle de
     * {@code ClientService.retirerTiersPayant}, en une seule transaction (dernier lien : client desactive ; principal :
     * le complementaire suivant passe en priorite 1). Meme reponse qu'avant pour l'ecran ({@code success},
     * {@code errors}).
     */
    @POST
    @Path("gestion/tiers-payants/delete")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response supprimerTiersPayantClient(
            @FormParam("lg_COMPTE_CLIENT_TIERS_PAYANT_ID") String compteClientTiersPayantId) {
        if (utilisateurSession() == null) {
            return reponseDeconnecte();
        }
        try {
            JSONObject r = clientService.retirerTiersPayant(compteClientTiersPayantId);
            return reponseSimple(
                    r.optBoolean("success") ? commonparameter.PROCESS_SUCCESS : commonparameter.PROCESS_FAILED,
                    r.optString("msg"));
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "supprimerTiersPayantClient", e);
            return reponseSimple(commonparameter.PROCESS_FAILED,
                    "Impossible de retirer le tiers payant du client : rien n'a été modifié");
        }
    }

    /** Ce que ferait le retrait de ce tiers-payant, sans rien ecrire : sert au texte du bouton « Retirer ». */
    @GET
    @Path("gestion/tiers-payants/effet-retrait")
    public Response effetRetraitTiersPayantClient(
            @QueryParam("lg_COMPTE_CLIENT_TIERS_PAYANT_ID") String compteClientTiersPayantId) {
        if (utilisateurSession() == null) {
            return reponseDeconnecte();
        }
        return Response.ok().entity(clientService.effetRetraitTiersPayant(compteClientTiersPayantId).toString())
                .build();
    }

    @POST
    @Path("gestion/toggle-statut")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response basculerStatutGestion(@FormParam("lg_COMPTE_CLIENT_ID") String compteClientId,
            @FormParam("actif") boolean actif) {
        TUser sessionUser = utilisateurSession();
        if (sessionUser == null) {
            return reponseDeconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TUser user = odm.getEm().find(TUser.class, sessionUser.getLgUSERID());
            clientManagement ocm = new clientManagement(odm, user);
            // MEMES methodes metier que les modes disable/enable de la JSP historique
            ocm.enableOrDisableClient(compteClientId,
                    actif ? commonparameter.statut_enable : commonparameter.statut_disable);
            return reponseTransaction(ocm.getMessage(), ocm.getDetailmessage());
        } catch (Exception e) {
            LOG_GESTION.log(java.util.logging.Level.SEVERE, "toggleStatutClient", e);
            return reponseTransaction(commonparameter.PROCESS_FAILED, "Impossible de changer le statut de ce client");
        } finally {
            odm.closeEntityManager();
        }
    }
}
