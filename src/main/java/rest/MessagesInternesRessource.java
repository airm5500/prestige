package rest;

import dal.TPrivilege;
import dal.TUser;
import java.util.ArrayList;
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
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.messages.MessageInterneService;
import rest.service.impl.messages.MessagesInternes;
import util.CommonUtils;
import util.Constant;

/**
 * 15/12 : messages entre collegues (onglet « Messages » de « Tâches en attente », icone de l'en-tete) et toasts.
 * <p>
 * Toute personne connectee ecrit a un collegue ou a un groupe et lit ses propres echanges ; le pharmacien,
 * l'administrateur et le super administrateur lisent ceux de tout le monde, sans les marquer lus. Les taches en attente
 * ne sont signalees qu'a qui a le droit du menu « Tâches en attente ». Le texte des messages n'est jamais journalise :
 * les traces ne portent que des identifiants.
 */
@Path("v1/messages-internes")
@Produces("application/json")
public class MessagesInternesRessource {

    private static final Logger LOG = Logger.getLogger(MessagesInternesRessource.class.getName());

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private MessageInterneService service;

    private TUser connecte() {
        HttpSession s = servletRequest.getSession(false);
        return s == null ? null : (TUser) s.getAttribute(Constant.AIRTIME_USER);
    }

    /** Suite du plan du 27/12, point 5 : droit d'afficher les notifications (toasts) des taches en attente. */
    static final String P_NOTIFICATION_TACHES = "P_NOTIFICATION_TACHES";

    private boolean droitTaches() {
        return droit(TachesInternesRessource.P_MENU);
    }

    @SuppressWarnings("unchecked")
    private boolean droit(String nom) {
        HttpSession s = servletRequest.getSession(false);
        return s != null
                && CommonUtils.hasAuthorityByName((List<TPrivilege>) s.getAttribute(Constant.USER_LIST_PRIVILEGE), nom);
    }

    private static boolean voitTout(TUser u) {
        return bll.userManagement.user.estAdminOuPharmacien(u);
    }

    private static Response json(JSONObject o) {
        return Response.ok(o.toString()).build();
    }

    private static Response deconnecte() {
        return json(new JSONObject().put("success", false).put("deconnecte", true).put("message",
                Constant.DECONNECTED_MESSAGE));
    }

    private static Response erreur(String quoi, Exception e) {
        /* jamais le texte d'un message : la trace ne porte que l'operation */
        LOG.log(Level.WARNING, "Messages internes : " + quoi + " en echec (" + e.getClass().getSimpleName() + ")");
        return json(
                new JSONObject().put("success", false).put("message", "Opération impossible : rien n'a été modifié."));
    }

    private static JSONObject corps(String c) {
        try {
            return new JSONObject(c == null || c.trim().isEmpty() ? "{}" : c);
        } catch (Exception e) {
            return null;
        }
    }

    /** Ce que l'ecran doit savoir : qui je suis, si je vois tout, si j'ai les taches. */
    @GET
    @Path("profil")
    public Response profil() {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        return json(new JSONObject().put("success", true).put("moi", u.getLgUSERID())
                .put("nom", service.nomDe(u.getLgUSERID())).put("voitTout", voitTout(u))
                .put("tachesDroit", droitTaches()).put("duree", service.duree()));
    }

    @GET
    @Path("destinataires")
    public Response destinataires(@QueryParam("query") String query) {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        return json(service.destinataires(u.getLgUSERID(), query));
    }

    @GET
    @Path("utilisateurs")
    public Response utilisateurs(@QueryParam("query") String query) {
        if (connecte() == null) {
            return deconnecte();
        }
        return json(service.utilisateurs(query));
    }

    /** Collegues avec qui « de » (moi par defaut) a echange ; « de » = un autre : pharmacien et administrateurs. */
    @GET
    @Path("conversations")
    public Response conversations(@QueryParam("de") String de) {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        if (!MessagesInternes.peutVoir(u.getLgUSERID(), de, voitTout(u))) {
            return json(new JSONObject().put("success", false).put("interdit", true).put("message",
                    "Seuls le pharmacien et l'administrateur voient les échanges des autres."));
        }
        return json(service.conversations(de == null || de.isEmpty() ? u.getLgUSERID() : de));
    }

    @GET
    @Path("fil")
    public Response fil(@QueryParam("avec") String avec, @QueryParam("de") String de) {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        if (!MessagesInternes.peutVoir(u.getLgUSERID(), de, voitTout(u))) {
            return json(new JSONObject().put("success", false).put("interdit", true).put("message",
                    "Seuls le pharmacien et l'administrateur voient les échanges des autres."));
        }
        if (avec == null || avec.isEmpty()) {
            return json(MessageInterneService.echec("Choisissez un collègue."));
        }
        return json(service.fil(de == null || de.isEmpty() ? u.getLgUSERID() : de, avec));
    }

    /** {destinataire: "u:id" | "g:id", texte}. */
    @POST
    @Path("envoyer")
    @Consumes("application/json")
    public Response envoyer(String c) {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        JSONObject o = corps(c);
        if (o == null) {
            return json(MessageInterneService.echec("Demande illisible."));
        }
        try {
            return json(
                    service.envoyer(u.getLgUSERID(), o.optString("destinataire", null), o.optString("texte", null)));
        } catch (Exception e) {
            return erreur("envoi", e);
        }
    }

    /** {avec}: mes messages recus de ce collegue passent lus. */
    @POST
    @Path("lus")
    @Consumes("application/json")
    public Response lus(String c) {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        JSONObject o = corps(c);
        if (o == null || o.optString("avec", "").isEmpty()) {
            return json(MessageInterneService.echec("Demande illisible."));
        }
        /* ids : messages affiches a l'ecran (500 au plus) ; absents = tous les messages recus de ce collegue */
        java.util.List<String> ids = null;
        org.json.JSONArray a = o.optJSONArray("ids");
        if (a != null) {
            if (a.length() > 500) {
                return json(MessageInterneService.echec("Demande illisible."));
            }
            ids = new java.util.ArrayList<>();
            for (int i = 0; i < a.length(); i++) {
                String id = a.optString(i, "");
                if (!id.isEmpty()) {
                    ids.add(id);
                }
            }
        }
        try {
            return json(service.lus(u.getLgUSERID(), o.optString("avec"), ids));
        } catch (Exception e) {
            return erreur("lecture", e);
        }
    }

    @POST
    @Path("{id}/lu")
    public Response lu(@PathParam("id") String id) {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        try {
            return json(service.lu(u.getLgUSERID(), id));
        } catch (Exception e) {
            return erreur("lecture", e);
        }
    }

    /**
     * Interroge par chaque poste toutes les 10 s : messages recus a signaler, taches a signaler (droit du menu « Tâches
     * en attente »), nombre de messages non lus, duree des toasts.
     */
    @GET
    @Path("a-signaler")
    public Response aSignaler() {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        try {
            boolean taches = droitTaches();
            JSONArray t = taches ? service.tachesASignaler(u.getLgUSERID()) : new JSONArray();
            /*
             * suite du plan du 27/12, point 5 : sans le droit des notifications, aucune tache n'est affichee ; elles
             * restent notees comme signalees (pas d'avalanche si le droit est rendu) et la pastille se met a jour
             */
            int nouvelles = t.length();
            if (!droit(P_NOTIFICATION_TACHES)) {
                t = new JSONArray();
            }
            return json(new JSONObject().put("success", true).put("duree", service.duree())
                    .put("messages", service.messagesASignaler(u.getLgUSERID())).put("taches", t)
                    .put("tachesNouvelles", nouvelles).put("tachesDroit", taches)
                    .put("nonLus", service.nonLus(u.getLgUSERID())));
        } catch (Exception e) {
            return erreur("signalement", e);
        }
    }

    @GET
    @Path("groupes")
    public Response groupes() {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        return json(service.groupes().put("moi", u.getLgUSERID()).put("voitTout", voitTout(u)));
    }

    /** {id (vide : creation), nom, membres: [ids]}. */
    @POST
    @Path("groupes")
    @Consumes("application/json")
    public Response enregistrerGroupe(String c) {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        JSONObject o = corps(c);
        if (o == null) {
            return json(MessageInterneService.echec("Demande illisible."));
        }
        List<String> membres = new ArrayList<>();
        JSONArray a = o.optJSONArray("membres");
        for (int i = 0; a != null && i < a.length(); i++) {
            membres.add(a.optString(i, null));
        }
        try {
            return json(service.enregistrerGroupe(u.getLgUSERID(), voitTout(u), o.optString("id", null),
                    o.optString("nom", null), membres));
        } catch (Exception e) {
            return erreur("groupe", e);
        }
    }

    @POST
    @Path("groupes/{id}/supprimer")
    public Response supprimerGroupe(@PathParam("id") String id) {
        TUser u = connecte();
        if (u == null) {
            return deconnecte();
        }
        try {
            return json(service.supprimerGroupe(u.getLgUSERID(), voitTout(u), id));
        } catch (Exception e) {
            return erreur("groupe", e);
        }
    }
}
