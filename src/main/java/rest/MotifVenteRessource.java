package rest;

import dal.TPrivilege;
import dal.TUser;
import java.util.List;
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
import org.json.JSONObject;
import rest.qualifier.SalesPrimary;
import rest.service.MotifVenteService;
import rest.service.SalesService;
import util.CommonUtils;
import util.Constant;

/**
 * Plan du 08/11, point 18 : motif obligatoire sur l'annulation et la modification d'une vente ; recapitulatif par motif
 * et par auteur de la vente (onglet « Analyse » des ventes annulees, activite des equipes).
 */
@Path("v1/vente-motifs")
@Produces("application/json")
@Consumes("application/json")
public class MotifVenteRessource {

    /* ticket RNE (22/12) : envoi a la FNE apres cloture, avoir apres annulation ; inactif a KEY_RNE_TICKET = 0 */
    @javax.ejb.EJB
    private rest.service.fne.RneVenteService rneVenteService;

    @Inject
    private HttpServletRequest servletRequest;
    @Inject
    @SalesPrimary
    SalesService salesService;
    @EJB
    private MotifVenteService motifVenteService;

    private TUser utilisateur() {
        HttpSession hs = servletRequest.getSession();
        return (TUser) hs.getAttribute(Constant.AIRTIME_USER);
    }

    private static Response json(JSONObject o) {
        return Response.ok().entity(o.toString()).build();
    }

    private static Response refus(String msg) {
        return json(new JSONObject().put("success", false).put("msg", msg));
    }

    @GET
    @Path("motifs")
    public Response motifs() {
        if (utilisateur() == null) {
            return refus(Constant.DECONNECTED_MESSAGE);
        }
        return json(new JSONObject().put("success", true).put("data", motifVenteService.motifs()));
    }

    /** Annulation avec motif : memes droits et meme service que l'annulation de « Ventes terminées ». */
    @POST
    @Path("annulation/{id}")
    public Response annuler(@PathParam("id") String id, String corps) {
        TUser tu = utilisateur();
        if (tu == null) {
            return refus(Constant.DECONNECTED_MESSAGE);
        }
        @SuppressWarnings("unchecked")
        boolean droit = CommonUtils.hasAuthorityByName(
                (List<TPrivilege>) servletRequest.getSession().getAttribute(Constant.USER_LIST_PRIVILEGE),
                Constant.P_BT_ANNULER_VENTE);
        if (!droit) {
            return refus("Vous n'avez pas l'autorisation d'annuler une vente");
        }
        JSONObject p = corps == null || corps.isEmpty() ? new JSONObject() : new JSONObject(corps);
        String motifId = p.optString("motifId", ""), commentaire = p.optString("commentaire", "");
        String r = motifVenteService.refus(motifId, commentaire);
        if (r != null) {
            return refus(r);
        }
        /* auteur d'origine lu AVANT l'annulation (elle remplace l'utilisateur de la vente par l'annulateur) */
        JSONObject origine = motifVenteService.origine(id);
        if (p.optBoolean("avecLiee", false)) {
            /* plan du 17/12, point 10 : la vente et sa vente liee, tout ou rien ; le motif vaut pour les deux */
            JSONObject liee = salesService.venteLieeAAnnuler(id);
            JSONObject origineLiee = liee.optBoolean("proposer")
                    ? motifVenteService.origine(liee.getString("venteLieeId")) : null;
            JSONObject res = salesService.annulerVenteEtLiee(tu, id);
            if (res.optBoolean("success")) {
                res.put("rne", rneVenteService.avoirSiCertifiee(id));
                res.put("rneVenteLiee", rneVenteService.avoirSiCertifiee(res.optString("venteLieeId", null)));
                if (origine != null) {
                    motifVenteService.enregistrerAnnulation(origine, motifId, commentaire, tu);
                }
                if (origineLiee != null) {
                    motifVenteService.enregistrerAnnulation(origineLiee, motifId, commentaire, tu);
                }
            }
            return json(res);
        }
        JSONObject res = salesService.annulerVente(tu, id);
        if (res.optBoolean("success")) {
            res.put("rne", rneVenteService.avoirSiCertifiee(id));
        }
        if (res.optBoolean("success") && origine != null) {
            motifVenteService.enregistrerAnnulation(origine, motifId, commentaire, tu);
        }
        return json(res);
    }

    /** Plan du 17/12, point 10 : le menu d'annulation propose-t-il d'annuler aussi la vente liee ? */
    @GET
    @Path("annulation/{id}/vente-liee")
    public Response venteLiee(@PathParam("id") String id) {
        if (utilisateur() == null) {
            return refus(Constant.DECONNECTED_MESSAGE);
        }
        return json(salesService.venteLieeAAnnuler(id));
    }

    /** Droit dedie de l'annulation a la date de la vente (demande du 16/12). */
    public static final String P_BT_ANNULER_VENTE_DATEE = "P_BT_ANNULER_VENTE_DATEE";

    @SuppressWarnings("unchecked")
    private boolean droitAnnulationDatee() {
        return CommonUtils.hasAuthorityByName(
                (List<TPrivilege>) servletRequest.getSession().getAttribute(Constant.USER_LIST_PRIVILEGE),
                P_BT_ANNULER_VENTE_DATEE);
    }

    /** L'ecran demande une fois s'il montre l'icone « Annuler à la date de la vente », et jusqu'a quel recul. */
    @GET
    @Path("annulation-datee/droit")
    public Response droitAnnulationDateeRoute() {
        if (utilisateur() == null) {
            return refus(Constant.DECONNECTED_MESSAGE);
        }
        boolean autorise = droitAnnulationDatee();
        return json(new JSONObject().put("success", true).put("autorise", autorise).put("reculJours",
                autorise ? salesService.reculAnnulationDatee() : 0));
    }

    /**
     * Annulation d'une vente d'un jour passe, datee du jour de la vente : droit dedie, motif obligatoire (meme liste
     * que l'annulation habituelle, enregistre aussi dans le recapitulatif des motifs).
     */
    @POST
    @Path("annulation-datee/{id}")
    public Response annulerDatee(@PathParam("id") String id, String corps) {
        TUser tu = utilisateur();
        if (tu == null) {
            return refus(Constant.DECONNECTED_MESSAGE);
        }
        if (!droitAnnulationDatee()) {
            return refus("Vous n'avez pas l'autorisation d'annuler une vente à la date de la vente");
        }
        JSONObject p = corps == null || corps.isEmpty() ? new JSONObject() : new JSONObject(corps);
        String motifId = p.optString("motifId", ""), commentaire = p.optString("commentaire", "").trim();
        String r = motifVenteService.refus(motifId, commentaire);
        if (r != null) {
            return refus(r);
        }
        String libelle = null;
        org.json.JSONArray motifs = motifVenteService.motifs();
        for (int i = 0; i < motifs.length(); i++) {
            if (motifId.equals(motifs.getJSONObject(i).optString("id"))) {
                libelle = motifs.getJSONObject(i).optString("libelle");
            }
        }
        String texte = (libelle == null ? "" : libelle) + (commentaire.isEmpty() ? "" : " : " + commentaire);
        JSONObject origine = motifVenteService.origine(id);
        JSONObject res = salesService.annulerVenteDatee(tu, id, texte);
        if (res.optBoolean("success") && origine != null) {
            motifVenteService.enregistrerAnnulation(origine, motifId, commentaire, tu);
        }
        return json(res);
    }

    /** Lecture des traces d'annulation datee (qui, saisie reelle, date d'effet, motif), par jour de saisie. */
    @GET
    @Path("annulation-datee/traces")
    public Response tracesAnnulationDatee(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd) {
        if (utilisateur() == null) {
            return refus(Constant.DECONNECTED_MESSAGE);
        }
        if (!droitAnnulationDatee()) {
            return refus("Vous n'avez pas l'autorisation de consulter les annulations datées");
        }
        java.time.LocalDate fin = dtEnd == null || dtEnd.isEmpty() ? java.time.LocalDate.now()
                : java.time.LocalDate.parse(dtEnd);
        java.time.LocalDate debut = dtStart == null || dtStart.isEmpty() ? fin.minusDays(30)
                : java.time.LocalDate.parse(dtStart);
        return json(new JSONObject().put("success", true).put("data", salesService.tracesAnnulationDatee(debut, fin)));
    }

    @POST
    @Path("modification/{id}")
    public Response modification(@PathParam("id") String id, String corps) {
        TUser tu = utilisateur();
        if (tu == null) {
            return refus(Constant.DECONNECTED_MESSAGE);
        }
        JSONObject p = corps == null || corps.isEmpty() ? new JSONObject() : new JSONObject(corps);
        return json(motifVenteService.ouvrirModification(id, p.optString("motifId", ""), p.optString("commentaire", ""),
                tu));
    }

    @GET
    @Path("recap")
    public Response recap(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("type") String type, @QueryParam("employeId") String employeId) {
        if (utilisateur() == null) {
            return refus(Constant.DECONNECTED_MESSAGE);
        }
        return json(motifVenteService.recap(dtStart, dtEnd, type, employeId));
    }
}
