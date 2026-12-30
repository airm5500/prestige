package rest.service.ticket;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.itextpdf.text.pdf.PdfName;
import com.itextpdf.text.pdf.PdfReader;
import com.itextpdf.text.pdf.PRStream;
import com.itextpdf.text.pdf.parser.PdfImageObject;
import java.awt.image.BufferedImage;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/** Plan du 31/12, point 4 : le PDF porte exactement les images du ticket, une page chacune, a sa taille reelle. */
class TicketPdfTest {

    @Test
    void chaquePageEstLImageDuTicketAuPixelPres() throws Exception {
        Random r = new Random(3112);
        for (int cas = 0; cas < 60; cas++) {
            int dpi = new int[] { 203, 300, 600 }[r.nextInt(3)];
            List<BufferedImage> images = new ArrayList<>();
            int nb = 1 + r.nextInt(4);
            for (int i = 0; i < nb; i++) {
                BufferedImage img = new BufferedImage(20 + r.nextInt(200), 20 + r.nextInt(400),
                        r.nextBoolean() ? BufferedImage.TYPE_INT_RGB : BufferedImage.TYPE_BYTE_GRAY);
                for (int k = 0; k < 300; k++) {
                    img.setRGB(r.nextInt(img.getWidth()), r.nextInt(img.getHeight()), 0xFFFFFF);
                }
                images.add(img);
            }
            PdfReader pdf = new PdfReader(TicketPdf.construire(images, dpi));
            assertEquals(nb, pdf.getNumberOfPages());
            for (int i = 0; i < nb; i++) {
                BufferedImage attendu = images.get(i);
                assertEquals(attendu.getWidth() * 72f / dpi, pdf.getPageSize(i + 1).getWidth(), 0.05f);
                assertEquals(attendu.getHeight() * 72f / dpi, pdf.getPageSize(i + 1).getHeight(), 0.05f);
                com.itextpdf.text.pdf.PdfDictionary objets = pdf.getPageN(i + 1).getAsDict(PdfName.RESOURCES)
                        .getAsDict(PdfName.XOBJECT);
                assertEquals(1, objets.getKeys().size());
                BufferedImage lu = new PdfImageObject((PRStream) objets.getAsStream(objets.getKeys().iterator().next()))
                        .getBufferedImage();
                assertEquals(attendu.getWidth(), lu.getWidth());
                assertEquals(attendu.getHeight(), lu.getHeight());
                for (int y = 0; y < lu.getHeight(); y++) {
                    for (int x = 0; x < lu.getWidth(); x++) {
                        assertEquals(attendu.getRGB(x, y) & 0xFFFFFF, lu.getRGB(x, y) & 0xFFFFFF);
                    }
                }
            }
        }
    }

    @Test
    void sansTicketRienNEstConstruit() {
        assertThrows(IllegalArgumentException.class, () -> TicketPdf.construire(Collections.emptyList(), 300));
        assertThrows(IllegalArgumentException.class, () -> TicketPdf.construire(null, 300));
    }

    @Test
    void nomEtLegende() {
        assertEquals("Ticket_26_000123.pdf", TicketPdf.nomFichier("26/000123"));
        assertEquals("Ticket_e_a.pdf", TicketPdf.nomFichier(" é:\"à\\ "));
        assertEquals("Ticket.pdf", TicketPdf.nomFichier(null));
        assertEquals("Votre ticket n° 26_1 du 31/12/2026\nPHARMACIE",
                TicketPdf.legende("26_1", "31/12/2026", "PHARMACIE"));
        assertFalse(TicketPdf.legende("26_1", null, null).contains("null"));
    }
}
