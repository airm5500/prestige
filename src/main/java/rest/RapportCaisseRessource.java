package rest;

import javax.ejb.EJB;
import javax.ws.rs.GET;
import javax.ws.rs.HeaderParam;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.impl.serveur.RapportCaisses;
import rest.service.impl.serveur.RapportCaissesService;
import rest.service.impl.serveur.RapportJourService;

/**
 * Cote caisse (demande du 19/12) : le serveur lit ici le rapport du jour de ce Payara. Pas de session : chaque appel
 * porte l'heure et la signature HMAC de sa route avec la cle partagee {@code SUPPORT_RAPPORT_JETON} (lue dans la base
 * commune ; vide = route fermee). Une signature fausse ou de plus de 5 minutes recoit 403. Le contenu est celui du
 * rapport du jour sans le compte des utilisateurs ({@link RapportCaisses#sansNominatif}) : postes, routes avec {id},
 * nombres et heures.
 */
@Path("v1/support/rapport-caisse")
@Produces("application/json")
public class RapportCaisseRessource {

    @EJB
    private RapportJourService rapportJour;
    @EJB
    private RapportCaissesService caisses;

    private boolean refuse(String route, String heure, String signature) {
        return !RapportCaisses.verifier(caisses.jetonCaisse(), route, heure, signature,
                System.currentTimeMillis() / 1000);
    }

    private static Response refus() {
        return Response.status(Response.Status.FORBIDDEN)
                .entity(new JSONObject().put("success", false).put("message", "Signature refusée.").toString()).build();
    }

    @GET
    @Path("periode")
    public Response periode(@QueryParam("du") String du, @QueryParam("au") String au,
            @HeaderParam("X-Prestige-Heure") String heure, @HeaderParam("X-Prestige-Signature") String signature) {
        if (refuse("periode?du=" + du + "&au=" + au, heure, signature)) {
            return refus();
        }
        java.time.LocalDate[] p = SupportServeurRessource.periode(du, au, java.time.LocalDate.now());
        if (p == null) {
            return Response.ok(new JSONObject().put("success", false).put("message", "Période refusée.").toString())
                    .build();
        }
        return Response
                .ok(RapportCaisses.sansNominatif(rapportJour.periode(p[0], p[1]).put("success", true)).toString())
                .build();
    }

    @GET
    @Path("jour")
    public Response jour(@QueryParam("jour") String jour, @HeaderParam("X-Prestige-Heure") String heure,
            @HeaderParam("X-Prestige-Signature") String signature) {
        if (refuse("jour?jour=" + jour, heure, signature)) {
            return refus();
        }
        java.time.LocalDate[] p = SupportServeurRessource.periode(jour, jour, java.time.LocalDate.now());
        if (p == null) {
            return Response.ok(new JSONObject().put("success", false).put("message", "Jour refusé.").toString())
                    .build();
        }
        return Response.ok(RapportCaisses
                .sansNominatif(new JSONObject().put("success", true).put("rapport", rapportJour.rapport(p[0])))
                .toString()).build();
    }
}
