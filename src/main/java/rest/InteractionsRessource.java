package rest;

import etiquetagepro.LecteurTableau;
import etiquetagepro.Tableau;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import job.InteractionsMayiteScheduler;
import org.apache.commons.fileupload.FileItem;
import org.apache.commons.fileupload.disk.DiskFileItemFactory;
import org.apache.commons.fileupload.servlet.ServletFileUpload;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.impl.interactions.InteractionsService;

/**
 * Menu « Interactions » (decisions du 08/12/2026), droit P_INTERACTIONS_REGLES. API REST seulement.
 * <ul>
 * <li>GET etat, GET journal ;</li>
 * <li>GET couples (filtres texte, graviteMin, relire, source, actif ; start, limit), POST couples (saisie), POST
 * couples/{id}/relu et couples/{id}/actif {valeur} ;</li>
 * <li>POST mise-a-jour : mise a jour Mayite a part (jamais pendant une vente) ;</li>
 * <li>POST import : fichier de couples ou de classes (reponse text/html : envoi de fichier par iframe d'ExtJS).</li>
 * </ul>
 */
@Path("v1/interactions")
@Produces(MediaType.APPLICATION_JSON)
public class InteractionsRessource {

    private static final Logger LOG = Logger.getLogger(InteractionsRessource.class.getName());
    private static final String LIBELLE = "Interactions : gérer les couples";
    static final long TAILLE_MAX = 20L * 1024 * 1024;

    @EJB
    private InteractionsService service;
    @EJB
    private InteractionsMayiteScheduler mayite;
    @Context
    private HttpServletRequest servletRequest;

    private static Response ok(JSONObject o) {
        return Response.ok(o.toString()).build();
    }

    private Response refus() {
        return Droits.refus(servletRequest, LIBELLE, InteractionsService.PRIVILEGE);
    }

    private String utilisateur() {
        return Droits.utilisateur(servletRequest).getLgUSERID();
    }

    @GET
    @Path("etat")
    public Response etat() {
        Response r = refus();
        return r != null ? r : ok(service.etat());
    }

    @GET
    @Path("journal")
    public Response journal() {
        Response r = refus();
        return r != null ? r : ok(service.journal());
    }

    @GET
    @Path("couples")
    public Response couples(@QueryParam("texte") String texte, @QueryParam("graviteMin") int graviteMin,
            @QueryParam("relire") String relire, @QueryParam("source") String source, @QueryParam("actif") String actif,
            @QueryParam("start") int start, @QueryParam("limit") int limit) {
        Response r = refus();
        return r != null ? r
                : ok(service.lister(texte, graviteMin, relire, source, actif, start, limit <= 0 ? 50 : limit));
    }

    @POST
    @Path("couples")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response enregistrer(String corps) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        JSONObject c = corps(corps);
        return ok(c == null ? illisible() : service.enregistrer(c, utilisateur()));
    }

    @POST
    @Path("couples/{id}/{quoi}")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response marquer(@PathParam("id") String id, @PathParam("quoi") String quoi, String corps) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        JSONObject c = corps(corps);
        return ok(c == null ? illisible() : service.marquer(id, quoi, c.optBoolean("valeur"), utilisateur()));
    }

    @POST
    @Path("mise-a-jour")
    public Response miseAJour() {
        Response r = refus();
        if (r != null) {
            return r;
        }
        String id = service.commencer(InteractionsService.MAYITE, "BOUTON", utilisateur());
        if (id == null) {
            return ok(new JSONObject().put("success", false).put("msg", "Une mise à jour Mayité est déjà en cours."));
        }
        mayite.lancer(id);
        return ok(new JSONObject().put("success", true).put("id", id));
    }

    @POST
    @Path("import")
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    @Produces(MediaType.TEXT_HTML)
    public Response importer() {
        if (!Droits.a(servletRequest, InteractionsService.PRIVILEGE)) {
            return ok(new JSONObject().put("success", false).put("msg",
                    "Vous n'avez pas le droit de gérer les " + "interactions."));
        }
        try {
            ServletFileUpload upload = new ServletFileUpload(new DiskFileItemFactory());
            upload.setFileSizeMax(TAILLE_MAX);
            upload.setSizeMax(TAILLE_MAX + 64 * 1024);
            FileItem fichier = null;
            for (FileItem item : upload.parseRequest(servletRequest)) {
                if (!item.isFormField() && fichier == null) {
                    fichier = item;
                }
            }
            if (fichier == null || fichier.getSize() == 0) {
                return ok(new JSONObject().put("success", false).put("msg", "Aucun fichier reçu (ou fichier vide)."));
            }
            String nom = StringUtils.defaultString(fichier.getName());
            nom = nom.substring(Math.max(nom.lastIndexOf('/'), nom.lastIndexOf('\\')) + 1);
            Tableau t = LecteurTableau.lire(nom, fichier.get(), null, true);
            if (t.getLignesIgnorees() > 0) {
                return ok(new JSONObject().put("success", false).put("msg", "Fichier trop long : "
                        + LecteurTableau.MAX_LIGNES + " lignes au plus. Coupez-le en plusieurs fichiers."));
            }
            return ok(service.importer(t.getColonnes(), t.getLignes(), nom, utilisateur()));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Interactions : lecture du fichier impossible ({0})", e.getClass().getSimpleName());
            return ok(new JSONObject().put("success", false).put("msg", "Lecture du fichier impossible."));
        }
    }

    private static JSONObject corps(String c) {
        try {
            return new JSONObject(c == null || c.isEmpty() ? "{}" : c);
        } catch (JSONException e) {
            return null;
        }
    }

    private static JSONObject illisible() {
        return new JSONObject().put("success", false).put("msg", "Demande illisible.");
    }
}
