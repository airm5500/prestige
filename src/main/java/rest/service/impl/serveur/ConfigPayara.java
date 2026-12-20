package rest.service.impl.serveur;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import rest.service.impl.serveur.ReglagesServeur.Niveau;
import rest.service.impl.serveur.ReglagesServeur.Reglage;

/**
 * STABILITE DU SERVEUR : reglages de Payara lus dans domain.xml (configuration « server-config » et pool de la base de
 * l'application), et reglages conseilles avec la commande asadmin qui les applique. Regles pures (testees a part).
 * <p>
 * Valeurs par defaut de Payara quand l'attribut est absent : 5 fils HTTP au plus, pool de 32 connexions sans validation
 * ni detection de fuite.
 */
public final class ConfigPayara {

    public static final String POOL_JNDI = "jdbc/__laborex_pool";

    public int filsHttpMax = 5;
    public String pool = "";
    public int poolMax = 32;
    public boolean poolValidation;
    public int poolFuiteSecondes;
    /** Reprise apres coupure : toutes les connexions jetees si l'une est morte, nouvelles tentatives de creation. */
    public boolean poolToutJeter;
    public int poolTentatives;
    /** Intervalle entre deux essais de creation (s ; 10 par defaut dans Payara). */
    public int poolIntervalle = 10;
    /**
     * Tenena, caisse11 (19/12) : delai d'inactivite du pool (idle-timeout-in-seconds, 300 s par defaut dans Payara ; 0
     * : jamais fermees). Le minuteur de Payara passe toutes les idle-timeout secondes et remplace les connexions libres
     * restees inactives plus longtemps : une connexion reste au repos au plus deux fois ce delai.
     */
    public int poolInactiviteSecondes = INACTIVITE_DEFAUT;
    public static final int INACTIVITE_DEFAUT = 300, INACTIVITE_DISTANTE = 120;
    /** URL de la base declaree dans le pool (sans le mot de passe, qui est une autre propriete). */
    public String poolUrl = "";
    /**
     * Hote de la base du pool : celui de l'url, sinon la propriete serverName (retour du 18/11 : les pools d'appaul
     * n'ont que serverName ; sans lui, chaque poste se croyait l'hote de la base et lancait les taches du serveur).
     */
    public String poolHote = "";
    /**
     * Retour du 18/11 (R3) : proprietes du pilote posees par 1-configurer-payara.ps1 -PoolSeulement. Delais de
     * connexion et de lecture en ms (0 : absents, le pilote attend sans fin), tcpKeepAlive.
     */
    public int poolDelaiConnexionMs, poolDelaiLectureMs;
    public boolean poolMaintien;
    public String niveauSurveillancePool = "OFF", niveauSurveillanceFils = "OFF";
    public List<String> optionsJvm = new ArrayList<>();
    public boolean lu;
    /**
     * Etape C4 du plan des sondes (16/12) : rotation de server.log (config/logging.properties), -1 si inconnue. A 2 Mo,
     * un fichier tenait 11 a 105 min pendant un flot d'erreurs (ferke) ; deux rotations dans la meme seconde ecrasaient
     * un fichier (sanwi : 06:46 a 14:16 perdus).
     */
    public long rotationOctets = -1;
    public int historiqueFichiers = -1;
    public static final long ROTATION_CONSEILLEE = 20L * 1024 * 1024;
    public static final long ROTATION_MIN = 10L * 1024 * 1024;
    public static final int HISTORIQUE_MIN = 20, HISTORIQUE_CONSEILLE = 30;
    static final String CLE_ROTATION = "com.sun.enterprise.server.logging.GFFileHandler.rotationLimitInBytes";
    static final String CLE_HISTORIQUE = "com.sun.enterprise.server.logging.GFFileHandler.maxHistoryFiles";

    /** Lit la rotation de server.log dans le texte de logging.properties (valeurs inconnues : -1). */
    public ConfigPayara lireJournal(String proprietes) {
        rotationOctets = -1;
        historiqueFichiers = -1;
        for (String l : (proprietes == null ? "" : proprietes).split("\\r?\\n")) {
            String t = l.trim();
            int i = t.indexOf('=');
            if (t.startsWith("#") || i < 0) {
                continue;
            }
            String cle = t.substring(0, i).trim(), v = t.substring(i + 1).trim();
            try {
                if (CLE_ROTATION.equals(cle)) {
                    rotationOctets = Long.parseLong(v);
                } else if (CLE_HISTORIQUE.equals(cle)) {
                    historiqueFichiers = Integer.parseInt(v);
                }
            } catch (NumberFormatException e) {
                /* valeur illisible : inconnue */
            }
        }
        return this;
    }

    private static String attribut(String balise, String nom) {
        Matcher m = Pattern.compile("\\s" + Pattern.quote(nom) + "=\"([^\"]*)\"").matcher(balise);
        return m.find() ? m.group(1) : null;
    }

    /** Valeur d'une propriete du pool (url, serverName, socketTimeout...), ou null si absente. */
    private static String propriete(String corps, String nom) {
        /* nom sans distinction de casse, attributs dans n'importe quel ordre (pontmain, 03/12) */
        Matcher m = Pattern
                .compile("<property\\b[^>]*\\sname=\"" + Pattern.quote(nom) + "\"[^>]*>", Pattern.CASE_INSENSITIVE)
                .matcher(corps);
        if (!m.find()) {
            return null;
        }
        Matcher v = Pattern.compile("\\svalue=\"([^\"]*)\"").matcher(m.group());
        return v.find() ? v.group(1).replace("&amp;", "&") : null;
    }

    /** Commande qui regle le pool sur un poste (dossier outils/officine de Prestige, PowerShell en administrateur). */
    public static final String COMMANDE_POOL = ".\\1-configurer-payara.ps1 -PoolSeulement -Redemarrer";

    /**
     * Retour du 18/11 (R3) : ce qui manque au pool pour survivre a une coupure du reseau ou de la base (verification
     * avant emploi, delais de connexion et de lecture, tcpKeepAlive). Vide : pool regle. Regle unique de
     * l'auto-diagnostic et de l'onglet Reglages de Stabilite du serveur.
     */
    public List<String> manquesPool() {
        List<String> l = new ArrayList<>();
        if (!poolValidation) {
            l.add("verification avant emploi (une connexion coupee est distribuee quand meme)");
        }
        if (poolDelaiConnexionMs <= 0) {
            l.add("delai de connexion (connectTimeout)");
        }
        if (poolDelaiLectureMs <= 0) {
            l.add("delai de lecture (socketTimeout : sans lui, une coupure fige la caisse)");
        } else if (poolDelaiLectureMs < DELAI_LECTURE_MIN_MS) {
            l.add("delai de lecture trop court (" + poolDelaiLectureMs + " ms ; au moins " + DELAI_LECTURE_MIN_MS
                    + " ms : les etats longs)");
        }
        if (!poolMaintien) {
            l.add("tcpKeepAlive (garde vivantes les connexions au repos entre la caisse et le serveur)");
        }
        /*
         * Journaux des postes de capitale (08/12, H) : la reprise de l'ancien conseil (essais pendant la requete, pool
         * jete) figeait les caisses 2 a 5 min a chaque coupure ; seul l'onglet Reglages le disait, aucun poste n'etait
         * prevenu. Meme regle que l'onglet (pool-reprise).
         */
        if (poolToutJeter || poolTentatives > 0) {
            l.add("reprise du pool (" + (poolTentatives > 0
                    ? poolTentatives + " essai" + (poolTentatives > 1 ? "s" : "") + " toutes les " + poolIntervalle
                            + " s, jusqu'a " + (poolTentatives * poolIntervalle) + " s de gel par requete"
                    : "aucun essai") + (poolToutJeter ? ", tout le pool jete sur une connexion morte" : "")
                    + " ; attendu : aucun essai, pool conserve, comme le defaut de Payara)");
        }
        return l;
    }

    /** Delai de lecture minimal, celui de 1-configurer-payara.ps1 (les etats les plus longs). */
    public static final int DELAI_LECTURE_MIN_MS = 60000;

    /** Etat lisible des reglages du pool (sans mot de passe). */
    public String etatPool() {
        return "verification " + (poolValidation ? "activee" : "desactivee") + " ; delai de connexion "
                + (poolDelaiConnexionMs > 0 ? poolDelaiConnexionMs + " ms" : "absent") + " ; delai de lecture "
                + (poolDelaiLectureMs > 0 ? poolDelaiLectureMs + " ms" : "absent") + " ; tcpKeepAlive "
                + (poolMaintien ? "oui" : "non");
    }

    private static int entier(String v, int defaut) {
        try {
            return v == null ? defaut : Integer.parseInt(v.trim());
        } catch (NumberFormatException e) {
            return defaut;
        }
    }

    /** Lecture de domain.xml ; renvoie une configuration « non lue » si le texte est vide ou illisible. */
    public static ConfigPayara lire(String xml) {
        ConfigPayara c = new ConfigPayara();
        if (xml == null || xml.isEmpty()) {
            return c;
        }
        Matcher res = Pattern.compile("<jdbc-resource[^>]*jndi-name=\"" + Pattern.quote(POOL_JNDI) + "\"[^>]*>")
                .matcher(xml);
        if (res.find()) {
            c.pool = attribut(res.group(), "pool-name");
            Matcher p = Pattern.compile("<jdbc-connection-pool[^>]*\\sname=\"" + Pattern.quote(c.pool) + "\"[^>]*>")
                    .matcher(xml);
            if (p.find()) {
                String b = p.group();
                c.poolMax = entier(attribut(b, "max-pool-size"), 32);
                c.poolValidation = "true".equalsIgnoreCase(attribut(b, "is-connection-validation-required"));
                c.poolFuiteSecondes = entier(attribut(b, "connection-leak-timeout-in-seconds"), 0);
                c.poolToutJeter = "true".equalsIgnoreCase(attribut(b, "fail-all-connections"));
                c.poolTentatives = entier(attribut(b, "connection-creation-retry-attempts"), 0);
                c.poolIntervalle = entier(attribut(b, "connection-creation-retry-interval-in-seconds"), 10);
                c.poolInactiviteSecondes = entier(attribut(b, "idle-timeout-in-seconds"), INACTIVITE_DEFAUT);
                int finPool = xml.indexOf("</jdbc-connection-pool>", p.start());
                String corps = finPool < 0 ? "" : xml.substring(p.start(), finPool);
                c.poolUrl = StringUtils.defaultString(propriete(corps, "url"));
                /*
                 * meme lecture que la sauvegarde et la reparation du pool (pontmain, 03/12 : ServerName, ordre libre)
                 */
                rest.service.impl.sauvegarde.PoolMariaDb lu = rest.service.impl.sauvegarde.PoolMariaDb.lire(xml);
                c.poolHote = lu != null && lu.adresseLue ? lu.hote : "";
                c.poolDelaiConnexionMs = entier(propriete(corps, "connectTimeout"), 0);
                c.poolDelaiLectureMs = entier(propriete(corps, "socketTimeout"), 0);
                c.poolMaintien = "true".equalsIgnoreCase(propriete(corps, "tcpKeepAlive"));
            }
        }
        int debut = xml.indexOf("<config name=\"server-config\"");
        int fin = debut < 0 ? -1 : xml.indexOf("</config>", debut);
        String cfg = debut < 0 || fin < 0 ? "" : xml.substring(debut, fin);
        Matcher t = Pattern.compile("<thread-pool[^>]*\\sname=\"http-thread-pool\"[^>]*>").matcher(cfg);
        if (t.find()) {
            c.filsHttpMax = entier(attribut(t.group(), "max-thread-pool-size"), 5);
        }
        Matcher mon = Pattern.compile("<module-monitoring-levels[^>]*>").matcher(cfg);
        if (mon.find()) {
            String jdbc = attribut(mon.group(), "jdbc-connection-pool"), fils = attribut(mon.group(), "thread-pool");
            c.niveauSurveillancePool = jdbc == null ? "OFF" : jdbc.toUpperCase(Locale.ROOT);
            c.niveauSurveillanceFils = fils == null ? "OFF" : fils.toUpperCase(Locale.ROOT);
        }
        Matcher o = Pattern.compile("<jvm-options>([^<]*)</jvm-options>").matcher(cfg);
        while (o.find()) {
            c.optionsJvm.add(o.group(1).trim());
        }
        c.lu = !cfg.isEmpty();
        return c;
    }

    /**
     * Fils HTTP conseilles pour UN Payara : une caisse (un utilisateur, mais chaque ecran lance plusieurs appels a la
     * fois) 50 ; le serveur, qui sert aussi les terminaux et les telephones, 100.
     */
    public static int filsConseilles(boolean serveur) {
        return serveur ? 100 : 50;
    }

    /** Vrai si l'hote designe cette machine (adresse de bouclage ou nom de la machine). */
    public static boolean locale(String hote, String nomMachine) {
        return locale(hote, nomMachine, java.util.Collections.emptyList());
    }

    /**
     * Vrai si l'hote designe cette machine : adresse de bouclage, nom de la machine, ou l'une de ses adresses (retour
     * du 03/11 : le pool du serveur peut viser sa propre adresse IP).
     */
    public static boolean locale(String hote, String nomMachine, java.util.Collection<String> adresses) {
        String h = hote == null ? "" : hote.trim().toLowerCase(Locale.ROOT);
        if (h.equals("127.0.0.1") || h.equals("localhost") || h.equals("::1") || h.equals("[::1]")
                || (nomMachine != null && h.equalsIgnoreCase(nomMachine.trim()))) {
            return true;
        }
        for (String a : adresses) {
            if (a != null && !h.isEmpty() && h.equalsIgnoreCase(a.trim())) {
                return true;
            }
        }
        return false;
    }

    static boolean ipv4(String hote) {
        return hote != null && hote.matches("\\d{1,3}(\\.\\d{1,3}){3}");
    }

    /** « file=D:/... » sans guillemets dans une option -Xlog : refusee par Java (retour du 22/11). */
    static final java.util.regex.Pattern GC_SANS_GUILLEMETS = java.util.regex.Pattern.compile("file=[A-Za-z]:[/\\\\]");

    /** « D:/payara5/logs » -> « /payara5/logs » : chemin du meme disque, sans le « : » qu'une option -Xlog refuse. */
    static String sansLecteur(String chemin) {
        return chemin == null ? "" : chemin.replace('\\', '/').replaceFirst("^[A-Za-z]:", "");
    }

    private static boolean option(List<String> options, String prefixe) {
        for (String o : options) {
            if (o.startsWith(prefixe)) {
                return true;
            }
        }
        return false;
    }

    private static String valeur(List<String> options, String prefixe) {
        for (String o : options) {
            if (o.startsWith(prefixe)) {
                return o.substring(prefixe.length());
            }
        }
        return null;
    }

    /** Hote de MariaDB dans une URL JDBC (vide si illisible). */
    public static String hoteBase(String url) {
        Matcher m = url == null ? null : Pattern.compile("jdbc:(?:mariadb|mysql)://([^:/?]+)").matcher(url);
        return m != null && m.find() ? m.group(1) : "";
    }

    /**
     * « 90 s », « 4 min », « 2 min 2 s » : exacte, jamais arrondie vers le bas (contre-verification du 19/12 : 122 s
     * affichait « 2 min »).
     */
    static String duree(long secondes) {
        if (secondes < 120) {
            return secondes + " s";
        }
        return secondes / 60 + " min" + (secondes % 60 == 0 ? "" : " " + secondes % 60 + " s");
    }

    /** asadmin echappe les « : » d'une option de la JVM. */
    static String echapper(String option) {
        return option.replace(":", "\\:");
    }

    private static Reglage reglage(List<Reglage> l, String cle, String libelle, String actuel, String conseille,
            Niveau niveau, String explication, String ligne) {
        Reglage r = new Reglage("PAYARA", cle, libelle);
        r.actuel = actuel;
        r.conseille = conseille;
        r.niveau = niveau;
        r.explication = explication;
        r.ligne = ligne;
        l.add(r);
        return r;
    }

    /**
     * Reglages de Payara conseilles.
     *
     * @param options
     *            options de la JVM en cours (RuntimeMXBean)
     * @param heapConseille
     *            memoire conseillee du serveur Java (octets)
     * @param dossierVidages
     *            dossier des vidages memoire et rapports de plantage (barres obliques)
     * @param dossierLogs
     *            dossier des journaux de Payara (barres obliques)
     */
    public List<Reglage> comparer(List<String> options, long heapConseille, int postes, String dossierVidages,
            String dossierLogs) {
        return comparer(options, heapConseille, true, true, dossierVidages, dossierLogs);
    }

    /**
     * @param serveur
     *            poste serveur (sinon : poste de caisse)
     * @param mariadbLocale
     *            MariaDB tourne sur cette machine
     */
    public List<Reglage> comparer(List<String> options, long heapConseille, boolean serveur, boolean mariadbLocale,
            String dossierVidages, String dossierLogs) {
        List<Reglage> l = new ArrayList<>();
        int fils = filsConseilles(serveur);
        reglage(l, "http-thread-pool", "Fils HTTP (requêtes traitées en même temps)", String.valueOf(filsHttpMax),
                String.valueOf(fils),
                filsHttpMax < 25 ? Niveau.CRITIQUE : filsHttpMax < fils ? Niveau.A_AJUSTER : Niveau.OK,
                "Avec " + filsHttpMax + " fils, une " + (filsHttpMax + 1)
                        + "e requête attend qu'une autre se termine : les caisses se figent aux heures de pointe.",
                "asadmin set configs.config.server-config.thread-pools.thread-pool.http-thread-pool.max-thread-pool-size="
                        + fils);
        reglage(l, "pool-validation", "Contrôle des connexions à la base", poolValidation ? "activé" : "désactivé",
                "activé", poolValidation ? Niveau.OK : Niveau.A_AJUSTER,
                "Après un redémarrage de MariaDB ou une coupure réseau, les connexions mortes sont remplacées au lieu de faire échouer les ventes.",
                /* activation en dernier : Payara la refuse tant que la methode est « table » sans table */
                "asadmin set resources.jdbc-connection-pool." + pool + ".connection-validation-method=custom-validation"
                        + "\nasadmin set resources.jdbc-connection-pool." + pool
                        + ".validation-classname=org.glassfish.api.jdbc.validation.MySQLConnectionValidation"
                        + "\nasadmin set resources.jdbc-connection-pool." + pool
                        + ".is-connection-validation-required=true");
        boolean delaisOk = poolDelaiConnexionMs > 0 && poolDelaiLectureMs >= DELAI_LECTURE_MIN_MS && poolMaintien;
        reglage(l, "pool-delais", "Délais et maintien des connexions",
                "connexion " + (poolDelaiConnexionMs > 0 ? poolDelaiConnexionMs + " ms" : "absent") + ", lecture "
                        + (poolDelaiLectureMs > 0 ? poolDelaiLectureMs + " ms" : "absent") + ", tcpKeepAlive "
                        + (poolMaintien ? "oui" : "non"),
                "connexion 5000 ms, lecture 600000 ms, tcpKeepAlive oui", delaisOk ? Niveau.OK : Niveau.A_AJUSTER,
                "Une connexion au repos coupée par le réseau échoue en un temps borné au lieu de figer la caisse, et tcpKeepAlive garde vivantes les connexions au repos entre la caisse et le serveur. Sur un poste : "
                        + COMMANDE_POOL + ".",
                "asadmin set resources.jdbc-connection-pool." + pool + ".property.connectTimeout=5000"
                        + "\nasadmin set resources.jdbc-connection-pool." + pool + ".property.socketTimeout=600000"
                        + "\nasadmin set resources.jdbc-connection-pool." + pool + ".property.tcpKeepAlive=true");
        reglage(l, "pool-fuite", "Détection des connexions non rendues",
                poolFuiteSecondes > 0 ? poolFuiteSecondes + " s" : "désactivée", "300 s",
                poolFuiteSecondes > 0 ? Niveau.OK : Niveau.A_AJUSTER,
                "Écrit dans le journal l'endroit du code qui garde une connexion plus de 5 minutes : la cause d'un pool épuisé.",
                "asadmin set resources.jdbc-connection-pool." + pool + ".connection-leak-timeout-in-seconds=300");
        /*
         * J30-2 (capitale, 30/11) : l'ancien conseil (fail-all-connections, 6 essais toutes les 10 s) figeait les
         * caisses, car Payara fait ces essais PENDANT la requete. Banc du 01/12 : 150 s de gel par requete quand la
         * base refuse ; avec le defaut de Payara, echec en 9 ms et reprise des le retour de la base, y compris pour un
         * Payara demarre avant elle. Les connexions mortes sont deja remplacees par la verification avant emploi.
         */
        boolean repriseOk = !poolToutJeter && poolTentatives == 0;
        String actuelReprise = (poolTentatives > 0
                ? poolTentatives + " essai" + (poolTentatives > 1 ? "s" : "") + " toutes les " + poolIntervalle
                        + " s (jusqu'à " + (poolTentatives * poolIntervalle) + " s de gel par requête)"
                : "aucun essai") + (poolToutJeter ? ", tout le pool jeté sur une connexion morte" : "");
        reglage(l, "pool-reprise", "Reprise du pool après une coupure", actuelReprise,
                "aucun essai, pool conservé (défaut de Payara)", repriseOk ? Niveau.OK : Niveau.A_AJUSTER,
                "Payara fait ses essais de connexion pendant la requête de la caissière : quand la base refuse, la caisse se fige "
                        + "(150 s mesurées avec 6 essais toutes les 10 s) et chaque essai refusé rapproche le blocage « Host blocked ». "
                        + "Sans essai, la requête échoue tout de suite et tout repart dès le retour de la base, sans redémarrage. "
                        + "Les connexions mortes sont remplacées par le contrôle avant emploi. Sur un poste : redémarrer Payara après le réglage.",
                "asadmin set resources.jdbc-connection-pool." + pool + ".fail-all-connections=false"
                        + "\nasadmin set resources.jdbc-connection-pool." + pool
                        + ".connection-creation-retry-attempts=0");
        /*
         * Tenena, caisse11 (17 au 19/12) : 16 requetes figees 19 s, chacune sur une connexion morte en silence pendant
         * son repos. Base sur une autre machine : 120 s, soit au plus 4 min de repos ; base sur cette machine : pas de
         * reseau entre les deux, le defaut de Payara suffit.
         */
        int inactivite = mariadbLocale ? INACTIVITE_DEFAUT : INACTIVITE_DISTANTE;
        reglage(l, "pool-inactivite", "Fermeture des connexions inactives",
                poolInactiviteSecondes > 0 ? poolInactiviteSecondes + " s" : "jamais fermées (0)", inactivite + " s",
                poolInactiviteSecondes > 0 && poolInactiviteSecondes <= inactivite ? Niveau.OK : Niveau.A_AJUSTER,
                (mariadbLocale
                        ? "MariaDB est sur cette machine : aucun réseau ne coupe les connexions au repos, la valeur par défaut de Payara suffit."
                        : "MariaDB est sur une autre machine : le réseau (pare-feu, antivirus, veille) peut couper une connexion au repos sans prévenir, et la vente suivante attend alors environ 19 s. Avec "
                                + inactivite + " s, Payara renouvelle en temps normal les connexions libres dans les "
                                + duree(2L * inactivite)
                                + " qui suivent leur dernier emploi (un passage est sauté si des requêtes attendent une connexion) : le risque baisse, sans garantie si le réseau coupe plus tôt.")
                        + (poolInactiviteSecondes > 0
                                ? " Aujourd'hui : jusqu'à " + duree(2L * poolInactiviteSecondes) + " de repos."
                                : " Aujourd'hui : connexions jamais fermées."),
                "asadmin set resources.jdbc-connection-pool." + pool + ".idle-timeout-in-seconds=" + inactivite);
        String hote = poolHote.isEmpty() ? hoteBase(poolUrl) : poolHote;
        if (mariadbLocale) {
            boolean boucle = "127.0.0.1".equals(hote);
            reglage(l, "pool-adresse", "Adresse de la base dans le pool", hote.isEmpty() ? "?" : hote, "127.0.0.1",
                    boucle || hote.isEmpty() ? Niveau.OK : Niveau.A_AJUSTER,
                    "localhost".equalsIgnoreCase(hote)
                            ? "localhost fonctionne, mais Windows essaie parfois d'abord l'adresse IPv6 ::1 : 127.0.0.1 ne dépend de rien."
                            : "MariaDB est sur cette machine : 127.0.0.1 ne dépend ni de la box ni de la carte réseau, souvent pas prêtes après une coupure.",
                    poolUrl.isEmpty() || boucle ? "" : "asadmin set \"resources.jdbc-connection-pool." + pool
                            + ".property.url=" + poolUrl.replaceFirst("//[^:/?]+", "//127.0.0.1") + "\"");
        } else {
            boolean ip = ipv4(hote);
            reglage(l, "pool-adresse", "Adresse du serveur de base dans le pool", hote.isEmpty() ? "?" : hote,
                    "adresse IP fixe du serveur", ip || hote.isEmpty() ? Niveau.OK : Niveau.A_AJUSTER,
                    ip ? "Adresse IP : vérifiez qu'elle est RÉSERVÉE au serveur dans la box (sinon elle peut changer après une coupure)."
                            : "Un nom d'ordinateur doit être traduit par le réseau ; après une coupure, la box redémarre après les postes et la traduction échoue. Mettez l'adresse IP du serveur, réservée dans la box.",
                    poolUrl.isEmpty() || ip ? "" : "asadmin set \"resources.jdbc-connection-pool." + pool
                            + ".property.url=" + poolUrl.replaceFirst("//[^:/?]+", "//<IP_DU_SERVEUR>") + "\"");
        }
        reglage(l, "surveillance", "Compteurs du pool et des fils",
                "pool " + niveauSurveillancePool + ", fils " + niveauSurveillanceFils, "HIGH",
                "HIGH".equals(niveauSurveillancePool) ? Niveau.OK : Niveau.A_AJUSTER,
                "Donne au Centre de support le nombre de connexions utilisées et en attente.",
                "asadmin set configs.config.server-config.monitoring-service.module-monitoring-levels.jdbc-connection-pool=HIGH"
                        + "\nasadmin set configs.config.server-config.monitoring-service.module-monitoring-levels.thread-pool=HIGH");

        String xmx = valeur(options, "-Xmx"), xms = valeur(options, "-Xms");
        String h = heapConseille % ReglagesServeur.GO == 0 ? (heapConseille / ReglagesServeur.GO) + "g"
                : (heapConseille / ReglagesServeur.MO) + "m";
        StringBuilder memoire = new StringBuilder();
        if (xmx != null) {
            memoire.append("asadmin delete-jvm-options -Xmx").append(xmx).append('\n');
        }
        if (xms != null) {
            memoire.append("asadmin delete-jvm-options -Xms").append(xms).append('\n');
        }
        memoire.append("asadmin create-jvm-options -Xmx").append(h).append("\nasadmin create-jvm-options -Xms")
                .append(h);
        long actuelle = xmx == null ? -1 : ReglagesServeur.octets(xmx);
        boolean assez = actuelle >= heapConseille * 0.9;
        reglage(l, "Xms", "Mémoire du serveur Java (-Xms = -Xmx)",
                "-Xms " + (xms == null ? "absente" : xms) + ", -Xmx " + (xmx == null ? "absente" : xmx), h,
                !assez && actuelle >= 0 && actuelle < heapConseille * 0.66 ? Niveau.CRITIQUE
                        : xms != null && xms.equalsIgnoreCase(xmx) && assez ? Niveau.OK : Niveau.A_AJUSTER,
                "Assez de mémoire pour le serveur, réservée dès le démarrage : elle ne manque pas plus tard, quand Windows l'a donnée à d'autres.",
                memoire.toString());
        reglage(l, "HeapDumpOnOutOfMemoryError", "Vidage mémoire en cas de mémoire épuisée",
                option(options, "-XX:+HeapDumpOnOutOfMemoryError") ? "activé" : "désactivé", "activé",
                option(options, "-XX:+HeapDumpOnOutOfMemoryError") && option(options, "-XX:HeapDumpPath=") ? Niveau.OK
                        : Niveau.A_AJUSTER,
                "Montre ce qui remplissait la mémoire au moment de l'arrêt (fichier .hprof).",
                "asadmin create-jvm-options -XX\\:+HeapDumpOnOutOfMemoryError\nasadmin create-jvm-options "
                        + echapper("-XX:HeapDumpPath=" + dossierVidages));
        reglage(l, "ErrorFile", "Rapport de plantage de Java",
                option(options, "-XX:ErrorFile=") ? "configuré" : "par défaut", "dans le dossier du support",
                option(options, "-XX:ErrorFile=") ? Niveau.OK : Niveau.A_AJUSTER,
                "Le rapport hs_err est écrit là où le Centre de support le cherche.",
                "asadmin create-jvm-options " + echapper("-XX:ErrorFile=" + dossierVidages + "/hs_err_pid%p.log"));
        /*
         * retour du 22/11 (caisses de 8 Go) : le « : » du lecteur (D:) coupe l'option -Xlog et Java refuse de demarrer
         * (« Invalid -Xlog option »). Le chemin est donc donne sans lecteur (« /payara5/... ») : Payara tourne depuis
         * le dossier de son domaine, sur le meme disque que ses journaux. Pas de guillemets : la liste des commandes
         * admises (ApplicationPayara) et cmd les refusent. Une option deja posee sous l'ancienne forme est critique :
         * Payara ne redemarrera pas tant qu'elle reste.
         */
        String gcBloquant = null;
        for (String o : options) {
            if (o.startsWith("-Xlog:gc") && GC_SANS_GUILLEMETS.matcher(o).find()) {
                gcBloquant = o;
            }
        }
        String gcConseille = "asadmin create-jvm-options " + echapper(
                "-Xlog:gc*:file=" + sansLecteur(dossierLogs) + "/gc.log:time,uptime:filecount=5,filesize=20m");
        reglage(l, "gc-log", "Journal du ramasse-miettes",
                gcBloquant != null ? "option invalide (Java ne démarre pas)"
                        : option(options, "-Xlog:gc") ? "activé" : "désactivé",
                "activé",
                gcBloquant != null ? Niveau.CRITIQUE : option(options, "-Xlog:gc") ? Niveau.OK : Niveau.A_AJUSTER,
                gcBloquant != null
                        ? "Le chemin du journal contient la lettre du disque (D:) : au prochain redémarrage, Java refusera de démarrer et Payara ne repartira pas. Retirer l'option et la reposer corrigée."
                        : "Montre si le serveur passait son temps à libérer de la mémoire avant de ralentir ou de tomber (5 fichiers de 20 Mo).",
                (gcBloquant != null ? "asadmin delete-jvm-options " + echapper(gcBloquant) + "\n" : "") + gcConseille);
        /*
         * etape C4 du plan des sondes (16/12) : Full GC force chaque heure par System.gc() (ramasse-miettes distribue
         * de RMI), jusqu'a 1 s d'arret de toutes les requetes (capitale, caisse4). -XX:+ExplicitGCInvokesConcurrent le
         * fait sans arret ; -XX:+DisableExplicitGC, deja pose sur certains postes, l'evite aussi.
         */
        boolean gcExpliciteOk = option(options, "-XX:+ExplicitGCInvokesConcurrent")
                || option(options, "-XX:+DisableExplicitGC");
        reglage(l, "gc-explicite", "Ramasse-miettes demandé par le système (System.gc)",
                option(options, "-XX:+ExplicitGCInvokesConcurrent") ? "sans arrêt"
                        : option(options, "-XX:+DisableExplicitGC") ? "ignoré" : "arrêt complet",
                "sans arrêt", gcExpliciteOk ? Niveau.OK : Niveau.A_AJUSTER,
                "Une collection complète forcée chaque heure arrête toutes les requêtes jusqu'à 1 s (capitale). Avec cette option, elle se fait sans arrêter les caisses.",
                gcExpliciteOk ? "" : "asadmin create-jvm-options " + echapper("-XX:+ExplicitGCInvokesConcurrent"));
        if (rotationOctets >= 0 || historiqueFichiers >= 0) {
            boolean rotationOk = rotationOctets >= ROTATION_MIN
                    && (historiqueFichiers == 0 || historiqueFichiers >= HISTORIQUE_MIN);
            String commande = "asadmin set-log-attributes " + CLE_ROTATION + "=" + ROTATION_CONSEILLEE
                    + (historiqueFichiers > 0 && historiqueFichiers < HISTORIQUE_MIN
                            ? ":" + CLE_HISTORIQUE + "=" + HISTORIQUE_CONSEILLE : "");
            reglage(l, "journal-rotation", "Taille des fichiers du journal de Payara (server.log)",
                    (rotationOctets < 0 ? "?" : ReglagesServeur.taille(rotationOctets)) + ", "
                            + (historiqueFichiers == 0 ? "fichiers gardés sans limite"
                                    : historiqueFichiers < 0 ? "? fichiers gardés"
                                            : historiqueFichiers + " fichiers gardés"),
                    ReglagesServeur.taille(ROTATION_CONSEILLEE) + ", au moins " + HISTORIQUE_MIN + " fichiers gardés",
                    rotationOk ? Niveau.OK : Niveau.A_AJUSTER,
                    "Avec des fichiers de 2 Mo, une erreur du matin est effacée l'après-midi, et deux rotations dans la même seconde écrasent un fichier. Le changement prend effet sans redémarrage.",
                    rotationOk ? "" : commande);
        }
        return l;
    }

    /** Commandes asadmin des reglages a appliquer (domaine arrete puis redemarre pour la memoire et les options). */
    public static String script(List<Reglage> reglages) {
        return script(reglages, "domain1");
    }

    /** Idem, pour le domaine en cours (nom du dossier de com.sun.aas.instanceRoot). */
    public static String script(List<Reglage> reglages, String domaine) {
        StringBuilder sb = new StringBuilder(
                "REM Reglages conseilles par Prestige (a lancer dans le dossier bin de Payara)\n");
        for (Reglage r : reglages) {
            if (r.niveau != Niveau.OK && r.ligne != null && r.ligne.startsWith("asadmin")) {
                sb.append("REM ").append(r.libelle).append('\n').append(r.ligne.replace("asadmin ", "call asadmin "))
                        .append('\n');
            }
        }
        return sb.append("call asadmin restart-domain ").append(domaine).append('\n').toString();
    }
}
