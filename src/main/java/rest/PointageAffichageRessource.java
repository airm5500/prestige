package rest;

import javax.ejb.EJB;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.MobileService;
import rest.service.dto.CodePointageAffichageDTO;
import rest.service.impl.PointageBadgeService;

/**
 * Demande du 16/10 : QR de pointage mobile affiche par le bouton « Pointage » de la page de connexion, sans connexion,
 * sur les postes de l'officine seulement. Plan du 29/11, point 11 : le meme bouton permet de pointer avec son badge
 * (lecteur de codes-barres branche au poste).
 */
@Path("v1/pointage-affichage")
@Produces(MediaType.APPLICATION_JSON)
public class PointageAffichageRessource {

    @EJB
    private MobileService mobile;
    @EJB
    private PointageBadgeService badges;
    @Context
    private HttpServletRequest requete;

    @GET
    public Response code() {
        CodePointageAffichageDTO d = mobile.codePointageAffichage(requete.getRemoteAddr());
        if (d.isSuccess()) {
            d.setBadge(badges.actif());
        }
        return Response.status(d.isSuccess() ? 200 : 403).entity(d).header("Cache-Control", "no-store").build();
    }

    /**
     * Plan du 29/11, point 11 : pointage par le badge lu au poste (QR ou code-barres), sans connexion. Postes de
     * l'officine seulement ; essais limites par numero de badge et par poste, comme la connexion par badge.
     */
    @POST
    @Path("badge")
    @Consumes(MediaType.APPLICATION_JSON)
    public Response pointer(rest.service.dto.ConnexionBadgeDTO lu) {
        String ip = requete.getRemoteAddr();
        if (!util.PosteOfficine.estLocal(ip)) {
            return Response.status(403)
                    .entity(new JSONObject().put("success", false)
                            .put("msg", "Le pointage par badge ne se fait que sur les postes de l'officine.")
                            .toString())
                    .header("Cache-Control", "no-store").build();
        }
        String contenu = lu == null ? null : lu.getContenu();
        String numero = PointageBadgeService.numero(contenu);
        String cle = "pointage-badge:" + (numero == null ? "" : numero);
        /* compteur du poste propre au pointage : des badges refuses ne bloquent pas la connexion du poste */
        String poste = "pointage-badge@" + ip;
        rest.securite.LimiteConnexion limite = rest.securite.LimiteConnexion.instance();
        long attente = limite.attenteSecondes(cle, poste);
        if (attente > 0) {
            return reponse(new JSONObject().put("success", false).put("attente", attente).put("msg",
                    rest.securite.LimiteConnexion.message(attente)));
        }
        JSONObject r = badges.pointer(contenu);
        if (r.optBoolean("nonReconnu") || r.optBoolean("illisible")) {
            long bloque = limite.echec(cle, poste);
            if (bloque > 0) {
                r.put("attente", bloque).put("msg", rest.securite.LimiteConnexion.message(bloque));
            }
        } else if (r.optBoolean("success")) {
            limite.succes(cle, poste);
        }
        return reponse(r);
    }

    private static Response reponse(JSONObject o) {
        return Response.ok(o.toString()).header("Cache-Control", "no-store").build();
    }
}
