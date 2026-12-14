package dal;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.naming.InitialContext;
import javax.sql.DataSource;
import rest.service.TableauBordService;
import rest.service.UserService;

/**
 * Premiere connexion apres un deploiement ou un redemarrage (14/12) : l'acceptation des identifiants, le menu et les
 * cartes du tableau de bord lisaient un code et une base froids (identifiants 0,9 s, menu 1,8 s, cartes 4 a 13,6 s pour
 * le premier utilisateur, contre 0,1 s, 0,7 s et 1 s ensuite).
 * <p>
 * Au demarrage, une fois la factory JPA prete, une lecture a blanc refait une fois :
 * <ul>
 * <li>la verification des identifiants, avec un compte qui n'existe pas (la requete ne trouve rien : aucune session,
 * aucune mise a jour du compte, aucun journal de connexion, aucun essai compte dans la limite des essais) ;</li>
 * <li>les lectures de l'ouverture de session (un compte actif, ses droits, l'officine), sans ouvrir de session ;</li>
 * <li>les requetes du menu, sur une connexion en lecture seule ;</li>
 * <li>les cartes de la premiere page du tableau de bord, par les lectures et sous les cles de cache de l'ecran
 * ({@link rest.TableauBordRessource#prechauffer}).</li>
 * </ul>
 * LECTURE SEULE : aucune ecriture en base. Valable sur tous les postes, serveur ou caisse : rien ne depend du mode du
 * poste. Chaque lecture en echec est journalisee et n'empeche pas les suivantes ; le prechauffage ne bloque jamais rien
 * (le demarrage l'attend avec un plafond, voir dal.AppContextListener).
 * </p>
 */
public final class PrechauffageConnexion {

    private static final Logger LOG = Logger.getLogger(PrechauffageConnexion.class.getName());
    static final String JNDI_SOURCE = "jdbc/__laborex_pool";
    static final String JNDI_TABLEAU_BORD = "java:module/TableauBordServiceImpl!rest.service.TableauBordService";
    static final String JNDI_EVENEMENTS = "java:module/AlertesEvenementsService!"
            + "rest.service.impl.AlertesEvenementsService";
    static final String JNDI_UTILISATEURS = "java:module/UserServiceImpl!rest.service.UserService";

    /** Requetes du menu (rest.MenuNavigationRessource), sur une connexion en lecture seule. */
    static final String[] SQL_MENU = {
            "SELECT m.lg_MENU_ID, m.str_DESCRIPTION, m.str_IMAGE_CSS, m.P_KEY FROM t_menu m"
                    + " WHERE m.str_Status LIKE 'enable' AND m.lg_MODULE_ID LIKE '1' ORDER BY m.int_PRIORITY ASC",
            "SELECT s.lg_MENU_ID, s.str_COMPOSANT, s.str_DESCRIPTION, s.str_VALUE, s.str_IMAGE_CSS, s.P_KEY"
                    + " FROM t_sous_menu s JOIN t_menu m ON m.lg_MENU_ID = s.lg_MENU_ID"
                    + " WHERE s.str_Status = 'enable' AND m.str_Status = 'enable' AND m.lg_MODULE_ID = '1'"
                    + " ORDER BY s.int_PRIORITY ASC" };

    /** Un compte actif qui a un role (identifiant seulement), pour les lectures de l'ouverture de session. */
    static final String SQL_COMPTE_ACTIF = "SELECT ru.lg_USER_ID FROM t_role_user ru"
            + " JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID WHERE u.str_STATUT = 'enable' LIMIT 1";

    /** Emplacement principal de l'officine (celui des comptes du comptoir). */
    static final String EMPLACEMENT_PRINCIPAL = "1";

    /** Pose a l'arret de l'application : les lectures restantes ne sont pas faites (conteneur EJB arrete). */
    private static volatile boolean arrete;

    private PrechauffageConnexion() {
    }

    /** Arret ou redeploiement de l'application : le prechauffage en cours s'arrete a la lecture suivante. */
    public static void arreter() {
        arrete = true;
    }

    /**
     * Lance la lecture a blanc dans un fil a part et rend ce fil (le demarrage l'attend avec un plafond). A appeler
     * depuis le demarrage de l'application : les references (source de donnees, services) y sont cherchees, dans le
     * contexte de nommage de l'application.
     */
    public static Thread lancer() {
        arrete = false;
        Map<String, Callable<?>> l = lectures(chercher(JNDI_SOURCE, DataSource.class),
                chercher(JNDI_UTILISATEURS, UserService.class), chercher(JNDI_TABLEAU_BORD, TableauBordService.class),
                chercher(JNDI_EVENEMENTS, rest.service.impl.AlertesEvenementsService.class));
        Thread t = new Thread(() -> executer(l), "prechauffage-connexion");
        t.setDaemon(true);
        t.start();
        return t;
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

    /** Compte de la verification a blanc : il n'existe pas (identifiant tire au hasard a chaque demarrage). */
    static commonTasks.dto.ManagedUserVM compteInexistant() {
        commonTasks.dto.ManagedUserVM vm = new commonTasks.dto.ManagedUserVM();
        vm.setLogin("prechauffage-" + UUID.randomUUID());
        vm.setPassword(UUID.randomUUID().toString());
        return vm;
    }

    /** Lectures de la premiere connexion, dans l'ordre ou l'ecran les demande ; une reference absente est sautee. */
    static Map<String, Callable<?>> lectures(DataSource ds, UserService utilisateurs, TableauBordService tb,
            rest.service.impl.AlertesEvenementsService evenements) {
        Map<String, Callable<?>> l = new LinkedHashMap<>();
        if (utilisateurs != null) {
            l.put("identifiants", () -> {
                if (utilisateurs.connexion(compteInexistant(), null) != null) {
                    throw new IllegalStateException("compte de prechauffage accepte");
                }
                return null;
            });
        }
        if (ds != null && utilisateurs != null) {
            /* ouverture de session (AccountResource.sessionOuverte) : compte actif, ses droits, l'officine */
            l.put("session", () -> {
                String id = premiereValeur(ds, SQL_COMPTE_ACTIF);
                if (id == null) {
                    return null;
                }
                TUser u = utilisateurs.findById(id);
                if (u != null) {
                    utilisateurs.getTRoleUser(id);
                    utilisateurs.getAllPrivilege(u);
                    utilisateurs.getOfficine();
                }
                return null;
            });
        }
        if (ds != null) {
            l.put("menu", () -> lireSql(ds, SQL_MENU));
        }
        if (tb != null) {
            l.put("cartes", () -> rest.TableauBordRessource.prechauffer(tb, evenements, EMPLACEMENT_PRINCIPAL));
        }
        return l;
    }

    /** Execute chaque lecture, journalise sa duree ; rend le nombre de lectures reussies. Ne leve jamais. */
    static int executer(Map<String, Callable<?>> lectures) {
        long debut = System.currentTimeMillis();
        int reussies = 0;
        List<String> durees = new ArrayList<>();
        for (Map.Entry<String, Callable<?>> l : lectures.entrySet()) {
            if (arrete) {
                durees.add("arret de l'application : lectures suivantes abandonnees");
                break;
            }
            long t = System.currentTimeMillis();
            try {
                Object r = l.getValue().call();
                reussies++;
                durees.add(l.getKey() + " " + (System.currentTimeMillis() - t) + " ms"
                        + (r instanceof List ? " " + r : ""));
            } catch (Exception | LinkageError e) {
                durees.add(l.getKey() + " en echec");
                LOG.log(Level.WARNING, "Prechauffage de la connexion, lecture {0} : {1}",
                        new Object[] { l.getKey(), e.toString() });
            }
        }
        LOG.log(Level.INFO,
                "Prechauffage de la connexion (identifiants, menu et cartes, lecture seule) en {0} ms : {1}",
                new Object[] { System.currentTimeMillis() - debut, String.join(", ", durees) });
        return reussies;
    }

    /** Premiere colonne de la premiere ligne (connexion en lecture seule), ou null. */
    static String premiereValeur(DataSource ds, String sql) throws Exception {
        try (Connection cx = ds.getConnection()) {
            boolean avant = cx.isReadOnly();
            cx.setReadOnly(true);
            try (PreparedStatement ps = cx.prepareStatement(sql); ResultSet rs = ps.executeQuery()) {
                return rs.next() ? rs.getString(1) : null;
            } finally {
                cx.setReadOnly(avant);
            }
        }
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
