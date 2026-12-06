package rest;

import dal.TUser;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.kit.KitEtatService;
import rest.service.kit.KitService;

/**
 * Vente par kit (05/12/2026) : menu « Kits ». Lecture avec le droit P_SM_KITS (ou P_KIT_GERER, P_KIT_MODIFIER) ;
 * creation et activation avec P_KIT_GERER. Retour du 06/12/2026 (point 3) : modification d'un kit existant (nouvelle
 * version s'il a deja servi) et suppression (meme deja vendu) avec le droit dedie P_KIT_MODIFIER, accorde par la
 * migration V8.3.2 aux profils qui avaient P_KIT_GERER. API REST seulement.
 */
@Path("v1/kits")
@Produces("application/json")
@Consumes("application/json")
public class KitRessource {

    public static final String PRIVILEGE_VOIR = "P_SM_KITS";
    public static final String PRIVILEGE_GERER = "P_KIT_GERER";
    public static final String PRIVILEGE_MODIFIER = "P_KIT_MODIFIER";
    private static final String LIBELLE_VOIR = "Kits : consulter";
    private static final String LIBELLE_GERER = "Kits : créer, activer, désactiver";
    private static final String LIBELLE_MODIFIER = "Kits : modifier et supprimer un kit existant";

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private KitService kitService;
    @EJB
    private KitEtatService kitEtatService;

    private static Response ok(JSONObject o) {
        return Response.ok().entity(o.toString()).build();
    }

    private TUser u() {
        return Droits.utilisateur(servletRequest);
    }

    @GET
    public Response lister(@QueryParam("query") String query, @QueryParam("archives") boolean archives) {
        Response r = Droits.refus(servletRequest, LIBELLE_VOIR, PRIVILEGE_VOIR, PRIVILEGE_GERER, PRIVILEGE_MODIFIER);
        return r != null ? r
                : ok(kitService.lister(u(), query, archives).put("peutGerer", Droits.a(servletRequest, PRIVILEGE_GERER))
                        .put("peutModifier", Droits.a(servletRequest, PRIVILEGE_MODIFIER)));
    }

    /** Etat des ventes par kit (lecture seule) : periode Du / Au (AAAA-MM-JJ), etat, recherche, pagination. */
    @GET
    @Path("ventes")
    public Response ventes(@QueryParam("du") String du, @QueryParam("au") String au,
            @QueryParam("statut") String statut, @QueryParam("query") String query, @QueryParam("start") int start,
            @QueryParam("limit") int limit) {
        Response r = Droits.refus(servletRequest, LIBELLE_VOIR, PRIVILEGE_VOIR, PRIVILEGE_GERER, PRIVILEGE_MODIFIER);
        return r != null ? r : ok(kitEtatService.lister(u(), du, au, statut, query, start, limit));
    }

    @GET
    @Path("ventes/{id}")
    public Response venteDetail(@PathParam("id") String id) {
        Response r = Droits.refus(servletRequest, LIBELLE_VOIR, PRIVILEGE_VOIR, PRIVILEGE_GERER, PRIVILEGE_MODIFIER);
        return r != null ? r : ok(kitEtatService.detail(u(), id));
    }

    @GET
    @Path("{id}")
    public Response detail(@PathParam("id") Long id) {
        Response r = Droits.refus(servletRequest, LIBELLE_VOIR, PRIVILEGE_VOIR, PRIVILEGE_GERER, PRIVILEGE_MODIFIER);
        return r != null ? r : ok(kitService.detail(u(), id));
    }

    @POST
    public Response creer(String corps) {
        Response r = Droits.refus(servletRequest, LIBELLE_GERER, PRIVILEGE_GERER);
        return r != null ? r : ok(kitService.enregistrer(u(), null, new JSONObject(corps)));
    }

    @PUT
    @Path("{id}")
    public Response modifier(@PathParam("id") Long id, String corps) {
        Response r = Droits.refus(servletRequest, LIBELLE_MODIFIER, PRIVILEGE_MODIFIER);
        return r != null ? r : ok(kitService.enregistrer(u(), id, new JSONObject(corps)));
    }

    @POST
    @Path("{id}/activer")
    public Response activer(@PathParam("id") Long id, @QueryParam("actif") boolean actif) {
        Response r = Droits.refus(servletRequest, LIBELLE_GERER, PRIVILEGE_GERER, PRIVILEGE_MODIFIER);
        return r != null ? r : ok(kitService.activer(u(), id, actif));
    }

    @DELETE
    @Path("{id}")
    public Response supprimer(@PathParam("id") Long id) {
        Response r = Droits.refus(servletRequest, LIBELLE_MODIFIER, PRIVILEGE_MODIFIER);
        return r != null ? r : ok(kitService.supprimer(u(), id));
    }
}
