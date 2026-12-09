package job;

import java.lang.management.ManagementFactory;
import java.time.LocalDateTime;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import rest.service.impl.sauvegarde.HorairesSauvegarde;
import rest.service.impl.sauvegarde.SauvegardeService;

/**
 * Sauvegarde de la base aux horaires de KEY_SAUVEGARDE_HORAIRES (vide : toutes les heures a hh:05, retour du 01/11),
 * sur le serveur seulement (retour du 12/11), puis controle de fraicheur une fois par heure. Seul KEY_SAUVEGARDE_ACTIVE
 * = 1 active la sauvegarde automatique ; absent ou 0, elle est coupee (demande du 09/12 : desactivee par defaut). La
 * sauvegarde manuelle reste possible sur le serveur.
 */
@Singleton
/*
 * Suite du defaut F des postes de capitale (09/12) : un battement @Schedule dont la transaction du conteneur est
 * marquee en echec (service en echec, base coupee) est rejoue une fois puis abandonne par Payara jusqu'au redemarrage ;
 * NOT_SUPPORTED ne suffisait pas. Le bean gere ses transactions et n'en ouvre aucune : chaque service appele ouvre la
 * sienne. Voir MinuteursApresCoupureTest.
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class SauvegardeScheduler {

    private static final Logger LOG = Logger.getLogger(SauvegardeScheduler.class.getName());

    @EJB
    private SauvegardeService sauvegardeService;

    @Schedule(hour = "*", minute = "*/5", second = "0", persistent = false)
    public void sauvegarder() {
        try {
            LocalDateTime passage = LocalDateTime.now();
            sauvegardeService.automatique(passage);
            if (passage.getMinute() / HorairesSauvegarde.PAS_MINUTES == HorairesSauvegarde.MINUTE_HORAIRE
                    / HorairesSauvegarde.PAS_MINUTES) {
                sauvegardeService.verifierFraicheur(ManagementFactory.getRuntimeMXBean().getStartTime(), passage);
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Sauvegarde automatique", e);
        }
    }
}
