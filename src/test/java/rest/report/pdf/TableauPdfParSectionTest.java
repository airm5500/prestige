package rest.report.pdf;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.itextpdf.text.pdf.PdfReader;
import com.itextpdf.text.pdf.parser.PdfTextExtractor;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import rest.service.impl.EcartsInventaire;

/** Plan du 27/12, point 1.1 : une page commence par emplacement, en-tetes repetes, pages numerotees par emplacement. */
class TableauPdfParSectionTest {

    private static final Pattern NUMERO = Pattern
            .compile("(BOX \\d+) : page (\\d+)/(\\d+)( · Document : page (\\d+)/(\\d+))?");

    private static void verifier(int[] produitsParBox) throws Exception {
        List<EcartsInventaire.Ligne> lignes = new ArrayList<>();
        for (int b = 0; b < produitsParBox.length; b++) {
            for (int i = 0; i < produitsParBox[b]; i++) {
                lignes.add(new EcartsInventaire.Ligne("BOX " + (b + 1), "34009" + (30000000 + b * 1000 + i),
                        "PRODUIT " + b + "-" + i, 1000 + i, 700 + i, 5, i % 2 == 0 ? 2 : 9, 4));
            }
        }
        TableauPdf.Edition e = new TableauPdf.Edition();
        e.titre = "LISTE DES ÉCARTS D'INVENTAIRE";
        PdfReader pdf = new PdfReader(
                TableauPdf.genererParSection(e, EcartsInventaire.sections(lignes, "", true, true)));
        int pages = pdf.getNumberOfPages(), rang = 0;
        String precedent = "";
        StringBuilder tout = new StringBuilder();
        for (int p = 1; p <= pages; p++) {
            String t = PdfTextExtractor.getTextFromPage(pdf, p);
            tout.append(t);
            Matcher m = NUMERO.matcher(t);
            assertTrue(m.find(), "page " + p + " numerotee : " + t);
            rang = m.group(1).equals(precedent) ? rang + 1 : 1;
            assertEquals(rang, Integer.parseInt(m.group(2)));
            assertTrue(rang <= Integer.parseInt(m.group(3)));
            boolean derniereDuBox = p == pages
                    || !PdfTextExtractor.getTextFromPage(pdf, p + 1).contains(m.group(1) + " : page");
            assertEquals(derniereDuBox, rang == Integer.parseInt(m.group(3)), "« 2/2 » seulement sur la derniere");
            assertEquals(produitsParBox.length > 1, m.group(4) != null, "page du document si plusieurs emplacements");
            if (m.group(4) != null) {
                assertEquals(p, Integer.parseInt(m.group(5)));
                assertEquals(pages, Integer.parseInt(m.group(6)));
            }
            for (int b = 1; b <= produitsParBox.length; b++) {
                boolean present = t.contains("PRODUIT " + (b - 1) + "-");
                assertTrue(!present || m.group(1).equals("BOX " + b), "un seul emplacement par page");
            }
            if (t.contains("PRODUIT ")) {
                assertTrue(t.contains("Désignation"), "en-tetes repetes page " + p);
            }
            precedent = m.group(1);
        }
        for (EcartsInventaire.Ligne l : lignes) {
            assertTrue(tout.indexOf(l.cip) >= 0, "produit perdu : " + l.cip);
        }
        assertTrue(tout.indexOf("Total général") > 0);
        pdf.close();
    }

    @Test
    void pagesParEmplacement() throws Exception {
        verifier(new int[] { 3 });
        verifier(new int[] { 80 });
        Random r = new Random(27122026L);
        for (int cas = 0; cas < 60; cas++) {
            int[] boites = new int[1 + r.nextInt(8)];
            for (int i = 0; i < boites.length; i++) {
                boites[i] = 1 + r.nextInt(r.nextInt(3) == 0 ? 90 : 25);
            }
            verifier(boites);
        }
    }

    @Test
    void sansEcartUnePage() throws Exception {
        PdfReader pdf = new PdfReader(TableauPdf.genererParSection(new TableauPdf.Edition(),
                EcartsInventaire.sections(new ArrayList<>(), "", true, false)));
        assertEquals(1, pdf.getNumberOfPages());
        assertTrue(PdfTextExtractor.getTextFromPage(pdf, 1).contains("Page 1/1"));
    }
}
