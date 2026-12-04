package rest;

import dal.TUser;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.FormParam;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.UtilisateurService;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 * Administration des utilisateurs en REST : liste, creation, modification et reinitialisation de mot de passe. Remplace
 * les JSP webservices/sm_user/utilisateur (formats JSON et hachage de mot de passe identiques).
 */
@Path("v1/utilisateurs")
@Produces("application/json")
@Consumes("application/json")
public class UtilisateurRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private UtilisateurService utilisateurService;

    private TUser currentUser() {
        return (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
    }

    private Response deconnecte() {
        return Response.ok().entity(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                .put("errors", Constant.DECONNECTED_MESSAGE).put("total", 0).toString()).build();
    }

    /**
     * Faille de droits du 31/10 : le serveur exige le droit du menu « Utilisateurs » sur toutes les routes (et celui de
     * reinitialiser un mot de passe pour update-password) ; masquer le menu ne suffisait pas. 401 sans session, 403
     * sans droit. Le super administrateur passe toujours.
     */
    private Response droit(String libelle, String... privileges) {
        TUser u = currentUser();
        if (u != null && bll.userManagement.user.estSuperAdmin(u)) {
            return null;
        }
        return Droits.refus(servletRequest, libelle, privileges);
    }

    private Response droitMenu() {
        return droit("Utilisateurs", Constant.P_SM_UTILISATEUR);
    }

    /** Retours du 25/10 : comptes et profil super administrateur reserves au super administrateur. */
    private Response refus(String message) {
        return Response.ok().entity(
                new JSONObject().put("success", commonparameter.PROCESS_FAILED).put("errors", message).toString())
                .build();
    }

    @GET
    public Response list(@QueryParam("search_value") String searchValue, @QueryParam("query") String query,
            @DefaultValue("true") @QueryParam("etat") boolean etat,
            @DefaultValue("true") @QueryParam("actifs") boolean actifs,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response interdit = droitMenu();
        if (interdit != null) {
            return interdit;
        }
        String search = (searchValue != null && !searchValue.isEmpty()) ? searchValue : query;
        return Response.ok().entity(utilisateurService.listUsers(user, search, etat, actifs, start, limit).toString())
                .build();
    }

    /**
     * Plan du 04/12, point 7 : liste « Profil » de la fenetre « Ajouter Utilisateur », a la place de
     * webservices/sm_user/role/ws_data.jsp. Meme contenu ; comme la JSP, une session suffit (la creation et la
     * modification restent soumises au droit du menu « Utilisateurs »).
     */
    @GET
    @Path("profils")
    public Response profils(@QueryParam("search_value") String searchValue, @QueryParam("query") String query,
            @DefaultValue("0") @QueryParam("start") int start) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        String search = query != null ? query : (searchValue != null ? searchValue : "");
        return Response.ok().entity(utilisateurService.listProfilsUtilisateur(user, search, start).toString()).build();
    }

    /**
     * Plan du 04/12, point 7 : liste « Lieu de travail », a la place de
     * webservices/configmanagement/emplacement/ws_data.jsp?lg_TYPEDEPOT_ID=2. Meme contenu, une session suffit.
     */
    @GET
    @Path("lieux-travail")
    public Response lieuxTravail(@QueryParam("search_value") String searchValue, @QueryParam("query") String query,
            @QueryParam("lg_TYPEDEPOT_ID") String typeDepotId, @DefaultValue("0") @QueryParam("start") int start) {
        if (currentUser() == null) {
            return deconnecte();
        }
        String search = query != null ? query : (searchValue != null ? searchValue : "");
        return Response.ok().entity(utilisateurService.listLieuxTravail(search, typeDepotId, start).toString()).build();
    }

    @POST
    @Path("toggle-statut")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response toggleStatut(@FormParam("lg_USER_ID") String userId, @FormParam("actif") boolean actif) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response interdit = droitMenu();
        if (interdit != null) {
            return interdit;
        }
        String refus = utilisateurService.refusSuperAdmin(user, userId, null);
        if (refus != null) {
            return refus(refus);
        }
        return Response.ok().entity(utilisateurService.toggleUserStatus(user, userId, actif).toString()).build();
    }

    @POST
    @Path("create")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response create(@FormParam("str_LOGIN") String login, @FormParam("str_PASSWORD") String password,
            @DefaultValue("1") @FormParam("str_IDS") int ids, @FormParam("str_FIRST_NAME") String firstName,
            @FormParam("str_LAST_NAME") String lastName, @FormParam("lg_ROLE_ID") String roleId,
            @DefaultValue("1") @FormParam("lg_Language_ID") String languageId,
            @FormParam("str_LIEU_TRAVAIL") String emplacementId) {
        if (currentUser() == null) {
            return deconnecte();
        }
        Response interdit = droitMenu();
        if (interdit != null) {
            return interdit;
        }
        String refus = utilisateurService.refusSuperAdmin(currentUser(), null, roleId);
        if (refus != null) {
            return refus(refus);
        }
        return Response.ok().entity(utilisateurService
                .createUser(login, password, ids, firstName, lastName, roleId, languageId, emplacementId).toString())
                .build();
    }

    @POST
    @Path("update")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response update(@FormParam("lg_USER_ID") String userId, @FormParam("str_LOGIN") String login,
            @DefaultValue("1") @FormParam("str_IDS") int ids, @FormParam("str_FIRST_NAME") String firstName,
            @FormParam("str_LAST_NAME") String lastName,
            @DefaultValue("") @FormParam("lg_Language_ID") String languageId,
            @DefaultValue("") @FormParam("str_LIEU_TRAVAIL") String emplacementId,
            @DefaultValue("") @FormParam("lg_ROLE_ID") String roleId) {
        if (currentUser() == null) {
            return deconnecte();
        }
        Response interdit = droitMenu();
        if (interdit != null) {
            return interdit;
        }
        String refus = utilisateurService.refusSuperAdmin(currentUser(), userId, roleId);
        if (refus != null) {
            return refus(refus);
        }
        return Response.ok().entity(utilisateurService
                .updateUser(userId, login, ids, firstName, lastName, languageId, emplacementId, roleId).toString())
                .build();
    }

    @POST
    @Path("delete")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response delete(@FormParam("lg_USER_ID") String userId) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response interdit = droitMenu();
        if (interdit != null) {
            return interdit;
        }
        String refus = utilisateurService.refusSuperAdmin(user, userId, null);
        if (refus != null) {
            return refus(refus);
        }
        return Response.ok().entity(utilisateurService.deleteUser(user, userId).toString()).build();
    }

    @POST
    @Path("update-password")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response updatePassword(@FormParam("lg_USER_ID") String userId, @FormParam("str_PASSWORD") String password) {
        if (currentUser() == null) {
            return deconnecte();
        }
        Response interdit = droit("Réinitialiser le mot de passe d'un utilisateur",
                bll.common.Parameter.P_BT_MODIFICATION_USER);
        if (interdit == null) {
            interdit = droitMenu();
        }
        if (interdit != null) {
            return interdit;
        }
        String refus = utilisateurService.refusSuperAdmin(currentUser(), userId, null);
        if (refus != null) {
            return refus(refus);
        }
        return Response.ok().entity(utilisateurService.updatePassword(userId, password).toString()).build();
    }
}
