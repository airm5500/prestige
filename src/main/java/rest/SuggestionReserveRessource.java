package rest;

import dal.TUser;
import java.util.ArrayList;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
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
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.SuggestionReserveService;
import util.Constant;

/**
 * Endpoints REST des suggestions de reserve.
 *
 * <p>
 * Le parcours suit le traitement en deux temps : on cree la suggestion, on ajuste les quantites retenues ligne par
 * ligne sans toucher au stock, puis on declenche le traitement qui rend un compte rendu detaille.
 */
@Path("v1/suggestion-reserve")
@Produces("application/json")
@Consumes("application/json")
public class SuggestionReserveRessource {

    /** Droit « Voir et ouvrir les suggestions de reserve » (demande 60, migration V7.2.70). */
    public static final String P_VOIR_SUGGESTIONS = "P_RESERVE_SUGGESTION";
    public static final String LIBELLE_VOIR_SUGGESTIONS = "Voir les suggestions de réserve";

    @Inject
    private HttpServletRequest servletRequest;
    private @EJB SuggestionReserveService suggestionReserveService;
    private @EJB rest.service.ReserveService reserveService;
    private @EJB rest.service.mobile.MobileClientRefService mobileClientRefService;
    private @EJB rest.report.ReportUtil reportUtil;

    /* demande 61 : droit controle seulement s'il existe en base */
    private @EJB rest.service.impl.PrivilegesEnBase privilegesEnBase;

    private TUser currentUser() {
        HttpSession hs = servletRequest.getSession();
        return (TUser) hs.getAttribute(Constant.AIRTIME_USER);
    }

    /**
     * Plan du 08/11, point 8 : la fenetre « Seuil de réserve atteint » imprimee en PDF (jrxml). Les lignes sont relues
     * en base, comme a l'affichage : produits du bon dans les suggestions du bon, une ligne par produit. Sans droit «
     * Réserve » : la liste reste imprimable pour la personne chargee de la reserve.
     */
    @GET
    @Path("apres-entree/pdf")
    public Response apresEntreePdf(@QueryParam("suggestions") String suggestions,
            @QueryParam("produits") String produits) throws JSONException {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        List<String> s = liste(suggestions), p = liste(produits);
        if (s.isEmpty() || p.isEmpty()) {
            return Response
                    .ok(new JSONObject().put("success", false).put("msg", "Aucun produit à imprimer.").toString())
                    .build();
        }
        JSONArray lignes = suggestionReserveService.lignesOuvertesAuto(user, p, s);
        java.util.Map<String, Object> params = reportUtil.officineData(user);
        params.put("P_H_CLT_INFOS", "SEUIL DE RÉSERVE ATTEINT : PRODUITS À DÉPLACER");
        params.put("P_PERIODE", rest.report.EditionSections.suggestionsReserve(lignes));
        params.put("P_INDICATEURS", rest.report.EditionSections.indicateursReserve(lignes));
        /* plan du 10/11, point 2 : edition dediee, colonnes et couleurs de la fenetre */
        String url = reportUtil.buildReport(params, "rp_reserve_apres_entree",
                rest.report.EditionSections.reserveApresEntreeLignes(lignes));
        if (!reportUtil.editionEcrite(url)) {
            return Response.ok(
                    new JSONObject().put("success", false).put("msg", "L'édition n'a pas pu être générée.").toString())
                    .build();
        }
        return Response
                .ok(new JSONObject().put("success", true).put("url", url).put("lignes", lignes.length()).toString())
                .build();
    }

    private static List<String> liste(String v) {
        List<String> l = new ArrayList<>();
        for (String x : (v == null ? "" : v).split(",")) {
            if (!x.trim().isEmpty() && l.size() < 500) {
                l.add(x.trim());
            }
        }
        return l;
    }

    private Response deconnecte() {
        return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
    }

    /**
     * Demande 60 : lire, ouvrir et traiter une suggestion de reserve exige P_RESERVE_SUGGESTION (web et mobile). La
     * creation ({@code creer}, {@code creer-depuis-recherche}) et les {@code motifs} n'y sont pas soumis : un
     * magasinier sans ce droit peut deposer une demande que d'autres traiteront (decision du pharmacien du 08/11).
     *
     * @return le refus 403 a renvoyer, ou null si la session porte le droit
     */
    private Response refusVoir() {
        return privilegesEnBase.voitSuggestionsReserve(servletRequest) ? null
                : Droits.interdit(LIBELLE_VOIR_SUGGESTIONS);
    }

    /** Motifs disponibles, eventuellement restreints a un sens de mouvement. */
    @GET
    @Path("motifs")
    public Response motifs(@QueryParam("categorie") String categorie) {
        if (currentUser() == null) {
            return deconnecte();
        }
        return Response.ok().entity(suggestionReserveService.motifs(categorie).toString()).build();
    }

    /** Liste paginee avec l'ensemble des filtres de recherche et le tri demande. */
    @GET
    @Path("liste")
    public Response liste(@QueryParam("statut") String statut, @QueryParam("categorie") String categorie,
            @QueryParam("origine") String origine, @QueryParam("motifId") Integer motifId,
            @QueryParam("search_value") String search, @QueryParam("dtStart") String dtStart,
            @QueryParam("dtEnd") String dtEnd, @QueryParam("userId") String userId,
            @QueryParam("controle") String controle, @QueryParam("tri") String tri, @QueryParam("start") int start,
            @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        JSONObject json = suggestionReserveService.lister(user, statut, categorie, origine, motifId, search, dtStart,
                dtEnd, userId, controle, tri, start, limit > 0 ? limit : 20);
        return Response.ok().entity(json.toString()).build();
    }

    /** Suggestions restant a traiter, pour le panneau de la cloche de notifications. */
    @GET
    @Path("en-attente")
    public Response enAttente(@QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        // Le panneau de la cloche attend {results:[...], total:n} : un tableau nu serait ignore.
        JSONArray liste = suggestionReserveService.suggestionsEnAttente(user, limit > 0 ? limit : 50);
        return Response.ok().entity(new JSONObject().put("results", liste)
                .put("total", suggestionReserveService.compterSuggestionsEnAttente(user)).toString()).build();
    }

    /** Compteur seul, pour le badge de la cloche. */
    @GET
    @Path("en-attente/count")
    public Response enAttenteCount() {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        return Response.ok().entity(
                new JSONObject().put("total", suggestionReserveService.compterSuggestionsEnAttente(user)).toString())
                .build();
    }

    /**
     * Produits des suggestions filtrees, ou d'une selection precise, pour creer un inventaire sur ce que l'ecran
     * affiche reellement.
     *
     * @param ids
     *            references de suggestions separees par des virgules ; si renseigne, les filtres sont ignores
     */
    @GET
    @Path("produits")
    public Response produits(@QueryParam("ids") String ids, @QueryParam("statut") String statut,
            @QueryParam("categorie") String categorie, @QueryParam("origine") String origine,
            @QueryParam("motifId") Integer motifId, @QueryParam("search_value") String search,
            @QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("userId") String userId, @QueryParam("controle") String controle,
            @QueryParam("start") int start, @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        List<String> listeIds = new ArrayList<>();
        if (ids != null && !ids.trim().isEmpty()) {
            for (String id : ids.split(",")) {
                if (!id.trim().isEmpty()) {
                    listeIds.add(id.trim());
                }
            }
        }
        JSONObject json = suggestionReserveService.produitsDesSuggestions(user, listeIds, statut, categorie, origine,
                motifId, search, dtStart, dtEnd, userId, controle, start, limit);
        return Response.ok().entity(json.toString()).build();
    }

    /** En-tete et lignes d'une suggestion, avec l'explication de chaque proposition. */
    @GET
    @Path("{id}")
    public Response detail(@PathParam("id") String id) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        return Response.ok().entity(suggestionReserveService.detail(user, id).toString()).build();
    }

    /** Plan du 15/12, point 9 : historique d'une ligne (bouton « i » de la fenetre de traitement), lecture seule. */
    @GET
    @Path("ligne/{detailId}/historique")
    public Response historiqueLigne(@PathParam("detailId") String detailId) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        return Response.ok().entity(suggestionReserveService.historiqueLigne(user, detailId).toString()).build();
    }

    /**
     * Import d'un fichier (CSV, XLS ou XLSX ; colonnes CIP;QUANTITE) pour remplir le panier du reappro manuel. Aucune
     * ecriture en base : la reponse liste les lignes reconnues (a afficher dans le panier) et les lignes rejetees avec
     * leur numero de ligne et le motif. La reponse est servie en text/html : l'envoi de fichier ExtJS passe par une
     * iframe cachee qui n'accepte pas application/json.
     */
    @POST
    @Path("import-lignes")
    @Consumes(javax.ws.rs.core.MediaType.MULTIPART_FORM_DATA)
    @Produces(javax.ws.rs.core.MediaType.TEXT_HTML)
    public Response importLignes(@QueryParam("categorie") String categorie) {
        if (currentUser() != null && !Droits.a(servletRequest, "P_TRAITER_RESERVE", "P_SM_RESERVE")) {
            // reponse lue dans une iframe : meme forme que les autres refus de cette route
            return Response.ok().entity(new JSONObject().put("success", false).put("interdit", true)
                    .put("message", "Droit manquant : Traiter la réserve").toString()).build();
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("message", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        try {
            org.apache.commons.fileupload.servlet.ServletFileUpload upload = new org.apache.commons.fileupload.servlet.ServletFileUpload(
                    new org.apache.commons.fileupload.disk.DiskFileItemFactory());
            List<org.apache.commons.fileupload.FileItem> items = upload.parseRequest(servletRequest);
            for (org.apache.commons.fileupload.FileItem item : items) {
                if (!item.isFormField()) {
                    JSONObject json = reserveService.importLignesReappro(user, categorie, item.getName(),
                            item.getInputStream());
                    return Response.ok().entity(json.toString()).build();
                }
            }
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("message", "Aucun fichier reçu").toString())
                    .build();
        } catch (Exception e) {
            java.util.logging.Logger.getLogger(SuggestionReserveRessource.class.getName())
                    .log(java.util.logging.Level.SEVERE, "importLignes", e);
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("message", "Lecture du fichier impossible").toString())
                    .build();
        }
    }

    /**
     * Cree une suggestion a partir d'une selection de produits.
     *
     * <p>
     * Corps attendu : {@code {categorie, motifId, commentaire, items:[{lg_FAMILLE_ID, int_QTE}]}}. La quantite
     * transmise est enregistree comme quantite RETENUE : la proposition, elle, est toujours recalculee par le serveur.
     */
    @POST
    @Path("creer")
    public Response creer(String body, @javax.ws.rs.HeaderParam("X-Client-Ref") String clientRef) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        String categorie = in.optString("categorie", null);
        Integer motifId = in.has("motifId") && !in.isNull("motifId") ? in.optInt("motifId") : null;
        String commentaire = in.optString("commentaire", null);

        List<JSONObject> items = new ArrayList<>();
        JSONArray arr = in.optJSONArray("items");
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                items.add(arr.getJSONObject(i));
            }
        }
        /* demandes des applications mobiles (15) : meme X-Client-Ref = une seule suggestion, meme reponse */
        return Response.ok()
                .entity(mobileClientRefService.uneFois(clientRef,
                        rest.service.mobile.MobileClientRefService.TYPE_SUGGESTION_RESERVE,
                        () -> suggestionReserveService.creer(user, categorie, motifId, commentaire, items),
                        r -> r.optString("lg_SUGGESTION_RESERVE_ID", null)))
                .build();
    }

    /**
     * Enregistre la quantite retenue d'une ligne. Aucun stock ne bouge.
     *
     * <p>
     * Une quantite de zero retire la ligne, conformement au parcours de saisie au clavier.
     */
    @PUT
    @Path("ligne/{detailId}/quantite")
    public Response majQuantite(@PathParam("detailId") String detailId, String body) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        int qte = in.optInt("int_QTE", -1);
        String motif = in.optString("motif", null);
        JSONObject json = suggestionReserveService.majQuantiteRetenue(user, detailId, qte, motif);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Demandes serveur (33) : ajoute un produit a la suggestion. Corps {produitId (lg_FAMILLE_ID), quantite} ; meme
     * X-Client-Ref = meme reponse, une seule ligne.
     */
    @POST
    @Path("{id}/lignes")
    public Response ajouterLigne(@PathParam("id") String id, String body,
            @javax.ws.rs.HeaderParam("X-Client-Ref") String clientRef) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        String produitId = in.optString("produitId", null);
        int quantite = in.optInt("quantite", 0);
        return Response.ok()
                .entity(mobileClientRefService
                        .uneFois(clientRef, rest.service.mobile.MobileClientRefService.TYPE_LIGNE_RESERVE,
                                () -> suggestionReserveService.ajouterLigneSaisie(user, id, produitId, quantite),
                                r -> r.optJSONObject("ligne") == null ? null
                                        : r.optJSONObject("ligne").optString("lg_SUGGESTION_RESERVE_DETAIL_ID", null)))
                .build();
    }

    /** Retire une ligne de la suggestion, en conservant la trace de la suppression. */
    @DELETE
    @Path("ligne/{detailId}")
    public Response supprimerLigne(@PathParam("detailId") String detailId, @QueryParam("motif") String motif) {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(suggestionReserveService.supprimerLigne(user, detailId, motif).toString()).build();
    }

    /**
     * Plan du 08/11, point 9a : suppression des suggestions cochees, avec un seul motif. Corps : {@code {ids:[...],
     * motif}}. Chaque suggestion passe par la meme regle que la suppression unitaire (motif obligatoire, refus des
     * suggestions traitees, annulees, deja supprimees ou ouvertes par un autre poste), dans sa propre transaction : une
     * suggestion refusee n'empeche pas la suppression des autres. Reponse : nombre supprime et refus detailles.
     */
    @POST
    @Path("supprimer-selection")
    public Response supprimerSelection(String body) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        String motif = in.optString("motif", "").trim();
        JSONArray ids = in.optJSONArray("ids");
        JSONObject res = new JSONObject();
        /*
         * plan du 10/11, point 3 : sans motif, les suggestions manuelles sont supprimees et les automatiques refusees
         * une a une (« motif obligatoire »), par la regle de supprimerSuggestion
         */
        if (ids == null || ids.length() == 0) {
            return Response.ok()
                    .entity(res.put("success", false).put("message", "Aucune suggestion cochée.").toString()).build();
        }
        int supprimees = 0;
        int ouvertesAilleurs = 0;
        JSONArray refus = new JSONArray();
        java.util.Set<String> vus = new java.util.LinkedHashSet<>();
        for (int i = 0; i < ids.length(); i++) {
            String id = ids.optString(i, "");
            if (id.isEmpty() || !vus.add(id)) {
                continue;
            }
            JSONObject r = suggestionReserveService.supprimerSuggestion(user, id, motif);
            if (r.optBoolean("success", false)) {
                supprimees++;
                if (r.optBoolean("ouverte_ailleurs", false)) {
                    ouvertesAilleurs++; // demande du 13/11 : supprimee bien qu'ouverte sur un autre poste
                }
            } else {
                refus.put(new JSONObject().put("id", id).put("message", r.optString("message", "")));
            }
        }
        return Response.ok().entity(res.put("success", supprimees > 0).put("supprimees", supprimees)
                .put("ouvertesAilleurs", ouvertesAilleurs).put("refus", refus).toString()).build();
    }

    /** Supprime une suggestion. Refuse des qu'une ligne a deja ete traitee. */
    @DELETE
    @Path("{id}")
    public Response supprimer(@PathParam("id") String id, @QueryParam("motif") String motif) {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(suggestionReserveService.supprimerSuggestion(user, id, motif).toString()).build();
    }

    /**
     * Plan du 20/12, point 4.b : cloture d'une suggestion traitee en partie (mouvements gardes, lignes non traitees
     * retirees avec un motif). Memes droits que le traitement.
     */
    @PUT
    @Path("{id}/cloturer")
    public Response cloturer(@PathParam("id") String id) {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(suggestionReserveService.cloturer(user, id).toString()).build();
    }

    /** Execute les mouvements des lignes retenues et renvoie le compte rendu detaille. */
    @PUT
    @Path("{id}/traiter")
    public Response traiter(@PathParam("id") String id, String payload) {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        // contre-verification du 21/12 : la fenetre envoie les lignes qu'elle affiche ; sans elles (ancien client),
        // pas de controle du contenu vu
        return Response.ok().entity(suggestionReserveService.traiter(user, id, lignesVues(payload)).toString()).build();
    }

    /** {"lignes_vues": ["id1", ...]} vers l'ensemble des identifiants ; absent ou illisible : {@code null}. */
    static java.util.Set<String> lignesVues(String payload) {
        if (payload == null || payload.trim().isEmpty()) {
            return null;
        }
        try {
            org.json.JSONArray a = new org.json.JSONObject(payload).optJSONArray("lignes_vues");
            if (a == null) {
                return null;
            }
            java.util.Set<String> ids = new java.util.HashSet<>();
            for (int i = 0; i < a.length(); i++) {
                String v = a.optString(i, "");
                if (!v.isEmpty()) {
                    ids.add(v);
                }
            }
            return ids;
        } catch (org.json.JSONException e) {
            return null;
        }
    }

    /** Rejoue uniquement les lignes en echec, sans retoucher aux lignes deja reussies. */
    @PUT
    @Path("{id}/reessayer")
    public Response reessayer(@PathParam("id") String id) {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(suggestionReserveService.reessayerEchecs(user, id).toString()).build();
    }

    /** Relit le compte rendu d'une suggestion deja traitee. */
    @GET
    @Path("{id}/compte-rendu")
    public Response compteRendu(@PathParam("id") String id) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        return Response.ok().entity(suggestionReserveService.compteRendu(user, id).toString()).build();
    }

    /**
     * Cree une suggestion sur TOUT le resultat de recherche d'un onglet.
     *
     * <p>
     * Corps attendu : {@code {type, search, motifId, commentaire}}. Le serveur rejoue la recherche lui-meme.
     */
    @POST
    @Path("creer-depuis-recherche")
    public Response creerDepuisRecherche(String body, @javax.ws.rs.HeaderParam("X-Client-Ref") String clientRef)
            throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        Integer motifId = in.has("motifId") && !in.isNull("motifId") ? in.optInt("motifId") : null;
        return Response.ok()
                .entity(mobileClientRefService.uneFois(clientRef,
                        rest.service.mobile.MobileClientRefService.TYPE_SUGGESTION_RESERVE,
                        () -> suggestionReserveService.creerDepuisRecherche(user, in.optString("type", null),
                                in.optString("search", null), motifId, in.optString("commentaire", null)),
                        r -> r.optString("lg_SUGGESTION_RESERVE_ID", null)))
                .build();
    }

    /**
     * Ouvre la suggestion pour la traiter, en la reservant si personne ne l'occupe. Reponse enrichie de
     * {@code modifiable} et, le cas echeant, du nom de la personne qui la detient.
     */
    @PUT
    @Path("{id}/ouvrir")
    public Response ouvrir(@PathParam("id") String id) {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(suggestionReserveService.ouvrirPourTraitement(user, id).toString()).build();
    }

    /** Rend la suggestion disponible pour les autres. */
    @PUT
    @Path("{id}/liberer")
    public Response liberer(@PathParam("id") String id) {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(suggestionReserveService.libererVerrou(user, id).toString()).build();
    }

    /** Confirme qu'une suggestion traitee a bien ete realisee sur le terrain. */
    @PUT
    @Path("{id}/controler")
    public Response controler(@PathParam("id") String id, String body) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject o = (body == null || body.trim().isEmpty()) ? new JSONObject() : new JSONObject(body);
        String observation = o.optString("observation", null);
        /* plan du 03/12, point 2 : pointage (stock reel par ligne) ; sans « lignes », simple observation comme avant */
        return Response.ok()
                .entity(suggestionReserveService.controler(user, id, observation, o.optJSONArray("lignes")).toString())
                .build();
    }

    /**
     * Plan du 03/12, point 2 : ecran de pointage du controle. Par produit deplace : quantite sortie, stock theorique de
     * la destination (maintenant, ou fige au controle) et stock reel ; une fois controlee, le rapport (ecarts, bilan).
     */
    @GET
    @Path("{id}/pointage")
    public Response pointage(@PathParam("id") String id) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        return Response.ok().entity(suggestionReserveService.pointage(user, id).toString()).build();
    }

    /**
     * Demande mobile 81 (15/12) : quantites vendue et entree par ligne du pointage, pendant le comptage ({@code depuis}
     * = dt_LECTURE de l'entete du pointage). Memes refus que {@code {id}/pointage}.
     */
    @GET
    @Path("{id}/mouvements")
    public Response mouvements(@PathParam("id") String id, @QueryParam("depuis") String depuis,
            @QueryParam("detailId") String detailId) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        return Response.ok().entity(suggestionReserveService.mouvements(user, id, depuis, detailId).toString()).build();
    }

    /**
     * Plan du 03/12, point 1 : inventaires des suggestions cochees (ou affichees), un par sens. Corps : {@code {ids,
     * filtres, produits, description, simulation}} ; {@code ids} vide : suggestions du resultat de recherche
     * ({@code filtres}) ; {@code produits} absent : tous leurs produits ; {@code simulation} : annonce seule.
     */
    @POST
    @Path("inventaires")
    public Response creerInventaires(String body) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        List<String> ids = new ArrayList<>();
        JSONArray a = in.optJSONArray("ids");
        for (int i = 0; a != null && i < a.length() && ids.size() < 500; i++) {
            if (!a.optString(i, "").trim().isEmpty()) {
                ids.add(a.optString(i).trim());
            }
        }
        JSONObject f = in.optJSONObject("filtres");
        if (ids.isEmpty() && f != null) {
            Integer motifId = f.optString("motifId", "").trim().isEmpty() ? null : f.optInt("motifId");
            ids = suggestionReserveService.suggestionsChoisies(user, null, f.optString("statut", null),
                    f.optString("categorie", null), f.optString("origine", null), motifId,
                    f.optString("search_value", null), f.optString("dtStart", null), f.optString("dtEnd", null),
                    f.optString("userId", null), f.optString("controle", null));
        }
        java.util.Set<String> produits = null;
        JSONArray p = in.optJSONArray("produits");
        if (p != null) {
            produits = new java.util.LinkedHashSet<>();
            for (int i = 0; i < p.length(); i++) {
                produits.add(p.optString(i, ""));
            }
        }
        return Response.ok().entity(suggestionReserveService.creerInventaires(user, ids, produits,
                in.optString("description", null), in.optBoolean("simulation", false)).toString()).build();
    }

    /** Cree l'inventaire des produits de la suggestion : rayon si « reserve -> rayon », reserve sinon (03/12). */
    @POST
    @Path("{id}/inventaire")
    public Response creerInventaire(@PathParam("id") String id) {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(suggestionReserveService.creerInventaire(user, id).toString()).build();
    }

    /** Annule UNE ligne deja traitee, par mouvement inverse. */
    @PUT
    @Path("ligne/{detailId}/annuler")
    public Response annulerLigne(@PathParam("detailId") String detailId, String body) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        JSONObject json = suggestionReserveService.annulerLigne(user, detailId, in.optString("motif", null));
        return Response.ok().entity(json.toString()).build();
    }

    /** Annule toutes les lignes traitees d'une suggestion, chaque refus etant explique individuellement. */
    @PUT
    @Path("{id}/annuler")
    public Response annulerSuggestion(@PathParam("id") String id, String body) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        JSONObject json = suggestionReserveService.annulerSuggestion(user, id, in.optString("motif", null));
        return Response.ok().entity(json.toString()).build();
    }

    /** Export Excel du compte rendu, en-tete de la suggestion comprise. */
    @GET
    @Path("{id}/compte-rendu/excel")
    @Produces("application/vnd.ms-excel")
    public Response compteRenduExcel(@PathParam("id") String id) throws Exception {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        Response refusVoir = refusVoir();
        if (refusVoir != null) {
            return refusVoir;
        }
        byte[] data = suggestionReserveService.exportCompteRenduExcel(user, id);
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"compte_rendu_suggestion.xls\"")
                .build();
    }

    /**
     * Export Excel (paysage) du rapport d'importation du panier : lignes rejetees et quantites ajustees. Le rapport
     * n'est pas persiste, le client renvoie donc les donnees affichees dans le champ de formulaire {@code payload}
     * (soumission par formulaire cache : le navigateur telecharge la piece jointe sans quitter la page).
     */
    @POST
    @Path("rapport-import/excel")
    @Consumes(javax.ws.rs.core.MediaType.APPLICATION_FORM_URLENCODED)
    @Produces("application/vnd.ms-excel")
    public Response rapportImportExcel(@javax.ws.rs.FormParam("payload") String payload) throws Exception {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        byte[] data = suggestionReserveService.exportRapportImportExcel(user, payload);
        return Response.ok(data).header("Content-Disposition",
                "attachment; filename=\"rapport_importation_reappro_" + horodatage() + ".xls\"").build();
    }

    /** Horodatage des fichiers exportes : chaque export garde son propre nom. */
    private static String horodatage() {
        return new java.text.SimpleDateFormat("yyyyMMdd_HHmmss").format(new java.util.Date());
    }

    /**
     * PDF (Jasper, A4 paysage) du rapport d'importation, servi inline : soumis par formulaire cache cible sur un nouvel
     * onglet, le navigateur affiche le PDF et son visualiseur sert a l'impression.
     */
    @POST
    @Path("rapport-import/pdf")
    @Consumes(javax.ws.rs.core.MediaType.APPLICATION_FORM_URLENCODED)
    @Produces("application/pdf")
    public Response rapportImportPdf(@javax.ws.rs.FormParam("payload") String payload) throws Exception {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        byte[] data = suggestionReserveService.exportRapportImportPdf(user, payload);
        return Response.ok(data).header("Content-Disposition",
                "inline; filename=\"rapport_importation_reappro_" + horodatage() + ".pdf\"").build();
    }
}
