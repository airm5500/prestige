package rest;

import dal.TUser;
import java.time.LocalDate;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.EJBException;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.HeaderParam;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.GenerateTicketService;
import rest.service.ticketmonnaie.TicketMonnaieEditions;
import rest.service.ticketmonnaie.TicketMonnaieInventaireService;
import rest.service.ticketmonnaie.TicketMonnaieService;

/**
 * Ticket monnaie, lot 4 (analyse du 02/12/2026) : consultation d'un ticket au guichet et remboursement hors vente, en
 * especes, dans la caisse ouverte de l'operateur. API REST seulement (pas de JSP).
 * <ul>
 * <li>GET {numero} : le ticket et ses mouvements (droit consulter ou rembourser) ;</li>
 * <li>POST {numero}/remboursements, en-tete X-Client-Ref : le remboursement (droit rembourser) ; une meme reference
 * rejouee rend le resultat deja enregistre ;</li>
 * <li>GET remboursements/cle/{cle} : retrouver le resultat quand la reponse s'est perdue ;</li>
 * <li>POST remboursements/{mouvementId}/impression et GET .../apercu : le justificatif.</li>
 * </ul>
 * Le mot de passe du responsable qui approuve n'est jamais journalise.
 */
@Path("v1/tickets-monnaie")
@Produces("application/json")
@Consumes("application/json")
public class TicketMonnaieRessource {

    private static final Logger LOG = Logger.getLogger(TicketMonnaieRessource.class.getName());
    private static final String LIBELLE_REMBOURSER = "Ticket monnaie : rembourser";
    private static final String LIBELLE_CONSULTER = "Ticket monnaie : consulter";
    private static final String LIBELLE_INVENTAIRE = "Ticket monnaie : valider l'inventaire";
    private static final String LIBELLE_CORRIGER = "Ticket monnaie : corriger";
    private static final String LIBELLE_RATTACHER = "Ticket monnaie : rattacher a un client";
    public static final String PRIVILEGE_CORRIGER = "P_TICKET_MONNAIE_CORRIGER";
    public static final String PRIVILEGE_RATTACHER = "P_TICKET_MONNAIE_RATTACHER";
    /** Plan du 04/12, point 3 : voir l'onglet « Inventaire » (le controleur qui valide le voit aussi). */
    public static final String PRIVILEGE_VOIR_INVENTAIRE = "P_TICKET_MONNAIE_VOIR_INVENTAIRE";
    /** Plan du 04/12, point 3 : voir l'onglet « Accords ». */
    public static final String PRIVILEGE_VOIR_ACCORDS = "P_TICKET_MONNAIE_VOIR_ACCORDS";
    private static final String LIBELLE_VOIR_INVENTAIRE = "Ticket monnaie : voir l'inventaire";
    private static final String LIBELLE_VOIR_ACCORDS = "Ticket monnaie : voir les accords";
    public static final String REFUS_ACCORD_DUPLICATA = "Réimpression (DUPLICATA) : un responsable donne son accord"
            + " (badge, ou code PIN).";
    public static final String REFUS_APPROBATEUR_DUPLICATA = "Accord refusé : le responsable ne peut pas être la"
            + " personne qui réimprime.";

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private TicketMonnaieService ticketMonnaieService;
    @EJB
    private GenerateTicketService generateTicketService;
    @EJB
    private TicketMonnaieInventaireService inventaireService;
    @EJB
    private rest.service.ticketmonnaie.TicketMonnaieAccordService accordService;

    /**
     * Lot 6 : tickets en cours du client de la vente (bandeau « Monnaie disponible » de l'ecran de vente). Lecture
     * seule ; dit aussi si le caissier peut les utiliser (parametre et droit), le serveur refaisant tout a la cloture.
     */
    @GET
    @Path("disponibles")
    public Response disponibles(@QueryParam("clientId") String clientId) throws JSONException {
        TUser u = Droits.utilisateur(servletRequest);
        if (u == null) {
            return Response.ok().entity(new JSONObject().put("success", false).toString()).build();
        }
        return Response.ok().entity(ticketMonnaieService.disponibles(u, clientId).toString()).build();
    }

    /**
     * Plan du 04/12, point 3 : onglets que l'utilisateur voit. Les caissieres (consulter, rembourser) : « Ticket » et «
     * Liste » ; « Inventaire » et « Accords » demandent leur droit. Le serveur refait le controle a chaque appel.
     */
    @GET
    @Path("droits")
    public Response droits() throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_CONSULTER, TicketMonnaieService.PRIVILEGE_CONSULTER,
                TicketMonnaieService.PRIVILEGE_REMBOURSER);
        if (refus != null) {
            return refus;
        }
        return json(new JSONObject().put("success", true).put("inventaire", voitInventaire()).put("accords",
                Droits.a(servletRequest, PRIVILEGE_VOIR_ACCORDS)));
    }

    private boolean voitInventaire() {
        return Droits.a(servletRequest, PRIVILEGE_VOIR_INVENTAIRE, TicketMonnaieInventaireService.PRIVILEGE_INVENTAIRE);
    }

    @GET
    @Path("{numero}")
    public Response consulter(@PathParam("numero") String numero) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_CONSULTER, TicketMonnaieService.PRIVILEGE_CONSULTER,
                TicketMonnaieService.PRIVILEGE_REMBOURSER);
        if (refus != null) {
            return refus;
        }
        JSONObject t = ticketMonnaieService.consulter(Droits.utilisateur(servletRequest), numero);
        JSONObject json = t == null
                ? new JSONObject().put("success", false).put("msg", TicketMonnaieService.REFUS_INTROUVABLE)
                : new JSONObject().put("success", true).put("data", t)
                        .put("peutRembourser", Droits.a(servletRequest, TicketMonnaieService.PRIVILEGE_REMBOURSER))
                        .put("peutCorriger", Droits.a(servletRequest, PRIVILEGE_CORRIGER))
                        .put("peutRattacher", Droits.a(servletRequest, PRIVILEGE_RATTACHER));
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Lot 5 : liste. du / au (aaaa-mm-jj, au plus 366 jours ; par defaut aujourd'hui), dateSur = creation ou mouvement,
     * filtre = TOUS, REGLEMENT ou HORS_REGLEMENT, statut, recherche (debut du numero), clientId, start, limit.
     */
    @GET
    @Path("liste")
    public Response lister(@QueryParam("du") String du, @QueryParam("au") String au,
            @QueryParam("dateSur") String dateSur, @QueryParam("filtre") String filtre,
            @QueryParam("statut") String statut, @QueryParam("recherche") String recherche,
            @QueryParam("clientId") String clientId, @QueryParam("start") int start, @QueryParam("limit") int limit)
            throws JSONException {
        // fiche client : sans le droit, le panneau se cache sans erreur HTTP (pas de signalement au support)
        if (clientId != null && Droits.utilisateur(servletRequest) != null && !Droits.a(servletRequest,
                TicketMonnaieService.PRIVILEGE_CONSULTER, TicketMonnaieService.PRIVILEGE_REMBOURSER)) {
            return Response.ok().entity(new JSONObject().put("success", false).put("interdit", true).toString())
                    .build();
        }
        Response refus = Droits.refus(servletRequest, LIBELLE_CONSULTER, TicketMonnaieService.PRIVILEGE_CONSULTER,
                TicketMonnaieService.PRIVILEGE_REMBOURSER);
        if (refus != null) {
            return refus;
        }
        LocalDate d1, d2;
        try {
            d1 = du == null || du.isEmpty() ? LocalDate.now() : LocalDate.parse(du.trim());
            d2 = au == null || au.isEmpty() ? d1 : LocalDate.parse(au.trim());
        } catch (java.time.format.DateTimeParseException e) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Période invalide.").toString()).build();
        }
        if (d2.isBefore(d1) || (clientId == null && d1.plusDays(366).isBefore(d2))) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("msg", "Période invalide : « au » avant « du », ou plus d'un an.").toString()).build();
        }
        return Response.ok()
                .entity(ticketMonnaieService.lister(Droits.utilisateur(servletRequest), d1, d2,
                        "mouvement".equalsIgnoreCase(dateSur), filtre, statut, recherche, clientId, start, limit)
                        .toString())
                .build();
    }

    /**
     * Retour du 03/12 : onglet « Accords » du menu « Tickets monnaie » : essais d'accord d'un responsable (acceptes et
     * refuses) de la periode, sur l'emplacement de l'utilisateur. Meme droit que la liste.
     */
    @GET
    @Path("accords")
    public Response accords(@QueryParam("du") String du, @QueryParam("au") String au) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_VOIR_ACCORDS, PRIVILEGE_VOIR_ACCORDS);
        if (refus != null) {
            return refus;
        }
        JSONObject r = lireAccords(du, au);
        return json(r);
    }

    /** Accords de la periode ; refus (success false) si la periode est invalide. Droit controle par l'appelant. */
    private JSONObject lireAccords(String du, String au) throws JSONException {
        LocalDate d1, d2;
        try {
            d1 = du == null || du.isEmpty() ? LocalDate.now() : LocalDate.parse(du.trim());
            d2 = au == null || au.isEmpty() ? d1 : LocalDate.parse(au.trim());
        } catch (java.time.format.DateTimeParseException e) {
            return new JSONObject().put("success", false).put("msg", "Période invalide.");
        }
        if (d2.isBefore(d1) || d1.plusDays(366).isBefore(d2)) {
            return new JSONObject().put("success", false).put("msg",
                    "Période invalide : « au » avant « du », ou plus d'un an.");
        }
        TUser user = Droits.utilisateur(servletRequest);
        return accordService.lister(user.getLgEMPLACEMENTID().getLgEMPLACEMENTID(), d1, d2).put("periode",
                periode(d1, d2));
    }

    private static String periode(LocalDate d1, LocalDate d2) {
        java.time.format.DateTimeFormatter f = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");
        return d1.equals(d2) ? "Le " + d1.format(f) : "Du " + d1.format(f) + " au " + d2.format(f);
    }

    /**
     * Lot 5 : reimpression (DUPLICATA) du ticket monnaie remis a la creation. Plan du 04/12, point 2 : le DUPLICATA
     * porte un nouveau code de controle (l'ancien papier ne rembourse plus) et demande l'accord d'un responsable
     * (badge, ou code PIN : corps {approbateurBadge, approbateurPin}), trace dans ticket_monnaie_accord. Ticket emis
     * avant la mise en service du code : comme avant, sans accord ni code.
     */
    @POST
    @Path("{numero}/reimpression")
    public Response reimprimer(@PathParam("numero") String numero, String corps) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_CONSULTER, TicketMonnaieService.PRIVILEGE_CONSULTER,
                TicketMonnaieService.PRIVILEGE_REMBOURSER);
        if (refus != null) {
            return refus;
        }
        TUser user = Droits.utilisateur(servletRequest);
        JSONObject t = ticketMonnaieService.consulter(user, numero);
        if (t == null) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("msg", TicketMonnaieService.REFUS_INTROUVABLE).toString()).build();
        }
        String num = t.getString("numero");
        if (!t.optBoolean("codeRequis")) {
            return json(generateTicketService.reimprimerTicketMonnaie(num));
        }
        JSONObject in = corps(corps);
        String badge = StringUtils.trimToNull(in.optString("approbateurBadge", null));
        String pin = StringUtils.trimToNull(in.optString("approbateurPin", null));
        if (badge == null && pin == null) {
            return json(new JSONObject().put("success", false).put("approbationRequise", true).put("msg",
                    REFUS_ACCORD_DUPLICATA));
        }
        String poste = servletRequest.getRemoteAddr();
        rest.service.ticketmonnaie.TicketMonnaieAccordService.Essai e = accordService.verifier(badge, pin,
                user.getLgUSERID(), poste, REFUS_APPROBATEUR_DUPLICATA);
        String ticketId = t.getString("id");
        int solde = t.optInt("solde");
        if (!e.accepte()) {
            accordService.tracerRefus(rest.service.ticketmonnaie.TicketMonnaieAccordService.DUPLICATA, ticketId, num,
                    null, solde, user.getLgUSERID(), e, poste);
            return json(new JSONObject().put("success", false).put("approbationRequise", true)
                    .put("pinRequis", e.pinRequis()).put("msg", e.message));
        }
        accordService.tracer(rest.service.ticketmonnaie.TicketMonnaieAccordService.DUPLICATA, ticketId, num, null,
                solde, user.getLgUSERID(), e, poste);
        return json(generateTicketService.reimprimerTicketMonnaie(num, true).put("nouveauCode", true));
    }

    @GET
    @Path("{numero}/apercu")
    public Response apercuTicket(@PathParam("numero") String numero) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_CONSULTER, TicketMonnaieService.PRIVILEGE_CONSULTER,
                TicketMonnaieService.PRIVILEGE_REMBOURSER);
        if (refus != null) {
            return refus;
        }
        JSONObject t = ticketMonnaieService.consulter(Droits.utilisateur(servletRequest), numero);
        if (t == null) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("msg", TicketMonnaieService.REFUS_INTROUVABLE).toString()).build();
        }
        return SalesRessource.apercuTickets(() -> generateTicketService.apercuTicketMonnaie(t.getString("numero")));
    }

    @POST
    @Path("{numero}/remboursements")
    public Response rembourser(@PathParam("numero") String numero, @HeaderParam("X-Client-Ref") String cle,
            String corps) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_REMBOURSER, TicketMonnaieService.PRIVILEGE_REMBOURSER);
        if (refus != null) {
            return refus;
        }
        TUser user = Droits.utilisateur(servletRequest);
        JSONObject in;
        try {
            in = new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
        } catch (JSONException e) {
            in = new JSONObject();
        }
        Long montant = montant(in.opt("montant"));
        JSONObject r;
        try {
            // plan du 04/12, point 2 : code de controle du ticket papier (jamais journalise)
            r = ticketMonnaieService.rembourser(user, numero, montant, cle, in.optString("approbateurBadge", null),
                    in.optString("approbateurPin", null), servletRequest.getRemoteAddr(), in.optString("code", null));
        } catch (EJBException e) {
            // meme reference envoyee deux fois en meme temps : la seconde bute sur la cle unique, la premiere a ecrit
            JSONObject deja = cle == null ? null : ticketMonnaieService.resultatRemboursement("REMB-" + cle.trim());
            if (deja != null) {
                r = deja.put("rejoue", true);
            } else {
                LOG.log(Level.SEVERE, "Remboursement du ticket monnaie " + numero, e);
                r = new JSONObject().put("success", false).put("msg", "Le remboursement n'a pas été enregistré.");
            }
        }
        return Response.ok().entity(r.toString()).build();
    }

    /**
     * Lot 7 : correction par un responsable. Corps {sens: 1 ou -1, montant, motif, mouvementOrigineId?}, en-tete
     * X-Client-Ref (une meme reference rejouee rend le resultat deja enregistre).
     */
    @POST
    @Path("{numero}/corrections")
    public Response corriger(@PathParam("numero") String numero, @HeaderParam("X-Client-Ref") String cle, String corps)
            throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_CORRIGER, PRIVILEGE_CORRIGER);
        if (refus != null) {
            return refus;
        }
        JSONObject in = corps(corps);
        JSONObject r;
        try {
            r = ticketMonnaieService.corriger(Droits.utilisateur(servletRequest), numero, in.optInt("sens", 0),
                    montant(in.opt("montant")), in.optString("motif", null), in.optString("mouvementOrigineId", null),
                    cle, servletRequest.getRemoteAddr());
        } catch (EJBException e) {
            JSONObject deja = cle == null ? null : ticketMonnaieService.resultatCorrection("CORR-" + cle.trim());
            if (deja != null) {
                r = deja.put("rejoue", true);
            } else {
                LOG.log(Level.SEVERE, "Correction du ticket monnaie " + numero, e);
                r = new JSONObject().put("success", false).put("msg", "La correction n'a pas été enregistrée.");
            }
        }
        return Response.ok().entity(r.toString()).build();
    }

    /** Lot 7, D5 : rattachement d'un ticket anonyme a un client. Corps {client: numero de fiche, motif}. */
    @POST
    @Path("{numero}/rattachement")
    public Response rattacher(@PathParam("numero") String numero, String corps) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_RATTACHER, PRIVILEGE_RATTACHER);
        if (refus != null) {
            return refus;
        }
        JSONObject in = corps(corps);
        return Response.ok().entity(ticketMonnaieService.rattacher(Droits.utilisateur(servletRequest), numero,
                in.optString("client", null), in.optString("motif", null)).toString()).build();
    }

    /** Lot 7 : blocage ou deblocage d'un ticket conteste. Corps {bloquer: true ou false, motif}. */
    @POST
    @Path("{numero}/blocage")
    public Response bloquer(@PathParam("numero") String numero, String corps) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_CORRIGER, PRIVILEGE_CORRIGER);
        if (refus != null) {
            return refus;
        }
        JSONObject in = corps(corps);
        return Response.ok().entity(ticketMonnaieService.bloquer(Droits.utilisateur(servletRequest), numero,
                in.optBoolean("bloquer", true), in.optString("motif", null)).toString()).build();
    }

    private static JSONObject corps(String corps) {
        try {
            return new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    @GET
    @Path("remboursements/cle/{cle}")
    public Response retrouver(@PathParam("cle") String cle) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_REMBOURSER, TicketMonnaieService.PRIVILEGE_REMBOURSER);
        if (refus != null) {
            return refus;
        }
        JSONObject r = ticketMonnaieService.resultatRemboursement("REMB-" + cle.trim());
        return Response.ok().entity(
                (r == null ? new JSONObject().put("success", false).put("msg", "Aucun remboursement") : r).toString())
                .build();
    }

    @POST
    @Path("remboursements/{mouvementId}/impression")
    public Response imprimer(@PathParam("mouvementId") String mouvementId) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_REMBOURSER, TicketMonnaieService.PRIVILEGE_REMBOURSER);
        if (refus != null) {
            return refus;
        }
        return Response.ok().entity(generateTicketService.imprimerRemboursementTicketMonnaie(mouvementId).toString())
                .build();
    }

    @GET
    @Path("remboursements/{mouvementId}/apercu")
    public Response apercu(@PathParam("mouvementId") String mouvementId) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_CONSULTER, TicketMonnaieService.PRIVILEGE_CONSULTER,
                TicketMonnaieService.PRIVILEGE_REMBOURSER);
        if (refus != null) {
            return refus;
        }
        return SalesRessource.apercuTickets(() -> generateTicketService.apercuRemboursementTicketMonnaie(mouvementId));
    }

    /* ------------------------------ lot 5b : inventaire ------------------------------ */

    /** Plan du 04/12, point 3 : l'inventaire se voit avec son droit (ou celui de le valider), plus avec consulter. */
    private Response refusInventaire() {
        return Droits.refus(servletRequest, LIBELLE_VOIR_INVENTAIRE, PRIVILEGE_VOIR_INVENTAIRE,
                TicketMonnaieInventaireService.PRIVILEGE_INVENTAIRE);
    }

    private static Response json(JSONObject j) {
        return Response.ok().entity(j.toString()).build();
    }

    private static final String INTROUVABLE = "Inventaire introuvable dans cette pharmacie.";

    /** Lot 5b : l'inventaire au jour donne (aaaa-mm-jj, aujourd'hui par defaut) : fige s'il est valide. */
    @GET
    @Path("inventaire")
    public Response inventaire(@QueryParam("jour") String jour) throws JSONException {
        Response refus = refusInventaire();
        if (refus != null) {
            return refus;
        }
        LocalDate j;
        try {
            j = jour == null || jour.isEmpty() ? LocalDate.now() : LocalDate.parse(jour.trim());
        } catch (java.time.format.DateTimeParseException e) {
            return json(new JSONObject().put("success", false).put("msg", "Date invalide."));
        }
        return json(inventaireService.consulter(Droits.utilisateur(servletRequest), j).put("peutValider",
                Droits.a(servletRequest, TicketMonnaieInventaireService.PRIVILEGE_INVENTAIRE)));
    }

    /** Lot 5b : validation par le controleur ; corps {jour, encours}, en-tete X-Client-Ref. */
    @POST
    @Path("inventaires")
    public Response validerInventaire(@HeaderParam("X-Client-Ref") String cle, String corps) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_INVENTAIRE,
                TicketMonnaieInventaireService.PRIVILEGE_INVENTAIRE);
        if (refus != null) {
            return refus;
        }
        JSONObject in;
        LocalDate j;
        try {
            in = new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
            j = LocalDate.parse(in.optString("jour", "").trim());
        } catch (JSONException | java.time.format.DateTimeParseException e) {
            return json(new JSONObject().put("success", false).put("msg", "Date invalide."));
        }
        TUser user = Droits.utilisateur(servletRequest);
        JSONObject r;
        try {
            r = inventaireService.valider(user, j, montant(in.opt("encours")), cle);
        } catch (EJBException e) {
            // deux validations en meme temps : la seconde bute sur la cle unique (jour ou reference)
            String deja = cle == null ? null : inventaireService.parCle("INV-" + cle.trim());
            if (deja != null) {
                r = inventaireService.lire(user, deja).put("rejoue", true);
            } else {
                boolean existe = inventaireService.existe(user, j);
                if (!existe) {
                    LOG.log(Level.SEVERE, "Validation de l'inventaire des tickets monnaie", e);
                }
                r = new JSONObject().put("success", false).put("msg", existe ? TicketMonnaieInventaireService.REFUS_DEJA
                        : "L'inventaire n'a pas été validé : recalculez puis réessayez.");
            }
        }
        return json(r.put("peutValider", true));
    }

    @GET
    @Path("inventaires")
    public Response inventaires() throws JSONException {
        Response refus = refusInventaire();
        if (refus != null) {
            return refus;
        }
        return json(inventaireService.historique(Droits.utilisateur(servletRequest)));
    }

    @GET
    @Path("inventaires/{id}")
    public Response inventaireValide(@PathParam("id") String id) throws JSONException {
        Response refus = refusInventaire();
        if (refus != null) {
            return refus;
        }
        JSONObject r = inventaireService.lire(Droits.utilisateur(servletRequest), id);
        return json(r == null ? new JSONObject().put("success", false).put("msg", INTROUVABLE)
                : r.put("peutValider", Droits.a(servletRequest, TicketMonnaieInventaireService.PRIVILEGE_INVENTAIRE)));
    }

    @POST
    @Path("inventaires/{id}/impression")
    public Response imprimerInventaire(@PathParam("id") String id) throws JSONException {
        Response refus = refusInventaire();
        if (refus != null) {
            return refus;
        }
        if (inventaireService.lire(Droits.utilisateur(servletRequest), id) == null) {
            return json(new JSONObject().put("success", false).put("msg", INTROUVABLE));
        }
        return json(generateTicketService.imprimerInventaireTicketMonnaie(id));
    }

    @GET
    @Path("inventaires/{id}/apercu")
    public Response apercuInventaire(@PathParam("id") String id) throws JSONException {
        Response refus = refusInventaire();
        if (refus != null) {
            return refus;
        }
        if (inventaireService.lire(Droits.utilisateur(servletRequest), id) == null) {
            return json(new JSONObject().put("success", false).put("msg", INTROUVABLE));
        }
        return SalesRessource.apercuTickets(() -> generateTicketService.apercuInventaireTicketMonnaie(id));
    }

    /* ------------------------ plan du 04/12, point 3 : impression A4 et exports ------------------------ */

    /**
     * Onglet « Liste » en PDF A4, CSV ou Excel (format = pdf, csv ou xlsx) : toute la selection, avec les filtres de
     * l'ecran, dans l'ordre de l'ecran.
     */
    @GET
    @Path("liste/export")
    @Produces({ "application/pdf", "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/json" })
    public Response exporterListe(@QueryParam("format") String format, @QueryParam("du") String du,
            @QueryParam("au") String au, @QueryParam("dateSur") String dateSur, @QueryParam("filtre") String filtre,
            @QueryParam("statut") String statut, @QueryParam("recherche") String recherche) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_CONSULTER, TicketMonnaieService.PRIVILEGE_CONSULTER,
                TicketMonnaieService.PRIVILEGE_REMBOURSER);
        if (refus != null) {
            return refus;
        }
        LocalDate d1, d2;
        try {
            d1 = du == null || du.isEmpty() ? LocalDate.now() : LocalDate.parse(du.trim());
            d2 = au == null || au.isEmpty() ? d1 : LocalDate.parse(au.trim());
        } catch (java.time.format.DateTimeParseException e) {
            return json(new JSONObject().put("success", false).put("msg", "Période invalide."));
        }
        if (d2.isBefore(d1) || d1.plusDays(366).isBefore(d2)) {
            return json(new JSONObject().put("success", false).put("msg",
                    "Période invalide : « au » avant « du », ou plus d'un an."));
        }
        boolean parMouvement = "mouvement".equalsIgnoreCase(dateSur);
        JSONObject r = ticketMonnaieService.lister(Droits.utilisateur(servletRequest), d1, d2, parMouvement, filtre,
                statut, recherche, null, 0, 0);
        JSONObject tot = r.optJSONObject("totaux");
        String sousTitre = periode(d1, d2) + " (date de " + (parMouvement ? "mouvement" : "création") + ")"
                + (StringUtils.isBlank(statut) || "TOUS".equalsIgnoreCase(statut) ? ""
                        : " - état : " + TicketMonnaieEditions.etat(statut.trim().toUpperCase()))
                + (StringUtils.isBlank(recherche) ? "" : " - n° commençant par " + recherche.trim().toUpperCase())
                + (StringUtils.isBlank(filtre) || "TOUS".equalsIgnoreCase(filtre) ? "" : " - filtre : " + filtre)
                + (tot == null ? "" : " - " + tot.optInt("nombre") + " ticket(s), solde "
                        + TicketMonnaieEditions.montant(tot.optInt("solde")) + " F");
        return edition(format, TicketMonnaieEditions.liste(r), null, sousTitre, "tickets-monnaie-liste");
    }

    @GET
    @Path("accords/export")
    @Produces({ "application/pdf", "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/json" })
    public Response exporterAccords(@QueryParam("format") String format, @QueryParam("du") String du,
            @QueryParam("au") String au) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_VOIR_ACCORDS, PRIVILEGE_VOIR_ACCORDS);
        if (refus != null) {
            return refus;
        }
        JSONObject r = lireAccords(du, au);
        if (!r.optBoolean("success")) {
            return json(r);
        }
        return edition(
                format, TicketMonnaieEditions.accords(r), null, r.optString("periode") + " - " + r.optInt("total")
                        + " essai(s), " + r.optInt("acceptes") + " accepté(s), " + r.optInt("refuses") + " refusé(s)",
                "tickets-monnaie-accords");
    }

    @GET
    @Path("inventaire/export")
    @Produces({ "application/pdf", "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/json" })
    public Response exporterInventaire(@QueryParam("format") String format, @QueryParam("jour") String jour)
            throws JSONException {
        Response refus = refusInventaire();
        if (refus != null) {
            return refus;
        }
        LocalDate j;
        try {
            j = jour == null || jour.isEmpty() ? LocalDate.now() : LocalDate.parse(jour.trim());
        } catch (java.time.format.DateTimeParseException e) {
            return json(new JSONObject().put("success", false).put("msg", "Date invalide."));
        }
        JSONObject r = inventaireService.consulter(Droits.utilisateur(servletRequest), j);
        if (!r.optBoolean("success")) {
            return json(r);
        }
        String sousTitre = "Inventaire au " + j.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))
                + " - arrêté à " + r.optString("arrete") + " - " + r.optInt("nombre") + " ticket(s) en cours - encours "
                + TicketMonnaieEditions.montant(r.optInt("encours")) + " F - " + (r.optBoolean("valide")
                        ? "validé le " + r.optString("valideLe") + " par " + r.optString("controleur") : "non validé");
        return edition(format, TicketMonnaieEditions.inventaire(r), TicketMonnaieEditions.alertes(r), sousTitre,
                "tickets-monnaie-inventaire-" + j);
    }

    /** PDF A4 paysage (avec une seconde section facultative), CSV ou Excel du tableau. */
    private Response edition(String format, TicketMonnaieEditions.Tableau t, TicketMonnaieEditions.Tableau suite,
            String sousTitre, String fichier) {
        String f = StringUtils.defaultIfBlank(format, "pdf").trim().toLowerCase();
        if ("csv".equals(f)) {
            return Response.ok(TicketMonnaieEditions.csv(t), "text/csv; charset=UTF-8")
                    .header("Content-Disposition", "attachment; filename=\"" + fichier + ".csv\"").build();
        }
        if ("xlsx".equals(f) || "excel".equals(f)) {
            rest.report.excel.ClasseurExcel<Object[]> c = new rest.report.excel.ClasseurExcel<Object[]>(
                    StringUtils.left(t.titre.replaceAll("[\\[\\]*?/\\\\:]", " "), 31)).titre(t.titre)
                            .critere(sousTitre);
            for (int i = 0; i < t.entetes.length; i++) {
                final int k = i;
                if (t.droite[i]) {
                    c.nombre(t.entetes[i], x -> x[k]);
                } else {
                    c.texte(t.entetes[i], x -> x[k]);
                }
            }
            try {
                return Response
                        .ok(c.construire(t.lignes), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                        .header("Content-Disposition", "attachment; filename=\"" + fichier + ".xlsx\"").build();
            } catch (java.io.IOException e) {
                LOG.log(Level.SEVERE, "Export Excel des tickets monnaie", e);
                return Response.serverError().build();
            }
        }
        TUser u = Droits.utilisateur(servletRequest);
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        e.officine = ticketMonnaieService.nomOfficine();
        e.titre = t.titre;
        e.sousTitre = sousTitre;
        e.imprimePar = (StringUtils.defaultString(u.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(u.getStrLASTNAME())).trim();
        e.entetes = t.entetes;
        e.largeurs = t.largeurs;
        e.droite = t.droite;
        byte[] pdf;
        if (suite == null) {
            pdf = rest.report.pdf.TableauPdf.generer(e, TicketMonnaieEditions.textes(t));
        } else {
            java.util.List<rest.report.pdf.TableauPdf.Section> sections = new java.util.ArrayList<>();
            for (TicketMonnaieEditions.Tableau x : java.util.Arrays.asList(t, suite)) {
                rest.report.pdf.TableauPdf.Section s = new rest.report.pdf.TableauPdf.Section();
                s.titre = x == t ? "Tickets en cours" : x.titre;
                s.entetes = x.entetes;
                s.largeurs = x.largeurs;
                s.droite = x.droite;
                s.lignes = TicketMonnaieEditions.textes(x);
                sections.add(s);
            }
            pdf = rest.report.pdf.TableauPdf.genererSections(e, sections);
        }
        return Response.ok(pdf, "application/pdf")
                .header("Content-Disposition", "inline; filename=\"" + fichier + ".pdf\"").build();
    }

    /** Montant entier seulement : 1500 ou "1500" ; 12.5, "abc" ou absent donnent null (refuse). */
    static Long montant(Object v) {
        if (v instanceof Number) {
            double d = ((Number) v).doubleValue();
            return d == Math.rint(d) && Math.abs(d) < 1e12 ? (long) d : null;
        }
        if (v instanceof String) {
            try {
                return Long.parseLong(((String) v).trim());
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }
}
