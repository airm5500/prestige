package job;

import java.sql.Connection;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Resource;
import javax.annotation.security.PermitAll;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.management.MBeanServer;
import javax.management.ObjectName;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.sql.DataSource;
import org.apache.commons.lang3.StringUtils;
import rest.service.SupportEventService;

/**
 * Surveillance du POOL DE CONNEXIONS du serveur d'application.
 *
 * <p>
 * La surveillance existante regarde la base ; le pool, lui, n'etait pas surveille. C'est pourtant lui qui explique le
 * symptome remonte par l'officine : un « Veuillez patienter » qui tourne longtemps sans rien donner, sur toutes les
 * caisses a la fois, en fin de journee - et que le REDEMARRAGE DU SERVEUR D'APPLICATION repare. Ni le reseau ni la base
 * ne se reparent par un redemarrage de l'application : c'est donc une ressource que celle-ci detient et qui s'epuise.
 *
 * <p>
 * Trois mesures, du plus direct au plus explicatif :
 *
 * <ul>
 * <li><b>le temps d'obtention d'une connexion</b>. C'est la mesure qui compte : quand le pool est plein, toute requete
 * attend qu'une place se libere, jusqu'au delai maximal du pool. C'est litteralement la duree du « Veuillez patienter
 * ». Elle ne depend d'aucun MBean et fonctionne partout ;</li>
 * <li><b>les compteurs du pool</b>, lus par JMX quand la surveillance de Payara est active : connexions utilisees,
 * libres, en file d'attente, et fuites potentielles. Facultatif : leur absence n'empeche rien ;</li>
 * <li><b>les connexions dormantes anciennes</b>, cote base. Une connexion « Sleep » depuis des heures est le signe
 * d'une connexion empruntee et jamais rendue.</li>
 * </ul>
 *
 * <p>
 * Anti-bruit : au plus une alerte par indicateur et par jour, comme les autres moniteurs.
 *
 * @author koben
 */
@Singleton
@PermitAll
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class SupportPoolMonitor {

    private static final Logger LOG = Logger.getLogger(SupportPoolMonitor.class.getName());

    /** Un pic bref est normal : on n'alerte que sur un ralentissement soutenu. */
    private static final int PALIERS_ATTENTE = 2;
    private static final int MAX_DORMANTES_DETAILLEES = 10;

    /**
     * Connexions ouvertes mais inactives depuis longtemps. Une connexion rendue au pool ne compte pas : elle est fermee
     * ou reutilisee. Celles qui dorment des heures ont ete empruntees et jamais rendues.
     */
    /** Machine cliente d'une connexion : HOST vaut « adresse:port », ou « localhost » sans port. */
    static final String HOTE_SANS_PORT = "LEFT(HOST, LENGTH(HOST) - LOCATE(':', REVERSE(HOST)))";

    /*
     * Rapport du 26/10 (S3) : chaque caisse a son propre pool sur la base commune. Compter toutes les connexions de la
     * base depassait le seuil des que plusieurs postes etaient ouverts, sans aucune fuite. On ne garde que celles du
     * meme compte et de la meme machine que la connexion courante, c'est-a-dire du pool de ce poste.
     */
    static final String DORMANTES_WHERE = " FROM information_schema.PROCESSLIST"
            + " WHERE COMMAND = 'Sleep' AND ID <> CONNECTION_ID() AND TIME >= ?1" + " AND (USER, " + HOTE_SANS_PORT
            + ") = (SELECT USER, " + HOTE_SANS_PORT
            + " FROM information_schema.PROCESSLIST WHERE ID = CONNECTION_ID())";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private SupportEventService supportEventService;
    @javax.inject.Inject
    private config.AppConfig appConfig;

    /**
     * La source de donnees de l'application. Injectee par son nom JNDI, celui que porte la persistance : c'est bien le
     * pool des ventes que l'on mesure, et non un autre.
     */
    @Resource(lookup = "jdbc/__laborex_pool")
    private DataSource dataSource;

    private int depassementsAttente = 0;
    private int filsSatures = 0;
    /*
     * J30-3 : les parametres et le Centre de support passent par le pool. Quand c'est lui qui est en panne, on garde le
     * dernier etat lu de la surveillance et on met les alertes en attente jusqu'a ce qu'il serve a nouveau.
     */
    private volatile Boolean surveillanceActive;
    private final Map<String, Integer> derniersParametres = new java.util.concurrent.ConcurrentHashMap<>();
    private final List<Object[]> enAttente = new java.util.concurrent.CopyOnWriteArrayList<>();

    @Schedule(hour = "*", minute = "*/5", persistent = false)
    public void verifier() {
        try {
            try {
                surveillanceActive = "1".equals(
                        StringUtils.trimToEmpty(supportEventService.getParameter("SUPPORT_DB_MONITOR_ENABLED")));
            } catch (Exception e) {
                LOG.log(Level.FINE, "parametre SUPPORT_DB_MONITOR_ENABLED illisible : dernier etat lu", e);
            }
            if (!Boolean.TRUE.equals(surveillanceActive)) {
                return;
            }
            publierEnAttente();
            verifierAttente();
            verifierFilsHttp();
            verifierDormantes();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "SupportPoolMonitor.verifier", e);
        }
    }

    private void verifierAttente() {
        Obtention o = mesurerObtention();
        long attente = o.ms;
        int seuil = intParam("SUPPORT_POOL_WAIT_MS", 2000);
        if (attente < 0) {
            return;
        }
        /* J30-3 : un echec compte, meme rapide (aucun essai de reprise depuis J30-2) */
        if (o.erreur != null || attente >= seuil) {
            depassementsAttente++;
            if (depassementsAttente >= PALIERS_ATTENTE) {
                publier(evaluerAttente(attente, seuil, o.erreur, statistiquesPool()), poste());
                depassementsAttente = 0;
            }
        } else {
            depassementsAttente = 0;
        }
    }

    /**
     * Fils d'execution HTTP occupes.
     *
     * <p>
     * Le pool de fils HTTP de Payara vaut CINQ par defaut, et il n'est pas dimensionne dans l'installation type d'une
     * caisse. Cinq requetes simultanees suffisent alors a bloquer le poste : les suivantes font la queue sans qu'aucune
     * erreur ne soit levee, et l'utilisateur voit un « Veuillez patienter » qui ne finit pas. Un redemarrage repare, ce
     * qui acheve de faire passer le probleme pour un mystere.
     *
     * <p>
     * On ne passe pas par la surveillance de Payara, qui demande une configuration : les fils portent un nom
     * reconnaissable dans la machine virtuelle, il suffit de les compter.
     */
    static java.util.Map<String, Object> filsHttp() {
        java.util.Map<String, Object> mesures = new LinkedHashMap<>();
        /*
         * Le comptage se fait PAR ECOUTEUR. Payara en declare deux - le port ordinaire et le port securise - et chacun
         * dispose de son propre quota, alors qu'ils partagent le nom du pool. Un total global masquerait la saturation
         * : cinq fils pris sur dix, ce n'est pas la moitie du poste occupee, c'est l'ecouteur qui recoit TOUT le trafic
         * qui est plein, et plus rien ne passe. Constate a l'essai.
         */
        java.util.Map<String, int[]> parEcouteur = new LinkedHashMap<>();
        try {
            java.lang.management.ThreadMXBean fils = java.lang.management.ManagementFactory.getThreadMXBean();
            java.lang.management.ThreadInfo[] infos = fils.getThreadInfo(fils.getAllThreadIds());
            for (java.lang.management.ThreadInfo info : infos) {
                if (info == null || !StringUtils.startsWith(info.getThreadName(), "http-thread-pool")) {
                    continue;
                }
                String ecouteur = StringUtils.substringBefore(StringUtils.substringAfter(info.getThreadName(), "::"),
                        "(");
                int[] compte = parEcouteur.computeIfAbsent(StringUtils.defaultIfBlank(ecouteur, "ecouteur"),
                        c -> new int[2]);
                compte[0]++;
                /*
                 * Un fil qui SERT une requete est executable ou bloque sur la base ; un fil au repos attend dans la
                 * file du pool, donc en WAITING sans requete. C'est cette distinction qui dit si le poste sature.
                 */
                if (info.getThreadState() != Thread.State.WAITING
                        && info.getThreadState() != Thread.State.TIMED_WAITING) {
                    compte[1]++;
                }
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "filsHttp", e);
        }
        int total = 0;
        int occupes = 0;
        int pireOccupes = 0;
        int pireTotal = 0;
        for (java.util.Map.Entry<String, int[]> e : parEcouteur.entrySet()) {
            total += e.getValue()[0];
            occupes += e.getValue()[1];
            mesures.put("filsHttp[" + e.getKey() + "]", e.getValue()[1] + "/" + e.getValue()[0]);
            // L'ecouteur le plus charge decide : c'est lui qui bloque, meme si les autres respirent.
            if (e.getValue()[0] > 0 && e.getValue()[1] * pireTotal >= pireOccupes * e.getValue()[0]) {
                pireOccupes = e.getValue()[1];
                pireTotal = e.getValue()[0];
            }
        }
        mesures.put("filsHttpTotal", total);
        mesures.put("filsHttpOccupes", occupes);
        mesures.put("filsHttpEcouteurLePlusCharge", pireOccupes + "/" + pireTotal);
        mesures.put("filsHttpPireOccupes", pireOccupes);
        mesures.put("filsHttpPireTotal", pireTotal);
        return mesures;
    }

    /*
     * La verification periodique tourne sur un fil de MINUTERIE, pas sur un fil HTTP : elle n'occupe donc pas elle-meme
     * une des places qu'elle compte, et peut voir l'ecouteur reellement plein. Le releve fait a la demande depuis le
     * Centre de Support, lui, arrive par HTTP et occupe une place - il montrera donc au plus n-1 sur n.
     */
    private void verifierFilsHttp() {
        java.util.Map<String, Object> fils = filsHttp();
        int total = (Integer) fils.get("filsHttpPireTotal");
        int occupes = (Integer) fils.get("filsHttpPireOccupes");
        if (total <= 0 || occupes < total) {
            filsSatures = 0;
            return;
        }
        filsSatures++;
        if (filsSatures >= PALIERS_ATTENTE) {
            publier(evaluerFilsHttp(occupes, total), poste());
            filsSatures = 0;
        }
    }

    private void verifierDormantes() {
        int ageMinutes = intParam("SUPPORT_POOL_SLEEP_MIN", 60);
        long dormantes = compterDormantes(ageMinutes);
        int seuil = intParam("SUPPORT_POOL_SLEEP_MAX", 20);
        Alerte alerte = evaluerDormantes(dormantes, seuil, ageMinutes);
        if (alerte != null) {
            publier(new Alerte(alerte.code, alerte.niveau, alerte.message,
                    alerte.detail + "\n" + listerDormantes(ageMinutes)), poste());
        }
    }

    /**
     * Temps mis pour obtenir une connexion du pool, en millisecondes, ou -1 si la mesure a echoue.
     *
     * <p>
     * La connexion est rendue immediatement : la mesure ne doit pas devenir elle-meme une cause d'epuisement. Un echec
     * est significatif - le pool refuse de servir - et ressort en duree maximale plutot qu'en -1, sans quoi la panne la
     * plus grave passerait pour une mesure manquante.
     */
    long tempsObtentionMs() {
        return mesurerObtention().ms;
    }

    /** Duree d'obtention d'une connexion et, en cas d'echec, sa cause (J30-3). */
    static final class Obtention {
        final long ms;
        /** null si la connexion a ete obtenue. */
        final String erreur;

        Obtention(long ms, String erreur) {
            this.ms = ms;
            this.erreur = erreur;
        }
    }

    /**
     * Journaux de la capitale du 30/11 (J30-3) : un echec etait rendu comme une simple duree, puis presente comme une
     * attente due a un pool plein. On garde la duree ET la cause de l'echec, pour dire ce qui manque vraiment.
     */
    Obtention mesurerObtention() {
        if (dataSource == null) {
            return new Obtention(-1L, null);
        }
        long depart = System.nanoTime();
        try (Connection cx = dataSource.getConnection()) {
            return new Obtention((System.nanoTime() - depart) / 1_000_000L, null);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Obtention d'une connexion impossible", e);
            return new Obtention((System.nanoTime() - depart) / 1_000_000L, causes(e));
        }
    }

    /** Messages de la chaine des causes d'une exception (classe et message), sur une ligne, borne. */
    static String causes(Throwable e) {
        StringBuilder sb = new StringBuilder();
        java.util.Set<Throwable> vues = java.util.Collections.newSetFromMap(new java.util.IdentityHashMap<>());
        for (Throwable t = e; t != null && vues.add(t); t = t.getCause()) {
            if (sb.length() > 0) {
                sb.append(" <- ");
            }
            sb.append(t.getClass().getName()).append(": ").append(String.valueOf(t.getMessage()));
        }
        return StringUtils.abbreviate(sb.toString().replaceAll("\\s+", " "), 1500);
    }

    /**
     * Compteurs du pool exposes par Payara en JMX, quand la surveillance est activee.
     *
     * <p>
     * Les noms d'objets JMX changent d'une version a l'autre : on ne les ecrit pas en dur, on CHERCHE ceux qui portent
     * le type de surveillance des pools JDBC, et on lit les attributs presents. Rien n'est obligatoire ici : ces
     * compteurs enrichissent le diagnostic, ils ne le conditionnent pas.
     */
    Map<String, Object> statistiquesPool() {
        Map<String, Object> stats = new LinkedHashMap<>();
        try {
            MBeanServer serveur = java.lang.management.ManagementFactory.getPlatformMBeanServer();
            demarrerAmx(serveur);
            /*
             * Les compteurs vivent dans l'arbre de surveillance, dont le nom d'objet a change d'une version a l'autre.
             * Plutot qu'un nom en dur qui cesserait de fonctionner a la premiere montee de version, on retient les
             * objets de surveillance dont le nom cite le pool.
             */
            Set<ObjectName> noms = serveur.queryNames(null, null);
            for (ObjectName nom : noms) {
                String texte = String.valueOf(nom);
                if (!texte.contains("laborex") || !texte.contains("mon")) {
                    continue;
                }
                for (String attribut : new String[] { "numconnused", "numconnfree", "waitqueuelength",
                        "numconnfailedvalidation", "numpotentialconnleak", "averageconnwaittime", "numconntimedout",
                        "connrequestwaittime" }) {
                    try {
                        Object valeur = serveur.getAttribute(nom, attribut);
                        if (valeur != null) {
                            stats.put(attribut, lisible(valeur));
                        }
                    } catch (Exception ignore) {
                        // Attribut absent de cette version : les autres restent lisibles.
                    }
                }
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "statistiquesPool", e);
        }
        if (stats.isEmpty()) {
            stats.put("indisponible", "compteurs du pool non exposes. Pour les activer : asadmin set"
                    + " server.monitoring-service.module-monitoring-levels.jdbc-connection-pool=HIGH");
        }
        return stats;
    }

    /**
     * Demarre l'arbre de surveillance AMX s'il ne l'est pas deja.
     *
     * <p>
     * Payara ne le monte qu'a la demande : sans cela les compteurs du pool n'existent nulle part en JMX, meme quand la
     * surveillance est reglee sur HIGH. L'operation est sans effet si l'arbre est deja monte, et son echec n'empeche
     * rien - la mesure qui compte, le temps d'obtention, ne depend pas de JMX.
     */
    private void demarrerAmx(MBeanServer serveur) {
        try {
            ObjectName amorce = new ObjectName("amx-support:type=boot-amx");
            if (serveur.isRegistered(amorce)) {
                serveur.invoke(amorce, "bootAMX", null, null);
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "demarrerAmx", e);
        }
    }

    /** Certains compteurs rendent une structure composite : on n'en garde que la valeur utile. */
    static String lisible(Object valeur) {
        if (valeur instanceof javax.management.openmbean.CompositeData) {
            javax.management.openmbean.CompositeData donnee = (javax.management.openmbean.CompositeData) valeur;
            for (String cle : new String[] { "count", "current", "highwatermark" }) {
                if (donnee.containsKey(cle)) {
                    return String.valueOf(donnee.get(cle));
                }
            }
        }
        return String.valueOf(valeur);
    }

    private long compterDormantes(int ageMinutes) {
        try {
            Object valeur = em.createNativeQuery("SELECT COUNT(*)" + DORMANTES_WHERE).setParameter(1, ageMinutes * 60)
                    .getSingleResult();
            return valeur instanceof Number ? ((Number) valeur).longValue() : -1L;
        } catch (Exception e) {
            LOG.log(Level.FINE, "compterDormantes", e);
            return -1L;
        }
    }

    /** Les connexions dormantes elles-memes : sans elles, l'alerte ne dit pas d'ou vient la fuite. */
    private String listerDormantes(int ageMinutes) {
        StringBuilder sb = new StringBuilder("=== Connexions dormantes au-dela du seuil ===\n");
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> lignes = em
                    .createNativeQuery("SELECT ID, USER, HOST, TIME, DB" + DORMANTES_WHERE
                            + " ORDER BY TIME DESC LIMIT " + MAX_DORMANTES_DETAILLEES)
                    .setParameter(1, ageMinutes * 60).getResultList();
            if (lignes.isEmpty()) {
                return sb.append("(aucune au moment du releve)\n").toString();
            }
            for (Object[] ligne : lignes) {
                sb.append("- ").append(String.valueOf(ligne[3])).append(" s | connexion ")
                        .append(String.valueOf(ligne[0])).append(" | ").append(String.valueOf(ligne[1])).append('@')
                        .append(String.valueOf(ligne[2])).append(" | ").append(String.valueOf(ligne[4])).append('\n');
            }
        } catch (Exception e) {
            sb.append("(liste indisponible : ").append(String.valueOf(e.getMessage())).append(")\n");
        }
        return sb.toString();
    }

    /**
     * Mesures brutes, pour consultation a la demande depuis le Centre de Support. Ne declenche aucune alerte : c'est
     * une photographie, pas une surveillance.
     */
    public Map<String, Object> mesures() {
        Map<String, Object> mesures = new LinkedHashMap<>();
        int ageMinutes = intParam("SUPPORT_POOL_SLEEP_MIN", 60);
        mesures.put("poste", poste());
        Obtention o = mesurerObtention();
        mesures.put("tempsObtentionMs", o.ms);
        if (o.erreur != null) {
            mesures.put("echecObtention", o.erreur);
        }
        mesures.put("seuilAttenteMs", intParam("SUPPORT_POOL_WAIT_MS", 2000));
        mesures.put("dormantesAgeMinutes", ageMinutes);
        mesures.put("dormantes", compterDormantes(ageMinutes));
        mesures.put("seuilDormantes", intParam("SUPPORT_POOL_SLEEP_MAX", 20));
        mesures.put("detailDormantes", listerDormantes(ageMinutes));
        mesures.putAll(filsHttp());
        mesures.putAll(statistiquesPool());
        return mesures;
    }

    /**
     * Nom du poste qui fait la mesure. Chaque poste a son PROPRE serveur d'application, donc son propre pool : sans ce
     * nom, on saurait qu'un pool va mal sans savoir lequel, et le premier poste a signaler masquerait les autres.
     */
    private String poste() {
        try {
            return PosteLocal.identifiant(appConfig != null && appConfig.isServerMode());
        } catch (Exception e) {
            return PosteLocal.nomMachine();
        }
    }

    private void publier(Alerte alerte, String poste) {
        if (alerte == null) {
            return;
        }
        LOG.log(Level.WARNING, "Alerte pool de connexions sur {0} : {1}", new Object[] { poste, alerte.message });
        enAttente.add(new Object[] { alerte, poste, LocalDate.now(), java.time.LocalDateTime.now().withNano(0) });
        publierEnAttente();
    }

    /** Publie les alertes en attente, si le pool sert (le Centre de support ecrit par lui). */
    void publierEnAttente() {
        if (enAttente.isEmpty() || mesurerObtention().erreur != null) {
            return;
        }
        for (Object[] i : enAttente) {
            Alerte a = (Alerte) i[0];
            String poste = (String) i[1];
            supportEventService.recordServerIncident(a.code + "-" + poste + "-" + i[2], a.niveau,
                    a.message + " (" + poste + ")", "Poste : " + poste + "\nConstate le : "
                            + String.valueOf(i[3]).replace('T', ' ') + "\n\n" + a.detail);
            enAttente.remove(i);
        }
    }

    private int intParam(String cle, int defaut) {
        try {
            String valeur = StringUtils.trimToEmpty(supportEventService.getParameter(cle));
            int v = StringUtils.isNotBlank(valeur) ? Integer.parseInt(valeur) : defaut;
            derniersParametres.put(cle, v);
            return v;
        } catch (NumberFormatException e) {
            return defaut;
        } catch (Exception e) {
            /* J30-3 : base injoignable par le pool : derniere valeur lue, sinon la valeur par defaut */
            return derniersParametres.getOrDefault(cle, defaut);
        }
    }

    // ------------------------------------------------------------------
    // Regles pures (sans base ni conteneur) : testables directement
    // ------------------------------------------------------------------

    /** Alerte prete a etre journalisee. Donnee inerte : la decision est prise par les regles pures ci-dessous. */
    public static final class Alerte {

        public final String code;
        public final String niveau;
        public final String message;
        public final String detail;

        public Alerte(String code, String niveau, String message, String detail) {
            this.code = code;
            this.niveau = niveau;
            this.message = message;
            this.detail = detail;
        }
    }

    /**
     * Obtenir une connexion doit etre instantane. Des qu'il faut attendre, c'est que le pool est plein : toutes les
     * caisses ralentissent en meme temps, et c'est ce que voit l'utilisateur comme un « Veuillez patienter » sans fin.
     */
    static Alerte evaluerAttente(long attenteMs, int seuilMs, Map<String, Object> stats) {
        return evaluerAttente(attenteMs, seuilMs, null, stats);
    }

    /**
     * J30-3 (journaux de la capitale du 30/11) : POOL_ATTENTE conseillait d'agrandir le pool apres 50 s, alors que le
     * meme releve montrait 1 connexion utilisee, 3 libres et une file vide. Desormais :
     * <ul>
     * <li>un ECHEC d'obtention alerte toujours, meme rapide, avec sa cause (mot de passe perdu par le pool, poste
     * bloque par MariaDB, acces refuse, base injoignable) ; seul « max-pool-size » reste un pool plein ;</li>
     * <li>une attente sans echec, avec des places libres et une file vide, est une connexion lente a ouvrir (reseau,
     * base), pas un pool plein ;</li>
     * <li>sinon (pool plein ou compteurs absents), l'alerte d'avant.</li>
     * </ul>
     */
    static Alerte evaluerAttente(long attenteMs, int seuilMs, String erreur, Map<String, Object> stats) {
        if (attenteMs < 0) {
            return null;
        }
        if (erreur != null && !erreur.contains("max-pool-size")) {
            return evaluerEchec(attenteMs, erreur, stats);
        }
        if (erreur == null && attenteMs < seuilMs) {
            return null;
        }
        if (erreur == null && placesLibres(stats)) {
            StringBuilder d = new StringBuilder();
            d.append("Obtenir une connexion a la base a demande ").append(attenteMs).append(" ms (seuil ")
                    .append(seuilMs).append(" ms).\n\n")
                    .append("Le pool avait pourtant des connexions libres et personne en file d'attente : ce n'est pas")
                    .append(" un manque de connexions. C'est l'ouverture ou la verification d'une connexion qui a ete")
                    .append(" lente : reseau entre ce poste et la base, base surchargee ou machine de la base qui ne")
                    .append(" repond plus. Agrandir le pool n'y changerait rien.\n\n")
                    .append("A verifier : la liaison reseau vers la machine de la base, la charge de MariaDB, et le")
                    .append(" test reseau du Centre de support.\n\n");
            compteurs(d, stats);
            return new Alerte("BASE_CONNEXION_LENTE",
                    attenteMs >= seuilMs * 5L ? dal.ApplicationEvent.NIVEAU_ERROR : dal.ApplicationEvent.NIVEAU_WARN,
                    "Ouvrir une connexion a la base est lent, le pool n'est pas plein", d.toString());
        }
        String niveau = attenteMs >= seuilMs * 5L ? dal.ApplicationEvent.NIVEAU_ERROR
                : dal.ApplicationEvent.NIVEAU_WARN;
        StringBuilder detail = new StringBuilder();
        detail.append("Obtenir une connexion a la base a demande ").append(attenteMs).append(" ms").append(" (seuil ")
                .append(seuilMs).append(" ms).\n\n")
                .append("Une connexion doit s'obtenir instantanement. Une attente signifie que le pool du serveur")
                .append(" d'application est plein : toutes les caisses ralentissent alors en meme temps, et la")
                .append(" cloture d'une vente peut depasser le delai du poste.\n\n")
                .append("A verifier, dans cet ordre :\n")
                .append("1. la taille du pool (max-pool-size, defaut 32) au regard du nombre de postes ;\n")
                .append("2. la recuperation des fuites (connection-leak-timeout-in-seconds, desactivee par defaut) ;\n")
                .append("3. les connexions dormantes anciennes, signalees separement.\n\n")
                .append("Compteurs du pool au moment du releve :\n");
        for (Map.Entry<String, Object> e : stats.entrySet()) {
            detail.append("  ").append(e.getKey()).append(" = ").append(String.valueOf(e.getValue())).append('\n');
        }
        if (erreur != null) {
            detail.append("\nErreur : ").append(erreur).append('\n');
        }
        return new Alerte("POOL_ATTENTE", niveau, "Le pool de connexions fait attendre les requetes",
                detail.toString());
    }

    /** Places libres et file vide d'apres les compteurs JMX ; faux si les compteurs manquent. */
    static boolean placesLibres(Map<String, Object> stats) {
        long libres = nombre(stats.get("numconnfree"));
        Object file = stats.get("waitqueuelength");
        return libres > 0 && (file == null || nombre(file) == 0);
    }

    private static long nombre(Object v) {
        try {
            return v == null ? -1 : Long.parseLong(String.valueOf(v).trim());
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static void compteurs(StringBuilder d, Map<String, Object> stats) {
        d.append("Compteurs du pool au moment du releve :\n");
        for (Map.Entry<String, Object> e : stats.entrySet()) {
            d.append("  ").append(e.getKey()).append(" = ").append(String.valueOf(e.getValue())).append('\n');
        }
    }

    /** Echec d'obtention d'une connexion, classe par cause (J30-3). */
    static Alerte evaluerEchec(long ms, String erreur, Map<String, Object> stats) {
        String code, message, conduite;
        if (erreur.contains("No password credential found")) {
            code = "POOL_SANS_MOT_DE_PASSE";
            message = "Le pool de connexions a perdu son mot de passe";
            conduite = "Un reglage du pool a ete modifie pendant que le serveur tournait : Payara ne retrouve plus le"
                    + " mot de passe et n'ouvre plus aucune connexion. Redémarrer le serveur d'application de ce poste"
                    + " (le script de reglages le fait). Ce n'est pas un manque de connexions.";
        } else if (erreur.contains("is blocked because of many connection errors")) {
            code = "BASE_BLOQUEE";
            message = "MariaDB refuse ce poste (trop d'erreurs de connexion)";
            conduite = "MariaDB a bloque l'adresse de ce poste apres trop de connexions interrompues. Sur le serveur de"
                    + " la base : FLUSH HOSTS (ou mariadb-admin flush-hosts) pour debloquer, puis relever"
                    + " max_connect_errors pour que cela ne se reproduise pas.";
        } else if (erreur.contains("Access denied")) {
            code = "BASE_ACCES_REFUSE";
            message = "MariaDB refuse le compte du pool de connexions";
            conduite = "Le compte ou le mot de passe du pool ne sont plus acceptes par MariaDB (compte modifie,"
                    + " droits retires pour l'adresse de ce poste). Verifier le compte de la base et ses droits depuis"
                    + " l'adresse de ce poste.";
        } else if (erreur.contains("Connection refused") || erreur.contains("Socket fail to connect")
                || erreur.contains("Communications link failure") || erreur.contains("timed out")
                || erreur.contains("UnknownHost") || erreur.contains("Could not connect")
                || erreur.contains("No route to host")) {
            code = "BASE_INJOIGNABLE";
            message = "La base de donnees est injoignable depuis ce poste";
            conduite = "Le poste n'arrive pas a joindre MariaDB : verifier que MariaDB tourne sur la machine de la"
                    + " base, que cette machine est allumee et joignable (reseau, pare-feu, port 3306) et que l'adresse"
                    + " du pool est la bonne.";
        } else {
            code = "POOL_ECHEC";
            message = "Impossible d'obtenir une connexion a la base";
            conduite = "Le pool n'a pas pu fournir de connexion. L'erreur ci-dessous donne la cause.";
        }
        StringBuilder d = new StringBuilder();
        d.append("Obtenir une connexion a la base a echoue apres ").append(ms).append(" ms.\n\n").append(conduite)
                .append("\n\nErreur : ").append(erreur).append("\n\n");
        compteurs(d, stats);
        return new Alerte(code, dal.ApplicationEvent.NIVEAU_ERROR, message, d.toString());
    }

    /**
     * Tous les fils HTTP occupes : le poste ne peut plus servir une requete de plus, les suivantes attendent leur tour
     * en silence. Le pool vaut CINQ par defaut et n'est pas dimensionne dans l'installation type - c'est le plafond le
     * plus bas de la chaine, et le plus facile a atteindre.
     */
    static Alerte evaluerFilsHttp(int occupes, int total) {
        if (total <= 0 || occupes < total) {
            return null;
        }
        String detail = "Les " + total + " fil(s) d'execution HTTP de ce poste sont tous occupes.\n\n"
                + "Une requete de plus doit attendre qu'un fil se libere. Rien n'est signale a l'utilisateur :"
                + " l'ecran affiche « Veuillez patienter » et ne bouge plus. Si la caissiere abandonne et revalide,"
                + " c'est de la que vient l'erreur sur une vente pourtant encaissee.\n\n"
                + "Le pool de fils HTTP de Payara vaut CINQ par defaut. Verifier qu'il est dimensionne sur ce poste :\n"
                + "  asadmin get server-config.thread-pools.thread-pool.http-thread-pool.max-thread-pool-size\n"
                + "Un poste de caisse tient confortablement avec 50.";
        return new Alerte("HTTP_FILS_SATURES", dal.ApplicationEvent.NIVEAU_ERROR,
                "Tous les fils d'execution HTTP du poste sont occupes", detail);
    }

    /**
     * Connexions dormantes : une connexion empruntee et jamais rendue reste ouverte cote base sans rien faire. Elles
     * s'accumulent au fil de la journee et le plafond finit par etre atteint - a l'heure la plus chargee.
     */
    static Alerte evaluerDormantes(long dormantes, int seuil, int ageMinutes) {
        if (dormantes < 0 || dormantes < seuil) {
            return null;
        }
        String detail = dormantes + " connexion(s) ouverte(s) et inactive(s) depuis plus de " + ageMinutes
                + " minute(s) (seuil " + seuil + ").\n\n"
                + "Le pool garde au repos quelques connexions (steady-pool-size, 8 par defaut) : au-dela, une"
                + " connexion qui dort plus d'une heure a ete empruntee sans etre rendue, ou ouverte hors du pool."
                + " Elles s'accumulent au fil de la journee et occupent des places qui manqueront a l'heure de"
                + " pointe. Une connexion qui dort longtemps peut aussi etre coupee par la base ou le reseau : sans"
                + " verification des connexions par le pool, la requete suivante echoue (« Communications link"
                + " failure »). Regler le pool du poste : outils/officine/1-configurer-payara.ps1 -PoolSeulement.\n\n"
                + "Les editions d'etats ouvrent des connexions DIRECTES, hors du pool (dal.jconnexion) : c'est le"
                + " premier endroit ou chercher.";
        return new Alerte("POOL_DORMANTES", dal.ApplicationEvent.NIVEAU_WARN,
                "Des connexions restent ouvertes sans etre utilisees", detail);
    }
}
