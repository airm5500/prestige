package rest;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import org.junit.jupiter.api.Test;
import util.vente.EtatsSaisieVente;

/**
 * Contre-verification Codex du point 9 (6) : chaque geste du journal des ventes en saisie a un libelle, au serveur
 * (PDF, CSV, filtre des gestes) et a l'ecran (JournalSaisieVente.js). Un geste ajoute sans libelle apparaissait en code
 * brut et manquait au filtre.
 */
class LibellesGestesJournalTest {

    @Test
    void chaqueGesteAUnLibelleAuServeurEtALEcran() throws Exception {
        String ecran = new String(
                Files.readAllBytes(Paths.get("src/main/webapp/general/app/view/vente/JournalSaisieVente.js")),
                StandardCharsets.UTF_8);
        for (EtatsSaisieVente.Geste g : EtatsSaisieVente.Geste.values()) {
            assertTrue(VenteSaisieRessource.GESTES.containsKey(g.name()), "libelle serveur manquant : " + g);
            assertTrue(ecran.contains(g.name() + ":"), "libelle ecran manquant : " + g);
        }
    }
}
