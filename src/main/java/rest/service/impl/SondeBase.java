package rest.service.impl;

import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.util.concurrent.Callable;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.function.LongSupplier;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.naming.InitialContext;
import javax.sql.DataSource;
import rest.service.impl.sauvegarde.PoolMariaDb;

/**
 * La base écoute-t-elle ? Réponse en une seconde au plus, SANS passer par le pool de connexions.
 * <p>
 * Tenena, 21/12/2026 : MariaDB démarrée 29 minutes après Payara. Pendant qu'un fil essaie d'ouvrir une connexion,
 * Payara garde le verrou du pool : toutes les autres demandes attendent derrière lui (jusqu'à 5 minutes relevées sur
 * horloge/public). Un appel qui peut se passer de la base demande donc d'abord ici.
 * </p>
 * <p>
 * Capitale, 24/12/2026 : l'essai direct ouvre une connexion et la referme sans s'identifier ; MariaDB en ecrit une
 * ligne a chaque fois (55 000 lignes en un jour). Tant que la base repond, la question lui est donc posee par le pool,
 * dans un fil a part attendu une seconde ; l'essai direct ne sert plus qu'au demarrage, pendant une panne ou si le pool
 * tarde.
 * </p>
 * Dans le doute (adresse du pool illisible), la base est dite joignable : rien ne change alors pour l'appelant.
 */
public final class SondeBase {

    private static final Logger LOG = Logger.getLogger(SondeBase.class.getName());
    static final int DELAI_CONNEXION_MS = 1000;
    /** Une réponse sert 5 secondes : au plus un essai toutes les 5 secondes, quel que soit le nombre de postes. */
    static final long VALIDITE_MS = 5_000L;
    private static final SondeBase COMMUNE = new SondeBase(SondeBase::ecoute, SondeBase::repondParLePool,
            () -> System.nanoTime() / 1_000_000L);

    private final BooleanSupplier essai;
    /** Question posee par le pool : vrai si la base a repondu ; faux = on ne sait pas, l'essai direct tranche. */
    private final BooleanSupplier parLePool;
    /** Horloge monotone : l'heure de Windows peut être corrigée pendant que le serveur tourne. */
    private final LongSupplier horlogeMs;
    private boolean connue;
    private boolean joignable = true;
    private long luA;

    SondeBase(BooleanSupplier essai, LongSupplier horlogeMs) {
        this(essai, () -> false, horlogeMs);
    }

    SondeBase(BooleanSupplier essai, BooleanSupplier parLePool, LongSupplier horlogeMs) {
        this.essai = essai;
        this.parLePool = parLePool;
        this.horlogeMs = horlogeMs;
    }

    /** La sonde partagée par toute l'application. */
    public static SondeBase commune() {
        return COMMUNE;
    }

    public synchronized boolean joignable() {
        long t = horlogeMs.getAsLong();
        if (!connue || t - luA >= VALIDITE_MS) {
            /* jamais le pool tant que la base n'a pas repondu : il garderait son verrou (Tenena, 21/12) */
            joignable = connue && joignable && parLePool.getAsBoolean() || essai.getAsBoolean();
            connue = true;
            luA = horlogeMs.getAsLong();
        }
        return joignable;
    }

    /** Un seul fil, qui disparait apres 10 s sans question ; occupe (pool bloque), il refuse la question suivante. */
    private static final ThreadPoolExecutor FIL = new ThreadPoolExecutor(0, 1, 10, TimeUnit.SECONDS,
            new SynchronousQueue<>(), r -> {
                Thread t = new Thread(r, "prestige-sonde-base");
                t.setDaemon(true);
                return t;
            });

    private static boolean repondParLePool() {
        return enMoinsDe(DELAI_CONNEXION_MS, () -> {
            DataSource ds = (DataSource) new InitialContext().lookup("jdbc/__laborex_pool");
            try (Connection c = ds.getConnection()) {
                return c.isValid(1);
            }
        });
    }

    /**
     * Vrai seulement si la question a recu « oui » dans le delai ; une question restee sans reponse n'attend personne.
     */
    static boolean enMoinsDe(long delaiMs, Callable<Boolean> question) {
        try {
            return Boolean.TRUE.equals(FIL.submit(question).get(delaiMs, TimeUnit.MILLISECONDS));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception e) {
            LOG.log(Level.FINE, "le pool n''a pas repondu", e);
            return false;
        }
    }

    private static boolean ecoute() {
        PoolMariaDb p = adresse();
        if (p == null || !p.adresseLue) {
            return true;
        }
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(p.hote, p.port), DELAI_CONNEXION_MS);
            return true;
        } catch (Exception e) {
            LOG.log(Level.FINE, "la base n''ecoute pas", e);
            return false;
        }
    }

    private static PoolMariaDb adresse() {
        String racine = System.getProperty("com.sun.aas.instanceRoot");
        try {
            Path d = racine == null ? null : Paths.get(racine, "config", "domain.xml");
            return d == null || !Files.isRegularFile(d) ? null
                    : PoolMariaDb.lire(new String(Files.readAllBytes(d), StandardCharsets.UTF_8));
        } catch (Exception e) {
            LOG.log(Level.FINE, "adresse du pool illisible", e);
            return null;
        }
    }
}
