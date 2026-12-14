package rest;

import dal.TUser;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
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
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.ReserveService;
import rest.service.impl.MiseEnPlaceDocuments;

/**
 * Demande du 12/12 (ferke) : mise en place de la reserve a partir des anciennes fiches « R… » / « RV … » (import d'un
 * fichier, correspondance fiche R -> produit principal, validation, rapport, desactivation des fiches R). Meme droit
 * que les MAJ rapides de la reserve ; terminer, abandonner et annuler passent par v1/reserve/maj-rapides.
 */
@Path("v1/reserve/mise-en-place")
@Produces("application/json")
@Consumes("application/json")
public class MiseEnPlaceReserveRessource {

    /** Taille maximale du fichier importe (octets). */
    static final int TAILLE_MAX = 8 * 1024 * 1024;
    private static final String LIBELLE = ReserveRessource.LIBELLE_MAJ_RAPIDE;

    @Inject
    private HttpServletRequest servletRequest;
    private @EJB MiseEnPlaceDocuments documents;
    private @EJB ReserveService reserveService;

    private TUser user() {
        return Droits.utilisateur(servletRequest);
    }

    private Response refus() {
        return Droits.refus(servletRequest, LIBELLE, ReserveRessource.P_MAJ_RAPIDE);
    }

    private static Response json(Object o) {
        return Response.ok().entity(o.toString()).build();
    }

    private static JSONObject corps(String body) {
        return body == null || body.trim().isEmpty() ? new JSONObject() : new JSONObject(body);
    }

    private static JSONObject echec(String message) {
        return new JSONObject().put("success", false).put("msg", message).put("message", message);
    }

    /** Corps : {nom, contenu} (contenu en base64, avec ou sans prefixe « data:...;base64, »). */
    @POST
    @Path("import")
    public Response importer(String body) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        JSONObject in = corps(body);
        String contenu = in.optString("contenu", "");
        if (contenu.indexOf(',') >= 0 && contenu.startsWith("data:")) {
            contenu = contenu.substring(contenu.indexOf(',') + 1);
        }
        byte[] octets;
        try {
            octets = Base64.getMimeDecoder().decode(contenu.trim());
        } catch (IllegalArgumentException e) {
            return json(echec("Fichier illisible."));
        }
        if (octets.length == 0) {
            return json(echec("Choisissez un fichier CSV ou Excel."));
        }
        if (octets.length > TAILLE_MAX) {
            return json(echec("Fichier trop volumineux (8 Mo au plus)."));
        }
        return json(documents.importer(user(), in.optString("nom", ""), octets));
    }

    @GET
    @Path("principaux")
    public Response principaux(@QueryParam("query") String query) {
        Response r = refus();
        return r != null ? r : json(new JSONObject().put("data", documents.principaux(user(), query)));
    }

    @GET
    @Path("{id}")
    public Response detail(@PathParam("id") int id) {
        Response r = refus();
        return r != null ? r : json(documents.detail(user(), id));
    }

    /** Corps : {principalId?, confirme?}. */
    @PUT
    @Path("{id}/lignes/{ligneId}")
    public Response modifier(@PathParam("id") int id, @PathParam("ligneId") long ligneId, String body) {
        Response r = refus();
        return r != null ? r : json(documents.modifierLigne(user(), id, ligneId, corps(body)));
    }

    @DELETE
    @Path("{id}/lignes/{ligneId}")
    public Response retirer(@PathParam("id") int id, @PathParam("ligneId") long ligneId) {
        Response r = refus();
        return r != null ? r : json(documents.retirerLigne(user(), id, ligneId));
    }

    /**
     * Validation : chaque ligne (toutes celles a valider, ou « lignes » : les identifiants envoyes) dans sa propre
     * transaction ; un refus reste note sur sa ligne.
     */
    @POST
    @Path("{id}/valider")
    public Response valider(@PathParam("id") int id, String body) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        TUser u = user();
        String refus = documents.refusValidation(u, id);
        if (refus != null) {
            return json(echec(refus));
        }
        JSONArray demandees = corps(body).optJSONArray("lignes");
        List<Long> ids = new ArrayList<>();
        for (int i = 0; demandees != null && i < demandees.length(); i++) {
            long v = demandees.optLong(i, 0);
            if (v > 0 && !ids.contains(v)) {
                ids.add(v);
            }
        }
        List<Long> lignes = documents.lignesAValider(id, ids);
        if (lignes.isEmpty()) {
            return json(echec("Aucune ligne à valider."));
        }
        JSONObject res = reserveService.miseEnPlaceLot(u, lignes);
        documents.apresValidation(id, res.optJSONArray("details"));
        return json(res.put("maj", documents.detail(u, id)));
    }

    @POST
    @Path("{id}/desactiver")
    public Response desactiver(@PathParam("id") int id) {
        Response r = refus();
        return r != null ? r : json(documents.desactiver(user(), id));
    }

    @GET
    @Path("{id}/rapport")
    @Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    public Response rapport(@PathParam("id") int id, @QueryParam("filtre") String filtre) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        try {
            byte[] data = documents.rapport(user(), id, filtre);
            if (data == null) {
                return Response.status(Response.Status.NOT_FOUND).build();
            }
            return Response.ok(data).type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                    .header("Content-Disposition", "attachment; filename=\"mise-en-place-reserve-" + id + ".xlsx\"")
                    .build();
        } catch (java.io.IOException e) {
            return Response.serverError().build();
        }
    }

    /** Demande du 13/12 : impression (PDF) des lignes retenues par le filtre de l'ecran. */
    @GET
    @Path("{id}/impression")
    @Produces("application/pdf")
    public Response impression(@PathParam("id") int id, @QueryParam("filtre") String filtre) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        byte[] data = documents.impression(user(), id, filtre);
        if (data == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        return Response.ok(data).type("application/pdf")
                .header("Content-Disposition", "inline; filename=\"mise-en-place-reserve-" + id + ".pdf\"").build();
    }
}
