package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.sauvegarde.PoolMariaDb;
import rest.service.impl.serveur.ConfigPayara;

/**
 * Pontmain (03/12) : le preflight des caisses affichait « Adresse de la base dans le pool : ? » et la reparation du
 * pool sondait 127.0.0.1 au lieu de la base reellement visee. Un hote non lu fait croire a la caisse que la base est
 * locale (CalculReglages.baseLocale « dans le doute ») : elle lance alors les taches planifiees du serveur et se voit
 * conseiller 127.0.0.1, une base vide sur une caisse.
 * <p>
 * Regle verifiee sur des milliers de domain.xml tires au hasard (graine fixe) : les trois lecteurs du pool de Prestige
 * (reparation, reglages, sauvegarde) donnent le meme hote et le meme port, ceux que le pilote MySQL utilise vraiment :
 * l'url quand elle porte un hote, sinon serverName et portNumber (ou port) ; noms de proprietes sans distinction de
 * casse, attributs dans n'importe quel ordre, pool de n'importe quel nom pourvu que la ressource de Prestige le
 * designe.
 */
class AdressePoolCoherenceTest {

    private static final String[] HOTES = { "192.168.1.50", "10.0.0.7", "SERVEUR", "srv-pharma", "127.0.0.1",
            "localhost" };

    private static String casse(Random r, String nom) {
        switch (r.nextInt(4)) {
        case 0:
            return nom;
        case 1:
            return Character.toUpperCase(nom.charAt(0)) + nom.substring(1);
        case 2:
            return nom.toUpperCase();
        default:
            return nom.toLowerCase();
        }
    }

    private static String propriete(Random r, String nom, String valeur) {
        String n = "name=\"" + casse(r, nom) + "\"", v = "value=\"" + valeur + "\"";
        String d = r.nextInt(4) == 0 ? " description=\"\"" : "";
        String sep = r.nextBoolean() ? " " : "\n            ";
        return r.nextBoolean() ? "<property " + n + sep + v + d + "></property>"
                : "<property " + v + d + sep + n + "></property>";
    }

    static final class Cas {
        String xml, hote;
        int port;
    }

    static Cas tirer(Random r) {
        Cas c = new Cas();
        String pool = r.nextInt(3) == 0 ? "prestige_pool" : "laborex_pool";
        c.hote = HOTES[r.nextInt(HOTES.length)];
        c.port = r.nextInt(3) == 0 ? 3306 + r.nextInt(5) : 3306;
        List<String> props = new ArrayList<>();
        int forme = r.nextInt(4);
        if (forme == 0) {
            String port = c.port == 3306 && r.nextBoolean() ? "" : ":" + c.port;
            props.add(propriete(r, "url", "jdbc:" + (r.nextBoolean() ? "mysql" : "mariadb") + "://" + c.hote + port
                    + "/laborex_v1_db?zeroDateTimeBehavior=convertToNull&amp;useSSL=false"));
            if (r.nextBoolean()) {
                /* le pilote ignore serverName quand l'url est donnee */
                props.add(propriete(r, "serverName", "autre-machine"));
            }
        } else {
            props.add(propriete(r, "serverName", c.hote));
            if (c.port != 3306 || r.nextBoolean()) {
                props.add(propriete(r, forme == 1 ? "port" : "portNumber", String.valueOf(c.port)));
            }
        }
        props.add(propriete(r, "databaseName", "laborex_v1_db"));
        props.add(propriete(r, "user", "root"));
        props.add(propriete(r, "password", "Mdp" + r.nextInt(100000)));
        java.util.Collections.shuffle(props, r);
        String attrs = "datasource-classname=\"com.mysql.jdbc.jdbc2.optional.MysqlDataSource\" name=\"" + pool
                + "\" res-type=\"javax.sql.DataSource\"";
        c.xml = "<domain><resources>"
                + "<jdbc-connection-pool name=\"__TimerPool\" datasource-classname=\"org.h2.jdbcx.JdbcDataSource\">"
                + "<property name=\"URL\" value=\"jdbc:h2:${com.sun.aas.instanceRoot}/lib/databases/ejbtimer\"></property>"
                + "</jdbc-connection-pool>" + "<jdbc-connection-pool " + attrs + ">\n          "
                + String.join("\n          ", props) + "\n        </jdbc-connection-pool>"
                + "<jdbc-resource pool-name=\"" + pool + "\" jndi-name=\"jdbc/__laborex_pool\"></jdbc-resource>"
                + "</resources></domain>";
        return c;
    }

    @Test
    void lesTroisLecteursDonnentLAdresseQueLePiloteUtilise() {
        Random r = new Random(20261203L);
        int ecarts = 0;
        String premier = null;
        for (int i = 0; i < 5000; i++) {
            Cas c = tirer(r);
            String[] rep = PoolReparation.hotePortDuDomaine(c.xml);
            String reglages = ConfigPayara.lire(c.xml).poolHote;
            PoolMariaDb sauvegarde = PoolMariaDb.lire(c.xml);
            String attendu = c.hote + ":" + c.port;
            boolean ok = attendu.equals(rep[0] + ":" + rep[1]) && c.hote.equals(reglages)
                    && attendu.equals(sauvegarde.hote + ":" + sauvegarde.port);
            if (!ok) {
                ecarts++;
                if (premier == null) {
                    premier = "attendu " + attendu + ", reparation " + rep[0] + ":" + rep[1] + ", reglages " + reglages
                            + ", sauvegarde " + sauvegarde.hote + ":" + sauvegarde.port + "\n" + c.xml;
                }
            }
        }
        assertEquals(0, ecarts, premier);
    }

    @Test
    void sansAdresseDansLePoolLaReparationSondeLeBouclageEtLesReglagesLeDisent() {
        String xml = "<resources><jdbc-connection-pool name=\"laborex_pool\"><property name=\"databaseName\" value=\"x\">"
                + "</property></jdbc-connection-pool></resources>";
        assertEquals("127.0.0.1:3306", String.join(":", PoolReparation.hotePortDuDomaine(xml)));
        assertTrue(ConfigPayara.lire(xml).poolHote.isEmpty());
    }
}
