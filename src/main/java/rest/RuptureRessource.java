/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest;

import commonTasks.dto.ArticleHeader;
import commonTasks.dto.GenererFactureDTO;
import dal.RuptureDetail;
import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TUser;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.PathParam;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.WebApplicationException;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import javax.ws.rs.core.StreamingOutput;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.OrderService;
import toolkits.parameters.commonparameter;
import util.Constant;

/**
 *
 * @author koben
 */
@Path("v1/rupture")
@Produces("application/json")
@Consumes("application/json")
public class RuptureRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    OrderService orderService;

    @GET
    public Response listeRuptures(@QueryParam(value = "start") int start, @QueryParam(value = "limit") int limit,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "query") String query, @QueryParam(value = "grossisteId") String grossisteId)
            throws JSONException {
        JSONObject json = orderService.listeRuptures(LocalDate.parse(dtStart), LocalDate.parse(dtEnd), query,
                grossisteId, start, limit);
        return Response.ok().entity(json.toString()).build();
    }

    /* plan du 27/12, point 8 : produits manquants chez un grossiste, notes a la main */
    @EJB
    private rest.service.impl.RuptureManuelleService ruptureManuelle;

    private TUser utilisateur() {
        HttpSession hs = servletRequest.getSession(false);
        return hs == null ? null : (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
    }

    @GET
    @Path("manuelle/proposition")
    public Response proposition(@QueryParam("produitId") String produitId) throws JSONException {
        TUser tu = utilisateur();
        return Response.ok(tu == null ? ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)
                : ruptureManuelle.proposition(tu, produitId).toString()).build();
    }

    @POST
    @Path("manuelle")
    public Response saisir(String corps) throws JSONException {
        TUser tu = utilisateur();
        if (tu == null) {
            return Response.ok(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject saisie;
        try {
            saisie = new JSONObject(StringUtils.defaultString(corps));
        } catch (JSONException e) {
            return Response.ok(new JSONObject().put("success", false).put("msg", "Saisie illisible.").toString())
                    .build();
        }
        return Response.ok(ruptureManuelle.enregistrer(tu, saisie).toString()).build();
    }

    /* demande du 28/12, point 4 : fenetre de saisie (listes a continuer, contenu) et impression d'une rupture */
    @GET
    @Path("manuelle/listes")
    public Response listesManuelles(@QueryParam("grossisteId") String grossisteId) throws JSONException {
        return Response.ok(utilisateur() == null ? ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)
                : ruptureManuelle.listes(grossisteId).toString()).build();
    }

    @GET
    @Path("{id}/contenu")
    public Response contenu(@PathParam("id") String id) throws JSONException {
        return Response.ok(utilisateur() == null ? ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)
                : ruptureManuelle.contenu(id).toString()).build();
    }

    @EJB
    private rest.report.ReportUtil reportUtil;

    private static String milliers(long v) {
        return String.format(java.util.Locale.US, "%,d", v).replace(',', ' ');
    }

    /** AAAA-MM-JJ en JJ/MM/AAAA ; une ancienne rupture peut ne pas avoir de date. */
    static String jourMoisAn(String iso) {
        String[] p = StringUtils.split(StringUtils.defaultString(iso), '-');
        return p.length == 3 ? p[2] + "/" + p[1] + "/" + p[0] : "(sans date)";
    }

    @GET
    @Path("{id}/pdf")
    @Produces("application/pdf")
    public Response pdf(@PathParam("id") String id) throws JSONException {
        TUser tu = utilisateur();
        JSONObject c = tu == null ? null : ruptureManuelle.contenu(id);
        if (c == null || !c.optBoolean("success")) {
            return Response.status(tu == null ? 401 : 404).type("text/plain;charset=UTF-8")
                    .entity(tu == null ? Constant.DECONNECTED_MESSAGE : c.optString("msg")).build();
        }
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        Object officine = reportUtil.officineData(tu).get("P_H_INSTITUTION");
        org.json.JSONArray l = c.getJSONArray("data");
        e.officine = officine == null ? "" : officine.toString();
        e.titre = "PRODUITS EN RUPTURE CHEZ " + c.optString("grossiste");
        e.sousTitre = "Liste " + c.optString("reference") + " du " + jourMoisAn(c.optString("date")) + " · "
                + l.length() + " produit(s)";
        e.imprimePar = (StringUtils.defaultString(tu.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(tu.getStrLASTNAME())).trim();
        e.entetes = new String[] { "CIP", "Désignation", "Quantité", "Prix d'achat", "Prix de vente", "Montant achat",
                "Commentaire" };
        e.largeurs = new float[] { 11f, 34f, 8f, 10f, 10f, 12f, 25f };
        e.droite = new boolean[] { false, false, true, true, true, true, false };
        List<String[]> lignes = new java.util.ArrayList<>();
        for (int i = 0; i < l.length(); i++) {
            JSONObject o = l.getJSONObject(i);
            lignes.add(new String[] { o.optString("cip"), o.optString("produit"), milliers(o.getLong("quantite")),
                    milliers(o.getLong("prixAchat")), milliers(o.getLong("prixVente")), milliers(o.getLong("montant")),
                    o.optString("commentaire") });
        }
        lignes.add(new String[] { "", "TOTAL", milliers(c.getLong("quantite")), "", "", milliers(c.getLong("montant")),
                "" });
        return Response.ok(rest.report.pdf.TableauPdf.generer(e, lignes), "application/pdf").header(
                "Content-Disposition",
                "inline; filename=rupture_" + c.optString("reference").replaceAll("[^A-Za-z0-9_-]", "_") + ".pdf")
                .build();
    }

    @DELETE
    @Path("manuelle/ligne/{id}")
    public Response retirerLigne(@PathParam("id") String id) throws JSONException {
        return Response.ok(utilisateur() == null ? ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)
                : ruptureManuelle.retirer(id).toString()).build();
    }

    @DELETE
    @Path("{id}")
    public Response removeRupture(@PathParam("id") String id) throws JSONException {
        JSONObject json = orderService.removeRupture(id);
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("csv")
    @Produces(MediaType.APPLICATION_OCTET_STREAM)
    public Response exportToCsv(@QueryParam("id") String orderId, @QueryParam("organismeId") String organismeId) {
        StreamingOutput output = (OutputStream out) -> {
            try {
                List<RuptureDetail> detailses = orderService.ruptureDetaisDtoByRupture(orderId);
                Writer writer = new OutputStreamWriter(out, "UTF-8");

                try (CSVPrinter printer = CSVFormat.EXCEL.withDelimiter(';').withHeader(ArticleHeader.class)
                        .print(writer)) {

                    detailses.forEach(f -> {
                        try {
                            TFamille famille = f.getProduit();
                            TFamilleGrossiste tfg = orderService.findOrCreateFamilleGrossisteByFamilleAndGrossiste(
                                    famille, orderService.findGrossiste(organismeId));
                            if (!StringUtils.isEmpty(famille.getIntEAN13()) && famille.getIntEAN13().length() == 13) {
                                printer.printRecord(famille.getIntEAN13(), f.getQty());
                            } else {
                                printer.printRecord(tfg.getStrCODEARTICLE(), f.getQty());
                            }

                        } catch (IOException ex) {

                        }
                    });

                }
            } catch (IOException ex) {
                throw new WebApplicationException("File Not Found !!");
            }
        };
        String filename = "rupture_liste_" + LocalDateTime.now().format(DateTimeFormatter.ofPattern("H_mm_ss"))
                + ".csv";
        return Response.ok(output, MediaType.APPLICATION_OCTET_STREAM)
                .header("content-disposition", "attachment; filename = " + filename).build();

    }

    @POST
    @Path("fusionner")
    public Response genererFactureTemporaire(GenererFactureDTO datas) throws JSONException {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        datas.setOperateur(tu);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject jsono = orderService.creerRupture(datas);
        return Response.ok().entity(jsono.toString()).build();
    }
}
