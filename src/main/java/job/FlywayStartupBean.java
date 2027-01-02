
package job;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.PostConstruct;
import javax.annotation.Resource;
import javax.ejb.Singleton;
import javax.ejb.Startup;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.MigrationState;
import org.flywaydb.core.api.configuration.FluentConfiguration;

/**
 *
 * @author koben
 */
@Singleton
@Startup
public class FlywayStartupBean {

    @Resource(mappedName = "jdbc/__laborex_pool")
    private DataSource dataSource;

    private static final Logger LOG = Logger.getLogger(FlywayStartupBean.class.getName());

    /** Attente maximale de MariaDB au demarrage (apres une coupure, elle peut mettre plusieurs minutes a s'ouvrir). */
    static final int ATTENTE_BASE_S = 180;

    /**
     * Apres une coupure de courant, Windows peut demarrer Payara avant que MariaDB n'accepte les connexions (reprise de
     * son journal). Sans attente, les migrations echouaient et l'application demarrait sans elles. On essaie toutes les
     * 5 secondes, 3 minutes au plus ; au-dela, on continue comme avant (le pool se reconnectera ensuite).
     */
    void attendreLaBase() {
        long fin = System.currentTimeMillis() + ATTENTE_BASE_S * 1000L;
        int essais = 0;
        while (true) {
            essais++;
            try (java.sql.Connection c = dataSource.getConnection(); java.sql.Statement st = c.createStatement()) {
                st.execute("SELECT 1");
                if (essais > 1) {
                    LOG.log(Level.INFO, "Base disponible apres {0} essai(s)", essais);
                }
                return;
            } catch (Exception e) {
                if (System.currentTimeMillis() >= fin) {
                    LOG.log(Level.SEVERE,
                            "Base indisponible depuis " + ATTENTE_BASE_S + " s : demarrage sans migrations", e);
                    return;
                }
                LOG.log(Level.WARNING, "Base pas encore disponible (essai {0}) : nouvel essai dans 5 s", essais);
                try {
                    Thread.sleep(5000L);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }
    }

    @PostConstruct
    public void migrate() {
        if (dataSource == null) {
            LOG.severe("No datasource found to execute the DB migrations!");
            throw new IllegalStateException("Datasource not found");
        }
        attendreLaBase();
        try {
            migrer(dataSource);
            LOG.info("Flyway migration completed");
        } catch (FlywayException e) {
            LOG.log(Level.SEVERE, "Flyway migration failed", e);
        }
    }

    /** Migrations de Prestige ; {@code locations} vide : les scripts du WAR (classpath:db/migration). */
    static void migrer(DataSource ds, String... locations) {
        FluentConfiguration conf = Flyway.configure().dataSource(ds).baselineOnMigrate(true)
                .ignoreMissingMigrations(true).outOfOrder(true).cleanOnValidationError(false).validateOnMigrate(false)
                .ignoreFutureMigrations(true);
        if (locations.length > 0) {
            conf.locations(locations);
        }
        Flyway flyway = conf.load();
        // Une migration qui a echoue laisse une trace d'echec dans flyway_schema_history, et
        // cette trace bloque toutes les migrations suivantes tant qu'elle n'est pas retiree.
        // flyway.repair() reste desactive : il rejouerait aussi une migration versionnee en echec, qui a pu
        // laisser la base a moitie modifiee. Seule la trace d'une repetable est retiree (voir plus bas).
        retirerRepetablesEnEchec(flyway, ds);
        retirerVersionsRejouablesEnEchec(flyway, ds);
        flyway.migrate();
    }

    /**
     * Versions dont le script a ete corrige apres avoir echoue chez une officine ET dont l'echec ne laisse rien a
     * moitie fait : leur trace d'echec est retiree pour que le script corrige soit joue. Toute autre versionnee en
     * echec reste bloquante.
     * <ul>
     * <li>7.6.41.2203 (02/01/2027) : « Row size too large » des la premiere instruction, un seul ALTER TABLE, refuse en
     * entier ; le script est rejouable.</li>
     * </ul>
     */
    private static final List<String> VERSIONS_REJOUABLES = List.of("7.6.41.2203");

    static int retirerVersionsRejouablesEnEchec(Flyway flyway, DataSource ds) {
        int retirees = 0;
        for (MigrationInfo m : flyway.info().all()) {
            if (m.getVersion() == null || m.getState() != MigrationState.FAILED
                    || !VERSIONS_REJOUABLES.contains(m.getVersion().getVersion())) {
                continue;
            }
            try (Connection c = ds.getConnection(); PreparedStatement ps = c.prepareStatement("DELETE FROM `"
                    + flyway.getConfiguration().getTable().replace("`", "") + "` WHERE version = ? AND success = 0")) {
                ps.setString(1, m.getVersion().getVersion());
                retirees += ps.executeUpdate();
                LOG.log(Level.WARNING, "Flyway : trace d''echec de {0} retiree ; le script corrige va etre joue",
                        m.getScript());
            } catch (SQLException e) {
                LOG.log(Level.WARNING, "Flyway : trace d'echec de " + m.getScript() + " non retiree", e);
            }
        }
        return retirees;
    }

    /**
     * Support plaque du 09/12 : une repetable (R__) en echec bloquait toutes les mises a jour suivantes, a chaque
     * demarrage. Une repetable est rejouable par nature ; sa trace d'echec est retiree pour qu'elle soit rejouee. Si la
     * cause demeure, elle echoue de nouveau et son erreur SQL est dans server.log. Une versionnee en echec reste
     * bloquante, comme avant.
     */
    static int retirerRepetablesEnEchec(Flyway flyway, DataSource ds) {
        List<Integer> rangs = new ArrayList<>();
        List<String> noms = new ArrayList<>();
        for (MigrationInfo m : flyway.info().all()) {
            if (m.getVersion() == null && m.getState() == MigrationState.FAILED && m.getInstalledRank() != null) {
                rangs.add(m.getInstalledRank());
                noms.add(m.getScript());
            }
        }
        if (rangs.isEmpty()) {
            return 0;
        }
        String table = flyway.getConfiguration().getTable();
        int retirees = 0;
        try (Connection c = ds.getConnection(); PreparedStatement ps = c.prepareStatement("DELETE FROM `"
                + table.replace("`", "") + "` WHERE installed_rank = ? AND success = 0 AND version IS NULL")) {
            for (Integer rang : rangs) {
                ps.setInt(1, rang);
                retirees += ps.executeUpdate();
            }
        } catch (SQLException e) {
            LOG.log(Level.WARNING, "Flyway : trace d'echec de " + noms + " non retiree", e);
            return 0;
        }
        LOG.log(Level.WARNING, "Flyway : {0} trace(s) d''echec de migration repetable retiree(s) ({1}) ; le script"
                + " va etre rejoue", new Object[] { retirees, noms });
        return retirees;
    }

}
