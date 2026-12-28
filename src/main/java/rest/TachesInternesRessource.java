package rest;

import dal.TPrivilege;
import dal.TUser;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.impl.TacheInterneService;
import util.CommonUtils;
import util.Constant;

/**
 * Plan du 14/12, point 9 : taches internes creees a la vente (menu « Tâches en attente », pastille de l'en-tete).
 * Lecture et traitement reserves au droit du menu ; sans le droit, la pastille de l'en-tete reste cachee.
 */
@Path("v1/taches-internes")
@Produces("application/json")
public class TachesInternesRessource {

    private static final Logger LOG = Logger.getLogger(TachesInternesRessource.class.getName());
    public static final String P_MENU = "P_SM_TACHES_INTERNES";

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private TacheInterneService service;

    @SuppressWarnings("unchecked")
    private TUser autorise(JSONObject[] refus) {
        HttpSession s = servletRequest.getSession(false);
        TUser u = s == null ? null : (TUser) s.getAttribute(Constant.AIRTIME_USER);
        if (u == null) {
            refus[0] = new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE);
            return null;
        }
        if (!CommonUtils.hasAuthorityByName((List<TPrivilege>) s.getAttribute(Constant.USER_LIST_PRIVILEGE), P_MENU)) {
            refus[0] = new JSONObject().put("success", false).put("interdit", true).put("message",
                    "Vous n'avez pas le droit de voir les tâches en attente.");
            return null;
        }
        return u;
    }

    private static String emplacement(TUser u) {
        return u.getLgEMPLACEMENTID() == null ? null : u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
    }

    @GET
    public Response liste(@QueryParam("statut") String statut, @QueryParam("type") String type,
            @QueryParam("du") String du, @QueryParam("au") String au, @QueryParam("start") Integer start,
            @QueryParam("limit") Integer limit, @QueryParam("sort") String sort,
            @QueryParam("chercher") String chercher) {
        JSONObject[] refus = new JSONObject[1];
        TUser u = autorise(refus);
        if (u == null) {
            return Response.ok(refus[0].toString()).build();
        }
        /* sans « limit » : la liste d'avant (2 000 au plus) ; par pages : toutes */
        boolean entiere = limit == null || limit <= 0;
        JSONObject liste = service.liste(statut, type, du, au, emplacement(u), entiere ? 2000 : 50000);
        return Response.ok((entiere ? liste
                : rest.service.impl.taches.PageTaches.page(liste, start == null ? 0 : start, limit, sort, chercher))
                        .toString())
                .build();
    }

    @GET
    @Path("compteur")
    public Response compteur() {
        JSONObject[] refus = new JSONObject[1];
        TUser u = autorise(refus);
        if (u == null) {
            return Response.ok(refus[0].toString()).build();
        }
        return Response.ok(service.compteur(emplacement(u)).toString()).build();
    }

    @GET
    @Path("rapport")
    public Response rapport(@QueryParam("du") String du, @QueryParam("au") String au) {
        JSONObject[] refus = new JSONObject[1];
        if (autorise(refus) == null) {
            return Response.ok(refus[0].toString()).build();
        }
        return Response.ok(service.rapport(du, au).toString()).build();
    }

    /**
     * Plan du 17/12, point 1 : « Vider les tâches » : {ids: [...]} = les taches en attente affichees passent FAITE ;
     * rend le nombre de taches videes.
     */
    @POST
    @Path("vider")
    @Consumes("application/json")
    public Response vider(String corps) {
        JSONObject[] refus = new JSONObject[1];
        TUser u = autorise(refus);
        if (u == null) {
            return Response.ok(refus[0].toString()).build();
        }
        java.util.List<String> ids = new java.util.ArrayList<>();
        try {
            org.json.JSONArray a = new JSONObject(corps == null || corps.trim().isEmpty() ? "{}" : corps)
                    .optJSONArray("ids");
            for (int i = 0; a != null && i < a.length(); i++) {
                ids.add(a.optString(i, null));
            }
        } catch (Exception e) {
            return Response.ok(new JSONObject().put("success", false).put("message", "Demande illisible.").toString())
                    .build();
        }
        try {
            return Response.ok(service.vider(ids, u).toString()).build();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Taches internes non videes", e);
            return Response
                    .ok(new JSONObject().put("success", false)
                            .put("message", "Les tâches n'ont pas pu être vidées : rien n'a été modifié.").toString())
                    .build();
        }
    }

    /**
     * « Fait » : {reporterPrix: true|false} (prix modifie seulement ; vrai par defaut), prixFicheVu (facultatif) : prix
     * de la fiche affiche au moment du choix ; s'il a change, rien n'est fait.
     */
    @POST
    @Path("{id}/faite")
    @Consumes("application/json")
    public Response faite(@PathParam("id") String id, String corps) {
        JSONObject[] refus = new JSONObject[1];
        TUser u = autorise(refus);
        if (u == null) {
            return Response.ok(refus[0].toString()).build();
        }
        boolean reporter = true;
        Integer prixFicheVu = null;
        Long tvaVue = null;
        try {
            JSONObject c = new JSONObject(corps == null || corps.trim().isEmpty() ? "{}" : corps);
            reporter = c.optBoolean("reporterPrix", true);
            if (c.has("prixFicheVu") && !c.isNull("prixFicheVu")) {
                prixFicheVu = c.getInt("prixFicheVu");
            }
            if (c.has("tvaVue") && !c.isNull("tvaVue")) {
                tvaVue = c.getLong("tvaVue");
            }
        } catch (Exception e) {
            return Response.ok(new JSONObject().put("success", false).put("message", "Demande illisible.").toString())
                    .build();
        }
        try {
            String bon = rest.service.impl.taches.TachesInternes.bonVise(id);
            if (bon != null) {
                JSONObject r = service.garderTva(bon, tvaVue, u);
                TacheInterneService.oublierCompteTva();
                return Response.ok(r.toString()).build();
            }
            return Response.ok(service.faite(id, reporter, prixFicheVu, u).toString()).build();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Tache interne " + id + " non traitee", e);
            return Response
                    .ok(new JSONObject().put("success", false)
                            .put("message", "La tâche n'a pas pu être traitée : rien n'a été modifié.").toString())
                    .build();
        }
    }
}
