package rest;

import dal.TUser;
import javax.ejb.EJB;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.Response;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.CommandeService;
import rest.service.impl.achats.LivreNonFactureService;

/**
 * Livre non facture (25/12) : declaration sur une ligne de BL ouvert (droit de l'entree en stock), puis facture recue
 * ou reprise par le grossiste (menu « Livré non facturé », droit P_SM_LIVRE_NON_FACTURE).
 */
@Path("v1/livre-non-facture")
@Produces("application/json")
@Consumes("application/json")
public class LivreNonFactureRessource {

    static final String DROIT = "P_SM_LIVRE_NON_FACTURE";
    static final String DROIT_RETOUR = util.DateConverter.P_VALIDER_RETOUR_FRS;
    static final String LIBELLE = "Livré non facturé";

    @Context
    private HttpServletRequest servletRequest;
    @EJB
    private LivreNonFactureService service;
    @EJB
    private CommandeService commandeService;

    /** Corps {"quantite": 3} ; 0 retire la declaration. */
    @PUT
    @Path("lignes-bl/{detailId}")
    public Response declarer(@PathParam("detailId") String detailId, String corps) {
        TUser u = Droits.utilisateur(servletRequest);
        if (u == null) {
            return Droits.refus(servletRequest, LIBELLE, DROIT);
        }
        if (!commandeService.hasEntreeStockPrivilege()) {
            return ok(refus("Vous n'avez pas le privilège requis pour faire une entrée en stock"));
        }
        Integer quantite = null;
        try {
            quantite = new java.math.BigDecimal(corps(corps).get("quantite").toString().trim()).intValueExact();
        } catch (JSONException | ArithmeticException | NumberFormatException e) {
            /* quantite absente ou illisible : refusee par le service */
        }
        return ok(service.declarer(detailId, quantite, u));
    }

    @GET
    @Path("a-regulariser")
    public Response aRegulariser(@QueryParam("grossisteId") String grossisteId, @QueryParam("query") String recherche,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.aRegulariser(grossisteId, recherche, start, limit,
                Droits.utilisateur(servletRequest).getLgEMPLACEMENTID().getLgEMPLACEMENTID()));
    }

    @GET
    @Path("operations")
    public Response operations(@QueryParam("grossisteId") String grossisteId, @QueryParam("query") String recherche,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.operations(grossisteId, recherche, start, limit));
    }

    @GET
    @Path("grossistes")
    public Response grossistes() {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.grossistes());
    }

    /* ---------------------------------------------- constats remis au grossiste (suite du plan du 27/12, point 6) */

    @EJB
    private rest.service.impl.achats.ConstatLivraisonService constats;
    @EJB
    private rest.report.ReportUtil reportUtil;

    private String emplacement() {
        return Droits.utilisateur(servletRequest).getLgEMPLACEMENTID().getLgEMPLACEMENTID();
    }

    @GET
    @Path("constats")
    public Response constats(@QueryParam("grossisteId") String grossisteId, @QueryParam("query") String recherche,
            @QueryParam("etat") String etat, @DefaultValue("0") @QueryParam("start") int start,
            @DefaultValue("20") @QueryParam("limit") int limit) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(constats.lister(emplacement(), grossisteId, recherche, etat, start, limit));
    }

    /** Listes de la saisie : grossistes actifs et motifs. */
    @GET
    @Path("constats/listes")
    public Response listesConstat() {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        org.json.JSONArray motifs = new org.json.JSONArray();
        rest.service.impl.achats.ConstatLivraisonService.MOTIFS
                .forEach((k, v) -> motifs.put(new JSONObject().put("id", k).put("libelle", v)));
        return ok(new JSONObject().put("success", true).put("grossistes", constats.grossistes()).put("motifs", motifs));
    }

    @GET
    @Path("constats/produits")
    public Response produitsConstat(@QueryParam("query") String recherche) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus
                : ok(new JSONObject().put("success", true).put("data", constats.produits(recherche)));
    }

    @GET
    @Path("constats/{id}")
    public Response constat(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        JSONObject c = constats.lire(id, emplacement());
        return ok(c == null ? refus("Constat introuvable.") : new JSONObject().put("success", true).put("data", c));
    }

    @POST
    @Path("constats")
    public Response enregistrerConstat(String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(constats.enregistrer(corps(corps), Droits.utilisateur(servletRequest)));
    }

    @POST
    @Path("constats/{id}/annuler")
    public Response annulerConstat(@PathParam("id") String id, String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(constats.annuler(id, versionLue(corps), Droits.utilisateur(servletRequest)));
    }

    /** Demande du 28/12, point 5 : marque ce qui a ete retourne au grossiste. */
    @POST
    @Path("constats/{id}/retours")
    public Response marquerRetour(@PathParam("id") String id, String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(constats.marquerRetour(id, corps(corps), Droits.utilisateur(servletRequest)));
    }

    /** Version affichee par l'ecran ; corps absent ou illisible : 0, donc refus. */
    private static int versionLue(String corps) {
        try {
            return new JSONObject(corps).optInt("version", 0);
        } catch (org.json.JSONException | NullPointerException e) {
            return 0;
        }
    }

    /** PDF a remettre au grossiste (rp_constat_livraison). Rend {success, url}. */
    @GET
    @Path("constats/{id}/pdf")
    public Response pdfConstat(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        JSONObject c = constats.lire(id, emplacement());
        if (c == null) {
            return ok(refus("Constat introuvable."));
        }
        java.util.Map<String, Object> p = reportUtil.officineData(Droits.utilisateur(servletRequest));
        p.put("P_NUMERO", c.getString("numero"));
        p.put("P_GROSSISTE", c.optString("grossiste"));
        p.put("P_TRANSMIS_LE", c.getString("transmisLe"));
        p.put("P_LIVREUR", c.optString("livreur"));
        p.put("P_BL", c.optString("bl"));
        p.put("P_COMMENTAIRE", c.optString("commentaire"));
        p.put("P_AUTEUR", c.optString("auteur"));
        p.put("P_ANNULE", c.optString("annule"));
        p.put("P_TOTAL", c.getInt("produits") + " produit(s), " + c.getInt("boites") + " boîte(s)");
        java.util.List<commonTasks.dto.LigneConstatDTO> lignes = new java.util.ArrayList<>();
        for (int i = 0; i < c.getJSONArray("lignes").length(); i++) {
            JSONObject l = c.getJSONArray("lignes").getJSONObject(i);
            lignes.add(new commonTasks.dto.LigneConstatDTO(i + 1, l.getString("cip"), l.getString("nom"),
                    l.getInt("quantite"), l.getString("motifLibelle")));
        }
        String url = reportUtil.buildReport(p, "rp_constat_livraison", lignes);
        return ok(reportUtil.editionEcrite(url) ? new JSONObject().put("success", true).put("url", url)
                : refus("Le PDF n'a pas pu être généré."));
    }

    @POST
    @Path("factures")
    public Response facturer(String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.facturer(corps(corps), Droits.utilisateur(servletRequest)));
    }

    @POST
    @Path("factures/{id}/annuler")
    public Response annulerFacture(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        return refus != null ? refus : ok(service.annulerFacture(id, Droits.utilisateur(servletRequest)));
    }

    @POST
    @Path("reprises")
    public Response reprendre(String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus == null) {
            /* la reprise sort du stock aussitot : meme droit que la validation d'un retour fournisseur */
            refus = Droits.refus(servletRequest, "Valider un retour fournisseur", DROIT_RETOUR);
        }
        return refus != null ? refus : ok(service.reprendre(corps(corps), Droits.utilisateur(servletRequest)));
    }

    private static JSONObject corps(String corps) {
        try {
            return new JSONObject(corps == null || corps.isBlank() ? "{}" : corps);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    private static Response ok(JSONObject o) {
        return Response.ok(o.toString()).build();
    }
}
