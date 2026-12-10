package job;

import config.AppConfig;
import java.time.LocalDate;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Asynchronous;
import javax.ejb.EJB;
import javax.ejb.Schedule;
import javax.ejb.Singleton;
import javax.inject.Inject;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.extranet.ExtranetService;
import rest.service.impl.interactions.InteractionsService;
import util.interactions.MiseAJourMayite;
import util.interactions.TexteInteractions;

/**
 * Mise a jour des interactions depuis Mayite (decisions du 08/12/2026) : chaque semaine la nuit (jour
 * KEY_INTERACTIONS_MAJ_JOUR, 1 = lundi ... 7 = dimanche, 0 = jamais), ou par le bouton du menu « Interactions ». Hors
 * transaction : chaque ecriture a la sienne (InteractionsService), la vente n'attend jamais. Une seule a la fois. Le
 * journal ne cite que des nombres.
 */
@Singleton
/*
 * fusion du 10/12 (MinuteursApresCoupureTest) : comme les autres planificateurs depuis le defaut F de capitale, le bean
 * gere ses transactions et n'en ouvre aucune ; un battement dont la transaction du conteneur echoue serait abandonne
 * par Payara jusqu'au redemarrage. Chaque ecriture garde la sienne (InteractionsService).
 */
@javax.ejb.TransactionManagement(javax.ejb.TransactionManagementType.BEAN)
public class InteractionsMayiteScheduler {

    private static final Logger LOG = Logger.getLogger(InteractionsMayiteScheduler.class.getName());

    @EJB
    private InteractionsService base;
    @EJB
    private ExtranetService extranets;
    @Inject
    private AppConfig appConfig;

    @Schedule(hour = "1", minute = "40", second = "0", persistent = false)
    public void chaqueNuit() {
        try {
            if (!appConfig.isServerMode()) {
                return;
            }
            String jour = StringUtils.trimToEmpty(base.parametreLu("KEY_INTERACTIONS_MAJ_JOUR", "7"));
            if (!String.valueOf(LocalDate.now().getDayOfWeek().getValue()).equals(jour) || base.faiteAujourdhui()) {
                return;
            }
            String id = base.commencer(InteractionsService.MAYITE, "SEMAINE", null);
            if (id != null) {
                executer(id);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Interactions : mise a jour hebdomadaire en echec ({0})",
                    e.getClass().getSimpleName());
        }
    }

    /** Bouton du menu : la ligne du journal est deja creee ; le travail se fait a part. */
    @Asynchronous
    public void lancer(String majId) {
        executer(majId);
    }

    private void executer(String majId) {
        MiseAJourMayite.Bilan b;
        try {
            int pages = entier(base.parametreLu("KEY_INTERACTIONS_MAJ_PAGES", "1500"), 1500);
            long delai = entier(base.parametreLu("KEY_INTERACTIONS_MAJ_DELAI_MS", "2000"), 2000);
            b = MiseAJourMayite.executer(source(), depot(), Math.max(2, pages), () -> Thread.sleep(Math.max(0, delai)));
        } catch (RuntimeException e) {
            b = new MiseAJourMayite.Bilan();
            b.etat = "ERREUR";
            b.message = "Mise à jour arrêtée : " + e.getClass().getSimpleName();
            LOG.log(Level.WARNING, "Interactions : mise a jour Mayite arretee ({0})", e.getClass().getSimpleName());
        }
        base.terminer(majId, b);
        LOG.log(Level.INFO, "Interactions : mise a jour Mayite {0}, {1} pages, {2} crees, {3} modifiees, {4} erreurs",
                new Object[] { b.etat, b.pages, b.crees, b.modifiees, b.erreurs });
    }

    /** Erreur Mayite qui arrete la mise a jour (session absente ou perdue, connexion refusee, reseau). */
    static final class Arret extends Exception {
        private static final long serialVersionUID = 1L;

        Arret(String nature) {
            super(nature);
        }
    }

    MiseAJourMayite.Source source() {
        return new MiseAJourMayite.Source() {
            @Override
            public JSONObject rechercher(String nom, String dci) throws Exception {
                return verifier(extranets.rechercherMayite(nom, dci, "", ""));
            }

            @Override
            public JSONObject monographie(String id) throws Exception {
                return verifier(extranets.monographieMayite(id));
            }

            @Override
            public boolean arret(Exception e) {
                return e instanceof Arret;
            }
        };
    }

    static JSONObject verifier(JSONObject r) throws Exception {
        if (r.optBoolean("success")) {
            return r;
        }
        String nature = r.optString("nature");
        if (nature.startsWith("SESSION") || "CONNEXION_REFUSEE".equals(nature) || "TRANSPORT".equals(nature)) {
            throw new Arret(nature);
        }
        throw new IllegalStateException(nature.isEmpty() ? "REFUS" : nature);
    }

    MiseAJourMayite.Depot depot() {
        return new MiseAJourMayite.Depot() {
            @Override
            public Map<String, String[]> connus() {
                return base.connus();
            }

            @Override
            public java.util.List<String[]> dciUtilisees() {
                return base.dciUtilisees();
            }

            @Override
            public java.util.List<String[]> articlesSansDci() {
                return base.articlesSansDci();
            }

            @Override
            public String empreinte(String cleDci) {
                return base.empreinte(cleDci);
            }

            @Override
            public int couples(String cleDci) {
                return base.couples(cleDci);
            }

            @Override
            public int[] enregistrer(String cleDci, String libelleDci, String ref, String empreinte,
                    java.util.List<TexteInteractions.Trouve> trouves) {
                return base.enregistrer(cleDci, libelleDci, ref, empreinte, trouves);
            }

            @Override
            public void proposer(String familleId, String nomDci, String ref, String nomSource) {
                base.proposer(familleId, nomDci, ref, nomSource);
            }

            @Override
            public String reprise() {
                return base.reprise();
            }

            @Override
            public void reprise(String point) {
                base.reprise(point);
            }
        };
    }

    private static int entier(String v, int defaut) {
        try {
            return Integer.parseInt(StringUtils.trim(v));
        } catch (NumberFormatException | NullPointerException e) {
            return defaut;
        }
    }
}
