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
