package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import rest.service.SupportEventService;
import rest.service.impl.serveur.CauseArret;
import rest.service.impl.serveur.ServeurVieService;

/**
 * Journaux des postes de capitale, 08/12 (defaut F), retour de Codex (point 1) : le battement relance le demarrage du
 * surveillant tant qu'il n'a pas abouti. Si le demarrage echoue APRES avoir fixe le temoin (ici la cloture de la
 * session tombee en base), le battement ne doit pas reecrire le temoin : sa date passerait dans la JVM courante, et
 * l'essai suivant prendrait l'arret brutal pour un simple redeploiement (arret perdu).
 */
class SupportWatchdogRepriseTest {

    @TempDir
    Path dossier;
    private String racineAvant;

    /** Historique du serveur : la cloture de la session tombee echoue tant que {@code clotureEnPanne} vaut vrai. */
    static final class Vie extends ServeurVieService {
        volatile boolean clotureEnPanne = true;
        volatile RuntimeException demarrerEnPanne;
        final AtomicInteger clotures = new AtomicInteger();
        final AtomicInteger inscriptions = new AtomicInteger();
        /** arret propre de la session courante (pas de la session tombee) : permis a la fin de l'essai */
        volatile long arretPropreDe = -1;
        final AtomicInteger arretsPropres = new AtomicInteger();

        @Override
        public long demarrer(String hote, long pid, String java, long memoireMaxMo, String options) {
            if (demarrerEnPanne != null) {
                throw demarrerEnPanne;
            }
            inscriptions.incrementAndGet();
            return 2L;
        }

        @Override
        public Object[] precedenteEnCours(String hote, long courant) {
            return new Object[] { 1L };
        }

        @Override
        public void cloturerBrutal(long id, CauseArret.Diagnostic d, long indisponibiliteMin) {
            if (clotureEnPanne) {
                throw new IllegalStateException("base indisponible pendant la cloture");
            }
            clotures.incrementAndGet();
        }

        @Override
        public void arretPropre(long id) {
            if (id == arretPropreDe) {
                arretsPropres.incrementAndGet();
                return;
            }
            throw new AssertionError("arret brutal pris pour un redeploiement (session close comme un arret propre)");
        }
    }

    @BeforeEach
    void racine() {
        racineAvant = System.getProperty("com.sun.aas.instanceRoot");
        System.setProperty("com.sun.aas.instanceRoot", dossier.resolve("domainEssai").toString());
    }

    @AfterEach
    void remettre() {
        if (racineAvant == null) {
            System.clearProperty("com.sun.aas.instanceRoot");
        } else {
            System.setProperty("com.sun.aas.instanceRoot", racineAvant);
        }
    }

    private static void poser(Object o, String champ, Object valeur) throws Exception {
        Field f = SupportWatchdog.class.getDeclaredField(champ);
        f.setAccessible(true);
        f.set(o, valeur);
    }

    /*
     * Meme build du 12/12, seconde cause : le temoin simule portait « version=essai ». Maven remplit la version du
     * build (prestige-build.properties) : versions differentes, le crash etait pris pour une mise a jour de Prestige
     * (INFO, pas d'incident). Remis a l'essai, journal Windows vide : memes 3 echecs. Le temoin porte la version en
     * cours.
     */
    static final String TEMOIN = "horodatage=2026-12-07 07:00:00\nversion=" + util.VersionBuild.libelle() + "\n";

    /*
     * Build du 12/12 sur une autre machine : 3 echecs (« arret brutal signale ==> expected <1> but was <0> »). Le
     * surveillant lisait le vrai journal Windows de la machine d'essai : une extinction normale suivie d'un redemarrage
     * depuis le temoin simule (1074, 6006 puis 6005) faisait prendre le crash pour une extinction normale (niveau INFO,
     * pas d'incident). Le poste de developpement passait : son journal portait de vraies coupures de courant (41,
     * 6008), qui masquaient aussi la cause ci-dessus. Remis a l'essai avec ces trois evenements injectes : memes 3
     * echecs. Les essais lisent desormais un journal Windows vide, sans dependre de l'historique de la machine.
     */
    static final java.util.List<rest.service.impl.serveur.CauseArret.EvenementWindows> JOURNAL = java.util.Collections
            .emptyList();

    private static SupportWatchdog surveillant() throws Exception {
        SupportWatchdog w = new SupportWatchdog();
        java.util.function.Function<Path, java.util.List<rest.service.impl.serveur.CauseArret.EvenementWindows>> j = d -> JOURNAL;
        poser(w, "journalWindows", j);
        return w;
    }

    @Test
    void temoinGardeTantQueLeDemarrageNAPasAbouti() throws Exception {
        Path stockage = dossier.resolve("support");
        SupportEventService support = (SupportEventService) Proxy.newProxyInstance(
                SupportEventService.class.getClassLoader(), new Class<?>[] { SupportEventService.class }, (p, m, a) -> {
                    if ("getParameter".equals(m.getName())) {
                        return "SUPPORT_STORAGE_DIR".equals(a[0]) ? stockage.toString() : null;
                    }
                    Class<?> r = m.getReturnType();
                    if (r == boolean.class) {
                        return Boolean.FALSE;
                    }
                    if (r == int.class) {
                        return Integer.valueOf(0);
                    }
                    return r == long.class ? (Object) Long.valueOf(0L) : null;
                });
        Vie vie = new Vie();
        SupportWatchdog w = surveillant();
        poser(w, "supportEventService", support);
        poser(w, "vie", vie);

        /* arret brutal : temoin laisse par la session precedente, ecrit une heure avant le demarrage de la JVM */
        Path temoin = stockage.resolve("watchdog").resolve("heartbeat-domainEssai.flag");
        Files.createDirectories(temoin.getParent());
        String contenu = TEMOIN;
        Files.write(temoin, contenu.getBytes(StandardCharsets.UTF_8));
        long jvm = java.lang.management.ManagementFactory.getRuntimeMXBean().getStartTime();
        FileTime avant = FileTime.fromMillis(jvm - 3_600_000L);
        Files.setLastModifiedTime(temoin, avant);

        w.demarrage();
        assertFalse(w.estDemarre(), "la cloture a echoue : demarrage a refaire");
        for (int i = 0; i < 3; i++) {
            w.battement();
            assertFalse(w.estDemarre());
            assertEquals(contenu, new String(Files.readAllBytes(temoin), StandardCharsets.UTF_8),
                    "battement " + (i + 1) + " : le temoin de la session tombee a ete reecrit avant d'etre traite");
            assertEquals(avant, Files.getLastModifiedTime(temoin),
                    "battement " + (i + 1) + " : date du temoin changee");
        }

        /* la base revient : l'arret brutal est traite une fois, puis le temoin reprend */
        vie.clotureEnPanne = false;
        w.battement();
        assertTrue(w.estDemarre(), "demarrage abouti au retour de la base");
        assertEquals(1, vie.clotures.get(), "arret brutal clos une fois");
        assertFalse(new String(Files.readAllBytes(temoin), StandardCharsets.UTF_8).startsWith("horodatage=2026-12-07"),
                "temoin reecrit apres le demarrage");
        w.battement();
        assertEquals(1, vie.clotures.get(), "pas de second arret brutal");
    }

    /** Support factice : stockage du temoin dans le dossier d'essai ; compte les incidents du serveur ecrits. */
    private static SupportEventService support(Path stockage, AtomicInteger incidents) {
        return (SupportEventService) Proxy.newProxyInstance(SupportEventService.class.getClassLoader(),
                new Class<?>[] { SupportEventService.class }, (p, m, a) -> {
                    if ("getParameter".equals(m.getName())) {
                        return "SUPPORT_STORAGE_DIR".equals(a[0]) ? stockage.toString() : null;
                    }
                    if ("recordServerIncident".equals(m.getName())) {
                        incidents.incrementAndGet();
                        return null;
                    }
                    Class<?> r = m.getReturnType();
                    if (r == boolean.class) {
                        return Boolean.FALSE;
                    }
                    if (r == int.class) {
                        return Integer.valueOf(0);
                    }
                    return r == long.class ? (Object) Long.valueOf(0L) : null;
                });
    }

    private Path temoinTombe(Path stockage, String contenu) throws Exception {
        Path temoin = stockage.resolve("watchdog").resolve("heartbeat-domainEssai.flag");
        Files.createDirectories(temoin.getParent());
        Files.write(temoin, contenu.getBytes(StandardCharsets.UTF_8));
        long jvm = java.lang.management.ManagementFactory.getRuntimeMXBean().getStartTime();
        Files.setLastModifiedTime(temoin, FileTime.fromMillis(jvm - 3_600_000L));
        return temoin;
    }

    /*
     * Essai du 08/12 sur domain10, apres la mise hors transaction : sans base, l'inscription de la session echouait en
     * silence, le demarrage continuait, l'incident « arret brutal » partait vers une base absente (perdu) et le temoin
     * etait reecrit. Tant que la base manque, le demarrage doit s'arreter et reessayer ; une autre erreur d'inscription
     * (pas une coupure) ne doit pas bloquer le surveillant.
     */
    @Test
    void baseInjoignableALInscriptionLeDemarrageAttend() throws Exception {
        RuntimeException[] coupures = {
                new javax.ejb.EJBException(new RuntimeException("Unable to acquire JDBC Connection",
                        new java.net.ConnectException("Connection refused: connect"))),
                new RuntimeException(new java.sql.SQLException("Communications link failure")),
                new RuntimeException("Error in allocating a connection. Cause: Connection could not be allocated") };
        for (RuntimeException coupure : coupures) {
            Path stockage = dossier.resolve("support-" + Math.abs(coupure.hashCode()));
            AtomicInteger incidents = new AtomicInteger();
            Vie vie = new Vie();
            vie.clotureEnPanne = false;
            vie.demarrerEnPanne = coupure;
            SupportWatchdog w = surveillant();
            poser(w, "supportEventService", support(stockage, incidents));
            poser(w, "vie", vie);
            String contenu = TEMOIN;
            Path temoin = temoinTombe(stockage, contenu);
            FileTime avant = Files.getLastModifiedTime(temoin);

            w.demarrage();
            for (int i = 0; i < 3; i++) {
                assertFalse(w.estDemarre(), coupure + " : demarrage abouti sans base");
                assertEquals(0, incidents.get(), coupure + " : incident ecrit vers une base absente (perdu)");
                assertEquals(0, vie.clotures.get(), coupure + " : session close sans base");
                assertEquals(contenu, new String(Files.readAllBytes(temoin), StandardCharsets.UTF_8),
                        coupure + " : temoin reecrit avant le retour de la base");
                assertEquals(avant, Files.getLastModifiedTime(temoin));
                w.battement();
            }
            vie.demarrerEnPanne = null;
            w.battement();
            assertTrue(w.estDemarre(), coupure + " : demarrage au retour de la base");
            assertEquals(1, vie.inscriptions.get(), "session inscrite une fois");
            assertEquals(1, incidents.get(), "arret brutal signale une fois, au retour de la base");
            assertEquals(1, vie.clotures.get(), "session tombee close une fois");
            w.battement();
            assertEquals(1, incidents.get(), "pas de second signalement");
        }
    }

    /*
     * Retour de Codex (08/12, 2e relecture, point 2) : la JVM A tombe ; B demarre sans base et attend ; on redemarre
     * Payara avant le retour de la base (geste courant en caisse). L'arret de B effacait le temoin de A : au demarrage
     * de C, la session de A, encore « en cours » sans temoin, etait close comme un arret propre. Crash perdu. Tant que
     * le demarrage n'a pas abouti, l'arret ne touche pas au temoin.
     */
    @Test
    void arretPendantLAttenteGardeLeTemoinDuCrash() throws Exception {
        Path stockage = dossier.resolve("support-arret-attente");
        AtomicInteger incidents = new AtomicInteger();
        Vie vie = new Vie();
        vie.clotureEnPanne = false;
        String contenu = TEMOIN;
        Path temoin = temoinTombe(stockage, contenu);

        vie.demarrerEnPanne = new RuntimeException(new java.sql.SQLException("Communications link failure"));
        SupportWatchdog b = surveillant();
        poser(b, "supportEventService", support(stockage, incidents));
        poser(b, "vie", vie);
        b.demarrage();
        b.battement();
        assertFalse(b.estDemarre(), "B attend la base");
        b.arret();
        assertTrue(Files.isRegularFile(temoin), "l'arret de B a efface le temoin du crash de A");
        assertEquals(contenu, new String(Files.readAllBytes(temoin), StandardCharsets.UTF_8));

        /* C demarre, la base est revenue : le crash de A est signale une fois, pas pris pour un arret propre */
        vie.demarrerEnPanne = null;
        SupportWatchdog c = surveillant();
        poser(c, "supportEventService", support(stockage, incidents));
        poser(c, "vie", vie);
        c.demarrage();
        assertTrue(c.estDemarre());
        assertEquals(1, incidents.get(), "crash de A signale une fois");
        assertEquals(1, vie.clotures.get(), "session de A close comme un arret brutal");
        /* arret propre de C, demarrage abouti : le temoin est efface (pas de fausse alerte ensuite) */
        vie.arretPropreDe = 2L;
        c.arret();
        assertEquals(1, vie.arretsPropres.get(), "session de C close comme un arret propre");
        assertFalse(Files.exists(temoin), "arret propre apres demarrage : temoin efface");
    }

    /* une erreur d'inscription qui n'est pas une coupure (colonne, contrainte) ne bloque pas le surveillant */
    @Test
    void autreErreurDInscriptionNeBloquePas() throws Exception {
        Path stockage = dossier.resolve("support-autre");
        AtomicInteger incidents = new AtomicInteger();
        Vie vie = new Vie();
        vie.clotureEnPanne = false;
        vie.demarrerEnPanne = new javax.ejb.EJBException(
                new IllegalArgumentException("Data too long for column 'hote'"));
        SupportWatchdog w = surveillant();
        poser(w, "supportEventService", support(stockage, incidents));
        poser(w, "vie", vie);
        temoinTombe(stockage, TEMOIN);
        w.demarrage();
        assertTrue(w.estDemarre(), "demarrage abouti malgre l'historique non enregistre");
        assertEquals(1, incidents.get(), "arret brutal signale");
    }
}
