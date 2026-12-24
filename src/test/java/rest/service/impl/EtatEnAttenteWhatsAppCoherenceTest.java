package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.whatsapp.OrigineEnvoi;
import util.whatsapp.DepartWhatsApp;
import util.whatsapp.WhatsAppEnvoi;

/**
 * Demande du 24/12 : un message remis a WhatsApp Web et pas encore parti est « En attente », nulle part « Envoyé ».
 * Journal, avoirs et suivi des envois disent la meme chose ; compteurs et taux suivent ; le depart ne fait jamais
 * reculer un etat ; l'heure annoncee est celle que le service applique.
 */
class EtatEnAttenteWhatsAppCoherenceTest {

    @Test
    void unMessageEnFileEstEnAttentePartout() {
        String s = WhatsAppEnvoi.Resultat.enFile("wweb-1").statut();
        assertEquals("EN_ATTENTE", s);
        assertEquals("En attente", JournalMessages.etatWhatsApp(s));
        assertEquals("En attente", OrigineEnvoi.etat(s));
        assertEquals(1, OrigineEnvoi.etapes(s), "prepare, pas envoye");
        assertFalse(JournalRenvoiService.renvoyable("W1", JournalMessages.etatWhatsApp(s)), "pas de second envoi");
        assertEquals("ENVOYE", WhatsAppEnvoi.Resultat.accepte("wamid", false).statut(), "API de Meta : inchange");
        assertEquals("SIMULE", WhatsAppEnvoi.Resultat.accepte("x", true).statut());
        assertEquals("ECHEC", WhatsAppEnvoi.Resultat.refuse("non").statut());
    }

    @Test
    void leRapportDuServiceFaitAvancerSansJamaisReculer() {
        String[] rapports = { "sent", "delivered", "read", "failed" };
        Random r = new Random(20261224L);
        for (int k = 0; k < 5_000; k++) {
            String statut = "EN_ATTENTE";
            int max = 0;
            int n = r.nextInt(6);
            for (int i = 0; i < n; i++) {
                String nouveau = WhatsAppServiceImpl.statutJournal(rapports[r.nextInt(4)]);
                int rang = WhatsAppServiceImpl.rangStatut(nouveau);
                max = Math.max(max, rang);
                if (WhatsAppServiceImpl.rangStatut(statut) < rang) {
                    statut = nouveau;
                }
            }
            assertEquals(max, WhatsAppServiceImpl.rangStatut(statut));
            assertEquals(n == 0, "En attente".equals(JournalMessages.etatWhatsApp(statut)));
        }
    }

    @Test
    void compteursEtTauxNeComptentPasUnMessageEnAttente() {
        String[] statuts = { "EN_ATTENTE", "ENVOYE", "DELIVRE", "LU", "ECHEC", "SIMULE" };
        Random r = new Random(24122026L);
        for (int k = 0; k < 3_000; k++) {
            List<JournalMessages.Ligne> l = new ArrayList<>();
            int attente = 0, echecs = 0, n = r.nextInt(40);
            for (int i = 0; i < n; i++) {
                String s = statuts[r.nextInt(statuts.length)];
                attente += "EN_ATTENTE".equals(s) ? 1 : 0;
                echecs += "ECHEC".equals(s) ? 1 : 0;
                l.add(new JournalMessages.Ligne("W" + i, new Date(1_790_000_000_000L + i), JournalMessages.WHATSAPP,
                        "AVOIR", "ZZ", "0100990000", JournalMessages.etatWhatsApp(s), null, ""));
            }
            Map<String, Integer> c = JournalMessages.compteurs(l);
            assertEquals(attente, c.get("attente"));
            assertEquals(n - attente - echecs, c.get("envoyes"));
            JSONObject t = JournalMessages.taux(l);
            assertEquals(JournalMessages.pourcent(n - attente - echecs, n), t.getDouble("tauxEnvoi"));
            assertEquals(JournalMessages.pourcent(attente, n), t.getDouble("tauxAttente"));
        }
    }

    @Test
    void departPrevuSelonLesHeuresDuService() {
        for (int debut = 0; debut < 24; debut++) {
            for (int fin = debut + 1; fin <= 24; fin++) {
                JSONObject regles = WhatsAppWebServiceImpl
                        .normaliser(new JSONObject().put("heureDebut", debut).put("heureFin", fin));
                int d = regles.getInt("heureDebut"), f = regles.getInt("heureFin");
                for (int h = 0; h < 24; h++) {
                    String t = DepartWhatsApp.prevu(regles, LocalDateTime.of(2026, 12, 24, h, 36));
                    if (h >= d && h < f) {
                        assertEquals("Départ dans quelques minutes", t);
                    } else {
                        assertEquals("Départ " + (h >= f ? "demain " : "") + "à partir de " + d + " h", t);
                    }
                }
            }
        }
        assertTrue(DepartWhatsApp.prevu(WhatsAppWebServiceImpl.normaliser(null), LocalDateTime.of(2026, 12, 24, 22, 44))
                .endsWith("demain à partir de 8 h"));
    }
}
