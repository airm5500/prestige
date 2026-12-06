package essai;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.CountDownLatch;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.junit.jupiter.api.io.TempDir;

/**
 * Retour du 06/12 : la construction s'arretait parce qu'un programme (antivirus, indexation) tenait un instant un
 * fichier d'un dossier @TempDir au moment ou JUnit le supprimait (« Failed to delete temp directory ... &lt;root&gt;,
 * src »). On reproduit la meme chose : un fichier de src/ reste ouvert 1,5 s apres la fin du test (sous Windows, un
 * fichier ouvert ne peut pas etre supprime). Avant la correction, ce test finit en erreur ; apres, le dossier est
 * supprime des que le fichier est rendu.
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
public class DossierEssaiTenuTest {

    private static Path dossierDuPremierTest;

    @Test
    @Order(1)
    public void fichierTenuApresLaFinDuTest(@TempDir Path essai) throws Exception {
        dossierDuPremierTest = essai;
        Path src = Files.createDirectories(essai.resolve("src"));
        Path js = src.resolve("serveur.js");
        Files.write(js, "// essai".getBytes(StandardCharsets.UTF_8));
        CountDownLatch ouvert = new CountDownLatch(1);
        Thread tenant = new Thread(() -> {
            try (InputStream in = new FileInputStream(js.toFile())) {
                ouvert.countDown();
                Thread.sleep(1500);
            } catch (IOException | InterruptedException e) {
                ouvert.countDown();
            }
        }, "programme-qui-tient-le-fichier");
        tenant.setDaemon(true);
        tenant.start();
        ouvert.await();
        assertTrue(Files.exists(js));
    }

    @Test
    @Order(2)
    public void dossierSupprimeUneFoisLeFichierRendu() {
        assertNotNull(dossierDuPremierTest, "le premier test a cree son dossier");
        assertFalse(Files.exists(dossierDuPremierTest), "dossier du premier test supprime : " + dossierDuPremierTest);
    }

    @Test
    @Order(3)
    public void repriseBorneeParLeDelai(@TempDir Path essai) throws Exception {
        Path f = essai.resolve("tenu.txt");
        Files.write(f, new byte[] { 1 });
        try (InputStream in = new FileInputStream(f.toFile())) {
            long debut = System.currentTimeMillis();
            boolean supprime = DossiersEssaiTemporaires.supprimerAvecReprise(essai, 300);
            long duree = System.currentTimeMillis() - debut;
            if (System.getProperty("os.name", "").toLowerCase().contains("win")) {
                assertFalse(supprime, "fichier encore tenu : pas de suppression");
                assertTrue(duree >= 300 && duree < 3000, "reprise bornee par le delai : " + duree + " ms");
            }
        }
        assertTrue(DossiersEssaiTemporaires.supprimerAvecReprise(essai, 2000), "fichier rendu : supprime");
        assertFalse(Files.exists(essai));
    }
}
