package rest;

import dal.TPrivilege;
import dal.TUser;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.PointageBLService;
import rest.service.impl.PrixVenteNonReporte;
import util.CommonUtils;
import util.Constant;

/**
 * Plan du 17/12, point 9 : menu « Prix de vente non reportés » (GESTION DES COMMANDES). Lignes de BL entrees en stock
 * dont le prix de vente differe de la fiche sans y avoir ete reporte (t_prix_vente_non_reporte, ecrite par
 * CommandeServiceImpl.cloturerBonLivraison), par jour d'entree ; liste, edition PDF et export CSV sur les memes
 * criteres.
 */
@Path("v1/prix-non-reportes")
@Produces("application/json")
public class PrixNonReportesRessource {

    static final String P_MENU = "P_SM_PRIX_NON_REPORTES";
    /** Periode maximale d'une lecture (jours). */
    static final int PERIODE_MAX = 366;
    private static final DateTimeFormatter JJ = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    @Inject
    private HttpServletRequest servletRequest;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private PointageBLService pointage;

    @SuppressWarnings("unchecked")
    private String refus() {
        HttpSession s = servletRequest.getSession(false);
        TUser u = s == null ? null : (TUser) s.getAttribute(Constant.AIRTIME_USER);
        if (u == null) {
            return Constant.DECONNECTED_MESSAGE;
        }
        if (!CommonUtils.hasAuthorityByName((List<TPrivilege>) s.getAttribute(Constant.USER_LIST_PRIVILEGE), P_MENU)) {
            return "Vous n'avez pas le droit de voir les prix de vente non reportés.";
        }
        return null;
    }

    private TUser utilisateur() {
        HttpSession s = servletRequest.getSession(false);
        return s == null ? null : (TUser) s.getAttribute(Constant.AIRTIME_USER);
    }

    /** Periode lue (du, au) ou message d'erreur. */
    static Object periode(String du, String au) {
        try {
            LocalDate d = LocalDate.parse(du), a = LocalDate.parse(au);
            if (a.isBefore(d)) {
                return "La date de fin précède la date de début.";
            }
            if (java.time.temporal.ChronoUnit.DAYS.between(d, a) >= PERIODE_MAX) {
                return "La période est limitée à " + PERIODE_MAX + " jours.";
            }
            return new LocalDate[] { d, a };
        } catch (RuntimeException e) {
            return "Période invalide.";
        }
    }

    /** Lignes de la periode (entree en stock), filtre facultatif sur le produit, le n° de BL ou le grossiste. */
    @SuppressWarnings("unchecked")
    private List<Object[]> lignes(LocalDate du, LocalDate au, String recherche) {
        StringBuilder sql = new StringBuilder("SELECT DATE_FORMAT(t.dt_entree, '%Y-%m-%d'),"
                + " DATE_FORMAT(t.dt_entree, '%d/%m/%Y %H:%i'), t.ref_bl, t.grossiste, t.cip, t.nom, t.prix_bl,"
                + " t.prix_fiche, t.motif, TRIM(CONCAT(COALESCE(u.str_FIRST_NAME, ''), ' ', COALESCE(u.str_LAST_NAME, '')))"
                + " FROM t_prix_vente_non_reporte t LEFT JOIN t_user u ON u.lg_USER_ID = t.user_id"
                + " WHERE t.dt_entree >= ?1 AND t.dt_entree < ?2");
        List<Object> params = new ArrayList<>();
        params.add(java.sql.Timestamp.valueOf(du.atStartOfDay()));
        params.add(java.sql.Timestamp.valueOf(au.plusDays(1).atStartOfDay()));
        TUser u = utilisateur();
        String empl = u == null || u.getLgEMPLACEMENTID() == null ? null : u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        if (empl != null) {
            params.add(empl);
            sql.append(" AND (t.emplacement_id = ?").append(params.size()).append(" OR t.emplacement_id IS NULL)");
        }
        if (StringUtils.isNotBlank(recherche)) {
            params.add(PointageBLService.motifNumero(recherche));
            String n = "?" + params.size();
            sql.append(" AND (t.cip LIKE ").append(n).append(" ESCAPE '\\\\' OR t.nom LIKE ").append(n)
                    .append(" ESCAPE '\\\\' OR t.ref_bl LIKE ").append(n).append(" ESCAPE '\\\\' OR t.grossiste LIKE ")
                    .append(n).append(" ESCAPE '\\\\')");
        }
        sql.append(" ORDER BY t.dt_entree, t.ref_bl, t.nom");
        javax.persistence.Query q = em.createNativeQuery(sql.toString());
        for (int i = 0; i < params.size(); i++) {
            q.setParameter(i + 1, params.get(i));
        }
        return q.getResultList();
    }

    private static int entier(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }

    @GET
    public Response liste(@QueryParam("du") String du, @QueryParam("au") String au, @QueryParam("query") String query) {
        String r = refus();
        if (r != null) {
            return Response.ok(new JSONObject().put("success", false).put("msg", r).toString()).build();
        }
        Object p = periode(du, au);
        if (p instanceof String) {
            return Response.ok(new JSONObject().put("success", false).put("msg", p).toString()).build();
        }
        LocalDate[] d = (LocalDate[]) p;
        JSONArray data = new JSONArray();
        Map<String, Integer> parMotif = new LinkedHashMap<>();
        for (Object[] x : lignes(d[0], d[1], query)) {
            int bl = entier(x[6]), fiche = entier(x[7]);
            String motif = String.valueOf(x[8]);
            parMotif.merge(motif, 1, Integer::sum);
            data.put(new JSONObject().put("jour", x[0]).put("date", x[1]).put("refBl", x[2]).put("grossiste", x[3])
                    .put("cip", x[4]).put("nom", x[5]).put("prixBl", bl).put("prixFiche", fiche)
                    .put("ecart", bl - fiche).put("motif", motif)
                    .put("libelleMotif", PrixVenteNonReporte.libelle(motif)).put("utilisateur", x[9]));
        }
        return Response.ok(new JSONObject().put("success", true).put("total", data.length()).put("data", data)
                .put("parMotif", new JSONObject(parMotif)).toString()).build();
    }

    private static String nombre(int v) {
        return String.format(java.util.Locale.FRANCE, "%,d", v).replace(' ', ' ').replace(' ', ' ');
    }

    @GET
    @Path("pdf")
    @Produces("application/pdf")
    public Response pdf(@QueryParam("du") String du, @QueryParam("au") String au, @QueryParam("query") String query) {
        String r = refus();
        if (r != null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        Object p = periode(du, au);
        if (p instanceof String) {
            return Response.status(Response.Status.BAD_REQUEST).entity(p).type("text/plain;charset=UTF-8").build();
        }
        LocalDate[] d = (LocalDate[]) p;
        Map<String, List<String[]>> parJour = new LinkedHashMap<>();
        int total = 0;
        for (Object[] x : lignes(d[0], d[1], query)) {
            int bl = entier(x[6]), fiche = entier(x[7]);
            parJour.computeIfAbsent(String.valueOf(x[0]), k -> new ArrayList<>())
                    .add(new String[] { String.valueOf(x[1]).substring(11), StringUtils.defaultString((String) x[2]),
                            StringUtils.defaultString((String) x[3]), StringUtils.defaultString((String) x[4]),
                            StringUtils.defaultString((String) x[5]), nombre(bl), nombre(fiche), nombre(bl - fiche),
                            PrixVenteNonReporte.libelle(String.valueOf(x[8])),
                            StringUtils.defaultString((String) x[9]) });
            total++;
        }
        List<rest.report.pdf.TableauPdf.Section> sections = new ArrayList<>();
        for (Map.Entry<String, List<String[]>> e : parJour.entrySet()) {
            rest.report.pdf.TableauPdf.Section s = new rest.report.pdf.TableauPdf.Section();
            s.titre = LocalDate.parse(e.getKey()).format(JJ) + " — " + e.getValue().size() + " ligne(s)";
            s.entetes = new String[] { "Heure", "N° BL", "Grossiste", "CIP", "Produit", "Prix BL", "Prix fiche",
                    "Écart", "Motif", "Par" };
            s.largeurs = new float[] { 5f, 10f, 11f, 9f, 24f, 7f, 7f, 6f, 11f, 10f };
            s.droite = new boolean[] { false, false, false, false, false, true, true, true, false, false };
            s.lignes = e.getValue();
            sections.add(s);
        }
        rest.report.pdf.TableauPdf.Edition ed = new rest.report.pdf.TableauPdf.Edition();
        ed.officine = pointage.officine();
        ed.titre = "PRIX DE VENTE NON REPORTÉS À L'ENTRÉE EN STOCK";
        ed.sousTitre = "Du " + d[0].format(JJ) + " au " + d[1].format(JJ)
                + (StringUtils.isBlank(query) ? "" : " · recherche « " + query.trim() + " »") + " · " + total
                + " ligne(s)";
        TUser u = utilisateur();
        ed.imprimePar = u == null ? ""
                : (StringUtils.defaultString(u.getStrFIRSTNAME()) + " " + StringUtils.defaultString(u.getStrLASTNAME()))
                        .trim();
        return Response.ok(rest.report.pdf.TableauPdf.genererSections(ed, sections), "application/pdf")
                .header("Content-Disposition", "inline; filename=prix_non_reportes.pdf").build();
    }

    /**
     * Champ CSV (separateur « ; ») : entre guillemets s'il contient un separateur, un guillemet ou un saut de ligne.
     */
    static String champ(String v) {
        String s = v == null ? "" : v;
        return s.matches("(?s).*[;\"\\r\\n].*") ? "\"" + s.replace("\"", "\"\"") + "\"" : s;
    }

    @GET
    @Path("csv")
    @Produces("text/csv")
    public Response csv(@QueryParam("du") String du, @QueryParam("au") String au, @QueryParam("query") String query) {
        String r = refus();
        if (r != null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        Object p = periode(du, au);
        if (p instanceof String) {
            return Response.status(Response.Status.BAD_REQUEST).entity(p).type("text/plain;charset=UTF-8").build();
        }
        LocalDate[] d = (LocalDate[]) p;
        StringBuilder sb = new StringBuilder(
                "﻿Date;N° BL;Grossiste;CIP;Produit;Prix BL;Prix fiche;Écart;Motif;Par\r\n");
        for (Object[] x : lignes(d[0], d[1], query)) {
            int bl = entier(x[6]), fiche = entier(x[7]);
            sb.append(String.join(";", champ((String) x[1]), champ((String) x[2]), champ((String) x[3]),
                    champ((String) x[4]), champ((String) x[5]), String.valueOf(bl), String.valueOf(fiche),
                    String.valueOf(bl - fiche), champ(PrixVenteNonReporte.libelle(String.valueOf(x[8]))),
                    champ((String) x[9]))).append("\r\n");
        }
        return Response.ok(sb.toString().getBytes(StandardCharsets.UTF_8), "text/csv;charset=UTF-8")
                .header("Content-Disposition", "attachment; filename=prix_non_reportes_" + d[0] + "_" + d[1] + ".csv")
                .build();
    }
}
