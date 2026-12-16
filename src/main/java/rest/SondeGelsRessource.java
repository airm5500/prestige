package rest;

import dal.TUser;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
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
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.SupportEventService;
import rest.service.impl.serveur.SondeGelsJournal;
import toolkits.parameters.commonparameter;

/**
 * Sonde des gels de page (demande du 10/12, gels de la caisse 1 de moaye et de la capitale).
 * <ul>
 * <li>GET v1/support/sonde-gels/etat : la sonde est-elle active sur ce poste (parametre SONDE_GELS_ACTIF = 1) ;</li>
 * <li>POST v1/support/sonde-gels : resume des mesures du navigateur, ecrit (champs connus seulement, voir
 * {@link SondeGelsJournal#nettoyer}) dans logs/sonde-gels-AAAA-MM-JJ.log du domaine. Utilisateur : la session ; poste :
 * obligatoire et stable ({@link SondeGelsJournal#poste}), jamais une adresse ; serveur et domaine : le Payara qui a
 * recu. Chaque Payara garde son fichier : il survit aux coupures du reseau entre caisse et serveur (16/12, capitale) ;
 * les fichiers des postes se reunissent ensuite par outils/diagnostic/ramasser-sonde-gels.py. Parametre a 0 : rien
 * n'est ecrit et la reponse dit au navigateur de s'arreter.</li>
 * </ul>
 * Session requise. Le corps n'est jamais journalise ailleurs.
 */
@Path("v1/support/sonde-gels")
@Produces("application/json")
public class SondeGelsRessource {

    private static final Logger LOG = Logger.getLogger(SondeGelsRessource.class.getName());
    private static final int TAILLE_MAX_CORPS = 256 * 1024;
    private static volatile LocalDate dernierePurge;

    @Inject
    private HttpServletRequest servletRequest;
    @Inject
    private config.AppConfig appConfig;
    @EJB
    private SupportEventService supportEventService;

    private TUser utilisateur() {
        HttpSession s = servletRequest.getSession(false);
        Object u = s == null ? null : s.getAttribute(commonparameter.AIRTIME_USER);
        return u instanceof TUser ? (TUser) u : null;
    }

    /** Valeur du parametre SONDE_GELS_ACTIF, null si elle n'a pas pu etre lue (base injoignable). */
    String parametre() {
        try {
            return supportEventService.getParameter("SONDE_GELS_ACTIF");
        } catch (Exception e) {
            return null;
        }
    }

    boolean actif() {
        return "1".equals(StringUtils.trimToEmpty(parametre()));
    }

    /**
     * Reception d'un releve : seul un « non » lu en base arrete la sonde. Parametre illisible (coupure du reseau entre
     * la caisse et la base : getParameter rend null) : la sonde deja installee continue et le releve est ecrit dans le
     * fichier local de la caisse (retour de Codex du 16/12 : avant, la coupure arretait la sonde jusqu'au rechargement,
     * au moment meme ou l'on veut mesurer).
     */
    public static boolean recevoirActif(String valeur) {
        return valeur == null || "1".equals(valeur.trim());
    }

    @GET
    @Path("etat")
    public Response etat() {
        if (utilisateur() == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        return Response.ok(new JSONObject().put("actif", actif()).toString()).build();
    }

    @POST
    @Consumes({ "application/json", "text/plain" })
    public Response recevoir(String corps) {
        TUser u = utilisateur();
        if (u == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        if (!recevoirActif(parametre())) {
            return Response.ok(new JSONObject().put("actif", false).put("ecrit", false).toString()).build();
        }
        boolean ecrit = false;
        try {
            if (corps != null && corps.length() <= TAILLE_MAX_CORPS) {
                LocalDateTime maintenant = LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS);
                /*
                 * poste de la caisse (sonde 2.0, 16/12) : obligatoire et stable, jamais l'adresse reseau (voir
                 * SondeGelsJournal.poste) ; le Payara qui recoit ajoute son nom (serveur, domaine)
                 */
                JSONObject recu = new JSONObject(corps);
                String enTete = servletRequest.getHeader("X-Poste");
                try {
                    enTete = enTete == null ? null : java.net.URLDecoder.decode(enTete, "UTF-8");
                } catch (Exception e) {
                    /* en-tete mal encode : pris tel quel, puis nettoye */
                }
                String[] poste = SondeGelsJournal.poste(enTete, recu,
                        SondeGelsJournal.requeteLocale(servletRequest.getRemoteAddr(), servletRequest.getLocalAddr()),
                        job.PosteLocal.nomMachine());
                /* date avec ses secondes, meme a :00 (LocalDateTime.toString les omet : retour sanwi du 16/12) */
                JSONObject ligne = SondeGelsJournal.nettoyer(recu,
                        maintenant.format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss")),
                        poste[0], StringUtils.defaultString(u.getStrLOGIN()),
                        SondeGelsJournal.navigateur(servletRequest.getHeader("User-Agent")));
                ligne.put("posteSource", poste[1]);
                java.nio.file.Path dossier = SondeGelsJournal.dossier();
                LocalDate jour = maintenant.toLocalDate();
                if (!jour.equals(dernierePurge)) {
                    dernierePurge = jour;
                    SondeGelsJournal.purger(dossier, jour);
                }
                /* plusieurs caisses peuvent partager ce serveur : leur adresse les distingue */
                ligne.put("adresse", SondeGelsJournal.adresse(servletRequest.getRemoteAddr()));
                ligne.put("serveur", job.PosteLocal.identifiant(appConfig == null || appConfig.isServerMode()));
                ligne.put("domaine", SondeGelsJournal.domaine());
                ecrit = SondeGelsJournal.ecrire(dossier, jour, ligne.toString());
            }
        } catch (Exception e) {
            /* jamais le corps : seulement la nature de l'erreur */
            LOG.log(Level.FINE, "sonde des gels : envoi refuse ({0})", e.getClass().getSimpleName());
        }
        return Response.ok(new JSONObject().put("actif", true).put("ecrit", ecrit).toString()).build();
    }
}
