package rest;

import dal.TUser;
import java.time.LocalDate;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.OrderService;
import rest.service.PharmaMlService;
import rest.service.SuggestionService;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 * COMMANDER UNE SUGGESTION PAR PHARMAML depuis la liste des suggestions (plan d'octobre 1.5, decision Q-C).
 *
 * <ol>
 * <li>GET {id} : ce que la confirmation affiche (grossiste, lignes, valeur, version) ;</li>
 * <li>POST {id} : commande creee par le service existant, la suggestion etant CONSERVEE ; envoi par le service PharmaML
 * existant ; si l'envoi aboutit, la suggestion passe « Commandée » (mode PHARMAML, commande liee).</li>
 * </ol>
 * Si l'envoi echoue, la commande reste dans les commandes en cours et un nouvel essai la reprend (pas de doublon). Le
 * bouton « Commander » historique (qui supprime la suggestion) n'est pas modifie.
 */
@Path("v1/suggestion-pharmaml")
@Produces(MediaType.APPLICATION_JSON)
public class SuggestionPharmaMlRessource {

    private static final Logger LOG = Logger.getLogger(SuggestionPharmaMlRessource.class.getName());

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private rest.service.mobile.MobileClientRefService mobileClientRefService;

    @EJB
    private SuggestionService suggestionService;

    @EJB
    private OrderService orderService;

    @EJB
    private PharmaMlService pharmaMlService;

    private TUser utilisateur() {
        return (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
    }

    private static Response json(JSONObject o) {
        return Response.ok(o.toString()).build();
    }

    @GET
    @Path("{id}")
    public Response apercu(@PathParam("id") String id) {
        Response refusDroit = Droits.refus(servletRequest, "Commandes et suggestions", Constant.PRIVILEGES_COMMANDES);
        if (refusDroit != null) {
            return refusDroit;
        }
        if (utilisateur() == null) {
            return json(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE));
        }
        return json(suggestionService.apercuCommandePharmaMl(id));
    }

    @javax.annotation.Resource(name = "concurrent/__defaultManagedExecutorService")
    private javax.enterprise.concurrent.ManagedExecutorService executeur;

    /**
     * Retours du 10/10 : commande de la suggestion en arriere-plan (l'ecran n'attend plus la reponse du grossiste) ; le
     * jeton se suit par GET v1/pharma/envoi/{jeton}. Une suggestion deja en cours d'envoi n'est pas renvoyee.
     */
    @POST
    @Path("{id}/envoi")
    public Response commanderArrierePlan(@PathParam("id") String id,
            @javax.ws.rs.HeaderParam("X-Client-Ref") String clientRef,
            @javax.ws.rs.QueryParam(rest.service.impl.SuggestionImpl.PARAM_CONFIRME) String confirme) {
        TUser u = utilisateur();
        if (u == null) {
            return json(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE));
        }
        // demandes des applications mobiles (2) : engagement financier -> droit des commandes verifie ici
        Response refusDroit = Droits.refus(servletRequest, "Commandes et suggestions", Constant.PRIVILEGES_COMMANDES);
        if (refusDroit != null) {
            return refusDroit;
        }
        // meme X-Client-Ref : meme jeton, rien de relance
        /*
         * Garde-fou cote serveur (21/12) : lignes deja commandees, second clic de l'ecran exige ; rien n'est lance.
         * Codex 21/12 (contre-verification 5, point 12.3) : controle DANS l'operation, apres la relecture d'une cle
         * X-Client-Ref deja connue (la meme demande rend son jeton ; un refus n'est pas garde). Point 11 : la tache
         * revérifie au moment de creer la commande (fusion survenue entre-temps).
         */
        return Response
                .ok(mobileClientRefService
                        .uneFois(clientRef, rest.service.mobile.MobileClientRefService.TYPE_ENVOI_PHARMAML, () -> {
                            String garde = suggestionService.refusGardeFou(id, confirme);
                            if (garde != null) {
                                return refusGardeFou(garde);
                            }
                            return new JSONObject().put("success", true).put("jeton",
                                    rest.service.impl.EnvoisPharmaMlEnCours.lancer("suggestion:" + id, executeur,
                                            () -> commanderMaintenant(id, u, confirme)));
                        }, r -> r.optString("jeton", null)))
                .build();
    }

    @POST
    @Path("{id}")
    public Response commander(@PathParam("id") String id,
            @javax.ws.rs.QueryParam(rest.service.impl.SuggestionImpl.PARAM_CONFIRME) String confirme) {
        Response refusDroit = Droits.refus(servletRequest, "Commandes et suggestions", Constant.PRIVILEGES_COMMANDES);
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser u = utilisateur();
        if (u == null) {
            return json(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE));
        }
        /* garde-fou cote serveur (21/12), controle dans commanderMaintenant */
        return json(commanderMaintenant(id, u, confirme));
    }

    private static JSONObject refusGardeFou(String garde) {
        return new JSONObject().put("success", false).put("code", "GARDE_FOU").put("msg", garde);
    }

    private JSONObject commanderMaintenant(String id, TUser u, String confirme) {
        /*
         * Garde-fou cote serveur (21/12). Codex 21/12 (contre-verification 5, point 11) : verifie au moment meme de
         * creer la commande (une tache en arriere-plan peut demarrer apres une fusion qui a ajoute des lignes deja
         * commandees) ; rien n'est cree ni envoye.
         */
        String garde = suggestionService.refusGardeFou(id, confirme);
        if (garde != null) {
            return refusGardeFou(garde);
        }
        JSONObject a = suggestionService.apercuCommandePharmaMl(id);
        if (!a.optBoolean("success")) {
            return (a);
        }
        if (a.optBoolean("commandee")) {
            /* demande 2 des applications mobiles : refus d'etat explicite, dans tous les cas */
            return (new JSONObject().put("success", false).put("code", Constant.CODE_ETAT).put("msg",
                    "La suggestion est déjà commandée"));
        }
        if (a.optInt("lignes") == 0) {
            return (new JSONObject().put("success", false).put("msg", "La suggestion n'a aucune ligne"));
        }
        if (!a.optBoolean("pharmaml")) {
            return (new JSONObject().put("success", false).put("msg",
                    "Le grossiste " + a.optString("grossiste") + " n'a pas de lien PharmaML (fiche grossiste)"));
        }
        String orderId = a.optString("commandeId");
        boolean reprise = !orderId.isEmpty();
        try {
            if (!reprise) {
                orderId = orderService.creerCommandeDepuisSuggestion(id, u);
                suggestionService.lierCommande(id, orderId);
            }
            JSONObject envoi = pharmaMlService.envoiCommande(orderId, LocalDate.now().plusDays(1), 0, null, null);
            if (envoi != null && envoi.optBoolean("dejaRepondue")) {
                /* la commande liee a deja ete envoyee ET repondue : la renvoyer commanderait une seconde fois */
                return (new JSONObject().put("success", false).put("code", Constant.CODE_ETAT)
                        .put("commandeId", orderId).put("msg", envoi.optString("msg")));
            }
            if (envoi == null || !envoi.optBoolean("success")) {
                return (new JSONObject().put("success", false).put("commandeCreee", true).put("reprise", reprise).put(
                        "msg",
                        "L'envoi PharmaML n'a pas abouti"
                                + (envoi != null && envoi.has("msg") ? " : " + envoi.optString("msg") : "")
                                + ". La commande reste dans les commandes en cours ;"
                                + " un nouvel essai la reprendra."));
            }
            if (envoi.optBoolean("enAttente")) {
                /* recue par le grossiste, reponse differee : « Commandee » seulement a l'arrivee de la reponse */
                return (new JSONObject().put("success", true).put("reprise", reprise).put("commandeId", orderId)
                        .put("enAttente", true).put("msg", envoi.optString("msg")).put("envoi", envoi));
            }
            JSONObject statut = suggestionService.marquerCommandee(id, SuggestionService.MODE_COMMANDE_PHARMAML,
                    orderId, u);
            return (new JSONObject().put("success", true).put("reprise", reprise).put("commandeId", orderId)
                    .put("statut", statut.optString("statut")).put("envoi", envoi));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "commander une suggestion par PharmaML", e);
            return (new JSONObject().put("success", false).put("msg", "La commande n'a pas pu être passée."));
        }
    }
}
