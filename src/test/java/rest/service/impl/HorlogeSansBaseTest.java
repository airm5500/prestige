package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import javax.persistence.EntityManager;
import javax.persistence.Query;
import org.junit.jupiter.api.Test;
import util.horloge.DecisionHorloge;

/**
 * Tenena, 21/12/2026 : base absente, horloge/public attendait le verrou du pool jusqu'a 5 minutes. Regles : base
 * absente, aucune connexion demandee, reponse immediate avec les dernieres valeurs lues ; le premier passage de la
 * veille attend la base, sinon un recul de la date au demarrage n'est plus vu.
 */
class HorlogeSansBaseTest {

    private volatile boolean presente = true;
    /** Le port repond mais les lectures echouent (base en cours de reprise, connexions mortes du pool). */
    private volatile boolean portSeul;
    /** Lecture en echec sans coupure de connexion reconnue (verrou, requete interrompue). */
    private volatile boolean autreErreur;
    /** Une demande de connexion, base absente, attend ce temps (le verrou du pool). */
    private static final long ATTENTE_MS = 400;
    /** Chaque lecture de l'heure avance de la validite : la sonde essaie a chaque appel. */
    private final AtomicLong tic = new AtomicLong();
    private final AtomicInteger demandes = new AtomicInteger();
    private final List<Object[]> ecritures = new ArrayList<>();
    private volatile Object[] repere = { null, 0, null };

    private java.util.function.Supplier<?> mesureurReel;

    /** Poste sans Internet : l'heure mesuree en tache de fond rendrait le resultat dependant du reseau. */
    @org.junit.jupiter.api.BeforeEach
    void sansInternet() throws Exception {
        mesureurReel = (java.util.function.Supplier<?>) reference("mesureur").get(null);
        reference("mesureur").set(null, (java.util.function.Supplier<Object>) () -> null);
        reference("derniere").set(null, null);
    }

    @org.junit.jupiter.api.AfterEach
    void internetRendu() throws Exception {
        reference("mesureur").set(null, mesureurReel);
    }

    private static Field reference(String champ) throws Exception {
        Field f = util.horloge.ReferenceTemps.class.getDeclaredField(champ);
        f.setAccessible(true);
        return f;
    }

    private EntityManager em() {
        return (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] { EntityManager.class }, (p, m, a) -> {
                    if ("find".equals(m.getName())) {
                        connexion();
                        return null;
                    }
                    String sql = (String) a[0];
                    Object[] parametre = new Object[1];
                    return Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] { Query.class },
                            (q, n, b) -> {
                                if ("setParameter".equals(n.getName())) {
                                    if (Integer.valueOf(1).equals(b[0])) {
                                        parametre[0] = b[1];
                                    }
                                    return q;
                                }
                                connexion();
                                if ("executeUpdate".equals(n.getName())) {
                                    ecritures.add(new Object[] { sql, parametre[0] });
                                    return 1;
                                }
                                return List.<Object[]> of(repere);
                            });
                });
    }

    private void connexion() throws InterruptedException {
        demandes.incrementAndGet();
        if (!presente) {
            Thread.sleep(ATTENTE_MS);
            if (autreErreur) {
                throw new javax.persistence.PersistenceException("Lock wait timeout exceeded");
            }
            throw new javax.persistence.PersistenceException("Unable to acquire JDBC Connection",
                    new java.net.ConnectException("Connection refused"));
        }
    }

    private HorlogeVeille veille() throws Exception {
        HorlogeVeille v = new HorlogeVeille();
        poser(v, "em", em());
        try {
            poser(v, "sonde", new SondeBase(() -> presente || portSeul, () -> tic.addAndGet(SondeBase.VALIDITE_MS)));
        } catch (NoSuchFieldException absent) {
            /* ancien code : pas de sonde, le test echoue alors sur la duree */
        }
        return v;
    }

    private static void poser(Object cible, String champ, Object valeur) throws Exception {
        Field f = HorlogeVeille.class.getDeclaredField(champ);
        f.setAccessible(true);
        f.set(cible, valeur);
    }

    @Test
    void baseAbsenteLaReponseEstImmediateSansDemanderDeConnexion() throws Exception {
        HorlogeVeille v = veille();
        presente = false;
        ExecutorService postes = Executors.newFixedThreadPool(10);
        try {
            long t0 = System.nanoTime();
            List<Future<HorlogeVeille.Instantane>> r = new ArrayList<>();
            for (int i = 0; i < 10; i++) {
                r.add(postes.submit(v::etatActuel));
            }
            for (Future<HorlogeVeille.Instantane> f : r) {
                HorlogeVeille.Instantane x = f.get(30, TimeUnit.SECONDS);
                assertNotNull(x.resultat);
                assertFalse(x.resultat.bloque, "une base absente ne bloque jamais un poste");
            }
            long ms = (System.nanoTime() - t0) / 1_000_000;
            assertTrue(ms < ATTENTE_MS, "reponse en " + ms + " ms");
            assertEquals(0, demandes.get(), "aucune connexion demandee");
        } finally {
            postes.shutdownNow();
        }
    }

    @Test
    void baseCoupeeLaRegularisationLueAvantResteConnue() throws Exception {
        long maintenant = System.currentTimeMillis();
        repere = new Object[] { maintenant, 1, maintenant - 60_000L };
        HorlogeVeille v = veille();
        v.veiller();
        assertEquals(1, v.entree(repere).regularisation);
        v.etatActuel();
        presente = false;
        Field lu = HorlogeVeille.class.getDeclaredField("repereLu");
        lu.setAccessible(true);
        lu.set(v, 0L); // le cache de 5 s est depasse
        java.lang.reflect.Method m = HorlogeVeille.class.getDeclaredMethod("repereRecent");
        m.setAccessible(true);
        Object[] r = (Object[]) m.invoke(v);
        assertEquals(1, r[1], "la derniere valeur lue est gardee");
    }

    /**
     * Pile CMOS vide apres une coupure de courant : le serveur repart a une date passee, base pas encore demarree. Le
     * recul doit etre vu des que la base revient, et l'heure reelle enregistree ne doit pas etre remplacee par l'heure
     * fausse. Cas tires au hasard, graine fixe.
     */
    @Test
    void unReculAuDemarrageSansBaseEstVuAuRetourDeLaBase() throws Exception {
        Random r = new Random(20261221L);
        for (int i = 0; i < 200; i++) {
            long reculMin = 60 + r.nextInt(60 * 24 * 400);
            long reelle = System.currentTimeMillis() + reculMin * 60_000L;
            repere = new Object[] { reelle, 0, null };
            ecritures.clear();
            HorlogeVeille v = veille();
            presente = i % 5 == 0; // un cas sur cinq : base presente des le depart (temoin)
            if (!presente && i > 20) {
                continue; // chaque passage sans base coute l'attente sur l'ancien code : 20 cas suffisent
            }
            v.veiller();
            presente = true;
            v.veiller();
            v.oublier();
            DecisionHorloge.Resultat d = v.etatActuel().resultat;
            assertTrue(d.causes.contains(DecisionHorloge.Cause.RECUL),
                    "cas " + i + " : recul de " + reculMin + " min non vu, causes " + d.causes);
            for (Object[] e : ecritures) {
                if (((String) e[0]).startsWith("UPDATE horloge_repere SET estimation_ms")) {
                    assertTrue((Long) e[1] >= reelle - 1000L, "cas " + i + " : heure reelle remplacee par la fausse");
                }
            }
        }
    }

    /** Contre-verification de Codex : le port repond avant que la base ne serve. Meme regle que base absente. */
    @Test
    void uneErreurDeLectureNonReconnueNePerdPasLeRecul() throws Exception {
        autreErreur = true; // 2e passe de Codex
        portOuvertMaisLectureEnEchecLeReculResteVu();
    }

    @Test
    void portOuvertMaisLectureEnEchecLeReculResteVu() throws Exception {
        for (long reculMin : new long[] { 61, 1440, 500_000 }) {
            long reelle = System.currentTimeMillis() + reculMin * 60_000L;
            repere = new Object[] { reelle, 0, null };
            ecritures.clear();
            HorlogeVeille v = veille();
            presente = false;
            portSeul = true;
            v.veiller();
            presente = true;
            v.veiller();
            for (Object[] e : ecritures) {
                assertFalse(
                        ((String) e[0]).startsWith("UPDATE horloge_repere SET estimation_ms")
                                && (Long) e[1] < reelle - 1000L,
                        "recul de " + reculMin + " min : heure reelle remplacee");
            }
            repere = new Object[] { reelle, 1, reelle };
            v.oublier();
            v.etatActuel(); // repere lu
            presente = false;
            Field lu = HorlogeVeille.class.getDeclaredField("repereLu");
            lu.setAccessible(true);
            lu.set(v, 0L);
            java.lang.reflect.Method m = HorlogeVeille.class.getDeclaredMethod("repereRecent");
            m.setAccessible(true);
            assertEquals(1, ((Object[]) m.invoke(v))[1], "la regularisation lue avant reste connue");
            presente = true;
            portSeul = false;
        }
    }

    @Test
    void laSondeEssaieAuPlusUneFoisToutesLesCinqSecondes() {
        Random r = new Random(7L);
        AtomicLong t = new AtomicLong();
        AtomicInteger essais = new AtomicInteger();
        boolean[] etat = { true };
        SondeBase s = new SondeBase(() -> {
            essais.incrementAndGet();
            return etat[0];
        }, t::get);
        long dernierEssai = Long.MIN_VALUE;
        boolean attendu = true;
        for (int i = 0; i < 20_000; i++) {
            t.addAndGet(r.nextInt(3000));
            etat[0] = r.nextInt(4) != 0;
            int avant = essais.get();
            boolean rendu = s.joignable();
            if (essais.get() != avant) {
                assertTrue(dernierEssai == Long.MIN_VALUE || t.get() - dernierEssai >= SondeBase.VALIDITE_MS);
                dernierEssai = t.get();
                attendu = etat[0];
            } else {
                assertTrue(t.get() - dernierEssai < SondeBase.VALIDITE_MS);
            }
            assertEquals(attendu, rendu);
        }
    }

    /**
     * Capitale, 24/12 : 55 178 lignes en un jour, une par essai direct. Base presente : plus aucun apres le premier.
     */
    @Test
    void baseQuiRepondLaSondeNOuvrePlusDeConnexionVide() {
        AtomicLong t = new AtomicLong();
        AtomicInteger directs = new AtomicInteger();
        AtomicInteger pool = new AtomicInteger();
        SondeBase s = new SondeBase(() -> directs.incrementAndGet() > 0, () -> pool.incrementAndGet() > 0, t::get);
        for (int i = 0; i < 2880; i++) {
            assertTrue(s.joignable());
            t.addAndGet(30_000);
        }
        assertEquals(1, directs.get(), "une journee, une question toutes les 30 s");
        assertEquals(2879, pool.get());
    }

    /** Tenena, 21/12 : base absente, le pool garderait son verrou ; il n'est interroge que si la base repondait. */
    @Test
    void baseAbsenteLePoolNEstPasInterroge() {
        Random r = new Random(24122026L);
        AtomicLong t = new AtomicLong();
        boolean[] presente = { false };
        boolean[] repondait = { false };
        AtomicInteger directs = new AtomicInteger();
        SondeBase s = new SondeBase(() -> {
            directs.incrementAndGet();
            return presente[0];
        }, () -> {
            assertTrue(repondait[0], "le pool ne doit pas etre interroge pendant une panne");
            /* pool occupe une fois sur dix : l'essai direct tranche */
            return presente[0] && r.nextInt(10) != 0;
        }, t::get);
        for (int i = 0; i < 20_000; i++) {
            presente[0] = r.nextInt(5) != 0;
            assertEquals(presente[0], s.joignable());
            repondait[0] = presente[0];
            t.addAndGet(SondeBase.VALIDITE_MS + r.nextInt(30_000));
        }
        assertTrue(directs.get() < 12_000, "essais directs : " + directs.get());
    }

    @Test
    void unPoolBloqueNeRetientPersonne() throws Exception {
        java.util.concurrent.CountDownLatch fin = new java.util.concurrent.CountDownLatch(1);
        long debut = System.nanoTime();
        assertEquals(false, SondeBase.enMoinsDe(200, () -> {
            fin.await();
            return true;
        }));
        for (int i = 0; i < 20; i++) {
            assertEquals(false, SondeBase.enMoinsDe(200, () -> true), "fil occupe : on ne sait pas");
        }
        long ms = (System.nanoTime() - debut) / 1_000_000;
        assertTrue(ms < 1500, ms + " ms");
        fin.countDown();
        boolean repris = false;
        for (int i = 0; i < 50 && !repris; i++) {
            Thread.sleep(20);
            repris = SondeBase.enMoinsDe(200, () -> true);
        }
        assertTrue(repris, "le fil resservira apres le deblocage");
        assertEquals(false, SondeBase.enMoinsDe(200, () -> {
            throw new java.sql.SQLException("base coupee");
        }));
    }

    @Test
    void sansAdresseDePoolLaBaseEstDiteJoignable() {
        assertTrue(SondeBase.commune().joignable(), "dans le doute, rien ne change");
    }
}
