package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Suite du plan du 27/12 : numeros du titulaire et bilan des envois (point 10), part des reimpressions (point 9). */
class SuitePlan2712CoherenceTest {

    @Test
    void numerosDuTitulaire() {
        assertNull(NumerosTitulaireService.controler(""));
        assertNull(NumerosTitulaireService.controler(null));
        assertNull(NumerosTitulaireService.controler("0700000001"));
        assertNull(NumerosTitulaireService.controler("0700000001;0500000002"));
        assertNotNull(NumerosTitulaireService.controler("0700000001;123"));
        assertTrue(NumerosTitulaireService.controler("0700000001;123").contains("123"));
    }

    @Test
    void destinatairesSansDoublonEtRepliSurLAdministration() {
        assertEquals(List.of("0700000001", "0500000002"),
                NumerosTitulaireService.destinataires("0700000001;0500000002;0700000001", "0100000009"));
        assertEquals(1, NumerosTitulaireService.destinataires("0700000001;+2250700000001", "x").size(),
                "un meme numero ecrit de deux facons ne recoit qu'un envoi");
        assertEquals(List.of("0100000009"), NumerosTitulaireService.destinataires("", " 0100000009 "));
        assertTrue(NumerosTitulaireService.destinataires(null, " ").isEmpty());
    }

    /** 3 000 lots : reussi si et seulement si tous sont partis ; partis + echecs = destinataires. */
    @Test
    void bilanDesEnvois() {
        Random h = new Random(2712L);
        for (int i = 0; i < 3000; i++) {
            List<JSONObject> l = new ArrayList<>();
            int n = 2 + h.nextInt(5), partis = 0;
            for (int k = 0; k < n; k++) {
                boolean ok = h.nextInt(4) > 0;
                partis += ok ? 1 : 0;
                l.add(new JSONObject().put("success", ok).put("message", ok ? "ok" : "motif " + k));
            }
            JSONObject b = GenerateTicketServiceImpl.bilanEnvois(l);
            assertEquals(partis == n, b.getBoolean("success"));
            assertEquals(partis, b.getInt("envoyes"));
            assertEquals(n, b.getInt("destinataires"));
            assertEquals(partis < n, b.getString("message").contains("motif"));
        }
        JSONObject seul = new JSONObject().put("success", false).put("message", "refus");
        assertEquals("refus", GenerateTicketServiceImpl.bilanEnvois(List.of(seul)).getString("message"));
    }

    @Test
    void partDesReimpressions() {
        assertEquals(0, DuplicatasService.part(0, 0));
        assertEquals(100, DuplicatasService.part(3, 0));
        assertEquals(33.3, DuplicatasService.part(1, 2));
        Random h = new Random(9L);
        for (int i = 0; i < 5000; i++) {
            long r = h.nextInt(3000), o = h.nextInt(3000);
            double p = DuplicatasService.part(r, o);
            assertTrue(p >= 0 && p <= 100);
            assertFalse(r + o > 0 && Math.abs(p + DuplicatasService.part(o, r) - 100) > 0.11, r + "/" + o);
        }
    }
}
