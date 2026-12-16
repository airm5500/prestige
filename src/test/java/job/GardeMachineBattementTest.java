package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.util.List;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import rest.service.impl.serveur.GardeJournal;
import rest.service.impl.serveur.JournalJour;

/**
 * Battement du gardien (GardeMachine, 16/12) hors du conteneur : services absents, comme apres une coupure. Le
 * battement ne laisse sortir aucune exception, note la minute (pool absent : erreur, pas une coupure), et ne relance
 * pas une mesure deja en cours ; hors de Payara, il n'ecrit rien dans le dossier courant.
 */
class GardeMachineBattementTest {

    private static final String RACINE = "com.sun.aas.instanceRoot";

    @Test
    void horsDePayaraAucuneEcritureDansLeDossierCourant() {
        String avant = System.getProperty(RACINE);
        System.clearProperty(RACINE);
        try {
            Path f = JournalJour.fichier(Paths.get("logs"), GardeJournal.PREFIXE, LocalDate.now());
            boolean existait = Files.exists(f);
            new GardeMachine().minute();
            new GardeMachine().rapportDeLaVeille();
            assertEquals(existait, Files.exists(f), "aucun journal du gardien cree dans le dossier courant");
        } finally {
            if (avant != null) {
                System.setProperty(RACINE, avant);
            }
        }
    }

    @Test
    void battementSansServicesNoteLaMinuteSansException(@TempDir Path domaine) throws Exception {
        String avant = System.getProperty(RACINE);
        System.setProperty(RACINE, domaine.toString());
        try {
            GardeMachine g = new GardeMachine();
            for (int i = 0; i < 3; i++) {
                g.minute();
            }
            Path f = JournalJour.fichier(domaine.resolve("logs"), GardeJournal.PREFIXE, LocalDate.now());
            assertTrue(Files.exists(f), "journal du jour dans logs/ du domaine");
            List<String> lignes = Files.readAllLines(f, StandardCharsets.UTF_8);
            assertEquals(3, lignes.size(), "une ligne par battement");
            for (String l : lignes) {
                JSONObject o = new JSONObject(l);
                assertEquals("mesure", o.getString("type"));
                assertEquals("erreur", o.getString("base"), "pool absent : erreur, pas une coupure");
                assertFalse(l.contains("jdbc"), "aucun detail de connexion");
            }
        } finally {
            if (avant == null) {
                System.clearProperty(RACINE);
            } else {
                System.setProperty(RACINE, avant);
            }
        }
    }
}
