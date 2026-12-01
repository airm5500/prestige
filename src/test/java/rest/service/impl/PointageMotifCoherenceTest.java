package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.rh.AnalysePresence;

/**
 * Demande 78 (Prestige Pointage) : motif facultatif d'un pointage du téléphone (« Sortie momentanée »), gardé (60
 * caractères au plus, rogné) et rendu par « mes pointages » ; sens et calcul des heures inchangés.
 */
class PointageMotifCoherenceTest {

    @Test
    void motifLuDuCorps() {
        assertEquals("Sortie momentanée",
                MobileServiceImpl.motifMobile(new JSONObject("{\"sens\":\"SORTIE\",\"motif\":\"Sortie momentanée\"}")));
        assertNull(MobileServiceImpl.motifMobile(new JSONObject("{\"sens\":\"SORTIE\"}")), "sans motif : rien");
        assertNull(MobileServiceImpl.motifMobile(new JSONObject("{\"motif\":\"   \"}")), "blanc : rien");
        assertNull(MobileServiceImpl.motifMobile(new JSONObject("{\"motif\":null}")));
        assertNull(MobileServiceImpl.motifMobile(new JSONObject("{\"motif\":12}")), "pas un texte : rien");
        assertNull(MobileServiceImpl.motifMobile(null));
        assertEquals("Course", MobileServiceImpl.motifMobile(new JSONObject("{\"motif\":\"  Course  \"}")));
        String long70 = "Sortie momentanée pour aller chercher une commande urgente chez le grossiste";
        String m = MobileServiceImpl.motifMobile(new JSONObject().put("motif", long70));
        assertEquals(60, long70.substring(0, 60).length());
        assertEquals(long70.substring(0, 60).trim(), m, "rogné à 60 caractères");
    }

    @Test
    void motifRenduSeulementQuandRempli() {
        LocalDateTime t = LocalDateTime.of(2026, 12, 1, 12, 30);
        JSONObject avec = MobileServiceImpl.pointage(t, "SORTIE", "MOBILE", "Sortie momentanée");
        assertEquals("Sortie momentanée", avec.getString("motif"));
        assertEquals("12:30", avec.getString("heure"));
        assertEquals("2026-12-01", avec.getString("date"));
        assertEquals("SORTIE", avec.getString("sens"));
        assertFalse(MobileServiceImpl.pointage(t, "SORTIE", "MOBILE", null).has("motif"));
        assertFalse(MobileServiceImpl.pointage(t, "SORTIE", "MOBILE", " ").has("motif"));
        assertEquals(MobileServiceImpl.pointage(t, "ENTREE", "BORNE").keySet(),
                MobileServiceImpl.pointage(t, "ENTREE", "BORNE", null).keySet(), "sans motif : demande 76 inchangée");
    }

    /** 5 000 motifs tirés au hasard (graine fixe) : jamais plus de 60 caractères, jamais de blanc de bord, préfixe. */
    @Test
    void cinqMilleMotifs() {
        Random r = new Random(78_2026L);
        String alphabet = " abcdeéèàùµ'-ABCDE0123456789  ";
        for (int i = 0; i < 5_000; i++) {
            StringBuilder b = new StringBuilder();
            int n = r.nextInt(120);
            for (int k = 0; k < n; k++) {
                b.append(alphabet.charAt(r.nextInt(alphabet.length())));
            }
            String brut = b.toString();
            String m = MobileServiceImpl.motifMobile(new JSONObject().put("motif", brut));
            if (brut.trim().isEmpty()) {
                assertNull(m, "cas " + i);
                continue;
            }
            if (m == null) {
                assertTrue(brut.trim().substring(0, Math.min(60, brut.trim().length())).trim().isEmpty(), "cas " + i);
                continue;
            }
            assertTrue(m.length() <= 60, "cas " + i);
            assertEquals(m.trim(), m, "cas " + i);
            assertTrue(brut.trim().startsWith(m), "cas " + i);
        }
    }

    /** Le cas de la demande : 08:00 E / 12:30 S (motif) / 13:05 E / 18:00 S = 9 h 25 de présence, départ 18:00. */
    @Test
    void journeeAvecSortieMomentanee() {
        LocalDate j = LocalDate.of(2026, 12, 1);
        List<AnalysePresence.Pointage> p = new ArrayList<>();
        p.add(new AnalysePresence.Pointage(j.atTime(8, 0), "ENTREE"));
        p.add(new AnalysePresence.Pointage(j.atTime(12, 30), "SORTIE"));
        p.add(new AnalysePresence.Pointage(j.atTime(13, 5), "ENTREE"));
        p.add(new AnalysePresence.Pointage(j.atTime(18, 0), "SORTIE"));
        AnalysePresence.Journee r = AnalysePresence.analyser(j, null, p, null, 0, 16 * 60);
        assertEquals(9 * 60 + 25, r.presence);
        assertEquals(j.atTime(8, 0), r.entree);
        assertEquals(j.atTime(18, 0), r.sortie);
    }

    /**
     * 2 000 journées tirées au hasard (graine fixe), de 0 à 3 sorties momentanées : présence = somme des paires entrée
     * → sortie, arrivée = première entrée, départ = dernière sortie ; jamais négative.
     */
    @Test
    void deuxMilleJournees() {
        Random r = new Random(7_8012L);
        LocalDate j = LocalDate.of(2026, 12, 1);
        for (int i = 0; i < 2_000; i++) {
            List<AnalysePresence.Pointage> p = new ArrayList<>();
            LocalDateTime t = j.atTime(6, 0).plusMinutes(r.nextInt(180));
            int attendu = 0;
            LocalDateTime premiere = t;
            LocalDateTime derniere = null;
            int paires = 1 + r.nextInt(4);
            for (int k = 0; k < paires; k++) {
                LocalDateTime e = t;
                LocalDateTime s = e.plusMinutes(20 + r.nextInt(120));
                p.add(new AnalysePresence.Pointage(e, "ENTREE"));
                p.add(new AnalysePresence.Pointage(s, "SORTIE"));
                attendu += (int) java.time.Duration.between(e, s).toMinutes();
                derniere = s;
                t = s.plusMinutes(10 + r.nextInt(40));
            }
            AnalysePresence.Journee a = AnalysePresence.analyser(j, null, p, null, 0, 24 * 60);
            assertEquals(attendu, a.presence, "cas " + i);
            assertEquals(premiere, a.entree, "cas " + i);
            assertEquals(derniere, a.sortie, "cas " + i);
            assertTrue(a.presence >= 0, "cas " + i);
        }
    }
}
