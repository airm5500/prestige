package rest;

import dal.TUser;
import java.time.LocalDate;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.impl.DuplicatasService;
import util.Constant;

/**
 * Suite du plan du 27/12, point 9 : bouton « Réimpressions » de « Ventes terminées ». Droit P_CONTROLE_DUPLICATAS,
 * verifie ici et non a l'ecran seulement.
 */
@Path("v1/duplicatas")
@Produces("application/json")
public class DuplicatasRessource {

    static final String P_CONTROLE = "P_CONTROLE_DUPLICATAS";
    static final int PERIODE_MAX = 366;

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private DuplicatasService service;
    @EJB
    private rest.report.ReportUtil reportUtil;

    private static Response json(JSONObject o) {
        return Response.ok(o.toString()).build();
    }

    private static Response refus(String motif) {
        return json(new JSONObject().put("success", false).put("msg", motif));
    }

    /** L'ecran affiche le bouton seulement a qui a le droit. */
    @GET
    @Path("droit")
    public Response droit() {
        return json(new JSONObject().put("success", true).put("autorise",
                Droits.utilisateur(servletRequest) != null && Droits.a(servletRequest, P_CONTROLE)));
    }

    /** Motif du refus d'une periode, null si elle est bonne. */
    static String controlerPeriode(String du, String au) {
        try {
            LocalDate d = LocalDate.parse(du), a = LocalDate.parse(au);
            if (a.isBefore(d)) {
                return "La date de fin précède la date de début.";
            }
            return java.time.temporal.ChronoUnit.DAYS.between(d, a) >= PERIODE_MAX
                    ? "La période est limitée à " + PERIODE_MAX + " jours." : null;
        } catch (RuntimeException e) {
            return "Période invalide.";
        }
    }

    private String refusDemande(String du, String au) {
        if (Droits.utilisateur(servletRequest) == null) {
            return Constant.DECONNECTED_MESSAGE;
        }
        return Droits.a(servletRequest, P_CONTROLE) ? controlerPeriode(du, au)
                : "Vous n'avez pas le droit de contrôler les réimpressions.";
    }

    private String emplacement() {
        TUser u = Droits.utilisateur(servletRequest);
        return u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
    }

    private static String auteur(String userId, boolean tous) {
        return tous ? null : StringUtils.defaultString(userId);
    }

    /** {@code userId} absent : tous les utilisateurs. */
    @GET
    @Path("utilisateurs")
    public Response utilisateurs(@QueryParam("du") String du, @QueryParam("au") String au,
            @QueryParam("userId") String userId) {
        String motif = refusDemande(du, au);
        return motif != null ? refus(motif)
                : json(new JSONObject().put("success", true).put("debutSuivi", service.debutSuivi()).put("data",
                        service.utilisateurs(LocalDate.parse(du), LocalDate.parse(au), emplacement(), userId)));
    }

    /** {@code tous=true} : toutes les ventes ; sinon celles de {@code userId} (vide : auteur inconnu). */
    @GET
    @Path("ventes")
    public Response ventes(@QueryParam("du") String du, @QueryParam("au") String au,
            @QueryParam("userId") String userId, @QueryParam("tous") boolean tous) {
        String motif = refusDemande(du, au);
        return motif != null ? refus(motif) : json(new JSONObject().put("success", true).put("data",
                service.ventes(LocalDate.parse(du), LocalDate.parse(au), emplacement(), auteur(userId, tous))));
    }

    /* demande du 28/12, point 2 : la liste s'imprime et s'exporte, avec les filtres de l'ecran */

    private static String fr(String iso) {
        return LocalDate.parse(iso).format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"));
    }

    static String periodeLisible(String du, String au) {
        return du.equals(au) ? "Journée du " + fr(du) : "Période du " + fr(du) + " au " + fr(au);
    }

    private static String milliers(long v) {
        return String.format(java.util.Locale.US, "%,d", v).replace(',', ' ');
    }

    /** Minutes -> « 3 min », « 2 h 05 », « 4 j », comme a l'ecran ; inconnu : vide. */
    static String delai(long minutes) {
        if (minutes < 0) {
            return "";
        }
        if (minutes < 60) {
            return minutes + " min";
        }
        return minutes < 1440 ? String.format("%d h %02d", minutes / 60, minutes % 60) : minutes / 1440 + " j";
    }

    private static String nomDuFiltre(org.json.JSONArray utilisateurs, boolean tous) {
        return tous ? "Tous les utilisateurs" : "Utilisateur : "
                + (utilisateurs.length() == 0 ? "aucune réimpression" : utilisateurs.getJSONObject(0).get("nom"));
    }

    static long somme(org.json.JSONArray lignes, String champ) {
        long t = 0;
        for (int i = 0; i < lignes.length(); i++) {
            t += lignes.getJSONObject(i).optLong(champ);
        }
        return t;
    }

    @GET
    @Path("pdf")
    @Produces("application/pdf")
    public Response pdf(@QueryParam("du") String du, @QueryParam("au") String au, @QueryParam("userId") String userId,
            @QueryParam("tous") boolean tous) {
        String motif = refusDemande(du, au);
        if (motif != null) {
            return Response.status(403).entity(motif).type("text/plain;charset=UTF-8").build();
        }
        TUser u = Droits.utilisateur(servletRequest);
        LocalDate d = LocalDate.parse(du), a = LocalDate.parse(au);
        org.json.JSONArray parUtilisateur = service.utilisateurs(d, a, emplacement(), auteur(userId, tous));
        org.json.JSONArray ventes = service.ventes(d, a, emplacement(), auteur(userId, tous));
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        Object officine = reportUtil.officineData(u).get("P_H_INSTITUTION");
        e.officine = officine == null ? "" : officine.toString();
        e.titre = "RÉIMPRESSIONS DE TICKETS";
        e.sousTitre = periodeLisible(du, au) + " · " + nomDuFiltre(parUtilisateur, tous) + " · "
                + milliers(somme(ventes, "fois")) + " réimpression(s)";
        e.imprimePar = (StringUtils.defaultString(u.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(u.getStrLASTNAME())).trim();
        rest.report.pdf.TableauPdf.Section s1 = new rest.report.pdf.TableauPdf.Section();
        s1.titre = "Par utilisateur";
        s1.entetes = new String[] { "Utilisateur", "Réimpressions", "Tickets d'origine", "Part réimprimée", "Ventes",
                "dont 2 fois ou plus", "Montant des ventes" };
        s1.largeurs = new float[] { 30f, 12f, 12f, 12f, 10f, 12f, 14f };
        s1.droite = new boolean[] { false, true, true, true, true, true, true };
        s1.lignes = new java.util.ArrayList<>();
        for (int i = 0; i < parUtilisateur.length(); i++) {
            JSONObject o = parUtilisateur.getJSONObject(i);
            s1.lignes.add(new String[] { o.optString("nom"), milliers(o.getLong("reimpressions")),
                    milliers(o.getLong("originaux")), String.valueOf(o.getDouble("part")).replace('.', ',') + " %",
                    milliers(o.getLong("ventes")), milliers(o.getLong("ventesRepetees")),
                    milliers(o.getLong("montant")) });
        }
        s1.lignes.add(new String[] { "TOTAL", milliers(somme(parUtilisateur, "reimpressions")),
                milliers(somme(parUtilisateur, "originaux")), "", milliers(somme(parUtilisateur, "ventes")),
                milliers(somme(parUtilisateur, "ventesRepetees")), milliers(somme(parUtilisateur, "montant")) });
        rest.report.pdf.TableauPdf.Section s2 = new rest.report.pdf.TableauPdf.Section();
        s2.titre = "Ventes réimprimées";
        s2.entetes = new String[] { "Vente", "Vendue le", "Montant", "Caissier de la vente", "Réimprimé par", "Fois",
                "Dernière réimpression", "Après la vente" };
        s2.largeurs = new float[] { 13f, 13f, 10f, 20f, 20f, 6f, 13f, 9f };
        s2.droite = new boolean[] { false, false, true, false, false, true, false, true };
        s2.lignes = new java.util.ArrayList<>();
        for (int i = 0; i < ventes.length(); i++) {
            JSONObject o = ventes.getJSONObject(i);
            s2.lignes.add(new String[] { o.optString("reference") + (o.optBoolean("annulee") ? " (annulée)" : ""),
                    o.optString("dateVente"), milliers(o.getLong("montant")), o.optString("caissier"),
                    o.optString("reimprimePar"), milliers(o.getLong("fois")), o.optString("derniere"),
                    delai(o.getLong("delai")) });
        }
        s2.lignes.add(new String[] { "TOTAL", "", "", "", "", milliers(somme(ventes, "fois")), "", "" });
        return Response
                .ok(rest.report.pdf.TableauPdf.genererSections(e, java.util.Arrays.asList(s1, s2)), "application/pdf")
                .header("Content-Disposition", "inline; filename=reimpressions_" + du + "_" + au + ".pdf").build();
    }

    @GET
    @Path("excel")
    @Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    public Response excel(@QueryParam("du") String du, @QueryParam("au") String au, @QueryParam("userId") String userId,
            @QueryParam("tous") boolean tous) throws java.io.IOException {
        String motif = refusDemande(du, au);
        if (motif != null) {
            return Response.status(403).entity(motif).type("text/plain;charset=UTF-8").build();
        }
        LocalDate d = LocalDate.parse(du), a = LocalDate.parse(au);
        org.json.JSONArray ventes = service.ventes(d, a, emplacement(), auteur(userId, tous));
        java.util.List<JSONObject> lignes = new java.util.ArrayList<>();
        for (int i = 0; i < ventes.length(); i++) {
            lignes.add(ventes.getJSONObject(i));
        }
        String filtre = tous ? nomDuFiltre(null, true)
                : nomDuFiltre(service.utilisateurs(d, a, emplacement(), auteur(userId, false)), false);
        byte[] contenu = new rest.report.excel.ClasseurExcel<JSONObject>("Réimpressions")
                .titre("RÉIMPRESSIONS DE TICKETS").critere(periodeLisible(du, au)).critere(filtre)
                .critere("Réimpressions : " + somme(ventes, "fois")).texte("Vente", o -> o.optString("reference"))
                .texte("Vendue le", o -> o.optString("dateVente")).nombre("Montant", o -> o.optLong("montant"))
                .texte("Caissier de la vente", o -> o.optString("caissier"))
                .texte("Réimprimé par", o -> o.optString("reimprimePar")).nombre("Fois", o -> o.optLong("fois"))
                .texte("Dernière réimpression", o -> o.optString("derniere"))
                .texte("Après la vente", o -> delai(o.optLong("delai")))
                .texte("Annulée", o -> o.optBoolean("annulee") ? "Oui" : "").construire(lignes);
        return Response.ok(contenu)
                .header("Content-Disposition", "attachment; filename=\"reimpressions_" + du + "_" + au + ".xlsx\"")
                .build();
    }
}
