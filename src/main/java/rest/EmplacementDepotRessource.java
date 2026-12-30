package rest;

import bll.configManagement.EmplacementManagement;
import bll.configManagement.clientManagement;
import dal.TCompteClient;
import dal.TUser;
import dal.dataManager;
import java.util.logging.Level;
import java.util.logging.Logger;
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
import org.apache.commons.lang3.StringUtils;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.impl.EmplacementDepotService;
import rest.service.impl.EmplacementSaisie;
import toolkits.parameters.commonparameter;

/**
 * Plan du 31/12, point 1 : menu « Emplacements / Dépôts » (droit P_SM_EMPLACEMENT). Remplace, pour cet ecran, les
 * anciennes pages webservices/configmanagement/emplacement ; les ecritures passent par les memes methodes metier
 * (client et compte du depot, rayon par defaut d'un depot d'extension), apres controle de la fiche.
 */
@Path("v1/emplacement-depot")
@Produces("application/json")
@Consumes("application/json")
public class EmplacementDepotRessource {

    private static final Logger LOG = Logger.getLogger(EmplacementDepotRessource.class.getName());
    private static final String DROIT = "P_SM_EMPLACEMENT";
    private static final String LIBELLE = "Emplacements / Dépôts";
    /** type du client cree avec le depot, comme l'ancien ecran */
    private static final String TYPE_CLIENT_DEPOT = "5";

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private EmplacementDepotService service;

    private Response droit() {
        return Droits.refus(servletRequest, LIBELLE, DROIT);
    }

    private static Response json(JSONObject o) {
        return Response.ok().type("application/json").entity(o.toString()).build();
    }

    private static Response refus(String motif) {
        return json(new JSONObject().put("success", false).put("msg", motif));
    }

    @GET
    public Response liste(@QueryParam("query") String query, @QueryParam("type") String type,
            @QueryParam("start") int start, @QueryParam("limit") int limit) {
        Response r = droit();
        return r != null ? r : json(service.liste(query, type, start, limit));
    }

    @GET
    @Path("types")
    public Response types() {
        Response r = droit();
        return r != null ? r : json(service.types());
    }

    @POST
    public Response creer(String corps) {
        return enregistrer(null, corps);
    }

    @PUT
    @Path("{id}")
    public Response modifier(@PathParam("id") String id, String corps) {
        return enregistrer(StringUtils.defaultString(id), corps);
    }

    private Response enregistrer(String id, String corps) {
        Response d = droit();
        if (d != null) {
            return d;
        }
        EmplacementSaisie s;
        try {
            s = EmplacementSaisie.lire(new JSONObject(StringUtils.defaultIfBlank(corps, "{}")));
        } catch (JSONException e) {
            return refus("Demande illisible.");
        }
        String motif = s.refus();
        if (motif != null) {
            return refus(motif);
        }
        String[] actuel = id == null ? new String[] { null, null } : service.actif(id);
        if (actuel == null) {
            return refus("Ce dépôt n'existe plus : actualisez la liste.");
        }
        if (!service.typeConnu(s.typeDepotId)) {
            return refus("Ce type de dépôt n'existe pas.");
        }
        /* un nom inchange passe : une ancienne fiche en double doit rester modifiable */
        for (String[] nom : new String[][] { { s.libelle, actuel[0] }, { s.designation, actuel[1] } }) {
            if (!nom[0].equalsIgnoreCase(StringUtils.normalizeSpace(StringUtils.defaultString(nom[1])))
                    && service.nomPris(nom[0], id)) {
                return refus("Un autre emplacement s'appelle déjà « " + nom[0] + " » : choisissez un autre nom.");
            }
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TUser user = odm.getEm().find(TUser.class, Droits.utilisateur(servletRequest).getLgUSERID());
            EmplacementManagement em = new EmplacementManagement(odm, user);
            if (id == null) {
                clientManagement clients = new clientManagement(odm, user);
                TCompteClient compte = clients.createClient(s.nom, s.prenom, "M", s.localite, s.localite, "", "", "",
                        "", 0.0, 0.0, 0, TYPE_CLIENT_DEPOT);
                if (compte == null) {
                    return refus(StringUtils.defaultIfBlank(clients.getDetailmessage(),
                            "Le compte client du dépôt n'a pas pu être créé."));
                }
                em.createEmplacement(s.libelle, s.designation, s.localite, s.nom, s.prenom, s.telephone, compte,
                        s.typeDepotId, s.memeLieu);
            } else {
                em.updateEmplacement(id, s.libelle, s.designation, s.localite, s.nom, s.prenom, s.telephone,
                        s.typeDepotId, s.memeLieu);
            }
            return resultat(em,
                    id == null ? "Dépôt « " + s.designation + " » créé." : "Dépôt « " + s.designation + " » modifié.");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "enregistrement d'un depot", e);
            return refus("Le dépôt n'a pas pu être enregistré.");
        } finally {
            odm.closeEntityManager();
        }
    }

    @DELETE
    @Path("{id}")
    public Response supprimer(@PathParam("id") String id) {
        Response d = droit();
        if (d != null) {
            return d;
        }
        String[] actuel = service.actif(id);
        if (actuel == null) {
            return refus("Ce dépôt n'existe plus : actualisez la liste.");
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            EmplacementManagement em = new EmplacementManagement(odm,
                    odm.getEm().find(TUser.class, Droits.utilisateur(servletRequest).getLgUSERID()));
            em.deleteEmplacement(id);
            return resultat(em, "Dépôt « " + actuel[1] + " » supprimé.");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "suppression d'un depot", e);
            return refus("Le dépôt n'a pas pu être supprimé.");
        } finally {
            odm.closeEntityManager();
        }
    }

    private static Response resultat(EmplacementManagement em, String succes) {
        boolean ok = commonparameter.PROCESS_SUCCESS.equals(em.getMessage());
        return json(new JSONObject().put("success", ok).put("msg",
                ok ? succes : StringUtils.defaultIfBlank(em.getDetailmessage(), "L'enregistrement a échoué.")));
    }
}
