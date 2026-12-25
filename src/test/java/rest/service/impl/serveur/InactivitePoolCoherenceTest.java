package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import rest.service.impl.serveur.ApplicationPayara.Commande;
import rest.service.impl.serveur.ReglagesServeur.Niveau;
import rest.service.impl.serveur.ReglagesServeur.Reglage;

/**
 * Tenena, caisse11 (17 au 19/12) : 16 requetes figees 19 s, chacune sur une connexion du pool morte en silence pendant
 * son repos (RAR9000 puis « Aborted connection » cote MariaDB). Payara ferme lui-meme les connexions libres restees
 * inactives plus de idle-timeout-in-seconds : son minuteur passe toutes les idle-timeout secondes, retire celles qui
 * depassent ce delai et en recree de neuves (Resizer.removeIdleAndInvalidResources puis ensureSteadyPool). Une
 * connexion reste donc inactive au plus 2 x idle-timeout.
 * <p>
 * Regles :
 * <ul>
 * <li>lecture : attribut absent ou illisible = 300 s (defaut de Payara) ; 0 = jamais fermee ;</li>
 * <li>conseil : 120 s quand la base est sur une autre machine (au plus 4 min de repos, plus court que les coupures
 * courantes), 300 s (defaut) quand elle est sur cette machine (pas de reseau entre les deux) ;</li>
 * <li>correct si 0 &lt; delai &le; conseil ; 0 ou plus long : a ajuster ;</li>
 * <li>commande : seulement la valeur conseillee, dans la liste fermee ; l'ecran peut l'appliquer ; verification au
 * retour sur la valeur relue.</li>
 * </ul>
 * Cas varies : 3 000 pools tires au hasard (graine fixe).
 */
class InactivitePoolCoherenceTest {

    private static final String CLE = "pool-inactivite";

    private static String domaine(String delai) {
        String attribut = delai == null ? "" : " idle-timeout-in-seconds=\"" + delai + "\"";
        return ConfigPayaraTest.DOMAIN.replace("name=\"laborex_pool\" res-type",
                "name=\"laborex_pool\"" + attribut + " res-type");
    }

    private static List<Reglage> reglages(String xml, boolean mariadbLocale) {
        return ConfigPayara.lire(xml).comparer(Arrays.asList("-Xmx2g"), 3 * ReglagesServeur.GO, !mariadbLocale,
                mariadbLocale, "D:/d", "D:/l");
    }

    private static Reglage inactivite(String xml, boolean mariadbLocale) {
        return reglages(xml, mariadbLocale).stream().filter(x -> x.cle.equals(CLE)).findFirst().orElseThrow();
    }

    @Test
    @DisplayName("Lecture : attribut absent ou illisible = 300 s (defaut de Payara), sinon la valeur de domain.xml")
    void lecture() {
        assertEquals(300, ConfigPayara.lire(domaine(null)).poolInactiviteSecondes);
        assertEquals(300, ConfigPayara.lire(domaine("abc")).poolInactiviteSecondes);
        assertEquals(0, ConfigPayara.lire(domaine("0")).poolInactiviteSecondes);
        assertEquals(900, ConfigPayara.lire(domaine("900")).poolInactiviteSecondes);
    }

    @Test
    @DisplayName("Caisse de Tenena (base sur le serveur, defaut 300 s) : a ajuster, 120 s conseilles, applicable")
    void caisseDeTenena() {
        Reglage r = inactivite(domaine("300"), false);
        assertEquals("PAYARA", r.domaine);
        assertEquals(Niveau.A_AJUSTER, r.niveau);
        assertEquals("300 s", r.actuel);
        assertEquals("120 s", r.conseille);
        assertEquals("asadmin set resources.jdbc-connection-pool.laborex_pool.idle-timeout-in-seconds=120", r.ligne);
        assertTrue(ApplicationPayara.applicable(r));
        assertTrue(r.explication.contains("4 min"), r.explication);
        assertFalse(r.explication.contains("outils\\"), "aucun chemin d'outil absent de la livraison");
        assertTrue(r.explication.contains("10 min"), "duree actuelle au plus 2 x 300 s : " + r.explication);
    }

    @Test
    @DisplayName("Serveur (base sur la meme machine) : 300 s par defaut correct, 0 ou plus long a ajuster")
    void serveur() {
        assertEquals(Niveau.OK, inactivite(domaine(null), true).niveau);
        assertEquals("300 s", inactivite(domaine(null), true).conseille);
        assertEquals(Niveau.A_AJUSTER, inactivite(domaine("900"), true).niveau);
        Reglage jamais = inactivite(domaine("0"), true);
        assertEquals(Niveau.A_AJUSTER, jamais.niveau);
        assertEquals("jamais fermées (0)", jamais.actuel);
        assertTrue(jamais.ligne.endsWith("idle-timeout-in-seconds=300"), jamais.ligne);
    }

    @Test
    @DisplayName("Durees affichees exactes, jamais arrondies vers le bas (contre-verification du 19/12)")
    void durees() {
        assertEquals("2 s", ConfigPayara.duree(2));
        assertEquals("118 s", ConfigPayara.duree(118));
        assertEquals("2 min", ConfigPayara.duree(120));
        assertEquals("2 min 2 s", ConfigPayara.duree(122));
        assertEquals("3 min 58 s", ConfigPayara.duree(238));
        assertEquals("4 min", ConfigPayara.duree(240));
        assertEquals("30 min", ConfigPayara.duree(1800));
        Random h = new Random(1912L);
        for (int i = 0; i < 2000; i++) {
            int s = h.nextInt(100000);
            String d = ConfigPayara.duree(s);
            long relu = d.endsWith(" min") ? Long.parseLong(d.replace(" min", "")) * 60
                    : d.contains(" min ")
                            ? Long.parseLong(d.substring(0, d.indexOf(" min"))) * 60
                                    + Long.parseLong(d.substring(d.indexOf(" min ") + 5, d.length() - 2))
                            : Long.parseLong(d.replace(" s", ""));
            assertEquals(s, relu, d);
        }
        assertTrue(inactivite(domaine("61"), false).explication.contains("2 min 2 s"));
        assertTrue(inactivite(domaine(String.valueOf(Integer.MAX_VALUE)), false).explication.contains("min"),
                "pas de depassement de capacite");
    }

    @Test
    @DisplayName("Liste fermee : seules les valeurs conseillees (120, 300), jamais 0 ni une autre valeur")
    void listeFermee() {
        String p = "resources.jdbc-connection-pool.laborex_pool.idle-timeout-in-seconds=";
        assertTrue(ApplicationPayara.autorisee(Arrays.asList("set", p + "120")));
        assertTrue(ApplicationPayara.autorisee(Arrays.asList("set", p + "300")));
        for (String refuse : new String[] { "0", "1", "60", "1200", "120 ", "120;x", "-1", "" }) {
            assertFalse(ApplicationPayara.autorisee(Arrays.asList("set", p + refuse)), refuse);
        }
    }

    @Test
    @DisplayName("Application puis verification au retour : attendu 120 s, relu 120 s, pris")
    void applicationEtVerification() {
        List<Reglage> avant = reglages(domaine("300"), false);
        List<Commande> c = ApplicationPayara.commandes(avant, Collections.singletonList(CLE));
        assertEquals(1, c.size());
        assertEquals(Arrays.asList("set", "resources.jdbc-connection-pool.laborex_pool.idle-timeout-in-seconds=120"),
                c.get(0).arguments);
        Map<String, String> attendu = ApplicationPayara.attendu(c, avant);
        assertEquals("120 s", attendu.get(CLE));
        List<ApplicationPayara.Verification> v = ApplicationPayara.verifier(attendu, reglages(domaine("120"), false));
        assertTrue(v.get(0).pris);
        assertEquals("120 s", v.get(0).actuel);
        assertFalse(ApplicationPayara.verifier(attendu, reglages(domaine("300"), false)).get(0).pris);
    }

    @Test
    @DisplayName("3 000 pools tires au hasard : niveau, conseil, commande et application suivent les regles")
    void hasard() {
        Random h = new Random(20261219L);
        int ok = 0, aAjuster = 0;
        for (int i = 0; i < 3000; i++) {
            boolean locale = h.nextBoolean();
            int tirage = h.nextInt(10);
            String brut = tirage == 0 ? null : tirage == 1 ? "x" + h.nextInt(9) : tirage == 2 ? "0"
                    : tirage == 3 ? String.valueOf(locale ? 300 : 120) : String.valueOf(1 + h.nextInt(1800));
            int lu = brut == null || brut.startsWith("x") ? 300 : Integer.parseInt(brut);
            int conseil = locale ? 300 : 120;
            String cas = "cas " + i + " delai=" + brut + " locale=" + locale;
            List<Reglage> l = reglages(domaine(brut), locale);
            Reglage r = l.stream().filter(x -> x.cle.equals(CLE)).findFirst().orElseThrow();

            assertEquals(lu, ConfigPayara.lire(domaine(brut)).poolInactiviteSecondes, cas);
            assertEquals(conseil + " s", r.conseille, cas);
            assertEquals(lu == 0 ? "jamais fermées (0)" : lu + " s", r.actuel, cas);
            boolean correct = lu > 0 && lu <= conseil;
            assertEquals(correct ? Niveau.OK : Niveau.A_AJUSTER, r.niveau, cas);
            assertTrue(r.ligne.endsWith(".idle-timeout-in-seconds=" + conseil), cas);
            assertTrue(ApplicationPayara.applicable(r), cas);
            List<Commande> c = ApplicationPayara.commandes(l, Collections.singletonList(CLE));
            assertEquals(correct ? 0 : 1, c.size(), cas);
            assertTrue(ApplicationPayara.ecartes(l, Collections.singletonList(CLE)).isEmpty(), cas);
            if (correct) {
                ok++;
            } else {
                aAjuster++;
            }
        }
        assertTrue(ok > 300 && aAjuster > 300, ok + " / " + aAjuster);
    }
}
