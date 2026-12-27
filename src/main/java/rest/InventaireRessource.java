package rest;

import bll.stockManagement.InventaireManager;
import bll.userManagement.privilege;
import bll.utils.TparameterManager;
import dal.TInventaire;
import dal.TParameters;
import dal.TUser;
import dal.dataManager;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ws.rs.DefaultValue;
import org.json.JSONArray;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.InventaireService;
import toolkits.parameters.commonparameter;
import util.Constant;
import javax.ws.rs.POST;
import org.apache.commons.lang3.StringUtils;

/**
 *
 * @author koben
 */
@Path("v1/inventaire")
@Produces("application/json")
@Consumes("application/json")
public class InventaireRessource {

    private static final Logger LOG = Logger.getLogger(InventaireRessource.class.getName());

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private InventaireService inventaireService;
    @EJB
    private rest.service.SupportEventService supportEventService;
    @EJB
    private rest.service.impl.ListeReserveService listeReserveService;

    @GET
    @Path("produit-annules")
    public Response doInventaireFromProduitsAnnules(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "userId") String userId) {
        HttpSession hs = servletRequest.getSession();

        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = this.inventaireService.createInventaireFromCanceledList(dtStart, dtEnd, userId, tu);

        return Response.ok().entity(json.toString()).build();
    }

    private java.util.List<String> parseVenteIds(String body) {
        java.util.List<String> venteIds = new java.util.ArrayList<>();
        try {
            org.json.JSONArray ids = new JSONObject(body).optJSONArray("ids");
            if (ids != null) {
                for (int i = 0; i < ids.length(); i++) {
                    String id = ids.optString(i);
                    if (StringUtils.isNotEmpty(id)) {
                        venteIds.add(id);
                    }
                }
            }
        } catch (Exception e) {
        }
        return venteIds;
    }

    // Nombre de produits distincts des ventes annulees selectionnees (controle avant confirmation)
    @POST
    @Path("produit-annules/selection/count")
    public Response produitsAnnulesSelectionCount(String body) throws org.json.JSONException {
        int count = inventaireService.produitIdsFromVentes(parseVenteIds(body)).size();
        return Response.ok().entity(new JSONObject().put("success", true).put("count", count).toString()).build();
    }

    // Creation d'inventaire a partir des produits des ventes annulees selectionnees
    // (selection conservee sur toutes les pages cote ecran)
    @POST
    @Path("produit-annules/selection")
    public Response doInventaireFromProduitsAnnulesSelection(String body) throws org.json.JSONException {
        java.util.Set<String> produitIds = inventaireService.produitIdsFromVentes(parseVenteIds(body));
        if (produitIds.isEmpty()) {
            return Response.ok().entity(new JSONObject().put("success", false)
                    .put("message", "Aucun produit dans les ventes selectionnees").toString()).build();
        }
        String name = "INVENTAIRE PRODUITS ANNULES " + java.time.LocalDateTime.now()
                .format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));
        int count = inventaireService.create(produitIds, name, name);
        return Response.ok().entity(new JSONObject().put("success", true).put("count", count).toString()).build();
    }

    @GET
    @Path("refreshStockLigneInventaire/{id}")
    public Response refreshStockLigneInventaire(@PathParam("id") String id) {
        /* retour du 13/12 : un inventaire cloture se consulte ; son stock de depart ne doit plus etre reecrit */
        String refus = inventaireService.refusModificationInventaire(id);
        if (refus != null) {
            return Response.status(Response.Status.CONFLICT).type("application/json")
                    .entity(new JSONObject().put("success", false).put("errors", refus).toString()).build();
        }
        if (!inventaireService.refreshStockLigneInventaire(id)) {
            return Response.status(Response.Status.CONFLICT).type("application/json")
                    .entity(new JSONObject().put("success", false)
                            .put("errors", "Inventaire clôturé : le stock de départ n'a pas été actualisé.").toString())
                    .build();
        }
        return Response.ok().build();
    }

    @POST
    @Path("create-from-ecarts/{id}")
    public Response createInventaireFromEcarts(@PathParam("id") String id) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject json = inventaireService.createInventaireFromEcarts(id, tu);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Enregistrement de la quantite comptee sur une ligne : remplace ws_transactions.jsp?mode=updateinventairefamille.
     *
     * <p>
     * C'est l'appel le plus frequent de tout l'inventaire - un par produit compte. La reponse garde la forme attendue
     * par l'ecran de saisie, {@code success} et {@code errors}, pour que la navigation d'une ligne a l'autre ne change
     * pas.
     */
    @POST
    @Path("ligne/quantite")
    public Response majQuantiteLigne(String payload) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        Long ligneId = null;
        try {
            ligneId = Long.valueOf(in.optString("lg_INVENTAIRE_FAMILLE_ID", "").trim());
        } catch (NumberFormatException e) {
            ligneId = null;
        }
        Integer quantite = in.has("int_NUMBER") && !in.isNull("int_NUMBER") ? in.optInt("int_NUMBER", -1) : null;
        /* demande 82 A : « ajouter » + cle = addition faite par le serveur ; mode absent ou « remplacer » = inchange */
        String mode = rest.service.impl.InventaireServiceImpl.modeSaisie(in.optString("mode", ""));
        if (mode == null) {
            return Response.status(Response.Status.BAD_REQUEST).type("application/json")
                    .entity(new JSONObject().put("success", 0).put("code", "MODE_INVALIDE")
                            .put("errors", "Mode attendu : ajouter ou remplacer.").toString())
                    .build();
        }
        if ("ajouter".equals(mode)) {
            @SuppressWarnings("unchecked")
            java.util.List<dal.TPrivilege> privileges = (java.util.List<dal.TPrivilege>) servletRequest.getSession()
                    .getAttribute(Constant.USER_LIST_PRIVILEGE);
            boolean voir = privileges != null
                    && util.CommonUtils.hasAuthorityByName(privileges, ErpRessource.P_INVENTAIRE_VOIR_DEJA_COMPTE);
            JSONObject r = inventaireService.ajouterQuantiteLigne(ligneId, quantite, in.optString("cle", null), voir);
            int status = r.optInt("status", 200);
            r.remove("status");
            return Response.status(status).type("application/json").entity(r.toString()).build();
        }
        JSONObject json = inventaireService.updateQuantiteLigne(ligneId, quantite);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Cahier des charges du 13/12 : rapport des MAJ rapides et reserves comptees de l'inventaire (produit, rayon et
     * reserve avant / apres, reserve comptee, ecart de reserve, personne, heure de saisie). Apres la cloture : valeurs
     * appliquees (MAJ « Inventaire X », ecart fige) ; avant : valeurs saisies, reserve deduite de la reserve en base.
     * Droit de la MAJ ou du stock machine (le rapport montre le stock).
     */
    @GET
    @Path("maj-reserve/pdf")
    @Produces("application/pdf")
    public Response imprimerMajReserve(@DefaultValue("") @QueryParam("lg_INVENTAIRE_ID") String inventaireId) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            boolean stock = new privilege(odm, user)
                    .isColonneStockMachineIsAuthorize(commonparameter.P_SHOW_INVENTAIRE);
            if (!stock && !Droits.a(servletRequest, P_MAJ_RESERVE)) {
                return Droits.refus(servletRequest, "MAJ rapide de la réserve en inventaire", P_MAJ_RESERVE);
            }
            TInventaire inv = StringUtils.isBlank(inventaireId) ? null
                    : odm.getEm().find(TInventaire.class, inventaireId.trim());
            if (inv == null) {
                return Response.status(Response.Status.NOT_FOUND).type("application/json")
                        .entity(new JSONObject().put("success", false).put("msg", "Inventaire introuvable.").toString())
                        .build();
            }
            java.util.List<rest.service.impl.MajReserveInventaire.LigneRapport> lignes = lignesRapportMajReserve(
                    odm.getEm(), inv.getLgINVENTAIREID());
            rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
            Object officine = reportUtil.officineData(user).get("P_H_INSTITUTION");
            e.officine = officine == null ? "" : officine.toString();
            e.titre = "MAJ RAPIDES DE LA RÉSERVE PENDANT L'INVENTAIRE";
            e.sousTitre = StringUtils.defaultString(inv.getStrNAME())
                    + ("is_Closed".equals(inv.getStrSTATUT()) ? " · clôturé, valeurs appliquées"
                            : " · en cours, rien n'est encore appliqué en stock")
                    + " · " + new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(new java.util.Date());
            e.imprimePar = (StringUtils.defaultString(user.getStrFIRSTNAME()) + " "
                    + StringUtils.defaultString(user.getStrLASTNAME())).trim();
            byte[] pdf = rest.report.pdf.TableauPdf.genererSections(e,
                    rest.service.impl.MajReserveInventaire.sectionsRapport(lignes));
            String nom = rest.service.impl.EcartsInventaire.nettoyerNomFichier(inv.getStrNAME());
            return Response.ok(pdf, "application/pdf")
                    .header("Content-Disposition",
                            "inline; filename=maj_reserve_" + (nom.length() > 60 ? nom.substring(0, 60) : nom) + ".pdf")
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /** Lignes du rapport des MAJ de la reserve, dans l'ordre des emplacements puis des designations. */
    static java.util.List<rest.service.impl.MajReserveInventaire.LigneRapport> lignesRapportMajReserve(
            javax.persistence.EntityManager em, String inventaireId) {
        @SuppressWarnings("unchecked")
        java.util.List<Object[]> res = em.createNativeQuery("SELECT f.int_CIP, f.str_DESCRIPTION, i.int_MAJ_QTE,"
                + " i.int_MAJ_RAYON_VU, i.int_MAJ_RESERVE_VU, i.int_RESERVE_COMPTEE, i.int_ECART_RESERVE,"
                + " TRIM(CONCAT(IFNULL(u.str_FIRST_NAME, ''), ' ', IFNULL(u.str_LAST_NAME, ''))), i.dt_MAJ,"
                + " ml.int_RAYON_VU, ml.int_RESERVE_VU, ml.int_RAYON, ml.int_RESERVE,"
                + " (SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = i.lg_FAMILLE_ID"
                + " AND t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable' AND t.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID"
                + " LIMIT 1), i.int_NUMBER_INIT FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID"
                + " LEFT JOIN t_famille_stock s ON s.lg_FAMILLE_STOCK_ID = i.lg_FAMILLE_STOCK_ID"
                + " LEFT JOIN t_user u ON u.lg_USER_ID = i.lg_USER_MAJ"
                + " LEFT JOIN maj_rapide_reserve_ligne ml ON ml.lg_INVENTAIRE_FAMILLE_ID = i.lg_INVENTAIRE_FAMILLE_ID"
                + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
                + " WHERE i.lg_INVENTAIRE_ID = ?1 AND i.bool_INVENTAIRE = 1 AND i.int_MAJ_QTE IS NOT NULL"
                + " ORDER BY z.str_LIBELLEE, f.str_DESCRIPTION, i.lg_INVENTAIRE_FAMILLE_ID")
                .setParameter(1, inventaireId).getResultList();
        java.util.List<rest.service.impl.MajReserveInventaire.LigneRapport> out = new java.util.ArrayList<>();
        java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm");
        for (Object[] r : res) {
            int q = r[2] == null ? 0 : ((Number) r[2]).intValue();
            Integer comptee = r[5] == null ? null : ((Number) r[5]).intValue();
            Integer ecartFige = r[6] == null ? null : ((Number) r[6]).intValue();
            int rayonAvant, reserveAvant, rayonApres, deduite;
            if (r[9] != null) {
                /* MAJ appliquee a la cloture : valeurs ecrites */
                rayonAvant = ((Number) r[9]).intValue();
                reserveAvant = ((Number) r[10]).intValue();
                rayonApres = ((Number) r[11]).intValue();
                deduite = ((Number) r[12]).intValue();
            } else if (ecartFige != null && comptee != null) {
                /* cloture sans transfert (reserve comptee seule) */
                rayonAvant = r[3] == null ? 0 : ((Number) r[3]).intValue();
                rayonApres = rayonAvant + q;
                deduite = comptee - ecartFige;
                reserveAvant = deduite + q;
            } else {
                rayonAvant = r[3] == null ? 0 : ((Number) r[3]).intValue();
                reserveAvant = r[13] == null ? (r[4] == null ? 0 : ((Number) r[4]).intValue())
                        : ((Number) r[13]).intValue();
                rayonApres = r[14] == null ? rayonAvant + q : ((Number) r[14]).intValue();
                deduite = reserveAvant - q;
            }
            Integer ecart = comptee == null ? null : (ecartFige != null ? ecartFige : comptee - deduite);
            out.add(new rest.service.impl.MajReserveInventaire.LigneRapport(r[0] == null ? "" : r[0].toString(),
                    (String) r[1], rayonAvant, reserveAvant, rayonApres, deduite, comptee, ecart, (String) r[7],
                    r[8] == null ? "" : f.format((java.util.Date) r[8])));
        }
        return out;
    }

    /** Droit du cahier des charges du 13/12 : MAJ rapide de la reserve et reserve comptee depuis la saisie. */
    public static final String P_MAJ_RESERVE = "P_INVENTAIRE_MAJ_RESERVE";

    /**
     * Cahier des charges du 13/12 : valeurs de la bulle de MAJ rapide d'une ligne (lues a son ouverture, avec le droit
     * de la MAJ) : rayon de depart hors MAJ, reserve en base, MAJ et reserve comptee deja saisies.
     */
    @GET
    @Path("ligne/maj-reserve")
    public Response lireMajReserveLigne(@DefaultValue("") @QueryParam("id") String id) {
        Response refus = Droits.refus(servletRequest, "MAJ rapide de la réserve en inventaire", P_MAJ_RESERVE);
        if (refus != null) {
            return refus;
        }
        long ligneId;
        try {
            ligneId = Long.parseLong(id.trim());
        } catch (NumberFormatException e) {
            return Response.status(404).type("application/json")
                    .entity(new JSONObject().put("success", false).put("errors", "Ligne introuvable.").toString())
                    .build();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            @SuppressWarnings("unchecked")
            java.util.List<Object[]> res = odm.getEm().createNativeQuery("SELECT i.int_NUMBER_INIT, i.int_MAJ_QTE,"
                    + " i.int_RESERVE_COMPTEE, (SELECT t.int_NUMBER FROM t_type_stock_famille t"
                    + " WHERE t.lg_FAMILLE_ID = i.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable'"
                    + " AND t.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID LIMIT 1), i.int_NUMBER FROM t_inventaire_famille i"
                    + " LEFT JOIN t_famille_stock s ON s.lg_FAMILLE_STOCK_ID = i.lg_FAMILLE_STOCK_ID"
                    + " WHERE i.lg_INVENTAIRE_FAMILLE_ID = ?1").setParameter(1, ligneId).getResultList();
            if (res.isEmpty()) {
                return Response.status(404).type("application/json")
                        .entity(new JSONObject().put("success", false).put("errors", "Ligne introuvable.").toString())
                        .build();
            }
            Object[] r = res.get(0);
            int depart = zero(r[0] == null ? null : ((Number) r[0]).intValue());
            Integer q = r[1] == null ? null : ((Number) r[1]).intValue();
            JSONObject o = new JSONObject().put("success", true).put("base", depart - (q == null ? 0 : q))
                    .put("avecReserve", r[3] != null).put("reserve", r[3] == null ? 0 : ((Number) r[3]).intValue())
                    .put("compte", r[4] == null ? 0 : ((Number) r[4]).intValue());
            if (q != null) {
                o.put("quantite", q.intValue()).put("rayon", depart);
            }
            if (r[2] != null) {
                o.put("reserveComptee", ((Number) r[2]).intValue());
            }
            return Response.ok().type("application/json").entity(o.toString()).build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Cahier des charges du 13/12 : MAJ rapide de la reserve (rayon OU reserve, l'autre deduit) et reserve comptee
     * saisies sur une ligne d'inventaire du rayon. Rien ne bouge en stock avant la cloture. Champs vides : la MAJ est
     * retiree. Statut : 403 sans le droit, 404, 409 inventaire clos, 422 saisie refusee.
     */
    @POST
    @Path("ligne/maj-reserve")
    public Response majReserveLigne(String payload) {
        Response refus = Droits.refus(servletRequest, "MAJ rapide de la réserve en inventaire", P_MAJ_RESERVE);
        if (refus != null) {
            return refus;
        }
        JSONObject in = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        Long ligneId;
        try {
            ligneId = Long.valueOf(in.optString("lg_INVENTAIRE_FAMILLE_ID", "").trim());
        } catch (NumberFormatException e) {
            ligneId = null;
        }
        Integer[] v = new Integer[3];
        String[] cles = { "rayon", "reserve", "reserveComptee" };
        for (int i = 0; i < cles.length; i++) {
            String t = in.isNull(cles[i]) ? "" : in.optString(cles[i], "").trim();
            if (t.isEmpty()) {
                continue;
            }
            try {
                v[i] = Integer.valueOf(t);
            } catch (NumberFormatException e) {
                return Response.status(422).type("application/json").entity(new JSONObject().put("success", false)
                        .put("errors", "Quantité invalide : nombre entier attendu.").toString()).build();
            }
        }
        JSONObject json = inventaireService.enregistrerMajReserve(ligneId, v[0], v[1], v[2], currentUser());
        return Response.status(json.optInt("status", 200)).type("application/json").entity(json.toString()).build();
    }

    /** Plan du 27/12, point 1.3 : capacite et seuil mini du rayon d'une reserve creee depuis l'inventaire. */
    static final int SEUILS_RESERVE_CREEE = 1;

    /**
     * Plan du 27/12, point 1.3 : reserve creee sur la ligne d'un produit qui n'en a pas (constate a l'inventaire),
     * stock reserve a 0, seuils de la reserve a 1 ; le seuil de reapprovisionnement n'est pas touche. Meme ecriture que
     * la liste de la reserve. Statut : 403 sans le droit, 404, 409 inventaire clos ou reserve deja la, 422 refus.
     */
    @POST
    @Path("ligne/creer-reserve")
    public Response creerReserveLigne(String payload) {
        Response refus = Droits.refus(servletRequest, "Création d'une réserve en inventaire", P_MAJ_RESERVE);
        if (refus != null) {
            return refus;
        }
        JSONObject in = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        long ligneId;
        try {
            ligneId = Long.parseLong(in.optString("lg_INVENTAIRE_FAMILLE_ID", "").trim());
        } catch (NumberFormatException e) {
            return refusReserve(404, "Ligne introuvable.");
        }
        String familleId;
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            @SuppressWarnings("unchecked")
            java.util.List<Object[]> res = odm.getEm().createNativeQuery("SELECT f.lg_FAMILLE_ID, i.str_STATUT,"
                    + " COALESCE(f.bool_RESERVE, 0) + 0, i.str_TYPE, COALESCE(f.bool_DECONDITIONNE, 0) + 0"
                    + " FROM t_inventaire_famille l JOIN t_inventaire i ON i.lg_INVENTAIRE_ID = l.lg_INVENTAIRE_ID"
                    + " JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID WHERE l.lg_INVENTAIRE_FAMILLE_ID = ?1")
                    .setParameter(1, ligneId).getResultList();
            if (res.isEmpty()) {
                return refusReserve(404, "Ligne introuvable.");
            }
            Object[] r = res.get(0);
            if ("is_Closed".equals(r[1])) {
                return refusReserve(409, "Inventaire clôturé : la réserve se crée depuis la fiche article.");
            }
            if (((Number) r[2]).intValue() != 0) {
                return refusReserve(409, "Ce produit a déjà une réserve.");
            }
            if ("reserve".equalsIgnoreCase(String.valueOf(r[3])) || ((Number) r[4]).intValue() != 0) {
                return refusReserve(422, "Pas de réserve à créer sur cette ligne.");
            }
            familleId = String.valueOf(r[0]);
        } finally {
            odm.closeEntityManager();
        }
        JSONObject fait = listeReserveService.enregistrer(currentUser(),
                new JSONObject().put("lignes",
                        new org.json.JSONArray().put(new JSONObject().put("id", familleId).put("enReserve", true)
                                .put("capacite", SEUILS_RESERVE_CREEE).put("seuilMini", SEUILS_RESERVE_CREEE))));
        if (fait.optInt("misEnReserve") != 1) {
            org.json.JSONArray l = fait.optJSONArray("refus");
            return refusReserve(422, l == null || l.length() == 0 ? "La réserve n'a pas été créée."
                    : l.getJSONObject(0).optString("motif"));
        }
        return Response.ok().type("application/json")
                .entity(new JSONObject().put("success", true).put("reserve", 0).toString()).build();
    }

    private static Response refusReserve(int statut, String motif) {
        return Response.status(statut).type("application/json")
                .entity(new JSONObject().put("success", false).put("errors", motif).toString()).build();
    }

    /**
     * Retour du 13/12 : commentaire facultatif d'une ligne (badge de la ligne). Vide : le commentaire est retire.
     * Refuse sur un inventaire cloture (409). Le texte n'est pas journalise.
     */
    @POST
    @Path("ligne/commentaire")
    public Response majCommentaireLigne(String payload) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        Long ligneId;
        try {
            ligneId = Long.valueOf(in.optString("lg_INVENTAIRE_FAMILLE_ID", "").trim());
        } catch (NumberFormatException e) {
            ligneId = null;
        }
        JSONObject json = inventaireService.enregistrerCommentaireLigne(ligneId, in.optString("str_COMMENTAIRE", ""));
        return Response.status(json.optInt("status", 200)).type("application/json").entity(json.toString()).build();
    }

    /**
     * Retour du 13/12 : edition des lignes commentees (filtre « Lignes commentées », « Imprimer filtre courant »),
     * memes lignes et meme ordre que l'ecran, par l'API REST. Stock machine seulement avec le droit ET la case «
     * Afficher stock ». Rend le PDF.
     */
    @GET
    @Path("commentaires/pdf")
    @Produces("application/pdf")
    public Response imprimerCommentaires(@DefaultValue("") @QueryParam("lg_INVENTAIRE_ID") String inventaireId,
            @DefaultValue("") @QueryParam("search_value") String recherche,
            @DefaultValue("") @QueryParam("lg_FAMILLEARTICLE_ID") String familleArticleId,
            @DefaultValue("") @QueryParam("lg_ZONE_GEO_ID") String zoneGeoId,
            @DefaultValue("") @QueryParam("lg_GROSSISTE_ID") String grossisteId,
            @DefaultValue("") @QueryParam("lg_USER_ID") String userId,
            @DefaultValue("false") @QueryParam("showStock") boolean afficherStock) {
        TUser user = currentUser();
        if (user == null) {
            return Response.status(Response.Status.UNAUTHORIZED).type("application/json")
                    .entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TInventaire inv = StringUtils.isBlank(inventaireId) ? null
                    : odm.getEm().find(TInventaire.class, inventaireId);
            if (inv == null) {
                return Response.status(Response.Status.NOT_FOUND).type("application/json")
                        .entity(new JSONObject().put("success", false).put("msg", "Inventaire introuvable.").toString())
                        .build();
            }
            boolean stock = afficherStock
                    && new privilege(odm, user).isColonneStockMachineIsAuthorize(commonparameter.P_SHOW_INVENTAIRE);
            java.util.List<dal.TInventaireFamille> res = new InventaireManager(odm).listInventaireCommente(
                    StringUtils.defaultString(recherche), inventaireId, defautJoker(familleArticleId),
                    defautJoker(zoneGeoId), defautJoker(grossisteId), 0, Integer.MAX_VALUE, defautJoker(userId));
            java.util.List<rest.service.impl.CommentairesInventaire.Ligne> lignes = new java.util.ArrayList<>();
            for (dal.TInventaireFamille l : res) {
                dal.TFamille f = l.getLgFAMILLEID();
                /* meme groupe et meme ordre que l'ecran (contre-verification du 13/12) */
                lignes.add(new rest.service.impl.CommentairesInventaire.Ligne(groupeLigne(l)[1], f.getIntCIP(),
                        f.getStrDESCRIPTION(), l.getIntNUMBERINIT() == null ? 0 : l.getIntNUMBERINIT(),
                        l.getIntNUMBER() == null ? 0 : l.getIntNUMBER(), l.getDtUPDATED() != null,
                        l.getStrCOMMENTAIRE()));
            }
            rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
            Object officine = reportUtil.officineData(user).get("P_H_INSTITUTION");
            e.officine = officine == null ? "" : officine.toString();
            e.titre = "COMMENTAIRES D'INVENTAIRE (CORRECTIONS À FAIRE)";
            String emplacement = libelleEmplacement(odm.getEm(), zoneGeoId);
            e.sousTitre = rest.service.impl.CommentairesInventaire.sousTitre(inv.getStrNAME(), emplacement, stock);
            e.imprimePar = (StringUtils.defaultString(user.getStrFIRSTNAME()) + " "
                    + StringUtils.defaultString(user.getStrLASTNAME())).trim();
            byte[] pdf = rest.report.pdf.TableauPdf.genererSections(e,
                    rest.service.impl.CommentairesInventaire.sections(lignes, stock));
            String nom = rest.service.impl.EcartsInventaire.nettoyerNomFichier(inv.getStrNAME());
            String perimetre = rest.service.impl.EcartsInventaire.perimetreFichier(emplacement);
            return Response.ok(pdf, "application/pdf").header("Content-Disposition",
                    "inline; filename=commentaires_" + (nom.isEmpty() ? "inventaire" : nom) + "_" + perimetre + ".pdf")
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Indique si l'utilisateur a le droit de voir le stock machine sur les editions.
     *
     * <p>
     * C'est le meme privilege que celui qui pilote la case "Afficher stock" de la fiche. La liste des inventaires s'en
     * sert pour ne proposer le choix qu'a ceux qui y ont droit : les autres impriment sans stock, sans qu'on leur pose
     * une question dont la reponse serait ignoree.
     */
    @GET
    @Path("privilege-stock")
    public Response privilegeStock() {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            boolean autorise = new privilege(odm, user)
                    .isColonneStockMachineIsAuthorize(commonparameter.P_SHOW_INVENTAIRE);
            /* cahier des charges du 13/12 : bouton de MAJ rapide de la reserve sur les lignes */
            boolean majReserve = Droits.a(servletRequest, P_MAJ_RESERVE);
            return Response.ok()
                    .entity(new JSONObject().put("authorize", autorise).put("majReserve", majReserve).toString())
                    .build();
        } catch (Exception e) {
            // En cas de doute on refuse : mieux vaut ne pas proposer le stock que l'exposer a tort.
            LOG.log(Level.WARNING, "privilegeStock", e);
            return Response.ok().entity(new JSONObject().put("authorize", false).toString()).build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Valeurs proposees par les filtres de la fiche d'inventaire : remplace les pages
     * configmanagement/*_/ws_data_inventaire.jsp et sm_user/utilisateur/ws_data.jsp.
     *
     * <p>
     * Les listes sont cadrees sur l'inventaire ouvert : un inventaire cree sur trois emplacements ne propose que ces
     * trois emplacements. L'entree "Tous", qui remet le filtre a zero, est toujours presente.
     */
    @GET
    @Path("criteres")
    public Response criteres(@DefaultValue("") @QueryParam("lg_INVENTAIRE_ID") String inventaireId,
            @DefaultValue("ZONE") @QueryParam("axe") String axe,
            @DefaultValue("") @QueryParam("search_value") String recherche,
            @DefaultValue("") @QueryParam("query") String query) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        String search = StringUtils.isNotEmpty(recherche) ? recherche : query;
        return Response.ok().entity(inventaireService.criteresInventaire(inventaireId, axe, search).toString()).build();
    }

    /**
     * Articles d'un inventaire unitaire : remplace ws_data_article_unitaire.jsp.
     *
     * <p>
     * L'ancienne page ramenait toutes les lignes de l'inventaire avant d'en decouper une page en memoire, d'ou
     * l'attente a l'affichage. Le comptage et la page sont desormais demandes a la base.
     */
    @GET
    @Path("articles-unitaires")
    public Response articlesUnitaires(@DefaultValue("") @QueryParam("lg_INVENTAIRE_ID") String inventaireId,
            @DefaultValue("") @QueryParam("search_value") String recherche,
            @DefaultValue("") @QueryParam("lg_FAMILLEARTICLE_ID") String familleArticleId,
            @DefaultValue("") @QueryParam("lg_ZONE_GEO_ID") String zoneGeoId,
            @DefaultValue("") @QueryParam("lg_GROSSISTE_ID") String grossisteId,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(inventaireService
                .articlesUnitaires(inventaireId, recherche, familleArticleId, zoneGeoId, grossisteId, start, limit)
                .toString()).build();
    }

    /**
     * Retient ou ecarte une ligne d'un inventaire unitaire : remplace
     * ws_transactions.jsp?mode=updateInventaireUnitaireFamille.
     */
    @POST
    @Path("ligne/retenue")
    public Response retenirLigne(String payload) {
        // Demandes serveur (48) : memes regles que lignes/retenue (session, droit, inventaire cloture).
        Response refus = Droits.refus(servletRequest, "Créer un inventaire", "P_CREER_INVENTAIRE", "P_SM_INVENTAIRE");
        if (refus != null) {
            return refus;
        }
        JSONObject in = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        Long ligneId;
        try {
            ligneId = Long.valueOf(in.optString("lg_INVENTAIRE_FAMILLE_ID", "").trim());
        } catch (NumberFormatException e) {
            ligneId = null;
        }
        JSONObject resultat = inventaireService.retenirLigne(ligneId, in.optBoolean("retenue", true));
        if ("INVENTAIRE_CLOTURE".equals(resultat.optString("code"))) {
            return Response.status(Response.Status.CONFLICT).type("application/json").entity(resultat.toString())
                    .build();
        }
        return Response.ok().entity(resultat.toString()).build();
    }

    /**
     * Retient ou ecarte plusieurs lignes d'un coup : remplace ws_transactions.jsp?mode=createInventaireArticle et
     * createInventaireArticleBis.
     *
     * <p>
     * Les lignes sont designees par {@code ids} (identifiants de lignes d'inventaire) ou par {@code produits}
     * (identifiants de produits, resolus dans {@code lg_INVENTAIRE_ID}).
     */
    @POST
    @Path("lignes/retenue")
    public Response retenirLignes(String payload) {
        /*
         * Demandes serveur (48) : retenir ou ecarter decide de ce qui sera cloture. Session exigee (401), droit de
         * creer un inventaire ou menu « Travaux d'inventaire » (403), inventaire cloture refuse (409).
         */
        Response refus = Droits.refus(servletRequest, "Créer un inventaire", "P_CREER_INVENTAIRE", "P_SM_INVENTAIRE");
        if (refus != null) {
            return refus;
        }
        JSONObject in = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        java.util.List<Long> ligneIds = new java.util.ArrayList<>();
        JSONArray ids = in.optJSONArray("ids");
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                try {
                    ligneIds.add(Long.valueOf(ids.optString(i, "").trim()));
                } catch (NumberFormatException e) {
                    // identifiant illisible : on l'ignore plutot que de refuser tout le lot
                }
            }
        }
        java.util.List<String> produitIds = new java.util.ArrayList<>();
        JSONArray produits = in.optJSONArray("produits");
        if (produits != null) {
            for (int i = 0; i < produits.length(); i++) {
                String p = produits.optString(i, null);
                if (StringUtils.isNotBlank(p)) {
                    produitIds.add(p);
                }
            }
        }
        JSONObject json = inventaireService.retenirLignes(in.optString("lg_INVENTAIRE_ID", ""), ligneIds, produitIds,
                in.optBoolean("retenue", true));
        if ("INVENTAIRE_CLOTURE".equals(json.optString("code"))) {
            return Response.status(Response.Status.CONFLICT).type("application/json").entity(json.toString()).build();
        }
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Suppression d'une ligne d'inventaire : remplace ws_transactions.jsp?mode=deleteInventaireFamille.
     */
    @POST
    @Path("ligne/supprimer")
    public Response supprimerLigne(String payload) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        Long ligneId;
        try {
            ligneId = Long.valueOf(in.optString("lg_INVENTAIRE_FAMILLE_ID", "").trim());
        } catch (NumberFormatException e) {
            ligneId = null;
        }
        return Response.ok().entity(inventaireService.supprimerLigne(ligneId).toString()).build();
    }

    /**
     * Suppression d'un inventaire : remplace ws_transactions.jsp?mode=delete.
     *
     * <p>
     * La suppression passe par la procedure stockee {@code proc_delete_inventory}, qui n'est pas modifiee : on emprunte
     * la methode metier existante. La reponse garde les champs {@code code_statut} et {@code desc_satut} que l'ecran
     * lit deja, aussi bien pour la suppression d'une ligne que pour celle d'une selection entiere.
     */
    @POST
    @Path("supprimer")
    public Response supprimerInventaire(String payload) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        JSONObject in = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        String inventaireId = in.optString("lg_INVENTAIRE_ID", "").trim();
        if (inventaireId.isEmpty()) {
            return Response.ok().entity(new JSONObject().put("success", 0).put("code_statut", "0")
                    .put("desc_satut", "Inventaire non identifie.").toString()).build();
        }
        /*
         * demandes des applications mobiles (20, D1) : l'acces a la base est prepare DANS le try ; une panne (fichier
         * de configuration absent...) donne une reponse lisible avec sa reference, plus une erreur 500 brute
         */
        dataManager odm = null;
        try {
            odm = new dataManager();
            odm.initEntityManager();
            InventaireManager manager = new InventaireManager(odm, user);
            boolean ok = manager.deleteInventaire(inventaireId);
            String detail = StringUtils.defaultIfBlank(manager.getDetailmessage(),
                    ok ? "Inventaire supprime." : "Echec de suppression de l'inventaire.");
            return Response.ok().entity(new JSONObject().put("success", ok ? 1 : 0).put("code_statut", ok ? "1" : "0")
                    .put("desc_satut", detail).toString()).build();
        } catch (Exception e) {
            // Panne : tracee au centre de support, avec la meme forme de reponse que l'ecran attend.
            incident("supprimerInventaire", "Echec de suppression de l'inventaire.", e);
            return Response.ok()
                    .entity(new JSONObject().put("success", 0).put("code_statut", "0")
                            .put("desc_satut", "L'operation a echoue. L'incident a ete transmis a l'equipe technique.")
                            .toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Creation d'un inventaire : remplace ws_transactions.jsp?mode=createbis.
     *
     * <p>
     * Corps attendu : {@code str_NAME}, {@code str_TYPE_TRANSACTION} (Emplacement, Famille ou Grossiste),
     * {@code valeurs} (tableau des identifiants coches sur cet axe, vide pour "tous"), et les options existantes
     * {@code str_BEGIN}, {@code str_END}, {@code stockFilter}, {@code stockProduit}, {@code bool_INVENTAIRE}.
     *
     * <p>
     * La reponse reprend la forme de l'ancienne JSP - {@code success}, {@code nombre} - pour que le message affiche a
     * l'ecran reste le meme.
     */
    @POST
    @Path("creation")
    public Response creerInventaire(String payload) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        /*
         * demandes des applications mobiles (10) : creation reservee aux profils qui portent P_CREER_INVENTAIRE
         * (pharmacien, administrateurs, et profils qui avaient le menu « Travaux d'inventaire »)
         */
        if (!Droits.a(servletRequest, "P_CREER_INVENTAIRE")) {
            return Response.status(Response.Status.FORBIDDEN).type("application/json")
                    .entity(new JSONObject().put("success", 0).put("interdit", true)
                            .put("msg", "Droit manquant : Créer un inventaire")
                            .put("message", "Droit manquant : Créer un inventaire").toString())
                    .build();
        }
        JSONObject in = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        String nom = in.optString("str_NAME", "").trim();
        String type = in.optString("str_TYPE_TRANSACTION", "").trim();
        if (nom.isEmpty()) {
            return refus("Indiquez un libelle pour cet inventaire.");
        }
        if (type.isEmpty()) {
            return refus("Choisissez un type d'inventaire.");
        }

        java.util.List<String> valeurs = new java.util.ArrayList<>();
        JSONArray brut = in.optJSONArray("valeurs");
        if (brut != null) {
            for (int i = 0; i < brut.length(); i++) {
                String v = brut.optString(i, null);
                // "0" (Personnalise) et "%%" (Tous) signifient tous les deux "aucun filtre sur cet axe" :
                // c'est la traduction que faisait l'ancienne JSP, on la conserve.
                if (v != null && !v.isEmpty() && !"0".equals(v) && !"%%".equals(v)) {
                    valeurs.add(v);
                }
            }
        }

        /*
         * Demandes serveur (46) : « produits » non vide -> l'inventaire ne contient que ces produits (lignes retenues,
         * une seule transaction). « valeurs » reste possible en plus (intersection). Absent : comportement habituel.
         */
        JSONArray produits = in.optJSONArray("produits");
        if (produits != null && produits.length() > 0) {
            if (produits.length() > rest.service.impl.InventaireServiceImpl.CREATION_PRODUITS_MAX) {
                String m = rest.service.impl.InventaireServiceImpl.CREATION_PRODUITS_MAX
                        + " produits au plus par inventaire.";
                return Response.status(413).type("application/json")
                        .entity(new JSONObject().put("success", 0).put("message", m).put("msg", m).toString()).build();
            }
            java.util.List<String> liste = new java.util.ArrayList<>();
            for (int i = 0; i < produits.length(); i++) {
                liste.add(produits.optString(i, ""));
            }
            try {
                return Response.ok().entity(inventaireService
                        .creerInventaireProduits(user, nom, type, liste, axeDepuisType(type), valeurs).toString())
                        .build();
            } catch (Exception e) {
                return incident("creerInventaire", "La creation de l'inventaire a echoue.", e);
            }
        }

        String debut = in.optString("str_BEGIN", "");
        String fin = in.optString("str_END", "");
        if (valeurs.isEmpty() && (debut.isEmpty() || fin.isEmpty()) && brut != null && brut.length() > 0) {
            // Reprise du controle existant : sans valeur precise, l'intervalle devient obligatoire.
            return refus("Cochez au moins un element, ou saisissez un intervalle.");
        }

        Integer stockProduit = in.has("stockProduit") && !in.isNull("stockProduit")
                && !in.optString("stockProduit", "").isEmpty() ? in.optInt("stockProduit") : null;

        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            InventaireManager manager = new InventaireManager(odm, user);
            String lettreDebut = lettre(in.optString("lettreDebut", ""));
            String lettreFin = lettre(in.optString("lettreFin", ""));
            if (lettreDebut != null && lettreFin != null && lettreDebut.compareTo(lettreFin) > 0) {
                return refus("La premiere lettre doit preceder la seconde (ex. de F a M).");
            }
            long lignes = manager.createInventaireMultiCriteres(nom, valeurs, axeDepuisType(type), debut, fin, type,
                    in.optInt("bool_INVENTAIRE", 1), in.optString("stockFilter", "ALL"), stockProduit, lettreDebut,
                    lettreFin);

            if (lignes == InventaireManager.ECHEC_TECHNIQUE) {
                // Panne, et non absence de resultat : les deux ne doivent pas porter le meme message.
                // L'utilisateur repart avec une reference, que le journal porte a l'identique.
                return incident("creerInventaire", manager.getDetailmessage(), null);
            }
            if (lignes == 0) {
                // Cas metier ordinaire, et non un defaut : la selection ne contient aucun produit.
                // Le message nomme la cause pour que l'utilisateur sache quoi corriger.
                return refus("Aucun inventaire n'a ete cree. Cause : " + causeSelectionVide(type) + ".");
            }
            // D2 : identifiant et libelle de l'inventaire cree (le terminal ne le retrouve plus par son libelle)
            return Response.ok()
                    .entity(new JSONObject().put("success", 1).put("lignes", lignes)
                            .put("nombre", lignes + " article(s) inventorie(s)")
                            .put("lgInventaireId", manager.getDernierInventaireCree()).put("libelle", nom).toString())
                    .build();
        } catch (Exception e) {
            return incident("creerInventaire", "La creation de l'inventaire a echoue.", e);
        } finally {
            if (odm != null) {
                odm.closeEntityManager();
            }
        }
    }

    /** Une lettre A-Z, ou null (pas de limite). */
    static String lettre(String s) {
        String l = s == null ? "" : s.trim().toUpperCase();
        return l.matches("[A-Z]") ? l : null;
    }

    /** Nomme ce qui est vide, selon l'axe choisi, pour que le message dise quoi corriger. */
    private String causeSelectionVide(String type) {
        if ("Emplacement".equalsIgnoreCase(type)) {
            return "emplacement(s) vide(s), aucun produit n'y est rattache";
        }
        if ("Famille".equalsIgnoreCase(type)) {
            return "famille(s) vide(s), aucun produit n'y est rattache";
        }
        if ("Grossiste".equalsIgnoreCase(type)) {
            return "grossiste(s) sans produit rattache";
        }
        return "aucun produit ne correspond aux criteres retenus";
    }

    /** Traduit le type d'inventaire choisi a l'ecran en axe de selection. */
    private String axeDepuisType(String type) {
        if ("Emplacement".equalsIgnoreCase(type)) {
            return "EMPLACEMENT";
        }
        if ("Famille".equalsIgnoreCase(type)) {
            return "FAMILLE";
        }
        if ("Grossiste".equalsIgnoreCase(type)) {
            return "GROSSISTE";
        }
        return "";
    }

    /**
     * Enregistre un incident TECHNIQUE dans le centre de support, et rend une reponse d'echec.
     *
     * <p>
     * A n'utiliser que pour une panne : un cas metier normal - selection vide, inventaire cloture, saisie invalide -
     * n'est pas un incident et se traite par {@link #refus(String)}, sans encombrer les diagnostics.
     *
     * <p>
     * Le message rendu a l'utilisateur reste sobre : il dit que l'operation a echoue, sans reference a communiquer ni
     * jargon technique. La trace, elle, part au centre de support, ou l'equipe la retrouve avec son module et son
     * ecran.
     */
    private Response incident(String operation, String message, Exception e) {
        try {
            rest.service.dto.SupportEventDTO evenement = new rest.service.dto.SupportEventDTO();
            evenement.setType("APPLICATION");
            evenement.setNiveau("ERREUR");
            evenement.setModule("INVENTAIRE");
            evenement.setUrlOuEcran("api/v1/inventaire/" + operation);
            evenement.setMessageCourt(StringUtils.abbreviate(message, 500));
            if (e != null) {
                java.io.StringWriter trace = new java.io.StringWriter();
                e.printStackTrace(new java.io.PrintWriter(trace));
                evenement.setStack(trace.toString());
            }
            TUser user = currentUser();
            supportEventService.record(evenement, user != null ? user.getStrLOGIN() : null);
        } catch (Exception enregistrement) {
            // Le signalement ne doit jamais empecher de rendre une reponse a l'utilisateur.
            LOG.log(Level.WARNING, "incident : signalement non enregistre", enregistrement);
        }
        LOG.log(Level.SEVERE, "incident sur " + operation + " : " + message, e);
        String pourEcran = "L'operation a echoue. L'incident a ete transmis a l'equipe technique.";
        return Response.ok().entity(new JSONObject().put("success", 0).put("incident", true).put("nombre", pourEcran)
                .put("message", pourEcran).put("errors", pourEcran).toString()).build();
    }

    private Response refus(String message) {
        return Response.ok()
                .entity(new JSONObject().put("success", 0).put("nombre", message).put("message", message).toString())
                .build();
    }

    /**
     * Liste paginee des inventaires : remplace ws_data.jsp.
     *
     * <p>
     * L'ancienne page chargeait TOUS les inventaires de l'emplacement puis decoupait la page en memoire, en
     * rafraichissant chaque ligne une par une. Le comptage et la page sont desormais demandes a la base, avec les memes
     * filtres. Le contenu de chaque ligne est identique a celui que produisait la JSP.
     */
    @GET
    @Path("liste")
    public Response listeInventaires(@DefaultValue("") @QueryParam("str_TYPE") String statut,
            @DefaultValue("") @QueryParam("str_ZONE") String zone,
            @DefaultValue("") @QueryParam("search_value") String recherche,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            InventaireManager manager = new InventaireManager(odm, user);
            String zoneRetenue = ("ALL".equalsIgnoreCase(zone)) ? "" : zone;
            long total = manager.countInventaires(statut, zoneRetenue, recherche);
            JSONArray lignes = new JSONArray();
            for (TInventaire inv : manager.listInventairesPagines(statut, zoneRetenue, recherche, start, limit)) {
                lignes.put(ligneInventaire(inv));
            }
            return Response.ok().entity(new JSONObject().put("total", total).put("results", lignes).toString()).build();
        } catch (Exception e) {
            // Une liste vide sans explication laisse croire qu'il n'y a rien a afficher : on trace.
            incident("listeInventaires", "Echec du chargement de la liste des inventaires.", e);
            return Response.ok().entity(new JSONObject().put("total", 0).put("results", new JSONArray()).toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /** Ligne de la liste des inventaires, champ pour champ comme l'ancienne JSP. */
    private JSONObject ligneInventaire(TInventaire inv) {
        toolkits.utils.date cle = new toolkits.utils.date();
        JSONObject json = new JSONObject();
        json.put("lg_INVENTAIRE_ID", inv.getLgINVENTAIREID());
        json.put("str_NAME", inv.getStrNAME());
        json.put("str_DESCRIPTION", inv.getStrDESCRIPTION());
        try {
            json.put("lg_USER_ID", inv.getLgUSERID().getStrFIRSTNAME() + " " + inv.getLgUSERID().getStrLASTNAME());
        } catch (Exception e) {
            json.put("lg_USER_ID", "");
        }
        String libelleStatut = "";
        if (commonparameter.statut_enable.equalsIgnoreCase(inv.getStrSTATUT())) {
            libelleStatut = "En cours";
        } else if (commonparameter.statut_is_Closed.equalsIgnoreCase(inv.getStrSTATUT())) {
            libelleStatut = "Cloturé";
        }
        json.put("str_STATUT", libelleStatut);
        json.put("etat", inv.getStrSTATUT());
        json.put("str_TYPE", inv.getStrTYPE());
        // Date ET heure : deux inventaires du meme jour ne se distinguaient pas dans la liste.
        json.put("dt_CREATED",
                cle.DateToString(inv.getDtCREATED(), new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm")));
        json.put("dt_UPDATED", cle.DateToString(inv.getDtUPDATED(), cle.formatterShort));
        return json;
    }

    /**
     * Contenu d'un inventaire ouvert : remplace ws_data_inventaire_famille.jsp.
     *
     * <p>
     * Transposition a l'identique. Les memes methodes de {@link InventaireManager} sont appelees, dans le meme ordre,
     * avec les memes parametres, et le JSON produit porte exactement les memes cles : l'ecran d'inventaire n'a pas a
     * etre adapte, seule l'adresse appelee change.
     */
    @GET
    @Path("detail")
    public Response detailInventaire(@DefaultValue("") @QueryParam("lg_INVENTAIRE_ID") String inventaireId,
            @DefaultValue("") @QueryParam("search_value") String recherche,
            @DefaultValue("") @QueryParam("str_TYPE") String type,
            @DefaultValue("") @QueryParam("lg_FAMILLEARTICLE_ID") String familleArticleId,
            @DefaultValue("") @QueryParam("lg_ZONE_GEO_ID") String zoneGeoId,
            @DefaultValue("") @QueryParam("lg_GROSSISTE_ID") String grossisteId,
            @DefaultValue("") @QueryParam("lg_USER_ID") String userId,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("10") @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        // Chronometrage par etape : l'ouverture d'une fiche coute un temps FIXE d'environ une
        // seconde, identique pour 344 et pour 8086 lignes. Les mesures faites depuis le
        // navigateur ne disent pas OU il se situe ; ces reperes le montrent dans le journal.
        long t0 = System.currentTimeMillis();
        try {
            // "%%" est la valeur "pas de filtre" attendue par les requetes du manager.
            String inv = defautJoker(inventaireId);
            String famille = defautJoker(familleArticleId);
            String zone = defautJoker(zoneGeoId);
            String grossiste = defautJoker(grossisteId);
            String utilisateur = defautJoker(userId);
            String search = StringUtils.defaultString(recherche);

            InventaireManager manager = new InventaireManager(odm);
            privilege oPrivilege = new privilege(odm, user);
            boolean colonneStockVisible = oPrivilege
                    .isColonneStockMachineIsAuthorize(commonparameter.P_SHOW_INVENTAIRE);
            long tPrivilege = System.currentTimeMillis();

            int alerte = 0;
            TParameters parametre = new TparameterManager(odm).getParameter("KEY_MAX_VALUE_INVENTAIRE");
            if (parametre != null) {
                try {
                    alerte = Integer.parseInt(parametre.getStrVALUE());
                } catch (NumberFormatException e) {
                    alerte = 0;
                }
            }

            long tParametre = System.currentTimeMillis();

            long total;
            java.util.List<dal.TInventaireFamille> lignes;
            if ("MANQUANT".equalsIgnoreCase(type)) {
                total = manager.getInventaireManquantCount(search, inv, famille, zone, grossiste, utilisateur);
                lignes = manager.listEcartInventaireManquant(search, inv, famille, zone, grossiste, start, limit,
                        utilisateur);
            } else if ("SURPLUS".equalsIgnoreCase(type)) {
                total = manager.getCountInventaireSurplus(search, inv, famille, zone, grossiste, utilisateur);
                lignes = manager.listEcartInventaireSurplus(search, inv, famille, zone, grossiste, start, limit,
                        utilisateur);
            } else if ("MANQUANTSURPLUS".equalsIgnoreCase(type)) {
                total = manager.getCountEcartInventaireSurplus(search, inv, famille, zone, grossiste, utilisateur);
                lignes = manager.allEcartInventaireSurplus(search, inv, famille, zone, grossiste, start, limit,
                        utilisateur);
            } else if ("ALERTE".equalsIgnoreCase(type)) {
                total = manager.getCountAlertInventaire(search, inv, famille, zone, grossiste, alerte);
                lignes = manager.listAlertInventaire(search, inv, famille, zone, grossiste, alerte, start, limit);
            } else if ("TOUCHE".equalsIgnoreCase(type)) {
                total = manager.getCountInventaireTouche(search, inv, famille, zone, grossiste, true, utilisateur);
                lignes = manager.listInventaireTouche(search, inv, famille, zone, grossiste, true, start, limit,
                        utilisateur);
            } else if ("NONTOUCHE".equalsIgnoreCase(type)) {
                total = manager.getCountInventaireTouche(search, inv, famille, zone, grossiste, false, utilisateur);
                lignes = manager.listInventaireTouche(search, inv, famille, zone, grossiste, false, start, limit,
                        utilisateur);
            } else if ("PAF_SUP_PV".equalsIgnoreCase(type)) {
                /* plan du 08/11, point 17 : prix d'achat superieur au prix de vente */
                total = manager.getCountInventairePrixAchatSup(search, inv, famille, zone, grossiste, utilisateur);
                lignes = manager.listInventairePrixAchatSup(search, inv, famille, zone, grossiste, start, limit,
                        utilisateur);
            } else if (VENDUS_APRES.equalsIgnoreCase(type)) {
                /* plan du 09/11, point 12 : vendus depuis la creation de l'inventaire */
                total = manager.getCountInventaireVendusApres(search, inv, famille, zone, grossiste, utilisateur);
                /* plan du 19/11, point 4 : aucune vente depuis la creation -> la liste n'est pas relue */
                lignes = total == 0 ? new java.util.ArrayList<>() : manager.listInventaireVendusApres(search, inv,
                        famille, zone, grossiste, start, limit, utilisateur);
            } else if ("COMMENTE".equalsIgnoreCase(type)) {
                /* retour du 13/12 : lignes portant un commentaire */
                total = manager.getCountInventaireCommente(search, inv, famille, zone, grossiste, utilisateur);
                lignes = total == 0 ? new java.util.ArrayList<>() : manager.listInventaireCommente(search, inv, famille,
                        zone, grossiste, start, limit, utilisateur);
            } else if ("NEGATIF".equalsIgnoreCase(type)) {
                total = manager.getCountInventaireNegatif(search, inv, famille, zone, grossiste, utilisateur);
                lignes = manager.listInventaireNegatif(search, inv, famille, zone, grossiste, start, limit,
                        utilisateur);
            } else {
                total = manager.getCountByInventaire(search, inv, famille, zone, grossiste, true, utilisateur);
                lignes = manager.listTFamilleByInventaire(search, inv, famille, zone, grossiste, true, start, limit,
                        utilisateur);
            }

            long tRequetes = System.currentTimeMillis();

            JSONArray resultats = new JSONArray();
            java.util.Map<Long, Long> vendus = VENDUS_APRES.equalsIgnoreCase(type)
                    ? manager.quantitesVenduesApres(lignes) : null;
            /* cahier des charges du 13/12 : rayon et reserve machine de la page, une requete pour toute la page */
            java.util.Map<Long, int[]> stocks = stocksDesLignes(odm.getEm(), lignes);
            boolean majVisible = Droits.a(servletRequest, P_MAJ_RESERVE);
            for (dal.TInventaireFamille ligne : lignes) {
                JSONObject json = ligneDetailInventaire(ligne, colonneStockVisible,
                        stocks.get(ligne.getLgINVENTAIREFAMILLEID()), majVisible);
                if (vendus != null) {
                    json.put("int_VENDU_DEPUIS", vendus.getOrDefault(ligne.getLgINVENTAIREFAMILLEID(), 0L));
                }
                resultats.put(json);
            }
            long tFin = System.currentTimeMillis();
            LOG.log(Level.INFO,
                    "detailInventaire [{0} lignes/{1} total] privilege={2}ms parametre={3}ms requetes={4}ms"
                            + " serialisation={5}ms TOTAL={6}ms",
                    new Object[] { lignes.size(), total, tPrivilege - t0, tParametre - tPrivilege,
                            tRequetes - tParametre, tFin - tRequetes, tFin - t0 });
            return Response.ok().entity(new JSONObject().put("total", total).put("results", resultats).toString())
                    .build();
        } catch (Exception e) {
            incident("detailInventaire", "Echec du chargement du contenu de l'inventaire.", e);
            return Response.ok().entity(new JSONObject().put("total", 0).put("results", new JSONArray()).toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /** Filtre « Vendus après la création de l'inventaire » (plan du 09/11, point 12). */
    static final String VENDUS_APRES = "VENDUS_APRES";

    private String defautJoker(String valeur) {
        return StringUtils.isBlank(valeur) ? "%%" : valeur;
    }

    /**
     * Ligne de detail d'inventaire, cle pour cle comme l'ancienne JSP.
     *
     * <p>
     * Retour du 12/12 (point 1f) : une seule fiche dont le prix moyen pondere (ou le prix, ou une quantite) est NULL
     * levait une exception au calcul ; toute la page revenait alors vide (« page 4/9 vide »). Les valeurs absentes
     * comptent pour 0, comme apres la remise a 0 faite a la main dans t_famille. La cle bool_COMPTE (point 1g) dit si
     * la ligne a deja ete comptee (dt_UPDATED renseignee, meme regle que le filtre « Articles inventories »).
     */
    /**
     * Groupe d'une ligne a l'ecran {code, libelle} : il suit le type d'inventaire, rayon par defaut, sinon famille ou
     * grossiste. Fiche sans emplacement, famille ou grossiste : groupe « Sans ... » (meme libelle que la liste des
     * ecarts) au lieu d'une exception qui vidait toute la page. Partage avec l'edition des commentaires (13/12).
     */
    static String[] groupeLigne(dal.TInventaireFamille ligne) {
        dal.TFamille produit = ligne.getLgFAMILLEID();
        dal.TZoneGeographique zone = produit.getLgZONEGEOID();
        String code = zone == null ? "" : zone.getStrCODE();
        String groupe = zone == null ? "Sans emplacement" : zone.getStrLIBELLEE();
        String typeInventaire = ligne.getLgINVENTAIREID().getStrTYPE();
        if ("famille".equals(typeInventaire)) {
            dal.TFamillearticle fa = produit.getLgFAMILLEARTICLEID();
            code = fa == null ? "" : fa.getStrCODEFAMILLE();
            groupe = fa == null ? "Sans famille" : fa.getStrLIBELLE();
        } else if ("grossiste".equals(typeInventaire)) {
            dal.TGrossiste g = produit.getLgGROSSISTEID();
            code = g == null ? "" : g.getStrCODE();
            groupe = g == null ? "Sans grossiste" : g.getStrLIBELLE();
        }
        return new String[] { code == null ? "" : code.trim(), groupe };
    }

    /**
     * Cahier des charges du 13/12 : rayon et reserve machine des lignes d'une page, en une requete. Valeur : {rayon,
     * reserve, 1 si le produit a une reserve configuree}. Echec : table vide, la page s'affiche sans le rappel.
     */
    static java.util.Map<Long, int[]> stocksDesLignes(javax.persistence.EntityManager em,
            java.util.List<dal.TInventaireFamille> lignes) {
        java.util.Map<Long, int[]> m = new java.util.HashMap<>();
        if (lignes == null || lignes.isEmpty()) {
            return m;
        }
        StringBuilder ids = new StringBuilder();
        for (dal.TInventaireFamille l : lignes) {
            ids.append(ids.length() == 0 ? "" : ",").append(l.getLgINVENTAIREFAMILLEID().longValue());
        }
        try {
            @SuppressWarnings("unchecked")
            java.util.List<Object[]> res = em.createNativeQuery("SELECT i.lg_INVENTAIRE_FAMILLE_ID,"
                    + " IFNULL(s.int_NUMBER_AVAILABLE, 0), (SELECT t.int_NUMBER FROM t_type_stock_famille t"
                    + " WHERE t.lg_FAMILLE_ID = i.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable'"
                    + " AND t.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID LIMIT 1),"
                    /*
                     * contre-verification du 13/12 : apres la cloture, la ligne affiche les valeurs appliquees (comme
                     * le rapport), lues sur la ligne de la MAJ « Inventaire X »
                     */
                    + " (SELECT ml.int_RAYON FROM maj_rapide_reserve_ligne ml WHERE ml.lg_INVENTAIRE_FAMILLE_ID"
                    + " = i.lg_INVENTAIRE_FAMILLE_ID AND ml.statut = 'VALIDEE' LIMIT 1),"
                    + " (SELECT ml.int_RESERVE FROM maj_rapide_reserve_ligne ml WHERE ml.lg_INVENTAIRE_FAMILLE_ID"
                    + " = i.lg_INVENTAIRE_FAMILLE_ID AND ml.statut = 'VALIDEE' LIMIT 1) FROM t_inventaire_famille i"
                    + " LEFT JOIN t_famille_stock s ON s.lg_FAMILLE_STOCK_ID = i.lg_FAMILLE_STOCK_ID"
                    + " WHERE i.lg_INVENTAIRE_FAMILLE_ID IN (" + ids + ")").getResultList();
            for (Object[] r : res) {
                m.put(((Number) r[0]).longValue(), new int[] { ((Number) r[1]).intValue(),
                        r[2] == null ? 0 : ((Number) r[2]).intValue(), r[2] == null ? 0 : 1, r[3] == null ? 0 : 1,
                        r[3] == null ? 0 : ((Number) r[3]).intValue(), r[4] == null ? 0 : ((Number) r[4]).intValue() });
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "stocks des lignes d'inventaire", e);
        }
        return m;
    }

    static JSONObject ligneDetailInventaire(dal.TInventaireFamille ligne, boolean colonneStockVisible) {
        return ligneDetailInventaire(ligne, colonneStockVisible, null);
    }

    static JSONObject ligneDetailInventaire(dal.TInventaireFamille ligne, boolean colonneStockVisible, int[] stocks) {
        return ligneDetailInventaire(ligne, colonneStockVisible, stocks, colonneStockVisible);
    }

    /**
     * {@code majVisible} : droit de la MAJ de la reserve. Les valeurs de la MAJ (rayon et reserve vus, reserve deduite,
     * libelle) revelent le stock machine : elles ne partent qu'avec le droit du stock ou celui de la MAJ
     * (contre-verification du 13/12).
     */
    static JSONObject ligneDetailInventaire(dal.TInventaireFamille ligne, boolean colonneStockVisible, int[] stocks,
            boolean majVisible) {
        JSONObject json = new JSONObject();
        dal.TFamille produit = ligne.getLgFAMILLEID();
        json.put("lg_INVENTAIRE_FAMILLE_ID", ligne.getLgINVENTAIREFAMILLEID());
        json.put("lg_INVENTAIRE_ID", ligne.getLgINVENTAIREID().getLgINVENTAIREID());
        json.put("lg_FAMILLE_ID", produit.getLgFAMILLEID());
        json.put("int_CIP", produit.getIntCIP());
        /* retour du 13/12 : commentaire facultatif de la ligne (badge), lu avec la ligne */
        json.put("str_COMMENTAIRE", StringUtils.defaultString(ligne.getStrCOMMENTAIRE()));
        json.put("str_NAME", produit.getStrNAME());
        json.put("str_DESCRIPTION", produit.getStrDESCRIPTION());

        String[] groupe = groupeLigne(ligne);
        json.put("str_CODE", groupe[0]);
        json.put("groupeby", groupe[1]);

        try {
            json.put("lg_ZONE_GEO_ID", produit.getLgZONEGEOID().getStrLIBELLEE());
        } catch (Exception e) {
        }
        try {
            json.put("lg_FAMILLEARTICLE_ID", produit.getLgFAMILLEARTICLEID().getStrLIBELLE());
        } catch (Exception e) {
        }
        try {
            json.put("lg_GROSSISTE_ID", produit.getLgGROSSISTEID().getStrLIBELLE());
        } catch (Exception e) {
        }

        int prix = zero(produit.getIntPRICE());
        int init = zero(ligne.getIntNUMBERINIT());
        int compte = zero(ligne.getIntNUMBER());
        double pmp = produit.getDblPRIXMOYENPONDERE() == null ? 0d : produit.getDblPRIXMOYENPONDERE();
        json.put("int_PRICE", prix);
        json.put("int_PRICE_REF", prix);
        json.put("int_PAF", zero(produit.getIntPAF()));
        json.put("int_PAT", zero(produit.getIntPAT()));
        json.put("int_MOY_VENTE", pmp * init);
        json.put("int_TAUX_MARQUE", init);
        int ecart = compte - init;
        json.put("int_QTE_SORTIE", ecart);
        json.put("int_QTE_REAPPROVISIONNEMENT", ecart * prix);
        json.put("is_AUTHORIZE_STOCK", colonneStockVisible);
        json.put("int_NUMBER_AVAILABLE", compte);
        json.put("bool_COMPTE", ligne.getDtUPDATED() != null);
        majReserve(json, ligne, colonneStockVisible, stocks, majVisible);
        return json;
    }

    /**
     * Cahier des charges du 13/12 : rappel du stock de l'autre cote (reserve sur un inventaire du rayon, rayon sur un
     * inventaire de la reserve), seulement avec le droit de voir le stock machine, vide sans reserve ; MAJ saisie,
     * reserve comptee et libelle « MAJ : 16 / 14 · réserve comptée 11 (−3) ». Avant la cloture la reserve deduite suit
     * la reserve en base ; apres, l'ecart fige a la cloture.
     */
    static void majReserve(JSONObject json, dal.TInventaireFamille ligne, boolean colonneStockVisible, int[] stocks,
            boolean majVisible) {
        boolean reserveInv = "reserve".equalsIgnoreCase(ligne.getLgINVENTAIREID().getStrTYPE());
        boolean avecReserve = stocks != null && stocks[2] == 1;
        json.put("bool_RESERVE", avecReserve);
        json.put("bool_DECONDITIONNE", ligne.getLgFAMILLEID() != null
                && Short.valueOf((short) 1).equals(ligne.getLgFAMILLEID().getBoolDECONDITIONNE()));
        if (colonneStockVisible && stocks != null && (avecReserve || reserveInv)) {
            json.put("int_STOCK_RAPPEL", reserveInv ? stocks[0] : stocks[1]);
        }
        Integer q = ligne.getIntMAJQTE();
        if (q == null || !(colonneStockVisible || majVisible)) {
            return;
        }
        boolean close = ligne.getIntECARTRESERVE() != null
                || "is_Closed".equals(ligne.getLgINVENTAIREID().getStrSTATUT());
        int rayonApres = zero(ligne.getIntNUMBERINIT());
        Integer comptee = ligne.getIntRESERVECOMPTEE();
        int deduite;
        boolean applique = close && stocks != null && stocks.length > 5 && stocks[3] == 1;
        if (applique) {
            rayonApres = stocks[4];
            deduite = stocks[5];
        } else if (close && comptee != null && ligne.getIntECARTRESERVE() != null) {
            deduite = comptee - ligne.getIntECARTRESERVE();
        } else if (!close && stocks != null) {
            deduite = stocks[1] - q;
        } else {
            deduite = zero(ligne.getIntMAJRESERVEVU()) - q;
        }
        json.put("int_MAJ_QTE", q.intValue());
        json.put("int_RAYON_APRES", rayonApres);
        json.put("int_RESERVE_DEDUITE", deduite);
        json.put("int_MAJ_RAYON_VU", zero(ligne.getIntMAJRAYONVU()));
        json.put("int_MAJ_RESERVE_VU", zero(ligne.getIntMAJRESERVEVU()));
        if (comptee != null) {
            json.put("int_RESERVE_COMPTEE", comptee.intValue());
            json.put("int_ECART_RESERVE", comptee - deduite);
        }
        json.put("str_MAJ_LIBELLE", rest.service.impl.MajReserveInventaire.libelle(q, rayonApres, deduite, comptee));
    }

    private static int zero(Integer valeur) {
        return valeur == null ? 0 : valeur;
    }

    @EJB
    private rest.report.ReportUtil reportUtil;

    /**
     * Plan du 08/11, point 17 : « Imprimer filtre courant » pour le filtre « Prix achat &gt; prix vente ». Le modele
     * filtre de l'officine (rp_fiche_inventaire_filtre, dans le repertoire des rapports) ne connait pas ce filtre dans
     * sa requete : il est donc rempli ici avec les lignes memes de l'ecran (meme requete, meme ordre), sans toucher au
     * modele. Colonne stock machine : seulement avec le privilege ET la case « Afficher stock ». Rend {success, url}.
     */
    @GET
    @Path("filtre/pdf")
    public Response imprimerFiltre(@DefaultValue("") @QueryParam("lg_INVENTAIRE_ID") String inventaireId,
            @DefaultValue("") @QueryParam("search_value") String recherche,
            @DefaultValue("") @QueryParam("str_TYPE") String type,
            @DefaultValue("") @QueryParam("lg_FAMILLEARTICLE_ID") String familleArticleId,
            @DefaultValue("") @QueryParam("lg_ZONE_GEO_ID") String zoneGeoId,
            @DefaultValue("") @QueryParam("lg_GROSSISTE_ID") String grossisteId,
            @DefaultValue("") @QueryParam("lg_USER_ID") String userId,
            @DefaultValue("false") @QueryParam("showStock") boolean afficherStock) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        if (VENDUS_APRES.equalsIgnoreCase(type) && StringUtils.isNotBlank(inventaireId)) {
            return imprimerVendusApres(user, inventaireId, recherche, familleArticleId, zoneGeoId, grossisteId, userId,
                    afficherStock);
        }
        if (!"PAF_SUP_PV".equalsIgnoreCase(type) || StringUtils.isBlank(inventaireId)) {
            return Response
                    .ok(new JSONObject().put("success", false)
                            .put("msg", "Impression disponible pour le filtre « Prix achat > prix vente ».").toString())
                    .build();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            InventaireManager manager = new InventaireManager(odm);
            boolean stock = afficherStock
                    && new privilege(odm, user).isColonneStockMachineIsAuthorize(commonparameter.P_SHOW_INVENTAIRE);
            java.util.List<dal.TInventaireFamille> lignes = manager.listInventairePrixAchatSup(
                    StringUtils.defaultString(recherche), inventaireId, defautJoker(familleArticleId),
                    defautJoker(zoneGeoId), defautJoker(grossisteId), 0, Integer.MAX_VALUE, defautJoker(userId));
            java.util.List<java.util.Map<String, Object>> donnees = new java.util.ArrayList<>();
            for (dal.TInventaireFamille l : lignes) {
                dal.TFamille f = l.getLgFAMILLEID();
                java.util.Map<String, Object> m = new java.util.HashMap<>();
                int init = l.getIntNUMBERINIT() == null ? 0 : l.getIntNUMBERINIT();
                int compte = l.getIntNUMBER() == null ? 0 : l.getIntNUMBER();
                m.put("inventaire_name", l.getLgINVENTAIREID().getStrNAME());
                m.put("cip", f.getIntCIP());
                m.put("designation", f.getStrDESCRIPTION());
                m.put("emplacement", f.getLgZONEGEOID() == null ? "" : f.getLgZONEGEOID().getStrLIBELLEE());
                m.put("stock_machine", init);
                m.put("stock_rayon", compte);
                m.put("ecart", compte - init);
                m.put("paf", f.getIntPAF() == null ? 0 : f.getIntPAF());
                m.put("prix_vente", f.getIntPRICE() == null ? 0 : f.getIntPRICE());
                m.put("touche", l.getDtUPDATED() != null ? "Oui" : "Non");
                donnees.add(m);
            }
            java.util.Map<String, Object> parametres = reportUtil.officineData(user);
            parametres.put("P_REFERENCE", inventaireId);
            parametres.put("P_FILTRE", "PAF_SUP_PV");
            parametres.put("P_FILTRE_LIBELLE",
                    "Prix achat > prix vente (" + lignes.size() + " article" + (lignes.size() > 1 ? "s" : "") + ")");
            parametres.put("P_H_CLT_INFOS", "LISTE D'INVENTAIRE");
            String url = reportUtil.buildReport(parametres,
                    stock ? "rp_fiche_inventaire_filtre" : "rp_fiche_inventaire_filtre_agent", donnees,
                    "fiche_inventaire_filtre_prix");
            if (!reportUtil.editionEcrite(url)) {
                return Response.ok(new JSONObject().put("success", false)
                        .put("msg", "L'édition n'a pas pu être générée.").toString()).build();
            }
            return Response
                    .ok(new JSONObject().put("success", true).put("url", url).put("lignes", lignes.size()).toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Plan du 09/11, point 12 : impression du filtre « Vendus après la création de l'inventaire », avec les lignes
     * memes de l'ecran (meme requete, meme ordre) et la quantite vendue depuis la creation. Modele embarque
     * inventaire_vendus_apres (colonnes stock theorique et ecart seulement avec le privilege ET la case « Afficher
     * stock »). Rend {success, url, lignes}.
     */
    private Response imprimerVendusApres(TUser user, String inventaireId, String recherche, String familleArticleId,
            String zoneGeoId, String grossisteId, String userId, boolean afficherStock) {
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            InventaireManager manager = new InventaireManager(odm);
            boolean stock = afficherStock
                    && new privilege(odm, user).isColonneStockMachineIsAuthorize(commonparameter.P_SHOW_INVENTAIRE);
            java.util.List<dal.TInventaireFamille> lignes = manager.listInventaireVendusApres(
                    StringUtils.defaultString(recherche), inventaireId, defautJoker(familleArticleId),
                    defautJoker(zoneGeoId), defautJoker(grossisteId), 0, Integer.MAX_VALUE, defautJoker(userId));
            java.util.Map<Long, Long> vendus = manager.quantitesVenduesApres(lignes);
            java.util.List<java.util.Map<String, Object>> donnees = new java.util.ArrayList<>();
            String nom = "";
            String creation = "";
            for (dal.TInventaireFamille l : lignes) {
                dal.TFamille f = l.getLgFAMILLEID();
                java.util.Map<String, Object> m = new java.util.HashMap<>();
                int init = l.getIntNUMBERINIT() == null ? 0 : l.getIntNUMBERINIT();
                int compte = l.getIntNUMBER() == null ? 0 : l.getIntNUMBER();
                nom = l.getLgINVENTAIREID().getStrNAME();
                if (l.getLgINVENTAIREID().getDtCREATED() != null) {
                    creation = new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm")
                            .format(l.getLgINVENTAIREID().getDtCREATED());
                }
                m.put("cip", f.getIntCIP());
                m.put("designation", f.getStrDESCRIPTION());
                m.put("emplacement", f.getLgZONEGEOID() == null ? "" : f.getLgZONEGEOID().getStrLIBELLEE());
                m.put("stockTheorique", init);
                m.put("compte", compte);
                m.put("ecart", compte - init);
                m.put("vendus", vendus.getOrDefault(l.getLgINVENTAIREFAMILLEID(), 0L).intValue());
                donnees.add(m);
            }
            java.util.Map<String, Object> parametres = reportUtil.officineData(user);
            parametres.put("P_FILTRE_LIBELLE", "Vendus après la création de l'inventaire (" + lignes.size() + " article"
                    + (lignes.size() > 1 ? "s" : "") + ")");
            parametres.put("P_INVENTAIRE", nom + (creation.isEmpty() ? "" : " — créé le " + creation));
            parametres.put("P_STOCK", stock);
            parametres.put("P_H_CLT_INFOS", "LISTE D'INVENTAIRE");
            String url = reportUtil.buildReport(parametres, "inventaire_vendus_apres", donnees,
                    "fiche_inventaire_vendus_apres");
            if (!reportUtil.editionEcrite(url)) {
                return Response.ok(new JSONObject().put("success", false)
                        .put("msg", "L'édition n'a pas pu être générée.").toString()).build();
            }
            return Response
                    .ok(new JSONObject().put("success", true).put("url", url).put("lignes", lignes.size()).toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /**
     * Plan du 21/11, point 12 : liste des ecarts avec le stock reserve lu au moment de l'impression (reponse du 22/11).
     * Memes lignes et memes totaux que l'ancienne edition (ws_generate_pdf.jsp, str_NAME_FILE=ecart) : produits
     * inventories dont le compte differe du stock machine ; regroupement selon le type de l'inventaire (emplacement,
     * famille, grossiste), « manquant » et « surplus » par famille ; filtres de l'ecran (emplacement, famille,
     * grossiste, utilisateur). Le stock machine n'apparait qu'avec la case « Afficher stock » ET le droit de le voir.
     * Produits sans emplacement, famille ou grossiste compris (l'ancienne edition les omettait). PDF rendu directement.
     */
    /**
     * Retour du 12/12 (point 1e) : nombre de lignes de la liste des ecarts pour les filtres de l'ecran (emplacement,
     * famille, grossiste, utilisateur, et « manquant » / « surplus »), memes lignes que {@link #imprimerEcarts} et que
     * l'ancienne edition. A 0, l'ecran previent qu'il n'y a aucun ecart au lieu d'ouvrir un PDF vide.
     */
    @GET
    @Path("ecarts/nombre")
    public Response nombreEcarts(@DefaultValue("") @QueryParam("lg_INVENTAIRE_ID") String inventaireId,
            @DefaultValue("") @QueryParam("P_ZONE_ID") String zoneId,
            @DefaultValue("") @QueryParam("P_FAMILLEARTICLE_ID") String familleArticleId,
            @DefaultValue("") @QueryParam("P_GROSSISTE_ID") String grossisteId,
            @DefaultValue("") @QueryParam("str_FILTER") String filtre,
            @DefaultValue("") @QueryParam("lg_USER_ID") String userId) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            @SuppressWarnings("unchecked")
            java.util.List<Object> ecarts = odm.getEm()
                    .createNativeQuery("SELECT COALESCE(t.int_NUMBER, 0) - COALESCE(t.int_NUMBER_INIT, 0)"
                            + " FROM t_inventaire_famille t JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID"
                            + " WHERE t.lg_INVENTAIRE_ID = ?1 AND t.bool_INVENTAIRE = true"
                            + " AND COALESCE(t.int_NUMBER, 0) <> COALESCE(t.int_NUMBER_INIT, 0)"
                            + " AND (?3 = '' OR f.lg_ZONE_GEO_ID = ?3) AND (?4 = '' OR f.lg_FAMILLEARTICLE_ID = ?4)"
                            + " AND (?5 = '' OR f.lg_GROSSISTE_ID = ?5) AND (?6 = '' OR t.str_UPDATED_ID = ?6)")
                    .setParameter(1, StringUtils.defaultString(inventaireId).trim())
                    .setParameter(3, StringUtils.defaultString(zoneId).trim())
                    .setParameter(4, StringUtils.defaultString(familleArticleId).trim())
                    .setParameter(5, StringUtils.defaultString(grossisteId).trim())
                    .setParameter(6, StringUtils.defaultString(userId).trim()).getResultList();
            java.util.List<Integer> valeurs = new java.util.ArrayList<>();
            for (Object o : ecarts) {
                valeurs.add(o == null ? 0 : ((Number) o).intValue());
            }
            return Response.ok(new JSONObject().put("success", true)
                    .put("nombre", rest.service.impl.EcartsInventaire.nombreRetenues(valeurs, filtre)).toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    /** Libelle de l'emplacement choisi pour le nom du fichier des ecarts ; vide = tous les emplacements. */
    static String libelleEmplacement(javax.persistence.EntityManager em, String zoneId) {
        if (StringUtils.isBlank(zoneId) || "%%".equals(zoneId.trim())) {
            return "";
        }
        dal.TZoneGeographique z = em.find(dal.TZoneGeographique.class, zoneId.trim());
        return z == null ? "" : StringUtils.defaultString(z.getStrLIBELLEE());
    }

    @GET
    @Path("ecarts/pdf")
    @Produces("application/pdf")
    public Response imprimerEcarts(@DefaultValue("") @QueryParam("lg_INVENTAIRE_ID") String inventaireId,
            @DefaultValue("") @QueryParam("P_ZONE_ID") String zoneId,
            @DefaultValue("") @QueryParam("P_FAMILLEARTICLE_ID") String familleArticleId,
            @DefaultValue("") @QueryParam("P_GROSSISTE_ID") String grossisteId,
            @DefaultValue("") @QueryParam("str_FILTER") String filtre,
            @DefaultValue("") @QueryParam("lg_USER_ID") String userId,
            @DefaultValue("false") @QueryParam("showStock") boolean afficherStock,
            @DefaultValue("false") @QueryParam("showReserve") boolean afficherReserve) {
        TUser user = currentUser();
        if (user == null) {
            return Response.status(Response.Status.UNAUTHORIZED).type("application/json")
                    .entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TInventaire inv = StringUtils.isBlank(inventaireId) ? null
                    : odm.getEm().find(TInventaire.class, inventaireId);
            if (inv == null) {
                return Response.status(Response.Status.NOT_FOUND).type("application/json")
                        .entity(new JSONObject().put("success", false).put("msg", "Inventaire introuvable.").toString())
                        .build();
            }
            boolean stock = afficherStock
                    && new privilege(odm, user).isColonneStockMachineIsAuthorize(commonparameter.P_SHOW_INVENTAIRE);
            String type = StringUtils.defaultString(inv.getStrTYPE()).toLowerCase();
            /* plan du 27/12 : « manquants » et « surplus » regroupes comme la liste complete (avant : par famille) */
            boolean parFamille = "famille".equals(type);
            String groupe = parFamille ? "COALESCE(fa.str_LIBELLE, 'Sans famille')" : "grossiste".equals(type)
                    ? "COALESCE(g.str_LIBELLE, 'Sans grossiste')" : "COALESCE(z.str_LIBELLEE, 'Sans emplacement')";
            String ordre = parFamille ? "fa.str_CODE_FAMILLE, fa.str_LIBELLE"
                    : "grossiste".equals(type) ? "g.str_LIBELLE" : "z.str_LIBELLEE";
            String emplacement = user.getLgEMPLACEMENTID() == null ? "1"
                    : user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            java.util.List<?> res = odm.getEm().createNativeQuery("SELECT " + groupe + ", f.int_CIP, f.str_DESCRIPTION,"
                    + " COALESCE(f.int_PRICE, 0), COALESCE(f.int_PAF, 0), COALESCE(t.int_NUMBER_INIT, 0),"
                    + " COALESCE(t.int_NUMBER, 0), (SELECT COALESCE(SUM(r.int_NUMBER), 0) FROM t_type_stock_famille r"
                    + " WHERE r.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r.lg_EMPLACEMENT_ID = ?2 AND r.lg_TYPE_STOCK_ID = '2'"
                    + " AND r.str_STATUT = 'enable'),"
                    /* cahier des charges du 13/12 : ecart de la reserve comptee, fige a la cloture, sinon en cours */
                    + " CASE WHEN t.int_RESERVE_COMPTEE IS NULL THEN NULL WHEN t.int_ECART_RESERVE IS NOT NULL"
                    + " THEN t.int_ECART_RESERVE ELSE t.int_RESERVE_COMPTEE - ((SELECT COALESCE(SUM(r2.int_NUMBER), 0)"
                    + " FROM t_type_stock_famille r2 WHERE r2.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r2.lg_EMPLACEMENT_ID = ?2"
                    + " AND r2.lg_TYPE_STOCK_ID = '2' AND r2.str_STATUT = 'enable') - COALESCE(t.int_MAJ_QTE, 0)) END"
                    + " FROM t_inventaire_famille t JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID"
                    + " LEFT JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID"
                    + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
                    + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID"
                    + " WHERE t.lg_INVENTAIRE_ID = ?1 AND t.bool_INVENTAIRE = true"
                    + " AND (COALESCE(t.int_NUMBER, 0) <> COALESCE(t.int_NUMBER_INIT, 0) OR t.int_RESERVE_COMPTEE IS NOT NULL)"
                    + " AND (?3 = '' OR f.lg_ZONE_GEO_ID = ?3) AND (?4 = '' OR f.lg_FAMILLEARTICLE_ID = ?4)"
                    + " AND (?5 = '' OR f.lg_GROSSISTE_ID = ?5) AND (?6 = '' OR t.str_UPDATED_ID = ?6)" + " ORDER BY "
                    + ordre + ", f.str_DESCRIPTION").setParameter(1, inventaireId).setParameter(2, emplacement)
                    .setParameter(3, StringUtils.defaultString(zoneId).trim())
                    .setParameter(4, StringUtils.defaultString(familleArticleId).trim())
                    .setParameter(5, StringUtils.defaultString(grossisteId).trim())
                    .setParameter(6, StringUtils.defaultString(userId).trim()).getResultList();
            java.util.List<rest.service.impl.EcartsInventaire.Ligne> lignes = new java.util.ArrayList<>();
            for (Object o : res) {
                Object[] l = (Object[]) o;
                lignes.add(
                        new rest.service.impl.EcartsInventaire.Ligne((String) l[0], l[1] == null ? "" : l[1].toString(),
                                (String) l[2], ((Number) l[3]).longValue(), ((Number) l[4]).longValue(),
                                ((Number) l[5]).intValue(), ((Number) l[6]).intValue(), ((Number) l[7]).intValue())
                                        .avecEcartReserve(l[8] == null ? null : ((Number) l[8]).intValue()));
            }
            rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
            Object officine = reportUtil.officineData(user).get("P_H_INSTITUTION");
            e.officine = officine == null ? "" : officine.toString();
            e.titre = "LISTE DES ÉCARTS D'INVENTAIRE";
            e.sousTitre = rest.service.impl.EcartsInventaire.sousTitre(inv.getStrNAME(), filtre, stock, afficherReserve,
                    new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(new java.util.Date()));
            e.imprimePar = (StringUtils.defaultString(user.getStrFIRSTNAME()) + " "
                    + StringUtils.defaultString(user.getStrLASTNAME())).trim();
            byte[] pdf = rest.report.pdf.TableauPdf.genererParSection(e,
                    rest.service.impl.EcartsInventaire.sections(lignes, filtre, stock, afficherReserve));
            String nom = rest.service.impl.EcartsInventaire.nettoyerNomFichier(inv.getStrNAME());
            /* retour du 12/12 (point 1e) : « Total » ou le nom de l'emplacement choisi dans le nom du fichier */
            String perimetre = rest.service.impl.EcartsInventaire
                    .perimetreFichier(libelleEmplacement(odm.getEm(), zoneId));
            return Response.ok(pdf, "application/pdf")
                    .header("Content-Disposition", "inline; filename=ecarts_"
                            + (nom.length() > 60 ? nom.substring(0, 60) : nom) + "_" + perimetre + "_"
                            + new java.text.SimpleDateFormat("ddMMyyyy_HHmmss").format(new java.util.Date()) + ".pdf")
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    private TUser currentUser() {
        return (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
    }

    private Response deconnecte() {
        return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
    }

    /**
     * Modification du commentaire (motif) d'un inventaire EN COURS.
     *
     * <p>
     * Refusee sur un inventaire cloture : le commentaire est la trace du pourquoi de l'inventaire, il ne doit plus
     * bouger une fois le stock applique. Le controle est fait cote serveur, l'ecran se contentant de ne pas proposer
     * l'edition.
     */
    @POST
    @Path("commentaire/{id}")
    public Response updateCommentaire(@PathParam("id") String id, String payload) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject in = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        JSONObject json = inventaireService.updateCommentaire(id, in.optString("commentaire", ""));
        return Response.ok().entity(json.toString()).build();
    }

    // Export Excel des produits d'un inventaire (tous les champs), meme apres cloture
    @GET
    @Path("export-excel/{id}")
    @Produces("application/vnd.ms-excel")
    public Response exportExcel(@PathParam("id") String id) throws Exception {
        byte[] data = inventaireService.exportInventaireExcel(id);
        // Nom du fichier : libelle de l'inventaire et horodatage, plutot que son identifiant
        // technique, illisible et sans indication du moment de l'export.
        String nom = "produits_inventaires_" + libellePourFichier(id) + "_"
                + java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("ddMMyyyy_HHmmss"))
                + ".xls";
        return Response.ok(data).header("Content-Disposition", "attachment; filename=\"" + nom + "\"").build();
    }

    /** Libelle d'un inventaire ramene a un nom de fichier : sans accent, sans espace ni ponctuation. */
    private String libellePourFichier(String inventaireId) {
        String libelle = "";
        dataManager odm = new dataManager();
        odm.initEntityManager();
        try {
            TInventaire inv = odm.getEm().find(TInventaire.class, inventaireId);
            if (inv != null && inv.getStrNAME() != null) {
                libelle = inv.getStrNAME();
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "libellePourFichier", e);
        } finally {
            odm.closeEntityManager();
        }
        libelle = java.text.Normalizer.normalize(libelle, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .replaceAll("[^A-Za-z0-9]+", "_").replaceAll("^_+|_+$", "");
        return libelle.length() > 60 ? libelle.substring(0, 60) : libelle;
    }

    @POST
    @Path("import-csv")
    public Response createInventaireFromCsv(String payload) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject request = StringUtils.isBlank(payload) ? new JSONObject() : new JSONObject(payload);
        JSONObject json = inventaireService.createInventaireFromCsv(request.optString("csvContent"), tu);
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Versement d'une collecte d'inventaire en lot (point 37) : session exigee ; 400, 409 (cloture, cle reutilisee),
     * 410 (inventaire inconnu), 413 (plus de 500 lignes).
     */
    @POST
    @Path("{idInventaire}/versement")
    @Consumes(javax.ws.rs.core.MediaType.APPLICATION_JSON)
    public Response versement(@javax.ws.rs.PathParam("idInventaire") String idInventaire, String corps) {
        HttpSession hs = servletRequest.getSession(false);
        TUser tu = hs == null ? null : (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED)
                    .entity(new JSONObject().put("success", 0).put("code", "SESSION").toString()).build();
        }
        JSONObject in;
        try {
            in = new JSONObject(corps == null ? "" : corps);
        } catch (org.json.JSONException e) {
            in = null;
        }
        JSONObject r = inventaireService.versement(idInventaire, in, tu);
        int status = r.optInt("status", 200);
        r.remove("status");
        return Response.status(status).entity(r.toString()).build();
    }
}
