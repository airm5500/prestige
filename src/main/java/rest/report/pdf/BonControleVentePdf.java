package rest.report.pdf;

import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.FontFactory;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.util.List;
import java.util.Locale;

/**
 * Plan du 21/12, points 1 et 2 : bon de controle d'une vente a un depot ou d'une vente en attente, imprime avant la
 * validation. Chaque ligne porte une case a cocher et un champ vide pour la quantite retenue.
 */
public final class BonControleVentePdf {

    /** Une ligne de la vente. */
    public static final class Ligne {
        public String cip = "", designation = "";
        public int quantite;
        public long prix, montant;
    }

    /** La vente et ses lignes, dans l'ordre d'impression. */
    public static final class Vente {
        public String officine = "", titre = "", reference = "", date = "", vendeur = "", imprimePar = "";
        /** libelle et nom du destinataire (« Dépôt », « Client »), vides si la vente n'en a pas */
        public String destinataireLibelle = "", destinataire = "";
        public List<Ligne> lignes;
    }

    private static final String[] ENTETES = { "N°", "CIP", "Désignation", "Qté", "P.U.", "Montant", "Contrôlé",
            "Qté retenue" };
    private static final float[] LARGEURS = { 5f, 13f, 36f, 7f, 9f, 11f, 9f, 11f };

    private BonControleVentePdf() {
    }

    static long totalMontant(List<Ligne> lignes) {
        return lignes.stream().mapToLong(l -> l.montant).sum();
    }

    static long totalQuantite(List<Ligne> lignes) {
        return lignes.stream().mapToLong(l -> l.quantite).sum();
    }

    public static byte[] construire(Vente v) {
        Font gras = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 9),
                titre = FontFactory.getFont(FontFactory.HELVETICA_BOLD, 13),
                texte = FontFactory.getFont(FontFactory.HELVETICA, 9);
        try (ByteArrayOutputStream sortie = new ByteArrayOutputStream()) {
            Document doc = new Document(PageSize.A4, 24, 24, 24, 34);
            PdfWriter ecrivain = PdfWriter.getInstance(doc, sortie);
            ecrivain.setPageEvent(new PageSurTotal(v.titre + " n° " + v.reference));
            doc.open();
            doc.add(new Paragraph(v.officine, gras));
            Paragraph t = new Paragraph(v.titre, titre);
            t.setAlignment(Element.ALIGN_CENTER);
            doc.add(t);
            doc.add(new Paragraph("Vente n° " + v.reference + "    Date : " + v.date + "    Vendeur : " + v.vendeur,
                    texte));
            if (!v.destinataire.trim().isEmpty()) {
                doc.add(new Paragraph(v.destinataireLibelle + " : " + v.destinataire, gras));
            }
            Paragraph imprime = new Paragraph("Imprimé par : " + v.imprimePar.trim(), texte);
            imprime.setSpacingAfter(8f);
            doc.add(imprime);

            PdfPTable table = new PdfPTable(LARGEURS);
            table.setWidthPercentage(100);
            table.setHeaderRows(1);
            /* une ligne n'est jamais coupee entre deux pages : la case et sa quantite restent ensemble */
            table.setSplitRows(false);
            for (String e : ENTETES) {
                PdfPCell c = cellule(e, gras, Element.ALIGN_CENTER);
                c.setGrayFill(0.88f);
                table.addCell(c);
            }
            int n = 0;
            for (Ligne l : v.lignes) {
                table.addCell(cellule(String.valueOf(++n), texte, Element.ALIGN_CENTER));
                table.addCell(cellule(l.cip, texte, Element.ALIGN_LEFT));
                table.addCell(cellule(l.designation, texte, Element.ALIGN_LEFT));
                table.addCell(cellule(nombre(l.quantite), gras, Element.ALIGN_RIGHT));
                table.addCell(cellule(nombre(l.prix), texte, Element.ALIGN_RIGHT));
                table.addCell(cellule(nombre(l.montant), texte, Element.ALIGN_RIGHT));
                PdfPCell coche = cellule("", texte, Element.ALIGN_CENTER);
                coche.setCellEvent((c, r, toiles) -> {
                    float cote = 11f, x = (r.getLeft() + r.getRight() - cote) / 2,
                            y = (r.getTop() + r.getBottom() - cote) / 2;
                    com.lowagie.text.pdf.PdfContentByte cb = toiles[PdfPTable.LINECANVAS];
                    cb.saveState();
                    cb.setLineWidth(1f);
                    cb.setColorStroke(Color.BLACK);
                    cb.rectangle(x, y, cote, cote);
                    cb.stroke();
                    cb.restoreState();
                });
                table.addCell(coche);
                table.addCell(cellule("", texte, Element.ALIGN_CENTER));
            }
            PdfPCell total = cellule("TOTAL (" + v.lignes.size() + " ligne(s))", gras, Element.ALIGN_RIGHT);
            total.setColspan(3);
            table.addCell(total);
            table.addCell(cellule(nombre(totalQuantite(v.lignes)), gras, Element.ALIGN_RIGHT));
            table.addCell(cellule("", gras, Element.ALIGN_RIGHT));
            table.addCell(cellule(nombre(totalMontant(v.lignes)), gras, Element.ALIGN_RIGHT));
            table.addCell(cellule("", gras, Element.ALIGN_RIGHT));
            table.addCell(cellule("", gras, Element.ALIGN_RIGHT));
            doc.add(table);
            Paragraph visa = new Paragraph("Contrôlé par : ............................................      "
                    + "Date et heure : ..............................      Visa :", texte);
            visa.setSpacingBefore(18f);
            doc.add(visa);
            doc.close();
            return sortie.toByteArray();
        } catch (Exception e) {
            throw new IllegalStateException("Bon de contrôle impossible", e);
        }
    }

    private static String nombre(long n) {
        return String.format(Locale.ROOT, "%,d", n).replace(',', ' ');
    }

    private static PdfPCell cellule(String texte, Font police, int alignement) {
        PdfPCell c = new PdfPCell(new Phrase(texte == null ? "" : texte, police));
        c.setHorizontalAlignment(alignement);
        c.setVerticalAlignment(Element.ALIGN_MIDDLE);
        c.setBorder(Rectangle.BOX);
        c.setBorderColor(Color.GRAY);
        c.setMinimumHeight(20f);
        c.setPadding(3f);
        return c;
    }
}
