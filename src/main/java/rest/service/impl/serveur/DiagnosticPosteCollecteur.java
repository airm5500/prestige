package rest.service.impl.serveur;

import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Stream;
import org.json.JSONObject;

/**
 * Lance le collecteur de poste embarque dans le WAR, une seule fois a la fois, hors du fil de la requete. Le dernier
 * rapport reste en memoire (et dans logs/diagnostic-poste) jusqu'au suivant.
 */
public final class DiagnosticPosteCollecteur {

    private static final Logger LOG = Logger.getLogger(DiagnosticPosteCollecteur.class.getName());
    public static final long DELAI_MAX_S = 180;
    private static final DateTimeFormatter F = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private static String etat = "aucun";
    private static String debut = "";
    private static String fin = "";
    private static String utilisateur = "";
    private static String texte = "";
    private static String erreur = "";

    private DiagnosticPosteCollecteur() {
    }

    public static boolean windows() {
        return System.getProperty("os.name", "").toLowerCase().contains("win");
    }

    /** Demarre un diagnostic ; faux s'il en tourne deja un. */
    public static synchronized boolean demarrer(String qui) {
        if ("en cours".equals(etat)) {
            return false;
        }
        etat = "en cours";
        debut = LocalDateTime.now().format(F);
        fin = "";
        erreur = "";
        utilisateur = qui == null ? "" : qui;
        try {
            Thread t = new Thread(DiagnosticPosteCollecteur::executer, "diagnostic-poste");
            t.setDaemon(true);
            t.start();
        } catch (RuntimeException | Error e) {
            /* retour de Codex : l'etat ne reste pas bloque si le fil ne demarre pas */
            etat = "echec";
            erreur = "Le diagnostic n'a pas pu demarrer";
            fin = LocalDateTime.now().format(F);
            return false;
        }
        return true;
    }

    public static synchronized JSONObject etat() {
        JSONObject o = new JSONObject().put("etat", etat).put("debut", debut).put("fin", fin)
                .put("utilisateur", utilisateur).put("erreur", erreur).put("windows", windows());
        if ("fini".equals(etat)) {
            o.put("rapport", DiagnosticPosteAnalyse.analyser(texte));
        }
        return o;
    }

    public static synchronized String texte() {
        return "fini".equals(etat) ? DiagnosticPosteAnalyse.texteSur(texte) : "";
    }

    private static synchronized void terminer(String nouvelEtat, String t, String e) {
        etat = nouvelEtat;
        texte = t == null ? "" : t;
        erreur = e == null ? "" : e;
        fin = LocalDateTime.now().format(F);
    }

    static File dossier() {
        String racine = System.getProperty("com.sun.aas.instanceRoot");
        return new File(racine != null ? racine : System.getProperty("java.io.tmpdir"), "logs/diagnostic-poste");
    }

    private static void executer() {
        Path script = null;
        try {
            if (!windows()) {
                terminer("echec", "", "Le diagnostic du poste ne fonctionne que sous Windows");
                return;
            }
            File sortie = dossier();
            Files.createDirectories(sortie.toPath());
            /* dossier propre a ce lancement : aucun rapport plus ancien ne peut etre pris pour le resultat */
            File essai = Files.createTempDirectory(sortie.toPath(), "en-cours-").toFile();
            script = Files.createTempFile("collecter-poste", ".ps1");
            try (InputStream in = DiagnosticPosteCollecteur.class
                    .getResourceAsStream("/diagnostic/collecter-poste.ps1")) {
                if (in == null) {
                    terminer("echec", "", "Collecteur absent du WAR");
                    return;
                }
                Files.copy(in, script, StandardCopyOption.REPLACE_EXISTING);
            }
            long avant = System.currentTimeMillis();
            List<String> cmd = new ArrayList<>(
                    List.of("powershell.exe", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File",
                            script.toString(), "-Mesures", "50", "-Sortie", essai.getAbsolutePath()));
            String instance = System.getProperty("com.sun.aas.instanceRoot");
            if (instance != null) {
                cmd.add("-Domaine");
                cmd.add(instance);
            }
            ProcessBuilder pb = new ProcessBuilder(cmd).redirectErrorStream(true)
                    .redirectOutput(ProcessBuilder.Redirect.DISCARD);
            Process p = pb.start();
            boolean fini;
            try {
                fini = p.waitFor(DELAI_MAX_S, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                fini = false;
            }
            if (!fini) {
                /* retour de Codex : le processus et ses descendants sont arretes, et leur fin attendue */
                p.descendants().forEach(ProcessHandle::destroyForcibly);
                p.destroyForcibly();
                p.waitFor(15, TimeUnit.SECONDS);
                effacer(essai);
                terminer("echec", "", "Diagnostic arrete apres " + DELAI_MAX_S + " s");
                return;
            }
            File rapport = dernier(essai, avant);
            if (rapport != null) {
                File garde = new File(sortie,
                        rapport.getName().replace(".txt", "-" + (System.currentTimeMillis() % 100000) + ".txt"));
                Files.move(rapport.toPath(), garde.toPath(), StandardCopyOption.REPLACE_EXISTING);
                rapport = garde;
            }
            effacer(essai);
            if (rapport == null) {
                terminer("echec", "", "Le collecteur n'a pas ecrit de rapport (code " + p.exitValue() + ")");
                return;
            }
            terminer("fini", new String(Files.readAllBytes(rapport.toPath()), StandardCharsets.UTF_8), "");
            purger(sortie);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "diagnostic du poste : {0}", e.getClass().getSimpleName());
            terminer("echec", "", "Erreur " + e.getClass().getSimpleName());
        } finally {
            if (script != null) {
                try {
                    Files.deleteIfExists(script);
                } catch (Exception ignore) {
                    // fichier temporaire
                }
            }
        }
    }

    static File dernier(File dossier, long depuis) {
        File[] f = dossier.listFiles((d, n) -> n.startsWith("diagnostic-") && n.endsWith(".txt"));
        File meilleur = null;
        if (f != null) {
            for (File x : f) {
                if (x.lastModified() >= depuis - 2000
                        && (meilleur == null || x.lastModified() > meilleur.lastModified())) {
                    meilleur = x;
                }
            }
        }
        return meilleur;
    }

    static void effacer(File d) {
        File[] f = d.listFiles();
        if (f != null) {
            for (File x : f) {
                x.delete();
            }
        }
        d.delete();
    }

    /** Garde les 20 derniers rapports. */
    static void purger(File dossier) {
        try (Stream<Path> s = Files.list(dossier.toPath())) {
            List<Path> l = new ArrayList<>();
            s.filter(x -> x.getFileName().toString().matches("diagnostic-.*\\.txt") && Files.isRegularFile(x))
                    .forEach(l::add);
            l.sort((a, b) -> Long.compare(b.toFile().lastModified(), a.toFile().lastModified()));
            for (int i = 20; i < l.size(); i++) {
                Files.deleteIfExists(l.get(i));
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "purge des diagnostics", e);
        }
    }
}
