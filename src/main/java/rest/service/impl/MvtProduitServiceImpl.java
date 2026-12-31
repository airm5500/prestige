/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import commonTasks.dto.AjustementDTO;
import commonTasks.dto.AjustementDetailDTO;
import commonTasks.dto.Params;
import commonTasks.dto.RetourDetailsDTO;
import commonTasks.dto.RetourFournisseurDTO;
import commonTasks.dto.SalesStatsParams;
import dal.*;
import dal.enumeration.TypeLog;
import dal.enumeration.TypeNotification;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import rest.service.impl.retour.RepartitionRetour;
import rest.service.impl.retour.RetourSaisieService;
import rest.service.impl.taches.TachesInternes;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.atomic.DoubleAdder;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.enterprise.concurrent.ManagedExecutorService;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import javax.persistence.criteria.Subquery;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.LogService;
import rest.service.LotService;
import rest.service.MouvementProduitService;
import rest.service.MvtProduitService;
import rest.service.NotificationService;
import rest.service.SuggestionService;

import static util.Constant.*;
import util.DateCommonUtils;
import util.DateConverter;
import util.NotificationUtils;
import util.NumberUtils;

/**
 *
 * @author Kobena
 */
@Stateless
public class MvtProduitServiceImpl implements MvtProduitService {

    /** Plan du 23/12, point 4 : une operation annoncee en echec ne laisse rien en base. */
    @Resource
    private javax.ejb.SessionContext contexte;

    private static final Logger LOG = Logger.getLogger(MvtProduitServiceImpl.class.getName());
    /* validateur du 06/12 (A3) : une quantite nulle ajoutait une ligne sans effet, sans rien dire */
    static final String QUANTITE_AJUSTEMENT_NULLE = "La quantité ajustée doit être différente de 0.";
    private Comparator<AjustementDetailDTO> comparator = Comparator.comparing(AjustementDetailDTO::getDateOperation);
    @EJB
    private SuggestionService suggestionService;
    @EJB
    private TacheInterneService tacheInterneService;
    @Resource
    private javax.transaction.TransactionSynchronizationRegistry registreTransactions;
    @EJB
    private rest.service.SuggestionReserveService suggestionReserveService;
    @EJB
    private rest.service.ReserveService reserveService;
    @EJB
    private LogService logService;
    @EJB
    private MouvementProduitService mouvementProduitService;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private NotificationService notificationService;
    @Resource(name = "concurrent/__defaultManagedExecutorService")
    private ManagedExecutorService managedExecutorService;
    @EJB
    private LotService lotService;

    public EntityManager getEmg() {
        return em;

    }

    private void updatefamillenbvente(TFamille famille, int qty, boolean updatable) {
        if (updatable) {
            famille.setDtLASTMOUVEMENT(new Date());
            famille.setIntNBRESORTIE(famille.getIntNBRESORTIE() + qty);
            this.getEmg().merge(famille);
        }

    }

    public void saveMouvementPrice(TUser user, TFamille oFamille, Integer old, Integer newPu, int taux, String action,
            String ref) {
        TMouvementprice mouvementprice = new TMouvementprice(UUID.randomUUID().toString());
        mouvementprice.setDtCREATED(new Date());
        mouvementprice.setDtDAY(new Date());
        mouvementprice.setIntPRICENEW(newPu);
        mouvementprice.setIntPRICEOLD(old);
        mouvementprice.setDtUPDATED(new Date());
        mouvementprice.setLgUSERID(user);
        mouvementprice.setStrACTION(action);
        mouvementprice.setStrREF(ref);
        mouvementprice.setLgFAMILLEID(oFamille);
        mouvementprice.setStrSTATUT(STATUT_ENABLE);
        this.getEmg().persist(mouvementprice);
    }

    public List<TPreenregistrementDetail> getTPreenregistrementDetail(TPreenregistrement tp) {
        try {
            return getEmg().createQuery(
                    "SELECT t FROM TPreenregistrementDetail t WHERE  t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1")
                    .setParameter(1, tp.getLgPREENREGISTREMENTID()).getResultList();

        } catch (Exception ex) {
            return Collections.emptyList();
        }

    }

    private TFamilleStock findStock(String famille, TEmplacement emplacement) {

        try {
            TypedQuery<TFamilleStock> query = this.getEmg().createQuery(
                    "SELECT t FROM TFamilleStock t WHERE  t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT='enable' ORDER BY t.dtCREATED DESC",
                    TFamilleStock.class);
            query.setParameter(1, famille);
            query.setParameter(2, emplacement.getLgEMPLACEMENTID());
            query.setMaxResults(1);
            TFamilleStock familleStock = query.getSingleResult();
            return familleStock;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    /**
     * Essai de charge du 29/10 (RAPPORT_CHARGE_2026-10-29.md, § 4.3) : deux caisses qui vendaient le meme article au
     * meme moment se heurtaient sur la version (@Version) du produit et de son stock, et la seconde vente etait
     * refusee. La ligne est desormais verrouillee (SELECT ... FOR UPDATE) avant d'etre modifiee : la seconde caisse
     * attend la fin de la premiere, puis repart du stock a jour. Les modifications deja faites dans la transaction sont
     * ecrites avant la relecture, pour ne pas etre perdues.
     */
    private <T> T verrouiller(T entite) {
        EntityManager emg = getEmg();
        if (entite != null && emg.contains(entite) && emg.getLockMode(entite) != LockModeType.PESSIMISTIC_WRITE) {
            emg.flush();
            emg.refresh(entite, LockModeType.PESSIMISTIC_WRITE);
        }
        return entite;
    }

    /**
     * Verrouille, dans l'ordre de leur identifiant, les produits vendus et leur stock a l'emplacement de la vente,
     * ainsi que le stock de la boite d'un produit detail (deconditionnement) : deux ventes des memes articles, tapes
     * dans un ordre different, ne s'interbloquent pas, et les controles de stock qui suivent lisent le stock a jour.
     */
    @Override
    public void verrouillerArticles(List<TPreenregistrementDetail> list, TEmplacement emplacement) {
        Set<String> produits = new TreeSet<>();
        Set<String> boites = new TreeSet<>();
        for (TPreenregistrementDetail it : list) {
            TFamille famille = it.getLgFAMILLEID();
            produits.add(famille.getLgFAMILLEID());
            if (Objects.equals(famille.getBoolDECONDITIONNE(), (short) 1)
                    && StringUtils.isNotEmpty(famille.getLgFAMILLEPARENTID())) {
                boites.add(famille.getLgFAMILLEPARENTID());
            }
        }
        Set<String> tous = new TreeSet<>(produits);
        tous.addAll(boites);
        for (String id : tous) {
            if (produits.contains(id)) {
                verrouiller(getEmg().find(TFamille.class, id));
            }
            verrouiller(findStock(id, emplacement));
        }
    }

    @Override
    public void updateStockDepot(TUser user, TPreenregistrement tp, TEmplacement emplacement) throws Exception {
        List<TPreenregistrementDetail> list = getTPreenregistrementDetail(tp);
        user = (user == null) ? tp.getLgUSERID() : user;
        final Typemvtproduit typemvtproduit = getTypemvtproduitByID(ENTREE_EN_STOCK);
        for (TPreenregistrementDetail d : list) {
            TFamille tFamille = d.getLgFAMILLEID();
            updateStockDepot(typemvtproduit, user, tFamille, d.getIntQUANTITY(), emplacement);
        }
    }

    private TFamille findProduitById(String id) {

        try {
            return em.find(TFamille.class, id);
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public void updateVenteStockDepot(TPreenregistrement tp, List<TPreenregistrementDetail> list, TEmplacement depot)
            throws Exception {
        TUser tu = tp.getLgUSERID();
        // Emplacement de la vente : le depot d'extension s'il est pose sur la vente, sinon celui de l'utilisateur
        // de la vente - la regle historique. Le destockage, le mouvement produit et le deconditionnement suivent
        // donc le lieu reel de la vente.
        final TEmplacement emplacement = ContexteVenteDepot.emplacementDeVente(tp);
        final String emplacementId = emplacement.getLgEMPLACEMENTID();
        final boolean isDepot = !("1".equals(emplacementId));
        JSONArray items = new JSONArray();
        final Typemvtproduit typemvtproduit = tp.getChecked() ? getTypemvtproduitByID(VENTE)
                : getTypemvtproduitByID(TMVTP_VENTE_DEPOT_EXTENSION);
        final Typemvtproduit typeMvtProduit = getTypemvtproduitByID(ENTREE_EN_STOCK);
        verrouillerArticles(list, emplacement);
        for (TPreenregistrementDetail it : list) {
            it.setStrSTATUT(STATUT_IS_CLOSED);
            TFamille tFamille = it.getLgFAMILLEID();
            if (it.getIntPRICEUNITAIR().compareTo(tFamille.getIntPRICE()) != 0) {
                saveMouvementPrice(tu, tFamille, tFamille.getIntPRICE(), it.getIntPRICEUNITAIR(), 0, ACTION_VENTE,
                        tp.getStrREF());
                String desc = "Modification du prix du produit [ " + tFamille.getIntCIP() + " ] de "
                        + tFamille.getIntPRICE() + " à " + it.getIntPRICEUNITAIR() + " à la vente par "
                        + tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();
                logService.journaliser(tu, tp.getStrREF(), desc, TypeLog.MODIFICATION_PRIX_VENTE_PRODUIT, tp,
                        "Prix de vente : avant " + tFamille.getIntPRICE() + " → après " + it.getIntPRICEUNITAIR());
                /*
                 * notificationService.save(new Notification().canal(Canal.EMAIL)
                 * .typeNotification(TypeNotification.MODIFICATION_PRIX_VENTE_PRODUIT).message(desc).addUser(tu));
                 */
                JSONObject jsonItemUg = new JSONObject();
                jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), tFamille.getIntCIP());
                jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), tFamille.getStrNAME());
                jsonItemUg.put(NotificationUtils.PRIX_INIT.getId(),
                        NumberUtils.formatIntToString(tFamille.getIntPRICE()));
                jsonItemUg.put(NotificationUtils.PRIX_FINAL.getId(),
                        NumberUtils.formatIntToString(it.getIntPRICEUNITAIR()));
                items.put(jsonItemUg);
            }
            TFamilleStock familleStock = findStock(tFamille.getLgFAMILLEID(), emplacement);
            int initStock = familleStock.getIntNUMBERAVAILABLE();
            if (tFamille.getBoolDECONDITIONNE() == 1 && !checkIsVentePossible(familleStock, it.getIntQUANTITY())) {
                TFamille oTFamilleParent = findProduitById(tFamille.getLgFAMILLEPARENTID());
                TFamilleStock stockParent = verrouiller(
                        findStockByProduitId(oTFamilleParent.getLgFAMILLEID(), emplacement.getLgEMPLACEMENTID()));
                deconditionner(tu, tFamille, oTFamilleParent, stockParent, familleStock, it.getIntQUANTITY());

            }

            updatefamillenbvente(tFamille, it.getIntQUANTITY(), isDepot);
            // Stock avant ET apres lus sur le stock courant, donc APRES le deconditionnement eventuel : la ligne
            // VENTE suit la ligne de deconditionnement (13/10 ; avant, elle repartait du stock d'avant l'ouverture
            // de la boite et l'historique ne s'enchainait plus).
            initStock = familleStock.getIntNUMBERAVAILABLE();
            mouvementProduitService.saveMvtProduit(it.getIntPRICEUNITAIR(), it, typemvtproduit, tFamille, tu,
                    emplacement, it.getIntQUANTITY(), initStock,
                    familleStock.getIntNUMBERAVAILABLE() - it.getIntQUANTITY(), it.getValeurTva(), tp.getChecked(),
                    it.getIntUG());
            updateStock(familleStock, tp, it);
            this.getEmg().merge(familleStock);
            this.getEmg().merge(it);
            updateStockDepot(typeMvtProduit, tu, tFamille, it.getIntQUANTITY(), depot);
            suggestionService.makeSuggestionAuto(familleStock, tFamille);
            try {
                suggestionReserveService.planifierEvaluationApresVente(tu, tFamille.getLgFAMILLEID());
            } catch (Exception e) {
                LOG.log(Level.WARNING, "Suggestion de reserve non planifiee pour " + tFamille.getLgFAMILLEID(), e);
            }
        }
        if (!items.isEmpty()) {
            Map<String, Object> donnee = new HashMap<>();
            donnee.put(NotificationUtils.ITEM_KEY.getId(), tp.getStrREF());
            donnee.put(NotificationUtils.ITEMS.getId(), items);
            donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.MODIFICATION_PRIX_VENTE_PRODUIT.getValue());
            donnee.put(NotificationUtils.USER.getId(), tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME());
            donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
            createNotification("", TypeNotification.MODIFICATION_PRIX_VENTE_PRODUIT, tu, donnee,
                    tp.getLgPREENREGISTREMENTID());
        }
    }

    private Typemvtproduit getTypemvtproduitByID(String id) {
        return getEmg().find(Typemvtproduit.class, id);
    }

    private void updateQtyUg(TFamilleStock familleStock, TPreenregistrement tp, TPreenregistrementDetail it) {

        if (Objects.nonNull(familleStock.getIntUG()) && tp.getStrTYPEVENTE().equals(VENTE_COMPTANT)
                && familleStock.getIntUG() > 0) {
            int ugVendue;
            int stockUg = familleStock.getIntUG();
            int qtyVendue = it.getIntQUANTITY();
            if (qtyVendue <= stockUg) {
                ugVendue = qtyVendue;
            } else {
                ugVendue = stockUg;
            }
            familleStock.setIntUG(familleStock.getIntUG() - ugVendue);
            it.setIntUG(ugVendue);
        }

    }

    private void updateStock(TFamilleStock familleStock, TPreenregistrement tp, TPreenregistrementDetail it) {
        updateQtyUg(familleStock, tp, it);
        familleStock.setIntNUMBERAVAILABLE(familleStock.getIntNUMBERAVAILABLE() - it.getIntQUANTITY());
        familleStock.setIntNUMBER(familleStock.getIntNUMBERAVAILABLE());
        familleStock.setDtUPDATED(new Date());

    }

    @Override
    public void updateVenteStock(TPreenregistrement tp, List<TPreenregistrementDetail> list) {
        EntityManager emg = this.getEmg();
        TUser tu = tp.getLgUSERID();
        // Voir updateVenteStockDepot : l'emplacement de la vente prime sur celui de l'utilisateur.
        final TEmplacement emplacement = ContexteVenteDepot.emplacementDeVente(tp);
        final String emplacementId = emplacement.getLgEMPLACEMENTID();
        final boolean isDepot = !("1".equals(emplacementId));
        final boolean contexteDepot = ContexteVenteDepot.estEnContexteDepot(tp);
        final Typemvtproduit typemvtproduit = getTypemvtproduitByID(VENTE);
        final String statut = STATUT_IS_CLOSED;
        JSONArray items = new JSONArray();
        // Plan du 14/12, point 9 : taches internes de la vente (boite ouverte, prix modifie, vente a stock nul),
        // enregistrees apres la boucle, hors des depots.
        final boolean signalerTaches = !isDepot && !contexteDepot;
        final List<TacheInterneService.Signal> signaux = new ArrayList<>();
        verrouillerArticles(list, emplacement);
        list.stream().forEach(it -> {

            it.setStrSTATUT(statut);
            TFamille tFamille = it.getLgFAMILLEID();
            boolean isDetail = tFamille.getBoolDECONDITIONNE() == 1;
            TFamilleStock stockParent = null;
            TFamille otFamilleParent = null;
            if (signalerTaches && TachesInternes.prixModifie(tFamille.getIntPRICE(), it.getIntPRICEUNITAIR())) {
                signaux.add(new TacheInterneService.Signal(TachesInternes.PRIX_MODIFIE, tFamille, it.getIntQUANTITY(),
                        null, tFamille.getIntPRICE(), it.getIntPRICEUNITAIR(), null));
            }
            if (it.getIntPRICEUNITAIR().compareTo(tFamille.getIntPRICE()) != 0) {
                saveMouvementPrice(tu, tFamille, tFamille.getIntPRICE(), it.getIntPRICEUNITAIR(), 0, ACTION_VENTE,
                        tp.getStrREF());
                String desc = "Modification du prix du produit [ " + tFamille.getIntCIP() + " ] de "
                        + tFamille.getIntPRICE() + " à " + it.getIntPRICEUNITAIR() + " à la vente par "
                        + tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME();
                logService.updateItem(tu, tFamille.getIntCIP(), desc, TypeLog.MODIFICATION_PRIX_VENTE_PRODUIT,
                        tFamille);

                JSONObject jsonItemUg = new JSONObject();
                jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), tFamille.getIntCIP());
                jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), tFamille.getStrNAME());
                jsonItemUg.put(NotificationUtils.PRIX_INIT.getId(),
                        NumberUtils.formatIntToString(tFamille.getIntPRICE()));
                jsonItemUg.put(NotificationUtils.PRIX_FINAL.getId(),
                        NumberUtils.formatIntToString(it.getIntPRICEUNITAIR()));
                items.put(jsonItemUg);
            }
            TFamilleStock familleStock = findStock(tFamille.getLgFAMILLEID(), emplacement);

            Integer initStock = familleStock.getIntNUMBERAVAILABLE();

            if (isDetail && !checkIsVentePossible(familleStock, it.getIntQUANTITY())) {
                otFamilleParent = findProduitById(tFamille.getLgFAMILLEPARENTID());
                stockParent = verrouiller(
                        findStockByProduitId(otFamilleParent.getLgFAMILLEID(), emplacement.getLgEMPLACEMENTID()));
                Integer boiteAvant = stockParent.getIntNUMBERAVAILABLE();
                deconditionner(tu, stockParent, familleStock, it.getIntQUANTITY());
                int boites = TachesInternes.boitesOuvertes(boiteAvant, stockParent.getIntNUMBERAVAILABLE());
                if (signalerTaches && boites > 0) {
                    signaux.add(new TacheInterneService.Signal(TachesInternes.DECONDITIONNEMENT, otFamilleParent,
                            boites, tFamille.getStrNAME() + " (" + it.getIntQUANTITY() + " vendus)", null, null,
                            boiteAvant));
                }

            }
            updatefamillenbvente(tFamille, it.getIntQUANTITY(), isDepot);
            // stock avant lu apres le deconditionnement eventuel : la ligne VENTE suit la ligne de deconditionnement
            initStock = familleStock.getIntNUMBERAVAILABLE();
            if (signalerTaches && TachesInternes.venteForcee(initStock, it.getIntQUANTITY())) {
                signaux.add(new TacheInterneService.Signal(TachesInternes.VENTE_STOCK_NUL, tFamille,
                        it.getIntQUANTITY(), null, null, null, initStock));
            }
            mouvementProduitService.saveMvtProduit(it.getIntPRICEUNITAIR(), it, typemvtproduit, tFamille, tu,
                    emplacement, it.getIntQUANTITY(), initStock,
                    familleStock.getIntNUMBERAVAILABLE() - it.getIntQUANTITY(), it.getValeurTva(), true, it.getIntUG());
            updateStock(familleStock, tp, it);
            emg.merge(familleStock);
            emg.merge(it);
            /* retours du 10/10 (lecture GS1, mode B) : les lots des boites scannees d'abord */
            lotService.pickLot(tFamille.getLgFAMILLEID(), it.getIntQUANTITY(),
                    TPreenregistrementDetail.lotsASortir(it.getStrLOTSSCANNES(), it.getIntQUANTITY()));
            if (isDetail && stockParent != null) {
                this.suggestionService.makeSuggestionAuto(stockParent, otFamilleParent);
            } else {
                this.suggestionService.makeSuggestionAuto(familleStock, tFamille);
            }
            // Suggestions de reserve : on se contente d'inscrire le produit, l'evaluation se fera une
            // fois la vente validee. Encadre : la vente prime sur toute suggestion. La reserve est une notion
            // d'officine : une vente jouee dans un depot d'extension n'a pas a la declencher.
            try {
                if (!contexteDepot) {
                    suggestionReserveService.planifierEvaluationApresVente(tu, tFamille.getLgFAMILLEID());
                }
            } catch (Exception e) {
                LOG.log(Level.WARNING, "Suggestion de reserve non planifiee pour " + tFamille.getLgFAMILLEID(), e);
            }

        });
        // makeSuggestionAutoAsync(list, emplacement);
        if (!signaux.isEmpty()) {
            signalerApresValidation(tp.getLgPREENREGISTREMENTID(), tp.getStrREF(), tu.getLgUSERID(), signaux);
        }
        if (!items.isEmpty()) {
            Map<String, Object> donnee = new HashMap<>();
            donnee.put(NotificationUtils.ITEM_KEY.getId(), tp.getStrREF());
            donnee.put(NotificationUtils.ITEMS.getId(), items);
            donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.MODIFICATION_PRIX_VENTE_PRODUIT.getValue());
            donnee.put(NotificationUtils.USER.getId(), tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME());
            donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
            createNotification("", TypeNotification.MODIFICATION_PRIX_VENTE_PRODUIT, tu, donnee,
                    tp.getLgPREENREGISTREMENTID());
        }

    }

    /**
     * Plan du 14/12, point 9, retour Codex du 15/12 (reproduit par test-taches-internes-robustesse-1412) : les taches
     * d'une vente sont signalees seulement APRES la validation effective de sa transaction, et hors de la cloture
     * (appel asynchrone). Une cloture qui echoue apres coup ne laisse aucune tache ; la caisse n'attend jamais la table
     * des taches. Aucune erreur ne remonte vers la vente.
     */
    private void signalerApresValidation(String venteId, String venteRef, String auteurId,
            List<TacheInterneService.Signal> signaux) {
        try {
            if (registreTransactions != null
                    && registreTransactions.getTransactionStatus() == javax.transaction.Status.STATUS_ACTIVE) {
                registreTransactions.registerInterposedSynchronization(new javax.transaction.Synchronization() {
                    @Override
                    public void beforeCompletion() {
                        // rien avant la validation
                    }

                    @Override
                    public void afterCompletion(int statut) {
                        if (statut != javax.transaction.Status.STATUS_COMMITTED) {
                            return;
                        }
                        try {
                            tacheInterneService.signalerPlusTard(venteId, venteRef, auteurId, signaux);
                        } catch (Exception e) {
                            LOG.log(Level.WARNING, "Taches internes non signalees pour la vente " + venteId, e);
                        }
                    }
                });
            } else {
                tacheInterneService.signalerPlusTard(venteId, venteRef, auteurId, signaux);
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Taches internes non signalees pour la vente " + venteId, e);
        }
    }

    private void updateStockDepot(Typemvtproduit typemvtproduit, TUser ooTUser, TFamille oTFamille, Integer qty,
            TEmplacement oEmplacement) {
        Integer initStock = 0;
        TFamilleStock familleStock;
        boolean isDetail = (oTFamille.getLgFAMILLEPARENTID() != null && !"".equals(oTFamille.getLgFAMILLEPARENTID()));

        familleStock = findStockByProduitId(oTFamille.getLgFAMILLEID(), oEmplacement.getLgEMPLACEMENTID());

        if (familleStock != null) {
            initStock = familleStock.getIntNUMBERAVAILABLE();
            familleStock.setIntNUMBERAVAILABLE(familleStock.getIntNUMBERAVAILABLE() + qty);
            familleStock.setIntNUMBER(familleStock.getIntNUMBERAVAILABLE());
            familleStock.setDtUPDATED(new Date());
            getEmg().merge(familleStock);

        } else {

            if (isDetail) {
                familleStock = findByParent(oTFamille.getLgFAMILLEPARENTID(), oEmplacement.getLgEMPLACEMENTID());
                if (familleStock == null) {
                    familleStock = createStock(oTFamille, qty, oEmplacement);
                } else {
                    initStock = familleStock.getIntNUMBERAVAILABLE();
                    familleStock.setIntNUMBERAVAILABLE(familleStock.getIntNUMBERAVAILABLE() + qty);
                    familleStock.setIntNUMBER(familleStock.getIntNUMBERAVAILABLE());
                    familleStock.setDtUPDATED(new Date());
                    getEmg().merge(familleStock);
                }
                TFamilleStock familleStock2 = findStockByProduitId(oTFamille.getLgFAMILLEPARENTID(),
                        oEmplacement.getLgEMPLACEMENTID());
                if (familleStock2 == null) {
                    TFamille p = findProduitById(oTFamille.getLgFAMILLEPARENTID());
                    if (p != null) {
                        createStock(p, 0, oEmplacement);
                    }

                }
            } else {
                familleStock = createStock(oTFamille, qty, oEmplacement);

            }

        }
        // Entree en stock du depot : le stock MONTE de qty (13/10 ; elle etait historisee en baisse)
        mouvementProduitService.saveMvtProduit2(oTFamille.getIntPRICE(), familleStock.getLgFAMILLESTOCKID(),
                typemvtproduit, oTFamille, ooTUser, oEmplacement, qty, initStock, initStock + qty, 0, false, 0);

    }

    private TFamilleStock findByParent(String parentId, String emplecementId) {
        TFamilleStock familleStock = null;
        try {
            TypedQuery<TFamilleStock> query = this.getEmg().createQuery(
                    "SELECT t FROM TFamilleStock t WHERE  t.lgFAMILLEID.lgFAMILLEPARENTID = ?1 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT='enable' ORDER BY t.dtCREATED DESC",
                    TFamilleStock.class);
            query.setParameter(1, parentId);
            query.setParameter(2, emplecementId);
            query.setMaxResults(1);
            familleStock = query.getSingleResult();
        } catch (Exception e) {
        }
        return familleStock;
    }

    public TFamilleStock findStockByProduitId(String produitId, String emplecementId) {
        TFamilleStock familleStock = null;
        try {
            TypedQuery<TFamilleStock> query = getEmg().createQuery(
                    "SELECT t FROM TFamilleStock t WHERE  t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND t.strSTATUT='enable' ORDER BY t.dtCREATED DESC",
                    TFamilleStock.class);
            query.setParameter(1, produitId);
            query.setParameter(2, emplecementId);
            query.setMaxResults(1);
            familleStock = query.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return familleStock;
    }

    public TFamille findByParent(String parentId, EntityManager emg) {
        TFamille famille = null;
        try {
            TypedQuery<TFamille> query = emg.createQuery(
                    "SELECT t FROM TFamille t WHERE  t.lgFAMILLEPARENTID = ?1  ORDER BY t.dtCREATED DESC",
                    TFamille.class);
            query.setParameter(1, parentId);
            query.setMaxResults(1);
            famille = query.getSingleResult();
        } catch (Exception e) {

        }
        return famille;
    }

    private TFamilleStock createStock(TFamille oTFamille, Integer qte, TEmplacement oTEmplacement) {
        TFamilleStock oTFamilleStock = new TFamilleStock();
        oTFamilleStock.setLgFAMILLESTOCKID(UUID.randomUUID().toString());
        oTFamilleStock.setIntNUMBER(qte);
        oTFamilleStock.setIntNUMBERAVAILABLE(qte);
        oTFamilleStock.setLgEMPLACEMENTID(oTEmplacement);
        oTFamilleStock.setLgFAMILLEID(oTFamille);
        oTFamilleStock.setStrSTATUT(STATUT_ENABLE);
        oTFamilleStock.setDtCREATED(new Date());
        oTFamilleStock.setDtUPDATED(oTFamilleStock.getDtCREATED());
        oTFamilleStock.setIntUG(0);
        oTFamilleStock.setLgEMPLACEMENTID(oTEmplacement);
        getEmg().persist(oTFamilleStock);
        return oTFamilleStock;

    }

    public boolean checkIsVentePossible(TFamilleStock oTFamilleStock, int qte) {
        return oTFamilleStock.getIntNUMBERAVAILABLE() >= qte;
    }

    private void deconditionner(TUser tu, TFamille tFamilleChild, TFamille tFamilleParent,
            TFamilleStock ofamilleStockParent, TFamilleStock familleStockChild, Integer qteVendue) {
        Integer qtyDetail = tFamilleParent.getIntNUMBERDETAIL();
        // stockInitDetail ne doit jamais etre mute : il est historise tel quel dans h_mvt_produit
        final Integer stockInitDetail = familleStockChild.getIntNUMBERAVAILABLE();

        Integer stockInit = ofamilleStockParent.getIntNUMBERAVAILABLE();
        Integer stockVirtuel = stockInitDetail + (stockInit * qtyDetail);
        int compare = stockVirtuel.compareTo(qteVendue);
        if (compare >= 0) {
            Integer numberToDecondition = util.DeconditionnementCalcul.boitesNecessaires(stockInitDetail, qteVendue,
                    qtyDetail);
            int qteDecon = numberToDecondition * qtyDetail;
            ofamilleStockParent
                    .setIntNUMBERAVAILABLE(ofamilleStockParent.getIntNUMBERAVAILABLE() - numberToDecondition);
            ofamilleStockParent.setIntNUMBER(ofamilleStockParent.getIntNUMBERAVAILABLE());
            ofamilleStockParent.setDtUPDATED(new Date());

            // Le deconditionnement n'ajoute que les details sortis des boites : la vente elle-meme est
            // deduite une seule fois par updateStock() dans updateVenteStockDepot (elle etait deduite deux
            // fois, ce qui faussait le stock detail de la quantite vendue a chaque vente depot avec decon).
            familleStockChild.setIntNUMBERAVAILABLE(familleStockChild.getIntNUMBERAVAILABLE() + qteDecon);
            familleStockChild.setIntNUMBER(familleStockChild.getIntNUMBERAVAILABLE());
            familleStockChild.setDtUPDATED(new Date());
            this.getEmg().merge(ofamilleStockParent);
            this.getEmg().merge(familleStockChild);
            TDeconditionnement parent = createDecondtionne(tFamilleParent, numberToDecondition, tu);
            TDeconditionnement child = createDecondtionne(tFamilleChild, qteDecon, tu);

            mouvementProduitService.saveMvtProduit(child.getLgDECONDITIONNEMENTID(), DECONDTIONNEMENT_POSITIF,
                    tFamilleChild, tu, ofamilleStockParent.getLgEMPLACEMENTID(), qteDecon, stockInitDetail,
                    stockInitDetail + qteDecon, 0);
            mouvementProduitService.saveMvtProduit(parent.getLgDECONDITIONNEMENTID(), DECONDTIONNEMENT_NEGATIF,
                    tFamilleParent, tu, ofamilleStockParent.getLgEMPLACEMENTID(), numberToDecondition, stockInit,
                    stockInit - numberToDecondition, 0);
            String desc = "Déconditionnement du produit [ " + tFamilleParent.getIntCIP() + " ] de "
                    + tFamilleParent.getIntPRICE() + " stock initial " + stockInit + " quantité déconditionnée "
                    + numberToDecondition + " stock finale " + (stockInit - numberToDecondition)
                    + " stock détail initial  " + stockInitDetail + " stock détail final = "
                    + (stockInitDetail + qteDecon) + " . Opérateur : " + tu.getStrFIRSTNAME() + " "
                    + tu.getStrLASTNAME();
            logService.updateItem(tu, tFamilleParent.getIntCIP(), desc, TypeLog.DECONDITIONNEMENT, tFamilleParent);

            /*
             * notificationService.save(new Notification().canal(Canal.EMAIL)
             * .typeNotification(TypeNotification.DECONDITIONNEMENT).message(desc).addUser(tu));
             */
            JSONArray items = new JSONArray();
            JSONObject jsonItemUg = new JSONObject();
            jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), tFamilleParent.getIntCIP());
            jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), tFamilleParent.getStrNAME());
            jsonItemUg.put(NotificationUtils.ITEM_QTY.getId(), numberToDecondition);
            jsonItemUg.put(NotificationUtils.ITEM_QTY_INIT.getId(), stockInit);
            jsonItemUg.put(NotificationUtils.ITEM_QTY_FINALE.getId(), stockInit - numberToDecondition);

            JSONObject detail = new JSONObject();
            detail.put(NotificationUtils.ITEM_KEY.getId(), tFamilleChild.getIntCIP());
            detail.put(NotificationUtils.ITEM_DESC.getId(), tFamilleChild.getStrNAME());
            detail.put(NotificationUtils.ITEM_QTY.getId(), (numberToDecondition * qtyDetail));
            detail.put(NotificationUtils.ITEM_QTY_INIT.getId(), stockInitDetail);
            detail.put(NotificationUtils.ITEM_QTY_FINALE.getId(), stockInitDetail + (numberToDecondition * qtyDetail));
            // new JSONArray(JSONObject) leve JSONException (constructeur reserve aux collections/tableaux) :
            // l'exception faisait echouer TOUTE cloture de vente depot necessitant un deconditionnement.
            jsonItemUg.put(NotificationUtils.ITEMS.getId(), new JSONArray().put(detail));
            items.put(jsonItemUg);

            Map<String, Object> donnee = new HashMap<>();
            donnee.put(NotificationUtils.ITEMS.getId(), items);
            donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.DECONDITIONNEMENT.getValue());
            donnee.put(NotificationUtils.USER.getId(), tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME());
            donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());

            createNotification(desc, TypeNotification.DECONDITIONNEMENT, tu, donnee, tFamilleParent.getLgFAMILLEID());

        }
    }

    private TDeconditionnement createDecondtionne(TFamille oTFamille, int qty, TUser tUser) {
        TDeconditionnement oTDeconditionnement = new TDeconditionnement();
        oTDeconditionnement.setLgDECONDITIONNEMENTID(UUID.randomUUID().toString());
        oTDeconditionnement.setLgFAMILLEID(oTFamille);
        oTDeconditionnement.setLgUSERID(tUser);
        oTDeconditionnement.setIntNUMBER(qty);
        oTDeconditionnement.setDtCREATED(new Date());
        oTDeconditionnement.setStrSTATUT(STATUT_IS_PROGRESS);
        getEmg().persist(oTDeconditionnement);
        return oTDeconditionnement;
    }

    private MotifAjustement getOneTypeAjustement(Integer value) {
        return getEmg().find(MotifAjustement.class, value);
    }

    @Override
    public JSONObject creerAjustement(Params params) throws JSONException {
        EntityManager emg = this.getEmg();
        JSONObject json = new JSONObject();
        if (params.getValue() == null || params.getValue() == 0) {
            return json.put("success", false).put("msg", QUANTITE_AJUSTEMENT_NULLE);
        }
        try {
            String desc = "Ajustement du " + LocalDateTime.now().format(DateTimeFormatter.ofPattern("dd/MM/yyyy H:mm"));
            TAjustement ajustement = new TAjustement();
            ajustement.setLgAJUSTEMENTID(UUID.randomUUID().toString());
            ajustement.setLgUSERID(params.getOperateur());
            ajustement.setStrNAME(desc);
            ajustement.setStrCOMMENTAIRE(params.getDescription());
            // Zone ciblee : rayon par defaut, la reserve doit etre demandee explicitement.
            ajustement.setStrZONE(dal.TAjustement.ZONE_RESERVE.equalsIgnoreCase(params.getZone())
                    ? dal.TAjustement.ZONE_RESERVE : dal.TAjustement.ZONE_RAYON);
            ajustement.setDtCREATED(new Date());
            ajustement.setDtUPDATED(ajustement.getDtCREATED());
            ajustement.setStrSTATUT(STATUT_IS_PROGRESS);
            emg.persist(ajustement);
            ajusterProduitAjustement(params, ajustement);
            json.put("success", true).put("msg", "L'opération effectuée avec success");
            json.put("data", new JSONObject().put("lgAJUSTEMENTID", ajustement.getLgAJUSTEMENTID()));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            contexte.setRollbackOnly();
            json.put("success", false).put("msg", "L'opération a échoué");
        }
        return json;
    }

    @Override
    public JSONObject ajusterProduitAjustement(Params params) throws JSONException {
        EntityManager emg = this.getEmg();
        JSONObject json = new JSONObject();
        try {
            TAjustement ajustement = emg.find(TAjustement.class, params.getRefParent());
            String refus = refusModificationAjustement(ajustement);
            if (refus != null) {
                return json.put("success", false).put("code", "ETAT").put("msg", refus);
            }
            if (params.getValue() == null || params.getValue() == 0) {
                return json.put("success", false).put("msg", QUANTITE_AJUSTEMENT_NULLE);
            }
            ajusterProduitAjustement(params, ajustement);
            json.put("success", true).put("msg", "L'opération effectuée avec success");
            json.put("data", new JSONObject().put("lgAJUSTEMENTID", ajustement.getLgAJUSTEMENTID()));
        } catch (Exception e) {

            json.put("success", false).put("msg", "L'opération a échoué");

        }
        return json;
    }

    private void ajusterProduitAjustement(Params params, TAjustement ajustement) {
        /* audit 06 AJ-02 : lot choisi sur la ligne ; une ligne par produit et par lot */
        TLot lot = lotService.trouverLot(params.getRefTwo(), params.getLotId());
        TAjustementDetail ajustementDetail = updateAjustementDetail(params, lot);
        if (ajustementDetail == null) {
            TEmplacement emplacement = ajustement.getLgUSERID().getLgEMPLACEMENTID();
            TFamilleStock familleStock = findStockByProduitId(params.getRefTwo(), emplacement.getLgEMPLACEMENTID());
            // Stock de depart de la ligne : celui de la zone REELLEMENT ajustee. Prendre le stock
            // rayon pour un ajustement de reserve affichait un "stock avant" sans rapport avec ce
            // qui allait etre corrige, et donc une quantite finale fausse a l'ecran.
            Integer currentStock = dal.TAjustement.ZONE_RESERVE.equalsIgnoreCase(ajustement.getStrZONE())
                    ? reserveService.stockReserve(ajustement.getLgUSERID(), params.getRefTwo())
                    : familleStock.getIntNUMBERAVAILABLE();
            ajustementDetail = new TAjustementDetail();
            ajustementDetail.setLgAJUSTEMENTDETAILID(UUID.randomUUID().toString());
            ajustementDetail.setLgAJUSTEMENTID(ajustement);
            ajustementDetail.setLgFAMILLEID(familleStock.getLgFAMILLEID());
            ajustementDetail.setIntNUMBER(params.getValue());
            ajustementDetail.setIntNUMBERCURRENTSTOCK(currentStock);
            ajustementDetail.setIntNUMBERAFTERSTOCK(ajustementDetail.getIntNUMBER() + currentStock);
            ajustementDetail.setDtCREATED(new Date());
            ajustementDetail.setDtUPDATED(ajustementDetail.getDtCREATED());
            ajustementDetail.setTypeAjustement(getOneTypeAjustement(params.getValueFour()));
            ajustementDetail.setLot(lot);
            ajustementDetail.setStrSTATUT(STATUT_IS_PROGRESS);
            this.getEmg().persist(ajustementDetail);
        }
    }

    /**
     * Cloture d'une ligne d'ajustement ciblant la RESERVE.
     *
     * <p>
     * Le stock reserve est ajuste par le service de reserve : verrou, interdiction du stock negatif et trace dans
     * l'historique de reserve y sont deja. Le journal d'ajustement est renseigne comme pour le rayon, avec les valeurs
     * avant et apres : un ajustement de reserve laisse donc DEUX traces, celle de l'ajustement et celle du mouvement de
     * reserve.
     */
    private void clorerLigneSurReserve(TAjustementDetail it, TFamille famille, TAjustement ajustement, TUser tUser,
            JSONArray items, List<String> refus) {
        String motif = it.getTypeAjustement() != null ? it.getTypeAjustement().getLibelle()
                : ajustement.getStrCOMMENTAIRE();
        JSONObject r = reserveService.ajusterReserve(tUser, famille.getLgFAMILLEID(), it.getIntNUMBER(), motif);
        if (!r.optBoolean("success", false)) {
            // La ligne reste non validee et son motif porte la raison : les autres lignes ne sont pas penalisees.
            it.setStrSTATUT(STATUT_IS_PROGRESS);
            it.setDtUPDATED(ajustement.getDtUPDATED());
            getEmg().merge(it);
            LOG.log(Level.WARNING, "Ajustement reserve refuse pour {0} : {1}",
                    new Object[] { famille.getIntCIP(), r.optString("message") });
            // Le refus doit REMONTER A L'ECRAN : sans cela la cloture annoncait un succes alors
            // qu'une ligne n'avait pas ete appliquee, et rien ne le signalait.
            refus.add(texteCourt(famille) + " : " + r.optString("message", "stock reserve insuffisant"));
            return;
        }
        int avant = r.optInt("int_AVANT", 0);
        int apres = r.optInt("int_APRES", 0);
        it.setIntNUMBERCURRENTSTOCK(avant);
        it.setIntNUMBERAFTERSTOCK(apres);
        it.setDtUPDATED(ajustement.getDtUPDATED());
        it.setStrSTATUT(STATUT_ENABLE);
        getEmg().merge(it);

        String desc = "Ajustement RESERVE du produit :[  " + famille.getIntCIP() + "  " + famille.getStrNAME()
                + " ] : Quantite initiale : [ " + avant + " ] : Quantite ajustee [ " + it.getIntNUMBER()
                + " ] :Quantite finale [ " + apres + " ]";
        logService.journaliser(tUser, famille.getIntCIP(), desc, TypeLog.AJUSTEMENT_DE_PRODUIT, famille,
                "Stock réserve : avant " + avant + " → après " + apres);

        JSONObject jsonItem = new JSONObject();
        jsonItem.put(NotificationUtils.ITEM_KEY.getId(), famille.getIntCIP());
        jsonItem.put(NotificationUtils.ITEM_DESC.getId(), famille.getStrNAME());
        jsonItem.put(NotificationUtils.ITEM_QTY.getId(), it.getIntNUMBER());
        jsonItem.put(NotificationUtils.ITEM_QTY_INIT.getId(), avant);
        jsonItem.put(NotificationUtils.ITEM_QTY_FINALE.getId(), apres);
        items.put(jsonItem);
    }

    private void updateFinalyseItem(TAjustementDetail ajustementDetail, TFamilleStock familleStock, Date dateUpdated) {
        int currentStock = familleStock.getIntNUMBERAVAILABLE();
        ajustementDetail.setIntNUMBERCURRENTSTOCK(currentStock);
        ajustementDetail.setIntNUMBERAFTERSTOCK(ajustementDetail.getIntNUMBER() + currentStock);
        ajustementDetail.setDtUPDATED(dateUpdated);
        ajustementDetail.setStrSTATUT(STATUT_ENABLE);

    }

    @Override
    public JSONObject modifierProduitAjustement(Params params) throws JSONException {
        EntityManager emg = getEmg();
        JSONObject json = new JSONObject();
        try {
            TAjustementDetail ajustementDetail = emg.find(TAjustementDetail.class, params.getRef());
            if (ajustementDetail == null) {

                json.put("success", false).put("msg", "L'opération a échoué");
                return json;
            }
            String refus = refusModificationAjustement(ajustementDetail.getLgAJUSTEMENTID());
            if (refus != null) {
                return json.put("success", false).put("code", "ETAT").put("msg", refus);
            }
            ajustementDetail.setIntNUMBER(params.getValue());
            // Le stock de depart est celui deja enregistre sur la ligne, dans la zone reellement
            // ajustee. S'en remettre a la valeur transmise par l'ecran donnerait une quantite
            // finale fausse des que la zone n'est pas le rayon.
            Integer depart = ajustementDetail.getIntNUMBERCURRENTSTOCK() != null
                    ? ajustementDetail.getIntNUMBERCURRENTSTOCK() : params.getValueTwo();
            ajustementDetail.setIntNUMBERAFTERSTOCK(params.getValue() + depart);
            ajustementDetail.setDtUPDATED(new Date());
            emg.merge(ajustementDetail);
            json.put("success", true).put("msg", "L'opération effectuée avec success");
            json.put("data",
                    new JSONObject().put("lgAJUSTEMENTID", ajustementDetail.getLgAJUSTEMENTID().getLgAJUSTEMENTID()));
            return json;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("success", false).put("msg", "L'opération a échoué");
            return json;
        }
    }

    private TAjustementDetail updateAjustementDetail(Params params, TLot lot) {
        try {
            TAjustementDetail ajustementDetail = findAjustementDetailsByParenId(params.getRefParent(),
                    params.getRefTwo(), lot);
            if (ajustementDetail == null) {
                return null;
            }
            ajustementDetail.setIntNUMBER(ajustementDetail.getIntNUMBER() + params.getValue());
            ajustementDetail.setIntNUMBERAFTERSTOCK(ajustementDetail.getIntNUMBERAFTERSTOCK() + params.getValue());
            ajustementDetail.setDtUPDATED(new Date());
            return getEmg().merge(ajustementDetail);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
    }

    @Override
    public JSONObject cloreAjustement(Params params) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        try {
            /*
             * Demandes des applications mobiles (13) : verrou sur l'ajustement et controle du statut. Avant, une
             * seconde cloture (double clic, renvoi reseau, deux postes) re-appliquait toutes les lignes.
             */
            TAjustement ajustement = emg.find(TAjustement.class, params.getRefParent(),
                    javax.persistence.LockModeType.PESSIMISTIC_WRITE);
            if (ajustement == null) {

                json.put("success", false).put("msg", "L'opération a échoué");
                return json;
            }
            if (!STATUT_IS_PROGRESS.equals(ajustement.getStrSTATUT())) {
                return json.put("success", false).put("code", "ETAT").put("msg",
                        "Ajustement déjà clôturé : le stock n'a pas été corrigé une seconde fois.");
            }
            ajustement.setDtUPDATED(new Date());
            TUser tUser = ajustement.getLgUSERID();
            TEmplacement emplacement = tUser.getLgEMPLACEMENTID();
            List<TAjustementDetail> ajustementDetails = findAjustementDetailsByParenId(ajustement.getLgAJUSTEMENTID());
            JSONArray items = new JSONArray();
            // Lignes refusees faute de stock : elles restent non validees et sont annoncees a l'ecran.
            List<String> refus = new ArrayList<>();
            // Zone ciblee : RESERVE ajuste le stock reserve, RAYON conserve le comportement historique.
            boolean surReserve = dal.TAjustement.ZONE_RESERVE.equalsIgnoreCase(ajustement.getStrZONE());
            ajustementDetails.forEach(it -> {
                TFamille famille = it.getLgFAMILLEID();
                if (surReserve) {
                    clorerLigneSurReserve(it, famille, ajustement, tUser, items, refus);
                    return;
                }
                TFamilleStock familleStock = findStockByProduitId(famille.getLgFAMILLEID(),
                        emplacement.getLgEMPLACEMENTID());
                Integer initStock = familleStock.getIntNUMBERAVAILABLE();
                /*
                 * Validateur du 06/12 (A8 a A10) : le rayon appliquait le stock final sans controle, un retrait
                 * superieur au stock le rendait negatif (10 -> -999989). Comme pour la reserve, la ligne est refusee,
                 * reste non validee et est nommee a l'ecran ; les autres lignes s'appliquent. Retour Codex du 06/12 :
                 * le controle porte sur le stock final reellement applique (stock courant + quantite, recalcule par
                 * updateFinalyseItem), pas sur celui memorise a la saisie : une vente entre la saisie et la cloture
                 * faisait encore passer 5 - 8 = -3.
                 */
                if (it.getIntNUMBER() == null || initStock == null || initStock + it.getIntNUMBER() < 0) {
                    refus.add(texteCourt(famille) + " : stock insuffisant (" + initStock + " en stock, ajustement de "
                            + it.getIntNUMBER() + ")");
                    return;
                }
                updateFinalyseItem(it, familleStock, ajustement.getDtUPDATED());
                familleStock.setIntNUMBERAVAILABLE(it.getIntNUMBERAFTERSTOCK());
                familleStock.setIntNUMBER(familleStock.getIntNUMBERAVAILABLE());
                familleStock.setDtUPDATED(ajustement.getDtUPDATED());
                emg.merge(familleStock);
                /* audit 06 AJ-02 : un ajustement negatif sort aussi des lots, le lot choisi d'abord */
                if (initStock > it.getIntNUMBERAFTERSTOCK()) {
                    lotService.sortirLots(famille.getLgFAMILLEID(), it.getLot(),
                            initStock - it.getIntNUMBERAFTERSTOCK());
                }
                int compare = initStock.compareTo(it.getIntNUMBERAFTERSTOCK());

                String action2 = (compare < 0) ? AJUSTEMENT_POSITIF : AJUSTEMENT_NEGATIF;

                mouvementProduitService.saveMvtProduit(it.getLgAJUSTEMENTDETAILID(), action2, famille, tUser,
                        emplacement, it.getIntNUMBER(), initStock, familleStock.getIntNUMBERAVAILABLE(), 0);
                suggestionService.makeSuggestionAuto(familleStock, famille);
                String desc = "Ajustement du produit :[  " + famille.getIntCIP() + "  " + famille.getStrNAME()
                        + " ] : Quantité initiale : [ " + initStock + " ] : Quantité ajustée [ " + it.getIntNUMBER()
                        + " ] :Quantité finale [ " + familleStock.getIntNUMBERAVAILABLE() + " ]";
                logService.journaliser(tUser, famille.getIntCIP(), desc, TypeLog.AJUSTEMENT_DE_PRODUIT, famille,
                        "Stock : avant " + initStock + " → après " + familleStock.getIntNUMBERAVAILABLE());

                emg.merge(it);
                JSONObject jsonItemUg = new JSONObject();
                jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), famille.getIntCIP());
                jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), famille.getStrNAME());
                jsonItemUg.put(NotificationUtils.ITEM_QTY.getId(), it.getIntNUMBER());
                jsonItemUg.put(NotificationUtils.ITEM_QTY_INIT.getId(), initStock);
                jsonItemUg.put(NotificationUtils.ITEM_QTY_FINALE.getId(), familleStock.getIntNUMBERAVAILABLE());
                items.put(jsonItemUg);

            });
            Map<String, Object> donnee = new HashMap<>();
            donnee.put(NotificationUtils.ITEMS.getId(), items);
            donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.AJUSTEMENT_DE_PRODUIT.getValue());
            donnee.put(NotificationUtils.USER.getId(), tUser.getStrFIRSTNAME() + " " + tUser.getStrLASTNAME());
            donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());

            createNotification("", TypeNotification.AJUSTEMENT_DE_PRODUIT, tUser, donnee,
                    ajustement.getLgAJUSTEMENTID());
            ajustement.setStrCOMMENTAIRE(params.getDescription());
            ajustement.setStrSTATUT(STATUT_ENABLE);
            emg.merge(ajustement);
            // emplacement dont le stock a ete corrige (celui du createur de l'ajustement, regle historique)
            json.put("emplacement", emplacement.getStrNAME()).put("emplacementId", emplacement.getLgEMPLACEMENTID())
                    .put("zone", surReserve ? dal.TAjustement.ZONE_RESERVE : dal.TAjustement.ZONE_RAYON);
            if (!refus.isEmpty()) {
                // Les autres lignes ont bien ete appliquees : on ne les annule pas, mais on nomme
                // precisement celles qui ne l'ont pas ete.
                StringBuilder msg = new StringBuilder("Cloture effectuee, mais ");
                msg.append(refus.size()).append(" ligne(s) N'ONT PAS ete appliquees :");
                for (String d : refus) {
                    msg.append("<br>- ").append(d);
                }
                json.put("success", true).put("avecRefus", true).put("nbRefus", refus.size()).put("msg",
                        msg.toString());
                return json;
            }
            json.put("success", true).put("msg", "L'opération effectuée avec success");
            return json;

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            /* avant : les premieres lignes restaient appliquees, puis leur mouvement etait double a la reprise */
            contexte.setRollbackOnly();
            json.put("success", false).put("msg", "L'opération a échoué");
            return json;
        }
    }

    @Override
    public String createurAjustement(String id) {
        TAjustement a = id == null ? null : getEmg().find(TAjustement.class, id);
        return a == null || a.getLgUSERID() == null ? null : a.getLgUSERID().getLgUSERID();
    }

    /** Motif du refus de modifier les lignes de cet ajustement (null : modifiable, encore en cours). */
    private static String refusModificationAjustement(TAjustement ajustement) {
        if (ajustement != null && !STATUT_IS_PROGRESS.equals(ajustement.getStrSTATUT())) {
            return "Ajustement clôturé : ses lignes ne se modifient plus.";
        }
        return null;
    }

    /** Identifie un produit dans un message d'erreur, de facon lisible par l'utilisateur. */
    private static String texteCourt(TFamille famille) {
        return famille.getIntCIP() + " " + famille.getStrNAME();
    }

    private List<TAjustementDetail> findAjustementDetailsByParenId(String idParent) {
        return this.getEmg().createQuery("SELECT o FROM TAjustementDetail o WHERE o.lgAJUSTEMENTID.lgAJUSTEMENTID=?1 ",
                TAjustementDetail.class).setParameter(1, idParent).getResultList();
    }

    private TAjustementDetail findAjustementDetailsByParenId(String idParent, String produitId, TLot lot) {
        try {
            TypedQuery<TAjustementDetail> q = getEmg().createQuery(
                    "SELECT o FROM TAjustementDetail o WHERE o.lgAJUSTEMENTID.lgAJUSTEMENTID=?1 AND o.lgFAMILLEID.lgFAMILLEID=?2 "
                            + (lot == null ? "AND o.lot IS NULL" : "AND o.lot.lgLOTID = ?3"),
                    TAjustementDetail.class);
            q.setParameter(1, idParent);
            q.setParameter(2, produitId);
            if (lot != null) {
                q.setParameter(3, lot.getLgLOTID());
            }
            q.setMaxResults(1);
            return q.getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    public long countAjustement(SalesStatsParams params) {
        try {

            CriteriaBuilder cb = this.getEmg().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TAjustementDetail> root = cq.from(TAjustementDetail.class);
            Join<TAjustementDetail, TAjustement> st = root.join("lgAJUSTEMENTID", JoinType.INNER);
            cq.select(cb.countDistinct(root.get(TAjustementDetail_.lgAJUSTEMENTID)));
            List<Predicate> predicates = listAllAjustementPredicates(cb, root, st, params);
            cq.where(cb.and(predicates.toArray(new Predicate[0])));
            Query q = this.getEmg().createQuery(cq);
            return (Long) q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    @Override
    public List<AjustementDTO> getAllAjustements(SalesStatsParams params) {

        CriteriaBuilder cb = getEmg().getCriteriaBuilder();
        CriteriaQuery<TAjustement> cq = cb.createQuery(TAjustement.class);
        Root<TAjustementDetail> root = cq.from(TAjustementDetail.class);
        Join<TAjustementDetail, TAjustement> st = root.join("lgAJUSTEMENTID", JoinType.INNER);
        cq.select(root.get(TAjustementDetail_.lgAJUSTEMENTID)).distinct(true)
                .orderBy(cb.asc(st.get(TAjustement_.dtUPDATED)));
        List<Predicate> predicates = listAllAjustementPredicates(cb, root, st, params);
        cq.where(predicates.toArray(new Predicate[0]));
        Query q = getEmg().createQuery(cq);
        if (!params.isAll()) {
            q.setFirstResult(params.getStart());
            q.setMaxResults(params.getLimit());
        }
        List<TAjustement> list = q.getResultList();
        List<AjustementDTO> data = list.stream().map(
                v -> new AjustementDTO(v, findAjustementDetailsByParenId(v.getLgAJUSTEMENTID()), params.isCanCancel()))
                .collect(Collectors.toList());
        marquerAnnulations(data);
        return data;

    }

    /**
     * Plan du 08/12, point 10 : un ajustement annule l'est par un ajustement inverse ; la liste montre les deux, avec
     * qui a annule, quand et pourquoi (t_annulation_stock), et le lien de l'inverse vers son origine.
     */
    @SuppressWarnings("unchecked")
    private void marquerAnnulations(List<AjustementDTO> data) {
        if (data.isEmpty()) {
            return;
        }
        Map<String, AjustementDTO> parId = new HashMap<>();
        data.forEach(d -> parId.put(d.getLgAJUSTEMENTID(), d));
        try {
            for (Object[] r : (List<Object[]>) getEmg().createNativeQuery("SELECT a.operation_id,"
                    + " DATE_FORMAT(a.created_at, '%d/%m/%Y %H:%i'), TRIM(CONCAT(COALESCE(u.str_FIRST_NAME, ''), ' ',"
                    + " COALESCE(u.str_LAST_NAME, ''))), CONCAT(a.motif_libelle, IF(a.commentaire IS NULL, '',"
                    + " CONCAT(' : ', a.commentaire))) FROM t_annulation_stock a LEFT JOIN t_user u"
                    + " ON u.lg_USER_ID = a.operateur_id WHERE a.type_operation = 'AJUSTEMENT' AND a.operation_id IN (?1)")
                    .setParameter(1, new ArrayList<>(parId.keySet())).getResultList()) {
                AjustementDTO d = parId.get(String.valueOf(r[0]));
                if (d != null) {
                    d.setAnnule(true);
                    d.setAnnuleLe((String) r[1]);
                    d.setAnnulePar((String) r[2]);
                    d.setMotifAnnulation((String) r[3]);
                }
            }
            for (Object[] r : (List<Object[]>) getEmg()
                    .createNativeQuery("SELECT lg_AJUSTEMENT_ID,"
                            + " lg_AJUSTEMENT_ORIGINE_ID FROM t_ajustement WHERE lg_AJUSTEMENT_ORIGINE_ID IS NOT NULL"
                            + " AND lg_AJUSTEMENT_ID IN (?1)")
                    .setParameter(1, new ArrayList<>(parId.keySet())).getResultList()) {
                AjustementDTO d = parId.get(String.valueOf(r[0]));
                if (d != null) {
                    d.setOrigineId((String) r[1]);
                }
            }
        } catch (RuntimeException e) {
            // base pas encore migree (V8.3.3) : la liste s'affiche comme avant
            LOG.log(Level.WARNING, "Marquage des annulations d'ajustement impossible", e);
        }
    }

    @Override
    public java.util.Set<String> produitsDeLAjustement(String ajustementId) {
        java.util.Set<String> produits = new java.util.LinkedHashSet<>();
        try {
            for (TAjustementDetail d : findAjustementDetailsByParenId(ajustementId)) {
                if (d.getLgFAMILLEID() != null) {
                    produits.add(d.getLgFAMILLEID().getLgFAMILLEID());
                }
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "produitsDeLAjustement " + ajustementId, e);
        }
        return produits;
    }

    @Override
    public JSONObject suggestionCommandeDepuisAjustement(TUser user, String ajustementId) {
        try {
            List<commonTasks.dto.ArticleDTO> datas = new ArrayList<>();
            for (TAjustementDetail d : findAjustementDetailsByParenId(ajustementId)) {
                TFamille f = d.getLgFAMILLEID();
                if (f == null || f.getLgGROSSISTEID() == null) {
                    // Sans grossiste, aucune commande ne peut etre preparee : meme regle que le
                    // bouton "Suggerer" de la barre d'outils.
                    continue;
                }
                commonTasks.dto.ArticleDTO a = new commonTasks.dto.ArticleDTO();
                a.setId(f.getLgFAMILLEID());
                a.setGrossisteId(f.getLgGROSSISTEID().getLgGROSSISTEID());
                datas.add(a);
            }
            if (datas.isEmpty()) {
                return new JSONObject().put("success", false).put("count", 0).put("msg",
                        "Aucun produit de cet ajustement n'est rattache a un grossiste : "
                                + "aucune commande ne peut etre suggeree.");
            }
            return suggestionService.makeSuggestionFromArticleInvendus(datas, user);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "suggestionCommandeDepuisAjustement " + ajustementId, e);
            return new JSONObject().put("success", false).put("msg", "L'operation a echoue.");
        }
    }

    @Override
    public JSONObject ajsutements(SalesStatsParams params) throws JSONException {
        JSONObject json = new JSONObject();

        try {
            long count = countAjustement(params);
            if (count == 0) {
                json.put("total", count);
                json.put("data", new JSONArray());
                return json;
            }

            List<AjustementDTO> data = getAllAjustements(params);
            json.put("total", count);
            json.put("data", new JSONArray(data));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("total", 0);
            json.put("data", new JSONArray());
        }
        return json;
    }

    @Override
    public JSONObject removeAjustementDetail(String id) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        try {

            TAjustementDetail ajustementDetail = emg.find(TAjustementDetail.class, id);
            String refus = ajustementDetail == null ? null
                    : refusModificationAjustement(ajustementDetail.getLgAJUSTEMENTID());
            if (refus != null) {
                return json.put("success", false).put("code", "ETAT").put("msg", refus);
            }
            emg.remove(ajustementDetail);
            return json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            if (emg.getTransaction().isActive()) {
                emg.getTransaction().rollback();
            }
            return json.put("success", false).put("msg", "Opération a échoué");
        }
    }

    public long ajsutementsDetailsCount(SalesStatsParams params, String idAjustement) {
        EntityManager emg = this.getEmg();
        try {

            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<Number> cq = cb.createQuery(Number.class);
            Root<TAjustementDetail> root = cq.from(TAjustementDetail.class);
            Join<TAjustementDetail, TAjustement> st = root.join("lgAJUSTEMENTID", JoinType.INNER);
            cq.select(cb.count(root));
            List<Predicate> predicates = listPredicates(cb, root, st, params, idAjustement);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = emg.createQuery(cq);
            return ((Number) q.getSingleResult()).longValue();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }

    }

    @Override
    public JSONObject ajsutementsDetails(SalesStatsParams params, String idAjustement) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        try {
            long count = ajsutementsDetailsCount(params, idAjustement);
            if (count == 0) {
                json.put("total", 0);
                json.put("data", new JSONArray());
                return json;
            }

            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<TAjustementDetail> cq = cb.createQuery(TAjustementDetail.class);
            Root<TAjustementDetail> root = cq.from(TAjustementDetail.class);
            Join<TAjustementDetail, TAjustement> st = root.join("lgAJUSTEMENTID", JoinType.INNER);
            cq.select(root).orderBy(cb.asc(root.get(TAjustementDetail_.dtUPDATED)));
            List<Predicate> predicates = listPredicates(cb, root, st, params, idAjustement);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = emg.createQuery(cq);
            if (!params.isAll()) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }
            List<TAjustementDetail> list = q.getResultList();
            List<AjustementDetailDTO> data = list.stream().map(AjustementDetailDTO::new).sorted(comparator)
                    .collect(Collectors.toList());
            json.put("total", count);
            json.put("data", new JSONArray(data));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("total", 0);
            json.put("data", new JSONArray());
        }
        return json;
    }

    private List<Predicate> listPredicates(CriteriaBuilder cb, Root<TAjustementDetail> root,
            Join<TAjustementDetail, TAjustement> st, SalesStatsParams params, String idAjustement) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.and(cb.equal(st.get(TAjustement_.lgAJUSTEMENTID), idAjustement)));
        if (params.getQuery() != null && !"".equals(params.getQuery())) {
            Predicate predicate = cb.and(cb.or(
                    cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intCIP), params.getQuery() + "%"),
                    cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.strNAME), params.getQuery() + "%"),
                    cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intEAN13),
                            params.getQuery() + "%")));
            predicates.add(predicate);
        }

        return predicates;
    }

    private List<Predicate> listAllAjustementPredicates(CriteriaBuilder cb, Root<TAjustementDetail> root,
            Join<TAjustementDetail, TAjustement> st, SalesStatsParams params) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.between(cb.function("DATE", Date.class, st.get(TAjustement_.dtUPDATED)),
                java.sql.Date.valueOf(params.getDtStart()), java.sql.Date.valueOf(params.getDtEnd())));
        predicates.add(cb.equal(st.get(TAjustement_.strSTATUT), STATUT_ENABLE));
        if (StringUtils.isNotEmpty(params.getTypeFiltre())) {
            predicates.add(cb.equal(root.get(TAjustementDetail_.typeAjustement).get(MotifAjustement_.id),
                    Integer.valueOf(params.getTypeFiltre())));
        }
        if (StringUtils.isNotEmpty(params.getQuery())) {
            Predicate predicate = cb.or(
                    cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intCIP), params.getQuery() + "%"),
                    cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.strNAME), params.getQuery() + "%"),
                    cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intEAN13), params.getQuery() + "%"));
            predicates.add(predicate);
        }
        if (!params.isShowAll()) {
            predicates.add(cb.and(
                    cb.equal(st.get(TAjustement_.lgUSERID).get(TUser_.lgUSERID), params.getUserId().getLgUSERID())));
        }
        if (StringUtils.isNotEmpty(params.getTypeFiltre())) {
            predicates.add(cb.equal(root.get(TAjustementDetail_.typeAjustement).get(MotifAjustement_.id),
                    Integer.valueOf(params.getTypeFiltre())));
        }
        /* plan du 14/12, point 2 : filtre Type (ajustement du menu ou MAJ rapide) */
        filtreTypeAjustement(cb, st, params, predicates);
        // Zone ajustee. Les ajustements anterieurs a la gestion par zone n'ont pas de valeur :
        // ils relevent du rayon, comportement historique, et doivent donc rester visibles quand
        // on filtre sur RAYON.
        if (StringUtils.isNotEmpty(params.getZone())) {
            if (dal.TAjustement.ZONE_RAYON.equalsIgnoreCase(params.getZone())) {
                predicates.add(
                        cb.or(cb.equal(st.get("strZONE"), dal.TAjustement.ZONE_RAYON), cb.isNull(st.get("strZONE"))));
            } else {
                predicates.add(cb.equal(st.get("strZONE"), params.getZone()));
            }
        }
        return predicates;
    }

    @Override
    public JSONObject annulerAjustement(String id) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        try {
            TAjustement ajustement = emg.find(TAjustement.class, id, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
            /*
             * Demandes des applications mobiles (14) : un ajustement cloture a deja corrige le stock ; le supprimer
             * effacait l'historique sans rendre le stock. Refus simple (decision du pharmacien, 14/10).
             */
            if (ajustement != null && !STATUT_IS_PROGRESS.equals(ajustement.getStrSTATUT())) {
                return json.put("success", false).put("code", "ETAT").put("msg",
                        "Ajustement clôturé : il ne se supprime pas (le stock a déjà été corrigé). Utilisez « Annuler » dans la"
                                + " liste des ajustements : le stock sera rendu par un ajustement inverse.");
            }
            List<TAjustementDetail> ajustementDetails = findAjustementDetailsByParenId(id);
            ajustementDetails.forEach(c -> emg.remove(c));
            emg.remove(ajustement);
            return json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            if (emg.getTransaction().isActive()) {
                emg.getTransaction().rollback();
            }
            return json.put("success", false).put("msg", "Opération a échoué");
        }

    }

    /** Statuts d'un retour qui n'est pas encore sorti du stock : en saisie ou en attente de validation. */
    public static boolean retourAValider(String statut) {
        return "is_Process".equals(statut) || RETOUR_EN_ATTENTE.equals(statut);
    }

    public static final String RETOUR_EN_ATTENTE = "is_Waiting";

    @Override
    public JSONObject mettreRetourEnAttente(Params params) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        /*
         * retour du 10/12 : lignes de BL verrouillees en tout premier, avant toute lecture ordinaire (charger le retour
         * en fait deja : ses liens) : deux postes qui engagent ensemble deux retours de la meme ligne de BL passent
         * l'un apres l'autre, et le second voit le premier
         */
        RetourEtats.verrouillerLignesBl(emg, params.getRef());
        TRetourFournisseur fournisseur = emg.find(TRetourFournisseur.class, params.getRef(),
                javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (fournisseur == null) {
            return json.put("success", false).put("msg", "Retour introuvable");
        }
        if (!retourAValider(fournisseur.getStrSTATUT())) {
            return json.put("success", false).put("code", "ETAT").put("msg", messageEtat(fournisseur.getStrSTATUT()));
        }
        if (getTRetourFournisseurDetail(params.getRef()).isEmpty()) {
            return json.put("success", false).put("msg", "Le retour ne contient aucun produit");
        }
        /* retour du 10/12 : une saisie ne reserve plus les boites ; le plafond du BL se verifie ici */
        if (!ManquantsReceptionService.sansSortieStock(emg, fournisseur.getLgRETOURFRSID())) {
            String depassement = RetourEtats.depassement(emg, fournisseur.getLgRETOURFRSID(), null);
            if (depassement != null) {
                return json.put("success", false).put("code", "PLAFOND").put("msg", depassement);
            }
        }
        /* rien ne sort du stock : le retour attend qu'un profil autorise le valide */
        fournisseur.setStrSTATUT(RETOUR_EN_ATTENTE);
        fournisseur.setDtUPDATED(new Date());
        /* commentaire et reponse : ceux de l'ecran ; un appel qui ne les envoie pas (mobile : {ref}) les garde */
        if (params.getDescription() != null) {
            fournisseur.setStrCOMMENTAIRE(params.getDescription());
        }
        if (params.getRefTwo() != null) {
            fournisseur.setStrREPONSEFRS(params.getRefTwo());
        }
        emg.merge(fournisseur);
        emg.flush();
        emg.createNativeQuery(
                "UPDATE t_retour_fournisseur SET dt_ATTENTE = NOW(), lg_USER_ATTENTE = ?1 WHERE lg_RETOUR_FRS_ID = ?2")
                .setParameter(1, params.getOperateur().getLgUSERID()).setParameter(2, fournisseur.getLgRETOURFRSID())
                .executeUpdate();
        /* transmission du 07/11 : historique (qui, quand, action) */
        RetourEtats.tracer(emg, fournisseur.getLgRETOURFRSID(), RetourEtats.MISE_EN_ATTENTE, null,
                params.getOperateur().getLgUSERID());
        return json.put("success", true).put("msg", "Retour mis en attente de validation : rien n'est sorti du stock");
    }

    /**
     * Audit 06 RF-05 : boites retournees sans lot indique. Elles sortent d'abord des lots recus avec ce BL (peremption
     * la plus proche d'abord), puis, pour le reste, selon la regle de la vente.
     */
    private void sortirLotsRetour(EntityManager emg, String produitId, TBonLivraison bl, TGrossiste grossiste,
            int quantite) {
        int reste = quantite;
        if (bl != null && bl.getStrREFLIVRAISON() != null) {
            String grossisteId = grossiste == null ? null : grossiste.getLgGROSSISTEID();
            @SuppressWarnings("unchecked")
            List<Object[]> lots = emg
                    .createNativeQuery("SELECT lg_LOT_ID, current_stock FROM t_lot"
                            + " WHERE lg_FAMILLE_ID = ?1 AND str_REF_LIVRAISON = ?2 AND current_stock > 0"
                            + " AND (?3 IS NULL OR lg_GROSSISTE_ID IS NULL OR lg_GROSSISTE_ID = ?3)"
                            + " ORDER BY dt_PEREMPTION, dt_CREATED")
                    .setParameter(1, produitId).setParameter(2, bl.getStrREFLIVRAISON()).setParameter(3, grossisteId)
                    .getResultList();
            for (Object[] l : lots) {
                if (reste <= 0) {
                    break;
                }
                int pris = Math.min(reste, ((Number) l[1]).intValue());
                emg.createNativeQuery(
                        "UPDATE t_lot SET current_stock = current_stock - ?1, dt_UPDATED = NOW() WHERE lg_LOT_ID = ?2")
                        .setParameter(1, pris).setParameter(2, l[0]).executeUpdate();
                reste -= pris;
            }
        }
        if (reste > 0) {
            lotService.pickLot(produitId, reste);
        }
    }

    /** Transmission du 07/11 : message d'un retour qui n'est ni en saisie ni en attente. */
    static String messageEtat(String statut) {
        if (RetourEtats.REFUSE.equals(statut)) {
            return "Ce retour a été refusé : corrigez-le puis remettez-le en attente ; rien n'a été modifié";
        }
        if (RetourEtats.ABANDONNE.equals(statut)) {
            return "Ce retour a été abandonné : rien n'a été modifié";
        }
        return "Ce retour est déjà validé : rien n'a été modifié";
    }

    @Override
    public JSONObject validerRetourFournisseur(Params params) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEmg();
        try {
            /* retour du 10/12 : lignes de BL verrouillees en tout premier (voir mettreRetourEnAttente) */
            RetourEtats.verrouillerLignesBl(emg, params.getRef());
            /* verrou sur la ligne : deux validations simultanees ne destockent pas deux fois */
            TRetourFournisseur fournisseur = emg.find(TRetourFournisseur.class, params.getRef(),
                    javax.persistence.LockModeType.PESSIMISTIC_WRITE);
            /*
             * retours du 13/10 (point 1) : un retour ne sort du stock qu'une fois. Deja valide (ou supprime) : refus,
             * rien n'est destocke une deuxieme fois.
             */
            if (fournisseur == null) {
                return json.put("success", false).put("msg", "Retour introuvable");
            }
            if (!retourAValider(fournisseur.getStrSTATUT())) {
                return json.put("success", false).put("code", "ETAT").put("msg",
                        messageEtat(fournisseur.getStrSTATUT()));
            }
            /* 28/12 : ce qui sort est ce que l'ecran a montre (les anciens appels n'envoient pas de version) */
            if (StringUtils.isNotBlank(params.getVersion())
                    && !params.getVersion().equals(RetourSaisieService.version(emg, fournisseur))) {
                return json.put("success", false).put("code", "VERSION").put("msg", "Ce retour a été modifié sur un"
                        + " autre poste : rien n'est sorti du stock. Fermez-le puis rouvrez-le.");
            }
            List<TRetourFournisseurDetail> details = getTRetourFournisseurDetail(params.getRef());
            if (ManquantsReceptionService.sansSortieStock(emg, fournisseur.getLgRETOURFRSID())) {
                /*
                 * demande 59 : retour des manquants d'un BL entre au reçu ; les boites ne sont jamais entrees. La
                 * validation sert a la reclamation et a l'avoir : aucun stock, aucun mouvement, aucun lot ne bouge.
                 */
                return validerSansSortieStock(emg, fournisseur, details, params, json);
            }
            /*
             * retour du 10/12 : plafond du BL reverifie avant toute sortie de stock (tout ou rien), sur les quantites
             * qui sortiront vraiment (acceptees par le grossiste si elles sont moindres)
             */
            String depassement = RetourEtats.depassement(emg, fournisseur.getLgRETOURFRSID(),
                    RetourPharmaMl.quantitesAcceptees(emg, params.getRef()));
            if (depassement != null) {
                return json.put("success", false).put("code", "PLAFOND").put("msg",
                        depassement + " Rien n'est sorti du stock.");
            }
            DoubleAdder amount = new DoubleAdder();
            final TEmplacement empl = params.getOperateur().getLgEMPLACEMENTID();
            final String emplecementId = empl.getLgEMPLACEMENTID();
            JSONArray items = new JSONArray();
            TBonLivraison bonLivraison = fournisseur.getLgBONLIVRAISONID();
            /*
             * retours du 08/10 (13) : si le grossiste a repondu par PharmaML (bon de retour), seule la quantite
             * acceptee sort du stock ; une ligne refusee reste en stock. Sans reponse PharmaML : quantite saisie, comme
             * avant.
             */
            java.util.Map<String, Integer> acceptees = RetourPharmaMl.quantitesAcceptees(emg, params.getRef());
            /*
             * demandes des applications mobiles (3) : le stock a pu baisser depuis la saisie ; aucune ligne ne doit le
             * rendre negatif. Controle de TOUTES les lignes avant d'en sortir une seule : tout ou rien.
             */
            List<String> manques = new ArrayList<>();
            /*
             * 28/12 : un produit peut tenir plusieurs lignes (motif, lot) ; le stock se compare a leur total, rayon et
             * reserve a part. Avant, chaque ligne etait comparee seule et le stock pouvait devenir negatif.
             */
            Map<TFamille, int[]> parProduit = new java.util.LinkedHashMap<>();
            for (TRetourFournisseurDetail d : details) {
                int quantite = RetourEtats.quantiteEngagee(d.getIntNUMBERRETURN(),
                        acceptees.get(d.getLgRETOURFRSDETAIL()));
                if (quantite == 0) {
                    continue;
                }
                int enReserve = RepartitionRetour.reserveApresReduction(d.getIntNUMBERRETURN(), d.getIntQTERESERVE(),
                        quantite);
                int[] t = parProduit.computeIfAbsent(d.getLgFAMILLEID(), k -> new int[2]);
                t[0] += quantite - enReserve;
                t[1] += enReserve;
            }
            parProduit.forEach((produit, t) -> {
                TFamilleStock st = findStockByProduitId(produit.getLgFAMILLEID(), emplecementId);
                int dispo = st == null || st.getIntNUMBERAVAILABLE() == null ? 0 : st.getIntNUMBERAVAILABLE();
                String manque = RepartitionRetour.manque(t[0], t[1], dispo,
                        t[1] == 0 ? 0 : reserveService.stockReserve(params.getOperateur(), produit.getLgFAMILLEID()));
                if (manque != null) {
                    manques.add(texteCourt(produit) + " : " + manque);
                }
            });
            if (!manques.isEmpty()) {
                return json.put("success", false).put("code", "STOCK_INSUFFISANT").put("msg",
                        "Stock insuffisant, rien n'est sorti du stock :<br>- " + String.join("<br>- ", manques));
            }
            details.forEach(d -> {

                TFamille tf = d.getLgFAMILLEID();
                Integer acceptee = acceptees.get(d.getLgRETOURFRSDETAIL());
                int engagee = RetourEtats.quantiteEngagee(d.getIntNUMBERRETURN(), acceptee);
                d.setIntQTERESERVE(
                        RepartitionRetour.reserveApresReduction(d.getIntNUMBERRETURN(), d.getIntQTERESERVE(), engagee));
                d.setIntNUMBERRETURN(engagee);
                if (d.getIntNUMBERRETURN() == 0) {
                    /* ligne refusee par le grossiste : rien ne sort du stock, aucun mouvement */
                    d.setStrSTATUT(STATUT_ENABLE);
                    d.setDtUPDATED(new Date());
                    emg.merge(d);
                    return;
                }
                if (d.getIntQTERESERVE() > 0) {
                    /* part de la reserve : amenee au rayon (mouvement de reserve trace), puis sortie avec le reste */
                    JSONObject transfert = reserveService.deplacerPourRetour(params.getOperateur(), tf.getLgFAMILLEID(),
                            d.getIntQTERESERVE(), true, "Retour fournisseur " + fournisseur.getStrREFRETOURFRS());
                    if (!transfert.optBoolean("success", false)) {
                        throw new rest.service.RefusMetier(texteCourt(tf) + " : " + transfert.optString("message"));
                    }
                }
                TFamilleStock stock = findStockByProduitId(tf.getLgFAMILLEID(), emplecementId);
                int sockInit = stock.getIntNUMBERAVAILABLE();
                int finalQty = sockInit - d.getIntNUMBERRETURN();
                amount.add(d.getIntNUMBERRETURN() * d.getIntPAF());
                d.setStrSTATUT(STATUT_ENABLE);
                d.setDtUPDATED(new Date());
                stock.setIntNUMBERAVAILABLE(finalQty);
                stock.setIntNUMBER(stock.getIntNUMBERAVAILABLE());
                stock.setDtUPDATED(new Date());
                emg.merge(stock);
                emg.merge(d);
                /* D14 : le lot retourne perd les boites renvoyees */
                if (d.getLgLOTID() != null) {
                    emg.createNativeQuery("UPDATE t_lot SET current_stock = GREATEST(0, COALESCE(current_stock,"
                            + " int_NUMBER) - ?1), dt_UPDATED = NOW() WHERE lg_LOT_ID = ?2")
                            .setParameter(1, d.getIntNUMBERRETURN()).setParameter(2, d.getLgLOTID()).executeUpdate();
                } else {
                    /*
                     * audit 06 RF-05 : sans lot indique (cas du web), les lots recus avec ce BL, puis la regle de la
                     * vente
                     */
                    sortirLotsRetour(emg, tf.getLgFAMILLEID(), bonLivraison, fournisseur.getLgGROSSISTEID(),
                            d.getIntNUMBERRETURN());
                }
                mouvementProduitService.saveMvtProduit(0, d.getIntPAF(), d.getLgRETOURFRSDETAIL(), RETOUR_FOURNISSEUR,
                        tf, params.getOperateur(), empl, d.getIntNUMBERRETURN(), sockInit, finalQty, 0);

                suggestionService.makeSuggestionAuto(stock, tf);
                String desc = "Retour fournisseur du  produit " + tf.getIntCIP() + " " + tf.getStrNAME()
                        + "Numéro BL =  " + bonLivraison.getStrREFLIVRAISON() + " stock initial= " + sockInit
                        + " qté retournée= " + d.getIntNUMBERRETURN()
                        + (d.getIntQTERESERVE() > 0 ? " dont " + d.getIntQTERESERVE() + " de la réserve" : "")
                        + " qté après retour = " + finalQty + " . Retour effectué par "
                        + params.getOperateur().getStrFIRSTNAME() + " " + params.getOperateur().getStrLASTNAME();
                logService.updateItem(params.getOperateur(), tf.getIntCIP(), desc, TypeLog.RETOUR_FOURNISSEUR, tf);

                JSONObject jsonItemUg = new JSONObject();
                jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), tf.getIntCIP());
                jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), tf.getStrNAME());
                jsonItemUg.put(NotificationUtils.ITEM_QTY.getId(), d.getIntNUMBERRETURN());
                jsonItemUg.put(NotificationUtils.ITEM_QTY_INIT.getId(), sockInit);
                jsonItemUg.put(NotificationUtils.ITEM_QTY_FINALE.getId(), finalQty);
                items.put(jsonItemUg);

                /*
                 * notificationService .save(new
                 * Notification().canal(Canal.EMAIL).typeNotification(TypeNotification.RETOUR_FOURNISSEUR)
                 * .message(desc).addUser(params.getOperateur()));
                 */
            });
            int montantTTC = amount.intValue();
            Map<String, Object> donnee = new HashMap<>();
            donnee.put(NotificationUtils.ITEMS.getId(), items);
            donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.RETOUR_FOURNISSEUR.getValue());
            donnee.put(NotificationUtils.USER.getId(),
                    params.getOperateur().getStrFIRSTNAME() + " " + params.getOperateur().getStrLASTNAME());
            donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
            donnee.put(NotificationUtils.NUM_BL.getId(), bonLivraison.getStrREFLIVRAISON());
            donnee.put(NotificationUtils.MONTANT_TTC.getId(), NumberUtils.formatIntToString(montantTTC));
            donnee.put(NotificationUtils.DATE_BON.getId(),
                    DateCommonUtils.formatDate(bonLivraison.getDtDATELIVRAISON()));
            createNotification("", TypeNotification.RETOUR_FOURNISSEUR, params.getOperateur(), donnee,
                    fournisseur.getLgRETOURFRSID());

            fournisseur.setStrSTATUT(STATUT_ENABLE);
            fournisseur.setDtUPDATED(new Date());
            fournisseur.setDlAMOUNT((double) montantTTC);
            fournisseur.setStrCOMMENTAIRE(params.getDescription());
            fournisseur.setLgUSERID(params.getOperateur());
            fournisseur.setStrREPONSEFRS(params.getRefTwo());
            emg.merge(fournisseur);
            RetourEtats.tracer(emg, fournisseur.getLgRETOURFRSID(), RetourEtats.VALIDATION, null,
                    params.getOperateur().getLgUSERID());

            json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (rest.service.RefusMetier e) {
            contexte.setRollbackOnly();
            json.put("success", false).put("code", "RESERVE").put("msg",
                    e.getMessage() + " Rien n'est sorti du stock.");
        } catch (Exception e) {
            contexte.setRollbackOnly();
            json.put("success", false).put("msg", "Echec de la validation");
            LOG.log(Level.SEVERE, null, e);
        }

        return json;

    }

    /** Demande 59 : validation d'un retour des manquants, sans sortie de stock. */
    private JSONObject validerSansSortieStock(EntityManager emg, TRetourFournisseur fournisseur,
            List<TRetourFournisseurDetail> details, Params params, JSONObject json) throws JSONException {
        double montant = 0;
        int boites = 0;
        for (TRetourFournisseurDetail d : details) {
            int q = Objects.requireNonNullElse(d.getIntNUMBERRETURN(), 0);
            montant += (double) q * Objects.requireNonNullElse(d.getIntPAF(), 0);
            boites += q;
            d.setStrSTATUT(STATUT_ENABLE);
            d.setDtUPDATED(new Date());
            emg.merge(d);
        }
        fournisseur.setStrSTATUT(STATUT_ENABLE);
        fournisseur.setDtUPDATED(new Date());
        fournisseur.setDlAMOUNT(montant);
        fournisseur.setStrCOMMENTAIRE(
                StringUtils.defaultIfBlank(params.getDescription(), fournisseur.getStrCOMMENTAIRE()));
        fournisseur.setLgUSERID(params.getOperateur());
        fournisseur.setStrREPONSEFRS(params.getRefTwo());
        emg.merge(fournisseur);
        RetourEtats.tracer(emg, fournisseur.getLgRETOURFRSID(), RetourEtats.VALIDATION, "Sans sortie de stock",
                params.getOperateur().getLgUSERID());
        TBonLivraison bl = fournisseur.getLgBONLIVRAISONID();
        logService.updateItem(params.getOperateur(),
                bl == null ? fournisseur.getStrREFRETOURFRS() : bl.getStrREFLIVRAISON(),
                "Retour des manquants " + fournisseur.getStrREFRETOURFRS() + " validé sans sortie de stock : "
                        + details.size() + " ligne(s), " + boites + " boîte(s), par "
                        + params.getOperateur().getStrFIRSTNAME() + " " + params.getOperateur().getStrLASTNAME(),
                TypeLog.RETOUR_FOURNISSEUR, fournisseur);
        return json.put("success", true).put("sansSortieStock", true).put("msg",
                "Retour des manquants validé : rien ne sort du stock");
    }

    private List<TRetourFournisseurDetail> getTRetourFournisseurDetail(String id) {
        try {
            TypedQuery<TRetourFournisseurDetail> query = this.em.createQuery(
                    "SELECT t FROM TRetourFournisseurDetail t WHERE t.strSTATUT NOT LIKE ?1 AND t.lgRETOURFRSID.lgRETOURFRSID LIKE ?2 ",
                    TRetourFournisseurDetail.class).setParameter(1, STATUT_ENABLE).setParameter(2, id);
            return query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }

    }

    @Override
    public TFamilleStock updateStock(TFamille tf, TEmplacement emplacementId, int qty, int ug) {
        TFamilleStock stock = findStock(tf.getLgFAMILLEID(), emplacementId);
        stock.setIntNUMBERAVAILABLE(stock.getIntNUMBERAVAILABLE() + qty);
        stock.setIntNUMBER(stock.getIntNUMBERAVAILABLE());
        stock.setIntUG((stock.getIntUG() != null ? (stock.getIntUG() + ug) : ug));
        stock.setDtUPDATED(new Date());
        em.merge(stock);
        return stock;
    }

    @Override
    public int updateStockReturnInitStock(TFamille tf, TEmplacement emplacementId, int qty, int ug) {
        TFamilleStock stock = findStock(tf.getLgFAMILLEID(), emplacementId);
        int stockInit = stock.getIntNUMBERAVAILABLE();
        stock.setIntNUMBERAVAILABLE(stock.getIntNUMBERAVAILABLE() + qty);
        stock.setIntNUMBER(stock.getIntNUMBERAVAILABLE());
        stock.setIntUG((stock.getIntUG() != null ? (stock.getIntUG() + ug) : ug));
        stock.setDtUPDATED(new Date());
        this.getEmg().merge(stock);
        return stockInit;
    }

    @Override
    public JSONObject loadetourFournisseur(String dtStart, String dtEnd, int start, int limit, String fourId,
            String query, boolean cunRemove, String filtre) throws JSONException {
        return loadetourFournisseur(dtStart, dtEnd, start, limit, fourId, query, cunRemove, filtre, null);
    }

    @Override
    public JSONObject loadetourFournisseur(String dtStart, String dtEnd, int start, int limit, String fourId,
            String query, boolean cunRemove, String filtre, String userId) throws JSONException {
        List<RetourFournisseurDTO> data = loadretoursFournisseur(dtStart, dtEnd, start, limit, fourId, query, cunRemove,
                filtre, userId);
        return new JSONObject().put("total", data.size()).put("results", new JSONArray(data));
    }

    @Override
    public List<RetourFournisseurDTO> loadretoursFournisseur(String dtStart, String dtEnd, int start, int limit,
            String fourId, String query, boolean cunRemove, String filtre) {
        return loadretoursFournisseur(dtStart, dtEnd, start, limit, fourId, query, cunRemove, filtre, null);
    }

    @Override
    public JSONObject loadetourFournisseur(String dtStart, String dtEnd, int start, int limit, String fourId,
            String query, boolean cunRemove, String filtre, String userId, String etat) throws JSONException {
        List<RetourFournisseurDTO> data = loadretoursFournisseur(dtStart, dtEnd, start, limit, fourId, query, cunRemove,
                filtre, userId, etat);
        return new JSONObject().put("total", data.size()).put("results", new JSONArray(data));
    }

    private List<RetourFournisseurDTO> loadretoursFournisseur(String dtStart, String dtEnd, int start, int limit,
            String fourId, String query, boolean cunRemove, String filtre, String userId) {
        return loadretoursFournisseur(dtStart, dtEnd, start, limit, fourId, query, cunRemove, filtre, userId, null);
    }

    /**
     * Transmission du 07/11 : filtre par etat, commun a la liste et a l'export Excel (partie 2 de la demande 59).
     * ATTENTE et REFUSE : quelle que soit la date ; VALIDE et ABANDONNE : sur la periode ; vide ou TOUS : les retours
     * valides ou abandonnes de la periode, plus tous les retours en attente ou refuses.
     */
    private static Predicate predicatEtat(CriteriaBuilder cb, Root<TRetourFournisseur> root, Predicate btw,
            String etat) {
        javax.persistence.criteria.Path<String> statut = root.get(TRetourFournisseur_.strSTATUT);
        switch (StringUtils.upperCase(StringUtils.trimToEmpty(etat))) {
        case "ATTENTE":
            return cb.equal(statut, RETOUR_EN_ATTENTE);
        case "REFUSE":
            return cb.equal(statut, RetourEtats.REFUSE);
        case "VALIDE":
            return cb.and(cb.equal(statut, STATUT_ENABLE), btw);
        case "ABANDONNE":
            return cb.and(cb.equal(statut, RetourEtats.ABANDONNE), btw);
        case "ANNULE":
            /* plan du 08/12, point 10 : retours valides puis annules (stock rendu), sur la periode */
            return cb.and(cb.equal(statut, RetourEtats.ANNULE), btw);
        default:
            return cb.or(cb.and(statut.in(STATUT_ENABLE, RetourEtats.ABANDONNE, RetourEtats.ANNULE), btw),
                    statut.in(RETOUR_EN_ATTENTE, RetourEtats.REFUSE));
        }
    }

    /** Filtre « avec / sans reponse » d'une ligne de retour (inchange, sorti pour servir deux sous-requetes). */
    private static List<Predicate> filtreReponses(CriteriaBuilder cb, Root<TRetourFournisseurDetail> pr,
            String filtre) {
        List<Predicate> l = new ArrayList<>();
        if (StringUtils.isNotEmpty(filtre)) {
            switch (filtre) {
            case NOT:
                l.add(cb.equal(pr.get(TRetourFournisseurDetail_.intNUMBERANSWER), 0));
                break;
            case WITH:
                l.add(cb.greaterThan(pr.get(TRetourFournisseurDetail_.intNUMBERANSWER), 0));
                break;
            default:
                break;
            }
        }
        return l;
    }

    /**
     * Transmission du 07/11 : filtre par etat de la liste des retours (ATTENTE, REFUSE, VALIDE, ABANDONNE ; vide ou
     * TOUS = tous). Les retours en attente et refuses restent visibles quelle que soit leur date ; les retours valides
     * et abandonnes suivent la periode.
     */
    private List<RetourFournisseurDTO> loadretoursFournisseur(String dtStart, String dtEnd, int start, int limit,
            String fourId, String query, boolean cunRemove, String filtre, String userId, String etat) {
        try {
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<TRetourFournisseur> cq = cb.createQuery(TRetourFournisseur.class);
            Root<TRetourFournisseur> root = cq.from(TRetourFournisseur.class);
            cq.select(root).distinct(true);
            /*
             * retours du 13/10 (point 1) : la liste montre aussi les retours EN ATTENTE de validation, quelle que soit
             * leur date (ils restent visibles tant qu'ils ne sont pas valides).
             */
            Predicate btw = cb.between(cb.function("DATE", Date.class, root.get(TRetourFournisseur_.dtUPDATED)),
                    java.sql.Date.valueOf(dtStart), java.sql.Date.valueOf(dtEnd));
            predicates.add(predicatEtat(cb, root, btw, etat));
            if (StringUtils.isNotBlank(userId)) {
                predicates.add(cb.equal(root.get(TRetourFournisseur_.lgUSERID).get(TUser_.lgUSERID), userId));
            }
            if (!StringUtils.isEmpty(fourId)) {
                predicates.add(
                        cb.equal(root.get(TRetourFournisseur_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID), fourId));
            }
            if (StringUtils.isNotEmpty(query) || (StringUtils.isNotEmpty(filtre) && !filtre.equals(ALL))) {
                /*
                 * plan du 09/11, point 4 : recherche « contient » (et non plus « commence par ») sur le CIP, le nom et
                 * l'EAN des produits du retour ; un retour se trouve aussi par son n° de BL ou sa reference.
                 */
                String motif = StringUtils.isNotEmpty(query) ? CommandeServiceImpl.motifContient(query.trim()) : null;
                Subquery<TRetourFournisseur> sub = cq.subquery(TRetourFournisseur.class);
                Root<TRetourFournisseurDetail> pr = sub.from(TRetourFournisseurDetail.class);
                List<Predicate> subpr = new ArrayList<>(filtreReponses(cb, pr, filtre));
                if (motif != null) {
                    subpr.add(cb.or(cb.like(pr.get(TRetourFournisseurDetail_.lgFAMILLEID).get(TFamille_.intCIP), motif),
                            cb.like(pr.get(TRetourFournisseurDetail_.lgFAMILLEID).get(TFamille_.strNAME), motif),
                            cb.like(pr.get(TRetourFournisseurDetail_.lgFAMILLEID).get(TFamille_.intEAN13), motif)));
                }
                sub.select(pr.get(TRetourFournisseurDetail_.lgRETOURFRSID))
                        .where(cb.and(subpr.toArray(Predicate[]::new)));
                Predicate condition = cb.in(root).value(sub);
                if (motif != null) {
                    Join<TRetourFournisseur, TBonLivraison> bl = root.join(TRetourFournisseur_.lgBONLIVRAISONID,
                            JoinType.LEFT);
                    Predicate parPiece = cb.or(cb.like(bl.get(TBonLivraison_.strREFLIVRAISON), motif),
                            cb.like(root.get(TRetourFournisseur_.strREFRETOURFRS), motif));
                    List<Predicate> filtreSeul = new ArrayList<>();
                    Subquery<TRetourFournisseur> sub2 = cq.subquery(TRetourFournisseur.class);
                    Root<TRetourFournisseurDetail> pr2 = sub2.from(TRetourFournisseurDetail.class);
                    filtreSeul.addAll(filtreReponses(cb, pr2, filtre));
                    if (!filtreSeul.isEmpty()) {
                        sub2.select(pr2.get(TRetourFournisseurDetail_.lgRETOURFRSID))
                                .where(cb.and(filtreSeul.toArray(Predicate[]::new)));
                        parPiece = cb.and(parPiece, cb.in(root).value(sub2));
                    }
                    condition = cb.or(condition, parPiece);
                }
                predicates.add(condition);
            }
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TRetourFournisseur> q = getEmg().createQuery(cq);
            return q.getResultList().stream()
                    .map(x -> new RetourFournisseurDTO(x, x.getTRetourFournisseurDetailCollection().stream()
                            .map(RetourDetailsDTO::new).collect(Collectors.toList()), cunRemove))
                    .collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public List<RetourDetailsDTO> loadretoursFournisseur(String dtStart, String dtEnd, String fourId, String query,
            String filtre) {
        return loadretoursFournisseur(dtStart, dtEnd, fourId, query, filtre, null);
    }

    @Override
    public List<RetourDetailsDTO> loadretoursFournisseur(String dtStart, String dtEnd, String fourId, String query,
            String filtre, String userId) {
        return loadretoursFournisseur(dtStart, dtEnd, fourId, query, filtre, userId, null);
    }

    /**
     * Partie 2 de la demande 59 : etat null = retours valides de la periode (comportement d'origine, impression PDF) ;
     * sinon, le meme filtre d'etat que la liste (l'export Excel suit la liste affichee).
     */
    @Override
    public List<RetourDetailsDTO> loadretoursFournisseur(String dtStart, String dtEnd, String fourId, String query,
            String filtre, String userId, String etat) {
        try {
            List<Predicate> predicates = new ArrayList<>();
            CriteriaBuilder cb = getEmg().getCriteriaBuilder();
            CriteriaQuery<TRetourFournisseur> cq = cb.createQuery(TRetourFournisseur.class);
            Root<TRetourFournisseur> root = cq.from(TRetourFournisseur.class);

            cq.select(root).distinct(true);
            Predicate btw = cb.between(cb.function("DATE", Date.class, root.get(TRetourFournisseur_.dtUPDATED)),
                    java.sql.Date.valueOf(dtStart), java.sql.Date.valueOf(dtEnd));
            if (etat == null) {
                predicates.add(cb.equal(root.get(TRetourFournisseur_.strSTATUT), STATUT_ENABLE));
                predicates.add(btw);
            } else {
                predicates.add(predicatEtat(cb, root, btw, etat));
            }
            if (StringUtils.isNotBlank(userId)) {
                predicates.add(cb.equal(root.get(TRetourFournisseur_.lgUSERID).get(TUser_.lgUSERID), userId));
            }
            if (!StringUtils.isEmpty(fourId)) {
                predicates.add(
                        cb.equal(root.get(TRetourFournisseur_.lgGROSSISTEID).get(TGrossiste_.lgGROSSISTEID), fourId));
            }
            if (!StringUtils.isEmpty(query) || (StringUtils.isNotEmpty(filtre) && !filtre.equals(ALL))) {
                List<Predicate> subpr = new ArrayList<>();
                Subquery<TRetourFournisseur> sub = cq.subquery(TRetourFournisseur.class);
                Root<TRetourFournisseurDetail> pr = sub.from(TRetourFournisseurDetail.class);
                if (StringUtils.isNotEmpty(query)) {
                    subpr.add(cb.or(
                            cb.like(pr.get(TRetourFournisseurDetail_.lgFAMILLEID).get(TFamille_.intCIP), query + "%"),
                            cb.like(pr.get(TRetourFournisseurDetail_.lgFAMILLEID).get(TFamille_.strNAME), query + "%"),
                            cb.like(pr.get(TRetourFournisseurDetail_.lgFAMILLEID).get(TFamille_.intEAN13),
                                    query + "%")));
                }
                if (StringUtils.isNotEmpty(filtre)) {
                    switch (filtre) {
                    case NOT:
                        subpr.add(cb.equal(pr.get(TRetourFournisseurDetail_.intNUMBERANSWER), 0));
                        break;
                    case WITH:
                        subpr.add(cb.greaterThan(pr.get(TRetourFournisseurDetail_.intNUMBERANSWER), 0));
                        break;
                    default:
                        break;
                    }
                }

                sub.select(pr.get(TRetourFournisseurDetail_.lgRETOURFRSID))
                        .where(cb.and(subpr.toArray(Predicate[]::new)));
                predicates.add(cb.in(root).value(sub));
            }
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            TypedQuery<TRetourFournisseur> q = getEmg().createQuery(cq);
            if (StringUtils.isNotEmpty(filtre)) {
                switch (filtre) {
                case NOT:
                    return q.getResultList().stream().flatMap(e -> e.getTRetourFournisseurDetailCollection().stream())
                            .filter((t) -> {
                                return t.getIntNUMBERANSWER() == 0;
                            }).map(RetourDetailsDTO::new).collect(Collectors.toList());

                case WITH:
                    return q.getResultList().stream().flatMap(e -> e.getTRetourFournisseurDetailCollection().stream())
                            .filter((t) -> {
                                return t.getIntNUMBERANSWER() > 0;
                            }).map(RetourDetailsDTO::new).collect(Collectors.toList());

                default:
                    return q.getResultList().stream().flatMap(e -> e.getTRetourFournisseurDetailCollection().stream())
                            .map(RetourDetailsDTO::new).collect(Collectors.toList());

                }
            }
            return q.getResultList().stream().flatMap(e -> e.getTRetourFournisseurDetailCollection().stream())
                    .map(RetourDetailsDTO::new).collect(Collectors.toList());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Collections.emptyList();
        }
    }

    @Override
    public JSONObject validerRetourDepot(String retourId, TUser user) throws JSONException {
        try {
            TRetourdepot OTRetourdepot = this.getEmg().find(TRetourdepot.class, retourId,
                    LockModeType.PESSIMISTIC_WRITE);
            /* une seconde confirmation (reponse perdue, double clic, deux postes) rejouait tout le stock */
            if (!Boolean.TRUE.equals(OTRetourdepot.getBoolPending())) {
                return new JSONObject().put("success", false).put("code", "ETAT").put("msg",
                        "Ce retour est déjà confirmé : le stock n'a pas été modifié une seconde fois.");
            }
            TRetourdepot ORetourdepotOfficine = createRetourdepot(user, OTRetourdepot.getStrNAME(),
                    user.getLgEMPLACEMENTID(), OTRetourdepot.getStrDESCRIPTION(),
                    OTRetourdepot.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            createTretourDetails(OTRetourdepot, ORetourdepotOfficine, user);
            return new JSONObject().put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            contexte.setRollbackOnly();
            return new JSONObject().put("success", false);
        }
    }

    public TRetourdepot createRetourdepot(TUser user, String libelle, TEmplacement oEmplacement, String description,
            String strPKEY) throws Exception {
        TRetourdepot oRetourdepot = new TRetourdepot();
        oRetourdepot.setStrNAME(StringUtils.isEmpty(libelle) ? DateConverter.getShortId(8) : libelle);
        oRetourdepot.setLgRETOURDEPOTID(UUID.randomUUID().toString());
        oRetourdepot.setStrDESCRIPTION(description);
        oRetourdepot.setLgUSERID(user);
        oRetourdepot.setLgEMPLACEMENTID(oEmplacement);
        oRetourdepot.setPkey(strPKEY);
        oRetourdepot.setBoolPending(oEmplacement.getBoolSAMELOCATION());
        oRetourdepot.setStrSTATUT(STATUT_IS_CLOSED);
        oRetourdepot.setDtCREATED(new Date());
        oRetourdepot.setDtUPDATED(new Date());
        oRetourdepot.setBoolFLAG(false);
        oRetourdepot.setBoolPending(false);
        return oRetourdepot;
    }

    private List<TRetourdepotdetail> getRetourdepotdetailsByRetourdepot(String lgretourDepot) {
        return this.getEmg()
                .createQuery("SELECT OBJECT(o) FROM TRetourdepotdetail o WHERE o.lgRETOURDEPOTID.lgRETOURDEPOTID=?1 ")
                .setParameter(1, lgretourDepot).getResultList();
    }

    private void createTretourDetails(TRetourdepot retourdepot, TRetourdepot officine, TUser user) throws Exception {
        int total = 0;
        List<TRetourdepotdetail> data = getRetourdepotdetailsByRetourdepot(retourdepot.getLgRETOURDEPOTID());
        Collection<TRetourdepotdetail> collection = new ArrayList<>(data.size());
        for (TRetourdepotdetail ODRetourdepot : data) {
            TFamille f = ODRetourdepot.getLgFAMILLEID();
            TFamilleStock of = this.findStock(f.getLgFAMILLEID(), officine.getLgEMPLACEMENTID());
            int ofStockInit = of.getIntNUMBERAVAILABLE();
            int ofFinale = ofStockInit + ODRetourdepot.getIntNUMBERRETURN();
            of.setIntNUMBERAVAILABLE(ofFinale);
            of.setIntNUMBER(ofFinale);
            this.getEmg().merge(of);
            TFamilleStock depot = this.findStock(f.getLgFAMILLEID(), retourdepot.getLgEMPLACEMENTID());
            int deStockInit = depot.getIntNUMBERAVAILABLE();
            int deFinale = deStockInit - ODRetourdepot.getIntNUMBERRETURN();
            depot.setIntNUMBERAVAILABLE(deFinale);
            depot.setIntNUMBER(deFinale);
            this.getEmg().merge(depot);
            TRetourdepotdetail retourdepotdetail = new TRetourdepotdetail(UUID.randomUUID().toString());
            retourdepotdetail.setDtCREATED(new Date());
            retourdepotdetail.setIntNUMBERRETURN(ODRetourdepot.getIntNUMBERRETURN());
            retourdepotdetail.setIntPRICE(ODRetourdepot.getIntPRICE());
            retourdepotdetail.setIntPRICEDETAIL(ODRetourdepot.getIntPRICEDETAIL());
            retourdepotdetail.setIntSTOCK(ODRetourdepot.getIntSTOCK());
            retourdepotdetail.setLgRETOURDEPOTID(officine);
            retourdepotdetail.setLgFAMILLEID(f);
            retourdepotdetail.setStrSTATUT(STATUT_IS_CLOSED);
            retourdepotdetail.setDtUPDATED(new Date());
            total += retourdepotdetail.getIntPRICE();
            collection.add(retourdepotdetail);
            mouvementProduitService.saveMvtProduit(0, f.getIntPAF(), retourdepotdetail.getLgRETOURDEPOTDETAILID(),
                    TMVTP_RETOUR_DEPOT, f, user, officine.getLgEMPLACEMENTID(), ODRetourdepot.getIntNUMBERRETURN(),
                    ofStockInit, ofFinale, 0);

            mouvementProduitService.saveMvtProduit(0, f.getIntPAF(), ODRetourdepot.getLgRETOURDEPOTDETAILID(),
                    RETOUR_FOURNISSEUR, f, user, retourdepot.getLgEMPLACEMENTID(), ODRetourdepot.getIntNUMBERRETURN(),
                    deStockInit, deFinale, 0);

        }
        retourdepot.setDblAMOUNT(total);
        officine.setDblAMOUNT(total);
        retourdepot.setBoolPending(false);
        retourdepot.setDtUPDATED(new Date());
        retourdepot.setStrSTATUT(STATUT_IS_CLOSED);
        officine.setTRetourdepotdetailCollection(collection);
        getEmg().persist(officine);
        getEmg().merge(retourdepot);
    }

    /**
     * Plan du 14/12, point 2 : filtre Type des ajustements, commun a la liste, a son total et au PDF. MAJ_RAPIDE : les
     * ajustements d'une mise en place de la reserve ; AJUSTEMENT : les autres (valeur absente comprise) ; vide : tous.
     */
    private static void filtreTypeAjustement(CriteriaBuilder cb, Join<?, TAjustement> st, SalesStatsParams params,
            List<Predicate> predicates) {
        if (dal.TAjustement.TYPE_MAJ_RAPIDE.equals(params.getTypeAjustement())) {
            predicates.add(cb.equal(st.get("strTYPE"), dal.TAjustement.TYPE_MAJ_RAPIDE));
        } else if (dal.TAjustement.TYPE_AJUSTEMENT.equals(params.getTypeAjustement())) {
            predicates.add(cb.or(cb.notEqual(st.get("strTYPE"), dal.TAjustement.TYPE_MAJ_RAPIDE),
                    cb.isNull(st.get("strTYPE"))));
        }
    }

    @Override
    public List<AjustementDetailDTO> getAllAjustementDetailDTOs(SalesStatsParams params) {
        List<Predicate> predicates = new ArrayList<>();
        CriteriaBuilder cb = getEmg().getCriteriaBuilder();
        CriteriaQuery<TAjustementDetail> cq = cb.createQuery(TAjustementDetail.class);
        Root<TAjustementDetail> root = cq.from(TAjustementDetail.class);
        Join<TAjustementDetail, TAjustement> st = root.join("lgAJUSTEMENTID", JoinType.INNER);
        cq.select(root).orderBy(cb.asc(st.get(TAjustement_.dtUPDATED)));
        Predicate btw = cb.between(cb.function("DATE", Date.class, st.get(TAjustement_.dtUPDATED)),
                java.sql.Date.valueOf(params.getDtStart()), java.sql.Date.valueOf(params.getDtEnd()));
        predicates.add(btw);
        predicates.add(cb.equal(st.get(TAjustement_.strSTATUT), STATUT_ENABLE));
        if (StringUtils.isNotEmpty(params.getTypeFiltre())) {
            predicates.add(cb.equal(root.get(TAjustementDetail_.typeAjustement).get(MotifAjustement_.id),
                    Integer.valueOf(params.getTypeFiltre())));
        }
        /* plan du 14/12, point 2, contre-verification Codex : le PDF suit le filtre Type de l'ecran */
        filtreTypeAjustement(cb, st, params, predicates);
        if (params.getQuery() != null && !"".equals(params.getQuery())) {
            Predicate predicate = cb.or(
                    cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intCIP), params.getQuery() + "%"),
                    cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.strNAME), params.getQuery() + "%"),
                    cb.like(root.get(TAjustementDetail_.lgFAMILLEID).get(TFamille_.intEAN13), params.getQuery() + "%"));
            predicates.add(predicate);
        }
        if (!params.isShowAll()) {
            predicates.add(cb.and(
                    cb.equal(st.get(TAjustement_.lgUSERID).get(TUser_.lgUSERID), params.getUserId().getLgUSERID())));
        }
        cq.where(predicates.toArray(Predicate[]::new));
        TypedQuery<TAjustementDetail> q = getEmg().createQuery(cq);

        return q.getResultList().stream().map(AjustementDetailDTO::new).collect(Collectors.toList());

    }

    @Override
    public void validerFullBlRetourFournisseur(TRetourFournisseur retourFournisseur) {
        JSONArray items = new JSONArray();
        EntityManager emg = this.getEmg();
        List<TRetourFournisseurDetail> details = new ArrayList<>(
                retourFournisseur.getTRetourFournisseurDetailCollection());
        DoubleAdder amount = new DoubleAdder();
        TUser user = retourFournisseur.getLgUSERID();
        final TEmplacement empl = user.getLgEMPLACEMENTID();
        final String emplecementId = empl.getLgEMPLACEMENTID();
        TBonLivraison bonLivraison = retourFournisseur.getLgBONLIVRAISONID();
        details.forEach(d -> {
            TFamille tf = d.getLgFAMILLEID();
            TFamilleStock stock = findStockByProduitId(tf.getLgFAMILLEID(), emplecementId);
            int sockInit = stock.getIntNUMBERAVAILABLE();
            int finalQty = sockInit - d.getIntNUMBERRETURN();
            amount.add(d.getIntNUMBERRETURN() * d.getIntPAF());
            d.setStrSTATUT(STATUT_ENABLE);
            stock.setIntNUMBERAVAILABLE(finalQty);
            stock.setIntNUMBER(stock.getIntNUMBERAVAILABLE());
            stock.setDtUPDATED(new Date());
            emg.merge(stock);
            emg.persist(d);
            mouvementProduitService.saveMvtProduit(0, d.getIntPAF(), d.getLgRETOURFRSDETAIL(), RETOUR_FOURNISSEUR, tf,
                    user, empl, d.getIntNUMBERRETURN(), sockInit, finalQty, 0);

            suggestionService.makeSuggestionAuto(stock, tf);
            String desc = "Retour fournisseur du  produit " + tf.getIntCIP() + " " + tf.getStrNAME() + "Numéro BL =  "
                    + bonLivraison.getStrREFLIVRAISON() + " stock initial= " + sockInit + " qté retournée= "
                    + d.getIntNUMBERRETURN() + " qté après retour = " + finalQty + " . Retour effectué par "
                    + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME();
            logService.updateItem(user, tf.getIntCIP(), desc, TypeLog.RETOUR_FOURNISSEUR, tf);
            /*
             * notificationService.save(new Notification().canal(Canal.SMS)
             * .typeNotification(TypeNotification.RETOUR_FOURNISSEUR).message(desc).addUser(user));
             */
            JSONObject jsonItemUg = new JSONObject();
            jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), tf.getIntCIP());
            jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), tf.getStrNAME());
            jsonItemUg.put(NotificationUtils.ITEM_QTY.getId(), d.getIntNUMBERRETURN());
            jsonItemUg.put(NotificationUtils.ITEM_QTY_INIT.getId(), sockInit);
            jsonItemUg.put(NotificationUtils.ITEM_QTY_FINALE.getId(), finalQty);
            items.put(jsonItemUg);

        });
        int montantTTC = amount.intValue();
        Map<String, Object> donnee = new HashMap<>();
        donnee.put(NotificationUtils.ITEMS.getId(), items);
        donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.RETOUR_FOURNISSEUR.getValue());
        donnee.put(NotificationUtils.USER.getId(), user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
        donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
        donnee.put(NotificationUtils.NUM_BL.getId(), bonLivraison.getStrREFLIVRAISON());
        donnee.put(NotificationUtils.MONTANT_TTC.getId(), NumberUtils.formatIntToString(montantTTC));
        donnee.put(NotificationUtils.DATE_BON.getId(), DateCommonUtils.formatDate(bonLivraison.getDtDATELIVRAISON()));
        createNotification("", TypeNotification.RETOUR_FOURNISSEUR, user, donnee, retourFournisseur.getLgRETOURFRSID());
        retourFournisseur.setDlAMOUNT((double) montantTTC);

        emg.persist(retourFournisseur);

    }

    @Override
    public void validerFullBlRetourFournisseur(TRetourFournisseur retourFournisseur, TMotifRetour motifRetour,
            List<TBonLivraisonDetail> bonLivraisonDetails) {
        JSONArray items = new JSONArray();
        EntityManager emg = this.getEmg();
        TBonLivraison bonLivraison = retourFournisseur.getLgBONLIVRAISONID();
        Set<TRetourFournisseurDetail> retourFournisseurDetails = new HashSet<>();
        DoubleAdder amount = new DoubleAdder();
        TUser user = retourFournisseur.getLgUSERID();
        final TEmplacement empl = user.getLgEMPLACEMENTID();
        final String emplecementId = empl.getLgEMPLACEMENTID();
        /* livre non facture (25/12) : le grossiste ne doit rien sur les boites qu'il n'a pas facturees */
        Map<String, Integer> nonFacturees = rest.service.impl.achats.LivreNonFactureService.entrees(emg,
                bonLivraison.getLgBONLIVRAISONID());
        for (TBonLivraisonDetail bonLivraisonDetail : bonLivraisonDetails) {
            bonLivraisonDetail.setIntQTERETURN(bonLivraisonDetail.getIntQTERECUE());
            TFamille tf = bonLivraisonDetail.getLgFAMILLEID();
            TFamilleStock stock = findStockByProduitId(tf.getLgFAMILLEID(), emplecementId);
            int sockInit = stock.getIntNUMBERAVAILABLE();
            int finalQty = sockInit - bonLivraisonDetail.getIntQTERECUE();
            amount.add((bonLivraisonDetail.getIntQTERECUE()
                    - nonFacturees.getOrDefault(bonLivraisonDetail.getLgBONLIVRAISONDETAIL(), 0))
                    * bonLivraisonDetail.getIntPAF());
            stock.setIntNUMBERAVAILABLE(finalQty);
            stock.setIntNUMBER(stock.getIntNUMBERAVAILABLE());
            /* 30/12 : les UG du BL ressortent aussi (celles deja vendues ne comptent plus dans le stock UG) */
            if (stock.getIntUG() != null && bonLivraisonDetail.getIntQTEUG() != null) {
                stock.setIntUG(Math.max(0, stock.getIntUG() - Math.max(0, bonLivraisonDetail.getIntQTEUG())));
            }
            stock.setDtUPDATED(new Date());
            TRetourFournisseurDetail retourFournisseurDetail = createRetourDetail(bonLivraisonDetail, sockInit,
                    motifRetour, retourFournisseur);
            retourFournisseurDetails.add(retourFournisseurDetail);
            emg.merge(stock);
            mouvementProduitService.saveMvtProduit(0, retourFournisseurDetail.getIntPAF(),
                    retourFournisseurDetail.getLgRETOURFRSDETAIL(), RETOUR_FOURNISSEUR, tf, user, empl,
                    retourFournisseurDetail.getIntNUMBERRETURN(), sockInit, finalQty, 0);

            suggestionService.makeSuggestionAuto(stock, tf);
            String desc = "Retour fournisseur du  produit " + tf.getIntCIP() + " " + tf.getStrNAME() + "Numéro BL =  "
                    + bonLivraison.getStrREFLIVRAISON() + " stock initial= " + sockInit + " qté retournée= "
                    + retourFournisseurDetail.getIntNUMBERRETURN() + " qté après retour = " + finalQty
                    + " . Retour effectué par " + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME();
            logService.updateItem(user, tf.getIntCIP(), desc, TypeLog.RETOUR_FOURNISSEUR, tf);
            /*
             * notificationService.save(new Notification().canal(Canal.SMS)
             * .typeNotification(TypeNotification.RETOUR_FOURNISSEUR).message(desc).addUser(user));
             */
            this.getEmg().merge(bonLivraisonDetail);

            JSONObject jsonItemUg = new JSONObject();
            jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), tf.getIntCIP());
            jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), tf.getStrNAME());
            jsonItemUg.put(NotificationUtils.ITEM_QTY.getId(), retourFournisseurDetail.getIntNUMBERRETURN());
            jsonItemUg.put(NotificationUtils.ITEM_QTY_INIT.getId(), sockInit);
            jsonItemUg.put(NotificationUtils.ITEM_QTY_FINALE.getId(), finalQty);
            items.put(jsonItemUg);
        }
        int montantTTC = amount.intValue();
        Map<String, Object> donnee = new HashMap<>();
        donnee.put(NotificationUtils.ITEMS.getId(), items);
        donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.RETOUR_FOURNISSEUR.getValue());
        donnee.put(NotificationUtils.USER.getId(), user.getStrFIRSTNAME() + " " + user.getStrLASTNAME());
        donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
        donnee.put(NotificationUtils.MONTANT_TVA.getId(), NumberUtils.formatIntToString(bonLivraison.getIntTVA()));
        donnee.put(NotificationUtils.NUM_BL.getId(), bonLivraison.getStrREFLIVRAISON());
        donnee.put(NotificationUtils.MONTANT_TTC.getId(), NumberUtils.formatIntToString(montantTTC));
        donnee.put(NotificationUtils.DATE_BON.getId(), DateCommonUtils.formatDate(bonLivraison.getDtDATELIVRAISON()));
        createNotification("", TypeNotification.RETOUR_FOURNISSEUR, user, donnee, retourFournisseur.getLgRETOURFRSID());
        retourFournisseur.setDlAMOUNT((double) montantTTC);

        emg.persist(retourFournisseur);
        retourFournisseurDetails.forEach(this.getEmg()::persist);
    }

    private TRetourFournisseurDetail createRetourDetail(TBonLivraisonDetail bonLivraisonDetail, int sockInit,
            TMotifRetour motifRetour, TRetourFournisseur retourFournisseur) {
        TFamille famille = bonLivraisonDetail.getLgFAMILLEID();
        TRetourFournisseurDetail oTRetourFournisseurDetail = new TRetourFournisseurDetail(UUID.randomUUID().toString());
        oTRetourFournisseurDetail.setLgRETOURFRSID(retourFournisseur);
        oTRetourFournisseurDetail.setIntNUMBERRETURN(bonLivraisonDetail.getIntQTERECUE());
        oTRetourFournisseurDetail.setIntNUMBERANSWER(oTRetourFournisseurDetail.getIntNUMBERRETURN());
        oTRetourFournisseurDetail.setIntPAF(bonLivraisonDetail.getIntPAF());
        oTRetourFournisseurDetail.setBonLivraisonDetail(bonLivraisonDetail);
        oTRetourFournisseurDetail.setDtCREATED(retourFournisseur.getDtCREATED());
        oTRetourFournisseurDetail.setDtUPDATED(oTRetourFournisseurDetail.getDtCREATED());
        oTRetourFournisseurDetail.setStrSTATUT(STATUT_IS_PROGRESS);
        oTRetourFournisseurDetail.setLgFAMILLEID(famille);
        oTRetourFournisseurDetail.setIntSTOCK(sockInit);
        oTRetourFournisseurDetail.setLgMOTIFRETOUR(motifRetour);
        return oTRetourFournisseurDetail;

    }

    private void deconditionner(TUser tu, TFamilleStock ofamilleStockParent, TFamilleStock familleStockChild,
            Integer qteVendue) {
        TFamille tFamilleParent = ofamilleStockParent.getLgFAMILLEID();
        TFamille tFamilleChild = familleStockChild.getLgFAMILLEID();
        Integer qtyDetail = tFamilleParent.getIntNUMBERDETAIL();
        // stockInitDetail ne doit jamais etre mute : il est historise tel quel dans h_mvt_produit
        final Integer stockInitDetail = familleStockChild.getIntNUMBERAVAILABLE();
        Integer stockInit = ofamilleStockParent.getIntNUMBERAVAILABLE();
        Integer stockVirtuel = stockInitDetail + (stockInit * qtyDetail);
        int compare = stockVirtuel.compareTo(qteVendue);
        if (compare >= 0) {
            Integer numberToDecondition = util.DeconditionnementCalcul.boitesNecessaires(stockInitDetail, qteVendue,
                    qtyDetail);
            int qteDecon = numberToDecondition * qtyDetail;
            ofamilleStockParent
                    .setIntNUMBERAVAILABLE(ofamilleStockParent.getIntNUMBERAVAILABLE() - numberToDecondition);
            ofamilleStockParent.setIntNUMBER(ofamilleStockParent.getIntNUMBERAVAILABLE());
            ofamilleStockParent.setDtUPDATED(new Date());

            familleStockChild.setIntNUMBERAVAILABLE(familleStockChild.getIntNUMBERAVAILABLE() + qteDecon);
            familleStockChild.setIntNUMBER(familleStockChild.getIntNUMBERAVAILABLE());
            familleStockChild.setDtUPDATED(new Date());
            getEmg().merge(ofamilleStockParent);
            TDeconditionnement parent = createDecondtionne(tFamilleParent, numberToDecondition, tu);
            TDeconditionnement child = createDecondtionne(tFamilleChild, qteDecon, tu);

            mouvementProduitService.saveMvtProduit(child.getLgDECONDITIONNEMENTID(), DECONDTIONNEMENT_POSITIF,
                    tFamilleChild, tu, ofamilleStockParent.getLgEMPLACEMENTID(), qteDecon, stockInitDetail,
                    stockInitDetail + qteDecon, 0);
            mouvementProduitService.saveMvtProduit(parent.getLgDECONDITIONNEMENTID(), DECONDTIONNEMENT_NEGATIF,
                    tFamilleParent, tu, ofamilleStockParent.getLgEMPLACEMENTID(), numberToDecondition, stockInit,
                    stockInit - numberToDecondition, 0);
            String desc = "Déconditionnement du produit [ " + tFamilleParent.getIntCIP() + " ] de "
                    + tFamilleParent.getIntPRICE() + " stock initial " + stockInit + " quantité déconditionnée "
                    + numberToDecondition + " stock finale " + (stockInit - numberToDecondition)
                    + " stock détail initial  " + stockInitDetail + " stock détail final = "
                    + (stockInitDetail + (numberToDecondition * qtyDetail)) + " . Opérateur : " + tu.getStrFIRSTNAME()
                    + " " + tu.getStrLASTNAME();
            logService.updateItem(tu, tFamilleParent.getIntCIP(), desc, TypeLog.DECONDITIONNEMENT, tFamilleParent);

            JSONArray items = new JSONArray();
            JSONObject jsonItemUg = new JSONObject();
            jsonItemUg.put(NotificationUtils.ITEM_KEY.getId(), tFamilleParent.getIntCIP());
            jsonItemUg.put(NotificationUtils.ITEM_DESC.getId(), tFamilleParent.getStrNAME());
            jsonItemUg.put(NotificationUtils.ITEM_QTY.getId(), numberToDecondition);
            jsonItemUg.put(NotificationUtils.ITEM_QTY_INIT.getId(), stockInit);
            jsonItemUg.put(NotificationUtils.ITEM_QTY_FINALE.getId(), stockInit - numberToDecondition);

            JSONObject detail = new JSONObject();
            detail.put(NotificationUtils.ITEM_KEY.getId(), tFamilleChild.getIntCIP());
            detail.put(NotificationUtils.ITEM_DESC.getId(), tFamilleChild.getStrNAME());
            detail.put(NotificationUtils.ITEM_QTY.getId(), (numberToDecondition * qtyDetail));
            detail.put(NotificationUtils.ITEM_QTY_INIT.getId(), stockInitDetail);
            detail.put(NotificationUtils.ITEM_QTY_FINALE.getId(), stockInitDetail + (numberToDecondition * qtyDetail));
            jsonItemUg.put(NotificationUtils.ITEMS.getId(), new JSONArray().put(detail));
            items.put(jsonItemUg);

            Map<String, Object> donnee = new HashMap<>();
            donnee.put(NotificationUtils.ITEMS.getId(), items);
            donnee.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.DECONDITIONNEMENT.getValue());
            donnee.put(NotificationUtils.USER.getId(), tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME());
            donnee.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());

            createNotification(desc, TypeNotification.DECONDITIONNEMENT, tu, donnee, tFamilleParent.getLgFAMILLEID());

            /*
             * notificationService.save(new Notification().canal(Canal.EMAIL)
             * .typeNotification(TypeNotification.DECONDITIONNEMENT).message(desc).addUser(tu));
             */
        }
    }

    private void makeSuggestionAutoAsync(List<TPreenregistrementDetail> list, TEmplacement emplacement) {
        managedExecutorService.submit(() -> this.suggestionService.makeSuggestionAuto(list, emplacement));

    }

    private void createNotification(String msg, TypeNotification typeNotification, TUser user,
            Map<String, Object> donneesMap, String entityRef) {
        try {
            notificationService.save(
                    new Notification().entityRef(entityRef).donnees(this.notificationService.buildDonnees(donneesMap))
                            .setCategorieNotification(notificationService.getOneByName(typeNotification)).message(msg)
                            .addUser(user));
        } catch (Exception ex) {
            LOG.log(Level.SEVERE, null, ex);
        }

    }
}
