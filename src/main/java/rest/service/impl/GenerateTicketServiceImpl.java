/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import bll.preenregistrement.Preenregistrement;
import com.itextpdf.text.pdf.Barcode128;
import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.Params;
import dal.MvtTransaction;
import dal.TAyantDroit;
import dal.TClient;
import dal.TDossierReglement;
import dal.TDossierReglementDetail;
import dal.TEmplacement;
import dal.TFacture;
import dal.TImprimante;
import dal.TOfficine;
import dal.TParameters;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClient;
import dal.TPreenregistrementCompteClientTiersPayent;
import dal.TPreenregistrementDetail;
import dal.TCompteClientTiersPayant;
import dal.TTiersPayant;
import dal.TTypeMvtCaisse;
import dal.TTypeReglement;
import dal.TUser;
import dal.VenteReglement;
import dal.dataManager;
import dal.enumeration.TypeTransaction;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.awt.print.PrinterException;
import java.io.File;
import java.io.IOException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedList;
import java.util.List;
import java.util.ListIterator;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.imageio.ImageIO;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TemporalType;
import javax.persistence.Tuple;
import javax.persistence.TypedQuery;
import javax.print.PrintService;
import javax.print.PrintServiceLookup;
import org.apache.commons.collections4.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.GenerateTicketService;
import rest.service.SessionHelperService;
import rest.service.SmsService;
import rest.service.VenteReglementService;
import rest.service.dto.ModePaymentAmount;
import rest.service.dto.TicketRecap;
import rest.service.dto.TicketRecapWrapper;
import rest.service.dto.TicketZDTO;
import toolkits.utils.Maths;
import toolkits.utils.StringComplexUtils.DataStringManager;
import toolkits.utils.jdom;
import util.Afficheur;
import util.CommonUtils;
import util.Constant;

import util.DateConverter;
import util.FunctionUtils;
import util.NumberUtils;
import rest.service.ticket.ConversionTicket;
import rest.service.ticket.CreditLigne;
import rest.service.ticket.ModeleTicket;
import rest.service.ticket.ReglementTicket;
import rest.service.ticket.TicketCombine;
import rest.service.ticket.ModeleTicketService;

/**
 *
 * @author Kobena
 */
@Stateless
public class GenerateTicketServiceImpl implements GenerateTicketService {

    private static final Logger LOG = Logger.getLogger(GenerateTicketServiceImpl.class.getName());
    private static final String BREAK_LINE = "; F CFA;;0;1";
    private static final String BREAK_LINE2 = ";F CFA;;1;1";
    private static final String BREAK_LINE_FOOTER = "; F CFA;;1;1;G";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Cle du parametre donnant la taille du nom de l'officine en tete de ticket. */
    private static final String CLE_TAILLE_NOM_OFFICINE = "KEY_TAILLE_NOM_OFFICINE_TICKET";

    /** Taille retenue quand le parametre est absent ou illisible : celle qui etait figee dans le code. */
    private static final int TAILLE_NOM_OFFICINE_DEFAUT = 15;

    /**
     * Un imprimeur de ticket, deja regle sur les parametres de l'officine.
     *
     * <p>
     * Les cinq points d'impression construisaient chacun leur imprimeur : un reglage ajoute a l'un d'eux aurait ete
     * oublie par les quatre autres, et le ticket aurait change d'aspect selon l'endroit d'ou on l'imprime.
     * </p>
     */
    public static final String LIGNE_MONNAIE_REMISE = "Monnaie remise";
    public static final String LIGNE_MONNAIE_RESTANT_DUE = "Monnaie restant due";
    public static final String LIGNE_TICKET_MONNAIE = "Ticket monnaie n°";

    public static final String LIGNE_TICKET_UTILISE = "Ticket";

    /** Lot 6 : numero, montant debite et solde restant de chaque ticket utilise en reglement de la vente. */
    private List<Object[]> ticketsUtilisesParLaVente(String venteId) {
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> l = getEntityManager()
                    .createNativeQuery("SELECT t.numero, m.montant, m.solde_apres FROM ticket_monnaie_mouvement m"
                            + " JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE m.vente_id = ?1"
                            + " AND m.type = 'UTILISATION' ORDER BY m.created_at, t.numero")
                    .setParameter(1, venteId).getResultList();
            return l;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "Lecture des tickets monnaie utilises impossible", e);
            return Collections.emptyList();
        }
    }

    /**
     * id, numero, montant recu, monnaie remise, montant initial, monnaie due du ticket cree par la vente ; null sinon.
     */
    private Object[] ticketMonnaieDeLaVente(String venteId) {
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> l = getEntityManager()
                    .createNativeQuery("SELECT id, numero, montant_recu, montant_remis,"
                            + " montant_initial, montant_du FROM ticket_monnaie WHERE vente_origine_id = ?1")
                    .setParameter(1, venteId).getResultList();
            return l.isEmpty() ? null : l.get(0);
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "Lecture du ticket monnaie de la vente impossible", e);
            return null;
        }
    }

    /** Plan du 03/12, point 14 : mise en service de la trace des editions (ligne « DEBUT »), lue une fois. */
    private static volatile java.util.Optional<Date> debutSuiviEditions;

    private Date debutSuiviEditions() {
        java.util.Optional<Date> d = debutSuiviEditions;
        if (d == null) {
            try {
                Object v = getEntityManager()
                        .createNativeQuery("SELECT created_at FROM ticket_edition WHERE id = 'DEBUT'").getResultList()
                        .stream().findFirst().orElse(null);
                d = java.util.Optional.ofNullable(v instanceof Date ? (Date) v : null);
            } catch (RuntimeException e) {
                d = java.util.Optional.empty();
            }
            debutSuiviEditions = d;
        }
        return d.orElse(null);
    }

    /**
     * Plan du 03/12, point 14 : vrai si cette impression du document est un duplicata (une edition deja tracee, ou un
     * document anterieur a la trace). L'apercu repond comme l'impression.
     */
    private boolean editionDuplicata(String document, String documentId, Date dateDocument) {
        long deja;
        try {
            deja = ((Number) getEntityManager()
                    .createNativeQuery("SELECT COUNT(*) FROM ticket_edition WHERE document = ?1 AND document_id = ?2")
                    .setParameter(1, document).setParameter(2, documentId).getSingleResult()).longValue();
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "Trace des editions illisible : {0}", e.getMessage());
            return false;
        }
        return rest.service.ticket.EditionTicket.duplicata(deja, dateDocument, debutSuiviEditions());
    }

    /** Trace une impression reelle (jamais l'apercu ni l'image de l'appareil) : une ligne par impression. */
    private void tracerEdition(String document, String documentId, boolean duplicata) {
        if (APERCU.get() != null) {
            return;
        }
        TUser auteur = null;
        try {
            auteur = sessionHelperService.getCurrentUser();
        } catch (RuntimeException e) {
            // impression hors session (cloture asynchrone) : auteur inconnu
        }
        try {
            getEntityManager()
                    .createNativeQuery("INSERT INTO ticket_edition (id, document, document_id, type, user_id)"
                            + " VALUES (?1, ?2, ?3, ?4, ?5)")
                    .setParameter(1, java.util.UUID.randomUUID().toString()).setParameter(2, document)
                    .setParameter(3, documentId)
                    .setParameter(4,
                            duplicata ? rest.service.ticket.EditionTicket.DUPLICATA
                                    : rest.service.ticket.EditionTicket.ORIGINAL)
                    .setParameter(5, auteur == null ? "" : auteur.getLgUSERID()).executeUpdate();
        } catch (RuntimeException e) {
            // le ticket est imprime : une trace manquee ne doit pas le faire passer pour un echec
            LOG.log(Level.WARNING, "Edition du ticket non tracee : {0}", e.getMessage());
        }
    }

    /** Titre de l'edition et document trace : la vente comptant, l'avoir et le depot sont des ventes. */
    private boolean titrerEdition(ImpressionServiceImpl imp, String document, String documentId, Date date) {
        boolean duplicata = editionDuplicata(document, documentId, date);
        imp.setTitle(rest.service.ticket.EditionTicket.titre(imp.getTitle(), duplicata));
        return duplicata;
    }

    /**
     * Ticket monnaie (lot 3) : justificatif remis au client, a la suite du ticket de vente, dans la meme requete.
     * Premiere impression « ORIGINAL », toute reimpression « DUPLICATA » ; chaque impression reelle est tracee
     * (ticket_monnaie_impression), jamais l'apercu.
     */
    private void imprimerTicketMonnaieDeLaVente(TPreenregistrement vente, PrintService printService,
            TImprimante imprimante, TOfficine officine, TEmplacement te, boolean reimpression) throws PrinterException {
        // ticket RNE : apres chaque ticket de vente (pas a la reimpression seule du ticket monnaie)
        imprimerRecuRne(vente, printService, reimpression);
        imprimerTicketMonnaieDeLaVente(vente, printService, imprimante, officine, te, reimpression, false);
    }

    /**
     * Ticket RNE (demande du 22/12) : recu normalise electronique imprime a part, juste apres le ticket de la vente, si
     * la vente a ete envoyee a la FNE (KEY_RNE_TICKET a 1). Certifie : numero et QR code ; non certifie : « TICKET NON
     * CERTIFIE », sans QR. Une erreur ici n'empeche jamais le ticket de caisse. Jamais a l'apercu.
     */
    private void imprimerRecuRne(TPreenregistrement vente, PrintService printService, boolean reimpression) {
        if (vente == null || APERCU.get() != null || printService == null) {
            return;
        }
        try {
            rest.service.fne.RneRecu.Donnees d = rneVenteService.donneesRecu(vente.getLgPREENREGISTREMENTID());
            if (d == null) {
                return;
            }
            d.duplicata = reimpression;
            imprimerRne(new rest.service.fne.RneRecu(d), printService);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Recu RNE non imprime", e);
        }
    }

    /** Envoi du recu RNE a l'imprimante, avec le meme delai maximal que les tickets. */
    static void imprimerRne(rest.service.fne.RneRecu recu, PrintService printService) throws Exception {
        java.awt.print.PrinterJob job = java.awt.print.PrinterJob.getPrinterJob();
        job.setPrintService(printService);
        java.awt.print.PageFormat pf = job.defaultPage();
        java.awt.print.Paper paper = new java.awt.print.Paper();
        paper.setImageableArea(9, 0, paper.getWidth(), paper.getHeight());
        pf.setPaper(paper);
        job.setPrintable(recu, pf);
        EnvoiSpouleur.instance().envoyer(printService.getName(), () -> {
            job.print();
            return null;
        }, EnvoiSpouleur.DELAI_MS);
    }

    @EJB
    private rest.service.fne.RneVenteService rneVenteService;

    /** Reimpression du recu RNE seul, depuis l'ecran de suivi (DUPLICATA s'il est certifie). */
    @Override
    public JSONObject reimprimerRecuRne(String venteId) {
        rest.service.fne.RneRecu.Donnees d = rneVenteService.donneesRecu(venteId);
        if (d == null) {
            return new JSONObject().put("success", false).put("msg", "Aucun reçu RNE pour cette vente.");
        }
        PrintService printService = findPrintService();
        if (sansImprimante(printService)) {
            return imprimanteAbsente();
        }
        try {
            d.duplicata = true;
            imprimerRne(new rest.service.fne.RneRecu(d), printService);
            return new JSONObject().put("success", true).put("certifie", d.certifie);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Recu RNE non reimprime", e);
            return new JSONObject().put("success", false).put("msg", "Impression impossible.");
        }
    }

    /** Plan du 04/12, point 2 : libelle de la ligne du code de controle sur le ticket monnaie. */
    public static final String LIGNE_CODE_CONTROLE = "Code de contrôle";
    /** Duplicata d'une reimpression de vente : le code n'est que sur l'original (ou un DUPLICATA avec accord). */
    public static final String CODE_SUR_ORIGINAL = "voir l'original";
    /** Apercu (ecran, tests) : le code n'est jamais montre. */
    public static final String CODE_MASQUE = "****";

    /**
     * Plan du 04/12, point 2 : la premiere impression d'un ticket monnaie (et le DUPLICATA du menu « Tickets monnaie »,
     * apres l'accord d'un responsable : {@code nouveauCode}) tire un code de controle a 4 chiffres, l'imprime en clair
     * et dans le code-barres (numero suivi du code), puis n'en garde que l'empreinte salee. Une reimpression depuis les
     * ventes (et l'image de l'appareil) est un DUPLICATA sans code ; l'apercu ne montre jamais le code et n'en tire
     * aucun. Ticket emis avant la mise en service : comme avant, sans code.
     */
    private void imprimerTicketMonnaieDeLaVente(TPreenregistrement vente, PrintService printService,
            TImprimante imprimante, TOfficine officine, TEmplacement te, boolean reimpression, boolean nouveauCode)
            throws PrinterException {
        Object[] t = vente == null ? null : ticketMonnaieDeLaVente(vente.getLgPREENREGISTREMENTID());
        if (t == null) {
            return;
        }
        String numero = String.valueOf(t[1]);
        boolean apercu = APERCU.get() != null;
        Number deja = (Number) getEntityManager().createNativeQuery(
                "SELECT COUNT(*) FROM ticket_monnaie_impression WHERE ticket_id = ?1" + " AND mouvement_id IS NULL")
                .setParameter(1, t[0]).getSingleResult();
        boolean duplicata = reimpression || deja.longValue() > 0;
        Object empreinte = getEntityManager()
                .createNativeQuery("SELECT controle_empreinte FROM ticket_monnaie WHERE id = ?1").setParameter(1, t[0])
                .getSingleResult();
        // un code n'est tire qu'a l'impression qui le remet au client : jamais a l'apercu, jamais a une reimpression
        // de vente
        rest.service.ticketmonnaie.TicketMonnaieControle.Impression quoi = rest.service.ticketmonnaie.TicketMonnaieControle
                .impression(apercu, duplicata, nouveauCode, empreinte != null);
        String code = quoi == rest.service.ticketmonnaie.TicketMonnaieControle.Impression.TIRER
                ? rest.service.ticketmonnaie.TicketMonnaieControle.nouveauCode() : null;
        List<String> datas = new ArrayList<>();
        datas.add(LIGNE_TICKET_MONNAIE + ": ;" + numero + "; ");
        datas.add(LIGNE_CODE_CONTROLE + ": ;"
                + (code != null ? code : quoi == rest.service.ticketmonnaie.TicketMonnaieControle.Impression.MASQUE
                        ? CODE_MASQUE : CODE_SUR_ORIGINAL)
                + "; ");
        datas.add("Vente: ;" + StringUtils.defaultString(vente.getStrREF()) + "; ");
        datas.add("Espèces reçues: ;" + DateConverter.amountFormat(((Number) t[2]).intValue()) + " F; ");
        datas.add("Monnaie due: ;" + DateConverter.amountFormat(((Number) t[5]).intValue()) + " F; ");
        datas.add(LIGNE_MONNAIE_REMISE + ": ;" + DateConverter.amountFormat(((Number) t[3]).intValue()) + " F; ");
        datas.add("Montant: ;" + ((Number) t[4]).intValue() + "; F CFA");
        datas.add("Nature: ;Monnaie restant due, ce document n'est pas une facture; ");
        TUser caissier = vente.getLgUSERCAISSIERID() != null ? vente.getLgUSERCAISSIERID() : vente.getLgUSERID();
        if (caissier != null) {
            datas.add("Opérateur: ;" + DataStringManager.subStringData(caissier.getStrFIRSTNAME(), 0, 1) + "."
                    + caissier.getStrLASTNAME() + "; ");
        }
        ImpressionServiceImpl imp = nouvelImprimeur();
        imp.setOTImprimante(imprimante);
        imp.setEmplacement(te);
        imp.setOfficine(officine);
        imp.setService(printService);
        imp.setTypeTicket(Constant.ACTION_OTHER);
        brancherModele(imp, ModeleTicket.MOUVEMENT_CAISSE, printService);
        imp.setShowCodeBar(true);
        imp.setOperation(vente.getDtUPDATED());
        imp.setIntBegin(0);
        imp.setTitle(duplicata ? "Ticket monnaie - DUPLICATA" : "Ticket monnaie");
        // le code-barres porte le numero suivi du code ; son fichier a un nom tire au hasard (jamais le code) et
        // disparait apres l'impression
        java.io.File codeBarre = code == null ? null : codeBarreControle(numero, code);
        try {
            imp.buildTicket(datas, Collections.emptyList(), Collections.emptyList(), Collections.emptyList(),
                    Collections.emptyList(), codeBarre == null ? buildLineBarecode(numero) : codeBarre.getPath());
            imp.printTicketVente(1);
        } finally {
            if (codeBarre != null && !codeBarre.delete()) {
                codeBarre.deleteOnExit();
            }
        }
        if (code != null) {
            String sel = rest.service.ticketmonnaie.TicketMonnaieControle.nouveauSel();
            int n = getEntityManager()
                    .createNativeQuery("UPDATE ticket_monnaie SET controle_sel = ?2, controle_empreinte = ?3,"
                            + " controle_echecs = 0, controle_le = CURRENT_TIMESTAMP(3) WHERE id = ?1"
                            + (nouveauCode ? "" : " AND controle_empreinte IS NULL"))
                    .setParameter(1, t[0]).setParameter(2, sel)
                    .setParameter(3, rest.service.ticketmonnaie.TicketMonnaieControle.empreinte(sel, numero, code))
                    .executeUpdate();
            if (n == 0) {
                // deux premieres impressions en meme temps : le code de l'autre impression fait foi
                LOG.log(Level.WARNING, "Ticket monnaie {0} : code de controle deja pose par une autre impression",
                        numero);
                code = null;
            }
        }
        if (!apercu) {
            TUser auteur = null;
            try {
                auteur = sessionHelperService.getCurrentUser();
            } catch (RuntimeException e) {
                // reimpression hors session : l'auteur est le caissier de la vente
            }
            if (auteur == null) {
                auteur = caissier;
            }
            getEntityManager()
                    .createNativeQuery("INSERT INTO ticket_monnaie_impression (id, ticket_id, type, user_id,"
                            + " avec_code) VALUES (?1, ?2, ?3, ?4, ?5)")
                    .setParameter(1, java.util.UUID.randomUUID().toString()).setParameter(2, t[0])
                    .setParameter(3, duplicata ? "DUPLICATA" : "ORIGINAL")
                    .setParameter(4, auteur == null ? "" : auteur.getLgUSERID()).setParameter(5, code != null ? 1 : 0)
                    .executeUpdate();
        }
    }

    /** Code-barres « numero + code » du ticket monnaie, dans un fichier au nom tire au hasard ; texte : le numero. */
    private java.io.File codeBarreControle(String numero, String code) {
        try {
            Barcode128 barcode128 = new Barcode128();
            barcode128.setCode(rest.service.ticketmonnaie.TicketMonnaieControle.scan(numero, code));
            barcode128.setBaseline(10);
            barcode128.setBarHeight(50);
            barcode128.setCodeType(Barcode128.CODE128);
            java.awt.Image img = barcode128.createAwtImage(Color.BLACK, Color.WHITE);
            int largeur = Math.max(100, img.getWidth(null) + 8);
            BufferedImage bi = new BufferedImage(largeur, 70, BufferedImage.BITMASK);
            Graphics2D gd = bi.createGraphics();
            gd.drawImage(img, 4, 2, null);
            gd.setColor(Color.BLACK);
            gd.drawString(numero, 10, 65);
            gd.dispose();
            java.io.File f = new java.io.File(jdom.barecode_file + "tm-" + java.util.UUID.randomUUID() + ".png");
            ImageIO.write(bi, "png", f);
            return f;
        } catch (IOException | RuntimeException ex) {
            LOG.log(Level.WARNING, "Code-barres du ticket monnaie {0} non dessine", numero);
            return null;
        }
    }

    @Override
    public JSONObject reimprimerTicketMonnaie(String numero) throws JSONException {
        return reimprimerTicketMonnaie(numero, false);
    }

    /**
     * Plan du 04/12, point 2 : {@code nouveauCode} (DUPLICATA du menu « Tickets monnaie », apres l'accord d'un
     * responsable) imprime un nouveau code de controle qui remplace l'ancien.
     */
    @Override
    public JSONObject reimprimerTicketMonnaie(String numero, boolean nouveauCode) throws JSONException {
        try {
            List<?> l = getEntityManager()
                    .createNativeQuery("SELECT vente_origine_id FROM ticket_monnaie WHERE numero = ?1")
                    .setParameter(1, numero).getResultList();
            TPreenregistrement v = l.isEmpty() || l.get(0) == null ? null
                    : getEntityManager().find(TPreenregistrement.class, l.get(0).toString());
            if (v == null) {
                return new JSONObject().put("success", false).put("msg", "Ticket monnaie introuvable.");
            }
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente(ChoixImprimante.VENTE);
            }
            imprimerTicketMonnaieDeLaVente(v, printService, findImprimanteByName(printService), findOfficine(),
                    v.getLgUSERID().getLgEMPLACEMENTID(), true, nouveauCode);
            return new JSONObject().put("success", true);
        } catch (PrinterException e) {
            LOG.log(Level.SEVERE, "Reimpression du ticket monnaie", e);
            return new JSONObject().put("success", false).put("msg", "Le ticket n'a pas pu être imprimé.");
        }
    }

    @Override
    public List<rest.service.ticket.TicketDocument> apercuTicketMonnaie(String numero) throws JSONException {
        return apercu(() -> reimprimerTicketMonnaie(numero, true));
    }

    @Override
    public JSONObject imprimerInventaireTicketMonnaie(String inventaireId) throws JSONException {
        try {
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente(ChoixImprimante.VENTE);
            }
            TUser auteur = sessionHelperService.getCurrentUser();
            if (!imprimerInventaire(inventaireId, printService, findImprimanteByName(printService), findOfficine(),
                    auteur == null ? null : auteur.getLgEMPLACEMENTID())) {
                return new JSONObject().put("success", false).put("msg", "Inventaire introuvable.");
            }
            return new JSONObject().put("success", true);
        } catch (PrinterException e) {
            LOG.log(Level.SEVERE, "Impression de l'inventaire des tickets monnaie", e);
            return new JSONObject().put("success", false).put("msg", "L'inventaire n'a pas pu être imprimé.");
        }
    }

    @Override
    public List<rest.service.ticket.TicketDocument> apercuInventaireTicketMonnaie(String inventaireId)
            throws JSONException {
        return apercu(() -> imprimerInventaireTicketMonnaie(inventaireId));
    }

    /** Libelles de l'inventaire imprime (lot 5b), relus par les tests de rapprochement. */
    static final String LIGNE_INVENTAIRE_ENCOURS = "Encours";
    static final String LIGNE_INVENTAIRE_NOMBRE = "Tickets en cours";

    /**
     * Inventaire valide des tickets monnaie : en-tete, decomposition depuis l'inventaire precedent, une ligne par
     * ticket (numero et solde), nombre d'alertes. Ne lit que les tables de l'inventaire fige : la reimpression est
     * identique, meme apres de nouveaux mouvements.
     */
    private boolean imprimerInventaire(String inventaireId, PrintService printService, TImprimante imprimante,
            TOfficine officine, TEmplacement te) throws PrinterException {
        @SuppressWarnings("unchecked")
        List<Object[]> l = getEntityManager().createNativeQuery("SELECT DATE_FORMAT(i.jour, '%d/%m/%Y'),"
                + " DATE_FORMAT(i.arrete_le, '%d/%m/%Y %H:%i'), i.nombre, i.encours, i.encours_precedent, i.creations,"
                + " i.utilisations, i.remboursements, i.corrections, i.annulations, i.alertes,"
                + " CONCAT(LEFT(u.str_FIRST_NAME, 1), '.', u.str_LAST_NAME), i.created_at"
                + " FROM ticket_monnaie_inventaire i LEFT JOIN t_user u ON u.lg_USER_ID = i.controleur_id"
                + " WHERE i.id = ?1").setParameter(1, inventaireId).getResultList();
        if (l.isEmpty()) {
            return false;
        }
        Object[] r = l.get(0);
        java.util.function.Function<Object, String> f = v -> DateConverter.amountFormat(((Number) v).intValue()) + " F";
        List<String> datas = new ArrayList<>();
        datas.add("Inventaire au: ;" + r[0] + "; ");
        datas.add("Arrêté à: ;" + r[1] + "; ");
        if (r[11] != null) {
            datas.add("Contrôleur: ;" + r[11] + "; ");
        }
        datas.add("Encours précédent: ;" + f.apply(r[4]) + "; ");
        datas.add("Créés: ;+" + f.apply(r[5]) + "; ");
        datas.add("Utilisés: ;-" + f.apply(r[6]) + "; ");
        datas.add("Remboursés: ;-" + f.apply(r[7]) + "; ");
        datas.add("Corrections: ;" + (((Number) r[8]).longValue() < 0 ? "" : "+") + f.apply(r[8]) + "; ");
        datas.add("Annulations: ;-" + f.apply(r[9]) + "; ");
        datas.add(LIGNE_INVENTAIRE_ENCOURS + ": ;" + f.apply(r[3]) + "; ");
        datas.add(LIGNE_INVENTAIRE_NOMBRE + ": ;" + ((Number) r[2]).intValue() + "; ");
        @SuppressWarnings("unchecked")
        List<Object[]> lignes = getEntityManager()
                .createNativeQuery("SELECT numero, solde, alertes"
                        + " FROM ticket_monnaie_inventaire_ligne WHERE inventaire_id = ?1 ORDER BY rang")
                .setParameter(1, inventaireId).getResultList();
        for (Object[] x : lignes) {
            datas.add(x[0] + (x[2] == null ? "" : " (!)") + ": ;" + f.apply(x[1]) + "; ");
        }
        int alertes = r[10] == null ? 0 : new org.json.JSONArray(r[10].toString()).length();
        datas.add("Alertes: ;" + alertes + "; ");
        ImpressionServiceImpl imp = nouvelImprimeur();
        imp.setOTImprimante(imprimante);
        imp.setEmplacement(te);
        imp.setOfficine(officine);
        imp.setService(printService);
        imp.setTypeTicket(Constant.ACTION_OTHER);
        brancherModele(imp, ModeleTicket.MOUVEMENT_CAISSE, printService);
        imp.setShowCodeBar(false);
        imp.setOperation(r[12] instanceof Date ? (Date) r[12] : new Date());
        imp.setIntBegin(0);
        imp.setTitle("Inventaire tickets monnaie");
        imp.buildTicket(datas, Collections.emptyList(), Collections.emptyList(), Collections.emptyList(),
                Collections.emptyList(), null);
        imp.printTicketVente(1);
        return true;
    }

    /** Libelles du justificatif de remboursement (lot 4), relus par les tests de rapprochement. */
    static final String LIGNE_REMBOURSE = "Remboursé";
    static final String LIGNE_NOUVEAU_SOLDE = "Nouveau solde";

    @Override
    public JSONObject imprimerRemboursementTicketMonnaie(String mouvementId) throws JSONException {
        try {
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente(ChoixImprimante.VENTE);
            }
            TUser auteur = sessionHelperService.getCurrentUser();
            TEmplacement te = auteur == null ? null : auteur.getLgEMPLACEMENTID();
            if (!imprimerRemboursement(mouvementId, printService, findImprimanteByName(printService), findOfficine(),
                    te, auteur)) {
                return new JSONObject().put("success", false).put("msg", "Remboursement introuvable.");
            }
            return new JSONObject().put("success", true);
        } catch (PrinterException e) {
            LOG.log(Level.SEVERE, "Impression du remboursement de ticket monnaie", e);
            return new JSONObject().put("success", false).put("msg", "Le justificatif n'a pas pu être imprimé.");
        }
    }

    @Override
    public List<rest.service.ticket.TicketDocument> apercuRemboursementTicketMonnaie(String mouvementId)
            throws JSONException {
        return apercu(() -> imprimerRemboursementTicketMonnaie(mouvementId));
    }

    /**
     * Justificatif d'un remboursement de ticket monnaie : ancien et nouveau solde, remis au client. Premiere impression
     * « ORIGINAL », puis « DUPLICATA » ; chaque impression reelle est tracee avec le mouvement, jamais l'apercu.
     */
    private boolean imprimerRemboursement(String mouvementId, PrintService printService, TImprimante imprimante,
            TOfficine officine, TEmplacement te, TUser auteur) throws PrinterException {
        @SuppressWarnings("unchecked")
        List<Object[]> l = getEntityManager().createNativeQuery("SELECT t.id, t.numero, t.montant_initial,"
                + " m.solde_avant, m.montant, m.solde_apres, p.str_REF, m.created_at,"
                + " CONCAT(LEFT(u.str_FIRST_NAME, 1), '.', u.str_LAST_NAME),"
                + " CONCAT(LEFT(a.str_FIRST_NAME, 1), '.', a.str_LAST_NAME)"
                + " FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id"
                + " LEFT JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = t.vente_origine_id"
                + " LEFT JOIN t_user u ON u.lg_USER_ID = m.user_id LEFT JOIN t_user a ON a.lg_USER_ID = m.approbateur_id"
                + " WHERE m.id = ?1 AND m.type = 'REMBOURSEMENT'").setParameter(1, mouvementId).getResultList();
        if (l.isEmpty()) {
            return false;
        }
        Object[] r = l.get(0);
        String numero = String.valueOf(r[1]);
        boolean apercu = APERCU.get() != null;
        Number deja = (Number) getEntityManager()
                .createNativeQuery("SELECT COUNT(*) FROM ticket_monnaie_impression WHERE mouvement_id = ?1")
                .setParameter(1, mouvementId).getSingleResult();
        boolean duplicata = deja.longValue() > 0;
        List<String> datas = new ArrayList<>();
        datas.add(LIGNE_TICKET_MONNAIE + ": ;" + numero + "; ");
        if (r[6] != null) {
            datas.add("Vente d'origine: ;" + r[6] + "; ");
        }
        datas.add("Initial du ticket: ;" + DateConverter.amountFormat(((Number) r[2]).intValue()) + " F; ");
        datas.add("Solde avant: ;" + DateConverter.amountFormat(((Number) r[3]).intValue()) + " F; ");
        datas.add(LIGNE_REMBOURSE + ": ;" + DateConverter.amountFormat(((Number) r[4]).intValue()) + " F; ");
        datas.add(LIGNE_NOUVEAU_SOLDE + ": ;" + DateConverter.amountFormat(((Number) r[5]).intValue()) + " F; ");
        datas.add("Mode: ;Espèces; ");
        datas.add("Montant: ;" + ((Number) r[4]).intValue() + "; F CFA");
        if (r[8] != null) {
            datas.add("Opérateur: ;" + r[8] + "; ");
        }
        if (r[9] != null) {
            datas.add("Approuvé par: ;" + r[9] + "; ");
        }
        ImpressionServiceImpl imp = nouvelImprimeur();
        imp.setOTImprimante(imprimante);
        imp.setEmplacement(te);
        imp.setOfficine(officine);
        imp.setService(printService);
        imp.setTypeTicket(Constant.ACTION_OTHER);
        brancherModele(imp, ModeleTicket.MOUVEMENT_CAISSE, printService);
        imp.setShowCodeBar(true);
        imp.setOperation(r[7] instanceof Date ? (Date) r[7] : new Date());
        imp.setIntBegin(0);
        imp.setTitle(duplicata ? "Remboursement ticket monnaie - DUPLICATA" : "Remboursement ticket monnaie");
        imp.buildTicket(datas, Collections.emptyList(), Collections.emptyList(), Collections.emptyList(),
                Collections.emptyList(), buildLineBarecode(numero));
        imp.printTicketVente(1);
        if (!apercu) {
            getEntityManager()
                    .createNativeQuery("INSERT INTO ticket_monnaie_impression (id, ticket_id, mouvement_id, type,"
                            + " user_id) VALUES (?1, ?2, ?3, ?4, ?5)")
                    .setParameter(1, java.util.UUID.randomUUID().toString()).setParameter(2, r[0])
                    .setParameter(3, mouvementId).setParameter(4, duplicata ? "DUPLICATA" : "ORIGINAL")
                    .setParameter(5, auteur == null ? "" : auteur.getLgUSERID()).executeUpdate();
        }
        return true;
    }

    private ImpressionServiceImpl nouvelImprimeur() {
        ImpressionServiceImpl imprimeur = new ImpressionServiceImpl();
        imprimeur.setTaillleNomOfficine(tailleNomOfficine());
        List<rest.service.ticket.TicketDocument> apercu = APERCU.get();
        if (apercu != null) {
            imprimeur.setApercu(apercu::add);
        }
        return imprimeur;
    }

    /**
     * Plan du 29/11, point 9 : reedition depuis « Ventes terminees » d'une vente assurance liee a une vente comptant :
     * son ticket seul, sans le ticket client combine.
     */
    private static final ThreadLocal<Boolean> SANS_COMBINE = new ThreadLocal<>();

    /** Documents captures par {@link #apercuTicketVo(String)} pendant l'appel en cours ; null en impression normale. */
    private static final ThreadLocal<List<rest.service.ticket.TicketDocument>> APERCU = new ThreadLocal<>();
    /**
     * Pointage des bons (15/11) : detail prix de reference / taux / part sous chaque ligne, quel que soit le parametre.
     */
    private static final ThreadLocal<Boolean> DETAIL_LIGNES = new ThreadLocal<>();

    /**
     * Apercu du 05/11 (tests de rapprochement ecran / ticket / base) : le ticket de reimpression de la vente, construit
     * par le meme chemin que {@link #lunchPrinterForTicketVo(String)}, sans rien envoyer a l'imprimante. Vide si le
     * ticket est encore l'ancien modele.
     */
    @Override
    public List<rest.service.ticket.TicketDocument> apercuTicketVo(String id) throws JSONException {
        return apercu(() -> lunchPrinterForTicketVo(id));
    }

    @Override
    public List<rest.service.ticket.TicketDocument> apercuTicketVoDetaille(String id) throws JSONException {
        DETAIL_LIGNES.set(Boolean.TRUE);
        try {
            return apercuTicketVo(id);
        } finally {
            DETAIL_LIGNES.remove();
        }
    }

    @Override
    public List<rest.service.ticket.TicketDocument> apercuTicketVoCloture(ClotureVenteParams clotureVenteParams)
            throws JSONException {
        return apercu(() -> lunchPrinterForTicketVo(clotureVenteParams));
    }

    @Override
    public List<rest.service.ticket.TicketDocument> apercuTicketVnoCloture(ClotureVenteParams clotureVenteParams)
            throws JSONException {
        return apercu(() -> lunchPrinterForTicket(clotureVenteParams));
    }

    @Override
    public List<rest.service.ticket.TicketDocument> apercuTicketVno(String id) throws JSONException {
        return apercu(() -> lunchPrinterForTicket(id));
    }

    /** Vente de la meme operation, liee dans les deux sens (vente assurance et vente comptant), ou null. */
    private TPreenregistrement venteLieeReciproque(TPreenregistrement v) {
        if (v == null || StringUtils.isBlank(v.getLgVENTELIEEID())) {
            return null;
        }
        TPreenregistrement l = getEntityManager().find(TPreenregistrement.class, v.getLgVENTELIEEID());
        return l != null && v.getLgPREENREGISTREMENTID().equals(l.getLgVENTELIEEID()) ? l : null;
    }

    /**
     * Plan du 29/11, point 9 : reedition depuis « Ventes terminees ». Vente assurance liee a une vente comptant : son
     * ticket seul. Vente comptant liee : le ticket client combine de l'operation, seul. Vente sans vente liee : la
     * reimpression habituelle, inchangee.
     */
    /** Plan du 29/11, point 9 : ce que sort la reedition de « Ventes terminees ». */
    enum Reedition {
        /** vente comptant seule : son ticket, comme avant */
        TICKET_COMPTANT,
        /** vente assurance seule : ses tickets, comme avant */
        TICKET_ASSURANCE,
        /** vente assurance liee : ses tickets, sans le ticket client combine */
        TICKET_ASSURANCE_SANS_COMBINE,
        /** vente comptant liee : le ticket client combine de l'operation, seul */
        COMBINE_SEUL
    }

    static Reedition choixReedition(boolean comptant, boolean lieeReciproque) {
        if (!lieeReciproque) {
            return comptant ? Reedition.TICKET_COMPTANT : Reedition.TICKET_ASSURANCE;
        }
        return comptant ? Reedition.COMBINE_SEUL : Reedition.TICKET_ASSURANCE_SANS_COMBINE;
    }

    @Override
    public JSONObject reeditionVentesTerminees(String id) throws JSONException {
        TPreenregistrement v = getEntityManager().find(TPreenregistrement.class, id);
        boolean comptant = v != null && v.getLgTYPEVENTEID() != null
                && Constant.VENTE_COMPTANT_ID.equals(v.getLgTYPEVENTEID().getLgTYPEVENTEID());
        TPreenregistrement liee = venteLieeReciproque(v);
        Reedition choix = choixReedition(comptant, liee != null);
        if (choix == Reedition.TICKET_COMPTANT) {
            return lunchPrinterForTicket(id);
        }
        if (choix == Reedition.TICKET_ASSURANCE) {
            return lunchPrinterForTicketVo(id);
        }
        if (choix == Reedition.COMBINE_SEUL) {
            if (findByPkey(liee.getLgPREENREGISTREMENTID()) == null || findByPkey(id) == null) {
                return refusVenteSansMouvement(v);
            }
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente();
            }
            boolean sorti = imprimerTicketCombine(liee, printService, findImprimanteByName(printService),
                    findOfficine(), liee.getLgUSERID().getLgEMPLACEMENTID());
            return sorti ? new JSONObject().put("success", true) : new JSONObject().put("success", false).put("msg",
                    "Le ticket combiné de cette vente n'a pas pu être imprimé.");
        }
        SANS_COMBINE.set(Boolean.TRUE);
        try {
            return lunchPrinterForTicketVo(id);
        } finally {
            SANS_COMBINE.remove();
        }
    }

    @Override
    public List<rest.service.ticket.TicketDocument> apercuReeditionVentesTerminees(String id) throws JSONException {
        return apercu(() -> reeditionVentesTerminees(id));
    }

    /** Demande 63 : largeur du papier de l'appareil pendant {@link #documentsTicket} ; null sinon. */
    private static final ThreadLocal<Integer> PAPIER_IMAGE = new ThreadLocal<>();

    @Override
    public List<rest.service.ticket.TicketDocument> documentsTicket(String type, String id, int papierMm)
            throws JSONException {
        Reimpression r;
        if ("vno".equals(type)) {
            r = () -> lunchPrinterForTicket(id);
        } else if ("vo".equals(type)) {
            r = () -> lunchPrinterForTicketVo(id);
        } else if ("prevente".equals(type)) {
            r = () -> imprimerTicketPrevente(id);
        } else if ("modifiee".equals(type)) {
            r = () -> imprimerTicketVenteModifiee(id);
        } else if ("reedition".equals(type)) {
            /* plan du 08/12, point 7 : l'apercu de « Ventes terminees » montre le ticket que l'icone reimprime */
            r = () -> reeditionVentesTerminees(id);
        } else if ("depot".equals(type)) {
            r = () -> lunchPrinterForTicketDepot(id);
        } else if ("avoir".equals(type)) {
            r = () -> imprimerTicketAvoirValide(id);
        } else {
            return new ArrayList<>();
        }
        PAPIER_IMAGE.set(rest.service.ticket.ModeleTicketService.largeurValide(papierMm));
        try {
            return apercu(r);
        } finally {
            PAPIER_IMAGE.remove();
        }
    }

    /** Plan du 08/12, point 7 : largeur du rouleau de l'imprimante du poste (80 mm si aucune). */
    @Override
    public int largeurPapierPoste() {
        try {
            PrintService ps = findPrintService();
            return modeleTicketService.largeurImprimante(ps != null ? ps.getName() : null);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Largeur du papier du poste : 80 mm par défaut", e);
            return 80;
        }
    }

    @Override
    public rest.service.ticket.ReglagesTicket reglagesImage(ModeleTicket modele, int papierMm) {
        rest.service.ticket.ReglagesTicket r = modeleTicketService.reglages(modele, papierMm);
        if (!r.nouveau()) {
            // l'image n'existe qu'au nouveau modele : une officine restee a l'ancien garde ses autres reglages
            r = rest.service.ticket.ReglagesTicket.depuis(modele,
                    r.json().put("modele", rest.service.ticket.ReglagesTicket.NOUVEAU));
        }
        return r;
    }

    /** Plan du 10/11, point 1 : recu de reglement d'un differe, construit sans impression (rapprochement). */
    @Override
    public List<rest.service.ticket.TicketDocument> apercuTicketReglementDiffere(String idDossier)
            throws JSONException {
        return apercu(() -> ticketReglementDiffere(idDossier));
    }

    private interface Reimpression {
        JSONObject lancer() throws JSONException;
    }

    private List<rest.service.ticket.TicketDocument> apercu(Reimpression reimpression) throws JSONException {
        List<rest.service.ticket.TicketDocument> docs = new ArrayList<>();
        APERCU.set(docs);
        try {
            JSONObject r = reimpression.lancer();
            if (docs.isEmpty() && r != null && r.has("msg")) {
                throw new IllegalStateException(r.optString("msg"));
            }
            return docs;
        } finally {
            APERCU.remove();
        }
    }

    @Override
    public List<rest.service.ticket.TicketDocument> apercuTicketVenteModifiee(String id) throws JSONException {
        return apercu(() -> imprimerTicketVenteModifiee(id));
    }

    /**
     * Plan du 19/11, point 8 : ticket de la vente modifiee. La vente est une copie (copy) dont la vente d'origine est
     * lgPARENTID ; les deux ventes, leurs organismes, ce que le client avait paye (mouvement de la vente d'origine) et
     * le reglement de la validation (mouvement de la vente modifiee) sont lus tels qu'enregistres. Imprime avec le
     * dessin du recu combine (deux ventes sur un papier).
     */
    @Override
    public JSONObject imprimerTicketVenteModifiee(String id) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement modifiee = id == null ? null : getEntityManager().find(TPreenregistrement.class, id);
            TPreenregistrement origine = modifiee == null || !Boolean.TRUE.equals(modifiee.getCopy())
                    || StringUtils.isBlank(modifiee.getLgPARENTID()) ? null
                            : getEntityManager().find(TPreenregistrement.class, modifiee.getLgPARENTID());
            if (origine == null) {
                return json.put("success", false).put("msg", "Cette vente n'est pas une vente modifiée.");
            }
            MvtTransaction mvtModifiee = findByPkey(modifiee.getLgPREENREGISTREMENTID());
            MvtTransaction mvtOrigine = findByPkey(origine.getLgPREENREGISTREMENTID());
            if (mvtModifiee == null) {
                return refusVenteSansMouvement(modifiee);
            }
            boolean voirNumTicket = voirNumeroTicket();
            rest.service.ticket.TicketVenteModifiee.Entree e = new rest.service.ticket.TicketVenteModifiee.Entree();
            e.origine = venteDuTicketModifie(origine, voirNumTicket);
            e.modifiee = venteDuTicketModifie(modifiee, voirNumTicket);
            e.payeOrigine = mvtOrigine == null || mvtOrigine.getMontantPaye() == null ? 0
                    : Math.abs(mvtOrigine.getMontantPaye());
            TClient c = modifiee.getClient();
            TAyantDroit ad = modifiee.getAyantDroit();
            e.assure = ad != null ? ad.getStrFIRSTNAME() + " " + ad.getStrLASTNAME()
                    : (c != null ? c.getStrFIRSTNAME() + " " + c.getStrLASTNAME() : "");
            e.modeReglement = mvtModifiee.getReglement() != null ? mvtModifiee.getReglement().getStrNAME() : "";
            e.verse = Math.abs(mvtModifiee.getMontantVerse() == null ? 0 : mvtModifiee.getMontantVerse());
            e.monnaie = Math.max(0,
                    e.verse - Math.abs(mvtModifiee.getMontantPaye() == null ? 0 : mvtModifiee.getMontantPaye()));
            TicketCombine.Sortie sortie = rest.service.ticket.TicketVenteModifiee.construire(e);

            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente();
            }
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(findImprimanteByName(printService));
            imp.setOfficine(findOfficine());
            imp.setService(printService);
            imp.setTypeTicket(Constant.ACTION_VENTE);
            brancherModele(imp, ModeleTicket.VENTE_MIXTE, printService);
            imp.setReferencePied(modifiee.getStrREFTICKET());
            imp.setArticlesTicket(sortie.articles);
            imp.setSectionsTicket(sortie.sections);
            imp.setShowCodeBar(true);
            imp.setEmplacement(modifiee.getLgUSERID().getLgEMPLACEMENTID());
            imp.setOperation(modifiee.getDtUPDATED());
            imp.setIntBegin(0);
            imp.setTitle(sortie.titre);
            imp.buildTicket(sortie.datas, generateDataSeller(modifiee), sortie.infoTiersPayants, sortie.subtotal,
                    Collections.emptyList(), buildLineBarecode(modifiee.getStrREFTICKET()));
            imp.printTicketVente(1);
            json.put("success", true);
        } catch (PrinterException | RuntimeException ex) {
            journaliserEchec(null, ex);
            json.put("success", false).put("msg", messageEchecImpression(ex)).put("sansImprimante",
                    printServiceInconnu(ex));
        }
        return json;
    }

    /** Une vente du ticket de vente modifiee : lignes, organismes (part nulle masquee), total, remise, part client. */
    private rest.service.ticket.TicketVenteModifiee.Vente venteDuTicketModifie(TPreenregistrement v,
            boolean voirNumTicket) {
        rest.service.ticket.TicketVenteModifiee.Vente r = new rest.service.ticket.TicketVenteModifiee.Vente();
        r.ref = voirNumTicket ? v.getStrREF() : v.getStrREFTICKET();
        r.date = v.getDtUPDATED() == null ? ""
                : new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(v.getDtUPDATED());
        r.articles = articlesTicketPositifs(v);
        List<String[]> tps = new ArrayList<>();
        List<TPreenregistrementCompteClientTiersPayent> organismes = listeVenteTiersPayantsByIdVente(
                v.getLgPREENREGISTREMENTID());
        for (TPreenregistrementCompteClientTiersPayent t : organismes) {
            if (CreditLigne.masquerPartNulle(t.getIntPRICE() == null ? 0 : t.getIntPRICE(), organismes.size())) {
                continue;
            }
            tps.add(new String[] { t.getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID().getStrNAME(),
                    String.valueOf(t.getIntPERCENT() == null ? 0 : t.getIntPERCENT()),
                    String.valueOf(Math.abs(t.getIntPRICE() == null ? 0 : t.getIntPRICE())) });
        }
        r.tiersPayants = tps;
        r.total = Math.abs(v.getIntPRICE() == null ? 0 : v.getIntPRICE());
        r.remise = Math.abs(v.getIntPRICEREMISE() == null ? 0 : v.getIntPRICEREMISE());
        int partClient = "VO".equals(v.getStrTYPEVENTE())
                ? Math.abs(v.getIntCUSTPART() == null ? 0 : v.getIntCUSTPART()) : r.total - r.remise;
        r.partClient = DateConverter.arrondiModuloOfNumber(Math.max(0, partClient), 5);
        return r;
    }

    /**
     * Lignes d'une vente pour le ticket de vente modifiee : quantites et montants tels que vendus (jamais inverses).
     */
    private List<ConversionTicket.Article> articlesTicketPositifs(TPreenregistrement v) {
        List<ConversionTicket.Article> res = new ArrayList<>();
        for (ConversionTicket.Article a : articlesTicket(v)) {
            res.add(new ConversionTicket.Article(a.designation, Math.abs(a.quantite), a.prixUnitaire,
                    Math.abs(a.montant), a.lot, a.credits));
        }
        return res;
    }

    @Override
    public List<rest.service.ticket.TicketDocument> apercuTicketCombine(String voId) {
        List<rest.service.ticket.TicketDocument> docs = new ArrayList<>();
        APERCU.set(docs);
        try {
            TPreenregistrement vo = getEntityManager().find(TPreenregistrement.class, voId);
            if (vo == null) {
                throw new IllegalStateException("Vente introuvable");
            }
            PrintService printService = findPrintService();
            imprimerTicketCombine(vo, printService, findImprimanteByName(printService), findOfficine(),
                    vo.getLgUSERID().getLgEMPLACEMENTID());
            return docs;
        } finally {
            APERCU.remove();
        }
    }

    /**
     * Nouveau modele de ticket (demande du 02/11) : largeur du papier de l'imprimante et reglages du ticket, lus dans
     * le menu « Modeles de ticket ». Une erreur laisse l'ancien ticket : l'impression ne doit jamais en dependre.
     */
    private void brancherModele(ImpressionServiceImpl imp, ModeleTicket ticket, PrintService printService) {
        try {
            Integer image = PAPIER_IMAGE.get();
            if (image != null) {
                // demande 63 : le ticket a la largeur de l'appareil, pas a celle de l'imprimante du serveur
                imp.modeleNouveau(ticket, image, reglagesImage(ticket, image));
                return;
            }
            int mm = modeleTicketService.largeurImprimante(printService != null ? printService.getName() : null);
            imp.modeleNouveau(ticket, mm, modeleTicketService.reglages(ticket, mm));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Modèle de ticket : ancien ticket", e);
        }
    }

    /** Ticket de vente : modele selon la vente, lignes completes (designation entiere, lot) et code du ticket. */
    private void brancherVente(ImpressionServiceImpl imp, TPreenregistrement op, PrintService printService) {
        try {
            brancherModele(imp, modeleVente(op), printService);
            imp.setReferencePied(op.getStrREFTICKET());
            imp.setArticlesTicket(articlesTicket(op));
            imp.setEncoursCarnet(encoursCarnet(op));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Modèle de ticket : ancien ticket", e);
            imp.modeleNouveau(null, 80, null);
        }
    }

    static ModeleTicket modeleVente(TPreenregistrement op) {
        if (op.getLgNATUREVENTEID() != null
                && Constant.KEY_NATURE_VENTE_DEPOT.equalsIgnoreCase(op.getLgNATUREVENTEID().getLgNATUREVENTEID())) {
            return ModeleTicket.VENTE_DEPOT;
        }
        if (op.getLgTYPEVENTEID() != null
                && Constant.VENTE_AVEC_CARNET.equals(op.getLgTYPEVENTEID().getLgTYPEVENTEID())) {
            return ModeleTicket.VENTE_CARNET;
        }
        return "VO".equals(op.getStrTYPEVENTE()) ? ModeleTicket.VENTE_ASSURANCE : ModeleTicket.VENTE;
    }

    /** Plan du 27/12, point 6 : produit que la pharmacie doit encore au client ; null si tout a ete servi. */
    static String mentionAvoir(TPreenregistrementDetail d) {
        int avoir = d.getIntAVOIR() == null ? 0 : d.getIntAVOIR();
        return avoir <= 0 ? null : "EN AVOIR : " + avoir + " sur " + d.getIntQUANTITY();
    }

    /** Lignes de la vente dans l'ordre de l'ancien ticket, designation entiere ; quantites inversees si annulee. */
    private List<ConversionTicket.Article> articlesTicket(TPreenregistrement op) {
        int signe = op.getIntPRICE() != null && op.getIntPRICE() < 0 ? -1 : 1;
        List<TPreenregistrementDetail> lignes = listeVenteByIdVente(op.getLgPREENREGISTREMENTID());
        lignes.sort(Comparator.comparing(TPreenregistrementDetail::getDtCREATED));
        Map<String, List<String>> credits = signe < 0 ? Collections.emptyMap() : creditsParLigne(op, lignes);
        List<ConversionTicket.Article> res = new ArrayList<>();
        for (TPreenregistrementDetail d : lignes) {
            int q = d.getIntQUANTITY() == null ? 0 : d.getIntQUANTITY();
            List<String> lots = TPreenregistrementDetail.lotsASortir(d.getStrLOTSSCANNES(), Math.abs(q));
            String lot = lots.isEmpty() ? "" : (lots.size() > 1 ? "Lots " : "Lot ") + String.join(", ", lots);
            List<String> mentions = new ArrayList<>();
            // audit 05 PR-01 : le nouveau modele ne lit pas les lignes de l'ancien ticket ; la mention PROMOTION (et
            // les unites offertes) y etait perdue
            if (signe > 0 && d.getPromotionProduitId() != null) {
                // plan du 06/11, point 3.2 : « PROMOTION 5+1 OFFERT(S) », d'apres la promotion gardee sur la ligne
                mentions.add(d.mentionPromotion());
            }
            String avoir = signe > 0 ? mentionAvoir(d) : null;
            if (avoir != null) {
                mentions.add(avoir);
            }
            mentions.addAll(credits.getOrDefault(d.getLgPREENREGISTREMENTDETAILID(), Collections.emptyList()));
            res.add(new ConversionTicket.Article(d.getLgFAMILLEID().getStrDESCRIPTION().toUpperCase(), signe * q,
                    d.getIntPRICEUNITAIR() == null ? 0 : d.getIntPRICEUNITAIR(),
                    signe * (d.getIntPRICE() == null ? 0 : d.getIntPRICE()), lot, mentions));
        }
        return res;
    }

    /**
     * Cas 1 du 03/11/2026 (Q1.9) : « Taux <taux> % : part » par ligne et par tiers-payant, sur les tickets de vente
     * assurance seulement et seulement si KEY_LIGNE_COMPTANT_VO vaut 1. Parametre a 0 : table vide, ticket inchange.
     * Jamais bloquant pour l'impression.
     */
    private Map<String, List<String>> creditsParLigne(TPreenregistrement op, List<TPreenregistrementDetail> lignes) {
        try {
            if (op == null || lignes == null || lignes.isEmpty() || modeleVente(op) != ModeleTicket.VENTE_ASSURANCE
                    || !(Boolean.TRUE.equals(DETAIL_LIGNES.get())
                            || rest.service.vente.LigneComptant.actif(getEntityManager()))) {
                return Collections.emptyMap();
            }
            List<TPreenregistrementCompteClientTiersPayent> tps = listeVenteTiersPayantsByIdVente(
                    op.getLgPREENREGISTREMENTID());
            if (tps == null || tps.isEmpty()) {
                return Collections.emptyMap();
            }
            List<Integer> bases = new ArrayList<>();
            for (TPreenregistrementDetail d : lignes) {
                Integer base = d.getCalculationBasePrice();
                // le prix de reference est unitaire : la base de la ligne le multiplie par la quantite
                int q = d.getIntQUANTITY() == null ? 0 : Math.abs(d.getIntQUANTITY());
                bases.add(base != null && base > 0 ? base * q : (d.getIntPRICE() == null ? 0 : d.getIntPRICE()));
            }
            Map<String, List<String>> res = new HashMap<>();
            boolean nommer = tps.size() > 1;
            List<Integer> tauxReels = new ArrayList<>();
            for (TPreenregistrementCompteClientTiersPayent tp : tps) {
                tauxReels.add(tp.getIntPERCENT() == null ? 0 : tp.getIntPERCENT());
            }
            // ticket du 05/11 : le taux modifie sur une ligne (taux_produit) remplace celui de l'organisme ;
            // lot Q2.5 : la base propre de l'organisme sur la ligne (taux_produit.base_ligne x quantite) remplace
            // la base de la ligne
            Map<String, dal.Rate> tauxLignes = tauxDesLignes(lignes);
            List<List<Integer>> tauxParTp = new ArrayList<>();
            List<List<Integer>> basesParTp = new ArrayList<>();
            List<List<Integer>> basesUnitairesParTp = new ArrayList<>();
            // plan du 06/11, point 5.2 : taux saisis sur la ligne (null si aucun), par organisme
            List<List<Integer>> tauxSaisisParTp = new ArrayList<>();
            for (int t = 0; t < tps.size(); t++) {
                String compte = tps.get(t).getLgCOMPTECLIENTTIERSPAYANTID() == null ? ""
                        : tps.get(t).getLgCOMPTECLIENTTIERSPAYANTID().getLgCOMPTECLIENTTIERSPAYANTID();
                List<Integer> col = new ArrayList<>();
                List<Integer> basesCol = new ArrayList<>();
                List<Integer> unitaires = new ArrayList<>();
                List<Integer> saisis = new ArrayList<>();
                for (int i = 0; i < lignes.size(); i++) {
                    TPreenregistrementDetail d = lignes.get(i);
                    dal.Rate r = tauxLignes.get(d.getLgPREENREGISTREMENTDETAILID() + "|" + compte);
                    col.add(r == null ? tauxReels.get(t) : Math.round(r.getTaux() * 100));
                    saisis.add(r == null ? null : Math.round(r.getTaux() * 100));
                    int q = d.getIntQUANTITY() == null ? 0 : Math.abs(d.getIntQUANTITY());
                    boolean propre = r != null && r.getBaseLigne() != null && r.getBaseLigne() > 0;
                    basesCol.add(propre ? r.getBaseLigne() * q : bases.get(i));
                    unitaires.add(propre ? r.getBaseLigne() : null);
                }
                tauxParTp.add(col);
                basesParTp.add(basesCol);
                basesUnitairesParTp.add(unitaires);
                tauxSaisisParTp.add(saisis);
            }
            // retour du 05/11 : avec un prix de reference, la ligne montre la reference (« P.REF 6 000 ») ; lot Q2.5 :
            // si les organismes n'ont pas la meme base sur la ligne, chacun imprime la sienne sur sa ligne de credit
            List<Boolean> prefParOrganisme = new ArrayList<>();
            List<Integer> prefDeLaLigne = new ArrayList<>();
            List<Boolean> afficher = new ArrayList<>();
            for (int i = 0; i < lignes.size(); i++) {
                TPreenregistrementDetail d = lignes.get(i);
                List<Integer> unitaires = new ArrayList<>();
                for (List<Integer> u : basesUnitairesParTp) {
                    unitaires.add(u.get(i));
                }
                List<Integer> saisis = new ArrayList<>();
                for (List<Integer> sx : tauxSaisisParTp) {
                    saisis.add(sx.get(i));
                }
                // plan du 06/11, point 5.2 : rien sous le produit quand la ligne suit le taux de l'assurance
                afficher.add(CreditLigne.afficherLigne(d.getCalculationBasePrice(), d.getIntPRICEUNITAIR(), saisis,
                        tauxReels, unitaires));
                boolean parOrganisme = nommer && CreditLigne.basesDifferentes(unitaires);
                prefParOrganisme.add(parOrganisme);
                // retour du 06/11 : plus de ligne « P.REF » a part, le prix de reference va sur la ligne de credit
                // (« P[2 235] * T[70%] : 1 565 »)
                prefDeLaLigne.add(parOrganisme
                        || CreditLigne.prixReference(d.getCalculationBasePrice(), d.getIntPRICEUNITAIR()).isEmpty()
                                ? null : d.getCalculationBasePrice());
            }
            // retour du 11/11 (ticket 2226656188) : des qu'une ligne imprime son detail, toutes les lignes prises en
            // charge impriment le leur (le taux d'une ligne qui suit l'assurance n'etait ecrit nulle part)
            List<Boolean> auComptant = new ArrayList<>();
            for (TPreenregistrementDetail d : lignes) {
                auComptant.add(d.isComptant());
            }
            afficher = CreditLigne.afficherLignes(afficher, auComptant);
            // retour du 05/11 : le total des taux affiches ne depasse jamais 100 %, ligne par ligne ; retour du
            // 10/11 : dans l'ordre de passage de la ligne (l'organisme qui passe en premier garde son taux)
            List<List<Integer>> affichesParLigne = new ArrayList<>();
            for (int i = 0; i < lignes.size(); i++) {
                List<Integer> ordre = rest.service.vente.PriseEnChargeTotale.ordreDePassage(tps,
                        lignes.get(i).getTpPremierId());
                List<Integer> taux = new ArrayList<>();
                for (Integer t : ordre) {
                    taux.add(tauxParTp.get(t).get(i));
                }
                List<Integer> dansLOrdre = CreditLigne.tauxAffiches(taux);
                List<Integer> parOrganisme = new ArrayList<>(taux);
                for (int k = 0; k < ordre.size(); k++) {
                    parOrganisme.set(ordre.get(k), dansLOrdre.get(k));
                }
                affichesParLigne.add(parOrganisme);
            }
            // retours du 10/11 : part de chaque organisme sur chaque ligne bornee a ce qui reste de la ligne, dans
            // l'ordre de passage (celui du moteur), et organisme a part nulle non imprime sous la ligne
            List<Integer> totaux = new ArrayList<>();
            for (TPreenregistrementCompteClientTiersPayent tp : tps) {
                totaux.add(tp.getIntPRICE() == null ? 0 : tp.getIntPRICE());
            }
            List<Integer> plafondsLigne = new ArrayList<>();
            List<List<Integer>> ordresParLigne = new ArrayList<>();
            for (int i = 0; i < lignes.size(); i++) {
                TPreenregistrementDetail d = lignes.get(i);
                boolean basePropre = false;
                for (List<Integer> u : basesUnitairesParTp) {
                    basePropre = basePropre || u.get(i) != null;
                }
                // base propre a un organisme (lot Q2.5, ligne marquee) : la borne est le prix de la ligne ; sinon
                // c'est la base de la ligne (regle du minimum)
                plafondsLigne.add(basePropre ? Math.abs(d.getIntPRICE() == null ? 0 : d.getIntPRICE()) : bases.get(i));
                ordresParLigne.add(rest.service.vente.PriseEnChargeTotale.ordreDePassage(tps, d.getTpPremierId()));
            }
            List<List<Integer>> partsParTp = CreditLigne.partsBornees(basesParTp, tauxParTp, plafondsLigne,
                    ordresParLigne, totaux);
            // 22/12 : bases differentes sur la ligne : chaque organisme imprime le taux de SA part sur SA base
            if (prefParOrganisme.contains(Boolean.TRUE)) {
                List<List<Integer>> avantPlafonds = CreditLigne.partsBornees(basesParTp, tauxParTp, plafondsLigne,
                        ordresParLigne, null);
                for (int i = 0; i < lignes.size(); i++) {
                    if (prefParOrganisme.get(i)) {
                        affichesParLigne.set(i, CreditLigne.tauxSurBasesPropres(colonne(tauxParTp, i),
                                colonne(basesParTp, i), colonne(avantPlafonds, i)));
                    }
                }
            }
            for (int t = 0; t < tps.size(); t++) {
                TPreenregistrementCompteClientTiersPayent tp = tps.get(t);
                List<Integer> parts = partsParTp.get(t);
                String nom = nommer ? tp.getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID().getStrNAME() : null;
                for (int i = 0; i < lignes.size() && i < parts.size(); i++) {
                    if (!afficher.get(i) || CreditLigne.masquerPartNulle(parts.get(i), tps.size())) {
                        continue;
                    }
                    Integer prefOrganisme = prefDeLaLigne.get(i);
                    if (prefParOrganisme.get(i)) {
                        Integer u = basesUnitairesParTp.get(t).get(i);
                        Integer pv = lignes.get(i).getIntPRICEUNITAIR();
                        // sur le prix de vente : pas de P.REF, comme une ligne sans reference
                        prefOrganisme = u != null && (pv == null || u.intValue() != pv.intValue()) ? u : null;
                    }
                    res.computeIfAbsent(lignes.get(i).getLgPREENREGISTREMENTDETAILID(), k -> new ArrayList<>())
                            .add(CreditLigne.libelle(nom, prefOrganisme, affichesParLigne.get(i).get(t), parts.get(i)));
                }
            }
            return res;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "Crédit par ligne du ticket assurance", e);
            return Collections.emptyMap();
        }
    }

    /** Valeurs de tous les organismes sur une ligne, de [organisme][ligne]. */
    private static List<Integer> colonne(List<List<Integer>> parOrganisme, int ligne) {
        List<Integer> res = new ArrayList<>();
        for (List<Integer> valeurs : parOrganisme) {
            res.add(valeurs.get(ligne));
        }
        return res;
    }

    /**
     * Taux modifies sur les lignes (table taux_produit, en fraction : 0.7) et base propre de l'organisme sur la ligne
     * (lot Q2.5), par « ligne|compte tiers-payant ». Vide si aucun.
     */
    private Map<String, dal.Rate> tauxDesLignes(List<TPreenregistrementDetail> lignes) {
        Map<String, dal.Rate> res = new HashMap<>();
        List<String> ids = new ArrayList<>();
        lignes.forEach(d -> ids.add(d.getLgPREENREGISTREMENTDETAILID()));
        if (ids.isEmpty()) {
            return res;
        }
        List<dal.Rate> rates = getEntityManager()
                .createQuery("SELECT r FROM Rate r WHERE r.saleIemId IN :ids", dal.Rate.class).setParameter("ids", ids)
                .getResultList();
        for (dal.Rate r : rates) {
            res.put(r.getSaleIemId() + "|" + r.getCompteTiersPayantId(), r);
        }
        return res;
    }

    /**
     * Cas 1 du 03/11/2026 : ticket client combine (ModeleTicket.VENTE_MIXTE) quand la vente assurance a une vente
     * comptant liee : les deux ventes sur un seul papier, un seul code-barres (celui de la vente assurance). Imprime
     * apres les exemplaires tiers-payant (il remplace le recu caisse), et jamais bloquant pour eux. Rien sans vente
     * liee.
     */
    private boolean imprimerTicketCombine(TPreenregistrement vo, PrintService printService, TImprimante imprimante,
            TOfficine officine, TEmplacement te) {
        return imprimerTicketCombine(vo, printService, imprimante, officine, te, 1);
    }

    private boolean imprimerTicketCombine(TPreenregistrement vo, PrintService printService, TImprimante imprimante,
            TOfficine officine, TEmplacement te, int exemplaires) {
        try {
            if (vo == null || StringUtils.isBlank(vo.getLgVENTELIEEID())) {
                return false;
            }
            TPreenregistrement vno = getEntityManager().find(TPreenregistrement.class, vo.getLgVENTELIEEID());
            if (vno == null) {
                return false;
            }
            MvtTransaction mvtVo = findByPkey(vo.getLgPREENREGISTREMENTID());
            MvtTransaction mvtVno = findByPkey(vno.getLgPREENREGISTREMENTID());
            if (mvtVo == null || mvtVno == null) {
                return false;
            }
            boolean voirNumTicket = voirNumeroTicket();
            TicketCombine.Entree e = new TicketCombine.Entree();
            e.refVo = voirNumTicket ? vo.getStrREF() : vo.getStrREFTICKET();
            e.refVno = voirNumTicket ? vno.getStrREF() : vno.getStrREFTICKET();
            e.articlesVo = articlesTicket(vo);
            e.articlesVno = articlesTicket(vno);
            List<String[]> tps = new ArrayList<>();
            List<TPreenregistrementCompteClientTiersPayent> organismesVo = listeVenteTiersPayantsByIdVente(
                    vo.getLgPREENREGISTREMENTID());
            for (TPreenregistrementCompteClientTiersPayent t : organismesVo) {
                // retour du 10/11 : organisme a part nulle non imprime (plusieurs organismes)
                if (CreditLigne.masquerPartNulle(t.getIntPRICE() == null ? 0 : t.getIntPRICE(), organismesVo.size())) {
                    continue;
                }
                tps.add(new String[] { t.getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID().getStrNAME(),
                        String.valueOf(t.getIntPERCENT() == null ? 0 : t.getIntPERCENT()),
                        String.valueOf(t.getIntPRICE() == null ? 0 : t.getIntPRICE()) });
            }
            e.tiersPayants = tps;
            e.totalVo = vo.getIntPRICE() == null ? 0 : vo.getIntPRICE();
            e.remiseVo = vo.getIntPRICEREMISE() == null ? 0 : vo.getIntPRICEREMISE();
            e.totalVno = vno.getIntPRICE() == null ? 0 : vno.getIntPRICE();
            e.remiseVno = vno.getIntPRICEREMISE() == null ? 0 : vno.getIntPRICEREMISE();
            /* retour du 03/12 : part du client et comptant = ceux de l'ecran et de la caisse (TicketCombine) */
            int[] montants = TicketCombine.montantsArrondis(vo.getIntCUSTPART() == null ? 0 : vo.getIntCUSTPART(),
                    e.totalVno - e.remiseVno);
            e.partClientVo = montants[0];
            e.netVno = montants[1];
            TClient c = vo.getClient();
            TAyantDroit ad = vo.getAyantDroit();
            e.assure = ad != null ? ad.getStrFIRSTNAME() + " " + ad.getStrLASTNAME()
                    : (c != null ? c.getStrFIRSTNAME() + " " + c.getStrLASTNAME() : "");
            e.modeReglement = mvtVo.getReglement() != null ? mvtVo.getReglement().getStrNAME() : "";
            Map<String, Integer> parModes = new java.util.LinkedHashMap<>();
            for (VenteReglement r : vo.getVenteReglements()) {
                parModes.merge(r.getTypeReglement().getStrNAME(), r.getMontant(), Integer::sum);
            }
            for (VenteReglement r : vno.getVenteReglements()) {
                parModes.merge(r.getTypeReglement().getStrNAME(), r.getMontant(), Integer::sum);
            }
            List<String[]> reglements = new ArrayList<>();
            parModes.forEach((k, v) -> reglements.add(new String[] { k, String.valueOf(v) }));
            e.reglements = reglements;
            e.verse = Math.abs(mvtVo.getMontantVerse() == null ? 0 : mvtVo.getMontantVerse())
                    + Math.abs(mvtVno.getMontantVerse() == null ? 0 : mvtVno.getMontantVerse());
            e.monnaie = rest.service.ticket.MonnaieVenteLiee.monnaie(e.verse, e.partClientVo, e.netVno);
            Object[] ticketMonnaie = ticketMonnaieDeLaVente(vo.getLgPREENREGISTREMENTID());
            if (ticketMonnaie != null) { // lot 3b : monnaie lue dans le ticket monnaie de la vente assurance
                e.ticketMonnaie = String.valueOf(ticketMonnaie[1]);
                e.monnaieRemise = ((Number) ticketMonnaie[3]).intValue();
                e.monnaieRestantDue = ((Number) ticketMonnaie[4]).intValue();
            }
            e.differe = estDiffere(vo, null);
            e.especesDiffere = especesDiffere(mvtVo) + especesDiffere(mvtVno);
            TicketCombine.Sortie sortie = TicketCombine.construire(e);

            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTypeTicket(Constant.ACTION_VENTE);
            brancherModele(imp, ModeleTicket.VENTE_MIXTE, printService);
            imp.setReferencePied(vo.getStrREFTICKET());
            imp.setArticlesTicket(sortie.articles);
            imp.setSectionsTicket(sortie.sections);
            imp.setShowCodeBar(true);
            imp.setEmplacement(te);
            imp.setOperation(vo.getDtUPDATED());
            imp.setIntBegin(0);
            imp.setTitle(sortie.titre);
            imp.buildTicket(sortie.datas, generateDataSeller(vo), sortie.infoTiersPayants, sortie.subtotal,
                    Collections.emptyList(), buildLineBarecode(vo.getStrREFTICKET()));
            for (int i = 0; i < exemplaires; i++) {
                imp.printTicketVente(1);
            }
            return true;
        } catch (Exception ex) {
            LOG.log(Level.WARNING, "Ticket client combiné (vente liée)", ex);
            return false;
        }
    }

    /**
     * Monnaie des ventes liees (08/11) : le recapitulatif d'une vente qui a une vente liee perd le verse et la monnaie
     * (portes par le seul ticket client combine), gagne « Réglé » et le renvoi a l'autre vente. Inchange sans vente
     * liee.
     */
    private List<String> recapVenteLiee(TPreenregistrement op, List<String> recap) {
        if (op == null || StringUtils.isBlank(op.getLgVENTELIEEID())) {
            return recap;
        }
        TPreenregistrement liee = getEntityManager().find(TPreenregistrement.class, op.getLgVENTELIEEID());
        if (liee == null) {
            return recap;
        }
        return rest.service.ticket.MonnaieVenteLiee.sansMonnaie(recap,
                voirNumeroTicket() ? liee.getStrREF() : liee.getStrREFTICKET());
    }

    /**
     * Decision du 08/11 : la reimpression d'une vente comptant liee ressort aussi le ticket client combine de son
     * operation (construit depuis la vente assurance). Rien pour une vente comptant seule.
     */
    private void imprimerCombineDeLaVenteComptant(TPreenregistrement vno, PrintService printService,
            TImprimante imprimante, TOfficine officine, TEmplacement te) {
        if (vno == null || StringUtils.isBlank(vno.getLgVENTELIEEID())) {
            return;
        }
        TPreenregistrement vo = getEntityManager().find(TPreenregistrement.class, vno.getLgVENTELIEEID());
        if (vo != null && vno.getLgPREENREGISTREMENTID().equals(vo.getLgVENTELIEEID())
                && !Constant.VENTE_COMPTANT_ID.equals(vo.getLgTYPEVENTEID().getLgTYPEVENTEID())) {
            imprimerTicketCombine(vo, printService, imprimante, officine, te);
        }
    }

    /** Encours du compte carnet de la vente (consommation du compte), pour l'option « Encours du carnet ». */
    private String encoursCarnet(TPreenregistrement op) {
        if (modeleVente(op) != ModeleTicket.VENTE_CARNET) {
            return "";
        }
        for (TPreenregistrementCompteClientTiersPayent t : listeVenteTiersPayantsByIdVente(
                op.getLgPREENREGISTREMENTID())) {
            TCompteClientTiersPayant c = t.getLgCOMPTECLIENTTIERSPAYANTID();
            if (c != null && c.getDblQUOTACONSOMENSUELLE() != null) {
                return NumberUtils.formatLongToString(c.getDblQUOTACONSOMENSUELLE()) + " F CFA";
            }
        }
        return "";
    }

    /**
     * Pieces reglees par un dossier de reglement : reference et montant ; rien au-dela de 10 lignes. Plan du 10/11,
     * point 1 : la reference d'un differe est l'identifiant interne de la dette (inconnu de l'utilisateur) ; le recu
     * imprime a sa place le numero de la vente (le meme que les autres tickets, selon KEY_SHOW_NUMERO_TICKET) et sa
     * date.
     */
    private List<String[]> piecesReglees(List<TDossierReglementDetail> details, String prefixe) {
        List<String[]> res = new ArrayList<>();
        try {
            boolean voirNumTicket = voirNumeroTicket();
            for (TDossierReglementDetail d : details) {
                TPreenregistrement vente = venteDeLaDette(d.getStrREF());
                String numero = vente == null ? null : voirNumTicket ? vente.getStrREF() : vente.getStrREFTICKET();
                res.add(new String[] {
                        libellePiece(prefixe, d.getStrREF(), numero, vente == null ? null : vente.getDtCREATED()),
                        String.valueOf(d.getDblAMOUNT() == null ? 0 : d.getDblAMOUNT().longValue()) });
            }
        } catch (Exception e) {
            LOG.log(Level.FINE, "Ventes du dossier de règlement", e);
            return new ArrayList<>();
        }
        return res.size() > 10 ? new ArrayList<>() : res;
    }

    /**
     * Plan du 10/11, point 1 (accord du 11/11) : « VENTES;du;reste » des seules ventes reglees par ce dossier, a la
     * date du dossier. reste = reste actuel de la dette + versements posterieurs sur cette dette (une reimpression
     * apres un autre reglement redonne les montants du jour du recu) ; du = reste + part reglee. Null si une dette est
     * introuvable (le recu garde alors l'ancienne presentation).
     */
    private String ligneVentesReglees(TDossierReglement dossier, List<TDossierReglementDetail> details) {
        long[] du = new long[details.size()];
        long[] reste = new long[details.size()];
        for (int i = 0; i < details.size(); i++) {
            TDossierReglementDetail d = details.get(i);
            TPreenregistrementCompteClient dette = d.getStrREF() == null ? null
                    : getEntityManager().find(TPreenregistrementCompteClient.class, d.getStrREF());
            if (dette == null) {
                return null;
            }
            reste[i] = (dette.getIntPRICERESTE() == null ? 0 : dette.getIntPRICERESTE())
                    + versementsPosterieurs(d.getStrREF(), dossier);
            du[i] = reste[i] + (d.getDblAMOUNT() == null ? 0 : d.getDblAMOUNT().longValue());
        }
        return ConversionTicket.ligneVentes(du, reste);
    }

    /** Somme versee sur une dette par les dossiers de reglement crees apres celui-ci. */
    private long versementsPosterieurs(String dette, TDossierReglement dossier) {
        if (dossier == null || dossier.getDtCREATED() == null) {
            return 0;
        }
        Double s = getEntityManager()
                .createQuery("SELECT SUM(d.dblAMOUNT) FROM TDossierReglementDetail d WHERE d.strREF = :dette"
                        + " AND d.lgDOSSIERREGLEMENTID.dtCREATED > :date AND d.lgDOSSIERREGLEMENTID <> :dossier",
                        Double.class)
                .setParameter("dette", dette).setParameter("date", dossier.getDtCREATED())
                .setParameter("dossier", dossier).getSingleResult();
        return s == null ? 0 : Math.round(s);
    }

    /** Vente d'une dette de differe (t_preenregistrement_compte_client) ; null si la reference n'en est pas une. */
    private TPreenregistrement venteDeLaDette(String ref) {
        if (ref == null || ref.isEmpty()) {
            return null;
        }
        TPreenregistrementCompteClient dette = getEntityManager().find(TPreenregistrementCompteClient.class, ref);
        return dette != null ? dette.getLgPREENREGISTREMENTID()
                : getEntityManager().find(TPreenregistrement.class, ref);
    }

    /**
     * Plan du 10/11, point 1 : « Vente N° 1234 du 08/11/2026 ». Sans vente retrouvee, la reference d'origine (jamais
     * une ligne vide) ; sans date, le numero seul.
     */
    static String libellePiece(String prefixe, String refBrute, String numero, Date date) {
        String p = prefixe == null ? "" : prefixe;
        if (numero == null || numero.trim().isEmpty()) {
            return p + (refBrute == null ? "" : refBrute);
        }
        return p + "N° " + numero.trim()
                + (date == null ? "" : " du " + new java.text.SimpleDateFormat("dd/MM/yyyy").format(date));
    }

    private int tailleNomOfficine() {
        try {
            return Integer.parseInt(
                    parametreService.getValue(CLE_TAILLE_NOM_OFFICINE, String.valueOf(TAILLE_NOM_OFFICINE_DEFAUT)));
        } catch (RuntimeException e) {
            // Parametre mal saisi : on garde la taille d'origine plutot que d'empecher l'impression.
            return TAILLE_NOM_OFFICINE_DEFAUT;
        }
    }

    @EJB
    private rest.service.ParametreService parametreService;
    @EJB
    private ModeleTicketService modeleTicketService;
    @EJB
    private VenteReglementService venteReglementService;
    @EJB
    private SessionHelperService sessionHelperService;
    @EJB
    private SmsService smsService;
    /* plan du 09/11, point 13 : envoi du ticket Z trace dans le journal des evenements */
    @EJB
    private rest.service.LogService logService;
    @EJB
    private rest.service.WhatsAppService whatsAppService;

    private File buildBarecode(String data) {
        try {
            Barcode128 barcode128 = new Barcode128();
            barcode128.setCode(data);
            barcode128.setBaseline(10);
            barcode128.setBarHeight(50);
            barcode128.setCodeType(Barcode128.CODE128);
            java.awt.Image img = barcode128.createAwtImage(Color.BLACK, Color.WHITE);
            BufferedImage bi = new BufferedImage(100, 70, BufferedImage.BITMASK);
            Graphics2D gd = bi.createGraphics();
            gd.drawImage(img, 4, 2, null);
            gd.setColor(Color.BLACK);
            gd.drawString(data, 10, 65);
            gd.dispose();
            File f = new File(jdom.barecode_file + "" + data + ".png");
            ImageIO.write(bi, "png", f);
            return f;

        } catch (IOException e) {
            LOG.log(Level.INFO,
                    "Le lien des barcode n'est pas correcte dans le fichier de configuration ----------- {0}",
                    jdom.barecode_file);

            return null;

        }
    }

    public EntityManager getEntityManager() {
        return em;
    }

    @Override
    public String buildLineBarecode(String data) {
        String file = null;
        try {

            Barcode128 barcode128 = new Barcode128();
            barcode128.setCode(data);
            barcode128.setBaseline(10);
            barcode128.setBarHeight(50);
            barcode128.setCodeType(Barcode128.CODE128);
            java.awt.Image img = barcode128.createAwtImage(Color.BLACK, Color.WHITE);
            BufferedImage bi = new BufferedImage(100, 70, BufferedImage.BITMASK);
            Graphics2D gd = bi.createGraphics();
            gd.drawImage(img, 4, 2, null);
            gd.setColor(Color.BLACK);
            gd.drawString(data, 10, 65);
            gd.dispose();
            file = jdom.barecode_file + data + ".png";
            File f = new File(file);
            ImageIO.write(bi, "png", f);

        } catch (IOException ex) {
            //
        }
        return file;

    }

    @Override
    public JSONObject lunchPrinterForTicket(String id) throws JSONException {
        JSONObject json = new JSONObject();
        int counter = produitsParPage();
        int k = 0;
        int page;
        int pageCurrent = 0;
        int diff;
        int counterConstante = counter;
        String title;
        List<String> lstDataFinal = new ArrayList<>();
        List<String> infoClientAvoir = new ArrayList<>();
        boolean isReedit = true;

        try {
            TPreenregistrement oTPreenregistrement = getEntityManager().find(TPreenregistrement.class, id);
            String idVente = id;
            MvtTransaction mvtTransaction = findByPkey(idVente);
            if (mvtTransaction == null) {
                return refusVenteSansMouvement(oTPreenregistrement);
            }

            String fileBarecode = buildLineBarecode(oTPreenregistrement.getStrREFTICKET());
            TEmplacement te = oTPreenregistrement.getLgUSERID().getLgEMPLACEMENTID();
            boolean voirNumTicket = voirNumeroTicket();
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente();
            }
            TImprimante imprimante = findImprimanteByName(printService);
            TOfficine officine = findOfficine();
            if (voirNumTicket) {
                title = oTPreenregistrement.getStrREF();
            } else {
                title = oTPreenregistrement.getStrREFTICKET();
            }
            List<String> datas = generateData(oTPreenregistrement);
            List<String> infoSellers = generateDataSeller(oTPreenregistrement);
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTitle(FunctionUtils.RECEIT_TITLE + title);
            boolean duplicata = titrerEdition(imp, rest.service.ticket.EditionTicket.VENTE,
                    oTPreenregistrement.getLgPREENREGISTREMENTID(), oTPreenregistrement.getDtUPDATED());
            imp.setTypeTicket(Constant.TICKET_VENTE);
            brancherVente(imp, oTPreenregistrement, printService);
            imp.setShowCodeBar(true);
            imp.setEmplacement(te);
            imp.setOperation(oTPreenregistrement.getDtUPDATED());
            imp.setIntBegin(0);
            if (oTPreenregistrement.getStrSTATUTVENTE().equalsIgnoreCase(Constant.DIFFERE)
                    || oTPreenregistrement.getBISAVOIR() || clientComptantAImprimer(oTPreenregistrement)) {
                infoClientAvoir = generateDataTiersPayant(oTPreenregistrement);
            }
            int[] bornes = bornesPages(datas, counter);
            if (bornes.length <= 1) {
                imp.buildTicket(datas, infoSellers, infoClientAvoir,
                        recapVenteLiee(oTPreenregistrement,
                                generateDataSummaryVno(oTPreenregistrement, mvtTransaction)),
                        generateCommentaire(oTPreenregistrement, mvtTransaction), fileBarecode);

                printCashierReceipt(oTPreenregistrement, imp, isReedit);
                imprimerCombineDeLaVenteComptant(oTPreenregistrement, printService, imprimante, officine, te);
                imprimerTicketMonnaieDeLaVente(oTPreenregistrement, printService, imprimante, officine, te, true);
            } else {
                page = bornes.length - 1;
                counter = bornes[0];
                imp.numeroterPages(page + 1);
                while (page != pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, infoClientAvoir, Collections.emptyList(),
                            Collections.emptyList(), fileBarecode);
                    printCashierReceipt(oTPreenregistrement, imp, isReedit);

                    k = counter;
                    counter = bornes[pageCurrent + 1];

                    pageCurrent++;
                    lstDataFinal.clear();
                }
                if (page == pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, infoClientAvoir,
                            recapVenteLiee(oTPreenregistrement,
                                    generateDataSummaryVno(oTPreenregistrement, mvtTransaction)),
                            generateCommentaire(oTPreenregistrement, mvtTransaction), fileBarecode);
                }
                printCashierReceipt(oTPreenregistrement, imp, isReedit);
                imprimerCombineDeLaVenteComptant(oTPreenregistrement, printService, imprimante, officine, te);
                imprimerTicketMonnaieDeLaVente(oTPreenregistrement, printService, imprimante, officine, te, true);
            }
            tracerEdition(rest.service.ticket.EditionTicket.VENTE, oTPreenregistrement.getLgPREENREGISTREMENTID(),
                    duplicata);
            json.put("success", true);
        } catch (PrinterException | RuntimeException e) {
            // CAISSE11 (16/11) : « Imprimante inconnue » (RuntimeException) remontait en erreur 500 a la reimpression
            journaliserEchec(null, e);
            json.put("success", false).put("msg", messageEchecImpression(e)).put("sansImprimante",
                    printServiceInconnu(e));
        }
        return json;
    }

    @Override
    public JSONObject imprimerTicketPrevente(String venteId) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement p = getEntityManager().find(TPreenregistrement.class, venteId);
            if (p == null) {
                return json.put("success", false).put("msg", "Prévente introuvable.");
            }
            // QR code : l'identifiant de la vente, que le champ de recherche de prevente de l'ecran de vente rappelle
            // directement. Ecrit dans le meme repertoire que les codes-barres des tickets.
            java.io.File qr = util.QrCodeImage.ecrire(TicketPrevente.contenuQrCode(p.getLgPREENREGISTREMENTID()),
                    new java.io.File(jdom.barecode_file + "qr-" + p.getLgPREENREGISTREMENTID() + ".png"));

            String typeVente = p.getLgTYPEVENTEID() != null ? p.getLgTYPEVENTEID().getLgTYPEVENTEID()
                    : Constant.VENTE_COMPTANT_ID;
            String vendeur = "";
            if (p.getLgUSERVENDEURID() != null) {
                vendeur = DataStringManager.subStringData(p.getLgUSERVENDEURID().getStrFIRSTNAME(), 0, 1) + "."
                        + p.getLgUSERVENDEURID().getStrLASTNAME();
            }
            List<TicketPrevente.Organisme> organismes = new ArrayList<>();
            String matricule = "";
            for (TPreenregistrementCompteClientTiersPayent t : listeVenteTiersPayantsByIdVente(
                    p.getLgPREENREGISTREMENTID())) {
                String nom = t.getLgCOMPTECLIENTTIERSPAYANTID() != null
                        && t.getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID() != null
                                ? t.getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID().getStrNAME() : "";
                organismes.add(new TicketPrevente.Organisme(nom, t.getIntPERCENT(),
                        t.getIntPRICE() == null ? 0 : t.getIntPRICE()));
                // Matricule : le numero du compte tiers payant (premier organisme)
                if (matricule.isEmpty() && t.getLgCOMPTECLIENTTIERSPAYANTID() != null
                        && t.getLgCOMPTECLIENTTIERSPAYANTID().getStrNUMEROSECURITESOCIAL() != null) {
                    matricule = t.getLgCOMPTECLIENTTIERSPAYANTID().getStrNUMEROSECURITESOCIAL();
                }
            }
            // Beneficiaire : l'ayant droit de la vente, sinon le client lui-meme
            String beneficiaire = "";
            if (p.getAyantDroit() != null) {
                beneficiaire = org.apache.commons.lang3.StringUtils.defaultString(p.getAyantDroit().getStrFIRSTNAME())
                        + " " + org.apache.commons.lang3.StringUtils.defaultString(p.getAyantDroit().getStrLASTNAME());
            } else if (p.getClient() != null) {
                beneficiaire = org.apache.commons.lang3.StringUtils.defaultString(p.getClient().getStrFIRSTNAME()) + " "
                        + org.apache.commons.lang3.StringUtils.defaultString(p.getClient().getStrLASTNAME());
            }
            TicketPrevente ticket = new TicketPrevente(typeVente, p.getStrREF(),
                    util.DateCommonUtils.formatDateHeureCreation(p.getDtCREATED()), vendeur,
                    p.getIntPRICE() == null ? 0 : p.getIntPRICE(),
                    p.getIntPRICEREMISE() == null ? 0 : p.getIntPRICEREMISE(),
                    p.getIntCUSTPART() == null ? 0 : p.getIntCUSTPART(), organismes).avecBeneficiaire(beneficiaire,
                            matricule);

            TEmplacement te = p.getLgUSERID().getLgEMPLACEMENTID();
            // Une seule interrogation du spouleur d'impression : chaque recherche de l'imprimante par defaut
            // coute une a deux secondes sous Windows, et ce chemin la faisait trois fois.
            PrintService imprimante = findPrintService();
            if (sansImprimante(imprimante)) {
                return imprimanteAbsente();
            }
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(findImprimanteByName(imprimante));
            imp.setOfficine(findOfficine());
            imp.setService(imprimante);
            imp.setTitle(ticket.titre());
            imp.setTypeTicket(Constant.TICKET_PREVENTE);
            brancherModele(imp, ModeleTicket.PREVENTE, imprimante);
            imp.setArticlesTicket(articlesTicket(p));
            imp.setShowCodeBar(true);
            imp.setEmplacement(te);
            imp.setOperation(p.getDtCREATED() != null ? p.getDtCREATED() : new Date());
            imp.setIntBegin(0);
            imp.buildTicket(ticket.lignes(), ticket.enTete(), Collections.emptyList(), Collections.emptyList(),
                    Collections.emptyList(), qr.getAbsolutePath());
            imp.printTicketVente(1);
            json.put("success", true);
        } catch (PrinterException | IllegalStateException e) {
            LOG.log(Level.SEVERE, "ticket prevente", e);
            json.put("success", false).put("msg", "Impression n'a pas aboutie : " + e.getMessage());
        } catch (Exception e) {
            journaliserEchec("ticket prevente", e);
            json.put("success", false).put("msg", messageEchecImpression(e)).put("sansImprimante",
                    printServiceInconnu(e));
        }
        return json;
    }

    @Override
    public JSONObject lunchPrinterForTicketVo(String id) throws JSONException {
        JSONObject json = new JSONObject();
        int counter = produitsParPage();
        int k = 0;
        int page;
        int pageCurrent = 0;
        int diff;
        int counterConstante = counter;
        String title;
        List<String> lstDataFinal = new ArrayList<>();
        List<String> infotiersPayants;

        try {
            TPreenregistrement oTPreenregistrement = getEntityManager().find(TPreenregistrement.class, id);
            /*
             * retour du 05/11 : la reimpression (Ventes terminees) sort le ticket de cette vente en un exemplaire, sans
             * les copies du paiement mobile. Decision du 08/11 (monnaie des ventes liees) : une vente liee ressort
             * aussi le ticket client combine, le seul qui porte le verse et la monnaie de l'operation.
             */
            String oldId = id;
            MvtTransaction mvtTransaction = findByPkey(oldId);
            if (mvtTransaction == null) {
                return refusVenteSansMouvement(oTPreenregistrement);
            }
            String fileBarecode = buildLineBarecode(oTPreenregistrement.getStrREFTICKET());
            TEmplacement te = oTPreenregistrement.getLgUSERID().getLgEMPLACEMENTID();
            boolean voirNumTicket = voirNumeroTicket();
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente();
            }
            TImprimante imprimante = findImprimanteByName(printService);
            TOfficine officine = findOfficine();
            if (voirNumTicket) {
                title = oTPreenregistrement.getStrREF();
            } else {
                title = oTPreenregistrement.getStrREFTICKET();
            }
            List<String> datas = generateData(oTPreenregistrement);
            List<TPreenregistrementCompteClientTiersPayent> listeVenteTiersPayants = listeVenteTiersPayantsByIdVente(
                    oTPreenregistrement.getLgPREENREGISTREMENTID());
            List<String> infoSellers = generateDataSeller(oTPreenregistrement);
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTypeTicket(Constant.ACTION_VENTE);
            brancherVente(imp, oTPreenregistrement, printService);
            imp.setShowCodeBar(true);
            imp.setEmplacement(te);
            imp.setOperation(oTPreenregistrement.getDtUPDATED());
            imp.setIntBegin(0);
            infotiersPayants = this.generateDataTiersPayant(oTPreenregistrement, listeVenteTiersPayants);
            title = title + " | Bon N°:: " + oTPreenregistrement.getStrREFBON();
            imp.setTitle("Ticket N° " + title);

            int[] bornes = bornesPages(datas, counter);
            if (bornes.length <= 1) {
                imp.buildTicket(datas, infoSellers, infotiersPayants,
                        recapVenteLiee(oTPreenregistrement, generateDataSummaryVo(oTPreenregistrement, mvtTransaction)),
                        generateCommentaire(oTPreenregistrement, mvtTransaction), fileBarecode);
                imp.printTicketVente(1);
                if (!Boolean.TRUE.equals(SANS_COMBINE.get())) { /* plan du 29/11, point 9 */
                    imprimerTicketCombine(oTPreenregistrement, printService, imprimante, officine, te);
                }
                imprimerTicketMonnaieDeLaVente(oTPreenregistrement, printService, imprimante, officine, te, true);
            } else {
                page = bornes.length - 1;
                counter = bornes[0];
                imp.numeroterPages(page + 1);
                while (page != pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, infotiersPayants, Collections.emptyList(),
                            Collections.emptyList(), fileBarecode);
                    imp.printTicketVente(1);

                    k = counter;
                    counter = bornes[pageCurrent + 1];

                    pageCurrent++;
                    lstDataFinal.clear();
                }
                if (page == pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, infotiersPayants,
                            recapVenteLiee(oTPreenregistrement,
                                    generateDataSummaryVo(oTPreenregistrement, mvtTransaction)),
                            generateCommentaire(oTPreenregistrement, mvtTransaction), fileBarecode);
                }
                imp.printTicketVente(1);
                if (!Boolean.TRUE.equals(SANS_COMBINE.get())) { /* plan du 29/11, point 9 */
                    imprimerTicketCombine(oTPreenregistrement, printService, imprimante, officine, te);
                }
                imprimerTicketMonnaieDeLaVente(oTPreenregistrement, printService, imprimante, officine, te, true);
            }
            json.put("success", true);
        } catch (PrinterException | RuntimeException e) {
            // CAISSE11 (16/11) : « Imprimante inconnue » (RuntimeException) remontait en erreur 500 a la reimpression
            journaliserEchec(null, e);
            json.put("success", false).put("msg", messageEchecImpression(e)).put("sansImprimante",
                    printServiceInconnu(e));
        }
        return json;

    }

    @Override
    public List<TPreenregistrementDetail> listeVenteByIdVente(String id) {
        return getEntityManager().createQuery(
                "SELECT o FROM TPreenregistrementDetail o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?1 ")
                .setParameter(1, id).getResultList();
    }

    @Override
    public List<TPreenregistrementCompteClientTiersPayent> listeVenteTiersPayantsByIdVente(String id) {

        return parPriorite(getEntityManager().createQuery(
                "SELECT t FROM TPreenregistrementCompteClientTiersPayent t WHERE t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1   ORDER BY t.intPERCENT DESC ")
                .setParameter(1, id).getResultList());
    }

    /**
     * Photo du 05/11 : les organismes dans l'ordre de leur priorite (le principal d'abord, puis le complementaire), le
     * taux le plus fort d'abord a priorite egale ; un organisme sans priorite passe apres les autres. Sans cet ordre,
     * deux taux egaux (70 % et 70 % du reste) sortaient au hasard et le plafond a 100 % des taux affiches donnait 30 %
     * au principal.
     */
    public static List<TPreenregistrementCompteClientTiersPayent> parPriorite(
            List<TPreenregistrementCompteClientTiersPayent> parts) {
        if (parts == null) {
            return new ArrayList<>();
        }
        List<TPreenregistrementCompteClientTiersPayent> res = new ArrayList<>(parts);
        res.sort(java.util.Comparator.comparingInt((TPreenregistrementCompteClientTiersPayent p) -> {
            TCompteClientTiersPayant c = p.getLgCOMPTECLIENTTIERSPAYANTID();
            return c == null || c.getIntPRIORITY() == null ? Integer.MAX_VALUE : c.getIntPRIORITY();
        }).thenComparingInt(p -> -(p.getIntPERCENT() == null ? 0 : p.getIntPERCENT())));
        return res;
    }

    @Override
    public List<String> generateDataSeller(TPreenregistrement opreenregistrement) {
        List<String> datas = new ArrayList<>();
        try {
            datas.add("Caissier(e):: "
                    + DataStringManager.subStringData(opreenregistrement.getLgUSERCAISSIERID().getStrFIRSTNAME(), 0, 1)
                    + "." + opreenregistrement.getLgUSERCAISSIERID().getStrLASTNAME() + "   |   " + "Vendeur:: "
                    + DataStringManager.subStringData(opreenregistrement.getLgUSERVENDEURID().getStrFIRSTNAME(), 0, 1)
                    + "." + opreenregistrement.getLgUSERVENDEURID().getStrLASTNAME());
            if (opreenregistrement.getBISCANCEL() || opreenregistrement.getIntPRICE() < 0) {
                datas.add("Annulée par :: "
                        + DataStringManager.subStringData(opreenregistrement.getLgUSERID().getStrFIRSTNAME(), 0, 1)
                        + "." + opreenregistrement.getLgUSERID().getStrLASTNAME());
            }
            if (opreenregistrement.getLgNATUREVENTEID().getLgNATUREVENTEID()
                    .equalsIgnoreCase(Constant.KEY_NATURE_VENTE_DEPOT)) {
                TEmplacement oEmplacement = getEntityManager().find(TEmplacement.class,
                        opreenregistrement.getPkBrand());
                datas.add(oEmplacement != null ? "Dépôt: " + oEmplacement.getStrDESCRIPTION() : " ");
                datas.add("Client(e):: "
                        + (oEmplacement != null ? oEmplacement.getStrFIRSTNAME() + " " + oEmplacement.getStrLASTNAME()
                                : opreenregistrement.getStrFIRSTNAMECUSTOMER() + " "
                                        + opreenregistrement.getStrLASTNAMECUSTOMER()));

            }
        } catch (Exception e) {

        }
        return datas;
    }

    private List<String> generateData(TPreenregistrement op) {

        if (op.getIntPRICE() < 0) {
            return generateDataVenteSupprime(op);
        }
        List<String> datas = new ArrayList<>();
        List<TPreenregistrementDetail> lstTPreenregistrementDetail = listeVenteByIdVente(op.getLgPREENREGISTREMENTID());
        lstTPreenregistrementDetail.sort(Comparator.comparing(TPreenregistrementDetail::getDtCREATED));
        Map<String, List<String>> credits = creditsParLigne(op, lstTPreenregistrementDetail);
        lstTPreenregistrementDetail.forEach(opr -> {
            datas.add(
                    " " + opr.getIntQUANTITY() + "; *;"
                            + DataStringManager.subStringData(opr.getLgFAMILLEID().getStrDESCRIPTION().toUpperCase(), 0,
                                    20)
                            + ";" + DateConverter.amountFormat(opr.getIntPRICEUNITAIR()) + ";"
                            + DateConverter.amountFormat(opr.getIntPRICE()));
            // audit 05 PR-01 : ligne en promotion (sans remise client), unites gratuites comprises dans la quantite
            if (opr.getPromotionProduitId() != null) {
                datas.add(" ; ;" + opr.mentionPromotion() + ";;");
            }
            String avoir = mentionAvoir(opr);
            if (avoir != null) {
                datas.add(" ; ;" + avoir + ";;");
            }
            // cas 1 du 03/11 (Q1.9) : credit par tiers-payant sous la ligne, parametre actif seulement
            for (String c : credits.getOrDefault(opr.getLgPREENREGISTREMENTDETAILID(), Collections.emptyList())) {
                datas.add(" ; ;" + c + ";;");
            }
        });

        datas.add(";;;;------");
        datas.add(";;;;"
                + DateConverter.amountFormat((op.getIntPRICE() >= 0) ? op.getIntPRICE() : (-1) * op.getIntPRICE()));
        return datas;
    }

    @Override
    public List<String> generateDataVenteSupprime(TPreenregistrement opr) {
        List<String> datas = new ArrayList<>();
        List<TPreenregistrementDetail> lstTPreenregistrementDetail = listeVenteByIdVente(
                opr.getLgPREENREGISTREMENTID());
        lstTPreenregistrementDetail.sort(Comparator.comparing(TPreenregistrementDetail::getDtCREATED));
        lstTPreenregistrementDetail.forEach((ot) -> {
            datas.add(
                    " " + (-1 * ot.getIntQUANTITY()) + ";*;"
                            + DataStringManager.subStringData(ot.getLgFAMILLEID().getStrDESCRIPTION().toUpperCase(), 0,
                                    16)
                            + ";" + DateConverter.amountFormat(ot.getIntPRICEUNITAIR()) + ";"
                            + DateConverter.amountFormat(ot.getIntPRICE() * (-1)));
        });
        datas.add(";;;;------");
        datas.add(";;;;"
                + DateConverter.amountFormat((opr.getIntPRICE() >= 0) ? opr.getIntPRICE() : (-1) * opr.getIntPRICE()));
        return datas;
    }

    /**
     * Demande du 29/10 (point 2) : vente au comptant a laquelle un client a ete associe : son nom est imprime sur le
     * ticket (avant, seulement pour un differe ou un avoir). Une vente en depot garde sa ligne « Client(e) » propre.
     */
    static boolean clientComptantAImprimer(TPreenregistrement op) {
        return op != null && op.getClient() != null && "VNO".equals(op.getStrTYPEVENTE())
                && (op.getLgNATUREVENTEID() == null || !Constant.KEY_NATURE_VENTE_DEPOT
                        .equalsIgnoreCase(op.getLgNATUREVENTEID().getLgNATUREVENTEID()));
    }

    @Override
    public List<String> generateDataTiersPayant(TPreenregistrement op) {
        List<String> datas = new ArrayList<>();
        TClient client = op.getClient();
        datas.add("Nom du Client:: " + client.getStrFIRSTNAME() + " " + client.getStrLASTNAME());
        return datas;
    }

    private TClient findClientById(String id) {
        try {
            return getEntityManager().find(TClient.class, id);
        } catch (Exception e) {
            return null;
        }
    }

    private TTiersPayant findTiersPayantById(String id) {
        try {
            return getEntityManager().find(TTiersPayant.class, id);
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public List<String> generateDataTiersPayant(TPreenregistrement p,
            List<TPreenregistrementCompteClientTiersPayent> lstT) {
        List<String> datas = new ArrayList<>();
        TClient c = p.getClient();
        String bb = c.getStrFIRSTNAME() + " " + c.getStrLASTNAME();
        TAyantDroit ayantDroit = p.getAyantDroit();
        if (ayantDroit != null) {
            bb = ayantDroit.getStrFIRSTNAME() + " " + ayantDroit.getStrLASTNAME();
        }
        datas.add("Matricule Assuré:: " + c.getStrNUMEROSECURITESOCIAL());
        datas.add("Bénéficiaire:: " + bb);
        int partClt = p.getIntCUSTPART();
        if (partClt < 0) {
            partClt = (-1) * DateConverter.arrondiModuloOfNumber(Math.abs(partClt), 5);
        } else {
            partClt = DateConverter.arrondiModuloOfNumber(partClt, 5);
        }
        datas.add("Part du Client:: " + DateConverter.amountFormat(partClt) + "  CFA");
        // demande 66 (20/11) : taux imprimes bornes a 100 % au total sur les organismes imprimes (part nulle retiree),
        // dans le meme ordre ; ConversionTicket.clients applique la meme regle (sans effet sur des taux deja bornes),
        // l'ancien ticket (repli) imprime donc les memes taux que le nouveau
        List<Integer> tauxImprimes = new ArrayList<>();
        for (TPreenregistrementCompteClientTiersPayent t : lstT) {
            if (!CreditLigne.masquerPartNulle(t.getIntPRICE() == null ? 0 : t.getIntPRICE(), lstT.size())) {
                tauxImprimes.add(t.getIntPERCENT());
            }
        }
        java.util.Iterator<Integer> tauxBornes = CreditLigne.tauxAffiches(tauxImprimes).iterator();
        for (int i = 0; i < lstT.size(); i++) {
            // retour du 10/11 : un organisme qui ne prend rien sur la vente n'est pas imprime (plusieurs organismes)
            if (CreditLigne.masquerPartNulle(lstT.get(i).getIntPRICE() == null ? 0 : lstT.get(i).getIntPRICE(),
                    lstT.size())) {
                continue;
            }
            Integer tauxImprime = tauxBornes.next();
            if (Objects.isNull(p.getHasPriceOption()) || !p.getHasPriceOption()) {
                datas.add(lstT.get(i).getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID().getStrNAME() + "   "
                        + (lstT.get(i).getIntPERCENT() == null ? null : tauxImprime) + "%" + " :: "
                        + DateConverter.amountFormat(lstT.get(i).getIntPRICE()) + "  CFA");
            } else {
                datas.add(lstT.get(i).getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID().getStrNAME() + " :: "
                        + DateConverter.amountFormat(lstT.get(i).getIntPRICE()) + "  CFA");

            }

        }
        return datas;
    }

    @EJB
    private rest.service.SupportEventService supportEventService;

    /**
     * Ticket REFUSE pour une vente terminee sans mouvement de caisse.
     *
     * Une telle vente est le reste d'une cloture interrompue entre le passage en « terminee » et la creation du
     * mouvement (cas constate en officine) : rien n'est passe en caisse, les lignes de reglement et la sortie de stock
     * n'existent pas. Imprimer un ticket reconstitue tromperait le client et la caisse ; on refuse avec un message
     * explicite, et l'incident est signale au Centre de Support pour regularisation. Avant ce garde-fou, l'impression
     * echouait par NullPointerException sans aucune explication.
     */
    private JSONObject refusVenteSansMouvement(TPreenregistrement vente) throws JSONException {
        LOG.log(Level.WARNING, "Vente {0} ({1}) terminee sans mouvement de caisse : ticket refuse",
                new Object[] { vente.getLgPREENREGISTREMENTID(), vente.getStrREF() });
        signalerVenteSansMouvement(vente);
        return new JSONObject().put("success", false).put("venteIncomplete", true).put("msg",
                "Ticket refusé : la vente N° " + StringUtils.defaultString(vente.getStrREF())
                        + " est incomplète (clôture interrompue : aucun encaissement en caisse, aucune ligne de "
                        + "règlement, aucune sortie de stock). L'incident est signalé au Centre de Support ; "
                        + "la vente doit être régularisée avant toute impression.");
    }

    private void signalerVenteSansMouvement(TPreenregistrement vente) {
        try {
            String date = vente.getDtUPDATED() != null
                    ? new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(vente.getDtUPDATED()) : "?";
            TUser caissier = vente.getLgUSERCAISSIERID() != null ? vente.getLgUSERCAISSIERID() : vente.getLgUSERID();
            String login = caissier != null ? caissier.getStrLOGIN() : "?";
            rest.service.dto.SupportEventDTO dto = new rest.service.dto.SupportEventDTO();
            dto.setType("APPLICATION");
            dto.setNiveau("ERROR");
            dto.setModule("VENTE");
            dto.setMessageCourt("Vente terminée sans mouvement de caisse : ticket refusé (clôture incomplète, "
                    + "aucun encaissement, vente à régulariser)");
            dto.setUrlOuEcran("Vente " + StringUtils.defaultString(vente.getStrREF()) + " du " + date);
            dto.setPayloadJson(new JSONObject().put("venteId", vente.getLgPREENREGISTREMENTID())
                    .put("reference", StringUtils.defaultString(vente.getStrREF())).put("date", date)
                    .put("montant", vente.getIntPRICE()).put("statutVente", vente.getStrSTATUTVENTE())
                    .put("caissier", login).toString());
            supportEventService.record(dto, login);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Signalement au support d'une vente sans mouvement de caisse", e);
        }
    }

    private MvtTransaction findByPkey(String pkey) {
        try {
            TypedQuery<MvtTransaction> query = getEntityManager()
                    .createQuery("SELECT o FROM MvtTransaction o WHERE o.pkey=?1 ", MvtTransaction.class);
            query.setMaxResults(1);
            query.setParameter(1, pkey);
            return query.getSingleResult();
        } catch (javax.persistence.NoResultException e) {
            return null;
        } catch (Exception e) {
            // Autre echec (chargement de l'entite, base injoignable...) : il etait avale sans trace, on ne pouvait
            // pas distinguer « aucun mouvement » de « mouvement illisible ». On le journalise, et on rend null
            // comme avant pour ne pas changer le comportement.
            LOG.log(Level.WARNING, "Lecture du mouvement de caisse " + pkey + " impossible", e);
            return null;
        }
    }

    private List<String> generateDataSummaryVno(TPreenregistrement p, MvtTransaction mvtTransaction) {
        TTypeReglement tTypeReglement = mvtTransaction.getReglement();
        List<VenteReglement> venteReglements = p.getVenteReglements();
        List<String> datas = new ArrayList<>();
        int remise = Math.abs(mvtTransaction.getMontantRemise());
        if (remise > 0) {
            datas.add("* ;(-) " + DateConverter.amountFormat(remise) + "; F CFA;1");
        }
        Integer venteNet = mvtTransaction.getMontantNet();
        if (venteNet > 0) {
            venteNet = DateConverter.arrondiModuloOfNumber(venteNet, 5);
        } else {
            venteNet = (-1) * DateConverter.arrondiModuloOfNumber(((-1) * venteNet), 5);
        }
        datas.add("Net à payer: ;     " + DateConverter.amountFormat(venteNet) + "; F CFA;1");
        if (venteReglements.size() > 1) {
            for (VenteReglement vers : venteReglements) {
                // Chaque ligne porte la part réellement affectée à la vente
                // (montant) : imprimer les espèces tendues (montantVerse) rendait
                // le récap incohérent en fractionnement espèces + mobile avec
                // monnaie (Espèces 2 000 / Montant Versé 2 210 pour un net de
                // 1 210). La monnaie est portée par la ligne Monnaie en bas.
                datas.add(vers.getTypeReglement().getStrNAME() + ": ;     "
                        + NumberUtils.formatIntToString(vers.getMontant()) + "; ;0");
            }

        } else {
            datas.add("Règlement: ;     " + (tTypeReglement != null ? tTypeReglement.getStrNAME() : "-") + "; ;0");
        }
        // lot 6 : chaque ticket monnaie utilise, son montant et le solde qui lui reste, lus dans ses mouvements
        for (Object[] u : ticketsUtilisesParLaVente(p.getLgPREENREGISTREMENTID())) {
            datas.add(LIGNE_TICKET_UTILISE + " " + u[0] + " (reste "
                    + DateConverter.amountFormat(((Number) u[2]).intValue()) + " F): ;     "
                    + DateConverter.amountFormat(((Number) u[1]).intValue()) + "; F CFA;0");
        }

        if (p.getIntPRICE() > 0 && !fractionnementSansEspeces(venteReglements)) {
            // Fractionnement sans especes (mobile + mobile) : « Montant Versé »
            // (billets tendus) n'existe pas et « Monnaie » vaut toujours 0 (la
            // somme des parts est forcee au net) — les deux lignes sont omises,
            // les lignes de reglement et le net disent tout.
            int montantVerseAffiche = montantVerseAfficheTicket(venteReglements,
                    Math.abs(mvtTransaction.getMontantVerse()));
            datas.add("Montant Versé: ;     " + DateConverter.amountFormat(montantVerseAffiche) + "; F CFA;0");
            Object[] ticketMonnaie = ticketMonnaieDeLaVente(p.getLgPREENREGISTREMENTID());
            if (ticketMonnaie != null) {
                /*
                 * Ticket monnaie (lot 3, R4) : la monnaie se lit en base, jamais par verse - paye (qui imprimerait 2
                 * 350 pour un client qui n'a recu que 2 000) ; meme chose a la reimpression.
                 */
                datas.add(LIGNE_MONNAIE_REMISE + ": ;     "
                        + DateConverter.amountFormat(((Number) ticketMonnaie[3]).intValue()) + "; F CFA;1");
                datas.add(LIGNE_MONNAIE_RESTANT_DUE + ": ;     "
                        + DateConverter.amountFormat(((Number) ticketMonnaie[4]).intValue()) + "; F CFA;1");
                datas.add(LIGNE_TICKET_MONNAIE + ": ;     " + ticketMonnaie[1] + "; ;0");
            } else {
                datas.add("Monnaie: ;     "
                        + DateConverter.amountFormat((Math.abs(mvtTransaction.getMontantVerse()) - venteNet > 0
                                ? Math.abs(mvtTransaction.getMontantVerse()) - Math.abs(mvtTransaction.getMontantPaye())
                                : 0))
                        + "; F CFA;0");
            }

        }
        return estDiffere(p, null) ? ReglementTicket.differe(datas, especesDiffere(mvtTransaction)) : datas;
    }

    /**
     * Plan du 06/11, point 6 : vente differee (statut de la vente, ou mode « Différé » choisi a la cloture). Le differe
     * est range avec les especes dans les mouvements : sans ce test, le ticket imprimait « Espèces versées : 0 » et «
     * Monnaie rendue : 0 ».
     */
    static boolean estDiffere(TPreenregistrement p, String typeRegleId) {
        return Constant.DIFFERE.equalsIgnoreCase(p.getStrSTATUTVENTE()) || Constant.REGL_DIFF.equals(typeRegleId);
    }

    /** Acompte encaisse sur un differe : le montant paye du mouvement de caisse (0 si rien). */
    private static int especesDiffere(MvtTransaction mvt) {
        return mvt == null || mvt.getMontantPaye() == null ? 0 : Math.abs(mvt.getMontantPaye());
    }

    /** Reglement en plusieurs parts dont aucune en especes (fractionnement mobile + mobile). */
    private boolean fractionnementSansEspeces(List<VenteReglement> venteReglements) {
        if (venteReglements.size() <= 1) {
            return false;
        }
        for (VenteReglement vers : venteReglements) {
            if (Constant.TYPE_REGLEMENT_ESPECE.equals(vers.getTypeReglement().getLgTYPEREGLEMENTID())) {
                return false;
            }
        }
        return true;
    }

    /*
     * « Montant Versé » d'un ticket fractionné contenant une ligne espèces renseignée : les billets réellement tendus
     * par le client (montantVerse de la ligne espèces), la part mobile figurant déjà sur sa propre ligne. Règle de
     * lecture unique, avec ou sans monnaie : Monnaie = Montant Versé - ligne Espèces. Repli sur le total historique
     * (tous modes confondus) pour les règlements anciens sans montantVerse et les fractionnements sans espèces (mobile
     * + mobile).
     */
    private int montantVerseAfficheTicket(List<VenteReglement> venteReglements, int montantVerseTotal) {
        if (venteReglements.size() > 1) {
            for (VenteReglement vers : venteReglements) {
                Integer verse = vers.getMontantVerse();
                if (Constant.TYPE_REGLEMENT_ESPECE.equals(vers.getTypeReglement().getLgTYPEREGLEMENTID())
                        && Objects.nonNull(verse) && verse > 0) {
                    return verse;
                }
            }
        }
        return montantVerseTotal;
    }

    private List<String> generateCommentaire(TPreenregistrement p, MvtTransaction mvtTransaction) {
        TOfficine officine = findOfficine();
        List<String> datas = new ArrayList<>();
        if (p.getBISAVOIR()) {
            List<TPreenregistrementDetail> items = listeVenteByIdVente(p.getLgPREENREGISTREMENTID());
            List<TPreenregistrementDetail> lstPreenregistrementDetail = items.stream().filter(v -> v.getBISAVOIR())
                    .collect(Collectors.toList());
            int intAMOUNTACCOMPTE = lstPreenregistrementDetail.stream()
                    .map((oP) -> oP.getIntAVOIR() * oP.getIntPRICEUNITAIR()).reduce(0, Integer::sum);
            datas.add(" ;0");
            datas.add("ACOMPTE: " + DateConverter.amountFormat(intAMOUNTACCOMPTE, ' ') + " F CFA;1");
            datas.add(" ;0");
        }

        if (p.getStrSTATUTVENTE().equalsIgnoreCase(Constant.DIFFERE) && p.getIntPRICE() > 0) {
            datas.add(" ;0");
            datas.add(
                    "MONTANT RESTANT: "
                            + DateConverter.amountFormat(
                                    Maths.arrondiModuloOfNumber(mvtTransaction.getMontantRestant(), 5), ' ')
                            + " F CFA;1");
            datas.add(" ;0");
        }

        if (!officine.getStrCOMMENTAIRE1().equals("") && officine.getStrCOMMENTAIRE1() != null) {
            datas.add(officine.getStrCOMMENTAIRE1() + ";0");
        }
        if (!officine.getStrCOMMENTAIRE2().equals("") && officine.getStrCOMMENTAIRE2() != null) {
            datas.add(officine.getStrCOMMENTAIRE2() + ";0");
        }

        return datas;

    }

    public TPreenregistrementCompteClient getTPreenregistrementCompteClient(String lgPREENREGISTREMENTID) {
        TPreenregistrementCompteClient ctl = null;
        try {
            ctl = (TPreenregistrementCompteClient) getEntityManager().createQuery(
                    "SELECT t FROM TPreenregistrementCompteClient t WHERE t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1")
                    .setParameter(1, lgPREENREGISTREMENTID).getSingleResult();

        } catch (Exception e) {

        }
        return ctl;
    }

    @Override
    public JSONObject lunchPrinterForTicket(ClotureVenteParams clotureVenteParams) throws JSONException {
        JSONObject json = new JSONObject();
        int counter = produitsParPage();
        int k = 0;
        int page;
        int pageCurrent = 0;
        int diff;
        int counterconstante = counter;
        String title;
        List<String> lstDataFinal = new ArrayList<>();
        List<String> infoClientAvoir = new ArrayList<>();
        boolean isReedit = false;
        try {
            TPreenregistrement oTPreenregistrement = getEntityManager().find(TPreenregistrement.class,
                    clotureVenteParams.getVenteId());
            String idPrevente = oTPreenregistrement.getLgPREENREGISTREMENTID();
            MvtTransaction mvtTransaction = findByPkey(idPrevente);
            if (mvtTransaction == null) {
                return refusVenteSansMouvement(oTPreenregistrement);
            }
            boolean isNotCash = mvtTransaction.getReglement() != null
                    && !mvtTransaction.getReglement().getLgTYPEREGLEMENTID().equals(Constant.TYPE_REGLEMENT_ESPECE);

            String fileBarecode = buildLineBarecode(oTPreenregistrement.getStrREFTICKET());
            TEmplacement te = oTPreenregistrement.getLgUSERID().getLgEMPLACEMENTID();
            boolean voirNumTicket = voirNumeroTicket();
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente();
            }
            TImprimante imprimante = findImprimanteByName(printService);
            TOfficine officine = findOfficine();
            if (voirNumTicket) {
                title = oTPreenregistrement.getStrREF();
            } else {
                title = oTPreenregistrement.getStrREFTICKET();
            }
            List<String> datas = generateData(oTPreenregistrement);
            List<String> infoSellers = generateDataSeller(oTPreenregistrement);
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTitle("Ticket N° " + title);
            boolean duplicata = titrerEdition(imp, rest.service.ticket.EditionTicket.VENTE,
                    oTPreenregistrement.getLgPREENREGISTREMENTID(), oTPreenregistrement.getDtUPDATED());
            imp.setTypeTicket(Constant.ACTION_VENTE);
            brancherVente(imp, oTPreenregistrement, printService);
            imp.setShowCodeBar(true);
            imp.setEmplacement(te);
            imp.setOperation(oTPreenregistrement.getDtUPDATED());
            imp.setIntBegin(0);
            List<String> generateDataSummaryVno = recapVenteLiee(oTPreenregistrement,
                    generateDataSummaryVno(oTPreenregistrement, mvtTransaction));
            List<String> generateCommentaire = generateCommentaire(oTPreenregistrement, mvtTransaction);
            if (oTPreenregistrement.getStrSTATUTVENTE().equalsIgnoreCase(Constant.DIFFERE)
                    || oTPreenregistrement.getBISAVOIR() || clientComptantAImprimer(oTPreenregistrement)) {
                infoClientAvoir = generateDataTiersPayant(oTPreenregistrement);
            }
            int[] bornes = bornesPages(datas, counter);
            if (bornes.length <= 1) {
                imp.buildTicket(datas, infoSellers, infoClientAvoir, generateDataSummaryVno, generateCommentaire,
                        fileBarecode);
                printCashierReceipt(oTPreenregistrement, imp, isReedit);
                imprimerTicketMonnaieDeLaVente(oTPreenregistrement, printService, imprimante, officine, te, false);

            } else {
                page = bornes.length - 1;
                counter = bornes[0];
                imp.numeroterPages(page + 1);
                while (page != pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, infoClientAvoir, Collections.emptyList(),
                            Collections.emptyList(), fileBarecode);
                    printCashierReceipt(oTPreenregistrement, imp, isReedit);

                    k = counter;
                    counter = bornes[pageCurrent + 1];

                    pageCurrent++;
                    lstDataFinal.clear();
                }
                if (page == pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, infoClientAvoir, generateDataSummaryVno,
                            generateCommentaire, fileBarecode);
                }
                printCashierReceipt(oTPreenregistrement, imp, isReedit);
                imprimerTicketMonnaieDeLaVente(oTPreenregistrement, printService, imprimante, officine, te, false);

            }
            tracerEdition(rest.service.ticket.EditionTicket.VENTE, oTPreenregistrement.getLgPREENREGISTREMENTID(),
                    duplicata);
            json.put("success", true);
            afficheurWellComeMessage();

        } catch (Exception e) {
            journaliserEchec(null, e);
            json.put("success", false).put("msg", messageEchecImpression(e)).put("sansImprimante",
                    printServiceInconnu(e));
        }
        return json;
    }

    private boolean printUniqueTicket() {
        try {
            TParameters p = getEntityManager().find(TParameters.class, Constant.KEY_NOMBRE_TICKETS_VNO);
            return Integer.valueOf(p.getStrVALUE()).compareTo(0) == 0;
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * Retour du 03/11 : une vente assurance avec une vente comptant liee (ligne cochee comptant) sort un ticket par
     * tiers-payant puis le ticket client combine ; le recu caisse n'est plus imprime en plus. Il reste sans vente liee,
     * en ticket unique (il est alors le seul ticket assurance) ou sans exemplaire tiers-payant.
     */
    static boolean recuCaisseAImprimer(TPreenregistrement vo, boolean printUniqueTicket, int nbTiersPayants) {
        boolean venteLiee = vo != null && StringUtils.isNotBlank(vo.getLgVENTELIEEID());
        return !venteLiee || printUniqueTicket || nbTiersPayants <= 0;
    }

    /** Tickets d'une vente liee : un par tiers-payant, plus le ticket combine. */
    static int ticketsVenteLiee(int nbTiersPayants) {
        return nbTiersPayants + 1;
    }

    /** Le ticket combine sortira-t-il ? (memes conditions que imprimerTicketCombine) */
    private boolean combineImprimable(TPreenregistrement vo) {
        try {
            if (vo == null || StringUtils.isBlank(vo.getLgVENTELIEEID())) {
                return false;
            }
            TPreenregistrement vno = getEntityManager().find(TPreenregistrement.class, vo.getLgVENTELIEEID());
            return vno != null && findByPkey(vo.getLgPREENREGISTREMENTID()) != null
                    && findByPkey(vno.getLgPREENREGISTREMENTID()) != null;
        } catch (RuntimeException e) {
            return false;
        }
    }

    private void print(ImpressionServiceImpl impressionService, TPreenregistrement oTPreenregistrement,
            List<TPreenregistrementCompteClientTiersPayent> listeVenteTiersPayants, boolean printUniqueTicket,
            MvtTransaction mvtTransaction, boolean isReedit) throws PrinterException {
        if (oTPreenregistrement.getIntPRICE() < 0) {
            impressionService.printTicketVente(1);
        } else {
            if (!printUniqueTicket) {
                for (TPreenregistrementCompteClientTiersPayent b : listeVenteTiersPayants) {
                    impressionService.printTicketVente(1);
                }
            }
            if (Objects.nonNull(mvtTransaction)) {
                // retour du 03/11 : avec une vente comptant liee, le ticket combine remplace le recu caisse
                if (recuCaisseAImprimer(oTPreenregistrement, printUniqueTicket, listeVenteTiersPayants.size())
                        || !combineImprimable(oTPreenregistrement)) {
                    // le ticket combine d'une vente liee sort aussi : il compte dans le total demande pour un avoir
                    printCashierReceipt(oTPreenregistrement, impressionService, isReedit,
                            (printUniqueTicket ? 0 : listeVenteTiersPayants.size())
                                    + (combineImprimable(oTPreenregistrement) ? copiesCombine(oTPreenregistrement)
                                            : 0));
                }
            } else {
                int copies = nbreDeCopiesOranges(oTPreenregistrement, 1);
                for (int i = 0; i < copies; i++) {
                    impressionService.printTicketVente(1);
                }
            }
        }
    }

    private void printCashierReceipt(TPreenregistrement oTPreenregistrement, ImpressionServiceImpl impressionService,
            boolean isReedit) throws PrinterException {
        printCashierReceipt(oTPreenregistrement, impressionService, isReedit, 0);
    }

    /** {@code dejaSortis} : exemplaires de ce ticket deja imprimes pour les organismes. */
    private void printCashierReceipt(TPreenregistrement oTPreenregistrement, ImpressionServiceImpl impressionService,
            boolean isReedit, int dejaSortis) throws PrinterException {
        int copies = isReedit ? 1 : nbreDeCopiesOranges(oTPreenregistrement, 1);
        if (!isReedit && Boolean.TRUE.equals(oTPreenregistrement.getBISAVOIR())
                && oTPreenregistrement.getIntPRICE() >= 0) {
            copies = exemplairesAvoir(copies, ticketsAvoir(), dejaSortis);
        }
        for (int i = 0; i < copies; i++) {
            impressionService.printTicketVente(1);

        }
    }

    @Override
    public JSONObject lunchPrinterForTicketVo(ClotureVenteParams clotureVenteParams) throws JSONException {
        JSONObject json = new JSONObject();
        int counter = produitsParPage();
        int k = 0;
        int page;
        int pageCurrent = 0;
        int diff;
        int counterConstante = counter;
        String title;
        List<String> lstDataFinal = new ArrayList<>();
        List<String> infotiersPayants;
        boolean isReedit = false;
        try {
            TPreenregistrement oTPreenregistrement = getEntityManager().find(TPreenregistrement.class,
                    clotureVenteParams.getVenteId());
            String id0 = clotureVenteParams.getVenteId();
            boolean printUniqueTicket = printUniqueTicket();
            MvtTransaction mvtTransaction = findByPkey(id0);
            if (mvtTransaction == null) {
                return refusVenteSansMouvement(oTPreenregistrement);
            }
            String fileBarecode = buildLineBarecode(oTPreenregistrement.getStrREFTICKET());
            TEmplacement te = oTPreenregistrement.getLgUSERID().getLgEMPLACEMENTID();
            boolean voirNumTicket = voirNumeroTicket();
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente();
            }
            TImprimante imprimante = findImprimanteByName(printService);
            TOfficine officine = findOfficine();
            if (voirNumTicket) {
                title = oTPreenregistrement.getStrREF();
            } else {
                title = oTPreenregistrement.getStrREFTICKET();
            }
            List<String> datas = generateData(oTPreenregistrement);
            List<TPreenregistrementCompteClientTiersPayent> listeVenteTiersPayants = listeVenteTiersPayantsByIdVente(
                    oTPreenregistrement.getLgPREENREGISTREMENTID());
            List<String> infoSellers = generateDataSeller(oTPreenregistrement);
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTypeTicket(Constant.ACTION_VENTE);
            brancherVente(imp, oTPreenregistrement, printService);
            imp.setShowCodeBar(true);
            imp.setEmplacement(te);
            imp.setOperation(oTPreenregistrement.getDtUPDATED());
            imp.setIntBegin(0);
            infotiersPayants = this.generateDataTiersPayant(oTPreenregistrement, listeVenteTiersPayants);
            title = title + " | Bon N°:: " + oTPreenregistrement.getStrREFBON();
            imp.setTitle("Ticket N° " + title);
            List<String> generateDataSummarys = recapVenteLiee(oTPreenregistrement,
                    generateDataSummaryVo(oTPreenregistrement, clotureVenteParams));
            List<String> commentaires = generateCommentaire(oTPreenregistrement, mvtTransaction);
            int[] bornes = bornesPages(datas, counter);
            if (bornes.length <= 1) {
                imp.buildTicket(datas, infoSellers, infotiersPayants, generateDataSummarys, commentaires, fileBarecode);
                print(imp, oTPreenregistrement, listeVenteTiersPayants, printUniqueTicket, mvtTransaction, isReedit);
                imprimerTicketCombine(oTPreenregistrement, printService, imprimante, officine, te,
                        exemplairesCombine(oTPreenregistrement, printUniqueTicket ? 0 : listeVenteTiersPayants.size(),
                                mvtTransaction != null && recuCaisseAImprimer(oTPreenregistrement, printUniqueTicket,
                                        listeVenteTiersPayants.size())));
                imprimerTicketMonnaieDeLaVente(oTPreenregistrement, printService, imprimante, officine, te, false);

            } else {
                page = bornes.length - 1;
                counter = bornes[0];
                imp.numeroterPages(page + 1);
                while (page != pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, infotiersPayants, Collections.emptyList(),
                            Collections.emptyList(), fileBarecode);
                    print(imp, oTPreenregistrement, listeVenteTiersPayants, printUniqueTicket, mvtTransaction,
                            isReedit);
                    k = counter;
                    counter = bornes[pageCurrent + 1];

                    pageCurrent++;
                    lstDataFinal.clear();
                }
                if (page == pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, infotiersPayants, generateDataSummarys, commentaires,
                            fileBarecode);
                }
                print(imp, oTPreenregistrement, listeVenteTiersPayants, printUniqueTicket, mvtTransaction, isReedit);
                imprimerTicketCombine(oTPreenregistrement, printService, imprimante, officine, te,
                        exemplairesCombine(oTPreenregistrement, printUniqueTicket ? 0 : listeVenteTiersPayants.size(),
                                mvtTransaction != null && recuCaisseAImprimer(oTPreenregistrement, printUniqueTicket,
                                        listeVenteTiersPayants.size())));
                imprimerTicketMonnaieDeLaVente(oTPreenregistrement, printService, imprimante, officine, te, false);

            }
            json.put("success", true);
            afficheurWellComeMessage();
        } catch (Exception e) {
            journaliserEchec(null, e);
            json.put("success", false).put("msg", messageEchecImpression(e)).put("sansImprimante",
                    printServiceInconnu(e));
        }
        return json;

    }

    /**
     * Monnaie d'une vente assurance (lot 3b) : avec un ticket monnaie, la monnaie remise, le restant du et le numero,
     * lus dans le ticket (jamais verse - paye) ; sinon la ligne « Monnaie » d'aujourd'hui. Sur une vente liee, ces
     * lignes sont retirees du ticket propre a la vente (recapVenteLiee) : elles vont sur le ticket client combine.
     */
    private void lignesMonnaieVo(List<String> datas, TPreenregistrement vente, int change) {
        Object[] t = vente == null ? null : ticketMonnaieDeLaVente(vente.getLgPREENREGISTREMENTID());
        if (t == null) {
            datas.add("Monnaie: ;     " + DateConverter.amountFormat((change >= 0 ? change : 0)) + "; F CFA;0");
            return;
        }
        datas.add(LIGNE_MONNAIE_REMISE + ": ;     " + DateConverter.amountFormat(((Number) t[3]).intValue())
                + "; F CFA;1");
        datas.add(LIGNE_MONNAIE_RESTANT_DUE + ": ;     " + DateConverter.amountFormat(((Number) t[4]).intValue())
                + "; F CFA;1");
        datas.add(LIGNE_TICKET_MONNAIE + ": ;     " + t[1] + "; ;0");
    }

    private List<String> generateDataSummaryVo(TPreenregistrement oPreenregistrement,
            ClotureVenteParams clotureVenteParams) {
        List<String> datas = new ArrayList<>();
        TTypeReglement reglement = oPreenregistrement.getLgREGLEMENTID().getLgMODEREGLEMENTID().getLgTYPEREGLEMENTID();
        List<VenteReglement> venteReglements = oPreenregistrement.getVenteReglements();
        String lgTyvente = oPreenregistrement.getLgTYPEVENTEID().getLgTYPEVENTEID();
        if (oPreenregistrement.getIntCUSTPART() == 0) {
            if (oPreenregistrement.getIntPRICEREMISE() > 0) {
                datas.add("* ;(-) " + DateConverter.amountFormat(oPreenregistrement.getIntPRICEREMISE()) + "; F CFA;1");
            }

            if (lgTyvente.equals(Constant.VENTE_ASSURANCE_ID) || lgTyvente.equals(Constant.VENTE_AVEC_CARNET)) {
                datas.add("Vente à terme: ;    " + DateConverter.amountFormat(clotureVenteParams.getPartTP())
                        + "; F CFA;1");
            } else {
                datas.add("Vente à terme: ;    " + DateConverter.amountFormat(clotureVenteParams.getTotalRecap())
                        + "; F CFA;1");
            }

        } else {
            Integer venteNet = oPreenregistrement.getIntCUSTPART();
            if (venteNet > 0) {
                venteNet = DateConverter.arrondiModuloOfNumber(oPreenregistrement.getIntCUSTPART(), 5);
            } else {
                venteNet = (-1) * DateConverter.arrondiModuloOfNumber(Math.abs(oPreenregistrement.getIntCUSTPART()), 5);
            }

            if (oPreenregistrement.getIntPRICEREMISE() > 0) {
                datas.add("* ;(-) " + DateConverter.amountFormat(oPreenregistrement.getIntPRICEREMISE()) + "; F CFA;1");
            }
            // La part client (intCUSTPART) est DEJA nette de la remise (le moteur de calcul la
            // deduit) : la re-deduire ici faisait passer le net du ticket en negatif - « Net à
            // payer : -2 » sur une vente assurance couverte a 100 % avec une petite remise. La
            // ligne « (-) remise » ci-dessus reste purement informative.
            int montantApayer = venteNet;
            datas.add("Net à payer: ;     " + DateConverter.amountFormat(Maths.arrondiModuloOfNumber(montantApayer, 5))
                    + "; F CFA;1");
            if (venteReglements.size() > 1) {
                for (VenteReglement vers : venteReglements) {
                    datas.add(vers.getTypeReglement().getStrNAME() + ": ;     "
                            + NumberUtils.formatIntToString(vers.getMontant()) + "; ;0");
                }

            } else {
                datas.add("Règlement: ;     " + reglement.getStrNAME() + "; ;0");
            }

            if (oPreenregistrement.getIntPRICE() >= 0) {

                datas.add("Montant Versé: ;     "
                        + DateConverter.amountFormat(Maths.arrondiModuloOfNumber(
                                montantVerseAfficheTicket(venteReglements, clotureVenteParams.getMontantRecu()), 5))
                        + "; F CFA;0");
                // Meme regle que pour le net : la part client est deja nette de la remise.
                final Integer change = clotureVenteParams.getMontantRecu()
                        - DateConverter.arrondiModuloOfNumber(oPreenregistrement.getIntCUSTPART(), 5);
                lignesMonnaieVo(datas, oPreenregistrement, change);

            }
        }
        if (estDiffere(oPreenregistrement, clotureVenteParams.getTypeRegleId())) {
            int du = Math.max(0, DateConverter.arrondiModuloOfNumber(
                    Math.max(0, oPreenregistrement.getIntCUSTPART() == null ? 0 : oPreenregistrement.getIntCUSTPART()),
                    5));
            Integer recu = clotureVenteParams.getMontantRecu();
            return ReglementTicket.differe(datas, Math.max(0, Math.min(recu == null ? 0 : recu, du)));
        }
        return datas;
    }

    private boolean isTauxZero(TPreenregistrement oPreenregistrement) {
        return oPreenregistrement.getTPreenregistrementCompteClientTiersPayentCollection().stream()
                .mapToInt(TPreenregistrementCompteClientTiersPayent::getIntPERCENT).sum() == 0;
    }

    private List<String> generateDataSummaryVo(TPreenregistrement oPreenregistrement,
            MvtTransaction clotureVenteParams) {
        List<String> datas = new ArrayList<>();
        TTypeReglement reglement = clotureVenteParams.getReglement();
        List<VenteReglement> venteReglements = oPreenregistrement.getVenteReglements();
        int remise = clotureVenteParams.getMontantRemise();
        String lgTyvente = oPreenregistrement.getLgTYPEVENTEID().getLgTYPEVENTEID();
        if (oPreenregistrement.getIntCUSTPART() == 0) {

            remise = Math.abs(remise);
            if (remise > 0) {
                datas.add("* ;(-) " + DateConverter.amountFormat(remise) + "; F CFA;1");
            }

            if (lgTyvente.equals(Constant.VENTE_ASSURANCE_ID) || lgTyvente.equals(Constant.VENTE_AVEC_CARNET)) {

                datas.add("Vente à terme: ;    " + DateConverter.amountFormat(clotureVenteParams.getMontantCredit())
                        + "; F CFA;1");
            } else {
                datas.add("Vente à terme: ;    " + DateConverter.amountFormat(clotureVenteParams.getMontantNet())
                        + "; F CFA;1");
            }

        } else {
            Integer venteNet = oPreenregistrement.getIntCUSTPART();
            if (remise > 0) {
                datas.add("* ;(-) " + DateConverter.amountFormat(remise) + "; F CFA;1");
            }
            if (venteNet >= 0) {
                venteNet = DateConverter.arrondiModuloOfNumber(venteNet, 5);
            } else {
                venteNet = (-1) * DateConverter.arrondiModuloOfNumber((-1) * venteNet, 5);
            }
            // La part client (intCUSTPART) est DEJA nette de la remise : le moteur de calcul la
            // deduit (part client = total - part tiers payant - remise). La re-deduire ici
            // faisait passer le net du ticket en negatif - « Net à payer : -2 » sur une vente
            // assurance couverte a 100 % avec une petite remise. La ligne « (-) remise »
            // ci-dessus reste purement informative.
            int montantApayer = venteNet;
            datas.add("Net à payer: ;     " + DateConverter.amountFormat(Maths.arrondiModuloOfNumber(montantApayer, 5))
                    + "; F CFA;1");
            if (venteReglements.size() > 1) {
                for (VenteReglement vers : venteReglements) {
                    datas.add(vers.getTypeReglement().getStrNAME() + ": ;     "
                            + NumberUtils.formatIntToString(vers.getMontant()) + "; ;0");
                }

            } else {
                datas.add("Règlement: ;     " + (reglement != null ? reglement.getStrNAME() : "-") + "; ;0");
            }

            if (oPreenregistrement.getIntPRICE() >= 0) {

                datas.add("Montant Versé: ;     " + DateConverter.amountFormat(Maths.arrondiModuloOfNumber(
                        montantVerseAfficheTicket(venteReglements, Math.abs(clotureVenteParams.getMontantVerse())), 5))
                        + "; F CFA;0");
                final Integer change = Math.abs(clotureVenteParams.getMontantVerse())
                        - Math.abs(clotureVenteParams.getMontantPaye());
                lignesMonnaieVo(datas, oPreenregistrement, change);

            }
        }
        if (estDiffere(oPreenregistrement, null)) {
            return ReglementTicket.differe(datas, especesDiffere(clotureVenteParams));
        }
        return datas;
    }

    @Override
    public JSONObject printerForTicket(String p, TUser user) throws JSONException {
        dataManager manager = new dataManager();
        manager.initEntityManager();
        TPreenregistrement tp = manager.getEm().find(TPreenregistrement.class, p);
        File f = buildBarecode(tp.getStrREFTICKET());
        Preenregistrement preenregistrement = new Preenregistrement(manager, user);
        try {
            preenregistrement.lunchPrinterForTicket(tp, (f != null) ? f.getAbsolutePath() : "");
        } catch (Exception e) {
        }
        return new JSONObject().put("success", true);
    }

    @Override
    public JSONObject ticketReglementDiffere(String idDossier) throws JSONException {
        JSONObject json = new JSONObject();
        List<String> infotiersPayants;
        try {
            TDossierReglement dossierReglement = getEntityManager().find(TDossierReglement.class, idDossier);
            List<TDossierReglementDetail> lstTDossierReglementDetail = getListeDossierReglementDetail(idDossier);
            int numbretiket = nombreExemplaireMvtCaisseTicket("KEY_TICKET_COUNT");
            MvtTransaction mvtTransaction = findByPkey(idDossier);
            TEmplacement emplacement = mvtTransaction.getMagasin();
            String num = DateConverter.getShortId(10);
            String fileBarecode = buildLineBarecode(num);
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente(ChoixImprimante.REGLEMENT);
            }
            TImprimante imprimante = findImprimanteByName();
            TOfficine officine = findOfficine();
            List<String> datas = generateData(lstTDossierReglementDetail, dossierReglement);
            List<String> infoSellers = generateDataOperateur(mvtTransaction.getUser());
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setEmplacement(emplacement);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTypeTicket(Constant.TICKET_REGLEMENT);
            brancherModele(imp, ModeleTicket.REGLEMENT_DIFFERE, printService);
            imp.setReferencePied(num);
            imp.setPiecesReglees(piecesReglees(lstTDossierReglementDetail, "Vente "));
            imp.setVentesReglees(ligneVentesReglees(dossierReglement, lstTDossierReglementDetail));
            imp.setShowCodeBar(true);
            imp.setOperation(dossierReglement.getDtCREATED());
            imp.setIntBegin(0);
            infotiersPayants = generateDataClient(findClientById(mvtTransaction.getOrganisme()));
            imp.setTitle("");
            boolean duplicata = titrerEdition(imp, rest.service.ticket.EditionTicket.REGLEMENT_DIFFERE, idDossier,
                    dossierReglement.getDtCREATED());
            imp.buildTicket(datas, infoSellers, infotiersPayants, generateDataSummary(dossierReglement, mvtTransaction),
                    Collections.emptyList(), fileBarecode);
            for (int i = 0; i < numbretiket; i++) {
                imp.printTicketVente(1);
            }
            tracerEdition(rest.service.ticket.EditionTicket.REGLEMENT_DIFFERE, idDossier, duplicata);
            json.put("success", true);
        } catch (Exception e) {
            journaliserEchec(null, e);
            json.put("success", false).put("msg", messageEchecImpression(e)).put("sansImprimante",
                    printServiceInconnu(e));
        }
        return json;
    }

    public List<TDossierReglementDetail> getListeDossierReglementDetail(String idDossier) {
        try {
            TypedQuery<TDossierReglementDetail> q = getEntityManager().createQuery(
                    "SELECT t FROM TDossierReglementDetail t WHERE t.lgDOSSIERREGLEMENTID.lgDOSSIERREGLEMENTID =?1",
                    TDossierReglementDetail.class);
            q.setParameter(1, idDossier);
            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    private List<String> generateData(List<TDossierReglementDetail> lstTDossierReglementDetail,
            TDossierReglement dossierReglement) {
        List<String> datas = new ArrayList<>();

        double amount;
        double reste;

        amount = dossierReglement.getDblAMOUNT();
        reste = dossierReglement.getDblMONTANTATTENDU() - amount;
        datas.add("NBRE DOSSIER(S);VERSE;RESTANT");
        datas.add(lstTDossierReglementDetail.size() + ";" + DateConverter.amountFormat((int) amount, ' ') + "F CFA;"
                + DateConverter.amountFormat((int) reste, ' ') + "F CFA");
        datas.add(" ; ; ");

        return datas;
    }

    public List<String> generateDataClient(TClient client) {
        List<String> datas = new ArrayList<>();
        datas.add("Client :: " + client.getStrFIRSTNAME() + " " + client.getStrLASTNAME());
        return datas;
    }

    public List<String> generateDataOperateur(TUser u) {
        List<String> datas = new ArrayList<>();
        datas.add(
                "Opérateur:: " + DataStringManager.subStringData(u.getStrFIRSTNAME(), 0, 1) + "." + u.getStrLASTNAME());
        return datas;
    }

    public List<String> generateDataSummary(TDossierReglement dossierReglement, MvtTransaction mvtTransaction) {
        List<String> datas = new ArrayList<>();
        datas.add("Net à payer: ;     "
                + DateConverter.amountFormat(
                        DateConverter.arrondiModuloOfNumber(dossierReglement.getDblMONTANTATTENDU().intValue(), 5))
                + "; F CFA;1");
        datas.add("Règlement: ;     " + mvtTransaction.getReglement().getStrNAME() + "; ;0");
        datas.add("Montant Versé: ;     "
                + DateConverter.amountFormat(DateConverter.arrondiModuloOfNumber(mvtTransaction.getMontantVerse(), 5))
                + "; F CFA;0");
        final Integer change = Math.abs(mvtTransaction.getMontantVerse()) - Math.abs(mvtTransaction.getMontantPaye());

        datas.add("Monnaie: ;     " + DateConverter.amountFormat((change >= 0 ? change : 0)) + "; F CFA;0");
        return datas;
    }

    public void lunchPrinterForTicketVo(TPreenregistrement oTPreenregistrement) {

        int counter = produitsParPage(), k = 0, page, pageCurrent = 0, diff, counterConstante = counter;
        String title;
        List<String> lstDataFinal = new ArrayList<>();
        List<String> infotiersPayants;

        try {

            MvtTransaction mvtTransaction = findByPkey(oTPreenregistrement.getLgPREENREGISTREMENTID());
            if (mvtTransaction == null) {
                refusVenteSansMouvement(oTPreenregistrement);
                return;
            }
            String fileBarecode = buildLineBarecode(oTPreenregistrement.getStrREFTICKET());
            TEmplacement te = oTPreenregistrement.getLgUSERID().getLgEMPLACEMENTID();
            boolean voirNumTicket = voirNumeroTicket();
            PrintService printService = findPrintService();
            TImprimante imprimante = findImprimanteByName(printService);
            TOfficine officine = findOfficine();
            if (voirNumTicket) {
                title = oTPreenregistrement.getStrREF();
            } else {
                title = oTPreenregistrement.getStrREFTICKET();
            }
            List<String> datas = generateData(oTPreenregistrement);
            List<TPreenregistrementCompteClientTiersPayent> listeVenteTiersPayants = listeVenteTiersPayantsByIdVente(
                    oTPreenregistrement.getLgPREENREGISTREMENTID());
            List<String> infoSellers = generateDataSeller(oTPreenregistrement);
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTypeTicket(Constant.ACTION_VENTE);
            brancherVente(imp, oTPreenregistrement, printService);
            imp.setShowCodeBar(true);
            imp.setEmplacement(te);
            imp.setOperation(oTPreenregistrement.getDtUPDATED());
            imp.setIntBegin(0);
            infotiersPayants = this.generateDataTiersPayant(oTPreenregistrement, listeVenteTiersPayants);
            title = title + " | Bon N°:: " + oTPreenregistrement.getStrREFBON();
            imp.setTitle("Ticket N° " + title);

            int[] bornes = bornesPages(datas, counter);
            if (bornes.length <= 1) {
                imp.buildTicket(datas, infoSellers, infotiersPayants,
                        recapVenteLiee(oTPreenregistrement, generateDataSummaryVo(oTPreenregistrement, mvtTransaction)),
                        generateCommentaire(oTPreenregistrement, mvtTransaction), fileBarecode);
                imp.printTicketVente(1);
                imprimerTicketCombine(oTPreenregistrement, printService, imprimante, officine, te);
            } else {
                page = bornes.length - 1;
                counter = bornes[0];
                imp.numeroterPages(page + 1);
                while (page != pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, infotiersPayants, Collections.emptyList(),
                            Collections.emptyList(), fileBarecode);
                    imp.printTicketVente(1);

                    k = counter;
                    counter = bornes[pageCurrent + 1];

                    pageCurrent++;
                    lstDataFinal.clear();
                }
                if (page == pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, infotiersPayants,
                            recapVenteLiee(oTPreenregistrement,
                                    generateDataSummaryVno(oTPreenregistrement, mvtTransaction)),
                            generateCommentaire(oTPreenregistrement, mvtTransaction), fileBarecode);
                }
                imp.printTicketVente(1);

            }

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }

    }

    private List<String> infoDepot(TPreenregistrement oTPreenregistrement) throws Exception {
        List<String> datas = new ArrayList<>();
        datas.add("Caissier(e):: "
                + DataStringManager.subStringData(oTPreenregistrement.getLgUSERCAISSIERID().getStrFIRSTNAME(), 0, 1)
                + "." + oTPreenregistrement.getLgUSERCAISSIERID().getStrLASTNAME() + "   |   " + "Vendeur:: "
                + DataStringManager.subStringData(oTPreenregistrement.getLgUSERVENDEURID().getStrFIRSTNAME(), 0, 1)
                + "." + oTPreenregistrement.getLgUSERVENDEURID().getStrLASTNAME());
        if (oTPreenregistrement.getBISCANCEL() || oTPreenregistrement.getIntPRICE() < 0) {
            datas.add("Annulée par :: "
                    + DataStringManager.subStringData(oTPreenregistrement.getLgUSERID().getStrFIRSTNAME(), 0, 1) + "."
                    + oTPreenregistrement.getLgUSERID().getStrLASTNAME());
        }
        TEmplacement oTEmplacement = getEntityManager().find(TEmplacement.class, oTPreenregistrement.getPkBrand());
        datas.add(oTEmplacement != null ? "Dépôt: " + oTEmplacement.getStrDESCRIPTION() : " ");
        datas.add("Client(e):: " + (oTEmplacement != null
                ? oTEmplacement.getStrFIRSTNAME() + " " + oTEmplacement.getStrLASTNAME()
                : oTPreenregistrement.getStrFIRSTNAMECUSTOMER() + " " + oTPreenregistrement.getStrLASTNAMECUSTOMER()));

        return datas;
    }

    @Override
    public JSONObject lunchPrinterForTicketDepot(String id) throws JSONException {
        JSONObject json = new JSONObject();
        int counter = produitsParPage(), k = 0, page, pageCurrent = 0, diff, counterConstante = counter;
        String title;
        List<String> lstDataFinal = new ArrayList<>();
        try {
            TPreenregistrement oTPreenregistrement = getEntityManager().find(TPreenregistrement.class, id);
            String id0 = id;
            MvtTransaction mvtTransaction = findByPkey(id0);
            if (mvtTransaction == null) {
                return refusVenteSansMouvement(oTPreenregistrement);
            }
            String fileBarecode = buildLineBarecode(oTPreenregistrement.getStrREFTICKET());
            TEmplacement te = oTPreenregistrement.getLgUSERID().getLgEMPLACEMENTID();
            boolean voirNumTicket = voirNumeroTicket();
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente();
            }
            TImprimante imprimante = findImprimanteByName(printService);
            TOfficine officine = findOfficine();
            if (voirNumTicket) {
                title = oTPreenregistrement.getStrREF();
            } else {
                title = oTPreenregistrement.getStrREFTICKET();
            }
            List<String> datas = generateData(oTPreenregistrement);
            List<String> infoSellers = infoDepot(oTPreenregistrement);
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTypeTicket(Constant.ACTION_VENTE);
            brancherVente(imp, oTPreenregistrement, printService);
            imp.setShowCodeBar(true);
            imp.setEmplacement(te);
            imp.setOperation(oTPreenregistrement.getDtUPDATED());
            imp.setIntBegin(0);
            imp.setTitle("Ticket N° " + title);
            boolean duplicata = titrerEdition(imp, rest.service.ticket.EditionTicket.DEPOT,
                    oTPreenregistrement.getLgPREENREGISTREMENTID(), oTPreenregistrement.getDtUPDATED());
            int[] bornes = bornesPages(datas, counter);
            if (bornes.length <= 1) {
                imp.buildTicket(datas, infoSellers, Collections.emptyList(),
                        generateDataSummaryDepot(oTPreenregistrement, mvtTransaction),
                        generateCommentaire(oTPreenregistrement, mvtTransaction), fileBarecode);
                if (oTPreenregistrement.getIntPRICE() < 0) {
                    imp.printTicketVente(1);
                } else {

                    imp.printTicketVente(1);
                }
            } else {
                page = bornes.length - 1;
                counter = bornes[0];
                imp.numeroterPages(page + 1);
                while (page != pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, Collections.emptyList(), Collections.emptyList(),
                            Collections.emptyList(), fileBarecode);
                    if (oTPreenregistrement.getIntPRICE() < 0) {
                        imp.printTicketVente(1);
                    } else {

                        imp.printTicketVente(1);
                    }

                    k = counter;
                    counter = bornes[pageCurrent + 1];

                    pageCurrent++;
                    lstDataFinal.clear();
                }
                if (page == pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, Collections.emptyList(),
                            generateDataSummaryDepot(oTPreenregistrement, mvtTransaction),
                            generateCommentaire(oTPreenregistrement, mvtTransaction), fileBarecode);
                }
                if (oTPreenregistrement.getIntPRICE() < 0) {
                    imp.printTicketVente(1);
                } else {

                    imp.printTicketVente(1);
                }

            }
            tracerEdition(rest.service.ticket.EditionTicket.DEPOT, oTPreenregistrement.getLgPREENREGISTREMENTID(),
                    duplicata);
            json.put("success", true);
        } catch (Exception e) {
            journaliserEchec(null, e);
            json.put("success", false).put("msg", messageEchecImpression(e)).put("sansImprimante",
                    printServiceInconnu(e));
        }
        return json;
    }

    public List<String> generateDataSummaryDepot(TPreenregistrement preenregistrement,
            MvtTransaction clotureVenteParams) {
        List<String> datas = new ArrayList<>();
        int remise = clotureVenteParams.getMontantRemise();
        remise = Math.abs(remise);
        if (remise > 0) {
            datas.add("* ;(-) " + DateConverter.amountFormat(remise) + "; F CFA;1");
        }
        datas.add(
                "Vente à terme: ;    " + DateConverter.amountFormat(clotureVenteParams.getMontantNet()) + "; F CFA;1");

        return datas;
    }

    public List<String> generateDataSummaryDepot(TPreenregistrement oPreenregistrement) {
        List<String> datas = new ArrayList<>();

        if (oPreenregistrement.getIntPRICEREMISE() > 0) {
            datas.add("* ;(-) " + DateConverter.amountFormat(oPreenregistrement.getIntPRICEREMISE()) + "; F CFA;1");
        }
        datas.add("Vente à terme: ;    "
                + DateConverter.amountFormat(oPreenregistrement.getIntPRICE() - oPreenregistrement.getIntPRICEREMISE())
                + "; F CFA;1");

        return datas;
    }

    @Override
    public JSONObject lunchPrinterForTicketDepot(ClotureVenteParams clotureVenteParams) throws JSONException {
        JSONObject json = new JSONObject();
        int counter = produitsParPage();
        int k = 0;
        int page;
        int pageCurrent = 0;
        int diff;
        int counterConstante = counter;
        String title;
        List<String> lstDataFinal = new ArrayList<>();
        try {
            TPreenregistrement oTPreenregistrement = getEntityManager().find(TPreenregistrement.class,
                    clotureVenteParams.getVenteId());
            String idVente = clotureVenteParams.getVenteId();
            MvtTransaction mvtTransaction = findByPkey(idVente);
            if (mvtTransaction == null) {
                return refusVenteSansMouvement(oTPreenregistrement);
            }
            String fileBarecode = buildLineBarecode(oTPreenregistrement.getStrREFTICKET());
            TEmplacement te = oTPreenregistrement.getLgUSERID().getLgEMPLACEMENTID();
            boolean voirNumTicket = voirNumeroTicket();
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente();
            }
            TImprimante imprimante = findImprimanteByName(printService);
            TOfficine officine = findOfficine();
            if (voirNumTicket) {
                title = oTPreenregistrement.getStrREF();
            } else {
                title = oTPreenregistrement.getStrREFTICKET();
            }
            List<String> datas = generateData(oTPreenregistrement);
            List<String> infoSellers = infoDepot(oTPreenregistrement);
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTypeTicket(Constant.ACTION_VENTE);
            brancherVente(imp, oTPreenregistrement, printService);
            imp.setShowCodeBar(true);
            imp.setEmplacement(te);
            imp.setOperation(oTPreenregistrement.getDtUPDATED());
            imp.setIntBegin(0);
            imp.setTitle("Ticket N° " + title);
            boolean duplicata = titrerEdition(imp, rest.service.ticket.EditionTicket.DEPOT,
                    oTPreenregistrement.getLgPREENREGISTREMENTID(), oTPreenregistrement.getDtUPDATED());
            List<String> generateDataSummarys = generateDataSummaryDepot(oTPreenregistrement);
            List<String> commentaires = generateCommentaire(oTPreenregistrement, mvtTransaction);
            int[] bornes = bornesPages(datas, counter);
            if (bornes.length <= 1) {
                imp.buildTicket(datas, infoSellers, Collections.emptyList(), generateDataSummarys, commentaires,
                        fileBarecode);
                print(imp, oTPreenregistrement);

            } else {
                page = bornes.length - 1;
                counter = bornes[0];
                imp.numeroterPages(page + 1);
                while (page != pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, Collections.emptyList(), Collections.emptyList(),
                            Collections.emptyList(), fileBarecode);

                    print(imp, oTPreenregistrement);
                    k = counter;
                    counter = bornes[pageCurrent + 1];

                    pageCurrent++;
                    lstDataFinal.clear();
                }
                if (page == pageCurrent) {
                    for (int i = k; i < counter; i++) {
                        lstDataFinal.add(datas.get(i));
                    }
                    imp.buildTicket(lstDataFinal, infoSellers, Collections.emptyList(), generateDataSummarys,
                            commentaires, fileBarecode);
                }
                print(imp, oTPreenregistrement);

            }
            tracerEdition(rest.service.ticket.EditionTicket.DEPOT, oTPreenregistrement.getLgPREENREGISTREMENTID(),
                    duplicata);
            json.put("success", true);
            afficheurWellComeMessage();
        } catch (Exception e) {
            journaliserEchec(null, e);
            json.put("success", false).put("msg", messageEchecImpression(e)).put("sansImprimante",
                    printServiceInconnu(e));
        }
        return json;

    }

    private void print(ImpressionServiceImpl imp, TPreenregistrement p) throws PrinterException {
        if (p.getIntPRICE() < 0) {
            imp.printTicketVente(1);
        } else {
            int copies = nbreDeCopiesOranges(p, 1);
            for (int i = 0; i < copies; i++) {
                imp.printTicketVente(1);
            }

        }
    }

    void afficheurWellComeMessage() {
        if (afficheurActif()) {
            try {
                Afficheur afficheur = Afficheur.getInstance();
                afficheur.affichage(DataStringManager.subStringData(findOfficine().getStrNOMABREGE(), 0, 20));
                afficheur.affichage(DataStringManager.subStringData("  BIENVENUE A VOUS", 0, 20));
            } catch (Exception e) {
            }
        }

    }

    public boolean voirNumeroTicket() {
        try {

            TParameters tp = getEntityManager().find(TParameters.class, Constant.KEY_SHOW_NUMERO_TICKET);
            return (Integer.parseInt(tp.getStrVALUE()) == 1);

        } catch (Exception e) {

            return false;
        }
    }

    public boolean afficheurActif() {

        try {
            TParameters tp = getEntityManager().find(TParameters.class, "KEY_ACTIVATE_DISPLAYER");
            return (tp != null && tp.getStrVALUE().trim().equals("1"));
        } catch (Exception e) {
            return false;
        }
    }

    public TOfficine findOfficine() {

        return getEntityManager().find(TOfficine.class, "1");

    }

    public PrintService findPrintService() {
        long t0 = System.nanoTime();
        try {
            PrintService parDefaut = imprimanteParDefaut();
            PrintService trouvee = parDefaut != null ? parDefaut : rest.service.ticket.ChoixImprimante.choisir(null,
                    imprimantesInstallees(), imprimantesDeclarees());
            if (parDefaut == null && trouvee != null) {
                signalerSecours(trouvee.getName());
            }
            // support du 18/11 (R1) : sinon, la seule imprimante reelle installee
            if (trouvee == null) {
                trouvee = imprimanteDeRepli();
            }
            MesureImpression.imprimante(trouvee != null ? trouvee.getName() : "aucune imprimante par défaut");
            return trouvee;
        } finally {
            MesureImpression.etape(MesureImpression.RECHERCHE_IMPRIMANTE, t0);
        }
    }

    /** Imprimante par defaut du serveur (aucune sous le compte systeme d'un service Windows). */
    protected PrintService imprimanteParDefaut() {
        return PrintServiceLookup.lookupDefaultPrintService();
    }

    protected PrintService[] imprimantesInstallees() {
        return PrintServiceLookup.lookupPrintServices(null, null);
    }

    protected List<String> imprimantesDeclarees() {
        return rest.service.ticket.ChoixImprimante.declarees(getEntityManager());
    }

    private static final java.util.Set<String> SECOURS_SIGNALES = java.util.concurrent.ConcurrentHashMap.newKeySet();

    /**
     * CAISSE11 (16/11) : une fois par imprimante, le journal dit que l'imprimante declaree remplace celle par defaut.
     */
    private static void signalerSecours(String nom) {
        if (SECOURS_SIGNALES.add(String.valueOf(nom))) {
            LOG.log(Level.INFO,
                    "Aucune imprimante par défaut sur le serveur : tickets imprimés sur l''imprimante déclarée {0}",
                    nom);
        }
    }

    /**
     * Retour support du 18/11 (CAISSE11) : Payara en service Windows, sous un compte sans imprimante par defaut. Seule
     * imprimante reelle installee : elle est prise ; sinon aucune (voir {@link ChoixImprimante}).
     */
    private PrintService imprimanteDeRepli() {
        try {
            PrintService[] services = imprimantesInstallees();
            List<String> noms = new ArrayList<>();
            for (PrintService s : services) {
                noms.add(s.getName());
            }
            String choisie = ChoixImprimante.choisir(null, noms);
            for (PrintService s : services) {
                if (s.getName().equals(choisie)) {
                    LOG.log(Level.INFO,
                            "Aucune imprimante par defaut pour le compte de Payara : seule imprimante installee prise ({0})",
                            choisie);
                    return s;
                }
            }
        } catch (RuntimeException e) {
            LOG.log(Level.FINE, "Liste des imprimantes illisible", e);
        }
        return null;
    }

    /**
     * Demande 65 (19/11) : le refus « Ticket non imprimé » ne vaut que pour une impression réelle sur l'imprimante du
     * serveur. L'aperçu (rapprochements) et l'image du ticket (mobile, borne) n'envoient rien à cette imprimante : ils
     * sont construits même sur un serveur qui n'en a aucune.
     */
    static boolean sansImprimante(PrintService printService) {
        return printService == null && APERCU.get() == null && PAPIER_IMAGE.get() == null;
    }

    /** Sans imprimante : la vente reste enregistree et l'ecran dit pourquoi, au lieu d'une erreur 500. */
    JSONObject imprimanteAbsente() {
        return imprimanteAbsente(ChoixImprimante.VENTE);
    }

    /** Réponse sans imprimante ; acquis : ce qui reste enregistré malgré le ticket non imprimé. */
    JSONObject imprimanteAbsente(String acquis) {
        int reelles = 0;
        try {
            for (PrintService s : PrintServiceLookup.lookupPrintServices(null, null)) {
                if (!ChoixImprimante.virtuelle(s.getName())) {
                    reelles++;
                }
            }
        } catch (RuntimeException e) {
            LOG.log(Level.FINE, "Liste des imprimantes illisible", e);
        }
        String msg = ChoixImprimante.message(job.PosteLocal.nomMachine(), reelles, acquis);
        LOG.log(Level.WARNING, "{0} (compte du service : {1})", new Object[] { msg, System.getProperty("user.name") });
        return new JSONObject().put("success", false).put("imprimanteAbsente", true).put("msg", msg);
    }

    public TImprimante findImprimanteByName() {
        return findImprimanteByName(findPrintService());
    }

    /** Meme recherche, avec le service d'impression deja trouve (evite une seconde interrogation du spouleur). */
    public TImprimante findImprimanteByName(PrintService printService) {

        try {

            Query qry = getEntityManager().createQuery("SELECT t FROM TImprimante t WHERE t.strNAME = ?1 ")
                    .setParameter(1, printService.getName());
            qry.setMaxResults(1);
            return (TImprimante) qry.getSingleResult();

        } catch (Exception e) {
            return null;
        }

    }

    @Override
    public JSONObject ticketReglementCarnet(String idDossier) throws JSONException {
        JSONObject json = new JSONObject();

        try {
            TDossierReglement dossierReglement = getEntityManager().find(TDossierReglement.class, idDossier);
            List<TDossierReglementDetail> lstTDossierReglementDetail = getListeDossierReglementDetail(idDossier);
            int numbretiket = nombreExemplaireMvtCaisseTicket("KEY_TICKET_COUNT");
            MvtTransaction mvtTransaction = findByPkey(idDossier);
            TEmplacement emplacement = mvtTransaction.getMagasin();
            String num = DateConverter.getShortId(10);
            String fileBarecode = buildLineBarecode(num);
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente(ChoixImprimante.REGLEMENT);
            }
            TImprimante imprimante = findImprimanteByName();
            TOfficine officine = findOfficine();
            List<String> datas = generateData(lstTDossierReglementDetail, dossierReglement);
            List<String> infoSellers = generateDataOperateur(mvtTransaction.getUser());
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setEmplacement(emplacement);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTypeTicket(Constant.TICKET_REGLEMENT_CARNET_DEPOT);
            brancherModele(imp, ModeleTicket.REGLEMENT_CARNET_DEPOT, printService);
            imp.setReferencePied(num);
            imp.setShowCodeBar(true);
            imp.setOperation(dossierReglement.getDtCREATED());
            imp.setIntBegin(0);
            List<String> infotiersPayants = generateDataTiersPayant(findTiersPayantById(mvtTransaction.getOrganisme()));
            imp.setTitle("");
            imp.buildTicket(datas, infoSellers, infotiersPayants, generateDataSummary(dossierReglement, mvtTransaction),
                    Collections.emptyList(), fileBarecode);
            for (int i = 0; i < numbretiket; i++) {
                imp.printTicketVente(1);
            }
            json.put("success", true);
        } catch (Exception e) {
            journaliserEchec(null, e);
            json.put("success", false).put("msg", messageEchecImpression(e)).put("sansImprimante",
                    printServiceInconnu(e));
        }
        return json;
    }

    public List<String> generateDataTiersPayant(TTiersPayant payant) {
        List<String> datas = new ArrayList<>();
        datas.add("Tiers-payant :: " + payant.getStrFULLNAME());
        return datas;
    }

    private Optional<Integer> findOrangeNumberOfTicket() {
        try {
            return Optional.ofNullable(Integer.valueOf(this.getEntityManager()
                    .find(TParameters.class, Constant.KEY_NOMBRE_TICKET_OTHER_ESPECE).getStrVALUE()));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Optional.empty();
        }
    }

    private static boolean payeeParMobile(TPreenregistrement p) {
        return p != null && p.getVenteReglements().stream()
                .anyMatch(r -> CommonUtils.isMobileTypeReglement(r.getTypeReglement().getLgTYPEREGLEMENTID()));
    }

    private static boolean partMobileMoney(TPreenregistrement p) {
        return p != null && p.getVenteReglements().stream()
                .anyMatch(r -> util.MobileMoney.est(r.getTypeReglement().getLgTYPEREGLEMENTID()));
    }

    /**
     * Plan du 23/12, point 5 : le ticket client combine d'une vente liee est son ticket de caisse. A la cloture, une
     * partie payee par mobile money (sur l'une ou l'autre vente) lui donne le nombre d'exemplaires du parametre ;
     * jamais moins d'un, comme avant.
     */
    private int exemplairesCombine(TPreenregistrement vo, int organismes, boolean recu) {
        if (vo == null || StringUtils.isBlank(vo.getLgVENTELIEEID())) {
            return 1;
        }
        TPreenregistrement vno = getEntityManager().find(TPreenregistrement.class, vo.getLgVENTELIEEID());
        /*
         * plan du 27/12, point 6 : le ticket combine remplace le recu de caisse, il complete donc le total demande pour
         * un avoir (sur l'une ou l'autre vente) ; le recu, s'il sort, l'a deja complete
         */
        boolean avoirVo = Boolean.TRUE.equals(vo.getBISAVOIR());
        boolean avoirVno = vno != null && Boolean.TRUE.equals(vno.getBISAVOIR());
        return exemplairesCombine(copiesCombine(vo), avoirVo || avoirVno ? ticketsAvoir() : 0, organismes,
                recu ? nbreDeCopiesOranges(vo, 1) : 0, recu && avoirVo);
    }

    /** Exemplaires du ticket combine sans avoir. Mobile money seulement : payeeParMobile compte aussi la carte. */
    private int copiesCombine(TPreenregistrement vo) {
        boolean mobile = partMobileMoney(vo)
                || partMobileMoney(getEntityManager().find(TPreenregistrement.class, vo.getLgVENTELIEEID()));
        return mobile ? Math.max(1, findOrangeNumberOfTicket().orElse(1)) : 1;
    }

    static int exemplairesCombine(int copies, int voulus, int organismes, int recus, boolean recuComplete) {
        return recuComplete ? copies : exemplairesAvoir(copies, voulus, organismes + recus);
    }

    /**
     * Plan du 27/12, point 6 : une vente avec avoir sort {@code voulus} tickets AU TOTAL, exemplaires des organismes
     * compris ; jamais moins de recus qu'une vente ordinaire.
     */
    static int exemplairesAvoir(int copies, int voulus, int dejaSortis) {
        return Math.max(copies, voulus - dejaSortis);
    }

    private int ticketsAvoir() {
        try {
            return Integer.parseInt(
                    getEntityManager().find(TParameters.class, Constant.KEY_NOMBRE_TICKETS_AVOIR).getStrVALUE().trim());
        } catch (RuntimeException e) {
            return 2;
        }
    }

    /**
     * Plan du 27/12, point 6 : ticket de validation d'un avoir, produits remis au client (quantites en avoir gardees a
     * la cloture, int_AVOIR_INITIAL).
     */
    @Override
    public JSONObject imprimerTicketAvoirValide(String venteId) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement v = venteId == null ? null : getEntityManager().find(TPreenregistrement.class, venteId);
            List<TPreenregistrementDetail> remis = v == null || v.getDtCLOTUREAVOIR() == null ? Collections.emptyList()
                    : listeVenteByIdVente(venteId).stream()
                            .filter(d -> d.getIntAVOIRINITIAL() != null && d.getIntAVOIRINITIAL() > 0)
                            .sorted(Comparator.comparing(TPreenregistrementDetail::getDtCREATED))
                            .collect(Collectors.toList());
            if (remis.isEmpty()) {
                return json.put("success", false).put("msg", "Aucun avoir validé pour cette vente.");
            }
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente();
            }
            List<String> datas = new ArrayList<>();
            datas.add("Vente: ;" + (voirNumeroTicket() ? v.getStrREF() : v.getStrREFTICKET()) + "; ");
            datas.add(
                    "Vente du: ;" + new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(v.getDtCREATED()) + "; ");
            int total = 0;
            for (TPreenregistrementDetail d : remis) {
                total += d.getIntAVOIRINITIAL();
                datas.add(d.getLgFAMILLEID().getStrDESCRIPTION().toUpperCase().replace(';', ' ') + ": ;"
                        + d.getIntAVOIRINITIAL() + "; ");
            }
            datas.add("Total remis au client: ;" + total + "; ");
            datas.add("Validé par: ;" + DataStringManager.subStringData(v.getLgUSERID().getStrFIRSTNAME(), 0, 1) + "."
                    + v.getLgUSERID().getStrLASTNAME() + "; ");
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(findImprimanteByName(printService));
            imp.setEmplacement(v.getLgUSERID().getLgEMPLACEMENTID());
            imp.setOfficine(findOfficine());
            imp.setService(printService);
            imp.setTypeTicket(Constant.ACTION_OTHER);
            brancherModele(imp, ModeleTicket.MOUVEMENT_CAISSE, printService);
            imp.setShowCodeBar(true);
            imp.setOperation(v.getDtCLOTUREAVOIR());
            imp.setIntBegin(0);
            imp.setTitle("Avoir validé");
            imp.buildTicket(datas, Collections.emptyList(), Collections.emptyList(), Collections.emptyList(),
                    Collections.emptyList(), buildLineBarecode(v.getStrREFTICKET()));
            imp.printTicketVente(1);
            json.put("success", true);
        } catch (PrinterException | RuntimeException e) {
            journaliserEchec(null, e);
            json.put("success", false).put("msg", messageEchecImpression(e)).put("sansImprimante",
                    printServiceInconnu(e));
        }
        return json;
    }

    private int nbreDeCopiesOranges(TPreenregistrement p, int copies) {
        if (payeeParMobile(p)) {
            return findOrangeNumberOfTicket().orElse(copies);

        }
        return copies;
    }

    @Override
    public JSONObject ticketZ(Params params) {
        JSONObject json = new JSONObject();
        try {
            Set<TicketZDTO> tickets = dataPerUser(params);
            LinkedList<String> body = buildBody(tickets);
            LinkedList<String> footer = buildFooter(tickets);

            if (tickets.isEmpty()) {
                return json.put("success", false).put("msg",
                        "Aucune donnée trouvée . Veuillez choisir une autre option");
            }
            ImpressionServiceImpl serviceImpression = new ImpressionServiceImpl();
            TEmplacement emplacement = params.getOperateur().getLgEMPLACEMENTID();
            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente(ChoixImprimante.TICKET_Z);
            }
            TImprimante imprimante = findImprimanteByName();
            TOfficine officine = findOfficine();
            serviceImpression.setEmplacement(emplacement);
            serviceImpression.setDatas(new ArrayList<>());
            serviceImpression.setOperation(new Date());
            serviceImpression.setOperationLocalTime(LocalDateTime.now());
            serviceImpression.setSubtotal(new ArrayList<>());
            serviceImpression.setInfoTiersPayants(new ArrayList<>());
            serviceImpression.setTitle(getTicketZTitle(params));
            serviceImpression.setInfoSellers(new ArrayList<>());
            serviceImpression.setCommentaires(new ArrayList<>());
            serviceImpression.setShowCodeBar(false);
            serviceImpression.setOTImprimante(imprimante);
            serviceImpression.setOfficine(officine);
            serviceImpression.setService(printService);
            printTicketZ(serviceImpression, body, footer);

            return json.put("success", true).put("msg", "Opération effectuée ");
        } catch (PrinterException | RuntimeException e) {
            journaliserEchec(null, e);
            return json.put("success", false)
                    .put("msg", printServiceInconnu(e) ? MSG_SANS_IMPRIMANTE : "Erreur du serveur")
                    .put("sansImprimante", printServiceInconnu(e));

        }
    }

    private void printTicketZ(ImpressionServiceImpl serviceImpression, LinkedList<String> body,
            LinkedList<String> footer) throws PrinterException {

        brancherModele(serviceImpression, ModeleTicket.TICKET_Z, serviceImpression.getService());
        if (serviceImpression.nouveauModele()) {
            /* nouveau modele : un seul travail, decoupe en pages par le rendu ; l'ancien ticket Z en secours */
            LinkedList<String> tout = new LinkedList<>(body);
            tout.addAll(footer);
            serviceImpression.setTypeTicket(Constant.TICKET_ZZ);
            serviceImpression.setTicketZdatas(tout);
            serviceImpression.setDatas(tout);
            serviceImpression.printTicketVente(1);
            return;
        }
        int bodySize = body.size();
        int size = bodySize + footer.size();
        int breaking = breakingTicketZParam();

        if (size <= breaking) {

            body.addAll(footer);
            serviceImpression.setTypeTicket(Constant.TICKET_ZZ);
            serviceImpression.setTicketZdatas(body);
            serviceImpression.printTicketVente(1);
        } else {
            int counter = breaking;

            int k = 0;
            int page = (int) (Math.ceil(Double.valueOf(bodySize) / counter));

            int begin = 0;
            while (k < page) {
                if (bodySize <= counter) {
                    serviceImpression.setTypeTicket(Constant.TICKET_ZZ);
                    serviceImpression.setTicketZdatas(body);
                } else {
                    serviceImpression.setTypeTicket(Constant.TICKET_Z);
                    int rest = bodySize - begin;
                    if (rest < bodySize) {

                        serviceImpression.setDatas(body.subList(begin, counter));
                    } else if (rest == bodySize) {
                        serviceImpression.setDatas(body.subList(begin, rest - 1));
                    } else {
                        serviceImpression.setDatas(body.subList(begin, bodySize - 1));
                    }

                }
                serviceImpression.printTicketVente(1);
                k++;
                begin += breaking;
                counter += breaking;

            }
            serviceImpression.setTypeTicket(Constant.TICKET_Z);
            serviceImpression.setDatas(footer);
            serviceImpression.printTicketVente(1);
        }

    }

    private String getTicketZTitle(Params params) {
        LocalDate dtStart = LocalDate.parse(params.getDtStart());
        LocalDate dtEnd = LocalDate.parse(params.getDtEnd());
        String dtTitle = dtStart.format(DateTimeFormatter.ofPattern("dd/MM/YYYY"));
        String title;
        if (Objects.equals(params.getDtStart(), params.getDtEnd())) {
            if (StringUtils.isAllEmpty(params.getHrEnd(), params.getHrStart())) {
                if (dtStart.isEqual(LocalDate.now())) {
                    title = "TICKET Z DU " + dtTitle + "  A  "
                            + LocalDateTime.now().format(DateTimeFormatter.ofPattern("HH:mm"));
                } else {

                    title = "TICKET Z DU " + dtTitle;

                }
            } else if (StringUtils.isEmpty(params.getHrStart())) {
                title = "TICKET Z DU " + dtTitle + " AU " + dtEnd.format(DateTimeFormatter.ofPattern("dd/MM/YYYY"))
                        + " A  " + LocalTime.parse(params.getHrEnd()).format(DateTimeFormatter.ofPattern("HH:mm"));
            } else if (StringUtils.isEmpty(params.getHrEnd())) {
                title = "TICKET Z DU " + dtTitle + "  A  "
                        + LocalTime.parse(params.getHrStart()).format(DateTimeFormatter.ofPattern("HH:mm")) + " AU "
                        + dtEnd.format(DateTimeFormatter.ofPattern("dd/MM/YYYY"));
            } else {
                title = "TICKET Z DU " + dtTitle + "  A  "
                        + LocalTime.parse(params.getHrStart()).format(DateTimeFormatter.ofPattern("HH:mm")) + " AU "
                        + dtEnd.format(DateTimeFormatter.ofPattern("dd/MM/YYYY")) + " A  "
                        + LocalTime.parse(params.getHrEnd()).format(DateTimeFormatter.ofPattern("HH:mm"));
            }

        } else {
            if (StringUtils.isAllEmpty(params.getHrEnd(), params.getHrStart())) {
                title = "TICKET Z DU " + dtTitle + " AU " + dtEnd.format(DateTimeFormatter.ofPattern("dd/MM/YYYY"));
            } else {
                if (StringUtils.isEmpty(params.getHrStart())) {
                    title = "TICKET Z DU " + dtTitle + " AU " + dtEnd.format(DateTimeFormatter.ofPattern("dd/MM/YYYY"))
                            + " A  " + LocalTime.parse(params.getHrEnd()).format(DateTimeFormatter.ofPattern("HH:mm"));
                } else if (StringUtils.isEmpty(params.getHrEnd())) {
                    title = "TICKET Z DU " + dtTitle + "  A  "
                            + LocalTime.parse(params.getHrStart()).format(DateTimeFormatter.ofPattern("HH:mm")) + " AU "
                            + dtEnd.format(DateTimeFormatter.ofPattern("dd/MM/YYYY"));
                } else {
                    title = "TICKET Z DU " + dtTitle + "  A  "
                            + LocalTime.parse(params.getHrStart()).format(DateTimeFormatter.ofPattern("HH:mm")) + " AU "
                            + dtEnd.format(DateTimeFormatter.ofPattern("dd/MM/YYYY")) + " A  "
                            + LocalTime.parse(params.getHrEnd()).format(DateTimeFormatter.ofPattern("HH:mm"));
                }
            }

        }
        return title;
    }

    private void updateParameters(TypedQuery<?> q, Params params) {

        LocalDateTime dtStart = LocalDate.parse(params.getDtStart(), DateTimeFormatter.ISO_DATE)
                .atTime(LocalTime.parse(params.getHrStart()));
        LocalDateTime dtEnd = LocalDate.parse(params.getDtEnd(), DateTimeFormatter.ISO_DATE)
                .atTime(LocalTime.parse(params.getHrEnd().concat(":59")));
        q.setParameter("empl", params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID());
        /*
         * Retour du 14/10 (Ticket Z : 1,6 a 3,4 s sur 3 ans de donnees) : la date est comparee directement, sans
         * TIMESTAMP(o.createdAt) qui empechait l'usage de l'index (emplacement, date) et faisait relire toute la table.
         * Les requetes chargent aussi la vente de chaque mouvement (JOIN FETCH) : une requete par vente avant (663 pour
         * une journee).
         */
        q.setParameter("dtStart", dtStart);
        q.setParameter("dtEnd", dtEnd);
        if (StringUtils.isNotEmpty(params.getUserId()) && !"ALL".equals(params.getUserId())) {
            q.setParameter("userId", params.getUserId());
        }
    }

    /**
     * Champs des mouvements lus par le ticket Z, sans la vente.
     *
     * <p>
     * Retour du 25/10 (ticket Z lent : 30 s pour 24 jours sur une base reelle). Les requetes chargeaient chaque
     * mouvement ENTIER, avec sa vente (JOIN FETCH) et, derriere elle, toutes les associations EAGER de la vente
     * (reglement, client, ayant droit, medecin...) : 17 500 ventes reconstruites pour un mois, dont le ticket Z ne lit
     * rien. Il ne se sert que des montants, du mode de reglement, du type de mouvement de caisse, du caissier et de
     * l'identifiant de la vente : ce sont les seules colonnes lues. Le mode de reglement, le type de mouvement et le
     * caissier restent des entites (tables de reference, lues une fois par identifiant). Les memes conditions, les
     * memes lignes : seul le chargement change.
     */
    private static final String MOUVEMENTS_TICKET_Z = "SELECT o.uuid, o.pkey, o.montant, o.montantRegle,"
            + " o.montantRestant, o.montantCredit, o.typeTransaction, r, t, c, o.montantNet FROM MvtTransaction o"
            + " LEFT JOIN o.reglement r LEFT JOIN o.tTypeMvtCaisse t JOIN o.caisse c";

    private static List<MvtTransaction> mouvementsTicketZ(List<Object[]> lignes) {
        List<MvtTransaction> mouvements = new ArrayList<>(lignes.size());
        for (Object[] l : lignes) {
            MvtTransaction m = new MvtTransaction();
            m.setUuid((String) l[0]);
            m.setPkey((String) l[1]);
            m.setMontant((Integer) l[2]);
            m.setMontantRegle((Integer) l[3]);
            m.setMontantRestant((Integer) l[4]);
            m.setMontantCredit((Integer) l[5]);
            m.setTypeTransaction((TypeTransaction) l[6]);
            m.setReglement((TTypeReglement) l[7]);
            m.settTypeMvtCaisse((TTypeMvtCaisse) l[8]);
            m.setCaisse((TUser) l[9]);
            m.setMontantNet(l.length > 10 ? (Integer) l[10] : null);
            mouvements.add(m);
        }
        return mouvements;
    }

    List<MvtTransaction> ticketZVenteData(Params params) {
        String sql = MOUVEMENTS_TICKET_Z
                + " WHERE o.createdAt BETWEEN :dtStart AND :dtEnd AND o.checked=TRUE AND o.magasin.lgEMPLACEMENTID=:empl AND  o.typeTransaction IN :typetransac {userId} AND EXISTS (SELECT p.lgPREENREGISTREMENTDETAILID FROM TPreenregistrementDetail p WHERE p.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = o.pkey) ";

        try {
            TypedQuery<Object[]> q = getEntityManager().createQuery(replaceSql(params, sql), Object[].class);
            q.setParameter("typetransac", EnumSet.of(TypeTransaction.VENTE_COMPTANT, TypeTransaction.VENTE_CREDIT));
            updateParameters(q, params);
            return mouvementsTicketZ(q.getResultList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    List<MvtTransaction> ticketZSortieData(Params params) {
        String sql = MOUVEMENTS_TICKET_Z
                + " WHERE o.createdAt BETWEEN :dtStart AND :dtEnd AND o.checked=TRUE AND o.magasin.lgEMPLACEMENTID=:empl AND  o.typeTransaction=:typetransac {userId}";

        try {
            TypedQuery<Object[]> q = getEntityManager().createQuery(replaceSql(params, sql), Object[].class);
            q.setParameter("typetransac", TypeTransaction.SORTIE);
            updateParameters(q, params);
            return mouvementsTicketZ(q.getResultList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private String replaceSql(Params params, String sql) {
        if (StringUtils.isNotEmpty(params.getUserId()) && !"ALL".equals(params.getUserId())) {
            return sql.replace("{userId}", " AND o.caisse.lgUSERID=:userId");
        } else {
            return sql.replace("{userId}", "");
        }

    }

    List<MvtTransaction> ticketZEntreesData(Params params) {
        String sql = MOUVEMENTS_TICKET_Z
                + " WHERE o.createdAt BETWEEN :dtStart AND :dtEnd AND o.checked=TRUE AND o.magasin.lgEMPLACEMENTID=:empl AND  o.typeTransaction=:typetransac {userId}";

        try {
            TypedQuery<Object[]> q = getEntityManager().createQuery(replaceSql(params, sql), Object[].class);
            q.setParameter("typetransac", TypeTransaction.ENTREE);
            updateParameters(q, params);
            return mouvementsTicketZ(q.getResultList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private void updateTicket(TicketZDTO ticket, List<VenteReglement> venteReglements) {
        for (VenteReglement b : venteReglements) {
            String typeReglement = b.getTypeReglement().getLgTYPEREGLEMENTID();
            int montant = b.getMontant();
            switch (typeReglement) {
            case DateConverter.MODE_ESP:
                ticket.setTotalEsp(ticket.getTotalEsp() + montant);
                break;
            case DateConverter.MODE_VIREMENT:
                ticket.setTotalVirement(montant + ticket.getTotalVirement());

                break;
            case DateConverter.MODE_CHEQUE:
                ticket.setTotalCheque(montant + ticket.getTotalCheque());

                break;
            case DateConverter.MODE_CB:
                ticket.setTotalCB(montant + ticket.getTotalCB());

                break;
            case DateConverter.MODE_MOOV:
                ticket.setMontantMoov(montant + ticket.getMontantMoov());
                break;
            case DateConverter.MODE_MTN:
                ticket.setMontantMtn(montant + ticket.getMontantMtn());
                break;
            case DateConverter.TYPE_REGLEMENT_ORANGE:
                ticket.setMontantOrange(montant + ticket.getMontantOrange());
                break;
            case DateConverter.MODE_WAVE:
                ticket.setMontantWave(montant + ticket.getMontantWave());
                break;
            case DateConverter.MODE_DJAMO:
                ticket.setMontantDjamo(montant + ticket.getMontantDjamo());
                break;
            case DateConverter.MODE_REGL_DIFFERE:
                ticket.setDiffere(montant + ticket.getDiffere());
                break;
            default:
                /* mobile money cree par l'officine, ou points fidelite : une ligne a son nom */
                if (util.MobileMoney.est(typeReglement) || FideliteService.TYPE_REGLEMENT.equals(typeReglement)
                        || rest.service.ticketmonnaie.TicketMonnaieRegles.MODE_REGLEMENT.equals(typeReglement)) {
                    TicketZDTO.AutreMobile autre = ticket.autreMobile(typeReglement, b.getTypeReglement().getStrNAME());
                    autre.setVente(autre.getVente() + montant);
                }
                break;
            }
        }
    }

    /**
     * Ventile, par caissier et par depot, la part des encaissements qui vient d'une vente jouee dans un depot
     * d'extension. UNE seule requete pour tout le ticket.
     *
     * <p>
     * La premiere version parcourait les entites ({@code mvt.getPreenregistrement().getEmplacementVente()}), ce qui
     * forcait un chargement par vente : mesure sur 300 ventes, 2 a 4 secondes pour un ticket Z qui doit etre
     * instantane, et bien davantage sur une vraie journee. L'agregat ci-dessous coute une requete, quel que soit le
     * nombre de ventes.
     *
     * <p>
     * L'argent de ces ventes est dans le tiroir du caissier et compte donc dans ses totaux : on ne touche a aucun
     * total, on ajoute une lecture.
     */
    private void ventilerVentesEnDepot(Set<TicketZDTO> tickets, Params params) {
        if (tickets == null || tickets.isEmpty()) {
            return;
        }
        try {
            StringBuilder sql = new StringBuilder("SELECT m.caisse AS caissier, e.str_NAME AS depot,"
                    + " COALESCE(SUM(m.montantRegle), 0) AS montant" + " FROM mvttransaction m"
                    + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = m.pkey"
                    + " JOIN t_emplacement e ON e.lg_EMPLACEMENT_ID = p.lg_EMPLACEMENT_VENTE_ID"
                    + " WHERE m.createdAt BETWEEN ?1 AND ?2 AND m.checked = TRUE"
                    + " AND m.lg_EMPLACEMENT_ID = ?3 AND m.typeTransaction IN (?4, ?5)");
            boolean unSeulUtilisateur = StringUtils.isNotEmpty(params.getUserId()) && !"ALL".equals(params.getUserId());
            if (unSeulUtilisateur) {
                sql.append(" AND m.caisse = ?6");
            }
            sql.append(" GROUP BY m.caisse, e.str_NAME");
            LocalDateTime debut = LocalDate.parse(params.getDtStart(), DateTimeFormatter.ISO_DATE)
                    .atTime(LocalTime.parse(params.getHrStart()));
            LocalDateTime fin = LocalDate.parse(params.getDtEnd(), DateTimeFormatter.ISO_DATE)
                    .atTime(LocalTime.parse(params.getHrEnd().concat(":59")));
            javax.persistence.Query q = getEntityManager().createNativeQuery(sql.toString(), Tuple.class)
                    .setParameter(1, java.sql.Timestamp.valueOf(debut)).setParameter(2, java.sql.Timestamp.valueOf(fin))
                    .setParameter(3, params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID())
                    .setParameter(4, TypeTransaction.VENTE_COMPTANT.ordinal())
                    .setParameter(5, TypeTransaction.VENTE_CREDIT.ordinal());
            if (unSeulUtilisateur) {
                q.setParameter(6, params.getUserId());
            }
            for (Object o : q.getResultList()) {
                Tuple t = (Tuple) o;
                String caissier = t.get("caissier", String.class);
                String depot = t.get("depot", String.class);
                Number montant = (Number) t.get("montant");
                for (TicketZDTO ticket : tickets) {
                    if (ticket.getUserId() != null && ticket.getUserId().equals(caissier)) {
                        ticket.ajouterVenteEnDepot(depot, montant == null ? 0L : montant.longValue());
                    }
                }
            }
        } catch (Exception e) {
            // Une ventilation illisible ne doit jamais empecher l'edition du ticket Z : le caissier doit
            // pouvoir fermer sa caisse.
            LOG.log(Level.WARNING, "ventilation des ventes en depot du ticket Z", e);
        }
    }

    /**
     * Differe porte au ticket Z par un mouvement de vente regle en especes : son reste du, SIGNE.
     *
     * <p>
     * Defaut du 20/12 (point 2, soupconne par Codex, confirme par caisse/test-ticketz-annulation-lendemain-2012.js) :
     * seul un reste positif comptait. L'annulation un autre jour d'une vente differee cree, a sa date, une
     * contre-ecriture au reste negatif que la balance compte : le Z ne la voyait pas (J+1 : 0 au Z, -16 050 a la
     * balance ; J..J+1 : 16 050 de differe au Z pour des ventes annulees). Les contre-ecritures du jour meme, des
     * modifications et des annulations datees sont decochees (checked = false) et n'entrent pas dans le Z.
     */
    static long differeEspeces(TypeTransaction typeTransaction, String typeMvtCaisseId, Integer montantRestant) {
        long differe = 0;
        boolean mouvementRegleDiff = typeTransaction == TypeTransaction.VENTE_COMPTANT
                && DateConverter.MVT_REGLE_DIFF.equals(typeMvtCaisseId);
        if (mouvementRegleDiff) {
            differe += montantRestant == null ? 0 : montantRestant;
        }
        /*
         * Contre-verification Codex du 20/12 : le mouvement de type 2 (aucun parcours de vente ordinaire ne le cree,
         * seulement des imports) est deja compte une fois ci-dessus ; il garde l'ancienne regle (reste positif
         * seulement), pour ne pas doubler un reste negatif. Double comptage du positif : preexistant, non prouve.
         */
        if (Objects.nonNull(montantRestant) && (mouvementRegleDiff ? montantRestant > 0 : montantRestant != 0)) {
            differe += montantRestant;
        }
        return differe;
    }

    private void computeVenteTicketZDataByUser(TicketZDTO ticket, List<MvtTransaction> list,
            Map<String, List<VenteReglement>> reglementsParVente) {

        for (MvtTransaction b : list) {
            // Demande du 04/12 : chiffre d'affaires de la caisse (net TTC de la vente, comme la balance)
            ticket.setChiffreAffaires(ticket.getChiffreAffaires()
                    + (b.getMontantNet() != null ? b.getMontantNet() : b.getMontant() == null ? 0 : b.getMontant()));
            if (b.getTypeTransaction() == TypeTransaction.VENTE_CREDIT) {
                ticket.setTotalCredit(ticket.getTotalCredit() + b.getMontantCredit());
            }
            switch (b.getReglement().getLgTYPEREGLEMENTID()) {
            case DateConverter.MODE_ESP:

                ticket.setDiffere(ticket.getDiffere() + differeEspeces(b.getTypeTransaction(),
                        b.gettTypeMvtCaisse() == null ? null : b.gettTypeMvtCaisse().getLgTYPEMVTCAISSEID(),
                        b.getMontantRestant()));
                if (!applyVenteReglementDetails(ticket, b, reglementsParVente)) {
                    ticket.setTotalEsp(ticket.getTotalEsp() + b.getMontantRegle());
                }

                break;
            case DateConverter.MODE_VIREMENT:
                ticket.setTotalVirement(b.getMontantRegle() + ticket.getTotalVirement());

                break;
            case DateConverter.MODE_CHEQUE:
                ticket.setTotalCheque(b.getMontantRegle() + ticket.getTotalCheque());

                break;
            case DateConverter.MODE_CB:
                ticket.setTotalCB(b.getMontantRegle() + ticket.getTotalCB());

                break;
            case DateConverter.MODE_MOOV:
                if (!applyVenteReglementDetails(ticket, b, reglementsParVente)) {
                    ticket.setMontantMoov(b.getMontantRegle() + ticket.getMontantMoov());
                }
                break;
            case DateConverter.MODE_MTN:
                if (!applyVenteReglementDetails(ticket, b, reglementsParVente)) {
                    ticket.setMontantMtn(b.getMontantRegle() + ticket.getMontantMtn());
                }
                break;
            case DateConverter.TYPE_REGLEMENT_ORANGE:
                if (!applyVenteReglementDetails(ticket, b, reglementsParVente)) {
                    ticket.setMontantOrange(b.getMontantRegle() + ticket.getMontantOrange());
                }
                break;
            case DateConverter.MODE_WAVE:
                if (!applyVenteReglementDetails(ticket, b, reglementsParVente)) {
                    ticket.setMontantWave(b.getMontantRegle() + ticket.getMontantWave());
                }
                break;
            case DateConverter.MODE_DJAMO:
                if (!applyVenteReglementDetails(ticket, b, reglementsParVente)) {
                    ticket.setMontantDjamo(b.getMontantRegle() + ticket.getMontantDjamo());
                }
                break;
            case DateConverter.MODE_REGL_DIFFERE:
                ticket.setDiffere(b.getMontantRestant() + ticket.getDiffere());
                break;
            default:
                // Mode mobile money cree par l'officine (ou points fidelite) : une ligne a son nom.
                if ((util.MobileMoney.est(b.getReglement().getLgTYPEREGLEMENTID())
                        || FideliteService.TYPE_REGLEMENT.equals(b.getReglement().getLgTYPEREGLEMENTID())
                        || rest.service.ticketmonnaie.TicketMonnaieRegles.MODE_REGLEMENT
                                .equals(b.getReglement().getLgTYPEREGLEMENTID()))
                        && !applyVenteReglementDetails(ticket, b, reglementsParVente)) {
                    TicketZDTO.AutreMobile autre = ticket.autreMobile(b.getReglement().getLgTYPEREGLEMENTID(),
                            b.getReglement().getStrNAME());
                    autre.setVente(autre.getVente() + b.getMontantRegle());
                }
                break;
            }
        }

    }

    /**
     * Vente réglée avec plusieurs modes (ex. espèces + mobile, mobile + mobile) : on ventile chaque part sur son mode à
     * partir des règlements détaillés au lieu d'imputer tout le montant au mode principal de la transaction.
     *
     * @return true si la vente était multi-règlements et a été ventilée
     */
    /**
     * Ventes reglees en plusieurs modes : le detail est lu dans les reglements DEJA CHARGES, jamais interroge ici.
     *
     * <p>
     * DEFAUT PRE-EXISTANT CORRIGE (signale le 16/09 en mesurant le ticket Z, corrige aujourd'hui) : cette methode
     * lancait UNE REQUETE PAR VENTE. Sur 300 ventes, 300 requetes ; sur une journee chargee, des milliers. Le
     * chargement etait la premiere depense du ticket Z, et elle grandissait avec l'activite de l'officine - c'est
     * exactement le genre de cout qui ne se voit pas au banc et se voit au comptoir.
     *
     * <p>
     * Les reglements sont maintenant lus en UNE requete pour toute la periode, puis retrouves en memoire. La regle
     * metier est inchangee : un detail n'est applique que lorsque la vente porte PLUS D'UN reglement.
     */
    private boolean applyVenteReglementDetails(TicketZDTO ticket, MvtTransaction b,
            Map<String, List<VenteReglement>> reglementsParVente) {
        List<VenteReglement> venteReglements = reglementsParVente == null ? null : reglementsParVente.get(b.getPkey());
        if (CollectionUtils.isNotEmpty(venteReglements) && venteReglements.size() > 1) {
            updateTicket(ticket, venteReglements);
            return true;
        }
        return false;
    }

    /**
     * Tous les reglements des ventes du ticket, en UNE requete, groupes par vente.
     *
     * <p>
     * Les identifiants sont decoupes en paquets : une clause IN de plusieurs milliers de valeurs est refusee par
     * certaines bases et devient de toute facon plus lente qu'un enchainement de paquets.
     */
    private Map<String, List<VenteReglement>> reglementsDesVentes(List<MvtTransaction> mouvements) {
        Map<String, List<VenteReglement>> parVente = new HashMap<>();
        if (mouvements == null || mouvements.isEmpty()) {
            return parVente;
        }
        List<String> ids = new ArrayList<>();
        for (MvtTransaction m : mouvements) {
            if (StringUtils.isNotBlank(m.getPkey())) {
                ids.add(m.getPkey());
            }
        }
        final int paquet = 500;
        try {
            for (int debut = 0; debut < ids.size(); debut += paquet) {
                List<String> lot = ids.subList(debut, Math.min(debut + paquet, ids.size()));
                /*
                 * Montant et mode seulement (25/10) : charger le reglement entier rechargeait aussi sa vente, et toutes
                 * les associations de la vente, une a une ; le ticket Z ne lit que ces deux champs.
                 */
                List<Object[]> reglements = getEntityManager().createQuery(
                        "SELECT o.preenregistrement.lgPREENREGISTREMENTID, o.montant, tr FROM VenteReglement o"
                                + " LEFT JOIN o.typeReglement tr WHERE o.preenregistrement.lgPREENREGISTREMENTID IN :ids",
                        Object[].class).setParameter("ids", lot).getResultList();
                for (Object[] l : reglements) {
                    String venteId = (String) l[0];
                    if (venteId != null) {
                        VenteReglement r = new VenteReglement();
                        r.setMontant((Integer) l[1]);
                        r.setTypeReglement((TTypeReglement) l[2]);
                        parVente.computeIfAbsent(venteId, k -> new ArrayList<>()).add(r);
                    }
                }
            }
        } catch (Exception e) {
            // Sans ce detail, le ticket reste juste : les ventes a un seul mode de reglement sont comptees
            // comme avant. On ne fait pas tomber un ticket Z pour une ventilation.
            LOG.log(Level.SEVERE, "lecture groupee des reglements du ticket Z", e);
        }
        return parVente;
    }

    /** Ticket monnaie : le mouvement est-il du type donne (11 conservee, 12 remboursee) ? */
    private static boolean estTypeMvt(TTypeMvtCaisse mvtCaisse, String type) {
        return mvtCaisse != null && type.equals(mvtCaisse.getLgTYPEMVTCAISSEID());
    }

    private boolean mvtIsReglement(TTypeMvtCaisse mvtCaisse) {
        return mvtCaisse.getLgTYPEMVTCAISSEID().equals(DateConverter.MVT_REGLE_TP)
                || mvtCaisse.getLgTYPEMVTCAISSEID().equals(DateConverter.MVT_REGLE_DIFF);
    }

    private void computeReglementTicketZDataByUser(TicketZDTO ticket, List<MvtTransaction> list) {

        for (MvtTransaction b : list) {
            TTypeMvtCaisse mvtCaisse = b.gettTypeMvtCaisse();
            switch (b.getReglement().getLgTYPEREGLEMENTID()) {

            case DateConverter.MODE_ESP:

                if (estTypeMvt(mvtCaisse, rest.service.ticketmonnaie.TicketMonnaieRegles.TYPE_MVT_CONSERVE)) {
                    ticket.setTotalTicketMonnaieConserve(b.getMontant() + ticket.getTotalTicketMonnaieConserve());
                } else if (mvtIsReglement(mvtCaisse)) {
                    ticket.setTotalReglementEsp(b.getMontant() + ticket.getTotalReglementEsp());
                } else {
                    ticket.setTotalEntreeEsp(b.getMontant() + ticket.getTotalEntreeEsp());

                }

                break;
            case DateConverter.MODE_VIREMENT:

                if (mvtIsReglement(mvtCaisse)) {
                    ticket.setTotalReglementVirement(b.getMontant() + ticket.getTotalReglementVirement());
                } else {

                    ticket.setTotalEntreeVirement(b.getMontant() + ticket.getTotalEntreeVirement());
                }

                break;
            case DateConverter.MODE_CHEQUE:
                if (mvtIsReglement(mvtCaisse)) {

                    ticket.setTotalReglementCheque(b.getMontant() + ticket.getTotalReglementCheque());
                } else {

                    ticket.setTotalEntreeCheque(b.getMontant() + ticket.getTotalEntreeCheque());
                }

                break;
            case DateConverter.MODE_CB:
                if (mvtIsReglement(mvtCaisse)) {

                    ticket.setTotalReglementCB(b.getMontant() + ticket.getTotalReglementCB());
                } else {
                    ticket.setTotalEntreeCB(b.getMontant() + ticket.getTotalEntreeCB());
                }

                break;
            case DateConverter.MODE_MOOV:
                if (mvtIsReglement(mvtCaisse)) {
                    ticket.setMontantReglementMoov(b.getMontant() + ticket.getMontantReglementMoov());
                } else {
                    ticket.setMontantEntreeMoov(b.getMontant() + ticket.getMontantEntreeMoov());
                }
                break;
            case DateConverter.MODE_MTN:
                if (mvtIsReglement(mvtCaisse)) {
                    ticket.setMontantReglementMtn(b.getMontant() + ticket.getMontantReglementMtn());
                } else {
                    ticket.setMontantEntreeMtn(b.getMontant() + ticket.getMontantEntreeMtn());
                }
                break;
            case DateConverter.TYPE_REGLEMENT_ORANGE:
                if (mvtIsReglement(mvtCaisse)) {
                    ticket.setMontantReglementOrange(b.getMontant() + ticket.getMontantReglementOrange());
                } else {
                    ticket.setMontantEntreeOrange(b.getMontant() + ticket.getMontantEntreeOrange());
                }
                break;
            case DateConverter.MODE_WAVE:
                if (mvtIsReglement(mvtCaisse)) {
                    ticket.setMontantReglementWave(b.getMontant() + ticket.getMontantReglementWave());
                } else {
                    ticket.setMontantEntreeWave(b.getMontant() + ticket.getMontantEntreeWave());
                }
                break;
            case DateConverter.MODE_DJAMO:
                if (mvtIsReglement(mvtCaisse)) {
                    ticket.setMontantReglementDjamo(b.getMontant() + ticket.getMontantReglementDjamo());
                } else {
                    ticket.setMontantEntreeDjamo(b.getMontant() + ticket.getMontantEntreeDjamo());
                }
                break;
            default:
                if (util.MobileMoney.est(b.getReglement().getLgTYPEREGLEMENTID())) {
                    TicketZDTO.AutreMobile autre = ticket.autreMobile(b.getReglement().getLgTYPEREGLEMENTID(),
                            b.getReglement().getStrNAME());
                    if (mvtIsReglement(mvtCaisse)) {
                        autre.setReglement(autre.getReglement() + b.getMontant());
                    } else {
                        autre.setEntree(autre.getEntree() + b.getMontant());
                    }
                }
                break;

            }
        }

    }

    private void computeSortiesTicketZDataByUser(TicketZDTO ticket, List<MvtTransaction> list) {

        for (MvtTransaction b : list) {
            switch (b.getReglement().getLgTYPEREGLEMENTID()) {
            case DateConverter.MODE_ESP:
                if (estTypeMvt(b.gettTypeMvtCaisse(),
                        rest.service.ticketmonnaie.TicketMonnaieRegles.TYPE_MVT_REMBOURSE)) {
                    ticket.setTotalTicketMonnaieRembourse(ticket.getTotalTicketMonnaieRembourse() + b.getMontant());
                } else {
                    ticket.setTotalSortieEsp(ticket.getTotalSortieEsp() + b.getMontant());
                }
                break;
            case DateConverter.MODE_VIREMENT:
                ticket.setTotalVirement(ticket.getTotalVirement() + b.getMontant());
                ticket.setTotalSortieVirement(ticket.getTotalSortieVirement() + b.getMontant());

                break;
            case DateConverter.MODE_CHEQUE:

                ticket.setTotalSortieCheque(ticket.getTotalSortieCheque() + b.getMontant());

                break;
            case DateConverter.MODE_CB:

                ticket.setTotalSortieCB(ticket.getTotalSortieCB() + b.getMontant());
                break;
            case DateConverter.MODE_MOOV:
                ticket.setMontantSortieMoov(b.getMontant() + ticket.getMontantSortieMoov());
                break;
            case DateConverter.MODE_MTN:
                ticket.setMontantSortieMtn(b.getMontant() + ticket.getMontantSortieMtn());
                break;
            case DateConverter.TYPE_REGLEMENT_ORANGE:
                ticket.setMontantSortieOrange(b.getMontant() + ticket.getMontantSortieOrange());
                break;
            case DateConverter.MODE_WAVE:
                ticket.setMontantSortieWave(b.getMontant() + ticket.getMontantSortieWave());
                break;

            case DateConverter.MODE_DJAMO:
                ticket.setMontantSortieDjamo(b.getMontant() + ticket.getMontantSortieDjamo());
                break;
            default:
                if (util.MobileMoney.est(b.getReglement().getLgTYPEREGLEMENTID())) {
                    TicketZDTO.AutreMobile autre = ticket.autreMobile(b.getReglement().getLgTYPEREGLEMENTID(),
                            b.getReglement().getStrNAME());
                    autre.setSortie(autre.getSortie() + b.getMontant());
                }
                break;
            }
        }

    }

    private Set<TicketZDTO> dataPerUser(Params params) {
        List<TicketZDTO> tickes = new LinkedList<>();

        if (params.getDescription().equals("ALL")) {

            ticketZEntreesData(params).stream().collect(Collectors.groupingBy(MvtTransaction::getCaisse))
                    .forEach((user, trans) -> {
                        TicketZDTO userData = addUserInfo(user);
                        computeReglementTicketZDataByUser(userData, trans);
                        tickes.add(userData);

                    });
            ticketZSortieData(params).stream().collect(Collectors.groupingBy(MvtTransaction::getCaisse))
                    .forEach((user, trans) -> {
                        TicketZDTO userData = null;
                        ListIterator<TicketZDTO> listIterator = tickes.listIterator();
                        while (listIterator.hasNext()) {
                            TicketZDTO oldValue = listIterator.next();
                            if (oldValue.getUserId().equals(user.getLgUSERID())) {
                                userData = oldValue;
                                break;
                            }

                        }
                        if (Objects.isNull(userData)) {
                            userData = addUserInfo(user);
                        }

                        computeSortiesTicketZDataByUser(userData, trans);
                        tickes.add(userData);

                    });

        } else {
            // Ticket monnaie (lot 2) : en « ventes seules », la monnaie conservee a la vente (type 11) est encaissee
            // avec la vente ; les remboursements et les autres mouvements restent hors de ce Z.
            ticketZEntreesData(params).stream()
                    .filter(t -> estTypeMvt(t.gettTypeMvtCaisse(),
                            rest.service.ticketmonnaie.TicketMonnaieRegles.TYPE_MVT_CONSERVE))
                    .collect(Collectors.groupingBy(MvtTransaction::getCaisse)).forEach((user, trans) -> {
                        TicketZDTO userData = addUserInfo(user);
                        computeReglementTicketZDataByUser(userData, trans);
                        tickes.add(userData);
                    });
        }

        List<MvtTransaction> ventes = ticketZVenteData(params);
        // UNE lecture des reglements pour tout le ticket, avant la boucle des caissiers : la meme
        // information etait lue vente par vente, ce qui faisait une requete par vente.
        Map<String, List<VenteReglement>> reglementsParVente = reglementsDesVentes(ventes);
        ventes.stream().collect(Collectors.groupingBy(MvtTransaction::getCaisse)).forEach((user, trans) -> {
            TicketZDTO userData = null;
            ListIterator<TicketZDTO> listIterator = tickes.listIterator();
            while (listIterator.hasNext()) {
                TicketZDTO oldValue = listIterator.next();
                if (oldValue.getUserId().equals(user.getLgUSERID())) {
                    userData = oldValue;
                    break;
                }

            }
            if (Objects.isNull(userData)) {
                userData = addUserInfo(user);
            }

            computeVenteTicketZDataByUser(userData, trans, reglementsParVente);
            tickes.add(userData);

        });

        Set<TicketZDTO> resultat = tickes.stream().collect(Collectors.toSet());
        // Ventilation « dont vente depot » : UNE requete pour tout le ticket, une fois les
        // caissiers connus. Jamais dans la boucle des mouvements, ce serait un chargement par vente.
        ventilerVentesEnDepot(resultat, params);
        retirerHorsChiffreAffaires(resultat, params);
        return resultat;

    }

    /**
     * Retour du 05/12 (capitale, « oui, les mêmes valeurs ») : le chiffre d'affaires du ticket Z suit la balance et
     * exclut les produits « hors chiffre d'affaires » (lignes bool_ACCOUNT = 0). Une requete pour tout le ticket, sur
     * les memes ventes que le Z (pointees, creees dans la periode, comptant et credit). Les especes et le point
     * caissiere ne changent pas : l'argent de ces produits est dans le tiroir (la balance le compte aussi dans son
     * total especes).
     */
    private void retirerHorsChiffreAffaires(Set<TicketZDTO> tickets, Params params) {
        if (tickets == null || tickets.isEmpty()) {
            return;
        }
        try {
            StringBuilder sql = new StringBuilder(
                    "SELECT m.caisse AS caissier, COALESCE(SUM(d.int_PRICE), 0) AS montant" + " FROM mvttransaction m"
                            + " JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = m.pkey"
                            + " WHERE m.createdAt BETWEEN ?1 AND ?2 AND m.checked = TRUE"
                            + " AND m.lg_EMPLACEMENT_ID = ?3 AND m.typeTransaction IN (?4, ?5) AND d.bool_ACCOUNT = 0");
            boolean unSeulUtilisateur = StringUtils.isNotEmpty(params.getUserId()) && !"ALL".equals(params.getUserId());
            if (unSeulUtilisateur) {
                sql.append(" AND m.caisse = ?6");
            }
            sql.append(" GROUP BY m.caisse");
            LocalDateTime debut = LocalDate.parse(params.getDtStart(), DateTimeFormatter.ISO_DATE)
                    .atTime(LocalTime.parse(params.getHrStart()));
            LocalDateTime fin = LocalDate.parse(params.getDtEnd(), DateTimeFormatter.ISO_DATE)
                    .atTime(LocalTime.parse(params.getHrEnd().concat(":59")));
            javax.persistence.Query q = getEntityManager().createNativeQuery(sql.toString(), Tuple.class)
                    .setParameter(1, java.sql.Timestamp.valueOf(debut)).setParameter(2, java.sql.Timestamp.valueOf(fin))
                    .setParameter(3, params.getOperateur().getLgEMPLACEMENTID().getLgEMPLACEMENTID())
                    .setParameter(4, TypeTransaction.VENTE_COMPTANT.ordinal())
                    .setParameter(5, TypeTransaction.VENTE_CREDIT.ordinal());
            if (unSeulUtilisateur) {
                q.setParameter(6, params.getUserId());
            }
            for (Object o : q.getResultList()) {
                Tuple t = (Tuple) o;
                String caissier = t.get("caissier", String.class);
                Number montant = (Number) t.get("montant");
                long horsCa = montant == null ? 0L : montant.longValue();
                for (TicketZDTO ticket : tickets) {
                    if (ticket.getUserId() != null && ticket.getUserId().equals(caissier)) {
                        ticket.setHorsChiffreAffaires(horsCa);
                        ticket.setChiffreAffaires(
                                TicketZCalculs.chiffreAffairesCaisse(ticket.getChiffreAffaires(), horsCa));
                    }
                }
            }
        } catch (Exception e) {
            // Une lecture en echec ne doit jamais empecher l'edition du ticket Z : le caissier doit pouvoir fermer sa
            // caisse.
            LOG.log(Level.WARNING, "ventes hors chiffre d'affaires du ticket Z", e);
        }
    }

    private TicketZDTO addUserInfo(TUser user) {
        TicketZDTO userData = new TicketZDTO();
        userData.setUserId(user.getLgUSERID());
        userData.setUser(String.format("%s.%s", user.getStrFIRSTNAME().substring(0, 1).toUpperCase(),
                user.getStrLASTNAME().toUpperCase()));
        return userData;
    }

    private LinkedList<String> buildBody(Set<TicketZDTO> tickets) {

        LinkedList<String> lstData = new LinkedList<>();
        if (tickets.isEmpty()) {
            return lstData;
        }
        for (TicketZDTO v : tickets) {
            long totalEspUser = (v.getTotalEsp() + v.getTotalEntreeEsp() + v.getTotalReglementEsp()
                    + v.getTotalSortieEsp() + v.especesTicketMonnaie());

            lstData.add("RECAPITULATIF DE CAISSE: " + v.getUser() + " ; ; ; ;1;0");
            lstData.add(" ; ".repeat(6));

            if (v.getTotalEsp() != 0) {
                lstData.add(TicketZCalculs.LIBELLE_ESPECE_VENTES + ":;"
                        + NumberUtils.formatLongToString(v.getTotalEsp()) + BREAK_LINE);
            }
            if (v.getTotalCredit() != 0) {
                lstData.add(TicketZCalculs.LIBELLE_CREDIT + ":;" + NumberUtils.formatLongToString(v.getTotalCredit())
                        + BREAK_LINE);
            }

            if (v.getTotalEntreeEsp() != 0) {
                lstData.add("Espèce Entrée:;" + NumberUtils.formatLongToString(v.getTotalEntreeEsp()) + BREAK_LINE);
            }
            if (v.getTotalReglementEsp() != 0) {
                lstData.add("Espèce Regl:;" + NumberUtils.formatLongToString(v.getTotalReglementEsp()) + BREAK_LINE);
            }
            if (v.getTotalSortieEsp() != 0) {
                lstData.add("Espèce Sortie:;" + NumberUtils.formatLongToString(v.getTotalSortieEsp()) + BREAK_LINE);
            }
            if (v.getTotalTicketMonnaieConserve() != 0) {
                lstData.add(rest.service.ticketmonnaie.TicketMonnaieRegles.LIBELLE_CONSERVE + ":;"
                        + NumberUtils.formatLongToString(v.getTotalTicketMonnaieConserve()) + BREAK_LINE);
            }
            if (v.getTotalTicketMonnaieRembourse() != 0) {
                lstData.add(rest.service.ticketmonnaie.TicketMonnaieRegles.LIBELLE_REMBOURSE + ":;"
                        + NumberUtils.formatLongToString(v.getTotalTicketMonnaieRembourse()) + BREAK_LINE);
            }
            if (v.getDiffere() != 0) {
                lstData.add("Différé:;" + NumberUtils.formatLongToString(v.getDiffere()) + BREAK_LINE);
            }

            if (v.getMontantOrange() != 0) {
                lstData.add("OM (vno/vo):;" + NumberUtils.formatLongToString(v.getMontantOrange()) + BREAK_LINE);
            }
            if (v.getMontantWave() != 0) {
                lstData.add("WAVE (vno/vo):;" + NumberUtils.formatLongToString(v.getMontantWave()) + BREAK_LINE);
            }
            if (v.getMontantDjamo() != 0) {
                lstData.add("DJAMO (vno/vo):;" + NumberUtils.formatLongToString(v.getMontantDjamo()) + BREAK_LINE);
            }
            if (v.getMontantMtn() != 0) {
                lstData.add("MTN (vno/vo):;" + NumberUtils.formatLongToString(v.getMontantMtn()) + BREAK_LINE);
            }
            if (v.getMontantMoov() != 0) {
                lstData.add("MOOV (vno/vo):;" + NumberUtils.formatLongToString(v.getMontantMoov()) + BREAK_LINE);
            }
            for (TicketZDTO.AutreMobile autre : v.getAutresMobiles().values()) {
                if (autre.getVente() != 0) {
                    lstData.add(autre.getLibelle() + " (vno/vo):;" + NumberUtils.formatLongToString(autre.getVente())
                            + BREAK_LINE);
                }
            }
            if (TicketZCalculs.aTicketMonnaie(v)) {
                // Demande du 04/12 : especes, solde du ticket monnaie et point caissiere reel bien distincts
                lstData.add(TicketZCalculs.LIBELLE_ESPECE_HORS_TM + ": ;"
                        + NumberUtils.formatLongToString(TicketZCalculs.especesHorsTicketMonnaie(v)) + BREAK_LINE2);
                lstData.add(TicketZCalculs.LIBELLE_SOLDE_TM + ": ;"
                        + NumberUtils.formatLongToString(TicketZCalculs.soldeTicketMonnaie(v)) + BREAK_LINE2);
                lstData.add(TicketZCalculs.LIBELLE_POINT_REEL + ": ;" + NumberUtils.formatLongToString(totalEspUser)
                        + BREAK_LINE2);
            } else if (totalEspUser != 0) {
                lstData.add("Total espèce: ;" + NumberUtils.formatLongToString(totalEspUser) + BREAK_LINE2);
            }

            if (v.getTotalCheque() != 0) {
                lstData.add("Total Ch (vno/vo): ;" + NumberUtils.formatLongToString(v.getTotalCheque()) + BREAK_LINE2);
            }

            if (v.getTotalCB() != 0) {
                lstData.add("Total CB (vno/vo): ;" + NumberUtils.formatLongToString(v.getTotalCB()) + BREAK_LINE2);
            }
            if (v.getTotalVirement() != 0) {
                lstData.add(
                        "Total Vir. (vno/vo): ;" + NumberUtils.formatLongToString(v.getTotalVirement()) + BREAK_LINE2);
            }
            if (v.getTotalEntreeCheque() != 0) {
                lstData.add("Total Entrée Chèque : ;" + NumberUtils.formatLongToString(v.getTotalEntreeCheque())
                        + BREAK_LINE2);
            }
            if (v.getMontantEntreeOrange() != 0) {
                lstData.add("Total Entrée OM : ;" + NumberUtils.formatLongToString(v.getMontantEntreeOrange())
                        + BREAK_LINE2);
            }

            if (v.getMontantEntreeWave() != 0) {
                lstData.add("Total Entrée WAVE : ;" + NumberUtils.formatLongToString(v.getMontantEntreeWave())
                        + BREAK_LINE2);
            }
            if (v.getMontantEntreeDjamo() != 0) {
                lstData.add("Total Entrée DJAMO : ;" + NumberUtils.formatLongToString(v.getMontantEntreeDjamo())
                        + BREAK_LINE2);
            }
            if (v.getMontantEntreeMtn() != 0) {
                lstData.add(
                        "Total Entrée MTN : ;" + NumberUtils.formatLongToString(v.getMontantEntreeMtn()) + BREAK_LINE2);
            }
            if (v.getMontantEntreeMoov() != 0) {
                lstData.add("Total Entrée MOOV : ;" + NumberUtils.formatLongToString(v.getMontantEntreeMoov())
                        + BREAK_LINE2);
            }
            for (TicketZDTO.AutreMobile autre : v.getAutresMobiles().values()) {
                if (autre.getEntree() != 0) {
                    lstData.add("Total Entrée " + autre.getLibelle() + " : ;"
                            + NumberUtils.formatLongToString(autre.getEntree()) + BREAK_LINE2);
                }
            }
            if (v.getTotalEntreeCB() != 0) {
                lstData.add("Total Entrée CB : ;" + NumberUtils.formatLongToString(v.getTotalEntreeCB()) + BREAK_LINE2);
            }
            if (v.getTotalEntreeVirement() != 0) {
                lstData.add("Total entrée.Vir: ;" + NumberUtils.formatLongToString(v.getTotalEntreeVirement())
                        + BREAK_LINE2);
            }
            if (v.getTotalReglementCheque() != 0) {
                lstData.add(
                        "Total Regl Ch: ;" + NumberUtils.formatLongToString(v.getTotalReglementCheque()) + BREAK_LINE2);
            }
            if (v.getMontantReglementOrange() != 0) {
                lstData.add("Total.Regl.OM: ;" + NumberUtils.formatLongToString(v.getMontantReglementOrange())
                        + BREAK_LINE2);
            }
            if (v.getMontantReglementWave() != 0) {
                lstData.add("Total.Regl.WAVE: ;" + NumberUtils.formatLongToString(v.getMontantReglementWave())
                        + BREAK_LINE2);
            }
            if (v.getMontantReglementDjamo() != 0) {
                lstData.add("Total.Regl.DJAMO: ;" + NumberUtils.formatLongToString(v.getMontantReglementDjamo())
                        + BREAK_LINE2);
            }
            if (v.getMontantReglementMtn() != 0) {
                lstData.add(
                        "Total.Regl.MTN: ;" + NumberUtils.formatLongToString(v.getMontantReglementMtn()) + BREAK_LINE2);
            }
            if (v.getMontantReglementMoov() != 0) {
                lstData.add("Total.Regl.MOOV: ;" + NumberUtils.formatLongToString(v.getMontantReglementMoov())
                        + BREAK_LINE2);
            }
            for (TicketZDTO.AutreMobile autre : v.getAutresMobiles().values()) {
                if (autre.getReglement() != 0) {
                    lstData.add("Total.Regl." + autre.getLibelle() + ": ;"
                            + NumberUtils.formatLongToString(autre.getReglement()) + BREAK_LINE2);
                }
            }
            if (v.getTotalReglementCB() != 0) {
                lstData.add("Total Regl CB: ;" + NumberUtils.formatLongToString(v.getTotalReglementCB()) + BREAK_LINE2);
            }
            if (v.getTotalReglementVirement() != 0) {
                lstData.add("Total Regl Vir: ;" + NumberUtils.formatLongToString(v.getTotalReglementVirement())
                        + BREAK_LINE2);
            }

            if (v.getTotalSortieCheque() != 0) {
                lstData.add(
                        "Total Sortie Ch: ;" + NumberUtils.formatLongToString(v.getTotalSortieCheque()) + BREAK_LINE2);
            }
            if (v.getTotalSortieCB() != 0) {
                lstData.add("Total Sortie CB: ;" + NumberUtils.formatLongToString(v.getTotalSortieCB()) + BREAK_LINE2);
            }
            if (v.getMontantSortieOrange() != 0) {
                lstData.add("Total.Sortie.OM: ;" + NumberUtils.formatLongToString(v.getMontantSortieOrange())
                        + BREAK_LINE2);
            }
            if (v.getMontantSortieWave() != 0) {
                lstData.add("Total.Sortie.WAVE: ;" + NumberUtils.formatLongToString(v.getMontantSortieWave())
                        + BREAK_LINE2);
            }
            if (v.getMontantSortieDjamo() != 0) {
                lstData.add("Total.Sortie.DJAMO: ;" + NumberUtils.formatLongToString(v.getMontantSortieDjamo())
                        + BREAK_LINE2);
            }
            if (v.getMontantSortieMtn() != 0) {
                lstData.add(
                        "Total.Sortie.MTN: ;" + NumberUtils.formatLongToString(v.getMontantSortieMtn()) + BREAK_LINE2);
            }
            if (v.getMontantSortieMoov() != 0) {
                lstData.add("Total.Sortie.MOOV: ;" + NumberUtils.formatLongToString(v.getMontantSortieMoov())
                        + BREAK_LINE2);
            }
            for (TicketZDTO.AutreMobile autre : v.getAutresMobiles().values()) {
                if (autre.getSortie() != 0) {
                    lstData.add("Total.Sortie." + autre.getLibelle() + ": ;"
                            + NumberUtils.formatLongToString(autre.getSortie()) + BREAK_LINE2);
                }
            }
            if (v.getTotalSortieVirement() != 0) {
                lstData.add("Total Sortie Vir: ;" + NumberUtils.formatLongToString(v.getTotalSortieVirement())
                        + BREAK_LINE2);
            }
            lstData.add(" ; ".repeat(6));
        }
        return lstData;
    }

    private LinkedList<String> buildFooter(Set<TicketZDTO> tickets) {
        LinkedList<String> lstData = new LinkedList<>();
        if (tickets.isEmpty()) {
            return lstData;
        }
        long totalEsp = 0;
        long totalCredit = 0;
        long totalCheque = 0;
        long totalVirement = 0;
        long totalCB = 0;
        long differe = 0;
        long montantMtn = 0;
        long montantOrange = 0;
        long montantMoov = 0;
        long montantWave = 0;
        long montantDjamo = 0;
        Map<String, Long> totauxAutresMobiles = totauxAutresMobiles(tickets);
        for (TicketZDTO v : tickets) {
            totalEsp += (v.getTotalEsp() + v.getTotalEntreeEsp() + v.getTotalReglementEsp() + v.getTotalSortieEsp()
                    + v.especesTicketMonnaie());

            totalCredit += (v.getTotalCredit() + v.getTotalEntreeCredit() + v.getTotalReglementCredit()
                    + v.getTotalSortieCredit());
            totalCheque += (v.getTotalCheque() + v.getTotalEntreeCheque() + v.getTotalReglementCheque()
                    + v.getTotalSortieCheque());
            totalVirement += (v.getTotalVirement() + v.getTotalEntreeVirement() + v.getTotalReglementVirement()
                    + v.getTotalSortieVirement());
            totalCB += (v.getTotalCB() + v.getTotalEntreeCB() + v.getTotalReglementCB() + v.getTotalSortieCB());
            differe += v.getDiffere();
            montantWave += (v.getMontantWave() + v.getMontantSortieWave() + v.getMontantEntreeWave());
            montantDjamo += (v.getMontantDjamo() + v.getMontantSortieDjamo() + v.getMontantEntreeDjamo());
            montantMtn += (v.getMontantMtn() + v.getMontantSortieMtn() + v.getMontantEntreeMtn());
            montantMoov += (v.getMontantMoov() + v.getMontantSortieMoov() + v.getMontantEntreeMoov());
            montantOrange += (v.getMontantOrange() + v.getMontantSortieOrange() + v.getMontantEntreeOrange());

        }

        // Demande du 04/12 : chiffre d'affaires total global en tete des totaux
        lstData.add(TicketZCalculs.LIBELLE_CA_GLOBAL + ": ; "
                + NumberUtils.formatLongToString(TicketZCalculs.chiffreAffairesGlobal(tickets)) + BREAK_LINE_FOOTER);
        // Retour du 05/12 : les produits hors chiffre d'affaires, a part (leur argent reste dans les especes)
        long horsCaGlobal = TicketZCalculs.horsChiffreAffairesGlobal(tickets);
        if (horsCaGlobal != 0) {
            lstData.add(TicketZCalculs.LIBELLE_HORS_CA + ": ; " + NumberUtils.formatLongToString(horsCaGlobal)
                    + BREAK_LINE_FOOTER);
        }
        if (totalEsp != 0) {

            lstData.add("TOTAL ESP: ; " + NumberUtils.formatLongToString(totalEsp) + BREAK_LINE_FOOTER);
        }

        if (montantOrange != 0) {

            lstData.add("TOTAL OM: ; " + NumberUtils.formatLongToString(montantOrange) + BREAK_LINE_FOOTER);
        }
        if (montantWave != 0) {

            lstData.add("TOTAL WAVE: ; " + NumberUtils.formatLongToString(montantWave) + BREAK_LINE_FOOTER);
        }
        if (montantDjamo != 0) {

            lstData.add("TOTAL DJAMO: ; " + NumberUtils.formatLongToString(montantDjamo) + BREAK_LINE_FOOTER);
        }
        if (montantMtn != 0) {

            lstData.add("TOTAL MTN: ; " + NumberUtils.formatLongToString(montantMtn) + BREAK_LINE_FOOTER);
        }
        if (montantMoov != 0) {

            lstData.add("TOTAL MOOV: ; " + NumberUtils.formatLongToString(montantMoov) + BREAK_LINE_FOOTER);
        }
        totauxAutresMobiles.forEach((libelle, montant) -> lstData
                .add("TOTAL " + libelle + ": ; " + NumberUtils.formatLongToString(montant) + BREAK_LINE_FOOTER));
        if (totalCredit != 0) {

            lstData.add(TicketZCalculs.LIBELLE_TOTAL_CREDIT + ": ;" + NumberUtils.formatLongToString(totalCredit)
                    + BREAK_LINE_FOOTER);
        }

        if (totalCheque != 0) {
            lstData.add("TOTAL CH: ;" + NumberUtils.formatLongToString(totalCheque) + BREAK_LINE_FOOTER);
        }

        if (totalCB != 0) {
            lstData.add("TOTAL CB: ; " + NumberUtils.formatLongToString(totalCB) + BREAK_LINE_FOOTER);
        }

        if (totalVirement != 0) {
            lstData.add("TOTAL VIR: ; " + NumberUtils.formatLongToString(totalVirement) + BREAK_LINE_FOOTER);
        }
        if (differe != 0) {
            lstData.add("TOTAL DIFFERE: ; " + NumberUtils.formatLongToString(differe) + BREAK_LINE_FOOTER);
        }
        // Demande du 04/12 : monnaies dues (gardees en ticket) et remboursees, toutes caisses
        long dues = TicketZCalculs.monnaiesDues(tickets), remboursees = TicketZCalculs.monnaiesRemboursees(tickets);
        if (dues != 0 || remboursees != 0) {
            lstData.add(TicketZCalculs.LIBELLE_MONNAIE_DUE + ": ; " + NumberUtils.formatLongToString(dues)
                    + BREAK_LINE_FOOTER);
            lstData.add(TicketZCalculs.LIBELLE_MONNAIE_REMBOURSEE + ": ; " + NumberUtils.formatLongToString(remboursees)
                    + BREAK_LINE_FOOTER);
        }
        return lstData;
    }

    /**
     * Totaux globaux (vente + sortie + entree) des modes mobile money sans colonne propre, par libelle, tous vendeurs
     * confondus ; seuls les libelles a montant non nul sont gardes.
     */
    private Map<String, Long> totauxAutresMobiles(Set<TicketZDTO> tickets) {
        Map<String, Long> totaux = new LinkedHashMap<>();
        for (TicketZDTO v : tickets) {
            for (TicketZDTO.AutreMobile autre : v.getAutresMobiles().values()) {
                totaux.merge(autre.getLibelle(), autre.total(), Long::sum);
            }
        }
        totaux.values().removeIf(montant -> montant == 0);
        return totaux;
    }

    /*
     * Demande du 11/12 : nombre de produits par page du ticket de caisse, reglable (parametre
     * KEY_TICKET_PRODUITS_PAR_PAGE, 40 par defaut) ; au-dela, le ticket continue sur la page suivante (« Page 2/3 »).
     * Valeur absente, illisible ou inferieure a 1 : 40, comme avant.
     */
    public static final String CLE_PRODUITS_PAR_PAGE = "KEY_TICKET_PRODUITS_PAR_PAGE";
    public static final int PRODUITS_PAR_PAGE_DEFAUT = 40;

    static int produitsParPage(String valeur) {
        try {
            int n = Integer.parseInt(valeur == null ? "" : valeur.trim());
            return n >= 1 ? n : PRODUITS_PAR_PAGE_DEFAUT;
        } catch (NumberFormatException e) {
            return PRODUITS_PAR_PAGE_DEFAUT;
        }
    }

    /**
     * Demande du 11/12 : le ticket est decoupe par PRODUITS (et non par lignes imprimees) : n produits par ticket,
     * chaque produit garde ses lignes de mention (promotion, credit par tiers-payant) avec lui, le trait et le montant
     * total vont sur le dernier ticket. Rend la fin (exclue) de chaque ticket dans {@code datas} ; un seul element = un
     * seul ticket. Plus de dernier ticket sans produit quand le nombre de produits est un multiple de n.
     */
    static int[] bornesPages(List<String> datas, int n) {
        List<Integer> bornes = new ArrayList<>();
        int produits = 0;
        for (int i = 0; i < datas.size(); i++) {
            if (estLigneProduit(datas.get(i))) {
                if (produits == n) {
                    bornes.add(i);
                    produits = 0;
                }
                produits++;
            }
        }
        bornes.add(datas.size());
        return bornes.stream().mapToInt(Integer::intValue).toArray();
    }

    /** Ligne produit du ticket : « quantite;...;designation;prix;montant », quantite renseignee. */
    static boolean estLigneProduit(String ligne) {
        String[] p = ligne == null ? new String[0] : ligne.split(";", -1);
        return p.length >= 5 && !p[0].trim().isEmpty();
    }

    private int produitsParPage() {
        TParameters p = getEntityManager().find(TParameters.class, CLE_PRODUITS_PAR_PAGE);
        return produitsParPage(p == null ? null : p.getStrVALUE());
    }

    private int breakingTicketZParam() {
        try {

            return Integer
                    .parseInt(getEntityManager().find(TParameters.class, "BREAKING_TICKET_Z").getStrVALUE().trim());
        } catch (NumberFormatException e) {
            return 40;
        }
    }

    @Override
    public void printMvtCaisse(String mvtCaisseId, TUser user) {

        try {

            rest.service.dto.MvtCaisseDTO mvtCaisse = getMvtCaisse(mvtCaisseId);

            int numbretiket = nombreExemplaireMvtCaisseTicket("KEY_TICKET_COUNTMVT");

            String fileBarecode = buildLineBarecode(mvtCaisse.getTiket());
            PrintService printService = findPrintService();
            TImprimante imprimante = findImprimanteByName();
            TOfficine officine = findOfficine();
            List<String> datas = generateData(mvtCaisse);

            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setEmplacement(user.getLgEMPLACEMENTID());
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTypeTicket(Constant.ACTION_OTHER);
            brancherModele(imp, ModeleTicket.MOUVEMENT_CAISSE, printService);
            imp.setShowCodeBar(true);
            imp.setOperation(mvtCaisse.getDateMvt());
            imp.setIntBegin(0);

            imp.setTitle(mvtCaisse.getTypeMvtCaisse());
            imp.buildTicket(datas, Collections.emptyList(), Collections.emptyList(), Collections.emptyList(),
                    buildComment(mvtCaisse.getCommentaire()), fileBarecode);
            for (int i = 0; i < numbretiket; i++) {
                imp.printTicketVente(1);
                EnvoiSpouleur.Resultat issue = imp.getDerniereIssue();
                if (issue != null && !issue.isEnvoye()) {
                    /* rapport d'exploitation du 13/11, point 1 : l'ecran le dit, au lieu d'attendre des heures */
                    throw new TicketNonImprimeException(issue.getMessage(),
                            issue.getIssue() == EnvoiSpouleur.Issue.IMPRIMANTE_VIRTUELLE);
                }
            }

        } catch (TicketNonImprimeException e) {
            throw e;
        } catch (Exception e) {
            LOG.log(printServiceInconnu(e) ? Level.FINE : Level.SEVERE, null, e);
            if (printServiceInconnu(e)) {
                throw new TicketNonImprimeException("Aucune imprimante sur le serveur : le ticket n'est pas imprimé.",
                        true);
            }
            throw new TicketNonImprimeException("Le ticket n'a pas pu être imprimé : " + e.getMessage());
        }
    }

    static boolean printServiceInconnu(Exception e) {
        return e instanceof IllegalStateException && "Imprimante inconnue".equals(e.getMessage());
    }

    /** CAISSE11 (16/11) : message de l'ecran quand un ticket n'est pas imprime. */
    static final String MSG_SANS_IMPRIMANTE = "Ticket non imprimé : le serveur ne trouve aucune imprimante (ni imprimante"
            + " par défaut, ni imprimante déclarée dans Prestige installée sur ce poste). La vente est enregistrée.";
    static final String MSG_ECHEC_IMPRESSION = "Impression n'a pas aboutie";

    static String messageEchecImpression(Exception e) {
        return printServiceInconnu(e) ? MSG_SANS_IMPRIMANTE : MSG_ECHEC_IMPRESSION;
    }

    /** Un serveur sans imprimante est un cas connu (serveur isole) : pas d'erreur grave au journal ni au support. */
    private static void journaliserEchec(String contexte, Exception e) {
        LOG.log(printServiceInconnu(e) ? Level.FINE : Level.SEVERE, contexte, e);
    }

    private List<String> generateData(rest.service.dto.MvtCaisseDTO mvtCaisse) {
        List<String> datas = new ArrayList<>();
        datas.add("Code comptable: ;" + mvtCaisse.getNumCompte() + "; ");
        datas.add("Libellé: ;" + mvtCaisse.getModeReglement() + "; ");
        datas.add("Montant: ;" + NumberUtils.formatLongToString(mvtCaisse.getMontant()) + "; F CFA");
        datas.add("Opérateur: ;" + mvtCaisse.getUserAbrName() + "; ");

        return datas;
    }

    private List<String> buildComment(String comment) {
        List<String> commentSection = new ArrayList<>();
        if (StringUtils.isNotEmpty(comment)) {
            commentSection.add(" " + ";0");
            commentSection.add(comment + ";0");
        }
        return commentSection;
    }

    private rest.service.dto.MvtCaisseDTO buildMvtCaisse(Tuple t) {

        long amount = t.get("montant", Double.class).longValue();

        return rest.service.dto.MvtCaisseDTO.builder().montant(amount)
                .typeMvtCaisse(t.get("typeMvtCaisse", String.class)).modeReglement(t.get("modeReglement", String.class))
                .userAbrName(t.get("userAbrName", String.class)).numCompte(t.get("numCompte", String.class))
                .tiket(t.get("tiket", String.class)).heureOpreration(t.get("heureOpreration", String.class))
                .dateOpreration(t.get("dateOpreration", java.sql.Date.class).toLocalDate()
                        .format(DateTimeFormatter.ofPattern("dd/MM/yyyy")))
                .commentaire(t.get("commentaire", String.class)).dateMvt(t.get("dateMvt", java.sql.Date.class)).build();
    }

    private rest.service.dto.MvtCaisseDTO getMvtCaisse(String id) {
        String sql = " SELECT DATE(m.dt_CREATED) AS dateMvt, tm.`lg_TYPE_MVT_CAISSE_ID` AS typeId, m.`str_COMMENTAIRE` as commentaire, tm.categorie AS categorie, m.str_NUM_COMPTE AS numCompte,DATE(m.dt_CREATED) AS dateOpreration,DATE_FORMAT(m.dt_CREATED,'%H:%i:%s') AS heureOpreration,m.int_AMOUNT AS montant,tm.str_DESCRIPTION AS typeMvtCaisse,CONCAT(SUBSTR(u.str_FIRST_NAME, 1, 1), '.', u.str_LAST_NAME)   AS userAbrName,tr.str_NAME AS modeReglement,m.str_REF_TICKET AS tiket FROM t_mvt_caisse m,t_type_mvt_caisse tm,t_user u, t_mode_reglement modeReglement,t_type_reglement tr  WHERE m.lg_TYPE_MVT_CAISSE_ID=tm.lg_TYPE_MVT_CAISSE_ID AND u.lg_USER_ID=m.lg_USER_ID AND m.lg_MODE_REGLEMENT_ID=modeReglement.lg_MODE_REGLEMENT_ID AND modeReglement.lg_TYPE_REGLEMENT_ID=tr.lg_TYPE_REGLEMENT_ID  AND m.`lg_MVT_CAISSE_ID`=?1";

        try {
            Query query = em.createNativeQuery(sql, Tuple.class).setParameter(1, id).setMaxResults(1);

            return Optional.ofNullable((Tuple) query.getSingleResult()).map(this::buildMvtCaisse).orElseThrow();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            throw e;

        }
    }

    private int nombreExemplaireMvtCaisseTicket(String key) {

        try {
            TParameters nbreTicket = getEntityManager().find(TParameters.class, key);

            if (nbreTicket != null) {
                return Integer.parseInt(nbreTicket.getStrVALUE().trim());
            }
            return 1;
        } catch (NumberFormatException e) {
            return 1;
        }

    }

    @Override
    public JSONObject fetchTicketZ(Params params) throws JSONException {
        JSONObject json = new JSONObject();
        TicketRecapWrapper recapWrapper = buildTicketZ(params);
        if (recapWrapper != null) {
            json.put("data", new JSONObject(recapWrapper));
        }

        return json;
    }

    @Override
    public TicketRecapWrapper buildTicketZ(Params params) {
        Set<TicketZDTO> tickes = dataPerUser(params);
        if (tickes.isEmpty()) {
            return null;
        }
        return buildTicketBody(tickes);
    }

    private TicketRecapWrapper buildTicketBody(Set<TicketZDTO> tickets) {

        if (tickets.isEmpty()) {
            return null;
        }
        TicketRecapWrapper wrapper = new TicketRecapWrapper();

        List<TicketRecap> lstData = new ArrayList<>();
        long totalEsp = 0;
        long totalCredit = 0;
        long totalCheque = 0;
        long totalVirement = 0;
        long totalCB = 0;
        long differe = 0;
        long montantMtn = 0;
        long montantOrange = 0;
        long montantMoov = 0;
        long montantWave = 0;
        long montantDjamo = 0;
        Map<String, Long> totauxAutresMobiles = totauxAutresMobiles(tickets);
        List<ModePaymentAmount> totauxGl = new ArrayList<>();
        for (TicketZDTO v : tickets) {
            TicketRecap ticketRecap = new TicketRecap();
            List<ModePaymentAmount> modePaymentAmounts = new ArrayList<>();
            List<ModePaymentAmount> totaux = new ArrayList<>();
            long totalEspUser = (v.getTotalEsp() + v.getTotalEntreeEsp() + v.getTotalReglementEsp()
                    + v.getTotalSortieEsp() + v.especesTicketMonnaie());
            totalEsp += totalEspUser;
            totalCredit += (v.getTotalCredit() + v.getTotalEntreeCredit() + v.getTotalReglementCredit()
                    + v.getTotalSortieCredit());
            totalCheque += (v.getTotalCheque() + v.getTotalEntreeCheque() + v.getTotalReglementCheque()
                    + v.getTotalSortieCheque());
            totalVirement += (v.getTotalVirement() + v.getTotalEntreeVirement() + v.getTotalReglementVirement()
                    + v.getTotalSortieVirement());
            totalCB += (v.getTotalCB() + v.getTotalEntreeCB() + v.getTotalReglementCB() + v.getTotalSortieCB());
            differe += v.getDiffere();
            montantWave += (v.getMontantWave() + v.getMontantSortieWave() + v.getMontantEntreeWave());
            montantDjamo += (v.getMontantDjamo() + v.getMontantSortieDjamo() + v.getMontantEntreeDjamo());
            montantMtn += (v.getMontantMtn() + v.getMontantSortieMtn() + v.getMontantEntreeMtn());
            montantMoov += (v.getMontantMoov() + v.getMontantSortieMoov() + v.getMontantEntreeMoov());
            montantOrange += (v.getMontantOrange() + v.getMontantSortieOrange() + v.getMontantEntreeOrange());

            ticketRecap.setUser(v.getUser());
            if (v.getTotalEsp() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount(TicketZCalculs.LIBELLE_ESPECE_VENTES,
                        NumberUtils.formatLongToString(v.getTotalEsp()));
                modePaymentAmounts.add(modePaymentAmount);

            }
            if (v.getTotalCredit() != 0) {

                ModePaymentAmount modePaymentAmount = new ModePaymentAmount(TicketZCalculs.LIBELLE_CREDIT,
                        NumberUtils.formatLongToString(v.getTotalCredit()));
                modePaymentAmounts.add(modePaymentAmount);
            }

            if (v.getTotalEntreeEsp() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Espèce Entrée",
                        NumberUtils.formatLongToString(v.getTotalEntreeEsp()));
                modePaymentAmounts.add(modePaymentAmount);
            }
            if (v.getTotalReglementEsp() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Espèce Règlement",
                        NumberUtils.formatLongToString(v.getTotalReglementEsp()));
                modePaymentAmounts.add(modePaymentAmount);

            }
            if (v.getTotalSortieEsp() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Espèce Sortie",
                        NumberUtils.formatLongToString(v.getTotalSortieEsp()));
                modePaymentAmounts.add(modePaymentAmount);
            }
            if (v.getTotalTicketMonnaieConserve() != 0) {
                modePaymentAmounts
                        .add(new ModePaymentAmount(rest.service.ticketmonnaie.TicketMonnaieRegles.LIBELLE_CONSERVE,
                                NumberUtils.formatLongToString(v.getTotalTicketMonnaieConserve())));
            }
            if (v.getTotalTicketMonnaieRembourse() != 0) {
                modePaymentAmounts
                        .add(new ModePaymentAmount(rest.service.ticketmonnaie.TicketMonnaieRegles.LIBELLE_REMBOURSE,
                                NumberUtils.formatLongToString(v.getTotalTicketMonnaieRembourse())));
            }

            if (v.getMontantOrange() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("OM (vno/vo)",
                        NumberUtils.formatLongToString(v.getMontantOrange()));
                modePaymentAmounts.add(modePaymentAmount);
            }
            if (v.getMontantWave() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("WAVE (vno/vo)",
                        NumberUtils.formatLongToString(v.getMontantWave()));
                modePaymentAmounts.add(modePaymentAmount);
            }
            if (v.getMontantDjamo() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("DJAMO (vno/vo)",
                        NumberUtils.formatLongToString(v.getMontantDjamo()));
                modePaymentAmounts.add(modePaymentAmount);
            }
            if (v.getMontantMtn() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("MTN (vno/vo)",
                        NumberUtils.formatLongToString(v.getMontantMtn()));
                modePaymentAmounts.add(modePaymentAmount);
            }
            if (v.getMontantMoov() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("MOOV (vno/vo)",
                        NumberUtils.formatLongToString(v.getMontantMoov()));
                modePaymentAmounts.add(modePaymentAmount);
            }
            // « dont vente dépôt » : une ventilation, pas un total de plus. Absente quand il n'y a pas eu de
            // vente en dépôt, donc invisible pour qui n'en fait pas.
            for (java.util.Map.Entry<String, Long> depot : v.getVentesEnDepot().entrySet()) {
                if (depot.getValue() != null && depot.getValue() != 0) {
                    modePaymentAmounts.add(new ModePaymentAmount("dont vente dépôt " + depot.getKey(),
                            NumberUtils.formatLongToString(depot.getValue())));
                }
            }
            for (TicketZDTO.AutreMobile autre : v.getAutresMobiles().values()) {
                if (autre.getVente() != 0) {
                    modePaymentAmounts.add(new ModePaymentAmount(autre.getLibelle() + " (vno/vo)",
                            NumberUtils.formatLongToString(autre.getVente())));
                }
            }
            if (v.getDiffere() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Différé",
                        NumberUtils.formatLongToString(v.getDiffere()));
                modePaymentAmounts.add(modePaymentAmount);
            }
            if (TicketZCalculs.aTicketMonnaie(v)) {
                // Demande du 04/12 : especes, solde du ticket monnaie et point caissiere reel bien distincts
                totaux.add(new ModePaymentAmount(TicketZCalculs.LIBELLE_ESPECE_HORS_TM,
                        NumberUtils.formatLongToString(TicketZCalculs.especesHorsTicketMonnaie(v))));
                totaux.add(new ModePaymentAmount(TicketZCalculs.LIBELLE_SOLDE_TM,
                        NumberUtils.formatLongToString(TicketZCalculs.soldeTicketMonnaie(v))));
                totaux.add(new ModePaymentAmount(TicketZCalculs.LIBELLE_POINT_REEL,
                        NumberUtils.formatLongToString(totalEspUser)));
            } else if (totalEspUser != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total espèce",
                        NumberUtils.formatLongToString(totalEspUser));
                totaux.add(modePaymentAmount);
            }

            if (v.getTotalCheque() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Ch (vno/vo)",
                        NumberUtils.formatLongToString(v.getTotalCheque()));
                totaux.add(modePaymentAmount);
            }

            if (v.getTotalCB() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total CB (vno/vo)",
                        NumberUtils.formatLongToString(v.getTotalCB()));
                totaux.add(modePaymentAmount);
            }
            if (v.getTotalVirement() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Vir",
                        NumberUtils.formatLongToString(v.getTotalVirement()));
                totaux.add(modePaymentAmount);
            }
            if (v.getTotalEntreeCheque() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Entrée Chèque",
                        NumberUtils.formatLongToString(v.getTotalEntreeCheque()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantEntreeOrange() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Entrée OM",
                        NumberUtils.formatLongToString(v.getMontantEntreeOrange()));
                totaux.add(modePaymentAmount);
            }

            if (v.getMontantEntreeWave() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Entrée WAVE",
                        NumberUtils.formatLongToString(v.getMontantEntreeWave()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantEntreeDjamo() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Entrée DJAMO",
                        NumberUtils.formatLongToString(v.getMontantEntreeDjamo()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantEntreeMtn() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Entrée MTN",
                        NumberUtils.formatLongToString(v.getMontantEntreeMtn()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantEntreeMoov() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Entrée MOOV",
                        NumberUtils.formatLongToString(v.getMontantEntreeMoov()));
                totaux.add(modePaymentAmount);
            }
            for (TicketZDTO.AutreMobile autre : v.getAutresMobiles().values()) {
                if (autre.getEntree() != 0) {
                    totaux.add(new ModePaymentAmount("Total Entrée " + autre.getLibelle(),
                            NumberUtils.formatLongToString(autre.getEntree())));
                }
            }
            if (v.getTotalEntreeCB() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Entrée CB",
                        NumberUtils.formatLongToString(v.getTotalEntreeCB()));
                totaux.add(modePaymentAmount);
            }
            if (v.getTotalEntreeVirement() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total entrée.Vir",
                        NumberUtils.formatLongToString(v.getTotalEntreeVirement()));
                totaux.add(modePaymentAmount);
            }
            if (v.getTotalReglementCheque() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Regl Ch",
                        NumberUtils.formatLongToString(v.getTotalReglementCheque()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantReglementOrange() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total.Regl.OM",
                        NumberUtils.formatLongToString(v.getMontantReglementOrange()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantReglementWave() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total.Regl.WAVE",
                        NumberUtils.formatLongToString(v.getMontantReglementWave()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantReglementDjamo() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total.Regl.DJAMO",
                        NumberUtils.formatLongToString(v.getMontantReglementDjamo()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantReglementMtn() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total.Regl.MTN",
                        NumberUtils.formatLongToString(v.getMontantReglementMtn()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantReglementMoov() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total.Regl.MOOV",
                        NumberUtils.formatLongToString(v.getMontantReglementMoov()));
                totaux.add(modePaymentAmount);
            }
            for (TicketZDTO.AutreMobile autre : v.getAutresMobiles().values()) {
                if (autre.getReglement() != 0) {
                    totaux.add(new ModePaymentAmount("Total.Regl." + autre.getLibelle(),
                            NumberUtils.formatLongToString(autre.getReglement())));
                }
            }
            if (v.getTotalReglementCB() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Regl CB",
                        NumberUtils.formatLongToString(v.getTotalReglementCB()));
                totaux.add(modePaymentAmount);
            }
            if (v.getTotalReglementVirement() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Regl Vir",
                        NumberUtils.formatLongToString(v.getTotalReglementVirement()));
                totaux.add(modePaymentAmount);
            }

            if (v.getTotalSortieCheque() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Sortie Ch",
                        NumberUtils.formatLongToString(v.getTotalSortieCheque()));
                totaux.add(modePaymentAmount);
            }
            if (v.getTotalSortieCB() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Sortie CB",
                        NumberUtils.formatLongToString(v.getTotalSortieCB()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantSortieOrange() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total.Sortie.OM",
                        NumberUtils.formatLongToString(v.getMontantSortieOrange()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantSortieWave() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total.Sortie.WAVE",
                        NumberUtils.formatLongToString(v.getMontantSortieWave()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantSortieDjamo() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total.Sortie.DJAMO",
                        NumberUtils.formatLongToString(v.getMontantSortieDjamo()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantSortieMtn() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total.Sortie.MTN",
                        NumberUtils.formatLongToString(v.getMontantSortieMtn()));
                totaux.add(modePaymentAmount);
            }
            if (v.getMontantSortieMoov() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total.Sortie.MOOV",
                        NumberUtils.formatLongToString(v.getMontantSortieMoov()));
                totaux.add(modePaymentAmount);
            }
            for (TicketZDTO.AutreMobile autre : v.getAutresMobiles().values()) {
                if (autre.getSortie() != 0) {
                    totaux.add(new ModePaymentAmount("Total.Sortie." + autre.getLibelle(),
                            NumberUtils.formatLongToString(autre.getSortie())));
                }
            }
            if (v.getTotalSortieVirement() != 0) {
                ModePaymentAmount modePaymentAmount = new ModePaymentAmount("Total Sortie Vir",
                        NumberUtils.formatLongToString(v.getTotalSortieVirement()));
                totaux.add(modePaymentAmount);
            }
            ticketRecap.setModePaymentAmounts(modePaymentAmounts);
            ticketRecap.setTotaux(totaux);
            lstData.add(ticketRecap);
        }

        // Demande du 04/12 : chiffre d'affaires total global en tete des totaux
        totauxGl.add(new ModePaymentAmount(TicketZCalculs.LIBELLE_CA_GLOBAL,
                NumberUtils.formatLongToString(TicketZCalculs.chiffreAffairesGlobal(tickets))));
        // Retour du 05/12 : les produits hors chiffre d'affaires, a part (leur argent reste dans les especes)
        long horsCaGlobal = TicketZCalculs.horsChiffreAffairesGlobal(tickets);
        if (horsCaGlobal != 0) {
            totauxGl.add(new ModePaymentAmount(TicketZCalculs.LIBELLE_HORS_CA,
                    NumberUtils.formatLongToString(horsCaGlobal)));
        }
        if (totalEsp != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount("TOTAL ESP",
                    NumberUtils.formatLongToString(totalEsp));
            totauxGl.add(modePaymentAmount);
        }

        if (montantOrange != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount("TOTAL OM",
                    NumberUtils.formatLongToString(montantOrange));
            totauxGl.add(modePaymentAmount);

        }
        if (montantWave != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount("TOTAL WAVE",
                    NumberUtils.formatLongToString(montantWave));
            totauxGl.add(modePaymentAmount);

        }
        if (montantDjamo != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount("TOTAL DJAMO",
                    NumberUtils.formatLongToString(montantDjamo));
            totauxGl.add(modePaymentAmount);

        }
        if (montantMtn != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount("TOTAL MTN",
                    NumberUtils.formatLongToString(montantMtn));
            totauxGl.add(modePaymentAmount);
        }
        if (montantMoov != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount("TOTAL MOOV",
                    NumberUtils.formatLongToString(montantMoov));
            totauxGl.add(modePaymentAmount);
        }
        totauxAutresMobiles.forEach((libelle, montant) -> totauxGl
                .add(new ModePaymentAmount("TOTAL " + libelle, NumberUtils.formatLongToString(montant))));

        if (totalCheque != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount("TOTAL CH",
                    NumberUtils.formatLongToString(totalCheque));
            totauxGl.add(modePaymentAmount);
        }

        if (totalCB != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount("TOTAL CB",
                    NumberUtils.formatLongToString(totalCB));
            totauxGl.add(modePaymentAmount);
        }

        if (totalVirement != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount("TOTAL VIR",
                    NumberUtils.formatLongToString(totalVirement));
            totauxGl.add(modePaymentAmount);
        }
        if (differe != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount("TOTAL DIFFERE",
                    NumberUtils.formatLongToString(differe));
            totauxGl.add(modePaymentAmount);
        }
        if (totalCredit != 0) {
            ModePaymentAmount modePaymentAmount = new ModePaymentAmount(TicketZCalculs.LIBELLE_TOTAL_CREDIT,
                    NumberUtils.formatLongToString(totalCredit));
            totauxGl.add(modePaymentAmount);
        }
        long dues = TicketZCalculs.monnaiesDues(tickets), remboursees = TicketZCalculs.monnaiesRemboursees(tickets);
        if (dues != 0 || remboursees != 0) {
            totauxGl.add(
                    new ModePaymentAmount(TicketZCalculs.LIBELLE_MONNAIE_DUE, NumberUtils.formatLongToString(dues)));
            totauxGl.add(new ModePaymentAmount(TicketZCalculs.LIBELLE_MONNAIE_REMBOURSEE,
                    NumberUtils.formatLongToString(remboursees)));
        }
        wrapper.setDatas(lstData);
        wrapper.setTotaux(totauxGl);
        return wrapper;
    }

    @Override
    public JSONObject printReglementFacture(String lgDossierReglementId, TUser user) {
        JSONObject json = new JSONObject();
        try {
            TDossierReglement dossierReglement = getEntityManager().find(TDossierReglement.class, lgDossierReglementId);
            List<TDossierReglementDetail> lstTDossierReglementDetail = getListDossierReglementDetail(
                    lgDossierReglementId);

            int numbretiket = nombreExemplaireMvtCaisseTicket("KEY_TICKET_COUNT");
            MvtTransaction mvtTransaction = findByPkey(lgDossierReglementId);
            TEmplacement emplacement = mvtTransaction.getMagasin();

            PrintService printService = findPrintService();
            if (sansImprimante(printService)) {
                return imprimanteAbsente(ChoixImprimante.REGLEMENT);
            }
            TImprimante imprimante = findImprimanteByName();
            TOfficine officine = findOfficine();
            List<String> datas = generateData(lstTDossierReglementDetail, dossierReglement);
            List<String> infoSellers = generateDataOperateur(mvtTransaction.getUser());
            ImpressionServiceImpl imp = nouvelImprimeur();
            imp.setOTImprimante(imprimante);
            imp.setEmplacement(emplacement);
            imp.setOfficine(officine);
            imp.setService(printService);
            imp.setTypeTicket(Constant.TICKET_REGLEMENT);
            brancherModele(imp, ModeleTicket.REGLEMENT_FACTURE, printService);
            imp.setShowCodeBar(false);
            imp.setOperation(dossierReglement.getDtCREATED());
            imp.setIntBegin(0);
            TFacture facture = dossierReglement.getLgFACTUREID();
            List<String> infotiersPayants = generateDataTiersPayant(facture.getTiersPayant());
            imp.setTitle("Règlement de la facture N°" + facture.getStrCODEFACTURE());
            boolean duplicata = titrerEdition(imp, rest.service.ticket.EditionTicket.REGLEMENT_FACTURE,
                    lgDossierReglementId, dossierReglement.getDtCREATED());
            imp.buildTicket(datas, infoSellers, infotiersPayants, generateDataSummary(dossierReglement, mvtTransaction),
                    Collections.emptyList(), null);
            for (int i = 0; i < numbretiket; i++) {
                imp.printTicketVente(1);
            }
            tracerEdition(rest.service.ticket.EditionTicket.REGLEMENT_FACTURE, lgDossierReglementId, duplicata);
            json.put("success", true);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("success", false);
        }
        return json;
    }

    private List<TDossierReglementDetail> getListDossierReglementDetail(String lgDossierReglementId) {

        try {
            return em.createQuery(
                    "SELECT t FROM TDossierReglementDetail t WHERE t.lgDOSSIERREGLEMENTID.lgDOSSIERREGLEMENTID = ?1 AND t.strSTATUT = ?2",
                    TDossierReglementDetail.class).setParameter(1, lgDossierReglementId)
                    .setParameter(2, Constant.STATUT_IS_CLOSED).getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    /** Plan du 21/11, point 8.1 : etat d'un envoi du ticket Z sur une periode sans mouvement. */
    static final String SANS_MOUVEMENT = "Non envoyé : aucun mouvement sur la période";

    // @Asynchronous
    @Override
    public String sendToSms(Params params) throws JSONException {
        TUser u = this.sessionHelperService.getCurrentUser();
        params.setOperateur(u);
        TicketRecapWrapper recap = buildTicketZ(params);
        /*
         * plan du 21/11, point 8.1 : periode sans mouvement -> rien a envoyer (avant : NullPointerException, « erreur
         * interne » et « Échec : réessayer » dans le bouton)
         */
        if (recap == null) {
            return SANS_MOUVEMENT;
        }
        String statut = this.smsService.sendSMSStatut(texteTicketZ(recap),
                rest.service.impl.whatsapp.OrigineEnvoi.TICKET_Z, u == null ? null : u.getLgUSERID());
        /* plan du 09/11, point 13 : envoi trace dans le journal des evenements (jamais le texte) */
        tracerTicketZ(u, "SMS", statut);
        return statut;
    }

    /**
     * Plan du 09/11, point 13 : texte de la trace (canal et etat, jamais le texte du ticket), 255 caracteres au plus.
     */
    static String traceTicketZ(String canal, String etat) {
        String t = "Ticket Z envoyé au pharmacien (" + canal + ") : " + StringUtils.defaultIfBlank(etat, "Échec");
        return t.length() > 255 ? t.substring(0, 255) : t;
    }

    /** Plan du 09/11, point 13 : « Ticket Z envoye au pharmacien (canal) : etat », avec l'utilisateur. */
    private void tracerTicketZ(TUser u, String canal, String etat) {
        try {
            String desc = traceTicketZ(canal, etat);
            logService.journaliserSansRisque(u, "TICKET_Z", desc, dal.enumeration.TypeLog.ENVOI_MESSAGE,
                    "whatsapp_message", desc);
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "journal de l'envoi du ticket Z", e);
        }
    }

    /**
     * Plan du 08/11, point 19 : le ticket Z par WhatsApp, texte seul (le meme que le SMS). Suite du plan du 27/12,
     * point 10 : aux numeros du titulaire (« Informations Officine »), a defaut au numero d'administration du SMS. Le
     * texte n'est jamais journalise ; le jeton reste dans le service WhatsApp.
     */
    @Override
    public JSONObject sendToWhatsApp(Params params) {
        List<String> numeros = NumerosTitulaireService.destinataires(numerosTitulaire.lire(),
                util.AppParameters.getInstance().mobile);
        if (numeros.isEmpty()) {
            tracerTicketZ(this.sessionHelperService.getCurrentUser(), "WhatsApp",
                    "Non envoyé : aucun numéro du titulaire ni d'administration");
            return new JSONObject().put("success", false).put("statut", "ECHEC").put("message",
                    "Aucun numéro : renseignez celui du titulaire dans « Informations Officine ».");
        }
        TUser u = this.sessionHelperService.getCurrentUser();
        params.setOperateur(u);
        TicketRecapWrapper recap = buildTicketZ(params);
        /* plan du 21/11, point 8.1 : periode sans mouvement -> rien a envoyer (avant : NullPointerException) */
        if (recap == null) {
            return new JSONObject().put("success", false).put("statut", "ECHEC").put("message", SANS_MOUVEMENT);
        }
        /* suite du plan du 27/12, point 10 : un envoi par numero ; l'echec de l'un n'empeche pas les autres */
        String texte = texteTicketZ(recap);
        List<JSONObject> envois = new ArrayList<>();
        for (String numero : numeros) {
            JSONObject r;
            try {
                r = whatsAppService.envoyerTexte(numero, texte, rest.service.impl.whatsapp.OrigineEnvoi.TICKET_Z,
                        u == null ? null : u.getLgUSERID());
            } catch (RuntimeException e) {
                LOG.log(Level.WARNING, "ticket Z par WhatsApp ({0})", e.getClass().getSimpleName());
                r = new JSONObject().put("success", false).put("statut", "ECHEC").put("message",
                        "Envoi impossible pour le moment.");
            }
            envois.add(r);
            tracerTicketZ(u, "WhatsApp", rest.service.impl.whatsapp.OrigineEnvoi.etat(r.optString("statut", "ECHEC")));
        }
        return bilanEnvois(envois);
    }

    /** Reponse unique de plusieurs envois : reussie si tous sont partis, sinon combien et le premier motif. */
    static JSONObject bilanEnvois(List<JSONObject> envois) {
        if (envois.size() == 1) {
            return envois.get(0);
        }
        int partis = 0;
        boolean simule = false;
        JSONObject echec = null;
        for (JSONObject r : envois) {
            if (r.optBoolean("success")) {
                partis++;
                simule |= r.optBoolean("simule");
            } else if (echec == null) {
                echec = r;
            }
        }
        JSONObject bilan = new JSONObject().put("success", echec == null).put("simule", simule).put("envoyes", partis)
                .put("destinataires", envois.size());
        if (echec == null) {
            return bilan.put("statut", envois.get(0).optString("statut")).put("message",
                    "Envoyé à " + partis + " numéros.");
        }
        return bilan.put("statut", "ECHEC").put("message", "Envoyé à " + partis + " numéro(s) sur " + envois.size()
                + ". " + echec.optString("message", "Envoi refusé."));
    }

    @EJB
    private NumerosTitulaireService numerosTitulaire;

    /** Texte du ticket Z envoye au numero d'administration (SMS et WhatsApp) : par caissier, puis total general. */
    static String texteTicketZ(TicketRecapWrapper recapWrapper) {
        StringBuilder sb = new StringBuilder();
        recapWrapper.getDatas().forEach(ticketRecap -> {
            sb.append("RECAPITULATIF DE ").append(ticketRecap.getUser()).append("\n\n");
            ticketRecap.getModePaymentAmounts().forEach((modePaymentAmount) -> {
                sb.append(modePaymentAmount.getModeLibelle()).append(": ").append(modePaymentAmount.getMontant())
                        .append("\n");
            });
            sb.append("\n").append("TOTAL ").append(ticketRecap.getUser()).append("\n");
            ticketRecap.getTotaux().forEach((modePaymentAmount) -> {
                sb.append(modePaymentAmount.getModeLibelle()).append(": ").append(modePaymentAmount.getMontant())
                        .append("\n");
            });
        });

        sb.append("\n").append("TOTAL GENERAL").append("\n\n");
        recapWrapper.getTotaux().forEach((modePaymentAmount) -> {
            sb.append(modePaymentAmount.getModeLibelle()).append(": ").append(modePaymentAmount.getMontant())
                    .append("\n");
        });
        return sb.toString();
    }
}
