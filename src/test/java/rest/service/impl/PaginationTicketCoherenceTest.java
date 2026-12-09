package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.awt.Graphics2D;
import java.awt.Shape;
import java.awt.geom.AffineTransform;
import java.awt.geom.NoninvertibleTransformException;
import java.awt.geom.Point2D;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.awt.print.PageFormat;
import java.awt.print.Paper;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.ticket.ConversionTicket;
import rest.service.ticket.ExemplesTicket;
import rest.service.ticket.ModeleTicket;
import rest.service.ticket.ReglagesTicket;
import rest.service.ticket.RenduTicket;
import rest.service.ticket.TicketDocument;

/**
 * Support du 09/12 (moaye) : sur une vente de beaucoup de lignes, des produits manquent au ticket. Le ticket est
 * decoupe par 40 articles (contenu complet, verifie par l'apercu sur les ventes de 55 a 252 lignes) ; une page de 40
 * articles du nouveau modele depasse la hauteur de la feuille de Java (Letter, 792 points) et part sur plusieurs pages
 * d'impression. La zone imprimable commence a -70 points (marge haute de l'ancien ticket) : tout ce qui est dessine
 * au-dessus de 0 ne sort pas.
 *
 * Regle verifiee : chaque point du ticket, du depart au bas, sort sur le papier exactement une fois (ni perdu entre
 * deux pages, ni imprime deux fois), quelles que soient la hauteur, la largeur du rouleau, la reduction a la limite du
 * pilote et la marge de l'imprimante. Tirages au hasard, graine fixe.
 */
class PaginationTicketCoherenceTest {

    private static PageFormat page(int debut, double y) {
        PageFormat pf = new PageFormat();
        Paper paper = new Paper();
        paper.setImageableArea(9 + debut, y, paper.getWidth(), paper.getHeight());
        pf.setPaper(paper);
        return pf;
    }

    /**
     * Bandes du ticket (en points du ticket) qui sortent sur le papier : partie de la zone decoupee par placer qui
     * tombe dans la feuille reelle (de max(0, Y) a Y + hauteur imprimable).
     */
    private static List<double[]> bandesImprimees(PageFormat pf, int papierMm, int hauteur, double droite) {
        List<double[]> bandes = new ArrayList<>();
        double haut = Math.max(0, pf.getImageableY());
        double bas = pf.getImageableY() + pf.getImageableHeight();
        for (int i = 0; i < 500; i++) {
            BufferedImage img = new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = img.createGraphics();
            try {
                if (!ImpressionServiceImpl.placer(g, pf, i, papierMm, hauteur, droite)) {
                    return bandes;
                }
                AffineTransform t = g.getTransform();
                Shape clip = g.getClip();
                Point2D a = t.inverseTransform(new Point2D.Double(0, haut), null);
                Point2D b = t.inverseTransform(new Point2D.Double(0, bas), null);
                Rectangle2D c = clip.getBounds2D();
                double de = Math.max(a.getY(), c.getMinY());
                double a2 = Math.min(b.getY(), c.getMaxY());
                if (a2 > de) {
                    bandes.add(new double[] { de, a2 });
                }
            } catch (NoninvertibleTransformException e) {
                throw new IllegalStateException(e);
            } finally {
                g.dispose();
            }
        }
        throw new IllegalStateException("pagination sans fin");
    }

    /** Longueur du ticket [depart, hauteur] imprimee 0 fois et plus d'une fois. */
    private static double[] perduEtDouble(List<double[]> bandes, double depart, double hauteur) {
        double perdu = 0;
        double double_ = 0;
        double pas = 0.25;
        for (double y = depart; y < hauteur; y += pas) {
            int n = 0;
            for (double[] b : bandes) {
                if (y >= b[0] - 1e-6 && y < b[1] - 1e-6) {
                    n++;
                }
            }
            if (n == 0) {
                perdu += pas;
            } else if (n > 1) {
                double_ += pas;
            }
        }
        return new double[] { perdu, double_ };
    }

    @Test
    void chaquePointDuTicketSortUneSeuleFois() {
        Random r = new Random(9122026L);
        int[] papiers = { 58, 80 };
        double[] droites = { 0, 204.3, 150 };
        double[] ys = { -70, 0, -20 };
        List<String> ecarts = new ArrayList<>();
        int cas = 0;
        for (int k = 0; k < 2000; k++) {
            int papierMm = papiers[r.nextInt(papiers.length)];
            double droite = droites[r.nextInt(droites.length)];
            double y = ys[r.nextInt(ys.length)];
            int debut = r.nextInt(25);
            int hauteur = 100 + r.nextInt(6000);
            PageFormat pf = page(debut, y);
            List<double[]> bandes = bandesImprimees(pf, papierMm, hauteur, droite);
            double[] e = perduEtDouble(bandes, ImpressionServiceImpl.DEPART_NOUVEAU - 2, hauteur);
            cas++;
            if (e[0] > 0.5 || e[1] > 0.5) {
                ecarts.add("papier " + papierMm + " mm, droite " + droite + ", Y " + y + ", hauteur " + hauteur + " : "
                        + e[0] + " pt perdus, " + e[1] + " pt en double, " + bandes.size() + " page(s)");
            }
        }
        assertEquals(2000, cas);
        assertTrue(ecarts.isEmpty(),
                ecarts.size() + " cas sur " + cas + ", par exemple " + ecarts.subList(0, Math.min(3, ecarts.size())));
    }

    /** Cas reel : 40 articles d'une vente carnet (taux sous chaque ligne), rouleau de 80 mm, feuille de Java. */
    @Test
    void unePageDeQuaranteArticlesCarnetSortEntiere() {
        ReglagesTicket reglages = new ReglagesTicket(ModeleTicket.VENTE_CARNET);
        ConversionTicket.Source s = ExemplesTicket.exemple(ModeleTicket.VENTE_CARNET, 80);
        List<ConversionTicket.Article> articles = new ArrayList<>();
        for (int i = 0; i < 40; i++) {
            articles.add(
                    new ConversionTicket.Article("PRODUIT NUMERO " + (i + 1) + " CPR B/20", 1 + i % 3, 1000 + 37 * i,
                            (1 + i % 3) * (1000 + 37 * i), "", Arrays.asList("CARNET Taux 80 % : " + (800 + i))));
        }
        s.articles = articles;
        TicketDocument d = ConversionTicket.convertir(s, reglages);
        BufferedImage essai = new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB);
        Graphics2D ge = essai.createGraphics();
        int hauteur = RenduTicket.dessiner(ge, d, reglages, 80, 0, ImpressionServiceImpl.DEPART_NOUVEAU).hauteur;
        ge.dispose();
        PageFormat pf = page(0, -70);
        List<double[]> bandes = bandesImprimees(pf, 80, hauteur, CadrageTicketTest.DROITE_STAR);
        assertTrue(bandes.size() > 1,
                "40 articles carnet : " + hauteur + " pt, plus haut qu'une feuille (" + bandes.size() + " page)");
        double[] e = perduEtDouble(bandes, ImpressionServiceImpl.DEPART_NOUVEAU - 2, hauteur);
        assertTrue(e[0] <= 0.5 && e[1] <= 0.5, "ticket de " + hauteur + " pt sur " + bandes.size() + " pages : " + e[0]
                + " pt perdus entre les pages, " + e[1] + " pt en double");
    }
}
