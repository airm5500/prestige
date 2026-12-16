package rest.service.impl.serveur;

import java.io.IOException;
import java.lang.management.GarbageCollectorMXBean;
import java.lang.management.ManagementFactory;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.LocalDateTime;
import org.json.JSONObject;

/**
 * Mesures cote serveur (etape C3 du plan des sondes, 16/12) : releve de la machine chaque minute dans
 * {@code logs/garde-AAAA-MM-JJ.log}, sur le disque du poste et sans connexion nouvelle a la base.
 * <ul>
 * <li>processeur (machine et Payara), memoire libre de la machine, tas Java, disque libre et temps d'une ecriture
 * synchronisee de 4 Ko dans le dossier des journaux (un disque sature se voit la) ;</li>
 * <li>base : aller-retour d'un SELECT 1 par une connexion du pool, borne a {@link #DELAI_BASE_MS} ; sans reponse, la
 * minute est notee « coupure » : c'est la coupure du reseau entre ce poste et la base (capitale, « No route to host »)
 * ;</li>
 * <li>ramasse-miettes : nombre et temps des collections depuis la ligne precedente ;</li>
 * <li>demarrage et arret de l'application : un demarrage sans arret note avant est un arret brutal ; une JVM qui
 * tournait deja depuis plus de {@link #REDEPLOIEMENT_MIN} min est un redeploiement sans redemarrage (ferke, 14/12 :
 * pilote serie verrouille, 396 160 lignes GRAVE).</li>
 * </ul>
 */
public final class GardeJournal {

    public static final String PREFIXE = "garde";
    public static final long DELAI_BASE_MS = 5000L;
    public static final long REDEPLOIEMENT_MIN = 5L;
    private static final long MO = 1024L * 1024L;

    /** Cumul des collections a la ligne precedente (difference d'une minute a l'autre). */
    private static long gcNombrePrecedent = -1, gcMsPrecedent = -1;

    private GardeJournal() {
    }

    /** Ligne de demarrage de l'application. */
    public static JSONObject demarrage(LocalDateTime maintenant, long jvmDepuisMs) {
        long min = Math.max(0, jvmDepuisMs) / 60_000L;
        return new JSONObject().put("date", maintenant.format(RequetesLentesJournal.DATE)).put("type", "demarrage")
                .put("jvmDepuisMin", min).put("redeploiement", min >= REDEPLOIEMENT_MIN);
    }

    /** Ligne d'arret propre de l'application. */
    public static JSONObject arret(LocalDateTime maintenant) {
        return new JSONObject().put("date", maintenant.format(RequetesLentesJournal.DATE)).put("type", "arret");
    }

    /**
     * Ligne de mesure.
     *
     * @param baseMs
     *            aller-retour SQL en ms, null sans reponse (coupure)
     * @param raisonCoupure
     *            pourquoi la base n'a pas repondu (« delai », « refus », « appel precedent bloque »), ou null
     */
    public static JSONObject mesure(LocalDateTime maintenant, ServeurVieService.Mesure m, Long disqueLibreMo,
            Double disqueEcritureMs, Double baseMs, String raisonCoupure, long gcPauses, long gcMs) {
        JSONObject o = new JSONObject().put("date", maintenant.format(RequetesLentesJournal.DATE)).put("type",
                "mesure");
        o.put("cpuMachine", arrondi(m == null ? null : m.cpuMachinePct));
        o.put("cpuServeur", arrondi(m == null ? null : m.cpuServeurPct));
        o.put("ramLibreMo", m == null || m.ramLibreMo == null ? JSONObject.NULL : m.ramLibreMo);
        o.put("ramTotaleMo", m == null || m.ramTotaleMo == null ? JSONObject.NULL : m.ramTotaleMo);
        o.put("tasMo", m == null || m.memoireMo == null ? JSONObject.NULL : m.memoireMo);
        o.put("tasMaxMo", m == null || m.memoireMaxMo == null ? JSONObject.NULL : m.memoireMaxMo);
        o.put("disqueLibreMo", disqueLibreMo == null ? JSONObject.NULL : disqueLibreMo);
        o.put("disqueEcritureMs", arrondi(disqueEcritureMs));
        o.put("base", baseMs != null ? "ok" : estCoupure(raisonCoupure) ? "coupure" : "erreur");
        o.put("baseMs", arrondi(baseMs));
        if (baseMs == null && raisonCoupure != null) {
            o.put("raison", raisonCoupure);
        }
        o.put("gcPauses", Math.max(0, gcPauses)).put("gcMs", Math.max(0, gcMs));
        return o;
    }

    /**
     * Vraie coupure : pas de reponse dans le delai, base injoignable, appel precedent encore bloque. Pool absent,
     * interruption ou erreur SQL locale ne sont pas des coupures du reseau (retour de Codex du 16/12) : « erreur ».
     */
    static boolean estCoupure(String raison) {
        return raison == null || raison.startsWith("pas de reponse") || "base injoignable".equals(raison)
                || "appel precedent bloque".equals(raison);
    }

    private static Object arrondi(Double d) {
        return d == null || d.isNaN() || d < 0 ? JSONObject.NULL : Math.round(d * 10) / 10.0;
    }

    /** Collections du ramasse-miettes depuis l'appel precedent : {nombre, ms} (0 au premier appel). */
    public static synchronized long[] gcDepuisPrecedent() {
        long n = 0, ms = 0;
        for (GarbageCollectorMXBean g : ManagementFactory.getGarbageCollectorMXBeans()) {
            n += Math.max(0, g.getCollectionCount());
            ms += Math.max(0, g.getCollectionTime());
        }
        long[] r = gcNombrePrecedent < 0 ? new long[] { 0, 0 }
                : new long[] { Math.max(0, n - gcNombrePrecedent), Math.max(0, ms - gcMsPrecedent) };
        gcNombrePrecedent = n;
        gcMsPrecedent = ms;
        return r;
    }

    /** Temps d'une ecriture synchronisee de 4 Ko dans le dossier (ms), null si elle echoue. */
    public static Double ecritureDisqueMs(Path dossier) {
        Path f = dossier.resolve(".garde-ecriture.tmp");
        long t0 = System.nanoTime();
        try {
            Files.createDirectories(dossier);
            try (FileChannel c = FileChannel.open(f, StandardOpenOption.CREATE, StandardOpenOption.WRITE,
                    StandardOpenOption.TRUNCATE_EXISTING)) {
                c.write(ByteBuffer.allocate(4096));
                c.force(true);
            }
            return (System.nanoTime() - t0) / 1_000_000.0;
        } catch (IOException | RuntimeException e) {
            return null;
        } finally {
            try {
                Files.deleteIfExists(f);
            } catch (IOException e) {
                /* reste pour la minute suivante */
            }
        }
    }

    /** Disque libre (Mo) du volume du dossier, null si inconnu. */
    public static Long disqueLibreMo(Path dossier) {
        try {
            Path p = dossier.toAbsolutePath();
            while (p != null && !Files.exists(p)) {
                p = p.getParent();
            }
            return p == null ? null : Files.getFileStore(p).getUsableSpace() / MO;
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }
}
