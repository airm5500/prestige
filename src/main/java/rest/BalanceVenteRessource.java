package rest;

import dal.TUser;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.HttpHeaders;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.BalanceService;
import rest.service.dto.BalanceParamsDTO;
import rest.service.utils.CacheEtats;
import toolkits.parameters.commonparameter;
import static toolkits.parameters.enumExtentionFiles.LOG;
import util.Constant;
import util.DateConverter;

/**
 *
 * @author koben
 */
@Path("v1/balance")
@Produces("application/json")
@Consumes("application/json")
public class BalanceVenteRessource {

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private BalanceService balanceService;
    @EJB
    private rest.service.impl.VersionsMoisService versionsMois;

    /**
     * Plan du 29/11, point 1 (« comme le menu pilotage ») : les sources des mois deja passes, reprises tant qu'aucune
     * de leurs ventes n'a change (journal des mois modifies, migration V7.6.48). Partage par tout le serveur.
     */
    static final rest.service.impl.MoisClos.Cache<rest.service.impl.SourceBalance> SOURCES_GARDEES = new rest.service.impl.MoisClos.Cache<>(
            20000);
    @EJB
    private rest.service.utils.ReportExcelExportService reportExcelExportService;
    @EJB
    private rest.report.ReportUtil reportUtil;

    @GET
    @Path("/balancesalecash")
    public Response balanceCaisse(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd,
            @DefaultValue("true") @QueryParam(value = "sansCoches") boolean sansCoches,
            @DefaultValue("false") @QueryParam(value = "avecUg") boolean avecUg) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        String emplacement = tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        /* garde pour l'impression (demande du 02/11) : le PDF reprend ces donnees au lieu de les recalculer */
        JSONObject json = CacheEtats.ecran(hs.getId(), ETAT_BALANCE,
                () -> balanceService.getBalanceVenteCaisseDataView(
                        BalanceParamsDTO.builder().dtStart(dtStart).dtEnd(dtEnd).emplacementId(emplacement)
                                .avecTva(true).sansCoches(sansCoches).avecUg(avecUg).build()),
                // menus par paire du 18/12 : la version du chiffre fait partie de la cle (l'edition reprend la sienne)
                emplacement, dtStart, dtEnd, String.valueOf(sansCoches), avecUg ? "ug" : "");
        return Response.ok().entity(json.toString()).build();
    }

    /**
     * Les privileges de l'ecran (retour des tests du 09/09) : l'ancienne presentation complete est conservee dans un
     * onglet cache, visible seulement avec P_BALANCE_ANCIENNE_PRESENTATION, pour depanner en cas de doute.
     */
    @GET
    @Path("/balancesalecash/privileges")
    public Response privileges() {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        dal.dataManager odm = new dal.dataManager();
        odm.initEntityManager();
        try {
            // Verification par requete SQL (comme le privilege du stock d'inventaire) : la lecture par les
            // collections de l'utilisateur de session, detache, ne voit pas ses roles.
            boolean ancienne = new bll.userManagement.privilege(odm, tu)
                    .isColonneStockMachineIsAuthorize(P_BALANCE_ANCIENNE);
            return Response.ok()
                    .entity(new JSONObject().put("success", true).put("anciennePresentation", ancienne).toString())
                    .build();
        } catch (Exception e) {
            java.util.logging.Logger.getLogger(BalanceVenteRessource.class.getName())
                    .log(java.util.logging.Level.WARNING, "privileges balance", e);
            return Response.ok()
                    .entity(new JSONObject().put("success", true).put("anciennePresentation", false).toString())
                    .build();
        } finally {
            odm.closeEntityManager();
        }
    }

    private static final String P_BALANCE_ANCIENNE = "P_BALANCE_ANCIENNE_PRESENTATION";
    private static final String ETAT_BALANCE = "balance-vente-caisse";

    /**
     * L'edition de la balance dans sa nouvelle presentation (retour des tests du 09/09) : les memes blocs que l'ecran,
     * sur son propre modele balance_vente_caisse.jrxml, en flux dans l'onglet ouvert par le clic.
     */
    @GET
    @Path("/balancesalecash/pdf")
    @Produces("application/pdf")
    public Response imprimerBalance(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd,
            @DefaultValue("true") @QueryParam(value = "sansCoches") boolean sansCoches,
            @DefaultValue("false") @QueryParam(value = "avecUg") boolean avecUg) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        String emplacement = tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        JSONObject vue = CacheEtats.edition(hs.getId(), ETAT_BALANCE,
                () -> balanceService.getBalanceVenteCaisseDataView(
                        BalanceParamsDTO.builder().dtStart(dtStart).dtEnd(dtEnd).emplacementId(emplacement)
                                .avecTva(true).sansCoches(sansCoches).avecUg(avecUg).build()),
                // menus par paire du 18/12 : la version du chiffre fait partie de la cle (l'edition reprend la sienne)
                emplacement, dtStart, dtEnd, String.valueOf(sansCoches), avecUg ? "ug" : "");
        boolean repris = CacheEtats.repris();
        java.util.Map<String, Object> parametres = reportUtil.officineData(tu);
        parametres.put("P_PERIODE",
                "Du " + dateLisible(dtStart) + " au " + dateLisible(dtEnd) + (sansCoches ? "" : " (tout compris)")
                // unites gratuites (20/12) : seule la position « comptees » le dit
                        + (avecUg ? " (UG comptées)" : ""));
        parametres.put("P_ENTETES", rest.service.impl.EditionBalance.entetes());
        parametres.putAll(rest.service.impl.EditionBalance.indicateurs(vue));
        String url = reportUtil.buildReport(parametres, "balance_vente_caisse",
                rest.service.impl.EditionBalance.lignes(vue));
        java.io.File fichier = reportUtil.editionEcrite(url)
                ? new java.io.File(reportUtil.getReportDirectory(url.substring(url.lastIndexOf('/') + 1))) : null;
        if (fichier == null || !fichier.exists()) {
            return Response.ok(
                    "<html><head><meta charset=\"UTF-8\"></head>"
                            + "<body style=\"font-family:Arial,sans-serif;padding:30px;\">"
                            + "<h3 style=\"color:#C00000;\">L'édition n'a pas pu être générée.</h3></body></html>",
                    "text/html;charset=UTF-8").build();
        }
        return Response.ok(fichier, "application/pdf").header(CacheEtats.ENTETE, repris ? "1" : "0")
                .header("Content-Disposition", "inline; filename=balance_vente_caisse_"
                        + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd_MM_yyyy_H_mm_ss")) + ".pdf")
                .build();
    }

    private static String dateLisible(String iso) {
        try {
            return java.time.LocalDate.parse(iso.trim())
                    .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        } catch (RuntimeException e) {
            return iso == null ? "" : iso;
        }
    }

    /**
     * L'analyse comparative de la balance vente / caisse sur plusieurs periodes.
     *
     * <p>
     * Chaque tranche est calculee par le MEME appel que l'onglet « Balance » : le service est simplement rappele une
     * fois par tranche, avec ses bornes. Recrire ici une requete agregeant toutes les periodes d'un coup serait plus
     * rapide, mais les deux onglets finiraient par repondre differemment sur la meme periode -- et rien ne le
     * signalerait.
     * </p>
     *
     * <p>
     * Une seule tranche ne fait pas une comparaison : l'ecran affiche alors les chiffres bruts. C'est a partir de deux
     * que les ecarts ont un sens.
     * </p>
     *
     * @param typePeriode
     *            TROIS_SEMAINES, TROIS_MOIS, SIX_MOIS, TROIS_ANS ou LIBRE
     */
    @GET
    @Path("/balancesalecash/analyse")
    public Response analyseBalance(@QueryParam(value = "typePeriode") String typePeriode,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @DefaultValue("true") @QueryParam(value = "sansCoches") boolean sansCoches) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        java.time.LocalDate debutLibre = dateOuNull(dtStart);
        java.time.LocalDate finLibre = dateOuNull(dtEnd);
        java.util.List<util.PeriodesCa.Tranche> tranches = util.PeriodesCa
                .tranches(util.PeriodesCa.Type.de(typePeriode), debutLibre, finLibre, java.time.LocalDate.now());
        String emplacement = tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID();

        JSONArray data = new JSONArray();
        Long precedentNet = null;
        // Retour du 09/09 : les modes de reglement rencontres sur l'ensemble des periodes, pour l'onglet
        // « evolution par mode de paiement » (periodes en ligne, modes en colonne). Aucun mode n'est
        // ecrit d'avance : un operateur mobile cree par l'officine y figure de lui-meme.
        java.util.Map<String, JSONObject> modesRencontres = new java.util.LinkedHashMap<>();
        long depart = System.currentTimeMillis();
        util.PeriodesCa.Type type = util.PeriodesCa.Type.de(typePeriode);
        boolean avecJours = !tranches.isEmpty()
                && (type == util.PeriodesCa.Type.TROIS_ANS || type == util.PeriodesCa.Type.TROIS_SEMAINES);
        // Retours des tests 3 : toutes les tranches et les series du graphique sont lancees EN MEME TEMPS
        // (chacune sur son propre fil et sa propre connexion), puis relues dans l'ordre. Les calculs sont
        // strictement ceux d'avant : seul l'enchainement change (1,65 min -> le temps du plus long).
        // Les barres du graphique : une balance par mois (trois ans) ou par jour (trois semaines), elles aussi en
        // parallele, plutot que des series par jour sur toute l'etendue (20 a 25 s chacune chez l'officine).
        // Demande du 29/11 : ces sous-periodes decoupent exactement chaque tranche. Leurs lignes brutes (sommes SQL)
        // sont lues une fois, et chaque tranche est calculee sur la fusion de celles de ses sous-periodes, au lieu
        // d'une requete sur l'annee entiere qui refaisait le meme travail (26 a 38 s chez appaul).
        java.util.List<java.time.LocalDate[]> sousPeriodes = new java.util.ArrayList<>();
        java.util.List<Integer> trancheDeSous = new java.util.ArrayList<>();
        for (int rang = 0; avecJours && rang < tranches.size(); rang++) {
            for (java.time.LocalDate[] sous : rest.service.impl.AnalyseBalance.sousPeriodes(
                    java.util.Collections.singletonList(tranches.get(rang)), type == util.PeriodesCa.Type.TROIS_ANS)) {
                sousPeriodes.add(sous);
                trancheDeSous.add(rang);
            }
        }
        // Plan du 29/11, point 1 : un mois deja passe dont aucune vente n'a change depuis son calcul est repris tel
        // quel ; seuls les autres sont lus. L'empreinte est prise AVANT la lecture : une vente modifiee pendant le
        // calcul fait relire le mois a l'appel suivant.
        java.util.Map<String, Long> versions = sousPeriodes.isEmpty() ? null : versionsDesMois();
        String reglage = versions == null ? null : reglageSource(emplacement);
        java.time.LocalDate aujourdhui = java.time.LocalDate.now();
        String[] cles = new String[sousPeriodes.size()];
        String[] empreintes = new String[sousPeriodes.size()];
        rest.service.impl.SourceBalance[] reprises = new rest.service.impl.SourceBalance[sousPeriodes.size()];
        int nbReprises = 0;
        for (int rang = 0; reglage != null && rang < sousPeriodes.size(); rang++) {
            java.time.LocalDate[] sous = sousPeriodes.get(rang);
            if (rest.service.impl.MoisClos.clos(sous[1], aujourdhui)) {
                cles[rang] = "balance|" + emplacement + "|" + reglage + "|" + sous[0] + "|" + sous[1];
                empreintes[rang] = rest.service.impl.MoisClos.empreinte(versions, sous[0], sous[1]);
                reprises[rang] = SOURCES_GARDEES.lire(cles[rang], empreintes[rang]);
                nbReprises += reprises[rang] == null ? 0 : 1;
            }
        }
        java.util.List<java.util.concurrent.Future<rest.service.impl.SourceBalance>> attentesSous = new java.util.ArrayList<>();
        for (int rang = 0; rang < sousPeriodes.size(); rang++) {
            java.time.LocalDate[] sous = sousPeriodes.get(rang);
            attentesSous.add(reprises[rang] != null ? null
                    : lancer(() -> balanceService.lireSourceAsync(parametres(sous, emplacement, sansCoches))));
        }
        java.util.List<java.util.concurrent.Future<JSONObject>> attentes = new java.util.ArrayList<>();
        for (util.PeriodesCa.Tranche tranche : tranches) {
            attentes.add(avecJours ? null : lancer(() -> balanceService
                    .getBalanceVenteCaisseDataViewAsync(parametres(tranche, emplacement, sansCoches))));
        }
        java.util.List<rest.service.impl.SourceBalance> sources = new java.util.ArrayList<>();
        for (int rang = 0; rang < sousPeriodes.size(); rang++) {
            java.time.LocalDate[] sous = sousPeriodes.get(rang);
            if (reprises[rang] != null) {
                sources.add(reprises[rang]);
                continue;
            }
            rest.service.impl.SourceBalance lue = obtenir(attentesSous.get(rang),
                    () -> balanceService.lireSource(parametres(sous, emplacement, sansCoches)));
            sources.add(lue);
            if (cles[rang] != null && lue != null && lue.isComplete()) {
                SOURCES_GARDEES.garder(cles[rang], empreintes[rang], lue);
            }
        }
        if (!sousPeriodes.isEmpty()) {
            java.util.logging.Logger.getLogger(BalanceVenteRessource.class.getName()).log(java.util.logging.Level.INFO,
                    "analyse de la balance : {0} sous-periodes, {1} reprises",
                    new Object[] { sousPeriodes.size(), nbReprises });
        }
        for (int rang = 0; rang < tranches.size(); rang++) {
            util.PeriodesCa.Tranche tranche = tranches.get(rang);
            JSONObject balance;
            if (avecJours) {
                java.util.List<rest.service.impl.SourceBalance> deLaTranche = new java.util.ArrayList<>();
                for (int i = 0; i < sources.size(); i++) {
                    if (trancheDeSous.get(i) == rang) {
                        deLaTranche.add(sources.get(i));
                    }
                }
                balance = balanceService.vueDepuisSource(parametres(tranche, emplacement, sansCoches),
                        rest.service.impl.SourceBalance.fusionner(deLaTranche));
            } else {
                balance = obtenir(attentes.get(rang), () -> balanceService
                        .getBalanceVenteCaisseDataView(parametres(tranche, emplacement, sansCoches)));
            }
            // « metaData » est la cle sous laquelle FunctionUtils.returnData range le resume. Se
            // tromper de cle ne leve aucune erreur : toutes les colonnes seraient simplement a
            // zero, ce qui passerait pour une periode sans activite.
            JSONObject resume = balance.optJSONObject("metaData");
            JSONObject ligne = new JSONObject().put("cle", tranche.getCle()).put("libelle", tranche.getLibelle())
                    .put("debut", tranche.getDebut().toString()).put("fin", tranche.getFin().toString())
                    // « enCours » dit que la tranche n'est pas terminee. Sans lui, le mois entame
                    // passerait pour un mois entier et l'officine lirait un effondrement le 2 du mois.
                    .put("enCours", tranche.isEnCours());
            for (String champ : CHAMPS_ANALYSE_BALANCE) {
                ligne.put(champ, resume != null ? resume.optLong(champ, 0L) : 0L);
            }
            JSONObject ventilation = balance.optJSONObject("ventilation");
            JSONObject parModes = new JSONObject();
            JSONArray modes = ventilation == null ? null : ventilation.optJSONArray("modes");
            for (int i = 0; modes != null && i < modes.length(); i++) {
                JSONObject mode = modes.getJSONObject(i);
                parModes.put(mode.optString("modeId"), mode.optLong("montant"));
                modesRencontres.putIfAbsent(mode.optString("modeId"),
                        new JSONObject().put("modeId", mode.optString("modeId"))
                                .put("libelle", mode.optString("libelle")).put("mobile", mode.optBoolean("mobile")));
            }
            ligne.put("parModes", parModes);
            ligne.put("montantMobile",
                    ventilation == null ? 0L : ventilation.getJSONObject("mobile").optLong("montant"));
            long net = ligne.optLong("montantNet", 0L);
            // L'ecart se lit d'une tranche a la precedente : c'est ce que l'oeil cherche dans une
            // comparaison, et non l'ecart au premier mois de la serie.
            ligne.put("ecart", precedentNet == null ? JSONObject.NULL : net - precedentNet);
            ligne.put("ecartPourcentage", precedentNet == null || precedentNet == 0L ? JSONObject.NULL
                    : Math.round((net - precedentNet) * 10000D / precedentNet) / 100D);
            data.put(ligne);
            precedentNet = net;
        }
        java.util.List<JSONObject> modesOrdonnes = ordonnerModes(modesRencontres.values());
        java.util.List<String> idsModes = new java.util.ArrayList<>();
        for (JSONObject m : modesOrdonnes) {
            idsModes.add(m.optString("modeId"));
        }
        // Retour des tests du 09/09 : taux d'evolution sur chaque indicateur, total general, et les
        // series du graphique sous l'analyse (mois par annee, jours par semaine, ou une barre par periode).
        JSONObject total = rest.service.impl.AnalyseBalance.evolutionsEtTotal(data,
                java.util.Arrays.asList(CHAMPS_ANALYSE_BALANCE), idsModes);
        JSONArray jours = null;
        if (avecJours) {
            jours = new JSONArray();
            for (int rang = 0; rang < sousPeriodes.size(); rang++) {
                java.time.LocalDate[] sous = sousPeriodes.get(rang);
                JSONObject balance = balanceService.vueDepuisSource(parametres(sous, emplacement, sansCoches),
                        sources.get(rang));
                jours.put(rest.service.impl.AnalyseBalance.jourDepuisBalance(sous[0], balance));
            }
        }
        java.util.logging.Logger.getLogger(BalanceVenteRessource.class.getName()).log(java.util.logging.Level.INFO,
                "[PERF] analyse balance {0} : {1} tranche(s) en {2} ms",
                new Object[] { typePeriode, tranches.size(), System.currentTimeMillis() - depart });
        return Response.ok()
                .entity(new JSONObject().put("success", true).put("total", data.length()).put("data", data)
                        .put("modes", new JSONArray(modesOrdonnes)).put("totalGeneral", total)
                        .put("graphique", rest.service.impl.AnalyseBalance.graphique(type, tranches, data, jours))
                        // Une seule tranche : l'ecran affiche les chiffres bruts, pas une comparaison.
                        .put("comparatif", data.length() >= 2).toString())
                .build();
    }

    /**
     * Plan du 29/11, point 2 : onglet « Suivi panier moyen », partie par famille. Les familles de la periode (ventes
     * qui les portent, chiffre TTC, panier moyen, part des ventes) et l'ensemble repris de la balance. Lecture seule.
     */
    @GET
    @Path("/balancesalecash/panier")
    public Response panierParFamille(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "axe") String axe,
            @DefaultValue("true") @QueryParam(value = "sansCoches") boolean sansCoches) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        java.time.LocalDate debut = dateOuNull(dtStart);
        java.time.LocalDate fin = dateOuNull(dtEnd);
        if (debut == null || fin == null || fin.isBefore(debut)) {
            return Response.ok().entity(ResultFactory.getFailResult("Période invalide")).build();
        }
        return Response.ok().entity(panierGroupes(tu, debut, fin, axe, sansCoches).toString()).build();
    }

    /* retour du 06/12/2026 : interrupteur Famille / Emplacement de l'onglet « Suivi panier moyen » */
    private static boolean parEmplacement(String axe) {
        return "EMPLACEMENT".equalsIgnoreCase(axe);
    }

    private JSONObject panierGroupes(TUser tu, java.time.LocalDate debut, java.time.LocalDate fin, String axe,
            boolean sansCoches) {
        BalanceParamsDTO p = BalanceParamsDTO.builder().dtStart(debut.toString()).dtEnd(fin.toString())
                .emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).sansCoches(sansCoches).build();
        return parEmplacement(axe) ? balanceService.panierParEmplacement(p) : balanceService.panierParFamille(p);
    }

    /**
     * Retour du 06/12/2026 : le panier moyen de l'onglet, pour l'export et l'impression : les periodes (meme analyse
     * que l'ecran) et les familles ou les emplacements sur toute l'etendue de ces periodes. Null si rien a lire.
     */
    private JSONObject panierComplet(TUser tu, String typePeriode, String dtStart, String dtEnd, String axe,
            boolean sansCoches) {
        JSONObject analyse = new JSONObject(
                String.valueOf(analyseBalance(typePeriode, dtStart, dtEnd, sansCoches).getEntity()));
        JSONArray lignes = analyse.optJSONArray("data");
        if (!analyse.optBoolean("success") || lignes == null || lignes.length() == 0) {
            return null;
        }
        java.time.LocalDate debut = dateOuNull(lignes.getJSONObject(0).optString("debut"));
        java.time.LocalDate fin = dateOuNull(lignes.getJSONObject(lignes.length() - 1).optString("fin"));
        if (debut == null || fin == null) {
            return null;
        }
        return new JSONObject().put("periodes", lignes).put("groupes", panierGroupes(tu, debut, fin, axe, sansCoches))
                .put("libellePeriode", libellePeriode(typePeriode, lignes));
    }

    private static String entier(long v) {
        return String.format(java.util.Locale.FRANCE, "%,d", v).replace('\u202f', ' ').replace('\u00a0', ' ');
    }

    /** Lignes du tableau des periodes, puis ENSEMBLE (celui de la balance de toute l'etendue). */
    private static java.util.List<String[]> lignesPeriodes(JSONObject c) {
        java.util.List<String[]> l = new java.util.ArrayList<>();
        JSONArray p = c.getJSONArray("periodes");
        for (int i = 0; i < p.length(); i++) {
            JSONObject o = p.getJSONObject(i);
            l.add(new String[] { o.optString("libelle") + (o.optBoolean("enCours") ? " (en cours)" : ""),
                    entier(o.optLong("nbreVente")), entier(o.optLong("montantTTC")),
                    entier(o.optLong("panierMoyen")) });
        }
        JSONObject e = c.getJSONObject("groupes").optJSONObject("ensemble");
        l.add(new String[] { "ENSEMBLE", entier(e == null ? 0 : e.optLong("nbreVente")),
                entier(e == null ? 0 : e.optLong("montantTTC")), entier(e == null ? 0 : e.optLong("panierMoyen")) });
        return l;
    }

    /** Lignes du tableau des familles (ou emplacements), puis ENSEMBLE. */
    private static java.util.List<String[]> lignesGroupes(JSONObject c) {
        java.util.List<String[]> l = new java.util.ArrayList<>();
        JSONObject g = c.getJSONObject("groupes");
        JSONArray d = g.optJSONArray("data");
        for (int i = 0; d != null && i < d.length(); i++) {
            JSONObject o = d.getJSONObject(i);
            l.add(new String[] { o.optString("code"), o.optString("libelle"), entier(o.optLong("nbreVente")),
                    String.format(java.util.Locale.FRANCE, "%.1f %%", o.optDouble("partVentes")),
                    entier(o.optLong("montantTTC")), entier(o.optLong("panierMoyen")) });
        }
        JSONObject e = g.optJSONObject("ensemble");
        l.add(new String[] { "", "ENSEMBLE", entier(e == null ? 0 : e.optLong("nbreVente")), "",
                entier(e == null ? 0 : e.optLong("montantTTC")), entier(e == null ? 0 : e.optLong("panierMoyen")) });
        return l;
    }

    /**
     * Retour du 06/12/2026 : impression du panier moyen (PDF en flux dans l'onglet ouvert par le clic) : par periode,
     * puis par famille ou par emplacement (selon l'interrupteur), chaque tableau avec sa ligne ENSEMBLE.
     */
    @GET
    @Path("/balancesalecash/panier/pdf")
    @Produces("application/pdf")
    public Response imprimerPanier(@QueryParam(value = "typePeriode") String typePeriode,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "axe") String axe,
            @DefaultValue("true") @QueryParam(value = "sansCoches") boolean sansCoches) {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        JSONObject c = panierComplet(tu, typePeriode, dtStart, dtEnd, axe, sansCoches);
        if (c == null) {
            return Response.ok(
                    "<html><head><meta charset=\"UTF-8\"></head><body style=\"font-family:Arial,sans-serif;"
                            + "padding:30px;\"><h3>Aucune vente sur la période choisie.</h3></body></html>",
                    "text/html;charset=UTF-8").build();
        }
        String groupe = parEmplacement(axe) ? "Emplacement" : "Famille";
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        java.util.Map<String, Object> off = reportUtil.officineData(tu);
        e.officine = off.get("P_H_INSTITUTION") == null ? "" : String.valueOf(off.get("P_H_INSTITUTION"));
        // menus par paire (reponse du 19/12) : seule la copie « tout compris » le dit dans ses titres
        e.titre = "SUIVI DU PANIER MOYEN" + (sansCoches ? "" : " (TOUT COMPRIS)");
        e.sousTitre = "Période : " + c.optString("libellePeriode");
        e.imprimePar = (String.valueOf(tu.getStrFIRSTNAME()) + " " + String.valueOf(tu.getStrLASTNAME())).trim();
        rest.report.pdf.TableauPdf.Section s1 = new rest.report.pdf.TableauPdf.Section();
        s1.titre = "Panier moyen par période";
        s1.entetes = new String[] { "Période", "Ventes", "Brut TTC", "Panier moyen" };
        s1.droite = new boolean[] { false, true, true, true };
        s1.lignes = lignesPeriodes(c);
        rest.report.pdf.TableauPdf.Section s2 = new rest.report.pdf.TableauPdf.Section();
        s2.titre = "Panier moyen par " + groupe.toLowerCase(java.util.Locale.FRANCE)
                + " (une vente qui porte plusieurs " + (parEmplacement(axe) ? "emplacements" : "familles")
                + " compte dans chacun ; l'ensemble compte chaque vente une fois)";
        s2.entetes = new String[] { "Code", groupe, "Ventes", "Part des ventes", "Brut TTC", "Panier moyen" };
        s2.largeurs = new float[] { 10f, 36f, 12f, 12f, 15f, 15f };
        s2.droite = new boolean[] { false, false, true, true, true, true };
        s2.lignes = lignesGroupes(c);
        return Response
                .ok(rest.report.pdf.TableauPdf.genererSections(e, java.util.Arrays.asList(s1, s2)), "application/pdf")
                .header("Content-Disposition", "inline; filename=panier_moyen_"
                        + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd_MM_yyyy_H_mm_ss")) + ".pdf")
                .build();
    }

    /**
     * Retour du 06/12/2026 : export Excel du panier moyen : une feuille, les periodes puis les familles (ou
     * emplacements), chaque partie avec sa ligne ENSEMBLE ; la colonne « Tableau » dit a quelle partie la ligne
     * appartient.
     */
    @GET
    @Path("/balancesalecash/panier/excel")
    @Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    public Response exporterPanier(@QueryParam(value = "typePeriode") String typePeriode,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @QueryParam(value = "axe") String axe,
            @DefaultValue("true") @QueryParam(value = "sansCoches") boolean sansCoches) throws java.io.IOException {
        TUser tu = (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }
        JSONObject c = panierComplet(tu, typePeriode, dtStart, dtEnd, axe, sansCoches);
        java.util.List<Object[]> lignes = new java.util.ArrayList<>();
        String groupe = parEmplacement(axe) ? "Emplacement" : "Famille";
        if (c != null) {
            JSONArray p = c.getJSONArray("periodes");
            for (int i = 0; i < p.length(); i++) {
                JSONObject o = p.getJSONObject(i);
                lignes.add(new Object[] { "Période", "",
                        o.optString("libelle") + (o.optBoolean("enCours") ? " (en cours)" : ""), o.optLong("nbreVente"),
                        null, o.optLong("montantTTC"), o.optLong("panierMoyen") });
            }
            JSONObject g = c.getJSONObject("groupes");
            JSONObject e = g.optJSONObject("ensemble");
            Object[] ensemble = { "Période", "", "ENSEMBLE", e == null ? 0L : e.optLong("nbreVente"), null,
                    e == null ? 0L : e.optLong("montantTTC"), e == null ? 0L : e.optLong("panierMoyen") };
            lignes.add(ensemble);
            JSONArray d = g.optJSONArray("data");
            for (int i = 0; d != null && i < d.length(); i++) {
                JSONObject o = d.getJSONObject(i);
                lignes.add(new Object[] { groupe, o.optString("code"), o.optString("libelle"), o.optLong("nbreVente"),
                        o.optDouble("partVentes"), o.optLong("montantTTC"), o.optLong("panierMoyen") });
            }
            Object[] ensembleG = ensemble.clone();
            ensembleG[0] = groupe;
            lignes.add(ensembleG);
        }
        rest.report.excel.ClasseurExcel<Object[]> classeur = new rest.report.excel.ClasseurExcel<Object[]>(
                "Panier moyen").titre("SUIVI DU PANIER MOYEN" + (sansCoches ? "" : " (TOUT COMPRIS)"))
                        .critere("Période", c == null ? "aucune vente" : c.optString("libellePeriode"))
                        .critere("Répartition", groupe).texte("Tableau", o -> o[0]).texte("Code", o -> o[1])
                        .texte("Libellé", o -> o[2]).nombre("Ventes", o -> o[3])
                        .nombre("Part des ventes (%)", o -> o[4]).nombre("Brut TTC", o -> o[5])
                        .nombre("Panier moyen", o -> o[6]);
        String nomFichier = "panier_moyen_"
                + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd_MM_yyyy_H_mm_ss")) + ".xlsx";
        return Response
                .ok(classeur.construire(lignes), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                .header("content-disposition", "attachment; filename=" + nomFichier).build();
    }

    /**
     * L'ordre des colonnes de l'evolution par mode : especes, carte, cheque, virement, puis les autres modes
     * classiques, puis les operateurs mobiles par ordre alphabetique. Le meme ordre sert a l'ecran, au classeur et au
     * PDF.
     */
    private static java.util.List<JSONObject> ordonnerModes(java.util.Collection<JSONObject> modes) {
        java.util.List<String> fixes = java.util.Arrays.asList(Constant.MODE_ESP, Constant.MODE_CB,
                Constant.MODE_CHEQUE, Constant.MODE_VIREMENT);
        java.util.List<JSONObject> liste = new java.util.ArrayList<>(modes);
        liste.sort(java.util.Comparator.comparingInt((JSONObject m) -> m.optBoolean("mobile") ? 1 : 0)
                .thenComparingInt(m -> {
                    int rang = fixes.indexOf(m.optString("modeId"));
                    return rang < 0 ? fixes.size() : rang;
                }).thenComparing(m -> m.optString("libelle"), String.CASE_INSENSITIVE_ORDER));
        return liste;
    }

    private static BalanceParamsDTO parametres(util.PeriodesCa.Tranche tranche, String emplacement,
            boolean sansCoches) {
        return BalanceParamsDTO.builder().dtStart(tranche.getDebut().toString()).dtEnd(tranche.getFin().toString())
                .emplacementId(emplacement).sansCoches(sansCoches).build();
    }

    /** Les versions des mois passes ; null (rien n'est repris) si le journal est illisible. */
    private java.util.Map<String, Long> versionsDesMois() {
        try {
            return versionsMois.versions();
        } catch (RuntimeException e) {
            java.util.logging.Logger.getLogger(BalanceVenteRessource.class.getName())
                    .log(java.util.logging.Level.WARNING, "versions des mois illisibles, rien n'est repris", e);
            return null;
        }
    }

    private String reglageSource(String emplacement) {
        try {
            return balanceService.reglageSource(emplacement);
        } catch (RuntimeException e) {
            java.util.logging.Logger.getLogger(BalanceVenteRessource.class.getName())
                    .log(java.util.logging.Level.WARNING, "reglage de la balance illisible, rien n'est repris", e);
            return null;
        }
    }

    private static BalanceParamsDTO parametres(java.time.LocalDate[] sous, String emplacement, boolean sansCoches) {

        return BalanceParamsDTO.builder().dtStart(sous[0].toString()).dtEnd(sous[1].toString())
                .emplacementId(emplacement).sansCoches(sansCoches).build();
    }

    /** Lance un calcul asynchrone ; s'il ne peut pas etre lance, rend null et le calcul se fera en synchrone. */
    private static <T> java.util.concurrent.Future<T> lancer(
            java.util.function.Supplier<java.util.concurrent.Future<T>> lancement) {
        try {
            return lancement.get();
        } catch (RuntimeException e) {
            java.util.logging.Logger.getLogger(BalanceVenteRessource.class.getName())
                    .log(java.util.logging.Level.WARNING, "lancement asynchrone impossible, calcul synchrone", e);
            return null;
        }
    }

    /** Le resultat d'un calcul asynchrone ; en cas d'echec, le meme calcul est refait en synchrone. */
    private static <T> T obtenir(java.util.concurrent.Future<T> attente, java.util.function.Supplier<T> secours) {
        if (attente != null) {
            try {
                return attente.get(30, java.util.concurrent.TimeUnit.MINUTES);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (java.util.concurrent.ExecutionException | java.util.concurrent.TimeoutException e) {
                java.util.logging.Logger.getLogger(BalanceVenteRessource.class.getName())
                        .log(java.util.logging.Level.WARNING, "calcul asynchrone en echec, repris en synchrone", e);
            }
        }
        return secours.get();
    }

    /**
     * L'analyse comparative en PDF, sur son propre modele (retour du 09/09 : « l'analyse comparative doit avoir son
     * fichier jrxml »). Deux tableaux : les indicateurs par periode, puis l'evolution par mode de paiement, periodes en
     * ligne et modes en colonne. Rendu en flux dans l'onglet ouvert par le clic : aucune fenetre surgissante.
     */
    @GET
    @Path("/balancesalecash/analyse/pdf")
    @Produces("application/pdf")
    public Response imprimerAnalyseBalance(@QueryParam(value = "typePeriode") String typePeriode,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @DefaultValue("true") @QueryParam(value = "sansCoches") boolean sansCoches) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(Constant.AIRTIME_USER);
        if (tu == null) {
            return Response.status(Response.Status.UNAUTHORIZED).build();
        }
        JSONObject analyse = new JSONObject(
                String.valueOf(analyseBalance(typePeriode, dtStart, dtEnd, sansCoches).getEntity()));
        JSONArray lignes = analyse.optJSONArray("data");
        JSONArray modes = analyse.optJSONArray("modes");
        java.util.List<rest.service.dto.AnalyseBalanceLigneDTO> periodes = new java.util.ArrayList<>();
        java.util.List<rest.service.dto.ModeParPeriodeDTO> cellules = new java.util.ArrayList<>();
        for (int i = 0; lignes != null && i < lignes.length(); i++) {
            JSONObject ligne = lignes.getJSONObject(i);
            rest.service.dto.AnalyseBalanceLigneDTO periode = new rest.service.dto.AnalyseBalanceLigneDTO(ligne);
            periodes.add(periode);
            JSONObject parModes = ligne.optJSONObject("parModes");
            for (int j = 0; modes != null && j < modes.length(); j++) {
                JSONObject mode = modes.getJSONObject(j);
                // Une cellule par periode ET par mode, meme a zero : le tableau croise garde ainsi
                // toutes ses colonnes sur toutes ses lignes.
                cellules.add(new rest.service.dto.ModeParPeriodeDTO(periode.getLibelleComplet(), i,
                        mode.optString("libelle"), j,
                        parModes == null ? 0L : parModes.optLong(mode.optString("modeId"), 0L)));
            }
        }
        java.util.Map<String, Object> parametres = reportUtil.officineData(tu);
        parametres.put("P_PERIODE", libellePeriode(typePeriode, lignes) + (sansCoches ? "" : " (TOUT COMPRIS)"));
        parametres.put("P_COMPARATIF", analyse.optBoolean("comparatif"));
        parametres.put("P_MODES", new net.sf.jasperreports.engine.data.JRBeanCollectionDataSource(cellules));
        parametres.put("P_NB_MODES", modes == null ? 0 : modes.length());
        String url = reportUtil.buildReport(parametres, "balance_analyse_comparative", periodes);
        java.io.File fichier = reportUtil.editionEcrite(url)
                ? new java.io.File(reportUtil.getReportDirectory(url.substring(url.lastIndexOf('/') + 1))) : null;
        if (fichier == null || !fichier.exists()) {
            return Response.ok(
                    "<html><head><meta charset=\"UTF-8\"></head>"
                            + "<body style=\"font-family:Arial,sans-serif;padding:30px;\">"
                            + "<h3 style=\"color:#C00000;\">L'édition n'a pas pu être générée.</h3></body></html>",
                    "text/html;charset=UTF-8").build();
        }
        return Response.ok(fichier, "application/pdf")
                .header("Content-Disposition", "inline; filename=analyse_balance_"
                        + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd_MM_yyyy_H_mm_ss")) + ".pdf")
                .build();
    }

    /** « 3 derniers mois, du 01/06/2026 au 09/09/2026 » : le type de periode et les bornes reellement couvertes. */
    private static String libellePeriode(String typePeriode, JSONArray lignes) {
        String type = util.PeriodesCa.Type.de(typePeriode).name().replace('_', ' ').toLowerCase(java.util.Locale.ROOT);
        if (lignes == null || lignes.length() == 0) {
            return type;
        }
        java.time.format.DateTimeFormatter jj = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");
        try {
            String debut = java.time.LocalDate.parse(lignes.getJSONObject(0).optString("debut")).format(jj);
            String fin = java.time.LocalDate.parse(lignes.getJSONObject(lignes.length() - 1).optString("fin"))
                    .format(jj);
            return type + ", du " + debut + " au " + fin;
        } catch (RuntimeException e) {
            return type;
        }
    }

    /** L'evolution par mode de paiement en classeur Excel : une ligne par periode, une colonne par mode. */
    @GET
    @Path("/balancesalecash/analyse/modes/excel")
    @Produces("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    public Response exporterModesBalance(@QueryParam(value = "typePeriode") String typePeriode,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @DefaultValue("true") @QueryParam(value = "sansCoches") boolean sansCoches) throws java.io.IOException {
        Response reponse = analyseBalance(typePeriode, dtStart, dtEnd, sansCoches);
        JSONObject analyse = new JSONObject(String.valueOf(reponse.getEntity()));
        if (!analyse.optBoolean("success")) {
            return reponse;
        }
        JSONArray lignes = analyse.optJSONArray("data");
        JSONArray modes = analyse.optJSONArray("modes");
        java.util.List<JSONObject> donnees = new java.util.ArrayList<>();
        for (int i = 0; lignes != null && i < lignes.length(); i++) {
            donnees.add(lignes.getJSONObject(i));
        }
        rest.report.excel.ClasseurExcel<JSONObject> classeur = new rest.report.excel.ClasseurExcel<JSONObject>(
                "Evolution par mode").titre("ÉVOLUTION PAR MODE DE PAIEMENT" + (sansCoches ? "" : " (TOUT COMPRIS)"))
                        .critere("Période", libellePeriode(typePeriode, lignes))
                        .texte("Période", o -> o.optString("libelle") + (o.optBoolean("enCours") ? " (en cours)" : ""))
                        .nombre("Ventes", o -> o.optLong("nbreVente")).nombre("Net TTC", o -> o.optLong("montantNet"));
        for (int j = 0; modes != null && j < modes.length(); j++) {
            JSONObject mode = modes.getJSONObject(j);
            String modeId = mode.optString("modeId");
            classeur.nombre(mode.optString("libelle"), o -> {
                JSONObject parModes = o.optJSONObject("parModes");
                return parModes == null ? 0L : parModes.optLong(modeId, 0L);
            });
        }
        classeur.nombre("Total mobile", o -> o.optLong("montantMobile")).nombre("Tiers payant",
                o -> o.optLong("montantTp"));
        String nomFichier = "evolution_modes_balance_"
                + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd_MM_yyyy_H_mm_ss")) + ".xlsx";
        return Response
                .ok(classeur.construire(donnees), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
                .header("content-disposition", "attachment; filename=" + nomFichier).build();
    }

    /** Les indicateurs repris dans la comparaison, dans l'ordre des colonnes de l'ecran. */
    private static final String[] CHAMPS_ANALYSE_BALANCE = { "nbreVente", "montantTTC", "montantRemise", "montantNet",
            "montantAchat", "marge", "panierMoyen", "montantEsp", "montantCB", "montantCheque", "montantVirement",
            "montantMobilePayment", "montantTp", "montantDiff" };

    /** Une date absente ou illisible vaut {@code null} : le type de periode decidera alors seul. */
    private static java.time.LocalDate dateOuNull(String valeur) {
        if (valeur == null || valeur.trim().isEmpty()) {
            return null;
        }
        try {
            return java.time.LocalDate.parse(valeur.trim());
        } catch (java.time.format.DateTimeParseException e) {
            return null;
        }
    }

    @GET
    @Path("/balancesalecash/analyse/excel")
    @Produces("application/vnd.ms-excel")
    public Response exporterAnalyseBalance(@QueryParam(value = "typePeriode") String typePeriode,
            @QueryParam(value = "dtStart") String dtStart, @QueryParam(value = "dtEnd") String dtEnd,
            @DefaultValue("true") @QueryParam(value = "sansCoches") boolean sansCoches) throws java.io.IOException {
        Response reponse = analyseBalance(typePeriode, dtStart, dtEnd, sansCoches);
        JSONObject analyse = new JSONObject(String.valueOf(reponse.getEntity()));
        if (!analyse.optBoolean("success")) {
            return reponse;
        }
        JSONArray lignes = analyse.optJSONArray("data");
        java.util.List<JSONObject> donnees = new java.util.ArrayList<>();
        for (int i = 0; lignes != null && i < lignes.length(); i++) {
            donnees.add(lignes.getJSONObject(i));
        }
        String titre = "ANALYSE COMPARATIVE BALANCE VENTE / CAISSE - "
                + util.PeriodesCa.Type.de(typePeriode).name().replace('_', ' ').toLowerCase(java.util.Locale.ROOT)
                + (sansCoches ? "" : " (TOUT COMPRIS)");
        byte[] data = reportExcelExportService.createExcelReport(titre, ENTETES_EXCEL_ANALYSE, donnees, (row, o) -> {
            int col = 0;
            // La periode en cours est signalee DANS le libelle : un classeur se relit sans les
            // couleurs de l'ecran, et rien n'y dirait sinon que le dernier mois est incomplet.
            row.createCell(col++).setCellValue(o.optString("libelle") + (o.optBoolean("enCours") ? " (en cours)" : ""));
            row.createCell(col++).setCellValue(o.optString("debut"));
            row.createCell(col++).setCellValue(o.optString("fin"));
            for (String champ : CHAMPS_ANALYSE_BALANCE) {
                row.createCell(col++).setCellValue(o.optLong(champ, 0L));
            }
            row.createCell(col++).setCellValue(o.isNull("ecart") ? 0L : o.optLong("ecart"));
            row.createCell(col).setCellValue(o.isNull("ecartPourcentage") ? 0D : o.optDouble("ecartPourcentage"));
        });
        String nomFichier = "analyse_balance_" + java.time.LocalDateTime.now()
                .format(java.time.format.DateTimeFormatter.ofPattern("dd_MM_yyyy_H_mm_ss")) + ".xls";
        return Response.ok(data, "application/vnd.ms-excel").encoding("UTF-8")
                .header("content-disposition", "attachment; filename = " + nomFichier).build();
    }

    /** En-tetes du classeur : la periode, ses bornes, les indicateurs, puis les ecarts. */
    private static final String[] ENTETES_EXCEL_ANALYSE = { "Période", "Début", "Fin", "Ventes", "Brut TTC", "Remise",
            "Net TTC", "Achat", "Marge", "Panier moyen", "Espèces", "Carte", "Chèque", "Virement", "Mobile",
            "Tiers payant", "Différé", "Écart net", "Écart %" };

    @GET
    @Path("/balancesalecash/carnet")
    public Response balanceCaisseCarnet(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {
        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject json = balanceService.getBalanceVenteCaisseDataView(BalanceParamsDTO.builder().dtStart(dtStart)
                .dtEnd(dtEnd).showAllAmount(true).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).build());
        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("/balancesalecash/carnet-depot")
    public Response balanceCaisseCarnetDepot(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd) {

        HttpSession hs = servletRequest.getSession();
        TUser tu = (TUser) hs.getAttribute(commonparameter.AIRTIME_USER);
        if (tu == null) {
            return Response.ok().entity(ResultFactory.getFailResult(Constant.DECONNECTED_MESSAGE)).build();
        }

        JSONObject json = balanceService.getBalanceVenteCaisseDataView(BalanceParamsDTO.builder().dtStart(dtStart)
                .dtEnd(dtEnd).emplacementId(tu.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).showAllAmount(true).build());

        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("etat-annuel")
    public Response etatLastThreeYears() {

        JSONObject json = balanceService.etatLastThreeYears();
        return Response.ok().entity(json.toString()).build();

    }

    @GET
    @Path("/balancesalecashdepot")
    public Response balanceCaisse(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "emplacementId") String emplacementId) {

        if (emplacementId == null || emplacementId.isEmpty()) {
            return Response.status(Response.Status.BAD_REQUEST).entity("Le paramètre emplacementId est obligatoire")
                    .build();
        }

        BalanceParamsDTO params = BalanceParamsDTO.builder().dtStart(dtStart).dtEnd(dtEnd).emplacementId(emplacementId)
                .build();
        JSONObject json;

        if ("ALL".equalsIgnoreCase(emplacementId)) {
            // Appelle la nouvelle méthode pour le cumul
            json = balanceService.getBalanceForAllDepots(params);
        } else {
            // Comportement existant
            json = balanceService.getBalanceVenteCaisseDataView(params);
        }

        return Response.ok().entity(json.toString()).build();
    }

    @GET
    @Path("/print-balancesalecashdepot")
    @Produces(MediaType.APPLICATION_OCTET_STREAM)
    public Response printBalanceCaisse(@QueryParam(value = "dtStart") String dtStart,
            @QueryParam(value = "dtEnd") String dtEnd, @QueryParam(value = "emplacementId") String emplacementId) {

        try {
            BalanceParamsDTO params = BalanceParamsDTO.builder().dtStart(dtStart).dtEnd(dtEnd)
                    .emplacementId(emplacementId).build();
            byte[] data = balanceService.generateBalanceReport(params);

            String fileIdentifier = "ALL".equalsIgnoreCase(emplacementId) ? "toutdepot" : "depot";

            String timestamp = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss"));

            String filename = String.format("balance_%s_%s.pdf", fileIdentifier, timestamp);

            return Response.ok(data, MediaType.APPLICATION_OCTET_STREAM)
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"").build();

        } catch (Exception e) {
            // LOG.log(java.util.logging.Level.SEVERE, "Erreur lors de la génération du PDF", e);
            return Response.serverError().entity("Erreur interne du serveur lors de la génération du rapport.").build();
        }
    }
}
