package rest.report.pdf;

import com.itextpdf.text.BaseColor;
import com.itextpdf.text.Document;
import com.itextpdf.text.Element;
import com.itextpdf.text.Font;
import com.itextpdf.text.FontFactory;
import com.itextpdf.text.PageSize;
import com.itextpdf.text.Paragraph;
import com.itextpdf.text.Phrase;
import com.itextpdf.text.pdf.ColumnText;
import com.itextpdf.text.pdf.PdfContentByte;
import com.itextpdf.text.pdf.PdfPCell;
import com.itextpdf.text.pdf.PdfPTable;
import com.itextpdf.text.pdf.PdfPageEventHelper;
import com.itextpdf.text.pdf.PdfWriter;
import java.io.ByteArrayOutputStream;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

/**
 * Retours du 10/10 : edition PDF d'une liste a l'ecran (previsions, rappels, fidelite...), generee avec iText : aucun
 * modele a deployer. A4 paysage, nom de l'officine, titre et sous-titre (filtres), en-tete gris repete sur chaque page,
 * colonnes numeriques a droite, pied « Imprimé le ... par ... » et numero de page.
 */
public final class TableauPdf {

    private static final Font TITRE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 11);
    private static final Font SOUS_TITRE = FontFactory.getFont(FontFactory.HELVETICA, 8.5f);
    private static final Font OFFICINE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9);
    private static final Font ENTETE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 7f);
    private static final Font CELLULE = FontFactory.getFont(FontFactory.HELVETICA, 7f);
    private static final Font PIED = FontFactory.getFont(FontFactory.HELVETICA, 7f);
    private static final Font FILIGRANE = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 34f,
            new BaseColor(0xC0, 0x1B, 0x1B));
    private static final BaseColor GRIS_ENTETE = new BaseColor(0xE8, 0xE8, 0xE8);

    /** Description de l'edition. */
    public static final class Edition {
        public String officine, titre, sousTitre, imprimePar;
        public String[] entetes;
        public float[] largeurs;
        /** colonnes alignees a droite (nombres) */
        public boolean[] droite;
        /** mention en filigrane, en travers de chaque page, et en tete du pied (null : aucune) */
        public String filigrane;
    }

    private TableauPdf() {
    }

    private static final class Pied extends PdfPageEventHelper {
        private final String texte, filigrane;

        Pied(String texte) {
            this(texte, null);
        }

        Pied(String texte, String filigrane) {
            this.texte = filigrane == null || filigrane.trim().isEmpty() ? texte : filigrane + " · " + texte;
            this.filigrane = filigrane == null || filigrane.trim().isEmpty() ? null : filigrane;
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            PdfContentByte cb = writer.getDirectContent();
            if (filigrane != null) {
                PdfContentByte dessous = writer.getDirectContentUnder();
                dessous.saveState();
                com.itextpdf.text.pdf.PdfGState g = new com.itextpdf.text.pdf.PdfGState();
                g.setFillOpacity(0.16f);
                dessous.setGState(g);
                ColumnText.showTextAligned(dessous, Element.ALIGN_CENTER, new Phrase(filigrane, FILIGRANE),
                        document.getPageSize().getWidth() / 2, document.getPageSize().getHeight() / 2, 28);
                dessous.restoreState();
            }
            ColumnText.showTextAligned(cb, Element.ALIGN_LEFT, new Phrase(texte, PIED), document.leftMargin(),
                    document.bottomMargin() - 12, 0);
            ColumnText.showTextAligned(cb, Element.ALIGN_RIGHT, new Phrase("Page " + writer.getPageNumber(), PIED),
                    document.getPageSize().getWidth() - document.rightMargin(), document.bottomMargin() - 12, 0);
        }
    }

    public static byte[] generer(Edition e, List<String[]> lignes) {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Document doc = new Document(PageSize.A4.rotate(), 18, 18, 20, 30);
            PdfWriter writer = PdfWriter.getInstance(doc, out);
            writer.setPageEvent(new Pied(
                    "Imprimé le " + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))
                            + (e.imprimePar == null || e.imprimePar.isEmpty() ? "" : " par " + e.imprimePar),
                    e.filigrane));
            doc.open();
            if (e.officine != null && !e.officine.trim().isEmpty()) {
                doc.add(new Paragraph(e.officine, OFFICINE));
            }
            Paragraph t = new Paragraph(e.titre == null ? "" : e.titre, TITRE);
            t.setAlignment(Element.ALIGN_CENTER);
            doc.add(t);
            Paragraph st = new Paragraph(e.sousTitre == null ? "" : e.sousTitre, SOUS_TITRE);
            st.setAlignment(Element.ALIGN_CENTER);
            st.setSpacingAfter(8f);
            doc.add(st);
            PdfPTable table = e.largeurs != null ? new PdfPTable(e.largeurs) : new PdfPTable(e.entetes.length);
            table.setWidthPercentage(100f);
            table.setHeaderRows(1);
            for (int i = 0; i < e.entetes.length; i++) {
                PdfPCell c = new PdfPCell(new Phrase(e.entetes[i], ENTETE));
                c.setBackgroundColor(GRIS_ENTETE);
                c.setHorizontalAlignment(Element.ALIGN_CENTER);
                c.setVerticalAlignment(Element.ALIGN_MIDDLE);
                c.setPadding(3f);
                table.addCell(c);
            }
            for (String[] l : lignes) {
                for (int i = 0; i < e.entetes.length; i++) {
                    PdfPCell c = new PdfPCell(new Phrase(i < l.length && l[i] != null ? l[i] : "", CELLULE));
                    c.setHorizontalAlignment(e.droite != null && i < e.droite.length && e.droite[i]
                            ? Element.ALIGN_RIGHT : Element.ALIGN_LEFT);
                    c.setPadding(2.5f);
                    table.addCell(c);
                }
            }
            if (lignes.isEmpty()) {
                PdfPCell c = new PdfPCell(new Phrase("Aucune ligne.", CELLULE));
                c.setColspan(e.entetes.length);
                table.addCell(c);
            }
            doc.add(table);
            doc.close();
            return out.toByteArray();
        } catch (Exception ex) {
            throw new IllegalStateException("Édition PDF impossible", ex);
        }
    }

    /** Retours du 10/10 : une section d'une edition a plusieurs tableaux (titre de section, puis son tableau). */
    public static final class Section {
        public String titre;
        public String[] entetes;
        public float[] largeurs;
        public boolean[] droite;
        public List<String[]> lignes;
        /** edition par section seulement : colonnes en gras, et rangs des lignes entierement en gras */
        public boolean[] colonnesGras;
        public java.util.Set<Integer> lignesGras;
        /** edition par section seulement : posee a la suite de la precedente, sans nouvelle page (total general) */
        public boolean aLaSuite;
    }

    private static final Font ENTETE_GRAND = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 8.5f);
    private static final Font CELLULE_GRANDE = FontFactory.getFont(FontFactory.HELVETICA, 9.5f);
    private static final Font CELLULE_GRANDE_GRAS = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9.5f);
    private static final Font TITRE_SECTION = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 11.5f);

    /** Pages de chaque section, comptees a la premiere passe et imprimees a la seconde (« BOX A : page 1/2 »). */
    private static final class PagesSections extends PdfPageEventHelper {
        private final String texte;
        private final int[] totaux;
        private final int totalDocument;
        private final List<String> noms;
        private final int[] pages;
        private int courante;

        PagesSections(String texte, List<String> noms, PagesSections premierePasse) {
            this.texte = texte;
            this.noms = noms;
            this.pages = new int[Math.max(1, noms.size())];
            this.totaux = premierePasse == null ? null : premierePasse.pages;
            this.totalDocument = totaux == null ? 0 : java.util.Arrays.stream(totaux).sum();
        }

        @Override
        public void onEndPage(PdfWriter writer, Document document) {
            pages[courante]++;
            if (totaux == null) {
                return;
            }
            PdfContentByte cb = writer.getDirectContent();
            ColumnText.showTextAligned(cb, Element.ALIGN_LEFT, new Phrase(texte, PIED), document.leftMargin(),
                    document.bottomMargin() - 12, 0);
            ColumnText.showTextAligned(cb, Element.ALIGN_RIGHT,
                    new Phrase(numero(noms.isEmpty() ? null : noms.get(courante), pages[courante], totaux[courante],
                            writer.getPageNumber(), totalDocument, noms.size()), ENTETE_GRAND),
                    document.getPageSize().getWidth() - document.rightMargin(), document.bottomMargin() - 12, 0);
        }
    }

    /** « BOX A : page 1/2 », suivi de « · Document : page 5/38 » quand l'edition a plusieurs sections. */
    static String numero(String section, int page, int total, int pageDocument, int totalDocument, int sections) {
        if (section == null) {
            return "Page " + pageDocument + "/" + totalDocument;
        }
        String s = section + " : page " + page + "/" + total;
        return sections > 1 ? s + " · Document : page " + pageDocument + "/" + totalDocument : s;
    }

    /**
     * Plan du 27/12, point 1.1 : une section par debut de page, en grands caracteres ; titre de la section et en-tetes
     * repetes sur chaque page ; pages numerotees par section et sur tout le document.
     */
    public static byte[] genererParSection(Edition e, List<Section> sections) {
        String pied = "Imprimé le " + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))
                + (e.imprimePar == null || e.imprimePar.isEmpty() ? "" : " par " + e.imprimePar);
        List<String> noms = new java.util.ArrayList<>();
        for (Section x : sections) {
            if (!x.aLaSuite) {
                noms.add(x.titre);
            }
        }
        try {
            PagesSections comptage = new PagesSections(pied, noms, null);
            ecrireParSection(e, sections, comptage);
            return ecrireParSection(e, sections, new PagesSections(pied, noms, comptage));
        } catch (Exception ex) {
            throw new IllegalStateException("Édition PDF impossible", ex);
        }
    }

    private static byte[] ecrireParSection(Edition e, List<Section> sections, PagesSections pages) throws Exception {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Document doc = new Document(PageSize.A4.rotate(), 18, 18, 20, 30);
            PdfWriter writer = PdfWriter.getInstance(doc, out);
            writer.setPageEvent(pages);
            doc.open();
            if (e.officine != null && !e.officine.trim().isEmpty()) {
                doc.add(new Paragraph(e.officine, OFFICINE));
            }
            Paragraph t = new Paragraph(e.titre == null ? "" : e.titre, TITRE);
            t.setAlignment(Element.ALIGN_CENTER);
            doc.add(t);
            Paragraph st = new Paragraph(e.sousTitre == null ? "" : e.sousTitre, SOUS_TITRE);
            st.setAlignment(Element.ALIGN_CENTER);
            st.setSpacingAfter(8f);
            doc.add(st);
            boolean premiere = true;
            for (Section x : sections) {
                if (!x.aLaSuite) {
                    if (!premiere) {
                        doc.newPage();
                        pages.courante++;
                    }
                    premiere = false;
                }
                PdfPTable table = tableGrande(x);
                if (x.aLaSuite) {
                    table.setSpacingBefore(12f);
                    table.setKeepTogether(true);
                }
                doc.add(table);
            }
            doc.close();
            return out.toByteArray();
        }
    }

    private static PdfPTable tableGrande(Section x) throws Exception {
        PdfPTable table = x.largeurs != null ? new PdfPTable(x.largeurs) : new PdfPTable(x.entetes.length);
        table.setWidthPercentage(100f);
        table.setHeaderRows(2);
        PdfPCell titre = new PdfPCell(new Phrase(x.titre == null ? "" : x.titre, TITRE_SECTION));
        titre.setColspan(x.entetes.length);
        titre.setPadding(4f);
        titre.setBorder(com.itextpdf.text.Rectangle.NO_BORDER);
        table.addCell(titre);
        for (String en : x.entetes) {
            PdfPCell c = new PdfPCell(new Phrase(en, ENTETE_GRAND));
            c.setBackgroundColor(GRIS_ENTETE);
            c.setHorizontalAlignment(Element.ALIGN_CENTER);
            c.setVerticalAlignment(Element.ALIGN_MIDDLE);
            c.setPadding(3f);
            table.addCell(c);
        }
        for (int n = 0; n < x.lignes.size(); n++) {
            String[] l = x.lignes.get(n);
            boolean ligneGrasse = x.lignesGras != null && x.lignesGras.contains(n);
            for (int i = 0; i < x.entetes.length; i++) {
                boolean gras = ligneGrasse || x.colonnesGras != null && i < x.colonnesGras.length && x.colonnesGras[i];
                PdfPCell c = new PdfPCell(new Phrase(i < l.length && l[i] != null ? l[i] : "",
                        gras ? CELLULE_GRANDE_GRAS : CELLULE_GRANDE));
                c.setHorizontalAlignment(x.droite != null && i < x.droite.length && x.droite[i] ? Element.ALIGN_RIGHT
                        : Element.ALIGN_LEFT);
                c.setPadding(3f);
                table.addCell(c);
            }
        }
        return table;
    }

    /** Edition a plusieurs tableaux : en-tete (officine, titre, sous-titre, pied) de e, puis chaque section. */
    public static byte[] genererSections(Edition e, List<Section> sections) {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Document doc = new Document(PageSize.A4.rotate(), 18, 18, 20, 30);
            PdfWriter writer = PdfWriter.getInstance(doc, out);
            writer.setPageEvent(new Pied(
                    "Imprimé le " + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))
                            + (e.imprimePar == null || e.imprimePar.isEmpty() ? "" : " par " + e.imprimePar),
                    e.filigrane));
            doc.open();
            if (e.officine != null && !e.officine.trim().isEmpty()) {
                doc.add(new Paragraph(e.officine, OFFICINE));
            }
            Paragraph t = new Paragraph(e.titre == null ? "" : e.titre, TITRE);
            t.setAlignment(Element.ALIGN_CENTER);
            doc.add(t);
            Paragraph st = new Paragraph(e.sousTitre == null ? "" : e.sousTitre, SOUS_TITRE);
            st.setAlignment(Element.ALIGN_CENTER);
            st.setSpacingAfter(8f);
            doc.add(st);
            for (Section x : sections) {
                Paragraph h = new Paragraph(x.titre == null ? "" : x.titre, OFFICINE);
                h.setSpacingBefore(6f);
                h.setSpacingAfter(4f);
                doc.add(h);
                PdfPTable table = x.largeurs != null ? new PdfPTable(x.largeurs) : new PdfPTable(x.entetes.length);
                table.setWidthPercentage(100f);
                table.setHeaderRows(1);
                for (String en : x.entetes) {
                    PdfPCell c = new PdfPCell(new Phrase(en, ENTETE));
                    c.setBackgroundColor(GRIS_ENTETE);
                    c.setHorizontalAlignment(Element.ALIGN_CENTER);
                    c.setVerticalAlignment(Element.ALIGN_MIDDLE);
                    c.setPadding(3f);
                    table.addCell(c);
                }
                for (String[] l : x.lignes) {
                    for (int i = 0; i < x.entetes.length; i++) {
                        PdfPCell c = new PdfPCell(new Phrase(i < l.length && l[i] != null ? l[i] : "", CELLULE));
                        c.setHorizontalAlignment(x.droite != null && i < x.droite.length && x.droite[i]
                                ? Element.ALIGN_RIGHT : Element.ALIGN_LEFT);
                        c.setPadding(2.5f);
                        table.addCell(c);
                    }
                }
                if (x.lignes.isEmpty()) {
                    PdfPCell c = new PdfPCell(new Phrase("Aucune ligne.", CELLULE));
                    c.setColspan(x.entetes.length);
                    table.addCell(c);
                }
                doc.add(table);
            }
            doc.close();
            return out.toByteArray();
        } catch (Exception ex) {
            throw new IllegalStateException("Édition PDF impossible", ex);
        }
    }
}
