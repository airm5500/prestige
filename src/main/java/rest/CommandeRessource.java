/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.ArticleDTO;
import commonTasks.dto.EntreeStockDetailFiltre;
import commonTasks.dto.Params;
import dal.TUser;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;

import javax.ejb.EJB;
import javax.inject.Inject;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.*;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import javax.ws.rs.core.StreamingOutput;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;

import org.json.JSONException;
import org.json.JSONObject;
import rest.service.CommandeService;
import rest.service.OrderService;
import rest.service.dto.AddCheckedQuantity;
import rest.service.dto.AddLot;
import rest.service.dto.CommandeCsvDTO;
import rest.service.dto.CommandeFiltre;
import rest.service.dto.CommandeIdsDTO;
import rest.service.dto.DeleteLot;
import rest.service.dto.OrderDetailDTO;
import rest.service.dto.ReconcilierLigneDTO;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 * @author DICI
 */
@Path("v1/commande")
@Produces("application/json")
@Consumes("application/json")
public class CommandeRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private rest.service.impl.grossiste.ExportCommandeService exportCommande;
    @EJB
    CommandeService commandeService;
    @EJB
    OrderService orderService;
    @EJB
    rest.service.impl.ReceptionEtiquetteService receptionEtiquette;
    @EJB
    rest.service.impl.ImportBlMasseService importBlMasse;
    @EJB
    rest.service.impl.CreationBlImportesService creationBlImportes;
    @EJB
    rest.service.impl.EntreeStockBlLotService entreeStockBlLot;
    @EJB
    rest.service.impl.ControleTvaBlService controleTvaBl;
    @EJB
    rest.service.impl.mouvements.MouvementsPeriodeService mouvementsPeriode;

    /**
     * Retours du 11/10 : scan d'une etiquette DataMatrix+ / QR+ d'un grossiste dans la commande en cours (produit, prix
     * de l'etiquette, lot et peremption). Corps : orderId, grossisteId, statut, saisie, qte, ajouter.
     */
    @POST
    @Path("scan-etiquette")
    public Response scanEtiquette(String corps) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        try {
            JSONObject j = new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
            return Response.ok()
                    .entity(receptionEtiquette.scanner(j.optString("orderId", "0"), j.optString("grossisteId", ""),
                            j.optString("statut", "is_Process"), j.optString("saisie", ""), j.optInt("qte", 1),
                            j.optBoolean("ajouter", true), tu).toString())
                    .build();
        } catch (org.json.JSONException e) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Requête illisible.").toString()).build();
        }
    }

    @PUT
    @Path("validerbl/{id}")
    public Response cloturerBonLivration(@PathParam("id") String id,
            @javax.ws.rs.QueryParam("avecEcart") boolean avecEcart, @javax.ws.rs.QueryParam("mode") String mode,
            @javax.ws.rs.HeaderParam("X-Client-Ref") String clientRef, @javax.ws.rs.QueryParam("avoirs") String avoirs)
            throws JSONException {
        if (!MODE_RECU.equalsIgnoreCase(org.apache.commons.lang3.StringUtils.trimToEmpty(mode))) {
            /* retours du 22/11 (lot 10, point 3) : avoirs=differe -> messages d'avoir envoyes depuis la fenetre */
            if (AVOIRS_DIFFERES.equals(avoirs)) {
                return Response.ok().entity(commandeService.cloturerBonLivraison(id, avecEcart, false, true).toString())
                        .build();
            }
            /* modes actuels (sans parametre, avecEcart=true) : strictement inchanges */
            return Response.ok().entity(commandeService.cloturerBonLivraison(id, avecEcart).toString()).build();
        }
        /*
         * Demande 59 : « entrer le reçu ». Droit P_ENTREE_EN_STOCK (403 interdit, regle commune des routes mobiles) ;
         * meme X-Client-Ref = meme reponse, rien de refait.
         */
        Response refus = Droits.refus(servletRequest, "Entrée en stock", "P_ENTREE_EN_STOCK");
        if (refus != null) {
            return refus;
        }
        return Response.ok().entity(mobileClientRefService.uneFois(clientRef, TYPE_CLOTURE_BL_RECU,
                () -> commandeService.cloturerBonLivraison(id, avecEcart, true), r -> id)).build();
    }

    /** Demande 59 : valeur du parametre {@code mode} de validerbl qui n'entre que le reçu. */
    public static final String MODE_RECU = "RECU";
    /** Retours du 22/11 (lot 10, point 3) : valeur du parametre {@code avoirs} de validerbl. */
    public static final String AVOIRS_DIFFERES = "differe";
    static final String TYPE_CLOTURE_BL_RECU = "CLOTURE_BL_RECU";

    @GET
    @Path("entree-stock/autorisation")
    public Response entreeStockAutorisation() throws JSONException {
        return Response.ok()
                .entity(new JSONObject().put("authorize", commandeService.hasEntreeStockPrivilege()).toString())
                .build();
    }

    @PUT
    @Path("clotureinventaire/{id}")
    public Response cloturerInventaire(@PathParam("id") String id) throws JSONException {

        JSONObject json = commandeService.cloturerInvetaire(id);
        return Response.ok().entity(json.toString()).build();
    }

    /** Avancement de la cloture en cours (etapes reellement franchies), lu par l'ecran toutes les 300 ms. */
    @GET
    @Path("clotureinventaire/{id}/etat")
    public Response etatClotureInventaire(@PathParam("id") String id) {
        rest.service.impl.ClotureInventaireSuivi suivi = rest.service.impl.ClotureInventaireSuivi.lire(id);
        JSONObject json = suivi == null ? new JSONObject().put("inconnu", true) : suivi.etat();
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("cip")
    public Response updateCip(Params params) throws JSONException {

        JSONObject json = commandeService.createProduct(params);
        return Response.ok().entity(json.toString()).build();
    }

    /** Demande du 01/12 (lot B) : le bouton « IMPORTER DES BL » n'est affiche qu'avec le droit. */
    @GET
    @Path("import-bl/autorisation")
    public Response importBlAutorisation() {
        return Response.ok()
                .entity(new JSONObject()
                        .put("authorize", Droits.a(servletRequest, rest.service.impl.ImportBlMasseService.PRIVILEGE))
                        .toString())
                .build();
    }

    /** Demande du 01/12 (lot B) : analyse du fichier, sans rien ecrire (multipart : fichier, modele, grossiste). */
    @POST
    @Path("import-bl/analyse")
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    public Response importBlAnalyse() {
        Response refus = Droits.refus(servletRequest, rest.service.impl.ImportBlMasseService.LIBELLE_DROIT,
                rest.service.impl.ImportBlMasseService.PRIVILEGE);
        if (refus != null) {
            return refus;
        }
        return importBl(false);
    }

    /**
     * Demande du 01/12 (lot B) : creation d'une commande par BL coche (multipart : fichier, modele, grossiste, numeros
     * en tableau JSON). Le fichier est relu et analyse de nouveau : la creation porte sur ce qui a ete analyse.
     */
    @POST
    @Path("import-bl/creation")
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    public Response importBlCreation() {
        Response refus = Droits.refus(servletRequest, rest.service.impl.ImportBlMasseService.LIBELLE_DROIT,
                rest.service.impl.ImportBlMasseService.PRIVILEGE);
        if (refus != null) {
            return refus;
        }
        return importBl(true);
    }

    private Response importBl(boolean creation) {
        try {
            org.apache.commons.fileupload.servlet.ServletFileUpload upload = new org.apache.commons.fileupload.servlet.ServletFileUpload(
                    new org.apache.commons.fileupload.disk.DiskFileItemFactory());
            upload.setSizeMax(41943040L);
            upload.setFileSizeMax(20971520L);
            byte[] contenu = null;
            String nomFichier = null;
            Map<String, String> champs = new java.util.HashMap<>();
            for (org.apache.commons.fileupload.FileItem item : upload.parseRequest(servletRequest)) {
                if (item.isFormField()) {
                    champs.put(item.getFieldName(), item.getString("UTF-8"));
                } else if (contenu == null) {
                    contenu = item.get();
                    nomFichier = item.getName();
                }
            }
            if (contenu == null || contenu.length == 0) {
                return Response.ok()
                        .entity(new JSONObject().put("success", false).put("msg", "Choisissez le fichier.").toString())
                        .build();
            }
            String modele = champs.get("modele");
            String grossiste = champs.get("grossiste");
            // meme lecture que l'import d'une commande (jeu de caracteres du serveur)
            fileupload.DecoupageBl.Resultat fichier;
            String versionModele = null;
            if (fileupload.ModelesEnregistres.estPerso(modele)) {
                /* demande du 23/12 : modele regle dans le menu Grossiste, rendu dans la disposition UBIPHARM */
                versionModele = creation ? champs.get("versionModele") : importBlMasse.versionPerso(modele, grossiste);
                fichier = importBlMasse.decouperPerso(contenu, modele, grossiste, versionModele);
                modele = fileupload.NumeroBlImport.UBIPHARM;
            } else {
                fichier = fileupload.DecoupageBl.decouper(
                        new java.io.InputStreamReader(new java.io.ByteArrayInputStream(contenu)), modele, nomFichier);
            }
            JSONObject json;
            if (creation) {
                List<String> numeros = new java.util.ArrayList<>();
                org.json.JSONArray a = new org.json.JSONArray(
                        org.apache.commons.lang3.StringUtils.defaultIfBlank(champs.get("numeros"), "[]"));
                for (int i = 0; i < a.length(); i++) {
                    numeros.add(a.optString(i));
                }
                if (numeros.isEmpty()) {
                    return Response.ok().entity(
                            new JSONObject().put("success", false).put("msg", "Cochez au moins un BL.").toString())
                            .build();
                }
                json = importBlMasse.creer(fichier, modele, grossiste, numeros, Droits.utilisateur(servletRequest));
            } else {
                json = importBlMasse.analyser(fichier, modele, grossiste).put("versionModele", versionModele);
            }
            return Response.ok().entity(json.toString()).build();
        } catch (Exception e) {
            Logger.getLogger(CommandeRessource.class.getName()).log(Level.SEVERE, "import de BL en masse", e);
            return Response.ok()
                    .entity(new JSONObject().put("success", false)
                            .put("msg", "Lecture du fichier impossible : " + e.getClass().getSimpleName()).toString())
                    .build();
        }
    }

    /** Demande du 01/12 (lot C) : commandes importees sans bon de livraison, avec leur etat ; n'ecrit rien. */
    @GET
    @Path("import-bl/bl-a-creer")
    public Response blImportesACreer() {
        Response refus = Droits.refus(servletRequest, rest.service.impl.ImportBlMasseService.LIBELLE_DROIT,
                rest.service.impl.ImportBlMasseService.PRIVILEGE);
        if (refus != null) {
            return refus;
        }
        return Response.ok().entity(creationBlImportes.aCreer(null).toString()).build();
    }

    /**
     * Demande du 01/12 (lot C) : creation des bons de livraison coches, corps {"bls": [{orderId, date}]}. Droit de
     * l'import en masse et droit de « Créer BL ».
     */
    @POST
    @Path("import-bl/bl-creation")
    public Response blImportesCreation(String corps) {
        Response refus = Droits.refus(servletRequest, rest.service.impl.ImportBlMasseService.LIBELLE_DROIT,
                rest.service.impl.ImportBlMasseService.PRIVILEGE);
        if (refus == null) {
            refus = Droits.refus(servletRequest, Constant.LIBELLE_SCANNER_RECEPTION_BL, Constant.P_BL_MOBILE_SCANNER);
        }
        if (refus != null) {
            return refus;
        }
        org.json.JSONArray bls;
        try {
            bls = new JSONObject(corps == null || corps.isBlank() ? "{}" : corps).optJSONArray("bls");
        } catch (JSONException e) {
            bls = null;
        }
        if (bls == null || bls.length() == 0) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Cochez au moins un BL.").toString())
                    .build();
        }
        return Response.ok().entity(creationBlImportes.creer(bls, Droits.utilisateur(servletRequest)).toString())
                .build();
    }

    @POST
    @Path("creerbl")
    public Response creerBl(Params params) throws JSONException {
        Response refus = Droits.refus(servletRequest, Constant.LIBELLE_SCANNER_RECEPTION_BL,
                Constant.P_BL_MOBILE_SCANNER);
        if (refus != null) {
            return refus;
        }
        JSONObject json = orderService.creerBonLivraison(params);
        return Response.ok().entity(json.toString()).build();
    }

    /** Demande du 24/12 : « Créer BL » affiche « Frais d'expédition » si la case du grossiste est cochee. */
    @GET
    @Path("{orderId}/frais-expedition")
    public Response fraisExpeditionCommande(@PathParam("orderId") String orderId) throws JSONException {
        return Response.ok().entity(orderService.fraisExpeditionCommande(orderId).toString()).build();
    }

    /** Demande du 26/12 : TVA des produits de la commande, affichee par « Créer BL ». */
    @GET
    @Path("{orderId}/tva-attendue")
    public Response tvaAttendueCommande(@PathParam("orderId") String orderId, @QueryParam("ht") Long ht,
            @QueryParam("frais") Long frais, @QueryParam("blv") String blv) throws JSONException {
        dal.TUser user = Droits.utilisateur(servletRequest);
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(controleTvaBl.attendueCommande(orderId, blv, ht, frais, user).toString()).build();
    }

    /** Demande du 26/12 : TVA des produits d'un bon, affichee a sa modification. */
    @GET
    @Path("bons/{id}/tva-attendue")
    public Response tvaAttendueBon(@PathParam("id") String id, @QueryParam("ht") Long ht) throws JSONException {
        dal.TUser user = Droits.utilisateur(servletRequest);
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(controleTvaBl.attendueBon(id, ht, user).toString()).build();
    }

    /** Demande du 24/12 : frais d'expedition d'un bon, a l'entree en stock. */
    @GET
    @Path("bons/{id}/frais-expedition")
    public Response fraisExpeditionBon(@PathParam("id") String id) throws JSONException {
        return Response.ok().entity(orderService.fraisExpeditionBon(id).toString()).build();
    }

    /** Corps {"frais": 17760} ; droit de l'entree en stock. */
    @PUT
    @Path("bons/{id}/frais-expedition")
    public Response enregistrerFraisExpedition(@PathParam("id") String id, String corps) throws JSONException {
        if (!commandeService.hasEntreeStockPrivilege()) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("msg", "Vous n'avez pas le privilège requis pour faire une entrée en stock").toString())
                    .build();
        }
        Integer frais = null;
        try {
            JSONObject j = new JSONObject(corps == null || corps.isBlank() ? "{}" : corps);
            frais = j.isNull("frais") ? null
                    : new java.math.BigDecimal(j.get("frais").toString().trim()).intValueExact();
        } catch (JSONException | ArithmeticException | NumberFormatException e) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false)
                            .put("code", fileupload.FraisExpedition.CODE_INVALIDES)
                            .put("msg", "Frais d'expédition invalides : un montant entier est attendu.").toString())
                    .build();
        }
        return Response.ok().entity(
                orderService.enregistrerFraisExpedition(id, frais, Droits.utilisateur(servletRequest)).toString())
                .build();
    }

    @POST
    @Path("updateorderitem")
    public Response modifierProduitCommande(ArticleDTO dto) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        try {
            orderService.modificationProduitCommandeEncours(dto, tu);
            return Response.ok().entity(new JSONObject().put("success", true).toString()).build();
        } catch (Exception e) {

            return Response.ok().entity(new JSONObject().put("success", false).toString()).build();
        }

    }

    @POST
    @Path("update/scheduled")
    public Response updateScheduled(Params params) throws JSONException {

        JSONObject json = orderService.updateScheduled(params.getRef(), params.isScheduled());
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("commande-en-cours-items")
    public Response getCommandeEncours(@DefaultValue("ALL") @QueryParam(value = "filtre") CommandeFiltre filtre,
            @QueryParam(value = "orderId") String orderId, @QueryParam(value = "start") int start,
            @QueryParam(value = "query") String query, @QueryParam(value = "limit") int limit) throws JSONException {

        /* demande du 27/12 : le taux de TVA se corrige dans la ligne avec le droit de modifier un article */
        return Response.ok()
                .entity(controleTvaBl
                        .avecTauxFichier(orderService.fetchOrderItems(filtre, orderId, query, start, limit), orderId)
                        .put("tvaModifiable", Droits.a(servletRequest, "P_BT_UPDATE")).toString())
                .build();
    }

    @POST
    @Path("orderitem-prix-vente")
    public Response modifierProduitPrixVenteCommandeEnCours(ArticleDTO dto) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        try {
            orderService.modifierProduitPrixVenteCommandeEnCours(dto, tu);
            return Response.ok().entity(new JSONObject().put("success", true).toString()).build();

        } catch (Exception e) {

            return Response.ok().entity(new JSONObject().put("success", false).toString()).build();
        }

    }

    /** Retours du 10/10 : commandes d'un grossiste (fiche grossiste), au lieu de l'ancienne page JSP. */
    @GET
    @Path("grossiste/{id}")
    public Response commandesDuGrossiste(@PathParam("id") String id, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit) {
        return Response.ok().entity(orderService.commandesDuGrossiste(id, start, limit).toString()).build();
    }

    @GET
    @Path("list")
    public Response fetchAll(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query) {

        return Response.ok().entity(this.orderService
                .fetch(query, Set.of(Constant.STATUT_IS_PROGRESS, Constant.STATUT_PHARMA), start, limit).toString())
                .build();
    }

    @DELETE
    @Path("item/{id}")
    public Response delete(@PathParam("id") String id) throws JSONException {
        /*
         * Plan du 15/12, point 3 : une ligne deja retiree (autre poste, double clic) faisait une erreur 500 sans
         * explication ; le pourquoi est rendu, l'ecran recharge la liste.
         */
        if (id == null || em.find(dal.TOrderDetail.class, id) == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(new JSONObject().put("success", false)
                            .put("msg", "Ce produit n'est plus dans la commande : il a déjà été retiré.").toString())
                    .build();
        }
        this.orderService.removeItem(id);
        return Response.ok().build();
    }

    @GET
    @Path("amount/{id}")
    public Response getCommandeAmount(@PathParam("id") String id) throws JSONException {

        return Response.ok().entity(this.orderService.getCommandeAmount(id).toString()).build();
    }

    @POST
    @Path("item/add")
    public Response addItem(OrderDetailDTO orderDetail) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        return Response.ok().entity(this.orderService.addItem(orderDetail, tu).toString()).build();
    }

    /* ------------------------------------------------ plan du 21/11, point 16.1 : lot et peremption en commande */

    @EJB
    private rest.service.impl.LotsCommandeService lotsCommande;

    private TUser utilisateurConnecte() {
        return (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
    }

    private static Response deconnecte() {
        return Response.ok()
                .entity(new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                .build();
    }

    /** Produit, quantite ET lot en une transaction. Corps : celui de item/add, plus numeroLot et peremption. */
    @POST
    @Path("item/add-lot")
    public Response addItemAvecLot(String corps) {
        TUser tu = utilisateurConnecte();
        if (tu == null) {
            return deconnecte();
        }
        JSONObject o = new JSONObject(org.apache.commons.lang3.StringUtils.defaultIfBlank(corps, "{}"));
        OrderDetailDTO dto = new OrderDetailDTO();
        dto.setFamilleId(o.optString("familleId", null));
        dto.setOrderId(o.optString("orderId", null));
        dto.setGrossisteId(o.optString("grossisteId", null));
        dto.setStatut(o.optString("statut", null));
        dto.setQte(o.optInt("qte", 0));
        return Response.ok().entity(lotsCommande
                .ajouterAvecLot(dto, o.optString("numeroLot", ""), o.optString("peremption", ""), tu).toString())
                .build();
    }

    @GET
    @Path("item/{itemId}/lots")
    public Response lotsLigne(@PathParam("itemId") String itemId) {
        if (utilisateurConnecte() == null) {
            return deconnecte();
        }
        return Response.ok().entity(lotsCommande.lire(itemId).toString()).build();
    }

    /** Corps : {lots: [{numeroLot, datePeremption (saisie), quantity}]}. */
    @PUT
    @Path("item/{itemId}/lots")
    public Response remplacerLotsLigne(@PathParam("itemId") String itemId, String corps) {
        if (utilisateurConnecte() == null) {
            return deconnecte();
        }
        JSONObject o = new JSONObject(org.apache.commons.lang3.StringUtils.defaultIfBlank(corps, "{}"));
        org.json.JSONArray lots = o.optJSONArray("lots");
        return Response.ok()
                .entity(lotsCommande.remplacer(itemId, lots == null ? new org.json.JSONArray() : lots).toString())
                .build();
    }

    /**
     * Scan d'un DataMatrix dans le champ du lot : lot et peremption (JJ/MM/AAAA), code complet ou non, et code produit
     * compare a celui du produit de la ligne (familleId, facultatif).
     */
    @POST
    @Path("lot-depuis-code")
    public Response lotDepuisCode(String corps) {
        if (utilisateurConnecte() == null) {
            return deconnecte();
        }
        JSONObject o = new JSONObject(org.apache.commons.lang3.StringUtils.defaultIfBlank(corps, "{}"));
        return Response.ok()
                .entity(lotsCommande.lireCode(o.optString("code", ""), o.optString("familleId", "")).toString())
                .build();
    }

    @PUT
    @Path("clone-commande/{id}")
    public Response cloneCommande(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        return Response.ok().entity(this.orderService.cloneCommande(id, tu).toString()).build();
    }

    @PUT
    @Path("clone-suggestion-order/{id}")
    public Response cloneSuggestionOrder(@PathParam("id") String id,
            @QueryParam(rest.service.impl.SuggestionImpl.PARAM_CONFIRME) String confirme) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        Response verrou = refusSuggestionVerrouillee(id, confirme);
        if (verrou != null) {
            return verrou;
        }

        return Response.ok().entity(this.orderService.cloneSuggestionOrder(id, tu).toString()).build();
    }

    @GET
    @Path("list/passees")
    public Response findCommandePassees(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query) {
        return Response.ok()
                .entity(this.orderService.fetch(query, Set.of(Constant.STATUT_PASSED), start, limit).toString())
                .build();
    }

    @GET
    @Path("export-csv")
    @Produces(MediaType.APPLICATION_OCTET_STREAM)
    public Response exportToCsv(@QueryParam("id") String commandId) throws IOException {
        /*
         * demande du 23/12 : reglage du grossiste (menu Grossiste, « Fichiers d'exportation ») ; sinon rien ne change
         */
        rest.service.impl.grossiste.ExportCommandeService.Fichier regle = exportCommande.fichier(commandId);
        if (regle != null) {
            String nom = String.format(regle.getNom(),
                    LocalDateTime.now().format(DateTimeFormatter.ofPattern("H_mm_ss")));
            return Response.ok(regle.getContenu(), MediaType.APPLICATION_OCTET_STREAM)
                    .header("content-disposition", "attachment; filename = " + nom).build();
        }
        Map<String, List<CommandeCsvDTO>> map = orderService.commandeEncoursCsv(commandId);
        StreamingOutput output = (OutputStream out) -> {
            try {

                Writer writer = new OutputStreamWriter(out, "UTF-8");

                try (CSVPrinter printer = CSVFormat.EXCEL.withDelimiter(';').print(writer)) {

                    map.forEach((k, v) -> {
                        v.forEach(o -> {
                            try {
                                printer.printRecord(o.getCode(), o.getQte());
                            } catch (IOException ex) {
                                Logger.getLogger(CommandeRessource.class.getName()).log(Level.SEVERE, null, ex);
                            }
                        });

                    });

                }
            } catch (IOException ex) {
                throw new WebApplicationException("File Not Found !!");
            }
        };

        String filename = "commande_" + map.keySet().stream().findFirst().get() + "_"
                + LocalDateTime.now().format(DateTimeFormatter.ofPattern("H_mm_ss")) + ".csv";
        return Response.ok(output, MediaType.APPLICATION_OCTET_STREAM)
                .header("content-disposition", "attachment; filename = " + filename).build();

    }

    @GET
    @Path("statut/{id}/passe")
    public Response passerCommande(@PathParam("id") String id) throws JSONException {

        this.orderService.passerLaCommande(id);
        return Response.ok().build();
    }

    @GET
    @Path("statut/{id}/rollback")
    public Response passerCommandeEnCours(@PathParam("id") String id) throws JSONException {

        this.orderService.changerEnCommandeEnCours(id);
        return Response.ok().build();
    }

    @DELETE
    @Path("order/{id}")
    public Response deleteOrder(@PathParam("id") String id) throws JSONException {

        this.orderService.removeOrder(id);
        return Response.ok().build();
    }

    /**
     * Plan du 20/12, point 2 : une source fusionnee (lecture seule, sans ligne) ne devient pas une commande. 409 avec
     * le motif. Decision du 21/12 : la cible d'une fusion reste commandable (garde-fou en deux clics a l'ecran).
     */
    private Response refusSuggestionVerrouillee(String suggestionId, String confirme) {
        String motif = rest.service.impl.SuggestionImpl.refusVerrou(em, suggestionId);
        if (motif == null) {
            /*
             * garde-fou cote serveur (21/12) : lignes deja commandees, second clic de l'ecran exige ; rien n'est ecrit
             */
            motif = rest.service.impl.SuggestionImpl.refusGardeFou(em, suggestionId, confirme);
        }
        return motif == null ? null : Response.status(Response.Status.CONFLICT)
                .entity(new JSONObject().put("success", false).put("msg", motif).toString()).build();
    }

    @GET
    @Path("transform-order/{id}")
    public Response transformSuggestionToOrder(@PathParam("id") String id,
            @QueryParam(rest.service.impl.SuggestionImpl.PARAM_CONFIRME) String confirme) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        Response verrou = refusSuggestionVerrouillee(id, confirme);
        if (verrou != null) {
            return verrou;
        }

        this.orderService.transformSuggestionToOrder(id, tu);
        return Response.ok().build();
    }

    @POST
    @Path("merge-order")
    public Response mergeOrder(CommandeIdsDTO commandeIds) throws JSONException {

        this.orderService.mergeOrder(commandeIds);
        return Response.ok().build();
    }

    @GET
    @Path("change-grossiste")
    public Response changeGrossiste(@QueryParam(value = "orderId") String orderId,
            @QueryParam(value = "grossisteId") String grossisteId) throws JSONException {

        this.orderService.changeGrossiste(orderId, grossisteId);
        return Response.ok().build();
    }

    /**
     * Demande du 02/12 : cases a cocher de « Gestion des entrées » affichees seulement avec le droit « Entrée en stock
     * de BL en lot » (P_ENTREE_STOCK_BL_LOT, que seul le super administrateur accorde) ET le droit d'entree en stock.
     */
    @GET
    @Path("bons/entree-stock-lot/autorisation")
    public Response entreeStockLotAutorisation() {
        return Response.ok()
                .entity(new JSONObject()
                        .put("authorize", Droits.a(servletRequest, rest.service.impl.EntreeStockBlLotService.PRIVILEGE)
                                && commandeService.hasEntreeStockPrivilege())
                        .toString())
                .build();
    }

    /** Demande du 02/12 : entree en stock des BL coches ({ids: [...]}), chacun dans sa transaction ; rend le bilan. */
    @POST
    @Path("bons/entree-stock-lot")
    public Response entreeStockLot(String corps) {
        Response refus = Droits.refus(servletRequest, rest.service.impl.EntreeStockBlLotService.LIBELLE_DROIT,
                rest.service.impl.EntreeStockBlLotService.PRIVILEGE);
        if (refus != null) {
            return refus;
        }
        if (!commandeService.hasEntreeStockPrivilege()) {
            return Droits.interdit("Entrée en stock");
        }
        org.json.JSONArray ids;
        try {
            ids = new JSONObject(corps == null || corps.isBlank() ? "{}" : corps).optJSONArray("ids");
        } catch (JSONException e) {
            ids = null;
        }
        if (rest.service.impl.EntreeStockEnLot.demandes(ids, rest.service.impl.EntreeStockEnLot.PLAFOND).isEmpty()) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Cochez au moins un BL.").toString())
                    .build();
        }
        return Response.ok().entity(entreeStockBlLot.entrer(ids, Droits.utilisateur(servletRequest)).toString())
                .build();
    }

    @GET
    @Path("list-bons")
    public Response getListBons(@QueryParam(value = "query") String query, @QueryParam(value = "start") int start,
            @DefaultValue("100") @QueryParam(value = "limit") int limit, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd,
            @DefaultValue("enable") @QueryParam(value = "statut") String statut) throws JSONException {

        return Response.ok().entity(orderService.getListBons(statut, query, start, limit, dtStart, dtEnd).toString())
                .build();
    }

    @DELETE
    @Path("bon/{id}")
    public Response deleteBon(@PathParam("id") String id) throws JSONException {

        try {
            this.orderService.deleteBonLivraison(id);
        } catch (rest.service.RefusMetier e) {
            return Response.ok().entity(new JSONObject().put("success", false).put("msg", e.getMessage()).toString())
                    .build();
        }
        return Response.ok().build();
    }

    /** Plan du 12/11 : « Modifier Article » du detail d'un BL (remplace ws_transaction.jsp?mode=modifproductprice). */
    @PUT
    @Path("bon/item/{id}/prix")
    public Response modifierPrixLigneBl(@PathParam("id") String id, rest.service.dto.PrixLigneBlDTO dto)
            throws JSONException {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        if (dto == null) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Aucun prix reçu.").toString()).build();
        }
        return Response.ok().entity(orderService.modifierPrixLigneBl(id, dto, tu).toString()).build();
    }

    /**
     * Demande mobile 81 (15/12) : quantites vendue et entree par ligne du BL depuis la reference du pointage
     * ({@code reference} THEORIQUE : depuis la creation de la ligne, entree de ce BL exclue ; MACHINE : depuis
     * {@code depuis}). Memes droits que la lecture des lignes ({@code bon/items/{id}}) ; 401 sans session.
     */
    @GET
    @Path("bon/{blId}/mouvements")
    public Response mouvementsPointageBl(@PathParam("blId") String blId, @QueryParam("reference") String reference,
            @QueryParam("depuis") String depuis, @QueryParam("detailId") String detailId) {
        HttpSession session = servletRequest.getSession(false);
        TUser tu = session == null ? null : (TUser) session.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED)
                    .entity(new JSONObject().put("success", false).put("code", "SESSION").toString()).build();
        }
        return Response.ok().entity(mouvementsPeriode.pointageBl(tu, blId, reference, depuis, detailId).toString())
                .build();
    }

    @GET
    @Path("bon/items/{id}")
    public Response getBonItems(@PathParam("id") String id, @QueryParam(value = "start") int start,
            @QueryParam(value = "limit") int limit, @DefaultValue("") @QueryParam(value = "query") String query,
            @DefaultValue("ALL") @QueryParam(value = "filtre") EntreeStockDetailFiltre filtre,
            @DefaultValue("false") @QueryParam(value = "checkDatePeremption") Boolean checkDatePeremption,
            @QueryParam(value = "sort") String sort, @QueryParam(value = "dir") String dir) {

        return Response
                .ok().entity(orderService
                        .getListBonsDetails(id, query, start, limit, filtre, checkDatePeremption, sort, dir).toString())
                .build();
    }

    @PUT
    @Path("remove-lots")
    public Response removeLots(DeleteLot deleteLot) {
        this.orderService.removeLot(deleteLot);
        return Response.ok().build();
    }

    @POST
    @Path("add-lot")
    public Response addLot(AddLot addLot, @javax.ws.rs.HeaderParam("X-Client-Ref") String clientRef) {
        /* decision 12 du pharmacien : droit donne a tous les profils des menus de saisie des BL (migration 7.2.3) */
        Response refus = Droits.refus(servletRequest, Constant.LIBELLE_SCANNER_RECEPTION_BL,
                Constant.P_BL_MOBILE_SCANNER);
        if (refus != null) {
            return refus;
        }
        /*
         * D17 (reception mobile hors connexion) : la meme cle d'evenement (en-tete X-Client-Ref ou clientEventId)
         * renvoie la reponse d'origine sans enregistrer le lot une seconde fois. Sans cle : comme avant.
         */
        String cle = org.apache.commons.lang3.StringUtils.defaultIfBlank(clientRef, addLot.getClientEventId());
        try {
            return Response.ok(
                    mobileClientRefService.uneFois(cle, "ADD_LOT", () -> this.orderService.addLot(addLot), r -> null))
                    .build();
        } catch (rest.service.RefusMetier e) {
            // meme boite scannee au meme instant sur un autre terminal (D18) : rien d'enregistre
            return Response.ok(new JSONObject().put("success", false).put("code", "SERIE_DEJA_CONSOMMEE")
                    .put("msg", e.getMessage()).toString()).build();
        }
    }

    // Le segment 'famille' rend l'identifiant explicite dans l'URL : c'est l'id de l'article
    // (lg_FAMILLE_ID) dont on liste les entrees de commande.
    @GET
    @Path("produit/commande/famille/{familleId}")
    public Response getListBonsDetailsByProduits(@PathParam("familleId") String familleId,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "grossisteId") String grossisteId,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "start") int start,
            @QueryParam(value = "search") String search, @QueryParam(value = "limit") int limit) throws JSONException {

        return Response.ok().entity(orderService
                .getListBonsDetailsByProduits(familleId, search, dtStart, dtEnd, start, limit, grossisteId).toString())
                .build();
    }

    @GET
    @Path("produit/reappro-infos/{id}")
    public Response produitReapproInfos(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        String empl = (tu != null && tu.getLgEMPLACEMENTID() != null) ? tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()
                : "";
        return Response.ok().entity(orderService.produitReapproInfos(id, empl).toString()).build();
    }

    @POST
    @Path("add-free-qty")
    public Response addFreeQty(AddLot addLot) {

        return Response.ok(this.orderService.addFreeQty(addLot).toString()).build();
    }

    static final String P_BL_MODIFIER_CONTROLE_LIVRAISON = "P_BL_MODIFIER_CONTROLE_LIVRAISON";
    static final String P_BL_MODIFIER_POINTAGE = "P_BL_MODIFIER_POINTAGE";
    static final String MSG_MODIFIER_CONTROLE_LIVRAISON = "Vous n'avez pas le droit de modifier le contrôle livraison.";
    static final String MSG_MODIFIER_POINTAGE = "Vous n'avez pas le droit de modifier le pointage BL.";

    @POST
    @Path("item/checked-quantities")
    public Response addCheckedQuantity(AddCheckedQuantity addCheckedQuantity) {
        /* demande 75 : droit au profil (donne par la migration 7.6.50 a tous les roles des menus des BL) */
        Response refus = Droits.refusMessage(servletRequest, MSG_MODIFIER_CONTROLE_LIVRAISON,
                P_BL_MODIFIER_CONTROLE_LIVRAISON);
        if (refus != null) {
            return refus;
        }
        this.orderService.addCheckedQuantity(addCheckedQuantity);
        return Response.accepted().build();
    }

    @POST
    @Path("bon/items/checked-quantities")
    public Response addBonItemCheckedQuantity(AddCheckedQuantity addCheckedQuantity) {
        /* demande 75 : droit au profil (donne par la migration 7.6.50 a tous les roles des menus des BL) */
        Response refus = Droits.refusMessage(servletRequest, MSG_MODIFIER_POINTAGE, P_BL_MODIFIER_POINTAGE);
        if (refus != null) {
            return refus;
        }
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        /* demande 88 : 409 BL_OCCUPE, sans rien ecrire, si un autre terminal tient la reservation du BL */
        JSONObject occupe = receptionMobile.ecrireQuantitePointee(addCheckedQuantity,
                tu == null ? null : tu.getLgUSERID(), servletRequest.getHeader("X-Appareil"));
        return occupe == null ? Response.accepted().build() : ReceptionMobileRessource.repondre(occupe);
    }

    @GET
    @Path("export-excel-details")
    @Produces("application/vnd.ms-excel")
    public Response exportCommandeDetailsExcel(@QueryParam("id") String orderId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);

        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        byte[] data = commandeService.buildCommandeDetailsExcel(tu, orderId);

        return Response.ok(data)
                .header("Content-Disposition", "attachment; filename=\"commande_" + orderId + "_details.xls\"").build();
    }

    /** Reconciliation BL : recherche de produits, avec option « rechercher dans les desactives ». */
    @GET
    @Path("produits-reconciliation")
    public Response produitsReconciliation(@QueryParam("query") String query,
            @QueryParam("desactives") boolean desactives) {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(commandeService
                .produitsReconciliation(query, desactives, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).toString())
                .build();
    }

    @EJB
    rest.service.impl.VerificationReconciliationService verificationReconciliation;

    /**
     * Plan du 03/12, point 3b : verification des lignes a reconcilier. Corps : { lignes: [...], similarites: bool }.
     * Lecture seule.
     */
    @POST
    @Path("reconciliation/verifier")
    public Response verifierReconciliation(String corps) {
        if (servletRequest.getSession().getAttribute(Constant.AIRTIME_USER) == null) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        try {
            JSONObject j = new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
            org.json.JSONArray lignes = j.optJSONArray("lignes");
            return Response.ok().entity(verificationReconciliation
                    .verifier(lignes == null ? new org.json.JSONArray() : lignes, j.optBoolean("similarites", false))
                    .toString()).build();
        } catch (JSONException e) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Requête illisible.").toString()).build();
        }
    }

    @POST
    @Path("reconcilier-ligne")
    public Response reconcilierLigne(ReconcilierLigneDTO dto) throws JSONException {
        JSONObject json = commandeService.addLigneReconciliee(dto);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Demande du 16/12 : ligne de BL dont les codes se contredisaient. Corps : {@code orderId, traceId, familleId}. La
     * ligne (sa trace d'import : quantite, prix, UG) va sur le produit choisi, qui devient la correspondance validee du
     * code chez le grossiste de la commande (BL suivants). Une ligne n'est traitee qu'une fois.
     */
    /**
     * Demande du 16/12 (suivi, point 2) : association d'une ligne non reconnue, designee par sa trace d'import. Corps :
     * {@code orderId, traceId, familleId, field, qty, prixAchat, ug}. Une ligne n'est associee qu'une fois.
     */
    @POST
    @Path("reconciliation/associer")
    public Response associerLigneReconciliation(String corps) {
        dal.TUser u = Droits.utilisateur(servletRequest);
        if (u == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        JSONObject c = lireCorps(corps);
        if (c == null || c.optString("orderId", "").isEmpty() || c.optLong("traceId", 0) <= 0
                || c.optString("familleId", "").isEmpty()) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Requête illisible.").toString()).build();
        }
        return Response.ok()
                .entity(commandeService.associerLigne(c.getString("orderId"), c.getLong("traceId"),
                        c.getString("familleId"), c.optString("field", null), c.optInt("qty", 0),
                        c.optInt("prixAchat", 0), c.optInt("ug", 0), u.getStrLOGIN()).toString())
                .build();
    }

    /** Demande du 16/12 (suivi, point 2) : « Defaire » une association. Corps : {@code orderId, traceId}. */
    @POST
    @Path("reconciliation/defaire")
    public Response defaireLigneReconciliation(String corps) {
        dal.TUser u = Droits.utilisateur(servletRequest);
        if (u == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        JSONObject c = lireCorps(corps);
        if (c == null || c.optString("orderId", "").isEmpty() || c.optLong("traceId", 0) <= 0) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Requête illisible.").toString()).build();
        }
        return Response.ok().entity(commandeService.defaireLigne(c.getString("orderId"), c.getLong("traceId"),
                c.optString("version", null), u.getStrLOGIN()).toString()).build();
    }

    private static JSONObject lireCorps(String corps) {
        try {
            return new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
        } catch (JSONException e) {
            return null;
        }
    }

    @POST
    @Path("reconcilier-ligne-a-verifier")
    public Response reconcilierLigneAVerifier(String corps) {
        dal.TUser u = Droits.utilisateur(servletRequest);
        if (u == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        JSONObject c;
        try {
            c = new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
        } catch (JSONException e) {
            c = null;
        }
        if (c == null || c.optString("orderId", "").isEmpty() || c.optLong("traceId", 0) <= 0
                || c.optString("familleId", "").isEmpty()) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Requête illisible.").toString()).build();
        }
        return Response.ok().entity(commandeService.choisirLigneAVerifier(c.getString("orderId"), c.getLong("traceId"),
                c.getString("familleId"), u.getStrLOGIN()).toString()).build();
    }

    @javax.ejb.EJB
    private rest.service.impl.ReceptionMobileService receptionMobile;

    /** D11 : lots d'une ligne de BL, avec auteur et heure. */
    @GET
    @Path("bon/items/{detailId}/lots")
    public Response lots(@PathParam("detailId") String detailId) {
        return Droits.utilisateur(servletRequest) == null ? ReceptionMobileRessource.sansSession()
                : ReceptionMobileRessource.repondre(receptionMobile.lotsDeLigne(detailId));
    }

    /** D11 : effacer un seul lot (droit P_BL_MOBILE_CORRIGER, BL non entre en stock). */
    @javax.ws.rs.DELETE
    @Path("bon/lots/{lotId}")
    public Response supprimerLot(@PathParam("lotId") String lotId) {
        Response refus = Droits.refus(servletRequest, "Corriger la réception mobile", "P_BL_MOBILE_CORRIGER");
        return refus != null ? refus : ReceptionMobileRessource.repondre(receptionMobile.supprimerLot(lotId));
    }

    @javax.ejb.EJB
    private rest.service.mobile.MobileClientRefService mobileClientRefService;
}
