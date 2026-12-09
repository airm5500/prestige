package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.ejb.ScheduleExpression;
import javax.ejb.Timer;
import javax.ejb.TimerConfig;
import javax.ejb.TimerService;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionManagement;
import javax.ejb.TransactionManagementType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceException;
import javax.persistence.Query;
import org.junit.jupiter.api.Test;
import rest.service.NotificationService;
import rest.service.SupportCoherenceService;
import rest.service.SupportEventService;

/**
 * Minuteurs programmes (TimerService) apres une coupure de la base, suite du defaut F des postes de capitale (09/12,
 * points 9 et 11 de Codex).
 * <ul>
 * <li>SupportNightlyCatchUp : le rattrapage des jobs de nuit ne part qu'une fois, 5 min apres le demarrage. Base coupee
 * a ce moment-la, la lecture de t_support_job_run echouait, le rattrapage concluait « rien a faire » et ne revenait
 * jamais : la purge et la veille du support attendaient la nuit suivante, ou un redemarrage. Il est reprogramme tant
 * que la base manque.</li>
 * <li>NotificationJob : son @Timeout tournait dans une transaction du conteneur (meme defaut que les @Schedule : rejoue
 * une fois puis abandonne) et une exception pouvait en sortir ; sa creation au demarrage lisait la base dans la
 * transaction du demarrage, qui annule aussi le minuteur cree si elle finit en echec.</li>
 * </ul>
 */
class MinuteursProgrammesApresCoupureTest {

    static final PersistenceException BASE_COUPEE = new PersistenceException("Unable to acquire JDBC Connection",
            new java.sql.SQLTransientConnectionException("Connection refused"));

    /** Traces des appels faits aux doublures. */
    static final class Traces {
        final List<String> appels = Collections.synchronizedList(new ArrayList<>());
        final List<Long> rattrapagesProgrammes = new ArrayList<>();
        final List<ScheduleExpression> calendriers = new ArrayList<>();
    }

    @SuppressWarnings("unchecked")
    static <T> T doublure(Class<T> type, java.util.function.BiFunction<String, Object[], Object> reponse) {
        return (T) Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] { type }, (p, m, a) -> {
            if (m.getDeclaringClass() == Object.class) {
                return "toString".equals(m.getName()) ? type.getSimpleName()
                        : m.getName().equals("hashCode") ? 0 : p == a[0];
            }
            Object r = reponse.apply(m.getName(), a);
            if (r instanceof RuntimeException) {
                throw (RuntimeException) r;
            }
            if (r == null && m.getReturnType().isPrimitive() && m.getReturnType() != void.class) {
                /* valeur nulle du bon type (un ternaire melant 0 et 0L rendrait un Long pour un int) */
                return java.lang.reflect.Array.get(java.lang.reflect.Array.newInstance(m.getReturnType(), 1), 0);
            }
            return r;
        });
    }

    static TimerService minuterie(Traces t) {
        return doublure(TimerService.class, (n, a) -> {
            if ("createSingleActionTimer".equals(n)) {
                assertEquals("support-rattrapage-nocturne", ((TimerConfig) a[1]).getInfo());
                assertTrue(!((TimerConfig) a[1]).isPersistent(), "minuteur non persistant");
                t.rattrapagesProgrammes.add((Long) a[0]);
            } else if ("createCalendarTimer".equals(n)) {
                assertTrue(!((TimerConfig) a[1]).isPersistent(), "minuteur non persistant");
                t.calendriers.add((ScheduleExpression) a[0]);
            } else if ("getTimers".equals(n)) {
                return Collections.emptyList();
            }
            return null;
        });
    }

    /**
     * Base : coupee (toute requete echoue faute de connexion), « table absente » (autre erreur), ou en service avec les
     * derniers passages donnes (code absent : jamais passe).
     */
    static EntityManager base(String etat, Map<String, Timestamp> derniersPassages) {
        return doublure(EntityManager.class, (n, a) -> {
            if ("find".equals(n) || "createNativeQuery".equals(n) && "coupee".equals(etat)) {
                if ("coupee".equals(etat)) {
                    return BASE_COUPEE;
                }
            }
            if (!"createNativeQuery".equals(n)) {
                return null;
            }
            if ("table-absente".equals(etat)) {
                return new PersistenceException("Table 'laborex.t_support_job_run' doesn't exist",
                        new java.sql.SQLSyntaxErrorException("Table doesn't exist"));
            }
            String sql = (String) a[0];
            Object[] code = new Object[1];
            Query[] q = new Query[1];
            q[0] = doublure(Query.class, (qn, qa) -> {
                if ("setParameter".equals(qn)) {
                    code[0] = qa[1];
                    return q[0];
                }
                if ("setMaxResults".equals(qn)) {
                    return q[0];
                }
                if ("getResultList".equals(qn)) {
                    if (sql.contains("max_age_minutes")) {
                        return Collections.singletonList(1800);
                    }
                    Timestamp ts = derniersPassages.get(String.valueOf(code[0]));
                    return ts == null ? Collections.emptyList() : Collections.singletonList(ts);
                }
                return null;
            });
            return q[0];
        });
    }

    static void poser(Object cible, String champ, Object valeur) throws Exception {
        Field f = cible.getClass().getDeclaredField(champ);
        f.setAccessible(true);
        f.set(cible, valeur);
    }

    static config.AppConfig serveur() {
        return new config.AppConfig() {
            @Override
            public boolean isServerMode() {
                return true;
            }
        };
    }

    /** Tous les jobs du rattrapage passes a l'instant : rien n'est du. */
    static Map<String, Timestamp> tousPasses() {
        Map<String, Timestamp> m = new HashMap<>();
        Timestamp maintenant = Timestamp.valueOf(LocalDateTime.now());
        for (String c : new String[] { "PURGE_SUPPORT", "COHERENCE_SUPPORT", VenteAttenteExpiration.CODE_JOB,
                "VALORISATION_PDF", "PURGE_VALORISATION" }) {
            m.put(c, maintenant);
        }
        return m;
    }

    static SupportNightlyCatchUp rattrapage(Traces t, EntityManager em, RuntimeException echecPurge) throws Exception {
        SupportNightlyCatchUp r = new SupportNightlyCatchUp();
        poser(r, "timerService", minuterie(t));
        poser(r, "em", em);
        poser(r, "appConfig", serveur());
        poser(r, "supportEventService", doublure(SupportEventService.class, (n, a) -> {
            t.appels.add(n + (a == null || a.length == 0 ? "" : ":" + a[0]));
            return "purgeOldEvents".equals(n) ? echecPurge : null;
        }));
        poser(r, "supportCoherenceService", doublure(SupportCoherenceService.class, (n, a) -> {
            t.appels.add("coherence:" + n);
            return null;
        }));
        return r;
    }

    // ------------------------------------------------------------------ SupportNightlyCatchUp

    @Test
    void rattrapageSansTransactionDuConteneur() {
        TransactionManagement tm = SupportNightlyCatchUp.class.getAnnotation(TransactionManagement.class);
        assertNotNull(tm, "transactions gerees par le bean");
        assertEquals(TransactionManagementType.BEAN, tm.value());
        assertNull(SupportNightlyCatchUp.class.getAnnotation(TransactionAttribute.class));
        for (Method m : SupportNightlyCatchUp.class.getDeclaredMethods()) {
            assertNull(m.getAnnotation(TransactionAttribute.class), m.getName());
        }
    }

    @Test
    void baseCoupeeAuRattrapageIlEstReprogramme() throws Exception {
        Traces t = new Traces();
        SupportNightlyCatchUp r = rattrapage(t, base("coupee", null), null);
        r.rattraper();
        assertEquals(1, t.rattrapagesProgrammes.size(), "rattrapage reprogramme une fois");
        long delai = t.rattrapagesProgrammes.get(0);
        assertTrue(delai >= 60_000L && delai <= 10 * 60_000L, "delai raisonnable : " + delai);
        assertTrue(t.appels.isEmpty(), "rien n'est lance sans base : " + t.appels);
        /* la base manque toujours au passage suivant : reprogramme encore */
        r.rattraper();
        assertEquals(2, t.rattrapagesProgrammes.size());
    }

    @Test
    void baseRevenueLeJobDuEstRattrapeEtPlusRienNestReprogramme() throws Exception {
        Traces t = new Traces();
        Map<String, Timestamp> passages = tousPasses();
        passages.remove("PURGE_SUPPORT");
        SupportNightlyCatchUp r = rattrapage(t, base("en-service", passages), null);
        r.rattraper();
        assertEquals(List.of("purgeOldEvents", "recordJobRun:PURGE_SUPPORT"), t.appels);
        assertTrue(t.rattrapagesProgrammes.isEmpty(), "rien a reprogrammer");
    }

    @Test
    void rienDuRienLanceRienReprogramme() throws Exception {
        Traces t = new Traces();
        rattrapage(t, base("en-service", tousPasses()), null).rattraper();
        assertTrue(t.appels.isEmpty(), t.appels.toString());
        assertTrue(t.rattrapagesProgrammes.isEmpty());
    }

    /** Autre erreur que la connexion (table absente) : comme avant, pas de rattrapage force ni de boucle. */
    @Test
    void tableAbsentePasDeBoucle() throws Exception {
        Traces t = new Traces();
        rattrapage(t, base("table-absente", null), null).rattraper();
        assertTrue(t.appels.isEmpty(), t.appels.toString());
        assertTrue(t.rattrapagesProgrammes.isEmpty(), "pas de reprogrammation sur une erreur durable");
    }

    /** La base tombe pendant le travail rattrape : il est repris plus tard, son temoin n'etant pas ecrit. */
    @Test
    void baseCoupeePendantLeTravailIlEstReprogramme() throws Exception {
        Traces t = new Traces();
        Map<String, Timestamp> passages = tousPasses();
        passages.remove("PURGE_SUPPORT");
        rattrapage(t, base("en-service", passages), new javax.ejb.EJBException(BASE_COUPEE)).rattraper();
        assertEquals(List.of("purgeOldEvents"), t.appels, "temoin non ecrit");
        assertEquals(1, t.rattrapagesProgrammes.size());
    }

    @Test
    void rienNeSortDuRattrapage() throws Exception {
        SupportNightlyCatchUp r = new SupportNightlyCatchUp();
        try {
            r.rattraper();
        } catch (RuntimeException e) {
            fail("le rattrapage laisse sortir " + e, e);
        }
    }

    // ------------------------------------------------------------------ NotificationJob

    @Test
    void recapitulatifSansTransactionDuConteneur() {
        TransactionManagement tm = NotificationJob.class.getAnnotation(TransactionManagement.class);
        assertNotNull(tm, "transactions gerees par le bean");
        assertEquals(TransactionManagementType.BEAN, tm.value());
        assertNull(NotificationJob.class.getAnnotation(TransactionAttribute.class));
        for (Method m : NotificationJob.class.getDeclaredMethods()) {
            assertNull(m.getAnnotation(TransactionAttribute.class), m.getName());
        }
    }

    static Timer minuteurRecap() {
        return doublure(Timer.class, (n, a) -> "getInfo".equals(n) ? "recapActivity" : null);
    }

    @Test
    void recapitulatifRienNeSortDuBattement() throws Exception {
        NotificationJob vide = new NotificationJob();
        try {
            vide.timeout(minuteurRecap());
        } catch (RuntimeException e) {
            fail("services absents : le battement laisse sortir " + e, e);
        }
        Traces t = new Traces();
        NotificationJob j = new NotificationJob();
        poser(j, "appConfig", serveur());
        poser(j, "notificationService", doublure(NotificationService.class, (n, a) -> {
            t.appels.add(n);
            return new javax.ejb.EJBTransactionRolledbackException("Client's transaction aborted", BASE_COUPEE);
        }));
        try {
            j.timeout(minuteurRecap());
            j.timeout(minuteurRecap());
        } catch (RuntimeException e) {
            fail("envoi en echec : le battement laisse sortir " + e, e);
        }
        assertEquals(List.of("sendPointActivite", "sendPointActivite"), t.appels, "chaque battement envoie");
    }

    /** Demarrage sans base : le minuteur est cree quand meme, aux heures par defaut. */
    @Test
    void recapitulatifCreeSansBase() throws Exception {
        Traces t = new Traces();
        NotificationJob j = new NotificationJob();
        poser(j, "em", base("coupee", null));
        poser(j, "timerService", minuterie(t));
        j.init();
        assertEquals(1, t.calendriers.size());
        assertEquals("18,19", t.calendriers.get(0).getHour());
    }
}
