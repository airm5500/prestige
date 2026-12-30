package rest;

import commonTasks.dto.SalesStatsParams;
import dal.TUser;
import enumeration.MargeEnum;
import java.net.URI;
import java.time.LocalDate;
import java.time.LocalTime;
import javax.ejb.EJB;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import commonTasks.dto.CaisseParamsDTO;
import rest.service.impl.EditionsService;
import rest.service.impl.EditionsService.TypeInventaire;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 * Suite du plan du 27/12, point 2 : nouveaux etats PDF. Une adresse par etat, ouverte par le bouton « Imprimer » deja
 * en place ; la reponse renvoie vers le PDF, comme les anciennes adresses. En cas d'echec, une page lisible.
 */
@Path("v1/editions")
public class EditionsRessource {

    @Context
    private HttpServletRequest requete;
    @EJB
    private EditionsService editions;

    private interface Edition {
        String url(TUser user);
    }

    private Response ouvrir(Edition e) {
        TUser user = Droits.utilisateur(requete);
        if (user == null) {
            return page(Response.Status.UNAUTHORIZED, "Votre session est terminée : reconnectez-vous puis relancez.");
        }
        String url = e.url(user);
        if (url == null) {
            return page(Response.Status.NOT_FOUND, "La pièce à imprimer est introuvable.");
        }
        if (url.isEmpty()) {
            return page(Response.Status.INTERNAL_SERVER_ERROR, "L'édition n'a pas pu être générée.");
        }
        return Response.seeOther(URI.create(requete.getContextPath() + url)).header("Cache-Control", "no-store")
                .build();
    }

    private static Response page(Response.Status statut, String message) {
        return Response.status(statut).type("text/html;charset=UTF-8")
                .entity("<html><head><meta charset=\"UTF-8\"></head><body style=\"font-family:Arial;padding:30px;\">"
                        + "<h3 style=\"color:#C00000;\">" + message + "</h3></body></html>")
                .build();
    }

    /** Le stock machine ne s'imprime qu'avec le droit de le voir ; la case de l'ecran peut seulement le retirer. */
    private boolean stock(String demande) {
        return Droits.a(requete, commonparameter.P_SHOW_INVENTAIRE) && !"false".equalsIgnoreCase(demande);
    }

    private static LocalTime heure(String v, LocalTime defaut) {
        try {
            return LocalTime.parse(v);
        } catch (RuntimeException e) {
            return defaut;
        }
    }

    private static LocalDate date(String v) {
        try {
            return LocalDate.parse(v);
        } catch (RuntimeException e) {
            return LocalDate.now();
        }
    }

    private static int entier(String v) {
        try {
            return Integer.parseInt(v.trim());
        } catch (RuntimeException e) {
            return 0;
        }
    }

    @GET
    @Path("suggestion/{id}")
    public Response suggestion(@PathParam("id") String id) {
        return ouvrir(u -> editions.suggestionReappro(u, id));
    }

    @GET
    @Path("suggestion-reserve/{id}")
    public Response suggestionReserve(@PathParam("id") String id, @QueryParam("mode") String mode) {
        return ouvrir(u -> editions.suggestionReserve(u, id, "compte_rendu".equals(mode)));
    }

    /** Etat de reapprovisionnement apres l'entree en stock : par emplacement, ou {@code tri=alphabetique}. */
    @GET
    @Path("entree-stock/{id}")
    public Response entreeStock(@PathParam("id") String id, @QueryParam("tri") String tri) {
        return ouvrir(u -> editions.entreeStock(u, id, "alphabetique".equals(tri)));
    }

    @GET
    @Path("retour-fournisseur/{id}")
    public Response retourFournisseur(@PathParam("id") String id) {
        return ouvrir(u -> editions.retourFournisseur(u, id));
    }

    @GET
    @Path("facture-vente/{id}")
    public Response factureVente(@PathParam("id") String id) {
        return ouvrir(u -> editions.factureVente(u, id));
    }

    @GET
    @Path("proforma/{id}")
    public Response proforma(@PathParam("id") String id) {
        return ouvrir(u -> editions.proforma(u, id));
    }

    @GET
    @Path("proforma-facture/{id}")
    public Response proformaFacture(@PathParam("id") String id) {
        return ouvrir(u -> editions.proformaFacture(u, id));
    }

    @GET
    @Path("avoirs")
    public Response avoirs(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("hStart") String hStart, @QueryParam("hEnd") String hEnd, @QueryParam("query") String query,
            @QueryParam("typeVenteId") String typeVenteId, @QueryParam("caissierId") String caissierId,
            @QueryParam("statutAvoir") String statutAvoir) {
        return ouvrir(u -> {
            SalesStatsParams p = new SalesStatsParams();
            p.setCanCancel(Droits.a(requete, Constant.P_BT_ANNULER_VENTE));
            p.setModification(Droits.a(requete, Constant.P_BT_MODIFICATION_DE_VENTE));
            p.setShowAll(Droits.a(requete, Constant.SHOW_VENTE));
            p.setShowAllActivities(Droits.a(requete, Constant.P_SHOW_ALL_ACTIVITY));
            p.setQuery(query);
            p.setTypeVenteId(typeVenteId);
            p.setStatut(Constant.STATUT_IS_CLOSED);
            p.setAll(true);
            p.setUserId(u);
            p.setDtStart(date(dtStart));
            p.setDtEnd(date(dtEnd));
            p.sethStart(heure(hStart, LocalTime.MIN));
            p.sethEnd(heure(hEnd, LocalTime.of(23, 59)));
            p.setOnlyAvoir(true);
            p.setSansBon(false);
            p.setAvoirStatut(statutAvoir);
            p.setCaissierId(caissierId);
            return editions.avoirs(u, p);
        });
    }

    @GET
    @Path("caisse")
    public Response caisse(@QueryParam("user") String userId, @QueryParam("reglement") String reglement,
            @QueryParam("startDate") String startDate, @QueryParam("endDate") String endDate,
            @QueryParam("startH") String startH, @QueryParam("endH") String endH) {
        return ouvrir(u -> {
            CaisseParamsDTO p = new CaisseParamsDTO();
            p.setEmplacementId(u.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            if (StringUtils.isNotEmpty(startDate)) {
                p.setStartDate(date(startDate));
            }
            if (StringUtils.isNotEmpty(endDate)) {
                p.setEnd(date(endDate));
            }
            if (StringUtils.isNotEmpty(startH)) {
                p.setStartHour(heure(startH, LocalTime.MIN));
            }
            if (StringUtils.isNotEmpty(endH)) {
                p.setStartEnd(heure(endH, LocalTime.of(23, 59)));
            }
            if (StringUtils.isNotEmpty(reglement)) {
                p.setTypeReglementId(reglement);
            }
            if (StringUtils.isNotEmpty(userId)) {
                p.setUtilisateurId(userId);
            }
            p.setFindClient(true);
            return editions.caisse(u, p);
        });
    }

    @GET
    @Path("bordereaux")
    public Response bordereaux(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("query") String query, @QueryParam("tiersPayantId") String tiersPayantId,
            @QueryParam("groupeId") String groupeId, @QueryParam("typeTp") String typeTp,
            @QueryParam("parGroupe") boolean parGroupe) {
        return ouvrir(u -> editions.bordereaux(u, query, dtStart, dtEnd, tiersPayantId, groupeId, typeTp, parGroupe));
    }

    @GET
    @Path("invendus")
    public Response invendus(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("codeFamile") String famille, @QueryParam("codeRayon") String rayon,
            @QueryParam("codeGrossiste") String grossiste, @QueryParam("query") String query,
            @QueryParam("stock") String stock, @DefaultValue("ALL") @QueryParam("stockFiltre") String stockFiltre,
            @QueryParam("nombreMois") String nombreMois) {
        return ouvrir(u -> editions.invendus(u, entier(nombreMois), dtStart, dtEnd, famille, query, rayon, grossiste,
                entier(stock), filtre(stockFiltre)));
    }

    private static MargeEnum filtre(String v) {
        try {
            return MargeEnum.valueOf(v);
        } catch (RuntimeException e) {
            return MargeEnum.ALL;
        }
    }

    @GET
    @Path("perimes")
    public Response perimes(@QueryParam("dtStart") String dtStart, @QueryParam("dtEnd") String dtEnd,
            @QueryParam("codeFamile") String famille, @QueryParam("codeRayon") String rayon,
            @QueryParam("codeGrossiste") String grossiste, @QueryParam("query") String query,
            @QueryParam("groupby") String groupe) {
        Integer g = StringUtils.defaultString(groupe).matches("[0-2]") ? Integer.valueOf(groupe) : null;
        return ouvrir(u -> editions.perimes(u, query, dtStart, dtEnd, famille, rayon, grossiste, g));
    }

    @GET
    @Path("articles")
    public Response articles(@QueryParam("str_TYPE_TRANSACTION") String type, @QueryParam("lg_DCI_ID") String dci,
            @QueryParam("search_value") String recherche, @QueryParam("stock_operator") String operateur,
            @QueryParam("stock_value") String valeur, @QueryParam("lg_ZONE_GEO_ID") String zones,
            @QueryParam("lg_CODE_TVA_ID") String tva, @QueryParam("titre_filtre") String titre) {
        return ouvrir(u -> editions.articles(u, type, dci, recherche, operateur, valeur, zones, tva, titre));
    }

    @GET
    @Path("clients")
    public Response clients(@QueryParam("search_value") String recherche,
            @QueryParam("lg_TYPE_CLIENT_ID") String typeId, @QueryParam("str_STATUT") String statut) {
        return ouvrir(u -> editions.clients(u, recherche, typeId, statut));
    }

    @GET
    @Path("tiers-payants")
    public Response tiersPayants(@QueryParam("search_value") String recherche,
            @QueryParam("lg_TIERS_PAYANT_ID") String id, @QueryParam("lg_TYPE_TIERS_PAYANT_ID") String typeId,
            @QueryParam("str_STATUT") String statut) {
        return ouvrir(u -> editions.tiersPayants(u, recherche, id, typeId, statut));
    }

    @GET
    @Path("inventaire")
    public Response inventaire(@QueryParam("lg_INVENTAIRE_ID") String id, @QueryParam("str_NAME_FILE") String edition,
            @QueryParam("showStock") String showStock, @QueryParam("P_ALERTE") String alerte,
            @QueryParam("P_ZONE_ID") String zone, @QueryParam("P_FAMILLEARTICLE_ID") String famille,
            @QueryParam("P_GROSSISTE_ID") String grossiste, @QueryParam("lg_USER_ID") String auteur) {
        TypeInventaire t = "final".equalsIgnoreCase(edition) ? TypeInventaire.FINAL
                : "alerte".equalsIgnoreCase(edition) ? TypeInventaire.ALERTE : TypeInventaire.COMPTAGE;
        return ouvrir(
                u -> editions.inventaire(u, id, t, stock(showStock), entier(alerte), zone, famille, grossiste, auteur));
    }

    @GET
    @Path("inventaire-filtre")
    public Response inventaireFiltre(@QueryParam("lg_INVENTAIRE_ID") String id, @QueryParam("str_TYPE") String type,
            @QueryParam("search_value") String recherche, @QueryParam("showStock") String showStock,
            @QueryParam("lg_ZONE_GEO_ID") String zone, @QueryParam("lg_FAMILLEARTICLE_ID") String famille,
            @QueryParam("lg_GROSSISTE_ID") String grossiste, @QueryParam("lg_USER_ID") String auteur) {
        return ouvrir(u -> editions.inventaireFiltre(u, id, type, recherche, stock(showStock), zone, famille, grossiste,
                auteur));
    }
}
