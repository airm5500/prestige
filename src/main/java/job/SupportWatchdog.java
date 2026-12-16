/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package job;

import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Stream;
import javax.annotation.PostConstruct;
import javax.annotation.PreDestroy;
import javax.annotation.security.PermitAll;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.ejb.Startup;
import org.apache.commons.lang3.StringUtils;
import rest.service.SupportEventService;
import util.BoiteNoire;

/**
 * Watchdog de crash du serveur d'application. Detection post-mortem via un fichier temoin (heartbeat) rafraichi
 * regulierement et supprime a l'arret propre : si le fichier est encore present au demarrage, le serveur a plante. On
 * cree alors un incident avec l'indisponibilite estimee et la cause probable (extrait du server.log + hs_err_pid).
 *
 * Le fichier temoin fait aussi office de BOITE NOIRE : a chaque battement il enregistre l'etat du serveur (memoire,
 * disque, requetes en vol). Apres un crash, c'est le seul etat connu d'avant l'arret. Aucune tache supplementaire n'est
 * planifiee pour cela : la mesure est portee par le battement qui existait deja.
 *
 * @author koben
 */
@Singleton
@Startup
@PermitAll
@javax.ejb.DependsOn({ "FlywayStartupBean" })
/*
 * Journaux des postes de capitale (08/12, F) : sans base, un appel en echec marquait la transaction du conteneur pour
 * annulation ; le battement finissait sur « Client's transaction aborted », Payara le rejouait une fois puis ne le
 * declenchait plus. Le surveillant restait mort jusqu'au redemarrage. Hors transaction, chaque service ouvre la sienne.
 * NOT_SUPPORTED (classe et methodes) ne suffisait pas : le battement tournait encore dans une transaction du conteneur
 * (essai du 08/12, domain10). Le bean gere donc lui-meme ses transactions et n'en ouvre aucune.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class SupportWatchdog {

    private static final Logger LOG = Logger.getLogger(SupportWatchdog.class.getName());
    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");
    private static final int TAILLE_TAIL = 256 * 1024;

    @EJB
    private SupportEventService supportEventService;
    @EJB
    private rest.service.impl.serveur.ServeurVieService vie;
    @EJB
    private config.AppConfig appConfig;

    /** Reglages de ce poste deja releves depuis le demarrage (liste des postes, demande du 02/11). */
    /**
     * Heure du dernier releve des reglages de ce poste (retour du 30/11 : toutes les heures, plus seulement au
     * demarrage).
     */
    private volatile long posteReleveMs;

    /**
     * Stabilite du serveur (lot 4) : session en cours dans t_serveur_vie (-1 si non enregistree) et nom de la machine.
     */
    private volatile long vieId = -1;
    private volatile String hote = "?";

    private volatile boolean enabled;
    private volatile String serverLogDir;
    private volatile Path heartbeatFile;
    private volatile Path storageBase;
    /**
     * Boite noire relue au demarrage quand un crash a ete detecte : dernier etat connu du serveur AVANT l'arret. Reste
     * consultable ensuite via le Centre de Support (le fichier temoin, lui, est immediatement reecrit).
     */
    private volatile BoiteNoire.Instantane avantCrash;

    /**
     * Journaux des postes de capitale (08/12, F) : CAISSE6 a demarre le 07/12 sans base ; la lecture d'un parametre a
     * echoue avant que le temoin soit fixe, et le surveillant est reste muet toute la journee (aucun battement, temoin
     * jamais efface a l'arret), d'ou un faux « arret brutal ~2002 min » le 08/12. Tant que le demarrage n'a pas abouti,
     * chaque battement le refait ; l'indisponibilite se compte jusqu'au premier essai, pas jusqu'au retour de la base.
     */
    private volatile boolean demarre;
    private volatile LocalDateTime premierEssai;
    private volatile int echecsDemarrage;
    private static final rest.service.impl.JournalBaseInjoignable JOURNAL_BASE = new rest.service.impl.JournalBaseInjoignable();

    /** Vrai quand le demarrage du surveillant a abouti (ou qu'il est desactive). */
    boolean estDemarre() {
        return demarre;
    }

    @PostConstruct
    public void demarrage() {
        if (premierEssai == null) {
            premierEssai = LocalDateTime.now();
        }
        try {
            enabled = !"0"
                    .equals(StringUtils.trimToEmpty(supportEventService.getParameter("SUPPORT_WATCHDOG_ENABLED")));
            if (!enabled) {
                LOG.info("Watchdog serveur desactive (SUPPORT_WATCHDOG_ENABLED=0)");
                demarre = true;
                return;
            }
            serverLogDir = StringUtils.trimToEmpty(supportEventService.getParameter("SUPPORT_SERVER_LOG_PATH"));
            storageBase = resolveStorageBase();
            heartbeatFile = storageBase.resolve("watchdog")
                    .resolve(nomTemoin(System.getProperty("com.sun.aas.instanceRoot")));
            LocalDateTime now = LocalDateTime.now();
            if (vieId < 0) {
                // fusion du 10/12 : heure de demarrage notee a l'enregistrement unique de la session,
                // pas a chaque essai pendant l'attente de la base (rattachement des hs_err)
                applicationDemarree = now;
                enregistrerSession();
            }
            Object[] precedente = precedenteEnCours();
            if (Files.isRegularFile(heartbeatFile) && redeploiement(demarrageJvm(), dateDeModification(null))) {
                // Rapport du 26/10, § 21, S7 : la JVM tournait deja au dernier battement, seule l'application a ete
                // redeployee (sans arret propre de l'ancienne). Ce n'est pas un arret du serveur.
                LOG.info("Watchdog : redeploiement de l'application, la JVM n'a pas ete arretee");
                if (precedente != null) {
                    try {
                        vie.arretPropre((Long) precedente[0]);
                    } catch (Exception e) {
                        LOG.log(Level.FINE, "watchdog session precedente", e);
                    }
                }
            } else if (Files.isRegularFile(heartbeatFile)) {
                // Le fichier temoin n'a pas ete supprime par un arret propre -> crash. On relit la boite noire AVANT
                // de reecrire le temoin : c'est le dernier etat connu du serveur, il serait perdu sinon.
                BoiteNoire.Instantane dernier = lireBattement(now);
                avantCrash = dernier;
                long downMin = Math.max(0, ChronoUnit.MINUTES.between(dernier.horodatage, premierEssai));
                rest.service.impl.serveur.CauseArret.Diagnostic d = diagnostiquer(dernier);
                derniereCause = d;
                String message = "Arret brutal du serveur : " + d.code.libelle + " - indisponibilite ~" + downMin
                        + " min";
                /*
                 * rapport du 26/10 (S1) : un arret normal de Windows (extinction du soir, mises a jour) n'est pas un
                 * incident ; il reste dans l'historique du serveur (t_serveur_vie)
                 */
                if (!"INFO".equals(d.code.niveau)) {
                    supportEventService.recordServerIncident(cleCrash(hote, dernier.horodatage), d.code.niveau,
                            message + " (" + hote + ")", buildDetail(dernier, now, downMin));
                }
                if (precedente != null) {
                    vie.cloturerBrutal((Long) precedente[0], d, downMin);
                }
                LOG.log(Level.WARNING, "Crash serveur detecte : {0}", message);
            } else if (precedente != null) {
                // session restee « en cours » sans temoin (temoin supprime par l'arret, base injoignable a ce moment)
                try {
                    vie.arretPropre((Long) precedente[0]);
                } catch (Exception e) {
                    LOG.log(Level.FINE, "watchdog session precedente", e);
                }
            }
            ecrireBattement(now);
            demarre = true;
            if (now.isAfter(premierEssai.plusMinutes(1))) {
                LOG.info("Watchdog : demarrage abouti au retour de la base (premier essai " + premierEssai + ")");
            }
        } catch (Exception e) {
            /* la pile une fois ; ensuite, une ligne toutes les 30 min tant que la base manque (pas d'inondation) */
            int n = ++echecsDemarrage;
            if (n == 1) {
                JOURNAL_BASE.journaliser(LOG, "watchdog demarrage", e);
                LOG.warning("Watchdog : demarrage reporte, nouvel essai a chaque battement (2 min)");
            } else if (n % 15 == 0) {
                LOG.warning("Watchdog : demarrage toujours en attente (" + n + " essais depuis " + premierEssai + ")");
            }
        }
    }

    /** Purges du releve de sante : celle du poste a chaque heure, la generale a 3 h ; un echec attend la suivante. */
    private void purger(LocalDateTime t) {
        try {
            if (rest.service.impl.serveur.ServeurVieService.purgeDuPoste(t)) {
                vie.purgerMesures(hote);
            }
            if (rest.service.impl.serveur.ServeurVieService.purgeGenerale(t)) {
                vie.purgerMesuresAnciennes();
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "watchdog purge des releves", e);
        }
    }

    @Schedule(hour = "*", minute = "*/2", persistent = false)
    public void battement() {
        if (rest.service.impl.serveur.PostesReglages.aRelever(posteReleveMs, System.currentTimeMillis())) {
            releverPoste();
        }
        if (!demarre) {
            demarrage();
            if (!demarre) {
                /*
                 * retour de Codex (08/12, point 1) : demarrage pas abouti, le temoin de la session precedente n'est pas
                 * encore traite ; le reecrire lui donnerait la date de cette JVM, et l'arret brutal passerait pour un
                 * redeploiement
                 */
                return;
            }
        }
        if (!enabled || heartbeatFile == null) {
            return;
        }
        try {
            ecrireBattement(LocalDateTime.now());
        } catch (Exception e) {
            LOG.log(Level.FINE, "watchdog battement", e);
        }
        // Stabilite du serveur (lot 4) : releve detaille conserve 14 jours et signe de vie de la session
        try {
            rest.service.impl.serveur.ServeurVieService.Mesure m = rest.service.impl.serveur.MesureServeur.releve();
            m.vieId = vieId < 0 ? null : vieId;
            m.disqueLibreMo = disqueLibreMo() < 0 ? null : disqueLibreMo();
            List<filter.SlowRequestFilter.RequeteEnCours> enCours = filter.SlowRequestFilter.requetesEnCours();
            m.requetes = enCours.size();
            Long connexions = vie.statutMariadb("Threads_connected");
            m.bddConnexions = connexions == null ? null : connexions.intValue();
            m.bddTcpMs = TrajetBase.releveDuSurveillant();
            m.bddRequeteMs = TrajetBase.medianeMs(vie::allerRetourMs);
            // exploitation du 14/11, S2 : un interblocage est refait une fois ; la purge n'a plus lieu a chaque releve
            if (!vie.mesurer(hote, m) && !vie.mesurer(hote, m)) {
                LOG.info("Releve de sante perdu : interblocage MariaDB repete");
            }
            if (vieId >= 0) {
                vie.signe(vieId);
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "watchdog releve", e);
        }
        purger(LocalDateTime.now());
    }

    /**
     * Reglages de Payara de ce poste (serveur ou caisse secondaire) dans la liste commune des postes, au premier
     * battement apres le demarrage : l'ecran du serveur voit ainsi les caisses sans qu'on l'ouvre sur chacune. Un echec
     * est seulement journalise.
     */
    private void releverPoste() {
        posteReleveMs = System.currentTimeMillis();
        try {
            int postes;
            try {
                postes = Math.max(1, Math.min(200, Integer.parseInt(StringUtils
                        .defaultIfBlank(supportEventService.getParameter("SUPPORT_SERVEUR_POSTES"), "10").trim())));
            } catch (NumberFormatException e) {
                postes = 10;
            }
            Path logs = dossierLogs();
            rest.service.impl.serveur.CalculReglages c = rest.service.impl.serveur.CalculReglages.calculer(postes,
                    vie.variablesMariadb(), appConfig == null || appConfig.estDeclareServeur(), getHote(),
                    getStorageBase().resolve("dumps").toAbsolutePath().toString().replace('\\', '/'),
                    logs == null ? "" : logs.toAbsolutePath().toString().replace('\\', '/'));
            vie.enregistrerPoste(ligneDuPoste(c));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "reglages du poste non releves : {0}", e.getClass().getSimpleName());
        }
    }

    @PreDestroy
    public void arret() {
        // Arret propre : on supprime le temoin pour ne PAS declencher de fausse alerte au prochain demarrage.
        try {
            /*
             * retour de Codex (08/12, 2e relecture, point 2) : demarrage pas abouti (base absente), le temoin est
             * encore celui de la session tombee ; l'effacer ferait prendre ce crash pour un arret propre au demarrage
             * suivant
             */
            if (heartbeatFile != null && demarre) {
                Files.deleteIfExists(heartbeatFile);
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "watchdog arret", e);
        }
        try {
            if (vieId >= 0) {
                vie.arretPropre(vieId);
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "watchdog arret (historique)", e);
        }
    }

    /**
     * Cle de l'incident « arret brutal » : le poste en fait partie. Chaque caisse a son propre serveur ; sans le poste,
     * deux caisses arretees dans la meme fenetre de 2 min (battement a la seconde :00) se fondaient en un seul
     * evenement (rapport du 26/10, S1).
     */
    static String cleCrash(String poste, LocalDateTime dernierBattement) {
        return "crash-" + StringUtils.defaultIfBlank(poste, "?") + "-" + dernierBattement.format(STAMP);
    }

    /**
     * Temoin propre a l'instance Payara (rapport du 26/10, § 21, S7) : commun a la machine, il etait efface par un
     * domaine et reecrit par l'autre, d'ou de faux arrets brutaux. Sans domaine connu : l'ancien nom.
     */
    static String nomTemoin(String instanceRoot) {
        if (StringUtils.isBlank(instanceRoot)) {
            return "heartbeat.flag";
        }
        java.nio.file.Path nom = Paths.get(instanceRoot.trim()).getFileName();
        String domaine = nom == null ? "" : nom.toString().replaceAll("[^A-Za-z0-9_-]", "_");
        return domaine.isEmpty() ? "heartbeat.flag" : "heartbeat-" + domaine + ".flag";
    }

    /** La JVM tournait deja au dernier battement : l'application a ete redeployee, le serveur ne s'est pas arrete. */
    static boolean redeploiement(LocalDateTime demarrageJvm, LocalDateTime dernierBattement) {
        return demarrageJvm != null && dernierBattement != null && demarrageJvm.isBefore(dernierBattement);
    }

    /** Derniere cause diagnostiquee au demarrage (null s'il n'y a pas eu d'arret brutal). */
    private volatile rest.service.impl.serveur.CauseArret.Diagnostic derniereCause;
    /** Demarrage de l'application dans cette JVM (note dans le temoin, voir CauseArret.redeploiementRecent). */
    private volatile LocalDateTime applicationDemarree;

    public rest.service.impl.serveur.CauseArret.Diagnostic getDerniereCause() {
        return derniereCause;
    }

    /**
     * Nom de la machine (cle de l'historique : une base peut servir plusieurs postes serveurs successifs). Demande du
     * 09/12, point 4 : jamais « ? », meme avant la fin du demarrage (base absente, surveillant desactive) ; le releve
     * du poste ecrivait sinon une ligne « ? », et la vraie ligne du poste restait sur son ancien etat.
     */
    public String getHote() {
        String h = hote;
        if ("?".equals(h)) {
            h = PosteLocal.nomReseau();
            hote = h;
        }
        return h;
    }

    /**
     * Ligne de ce poste dans la liste des postes : reglages calcules, plus (demande du 09/12, point 4) le
     * dicisms.properties lu par ce Payara et l'empreinte de la machine, qui ne change pas quand on la renomme.
     */
    public rest.service.impl.serveur.PostesReglages.Poste ligneDuPoste(rest.service.impl.serveur.CalculReglages c) {
        rest.service.impl.serveur.PostesReglages.Poste p = rest.service.impl.serveur.PostesReglages.depuis(getHote(), c,
                Runtime.getRuntime().availableProcessors(), Runtime.getRuntime().maxMemory(), LocalDateTime.now());
        java.io.File lu = appConfig == null ? null : appConfig.getFichierLu();
        p.fichier = lu == null ? "" : lu.getAbsolutePath();
        p.machine = PosteLocal.empreinteMachine();
        return p;
    }

    /** Dossier du support (vidages memoire, rapports de plantage : sous-dossier « dumps »). */
    public Path getStorageBase() {
        return storageBase != null ? storageBase : resolveStorageBase();
    }

    private void enregistrerSession() {
        try {
            hote = java.net.InetAddress.getLocalHost().getHostName();
        } catch (Exception e) {
            hote = StringUtils.defaultIfBlank(System.getenv("COMPUTERNAME"), "serveur");
        }
        if (StringUtils.isBlank(hote) || "?".equals(hote)) {
            hote = PosteLocal.nomReseau();
        }
        try {
            java.lang.management.RuntimeMXBean rt = java.lang.management.ManagementFactory.getRuntimeMXBean();
            vieId = vie.demarrer(hote, ProcessHandle.current().pid(), System.getProperty("java.version"),
                    Runtime.getRuntime().maxMemory() / (1024L * 1024L), String.join(" ",
                            rest.service.impl.serveur.ServeurVieService.optionsUtiles(rt.getInputArguments())));
        } catch (Exception e) {
            /*
             * essai du 08/12 (domain10) : base injoignable, le demarrage continuait ; l'arret brutal partait vers une
             * base absente (perdu) et le temoin etait reecrit. On s'arrete : le battement suivant reessaie.
             */
            if (rest.service.impl.JournalBaseInjoignable.baseInjoignable(e)) {
                throw new IllegalStateException("base injoignable : session du serveur non inscrite", e);
            }
            LOG.log(Level.WARNING, "historique du serveur non enregistre : {0}", e.getClass().getSimpleName());
        }
    }

    private Object[] precedenteEnCours() {
        try {
            return vieId < 0 ? null : vie.precedenteEnCours(hote, vieId);
        } catch (Exception e) {
            return null;
        }
    }

    /** Heure de demarrage de la JVM courante. */
    private static LocalDateTime demarrageJvm() {
        return LocalDateTime.ofInstant(
                java.time.Instant
                        .ofEpochMilli(java.lang.management.ManagementFactory.getRuntimeMXBean().getStartTime()),
                ZoneId.systemDefault());
    }

    /** Dossier des journaux de Payara : parametre s'il existe, sinon celui du domaine en cours. */
    public Path dossierLogs() {
        if (StringUtils.isNotBlank(serverLogDir) && Files.isDirectory(Paths.get(serverLogDir))) {
            return Paths.get(serverLogDir);
        }
        String racine = System.getProperty("com.sun.aas.instanceRoot");
        Path p = racine == null ? null : Paths.get(racine, "logs");
        return p != null && Files.isDirectory(p) ? p : null;
    }

    /**
     * Fin du journal de la session tombee : server.log et ses fichiers renouvele(s) modifies depuis le dernier
     * battement, limites a la periode [dernier battement - 10 min, redemarrage de la JVM[ (le redemarrage ecrit lui
     * aussi beaucoup).
     */
    /** Lecture maximale par fichier du journal (au-dela du seuil de renouvellement de server.log, 2 Mo par defaut). */
    static final int JOURNAL_LU_MAX = 8 * 1024 * 1024;

    private String journalSessionTombee(LocalDateTime dernierSigne, LocalDateTime redemarrage) {
        Path dossier = dossierLogs();
        if (dossier == null) {
            return "";
        }
        long depuis = dernierSigne.minusMinutes(10).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        StringBuilder tout = new StringBuilder();
        try (Stream<Path> flux = Files.list(dossier)) {
            flux.filter(p -> p.getFileName().toString().startsWith("server.log"))
                    .filter(p -> p.toFile().lastModified() >= depuis)
                    .sorted(java.util.Comparator.comparingLong(p -> p.toFile().lastModified())).forEach(p -> {
                        try {
                            /*
                             * J30-3 : le fichier entier (Payara renouvelle server.log a 2 Mo). Avec la fin seule (1
                             * Mo), les messages du redemarrage poussaient hors de la lecture les erreurs de la session
                             * tombee, et l'arret passait pour « sans erreur visible ».
                             */
                            tout.append(readTail(p, JOURNAL_LU_MAX)).append('\n');
                        } catch (IOException e) {
                            LOG.log(Level.FINE, "lecture journal", e);
                        }
                    });
        } catch (IOException e) {
            LOG.log(Level.FINE, "liste des journaux", e);
        }
        return rest.service.impl.serveur.CauseArret.extrait(tout.toString(), dernierSigne.minusMinutes(10),
                redemarrage);
    }

    /** Fichiers d'un dossier modifies depuis un instant, par prefixe et suffixe de nom. */
    private static boolean fichierRecent(List<Path> dossiers, String prefixe, String suffixe, LocalDateTime depuis) {
        long ms = depuis.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        for (Path d : dossiers) {
            if (d == null || !Files.isDirectory(d)) {
                continue;
            }
            try (Stream<Path> flux = Files.list(d)) {
                if (flux.anyMatch(p -> p.getFileName().toString().startsWith(prefixe)
                        && p.getFileName().toString().endsWith(suffixe) && p.toFile().lastModified() >= ms)) {
                    return true;
                }
            } catch (IOException e) {
                LOG.log(Level.FINE, "recherche " + suffixe, e);
            }
        }
        return false;
    }

    /**
     * Un hs_err_pid*.log de l'un des dossiers est-il le rapport de la session tombee ?
     * (CauseArret.rapportJvmDeLaSession)
     */
    static boolean rapportJvmDeLaSession(List<Path> dossiers, LocalDateTime dernierSigne) {
        for (Path d : dossiers) {
            if (d == null || !Files.isDirectory(d)) {
                continue;
            }
            List<Path> rapports;
            try (Stream<Path> flux = Files.list(d)) {
                rapports = flux
                        .filter(p -> p.getFileName().toString().startsWith("hs_err_pid")
                                && p.getFileName().toString().endsWith(".log"))
                        .collect(java.util.stream.Collectors.toList());
            } catch (IOException e) {
                LOG.log(Level.FINE, "recherche hs_err", e);
                continue;
            }
            for (Path r : rapports) {
                /* retour de Codex (point 15) : comparaison sur les instants, juste au passage a l'heure d'ete */
                java.time.Instant modifie = java.time.Instant.ofEpochMilli(r.toFile().lastModified());
                if (modifie.isBefore(dernierSigne.atZone(ZoneId.systemDefault()).toInstant().minusSeconds(300))) {
                    continue;
                }
                String contenu = null;
                try {
                    if (Files.size(r) <= 8L * 1024 * 1024) {
                        contenu = new String(Files.readAllBytes(r), java.nio.charset.StandardCharsets.ISO_8859_1);
                    }
                } catch (IOException e) {
                    LOG.log(Level.FINE, "lecture hs_err", e);
                }
                if (rest.service.impl.serveur.CauseArret.rapportJvmDeLaSession(modifie, contenu, dernierSigne,
                        ZoneId.systemDefault())) {
                    return true;
                }
            }
        }
        return false;
    }

    private rest.service.impl.serveur.CauseArret.Diagnostic diagnostiquer(BoiteNoire.Instantane dernier) {
        rest.service.impl.serveur.CauseArret.Indices x = new rest.service.impl.serveur.CauseArret.Indices();
        x.dernierSigne = dernier.horodatage;
        x.redemarrage = demarrageJvm();
        x.memoirePct = dernier.pourcentageMemoire();
        x.disqueLibreMo = dernier.disqueLibreMo;
        // journal d'appaul du 21/11 (N6) : version du dernier battement et version qui redemarre
        x.versionAvant = dernier.version;
        x.versionApres = util.VersionBuild.libelle();
        x.temoinSansVersion = temoinSansVersion;
        // support d'appaul du 08/12 (point 4) : redeploiement a chaud juste avant l'arret = redemarrage de mise a jour
        x.jvmDemarreeAvant = dernier.jvmDemarree;
        x.applicationDemarreeAvant = dernier.applicationDemarree;
        x.extraitLog = journalSessionTombee(dernier.horodatage, x.redemarrage);
        dernierExtrait = x.extraitLog;
        List<Path> dossiers = new ArrayList<>();
        dossiers.add(dossierLogs());
        dossiers.add(dossierLogs() == null ? null : dossierLogs().getParent());
        dossiers.add(Paths.get(System.getProperty("user.dir", ".")));
        dossiers.add(storageBase == null ? null : storageBase.resolve("dumps"));
        /*
         * support du 08/12 : le hs_err d'une relance ratee (ecrit par une JVM demarree apres la session) n'est plus
         * rattache a la session tombee
         */
        x.rapportJvm = rapportJvmDeLaSession(dossiers, dernier.horodatage);
        x.vidageMemoire = fichierRecent(dossiers, "java_pid", ".hprof", dernier.horodatage.minusMinutes(5));
        x.windows = journalWindows.apply(storageBase.resolve("watchdog"));
        dernierWindows = x.windows;
        try {
            Long uptime = vie.statutMariadb("Uptime");
            x.mariadbRedemarree = uptime != null
                    && uptime < ChronoUnit.SECONDS.between(dernier.horodatage, LocalDateTime.now());
        } catch (Exception e) {
            LOG.log(Level.FINE, "uptime MariaDB", e);
        }
        return rest.service.impl.serveur.CauseArret.diagnostiquer(x);
    }

    /*
     * Lecture du journal Windows du poste. Les essais la remplacent : le vrai journal de la machine qui les lance
     * (arret puis redemarrage de Windows depuis la date du temoin) faisait prendre le crash simule pour une extinction
     * normale, sans incident (build du 12/12, SupportWatchdogRepriseTest).
     */
    java.util.function.Function<Path, List<rest.service.impl.serveur.CauseArret.EvenementWindows>> journalWindows = rest.service.impl.serveur.MesureServeur::journalWindows;

    private volatile String dernierExtrait = "";
    private volatile List<rest.service.impl.serveur.CauseArret.EvenementWindows> dernierWindows = new ArrayList<>();

    private Path resolveStorageBase() {
        String configured = StringUtils.trimToEmpty(supportEventService.getParameter("SUPPORT_STORAGE_DIR"));
        return StringUtils.isNotBlank(configured) ? Paths.get(configured) : util.StockageDisque.sousDossier("support");
    }

    private void ecrireBattement(LocalDateTime now) throws IOException {
        if (heartbeatFile.getParent() != null) {
            Files.createDirectories(heartbeatFile.getParent());
        }
        Files.write(heartbeatFile, BoiteNoire.formater(releve(now)).getBytes(StandardCharsets.UTF_8));
    }

    /**
     * Photographie de l'etat courant du serveur. Chaque mesure est isolee : une mesure indisponible vaut
     * {@link BoiteNoire#INCONNU} et n'empeche pas les autres d'etre enregistrees. Le battement ne doit jamais echouer a
     * cause de la boite noire.
     */
    private BoiteNoire.Instantane releve(LocalDateTime now) {
        long memUtiliseeMo = BoiteNoire.INCONNU;
        long memMaxMo = BoiteNoire.INCONNU;
        try {
            Runtime rt = Runtime.getRuntime();
            memMaxMo = rt.maxMemory() / (1024L * 1024L);
            memUtiliseeMo = (rt.totalMemory() - rt.freeMemory()) / (1024L * 1024L);
        } catch (Exception e) {
            LOG.log(Level.FINE, "releve memoire", e);
        }
        long requetes = BoiteNoire.INCONNU;
        String plusLongue = null;
        long plusLongueMs = BoiteNoire.INCONNU;
        try {
            List<filter.SlowRequestFilter.RequeteEnCours> enCours = filter.SlowRequestFilter.requetesEnCours();
            requetes = enCours.size();
            long maintenant = System.currentTimeMillis();
            for (filter.SlowRequestFilter.RequeteEnCours requete : enCours) {
                long duree = maintenant - requete.debutMs;
                if (duree > plusLongueMs) {
                    plusLongueMs = duree;
                    plusLongue = requete.methode + " " + requete.uri;
                }
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "releve requetes", e);
        }
        LocalDateTime jvm = null;
        try {
            jvm = demarrageJvm();
        } catch (Exception e) {
            LOG.log(Level.FINE, "releve demarrage JVM", e);
        }
        return new BoiteNoire.Instantane(now, memUtiliseeMo, memMaxMo, disqueLibreMo(), requetes, plusLongue,
                plusLongueMs, util.VersionBuild.libelle(), jvm, applicationDemarree);
    }

    private long disqueLibreMo() {
        try {
            // Watchdog desactive : aucun de ces deux chemins n'est renseigne, la mesure est simplement indisponible.
            Path cible = storageBase != null ? storageBase : (heartbeatFile != null ? heartbeatFile.getParent() : null);
            if (cible == null || !Files.exists(cible)) {
                return BoiteNoire.INCONNU;
            }
            return Files.getFileStore(cible).getUsableSpace() / (1024L * 1024L);
        } catch (Exception e) {
            LOG.log(Level.FINE, "releve disque", e);
            return BoiteNoire.INCONNU;
        }
    }

    /** journal support du 26/11 (J26-6) : le dernier temoin relu etait lisible mais sans version (ancien WAR). */
    private volatile boolean temoinSansVersion;

    private BoiteNoire.Instantane lireBattement(LocalDateTime fallback) {
        try {
            String contenu = new String(Files.readAllBytes(heartbeatFile), StandardCharsets.UTF_8);
            temoinSansVersion = BoiteNoire.ecritSansVersion(contenu);
            return BoiteNoire.lire(contenu, dateDeModification(fallback));
        } catch (Exception e) {
            temoinSansVersion = false;
            return BoiteNoire.Instantane.horodateSeul(dateDeModification(fallback));
        }
    }

    /** Repli quand le temoin est illisible : sa date de derniere modification vaut dernier battement. */
    private LocalDateTime dateDeModification(LocalDateTime fallback) {
        try {
            return LocalDateTime.ofInstant(Files.getLastModifiedTime(heartbeatFile).toInstant(),
                    ZoneId.systemDefault());
        } catch (Exception e) {
            return fallback;
        }
    }

    /**
     * Boite noire consultable a la demande depuis le Centre de Support : etat releve avant le dernier crash s'il y en a
     * eu un, puis etat courant du serveur.
     */
    public String consulterBoiteNoire() {
        StringBuilder sb = new StringBuilder();
        sb.append("=== Boite noire du watchdog ===\n\n");
        if (!enabled) {
            sb.append("Watchdog desactive (SUPPORT_WATCHDOG_ENABLED=0) : aucun releve n'est enregistre.\n\n");
        }
        BoiteNoire.Instantane precedent = avantCrash;
        if (precedent != null) {
            sb.append("--- Dernier etat connu AVANT le crash detecte au demarrage ---\n");
            sb.append(precedent.enTexte()).append("\n");
        } else {
            sb.append("--- Aucun crash detecte au dernier demarrage ---\n\n");
        }
        sb.append("--- Etat courant ---\n");
        sb.append(releve(LocalDateTime.now()).enTexte());
        return sb.toString();
    }

    private String buildDetail(BoiteNoire.Instantane dernier, LocalDateTime now, long downMin) {
        StringBuilder sb = new StringBuilder();
        sb.append("Le serveur ne s'est pas arrete proprement (crash, kill, coupure de courant, OutOfMemory...).\n");
        sb.append("Derniere activite connue : ").append(dernier.horodatage.format(FMT)).append("\n");
        sb.append("Redemarrage detecte      : ").append(now.format(FMT)).append("\n");
        sb.append("Indisponibilite estimee  : ~").append(downMin).append(" min\n\n");
        // Boite noire : dans quel etat se trouvait le serveur au dernier battement. Le server.log dit ce qui s'est
        // passe, ces mesures disent s'il etait deja en difficulte (memoire saturee, disque plein, requetes bloquees).
        rest.service.impl.serveur.CauseArret.Diagnostic d = derniereCause;
        if (d != null) {
            sb.append("=== Cause probable ===\n").append(d.code.libelle).append("\n").append(d.explication)
                    .append("\nConseil : ").append(d.conseil).append("\n");
            if (d.demarrageWindows != null) {
                sb.append("Demarrage de Windows : ").append(d.demarrageWindows.format(FMT)).append("\n");
            }
            sb.append("\n");
        }
        sb.append("=== Boite noire : dernier etat connu avant l'arret ===\n");
        sb.append(dernier.enTexte()).append("\n");
        sb.append(tendanceAvantArret(dernier.horodatage));
        if (!dernierWindows.isEmpty()) {
            sb.append("=== Journal Systeme de Windows (evenements utiles) ===\n");
            for (rest.service.impl.serveur.CauseArret.EvenementWindows e : dernierWindows) {
                if (!e.quand.isBefore(dernier.horodatage.minusHours(1))) {
                    sb.append(e.quand.format(FMT)).append("  ").append(e.id).append("  ").append(e.source)
                            .append(e.donnees.isEmpty() ? "" : "  " + StringUtils.abbreviate(e.donnees, 120))
                            .append('\n');
                }
            }
            sb.append('\n');
        }
        if (StringUtils.isNotBlank(dernierExtrait)) {
            sb.append("=== Fin du journal de la session tombee ===\n").append(StringUtils.right(dernierExtrait, 8000))
                    .append('\n');
            appendHsErr(sb, dernier.horodatage);
        } else {
            sb.append(collectCrashCause(dernier.horodatage));
        }
        return sb.toString();
    }

    /** Releves des 20 dernieres minutes avant l'arret : la memoire montait-elle, les fils HTTP etaient-ils satures ? */
    private String tendanceAvantArret(LocalDateTime avant) {
        StringBuilder sb = new StringBuilder();
        try {
            List<Object[]> l = vie.mesuresAvant(hote, avant.plusMinutes(1), 10);
            if (l.isEmpty()) {
                return "";
            }
            sb.append(
                    "=== Releves avant l'arret (memoire Mo/max, fils, fils HTTP actifs, CPU serveur %, CPU machine %,")
                    .append(" RAM libre Mo, connexions base) ===\n");
            for (Object[] r : l) {
                sb.append(r[0]).append("  ").append(r[1]).append('/').append(r[2]).append("  ").append(r[3])
                        .append("  ").append(r[4]).append("  ").append(r[5]).append("  ").append(r[6]).append("  ")
                        .append(r[7]).append("  ").append(r[10]).append('\n');
            }
            sb.append('\n');
        } catch (Exception e) {
            LOG.log(Level.FINE, "tendance", e);
        }
        return sb.toString();
    }

    private String collectCrashCause(LocalDateTime since) {
        StringBuilder sb = new StringBuilder();
        sb.append("=== Cause probable (analyse du server.log) ===\n");
        try {
            if (StringUtils.isBlank(serverLogDir)) {
                sb.append("(chemin du server.log non configure : parametre SUPPORT_SERVER_LOG_PATH)\n");
                return sb.toString();
            }
            Path serverLog = Paths.get(serverLogDir, "server.log");
            if (!Files.isRegularFile(serverLog)) {
                sb.append("server.log introuvable dans : ").append(serverLogDir).append("\n");
            } else {
                String tail = readTail(serverLog, TAILLE_TAIL);
                String signe = detecterSigne(tail);
                if (signe != null) {
                    sb.append("Indice detecte : ").append(signe).append("\n");
                }
                sb.append("\n--- Fin de server.log ---\n").append(StringUtils.right(tail, 8000));
            }
            appendHsErr(sb, since);
        } catch (Exception e) {
            sb.append("Analyse du log impossible : ").append(String.valueOf(e.getMessage()));
        }
        return sb.toString();
    }

    static String detecterSigne(String tail) {
        String t = tail == null ? "" : tail;
        if (t.contains("OutOfMemoryError")) {
            return "OutOfMemoryError (memoire JVM insuffisante)";
        }
        if (t.contains("StackOverflowError")) {
            return "StackOverflowError";
        }
        if (t.contains("GC overhead limit")) {
            return "GC overhead limit exceeded (memoire saturee)";
        }
        if (t.contains("No space left on device")) {
            return "Disque plein (No space left on device)";
        }
        /* J30-3 : causes d'echec de connexion qui ne sont pas une saturation, a reconnaitre avant elle */
        if (t.contains("No password credential found")) {
            return "Pool de connexions sans mot de passe (reglage du pool modifie a chaud : redemarrer le serveur)";
        }
        if (t.contains("is blocked because of many connection errors")) {
            return "Poste bloque par MariaDB (FLUSH HOSTS, relever max_connect_errors)";
        }
        if (t.contains("Connection is not available") || t.contains("In-use connections equal max-pool-size")
                || t.contains("Too many connections")) {
            return "Pool de connexions JDBC sature (possible)";
        }
        if (t.contains("Unable to acquire JDBC Connection")) {
            return "Connexion a la base impossible (base injoignable ou refusee)";
        }
        return null;
    }

    private String readTail(Path file, int maxBytes) throws IOException {
        long size = Files.size(file);
        long from = Math.max(0, size - maxBytes);
        try (RandomAccessFile raf = new RandomAccessFile(file.toFile(), "r")) {
            raf.seek(from);
            byte[] buf = new byte[(int) (size - from)];
            raf.readFully(buf);
            return new String(buf, StandardCharsets.UTF_8);
        }
    }

    private void appendHsErr(StringBuilder sb, LocalDateTime since) {
        try {
            List<Path> dirs = new ArrayList<>();
            if (StringUtils.isNotBlank(serverLogDir)) {
                Path logs = Paths.get(serverLogDir);
                dirs.add(logs);
                if (logs.getParent() != null) {
                    dirs.add(logs.getParent());
                }
            }
            dirs.add(Paths.get(System.getProperty("user.dir", ".")));
            long sinceMs = since.minusMinutes(5).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
            for (Path dir : dirs) {
                if (dir == null || !Files.isDirectory(dir)) {
                    continue;
                }
                try (Stream<Path> flux = Files.list(dir)) {
                    flux.filter(p -> {
                        String n = p.getFileName().toString();
                        return n.startsWith("hs_err_pid") && n.endsWith(".log");
                    }).filter(p -> p.toFile().lastModified() >= sinceMs).limit(3)
                            .forEach(p -> sb.append("\n\n=== Crash JVM natif detecte : ").append(p.toString())
                                    .append(" ===\n").append(lireDebut(p, 4000)));
                }
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "appendHsErr", e);
        }
    }

    private String lireDebut(Path file, int maxChars) {
        try {
            return StringUtils.abbreviate(new String(Files.readAllBytes(file), StandardCharsets.UTF_8), maxChars);
        } catch (Exception e) {
            return "(illisible)";
        }
    }
}
