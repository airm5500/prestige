/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.Params;
import dal.HMvtProduit;
import dal.Notification;
import dal.NotificationClient;
import dal.Rupture;
import dal.TBonLivraison;
import dal.TBonLivraisonDetail;
import dal.TClient;
import dal.TEmplacement;
import dal.TEtiquette;
import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TFamilleStock;
import dal.TGrossiste;
import dal.TInventaire;
import dal.TInventaireFamille;
import dal.TLot;
import dal.TOfficine;
import dal.TOrder;
import dal.TOrderDetail;
import dal.TParameters;
import dal.TPreenregistrement;
import dal.TPreenregistrementDetail;
import dal.TRuptureHistory;
import dal.TTypeStockFamille;
import dal.TTypeetiquette;
import dal.TUser;
import dal.TWarehouse;
import dal.Typemvtproduit;
import dal.enumeration.TypeLog;
import dal.enumeration.TypeNotification;
import java.io.IOException;
import java.io.InputStreamReader;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.atomic.LongAdder;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionManagement;
import javax.ejb.TransactionManagementType;
import javax.inject.Inject;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.CriteriaUpdate;
import javax.persistence.criteria.Root;
import javax.servlet.http.Part;
import javax.transaction.HeuristicMixedException;
import javax.transaction.HeuristicRollbackException;
import javax.transaction.NotSupportedException;
import javax.transaction.RollbackException;
import javax.transaction.Status;
import javax.transaction.SystemException;
import javax.transaction.UserTransaction;
import org.apache.commons.collections4.ListUtils;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.apache.commons.lang3.StringUtils;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.CommandeService;
import rest.service.dto.ReconcilierLigneDTO;
import rest.service.LogService;
import rest.service.MouvementProduitService;
import rest.service.MvtProduitService;
import rest.service.NotificationService;
import rest.service.OrderService;
import rest.service.SessionHelperService;
import rest.service.SmsService;
import rest.service.TransactionService;
import util.Constant;
import util.DateCommonUtils;
import util.DateConverter;
import util.NotificationUtils;
import util.NumberUtils;
import rest.service.utils.ReportExcelExportService;

/**
 *
 * @author DICI
 */
@Stateless
@TransactionManagement(TransactionManagementType.BEAN)
public class CommandeServiceImpl implements CommandeService {

    private static final Logger LOG = Logger.getLogger(CommandeServiceImpl.class.getName());

    @EJB
    private MvtProduitService mvtProduitService;
    @EJB
    private MouvementProduitService mouvementProduitService;
    @EJB
    private TransactionService transactionService;
    @EJB
    private LogService logService;
    @EJB
    private OrderService orderService;
    @EJB
    private rest.service.SuggestionReserveService suggestionReserveService;
    @EJB
    private rest.service.SuggestionService suggestionService;
    @EJB
    private rest.service.VentesRateesService ventesRateesService;

    @EJB
    private rest.service.correspondance.CorrespondanceGrossisteService correspondanceGrossisteService;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private NotificationService notificationService;
    @EJB
    private SmsService smsService;
    /* plan du 21/11, point 11 : message d'avoir par WhatsApp (KEY_SMS_AVOIR_CANAL) */
    @EJB
    private rest.service.WhatsAppService whatsAppService;
    @EJB
    private SessionHelperService sessionHelperService;
    /* plan du 08/12, point 1 : inventaire cloture dans l'historique des fiches, ecrit en differe */
    @EJB
    private rest.service.impl.journal.JournalInventaireService journalInventaireService;
    @EJB
    private ReportExcelExportService reportExcelExportService;
    /* demande du 16/12 (suivi, point 2) : code de la fiche ecrit dans la transaction de l'association */
    @EJB
    private rest.service.ProduitService produitService;

    public EntityManager getEm() {
        return em;
    }

    @Inject
    private UserTransaction userTransaction;

    public List<Object[]> listLot(String refBon, String idArticle) {
        try {
            CriteriaBuilder cb = this.getEm().getCriteriaBuilder();
            CriteriaQuery<Object[]> cq = cb.createQuery(Object[].class);
            Root<TLot> root = cq.from(TLot.class);
            cq.multiselect(cb.sum(root.get("intNUMBER")), cb.sum(root.get("intNUMBERGRATUIT")),
                    root.get("lgFAMILLEID").get("lgFAMILLEID")).groupBy(root.get("lgFAMILLEID").get("lgFAMILLEID"));
            cq.where(cb.and(cb.equal(root.get("strREFLIVRAISON"), refBon),
                    cb.equal(root.get("lgFAMILLEID").get("lgFAMILLEID"), idArticle),
                    cb.or(cb.isNull(root.get("strSTATUT")),
                            cb.notEqual(root.get("strSTATUT"), LotsBonLivraison.HORS_SERVICE))));
            Query q = this.getEm().createQuery(cq);
            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    @Override
    public JSONObject cloturerBonLivraison(String id) throws JSONException {
        return cloturerBonLivraison(id, false);
    }

    /**
     * Lignes non saisies d'un BL (decision 12 du pharmacien) : ligne commencee dont les lots n'atteignent pas la
     * quantite commandee (refus deja en place, maintenant avec les produits nommes) ; avec « valider avec ecart »,
     * aussi les lignes sans aucun lot. Sans avecEcart, une ligne sans lot reste entree a la quantite commandee
     * (comportement du poste inchange).
     */
    private List<String> produitsNonSaisis(Map<String, List<TLot>> lotsLus, List<TBonLivraisonDetail> lignes,
            boolean avecEcart) {
        List<String> out = new ArrayList<>();
        for (TBonLivraisonDetail bn : lignes) {
            TFamille f = bn.getLgFAMILLEID();
            /*
             * demande du 01/12 (validation des BL crees en lot) : lots deja lus en une requete (lotsDuBon, memes
             * conditions que la requete TLot.findByProduitBonRefEtGrossiste) ; avant, une requete par ligne : 400
             * lectures pour un BL de 400 lignes.
             */
            List<TLot> lots = lotsLus.getOrDefault(f.getLgFAMILLEID(), List.of());
            int saisi = LotsBonLivraison.saisi(lots);
            if ((!lots.isEmpty() && saisi < bn.getIntQTECMDE()) || (avecEcart && lots.isEmpty())) {
                out.add(f.getIntCIP() + " " + f.getStrNAME() + " (" + saisi + "/" + bn.getIntQTECMDE() + ")");
            }
        }
        return out;
    }

    @Override
    public JSONObject cloturerBonLivraison(String id, boolean avecEcart) throws JSONException {
        return cloturerBonLivraison(id, avecEcart, false);
    }

    /** Demande 59 : lots d'une ligne sous la forme {intNUMBER, intNUMBERGRATUIT} (regle ReceptionEcart). */
    private static List<int[]> quantitesDesLots(List<TLot> lots) {
        return lots.stream().map(l -> new int[] { Objects.requireNonNullElse(l.getIntNUMBER(), 0),
                Objects.requireNonNullElse(l.getIntNUMBERGRATUIT(), 0) }).collect(Collectors.toList());
    }

    /**
     * Demande 59 (plan du 08/11) : avec {@code modeRecu}, la cloture entre en stock SEULEMENT ce qui a ete reçu (somme
     * des lots, UG comprises, plafond actuel) ; une ligne sans lot n'entre rien ({@code int_QTE_RECUE} = 0,
     * {@code int_QTE_MANQUANT} = commande) ; la peremption n'est controlee que sur les lots saisis ; un BL sans aucun
     * lot est refuse. La reponse porte {@code ecarts} et {@code totalManquant}. Sans {@code modeRecu}, comportement
     * strictement inchange (avec ou sans ecart).
     */
    @Override
    public JSONObject cloturerBonLivraison(String id, boolean avecEcart, boolean modeRecu) throws JSONException {
        return cloturerBonLivraison(id, avecEcart, modeRecu, false);
    }

    /**
     * Retours du 22/11 (lot 10, point 3) : avec {@code differerAvoirs} (ecran d'entree en stock, qui affiche ensuite la
     * fenetre des produits en avoir), les messages d'avoir sont prepares mais pas envoyes : ils partent depuis la
     * fenetre (choix SMS / WhatsApp) ou a sa fermeture (canal par defaut), voir AvoirsEnvoiService. Sans ce drapeau,
     * envoi strictement inchange.
     */
    @Override
    public JSONObject cloturerBonLivraison(String id, boolean avecEcart, boolean modeRecu, boolean differerAvoirs)
            throws JSONException {
        try {
            return cloturerBonLivraisonSuivi(id, avecEcart, modeRecu, differerAvoirs);
        } finally {
            stocksDuBon = null; // instance sans etat entre deux appels
        }
    }

    private JSONObject cloturerBonLivraisonSuivi(String id, boolean avecEcart, boolean modeRecu, boolean differerAvoirs)
            throws JSONException {
        JSONObject json = new JSONObject();
        JSONArray ecarts = new JSONArray();
        int totalManquant = 0;
        /* 14/11 : duree de chaque etape, journalisee en une ligne par bon (numero du bon et durees seulement) */
        final long t0 = System.nanoTime();
        long tDebut = t0, tFinBoucle = t0, tCommit = t0, tApresCommit = t0;
        long dureeStock = 0, dureeLots = 0;

        try {
            TParameters tp = findParameter(Constant.KEY_ACTIVATE_PEREMPTION_DATE);

            TUser user = sessionHelperService.getCurrentUser();
            /* plan du 23/12, point 4 : base coupee = echec annonce, et non « pas le privilège » */
            if (!privilegeAccorde(user, P_ENTREE_EN_STOCK)) {
                return json.put("success", false).put("msg",
                        "Vous n'avez pas le privilège requis pour faire une entrée en stock");
            }

            TBonLivraison bonLivraison = this.getEm().find(TBonLivraison.class, id);
            Set<TPreenregistrementDetail> avoirs0 = new HashSet<>();
            TOfficine officine = getEm().find(TOfficine.class, Constant.OFFICINE);

            if (tp == null) {
                return json.put("success", false).put("msg",
                        "Paramètre d'autorisation de saisie de produit sans date de péremption inexistant");
            }
            boolean peremptionDateIsEnabled = tp.getStrVALUE().trim().equals("1");
            TOrder order = bonLivraison.getLgORDERID();
            TGrossiste grossiste = order.getLgGROSSISTEID();
            if (bonLivraison.getStrSTATUT().equals(Constant.STATUT_IS_CLOSED)) {
                return json.put("success", false).put("msg",
                        "Impossible de trouver ce bon. Verifier s'il ce bon n'est pas deja cloturé");
            }
            /*
             * demande du 24/12 : case « Ajout frais d'expédition » cochee, un bon sans frais renseignes (0 admis)
             * n'entre pas en stock ; le controle vaut pour l'ecran, l'entree en lot et le mobile
             */
            if (fileupload.FraisExpedition.aSaisir(
                    fileupload.FraisExpedition.du(getEm(), grossiste.getLgGROSSISTEID()).isActif(),
                    fileupload.FraisExpedition.deLaCommande(getEm(), order.getLgORDERID()),
                    fileupload.FraisExpedition.duBon(getEm(), id))) {
                return json.put("success", false).put("code", fileupload.FraisExpedition.CODE_OBLIGATOIRES).put("msg",
                        fileupload.FraisExpedition.MSG_OBLIGATOIRES);
            }
            List<TBonLivraisonDetail> lstTBonLivraisonDetail = bonLivraisonDetail(id);
            /*
             * Chantier de performance du 13/11 : les lots du bon sont lus en UNE requete (avant : une requete par
             * ligne, trois fois par ligne), puis regroupes par produit. Memes conditions que
             * TLot.findByProduitBonRefEtGrossiste (numero du BL, grossiste, lots actifs).
             */
            Map<String, List<TLot>> lotsLus = lotsDuBon(bonLivraison);
            if (modeRecu) {
                /* demande 59, choix par defaut : un BL dont aucune ligne n'a de lot n'est pas entre */
                List<Integer> nbLots = lstTBonLivraisonDetail.stream()
                        .map(bn -> lotsLus.getOrDefault(bn.getLgFAMILLEID().getLgFAMILLEID(), List.of()).size())
                        .collect(Collectors.toList());
                if (ReceptionEcart.aucunProduitRecu(nbLots)) {
                    return json.put("success", false).put("code", "AUCUN_RECU").put("msg",
                            "Aucun produit reçu : rien n'est entré en stock. Saisissez au moins un lot, ou laissez le BL ouvert.");
                }
            }
            List<String> nonSaisis = modeRecu ? List.of()
                    : produitsNonSaisis(lotsLus, lstTBonLivraisonDetail, avecEcart);
            if (!nonSaisis.isEmpty()) {
                return json.put("success", false).put("code", Constant.CODE_PRODUITS_NON_SAISIS)
                        .put("produits", new JSONArray(nonSaisis))
                        .put("msg", "Produits non saisis : " + String.join(", ", nonSaisis));
            }
            /*
             * retour du 11/11 (BL R20285250) : le refus nomme les produits dont un lot n'a pas de date ; il est fait
             * avant la transaction, sur tout le BL. Le controle dans la boucle reste en garde.
             */
            if (peremptionDateIsEnabled) {
                List<ReceptionEcart.LignePeremption> lp = new ArrayList<>();
                for (TBonLivraisonDetail bn : lstTBonLivraisonDetail) {
                    TFamille f = bn.getLgFAMILLEID();
                    List<TLot> lots = lotsLus.getOrDefault(f.getLgFAMILLEID(), List.of());
                    lp.add(new ReceptionEcart.LignePeremption(f.getLgFAMILLEID(), f.getIntCIP(), f.getStrNAME(),
                            Boolean.TRUE.equals(f.getBoolCHECKEXPIRATIONDATE()), lots.size(),
                            (int) lots.stream().filter(l -> Objects.isNull(l.getDtPEREMPTION())).count()));
                }
                List<String> sansDate = ReceptionEcart.sansPeremption(lp, modeRecu);
                if (!sansDate.isEmpty()) {
                    return json.put("success", false).put("code", Constant.CODE_PEREMPTION_MANQUANTE)
                            .put("produits", new JSONArray(sansDate))
                            .put("msg", ReceptionEcart.messagePeremption(sansDate));
                }
            }
            /*
             * plan du 12/11 (appaul : 7,5 s par entree, quel que soit le bon) : seuls les avoirs des produits du bon
             * sont lus, et non plus tous les avoirs non servis de la base, lus sans index puis filtres par produit.
             */
            List<TPreenregistrementDetail> avoirs = getAvoirs(lstTBonLivraisonDetail.stream()
                    .map(bn -> bn.getLgFAMILLEID().getLgFAMILLEID()).collect(Collectors.toCollection(TreeSet::new)));
            userTransaction.begin();
            tDebut = System.nanoTime();
            /*
             * Chantier de performance du 13/11 : ce qui etait relu a chaque ligne est lu une fois, dans la transaction
             * : lots du bon (un lot cree pour une ligne sans lot y est ajoute : une ligne suivante du MEME produit le
             * trouve, comme avant), produits « facturé non livré », prix grossiste. Chaque requete dans la boucle
             * forcait en plus l'ecriture de tout ce qui etait en attente.
             */
            Map<String, List<TLot>> lotsDuBon = lotsDuBon(bonLivraison);
            Set<String> factureNonLivre = produitsFactureNonLivre(bonLivraison);
            Map<String, TFamilleGrossiste> prixGrossiste = famillesGrossiste(lstTBonLivraisonDetail,
                    grossiste.getLgGROSSISTEID());
            /*
             * 14/11 (test de bilan, produit present sur deux lignes du bon) : les lignes sont lues AVANT la
             * transaction, leurs fiches produit sont donc detachees. La 2e ligne d'un meme produit renvoyait la fiche
             * avec une version perimee : OptimisticLockException, l'entree echouait (« erreur interne »). Les fiches et
             * leur stock au rayon de l'utilisateur sont lus ici, dans la transaction, en une requete chacun : chaque
             * ligne travaille sur l'objet suivi, le meme pour un produit repete. Cela evite aussi une requete de stock
             * par ligne, qui forcait l'ecriture de tout ce qui etait en attente (75 ms par ligne mesurees).
             */
            Set<String> idsProduits = lstTBonLivraisonDetail.stream().map(bn -> bn.getLgFAMILLEID().getLgFAMILLEID())
                    .collect(Collectors.toCollection(TreeSet::new));
            Map<String, TFamille> fiches = fichesSuivies(idsProduits);
            stocksDuBon = stocksAuRayon(idsProduits, user.getLgEMPLACEMENTID());
            /*
             * demande du 01/12 (validation des BL crees en lot) : les lignes, lues avant la transaction, etaient
             * detachees ; merge relisait chaque ligne en base (une requete par ligne). Elles sont relues ici en une
             * requete, suivies par la transaction ; l'ordre de la boucle reste celui de la premiere lecture.
             */
            Map<String, TBonLivraisonDetail> lignesSuivies = new HashMap<>();
            bonLivraisonDetail(id).forEach(l -> lignesSuivies.put(l.getLgBONLIVRAISONDETAIL(), l));
            Boolean depuisBlvDuBon = null;
            JSONArray ugArray = new JSONArray();
            // Produits dont le stock rayon augmente : ils seront evalues APRES le commit, pour voir
            // s'ils passent au-dessus du seuil reserve et appellent un rangement en reserve.
            Set<String> famillesEntreesEnStock = new java.util.LinkedHashSet<>();
            /* plan du 08/11, point 13 : produits reellement entres (quantite > 0), pour les ventes ratees */
            Set<String> produitsRecus = new java.util.LinkedHashSet<>();
            for (TBonLivraisonDetail lue : lstTBonLivraisonDetail) {
                final TBonLivraisonDetail bn = lignesSuivies.getOrDefault(lue.getLgBONLIVRAISONDETAIL(), lue);
                TFamille suivie = fiches.get(bn.getLgFAMILLEID().getLgFAMILLEID());
                final TFamille oFamille = suivie != null ? suivie : this.getEm().merge(bn.getLgFAMILLEID());
                List<TLot> lots = new ArrayList<>(lotsDuBon.getOrDefault(oFamille.getLgFAMILLEID(), List.of()));
                if (!modeRecu || !lots.isEmpty()) {
                    famillesEntreesEnStock.add(oFamille.getLgFAMILLEID());
                }
                if (peremptionDateIsEnabled && oFamille.getBoolCHECKEXPIRATIONDATE()
                        && ReceptionEcart.peremptionManquante(modeRecu, lots.size(),
                                (int) lots.stream().filter(l -> Objects.isNull(l.getDtPEREMPTION())).count())) {
                    annulerTransactionOuverte("dates de peremption manquantes");
                    return json.put("success", false).put("msg",
                            "Certaines dates de péremptions ne sont pas renseignées");
                }

                /* demande du 28/10 (point 22) : quantite reellement entree et stock qui en resulte */
                int quantiteEntree;
                int stockApres;
                ReceptionEcart.Ligne r = null;
                if (modeRecu) {
                    /*
                     * demande 59 : seulement le reçu ; les quantites de la ligne sont ecrites telles qu'entrees. Le
                     * plafond (commande + UG prevues) est lu AVANT de reecrire int_QTE_UG.
                     */
                    r = ReceptionEcart.calculer(Objects.requireNonNullElse(bn.getIntQTECMDE(), 0),
                            Objects.requireNonNullElse(bn.getIntQTEUG(), 0), quantitesDesLots(lots));
                    bn.setIntQTERECUE(r.recu);
                    bn.setIntQTEMANQUANT(r.manquant);
                    bn.setIntQTEUG(r.ug);
                    if (r.enEcart()) {
                        totalManquant += r.manquant;
                        ecarts.put(new JSONObject().put("detailId", bn.getLgBONLIVRAISONDETAIL())
                                .put("cip", oFamille.getIntCIP()).put("nom", oFamille.getStrNAME())
                                .put("commande", r.commande).put("recu", r.recu).put("ug", r.ug)
                                .put("manquant", r.manquant));
                    }
                    if (lots.isEmpty()) {
                        /* rien n'est entre : ni lot, ni stock, ni prix ; la ligne est seulement close */
                        bn.setStrSTATUT(Constant.STATUT_IS_CLOSED);
                        bn.setDtUPDATED(new Date());
                        this.getEm().merge(bn);
                        continue;
                    }
                }
                if (lots.isEmpty()) {
                    /*
                     * Audit 06, EN-03 : BL cree depuis un BLV PharmaML, la quantite recue est celle que le grossiste
                     * dit avoir livree ; elle entre, et le reliquat reste. Sans BLV, la quantite commandee (inchange).
                     */
                    if (depuisBlvDuBon == null) {
                        depuisBlvDuBon = blvDuBon(bonLivraison); // une fois par bon (avant : a chaque ligne sans lot)
                    }
                    boolean depuisBlv = depuisBlvDuBon;
                    int entree = depuisBlv ? Objects.requireNonNullElse(bn.getIntQTERECUE(), 0)
                            : Objects.requireNonNullElse(bn.getIntQTECMDE(), 0);
                    long tl = System.nanoTime();
                    TLot cree = createTLot(bn, user, oFamille, entree, bonLivraison.getStrREFLIVRAISON(), grossiste,
                            order.getStrREFORDER(), 0);
                    dureeLots += System.nanoTime() - tl;
                    if (cree != null) {
                        lotsDuBon.computeIfAbsent(oFamille.getLgFAMILLEID(), k -> new ArrayList<>()).add(cree);
                    }
                    quantiteEntree = entree;
                    long ts = System.nanoTime();
                    stockApres = addToStock(bn.getIntPRIXVENTE(), bn.getIntPAF(), bn.getLgBONLIVRAISONDETAIL(), user,
                            entree, 0, oFamille);
                    dureeStock += System.nanoTime() - ts;
                    if (!depuisBlv) {
                        bn.setIntQTERECUE(bn.getIntQTECMDE());
                        bn.setIntQTEMANQUANT(0);
                    }
                    bn.setIntQTEUG(0);
                } else {
                    int cmde = 0;
                    int qu = 0;
                    for (TLot item : lots) {
                        cmde += Objects.requireNonNullElse(item.getIntNUMBER(), 0);
                        qu += Objects.requireNonNullElse(item.getIntNUMBERGRATUIT(), 0);
                        /* audit 06, EN-01 : le reste du lot est sa propre quantite (avant : le cumul des lots) */
                        item.setCurrentStock(Objects.requireNonNullElse(item.getIntNUMBER(), 0));
                        em.merge(item);
                    }

                    Integer entree = LotsBonLivraison.quantiteEntree(lots, bn.getIntQTECMDE(), bn.getIntQTEUG());
                    if (!modeRecu && entree == null) {
                        LOG.log(Level.INFO,
                                String.format("La reception de certains produits n'a pas ete faite %s %d %d  ",
                                        oFamille.getIntCIP(), cmde, bn.getIntQTECMDE()));
                        annulerTransactionOuverte("reception incomplete " + oFamille.getIntCIP());
                        return json.put("success", false).put("msg",
                                "La reception de certains produits n'a pas ete faite. Veuillez verifier vos saisie");
                    }
                    if (r != null) {
                        cmde = r.aEntrer; // demande 59 : meme plafond, lu avant la reecriture des UG
                    } else {
                        cmde = entree;
                    }
                    quantiteEntree = cmde;
                    long ts = System.nanoTime();
                    stockApres = addToStock(bn.getIntPRIXVENTE(), bn.getIntPAF(), bn.getLgBONLIVRAISONDETAIL(), user,
                            cmde, qu, oFamille);
                    dureeStock += System.nanoTime() - ts;

                    if (qu > 0) {

                        String comm = "ENTREE UG Num BL :  " + bonLivraison.getStrREFLIVRAISON() + " PRODUIT : "
                                + oFamille.getIntCIP() + " " + oFamille.getStrNAME() + " QUANTITE " + qu + "  PAR "
                                + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME();
                        logService.updateItem(user, bonLivraison.getStrREFLIVRAISON(), comm, TypeLog.QUANTITE_UG, bn);

                        JSONObject jsonItemUg = new JSONObject();
                        jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), oFamille.getIntCIP());
                        jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), oFamille.getStrNAME());
                        jsonItemUg.put(NotificationUtils.ITEM_QTY.getId(), qu);
                        ugArray.put(jsonItemUg);
                    }

                }

                bn.setStrSTATUT(Constant.STATUT_IS_CLOSED);
                bn.setDtUPDATED(new Date());
                this.getEm().merge(bn);
                oFamille.setDtDATELASTENTREE(new Date());
                oFamille.setDtUPDATED(new Date());
                oFamille.setIntPAF(bn.getIntPAF());
                oFamille.setIntPAT(oFamille.getIntPAF());
                TFamilleGrossiste familleGrossiste = prixGrossiste.get(oFamille.getLgFAMILLEID());
                if (familleGrossiste != null) {
                    familleGrossiste.setIntPAF(bn.getIntPAF());
                }
                /* plan du 17/12, point 9 : meme regle de report, et trace des prix du BL differents non reportes */
                boolean marqueTableau = StringUtils.isNotEmpty(oFamille.getIntT());
                String motifNonReporte = PrixVenteNonReporte.motif(bn.getPrixUni() != null, marqueTableau,
                        bn.getIntPRIXVENTE(), oFamille.getIntPRICE());
                if (motifNonReporte != null) {
                    tracerPrixNonReporte(bonLivraison, grossiste, oFamille, bn, motifNonReporte, user);
                }
                if (PrixVenteNonReporte.reporte(bn.getPrixUni() != null, marqueTableau, bn.getIntPRIXVENTE(),
                        oFamille.getIntPRICE())) {

                    oFamille.setIntPRICE(bn.getIntPRIXVENTE());
                    if (familleGrossiste != null) {
                        familleGrossiste.setIntPRICE(bn.getIntPRIXVENTE());
                    }
                }
                // Retours des tests du 12/09 (point 2) : le taux de marque de la fiche suit chaque entree en stock.
                Integer tauxMarque = TauxMarque.calculer(oFamille.getIntPRICE(), oFamille.getIntPAF());
                if (tauxMarque != null) {
                    oFamille.setIntTAUXMARQUE(tauxMarque);
                }
                this.getEm().merge(oFamille);

                if (familleGrossiste != null) {
                    this.getEm().merge(familleGrossiste);
                }

                /*
                 * Demande du 28/10 (point 22) : le client n'est prevenu de son avoir que si le produit est vraiment
                 * arrive : rien n'est annonce pour un produit facture non livre (aucune quantite entree, ou retour «
                 * facturé non livré » sur ce bon) ni pour un produit dont le stock reste a zero.
                 */
                if (quantiteEntree > 0) {
                    produitsRecus.add(oFamille.getLgFAMILLEID());
                }
                if (AvoirNotifiable.produitDisponible(quantiteEntree, stockApres,
                        factureNonLivre.contains(oFamille.getLgFAMILLEID()))) {
                    avoirs.stream().filter(e -> e.getLgFAMILLEID().equals(oFamille)).forEach(s -> avoirs0.add(s));
                }

            }
            /*
             * Chantier de performance du 13/11 : UNE notification « Entrée quantité UG » par bon, avec tous les
             * produits en UG. Avant, ce bloc etait dans la boucle : chaque ligne suivant la premiere ligne avec UG
             * creait une notification de plus, avec la liste cumulee.
             */
            tFinBoucle = System.nanoTime();
            if (!ugArray.isEmpty()) {
                Map<String, Object> donnee = new HashMap<>();
                donnee.put(NotificationUtils.ITEMS.getId(), ugArray);
                donnee.put(NotificationUtils.NUM_BL.getId(), bonLivraison.getStrREFLIVRAISON());
                donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.QUANTITE_UG.getValue());
                donnee.put(NotificationUtils.USER.getId(), user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
                donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
                donnee.put(NotificationUtils.MONTANT_TVA.getId(),
                        NumberUtils.formatIntToString(bonLivraison.getIntTVA()));
                donnee.put(NotificationUtils.MONTANT_TTC.getId(),
                        NumberUtils.formatIntToString(bonLivraison.getIntHTTC()));
                donnee.put(NotificationUtils.DATE_BON.getId(),
                        DateCommonUtils.formatDate(bonLivraison.getDtDATELIVRAISON()));
                createNotification("", TypeNotification.QUANTITE_UG, user, donnee, bonLivraison.getLgBONLIVRAISONID(),
                        null);
            }

            /* livre non facture (25/12) : les boites entrees passent « à régulariser » */
            this.getEm().flush();
            rest.service.impl.achats.LivreNonFactureService.entreeEnStock(this.getEm(),
                    bonLivraison.getLgBONLIVRAISONID());
            closureOrder(order);
            bonLivraison.setStrSTATUT(Constant.STATUT_IS_CLOSED);
            bonLivraison.setDtUPDATED(new Date());
            bonLivraison.setLgUSERID(user);
            this.getEm().merge(bonLivraison);
            transactionService.addTransactionBL(user, bonLivraison);
            String comm = "ENTREE EN STOCK DU BL " + bonLivraison.getStrREFLIVRAISON() + " PAR "
                    + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME();
            logService.updateItem(user, bonLivraison.getStrREFLIVRAISON(), comm, TypeLog.ENTREE_EN_STOCK, bonLivraison);
            if (modeRecu) {
                /*
                 * demande 59 : le BL est marque « entre au reçu » avec son total manquant (lu par la route des ecarts,
                 * l'etat de controle des achats et le retour des manquants)
                 */
                this.getEm().flush();
                this.getEm()
                        .createNativeQuery("UPDATE t_bon_livraison SET int_MANQUANT_RECEPTION = ?1"
                                + " WHERE lg_BON_LIVRAISON_ID = ?2")
                        .setParameter(1, totalManquant).setParameter(2, bonLivraison.getLgBONLIVRAISONID())
                        .executeUpdate();
                if (ecarts.length() > 0) {
                    logService.updateItem(user, bonLivraison.getStrREFLIVRAISON(),
                            "BL " + bonLivraison.getStrREFLIVRAISON() + " entré avec écart : " + ecarts.length()
                                    + " ligne(s), " + totalManquant + " boîte(s) manquante(s), par "
                                    + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME(),
                            TypeLog.ENTREE_EN_STOCK, bonLivraison);
                }
            }

            Map<String, Object> donnee = new HashMap<>();
            donnee.put(NotificationUtils.NUM_BL.getId(), bonLivraison.getStrREFLIVRAISON());
            donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.ENTREE_EN_STOCK.getValue());
            donnee.put(NotificationUtils.USER.getId(), user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
            donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
            donnee.put(NotificationUtils.MONTANT_TVA.getId(), NumberUtils.formatIntToString(bonLivraison.getIntTVA()));
            donnee.put(NotificationUtils.MONTANT_TTC.getId(), NumberUtils.formatIntToString(bonLivraison.getIntHTTC()));
            donnee.put(NotificationUtils.DATE_BON.getId(),
                    DateCommonUtils.formatDate(bonLivraison.getDtDATELIVRAISON()));
            createNotification(comm, TypeNotification.ENTREE_EN_STOCK, user, donnee, bonLivraison.getLgBONLIVRAISONID(),
                    null);

            Map<TClient, List<TPreenregistrementDetail>> map = avoirs0.stream()
                    .filter(e -> Objects.nonNull(e.getLgPREENREGISTREMENTID().getClient()))
                    .collect(Collectors.groupingBy(e -> e.getLgPREENREGISTREMENTID().getClient()));
            List<String> avoirNotificationIds = new ArrayList<>();
            boolean immediateAvoirSms = isImmediateAvoirSmsEnabled();
            String canalAvoir = AvoirMessage.canal(em);
            map.forEach((k, v) -> {
                if (k != null) {
                    StringBuilder sb = new StringBuilder();
                    sb.append(officine.getStrNOMABREGE()).append(" ").append("M/Mme ");
                    sb.append(k.getStrFIRSTNAME()).append(" ").append(k.getStrLASTNAME())
                            .append(" Vos produits en avoir suivant(s) sont disponibles: ").append("\n");
                    Map<TPreenregistrement, List<TPreenregistrementDetail>> mapp = v.stream()
                            .collect(Collectors.groupingBy(e -> e.getLgPREENREGISTREMENTID()));
                    mapp.forEach((p, values) -> {
                        values.forEach(e -> sb.append("-").append(e.getLgFAMILLEID().getStrNAME()).append("( ")
                                .append(e.getIntAVOIR()).append(" )").append("\n"));
                        sb.append("Ref:  ").append(p.getStrREFTICKET()).append(". Montant vente=")
                                .append(DateConverter.amountFormat(p.getIntPRICE())).append("\n");
                    });
                    sb.append("Merci de nous faire toujours confiance.");

                    Map<String, Object> donneesMap = new HashMap<>();
                    donneesMap.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.AVOIR_PRODUIT.getValue());
                    donneesMap.put(NotificationUtils.MESSAGE.getId(), sb.toString());
                    donneesMap.put(NotificationUtils.USER.getId(),
                            user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
                    donneesMap.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());

                    Notification avoirNotification = createNotification(sb.toString(), TypeNotification.AVOIR_PRODUIT,
                            user, donneesMap, bonLivraison.getLgBONLIVRAISONID(), k);
                    if (avoirNotification != null) {
                        avoirNotificationIds.add(avoirNotification.getId());
                        /* plan du 21/11, point 11 : ventes du message, pour son etat dans la liste des avoirs */
                        AvoirMessage.lier(em, avoirNotification.getId(), mapp.keySet().stream()
                                .map(TPreenregistrement::getLgPREENREGISTREMENTID).collect(Collectors.toList()));
                    }
                }

            });
            tCommit = System.nanoTime();
            userTransaction.commit();
            tApresCommit = System.nanoTime();

            // Correspondances grossistes (lot 2) : les codes lus a l'import de la commande sont confirmes ou
            // contredits par ce BL, APRES le commit et dans leur propre transaction. Rien n'est propage : un
            // incident ici ne remet pas en cause l'entree en stock ; la reception peut etre rejouee (API).
            try {
                correspondanceGrossisteService.appliquerReceptionBl(id);
            } catch (Exception e) {
                LOG.log(Level.WARNING, "Correspondances grossistes non mises a jour apres cloture du BL " + id, e);
            }

            // Suggestions de reserve : evaluation APRES le commit, sinon le stock lu serait celui
            // d'avant l'entree. Rien n'est propage : un incident de suggestion ne doit pas remettre
            // en cause une entree en stock deja validee.
            // Retour du 04/11 : une suggestion par bon, datee du jour et au numero du bon.
            List<String> suggestionsDuBon = new ArrayList<>();
            try {
                suggestionsDuBon = suggestionReserveService.evaluerApresEntree(user, famillesEntreesEnStock,
                        bonLivraison.getStrREFLIVRAISON(), bonLivraison.getLgBONLIVRAISONID());
            } catch (Exception e) {
                LOG.log(Level.WARNING, "Suggestions de reserve non evaluees apres cloture du BL " + id, e);
            }
            /* retours du 13/10 (point 6) : produits du bon dont le seuil de reserve est atteint, montres a l'ecran */
            try {
                /*
                 * demande 60 (droit « Voir les suggestions de réserve ») : un profil sans ce droit ne voit pas les
                 * lignes des suggestions ; la suggestion est creee quand meme. Droit absent de la base : comme avant.
                 */
                json.put("reserve", voitSuggestionsReserve(user)
                        ? suggestionReserveService.lignesOuvertesAuto(user, famillesEntreesEnStock, suggestionsDuBon)
                        : new JSONArray());
            } catch (Exception e) {
                LOG.log(Level.WARNING, "Suggestions de reserve non lues apres cloture du BL " + id, e);
            }
            /*
             * plan du 08/11, point 13 : ventes ratees des produits entres -> « Commandé » (apres le commit : un
             * incident ne remet pas en cause l'entree en stock)
             */
            try {
                json.put("ventesRateesCommandees", ventesRateesService.marquerCommandeesParEntree(produitsRecus,
                        bonLivraison.getStrREFLIVRAISON(), user, bonLivraison.getDtUPDATED()));
            } catch (Exception e) {
                LOG.log(Level.WARNING, "Ventes ratees non marquees apres cloture du BL " + id, e);
            }
            /*
             * 09/12 (produits sous seuil non suggeres, point 2) : la cloture d'un bon ne recalculait pas la suggestion
             * des produits recus. Un produit livre en quantite insuffisante (ou pas livre) restait sous son seuil hors
             * de toute suggestion jusqu'a sa prochaine vente. Apres le commit, un produit par transaction : un incident
             * sur un produit ne remet en cause ni l'entree en stock ni les autres produits.
             */
            int resuggeres = 0;
            for (String idProduit : idsProduits) {
                try {
                    resuggeres += suggestionService.recalculerProduits(Collections.singletonList(idProduit),
                            user.getLgEMPLACEMENTID());
                } catch (Exception e) {
                    LOG.log(Level.WARNING, "Suggestion non recalculee apres cloture du BL " + id, e);
                }
            }
            LOG.log(Level.FINE, "BL {0} : {1} produits dans une suggestion automatique apres cloture",
                    new Object[] { id, resuggeres });

            // Envoi immédiat des SMS d'avoir (après commit pour que la notification
            // soit persistée). Asynchrone : n'impacte pas la réponse de l'entrée en
            // stock. Le job planifié reste le filet de rattrapage en cas d'échec.
            /*
             * plan du 21/11, point 11 : WHATSAPP ou SMS_WHATSAPP -> WhatsApp tout de suite (repli SMS pour
             * SMS_WHATSAPP) ; SMS -> comme avant.
             */
            if (differerAvoirs) {
                json.put("avoirsDifferes", avoirNotificationIds.size());
            } else if (!AvoirMessage.SMS.equals(canalAvoir)) {
                boolean repli = AvoirMessage.SMS_WHATSAPP.equals(canalAvoir);
                for (String avoirNotificationId : avoirNotificationIds) {
                    try {
                        whatsAppService.envoyerNotificationAsync(avoirNotificationId, repli);
                    } catch (Exception e) {
                        LOG.log(Level.SEVERE, "Echec declenchement envoi WhatsApp avoir " + avoirNotificationId, e);
                    }
                }
            } else if (immediateAvoirSms) {
                for (String avoirNotificationId : avoirNotificationIds) {
                    try {
                        smsService.sendSMSByNotificationIdAsync(avoirNotificationId);
                    } catch (Exception e) {
                        LOG.log(Level.SEVERE, "Echec declenchement envoi immediat avoir " + avoirNotificationId, e);
                    }
                }
            }
            long tFin = System.nanoTime();
            LOG.log(Level.INFO, String.format(
                    "Entree en stock du BL %s : %d lignes en %d ms (controles %d, boucle %d dont stock %d et lots %d,"
                            + " fin de transaction %d, commit %d, apres commit %d)",
                    bonLivraison.getStrREFLIVRAISON(), lstTBonLivraisonDetail.size(), (tFin - t0) / 1_000_000,
                    (tDebut - t0) / 1_000_000, (tFinBoucle - tDebut) / 1_000_000, dureeStock / 1_000_000,
                    dureeLots / 1_000_000, (tCommit - tFinBoucle) / 1_000_000, (tApresCommit - tCommit) / 1_000_000,
                    (tFin - tApresCommit) / 1_000_000));

        } catch (IllegalStateException | NumberFormatException | SecurityException | HeuristicMixedException
                | HeuristicRollbackException | NotSupportedException | RollbackException | SystemException
                | JSONException e) {
            try {
                LOG.log(Level.SEVERE, null, e);

                if (userTransaction.getStatus() == Status.STATUS_ACTIVE
                        || userTransaction.getStatus() == Status.STATUS_MARKED_ROLLBACK) {
                    userTransaction.rollback();
                }

                return json.put("success", false).put("msg", "Echec de validation de l'entrée en stock");
            } catch (SystemException ex) {
                LOG.log(Level.SEVERE, null, ex);
            }
        } catch (RuntimeException e) {
            /*
             * 14/11 (test de bilan de l'entree en stock) : une erreur imprevue sortait de la methode avec la
             * transaction ouverte ; le serveur repondait « erreur interne ». Tout est annule et l'ecran recoit un refus
             * clair.
             */
            LOG.log(Level.SEVERE, "Entree en stock du BL " + id + " annulee", e);
            annulerTransactionOuverte("erreur imprevue");
            return json.put("success", false).put("msg",
                    "Echec de validation de l'entrée en stock : rien n'a été enregistré, réessayez.");
        }
        if (modeRecu) {
            return json.put("success", true).put("mode", "RECU").put("ecarts", ecarts)
                    .put("totalManquant", totalManquant).put("msg",
                            ecarts.length() == 0 ? "BL entré en stock : tout a été reçu"
                                    : "BL entré en stock avec écart : " + ecarts.length() + " ligne(s), "
                                            + totalManquant + " boîte(s) manquante(s)");
        }
        return json.put("success", true).put("msg", "Opération effectuée avec success");
    }

    /**
     * 14/11 : annule la transaction de l'entree en stock si elle est encore ouverte, active OU marquee pour annulation
     * (avant : seulement active ; marquee, la methode rendait sa reponse transaction ouverte et le serveur repondait «
     * erreur interne »). Une transaction marquee est tracee : un appel precedent a echoue sans le dire.
     */
    private void annulerTransactionOuverte(String motif) {
        try {
            int statut = userTransaction.getStatus();
            if (statut == Status.STATUS_MARKED_ROLLBACK) {
                LOG.log(Level.WARNING, "Entree en stock : transaction deja marquee pour annulation ({0})", motif);
            }
            if (statut == Status.STATUS_ACTIVE || statut == Status.STATUS_MARKED_ROLLBACK) {
                userTransaction.rollback();
            }
        } catch (SystemException | IllegalStateException | SecurityException e) {
            LOG.log(Level.SEVERE, "annulation de l'entree en stock", e);
        }
    }

    /** Avoirs non servis des produits donnes (lus par paquets de 500 produits). */
    List<TPreenregistrementDetail> getAvoirs(Collection<String> produits) {
        try {
            List<String> ids = new ArrayList<>(produits);
            List<TPreenregistrementDetail> avoirs = new ArrayList<>();
            for (int i = 0; i < ids.size(); i += 500) {
                avoirs.addAll(getEm()
                        .createNamedQuery("TPreenregistrementDetail.findAvoirDesProduits",
                                TPreenregistrementDetail.class)
                        .setParameter("produits", ids.subList(i, Math.min(ids.size(), i + 500))).getResultList());
            }
            return avoirs;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();

        }

    }

    private TEtiquette createEtiquette(TUser u, TWarehouse warehouse, TTypeetiquette typeetiquette, String strCODE,
            String strNAME, TFamille oTFamille, String intNUMBER) {
        TEtiquette tEtiquette = null;
        try {
            tEtiquette = new TEtiquette();
            tEtiquette.setLgETIQUETTEID(UUID.randomUUID().toString());
            tEtiquette.setStrCODE(strCODE);
            tEtiquette.setStrNAME(strNAME);
            tEtiquette.setDtPEROMPTION(warehouse.getDtPEREMPTION());
            tEtiquette.setLgFAMILLEID(oTFamille);
            tEtiquette.setStrSTATUT(Constant.STATUT_ENABLE);
            tEtiquette.setDtCREATED(new Date());
            tEtiquette.setIntNUMBER(intNUMBER);
            tEtiquette.setLgTYPEETIQUETTEID(typeetiquette);
            tEtiquette.setLgEMPLACEMENTID(u.getLgEMPLACEMENTID());
            this.getEm().persist(tEtiquette);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return tEtiquette;
    }

    private TParameters findParameter(String key) {
        try {
            return this.getEm().find(TParameters.class, key);

        } catch (Exception e) {
            return null;
        }
    }

    /**
     * Lots actifs du bon (son numero ET son grossiste), par produit, en une requete : memes conditions que la requete
     * nommee TLot.findByProduitBonRefEtGrossiste. Chantier de performance du 13/11.
     */
    private Map<String, List<TLot>> lotsDuBon(TBonLivraison bon) {
        Map<String, List<TLot>> parProduit = new HashMap<>();
        try {
            List<TLot> lots = em
                    /* demande du 01/12 : la fiche avec le lot (avant : une requete de fiche par lot) */
                    .createQuery("SELECT t FROM TLot t JOIN FETCH t.lgFAMILLEID WHERE t.strREFLIVRAISON = :ref"
                            + " AND t.lgGROSSISTEID.lgGROSSISTEID = :grossiste", TLot.class)
                    .setParameter("ref", bon.getStrREFLIVRAISON())
                    .setParameter("grossiste", bon.getLgORDERID().getLgGROSSISTEID().getLgGROSSISTEID())
                    .getResultList();
            for (TLot l : LotsBonLivraison.actifs(lots)) {
                if (l.getLgFAMILLEID() != null) {
                    parProduit.computeIfAbsent(l.getLgFAMILLEID().getLgFAMILLEID(), k -> new ArrayList<>()).add(l);
                }
            }
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "lotsDuBon", e);
        }
        return parProduit;
    }

    /** Produits du bon rendus au motif « facturé non livré » (code FNL), en une requete (chantier du 13/11). */
    private Set<String> produitsFactureNonLivre(TBonLivraison bon) {
        try {
            return new HashSet<>(getEm().createQuery(
                    "SELECT DISTINCT d.lgFAMILLEID.lgFAMILLEID FROM TRetourFournisseurDetail d"
                            + " WHERE d.lgRETOURFRSID.lgBONLIVRAISONID.lgBONLIVRAISONID = ?1 AND d.lgMOTIFRETOUR.strCODE = 'FNL'",
                    String.class).setParameter(1, bon.getLgBONLIVRAISONID()).getResultList());
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "produitsFactureNonLivre", e);
            return Set.of();
        }
    }

    /**
     * Prix grossiste actif de chaque produit du bon chez ce grossiste, en une requete : memes conditions que
     * {@link #findFamilleGrossiste} (grossiste par identifiant ou par libelle ; le premier trouve par produit).
     */
    private Map<String, TFamilleGrossiste> famillesGrossiste(List<TBonLivraisonDetail> lignes, String grossisteId) {
        Map<String, TFamilleGrossiste> parProduit = new HashMap<>();
        Set<String> produits = lignes.stream().map(l -> l.getLgFAMILLEID().getLgFAMILLEID())
                .collect(Collectors.toCollection(TreeSet::new));
        if (produits.isEmpty()) {
            return parProduit;
        }
        try {
            List<TFamilleGrossiste> lus = getEm()
                    .createQuery("SELECT t FROM TFamilleGrossiste t"
                            + " WHERE t.lgFAMILLEID.lgFAMILLEID IN :produits AND (t.lgGROSSISTEID.lgGROSSISTEID = :g"
                            + " OR t.lgGROSSISTEID.strDESCRIPTION = :g) AND t.strSTATUT = :statut",
                            TFamilleGrossiste.class)
                    .setParameter("produits", new ArrayList<>(produits)).setParameter("g", grossisteId)
                    .setParameter("statut", Constant.STATUT_ENABLE).getResultList();
            for (TFamilleGrossiste fg : lus) {
                parProduit.putIfAbsent(fg.getLgFAMILLEID().getLgFAMILLEID(), fg);
            }
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "famillesGrossiste", e);
        }
        return parProduit;
    }

    /** Retour fournisseur au motif « facturé non livré » (code FNL) pour ce produit sur ce bon (point 22 du 28/10). */
    private boolean retourFactureNonLivre(TBonLivraison bon, TFamille produit) {
        try {
            Long n = getEm()
                    .createQuery(
                            "SELECT COUNT(d) FROM TRetourFournisseurDetail d"
                                    + " WHERE d.lgRETOURFRSID.lgBONLIVRAISONID.lgBONLIVRAISONID = ?1"
                                    + " AND d.lgFAMILLEID.lgFAMILLEID = ?2 AND d.lgMOTIFRETOUR.strCODE = 'FNL'",
                            Long.class)
                    .setParameter(1, bon.getLgBONLIVRAISONID()).setParameter(2, produit.getLgFAMILLEID())
                    .getSingleResult();
            return n != null && n > 0;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "retourFactureNonLivre", e);
            return false;
        }
    }

    /** Ajoute au stock ; rend le stock du produit apres l'entree (point 22 du 28/10). */
    /** Stocks au rayon des produits du bon en cours d'entree, lus dans sa transaction (null hors entree). */
    private Map<String, TFamilleStock> stocksDuBon;

    /** Fiches des produits, suivies par la transaction en cours, en une requete. */
    private Map<String, TFamille> fichesSuivies(Set<String> ids) {
        Map<String, TFamille> out = new HashMap<>();
        if (ids.isEmpty()) {
            return out;
        }
        this.getEm().createQuery("SELECT f FROM TFamille f WHERE f.lgFAMILLEID IN :ids", TFamille.class)
                .setParameter("ids", ids).getResultList().forEach(f -> out.put(f.getLgFAMILLEID(), f));
        return out;
    }

    /**
     * Stock actif de chaque produit a l'emplacement donne, en une requete : meme choix que
     * MvtProduitServiceImpl.findStock (le plus recent).
     */
    private Map<String, TFamilleStock> stocksAuRayon(Set<String> ids, TEmplacement emplacement) {
        Map<String, TFamilleStock> out = new HashMap<>();
        if (ids.isEmpty() || emplacement == null) {
            return out;
        }
        this.getEm().createQuery("SELECT t FROM TFamilleStock t WHERE t.lgFAMILLEID.lgFAMILLEID IN :ids"
                + " AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = :e AND t.strSTATUT = 'enable' ORDER BY t.dtCREATED DESC",
                TFamilleStock.class).setParameter("ids", ids).setParameter("e", emplacement.getLgEMPLACEMENTID())
                .getResultList().forEach(t -> out.putIfAbsent(t.getLgFAMILLEID().getLgFAMILLEID(), t));
        return out;
    }

    private int addToStock(Integer prixU, Integer prixA, String key, TUser u, int qty, int ug, TFamille oFamille) {
        TFamilleStock stock = stocksDuBon != null ? stocksDuBon.get(oFamille.getLgFAMILLEID()) : null;
        int initStock;
        if (stock != null) {
            /* meme mise a jour que MvtProduitServiceImpl.updateStockReturnInitStock, sur le stock deja lu */
            initStock = stock.getIntNUMBERAVAILABLE();
            stock.setIntNUMBERAVAILABLE(stock.getIntNUMBERAVAILABLE() + qty);
            stock.setIntNUMBER(stock.getIntNUMBERAVAILABLE());
            stock.setIntUG(stock.getIntUG() != null ? stock.getIntUG() + ug : ug);
            stock.setDtUPDATED(new Date());
        } else {
            initStock = mvtProduitService.updateStockReturnInitStock(oFamille, u.getLgEMPLACEMENTID(), qty, ug);
        }
        int finalQty = initStock + qty;
        /* audit 06, EN-06 : ancien stock a l'ancien PMP, UG a cout nul, pas de PMP negatif */
        Double ancienPmp = oFamille.getDblPRIXMOYENPONDERE();
        Double pmp = PmpReception.calculer(initStock,
                ancienPmp != null && ancienPmp > 0 ? ancienPmp
                        : Objects.requireNonNullElse(oFamille.getIntPAF(), 0).doubleValue(),
                qty, ug, Objects.requireNonNullElse(prixA, 0));
        if (pmp != null) {
            oFamille.setDblPRIXMOYENPONDERE(pmp);
        }

        mouvementProduitService.saveMvtProduit(prixU, prixA, key, DateConverter.ENTREE_EN_STOCK, oFamille, u,
                u.getLgEMPLACEMENTID(), qty, initStock, finalQty, 0);
        return finalQty;
    }

    private TEtiquette createEtiquette(TBonLivraisonDetail bn, TUser u, TTypeetiquette oTypeetiquette,
            TWarehouse warehouse, TFamille oFamille, String intNUMBER) {
        TEtiquette etiquette = null;
        String result;
        try {
            String typeEtiquetteName = oTypeetiquette.getStrNAME();
            if (typeEtiquetteName.equalsIgnoreCase("CIP")) {
                result = oFamille.getIntCIP();
            } else if (typeEtiquetteName.equalsIgnoreCase("CIP_PRIX")) {
                result = DateConverter.getShortId(4) + "-" + oFamille.getIntCIP() + "-" + bn.getIntPRIXVENTE();
            } else if (typeEtiquetteName.equalsIgnoreCase("CIP_DESIGNATION")) {
                result = DateConverter.getShortId(4) + "-" + oFamille.getIntCIP() + "-" + oFamille.getStrNAME();
            } else if (typeEtiquetteName.equalsIgnoreCase("CIP_PRIX_DESIGNATION")) {
                result = DateConverter.getShortId(4) + "-" + oFamille.getIntCIP() + "-" + bn.getIntPRIXVENTE() + "-"
                        + oFamille.getStrNAME();
            } else if (typeEtiquetteName.equalsIgnoreCase("POSITION")) {
                result = DateConverter.getShortId(4) + "-" + oFamille.getLgZONEGEOID().getStrLIBELLEE();
            } else {
                result = DateConverter.getShortId(4) + "-" + oFamille.getIntCIP() + "-" + bn.getIntPRIXVENTE() + "-"
                        + oFamille.getStrNAME();
            }
            etiquette = createEtiquette(u, warehouse, oTypeetiquette, result, typeEtiquetteName, oFamille, intNUMBER);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }
        return etiquette;
    }

    /**
     * Plan du 17/12, point 9 : ligne de BL dont le prix de vente differe de la fiche sans y etre reporte (motif
     * PrixVenteNonReporte). Lue par le menu « Prix de vente non reportés ».
     */
    private void tracerPrixNonReporte(TBonLivraison bon, TGrossiste grossiste, TFamille famille,
            TBonLivraisonDetail ligne, String motif, TUser user) {
        getEm().createNativeQuery("INSERT INTO t_prix_vente_non_reporte (id, dt_entree, bon_livraison_id, ref_bl,"
                + " grossiste_id, grossiste, famille_id, cip, nom, prix_bl, prix_fiche, motif, user_id, emplacement_id)"
                + " VALUES (?1, NOW(), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)")
                .setParameter(1, java.util.UUID.randomUUID().toString()).setParameter(2, bon.getLgBONLIVRAISONID())
                .setParameter(3, bon.getStrREFLIVRAISON())
                .setParameter(4, grossiste == null ? null : grossiste.getLgGROSSISTEID())
                .setParameter(5, grossiste == null ? null : StringUtils.left(grossiste.getStrLIBELLE(), 100))
                .setParameter(6, famille.getLgFAMILLEID()).setParameter(7, famille.getIntCIP())
                .setParameter(8, StringUtils.left(famille.getStrNAME(), 200)).setParameter(9, ligne.getIntPRIXVENTE())
                .setParameter(10, famille.getIntPRICE()).setParameter(11, motif)
                .setParameter(12, user == null ? null : user.getLgUSERID())
                .setParameter(13, user == null || user.getLgEMPLACEMENTID() == null ? null
                        : user.getLgEMPLACEMENTID().getLgEMPLACEMENTID())
                .executeUpdate();
    }

    private void addWarehouse(TBonLivraisonDetail bn, TUser user, TFamille oTFamille, Integer intNUMBER,
            TGrossiste oGrossiste, String strREFLIVRAISON, Date dtSORTIEUSINE, Date dtPEREMPTION, int intNUMBERGRATUIT,
            TTypeetiquette oTypeetiquette, String strREFORDER, String intNUMLOT) {
        TEtiquette etiquette;
        try {

            TWarehouse warehouse = new TWarehouse();
            warehouse.setLgWAREHOUSEID(UUID.randomUUID().toString());
            warehouse.setLgUSERID(user);
            warehouse.setLgFAMILLEID(oTFamille);
            warehouse.setIntNUMBER(intNUMBER);
            warehouse.setDtPEREMPTION(dtPEREMPTION);
            warehouse.setDtSORTIEUSINE(dtSORTIEUSINE);
            warehouse.setStrREFLIVRAISON(strREFLIVRAISON);
            warehouse.setLgGROSSISTEID(oGrossiste);
            warehouse.setStrREFORDER(strREFORDER);
            warehouse.setDtCREATED(new Date());
            warehouse.setDtUPDATED(warehouse.getDtCREATED());
            warehouse.setIntNUMLOT(intNUMLOT);
            warehouse.setIntNUMBERGRATUIT(intNUMBERGRATUIT);
            warehouse.setStrSTATUT(Constant.STATUT_ENABLE);
            warehouse.setLgTYPEETIQUETTEID(oTypeetiquette == null
                    ? em.find(TTypeetiquette.class, Constant.DEFAUL_TYPEETIQUETTE) : oTFamille.getLgTYPEETIQUETTEID());
            etiquette = createEtiquette(bn, user, warehouse.getLgTYPEETIQUETTEID(), warehouse, oTFamille,
                    String.valueOf(warehouse.getIntNUMBER()));
            warehouse.setStrCODEETIQUETTE(etiquette.getStrCODE());
            this.getEm().persist(warehouse);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }

    }

    private TLot createTLot(TBonLivraisonDetail bn, TUser u, TFamille oFamille, int intNUMBER, String strRELIVRAISON,
            TGrossiste grossiste, String strREFORDER, int intUG) {
        TLot lot = null;
        try {

            lot = new TLot(UUID.randomUUID().toString());
            lot.setDtCREATED(new Date());
            lot.setLgUSERID(u);
            lot.setLgFAMILLEID(oFamille);
            lot.setIntNUMBER(intNUMBER); // quantite commandé + quantité livré
            lot.setDtSORTIEUSINE(lot.getDtCREATED());
            lot.setStrREFLIVRAISON(strRELIVRAISON);
            lot.setLgGROSSISTEID(grossiste);
            lot.setDtUPDATED(lot.getDtCREATED());
            lot.setStrREFORDER(strREFORDER);
            lot.setIntNUMBERGRATUIT(intUG);
            lot.setStrSTATUT(Constant.STATUT_ENABLE);
            lot.setIntQTYVENDUE(0);
            lot.setCurrentStock(intNUMBER);
            this.getEm().persist(lot);
            addWarehouse(bn, u, oFamille, intNUMBER, grossiste, strRELIVRAISON, new Date(), null, 0, null, strREFORDER,
                    null);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }

        return lot;
    }

    @Override
    public void closureOrder(TOrder order) {
        try {
            CriteriaBuilder cb = this.getEm().getCriteriaBuilder();
            CriteriaUpdate<TOrderDetail> cq = cb.createCriteriaUpdate(TOrderDetail.class);
            Root<TOrderDetail> root = cq.from(TOrderDetail.class);
            cq.set(root.get("strSTATUT"), Constant.STATUT_IS_CLOSED).set(root.get("dtUPDATED"), new Date());
            cq.where(cb.equal(root.get("lgORDERID").get("lgORDERID"), order.getLgORDERID()));
            em.createQuery(cq).executeUpdate();
            order.setStrSTATUT(Constant.STATUT_IS_CLOSED);
            order.setRecu(Boolean.TRUE);
            order.setDtUPDATED(new Date());
            em.merge(order);

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }
    }

    private List<TInventaireFamille> findByInventaire(String id) {
        try {
            TypedQuery<TInventaireFamille> q = getEm().createQuery(
                    "SELECT o FROM TInventaireFamille o WHERE o.lgINVENTAIREID.lgINVENTAIREID=?1 AND o.boolINVENTAIRE = ?2",
                    TInventaireFamille.class);
            q.setParameter(1, id);
            q.setParameter(2, Boolean.TRUE);
            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    private Typemvtproduit findById(String id) {
        return getEm().find(Typemvtproduit.class, id);
    }

    public void saveMvtProduit(String pkey, Typemvtproduit typemvtproduit, TFamille famille, TUser lgUSERID,
            TEmplacement emplacement, Integer qteMvt, Integer qteDebut, Integer qteFinale) {
        HMvtProduit h = new HMvtProduit();
        h.setUuid(UUID.randomUUID().toString());
        h.setCreatedAt(LocalDateTime.now());
        h.setEmplacement(emplacement);
        h.setLgUSERID(lgUSERID);
        h.setFamille(famille);
        h.setMvtDate(LocalDate.now());
        h.setValeurTva(0);
        h.setTypemvtproduit(typemvtproduit);
        h.setPrixUn(famille.getIntPRICE());
        h.setPrixAchat(famille.getIntPAF());
        h.setQteMvt(qteMvt);
        h.setQteDebut(qteDebut);
        h.setPkey(pkey);
        h.setQteFinale(qteFinale);
        h.setChecked(true);
        getEm().persist(h);
    }

    /*
     * verifie qu'un privilege actif est associe a l'utilisateur via ses roles (meme chaine t_role_user -> t_role ->
     * t_role_privelege -> t_privilege que bll.userManagement.privilege)
     */
    private static final String P_ENTREE_EN_STOCK = "P_ENTREE_EN_STOCK";

    @Override
    public boolean hasEntreeStockPrivilege() {
        TUser user = sessionHelperService.getCurrentUser();
        return user != null && hasPrivilege(user, P_ENTREE_EN_STOCK);
    }

    /** Droit « Voir les suggestions de réserve » (demande 60, migration V7.2.70 d'une autre branche). */
    static final String P_RESERVE_SUGGESTION = "P_RESERVE_SUGGESTION";

    /**
     * Demande 60 : les lignes de suggestion de reserve ne sont montrees qu'a un profil qui porte P_RESERVE_SUGGESTION.
     * Tant que ce droit n'existe pas (actif) en base, rien ne change : tout le monde les voit, comme avant.
     */
    private boolean voitSuggestionsReserve(TUser user) {
        Object existe = this.getEm()
                .createNativeQuery("SELECT COUNT(*) FROM t_privilege WHERE str_NAME = ?1 AND str_STATUT = 'enable'")
                .setParameter(1, P_RESERVE_SUGGESTION).getSingleResult();
        return Integer.parseInt(existe + "") == 0 || hasPrivilege(user, P_RESERVE_SUGGESTION);
    }

    private boolean hasPrivilege(TUser user, String privilegeName) {
        try {
            return privilegeAccorde(user, privilegeName);
        } catch (Exception e) {
            LOG.log(Level.WARNING, null, e);
            return false;
        }
    }

    /** Idem, sans confondre une lecture impossible (base coupee) avec un refus : l'erreur remonte. */
    private boolean privilegeAccorde(TUser user, String privilegeName) {
        Object result = this.getEm().createNativeQuery("SELECT COUNT(t_privilege.str_NAME) FROM t_role_user "
                + "INNER JOIN t_user ON t_role_user.lg_USER_ID = t_user.lg_USER_ID "
                + "INNER JOIN t_role ON t_role.lg_ROLE_ID = t_role_user.lg_ROLE_ID "
                + "INNER JOIN t_role_privelege ON t_role.lg_ROLE_ID = t_role_privelege.lg_ROLE_ID "
                + "INNER JOIN t_privilege ON t_role_privelege.lg_PRIVILEGE_ID = t_privilege.lg_PRIVELEGE_ID "
                + "WHERE t_privilege.str_NAME = ?1 AND t_user.lg_USER_ID = ?2 AND t_privilege.str_STATUT = 'enable'")
                .setParameter(1, privilegeName).setParameter(2, user.getLgUSERID()).getSingleResult();
        return Integer.parseInt(result + "") > 0;
    }

    @Override
    public JSONObject cloturerInvetaire(String inventaireId) throws JSONException {
        TUser user = sessionHelperService.getCurrentUser();
        JSONObject json = new JSONObject();
        if (!hasPrivilege(user, "P_CLOTURER_INVENTAIRE")) {
            return json.put("success", false).put("msg",
                    "Vous n'avez pas le privilège requis pour clôturer un inventaire");
        }
        // Retour du 13/09 : la cloture traitait les lignes une par une en JPA (deux merge et un persist par ligne,
        // rechargements toutes les dix lignes) : plusieurs minutes pour dix mille lignes. Elle est maintenant faite
        // en ordres SQL ensemblistes, dans une seule transaction, et ecrit a nouveau ce que la procedure stockee de
        // l'ancien ecran ecrivait (stock par type, date du dernier inventaire, mouvement et instantane du jour).
        EntityManager emg = this.getEm();
        boolean transactionOuverte = false;
        ClotureInventaireSuivi suivi = null;
        try {
            userTransaction.begin();
            transactionOuverte = true;
            /*
             * Cahier des charges du 13/12 : l'inventaire est verrouille d'abord, comme par la saisie d'une MAJ rapide
             * sur une ligne : une saisie en cours attend la cloture, puis la voit close ; une seconde cloture aussi.
             * Contre-verification du 13/12 : le verrou est pris AVANT toute lecture ordinaire. Sous REPEATABLE READ, la
             * premiere lecture ordinaire fixe l'instantane : lue avant le verrou, elle cachait a la cloture une MAJ
             * enregistree pendant son attente (MAJ laissee sur une ligne close, sans mouvement).
             */
            @SuppressWarnings("unchecked")
            List<Object> statutVerrouille = emg
                    .createNativeQuery("SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = ?1 FOR UPDATE")
                    .setParameter(1, inventaireId).getResultList();
            TInventaire inventaire = statutVerrouille.isEmpty() ? null : emg.find(TInventaire.class, inventaireId);
            if (inventaire == null) {
                userTransaction.rollback();
                return json.put("success", false).put("msg", "Cet inventaire n'existe plus.");
            }
            emg.refresh(inventaire);
            if (Constant.STATUT_IS_CLOSED.equals(String.valueOf(statutVerrouille.get(0)))) {
                userTransaction.rollback();
                return json.put("success", false).put("msg", "Cet inventaire est déjà clôturé.");
            }
            boolean isReserve = "reserve".equals(inventaire.getStrTYPE());
            String emplacementId = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
            String userId = user.getLgUSERID();
            suivi = ClotureInventaireSuivi.demarrer(inventaireId, isReserve);
            if (!isReserve) {
                emg.createNativeQuery(ClotureInventaireSql.VERROU_RESERVE_MAJ).setParameter("inventaire", inventaireId)
                        .setParameter("emplacement", emplacementId).getSingleResult();
                emg.createNativeQuery(ClotureInventaireSql.VERROU_PRODUITS).setParameter("inventaire", inventaireId)
                        .getSingleResult();
            }
            // Chiffres du recapitulatif, lus AVANT la cloture (les lignes gardent leurs quantites apres).
            Object[] chiffres = (Object[]) emg.createNativeQuery(ClotureInventaireSql.CHIFFRES)
                    .setParameter("inventaire", inventaireId).getSingleResult();
            int count;
            int etape = 0;
            ClotureMajReserve.Bilan majReserve = null;
            if (isReserve) {
                // Inventaire reserve : UNIQUEMENT le stock reserve (type 2), sans toucher au stock rayon.
                // Analyse Leana du 11/12 : la trace d'abord (reserve avant / apres), sinon le suivi complet n'en dit
                // rien.
                emg.createNativeQuery(ClotureInventaireSql.VERROU_RESERVE).setParameter("inventaire", inventaireId)
                        .setParameter("emplacement", emplacementId).getResultList();
                executer(emg, ClotureInventaireSql.MOUVEMENT_RESERVE, inventaireId, emplacementId, userId, null);
                etapeSql(suivi, ++etape, emg, ClotureInventaireSql.STOCK_PAR_TYPE, inventaireId, emplacementId, userId,
                        "2");
            } else {
                /*
                 * Cahier des charges du 13/12 : MAJ rapides et reserves comptees saisies sur les lignes, AVANT
                 * l'inventaire du rayon (son stock de depart est deja le rayon apres MAJ).
                 */
                majReserve = ClotureMajReserve.appliquer(emg, inventaireId, inventaire.getStrNAME(), emplacementId,
                        userId);
                etapeSql(suivi, ++etape, emg, ClotureInventaireSql.STOCK_RAYON, inventaireId, emplacementId, userId,
                        null);
                etapeSql(suivi, ++etape, emg, ClotureInventaireSql.STOCK_PAR_TYPE, inventaireId, emplacementId, userId,
                        ClotureInventaireSql.typeStockRayon(emplacementId));
                etapeSql(suivi, ++etape, emg, ClotureInventaireSql.DERNIER_INVENTAIRE, inventaireId, emplacementId,
                        userId, null);
                etapeSql(suivi, ++etape, emg, ClotureInventaireSql.HISTORIQUE, inventaireId, emplacementId, userId,
                        null);
                suivi.etape(++etape);
                int mouvements = executer(emg, ClotureInventaireSql.MOUVEMENT_CUMUL, inventaireId, emplacementId,
                        userId, null)
                        + executer(emg, ClotureInventaireSql.MOUVEMENT_CREATION, inventaireId, emplacementId, userId,
                                null);
                suivi.etapeFinie(mouvements);
                suivi.etape(++etape);
                int instantanes = executer(emg, ClotureInventaireSql.INSTANTANE_MAJ, inventaireId, emplacementId,
                        userId, null)
                        + executer(emg, ClotureInventaireSql.INSTANTANE_CREATION, inventaireId, emplacementId, userId,
                                null);
                suivi.etapeFinie(instantanes);
            }
            count = etapeSql(suivi, ++etape, emg, ClotureInventaireSql.LIGNES_CLOTUREES, inventaireId, emplacementId,
                    userId, null);
            suivi.etape(++etape);
            inventaire.setStrSTATUT(Constant.STATUT_IS_CLOSED);
            inventaire.setDtUPDATED(new Date());
            inventaire.setLgUSERID(user);
            emg.merge(inventaire);
            userTransaction.commit();
            transactionOuverte = false;
            suivi.etapeFinie(1);
            suivi.terminer(true);
            // Plan du 08/12, point 1 : l'historique des fiches est ecrit apres la cloture validee, a part : la
            // cloture n'en est ni ralentie ni annulee.
            try {
                journalInventaireService.journaliserApresCloture(inventaireId, userId, user.getStrLOGIN());
            } catch (RuntimeException e) {
                LOG.log(Level.WARNING, "historique des fiches de l'inventaire " + inventaireId, e);
            }
            json.put("success", true).put("msg", "Inventaire cloturé; " + count + " Article(s) mis à jour");
            long lignesRetenues = entier(chiffres[0]), lignesEnEcart = entier(chiffres[1]);
            // Retour du 13/09 : le recapitulatif annonce la PART des articles en ecart, pas les unites ajoutees
            // ou retirees, qui ne disaient rien de l'ampleur de l'ecart.
            double partEcart = lignesRetenues == 0 ? 0D : lignesEnEcart * 100D / lignesRetenues;
            json.put("recap",
                    new JSONObject().put("lignes", lignesRetenues).put("ecarts", lignesEnEcart)
                            .put("sansEcart", lignesRetenues - lignesEnEcart).put("pourcentageEcart", partEcart)
                            .put("pourcentageConforme", lignesRetenues == 0 ? 0D : 100D - partEcart)
                            .put("dureeMs", suivi.dureeMs()).put("reserve", isReserve)
                            .put("majReserve", majReserve == null ? 0 : majReserve.maj)
                            .put("ecartsReserve", majReserve == null ? 0 : majReserve.ecartsReserve));
        } catch (ClotureMajReserve.Refus e) {
            // Cahier des charges du 13/12 : une MAJ saisie qui ne peut plus s'appliquer refuse toute la cloture.
            LOG.log(Level.WARNING, "cloture de l''inventaire {0} refusee : {1}",
                    new Object[] { inventaireId, e.getMessage() });
            json.put("success", false).put("msg", e.getMessage());
            if (suivi != null) {
                suivi.terminer(false);
            }
            try {
                userTransaction.rollback();
            } catch (Exception ex) {
                LOG.log(Level.SEVERE, null, ex);
            }
        } catch (Exception e) {
            // Toute erreur (verrou en base, donnee inattendue...) annule l'ensemble : rien n'est ecrit a moitie.
            LOG.log(Level.SEVERE, "cloture de l'inventaire " + inventaireId, e);
            json.put("success", false).put("msg", "La cloture n'a pas abouti");
            if (suivi != null) {
                suivi.terminer(false);
            }
            if (transactionOuverte) {
                try {
                    userTransaction.rollback();
                } catch (Exception ex) {
                    LOG.log(Level.SEVERE, null, ex);
                }
            }
        }
        return json;
    }

    private static long entier(Object v) {
        return v == null ? 0L : ((Number) v).longValue();
    }

    /** Une etape de la cloture = un ordre SQL, annonce au suivi avant et apres. */
    private static int etapeSql(ClotureInventaireSuivi suivi, int numero, EntityManager emg, String sql,
            String inventaireId, String emplacementId, String userId, String typeStock) {
        suivi.etape(numero);
        int lignes = executer(emg, sql, inventaireId, emplacementId, userId, typeStock);
        suivi.etapeFinie(lignes);
        return lignes;
    }

    /** Execute un ordre de la cloture ; les parametres absents de l'ordre ne sont pas poses. */
    private static int executer(EntityManager emg, String sql, String inventaireId, String emplacementId, String userId,
            String typeStock) {
        Query q = emg.createNativeQuery(sql);
        q.setParameter("inventaire", inventaireId);
        if (sql.contains(":emplacement")) {
            q.setParameter("emplacement", emplacementId);
        }
        if (sql.contains(":utilisateur")) {
            q.setParameter("utilisateur", userId);
        }
        if (sql.contains(":typeStock")) {
            q.setParameter("typeStock", typeStock);
        }
        return q.executeUpdate();
    }

    @Override
    public String generateCIP(String cip) {
        String result;
        int resultCIP = 0;

        char[] charArray = cip.toCharArray();

        if (cip.length() == 6) {
            for (int i = 1; i <= charArray.length; i++) {
                resultCIP += Integer.parseInt(charArray[(i - 1)] + "") * (i + 1);
            }

            int mod = resultCIP % 11;
            result = cip + "" + mod;
        } else {
            result = cip;
        }

        return result;
    }

    private TGrossiste getGrossiste(String grossisteId) {

        try {
            TypedQuery<TGrossiste> grossiste = getEm().createQuery(
                    "SELECT t FROM TGrossiste t WHERE (t.lgGROSSISTEID = ?1 OR t.strLIBELLE = ?1 OR t.strCODE = ?1) AND t.strSTATUT = ?2",
                    TGrossiste.class).setParameter(1, grossisteId).setParameter(2, Constant.STATUT_ENABLE);
            return grossiste.getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    private TFamilleGrossiste findFamilleGrossiste(String produitId, String grossisteId) {
        TFamilleGrossiste familleGrossiste = null;
        try {
            TypedQuery<TFamilleGrossiste> qry = this.getEm().createQuery(
                    "SELECT DISTINCT t FROM TFamilleGrossiste t WHERE t.lgFAMILLEID.lgFAMILLEID LIKE ?1 AND (t.lgGROSSISTEID.lgGROSSISTEID = ?2 OR t.lgGROSSISTEID.strDESCRIPTION = ?2) AND t.strSTATUT = ?3 ",
                    TFamilleGrossiste.class).setParameter(1, produitId).setParameter(2, grossisteId)
                    .setParameter(3, Constant.STATUT_ENABLE);
            qry.setMaxResults(1);
            familleGrossiste = qry.getSingleResult();

        } catch (Exception e) {
            // e.printStackTrace();
        }

        return familleGrossiste;
    }

    @Override
    public JSONObject createProduct(Params params) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            if (params.getDescription().length() < 6) {
                json.put("success", false);
                json.put("msg", "Le code CIP doit avoir au minimum 6 caractères");
                return json;

            }
            userTransaction.begin();
            EntityManager entityManager = this.getEm();
            TFamille oFamille = entityManager.find(TFamille.class, params.getRef());
            TGrossiste grossiste = getGrossiste(params.getRefParent());
            TFamilleGrossiste familleGrossiste = findFamilleGrossiste(oFamille.getLgFAMILLEID(),
                    grossiste.getLgGROSSISTEID());
            String strCODEARTICLE = generateCIP(params.getDescription());
            if (familleGrossiste != null) {
                familleGrossiste.setStrCODEARTICLE(strCODEARTICLE);
                familleGrossiste.setDtUPDATED(new Date());
                entityManager.merge(familleGrossiste);

            } else {
                familleGrossiste = new TFamilleGrossiste();
                familleGrossiste.setLgFAMILLEID(oFamille);
                familleGrossiste.setIntPAF(oFamille.getIntPAF());
                familleGrossiste.setIntPRICE(oFamille.getIntPRICE());
                familleGrossiste.setLgGROSSISTEID(grossiste);
                familleGrossiste.setDtUPDATED(new Date());
                familleGrossiste.setDtCREATED(familleGrossiste.getDtUPDATED());
                familleGrossiste.setStrCODEARTICLE(strCODEARTICLE);
                entityManager.persist(familleGrossiste);

            }
            userTransaction.commit();
            json.put("success", true);
            json.put("msg", "Opération effectée avec success ");
        } catch (NotSupportedException | SystemException e) {
            json.put("success", false);
            json.put("msg", "Impossible de creer un code article ERROR :: " + e.getMessage());
            LOG.log(Level.SEVERE, null, e);
            try {
                if (userTransaction.getStatus() == Status.STATUS_ACTIVE
                        || userTransaction.getStatus() == Status.STATUS_MARKED_ROLLBACK) {
                    userTransaction.rollback();
                }
            } catch (SystemException ex) {
                LOG.log(Level.SEVERE, null, ex);
            }

        } catch (RollbackException | HeuristicMixedException | HeuristicRollbackException | SecurityException
                | IllegalStateException ex) {
            LOG.log(Level.SEVERE, null, ex);
        }
        return json;
    }

    @Override
    public String genererReferenceCommande() {
        TParameters parameters = this.getEm().find(TParameters.class, "KEY_LAST_ORDER_COMMAND_NUMBER");
        TParameters params2 = this.getEm().find(TParameters.class, "KEY_SIZE_ORDER_NUMBER");
        JSONArray jsonArray = new JSONArray(parameters.getStrVALUE());
        JSONObject jsonObject = jsonArray.getJSONObject(0);
        LocalDate date = LocalDate.parse(jsonObject.getString("str_last_date"),
                DateTimeFormatter.ofPattern("yyyy/MM/dd"));
        int lastCode = 0;
        if (date.equals(LocalDate.now())) {
            lastCode = Integer.parseInt(jsonObject.getString("str_last_date"));
        } else {
            date = LocalDate.now();
        }
        lastCode++;

        String left = StringUtils.leftPad("" + lastCode, Integer.parseInt(params2.getStrVALUE()), '0');
        jsonObject.put("int_last_code", left);
        jsonObject.put("str_last_date", date.format(DateTimeFormatter.ofPattern("yyyy/MM/dd")));
        jsonArray = new JSONArray();
        jsonArray.put(jsonObject);
        parameters.setStrVALUE(jsonArray.toString());
        this.getEm().merge(parameters);
        return LocalDate.now().format(DateTimeFormatter.ofPattern("ddMMyyyy")).concat("_") + left;
    }

    private TFamille findByCipOrEan0(String searchValue, TGrossiste grossiste) {
        try {
            TypedQuery<TFamille> q = getEm().createQuery(
                    "SELECT o FROM TFamille o WHERE o.lgGROSSISTEID =?1 AND (o.intCIP LIKE ?2 OR o.intEAN13 LIKE ?2) AND o.strSTATUT='enable' ",
                    TFamille.class);
            q.setParameter(1, grossiste);
            q.setParameter(2, searchValue);
            q.setMaxResults(1);
            return q.getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    @Override
    public TFamille findByCipOrEan(String searchValue, TGrossiste grossiste) {
        TFamille famille = findByCipOrEan0(searchValue, grossiste);
        if (famille != null) {
            return famille;
        }
        famille = findByCipOrEan1(searchValue, grossiste);
        return famille;
    }

    private TFamille findByCipOrEan1(String searchValue, TGrossiste grossiste) {
        try {
            TypedQuery<TFamilleGrossiste> q = getEm().createQuery(
                    "SELECT o FROM TFamilleGrossiste o WHERE o.lgGROSSISTEID =?1 AND o.strCODEARTICLE=?2 AND o.strSTATUT='enable' ",
                    TFamilleGrossiste.class);
            q.setParameter(1, grossiste);
            q.setParameter(2, searchValue);
            q.setMaxResults(1);
            return q.getSingleResult().getLgFAMILLEID();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    @Override
    public TOrderDetail findByProductAndOrder(TOrder order, TFamille famille) {
        try {
            TypedQuery<TOrderDetail> q = getEm().createNamedQuery("TOrderDetail.findByLgORDERIDAndLgFAMILLEID",
                    TOrderDetail.class);
            q.setParameter("lgORDERID", order);
            q.setParameter("lgFAMILLEID", famille);
            q.setMaxResults(1);
            return q.getSingleResult();
        } catch (javax.persistence.NoResultException e) {
            // Support d'appaul du 07/12 : produit du BL absent de la commande, cas normal de la reconciliation (la
            // ligne est alors creee). Ce n'est pas une erreur : rien au journal.
            return null;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    @Override
    public void updateOrderItemQtyFromResponse(TOrderDetail item, int qty, TGrossiste grossiste) {

        item.setIntPRICE(qty * item.getIntPAFDETAIL());
        item.setIntQTEREPGROSSISTE(qty);
        item.setDtUPDATED(new Date());
        getEm().merge(item);

    }

    @Override
    public void addRuptureHistory(TOrderDetail item, TGrossiste grossiste) {
        TRuptureHistory ouptureHistory = new TRuptureHistory();
        ouptureHistory.setLgRUPTUREHISTORYID(UUID.randomUUID().toString());
        ouptureHistory.setLgFAMILLEID(item.getLgFAMILLEID());
        ouptureHistory.setIntNUMBER(item.getIntNUMBER());
        ouptureHistory.setDtCREATED(new Date());
        ouptureHistory.setGrossisteId(grossiste);
        getEm().persist(ouptureHistory);
        getEm().remove(item);
    }

    @Override
    public JSONObject verificationCommande(Part part, String orderId, TUser OTUser) {
        String fileName = part.getSubmittedFileName();
        String extension = fileName.substring(fileName.indexOf(".") + 1, fileName.length());
        try {
            if (extension.equalsIgnoreCase("csv")) {

                return verificationCommandeCsv(part, orderId, OTUser);

            } else {
                return verificationCommandeXlsx(part, orderId, OTUser);
            }

        } catch (IOException ex) {
            LOG.log(Level.SEVERE, null, ex);
            return new JSONObject().put("success", false);
        }

    }

    JSONObject verificationCommandeCsv(Part part, String orderId, TUser oUser) throws IOException {
        try {
            CSVParser parser = new CSVParser(new InputStreamReader(part.getInputStream()),
                    CSVFormat.EXCEL.withDelimiter(';'));
            int nbrePrisEnCompte = 0;
            int nbreNonPrisEnCompte = 0;
            int totalItemsCount = 0;
            TOrder order = getEm().find(TOrder.class, orderId);
            List<TOrderDetail> l = orderService.findByOrderId(order.getLgORDERID());
            TGrossiste grossiste = order.getLgGROSSISTEID();
            Set<TFamille> s = new HashSet<>();
            userTransaction.begin();
            Rupture rupture = orderService.creerRupture(order);
            for (CSVRecord cSVRecord : parser) {
                TFamille famille = findByCipOrEan(cSVRecord.get(0), grossiste);
                if (famille != null) {
                    totalItemsCount++;
                    s.add(famille);
                    TOrderDetail item = findByProductAndOrder(order, famille);
                    if (item == null) {
                        continue;
                    }
                    int qtyCommande = Integer.parseInt(cSVRecord.get(1));
                    int qtyResponse = Integer.parseInt(cSVRecord.get(3));
                    int qty = qtyCommande - qtyResponse;
                    if (qtyResponse > 0) {
                        updateOrderItemQtyFromResponse(item, qtyResponse, grossiste);
                        nbrePrisEnCompte++;
                        if (qtyCommande > qtyResponse) {
                            orderService.creerRuptureItem(rupture, famille, qty);
                            nbreNonPrisEnCompte++;
                        }
                    } else {
                        orderService.creerRuptureItem(rupture, famille, qty);
                        getEm().remove(item);
                        nbreNonPrisEnCompte++;
                    }

                }
            }
            Set<TOrderDetail> orderDetails = productNotInOrderResponse(s, order, l.size(), totalItemsCount);
            nbreNonPrisEnCompte = orderDetails.stream().map(orderDetail -> {
                orderService.creerRuptureItem(rupture, orderDetail.getLgFAMILLEID(), orderDetail.getIntNUMBER());
                return orderDetail;
            }).map(orderDetail -> {
                getEm().remove(orderDetail);
                return orderDetail;
            }).map(it -> 1).reduce(nbreNonPrisEnCompte, Integer::sum);
            if (nbrePrisEnCompte == 0) {
                order.setStrSTATUT(DateConverter.STATUT_DELETE);
                getEm().merge(order);
            }
            userTransaction.commit();

            return new JSONObject().put("success", true).put("nbrePrisEnCompte",
                    "Nombre de produits pris en compte :: " + nbrePrisEnCompte + "<br>"
                            + (nbreNonPrisEnCompte > 0 ? nbreNonPrisEnCompte + " produit(s) en rupture" : ""));
        } catch (NotSupportedException | SystemException | RollbackException | HeuristicMixedException
                | HeuristicRollbackException | SecurityException | IllegalStateException ex) {
            try {
                LOG.log(Level.SEVERE, null, ex);
                userTransaction.rollback();
            } catch (IllegalStateException | SecurityException | SystemException ex1) {
                LOG.log(Level.SEVERE, null, ex1);
            }
            return new JSONObject().put("success", false);

        }

    }

    public Rupture creerRupture(TOrder order) {
        Rupture rupture = new Rupture();
        TGrossiste grossiste = order.getLgGROSSISTEID();
        rupture.setGrossiste(grossiste);
        rupture.setReference(order.getStrREFORDER());
        rupture.setStatut(DateConverter.STATUT_RUPTURE);
        getEm().persist(rupture);
        return rupture;

    }

    private Set<TOrderDetail> productNotInOrderResponse(Set<TFamille> familles, TOrder order, int originalSize,
            int totalItemsCount) {

        if (originalSize == totalItemsCount) {
            return Collections.emptySet();
        }
        List<TOrderDetail> l = orderService.findByOrderId(order.getLgORDERID());
        Set<TOrderDetail> s = new HashSet<>();

        Set<TFamille> set = l.stream().map(x -> x.getLgFAMILLEID()).collect(Collectors.toSet());

        ListUtils.removeAll(set, familles).forEach(e -> {

            TOrderDetail detail = findByProductAndOrder(order, e);
            s.add(detail);
        });
        return s;

    }

    JSONObject verificationCommandeXlsx(Part part, String orderId, TUser user) throws IOException {
        try {

            int nbrePrisEnCompte = 0;
            int nbreNonPrisEnCompte = 0;
            int totalItemsCount = 0;
            TOrder order = getEm().find(TOrder.class, orderId);
            TGrossiste grossiste = order.getLgGROSSISTEID();
            List<TOrderDetail> l = orderService.findByOrderId(order.getLgORDERID());
            HSSFWorkbook workbook = new HSSFWorkbook(part.getInputStream());
            int num = workbook.getNumberOfSheets();
            userTransaction.begin();
            Rupture rupture = orderService.creerRupture(order);
            Set<TFamille> s = new HashSet<>();
            for (int j = 0; j < num; j++) {
                Sheet sheet = workbook.getSheetAt(j);
                Iterator rows = sheet.rowIterator();
                while (rows.hasNext()) {
                    Row nextrow = (Row) rows.next();

                    Cell cipCell = nextrow.getCell(0);
                    Cell qtyCell = nextrow.getCell(3);
                    Cell qtyCmd = nextrow.getCell(1);
                    TFamille famille = findByCipOrEan(
                            ((cipCell.getCellType() == org.apache.poi.ss.usermodel.CellType.STRING)
                                    ? cipCell.getStringCellValue() : cipCell.getNumericCellValue() + ""),
                            grossiste);
                    if (famille != null) {
                        totalItemsCount++;
                        s.add(famille);
                        TOrderDetail item = findByProductAndOrder(order, famille);
                        int qtyResponse = (int) qtyCell.getNumericCellValue();
                        int qtyCommande = (int) qtyCmd.getNumericCellValue();
                        int qty = qtyCommande - qtyResponse;
                        if (qtyResponse > 0) {
                            updateOrderItemQtyFromResponse(item, qtyResponse, grossiste);
                            nbrePrisEnCompte++;
                            if (qtyCommande > qtyResponse) {
                                orderService.creerRuptureItem(rupture, famille, qty);
                                nbreNonPrisEnCompte++;
                            }
                        } else {
                            orderService.creerRuptureItem(rupture, famille, item.getIntNUMBER());
                            getEm().remove(item);
                            nbreNonPrisEnCompte++;
                        }
                    }

                }
            }
            Set<TOrderDetail> orderDetails = productNotInOrderResponse(s, order, l.size(), totalItemsCount);
            for (TOrderDetail orderDetail : orderDetails) {
                orderService.creerRuptureItem(rupture, orderDetail.getLgFAMILLEID(), orderDetail.getIntNUMBER());
                getEm().remove(orderDetail);
                nbreNonPrisEnCompte++;
            }
            if (nbrePrisEnCompte == 0) {
                order.setStrSTATUT(DateConverter.STATUT_DELETE);
                getEm().merge(order);
            }
            userTransaction.commit();
            return new JSONObject().put("success", true).put("nbrePrisEnCompte",
                    "Nombre de produits pris en compte :: " + nbrePrisEnCompte + "<br>"
                            + (nbreNonPrisEnCompte > 0 ? nbreNonPrisEnCompte + " produit(s) en rupture" : ""));
        } catch (NotSupportedException | SystemException | RollbackException | HeuristicMixedException
                | HeuristicRollbackException | SecurityException | IllegalStateException ex) {
            try {
                LOG.log(Level.SEVERE, null, ex);
                userTransaction.rollback();
            } catch (IllegalStateException | SecurityException | SystemException ex1) {
                LOG.log(Level.SEVERE, null, ex1);
            }
            return new JSONObject().put("success", false);

        }
    }

    private Notification createNotification(String msg, TypeNotification typeNotification, TUser user,
            Map<String, Object> donneesMap, String entityRef, TClient client) {
        try {

            var notification = new Notification().entityRef(entityRef)
                    .donnees(this.notificationService.buildDonnees(donneesMap))
                    .setCategorieNotification(notificationService.getOneByName(typeNotification)).message(msg)
                    .addUser(user);
            if (Objects.nonNull(client)) {
                NotificationClient notificationClient = new NotificationClient(client, notification);
                notification.addNotificationClients(notificationClient);
            }
            notificationService.save(notification);
            return notification;
        } catch (Exception ex) {
            LOG.log(Level.SEVERE, null, ex);
        }
        return null;

    }

    /** Vrai si l'envoi immédiat des SMS d'avoir est activé (param KEY_SMS_AVOIR_IMMEDIAT). */
    private boolean isImmediateAvoirSmsEnabled() {
        try {
            TParameters p = em.find(TParameters.class, Constant.KEY_SMS_AVOIR_IMMEDIAT);
            return p != null && "1".equals(p.getStrVALUE().trim());
        } catch (Exception e) {
            return false;
        }
    }

    /** BL cree depuis un BLV PharmaML (audit 06, EN-03). */
    private boolean blvDuBon(TBonLivraison bon) {
        try {
            Object n = em.createNativeQuery("SELECT COUNT(*) FROM t_pharmaml_blv WHERE lg_BON_LIVRAISON_ID = ?1")
                    .setParameter(1, bon.getLgBONLIVRAISONID()).getSingleResult();
            return n != null && ((Number) n).longValue() > 0;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "blvDuBon", e);
            return false;
        }
    }

    private List<TBonLivraisonDetail> bonLivraisonDetail(String id) {
        try {
            /* demande du 01/12 : la fiche avec la ligne (avant : une requete de fiche par ligne) */
            String query = "SELECT t FROM TBonLivraisonDetail t LEFT JOIN FETCH t.lgFAMILLEID"
                    + " WHERE t.lgBONLIVRAISONID.lgBONLIVRAISONID = ?1";
            TypedQuery<TBonLivraisonDetail> q = this.em.createQuery(query, TBonLivraisonDetail.class).setParameter(1,
                    id);
            return q.getResultList();

        } catch (Exception e) {
            return Collections.emptyList();
        }

    }

    @Override
    public byte[] buildCommandeDetailsExcel(TUser u, String orderId) {
        try {
            // 1. Récupération de la commande
            TOrder order = em.find(TOrder.class, orderId);
            if (order == null) {
                return new byte[0];
            }

            // 2. Lignes de la commande
            List<TOrderDetail> details = orderService.findByOrderId(order.getLgORDERID());
            if (details == null || details.isEmpty()) {
                return new byte[0];
            }

            // 3. Titre + en-têtes
            String dateCommande = order.getDtCREATED() != null ? DateCommonUtils.formatDate(order.getDtCREATED()) : "";
            String title = "Détail de la commande " + order.getStrREFORDER()
                    + (dateCommande.isEmpty() ? "" : " du " + dateCommande);

            String[] headers = new String[] { "CIP", "Libellé", "Quantité commandée", "Quantité reçue", "PAF unitaire",
                    "Montant PAF", "Prix vente unitaire", "Montant vente estimé" };

            // 4. Génération du fichier Excel
            return reportExcelExportService.createExcelReport(title, headers, details, (row, item) -> {
                TFamille famille = item.getLgFAMILLEID();

                int qteCmd = item.getIntNUMBER() != null ? item.getIntNUMBER() : 0;
                int qteRecu = item.getIntQTEREPGROSSISTE() != null ? item.getIntQTEREPGROSSISTE() : 0;
                int pafUnit = item.getIntPAFDETAIL() != null ? item.getIntPAFDETAIL() : 0;
                int montantPaf = item.getIntPRICE() != null ? item.getIntPRICE() : 0;

                int prixVenteUnit = (famille != null && famille.getIntPRICE() != null) ? famille.getIntPRICE() : 0;
                int montantVente = prixVenteUnit * qteCmd;

                int col = 0;

                // CIP
                row.createCell(col++)
                        .setCellValue(famille != null && famille.getIntCIP() != null ? famille.getIntCIP() : "");
                // Libellé
                row.createCell(col++)
                        .setCellValue(famille != null && famille.getStrNAME() != null ? famille.getStrNAME() : "");
                // Quantité commandée
                row.createCell(col++).setCellValue(qteCmd);
                // Quantité reçue
                row.createCell(col++).setCellValue(qteRecu);
                // PAF unitaire
                row.createCell(col++).setCellValue(pafUnit);
                // Montant PAF
                row.createCell(col++).setCellValue(montantPaf);
                // Prix vente unitaire
                row.createCell(col++).setCellValue(prixVenteUnit);
                // Montant vente estimé
                row.createCell(col++).setCellValue(montantVente);
            });

        } catch (IOException e) {
            LOG.log(Level.SEVERE, "Erreur lors de la génération Excel des détails de commande", e);
            return new byte[0];
        }
    }

    /** Motif LIKE « contient » : jokers du texte neutralises, puis % de part et d'autre. */
    public static String motifContient(String texte) {
        return "%" + texte.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
    }

    @Override
    public JSONObject produitsReconciliation(String query, boolean desactives, String emplacementId) {
        JSONArray data = new JSONArray();
        String q = query == null ? "" : query.trim();
        if (q.length() >= 3) {
            /* plan du 09/11, point 2 : recherche « contient » ; les noms qui commencent par le texte restent en tete */
            String like = motifContient(q);
            String debut = like.substring(1);
            @SuppressWarnings("unchecked")
            List<Object[]> lignes = getEm()
                    .createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, f.int_PRICE,"
                            + " s.int_NUMBER_AVAILABLE, f.str_STATUT FROM t_famille f JOIN t_famille_stock s"
                            + " ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = ?1"
                            + " WHERE f.str_STATUT IN ('enable', ?2) AND (f.int_CIP LIKE ?3 OR f.str_NAME LIKE ?3"
                            + " OR f.int_EAN13 LIKE ?3 OR f.code_ean_fabriquant LIKE ?3 OR EXISTS (SELECT 1 FROM"
                            + " t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_CODE_ARTICLE LIKE ?3))"
                            + " ORDER BY f.str_STATUT = 'disable', f.str_NAME NOT LIKE ?4, f.str_NAME LIMIT 50")
                    .setParameter(1, emplacementId)
                    .setParameter(2, desactives ? Constant.STATUT_DISABLE : Constant.STATUT_ENABLE)
                    .setParameter(3, like).setParameter(4, debut).getResultList();
            for (Object[] l : lignes) {
                data.put(new JSONObject().put("lgFAMILLEID", l[0]).put("intCIP", l[1]).put("strNAME", l[2])
                        .put("intPRICE", l[3]).put("intNUMBERAVAILABLE", l[4])
                        .put("desactive", Constant.STATUT_DISABLE.equals(l[5])));
            }
        }
        return new JSONObject().put("success", true).put("total", data.length()).put("data", data);
    }

    /**
     * Ligne de commande du produit : creee, ou cumulee a la ligne existante (chaque ligne a son prix d'achat, UG non
     * facturees, regles de {@link fileupload.CumulLigneImport}). Dans la transaction de l'appelant.
     */
    private TOrderDetail ajouterOuCumuler(TOrder order, TFamille famille, int qty, int prixAchat, int ug) {
        TOrderDetail existing = findByProductAndOrder(order, famille);
        if (existing != null) {
            /*
             * demande du 16/12 (suivi, point 2) : valeurs relues en base sous le verrou de la commande (l'entite peut
             * venir du cache, avec la quantite d'avant une association faite par un autre poste)
             */
            getEm().refresh(existing);
        }
        if (existing == null) {
            TOrderDetail detail = new TOrderDetail();
            detail.setLgORDERDETAILID(org.apache.commons.lang.RandomStringUtils.randomAlphanumeric(20));
            detail.setLgORDERID(order);
            detail.setLgFAMILLEID(famille);
            detail.setLgGROSSISTEID(order.getLgGROSSISTEID());
            detail.setIntNUMBER(qty);
            detail.setIntQTEREPGROSSISTE(qty);
            detail.setIntQTEMANQUANT(0);
            detail.setIntPRICEDETAIL(famille.getIntPRICE());
            int paf = prixAchat > 0 ? prixAchat : famille.getIntPAF();
            detail.setIntPAFDETAIL(paf);
            detail.setPrixAchat(paf);
            detail.setIntPRICE(qty * paf);
            detail.setStrSTATUT(DateConverter.STATUT_PROCESS);
            detail.setDtCREATED(new java.util.Date());
            detail.setDtUPDATED(detail.getDtCREATED());
            detail.setUg(ug);
            getEm().persist(detail);
            return detail;
        } else {
            /*
             * contre-verification du 07/12 (point 4) : les UG de la ligne rapprochee s'ajoutent aussi (avant : perdues
             * quand le produit etait deja dans la commande) ; elles ne sont jamais facturees. Contre-verification Codex
             * du 16/12 (point 1) : le montant s'ajoute ligne par ligne, chaque ligne a son prix d'achat (avant :
             * quantite totale x prix d'achat de la ligne existante ; 3 boites a 327 F et 200 a 320 F donnaient 66 381 F
             * au lieu de 64 981 F). Memes regles que l'import (CumulLigneImport).
             */
            int pafLigne = prixAchat > 0 ? prixAchat : java.util.Objects.requireNonNullElse(famille.getIntPAF(), 0);
            fileupload.CumulLigneImport cumul = fileupload.CumulLigneImport
                    .existant(java.util.Objects.requireNonNullElse(existing.getIntNUMBER(), 0),
                            java.util.Objects.requireNonNullElse(existing.getUg(), 0),
                            java.util.Objects.requireNonNullElse(existing.getIntPAFDETAIL(), 0),
                            java.util.Objects.requireNonNullElse(existing.getIntPRICEDETAIL(), 0),
                            java.util.Objects.requireNonNullElse(existing.getIntPRICE(), 0))
                    .ajouter(qty, ug, pafLigne, 0);
            existing.setIntNUMBER(cumul.getQuantite());
            existing.setUg(cumul.getUg());
            existing.setIntQTEMANQUANT(0);
            existing.setIntQTEREPGROSSISTE(existing.getIntNUMBER());
            existing.setIntPAFDETAIL(cumul.getPrixAchat());
            existing.setPrixAchat(cumul.getPrixAchat());
            existing.setIntPRICE(cumul.getMontant());
            existing.setDtUPDATED(new java.util.Date());
            return getEm().merge(existing);
        }
    }

    /**
     * Demande du 16/12 (codes contradictoires d'une ligne de BL), contre-verification Codex : choix du produit d'une
     * ligne « a verifier », designee par sa trace d'import. Dans une seule transaction, la commande verrouillee (un
     * choix a la fois par commande) : la trace doit appartenir a la commande, etre encore sans produit et proposer ce
     * produit (actif, non deconditionne) ; la quantite, le prix et les UG sont ceux de la trace ; la correspondance du
     * code chez le grossiste devient VALIDEE pour ce produit (BL suivants) ; la ligne est ajoutee ou cumulee ; la trace
     * garde le produit et la ligne de commande. Tout ou rien.
     */
    @Override
    public JSONObject choisirLigneAVerifier(String orderId, long traceId, String familleId, String utilisateur) {
        JSONObject json = new JSONObject().put("success", false);
        try {
            userTransaction.begin();
            javax.persistence.EntityManager em = getEm();
            @SuppressWarnings("unchecked")
            List<Object> cmd = em
                    .createNativeQuery("SELECT lg_GROSSISTE_ID FROM t_order WHERE lg_ORDER_ID = ?1 FOR UPDATE")
                    .setParameter(1, orderId).getResultList();
            @SuppressWarnings("unchecked")
            List<Object[]> tr = em.createNativeQuery("SELECT code_normalise, candidats, quantite, ug, prix_achat,"
                    + " lg_FAMILLE_ID FROM ligne_import_grossiste WHERE id = ?1 AND lg_ORDER_ID = ?2 FOR UPDATE")
                    .setParameter(1, traceId).setParameter(2, orderId).getResultList();
            String refus = null;
            if (cmd.isEmpty() || tr.isEmpty() || tr.get(0)[1] == null) {
                refus = "Ligne introuvable dans cette commande.";
            } else if (tr.get(0)[5] != null) {
                refus = "Cette ligne a déjà été traitée.";
            } else if (tr.get(0)[0] == null || cmd.get(0) == null) {
                /* troisieme contre-verification Codex : sans code ni grossiste, rien a retenir pour les BL suivants */
                refus = "Ligne sans code produit ou commande sans grossiste : à traiter comme une ligne inconnue.";
            } else if (!new org.json.JSONArray(tr.get(0)[1].toString()).toList().contains(familleId)) {
                refus = "Ce produit ne fait pas partie des choix proposés pour cette ligne.";
            } else if (((Number) em
                    .createNativeQuery("SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID = ?1"
                            + " AND str_STATUT = 'enable' AND COALESCE(bool_DECONDITIONNE, 0) = 0")
                    .setParameter(1, familleId).getSingleResult()).intValue() != 1) {
                refus = "Produit introuvable, inactif ou déconditionné.";
            }
            if (refus != null) {
                userTransaction.rollback();
                return json.put("msg", refus);
            }
            Object[] t = tr.get(0);
            String grossisteId = (String) cmd.get(0);
            String code = (String) t[0];
            if (grossisteId != null && code != null) {
                @SuppressWarnings("unchecked")
                List<Object[]> c = em
                        .createNativeQuery("SELECT id, etat, lg_FAMILLE_ID FROM correspondance_grossiste"
                                + " WHERE cle_grossiste = ?1 AND code_grossiste = ?2 FOR UPDATE")
                        .setParameter(1, grossisteId).setParameter(2, code).getResultList();
                if (!c.isEmpty() && !("VALIDEE".equals(c.get(0)[1]) && familleId.equals(c.get(0)[2]))) {
                    em.createNativeQuery("UPDATE correspondance_grossiste SET etat = 'VALIDEE', source = 'HUMAIN',"
                            + " lg_FAMILLE_ID = ?1, famille_contradiction = NULL, lg_USER_VALIDATION = ?2,"
                            + " dt_validation = NOW(), dt_maj = NOW(3) WHERE id = ?3").setParameter(1, familleId)
                            .setParameter(2, utilisateur).setParameter(3, ((Number) c.get(0)[0]).longValue())
                            .executeUpdate();
                }
            }
            TOrder order = em.find(TOrder.class, orderId);
            TFamille famille = em.find(TFamille.class, familleId);
            int qty = t[2] == null ? 0 : ((Number) t[2]).intValue();
            int ug = t[3] == null ? 0 : ((Number) t[3]).intValue();
            int prixAchat = t[4] == null ? 0 : ((Number) t[4]).intValue();
            TOrderDetail detail = ajouterOuCumuler(order, famille, qty, prixAchat, ug);
            em.flush();
            em.createNativeQuery(
                    "UPDATE ligne_import_grossiste SET lg_FAMILLE_ID = ?1, lg_ORDERDETAIL_ID = ?2" + " WHERE id = ?3")
                    .setParameter(1, familleId).setParameter(2, detail.getLgORDERDETAILID()).setParameter(3, traceId)
                    .executeUpdate();
            userTransaction.commit();
            return json.put("success", true).put("msg", "Produit retenu pour cette ligne et pour les BL suivants")
                    .put("quantite", qty).put("ug", ug).put("prixAchat", prixAchat);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "choix du produit d'une ligne a verifier", e);
            try {
                if (userTransaction.getStatus() == Status.STATUS_ACTIVE
                        || userTransaction.getStatus() == Status.STATUS_MARKED_ROLLBACK) {
                    userTransaction.rollback();
                }
            } catch (SystemException ex) {
                LOG.log(Level.SEVERE, null, ex);
            }
            return json.put("msg", "Le choix n'a pas pu être enregistré.");
        }
    }

    /**
     * Demande du 16/12 (suivi, point 2) : codes de la fiche chez le grossiste (CIP, EAN13, lignes produit-grossiste).
     */
    private JSONObject etatCodes(String familleId, String grossisteId) {
        Object[] f = (Object[]) getEm()
                .createNativeQuery("SELECT int_CIP, int_EAN13 FROM t_famille WHERE lg_FAMILLE_ID = ?1")
                .setParameter(1, familleId).getSingleResult();
        org.json.JSONArray fg = new org.json.JSONArray();
        @SuppressWarnings("unchecked")
        List<Object[]> lignes = getEm().createNativeQuery("SELECT lg_FAMILLE_GROSSISTE_ID, str_CODE_ARTICLE, str_STATUT"
                + " FROM t_famille_grossiste WHERE lg_FAMILLE_ID = ?1 AND lg_GROSSISTE_ID = ?2 ORDER BY lg_FAMILLE_GROSSISTE_ID")
                .setParameter(1, familleId).setParameter(2, grossisteId == null ? "" : grossisteId).getResultList();
        for (Object[] l : lignes) {
            fg.put(new JSONObject().put("id", String.valueOf(l[0])).put("code", l[1] == null ? JSONObject.NULL : l[1])
                    .put("statut", l[2] == null ? JSONObject.NULL : l[2]));
        }
        return new JSONObject().put("cip", f[0] == null ? JSONObject.NULL : f[0])
                .put("ean", f[1] == null ? JSONObject.NULL : f[1]).put("fg", fg);
    }

    private static final String SANS_BL = "SELECT COUNT(*) FROM t_bon_livraison WHERE lg_ORDER_ID = ?1";

    /**
     * Demande du 16/12 (suivi, point 2) : association d'une ligne non reconnue, designee par sa trace d'import. Une
     * seule transaction, la commande verrouillee : la trace doit etre a cette commande et encore sans produit (une
     * ligne n'est associee qu'une fois) ; le code de la fiche est ecrit comme avant
     * ({@code ProduitService.updateCodeCip}, choix « Type de code » inchanges) ; la ligne de commande est ajoutee ou
     * cumulee ; la trace garde ce qui a ete fait (quantite, UG, montant, ligne creee, codes avant et apres) pour «
     * Defaire ».
     */
    @Override
    public JSONObject associerLigne(String orderId, long traceId, String familleId, String field, int qty,
            int prixAchat, int ug, String utilisateur) {
        JSONObject json = new JSONObject().put("success", false);
        try {
            userTransaction.begin();
            javax.persistence.EntityManager e = getEm();
            @SuppressWarnings("unchecked")
            List<Object> cmd = e
                    .createNativeQuery("SELECT lg_GROSSISTE_ID FROM t_order WHERE lg_ORDER_ID = ?1 FOR UPDATE")
                    .setParameter(1, orderId).getResultList();
            @SuppressWarnings("unchecked")
            List<Object[]> tr = e
                    .createNativeQuery("SELECT code_brut, lg_FAMILLE_ID, association FROM ligne_import_grossiste"
                            + " WHERE id = ?1 AND lg_ORDER_ID = ?2 FOR UPDATE")
                    .setParameter(1, traceId).setParameter(2, orderId).getResultList();
            String refus = null;
            if (cmd.isEmpty() || tr.isEmpty()) {
                refus = "Ligne introuvable dans cette commande.";
            } else if (tr.get(0)[1] != null) {
                refus = "Cette ligne a déjà été traitée (associée sur un autre poste ?).";
            } else if (qty < 0 || ug < 0 || qty + ug == 0) {
                refus = "Quantité illisible.";
            } else if (((Number) e.createNativeQuery(SANS_BL).setParameter(1, orderId).getSingleResult())
                    .intValue() > 0) {
                /* contre-verification Codex du 16/12 : la commande ne change plus une fois le BL cree */
                refus = "Le bon de livraison est déjà créé : la ligne ne peut plus être ajoutée à la commande.";
            }
            TOrder order = refus == null ? e.find(TOrder.class, orderId) : null;
            TFamille famille = refus == null ? e.find(TFamille.class, familleId) : null;
            if (refus == null && famille == null) {
                refus = "Produit introuvable.";
            }
            if (refus != null) {
                userTransaction.rollback();
                return json.put("msg", refus);
            }
            String grossisteId = (String) cmd.get(0);
            String code = (String) tr.get(0)[0];
            JSONObject avant = etatCodes(familleId, grossisteId);
            rest.service.dto.UpdateCipDTO dto = new rest.service.dto.UpdateCipDTO();
            dto.setNewCip(code);
            dto.setGrossisteId(grossisteId);
            dto.setField(field);
            JSONObject r = produitService.updateCodeCip(familleId, dto);
            if (!r.optBoolean("success")) {
                userTransaction.rollback();
                return json.put("msg", r.optString("message", "Impossible de mettre à jour le code."));
            }
            e.flush();
            JSONObject apres = etatCodes(familleId, grossisteId);
            TOrderDetail present = findByProductAndOrder(order, famille);
            if (present != null) {
                e.refresh(present);
            }
            int qAvant = present == null ? 0 : java.util.Objects.requireNonNullElse(present.getIntNUMBER(), 0);
            int ugAvant = present == null ? 0 : java.util.Objects.requireNonNullElse(present.getUg(), 0);
            int mAvant = present == null ? 0 : java.util.Objects.requireNonNullElse(present.getIntPRICE(), 0);
            int pafAvant = present == null ? 0 : java.util.Objects.requireNonNullElse(present.getIntPAFDETAIL(), 0);
            TOrderDetail detail = ajouterOuCumuler(order, famille, qty, prixAchat, ug);
            e.flush();
            /*
             * contre-verification Codex du 16/12 : rang de l'association dans la commande (on defait la plus recente)
             */
            Number dernierRang = (Number) e.createNativeQuery("SELECT MAX(CAST(JSON_VALUE(association, '$.seq') AS"
                    + " UNSIGNED)) FROM ligne_import_grossiste WHERE lg_ORDER_ID = ?1 AND association IS NOT NULL")
                    .setParameter(1, orderId).getSingleResult();
            int rang = (dernierRang == null ? 0 : dernierRang.intValue()) + 1;
            /* version unique de l'association : un onglet perime ne defait pas une association refaite depuis */
            String version = java.util.UUID.randomUUID().toString();
            JSONObject association = new JSONObject().put("seq", rang).put("version", version).put("famille", familleId)
                    .put("detail", detail.getLgORDERDETAILID()).put("detailCree", present == null)
                    .put("quantite", detail.getIntNUMBER() - qAvant).put("ug", detail.getUg() - ugAvant)
                    .put("montant", detail.getIntPRICE() - mAvant).put("pafAvant", pafAvant)
                    .put("pafApres", detail.getIntPAFDETAIL()).put("quantiteApres", detail.getIntNUMBER())
                    .put("ugApres", detail.getUg()).put("montantApres", detail.getIntPRICE())
                    .put("t", System.currentTimeMillis()).put("codesAvant", avant).put("codesApres", apres)
                    .put("field", field == null ? JSONObject.NULL : field).put("par", utilisateur)
                    .put("le", java.time.LocalDateTime.now().toString());
            e.createNativeQuery("UPDATE ligne_import_grossiste SET lg_FAMILLE_ID = ?1, lg_ORDERDETAIL_ID = ?2,"
                    + " association = ?3 WHERE id = ?4").setParameter(1, familleId)
                    .setParameter(2, detail.getLgORDERDETAILID()).setParameter(3, association.toString())
                    .setParameter(4, traceId).executeUpdate();
            userTransaction.commit();
            return json.put("success", true).put("traceId", traceId).put("version", version);
        } catch (Exception ex) {
            LOG.log(Level.SEVERE, "association d'une ligne de BL", ex);
            annuler();
            return json.put("msg", "L'association n'a pas pu être enregistrée.");
        }
    }

    /**
     * Premier code d'avant (CIP, EAN13, code article chez le grossiste) qu'un AUTRE produit porte maintenant, ou null.
     */
    private String codeRepris(String familleId, String grossisteId, JSONObject avant, JSONObject apres) {
        javax.persistence.EntityManager e = getEm();
        for (String k : new String[] { "cip", "ean" }) {
            String v = avant.isNull(k) ? null : avant.getString(k);
            String w = apres.isNull(k) ? null : apres.getString(k);
            if (v != null && !v.trim().isEmpty() && !v.equals(w)) {
                Number n = (Number) e
                        .createNativeQuery("SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID <> ?1 AND "
                                + ("cip".equals(k) ? "int_CIP" : "int_EAN13") + " = ?2 AND str_STATUT = 'enable'")
                        .setParameter(1, familleId).setParameter(2, v).getSingleResult();
                if (n.intValue() > 0) {
                    return v;
                }
            }
        }
        java.util.Map<String, String> apresParId = new java.util.HashMap<>();
        for (Object o : apres.getJSONArray("fg")) {
            JSONObject l = (JSONObject) o;
            apresParId.put(l.getString("id"), l.isNull("code") ? null : l.getString("code"));
        }
        for (Object o : avant.getJSONArray("fg")) {
            JSONObject l = (JSONObject) o;
            String v = l.isNull("code") ? null : l.getString("code");
            if (v != null && !v.trim().isEmpty() && !v.equals(apresParId.get(l.getString("id")))) {
                Number n = (Number) e
                        .createNativeQuery("SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID <> ?1"
                                + " AND lg_GROSSISTE_ID = ?2 AND str_CODE_ARTICLE = ?3")
                        .setParameter(1, familleId).setParameter(2, grossisteId).setParameter(3, v).getSingleResult();
                if (n.intValue() > 0) {
                    return v;
                }
            }
        }
        return null;
    }

    private void annuler() {
        try {
            if (userTransaction.getStatus() == Status.STATUS_ACTIVE
                    || userTransaction.getStatus() == Status.STATUS_MARKED_ROLLBACK) {
                userTransaction.rollback();
            }
        } catch (SystemException ex) {
            LOG.log(Level.SEVERE, null, ex);
        }
    }

    /**
     * Demande du 16/12 (suivi, point 2) : « Defaire » une association faite par {@link #associerLigne}. Une seule
     * transaction, la commande verrouillee ; refuse une fois le BL cree. Retire de la ligne de commande exactement ce
     * que l'association avait ajoute (quantite, UG, montant ; ligne supprimee si elle avait ete creee par l'association
     * et qu'elle revient a zero ; prix d'achat d'avant si la ligne n'a pas change depuis) ; remet les codes de la fiche
     * d'avant, a condition qu'ils soient encore ceux que l'association avait laisses (sinon refus : une association
     * plus recente du meme produit est a defaire d'abord) ; la trace redevient sans produit (ligne associable).
     */
    @Override
    public JSONObject defaireLigne(String orderId, long traceId, String versionAffichee, String utilisateur) {
        JSONObject json = new JSONObject().put("success", false);
        try {
            userTransaction.begin();
            javax.persistence.EntityManager e = getEm();
            @SuppressWarnings("unchecked")
            List<Object> cmd = e
                    .createNativeQuery("SELECT lg_GROSSISTE_ID FROM t_order WHERE lg_ORDER_ID = ?1 FOR UPDATE")
                    .setParameter(1, orderId).getResultList();
            @SuppressWarnings("unchecked")
            List<Object[]> tr = e
                    .createNativeQuery("SELECT association, lg_ORDERDETAIL_ID FROM ligne_import_grossiste"
                            + " WHERE id = ?1 AND lg_ORDER_ID = ?2 FOR UPDATE")
                    .setParameter(1, traceId).setParameter(2, orderId).getResultList();
            String refus = null;
            if (cmd.isEmpty() || tr.isEmpty()) {
                refus = "Ligne introuvable dans cette commande.";
            } else if (tr.get(0)[0] == null) {
                refus = "Cette ligne n'est plus associée (déjà défaite sur un autre poste ?).";
            } else if (((Number) e.createNativeQuery(SANS_BL).setParameter(1, orderId).getSingleResult())
                    .intValue() > 0) {
                refus = "Le bon de livraison est déjà créé : la correction se fait au contrôle du BL.";
            }
            if (refus != null) {
                userTransaction.rollback();
                return json.put("msg", refus);
            }
            JSONObject a = new JSONObject(tr.get(0)[0].toString());
            String familleId = a.getString("famille");
            String grossisteId = (String) cmd.get(0);
            /* contre-verification Codex du 16/12 : l'association a defaire est celle que la fenetre affichait */
            if (versionAffichee == null || !versionAffichee.equals(a.optString("version", null))) {
                userTransaction.rollback();
                return json.put("msg", "Cette association a changé depuis l'affichage (autre poste ?) : rouvrez la"
                        + " réconciliation.");
            }
            /* les associations d'un meme produit se defont de la plus recente a la plus ancienne */
            Number plusRecente = (Number) e
                    .createNativeQuery("SELECT COUNT(*) FROM ligne_import_grossiste WHERE"
                            + " lg_ORDER_ID = ?1 AND lg_FAMILLE_ID = ?2 AND association IS NOT NULL AND id <> ?3"
                            + " AND CAST(JSON_VALUE(association, '$.seq') AS UNSIGNED) > ?4")
                    .setParameter(1, orderId).setParameter(2, familleId).setParameter(3, traceId)
                    .setParameter(4, a.optInt("seq", 0)).getSingleResult();
            if (plusRecente.intValue() > 0) {
                userTransaction.rollback();
                return json.put("msg", "Une association plus récente du même produit existe dans cette commande :"
                        + " défaites-la d'abord.");
            }
            /*
             * contre-verification Codex du 16/12 : une association plus recente du meme produit dans une AUTRE commande
             * s'appuie sur les codes que celle-ci a laisses ; les rendre la casserait
             */
            Number autre = (Number) e
                    .createNativeQuery("SELECT COUNT(*) FROM ligne_import_grossiste WHERE"
                            + " lg_FAMILLE_ID = ?1 AND association IS NOT NULL AND lg_ORDER_ID <> ?2"
                            + " AND CAST(JSON_VALUE(association, '$.t') AS UNSIGNED) >= ?3")
                    .setParameter(1, familleId).setParameter(2, orderId).setParameter(3, a.optLong("t", 0))
                    .getSingleResult();
            if (autre.intValue() > 0) {
                userTransaction.rollback();
                return json.put("msg", "Une association plus récente du même produit, dans une autre commande, s'appuie"
                        + " sur ses codes : défaites-la d'abord.");
            }
            /* codes de la fiche : remis seulement s'ils sont encore ceux laisses par l'association */
            JSONObject actuel = etatCodes(familleId, grossisteId);
            JSONObject codesApres = a.getJSONObject("codesApres");
            if (!actuel.similar(codesApres)) {
                userTransaction.rollback();
                return json.put("msg", "Les codes du produit ont changé depuis cette association (une association plus"
                        + " récente du même produit ?) : défaites d'abord la plus récente.");
            }
            JSONObject codesAvant = a.getJSONObject("codesAvant");
            /*
             * contre-verification Codex du 16/12 : un code d'avant repris depuis par un autre produit n'est pas rendu
             */
            String pris = codeRepris(familleId, grossisteId, codesAvant, codesApres);
            if (pris != null) {
                userTransaction.rollback();
                return json.put("msg", "Le code " + pris + " est maintenant celui d'un autre produit : l'association ne"
                        + " peut plus être défaite ici.");
            }
            e.createNativeQuery("UPDATE t_famille SET int_CIP = ?1, int_EAN13 = ?2 WHERE lg_FAMILLE_ID = ?3")
                    .setParameter(1, codesAvant.isNull("cip") ? null : codesAvant.getString("cip"))
                    .setParameter(2, codesAvant.isNull("ean") ? null : codesAvant.getString("ean"))
                    .setParameter(3, familleId).executeUpdate();
            /* demande du 28/12 : le produit au detail revient avec sa boite */
            DetailDeLaBoite.suivreCip(e, familleId, codesApres.isNull("cip") ? null : codesApres.getString("cip"),
                    codesAvant.isNull("cip") ? null : codesAvant.getString("cip"));
            java.util.Map<String, JSONObject> avantParId = new java.util.HashMap<>();
            for (Object o : codesAvant.getJSONArray("fg")) {
                JSONObject l = (JSONObject) o;
                avantParId.put(l.getString("id"), l);
            }
            for (Object o : codesApres.getJSONArray("fg")) {
                JSONObject l = (JSONObject) o;
                JSONObject av = avantParId.get(l.getString("id"));
                if (av == null) {
                    e.createNativeQuery("DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_GROSSISTE_ID = ?1")
                            .setParameter(1, l.getString("id")).executeUpdate();
                } else {
                    e.createNativeQuery("UPDATE t_famille_grossiste SET str_CODE_ARTICLE = ?1, str_STATUT = ?2"
                            + " WHERE lg_FAMILLE_GROSSISTE_ID = ?3")
                            .setParameter(1, av.isNull("code") ? null : av.getString("code"))
                            .setParameter(2, av.isNull("statut") ? null : av.getString("statut"))
                            .setParameter(3, l.getString("id")).executeUpdate();
                }
            }
            /* ligne de commande : retrait exact de ce que l'association avait ajoute */
            String detailId = a.getString("detail");
            @SuppressWarnings("unchecked")
            List<Object[]> d = e
                    .createNativeQuery("SELECT int_NUMBER, ug, int_PRICE, int_PAF_DETAIL FROM t_order_detail"
                            + " WHERE lg_ORDERDETAIL_ID = ?1 FOR UPDATE")
                    .setParameter(1, detailId).getResultList();
            if (d.isEmpty()) {
                userTransaction.rollback();
                return json.put("msg", "La ligne de commande de ce produit a été supprimée : rien à défaire.");
            }
            fileupload.DefaireAssociation r = fileupload.DefaireAssociation.calculer(((Number) d.get(0)[0]).intValue(),
                    d.get(0)[1] == null ? 0 : ((Number) d.get(0)[1]).intValue(),
                    d.get(0)[2] == null ? 0 : ((Number) d.get(0)[2]).intValue(),
                    d.get(0)[3] == null ? 0 : ((Number) d.get(0)[3]).intValue(), a.getInt("quantite"), a.getInt("ug"),
                    a.getInt("montant"), a.getBoolean("detailCree"), a.getInt("quantiteApres"), a.optInt("ugApres", -1),
                    a.optInt("montantApres", -1), a.getInt("pafAvant"));
            if (r == null) {
                /*
                 * contre-verification Codex du 16/12 : la ligne a recu autre chose depuis (choix d'une ligne « a
                 * verifier », creation, autre association) ; le retrait laisserait un prix d'achat faux
                 */
                userTransaction.rollback();
                return json.put("msg", "La ligne de commande de ce produit a changé depuis cette association (autre"
                        + " ajout) : rien n'est défait ; corrigez au contrôle du BL si besoin.");
            }
            if (r.isSupprimer()) {
                e.createNativeQuery("DELETE FROM t_order_detail WHERE lg_ORDERDETAIL_ID = ?1").setParameter(1, detailId)
                        .executeUpdate();
            } else {
                e.createNativeQuery("UPDATE t_order_detail SET int_NUMBER = ?1, int_QTE_REP_GROSSISTE = ?1, ug = ?2,"
                        + " int_PRICE = ?3, int_PAF_DETAIL = ?4, prixAchat = ?4, dt_UPDATED = NOW()"
                        + " WHERE lg_ORDERDETAIL_ID = ?5").setParameter(1, r.getQuantite()).setParameter(2, r.getUg())
                        .setParameter(3, r.getMontant()).setParameter(4, r.getPrixAchat()).setParameter(5, detailId)
                        .executeUpdate();
            }
            e.createNativeQuery("UPDATE ligne_import_grossiste SET lg_FAMILLE_ID = NULL, lg_ORDERDETAIL_ID = NULL,"
                    + " association = NULL WHERE id = ?1").setParameter(1, traceId).executeUpdate();
            userTransaction.commit();
            /* les entites lues avant restent dans le cache : relues a la prochaine lecture */
            getEm().getEntityManagerFactory().getCache().evict(TOrderDetail.class, detailId);
            getEm().getEntityManagerFactory().getCache().evict(TFamille.class, familleId);
            getEm().getEntityManagerFactory().getCache().evict(dal.TFamilleGrossiste.class);
            LOG.log(Level.INFO, "association defaite : trace {0}, par {1}", new Object[] { traceId, utilisateur });
            return json.put("success", true);
        } catch (Exception ex) {
            LOG.log(Level.SEVERE, "defaire une association de ligne de BL", ex);
            annuler();
            return json.put("msg", "L'association n'a pas pu être défaite.");
        }
    }

    @Override
    public JSONObject addLigneReconciliee(ReconcilierLigneDTO dto) {
        JSONObject json = new JSONObject();
        try {
            TOrder order = getEm().find(TOrder.class, dto.getOrderId());
            TFamille famille = getEm().find(TFamille.class, dto.getFamilleId());
            if (order == null || famille == null) {
                return json.put("success", false).put("message", "Commande ou produit introuvable");
            }
            userTransaction.begin();
            /* demande du 16/12 (suivi, point 2) : un ajout a la fois par commande (meme verrou que l'association) */
            getEm().createNativeQuery("SELECT lg_ORDER_ID FROM t_order WHERE lg_ORDER_ID = ?1 FOR UPDATE")
                    .setParameter(1, dto.getOrderId()).getResultList();
            /*
             * la ligne designee par sa trace n'est traitee qu'une fois (creation sur un poste, association sur un
             * autre)
             */
            if (dto.getTraceId() != null) {
                List<?> t = getEm()
                        .createNativeQuery("SELECT lg_FAMILLE_ID FROM ligne_import_grossiste WHERE id = ?1"
                                + " AND lg_ORDER_ID = ?2 FOR UPDATE")
                        .setParameter(1, dto.getTraceId()).setParameter(2, dto.getOrderId()).getResultList();
                if (t.isEmpty()) {
                    /* contre-verification Codex du 16/12 : trace d'une autre commande, ou inconnue */
                    userTransaction.rollback();
                    return json.put("success", false).put("message", "Ligne introuvable dans cette commande.");
                }
                if (t.get(0) != null) {
                    userTransaction.rollback();
                    return json.put("success", false).put("message",
                            "Cette ligne a déjà été traitée (associée sur un autre poste ?).");
                }
            }
            TOrderDetail d = ajouterOuCumuler(order, famille, dto.getQty(), dto.getPrixAchat(), dto.getUg());
            if (dto.getTraceId() != null) {
                getEm().flush();
                int n = getEm()
                        .createNativeQuery("UPDATE ligne_import_grossiste SET lg_FAMILLE_ID = ?1,"
                                + " lg_ORDERDETAIL_ID = ?2 WHERE id = ?3 AND lg_ORDER_ID = ?4")
                        .setParameter(1, famille.getLgFAMILLEID()).setParameter(2, d.getLgORDERDETAILID())
                        .setParameter(3, dto.getTraceId()).setParameter(4, dto.getOrderId()).executeUpdate();
                if (n != 1) {
                    userTransaction.rollback();
                    return json.put("success", false).put("message", "Ligne introuvable dans cette commande.");
                }
            }
            userTransaction.commit();
            return json.put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Erreur addLigneReconciliee", e);
            try {
                if (userTransaction.getStatus() == Status.STATUS_ACTIVE
                        || userTransaction.getStatus() == Status.STATUS_MARKED_ROLLBACK) {
                    userTransaction.rollback();
                }
            } catch (SystemException ex) {
                LOG.log(Level.SEVERE, null, ex);
            }
            return json.put("success", false).put("message", "Erreur lors de l'ajout de la ligne");
        }
    }

}
