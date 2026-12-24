package rest;

import dal.TUser;
import fileupload.FichierRefuse;
import fileupload.PropositionModele;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.apache.commons.fileupload.FileItem;
import org.apache.commons.fileupload.FileUploadException;
import org.apache.commons.fileupload.disk.DiskFileItemFactory;
import org.apache.commons.fileupload.servlet.ServletFileUpload;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.impl.grossiste.ExportCommandeService;
import rest.service.impl.grossiste.FichiersGrossisteService;

/**
 * Configuration des fichiers grossiste (demande du 23/12) : menu Grossiste, onglets « Fichiers d'importation » et «
 * Fichiers d'exportation » (routes export). Memes acces que l'ecran Grossiste (utilisateur connecte).
 */
@Path("v1/grossiste-fichiers")
@Produces(MediaType.APPLICATION_JSON)
public class FichiersGrossisteRessource {

    private static final Logger LOG = Logger.getLogger(FichiersGrossisteRessource.class.getName());
    private static final long TAILLE_MAX = 20971520L;

    @Inject
    private HttpServletRequest requete;
    @EJB
    private FichiersGrossisteService service;
    @EJB
    private ExportCommandeService export;

    private interface Action {
        JSONObject faire(TUser u) throws IOException, FileUploadException;
    }

    private Response repondre(String quoi, Action a) {
        TUser u = Droits.utilisateur(requete);
        if (u == null) {
            return reponse(refus(util.Constant.DECONNECTED_MESSAGE));
        }
        try {
            return reponse(a.faire(u));
        } catch (IllegalArgumentException e) {
            return reponse(refus(e.getMessage()));
        } catch (FileUploadException e) {
            return reponse(refus("Fichier trop volumineux ou mal reçu (20 Mo au plus)."));
        } catch (FichierRefuse e) {
            return reponse(refus(e.getMessage()));
        } catch (IOException | JSONException e) {
            LOG.log(Level.INFO, quoi, e);
            return reponse(refus(
                    "Le fichier n'a pas pu être lu : il est abîmé ou n'est ni un CSV, ni un texte, ni un Excel."));
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, quoi, e);
            return Response.serverError()
                    .entity(refus("Le serveur n'a pas pu répondre : rien n'a été modifié.").toString()).build();
        }
    }

    private static Response reponse(JSONObject o) {
        return Response.ok(o.toString()).build();
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    @GET
    public Response lister(@QueryParam("grossisteId") String grossisteId) {
        return repondre("modeles de fichier",
                u -> service.lister(grossisteId).put("rubriques", FichiersGrossisteService.rubriques()));
    }

    /** Multipart : fichier ; separateur, entete (true / false) et ligneTitres si l'utilisateur les impose. */
    @POST
    @Path("proposer")
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    public Response proposer() {
        return repondre("proposition de modele", u -> {
            Map<String, Object> c = champs();
            String entete = (String) c.get("entete");
            return PropositionModele
                    .proposer((byte[]) c.get("fichier"), (String) c.get("separateur"),
                            StringUtils.isBlank(entete) ? null : Boolean.valueOf(entete),
                            org.apache.commons.lang3.math.NumberUtils.toInt((String) c.get("ligneTitres"), 1))
                    .put("success", true);
        });
    }

    /** Multipart : fichier, reglage (JSON), grossisteId. N'ecrit rien. */
    @POST
    @Path("essayer")
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    public Response essayer() {
        return repondre("essai de modele", u -> {
            Map<String, Object> c = champs();
            return service.essayer((byte[]) c.get("fichier"), (String) c.get("reglage"), (String) c.get("grossisteId"));
        });
    }

    /** Corps : {id (vide : creation), grossisteId, nom, reglage: {...}}. */
    @POST
    @Path("enregistrer")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response enregistrer(String corps) {
        return repondre("enregistrement de modele", u -> {
            JSONObject o = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
            JSONObject reglage = o.optJSONObject("reglage");
            return service.enregistrer(o.optString("id"), o.optString("version"), o.optString("grossisteId"),
                    o.optString("nom"), reglage == null ? "{}" : reglage.toString(), u);
        });
    }

    @POST
    @Path("supprimer")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response supprimer(String corps) {
        return repondre("suppression de modele",
                u -> service.supprimer(new JSONObject(StringUtils.defaultIfBlank(corps, "{}")).optString("id"), u));
    }

    @GET
    @Path("export")
    public Response lireExport(@QueryParam("grossisteId") String grossisteId) {
        return repondre("reglage d'export", u -> export.lire(grossisteId));
    }

    /** Corps : {grossisteId, reglage: {...}}. N'ecrit rien. */
    @POST
    @Path("export/apercu")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response apercuExport(String corps) {
        return repondre("apercu d'export", u -> {
            JSONObject o = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
            return export.apercu(o.optString("grossisteId"), String.valueOf(o.optJSONObject("reglage")));
        });
    }

    /** Corps : {grossisteId, version (vide : aucun reglage a l'ouverture), reglage: {...}}. */
    @POST
    @Path("export/enregistrer")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response enregistrerExport(String corps) {
        return repondre("enregistrement du reglage d'export", u -> {
            JSONObject o = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
            return export.enregistrer(o.optString("grossisteId"), o.optString("version"),
                    String.valueOf(o.optJSONObject("reglage")), u);
        });
    }

    @POST
    @Path("export/retirer")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response retirerExport(String corps) {
        return repondre("retrait du reglage d'export", u -> {
            JSONObject o = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
            return export.retirer(o.optString("grossisteId"), o.optString("version"), u);
        });
    }

    private Map<String, Object> champs() throws IOException, FileUploadException {
        ServletFileUpload envoi = new ServletFileUpload(new DiskFileItemFactory());
        envoi.setFileSizeMax(TAILLE_MAX);
        envoi.setSizeMax(2 * TAILLE_MAX);
        Map<String, Object> c = new HashMap<>();
        for (FileItem i : envoi.parseRequest(requete)) {
            c.put(i.getFieldName(), i.isFormField() ? i.getString("UTF-8") : i.get());
        }
        if (!(c.get("fichier") instanceof byte[]) || ((byte[]) c.get("fichier")).length == 0) {
            throw new IllegalArgumentException("Choisissez un fichier d'exemple.");
        }
        return c;
    }
}
