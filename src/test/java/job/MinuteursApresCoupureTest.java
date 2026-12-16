package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import javax.ejb.Schedule;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionManagement;
import javax.ejb.TransactionManagementType;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/**
 * Suite du defaut F des postes de capitale (08/12). Essai sur domain10 (Payara 5.2022.5) : un battement @Schedule dont
 * la transaction du conteneur est marquee en echec (service REQUIRED en echec, ou EntityManager du battement sans
 * connexion) est rejoue une fois, puis plus jamais declenche jusqu'au redemarrage ; NOT_SUPPORTED sur la methode et la
 * classe n'a pas suffi. Le surveillant (SupportWatchdog) a ete corrige ; essai du 09/12
 * (test-minuteurs-apres-coupure-0912.js) : la veille de l'horloge et les autres planificateurs mouraient de la meme
 * facon.
 *
 * Regles verifiees ici, bean par bean :
 * <ul>
 * <li>tout bean qui porte un @Schedule gere ses transactions (BEAN) : le conteneur n'en ouvre aucune au battement,
 * chaque appel a un service ouvre la sienne, un echec n'atteint plus le minuteur ;</li>
 * <li>aucune exception ne sort d'un battement, meme quand tous ses services manquent (une exception qui sort fait
 * echouer le battement de la meme facon) ;</li>
 * <li>un service qui ecrit par son propre EntityManager pendant le battement (veille de l'horloge, ventes en saisie,
 * paiements mobile, calendrier, surveillance des jobs) garde ses transactions : son battement est porte par un petit
 * minuteur a part, en gestion par le bean, qui l'appelle par le conteneur (meme transaction qu'avant, meme
 * horaire).</li>
 * </ul>
 */
class MinuteursApresCoupureTest {

    /**
     * Tous les beans qui portent un @Schedule : un nouveau bean doit etre ajoute ici (verifie par la lecture des
     * sources).
     */
    static final List<Class<?>> PLANIFICATEURS = Arrays.asList(filter.BlocageWatchdog.class, AbcReclassScheduler.class,
            CampagneScheduler.class, InteractionsMayiteScheduler.class, JournalPurgeScheduler.class,
            MobileClientRefPurgeScheduler.class, NotificationScheduler.class, PaysOfficineBootstrap.class,
            PharmaMlVidageScheduler.class, PilotageAgregatScheduler.class, PointagePhotoPurgeScheduler.class,
            PoolReparation.class, PrevisionCommandeScheduler.class, RafraichissementExtranetsScheduler.class,
            RappelHabitudeScheduler.class, RappelRenouvellementScheduler.class, SauvegardeScheduler.class,
            StockDailyScheduler.class, StockSnapshotBackfillScheduler.class, StockSnapshotPurgeScheduler.class,
            SupportCoherenceScheduler.class, SupportDatabaseMonitor.class, SupportPoolMonitor.class,
            SupportPurgeScheduler.class, SupportResourceMonitor.class, SupportWatchdog.class,
            ValorisationPdfScheduler.class, VenteAttenteExpiration.class, MinuteurVeilleHorloge.class,
            MinuteurVeilleVentesSaisie.class, MinuteurExpirationPaiementsMobile.class, MinuteurCalendrier.class,
            MinuteurSurveillanceJobs.class, GardeMachine.class);

    /**
     * Services qui ecrivent par leur EntityManager pendant le battement : plus de @Schedule chez eux (le conteneur leur
     * ouvrirait une transaction au battement), un minuteur a part, avec le meme horaire qu'avant le 09/12.
     */
    static final Map<String, String[]> DEPORTES = new LinkedHashMap<>();
    static {
        DEPORTES.put("rest.service.impl.HorlogeVeille",
                new String[] { "MinuteurVeilleHorloge", "veiller", "s=0 m=* h=* jm=* j=*" });
        DEPORTES.put("rest.service.impl.VenteSaisieService",
                new String[] { "MinuteurVeilleVentesSaisie", "veiller", "s=30 m=* h=* jm=* j=*" });
        DEPORTES.put("rest.service.paiements.PaiementsMobileService",
                new String[] { "MinuteurExpirationPaiementsMobile", "expirer", "s=0 m=* h=* jm=* j=*" });
        DEPORTES.put("job.JobCalendar", new String[] { "MinuteurCalendrier", "execute", "s=0 m=0 h=0 jm=* j=*" });
        DEPORTES.put("job.SupportJobMonitor",
                new String[] { "MinuteurSurveillanceJobs", "verifier", "s=0 m=10 h=* jm=* j=*" });
    }

    /** Surveillant : corrige et verifie a part le 08/12 ; son battement ecrit un temoin sur le disque. */
    private static final List<Class<?>> SANS_APPEL_A_VIDE = Arrays.asList(SupportWatchdog.class);

    private static List<Method> battements(Class<?> c) {
        List<Method> l = new ArrayList<>();
        for (Method m : c.getDeclaredMethods()) {
            if (m.getAnnotation(Schedule.class) != null || m.getAnnotation(javax.ejb.Schedules.class) != null) {
                l.add(m);
            }
        }
        return l;
    }

    private static String horaire(Schedule s) {
        return "s=" + s.second() + " m=" + s.minute() + " h=" + s.hour() + " jm=" + s.dayOfMonth() + " j="
                + s.dayOfWeek();
    }

    @TestFactory
    Stream<DynamicTest> chaquePlanificateurSansTransactionDuConteneur() {
        return PLANIFICATEURS.stream().map(c -> DynamicTest.dynamicTest(c.getSimpleName(), () -> {
            assertFalse(battements(c).isEmpty(), c.getName() + " : aucun @Schedule");
            TransactionManagement tm = c.getAnnotation(TransactionManagement.class);
            assertNotNull(tm, c.getName()
                    + " : transactions gerees par le bean attendues, sinon le conteneur ouvre une transaction au battement");
            assertEquals(TransactionManagementType.BEAN, tm.value(), c.getName());
            /*
             * un attribut de transaction n'a pas de sens en gestion par le bean : il ne doit pas laisser croire le
             * contraire
             */
            assertNull(c.getAnnotation(TransactionAttribute.class), c.getName() + " (classe)");
            for (Method m : c.getDeclaredMethods()) {
                assertNull(m.getAnnotation(TransactionAttribute.class), c.getName() + "." + m.getName());
            }
            for (Method m : battements(c)) {
                List<Schedule> l = new ArrayList<>();
                if (m.getAnnotation(Schedule.class) != null) {
                    l.add(m.getAnnotation(Schedule.class));
                }
                if (m.getAnnotation(javax.ejb.Schedules.class) != null) {
                    l.addAll(Arrays.asList(m.getAnnotation(javax.ejb.Schedules.class).value()));
                }
                for (Schedule sc : l) {
                    assertFalse(sc.persistent(), c.getName() + "." + m.getName());
                }
            }
        }));
    }

    /** Tous les services absents (null) : le battement echoue a l'interieur, rien ne doit en sortir. */
    @TestFactory
    Stream<DynamicTest> aucunBattementNeLaisseSortirUneException() {
        return PLANIFICATEURS.stream().filter(c -> !SANS_APPEL_A_VIDE.contains(c)).flatMap(c -> battements(c).stream()
                .map(m -> DynamicTest.dynamicTest(c.getSimpleName() + "." + m.getName(), () -> {
                    Object bean = c.getDeclaredConstructor().newInstance();
                    m.setAccessible(true);
                    try {
                        m.invoke(bean);
                    } catch (InvocationTargetException e) {
                        fail(c.getSimpleName() + "." + m.getName() + " laisse sortir " + e.getCause(), e.getCause());
                    }
                })));
    }

    @TestFactory
    Stream<DynamicTest> servicesQuiEcriventSansScheduleEtMinuteurAPart() {
        return DEPORTES.entrySet().stream().map(e -> DynamicTest.dynamicTest(e.getKey(), () -> {
            Class<?> service = Class.forName(e.getKey());
            assertTrue(battements(service).isEmpty(),
                    e.getKey() + " ne porte plus de @Schedule (il garde ses transactions du conteneur)");
            Class<?> minuteur = Class.forName("job." + e.getValue()[0]);
            List<Method> b = battements(minuteur);
            assertEquals(1, b.size(), minuteur.getName());
            assertEquals(e.getValue()[2], horaire(b.get(0).getAnnotation(Schedule.class)),
                    minuteur.getName() + " : meme horaire qu'avant");
            assertNotNull(service.getMethod(e.getValue()[1]), "methode appelee par le minuteur");
        }));
    }

    /** Compteur propre a un minuteur ; peut faire echouer son service. */
    private static final class Service {
        final AtomicInteger appels = new AtomicInteger();
        RuntimeException echec;

        void appel() {
            appels.incrementAndGet();
            if (echec != null) {
                throw echec;
            }
        }
    }

    /**
     * Chaque minuteur appelle son service, une fois par battement ; un service en echec (transaction annulee, base
     * injoignable, erreur quelconque) ne fait pas echouer le battement, et le battement suivant l'appelle de nouveau.
     */
    @Test
    void minuteursAppellentLeServiceEtAvalentSonEchec() throws Exception {
        Map<String, Service> services = new LinkedHashMap<>();
        Map<String, Runnable> battements = new LinkedHashMap<>();
        Service sh = new Service();
        MinuteurVeilleHorloge h = new MinuteurVeilleHorloge();
        poser(h, "horloge", new rest.service.impl.HorlogeVeille() {
            @Override
            public void veiller() {
                sh.appel();
            }
        });
        services.put("horloge", sh);
        battements.put("horloge", h::battement);
        Service sv = new Service();
        MinuteurVeilleVentesSaisie v = new MinuteurVeilleVentesSaisie();
        poser(v, "ventes", new rest.service.impl.VenteSaisieService() {
            @Override
            public void veiller() {
                sv.appel();
            }
        });
        services.put("ventes", sv);
        battements.put("ventes", v::battement);
        Service sp = new Service();
        MinuteurExpirationPaiementsMobile p = new MinuteurExpirationPaiementsMobile();
        poser(p, "paiements", new rest.service.paiements.PaiementsMobileService() {
            @Override
            public void expirer() {
                sp.appel();
            }
        });
        services.put("paiements", sp);
        battements.put("paiements", p::battement);
        Service sc = new Service();
        MinuteurCalendrier c = new MinuteurCalendrier();
        poser(c, "calendrier", new JobCalendar() {
            @Override
            public void execute() {
                sc.appel();
            }
        });
        services.put("calendrier", sc);
        battements.put("calendrier", c::battement);
        Service ss = new Service();
        MinuteurSurveillanceJobs s = new MinuteurSurveillanceJobs();
        poser(s, "surveillance", new SupportJobMonitor() {
            @Override
            public void verifier() {
                ss.appel();
            }
        });
        services.put("surveillance", ss);
        battements.put("surveillance", s::battement);
        RuntimeException[] echecs = { null,
                new javax.ejb.EJBTransactionRolledbackException("Client's transaction aborted"),
                new javax.persistence.PersistenceException("Unable to acquire JDBC Connection",
                        new java.sql.SQLTransientConnectionException("Connection refused")),
                new IllegalStateException("erreur quelconque"), null };
        for (String nom : battements.keySet()) {
            Service sv1 = services.get(nom);
            for (int i = 0; i < echecs.length; i++) {
                sv1.echec = echecs[i];
                battements.get(nom).run();
                assertEquals(i + 1, sv1.appels.get(), nom + " : un appel par battement (battement " + (i + 1) + ")");
            }
            for (Map.Entry<String, Service> autre : services.entrySet()) {
                if (!autre.getKey().equals(nom) && autre.getValue().appels.get() % echecs.length != 0) {
                    fail(nom + " a appele le service de " + autre.getKey());
                }
            }
        }
    }

    /**
     * Reapprovisionnement automatique (StockReapproJob, executeur planifie, retour de Codex du 09/12, point 10) : une
     * exception qui sort de la tache supprime toutes les executions suivantes (ScheduledExecutorService). Services
     * absents : rien ne doit sortir.
     */
    @Test
    void reapprovisionnementNeLaissePasSortirUneException() throws Exception {
        Method m = StockReapproJob.class.getDeclaredMethod("execute");
        m.setAccessible(true);
        try {
            m.invoke(new StockReapproJob());
        } catch (InvocationTargetException e) {
            fail("StockReapproJob.execute laisse sortir " + e.getCause(), e.getCause());
        }
    }

    private static void poser(Object cible, String champ, Object valeur) throws Exception {
        java.lang.reflect.Field f = cible.getClass().getDeclaredField(champ);
        f.setAccessible(true);
        f.set(cible, valeur);
    }

    /** La liste suit les sources : tout @Schedule de src/main/java est dans un bean de la liste. */
    @Test
    void listeDesPlanificateursComplete() throws IOException {
        Path racine = Paths.get("src", "main", "java");
        Pattern paquet = Pattern.compile("^package\\s+([\\w.]+);", Pattern.MULTILINE);
        Pattern classe = Pattern.compile("^public\\s+(?:final\\s+)?class\\s+(\\w+)", Pattern.MULTILINE);
        TreeSet<String> trouves = new TreeSet<>();
        try (Stream<Path> fichiers = Files.walk(racine)) {
            for (Path f : fichiers.filter(p -> p.toString().endsWith(".java")).collect(Collectors.toList())) {
                String s = new String(Files.readAllBytes(f), StandardCharsets.UTF_8);
                if (!Pattern.compile("^\\s*@Schedules?\\(", Pattern.MULTILINE).matcher(s).find()) {
                    continue;
                }
                Matcher p = paquet.matcher(s);
                Matcher c = classe.matcher(s);
                assertTrue(p.find() && c.find(), f.toString());
                trouves.add(p.group(1) + "." + c.group(1));
            }
        }
        TreeSet<String> attendus = PLANIFICATEURS.stream().map(Class::getName)
                .collect(Collectors.toCollection(TreeSet::new));
        assertEquals(attendus, trouves, "beans avec @Schedule dans les sources");
    }
}
