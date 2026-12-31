package rest.service.ticket;

import com.itextpdf.text.Document;
import com.itextpdf.text.DocumentException;
import com.itextpdf.text.Image;
import com.itextpdf.text.Rectangle;
import com.itextpdf.text.pdf.PdfWriter;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.text.Normalizer;
import java.util.List;
import org.apache.commons.lang3.StringUtils;

/**
 * Plan du 31/12, point 4 : ticket de vente en PDF, pour l'imprimer ou l'envoyer par WhatsApp. Chaque ticket est une
 * page a sa taille reelle (largeur du rouleau, hauteur du ticket) : le document montre exactement l'image de l'apercu,
 * rien n'est recompose.
 */
public final class TicketPdf {

    private static final float POINTS_PAR_POUCE = 72f;

    private TicketPdf() {
    }

    /** Une page par image, dans l'ordre ; {@code dpi} : resolution a laquelle les images ont ete dessinees. */
    public static byte[] construire(List<BufferedImage> images, int dpi) throws IOException {
        if (images == null || images.isEmpty() || dpi <= 0) {
            throw new IllegalArgumentException("aucun ticket à mettre en PDF");
        }
        ByteArrayOutputStream sortie = new ByteArrayOutputStream();
        try {
            Document doc = null;
            PdfWriter ecrivain = null;
            for (BufferedImage img : images) {
                Rectangle page = new Rectangle(points(img.getWidth(), dpi), points(img.getHeight(), dpi));
                if (doc == null) {
                    doc = new Document(page, 0, 0, 0, 0);
                    ecrivain = PdfWriter.getInstance(doc, sortie);
                    doc.open();
                } else {
                    doc.setPageSize(page);
                    doc.newPage();
                }
                Image i = Image.getInstance(img, null);
                i.scaleAbsolute(page.getWidth(), page.getHeight());
                i.setAbsolutePosition(0, 0);
                ecrivain.getDirectContent().addImage(i);
            }
            doc.close();
        } catch (DocumentException e) {
            throw new IOException(e);
        }
        return sortie.toByteArray();
    }

    static float points(int pixels, int dpi) {
        return pixels * POINTS_PAR_POUCE / dpi;
    }

    /** Ticket_&lt;reference&gt;.pdf, sans accent ni caractere special. */
    public static String nomFichier(String reference) {
        String r = StringUtils.strip(Normalizer.normalize(StringUtils.defaultString(reference), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").replaceAll("[^A-Za-z0-9]+", "_"), "_");
        return r.isEmpty() ? "Ticket.pdf" : "Ticket_" + r + ".pdf";
    }

    /** Texte qui accompagne le document : ni nom, ni produit, ni montant (ils sont sur le ticket seulement). */
    public static String legende(String reference, String date, String officine) {
        return "Votre ticket" + (StringUtils.isBlank(reference) ? "" : " n° " + reference.trim())
                + (StringUtils.isBlank(date) ? "" : " du " + date.trim())
                + (StringUtils.isBlank(officine) ? "" : "\n" + officine.trim());
    }
}
