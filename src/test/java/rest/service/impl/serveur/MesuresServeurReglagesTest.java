package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.serveur.ReglagesServeur.Niveau;
import rest.service.impl.serveur.ReglagesServeur.Reglage;

/**
 * Etape C du plan des sondes (16/12), reglages conseilles :
 * <ul>
 * <li>C2 : seuil des requetes lentes de MariaDB a 1 s (a 2 s, la cloture de 6,5 s de capitale restait sans requete
 * designee) ; skip-name-resolve conseille, jamais applique par l'ecran (les comptes doivent etre donnes par adresse)
 * ;</li>
 * <li>C4 : Full GC horaire sans arret (-XX:+ExplicitGCInvokesConcurrent, ou -XX:+DisableExplicitGC deja pose) ;
 * server.log en fichiers d'au moins 10 Mo, 20 fichiers gardes au moins (0 = sans limite) ;</li>
 * <li>les nouvelles commandes passent la liste fermee d'ApplicationPayara, et elles seules.</li>
 * </ul>
 */
class MesuresServeurReglagesTest {

    private static final long GO = ReglagesServeur.GO;

    private static Reglage r(List<Reglage> l, String cle) {
        return l.stream().filter(x -> x.cle.equals(cle)).findFirst().orElse(null);
    }

    private static Map<String, String> variables(String seuil, String resolution) {
        Map<String, String> v = new HashMap<>();
        v.put("slow_query_log", "ON");
        v.put("long_query_time", seuil);
        if (resolution != null) {
            v.put("skip_name_resolve", resolution);
        }
        return v;
    }

    @Test
    void seuilDesRequetesLentesDeMariadbAUneSeconde() {
        List<Reglage> l = ReglagesServeur.comparer(16 * GO, 8, 3 * GO, variables("2.000000", "OFF"), 4, 50);
        assertEquals(Niveau.A_AJUSTER, r(l, "long_query_time").niveau, "2 s : a baisser");
        assertEquals("long_query_time=1", r(l, "long_query_time").ligne);
        l = ReglagesServeur.comparer(16 * GO, 8, 3 * GO, variables("1.000000", "ON"), 4, 50);
        assertEquals(Niveau.OK, r(l, "long_query_time").niveau);
        assertEquals(Niveau.OK, r(l, "skip_name_resolve").niveau);
    }

    @Test
    void skipNameResolveConseilleMaisJamaisApplique() {
        Map<String, String> v = variables("1.000000", "OFF");
        List<Reglage> l = ReglagesServeur.comparer(16 * GO, 8, 3 * GO, v, 4, 50);
        Reglage s = r(l, "skip_name_resolve");
        assertEquals(Niveau.A_AJUSTER, s.niveau);
        assertEquals("skip-name-resolve=1", s.ligne);
        assertTrue(s.explication.contains("10-mesures-mariadb.ps1"));
        assertFalse(ApplicationMariadb.connu("skip_name_resolve"), "hors de la liste appliquee par l'ecran");
        assertTrue(ApplicationMariadb.preparer(l, v, null).stream().noneMatch(a -> a.cle.contains("resolve")));
        /* variable absente (version qui ne la donne pas) : aucun conseil plutot qu'un faux « a ajuster » */
        assertEquals(null,
                r(ReglagesServeur.comparer(16 * GO, 8, 3 * GO, variables("1", null), 4, 50), "skip_name_resolve"));
    }

    private static ConfigPayara payara(String journal) {
        ConfigPayara c = ConfigPayara
                .lire("<domain><configs><config name=\"server-config\"></config></configs></domain>");
        return journal == null ? c : c.lireJournal(journal);
    }

    @Test
    void ramasseMiettesExpliciteSansArret() {
        List<Reglage> l = payara(null).comparer(Arrays.asList("-Xmx3g"), 3 * GO, true, true, "D:/d", "D:/l");
        Reglage g = r(l, "gc-explicite");
        assertEquals(Niveau.A_AJUSTER, g.niveau);
        assertEquals("asadmin create-jvm-options -XX\\:+ExplicitGCInvokesConcurrent", g.ligne);
        assertTrue(ApplicationPayara.autorisee(ApplicationPayara.decouper(g.ligne)), g.ligne);
        for (String deja : new String[] { "-XX:+ExplicitGCInvokesConcurrent", "-XX:+DisableExplicitGC" }) {
            Reglage ok = r(payara(null).comparer(Arrays.asList("-Xmx3g", deja), 3 * GO, false, false, "D:/d", "D:/l"),
                    "gc-explicite");
            assertEquals(Niveau.OK, ok.niveau, deja);
            assertEquals("", ok.ligne, deja);
        }
    }

    @Test
    void rotationDuJournalSurDesConfigurationsTireesAuHasard() {
        Random h = new Random(20261216L);
        long[] tailles = { 0, 1_000_000, 2_000_000, 10L * 1024 * 1024 - 1, 10L * 1024 * 1024, 20L * 1024 * 1024,
                50_000_000 };
        int[] historiques = { 0, 1, 5, 19, 20, 30, 200 };
        for (int i = 0; i < 5000; i++) {
            long t = h.nextInt(4) == 0 ? h.nextInt(100_000_000) : tailles[h.nextInt(tailles.length)];
            int n = h.nextInt(4) == 0 ? h.nextInt(300) : historiques[h.nextInt(historiques.length)];
            String props = "# journal\r\nhandlers=x\r\n" + ConfigPayara.CLE_ROTATION + "=" + t + "\r\n"
                    + ConfigPayara.CLE_HISTORIQUE + " = " + n + "\n";
            ConfigPayara c = payara(props);
            assertEquals(t, c.rotationOctets);
            assertEquals(n, c.historiqueFichiers);
            Reglage j = r(c.comparer(Arrays.asList("-Xmx3g"), 3 * GO, h.nextBoolean(), h.nextBoolean(), "D:/d", "D:/l"),
                    "journal-rotation");
            boolean ok = t >= ConfigPayara.ROTATION_MIN && (n == 0 || n >= ConfigPayara.HISTORIQUE_MIN);
            assertEquals(ok ? Niveau.OK : Niveau.A_AJUSTER, j.niveau, t + " / " + n);
            if (ok) {
                assertEquals("", j.ligne);
                continue;
            }
            List<String> a = ApplicationPayara.decouper(j.ligne);
            assertTrue(ApplicationPayara.autorisee(a), j.ligne);
            assertTrue(j.ligne.contains(ConfigPayara.CLE_ROTATION + "=" + ConfigPayara.ROTATION_CONSEILLEE));
            /*
             * historique : releve seulement s'il est limite a moins de 20 fichiers, jamais limite s'il ne l'etait pas
             */
            assertEquals(n > 0 && n < ConfigPayara.HISTORIQUE_MIN, j.ligne.contains(ConfigPayara.CLE_HISTORIQUE),
                    j.ligne);
        }
        /* fichier absent ou illisible : aucun conseil invente */
        assertEquals(null, r(payara(null).comparer(Arrays.asList("-Xmx3g"), 3 * GO, true, true, "D:/d", "D:/l"),
                "journal-rotation"));
        assertEquals(-1, payara("rotationLimitInBytes=abc").rotationOctets);
    }

    @Test
    void listeFermeeDesCommandesDuJournalEtDuRamasseMiettes() {
        List<String> admises = Arrays.asList("asadmin set-log-attributes " + ConfigPayara.CLE_ROTATION + "=20971520",
                "asadmin set-log-attributes " + ConfigPayara.CLE_ROTATION + "=20971520:" + ConfigPayara.CLE_HISTORIQUE
                        + "=30",
                "asadmin create-jvm-options -XX\\:+ExplicitGCInvokesConcurrent",
                "asadmin delete-jvm-options -XX\\:+ExplicitGCInvokesConcurrent");
        List<String> refusees = new ArrayList<>(
                Arrays.asList("asadmin set-log-attributes " + ConfigPayara.CLE_ROTATION + "=20971520 & del C:\\x",
                        "asadmin set-log-attributes com.sun.enterprise.server.logging.GFFileHandler.file=C:/x.log",
                        "asadmin set-log-attributes " + ConfigPayara.CLE_ROTATION + "=1",
                        "asadmin set-log-attributes " + ConfigPayara.CLE_HISTORIQUE + "=30",
                        "asadmin create-jvm-options -XX\\:+ExplicitGCInvokesConcurrent -Xmx1g",
                        "asadmin create-jvm-options -XX\\:OnError=cmd", "asadmin set-log-levels javax.enterprise=OFF"));
        for (String c : admises) {
            assertTrue(ApplicationPayara.autorisee(ApplicationPayara.decouper(c)), c);
        }
        for (String c : refusees) {
            assertFalse(ApplicationPayara.autorisee(ApplicationPayara.decouper(c)), c);
        }
    }
}
