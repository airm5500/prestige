package rest;

import dal.TPrivilege;
import dal.TUser;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.core.Response;
import org.apache.commons.fileupload.FileItem;
import org.apache.commons.fileupload.FileUploadException;
import org.apache.commons.fileupload.disk.DiskFileItemFactory;
import org.apache.commons.fileupload.servlet.ServletFileUpload;
import org.json.JSONObject;
import rest.service.impl.PilotageHistoriqueExterne;
import rest.service.impl.PilotageService;
import util.CommonUtils;
import util.Constant;

/**
 * Plan du 14/12, point 10 : menu « Reprise de l'historique » (ANALYSE DE GESTION). Lecture, saisie et retrait des mois
 * repris d'un autre logiciel, reserves au droit du menu. Les montants s'ajoutent au pilotage (PilotageService).
 */
@Path("v1/reprise-historique")
@Produces("application/json")
public class RepriseHistoriqueRessource {

    public static final String P_MENU = "P_SM_REPRISE_HISTORIQUE";
    private static final long TAILLE_MAX = 10L * 1024 * 1024;

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private PilotageService service;

    /** Utilisateur connecte ayant le droit du menu, ou null (la reponse de refus est alors dans {@code refus}). */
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
                    "Vous n'avez pas le droit de reprendre l'historique.");
            return null;
        }
        return u;
    }

    @GET
    public Response liste() {
        JSONObject[] refus = new JSONObject[1];
        if (autorise(refus) == null) {
            return Response.ok(refus[0].toString()).build();
        }
        return Response.ok(service.repriseListe().toString()).build();
    }

    /** Saisie d'un mois : {mois: "AAAA-MM", caTtc, achatsTtc, caHt (facultatif), nbVentes (facultatif)}. */
    @POST
    @Consumes("application/json")
    public Response enregistrer(String corps) {
        JSONObject[] refus = new JSONObject[1];
        TUser u = autorise(refus);
        if (u == null) {
            return Response.ok(refus[0].toString()).build();
        }
        JSONObject c;
        try {
            c = new JSONObject(corps == null || corps.trim().isEmpty() ? "{}" : corps);
        } catch (Exception e) {
            return Response.ok(new JSONObject().put("success", false).put("message", "Saisie illisible.").toString())
                    .build();
        }
        /* demande du 28/12 : comptant, credit, marge et TVA, lus seulement en saisie detaillee */
        Long[] v = new Long[8];
        String[] cles = { "caTtc", "achatsTtc", "caHt", "nbVentes", "comptant", "credit", "marge", "tva" };
        for (int i = 0; i < cles.length; i++) {
            Object o = c.opt(cles[i]);
            String t = o == null || JSONObject.NULL.equals(o) ? "" : String.valueOf(o);
            try {
                v[i] = PilotageHistoriqueExterne.entier(t);
            } catch (NumberFormatException e) {
                return Response.ok(new JSONObject().put("success", false)
                        .put("message", "Montants entiers seulement (" + cles[i] + ").").toString()).build();
            }
        }
        String erreur = service.repriseEnregistrer(c.optString("mois"), v[0], v[1], v[2], v[3],
                new Long[] { v[4], v[5], v[6], v[7] }, u.getLgUSERID());
        if (erreur != null) {
            return Response.ok(new JSONObject().put("success", false).put("message", erreur).toString()).build();
        }
        return Response.ok(new JSONObject().put("success", true).put("message", "Mois enregistré.").toString()).build();
    }

    /**
     * Demande du 28/12 : les deux reglages de la reprise, {saisie: SIMPLE | DETAILLEE} et/ou {periodePartielle:
     * NON_COMPTE | PRORATA}. Meme droit que la saisie.
     */
    @POST
    @Path("reglages")
    @Consumes("application/json")
    public Response reglages(String corps) {
        JSONObject[] refus = new JSONObject[1];
        if (autorise(refus) == null) {
            return Response.ok(refus[0].toString()).build();
        }
        JSONObject c;
        try {
            c = new JSONObject(corps == null || corps.trim().isEmpty() ? "{}" : corps);
        } catch (Exception e) {
            return Response.ok(new JSONObject().put("success", false).put("message", "Réglage illisible.").toString())
                    .build();
        }
        String erreur = service.repriseReglages(c.has("saisie") ? c.optString("saisie") : null,
                c.has("periodePartielle") ? c.optString("periodePartielle") : null);
        return Response.ok(new JSONObject().put("success", erreur == null)
                .put("message", erreur == null ? "Réglage enregistré." : erreur).toString()).build();
    }

    private static Response refus(String message) {
        return Response.ok(new JSONObject().put("success", false).put("message", message).toString()).build();
    }

    /** Import (29/12), etape 1 : multipart, champ « fichier » (CSV, Excel ou PDF). Rend l'apercu, n'ecrit rien. */
    @POST
    @Path("import/lecture")
    @Consumes("multipart/form-data")
    public Response lireFichier() {
        JSONObject[] refus = new JSONObject[1];
        if (autorise(refus) == null) {
            return Response.ok(refus[0].toString()).build();
        }
        byte[] f = null;
        try {
            ServletFileUpload envoi = new ServletFileUpload(new DiskFileItemFactory());
            envoi.setFileSizeMax(TAILLE_MAX);
            envoi.setSizeMax(TAILLE_MAX + 100_000);
            for (FileItem i : envoi.parseRequest(servletRequest)) {
                if (!i.isFormField() && "fichier".equals(i.getFieldName())) {
                    f = i.get();
                }
            }
        } catch (FileUploadException e) {
            return refus("Fichier trop volumineux ou mal reçu (10 Mo au plus).");
        }
        if (f == null || f.length == 0) {
            return refus("Choisissez un fichier non vide.");
        }
        return Response.ok(service.repriseImportLire(f).toString()).build();
    }

    /**
     * Import, etape 2 : {lignes: [{mois, caTtc, achatsTtc, ..., remplace}]} confirmees a l'ecran ; toutes ou aucune.
     */
    @POST
    @Path("import")
    @Consumes("application/json")
    public Response importer(String corps) {
        JSONObject[] refus = new JSONObject[1];
        TUser u = autorise(refus);
        if (u == null) {
            return Response.ok(refus[0].toString()).build();
        }
        try {
            JSONObject c = new JSONObject(corps == null || corps.trim().isEmpty() ? "{}" : corps);
            return Response.ok(service.repriseImporter(c.optJSONArray("lignes"), c.optString("saisie"), u.getLgUSERID())
                    .toString()).build();
        } catch (org.json.JSONException e) {
            return refus("Import illisible.");
        } catch (javax.ejb.EJBException e) {
            java.util.logging.Logger.getLogger(RepriseHistoriqueRessource.class.getName())
                    .log(java.util.logging.Level.WARNING, "import de la reprise non enregistre", e);
            return refus("L'import n'a pas pu être enregistré : aucun mois n'a été modifié. Relisez le fichier.");
        }
    }

    /** Modele CSV a remplir dans Excel. */
    @GET
    @Path("import/modele")
    @Produces("text/csv")
    public Response modele() {
        JSONObject[] refus = new JSONObject[1];
        if (autorise(refus) == null) {
            return Response.status(Response.Status.FORBIDDEN).build();
        }
        return Response.ok(service.repriseModele().getBytes(java.nio.charset.StandardCharsets.UTF_8))
                .type("text/csv;charset=UTF-8")
                .header("Content-Disposition", "attachment; filename=\"modele-reprise-historique.csv\"").build();
    }

    @DELETE
    @Path("{mois}")
    public Response retirer(@PathParam("mois") String mois) {
        JSONObject[] refus = new JSONObject[1];
        if (autorise(refus) == null) {
            return Response.ok(refus[0].toString()).build();
        }
        if (mois == null || !mois.matches("\\d{4}-\\d{2}")) {
            return Response.ok(new JSONObject().put("success", false).put("message", "Mois invalide.").toString())
                    .build();
        }
        boolean fait = service.repriseRetirer(mois);
        return Response.ok(new JSONObject().put("success", fait)
                .put("message", fait ? "Mois retiré." : "Ce mois n'était pas repris.").toString()).build();
    }
}
