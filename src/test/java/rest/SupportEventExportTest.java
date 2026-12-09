package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.ApplicationEvent;
import java.time.LocalDateTime;
import org.junit.jupiter.api.Test;

/**
 * Rapport du 26/10, § 19 (SC8) : l'export Excel du journal dit sur quelle version chaque evenement a ete vu en dernier.
 */
class SupportEventExportTest {

    @Test
    void colonneVersionEnFinDeFeuille() {
        String[] entetes = SupportEventRessource.ENTETES_EXPORT;
        assertEquals("Version", entetes[entetes.length - 1]);
        assertEquals("Détail (début)", entetes[entetes.length - 2]);
    }

    private static ApplicationEvent evenement(String niveau, String type, String message) {
        ApplicationEvent e = new ApplicationEvent();
        e.setNiveau(niveau);
        e.setType(type);
        e.setMessageCourt(message);
        return e;
    }

    /** Support d'appaul du 08/12 : le detail des refus Ajax 4xx (avertissements) sort dans l'export. */
    @Test
    void detailDesRefusAjax4xxExporte() {
        assertTrue(SupportEventRessource.detailExporte(evenement("WARN", "AJAX", "Échec Ajax HTTP 400 Bad Request")));
        assertTrue(SupportEventRessource.detailExporte(evenement("WARN", "AJAX", "Échec Ajax HTTP 404 Not Found")));
        assertTrue(SupportEventRessource.detailExporte(evenement("WARN", "AJAX", "Échec Ajax HTTP 409 ")));
        assertTrue(SupportEventRessource.detailExporte(evenement("ERROR", "AJAX", "Échec Ajax HTTP 500 ")));
        assertTrue(SupportEventRessource.detailExporte(evenement("ERROR", "JS", "Uncaught TypeError")));
        assertTrue(SupportEventRessource.detailExporte(evenement("fatal", "SERVEUR", "x")));
        assertFalse(SupportEventRessource.detailExporte(evenement("WARN", "PERF", "Requete lente (> 5s) : GET x")));
        assertFalse(SupportEventRessource.detailExporte(evenement("WARN", "AJAX", "Échec Ajax HTTP 4000")));
        assertFalse(SupportEventRessource.detailExporte(evenement("WARN", "SERVEUR", "HTTP 400")));
        assertFalse(SupportEventRessource.detailExporte(evenement("WARN", "AJAX", null)));
        assertFalse(SupportEventRessource.detailExporte(evenement("INFO", "MAINTENANCE", "Purge")));
    }

    @Test
    void ligneAvecEtSansVersion() {
        ApplicationEvent e = new ApplicationEvent();
        e.setNiveau("ERROR");
        e.setOccurrences(3);
        e.setLastSeenAt(LocalDateTime.of(2026, 10, 30, 8, 7));
        e.setVersionApp("2026-10-29 04:34 UTC");
        String[] ligne = SupportEventRessource.ligneExport(e, "detail");
        assertEquals(SupportEventRessource.ENTETES_EXPORT.length, ligne.length);
        assertEquals("2026-10-29 04:34 UTC", ligne[ligne.length - 1]);
        assertEquals("detail", ligne[ligne.length - 2]);
        assertEquals("30/10/2026 08:07", ligne[1]);

        e.setVersionApp(null);
        assertEquals("", SupportEventRessource.ligneExport(e, "")[ligne.length - 1]);
    }
}
