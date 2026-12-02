package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 02/12 : nom ou CIP semblable a la creation d'un article ({@link ArticleSemblable}). Exemples de
 * l'utilisateur, puis des milliers de variantes tirees au hasard (graine fixe) : la relation est symetrique, un CIP
 * identique n'est jamais « semblable » (il reste refuse), et les motifs LIKE retiennent toujours un article semblable
 * (sinon l'index raterait un doublon).
 */
class ArticleSemblableCoherenceTest {

    private static final String[] MOTS = { "DOLIPRANE", "SERUM", "PHYSIO", "EFFERALGAN", "500MG", "1000", "CPR",
            "SACHET", "AMOXICILLINE", "CREME", "ECRAN", "SPF50", "B/20", "SIROP", "VITAMINE", "C", "ELEVIT", "GEL" };
    private static final String SIGNES = " -./,()+'";

    @Test
    void lesExemplesDeLUtilisateur() {
        assertTrue(ArticleSemblable.nomSemblable("Doliprane 500 mg cpr", "DOLIPRANE 500MG CPR"));
        assertTrue(ArticleSemblable.nomSemblable("Sérum physio", "SERUM-PHYSIO"));
        assertTrue(ArticleSemblable.nomSemblable("ÉCRAN SPF50", "ecran spf 50"));
        assertTrue(ArticleSemblable.nomSemblable("DOLIPRANE 500MG CPR", "DOLIPRANE 500MG CPR"));
        assertFalse(ArticleSemblable.nomSemblable("DOLIPRANE 500MG CPR", "DOLIPRANE 1000MG CPR"));
        assertFalse(ArticleSemblable.nomSemblable("DOLIPRANE 500MG CPR", "DOLIPRANE 500MG SACHET"));
        assertFalse(ArticleSemblable.nomSemblable(" ", ""));
        assertFalse(ArticleSemblable.nomSemblable(null, null));
        /* CIP : 6 chiffres recoivent leur cle, comme a l'enregistrement */
        assertEquals("1234562", ArticleSemblable.cipEnregistre("123456"));
        assertTrue(ArticleSemblable.cipIdentique("123456", "1234562"));
        assertFalse(ArticleSemblable.cipSemblable("123456", "1234562"));
        assertFalse(ArticleSemblable.cipSemblable("8781126", "8781126"));
        assertFalse(ArticleSemblable.cipSemblable("8781126", " 8781126 "));
        assertTrue(ArticleSemblable.cipSemblable("8781126", "08781126"));
        assertTrue(ArticleSemblable.cipSemblable("0542000", "542000"));
        assertTrue(ArticleSemblable.cipSemblable("878.1126", "8781126"));
        assertFalse(ArticleSemblable.cipSemblable("8781126", "8781127"));
        assertFalse(ArticleSemblable.cipSemblable("", "0"));
        /* motifs */
        assertEquals(List.of("DO%", "D_O%"), ArticleSemblable.motifsNom(" doliprane"));
        assertEquals(List.of("E%"), ArticleSemblable.motifsNom("é"));
        assertTrue(ArticleSemblable.motifsNom("--").isEmpty());
        assertTrue(ArticleSemblable.correspond("Écran total", "EC%"));
        assertTrue(ArticleSemblable.correspond("S ERUM", "S_E%"));
        assertFalse(ArticleSemblable.correspond("SERUM", "S_E%"));
    }

    @Test
    void milliersDeNomsAuHasard() {
        Random r = new Random(20261202L);
        int semblables = 0, differents = 0, retenusParLIndex = 0, horsIndex = 0;
        for (int k = 0; k < 20000; k++) {
            String base = nom(r);
            String a = variante(base, r);
            String b = r.nextInt(3) == 0 ? variante(nom(r), r) : variante(base, r);
            boolean s = ArticleSemblable.nomSemblable(a, b);
            assertEquals(s, ArticleSemblable.nomSemblable(b, a), a + " / " + b);
            assertEquals(s, ArticleSemblable.cleNom(a) != null
                    && ArticleSemblable.cleNom(a).equals(ArticleSemblable.cleNom(b)));
            if (!s) {
                differents++;
                continue;
            }
            semblables++;
            /*
             * l'article existant b doit etre retenu par un motif de la saisie a, s'il commence par une lettre ou un
             * chiffre et n'a pas plus d'un signe entre ses deux premiers caracteres significatifs
             */
            if (dansLePerimetre(b)) {
                assertTrue(ArticleSemblable.motifsNom(a).stream().anyMatch(m -> ArticleSemblable.correspond(b, m)),
                        "motif rate : " + a + " -> " + b);
                retenusParLIndex++;
            } else {
                horsIndex++;
            }
        }
        assertTrue(semblables > 5000 && differents > 3000 && retenusParLIndex > 4000 && horsIndex > 100,
                semblables + " " + differents + " " + retenusParLIndex + " " + horsIndex);
    }

    @Test
    void milliersDeCipAuHasard() {
        Random r = new Random(1202L);
        int semblables = 0, identiques = 0, differents = 0;
        for (int k = 0; k < 20000; k++) {
            String chiffres = String.valueOf(1000000 + r.nextInt(8999999)).substring(r.nextInt(2));
            String a = cip(chiffres, r);
            String b = r.nextInt(4) == 0 ? cip(String.valueOf(1000000 + r.nextInt(8999999)), r) : cip(chiffres, r);
            if (r.nextInt(5) == 0) {
                b = ArticleSemblable.cipEnregistre(a.trim());
            }
            boolean id = ArticleSemblable.cipIdentique(a, b);
            boolean s = ArticleSemblable.cipSemblable(a, b);
            assertFalse(id && s, "identique et semblable : " + a + " / " + b);
            if (id) {
                identiques++;
            } else if (s) {
                semblables++;
                final String existant = b;
                String debut = b.replaceFirst("^[0 ]+", "");
                if (debut.length() >= 2 && Character.isLetterOrDigit(debut.charAt(0))
                        && Character.isLetterOrDigit(debut.charAt(1))) {
                    assertTrue(ArticleSemblable.motifsCip(a).stream()
                            .anyMatch(m -> ArticleSemblable.correspond(existant, m)), "motif rate : " + a + " -> " + b);
                }
            } else {
                differents++;
                assertFalse(ArticleSemblable.cleCip(a) != null
                        && ArticleSemblable.cleCip(a).equals(ArticleSemblable.cleCip(b)));
            }
        }
        assertTrue(semblables > 3000 && identiques > 2000 && differents > 2000,
                semblables + " " + identiques + " " + differents);
    }

    private static String nom(Random r) {
        StringBuilder sb = new StringBuilder();
        int n = 1 + r.nextInt(4);
        for (int i = 0; i < n; i++) {
            sb.append(i == 0 ? "" : " ").append(MOTS[r.nextInt(MOTS.length)]);
        }
        return sb.toString();
    }

    /** meme nom ecrit autrement : casse, accents, signes ajoutes ou retires */
    private static String variante(String nom, Random r) {
        StringBuilder sb = new StringBuilder();
        for (char c : nom.toCharArray()) {
            if (!Character.isLetterOrDigit(c)) {
                if (r.nextInt(3) > 0) {
                    sb.append(SIGNES.charAt(r.nextInt(SIGNES.length())));
                }
                continue;
            }
            char x = r.nextBoolean() ? Character.toLowerCase(c) : c;
            if (x == 'E' && r.nextInt(4) == 0) {
                x = 'É';
            } else if (x == 'e' && r.nextInt(4) == 0) {
                x = 'è';
            }
            sb.append(x);
            if (r.nextInt(12) == 0) {
                sb.append(SIGNES.charAt(r.nextInt(SIGNES.length())));
            }
        }
        return (r.nextInt(10) == 0 ? " " : "") + sb;
    }

    private static boolean dansLePerimetre(String nom) {
        String t = nom; // un nom enregistre est sans espace de bord ; un espace de tete sort du perimetre
        if (t.isEmpty() || !Character.isLetterOrDigit(t.charAt(0))) {
            return false;
        }
        int i = 1;
        int signes = 0;
        while (i < t.length() && !Character.isLetterOrDigit(t.charAt(i))) {
            signes++;
            i++;
        }
        return i >= t.length() || signes <= 1;
    }

    private static String cip(String chiffres, Random r) {
        String c = chiffres;
        switch (r.nextInt(5)) {
        case 0:
            c = "0" + c;
            break;
        case 1:
            c = c.substring(0, 3) + "." + c.substring(3);
            break;
        case 2:
            c = " " + c + " ";
            break;
        default:
            break;
        }
        return c;
    }
}
