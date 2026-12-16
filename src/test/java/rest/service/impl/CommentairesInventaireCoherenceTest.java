package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.report.pdf.TableauPdf;

/**
 * Retour du 13/12 : commentaire par ligne d'inventaire. Regles verifiees sur des milliers de cas tires au hasard
 * (graine fixe) : texte enregistre sur une ligne, sans caractere de controle, 255 caracteres au plus, vide = aucun
 * commentaire, normalisation stable ; edition : chaque ligne commentee une fois et une seule, dans son emplacement et
 * dans l'ordre recu, ecart = compte - machine pour une ligne comptee, « non compté » et ecart vide sinon, stock machine
 * seulement s'il est demande, total = nombre de lignes.
 */
class CommentairesInventaireCoherenceTest {

    private static final String CARACTERES = "abcXYZ 0123456789éèàçÉ'\"-+/*%&<>\t\n\r\u0000\u0007 €😀  ";

    private static String texte(Random r, int max) {
        StringBuilder b = new StringBuilder();
        int n = r.nextInt(max + 1);
        for (int i = 0; i < n; i++) {
            int p = r.nextInt(CARACTERES.length());
            b.appendCodePoint(CARACTERES.codePointAt(Character.isLowSurrogate(CARACTERES.charAt(p)) ? p - 1 : p));
        }
        return b.toString();
    }

    @Test
    void normalisationDuCommentaire() {
        assertNull(CommentairesInventaire.normaliser(null));
        assertNull(CommentairesInventaire.normaliser(""));
        assertNull(CommentairesInventaire.normaliser(" \t\r\n "));
        assertEquals("a recompter demain", CommentairesInventaire.normaliser("  a recompter\r\n  demain "));
        Random r = new Random(20261213L);
        int coupes = 0, vides = 0;
        for (int k = 0; k < 20000; k++) {
            String brut = texte(r, k % 10 == 0 ? 400 : 60);
            String c = CommentairesInventaire.normaliser(brut);
            if (c == null) {
                vides++;
                /* demande 85 : les emojis (hors du plan de base) sont retires comme les espaces */
                assertTrue(brut.trim().replaceAll("[\\p{Cntrl}\\u2028\\s]|[^\\u0000-\\uFFFF]", "").isEmpty(), brut);
                continue;
            }
            assertTrue(c.codePointCount(0, c.length()) <= CommentairesInventaire.LONGUEUR_MAX, c);
            assertFalse(c.matches("(?s).*[\\p{Cntrl}\\u2028\\u2029].*"), c);
            assertFalse(c.contains("  "), c);
            assertEquals(c.trim(), c);
            assertFalse(c.isEmpty());
            assertEquals(c, CommentairesInventaire.normaliser(c), "normalisation stable");
            /* aucun caractere coupe en deux (emoji) */
            assertFalse(Character.isHighSurrogate(c.charAt(c.length() - 1)), c);
            if (brut.length() > 255) {
                coupes++;
            }
        }
        assertTrue(coupes > 100 && vides > 10, coupes + " / " + vides);
    }

    @Test
    void editionDesLignesCommentees() {
        Random r = new Random(13122026L);
        String[] emplacements = { "RAYON A", "BEBE", "", null, "COLLYRES" };
        for (int k = 0; k < 3000; k++) {
            boolean stock = r.nextBoolean();
            int n = r.nextInt(25);
            List<CommentairesInventaire.Ligne> lignes = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                int machine = r.nextInt(5) == 0 ? -r.nextInt(5) : r.nextInt(80);
                int compte = r.nextInt(4) == 0 ? 0 : r.nextInt(90);
                lignes.add(new CommentairesInventaire.Ligne(emplacements[r.nextInt(emplacements.length)],
                        "34" + (1000 + i), "PRODUIT " + i, machine, compte, r.nextInt(3) != 0, "corriger " + i));
            }
            List<TableauPdf.Section> s = CommentairesInventaire.sections(lignes, stock);
            String[] entetes = CommentairesInventaire.entetes(stock);
            assertEquals(stock, List.of(entetes).contains("Stock machine"));
            int vus = 0;
            List<String> ordre = new ArrayList<>();
            for (TableauPdf.Section sec : s.subList(0, s.size() - 1)) {
                assertEquals(entetes.length, sec.largeurs.length);
                assertEquals(entetes.length, sec.droite.length);
                assertTrue(
                        sec.titre.endsWith("(" + sec.lignes.size() + " ligne" + (sec.lignes.size() > 1 ? "s)" : ")")),
                        sec.titre);
                for (String[] v : sec.lignes) {
                    assertEquals(entetes.length, v.length);
                    int i = Integer.parseInt(v[0].substring(2)) - 1000;
                    CommentairesInventaire.Ligne l = lignes.get(i);
                    assertTrue(sec.titre.startsWith(l.groupe + " ("), "ligne dans son emplacement");
                    assertEquals(l.designation, v[1]);
                    int c = 2;
                    if (stock) {
                        assertEquals(String.valueOf(l.machine), v[c++]);
                    }
                    assertEquals(l.comptee ? String.valueOf(l.compte) : "non compté", v[c++]);
                    assertEquals(l.comptee ? String.valueOf(l.compte - l.machine) : "", v[c++]);
                    assertEquals(l.commentaire, v[c]);
                    ordre.add(v[0]);
                    vus++;
                }
            }
            assertEquals(n, vus, "chaque ligne une fois");
            assertEquals(n, new java.util.HashSet<>(ordre).size(), "jamais en double");
            /* ordre recu respecte a l'interieur d'un emplacement */
            for (TableauPdf.Section sec : s.subList(0, s.size() - 1)) {
                int prec = -1;
                for (String[] v : sec.lignes) {
                    int i = Integer.parseInt(v[0].substring(2));
                    assertTrue(i > prec);
                    prec = i;
                }
            }
            TableauPdf.Section total = s.get(s.size() - 1);
            assertEquals(String.valueOf(n), total.lignes.get(0)[0]);
        }
    }

    /** Contre-verification Codex du 13/12 : l'edition garde l'ordre de l'ecran, meme avec des groupes A, B, A. */
    @Test
    void ordreDeLEcranGardeAvecGroupesIntercales() {
        List<CommentairesInventaire.Ligne> lignes = List.of(
                new CommentairesInventaire.Ligne("A", "1", "P1", 1, 1, true, "c1"),
                new CommentairesInventaire.Ligne("B", "2", "P2", 1, 1, true, "c2"),
                new CommentairesInventaire.Ligne("A", "3", "P3", 1, 1, true, "c3"));
        List<String> ordre = new ArrayList<>();
        List<String> titres = new ArrayList<>();
        List<TableauPdf.Section> s = CommentairesInventaire.sections(lignes, false);
        for (TableauPdf.Section sec : s.subList(0, s.size() - 1)) {
            titres.add(sec.titre);
            for (String[] v : sec.lignes) {
                ordre.add(v[0]);
            }
        }
        assertEquals(List.of("1", "2", "3"), ordre);
        assertEquals(List.of("A (1 ligne)", "B (1 ligne)", "A (1 ligne)"), titres);
    }

    @Test
    void sousTitre() {
        assertEquals("INV · Tous les emplacements", CommentairesInventaire.sousTitre("INV", "", false));
        assertEquals("INV · BEBE · avec le stock machine", CommentairesInventaire.sousTitre("INV", " BEBE ", true));
    }
}
