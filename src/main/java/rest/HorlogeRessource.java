package rest;

import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.impl.HorlogeService;
import rest.service.impl.HorlogeVeille;
import util.ContexteRequete;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 * DATE ET HEURE DU SERVEUR (retours du 25/10, point 2) : etat (GET), lu par le rappel de chaque poste toutes les 5
 * minutes, et synchronisation (POST, bouton « Mettre a jour » du rappel). Tout utilisateur connecte.
 */
@Path("v1/horloge")
@Produces("application/json")
public class HorlogeRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private HorlogeService service;
    @EJB
    private HorlogeVeille veille;

    private boolean connecte() {
        HttpSession s = servletRequest.getSession(false);
        return s != null && s.getAttribute(commonparameter.AIRTIME_USER) != null;
    }

    private static Response deconnecte() {
        return Response.ok(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                .build();
    }

    @GET
    @Path("etat")
    public Response etat() {
        if (!connecte()) {
            return deconnecte();
        }
        return Response.ok(service.etat().toString()).build();
    }

    /**
     * Cahier du 24/11 : bandeau de la page de connexion, SANS session (liste blanche de AuthenticationFilter). Ne rend
     * que la date du serveur et l'état (OK, BLOQUE, REGULARISATION) : ni cause, ni écart, ni nom.
     */
    @GET
    @Path("public")
    public Response etatPublic() {
        return Response.ok(service.etatPublic().toString()).build();
    }

    private String utilisateur() {
        dal.TUser u = Droits.utilisateur(servletRequest);
        return u == null ? null : u.getLgUSERID();
    }

    /**
     * Profil qui autorise la régularisation : parmi TOUS les profils actifs de l'utilisateur (relecture Codex : un
     * utilisateur « Vendeur » puis « Pharmacien » était refusé, et « Vendeur » puis « Super Administrateur » tracé «
     * Vendeur »), le super administrateur d'abord, puis l'administrateur, puis le pharmacien. null : refusé.
     */
    static dal.TRole profilAutorisantRegularisation(dal.TUser u) {
        if (u == null || u.getTRoleUserCollection() == null) {
            return null;
        }
        dal.TRole admin = null, pharmacien = null;
        for (dal.TRoleUser lien : u.getTRoleUserCollection()) {
            dal.TRole r = lien.getLgROLEID();
            if (r == null || !commonparameter.statut_enable.equalsIgnoreCase(r.getStrSTATUT())) {
                continue;
            }
            if (bll.userManagement.user.estRoleSuperAdmin(r)) {
                return r;
            }
            if (admin == null && bll.userManagement.user.estRoleAdmin(r)) {
                admin = r;
            }
            if (pharmacien == null && bll.userManagement.user.estRolePharmacien(r)) {
                pharmacien = r;
            }
        }
        return admin != null ? admin : pharmacien;
    }

    /** Libellé tracé : le profil qui autorise, sinon le premier profil actif ; l'utilisateur système « 00 ». */
    private static String libelleProfil(dal.TUser u, dal.TRole autorisant) {
        dal.TRole r = autorisant != null ? autorisant : bll.userManagement.user.roleActif(u);
        if (r != null && r.getStrNAME() != null) {
            return r.getStrNAME();
        }
        return bll.userManagement.user.estSuperAdmin(u) ? "super administrateur" : "aucun";
    }

    /** Fenêtre de blocage affichée sur un poste (une fois par apparition) : tracée avec le poste et l'utilisateur. */
    @POST
    @Path("affichage")
    public Response affichage() {
        if (!connecte()) {
            return deconnecte();
        }
        HorlogeVeille.Instantane inst = veille.etatActuel();
        veille.tracer("FENETRE_AFFICHEE", inst.resultat, inst.resultat.estimationRetenueMs,
                ContexteRequete.poste(servletRequest), utilisateur(), null);
        return Response.ok(new JSONObject().put("success", true).toString()).build();
    }

    /**
     * Cahier du 24/11 : ouverture (ouvrir = 1) ou fermeture (ouvrir = 0) de la régularisation à date passée. Demande du
     * 17/12/2026 : super administrateur, administrateur et pharmacien (profils marqués, comme pour les droits ADMIN) ;
     * tout autre profil est refusé (403). Ouverture, fermeture et refus sont tracés avec le poste, l'utilisateur et son
     * profil.
     */
    @POST
    @Path("regularisation/{ouvrir}")
    public Response regularisation(@javax.ws.rs.PathParam("ouvrir") String ouvrir) {
        if (!connecte()) {
            return deconnecte();
        }
        String poste = ContexteRequete.poste(servletRequest), qui = utilisateur();
        boolean o = "1".equals(ouvrir);
        dal.TUser u = Droits.utilisateur(servletRequest);
        dal.TRole autorisant = profilAutorisantRegularisation(u);
        boolean systeme = u != null && "00".equals(u.getLgUSERID());
        String profil = libelleProfil(u, autorisant);
        if (autorisant == null && !systeme) {
            veille.tracer("REGULARISATION_REFUSEE", null, null, poste, qui,
                    (o ? "ouverture" : "fermeture") + " demandée par le profil " + profil + " (non autorisé)");
            return Droits.interdit("Régularisation à date passée (super administrateur, administrateur ou pharmacien)");
        }
        veille.regulariser(o, qui, poste, "profil : " + profil);
        HorlogeVeille.Instantane apres = veille.etatActuel();
        return Response.ok(new JSONObject().put("success", true).put("regularisation", o)
                .put("bloque", apres.resultat.bloque).toString()).build();
    }

    @POST
    @Path("synchroniser")
    public Response synchroniser() {
        if (!connecte()) {
            return deconnecte();
        }
        String poste = ContexteRequete.poste(servletRequest), qui = utilisateur();
        HorlogeVeille.Instantane avant = veille.etatActuel();
        veille.tracer("MISE_A_JOUR_DEMANDEE", avant.resultat, avant.resultat.estimationRetenueMs, poste, qui, null);
        JSONObject r = service.synchroniser();
        HorlogeVeille.Instantane apres = veille.etatActuel();
        veille.tracer(r.optBoolean("success") ? "MISE_A_JOUR_FAITE" : "MISE_A_JOUR_REFUSEE", apres.resultat,
                apres.resultat.estimationRetenueMs, poste, qui, r.optString("msg", null));
        r.put("bloque", apres.resultat.bloque);
        return Response.ok(r.toString()).build();
    }
}
