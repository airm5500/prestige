package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Demande du 01/12 (lot A) : numero de BL lu sur une ligne du fichier importe. Cas d'exemple (export DPCI reel du
 * 01/12, references UBIPHARM des tests de pointage), puis des milliers de lignes tirees au hasard (graine fixe).
 * <p>
 * Regles : DPCI = colonne I ; UBIPHARM (modele LABOREX) = A + « - » + B ; autres modeles = rien ; espaces de bord
 * retires, majuscules ; vide ou plus de 20 caracteres = non retrouve ; la comparaison ne tient pas compte du
 * separateur.
 */
class NumeroBlImportCoherenceTest {

    private static final long GRAINE = 20261201L;
    private static final String[] AUTRES = { "TEDIS", "TEDIS_2", "CIP_QTE", "CIP_QTE_CIP_QTER_PA", null, "" };

    private static List<String> l(String... c) {
        return Arrays.asList(c);
    }

    @Test
    @DisplayName("Exemples : DPCI colonne I, UBIPHARM A-B, autres modeles vides")
    void exemples() {
        assertEquals("R40242041", NumeroBlImport.lire("DPCI",
                l("1", "CERELAC HONEY MILK 200G", "2486427", "1150.0", "1370.0", "9.0", "10", "0", "R40242041", "")));
        assertEquals("R40241981", NumeroBlImport.lire("DPCI",
                l("370", "HEMOFER SUSP BUV FL 200ML", "8418288", "0.0", "0.0", "0.0", "1", "0", " r40241981 ")));
        assertEquals("BKE-754695", NumeroBlImport.lire("LABOREX",
                l("BKE", "754695", "1", "3400000", "DOLIPRANE", "2", "0", "2", "1000", "1500", "REF", "18")));
        assertEquals("YOP-139749", NumeroBlImport.lire("LABOREX", l(" yop ", " 139749 ", "1")));
        /* plan du 15/12, point 6 : COPHARMED porte desormais son numero de BL (colonne B) */
        assertEquals("F123",
                NumeroBlImport.lire("COPHARMED", l("01/12/2026", "F123", "1", "x", "3400000", "", "", "", "1", "1")));
        assertNull(NumeroBlImport.lire("DPCI", l("1", "X", "2486427", "1", "1", "0", "1", "0")), "colonne I absente");
        assertNull(NumeroBlImport.lire("DPCI", l("1", "X", "2486427", "1", "1", "0", "1", "0", "   ")),
                "colonne I vide");
        assertNull(NumeroBlImport.lire("LABOREX", l("", "754695")), "etablissement vide");
        assertNull(NumeroBlImport.lire("LABOREX", l("BKE", " ")), "facture vide");
        assertNull(NumeroBlImport.lire("DPCI", l("1", "X", "2", "1", "1", "0", "1", "0", "R123456789012345678901")),
                "21 caracteres");
        assertEquals("R1234567890123456789",
                NumeroBlImport.lire("DPCI", l("1", "X", "2", "1", "1", "0", "1", "0", "R1234567890123456789")),
                "20 caracteres : retrouve");
        assertEquals(NumeroBlImport.cle("BKE-765220"), NumeroBlImport.cle("BKE/765220"));
        assertEquals(NumeroBlImport.cle("BKE-765220"), NumeroBlImport.cle("bke 765220"));
        assertNotEquals(NumeroBlImport.cle("BKE-765220"), NumeroBlImport.cle("YOP-765220"));
        assertTrue(NumeroBlImport.modeleAvecNumero("COPHARMED")); // plan du 15/12, point 6
        assertFalse(NumeroBlImport.modeleAvecNumero("TEDIS"));
        assertTrue(NumeroBlImport.modeleAvecNumero("DPCI") && NumeroBlImport.modeleAvecNumero("LABOREX"));
    }

    @Test
    @DisplayName("Commande d'un fichier : numero commun a toutes les lignes, sinon aucun")
    void numerosDuFichier() {
        NumeroBlImport.NumerosDuFichier un = new NumeroBlImport.NumerosDuFichier();
        un.ajouter("R1");
        un.ajouter("R1");
        assertEquals("R1", un.unique());
        assertEquals(1, un.nombre());
        NumeroBlImport.NumerosDuFichier deux = new NumeroBlImport.NumerosDuFichier();
        deux.ajouter("R1");
        deux.ajouter("R2");
        assertNull(deux.unique());
        assertEquals(2, deux.nombre());
        NumeroBlImport.NumerosDuFichier manque = new NumeroBlImport.NumerosDuFichier();
        manque.ajouter("R1");
        manque.ajouter(null);
        assertNull(manque.unique(), "une ligne sans numero : la commande n'en recoit pas");
        NumeroBlImport.NumerosDuFichier aucun = new NumeroBlImport.NumerosDuFichier();
        aucun.ajouter(null);
        assertNull(aucun.unique());
        assertNull(new NumeroBlImport.NumerosDuFichier().unique(), "fichier vide");
    }

    private static String alea(Random r, int n, String alphabet) {
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < n; i++) {
            s.append(alphabet.charAt(r.nextInt(alphabet.length())));
        }
        return s.toString();
    }

    private static String bord(Random r) {
        return new String[] { "", " ", "  ", "\t" }[r.nextInt(4)];
    }

    @Test
    @DisplayName("10 000 lignes tirees au hasard (graine fixe)")
    void hasard() {
        Random r = new Random(GRAINE);
        String lettres = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
        int retrouves = 0;
        int nonRetrouves = 0;
        for (int i = 0; i < 10_000; i++) {
            int cas = r.nextInt(3);
            List<String> c = new ArrayList<>();
            int nbCol = 6 + r.nextInt(8);
            for (int k = 0; k < nbCol; k++) {
                c.add(alea(r, r.nextInt(6), lettres));
            }
            if (cas == 0) {
                // DPCI
                String brut = r.nextInt(10) == 0 ? bord(r) : bord(r) + alea(r, 1 + r.nextInt(24), lettres) + bord(r);
                while (c.size() < 9) {
                    c.add("");
                }
                boolean absente = r.nextInt(15) == 0;
                if (absente) {
                    c = new ArrayList<>(c.subList(0, 8));
                } else {
                    c.set(8, brut);
                }
                String attendu = absente ? null : brut.trim();
                attendu = attendu == null || attendu.isEmpty() || attendu.length() > 20 ? null
                        : attendu.toUpperCase(Locale.ROOT);
                String lu = NumeroBlImport.lire("DPCI", c);
                assertEquals(attendu, lu, "DPCI " + c);
                if (lu != null) {
                    retrouves++;
                    assertEquals(lu.trim(), lu);
                    assertEquals(lu.toUpperCase(Locale.ROOT), lu);
                    assertTrue(lu.length() <= NumeroBlImport.LONGUEUR_MAX);
                } else {
                    nonRetrouves++;
                }
            } else if (cas == 1) {
                // UBIPHARM : A + "-" + B
                String a = r.nextInt(12) == 0 ? bord(r)
                        : bord(r) + alea(r, 1 + r.nextInt(5), "ABCDEFGHIJKLMNOPQRSTUVWXYZyopbke") + bord(r);
                String b = r.nextInt(12) == 0 ? bord(r) : bord(r) + alea(r, 1 + r.nextInt(16), "0123456789") + bord(r);
                c.set(0, a);
                c.set(1, b);
                String attendu = a.trim().isEmpty() || b.trim().isEmpty() ? null : a.trim() + "-" + b.trim();
                attendu = attendu == null || attendu.length() > 20 ? null : attendu.toUpperCase(Locale.ROOT);
                String lu = NumeroBlImport.lire("LABOREX", c);
                assertEquals(attendu, lu, "UBIPHARM " + c);
                if (lu != null) {
                    retrouves++;
                    assertEquals(1, lu.chars().filter(ch -> ch == '-').count() - (a.contains("-") ? 1 : 0)
                            - (b.contains("-") ? 1 : 0), "un seul tiret ajoute : " + lu);
                    // le separateur ne compte pas : BKE-1 = BKE/1 = BKE 1
                    String autre = a.trim() + new String[] { "/", " ", "", "." }[r.nextInt(4)] + b.trim();
                    assertEquals(NumeroBlImport.cle(lu), NumeroBlImport.cle(autre), lu + " / " + autre);
                } else {
                    nonRetrouves++;
                }
            } else {
                // autres modeles : jamais de numero
                assertNull(NumeroBlImport.lire(AUTRES[r.nextInt(AUTRES.length)], c));
                nonRetrouves++;
            }
        }
        assertTrue(retrouves > 4000 && nonRetrouves > 3000, retrouves + " / " + nonRetrouves);
    }
}
