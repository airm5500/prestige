package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.serveur.ConfigPayara;
import rest.service.impl.serveur.ReglagesServeur;
import rest.service.impl.serveur.ReglagesServeur.Niveau;
import rest.service.impl.serveur.ReglagesServeur.Reglage;

/**
 * Journaux des postes de capitale, 08/12 (defaut H) : cinq postes gardaient le reglage du 30/11 (6 essais de connexion
 * toutes les 10 s, tout le pool jete sur une connexion morte). Payara fait ces essais pendant la requete de la
 * caissiere : une coupure de quelques secondes devenait 2 a 5 min d'ecran fige. L'onglet Reglages le disait (J30-2,
 * 01/12), mais pas le controle du demarrage, le seul qui arrive au journal du support : aucun poste n'a ete prevenu.
 * <p>
 * Regle : le controle du demarrage et l'onglet Reglages donnent le meme verdict sur la reprise du pool ; un pool «
 * ancien conseil » est une anomalie qui nomme les essais et le pool jete.
 */
class PoolReprisePreflightTest {

    private static String domaine(String attributs) {
        return "<domain><resources><jdbc-connection-pool name=\"laborex_pool\" datasource-classname=\"x\""
                + " is-connection-validation-required=\"true\" connection-validation-method=\"custom-validation\""
                + attributs + "><property name=\"serverName\" value=\"192.168.1.81\"></property>"
                + "<property name=\"password\" value=\"secret\"></property>"
                + "<property name=\"connectTimeout\" value=\"5000\"></property>"
                + "<property name=\"socketTimeout\" value=\"600000\"></property>"
                + "<property name=\"tcpKeepAlive\" value=\"true\"></property></jdbc-connection-pool>"
                + "<jdbc-resource pool-name=\"laborex_pool\" jndi-name=\"jdbc/__laborex_pool\"></jdbc-resource>"
                + "</resources><configs><config name=\"server-config\"><thread-pools></thread-pools></config></configs>"
                + "</domain>";
    }

    private static String reprise(Boolean toutJeter, int essais, int intervalle) {
        return (toutJeter == null ? "" : " fail-all-connections=\"" + toutJeter + "\"")
                + (essais < 0 ? "" : " connection-creation-retry-attempts=\"" + essais + "\"")
                + (intervalle < 0 ? "" : " connection-creation-retry-interval-in-seconds=\"" + intervalle + "\"");
    }

    private static SupportPreflight.Controle controle(String xml) {
        return SupportPreflight.evaluerPool(ConfigPayara.lire(xml));
    }

    private static Reglage reglage(String xml, String cle) {
        List<Reglage> l = ConfigPayara.lire(xml).comparer(Arrays.asList("-Xmx2g"), 2 * ReglagesServeur.GO, false, false,
                "D:/d", "D:/l");
        return l.stream().filter(x -> x.cle.equals(cle)).findFirst().orElseThrow(() -> new AssertionError(cle));
    }

    @Test
    void poolDeCapitaleEstUneAnomalieAuDemarrage() {
        /* CAISSE2, 3, 4, 6 et SERVEUR le 08/12 : delais et verification en place, reprise de l'ancien conseil */
        String xml = domaine(reprise(true, 6, 10));
        SupportPreflight.Controle c = controle(xml);
        assertFalse(c.ok, "pool de capitale : " + c.detail);
        String manque = c.detail.substring(c.detail.indexOf("manque : "));
        assertTrue(manque.contains("6 essais toutes les 10 s"), manque);
        assertTrue(manque.contains("tout le pool"), manque);
        assertTrue(c.detail.contains(ConfigPayara.COMMANDE_POOL), c.detail);
        assertFalse(c.detail.contains("secret"), "jamais le mot de passe");
        assertEquals(1, ConfigPayara.lire(xml).manquesPool().size());
    }

    @Test
    void chaqueMauvaisReglageSeulEstNomme() {
        assertFalse(controle(domaine(reprise(true, 0, 10))).ok, "pool jete seul");
        assertFalse(controle(domaine(reprise(false, 1, 10))).ok, "un seul essai");
        assertFalse(controle(domaine(reprise(null, 3, 5))).ok, "essais sans fail-all");
        assertTrue(controle(domaine(reprise(false, 0, 10))).ok, "defaut de Payara");
        assertTrue(controle(domaine("")).ok, "attributs absents : defaut de Payara");
    }

    /** Graine fixe, 4 000 pools : controle du demarrage = onglet Reglages, et rien d'autre ne change. */
    @Test
    void memeVerdictQueLOngletReglages() {
        Random r = new Random(20261208L);
        int ajuster = 0, ok = 0;
        for (int i = 0; i < 4000; i++) {
            Boolean toutJeter = new Boolean[] { null, false, true }[r.nextInt(3)];
            int essais = new int[] { -1, 0, 0, 1, 3, 6 }[r.nextInt(6)];
            int intervalle = new int[] { -1, 1, 5, 10 }[r.nextInt(4)];
            String xml = domaine(reprise(toutJeter, essais, intervalle));
            boolean mauvais = Boolean.TRUE.equals(toutJeter) || essais > 0;
            String cas = "cas " + i + " : " + reprise(toutJeter, essais, intervalle);
            SupportPreflight.Controle c = controle(xml);
            assertEquals(!mauvais, c.ok, cas);
            assertEquals(mauvais, reglage(xml, "pool-reprise").niveau != Niveau.OK, cas);
            assertEquals(mauvais ? 1 : 0, ConfigPayara.lire(xml).manquesPool().size(), cas);
            if (essais > 0) {
                int attendu = (intervalle < 0 ? 10 : intervalle) * essais;
                assertTrue(c.detail.contains("jusqu'a " + attendu + " s de gel"), cas + " / " + c.detail);
            }
            if (mauvais) {
                ajuster++;
            } else {
                ok++;
            }
        }
        assertTrue(ajuster > 1500 && ok > 500, ajuster + "/" + ok);
    }
}
