package rest.service.fne;

import java.awt.Color;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.awt.print.PageFormat;
import java.awt.print.Printable;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Recu RNE (recu normalise electronique) imprime a part, juste apres le ticket de caisse, sur le modele du recu reel
 * fourni par l'utilisateur le 22/12 : titre, numero du recu, etablissement, date, montant seul, identifiant de
 * transaction, numero du ticket de caisse, mode de paiement, QR code.
 *
 * Vente non certifiee (FNE injoignable ou en erreur) : recu « NON CERTIFIE », sans numero ni QR code (jamais de faux
 * QR).
 *
 * Le contenu (lignes de texte) est separe du dessin pour etre teste sans imprimante.
 */
public final class RneRecu implements Printable {

    /** Ligne du recu : texte, gras, centre. */
    public static final class Ligne {
        public final String texte;
        public final boolean gras;
        public final boolean centre;

        Ligne(String texte, boolean gras, boolean centre) {
            this.texte = texte;
            this.gras = gras;
            this.centre = centre;
        }
    }

    /** Donnees du recu, lues en base (t_rne_vente, officine, vente). */
    public static final class Donnees {
        public boolean certifie;
        public String reference;
        public String qrUrl;
        public String idTransaction;
        public String etablissement;
        public String pointDeVente;
        public String adresse;
        public String regime;
        public String telephone;
        public String ncc;
        public Date date;
        public int montant;
        public String ticketCaisse;
        public String moyenPaiement;
        public boolean duplicata;
        /** ticket envoye au compte de Test : sans valeur fiscale */
        public boolean test;
    }

    public static final String TITRE = "REÇU NORMALISÉ ÉLECTRONIQUE";
    public static final String MENTION_TEST = "*** TEST FNE - SANS VALEUR FISCALE ***";
    public static final String TITRE_PROVISOIRE = "TICKET NON CERTIFIÉ";
    public static final String MENTION_PROVISOIRE = "En attente de certification RNE (FNE)";

    private final Donnees d;
    private final List<Ligne> lignes;
    private final BufferedImage qr;

    public RneRecu(Donnees d) {
        this.d = d;
        this.lignes = lignes(d);
        this.qr = d.certifie && d.qrUrl != null && !d.qrUrl.isEmpty() ? util.QrCodeImage.image(d.qrUrl) : null;
    }

    public static String montant(int m) {
        return String.format(Locale.FRANCE, "%,d", m).replace('\u00a0', ' ').replace('\u202f', ' ') + " XOF";
    }

    public static String libellePaiement(String moyen) {
        if (moyen == null) {
            return "-";
        }
        switch (moyen) {
        case "cash":
            return "ESPECES";
        case "card":
            return "CARTE BANCAIRE";
        case "check":
            return "CHEQUE";
        case "transfer":
            return "VIREMENT";
        case "deferred":
            return "DIFFERE";
        case "mobile-money":
            return "MOBILE MONEY";
        default:
            return moyen.toUpperCase(Locale.FRANCE);
        }
    }

    public static List<Ligne> lignes(Donnees d) {
        List<Ligne> l = new ArrayList<>();
        if (d.test) {
            l.add(new Ligne(MENTION_TEST, true, true));
        }
        if (d.certifie) {
            l.add(new Ligne(TITRE, true, true));
            if (d.duplicata) {
                l.add(new Ligne("DUPLICATA", true, true));
            }
            l.add(new Ligne("RECU No : " + nul(d.reference), false, true));
        } else {
            l.add(new Ligne(TITRE_PROVISOIRE, true, true));
            l.add(new Ligne(MENTION_PROVISOIRE, true, true));
        }
        l.add(new Ligne("", false, false));
        ajouter(l, d.etablissement, "");
        ajouter(l, d.pointDeVente, "POINT DE VENTE : ");
        ajouter(l, d.adresse, "");
        ajouter(l, d.regime, "REGIME : ");
        ajouter(l, d.telephone, "");
        ajouter(l, d.ncc, "NCC : ");
        l.add(new Ligne("--------------------------------", false, true));
        if (d.date != null) {
            l.add(new Ligne(new SimpleDateFormat("dd/MM/yyyy HH:mm:ss").format(d.date), false, false));
        }
        l.add(new Ligne("MONTANT : " + montant(d.montant), true, false));
        if (d.certifie) {
            ajouter(l, d.idTransaction, "ID TRANSACTION : ");
        }
        l.add(new Ligne("TICKET DE CAISSE : " + nul(d.ticketCaisse), false, false));
        l.add(new Ligne("MODE DE PAIEMENT : " + libellePaiement(d.moyenPaiement), false, false));
        l.add(new Ligne("--------------------------------", false, true));
        if (!d.certifie) {
            l.add(new Ligne("Ce ticket n'est pas un reçu normalisé.", false, true));
            l.add(new Ligne("Le reçu certifié sera réimprimé.", false, true));
        }
        if (d.test) {
            l.add(new Ligne(MENTION_TEST, true, true));
        }
        return l;
    }

    private static void ajouter(List<Ligne> l, String valeur, String prefixe) {
        if (valeur != null && !valeur.trim().isEmpty()) {
            l.add(new Ligne(prefixe + valeur.trim(), false, false));
        }
    }

    private static String nul(String s) {
        return s == null ? "" : s;
    }

    public List<Ligne> getLignes() {
        return lignes;
    }

    public boolean aUnQr() {
        return qr != null;
    }

    public Donnees getDonnees() {
        return d;
    }

    @Override
    public int print(Graphics graphics, PageFormat pf, int pageIndex) {
        if (pageIndex > 0) {
            return NO_SUCH_PAGE;
        }
        Graphics2D g = (Graphics2D) graphics;
        g.translate(pf.getImageableX(), pf.getImageableY());
        dessiner(g, (int) Math.min(pf.getImageableWidth(), 204));
        return PAGE_EXISTS;
    }

    /** Dessin du recu sur une largeur donnee ; rend la hauteur utilisee. */
    public int dessiner(Graphics2D g, int largeur) {
        g.setColor(Color.BLACK);
        Font normal = new Font("Arial Narrow", Font.PLAIN, 9);
        Font gras = new Font("Arial Narrow", Font.BOLD, 10);
        int y = 4;
        for (Ligne l : lignes) {
            g.setFont(l.gras ? gras : normal);
            FontMetrics fm = g.getFontMetrics();
            y += fm.getAscent();
            int x = l.centre ? Math.max(0, (largeur - fm.stringWidth(l.texte)) / 2) : 0;
            g.drawString(l.texte, x, y);
            y += fm.getDescent() + 2;
        }
        if (qr != null) {
            int cote = 110;
            g.drawImage(qr, Math.max(0, (largeur - cote) / 2), y + 4, cote, cote, null);
            y += cote + 8;
        }
        return y;
    }

    /** Image du recu, pour l'apercu et les tests. */
    public BufferedImage image(int largeur) {
        BufferedImage tmp = new BufferedImage(largeur, 2000, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = tmp.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, largeur, 2000);
        int h = dessiner(g, largeur);
        g.dispose();
        return tmp.getSubimage(0, 0, largeur, Math.min(2000, h + 4));
    }
}
