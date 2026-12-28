package rest;

import bll.common.Parameter;
import java.io.IOException;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import rest.service.EtatControlBonService;
import rest.service.dto.EtatControlBonEditDto;

/**
 *
 * @author koben
 */
@Path("v1/etat-control-bon")
@Produces("application/json")
@Consumes("application/json")
public class EtatControlBonResource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private EtatControlBonService etatControlBonService;
    @EJB
    private ExportExcelUtilService exportExcelUtilService;
    @EJB
    private rest.service.ReserveService reserveService;
    @EJB
    private rest.service.InventaireService inventaireService;
    /** Edition de l'etat de controle des achats (point 17). */
    @EJB
    private rest.report.ReportUtil reportUtil;
    @EJB
    private rest.service.impl.ControleTvaBlService controleTvaBl;

    /**
     * Retours du 10/10 : un groupe de grossistes choisi remplace le grossiste (la liste des grossistes est alors grisee
     * a l'ecran) ; le service recoit les grossistes du groupe.
     */
    private String cible(String grossisteId, String groupeId) {
        return org.apache.commons.lang3.StringUtils.isNotBlank(groupeId) && !"ALL".equalsIgnoreCase(groupeId.trim())
                ? etatControlBonService.grossistesDuGroupe(groupeId.trim()) : grossisteId;
    }

    /** Demande du 28/12, point 6 : « TVA incohérente » (tvaIncoherente=1) s'ajoute au statut et aux ecarts. */
    private rest.service.filtre.FiltresControleAchat filtres(String statut, String ecart, String tvaIncoherente,
            String dtStart, String dtEnd, String dateType) {
        dal.TUser u = "1".equals(tvaIncoherente)
                ? (dal.TUser) servletRequest.getSession().getAttribute(util.Constant.AIRTIME_USER) : null;
        return new rest.service.filtre.FiltresControleAchat(statut, ecart, u == null ? null : etatControlBonService
                .bonsTvaIncoherente(dtStart, dtEnd, dateType, u.getLgEMPLACEMENTID().getLgEMPLACEMENTID()));
    }

    /** Le bouton « TVA incohérente » ne se montre que si le controle de la TVA des BL est actif. */
    @GET
    @Path("tva-incoherente/actif")
    public Response tvaIncoherenteActive() {
        return Response.ok()
                .entity(new org.json.JSONObject().put("success", true).put("actif", controleTvaBl.actif()).toString())
                .build();
    }

    /** Retour du 31/10 : onglet « BL annulés » de l'etat de controle des achats. */
    @GET
    @Path("annules")
    public Response annules(@QueryParam(value = "search") String search,
            @QueryParam(value = "grossisteId") String grossisteId, @QueryParam(value = "groupeId") String groupeId,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd) {
        return Response.ok().entity(
                etatControlBonService.blAnnules(search, dtStart, dtEnd, cible(grossisteId, groupeId)).toString())
                .build();
    }

    /** Plan du 19/11, point 12 : onglet « Modifications des BL ». */
    @GET
    @Path("modifications")
    public Response modifications(@QueryParam(value = "search") String search,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd) {
        if (servletRequest.getSession().getAttribute(util.Constant.AIRTIME_USER) == null) {
            return Response.ok().entity(ResultFactory.getFailResult(util.Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(etatControlBonService.modificationsBl(search, dtStart, dtEnd).toString()).build();
    }

    @GET
    @Path("list")
    public Response list(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "search") String search, @QueryParam(value = "grossisteId") String grossisteId,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "dateType") String dateType,
            @DefaultValue("") @QueryParam(value = "statutControle") String statutControle,
            @DefaultValue("") @QueryParam(value = "ecart") String ecart,
            @QueryParam(value = "groupeId") String groupeId, @QueryParam(value = "userId") String userId,
            @DefaultValue("1") @QueryParam(value = "lignes") String lignes,
            @DefaultValue("0") @QueryParam(value = "tvaIncoherente") String tvaIncoherente,
            @DefaultValue("DESC") @QueryParam(value = "ordre") String ordre) {
        grossisteId = cible(grossisteId, groupeId);
        boolean returnFullBLLAuthority = Utils.hasAuthorityByName(Utils.getconnectedUserPrivileges(servletRequest),
                Parameter.ACTION_RETURN_FULL_BL);
        /*
         * Demande du 14/11 : lignes=0 (l'ecran) ne renvoie que les en-tetes des bons ; le detail d'un bon se lit par
         * {id}/lignes, a la demande. Sans le parametre, la reponse reste celle d'avant (applications mobiles).
         */
        boolean avecLignes = !"0".equals(lignes.trim()) && !"false".equalsIgnoreCase(lignes.trim());
        return Response.ok()
                .entity(etatControlBonService
                        .list(returnFullBLLAuthority, search, dtStart, dtEnd, grossisteId, start, limit, dateType,
                                filtres(statutControle, ecart, tvaIncoherente, dtStart, dtEnd, dateType).ordre(ordre),
                                userId, avecLignes)
                        .toString())
                .build();

    }

    /** Demande du 14/11 : lignes d'un bon de livraison, chargees quand on ouvre son detail. */
    @GET
    @Path("{id}/lignes")
    public Response lignesDuBon(@javax.ws.rs.PathParam("id") String id) {
        if (servletRequest.getSession().getAttribute(util.Constant.AIRTIME_USER) == null) {
            return Response.ok().entity(new org.json.JSONObject().put("success", false)
                    .put("msg", util.Constant.DECONNECTED_MESSAGE).toString()).build();
        }
        return Response.ok().entity(etatControlBonService.lignesDuBon(id).toString()).build();
    }

    /**
     * Nombre seul, memes filtres et meme session que {@code list} (demandes des applications mobiles, point 29) : un
     * COUNT, sans montants ni totaux.
     */
    @GET
    @Path("nombre")
    public Response nombre(@QueryParam(value = "search") String search,
            @QueryParam(value = "grossisteId") String grossisteId, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "dateType") String dateType,
            @DefaultValue("") @QueryParam(value = "statutControle") String statutControle,
            @DefaultValue("") @QueryParam(value = "ecart") String ecart,
            @QueryParam(value = "groupeId") String groupeId, @QueryParam(value = "userId") String userId) {
        grossisteId = cible(grossisteId, groupeId);
        return Response.ok()
                .entity(new org.json.JSONObject().put("success", true).put("nombre", etatControlBonService
                        .nombre(search, dtStart, dtEnd, grossisteId, dateType, statutControle, ecart, userId))
                        .toString())
                .build();
    }

    /**
     * Impression de l'etat de controle des achats (point 17) : memes criteres que l'ecran, filtres de statut et
     * d'ecarts compris, sur TOUT le resultat. Les criteres retenus sont rappeles en tete de l'etat, faute de quoi une
     * impression sortie de son contexte ne se relit pas.
     *
     * @return l'URL du PDF genere, que l'ecran ouvre dans un onglet.
     */
    @GET
    @Path("print")
    public Response print(@QueryParam(value = "search") String search,
            @QueryParam(value = "grossisteId") String grossisteId, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "dateType") String dateType,
            @DefaultValue("") @QueryParam(value = "statutControle") String statutControle,
            @DefaultValue("") @QueryParam(value = "ecart") String ecart,
            @QueryParam(value = "groupeId") String groupeId,
            @DefaultValue("0") @QueryParam(value = "tvaIncoherente") String tvaIncoherente,
            @DefaultValue("DESC") @QueryParam(value = "ordre") String ordre) {
        grossisteId = cible(grossisteId, groupeId);
        dal.TUser user = (dal.TUser) servletRequest.getSession().getAttribute(util.Constant.AIRTIME_USER);
        if (user == null) {
            return Response.ok().entity(new org.json.JSONObject().put("success", false)
                    .put("msg", util.Constant.DECONNECTED_MESSAGE).toString()).build();
        }
        try {
            boolean fullAuth = Utils.hasAuthorityByName(Utils.getconnectedUserPrivileges(servletRequest),
                    Parameter.ACTION_RETURN_FULL_BL);
            rest.service.filtre.FiltresControleAchat filtres = filtres(statutControle, ecart, tvaIncoherente, dtStart,
                    dtEnd, dateType).ordre(ordre);
            java.util.List<rest.service.dto.EtatControlBon> bons = etatControlBonService.tous(fullAuth, search, dtStart,
                    dtEnd, grossisteId, dateType, filtres);
            java.util.List<rest.service.dto.LigneControleAchat> lignes = new java.util.ArrayList<>();
            bons.forEach(b -> lignes.add(rest.service.dto.LigneControleAchat.de(b)));
            rest.service.dto.LigneControleAchat.grouper(lignes);

            java.util.Map<String, Object> parametres = reportUtil.officineData(user);
            parametres.put("P_H_CLT_INFOS", "ÉTAT DE CONTRÔLE DES ACHATS");
            StringBuilder periode = new StringBuilder(
                    rest.service.impl.EtatControlBonServiceImpl.periode(dtStart, dtEnd));
            for (String critere : filtres.libelles()) {
                periode.append("   |   ").append(critere);
            }
            if (search != null && !search.trim().isEmpty()) {
                periode.append("   |   Recherche : ").append(search.trim());
            }
            periode.append("   |   ").append(lignes.size()).append(" bon(s)");
            parametres.put("P_PERIODE", periode.toString());
            String url = reportUtil.buildReport(parametres, "controle_achats", lignes);
            if (org.apache.commons.lang3.StringUtils.isNotBlank(url)
                    && !new java.io.File(reportUtil.getReportDirectory(url.substring(url.lastIndexOf('/') + 1)))
                            .exists()) {
                url = "";
            }
            if (org.apache.commons.lang3.StringUtils.isBlank(url)) {
                return Response.ok().entity(new org.json.JSONObject().put("success", false)
                        .put("msg", "Impossible de générer le PDF").toString()).build();
            }
            return Response.ok().entity(new org.json.JSONObject().put("success", true).put("msg", url).toString())
                    .build();
        } catch (Exception e) {
            java.util.logging.Logger.getLogger(EtatControlBonResource.class.getName())
                    .log(java.util.logging.Level.SEVERE, "impression de l'etat de controle des achats", e);
            return Response.ok().entity(new org.json.JSONObject().put("success", false)
                    .put("msg", "Impossible de générer le PDF").toString()).build();
        }
    }

    /**
     * Retour du 12/12 (point 3) : edition de controle par BL. {@code ids} : un ou plusieurs identifiants de bons
     * (separes par des virgules), imprimes dans cet ordre, une section par BL (lignes de la fenetre « Details », total
     * du bon), puis un total general. PDF rendu directement.
     */
    @GET
    @Path("controle/pdf")
    @Produces("application/pdf")
    public Response editionControle(@DefaultValue("") @QueryParam(value = "ids") String ids) {
        dal.TUser user = (dal.TUser) servletRequest.getSession().getAttribute(util.Constant.AIRTIME_USER);
        if (user == null) {
            return Response.status(Response.Status.UNAUTHORIZED).type("application/json")
                    .entity(new org.json.JSONObject().put("success", false)
                            .put("msg", util.Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        java.util.LinkedHashSet<String> liste = new java.util.LinkedHashSet<>();
        for (String id : ids.split(",")) {
            if (!id.trim().isEmpty()) {
                liste.add(id.trim());
            }
        }
        if (liste.isEmpty() || liste.size() > 500) {
            return Response.status(Response.Status.BAD_REQUEST).type("application/json")
                    .entity(new org.json.JSONObject().put("success", false)
                            .put("msg", liste.isEmpty() ? "Aucun bon choisi." : "500 bons au plus par édition.")
                            .toString())
                    .build();
        }
        java.util.List<rest.service.impl.controle.EditionControleBl.Bon> bons = new java.util.ArrayList<>();
        for (String id : liste) {
            org.json.JSONObject entete = etatControlBonService.enteteDuBon(id);
            if (entete == null) {
                continue;
            }
            rest.service.impl.controle.EditionControleBl.Bon bon = new rest.service.impl.controle.EditionControleBl.Bon(
                    entete.optString("reference"), entete.optString("grossiste"), entete.optString("date"));
            org.json.JSONArray data = etatControlBonService.lignesDuBon(id).optJSONArray("data");
            for (int i = 0; data != null && i < data.length(); i++) {
                org.json.JSONObject d = data.getJSONObject(i);
                org.json.JSONObject produit = d.optJSONObject("produit");
                bon.lignes.add(new rest.service.impl.controle.EditionControleBl.Ligne(
                        produit == null ? "" : produit.optString("intCIP", ""),
                        produit == null ? "" : produit.optString("strDESCRIPTION", ""), d.optLong("intPAF", 0),
                        d.optLong("intPRIXVENTE", 0), d.optInt("intINITSTOCK", 0), d.optInt("quantiteControle", 0),
                        d.optBoolean("checked", false), d.optString("controlePar", ""), d.optString("controleLe", ""))
                                .expliquee(d.optJSONObject("explication")));
            }
            bons.add(bon);
        }
        if (bons.isEmpty()) {
            return Response.status(Response.Status.NOT_FOUND).type("application/json")
                    .entity(new org.json.JSONObject().put("success", false).put("msg", "Bon introuvable.").toString())
                    .build();
        }
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        Object officine = reportUtil.officineData(user).get("P_H_INSTITUTION");
        e.officine = officine == null ? "" : officine.toString();
        e.titre = "ÉDITION DE CONTRÔLE " + (bons.size() > 1 ? "DES BONS DE LIVRAISON" : "DU BON DE LIVRAISON");
        e.sousTitre = bons.size() + " BL · édité le "
                + new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(new java.util.Date());
        e.imprimePar = (org.apache.commons.lang3.StringUtils.defaultString(user.getStrFIRSTNAME()) + " "
                + org.apache.commons.lang3.StringUtils.defaultString(user.getStrLASTNAME())).trim();
        byte[] pdf = rest.report.pdf.TableauPdf.genererSections(e,
                rest.service.impl.controle.EditionControleBl.sections(bons));
        String nom = bons.size() == 1 ? rest.service.impl.EcartsInventaire.nettoyerNomFichier(bons.get(0).reference)
                : bons.size() + "_BL";
        return Response.ok(pdf, "application/pdf")
                .header("Content-Disposition", "inline; filename=controle_BL_" + nom + "_"
                        + new java.text.SimpleDateFormat("ddMMyyyy_HHmmss").format(new java.util.Date()) + ".pdf")
                .build();
    }

    @GET
    @Path("list-annuelle")
    public Response listAnnuelle(@QueryParam(value = "groupeId") Integer groupeId,
            @QueryParam(value = "groupBy") String groupBy, @QueryParam(value = "grossisteId") String grossisteId,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd) {
        return Response.ok().entity(
                etatControlBonService.listBonAnnuelView(groupBy, dtStart, dtEnd, grossisteId, groupeId).toString())
                .build();

    }

    @GET
    @Path("etat-annuel")
    public Response etatLastThreeYears() {
        return Response.ok().entity(etatControlBonService.etatLastThreeYears().toString()).build();

    }

    @GET
    @Path("achats-mensuels")
    public Response achatsMensuels(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "type") String type) {
        return Response.ok().entity(etatControlBonService.achatsMensuelsView(dtStart, dtEnd, type).toString()).build();

    }

    @POST
    @Path("edit")
    public Response editBon(EtatControlBonEditDto bonEditDto) {
        dal.TUser user = (dal.TUser) servletRequest.getSession().getAttribute(util.Constant.AIRTIME_USER);
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(util.Constant.DECONNECTED_MESSAGE)).build();
        }
        /* plan du 19/11, point 12 : la modification est tracee au journal */
        return Response.ok().entity(etatControlBonService.updateBon(bonEditDto, user).toString()).build();

    }

    /**
     * Cree un inventaire sur les produits d'un ou plusieurs bons de livraison.
     *
     * <p>
     * Enchainement naturel du controle des achats : on vient de recevoir une livraison, on veut recompter ce qu'elle
     * contenait. L'ecran n'envoie que les identifiants des bons ; c'est le serveur qui en tire la liste des produits,
     * un bon pouvant porter des centaines de lignes.
     *
     * @param body
     *            tableau JSON des identifiants de bons, par exemple {@code ["id1","id2"]}
     */
    @POST
    @Path("inventaire")
    public Response inventaireDepuisBons(String body) throws org.json.JSONException {
        javax.servlet.http.HttpSession hs = servletRequest.getSession();
        dal.TUser user = (dal.TUser) hs.getAttribute(util.Constant.AIRTIME_USER);
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(util.Constant.DECONNECTED_MESSAGE)).build();
        }
        java.util.List<String> bons = new java.util.ArrayList<>();
        org.json.JSONArray tableau = new org.json.JSONArray(body == null ? "[]" : body);
        for (int i = 0; i < tableau.length(); i++) {
            String id = tableau.optString(i, "").trim();
            if (!id.isEmpty()) {
                bons.add(id);
            }
        }
        if (bons.isEmpty()) {
            return Response.ok().entity(new org.json.JSONObject().put("success", false)
                    .put("msg", "Veuillez sélectionner au moins un bon de livraison.").toString()).build();
        }
        java.util.Set<String> produits = etatControlBonService.produitsDesBons(bons);
        if (produits.isEmpty()) {
            return Response.ok().entity(new org.json.JSONObject().put("success", false)
                    .put("msg", "Ces bons de livraison ne contiennent aucun produit.").toString()).build();
        }
        String quoi = bons.size() == 1 ? "BL " + etatControlBonService.referenceDuBon(bons.get(0))
                : bons.size() + " BL";
        /*
         * Retours du 13/10 : un bon de livraison entre en stock RAYON. L'inventaire passait par la reserve (type «
         * reserve », quantites de la reserve) : un produit present aux deux endroits voyait son stock reserve corrige a
         * la place de son stock rayon. C'est desormais un inventaire de l'emplacement, sur le stock rayon.
         */
        String nom = "Inventaire rayon " + quoi + " "
                + java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("ddMMyyyy-HHmmss"));
        int compte = inventaireService.create(produits, nom, nom);
        org.json.JSONObject r = new org.json.JSONObject().put("success", compte > 0).put("count", compte).put("name",
                nom);
        if (compte > 0) {
            int ecartes = produits.size() - compte;
            r.put("msg", "Inventaire créé : " + compte + " article(s), sur le stock rayon. Il s'appelle « " + nom
                    + " » dans la liste des inventaires."
                    + (ecartes > 0 ? " " + ecartes + " article(s) sans stock à cet emplacement écarté(s)." : ""));
        } else {
            r.put("msg", "Aucun article de ces bons n'a de stock à cet emplacement : rien à inventorier.");
        }
        return Response.ok().entity(r.toString()).build();
    }

    /**
     * Marque le reglement d'une selection de bons de livraison.
     *
     * <p>
     * L'ecran postait jusqu'ici vers {@code ws_transaction2.jsp}, page qui n'a jamais existe dans le projet : le
     * reglement rendait donc un 404 et n'enregistrait rien. Le bouton qui y menait etant cache depuis l'origine,
     * personne ne pouvait s'en apercevoir.
     *
     * @param body
     *            {@code {"bons":["id1","id2"],"statut":"REGLE","date":"2026-08-22","montantRegle":0}}
     */
    @POST
    @Path("reglement")
    public Response reglerBons(String body) throws org.json.JSONException {
        javax.servlet.http.HttpSession hs = servletRequest.getSession();
        dal.TUser user = (dal.TUser) hs.getAttribute(util.Constant.AIRTIME_USER);
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(util.Constant.DECONNECTED_MESSAGE)).build();
        }
        org.json.JSONObject entree = new org.json.JSONObject(body == null ? "{}" : body);
        java.util.List<String> bons = new java.util.ArrayList<>();
        org.json.JSONArray tableau = entree.optJSONArray("bons");
        for (int i = 0; tableau != null && i < tableau.length(); i++) {
            String id = tableau.optString(i, "").trim();
            if (!id.isEmpty()) {
                bons.add(id);
            }
        }
        Integer montant = entree.has("montantRegle") ? entree.optInt("montantRegle") : null;
        return Response.ok()
                .entity(etatControlBonService
                        .reglerBons(bons, entree.optString("statut", ""), entree.optString("date", ""), montant, user)
                        .toString())
                .build();
    }

    @GET
    @Path("export-annuel-excel")
    @Produces(MediaType.APPLICATION_OCTET_STREAM)
    public Response exportEtatAnnuelToExecel(@QueryParam(value = "groupeId") Integer groupeId,
            @QueryParam(value = "groupBy") String groupBy, @QueryParam(value = "grossisteId") String grossisteId,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd)
            throws IOException {

        return this.exportExcelUtilService.exportToExecel(
                etatControlBonService.generate(groupBy, dtStart, dtEnd, grossisteId, groupeId), "etat_control_annuel_");

    }

    @GET
    @Path("export-excel")
    @Produces(MediaType.APPLICATION_OCTET_STREAM)
    public Response exportToExecel(@QueryParam(value = "search") String search,
            @QueryParam(value = "grossisteId") String grossisteId, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "dateType") String dateType,
            @QueryParam(value = "groupeId") String groupeId,
            @QueryParam(value = "statutControle") String statutControle, @QueryParam(value = "ecart") String ecart,
            @DefaultValue("0") @QueryParam(value = "tvaIncoherente") String tvaIncoherente,
            @DefaultValue("DESC") @QueryParam(value = "ordre") String ordre) throws IOException {

        return this.exportExcelUtilService.exportToExecel(
                etatControlBonService.generate(search, dtStart, dtEnd, cible(grossisteId, groupeId), dateType,
                        filtres(statutControle, ecart, tvaIncoherente, dtStart, dtEnd, dateType).ordre(ordre)),
                "etat_control_");

    }

    /**
     * Retours du 10/10 (Q7) : tableau de bord du controle des achats (memes criteres de periode, grossiste et groupe
     * que la liste).
     */
    @GET
    @Path("tableau-bord")
    @Produces(MediaType.APPLICATION_JSON)
    public Response tableauBord(@QueryParam(value = "grossisteId") String grossisteId,
            @QueryParam(value = "groupeId") String groupeId, @QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "dateType") String dateType) {
        if (servletRequest.getSession().getAttribute(util.Constant.AIRTIME_USER) == null) {
            return Response.ok(new org.json.JSONObject().put("success", false)
                    .put("msg", util.Constant.DECONNECTED_MESSAGE).toString()).build();
        }
        boolean fullAuth = Utils.hasAuthorityByName(Utils.getconnectedUserPrivileges(servletRequest),
                Parameter.ACTION_RETURN_FULL_BL);
        return Response.ok(etatControlBonService
                .tableauBord(fullAuth, dtStart, dtEnd, cible(grossisteId, groupeId), dateType)
                .put("modifiable",
                        Utils.hasAuthorityByName(Utils.getconnectedUserPrivileges(servletRequest), PRIVILEGE_DELAI))
                .toString()).build();
    }

    static final String PRIVILEGE_DELAI = "P_CONTROLE_ACHAT_PARAMETRER";

    /** Retours du 10/10 (Q7) : seuil du delai de saisie (jours), modifiable par qui a le droit. */
    @POST
    @Path("tableau-bord/delai")
    @Produces(MediaType.APPLICATION_JSON)
    public Response delaiSaisie(String corps) {
        if (servletRequest.getSession().getAttribute(util.Constant.AIRTIME_USER) == null) {
            return Response.ok(new org.json.JSONObject().put("success", false)
                    .put("msg", util.Constant.DECONNECTED_MESSAGE).toString()).build();
        }
        if (!Utils.hasAuthorityByName(Utils.getconnectedUserPrivileges(servletRequest), PRIVILEGE_DELAI)) {
            return Response.ok(new org.json.JSONObject().put("success", false)
                    .put("msg", "Vous n'avez pas le droit de modifier le délai de saisie.").toString()).build();
        }
        org.json.JSONObject in;
        try {
            in = new org.json.JSONObject(corps == null || corps.trim().isEmpty() ? "{}" : corps);
        } catch (RuntimeException e) {
            return Response
                    .ok(new org.json.JSONObject().put("success", false).put("msg", "Valeur illisible.").toString())
                    .build();
        }
        Object v = in.opt("jours");
        int jours;
        try {
            jours = Integer.parseInt(String.valueOf(v).trim());
        } catch (NumberFormatException e) {
            return Response.ok(new org.json.JSONObject().put("success", false)
                    .put("msg", "Délai de saisie : nombre entier de jours attendu.").toString()).build();
        }
        return Response.ok(etatControlBonService.enregistrerDelaiSaisie(jours).toString()).build();
    }
}
