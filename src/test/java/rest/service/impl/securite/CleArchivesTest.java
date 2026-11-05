package rest.service.impl.securite;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledOnOs;
import org.junit.jupiter.api.condition.OS;

/**
 * Cas 4, lot 4.C : fichier de cle des archives (DPAPI), empreinte publique, messages sans secret ; rapprochement avec
 * le fichier ecrit par 7-cle-archives.ps1.
 */
class CleArchivesTest {

    private static final char[] CLE = "ABCDE-FGHJK-MNPQR-STUVW-XYZ23-45678".toCharArray();

    @Test
    @EnabledOnOs(OS.WINDOWS)
    void chiffreEtRelitParDpapi() throws Exception {
        String contenu = CleArchives.chiffrer(CLE, "2026-11-05 10:00");
        assertTrue(contenu.startsWith(CleArchives.ENTETE + "\r\n"));
        assertFalse(contenu.contains("ABCDE"), "rien en clair");
        Path f = Files.createTempFile("essai-cle", ".cle");
        try {
            Files.write(f, contenu.getBytes(StandardCharsets.UTF_8));
            CleArchives.Etat e = CleArchives.etat(f);
            assertTrue(e.presente);
            assertEquals(CleArchives.empreinte(CLE), e.empreinte);
            assertEquals(8, e.empreinte.length());
            assertEquals("2026-11-05 10:00", e.installeeLe);
            assertArrayEquals(CLE, CleArchives.lire(f));
            assertTrue(
                    CleArchives.identique("ABCDE-FGHJK-MNPQR-STUVW-XYZ23-45678 ".toCharArray(), CleArchives.lire(f)));
            assertFalse(
                    CleArchives.identique("ABCDE-FGHJK-MNPQR-STUVW-XYZ23-45679".toCharArray(), CleArchives.lire(f)));
            assertFalse(CleArchives.identique("abcde-fghjk-mnpqr-stuvw-xyz23-45678".toCharArray(), CleArchives.lire(f)),
                    "la casse compte");
        } finally {
            Files.deleteIfExists(f);
        }
    }

    @Test
    @EnabledOnOs(OS.WINDOWS)
    void blocIllisibleSansSecretDansLeMessage() throws Exception {
        Path f = Files.createTempFile("essai-cle-faux", ".cle");
        try {
            Files.write(f, (CleArchives.ENTETE + "\r\nAAAAQUJD\r\n").getBytes(StandardCharsets.UTF_8));
            IllegalStateException e = assertThrows(IllegalStateException.class, () -> CleArchives.lire(f));
            assertTrue(e.getMessage().contains("-Remplacer"), e.getMessage());
            Files.write(f, "pas du base64 !!".getBytes(StandardCharsets.UTF_8));
            e = assertThrows(IllegalStateException.class, () -> CleArchives.lire(f));
            assertTrue(e.getMessage().contains("7-cle-archives.ps1"), e.getMessage());
        } finally {
            Files.deleteIfExists(f);
        }
    }

    @Test
    void fichierAbsent() {
        Path absent = Paths.get(System.getProperty("java.io.tmpdir"),
                "essai-cle-absente-" + System.nanoTime() + ".cle");
        assertFalse(CleArchives.etat(absent).presente);
        IllegalStateException e = assertThrows(IllegalStateException.class, () -> CleArchives.lire(absent));
        assertTrue(e.getMessage().contains("-Installer"), e.getMessage());
        assertEquals("archives.cle", CleArchives.fichier(null).getFileName().toString());
        assertEquals(Paths.get("D:\\x\\ma.cle"), CleArchives.fichier(" D:\\x\\ma.cle "));
    }

    @Test
    @EnabledOnOs(OS.WINDOWS)
    void memeFichierQueLeScriptDeLOfficine() throws Exception {
        Path script = Paths.get("outils", "officine", "chiffrement-archives.ps1").toAbsolutePath();
        if (!Files.isRegularFile(script)) {
            return;
        }
        Path f = Files.createTempFile("essai-cle-ps", ".cle");
        try {
            Files.deleteIfExists(f);
            Process p = new ProcessBuilder("powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                    "-Command",
                    ". '" + script + "'; Ecrire-CleArchives '" + new String(CLE) + "' '" + f + "' '"
                            + System.getenv("USERDOMAIN") + "\\" + System.getenv("USERNAME")
                            + "'; Write-Output (Empreinte-CleArchives '" + new String(CLE) + "')")
                                    .redirectErrorStream(true).start();
            String sortie = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
            assertEquals(0, p.waitFor(), sortie);
            assertEquals(CleArchives.empreinte(CLE), sortie.replaceAll("(?s).*?(\\w{8})\\s*$", "$1"),
                    "meme empreinte : " + sortie);
            assertEquals(CleArchives.empreinte(CLE), CleArchives.etat(f).empreinte);
            assertArrayEquals(CLE, CleArchives.lire(f), "cle ecrite par PowerShell, relue par Java");
        } finally {
            if (Files.exists(f)) {
                new ProcessBuilder("icacls", f.toString(), "/grant", System.getenv("USERNAME") + ":F").start()
                        .waitFor();
                Files.deleteIfExists(f);
            }
        }
    }
}
