package rest.service.impl.serveur;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * STABILITE DU SERVEUR (besoins du 11/10, lot 4) : historique de vie du serveur (t_serveur_vie) et releves de son etat
 * (t_serveur_mesure). Chaque ecriture a sa propre transaction : un echec n'en entraine aucun autre.
 */
@Stateless
@TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
public class ServeurVieService {

    static final int JOURS_MESURES = 14;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Releve de l'etat du serveur. Les mesures indisponibles valent null. */
    public static final class Mesure {
        public Long vieId, memoireMo, memoireMaxMo, gcNombre, gcMs, ramLibreMo, ramTotaleMo, disqueLibreMo;
        public Integer fils, filsHttpActifs, requetes, bddConnexions;
        public Double cpuServeurPct, cpuMachinePct;
        /** Trajet vers la base (pontmain, 03/12) : connexion TCP seule, et aller-retour d'un SELECT 1 par le pool. */
        public Double bddTcpMs, bddRequeteMs;
        public LocalDateTime quand = LocalDateTime.now();
    }

    private static Timestamp ts(LocalDateTime t) {
        return t == null ? null : Timestamp.valueOf(t);
    }

    private static Long l(Object o) {
        return o instanceof Number ? ((Number) o).longValue() : null;
    }

    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public long demarrer(String hote, long pid, String java, long memoireMaxMo, String options) {
        em.createNativeQuery("INSERT INTO t_serveur_vie (hote, pid, demarre_at, dernier_signe_at, arret, java_version,"
                + " memoire_max_mo, options_jvm) VALUES (?1, ?2, NOW(), NOW(), 'EN_COURS', ?3, ?4, ?5)")
                .setParameter(1, StringUtils.left(hote, 80)).setParameter(2, pid)
                .setParameter(3, StringUtils.left(java, 40)).setParameter(4, memoireMaxMo)
                .setParameter(5, StringUtils.left(options, 1000)).executeUpdate();
        return ((Number) em.createNativeQuery("SELECT LAST_INSERT_ID()").getSingleResult()).longValue();
    }

    /** Session precedente de cette machine restee « en cours » (arret brutal) : {id, dernier signe}, ou null. */
    @SuppressWarnings("unchecked")
    public Object[] precedenteEnCours(String hote, long courant) {
        List<Object[]> r = em
                .createNativeQuery("SELECT id, COALESCE(dernier_signe_at, demarre_at) FROM t_serveur_vie"
                        + " WHERE hote = ?1 AND id < ?2 AND arret = 'EN_COURS' ORDER BY id DESC LIMIT 1")
                .setParameter(1, StringUtils.left(hote, 80)).setParameter(2, courant).getResultList();
        if (r.isEmpty()) {
            return null;
        }
        Object t = r.get(0)[1];
        return new Object[] { l(r.get(0)[0]), t instanceof Timestamp ? ((Timestamp) t).toLocalDateTime() : null };
    }

    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void cloturerBrutal(long id, CauseArret.Diagnostic d, long indisponibiliteMin) {
        em.createNativeQuery("UPDATE t_serveur_vie SET arret = 'BRUTAL', cause_code = ?1, cause_libelle = ?2,"
                + " cause_explication = ?3, cause_conseil = ?4, indisponibilite_min = ?5 WHERE id = ?6")
                .setParameter(1, d.code.name()).setParameter(2, StringUtils.left(d.code.libelle, 120))
                .setParameter(3, StringUtils.left(d.explication, 400)).setParameter(4, StringUtils.left(d.conseil, 400))
                .setParameter(5, (int) Math.min(Integer.MAX_VALUE, indisponibiliteMin)).setParameter(6, id)
                .executeUpdate();
        /* les sessions plus anciennes restees « en cours » (avant cette version) sont closes sans cause */
        em.createNativeQuery("UPDATE t_serveur_vie SET arret = 'BRUTAL', cause_libelle = 'Non analysé'"
                + " WHERE arret = 'EN_COURS' AND id < ?1 AND hote = (SELECT h.hote FROM (SELECT hote FROM t_serveur_vie"
                + " WHERE id = ?1) h)").setParameter(1, id).executeUpdate();
    }

    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void enregistrerParametre(String cle, String valeur) {
        em.createNativeQuery("UPDATE t_parameters SET str_VALUE = ?1, dt_UPDATED = NOW() WHERE str_KEY = ?2")
                .setParameter(1, valeur).setParameter(2, cle).executeUpdate();
    }

    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void signe(long id) {
        em.createNativeQuery("UPDATE t_serveur_vie SET dernier_signe_at = NOW() WHERE id = ?1").setParameter(1, id)
                .executeUpdate();
    }

    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void arretPropre(long id) {
        em.createNativeQuery("UPDATE t_serveur_vie SET arret = 'PROPRE', arrete_at = NOW(), dernier_signe_at = NOW()"
                + " WHERE id = ?1").setParameter(1, id).executeUpdate();
    }

    /*
     * Exploitation du 14/11, S2 : 57 interblocages MariaDB dans la journee, a minute paire et seconde 00. Chaque Payara
     * (serveur et caisses) faisait son releve et purgeait TOUTE la table dans la meme transaction, a la meme seconde :
     * les purges des postes se croisaient et le releve du moment etait perdu. Desormais le releve est ecrit seul,
     * chaque poste ne purge que ses propres lignes, une fois par heure, et la purge generale (postes disparus) a lieu
     * une fois par jour, a 3 h. Banc : 8 postes x 30 releves, ancienne purge 58 a 69 releves perdus, nouvelle 0.
     */
    /** Purge des releves du poste (une fois par heure). */
    static final String SQL_PURGE_POSTE = "DELETE FROM t_serveur_mesure WHERE hote = ?1 AND mesure_at < ?2 LIMIT 2000";
    /** Purge generale, pour les postes disparus (une fois par jour, a 3 h). */
    static final String SQL_PURGE_GENERALE = "DELETE FROM t_serveur_mesure WHERE mesure_at < ?1 LIMIT 2000";

    /** Premier battement de l'heure (le battement a lieu toutes les 2 min) : purge des releves du poste. */
    public static boolean purgeDuPoste(LocalDateTime t) {
        return t.getMinute() < 2;
    }

    /** Premier battement de 3 h : purge generale. */
    public static boolean purgeGenerale(LocalDateTime t) {
        return t.getHour() == 3 && t.getMinute() < 2;
    }

    /** L'erreur (ou l'une de ses causes) est un interblocage MariaDB (1213 / 40001) : l'operation peut etre refaite. */
    public static boolean estInterblocage(Throwable e) {
        java.util.Set<Throwable> vus = new java.util.HashSet<>();
        for (Throwable c = e; c != null && vus.add(c); c = c.getCause()) {
            if (c instanceof java.sql.SQLException) {
                java.sql.SQLException q = (java.sql.SQLException) c;
                if (q.getErrorCode() == 1213 || "40001".equals(q.getSQLState())) {
                    return true;
                }
            }
            if (c.getClass().getSimpleName().contains("LockAcquisition")
                    || (c.getMessage() != null && c.getMessage().contains("Deadlock found"))) {
                return true;
            }
        }
        return false;
    }

    /**
     * Ecrit le releve. Rend false si MariaDB l'a refuse pour interblocage (l'appelant le refait une fois) ; la
     * transaction est alors annulee sans pile au journal.
     */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public boolean mesurer(String hote, Mesure m) {
        try {
            inserer(hote, m);
            return true;
        } catch (javax.persistence.PersistenceException e) {
            if (estInterblocage(e)) {
                return false;
            }
            throw e;
        }
    }

    /** Purge les releves du poste plus vieux que la duree de conservation. Rend le nombre de lignes retirees. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public int purgerMesures(String hote) {
        return em.createNativeQuery(SQL_PURGE_POSTE).setParameter(1, StringUtils.left(hote, 80))
                .setParameter(2, ts(LocalDateTime.now().minusDays(JOURS_MESURES))).executeUpdate();
    }

    /** Purge les releves de tous les postes (postes disparus), un jour apres la duree de conservation. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public int purgerMesuresAnciennes() {
        return em.createNativeQuery(SQL_PURGE_GENERALE)
                .setParameter(1, ts(LocalDateTime.now().minusDays(JOURS_MESURES + 1L))).executeUpdate();
    }

    private void inserer(String hote, Mesure m) {
        em.createNativeQuery("INSERT INTO t_serveur_mesure (vie_id, hote, mesure_at, memoire_mo, memoire_max_mo, fils,"
                + " fils_http_actifs, gc_nombre, gc_ms, cpu_serveur_pct, cpu_machine_pct, ram_libre_mo, ram_totale_mo,"
                + " disque_libre_mo, requetes, bdd_connexions, bdd_tcp_ms, bdd_requete_ms) VALUES (?1, ?2, ?3, ?4, ?5, ?6,"
                + " ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)").setParameter(1, m.vieId)
                .setParameter(2, StringUtils.left(hote, 80)).setParameter(3, ts(m.quand)).setParameter(4, m.memoireMo)
                .setParameter(5, m.memoireMaxMo).setParameter(6, m.fils).setParameter(7, m.filsHttpActifs)
                .setParameter(8, m.gcNombre).setParameter(9, m.gcMs).setParameter(10, arrondi(m.cpuServeurPct))
                .setParameter(11, arrondi(m.cpuMachinePct)).setParameter(12, m.ramLibreMo)
                .setParameter(13, m.ramTotaleMo).setParameter(14, m.disqueLibreMo).setParameter(15, m.requetes)
                .setParameter(16, m.bddConnexions).setParameter(17, arrondi(m.bddTcpMs))
                .setParameter(18, arrondi(m.bddRequeteMs)).executeUpdate();
    }

    /** Duree d'un SELECT 1 par le pool, en millisecondes (reseau + MariaDB). */
    public double allerRetourMs() {
        long t0 = System.nanoTime();
        em.createNativeQuery("SELECT 1").getSingleResult();
        return (System.nanoTime() - t0) / 1_000_000.0;
    }

    private static BigDecimal arrondi(Double d) {
        return d == null || d.isNaN() || d < 0 ? null : BigDecimal.valueOf(Math.round(d * 10) / 10.0);
    }

    /** Variable d'etat de MariaDB (SHOW GLOBAL STATUS), ou null. */
    @SuppressWarnings("unchecked")
    public Long statutMariadb(String nom) {
        try {
            List<Object[]> r = em
                    .createNativeQuery("SHOW GLOBAL STATUS LIKE '" + nom.replaceAll("[^A-Za-z_]", "") + "'")
                    .getResultList();
            return r.isEmpty() ? null : Long.valueOf(String.valueOf(r.get(0)[1]).trim());
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * Connexions a MariaDB, pour dimensionner max_connections : en ce moment, pic depuis son demarrage, et detail par
     * poste (machine d'origine). Sans le droit PROCESS, le compte de l'application ne voit que ses propres connexions :
     * le detail est alors partiel (signale).
     */
    @SuppressWarnings("unchecked")
    public JSONObject connexionsBase(int postesDeclares) {
        java.util.Map<String, String> v = variablesMariadb();
        long max = ReglagesServeur.octets(v.get("max_connections"));
        Long pic = statutMariadb("Max_used_connections"), maintenant = statutMariadb("Threads_connected"),
                uptime = statutMariadb("Uptime"), refusees = statutMariadb("Connection_errors_max_connections");
        JSONArray postes = new JSONArray();
        int vues = 0, distants = 0;
        for (Object[] r : (List<Object[]>) em.createNativeQuery("SELECT SUBSTRING_INDEX(HOST, ':', 1) AS poste,"
                + " COUNT(*) AS total, SUM(CASE WHEN COMMAND = 'Sleep' THEN 1 ELSE 0 END) AS repos,"
                + " MAX(CASE WHEN COMMAND = 'Sleep' THEN 0 ELSE TIME END) AS plusLongue"
                + " FROM information_schema.PROCESSLIST WHERE COMMAND <> 'Daemon' AND USER <> 'system user'"
                + " GROUP BY SUBSTRING_INDEX(HOST, ':', 1) ORDER BY total DESC").getResultList()) {
            String poste = String.valueOf(r[0]);
            int total = ((Number) r[1]).intValue();
            vues += total;
            boolean local = ConfigPayara.locale(poste, null);
            distants += local ? 0 : 1;
            postes.put(new JSONObject().put("poste", local ? poste + " (cette machine)" : poste).put("total", total)
                    .put("repos", r[2] == null ? 0 : ((Number) r[2]).intValue())
                    .put("actives", total - (r[2] == null ? 0 : ((Number) r[2]).intValue()))
                    .put("plusLongueS", r[3] == null ? 0 : ((Number) r[3]).longValue()));
        }
        boolean complet = maintenant == null || vues >= maintenant;
        int postesRetenus = Math.max(postesDeclares, distants + 1);
        int conseil = ReglagesServeur.connexionsMariadb(postesRetenus);
        String avis;
        if (max > 0 && pic != null && pic >= max) {
            avis = "MariaDB a déjà atteint sa limite (" + pic + " / " + max
                    + ") : des postes ont été refusés (« Too many connections »).";
        } else if (max > 0 && pic != null && pic >= max * 0.8) {
            avis = "Le pic (" + pic + ") approche la limite (" + max + ") : à relever avant qu'un poste soit refusé.";
        } else if (max > 0 && max < conseil) {
            avis = "Pic actuel sous la limite, mais si chaque poste remplit son pool (32), " + postesRetenus
                    + " poste(s) peuvent demander jusqu'à " + conseil + " connexions.";
        } else {
            avis = "Limite suffisante pour " + postesRetenus + " poste(s).";
        }
        return new JSONObject().put("maxConnections", max).put("pic", pic == null ? JSONObject.NULL : pic)
                .put("maintenant", maintenant == null ? JSONObject.NULL : maintenant)
                .put("refusees", refusees == null ? JSONObject.NULL : refusees)
                .put("depuisHeures", uptime == null ? JSONObject.NULL : uptime / 3600).put("postes", postes)
                .put("postesVus", distants + 1).put("postesDeclares", postesDeclares).put("conseil", conseil)
                .put("complet", complet).put("avis", avis)
                .put("calcul",
                        (postesRetenus - 1) + " caisse(s) × " + ReglagesServeur.poolConseille(false) + " + serveur "
                                + ReglagesServeur.poolConseille(true) + " + marge 50 (sauvegardes, outils) = " + conseil
                                + (conseil == 151 ? " (151 minimum)" : ""))
                .put("requetes", new JSONArray().put("SHOW GLOBAL VARIABLES LIKE 'max_connections';")
                        .put("SHOW GLOBAL STATUS LIKE 'Max_used_connections';")
                        .put("SHOW GLOBAL STATUS LIKE 'Threads_connected';")
                        .put("SELECT SUBSTRING_INDEX(HOST, ':', 1) AS poste, COUNT(*) AS connexions"
                                + " FROM information_schema.PROCESSLIST GROUP BY poste ORDER BY connexions DESC;"));
    }

    /** Variables de MariaDB (SHOW GLOBAL VARIABLES), noms en minuscules. */
    @SuppressWarnings("unchecked")
    public java.util.Map<String, String> variablesMariadb() {
        java.util.Map<String, String> m = new java.util.HashMap<>();
        for (Object[] r : (List<Object[]>) em.createNativeQuery("SHOW GLOBAL VARIABLES").getResultList()) {
            m.put(String.valueOf(r[0]).toLowerCase(java.util.Locale.ROOT), String.valueOf(r[1]));
        }
        return m;
    }

    /**
     * Variables posees par SET GLOBAL depuis le demarrage de MariaDB (GLOBAL_VALUE_ORIGIN = SQL), noms en minuscules :
     * absentes de my.ini, elles reviendraient a leur valeur par defaut au redemarrage. Vide si la table manque.
     */
    @SuppressWarnings("unchecked")
    public java.util.Set<String> variablesPoseesAChaud() {
        java.util.Set<String> s = new java.util.HashSet<>();
        try {
            for (Object o : em.createNativeQuery("SELECT LOWER(VARIABLE_NAME) FROM information_schema.SYSTEM_VARIABLES"
                    + " WHERE GLOBAL_VALUE_ORIGIN = 'SQL'").getResultList()) {
                s.add(String.valueOf(o));
            }
        } catch (RuntimeException e) {
            return s;
        }
        return s;
    }

    /** Compte de l'application vu par MariaDB (CURRENT_USER(), « nom@hote »). */
    public String compteBase() {
        return String.valueOf(em.createNativeQuery("SELECT CURRENT_USER()").getSingleResult());
    }

    /** Droits du compte de l'application (SHOW GRANTS FOR CURRENT_USER()). */
    @SuppressWarnings("unchecked")
    public List<String> droitsCompte() {
        List<String> l = new ArrayList<>();
        for (Object o : em.createNativeQuery("SHOW GRANTS FOR CURRENT_USER()").getResultList()) {
            l.add(String.valueOf(o instanceof Object[] ? ((Object[]) o)[0] : o));
        }
        return l;
    }

    /** Une variable de MariaDB (SHOW GLOBAL VARIABLES), ou null. */
    @SuppressWarnings("unchecked")
    public String variableMariadb(String nom) {
        List<Object[]> r = em.createNativeQuery("SHOW GLOBAL VARIABLES LIKE '" + nom.replaceAll("[^A-Za-z_]", "") + "'")
                .getResultList();
        return r.isEmpty() ? null : String.valueOf(r.get(0)[1]);
    }

    /** Variable d'etat textuelle de MariaDB (SHOW GLOBAL STATUS), ou null. */
    @SuppressWarnings("unchecked")
    public String statutTexteMariadb(String nom) {
        try {
            List<Object[]> r = em
                    .createNativeQuery("SHOW GLOBAL STATUS LIKE '" + nom.replaceAll("[^A-Za-z_]", "") + "'")
                    .getResultList();
            return r.isEmpty() ? null : String.valueOf(r.get(0)[1]);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * SET GLOBAL d'un reglage de la liste fermee ({@link ApplicationMariadb}), valeur numerique : aucun texte libre
     * n'atteint la requete.
     */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void appliquerVariable(String cle, long valeur) {
        if (!ApplicationMariadb.dynamique(cle) || ("innodb_flush_log_at_trx_commit".equals(cle) && valeur != 1)) {
            throw new IllegalArgumentException("Réglage hors de la liste : " + cle);
        }
        em.createNativeQuery("SET GLOBAL " + cle + " = " + valeur).executeUpdate();
    }

    /** Releves d'une machine avant un instant (les plus recents d'abord). */
    @SuppressWarnings("unchecked")
    public List<Object[]> mesuresAvant(String hote, LocalDateTime avant, int nombre) {
        return em.createNativeQuery(
                "SELECT mesure_at, memoire_mo, memoire_max_mo, fils, fils_http_actifs, cpu_serveur_pct,"
                        + " cpu_machine_pct, ram_libre_mo, disque_libre_mo, requetes, bdd_connexions FROM t_serveur_mesure"
                        + " WHERE hote = ?1 AND mesure_at <= ?2 ORDER BY mesure_at DESC LIMIT "
                        + Math.max(1, Math.min(200, nombre)))
                .setParameter(1, StringUtils.left(hote, 80)).setParameter(2, ts(avant)).getResultList();
    }

    /** Historique des sessions du serveur (les plus recentes d'abord). */
    @SuppressWarnings("unchecked")
    public JSONArray historique(int limite) {
        JSONArray a = new JSONArray();
        for (Object[] r : (List<Object[]>) em
                .createNativeQuery("SELECT id, hote, demarre_at, dernier_signe_at, arrete_at,"
                        + " arret, cause_code, cause_libelle, cause_explication, cause_conseil, indisponibilite_min, java_version,"
                        + " memoire_max_mo FROM t_serveur_vie ORDER BY demarre_at DESC, id DESC LIMIT "
                        + Math.max(1, Math.min(500, limite)))
                .getResultList()) {
            a.put(new JSONObject().put("id", l(r[0])).put("hote", r[1]).put("demarre", texte(r[2]))
                    .put("dernierSigne", texte(r[3])).put("arrete", texte(r[4])).put("arret", r[5])
                    .put("causeCode", StringUtils.defaultString((String) r[6]))
                    .put("cause", StringUtils.defaultString((String) r[7]))
                    .put("explication", StringUtils.defaultString((String) r[8]))
                    .put("conseil", StringUtils.defaultString((String) r[9]))
                    .put("indisponibilite", r[10] == null ? "" : r[10])
                    .put("java", StringUtils.defaultString((String) r[11]))
                    .put("memoireMaxMo", r[12] == null ? "" : r[12]));
        }
        return a;
    }

    private static LocalDateTime depuis(int heures) {
        return LocalDateTime.now().minusHours(Math.max(1, Math.min(24 * JOURS_MESURES, heures)));
    }

    /**
     * Releves d'un poste sur les dernieres heures (les plus anciens d'abord). Pontmain (03/12) : chaque poste qui a son
     * propre Payara ecrit ses releves dans la meme table ; sans ce filtre, les courbes melaient les postes.
     */
    @SuppressWarnings("unchecked")
    public JSONArray mesures(int heures, String hote) {
        JSONArray a = new JSONArray();
        for (Object[] r : (List<Object[]>) em.createNativeQuery("SELECT mesure_at, memoire_mo, memoire_max_mo, fils,"
                + " fils_http_actifs, cpu_serveur_pct, cpu_machine_pct, ram_libre_mo, ram_totale_mo, disque_libre_mo,"
                + " requetes, bdd_connexions, gc_ms, hote, bdd_tcp_ms, bdd_requete_ms FROM t_serveur_mesure"
                + " WHERE hote = ?2 AND mesure_at >= ?1 ORDER BY mesure_at, id").setParameter(1, ts(depuis(heures)))
                .setParameter(2, StringUtils.left(hote, 80)).getResultList()) {
            a.put(new JSONObject().put("quand", texte(r[0])).put("memoireMo", n(r[1])).put("memoireMaxMo", n(r[2]))
                    .put("fils", n(r[3])).put("filsHttp", n(r[4])).put("cpuServeur", n(r[5])).put("cpuMachine", n(r[6]))
                    .put("ramLibreMo", n(r[7])).put("ramTotaleMo", n(r[8])).put("disqueLibreMo", n(r[9]))
                    .put("requetes", n(r[10])).put("bddConnexions", n(r[11])).put("gcMs", n(r[12]))
                    .put("hote", n(r[13])).put("bddTcpMs", n(r[14])).put("bddRequeteMs", n(r[15])));
        }
        return a;
    }

    /** Postes qui ont des releves sur les dernieres heures (liste « Poste » de l'ecran). */
    @SuppressWarnings("unchecked")
    public List<String> postesMesures(int heures) {
        List<String> l = new java.util.ArrayList<>();
        for (Object o : (List<Object>) em
                .createNativeQuery(
                        "SELECT DISTINCT hote FROM t_serveur_mesure WHERE mesure_at >= ?1" + " ORDER BY hote")
                .setParameter(1, ts(depuis(heures))).getResultList()) {
            l.add(String.valueOf(o));
        }
        return l;
    }

    private static Object n(Object o) {
        return o == null ? JSONObject.NULL : o;
    }

    private static String texte(Object o) {
        if (o instanceof Timestamp) {
            return ((Timestamp) o).toLocalDateTime().toString().replace('T', ' ').substring(0, 16);
        }
        return o == null ? "" : o.toString();
    }

    public static List<String> optionsUtiles(List<String> arguments) {
        List<String> l = new ArrayList<>();
        for (String a : arguments) {
            /* seules les options de la JVM (-X, -XX) : les -D peuvent porter des mots de passe */
            if (a.startsWith("-X") && !a.toLowerCase(java.util.Locale.ROOT).contains("password")) {
                l.add(a);
            }
        }
        return l;
    }

    /**
     * Releve des reglages de ce poste (demande du 02/11) : sa ligne est remplacee ; les postes sans releve depuis 180
     * jours sont retires (caisse retiree).
     */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void enregistrerPoste(PostesReglages.Poste p) {
        /*
         * demande du 09/12, point 4 : premier_releve garde la premiere apparition de la ligne (un REPLACE l'effacerait)
         * ; fichier lu et empreinte de la machine remplaces a chaque releve
         */
        em.createNativeQuery("INSERT INTO t_serveur_poste (hote, domaine, serveur, mariadb_locale, releve_at, ram_mo,"
                + " heap_mo, processeurs, pool_max, fils_http, a_ajuster, critiques, reglages, fichier_config, machine,"
                + " premier_releve) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)"
                + " ON DUPLICATE KEY UPDATE serveur = VALUES(serveur), mariadb_locale = VALUES(mariadb_locale),"
                + " releve_at = VALUES(releve_at), ram_mo = VALUES(ram_mo), heap_mo = VALUES(heap_mo),"
                + " processeurs = VALUES(processeurs), pool_max = VALUES(pool_max), fils_http = VALUES(fils_http),"
                + " a_ajuster = VALUES(a_ajuster), critiques = VALUES(critiques), reglages = VALUES(reglages),"
                + " fichier_config = VALUES(fichier_config), machine = VALUES(machine),"
                + " premier_releve = COALESCE(premier_releve, VALUES(premier_releve))")
                .setParameter(1, StringUtils.left(p.hote, 80)).setParameter(2, StringUtils.left(p.domaine, 60))
                .setParameter(3, p.serveur ? 1 : 0).setParameter(4, p.mariadbLocale ? 1 : 0)
                .setParameter(5, Timestamp.valueOf(p.releve)).setParameter(6, p.ramMo).setParameter(7, p.heapMo)
                .setParameter(8, p.processeurs).setParameter(9, p.pool).setParameter(10, p.filsHttp)
                .setParameter(11, p.aAjuster).setParameter(12, p.critiques).setParameter(13, p.reglages)
                .setParameter(14, StringUtils.left(StringUtils.trimToEmpty(p.fichier), 255))
                .setParameter(15, StringUtils.left(StringUtils.trimToEmpty(p.machine), 64))
                .setParameter(16, Timestamp.valueOf(p.releve)).executeUpdate();
        em.createNativeQuery("DELETE FROM t_serveur_poste WHERE releve_at < NOW() - INTERVAL 180 DAY").executeUpdate();
    }

    /** Retour du 30/11 : retire la ligne d'un poste renomme ou retire ; nombre de lignes retirees. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public int retirerPoste(String hote, String domaine) {
        return em.createNativeQuery("DELETE FROM t_serveur_poste WHERE hote = ?1 AND domaine = ?2")
                .setParameter(1, hote).setParameter(2, domaine).executeUpdate();
    }

    /** Postes releves, le serveur d'abord, puis par nom de machine et domaine. */
    @SuppressWarnings("unchecked")
    public List<PostesReglages.Poste> postes() {
        List<PostesReglages.Poste> l = new ArrayList<>();
        for (Object[] r : (List<Object[]>) em.createNativeQuery("SELECT hote, domaine, serveur, mariadb_locale,"
                + " releve_at, ram_mo, heap_mo, processeurs, pool_max, fils_http, a_ajuster, critiques, reglages,"
                + " fichier_config, machine, premier_releve"
                + " FROM t_serveur_poste ORDER BY serveur DESC, hote, domaine").getResultList()) {
            PostesReglages.Poste p = new PostesReglages.Poste();
            p.hote = String.valueOf(r[0]);
            p.domaine = String.valueOf(r[1]);
            p.serveur = entier(r[2]) == 1;
            p.mariadbLocale = entier(r[3]) == 1;
            p.releve = r[4] instanceof Timestamp ? ((Timestamp) r[4]).toLocalDateTime() : null;
            p.ramMo = entier(r[5]);
            p.heapMo = entier(r[6]);
            p.processeurs = (int) entier(r[7]);
            p.pool = (int) entier(r[8]);
            p.filsHttp = (int) entier(r[9]);
            p.aAjuster = (int) entier(r[10]);
            p.critiques = (int) entier(r[11]);
            p.reglages = r[12] == null ? "[]" : String.valueOf(r[12]);
            p.fichier = r[13] == null ? "" : String.valueOf(r[13]);
            p.machine = r[14] == null ? "" : String.valueOf(r[14]);
            p.premierReleve = r[15] instanceof Timestamp ? ((Timestamp) r[15]).toLocalDateTime() : null;
            l.add(p);
        }
        return l;
    }

    private static long entier(Object o) {
        if (o instanceof Number) {
            return ((Number) o).longValue();
        }
        if (o instanceof Boolean) {
            return ((Boolean) o) ? 1 : 0;
        }
        return o == null ? -1 : Long.parseLong(String.valueOf(o));
    }
}
