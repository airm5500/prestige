package job;

import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.function.DoubleSupplier;

/**
 * Pontmain (03/12) : une caisse etait 30 a 80 fois plus lente que les autres sur les memes appels, son Payara attendant
 * la base, sans qu'aucun releve ne dise si le reseau vers MariaDB etait en cause. Ce releve mesure, a chaque passage du
 * watchdog, le temps d'ouverture d'une connexion TCP vers la base visee par le pool (reseau seul) ; l'aller-retour
 * d'une requete (SELECT 1) est mesure a cote par ServeurVieService (reseau + MariaDB).
 */
public final class TrajetBase {

    static final int ESSAIS = 3;
    static final int DELAI_MS = 2000;

    private TrajetBase() {
    }

    /** Mediane des valeurs non nulles (moyenne des deux du milieu si leur nombre est pair), null s'il n'y en a pas. */
    static Double mediane(List<Double> valeurs) {
        List<Double> v = new ArrayList<>();
        for (Double d : valeurs) {
            if (d != null && !d.isNaN() && d >= 0) {
                v.add(d);
            }
        }
        if (v.isEmpty()) {
            return null;
        }
        Collections.sort(v);
        int n = v.size();
        return n % 2 == 1 ? v.get(n / 2) : (v.get(n / 2 - 1) + v.get(n / 2)) / 2;
    }

    /** Mediane de {@code essais} mesures (une mesure qui echoue vaut null). */
    static Double medianeDe(int essais, java.util.function.Supplier<Double> mesure) {
        List<Double> v = new ArrayList<>();
        for (int i = 0; i < essais; i++) {
            v.add(mesure.get());
        }
        return mediane(v);
    }

    /** Temps d'ouverture d'une connexion TCP en millisecondes, null si elle echoue ou depasse le delai. */
    static Double tcpMs(String hote, int port, int delaiMs) {
        long t0 = System.nanoTime();
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(hote, port), delaiMs);
            return (System.nanoTime() - t0) / 1_000_000.0;
        } catch (Exception e) {
            return null;
        }
    }

    /** Hote et port de la base vises par le pool de ce domaine ; 127.0.0.1:3306 si domain.xml ne les donne pas. */
    static String[] cible() {
        String racine = System.getProperty("com.sun.aas.instanceRoot");
        try {
            Path d = racine == null ? null : Paths.get(racine, "config", "domain.xml");
            if (d != null && Files.isRegularFile(d)) {
                return PoolReparation.hotePortDuDomaine(new String(Files.readAllBytes(d), StandardCharsets.UTF_8));
            }
        } catch (Exception e) {
            // illisible : valeur par defaut
        }
        return PoolReparation.hotePort(null);
    }

    /** Hote et port de la base vises par le pool, pour l'ecran de stabilite du serveur. */
    public static String[] cibleAffichee() {
        return cible();
    }

    /** Releve du trajet reseau vers la base du pool (mediane de 3 connexions TCP), null si la base est injoignable. */
    public static Double tcpVersLaBaseMs() {
        String[] c = cible();
        int port = Integer.parseInt(c[1]);
        return medianeDe(ESSAIS, () -> tcpMs(c[0], port, DELAI_MS));
    }

    /**
     * Etape C3 du plan des sondes (16/12) : chaque connexion TCP ouverte puis fermee sans s'authentifier ecrit deux
     * lignes « Aborted connection » dans le journal de MariaDB (107 Mo a capitale, 8 640 a 30 000 lignes par jour). Le
     * surveillant (toutes les 2 min) ne mesure plus le trajet TCP que toutes les {@link #INTERVALLE_SURVEILLANT_MS} ms,
     * une seule connexion (une seconde seulement pour confirmer un echec) ; entre deux, rien n'est mesure (null). Le
     * temps de reponse de la base reste mesure a chaque passage par le pool (SELECT 1), sans connexion nouvelle.
     */
    static final long INTERVALLE_SURVEILLANT_MS = 10 * 60_000L;
    /** Tolerance sur l'heure des passages du surveillant (un passage en avance de quelques secondes mesure). */
    static final long TOLERANCE_MS = 30_000L;
    /** Duree de vie de la mesure montree par l'ecran de stabilite (actualise toutes les 15 s). */
    static final long CACHE_ECRAN_MS = 60_000L;
    private static final Object VERROU = new Object();
    private static long dernierReleveMs = Long.MIN_VALUE;
    private static long dernierEcranMs = Long.MIN_VALUE;
    private static Double dernierEcran;

    /** Une connexion TCP vers la base du pool (ms), null si elle echoue. */
    static java.util.function.Supplier<Double> connexionVersLaBase() {
        return () -> {
            String[] c = cible();
            return tcpMs(c[0], Integer.parseInt(c[1]), DELAI_MS);
        };
    }

    /** Releve TCP du surveillant : null quand ce n'est pas l'heure de mesurer (voir INTERVALLE_SURVEILLANT_MS). */
    public static Double releveDuSurveillant() {
        return releveDuSurveillant(System.currentTimeMillis(), connexionVersLaBase());
    }

    static Double releveDuSurveillant(long maintenantMs, java.util.function.Supplier<Double> connexion) {
        synchronized (VERROU) {
            if (dernierReleveMs != Long.MIN_VALUE && maintenantMs >= dernierReleveMs
                    && maintenantMs - dernierReleveMs < INTERVALLE_SURVEILLANT_MS - TOLERANCE_MS) {
                return null;
            }
            dernierReleveMs = maintenantMs;
        }
        Double v = connexion.get();
        return v != null ? v : connexion.get();
    }

    /** Trajet TCP pour l'ecran de stabilite : mesure gardee une minute, une seule connexion (deux si echec). */
    public static Double releveEcran() {
        return releveEcran(System.currentTimeMillis(), connexionVersLaBase());
    }

    static Double releveEcran(long maintenantMs, java.util.function.Supplier<Double> connexion) {
        synchronized (VERROU) {
            if (dernierEcranMs != Long.MIN_VALUE && maintenantMs >= dernierEcranMs
                    && maintenantMs - dernierEcranMs < CACHE_ECRAN_MS) {
                return dernierEcran;
            }
        }
        Double v = connexion.get();
        v = v != null ? v : connexion.get();
        synchronized (VERROU) {
            dernierEcranMs = maintenantMs;
            dernierEcran = v;
        }
        return v;
    }

    /** Pour les tests : oublie les releves precedents. */
    static void oublier() {
        synchronized (VERROU) {
            dernierReleveMs = Long.MIN_VALUE;
            dernierEcranMs = Long.MIN_VALUE;
            dernierEcran = null;
        }
    }

    /** Mediane de {@link #ESSAIS} mesures d'une duree (ms) ; pour l'aller-retour SQL. */
    public static Double medianeMs(DoubleSupplier mesure) {
        return medianeDe(ESSAIS, () -> {
            try {
                return mesure.getAsDouble();
            } catch (RuntimeException e) {
                return null;
            }
        });
    }
}
