package rest;

import dal.TUser;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Iterator;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.HeaderParam;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.mobile.SynchroTerminalRegles;
import rest.service.mobile.SynchroTerminalService;

/**
 * Synchronisations des terminaux (05/12/2026) : a chaque connexion, le terminal annonce sa file hors ligne.
 * <p>
 * {@code POST v1/app-vente/synchronisation/etat} {enAttente, plusAncienne?, parType?: {VENTE: n, ...}}, en-tetes
 * {@code X-Appareil} (empreinte, 12 caracteres gardes) ou a defaut {@code X-Poste}, et {@code X-Officine} facultatif.
 * Session habituelle (cookie). Une ligne par terminal, remplacee a chaque annonce ; seulement des nombres et des
 * heures, jamais le contenu des operations.
 * <ul>
 * <li>200 {success, officine {id}, memeOfficine (null si X-Officine absent)} ;</li>
 * <li>400 {success:false, code: REQUETE_INVALIDE} : ni appareil ni poste, ou enAttente absent ou hors 0..100000 ;</li>
 * <li>404 {code: INDISPONIBLE} : migration V8.2.9 non passee.</li>
 * </ul>
 */
@Path("v1/app-vente/synchronisation")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class MobileSynchronisationRessource {

    static final int EN_ATTENTE_MAX = 100_000;

    @EJB
    private SynchroTerminalService service;
    @Inject
    private HttpServletRequest servletRequest;

    @POST
    @Path("etat")
    public Response etat(String corps, @HeaderParam(SynchroTerminalRegles.EN_TETE_APPAREIL) String appareilBrut,
            @HeaderParam("X-Poste") String posteBrut,
            @HeaderParam(SynchroTerminalRegles.EN_TETE_OFFICINE) String officineBrute) {
        TUser u = Droits.utilisateur(servletRequest);
        if (u == null) {
            return reponse(401,
                    new JSONObject().put("success", false).put("msg", "Session expirée : reconnectez-vous."));
        }
        if (!service.disponible()) {
            return reponse(404, new JSONObject().put("success", false).put("code", "INDISPONIBLE").put("msg",
                    "Suivi des synchronisations absent de ce serveur."));
        }
        JSONObject o;
        try {
            o = new JSONObject(corps == null || corps.trim().isEmpty() ? "{}" : corps);
        } catch (RuntimeException e) {
            return invalide("Corps JSON attendu : {enAttente, plusAncienne, parType}.");
        }
        String appareil = SynchroTerminalRegles.appareil(appareilBrut);
        String poste = SynchroTerminalRegles.nom(posteBrut);
        if (appareil == null && poste == null) {
            return invalide("En-tête X-Appareil (empreinte) ou X-Poste attendu.");
        }
        Object n = o.opt("enAttente");
        if (!(n instanceof Number) || ((Number) n).doubleValue() != ((Number) n).intValue()
                || ((Number) n).intValue() < 0 || ((Number) n).intValue() > EN_ATTENTE_MAX) {
            return invalide("enAttente : nombre entier de 0 à " + EN_ATTENTE_MAX + " attendu.");
        }
        LocalDateTime plusAncienne = SynchroTerminalRegles.saisieLe(o.optString("plusAncienne", null),
                ZoneId.systemDefault());
        String parType = parType(o.optJSONObject("parType"));
        String officine = officineBrute == null || officineBrute.trim().isEmpty() ? null
                : SynchroTerminalRegles.officine(officineBrute) == null ? "(invalide)"
                        : SynchroTerminalRegles.officine(officineBrute);
        String terminal = appareil != null ? appareil : "poste:" + poste;
        service.enregistrerEtat(terminal, appareil, poste, u.getLgUSERID(), ((Number) n).intValue(), plusAncienne,
                parType, officine);
        String locale = service.officineId();
        JSONObject r = new JSONObject().put("success", true).put("officine",
                new JSONObject().put("id", locale == null ? JSONObject.NULL : locale));
        r.put("memeOfficine", officine == null || locale == null ? JSONObject.NULL : locale.equals(officine));
        return reponse(200, r);
    }

    /** Detail par type : cles [A-Z_] de 30 caracteres au plus, entiers positifs, 20 types au plus ; null si rien. */
    static String parType(JSONObject p) {
        if (p == null) {
            return null;
        }
        JSONObject garde = new JSONObject();
        Iterator<String> it = p.keys();
        while (it.hasNext() && garde.length() < 20) {
            String k = it.next();
            Object v = p.opt(k);
            if (k.matches("[A-Z_]{1,30}") && v instanceof Number && ((Number) v).intValue() >= 0
                    && ((Number) v).intValue() <= EN_ATTENTE_MAX) {
                garde.put(k, ((Number) v).intValue());
            }
        }
        String s = garde.length() == 0 ? null : garde.toString();
        return s != null && s.length() > 500 ? null : s;
    }

    private static Response invalide(String msg) {
        return reponse(400, new JSONObject().put("success", false).put("code", "REQUETE_INVALIDE").put("msg", msg));
    }

    private static Response reponse(int statut, JSONObject o) {
        return Response.status(statut).type(MediaType.APPLICATION_JSON).entity(o.toString()).build();
    }
}
