package rest.service.impl.serveur;

import java.io.BufferedReader;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Mesures cote serveur (etape C du plan des sondes, 16/12) : fichier du jour d'un journal local du Payara,
 * {@code logs/<prefixe>-AAAA-MM-JJ.log}, une ligne JSON par evenement. Ecrit sur le disque du poste, jamais en base :
 * il survit aux coupures du reseau entre une caisse et le serveur (capitale, 14 et 15/12), au moment meme ou l'on veut
 * mesurer. Plafond par jour (une ligne « plafond » est posee une seule fois), fichiers gardes {@link #JOURS_GARDES}
 * jours. Rien de nominatif n'y entre : chaque appelant n'ecrit que des champs connus.
 */
public final class JournalJour {

    public static final int JOURS_GARDES = 30;
    public static final long PLAFOND_OCTETS = 20L * 1024 * 1024;
    private static final Pattern PREFIXE = Pattern.compile("[a-z][a-z0-9-]{1,30}");
    private static final Map<String, Object> VERROUS = new ConcurrentHashMap<>();

    private JournalJour() {
    }

    /** Dossier logs du domaine Payara en cours ({@code logs} relatif hors Payara). */
    public static Path dossier() {
        String racine = System.getProperty("com.sun.aas.instanceRoot");
        return racine == null ? Paths.get("logs") : Paths.get(racine, "logs");
    }

    private static String prefixe(String p) {
        if (p == null || !PREFIXE.matcher(p).matches()) {
            throw new IllegalArgumentException("prefixe de journal refuse");
        }
        return p;
    }

    public static Path fichier(Path dossier, String prefixe, LocalDate jour) {
        return dossier.resolve(prefixe(prefixe) + "-" + jour.format(DateTimeFormatter.ISO_LOCAL_DATE) + ".log");
    }

    /** Ligne posee une seule fois quand le plafond du jour est atteint. */
    static String marque(long plafond) {
        return "{\"plafond\":" + plafond + "}";
    }

    /**
     * Ajoute une ligne au fichier du jour ; false si le plafond du jour est atteint (la ligne n'est pas ecrite).
     */
    public static boolean ecrire(Path dossier, String prefixe, LocalDate jour, String ligne) throws IOException {
        return ecrire(dossier, prefixe, jour, ligne, PLAFOND_OCTETS);
    }

    static boolean ecrire(Path dossier, String prefixe, LocalDate jour, String ligne, long plafond) throws IOException {
        if (ligne == null || ligne.indexOf('\n') >= 0 || ligne.indexOf('\r') >= 0) {
            return false;
        }
        Object verrou = VERROUS.computeIfAbsent(prefixe(prefixe), k -> new Object());
        synchronized (verrou) {
            Files.createDirectories(dossier);
            Path f = fichier(dossier, prefixe, jour);
            long taille = Files.exists(f) ? Files.size(f) : 0;
            byte[] o = (ligne + "\n").getBytes(StandardCharsets.UTF_8);
            byte[] m = (marque(plafond) + "\n").getBytes(StandardCharsets.UTF_8);
            if (finitPar(f, taille, m)) {
                return false;
            }
            if (taille + o.length > plafond) {
                Files.write(f, m, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
                return false;
            }
            Files.write(f, o, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
            return true;
        }
    }

    private static boolean finitPar(Path f, long taille, byte[] fin) throws IOException {
        if (taille < fin.length) {
            return false;
        }
        try (java.nio.channels.SeekableByteChannel c = Files.newByteChannel(f)) {
            java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(fin.length);
            c.position(taille - fin.length);
            while (b.hasRemaining() && c.read(b) > 0) {
                /* lecture de la fin */
            }
            return java.util.Arrays.equals(b.array(), fin);
        }
    }

    /** Lignes du jour (sans la ligne « plafond »), vide si le fichier manque ou ne se lit pas. */
    public static List<String> lire(Path dossier, String prefixe, LocalDate jour) {
        List<String> l = new ArrayList<>();
        Path f = fichier(dossier, prefixe, jour);
        if (!Files.isRegularFile(f)) {
            return l;
        }
        try (BufferedReader r = Files.newBufferedReader(f, StandardCharsets.UTF_8)) {
            for (String s = r.readLine(); s != null; s = r.readLine()) {
                s = s.trim();
                if (!s.isEmpty() && !s.startsWith("{\"plafond\":")) {
                    l.add(s);
                }
            }
        } catch (IOException | RuntimeException e) {
            /* fichier illisible : ce qui a ete lu */
        }
        return l;
    }

    /** Vrai si le plafond du jour a ete atteint (fin de journee perdue). */
    public static boolean plafondAtteint(Path dossier, String prefixe, LocalDate jour) {
        Path f = fichier(dossier, prefixe, jour);
        try {
            long t = Files.isRegularFile(f) ? Files.size(f) : 0;
            return finitPar(f, t, (marque(PLAFOND_OCTETS) + "\n").getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            return false;
        }
    }

    /** Efface les fichiers de ce prefixe de plus de {@code jours} jours ; retourne leur nombre. */
    public static int purger(Path dossier, String prefixe, LocalDate aujourdhui, int jours) {
        int n = 0;
        if (!Files.isDirectory(dossier)) {
            return 0;
        }
        Pattern nom = Pattern.compile(Pattern.quote(prefixe(prefixe)) + "-(\\d{4}-\\d{2}-\\d{2})\\.(?:log|json)");
        try (DirectoryStream<Path> ds = Files.newDirectoryStream(dossier, prefixe + "-*")) {
            for (Path p : ds) {
                try {
                    Matcher m = nom.matcher(p.getFileName().toString());
                    if (m.matches() && LocalDate.parse(m.group(1)).isBefore(aujourdhui.minusDays(jours))) {
                        Files.deleteIfExists(p);
                        n++;
                    }
                } catch (IOException | RuntimeException e) {
                    /* fichier suivant */
                }
            }
        } catch (IOException | RuntimeException e) {
            return n;
        }
        return n;
    }
}
