package rest.service.impl.serveur;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * STABILITE DU SERVEUR (besoins du 11/10, lot 4) : cause probable d'un arret brutal du serveur, d'apres les indices
 * releves au redemarrage. Regles pures (testees a part).
 * <p>
 * Indices :
 * <ul>
 * <li>journal « Systeme » de Windows (lu en XML, independant de la langue) : 41 Kernel-Power (redemarrage sans arret
 * propre : coupure de courant, bouton maintenu), 6008 (arret inattendu precedent), 1074 (redemarrage demande, mises a
 * jour), 6005 / 12 Kernel-General (demarrage de Windows), 7031 / 7034 (service arrete de facon inattendue) ;</li>
 * <li>extrait du server.log de la session tombee (OutOfMemoryError, disque plein, pool sature) ;</li>
 * <li>rapport de plantage de la JVM (hs_err_pid*.log), vidage memoire (*.hprof) ;</li>
 * <li>dernier etat connu (memoire, disque) et redemarrage de MariaDB.</li>
 * </ul>
 */
public final class CauseArret {

    public enum Code {
        PLANTAGE_JVM("Plantage de Java (rapport hs_err)", "FATAL"), MEMOIRE("Mémoire du serveur Java épuisée", "FATAL"),
        DISQUE_PLEIN("Disque plein", "FATAL"),
        COUPURE_COURANT("Coupure de courant ou arrêt brutal de la machine", "WARN"),
        /*
         * rapport du 26/10 (S1) : Windows arrete proprement (mises a jour, extinction du soir) n'est pas une panne du
         * serveur : information, tracee dans l'historique, sans incident au Centre de support
         */
        REDEMARRAGE_WINDOWS("Redémarrage de Windows (mises à jour ou demande)", "INFO"),
        EXTINCTION_MACHINE("Extinction normale de la machine", "INFO"),
        REDEMARRAGE_MACHINE("Redémarrage de la machine", "WARN"),
        ARRET_SERVICE("Service du serveur arrêté de façon inattendue", "FATAL"),
        MEMOIRE_PROBABLE("Mémoire presque saturée avant l'arrêt", "ERROR"),
        BASE_SATUREE("Connexions à la base saturées", "ERROR"), MARIADB_ARRETEE("MariaDB s'est aussi arrêtée", "ERROR"),
        /*
         * journaux de la capitale du 30/11 (J30-3) : trois echecs de connexion que BASE_SATUREE confondait avec une
         * saturation (et pour lesquels « agrandir le pool » ne sert a rien)
         */
        POOL_SANS_MOT_DE_PASSE("Pool de connexions modifié pendant que le serveur tournait", "WARN"),
        BASE_BLOQUEE("Poste bloqué par MariaDB (trop d'erreurs de connexion)", "ERROR"),
        BASE_INJOIGNABLE("Base de données injoignable", "ERROR"),
        /*
         * journal d'appaul du 21/11 (N6) : le serveur a ete arrete puis relance sur une autre version de Prestige ;
         * c'est une mise a jour, pas une panne : historique du serveur, sans incident au Centre de support
         */
        MISE_A_JOUR("Arrêt pour la mise à jour de Prestige", "INFO"),
        ARRET_FORCE("Arrêt forcé, sans erreur visible", "WARN");

        public final String libelle, niveau;

        Code(String libelle, String niveau) {
            this.libelle = libelle;
            this.niveau = niveau;
        }
    }

    /** Evenement du journal Windows. */
    public static final class EvenementWindows {
        public final int id;
        public final String source, donnees;
        public final LocalDateTime quand;

        public EvenementWindows(int id, String source, LocalDateTime quand, String donnees) {
            this.id = id;
            this.source = source == null ? "" : source;
            this.quand = quand;
            this.donnees = donnees == null ? "" : donnees;
        }
    }

    /** Indices releves au redemarrage. */
    public static final class Indices {
        public LocalDateTime dernierSigne, redemarrage;
        public List<EvenementWindows> windows = new ArrayList<>();
        public String extraitLog = "";
        public boolean rapportJvm, vidageMemoire, mariadbRedemarree;
        public long memoirePct = -1, disqueLibreMo = -1;
        /**
         * Version de Prestige au dernier battement (fichier temoin) et version qui redemarre ; vide ou null si inconnue
         * (temoin ecrit par une version qui ne la notait pas).
         */
        public String versionAvant, versionApres;
        /**
         * journal support du 26/11 (J26-6) : le temoin est lisible mais ne porte aucune version. Il a donc ete ecrit
         * par une version anterieure au 22/11, qui ne notait pas la sienne.
         */
        public boolean temoinSansVersion;
        /**
         * Support d'appaul du 08/12 (point 4) : demarrage de la JVM et de l'application notes par le temoin de la
         * session tombee ; null si inconnus (temoin ecrit par une version qui ne les notait pas).
         */
        public LocalDateTime jvmDemarreeAvant, applicationDemarreeAvant;
    }

    /** Ecart minimal entre la JVM et l'application pour parler de redeploiement a chaud (le lancement en prend 3). */
    static final long REDEPLOIEMENT_APRES_JVM_MIN = 5;
    /** Arret au plus tant de minutes apres le redeploiement : c'est le redemarrage de la mise a jour. */
    static final long ARRET_APRES_DEPLOIEMENT_MAX_MIN = 30;

    /**
     * Support d'appaul du 08/12 (point 4) : l'application avait ete redeployee a chaud (plus de 5 min apres le
     * demarrage de la JVM) au plus 30 min avant le dernier battement. L'arret qui suit est celui de la mise a jour.
     */
    static boolean redeploiementRecent(Indices x) {
        LocalDateTime jvm = x.jvmDemarreeAvant, appli = x.applicationDemarreeAvant, signe = x.dernierSigne;
        if (jvm == null || appli == null || signe == null || appli.isAfter(signe)) {
            return false;
        }
        return appli.isAfter(jvm.plusMinutes(REDEPLOIEMENT_APRES_JVM_MIN))
                && !appli.isBefore(signe.minusMinutes(ARRET_APRES_DEPLOIEMENT_MAX_MIN));
    }

    /** Cause retenue, avec l'explication et le conseil. */
    public static final class Diagnostic {
        public Code code;
        public String explication, conseil;
        public LocalDateTime demarrageWindows;
    }

    private CauseArret() {
    }

    static final Pattern EVENT = Pattern.compile("<Event[ >].*?</Event>", Pattern.DOTALL);
    static final Pattern ID = Pattern.compile("<EventID[^>]*>(\\d+)</EventID>");
    static final Pattern PROVIDER = Pattern.compile("<Provider Name=['\"]([^'\"]+)['\"]");
    static final Pattern TEMPS = Pattern.compile("<TimeCreated SystemTime=['\"]([^'\"]+)['\"]");
    static final Pattern DATA = Pattern.compile("<Data(?: Name=['\"][^'\"]*['\"])?>([^<]*)</Data>");

    /** Evenements d'une sortie « wevtutil qe System /f:xml » (heure locale de la machine). */
    public static List<EvenementWindows> lireWevtutil(String xml, ZoneId zone) {
        List<EvenementWindows> l = new ArrayList<>();
        if (xml == null) {
            return l;
        }
        Matcher e = EVENT.matcher(xml);
        while (e.find()) {
            String ev = e.group();
            Matcher id = ID.matcher(ev), p = PROVIDER.matcher(ev), t = TEMPS.matcher(ev), d = DATA.matcher(ev);
            if (!id.find() || !t.find()) {
                continue;
            }
            LocalDateTime quand;
            try {
                quand = LocalDateTime.ofInstant(Instant.parse(t.group(1).replaceAll("\\.(\\d{3})\\d*Z$", ".$1Z")),
                        zone);
            } catch (DateTimeParseException x) {
                continue;
            }
            StringBuilder donnees = new StringBuilder();
            while (d.find()) {
                donnees.append(d.group(1)).append(' ');
            }
            l.add(new EvenementWindows(Integer.parseInt(id.group(1)), p.find() ? p.group(1) : "", quand,
                    donnees.toString().trim()));
        }
        return l;
    }

    static final Pattern HORODATAGE_LOG = Pattern.compile("^\\[(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2})");

    /**
     * Partie d'un journal Payara comprise entre deux instants (lignes « [AAAA-MM-JJTHH:MM:SS... » ; les lignes de suite
     * d'un message suivent son horodatage). Sert a ne lire que la fin de la session tombee, pas le redemarrage.
     */
    public static String extrait(String journal, LocalDateTime debut, LocalDateTime fin) {
        if (journal == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        boolean dedans = false;
        for (String ligne : journal.split("\\r?\\n")) {
            Matcher m = HORODATAGE_LOG.matcher(ligne);
            if (m.find()) {
                LocalDateTime t = LocalDateTime.parse(m.group(1));
                dedans = (debut == null || !t.isBefore(debut)) && (fin == null || t.isBefore(fin));
            }
            if (dedans) {
                sb.append(ligne).append('\n');
            }
        }
        return sb.toString();
    }

    private static boolean dans(LocalDateTime t, LocalDateTime debut, LocalDateTime fin) {
        return t != null && (debut == null || !t.isBefore(debut)) && (fin == null || !t.isAfter(fin));
    }

    private static boolean serviceDuServeur(String donnees) {
        String d = donnees.toLowerCase(Locale.ROOT);
        return d.contains("payara") || d.contains("glassfish") || d.contains("domain1") || d.contains("prestige");
    }

    /** Redemarrage demande par les mises a jour de Windows (et non par un utilisateur). */
    private static boolean miseAJourWindows(String donnees) {
        String d = donnees.toLowerCase(Locale.ROOT);
        return d.contains("trustedinstaller") || d.contains("musnotification") || d.contains("mousocoreworker")
                || d.contains("wuauclt") || d.contains("update") || d.contains("mise à jour");
    }

    private static boolean serviceMariadb(String donnees) {
        String d = donnees.toLowerCase(Locale.ROOT);
        return d.contains("mariadb") || d.contains("mysql");
    }

    /**
     * Une vraie OutOfMemoryError, et non une option de la JVM qui la nomme (-XX:+HeapDumpOnOutOfMemoryError,
     * ExitOnOutOfMemoryError...) : le lanceur recopie sa ligne de commande au redemarrage, dans la fenetre lue (rapport
     * du 26/10, § 21, S8).
     */
    private static final java.util.regex.Pattern OUT_OF_MEMORY = java.util.regex.Pattern
            .compile("(?<![A-Za-z])OutOfMemoryError");

    static boolean memoireEpuisee(String log) {
        return OUT_OF_MEMORY.matcher(log).find();
    }

    /**
     * Prestige a ete mis a jour pendant l'arret : les deux versions sont connues et different, ou (journal support du
     * 26/11, J26-6) le temoin lisible ne portait pas de version alors que celle qui redemarre connait la sienne.
     */
    static boolean versionChangee(Indices x) {
        String avant = x.versionAvant == null ? "" : x.versionAvant.trim();
        String apres = x.versionApres == null ? "" : x.versionApres.trim();
        if (apres.isEmpty()) {
            return false;
        }
        return avant.isEmpty() ? x.temoinSansVersion : !avant.equals(apres);
    }

    /**
     * Vraie saturation des connexions (J30-3) : MariaDB refuse une connexion de plus, ou le pool de Payara est plein («
     * In-use connections equal max-pool-size »), ou un pool Hikari n'a plus de place. « Unable to acquire JDBC
     * Connection » seul ne dit pas pourquoi la connexion manque : ce n'est pas une saturation.
     */
    static boolean saturation(String log) {
        return log.contains("Too many connections") || log.contains("In-use connections equal max-pool-size")
                || log.contains("Connection is not available");
    }

    /** Payara a perdu le mot de passe du pool : un reglage du pool a ete change a chaud (J30-3). */
    static boolean poolSansMotDePasse(String log) {
        return log.contains("No password credential found");
    }

    /** MariaDB refuse ce poste apres trop d'erreurs de connexion (max_connect_errors, J30-3). */
    static boolean posteBloque(String log) {
        return log.contains("is blocked because of many connection errors");
    }

    /** Cause probable d'un arret brutal. */
    private static final Pattern DUREE_JVM = Pattern.compile("elapsed time: ([0-9]+(?:\\.[0-9]+)?) seconds");

    /** Duree de vie de la JVM notee dans un hs_err_pid (« elapsed time: N seconds »), ou null si absente. */
    public static Double dureeDeVieJvm(String rapport) {
        if (rapport == null) {
            return null;
        }
        Matcher m = DUREE_JVM.matcher(rapport);
        return m.find() ? Double.valueOf(m.group(1)) : null;
    }

    /**
     * Support du 08/12 : un hs_err_pid n'est le rapport de la session tombee que s'il a ete ecrit apres le dernier
     * signe de vie moins 5 min (regle d'avant) ET que la JVM qui l'a ecrit vivait deja a ce dernier signe de vie (date
     * du rapport - duree de vie). Une relance ratee ensuite (manque de memoire de la machine) n'est plus rattachee.
     * Sans duree lisible, la regle d'avant s'applique.
     */
    public static boolean rapportJvmDeLaSession(LocalDateTime modifie, String rapport, LocalDateTime dernierSigne) {
        return modifie != null && rapportJvmDeLaSession(modifie.toInstant(java.time.ZoneOffset.UTC), rapport,
                dernierSigne, java.time.ZoneOffset.UTC);
    }

    /**
     * Meme regle, la date du fichier etant un instant et le dernier signe de vie une heure locale du fuseau du serveur
     * : la comparaison se fait sur les instants (retour de Codex, point 15 : au passage a l'heure d'ete, des heures
     * locales ecartaient un vrai rapport).
     */
    public static boolean rapportJvmDeLaSession(Instant modifie, String rapport, LocalDateTime dernierSigne,
            ZoneId zone) {
        if (modifie == null || dernierSigne == null || zone == null) {
            return false;
        }
        Instant signe = dernierSigne.atZone(zone).toInstant();
        if (modifie.isBefore(signe.minusSeconds(300))) {
            return false;
        }
        Double vie = dureeDeVieJvm(rapport);
        if (vie == null) {
            return true;
        }
        Instant demarrage = modifie.minusNanos(Math.round(vie * 1_000_000_000d));
        return !demarrage.isAfter(signe);
    }

    public static Diagnostic diagnostiquer(Indices x) {
        Diagnostic r = new Diagnostic();
        String log = x.extraitLog == null ? "" : x.extraitLog;
        LocalDateTime avant = x.dernierSigne == null ? null : x.dernierSigne.minusMinutes(5);
        boolean kernelPower = false, arretInattendu = false, redemarrageDemande = false, miseAJour = false,
                arretPropre = false, serviceServeur = false, serviceBase = false;
        /* derniere demande d'arret de Windows (1074) ou fin du journal (6006) */
        LocalDateTime arretWindows = null;
        for (EvenementWindows e : x.windows) {
            if (!dans(e.quand, avant, x.redemarrage)) {
                continue;
            }
            if (e.id == 6005 || (e.id == 12 && e.source.contains("Kernel-General"))) {
                if (r.demarrageWindows == null || e.quand.isAfter(r.demarrageWindows)) {
                    r.demarrageWindows = e.quand;
                }
            }
            kernelPower |= e.id == 41;
            arretInattendu |= e.id == 6008;
            redemarrageDemande |= e.id == 1074;
            miseAJour |= e.id == 1074 && miseAJourWindows(e.donnees);
            arretPropre |= e.id == 6006;
            if ((e.id == 1074 || e.id == 6006) && (arretWindows == null || e.quand.isAfter(arretWindows))) {
                arretWindows = e.quand;
            }
            serviceServeur |= (e.id == 7031 || e.id == 7034) && serviceDuServeur(e.donnees);
            serviceBase |= (e.id == 7031 || e.id == 7034) && serviceMariadb(e.donnees);
        }
        boolean machineRedemarree = r.demarrageWindows != null && x.dernierSigne != null
                && r.demarrageWindows.isAfter(x.dernierSigne.minusMinutes(3));
        /*
         * journaux de la capitale du 30/11 (J30-3, CAISSE2) : Windows eteint depuis le menu Demarrer (1074) juste apres
         * le dernier battement, mais aucun evenement de demarrage : le demarrage rapide de Windows reprend la session
         * du noyau sans ecrire 6005 ni 12. La machine s'est bien eteinte ; sans coupure (41, 6008), c'est un arret
         * normal, pas un arret force.
         */
        boolean eteinteSansDemarrageNote = !machineRedemarree && !kernelPower && !arretInattendu && arretWindows != null
                && x.dernierSigne != null && arretWindows.isAfter(x.dernierSigne.minusMinutes(3));
        if (x.rapportJvm) {
            fixer(r, Code.PLANTAGE_JVM, "Java s'est arrêté sur une erreur interne (rapport hs_err_pid joint).",
                    "Transmettre le rapport au support ; vérifier la mémoire de la machine et la version de Java.");
        } else if (memoireEpuisee(log) || log.contains("GC overhead limit") || x.vidageMemoire) {
            fixer(r, Code.MEMOIRE, "Le serveur Java a manqué de mémoire (OutOfMemoryError).",
                    "Augmenter la mémoire du serveur Java (réglages conseillés) ; le vidage mémoire (.hprof) montre ce qui l'occupait.");
        } else if (log.contains("No space left on device") || log.contains("Espace insuffisant")
                || (x.disqueLibreMo >= 0 && x.disqueLibreMo < 300)) {
            fixer(r, Code.DISQUE_PLEIN, "Le disque était plein (ou presque) : le serveur ne pouvait plus écrire.",
                    "Libérer de l'espace (sauvegardes anciennes, journaux) ; surveiller l'espace libre.");
        } else if (machineRedemarree && (kernelPower || arretInattendu)) {
            fixer(r, Code.COUPURE_COURANT,
                    "Windows a redémarré sans arrêt propre (événement " + (kernelPower ? "41 Kernel-Power" : "6008")
                            + ").",
                    "Coupure de courant ou bouton maintenu : un onduleur protège la base et les ventes en cours.");
        } else if (machineRedemarree && miseAJour) {
            fixer(r, Code.REDEMARRAGE_WINDOWS,
                    "Windows a redémarré à la demande d'un utilisateur ou des mises à jour (événement 1074).",
                    "Programmer les mises à jour de Windows en dehors des heures d'ouverture.");
        } else if (machineRedemarree && (redemarrageDemande || arretPropre)) {
            fixer(r, Code.EXTINCTION_MACHINE,
                    "Windows s'est arrêté normalement (événement " + (redemarrageDemande ? "1074" : "6006")
                            + ") : la machine a été éteinte ou redémarrée, le serveur s'est arrêté avec elle.",
                    "Aucune action : arrêt normal de la machine (extinction du poste en fin de journée, par exemple).");
        } else if (eteinteSansDemarrageNote) {
            fixer(r, miseAJour ? Code.REDEMARRAGE_WINDOWS : Code.EXTINCTION_MACHINE,
                    "Windows s'est arrêté normalement (événement " + (redemarrageDemande ? "1074" : "6006")
                            + (miseAJour ? ", mises à jour" : "")
                            + ") juste après le dernier signe du serveur ; le démarrage rapide de Windows n'a pas noté"
                            + " le redémarrage. Le serveur s'est arrêté avec la machine.",
                    miseAJour ? "Programmer les mises à jour de Windows en dehors des heures d'ouverture."
                            : "Aucune action : arrêt normal de la machine (extinction du poste, par exemple).");
        } else if (machineRedemarree) {
            fixer(r, Code.REDEMARRAGE_MACHINE, "La machine a redémarré pendant que le serveur tournait.",
                    "Arrêter le serveur avant d'éteindre la machine ; vérifier l'alimentation.");
        } else if (versionChangee(x)) {
            /*
             * journal d'appaul du 21/11 (N6) : la mise a jour arrete le serveur sans lui laisser le temps de s'arreter
             * proprement ; aucun indice plus fort (Java, memoire, disque, machine) : c'est la mise a jour
             */
            fixer(r, Code.MISE_A_JOUR,
                    "Le serveur a été arrêté puis relancé sur une nouvelle version de Prestige ("
                            + (x.versionAvant == null || x.versionAvant.trim().isEmpty()
                                    ? "version d'avant le 22/11, qui ne notait pas la sienne" : x.versionAvant.trim())
                            + " → " + x.versionApres.trim() + ") : mise à jour.",
                    "Aucune action : arrêt dû à la mise à jour.");
        } else if (serviceServeur) {
            fixer(r, Code.ARRET_SERVICE,
                    "Windows signale l'arrêt inattendu du service du serveur (événement 7031/7034).",
                    "Configurer la reprise automatique du service ; lire l'extrait du journal joint.");
        } else if (x.memoirePct >= 90) {
            fixer(r, Code.MEMOIRE_PROBABLE,
                    "La mémoire du serveur Java était à " + x.memoirePct + " % au dernier relevé.",
                    "Augmenter la mémoire du serveur Java (réglages conseillés).");
        } else if (poolSansMotDePasse(log)) {
            fixer(r, Code.POOL_SANS_MOT_DE_PASSE,
                    "Le pool de connexions a été modifié pendant que le serveur tournait : Payara a perdu son mot de passe"
                            + " (« No password credential found ») et aucune connexion à la base n'a pu être ouverte.",
                    "Redémarrer le serveur d'application après toute modification du pool (le script de réglages le fait) ;"
                            + " ce n'est pas un manque de connexions.");
        } else if (posteBloque(log)) {
            fixer(r, Code.BASE_BLOQUEE,
                    "MariaDB a bloqué ce poste après trop d'erreurs de connexion (« is blocked because of many"
                            + " connection errors »).",
                    "Sur le serveur de la base : FLUSH HOSTS (ou mariadb-admin flush-hosts) pour débloquer, puis relever"
                            + " max_connect_errors.");
        } else if (saturation(log)) {
            fixer(r, Code.BASE_SATUREE, "Plus aucune connexion à la base n'était disponible.",
                    "Agrandir le pool de connexions et max_connections (réglages conseillés).");
        } else if (x.mariadbRedemarree || serviceBase) {
            fixer(r, Code.MARIADB_ARRETEE, "MariaDB a redémarré pendant la même période.",
                    "Lire le journal d'erreurs de MariaDB (fichier .err du dossier data).");
        } else if (log.contains("Unable to acquire JDBC Connection")) {
            fixer(r, Code.BASE_INJOIGNABLE,
                    "Le serveur n'arrivait plus à ouvrir de connexion à la base (« Unable to acquire JDBC Connection »),"
                            + " sans signe de saturation.",
                    "Vérifier que MariaDB tourne et que la machine de la base est joignable depuis ce poste (réseau,"
                            + " pare-feu, adresse du pool).");
        } else if (redeploiementRecent(x)) {
            long ecart = java.time.Duration.between(x.applicationDemarreeAvant, x.dernierSigne).toMinutes();
            fixer(r, Code.MISE_A_JOUR,
                    "Prestige avait été redéployé à "
                            + x.applicationDemarreeAvant.format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))
                            + " ; le serveur a été arrêté de force " + ecart
                            + " min plus tard, puis relancé : redémarrage de la mise à jour.",
                    "Aucune action : arrêt dû à la mise à jour. Pour qu'il soit propre, arrêter le serveur par sa"
                            + " commande plutôt qu'en fermant sa fenêtre.");
        } else {
            fixer(r, Code.ARRET_FORCE, "Le serveur s'est arrêté sans erreur visible et la machine n'a pas redémarré.",
                    "Fermeture de la fenêtre du serveur, gestionnaire des tâches ou arrêt du service trop long : arrêter le serveur par sa commande.");
        }
        return r;
    }

    private static void fixer(Diagnostic r, Code c, String explication, String conseil) {
        r.code = c;
        r.explication = explication;
        r.conseil = conseil;
    }
}
