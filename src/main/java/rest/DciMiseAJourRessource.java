package rest;

import dal.TPrivilege;
import dal.TUser;
import etiquetagepro.LecteurTableau;
import etiquetagepro.Tableau;
import java.util.List;
import java.util.UUID;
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
import javax.ws.rs.Produces;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.apache.commons.fileupload.FileItem;
import org.apache.commons.fileupload.disk.DiskFileItemFactory;
import org.apache.commons.fileupload.servlet.ServletFileUpload;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.impl.dci.MiseAJourDci;
import rest.service.impl.dci.MiseAJourDciService;
import util.CommonUtils;
import util.Constant;

/**
 * Plan du 29/11, point 8 : onglet « Mise à jour des produits » de Gestion DCI (droit P_SM_GESTION_DCI).
 * <ul>
 * <li>POST apercu (multipart : fichier CSV ou Excel) : lit le fichier, calcule la mise a jour sans rien modifier, garde
 * les lignes en session sous un jeton ;</li>
 * <li>champ « vider » (true) : toutes les DCI et tous les liens sont retires avant la mise a jour ;</li>
 * <li>POST reanalyser {jeton, vider} : refait l'apercu du fichier garde en session (case cochee ou decochee) ;</li>
 * <li>POST appliquer {jeton, empreinte} : applique, si la base n'a pas change depuis l'apercu ;</li>
 * <li>GET historique ; POST annuler {lot} : annule la derniere mise a jour.</li>
 * </ul>
 */
@Path("v1/dci-mise-a-jour")
@Produces("application/json")
public class DciMiseAJourRessource {

    static final String DROIT = "P_SM_GESTION_DCI";
    static final long TAILLE_MAX = 20L * 1024 * 1024;
    static final String SESSION = "prestige.dciMiseAJour";
    static final String FICHIER_MAYITE = "Propositions Mayité";
    private static final Logger LOG = Logger.getLogger(DciMiseAJourRessource.class.getName());

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private MiseAJourDciService service;
    @EJB
    private rest.service.impl.interactions.InteractionsService interactions;

    /** Fichier analyse, garde en session entre l'apercu et l'application. */
    static final class Analyse implements java.io.Serializable {
        private static final long serialVersionUID = 1L;
        final String jeton, fichier;
        final transient List<MiseAJourDci.Ligne> lignes;
        final boolean vider;

        Analyse(String jeton, String fichier, List<MiseAJourDci.Ligne> lignes, boolean vider) {
            this.jeton = jeton;
            this.fichier = fichier;
            this.lignes = lignes;
            this.vider = vider;
        }
    }

    private static JSONObject echec(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    private static Response json(JSONObject o) {
        return Response.ok(o.toString()).build();
    }

    @SuppressWarnings("unchecked")
    private JSONObject refus() {
        HttpSession s = servletRequest.getSession(false);
        if (s == null || s.getAttribute(Constant.AIRTIME_USER) == null) {
            return echec(Constant.DECONNECTED_MESSAGE);
        }
        if (!CommonUtils.hasAuthorityByName((List<TPrivilege>) s.getAttribute(Constant.USER_LIST_PRIVILEGE), DROIT)) {
            return echec("Vous n'avez pas le droit de gérer les DCI.").put("interdit", true);
        }
        return null;
    }

    private String utilisateur() {
        TUser u = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        return u == null ? null : u.getLgUSERID();
    }

    /** Lecture et apercu (reponse text/html : l'envoi de fichier d'ExtJS passe par une iframe cachee). */
    @POST
    @Path("apercu")
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    @Produces(MediaType.TEXT_HTML)
    public Response apercu() {
        JSONObject r = refus();
        if (r != null) {
            return json(r);
        }
        try {
            ServletFileUpload upload = new ServletFileUpload(new DiskFileItemFactory());
            upload.setFileSizeMax(TAILLE_MAX);
            upload.setSizeMax(TAILLE_MAX + 64 * 1024);
            FileItem fichier = null;
            boolean vider = false;
            for (FileItem item : upload.parseRequest(servletRequest)) {
                if (!item.isFormField() && fichier == null) {
                    fichier = item;
                } else if (item.isFormField() && "vider".equals(item.getFieldName())) {
                    vider = "true".equals(item.getString("UTF-8"));
                }
            }
            if (fichier == null || fichier.getSize() == 0) {
                return json(echec("Aucun fichier reçu (ou fichier vide)."));
            }
            String nom = StringUtils.defaultString(fichier.getName());
            nom = nom.substring(Math.max(nom.lastIndexOf('/'), nom.lastIndexOf('\\')) + 1);
            Tableau t = LecteurTableau.lire(nom, fichier.get(), null, true);
            int[] pos;
            try {
                pos = MiseAJourDci.colonnes(t.getColonnes());
            } catch (IllegalArgumentException e) {
                return json(echec(e.getMessage()));
            }
            if (t.getLignesIgnorees() > 0) {
                return json(echec("Fichier trop long : " + LecteurTableau.MAX_LIGNES + " lignes au plus ("
                        + t.getLignesIgnorees() + " lignes en trop). Coupez-le en plusieurs fichiers."));
            }
            List<MiseAJourDci.Ligne> lignes = MiseAJourDci.lignes(t.getLignes(), pos);
            if (lignes.isEmpty()) {
                return json(echec("Le fichier ne contient aucune ligne."));
            }
            JSONObject o = service.apercu(lignes, vider);
            String jeton = UUID.randomUUID().toString();
            servletRequest.getSession().setAttribute(SESSION, new Analyse(jeton, nom, lignes, vider));
            JSONObject colonnes = new JSONObject();
            String[] noms = { "picode", "psacip", "libelle", "codeDci", "nomDci" };
            for (int k = 0; k < noms.length; k++) {
                colonnes.put(noms[k], pos[k] < 0 ? "" : t.getColonnes().get(pos[k]));
            }
            return json(o.put("jeton", jeton).put("fichier", nom).put("colonnes", colonnes));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Mise a jour DCI : lecture du fichier", e);
            return json(echec("Lecture du fichier impossible : "
                    + StringUtils.defaultString(e.getMessage(), e.getClass().getSimpleName())));
        }
    }

    /**
     * Interactions en local (decisions du 08/12/2026) : les DCI trouvees par la mise a jour Mayite pour des articles
     * sans DCI passent par le meme apercu que un fichier, puis par « appliquer » ; jamais d'office.
     */
    @POST
    @Path("apercu-mayite")
    @Produces(MediaType.APPLICATION_JSON)
    public Response apercuMayite() {
        JSONObject r = refus();
        if (r != null) {
            return json(r);
        }
        List<MiseAJourDci.Ligne> lignes = new java.util.ArrayList<>();
        for (String[] p : interactions.propositionsDci()) {
            lignes.add(new MiseAJourDci.Ligne(lignes.size() + 1, "", p[0], p[1], "", p[2]));
        }
        if (lignes.isEmpty()) {
            return json(echec("Aucune proposition de Mayité en attente."));
        }
        JSONObject o = service.apercu(lignes, false);
        String jeton = UUID.randomUUID().toString();
        servletRequest.getSession().setAttribute(SESSION, new Analyse(jeton, FICHIER_MAYITE, lignes, false));
        return json(o.put("jeton", jeton).put("fichier", FICHIER_MAYITE).put("colonnes", new JSONObject()));
    }

    private Analyse analyse(JSONObject c) {
        Object a = servletRequest.getSession().getAttribute(SESSION);
        if (!(a instanceof Analyse) || ((Analyse) a).lignes == null
                || !((Analyse) a).jeton.equals(c.optString("jeton"))) {
            return null;
        }
        return (Analyse) a;
    }

    /** Nouvel apercu du fichier deja lu, avec ou sans vidage (la case de l'onglet). */
    @POST
    @Path("reanalyser")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response reanalyser(String corps) {
        JSONObject r = refus();
        if (r != null) {
            return json(r);
        }
        JSONObject c = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
        Analyse an = analyse(c);
        if (an == null) {
            return json(echec("Analyse introuvable ou remplacée : choisissez à nouveau le fichier."));
        }
        boolean vider = c.optBoolean("vider");
        JSONObject o = service.apercu(an.lignes, vider);
        String jeton = UUID.randomUUID().toString();
        servletRequest.getSession().setAttribute(SESSION, new Analyse(jeton, an.fichier, an.lignes, vider));
        return json(o.put("jeton", jeton).put("fichier", an.fichier));
    }

    @POST
    @Path("appliquer")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response appliquer(String corps) {
        JSONObject r = refus();
        if (r != null) {
            return json(r);
        }
        JSONObject c = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
        Analyse an = analyse(c);
        if (an == null) {
            return json(echec("Analyse introuvable ou remplacée : relancez l'analyse du fichier."));
        }
        if (c.has("vider") && c.optBoolean("vider") != an.vider) {
            return json(echec("La case « Vider les DCI existantes » a changé depuis l'analyse : relancez l'analyse."));
        }
        JSONObject o = service.appliquer(an.lignes, an.vider, c.optString("empreinte"), an.fichier, utilisateur());
        if (o.optBoolean("success")) {
            servletRequest.getSession().removeAttribute(SESSION);
        }
        return json(o);
    }

    @GET
    @Path("historique")
    public Response historique() {
        JSONObject r = refus();
        return json(r != null ? r : service.historique());
    }

    @POST
    @Path("annuler")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response annuler(String corps) {
        JSONObject r = refus();
        if (r != null) {
            return json(r);
        }
        JSONObject c = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
        return json(service.annuler(c.optString("lot"), utilisateur()));
    }
}
