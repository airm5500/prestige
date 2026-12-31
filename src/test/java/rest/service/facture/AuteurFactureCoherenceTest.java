package rest.service.facture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Random;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** Demande du 31/12 : la phrase du survol redonne exactement l'auteur, la date et l'heure de la facture. */
class AuteurFactureCoherenceTest {

    private static final Pattern CONNU = Pattern
            .compile("^Générée par (.+) le (\\d{2}/\\d{2}/\\d{4}) à (\\d{2}:\\d{2}:\\d{2})$");
    private static final Pattern INCONNU = Pattern.compile(
            "^Générée le (\\d{2}/\\d{2}/\\d{4}) à (\\d{2}:\\d{2}:\\d{2}) \\(utilisateur non enregistré à l'époque\\)$");

    @Test
    void phraseRelueRedonneLAuteurEtLaSeconde() throws Exception {
        Random r = new Random(20261231L);
        SimpleDateFormat lire = new SimpleDateFormat("dd/MM/yyyy HH:mm:ss");
        String[] noms = { "Awa K", "O'Neil", "Léa  de la Tour", "A <b>B</b>", "X le 01/01/2020 à 00:00:00", "", "   ",
                null };
        for (int i = 0; i < 5000; i++) {
            Date d = new Date(1_500_000_000_000L + (long) (r.nextDouble() * 400_000_000L) * 1000L);
            String nom = noms[r.nextInt(noms.length)];
            boolean connu = nom != null && !nom.trim().isEmpty();
            Matcher m = (connu ? CONNU : INCONNU).matcher(AuteurFacture.phrase(nom, d));
            assertTrue(m.matches(), "cas " + i);
            if (connu) {
                assertEquals(nom.trim(), m.group(1));
            }
            int g = connu ? 2 : 1;
            assertEquals(d, lire.parse(m.group(g) + " " + m.group(g + 1)));
        }
    }

    @Test
    void factureSansDateDeCreation() {
        assertEquals("Générée par Awa", AuteurFacture.phrase("Awa", null));
        assertFalse(AuteurFacture.phrase(null, null).contains("null"));
    }

    @Test
    void nomCompletSinonIdentifiant() {
        Random r = new Random(31L);
        String[] v = { null, "", "  ", "Awa", " Koffi " };
        for (int i = 0; i < 2000; i++) {
            String p = v[r.nextInt(v.length)];
            String n = v[r.nextInt(v.length)];
            String res = AuteurFacture.nom(p, n, "login");
            boolean vide = (p == null || p.trim().isEmpty()) && (n == null || n.trim().isEmpty());
            assertEquals(vide, "login".equals(res));
            assertEquals(res.trim(), res);
        }
        assertEquals("Awa Koffi", AuteurFacture.nom("Awa", " Koffi ", "x"));
        assertEquals("", AuteurFacture.nom(null, null, null));
    }
}
