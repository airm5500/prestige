package rest;

import commonTasks.dto.DeconditionnementHistoDTO;
import commonTasks.dto.ProduitDetailleDTO;
import dal.TUser;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.report.ReportUtil;
import rest.service.DetailsProduitService;
import rest.service.InventaireService;
import rest.service.utils.ReportExcelExportService;
import util.Constant;

/**
 * Menu Détails : liste des produits détaillés et historique des déconditionnements. Ecran, editions PDF fideles aux
 * apercus de reference, exports Excel, et creation d'inventaire depuis la liste filtree.
 */
@Path("v1/details")
@Produces("application/json")
@Consumes("application/json")
public class DetailsRessource {

    /*
     * Memes intitules que l'ecran et que le PDF : « CH » pour la boite, « Détail » pour l'unite. « Identifiant PP » et
     * « Identifiant PD » ne parlaient qu'au developpeur, et l'export etait reste en arriere du reste.
     */
    static final String[] ENTETES_LISTE = { "Code CIP CH", "Libellé CH", "Stock CH", "Contenance", "Code CIP Détail",
            "Libellé Détail", "Stock Détail" };
    private static final String[] ENTETES_HISTORIQUE = { "Date", "Code CH", "Nom CH", "Qté Det", "Code Det", "Nom Det",
            "Stock avant", "Stock après", "Utilisateur" };

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private DetailsProduitService detailsProduitService;
    @EJB
    private InventaireService inventaireService;
    @EJB
    private ReportUtil reportUtil;
    @EJB
    private ReportExcelExportService reportExcelExportService;
    @EJB
    private rest.service.impl.details.CreateurMassifDetail createurMassif;
    @EJB
    private rest.service.impl.details.SuggestionDetail suggestionDetail;
    @EJB
    private rest.service.impl.details.DeconditionnementSuggestion deconditionnementSuggestion;
    @EJB
    private rest.service.DeconditionService deconditionService;

    private TUser utilisateur() {
        return (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
    }

    private Response deconnecte() {
        return Response.ok()
                .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                .build();
    }

    @GET
    @Path("produits")
    public Response produits(@QueryParam("rech") String rech,
            @DefaultValue("0") @QueryParam("contenance") int contenance,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("0") @QueryParam("limit") int limit) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        List<ProduitDetailleDTO> lignes = detailsProduitService.produitsDetailles(rech, contenance);
        JSONArray data = new JSONArray();
        int fin = limit > 0 ? Math.min(lignes.size(), start + limit) : lignes.size();
        for (int i = Math.min(start, lignes.size()); i < fin; i++) {
            ProduitDetailleDTO l = lignes.get(i);
            data.put(new JSONObject().put("cipPP", l.getCipPP()).put("nomPP", l.getNomPP())
                    .put("stockPP", l.getStockPP()).put("cipPD", l.getCipPD()).put("nomPD", l.getNomPD())
                    .put("contenance", l.getContenance()).put("stockPD", l.getStockPD())
                    .put("detailDesactive", l.isDetailDesactive())
                    // gestion des details, lot 1 (04/12) : seuil de suggestion detail
                    .put("seuilPD", l.getSeuilPD())
                    // Identifiants internes : ils servent de cle au cochage, qui doit survivre au
                    // changement de page. Le CIP ne suffirait pas, il peut manquer.
                    .put("familleIdPP", StringUtils.defaultString(l.getFamilleIdPP()))
                    .put("familleIdPD", StringUtils.defaultString(l.getFamilleIdPD())));
        }
        return Response.ok()
                .entity(new JSONObject().put("success", true).put("total", lignes.size()).put("data", data).toString())
                .build();
    }

    @GET
    @Path("historique")
    public Response historique(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("recherche") String recherche, @DefaultValue("0") @QueryParam("start") int start,
            @DefaultValue("0") @QueryParam("limit") int limit) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        List<DeconditionnementHistoDTO> lignes = detailsProduitService.historique(dtStart, dtEnd, recherche);
        JSONArray data = new JSONArray();
        int fin = limit > 0 ? Math.min(lignes.size(), start + limit) : lignes.size();
        for (int i = Math.min(start, lignes.size()); i < fin; i++) {
            DeconditionnementHistoDTO l = lignes.get(i);
            data.put(new JSONObject().put("date", l.getDate()).put("codeCh", l.getCodeCh()).put("nomCh", l.getNomCh())
                    .put("qteDet", l.getQteDet()).put("codeDet", l.getCodeDet()).put("nomDet", l.getNomDet())
                    .put("stockAvant", l.getStockAvant()).put("stockApres", l.getStockApres())
                    .put("stockAvantDet", l.getStockAvantDet()).put("stockApresDet", l.getStockApresDet())
                    .put("utilisateur", l.getUtilisateur())
                    // Point 8 : la contenance de la boite, et la quantite de detail qu'elle a donnee.
                    .put("contenance", l.getContenance()).put("qteDetailObtenue", l.getQteDetailObtenue()));
        }
        return Response.ok()
                .entity(new JSONObject().put("success", true).put("total", lignes.size()).put("data", data).toString())
                .build();
    }

    /** Edition PDF de la liste filtree, au format de l'apercu de reference. */
    @GET
    @Path("produits/print")
    public Response imprimerProduits(@QueryParam("rech") String rech,
            @DefaultValue("0") @QueryParam("contenance") int contenance) {
        TUser user = utilisateur();
        if (user == null) {
            return deconnecte();
        }
        List<ProduitDetailleDTO> lignes = detailsProduitService.produitsDetailles(rech, contenance);
        Map<String, Object> parametres = reportUtil.officineData(user);
        parametres.put("P_H_CLT_INFOS", "LISTE DES PRODUITS DETAILLES");
        parametres.put("P_PERIODE", sousTitreListe(rech, contenance, lignes.size()));
        String url = reportUtil.buildReport(parametres, "liste_produits_detailles", lignes);
        return reponseEdition(url);
    }

    /** Edition PDF de l'historique, au format de l'apercu de reference. */
    @GET
    @Path("historique/print")
    public Response imprimerHistorique(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("recherche") String recherche) {
        TUser user = utilisateur();
        if (user == null) {
            return deconnecte();
        }
        List<DeconditionnementHistoDTO> lignes = detailsProduitService.historique(dtStart, dtEnd, recherche);
        Map<String, Object> parametres = reportUtil.officineData(user);
        parametres.put("P_H_CLT_INFOS", "HISTORIQUE DES DECONDITIONNEMENTS");
        parametres.put("P_PERIODE", sousTitreHistorique(dtStart, dtEnd, lignes.size()));
        String url = reportUtil.buildReport(parametres, "historique_deconditionnements", lignes);
        return reponseEdition(url);
    }

    @GET
    @Path("produits/excel")
    @Produces("application/vnd.ms-excel")
    public Response excelProduits(@QueryParam("rech") String rech,
            @DefaultValue("0") @QueryParam("contenance") int contenance) throws java.io.IOException {
        if (utilisateur() == null) {
            return deconnecte();
        }
        List<ProduitDetailleDTO> lignes = detailsProduitService.produitsDetailles(rech, contenance);
        byte[] data = reportExcelExportService.createExcelReport("LISTE DES PRODUITS DETAILLES", ENTETES_LISTE, lignes,
                (row, dto) -> {
                    int col = 0;
                    row.createCell(col++).setCellValue(dto.getCipPP());
                    row.createCell(col++).setCellValue(dto.getNomPP());
                    row.createCell(col++).setCellValue(dto.getStockPP());
                    row.createCell(col++).setCellValue(dto.getContenance());
                    row.createCell(col++).setCellValue(dto.getCipPD());
                    row.createCell(col++).setCellValue(dto.getNomPDAffiche());
                    row.createCell(col++).setCellValue(dto.getStockPD());
                });
        return Response.ok(data, "application/vnd.ms-excel").encoding("UTF-8")
                .header("Content-Disposition", "attachment; filename=liste-produits-detailles.xls").build();
    }

    @GET
    @Path("historique/excel")
    @Produces("application/vnd.ms-excel")
    public Response excelHistorique(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("recherche") String recherche) throws java.io.IOException {
        if (utilisateur() == null) {
            return deconnecte();
        }
        List<DeconditionnementHistoDTO> lignes = detailsProduitService.historique(dtStart, dtEnd, recherche);
        byte[] data = reportExcelExportService.createExcelReport("HISTORIQUE DES DECONDITIONNEMENTS",
                ENTETES_HISTORIQUE, lignes, (row, dto) -> {
                    int col = 0;
                    row.createCell(col++).setCellValue(dto.getDate());
                    row.createCell(col++).setCellValue(dto.getCodeCh());
                    row.createCell(col++).setCellValue(dto.getNomCh());
                    row.createCell(col++).setCellValue(dto.getQteDet());
                    row.createCell(col++).setCellValue(dto.getCodeDet());
                    row.createCell(col++).setCellValue(dto.getNomDet());
                    row.createCell(col++).setCellValue(dto.getStockAvant());
                    row.createCell(col++).setCellValue(dto.getStockApres());
                    row.createCell(col++).setCellValue(dto.getUtilisateur());
                });
        return Response.ok(data, "application/vnd.ms-excel").encoding("UTF-8")
                .header("Content-Disposition", "attachment; filename=historique-deconditionnements.xls").build();
    }

    /**
     * Cree un inventaire avec les produits de la liste : les principaux ET leurs details - leurs stocks bougent
     * ensemble, en inventorier un seul n'aurait pas de sens.
     *
     * <p>
     * Deux usages. Sans {@code lignes}, l'inventaire porte sur TOUTE la liste filtree, y compris les pages non
     * affichees. Avec {@code lignes} - les produits principaux coches a l'ecran, page apres page - il ne porte que sur
     * ceux-la. Les identifiants recus sont confrontes a la liste filtree : l'ecran ne peut pas faire inventorier un
     * produit qui n'en fait pas partie.
     */
    @POST
    @Path("produits/inventaire")
    public Response inventaire(String body) {
        TUser user = utilisateur();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = new JSONObject(StringUtils.defaultIfBlank(body, "{}"));
        List<ProduitDetailleDTO> lignes = detailsProduitService.produitsDetailles(in.optString("rech"),
                in.optInt("contenance", 0));
        Set<String> retenus = new LinkedHashSet<>();
        JSONArray choisies = in.optJSONArray("lignes");
        if (choisies != null) {
            for (int i = 0; i < choisies.length(); i++) {
                String id = StringUtils.trimToEmpty(choisies.optString(i));
                if (!id.isEmpty()) {
                    retenus.add(id);
                }
            }
            if (retenus.isEmpty()) {
                return Response.ok()
                        .entity(new JSONObject().put("success", false).put("msg", "Aucun produit coché.").toString())
                        .build();
            }
        }
        Set<String> ids = new LinkedHashSet<>();
        for (ProduitDetailleDTO l : lignes) {
            // Le cochage porte sur la LIGNE, donc sur le produit principal ; son detail suit toujours.
            if (!retenus.isEmpty() && !retenus.contains(StringUtils.defaultString(l.getFamilleIdPP()))) {
                continue;
            }
            if (StringUtils.isNotBlank(l.getFamilleIdPP())) {
                ids.add(l.getFamilleIdPP());
            }
            if (StringUtils.isNotBlank(l.getFamilleIdPD())) {
                ids.add(l.getFamilleIdPD());
            }
        }
        if (ids.isEmpty()) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("msg", "Aucun produit à inventorier.").toString())
                    .build();
        }
        String nom = in.optString("name", "INVENTAIRE PRODUITS DETAILLES");
        int count = inventaireService.create(ids, nom);
        return Response.ok()
                .entity(new JSONObject().put("success", true).put("count", count).put("name", nom).toString()).build();
    }

    /**
     * Inventaire monte depuis l'HISTORIQUE des deconditionnements, sur la periode et la recherche affichees.
     *
     * <p>
     * Chaque mouvement porte deux produits : la boite entamee et le detail alimente. L'inventaire retient les DEUX -
     * compter l'un sans l'autre n'aurait pas de sens, puisque c'est justement entre eux que la quantite s'est deplacee.
     * Un meme produit revenant sur plusieurs mouvements de la periode n'est retenu qu'une fois.
     *
     * <p>
     * Les filtres sont rejoues ici plutot que de recevoir une liste d'identifiants : l'inventaire porte alors sur TOUT
     * l'historique filtre, pages non affichees comprises.
     */
    @POST
    @Path("historique/inventaire")
    public Response inventaireHistorique(String body) {
        TUser user = utilisateur();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = new JSONObject(StringUtils.defaultIfBlank(body, "{}"));
        List<DeconditionnementHistoDTO> mouvements = detailsProduitService.historique(in.optString("dtStart"),
                in.optString("dtEnd"), in.optString("recherche"));
        Set<String> ids = new LinkedHashSet<>();
        for (DeconditionnementHistoDTO m : mouvements) {
            if (StringUtils.isNotBlank(m.getFamilleIdCh())) {
                ids.add(m.getFamilleIdCh());
            }
            if (StringUtils.isNotBlank(m.getFamilleIdDet())) {
                ids.add(m.getFamilleIdDet());
            }
        }
        if (ids.isEmpty()) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false)
                            .put("msg", "Aucun déconditionnement sur la période : rien à inventorier.").toString())
                    .build();
        }
        String nom = in.optString("name", "INVENTAIRE DECONDITIONNEMENTS");
        int count = inventaireService.create(ids, nom);
        return Response.ok().entity(new JSONObject().put("success", true).put("count", count).put("name", nom)
                .put("mouvements", mouvements.size()).toString()).build();
    }

    private Response reponseEdition(String url) {
        if (StringUtils.isBlank(url)
                || !new java.io.File(reportUtil.getReportDirectory(url.substring(url.lastIndexOf('/') + 1))).isFile()) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false)
                            .put("msg", "Le PDF n'a pas pu être généré. Vérifiez le journal du serveur.").toString())
                    .build();
        }
        return Response.ok().entity(new JSONObject().put("success", true).put("msg", url).toString()).build();
    }

    private static String sousTitreListe(String rech, int contenance, int nb) {
        StringBuilder sb = new StringBuilder();
        if (StringUtils.isNotBlank(rech)) {
            sb.append("produit « ").append(rech.trim()).append(" »");
        }
        if (contenance > 0) {
            sb.append(sb.length() > 0 ? " — " : "").append("contenance ").append(contenance);
        }
        sb.append(sb.length() > 0 ? " — " : "").append(nb).append(" ligne(s)");
        return sb.toString();
    }

    private static String sousTitreHistorique(String dtStart, String dtEnd, int nb) {
        StringBuilder sb = new StringBuilder();
        if (StringUtils.isNotBlank(dtStart) || StringUtils.isNotBlank(dtEnd)) {
            sb.append("période ").append(StringUtils.defaultIfBlank(dtStart, "…")).append(" au ")
                    .append(StringUtils.defaultIfBlank(dtEnd, "…"));
        }
        sb.append(sb.length() > 0 ? " — " : "").append(nb).append(" mouvement(s)");
        return sb.toString();
    }

    /*
     * Gestion des details, lot 2 (04/12/2026) : creation des fiches detail en serie (onglet « Créateur massif »). Droit
     * P_DETAIL_CREER_SERIE verifie par le serveur sur chaque route ; sans session : 401, sans droit : 403.
     */

    /**
     * Gestion des details, lot 4 (05/12/2026) : onglet « Suggestion détail », lecture seule, sur l'emplacement de
     * l'utilisateur. filtre = suggestions (defaut) ou anomalies. Aucun droit propre (decision du 04/12, Q7) : etre
     * connecte suffit, comme pour le reste du menu.
     */
    @GET
    @Path("suggestions")
    public Response suggestions(@QueryParam("filtre") String filtre, @QueryParam("rech") String rech,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("25") @QueryParam("limit") int limit) {
        TUser u = Droits.utilisateur(servletRequest);
        if (u == null) {
            return Response.status(Response.Status.UNAUTHORIZED).type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", "Veuillez vous connecter").toString())
                    .build();
        }
        return Response.ok().entity(suggestionDetail.page(u, filtre, rech, start, limit).toString()).build();
    }

    /**
     * Gestion des details, lot 5 (05/12/2026) : deconditionner une ligne de l'onglet « Suggestion détail » ({cle,
     * detailId, boites, stockBoiteVu, stockDetailVu}). Reponse : {success, msg, stocks avant et apres} ; un refus porte
     * sa cause ; la meme cle rend l'operation deja faite (rejoue = true). Aucun droit propre (Q7).
     */
    @POST
    @Path("suggestions/deconditionner")
    public Response deconditionnerSuggestion(String corps) {
        TUser u = Droits.utilisateur(servletRequest);
        if (u == null) {
            return Response.status(Response.Status.UNAUTHORIZED).type("application/json")
                    .entity(new JSONObject().put("success", false).put("msg", "Veuillez vous connecter").toString())
                    .build();
        }
        JSONObject o = lireCorps(corps);
        if (o == null) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Requête illisible.").toString()).build();
        }
        String cle = o.optString("cle", null);
        JSONObject r;
        try {
            r = deconditionnementSuggestion.deconditionner(u, cle, o.optString("detailId", null),
                    rest.service.impl.details.CreateurMassifDetail.entier(o, "boites"),
                    rest.service.impl.details.CreateurMassifDetail.entier(o, "stockBoiteVu"),
                    rest.service.impl.details.CreateurMassifDetail.entier(o, "stockDetailVu"));
        } catch (rest.service.impl.details.DeconditionnementRefuse e) {
            JSONObject deja = deconditionService.operation(cle, u, o.optString("detailId", null));
            r = deja != null ? deja.put("rejoue", true)
                    : new JSONObject().put("success", false).put("msg", e.getMessage());
        } catch (Exception e) {
            JSONObject deja = deconditionService.operation(cle, u, o.optString("detailId", null));
            if (deja != null) {
                r = deja.put("rejoue", true);
            } else {
                java.util.logging.Logger.getLogger(DetailsRessource.class.getName()).log(java.util.logging.Level.SEVERE,
                        "deconditionnement depuis les suggestions", e);
                r = new JSONObject().put("success", false).put("msg",
                        "L'opération a échoué : rien n'a été déconditionné. Réessayez.");
            }
        }
        return Response.ok().entity(r.toString()).build();
    }

    /** L'onglet n'est affiche qu'avec le droit. */
    @GET
    @Path("createur/autorisation")
    public Response createurAutorisation() {
        return Response.ok()
                .entity(new JSONObject()
                        .put("authorize",
                                Droits.a(servletRequest, rest.service.impl.details.CreateurMassifDetail.PRIVILEGE))
                        .toString())
                .build();
    }

    /**
     * Controle du panier ({lignes:[{boiteId, contenance, prixVente, seuil, pafBoiteVu, prixBoiteVu}]}) : rien n'est
     * ecrit.
     */
    @POST
    @Path("createur/controle")
    public Response createurControle(String corps) {
        Response refus = refusCreateur();
        if (refus != null) {
            return refus;
        }
        JSONObject o = lireCorps(corps);
        if (o == null) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Requête illisible.").toString()).build();
        }
        return Response.ok().entity(
                createurMassif.controler(Droits.utilisateur(servletRequest), o.optJSONArray("lignes")).toString())
                .build();
    }

    /** Creation du lot ({cle, lignes}) : tout ou rien ; la meme cle rend le meme lot. */
    @POST
    @Path("createur/creer")
    public Response createurCreer(String corps) {
        Response refus = refusCreateur();
        if (refus != null) {
            return refus;
        }
        JSONObject o = lireCorps(corps);
        if (o == null) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "Requête illisible.").toString()).build();
        }
        return Response.ok()
                .entity(createurMassif
                        .creer(Droits.utilisateur(servletRequest), o.optString("cle", null), o.optJSONArray("lignes"))
                        .toString())
                .build();
    }

    /** Relecture d'un lot (cree, refuse ou en echec) depuis l'historique. */
    @GET
    @Path("createur/lot/{cle}")
    public Response createurLot(@javax.ws.rs.PathParam("cle") String cle) {
        Response refus = refusCreateur();
        if (refus != null) {
            return refus;
        }
        return Response.ok().entity(createurMassif.lot(cle, Droits.utilisateur(servletRequest)).toString()).build();
    }

    private Response refusCreateur() {
        return Droits.refus(servletRequest, rest.service.impl.details.CreateurMassifDetail.LIBELLE_DROIT,
                rest.service.impl.details.CreateurMassifDetail.PRIVILEGE);
    }

    private static JSONObject lireCorps(String corps) {
        try {
            return corps == null || corps.trim().isEmpty() ? null : new JSONObject(corps);
        } catch (org.json.JSONException e) {
            return null;
        }
    }
}
