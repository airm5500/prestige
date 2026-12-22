package rest;

import dal.TPrivilege;
import dal.TUser;
import java.lang.management.ManagementFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.inject.Inject;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpSession;
import javax.ws.rs.Consumes;
import javax.ws.rs.DELETE;
import javax.ws.rs.GET;
import javax.ws.rs.POST;
import javax.ws.rs.Path;
import javax.ws.rs.Produces;
import javax.ws.rs.QueryParam;
import javax.ws.rs.core.Response;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.SupportEventService;
import rest.service.impl.serveur.ApplicationMariadb;
import rest.service.impl.serveur.ApplicationPayara;
import rest.service.impl.serveur.CalculReglages;
import rest.service.impl.serveur.CauseArret;
import rest.service.impl.serveur.ConfigPayara;
import rest.service.impl.serveur.FichierMyIni;
import rest.service.impl.serveur.MesureServeur;
import rest.service.impl.serveur.PostesReglages;
import rest.service.impl.serveur.ReglagesServeur;
import rest.service.impl.serveur.ReglagesServeur.Reglage;
import rest.service.impl.serveur.ServeurVieService;
import toolkits.parameters.commonparameter;
import util.CommonUtils;
import util.Constant;

/**
 * STABILITE DU SERVEUR (besoins du 11/10, lot 4), Centre de support. Droit P_SM_SUPPORT_SERVEUR.
 * <ul>
 * <li>GET etat : releve en cours (memoire, fils, processeur, base) et derniere cause d'arret ;</li>
 * <li>GET historique : demarrages et arrets (propre / brutal, cause, conseil) ;</li>
 * <li>GET mesures?heures=&amp;poste= : releves toutes les 2 minutes d'un poste (ce poste par defaut) ;</li>
 * <li>GET reglages : reglages en place et conseilles pour la machine (MariaDB, Payara), bloc my.ini et script asadmin
 * ;</li>
 * <li>POST postes : nombre de postes qui dimensionne les reglages ;</li>
 * <li>POST reglages/mariadb : application a chaud (SET GLOBAL) des reglages de MariaDB, super administrateur ;</li>
 * <li>POST reglages/myini : ecriture des memes reglages dans my.ini (sauvegarde avant), super administrateur ;</li>
 * <li>POST reglages/payara : commandes asadmin lancees detachees puis redemarrage du domaine, verifiees au retour,
 * super administrateur.</li>
 * </ul>
 * Seules les routes d'application modifient la configuration : liste fermee de reglages, trace au journal des
 * evenements.
 */
@Path("v1/support/serveur")
@Produces("application/json")
@Consumes("application/json")
public class SupportServeurRessource {

    static final String DROIT = "P_SM_SUPPORT_SERVEUR";
    private static final Logger LOG = Logger.getLogger(SupportServeurRessource.class.getName());

    @Inject
    private HttpServletRequest servletRequest;
    @EJB
    private ServeurVieService vie;
    @EJB
    private job.SupportWatchdog watchdog;
    @EJB
    private SupportEventService supportEventService;
    @Inject
    private config.AppConfig appConfig;
    @EJB
    private job.PoolReparation poolReparation;

    @SuppressWarnings("unchecked")
    private Response controle() {
        HttpSession s = servletRequest.getSession(false);
        if (s == null || !(s.getAttribute(commonparameter.AIRTIME_USER) instanceof TUser)) {
            return echec(Constant.DECONNECTED_MESSAGE);
        }
        if (!CommonUtils.hasAuthorityByName((List<TPrivilege>) s.getAttribute(commonparameter.USER_LIST_PRIVILEGE),
                DROIT)) {
            return echec("Votre profil ne donne pas accès à la stabilité du serveur.");
        }
        return null;
    }

    private static Response echec(String m) {
        return Response.ok(new JSONObject().put("success", false).put("message", m).toString()).build();
    }

    private static Response ok(JSONObject o) {
        return Response.ok(o.put("success", true).toString()).build();
    }

    private static Object n(Object o) {
        return o == null ? JSONObject.NULL : o;
    }

    @GET
    @Path("etat")
    public Response etat() {
        Response r = controle();
        if (r != null) {
            return r;
        }
        ServeurVieService.Mesure m = MesureServeur.releve();
        long demarrage = ManagementFactory.getRuntimeMXBean().getStartTime();
        Duration d = Duration.ofMillis(System.currentTimeMillis() - demarrage);
        JSONObject o = new JSONObject().put("hote", watchdog.getHote())
                .put("depuis", d.toDays() + " j " + d.toHoursPart() + " h " + d.toMinutesPart() + " min")
                .put("java", System.getProperty("java.version"))
                .put("processeurs", Runtime.getRuntime().availableProcessors()).put("memoireMo", n(m.memoireMo))
                .put("memoireMaxMo", n(m.memoireMaxMo)).put("fils", n(m.fils)).put("filsHttp", n(m.filsHttpActifs))
                .put("cpuServeur", n(m.cpuServeurPct)).put("cpuMachine", n(m.cpuMachinePct))
                .put("ramLibreMo", n(m.ramLibreMo)).put("ramTotaleMo", n(m.ramTotaleMo))
                .put("bddConnexions", n(vie.statutMariadb("Threads_connected")))
                .put("bddActives", n(vie.statutMariadb("Threads_running")))
                .put("bddInterblocages", n(vie.statutMariadb("Innodb_deadlocks")))
                .put("bddUptime", n(vie.statutMariadb("Uptime"))).put("poolMs", poolReparation.tempsReponseMs())
                .put("pool", new JSONObject(poolReparation.etat()))
                /* pontmain (03/12) : trajet vers la base visee par le pool, mesure a l'ouverture de l'ecran */
                .put("bddCible", String.join(":", job.TrajetBase.cibleAffichee()))
                .put("bddTcpMs", n(job.TrajetBase.releveEcran()))
                .put("bddRequeteMs", n(job.TrajetBase.medianeMs(vie::allerRetourMs)))
                .put("role", appConfig == null || appConfig.isServerMode() ? "Serveur" : "Caisse");
        CauseArret.Diagnostic c = watchdog.getDerniereCause();
        if (c != null) {
            o.put("derniereCause", new JSONObject().put("libelle", c.code.libelle).put("explication", c.explication)
                    .put("conseil", c.conseil).put("niveau", c.code.niveau));
        }
        return ok(o);
    }

    @EJB
    private rest.service.impl.serveur.RumService rumService;

    /** Experience utilisateur (RUM) : ecrans et appels les plus lents, erreurs, par poste, evolution. */
    @GET
    @Path("rum")
    public Response rum(@QueryParam("heures") Integer heures, @QueryParam("poste") String poste) {
        Response r = controle();
        if (r != null) {
            return r;
        }
        return ok(rumService.synthese(heures == null ? 24 : heures, poste).put("heures", heures == null ? 24 : heures));
    }

    @GET
    @Path("historique")
    public Response historique(@QueryParam("limit") Integer limit) {
        Response r = controle();
        if (r != null) {
            return r;
        }
        JSONArray a = vie.historique(limit == null ? 100 : limit);
        return ok(new JSONObject().put("data", a).put("total", a.length()));
    }

    @GET
    @Path("mesures")
    public Response mesures(@QueryParam("heures") Integer heures, @QueryParam("poste") String poste) {
        Response r = controle();
        if (r != null) {
            return r;
        }
        int h = heures == null ? 24 : heures;
        String ici = watchdog.getHote();
        String choisi = StringUtils.isBlank(poste) ? ici : poste;
        JSONArray a = vie.mesures(h, choisi);
        JSONArray postes = new JSONArray();
        java.util.List<String> vus = vie.postesMesures(h);
        if (!vus.contains(ici)) {
            vus.add(0, ici);
        }
        for (String p : vus) {
            postes.put(new JSONObject().put("hote", p).put("courant", p.equals(ici)));
        }
        return ok(new JSONObject().put("data", a).put("total", a.length()).put("poste", choisi).put("postes", postes));
    }

    private int postes() {
        try {
            return Math.max(1, Math.min(200, Integer.parseInt(StringUtils
                    .defaultIfBlank(supportEventService.getParameter("SUPPORT_SERVEUR_POSTES"), "10").trim())));
        } catch (NumberFormatException e) {
            return 10;
        }
    }

    private static String barres(java.nio.file.Path p) {
        return p == null ? "" : p.toAbsolutePath().toString().replace('\\', '/');
    }

    private static JSONObject json(Reglage x) {
        return new JSONObject().put("domaine", x.domaine).put("cle", x.cle).put("libelle", x.libelle)
                .put("actuel", StringUtils.defaultString(x.actuel))
                .put("conseille", StringUtils.defaultString(x.conseille)).put("niveau", x.niveau.name())
                .put("explication", StringUtils.defaultString(x.explication))
                .put("ligne", StringUtils.defaultString(x.ligne))
                /* Tenena, 17/12 : bouton et nombre annonce = ce que le serveur lancera vraiment */
                .put("applicable", ApplicationPayara.applicable(x));
    }

    /** Reglages en place et conseilles (MariaDB, Payara) : base commune de la lecture et de l'application. */
    private CalculReglages calcul() throws java.io.IOException {
        return CalculReglages.calculer(postes(), vie.variablesMariadb(),
                appConfig == null || appConfig.estDeclareServeur(), watchdog.getHote(),
                barres(watchdog.getStorageBase().resolve("dumps")), barres(watchdog.dossierLogs()));
    }

    /** Droits du compte de l'application pour SET GLOBAL ; message si on ne sait pas les lire. */
    private ApplicationMariadb.Droits droitsMariadb(CalculReglages c) {
        try {
            return ApplicationMariadb.droits(vie.droitsCompte(), c.variables.get("version"), vie.compteBase());
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "droits du compte MariaDB", e);
            return ApplicationMariadb.droits(new ArrayList<>(), c.variables.get("version"), "?");
        }
    }

    @GET
    @Path("reglages")
    public Response reglages() {
        Response r = controle();
        if (r != null) {
            return r;
        }
        try {
            CalculReglages c = calcul();
            List<Reglage> l = c.tous;
            relever(c);
            JSONArray a = new JSONArray();
            for (Reglage x : l) {
                a.put(json(x));
            }
            JSONObject o = new JSONObject().put("data", a).put("postes", c.postes)
                    .put("ram", ReglagesServeur.taille(c.ram))
                    .put("processeurs", Runtime.getRuntime().availableProcessors()).put("payaraLu", c.payara.lu)
                    .put("myIni", ReglagesServeur.blocMyIni(l))
                    .put("asadmin", c.payara.lu ? ConfigPayara.script(c.payaraReglages, c.domaine.nom) : "")
                    .put("mariadb", StringUtils.defaultString(c.variables.get("version"))).put("serveur", c.serveur)
                    .put("mariadbLocale", c.mariadbLocale).put("superAdmin", superAdmin());
            if (c.mariadbLocale && superAdmin()) {
                ApplicationMariadb.Droits d = droitsMariadb(c);
                o.put("droitsMariadb", new JSONObject().put("ok", d.ok).put("message", d.message));
                o.put("fichierMyIni", etatMyIni(c));
            }
            if (c.payara.lu && superAdmin()) {
                o.put("payara", retourPayara(c));
            }
            return ok(o);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "reglages du serveur", e);
            return echec("Lecture des réglages impossible : " + e.getClass().getSimpleName());
        }
    }

    /** Ligne de ce poste dans la liste des postes (demande du 02/11) ; un echec n'empeche pas l'ecran. */
    private void relever(CalculReglages c) {
        try {
            vie.enregistrerPoste(watchdog.ligneDuPoste(c));
        } catch (RuntimeException e) {
            LOG.log(Level.FINE, "releve du poste", e);
        }
    }

    /**
     * Reglages de Payara de chaque poste releve (serveur et caisses qui ont leur propre Payara), avec les alertes
     * d'ensemble (demande du 02/11). Lecture seule.
     */
    @GET
    @Path("machines")
    public Response machines() {
        Response r = controle();
        if (r != null) {
            return r;
        }
        try {
            List<PostesReglages.Poste> postes = vie.postes();
            java.time.LocalDateTime maintenant = java.time.LocalDateTime.now();
            PostesReglages.renommes(postes); /* demande du 09/12, point 4 : « Renommé en ... » sur l'ancienne ligne */
            JSONArray a = new JSONArray();
            for (PostesReglages.Poste p : postes) {
                a.put(p.json(maintenant).put("superAdmin", superAdmin()).put("courant",
                        p.hote.equals(watchdog.getHote()) && p.domaine.equals(ApplicationPayara.domaine(
                                StringUtils.defaultString(System.getProperty("com.sun.aas.instanceRoot"), "domain1"),
                                "").nom)));
            }
            int max = -1;
            try {
                max = Integer.parseInt(StringUtils.defaultString(vie.variablesMariadb().get("max_connections"), "-1"));
            } catch (NumberFormatException e) {
                max = -1;
            }
            int declares = postes();
            return ok(new JSONObject().put("data", a).put("total", a.length()).put("postes", declares)
                    .put("maxConnexions", max)
                    /* un seul serveur par reseau (retour du 03/11) : ce Payara lance-t-il les taches planifiees ? */
                    .put("tachesIci", appConfig == null || appConfig.isServerMode())
                    .put("declareServeur", appConfig == null || appConfig.estDeclareServeur())
                    .put("alertes", new JSONArray(PostesReglages.alertes(postes, declares, max, maintenant))));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "reglages des postes", e);
            return echec("Lecture des postes impossible : " + e.getClass().getSimpleName());
        }
    }

    /**
     * Retour du 30/11 : retire de la liste un poste renomme ou retire (sa ligne reste sinon sous l'ancien nom). Super
     * administrateur ; jamais le poste qui affiche l'ecran (il se releverait aussitot). Un poste encore en marche
     * reapparait a son prochain releve (dans l'heure).
     */
    @DELETE
    @Path("machines")
    public Response retirerMachine(@QueryParam("hote") String hote, @QueryParam("domaine") String domaine) {
        Response r = controleApplication();
        if (r != null) {
            return r;
        }
        if (StringUtils.isBlank(hote) || StringUtils.isBlank(domaine)) {
            return echec("Poste non précisé.");
        }
        if (hote.equals(watchdog.getHote())) {
            return echec("C'est le poste qui affiche l'écran : il ne peut pas être retiré.");
        }
        try {
            int n = vie.retirerPoste(hote, domaine);
            LOG.log(Level.INFO, "Poste retire de la liste des postes : {0} ({1})", new Object[] { hote, domaine });
            return ok(new JSONObject().put("retires", n));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "retrait d'un poste", e);
            return echec("Retrait impossible : " + e.getClass().getSimpleName());
        }
    }

    @EJB
    private rest.service.LogService logService;
    @EJB
    private rest.service.impl.serveur.RapportJourService rapportJour;

    /** Periode Du / Au (AAAA-MM-JJ), au plus 31 jours, jamais dans le futur ; null si refusee. */
    static java.time.LocalDate[] periode(String du, String au, java.time.LocalDate aujourdhui) {
        try {
            java.time.LocalDate d = du == null || du.isEmpty() ? aujourdhui : java.time.LocalDate.parse(du);
            java.time.LocalDate a = au == null || au.isEmpty() ? d : java.time.LocalDate.parse(au);
            if (a.isAfter(aujourdhui)) {
                a = aujourdhui;
            }
            if (d.isAfter(a) || java.time.temporal.ChronoUnit.DAYS.between(d,
                    a) >= rest.service.impl.serveur.RapportJourService.JOURS_MAX_PERIODE) {
                return null;
            }
            return new java.time.LocalDate[] { d, a };
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * Etape D du plan des sondes (16/12) : rapport du jour de ce Payara, une ligne par jour et par poste sur la periode
     * (31 jours au plus).
     */
    @GET
    @Path("rapport-jour")
    public Response rapportPeriode(@javax.ws.rs.QueryParam("du") String du, @javax.ws.rs.QueryParam("au") String au) {
        Response c = controle();
        if (c != null) {
            return c;
        }
        java.time.LocalDate[] p = periode(du, au, java.time.LocalDate.now());
        if (p == null) {
            return echec("Période refusée : du ... au ..., 31 jours au plus.");
        }
        return ok(rapportJour.periode(p[0], p[1]));
    }

    /** Rapport complet d'un jour. */
    @GET
    @Path("rapport-jour/{jour}")
    public Response rapportDuJour(@javax.ws.rs.PathParam("jour") String jour) {
        Response c = controle();
        if (c != null) {
            return c;
        }
        java.time.LocalDate[] p = periode(jour, jour, java.time.LocalDate.now());
        if (p == null) {
            return echec("Jour refusé.");
        }
        return ok(new JSONObject().put("rapport", rapportJour.rapport(p[0])));
    }

    /** Rapports de la periode en une page HTML a telecharger. */
    @GET
    @Path("rapport-jour-telecharger")
    @Produces("text/html")
    public Response rapportTelecharger(@javax.ws.rs.QueryParam("du") String du,
            @javax.ws.rs.QueryParam("au") String au) {
        Response c = controle();
        if (c != null) {
            return Response.status(Response.Status.FORBIDDEN).build();
        }
        java.time.LocalDate[] p = periode(du, au, java.time.LocalDate.now());
        if (p == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        java.util.List<JSONObject> l = new java.util.ArrayList<>();
        for (java.time.LocalDate j = p[0]; !j.isAfter(p[1]); j = j.plusDays(1)) {
            l.add(rapportJour.rapport(j));
        }
        String machine = job.PosteLocal.nomMachine();
        return Response.ok(rest.service.impl.serveur.RapportJourHtml.html(l, machine), "text/html; charset=utf-8")
                .header("Content-Disposition", "attachment; filename=\"rapport-du-jour-" + machine + "-" + p[0]
                        + (p[0].equals(p[1]) ? "" : "-au-" + p[1]) + ".html\"")
                .build();
    }

    @EJB
    private rest.service.impl.serveur.RapportCaissesService rapportsCaisses;

    /**
     * Demande du 19/12 : caisses a Payara propre dont le rapport du jour est lu au serveur (adresse, port, nom). La cle
     * partagee n'est jamais renvoyee : seulement si elle est prete.
     */
    @GET
    @Path("rapports-caisses/liste")
    public Response listeCaisses() {
        Response c = controle();
        if (c != null) {
            return c;
        }
        return ok(new JSONObject()
                .put("caisses", rest.service.impl.serveur.RapportCaisses.versJson(rapportsCaisses.caisses()))
                .put("clePrete", rapportsCaisses.jetonPret()));
    }

    @POST
    @Path("rapports-caisses/liste")
    public Response enregistrerCaisses(String corps) {
        Response c = controle();
        if (c != null) {
            return c;
        }
        try {
            /*
             * controle ici : une erreur de saisie levee dans l'EJB arriverait enveloppee (EJBException) ; un corps sans
             * liste est refuse (retour de Codex du 19/12 : « {} » effacait la liste)
             */
            rest.service.impl.serveur.RapportCaisses.listeDuCorps(corps);
            java.util.List<rest.service.impl.serveur.RapportCaisses.Caisse> l = rapportsCaisses
                    .enregistrerCaisses(new JSONObject(corps).getJSONArray("caisses"));
            LOG.log(Level.INFO, "Liste des caisses des rapports du jour : {0} caisse(s), par {1}",
                    new Object[] { l.size(), utilisateur() == null ? "?" : utilisateur().getStrLOGIN() });
            return ok(new JSONObject().put("caisses", rest.service.impl.serveur.RapportCaisses.versJson(l))
                    .put("clePrete", rapportsCaisses.jetonPret()));
        } catch (IllegalArgumentException e) {
            return echec(e.getMessage());
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "liste des caisses", e);
            return echec("Enregistrement impossible : " + e.getClass().getSimpleName());
        }
    }

    /** Rapport du jour du serveur et des caisses de la liste, une ligne par jour, par poste et par source. */
    @GET
    @Path("rapports-caisses")
    public Response rapportsCaisses(@QueryParam("du") String du, @QueryParam("au") String au) {
        Response c = controle();
        if (c != null) {
            return c;
        }
        java.time.LocalDate[] p = periode(du, au, java.time.LocalDate.now());
        if (p == null) {
            return echec("Période refusée : du ... au ..., 31 jours au plus.");
        }
        return ok(rapportsCaisses.periode(p[0], p[1]));
    }

    /** Rapport complet d'un jour d'une source (serveur ou caisse de la liste). */
    @GET
    @Path("rapports-caisses/jour")
    public Response rapportCaisseDuJour(@QueryParam("jour") String jour, @QueryParam("source") String source) {
        Response c = controle();
        if (c != null) {
            return c;
        }
        java.time.LocalDate[] p = periode(jour, jour, java.time.LocalDate.now());
        if (p == null) {
            return echec("Jour refusé.");
        }
        JSONObject r = rapportsCaisses.jour(source, p[0]);
        if (r == null) {
            return echec("Caisse inconnue : elle n'est plus dans la liste.");
        }
        return Response.ok(r.toString()).build();
    }

    /** Page HTML de la periode : serveur puis caisses. */
    @GET
    @Path("rapports-caisses-telecharger")
    @Produces("text/html")
    public Response rapportsCaissesTelecharger(@QueryParam("du") String du, @QueryParam("au") String au) {
        Response c = controle();
        if (c != null) {
            return Response.status(Response.Status.FORBIDDEN).build();
        }
        java.time.LocalDate[] p = periode(du, au, java.time.LocalDate.now());
        if (p == null) {
            return Response.status(Response.Status.BAD_REQUEST).build();
        }
        String machine = job.PosteLocal.nomMachine();
        return Response.ok(rapportsCaisses.html(p[0], p[1]), "text/html; charset=utf-8")
                .header("Content-Disposition", "attachment; filename=\"rapports-caisses-" + machine + "-" + p[0]
                        + (p[0].equals(p[1]) ? "" : "-au-" + p[1]) + ".html\"")
                .build();
    }

    @EJB
    private rest.service.impl.securite.SecuriteBaseService securite;

    /* ------------------------------------------------------------ cas 4, lot 4.B : onglet « Securite » */

    /**
     * Etat de la protection du mot de passe de la base (super administrateur ; {actif: false} quand KEY_SECURITE_BASE
     * vaut 0 : l'onglet n'existe pas). Jamais une valeur de mot de passe.
     */
    @GET
    @Path("securite/etat")
    public Response securiteEtat() {
        Response r = controleApplication();
        if (r != null) {
            return r;
        }
        try {
            return ok(securite.etat());
        } catch (Exception e) {
            LOG.log(Level.WARNING, "etat de la securite", e);
            return echec("État illisible : " + e.getClass().getSimpleName());
        }
    }

    /**
     * Q4.1 : droit de l'ecran, super administrateur, securite active et mot de passe de session re-saisi (corps
     * {motDePasseSession}) ; un refus est journalise.
     */
    private Response controleSecurite(JSONObject in, String action) {
        Response r = controleApplication();
        if (r != null) {
            return r;
        }
        if (!securite.actif()) {
            return echec("Sécurité de la base inactive (paramètre KEY_SECURITE_BASE).");
        }
        TUser u = utilisateur();
        String m = securite.verifierMotDePasseSession(u.getStrLOGIN(), u.getStrPASSWORD(),
                in.optString("motDePasseSession", ""));
        if (m != null) {
            securite.journaliser(u.getStrLOGIN(), action, "REFUSE", "mot de passe de session : " + m);
            return echec(m);
        }
        return null;
    }

    private static Response resultatSecurite(rest.service.impl.securite.RotationMotDePasse.Resultat r) {
        JSONObject o = new JSONObject().put("success", r.ok).put("message", r.message)
                .put("retourArriere", r.retourArriere).put("incoherent", r.incoherent).put("redemarrage", r.redemarrage)
                .put("etapes", new JSONArray(r.etapes));
        return Response.ok(o.toString()).build();
    }

    /**
     * Rotation du mot de passe de la base en un appel : corps {motDePasseSession, compteRotation, motDePasseRotation,
     * mode: GENERER|SAISIR, nouveauMotDePasse?, confirmation?}. Le compte de rotation n'est ni garde ni journalise
     * (Q4.2) ; la valeur du nouveau mot de passe ne revient jamais.
     */
    @POST
    @Path("securite/rotation")
    public Response securiteRotation(String corps) {
        JSONObject in = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
        Response r = controleSecurite(in, "ROTATION");
        if (r != null) {
            return r;
        }
        rest.service.impl.securite.SecuriteBaseService.Demande d = new rest.service.impl.securite.SecuriteBaseService.Demande();
        d.login = utilisateur().getStrLOGIN();
        d.compteRotation = StringUtils.trimToEmpty(in.optString("compteRotation", ""));
        d.motDePasseRotation = in.optString("motDePasseRotation", "");
        d.mode = in.optString("mode", "GENERER");
        d.nouveau = in.optString("nouveauMotDePasse", "");
        d.confirmation = in.optString("confirmation", "");
        return resultatSecurite(securite.rotation(d));
    }

    /** Alias Payara pose sur le pool (S2) : corps {motDePasseSession}. */
    @POST
    @Path("securite/alias")
    public Response securiteAlias(String corps) {
        JSONObject in = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
        Response r = controleSecurite(in, "ALIAS");
        if (r != null) {
            return r;
        }
        return resultatSecurite(securite.alias(utilisateur().getStrLOGIN()));
    }

    /** Purge des copies domain.xml.avant-prestige-* : corps {motDePasseSession}. */
    @POST
    @Path("securite/purger-copies")
    public Response securitePurgerCopies(String corps) {
        JSONObject in = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
        Response r = controleSecurite(in, "PURGE_COPIES");
        if (r != null) {
            return r;
        }
        int[] n = securite.purgerCopies(utilisateur().getStrLOGIN());
        return ok(new JSONObject().put("supprimees", n[0]).put("restantes", n[1]).put("message", n[0]
                + " copie(s) supprimée(s)" + (n[1] > 0 ? ", " + n[1] + " non supprimée(s) (droits ?)" : "") + "."));
    }

    private TUser utilisateur() {
        HttpSession s = servletRequest.getSession(false);
        Object u = s == null ? null : s.getAttribute(commonparameter.AIRTIME_USER);
        return u instanceof TUser ? (TUser) u : null;
    }

    private boolean superAdmin() {
        return bll.userManagement.user.estSuperAdmin(utilisateur());
    }

    /** Application des reglages : droit de l'ecran ET super administrateur. */
    private Response controleApplication() {
        Response r = controle();
        if (r != null) {
            return r;
        }
        return superAdmin() ? null : echec("Réservé au super administrateur.");
    }

    private static String cause(Throwable e) {
        Throwable t = e;
        while (t.getCause() != null && t.getCause() != t) {
            t = t.getCause();
        }
        return StringUtils.defaultIfBlank(t.getMessage(), t.getClass().getSimpleName());
    }

    /**
     * Application A CHAUD des reglages de MariaDB a ajuster (SET GLOBAL), liste fermee : corps {cles: [...]} pour en
     * choisir une partie (toutes sinon). Les reglages fixes au demarrage sont laisses a my.ini. Chaque reglage, avant
     * puis apres, est trace au journal des evenements.
     */
    @POST
    @Path("reglages/mariadb")
    public Response appliquerMariadb(String corps) {
        Response r = controleApplication();
        if (r != null) {
            return r;
        }
        try {
            JSONObject in = new JSONObject(StringUtils.defaultIfBlank(corps, "{}"));
            java.util.Set<String> choix = null;
            if (in.has("cles")) {
                choix = new java.util.HashSet<>();
                JSONArray cles = in.getJSONArray("cles");
                for (int i = 0; i < cles.length(); i++) {
                    choix.add(cles.optString(i));
                }
            }
            CalculReglages c = calcul();
            if (!c.mariadbLocale) {
                return echec("MariaDB n'est pas sur cette machine : ses réglages se font sur le serveur de base.");
            }
            ApplicationMariadb.Droits d = droitsMariadb(c);
            if (!d.ok) {
                return ok(new JSONObject().put("success", false).put("droits", false).put("message", d.message));
            }
            List<ApplicationMariadb.Action> actions = ApplicationMariadb.preparer(c.tous, c.variables, choix);
            if (actions.isEmpty()) {
                return echec("Aucun réglage de MariaDB à ajuster.");
            }
            for (ApplicationMariadb.Action a : actions) {
                if (a.etat != ApplicationMariadb.Etat.A_FAIRE) {
                    continue;
                }
                try {
                    vie.appliquerVariable(a.cle, a.valeur);
                    a.etat = ApplicationMariadb.Etat.APPLIQUE;
                    a.apres = ApplicationMariadb.lisible(a.cle, vie.variableMariadb(a.cle));
                } catch (RuntimeException e) {
                    a.etat = ApplicationMariadb.Etat.ECHEC;
                    a.message = cause(e);
                }
            }
            TUser u = utilisateur();
            String detail = ApplicationMariadb.journal(actions);
            logService.journaliserSansRisque(u, "MARIADB",
                    "Réglages de MariaDB appliqués à chaud depuis le Centre de support par " + u.getStrLOGIN(),
                    dal.enumeration.TypeLog.REGLAGE_SERVEUR, "mariadb", detail);
            JSONArray a = new JSONArray();
            boolean redimension = false;
            for (ApplicationMariadb.Action x : actions) {
                redimension |= x.long_ && x.etat == ApplicationMariadb.Etat.APPLIQUE;
                a.put(new JSONObject().put("cle", x.cle).put("libelle", x.libelle).put("avant", x.avant)
                        .put("apres", StringUtils.defaultString(x.apres)).put("conseille", x.valeurLisible())
                        .put("etat", x.etat.name()).put("message", StringUtils.defaultString(x.message))
                        .put("refus", StringUtils.defaultString(x.refus))
                        .put("avertissement", StringUtils.defaultString(x.avertissement)));
            }
            return ok(new JSONObject().put("data", a).put("redimensionnement", redimension
                    ? StringUtils.defaultString(vie.statutTexteMariadb("Innodb_buffer_pool_resize_status")) : ""));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "application des reglages de MariaDB", e);
            return echec("Application impossible : " + e.getClass().getSimpleName());
        }
    }

    /** Une seule ecriture de my.ini a la fois. */
    private static final Object VERROU_MY_INI = new Object();

    private static java.nio.file.Path cheminMyIni(CalculReglages c) {
        String d = c.variables.get("datadir");
        return StringUtils.isBlank(d) ? null : FichierMyIni.chemin(d);
    }

    /** my.ini : chemin, structure comprise ou non, lignes a changer (lecture seule). */
    private JSONObject etatMyIni(CalculReglages c) {
        JSONObject o = new JSONObject();
        java.nio.file.Path p = cheminMyIni(c);
        if (p == null || !Files.isRegularFile(p)) {
            return o.put("chemin", p == null ? "" : p.toString()).put("refus",
                    "my.ini introuvable dans le dossier des données de MariaDB" + (p == null ? "" : " (" + p + ")")
                            + " : bloc à reporter à la main.");
        }
        try {
            String t = new String(Files.readAllBytes(p), StandardCharsets.ISO_8859_1);
            FichierMyIni.Resultat r = FichierMyIni.appliquer(t,
                    FichierMyIni.valeurs(c.tous, c.variables, t, vie.variablesPoseesAChaud(), null));
            JSONArray cles = new JSONArray();
            if (r.refus == null) {
                r.changements.forEach(x -> cles.put(x.cle));
            }
            return o.put("chemin", p.toString()).put("refus", StringUtils.defaultString(r.refus))
                    .put("changements", cles.length()).put("cles", cles);
        } catch (java.io.IOException e) {
            return o.put("chemin", p.toString()).put("refus", "my.ini illisible : " + e.getMessage());
        }
    }

    /**
     * Ecriture DURABLE des reglages conseilles de MariaDB dans my.ini (dossier des donnees, MariaDB sur cette machine
     * seulement) : cles de la liste fermee, fichier sauvegarde avant, refus si sa structure n'est pas comprise. MariaDB
     * n'est jamais redemarre : les valeurs prennent effet a son prochain demarrage.
     */
    @POST
    @Path("reglages/myini")
    public Response ecrireMyIni(String corps) {
        Response r = controleApplication();
        if (r != null) {
            return r;
        }
        try {
            CalculReglages c = calcul();
            if (!c.mariadbLocale) {
                return echec("MariaDB n'est pas sur cette machine : son my.ini se modifie sur le serveur de base.");
            }
            java.nio.file.Path p = cheminMyIni(c);
            if (p == null) {
                return echec("Dossier des données de MariaDB inconnu : bloc à reporter à la main.");
            }
            FichierMyIni.Ecriture e;
            synchronized (VERROU_MY_INI) {
                String t = Files.isRegularFile(p) ? new String(Files.readAllBytes(p), StandardCharsets.ISO_8859_1) : "";
                e = FichierMyIni.ecrire(p,
                        FichierMyIni.valeurs(c.tous, c.variables, t, vie.variablesPoseesAChaud(),
                                choix(new JSONObject(StringUtils.defaultIfBlank(corps, "{}")))),
                        java.time.LocalDateTime.now()
                                .format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss")));
            }
            TUser u = utilisateur();
            boolean ecrit = e.refus == null && e.sauvegarde != null;
            if (ecrit || e.refus != null) {
                logService.journaliserSansRisque(u, "MY_INI",
                        (ecrit ? "my.ini modifié" : "my.ini non modifié (refus)") + " depuis le Centre de support par "
                                + u.getStrLOGIN(),
                        dal.enumeration.TypeLog.REGLAGE_SERVEUR, "my.ini", FichierMyIni.journal(e));
            }
            if (e.refus != null) {
                return ok(new JSONObject().put("success", false).put("message", e.refus).put("chemin", p.toString()));
            }
            JSONArray a = new JSONArray();
            for (FichierMyIni.Changement x : e.resultat.changements) {
                a.put(new JSONObject().put("cle", x.cle).put("libelle", x.cle)
                        .put("avant", x.avant == null ? "absent" : x.avant).put("apres", x.apres)
                        .put("conseille", x.apres).put("etat", "APPLIQUE"));
            }
            return ok(new JSONObject().put("data", a).put("chemin", p.toString())
                    .put("sauvegarde", e.sauvegarde == null ? "" : e.sauvegarde.toString()).put("message",
                            ecrit ? "Pris en compte au prochain redémarrage de MariaDB (Prestige ne le redémarre pas)."
                                    : "my.ini contient déjà les réglages conseillés."));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "ecriture de my.ini", e);
            return echec("Écriture impossible : " + e.getClass().getSimpleName());
        }
    }

    /* ------------------------------------------------------------ Payara : script asadmin lance detache */

    private static final boolean WINDOWS = System.getProperty("os.name", "").toLowerCase(java.util.Locale.ROOT)
            .contains("win");
    /** Au-dela, une application lancee sans redemarrage constate est consideree en echec. */
    private static final long ATTENTE_MAX_MS = 10 * 60 * 1000L;

    /** Dossier des scripts, journaux et etats de CE domaine (le stockage est commun aux domaines du poste). */
    private java.nio.file.Path dossierPayara(CalculReglages c) throws java.io.IOException {
        java.nio.file.Path d = watchdog.getStorageBase().resolve("reglages-payara").resolve(c.domaine.nom);
        Files.createDirectories(d);
        return d;
    }

    private static String asadmin() {
        String r = System.getProperty("com.sun.aas.installRoot");
        if (r == null) {
            return null;
        }
        java.nio.file.Path p = Paths.get(r, "bin", WINDOWS ? "asadmin.bat" : "asadmin");
        return Files.isRegularFile(p) ? p.toAbsolutePath().toString() : null;
    }

    /** Lance un programme sans entree (aucune question possible), {code, sortie} ; code -1 si le delai est depasse. */
    private static Object[] executer(List<String> commande, int secondes) throws Exception {
        java.nio.file.Path sortie = Files.createTempFile("prestige-asadmin", ".txt");
        try {
            Process p = new ProcessBuilder(commande).redirectErrorStream(true)
                    .redirectInput(ProcessBuilder.Redirect.from(new java.io.File(WINDOWS ? "NUL" : "/dev/null")))
                    .redirectOutput(sortie.toFile()).start();
            boolean fini = p.waitFor(secondes, java.util.concurrent.TimeUnit.SECONDS);
            if (!fini) {
                p.destroyForcibly();
            }
            return new Object[] { fini ? p.exitValue() : -1,
                    new String(Files.readAllBytes(sortie), StandardCharsets.ISO_8859_1) };
        } finally {
            Files.deleteIfExists(sortie);
        }
    }

    private static String fin(java.nio.file.Path f, int lignes) {
        try {
            List<String> l = Files.readAllLines(f, StandardCharsets.ISO_8859_1);
            return String.join("\n", l.subList(Math.max(0, l.size() - lignes), l.size()));
        } catch (java.io.IOException e) {
            return "";
        }
    }

    private static JSONObject lireJson(java.nio.file.Path f) throws java.io.IOException {
        return new JSONObject(new String(Files.readAllBytes(f), StandardCharsets.UTF_8));
    }

    private static void ecrireJson(java.nio.file.Path f, JSONObject o) throws java.io.IOException {
        Files.write(f, o.toString(1).getBytes(StandardCharsets.UTF_8));
    }

    private static java.util.Set<String> choix(JSONObject in) {
        if (!in.has("cles")) {
            return null;
        }
        java.util.Set<String> s = new java.util.HashSet<>();
        JSONArray a = in.getJSONArray("cles");
        for (int i = 0; i < a.length(); i++) {
            s.add(a.optString(i));
        }
        return s;
    }

    /**
     * Retour d'une application de Payara : apres le redemarrage du domaine, les reglages relus sont compares a ceux
     * attendus (une fois, trace au journal) ; dernier resultat garde pour l'ecran.
     */
    private JSONObject retourPayara(CalculReglages c) {
        JSONObject o = new JSONObject().put("domaine", c.domaine.nom).put("lancement", WINDOWS && asadmin() != null);
        try {
            java.nio.file.Path d = dossierPayara(c), att = d.resolve("en-attente.json"),
                    der = d.resolve("dernier-resultat.json");
            if (Files.isRegularFile(att)) {
                JSONObject a = lireJson(att);
                long lance = a.getLong("horodatage");
                java.nio.file.Path journal = Paths.get(a.getString("journal"));
                if (ManagementFactory.getRuntimeMXBean().getStartTime() > lance) {
                    Map<String, String> attendu = new java.util.LinkedHashMap<>();
                    JSONObject at = a.getJSONObject("attendu"), av = a.getJSONObject("avant");
                    for (String k : at.keySet()) {
                        attendu.put(k, at.getString(k));
                    }
                    JSONArray l = new JSONArray();
                    StringBuilder detail = new StringBuilder(
                            "Lancé le " + a.getString("lance") + " par " + a.getString("login") + "\n");
                    int pris = 0;
                    for (ApplicationPayara.Verification v : ApplicationPayara.verifier(attendu, c.payaraReglages)) {
                        pris += v.pris ? 1 : 0;
                        l.put(new JSONObject().put("cle", v.cle).put("libelle", v.libelle)
                                .put("avant", av.optString(v.cle, "?")).put("attendu", v.attendu)
                                .put("actuel", v.actuel).put("pris", v.pris));
                        detail.append(v.cle).append(" : ").append(av.optString(v.cle, "?")).append(" -> ")
                                .append(v.actuel).append(v.pris ? "" : " (non pris, attendu " + v.attendu + ")")
                                .append('\n');
                    }
                    JSONObject res = new JSONObject().put("lance", a.getString("lance"))
                            .put("verifie", java.time.LocalDateTime.now().withNano(0).toString().replace('T', ' '))
                            .put("login", a.getString("login")).put("reglages", l).put("pris", pris)
                            .put("total", l.length()).put("sauvegarde", a.optString("sauvegarde"))
                            .put("journal", pris == l.length() ? "" : fin(journal, 15));
                    ecrireJson(der, res);
                    Files.delete(att);
                    TUser u = utilisateur();
                    logService.journaliserSansRisque(u, "PAYARA",
                            "Réglages de Payara vérifiés après le redémarrage : " + pris + " / " + l.length() + " pris",
                            dal.enumeration.TypeLog.REGLAGE_SERVEUR, "payara", detail.toString());
                } else {
                    boolean perime = System.currentTimeMillis() - lance > ATTENTE_MAX_MS;
                    o.put("enCours", new JSONObject().put("lance", a.getString("lance")).put("perime", perime)
                            .put("journal", perime ? fin(journal, 15) : ""));
                    if (perime) {
                        Files.move(att, d.resolve("sans-redemarrage-" + lance + ".json"));
                    }
                }
            }
            if (Files.isRegularFile(der)) {
                o.put("dernier", lireJson(der));
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "retour des reglages de Payara", e);
        }
        return o;
    }

    private static Response aCopier(String message, String script) {
        return ok(new JSONObject().put("success", false).put("aCopier", true).put("message", message).put("script",
                script));
    }

    /**
     * Application des reglages de Payara : commandes asadmin de la liste fermee (corps {cles: [...]} pour en choisir
     * une partie), domain.xml sauvegarde, script lance dans un processus detache qui redemarre le domaine en cours ;
     * verification au retour ({@link #retourPayara}). Si asadmin demande un mot de passe ou ne peut pas etre lance par
     * le compte du service, rien n'est change et le script reste a copier.
     */
    @POST
    @Path("reglages/payara")
    public Response appliquerPayara(String corps) {
        Response r = controleApplication();
        if (r != null) {
            return r;
        }
        try {
            CalculReglages c = calcul();
            if (!c.payara.lu) {
                return echec("Configuration de Payara illisible.");
            }
            List<ApplicationPayara.Commande> commandes = ApplicationPayara.commandes(c.payaraReglages,
                    choix(new JSONObject(StringUtils.defaultIfBlank(corps, "{}"))));
            String script = ConfigPayara.script(c.payaraReglages, c.domaine.nom);
            /*
             * Tenena, 17/12 : ce que Prestige ne sait pas appliquer est nomme, jamais ecarte en silence ; rappel de
             * tout le poste (l'ecran n'envoie que des reglages applicables), certains sans commande a copier.
             */
            List<String> aLaMain = ApplicationPayara.ecartes(c.payaraReglages, null);
            String resteAFaire = aLaMain.isEmpty() ? ""
                    : " Réglages de ce poste que Prestige ne peut pas appliquer lui-même (à faire à la main) : "
                            + String.join(", ", aLaMain) + ".";
            if (commandes.isEmpty()) {
                return echec("Aucun réglage de Payara à appliquer par Prestige." + resteAFaire);
            }
            java.nio.file.Path d = dossierPayara(c), att = d.resolve("en-attente.json");
            if (Files.isRegularFile(att)
                    && System.currentTimeMillis() - lireJson(att).getLong("horodatage") < ATTENTE_MAX_MS) {
                return echec("Une application est déjà en cours : Payara va redémarrer.");
            }
            String asadmin = asadmin();
            if (asadmin == null || !WINDOWS) {
                return aCopier("Lancement automatique d'asadmin impossible sur ce poste : script à copier.", script);
            }
            /* asadmin repond-il sans mot de passe, et le compte du service peut-il le lancer ? */
            Object[] essai;
            try {
                essai = executer(java.util.Arrays.asList(asadmin, "--interactive=false", "--port",
                        String.valueOf(c.domaine.portAdmin), "get",
                        "configs.config.server-config.thread-pools.thread-pool.http-thread-pool.max-thread-pool-size"),
                        120);
            } catch (java.io.IOException e) {
                return aCopier("Le compte du service Windows ne peut pas lancer asadmin (" + e.getMessage()
                        + ") : script à copier.", script);
            }
            if ((Integer) essai[0] != 0) {
                String s = (String) essai[1];
                return aCopier(ApplicationPayara.motDePasseDemande(s)
                        ? "asadmin demande un mot de passe d'administration : script à lancer à la main."
                        : "asadmin ne répond pas (" + StringUtils.abbreviate(s.trim(), 200) + ") : script à copier.",
                        script);
            }
            String horo = java.time.LocalDateTime.now()
                    .format(java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss"));
            java.nio.file.Path xml = Paths.get(System.getProperty("com.sun.aas.instanceRoot"), "config", "domain.xml"),
                    sauvegarde = xml.resolveSibling("domain.xml.avant-prestige-" + horo);
            Files.copy(xml, sauvegarde, java.nio.file.StandardCopyOption.COPY_ATTRIBUTES);
            java.nio.file.Path bat = d.resolve("appliquer-" + horo + ".bat"),
                    journal = d.resolve("appliquer-" + horo + ".log");
            Files.write(bat, ApplicationPayara.script(commandes, c.domaine, asadmin, journal.toString())
                    .getBytes(StandardCharsets.ISO_8859_1));
            Map<String, String> attendu = ApplicationPayara.attendu(commandes, c.payaraReglages);
            JSONObject avant = new JSONObject(), at = new JSONObject();
            StringBuilder detail = new StringBuilder("Sauvegarde : " + sauvegarde + "\nScript : " + bat + "\n");
            for (Reglage x : c.payaraReglages) {
                if (attendu.containsKey(x.cle)) {
                    avant.put(x.cle, x.actuel);
                    at.put(x.cle, attendu.get(x.cle));
                    detail.append(x.cle).append(" : ").append(x.actuel).append(" -> ").append(attendu.get(x.cle))
                            .append(" (après le redémarrage)\n");
                }
            }
            TUser u = utilisateur();
            long maintenant = System.currentTimeMillis();
            ecrireJson(att,
                    new JSONObject().put("horodatage", maintenant)
                            .put("lance", java.time.LocalDateTime.now().withNano(0).toString().replace('T', ' '))
                            .put("login", u.getStrLOGIN()).put("attendu", at).put("avant", avant)
                            .put("journal", journal.toString()).put("sauvegarde", sauvegarde.toString()));
            /* processus cree par WMI : hors de l'arbre de Payara, il survit a son arret */
            String ps = ApplicationPayara.commandeLancement(bat.toAbsolutePath().toString());
            Object[] lancement = executer(
                    java.util.Arrays.asList("powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand",
                            java.util.Base64.getEncoder().encodeToString(ps.getBytes(StandardCharsets.UTF_16LE))),
                    60);
            if (!ApplicationPayara.lance((Integer) lancement[0], (String) lancement[1])) {
                Files.deleteIfExists(att);
                return aCopier(
                        "Le script n'a pas pu être lancé en arrière-plan ("
                                + StringUtils.abbreviate(((String) lancement[1]).trim(), 200) + ") : script à copier.",
                        script);
            }
            logService.journaliserSansRisque(u, "PAYARA",
                    "Réglages de Payara lancés depuis le Centre de support par " + u.getStrLOGIN()
                            + " (redémarrage du domaine " + c.domaine.nom + ")",
                    dal.enumeration.TypeLog.REGLAGE_SERVEUR, "payara", detail.toString());
            return ok(new JSONObject().put("lance", true).put("domaine", c.domaine.nom).put("reglages", at.length())
                    .put("message",
                            "Payara applique " + at.length() + " réglage(s) puis redémarre (environ une minute)."
                                    + " Reconnectez-vous ensuite et rouvrez cet onglet : la vérification s'affiche."
                                    + resteAFaire));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "application des reglages de Payara", e);
            return echec("Application impossible : " + e.getClass().getSimpleName());
        }
    }

    @POST
    @Path("postes")
    public Response postes(String corps) {
        Response r = controle();
        if (r != null) {
            return r;
        }
        int p = new JSONObject(StringUtils.defaultIfBlank(corps, "{}")).optInt("postes", -1);
        if (p < 1 || p > 200) {
            return echec("Nombre de postes entre 1 et 200.");
        }
        vie.enregistrerParametre("SUPPORT_SERVEUR_POSTES", String.valueOf(p));
        return ok(new JSONObject().put("postes", p));
    }

    /** Prestige Veille : le jeton est-il renseigne ? (sa valeur n'est jamais relue). */
    @GET
    @Path("veille-jeton")
    public Response veilleJeton() {
        Response r = controle();
        if (r != null) {
            return r;
        }
        return ok(new JSONObject().put("configure",
                StringUtils.isNotBlank(supportEventService.getParameter("SUPPORT_VEILLE_JETON"))));
    }

    /**
     * Prestige Veille : nouveau jeton (aleatoire, 32 octets), renvoye UNE fois pour etre colle dans les reglages de la
     * veille ; l'ancien cesse aussitot de fonctionner. La valeur n'est ni journalisee ni relisible.
     */
    @POST
    @Path("veille-jeton")
    public Response genererVeilleJeton() {
        Response r = controle();
        if (r != null) {
            return r;
        }
        byte[] b = new byte[32];
        new java.security.SecureRandom().nextBytes(b);
        String jeton = java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(b);
        vie.enregistrerParametre("SUPPORT_VEILLE_JETON", jeton);
        LOG.info(() -> "Jeton de Prestige Veille renouvele par "
                + ((TUser) servletRequest.getSession(false).getAttribute(commonparameter.AIRTIME_USER)).getStrLOGIN());
        return ok(new JSONObject().put("jeton", jeton));
    }
}
