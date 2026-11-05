package rest.service.impl.securite;

import java.io.FilterOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * ARCHIVE DE SAUVEGARDE CHIFFREE (cas 4, lot 4.C, S6) : meme format que outils/officine/chiffrement-archives.ps1, pour
 * que la sauvegarde integree, les scripts de l'officine et l'essai de restauration lisent les memes fichiers.
 *
 * <pre>
 *  8 octets  "PRSTAES1"
 *  4 octets  iterations PBKDF2 (gros-boutien)
 * 16 octets  sel
 * 16 octets  vecteur d'initialisation
 *  n octets  AES-256-CBC (bourrage PKCS7) du contenu
 *  8 octets  longueur du contenu en clair (gros-boutien)
 * 32 octets  HMAC-SHA256 de tout ce qui precede
 * </pre>
 *
 * Cles : PBKDF2-HMAC-SHA256(cle d'archive en UTF-8, sel, iterations) sur 64 octets, 32 pour AES puis 32 pour le HMAC.
 * Le HMAC est verifie a la fin de la lecture : un contenu lu avant la fin n'est tenu pour bon qu'une fois le flux ferme
 * sans erreur. Aucune valeur de cle ne sort d'ici (ni message, ni journal).
 */
public final class ArchiveChiffree {

    public static final String EXTENSION = ".aes";
    static final byte[] MAGIE = "PRSTAES1".getBytes(StandardCharsets.US_ASCII);
    static final int ITERATIONS = 200_000;
    static final int ENTETE = 8 + 4 + 16 + 16;
    static final int QUEUE = 8 + 32;
    private static final SecureRandom ALEA = new SecureRandom();

    private ArchiveChiffree() {
    }

    /** Forme canonique d'une cle d'archive : sans espaces (la casse et les tirets comptent). */
    public static String normaliser(String cle) {
        return cle == null ? "" : cle.replaceAll("\\s", "");
    }

    static byte[][] cles(char[] cle, byte[] sel, int iterations) throws IOException {
        try {
            SecretKeyFactory f = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            PBEKeySpec spec = new PBEKeySpec(normaliser(new String(cle)).toCharArray(), sel, iterations, 512);
            byte[] k = f.generateSecret(spec).getEncoded();
            spec.clearPassword();
            byte[][] r = { Arrays.copyOfRange(k, 0, 32), Arrays.copyOfRange(k, 32, 64) };
            Arrays.fill(k, (byte) 0);
            return r;
        } catch (java.security.GeneralSecurityException e) {
            throw new IOException("Dérivation de la clé d'archive impossible : " + e.getClass().getSimpleName());
        }
    }

    static byte[] entier(long v, int n) {
        byte[] b = new byte[n];
        for (int i = n - 1; i >= 0; i--) {
            b[i] = (byte) (v & 0xFF);
            v >>>= 8;
        }
        return b;
    }

    static long entier(byte[] b, int depart, int n) {
        long v = 0;
        for (int i = 0; i < n; i++) {
            v = (v << 8) | (b[depart + i] & 0xFF);
        }
        return v;
    }

    /** Le fichier commence par la marque d'une archive chiffree. */
    public static boolean estChiffree(Path f) {
        try (InputStream in = Files.newInputStream(f)) {
            byte[] m = new byte[MAGIE.length];
            int n = in.read(m);
            return n == MAGIE.length && Arrays.equals(m, MAGIE);
        } catch (IOException e) {
            return false;
        }
    }

    /** Longueur du contenu en clair, notee en queue ; -1 si le fichier n'est pas une archive chiffree. */
    public static long longueurClaire(Path f) throws IOException {
        if (!estChiffree(f) || Files.size(f) < ENTETE + QUEUE) {
            return -1;
        }
        try (java.io.RandomAccessFile r = new java.io.RandomAccessFile(f.toFile(), "r")) {
            r.seek(r.length() - QUEUE);
            byte[] q = new byte[8];
            r.readFully(q);
            return entier(q, 0, 8);
        }
    }

    /* ============================================================================================ ecriture */

    /** Flux qui chiffre ce qu'on y ecrit vers {@code brut} ; la queue (longueur, HMAC) part a la fermeture. */
    public static OutputStream chiffrer(OutputStream brut, char[] cle) throws IOException {
        return new Ecriture(brut, cle);
    }

    private static final class Ecriture extends FilterOutputStream {
        private final Cipher cipher;
        private final Mac mac;
        private long longueur;
        private boolean ferme;

        Ecriture(OutputStream brut, char[] cle) throws IOException {
            super(brut);
            byte[] sel = new byte[16], iv = new byte[16];
            ALEA.nextBytes(sel);
            ALEA.nextBytes(iv);
            byte[][] k = cles(cle, sel, ITERATIONS);
            try {
                cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
                cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(k[0], "AES"), new IvParameterSpec(iv));
                mac = Mac.getInstance("HmacSHA256");
                mac.init(new SecretKeySpec(k[1], "HmacSHA256"));
            } catch (java.security.GeneralSecurityException e) {
                throw new IOException("Chiffrement indisponible : " + e.getClass().getSimpleName());
            } finally {
                Arrays.fill(k[0], (byte) 0);
                Arrays.fill(k[1], (byte) 0);
            }
            byte[] entete = new byte[ENTETE];
            System.arraycopy(MAGIE, 0, entete, 0, 8);
            System.arraycopy(entier(ITERATIONS, 4), 0, entete, 8, 4);
            System.arraycopy(sel, 0, entete, 12, 16);
            System.arraycopy(iv, 0, entete, 28, 16);
            out.write(entete);
            mac.update(entete);
        }

        @Override
        public void write(int b) throws IOException {
            write(new byte[] { (byte) b }, 0, 1);
        }

        @Override
        public void write(byte[] b, int off, int len) throws IOException {
            if (len <= 0) {
                return;
            }
            longueur += len;
            byte[] c = cipher.update(b, off, len);
            if (c != null && c.length > 0) {
                mac.update(c);
                out.write(c);
            }
        }

        @Override
        public void close() throws IOException {
            if (ferme) {
                return;
            }
            ferme = true;
            try {
                byte[] fin = cipher.doFinal();
                mac.update(fin);
                out.write(fin);
                byte[] q = entier(longueur, 8);
                mac.update(q);
                out.write(q);
                out.write(mac.doFinal());
            } catch (java.security.GeneralSecurityException e) {
                throw new IOException("Chiffrement interrompu : " + e.getClass().getSimpleName());
            } finally {
                super.close();
            }
        }
    }

    /* ============================================================================================ lecture */

    /**
     * Flux qui dechiffre {@code brut}. IOException « clé d'archive incorrecte ou archive altérée » a la fin si le HMAC
     * ou le bourrage ne correspondent pas (la fin du flux est le moment de la verification).
     */
    public static InputStream dechiffrer(InputStream brut, char[] cle) throws IOException {
        return new Lecture(brut, cle);
    }

    public static final String ALTEREE = "Clé d'archive incorrecte ou archive altérée.";

    private static final class Lecture extends InputStream {
        private final InputStream in;
        private final Cipher cipher;
        private final Mac mac;
        /** octets lus de {@code in} pas encore traites : les {@link #QUEUE} derniers du flux sont la queue */
        private final byte[] attente = new byte[QUEUE + (1 << 16)];
        private int enAttente;
        private byte[] clair = new byte[0];
        private int position;
        private boolean fini, verifie;
        private long longueur;

        Lecture(InputStream brut, char[] cle) throws IOException {
            this.in = brut;
            byte[] entete = new byte[ENTETE];
            int lu = 0;
            while (lu < ENTETE) {
                int n = in.read(entete, lu, ENTETE - lu);
                if (n < 0) {
                    throw new IOException("Archive chiffrée tronquée.");
                }
                lu += n;
            }
            if (!Arrays.equals(Arrays.copyOf(entete, 8), MAGIE)) {
                throw new IOException("Ce fichier n'est pas une archive chiffrée par Prestige.");
            }
            int iterations = (int) entier(entete, 8, 4);
            byte[][] k = cles(cle, Arrays.copyOfRange(entete, 12, 28), iterations);
            try {
                cipher = Cipher.getInstance("AES/CBC/PKCS5Padding");
                cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(k[0], "AES"),
                        new IvParameterSpec(Arrays.copyOfRange(entete, 28, 44)));
                mac = Mac.getInstance("HmacSHA256");
                mac.init(new SecretKeySpec(k[1], "HmacSHA256"));
            } catch (java.security.GeneralSecurityException e) {
                throw new IOException("Déchiffrement indisponible : " + e.getClass().getSimpleName());
            } finally {
                Arrays.fill(k[0], (byte) 0);
                Arrays.fill(k[1], (byte) 0);
            }
            mac.update(entete);
        }

        /** Remplit {@link #clair} avec la suite du contenu ; false a la fin (queue verifiee). */
        private boolean suite() throws IOException {
            if (fini) {
                return false;
            }
            int n = in.read(attente, enAttente, attente.length - enAttente);
            if (n < 0) {
                fini = true;
                if (enAttente < QUEUE) {
                    throw new IOException("Archive chiffrée tronquée.");
                }
                int chiffre = enAttente - QUEUE;
                byte[] fin;
                try {
                    mac.update(attente, 0, chiffre);
                    fin = cipher.doFinal(attente, 0, chiffre);
                } catch (java.security.GeneralSecurityException e) {
                    throw new IOException(ALTEREE);
                }
                longueur += fin.length;
                mac.update(attente, chiffre, 8);
                byte[] attendu = mac.doFinal();
                long annoncee = entier(attente, chiffre, 8);
                if (!MessageDigest.isEqual(attendu, Arrays.copyOfRange(attente, chiffre + 8, chiffre + QUEUE))
                        || annoncee != longueur) {
                    throw new IOException(ALTEREE);
                }
                verifie = true;
                clair = fin;
                position = 0;
                return fin.length > 0;
            }
            enAttente += n;
            int traitable = enAttente - QUEUE;
            if (traitable <= 0) {
                clair = new byte[0];
                position = 0;
                return true;
            }
            traitable -= traitable % 16;
            mac.update(attente, 0, traitable);
            byte[] c = cipher.update(attente, 0, traitable);
            System.arraycopy(attente, traitable, attente, 0, enAttente - traitable);
            enAttente -= traitable;
            clair = c == null ? new byte[0] : c;
            longueur += clair.length;
            position = 0;
            return true;
        }

        @Override
        public int read() throws IOException {
            byte[] b = new byte[1];
            int n = read(b, 0, 1);
            return n < 0 ? -1 : b[0] & 0xFF;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (len == 0) {
                return 0;
            }
            while (position >= clair.length) {
                if (!suite()) {
                    return -1;
                }
            }
            int n = Math.min(len, clair.length - position);
            System.arraycopy(clair, position, b, off, n);
            position += n;
            return n;
        }

        /** Lit jusqu'au bout pour verifier le HMAC meme si l'appelant s'arrete avant ; puis ferme le flux brut. */
        @Override
        public void close() throws IOException {
            try {
                if (!verifie) {
                    byte[] poubelle = new byte[1 << 16];
                    while (read(poubelle, 0, poubelle.length) >= 0) {
                        // la verification se fait a la fin
                    }
                }
            } finally {
                in.close();
            }
        }
    }
}
