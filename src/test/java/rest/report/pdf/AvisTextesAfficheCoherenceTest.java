package rest.report.pdf;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.itextpdf.text.pdf.PdfReader;
import com.itextpdf.text.pdf.parser.PdfTextExtractor;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 01/12 (avis client, reglages) : textes de l'affiche modifiables (nom, adresse, titre, consigne, ligne sous
 * le QR, remerciement) ; vide = texte d'origine ; toujours une seule page, en A4 comme en A5, jusqu'aux longueurs
 * maximales des reglages.
 */
class AvisTextesAfficheCoherenceTest {

    private static final String LIEN = "http://41.207.12.34:8090/prestige/avis/?t=abc";

    private static String[] lire(byte[] pdf) throws Exception {
        PdfReader r = new PdfReader(pdf);
        try {
            StringBuilder s = new StringBuilder();
            for (int i = 1; i <= r.getNumberOfPages(); i++) {
                s.append(PdfTextExtractor.getTextFromPage(r, i)).append('\n');
            }
            return new String[] { String.valueOf(r.getNumberOfPages()), s.toString() };
        } finally {
            r.close();
        }
    }

    /** Comparaison sans les blancs (un texte long peut passer a la ligne). */
    private static boolean contient(String texte, String cherche) {
        return texte.replaceAll("\\s+", "").contains(cherche.replaceAll("\\s+", ""));
    }

    @Test
    void textesModifiesImprimes() throws Exception {
        AvisPdf.Textes t = new AvisPdf.Textes("Pharmacie Essai", "BP 771 YAMOUSSOUKRO — Tél. 2724361166 / 0708091011",
                "Donnez-nous votre avis", "Flashez le code avec votre téléphone", "2 minutes · anonyme",
                "Merci et à bientôt !");
        for (boolean a5 : new boolean[] { false, true }) {
            String[] l = lire(AvisPdf.affiche(t, LIEN, a5));
            assertEquals("1", l[0], "une seule page");
            for (String x : new String[] { "PHARMACIE ESSAI", "2724361166 / 0708091011", "Donnez-nous votre avis",
                    "Flashez le code", "2 minutes", "Merci et à bientôt" }) {
                assertTrue(contient(l[1], x), x + " absent : " + l[1]);
            }
            assertFalse(contient(l[1], AvisPdf.TITRE), "le titre d'origine est remplacé");
            assertFalse(contient(l[1], "Merci de nous aider"), "le remerciement d'origine est remplacé");
        }
    }

    @Test
    void videsDonnentLesTextesDOrigine() throws Exception {
        AvisPdf.Textes t = new AvisPdf.Textes("Pharmacie Essai", "Cocody", "  ", null, "", null);
        assertEquals(AvisPdf.TITRE, t.titre);
        assertEquals(AvisPdf.CONSIGNE, t.consigne);
        assertEquals(AvisPdf.POINTS, t.points);
        assertEquals(AvisPdf.MERCI, t.merci);
        String[] l = lire(AvisPdf.affiche(t, LIEN, false));
        assertTrue(contient(l[1], AvisPdf.TITRE) && contient(l[1], "Merci de nous aider"), l[1]);
        /* l'ancienne signature donne la meme affiche (textes d'origine) */
        assertEquals(lire(AvisPdf.affiche("Pharmacie Essai", "Cocody", LIEN, false))[1], l[1]);
    }

    /**
     * 300 jeux de textes tires au hasard (graine fixe), jusqu'aux longueurs maximales des reglages (nom 120, adresse
     * 200, titre 80, autres 160) : une seule page, en A4 et en A5, et chaque texte present.
     */
    @Test
    void troisCentsAffichesUneSeulePage() throws Exception {
        Random r = new Random(1_12_2026L);
        String mots = "pharmacie avis service accueil conseil rapide merci téléphone équipe santé Côte d'Ivoire BP 771 "
                + "Yamoussoukro 27 24 36 11 66 / 07 08 09 10 11 µ";
        String[] m = mots.split(" ");
        for (int i = 0; i < 300; i++) {
            List<String> x = new ArrayList<>();
            for (int max : new int[] { 120, 200, 80, 160, 160, 160 }) {
                int n = i % 10 == 0 ? max : 1 + r.nextInt(max);
                StringBuilder b = new StringBuilder();
                while (b.length() < n) {
                    b.append(b.length() == 0 ? "" : " ").append(m[r.nextInt(m.length)]);
                }
                x.add(b.substring(0, n).trim());
            }
            AvisPdf.Textes t = new AvisPdf.Textes(x.get(0), x.get(1), x.get(2), x.get(3), x.get(4), x.get(5));
            for (boolean a5 : new boolean[] { false, true }) {
                String[] l = lire(AvisPdf.affiche(t, LIEN, a5));
                assertEquals("1", l[0], "cas " + i + (a5 ? " A5" : " A4") + " : " + x);
                for (int k = 1; k < 6; k++) {
                    assertTrue(contient(l[1], x.get(k)), "cas " + i + " texte " + k + " : " + x.get(k));
                }
                assertTrue(contient(l[1], x.get(0).toUpperCase(java.util.Locale.FRANCE).replace('Μ', 'µ')),
                        "cas " + i + " nom");
            }
        }
    }
}
