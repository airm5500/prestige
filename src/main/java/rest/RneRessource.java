package rest;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import javax.ejb.EJB;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.GenerateTicketService;
import rest.service.fne.RneRecu;
import rest.service.fne.RneVenteService;

/**
 * Ecran « Suivi des tickets RNE » (demande du 22/12) : ventes non certifiees ou dont l'avoir a echoue, relance,
 * reimpression du recu, apercu. Droit P_SM_SUIVI_RNE.
 */
@Path("v1/rne")
@Produces("application/json")
@Consumes("application/json")
public class RneRessource {

    static final String DROIT = "P_SM_SUIVI_RNE";
    static final String LIBELLE = "consulter le suivi des tickets RNE";

    @Context
    private HttpServletRequest servletRequest;
    @EJB
    private RneVenteService rneVenteService;
    @EJB
    private GenerateTicketService generateTicketService;

    @GET
    @Path("ventes")
    public Response ventes(@QueryParam("statut") String statut, @QueryParam("dtStart") String du,
            @QueryParam("dtEnd") String au) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        Date debut = date(du, -30);
        Date fin = date(au, 0);
        Calendar c = Calendar.getInstance();
        c.setTime(fin);
        c.add(Calendar.DAY_OF_MONTH, 1);
        return Response.ok(rneVenteService.lister(statut, debut, c.getTime()).toString()).build();
    }

    @POST
    @Path("{id}/relancer")
    public Response relancer(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        return Response.ok(rneVenteService.relancer(id).toString()).build();
    }

    @POST
    @Path("{id}/avoir")
    public Response avoir(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        JSONObject r = rneVenteService.avoirSiCertifiee(id);
        return Response.ok(r.put("success", r.optBoolean("avoir")).toString()).build();
    }

    @POST
    @Path("{id}/reimprimer")
    public Response reimprimer(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        return Response.ok(generateTicketService.reimprimerRecuRne(id).toString()).build();
    }

    /** Contenu du recu (lignes, QR) tel qu'il s'imprime : apercu de l'ecran et tests de rapprochement. */
    @GET
    @Path("{id}/recu")
    public Response recu(@PathParam("id") String id) {
        Response refus = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (refus != null) {
            return refus;
        }
        RneRecu.Donnees d = rneVenteService.donneesRecu(id);
        if (d == null) {
            return Response.ok(new JSONObject().put("success", false).toString()).build();
        }
        RneRecu recu = new RneRecu(d);
        org.json.JSONArray lignes = new org.json.JSONArray();
        recu.getLignes().forEach(l -> lignes.put(l.texte));
        return Response.ok(new JSONObject().put("success", true).put("certifie", d.certifie).put("montant", d.montant)
                .put("reference", d.reference == null ? "" : d.reference).put("qr", recu.aUnQr() ? d.qrUrl : "")
                .put("lignes", lignes).toString()).build();
    }

    private static Date date(String s, int decalageJours) {
        try {
            if (s != null && !s.isEmpty()) {
                return new SimpleDateFormat("yyyy-MM-dd").parse(s);
            }
        } catch (Exception e) {
            // date mal formee : valeur par defaut
        }
        Calendar c = Calendar.getInstance();
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        c.add(Calendar.DAY_OF_MONTH, decalageJours);
        return c.getTime();
    }
}
