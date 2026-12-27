/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.MedecinDTO;
import commonTasks.dto.QueryDTO;
import commonTasks.dto.SalesParams;
import dal.TPreenregistrement;
import dal.TPrivilege;
import dal.TUser;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.HeaderParam;
import javax.ws.rs.POST;
import javax.ws.rs.PUT;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONException;
import org.json.JSONObject;
import rest.qualifier.SalesPrimary;
import rest.service.GenerateTicketService;
import rest.service.SalesService;
import rest.service.SmsService;
import rest.service.dto.UpdateVenteParamDTO;
import rest.service.mobile.MobileClientRefService;
import util.CommonUtils;

import util.Constant;

/**
 *
 * @author DICI
 */
@Path("v1/vente")
@Produces("application/json")
@Consumes("application/json")
public class SalesRessource {

    /* ticket RNE (22/12) : envoi a la FNE apres cloture, avoir apres annulation ; inactif a KEY_RNE_TICKET = 0 */
    @javax.ejb.EJB
    private rest.service.fne.RneVenteService rneVenteService;

    private static final java.util.logging.Logger LOG_TRACE = java.util.logging.Logger
            .getLogger(SalesRessource.class.getName());

    @Inject
    private HttpServletRequest servletRequest;
    @Inject
    @SalesPrimary
    SalesService salesService;
    /** Demande 62 (point 3b) : prevente deja payee par mobile money, terminee au comptoir avec ce paiement. */
    @EJB
    private rest.service.paiements.PaiementsMobileService paiementsMobile;

    @EJB
    private rest.service.SearchProduitServcie searchProduitServcie;
    @EJB
    private rest.service.impl.VenteSaisieService venteSaisie;
    @EJB
    GenerateTicketService generateTicketService;
    @EJB
    SmsService smsService;
    @EJB
    private job.SupportClotureMonitor supportClotureMonitor;
    @EJB
    private rest.service.impl.SuiviImpressionTicket suiviImpressionTicket;

    /** Contre-indications du dossier du client a la cloture (05/12/2026). */
    @EJB
    private rest.service.impl.ContreIndicationService contreIndications;

    /** Utilisateur de la session (nom de connexion seulement), pour le signalement d'un ticket lent. */
    private String login(TUser tu) {
        TUser u = tu;
        if (u == null) {
            HttpSession hs = servletRequest.getSession(false);
            u = hs == null ? null : (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        }
        return u == null ? "" : u.getStrLOGIN();
    }

    @EJB
    private MobileClientRefService mobileClientRefService;

    /** H4 : cle client anti-doublon envoyee par Prestige Mobile (facultative). */
    static final String X_CLIENT_REF = "X-Client-Ref";

    @POST
    @Path("ticket/vno")
    public Response getTicket(ClotureVenteParams clotureVenteParams) throws JSONException {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        clotureVenteParams.setUserId(tu);
        JSONObject json = suiviImpressionTicket.mesurer("vente/ticket/vno", login(tu),
                () -> generateTicketService.lunchPrinterForTicket(clotureVenteParams));
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("ticket/vno/{id}")
    public Response getTicketById(@PathParam("id") String id, @javax.ws.rs.QueryParam("reedition") boolean reedition)
            throws JSONException {
        /* plan du 29/11, point 9 : reedition depuis « Ventes terminees » (vente liee : ticket combine seul) */
        JSONObject json = suiviImpressionTicket.mesurer("vente/ticket/vno (réimpression)", login(null), () -> reedition
                ? generateTicketService.reeditionVentesTerminees(id) : generateTicketService.lunchPrinterForTicket(id));
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Ticket synthetique d'une prevente (montants et QR code, sans les produits). Appele a l'enregistrement de la
     * prevente si l'utilisateur le demande, et depuis la liste des preventes pour reimprimer.
     */
    @POST
    @Path("ticket/prevente/{id}")
    public Response ticketPrevente(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        JSONObject json = generateTicketService.imprimerTicketPrevente(id);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("ticket/vo")
    public Response getTicketVo(ClotureVenteParams clotureVenteParams) throws JSONException {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        clotureVenteParams.setUserId(tu);
        JSONObject json = suiviImpressionTicket.mesurer("vente/ticket/vo", login(tu),
                () -> generateTicketService.lunchPrinterForTicketVo(clotureVenteParams));
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("ticket/vo/{id}")
    public Response getTicketVo(@PathParam("id") String id, @javax.ws.rs.QueryParam("reedition") boolean reedition)
            throws JSONException {
        /* plan du 29/11, point 9 : reedition depuis « Ventes terminees » (vente liee : son ticket seul) */
        JSONObject json = suiviImpressionTicket.mesurer("vente/ticket/vo (réimpression)", login(null),
                () -> reedition ? generateTicketService.reeditionVentesTerminees(id)
                        : generateTicketService.lunchPrinterForTicketVo(id));
        return Response.ok().entity(json.toString()).build();
    }

    /** Plan du 27/12, point 6 : ticket imprime a la validation d'un avoir. */
    @POST
    @Path("ticket/avoir/{id}")
    public Response ticketAvoirValide(@PathParam("id") String id) throws JSONException {
        if (Droits.utilisateur(servletRequest) == null) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        JSONObject json = suiviImpressionTicket.mesurer("vente/ticket/avoir", login(null),
                () -> generateTicketService.imprimerTicketAvoirValide(id));
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Plan du 19/11, point 8 : ticket de la vente modifiee (« Ventes terminées », bouton « ticket vente modifiée ») :
     * vente d'origine, vente modifiee, differences et reglement sur un seul papier.
     */
    @POST
    @Path("ticket/modifiee/{id}")
    public Response ticketVenteModifiee(@PathParam("id") String id) throws JSONException {
        JSONObject json = suiviImpressionTicket.mesurer("vente/ticket/modifiee", login(null),
                () -> generateTicketService.imprimerTicketVenteModifiee(id));
        return Response.ok().entity(json.toString()).build();
    }

    /** Plan du 19/11, point 8 : le meme ticket, bloc par bloc, sans impression (rapprochement). Lecture seule. */
    @GET
    @Path("ticket/modifiee/{id}/apercu")
    public Response apercuTicketVenteModifiee(@PathParam("id") String id) throws JSONException {
        return apercuTickets(() -> generateTicketService.apercuTicketVenteModifiee(id));
    }

    /**
     * Apercu du 05/11 : contenu du ticket de reimpression de la vente, bloc par bloc, sans impression (tests de
     * rapprochement ecran / ticket / base). Lecture seule.
     */
    @GET
    @Path("ticket/vo/{id}/apercu")
    public Response apercuTicketVo(@PathParam("id") String id) throws JSONException {
        return apercuTickets(() -> generateTicketService.apercuTicketVo(id));
    }

    /**
     * Cas 1 (tests de rapprochement du 05/11) : le ticket client combine de la vente assurance et de sa vente comptant
     * liee, construit sans impression. Liste vide quand la vente n'a pas de vente liee.
     */
    @GET
    @Path("ticket/vo/{id}/apercu-combine")
    public Response apercuTicketCombine(@PathParam("id") String id) throws JSONException {
        return apercuTickets(() -> generateTicketService.apercuTicketCombine(id));
    }

    /**
     * Monnaie des ventes liees (08/11) : les tickets de la premiere impression, construits avec les parametres que
     * l'ecran envoie a ticket/vo apres la cloture, sans impression. Lecture seule.
     */
    @POST
    @Path("ticket/vo/apercu-cloture")
    public Response apercuTicketVoCloture(ClotureVenteParams clotureVenteParams) throws JSONException {
        clotureVenteParams.setUserId((TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER));
        return apercuTickets(() -> generateTicketService.apercuTicketVoCloture(clotureVenteParams));
    }

    /** Plan du 23/12, point 5 : idem apres la cloture d'une vente au comptant. Lecture seule. */
    @POST
    @Path("ticket/vno/apercu-cloture")
    public Response apercuTicketVnoCloture(ClotureVenteParams clotureVenteParams) throws JSONException {
        clotureVenteParams.setUserId((TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER));
        return apercuTickets(() -> generateTicketService.apercuTicketVnoCloture(clotureVenteParams));
    }

    /** Meme apercu pour une vente au comptant (audit 05 PR-01 : rapprochement des promotions). Lecture seule. */
    /** Plan du 29/11, point 9 : la reedition de « Ventes terminees », construite sans impression. Lecture seule. */
    @GET
    @Path("ticket/reedition/{id}/apercu")
    public Response apercuReedition(@PathParam("id") String id) throws JSONException {
        return apercuTickets(() -> generateTicketService.apercuReeditionVentesTerminees(id));
    }

    @GET
    @Path("ticket/vno/{id}/apercu")
    public Response apercuTicketVno(@PathParam("id") String id) throws JSONException {
        return apercuTickets(() -> generateTicketService.apercuTicketVno(id));
    }

    /**
     * Demande 63 (applications mobiles) : tickets de la vente ({@code vno}, {@code vo}) ou de la prevente
     * ({@code prevente}, avec son QR code) dessines par le serveur, en PNG a la largeur de l'imprimante de l'appareil
     * (58 mm : 384 points, 80 mm : 576 points a 203 dpi ; 57 -> 58, 100 -> 80), dans l'ordre d'impression. Meme
     * construction que la reimpression du poste ; lecture seule, rien n'est envoye a l'imprimante.
     */
    @GET
    @Path("ticket/{type}/{id}/image")
    public Response imageTicket(@PathParam("type") String type, @PathParam("id") String id,
            @QueryParam("largeur") Integer largeur, @QueryParam("dpi") Integer dpi) throws JSONException {
        if (Droits.utilisateur(servletRequest) == null) {
            return Response.status(Response.Status.UNAUTHORIZED).type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        /*
         * plan du 19/11, point 8 : « modifiee », le ticket de la vente modifiee ; plan du 08/12, point 7 : « reedition
         * » et « depot », l'apercu de « Ventes terminees »
         */
        if (!TYPES_IMAGE.contains(type)) {
            return Response.status(Response.Status.BAD_REQUEST).type("application/json")
                    .entity(new JSONObject().put("success", false)
                            .put("msg", "Type de ticket inconnu : vno, vo, prevente, modifiee, reedition ou depot.")
                            .toString())
                    .build();
        }
        int mm = largeurImage(type, largeur);
        int resolution = dpi == null || dpi < 100 || dpi > 600 ? 203 : dpi;
        JSONObject json = new JSONObject();
        try {
            org.json.JSONArray tickets = new org.json.JSONArray();
            for (rest.service.ticket.TicketDocument d : generateTicketService.documentsTicket(type, id, mm)) {
                java.awt.image.BufferedImage img = rest.service.ticket.RenduTicket.imageImprimante(d,
                        generateTicketService.reglagesImage(d.ticket(), mm), mm, resolution);
                java.io.ByteArrayOutputStream png = new java.io.ByteArrayOutputStream();
                javax.imageio.ImageIO.write(img, "png", png);
                tickets.put(new JSONObject().put("modele", d.ticket().name())
                        .put("png", java.util.Base64.getEncoder().encodeToString(png.toByteArray()))
                        .put("largeurPoints", img.getWidth()).put("hauteurPoints", img.getHeight()));
            }
            if (tickets.length() == 0) {
                json.put("success", false).put("msg", "Aucun ticket pour cette vente.");
            } else {
                json.put("success", true).put("largeur", mm).put("dpi", resolution).put("tickets", tickets);
            }
        } catch (Exception e) {
            json.put("success", false).put("msg",
                    "Ticket introuvable : " + (e.getMessage() == null ? "" : e.getMessage()));
        }
        return Response.ok().type("application/json").entity(json.toString()).build();
    }

    /**
     * Demande 66 (20/11) : le texte des tickets que {@code ticket/{type}/{id}/image} dessine (memes documents, meme
     * largeur), bloc par bloc comme les autres apercus. Sert au rapprochement image / ticket ; lecture seule.
     */
    @GET
    @Path("ticket/{type}/{id}/image/texte")
    public Response texteImageTicket(@PathParam("type") String type, @PathParam("id") String id,
            @QueryParam("largeur") Integer largeur) throws JSONException {
        if (Droits.utilisateur(servletRequest) == null) {
            return Response.status(Response.Status.UNAUTHORIZED).type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        int mm = largeurImage(type, largeur);
        return apercuTickets(() -> generateTicketService.documentsTicket(type, id, mm));
    }

    private static final java.util.Set<String> TYPES_IMAGE = new java.util.HashSet<>(
            java.util.Arrays.asList("vno", "vo", "prevente", "modifiee", "reedition", "depot", "avoir"));

    /**
     * Largeur demandee ; sans largeur, 80 mm (applications mobiles), sauf l'apercu du poste (« reedition », « depot »)
     * dessine a la largeur de son imprimante, comme le ticket qui sortira.
     */
    private int largeurImage(String type, Integer largeur) {
        return largeurImage(type, largeur, () -> generateTicketService.largeurPapierPoste());
    }

    static boolean apercuDuPoste(String type) {
        return "reedition".equals(type) || "depot".equals(type);
    }

    /** Regle pure (testee) : largeur demandee, sinon celle du poste pour son apercu, sinon 80 mm ; toujours valide. */
    static int largeurImage(String type, Integer largeur, java.util.function.IntSupplier largeurPoste) {
        if (largeur != null) {
            return rest.service.ticket.ModeleTicketService.largeurValide(largeur);
        }
        return rest.service.ticket.ModeleTicketService
                .largeurValide(apercuDuPoste(type) ? largeurPoste.getAsInt() : 80);
    }

    interface Documents {
        List<rest.service.ticket.TicketDocument> lire() throws JSONException;
    }

    static Response apercuTickets(Documents documents) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            org.json.JSONArray tickets = new org.json.JSONArray();
            for (rest.service.ticket.TicketDocument d : documents.lire()) {
                org.json.JSONArray blocs = new org.json.JSONArray();
                for (rest.service.ticket.TicketDocument.Bloc b : d.blocsNonVides()) {
                    org.json.JSONArray elements = new org.json.JSONArray();
                    for (rest.service.ticket.TicketDocument.Element e : b.elements) {
                        elements.put(new JSONObject().put("genre", e.genre.name()).put("a", sansGras(e.a))
                                .put("b", sansGras(e.b)).put("c", sansGras(e.c)).put("d", sansGras(e.d))
                                // retour du 26/11 : le style (gras de « *Crédit* », « *Comptant* ») se relit aussi
                                .put("style", e.style.name()));
                    }
                    blocs.put(new JSONObject().put("id", b.id).put("elements", elements));
                }
                tickets.put(new JSONObject().put("modele", d.ticket().name()).put("blocs", blocs));
            }
            json.put("success", true).put("tickets", tickets);
        } catch (RuntimeException e) {
            json.put("success", false).put("msg", String.valueOf(e.getMessage()));
        }
        return Response.ok().entity(json.toString()).build();
    }

    private static String sansGras(String t) {
        return t == null ? "" : t.replace(String.valueOf(rest.service.ticket.TicketDocument.GRAS_DEBUT), "")
                .replace(String.valueOf(rest.service.ticket.TicketDocument.GRAS_FIN), "");
    }

    @POST
    @Path("add/vno")
    public Response addVente(SalesParams params, @HeaderParam(X_CLIENT_REF) String clientRef,
            @QueryParam("lignes") boolean lignes, @QueryParam("start") int start, @QueryParam("limit") int limit,
            @QueryParam("query") String query) {

        params.setStatut(params.isPrevente() ? Constant.STATUT_PENDING : Constant.STATUT_IS_PROGRESS);
        String json = creerVente(clientRef, () -> salesService.createPreVente(params));
        return Response.ok().entity(avecLignes(json, LignesDemandees.de(lignes, start, limit, query))).build();
    }

    @POST
    @Path("add/assurance")
    public Response addVenteAssurance(SalesParams params, @HeaderParam(X_CLIENT_REF) String clientRef,
            @QueryParam("lignes") boolean lignes, @QueryParam("start") int start, @QueryParam("limit") int limit,
            @QueryParam("query") String query) {

        params.setStatut(params.isPrevente() ? Constant.STATUT_PENDING : Constant.STATUT_IS_PROGRESS);
        String json = creerVente(clientRef, () -> salesService.createPreVenteVo(params));
        return Response.ok().entity(avecLignes(json, LignesDemandees.de(lignes, start, limit, query))).build();
    }

    /**
     * Demande du 02/12 (parametre VENTE_EFFET_CHARGEMENT a « mieux ») : l'ecran de vente demande, avec l'ajout, les
     * lignes de la page qu'il affiche ; il met sa grille a jour sans second aller-retour (ni voile « En cours de
     * chargement »). Sans {@code lignes=1} : reponse d'origine, inchangee.
     */
    static final class LignesDemandees {

        boolean lignes;
        int start;
        int limit;
        String query;

        static LignesDemandees de(boolean lignes, int start, int limit, String query) {
            LignesDemandees d = new LignesDemandees();
            d.lignes = lignes;
            d.start = start;
            d.limit = limit;
            d.query = query;
            return d;
        }
    }

    /**
     * Joint a une reponse d'ajout reussie les lignes de la vente (meme lecture que {@code GET deatails}, meme page),
     * sous {@code lignes} : {@code {total, data}}. Une lecture en echec n'empeche pas l'ajout : la cle est absente et
     * l'ecran recharge sa grille comme avant.
     */
    String avecLignes(String reponse, LignesDemandees demande) {
        if (demande == null || !demande.lignes) {
            return reponse;
        }
        try {
            JSONObject o = new JSONObject(reponse);
            JSONObject data = o.optBoolean("success") ? o.optJSONObject("data") : null;
            String venteId = data == null ? null : data.optString("lgPREENREGISTREMENTID", null);
            if (venteId == null) {
                return reponse;
            }
            QueryDTO body = new QueryDTO();
            body.setStart(Math.max(0, demande.start));
            body.setLimit(demande.limit > 0 ? demande.limit : 10);
            body.setQuery(demande.query);
            body.setVenteId(venteId);
            o.put("lignes", salesService.detailsVente(body, false));
            return o.toString();
        } catch (RuntimeException e) { // JSONException comprise
            return reponse;
        }
    }

    /**
     * H4 (Prestige Mobile) : creation de vente idempotente si le telephone envoie l'en-tete {@code X-Client-Ref} (meme
     * cle = meme vente, la reponse initiale est renvoyee). Sans en-tete : creation d'origine, inchangee.
     */
    private String creerVente(String clientRef, java.util.function.Supplier<JSONObject> creation) {
        if (MobileClientRefService.normaliser(clientRef) == null) {
            return creation.get().toString();
        }
        return mobileClientRefService.executer(clientRef, MobileClientRefService.TYPE_VENTE,
                () -> creation.get().toString(), SalesRessource::venteCreee, e -> e.reponse,
                msg -> new JSONObject().put("success", false).put("msg", msg).toString());
    }

    private static MobileClientRefService.Cree venteCreee(String reponse) {
        try {
            JSONObject o = new JSONObject(reponse);
            JSONObject data = o.optBoolean("success") ? o.optJSONObject("data") : null;
            String id = data == null ? null : data.optString("lgPREENREGISTREMENTID", null);
            return id == null ? null : new MobileClientRefService.Cree(id, data.optString("strREF", null), reponse);
        } catch (JSONException e) {
            return null;
        }
    }

    @POST
    @Path("devis")
    public Response addDevis(SalesParams params) {
        JSONObject json = new JSONObject();
        try {
            HttpSession hs = servletRequest.getSession();
            TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
            params.setUserId(tu);
            params.setDevis(true);
            params.setStatut(Constant.STATUT_IS_DEVIS);
            json = salesService.faireDevis(params);

        } catch (JSONException ex) {

        }
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("remise")
    public Response addRemise(SalesParams params) {
        Response refusDroit = Droits.refus(servletRequest, Constant.LIBELLE_REMISE_VENTE, Constant.P_REMISE_VENTE);
        if (refusDroit != null) {
            return refusDroit;
        }
        Response ailleurs = refusTenueAilleurs(params.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }
        return Response.ok().entity(salesService.addRemise(params).toString()).build();

    }

    /**
     * Duree d'une cloture, mesuree cote serveur.
     *
     * <p>
     * L'officine remonte des « Veuillez patienter » qui tournent sans fin en fin de journee, et une erreur sur une
     * vente pourtant encaissee. La cause suspectee est un ralentissement general - pool de connexions plein - et non la
     * cloture elle-meme, mais personne ne mesure la duree reelle : on ne peut donc ni confirmer, ni infirmer. Chaque
     * cloture est desormais chronometree, et celles qui depassent le seuil sont signalees au support avec l'heure. Si
     * le compteur monte a 18 h, l'affaire est entendue sans avoir a etre devant le serveur.
     */
    private JSONObject cloturerEnMesurant(String chemin, java.util.function.Supplier<JSONObject> cloture) {
        long depart = System.nanoTime();
        try {
            return cloture.get();
        } finally {
            supportClotureMonitor.enregistrer(chemin, (System.nanoTime() - depart) / 1_000_000L);
        }
    }

    @POST
    @Path("cloturer/vno")
    public Response cloturerVno(ClotureVenteParams clotureVenteParams) {
        Response refusDroit = Droits.refus(servletRequest, Constant.LIBELLE_CLOTURE_VENTE,
                Constant.PRIVILEGES_CLOTURE_VENTE);
        if (refusDroit != null) {
            return refusDroit;
        }
        Response ailleurs = refusTenueAilleurs(clotureVenteParams.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }
        /*
         * Contre-indications du dossier du client (05/12/2026) : en mode B, refus tant qu'une contre-indication absolue
         * n'est pas levee. Mode A : rien.
         */
        JSONObject refusContreIndication = clotureVenteParams == null ? null
                : contreIndications.refusCloture(clotureVenteParams.getVenteId(), clotureVenteParams.getClientId());
        if (refusContreIndication != null) {
            return Response.ok().entity(refusContreIndication.toString()).build();
        }

        String refusPaiementMobile = paiementsMobile.refusClotureComptoir(clotureVenteParams);
        if (refusPaiementMobile != null) {
            return Response.ok().entity(new JSONObject().put("success", false).put("msg", refusPaiementMobile)
                    .put("codeError", 0).put("paiementMobile", true).toString()).build();
        }
        if (clotureVenteParams != null) {
            clotureVenteParams.setPosteAccord(servletRequest.getRemoteAddr());
        }
        JSONObject json = cloturerEnMesurant("/api/v1/vente/cloturer/vno",
                () -> salesService.updateVenteClotureComptant(clotureVenteParams));
        if (json.optBoolean("success", false) && clotureVenteParams != null) {
            json.put("rne", rneVenteService.certifierSiActif(clotureVenteParams.getVenteId()));
        }
        if (json.optBoolean("success", false)) {
            paiementsMobile.marquerClotureComptoir(clotureVenteParams.getVenteId());
        }
        return Response.ok().entity(json.toString()).build();
    }

    /** Verrou de rappel d'une vente en attente (lot 3) : a appeler AVANT d'ouvrir la vente sur un poste. */
    @POST
    @Path("rappel/{id}")
    public Response rappelerVenteEnAttente(@PathParam("id") String id) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        /*
         * cahier du 24/11 : droit de reprendre une vente en attente, vérifié ici ; une vente en cours de saisie sur un
         * poste, ou interrompue, ne se rappelle jamais depuis la liste. Le geste est journalisé, admis ou refusé.
         */
        rest.service.impl.VenteSaisieService.Acteur acteur = VenteSaisieRessource.acteur(servletRequest);
        if (acteur != null) {
            rest.service.impl.VenteSaisieService.Reponse r = venteSaisie.reprendreAttente(id, acteur);
            if (!r.admis) {
                /*
                 * plan du 08/12, point 9 : vente en cours ailleurs, et le droit « Reprendre ici » : l'écran le propose
                 */
                return Response.ok().entity(VenteSaisieRessource.json(r).put("verrouillee", "EN_COURS".equals(r.etat))
                        .put("cloturee", "CLOTUREE".equals(r.etat))
                        .put("reprendreIci",
                                "EN_COURS".equals(r.etat)
                                        && acteur.droits.contains(util.vente.EtatsSaisieVente.Droit.REPRENDRE_ICI))
                        /* contre-verification Codex (3) : titulaire vu, renvoye par « Reprendre ici » */
                        .put("tenueVue", venteSaisie.empreinteTenue(id)).toString()).build();
            }
        }
        return Response.ok().entity(salesService.rappelerVenteEnAttente(id, tu).toString()).build();
    }

    /** Liberation du verrou de rappel (remise en attente, sortie d'ecran). */
    @PUT
    @Path("rappel/liberer/{id}")
    public Response libererRappelVente(@PathParam("id") String id) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        return Response.ok().entity(salesService.libererRappelVente(id, tu).toString()).build();
    }

    @POST
    @Path("net/vno")
    public Response netPayer(SalesParams params) throws JSONException {
        Response ailleurs = refusTenueAilleurs(params.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject json = salesService.shownetpayVno(params);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("net/assurance")
    public Response netPayerAssurance(SalesParams params) throws JSONException {
        Response ailleurs = refusTenueAilleurs(params.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }
        // Meme garde que pour l'ajout : vente disparue ou cloturee, client detache, aucun tiers payant : le calcul
        // du net tombait en erreur 500 sans rien dire a la caissiere.
        String motif = salesService.controleCalculNetAssurance(params);
        if (motif != null) {
            return Response.ok().entity(ResultFactory.getFailResult(motif)).build();
        }
        JSONObject json = salesService.computeVONet(params);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("cloturer/assurance")
    public Response cloturerAssurance(ClotureVenteParams clotureVenteParams) {
        Response refusDroit = Droits.refus(servletRequest, Constant.LIBELLE_CLOTURE_VENTE,
                Constant.PRIVILEGES_CLOTURE_VENTE);
        if (refusDroit != null) {
            return refusDroit;
        }
        Response ailleurs = refusTenueAilleurs(clotureVenteParams.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }
        /*
         * Contre-indications du dossier du client (05/12/2026) : en mode B, refus tant qu'une contre-indication absolue
         * n'est pas levee. Mode A : rien.
         */
        JSONObject refusContreIndication = clotureVenteParams == null ? null
                : contreIndications.refusCloture(clotureVenteParams.getVenteId(), clotureVenteParams.getClientId());
        if (refusContreIndication != null) {
            return Response.ok().entity(refusContreIndication.toString()).build();
        }

        if (clotureVenteParams != null) {
            clotureVenteParams.setPosteAccord(servletRequest.getRemoteAddr());
        }
        JSONObject json = cloturerEnMesurant("/api/v1/vente/cloturer/assurance",
                () -> salesService.updateVenteClotureAssurance(clotureVenteParams));
        if (json.optBoolean("success", false) && clotureVenteParams != null) {
            json.put("rne", rneVenteService.certifierSiActif(clotureVenteParams.getVenteId()));
            if (json.has("venteLiee")) {
                json.put("rneVenteLiee", rneVenteService.certifierSiActif(json.optString("venteLiee")));
            }
        }
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Etat d'une vente : est-elle encaissee ?
     *
     * <p>
     * Appele par le poste dont la cloture n'a pas recu de reponse. C'est ce qui lui permet d'enchainer tout seul -
     * proposer le ticket si la vente est passee, proposer de recommencer sinon - au lieu de renvoyer la caissiere
     * chercher dans les ventes terminees.
     */
    @GET
    @Path("statut/{id}")
    public Response statutVente(@PathParam("id") String id) {
        return Response.ok().entity(salesService.statutVente(id).toString()).build();
    }

    @POST
    @Path("clotureravoir/{id}")
    public Response clotureravoir(@PathParam("id") String id) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        JSONObject json = salesService.clotureravoir(id, tu);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("updatetypevente")
    public Response updatetypevente(SalesParams params) {
        Response ailleurs = refusTenueAilleurs(params.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject json = salesService.transformerVente(params);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("removetp/{compteClientId}/{venteId}")
    public Response removetp(@PathParam("compteClientId") String compteClientId, @PathParam("venteId") String venteId) {
        Response ailleurs = refusTenueAilleurs(venteId);
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject jsono = salesService.removetierspayant(compteClientId, venteId);
        return Response.ok().entity(jsono.toString()).build();
    }

    @POST
    @Path("addtp/{venteId}")
    public Response addtp(@PathParam("venteId") String venteId, SalesParams params) {
        Response ailleurs = refusTenueAilleurs(venteId);
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject jsono = salesService.addtierspayant(venteId, params);
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Annulation de vente pour les applications (demande 6 des applications mobiles) : POST (un GET peut etre rejoue ou
     * precharge sans intention), droit P_BT_ANNULER_VENTE (refus 403, jamais 401), vente deja annulee : code ETAT, meme
     * en-tete X-Client-Ref : meme reponse, rien de refait. La route GET de l'ecran web reste.
     */
    @POST
    @Path("{id}/annuler")
    public Response annulerVente(@PathParam("id") String id, @HeaderParam(X_CLIENT_REF) String clientRef) {
        HttpSession hs = servletRequest.getSession(false);
        TUser tu = hs == null ? null : (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED)
                    .entity(new JSONObject().put("success", false).put("msg", "Veuillez vous connecter").toString())
                    .build();
        }
        if (!CommonUtils.hasAuthorityByName((List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE),
                Constant.P_BT_ANNULER_VENTE)) {
            return Response.status(Response.Status.FORBIDDEN).entity(new JSONObject().put("success", false)
                    .put("interdit", true).put("msg", "Vous n'avez pas l'autorisation d'annuler une vente").toString())
                    .build();
        }
        java.util.function.Supplier<String> annulation = () -> {
            JSONObject r = salesService.annulerVente(tu, id);
            if (r.optBoolean("success")) {
                r.put("rne", rneVenteService.avoirSiCertifiee(id));
            }
            if (r.optBoolean("success")) {
                r.put("annulee", true).put("venteId", id).put("dtAnnulation",
                        new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(new java.util.Date()));
            }
            return r.toString();
        };
        String json = MobileClientRefService.normaliser(clientRef) == null ? annulation.get()
                : mobileClientRefService.executer(clientRef, MobileClientRefService.TYPE_ANNULATION_VENTE, annulation,
                        r -> new JSONObject(r).optBoolean("success") ? new MobileClientRefService.Cree(id, null, r)
                                : null,
                        e -> e.reponse, msg -> new JSONObject().put("success", false).put("msg", msg).toString());
        return Response.ok().entity(json).build();
    }

    @GET
    @Path("annulation/{id}")
    public Response deleteVente(@PathParam("id") String id) {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        boolean hasPrivilege = CommonUtils.hasAuthorityByName(
                (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE), Constant.P_BT_ANNULER_VENTE);
        if (!hasPrivilege) {
            return Response.ok()
                    .entity(ResultFactory.getFailResult("Vous n'avez pas l'autorisation d'annuler une vente")).build();
        }

        JSONObject jsono = salesService.annulerVente(tu, id);
        if (jsono.optBoolean("success")) {
            jsono.put("rne", rneVenteService.avoirSiCertifiee(id));
        }
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("search/{id}")
    public Response searchProductById(@PathParam("id") String id, @QueryParam(value = "depot") String depot)
            throws JSONException {

        // depot : renseigne par l'ecran de vente en depot uniquement. Absent, la lecture est celle d'avant.
        JSONObject jsono = salesService.produits(id, depot);
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Re-controle du panier a son ouverture : produits detail dont la quantite n'est plus couverte par le stock
     * vendable (rayon + boites du parent). Permet de prevenir le caissier des la reprise de la vente.
     */
    @GET
    @Path("controle-detail/{venteId}")
    public Response controleDetailVente(@PathParam("venteId") String venteId) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = salesService.controleDetailVente(venteId);
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Stock vendable d'un produit (rayon + boites deconditionnables) pour le controle de saisie de la caisse, avant
     * l'appel de modification de ligne. La barriere serveur de validation reste en place quoi qu'il arrive.
     */
    @GET
    @Path("stock-vendable/{produitId}")
    public Response stockVendableProduit(@PathParam("produitId") String produitId,
            @QueryParam(value = "depot") String depot) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = salesService.stockVendableProduit(produitId, depot);
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("search")
    public Response searchProduct(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query, @QueryParam(value = "depot") String depot,
            @QueryParam(value = "kits") boolean kits) throws JSONException {

        QueryDTO body = new QueryDTO();
        body.setLimit(limit);
        body.setStart(start);
        body.setQuery(query);
        // depot : renseigne par l'ecran de vente en depot uniquement, pour lister le stock du depot.
        body.setDepotVenteId(depot);

        JSONObject jsono = salesService.produits(body, false);
        /*
         * retour du 06/12 (kit, point 2) : l'ecran de vente (kits=true) recoit aussi, en tete de la premiere page, les
         * kits dont le code ou le nom contient le texte tape ; jamais en depot, ni pour les autres ecrans (composants
         * d'un kit, commandes...).
         */
        if (kits && start == 0 && (depot == null || depot.trim().isEmpty())) {
            TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
            org.json.JSONArray trouves = tu == null ? new org.json.JSONArray()
                    : kitVenteService.rechercher(tu, query, 5);
            int nbKits = trouves.length();
            if (nbKits > 0) {
                org.json.JSONArray data = jsono.optJSONArray("data");
                for (int i = 0; data != null && i < data.length(); i++) {
                    trouves.put(data.get(i));
                }
                jsono.put("data", trouves).put("total", jsono.optInt("total", 0) + nbKits);
            }
        }
        return Response.ok().entity(jsono.toString()).build();
    }

    @GET
    @Path("deatails")
    public Response getDetails(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "query") String query, @QueryParam(value = "venteId") String venteId,
            @QueryParam(value = "statut") String statut) throws JSONException {

        QueryDTO body = new QueryDTO();
        body.setLimit(limit);
        body.setStart(start);
        body.setQuery(query);
        body.setStatut(statut);
        body.setVenteId(venteId);

        JSONObject jsono = salesService.detailsVente(body, false);
        return Response.ok().entity(jsono.toString()).build();
    }

    @POST
    @Path("add/item")
    public Response addItemVente(SalesParams params, @QueryParam("lignes") boolean lignes,
            @QueryParam("start") int start, @QueryParam("limit") int limit, @QueryParam("query") String query) {
        // Vente disparue ou deja cloturee, produit absent : le motif remonte a l'ecran au lieu d'une erreur 500
        // levee au fond du traitement (l'identifiant manquant partait chercher une vente inexistante).
        Response ailleurs = refusTenueAilleurs(params.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }
        String motif = salesService.controleAjoutProduit(params);
        if (motif != null) {
            return Response.ok().entity(ResultFactory.getFailResult(motif)).build();
        }
        JSONObject json = salesService.addPreenregistrementItem(params);
        return Response.ok().entity(avecLignes(json.toString(), LignesDemandees.de(lignes, start, limit, query)))
                .build();
    }

    @EJB
    private rest.service.kit.KitVenteService kitVenteService;

    private TUser utilisateur() {
        HttpSession hs = servletRequest.getSession(false);
        return hs == null ? null : (TUser) hs.getAttribute(Constant.AIRTIME_USER);
    }

    /**
     * Vente par kit : le code tape ou scanne, inconnu comme produit, est-il un kit vendable pour ce type de vente ?
     */
    @GET
    @Path("kit/chercher")
    public Response chercherKit(@QueryParam("code") String code, @QueryParam("typeVenteId") String typeVenteId) {
        TUser tu = utilisateur();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(kitVenteService.chercher(tu, code, typeVenteId).toString()).build();
    }

    /** Vente par kit : ajoute le kit (une ligne par composant), la vente est creee si c'est le premier article. */
    @POST
    @Path("kit/ajouter")
    public Response ajouterKit(commonTasks.dto.KitVenteParams params, @HeaderParam(X_CLIENT_REF) String clientRef,
            @QueryParam("lignes") boolean lignes, @QueryParam("start") int start, @QueryParam("limit") int limit,
            @QueryParam("query") String query) {
        TUser tu = utilisateur();
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        params.setUserId(tu);
        Response ailleurs = refusTenueAilleurs(params.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }
        String json;
        if (org.apache.commons.lang3.StringUtils.isBlank(params.getVenteId())) {
            params.setStatut(params.isPrevente() ? Constant.STATUT_PENDING : Constant.STATUT_IS_PROGRESS);
            json = creerVente(clientRef, () -> kitVenteService.ajouter(tu, params));
        } else {
            json = kitVenteService.ajouter(tu, params).toString();
        }
        return Response.ok().entity(avecLignes(json, LignesDemandees.de(lignes, start, limit, query))).build();
    }

    /** Vente par kit : nouveau nombre de kits (toutes les lignes du kit suivent). */
    @POST
    @Path("kit/{id}/nombre")
    public Response nombreKits(@PathParam("id") String kitVenteId, @QueryParam("nombre") int nombre,
            @QueryParam("lignes") boolean lignes, @QueryParam("start") int start, @QueryParam("limit") int limit,
            @QueryParam("query") String query) {
        if (utilisateur() == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Response ailleurs = refusTenueAilleurs(venteSaisie.venteDuKit(kitVenteId));
        if (ailleurs != null) {
            return ailleurs;
        }
        String json = kitVenteService.changerNombre(kitVenteId, nombre).toString();
        return Response.ok().entity(avecLignes(json, LignesDemandees.de(lignes, start, limit, query))).build();
    }

    /** Vente par kit : retire le kit entier de la vente en cours. */
    @POST
    @Path("kit/{id}/retirer")
    public Response retirerKit(@PathParam("id") String kitVenteId, @QueryParam("lignes") boolean lignes,
            @QueryParam("start") int start, @QueryParam("limit") int limit, @QueryParam("query") String query) {
        if (utilisateur() == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Response ailleurs = refusTenueAilleurs(venteSaisie.venteDuKit(kitVenteId));
        if (ailleurs != null) {
            return ailleurs;
        }
        String json = kitVenteService.retirer(kitVenteId).toString();
        return Response.ok().entity(avecLignes(json, LignesDemandees.de(lignes, start, limit, query))).build();
    }

    @POST
    @Path("remove/vno/item/{id}")
    public Response removeItemVente(@PathParam("id") String itemId) throws JSONException {
        Response refus = refusRetraitLigne(itemId);
        if (refus != null) {
            return refus;
        }
        TPreenregistrement tp = salesService.removePreenregistrementDetail(itemId);
        JSONObject json = salesService.shownetpayVno(tp);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Retrait d'un produit refuse : la vente n'est plus en cours (cloturee entre-temps par une autre caisse) ou la
     * ligne n'existe plus. Le motif remonte a l'ecran au lieu d'une erreur 500 laissee par la contrainte de base.
     */
    /**
     * Plan du 08/12, point 9 : une vente reprise sur un autre poste ou un autre onglet (« Reprendre ici », ou rappelée
     * ailleurs après 2 minutes sans signal) ne s'écrit plus depuis l'écran qui la tenait. Null : rien ne s'y oppose.
     */
    private Response refusTenueAilleurs(String venteId) {
        if (venteId == null || venteId.trim().isEmpty()) {
            return null;
        }
        rest.service.impl.VenteSaisieService.Acteur a = VenteSaisieRessource.acteur(servletRequest);
        String motif = a == null ? null : venteSaisie.tenueAilleurs(venteId, a);
        if (motif == null) {
            return null;
        }
        return Response.ok()
                .entity(new JSONObject().put("success", false).put("msg", motif).put("tenueAilleurs", true).toString())
                .build();
    }

    private Response refusTenueAilleursLigne(String itemId) {
        return refusTenueAilleurs(venteSaisie.venteDeLaLigne(itemId));
    }

    private Response refusRetraitLigne(String itemId) {
        Response ailleurs = refusTenueAilleursLigne(itemId);
        if (ailleurs != null) {
            return ailleurs;
        }
        String motif = salesService.controleRetraitLigne(itemId);
        if (motif == null) {
            return null;
        }
        return Response.ok().entity(ResultFactory.getFailResult(motif)).build();
    }

    @POST
    @Path("remove/depot/item/{id}")
    public Response removeItemVentedepot(@PathParam("id") String itemId) throws JSONException {
        Response refus = refusRetraitLigne(itemId);
        if (refus != null) {
            return refus;
        }
        TPreenregistrement tp = salesService.removePreenregistrementDetail(itemId);
        JSONObject json = salesService.shownetpaydepotAgree(tp);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Cas 1 du 03/11/2026 : coche ou decoche la ligne « C » (au comptant) d'une vente assurance. Corps : {comptant}.
     * 403 quand le parametre KEY_LIGNE_COMPTANT_VO est a 0 (le chemin n'existe pas sans lui).
     */
    @PUT
    @Path("item/{id}/comptant")
    public Response marquerLigneComptant(@PathParam("id") String itemId, SalesParams params) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Response ailleurs = refusTenueAilleursLigne(itemId);
        if (ailleurs != null) {
            return ailleurs;
        }
        JSONObject json = salesService.marquerLigneComptant(itemId, params != null && params.isComptant());
        int http = json.optInt("http", 200);
        return Response.status(http).entity(json.toString()).build();
    }

    @POST
    @Path("update/item/vno")
    public Response updateItemVente(SalesParams params) {
        // Contre-verification Codex (point 8) : la garde porte sur la vente de la ligne modifiee, et sur la vente
        // annoncee si elle differe.
        Response ailleurs = refusTenueAilleursLigne(params.getItemId());
        if (ailleurs == null && params.getVenteId() != null && !params.getVenteId().isEmpty()) {
            ailleurs = refusTenueAilleurs(params.getVenteId());
        }
        if (ailleurs != null) {
            return ailleurs;
        }
        JSONObject json;
        try {
            json = salesService.updateTPreenregistrementDetail(params);
        } catch (RuntimeException e) {
            // journal d'appaul du 21/11 (N1) : ligne retiree pendant sa modification
            if (LigneVenteRetiree.estConflit(e)) {
                return Response.ok().entity(ResultFactory.getFailResult(LigneVenteRetiree.MESSAGE)).build();
            }
            throw e;
        }
        return Response.ok().entity(json.toString()).build();
    }

    /** Lignes et unites de la vente en cours, pour le pied de la liste des articles (retours du 12/09). */
    @GET
    @Path("quantites-vente/{id}")
    public Response quantitesVente(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Integer lignes = salesService.nbreProduitsByVente(id);
        return Response.ok().entity(new JSONObject().put("success", true).put("lignes", lignes == null ? 0 : lignes)
                .put("produits", salesService.quantiteProduitsByVente(id)).toString()).build();
    }

    @GET
    @Path("quantite-vente/{id}")
    public Response nobreproduits(@PathParam("id") String id) throws JSONException {

        JSONObject jsono = new JSONObject();
        jsono.put("success", true).put("data", salesService.nbreProduitsByVente(id));
        return Response.ok().entity(jsono.toString()).build();
    }

    @POST
    @Path("add/depot")
    public Response addVenteDepot(SalesParams params, @HeaderParam(X_CLIENT_REF) String clientRef)
            throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        params.setUserId(tu);
        params.setDepot(true);
        params.setTypeVenteId((params.getTypeDepoId().equals("1") ? "4" : "5"));
        params.setStatut(Constant.STATUT_IS_PROGRESS);
        String json = creerVente(clientRef, () -> salesService.createPreVenteVo(params));
        return Response.ok().entity(json).build();
    }

    @POST
    @Path("remise-depot")
    public Response addRemiseDepot(SalesParams params) throws JSONException {
        Response ailleurs = refusTenueAilleurs(params.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject json = salesService.updatRemiseVenteDepot(params.getVenteId(), params.getRemiseDepot());
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("clotureVenteDepot")
    public Response clotureVenteDepot(ClotureVenteParams clotureVenteParams) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, Constant.LIBELLE_CLOTURE_VENTE_DEPOT,
                Constant.PRIVILEGES_CLOTURE_VENTE_DEPOT);
        if (refusDroit != null) {
            return refusDroit;
        }
        Response ailleurs = refusTenueAilleurs(clotureVenteParams.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        clotureVenteParams.setUserId(tu);
        JSONObject json = salesService.clotureVenteDepot(clotureVenteParams);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("clotureVenteDepotAgree")
    public Response clotureVenteDepotAgree(ClotureVenteParams clotureVenteParams) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, Constant.LIBELLE_CLOTURE_VENTE_DEPOT,
                Constant.PRIVILEGES_CLOTURE_VENTE_DEPOT);
        if (refusDroit != null) {
            return refusDroit;
        }
        Response ailleurs = refusTenueAilleurs(clotureVenteParams.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        clotureVenteParams.setUserId(tu);
        JSONObject json = salesService.clotureVenteDepotAgree(clotureVenteParams);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("cheick-caisse")
    public Response checkCaisse() throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        JSONObject json = new JSONObject();
        boolean b = salesService.checkCaisse(tu);
        json.put("success", true).put("data", b);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("shownetpaydepotAgree")
    public Response shownetpaydepotAgree(SalesParams params) throws JSONException {
        Response ailleurs = refusTenueAilleurs(params.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject json = salesService.shownetpaydepotAgree(params);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("update/client")
    public Response updateVenteClient(SalesParams params) throws JSONException {
        Response ailleurs = refusTenueAilleurs(params.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject json = salesService.updateclient(params);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Peremption la plus proche d'un produit pour l'ecran de vente (retours du 12/09, point 12) : la meme source que la
     * fenetre de detail de la fiche article (lot en stock le plus proche, sinon la date de la fiche).
     */
    @GET
    @Path("peremption-proche/{id}")
    public Response peremptionProche(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        Object[] proche = searchProduitServcie.peremptionProche(id);
        JSONObject json = new JSONObject().put("success", true).put("date", proche[0]).put("lot", proche[1]).put("qte",
                proche[2]);
        return Response.ok().entity(json.toString()).build();
    }

    @EJB
    private rest.service.impl.LectureGs1Service lectureGs1Service;

    /**
     * Retours du 10/10 (Q6) : scan d'une etiquette GS1 (QR / DataMatrix) a la vente, si KEY_VENTE_LECTURE_GS1 = 1. Rend
     * le produit (meme forme que findone), le lot et la peremption lus ; « perime » si la date est passee.
     */
    @GET
    @Path("gs1")
    public Response lireGs1(@QueryParam("code") String code) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject o = new JSONObject().put("success", false).put("actif", lectureGs1Service.active());
        /*
         * retours du 11/10 : les etiquettes etendues (DataMatrix+, QR+) ne passent jamais a la vente, quel que soit le
         * parametre de lecture GS1
         */
        if (rest.report.pdf.ContenuEtendu.estEtendu(code)) {
            return Response.ok().entity(o.put("etendu", true).put("msg",
                    "Étiquette étendue (DataMatrix+ ou QR+) : réservée à la commande, à la réception et à l'inventaire,"
                            + " elle ne passe pas à la vente. Scannez le code de la boîte ou l'étiquette standard.")
                    .toString()).build();
        }
        if (!o.getBoolean("actif")) {
            return Response.ok().entity(o.put("msg", "Lecture des étiquettes GS1 désactivée.").toString()).build();
        }
        /*
         * retour du 24/10 : separateur GS perdu par la douchette (« 10 lot 240 CIP » colle) : la decoupe dont le CIP
         * est un produit est retenue, comme si le separateur etait la
         */
        if (!rest.report.pdf.Gs1.estGs1(code)) {
            for (rest.report.pdf.Gs1.Contenu x : rest.report.pdf.Gs1.sansSeparateur(code)) {
                JSONObject p = salesService.findOneproduit(x.cip, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
                if (p.optBoolean("success")) {
                    return Response.ok().entity(produitGs1(o, x, p.getJSONObject("data")).toString()).build();
                }
            }
        }
        rest.report.pdf.Gs1.Contenu partiel = rest.report.pdf.Gs1.sansProduit(code);
        if (partiel != null) {
            return Response.ok()
                    .entity(o.put("gs1", false).put("sansProduit", true)
                            .put("msg",
                                    String.format(Constant.MSG_GS1_SANS_PRODUIT, rest.report.pdf.Gs1.decrire(partiel)))
                            .toString())
                    .build();
        }
        if (!rest.report.pdf.Gs1.estGs1(code)) {
            return Response.ok()
                    .entity(o.put("gs1", false).put("msg", "Ce code n'est pas une étiquette GS1.").toString()).build();
        }
        rest.report.pdf.Gs1.Contenu c = rest.report.pdf.Gs1.lire(code);
        rest.service.impl.LectureGs1Service.completer(o, c, java.time.LocalDate.now());
        for (String cle : lectureGs1Service.codesProduit(c)) {
            JSONObject p = salesService.findOneproduit(cle, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            if (p.optBoolean("success")) {
                return Response.ok().entity(produitGs1(o, c, p.getJSONObject("data")).toString()).build();
            }
        }
        return Response.ok()
                .entity(o.put("msg",
                        "Aucun produit pour cette étiquette (CIP " + (c.cip == null ? "-" : c.cip) + ", EAN "
                                + (c.gtin == null ? "-" : rest.report.pdf.Gs1.ean13(c.gtin)) + ").")
                        .toString())
                .build();
    }

    /** Produit trouve pour une etiquette GS1 : lot compare au lot que Prestige sort, mode de controle A / B / C. */
    private JSONObject produitGs1(JSONObject o, rest.report.pdf.Gs1.Contenu c, JSONObject produit)
            throws JSONException {
        rest.service.impl.LectureGs1Service.completer(o, c, java.time.LocalDate.now());
        /* controle : lot de la boite scannee contre le lot que Prestige sort */
        rest.service.impl.LectureGs1Service.controlerLot(o, c,
                searchProduitServcie.peremptionProche(produit.optString("lgFAMILLEID", null)));
        /* que faire si le lot differe (parametre A / B / C) ; B : le lot scanne peut-il etre sorti ? */
        o.put("modeControle", lectureGs1Service.modeControle()).put("lotEnStock",
                lectureGs1Service.lotEnStock(produit.optString("lgFAMILLEID", null), c.lot));
        return o.put("success", true).put("data", produit);
    }

    @GET
    @Path("findone/{id}")
    public Response findByQuery(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        JSONObject jsono = salesService.findOneproduit(id, tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        return Response.ok().entity(jsono.toString()).build();
    }

    @PUT
    @Path("retmoveClient/{id}")
    public Response retmoveClient(@PathParam("id") String venteId) throws JSONException {
        Response ailleurs = refusTenueAilleurs(venteId);
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject json = salesService.removeClientToVente(venteId);
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("modifiertypevente/{id}")
    public Response modifiertypevente(@PathParam("id") String venteId, ClotureVenteParams params) throws JSONException {
        Response ailleurs = refusTenueAilleurs(venteId);
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject json = salesService.modifiertypevente(venteId, params);
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("client/{id}")
    public Response updateCurrentVenteClientData(@PathParam("id") String venteId, SalesParams params)
            throws JSONException {
        Response ailleurs = refusTenueAilleurs(venteId);
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject json = salesService.mettreAjourDonneesClientVenteExistante(venteId, params);
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("modifier-vente-terme/{id}")
    public Response modifierventeterme(@PathParam("id") String id) throws JSONException {
        JSONObject json = salesService.modificationVenteCloturee(id);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Abandon d'une modification de vente clôturée : supprime la copie en attente créée par modifier-vente-terme
     * (appelé par le bouton Retour de l'écran de vente lorsqu'une copie est ouverte).
     */
    @DELETE
    @Path("copie/{id}")
    public Response supprimerCopie(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = salesService.supprimerCopieVente(id);
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("tp/{id}")
    public Response modifiertierspayantprincipal(@PathParam("id") String id, ClotureVenteParams params)
            throws JSONException {
        Response ailleurs = refusTenueAilleurs(id);
        if (ailleurs != null) {
            return ailleurs;
        }

        JSONObject json = salesService.modificationVentetierpayantprincipal(id, params);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("ticket/depot/{id}")
    public Response getTicketDepot(@PathParam("id") String id) throws JSONException {

        JSONObject json = generateTicketService.lunchPrinterForTicketDepot(id);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("ticket/depot")
    public Response getTicketDepot(ClotureVenteParams clotureVenteParams) throws JSONException {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        clotureVenteParams.setUserId(tu);
        JSONObject json = generateTicketService.lunchPrinterForTicketDepot(clotureVenteParams);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("net/outstanding")
    public Response shownetpayVoWithEncour(SalesParams params) throws JSONException {
        return netPayerAssurance(params);
    }

    @POST
    @Path("update/medecin")
    public Response updateMedecin(SalesParams params) {
        Response ailleurs = refusTenueAilleurs(params.getVenteId());
        if (ailleurs != null) {
            return ailleurs;
        }
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        params.setUserId(tu);
        JSONObject json = salesService.updateMedecin(params.getVenteId(), params.getMedecinId());
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("add/medecin/{id}")
    public Response addMedecin(@PathParam("id") String id, MedecinDTO params) {
        JSONObject json = salesService.updateMedecin(id, params);
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("update/infosclienttp/{id}")
    public Response updateClientOrTierpayant(@PathParam("id") String id, SalesParams salesParams) {

        salesParams.setVenteId(id);
        return Response.ok().entity(salesService.updateClientOrTierpayant(salesParams).toString()).build();
    }

    @GET
    @Path("find/infosclienttpforupdating")
    public Response findVenteForUpdationg(@QueryParam("id") String id) {

        JSONObject json = salesService.findVenteForUpdationg(id);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("updateclientortierpayant")
    public Response updateClientOrTierpayant(SalesParams salesParams) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        salesParams.setUserId(tu);
        JSONObject json = salesService.updateClientOrTierpayant(salesParams);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("gettoken")
    public Response testtoken() throws JSONException {

        JSONObject jsono = smsService.findAccessToken();
        return Response.ok().entity(jsono.toString()).build();
    }

    /**
     * Demande du 29/10 (point 5) : « Modifier » une vente terminee demande d'abord si elle est modifiable ; sinon le
     * motif est affiche sans ouvrir l'ecran de vente.
     */
    @GET
    @Path("modifiable/{id}")
    public Response modifiable(@PathParam("id") String id) throws JSONException {
        String refus = salesService.refusModificationVente(id);
        JSONObject json = new JSONObject().put("success", refus == null);
        if (refus != null) {
            json.put("msg", refus);
        }
        return Response.ok().entity(json.toString()).build();
    }

    /** Demande du 28/10 (point 8) : bouton « Générer » du numero de bon (vente carnet et assurance). */
    @GET
    @Path("numero-bon/{tiersPayantId}")
    public Response genererNumeroBon(@PathParam("tiersPayantId") String tiersPayantId) throws JSONException {
        String numero = salesService.genererNumeroBon(tiersPayantId);
        JSONObject json = new JSONObject().put("success", numero != null);
        if (numero != null) {
            json.put("numBon", numero);
        } else {
            json.put("msg", "Aucun numéro de bon n'a pu être généré pour ce tiers payant");
        }
        return Response.ok().entity(json.toString()).build();
    }

    @PUT
    @Path("terminerprevente/{id}")
    public Response terminerprevente(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        return Response.ok().entity(salesService.closePreventeVente(tu, id).toString()).build();
    }

    @EJB
    private rest.service.impl.PriseCaisseService priseCaisseService;

    /**
     * Plan du 08/11, point 15.3 : prise en caisse d'une prevente, appelee par l'ecran de vente a l'ouverture d'une
     * vente existante. N'enregistre que la premiere ouverture d'une prevente d'un autre vendeur ; ne touche pas la
     * vente.
     */
    @POST
    @Path("prise-en-caisse/{id}")
    public Response priseEnCaisse(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession(false);
        TUser tu = hs == null ? null : (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(new JSONObject().put("success", false).toString()).build();
        }
        return Response.ok().entity(new JSONObject().put("success", true)
                .put("enregistree", priseCaisseService.enregistrer(id, tu.getLgUSERID())).toString()).build();
    }

    @PUT
    @Path("clone-devis/{id}")
    public Response clonerDevis(@PathParam("id") String id) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);

        return Response.ok().entity(salesService.clonerDevis(tu, id).toString()).build();
    }

    @javax.ejb.EJB
    private rest.service.impl.HorlogeVeille horlogeVeille;

    @POST
    @Path("update-created-date")
    public Response test(UpdateVenteParamDTO param) throws JSONException {
        HttpSession hs = servletRequest.getSession();

        boolean hasPrivilege = CommonUtils.hasAuthorityByName(
                (List<TPrivilege>) hs.getAttribute(Constant.USER_LIST_PRIVILEGE),
                Constant.P_BTN_UPDATE_VENTE_CLIENT_DATE);
        if (!hasPrivilege) {
            return Response.status(Response.Status.UNAUTHORIZED.ordinal(), "Vous avez pas l' autorisation").build();
        }
        /* cahier du 24/11 : date de vente dans le futur refusée au serveur (heure réelle suivie par le serveur) */
        java.time.LocalDateTime saisi = util.horloge.DatesFutures.instant(param.getDate(), param.getHeure());
        /* date illisible : le service la traite comme avant (aucun nouveau refus) */
        String refus = saisi == null ? null
                : util.horloge.DatesFutures.refusInstant(saisi, horlogeVeille.maintenantReel(), "vente");
        if (refus != null) {
            return Response.status(Response.Status.BAD_REQUEST).type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", refus).toString()).build();
        }
        salesService.updateVenteDate(param);
        return Response.ok().build();
    }

    @PUT
    @Path("update-vno-client/{id}/{clientId}")
    public Response updateVNOClient(@PathParam("id") String id, @PathParam("clientId") String clientId)
            throws JSONException {
        salesService.updateVNOClient(id, clientId);
        return Response.ok().build();
    }

    /**
     * Point 4 du 10/12 (defaut suspecte) : l'ecran a affiche « Veuillez ajouter un tiers-payant a la vente ». Une ligne
     * au journal, faite d'identifiants techniques et de compteurs (TraceSansTiersPayant) ; 20 au plus par session.
     */
    @POST
    @Path("trace-sans-tp")
    public Response traceSansTiersPayant(String corps) {
        javax.servlet.http.HttpSession session = servletRequest.getSession(false);
        if (session == null || session.getAttribute(Constant.AIRTIME_USER) == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        if (rest.service.impl.TraceSansTiersPayant.autoriser(session)) {
            JSONObject t;
            try {
                t = new JSONObject(corps == null ? "{}" : corps);
            } catch (org.json.JSONException ex) {
                t = new JSONObject();
            }
            LOG_TRACE.info(rest.service.impl.TraceSansTiersPayant.ligne(t, java.time.LocalDateTime.now()));
        }
        return Response.noContent().build();
    }
}
