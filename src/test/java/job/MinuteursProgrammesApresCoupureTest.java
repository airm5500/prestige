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
        /** minuteurs en vie (crees, non annules) : info */
        final List<Object> actifs = new ArrayList<>();
        final List<Long> relecturesProgrammees = new ArrayList<>();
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
                assertTrue(!((TimerConfig) a[1]).isPersistent(), "minuteur non persistant");
                Object info = ((TimerConfig) a[1]).getInfo();
                if ("support-rattrapage-nocturne".equals(info)) {
                    t.rattrapagesProgrammes.add((Long) a[0]);
                } else {
                    assertEquals(NotificationJob.RELIRE_HEURE, info);
                    t.relecturesProgrammees.add((Long) a[0]);
                }
            } else if ("createCalendarTimer".equals(n)) {
                assertTrue(!((TimerConfig) a[1]).isPersistent(), "minuteur non persistant");
                t.calendriers.add((ScheduleExpression) a[0]);
                t.actifs.add(((TimerConfig) a[1]).getInfo());
            } else if ("getTimers".equals(n)) {
                List<Timer> l = new ArrayList<>();
                for (Object info : new ArrayList<>(t.actifs)) {
                    l.add(doublure(Timer.class, (tn, ta) -> {
                        if ("getInfo".equals(tn)) {
                            return info;
                        }
                        if ("cancel".equals(tn)) {
                            t.actifs.remove(info);
                        }
                        return null;
                    }));
                }
                return l;
            }
            return null;
        });
    }

    /**
     * Base : coupee (toute requete echoue faute de connexion), « table absente » (autre erreur), ou en service avec les
     * derniers passages donnes (code absent : jamais passe).
     */
    static EntityManager base(String etat, Map<String, Timestamp> derniersPassages) {
        return base(() -> etat, derniersPassages);
    }

    static EntityManager base(java.util.function.Supplier<String> etatCourant,
            Map<String, Timestamp> derniersPassages) {
        return doublure(EntityManager.class, (n, a) -> {
            String etat = etatCourant.get();
            if ("find".equals(n) || "createNativeQuery".equals(n) && "coupee".equals(etat)) {
                if ("coupee".equals(etat)) {
                    return BASE_COUPEE;
                }
            }
            if ("find".equals(n) && etat.startsWith("heure-")) {
                dal.TParameters tp = new dal.TParameters();
                tp.setStrVALUE(etat.substring("heure-".length()));
                return tp;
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
                        /* panne limitee a la tolerance de PURGE_VALORISATION : la reprise ne vient que d'elle */
                        return "tolerance-coupee".equals(etat) && "PURGE_VALORISATION".equals(String.valueOf(code[0]))
                                ? BASE_COUPEE : Collections.singletonList(1800);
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
        assertEquals(300_000L, delai, "repris 5 min plus tard");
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

    /**
     * Meme instance, comme sous le conteneur : coupure au premier passage, encore coupee a la reprise, base revenue au
     * troisieme (purge due rattrapee), puis un quatrieme passage eventuel ne refait rien (temoin ecrit).
     */
    @Test
    void chaineCoupureRepriseRetourPuisPlusRien() throws Exception {
        Traces t = new Traces();
        Map<String, Timestamp> passages = tousPasses();
        passages.remove("PURGE_SUPPORT");
        String[] etat = { "coupee" };
        EntityManager aiguillage = base(() -> etat[0], passages);
        SupportNightlyCatchUp r = rattrapage(t, aiguillage, null);
        r.rattraper();
        r.rattraper();
        assertEquals(List.of(300_000L, 300_000L), t.rattrapagesProgrammes, "repris tant que la base manque");
        assertTrue(t.appels.isEmpty());
        etat[0] = "en-service";
        r.rattraper();
        assertEquals(List.of("purgeOldEvents", "recordJobRun:PURGE_SUPPORT"), t.appels);
        assertEquals(2, t.rattrapagesProgrammes.size(), "base revenue : plus de reprise");
        passages.put("PURGE_SUPPORT", Timestamp.valueOf(LocalDateTime.now()));
        r.rattraper();
        assertEquals(2, t.appels.size(), "temoin ecrit : la purge n'est pas refaite");
        assertEquals(2, t.rattrapagesProgrammes.size());
    }

    /**
     * Retour de Codex (2e lot, point 3) : la tolerance illisible faute de base valait 24 h ; la purge mensuelle passee
     * il y a deux jours (tolerance de 45 jours) partait alors trop tot. Base injoignable : rien n'est lance, reprise.
     */
    @Test
    void toleranceIllisibleFauteDeBaseRienNestLanceTropTot() throws Exception {
        Traces t = new Traces();
        Map<String, Timestamp> passages = tousPasses();
        passages.put("PURGE_VALORISATION", Timestamp.valueOf(LocalDateTime.now().minusDays(2)));
        SupportNightlyCatchUp r = rattrapage(t, base("tolerance-coupee", passages), null);
        poser(r, "stockSnapshotPurgeScheduler", new StockSnapshotPurgeScheduler() {
            @Override
            public void purger() {
                t.appels.add("purgeValorisation");
            }
        });
        r.rattraper();
        assertTrue(t.appels.isEmpty(), "aucun travail lance sur une tolerance inconnue : " + t.appels);
        assertEquals(1, t.rattrapagesProgrammes.size(), "repris plus tard");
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

    /**
     * Retour de Codex (2e lot, point 5) : demarre sans base, le recapitulatif gardait les heures par defaut jusqu'au
     * redemarrage (une officine reglee a 20 h l'aurait recu a 18 h et 19 h). L'heure est relue toutes les 5 min tant
     * que la base manque, puis le calendrier est remplace par l'heure reglee, une seule fois.
     */
    @Test
    void recapitulatifHeureRelueAuRetourDeLaBase() throws Exception {
        Traces t = new Traces();
        NotificationJob j = new NotificationJob();
        poser(j, "em", base("coupee", null));
        poser(j, "timerService", minuterie(t));
        j.init();
        assertEquals(List.of(300_000L), t.relecturesProgrammees, "heure relue plus tard");
        Timer relire = doublure(Timer.class, (n, a) -> "getInfo".equals(n) ? NotificationJob.RELIRE_HEURE : null);
        /* toujours sans base : relu encore plus tard, calendrier de secours garde */
        j.timeout(relire);
        assertEquals(List.of(300_000L, 300_000L), t.relecturesProgrammees);
        assertEquals(List.of("recapActivity"), t.actifs);
        /* base revenue, heure reglee a 20 */
        poser(j, "em", base("heure-20", null));
        j.timeout(relire);
        assertEquals(2, t.relecturesProgrammees.size(), "plus de relecture");
        assertEquals(2, t.calendriers.size());
        assertEquals("20", t.calendriers.get(1).getHour());
        assertEquals(List.of("recapActivity"), t.actifs, "un seul calendrier actif, l'ancien annule");
    }

    /** Base presente au demarrage : aucune relecture programmee. */
    @Test
    void recapitulatifAvecBasePasDeRelecture() throws Exception {
        Traces t = new Traces();
        NotificationJob j = new NotificationJob();
        poser(j, "em", base("heure-20", null));
        poser(j, "timerService", minuterie(t));
        j.init();
        assertEquals("20", t.calendriers.get(0).getHour());
        assertTrue(t.relecturesProgrammees.isEmpty());
    }
}
