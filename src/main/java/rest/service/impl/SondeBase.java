package rest.service.impl;

import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.function.BooleanSupplier;
import java.util.function.LongSupplier;
import java.util.logging.Level;
import java.util.logging.Logger;
import rest.service.impl.sauvegarde.PoolMariaDb;

/**
 * La base écoute-t-elle ? Réponse en une seconde au plus, SANS passer par le pool de connexions.
 * <p>
 * Tenena, 21/12/2026 : MariaDB démarrée 29 minutes après Payara. Pendant qu'un fil essaie d'ouvrir une connexion,
 * Payara garde le verrou du pool : toutes les autres demandes attendent derrière lui (jusqu'à 5 minutes relevées sur
 * horloge/public). Un appel qui peut se passer de la base demande donc d'abord ici.
 * </p>
 * Dans le doute (adresse du pool illisible), la base est dite joignable : rien ne change alors pour l'appelant.
 */
public final class SondeBase {

    private static final Logger LOG = Logger.getLogger(SondeBase.class.getName());
    static final int DELAI_CONNEXION_MS = 1000;
    /** Une réponse sert 5 secondes : au plus un essai toutes les 5 secondes, quel que soit le nombre de postes. */
    static final long VALIDITE_MS = 5_000L;
    private static final SondeBase COMMUNE = new SondeBase(SondeBase::ecoute, () -> System.nanoTime() / 1_000_000L);

    private final BooleanSupplier essai;
    /** Horloge monotone : l'heure de Windows peut être corrigée pendant que le serveur tourne. */
    private final LongSupplier horlogeMs;
    private boolean connue;
    private boolean joignable = true;
    private long luA;

    SondeBase(BooleanSupplier essai, LongSupplier horlogeMs) {
        this.essai = essai;
        this.horlogeMs = horlogeMs;
    }

    /** La sonde partagée par toute l'application. */
    public static SondeBase commune() {
        return COMMUNE;
    }

    public synchronized boolean joignable() {
        long t = horlogeMs.getAsLong();
        if (!connue || t - luA >= VALIDITE_MS) {
            joignable = essai.getAsBoolean();
            connue = true;
            luA = horlogeMs.getAsLong();
        }
        return joignable;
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
