/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import dal.TEmplacement;
import dal.TImprimante;
import dal.TOfficine;
import java.awt.Font;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.Image;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.awt.print.PageFormat;
import java.awt.print.Paper;
import java.awt.print.Printable;
import java.awt.print.PrinterException;
import java.awt.print.PrinterJob;
import java.text.SimpleDateFormat;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedList;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.print.PrintService;
import javax.print.attribute.HashPrintRequestAttributeSet;
import javax.print.attribute.PrintRequestAttributeSet;
import javax.print.attribute.standard.Chromaticity;
import javax.print.attribute.standard.Copies;
import javax.swing.ImageIcon;
import rest.service.ticket.ConversionTicket;
import rest.service.ticket.ModeleTicket;
import rest.service.ticket.ReglagesTicket;
import rest.service.ticket.RenduTicket;
import rest.service.ticket.TicketDocument;
import toolkits.utils.jdom;
import util.Constant;
import util.DateConverter;

/**
 *
 * @author Kobena
 */
public class ImpressionServiceImpl implements Printable {

    private static final Logger LOG = Logger.getLogger(ImpressionServiceImpl.class.getName());
    SimpleDateFormat SIMPLE_DATE_FORMAT = new SimpleDateFormat("dd-MM-yyyy HH:mm:ss");
    private PrintService service;
    private int limit = 0, intBegin = 0, nombreCopie = 1, fontSize = 0;
    /** Limite droite de la zone imprimable du pilote, en points ; 0 si inconnue. */
    private double droiteImprimable = 0;
    /**
     * Taille de police du nom de l'officine, en tete du ticket.
     *
     * <p>
     * Elle etait figee a 15 points. Selon la longueur du nom et la largeur du rouleau, ce nom passait a la ligne ou
     * debordait, sans aucun moyen de l'ajuster sans reprendre le code. La valeur est desormais lue dans le parametre
     * {@code KEY_TAILLE_NOM_OFFICINE_TICKET} ; 15 reste la valeur par defaut, donc rien ne bouge tant que l'officine ne
     * la change pas.
     * </p>
     */
    private int taillleNomOfficine = 15;
    /** Nouveau modele de ticket (demande du 02/11) : type, largeur du papier et reglages ; null = ancien ticket. */
    private ModeleTicket modeleTicket;
    private ReglagesTicket reglagesTicket;
    private int papierMm = 80;
    /** Lignes completes de la vente (designation entiere, lot) et page en cours quand le ticket est decoupe. */
    private List<ConversionTicket.Article> articlesTicket = new ArrayList<>();
    private List<ConversionTicket.Article> articlesPage = new ArrayList<>();
    private int curseurArticles = 0;
    private String referencePied = "";
    private String encoursCarnet = "";
    private List<String[]> piecesReglees = new ArrayList<>();
    /** Plan du 10/11, point 1 : ventes reglees d'un recu de differe (« VENTES;du;reste »), nouveau modele seulement. */
    private String ventesReglees;
    /** Cas 1 du 03/11/2026 : les deux ventes du ticket client combine (VENTE_MIXTE). */
    private List<ConversionTicket.Section> sectionsTicket = new ArrayList<>();

    public void setSectionsTicket(List<ConversionTicket.Section> sections) {
        this.sectionsTicket = sections == null ? new ArrayList<>() : sections;
    }

    private TicketDocument documentEnCours;
    /**
     * Apercu du 05/11 (tests de rapprochement) : le document du nouveau modele est remis ici au lieu de partir a
     * l'imprimante. Null en impression normale.
     */
    private java.util.function.Consumer<TicketDocument> apercu;

    /** Issue du dernier envoi au spouleur (null tant que rien n'a ete envoye) : voir {@link EnvoiSpouleur}. */
    private EnvoiSpouleur.Resultat derniereIssue;
    private int hauteurEnCours;
    private boolean showCodeBar;
    private TImprimante oTImprimante;
    private Date operation;
    private Date operationSectionDeux;
    private LocalDateTime operationLocalTime;
    private String typeTicket;
    private String title;
    private String titleSectionDeux;
    private List<String> datas;
    private List<String> datasSectionDeux = new ArrayList<>();
    private List<String> infoSellers;
    private List<String> infoSellersSectionDeux = new ArrayList<>();
    private List<String> infoTiersPayants;
    private List<String> subtotal;
    private List<String> subtotalSectionDeux = new ArrayList<>();
    private List<String> commentairesSectionDeux = new ArrayList<>();
    private List<String> commentaires;
    private String codeBar;
    private TEmplacement emplacement;
    private TOfficine officine;
    private int columnOne = 0;
    private int columnTwo = 0;
    private int columnThree = 0;
    private int columnFour = 0;
    private PrinterJob printerJob;
    private List<String> tierspayantSectionDeux = new ArrayList<>();
    private LinkedList<String> ticketZdatas;

    public LinkedList<String> getTicketZdatas() {
        return ticketZdatas;
    }

    public void setTicketZdatas(LinkedList<String> ticketZdatas) {
        this.ticketZdatas = ticketZdatas;
    }

    public List<String> getDatas() {
        return datas;
    }

    public String getTitleSectionDeux() {
        return titleSectionDeux;
    }

    public void setTitleSectionDeux(String titleSectionDeux) {
        this.titleSectionDeux = titleSectionDeux;
    }

    public List<String> getCommentairesSectionDeux() {
        return commentairesSectionDeux;
    }

    public void setCommentairesSectionDeux(List<String> commentairesSectionDeux) {
        this.commentairesSectionDeux = commentairesSectionDeux;
    }

    public Date getOperationSectionDeux() {
        return operationSectionDeux;
    }

    public void setOperationSectionDeux(Date operationSectionDeux) {
        this.operationSectionDeux = operationSectionDeux;
    }

    public List<String> getDatasSectionDeux() {
        return datasSectionDeux;
    }

    public void setDatasSectionDeux(List<String> datasSectionDeux) {
        this.datasSectionDeux = datasSectionDeux;
    }

    public List<String> getInfoSellersSectionDeux() {
        return infoSellersSectionDeux;
    }

    public void setInfoSellersSectionDeux(List<String> infoSellersSectionDeux) {
        this.infoSellersSectionDeux = infoSellersSectionDeux;
    }

    public List<String> getSubtotalSectionDeux() {
        return subtotalSectionDeux;
    }

    public void setSubtotalSectionDeux(List<String> subtotalSectionDeux) {
        this.subtotalSectionDeux = subtotalSectionDeux;
    }

    public List<String> getTierspayantSectionDeux() {
        return tierspayantSectionDeux;
    }

    public void setTierspayantSectionDeux(List<String> tierspayantSectionDeux) {
        this.tierspayantSectionDeux = tierspayantSectionDeux;
    }

    public int getColumnOne() {
        return columnOne;
    }

    public void setColumnOne(int columnOne) {
        this.columnOne = columnOne;
    }

    public int getColumnTwo() {
        return columnTwo;
    }

    public void setColumnTwo(int columnTwo) {
        this.columnTwo = columnTwo;
    }

    public int getColumnThree() {
        return columnThree;
    }

    public void setColumnThree(int columnThree) {
        this.columnThree = columnThree;
    }

    public int getColumnFour() {
        return columnFour;
    }

    public void setColumnFour(int columnFour) {
        this.columnFour = columnFour;
    }

    public void setDatas(List<String> datas) {
        this.datas = datas;
    }

    public TOfficine getOfficine() {
        return officine;
    }

    public void setOfficine(TOfficine officine) {
        this.officine = officine;
    }

    public TEmplacement getEmplacement() {
        return emplacement;
    }

    public void setEmplacement(TEmplacement emplacement) {
        this.emplacement = emplacement;
    }

    public List<String> getInfoSellers() {
        return infoSellers;
    }

    public void setInfoSellers(List<String> infoSellers) {
        this.infoSellers = infoSellers;
    }

    public List<String> getInfoTiersPayants() {
        return infoTiersPayants;
    }

    public void setInfoTiersPayants(List<String> infoTiersPayants) {
        this.infoTiersPayants = infoTiersPayants;
    }

    public List<String> getSubtotal() {
        return subtotal;
    }

    public void setSubtotal(List<String> subtotal) {
        this.subtotal = subtotal;
    }

    public List<String> getCommentaires() {
        return commentaires;
    }

    public void setCommentaires(List<String> commentaires) {
        this.commentaires = commentaires;
    }

    public String getCodeBar() {
        return codeBar;
    }

    public void setCodeBar(String codeBar) {
        this.codeBar = codeBar;
    }

    public String getTypeTicket() {
        return typeTicket;
    }

    public int getFontSize() {
        return fontSize;
    }

    public void setFontSize(int fontSize) {
        this.fontSize = fontSize;
    }

    public int getTaillleNomOfficine() {
        return taillleNomOfficine;
    }

    /**
     * Pose la taille du nom de l'officine.
     *
     * <p>
     * Une valeur nulle ou negative est ignoree : un ticket dont le nom serait invisible ne vaudrait pas mieux qu'un
     * ticket au nom trop grand, et un parametre mal saisi ne doit pas rendre les tickets inutilisables.
     * </p>
     */
    public void setTaillleNomOfficine(int taillleNomOfficine) {
        if (taillleNomOfficine > 0) {
            this.taillleNomOfficine = taillleNomOfficine;
        }
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public void setTypeTicket(String typeTicket) {
        this.typeTicket = typeTicket;
    }

    public int getLimit() {
        return limit;
    }

    public Date getOperation() {
        return operation;
    }

    public void setOperation(Date operation) {
        this.operation = operation;
    }

    public LocalDateTime getOperationLocalTime() {
        return operationLocalTime;
    }

    public void setOperationLocalTime(LocalDateTime operationLocalTime) {
        this.operationLocalTime = operationLocalTime;
    }

    public TImprimante getOTImprimante() {
        return oTImprimante;
    }

    public void setOTImprimante(TImprimante oImprimante) {
        this.oTImprimante = oImprimante;
    }

    public boolean isShowCodeBar() {
        return showCodeBar;
    }

    public void setShowCodeBar(boolean showCodeBar) {
        this.showCodeBar = showCodeBar;
    }

    public int getNombreCopie() {
        return nombreCopie;
    }

    public void setNombreCopie(int nombreCopie) {
        this.nombreCopie = nombreCopie;
    }

    public void setLimit(int limit) {
        this.limit = limit;
    }

    public int getIntBegin() {
        return intBegin;
    }

    public void setIntBegin(int intBegin) {
        this.intBegin = intBegin;
    }

    public EnvoiSpouleur.Resultat getDerniereIssue() {
        return derniereIssue;
    }

    public PrintService getService() {
        return service;
    }

    public void setService(PrintService service) {
        this.service = service;
    }

    public void setApercu(java.util.function.Consumer<TicketDocument> apercu) {
        this.apercu = apercu;
    }

    public void printTicketVente(int copies) throws PrinterException {
        if (apercu != null) {
            // apercu : le meme document que l'impression, rien n'est envoye a l'imprimante
            if (nouveauModele()) {
                apercu.accept(documentNouveau());
            }
            return;
        }
        long t0 = System.nanoTime();
        PrinterJob printerjob;
        try {
            printerjob = findPrinterJob();
        } finally {
            MesureImpression.etape(MesureImpression.PREPARATION_TRAVAIL, t0);
        }
        TImprimante oImprimante = this.getOTImprimante();
        if (oImprimante != null) {
            intBegin = oImprimante.getIntBEGIN();
            columnOne = oImprimante.getIntCOLUMN1();
            columnTwo = oImprimante.getIntCOLUMN2();
            columnThree = oImprimante.getIntCOLUMN3();
            columnFour = oImprimante.getIntCOLUMN4();
        }
        PrintRequestAttributeSet printRequestAttributeSet = new HashPrintRequestAttributeSet();
        if (printerjob != null) {
            PageFormat pageFormat = printerjob.defaultPage();
            Paper paper = new Paper();

            paper.setImageableArea(9 + intBegin, -70, paper.getWidth(), paper.getHeight()); // definition des marges de
            // la feuille
            // paper.setImageableArea(20, -70, paper.getWidth(), paper.getHeight()); //definition des marges de la
            // feuille
            pageFormat.setPaper(paper);
            pageFormat.setOrientation(PageFormat.PORTRAIT); // orientation de la page
            printRequestAttributeSet.add(new Copies(copies)); // nombre de copie a imprimer
            printRequestAttributeSet.add(Chromaticity.COLOR); // insiste sur la netteté de la couleur du texte

            // retour du 05/11 : limite droite reelle de la zone imprimable, d'apres le pilote (Star TSP100 : 204,3 pt)
            droiteImprimable = 0;
            try {
                PageFormat valide = printerjob.validatePage(pageFormat);
                if (valide != null && valide.getImageableWidth() > 0) {
                    droiteImprimable = valide.getImageableX() + valide.getImageableWidth();
                }
            } catch (RuntimeException e) {
                LOG.log(Level.FINE, "Zone imprimable du pilote inconnue", e);
            }
            printerjob.setPrintable(this, pageFormat);
            long t1 = System.nanoTime();
            /*
             * rapport d'exploitation du 13/11, point 1 : delai maximal. Un pilote qui ne rend pas la main (imprimante
             * virtuelle, hors ligne, file bloquee) figeait le fil HTTP et sa connexion pendant des heures.
             */
            final PrinterJob travail = printerjob;
            final PrintRequestAttributeSet attributs = printRequestAttributeSet;
            final PrinterException[] erreur = new PrinterException[1];
            try {
                derniereIssue = EnvoiSpouleur.instance().envoyer(service == null ? null : service.getName(), () -> {
                    try {
                        travail.print(attributs);
                    } catch (PrinterException e) {
                        erreur[0] = e;
                        throw e;
                    }
                    return null;
                }, EnvoiSpouleur.DELAI_MS);
            } finally {
                MesureImpression.etape(MesureImpression.ENVOI_SPOULEUR, t1);
            }
            if (erreur[0] != null) {
                throw erreur[0]; // comme avant : l'appelant journalise l'echec du pilote
            }
            if (!derniereIssue.isEnvoye()) {
                /* un serveur isole n'a qu'une imprimante virtuelle : c'est normal, rien a signaler */
                LOG.log(derniereIssue.getIssue() == EnvoiSpouleur.Issue.IMPRIMANTE_VIRTUELLE ? Level.FINE
                        : Level.WARNING, "Ticket non imprime : {0}", derniereIssue);
            }
        }

    }

    public PrinterJob findPrinterJob() throws PrinterException {
        if (printerJob == null) {
            PrintService printService = this.getService();
            if (printService == null) {

                throw new IllegalStateException("Imprimante inconnue");
            }
            printerJob = PrinterJob.getPrinterJob();
            printerJob.setPrintService(printService);

            return printerJob;
        }
        return printerJob;

    }

    /** Largeur imprimable d'un rouleau de 80 mm : 72 mm, soit 204 points. */
    static final double LARGEUR_ROULEAU_80 = 72 / 25.4 * 72;

    /** Largeur imprimable de la page en cours (points), pour centrer le QR code du ticket de prevente. */
    private double largeurImprimable = 0;

    @Override
    public int print(Graphics graphics, PageFormat pageFormat, int pageIndex) throws PrinterException {
        if (nouveauModele()) {
            try {
                return imprimerNouveau((Graphics2D) graphics.create(), pageFormat, pageIndex);
            } catch (RuntimeException e) {
                /* jamais de ticket perdu : en cas d'erreur du nouveau modele, l'ancien ticket sort */
                LOG.log(Level.WARNING, "Nouveau modèle de ticket : ancien ticket imprimé", e);
                modeleTicket = null;
                documentEnCours = null;
                if (pageIndex > 0) {
                    return Printable.NO_SUCH_PAGE;
                }
            }
        }
        if (pageIndex == 0) {
            Graphics2D g2d = (Graphics2D) graphics;
            largeurImprimable = pageFormat.getImageableWidth();
            g2d.translate(pageFormat.getImageableX(), pageFormat.getImageableY());
            int scaleImage = 2; // coefficient de proportion des images
            int scaleTexte = 12; // hauteur d'une ligne de texte
            Font font = new Font("Calibri (Corps)", Font.PLAIN, 9 + fontSize);
            g2d.setFont(font);
            limit = 85;

            this.buildHeader(g2d, scaleImage, scaleTexte, limit); // definition de l'entete
            if (!this.getInfoTiersPayants().isEmpty()) {
                buildInfoTiersPayant(g2d, scaleTexte, limit, this.getInfoTiersPayants());
            }
            if (!this.getInfoSellers().isEmpty()) {
                this.buildInfoSeller(g2d, scaleTexte, limit, this.getInfoSellers());
            }

            this.buildContent(g2d, scaleTexte, limit); // definition du corps du ticket

            if (!this.getSubtotal().isEmpty()) {
                this.buildSubTotal(g2d, scaleTexte, limit, this.getSubtotal());
            }

            if (!this.getCommentaires().isEmpty()) {
                this.buildSubCommentaire(g2d, scaleTexte, limit);
            }

            this.buildFooter(g2d, scaleImage, scaleTexte, limit); // definition du pied de page

            return Printable.PAGE_EXISTS;
        }
        return Printable.NO_SUCH_PAGE;

    }

    public void buildTicket(List<String> datas, List<String> infoSellers, List<String> infoTiersPayants,
            List<String> subtotal, List<String> commentaires, String codeBar) {
        if (!articlesTicket.isEmpty()) {
            /* ticket decoupe en plusieurs : les lignes completes de cette page, dans l'ordre */
            int n = (int) datas.stream().filter(ImpressionServiceImpl::estLigneArticle).count();
            int fin = Math.min(articlesTicket.size(), curseurArticles + n);
            articlesPage = new ArrayList<>(articlesTicket.subList(Math.min(curseurArticles, fin), fin));
            curseurArticles = fin;
        }
        if (nbPagesTicket > 0) {
            pageTicketEnCours++;
        }
        documentEnCours = null;
        this.codeBar = codeBar;
        this.infoSellers = infoSellers;
        // plan du 08/11, point 16 : option « Afficher l'information promotion » sur non, ancien modele compris
        this.datas = reglagesTicket != null && !reglagesTicket.promotion() ? sansMentionPromotion(datas) : datas;
        this.infoTiersPayants = infoTiersPayants;
        this.subtotal = subtotal;
        this.commentaires = commentaires;
    }

    /**
     * Ligne d'article de l'ancien ticket : une quantite en tete. Les mentions sous la ligne (promotion, credit par
     * tiers-payant, ligne comptant) n'en sont pas : elles ne consomment pas d'article a la mise en page.
     */
    static List<String> sansMentionPromotion(List<String> datas) {
        if (datas == null) {
            return null;
        }
        List<String> l = new ArrayList<>(datas.size());
        for (String d : datas) {
            if (!estMentionPromotion(d)) {
                l.add(d);
            }
        }
        return l;
    }

    /** Mention « PROMOTION … » sous une ligne de l'ancien ticket (« ; ;PROMOTION 5+1 OFFERT(S);; »). */
    static boolean estMentionPromotion(String l) {
        String[] p = l == null ? new String[0] : l.split(";", -1);
        return p.length >= 5 && p[0].trim().isEmpty() && p[2].trim().startsWith("PROMOTION");
    }

    static boolean estLigneArticle(String l) {
        String[] p = l == null ? new String[0] : l.split(";", -1);
        return p.length >= 5 && !p[0].trim().isEmpty();
    }

    /** Branche le nouveau modele ; sans appel, ou avec le modele « ancien », le ticket reste celui d'avant. */
    public void modeleNouveau(ModeleTicket ticket, int papierMm, ReglagesTicket reglages) {
        this.modeleTicket = ticket;
        this.papierMm = papierMm;
        this.reglagesTicket = reglages;
    }

    /*
     * support du 09/12 : ticket decoupe en plusieurs (40 lignes par ticket) : « Page 1/3 », « Page 2/3 »... sous le
     * titre de chaque ticket. Rien sur un ticket seul.
     */
    private int nbPagesTicket = 0;
    private int pageTicketEnCours = 0;

    /** Annonce un ticket decoupe en {@code nbPages} tickets ; chaque buildTicket suivant en prend le numero suivant. */
    public void numeroterPages(int nbPages) {
        this.nbPagesTicket = nbPages;
        this.pageTicketEnCours = 0;
    }

    /** « 2/3 » pour le ticket en cours d'un ticket decoupe ; vide sinon. */
    public String pageTicket() {
        return nbPagesTicket > 1 && pageTicketEnCours > 0 ? pageTicketEnCours + "/" + nbPagesTicket : "";
    }

    public void setArticlesTicket(List<ConversionTicket.Article> articles) {
        this.articlesTicket = articles == null ? new ArrayList<>() : articles;
        this.articlesPage = new ArrayList<>(this.articlesTicket);
        this.curseurArticles = 0;
    }

    public void setReferencePied(String referencePied) {
        this.referencePied = referencePied == null ? "" : referencePied;
    }

    public void setEncoursCarnet(String encoursCarnet) {
        this.encoursCarnet = encoursCarnet == null ? "" : encoursCarnet;
    }

    public void setVentesReglees(String ventesReglees) {
        this.ventesReglees = ventesReglees;
    }

    public void setPiecesReglees(List<String[]> pieces) {
        this.piecesReglees = pieces == null ? new ArrayList<>() : pieces;
    }

    boolean nouveauModele() {
        return modeleTicket != null && reglagesTicket != null && reglagesTicket.nouveau();
    }

    private static String nonNul(String v) {
        return v == null ? "" : v;
    }

    /** Contenu du nouveau modele, a partir des memes lignes que l'ancien ticket. */
    TicketDocument documentNouveau() {
        ConversionTicket.Source s = new ConversionTicket.Source();
        s.ticket = modeleTicket;
        s.papierMm = papierMm;
        TOfficine o = this.getOfficine();
        if (o != null) {
            s.nomOfficine = nonNul(o.getStrNOMCOMPLET());
            s.pharmacien = (nonNul(o.getStrFIRSTNAME()) + " " + nonNul(o.getStrLASTNAME())).trim();
            s.adresse = nonNul(o.getStrADRESSSEPOSTALE());
            s.telephone = nonNul(o.getStrPHONE());
            s.autresTelephones = nonNul(o.getStrAUTRESPHONES());
            s.enTete = nonNul(o.getStrENTETE());
            s.cc = nonNul(o.getStrCOMPTECONTRIBUABLE());
            s.rc = nonNul(o.getStrREGISTRECOMMERCE());
            s.commentaire1 = nonNul(o.getStrCOMMENTAIRE1());
            s.commentaire2 = nonNul(o.getStrCOMMENTAIRE2());
        }
        s.titre = nonNul(this.getTitle());
        s.page = pageTicket();
        s.operation = this.getOperation();
        s.imageCode = this.isShowCodeBar() ? nonNul(this.getCodeBar()) : "";
        s.referencePied = referencePied;
        s.datas = this.datas == null ? new ArrayList<>() : this.datas;
        if (ventesReglees != null) {
            s.datas = new ArrayList<>(s.datas);
            s.datas.add(ventesReglees);
        }
        s.infoSellers = this.infoSellers == null ? new ArrayList<>() : this.infoSellers;
        s.infoTiersPayants = this.infoTiersPayants == null ? new ArrayList<>() : this.infoTiersPayants;
        s.subtotal = this.subtotal == null ? new ArrayList<>() : this.subtotal;
        s.commentaires = this.commentaires == null ? new ArrayList<>() : this.commentaires;
        s.articles = articlesPage;
        s.pieces = piecesReglees;
        s.encoursCarnet = encoursCarnet;
        s.sections = sectionsTicket;
        return ConversionTicket.convertir(s, reglagesTicket);
    }

    /** Haut du nouveau ticket : la meme marge haute que l'ancien (premiere ligne a 85 points, origine a -70). */
    static final int DEPART_NOUVEAU = 72;

    /**
     * Nouveau modele : dessin du ticket, sur plusieurs pages s'il depasse la hauteur de la page. Le document est
     * prepare une fois (Java peut demander la meme page plusieurs fois).
     */
    private int imprimerNouveau(Graphics2D g2d, PageFormat pageFormat, int pageIndex) {
        if (documentEnCours == null) {
            documentEnCours = documentNouveau();
            BufferedImage essai = new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB);
            Graphics2D ge = essai.createGraphics();
            hauteurEnCours = RenduTicket.dessiner(ge, documentEnCours, reglagesTicket, papierMm, fontSize,
                    DEPART_NOUVEAU).hauteur;
            ge.dispose();
        }
        if (!placer(g2d, pageFormat, pageIndex, papierMm, hauteurEnCours, droiteImprimable)) {
            return Printable.NO_SUCH_PAGE;
        }
        RenduTicket.dessiner(g2d, documentEnCours, reglagesTicket, papierMm, fontSize, DEPART_NOUVEAU);
        return Printable.PAGE_EXISTS;
    }

    /**
     * Place la page {@code pageIndex} du nouveau ticket ; faux s'il n'y a plus de page. Le papier de Java est fictif
     * (Letter, 612 points) : le ticket part du debut de la zone (9 points + debut de l'imprimante). Retour du 05/11 :
     * la limite droite reelle vient du pilote ({@code droite}, PrinterJob.validatePage ; 0 si inconnue) ; un ticket qui
     * la depasserait garde son depart (a gauche, l'imprimante coupe avant 9 points) et se reduit pour finir avant elle.
     */
    static boolean placer(Graphics2D g2d, PageFormat pageFormat, int pageIndex, int papierMm, int hauteur,
            double droite) {
        double largeur = RenduTicket.largeurImprimable(papierMm);
        // essais du 05/11 : a 0 puis a 5 points, la Star coupait le bord gauche ; le depart reste a 9 points
        double x = pageFormat.getImageableX();
        double echelle = 1;
        if (droite > x && x + largeur > droite) {
            // photo du 05/11 : ramene a gauche, le ticket etait coupe a gauche ; il garde son depart et se reduit
            echelle = (droite - x) / largeur;
        }
        double page = pageFormat.getImageableHeight() / echelle;
        /*
         * support du 09/12 (moaye) : la zone commence au-dessus du papier (-70 points, marge haute de l'ancien ticket)
         * ; ce qui y est dessine ne sort pas. Chaque page commence en haut du papier, au point du ticket ou la
         * precedente s'est arretee (la premiere au point 70, avant DEPART_NOUVEAU). Avant : une bande de 70 points
         * (trois ou quatre articles) manquait en haut de chaque page a partir de la deuxieme, et un ticket reduit a la
         * limite du pilote perdait le haut de sa premiere page. Sans zone au-dessus du papier, rien ne change.
         */
        double horsPapier = Math.max(0, -pageFormat.getImageableY());
        double cache = horsPapier / echelle;
        double utile = page - cache;
        if (page <= 0 || utile <= 0) {
            return false;
        }
        double debut = horsPapier + pageIndex * utile;
        if (pageIndex > 0 && debut > hauteur) {
            return false;
        }
        g2d.translate(x, pageFormat.getImageableY());
        g2d.scale(echelle, echelle);
        g2d.translate(0, -(debut - cache));
        g2d.clip(new Rectangle2D.Double(0, debut, largeur + 1, utile));
        return true;
    }

    /**
     * Lignes du nom de l'officine pour la largeur du rouleau : le nom entier s'il tient, sinon coupe aux espaces (un
     * mot plus large que le rouleau est coupe lui-meme).
     */
    static List<String> lignesNomOfficine(String nom, java.awt.FontMetrics fm, double largeur) {
        List<String> lignes = new ArrayList<>();
        String n = nom == null ? "" : nom.trim().replaceAll("\\s+", " ");
        if (n.isEmpty() || fm.stringWidth(n) <= largeur) {
            lignes.add(nom == null ? "" : nom);
            return lignes;
        }
        StringBuilder l = new StringBuilder();
        for (String mot : n.split(" ")) {
            String essai = l.length() == 0 ? mot : l + " " + mot;
            if (fm.stringWidth(essai) <= largeur) {
                l.setLength(0);
                l.append(essai);
                continue;
            }
            if (l.length() > 0) {
                lignes.add(l.toString());
                l.setLength(0);
            }
            /* mot seul trop large : coupe a la largeur */
            String reste = mot;
            while (fm.stringWidth(reste) > largeur && reste.length() > 1) {
                int k = reste.length() - 1;
                while (k > 1 && fm.stringWidth(reste.substring(0, k)) > largeur) {
                    k--;
                }
                lignes.add(reste.substring(0, k));
                reste = reste.substring(k);
            }
            l.append(reste);
        }
        if (l.length() > 0) {
            lignes.add(l.toString());
        }
        return lignes;
    }

    public void buildHeader(Graphics2D graphics, int scaleImage, int scaleTexte, int start) {
        int logoWidth = 20;
        int logoHeight = 20;
        int i = 1;
        int lw = scaleImage * logoWidth;
        int lh = scaleImage * logoHeight;
        boolean result = this.getEmplacement().getLgEMPLACEMENTID().equals(DateConverter.OFFICINE);
        Image logo = new ImageIcon(jdom.scr_report_file_logo).getImage();
        Font font = new Font("Calibri (Corps)", Font.PLAIN, this.taillleNomOfficine + fontSize);
        graphics.setFont(font);
        /*
         * Retour du 31/10 : un nom d'officine trop long pour le rouleau sortait du ticket ; il passe sur plusieurs
         * lignes, centrees, et la suite de l'en-tete (et le logo) descend d'autant. Un nom qui tient reste tel quel.
         */
        java.awt.FontMetrics fm = graphics.getFontMetrics();
        double largeur = Math.min(largeurImprimable > 0 ? largeurImprimable : LARGEUR_ROULEAU_80, LARGEUR_ROULEAU_80);
        List<String> lignesNom = lignesNomOfficine(this.getOfficine().getStrNOMCOMPLET(), fm, largeur);
        int hauteurNom = fm.getAscent() + fm.getDescent();
        if (lignesNom.size() <= 1) {
            graphics.drawString(this.getOfficine().getStrNOMCOMPLET(), 0, start);
        } else {
            for (int k = 0; k < lignesNom.size(); k++) {
                String l = lignesNom.get(k);
                graphics.drawString(l, (int) Math.max(0, (largeur - fm.stringWidth(l)) / 2), start + k * hauteurNom);
            }
        }
        int decalageNom = Math.max(0, lignesNom.size() - 1) * hauteurNom;
        start += decalageNom;
        font = new Font("Arial Narrow", Font.PLAIN, 9 + fontSize);
        graphics.setFont(font);
        /*
         * Commenter pour ne pas afficher le nom terme Depot extension: SCB par exemple sur le ticket quand on fait une
         * vente depuis le depot
         */
        /*
         * if (!result) { graphics.drawString(this.getEmplacement().getLgTYPEDEPOTID().getStrDESCRIPTION() + ": " +
         * this.getEmplacement().getStrDESCRIPTION(), 0, start + (scaleTexte * i)); i++; }
         */
        graphics.drawString(this.getOfficine().getStrFIRSTNAME() + " " + this.getOfficine().getStrLASTNAME(), 0,
                start + (scaleTexte * i));
        // Ticket de prevente : minimaliste. Ni telephone ni adresse, ni ligne d'en-tete de l'officine
        // (« NOS REMERCIEMENTS... »), ni logo ; le titre en gras, bien visible.
        boolean prevente = Constant.TICKET_PREVENTE.equals(this.getTypeTicket());
        if (!prevente) {
            graphics.drawString(
                    this.getOfficine().getStrPHONE() + "   |    " + this.getOfficine().getStrADRESSSEPOSTALE(), 0,
                    start + (scaleTexte * ++i));
        }
        if (!prevente && !this.getOfficine().getStrENTETE().equals("") && this.getOfficine().getStrENTETE() != null) {
            if (result) {
                i++;
            }
            graphics.drawString(this.getOfficine().getStrENTETE(), 0, start + (scaleTexte * ++i));
        }
        if (prevente) {
            graphics.setFont(new Font("Arial Narrow", Font.BOLD, 12 + fontSize));
            graphics.drawString(this.getTitle(), 0, start + (scaleTexte * ++i) + 2);
            graphics.setFont(font);
        } else {
            graphics.drawString(this.getTitle(), 0, start + (scaleTexte * ++i));
        }
        if (!prevente && !pageTicket().isEmpty()) {
            graphics.drawString("Page " + pageTicket(), 0, start + (scaleTexte * ++i));
        }
        limit = start + (scaleTexte * ++i);

        if (intBegin == 0 && !prevente) {
            graphics.drawImage(logo, 155, 85 + decalageNom, lw, lh, null); // A decommenter pour les imprimantes
                                                                           // thermique
        }
    }

    public void buildContent(Graphics2D graphics, int scaleTexte, int start) {
        List<String> curDatas = this.getDatas();
        int dataSize = curDatas.size();
        switch (this.getTypeTicket()) {
        case Constant.TICKET_VENTE: {
            Font font = new Font("Arial Narrow", Font.PLAIN, 9 + fontSize);
            graphics.drawString("QTE", 0 + columnOne, start);
            graphics.drawString("ARTICLES", 25 + columnTwo, start);
            graphics.drawString("P.U", 125 + columnThree, start);
            graphics.drawString("MONTANT", 158 + columnFour, start);
            graphics.setFont(font);

            for (int i = 0; i < curDatas.size(); i++) {
                /*
                 * retour du 05/11 : les mentions sous un produit (promotion, credit par tiers-payant) finissent par des
                 * colonnes vides ; split sans limite les retirait et l'ancien ticket ne sortait plus
                 */
                String[] parts = java.util.Arrays.copyOf(curDatas.get(i).split(";", -1), 5);
                for (int c = 0; c < parts.length; c++) {
                    parts[c] = parts[c] == null ? "" : parts[c];
                }
                graphics.drawString(parts[0], 0, start + (scaleTexte * (i + 1)));
                graphics.drawString(parts[1], 10 + columnOne, start + (scaleTexte * (i + 1)));
                graphics.drawString(parts[2], 25 + columnTwo, start + (scaleTexte * (i + 1)));
                graphics.drawString(parts[3], 125 + columnThree, start + (scaleTexte * (i + 1)));
                graphics.drawString(parts[4], 158 + columnFour, start + (scaleTexte * (i + 1)));
            }
            break;
        }
        case Constant.TICKET_Z: {
            Font font;
            for (int i = 0; i < curDatas.size(); i++) {
                String[] parts = curDatas.get(i).split(";");
                if (parts[4].equals("1")) {
                    font = new Font("Arial Narrow", Font.BOLD, 8 + fontSize);
                } else {
                    font = new Font("Arial Narrow", Font.PLAIN, 8 + fontSize);
                }

                graphics.setFont(font);
                if (parts[5].equals("0")) {
                    graphics.drawString(parts[0], 0, start + (scaleTexte * (i + 1)));
                } else {

                    if (parts.length > 6) {
                        graphics.drawString(parts[0], 0, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[1], 85 + columnTwo, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[2], 130 + columnThree, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[3], 140 + columnFour, start + (scaleTexte * (i + 1)));
                    } else {
                        graphics.drawString(parts[0], 0, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[1], 65 + columnTwo, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[2], 130 + columnThree, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[3], 140 + columnFour, start + (scaleTexte * (i + 1)));
                    }

                }

            }
            break;
        }
        case DateConverter.TICKET_ZZ: {
            LinkedList<String> ticketDatas = this.getTicketZdatas();
            dataSize = ticketDatas.size();
            Font font;
            for (int i = 0; i < ticketDatas.size(); i++) {
                String[] parts = ticketDatas.get(i).split(";");
                if (parts[4].equals("1")) {
                    font = new Font("Arial Narrow", Font.BOLD, 8 + fontSize);
                } else {
                    font = new Font("Arial Narrow", Font.PLAIN, 8 + fontSize);
                }

                graphics.setFont(font);
                if (parts[5].equals("0")) {
                    graphics.drawString(parts[0], 0, start + (scaleTexte * (i + 1)));
                } else {

                    if (parts.length > 6) {
                        graphics.drawString(parts[0], 0, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[1], 85 + columnTwo, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[2], 130 + columnThree, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[3], 140 + columnFour, start + (scaleTexte * (i + 1)));
                    } else {
                        graphics.drawString(parts[0], 0, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[1], 65 + columnTwo, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[2], 130 + columnThree, start + (scaleTexte * (i + 1)));
                        graphics.drawString(parts[3], 140 + columnFour, start + (scaleTexte * (i + 1)));
                    }

                }

            }
            break;
        }

        case Constant.TICKET_PREVENTE: {
            /*
             * Ticket synthetique d'une prevente : « libelle;valeur;gras », sans colonne produit. Le libelle a gauche,
             * la valeur a partir du milieu, en gras quand la ligne l'indique (net a payer, parts).
             */
            Font normal = new Font("Arial Narrow", Font.PLAIN, 10 + fontSize);
            Font gras = new Font("Arial Narrow", Font.BOLD, 10 + fontSize);
            for (int i = 0; i < curDatas.size(); i++) {
                String[] parts = curDatas.get(i).split(";", -1);
                graphics.setFont(parts.length > 2 && "1".equals(parts[2]) ? gras : normal);
                graphics.drawString(parts[0], 0, start + (scaleTexte * (i + 1)));
                if (parts.length > 1) {
                    graphics.drawString(parts[1], 90 + columnThree, start + (scaleTexte * (i + 1)));
                }
            }
            break;
        }

        default:
            for (int i = 0; i < curDatas.size(); i++) {
                String[] parts = curDatas.get(i).split(";");
                graphics.drawString(parts[0], 0, start + (scaleTexte * (i + 1)));
                graphics.drawString(parts[1], 100 + columnThree, start + (scaleTexte * (i + 1)));
                graphics.drawString(parts[2], 150 + columnFour, start + (scaleTexte * (i + 1)));
            }
            break;
        }

        limit = start + (scaleTexte * dataSize);
    }

    public void buildSubCommentaire(Graphics2D graphics, int scaleTexte, int start) {
        List<String> commentairess = this.getCommentaires();

        Font font;

        for (int i = 0; i < commentairess.size(); i++) {
            String[] parts = commentairess.get(i).split(";");
            if (parts[1].equals("1")) {
                font = new Font("Arial Narrow", Font.BOLD, 9 + fontSize);
            } else {
                font = new Font("Arial Narrow", Font.PLAIN, 9 + fontSize);
            }
            graphics.setFont(font);
            graphics.drawString(parts[0], 0, start + (scaleTexte * (i + 1)));

        }

        limit = start + (scaleTexte * (commentairess.size()));
    }

    /**
     * Cote du QR code du ticket de prevente, en points. Demande du 28/10 (point 5) : reduit de 120 points (42 mm) a 80
     * points (28 mm) ; l'identifiant de la vente (36 caracteres, 29 modules) garde des modules de pres d'un millimetre,
     * lus sans peine par les douchettes.
     */
    static int coteQrPrevente(int scaleImage) {
        return scaleImage * 40;
    }

    public void buildFooter(Graphics2D graphics, int scaleImage, int scaleTexte, int start) {
        int codeBarWidth = 50;
        int codeBarHeight = 15;
        int cw = scaleImage * codeBarWidth;
        int ch = scaleImage * codeBarHeight;

        boolean prevente = Constant.TICKET_PREVENTE.equals(this.getTypeTicket());
        if (!prevente) {
            // Ticket de prevente : pas de date sous les montants (elle est deja dans l'en-tete)
            graphics.drawString(SIMPLE_DATE_FORMAT.format(this.getOperation()), 125, start + (scaleTexte * 1)); // imprimante
            // matricielle
        }

        if (this.isShowCodeBar()) {
            Image imgCodeBar = new ImageIcon(this.getCodeBar()).getImage();
            if (prevente) {
                /*
                 * QR code de la prevente : carre, sinon il ne se lit pas. Meme largeur que le code-barres des tickets
                 * de caisse, centre sur le ticket. Dessine quel que soit le reglage de debut d'impression : c'est lui
                 * qui rappelle la vente a la caisse.
                 */
                int cote = coteQrPrevente(scaleImage);
                /*
                 * Juste sous les montants, centre sur le rouleau. Retours du 25/10 (point 13) : la page d'impression
                 * est le format par defaut (Letter, 612 points de large) ; centre sur cette largeur, le QR tombait hors
                 * d'un rouleau de 80 mm et n'apparaissait pas. On centre sur la largeur imprimable d'un rouleau de 80
                 * mm (72 mm), ou sur la page si elle est plus etroite.
                 */
                int haut = start + 6;
                double largeur = largeurImprimable > 0 ? Math.min(largeurImprimable, LARGEUR_ROULEAU_80)
                        : LARGEUR_ROULEAU_80;
                int gauche = Math.max(0, (int) (largeur - cote) / 2);
                graphics.drawImage(imgCodeBar, gauche, haut, cote, cote, null);
                limit = haut + cote;
            } else if (intBegin == 0) {
                graphics.drawImage(imgCodeBar, -5, start + 5, cw, ch, null);
            }

        }

    }

    public void buildInfoSeller(Graphics2D graphics, int scaleTexte, int start, List<String> datas) {
        for (int i = 0; i < datas.size(); i++) {
            graphics.drawString(datas.get(i), 0, start + (scaleTexte * i));
        }

        // Ticket de prevente : pas de ligne vide entre les informations et les montants
        limit = start + (scaleTexte * (datas.size() + (Constant.TICKET_PREVENTE.equals(this.getTypeTicket()) ? 0 : 1)));
    }

    public void buildSubTotal(Graphics2D graphics, int scaleTexte, int start, List<String> datas) {
        graphics.drawString("", 0, start);
        Font font;
        for (int i = 0; i < datas.size(); i++) {
            String[] parts = datas.get(i).split(";");
            if (parts[3].equals("1")) {
                font = new Font("Arial Narrow", Font.BOLD, 9 + fontSize);
            } else {
                font = new Font("Arial Narrow", Font.PLAIN, 9 + fontSize);
            }

            graphics.setFont(font);
            graphics.drawString(parts[0], 35, start + (scaleTexte * (i + 1)));
            graphics.drawString(parts[1], 110, start + (scaleTexte * (i + 1)));
            // graphics.drawString(parts[2], 160, start + (scaleTexte * (i + 1))); //imprimante termique
            graphics.drawString(parts[2], 150, start + (scaleTexte * (i + 1))); // imprimante matricielle
        }
        limit = start + (scaleTexte * (datas.size()));
    }

    public void buildInfoTiersPayant(Graphics2D graphics, int scaleTexte, int start, List<String> datas) {
        for (int i = 0; i < datas.size(); i++) {
            graphics.drawString(datas.get(i), 0, start + (scaleTexte * i));
        }

        limit = start + (scaleTexte * (datas.size() + 1));

    }

}
