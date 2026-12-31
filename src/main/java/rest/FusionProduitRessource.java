package rest;

import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.impl.fusion.FusionProduitService;

/**
 * Fusion de produits (notice docs/notices/NOTICE_FUSION_PRODUITS.md) : lecture des deux fiches, apercu chiffre,
 * execution, annulation et historique. Droit P_FUSION_PRODUIT pour ecrire ; la lecture de l'historique (bandeau de la
 * fiche source, historique de la cible) est ouverte a tout utilisateur connecte.
 */
@Path("v1/fusion-produit")
@Produces("application/json")
@Consumes("application/json")
public class FusionProduitRessource {

    public static final String P_FUSION_PRODUIT = "P_FUSION_PRODUIT";
    private static final String LIBELLE = "Fusionner des produits";

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private FusionProduitService fusionProduitService;

    private static Response json(JSONObject o) {
        return Response.ok().entity(o.toString()).build();
    }

    private static JSONObject corps(String corps) {
        try {
            return corps == null || corps.isBlank() ? new JSONObject() : new JSONObject(corps);
        } catch (RuntimeException e) {
            return new JSONObject();
        }
    }

    @GET
    @Path("droits")
    public Response droits() {
        if (Droits.utilisateur(servletRequest) == null) {
            return Droits.refus(servletRequest, LIBELLE);
        }
        return json(new JSONObject().put("success", true).put("fusion", Droits.a(servletRequest, P_FUSION_PRODUIT)));
    }

    @GET
    @Path("fiche/{id}")
    public Response fiche(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, P_FUSION_PRODUIT);
        return refus != null ? refus : json(fusionProduitService.ficheEcran(id));
    }

    @GET
    @Path("recherche")
    public Response recherche(@QueryParam("query") String q) {
        Response refus = Droits.refus(servletRequest, LIBELLE, P_FUSION_PRODUIT);
        return refus != null ? refus : json(fusionProduitService.recherche(q));
    }

    @POST
    @Path("apercu")
    public Response apercu(String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE, P_FUSION_PRODUIT);
        if (refus != null) {
            return refus;
        }
        refus = refusEmplacement();
        if (refus != null) {
            return refus;
        }
        JSONObject p = corps(corps);
        return json(fusionProduitService.apercu(p.optString("sourceId", null), p.optString("cibleId", null), p));
    }

    @POST
    @Path("executer")
    public Response executer(String corps) {
        Response refus = Droits.refus(servletRequest, LIBELLE, P_FUSION_PRODUIT);
        if (refus != null) {
            return refus;
        }
        refus = refusEmplacement();
        if (refus != null) {
            return refus;
        }
        JSONObject p = corps(corps);
        return json(fusionProduitService.executer(Droits.utilisateur(servletRequest), p.optString("sourceId", null),
                p.optString("cibleId", null), p));
    }

    @POST
    @Path("annuler/{id}")
    public Response annuler(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, "Annuler une fusion de produits", P_FUSION_PRODUIT);
        if (refus != null) {
            return refus;
        }
        refus = refusEmplacement();
        if (refus != null) {
            return refus;
        }
        return json(fusionProduitService.annuler(Droits.utilisateur(servletRequest), id));
    }

    /**
     * Codex 5, point 14 : comme l'ecran (raccourci de la fiche article reserve a l'officine), la fusion touche le stock
     * de tous les emplacements ; un utilisateur d'un depot ne la lance ni ne l'annule, meme par un appel direct.
     */
    private Response refusEmplacement() {
        String msg = FusionProduitService.refusEmplacement(Droits.utilisateur(servletRequest));
        return msg == null ? null : json(
                new JSONObject().put("success", false).put("msg", msg).put("refus", new org.json.JSONArray().put(msg)));
    }

    @GET
    @Path("historique/{id}")
    public Response historique(@PathParam("id") String id) {
        if (Droits.utilisateur(servletRequest) == null) {
            return Droits.refus(servletRequest, "Historique des fusions");
        }
        return json(fusionProduitService.historique(id));
    }
}
