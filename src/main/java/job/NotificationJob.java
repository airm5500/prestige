package job;

import dal.TParameters;
import dal.enumeration.Canal;
import java.time.LocalDate;
import javax.annotation.PostConstruct;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.ScheduleExpression;
import javax.ejb.Singleton;
import javax.ejb.Startup;
import javax.ejb.Timeout;
import javax.ejb.Timer;
import javax.ejb.TimerConfig;
import javax.ejb.TimerService;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import rest.service.NotificationService;
import rest.service.v2.dto.ActiviteParam;
import util.Constant;

/**
 *
 * @author koben
 */
@Singleton
@Startup
/*
 * Suite du defaut F des postes de capitale (09/12, point 9 de Codex) : le @Timeout tournait dans une transaction du
 * conteneur (envoi en echec, base coupee : rejoue une fois puis abandonne) et la creation au demarrage lisait la base
 * dans la transaction du demarrage, qui annule le minuteur cree si elle finit en echec. Le bean gere ses transactions :
 * chaque service ouvre la sienne. Voir MinuteursProgrammesApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class NotificationJob {

    private static final java.util.logging.Logger LOG = java.util.logging.Logger
            .getLogger(NotificationJob.class.getName());
    /** Relecture de l'heure d'envoi, programmee quand elle n'a pas pu etre lue faute de base. */
    static final String RELIRE_HEURE = "recapActivity-relire";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private NotificationService notificationService;
    @EJB
    private config.AppConfig appConfig;
    @Resource
    private TimerService timerService;

    @PostConstruct
    public void init() {

        createTimer();

    }

    /** Heure d'envoi illisible faute de base au dernier essai : relue plus tard (retour de Codex, 2e lot, point 5). */
    private boolean heureALire;

    public void createTimer() {
        creerCalendrier(findHeureEnvoiSmsRecap());
    }

    private void creerCalendrier(String heures) {
        // Annule les timers persistants existants avant d'en créer un nouveau,
        // pour éviter l'accumulation de doublons à chaque redémarrage du serveur.
        for (Timer t : timerService.getTimers()) {
            if ("recapActivity".equals(t.getInfo())) {
                t.cancel();
            }
        }
        /*
         * Minuteur NON persistant (lot 4, stabilite) : un minuteur persistant est range dans la base interne de Payara
         * (fichier ejbtimer) qu'une coupure de courant peut corrompre ; Payara ne demarre alors plus l'application.
         * Celui-ci est de toute facon annule et recree a chaque demarrage : la persistance ne servait a rien.
         */
        TimerConfig recapActivity = new TimerConfig("recapActivity", false);
        timerService.createCalendarTimer(new ScheduleExpression().hour(heures).dayOfMonth("*").year("*"),
                recapActivity);
        if (heureALire) {
            programmerRelecture();
        }
    }

    /**
     * Demarrage sans base : le calendrier prend les heures par defaut ; l'heure reglee est relue toutes les 5 min, et
     * le calendrier remplace une fois qu'elle est lue (sinon les heures par defaut restaient jusqu'au redemarrage).
     */
    private void programmerRelecture() {
        timerService.createSingleActionTimer(5L * 60L * 1000L, new TimerConfig(RELIRE_HEURE, false));
    }

    public String findHeureEnvoiSmsRecap() {
        heureALire = false;
        try {
            TParameters parameters = em.find(TParameters.class, Constant.KEY_HEURE_ENVOI_SMS_RECAP_ACTIVITE);
            return heuresValides(parameters.getStrVALUE(), "18,19");
        } catch (Exception e) {
            heureALire = rest.service.impl.JournalBaseInjoignable.baseInjoignable(e);
            return "18,19";
        }
    }

    /**
     * Heures d'envoi « 0,18,19 » : une valeur vide ou mal formee (« 25 », « 18h ») empechait le demarrage de toute
     * l'application (timer refuse) ; elle est remplacee par la valeur par defaut.
     */
    static String heuresValides(String valeur, String defaut) {
        String v = valeur == null ? "" : valeur.replace(" ", "");
        if (!v.matches("\\d{1,2}(,\\d{1,2})*")) {
            return defaut;
        }
        for (String h : v.split(",")) {
            if (Integer.parseInt(h) > 23) {
                return defaut;
            }
        }
        return v;
    }

    @Timeout
    public void timeout(Timer timer) {
        try {
            if (RELIRE_HEURE.equals(timer.getInfo())) {
                String heures = findHeureEnvoiSmsRecap();
                if (heureALire) {
                    programmerRelecture();
                } else {
                    creerCalendrier(heures);
                }
                return;
            }
            if (!appConfig.isServerMode()) {
                return;
            }
            if ("recapActivity".equals(timer.getInfo())) {
                notificationService.sendPointActivite(new ActiviteParam(LocalDate.now().toString(), Canal.SMS));
            }
        } catch (Exception e) {
            if (rest.service.impl.JournalBaseInjoignable.baseInjoignable(e)) {
                LOG.log(java.util.logging.Level.WARNING, "recapitulatif d''activite : base injoignable ({0})",
                        e.getClass().getSimpleName());
            } else {
                LOG.log(java.util.logging.Level.SEVERE, "recapitulatif d'activite", e);
            }
        }
    }
}
