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
import java.util.Locale;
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
 * Ordre : d'abord les fichiers prioritaires (le fichier lu au demarrage, l'emplacement historique du profil de Payara,
 * le dossier de configuration) : le premier qui porte les deux cles l'emporte, aucune regression la ou cela marchait
 * deja. Sinon seulement, Documents des autres profils du poste : un seul compte (le meme e-mail partout) est retenu,
 * dans le fichier le plus recent ; deux comptes differents ne sont jamais departages au hasard d'une date, ils sont
 * signales. Le serveur SMTP vient du fichier retenu (ou ses valeurs par defaut), jamais d'un autre fichier. Le mot de
 * passe n'est jamais journalise ni affiche.
 */
public final class ExpediteurMail {

    static final String FICHIER = "dicisms.properties";
    /** Valeurs par defaut d'AppParameters, celles qu'aurait le fichier retenu s'il avait ete lu au demarrage. */
    static final String SMTP_DEFAUT = "smtp.gmail.com";
    static final String PROTOCOLE_DEFAUT = "smtps";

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

    /** Serveur SMTP du fichier retenu, ou null s'il n'y est pas. */
    public String getSmtpHost() {
        return smtpHost;
    }

    public String getProtocol() {
        return protocol;
    }

    /** Serveur SMTP du fichier retenu, ou celui par defaut : le compte et son serveur vont ensemble. */
    public String smtpHostOuDefaut() {
        return smtpHost != null ? smtpHost : SMTP_DEFAUT;
    }

    public String protocolOuDefaut() {
        return protocol != null ? protocol : PROTOCOLE_DEFAUT;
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
     * Emplacement historique du fichier dans un profil : Documents sous Windows, Home ailleurs (comme AppParameters).
     */
    public static Path historique(Path userHome) {
        String os = System.getProperty("os.name");
        boolean windows = os != null && os.toLowerCase(Locale.ROOT).contains("windows");
        return norme(userHome.resolve(windows ? "Documents" : "Home").resolve(FICHIER));
    }

    /** Fichiers prioritaires, dans l'ordre, sans doublon (chacun peut etre null). */
    public static List<Path> prioritaires(Path lu, Path historique, Path dossierConfig) {
        Set<Path> c = new LinkedHashSet<>();
        if (lu != null) {
            c.add(norme(lu));
        }
        if (historique != null) {
            c.add(norme(historique));
        }
        if (dossierConfig != null) {
            c.add(norme(dossierConfig.resolve(FICHIER)));
        }
        return new ArrayList<>(c);
    }

    /** Tous les candidats a la suite : prioritaires, puis profils (diagnostic et tirages de coherence). */
    public static List<Path> candidats(Path lu, Path userHome, Path dossierConfig, Path dossierProfils) {
        Set<Path> c = new LinkedHashSet<>(
                prioritaires(lu, userHome == null ? null : historique(userHome), dossierConfig));
        c.addAll(profils(dossierProfils));
        return new ArrayList<>(c);
    }

    private static Path norme(Path p) {
        return p.toAbsolutePath().normalize();
    }

    /** Documents/dicisms.properties de chaque profil du poste, le plus recemment modifie d'abord. */
    public static List<Path> profils(Path dossierProfils) {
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
            ExpediteurMail e = lire(f);
            if (e != null) {
                return e;
            }
        }
        return null;
    }

    /**
     * Premier prioritaire complet ; sinon, parmi les profils, le compte s'il est unique (fichier le plus recent), null
     * si aucun ou si plusieurs comptes differents (voir {@link #comptesAmbigus}).
     */
    public static ExpediteurMail trouver(List<Path> prioritaires, List<Path> profils) {
        ExpediteurMail e = trouver(prioritaires);
        if (e != null) {
            return e;
        }
        List<ExpediteurMail> complets = complets(profils);
        return complets.isEmpty() || comptes(complets) > 1 ? null : complets.get(0);
    }

    /** Fichiers des profils qui portent des comptes differents (vide si un seul compte ou aucun). */
    public static List<Path> comptesAmbigus(List<Path> profils) {
        List<ExpediteurMail> complets = complets(profils);
        List<Path> l = new ArrayList<>();
        if (comptes(complets) > 1) {
            for (ExpediteurMail e : complets) {
                l.add(e.fichier);
            }
        }
        return l;
    }

    private static List<ExpediteurMail> complets(List<Path> fichiers) {
        List<ExpediteurMail> l = new ArrayList<>();
        for (Path f : fichiers == null ? Collections.<Path> emptyList() : fichiers) {
            ExpediteurMail e = lire(f);
            if (e != null) {
                l.add(e);
            }
        }
        return l;
    }

    private static long comptes(List<ExpediteurMail> l) {
        return l.stream().map(e -> e.email.toLowerCase(Locale.ROOT)).distinct().count();
    }

    private static ExpediteurMail lire(Path f) {
        if (f == null || !Files.isRegularFile(f) || !Files.isReadable(f)) {
            return null;
        }
        Properties p = new Properties();
        try (InputStream in = Files.newInputStream(f)) {
            p.load(in);
        } catch (IOException | RuntimeException e) {
            return null;
        }
        String email = StringUtils.trimToEmpty(p.getProperty("email"));
        String password = StringUtils.defaultString(p.getProperty("password"));
        if (!AppParameters.expediteurConfigure(email, password)) {
            return null;
        }
        return new ExpediteurMail(email, password, StringUtils.trimToNull(p.getProperty("smtphost")),
                StringUtils.trimToNull(p.getProperty("protocol")), f);
    }

    /**
     * Dossier des profils du poste : parent du profil public (variable PUBLIC, C:\Users\Public), sinon
     * %SystemDrive%\Users ; null hors Windows.
     */
    public static Path dossierProfils() {
        String os = System.getProperty("os.name");
        if (os == null || !os.toLowerCase(Locale.ROOT).contains("windows")) {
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

    /** Fichiers prioritaires de ce poste, calcules comme au demarrage. */
    public static List<Path> prioritairesDuPoste(String lu) {
        return prioritaires(StringUtils.isBlank(lu) ? null : Paths.get(lu),
                historique(Paths.get(System.getProperty("user.home"))), StockageDisque.sousDossier("config"));
    }

    /** Documents/dicisms.properties des profils de ce poste. */
    public static List<Path> profilsDuPoste() {
        return profils(dossierProfils());
    }
}
