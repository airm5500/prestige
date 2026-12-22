package rest.report.pdf;

import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.FontFactory;
import com.lowagie.text.Phrase;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.ColumnText;
import com.lowagie.text.pdf.PdfContentByte;
import com.lowagie.text.pdf.PdfPageEventHelper;
import com.lowagie.text.pdf.PdfTemplate;
import com.lowagie.text.pdf.PdfWriter;

/**
 * Plan du 21/12, point 3 : « Page x / y » au bas de chaque page d'une edition construite par le code. Le total n'est
 * connu qu'a la fermeture du document : il est ecrit alors, une fois, dans un gabarit pose sur toutes les pages.
 */
public final class PageSurTotal extends PdfPageEventHelper {

    private static final float TAILLE = 8f;
    private static final Font POLICE = FontFactory.getFont(FontFactory.HELVETICA, TAILLE);
    private final String gauche;
    private PdfTemplate total;

    /**
     * @param gauche
     *            texte rappele a gauche du numero (titre court, numero de vente), ou null
     */
    public PageSurTotal(String gauche) {
        this.gauche = gauche == null ? "" : gauche.trim();
    }

    @Override
    public void onOpenDocument(PdfWriter writer, Document document) {
        total = writer.getDirectContent().createTemplate(40, 12);
    }

    @Override
    public void onEndPage(PdfWriter writer, Document document) {
        PdfContentByte cb = writer.getDirectContent();
        float y = 12, droite = document.getPageSize().getWidth() - document.rightMargin();
        if (!gauche.isEmpty()) {
            ColumnText.showTextAligned(cb, Element.ALIGN_LEFT, new Phrase(gauche, POLICE), document.leftMargin(), y, 0);
        }
        ColumnText.showTextAligned(cb, Element.ALIGN_RIGHT,
                new Phrase("Page " + writer.getPageNumber() + " / ", POLICE), droite - 18, y, 0);
        cb.addTemplate(total, droite - 18, y);
    }

    @Override
    public void onCloseDocument(PdfWriter writer, Document document) {
        BaseFont base = POLICE.getCalculatedBaseFont(false);
        total.beginText();
        total.setFontAndSize(base, TAILLE);
        total.setTextMatrix(0, 0);
        /* a la fermeture, le numero de page courant est celui d'une page de plus */
        total.showText(String.valueOf(writer.getPageNumber() - 1));
        total.endText();
    }
}
