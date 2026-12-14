package rest;

import dal.TUser;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.ReserveService;
import rest.service.impl.MajRapideDocuments;

/**
 * Demande du 11/12 : MAJ rapides de la reserve enregistrees (liste, nouvelle MAJ, lignes, validation, abandon, detail,
 * impression, inventaire, annulation). Droit P_RESERVE_MAJ_RAPIDE partout ; P_RESERVE_MAJ_RAPIDE_ANNULER en plus pour
 * annuler ; la creation d'inventaire suit le droit « Traiter la réserve », comme depuis les autres onglets.
 */
@Path("v1/reserve/maj-rapides")
@Produces("application/json")
@Consumes("application/json")
public class MajRapidesRessource {

    public static final String P_ANNULER = "P_RESERVE_MAJ_RAPIDE_ANNULER";
    private static final String LIBELLE = ReserveRessource.LIBELLE_MAJ_RAPIDE;

    @Inject
    private HttpServletRequest servletRequest;
    private @EJB MajRapideDocuments documents;
    private @EJB ReserveService reserveService;

    private TUser user() {
        return Droits.utilisateur(servletRequest);
    }

    private Response refus() {
        return Droits.refus(servletRequest, LIBELLE, ReserveRessource.P_MAJ_RAPIDE);
    }

    private static Response json(Object o) {
        return Response.ok().entity(o.toString()).build();
    }

    private static JSONObject corps(String body) {
        return body == null || body.trim().isEmpty() ? new JSONObject() : new JSONObject(body);
    }

    private static List<Integer> ids(JSONArray a) {
        List<Integer> out = new ArrayList<>();
        for (int i = 0; a != null && i < a.length(); i++) {
            int v = a.optInt(i, 0);
            if (v > 0 && !out.contains(v)) {
                out.add(v);
            }
        }
        return out;
    }

    @GET
    public Response liste(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("userId") String userId, @QueryParam("statut") String statut, @QueryParam("start") int start,
            @QueryParam("limit") int limit) {
        Response r = refus();
        return r != null ? r
                : json(documents.liste(user(), dtStart, dtEnd, userId, statut, start, limit <= 0 ? 25 : limit));
    }

    @GET
    @Path("operateurs")
    public Response operateurs() {
        Response r = refus();
        return r != null ? r : json(new JSONObject().put("data", documents.operateurs(user())));
    }

    @POST
    public Response creer(String body) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        JSONObject in = corps(body);
        int motif = in.optInt("motifId", 0);
        return json(documents.creer(user(), motif > 0 ? motif : null));
    }

    @GET
    @Path("{id}")
    public Response detail(@PathParam("id") int id) {
        Response r = refus();
        return r != null ? r : json(documents.detail(user(), id));
    }

    @PUT
    @Path("{id}/lignes")
    public Response ligne(@PathParam("id") int id, String body) {
        Response r = refus();
        return r != null ? r : json(documents.enregistrerLigne(user(), id, corps(body)));
    }

    @DELETE
    @Path("{id}/lignes/{familleId}")
    public Response retirer(@PathParam("id") int id, @PathParam("familleId") String familleId) {
        Response r = refus();
        return r != null ? r : json(documents.retirerLigne(user(), id, familleId));
    }

    /**
     * Validation : les lignes envoyees (saisies de l'ecran) sont d'abord enregistrees, puis chaque ligne a valider
     * passe par la MAJ rapide (sa propre transaction, refus ligne par ligne). « familles » : ne valider que celles-la
     * (✓ d'une ligne).
     */
    @POST
    @Path("{id}/valider")
    public Response valider(@PathParam("id") int id, String body) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        TUser u = user();
        String refus = documents.refusValidation(u, id);
        if (refus != null) {
            return json(new JSONObject().put("success", false).put("msg", refus).put("message", refus));
        }
        JSONObject in = corps(body);
        JSONArray envoyees = in.optJSONArray("lignes");
        JSONArray details = new JSONArray();
        /* une ligne refusee a l'enregistrement garde en base sa valeur precedente : elle n'est pas validee */
        Set<String> refusees = new LinkedHashSet<>();
        Set<String> envoyes = new LinkedHashSet<>();
        for (int i = 0; envoyees != null && i < envoyees.length(); i++) {
            JSONObject l = envoyees.optJSONObject(i);
            if (l == null) {
                continue;
            }
            /* contre-verification Codex : identifiant compare tel que l'enregistrement le lit (espaces retires) */
            String f = l.optString("lg_FAMILLE_ID", "").trim();
            envoyes.add(f);
            JSONObject e = documents.enregistrerLigne(u, id, l);
            if (!e.optBoolean("success", false)) {
                refusees.add(f);
                details.put(e.put("lg_FAMILLE_ID", f));
            }
        }
        /*
         * perimetre : les lignes cochees (✓) sinon les lignes envoyees par l'ecran, jamais une ligne qu'il n'a pas
         * affichee (ajoutee depuis un autre poste)
         */
        JSONArray seules = in.optJSONArray("familles");
        Set<String> cible = new LinkedHashSet<>();
        for (int i = 0; seules != null && i < seules.length(); i++) {
            cible.add(seules.optString(i, "").trim());
        }
        if (cible.isEmpty()) {
            cible.addAll(envoyes);
        }
        cible.removeAll(refusees);
        cible.remove("");
        List<JSONObject> lignes = new ArrayList<>();
        if (!cible.isEmpty()) {
            lignes.addAll(documents.lignesAValider(id, cible));
        }
        int ok = 0;
        if (!lignes.isEmpty()) {
            JSONObject res = reserveService.majRapideLot(u, lignes);
            JSONArray d = res.optJSONArray("details");
            for (int i = 0; d != null && i < d.length(); i++) {
                details.put(d.get(i));
            }
            ok = res.optInt("traites", 0);
        }
        documents.apresValidation(id, details);
        return json(new JSONObject().put("success", details.length() == ok).put("traites", ok)
                .put("total", details.length()).put("details", details).put("maj", documents.detail(u, id)));
    }

    @POST
    @Path("{id}/abandonner")
    public Response abandonner(@PathParam("id") int id) {
        Response r = refus();
        return r != null ? r : json(documents.abandonner(user(), id));
    }

    /** Demande du 13/12 : les lignes en echec d'une MAJ fermee, recopiees dans une nouvelle MAJ en cours. */
    @POST
    @Path("{id}/reprendre-echecs")
    public Response reprendreEchecs(@PathParam("id") int id) {
        Response r = refus();
        return r != null ? r : json(documents.reprendreEchecs(user(), id));
    }

    @POST
    @Path("{id}/terminer")
    public Response terminer(@PathParam("id") int id) {
        Response r = refus();
        return r != null ? r : json(documents.terminer(user(), id));
    }

    @POST
    @Path("{id}/annuler")
    public Response annuler(@PathParam("id") int id, String body) {
        Response r = Droits.refus(servletRequest, "Annuler une MAJ rapide de la réserve", P_ANNULER);
        if (r != null) {
            return r;
        }
        Response r2 = refus();
        if (r2 != null) {
            return r2;
        }
        return json(reserveService.annulerMajRapide(user(), id, corps(body).optString("motif", "")));
    }

    /** Inventaire des produits d'une ou plusieurs MAJ (sans doublon). */
    @POST
    @Path("inventaire")
    public Response inventaire(String body) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        Response r2 = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (r2 != null) {
            return r2;
        }
        JSONObject in = corps(body);
        List<Integer> majs = ids(in.optJSONArray("ids"));
        String description = in.optString("description", "").trim();
        if (majs.isEmpty()) {
            return json(new JSONObject().put("success", false).put("msg", "Cochez au moins une MAJ rapide."));
        }
        if (description.isEmpty()) {
            return json(new JSONObject().put("success", false).put("msg",
                    "Indiquez le motif de cet inventaire avant de le créer."));
        }
        Set<String> produits = documents.produits(user(), majs);
        StringBuilder titre = new StringBuilder("Inventaire reserve-MAJ");
        for (Integer m : majs) {
            titre.append(' ').append(m);
            if (titre.length() > 60) {
                titre.append('…');
                break;
            }
        }
        JSONObject res = reserveService.createInventaireFromSelection(user(), produits, description, titre.toString()
                + " " + new java.text.SimpleDateFormat("ddMMyyyy-HHmmss").format(new java.util.Date()));
        return json(res.put("produits", produits.size()));
    }

    @GET
    @Path("pdf")
    @Produces("application/pdf")
    public Response pdf(@QueryParam("ids") String ids) {
        Response r = refus();
        if (r != null) {
            return r;
        }
        List<Integer> majs = new ArrayList<>();
        for (String s : (ids == null ? "" : ids).split(",")) {
            try {
                int v = Integer.parseInt(s.trim());
                if (v > 0 && !majs.contains(v)) {
                    majs.add(v);
                }
            } catch (NumberFormatException e) {
                // ignore
            }
        }
        if (majs.isEmpty()) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        byte[] data = documents.pdf(user(), majs, documents.officine());
        return Response.ok(data).type("application/pdf")
                .header("Content-Disposition", "inline; filename=\"maj_rapides_reserve.pdf\"").build();
    }
}
