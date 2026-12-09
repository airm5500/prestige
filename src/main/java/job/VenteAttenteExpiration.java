package job;

import config.AppConfig;
import javax.inject.Inject;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.security.PermitAll;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import rest.service.SalesStatsService;
import rest.service.SupportEventService;

/**
 * Ventes en attente jamais validees : tracabilite au changement de journee.
 *
 * CE QUI SE PASSAIT L'ecran des ventes en attente ne montre que la journee courante (la requete filtre sur
 * {@code dt_UPDATED >= CURDATE()}). Au passage a une nouvelle journee, les ventes restees en attente disparaissaient
 * donc de la liste, et pour l'utilisateur elles etaient "supprimees par le systeme a minuit".
 *
 * En realite RIEN ne les supprimait : elles restaient indefiniment en base avec leurs lignes de detail, simplement
 * invisibles. Aucune trace nulle part, alors qu'un produit retire d'une vente ou une vente supprimee a la main sont,
 * eux, traces dans l'ecran "Suppressions de vente".
 *
 * CE QUI SE PASSE DESORMAIS Chaque vente en attente de la veille est tracee dans "Suppressions de vente" avec ses
 * produits et leurs quantites, sous l'operateur "Systeme", puis reellement supprimee - exactement le traitement
 * applique quand un utilisateur la supprime lui-meme. Le libelle "supprimee" correspond ainsi a ce qui s'est reellement
 * produit.
 *
 * PERIMETRE Seule LA VEILLE est traitee. Les ventes plus anciennes, accumulees depuis des annees sur une installation
 * en exploitation, ne sont pas touchees : les traiter d'un bloc au premier passage aurait produit des milliers de
 * suppressions irreversibles en une seule transaction, sans que personne ait pu en mesurer le volume au prealable.
 *
 * DECLENCHEMENT Passage quotidien peu apres minuit. Le rattrapage d'un serveur eteint a cette heure-la est assure par
 * {@link SupportNightlyCatchUp}, qui porte deja ce mecanisme : inutile d'en ajouter un second.
 *
 * Le traitement est idempotent par construction : une vente traitee n'existe plus, un second passage ne la retrouve
 * pas.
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
public class VenteAttenteExpiration {

    private static final Logger LOG = Logger.getLogger(VenteAttenteExpiration.class.getName());

    /** Code de suivi de fraicheur, lisible dans la surveillance des jobs du Centre de Support. */
    public static final String CODE_JOB = "VENTES_ATTENTE_EXPIREES";

    @EJB
    private SalesStatsService salesStatsService;
    @Inject
    private AppConfig appConfig;
    @EJB
    private SupportEventService supportEventService;
    @EJB
    private JournalSaisieNettoyage journalSaisieNettoyage;

    /**
     * 00:10 et non 00:00 : les traitements de changement de journee sont deja nombreux a minuit pile, et rien ici
     * n'exige la seconde precise.
     */
    @Schedule(hour = "0", minute = "10", second = "0", persistent = false)
    public void executer() {
        if (!modeServeur()) {
            return; // retour du 18/11 : travail sur toute la base, fait une seule fois, sur le poste serveur
        }
        expirer();
        /*
         * demande du 29/11 : nettoyage du journal des ventes en saisie, APRES l'expiration (les ventes expirees y ont
         * leur geste EXPIRER et sont gardees) ; tache de fond, par paquets
         */
        try {
            journalSaisieNettoyage.lancer();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "nettoyage du journal des ventes en saisie", e);
        }
    }

    /**
     * Garde de nuit (demande du 01/12) : une vente commencee avant minuit reste reprenable jusqu'a la fin de la garde
     * (VENTE_FIN_GARDE, 06:10 par defaut). Le passage de 00:10 ne retire donc rien de la veille tant que la garde dure
     * ; ces passages-ci, a chaque heure et dix de la matinee, retirent les ventes de la veille une fois la garde finie.
     * Une requete legere sur le poste serveur ; sans vente de la veille, rien n'est ecrit.
     */
    @Schedule(hour = "1-12", minute = "10", second = "0", persistent = false)
    public void apresLaGarde() {
        if (modeServeur()) {
            expirer();
        }
    }

    /** Mode du poste ; illisible (base coupee), le passage est saute sans faire echouer le battement. */
    private boolean modeServeur() {
        try {
            return appConfig.isServerMode();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "ventes en attente de la veille : mode du poste illisible", e);
            return false;
        }
    }

    private void expirer() {
        try {
            int traitees = salesStatsService.supprimerVentesAttenteExpirees();
            LOG.log(Level.INFO, "Ventes en attente de la veille traitees : {0}", traitees);
            supportEventService.recordJobRun(CODE_JOB);
        } catch (Exception e) {
            // Un echec ici ne doit pas empecher les autres traitements de la nuit.
            LOG.log(Level.SEVERE, "traitement des ventes en attente de la veille", e);
        }
    }
}
