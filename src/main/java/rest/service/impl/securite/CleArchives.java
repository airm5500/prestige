package rest.service.impl.securite;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import com.sun.jna.platform.win32.Crypt32Util;
import com.sun.jna.platform.win32.WinCrypt;

/**
 * CLE DES ARCHIVES DE SAUVEGARDE (cas 4, lot 4.C, Q4.3) : fichier ecrit par outils/officine/7-cle-archives.ps1,
 * C:\ProgramData\Prestige\archives.cle par defaut ({@link #CLE_FICHIER} pour un autre chemin), lignes de commentaire
 * (empreinte publique, date) puis la cle chiffree par DPAPI (portee machine) en base64 : lisible sur ce poste
 * seulement, par SYSTEM, les administrateurs et le compte de Payara. La cle elle-meme est gardee par le pharmacien hors
 * du serveur ; elle n'apparait jamais dans un message, un journal ou une reponse. Sans fichier, la sauvegarde integree
 * ecrit ses archives en clair et le dit.
 */
public final class CleArchives {

    public static final String CLE_FICHIER = "KEY_SECURITE_FICHIER_CLE_ARCHIVES";
    public static final String ENTETE = "# Prestige : cle des archives chiffree (DPAPI)";
    private static final Pattern EMPREINTE = Pattern.compile("(?m)^#\\s*empreinte:\\s*(\\w+)");
    private static final Pattern INSTALLEE = Pattern.compile("(?m)^#\\s*installee le:\\s*([^\\r\\n]+)");
    private static final boolean WINDOWS = File.separatorChar == '\\';

    private CleArchives() {
    }

    /** Etat lisible sans dechiffrer : fichier present, empreinte publique, date d'installation. */
    public static final class Etat {
        public final Path fichier;
        public final boolean presente;
        public final String empreinte, installeeLe;

        Etat(Path fichier, boolean presente, String empreinte, String installeeLe) {
            this.fichier = fichier;
            this.presente = presente;
            this.empreinte = empreinte;
            this.installeeLe = installeeLe;
        }
    }

    public static Path fichier(String parametre) {
        if (StringUtils.isNotBlank(parametre)) {
            return Paths.get(parametre.trim());
        }
        if (WINDOWS) {
            String pd = StringUtils.defaultIfBlank(System.getenv("ProgramData"), "C:\\ProgramData");
            return Paths.get(pd, "Prestige", "archives.cle");
        }
        return Paths.get("/etc/prestige/archives.cle");
    }

    public static Etat etat(Path f) {
        if (f == null || !Files.isRegularFile(f)) {
            return new Etat(f, false, "", "");
        }
        try {
            String texte = new String(Files.readAllBytes(f), StandardCharsets.UTF_8);
            Matcher e = EMPREINTE.matcher(texte), d = INSTALLEE.matcher(texte);
            return new Etat(f, true, e.find() ? e.group(1) : "", d.find() ? d.group(1).trim() : "");
        } catch (Exception e) {
            return new Etat(f, true, "", "");
        }
    }

    /** Empreinte publique d'une cle : 8 hexadecimaux de SHA-256 de sa forme canonique (ne revele pas la cle). */
    public static String empreinte(char[] cle) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256")
                    .digest(ArchiveChiffree.normaliser(new String(cle)).getBytes(StandardCharsets.UTF_8));
            StringBuilder s = new StringBuilder();
            for (int i = 0; i < 4; i++) {
                s.append(String.format("%02X", h[i]));
            }
            return s.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            return "";
        }
    }

    /**
     * La cle du serveur, dechiffree par DPAPI. IllegalStateException sans aucun secret si le fichier manque ou n'est
     * pas dechiffrable sur ce poste par ce compte.
     */
    public static char[] lire(Path f) {
        if (f == null || !Files.isRegularFile(f)) {
            throw new IllegalStateException("Clé des archives absente : " + f
                    + " (à installer par outils\\officine\\7-cle-archives.ps1 -Installer).");
        }
        String texte;
        try {
            texte = new String(Files.readAllBytes(f), StandardCharsets.UTF_8);
        } catch (Exception e) {
            throw new IllegalStateException("Clé des archives illisible : " + f + " (" + e.getClass().getSimpleName()
                    + ") : le compte du serveur doit pouvoir la lire.");
        }
        StringBuilder b64 = new StringBuilder();
        for (String l : texte.split("\\r?\\n")) {
            String t = l.trim();
            if (!t.isEmpty() && !t.startsWith("#")) {
                b64.append(t);
            }
        }
        byte[] bloc;
        try {
            bloc = Base64.getDecoder().decode(b64.toString());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException(
                    "Le fichier " + f + " n'est pas une clé des archives écrite par 7-cle-archives.ps1.");
        }
        if (!WINDOWS) {
            throw new IllegalStateException("La clé des archives " + f + " est chiffrée pour Windows (DPAPI).");
        }
        try {
            byte[] clair = Crypt32Util.cryptUnprotectData(bloc);
            char[] c = new String(clair, StandardCharsets.UTF_8).toCharArray();
            Arrays.fill(clair, (byte) 0);
            return c;
        } catch (Throwable e) {
            throw new IllegalStateException("La clé des archives " + f
                    + " n'est pas déchiffrable par le compte du serveur sur ce poste (" + e.getClass().getSimpleName()
                    + ") : relancez 7-cle-archives.ps1 -Installer -Remplacer avec la clé gardée par le pharmacien.");
        }
    }

    /** Contenu d'un fichier de cle (en-tete, empreinte, date, bloc DPAPI en base64). Windows ; sert aux tests. */
    public static String chiffrer(char[] cle, String installeeLe) {
        if (!WINDOWS) {
            throw new IllegalStateException("Chiffrement DPAPI disponible sous Windows seulement.");
        }
        byte[] bloc = Crypt32Util.cryptProtectData(
                ArchiveChiffree.normaliser(new String(cle)).getBytes(StandardCharsets.UTF_8), null,
                WinCrypt.CRYPTPROTECT_LOCAL_MACHINE, IdentifiantsBaseService.DESCRIPTION_DPAPI, null);
        return ENTETE + "\r\n# empreinte: " + empreinte(cle) + "\r\n# installee le: " + installeeLe + "\r\n"
                + Base64.getEncoder().encodeToString(bloc) + "\r\n";
    }

    /** Comparaison a temps constant d'une cle saisie avec celle du serveur (formes canoniques). */
    public static boolean identique(char[] saisie, char[] serveur) {
        byte[] a = ArchiveChiffree.normaliser(new String(saisie)).getBytes(StandardCharsets.UTF_8);
        byte[] b = ArchiveChiffree.normaliser(new String(serveur)).getBytes(StandardCharsets.UTF_8);
        boolean r = MessageDigest.isEqual(a, b);
        Arrays.fill(a, (byte) 0);
        Arrays.fill(b, (byte) 0);
        return r;
    }
}
