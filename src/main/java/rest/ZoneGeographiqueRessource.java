package rest;

import dal.TUser;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.FormParam;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONObject;
import rest.service.ZoneGeographiqueService;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 * Gestion des emplacements (zones geographiques) en REST : liste, creation, modification, prise en compte comptage et
 * desactivation/reactivation (unitaire ou en masse). Remplace les JSP webservices/configmanagement/zonegeographique
 * (formats JSON identiques). Le chemin v1/zones-geographiques est distinct de v1/emplacements/pdf (ErpRessource).
 */
@Path("v1/zones-geographiques")
@Produces("application/json")
@Consumes("application/json")
public class ZoneGeographiqueRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private ZoneGeographiqueService zoneGeographiqueService;

    private TUser currentUser() {
        return (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
    }

    private Response deconnecte() {
        return Response.ok().entity(new JSONObject().put("success", commonparameter.PROCESS_FAILED)
                .put("errors", Constant.DECONNECTED_MESSAGE).put("total", 0).toString()).build();
    }

    @GET
    public Response list(@QueryParam("search_value") String searchValue, @QueryParam("query") String query,
            @DefaultValue("true") @QueryParam("actifs") boolean actifs,
            @DefaultValue("0") @QueryParam("start") int start, @DefaultValue("20") @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        String search = (searchValue != null && !searchValue.isEmpty()) ? searchValue : query;
        return Response.ok().entity(zoneGeographiqueService.list(user, search, actifs, start, limit).toString())
                .build();
    }

    /** Produits d'un emplacement (retours du 12/09, point 3 : remplace ws_productbyzone.jsp). */
    @GET
    @Path("produits")
    public Response produits(@QueryParam("zoneID") String zoneId, @QueryParam("search_value") String searchValue,
            @QueryParam("query") String query, @DefaultValue("0") @QueryParam("start") int start,
            @DefaultValue("15") @QueryParam("limit") int limit) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        String recherche = (searchValue != null && !searchValue.isEmpty()) ? searchValue : query;
        return Response.ok()
                .entity(zoneGeographiqueService.produitsDeLaZone(user, zoneId, recherche, start, limit).toString())
                .build();
    }

    /**
     * Demande du 12/12 (ferke) : export des produits d'un emplacement, une ligne par produit, en CSV (point-virgule,
     * UTF-8 avec BOM, lisible par Excel) ou en classeur Excel (.xlsx). Colonnes reprises telles quelles par l'import de
     * la mise en place de la reserve (identifiant ou CIP, stock).
     */
    @GET
    @Path("produits/export")
    @Produces({ "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/json" })
    public Response exporterProduits(@QueryParam("zoneID") String zoneId,
            @DefaultValue("csv") @QueryParam("format") String format) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        java.util.List<Object[]> lignes = zoneGeographiqueService.produitsPourExport(user, zoneId);
        String code = lignes.isEmpty() ? "vide" : String.valueOf(lignes.get(0)[3]);
        String nom = "produits-emplacement-" + code.replaceAll("[^A-Za-z0-9_-]+", "_");
        if ("xlsx".equalsIgnoreCase(format)) {
            rest.report.excel.ClasseurExcel<Object[]> classeur = new rest.report.excel.ClasseurExcel<Object[]>(
                    "Produits").titre(
                            "PRODUITS DE L'EMPLACEMENT " + (lignes.isEmpty() ? "" : String.valueOf(lignes.get(0)[4])))
                            .texte("ID", l -> l[0]).texte("CIP", l -> l[1]).texte("Désignation", l -> l[2])
                            .texte("Code emplacement", l -> l[3]).texte("Emplacement", l -> l[4])
                            .nombre("Stock rayon", l -> nombre(l[5])).nombre("Stock réserve", l -> nombre(l[6]))
                            .nombre("Prix de vente", l -> nombre(l[7]));
            try {
                return Response.ok(classeur.construire(lignes))
                        .type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                        .header("Content-Disposition", "attachment; filename=\"" + nom + ".xlsx\"").build();
            } catch (java.io.IOException e) {
                return Response.serverError().build();
            }
        }
        StringBuilder csv = new StringBuilder("\uFEFFID;CIP;Désignation;Code emplacement;Emplacement;Stock rayon;"
                + "Stock réserve;Prix de vente\r\n");
        for (Object[] l : lignes) {
            csv.append(champ(l[0])).append(';').append(champ(l[1])).append(';').append(champ(l[2])).append(';')
                    .append(champ(l[3])).append(';').append(champ(l[4])).append(';').append(nombre(l[5])).append(';')
                    .append(nombre(l[6])).append(';').append(nombre(l[7])).append("\r\n");
        }
        return Response.ok(csv.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8))
                .type("text/csv; charset=UTF-8")
                .header("Content-Disposition", "attachment; filename=\"" + nom + ".csv\"").build();
    }

    private static long nombre(Object o) {
        return o instanceof Number ? ((Number) o).longValue() : 0L;
    }

    /** Champ CSV : entre guillemets s'il contient un separateur, un guillemet ou un saut de ligne. */
    private static String champ(Object o) {
        String v = o == null ? "" : String.valueOf(o);
        if (v.indexOf(';') >= 0 || v.indexOf('"') >= 0 || v.indexOf('\n') >= 0 || v.indexOf('\r') >= 0) {
            return '"' + v.replace("\"", "\"\"") + '"';
        }
        return v;
    }

    /** Basculement de produits vers un emplacement (remplace ws_update.jsp) ; memes parametres que l'ancien appel. */
    @POST
    @Path("basculer")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response basculer(@FormParam("zoneID") String zoneDestinationId, @FormParam("zoneIDO") String zoneOrigineId,
            @FormParam("MODE_SELECTION") String mode, @FormParam("search_value") String searchValue,
            @FormParam("uncheckedList") String decoches, @FormParam("recordsToSend") String produits) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(zoneGeographiqueService.basculer(user, zoneDestinationId, zoneOrigineId, mode,
                listeJson(produits), listeJson(decoches), searchValue).toString()).build();
    }

    private static java.util.List<String> listeJson(String tableau) {
        java.util.List<String> liste = new java.util.ArrayList<>();
        try {
            org.json.JSONArray a = tableau == null || tableau.trim().isEmpty() ? new org.json.JSONArray()
                    : new org.json.JSONArray(tableau);
            for (int i = 0; i < a.length(); i++) {
                String v = a.optString(i, "");
                if (!v.isEmpty()) {
                    liste.add(v);
                }
            }
        } catch (RuntimeException e) {
            // tableau illisible : rien a basculer
        }
        return liste;
    }

    @POST
    @Path("create")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response create(@FormParam("str_CODE") String code, @FormParam("str_LIBELLEE") String libelle) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(zoneGeographiqueService.create(user, code, libelle).toString()).build();
    }

    @POST
    @Path("update")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response update(@FormParam("lg_ZONE_GEO_ID") String zoneId, @FormParam("str_CODE") String code,
            @FormParam("str_LIBELLEE") String libelle) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(zoneGeographiqueService.update(user, zoneId, code, libelle).toString()).build();
    }

    @POST
    @Path("update-count")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response updateCount(@FormParam("lg_ZONE_GEO_ID") String zoneId,
            @FormParam("bool_ACCOUNT") boolean boolAccount) {
        if (currentUser() == null) {
            return deconnecte();
        }
        return Response.ok().entity(zoneGeographiqueService.updateCount(zoneId, boolAccount).toString()).build();
    }

    @POST
    @Path("toggle-statut")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response toggleStatut(@FormParam("lg_ZONE_GEO_ID") String zoneId, @FormParam("actif") boolean actif) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(zoneGeographiqueService.toggleStatus(user, zoneId, actif).toString()).build();
    }

    @POST
    @Path("toggle-statut-masse")
    @Consumes(MediaType.APPLICATION_FORM_URLENCODED)
    public Response toggleStatutMasse(@FormParam("lg_ZONE_GEO_IDS") String zoneIds, @FormParam("actif") boolean actif) {
        TUser user = currentUser();
        if (user == null) {
            return deconnecte();
        }
        return Response.ok().entity(zoneGeographiqueService.toggleStatusMasse(user, zoneIds, actif).toString()).build();
    }
}
