package rest.service.impl.facture;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.itextpdf.text.Document;
import com.itextpdf.text.Font;
import com.itextpdf.text.PageSize;
import com.itextpdf.text.Paragraph;
import com.itextpdf.text.Rectangle;
import com.itextpdf.text.pdf.PdfReader;
import com.itextpdf.text.pdf.PdfWriter;
import com.itextpdf.text.pdf.parser.ImageRenderInfo;
import com.itextpdf.text.pdf.parser.Matrix;
import com.itextpdf.text.pdf.parser.PdfReaderContentParser;
import com.itextpdf.text.pdf.parser.PdfTextExtractor;
import com.itextpdf.text.pdf.parser.RenderListener;
import com.itextpdf.text.pdf.parser.TextRenderInfo;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

/**
 * Plan du 03/12, point 15 : signature et cachet (une seule image) posés en bas à droite de la DERNIÈRE page des
 * factures. Règles vérifiées sur des milliers de cas tirés au hasard (graine fixe) : cadre dans la page, collé à
 * droite, au-dessus du pied, jamais dans l'en-tête ; image dans son cadre, calée en bas à droite, sans déformation,
 * aussi grande que possible ; sur de vraies factures de 1 à 200 lignes, avec ou sans en-tête et pied : la signature
 * figure une seule fois, sur la dernière page, dans son cadre ; les autres pages et le texte ne changent pas ; sans
 * image, le PDF est le même objet, à l'octet près.
 */
public class SignatureFactureCoherenceTest {

    private static final long GRAINE = 20261203L;
    private static final double EPS = 0.01;

    @Test
    public void partieEtHauteur() {
        assertEquals(EnteteFacture.SIGNATURE, EnteteFacture.partie(" signature "));
        assertEquals(EnteteFacture.SIGNATURE, EnteteFacture.partie("cachet"));
        assertEquals(EnteteFacture.ENTETE, EnteteFacture.partie("ENTETE"));
        assertEquals(EnteteFacture.PIED, EnteteFacture.partie("PIED"));
        assertEquals(EnteteFacture.SIGNATURE_DEFAUT, EnteteFacture.hauteur(EnteteFacture.SIGNATURE, null));
        Random r = new Random(GRAINE);
        for (int i = 0; i < 5000; i++) {
            int v = r.nextInt(300) - 100;
            int s = EnteteFacture.hauteur(EnteteFacture.SIGNATURE, v);
            assertTrue(s >= EnteteFacture.SIGNATURE_MIN && s <= EnteteFacture.SIGNATURE_MAX);
            if (v >= EnteteFacture.SIGNATURE_MIN && v <= EnteteFacture.SIGNATURE_MAX) {
                assertEquals(v, s);
            }
            // les bornes de l'en-tête et du pied ne changent pas
            assertEquals(Math.max(EnteteFacture.ENTETE_MIN, Math.min(EnteteFacture.ENTETE_MAX, v)),
                    EnteteFacture.hauteur(EnteteFacture.ENTETE, v));
            assertEquals(Math.max(EnteteFacture.PIED_MIN, Math.min(EnteteFacture.PIED_MAX, v)),
                    EnteteFacture.hauteur(EnteteFacture.PIED, v));
        }
    }

    @Test
    public void cadreEnBasADroiteAuDessusDuPied() {
        Random r = new Random(GRAINE + 1);
        for (int i = 0; i < 20000; i++) {
            double x0 = r.nextInt(60), y0 = r.nextInt(60), l = 150 + r.nextInt(1100), h = 150 + r.nextInt(1600);
            double me = r.nextInt(4) == 0 ? 0 : r.nextInt(120), mp = r.nextInt(3) == 0 ? 0 : r.nextInt(90);
            double ms = r.nextInt(120);
            EnteteFacture.Zone[] z = EnteteFacture.zones(x0, y0, l, h, me, mp);
            EnteteFacture.Zone c = EnteteFacture.cadreSignature(x0, y0, l, h, ms, z[1].hauteur);
            String cas = "cas " + i + " page " + l + "x" + h + " mm " + me + "/" + mp + "/" + ms + " " + c;
            // dans la page
            assertTrue(c.x >= x0 - EPS && c.droite() <= x0 + l + EPS, cas);
            assertTrue(c.y >= y0 - EPS && c.haut() <= y0 + h + EPS, cas);
            // collé à droite, à la marge
            assertEquals(x0 + l - Math.min(EnteteFacture.pt(EnteteFacture.SIGNATURE_MARGE_DROITE_MM), l / 10),
                    c.droite(), EPS, cas);
            assertEquals(l * EnteteFacture.SIGNATURE_PART_LARGEUR, c.largeur, EPS, cas);
            // hauteur demandée, au plus le quart de la page
            assertEquals(Math.min(EnteteFacture.pt(ms), h * EnteteFacture.SIGNATURE_PART_HAUTEUR), c.hauteur, EPS, cas);
            // au-dessus du pied, jamais dans l'en-tête
            assertTrue(c.y >= z[1].haut() - EPS, cas);
            // bas : la marge de 10 mm, ou 2 mm au-dessus du pied s'il est plus haut
            double bas = Math.min(EnteteFacture.pt(EnteteFacture.SIGNATURE_MARGE_BAS_MM), h / 10);
            if (z[1].hauteur > 0) {
                bas = Math.max(bas, z[1].hauteur + EnteteFacture.pt(EnteteFacture.SIGNATURE_ECART_PIED_MM));
            }
            assertEquals(y0 + bas, c.y, EPS, cas);
            assertTrue(z[0].hauteur == 0 || c.haut() <= z[0].y + EPS, cas);
        }
    }

    @Test
    public void imageCaleeEnBasADroiteSansDeformation() {
        Random r = new Random(GRAINE + 2);
        for (int i = 0; i < 20000; i++) {
            EnteteFacture.Zone c = new EnteteFacture.Zone(r.nextInt(400), r.nextInt(400), 40 + r.nextInt(400),
                    20 + r.nextInt(250));
            double li = 1 + r.nextInt(5000), hi = 1 + r.nextInt(5000);
            EnteteFacture.Zone p = EnteteFacture.placerSignature(li, hi, c);
            String cas = "cas " + i + " image " + li + "x" + hi + " cadre " + c + " -> " + p;
            assertTrue(p.largeur > 0 && p.hauteur > 0, cas);
            assertTrue(p.x >= c.x - EPS && p.haut() <= c.haut() + EPS, cas);
            assertEquals(c.droite(), p.droite(), EPS, cas);
            assertEquals(c.y, p.y, EPS, cas);
            assertEquals(li / hi, p.largeur / p.hauteur, 1e-6 * Math.max(1, li / hi), cas);
            assertTrue(Math.abs(p.largeur - c.largeur) < EPS || Math.abs(p.hauteur - c.hauteur) < EPS, cas);
        }
        EnteteFacture.Zone vide = EnteteFacture.placerSignature(300, 100, new EnteteFacture.Zone(0, 0, 200, 0));
        assertEquals(0, vide.largeur * vide.hauteur, EPS);
    }

    @Test
    public void sansImageLeDocumentEstLeMeme() throws Exception {
        byte[] pdf = facture(PageSize.A4, 80, 40, 40);
        assertSame(pdf, EnteteFacture.apposer(pdf, new EnteteFacture.Reglage(null, null, null)));
        assertTrue(new EnteteFacture.Reglage(null, null, null).vide());
        assertTrue(!new EnteteFacture.Reglage(null, null, new EnteteFacture.Partie(png(10, 10), 30)).vide());
    }

    /**
     * Rapprochement et bilan : 1 à 200 lignes, A4, A4 paysage, A5 ; signature seule, avec l'en-tête, avec le pied, avec
     * les deux. Pages : même nombre, même texte. Images : celles de l'en-tête et du pied comme sans signature, plus UNE
     * image sur la dernière page, dans le cadre de la signature ; aucune ailleurs.
     */
    @Test
    public void signatureSurLaDernierePageSeulement() throws Exception {
        Random r = new Random(GRAINE + 3);
        Rectangle[] formats = { PageSize.A4, new Rectangle(842, 595), PageSize.A5 };
        int[] lignes = { 1, 2, 17, 45, 46, 99, 120, 200 };
        byte[][] images = { png(1200, 240), png(300, 400), png(500, 500) };
        byte[] imgSignature = png(420, 260);
        int cas = 0;
        for (Rectangle format : formats) {
            for (int n : lignes) {
                for (int choix = 0; choix < 4; choix++) { // 0 : seule, 1 : + en-tête, 2 : + pied, 3 : + les deux
                    int me = EnteteFacture.hauteur(EnteteFacture.ENTETE, 10 + r.nextInt(70));
                    int mp = EnteteFacture.hauteur(EnteteFacture.PIED, 5 + r.nextInt(55));
                    int ms = EnteteFacture.hauteur(EnteteFacture.SIGNATURE, 10 + r.nextInt(70));
                    EnteteFacture.Partie e = choix == 1 || choix == 3
                            ? new EnteteFacture.Partie(images[r.nextInt(images.length)], me) : null;
                    EnteteFacture.Partie p = choix >= 2 ? new EnteteFacture.Partie(images[r.nextInt(images.length)], mp)
                            : null;
                    EnteteFacture.Partie s = new EnteteFacture.Partie(imgSignature, ms);
                    EnteteFacture.Zone[] z = EnteteFacture.zones(0, 0, format.getWidth(), format.getHeight(),
                            e == null ? 0 : me, p == null ? 0 : mp);
                    byte[] avant = facture(format, n, (float) z[0].hauteur + 4, (float) z[1].hauteur + 4);
                    byte[] sans = EnteteFacture.apposer(avant, new EnteteFacture.Reglage(e, p));
                    byte[] apres = EnteteFacture.apposer(avant, new EnteteFacture.Reglage(e, p, s));
                    String libelle = format.getWidth() + "x" + format.getHeight() + " " + n + " lignes, choix " + choix
                            + " cas " + cas++;
                    PdfReader ra = new PdfReader(avant), rs = new PdfReader(sans), rb = new PdfReader(apres);
                    int pages = ra.getNumberOfPages();
                    assertEquals(pages, rb.getNumberOfPages(), libelle);
                    for (int i = 1; i <= pages; i++) {
                        assertEquals(PdfTextExtractor.getTextFromPage(ra, i), PdfTextExtractor.getTextFromPage(rb, i),
                                libelle + " page " + i);
                        Releve vs = releve(rs, i), vb = releve(rb, i);
                        int attendu = vs.images.size() + (i == pages ? 1 : 0);
                        assertEquals(attendu, vb.images.size(), libelle + " page " + i);
                        if (i == pages) {
                            Rectangle pg = rb.getPageSizeWithRotation(i);
                            EnteteFacture.Zone c = EnteteFacture.cadreSignature(pg.getLeft(), pg.getBottom(),
                                    pg.getWidth(), pg.getHeight(), ms, p == null ? 0 : z[1].hauteur);
                            EnteteFacture.Zone attendue = EnteteFacture.placerSignature(420, 260, c);
                            long dansCadre = vb.images.stream().filter((im) -> Math.abs(im[0] - attendue.x) < 0.5
                                    && Math.abs(im[1] - attendue.y) < 0.5 && Math.abs(im[2] - attendue.largeur) < 0.5
                                    && Math.abs(im[3] - attendue.hauteur) < 0.5).count();
                            assertEquals(1, dansCadre, libelle + " cadre " + attendue);
                        }
                    }
                    ra.close();
                    rs.close();
                    rb.close();
                }
            }
        }
    }

    private static Releve releve(PdfReader lecteur, int page) throws Exception {
        Releve r = new Releve();
        new PdfReaderContentParser(lecteur).processContent(page, r);
        return r;
    }

    /** Facture d'essai : un titre puis n lignes, les marges haute et basse données (points). */
    private static byte[] facture(Rectangle format, int n, float margeHaute, float margeBasse) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document d = new Document(format, 36, 36, margeHaute, margeBasse);
        PdfWriter.getInstance(d, out);
        d.open();
        d.add(new Paragraph("FACTURE N° 6220", new Font(Font.FontFamily.HELVETICA, 14, Font.BOLD)));
        Font f = new Font(Font.FontFamily.HELVETICA, 9);
        for (int i = 1; i <= n; i++) {
            d.add(new Paragraph("Bon n° " + i + "   montant " + (1000 + 37 * i) + " F CFA", f));
        }
        d.close();
        return out.toByteArray();
    }

    private static byte[] png(int l, int h) throws Exception {
        BufferedImage im = new BufferedImage(l, h, BufferedImage.TYPE_INT_ARGB);
        for (int x = 0; x < l; x++) {
            for (int y = 0; y < h; y++) {
                im.setRGB(x, y, ((x + y) % 7 == 0 ? 0xFF000000 : 0) | ((x * 7 + y * 3) & 0xFFFFFF));
            }
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(im, "png", out);
        return out.toByteArray();
    }

    /** Images d'une page : {x, y, largeur, hauteur} d'après leur matrice (pages non tournées dans ce test). */
    private static final class Releve implements RenderListener {
        final List<double[]> images = new ArrayList<>();

        @Override
        public void renderImage(ImageRenderInfo info) {
            Matrix m = info.getImageCTM();
            images.add(new double[] { m.get(Matrix.I31), m.get(Matrix.I32), m.get(Matrix.I11), m.get(Matrix.I22) });
        }

        @Override
        public void renderText(TextRenderInfo info) {
        }

        @Override
        public void beginTextBlock() {
        }

        @Override
        public void endTextBlock() {
        }
    }
}
