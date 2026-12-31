package rest;

import dal.TOfficine;
import dal.TPreenregistrement;
import dal.TUser;
import java.awt.image.BufferedImage;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.CommonService;
import rest.service.GenerateTicketService;
import rest.service.WhatsAppService;
import rest.service.impl.NumeroTicketVenteService;
import rest.service.impl.whatsapp.OrigineEnvoi;
import rest.service.ticket.RenduTicket;
import rest.service.ticket.TicketDocument;
import rest.service.ticket.TicketPdf;
import util.TelephoneCi;

/**
 * Plan du 31/12, point 4 : sous l'apercu du ticket de « Ventes terminees », le ticket en PDF et son envoi par WhatsApp.
 * Memes tickets que l'apercu et la reimpression ({@code reedition} ou {@code depot}). Le numero et le contenu du ticket
 * ne sont jamais journalises par ce service ; l'envoi laisse sa trace dans le journal des messages.
 */
@Path("v1/ticket-vente")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class TicketVenteEnvoiRessource {

    private static final Logger LOG = Logger.getLogger(TicketVenteEnvoiRessource.class.getName());
    private static final List<String> TYPES = Arrays.asList("reedition", "depot");
    /**
     * la resolution de l'apercu et de l'imprimante : a une autre, une ligne qui tient juste (le nom de l'officine)
     * passerait a la ligne et le PDF ne serait plus le ticket affiche
     */
    private static final int DPI = 203;
    /** menu « Ventes terminees » : le ticket porte les achats et le numero du client */
    private static final String DROIT = "P_SM_VENTE";
    private static final String LIBELLE = "Ventes terminées";

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private GenerateTicketService tickets;
    @EJB
    private NumeroTicketVenteService numeros;
    @EJB
    private WhatsAppService whatsApp;
    @EJB
    private CommonService communs;

    private static Response json(JSONObject o) {
        return Response.ok().type(MediaType.APPLICATION_JSON).entity(o.toString()).build();
    }

    private static Response refus(String motif) {
        return json(new JSONObject().put("success", false).put("msg", motif));
    }

    /** Le PDF des tickets de la vente, ou null s'il n'y en a pas. */
    private byte[] pdf(String type, String id) throws Exception {
        int mm = SalesRessource.largeurImage(type, null, tickets::largeurPapierPoste);
        List<BufferedImage> images = new ArrayList<>();
        for (TicketDocument d : tickets.documentsTicket(type, id, mm)) {
            images.add(RenduTicket.imageImprimante(d, tickets.reglagesImage(d.ticket(), mm), mm, DPI));
        }
        return images.isEmpty() ? null : TicketPdf.construire(images, DPI);
    }

    @GET
    @Path("{type}/{id}/pdf")
    @Produces({ "application/pdf", MediaType.APPLICATION_JSON })
    public Response enPdf(@PathParam("type") String type, @PathParam("id") String id) {
        Response interdit = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (interdit != null) {
            return interdit;
        }
        TPreenregistrement vente = TYPES.contains(type) ? numeros.vente(id) : null;
        if (vente == null) {
            return refus("Vente introuvable.");
        }
        try {
            byte[] pdf = pdf(type, id);
            if (pdf == null) {
                return refus("Aucun ticket pour cette vente.");
            }
            return Response.ok(pdf, "application/pdf").header("Content-Disposition",
                    "inline; filename=\"" + TicketPdf.nomFichier(vente.getStrREF()) + "\"").build();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "ticket en PDF, vente " + id, e);
            return refus("Le ticket n'a pas pu être mis en PDF.");
        }
    }

    /** Numero propose a l'ecran : celui de la vente, sinon celui de la fiche du client. */
    @GET
    @Path("{id}/numero")
    public Response numero(@PathParam("id") String id) {
        Response interdit = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (interdit != null) {
            return interdit;
        }
        NumeroTicketVenteService.Numero n = numeros.proposer(id);
        return json(new JSONObject().put("success", true).put("numero", n.numero).put("source", n.source));
    }

    /**
     * Corps : {numero}. Le numero est note sur la vente si elle n'en a pas, puis le PDF part avec une courte legende.
     */
    @POST
    @Path("{type}/{id}/whatsapp")
    public Response envoyer(@PathParam("type") String type, @PathParam("id") String id, String corps) {
        Response interdit = Droits.refus(servletRequest, LIBELLE, DROIT);
        if (interdit != null) {
            return interdit;
        }
        TUser user = Droits.utilisateur(servletRequest);
        String saisi;
        try {
            saisi = new JSONObject(StringUtils.defaultIfBlank(corps, "{}")).optString("numero", "");
        } catch (JSONException e) {
            return refus("Demande illisible.");
        }
        TelephoneCi.Resultat t = TelephoneCi.controler(saisi);
        if (!t.isValide()) {
            return refus("Numéro invalide : " + t.getMotif() + ". " + TelephoneCi.aide());
        }
        if (numeros.arretDemande(t.getLocal())) {
            return refus("Ce client a demandé l'arrêt des messages WhatsApp (STOP) : le ticket n'est pas envoyé.");
        }
        TPreenregistrement vente = TYPES.contains(type) ? numeros.vente(id) : null;
        if (vente == null) {
            return refus("Vente introuvable.");
        }
        try {
            byte[] pdf = pdf(type, id);
            if (pdf == null) {
                return refus("Aucun ticket pour cette vente.");
            }
            if (pdf.length > util.whatsapp.PieceJointe.MAX_OCTETS) {
                return refus("Ticket trop lourd pour WhatsApp (5 Mo au plus) : imprimez-le.");
            }
            TOfficine officine = communs.findOfficine();
            String legende = TicketPdf.legende(vente.getStrREF(),
                    vente.getDtUPDATED() == null ? "" : new SimpleDateFormat("dd/MM/yyyy").format(vente.getDtUPDATED()),
                    officine == null ? ""
                            : StringUtils.defaultIfBlank(officine.getStrNOMCOMPLET(), officine.getStrNOMABREGE()));
            JSONObject r = whatsApp.envoyerDocument(t.getLocal(), legende,
                    new util.whatsapp.PieceJointe("document", "application/pdf",
                            TicketPdf.nomFichier(vente.getStrREF()), pdf),
                    OrigineEnvoi.TICKET_VENTE, user.getLgUSERID());
            boolean ok = r.optBoolean("success");
            /* note seulement si l'envoi est accepte : une faute de frappe refusee ne reste pas sur la vente */
            boolean note = ok && noterSansEchec(id, saisi);
            boolean attente = util.whatsapp.DepartWhatsApp.EN_ATTENTE.equals(r.optString("statut"));
            String msg = !ok
                    ? "Ticket non envoyé : " + StringUtils.defaultIfBlank(
                            StringUtils.removeStart(r.optString("message"), "Envoi refusé : "), "raison inconnue")
                    : r.optBoolean("simule") ? "Envoi simulé (compte WhatsApp en mode test) : rien n'est parti."
                            : attente ? "Ticket : " + StringUtils.uncapitalize(r.optString("message"))
                                    : "Ticket envoyé par WhatsApp.";
            return json(new JSONObject().put("success", ok).put("msg", msg).put("statut", r.optString("statut", ""))
                    .put("numeroNote", note));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "ticket par WhatsApp, vente " + id, e);
            return refus("Le ticket n'a pas pu être envoyé.");
        }
    }

    /** Le ticket est deja parti : un numero non garde ne doit pas le faire renvoyer. */
    private boolean noterSansEchec(String id, String saisi) {
        try {
            return numeros.noter(id, saisi);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "ticket envoye, numero non garde sur la vente " + id, e);
            return false;
        }
    }
}
