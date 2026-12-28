/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import dal.TUser;

import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.WebApplicationException;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import javax.ws.rs.core.StreamingOutput;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.SuggestionService;
import rest.service.impl.SuggestionImpl;
import rest.service.dto.ArticleCsvDTO;
import rest.service.dto.SuggestionDTO;
import rest.service.dto.SuggestionOrderDetailDTO;
import util.Constant;

/**
 * @author kkoffi
 */
@Path("v1/suggestion")
@Produces("application/json")
@Consumes("application/json")
public class SuggestionRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private SuggestionService suggestionService;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @GET
    @Path("csv")
    @Produces(MediaType.APPLICATION_OCTET_STREAM)
    public Response exportToCsv(@QueryParam("id") String suggestionId,
            @QueryParam(SuggestionImpl.PARAM_CONFIRME) String confirme) {
        /*
         * plan du 20/12, point 2 : source fusionnee (sans ligne, en lecture seule) : pas de fichier a envoyer au
         * grossiste. La cible d'une fusion reste commandable (garde-fou en deux clics a l'ecran, decision du 21/12).
         */
        String verrou = suggestionService.refusVerrou(suggestionId);
        if (verrou == null) {
            /* garde-fou cote serveur (21/12) : lignes deja commandees, second clic de l'ecran exige */
            verrou = suggestionService.refusGardeFou(suggestionId, confirme);
        }
        if (verrou != null) {
            return Response.status(Response.Status.CONFLICT).type(MediaType.TEXT_PLAIN + ";charset=UTF-8")
                    .entity(verrou).build();
        }
        StreamingOutput output = (OutputStream out) -> {
            try {
                List<ArticleCsvDTO> detailses = suggestionService.buildBySuggestion(suggestionId);
                Writer writer = new OutputStreamWriter(out, "UTF-8");

                try (CSVPrinter printer = CSVFormat.EXCEL.withDelimiter(';').withHeader(ArticleHeader.class)
                        .print(writer)) {

                    detailses.forEach(f -> {
                        try {

                            printer.printRecord(f.getCodeCip(), f.getQty());
                        } catch (IOException ex) {
                            Logger.getLogger(SuggestionRessource.class.getName()).log(Level.SEVERE, null, ex);
                        }
                    });

                }
            } catch (IOException ex) {
                throw new WebApplicationException("File Not Found !!");
            }
        };
        String filename = nomFichier(nomGrossiste(suggestionId), LocalDateTime.now());
        return Response.ok(output, MediaType.APPLICATION_OCTET_STREAM)
                .header("content-disposition", "attachment; filename = " + filename).build();

    }

    /** Plan du 27/12, point 3 : produits desactives, absents du fichier CSV (l'ecran les annonce apres l'export). */
    @GET
    @Path("{id}/csv-absents")
    @Produces(MediaType.APPLICATION_JSON)
    public Response csvAbsents(@PathParam("id") String id) {
        if (servletRequest.getSession().getAttribute(Constant.AIRTIME_USER) == null) {
            return Response
                    .ok(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        return Response
                .ok(new JSONObject().put("success", true)
                        .put("produits", new org.json.JSONArray(suggestionService.produitsHorsFichier(id))).toString())
                .build();
    }

    /** Le libelle du grossiste de la suggestion, ou null (suggestion inconnue, sans grossiste). */
    private String nomGrossiste(String suggestionId) {
        if (suggestionId == null || suggestionId.isEmpty()) {
            return null;
        }
        try {
            List<String> l = em
                    .createQuery("SELECT o.lgGROSSISTEID.strLIBELLE FROM TSuggestionOrder o"
                            + " WHERE o.lgSUGGESTIONORDERID = :id", String.class)
                    .setParameter("id", suggestionId).setMaxResults(1).getResultList();
            return l.isEmpty() ? null : l.get(0);
        } catch (RuntimeException e) {
            Logger.getLogger(SuggestionRessource.class.getName()).log(Level.WARNING,
                    "Grossiste de la suggestion introuvable : nom de fichier par defaut", e);
            return null;
        }
    }

    /**
     * Demande du 10/12 : {@code Suggestion_<grossiste>_AAAA-MM-JJ_HH-mm-ss.csv}. Le libelle du grossiste est
     * translittere (accents retires) et tout caractere hors lettres, chiffres et tiret devient « _ ».
     */
    static String nomFichier(String grossiste, LocalDateTime quand) {
        String base = grossiste == null ? "" : grossiste;
        String sansAccents = Normalizer.normalize(base, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        String propre = sansAccents.replaceAll("[^A-Za-z0-9-]+", "_").replaceAll("_+", "_").replaceAll("^_+|_+$", "");
        if (propre.length() > 60) {
            propre = propre.substring(0, 60).replaceAll("_+$", "");
        }
        if (propre.isEmpty()) {
            propre = "grossiste";
        }
        return "Suggestion_" + propre + "_" + quand.format(DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss")) + ".csv";
    }

    enum ArticleHeader {
        CIP, QTE
    }

    @GET
    @Path("qty-detail/{id}")
    public Response tvastatCriterion(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = suggestionService.findCHDetailStock(id, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(json.toString()).build();
    }

    @DELETE
    @Path("item/{id}")
    public Response delete(@PathParam("id") String id) throws JSONException {

        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        /* Copiee dans les produits retires (recuperables) au nom de l'utilisateur connecte. */
        try {
            this.suggestionService.removeItem(id, tu == null ? null : tu.getLgUSERID());
        } catch (rest.service.impl.SaisieSuggestionRefusee e) {
            /* plan du 20/12, point 2 : ligne d'une suggestion en lecture seule */
            return refus(e);
        }
        return Response.ok().build();
    }

    @GET
    @Path("amount/{id}")
    public Response getSuggestionAmount(@PathParam("id") String id) throws JSONException {

        return Response.ok().entity(new JSONObject(this.suggestionService.getSuggestionAmount(id)).toString()).build();
    }

    @POST
    @Path("item/add")
    public Response addItem(SuggestionOrderDetailDTO suggestionOrderDetail) throws JSONException {

        try {
            this.suggestionService.addItem(suggestionOrderDetail);
        } catch (rest.service.impl.SaisieSuggestionRefusee e) {
            return refus(e);
        }
        // plan du 08/11 (11.1) : rang du produit dans la liste triee, pour que l'ecran affiche la page qui le contient
        int rang = this.suggestionService.rangDansSuggestion(suggestionOrderDetail.getSuggestionId(),
                suggestionOrderDetail.getFamilleId());
        return Response.ok().entity(new JSONObject().put("success", true).put("rang", rang)
                .put("suggestionId", suggestionOrderDetail.getSuggestionId()).toString()).build();
    }

    @POST
    @Path("item/update-seuil")
    public Response updateItemSeuil(SuggestionOrderDetailDTO suggestionOrderDetail) {

        try {
            this.suggestionService.updateItemSeuil(suggestionOrderDetail);
        } catch (rest.service.impl.SaisieSuggestionRefusee e) {
            return refus(e);
        }
        return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();
    }

    @POST
    @Path("item/update-qte-cmde")
    public Response updateItemQteCmde(SuggestionOrderDetailDTO suggestionOrderDetail) {
        /* plaque, 15/12 : une quantite vide donnait une erreur 500 ; refus explicite, rien n'est ecrit */
        String refus = rest.service.impl.SuggestionImpl
                .refusQuantiteCommande(suggestionOrderDetail == null ? null : suggestionOrderDetail.getQte());
        if (refus != null) {
            return Response.status(Response.Status.BAD_REQUEST).entity(ResultFactory.getFailResult(refus)).build();
        }
        try {
            this.suggestionService.updateItemQteCmde(suggestionOrderDetail);
        } catch (rest.service.impl.SaisieSuggestionRefusee e) {
            return refus(e);
        }
        return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();
    }

    @POST
    @Path("item/update-prixachat")
    public Response updateItemQtePrixPaf(SuggestionOrderDetailDTO suggestionOrderDetail) {

        try {
            this.suggestionService.updateItemQtePrixPaf(suggestionOrderDetail);
        } catch (rest.service.impl.SaisieSuggestionRefusee e) {
            return refus(e);
        }
        return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();
    }

    @POST
    @Path("item/update-prixvente")
    public Response updateItemQtePrixVente(SuggestionOrderDetailDTO suggestionOrderDetail) {

        try {
            this.suggestionService.updateItemQtePrixVente(suggestionOrderDetail);
        } catch (rest.service.impl.SaisieSuggestionRefusee e) {
            return refus(e);
        }
        return Response.ok().entity(ResultFactory.getSuccessResultMsg()).build();
    }

    /** Saisie refusee (16/12) : 400 avec le message, rien n'est ecrit. */
    private static Response refus(rest.service.impl.SaisieSuggestionRefusee e) {
        return Response.status(Response.Status.BAD_REQUEST).entity(ResultFactory.getFailResult(e.getMessage())).build();
    }

    @POST
    @Path("add")
    public Response create(SuggestionDTO suggestion) {
        try {
            return Response.ok().entity(new JSONObject(this.suggestionService.create(suggestion)).toString()).build();
        } catch (rest.service.impl.SaisieSuggestionRefusee e) {
            return refus(e);
        }
    }

    @GET
    @Path("list")
    public Response findAll(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query, @QueryParam(value = "statut") String statut) {

        return Response.ok().entity(this.suggestionService.fetch(query, statut, start, limit).toString()).build();
    }

    /** Dernier produit traite (plan d'octobre 1.3) : statut « Clôturée ». */
    @POST
    @Path("{id}/cloturer")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response cloturer(@PathParam("id") String id) {
        if (servletRequest.getSession().getAttribute(Constant.AIRTIME_USER) == null) {
            return Response
                    .ok(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        return Response.ok(suggestionService.cloturer(id).toString()).build();
    }

    /** Statut « Commandée » : apres le fichier CSV, ou marque a la main (mode CSV ou MANUEL). */
    @POST
    @Path("{id}/commandee")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response commandee(@PathParam("id") String id, @QueryParam("mode") String mode,
            @QueryParam(SuggestionImpl.PARAM_CONFIRME) String confirme) {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response
                    .ok(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        /* garde-fou cote serveur (21/12) : lignes deja commandees, second clic de l'ecran exige ; rien n'est ecrit */
        String garde = suggestionService.refusGardeFou(id, confirme);
        if (garde != null) {
            return Response.status(Response.Status.CONFLICT).entity(
                    new JSONObject().put("success", false).put("code", "GARDE_FOU").put("msg", garde).toString())
                    .build();
        }
        String m = SuggestionService.MODE_COMMANDE_PHARMAML.equals(mode) ? SuggestionService.MODE_COMMANDE_MANUEL
                : mode;
        return Response.ok(suggestionService.marquerCommandee(id, m, null, tu).toString()).build();
    }

    @GET
    @Path("diagnostic")
    public Response diagnostic(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query, @QueryParam(value = "manques") String manques)
            throws JSONException {

        int pageSize = limit > 0 ? limit : 20;
        // manques=1 : liste des produits au seuil absents de toute suggestion auto active, avec la cause
        if ("1".equals(manques) || "true".equals(manques)) {
            return Response.ok().entity(this.suggestionService.diagnosticManques(start, pageSize).toString()).build();
        }
        return Response.ok().entity(this.suggestionService.diagnosticProduit(query, start, pageSize).toString())
                .build();
    }

    /**
     * Crée/alimente la suggestion auto pour les produits donnés (liste d'identifiants), ou pour tous les produits au
     * seuil non suggérés si la liste est vide. Les produits bloqués sont ignorés (mêmes contrôles que la vente).
     */
    @POST
    @Path("diagnostic/creer")
    public Response creerDepuisDiagnostic(List<String> famillesIds) throws JSONException {

        return Response.ok().entity(this.suggestionService.creerSuggestionDepuisDiagnostic(famillesIds).toString())
                .build();
    }

    @GET
    @Path("set-pending/{id}")
    public Response setToPending(@PathParam("id") String id) throws JSONException {

        this.suggestionService.setToPending(id);
        return Response.ok().build();
    }

    @GET
    @Path("list/items")
    public Response fetchItems(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String search, @QueryParam(value = "orderId") String orderId) {

        return Response.ok().entity(this.suggestionService.fetchItems(orderId, search, start, limit).toString())
                .build();
    }

    @DELETE
    @Path("suggestion/{id}")
    public Response deleteSuggestion(@PathParam("id") String id) throws JSONException {

        rest.service.impl.RepriseInterblocage.executer("Suppression d'une suggestion",
                () -> this.suggestionService.deleteSuggestion(id));
        return Response.ok().build();
    }

    @GET
    @Path("change-grossiste")
    public Response changeGrossiste(@QueryParam(value = "suggestionId") String suggestionId,
            @QueryParam(value = "grossisteId") String grossisteId) throws JSONException {

        boolean resp = this.suggestionService.changeGrossiste(suggestionId, grossisteId);
        return Response.ok(new JSONObject().put("response", resp).toString()).build();
    }

    @GET
    @Path("merge-suggestion")
    public Response mergeSuggestion(@QueryParam(value = "suggestionId") String suggestionId,
            @QueryParam(value = "grossisteId") String grossisteId) throws JSONException {

        this.suggestionService.mergeSuggestion(suggestionId, grossisteId);
        return Response.ok().build();
    }

    /** Creation d'une suggestion VIDE de type manuelle (lot 3). */
    @POST
    @Path("create-manuelle")
    public Response createManuelle(@QueryParam(value = "grossisteId") String grossisteId) {
        return Response.ok().entity(this.suggestionService.createSuggestionManuelle(grossisteId).toString()).build();
    }

    /** Plan du 17/12, point 11 : nombre de produits de la suggestion deja presents dans une autre suggestion. */
    @GET
    @Path("{id}/deja-en-suggestion")
    public Response dejaEnSuggestion(@PathParam("id") String id) {
        return Response.ok(this.suggestionService.dejaEnSuggestion(id).toString()).build();
    }

    /**
     * Decision du 21/12 : texte du garde-fou d'une cible qui contient des lignes deja commandees (« Contient des lignes
     * déjà commandées le … (CSV) — cliquer encore pour commander »), vide sinon. Lu par l'ecran de la suggestion
     * ouverte avant d'exporter ou de commander par PharmaML.
     */
    @GET
    @Path("{id}/garde-fou")
    public Response gardeFou(@PathParam("id") String id) {
        return Response
                .ok(new JSONObject().put("success", true).put("texte", this.suggestionService.gardeFou(id)).toString())
                .build();
    }

    /** Plan du 17/12, point 11 : les retire (recuperables) ; {@code attendu} = nombre affiche dans le bouton. */
    @POST
    @Path("{id}/retirer-deja-en-suggestion")
    public Response retirerDejaEnSuggestion(@PathParam("id") String id, @QueryParam("attendu") int attendu) {
        TUser u = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        if (u == null) {
            return Response
                    .ok(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        return Response.ok(this.suggestionService.retirerDejaEnSuggestion(id, attendu, u).toString()).build();
    }

    /** Fusion des suggestions cochees, sur le modele de la fusion des commandes en cours (lot 3). */
    @POST
    @Path("merge-selection")
    public Response mergeSelection(commonTasks.dto.SuggestionIdsDTO ids) {
        return Response.ok()
                .entity(this.suggestionService.mergeSuggestionSelection(ids == null ? null : ids.getSuggestionId(),
                        ids == null ? null : ids.getGrossisteId()).toString())
                .build();
    }

    /**
     * Eclate une suggestion en plusieurs, decoupees par nombre de lignes (retour du 17/09, point 8).
     *
     * <p>
     * Le nombre de morceaux est celui que l'operateur a saisi. Les controles - suggestion deja commandee, nombre
     * inferieur a deux, nombre superieur au nombre de lignes - sont faits par le service, qui rend un message explicite
     * plutot qu'un refus muet.
     */
    @POST
    @Path("eclater")
    /*
     * FORM_URLENCODED comme le service « clean » voisin, et parametres dans l'URL : la classe declare
     *
     * @Consumes("application/json") au niveau du type, et un POST sans corps JSON se ferait refuser en 415 - l'appelant
     * recevrait une page HTML d'erreur au lieu d'un message.
     */
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response eclater(@QueryParam("suggestionId") String suggestionId,
            @DefaultValue("0") @QueryParam("nombre") int nombre) {
        return Response.ok().entity(this.suggestionService.eclaterSuggestion(suggestionId, nombre).toString()).build();
    }

    @POST
    @Path("clean")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response cleanSuggestion(@QueryParam("suggestionId") String suggestionId) {
        HttpSession session = servletRequest.getSession();

        // On utilise maintenant la constante que tu as trouvée
        TUser user = (TUser) session.getAttribute(Constant.AIRTIME_USER); // Utilisateur

        if (user == null) {
            return Response.status(Response.Status.UNAUTHORIZED).entity(
                    new JSONObject().put("success", false).put("message", "Utilisateur non authentifié.").toString())
                    .build();
        }

        if (suggestionId == null || suggestionId.isEmpty()) {
            return Response.status(Response.Status.BAD_REQUEST).entity(new JSONObject().put("success", false)
                    .put("message", "L'identifiant de la suggestion est requis.").toString()).build();
        }

        suggestionService.cleanSuggestion(suggestionId, user);
        return Response.ok(new JSONObject().put("success", true).toString()).build();
    }

    /**
     * Plan du 08/11, point 11.5 : appele a l'ouverture d'une suggestion. Parametre KEY_NETTOYER_SUGGESTION_OUVERTURE a
     * 1 : nettoyage (meme regle que le bouton), « retires » = lignes sorties ; a 0 : « actif » faux, rien n'est fait.
     */
    @POST
    @Path("ouverture")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response ouverture(@QueryParam("suggestionId") String suggestionId) {
        TUser user = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        if (user == null) {
            return Response
                    .ok(new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        if (suggestionId == null || suggestionId.isEmpty()) {
            return Response.ok(new JSONObject().put("success", false)
                    .put("message", "L'identifiant de la suggestion est requis.").toString()).build();
        }
        int n = suggestionService.nettoyerALOuverture(suggestionId, user);
        JSONObject r = new JSONObject().put("success", true).put("actif", n >= 0).put("retires", Math.max(n, 0));
        /*
         * plan du 21/11, point 4.1 : sans nettoyage automatique, combien de produits le bandeau proposerait de retirer
         */
        r.put("aNettoyer", n >= 0 ? 0 : suggestionService.compterANettoyer(suggestionId, user));
        return Response.ok(r.toString()).build();
    }

}
