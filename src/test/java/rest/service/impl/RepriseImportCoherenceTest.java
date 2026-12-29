package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.itextpdf.text.Document;
import com.itextpdf.text.Element;
import com.itextpdf.text.Font;
import com.itextpdf.text.PageSize;
import com.itextpdf.text.Paragraph;
import com.itextpdf.text.Phrase;
import com.itextpdf.text.Rectangle;
import com.itextpdf.text.pdf.PdfPCell;
import com.itextpdf.text.pdf.PdfPTable;
import com.itextpdf.text.pdf.PdfWriter;
import java.io.ByteArrayOutputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

/**
 * Import des mois repris (CSV, Excel, PDF ; decision du 29/12) : ce qui est ecrit dans un fichier est relu a
 * l'identique, quel que soit le format ; ce qui est douteux est refuse, jamais devine. Graine fixe.
 */
class RepriseImportCoherenceTest {

    private static final String[] TITRES = { "CA TTC", "Achats TTC", "CA HT", "Nombre de ventes", "Comptant", "Crédit",
            "Marge", "TVA" };
    private static final String[] NOMS = { "Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août",
            "Septembre", "Octobre", "Novembre", "Décembre" };

    private static final class Cas {
        final List<YearMonth> mois = new ArrayList<>();
        final List<Long[]> v = new ArrayList<>();
    }

    private static Cas cas(Random r) {
        Cas c = new Cas();
        YearMonth m = YearMonth.of(2015 + r.nextInt(8), 1 + r.nextInt(12));
        int n = 1 + r.nextInt(24);
        for (int i = 0; i < n; i++) {
            long ca = r.nextInt(8) == 0 ? r.nextInt(1000) : (long) (r.nextDouble() * 900_000_000L);
            long comptant = (long) (r.nextDouble() * ca);
            Long[] v = { ca, (long) (r.nextDouble() * 700_000_000L), (long) (ca * 0.9), (long) r.nextInt(20000),
                    comptant, ca - comptant, r.nextInt(4) == 0 ? -(ca / 10) : ca / 4, ca / 20 };
            for (int k = 2; k < 8; k++) {
                if (r.nextInt(5) == 0) {
                    v[k] = null;
                }
            }
            c.mois.add(m);
            c.v.add(v);
            m = m.plusMonths(1);
        }
        return c;
    }

    private static String moisEcrit(YearMonth m, int forme) {
        int a = m.getYear(), n = m.getMonthValue();
        switch (forme) {
        case 0:
            return m.toString();
        case 1:
            return String.format("%02d/%d", n, a);
        case 2:
            return NOMS[n - 1] + " " + a;
        case 3:
            return String.format("01/%02d/%d", n, a);
        case 4:
            return NOMS[n - 1].toUpperCase() + "-" + String.valueOf(a).substring(2);
        default:
            return "" + a + String.format("%02d", n);
        }
    }

    private static String groupe(long v, String sep) {
        String s = String.valueOf(Math.abs(v));
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            if (i > 0 && (s.length() - i) % 3 == 0) {
                b.append(sep);
            }
            b.append(s.charAt(i));
        }
        return (v < 0 ? "-" : "") + b;
    }

    private static void verifier(Cas c, RepriseImport.Lecture l, String contexte) {
        assertNull(l.erreur, contexte + " : " + l.erreur);
        assertEquals(c.mois.size(), l.lignes.size(), contexte + " : nombre de mois");
        for (int i = 0; i < c.mois.size(); i++) {
            RepriseImport.Ligne x = l.lignes.get(i);
            assertNull(x.erreur, contexte + " ligne " + i + " : " + x.erreur);
            assertEquals(c.mois.get(i).toString(), x.mois, contexte);
            for (int k = 0; k < 8; k++) {
                assertEquals(c.v.get(i)[k], x.v[k], contexte + " " + x.mois + " " + TITRES[k]);
            }
        }
        assertTrue(l.alertes.isEmpty(), contexte + " : " + l.alertes);
    }

    private static Long total(Cas c, int k) {
        long t = 0;
        for (Long[] v : c.v) {
            t += v[k] == null ? 0 : v[k];
        }
        return t;
    }

    @Test
    void csvReluAIdentique() {
        Random r = new Random(29122026L);
        String[] groupes = { "", " ", "\u00a0", ".", "\u202f" };
        for (int n = 0; n < 3000; n++) {
            Cas c = cas(r);
            char sep = ";\t|".charAt(r.nextInt(3));
            String g = groupes[r.nextInt(groupes.length)];
            int forme = r.nextInt(6);
            StringBuilder b = new StringBuilder(r.nextBoolean() ? "\uFEFF" : "");
            if (r.nextBoolean()) {
                b.append("Pharmacie d'essai").append(sep).append("édité le 01/01/2026\r\n\r\n");
            }
            b.append("Mois");
            for (String t : TITRES) {
                b.append(sep).append(t);
            }
            b.append("\r\n");
            for (int i = 0; i < c.mois.size(); i++) {
                b.append(moisEcrit(c.mois.get(i), forme));
                for (Long v : c.v.get(i)) {
                    b.append(sep).append(v == null ? "" : groupe(v, g));
                }
                b.append("\r\n");
            }
            if (r.nextBoolean()) {
                b.append("TOTAL");
                for (int k = 0; k < 8; k++) {
                    b.append(sep).append(groupe(total(c, k), g));
                }
                b.append("\r\n");
            }
            boolean windows = !g.equals("\u202f") && b.charAt(0) != '\uFEFF' && r.nextBoolean();
            verifier(c,
                    RepriseImport.lire(
                            b.toString().getBytes(windows ? Charset.forName("windows-1252") : StandardCharsets.UTF_8)),
                    "csv " + n);
        }
    }

    @Test
    void excelReluAIdentique() throws Exception {
        Random r = new Random(29122027L);
        for (int n = 0; n < 60; n++) {
            Cas c = cas(r);
            boolean texte = r.nextInt(3) == 0;
            try (Workbook w = r.nextBoolean() ? new XSSFWorkbook() : new HSSFWorkbook()) {
                Sheet f = w.createSheet();
                CellStyle date = w.createCellStyle();
                date.setDataFormat(w.createDataFormat().getFormat("mmm-yy"));
                Row h = f.createRow(2);
                h.createCell(1).setCellValue("Période");
                for (int k = 0; k < 8; k++) {
                    h.createCell(k + 2).setCellValue(TITRES[k]);
                }
                for (int i = 0; i < c.mois.size(); i++) {
                    Row x = f.createRow(3 + i);
                    Cell m = x.createCell(1);
                    if (texte) {
                        m.setCellValue(moisEcrit(c.mois.get(i), 2));
                    } else {
                        m.setCellValue(java.sql.Date.valueOf(c.mois.get(i).atDay(1)));
                        m.setCellStyle(date);
                    }
                    for (int k = 0; k < 8; k++) {
                        if (c.v.get(i)[k] != null) {
                            if (texte) {
                                x.createCell(k + 2).setCellValue(groupe(c.v.get(i)[k], " "));
                            } else {
                                x.createCell(k + 2).setCellValue(c.v.get(i)[k].doubleValue());
                            }
                        }
                    }
                }
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                w.write(o);
                verifier(c, RepriseImport.lire(o.toByteArray()), "excel " + n);
            }
        }
    }

    /** Tableau PDF : titre, en-tete repetee a chaque page, bordures ou non, montants a droite, a gauche ou centres. */
    private static byte[] pdf(Cas c, Random r) throws Exception {
        Document d = new Document(PageSize.A4.rotate(), 20, 20, 20, 20);
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        PdfWriter.getInstance(d, o);
        d.open();
        d.add(new Paragraph("Statistiques mensuelles - Pharmacie d'essai"));
        d.add(new Paragraph("Édité le 01/01/2026 - page 1"));
        PdfPTable t = new PdfPTable(9);
        t.setWidthPercentage(100);
        t.setSpacingBefore(10);
        t.setHeaderRows(1);
        Font p = new Font(Font.FontFamily.HELVETICA, 7 + r.nextInt(3));
        int bord = r.nextBoolean() ? Rectangle.BOX : Rectangle.NO_BORDER;
        int cote = new int[] { Element.ALIGN_RIGHT, Element.ALIGN_RIGHT, Element.ALIGN_CENTER, Element.ALIGN_LEFT }[r
                .nextInt(4)];
        int coteTitre = r.nextBoolean() ? cote : Element.ALIGN_CENTER;
        int forme = r.nextInt(4);
        List<String[]> rangs = new ArrayList<>();
        String[] h = new String[9];
        h[0] = "Mois";
        System.arraycopy(TITRES, 0, h, 1, 8);
        rangs.add(h);
        for (int i = 0; i < c.mois.size(); i++) {
            String[] x = new String[9];
            x[0] = moisEcrit(c.mois.get(i), forme);
            for (int k = 0; k < 8; k++) {
                x[k + 1] = c.v.get(i)[k] == null ? "" : groupe(c.v.get(i)[k], " ");
            }
            rangs.add(x);
        }
        String[] tot = new String[9];
        tot[0] = "Total";
        for (int k = 0; k < 8; k++) {
            tot[k + 1] = groupe(total(c, k), " ");
        }
        rangs.add(tot);
        for (int i = 0; i < rangs.size(); i++) {
            for (int k = 0; k < 9; k++) {
                PdfPCell x = new PdfPCell(new Phrase(rangs.get(i)[k], p));
                x.setBorder(bord);
                x.setNoWrap(true);
                x.setHorizontalAlignment(k == 0 ? Element.ALIGN_LEFT : i == 0 ? coteTitre : cote);
                t.addCell(x);
            }
        }
        d.add(t);
        d.close();
        return o.toByteArray();
    }

    @Test
    void pdfReluAIdentique() throws Exception {
        Random r = new Random(29122028L);
        int refus = 0, total = 0;
        for (int n = 0; n < 200; n++) {
            Cas c = cas(r);
            RepriseImport.Lecture l = RepriseImport.lire(pdf(c, r));
            assertNull(l.erreur, "pdf " + n + " : " + l.erreur);
            assertEquals(c.mois.size(), l.lignes.size(), "pdf " + n);
            boolean refuse = false;
            for (RepriseImport.Ligne x : l.lignes) {
                total++;
                if (x.erreur != null) {
                    /* colonne entierement vide : le montant voisin peut etre incertain ; refuse, jamais mal range */
                    assertTrue(x.erreur.contains("incertaine"), "pdf " + n + " : " + x.erreur);
                    refus++;
                    refuse = true;
                }
            }
            if (!refuse) {
                verifier(c, l, "pdf " + n);
            }
        }
        System.out.println("PDF : " + refus + " refus sur " + total);
        assertTrue(refus * 100 <= total * 2, refus + " refus sur " + total);
    }

    private static RepriseImport.Lecture csv(String s) {
        return RepriseImport.lire(s.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void montantsEcritsDeToutesLesFacons() {
        String[][] t = { { "1234567", "1234567" }, { "1 234 567", "1234567" }, { "1.234.567", "1234567" },
                { "1,234,567", "1234567" }, { "850.000", "850000" }, { "1 234,50", "1234.50" },
                { "1.234.567,8", "1234567.8" }, { "1 234 567 FCFA", "1234567" }, { "1 234 F", "1234" },
                { "-1 500", "-1500" }, { "(1 500)", "-1500" }, { "0", "0" }, { "1234.00", "1234.00" } };
        for (String[] x : t) {
            assertEquals(0, new java.math.BigDecimal(x[1]).compareTo(RepriseImport.montant(x[0], false)), x[0]);
        }
        /* Excel : une virgule vient toujours d'un nombre decimal */
        assertEquals(0, new java.math.BigDecimal("1234.567").compareTo(RepriseImport.montant("1234,567", true)));
        /* ... sauf un texte « 1,000 » : milliers ou decimales, on ne sait pas ; refuse */
        assertThrows(NumberFormatException.class, () -> RepriseImport.montant("1,000", true));
        assertNull(RepriseImport.montant("", false));
        assertNull(RepriseImport.montant(" - ", false));
        for (String x : new String[] { "12 34 567", "1.23.456", "abc", "1e3", "12-5", "1 234 56", "1.234,567.890",
                "1234 567" }) {
            assertThrows(NumberFormatException.class, () -> RepriseImport.montant(x, false), x);
        }
    }

    @Test
    void moisReconnusOuRefuses() {
        String[][] t = { { "2025-03", "2025-03" }, { "03/2025", "2025-03" }, { "3/2025", "2025-03" },
                { "2025/03", "2025-03" }, { "mars 2025", "2025-03" }, { "MARS-25", "2025-03" },
                { "Févr. 2024", "2024-02" }, { "août 2023", "2023-08" }, { "déc-23", "2023-12" },
                { "31/12/2024", "2024-12" }, { "2024-12-31", "2024-12" }, { "202412", "2024-12" } };
        for (String[] x : t) {
            assertEquals(YearMonth.parse(x[1]), RepriseImport.mois(x[0]), x[0]);
        }
        for (String x : new String[] { "", "mars", "03/25", "13/2025", "Total", "2025", "31/02/2025", "jui 2025",
                "202513" }) {
            assertNull(RepriseImport.mois(x), x);
        }
    }

    @Test
    void ceQuiEstDouteuxEstRefuse() {
        /* doublon : les deux lignes refusees (fichier par jour, par exemple) */
        RepriseImport.Lecture l = csv("Mois;CA TTC;Achats TTC\n01/03/2025;100;50\n02/03/2025;200;60\n2025-04;10;5\n");
        assertNotNull(l.lignes.get(0).erreur);
        assertNotNull(l.lignes.get(1).erreur);
        assertNull(l.lignes.get(2).erreur);
        /* deux colonnes pour le meme montant */
        assertNotNull(csv("Mois;CA TTC;CA;Achats TTC\n2025-03;1;2;3\n").erreur);
        /* achats HT seulement : pas pris pour des achats TTC */
        assertTrue(csv("Mois;CA TTC;Achats HT\n2025-03;1;2\n").erreur.contains("Achats TTC"));
        /* cumul, taux, annee precedente : jamais lus */
        l = csv("Mois;CA TTC;CA TTC N-1;Cumul CA TTC;Achats TTC;Taux de marge;Marge %\n2025-03;1;7;8;3;30;30\n");
        assertNull(l.erreur);
        assertEquals(1L, l.lignes.get(0).v[0]);
        assertEquals(3L, l.lignes.get(0).v[1]);
        assertNull(l.lignes.get(0).v[6]);
        /* montant illisible : la ligne est refusee, les autres restent */
        l = csv("Mois;CA TTC;Achats TTC\n2025-03;12 34;50\n2025-04;200;60\n");
        assertTrue(l.lignes.get(0).erreur.contains("CA TTC"), l.lignes.get(0).erreur);
        assertNull(l.lignes.get(1).erreur);
        /* total du fichier different : signale */
        l = csv("Mois;CA TTC;Achats TTC\n2025-03;100;50\n2025-04;200;60\nTotal;999;110\n");
        assertEquals(1, l.alertes.size());
        assertTrue(l.alertes.get(0).contains("CA TTC"));
        /* centimes : arrondis et signales */
        l = csv("Mois;CA TTC;Achats TTC\n2025-03;100,50;49,4\n");
        assertEquals(101L, l.lignes.get(0).v[0]);
        assertEquals(49L, l.lignes.get(0).v[1]);
        assertTrue(l.lignes.get(0).arrondi);
        /* mois sans aucun montant (modele non rempli) et texte libre : ignores, mais dits */
        l = csv("Mois;CA TTC;Achats TTC\n2025-03;;\n2025-04;1;2\nRemarque;;\n");
        assertEquals(1, l.lignes.size());
        assertEquals(2, l.ignorees.size());
        /* annee dans sa propre colonne */
        l = csv("Année;Mois;CA TTC;Achats TTC\n2025;3;1;2\n2025;avril;1;2\n");
        assertEquals("2025-03", l.lignes.get(0).mois);
        assertEquals("2025-04", l.lignes.get(1).mois);
        /* separateur virgule, montants entre guillemets */
        l = csv("Mois,CA TTC,Achats TTC\n2025-03,\"1,234,567\",\"50\"\n");
        assertEquals(1234567L, l.lignes.get(0).v[0]);
        /* rien d'utilisable */
        assertNotNull(csv("bonjour\n").erreur);
        assertNotNull(RepriseImport.lire(new byte[0]).erreur);
        assertNotNull(RepriseImport.lire("%PDF-1.4 abime".getBytes(StandardCharsets.UTF_8)).erreur);
    }

    /**
     * Titres a gauche, montants a droite, colonne voisine vide : le montant n'est jamais donne a la mauvaise colonne.
     */
    @Test
    void pdfColonneVideJamaisConfondue() throws Exception {
        Document d = new Document(PageSize.A4.rotate());
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        PdfWriter w = PdfWriter.getInstance(d, o);
        d.open();
        com.itextpdf.text.pdf.PdfContentByte c = w.getDirectContent();
        c.beginText();
        c.setFontAndSize(com.itextpdf.text.pdf.BaseFont.createFont(), 10);
        String[] h = { "Mois", "CA TTC", "Achats TTC", "CA HT", "TVA" };
        for (int i = 0; i < 5; i++) {
            c.showTextAligned(Element.ALIGN_LEFT, h[i], 50 + 100 * i, 500, 0);
        }
        c.showTextAligned(Element.ALIGN_LEFT, "2025-03", 50, 480, 0);
        c.showTextAligned(Element.ALIGN_RIGHT, "123 456 789 012", 245, 480, 0);
        c.showTextAligned(Element.ALIGN_RIGHT, "123 456 789", 345, 480, 0);
        c.showTextAligned(Element.ALIGN_RIGHT, "55 000", 447, 480, 0);
        c.endText();
        d.close();
        RepriseImport.Ligne x = RepriseImport.lire(o.toByteArray()).lignes.get(0);
        assertTrue(x.erreur != null && x.erreur.contains("incertaine"), "TVA lue : " + x.v[7] + " " + x.erreur);
        assertNull(x.v[7]);
    }

    private static final YearMonth COURANT = YearMonth.of(2026, 12), BASC = YearMonth.of(2026, 10);

    private static org.json.JSONObject ligne(org.json.JSONObject a, int i) {
        return a.getJSONArray("lignes").getJSONObject(i);
    }

    @Test
    void apercuDitCeQuiSeraEcrit() {
        java.util.Map<String, Long[]> base = new java.util.HashMap<>();
        base.put("2025-03", new Long[] { 100L, 50L, 90L, 7L, 60L, 40L, 10L, 5L });
        base.put("2025-04", new Long[] { 100L, 50L, 90L, 7L, 60L, 40L, 10L, 5L });
        String f = "Mois;CA TTC;Achats TTC\n2025-03;100;50\n2025-04;101;50\n2025-05;1;2\n2026-11;1;2\n2027-01;1;2\n";
        for (boolean detaillee : new boolean[] { false, true }) {
            org.json.JSONObject a = RepriseImport.apercu(csv(f), base, detaillee, COURANT, BASC);
            assertEquals("IDENTIQUE", ligne(a, 0).getString("etat"));
            assertEquals(90L, ligne(a, 0).getLong("caHt"), "colonne absente, CA inchange : valeur gardee");
            assertEquals("REMPLACE", ligne(a, 1).getString("etat"));
            assertTrue(ligne(a, 1).isNull("caHt"), "CA change : l'ancien CA HT ne vaut plus");
            assertEquals(100L, ligne(a, 1).getJSONObject("avant").getLong("caTtc"));
            assertEquals("NOUVEAU", ligne(a, 2).getString("etat"));
            assertEquals("ERREUR", ligne(a, 3).getString("etat"), "mois entierement dans Prestige");
            assertEquals("ERREUR", ligne(a, 4).getString("etat"), "mois futur");
        }
        /* saisie simple : le detail du fichier n'est pas importe, et c'est dit ; detaillee : il est controle */
        f = "Mois;CA TTC;Achats TTC;Comptant;Crédit\n2025-05;100;2;60;41\n";
        org.json.JSONObject s = RepriseImport.apercu(csv(f), base, false, COURANT, BASC);
        assertEquals("NOUVEAU", ligne(s, 0).getString("etat"));
        assertTrue(ligne(s, 0).isNull("comptant"));
        assertEquals(2, s.getJSONArray("colonnesNonImportees").length());
        assertEquals("ERREUR", ligne(RepriseImport.apercu(csv(f), base, true, COURANT, BASC), 0).getString("etat"));
    }

    /* ---------------- retour Codex du 29/12 (import) : un test par point */

    @Test
    void codexTitresTrompeurs() {
        assertNotNull(csv("Mois;CA TTC N-2;Achats TTC\n2025-01;80000;50000\n").erreur, "annee N-2");
        assertNotNull(csv("Mois;CA TTC;Achats nets HTVA\n2025-01;100000;50000\n").erreur, "achats HTVA");
        RepriseImport.Lecture l = csv("Mois;C.A. T.T.C.;Achats T.T.C.;C.A. H.T.\n01/2025;100000;60000;90000\n");
        assertNull(l.erreur, "sigles a points : " + l.erreur);
        assertEquals(90000L, l.lignes.get(0).v[2]);
        /* titre qui porte une annee : elle doit etre celle du mois */
        l = csv("Mois;CA TTC 2024;Achats TTC\n2024-01;1;2\n2025-01;1;2\n");
        assertNull(l.lignes.get(0).erreur);
        assertNotNull(l.lignes.get(1).erreur);
    }

    @Test
    void codexPeriodeDePlusieursMois() {
        assertNull(RepriseImport.mois("2025-01-01 au 2025-03-31"));
        assertEquals(YearMonth.of(2025, 1), RepriseImport.mois("2025-01-31 00:00:00"));
    }

    @Test
    void codexErreurExcel() throws Exception {
        try (Workbook w = new XSSFWorkbook()) {
            Sheet f = w.createSheet();
            String[] h = { "Mois", "CA TTC", "Achats TTC", "CA HT" };
            Row t = f.createRow(0), x = f.createRow(1);
            for (int k = 0; k < 4; k++) {
                t.createCell(k).setCellValue(h[k]);
            }
            x.createCell(0).setCellValue("2025-01");
            x.createCell(1).setCellValue(100000);
            x.createCell(2).setCellValue(60000);
            x.createCell(3).setCellErrorValue(org.apache.poi.ss.usermodel.FormulaError.DIV0.getCode());
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            w.write(o);
            assertNotNull(RepriseImport.lire(o.toByteArray()).lignes.get(0).erreur, "#DIV/0! pris pour une case vide");
        }
    }

    @Test
    void codexPdfTropLong() throws Exception {
        Document d = new Document(PageSize.A4);
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        PdfWriter.getInstance(d, o);
        d.open();
        for (int i = 0; i < 201; i++) {
            PdfPTable t = new PdfPTable(3);
            for (String x : new String[] { "Mois", "CA TTC", "Achats TTC",
                    YearMonth.of(2000, 1).plusMonths(i).toString(), "100000", "60000" }) {
                t.addCell(x);
            }
            d.add(t);
            d.newPage();
        }
        d.close();
        assertNotNull(RepriseImport.lire(o.toByteArray()).erreur, "pages perdues sans le dire");
    }

    @Test
    void codexTotalInverifiable() {
        RepriseImport.Lecture l = csv(
                "Mois;CA TTC;Achats TTC\n2025-01;100000;60000\n2025-02;illisible;50000\nTotal;900000;110000\n");
        assertEquals(1, l.alertes.size());
    }

    @Test
    void codexDetailEffaceAnnonce() {
        java.util.Map<String, Long[]> base = new java.util.HashMap<>();
        base.put("2025-01", new Long[] { 100L, 50L, null, null, 60L, 40L, 10L, 5L });
        String m = ligne(
                RepriseImport.apercu(csv("Mois;CA TTC;Achats TTC\n2025-01;120;50\n"), base, false, COURANT, BASC), 0)
                        .getString("message");
        assertTrue(m.contains("effacé"), m);
        m = ligne(RepriseImport.apercu(csv("Mois;CA TTC;Achats TTC\n2025-01;100;55\n"), base, false, COURANT, BASC), 0)
                .getString("message");
        assertEquals("", m, "CA inchange : rien d'efface");
    }

    @Test
    void confirmationToutOuRien() {
        java.util.Map<String, Long[]> base = java.util.Collections.singletonMap("2025-03",
                new Long[] { 7L, 3L, null, null, null, null, null, null });
        String ok = "{mois:'2025-05',caTtc:10,achatsTtc:5,comptant:4}";
        List<RepriseImport.Ligne> l = RepriseImport.confirmees(new org.json.JSONArray(
                "[" + ok + ",{mois:'2025-03',caTtc:10,achatsTtc:5,remplace:true," + "avant:{caTtc:7,achatsTtc:3}}]"),
                base, false, COURANT, BASC);
        assertEquals(2, l.size());
        assertNull(l.get(0).v[4], "saisie simple : detail jamais pris");
        for (String x : new String[] { "[]", "[1]", "[" + ok + "," + ok + "]",
                "[" + ok + ",{mois:'2025-03',caTtc:10,achatsTtc:5}]",
                "[" + ok + ",{mois:'2025-06',caTtc:-1,achatsTtc:5}]", "[{mois:'2025-06',caTtc:'1.5',achatsTtc:5}]",
                "[{mois:'2025-06',achatsTtc:5}]", "[{mois:'2026-11',caTtc:1,achatsTtc:5}]" }) {
            assertThrows(IllegalArgumentException.class,
                    () -> RepriseImport.confirmees(new org.json.JSONArray(x), base, false, COURANT, BASC), x);
        }
        assertThrows(IllegalArgumentException.class, () -> RepriseImport.confirmees(null, base, false, COURANT, BASC));
    }

    /** Relecture du 29/12 : l'apercu confirme doit etre celui de la base ; sinon la saisie d'un collegue est perdue. */
    @Test
    void codexMoisChangeDepuisLApercu() {
        Random r = new Random(2912);
        for (int i = 0; i < 3000; i++) {
            Long[] vu = new Long[8];
            for (int k = 0; k < 8; k++) {
                vu[k] = k > 1 && r.nextInt(3) == 0 ? null : (long) r.nextInt(1000);
            }
            Long[] base = vu.clone();
            boolean change = r.nextBoolean();
            if (change) {
                int k = r.nextInt(8);
                base[k] = k > 1 && base[k] != null && r.nextBoolean() ? null : (base[k] == null ? 0 : base[k] + 1);
            }
            org.json.JSONObject avant = new org.json.JSONObject();
            for (int k = 0; k < 8; k++) {
                avant.put(RepriseImport.CLES[k], vu[k] == null ? org.json.JSONObject.NULL : vu[k]);
            }
            org.json.JSONArray a = new org.json.JSONArray().put(new org.json.JSONObject().put("mois", "2025-03")
                    .put("caTtc", 5000).put("achatsTtc", 10).put("remplace", true).put("avant", avant));
            java.util.Map<String, Long[]> m = java.util.Collections.singletonMap("2025-03", base);
            if (change) {
                String e = assertThrows(IllegalArgumentException.class,
                        () -> RepriseImport.confirmees(a, m, false, COURANT, BASC)).getMessage();
                assertTrue(e.contains("entre-temps"), e);
            } else {
                assertEquals(1, RepriseImport.confirmees(a, m, false, COURANT, BASC).size());
            }
            assertThrows(IllegalArgumentException.class,
                    () -> RepriseImport.confirmees(a, java.util.Collections.emptyMap(), false, COURANT, BASC),
                    "mois retire entre-temps");
        }
    }

    @Test
    void codexMontantsEnMilliers() {
        for (String u : new String[] { "(milliers de FCFA)", "(kFCFA)", "en milliers", "(K FCFA)", "(millions)", "KF",
                "(en milliers F CFA)", "(en K)", "(K F)", "(×1000)", "(x 1 000)", "(x1000)", "(X1 000 F)" }) {
            RepriseImport.Lecture l = csv("Mois;CA TTC " + u + ";Achats TTC " + u + "\n2025-01;12500;8700\n");
            assertNotNull(l.erreur, u);
            assertTrue(l.erreur.contains("milliers"), l.erreur);
        }
        for (String u : new String[] { "", " (FCFA)", " F CFA", " en francs", " (FCFA avec séparateur de milliers)" }) {
            assertNull(csv("Mois;CA TTC" + u + ";Achats TTC" + u + "\n2025-01;12500;8700\n").erreur, u);
        }
        assertEquals(1,
                csv("Montants en milliers de FCFA\nMois;CA TTC;Achats TTC\n2025-01;12500;8700\n").alertes.size());
        assertEquals(1,
                csv("Mois;CA TTC;Achats TTC\n2025-01;12500;8700\nMontants en milliers de FCFA\n").alertes.size());
        assertEquals(1, csv("Mois;CA TTC;Achats TTC;Unité\n2025-01;12500;8700;milliers de FCFA\n").alertes.size());
        assertEquals(0, csv("Mois;CA TTC;Achats TTC;Unité\n2025-01;12500;8700;FCFA\n").alertes.size());
        for (String x : new String[] { "1000", "1 000", "1000 clients" }) {
            assertEquals(0, csv("Mois;CA TTC;Achats TTC;Objectif\n2025-01;12500;8700;" + x + "\n").alertes.size(), x);
        }
    }

    /** Une colonne que la saisie simple n'importe pas ne bloque pas le fichier ; en saisie detaillee, elle refuse. */
    @Test
    void codexColonneNonImportee() {
        java.util.Map<String, Long[]> vide = java.util.Collections.emptyMap();
        for (String x : new String[] {
                "Mois;CA TTC;Achats TTC;Marge (milliers de FCFA)\n2025-01;12500000;8700000;3800\n",
                "Mois;CA TTC;Achats TTC;TVA\n2025-01;100000;60000;-0,49\n",
                "Mois;CA TTC;Achats TTC;TVA\n2025-01;100000;60000;illisible\n",
                "Mois;CA TTC;Achats TTC;TVA;TVA\n2025-01;100000;60000;5;6\n" }) {
            org.json.JSONObject simple = RepriseImport.apercu(csv(x), vide, false, COURANT, BASC);
            assertTrue(simple.getBoolean("success"), x);
            assertEquals("NOUVEAU", ligne(simple, 0).getString("etat"), x);
            org.json.JSONObject detail = RepriseImport.apercu(csv(x), vide, true, COURANT, BASC);
            assertTrue(!detail.getBoolean("success") || "ERREUR".equals(ligne(detail, 0).getString("etat")), x);
        }
    }

    @Test
    void codexValeurSousAucunTitre() throws Exception {
        assertNotNull(csv("Mois;CA TTC;Achats TTC\n01/2025;100000;;60000\n").lignes.get(0).erreur);
        try (Workbook w = new XSSFWorkbook()) {
            Sheet s = w.createSheet();
            Row t = s.createRow(0);
            t.createCell(0).setCellValue("Mois");
            t.createCell(1).setCellValue("CA TTC");
            t.createCell(2).setCellValue("Achats TTC");
            Row x = s.createRow(1);
            x.createCell(0).setCellValue("2025-01");
            x.createCell(1).setCellValue(100000);
            x.createCell(3).setCellValue(60000);
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            w.write(o);
            assertNotNull(RepriseImport.lire(o.toByteArray()).lignes.get(0).erreur);
        }
    }

    @Test
    void codexControleAvantArrondi() {
        String t = "Mois;CA TTC;Achats TTC;CA HT;Nombre de ventes;Marge\n2025-01;";
        for (String x : new String[] { "100000;-0,49;;;", "100000;(0,49);;;", "-0,2;5;;;", "100000;5;-0,1;;",
                "100000;5;;12,75;", "100000;5;;-0,3;" }) {
            assertNotNull(csv(t + x + "\n").lignes.get(0).erreur, x);
        }
        for (String x : new String[] { "100000;0,49;;;", "100000;5;;12,00;", "100000;5;;;-0,4" }) {
            assertNull(csv(t + x + "\n").lignes.get(0).erreur, x);
        }
    }

    /** Un classeur fabrique par un logiciel peut porter une formule jamais calculee : ce n'est pas un zero. */
    @Test
    void codexFormuleJamaisCalculee() throws Exception {
        try (Workbook w = new XSSFWorkbook()) {
            Sheet s = w.createSheet();
            Row t = s.createRow(0);
            t.createCell(0).setCellValue("Mois");
            t.createCell(1).setCellValue("CA TTC");
            t.createCell(2).setCellValue("Achats TTC");
            for (int i = 1; i < 4; i++) {
                Row x = s.createRow(i);
                x.createCell(0).setCellValue("2025-0" + i);
                x.createCell(1).setCellValue(100000);
                x.createCell(2).setCellFormula("30000+30000");
            }
            w.getCreationHelper().createFormulaEvaluator().evaluateFormulaCell(s.getRow(1).getCell(2));
            /* resultat absent, puis vide (openpyxl) */
            ((org.apache.poi.xssf.usermodel.XSSFCell) s.getRow(2).getCell(2)).getCTCell().unsetV();
            ((org.apache.poi.xssf.usermodel.XSSFCell) s.getRow(3).getCell(2)).getCTCell().setV("");
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            w.write(o);
            RepriseImport.Lecture l = RepriseImport.lire(o.toByteArray());
            assertNull(l.lignes.get(0).erreur);
            assertEquals(60000L, l.lignes.get(0).v[1]);
            for (int i = 1; i < 3; i++) {
                assertNotNull(l.lignes.get(i).erreur, "formule jamais calculee lue " + l.lignes.get(i).v[1]);
            }
        }
    }

    @Test
    void codexExcelTropLourd() {
        byte[] f = new byte[5 * 1024 * 1024 + 1];
        f[0] = 0x50;
        f[1] = 0x4b;
        f[2] = 3;
        f[3] = 4;
        String e = RepriseImport.lire(f).erreur;
        assertTrue(e.contains("5 Mo") && e.contains("CSV"), e);
    }

    @Test
    void modeleRelu() {
        for (boolean detaillee : new boolean[] { false, true }) {
            String m = RepriseImport.modele(BASC, detaillee);
            /* tel quel : aucun montant, aucun mois importe */
            assertNotNull(csv(m).erreur);
            RepriseImport.Lecture l = csv(m.replaceAll("(?m)^(\\d\\d/\\d{4});;", "$1;200;100"));
            assertNull(l.erreur, l.erreur);
            assertEquals(12, l.lignes.size());
            assertEquals("2026-10", l.lignes.get(11).mois);
            for (int k = 0; k < 8; k++) {
                assertEquals(k < (detaillee ? 8 : 4), l.colonnes[k] != null, "colonne " + k);
            }
        }
    }

    @Test
    void pdfSansTexteOuColonnesCollees() throws Exception {
        Document d = new Document();
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        PdfWriter w = PdfWriter.getInstance(d, o);
        d.open();
        w.getDirectContent().rectangle(10, 10, 100, 100);
        w.getDirectContent().fill();
        d.close();
        assertTrue(RepriseImport.lire(o.toByteArray()).erreur.contains("scann"));
        /* deux montants si serres qu'ils n'en font qu'un : jamais « 100200 300400 » pris pour un seul montant */
        d = new Document();
        o = new ByteArrayOutputStream();
        w = PdfWriter.getInstance(d, o);
        d.open();
        com.itextpdf.text.pdf.BaseFont b = com.itextpdf.text.pdf.BaseFont.createFont();
        com.itextpdf.text.pdf.PdfContentByte c = w.getDirectContent();
        c.beginText();
        c.setFontAndSize(b, 10);
        String[][] rangs = { { "Mois", "50" }, { "CA TTC", "150" }, { "Achats TTC", "200" } };
        for (String[] x : rangs) {
            c.setTextMatrix(Float.parseFloat(x[1]), 700);
            c.showText(x[0]);
        }
        c.setTextMatrix(50, 680);
        c.showText("2025-03");
        c.setTextMatrix(155, 680);
        c.showText("100 200 300 400");
        c.endText();
        d.close();
        RepriseImport.Lecture l = RepriseImport.lire(o.toByteArray());
        assertNull(l.erreur, l.erreur);
        assertNotNull(l.lignes.get(0).erreur, "montants colles refuses");
    }
}
