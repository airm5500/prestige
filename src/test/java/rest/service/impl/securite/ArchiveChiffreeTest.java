package rest.service.impl.securite;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Random;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledOnOs;
import org.junit.jupiter.api.condition.OS;

/**
 * Cas 4, lot 4.C : format des archives chiffrees. Test de coherence (aller-retour sur des tailles variees, graine fixe,
 * cle fausse et archive alteree refusees) et test de rapprochement avec le script PowerShell de l'officine : une
 * archive chiffree par chiffrement-archives.ps1 est relue ici, et inversement, octet pour octet.
 */
class ArchiveChiffreeTest {

    private static final char[] CLE = "ABCDE-FGHJK-MNPQR-STUVW-XYZ23-45678".toCharArray();

    private static byte[] chiffrer(byte[] clair, char[] cle) throws IOException {
        ByteArrayOutputStream brut = new ByteArrayOutputStream();
        try (OutputStream out = ArchiveChiffree.chiffrer(brut, cle)) {
            /* ecritures de tailles variees, dont un octet seul */
            int i = 0;
            while (i < clair.length) {
                int n = Math.min(clair.length - i, i % 3 == 0 ? 1 : 7919);
                out.write(clair, i, n);
                i += n;
            }
        }
        return brut.toByteArray();
    }

    private static byte[] dechiffrer(byte[] chiffre, char[] cle) throws IOException {
        ByteArrayOutputStream clair = new ByteArrayOutputStream();
        try (InputStream in = ArchiveChiffree.dechiffrer(new ByteArrayInputStream(chiffre), cle)) {
            byte[] t = new byte[4099];
            int n;
            while ((n = in.read(t)) >= 0) {
                clair.write(t, 0, n);
            }
        }
        return clair.toByteArray();
    }

    @Test
    void allerRetourSurDesTaillesVariees() throws Exception {
        Random alea = new Random(20261105L);
        int[] tailles = { 0, 1, 15, 16, 17, 31, 32, 33, 4095, 4096, 65535, 65536, 65537, 70000, 1 << 20,
                (1 << 20) + 13 };
        for (int t : tailles) {
            byte[] clair = new byte[t];
            alea.nextBytes(clair);
            byte[] chiffre = chiffrer(clair, CLE);
            assertEquals(ArchiveChiffree.ENTETE + (t / 16 + 1) * 16 + ArchiveChiffree.QUEUE, chiffre.length,
                    "taille " + t);
            assertArrayEquals(clair, dechiffrer(chiffre, CLE), "taille " + t);
            /* deux chiffrements du meme contenu different (sel et vecteur tires au sort) */
            assertFalse(java.util.Arrays.equals(chiffre, chiffrer(clair, CLE)), "taille " + t);
        }
    }

    @Test
    void cleEnClairJamaisDansLArchive() throws Exception {
        byte[] clair = "INSERT INTO t_famille VALUES ('x');".getBytes(StandardCharsets.UTF_8);
        String chiffre = new String(chiffrer(clair, CLE), StandardCharsets.ISO_8859_1);
        assertTrue(chiffre.startsWith("PRSTAES1"));
        assertFalse(chiffre.contains("INSERT"));
        assertFalse(chiffre.contains(new String(CLE)));
        assertFalse(chiffre.contains("ABCDE"));
    }

    @Test
    void mauvaiseCleEtArchiveAltereeRefusees() throws Exception {
        byte[] clair = new byte[5000];
        new Random(7).nextBytes(clair);
        byte[] chiffre = chiffrer(clair, CLE);
        IOException e = assertThrows(IOException.class,
                () -> dechiffrer(chiffre, "ABCDE-FGHJK-MNPQR-STUVW-XYZ23-45679".toCharArray()));
        assertEquals(ArchiveChiffree.ALTEREE, e.getMessage());
        for (int position : new int[] { 50, chiffre.length - 1, chiffre.length - 20, chiffre.length - 45 }) {
            byte[] altere = chiffre.clone();
            altere[position] ^= 1;
            assertThrows(IOException.class, () -> dechiffrer(altere, CLE), "octet " + position);
        }
        byte[] tronque = java.util.Arrays.copyOf(chiffre, chiffre.length - 16);
        assertThrows(IOException.class, () -> dechiffrer(tronque, CLE));
        assertThrows(IOException.class,
                () -> dechiffrer("pas une archive du tout, vraiment pas".getBytes(StandardCharsets.UTF_8), CLE));
    }

    @Test
    void espacesIgnoresDansLaCle() throws Exception {
        byte[] clair = "abc".getBytes(StandardCharsets.UTF_8);
        byte[] chiffre = chiffrer(clair, " ABCDE-FGHJK-MNP QR-STUVW-XYZ23-45678 ".toCharArray());
        assertArrayEquals(clair, dechiffrer(chiffre, CLE));
        assertEquals("ABCDE-FGHJK-MNPQR-STUVW-XYZ23-45678",
                ArchiveChiffree.normaliser(" ABCDE-FGHJK-\tMNPQR-STUVW-XYZ23-45678 "));
    }

    @Test
    void estChiffreeEtLongueurClaire() throws Exception {
        Path f = Files.createTempFile("essai-archive", ".aes");
        try {
            byte[] clair = new byte[777];
            Files.write(f, chiffrer(clair, CLE));
            assertTrue(ArchiveChiffree.estChiffree(f));
            assertEquals(777, ArchiveChiffree.longueurClaire(f));
            Files.write(f, "-- MariaDB dump".getBytes(StandardCharsets.UTF_8));
            assertFalse(ArchiveChiffree.estChiffree(f));
            assertEquals(-1, ArchiveChiffree.longueurClaire(f));
        } finally {
            Files.deleteIfExists(f);
        }
    }

    /*
     * ------------------------------------------------------------------------- rapprochement avec le script PowerShell
     */

    private static Path script() {
        Path p = Paths.get("outils", "officine", "chiffrement-archives.ps1").toAbsolutePath();
        return Files.isRegularFile(p) ? p : null;
    }

    private static void powershell(String ordre) throws Exception {
        Process p = new ProcessBuilder("powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                "-Command", ". '" + script() + "'; " + ordre).redirectErrorStream(true).start();
        String sortie = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertEquals(0, p.waitFor(), sortie);
    }

    @Test
    @EnabledOnOs(OS.WINDOWS)
    void memeFormatQueLeScriptDeLOfficine() throws Exception {
        if (script() == null) {
            return;
        }
        Path d = Files.createTempDirectory("essai-archive-ps");
        try {
            byte[] clair = new byte[200_003];
            new Random(42).nextBytes(clair);
            Path source = d.resolve("source.bin");
            Files.write(source, clair);
            /* chiffree par PowerShell, relue par Java */
            Path ps = d.resolve("par-powershell.aes");
            powershell("Chiffrer-Fichier '" + source + "' '" + ps + "' '" + new String(CLE) + "' | Out-Null");
            assertTrue(ArchiveChiffree.estChiffree(ps));
            assertEquals(clair.length, ArchiveChiffree.longueurClaire(ps));
            assertArrayEquals(clair, dechiffrer(Files.readAllBytes(ps), CLE), "PowerShell -> Java");
            /* chiffree par Java, relue par PowerShell */
            Path java = d.resolve("par-java.aes"), relu = d.resolve("relu.bin");
            Files.write(java, chiffrer(clair, CLE));
            powershell("Dechiffrer-Fichier '" + java + "' '" + relu + "' '" + new String(CLE) + "' | Out-Null");
            assertArrayEquals(clair, Files.readAllBytes(relu), "Java -> PowerShell");
            /* PowerShell refuse une mauvaise cle sur une archive Java */
            Process p = new ProcessBuilder("powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                    "-Command", ". '" + script() + "'; Dechiffrer-Fichier '" + java + "' '" + d.resolve("faux.bin")
                            + "' 'ABCDE-FGHJK-MNPQR-STUVW-XYZ23-45679'").redirectErrorStream(true).start();
            String sortie = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
            assertTrue(p.waitFor() != 0 && sortie.contains("incorrecte"), sortie);
            assertFalse(Files.exists(d.resolve("faux.bin")));
        } finally {
            try (java.util.stream.Stream<Path> s = Files.walk(d)) {
                s.sorted(java.util.Comparator.reverseOrder()).forEach(x -> x.toFile().delete());
            }
        }
    }
}
