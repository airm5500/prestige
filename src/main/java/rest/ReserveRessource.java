package rest;

import dal.TUser;
import java.util.ArrayList;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.ReserveService;
import util.Constant;

/**
 *
 * @author Hermann N'ZI
 */

/**
 * Endpoints REST de gestion des reserves. Remplace les anciens JSP ws_data / ws_transaction.
 */
@Path("v1/reserve")
@Produces("application/json")
@Consumes("application/json")
public class ReserveRessource {

    @Inject
    private HttpServletRequest servletRequest;
    private @EJB ReserveService reserveService;
    private @EJB rest.service.impl.ListeReserveService listeReserveService;
    private @EJB rest.report.ReportUtil reportUtilListe;
    private @EJB rest.service.mobile.MobileClientRefService mobileClientRefService;

    /* demande 61 : droit controle seulement s'il existe en base */
    private @EJB rest.service.impl.PrivilegesEnBase privilegesEnBase;

    private TUser currentUser() {
        HttpSession hs = servletRequest.getSession();
        return (TUser) hs.getAttribute(Constant.AIRTIME_USER);
    }

    @GET
    @Path("articles")
    public Response articles(@QueryParam("search_value") String search, @QueryParam("str_TYPE_TRANSACTION") String type,
            @QueryParam("start") int start, @QueryParam("limit") Integer limit) throws JSONException {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        // limit absent -> pagination par defaut ; limit=0 explicite -> TOUTES les lignes
        // (bouton 'Tout selectionner (toutes les pages)' de la creation d'inventaire, qui
        // recevait 20 lignes au lieu du resultat complet).
        JSONObject json = reserveService.listArticles(user, search, type, start, limit == null ? 20 : limit);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Export Excel de l'onglet courant. Les parametres sont ceux de {@code articles} : l'export respecte donc le filtre
     * de recherche actif et contient les memes lignes que la grille.
     */
    @GET
    @Path("export/excel")
    @Produces("application/vnd.ms-excel")
    public Response exportExcel(@QueryParam("search_value") String search,
            @QueryParam("str_TYPE_TRANSACTION") String type) throws Exception {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        byte[] data = reserveService.exportExcel(user, search, type);
        String fichier = "reserves_" + (type == null || type.trim().isEmpty() ? "ALL" : type.trim()) + ".xls";
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"" + fichier + "\"").build();
    }

    /**
     * Stock reserve d'un produit, pour les ecrans qui doivent l'afficher sans reconstruire une proposition
     * (l'ajustement, notamment, quand la zone Reserve est choisie).
     */
    @GET
    @Path("stock-reserve/{familleId}")
    public Response stockReserve(@PathParam("familleId") String familleId) {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(
                new JSONObject().put("int_STOCK_RESERVE", reserveService.stockReserve(user, familleId)).toString())
                .build();
    }

    /**
     * Recherche de produits pour un ajustement de la RESERVE : le stock renvoye est celui de la reserve.
     */
    @GET
    @Path("recherche-produits")
    public Response rechercheProduits(@QueryParam("query") String query, @QueryParam("start") int start,
            @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok()
                .entity(reserveService.rechercheProduitsReserve(user, query, start, limit > 0 ? limit : 10).toString())
                .build();
    }

    /** Indique si l'utilisateur peut annuler un mouvement : l'ecran masque l'action dans le cas contraire. */
    @GET
    @Path("peut-annuler")
    public Response peutAnnuler() {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(new JSONObject().put("autorise", reserveService.peutAnnuler(user)).toString())
                .build();
    }

    /** Historique complet, avec recherche produit, type, periode, plage horaire et utilisateur. */
    @GET
    @Path("historique")
    public Response historique(@QueryParam("search_value") String search, @QueryParam("type") String type,
            @QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("heureDebut") Integer heureDebut, @QueryParam("heureFin") Integer heureFin,
            @QueryParam("userId") String userId, @QueryParam("annulation") String annulation,
            @QueryParam("start") int start, @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = reserveService.historique(user, search, type, dtStart, dtEnd, heureDebut, heureFin, userId,
                annulation, start, limit > 0 ? limit : 25);
        return Response.ok().entity(json.toString()).build();
    }

    /** Export Excel de l'historique, respectant les filtres actifs. */
    @GET
    @Path("historique/excel")
    @Produces("application/vnd.ms-excel")
    public Response historiqueExcel(@QueryParam("search_value") String search, @QueryParam("type") String type,
            @QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("heureDebut") Integer heureDebut, @QueryParam("heureFin") Integer heureFin,
            @QueryParam("userId") String userId, @QueryParam("annulation") String annulation) throws Exception {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        byte[] data = reserveService.exportHistoriqueExcel(user, search, type, dtStart, dtEnd, heureDebut, heureFin,
                userId, annulation);
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"historique_reserve.xls\"")
                .build();
    }

    /**
     * Produits distincts de l'historique filtre, pour creer un inventaire sur ce que l'ecran affiche reellement.
     */
    @GET
    @Path("historique/produits")
    public Response historiqueProduits(@QueryParam("search_value") String search, @QueryParam("type") String type,
            @QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("heureDebut") Integer heureDebut, @QueryParam("heureFin") Integer heureFin,
            @QueryParam("userId") String userId, @QueryParam("annulation") String annulation,
            @QueryParam("start") int start, @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = reserveService.produitsHistorique(user, search, type, dtStart, dtEnd, heureDebut, heureFin,
                userId, annulation, start, limit);
        return Response.ok().entity(json.toString()).build();
    }

    /** Utilisateurs ayant effectue au moins un mouvement, pour le filtre correspondant. */
    @GET
    @Path("historique/utilisateurs")
    public Response historiqueUtilisateurs() {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(reserveService.utilisateursMouvements(user).toString()).build();
    }

    @GET
    @Path("suggestions")
    public Response suggestions(@QueryParam("search_value") String search, @QueryParam("start") int start,
            @QueryParam("limit") int limit) throws JSONException {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = reserveService.suggestions(user, search, start, limit > 0 ? limit : 20);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Compteur leger pour le badge de la cloche de notifications : nombre d'articles a reassortir, sans construire la
     * liste detaillee.
     */
    @GET
    @Path("suggestions/count")
    public Response suggestionsCount(@QueryParam("search_value") String search) throws JSONException {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok()
                .entity(new JSONObject().put("total", reserveService.suggestionsCount(user, search)).toString())
                .build();
    }

    @GET
    @Path("suggestions-reappro")
    public Response suggestionsReappro(@QueryParam("search_value") String search, @QueryParam("start") int start,
            @QueryParam("limit") int limit) throws JSONException {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = reserveService.suggestionsReappro(user, search, start, limit > 0 ? limit : 20);
        return Response.ok().entity(json.toString()).build();
    }

    /** Demandes des applications mobiles (4) : le terminal sait s'il peut traiter la reserve (menu Reserve). */
    @GET
    @Path("droits")
    public Response droits() {
        if (currentUser() == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        return Response.ok()
                .entity(new JSONObject().put("success", true)
                        .put("traiter", Droits.a(servletRequest, "P_TRAITER_RESERVE", "P_SM_RESERVE"))
                        .put("annulerMouvement", Droits.a(servletRequest, "P_ANNULER_MOUVEMENT_RESERVE"))
                        /* demande 60 : voir et ouvrir les suggestions de reserve (onglet SUGGESTIONS, mobile) */
                        .put("voirSuggestions", privilegesEnBase.voitSuggestionsReserve(servletRequest))
                        /* plan du 21/11, point 13 : onglet LISTE RESERVE */
                        .put("voirListe", voitListe())
                        /* plan du 08/12, point 4 : onglet MAJ RAPIDES */
                        .put("majRapide", Droits.a(servletRequest, P_MAJ_RAPIDE))
                        /* demande du 11/12 : annuler une MAJ rapide enregistree */
                        .put("majRapideAnnuler", Droits.a(servletRequest, MajRapidesRessource.P_ANNULER)).toString())
                .build();
    }

    @POST
    @Path("assort")
    public Response assort(String body, @javax.ws.rs.HeaderParam("X-Client-Ref") String clientRef)
            throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject in = new JSONObject(body);
        /* demandes des applications mobiles (15) : meme X-Client-Ref = un seul mouvement de stock */
        return Response.ok()
                .entity(mobileClientRefService.uneFois(clientRef,
                        rest.service.mobile.MobileClientRefService.TYPE_MOUVEMENT_RESERVE, () -> reserveService
                                .assort(user, in.optString("lg_FAMILLE_ID", null), in.optInt("int_NUMBER", 0)),
                        null))
                .build();
    }

    @POST
    @Path("reassort")
    public Response reassort(String body, @javax.ws.rs.HeaderParam("X-Client-Ref") String clientRef)
            throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject in = new JSONObject(body);
        /* demandes des applications mobiles (15) : meme X-Client-Ref = un seul mouvement de stock */
        return Response.ok()
                .entity(mobileClientRefService.uneFois(clientRef,
                        rest.service.mobile.MobileClientRefService.TYPE_MOUVEMENT_RESERVE, () -> reserveService
                                .reassort(user, in.optString("lg_FAMILLE_ID", null), in.optInt("int_NUMBER", 0)),
                        null))
                .build();
    }

    @POST
    @Path("reassort-batch")
    public Response reassortBatch(String body) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONArray arr = new JSONObject(body).optJSONArray("items");
        List<JSONObject> items = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                items.add(arr.getJSONObject(i));
            }
        }
        JSONObject json = reserveService.reassortBatch(user, items);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("assort-batch")
    public Response assortBatch(String body) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONArray arr = new JSONObject(body).optJSONArray("items");
        List<JSONObject> items = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                items.add(arr.getJSONObject(i));
            }
        }
        JSONObject json = reserveService.assortBatch(user, items);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("mouvements")
    public Response allMouvements(@QueryParam("type") String type, @QueryParam("dtStart") String dtStart,
            @QueryParam("dtEnd") String dtEnd, @QueryParam("search_value") String search,
            @QueryParam("start") int start, @QueryParam("limit") int limit) throws JSONException {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = reserveService.allMouvements(type, dtStart, dtEnd, search, start, limit > 0 ? limit : 500);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("create-inventaire")
    public Response createInventaire(@QueryParam("search_value") String search,
            @QueryParam("str_TYPE_TRANSACTION") String type) throws JSONException {
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = reserveService.createInventaire(user, search, type);
        return Response.ok().entity(json.toString()).build();
    }

    @POST
    @Path("create-inventaire-selection")
    public Response createInventaireSelection(String body) throws JSONException {
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject in = new JSONObject(body);
        String commentaire = in.optString("description", null);
        // Le commentaire porte le motif de l'inventaire : c'est la seule trace du POURQUOI une
        // fois l'inventaire cloture. L'ecran le rend obligatoire, le serveur le verifie aussi.
        if (commentaire == null || commentaire.trim().isEmpty()) {
            return Response.ok()
                    .entity(new JSONObject().put("success", false)
                            .put("message", "Indiquez le motif de cet inventaire avant de le creer.").toString())
                    .build();
        }
        JSONArray arr = in.optJSONArray("ids");
        java.util.Set<String> ids = new java.util.LinkedHashSet<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                String id = arr.optString(i, null);
                if (id != null && !id.isEmpty()) {
                    ids.add(id);
                }
            }
        }
        JSONObject json = reserveService.createInventaireFromSelection(user, ids, commentaire);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("mouvements/{id}")
    public Response mouvements(@PathParam("id") String familleId, @QueryParam("dtStart") String dtStart,
            @QueryParam("dtEnd") String dtEnd, @QueryParam("start") int start, @QueryParam("limit") int limit)
            throws JSONException {
        // Seul endpoint du fichier qui ne controlait pas la session : l'historique d'un article
        // n'a pas a etre lisible sans etre connecte.
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = reserveService.mouvements(familleId, dtStart, dtEnd, start, limit > 0 ? limit : 200);
        return Response.ok().entity(json.toString()).build();
    }
    /* ------------------------------------------------------------------ onglet MAJ RAPIDES (plan du 08/12, point 4) */

    public static final String P_MAJ_RAPIDE = "P_RESERVE_MAJ_RAPIDE";
    public static final String LIBELLE_MAJ_RAPIDE = "MAJ rapides de la réserve";

    /** Motifs actifs (parametrables en base), dans l'ordre d'affichage. */
    @GET
    @Path("maj-rapide/motifs")
    public Response motifsMajRapide() {
        Response refus = Droits.refus(servletRequest, LIBELLE_MAJ_RAPIDE, P_MAJ_RAPIDE);
        if (refus != null) {
            return refus;
        }
        return Response.ok()
                .entity(new JSONObject().put("success", true).put("data", reserveService.motifsMajRapide()).toString())
                .build();
    }

    /** Produits suivis en reserve, avec le rayon et la reserve actuels (ajout au panier). */
    @GET
    @Path("maj-rapide/produits")
    public Response produitsMajRapide(@QueryParam("query") String query, @QueryParam("limit") Integer limit) {
        Response refus = Droits.refus(servletRequest, LIBELLE_MAJ_RAPIDE, P_MAJ_RAPIDE);
        if (refus != null) {
            return refus;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok()
                .entity(reserveService.produitsMajRapide(user, query, limit == null ? 15 : limit).toString()).build();
    }

    /** Valide le panier : produit par produit, refus ligne par ligne. */
    @POST
    @Path("maj-rapide")
    public Response majRapide(String body) throws JSONException {
        Response refus = Droits.refus(servletRequest, LIBELLE_MAJ_RAPIDE, P_MAJ_RAPIDE);
        if (refus != null) {
            return refus;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONArray arr = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body).optJSONArray("lignes");
        List<JSONObject> lignes = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                // Contre-verification Codex, point 4 : une entree mal formee est refusee seule, le reste est traite.
                JSONObject l = arr.optJSONObject(i);
                /*
                 * contre-verification Codex : une ligne de MAJ enregistree ne se valide que par v1/reserve/maj-rapides
                 */
                if (l != null && l.has("majLigneId")) {
                    return Response.ok().entity(new JSONObject().put("success", false)
                            .put("msg", "Une MAJ enregistrée se valide depuis son écran.").toString()).build();
                }
                lignes.add(l == null ? new JSONObject() : l);
            }
        }
        return Response.ok().entity(reserveService.majRapideLot(user, lignes).toString()).build();
    }

    /* ------------------------------------------------------------------ onglet LISTE RESERVE (15/11) */

    /** Plan du 21/11, point 13 (question 9) : voir et utiliser l'onglet LISTE RESERVE. */
    public static final String P_VOIR_LISTE = "P_RESERVE_LISTE";
    public static final String LIBELLE_VOIR_LISTE = "Voir la liste réserve";

    /**
     * Meme regle que les suggestions (demande 61) : la session porte P_RESERVE_LISTE, ou ce droit n'existe pas (actif)
     * en base, et tout le monde voit l'onglet comme avant.
     */
    private boolean voitListe() {
        return Droits.a(servletRequest, P_VOIR_LISTE) || !privilegesEnBase.actif(P_VOIR_LISTE);
    }

    /**
     * Refus si la session ne voit pas l'onglet LISTE RESERVE, sinon null. Sans session, rien ici : la route garde sa
     * reponse « deconnecte » d'avant.
     */
    private Response refusListe() {
        return currentUser() == null || voitListe() ? null : Droits.interdit(LIBELLE_VOIR_LISTE);
    }

    private static rest.service.impl.ListeReserveService.Filtres filtresListe(String search, String zoneId,
            String familleId, String grossisteId, String etat) {
        return rest.service.impl.ListeReserveService.Filtres.de(search, zoneId, familleId, grossisteId, etat);
    }

    /** Une page de la liste : produits, stocks, VMJ, capacite et seuil en base. */
    @GET
    @Path("liste")
    public Response liste(@QueryParam("search") String search, @QueryParam("zoneId") String zoneId,
            @QueryParam("familleId") String familleId, @QueryParam("grossisteId") String grossisteId,
            @QueryParam("etat") String etat, @QueryParam("start") int start, @QueryParam("limit") Integer limit) {
        Response refusListe = refusListe();
        if (refusListe != null) {
            return refusListe;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok()
                .entity(listeReserveService.liste(user, filtresListe(search, zoneId, familleId, grossisteId, etat),
                        start, limit == null ? 20 : Math.max(1, limit)).toString())
                .build();
    }

    /** Toute la recherche (identifiant, VMJ, etat) pour « Cocher toute la recherche ». */
    @GET
    @Path("liste/tout")
    public Response listeTout(@QueryParam("search") String search, @QueryParam("zoneId") String zoneId,
            @QueryParam("familleId") String familleId, @QueryParam("grossisteId") String grossisteId,
            @QueryParam("etat") String etat) {
        Response refusListe = refusListe();
        if (refusListe != null) {
            return refusListe;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        return Response.ok().entity(
                listeReserveService.tout(user, filtresListe(search, zoneId, familleId, grossisteId, etat)).toString())
                .build();
    }

    /** Enregistrement en un seul envoi : mises en reserve, retraits, reglages ; refus ligne par ligne. */
    @POST
    @Path("liste/enregistrer")
    public Response listeEnregistrer(String body) {
        Response refusListe = refusListe();
        if (refusListe != null) {
            return refusListe;
        }
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject corps;
        try {
            corps = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        } catch (JSONException e) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(new JSONObject().put("success", false).put("msg", "Requête illisible.").toString()).build();
        }
        return Response.ok().entity(listeReserveService.enregistrer(user, corps).toString()).build();
    }

    /**
     * Import d'un fichier Excel ou CSV de codes CIP / EAN13 (16/11) : produits reconnus a cocher a l'ecran, codes
     * inconnus, ambigus, doublons. Rien n'est ecrit : l'enregistrement reste celui de la liste.
     */
    @POST
    @Path("liste/import")
    @Consumes({ "application/octet-stream", "text/csv", "text/plain", "application/vnd.ms-excel",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
    public Response listeImport(byte[] contenu) {
        Response refusListe = refusListe();
        if (refusListe != null) {
            return refusListe;
        }
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        if (contenu != null && contenu.length > 10 * 1024 * 1024) {
            return Response.ok().entity(
                    new JSONObject().put("success", false).put("msg", "Fichier trop gros (10 Mo au plus).").toString())
                    .build();
        }
        return Response.ok().entity(listeReserveService.importer(user, contenu).toString()).build();
    }

    /**
     * Plan du 19/11, point 9 : Excel des codes non retenus d'un import (inconnus, ambigus, en double), construit sur le
     * resultat que l'ecran a recu (meme lignes que le panneau et que l'impression). Rien n'est lu ni ecrit en base.
     */
    @POST
    @Path("liste/import/excel")
    @Consumes("application/json")
    @Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    public Response listeImportExcel(String body) throws java.io.IOException {
        Response refusListe = refusListe();
        if (refusListe != null) {
            return refusListe;
        }
        Response refusDroit = Droits.refus(servletRequest, "Traiter la réserve", "P_TRAITER_RESERVE", "P_SM_RESERVE");
        if (refusDroit != null) {
            return refusDroit;
        }
        if (currentUser() == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject resultat;
        try {
            resultat = new JSONObject(body == null || body.trim().isEmpty() ? "{}" : body);
        } catch (JSONException e) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(new JSONObject().put("success", false).put("msg", "Requête illisible.").toString()).build();
        }
        byte[] data = rest.report.excel.ImportReserveExcel.construire(resultat);
        return Response.ok(data)
                .header("Content-Disposition", "attachment; filename=\"import_reserve_codes_non_retenus.xlsx\"")
                .build();
    }

    /** Excel de toute la recherche, construit sur le meme JSON que la grille. */
    @GET
    @Path("liste/excel")
    @Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    public Response listeExcel(@QueryParam("search") String search, @QueryParam("zoneId") String zoneId,
            @QueryParam("familleId") String familleId, @QueryParam("grossisteId") String grossisteId,
            @QueryParam("etat") String etat) throws java.io.IOException {
        Response refusListe = refusListe();
        if (refusListe != null) {
            return refusListe;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        rest.service.impl.ListeReserveService.Filtres f = filtresListe(search, zoneId, familleId, grossisteId, etat);
        byte[] data = rest.report.excel.ListeReserveExcel.construire(listeReserveService.liste(user, f, 0, 0),
                f.libelle());
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"liste_reserve.xlsx\"").build();
    }

    /** PDF de toute la recherche (rp_liste_reserve.jrxml) : renvoie l'adresse du fichier, comme les autres editions. */
    @GET
    @Path("liste/pdf")
    public Response listePdf(@QueryParam("search") String search, @QueryParam("zoneId") String zoneId,
            @QueryParam("familleId") String familleId, @QueryParam("grossisteId") String grossisteId,
            @QueryParam("etat") String etat) {
        Response refusListe = refusListe();
        if (refusListe != null) {
            return refusListe;
        }
        TUser user = currentUser();
        if (user == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        rest.service.impl.ListeReserveService.Filtres f = filtresListe(search, zoneId, familleId, grossisteId, etat);
        JSONArray data = listeReserveService.liste(user, f, 0, 0).getJSONArray("data");
        List<commonTasks.dto.LigneListeReserveDTO> lignes = new ArrayList<>();
        int enReserve = 0, stockReserve = 0;
        for (int i = 0; i < data.length(); i++) {
            JSONObject l = data.getJSONObject(i);
            lignes.add(new commonTasks.dto.LigneListeReserveDTO(l));
            enReserve += l.optBoolean("enReserve") ? 1 : 0;
            stockReserve += l.optInt("stockReserve", 0);
        }
        java.util.Map<String, Object> params = reportUtilListe.officineData(user);
        params.put("P_H_CLT_INFOS", "LISTE RÉSERVE");
        params.put("P_PERIODE", f.libelle());
        params.put("P_INDICATEURS",
                data.length() + " produit(s) · " + enReserve + " en réserve · stock réserve total : " + stockReserve);
        String url = reportUtilListe.buildReport(params, "rp_liste_reserve", lignes);
        if (!reportUtilListe.editionEcrite(url)) {
            return Response.ok(
                    new JSONObject().put("success", false).put("msg", "L'édition n'a pas pu être générée.").toString())
                    .build();
        }
        return Response
                .ok(new JSONObject().put("success", true).put("url", url).put("lignes", lignes.size()).toString())
                .build();
    }
}
