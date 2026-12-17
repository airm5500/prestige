package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import rest.service.impl.serveur.ApplicationPayara.Commande;
import rest.service.impl.serveur.ReglagesServeur.Niveau;
import rest.service.impl.serveur.ReglagesServeur.Reglage;

class ApplicationPayaraTest {

    private static final String VIDAGES = "D:/prestige/support/dumps",
            LOGS = "D:/payara5/glassfish/domains/domain1/logs";

    private static List<Reglage> reglages() {
        ConfigPayara c = ConfigPayara.lire(ConfigPayaraTest.DOMAIN);
        return c.comparer(Arrays.asList("-Xmx2g"), 3 * ReglagesServeur.GO, true, true, VIDAGES, LOGS);
    }

    private static Reglage r(List<Reglage> l, String cle) {
        return l.stream().filter(x -> x.cle.equals(cle)).findFirst().orElseThrow();
    }

    @Test
    void commandesDesReglagesAAjusterSeulement() {
        List<Commande> l = ApplicationPayara.commandes(reglages(), null);
        assertTrue(l.stream().anyMatch(c -> c.arguments.equals(Arrays.asList("set",
                "configs.config.server-config.thread-pools.thread-pool.http-thread-pool.max-thread-pool-size=100"))));
        assertTrue(l.stream().anyMatch(c -> c.arguments.equals(Arrays.asList("create-jvm-options", "-Xmx3g"))));
        assertTrue(l.stream().anyMatch(c -> c.arguments.equals(Arrays.asList("delete-jvm-options", "-Xmx2g"))));
        assertTrue(l.stream().anyMatch(c -> c.arguments
                .equals(Arrays.asList("create-jvm-options", "-XX\\:HeapDumpPath=D\\:/prestige/support/dumps"))));
        assertTrue(l.stream().anyMatch(c -> c.arguments.equals(Arrays.asList("set",
                "resources.jdbc-connection-pool.laborex_pool.property.url=jdbc:mariadb://127.0.0.1:3306/capitale?useUnicode=true&characterEncoding=UTF-8"))),
                "adresse de la base : 127.0.0.1, guillemets retires");
        for (Commande c : l) {
            assertTrue(ApplicationPayara.autorisee(c.arguments), c.arguments.toString());
        }
    }

    @Test
    void choixDesReglages() {
        List<Commande> l = ApplicationPayara.commandes(reglages(),
                new HashSet<>(Arrays.asList("http-thread-pool", "surveillance", "rm -rf")));
        assertEquals(3, l.size(), "fils HTTP + deux niveaux de surveillance");
        assertTrue(l.stream().allMatch(c -> c.cle.equals("http-thread-pool") || c.cle.equals("surveillance")));
    }

    @Test
    void reglageCorrectIgnore() {
        List<Reglage> l = reglages();
        r(l, "http-thread-pool").niveau = Niveau.OK;
        assertTrue(ApplicationPayara.commandes(l, null).stream().noneMatch(c -> c.cle.equals("http-thread-pool")));
    }

    @Test
    void listeFermeeJamaisDeCommandeLibre() {
        assertFalse(ApplicationPayara.autorisee(Arrays.asList("deploy", "x.war")));
        assertFalse(ApplicationPayara.autorisee(Arrays.asList("set", "configs.config.server-config.foo=1")));
        assertFalse(ApplicationPayara.autorisee(Arrays.asList("set",
                "configs.config.server-config.thread-pools.thread-pool.http-thread-pool.max-thread-pool-size=100 & del")));
        assertFalse(ApplicationPayara.autorisee(Arrays.asList("set",
                "resources.jdbc-connection-pool.laborex_pool.property.url=jdbc:mariadb://<IP_DU_SERVEUR>:3306/x")));
        assertFalse(ApplicationPayara.autorisee(Arrays.asList("set",
                "resources.jdbc-connection-pool.laborex_pool.property.url=jdbc:mariadb://127.0.0.1/x?a=%PATH%")));
        assertFalse(ApplicationPayara.autorisee(Arrays.asList("create-jvm-options", "-Dpassword=x")));
        assertFalse(ApplicationPayara.autorisee(Arrays.asList("create-jvm-options", "-Xmx3g", "-Xms3g")));
        assertFalse(ApplicationPayara
                .autorisee(Arrays.asList("set", "resources.jdbc-connection-pool.laborex_pool.password=x")));
        /* une ligne de reglage alteree n'est pas executee */
        List<Reglage> l = reglages();
        r(l, "pool-fuite").ligne = "asadmin set resources.jdbc-connection-pool.laborex_pool.connection-leak-timeout-in-seconds=300\n"
                + "asadmin stop-domain domain1";
        List<Commande> c = ApplicationPayara.commandes(l, Collections.singleton("pool-fuite"));
        assertTrue(c.isEmpty(), "reglage entier ecarte si une de ses lignes n'est pas autorisee");
    }

    @Test
    void domaineEtPortAdmin() {
        ApplicationPayara.Domaine d = ApplicationPayara.domaine("D:\\payara5\\payara5\\glassfish\\domains\\domain2",
                "<config name=\"server-config\"><network-config><network-listeners>"
                        + "<network-listener protocol=\"admin-listener\" port=\"9048\" name=\"admin-listener\" thread-pool=\"admin-thread-pool\"></network-listener>"
                        + "</network-listeners></network-config></config>");
        assertEquals("domain2", d.nom);
        assertEquals("D:/payara5/payara5/glassfish/domains", d.dossierDomaines);
        assertEquals(9048, d.portAdmin);
        assertEquals(4848, ApplicationPayara.domaine("C:/p/domains/domain1", "").portAdmin, "defaut");
    }

    @Test
    void scriptDetache() {
        ApplicationPayara.Domaine d = ApplicationPayara.domaine("D:/payara5/glassfish/domains/domain2", "");
        List<Commande> l = ApplicationPayara.commandes(reglages(), Collections.singleton("http-thread-pool"));
        String s = ApplicationPayara.script(l, d, "D:/payara5/glassfish/bin/asadmin.bat",
                "D:/prestige/support/payara-1.log");
        assertTrue(s.startsWith("@echo off\r\n"), s);
        assertTrue(s.contains("call \"D:/payara5/glassfish/bin/asadmin.bat\" --interactive=false --port 4848 set "
                + "configs.config.server-config.thread-pools.thread-pool.http-thread-pool.max-thread-pool-size=100"
                + " >> \"D:/prestige/support/payara-1.log\" 2>&1\r\n"), s);
        assertTrue(s.contains("restart-domain --domaindir \"D:/payara5/glassfish/domains\" domain2"),
                "le domaine en cours, pas domain1");
        assertFalse(s.contains("domain1"));
        assertTrue(s.contains("echo FIN"), "fin de script reperable dans le journal");
    }

    @Test
    void motDePasseOuDroitManquant() {
        assertTrue(ApplicationPayara.motDePasseDemande("Authentication failed for user: admin"));
        assertTrue(ApplicationPayara.motDePasseDemande("Enter admin password for user \"admin\">"));
        assertTrue(ApplicationPayara.motDePasseDemande("Remote server requires a password"));
        assertFalse(ApplicationPayara.motDePasseDemande(
                "configs.config.server-config.thread-pools.thread-pool.http-thread-pool.max-thread-pool-size=5\nCommand get executed successfully."));
    }

    @Test
    void verificationAuRetour() {
        Map<String, String> attendu = ApplicationPayara.attendu(ApplicationPayara.commandes(reglages(), null),
                reglages());
        assertEquals("100", attendu.get("http-thread-pool"));
        List<Reglage> apres = reglages();
        r(apres, "http-thread-pool").niveau = Niveau.OK;
        r(apres, "http-thread-pool").actuel = "100";
        List<ApplicationPayara.Verification> v = ApplicationPayara.verifier(attendu, apres);
        ApplicationPayara.Verification fils = v.stream().filter(x -> x.cle.equals("http-thread-pool")).findFirst()
                .get();
        assertTrue(fils.pris);
        assertEquals("100", fils.actuel);
        assertFalse(v.stream().filter(x -> x.cle.equals("pool-fuite")).findFirst().get().pris);
        assertNull(ApplicationPayara.verifier(attendu, Collections.emptyList()).stream().filter(x -> x.pris).findFirst()
                .orElse(null), "Payara illisible : rien de pris");
    }

    @Test
    void retourDuLancementParPowershell() {
        /* sortie reelle (poste local, 30/10) : flux de progression CLIXML mele a la valeur de retour */
        String clixml = "#< CLIXML\r\n" + ApplicationPayara.MARQUE_LANCEMENT + "0\r\n"
                + "<Objs Version=\"1.1.0.1\" xmlns=\"http://schemas.microsoft.com/powershell/2004/04\"><Obj S=\"progress\" RefId=\"0\">"
                + "<TN RefId=\"0\"><T>System.Management.Automation.PSCustomObject</T></TN></Obj></Objs>\r\n";
        assertTrue(ApplicationPayara.lance(0, clixml));
        assertTrue(ApplicationPayara.lance(0, ApplicationPayara.MARQUE_LANCEMENT + "0\r\n"));
        assertFalse(ApplicationPayara.lance(0, ApplicationPayara.MARQUE_LANCEMENT + "2\r\n"), "acces refuse (WMI)");
        assertFalse(ApplicationPayara.lance(1, ApplicationPayara.MARQUE_LANCEMENT + "0\r\n"));
        assertFalse(ApplicationPayara.lance(0, "0\r\n"), "sans la marque : rien de sur");
        assertFalse(ApplicationPayara.lance(0, null));
    }

    /* Tenena, 17/12 : poste de caisse, base sur le serveur (nom d'ordinateur), pool sans delais */
    private static List<Reglage> reglagesCaisse(String domaine) {
        return ConfigPayara.lire(domaine).comparer(Arrays.asList("-Xmx512m"), 3 * ReglagesServeur.GO, false, false,
                VIDAGES, LOGS);
    }

    private static String avecDelais(String connexion, String lecture, String maintien) {
        return ConfigPayaraTest.DOMAIN.replace("</jdbc-connection-pool>",
                "<property name=\"connectTimeout\" value=\"" + connexion + "\"></property>"
                        + "<property name=\"socketTimeout\" value=\"" + lecture + "\"></property>"
                        + "<property name=\"tcpKeepAlive\" value=\"" + maintien
                        + "\"></property></jdbc-connection-pool>");
    }

    @Test
    void delaisDuPoolAppliquesParPrestige() {
        List<Reglage> l = reglagesCaisse(ConfigPayaraTest.DOMAIN);
        Reglage d = r(l, "pool-delais");
        assertEquals(Niveau.A_AJUSTER, d.niveau, d.actuel);
        assertTrue(ApplicationPayara.applicable(d), "conseille et applicable : " + d.ligne);
        List<Commande> c = ApplicationPayara.commandes(l, Collections.singleton("pool-delais"));
        assertEquals(Arrays.asList(
                Arrays.asList("set", "resources.jdbc-connection-pool.laborex_pool.property.connectTimeout=5000"),
                Arrays.asList("set", "resources.jdbc-connection-pool.laborex_pool.property.socketTimeout=600000"),
                Arrays.asList("set", "resources.jdbc-connection-pool.laborex_pool.property.tcpKeepAlive=true")),
                c.stream().map(x -> x.arguments).collect(Collectors.toList()));
        assertTrue(ApplicationPayara.commandes(l, null).stream().anyMatch(x -> x.cle.equals("pool-delais")),
                "« Appliquer et redémarrer Payara » (tous les réglages) le comprend aussi");
        Map<String, String> attendu = ApplicationPayara.attendu(c, l);
        assertEquals("connexion 5000 ms, lecture 600000 ms, tcpKeepAlive oui", attendu.get("pool-delais"));
        /* au retour : domain.xml relu avec les proprietes posees par asadmin */
        ApplicationPayara.Verification v = ApplicationPayara
                .verifier(attendu, reglagesCaisse(avecDelais("5000", "600000", "true"))).get(0);
        assertTrue(v.pris, v.actuel);
        assertFalse(ApplicationPayara.verifier(attendu, reglagesCaisse(avecDelais("5000", "0", "true"))).get(0).pris,
                "lecture absente : non pris");
        assertFalse(
                ApplicationPayara.verifier(attendu, reglagesCaisse(avecDelais("5000", "600000", "false"))).get(0).pris,
                "tcpKeepAlive non : non pris");
    }

    @Test
    void delaisDuPoolListeFermee() {
        String pool = "resources.jdbc-connection-pool.laborex_pool.property.";
        assertTrue(ApplicationPayara.autorisee(Arrays.asList("set", pool + "connectTimeout=5000")));
        assertTrue(ApplicationPayara.autorisee(Arrays.asList("set", pool + "socketTimeout=600000")));
        assertTrue(ApplicationPayara.autorisee(Arrays.asList("set", pool + "tcpKeepAlive=true")));
        /* contre-verification du 17/12 : seules les valeurs conseillees ; 0 retirerait le delai */
        for (String refuse : Arrays.asList("tcpKeepAlive=false", "connectTimeout=0", "socketTimeout=0",
                "socketTimeout=59999", "socketTimeout=60000", "connectTimeout=999999", "socketTimeout=99999999",
                "connectTimeout=05000", "socketTimeout=600000\n", "connectTimeout=5000 ", "connectTimeout=\"5000\"",
                "connectTimeout=5000^&calc", "connectTimeout=-1", "connectTimeout=abc", "connectTimeout=",
                "socketTimeout=600000 & del x", "socketTimeout=123456789", "connectTimeout=1234567", "tcpKeepAlive=oui",
                "tcpKeepAlive=true&x", "password=x", "user=root", "serverName=autre", "url=jdbc:mariadb://10.0.0.9/x",
                "TCPKEEPALIVE=true")) {
            assertFalse(ApplicationPayara.autorisee(Arrays.asList("set", pool + refuse)), refuse);
        }
        for (String nomPool : Arrays.asList("laborex pool", "laborex_pool&del", "laborex.pool", "")) {
            assertFalse(ApplicationPayara.autorisee(Arrays.asList("set",
                    "resources.jdbc-connection-pool." + nomPool + ".property.connectTimeout=5000")), nomPool);
        }
    }

    @Test
    void reglageInapplicableNommeJamaisEcarteEnSilence() {
        /* base sur un nom d'ordinateur : l'adresse demande l'IP du serveur, que Prestige ne connait pas */
        List<Reglage> l = reglagesCaisse(ConfigPayaraTest.DOMAIN);
        Reglage adresse = r(l, "pool-adresse");
        assertEquals(Niveau.A_AJUSTER, adresse.niveau);
        assertFalse(ApplicationPayara.applicable(adresse), adresse.ligne);
        assertEquals(Collections.singletonList(adresse.libelle), ApplicationPayara.ecartes(l, null));
        assertTrue(ApplicationPayara.ecartes(l, Collections.singleton("pool-delais")).isEmpty());
        assertTrue(ApplicationPayara.commandes(l, null).stream().noneMatch(x -> x.cle.equals("pool-adresse")));
    }

    /**
     * Coherence : sur 5 000 tirages (graine fixe) de niveaux, de choix et de lignes alterees, chaque reglage de Payara
     * choisi et a ajuster est soit lance (toutes ses lignes, autorisees), soit nomme a la main, jamais les deux ni
     * aucun ; « applicable » (bouton et nombre de l'ecran) = lance ; les valeurs attendues = les reglages lances.
     */
    @Test
    void chaqueReglageLanceOuNommeJamaisPerdu() {
        Random alea = new Random(1712);
        String[] domaines = { ConfigPayaraTest.DOMAIN, avecDelais("5000", "0", "false"),
                avecDelais("0", "600000", "true"), avecDelais("5000", "600000", "true") };
        Niveau[] niveaux = Niveau.values();
        for (int cas = 0; cas < 5000; cas++) {
            List<Reglage> l = alea.nextBoolean() ? reglagesCaisse(domaines[alea.nextInt(domaines.length)]) : reglages();
            for (Reglage x : l) {
                if (alea.nextInt(4) == 0) {
                    x.niveau = niveaux[alea.nextInt(niveaux.length)];
                }
                if (x.ligne != null && !x.ligne.isEmpty() && alea.nextInt(10) == 0) {
                    x.ligne = x.ligne + "\nasadmin " + (alea.nextBoolean() ? "stop-domain domain1" : "set x=1");
                }
            }
            Set<String> choix = null;
            if (alea.nextBoolean()) {
                choix = l.stream().filter(x -> alea.nextBoolean()).map(x -> x.cle).collect(Collectors.toSet());
            }
            final Set<String> ch = choix;
            List<Commande> c = ApplicationPayara.commandes(l, ch);
            Set<String> lances = c.stream().map(x -> x.cle).collect(Collectors.toSet());
            Set<String> nommes = new java.util.HashSet<>(ApplicationPayara.ecartes(l, ch));
            for (Reglage x : l) {
                boolean concerne = "PAYARA".equals(x.domaine) && x.niveau != Niveau.OK
                        && (ch == null || ch.contains(x.cle));
                boolean lance = lances.contains(x.cle), nomme = nommes.contains(x.libelle);
                String ctx = "cas " + cas + " " + x.cle;
                assertEquals(concerne, lance || nomme, ctx + " : choisi et a ajuster = lance ou nomme");
                assertFalse(lance && nomme, ctx + " : jamais les deux");
                if (concerne) {
                    assertEquals(ApplicationPayara.applicable(x), lance, ctx + " : applicable = lance");
                }
                if (lance) {
                    assertEquals(x.ligne.split("\n").length, c.stream().filter(k -> k.cle.equals(x.cle)).count(),
                            ctx + " : toutes ses lignes");
                }
            }
            c.forEach(k -> assertTrue(ApplicationPayara.autorisee(k.arguments), k.arguments.toString()));
            assertEquals(lances, ApplicationPayara.attendu(c, l).keySet(), "cas " + cas + " : attendu = lances");
        }
    }
}
