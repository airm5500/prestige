/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package job;

import config.AppConfig;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.PostConstruct;
import javax.annotation.Resource;
import javax.annotation.security.PermitAll;
import javax.ejb.DependsOn;
import javax.ejb.EJB;
import javax.ejb.Singleton;
import javax.ejb.Startup;
import javax.ejb.Timeout;
import javax.ejb.TimerConfig;
import javax.ejb.TimerService;
import javax.inject.Inject;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import rest.service.SupportCoherenceService;
import rest.service.SupportEventService;

/**
 * Rattrapage au demarrage des jobs nocturnes du Centre de Support. Dans les officines qui eteignent le serveur la nuit,
 * la purge (03:45), le veilleur de coherence (04:15), l'expiration des ventes en attente (00:10) et la purge mensuelle
 * du releve de valorisation (le 2 a 02:30) ne peuvent jamais s'executer a leur heure planifiee. Ce bean verifie,
 * quelques minutes apres le demarrage de l'application, si ces jobs ont tourne dans le delai attendu (via
 * t_support_job_run) et les execute immediatement si ce n'est pas le cas.
 *
 * Le delai attendu est celui que le Centre de Support lui-meme surveille (t_support_job.max_age_minutes) : le
 * rattrapage se declenche exactement quand le moniteur s'appreterait a signaler le retard, sans qu'une echeance
 * mensuelle soit rejouee a chaque demarrage.
 *
 * Le differe de quelques minutes evite de ralentir le demarrage et laisse Flyway et les autres jobs d'initialisation se
 * terminer. La valorisation et le snapshot de stock ont deja leur propre rattrapage au demarrage
 * (StartupOrchestrationService, etape STOCK_JOURNALIER) et ne sont pas geres ici.
 *
 * @author koben
 */
@Singleton
@Startup
@PermitAll
/*
 * Suite du defaut F des postes de capitale (09/12, point 11 de Codex) : le minuteur du conteneur tournait dans une
 * transaction qu'une base coupee faisait finir en echec, et la lecture des derniers passages echouait ; le rattrapage
 * concluait « rien a faire » et ne revenait plus. Il gere ses transactions (chaque service ouvre la sienne) et se
 * reprogramme tant que la base manque. Voir MinuteursProgrammesApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
@DependsOn("FlywayStartupBean")
public class SupportNightlyCatchUp {

    private static final Logger LOG = Logger.getLogger(SupportNightlyCatchUp.class.getName());

    /** Delai avant le rattrapage apres le demarrage (5 minutes). */
    private static final long DELAI_DEMARRAGE_MS = 5L * 60L * 1000L;
    /** Delai applique quand le job n'est pas decrit dans t_support_job : le cycle quotidien. */
    private static final long AGE_MAX_MINUTES = 24L * 60L;
    /** Base injoignable pendant le rattrapage : il est repris apres ce delai (5 minutes), tant qu'elle manque. */
    static final long DELAI_REPRISE_MS = 5L * 60L * 1000L;
    static final String INFO = "support-rattrapage-nocturne";

    /** Passage en cours : une lecture ou un travail a echoue faute de base, le rattrapage sera repris. */
    private boolean aReprendre;

    @Resource
    private TimerService timerService;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private SupportCoherenceService supportCoherenceService;
    @EJB
    private SupportEventService supportEventService;
    @Inject
    private AppConfig appConfig;
    @EJB
    private VenteAttenteExpiration venteAttenteExpiration;
    @EJB
    private StockSnapshotPurgeScheduler stockSnapshotPurgeScheduler;

    @EJB
    private ValorisationPdfScheduler valorisationPdfScheduler;

    @PostConstruct
    public void planifier() {
        try {
            timerService.createSingleActionTimer(DELAI_DEMARRAGE_MS, new TimerConfig(INFO, false));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "planifier", e);
        }
    }

    @Timeout
    public void rattraper() {
        aReprendre = false;
        try {
            rattraperLesJobs();
        } catch (Exception e) {
            noterEchec("rattrapage", e);
        }
        if (aReprendre) {
            try {
                timerService.createSingleActionTimer(DELAI_REPRISE_MS, new TimerConfig(INFO, false));
                LOG.log(Level.WARNING, "Rattrapage des jobs de nuit : base injoignable, repris dans {0} min",
                        DELAI_REPRISE_MS / 60000L);
            } catch (Exception e) {
                LOG.log(Level.SEVERE, "rattrapage : reprogrammation impossible", e);
            }
        }
    }

    /**
     * Echec d'une etape : base injoignable, le rattrapage sera repris (une ligne sans pile, defaut G du 08/12) ; autre
     * erreur, journalisee comme avant.
     */
    private void noterEchec(String etape, Exception e) {
        if (rest.service.impl.JournalBaseInjoignable.baseInjoignable(e)) {
            aReprendre = true;
            LOG.log(Level.WARNING, "{0} : base injoignable ({1})",
                    new Object[] { etape, e.getClass().getSimpleName() });
        } else {
            LOG.log(Level.SEVERE, etape, e);
        }
    }

    private void rattraperLesJobs() {
        try {
            /*
             * purge et veilleur du Centre de support : poste serveur seulement, comme leurs taches de nuit (rapport du
             * 26/10, SC3)
             */
            if (appConfig.isServerMode() && aBesoinDeRattrapage("PURGE_SUPPORT")) {
                LOG.info("Rattrapage au demarrage : purge du Centre de Support (le job de 03:45 n'a pas tourne)");
                supportEventService.purgeOldEvents();
                supportEventService.recordJobRun("PURGE_SUPPORT");
            }
        } catch (Exception e) {
            noterEchec("rattrapage purge", e);
        }
        try {
            if (appConfig.isServerMode() && aBesoinDeRattrapage("COHERENCE_SUPPORT")) {
                LOG.info("Rattrapage au demarrage : veilleur de coherence (le job de 04:15 n'a pas tourne)");
                supportCoherenceService.runActiveChecks();
                supportEventService.recordJobRun("COHERENCE_SUPPORT");
            }
        } catch (Exception e) {
            noterEchec("rattrapage coherence", e);
        }
        try {
            if (aBesoinDeRattrapage(VenteAttenteExpiration.CODE_JOB)) {
                LOG.info("Rattrapage au demarrage : ventes en attente de la veille"
                        + " (le job de 00:10 n'a pas tourne)");
                venteAttenteExpiration.executer();
            }
        } catch (Exception e) {
            noterEchec("rattrapage ventes en attente", e);
        }
        try {
            // Archivage PDF de la valorisation : l'officine qui n'allume son serveur que dans la journee
            // n'atteint jamais 01:20 et n'aurait jamais aucune valorisation archivee. Le rattrapage ne
            // reecrit pas un fichier deja present, et ne fait rien hors des jours d'archivage.
            if (aBesoinDeRattrapage("VALORISATION_PDF")) {
                LOG.info("Rattrapage au demarrage : archivage PDF de la valorisation"
                        + " (le job de 01:20 n'a pas tourne)");
                valorisationPdfScheduler.rattraperAuDemarrage();
            }
        } catch (Exception e) {
            noterEchec("rattrapage archivage valorisation PDF", e);
        }
        try {
            if (aBesoinDeRattrapage("PURGE_VALORISATION")) {
                LOG.info("Rattrapage au demarrage : purge du releve de valorisation"
                        + " (le job du 2 a 02:30 n'a pas tourne)");
                stockSnapshotPurgeScheduler.purger();
            }
        } catch (Exception e) {
            noterEchec("rattrapage purge valorisation", e);
        }
    }

    /**
     * Vrai si le job n'a jamais tourne, ou pas depuis plus longtemps que le delai attendu (d'apres t_support_job_run et
     * t_support_job).
     */
    private boolean aBesoinDeRattrapage(String code) {
        try {
            List<?> resultats = em.createNativeQuery("SELECT last_run_at FROM t_support_job_run WHERE code = ?1")
                    .setParameter(1, code).setMaxResults(1).getResultList();
            if (resultats == null || resultats.isEmpty() || resultats.get(0) == null) {
                return true;
            }
            Object valeur = resultats.get(0);
            if (!(valeur instanceof Timestamp)) {
                return true;
            }
            LocalDateTime dernier = ((Timestamp) valeur).toLocalDateTime();
            return rattrapageDu(code, dernier, LocalDateTime.now(), ageMaxMinutes(code));
        } catch (Exception e) {
            /*
             * Table absente : on ne force pas le rattrapage. Base injoignable : pas maintenant, le rattrapage est
             * repris plus tard (il concluait « rien a faire » et ne revenait plus).
             */
            if (rest.service.impl.JournalBaseInjoignable.baseInjoignable(e)) {
                aReprendre = true;
                LOG.log(Level.WARNING, "aBesoinDeRattrapage {0} : base injoignable ({1})",
                        new Object[] { code, e.getClass().getSimpleName() });
            } else {
                LOG.log(Level.WARNING, "aBesoinDeRattrapage " + code, e);
            }
            return false;
        }
    }

    /**
     * Heure planifiee des jobs quotidiens (celle de leur @Schedule, verifiee par RattrapageQuotidienTest).
     */
    private static final Map<String, LocalTime> HEURES_QUOTIDIENNES = Map.of("PURGE_SUPPORT", LocalTime.of(3, 45),
            "COHERENCE_SUPPORT", LocalTime.of(4, 15), VenteAttenteExpiration.CODE_JOB, LocalTime.of(0, 10));

    static LocalTime heureQuotidienne(String code) {
        return HEURES_QUOTIDIENNES.get(code);
    }

    /**
     * Marge apres l'heure planifiee d'un job quotidien : avant elle, le job planifie peut encore etre en cours (ou sur
     * le point de partir) et le rattrapage ne le double pas.
     */
    private static final long MARGE_ECHEANCE_MINUTES = 60;

    /**
     * Regle du rattrapage, sans base : vrai si le job n'a jamais tourne, si son dernier passage est plus vieux que le
     * delai tolere, ou, pour un job quotidien, s'il n'a pas tourne depuis sa derniere echeance franchie (heure du jour
     * plus la marge). Journaux de Pontmain et de leana du 18/11 : avec le seul delai de 30 h, un serveur eteint chaque
     * nuit et allume a 07:30 ne rattrapait la purge et la veille qu'un jour sur deux, et le Centre de Support signalait
     * leur retard toutes les heures entre-temps.
     */
    static boolean rattrapageDu(String code, LocalDateTime dernier, LocalDateTime now, long ageMaxMinutes) {
        if (dernier == null) {
            return true;
        }
        if (ChronoUnit.MINUTES.between(dernier, now) > ageMaxMinutes) {
            return true;
        }
        LocalTime heure = heureQuotidienne(code);
        if (heure == null) {
            return false;
        }
        LocalDateTime echeance = now.toLocalDate().atTime(heure);
        if (now.isBefore(echeance.plusMinutes(MARGE_ECHEANCE_MINUTES))) {
            echeance = echeance.minusDays(1);
        }
        return dernier.isBefore(echeance);
    }

    /**
     * Delai tolere pour ce job, tel que le Centre de Support le surveille. Un job mensuel (la purge du releve,
     * tolerance 45 jours) ne doit pas etre rejoue a chaque demarrage sous pretexte qu'il n'a pas tourne dans les 24 h.
     */
    private long ageMaxMinutes(String code) {
        try {
            List<?> resultats = em
                    .createNativeQuery("SELECT max_age_minutes FROM t_support_job WHERE code = ?1 AND actif = 1")
                    .setParameter(1, code).setMaxResults(1).getResultList();
            if (resultats != null && !resultats.isEmpty() && resultats.get(0) instanceof Number) {
                long minutes = ((Number) resultats.get(0)).longValue();
                if (minutes > 0) {
                    return minutes;
                }
            }
        } catch (Exception e) {
            /*
             * retour de Codex (2e lot, point 3) : base injoignable, la tolerance n'est pas connue ; 24 h a sa place
             * lancait trop tot un job mensuel. Le rattrapage de ce job est repris plus tard (aBesoinDeRattrapage).
             */
            if (rest.service.impl.JournalBaseInjoignable.baseInjoignable(e)) {
                throw new IllegalStateException("tolerance de " + code + " illisible", e);
            }
            LOG.log(Level.FINE, "ageMaxMinutes " + code, e);
        }
        return AGE_MAX_MINUTES;
    }
}
