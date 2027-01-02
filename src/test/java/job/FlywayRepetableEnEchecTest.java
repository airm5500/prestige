package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.mysql.jdbc.jdbc2.optional.MysqlDataSource;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Properties;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Support plaque du 09/12 : la migration repetable R__update_system_privilege a echoue une fois (cause passagere) ;
 * depuis, chaque demarrage refuse toutes les migrations (« contains a failed repeatable migration »). Les mises a jour
 * suivantes ne s'appliqueraient plus.
 * <p>
 * Joue sur une base jetable de la MariaDB locale (acces du poste d'essai, ~/.prestige-e2e.cnf), creee puis supprimee.
 */
class FlywayRepetableEnEchecTest {

    @TempDir
    Path dossier;

    private MysqlDataSource ds;
    private String base;

    @BeforeEach
    void preparer() throws Exception {
        Path cnf = Paths.get(System.getProperty("user.home"), ".prestige-e2e.cnf");
        Assumptions.assumeTrue(Files.isRegularFile(cnf), "pas d'acces MariaDB d'essai sur ce poste");
        Properties p = new Properties();
        for (String l : Files.readAllLines(cnf, StandardCharsets.UTF_8)) {
            int i = l.indexOf('=');
            if (i > 0) {
                p.setProperty(l.substring(0, i).trim(), l.substring(i + 1).trim().replaceAll("^'(.*)'$", "$1"));
            }
        }
        base = "zz_flyway_repetable_" + Long.toString(System.nanoTime(), 36);
        ds = new MysqlDataSource();
        ds.setURL("jdbc:mysql://" + p.getProperty("host", "127.0.0.1") + ":" + p.getProperty("port", "3306") + "/"
                + "?useSSL=false&characterEncoding=UTF-8");
        ds.setUser(p.getProperty("user"));
        ds.setPassword(p.getProperty("password"));
        executer("CREATE DATABASE " + base);
        ds.setURL(ds.getURL().replace(":" + p.getProperty("port", "3306") + "/",
                ":" + p.getProperty("port", "3306") + "/" + base));
    }

    @AfterEach
    void nettoyer() throws SQLException {
        if (base != null && ds != null) {
            executer("DROP DATABASE IF EXISTS " + base);
        }
    }

    @Test
    void repetableEnEchecPassagerNeBloquePlusLesMigrations() throws Exception {
        ecrire("V1__tables.sql", "CREATE TABLE t (id INT PRIMARY KEY);\nCREATE TABLE t_aux (id INT);\n"
                + "INSERT INTO t_aux VALUES (1), (2);\n");
        ecrire("R__remplir.sql", "INSERT IGNORE INTO t (id) SELECT id FROM t_aux;\n");
        FlywayStartupBean.migrer(ds, emplacement());
        assertEquals(2, entier("SELECT COUNT(*) FROM t"));

        // Nouvelle version du script repetable, jouee pendant que sa table source manque : echec passager.
        ecrire("R__remplir.sql", "INSERT IGNORE INTO t (id) SELECT id FROM t_aux WHERE id > 0;\n");
        executer("DROP TABLE t_aux");
        assertThrows(FlywayException.class, () -> FlywayStartupBean.migrer(ds, emplacement()));
        assertEquals(1, entier("SELECT COUNT(*) FROM flyway_schema_history WHERE success = 0 AND version IS NULL"),
                "Flyway note l'echec de la repetable");

        // La cause a disparu, et la mise a jour suivante apporte une migration versionnee.
        executer("CREATE TABLE t_aux (id INT)");
        executer("INSERT INTO t_aux VALUES (1), (2), (3)");
        ecrire("V2__colonne.sql", "ALTER TABLE t ADD COLUMN nom VARCHAR(10);\n");
        FlywayStartupBean.migrer(ds, emplacement());

        assertEquals(1, entier("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = '" + base
                + "' AND table_name = 't' AND column_name = 'nom'"), "la migration V2 est appliquee");
        assertEquals(3, entier("SELECT COUNT(*) FROM t"), "la repetable est rejouee avec succes");
        assertEquals(0, entier("SELECT COUNT(*) FROM flyway_schema_history WHERE success = 0"),
                "plus aucune trace d'echec");
        assertEquals(1, entier("SELECT success FROM flyway_schema_history WHERE version IS NULL"
                + " ORDER BY installed_rank DESC LIMIT 1"), "derniere execution de la repetable reussie");

        // Demarrage suivant : rien a rejouer, rien a retirer.
        int lignes = entier("SELECT COUNT(*) FROM flyway_schema_history");
        FlywayStartupBean.migrer(ds, emplacement());
        assertEquals(lignes, entier("SELECT COUNT(*) FROM flyway_schema_history"));
    }

    @Test
    void versionneeEnEchecResteBloquante() throws Exception {
        ecrire("V1__tables.sql", "CREATE TABLE t (id INT PRIMARY KEY);\n");
        FlywayStartupBean.migrer(ds, emplacement());
        ecrire("V2__casse.sql", "INSERT INTO table_absente VALUES (1);\n");
        assertThrows(FlywayException.class, () -> FlywayStartupBean.migrer(ds, emplacement()));
        // Une migration versionnee en echec peut avoir laisse la base a moitie modifiee : elle reste bloquante et sa
        // trace n'est pas retiree (comportement d'avant, inchange).
        FlywayException e = assertThrows(FlywayException.class, () -> FlywayStartupBean.migrer(ds, emplacement()));
        assertTrue(e.getMessage().contains("failed migration to version 2"), e.getMessage());
        assertEquals(1, entier("SELECT COUNT(*) FROM flyway_schema_history WHERE success = 0 AND version = '2'"));
    }

    /**
     * Officine du 02/01/2027 : telephone de la vente en 255 caracteres, V7.6.41.2203 refusee (« Row size too large »),
     * toutes les versions suivantes bloquees. Le script corrige doit passer au demarrage suivant, avec ses donnees.
     */
    @Test
    void ventesEnSaisieRepriseApresEchecDeLaLigneTropLarge() throws Exception {
        StringBuilder t = new StringBuilder(
                "CREATE TABLE t_preenregistrement (id INT PRIMARY KEY, dt_UPDATED DATETIME");
        for (int i = 0; i < 10; i++) {
            t.append(", c").append(i).append(" VARCHAR(255)");
        }
        ecrire("V1__tables.sql", t + ") ENGINE=InnoDB DEFAULT CHARSET=utf8 ROW_FORMAT=COMPACT;\n"
                + "INSERT INTO t_preenregistrement (id, c0) VALUES (1, REPEAT('a', 255)), (2, NULL);\n");
        String corrige = new String(
                Files.readAllBytes(
                        Paths.get("src/main/resources/db/migration/V7.6.41.2203__ventes_saisie_attente.sql")),
                StandardCharsets.UTF_8);
        corrige = corrige.substring(0, corrige.indexOf("CREATE TABLE IF NOT EXISTS vente_journal_saisie"));
        String nom = "V7.6.41.2203__ventes_saisie_attente.sql";
        ecrire(nom, corrige.replaceAll(",\\s*ROW_FORMAT=DYNAMIC'", "'"));
        ecrire("V8__suite.sql", "CREATE TABLE suite (id INT);\n");
        FlywayException e = assertThrows(FlywayException.class, () -> FlywayStartupBean.migrer(ds, emplacement()));
        assertTrue(e.getMessage().contains("Row size too large"), e.getMessage());

        ecrire(nom, corrige);
        FlywayStartupBean.migrer(ds, emplacement());
        assertEquals(0, entier("SELECT COUNT(*) FROM flyway_schema_history WHERE success = 0"));
        assertEquals(6,
                entier("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = '" + base
                        + "' AND table_name = 't_preenregistrement' AND column_name IN ('etat_saisie', 'saisie_poste',"
                        + " 'saisie_session', 'saisie_signal', 'saisie_interruption', 'saisie_avant_maj')"));
        assertEquals(1, entier("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '" + base
                + "' AND table_name = 't_preenregistrement' AND row_format = 'Dynamic'"));
        assertEquals(1, entier("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '" + base
                + "' AND table_name = 'suite'"), "les versions suivantes passent");
        assertEquals(1, entier("SELECT COUNT(*) FROM t_preenregistrement WHERE c0 = REPEAT('a', 255)"));
        assertEquals(2, entier("SELECT COUNT(*) FROM t_preenregistrement"));
    }

    private String emplacement() {
        return "filesystem:" + dossier.toAbsolutePath();
    }

    private void ecrire(String nom, String sql) throws IOException {
        Files.write(dossier.resolve(nom), sql.getBytes(StandardCharsets.UTF_8));
    }

    private void executer(String sql) throws SQLException {
        try (Connection c = ds.getConnection(); Statement st = c.createStatement()) {
            st.execute(sql);
        }
    }

    private int entier(String sql) throws SQLException {
        try (Connection c = ds.getConnection(); Statement st = c.createStatement();
                ResultSet rs = st.executeQuery(sql)) {
            rs.next();
            return rs.getInt(1);
        }
    }
}
