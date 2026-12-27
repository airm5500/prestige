package rest;

import dal.TUser;
import java.time.LocalDate;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.impl.DuplicatasService;
import util.Constant;

/**
 * Suite du plan du 27/12, point 9 : bouton « Réimpressions » de « Ventes terminées ». Droit P_CONTROLE_DUPLICATAS,
 * verifie ici et non a l'ecran seulement.
 */
@Path("v1/duplicatas")
@Produces("application/json")
public class DuplicatasRessource {

    static final String P_CONTROLE = "P_CONTROLE_DUPLICATAS";
    static final int PERIODE_MAX = 366;

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private DuplicatasService service;

    private static Response json(JSONObject o) {
        return Response.ok(o.toString()).build();
    }

    private static Response refus(String motif) {
        return json(new JSONObject().put("success", false).put("msg", motif));
    }

    /** L'ecran affiche le bouton seulement a qui a le droit. */
    @GET
    @Path("droit")
    public Response droit() {
        return json(new JSONObject().put("success", true).put("autorise",
                Droits.utilisateur(servletRequest) != null && Droits.a(servletRequest, P_CONTROLE)));
    }

    /** Motif du refus d'une periode, null si elle est bonne. */
    static String controlerPeriode(String du, String au) {
        try {
            LocalDate d = LocalDate.parse(du), a = LocalDate.parse(au);
            if (a.isBefore(d)) {
                return "La date de fin précède la date de début.";
            }
            return java.time.temporal.ChronoUnit.DAYS.between(d, a) >= PERIODE_MAX
                    ? "La période est limitée à " + PERIODE_MAX + " jours." : null;
        } catch (RuntimeException e) {
            return "Période invalide.";
        }
    }

    private String refusDemande(String du, String au) {
        if (Droits.utilisateur(servletRequest) == null) {
            return Constant.DECONNECTED_MESSAGE;
        }
        return Droits.a(servletRequest, P_CONTROLE) ? controlerPeriode(du, au)
                : "Vous n'avez pas le droit de contrôler les réimpressions.";
    }

    private String emplacement() {
        TUser u = Droits.utilisateur(servletRequest);
        return u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
    }

    @GET
    @Path("utilisateurs")
    public Response utilisateurs(@QueryParam("du") String du, @QueryParam("au") String au) {
        String motif = refusDemande(du, au);
        return motif != null ? refus(motif)
                : json(new JSONObject().put("success", true).put("debutSuivi", service.debutSuivi()).put("data",
                        service.utilisateurs(LocalDate.parse(du), LocalDate.parse(au), emplacement())));
    }

    /** {@code tous=true} : toutes les ventes ; sinon celles de {@code userId} (vide : auteur inconnu). */
    @GET
    @Path("ventes")
    public Response ventes(@QueryParam("du") String du, @QueryParam("au") String au,
            @QueryParam("userId") String userId, @QueryParam("tous") boolean tous) {
        String motif = refusDemande(du, au);
        return motif != null ? refus(motif)
                : json(new JSONObject().put("success", true).put("data", service.ventes(LocalDate.parse(du),
                        LocalDate.parse(au), emplacement(), tous ? null : StringUtils.defaultString(userId))));
    }
}
