/*
 * Click nbfs://nbhost/SystemFileSystem/Templates/Licenses/license-default.txt to change this license
 * Click nbfs://nbhost/SystemFileSystem/Templates/Classes/Class.java to edit this template
 */
package rest;

import dal.TUser;
import toolkits.parameters.commonparameter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.POST;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.report.excel.ClasseurExcel;
import util.Constant;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;

import rest.service.LotService;

/**
 *
 * @author Hermann N'ZI
 */

@Path("v1/lot")
@Produces("application/json")
@Consumes("application/json")
public class LotRessource {

    @EJB
    private LotService lotService;

    @EJB
    private rest.service.ReserveService reserveService;

    @Inject
    private HttpServletRequest servletRequest;

    private TUser utilisateur() {
        return (TUser) servletRequest.getSession().getAttribute(commonparameter.AIRTIME_USER);
    }

    /** Demande du 29/11 : colonnes de l'export, dans l'ordre de la grille (sans l'identifiant technique). */
    static final String[] COLONNES_EXPORT = { "Code CIP", "Etiquette", "Libellé", "Numero BL", "Num.Lot", "Grossiste",
            "Qté", "Qté Gratuite", "Date Entrée", "Date Péremption" };

    /** Une ligne de l'export : les valeurs de la grille pour un lot, dans l'ordre de COLONNES_EXPORT. */
    static String[] ligneExport(JSONObject l) {
        return new String[] { l.optString("CIP"), l.optString("ETIQUETTE"), l.optString("LIBELLE"),
                l.optString("REFBL"), l.optString("NUMLOT"), l.optString("GROSSISTE"),
                String.valueOf(l.optInt("NUMBER")), String.valueOf(l.optInt("NUMBERGT")), l.optString("DATESORTIE"),
                l.optString("DATEPEREMPTION") };
    }

    /** Libelle des filtres du resultat (titre de l'export, description de l'inventaire). */
    static String libelleFiltre(String dtStart, String dtEnd, String searchValue, String origine) {
        DateTimeFormatter f = DateTimeFormatter.ofPattern("dd/MM/yyyy");
        String du = StringUtils.isBlank(dtStart) ? LocalDate.now().format(f) : LocalDate.parse(dtStart).format(f);
        String au = StringUtils.isBlank(dtEnd) ? LocalDate.now().format(f) : LocalDate.parse(dtEnd).format(f);
        StringBuilder b = new StringBuilder("lots entrés du ").append(du).append(" au ").append(au);
        String o = StringUtils.trimToEmpty(origine).toUpperCase();
        if ("BL".equals(o)) {
            b.append(", origine BL");
        } else if ("MANUEL".equals(o)) {
            b.append(", saisie manuelle fiche article");
        }
        if (StringUtils.isNotBlank(searchValue)) {
            b.append(", « ").append(searchValue.trim()).append(" »");
        }
        return b.toString();
    }

    /**
     * Demande du 29/11 : export de TOUTES les lignes du resultat (pas seulement la page), au format CSV (separateur « ;
     * », lisible par Excel) ou Excel (.xlsx). Memes filtres que la grille.
     */
    @GET
    @Path("listlot/export")
    @Produces({ "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
    public Response exporter(@DefaultValue("csv") @QueryParam("format") String format,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "origine") String origine)
            throws IOException {
        if (utilisateur() == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        JSONArray lignes = lotService.lotsDuResultat(dtStart, dtEnd, searchValue, origine);
        List<JSONObject> liste = new ArrayList<>();
        for (int i = 0; i < lignes.length(); i++) {
            liste.add(lignes.getJSONObject(i));
        }
        String nom = "liste_lots_" + LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd_HHmm"));
        String titre = "Liste des lots : " + libelleFiltre(dtStart, dtEnd, searchValue, origine);
        if ("excel".equalsIgnoreCase(StringUtils.trimToEmpty(format))) {
            ClasseurExcel<JSONObject> c = new ClasseurExcel<JSONObject>("Liste des lots").titre("LISTE DES LOTS")
                    .critere("Filtre", libelleFiltre(dtStart, dtEnd, searchValue, origine));
            for (int k = 0; k < COLONNES_EXPORT.length; k++) {
                final int rang = k;
                if (k == 6 || k == 7) {
                    c.nombre(COLONNES_EXPORT[k], l -> Integer.valueOf(ligneExport(l)[rang]));
                } else {
                    c.texte(COLONNES_EXPORT[k], l -> ligneExport(l)[rang]);
                }
            }
            return Response.ok(c.construire(liste), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                    .header("content-disposition", "attachment; filename=" + nom + ".xlsx").build();
        }
        StringBuilder csv = new StringBuilder("﻿");
        csv.append(enCsv(new String[] { titre })).append("\r\n").append(enCsv(COLONNES_EXPORT)).append("\r\n");
        for (JSONObject l : liste) {
            csv.append(enCsv(ligneExport(l))).append("\r\n");
        }
        return Response.ok(csv.toString().getBytes(StandardCharsets.UTF_8), "text/csv; charset=UTF-8")
                .header("content-disposition", "attachment; filename=" + nom + ".csv").build();
    }

    /** Une ligne CSV, separateur « ; » ; guillemets doubles autour des valeurs qui contiennent ; " ou un retour. */
    static String enCsv(String[] valeurs) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < valeurs.length; i++) {
            String v = valeurs[i] == null ? "" : valeurs[i];
            if (i > 0) {
                b.append(';');
            }
            b.append(v.matches("(?s).*[;\"\r\n].*") ? "\"" + v.replace("\"", "\"\"") + "\"" : v);
        }
        return b.toString();
    }

    /**
     * Demande du 29/11 : inventaire des produits de TOUS les lots du resultat (memes filtres que la grille, pas
     * seulement la page). Un produit present dans plusieurs lots n'y figure qu'une fois.
     */
    @POST
    @Path("listlot/inventaire")
    public Response inventaire(@QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "origine") String origine) {
        TUser u = utilisateur();
        if (u == null) {
            return Response
                    .ok(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                    .build();
        }
        Set<String> ids = produits(lotService.lotsDuResultat(dtStart, dtEnd, searchValue, origine));
        if (ids.isEmpty()) {
            return Response.ok(new JSONObject().put("success", false).put("count", 0)
                    .put("msg", "Aucun lot dans le résultat.").toString()).build();
        }
        /* t_inventaire.str_DESCRIPTION : 200 caracteres au plus */
        return Response
                .ok(reserveService
                        .createInventaireFromSelection(u, ids,
                                StringUtils.left("Inventaire issu de la liste des lots : "
                                        + libelleFiltre(dtStart, dtEnd, searchValue, origine), 200))
                        .toString())
                .build();
    }

    /** Les produits des lots, sans doublon, dans l'ordre des lots. */
    static Set<String> produits(JSONArray lots) {
        Set<String> ids = new LinkedHashSet<>();
        for (int i = 0; lots != null && i < lots.length(); i++) {
            String id = lots.getJSONObject(i).optString("lg_FAMILLE_ID");
            if (StringUtils.isNotBlank(id)) {
                ids.add(id);
            }
        }
        return ids;
    }

    @GET
    @Path("listlot")
    // methode avec parametre
    public Response getAllLots(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "search_value") String searchValue, @QueryParam(value = "origine") String origine) {

        return Response.ok()
                .entity(lotService.getAllLots(dtStart, dtEnd, searchValue, origine, start, limit).toString()).build();
    }

    /** Suppression d'un lot depuis l'ecran des lots / peremptions. */
    @DELETE
    @Path("{lotId}")
    public Response supprimerLot(@PathParam("lotId") String lotId) {
        return Response.ok().entity(lotService.supprimerLot(lotId).toString()).build();
    }

    @GET
    @Path("lots")
    // methode sans parametre
    public Response getAll() {

        return Response.ok().entity(lotService.getAllLots().toString()).build();
    }

}
