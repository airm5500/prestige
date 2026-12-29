package rest;

import dal.TUser;
import java.time.LocalDate;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import javax.ejb.EJB;
import javax.servlet.http.HttpServletRequest;
import javax.ws.rs.DefaultValue;
import javax.ws.rs.GET;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Context;
import javax.ws.rs.core.MediaType;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.TableauBordService;
import util.Constant;

/**
 * Nouveau tableau de bord (plan d'octobre, section 8, lot L8) : une route par carte, chargee seulement quand la carte
 * est affichee. Donnees du jour en cache court (1 minute), annees closes en cache long ; « Actualiser » passe
 * {@code frais=1} pour relire la base.
 */
@Path("v1/tableau-bord")
@Produces(MediaType.APPLICATION_JSON)
public class TableauBordRessource {

    /* demande 61 : droit controle seulement s'il existe en base */
    @javax.ejb.EJB
    private rest.service.impl.PrivilegesEnBase privilegesEnBase;

    private static final long COURT = 60_000L;
    private static final long LONG = 6 * 3_600_000L;
    private static final Map<String, Object[]> CACHE = new ConcurrentHashMap<>();
    /* horloge du cache et du « mois en cours » : remplacee par les tests (TableauBordEvolutionCoherenceTest) */
    static java.time.Clock horloge = java.time.Clock.systemDefaultZone();

    @EJB
    private TableauBordService service;
    @EJB
    private rest.service.impl.DuplicatasService duplicatas;
    @EJB
    private rest.service.impl.ControleTvaBlService controleTvaBl;
    /* demande 68 : memes services que api/v3/tvas */
    @EJB
    private rest.service.BalanceService balanceService;
    @EJB
    private rest.service.TvaDataService tvaDataService;
    @Context
    private HttpServletRequest servletRequest;

    private TUser utilisateur() {
        return (TUser) servletRequest.getSession().getAttribute(Constant.AIRTIME_USER);
    }

    private static Response deconnecte() {
        return Response.ok(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
                .build();
    }

    private static LocalDate jour(String valeur) {
        try {
            return StringUtils.isBlank(valeur) ? LocalDate.now() : LocalDate.parse(valeur.trim());
        } catch (RuntimeException e) {
            return LocalDate.now();
        }
    }

    private Response cache(String cle, long duree, boolean frais, Supplier<JSONObject> lecture) {
        return Response.ok(corps(cle, duree, frais, lecture)).build();
    }

    /** Corps JSON tire du cache, ou lu puis garde s'il n'est pas en echec. */
    private static String corps(String cle, long duree, boolean frais, Supplier<JSONObject> lecture) {
        long maintenant = horloge.millis();
        Object[] e = CACHE.get(cle);
        if (!frais && e != null && (long) e[0] > maintenant) {
            return (String) e[1];
        }
        JSONObject o = lecture.get();
        String corps = o.put("success", !o.optBoolean("erreur", false)).toString();
        if (!o.optBoolean("erreur", false)) {
            CACHE.put(cle, new Object[] { maintenant + duree, corps });
        }
        return corps;
    }

    private String parametre(String cle, String defaut) {
        return service.parametre(cle, defaut);
    }

    private String emplacement(TUser u) {
        return u.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
    }

    /**
     * Premiere connexion apres un demarrage (14/12) : les cartes de la premiere page lues d'avance, par les MEMES
     * lectures et sous les MEMES cles de cache que les demandes de l'ecran (reglages par defaut de l'ecran, emplacement
     * donne), au demarrage de l'application (dal.PrechauffageConnexion). Avant, le premier utilisateur payait leur
     * calcul a froid : valorisation 13,6 s, alertes 9,3 s, tuiles 8,6 s, evolution 6,2 s. Lecture seule : le service
     * des cartes ne fait que des SELECT ; seul le cache en memoire est rempli, avec la duree de vie habituelle de
     * chaque carte (une lecture en echec n'est pas gardee, comme pour l'ecran). Rend les cartes lues sans erreur.
     */
    public static java.util.List<String> prechauffer(TableauBordService service,
            rest.service.impl.AlertesEvenementsService evenements, String emplacement) {
        java.util.List<String> lues = new java.util.ArrayList<>();
        java.util.Map<String, Supplier<String>> cartes = new java.util.LinkedHashMap<>();
        LocalDate j = jour(null);
        LocalDate lundi = j.minusDays(j.getDayOfWeek().getValue() - 1L);
        LocalDate maintenant = LocalDate.now(horloge);
        LocalDate finSemaine = j.isAfter(maintenant) ? maintenant : j;
        java.util.Set<String> aucune = java.util.Collections.emptySet();
        /*
         * memes cles que les methodes ci-dessous, avec les reglages par defaut de l'ecran (alertesPrefs de
         * TableauBord.js : per 6, rup 7, ren 7, sug 2, nv 30, cr 30, ev 7, imp 3, aucune decochee ; achats « saisie »)
         */
        cartes.put("tuiles", () -> corps("tuiles|" + j + "|false|7|" + emplacement, COURT, false,
                () -> service.tuiles(j, false, 7, emplacement)));
        cartes.put("evolution", () -> {
            TableauBordRessource r = new TableauBordRessource();
            r.service = service;
            return r.evolutionCorps(null, false);
        });
        cartes.put("valorisation",
                () -> corps("valorisation|" + emplacement, COURT * 15, false, () -> service.valorisation(emplacement)));
        cartes.put("alertes", () -> corps("alertes|6|7|7|2|30|" + emplacement + "|", COURT, false,
                () -> service.alertes(6, 7, 7, 2, 30, emplacement, aucune)));
        if (evenements != null) {
            cartes.put("alertes-evenements",
                    () -> corps("alertes-evenements|7|3|", COURT, false, () -> evenements.compteurs(7, 3, aucune)));
        }
        cartes.put("alertes-crees", () -> corps("alertes-crees|30", COURT, false, () -> service.produitsCrees(30, 1)));
        cartes.put("encaissements", () -> {
            String mm = service.parametre("KEY_TABLEAU_BORD_MOBILE_MONEY", "7,8,9,10,19,70,80");
            return corps("encaissements|" + j + "|" + mm, COURT, false, () -> service.encaissements(j, mm));
        });
        cartes.put("mouvements", () -> corps("mouvements|" + j, COURT, false, () -> service.mouvements(j)));
        cartes.put("ca-semaine", () -> corps("ca-semaine|" + lundi + "|" + finSemaine, COURT, false,
                () -> service.caSemaine(lundi, finSemaine)));
        for (java.util.Map.Entry<String, Supplier<String>> c : cartes.entrySet()) {
            try {
                if (new JSONObject(c.getValue().get()).optBoolean("success", false)) {
                    lues.add(c.getKey());
                }
            } catch (RuntimeException e) {
                /* carte en echec : l'ecran la lira lui-meme, comme avant */
                java.util.logging.Logger.getLogger(TableauBordRessource.class.getName()).log(
                        java.util.logging.Level.WARNING, "Lecture d''avance de la carte {0} : {1}",
                        new Object[] { c.getKey(), e.toString() });
            }
        }
        return lues;
    }

    /** Version affichee (NOUVEAU / ANCIEN) : l'ecran d'accueil la lit avant de construire le tableau de bord. */
    @GET
    @Path("version")
    public Response version() {
        if (utilisateur() == null) {
            return deconnecte();
        }
        String v = parametre("KEY_TABLEAU_BORD_VERSION", "NOUVEAU");
        return Response.ok(new JSONObject().put("success", true)
                .put("version", "ANCIEN".equalsIgnoreCase(v) ? "ANCIEN" : "NOUVEAU")
                // retour de l'application Prestige Pharmacien (20/11) : routes disponibles, pour eviter les essais
                // « tva » = GET v1/tableau-bord/tva ; « ca-credit » = GET v1/ca-credit pagine (start, limit, luLe...)
                .put("routes", new org.json.JSONArray().put("tva").put("ca-credit")).toString()).build();
    }

    @GET
    @Path("tuiles")
    public Response tuiles(@QueryParam("date") String date, @DefaultValue("saisie") @QueryParam("achats") String achats,
            @DefaultValue("7") @QueryParam("rup") int rup, @DefaultValue("0") @QueryParam("frais") int frais) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        boolean bl = "bl".equalsIgnoreCase(achats);
        return cache("tuiles|" + j + "|" + bl + "|" + rup + "|" + emplacement(u), COURT, frais == 1,
                () -> service.tuiles(j, bl, rup, emplacement(u)));
    }

    @GET
    @Path("evolution")
    public Response evolution(@QueryParam("annee") Integer annee, @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        return Response.ok(evolutionCorps(annee, frais == 1)).build();
    }

    /**
     * Corps de la courbe (separe de la reponse HTTP pour le test de coherence). Demande du 28/12 : le CA TTC repris
     * d'un autre logiciel, mois par mois, voyage a part ({@code reprisMois}, {@code reprisPrecedente}) ; les series
     * Prestige ({@code mois}, {@code precedente}) ne changent pas. Lu a chaque appel (table de quelques lignes) :
     * jamais garde en cache, une saisie de la reprise se voit tout de suite.
     */
    String evolutionCorps(Integer annee, boolean frais) {
        int courante = LocalDate.now(horloge).getYear();
        int a = annee == null || annee > courante || annee < courante - 2 ? courante : annee;
        String prestige = evolutionPrestige(annee, frais);
        try {
            JSONObject o = new JSONObject(prestige);
            if (!o.optBoolean("success", false) || balanceService == null) {
                return prestige;
            }
            o.put("reprisMois", new org.json.JSONArray(balanceService.repriseCaParMois(a)));
            o.put("reprisPrecedente", new org.json.JSONArray(balanceService.repriseCaParMois(a - 1)));
            return o.toString();
        } catch (RuntimeException e) {
            java.util.logging.Logger.getLogger(TableauBordRessource.class.getName())
                    .log(java.util.logging.Level.WARNING, "tableau de bord : reprise de l'historique illisible", e);
            return prestige;
        }
    }

    private String evolutionPrestige(Integer annee, boolean frais) {
        LocalDate aujourdhui = LocalDate.now(horloge);
        int courante = aujourdhui.getYear();
        int a = annee == null || annee > courante || annee < courante - 2 ? courante : annee;
        if (a < courante) {
            return corps("evolution|" + a, LONG, frais, () -> service.evolution(a));
        }
        /*
         * Retour du 06/12 (connexion) : la courbe relisait deux annees de ventes toutes les 3 minutes (0,8 s sur la
         * copie, 4,9 s releves a la connexion). Les mois clos (janvier N-1 au mois en cours exclu) sont gardes en cache
         * long, comme une annee close ; seul le mois en cours est relu (26 ms). Meme resultat : les deux parties sont
         * disjointes et se somment. « Actualiser » (frais=1) relit les deux.
         */
        LocalDate debutMois = aujourdhui.withDayOfMonth(1);
        /*
         * Contre-verification de Codex (06/12) : une vente close redatee (updateVenteDate), importee ou supprimee dans
         * un mois clos changeait la courbe sans relecture des mois clos. Leur empreinte (nombre de ventes closes et
         * somme de leurs dates, sur l'index seul : 85 ms) est relue avec le mois en cours ; si elle change, les mois
         * clos sont relus. Une empreinte en echec fait relire les mois clos.
         */
        JSONObject empreinte = new JSONObject(corps("evolution-empreinte|" + a + "|" + debutMois, COURT * 3, frais,
                () -> service.empreinteVentesCloses(LocalDate.of(a - 1, 1, 1), debutMois)));
        String prefixe = "evolution-clos|" + a + "|" + debutMois + "|";
        String cleClos = prefixe + (empreinte.optBoolean("success", false)
                ? empreinte.optLong("nombre") + "|" + empreinte.optLong("dates") : "?");
        /* l'empreinte a change : l'ancienne partie close n'est plus lue, on la retire */
        CACHE.keySet().removeIf(k -> k.startsWith(prefixe) && !k.equals(cleClos));
        JSONObject clos = new JSONObject(
                corps(cleClos, LONG, frais || cleClos.endsWith("|?"), () -> service.evolution(a, null, debutMois)));
        JSONObject mois = new JSONObject(corps("evolution-mois|" + a + "|" + debutMois, COURT * 3, frais,
                () -> service.evolution(a, debutMois, null)));
        return sommeEvolutions(a, clos, mois).toString();
    }

    /** Somme mois par mois de deux parties disjointes de la courbe ; en echec si l'une l'est. */
    static JSONObject sommeEvolutions(int annee, JSONObject x, JSONObject y) {
        JSONObject o = new JSONObject().put("annee", annee);
        if (!x.optBoolean("success", false) || !y.optBoolean("success", false)) {
            return o.put("erreur", true).put("success", false);
        }
        for (String cle : new String[] { "mois", "precedente" }) {
            org.json.JSONArray s = new org.json.JSONArray();
            for (int i = 0; i < 12; i++) {
                s.put(x.getJSONArray(cle).getLong(i) + y.getJSONArray(cle).getLong(i));
            }
            o.put(cle, s);
        }
        return o.put("success", true);
    }

    @GET
    @Path("valorisation")
    public Response valorisation(@DefaultValue("0") @QueryParam("frais") int frais) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        return cache("valorisation|" + emplacement(u), COURT * 15, frais == 1,
                () -> service.valorisation(emplacement(u)));
    }

    @GET
    @Path("encaissements")
    public Response encaissements(@QueryParam("date") String date, @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        String mm = parametre("KEY_TABLEAU_BORD_MOBILE_MONEY", "7,8,9,10,19,70,80");
        return cache("encaissements|" + j + "|" + mm, COURT, frais == 1, () -> service.encaissements(j, mm));
    }

    @GET
    @Path("mouvements")
    public Response mouvements(@QueryParam("date") String date, @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        return cache("mouvements|" + j, COURT, frais == 1, () -> service.mouvements(j));
    }

    @GET
    @Path("alertes")
    public Response alertes(@DefaultValue("6") @QueryParam("per") int per,
            @DefaultValue("7") @QueryParam("rup") int rup, @DefaultValue("7") @QueryParam("ren") int ren,
            @DefaultValue("2") @QueryParam("sug") int sug, @DefaultValue("30") @QueryParam("nv") int nv,
            @DefaultValue("30") @QueryParam("cr") int cr, @DefaultValue("7") @QueryParam("ev") int ev,
            @DefaultValue("3") @QueryParam("imp") int imp, @DefaultValue("") @QueryParam("off") String off,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        /* plan du 29/11, point 4 : une alerte decochee n'est pas lue (la cle du cache porte la liste) */
        java.util.Set<String> d = rest.service.impl.AlertesEvenements.decochees(off);
        String cleOff = String.join(",", new java.util.TreeSet<>(d));
        Response r = cache(
                "alertes|" + per + "|" + rup + "|" + ren + "|" + sug + "|" + nv + "|" + emplacement(u) + "|" + cleOff,
                COURT, frais == 1, () -> service.alertes(per, rup, ren, sug, nv, emplacement(u), d));
        JSONObject o = new JSONObject((String) r.getEntity());
        if (o.optBoolean("success", false)) {
            JSONObject x = new JSONObject((String) cache("alertes-evenements|" + ev + "|" + imp + "|" + cleOff, COURT,
                    frais == 1, () -> evenements.compteurs(ev, imp, d)).getEntity());
            for (String k : rest.service.impl.AlertesEvenementsService.TYPES) {
                if (x.has(k)) {
                    o.put(k, x.get(k));
                }
            }
        }
        /* retour du 22/11 (lot 9) : nombre d'articles crees sur la periode choisie (cache court, comme les alertes) */
        if (o.optBoolean("success", false) && !d.contains("crees")) {
            JSONObject c = new JSONObject(
                    (String) cache("alertes-crees|" + cr, COURT, frais == 1, () -> service.produitsCrees(cr, 1))
                            .getEntity());
            o.put("crees",
                    new JSONObject().put("produits", c.optLong("nombre", 0)).put("jours", c.optInt("jours", cr)));
        }
        /*
         * demande du 28/12, points 2 et 6 : tickets reimprimes aujourd'hui (droit du controle des reimpressions) et BL
         * a TVA incoherente (controle actif) ; memes lectures que les listes qui s'ouvrent au clic
         */
        if (o.optBoolean("success", false) && !d.contains("reimpressions")
                && Droits.a(servletRequest, DuplicatasRessource.P_CONTROLE)) {
            JSONObject x = new JSONObject(
                    (String) cache("alertes-reimpressions|" + LocalDate.now() + "|" + emplacement(u), COURT, frais == 1,
                            () -> duplicatas.duJour(LocalDate.now(), emplacement(u))).getEntity());
            if (x.has("nombre")) {
                o.put("reimpressions", x);
            }
        }
        if (o.optBoolean("success", false) && !d.contains("tvabl")) {
            JSONObject x = new JSONObject((String) cache("alertes-tvabl|" + LocalDate.now() + "|" + emplacement(u),
                    COURT, frais == 1, () -> controleTvaBl.alerte(emplacement(u))).getEntity());
            if (x.optBoolean("actif", false)) {
                o.put("tvaBl", x);
            }
        }
        if (!privilegesEnBase.voitSuggestionsReserve(servletRequest)) {
            /*
             * demande 60 : sans le droit de voir les suggestions de reserve, leurs compteurs ne sont pas envoyes (le
             * cache est commun a tous les profils : on retire les champs de la reponse, pas de la lecture)
             */
            o.remove("suggestionsReserve");
            o.remove("suggestionsRayon");
        }
        return Response.ok(o.toString()).build();
    }

    /** Articles crees lus au plus pour la fenetre et pour le PDF. */
    static final int CREES_MAX = 100000;

    /** Retour du 22/11 (lot 9) : liste des articles crees sur la periode (fenetre de l'alerte). */
    @GET
    @Path("alertes/crees")
    public Response produitsCrees(@DefaultValue("30") @QueryParam("cr") int cr,
            @DefaultValue("500") @QueryParam("limite") int limite) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        JSONObject o = service.produitsCrees(cr, Math.min(Math.max(1, limite), CREES_MAX));
        return Response.ok(o.put("success", !o.optBoolean("erreur", false)).toString()).build();
    }

    /** Retour du 22/11 (lot 9) : PDF des articles crees sur la periode, meme ordre que la fenetre, toutes lignes. */
    @GET
    @Path("alertes/crees/pdf")
    @Produces("application/pdf")
    public Response produitsCreesPdf(@DefaultValue("30") @QueryParam("cr") int cr) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        JSONObject o = service.produitsCrees(cr, CREES_MAX);
        if (o.optBoolean("erreur", false)) {
            return Response.status(500).type(MediaType.APPLICATION_JSON)
                    .entity(new JSONObject().put("success", false).put("msg", "Liste indisponible.").toString())
                    .build();
        }
        org.json.JSONArray a = o.getJSONArray("data");
        java.util.List<String[]> l = new java.util.ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.getJSONObject(i);
            l.add(new String[] { x.optString("cip"), x.optString("libelle"), x.optString("creeLe"),
                    x.optString("creePar"), x.optString("grossiste"), milliers(x.optLong("prix")) });
        }
        l.add(new String[] { "TOTAL", a.length() + " article(s)", "", "", "", "" });
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        dal.TOfficine off = caisseService.findOfficine();
        e.officine = off != null ? StringUtils.defaultString(off.getStrNOMCOMPLET()) : "";
        e.titre = "ARTICLES CRÉÉS";
        int jours = o.optInt("jours", cr);
        e.sousTitre = (jours == 1 ? "Aujourd'hui" : "Les " + jours + " derniers jours") + " (depuis le "
                + LocalDate.now().minusDays(jours - 1L)
                        .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))
                + ") ; " + a.length() + " article(s), du plus récent au plus ancien";
        e.imprimePar = (StringUtils.defaultString(u.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(u.getStrLASTNAME())).trim();
        e.entetes = new String[] { "CIP", "Désignation", "Créé le", "Créé par", "Grossiste", "Prix de vente" };
        e.largeurs = new float[] { 10, 38, 12, 16, 14, 10 };
        e.droite = new boolean[] { false, false, false, false, false, true };
        return Response.ok(rest.report.pdf.TableauPdf.generer(e, l), "application/pdf")
                .header("Content-Disposition", "inline; filename=articles_crees_"
                        + LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("dd_MM_yyyy")) + ".pdf")
                .build();
    }

    @javax.ejb.EJB
    private rest.service.impl.AlertesEvenementsService evenements;

    /** Lignes lues au plus par la fenetre d'une nouvelle alerte (le PDF lit tout). */
    static final int EVENEMENTS_FENETRE_MAX = 2000;

    /**
     * Plan du 29/11, point 4 : liste groupee d'une nouvelle alerte (retours par BL, ventes annulees par vente,
     * ajustements, modifications de prix, impayes par organisme), memes conditions que le compteur de la carte.
     */
    @GET
    @Path("alertes/evenements")
    public Response evenementsListe(@QueryParam("type") String type, @DefaultValue("7") @QueryParam("ev") int ev,
            @DefaultValue("3") @QueryParam("imp") int imp) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        if (!rest.service.impl.AlertesEvenementsService.TYPES.contains(StringUtils.defaultString(type))) {
            return Response.ok(new JSONObject().put("success", false).put("msg", "Alerte inconnue.").toString())
                    .build();
        }
        JSONObject o = evenements.liste(type, ev, imp, EVENEMENTS_FENETRE_MAX);
        return Response.ok(o.put("success", !o.optBoolean("erreur", false)).toString()).build();
    }

    /** Plan du 29/11, point 4 : PDF de la liste groupee, un tableau par groupe, toutes les lignes, totaux. */
    @GET
    @Path("alertes/evenements/pdf")
    @Produces("application/pdf")
    public Response evenementsPdf(@QueryParam("type") String type, @DefaultValue("7") @QueryParam("ev") int ev,
            @DefaultValue("3") @QueryParam("imp") int imp) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        JSONObject o = rest.service.impl.AlertesEvenementsService.TYPES.contains(StringUtils.defaultString(type))
                ? evenements.liste(type, ev, imp, 0) : new JSONObject().put("erreur", true);
        if (o.optBoolean("erreur", false)) {
            return Response.status(500).type(MediaType.APPLICATION_JSON)
                    .entity(new JSONObject().put("success", false).put("msg", "Liste indisponible.").toString())
                    .build();
        }
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        dal.TOfficine off = caisseService.findOfficine();
        e.officine = off != null ? StringUtils.defaultString(off.getStrNOMCOMPLET()) : "";
        e.titre = o.getString("titre").toUpperCase(java.util.Locale.FRANCE);
        e.sousTitre = sousTitreEvenements(o);
        e.imprimePar = (StringUtils.defaultString(u.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(u.getStrLASTNAME())).trim();
        return Response.ok(rest.report.pdf.TableauPdf.genererSections(e, sectionsEvenements(o)), "application/pdf")
                .header("Content-Disposition", "inline; filename=alerte_" + type + "_"
                        + LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("dd_MM_yyyy")) + ".pdf")
                .build();
    }

    /** Sous-titre du PDF : periode (ou seuil des impayes), nombre de groupes et de lignes. */
    static String sousTitreEvenements(JSONObject o) {
        String type = o.optString("type");
        int groupes = o.optInt("nombreGroupes");
        long lignes = o.optLong("nombreLignes");
        if ("impayes".equals(type)) {
            JSONObject i = o.optJSONObject("impayes");
            String s = "Organismes ayant au moins " + o.optInt("seuil") + " facture(s) impayée(s) ; " + groupes
                    + " organisme(s), " + (i == null ? 0 : i.optLong("factures")) + " facture(s) impayée(s), reste "
                    + milliers(o.optLong("montant"));
            JSONObject p = i == null ? null : i.optJSONObject("partielles");
            return p == null ? s : s + " ; réglées en partie (tous organismes) : " + p.optLong("factures")
                    + " facture(s), réglé " + milliers(p.optLong("regle")) + ", reste " + milliers(p.optLong("reste"));
        }
        int jours = o.optInt("jours", 7);
        String unite = "retours".equals(type) ? " BL"
                : "annulees".equals(type) ? " vente(s)" : "ajustements".equals(type) ? " ajustement(s)" : " groupe(s)";
        return (jours == 1 ? "Aujourd'hui" : "Les " + jours + " derniers jours") + " (depuis le "
                + LocalDate.now().minusDays(jours - 1L)
                        .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))
                + ") ; " + groupes + unite + ", " + lignes + " ligne(s)";
    }

    /** Une section par groupe : ses lignes, puis une ligne de total (lignes, quantite, montant selon l'alerte). */
    static java.util.List<rest.report.pdf.TableauPdf.Section> sectionsEvenements(JSONObject o) {
        org.json.JSONArray col = o.getJSONArray("colonnes");
        org.json.JSONArray dr = o.getJSONArray("droite");
        String[] entetes = new String[col.length()];
        boolean[] droite = new boolean[col.length()];
        float[] largeurs = new float[col.length()];
        for (int i = 0; i < entetes.length; i++) {
            entetes[i] = col.getString(i);
            droite[i] = dr.getBoolean(i);
            largeurs[i] = i == 1 ? 34 : droite[i] ? 9 : 13;
        }
        String type = o.optString("type");
        int n = entetes.length;
        java.util.List<rest.report.pdf.TableauPdf.Section> sections = new java.util.ArrayList<>();
        org.json.JSONArray g = o.getJSONArray("groupes");
        for (int k = 0; k < g.length(); k++) {
            JSONObject x = g.getJSONObject(k);
            rest.report.pdf.TableauPdf.Section s = new rest.report.pdf.TableauPdf.Section();
            s.titre = x.getString("titre");
            s.entetes = entetes;
            s.droite = droite;
            s.largeurs = largeurs;
            s.lignes = new java.util.ArrayList<>();
            org.json.JSONArray l = x.getJSONArray("lignes");
            for (int j = 0; j < l.length(); j++) {
                org.json.JSONArray c = l.getJSONObject(j).getJSONArray("cellules");
                String[] r = new String[n];
                for (int i = 0; i < n; i++) {
                    Object v = c.opt(i);
                    r[i] = v instanceof Number ? milliers(((Number) v).longValue()) : v == null ? "" : v.toString();
                }
                s.lignes.add(r);
            }
            String[] t = new String[n];
            java.util.Arrays.fill(t, "");
            t[0] = "TOTAL";
            t[1] = l.length() + " ligne(s)";
            if ("retours".equals(type)) {
                t[4] = milliers(x.optLong("quantite"));
                t[6] = milliers(x.optLong("montant"));
            } else if ("annulees".equals(type)) {
                t[2] = milliers(x.optLong("quantite"));
                t[3] = milliers(x.optLong("montant"));
            } else if ("ajustements".equals(type)) {
                t[3] = milliers(x.optLong("quantite"));
            } else {
                t[n - 1] = milliers(x.optLong("montant"));
            }
            s.lignes.add(t);
            sections.add(s);
        }
        return sections;
    }

    @GET
    @Path("alertes/liste")
    public Response alerteListe(@QueryParam("type") String type, @DefaultValue("6") @QueryParam("per") int per,
            @DefaultValue("7") @QueryParam("rup") int rup, @DefaultValue("30") @QueryParam("nv") int nv,
            @DefaultValue("500") @QueryParam("limite") int limite) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        /* demande 60 : la liste « rayon » est faite des lignes des suggestions de reserve a traiter */
        if ("rayon".equals(type) && !privilegesEnBase.voitSuggestionsReserve(servletRequest)) {
            return Droits.interdit(SuggestionReserveRessource.LIBELLE_VOIR_SUGGESTIONS);
        }
        JSONObject o = service.alerteListe(StringUtils.defaultString(type), per, rup, nv, emplacement(u), limite);
        return Response.ok(o.put("success", !o.optBoolean("erreur", false)).toString()).build();
    }

    /* plan du 27/12, point 7 : ruptures de la periode, a cocher puis a suggerer */
    @EJB
    private rest.service.impl.RupturesASuggererService rupturesASuggerer;

    @GET
    @Path("ruptures")
    public Response ruptures(@QueryParam("jours") Integer jours, @QueryParam("mois") Integer mois,
            @QueryParam("seuil") boolean seuil) {
        TUser u = utilisateur();
        return u == null ? deconnecte()
                : Response.ok(rupturesASuggerer.liste(emplacement(u), jours, mois, seuil).toString()).build();
    }

    @javax.ws.rs.POST
    @Path("ruptures/suggerer")
    @javax.ws.rs.Consumes(MediaType.APPLICATION_JSON)
    public Response suggererRuptures(String corps) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        JSONObject o;
        try {
            o = new JSONObject(StringUtils.defaultString(corps));
        } catch (org.json.JSONException e) {
            o = new JSONObject();
        }
        return Response.ok(rupturesASuggerer.suggerer(u, o.optJSONArray("ids")).toString()).build();
    }

    @EJB
    private rest.service.CaisseService caisseService;

    /** Lecture complete des negatifs pour le PDF (la fenetre en montre 500 au plus). */
    static final int NEGATIFS_PDF_MAX = 100000;

    /**
     * Plan du 21/11 : PDF des articles en stock negatif de l'alerte du tableau de bord (CIP, designation, emplacement,
     * stock), meme liste et meme ordre que la fenetre, sans limite de 500 lignes, avec le total.
     */
    @GET
    @Path("alertes/negatifs/pdf")
    @Produces("application/pdf")
    public Response negatifsPdf() {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        JSONObject o = service.alerteListe("negatifs", 6, 7, 30, emplacement(u), NEGATIFS_PDF_MAX);
        if (o.optBoolean("erreur", false)) {
            return Response.status(500).type(MediaType.APPLICATION_JSON)
                    .entity(new JSONObject().put("success", false).put("msg", "Liste indisponible.").toString())
                    .build();
        }
        org.json.JSONArray a = o.getJSONArray("data");
        java.util.List<String[]> l = new java.util.ArrayList<>();
        long total = 0;
        for (int i = 0; i < a.length(); i++) {
            JSONObject x = a.getJSONObject(i);
            l.add(new String[] { x.optString("cip"), x.optString("libelle"), x.optString("emplacement"),
                    milliers(x.optLong("quantite")) });
            total += x.optLong("quantite");
        }
        l.add(new String[] { "TOTAL", a.length() + " article(s)", "", milliers(total) });
        rest.report.pdf.TableauPdf.Edition e = new rest.report.pdf.TableauPdf.Edition();
        dal.TOfficine off = caisseService.findOfficine();
        e.officine = off != null ? StringUtils.defaultString(off.getStrNOMCOMPLET()) : "";
        e.titre = "ARTICLES EN STOCK NÉGATIF";
        e.sousTitre = "Stock au "
                + java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))
                + " ; " + a.length() + " article(s), du stock le plus négatif au moins négatif";
        e.imprimePar = (StringUtils.defaultString(u.getStrFIRSTNAME()) + " "
                + StringUtils.defaultString(u.getStrLASTNAME())).trim();
        e.entetes = new String[] { "CIP", "Désignation", "Emplacement", "Stock" };
        e.largeurs = new float[] { 12, 52, 26, 10 };
        e.droite = new boolean[] { false, false, false, true };
        return Response.ok(rest.report.pdf.TableauPdf.generer(e, l), "application/pdf")
                .header("Content-Disposition", "inline; filename=stock_negatif_"
                        + LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("dd_MM_yyyy")) + ".pdf")
                .build();
    }

    static String milliers(long v) {
        String s = String.valueOf(Math.abs(v)).replaceAll("\\B(?=(\\d{3})+(?!\\d))", " ");
        return (v < 0 ? "-" : "") + s;
    }

    @javax.ejb.EJB
    private rest.service.impl.AnalyseMargesService analyseMarges;

    /**
     * Plan du 19/11, point 13 : produits qui apportent le plus de marge sur le mois (du 1er au jour choisi), memes
     * regles et memes chiffres que l'onglet « Analyse » des marges ; limite 0 = « Voir plus ».
     */
    @GET
    @Path("top-marges")
    public Response topMarges(@QueryParam("date") String date, @DefaultValue("10") @QueryParam("limite") int limite,
            @DefaultValue("mois") @QueryParam("periode") String periode,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        String e = emplacement(u);
        /* plan du 08/12, point 8 : mois en cours, ou les 2 / 3 derniers mois fermes */
        String p = "2mois".equals(periode) || "3mois".equals(periode) ? periode : "mois";
        LocalDate[] b = rest.service.impl.AnalyseMargesService.periodeTopMarges(j, p);
        return cache("top-marges|" + p + "|" + j + "|" + limite + "|" + e, COURT * 3, frais == 1,
                () -> analyseMarges.topMarges(b[0], b[1], e, limite).put("periode", p));
    }

    /**
     * Plan du 08/12, point 8 : CA net par jour de la semaine (lundi a dimanche) contenant « date », et de la semaine
     * d'avant ; memes ventes que la tuile « CA net du jour ».
     */
    @GET
    @Path("ca-semaine")
    public Response caSemaine(@QueryParam("date") String date, @QueryParam("aujourdhui") String aujourdhui,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        LocalDate lundi = j.minusDays(j.getDayOfWeek().getValue() - 1L);
        /* le « jour » du tableau de bord (celui de ses autres cartes), jamais apres aujourd'hui */
        LocalDate maintenant = LocalDate.now(horloge);
        LocalDate a = aujourdhui == null ? maintenant : jour(aujourdhui);
        LocalDate fin = a.isAfter(maintenant) ? maintenant : a;
        return cache("ca-semaine|" + lundi + "|" + fin, COURT, frais == 1, () -> service.caSemaine(lundi, fin));
    }

    /** Plan du 19/11 : carte « BFR », meme service que le menu ; reservee au droit du menu ; cache de 15 minutes. */
    @javax.ejb.EJB
    private rest.service.impl.BfrService bfr;

    @GET
    @Path("bfr")
    public Response bfr(@DefaultValue("0") @QueryParam("frais") int frais) {
        JSONObject refus = BfrRessource.refus(servletRequest);
        if (refus != null) {
            return Response.ok(refus.toString()).build();
        }
        String e = BfrRessource.emplacement(servletRequest);
        return cache("bfr|" + e, COURT * 15, frais == 1, () -> bfr.calculer(e));
    }

    /*
     * Demande 68 (20/11) : ventes du mois par taux de TVA pour la carte de l'accueil de l'application, en cache court
     * comme top-mois. Memes montants que api/v3/tvas avec typeVente=TOUT, du 1er du mois au jour demande. Cle du cache
     * : le jour (et non le mois) et l'emplacement, pour qu'un jour passe ne serve pas la periode d'un autre.
     */
    @GET
    @Path("tva")
    public Response tva(@QueryParam("date") String date, @DefaultValue("0") @QueryParam("frais") int frais) {
        TUser u = utilisateur();
        if (u == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        String debut = j.withDayOfMonth(1).toString();
        String fin = j.toString();
        return cache("tva|" + j + "|" + emplacement(u), COURT * 3, frais == 1, () -> {
            JSONObject brut;
            if (balanceService.useLastUpdateStats()) {
                brut = balanceService.statistiqueTvaView(rest.service.dto.BalanceParamsDTO.builder().dtEnd(fin)
                        .dtStart(debut).vnoOnly(false).emplacementId(emplacement(u)).build());
            } else {
                commonTasks.dto.Params params = new commonTasks.dto.Params();
                params.setDtEnd(fin);
                params.setDtStart(debut);
                params.setOperateur(u);
                brut = tvaDataService.statistiqueTvaView(params);
            }
            return TvaTableauBord.convertir(brut);
        });
    }

    @GET
    @Path("top-mois")
    public Response topMois(@QueryParam("date") String date, @DefaultValue("5") @QueryParam("limite") int limite,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        return cache("top-mois|" + j + "|" + limite, COURT * 3, frais == 1, () -> service.topMois(j, limite));
    }

    @GET
    @Path("top-jour")
    public Response topJour(@QueryParam("date") String date, @DefaultValue("5") @QueryParam("limite") int limite,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        return cache("top-jour|" + j + "|" + limite, COURT, frais == 1, () -> service.topJour(j, limite));
    }

    @GET
    @Path("grossistes")
    public Response grossistes(@QueryParam("date") String date, @DefaultValue("5") @QueryParam("limite") int limite,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        return cache("grossistes|" + j + "|" + limite, COURT * 2, frais == 1, () -> service.grossistes(j, limite));
    }

    @GET
    @Path("emplacements")
    public Response emplacements(@QueryParam("date") String date, @DefaultValue("5") @QueryParam("limite") int limite,
            @DefaultValue("emplacement") @QueryParam("axe") String axe,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        String a = "famille".equalsIgnoreCase(axe) ? "famille" : "emplacement";
        return cache("emplacements|" + a + "|" + j + "|" + limite, COURT * 3, frais == 1,
                () -> service.emplacements(j, limite, a));
    }

    @GET
    @Path("tiers-payants")
    public Response tiersPayants(@QueryParam("date") String date, @DefaultValue("5") @QueryParam("limite") int limite,
            @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        return cache("tiers-payants|" + j + "|" + limite, COURT * 2, frais == 1, () -> service.tiersPayants(j, limite));
    }

    @GET
    @Path("frequentation")
    public Response frequentation(@QueryParam("date") String date, @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        return cache("frequentation|" + j, COURT * 3, frais == 1, () -> service.frequentation(j));
    }

    /** Carte d'affluence (jour x heure) de la semaine contenant « date » (retour du 24/10). */
    @GET
    @Path("affluence")
    public Response affluence(@QueryParam("date") String date, @DefaultValue("0") @QueryParam("frais") int frais) {
        if (utilisateur() == null) {
            return deconnecte();
        }
        LocalDate j = jour(date);
        return cache("affluence|" + j.minusDays(j.getDayOfWeek().getValue() - 1L), COURT * 3, frais == 1,
                () -> service.affluence(j));
    }
}
