package util;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Properties;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;

/**
 * Compte expediteur des e-mails (cles email et password de dicisms.properties), cherche dans tous les fichiers ou une
 * officine a pu les poser, et non dans le seul fichier lu au demarrage.
 * <p>
 * Le fichier lu par Payara depend de son mode de lancement : depuis la session d'un utilisateur, Documents de son
 * profil (s'il existe), sinon le dossier de configuration (D:\prestige\config) ; en service Windows, le profil est
 * celui du systeme, sans Documents, donc le dossier de configuration. Des cles posees dans l'autre fichier n'etaient
 * jamais vues : « Expediteur des e-mails non configure ».
 * <p>
 * Ordre des candidats (le premier qui porte les deux cles l'emporte, aucune regression la ou cela marchait deja) : le
 * fichier lu au demarrage, Documents du profil de Payara, le dossier de configuration, puis Documents des autres
 * profils du poste (le plus recemment modifie d'abord). Le mot de passe n'est jamais journalise ni affiche.
 */
public final class ExpediteurMail {

    static final String FICHIER = "dicisms.properties";

    private final String email;
    private final String password;
    private final String smtpHost;
    private final String protocol;
    private final Path fichier;

    private ExpediteurMail(String email, String password, String smtpHost, String protocol, Path fichier) {
        this.email = email;
        this.password = password;
        this.smtpHost = smtpHost;
        this.protocol = protocol;
        this.fichier = fichier;
    }

    public String getEmail() {
        return email;
    }

    public String getPassword() {
        return password;
    }

    /** Serveur SMTP du meme fichier, ou null s'il n'y est pas : le compte et son serveur vont ensemble. */
    public String getSmtpHost() {
        return smtpHost;
    }

    public String getProtocol() {
        return protocol;
    }

    public Path getFichier() {
        return fichier;
    }

    /** Jamais le mot de passe. */
    @Override
    public String toString() {
        return "ExpediteurMail[" + fichier + "]";
    }

    /**
     * Fichiers candidats, dans l'ordre, sans doublon.
     *
     * @param lu
     *            fichier lu au demarrage (peut etre null)
     * @param userHome
     *            profil de Payara (user.home)
     * @param dossierConfig
     *            dossier de configuration (D:\prestige\config)
     * @param dossierProfils
     *            dossier des profils du poste (C:\Users), ou null
     */
    public static List<Path> candidats(Path lu, Path userHome, Path dossierConfig, Path dossierProfils) {
        Set<Path> c = new LinkedHashSet<>();
        if (lu != null) {
            c.add(norme(lu));
        }
        if (userHome != null) {
            c.add(norme(userHome.resolve("Documents").resolve(FICHIER)));
        }
        if (dossierConfig != null) {
            c.add(norme(dossierConfig.resolve(FICHIER)));
        }
        c.addAll(autresProfils(dossierProfils));
        return new ArrayList<>(c);
    }

    private static Path norme(Path p) {
        return p.toAbsolutePath().normalize();
    }

    /** Documents/dicisms.properties de chaque profil du poste, le plus recemment modifie d'abord. */
    private static List<Path> autresProfils(Path dossierProfils) {
        List<Path> l = new ArrayList<>();
        if (dossierProfils == null || !Files.isDirectory(dossierProfils)) {
            return l;
        }
        try (DirectoryStream<Path> profils = Files.newDirectoryStream(dossierProfils)) {
            for (Path profil : profils) {
                Path f = profil.resolve("Documents").resolve(FICHIER);
                if (Files.isRegularFile(f)) {
                    l.add(norme(f));
                }
            }
        } catch (IOException | RuntimeException e) {
            return l;
        }
        l.sort(Comparator.comparingLong(ExpediteurMail::date).reversed().thenComparing(Comparator.naturalOrder()));
        return l;
    }

    private static long date(Path p) {
        try {
            return Files.getLastModifiedTime(p).toMillis();
        } catch (IOException e) {
            return 0L;
        }
    }

    /** Premier candidat qui porte les deux cles email et password, ou null. */
    public static ExpediteurMail trouver(List<Path> candidats) {
        for (Path f : candidats == null ? Collections.<Path> emptyList() : candidats) {
            Properties p = lire(f);
            if (p == null) {
                continue;
            }
            String email = StringUtils.trimToEmpty(p.getProperty("email"));
            String password = StringUtils.defaultString(p.getProperty("password"));
            if (AppParameters.expediteurConfigure(email, password)) {
                return new ExpediteurMail(email, password, StringUtils.trimToNull(p.getProperty("smtphost")),
                        StringUtils.trimToNull(p.getProperty("protocol")), f);
            }
        }
        return null;
    }

    private static Properties lire(Path f) {
        if (f == null || !Files.isRegularFile(f) || !Files.isReadable(f)) {
            return null;
        }
        Properties p = new Properties();
        try (InputStream in = Files.newInputStream(f)) {
            p.load(in);
            return p;
        } catch (IOException | RuntimeException e) {
            return null;
        }
    }

    /**
     * Dossier des profils du poste : parent du profil public (variable PUBLIC, C:\Users\Public), sinon
     * %SystemDrive%\Users ; null hors Windows.
     */
    public static Path dossierProfils() {
        String os = System.getProperty("os.name");
        if (os == null || !os.toLowerCase().contains("windows")) {
            return null;
        }
        String pub = System.getenv("PUBLIC");
        if (StringUtils.isNotBlank(pub)) {
            Path parent = Paths.get(pub).getParent();
            if (parent != null) {
                return parent;
            }
        }
        String disque = StringUtils.defaultIfBlank(System.getenv("SystemDrive"), "C:");
        return Paths.get(disque + "\\Users");
    }

    /** Candidats de ce poste, calcules comme au demarrage. */
    public static List<Path> candidatsDuPoste(String lu) {
        return candidats(StringUtils.isBlank(lu) ? null : Paths.get(lu), Paths.get(System.getProperty("user.home")),
                StockageDisque.sousDossier("config"), dossierProfils());
    }
}
