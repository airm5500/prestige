package rest;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Map;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.mobile.SynchroTerminalRegles;
import rest.service.mobile.SynchroTerminalService;

/**
 * Menu « Synchronisations des terminaux » (05/12/2026), droit {@code P_SM_SYNCHRO_TERMINAUX}. Lecture seule.
 * <ul>
 * <li>{@code GET v1/synchro-terminaux/journal?du&au&appareil&resultat&type&start&limit} : envois venus des files hors
 * ligne, les plus recents d'abord, avec le total et les compteurs par resultat ;</li>
 * <li>{@code GET v1/synchro-terminaux/valeurs?du&au} : appareils et types vus sur la periode ;</li>
 * <li>{@code GET v1/synchro-terminaux/terminaux} : ce que chaque terminal a annonce a sa derniere connexion, plus
 * l'identifiant de l'officine et l'age maximal regle.</li>
 * </ul>
 */
@Path("v1/synchro-terminaux")
@Produces(MediaType.APPLICATION_JSON)
public class SynchroTerminauxRessource {

    public static final String DROIT = "P_SM_SYNCHRO_TERMINAUX";
    private static final String LIBELLE = "Synchronisations des terminaux";

    @EJB
    private SynchroTerminalService service;
    @Inject
    private HttpServletRequest servletRequest;

    @GET
    @Path("journal")
    public Response journal(@QueryParam("du") String du, @QueryParam("au") String au,
            @QueryParam("appareil") String appareil, @QueryParam("resultat") String resultat,
            @QueryParam("type") String type, @QueryParam("start") int start, @QueryParam("limit") int limit) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        if (!service.disponible()) {
            return indisponible();
        }
        SynchroTerminalService.Filtre f = filtre(du, au, appareil, resultat, type);
        if (f == null) {
            return invalide();
        }
        JSONArray data = new JSONArray();
        String locale = service.officineId();
        for (Object[] r : service.journal(f, start, limit <= 0 ? 50 : limit)) {
            String origine = s(r[9]);
            data.put(new JSONObject().put("id", ((Number) r[0]).longValue()).put("recuLe", s(r[1]))
                    .put("saisieLe", s(r[2])).put("appareil", s(r[3])).put("poste", s(r[4])).put("utilisateur", s(r[5]))
                    .put("type", s(r[6])).put("route", s(r[7])).put("cle", s(r[8])).put("officineOrigine", origine)
                    .put("officineOrigineNom", s(r[10]))
                    .put("autreOfficine", origine != null && locale != null && !locale.equals(origine))
                    .put("resultat", s(r[11])).put("code", s(r[12])).put("motif", s(r[13]))
                    .put("statut", r[14] == null ? JSONObject.NULL : ((Number) r[14]).intValue())
                    .put("dureeMs", r[15] == null ? JSONObject.NULL : ((Number) r[15]).intValue())
                    .put("delaiMinutes", r[16] == null ? JSONObject.NULL : ((Number) r[16]).longValue()));
        }
        JSONObject compteurs = new JSONObject();
        for (Map.Entry<String, Long> e : service.compteurs(f).entrySet()) {
            compteurs.put(e.getKey(), e.getValue());
        }
        return ok(new JSONObject().put("success", true).put("total", service.total(f)).put("data", data)
                .put("compteurs", compteurs));
    }

    @GET
    @Path("valeurs")
    public Response valeurs(@QueryParam("du") String du, @QueryParam("au") String au) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        if (!service.disponible()) {
            return indisponible();
        }
        SynchroTerminalService.Filtre f = filtre(du, au, null, null, null);
        if (f == null) {
            return invalide();
        }
        JSONArray appareils = new JSONArray();
        for (Object[] r : service.appareils(f)) {
            String poste = s(r[1]), app = s(r[2]);
            appareils.put(new JSONObject().put("valeur", s(r[0])).put("libelle",
                    (poste == null ? "Sans nom" : poste) + (app == null ? "" : " (" + app + ")")));
        }
        JSONArray types = new JSONArray();
        for (Object t : service.types(f)) {
            types.put(new JSONObject().put("valeur", s(t)).put("libelle", s(t)));
        }
        return ok(new JSONObject().put("success", true).put("appareils", appareils).put("types", types));
    }

    @GET
    @Path("terminaux")
    public Response terminaux() {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        if (!service.disponible()) {
            return indisponible();
        }
        String locale = service.officineId();
        JSONArray data = new JSONArray();
        List<Object[]> l = service.terminaux();
        long enAttente = 0;
        for (Object[] r : l) {
            String annoncee = s(r[7]);
            int n = ((Number) r[4]).intValue();
            enAttente += n;
            data.put(new JSONObject().put("terminal", s(r[0])).put("appareil", s(r[1])).put("poste", s(r[2]))
                    .put("utilisateur", s(r[3])).put("enAttente", n).put("plusAncienne", s(r[5]))
                    .put("parType", r[6] == null ? JSONObject.NULL : new JSONObject(r[6].toString()))
                    .put("officineAnnoncee", annoncee)
                    .put("autreOfficine", annoncee != null && locale != null && !locale.equals(annoncee))
                    .put("annonceLe", s(r[8])));
        }
        String nom = service.officineNom();
        return ok(
                new JSONObject().put("success", true).put("data", data).put("enAttente", enAttente)
                        .put("officine",
                                new JSONObject().put("id", locale == null ? JSONObject.NULL : locale).put("nom",
                                        nom == null ? JSONObject.NULL : nom))
                        .put("ageMaxHeures", service.ageMaxHeures()));
    }

    /** Periode du / au (aaaa-mm-jj, aujourd'hui par defaut, 366 jours au plus) ; null si invalide. */
    static SynchroTerminalService.Filtre filtre(String du, String au, String appareil, String resultat, String type) {
        SynchroTerminalService.Filtre f = new SynchroTerminalService.Filtre();
        try {
            f.du = du == null || du.trim().isEmpty() ? LocalDate.now() : LocalDate.parse(du.trim());
            f.au = au == null || au.trim().isEmpty() ? f.du : LocalDate.parse(au.trim());
        } catch (DateTimeParseException e) {
            return null;
        }
        if (f.au.isBefore(f.du) || f.au.isAfter(f.du.plusDays(366))) {
            return null;
        }
        f.appareil = vide(appareil) ? null : appareil.trim();
        f.resultat = SynchroTerminalRegles.RECUE.equals(resultat) || SynchroTerminalRegles.DEJA_RECUE.equals(resultat)
                || SynchroTerminalRegles.REFUSEE.equals(resultat) ? resultat : null;
        f.type = vide(type) || !type.trim().matches("[A-Z_]{1,30}") ? null : type.trim();
        return f;
    }

    private static boolean vide(String v) {
        return v == null || v.trim().isEmpty();
    }

    private static String s(Object o) {
        return o == null ? null : o.toString();
    }

    private static Response ok(JSONObject o) {
        return Response.ok(o.toString(), MediaType.APPLICATION_JSON).build();
    }

    private static Response invalide() {
        return Response.status(400).type(MediaType.APPLICATION_JSON).entity(new JSONObject().put("success", false)
                .put("msg", "Période invalide : du ≤ au, 366 jours au plus.").toString()).build();
    }

    private static Response indisponible() {
        return Response.status(404).type(MediaType.APPLICATION_JSON)
                .entity(new JSONObject().put("success", false)
                        .put("msg", "Suivi des synchronisations absent : migration V8.2.9 non passée.").toString())
                .build();
    }
}
