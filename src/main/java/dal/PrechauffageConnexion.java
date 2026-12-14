package dal;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.naming.InitialContext;
import javax.sql.DataSource;
import rest.service.TableauBordService;

/**
 * Premiere connexion apres un deploiement ou un redemarrage (14/12) : le menu et les tuiles du tableau de bord lisaient
 * un code et une base froids (plusieurs secondes pour le premier utilisateur, contre 0,6 s ensuite).
 * <p>
 * Juste apres l'ouverture du serveur, une lecture a blanc refait, une fois, les lectures du menu et des tuiles de la
 * premiere page : memes requetes que l'ecran, sans utilisateur, et rien n'est garde ni envoye. LECTURE SEULE : aucune
 * ecriture en base (connexion en lecture seule pour le SQL direct ; les methodes du service des tuiles ne font que des
 * SELECT). Valable sur tous les postes, serveur ou caisse : rien ne depend du mode du poste. Chaque lecture en echec
 * est journalisee et n'empeche pas les suivantes ; le prechauffage ne bloque jamais rien.
 * </p>
 */
public final class PrechauffageConnexion {

    private static final Logger LOG = Logger.getLogger(PrechauffageConnexion.class.getName());
    static final String JNDI_SOURCE = "jdbc/__laborex_pool";
    static final String JNDI_TABLEAU_BORD = "java:module/TableauBordServiceImpl!rest.service.TableauBordService";

    /** Requetes du menu (rest.MenuNavigationRessource), sur une connexion en lecture seule. */
    static final String[] SQL_MENU = {
            "SELECT m.lg_MENU_ID, m.str_DESCRIPTION, m.str_IMAGE_CSS, m.P_KEY FROM t_menu m"
                    + " WHERE m.str_Status LIKE 'enable' AND m.lg_MODULE_ID LIKE '1' ORDER BY m.int_PRIORITY ASC",
            "SELECT s.lg_MENU_ID, s.str_COMPOSANT, s.str_DESCRIPTION, s.str_VALUE, s.str_IMAGE_CSS, s.P_KEY"
                    + " FROM t_sous_menu s JOIN t_menu m ON m.lg_MENU_ID = s.lg_MENU_ID"
                    + " WHERE s.str_Status = 'enable' AND m.str_Status = 'enable' AND m.lg_MODULE_ID = '1'"
                    + " ORDER BY s.int_PRIORITY ASC" };

    /** Emplacement principal de l'officine (celui des comptes du comptoir). */
    static final String EMPLACEMENT_PRINCIPAL = "1";

    private PrechauffageConnexion() {
    }

    /**
     * Lance la lecture a blanc dans un fil a part (sans attendre). A appeler depuis le demarrage de l'application : les
     * references (source de donnees, service) y sont cherchees, dans le contexte de nommage de l'application.
     */
    public static void lancer() {
        DataSource ds = chercher(JNDI_SOURCE, DataSource.class);
        TableauBordService tb = chercher(JNDI_TABLEAU_BORD, TableauBordService.class);
        Thread t = new Thread(() -> executer(lectures(ds, tb, LocalDate.now())), "prechauffage-connexion");
        t.setDaemon(true);
        t.setPriority(Thread.NORM_PRIORITY - 1);
        t.start();
    }

    private static <T> T chercher(String nom, Class<T> type) {
        try {
            return type.cast(new InitialContext().lookup(nom));
        } catch (Exception | LinkageError e) {
            LOG.log(Level.WARNING, "Prechauffage de la connexion : {0} introuvable ({1})",
                    new Object[] { nom, e.toString() });
            return null;
        }
    }

    /** Lectures de la premiere page, dans l'ordre ou l'ecran les demande ; une reference absente est sautee. */
    static Map<String, Callable<?>> lectures(DataSource ds, TableauBordService tb, LocalDate j) {
        Map<String, Callable<?>> l = new LinkedHashMap<>();
        if (ds != null) {
            l.put("menu", () -> lireSql(ds, SQL_MENU));
        }
        if (tb != null) {
            String e = EMPLACEMENT_PRINCIPAL;
            LocalDate debutMois = j.withDayOfMonth(1);
            l.put("tuiles", () -> tb.tuiles(j, false, 7, e));
            l.put("evolution", () -> {
                tb.empreinteVentesCloses(LocalDate.of(j.getYear() - 1, 1, 1), debutMois);
                tb.evolution(j.getYear(), null, debutMois);
                return tb.evolution(j.getYear(), debutMois, null);
            });
            l.put("valorisation", () -> tb.valorisation(e));
            l.put("encaissements",
                    () -> tb.encaissements(j, tb.parametre("KEY_TABLEAU_BORD_MOBILE_MONEY", "7,8,9,10,19,70,80")));
            l.put("mouvements", () -> tb.mouvements(j));
            l.put("alertes", () -> tb.alertes(6, 7, 7, 2, 30, e, java.util.Collections.emptySet()));
            l.put("frequentation", () -> tb.frequentation(j));
            l.put("affluence", () -> tb.affluence(j));
            l.put("top-mois", () -> tb.topMois(j, 5));
            l.put("ca-semaine", () -> tb.caSemaine(j.with(java.time.DayOfWeek.MONDAY), j));
            l.put("grossistes", () -> tb.grossistes(j, 5));
            l.put("top-jour", () -> tb.topJour(j, 5));
            l.put("emplacements", () -> tb.emplacements(j, 10, "emplacement"));
            l.put("tiers-payants", () -> tb.tiersPayants(j, 10));
        }
        return l;
    }

    /** Execute chaque lecture, journalise sa duree ; rend le nombre de lectures reussies. Ne leve jamais. */
    static int executer(Map<String, Callable<?>> lectures) {
        long debut = System.currentTimeMillis();
        int reussies = 0;
        List<String> durees = new ArrayList<>();
        for (Map.Entry<String, Callable<?>> l : lectures.entrySet()) {
            long t = System.currentTimeMillis();
            try {
                l.getValue().call();
                reussies++;
                durees.add(l.getKey() + " " + (System.currentTimeMillis() - t));
            } catch (Exception | LinkageError e) {
                durees.add(l.getKey() + " en echec");
                LOG.log(Level.WARNING, "Prechauffage de la connexion, lecture {0} : {1}",
                        new Object[] { l.getKey(), e.toString() });
            }
        }
        LOG.log(Level.INFO, "Prechauffage de la connexion (menu et tuiles, lecture seule) en {0} ms : {1}",
                new Object[] { System.currentTimeMillis() - debut, String.join(", ", durees) });
        return reussies;
    }

    /** Lit chaque requete jusqu'au bout sur une connexion en lecture seule ; rend le nombre de lignes lues. */
    static int lireSql(DataSource ds, String... requetes) throws Exception {
        int lignes = 0;
        try (Connection cx = ds.getConnection()) {
            boolean avant = cx.isReadOnly();
            cx.setReadOnly(true);
            try {
                for (String sql : requetes) {
                    try (PreparedStatement ps = cx.prepareStatement(sql); ResultSet rs = ps.executeQuery()) {
                        while (rs.next()) {
                            lignes++;
                        }
                    }
                }
            } finally {
                cx.setReadOnly(avant);
            }
        }
        return lignes;
    }
}
