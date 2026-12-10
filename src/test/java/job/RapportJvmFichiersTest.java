package job;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Support du 08/12 : recherche du hs_err_pid de la session tombee dans les dossiers du serveur (vrais fichiers, date de
 * modification posee). Le rapport d'une relance ratee, ecrit apres la session, n'est pas retenu ; celui de la session
 * l'est, meme si une relance ratee a aussi laisse le sien.
 */
class RapportJvmFichiersTest {

    private static final LocalDateTime SIGNE = LocalDateTime.of(2026, 12, 8, 14, 10);

    private static void poser(Path dossier, String nom, LocalDateTime modifie, long vieS) throws Exception {
        Path f = dossier.resolve(nom);
        Files.write(f,
                ("#\n# There is insufficient memory for the Java Runtime Environment to continue.\n"
                        + "Time: Tue Dec  8 14:31:02 2026 elapsed time: " + vieS + " seconds (x)\n")
                                .getBytes(StandardCharsets.ISO_8859_1));
        f.toFile().setLastModified(modifie.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli());
    }

    @Test
    void relanceRateeSeuleNestPasRetenue(@TempDir Path logs, @TempDir Path domaine) throws Exception {
        poser(domaine, "hs_err_pid4242.log", SIGNE.plusMinutes(21), 2);
        Files.write(logs.resolve("server.log"), "rien".getBytes(StandardCharsets.ISO_8859_1));
        assertFalse(SupportWatchdog.rapportJvmDeLaSession(Arrays.asList(logs, domaine, null), SIGNE));
    }

    @Test
    void rapportDeLaSessionRetenuMemeAvecUneRelanceRatee(@TempDir Path domaine) throws Exception {
        poser(domaine, "hs_err_pid4242.log", SIGNE.plusMinutes(21), 2);
        poser(domaine, "hs_err_pid1717.log", SIGNE.plusMinutes(1), 90000);
        assertTrue(SupportWatchdog.rapportJvmDeLaSession(Arrays.asList(domaine), SIGNE));
    }

    @Test
    void ancienRapportIgnore(@TempDir Path domaine) throws Exception {
        poser(domaine, "hs_err_pid99.log", SIGNE.minusDays(3), 90000);
        assertFalse(SupportWatchdog.rapportJvmDeLaSession(Arrays.asList(domaine), SIGNE));
    }
}
