package rest;

import dal.TUser;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import util.Constant;

/**
 * Informations de la page de connexion (13/10 : la page n'est plus une JSP). Sans connexion : nom et version de
 * l'application, et si le poste est deja connecte (la page renvoie alors a l'accueil). Rien d'autre.
 */
@Path("v1/app")
@Produces("application/json; charset=UTF-8")
public class AppInfoRessource {

    @Inject
    private HttpServletRequest requete;

    /**
     * Support d'appaul du 07/12 (demarrage du matin) : chaque appel relisait et analysait les fichiers XML de
     * configuration du poste, alors que le nom et la version ne changent qu'avec un nouveau paquet (donc un
     * redeploiement, qui recharge cette classe). Ils sont lus une fois ; une lecture en echec est retentee a l'appel
     * suivant.
     */
    static java.util.function.Supplier<String[]> lecteur = () -> {
        toolkits.utils.jdom.InitRessource();
        toolkits.utils.jdom.LoadRessource();
        return new String[] { toolkits.utils.jdom.APP_NAME, toolkits.utils.jdom.APP_VERSION };
    };
    static volatile String[] nomVersion;

    static String[] nomVersion() {
        String[] lu = nomVersion;
        if (lu != null) {
            return lu;
        }
        String nom = "Prestige";
        String version = "";
        try {
            String[] brut = lecteur.get();
            if (brut[0] != null && !brut[0].trim().isEmpty()) {
                nom = brut[0].trim();
            }
            version = brut[1] == null ? "" : brut[1].trim();
            nomVersion = new String[] { nom, version };
        } catch (RuntimeException e) {
            // ressources illisibles : la page garde « Prestige » sans version, et relira au prochain appel
        }
        return new String[] { nom, version };
    }

    @GET
    @Path("info")
    public Response info() {
        String[] nv = nomVersion();
        String nom = nv[0];
        String version = nv[1];
        HttpSession s = requete.getSession(false);
        boolean connecte = s != null && s.getAttribute(Constant.AIRTIME_USER) instanceof TUser;
        // Rapport du 13/11, point 4 : tant que le prechauffage n'est pas fini, la page affiche « Demarrage en cours »
        // et garde la connexion demandee jusqu'a ce qu'il le soit (aucun detail technique : page sans session)
        return Response
                .ok(new JSONObject().put("nom", nom).put("version", version).put("connecte", connecte)
                        .put("pret", util.EtatDemarrage.pret())
                        .put("demarrageSecondes", util.EtatDemarrage.dureeMs() / 1000).toString())
                .header("Cache-Control", "no-store").build();
    }
}
