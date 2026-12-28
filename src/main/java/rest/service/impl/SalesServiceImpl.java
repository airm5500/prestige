/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service.impl;

import bll.common.Parameter;
import commonTasks.dto.AyantDroitDTO;
import commonTasks.dto.ClientDTO;
import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.MedecinDTO;
import commonTasks.dto.MontantAPaye;
import commonTasks.dto.QueryDTO;
import commonTasks.dto.SalesParams;
import commonTasks.dto.SearchDTO;
import commonTasks.dto.TiersPayantParams;
import commonTasks.dto.VenteDetailsDTO;
import commonTasks.dto.VenteReglementDTO;
import commonTasks.dto.VenteRequest;
import dal.AnnulationRecette;
import dal.AnnulationSnapshot;
import dal.Caution;
import dal.HMvtProduit;
import dal.Medecin;
import dal.MvtTransaction;
import dal.Notification;
import dal.Reference;
import dal.TAyantDroit;
import dal.TClient;
import dal.TCodeTva;
import dal.TCompteClient;
import dal.TCompteClientTiersPayant;
import dal.TEmplacement;
import dal.TEventLog;
import dal.TFacture;
import dal.TFactureDetail;
import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TFamilleStock;
import dal.TFamilleStock_;
import dal.TFamille_;
import dal.TGrilleRemise;
import dal.TModeReglement;
import dal.TNatureVente;
import dal.TParameters;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClient;
import dal.TPreenregistrementCompteClientTiersPayent;
import dal.TPreenregistrementDetail;
import dal.TPreenregistrementDetail_;
import dal.TPromotionProduct;
import dal.TPreenregistrement_;
import dal.TRecettes;
import dal.TReglement;
import dal.TRemise;
import dal.TResumeCaisse;
import dal.TTiersPayant;
import dal.TTypeMvtCaisse;
import dal.TTypeRecette;
import dal.TTypeReglement;
import dal.TTypeVente;
import dal.TUser;
import dal.Typemvtproduit;
import dal.VenteExclus;
import dal.VenteReglement;
import dal.enumeration.CategoryTransaction;
import dal.enumeration.Statut;
import dal.enumeration.TypeLog;
import dal.enumeration.TypeNotification;
import dal.enumeration.TypeTransaction;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.LongAdder;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.CriteriaUpdate;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Order;
import javax.persistence.criteria.Predicate;
import javax.persistence.criteria.Root;
import javax.persistence.criteria.Subquery;
import org.apache.commons.collections4.CollectionUtils;

import org.apache.commons.collections4.ListUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.tuple.Pair;
import org.hibernate.jpa.QueryHints;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.qualifier.SalesPrimary;
import rest.service.*;
import rest.service.dto.UpdateVenteParamDTO;
import rest.service.v2.dto.VenteModification;
import toolkits.parameters.commonparameter;
import util.Afficheur;
import util.Constant;
import rest.service.ticketmonnaie.TicketMonnaieService;
import util.DateConverter;

import static util.Constant.*;
import util.DateCommonUtils;
import util.NotificationUtils;
import util.NumberUtils;
import util.VenteSansChangement;

/**
 * @author Kobena
 */
@Stateless

@SalesPrimary
public class SalesServiceImpl implements SalesService {

    private static final Logger LOG = Logger.getLogger(SalesServiceImpl.class.getName());

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    /*
     * Cloture atomique. Les methodes de cloture modifient la vente (statut « terminee », reference, numero de ticket,
     * reglement) AVANT de creer le mouvement de caisse et de mettre a jour le stock. Si une exception survient entre
     * les deux, elle est interceptee pour repondre proprement a l'ecran... mais la transaction du conteneur etait quand
     * meme validee : la vente restait « terminee » sans mouvement de caisse, sans ticket possible (NullPointerException
     * a chaque impression) et sans sortie de stock. Marquer la transaction pour annulation (setRollbackOnly) remet tout
     * en l'etat : la vente reste en cours et peut etre validee a nouveau.
     */
    @Resource
    private SessionContext sessionContext;
    @EJB
    private FideliteService fideliteService;
    @EJB
    private TicketMonnaieService ticketMonnaieService;
    /** Vente par kit (05/12/2026) : controles et trace des kits a la cloture, l'annulation et la modification. */
    @EJB
    private rest.service.kit.KitTraceService kitTraceService;
    @EJB
    private LectureGs1Service lectureGs1Service;
    @EJB
    private LogService logService;
    @EJB
    private rest.service.MotifVenteService motifVenteService;
    @EJB
    private MvtProduitService mvtProduitService;
    @EJB
    private MouvementProduitService mouvementProduitService;
    @EJB
    private SalesStatsService salesStatsService;
    @EJB
    private MedecinService medecinService;
    @EJB
    private ClientService clientService;
    @EJB
    private NotificationService notificationService;
    @EJB
    private TiersPayantExclusService payantExclusService;
    @EJB
    private CarnetAsDepotService carnetAsDepotService;
    @EJB
    private VenteReglementService venteReglementService;
    @EJB
    private SalesNetComputingService computingService;
    private static Boolean KEY_TAKE_INTO_ACCOUNT;
    /** t_typedepot : 1 = officine, 2 = depot d'extension. */
    private static final String TYPE_DEPOT_EXTENSION = "2";
    @EJB
    private RemiseService remiseService;
    @EJB
    private SessionHelperService sessionHelperService;
    /** Cas 2 du 03/11/2026 : colonnes P.REF | TAUX de la grille de vente (seulement si le parametre est actif). */
    @EJB
    private rest.service.PrixReferenceService prixReferenceService;
    @EJB
    private CautionTiersPayantService cautionTiersPayantService;
    @EJB
    private LotService lotService;
    @EJB
    private rest.service.VenteSuppressionService venteSuppressionService;
    @EJB
    private rest.service.VenteModifieeService venteModifieeService;
    @EJB
    private SupportEventService supportEventService;

    private final java.util.function.Predicate<Optional<TParameters>> test = e -> {
        if (e.isPresent()) {
            return Integer.parseInt(e.get().getStrVALUE().trim()) == 1;
        }
        return false;
    };

    public EntityManager getEm() {
        return em;
    }

    public MvtTransaction addTransaction(TUser ooTUser, TPreenregistrement tp, Integer montant, Integer voidAmount,
            Integer montantNet, Integer montantVerse, Boolean checked, CategoryTransaction categoryTransaction,
            TypeTransaction typeTransaction, TTypeReglement reglement, TTypeMvtCaisse tTypeMvtCaisse,
            Integer montantPaye, Integer marge, int montantAcc, MontantAPaye data) throws Exception {
        MvtTransaction transactionNew = new MvtTransaction();
        int compare = montantNet.compareTo(montantVerse);
        Integer montantPaid;
        Integer montantRestant = 0;
        if (compare <= 0) {
            montantPaid = montantNet;
        } else {
            montantPaid = montantVerse;
            montantRestant = montantNet - montantVerse;
        }
        transactionNew.setUuid(UUID.randomUUID().toString());
        transactionNew.setUser(ooTUser);
        transactionNew.setCreatedAt(DateConverter.convertDateToLocalDateTime(tp.getDtUPDATED()));
        transactionNew.setMvtDate(DateConverter.convertDateToLocalDate(tp.getDtUPDATED()));
        transactionNew.setPkey(tp.getLgPREENREGISTREMENTID());
        transactionNew.setAvoidAmount(voidAmount);
        transactionNew.setMontant(montant);
        transactionNew.setMagasin(ooTUser.getLgEMPLACEMENTID());
        transactionNew.setCaisse(ooTUser);
        transactionNew.setMontantCredit(0);
        transactionNew.setMontantVerse(montantVerse);
        transactionNew.setMontantRegle(montantPaid);
        transactionNew.setMontantNet(montantNet);
        transactionNew.settTypeMvtCaisse(tTypeMvtCaisse);
        transactionNew.setReglement(reglement);
        transactionNew.setMontantRestant(montantRestant > 4 ? montantRestant : 0);
        transactionNew.setMarge(marge);
        transactionNew.setReference(tp.getStrREF());
        transactionNew.setMontantPaye(montantPaye);
        transactionNew.setMontantRemise(montant - montantNet);
        transactionNew.setCategoryTransaction(categoryTransaction);
        transactionNew.setTypeTransaction(typeTransaction);
        transactionNew.setChecked(checked);
        transactionNew.setMontantTva(tp.getMontantTva());
        transactionNew.setMontantAcc(montantAcc);
        transactionNew.setPreenregistrement(tp);
        if (data != null) {
            transactionNew.setMontantnetug(data.getMontantNetUg());
            transactionNew.setMontantttcug(data.getMontantTtcUg());
            transactionNew.setMargeug(data.getMargeUg());
            transactionNew.setMontantTvaUg(data.getMontantTvaUg());
        }
        if (tp.getClient() != null) {
            transactionNew.setOrganisme(tp.getClient().getLgCLIENTID());
        }
        getEm().persist(transactionNew);
        return transactionNew;

    }

    public MvtTransaction addTransaction(TUser ooTUser, TPreenregistrement tp, Integer montant, Integer montantNet,
            Integer montantVerse, Boolean checked, TTypeReglement reglement, TTypeMvtCaisse tTypeMvtCaisse,
            Integer montantCredit, Integer montantPaye, Integer marge, boolean diff, String typeReglement)
            throws Exception {
        Integer montantClient = partDueParLeClient(tp);
        MvtTransaction transactionNew = new MvtTransaction();
        int[] partage = partageCredit(montantClient, montantVerse, montantPaye, typeReglement);
        Integer montantPaid = partage[0];
        int montantRestant = partage[1];
        transactionNew.setUuid(UUID.randomUUID().toString());
        transactionNew.setUser(ooTUser);
        transactionNew.setCreatedAt(DateConverter.convertDateToLocalDateTime(tp.getDtUPDATED()));
        transactionNew.setMvtDate(DateConverter.convertDateToLocalDate(tp.getDtUPDATED()));
        transactionNew.setPkey(tp.getLgPREENREGISTREMENTID());
        transactionNew.setAvoidAmount(tp.getIntACCOUNT());
        transactionNew.setMontant(montant);
        transactionNew.setMagasin(ooTUser.getLgEMPLACEMENTID());
        transactionNew.setCaisse(ooTUser);
        transactionNew.setReference(tp.getStrREF());
        transactionNew.setMontantCredit(montantCredit);
        transactionNew.setMontantVerse(montantVerse);
        transactionNew.setMontantRegle(montantPaid);// 09032020
        transactionNew.setMontantPaye(montantPaye);
        transactionNew.setMontantNet(montantNet);
        transactionNew.settTypeMvtCaisse(tTypeMvtCaisse);
        transactionNew.setReglement(reglement);
        transactionNew.setMontantRestant(0);
        transactionNew.setPreenregistrement(tp);

        if (diff) {
            transactionNew.setMontantRestant(montantRestant > 4 ? montantRestant : 0);
        }

        transactionNew.setMontantRemise(tp.getIntPRICEREMISE());
        transactionNew.setMontantTva(tp.getMontantTva());
        transactionNew.setMarge(marge);
        transactionNew.setCategoryTransaction(CategoryTransaction.CREDIT);
        transactionNew.setTypeTransaction(TypeTransaction.VENTE_CREDIT);
        transactionNew.setChecked(checked);
        if (tp.getClient() != null) {
            transactionNew.setOrganisme(tp.getClient().getLgCLIENTID());
        }
        transactionNew.setMontantAcc(tp.getIntACCOUNT());
        getEm().persist(transactionNew);
        return transactionNew;
    }

    /**
     * Part client d'une vente a credit : ce qui est regle et ce qui reste du, dans cet ordre.
     *
     * <p>
     * En especes ou en differe, le regle est le versement plafonne a la part client, le reste est la part client moins
     * le regle. Dans les autres modes, le regle est le montant paye ; le reste n'y est enregistre qu'en mode differe
     * (voir l'appelant).
     */
    static int[] partageCredit(int montantClient, int montantVerse, Integer montantPaye, String typeReglement) {
        int regle = 0;
        int reste = montantClient;
        if (MODE_ESP.equals(typeReglement) || REGL_DIFF.equals(typeReglement)) {
            if (montantVerse > 0 && montantClient > 0) {
                if (montantClient <= montantVerse) {
                    /*
                     * Defaut du 20/12 (point 3, soupconne par Codex, confirme par
                     * caisse/test-credit-differe-solde-2012.js) : part client entierement versee en mode differe, le
                     * reste gardait toute la part (600 verses sur 600, 600 de differe sans dette client).
                     */
                    regle = montantClient;
                    reste = 0;
                } else {
                    regle = montantVerse;
                    reste = montantClient - montantVerse;
                }
            }
        } else {
            regle = montantPaye == null ? 0 : montantPaye;
        }
        return new int[] { regle, reste };
    }

    public void addTransactionDepot(TUser ooTUser, TPreenregistrement tp, TTypeReglement reglement,
            TTypeMvtCaisse tTypeMvtCaisse, Integer marge, TClient client) {
        MvtTransaction mvtTransac = new MvtTransaction();
        mvtTransac.setUuid(UUID.randomUUID().toString());
        mvtTransac.setUser(ooTUser);
        mvtTransac.setCreatedAt(LocalDateTime.now());
        mvtTransac.setPkey(tp.getLgPREENREGISTREMENTID());
        mvtTransac.setMvtDate(LocalDate.now());
        mvtTransac.setAvoidAmount(tp.getIntPRICE());
        mvtTransac.setMontant(tp.getIntPRICE());
        mvtTransac.setMagasin(ooTUser.getLgEMPLACEMENTID());
        mvtTransac.setCaisse(ooTUser);
        mvtTransac.setMontantCredit(tp.getIntPRICE());
        mvtTransac.setMontantVerse(0);
        mvtTransac.setMontantRegle(0);
        mvtTransac.setMontantNet(tp.getIntPRICE());
        mvtTransac.settTypeMvtCaisse(tTypeMvtCaisse);
        mvtTransac.setReglement(reglement);
        mvtTransac.setMontantRestant(0);
        mvtTransac.setMarge(marge);
        mvtTransac.setReference(tp.getStrREF());
        mvtTransac.setMontantPaye(0);
        mvtTransac.setMontantRemise(tp.getIntPRICEREMISE());
        mvtTransac.setCategoryTransaction(CategoryTransaction.CREDIT);
        mvtTransac.setTypeTransaction(TypeTransaction.VENTE_CREDIT);
        mvtTransac.setChecked(false);
        mvtTransac.setMontantTva(tp.getMontantTva());
        mvtTransac.setPreenregistrement(tp);
        if (client != null) {
            mvtTransac.setOrganisme(client.getLgCLIENTID());
        }
        this.getEm().persist(mvtTransac);

    }

    public MvtTransaction addTransactionCopy(TUser ooTUser, TUser caisse, MvtTransaction old, TPreenregistrement newP,
            LocalDateTime localDateTime, LocalDate localDate) {
        MvtTransaction newTransaction = new MvtTransaction();
        newTransaction.setUuid(UUID.randomUUID().toString());
        newTransaction.setUser(ooTUser);
        newTransaction.setPreenregistrement(newP);
        newTransaction.setCreatedAt(localDateTime);
        newTransaction.setPkey(newP.getLgPREENREGISTREMENTID());
        newTransaction.setMvtDate(localDate);
        newTransaction.setAvoidAmount((-1) * old.getAvoidAmount());
        newTransaction.setMontant((-1) * old.getMontant());
        newTransaction.setMagasin(ooTUser.getLgEMPLACEMENTID());
        newTransaction.setCaisse(caisse);
        newTransaction.setReference(newP.getStrREF());
        newTransaction.setMontantCredit((-1) * old.getMontantCredit());
        newTransaction.setMontantVerse((-1) * old.getMontantVerse());
        newTransaction.setMontantRegle((-1) * old.getMontantRegle());
        newTransaction.setMontantPaye((-1) * old.getMontantPaye());
        newTransaction.setMontantNet((-1) * old.getMontantNet());
        newTransaction.settTypeMvtCaisse(old.gettTypeMvtCaisse());
        newTransaction.setReglement(old.getReglement());
        newTransaction.setMontantRestant((-1) * old.getMontantRestant());
        newTransaction.setMontantRemise((-1) * old.getMontantRemise());
        newTransaction.setMontantTva((-1) * old.getMontantTva());
        newTransaction.setMarge((-1) * old.getMarge());
        newTransaction.setCategoryTransaction(CategoryTransaction.DEBIT);
        newTransaction.setTypeTransaction(old.getTypeTransaction());
        newTransaction.setOrganisme(old.getOrganisme());
        newTransaction.setMarge((-1) * old.getMarge());
        newTransaction.setMontantttcug((-1) * old.getMontantttcug());
        newTransaction.setMontantnetug((-1) * old.getMontantnetug());
        newTransaction.setMargeug((-1) * old.getMargeug());
        newTransaction.setMontantTvaUg((-1) * old.getMontantTvaUg());
        newTransaction.setChecked(false);
        this.em.persist(newTransaction);
        return newTransaction;
    }

    @Override
    public JSONObject annulerVente(TUser ooTUser, String id) {
        return annulerVenteControlee(ooTUser, id, false, null);
    }

    /**
     * Recul maximal par defaut (jours) d'une annulation a la date de la vente (parametre KEY_ANNULATION_DATEE_RECUL_J).
     */
    static final int RECUL_ANNULATION_DATEE_DEFAUT = 7;
    static final String CLE_RECUL_ANNULATION_DATEE = "KEY_ANNULATION_DATEE_RECUL_J";

    /**
     * Demande du 16/12 : annuler une vente d'un jour passe a la date de la vente, sans toucher a l'horloge du serveur.
     * Memes controles que l'annulation du jour, plus : vente d'un jour passe, recul maximal parametrable. Les ecritures
     * (contre-passation, caisse, recette, mouvements de stock) portent la date de la vente, comme une annulation faite
     * ce jour-la. Trace : qui, quand reellement, date d'effet, motif (t_annulation_datee).
     */
    @Override
    public JSONObject annulerVenteDatee(TUser ooTUser, String id, String motif) {
        if (StringUtils.isBlank(motif)) {
            return new JSONObject().put("success", false).put("code", "MOTIF").put("msg", "Le motif est obligatoire.");
        }
        return annulerVenteControlee(ooTUser, id, true, motif.trim());
    }

    @Override
    public int reculAnnulationDatee() {
        return findParamettre(CLE_RECUL_ANNULATION_DATEE).map(p -> {
            try {
                return Math.max(0, Integer.parseInt(p.getStrVALUE().trim()));
            } catch (Exception e) {
                return RECUL_ANNULATION_DATEE_DEFAUT;
            }
        }).orElse(RECUL_ANNULATION_DATEE_DEFAUT);
    }

    @Override
    public org.json.JSONArray tracesAnnulationDatee(LocalDate debut, LocalDate fin) {
        org.json.JSONArray a = new org.json.JSONArray();
        java.time.format.DateTimeFormatter f = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
        @SuppressWarnings("unchecked")
        List<Object[]> l = getEm()
                .createNativeQuery(
                        "SELECT t.vente_id, v.str_REF AS ref_vente, a.str_REF AS ref_annulation, u.str_LOGIN,"
                                + " t.dt_saisie, t.date_effet, t.motif, t.annulation_id FROM t_annulation_datee t"
                                + " LEFT JOIN t_preenregistrement v ON v.lg_PREENREGISTREMENT_ID = t.vente_id"
                                + " LEFT JOIN t_preenregistrement a ON a.lg_PREENREGISTREMENT_ID = t.annulation_id"
                                + " LEFT JOIN t_user u ON u.lg_USER_ID = t.user_id"
                                + " WHERE t.dt_saisie >= ?1 AND t.dt_saisie < ?2 ORDER BY t.dt_saisie DESC")
                .setParameter(1, java.sql.Timestamp.valueOf(debut.atStartOfDay()))
                .setParameter(2, java.sql.Timestamp.valueOf(fin.plusDays(1).atStartOfDay())).getResultList();
        for (Object[] x : l) {
            a.put(new JSONObject().put("venteId", x[0]).put("venteRef", x[1]).put("annulationRef", x[2])
                    .put("utilisateur", x[3]).put("saisie", instantLu(x[4]).format(f))
                    .put("effet", instantLu(x[5]).format(f)).put("motif", x[6]).put("annulationId", x[7]));
        }
        return a;
    }

    private static LocalDateTime instantLu(Object o) {
        return o instanceof LocalDateTime ? (LocalDateTime) o : ((java.sql.Timestamp) o).toLocalDateTime();
    }

    /** La vente a cree un ticket monnaie, ou en a utilise un en reglement. */
    private boolean venteAvecTicketMonnaie(String venteId) {
        Object n = getEm()
                .createNativeQuery("SELECT (SELECT COUNT(*) FROM ticket_monnaie WHERE vente_origine_id = ?1)"
                        + " + (SELECT COUNT(*) FROM ticket_monnaie_mouvement WHERE vente_id = ?1)")
                .setParameter(1, venteId).getSingleResult();
        return n instanceof Number && ((Number) n).intValue() > 0;
    }

    /** Motif de refus propre a l'annulation datee, null si la date d'effet est admise. */
    static String refusAnnulationDatee(LocalDate jourVente, LocalDate aujourdhui, int reculMax) {
        if (jourVente == null) {
            return "Date de la vente inconnue : annulation datée impossible.";
        }
        if (!jourVente.isBefore(aujourdhui)) {
            return "Cette vente est du jour : utilisez l'annulation habituelle.";
        }
        long recul = java.time.temporal.ChronoUnit.DAYS.between(jourVente, aujourdhui);
        if (recul > reculMax) {
            return "Vente du " + jourVente.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"))
                    + " : l'annulation à la date de la vente est limitée à " + reculMax + " jour(s) en arrière.";
        }
        return null;
    }

    /**
     * Instant d'effet d'une annulation datee : une minute apres la fin de la vente, sans jamais quitter le jour de la
     * vente (23:59:59 au plus).
     */
    static LocalDateTime instantEffetAnnulation(LocalDateTime finVente) {
        LocalDateTime finDuJour = finVente.toLocalDate().atTime(23, 59, 59);
        LocalDateTime effet = finVente.plusMinutes(1).withNano(0);
        return effet.isAfter(finDuJour) ? finDuJour : effet;
    }

    private JSONObject annulerVenteControlee(TUser ooTUser, String id, boolean datee, String motifDatee) {
        /*
         * Demandes des applications mobiles (lot 1) : verrou sur la vente, pour qu'une seconde annulation (double clic,
         * rechargement, nouvelle tentative d'un telephone, deux appels simultanes) attende la premiere puis la voie
         * annulee. Avant : la vente etait annulee une seconde fois et le stock recredite deux fois.
         */
        TPreenregistrement preenregistrement = this.getEm().find(TPreenregistrement.class, id,
                javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        JSONObject json;
        if (preenregistrement == null) {
            json = new JSONObject();
            json.put("success", false);
            json.put("msg", "L'opération a échoué");
            return json;

        }
        String refus = refusAnnulationHabituelle(preenregistrement);
        LocalDateTime effet = null;
        if (refus == null && datee) {
            Date fin = preenregistrement.getDtUPDATED() != null ? preenregistrement.getDtUPDATED()
                    : preenregistrement.getDtCREATED();
            LocalDateTime finVente = fin == null ? null
                    : java.time.LocalDateTime.ofInstant(fin.toInstant(), java.time.ZoneId.systemDefault());
            refus = refusAnnulationDatee(finVente == null ? null : finVente.toLocalDate(), LocalDate.now(),
                    reculAnnulationDatee());
            if (refus == null && venteAvecTicketMonnaie(preenregistrement.getLgPREENREGISTREMENTID())) {
                // contre-passation du ticket au jour reel par regle (D10) : elle contredirait la date d'effet
                refus = "Cette vente a un ticket monnaie : l'annulation à la date de la vente est impossible,"
                        + " utilisez l'annulation habituelle.";
            }
            if (refus == null) {
                effet = instantEffetAnnulation(finVente);
            }
        }
        if (refus != null) {
            json = new JSONObject();
            json.put("success", false);
            json.put("code", "ETAT");
            json.put("msg", refus);
            return json;
        }

        JSONObject resultat = annulerVente(ooTUser, preenregistrement, effet);
        if (resultat.optBoolean("success", false) && effet != null) {
            tracerAnnulationDatee(preenregistrement, resultat.optString("ref", null), ooTUser, effet, motifDatee);
            resultat.put("dateEffet", effet.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")));
        }
        return suitesAnnulation(ooTUser, preenregistrement, resultat);
    }

    /** Apres une annulation reussie : kits, ticket monnaie cree (contre-passe) et tickets utilises (recredites). */
    private JSONObject suitesAnnulation(TUser ooTUser, TPreenregistrement preenregistrement, JSONObject resultat) {
        if (resultat.optBoolean("success", false)) {
            // vente par kit : les kits vendus passent a ANNULE (qui, quand, vente d'annulation)
            kitTraceService.annulerKits(preenregistrement.getLgPREENREGISTREMENTID(), ooTUser,
                    resultat.optString("ref", null), false);
            // ticket intact : annule et contre-passe dans la meme transaction que l'annulation
            ticketMonnaieService.contrePasser(preenregistrement.getLgPREENREGISTREMENTID(), ooTUser);
            // lot 7 : les tickets utilises en reglement retrouvent leur montant
            ticketMonnaieService.recrediter(preenregistrement.getLgPREENREGISTREMENTID(), ooTUser);
        }
        return resultat;

    }

    /**
     * Controles de l'annulation habituelle, avant toute ecriture (null si admise) : etat de la vente, modification en
     * cours, differe regle, ticket monnaie. Plan du 17/12, point 10 : aussi appliques a la vente liee avant d'annuler
     * les deux.
     */
    private String refusAnnulationHabituelle(TPreenregistrement preenregistrement) {
        String refus = refusAnnulation(preenregistrement);
        if (refus == null && findByParent(preenregistrement.getLgPREENREGISTREMENTID()) != null) {
            // audit VC-04 (reproduit le 25/10) : annulee pendant sa modification, la vente l'etait encore a la cloture
            refus = "Cette vente est en cours de modification : terminez ou abandonnez la modification avant de l'annuler.";
        }
        if (refus == null && differeDejaRegle(preenregistrement)) {
            // demande du 28/10 (point 18)
            refus = MSG_DIFFERE_REGLE_ANNULATION;
        }
        if (refus == null) {
            // audit D2 (reproduit le 25/10) : une vente differee deja reglee s'annulait, les reglements restaient en
            // caisse sans contrepartie pour le client
            int regle = montantRegleDiffere(preenregistrement);
            if (regle > 0) {
                refus = "Cette vente a déjà été réglée en partie (" + regle
                        + " F) : remboursez le client ou faites-lui un avoir avant de l'annuler.";
            }
        }
        if (refus == null) {
            // ticket monnaie (lot 3, R5) : un ticket deja utilise ou rembourse bloque l'annulation
            refus = ticketMonnaieService.refusAnnulation(preenregistrement.getLgPREENREGISTREMENTID());
        }
        return refus;
    }

    /** Plan du 17/12, point 10 : 1 = l'annulation propose d'annuler aussi la vente liee ; 0 (defaut) = comme avant. */
    static final String CLE_ANNULER_VENTE_LIEE = "KEY_ANNULER_VENTE_LIEE";

    @Override
    public boolean annulationVenteLieeActive() {
        return findParamettre(CLE_ANNULER_VENTE_LIEE).map(p -> "1".equals(StringUtils.trim(p.getStrVALUE())))
                .orElse(false);
    }

    /** Vente de la meme operation, liee dans les deux sens (vente assurance et vente comptant), ou null. */
    private TPreenregistrement venteLieeReciproque(TPreenregistrement v) {
        if (v == null || StringUtils.isBlank(v.getLgVENTELIEEID())) {
            return null;
        }
        TPreenregistrement l = getEm().find(TPreenregistrement.class, v.getLgVENTELIEEID());
        return l != null && v.getLgPREENREGISTREMENTID().equals(l.getLgVENTELIEEID()) ? l : null;
    }

    @Override
    public JSONObject venteLieeAAnnuler(String id) {
        JSONObject r = new JSONObject().put("success", true).put("proposer", false);
        if (!annulationVenteLieeActive()) {
            return r;
        }
        TPreenregistrement v = getEm().find(TPreenregistrement.class, id);
        TPreenregistrement l = venteLieeReciproque(v);
        if (l == null || Boolean.TRUE.equals(l.getBISCANCEL())) {
            return r;
        }
        return r.put("proposer", true).put("venteLieeId", l.getLgPREENREGISTREMENTID()).put("venteLieeRef",
                l.getStrREF());
    }

    /**
     * Plan du 17/12, point 10 (reponse Q11) : annule la vente et sa vente liee, tout ou rien. Les controles des deux
     * ventes sont faits avant toute ecriture ; si l'annulation de la seconde echoue malgre tout, la transaction entiere
     * est annulee (la premiere aussi).
     */
    @Override
    public JSONObject annulerVenteEtLiee(TUser ooTUser, String id) {
        if (!annulationVenteLieeActive()) {
            return new JSONObject().put("success", false).put("code", "ETAT").put("msg",
                    "L'annulation de la vente liée n'est pas activée (paramètre KEY_ANNULER_VENTE_LIEE).");
        }
        TPreenregistrement v0 = getEm().find(TPreenregistrement.class, id);
        TPreenregistrement l0 = venteLieeReciproque(v0);
        if (v0 == null || l0 == null) {
            return new JSONObject().put("success", false).put("code", "ETAT").put("msg",
                    v0 == null ? "L'opération a échoué" : "Cette vente n'a pas de vente liée.");
        }
        /*
         * verrous pris dans un ordre fixe : deux annulations croisees (depuis l'une et depuis l'autre) ne s'attendent
         * pas mutuellement
         */
        String a = v0.getLgPREENREGISTREMENTID(), b = l0.getLgPREENREGISTREMENTID();
        for (String x : a.compareTo(b) < 0 ? new String[] { a, b } : new String[] { b, a }) {
            getEm().find(TPreenregistrement.class, x, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        }
        getEm().refresh(v0);
        getEm().refresh(l0);
        String refus = refusAnnulationHabituelle(v0);
        if (refus != null) {
            return new JSONObject().put("success", false).put("code", "ETAT").put("msg",
                    refus + " Aucune des deux ventes n'a été annulée.");
        }
        String refusLiee = refusAnnulationHabituelle(l0);
        if (refusLiee != null) {
            return new JSONObject().put("success", false).put("code", "ETAT").put("msg",
                    "La vente liée n° " + l0.getStrREF() + " ne peut pas être annulée : " + refusLiee
                            + " Aucune des deux ventes n'a été annulée.");
        }
        JSONObject premiere = suitesAnnulation(ooTUser, v0, annulerVente(ooTUser, v0, null));
        if (!premiere.optBoolean("success", false)) {
            sessionContext.setRollbackOnly();
            return premiere.put("msg",
                    premiere.optString("msg", "L'opération a échoué") + " Aucune des deux ventes n'a été annulée.");
        }
        JSONObject seconde = suitesAnnulation(ooTUser, l0, annulerVente(ooTUser, l0, null));
        if (!seconde.optBoolean("success", false)) {
            sessionContext.setRollbackOnly();
            return new JSONObject().put("success", false).put("code", "ETAT").put("msg",
                    "La vente liée n° " + l0.getStrREF() + " n'a pas pu être annulée : "
                            + seconde.optString("msg", "erreur") + " Aucune des deux ventes n'a été annulée.");
        }
        return premiere.put("venteLieeId", b).put("venteLieeRef", l0.getStrREF())
                .put("refLiee", seconde.optString("ref", null))
                .put("typeLiee", l0.getLgTYPEVENTEID() == null ? null : l0.getLgTYPEVENTEID().getLgTYPEVENTEID());
    }

    static final String MSG_DIFFERE_REGLE_ANNULATION = "Ce différé a déjà reçu un règlement (partiel ou total) :"
            + " il ne peut plus être annulé.";
    static final String MSG_DIFFERE_REGLE_MODIFICATION = "Ce différé a déjà reçu un règlement (partiel ou total) :"
            + " il ne peut plus être modifié.";

    /**
     * Demande du 28/10 (point 18) : un differe qui a recu un reglement (partiel ou total, par « Faire un règlement »)
     * ne s'annule plus et ne se modifie plus. Le reglement est lu sur la ligne de dette de la vente et sur celles des
     * ventes dont elle est la copie (un reglement reste attache a la ligne de la vente d'origine). Ce qui a ete paye en
     * especes au moment de la vente n'est pas un reglement de differe : il ne bloque rien.
     */
    boolean differeDejaRegle(TPreenregistrement vente) {
        try {
            List<String> ventes = new ArrayList<>();
            TPreenregistrement v = vente;
            while (v != null && ventes.size() < 20 && !ventes.contains(v.getLgPREENREGISTREMENTID())) {
                ventes.add(v.getLgPREENREGISTREMENTID());
                v = StringUtils.isBlank(v.getLgPARENTID()) ? null
                        : getEm().find(TPreenregistrement.class, v.getLgPARENTID());
            }
            Long n = getEm().createQuery("SELECT COUNT(d) FROM TDossierReglementDetail d WHERE d.strREF IN"
                    + " (SELECT c.lgPREENREGISTREMENTCOMPTECLIENTID FROM TPreenregistrementCompteClient c"
                    + " WHERE c.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID IN :ventes)"
                    + " AND d.dblAMOUNT > 0 AND (d.strSTATUT IS NULL OR d.strSTATUT NOT IN ('delete', 'disable'))",
                    Long.class).setParameter("ventes", ventes).getSingleResult();
            return n != null && n > 0;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "differeDejaRegle", e);
            return false;
        }
    }

    /**
     * Motif du refus de modifier cette vente terminee (null : modifiable). Demande du 29/10 (point 5) : une vente a
     * credit ou carnet deja facturee ne s'ouvre plus en modification (avant, le refus ne venait qu'a la validation) ;
     * demande du 28/10 (point 18) : un differe deja regle non plus.
     */
    @Override
    public String refusModificationVente(String venteId) {
        return refusModification(StringUtils.isBlank(venteId) ? null : getEm().find(TPreenregistrement.class, venteId));
    }

    String refusModification(TPreenregistrement tp) {
        if (tp == null) {
            return "Vente introuvable.";
        }
        if (Objects.isNull(tp.getCaution())) {
            Optional<TPreenregistrementCompteClientTiersPayent> facturee = checkChargedCompteClientPreenregistrement(
                    tp.getLgPREENREGISTREMENTID());
            if (facturee.isPresent()) {
                return venteFacturee(tp, facturee.get());
            }
        }
        if (differeDejaRegle(tp)) {
            return MSG_DIFFERE_REGLE_MODIFICATION;
        }
        return null;
    }

    /** « La vente 261029_00003 a été facturée le 29/10/2026 (facture n° 5957) : elle ne peut plus être modifiée. » */
    private String venteFacturee(TPreenregistrement tp, TPreenregistrementCompteClientTiersPayent ligne) {
        String facture = "";
        try {
            List<TFactureDetail> details = getEm()
                    .createQuery("SELECT d FROM TFactureDetail d WHERE d.strREF = ?1 ORDER BY d.dtCREATED DESC",
                            TFactureDetail.class)
                    .setParameter(1, ligne.getLgPREENREGISTREMENTCOMPTECLIENTPAYENTID()).setMaxResults(1)
                    .getResultList();
            if (!details.isEmpty() && details.get(0).getLgFACTUREID() != null) {
                TFacture f = details.get(0).getLgFACTUREID();
                facture = (f.getDtCREATED() == null ? ""
                        : " le " + new java.text.SimpleDateFormat("dd/MM/yyyy").format(f.getDtCREATED()))
                        + (StringUtils.isBlank(f.getStrCODEFACTURE()) ? ""
                                : " (facture n° " + f.getStrCODEFACTURE() + ")");
            }
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "venteFacturee", e);
        }
        return "La vente " + StringUtils.defaultString(tp.getStrREF()) + " a été facturée" + facture
                + " : elle ne peut plus être modifiée.";
    }

    /**
     * Vrai si la vente est la contre-passation (annulation) d'une autre vente. Signale le 29/10 (vente 261029_00003) :
     * la copie d'une modification porte aussi lg_PREENGISTREMENT_ANNULE_ID (sa vente d'origine) ; prise pour une
     * annulation, une vente deja modifiee ne se modifiait ni ne s'annulait plus. Une contre-passation n'est jamais une
     * copie.
     */
    static boolean estContrePassation(TPreenregistrement tp) {
        return StringUtils.isNotBlank(tp.getLgPREENGISTREMENTANNULEID()) && !Boolean.TRUE.equals(tp.getCopy());
    }

    /** Motif du refus d'annuler cette vente en l'etat (null : annulable). */
    static String refusAnnulation(TPreenregistrement tp) {
        if (Boolean.TRUE.equals(tp.getBISCANCEL())) {
            return "Vente déjà annulée"
                    + (tp.getDtANNULER() == null ? ""
                            : " le " + new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(tp.getDtANNULER()))
                    + " : rien n'a été refait.";
        }
        if (estContrePassation(tp)) {
            return "Cette vente est l'annulation d'une autre vente : elle ne s'annule pas.";
        }
        if (!STATUT_IS_CLOSED.equals(tp.getStrSTATUT())) {
            return "Seule une vente terminée s'annule.";
        }
        return null;
    }

    /**
     * Toutes les lignes de dette encore actives de la vente. Audit D5 (reproduit le 25/10) : les donnees reelles
     * contiennent des ventes a deux lignes de dette ; l'annulation n'en neutralisait qu'une, prise au hasard.
     */
    private List<TPreenregistrementCompteClient> findCmtsActives(TPreenregistrement preenregistrement) {
        return em.createQuery(
                "SELECT o FROM TPreenregistrementCompteClient o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID =?1 AND o.strSTATUT <> ?2 ORDER BY o.dtCREATED",
                TPreenregistrementCompteClient.class).setParameter(1, preenregistrement.getLgPREENREGISTREMENTID())
                .setParameter(2, STATUT_DELETE).getResultList();
    }

    /**
     * Montant reellement regle par le client sur les lignes de dette de la vente (reglements de differe, acompte non
     * compris : l'acompte est dans la transaction de la vente).
     */
    private int montantRegleDiffere(TPreenregistrement vente) {
        /*
         * Une vente deja modifiee porte ses reglements anterieurs sur la dette de la vente d'origine : la chaine des
         * modifications (copie -> vente d'origine) est remontee.
         */
        int total = 0;
        TPreenregistrement v = vente;
        for (int niveau = 0; v != null && niveau < 20; niveau++) {
            Object somme = em
                    .createQuery("SELECT COALESCE(SUM(d.dblAMOUNT), 0) FROM TDossierReglementDetail d WHERE d.strREF IN"
                            + " (SELECT c.lgPREENREGISTREMENTCOMPTECLIENTID FROM TPreenregistrementCompteClient c"
                            + " WHERE c.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1)")
                    .setParameter(1, v.getLgPREENREGISTREMENTID()).getSingleResult();
            total += somme instanceof Number ? (int) Math.round(((Number) somme).doubleValue()) : 0;
            v = Boolean.TRUE.equals(v.getCopy()) && StringUtils.isNotBlank(v.getLgPARENTID())
                    ? em.find(TPreenregistrement.class, v.getLgPARENTID()) : null;
        }
        return total;
    }

    /**
     * Motif de refus de la cloture d'une copie de modification, null si elle peut se faire. La vente d'origine est
     * verrouillee.
     *
     * <p>
     * Audit VC-04 (reproduit le 25/10) : l'origine annulee pendant la modification etait reannulee a la cloture de la
     * copie (trois annulations, stock et caisse faux). Audit DIF-03 (reproduit) : une vente deja reglee en partie,
     * modifiee pour un autre client ou payee autrement qu'en differe, perdait ses reglements (ni reportes, ni rendus).
     * Regle retenue : refus, le plus sur ; le report par avoir reste une decision metier a prendre.
     * </p>
     */
    /**
     * Audit VC-12 (decision du 26/10 : date de l'operation reelle). La modification d'une vente d'un autre jour gardait
     * la transaction et la contre-passation a la date de la vente, mais datait la recette et les mouvements de stock
     * (vente de la copie, retour de l'annulation) du jour : une caisse deja arretee changeait apres coup. Toutes ces
     * ecritures portent la date de la vente d'origine. Une modification du jour meme ne change rien.
     */
    private void daterModificationALaVenteDOrigine(TPreenregistrement copie) {
        if (!Boolean.TRUE.equals(copie.getCopy()) || copie.getDtUPDATED() == null
                || StringUtils.isBlank(copie.getLgPARENTID())) {
            return;
        }
        LocalDate jour = DateConverter.convertDateToLocalDate(copie.getDtUPDATED());
        if (jour.equals(LocalDate.now())) {
            return;
        }
        EntityManager emg = getEm();
        emg.flush();
        emg.createNativeQuery("UPDATE t_recettes SET dt_CREATED = ?1, dt_UPDATED = ?1 WHERE str_REF_FACTURE = ?2")
                .setParameter(1, copie.getDtUPDATED()).setParameter(2, copie.getLgPREENREGISTREMENTID())
                .executeUpdate();
        emg.createNativeQuery("UPDATE hmvtproduit h JOIN t_preenregistrement_detail d"
                + " ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID"
                + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID"
                + " SET h.mvtdate = ?1 WHERE p.lg_PREENREGISTREMENT_ID = ?2 OR p.lg_PREENGISTREMENT_ANNULE_ID = ?3")
                .setParameter(1, java.sql.Date.valueOf(jour)).setParameter(2, copie.getLgPREENREGISTREMENTID())
                .setParameter(3, copie.getLgPARENTID()).executeUpdate();
    }

    private String refusClotureCopie(TPreenregistrement copie, ClotureVenteParams params, TCompteClient compteClient) {
        TPreenregistrement origine = StringUtils.isBlank(copie.getLgPARENTID()) ? null : getEm().find(
                TPreenregistrement.class, copie.getLgPARENTID(), javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (origine == null) {
            return "La vente d'origine de cette modification n'existe plus : abandonnez la modification.";
        }
        if (Boolean.TRUE.equals(origine.getBISCANCEL())) {
            return "La vente d'origine a été annulée pendant la modification : abandonnez la modification.";
        }
        String refusTicket = ticketMonnaieService.refusAnnulation(origine.getLgPREENREGISTREMENTID());
        if (refusTicket != null) {
            return refusTicket;
        }
        int regle = montantRegleDiffere(origine);
        if (regle > 0) {
            boolean differe = REGL_DIFF.equals(params.getTypeRegleId());
            boolean memeClient = compteClient != null && findOptionalCmt(origine)
                    .map(d -> d.getLgCOMPTECLIENTID() != null
                            && compteClient.getLgCOMPTECLIENTID().equals(d.getLgCOMPTECLIENTID().getLgCOMPTECLIENTID()))
                    .orElse(false);
            if (!differe || !memeClient) {
                return "Cette vente a déjà été réglée en partie (" + regle + " F) : elle reste en différé, pour le même"
                        + " client. Pour changer de client ou de mode de paiement, remboursez d'abord le client.";
            }
        }
        return null;
    }

    public Optional<TPreenregistrementCompteClient> findOptionalCmt(TPreenregistrement preenregistrement) {
        try {
            // ordre explicite (audit D5) : la premiere ligne creee, et non une ligne au hasard
            TypedQuery<TPreenregistrementCompteClient> query = em.createQuery(
                    "SELECT o FROM TPreenregistrementCompteClient o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID =?1 ORDER BY o.dtCREATED",
                    TPreenregistrementCompteClient.class);
            query.setMaxResults(1);
            query.setParameter(1, preenregistrement.getLgPREENREGISTREMENTID());
            return Optional.ofNullable(query.getSingleResult());
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    public Optional checkResumeCaisse(TUser ooTUser) {
        try {
            TypedQuery<TResumeCaisse> q = em.createQuery(
                    "SELECT t FROM TResumeCaisse t WHERE t.lgUSERID.lgUSERID = ?1  AND t.strSTATUT = ?2 ",
                    TResumeCaisse.class);
            q.setParameter(1, ooTUser.getLgUSERID()).setParameter(2, STATUT_IS_USING).setMaxResults(1);
            return Optional.ofNullable(q.getSingleResult());
        } catch (Exception e) {
            LOG.info(e.getLocalizedMessage());
            return Optional.empty();
        }
    }

    @Override
    public boolean checkCaisse(TUser ooTUser) {
        try {
            TypedQuery<TResumeCaisse> q = this.getEm().createQuery(
                    "SELECT t FROM TResumeCaisse t WHERE t.lgUSERID.lgUSERID = ?1  AND t.strSTATUT = ?2 ",
                    TResumeCaisse.class);
            q.setParameter(1, ooTUser.getLgUSERID()).setParameter(2, STATUT_IS_USING).setMaxResults(1);
            return (q.getSingleResult() != null);
        } catch (Exception e) {
            return false;
        }
    }

    private Optional<TRecettes> findRecette(String id) {
        try {
            TypedQuery<TRecettes> query = em.createQuery("SELECT o FROM TRecettes o WHERE o.strREFFACTURE=?1",
                    TRecettes.class);
            query.setParameter(1, id);
            query.setMaxResults(1);
            TRecettes recettes = query.getSingleResult();
            return recettes != null ? Optional.of(recettes) : Optional.empty();
        } catch (Exception e) {

            return Optional.empty();
        }
    }

    private Optional<MvtTransaction> getTransaction(String idVente) {
        try {
            TypedQuery<MvtTransaction> q = this.getEm()
                    .createQuery("SELECT o FROM MvtTransaction o WHERE o.pkey =?1 ", MvtTransaction.class)
                    .setParameter(1, idVente);
            MvtTransaction mt = q.getSingleResult();
            if (mt != null) {
                return Optional.ofNullable(mt);
            }
            return Optional.empty();
        } catch (Exception e) {
            return Optional.empty();
        }

    }

    public MvtTransaction copyTransaction(TUser ooTUser, MvtTransaction cashTransaction, TPreenregistrement newP,
            TPreenregistrement old) {

        if (cashTransaction.getMvtDate().isEqual(LocalDate.now())) {
            cashTransaction.setChecked(Boolean.FALSE);
            em.merge(cashTransaction);
            return addTransactionCopy(ooTUser, old.getLgUSERCAISSIERID(), cashTransaction, newP, LocalDateTime.now(),
                    LocalDate.now());
        } else {
            MvtTransaction newTransaction = new MvtTransaction();
            newTransaction.setUuid(UUID.randomUUID().toString());
            newTransaction.setUser(ooTUser);
            newTransaction.setCreatedAt(LocalDateTime.now());
            newTransaction.setPkey(newP.getLgPREENREGISTREMENTID());
            newTransaction.setPreenregistrement(newP);
            newTransaction.setMvtDate(LocalDate.now());
            newTransaction.setAvoidAmount((-1) * cashTransaction.getAvoidAmount());
            newTransaction.setMontant((-1) * cashTransaction.getMontant());
            newTransaction.setMontantNet((-1) * cashTransaction.getMontantNet());
            newTransaction.setMontantRegle((-1) * cashTransaction.getMontantRegle());
            newTransaction.setMontantRestant((-1) * cashTransaction.getMontantRestant());
            newTransaction.setMontantRemise((-1) * cashTransaction.getMontantRemise());
            newTransaction.setMontantCredit((-1) * cashTransaction.getMontantCredit());
            newTransaction.setMontantPaye((-1) * cashTransaction.getMontantPaye());
            newTransaction.setCategoryTransaction(CategoryTransaction.DEBIT);
            newTransaction.setMontantTva((-1) * cashTransaction.getMontantTva());
            newTransaction.setMarge((-1) * cashTransaction.getMarge());
            newTransaction.setMontantttcug((-1) * cashTransaction.getMontantttcug());
            newTransaction.setMontantnetug((-1) * cashTransaction.getMontantnetug());
            newTransaction.setMargeug((-1) * cashTransaction.getMargeug());
            newTransaction.setMontantTvaUg((-1) * cashTransaction.getMontantTvaUg());
            newTransaction.setChecked(Boolean.TRUE);
            newTransaction.setReference(newP.getStrREF());
            newTransaction.setOrganisme(cashTransaction.getOrganisme());
            newTransaction.settTypeMvtCaisse(cashTransaction.gettTypeMvtCaisse());
            newTransaction.setReglement(cashTransaction.getReglement());
            newTransaction.setTypeTransaction(cashTransaction.getTypeTransaction());
            newTransaction.setCaisse(cashTransaction.getCaisse());
            newTransaction.setMagasin(cashTransaction.getMagasin());
            em.persist(newTransaction);
            return newTransaction;
        }

    }

    private MvtTransaction copyTransactionDatee(TUser ooTUser, MvtTransaction cashTransaction, TPreenregistrement newP,
            TPreenregistrement old, LocalDateTime effet) {
        cashTransaction.setChecked(Boolean.FALSE);
        em.merge(cashTransaction);
        return addTransactionCopy(ooTUser, old.getLgUSERCAISSIERID(), cashTransaction, newP, effet,
                effet.toLocalDate());
    }

    private void cloneVenteExclus(VenteExclus exclus, TPreenregistrement p, MvtTransaction newTransaction) {
        try {
            int i = -1;
            VenteExclus clone = (VenteExclus) exclus.clone();
            clone.setMontantPaye(exclus.getMontantPaye() * i);
            clone.setMontantRegle(exclus.getMontantRegle() * i);
            clone.setMontantClient(exclus.getMontantClient() * i);
            clone.setMontantRemise(exclus.getMontantRemise() * i);
            clone.setMontantVente(exclus.getMontantVente() * i);
            clone.setMontantTiersPayant(exclus.getMontantTiersPayant() * i);
            clone.setMvtTransactionKey(newTransaction.getUuid());
            clone.setStatus(Statut.DELETE);
            clone.setPreenregistrement(p);
            clone.setId(UUID.randomUUID().toString());
            em.persist(clone);
        } catch (CloneNotSupportedException e) {
            LOG.log(Level.SEVERE, null, e);
        }

    }

    private Typemvtproduit findTypeMvtProduitById(String id) {
        return getEm().find(Typemvtproduit.class, id);
    }

    /**
     * @param effet
     *            null : annulation du jour (regle historique) ; sinon instant d'effet (jour de la vente) d'une
     *            annulation datee : toutes ses ecritures sont redatees, comme une annulation faite ce jour-la.
     */
    private JSONObject annulerVente(TUser ooTUser, TPreenregistrement tp, LocalDateTime effet) throws JSONException {
        EntityManager emg = this.getEm();
        JSONObject json = new JSONObject();
        final boolean checked = tp.getChecked();
        // annulation datee : meme jour que la vente par construction, pas d'instantane d'« annulation anterieure »
        final boolean sameDate = effet != null
                || DateConverter.convertDateToLocalDate(tp.getDtUPDATED()).isEqual(LocalDate.now());
        String ref = "";
        try {

            if (!checkResumeCaisse(ooTUser).isPresent()) {
                json.put("success", false);
                json.put("msg", "Désolé votre caisse est fermée. Veuillez l'ouvrir avant de proceder à l'annulation");
                return json;
            }
            if (tp.getStrTYPEVENTE().equals(VENTE_ASSURANCE) && !canCancelCompteClientPreenregistrement(tp)) {
                json.put("success", false);
                json.put("msg", "Désolé la vente a été facturée");
                return json;

            }
            String motifStock = controleAnnulationVente(tp);
            if (motifStock != null) {
                json.put("success", false);
                json.put("venteSansSortieStock", true);
                json.put("msg", motifStock);
                return json;
            }

            Optional<TRecettes> oprectte = findRecette(tp.getLgPREENREGISTREMENTID());
            List<TPreenregistrementDetail> preenregistrementDetails = getItems(tp);
            /*
             * Audit N1 (reproduit le 25/10) : un produit sans ligne de stock dans l'emplacement de la vente faisait
             * echouer l'annulation EN COURS de route ; la vente restait annulee et la caisse contre-passee, le stock a
             * moitie rendu. Controle avant toute ecriture.
             */
            TEmplacement emplacementAnnulation = ContexteVenteDepot.emplacementDeVente(tp, ooTUser);
            for (TPreenregistrementDetail d : preenregistrementDetails) {
                if (findStock(d.getLgFAMILLEID().getLgFAMILLEID(), emplacementAnnulation) == null) {
                    json.put("success", false);
                    json.put("msg", "Annulation impossible : le produit " + d.getLgFAMILLEID().getStrNAME()
                            + " n'a pas de ligne de stock dans l'emplacement de la vente.");
                    return json;
                }
            }
            String idVente = tp.getLgPREENREGISTREMENTID();
            verrouillerCautions(tp, ooTUser, null);
            TPreenregistrement newItem = clonePrevente(ooTUser, tp);
            ref = newItem.getLgPREENREGISTREMENTID();

            LongAdder montantRestant = new LongAdder();
            // audit D5 : toutes les lignes de dette actives de la vente (des doublons existent dans les donnees)
            findCmtsActives(tp).forEach(cp -> {
                montantRestant.add(valeur(cp.getIntPRICERESTE()));
                cp.setIntPRICE(0);
                cp.setIntPRICERESTE(0);
                cp.setStrSTATUT(STATUT_DELETE);
                cp.setDtUPDATED(new Date());
                emg.merge(cp);
            });
            if (tp.getStrTYPEVENTE().equals(VENTE_ASSURANCE)) {
                copyPreenregistrementCompteTp(newItem, idVente, ooTUser);

            }

            getTransaction(idVente).ifPresent(tr -> {

                // annulation datee : contre-passation complete du jour de la vente (montantVerse compris, Codex 16/12)
                MvtTransaction cpyMvt = effet != null ? copyTransactionDatee(ooTUser, tr, newItem, tp, effet)
                        : copyTransaction(ooTUser, tr, newItem, tp);
                findByVenteId(tp.getLgPREENREGISTREMENTID()).ifPresent(venteExclus -> {
                    venteExclus.setStatus(Statut.DELETE);
                    this.getEm().merge(venteExclus);
                    cloneVenteExclus(venteExclus, newItem, cpyMvt);

                });
                if (!checkResumeCaisse(tp.getLgUSERCAISSIERID()).isPresent()) {
                    createAnnulationRecette(tp, tr, ooTUser);
                }
                if (!sameDate) {
                    createAnnulleSnapshot(tp, montantRestant.intValue(), tr.getMontantPaye(), ooTUser,
                            tr.getReglement());
                }
            });
            copyVenteReglement(this.venteReglementService.getByVenteId(tp.getLgPREENREGISTREMENTID()), newItem);
            oprectte.ifPresent(re -> copyRecette(newItem, re, ooTUser));

            getClientTiersPayents(tp.getLgPREENREGISTREMENTID()).forEach(cpClient -> {
                cpClient.setStrSTATUT(STATUT_DELETE);
                cpClient.setDtUPDATED(new Date());
                emg.merge(cpClient);
                if (partSurCaution(tp, cpClient.getLgCOMPTECLIENTTIERSPAYANTID())) {
                    return;
                }
                TTiersPayant p = cpClient.getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID();
                if (p.getToBeExclude() || p.getIsDepot()) {
                    payantExclusService.updateTiersPayantAccount(p, (-1) * cpClient.getIntPRICE());
                } else {
                    // audit CR-01 (reproduit le 25/10) : l'annulation AJOUTAIT la part a l'encours (564 -> 1 128)
                    EncoursTiersPayant.retirer(getEm(), cpClient.getLgCOMPTECLIENTTIERSPAYANTID(),
                            valeur(cpClient.getIntPRICE()));
                }

            });
            // L'annulation remet le stock la ou la vente l'avait pris : le depot d'extension si la vente s'y est
            // jouee, l'emplacement de l'operateur sinon (regle historique).
            TEmplacement emplacement = ContexteVenteDepot.emplacementDeVente(tp, ooTUser);
            final Typemvtproduit typemvtproduit = checked ? findTypeMvtProduitById(ANNULATION_DE_VENTE)
                    : findTypeMvtProduitById(TMVTP_ANNUL_VENTE_DEPOT_EXTENSION);
            preenregistrementDetails.forEach(e -> {
                TPreenregistrementDetail newCopieItem = cloneDetailVente(ooTUser, e, newItem);
                TFamille oFamille = e.getLgFAMILLEID();
                updateNbreVenteApresAnnulation(oFamille, ooTUser, newCopieItem.getIntQUANTITY());
                TFamilleStock familleStock = findStock(oFamille.getLgFAMILLEID(), emplacement);
                int initStock = familleStock.getIntNUMBERAVAILABLE();
                familleStock.setIntUG(familleStock.getIntUG() - newCopieItem.getIntUG());
                mouvementProduitService.saveMvtProduit(newCopieItem.getIntPRICEUNITAIR(), newCopieItem, typemvtproduit,
                        oFamille, ooTUser, emplacement, newCopieItem.getIntQUANTITY(), initStock,
                        initStock - newCopieItem.getIntQUANTITY(), newCopieItem.getValeurTva(), checked, e.getIntUG());

                updateReelStockApresAnnulation(familleStock, newCopieItem.getIntQUANTITY());
                if (!tp.getPkBrand().isEmpty()) {
                    updateReelStockAnnulationDepot(oFamille, newCopieItem.getIntQUANTITY(), tp.getPkBrand());

                }

            });

            if (effet != null) {
                daterAnnulationALaVente(tp, newItem, effet);
            }
            String desc = "Annulation de la [ " + tp.getStrREF() + " montant  " + tp.getIntPRICE() + " ] par "
                    + ooTUser.getStrFIRSTNAME() + " " + ooTUser.getStrLASTNAME()
                    + (effet == null ? "" : " à la date de la vente ("
                            + effet.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")) + ")");
            logService.updateItem(ooTUser, tp.getStrREF(), desc, TypeLog.ANNULATION_DE_VENTE, tp);

            Map<String, Object> donneesMap = new HashMap<>();
            donneesMap.put(NotificationUtils.ITEM_KEY.getId(), tp.getStrREF());
            donneesMap.put(NotificationUtils.DATE.getId(), DateCommonUtils.formatDate(tp.getDtCREATED()));
            donneesMap.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.ANNULATION_DE_VENTE.getValue());
            donneesMap.put(NotificationUtils.USER.getId(), ooTUser.getStrFIRSTNAME() + " " + ooTUser.getStrLASTNAME());
            donneesMap.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
            donneesMap.put(NotificationUtils.MONTANT.getId(), NumberUtils.formatIntToString(tp.getIntPRICE()));
            createNotification(desc, TypeNotification.MODIFICATION_VENTE, ooTUser, donneesMap,
                    tp.getLgPREENREGISTREMENTID());
            // plan du 06/11, point 5.1 : le prix pose par cette vente reste sur la fiche, l'annulation est notee
            prixReferenceService.noterAnnulationVente(tp.getLgPREENREGISTREMENTID());

            json.put("success", true);
            json.put("msg", "L'opération effectuée avec success");
            json.put("ref", newItem.getLgPREENREGISTREMENTID());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            // audit N1 : une annulation qui echoue ne laisse aucune ecriture (vente annulee, caisse contre-passee...)
            annulerClotureIncomplete();
            json.put("success", false);
            json.put("msg", "Erreur annulation de la vente ");
            json.put("ref", ref);

        }
        return json;

    }

    /**
     * Annulation datee : redate a l'instant d'effet (jour de la vente) tout ce que l'annulation vient d'ecrire, et la
     * neutralise comme une annulation du jour meme (vente et contre-passation non comptees, checked = 0, comme le fait
     * copyTransaction le jour de la vente). Meme procede que daterModificationALaVenteDOrigine.
     */
    private void daterAnnulationALaVente(TPreenregistrement tp, TPreenregistrement annulation, LocalDateTime effet) {
        EntityManager emg = getEm();
        emg.flush();
        java.sql.Timestamp instant = java.sql.Timestamp.valueOf(effet);
        java.sql.Date jour = java.sql.Date.valueOf(effet.toLocalDate());
        String idA = annulation.getLgPREENREGISTREMENTID();
        String idV = tp.getLgPREENREGISTREMENTID();
        emg.createNativeQuery("UPDATE t_preenregistrement SET dt_CREATED = ?1, dt_UPDATED = ?1, checked = 0"
                + " WHERE lg_PREENREGISTREMENT_ID = ?2").setParameter(1, instant).setParameter(2, idA).executeUpdate();
        emg.createNativeQuery("UPDATE t_preenregistrement SET dt_ANNULER = ?1 WHERE lg_PREENREGISTREMENT_ID = ?2")
                .setParameter(1, instant).setParameter(2, idV).executeUpdate();
        emg.createNativeQuery("UPDATE t_preenregistrement_detail SET dt_CREATED = ?1, dt_UPDATED = ?1"
                + " WHERE lg_PREENREGISTREMENT_ID = ?2").setParameter(1, instant).setParameter(2, idA).executeUpdate();
        emg.createNativeQuery("UPDATE mvttransaction SET createdAt = ?1, mvtdate = ?2, checked = 0 WHERE pkey = ?3")
                .setParameter(1, instant).setParameter(2, jour).setParameter(3, idA).executeUpdate();
        emg.createNativeQuery("UPDATE mvttransaction SET checked = 0 WHERE pkey = ?1").setParameter(1, idV)
                .executeUpdate();
        emg.createNativeQuery("UPDATE t_recettes SET dt_CREATED = ?1, dt_UPDATED = ?1 WHERE str_REF_FACTURE = ?2")
                .setParameter(1, instant).setParameter(2, idA).executeUpdate();
        emg.createNativeQuery("UPDATE hmvtproduit h JOIN t_preenregistrement_detail d"
                + " ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID"
                + " SET h.mvtdate = ?1, h.createdAt = ?2 WHERE d.lg_PREENREGISTREMENT_ID = ?3").setParameter(1, jour)
                .setParameter(2, instant).setParameter(3, idA).executeUpdate();
        emg.createNativeQuery("UPDATE vente_exclu SET mvtDate = ?1, created_at = ?2 WHERE preenregistrement_id = ?3")
                .setParameter(1, jour).setParameter(2, instant).setParameter(3, idA).executeUpdate();
        emg.createNativeQuery("UPDATE vente_reglement SET mvtDate = ?1 WHERE vente_id = ?2").setParameter(1, instant)
                .setParameter(2, idA).executeUpdate();
        emg.createNativeQuery("UPDATE t_preenregistrement_compte_client_tiers_payent SET dt_CREATED = ?1,"
                + " dt_UPDATED = ?1 WHERE lg_PREENREGISTREMENT_ID = ?2").setParameter(1, instant).setParameter(2, idA)
                .executeUpdate();
        // les entites gerees relisent la base : un flush ulterieur ne remet pas les anciennes dates
        emg.refresh(annulation);
        emg.refresh(tp);
    }

    /** Trace de l'annulation datee : qui, date reelle de saisie, date d'effet, motif. Aucun journal du motif. */
    private void tracerAnnulationDatee(TPreenregistrement vente, String annulationId, TUser user, LocalDateTime effet,
            String motif) {
        getEm().createNativeQuery("INSERT INTO t_annulation_datee (id, vente_id, annulation_id, user_id, dt_saisie,"
                + " date_effet, motif) VALUES (?1, ?2, ?3, ?4, NOW(), ?5, ?6)")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, vente.getLgPREENREGISTREMENTID())
                .setParameter(3, annulationId).setParameter(4, user.getLgUSERID())
                .setParameter(5, java.sql.Timestamp.valueOf(effet))
                .setParameter(6, motif.length() > 255 ? motif.substring(0, 255) : motif).executeUpdate();
    }

    private Optional<VenteExclus> findByVenteId(String venteId) {
        try {
            return Optional.ofNullable(this.getEm()
                    .createQuery("SELECT o FROM VenteExclus o WHERE o.preenregistrement.lgPREENREGISTREMENTID=?1",
                            VenteExclus.class)
                    .setParameter(1, venteId).setMaxResults(1).getSingleResult());
        } catch (Exception e) {
            LOG.log(Level.INFO, null, e.getLocalizedMessage());
            return Optional.empty();
        }
    }

    private void createAnnulationRecette(TPreenregistrement tp, MvtTransaction mvtTransaction, TUser user) {
        AnnulationRecette annulationRecette = new AnnulationRecette();
        annulationRecette.setCaissier(tp.getLgUSERCAISSIERID());
        annulationRecette.setUser(user);
        annulationRecette.setMontantPaye(mvtTransaction.getMontantPaye());
        annulationRecette.setMontantRegle(mvtTransaction.getMontantRegle());
        annulationRecette.setPreenregistrement(tp);
        annulationRecette.setMontantTiersPayant(mvtTransaction.getMontantCredit());
        annulationRecette.setMontantVente(mvtTransaction.getMontantNet());
        annulationRecette.setMvtDate(DateConverter.convertDateToLocalDate(tp.getDtUPDATED()));
        this.getEm().persist(annulationRecette);
    }

    public TPreenregistrementDetail cloneDetailVente(TUser ooTUser, TPreenregistrementDetail tp, TPreenregistrement p) {
        TPreenregistrementDetail newItem = new TPreenregistrementDetail();
        newItem.setLgPREENREGISTREMENTDETAILID(UUID.randomUUID().toString());
        newItem.setLgPREENREGISTREMENTID(p);
        newItem.setIntPRICE((-1) * tp.getIntPRICE());
        newItem.setIntQUANTITY((-1) * tp.getIntQUANTITY());
        newItem.setIntQUANTITYSERVED((-1) * tp.getIntQUANTITYSERVED());
        newItem.setMontantTva((-1) * tp.getMontantTva());
        newItem.setDtCREATED(new Date());
        newItem.setStrSTATUT(STATUT_IS_CLOSED);
        newItem.setDtUPDATED(newItem.getDtCREATED());
        newItem.setBoolACCOUNT(tp.getBoolACCOUNT());
        newItem.setLgFAMILLEID(tp.getLgFAMILLEID());

        newItem.setIntPRICEUNITAIR(tp.getIntPRICEUNITAIR());
        newItem.setValeurTva(tp.getValeurTva());
        newItem.setIntUG((-1) * tp.getIntUG());
        newItem.setIntPRICEOTHER(tp.getIntPRICEOTHER());
        newItem.setIntPRICEDETAILOTHER(tp.getIntPRICEDETAILOTHER());
        newItem.setIntFREEPACKNUMBER(tp.getIntFREEPACKNUMBER());
        newItem.copierPromotion(tp);
        newItem.setIntPRICEREMISE((-1) * tp.getIntPRICEREMISE());
        newItem.setIntAVOIR((-1) * tp.getIntAVOIR());
        newItem.setIntAVOIRSERVED((-1) * tp.getIntQUANTITYSERVED());
        newItem.setBISAVOIR(tp.getBISAVOIR());
        newItem.setPrixAchat(tp.getPrixAchat());
        newItem.setMontantTvaUg((-1) * tp.getMontantTvaUg());
        clonePrixReferenceVente(tp, newItem);
        em.persist(newItem);
        return newItem;
    }

    public TPreenregistrement clonePrevente(TUser ooTUser, TPreenregistrement tp) {
        TPreenregistrement newTp = new TPreenregistrement();
        newTp.setLgPREENREGISTREMENTID(UUID.randomUUID().toString());
        newTp.setLgUSERID(ooTUser);
        newTp.setCaution(tp.getCaution());
        newTp.setIntPRICEREMISE((-1) * tp.getIntPRICEREMISE());
        newTp.setStrSTATUTVENTE(tp.getStrSTATUTVENTE());
        newTp.setIntACCOUNT((-1) * tp.getIntACCOUNT());
        newTp.setIntREMISEPARA((-1) * tp.getIntREMISEPARA());
        newTp.setIntPRICE((-1) * tp.getIntPRICE());
        newTp.setIntPRICEOTHER((-1) * tp.getIntPRICEOTHER());
        newTp.setIntCUSTPART((-1) * tp.getIntCUSTPART());
        newTp.setMontantTva((-1) * tp.getMontantTva());
        newTp.setDtCREATED(new Date());
        newTp.setDtUPDATED(newTp.getDtCREATED());
        newTp.setLgPARENTID(tp.getLgPREENREGISTREMENTID());
        newTp.setStrSTATUT(STATUT_IS_CLOSED);
        newTp.setLgUSERVENDEURID(tp.getLgUSERVENDEURID());
        newTp.setLgUSERCAISSIERID(tp.getLgUSERCAISSIERID());
        newTp.setBISAVOIR(tp.getBISAVOIR());
        newTp.setBISCANCEL(tp.getBISCANCEL());
        newTp.setLgNATUREVENTEID(tp.getLgNATUREVENTEID());
        newTp.setLgREMISEID(tp.getLgREMISEID());
        newTp.setStrREFTICKET(DateConverter.getShortId(10));
        newTp.setLgTYPEVENTEID(tp.getLgTYPEVENTEID());
        newTp.setStrTYPEVENTE(tp.getStrTYPEVENTE());
        newTp.setStrSTATUTVENTE(tp.getStrSTATUTVENTE());
        newTp.setStrFIRSTNAMECUSTOMER(tp.getStrFIRSTNAMECUSTOMER());
        newTp.setStrREFBON(tp.getStrREFBON());
        newTp.setStrPHONECUSTOME(tp.getStrPHONECUSTOME());
        newTp.setStrLASTNAMECUSTOMER(tp.getStrLASTNAMECUSTOMER());
        newTp.setStrNUMEROSECURITESOCIAL(tp.getStrNUMEROSECURITESOCIAL());
        newTp.setStrINFOSCLT(tp.getStrINFOSCLT());
        newTp.setIntSENDTOSUGGESTION(0);
        newTp.setPkBrand(tp.getPkBrand());
        newTp.setClient(tp.getClient());
        newTp.setAyantDroit(tp.getAyantDroit());
        newTp.setLgREGLEMENTID(tp.getLgREGLEMENTID());
        newTp.setLgPREENGISTREMENTANNULEID(tp.getLgPREENREGISTREMENTID());
        newTp.setMedecin(tp.getMedecin());
        newTp.setEmplacementVente(tp.getEmplacementVente());
        newTp.setStrREF(
                buildRef(LocalDate.now(), ContexteVenteDepot.emplacementDeNumerotation(newTp, ooTUser)).getReference());
        tp.setBISCANCEL(true);
        tp.setDtANNULER(newTp.getDtCREATED());
        tp.setLgUSERID(ooTUser);
        newTp.setChecked(Boolean.FALSE);
        tp.setChecked(Boolean.FALSE);
        LocalDate dateVente = DateConverter.convertDateToLocalDate(tp.getDtCREATED());
        if (!dateVente.isEqual(LocalDate.now())) {
            newTp.setChecked(Boolean.TRUE);
        }
        newTp.setMargeug((-1) * tp.getMargeug());
        newTp.setMontantnetug((-1) * tp.getMontantnetug());
        newTp.setMontantttcug((-1) * tp.getMontantttcug());
        newTp.setMontantTvaUg((-1) * tp.getMontantTvaUg());

        em.merge(tp);
        em.persist(newTp);
        return newTp;
    }

    private void clonePrixReferenceVente(TPreenregistrementDetail tp, TPreenregistrementDetail newItem) {

    }

    /**
     * Ordre unique des verrous d'une operation sur une caution, a la cloture comme a l'annulation : la vente, la vente
     * reprise (annulee, ou remplacee par une modification), les articles et leur stock, les cautions par identifiant,
     * puis le compteur du jour. A appeler une seule fois par operation, avant toute ecriture sur une caution : le solde
     * est relu en base. Sans caution, rien n'est lu ni verrouille.
     *
     * @param reprise
     *            vente dont le stock et la part de caution sont rendus, null pour une vente nouvelle
     * @param nouvelle
     *            vente qui prend sa part sur sa caution, null pour une annulation
     */
    private void verrouillerCautions(TPreenregistrement reprise, TUser operateur, TPreenregistrement nouvelle) {
        java.util.Map<String, Caution> cautions = new java.util.TreeMap<>();
        for (TPreenregistrement vente : new TPreenregistrement[] { reprise, nouvelle }) {
            if (vente != null && vente.getCaution() != null) {
                cautions.put(vente.getCaution().getId(), vente.getCaution());
            }
        }
        if (cautions.isEmpty()) {
            return;
        }
        if (reprise != null) {
            getEm().lock(reprise, LockModeType.PESSIMISTIC_WRITE);
            mvtProduitService.verrouillerArticles(getItems(reprise),
                    ContexteVenteDepot.emplacementDeVente(reprise, operateur));
        }
        cautions.values().forEach(cautionTiersPayantService::verrouiller);
    }

    public void copyPreenregistrementCompteTp(TPreenregistrement preenregistrement, String oldPreenregistrement,
            TUser o) {
        List<TPreenregistrementCompteClientTiersPayent> clientTiersPayents = getClientTiersPayents(
                oldPreenregistrement);
        for (TPreenregistrementCompteClientTiersPayent a : clientTiersPayents) {
            TCompteClientTiersPayant cltP = a.getLgCOMPTECLIENTTIERSPAYANTID();
            TPreenregistrementCompteClientTiersPayent newCtp = new TPreenregistrementCompteClientTiersPayent();
            newCtp.setLgPREENREGISTREMENTCOMPTECLIENTPAYENTID(UUID.randomUUID().toString());
            newCtp.setLgPREENREGISTREMENTID(preenregistrement);
            newCtp.setIntPRICE(a.getIntPRICE() * (-1));
            newCtp.setLgUSERID(o);
            newCtp.setStrSTATUT(STATUT_DELETE);
            newCtp.setDtCREATED(new Date());
            newCtp.setDtUPDATED(newCtp.getDtCREATED());
            newCtp.setLgCOMPTECLIENTTIERSPAYANTID(cltP);
            newCtp.setStrREFBON(a.getStrREFBON());
            newCtp.setDblQUOTACONSOVENTE(a.getDblQUOTACONSOVENTE());
            newCtp.setIntPERCENT(a.getIntPERCENT());
            newCtp.setIntPRICERESTE(0);
            newCtp.setStrSTATUTFACTURE(a.getStrSTATUTFACTURE());
            newCtp.setStrLASTTRANSACTION(a.getStrLASTTRANSACTION());
            em.persist(newCtp);

            TCompteClient oTCompteClient = cltP.getLgCOMPTECLIENTID();
            if (oTCompteClient != null && cltP.getDblPLAFOND() != null && cltP.getDblPLAFOND() != 0) {
                cltP.setDblQUOTACONSOMENSUELLE(
                        (cltP.getDblQUOTACONSOMENSUELLE() != null ? cltP.getDblQUOTACONSOMENSUELLE() : 0)
                                + newCtp.getIntPRICE());
                cltP.setDtUPDATED(new Date());
                em.merge(cltP);
            }
            if (oTCompteClient != null && oTCompteClient.getDblPLAFOND() != null
                    && oTCompteClient.getDblPLAFOND() != 0) {
                oTCompteClient.setDblQUOTACONSOMENSUELLE((oTCompteClient.getDblQUOTACONSOMENSUELLE() != null
                        ? oTCompteClient.getDblQUOTACONSOMENSUELLE() : 0) + newCtp.getIntPRICE());
                oTCompteClient.setDtUPDATED(new Date());
                em.merge(oTCompteClient);
            }
            Caution caution = preenregistrement.getCaution();
            if (Objects.nonNull(caution)) {
                this.cautionTiersPayantService.updateCaution(caution, newCtp.getIntPRICE());
            }

        }

    }

    private List<TPreenregistrementCompteClientTiersPayent> getClientTiersPayents(String preenregistrement) {
        try {
            TypedQuery<TPreenregistrementCompteClientTiersPayent> tq = em.createQuery(
                    "SELECT o FROM TPreenregistrementCompteClientTiersPayent o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID =?1",
                    TPreenregistrementCompteClientTiersPayent.class);
            tq.setParameter(1, preenregistrement);
            return tq.getResultList();
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    private List<TPreenregistrementDetail> getItems(TPreenregistrement tp) {

        try {

            TypedQuery<TPreenregistrementDetail> q = em.createQuery(
                    "SELECT t FROM TPreenregistrementDetail t WHERE  t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1",
                    TPreenregistrementDetail.class).setParameter(1, tp.getLgPREENREGISTREMENTID());

            return q.getResultList();

        } catch (Exception ex) {
            return Collections.emptyList();
        }

    }

    private Optional<TParameters> findParamettre(String keyParam) {
        try {
            return Optional.ofNullable(getEm().find(TParameters.class, keyParam));
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private void findParamettreTakeIntoAccount(String keyParam) {
        if (KEY_TAKE_INTO_ACCOUNT == null) {
            try {
                var param = getEm().find(TParameters.class, keyParam);
                KEY_TAKE_INTO_ACCOUNT = Integer.parseInt(param.getStrVALUE().trim()) == 1;
            } catch (NumberFormatException e) {
                KEY_TAKE_INTO_ACCOUNT = false;
            }
        }

    }

    private void createAnnulleSnapshot(TPreenregistrement preenregistrement, int montantRestant, Integer montantPaye,
            TUser o, TTypeReglement tTypeReglement) {
        AnnulationSnapshot as = new AnnulationSnapshot();
        as.setMontant(preenregistrement.getIntPRICE());
        as.setMontantPaye(Math.abs(montantPaye));
        as.setDateOp(new Date());
        as.setReglement(tTypeReglement);
        as.setEmplacement(ContexteVenteDepot.emplacementDeVente(preenregistrement, o));
        as.setPreenregistrement(preenregistrement);
        as.setRemise(preenregistrement.getIntPRICEREMISE());
        as.setUser(o);
        as.setMontantTP(0);
        as.setMontantRestant(montantRestant);
        as.setCaissier(preenregistrement.getLgUSERCAISSIERID());
        if (preenregistrement.getStrTYPEVENTE().equals(VENTE_ASSURANCE)) {
            // part des organismes = prix - remise - part du client (audit CR-05 : la remise etait comptee a l'envers)
            as.setMontantTP(valeur(preenregistrement.getIntPRICE()) - valeur(preenregistrement.getIntPRICEREMISE())
                    - partDueParLeClient(preenregistrement));
        }
        getEm().persist(as);
    }

    private void copyRecette(TPreenregistrement newPreen, TRecettes old, TUser o) {
        TRecettes tr = old;
        LOG.log(Level.INFO, "tr {0} ", new Object[] { tr });
        tr.setLgUSERID(o);
        tr.setDtCREATED(newPreen.getDtUPDATED());
        tr.setDtUPDATED(newPreen.getDtUPDATED());
        tr.setStrCREATEDBY(o.getStrLOGIN());
        tr.setStrREFFACTURE(newPreen.getLgPREENREGISTREMENTID());
        tr.setIntAMOUNT((-1) * old.getIntAMOUNT());
        tr.setIdRecette(UUID.randomUUID().toString());
        getEm().detach(old);
        getEm().persist(tr);
    }

    public void updateFamilleStockApresAnnulation(int qty, TFamilleStock familleStock) {
        familleStock.setIntNUMBERAVAILABLE(familleStock.getIntNUMBERAVAILABLE() - qty);
        familleStock.setIntNUMBER(familleStock.getIntNUMBERAVAILABLE());
        familleStock.setDtUPDATED(new Date());
        getEm().merge(familleStock);
        lotService.pickLot(familleStock.getLgFAMILLEID().getLgFAMILLEID(), qty);

    }

    public void updateStockApresAnnulation(TFamilleStock familleStock, int qty) {

        updateFamilleStockApresAnnulation(qty, familleStock);
    }

    public void updateNbreVenteApresAnnulation(TFamille famille, TUser ooTUser, int qty) {
        famille.setIntNOMBREVENTES((famille.getIntNOMBREVENTES() != null ? famille.getIntNOMBREVENTES() + qty : 0));
        famille.setDtLASTMOUVEMENT(new Date());
        getEm().merge(famille);
    }

    public boolean updateReelStockApresAnnulation(TFamilleStock familleStock, int qty) {
        try {

            updateStockApresAnnulation(familleStock, qty);
            return true;
        } catch (Exception e) {
            return false;
        }

    }

    public void updateReelStockAnnulationDepot(TFamille famille, int qte, String empl) {
        try {
            TEmplacement emplacement = em.find(TEmplacement.class, empl);
            TFamilleStock familleStock = findStock(famille.getLgFAMILLEID(), emplacement);
            familleStock.setIntNUMBERAVAILABLE(familleStock.getIntNUMBERAVAILABLE() + qte);
            familleStock.setIntNUMBER(familleStock.getIntNUMBER());
            familleStock.setDtUPDATED(new Date());
            em.merge(familleStock);
        } catch (Exception e) {
        }

    }

    public TFamilleStock findStock(String oTFamille, TEmplacement emplacement) {

        try {
            TypedQuery<TFamilleStock> query = em.createQuery(
                    "SELECT t FROM TFamilleStock t WHERE  t.lgFAMILLEID.lgFAMILLEID = ?1 AND t.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2",
                    TFamilleStock.class);
            query.setParameter(1, oTFamille);
            query.setParameter(2, emplacement.getLgEMPLACEMENTID());
            query.setMaxResults(1);
            TFamilleStock familleStock = query.getSingleResult();

            return familleStock;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }

    }

    private Optional<TAyantDroit> findAyantDroit(String id) {
        if (StringUtils.isBlank(id)) {
            // find(null) marquerait la transaction pour annulation : la cloture serait perdue sans message (audit N8)
            return Optional.empty();
        }
        try {
            TAyantDroit ayantDroit = this.getEm().find(TAyantDroit.class, id);

            return Optional.ofNullable(ayantDroit);
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    /**
     * Centre de support, V2 : telephone recopie sur la vente (str_PHONE_CUSTOME, 20 caracteres dans plusieurs
     * officines). Le telephone du client ; a defaut, l'ancien champ « adresse » s'il porte un numero (la caisse y range
     * le numero des clients standards) ; jamais une adresse postale, qui faisait echouer la vente (« Data too long »).
     */
    static String telephoneVente(TClient c) {
        if (c == null) {
            return null;
        }
        String t = StringUtils.trimToNull(c.getStrTELEPHONE());
        if (t == null) {
            String a = StringUtils.trimToNull(c.getStrADRESSE());
            t = a != null && a.matches("[0-9+ ().-]+") && a.replaceAll("\\D", "").length() >= 6 ? a : null;
        }
        return StringUtils.trimToNull(StringUtils.left(t, 20));
    }

    private Optional<TClient> findClientById(String id) {
        if (StringUtils.isEmpty(id)) {
            return Optional.empty();
        }
        try {
            return Optional.ofNullable(getEm().find(TClient.class, id));
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    /* plan du 14/12, point 8 : comptes client tiers payant et tiers payants d'une demande */
    private static java.util.List<String> comptesTp(java.util.List<TiersPayantParams> tps) {
        return tps == null ? java.util.Collections.emptyList() : tps.stream().filter(java.util.Objects::nonNull)
                .map(TiersPayantParams::getCompteTp).collect(java.util.stream.Collectors.toList());
    }

    private static java.util.List<String> idsTp(java.util.List<TiersPayantParams> tps) {
        return tps == null ? java.util.Collections.emptyList() : tps.stream().filter(java.util.Objects::nonNull)
                .map(TiersPayantParams::getLgTIERSPAYANTID).collect(java.util.stream.Collectors.toList());
    }

    @Override
    public JSONObject createPreVenteVo(SalesParams salesParams) {
        salesParams.setUserId(this.sessionHelperService.getCurrentUser());
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            if (salesParams.getTierspayants().isEmpty() && !salesParams.isDepot()) {
                json.put("success", false).put("msg", "Veuillez ajouter au moins un tiers-payant à la vente");
                return json;
            }
            /* plan du 14/12, point 8 : client ou tiers payant interdit de service */
            String interdit = InterdictionServir.verifier(emg, null, salesParams.getClientId(),
                    comptesTp(salesParams.getTierspayants()), idsTp(salesParams.getTierspayants()));
            if (interdit != null) {
                return json.put("success", false).put("msg", interdit).put("codeError", InterdictionServir.CODE);
            }
            if (refuserQuantiteNonPositive(json, salesParams.getQte())) {
                return json;
            }
            if (refuserSansLigneDeStock(json, salesParams.getProduitId(), emplacementDeSaisie(salesParams))) {
                return json;
            }
            if (!forcerStock(salesParams.getQte(), salesParams.getProduitId(), emplacementDeSaisie(salesParams))) {
                return json.put("success", false).put("msg", "Impossible de forcer le stock « voir le gestionnaire »");
            }
            if (refuserQuantiteDetailInvendable(json, salesParams.getProduitId(), salesParams.getQte(),
                    emplacementDeSaisie(salesParams))) {
                return json;
            }
            Pair<TPreenregistrement, TPreenregistrementDetail> pair = initVente(salesParams, false);
            TPreenregistrement preenregistrement = pair.getKey();
            TPreenregistrementDetail dp = pair.getRight();
            findClientById(salesParams.getClientId()).ifPresent(c -> {
                preenregistrement.setStrFIRSTNAMECUSTOMER(c.getStrFIRSTNAME());
                preenregistrement.setStrLASTNAMECUSTOMER(c.getStrLASTNAME());
                preenregistrement.setStrPHONECUSTOME(telephoneVente(c));
                preenregistrement.setClient(c);
            });
            if (!salesParams.isDepot()) {
                preenregistrement.setStrTYPEVENTE(VENTE_ASSURANCE);
                if (!salesParams.getTypeVenteId().equals(VENTE_AVEC_CARNET)) {
                    findAyantDroit(salesParams.getAyantDroitId()).ifPresent(a -> {
                        preenregistrement.setStrFIRSTNAMECUSTOMER(a.getStrFIRSTNAME());
                        preenregistrement.setStrLASTNAMECUSTOMER(a.getStrLASTNAME());
                        preenregistrement.setAyantDroit(a);
                    });

                }
                preenregistrement.setPkBrand("");
                if (!salesParams.isDevis()) {
                    preenregistrement.setStrREF(
                            buildRefTmp(LocalDate.now(), emplacementDeNumerotation(salesParams)).getReferenceTemp());
                    emg.persist(preenregistrement);
                    createPreenregistrementTierspayant(salesParams.getTierspayants(), preenregistrement);

                } else {
                    preenregistrement.setStrREF(
                            buildRefDevis(LocalDate.now(), emplacementDeNumerotation(salesParams)).getReference());
                    preenregistrement.setStrREFBON(salesParams.getBonRef());
                    preenregistrement.setStrREFTICKET(DateConverter.getShortId(10));
                    emg.persist(preenregistrement);
                    List<TCompteClientTiersPayant> clientTiersPayants = findCompteClientTierspayantByClientId(
                            salesParams.getClientId(), emg);
                    for (TCompteClientTiersPayant fda : clientTiersPayants) {
                        createTPreenregistrementCompteClientTiersPayent(preenregistrement, fda, 100,
                                salesParams.getBonRef());
                    }

                }
            } else {
                TEmplacement emplacement = emg.find(TEmplacement.class, salesParams.getEmplacementId());
                preenregistrement.setPkBrand(emplacement.getLgEMPLACEMENTID());
                preenregistrement.setLgREMISEID(salesParams.getRemiseDepot() + "");
                preenregistrement.setIntPRICEREMISE(
                        calculRemiseDepot(preenregistrement.getIntPRICE(), salesParams.getRemiseDepot()));
                preenregistrement
                        .setStrTYPEVENTE((salesParams.getTypeDepoId().equals("1") ? VENTE_COMPTANT : VENTE_ASSURANCE));
                preenregistrement.setStrREF(
                        buildRefTmp(LocalDate.now(), emplacementDeNumerotation(salesParams)).getReferenceTemp());
                emg.persist(preenregistrement);
            }
            emg.persist(dp);
            JSONObject data = new JSONObject();
            data.put("lgPREENREGISTREMENTID", preenregistrement.getLgPREENREGISTREMENTID());
            data.put("strREF", preenregistrement.getStrREF());
            data.put("intPRICE", preenregistrement.getIntPRICE());
            data.put("intPRICEREMISE", preenregistrement.getIntPRICEREMISE());
            data.put("dateHeureCreation", DateCommonUtils.formatDateHeureCreation(preenregistrement.getDtCREATED()));
            json.put("success", true).put("msg", "Opération effectuée avec success").put("data", data);
            afficheurProduit(dp.getLgFAMILLEID().getStrNAME(), dp.getIntQUANTITY(), dp.getIntPRICEUNITAIR(),
                    dp.getIntPRICE());
            return json;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

            try {
                json.put("success", false).put("msg", "Erreur :: l'opération a échouée");
            } catch (JSONException ex) {

            }
        }
        return json;
    }

    /**
     * Depot d'extension dans lequel la saisie se joue, ou {@code null} pour une vente d'officine. Le depot n'est retenu
     * que s'il existe, est actif et est bien un depot d'extension : une valeur inconnue ou l'officine elle-meme ramene
     * au comportement d'avant, plutot que de jouer la vente sur un emplacement arbitraire.
     */
    private TEmplacement depotDeVente(SalesParams salesParams) {
        return depotExtension(salesParams == null ? null : salesParams.getDepotVenteId());
    }

    /**
     * Emplacement a consulter pour une lecture de stock : le depot d'extension s'il est valide, l'emplacement de
     * l'operateur sinon. Sert l'ecran de vente en depot, qui doit montrer le stock du depot et non celui de l'officine.
     * Sans depot, la lecture est celle d'avant.
     */
    private String emplacementDeConsultation(String depotId) {
        TEmplacement depot = depotExtension(depotId);
        if (depot != null) {
            return depot.getLgEMPLACEMENTID();
        }
        return this.sessionHelperService.getCurrentUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
    }

    /** Comme emplacementDeConsultation, mais rend l'entite : certains controles ont besoin du TEmplacement. */
    private TEmplacement emplacementDeLecture(String depotId) {
        TEmplacement depot = depotExtension(depotId);
        return depot != null ? depot : this.sessionHelperService.getCurrentUser().getLgEMPLACEMENTID();
    }

    private TEmplacement depotExtension(String depotId) {
        if (StringUtils.isBlank(depotId)) {
            return null;
        }
        try {
            TEmplacement depot = getEm().find(TEmplacement.class, depotId);
            if (depot == null || depot.getLgTYPEDEPOTID() == null
                    || !TYPE_DEPOT_EXTENSION.equals(depot.getLgTYPEDEPOTID().getLgTYPEDEPOTID())
                    || !"enable".equals(depot.getStrSTATUT())) {
                return null;
            }
            return depot;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "depotExtension " + depotId, e);
            return null;
        }
    }

    /**
     * Emplacement sur lequel les controles de stock et les references de la saisie doivent porter : le depot
     * d'extension s'il est pose, l'emplacement de l'operateur sinon - la regle historique.
     */
    private TEmplacement emplacementDeSaisie(SalesParams salesParams) {
        TEmplacement depot = depotDeVente(salesParams);
        return depot != null ? depot : salesParams.getUserId().getLgEMPLACEMENTID();
    }

    /** Plan du 03/12, point 16 : premier produit sans ligne de stock dans l'emplacement, ou vide. */
    private Optional<String> produitSansLigneDeStock(List<TPreenregistrementDetail> items, TEmplacement emplacement) {
        for (TPreenregistrementDetail it : items) {
            TFamille famille = it.getLgFAMILLEID();
            if (famille != null && findStock(famille.getLgFAMILLEID(), emplacement) == null) {
                return Optional.of(libelleProduit(famille));
            }
        }
        return Optional.empty();
    }

    static String messageSansLigneDeStock(String debut, String produit) {
        return debut + " : le produit " + produit
                + " n'a pas de ligne de stock dans l'emplacement de la vente. Voir le gestionnaire du stock.";
    }

    /**
     * Plan du 03/12, point 16 : ajout au panier d'un produit sans ligne de stock dans l'emplacement. Le controle du
     * stock levait « familleStock is null » et la caissiere lisait « l'operation a echoue ». Refus clair a la place.
     */
    private boolean refuserSansLigneDeStock(JSONObject json, String produitId, TEmplacement emplacement)
            throws JSONException {
        if (StringUtils.isBlank(produitId) || findStock(produitId, emplacement) != null) {
            return false;
        }
        TFamille famille = this.getEm().find(TFamille.class, produitId);
        if (famille == null) {
            return false;
        }
        json.put("success", false);
        json.put("msg", messageSansLigneDeStock("Vente impossible", libelleProduit(famille)));
        return true;
    }

    private boolean forcerStock(int qty, String familleId, TEmplacement em) {
        TFamilleStock familleStock = this.findStock(familleId, em);
        if (qty > stockVendable(familleStock, em)) {
            Optional<TParameters> o = findParamettre("FORCER_STOCK_VENTE");
            if (o.isEmpty()) {
                return true;
            } else {
                return Integer.valueOf(o.get().getStrVALUE()).compareTo(1) == 0;
            }
        } else {
            return true;
        }

    }

    /**
     * Stock reellement vendable d'un produit. Pour un produit detail, les boites du parent encore deconditionnables
     * s'ajoutent au stock detail : sans elles, la saisie refusait la vente ("Impossible de forcer le stock") des que
     * FORCER_STOCK_VENTE valait 0, et le deconditionnement automatique de la validation (updateVenteStock) devenait
     * inatteignable.
     */
    private int stockVendable(TFamilleStock familleStock, TEmplacement em) {
        int stockDetail = familleStock.getIntNUMBERAVAILABLE();
        try {
            TFamille famille = familleStock.getLgFAMILLEID();
            if (famille.getBoolDECONDITIONNE() == null || famille.getBoolDECONDITIONNE() != 1
                    || StringUtils.isEmpty(famille.getLgFAMILLEPARENTID())) {
                return stockDetail;
            }
            TFamille parent = this.getEm().find(TFamille.class, famille.getLgFAMILLEPARENTID());
            if (parent == null || parent.getIntNUMBERDETAIL() == null || parent.getIntNUMBERDETAIL() <= 0) {
                return stockDetail;
            }
            TFamilleStock stockParent = this.findStock(parent.getLgFAMILLEID(), em);
            if (stockParent == null) {
                return stockDetail;
            }
            return util.DeconditionnementCalcul.stockVendable(stockDetail, stockParent.getIntNUMBERAVAILABLE(),
                    parent.getIntNUMBERDETAIL());
        } catch (Exception e) {
            LOG.log(Level.WARNING, "stockVendable", e);
            return stockDetail;
        }
    }

    /**
     * Vrai si la quantite demandee pour un produit detail depasse le stock vendable (rayon plus boites du parent
     * deconditionnables). Le stock detail negatif n'est pas un cas gere : ce depassement est refuse a la saisie, a la
     * modification de ligne et a la validation, meme quand le forcage de stock est autorise pour les autres produits.
     * Les produits non detail ne sont jamais concernes.
     */
    private boolean detailAuDelaDuVendable(TFamille famille, int qty, TEmplacement emplacement) {
        if (famille == null || famille.getBoolDECONDITIONNE() == null || famille.getBoolDECONDITIONNE() != 1) {
            return false;
        }
        TFamilleStock familleStock = this.findStock(famille.getLgFAMILLEID(), emplacement);
        if (familleStock == null) {
            return false;
        }
        return qty > stockVendable(familleStock, emplacement);
    }

    /**
     * Stock vendable d'un produit pour le controle de saisie cote caisse (avant l'appel de modification). Renvoie le
     * stock vendable (rayon + boites du parent deconditionnables), et si le produit est deconditionnable. Sur un
     * produit non deconditionnable, deconditionnable = false : le front laisse alors le comportement habituel.
     */
    @Override
    public JSONObject stockVendableProduit(String produitId) throws JSONException {
        return stockVendableProduit(produitId, null);
    }

    @Override
    public JSONObject stockVendableProduit(String produitId, String depotId) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TEmplacement emplacement = emplacementDeLecture(depotId);
            TFamille famille = this.getEm().find(TFamille.class, produitId);
            if (famille == null) {
                return json.put("success", false).put("msg", "Produit introuvable");
            }
            boolean deconditionnable = famille.getBoolDECONDITIONNE() != null && famille.getBoolDECONDITIONNE() == 1;
            TFamilleStock familleStock = this.findStock(produitId, emplacement);
            int vendable = familleStock == null ? 0 : stockVendable(familleStock, emplacement);
            json.put("success", true);
            json.put("produitId", produitId);
            json.put("deconditionnable", deconditionnable);
            json.put("stockVendable", vendable);
            json.put("libelle", libelleProduit(famille));
            return json;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "stockVendableProduit", e);
            return json.put("success", false);
        }
    }

    private static String libelleProduit(TFamille famille) {
        return (famille.getIntCIP() == null ? "" : famille.getIntCIP() + " ") + famille.getStrNAME();
    }

    /**
     * Garde de saisie et de modification de ligne : refuse une quantite de produit detail au-dela du stock vendable,
     * avant meme la validation. Renseigne json et retourne vrai en cas de refus.
     */
    private boolean refuserQuantiteDetailInvendable(JSONObject json, String produitId, int qty,
            TEmplacement emplacement) throws JSONException {
        TFamille famille = this.getEm().find(TFamille.class, produitId);
        if (!detailAuDelaDuVendable(famille, qty, emplacement)) {
            return false;
        }
        json.put("success", false);
        json.put("msg", "Stock insuffisant pour " + libelleProduit(famille)
                + " : plus aucune boîte à déconditionner. Veuillez réduire la quantité.");
        return true;
    }

    /**
     * Produits detail de la vente dont la quantite n'est plus couverte par le stock vendable. Utilise par les clotures
     * (refus avant toute ecriture) et par le re-controle a l'ouverture du panier : entre l'ajout au panier et la
     * validation, le stock a pu changer (autre caisse, vente de la boite, deconditionnement).
     */
    private List<String> produitsDetailInvendables(List<TPreenregistrementDetail> items, TEmplacement emplacement) {
        List<String> produits = new ArrayList<>();
        for (TPreenregistrementDetail it : items) {
            TFamille famille = it.getLgFAMILLEID();
            if (detailAuDelaDuVendable(famille, it.getIntQUANTITY(), emplacement)) {
                produits.add(libelleProduit(famille));
            }
        }
        return produits;
    }

    /**
     * Validation d'entree de la quantite vendue : une ligne de vente doit porter au moins 1 unite. Une quantite nulle
     * ou negative (envoyee directement a l'API, hors des controles du champ numerique de la caisse) creait une ligne
     * aberrante (prix negatif) et, a la validation, faisait remonter le stock. Renseigne json et retourne vrai en cas
     * de refus.
     */
    private boolean refuserQuantiteNonPositive(JSONObject json, int qte) throws JSONException {
        if (qte >= 1) {
            return false;
        }
        json.put("success", false);
        json.put("msg", "La quantité doit être au moins égale à 1.");
        return true;
    }

    private Optional<String> produitDetailInvendable(List<TPreenregistrementDetail> items, TEmplacement emplacement) {
        return produitsDetailInvendables(items, emplacement).stream().findFirst();
    }

    /**
     * Re-controle du panier a son ouverture : liste les produits detail qui ne sont plus couverts par le stock
     * vendable, pour prevenir le caissier des la reprise de la vente plutot qu'au moment de l'encaissement.
     */
    @Override
    public JSONObject controleDetailVente(String venteId) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement tp = this.getEm().find(TPreenregistrement.class, venteId);
            if (tp == null) {
                return json.put("success", false).put("msg", "Vente introuvable").put("produits", new JSONArray());
            }
            List<String> produits = produitsDetailInvendables(getItems(tp), ContexteVenteDepot.emplacementDeVente(tp));
            json.put("success", true);
            json.put("produits", new JSONArray(produits));
            return json;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "controleDetailVente", e);
            return json.put("success", false).put("produits", new JSONArray());
        }
    }

    private boolean refuserVenteDetailInvendable(JSONObject json, TPreenregistrement tp,
            List<TPreenregistrementDetail> items) throws JSONException {
        // ventes simultanees du meme article : le controle porte sur le stock a jour, verrouille jusqu'a la fin de la
        // cloture (RAPPORT_CHARGE_2026-10-29.md, § 4.3)
        mvtProduitService.verrouillerArticles(items, ContexteVenteDepot.emplacementDeVente(tp));
        /*
         * Plan du 03/12, point 16 : un produit sans ligne de stock dans l'emplacement de la vente (ligne retiree entre
         * l'ajout et l'encaissement) faisait echouer la cloture sur « familleStock is null ». Refus clair, avant toute
         * ecriture. Pour une modification, les produits de la vente remplacee sont controles aussi : leur stock est
         * rendu a la cloture (annulerVenteAnterieur).
         */
        Optional<String> sansStock = produitSansLigneDeStock(items, ContexteVenteDepot.emplacementDeVente(tp));
        if (!sansStock.isPresent() && Boolean.TRUE.equals(tp.getCopy()) && StringUtils.isNotBlank(tp.getLgPARENTID())) {
            TPreenregistrement remplacee = getEm().find(TPreenregistrement.class, tp.getLgPARENTID());
            if (remplacee != null) {
                sansStock = produitSansLigneDeStock(getItems(remplacee),
                        ContexteVenteDepot.emplacementDeVente(remplacee, tp.getLgUSERID()));
            }
        }
        if (sansStock.isPresent()) {
            json.put("success", false);
            json.put("msg", messageSansLigneDeStock("Impossible de valider la vente", sansStock.get()));
            json.put("codeError", 0);
            return true;
        }
        Optional<String> produit = produitDetailInvendable(items, ContexteVenteDepot.emplacementDeVente(tp));
        if (produit.isPresent()) {
            json.put("success", false);
            json.put("msg", "Impossible de valider la vente : stock insuffisant pour " + produit.get()
                    + " et plus aucune boîte à déconditionner. Veuillez modifier la vente.");
            json.put("codeError", 0);
            return true;
        }
        /*
         * Audit VC-09 (reproduit le 25/10) : FORCER_STOCK_VENTE = 0 n'etait controle qu'a la saisie ; deux ventes
         * ouvertes sur la derniere boite se validaient l'une apres l'autre (stock -1). A la validation, la quantite de
         * chaque produit (lignes cumulees) est recontrolee avec la meme regle qu'a la saisie.
         */
        TEmplacement emplacement = ContexteVenteDepot.emplacementDeVente(tp);
        Map<TFamille, Integer> parProduit = new java.util.LinkedHashMap<>();
        items.forEach(it -> parProduit.merge(it.getLgFAMILLEID(), valeur(it.getIntQUANTITY()), Integer::sum));
        for (Map.Entry<TFamille, Integer> e : parProduit.entrySet()) {
            if (e.getValue() > 0 && !forcerStock(e.getValue(), e.getKey().getLgFAMILLEID(), emplacement)) {
                json.put("success", false);
                json.put("msg", "Impossible de valider la vente : stock insuffisant pour " + e.getKey().getStrNAME()
                        + " (une autre vente l'a peut-être pris entre-temps). Veuillez modifier la vente.");
                json.put("codeError", 0);
                return true;
            }
        }
        return false;
    }

    @Override
    public JSONObject createPreVente(SalesParams salesParams) {
        salesParams.setUserId(this.sessionHelperService.getCurrentUser());
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            if (refuserQuantiteNonPositive(json, salesParams.getQte())) {
                return json;
            }
            // par palier : les offertes s'ajoutent a la quantite saisie, le stock est controle sur le tout
            TFamille produitSaisi = StringUtils.isBlank(salesParams.getProduitId()) ? null
                    : emg.find(TFamille.class, salesParams.getProduitId());
            int qteTotale = quantiteAvecOffertes(
                    produitSaisi != null && !salesParams.isDepot() ? promotionEnCours(produitSaisi) : null,
                    salesParams.getQte());
            if (refuserSansLigneDeStock(json, salesParams.getProduitId(), emplacementDeSaisie(salesParams))) {
                return json;
            }
            if (!forcerStock(qteTotale, salesParams.getProduitId(), emplacementDeSaisie(salesParams))) {
                return json.put("success", false).put("msg", "Impossible de forcer le stock « voir le gestionnaire »");
            }
            if (refuserQuantiteDetailInvendable(json, salesParams.getProduitId(), qteTotale,
                    emplacementDeSaisie(salesParams))) {
                return json;
            }

            Pair<TPreenregistrement, TPreenregistrementDetail> pair = initVente(salesParams, true);
            TPreenregistrement op = pair.getKey();
            TPreenregistrementDetail dt = pair.getRight();
            op.setStrTYPEVENTE(Constant.KEY_VENTE_NON_ORDONNANCEE);
            findClientById(salesParams.getClientId()).ifPresent(my -> op.setClient(my));
            emg.persist(op);
            emg.persist(dt);
            JSONObject data = new JSONObject();
            data.put("lgPREENREGISTREMENTID", op.getLgPREENREGISTREMENTID());
            data.put("strREF", op.getStrREF());
            data.put("intPRICE", op.getIntPRICE());
            // Date et heure de creation : rappelees en bas de l'ecran de vente, sous la liste des articles.
            data.put("dateHeureCreation", DateCommonUtils.formatDateHeureCreation(op.getDtCREATED()));
            json.put("success", true).put("msg", "Opération effectuée avec success").put("data", data);
            afficheurProduit(dt.getLgFAMILLEID().getStrNAME(), dt.getIntQUANTITY(), dt.getIntPRICEUNITAIR(),
                    dt.getIntPRICE());
            return json;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "createPreVente", e);
            try {
                json.put("success", false).put("msg", "Erreur :: l'opération a échouée");
            } catch (JSONException ex) {

            }
        }
        return json;
    }

    private TUser userFromId(String id) {
        if (id == null || "".equals(id)) {
            return null;
        }
        return getEm().find(TUser.class, id);
    }

    private TRemise remiseFromId(String id) {
        if (id == null || "".equals(id)) {
            return null;
        }
        return new TRemise(id);

    }

    private TTypeVente typeVenteFromId(String id) {
        if (id == null || "".equals(id)) {
            return null;
        }
        return getEm().find(TTypeVente.class, id);
    }

    /*
     * Audit 05 PR-01 : la promotion est appliquee par le serveur, a la vente au comptant seulement (jamais en assurance
     * ni pour un depot), si elle est en cours (debut <= aujourd'hui <= fin). - REMISE, PRIX SPECIAL : prix unitaire
     * promotionnel (s'il est inferieur au prix envoye) ; - UNITES GRATUITES (n offertes a partir de s) : sur chaque
     * groupe complet de s + n boites de la ligne, n ne sont pas payees ; elles sont dans la quantite de la ligne, donc
     * sortent du stock et reviennent a l'annulation. La ligne garde la promotion appliquee (promotion_produit_id) : la
     * remise client ne s'y ajoute pas.
     */
    private static final String PROMO_UNITES_GRATUITES = "UNITES GRATUITES";

    private boolean venteAvecPromotion(TPreenregistrement tp) {
        return Constant.KEY_VENTE_NON_ORDONNANCEE.equals(tp.getStrTYPEVENTE()) && StringUtils.isEmpty(tp.getPkBrand());
    }

    private TPromotionProduct promotionEnCours(TFamille famille) {
        Date debutDuJour = Date.from(LocalDate.now().atStartOfDay(java.time.ZoneId.systemDefault()).toInstant());
        List<TPromotionProduct> promotions = getEm()
                .createQuery("SELECT o FROM TPromotionProduct o"
                        + " WHERE o.lgFAMILLEID.lgFAMILLEID = ?1 AND o.lgCODEPROMOTIONID.dtSTARTDATE <= ?2"
                        + " AND o.lgCODEPROMOTIONID.dtENDDATE >= ?3 ORDER BY o.lgCODEPROMOTIONID.dtSTARTDATE DESC",
                        TPromotionProduct.class)
                .setParameter(1, famille.getLgFAMILLEID()).setParameter(2, new Date()).setParameter(3, debutDuJour)
                .setMaxResults(1).getResultList();
        return promotions.isEmpty() ? null : promotions.get(0);
    }

    /** Applique la promotion en cours a une ligne qui n'en a pas : prix unitaire et marque ; false si aucune. */
    private boolean promouvoirLigne(TPreenregistrementDetail d) {
        TPromotionProduct promotion = promotionEnCours(d.getLgFAMILLEID());
        if (promotion == null) {
            return false;
        }
        Integer prixAvant = d.getIntPRICEUNITAIR();
        if (PROMO_UNITES_GRATUITES.equals(promotion.getLgCODEPROMOTIONID().getStrTYPE())) {
            d.setPromotionProduitId(promotion.getLgPROMOTIONPRODUCTID());
            noterPromotion(d, promotion, prixAvant);
            return true;
        }
        Integer prix = rest.service.promotion.PromotionLigne.prixUnitaire(promotion.getLgCODEPROMOTIONID().getStrTYPE(),
                promotion.getIntDISCOUNT(), promotion.getDbPRICE(), d.getIntPRICEUNITAIR());
        if (prix != null) {
            d.setIntPRICEUNITAIR(prix);
            d.setPromotionProduitId(promotion.getLgPROMOTIONPRODUCTID());
            noterPromotion(d, promotion, prixAvant);
            return true;
        }
        return false;
    }

    /**
     * Points 3.2 et 3.5 du plan du 06/11 : la ligne garde la promotion telle qu'elle est au moment de la vente (type,
     * option, seuil, unites gratuites, prix d'avant), pour le ticket, la reimpression et les ecrans.
     */
    private void noterPromotion(TPreenregistrementDetail d, TPromotionProduct promotion, Integer prixAvant) {
        String type = promotion.getLgCODEPROMOTIONID().getStrTYPE();
        d.setPromoType(type);
        if (prixAvant != null) {
            d.setPromoPrixAvant(prixAvant);
        }
        if (PROMO_UNITES_GRATUITES.equals(type)) {
            d.setPromoMode(rest.service.promotion.PromotionLigne.palier(promotion.getStrMODEUG())
                    ? rest.service.promotion.PromotionLigne.MODE_PALIER
                    : rest.service.promotion.PromotionLigne.MODE_A_PARTIR);
            d.setPromoSeuil(promotion.getIntACTIVEAT());
            d.setPromoGratuites(promotion.getIntPACKNUMBER());
        } else {
            d.setPromoMode(null);
            d.setPromoSeuil(null);
            d.setPromoGratuites(null);
        }
    }

    /** Promotion en unites gratuites appliquee a la ligne, ou null. */
    private TPromotionProduct promotionUgDeLigne(TPreenregistrementDetail d) {
        if (d.getPromotionProduitId() == null) {
            return null;
        }
        TPromotionProduct promotion = getEm().find(TPromotionProduct.class, d.getPromotionProduitId());
        return promotion != null && PROMO_UNITES_GRATUITES.equals(promotion.getLgCODEPROMOTIONID().getStrTYPE())
                ? promotion : null;
    }

    private static boolean promotionPalier(TPromotionProduct ug) {
        return ug != null && rest.service.promotion.PromotionLigne.palier(ug.getStrMODEUG());
    }

    /** Ligne en promotion « par palier de » : sa quantite compte les boites payees PLUS les offertes. */
    private static boolean lignePalier(TPreenregistrementDetail d) {
        return d.getPromotionProduitId() != null && rest.service.promotion.PromotionLigne.palier(d.getPromoMode());
    }

    /**
     * Quantite de la ligne pour {@code payees} boites payees : par palier, les offertes s'ajoutent (controle du stock
     * sur le tout, avant toute modification de la ligne).
     */
    private static int quantiteAvecOffertes(TPromotionProduct ug, int payees) {
        if (!promotionPalier(ug)) {
            return payees;
        }
        return payees + rest.service.promotion.PromotionLigne.offertesParPalier(payees, ug.getIntACTIVEAT(),
                ug.getIntPACKNUMBER());
    }

    /**
     * Par palier : la quantite servie saisie compte les boites payees ; les offertes sont servies avec elles.
     * {@code offertesDejaServies} : offertes deja comptees dans la quantite servie de la ligne.
     */
    private static void servirOffertes(TPreenregistrementDetail d, int offertesDejaServies) {
        if (!lignePalier(d)) {
            return;
        }
        int offertes = d.getIntFREEPACKNUMBER() != null ? d.getIntFREEPACKNUMBER() : 0;
        int servie = (d.getIntQUANTITYSERVED() != null ? d.getIntQUANTITYSERVED() : 0) + offertes - offertesDejaServies;
        d.setIntQUANTITYSERVED(Math.max(0, Math.min(d.getIntQUANTITY(), servie)));
    }

    /**
     * Montant de la ligne : unites payees (quantite moins unites gratuites) au prix unitaire.
     * <ul>
     * <li>« a partir de s » : les offertes sont prises dans la quantite de la ligne, une seule fois ;</li>
     * <li>« par palier de s » (demande du 07/11) : boites payees = quantite - offertes deja comptees ; les offertes de
     * chaque palier s'y ajoutent, et la quantite de la ligne devient payees + offertes. Rejouer le calcul ne change
     * rien. Pour une saisie, l'appelant remet d'abord les offertes a 0 : la quantite saisie est celle des payees.</li>
     * </ul>
     */
    private int montantLigne(TPreenregistrementDetail d) {
        TPromotionProduct ug = promotionUgDeLigne(d);
        int gratuites;
        if (ug != null) {
            // la ligne suit la promotion du jour pendant la saisie de la vente
            noterPromotion(d, ug, null);
        }
        if (promotionPalier(ug)) {
            int dejaComptees = d.getIntFREEPACKNUMBER() != null ? d.getIntFREEPACKNUMBER() : 0;
            int payees = Math.max(0, d.getIntQUANTITY() - dejaComptees);
            gratuites = rest.service.promotion.PromotionLigne.offertesParPalier(payees, ug.getIntACTIVEAT(),
                    ug.getIntPACKNUMBER());
            d.setIntQUANTITY(payees + gratuites);
        } else {
            gratuites = ug == null ? 0 : rest.service.promotion.PromotionLigne.unitesOffertes(d.getIntQUANTITY(),
                    ug.getIntACTIVEAT(), ug.getIntPACKNUMBER());
        }
        d.setIntFREEPACKNUMBER(gratuites);
        return rest.service.promotion.PromotionLigne.montant(d.getIntPRICEUNITAIR(), d.getIntQUANTITY(), gratuites);
    }

    /**
     * Recalcule une ligne au prix public (sans promotion) ou au prix promotionnel, et reporte l'ecart sur la vente
     * (vente qui devient assurance, ou redevient comptant).
     */
    private void retarifierLigne(TPreenregistrement tp, TPreenregistrementDetail d, boolean promotion) {
        int ancienPrix = d.getIntPRICE();
        int ancienneTva = d.getMontantTva();
        int offertes = d.getIntFREEPACKNUMBER() != null ? d.getIntFREEPACKNUMBER() : 0;
        boolean palierAvant = lignePalier(d);
        if (palierAvant && offertes > 0) {
            // par palier : les offertes ajoutees a la ligne sont retirees, il ne reste que les boites payees
            d.setIntQUANTITY(d.getIntQUANTITY() - offertes);
            d.setIntQUANTITYSERVED(
                    Math.max(0, (d.getIntQUANTITYSERVED() != null ? d.getIntQUANTITYSERVED() : 0) - offertes));
        }
        d.setIntFREEPACKNUMBER(0);
        d.effacerPromotion();
        d.setIntPRICEUNITAIR(d.getLgFAMILLEID().getIntPRICE());
        if (promotion) {
            promouvoirLigne(d);
        }
        d.setIntPRICE(montantLigne(d));
        servirOffertes(d, 0);
        if ((palierAvant || lignePalier(d)) && d.getIntQUANTITYSERVED() != null) {
            d.setIntAVOIR(Math.max(0, d.getIntQUANTITY() - d.getIntQUANTITYSERVED()));
            d.setBISAVOIR(d.getIntAVOIR() > 0);
        }
        d.setMontantTva(calculeTva(d.getLgFAMILLEID().getLgCODETVAID(), d.getIntPRICE()));
        d.setIntPRICEREMISE(0);
        d.setDtUPDATED(new Date());
        tp.setIntPRICE(tp.getIntPRICE() + d.getIntPRICE() - ancienPrix);
        tp.setMontantTva(tp.getMontantTva() + d.getMontantTva() - ancienneTva);
        if (Boolean.TRUE.equals(d.getBoolACCOUNT())) {
            tp.setIntACCOUNT(tp.getIntACCOUNT() + d.getIntPRICE() - ancienPrix);
        }
        getEm().merge(d);
    }

    /** Vente qui passe en assurance : les lignes en promotion reviennent au prix public. Rend le nombre de lignes. */
    private int retirerPromotions(TPreenregistrement tp) {
        int n = 0;
        for (TPreenregistrementDetail d : getItems(tp)) {
            if (d.getPromotionProduitId() != null) {
                /* plan du 06/11, point 3.5 : la promotion retiree de la ligne est journalisee, avec la vente */
                TPromotionProduct pp = getEm().find(TPromotionProduct.class, d.getPromotionProduitId());
                if (pp != null && pp.getLgCODEPROMOTIONID() != null) {
                    getEm().persist(rest.service.promotion.JournalPromotion.ligne(
                            rest.service.promotion.JournalPromotion.RETRAIT_VENTE_ASSURANCE, pp.getLgCODEPROMOTIONID(),
                            d.getLgFAMILLEID(), pp, d.mentionPromotion(), tp.getStrREF(),
                            sessionHelperService.getCurrentUser() != null
                                    ? sessionHelperService.getCurrentUser().getLgUSERID() : null));
                }
                retarifierLigne(tp, d, false);
                n++;
            }
        }
        return n;
    }

    /** Vente qui redevient comptant : les lignes au prix public prennent la promotion en cours. */
    private void appliquerPromotions(TPreenregistrement tp) {
        for (TPreenregistrementDetail d : getItems(tp)) {
            if (d.getPromotionProduitId() == null && quantiteKitsDeLigne(d.getLgPREENREGISTREMENTDETAILID()) == 0
                    && d.getLgFAMILLEID().getIntPRICE() != null
                    && d.getLgFAMILLEID().getIntPRICE().equals(d.getIntPRICEUNITAIR())
                    && promotionEnCours(d.getLgFAMILLEID()) != null) {
                retarifierLigne(tp, d, true);
            }
        }
    }

    private TPreenregistrementDetail addPreenregistrementItem(TPreenregistrement tp, TFamille oFamille, int qte,
            int qteServie, int qteUg, Integer pu, boolean comptant) {

        findParamettreTakeIntoAccount("KEY_TAKE_INTO_ACCOUNT");
        TCodeTva tva = oFamille.getLgCODETVAID();
        TPreenregistrementDetail tpd = new TPreenregistrementDetail(UUID.randomUUID().toString());
        tpd.setBoolACCOUNT(true);

        tpd.setLgFAMILLEID(oFamille);
        tpd.setDtCREATED(new Date());
        tpd.setDtUPDATED(tpd.getDtCREATED());
        tpd.setIntPRICEUNITAIR(pu);
        tpd.setIntQUANTITY(qte);
        if (comptant) {
            promouvoirLigne(tpd);
        }
        tpd.setIntPRICE(montantLigne(tpd));
        tpd.setMontantTva(calculeTva(tva, tpd.getIntPRICE()));
        tpd.setValeurTva(tva.getIntVALUE());
        tpd.setIntUG(qteUg);
        tpd.setIntQUANTITYSERVED(qteServie);
        servirOffertes(tpd, 0);
        tpd.setIntPRICEOTHER(0);
        tpd.setIntPRICEDETAILOTHER(0);
        tpd.setIntPRICEREMISE(0);
        tpd.setIntAVOIR(tpd.getIntQUANTITY() - tpd.getIntQUANTITYSERVED());
        tpd.setIntAVOIRSERVED(tpd.getIntQUANTITYSERVED());
        tpd.setStrSTATUT(STATUT_IS_PROGRESS);
        tpd.setBISAVOIR(tpd.getIntAVOIR() > 0);
        tpd.setPrixAchat(oFamille.getIntPAF());
        tpd.setLgPREENREGISTREMENTID(tp);
        tp.setIntPRICE(tp.getIntPRICE() + tpd.getIntPRICE());
        tp.setMontantTva(tpd.getMontantTva() + tp.getMontantTva());
        tp.setIntPRICEOTHER(tp.getIntPRICEOTHER() + tpd.getIntPRICE());

        if (Boolean.TRUE.equals(KEY_TAKE_INTO_ACCOUNT)) {
            if (oFamille.getLgZONEGEOID().getBoolACCOUNT() && oFamille.getBoolACCOUNT()) {
                tp.setIntACCOUNT(tp.getIntACCOUNT() + tpd.getIntPRICE());
            } else {
                tpd.setBoolACCOUNT(false);
            }
        } else {
            tp.setIntACCOUNT(tp.getIntACCOUNT() + tpd.getIntPRICE());
        }

        return tpd;

    }

    public Optional<TPreenregistrementDetail> findItemByProduitAndVente(String idVente, String idProduit) {
        try {
            TypedQuery<TPreenregistrementDetail> detail = this.getEm().createQuery(
                    "SELECT o FROM TPreenregistrementDetail o WHERE o.lgFAMILLEID.lgFAMILLEID=?1 AND o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?2",
                    TPreenregistrementDetail.class);
            detail.setParameter(1, idProduit);
            detail.setParameter(2, idVente);
            detail.setMaxResults(1);
            return Optional.ofNullable(detail.getSingleResult());
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private Integer calculeTva(TCodeTva codeTva, Integer amount) {
        if (codeTva == null || codeTva.getIntVALUE() == 0) {
            return 0;
        }
        Double ht = amount / (1 + (Double.valueOf(codeTva.getIntVALUE()) / 100));
        return amount - ht.intValue();
    }

    @Override
    public JSONObject addPreenregistrementItem(SalesParams params) {
        params.setUserId(this.sessionHelperService.getCurrentUser());
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            String payee = controlePreventePayee(params.getVenteId());
            if (payee != null) {
                return json.put("success", false).put("msg", payee);
            }
            if (refuserQuantiteNonPositive(json, params.getQte())) {
                return json;
            }
            TPreenregistrement tp = emg.find(TPreenregistrement.class, params.getVenteId());
            Optional<TPreenregistrementDetail> detailOp = findItemByProduitAndVente(params.getVenteId(),
                    params.getProduitId());
            TFamille famille = emg.find(TFamille.class, params.getProduitId());
            TCodeTva tva = famille.getLgCODETVAID();
            TPreenregistrementDetail tpd;
            if (detailOp.isPresent()) {
                tpd = detailOp.get();

                int offertesAvant = tpd.getIntFREEPACKNUMBER() != null ? tpd.getIntFREEPACKNUMBER() : 0;
                // par palier : boites payees de la ligne + boites ajoutees, offertes en plus (stock controle sur le
                // tout)
                int qty = lignePalier(tpd)
                        ? quantiteAvecOffertes(promotionUgDeLigne(tpd),
                                tpd.getIntQUANTITY() - offertesAvant + params.getQte())
                        : tpd.getIntQUANTITY() + params.getQte();
                if (refuserSansLigneDeStock(json, params.getProduitId(), ContexteVenteDepot.emplacementDeVente(tp))) {
                    return json;
                }
                if (!forcerStock(qty, params.getProduitId(), ContexteVenteDepot.emplacementDeVente(tp))) {
                    return json.put("success", false).put("msg",
                            "Impossible de forcer le stock « voir le gestionnaire »");
                }
                if (refuserQuantiteDetailInvendable(json, params.getProduitId(), qty,
                        ContexteVenteDepot.emplacementDeVente(tp))) {
                    return json;
                }
                int oldPrice = tpd.getIntPRICE();
                int montantTva = tpd.getMontantTva();
                tpd.setIntQUANTITY(tpd.getIntQUANTITY() + params.getQte());
                tpd.setIntPRICE(montantLigne(tpd));
                tpd.setMontantTva(calculeTva(tva, tpd.getIntPRICE()));
                tpd.setIntQUANTITYSERVED(tpd.getIntQUANTITYSERVED() + params.getQteServie());
                servirOffertes(tpd, offertesAvant);
                tpd.setIntAVOIRSERVED(tpd.getIntQUANTITYSERVED());
                tpd.setIntAVOIR(tpd.getIntQUANTITY() - tpd.getIntQUANTITYSERVED());
                tpd.setDtUPDATED(new Date());
                tpd.setBISAVOIR(tpd.getIntAVOIR() > 0);
                tp.setIntPRICE(tp.getIntPRICE() + tpd.getIntPRICE() - oldPrice);
                tp.setMontantTva(tp.getMontantTva() + tpd.getMontantTva() - montantTva);

                if (tpd.getBoolACCOUNT()) {
                    tp.setIntACCOUNT(tp.getIntPRICE());
                }
                noterLotScanne(tpd, params);

                emg.merge(tpd);
                afficheurProduit(tpd.getLgFAMILLEID().getStrNAME(), tpd.getIntQUANTITY(), tpd.getIntPRICEUNITAIR(),
                        tpd.getIntPRICE());
            } else {
                int qteTotale = quantiteAvecOffertes(venteAvecPromotion(tp) ? promotionEnCours(famille) : null,
                        params.getQte());
                if (refuserSansLigneDeStock(json, params.getProduitId(), ContexteVenteDepot.emplacementDeVente(tp))) {
                    return json;
                }
                if (!forcerStock(qteTotale, params.getProduitId(), ContexteVenteDepot.emplacementDeVente(tp))) {
                    return json.put("success", false).put("msg",
                            "Impossible de forcer le stock « voir le gestionnaire »");
                }
                if (refuserQuantiteDetailInvendable(json, params.getProduitId(), qteTotale,
                        ContexteVenteDepot.emplacementDeVente(tp))) {
                    return json;
                }
                TPreenregistrementDetail dp = addPreenregistrementItem(tp, famille, params.getQte(),
                        params.getQteServie(), params.getQteUg(), params.getItemPu(), venteAvecPromotion(tp));
                noterLotScanne(dp, params);

                emg.persist(dp);
                afficheurProduit(dp.getLgFAMILLEID().getStrNAME(), dp.getIntQUANTITY(), dp.getIntPRICEUNITAIR(),
                        dp.getIntPRICE());
            }
            tp = emg.merge(tp);
            JSONObject data = new JSONObject();
            data.put("lgPREENREGISTREMENTID", tp.getLgPREENREGISTREMENTID());
            data.put("strREF", tp.getStrREF());
            data.put("intPRICE", tp.getIntPRICE());
            data.put("intPRICEREMISE", tp.getIntPRICEREMISE());
            data.put("dateHeureCreation", DateCommonUtils.formatDateHeureCreation(tp.getDtCREATED()));
            json.put("success", true).put("msg", "Opération effectuée avec success").put("data", data);

            return json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            try {
                json.put("success", false).put("msg", "Erreur :: l'opération a échouée");
            } catch (JSONException ex) {

            }
            return json;
        }
    }

    @Override
    public JSONObject updateTPreenregistrementDetail(SalesParams params) {
        params.setUserId(this.sessionHelperService.getCurrentUser());
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            if (refuserQuantiteNonPositive(json, params.getQte())) {
                return json;
            }
            TPreenregistrementDetail detail = StringUtils.isBlank(params.getItemId()) ? null
                    : emg.find(TPreenregistrementDetail.class, params.getItemId());
            if (detail == null || detail.getLgPREENREGISTREMENTID() == null) {
                return json.put("success", false).put("msg",
                        "Ce produit n'est plus dans la vente : actualisez l'écran avant de continuer.");
            }
            /*
             * Audit VC-01 (reproduit le 25/10) : la quantite et le prix d'une ligne restaient modifiables apres
             * l'encaissement (ecran reste ouvert sur un poste pendant qu'un autre encaissait) ; la vente changeait de
             * montant sans que le stock ni la caisse suivent. Meme controle qu'a l'ajout et au retrait d'une ligne.
             */
            String motifEtat = controleModificationPanier(detail.getLgPREENREGISTREMENTID().getLgPREENREGISTREMENTID());
            if (motifEtat != null) {
                return json.put("success", false).put("msg", motifEtat);
            }
            /*
             * vente par kit : la ligne porte un kit, sa quantite ne descend pas sous la part du kit, son prix reste
             * celui de la fiche
             */
            int partKits = quantiteKitsDeLigne(detail.getLgPREENREGISTREMENTDETAILID());
            if (partKits > 0 && (!rest.service.kit.KitRegles.quantiteLigneAcceptee(params.getQte(), partKits)
                    || (params.getItemPu() != null
                            && detail.getIntPRICEUNITAIR().compareTo(params.getItemPu()) != 0))) {
                return json.put("success", false).put("kit", true).put("msg", msgLigneKit(partKits));
            }
            int intQUANTITYSERVEDOLD = detail.getIntQUANTITYSERVED();
            int oldPrice = detail.getIntPRICE();
            int montantTva = detail.getMontantTva();

            TFamille famille = detail.getLgFAMILLEID();
            TPreenregistrement tp = detail.getLgPREENREGISTREMENTID();
            // par palier : la quantite saisie est celle des boites payees ; les offertes s'y ajoutent (prix change a
            // la main : plus de promotion)
            boolean prixChange = detail.getIntPRICEUNITAIR().compareTo(params.getItemPu()) != 0;
            int qteTotale = quantiteAvecOffertes(prixChange ? null : promotionUgDeLigne(detail), params.getQte());
            if (refuserSansLigneDeStock(json, famille.getLgFAMILLEID(), ContexteVenteDepot.emplacementDeVente(tp))) {
                return json;
            }
            if (!forcerStock(qteTotale, famille.getLgFAMILLEID(), ContexteVenteDepot.emplacementDeVente(tp))) {
                return json.put("success", false).put("msg", "Impossible de forcer le stock « voir le gestionnaire »");
            }
            if (refuserQuantiteDetailInvendable(json, famille.getLgFAMILLEID(), qteTotale,
                    ContexteVenteDepot.emplacementDeVente(tp))) {
                return json;
            }
            if (detail.getIntPRICEUNITAIR().compareTo(params.getItemPu()) != 0) {
                Optional<TParameters> p = findParamettre("KEY_CHECK_PRICE_UPDATE_AUTH");
                if (p.isPresent()) {
                    TParameters v = p.get();
                    int checkPersmission = Integer.parseInt(v.getStrVALUE());
                    if (checkPersmission == 1 && !checkpricevente(famille, params.getItemPu())) {
                        return json.put("success", false).put("decondition", false).put("msg",
                                "Impossible. Vous n'ête pas autorisé à modifier du prix de vente");

                    }

                }

                // send sms
                detail.setIntPRICEUNITAIR(params.getItemPu());
                // audit 05 PR-01 : prix saisi a la main, la promotion ne s'applique plus a la ligne
                detail.effacerPromotion();
            }
            // quantite saisie = boites payees (par palier, montantLigne ajoute les offertes)
            detail.setIntFREEPACKNUMBER(0);
            detail.setIntQUANTITY(params.getQte());
            detail.setIntPRICE(montantLigne(detail));
            detail.setMontantTva(calculeTva(famille.getLgCODETVAID(), detail.getIntPRICE()));
            /*
             * plan du 27/12, point 6 : jamais plus servi que demande. Quantite passee de 2 a 1 puis prix modifie avant
             * le rechargement de la grille : l'ecran renvoyait l'ancienne quantite servie (2) et l'avoir devenait
             * negatif.
             */
            int servie = Math.max(Math.min(params.getQteServie(), params.getQte()), Math.min(0, params.getQte()));
            detail.setIntQUANTITYSERVED(servie);
            int intAVOIRSERVED = (servie - intQUANTITYSERVEDOLD)
                    + (detail.getIntAVOIRSERVED() != null ? detail.getIntAVOIRSERVED() : 0);
            if (servie != intQUANTITYSERVEDOLD) {
                detail.setIntAVOIRSERVED(intAVOIRSERVED < 0 ? intQUANTITYSERVEDOLD : intAVOIRSERVED);
            }
            servirOffertes(detail, 0);

            detail.setIntAVOIR(detail.getIntQUANTITY() - detail.getIntQUANTITYSERVED());
            detail.setBISAVOIR(detail.getIntAVOIR() > 0);
            detail.setDtUPDATED(new Date());
            tp.setIntPRICE(tp.getIntPRICE() + (detail.getIntPRICE() - oldPrice));
            tp.setMontantTva(tp.getMontantTva() + (detail.getMontantTva() - montantTva));

            if (params.isDepot()) {
                tp.setIntPRICEREMISE(calculRemiseDepot(tp.getIntPRICE(), params.getRemiseDepot()));

            }
            if (detail.getBoolACCOUNT()) {
                tp.setIntACCOUNT(tp.getIntACCOUNT() + (detail.getIntPRICE() - oldPrice));
            }

            emg.merge(tp);
            emg.merge(detail);
            JSONObject data = new JSONObject();
            data.put("lgPREENREGISTREMENTID", tp.getLgPREENREGISTREMENTID());
            data.put("strREF", tp.getStrREF());
            data.put("intPRICE", tp.getIntPRICE());
            data.put("intPRICEREMISE", tp.getIntPRICEREMISE());
            afficheurProduit(detail.getLgFAMILLEID().getStrNAME(), detail.getIntQUANTITY(), detail.getIntPRICEUNITAIR(),
                    detail.getIntPRICE());
            return json.put("success", true).put("msg", "Opération effectuée avec success").put("data",
                    data)/* .put("nets", shownetpayVno(tp)) */;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "updateTPreenregistrementDetail ------>>>", e);
            try {
                json.put("success", false).put("decondition", false).put("msg", "Erreur :: l'opération a échouée");
            } catch (JSONException ex) {

            }
        }
        return json;

    }

    @Override
    public JSONObject marquerLigneComptant(String itemId, boolean comptant) {
        JSONObject json = new JSONObject();
        try {
            EntityManager emg = getEm();
            boolean actif = rest.service.vente.LigneComptant.actif(emg);
            if (!actif) {
                return json.put("success", false).put("http", 403).put("msg",
                        rest.service.vente.LigneComptant.MSG_INACTIF);
            }
            TPreenregistrementDetail detail = StringUtils.isBlank(itemId) ? null
                    : emg.find(TPreenregistrementDetail.class, itemId);
            if (detail != null && quantiteKitsDeLigne(detail.getLgPREENREGISTREMENTDETAILID()) > 0) {
                return json.put("success", false).put("msg",
                        "Ligne d'un kit : le kit se règle entier, il ne passe" + " pas en partie au comptant.");
            }
            if (detail == null || detail.getLgPREENREGISTREMENTID() == null) {
                return json.put("success", false).put("msg",
                        "Ce produit n'est plus dans la vente : actualisez l'écran avant de continuer.");
            }
            TPreenregistrement tp = detail.getLgPREENREGISTREMENTID();
            // demande du 15/11 : jamais toute la vente au comptant (vente d'une ligne, derniere ligne a l'assurance)
            List<TPreenregistrementDetail> lignesVente = emg.createQuery(
                    "SELECT d FROM TPreenregistrementDetail d WHERE d.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = :v",
                    TPreenregistrementDetail.class).setParameter("v", tp.getLgPREENREGISTREMENTID()).getResultList();
            String refus = rest.service.vente.LigneComptant.refusCochage(true, tp, detail, comptant,
                    controleModificationPanier(tp.getLgPREENREGISTREMENTID()), lignesVente);
            if (refus != null) {
                return json.put("success", false).put("msg", refus);
            }
            detail.setComptant(comptant);
            detail.setDtUPDATED(new Date());
            emg.merge(detail);
            return json.put("success", true).put("comptant", detail.isComptant())
                    .put("itemId", detail.getLgPREENREGISTREMENTDETAILID())
                    .put("venteId", tp.getLgPREENREGISTREMENTID());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "marquerLigneComptant", e);
            return json.put("success", false).put("msg", "Erreur :: l'opération a échouée");
        }
    }

    public void updateLogFile(TUser user, String ref, String desc, TypeLog typeLog, Object t, EntityManager emg) {
        TEventLog eventLog = new TEventLog(UUID.randomUUID().toString());
        eventLog.setLgUSERID(user);
        eventLog.setDtCREATED(new Date());
        eventLog.setDtUPDATED(eventLog.getDtCREATED());
        eventLog.setStrCREATEDBY(user.getStrLOGIN());
        eventLog.setStrSTATUT(commonparameter.statut_enable);
        eventLog.setStrTABLECONCERN(t.getClass().getName());
        eventLog.setTypeLog(typeLog);
        eventLog.setStrTYPELOG(ref);
        eventLog.setStrDESCRIPTION(desc + " référence [" + ref + " ]");
        emg.persist(eventLog);

    }

    /**
     * Motif de refus du retrait d'un produit, null quand le retrait est possible.
     *
     * Une vente cloturee a deja donne ses mouvements de stock, qui pointent sur ses lignes : la ligne ne peut plus etre
     * supprimee (contrainte hmvtproduit) et, surtout, elle ne DOIT pas l'etre, sinon la caisse et le stock ne
     * correspondraient plus a la vente. Le cas se produit quand l'ecran d'une caisse reste sur une vente qu'une autre
     * caisse vient de cloturer : la caissiere voyait alors une erreur 500.
     */
    @Override
    public String controleRetraitLigne(String itemId) {
        TPreenregistrementDetail tpd = this.getEm().find(TPreenregistrementDetail.class, itemId);
        if (tpd == null) {
            return "Ce produit n'est plus dans la vente : actualisez l'écran avant de continuer.";
        }
        TPreenregistrement tp = tpd.getLgPREENREGISTREMENTID();
        if (tp == null) {
            return "Ce produit n'est plus rattaché à une vente : actualisez l'écran avant de continuer.";
        }
        int partKits = quantiteKitsDeLigne(tpd.getLgPREENREGISTREMENTDETAILID());
        if (partKits > 0) {
            return msgLigneKit(partKits);
        }
        if (venteEnCours(tp)) {
            return controlePreventePayee(tp.getLgPREENREGISTREMENTID());
        }
        return messageVenteNonModifiable(tp.getStrREF(), tp.getDtUPDATED(), tp.getStrSTATUT());
    }

    /** Vente par kit : une vente qui porte un kit ne passe pas en assurance (ni en depot). Motif, ou null. */
    private String refusTypeAvecKit(TPreenregistrement tp, String typeVenteId) {
        if (tp == null || rest.service.kit.KitRegles.typeVenteAutorise(typeVenteId)
                || !kitTraceService.porteUnKit(tp.getLgPREENREGISTREMENTID())) {
            return null;
        }
        return "Cette vente porte un kit : un kit se vend au comptant ou en carnet seulement, jamais en assurance."
                + " Retirez le kit avant de changer le type de vente.";
    }

    /** Vente par kit : la ligne porte la part d'un ou plusieurs kits de la vente. */
    static String msgLigneKit(int partKits) {
        return "Ce produit fait partie d'un kit de la vente (" + partKits + " boîte" + (partKits > 1 ? "s" : "")
                + ") : sa quantité ne descend pas sous cette part et son prix reste celui de la fiche."
                + " Changez le nombre de kits, ou retirez le kit entier.";
    }

    /** Vente par kit : boites de la ligne portees par des kits de la vente (0 sans kit). */
    private int quantiteKitsDeLigne(String detailId) {
        if (StringUtils.isBlank(detailId)) {
            return 0;
        }
        Number n = (Number) getEm().createNativeQuery(
                "SELECT COALESCE(SUM(quantite), 0) FROM kit_vente_ligne" + " WHERE lg_PREENREGISTREMENT_DETAIL_ID = ?1")
                .setParameter(1, detailId).getSingleResult();
        return n.intValue();
    }

    /**
     * Vente par kit : pose la part d'un kit pour un produit (composant x nombre de kits ; 0 : part retiree). La vente
     * garde une seule ligne par produit : la ligne du produit est creee, augmentee, diminuee ou retiree d'autant, au
     * prix de la fiche relu ici et sans promotion produit (le kit est l'offre) ; stock controle sur toute la ligne
     * (memes regles qu'un produit ajoute). Motif du refus, ou null.
     */
    @Override
    public String ecrireKit(String venteId, String kitVenteId, String produitId, int qteKit) {
        EntityManager emg = getEm();
        TPreenregistrement tp = emg.find(TPreenregistrement.class, venteId);
        TFamille famille = emg.find(TFamille.class, produitId);
        dal.KitVente kv = emg.find(dal.KitVente.class, kitVenteId);
        if (tp == null || famille == null || kv == null) {
            return "Cette vente, ce kit ou ce produit n'existe plus : actualisez l'écran de vente.";
        }
        if (qteKit < 0) {
            return "La quantité doit être positive.";
        }
        List<dal.KitVenteLigne> parts = emg
                .createQuery("SELECT l FROM KitVenteLigne l WHERE l.kitVente = ?1 AND l.produitId = ?2",
                        dal.KitVenteLigne.class)
                .setParameter(1, kv).setParameter(2, produitId).getResultList();
        dal.KitVenteLigne part = parts.isEmpty() ? null : parts.get(0);
        int ancienKit = part == null ? 0 : part.getQuantite();
        TPreenregistrementDetail d = findItemByProduitAndVente(venteId, produitId).orElse(null);
        int nouvelle = rest.service.kit.KitRegles.quantiteLigne(d == null ? 0 : d.getIntQUANTITY(), ancienKit, qteKit);
        if (nouvelle > 0 && qteKit > ancienKit) {
            TEmplacement emplacement = ContexteVenteDepot.emplacementDeVente(tp);
            try {
                JSONObject refus = new JSONObject();
                if (refuserSansLigneDeStock(refus, produitId, emplacement)
                        || refuserQuantiteDetailInvendable(refus, produitId, nouvelle, emplacement)) {
                    return refus.optString("msg", "Stock insuffisant.");
                }
            } catch (JSONException e) {
                return "Stock illisible pour " + famille.getStrNAME() + ".";
            }
            if (!forcerStock(nouvelle, produitId, emplacement)) {
                return "Stock insuffisant pour « " + famille.getStrNAME() + " » (" + nouvelle
                        + " boîtes demandées dans la vente) : impossible de forcer le stock, voir le gestionnaire.";
            }
        }
        if (d == null) {
            if (qteKit == 0) {
                return null;
            }
            Integer pu = famille.getIntPRICE() == null ? 0 : famille.getIntPRICE();
            d = addPreenregistrementItem(tp, famille, qteKit, qteKit, 0, pu, false);
            emg.persist(d);
        } else if (nouvelle <= 0) {
            tp.setIntPRICE(tp.getIntPRICE() - d.getIntPRICE());
            tp.setMontantTva(tp.getMontantTva() - d.getMontantTva());
            if (Boolean.TRUE.equals(d.getBoolACCOUNT())) {
                tp.setIntACCOUNT(tp.getIntACCOUNT() - d.getIntPRICE());
            }
            venteSuppressionService.logProduitSuppression(tp, d, this.sessionHelperService.getCurrentUser());
            if (part != null) {
                emg.remove(part);
            }
            emg.remove(d);
            tp.setDtUPDATED(new Date());
            emg.merge(tp);
            return null;
        } else {
            if (d.getPromotionProduitId() != null
                    || !java.util.Objects.equals(d.getIntPRICEUNITAIR(), famille.getIntPRICE())) {
                retarifierLigne(tp, d, false);
                nouvelle = rest.service.kit.KitRegles.quantiteLigne(d.getIntQUANTITY(), ancienKit, qteKit);
            }
            int ancienPrix = d.getIntPRICE();
            int ancienneTva = d.getMontantTva();
            int servie = d.getIntQUANTITYSERVED() == null ? d.getIntQUANTITY() : d.getIntQUANTITYSERVED();
            d.setIntQUANTITY(nouvelle);
            d.setIntQUANTITYSERVED(Math.max(0, Math.min(nouvelle, servie - ancienKit + qteKit)));
            d.setIntAVOIR(nouvelle - d.getIntQUANTITYSERVED());
            d.setIntAVOIRSERVED(d.getIntQUANTITYSERVED());
            d.setBISAVOIR(d.getIntAVOIR() > 0);
            d.setIntPRICE(d.getIntPRICEUNITAIR() * nouvelle);
            d.setMontantTva(calculeTva(famille.getLgCODETVAID(), d.getIntPRICE()));
            d.setDtUPDATED(new Date());
            tp.setIntPRICE(tp.getIntPRICE() + d.getIntPRICE() - ancienPrix);
            tp.setMontantTva(tp.getMontantTva() + d.getMontantTva() - ancienneTva);
            if (Boolean.TRUE.equals(d.getBoolACCOUNT())) {
                tp.setIntACCOUNT(tp.getIntACCOUNT() + d.getIntPRICE() - ancienPrix);
            }
            emg.merge(d);
        }
        if (qteKit == 0) {
            if (part != null) {
                emg.remove(part);
            }
        } else {
            boolean nouvellePart = part == null;
            if (nouvellePart) {
                part = new dal.KitVenteLigne();
                part.setKitVente(kv);
                part.setProduitId(produitId);
            }
            part.setDetailId(d.getLgPREENREGISTREMENTDETAILID());
            part.setQuantite(qteKit);
            part.setPrixUnitaire(d.getIntPRICEUNITAIR() == null ? 0 : d.getIntPRICEUNITAIR());
            if (nouvellePart) {
                emg.persist(part);
            }
        }
        tp.setDtUPDATED(new Date());
        emg.merge(tp);
        return null;
    }

    /**
     * Vente par kit : vente creee par le scan d'un kit (createPreVente / createPreVenteVo, ligne du premier composant)
     * : la ligne revient au prix de la fiche sans promotion et sa part est notee pour le kit.
     */
    @Override
    public void rattacherPremiereLigneAuKit(String venteId, String kitVenteId, String produitId, int qteKit) {
        TPreenregistrement tp = getEm().find(TPreenregistrement.class, venteId);
        dal.KitVente kv = getEm().find(dal.KitVente.class, kitVenteId);
        for (TPreenregistrementDetail d : getItems(tp)) {
            if (produitId.equals(d.getLgFAMILLEID().getLgFAMILLEID())) {
                retarifierLigne(tp, d, false);
                dal.KitVenteLigne part = new dal.KitVenteLigne();
                part.setKitVente(kv);
                part.setProduitId(produitId);
                part.setDetailId(d.getLgPREENREGISTREMENTDETAILID());
                part.setQuantite(Math.min(qteKit, d.getIntQUANTITY()));
                part.setPrixUnitaire(d.getIntPRICEUNITAIR() == null ? 0 : d.getIntPRICEUNITAIR());
                getEm().persist(part);
            }
        }
        getEm().merge(tp);
    }

    /**
     * Statuts qui TERMINENT une vente : « is_Closed » (la vente a donne ses mouvements de stock et sa recette), «
     * cancel » et « delete » (vente annulee ou supprimee). C'est cela, et cela seul, que le controle doit refuser.
     */
    private static final java.util.Set<String> STATUTS_VENTE_TERMINEE = java.util.Collections
            .unmodifiableSet(new java.util.HashSet<>(java.util.Arrays.asList(Constant.STATUT_IS_CLOSED,
                    Constant.STATUT_CANCEL, Constant.STATUT_DELETE)));

    /**
     * Une vente se modifie tant qu'elle n'est pas terminee : vente ordinaire (« is_Process »), prevente (« pending »,
     * jusqu'a « Terminer la prevente »), proforma (« devis », jusqu'a sa transformation en vente).
     *
     * <p>
     * Le controle enumerait au depart les statuts autorises. Chaque parcours qui utilise un autre statut se voyait
     * alors refuse avec le message d'une vente cloturee : la prevente au deuxieme produit (retour du 12/09), puis la
     * proforma au deuxieme produit (retour du 14/09). La regle est donc inversee : on refuse les statuts qui terminent
     * une vente, et tout parcours de composition -- ceux d'aujourd'hui comme ceux de demain -- reste possible. Un
     * statut absent reste refuse : une vente sans statut n'est pas une vente en cours.
     * </p>
     */
    static boolean venteEnCours(TPreenregistrement tp) {
        return tp != null && tp.getStrSTATUT() != null && !STATUTS_VENTE_TERMINEE.contains(tp.getStrSTATUT());
    }

    /**
     * Motif de refus quand la vente visee n'est plus modifiable, null si le traitement peut se poursuivre.
     *
     * Constate en officine : l'ecran envoie l'identifiant d'une vente disparue ou deja cloturee (type de vente change,
     * vente reprise ailleurs, ecran reste ouvert). Le serveur allait alors chercher la vente avec un identifiant absent
     * ou inconnu et tombait en erreur 500, sans rien dire a la caissiere.
     */
    @Override
    public String controleVenteModifiable(String venteId) {
        if (StringUtils.isBlank(venteId)) {
            return "La vente n'est plus identifiée à l'écran : actualisez l'écran de vente avant de continuer.";
        }
        TPreenregistrement tp = this.getEm().find(TPreenregistrement.class, venteId);
        if (tp == null) {
            return "Cette vente n'existe plus : actualisez l'écran de vente avant de continuer.";
        }
        if (venteEnCours(tp)) {
            return null;
        }
        return messageVenteNonModifiable(tp.getStrREF(), tp.getDtUPDATED(), tp.getStrSTATUT());
    }

    /**
     * Demande 64 (regle du pharmacien, 19/11) : payer a la borne par mobile money termine la vente. Tant qu'un paiement
     * mobile money est recu (ou en cours) sur une vente pas encore cloturee, son panier ne bouge plus : ni ajout, ni
     * retrait, ni quantite, ni remise, ni tiers payant, ni type de vente. Sinon le net passerait sous le montant paye,
     * sans avoir ni remboursement possible. La vente se termine au comptoir avec ce paiement, au meme montant.
     */
    @Override
    public String controleModificationPanier(String venteId) {
        String motif = controleVenteModifiable(venteId);
        return motif != null ? motif : controlePreventePayee(venteId);
    }

    /**
     * Demande 64, point 1 : avant d'encaisser a la borne, la vente doit pouvoir etre cloturee par ce compte, avec les
     * memes controles que {@link #updateVenteClotureComptant} (caisse ouverte, lignes, stock, ordonnancier, montant,
     * avoir). Lecture seule : aucun verrou, rien d'ecrit. Motif du refus, ou null.
     */
    @Override
    public String controleClotureComptantPossible(TUser user, String venteId) {
        if (user == null || !checkResumeCaisse(user).isPresent()) {
            return "la caisse de la borne est fermée.";
        }
        TPreenregistrement tp = StringUtils.isBlank(venteId) ? null : getEm().find(TPreenregistrement.class, venteId);
        if (tp == null || !venteEnCours(tp)) {
            return "la vente n'est plus en cours.";
        }
        List<TPreenregistrementDetail> items = getItems(tp);
        if (CollectionUtils.isEmpty(items)) {
            return "la vente n'a aucun produit.";
        }
        TEmplacement emplacement = ContexteVenteDepot.emplacementDeVente(tp);
        Optional<String> invendable = produitDetailInvendable(items, emplacement);
        if (invendable.isPresent()) {
            return "stock insuffisant pour " + invendable.get() + ".";
        }
        Map<TFamille, Integer> parProduit = new java.util.LinkedHashMap<>();
        items.forEach(it -> parProduit.merge(it.getLgFAMILLEID(), valeur(it.getIntQUANTITY()), Integer::sum));
        for (Map.Entry<TFamille, Integer> e : parProduit.entrySet()) {
            if (e.getValue() > 0 && !forcerStock(e.getValue(), e.getKey().getLgFAMILLEID(), emplacement)) {
                return "stock insuffisant pour " + e.getKey().getStrNAME() + ".";
            }
        }
        if (gererOrdoncier() && checkOrdonnancier(items)) {
            if (tp.getMedecin() == null) {
                return "la vente contient un produit de l'ordonnancier : le médecin est à saisir au comptoir.";
            }
            if (tp.getClient() == null) {
                return "la vente contient un produit de l'ordonnancier : le client est à saisir au comptoir.";
            }
        }
        if (diffAmount(tp.getIntPRICE(), items)) {
            return "le montant de la vente est à recalculer au comptoir.";
        }
        if (checkAvoir(items) && tp.getClient() == null) {
            return "la vente comporte un avoir : le client est à saisir au comptoir.";
        }
        return null;
    }

    /** Motif de refus si la vente porte un paiement mobile money paye (ou en cours) non cloture, null sinon. */
    String controlePreventePayee(String venteId) {
        if (StringUtils.isBlank(venteId)) {
            return null;
        }
        List<?> l;
        try {
            l = this.getEm()
                    .createNativeQuery("SELECT operateur, montant, statut FROM paiement_mobile"
                            + " WHERE vente_id = ?1 AND cloture = 0 AND (statut = 'paye'"
                            + " OR (statut = 'en_attente' AND (expire_at IS NULL OR expire_at > NOW())))"
                            + " ORDER BY statut = 'paye' DESC LIMIT 1")
                    .setParameter(1, venteId).getResultList();
        } catch (RuntimeException e) {
            // base sans la table des paiements mobile money : aucun paiement, rien a verrouiller
            return null;
        }
        if (l.isEmpty()) {
            return null;
        }
        Object[] r = (Object[]) l.get(0);
        return util.paiements.ClotureComptoir.refusModificationPanier(util.paiements.Operateur.de(String.valueOf(r[0])),
                ((Number) r[1]).intValue(), "paye".equals(String.valueOf(r[2])));
    }

    /**
     * Motif de refus du calcul du net a payer d'une vente tiers payant, null quand le calcul peut se faire.
     *
     * Constate en officine : le client venait d'etre detache de la vente et l'ecran redemandait le net assurance ; le
     * calcul cherchait la remise du client absent et tombait en erreur 500.
     */
    @Override
    public String controleCalculNetAssurance(SalesParams params) {
        if (params == null) {
            return "Aucune donnée n'a été reçue pour ce calcul : actualisez l'écran de vente.";
        }
        String motif = controleVenteModifiable(params.getVenteId());
        if (motif != null) {
            return motif;
        }
        TPreenregistrement tp = this.getEm().find(TPreenregistrement.class, params.getVenteId());
        if (tp.getClient() == null) {
            return "Cette vente n'a plus de client : rattachez le client avant de demander le net à payer.";
        }
        if (params.getTierspayants() == null || params.getTierspayants().isEmpty()) {
            return "Aucun tiers payant n'est retenu sur cette vente : ajoutez-le avant de demander le net à payer.";
        }
        return null;
    }

    /** Motif de refus de l'ajout d'un produit a une vente en cours, null quand l'ajout peut se faire. */
    @Override
    public String controleAjoutProduit(SalesParams params) {
        if (params == null) {
            return "Aucune donnée n'a été reçue pour cet ajout : actualisez l'écran de vente.";
        }
        String motif = controleModificationPanier(params.getVenteId());
        if (motif != null) {
            return motif;
        }
        if (StringUtils.isBlank(params.getProduitId())) {
            return "Aucun produit n'a été retenu : choisissez le produit dans la liste avant de valider la quantité.";
        }
        if (this.getEm().find(TFamille.class, params.getProduitId()) == null) {
            return "Ce produit n'existe plus dans le fichier des articles : actualisez l'écran de vente.";
        }
        if (params.getQte() <= 0) {
            return "La quantité doit être supérieure à zéro.";
        }
        return null;
    }

    /**
     * Nombre de produits d'une vente cloturee qui ne sont jamais sortis du stock.
     *
     * MvtProduitServiceImpl.updateVenteStock fait DEUX choses dans la meme boucle : il ecrit le mouvement dans
     * hmvtproduit ET passe la ligne a « is_Closed ». Une ligne restee a « is_Process » sous une vente « is_Closed »
     * signifie donc, de facon certaine, que le stock n'a jamais ete diminue pour ce produit.
     *
     * La regle ne regarde que les ventes cloturees : sur une vente en cours, « is_Process » est l'etat normal.
     */
    static int lignesSansSortieDeStock(String statutVente, List<String> statutsDesLignes) {
        if (!Constant.STATUT_IS_CLOSED.equals(statutVente) || statutsDesLignes == null) {
            return 0;
        }
        return (int) statutsDesLignes.stream().filter(Constant.STATUT_IS_PROGRESS::equals).count();
    }

    /**
     * Message de refus de l'annulation : les produits de cette vente ne sont jamais sortis du stock.
     *
     * On informe, sans orienter : l'annulation est impossible, il n'y a pas de geste de remplacement a proposer a la
     * caissiere. Le detail chiffre permet de retrouver la vente et de comprendre le refus.
     */
    static String messageAnnulationSansSortieStock(String reference, Date cloturee, int sansSortie, int total) {
        String quand = DateCommonUtils.formatDateHeureCreation(cloturee);
        String produits;
        if (sansSortie >= total) {
            produits = total <= 1 ? "son produit n'est jamais sorti du stock"
                    : "aucun de ses " + total + " produits n'est jamais sorti du stock";
        } else {
            produits = sansSortie == 1 ? "1 de ses " + total + " produits n'est jamais sorti du stock"
                    : sansSortie + " de ses " + total + " produits ne sont jamais sortis du stock";
        }
        String vente = StringUtils.isBlank(reference) ? "cette vente" : "la vente N° " + reference;
        if (!quand.isEmpty()) {
            vente = vente + ", clôturée le " + quand + ",";
        }
        return "Annulation refusée : " + vente + " n'a pas diminué le stock — " + produits
                + ". L'annuler remettrait en stock des produits qui n'en sont jamais sortis, et le stock affiché"
                + " passerait au-dessus du stock réel. L'incident est signalé au Centre de Support.";
    }

    /** Statuts des lignes d'une vente, en une requete : la regle ci-dessus n'a besoin que de ceux-la. */
    private List<String> statutsDesLignes(String venteId) {
        try {
            return this.getEm()
                    .createQuery("SELECT d.strSTATUT FROM TPreenregistrementDetail d"
                            + " WHERE d.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1", String.class)
                    .setParameter(1, venteId).getResultList();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Lecture des statuts des lignes de la vente " + venteId, e);
            return Collections.emptyList();
        }
    }

    /**
     * Motif de refus de l'annulation, null quand l'annulation peut se faire.
     *
     * Constate en officine : des ventes cloturees portent des lignes restees « is_Process », donc jamais destockees —
     * soit parce que la cloture s'est interrompue avant la sortie de stock, soit parce que la vente a ete modifiee
     * apres coup. annulerVente recredite le stock ligne par ligne sans verifier que la sortie a eu lieu : sur une telle
     * vente, l'annulation cree un ecart au lieu d'en corriger un.
     */
    private String controleAnnulationVente(TPreenregistrement tp) {
        List<String> statuts = statutsDesLignes(tp.getLgPREENREGISTREMENTID());
        int sansSortie = lignesSansSortieDeStock(tp.getStrSTATUT(), statuts);
        if (sansSortie == 0) {
            return null;
        }
        signalerAnnulationSansSortieStock(tp, sansSortie, statuts.size());
        return messageAnnulationSansSortieStock(tp.getStrREF(), tp.getDtUPDATED(), sansSortie, statuts.size());
    }

    private void signalerAnnulationSansSortieStock(TPreenregistrement tp, int sansSortie, int total) {
        try {
            String date = DateCommonUtils.formatDateHeureCreation(tp.getDtUPDATED());
            TUser caissier = tp.getLgUSERCAISSIERID() != null ? tp.getLgUSERCAISSIERID() : tp.getLgUSERID();
            String login = caissier != null ? caissier.getStrLOGIN() : "?";
            rest.service.dto.SupportEventDTO dto = new rest.service.dto.SupportEventDTO();
            dto.setType("APPLICATION");
            dto.setNiveau(dal.ApplicationEvent.NIVEAU_WARN);
            dto.setModule("VENTE");
            dto.setMessageCourt("Annulation refusée : vente clôturée dont les produits ne sont jamais sortis du stock");
            dto.setUrlOuEcran("Vente " + StringUtils.defaultString(tp.getStrREF()) + " du " + date);
            dto.setStack("La sortie de stock n'a pas eu lieu pour " + sansSortie + " ligne(s) sur " + total
                    + " : les recréditer augmenterait le stock de produits jamais sortis."
                    + " Seul un comptage physique peut trancher l'état réel de ces articles.");
            dto.setPayloadJson(new JSONObject().put("venteId", tp.getLgPREENREGISTREMENTID())
                    .put("reference", StringUtils.defaultString(tp.getStrREF())).put("date", date)
                    .put("montant", tp.getIntPRICE()).put("lignesSansSortie", sansSortie).put("lignesTotal", total)
                    .put("caissier", login).toString());
            supportEventService.record(dto, login);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Signalement au support d'une annulation refusee", e);
        }
    }

    /**
     * Message de refus, selon la raison : une vente cloturee se reprend par « Ventes terminees », une vente annulee ou
     * supprimee ne se reprend pas du tout. Dire « cloturee » dans tous les cas envoyait la caissiere chercher une vente
     * qui n'est pas dans cette liste.
     */
    static String messageVenteNonModifiable(String reference, Date cloturee, String statut) {
        if (statut == null || Constant.STATUT_IS_CLOSED.equals(statut)) {
            return messageVenteNonModifiable(reference, cloturee);
        }
        return "Cette vente" + (StringUtils.isBlank(reference) ? "" : " (N° " + reference + ")")
                + " a été annulée ou supprimée : elle ne peut plus être modifiée. Ouvrez une nouvelle vente.";
    }

    /** Message de refus : la vente n'est plus en cours, le retrait passe par les ventes terminees. */
    static String messageVenteNonModifiable(String reference, Date cloturee) {
        String quand = DateCommonUtils.formatDateHeureCreation(cloturee);
        return "Cette vente" + (StringUtils.isBlank(reference) ? "" : " (N° " + reference + ")") + " a été clôturée"
                + (quand.isEmpty() ? "" : " le " + quand)
                + " : elle ne peut plus être modifiée ici. Pour retirer un produit, passez par"
                + " « Ventes terminées » puis « Modifier ».";
    }

    @Override
    public TPreenregistrement removePreenregistrementDetail(String itemId) {
        EntityManager emg = this.getEm();
        // Meme regle appliquee au plus pres de la suppression : une vente cloturee entre l'affichage de l'ecran et
        // le clic ne doit pas perdre une ligne.
        if (controleRetraitLigne(itemId) != null) {
            return null;
        }
        try {
            TPreenregistrementDetail tpd = emg.find(TPreenregistrementDetail.class, itemId);
            TPreenregistrement tp = tpd.getLgPREENREGISTREMENTID();
            tp.setIntPRICE(tp.getIntPRICE() - tpd.getIntPRICE());
            tp.setMontantTva(tp.getMontantTva() - tpd.getMontantTva());

            if (tpd.getBoolACCOUNT()) {
                tp.setIntACCOUNT(tp.getIntACCOUNT() - tpd.getIntPRICE());
            }
            // Tracabilite : produit retire d'une vente (ecran "Suppressions de vente")
            venteSuppressionService.logProduitSuppression(tp, tpd, this.sessionHelperService.getCurrentUser());
            emg.merge(tp);
            emg.remove(tpd);
            return tp;
        } catch (Exception e) {
            return null;

        }
    }

    public boolean checkIsVentePossible(TFamilleStock oTFamilleStock, int qte) {
        return oTFamilleStock.getIntNUMBERAVAILABLE() >= qte;
    }

    private boolean boonDejaUtilise(String refBon, String cmpt) {
        try {
            TypedQuery<TPreenregistrementCompteClientTiersPayent> q = getEm().createQuery(
                    "SELECT o FROM  TPreenregistrementCompteClientTiersPayent o WHERE o.strREFBON=?1 AND o.lgCOMPTECLIENTTIERSPAYANTID.lgTIERSPAYANTID.lgTIERSPAYANTID =?2 AND o.strSTATUT =?3 AND o.lgPREENREGISTREMENTID.strSTATUT=?4",
                    TPreenregistrementCompteClientTiersPayent.class);
            q.setParameter(1, refBon);
            q.setParameter(2, cmpt);
            q.setParameter(3, STATUT_IS_CLOSED);
            q.setParameter(4, STATUT_IS_CLOSED);
            q.setMaxResults(1);
            return q.getSingleResult() != null;
        } catch (Exception e) {
            return false;
        }

    }

    public void createTPreenregistrementCompteClientTiersPayent(TPreenregistrement oTPreenregistrement,
            TCompteClientTiersPayant oTCompteClientTiersPayant, int taux, String strREFBON) throws Exception {
        Date today = new Date();
        TPreenregistrementCompteClientTiersPayent preenregistrementCompteClientTiersPayent = new TPreenregistrementCompteClientTiersPayent(
                UUID.randomUUID().toString());
        preenregistrementCompteClientTiersPayent.setLgPREENREGISTREMENTID(oTPreenregistrement);
        preenregistrementCompteClientTiersPayent.setLgCOMPTECLIENTTIERSPAYANTID(oTCompteClientTiersPayant);
        preenregistrementCompteClientTiersPayent.setDtCREATED(today);
        preenregistrementCompteClientTiersPayent.setDtUPDATED(today);
        preenregistrementCompteClientTiersPayent.setIntPERCENT(taux);
        preenregistrementCompteClientTiersPayent.setIntPRICE(0);
        preenregistrementCompteClientTiersPayent.setIntPRICERESTE(0);
        preenregistrementCompteClientTiersPayent.setStrREFBON(strREFBON);
        preenregistrementCompteClientTiersPayent.setStrSTATUTFACTURE("unpaid");
        preenregistrementCompteClientTiersPayent
                .setDblQUOTACONSOVENTE(oTCompteClientTiersPayant.getDblQUOTACONSOVENTE() != null
                        ? oTCompteClientTiersPayant.getDblQUOTACONSOVENTE() : 0);
        preenregistrementCompteClientTiersPayent.setStrSTATUT(oTPreenregistrement.getStrSTATUT());
        em.persist(preenregistrementCompteClientTiersPayent);
        oTPreenregistrement.setStrINFOSCLT(oTCompteClientTiersPayant.getLgCOMPTECLIENTID().getLgCOMPTECLIENTID());
        if (oTCompteClientTiersPayant.getIntPRIORITY() == 1) {
            oTPreenregistrement.setStrREFBON(strREFBON);

        }

    }

    public void createPreenregistrementTierspayant(List<TiersPayantParams> tierspayants, TPreenregistrement otp)
            throws Exception {
        for (TiersPayantParams v : tierspayants) {
            TCompteClientTiersPayant cmp = em.find(TCompteClientTiersPayant.class, v.getCompteTp());
            createTPreenregistrementCompteClientTiersPayent(otp, cmp, v.getTaux(), v.getNumBon());
        }

    }

    public boolean checkpricevente(TFamille oFamille, int newPu) {
        try {
            TParameters oTParameters = em.find(TParameters.class, Constant.KEY_MAX_PRICE_POURCENT_VENTE);
            int intPRICECOEF = (oFamille.getIntPRICE() * Integer.valueOf(oTParameters.getStrVALUE())) / 100;
            if ((!((oFamille.getIntPRICE() - intPRICECOEF) <= newPu))
                    || (!(newPu <= (oFamille.getIntPRICE() + intPRICECOEF)))) {
                return false;

            }
        } catch (Exception e) {
            return false;
        }
        return true;
    }

    @Override
    public JSONObject transformerVente(SalesParams salesParams) {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            String payee = controlePreventePayee(salesParams.getVenteId());
            if (payee != null) {
                return json.put("success", false).put("msg", payee);
            }
            TPreenregistrement tp = emg.find(TPreenregistrement.class, salesParams.getVenteId());
            String refusKit = refusTypeAvecKit(tp, salesParams.getTypeVenteId());
            if (refusKit != null) {
                return json.put("success", false).put("msg", refusKit);
            }

            if (salesParams.getTypeVenteId().equals(Parameter.VENTE_COMPTANT)
                    && !tp.getLgTYPEVENTEID().getLgTYPEVENTEID().equals(Parameter.VENTE_COMPTANT)) {
                List<TPreenregistrementCompteClientTiersPayent> list = getClientTiersPayents(
                        tp.getLgPREENREGISTREMENTID());
                list.forEach((op) -> {
                    emg.remove(op);
                });
            }
            tp.setLgTYPEVENTEID(typeVenteFromId(salesParams.getTypeVenteId()));
            tp.setStrTYPEVENTE(salesParams.getTypeVenteId().equals(Parameter.VENTE_COMPTANT)
                    ? Parameter.KEY_VENTE_NON_ORDONNANCEE : Parameter.KEY_VENTE_ORDONNANCE);
            // audit 05 PR-01 : promotion au comptant seulement
            if (venteAvecPromotion(tp)) {
                appliquerPromotions(tp);
            } else {
                retirerPromotions(tp);
            }
            tp.setDtUPDATED(new Date());
            emg.merge(tp);

            json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {

            try {
                json.put("success", false).put("msg", "Erreur :: l'opération a échouée");
            } catch (JSONException ex) {
                Logger.getLogger(SalesServiceImpl.class.getName()).log(Level.SEVERE, null, ex);
            }
        }
        return json;
    }

    @Override
    public JSONObject updateayantdroit(SalesParams params) {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            TPreenregistrement tp = emg.find(TPreenregistrement.class, params.getVenteId());
            TAyantDroit oTAyantDroit = emg.find(TAyantDroit.class, params.getAyantDroitId());

            if (oTAyantDroit != null && tp != null) {
                tp.setStrFIRSTNAMECUSTOMER(oTAyantDroit.getStrFIRSTNAME());
                tp.setStrLASTNAMECUSTOMER(oTAyantDroit.getStrLASTNAME());
                tp.setDtUPDATED(new Date());
                tp.setAyantDroit(oTAyantDroit);
                emg.merge(tp);
            }

            json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {

            try {
                json.put("success", false).put("msg", "Erreur :: l'opération a échouée");
            } catch (JSONException ex) {
                Logger.getLogger(SalesServiceImpl.class.getName()).log(Level.SEVERE, null, ex);
            }
        }
        return json;
    }

    private int qtyUg(int stockUg, int qtyVendue) {
        int ugVendue = 0;
        try {
            if (qtyVendue <= stockUg) {
                ugVendue = qtyVendue;
            } else {
                ugVendue = stockUg;
            }

        } catch (Exception e) {
        }
        return ugVendue;
    }

    private int margeUg(int qteUg, int qtyVendue, int montantMage) {
        int margeUg = 0;
        try {
            margeUg = (qteUg * montantMage) / qtyVendue;
        } catch (Exception e) {
        }
        return margeUg;
    }

    private boolean checkAvoir(List<TPreenregistrementDetail> list) {
        java.util.function.Predicate<TPreenregistrementDetail> p = e -> e.getBISAVOIR();
        return list.stream().anyMatch(p);
    }

    /**
     * La vente contient-elle un produit de l'ordonnancier ? La regle est celle de TFamille.estProduitOrdonnancier (cas
     * 3 du 03/11/2026) : la meme que pour le registre, et sans plantage quand le code tableau est a NULL.
     */
    static boolean checkOrdonnancier(List<TPreenregistrementDetail> list) {
        return list.stream().anyMatch(e -> e.getLgFAMILLEID() != null && e.getLgFAMILLEID().estProduitOrdonnancier());
    }

    private TTypeReglement findById(String id) {
        if (StringUtils.isNotEmpty(id)) {
            if ("Especes".equals(id) || "4".equals(id)) {
                return this.getEm().find(TTypeReglement.class, "1");
            } else {
                return this.getEm().find(TTypeReglement.class, id);
            }
        }
        return this.getEm().find(TTypeReglement.class, "1");
    }

    private TTypeRecette findTTypeRecetteById() {
        return em.find(TTypeRecette.class, "1");
    }

    private String statutDiff(String v) {
        return v.equals(REGL_DIFF) ? DIFFERE : NON_DIFFERE;

    }

    private TModeReglement findByIdMod(String id) {
        return this.getEm().find(TModeReglement.class, id);
    }

    private TModeReglement findModeReglement(String idTypeRegl) {
        TModeReglement modeReglement;
        switch (idTypeRegl) {
        case "1":
        case "4":
            modeReglement = findByIdMod("1");
            break;
        case "2":
            modeReglement = findByIdMod("2");
            break;
        case "3":
            modeReglement = findByIdMod("5");
            break;
        case "6":
            modeReglement = findByIdMod("7");
            break;
        case "5":
            modeReglement = findByIdMod("6");
            break;
        case "7":
            modeReglement = findByIdMod(MODE_ORANGE);
            break;
        case "8":
            modeReglement = findByIdMod("8");
            break;
        case "9":
            modeReglement = findByIdMod("9");
            break;
        case "10":
            modeReglement = findByIdMod("11");
            break;
        default:
            modeReglement = findByIdMod(idTypeRegl);
            break;

        }
        return modeReglement;
    }

    public TReglement createTReglement(TUser user, TModeReglement modeReglement, String compteClient, String ref,
            String banque, String lieu, String comment, String statut, String customer) {
        TReglement reglement = new TReglement();
        reglement.setLgREGLEMENTID(UUID.randomUUID().toString());
        reglement.setStrBANQUE(banque);
        reglement.setStrCODEMONNAIE("Fr");
        reglement.setStrCOMMENTAIRE(comment);
        reglement.setStrLIEU(lieu);
        reglement.setStrFIRSTLASTNAME(customer);
        reglement.setStrREFRESSOURCE(ref);
        reglement.setIntTAUX(0);
        reglement.setDtCREATED(new Date());
        reglement.setDtUPDATED(reglement.getDtCREATED());
        reglement.setLgMODEREGLEMENTID(modeReglement);
        reglement.setDtREGLEMENT(reglement.getDtCREATED());
        reglement.setLgUSERID(user);
        reglement.setBoolCHECKED(true);
        reglement.setStrSTATUT(statut);
        this.getEm().persist(reglement);
        return reglement;
    }

    public void addDiffere(TCompteClient oTCompteClient, TPreenregistrement p, Integer montantPaye, TUser user) {
        TPreenregistrementCompteClient oTPreenregistrementCompteClient = new TPreenregistrementCompteClient(
                UUID.randomUUID().toString());
        oTPreenregistrementCompteClient.setDtCREATED(new Date());
        oTPreenregistrementCompteClient.setDtUPDATED(oTPreenregistrementCompteClient.getDtCREATED());
        oTPreenregistrementCompteClient.setLgCOMPTECLIENTID(oTCompteClient);
        oTPreenregistrementCompteClient.setLgPREENREGISTREMENTID(p);
        oTPreenregistrementCompteClient.setLgUSERID(user);
        oTPreenregistrementCompteClient.setIntPRICE(partDueParLeClient(p));
        oTPreenregistrementCompteClient
                .setIntPRICERESTE(detteDiffere(oTPreenregistrementCompteClient.getIntPRICE(), montantPaye));
        oTPreenregistrementCompteClient.setStrSTATUT(STATUT_IS_CLOSED);
        this.getEm().persist(oTPreenregistrementCompteClient);
    }

    /**
     * Dette d'une vente mise en differe a la cloture : part due par le client moins le montant paye, jamais negative.
     *
     * <p>
     * Defaut du 20/12 (confirme par caisse/test-dette-arrondi-differe-2012.js et DetteDiffereArrondiTest) : le net
     * affiche est la part arrondie a 5 F ; verser tout le net (1 485 pour une part de 1 484) laissait une dette de -1
     * F, comptee par la gestion des differes et plafonnee a 0 par le releve. Meme plancher que la modification d'une
     * dette (cloture d'une vente modifiee).
     */
    static int detteDiffere(int partClient, Integer montantPaye) {
        return Math.max(0, partClient - montantPaye);
    }

    /*
     * gestion de caisse G6 : la recette porte la date de la vente, comme la balance (mvttransaction.mvtdate) ; une
     * vente modifiee garde la date de la vente d'origine, sa recette aussi (decision du 03/11)
     */
    public TRecettes addRecette(Integer montant, String desc, String refId, TUser user, Date dateVente) {
        TRecettes recette = new TRecettes();
        recette.setIdRecette(UUID.randomUUID().toString());
        recette.setLgTYPERECETTEID(findTTypeRecetteById());
        recette.setIntAMOUNT(montant.doubleValue());
        recette.setDtCREATED(dateVente != null ? dateVente : new Date());
        recette.setDtUPDATED(recette.getDtCREATED());
        recette.setStrDESCRIPTION(desc);
        recette.setStrREFFACTURE(refId);
        recette.setStrCREATEDBY(user.getStrLOGIN());
        recette.setLgUSERID(user);
        em.persist(recette);

        return recette;
    }

    private TCompteClient findByClientId(String id) {
        if (id == null || "".equals(id)) {
            return null;
        }
        try {
            TypedQuery<TCompteClient> tq = em.createQuery(
                    "SELECT o FROM TCompteClient o WHERE o.lgCLIENTID.lgCLIENTID=?1 ", TCompteClient.class);
            tq.setParameter(1, id);
            tq.setMaxResults(1);
            return tq.getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    private Optional<TTypeMvtCaisse> getOne(String id) {
        try {
            return Optional.ofNullable(this.getEm().find(TTypeMvtCaisse.class, id));
        } catch (Exception e) {
            return Optional.empty();
        }
    }
    // Solution de contournement pour le bug PRES-603 non reproductible à ce jour

    /**
     * Charge la vente a cloturer SOUS VERROU EXCLUSIF.
     *
     * Deux demandes de cloture de la MEME vente peuvent partir a quelques millisecondes d'intervalle - double
     * declenchement du poste, relance apres une reponse qui tarde. Sans verrou, les deux lisent la vente encore
     * ouverte, les deux preparent leur mouvement de caisse, et la seconde se heurte a la contrainte unique
     * mvttransaction.pkey : la caissiere voit une erreur alors que la vente vient d'etre encaissee.
     *
     * Le verrou serialise ces demandes : la seconde attend la fin de la premiere, relit la vente dans son etat cloture
     * et repart par le controle d'idempotence. Il ne bloque que les cloture du MEME identifiant de vente, jamais deux
     * ventes differentes.
     *
     * Sans reglage particulier, une transaction bloquee fait attendre la suivante jusqu'au delai d'InnoDB
     * (innodb_lock_wait_timeout, 50 s par defaut) avant de rendre la main sur une erreur.
     */
    /**
     * Prend le verrou sur la vente a cloturer ET rend son statut, par une lecture SCALAIRE.
     *
     * Deux demandes de cloture de la MEME vente peuvent partir a quelques millisecondes d'intervalle - double
     * declenchement du poste, relance apres une reponse qui tarde. Sans verrou, les deux lisent la vente encore
     * ouverte, les deux preparent leur mouvement de caisse, et la seconde se heurte a la contrainte unique
     * mvttransaction.pkey : la caissiere voit une erreur alors que la vente vient d'etre encaissee.
     *
     * La lecture est volontairement scalaire, et non un chargement d'entite. Charger la vente sous verrou echouait : la
     * transaction concurrente vient de lui rattacher un reglement que celle-ci ne voit pas encore, et la resolution de
     * l'association levait EntityNotFoundException. Deux colonnes suffisent pour decider.
     *
     * Le verrou ne porte que sur CETTE vente : deux ventes differentes ne s'attendent jamais. Sans reglage particulier,
     * une transaction bloquee fait patienter la suivante jusqu'au delai d'InnoDB (innodb_lock_wait_timeout, 50 s par
     * defaut) avant de rendre la main sur une erreur.
     *
     * @return statut et indicateur de copie, ou {@code null} si la vente n'existe pas
     */
    private Object[] verrouillerEtLireVente(EntityManager emg, String venteId) {
        try {
            Object ligne = emg
                    .createNativeQuery("SELECT p.str_STATUT, p.copy, p.lg_USER_ID,"
                            + " DATE_FORMAT(p.dt_UPDATED, '%H:%i') FROM t_preenregistrement p"
                            + " WHERE p.lg_PREENREGISTREMENT_ID = ?1 FOR UPDATE")
                    .setParameter(1, venteId).getSingleResult();
            return (ligne instanceof Object[]) ? (Object[]) ligne : new Object[] { ligne, Boolean.FALSE, null, null };
        } catch (javax.persistence.NoResultException e) {
            return null;
        }
    }

    /**
     * Vente deja cloturee : reponse selon QUI redemande la cloture (lot 3).
     *
     * <p>
     * Meme caissier : reponse idempotente (succes, rien n'est rejoue) — c'est le cas du double appui ou de la reprise
     * apres coupure reseau, l'objectif « cloturer cette vente » est atteint.
     *
     * <p>
     * Caissier DIFFERENT : refus explicite nommant qui a valide et quand. Lui rendre un succes lui ferait croire qu'il
     * vient d'encaisser la vente alors qu'une autre caisse l'a deja fait — c'est exactement la double validation d'une
     * vente en attente rappelee sur deux postes.
     */
    private static util.TraceCloture.Envoi envoiDe(ClotureVenteParams params) {
        return new util.TraceCloture.Envoi(params.getEssaiCloture(), params.getEnvoiCloture(),
                params.getDeclencheurCloture(), System.currentTimeMillis());
    }

    private JSONObject reponseSelonDemandeur(JSONObject json, String chemin, String venteId, Object[] etatVente,
            TUser demandeur, util.TraceCloture.Envoi envoi) {
        String closerId = etatVente.length > 2 && etatVente[2] != null ? String.valueOf(etatVente[2]) : "";
        String heure = etatVente.length > 3 && etatVente[3] != null ? String.valueOf(etatVente[3]) : "";
        signalerDoubleCloture(chemin, venteId, etatVente[1], demandeur, envoi);
        if (demandeur != null && demandeur.getLgUSERID() != null && demandeur.getLgUSERID().equals(closerId)) {
            return reponseVenteDejaCloturee(json, venteId, etatVente[1]);
        }
        String nomCloseur = closerId;
        try {
            TUser closer = getEm().find(TUser.class, closerId);
            if (closer != null) {
                nomCloseur = closer.getStrFIRSTNAME() + " " + closer.getStrLASTNAME();
            }
        } catch (Exception e) {
            // le nom est un confort : l'identifiant suffit si la lecture echoue
        }
        return json.put("success", false).put("dejaCloturee", true).put("msg",
                "Cette vente a déjà été validée par " + nomCloseur + (heure.isEmpty() ? "" : " à " + heure)
                        + ". Elle ne peut pas être validée une seconde fois.");
    }

    // ------------------------------------------------------------------
    // Verrou de rappel des ventes en attente (lot 3) : une vente rappelee
    // par une caisse est marquee (qui + quand) ; une autre caisse qui tente
    // le rappel est prevenue et bloquee tant que le verrou n'est pas libere
    // ou expire. La protection absolue contre la double validation reste la
    // garde de cloture ci-dessus.
    // ------------------------------------------------------------------
    private static final int RAPPEL_EXPIRATION_MINUTES = 15;

    private String libelleCaisse(TUser tu) {
        if (tu == null) {
            return "";
        }
        return StringUtils.trimToEmpty(tu.getStrFIRSTNAME() + " " + tu.getStrLASTNAME());
    }

    @Override
    public JSONObject rappelerVenteEnAttente(String venteId, TUser tu) {
        JSONObject json = new JSONObject();
        try {
            EntityManager emg = this.getEm();
            Object[] etatVente = verrouillerEtLireVente(emg, venteId);
            if (etatVente == null) {
                return json.put("success", false).put("msg", "Vente introuvable");
            }
            if (Constant.STATUT_IS_CLOSED.equals(String.valueOf(etatVente[0]))) {
                return json.put("success", false).put("cloturee", true).put("msg",
                        "Cette vente a déjà été validée : elle n'est plus en attente.");
            }
            TPreenregistrement vente = emg.find(TPreenregistrement.class, venteId);
            String demandeur = libelleCaisse(tu);
            String detenteur = StringUtils.trimToEmpty(vente.getStrRAPPELPAR());
            boolean verrouActif = StringUtils.isNotEmpty(detenteur) && vente.getDtRAPPELLE() != null
                    && vente.getDtRAPPELLE().toInstant().isAfter(new Date().toInstant().minus(RAPPEL_EXPIRATION_MINUTES,
                            java.time.temporal.ChronoUnit.MINUTES));
            if (verrouActif && !detenteur.equals(demandeur)) {
                return json.put("success", false).put("verrouillee", true).put("msg",
                        "Caisse : " + detenteur + " a déjà rappelé cette vente");
            }
            vente.setStrRAPPELPAR(demandeur);
            vente.setDtRAPPELLE(new Date());
            emg.merge(vente);
            return json.put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "rappelerVenteEnAttente " + venteId, e);
            // En cas d'imprevu on n'empeche PAS le travail : le rappel passe sans verrou,
            // la garde de cloture reste la protection absolue.
            return json.put("success", true);
        }
    }

    @Override
    public JSONObject libererRappelVente(String venteId, TUser tu) {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement vente = this.getEm().find(TPreenregistrement.class, venteId);
            if (vente == null) {
                return json.put("success", true);
            }
            String demandeur = libelleCaisse(tu);
            // On ne libere que son propre verrou : liberer celui d'une autre caisse
            // rouvrirait la porte au double rappel.
            if (StringUtils.isEmpty(vente.getStrRAPPELPAR()) || vente.getStrRAPPELPAR().equals(demandeur)) {
                vente.setStrRAPPELPAR(null);
                vente.setDtRAPPELLE(null);
                this.getEm().merge(vente);
            }
            return json.put("success", true);
        } catch (Exception e) {
            LOG.log(Level.WARNING, "libererRappelVente " + venteId, e);
            return json.put("success", true);
        }
    }

    /**
     * Etat d'une vente, sans verrou.
     *
     * <p>
     * Le poste qui n'a pas recu la reponse de sa cloture ne sait pas si la vente est passee. Plutot que de lui faire
     * chercher dans les ventes terminees - ce qui revient a lui avouer un defaut et le laisse sans ticket - il demande
     * ici, et l'ecran enchaine tout seul : le ticket si elle est encaissee, la reprise sinon.
     *
     * <p>
     * Lecture SCALAIRE et sans verrou, volontairement : c'est justement quand le serveur peine que cette question est
     * posee, elle ne doit ni attendre un verrou, ni charger une entite et ses associations.
     */
    @Override
    public JSONObject statutVente(String venteId) {
        JSONObject json = new JSONObject();
        try {
            Object ligne = getEm().createNativeQuery("SELECT p.str_STATUT, p.str_REF FROM t_preenregistrement p"
                    + " WHERE p.lg_PREENREGISTREMENT_ID = ?1").setParameter(1, venteId).getSingleResult();
            Object[] valeurs = (ligne instanceof Object[]) ? (Object[]) ligne : new Object[] { ligne, null };
            String statut = valeurs[0] != null ? String.valueOf(valeurs[0]) : "";
            return json.put("success", true).put("trouvee", true)
                    .put("cloturee", Constant.STATUT_IS_CLOSED.equals(statut)).put("statut", statut)
                    .put("ref", valeurs[1] != null ? String.valueOf(valeurs[1]) : "");
        } catch (javax.persistence.NoResultException e) {
            // Vente inconnue : ce n'est pas une erreur, c'est une reponse. L'ecran en tirera qu'il n'y a rien a
            // imprimer.
            return json.put("success", true).put("trouvee", false).put("cloturee", false);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "statutVente " + venteId, e);
            return json.put("success", false).put("msg", "Etat de la vente indisponible");
        }
    }

    /**
     * Vente deja cloturee : on rend le meme succes que si l'on venait de la cloturer. L'objectif demande par la caisse
     * - cloturer cette vente - est atteint ; annoncer une erreur ferait recommencer une operation deja faite.
     */
    static JSONObject reponseVenteDejaCloturee(JSONObject json, String venteId, Object copie) {
        return json.put("success", true).put("msg", "Opération effectuée avec success").put("copy", estUneCopie(copie))
                .put("ref", venteId);
    }

    /**
     * Signale au Centre de Support qu'une SECONDE demande de cloture est arrivee sur une vente deja encaissee.
     *
     * <p>
     * La caissiere ne voit plus rien : c'est justement pour cela qu'il faut le tracer. Une seconde demande veut dire
     * que quelque chose a declenche deux fois - double appui, poste qui renvoie, coupure reseau suivie d'une reprise -
     * et sans ce journal, la correction rendrait le phenomene invisible au lieu de le rendre mesurable.
     *
     * <p>
     * L'evenement est unique et compte ses occurrences : le message reste identique d'un cas a l'autre et ne porte ni
     * reference ni identifiant, ce sont eux qui creeraient un evenement different a chaque vente. Le detail de la vente
     * concernee part dans le contenu de l'evenement. L'enregistrement est asynchrone : il ne peut ni ralentir la caisse
     * ni compromettre la transaction de cloture.
     */
    private void signalerDoubleCloture(String chemin, String venteId, Object copie, TUser utilisateur,
            util.TraceCloture.Envoi second) {
        try {
            /* les deux envois cote a cote : meme identifiant = renvoi du navigateur, sinon second envoi de l'ecran */
            util.TraceCloture.Envoi premier = util.TraceCloture.dernier(venteId);
            String origine = util.TraceCloture.decrire(premier, second);
            rest.service.dto.SupportEventDTO dto = new rest.service.dto.SupportEventDTO();
            dto.setType("APPLICATION");
            dto.setNiveau(dal.ApplicationEvent.NIVEAU_WARN);
            dto.setModule("VENTE");
            /* une categorie d origine par evenement : le support garde le contenu de la premiere occurrence */
            dto.setMessageCourt("Double demande de cloture (" + util.TraceCloture.categorie(premier, second) + ")");
            dto.setUrlOuEcran("POST " + chemin);
            dto.setStack("Seconde demande de cloture recue sur une vente deja encaissee."
                    + " Elle a recu un succes sans rien rejouer : la vente reste encaissee une seule fois.");
            dto.setPayloadJson(new JSONObject().put("vente", venteId).put("venteCopiee", estUneCopie(copie))
                    .put("caissier", utilisateur != null ? utilisateur.getLgUSERID() : "").put("origine", origine)
                    .put("explication",
                            "Deux validations sont parties pour la meme vente."
                                    + " A surveiller : si le compteur monte, chercher du cote du poste (double appui,"
                                    + " douchette, reprise apres coupure reseau) plutot que du cote du serveur.")
                    .toString());
            supportEventService.record(dto,
                    utilisateur != null ? utilisateur.getStrFIRSTNAME() + " " + utilisateur.getStrLASTNAME() : null);
            /*
             * L'evenement du support compte les cas ; il ne retient que la reference du premier, puisque tous se
             * regroupent sous la meme signature. La trace ci-dessous nomme CHAQUE vente concernee : c'est elle qui
             * permet ensuite de remonter au poste et a l'heure.
             */
            LOG.log(Level.WARNING, "Double demande de cloture sur la vente {0} ({1}) : {2}",
                    new Object[] { venteId, chemin, origine });
        } catch (Exception e) {
            // Le journal du support ne doit jamais peser sur une cloture de vente.
            LOG.log(Level.WARNING, "signalerDoubleCloture", e);
        }
    }

    /**
     * Lecture du drapeau « copie » venu d'une requete native : selon le pilote et la version de MySQL, la colonne
     * revient en booleen, en entier ou en chaine. Les trois formes doivent donner le meme resultat.
     */
    static boolean estUneCopie(Object valeur) {
        if (valeur == null) {
            return false;
        }
        if (valeur instanceof Boolean) {
            return (Boolean) valeur;
        }
        if (valeur instanceof Number) {
            return ((Number) valeur).intValue() != 0;
        }
        String texte = String.valueOf(valeur).trim();
        return "1".equals(texte) || "true".equalsIgnoreCase(texte);
    }

    private boolean isAlreadyClosedVente(TPreenregistrement tp, JSONObject json) {

        if (tp.getStrSTATUT().equals(Constant.STATUT_IS_CLOSED)) {
            json.put("success", true).put("msg", "Opération effectuée avec success").put("copy", tp.getCopy())
                    .put("ref", tp.getLgPREENREGISTREMENTID());
            return true;
        }
        return false;
    }

    @Override
    public JSONObject updateVenteClotureAssurance(ClotureVenteParams clotureVenteParams) {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        TPreenregistrement tp = null;
        try {
            final TUser tUser = this.sessionHelperService.getCurrentUser();
            clotureVenteParams.setUserId(tUser);
            if (!checkResumeCaisse(tUser).isPresent()) {
                json.put("success", false);
                json.put("msg", "Désolé votre caisse est fermée. Veuillez l'ouvrir avant de proceder à validation");
                return json;
            }

            String montantsInvalides = controleMontantsCloture(clotureVenteParams);
            if (montantsInvalides != null) {
                return json.put("success", false).put("msg", montantsInvalides).put("codeError", 0);
            }
            String codeMobileManquant = refusCodeMobile(clotureVenteParams);
            if (codeMobileManquant != null) {
                return json.put("success", false).put("msg", codeMobileManquant).put("codeError", CODE_MOBILE_MANQUANT);
            }
            // lot 6 : le reglement par ticket monnaie n'existe qu'au comptant (R3 : jamais de mode 21 sans ticket)
            if (montantTicketMonnaie(clotureVenteParams) > 0
                    || CollectionUtils.isNotEmpty(clotureVenteParams.getTicketsMonnaie())) {
                return json.put("success", false).put("codeError", 0).put("ticketMonnaieUtilisationRefusee", true)
                        .put("msg", TicketMonnaieService.REFUS_UTILISATION_TYPE_VENTE);
            }
            boolean isDiff = false;
            final String venteId = clotureVenteParams.getVenteId();
            /*
             * Verrou pris AVANT tout, et controle « deja cloturee » AVANT la branche des copies : place dans le sinon,
             * une nouvelle validation d'une vente copiee contournait ce controle et rejouait l'annulation de la vente
             * d'origine.
             */
            Object[] etatVente = verrouillerEtLireVente(emg, venteId);
            if (etatVente == null) {
                json.put("success", false);
                json.put("msg", "Vente introuvable");
                return json;
            }
            /* trace de l'envoi (support du 09/12) : comparee au premier si une seconde demande arrive */
            final util.TraceCloture.Envoi envoi = envoiDe(clotureVenteParams);
            if (Constant.STATUT_IS_CLOSED.equals(String.valueOf(etatVente[0]))) {
                return reponseSelonDemandeur(json, "/api/v1/vente/cloturer/assurance", venteId, etatVente,
                        clotureVenteParams.getUserId(), envoi);
            }
            /* plan du 14/12, point 8 : client ou tiers payant interdit de service (rien n'est encore ecrit) */
            String interditAssurance = InterdictionServir.verifier(emg, venteId, clotureVenteParams.getClientId(),
                    comptesTp(clotureVenteParams.getTierspayants()), idsTp(clotureVenteParams.getTierspayants()));
            if (interditAssurance != null) {
                return json.put("success", false).put("msg", interditAssurance).put("codeError",
                        InterdictionServir.CODE);
            }
            util.TraceCloture.noter(venteId, envoi);
            tp = emg.find(TPreenregistrement.class, venteId);
            // audit 05 PR-01 : une vente assurance n'a pas de prix promotionnel ; s'il en reste, les lignes reviennent
            // au prix public et la validation est a refaire sur le nouveau montant (rien n'est encaisse).
            if (retirerPromotions(tp) > 0) {
                emg.merge(tp);
                return json.put("success", false).put("codeError", 0).put("msg",
                        "Les prix promotionnels ont été retirés : une promotion ne s'applique qu'à la vente au comptant."
                                + " Vérifiez le nouveau montant puis validez à nouveau.");
            }
            // La vente quitte l'attente : son verrou de rappel n'a plus de raison d'etre
            tp.setStrRAPPELPAR(null);
            tp.setDtRAPPELLE(null);
            if (tp.getCopy()) {
                TPreenregistrement venteAsupprimer = getEm().find(TPreenregistrement.class, tp.getLgPARENTID());
                if (checkChargedCompteClientPreenregistrement(venteAsupprimer.getLgPREENREGISTREMENTID()).isPresent()
                        && Objects.isNull(venteAsupprimer.getCaution())) {
                    json.put("success", false);
                    json.put("msg", "Désolé la vente a été facturée");
                    return json;
                }
                if (venteSansChangement(tp, venteAsupprimer, clotureVenteParams)) {
                    return refusSansChangement(json);
                }
            }
            tp.setChecked(Boolean.TRUE);
            TModeReglement modeReglement = findModeReglement(clotureVenteParams.getTypeRegleId());
            Optional<TTypeMvtCaisse> typeMvtCaisse = getOne(KEY_PARAM_MVT_VENTE_ORDONNANCE);
            List<TPreenregistrementDetail> lstTPreenregistrementDetail = getItems(tp);// TODO: utiliser directement la
            if (CollectionUtils.isEmpty(lstTPreenregistrementDetail)) {
                json.put("success", false);
                json.put("msg", "Vous devez ajouter des lignes à la vente avant de la finaliser");
                json.put("codeError", 0);
                return json;
            }
            if (refuserVenteDetailInvendable(json, tp, lstTPreenregistrementDetail)) {
                return json;
            }
            /* vente par kit : parametre, type (jamais assurance), kit actif et complet, controles par le serveur */
            String refusKit = kitTraceService.refusCloture(tp, lstTPreenregistrementDetail);
            if (refusKit != null) {
                return json.put("success", false).put("msg", refusKit).put("codeError", 0);
            }
            int montant = tp.getIntPRICE();
            if (diffAmount(montant, lstTPreenregistrementDetail)) {
                json.put("success", false);
                json.put("msg", "Désolé impossible de terminer la vente. Veuillez recalculer le montant de la vente ");
                json.put("codeError", 0);
                return json;
            }
            // Plafond de credit des organismes : plus AUCUN refus a la cloture (retour d'officine).
            // La part tiers payant a ete ecretee a ce qu'il reste de l'encours au moment du calcul
            // du net a payer (TiersPayantCalculationService), la difference etant a la charge du
            // client - le meme fonctionnement que le plafond par vente.
            int amount;
            boolean isAvoir = checkAvoir(lstTPreenregistrementDetail);
            String statut = statutDiff(clotureVenteParams.getTypeRegleId());
            TUser vendeur = userFromId(clotureVenteParams.getUserVendeurId());
            TCompteClient compteClient = findByClientId(clotureVenteParams.getClientId());
            Optional<TParameters> takeInAcount = findParamettre("KEY_TAKE_INTO_ACCOUNT");
            TClient client = findClientById(clotureVenteParams.getClientId()).orElse(null);

            if (tp.getMedecin() == null && gererOrdoncier()) {
                boolean isOrdonnancier = checkOrdonnancier(lstTPreenregistrementDetail);
                if (isOrdonnancier) {
                    json.put("success", false);
                    json.put("msg", "Ajouter le médecin qui prescrit l'ordonnance");
                    json.put("codeError", 1);
                    return json;
                }

            }
            /*
             * Ticket monnaie sur la part du client d'une vente assurance, liee ou non (lot 3b, D13) : controle avant
             * toute ecriture, avec la part du serveur (net arrondi, lignes comptant comprises, celui que le poste
             * affiche) et les montants du poste avant que la vente comptant liee ne les partage. Sans le champ, rien ne
             * change.
             */
            TicketMonnaieService.Creation ticketMonnaie = null;
            if (clotureVenteParams.getMonnaieRemiseEffective() != null) {
                if (!VENTE_ASSURANCE_ID.equals(clotureVenteParams.getTypeVenteId())) {
                    return json.put("success", false).put("codeError", 0).put("ticketMonnaieRefuse", true)
                            .put("approbationRequise", false).put("msg", TicketMonnaieService.REFUS_TYPE_VENTE);
                }
                int partClientVente = Math.max(0,
                        DateConverter.arrondiModuloOfNumber(Objects.requireNonNullElse(tp.getIntCUSTPART(), 0), 5));
                try {
                    ticketMonnaie = ticketMonnaieService.preparer(tUser, partClientVente,
                            clotureVenteParams.getMontantRecu(), clotureVenteParams.getMontantPaye(),
                            clotureVenteParams.getMonnaieRemiseEffective(), clotureVenteParams.getTypeRegleId(),
                            typesReglements(clotureVenteParams), clotureVenteParams.getApprobateurBadge(),
                            clotureVenteParams.getApprobateurPin(), clotureVenteParams.getVenteId(),
                            clotureVenteParams.getPosteAccord());
                } catch (TicketMonnaieService.Refus r) {
                    annulerClotureIncomplete();
                    json.put("success", false).put("msg", r.getMessage()).put("codeError", 0)
                            .put("ticketMonnaieRefuse", true).put("approbationRequise", r.approbationRequise)
                            .put("pinRequis", r.pinRequis);
                    if (r.calcul != null) {
                        json.put("ticketMonnaie", new JSONObject().put("montant", r.calcul.ticket)
                                .put("monnaieDue", r.calcul.monnaieDue).put("monnaieRemise", r.calcul.monnaieRemise));
                    }
                    return json;
                }
            }
            /* tiers payant exclu ou depot de CETTE vente (audit CA-03 : il etait garde dans un champ de l'EJB) */
            java.util.concurrent.atomic.AtomicReference<TTiersPayant> payantExcluOuDepot = new java.util.concurrent.atomic.AtomicReference<>();
            /*
             * deux ventes closes en meme temps sur la meme caution : la seconde lit le solde laisse par la premiere.
             * Une modification rend aussi la part et le stock de sa vente d'origine.
             */
            TPreenregistrement venteModifiee = Boolean.TRUE.equals(tp.getCopy())
                    ? emg.find(TPreenregistrement.class, tp.getLgPARENTID()) : null;
            verrouillerCautions(venteModifiee, tp.getLgUSERID(), tp);
            /* audit CR-03 et N4 : tout refus annule les ecritures deja faites (lignes tiers payant, encours) */
            if (Objects.nonNull(tp.getCaution())) {
                String refusCaution = CautionTiersPayantServiceImpl
                        .refusCautionInformative(tp.getCaution().isDeductible());
                if (refusCaution == null) {
                    refusCaution = CautionTiersPayantServiceImpl.refusVente(
                            tp.getCaution().getMontant()
                                    + CautionTiersPayantServiceImpl.partRendue(emg, tp, tp.getCaution()),
                            clotureVenteParams.getTierspayants().get(0).getTpnet());
                }
                if (refusCaution != null) {
                    /* la marque de rappel, deja effacee plus haut, est gardee avec le reste de la vente */
                    annulerClotureIncomplete();
                    return json.put("success", false).put("msg", refusCaution);
                }
                if (!updateCaution(clotureVenteParams.getTierspayants().get(0), tp, tUser)) {
                    annulerClotureIncomplete();
                    return json.put("success", false).put("msg", "Désolé la vente a été facturée");
                }
            } else {
                JSONObject result = createPreenregistrementCompteClientTierspayant(clotureVenteParams.getTierspayants(),
                        tp, clotureVenteParams.isSansBon(), tUser, payantExcluOuDepot);
                if (result.has("success")) {
                    annulerClotureIncomplete();
                    return result;
                }
            }

            if (clotureVenteParams.getTypeVenteId().equals(VENTE_ASSURANCE_ID)) {
                Optional<TAyantDroit> ayantDroitop = findAyantDroit(clotureVenteParams.getAyantDroitId());
                if (ayantDroitop.isPresent()) {
                    TAyantDroit ayantDroit = ayantDroitop.get();
                    tp.setStrFIRSTNAMECUSTOMER(ayantDroit.getStrFIRSTNAME());
                    tp.setStrLASTNAMECUSTOMER(ayantDroit.getStrLASTNAME());
                    tp.setStrNUMEROSECURITESOCIAL(ayantDroit.getStrNUMEROSECURITESOCIAL());
                    tp.setAyantDroit(ayantDroit);
                    tp.setStrPHONECUSTOME(telephoneVente(client));
                }

                amount = montant - tp.getIntPRICEREMISE();
            } else {
                amount = montant - tp.getIntPRICEREMISE();
                if (client != null) {
                    tp.setStrFIRSTNAMECUSTOMER(client.getStrFIRSTNAME());
                    tp.setStrLASTNAMECUSTOMER(client.getStrLASTNAME());
                    tp.setStrNUMEROSECURITESOCIAL(client.getStrNUMEROSECURITESOCIAL());
                    tp.setStrPHONECUSTOME(telephoneVente(client));
                    tp.setClient(client);
                }

            }

            /* retours du 09/10 (1) : origine annulee seulement apres les controles (voir la vente au comptant) */
            if (tp.getCopy()) {
                String refusCopie = refusClotureCopie(tp, clotureVenteParams, compteClient);
                if (refusCopie != null) {
                    annulerClotureIncomplete();
                    return json.put("success", false).put("msg", refusCopie).put("codeError", 0);
                }
                TPreenregistrement venteAsupprimer = getEm().find(TPreenregistrement.class, tp.getLgPARENTID());
                annulerVenteAnterieur(tp.getLgUSERID(), venteAsupprimer);
                kitTraceService.annulerKits(venteAsupprimer.getLgPREENREGISTREMENTID(), tp.getLgUSERID(),
                        tp.getLgPREENREGISTREMENTID(), true);
                venteModifieeService.enregistrerModificationProduits(tp.getLgUSERID(), venteAsupprimer, tp);
                /* plan du 08/11, point 18 : le motif de la modification est valide avec la nouvelle vente */
                motifVenteService.validerModification(venteAsupprimer.getLgPREENREGISTREMENTID(),
                        tp.getLgPREENREGISTREMENTID());
            }
            /*
             * Cas 1 du 03/11/2026 : lignes cochees « C » -> vente comptant liee. Un seul point d'entree, emprunte
             * seulement si le parametre est actif ET qu'au moins une ligne est cochee ; sinon rien de ce bloc ne
             * s'execute et la cloture est celle d'aujourd'hui. Place apres les controles qui rendent la main sans
             * annuler la transaction : a partir d'ici tout refus l'annule, les deux ventes avec.
             */
            TPreenregistrement venteComptantLiee = null;
            ClotureVenteParams clotureComptant = null;
            if (rest.service.vente.LigneComptant.actif(emg)
                    && rest.service.vente.LigneComptant.aDesLignesComptant(lstTPreenregistrementDetail)) {
                List<TPreenregistrementDetail> restantes = rest.service.vente.LigneComptant
                        .lignesAssurance(lstTPreenregistrementDetail);
                if (restantes.isEmpty()) {
                    annulerClotureIncomplete();
                    return json.put("success", false).put("codeError", 0).put("msg",
                            "Toutes les lignes sont cochées au comptant : passez la vente au comptant, ou décochez au moins une ligne.");
                }
                venteComptantLiee = scinderLignesComptant(tp, lstTPreenregistrementDetail, tUser);
                clotureComptant = rest.service.vente.LigneComptant.parametresVenteComptant(clotureVenteParams,
                        lstTPreenregistrementDetail, venteComptantLiee.getLgPREENREGISTREMENTID());
                lstTPreenregistrementDetail = restantes;
                montant = tp.getIntPRICE();
                amount = montant - tp.getIntPRICEREMISE();
            }
            if (clotureVenteParams.getTypeRegleId().equals(REGL_DIFF)) {
                isDiff = true;
            }
            /* differe ou non : la ligne de dette copiee lors d'une modification est mise a jour ou neutralisee */
            updateDiffere(clotureVenteParams, tp, compteClient);
            TTypeVente oTTypeVente = typeVenteFromId(clotureVenteParams.getTypeVenteId());
            TReglement tReglement = createTReglement(tUser, modeReglement, "", tp.getLgPREENREGISTREMENTID(),
                    clotureVenteParams.getBanque(), clotureVenteParams.getLieux(), clotureVenteParams.getCommentaire(),
                    STATUT_IS_CLOSED, "");
            tp.setBWITHOUTBON(clotureVenteParams.isSansBon());
            tp.setLgTYPEVENTEID(oTTypeVente);
            tp.setLgREGLEMENTID(tReglement);
            tp.setLgUSERID(clotureVenteParams.getUserId());
            tp.setLgUSERVENDEURID(vendeur != null ? vendeur : clotureVenteParams.getUserId());
            appliquerConseil(tp, clotureVenteParams);
            tp.setLgUSERCAISSIERID(tp.getLgUSERID());
            tp.setStrREFTICKET(DateConverter.getShortId(10));
            tp.setBISAVOIR(isAvoir);
            tp.setStrSTATUT(STATUT_IS_CLOSED);
            tp.setStrTYPEVENTE(VENTE_ASSURANCE);
            tp.setStrSTATUTVENTE(statut);
            appliquerNatureCloture(tp, clotureVenteParams.getNatureVenteId());
            tp.setIntPRICEOTHER(tp.getIntPRICE());
            if (!tp.getCopy()) {
                tp.setDtUPDATED(new Date());
            }

            tp.setStrREF(buildRef(DateConverter.convertDateToLocalDate(tp.getDtUPDATED()),
                    ContexteVenteDepot.emplacementDeNumerotation(tp, tUser)).getReference());

            boolean keyAccount = test.test(takeInAcount);
            if (keyAccount) {
                tp.setIntPRICEOTHER(tp.getIntACCOUNT());
            }
            if (amount > 0) {

                addRecette(clotureVenteParams.getMontantPaye(), VENTE_ASSURANCE, tp.getLgPREENREGISTREMENTID(), tUser,
                        tp.getDtUPDATED());
            }
            TTypeReglement typeReglement = findById(clotureVenteParams.getTypeRegleId());
            MvtTransaction mvtTransaction = addTransaction(tUser, tp, montant, amount,
                    clotureVenteParams.getMontantRecu(), true, typeReglement, typeMvtCaisse.get(),
                    clotureVenteParams.getPartTP(), clotureVenteParams.getMontantPaye(), clotureVenteParams.getMarge(),
                    isDiff, clotureVenteParams.getTypeRegleId());
            addReglement(tp, mvtTransaction, clotureVenteParams);
            payerEnPoints(tp, clotureVenteParams, tUser);

            carnetAsDepotService.create(tp, mvtTransaction, payantExcluOuDepot.get());

            kitTraceService.marquerVendus(tp, lstTPreenregistrementDetail, tUser);
            mvtProduitService.updateVenteStock(tp, lstTPreenregistrementDetail);
            // plan du 06/11, point 5.1 : les prix de reference saisis a la caisse vont sur la fiche a la cloture
            prixReferenceService.validerSaisiesVente(tp.getLgPREENREGISTREMENTID());
            tp.setCompletionDate(new Date());
            emg.merge(tp);
            daterModificationALaVenteDOrigine(tp);
            if (venteComptantLiee != null) {
                /*
                 * Cas 1 du 03/11 : la vente comptant liee est cloturee par le code de la vente au comptant, dans la
                 * meme transaction (meme verrou, meme caisse deja controlee). Un refus annule les deux ventes.
                 */
                JSONObject resultatComptant = updateVenteClotureComptant(clotureComptant);
                if (!resultatComptant.optBoolean("success", false)) {
                    annulerClotureIncomplete();
                    return json.put("success", false).put("codeError", 0).put("msg",
                            "La vente comptant liée n'a pas été validée (" + resultatComptant.optString("msg", "")
                                    + ") : aucune des deux ventes n'est enregistrée.");
                }
                json.put("venteLiee", venteComptantLiee.getLgPREENREGISTREMENTID())
                        .put("refVenteLiee", venteComptantLiee.getStrREF()).put("refVente", tp.getStrREF())
                        .put("montantComptant", clotureComptant.getMontantPaye())
                        .put("partClient", clotureVenteParams.getMontantPaye());
            }
            JSONObject ticketCree = null;
            if (ticketMonnaie != null) {
                ticketCree = ticketMonnaieService.creer(ticketMonnaie, tUser, tp.getLgPREENREGISTREMENTID(),
                        client == null ? null : client.getLgCLIENTID(), tp.getStrREF());
                afficheurMontantAPayer(clotureVenteParams.getMonnaieRemiseEffective(), " MONNAIE:");
            } else if (clotureVenteParams.getMontantRemis() > 0) {
                afficheurMontantAPayer(clotureVenteParams.getMontantRemis(), " MONNAIE:");
            }
            marquerPoste(tp);
            json.put("success", true).put("copy", tp.getCopy()).put("msg", "Opération effectuée avec success")
                    .put("ref", tp.getLgPREENREGISTREMENTID());
            if (ticketCree != null) {
                json.put("ticketMonnaie", ticketCree);
            }
        } catch (FideliteService.PaiementPointsRefuse e) {
            annulerClotureIncomplete();
            json.put("success", false).put("msg", e.getMessage());
        } catch (Exception e) {
            annulerClotureIncomplete();
            LOG.log(Level.SEVERE, String.format("Erreur a la closture de la vente %s,%s,%s date :: %s",
                    tp.getLgPREENREGISTREMENTID(), tp.getStrREF(), tp.getLgUSERID().getLgUSERID(), LocalDateTime.now()),
                    e);

            try {
                json.put("success", false).put("msg", "Erreur: Echec de validation de la vente");
            } catch (JSONException ex) {

            }
        }
        return json;
    }

    /**
     * Cas 1 du 03/11/2026 : cree la vente comptant liee (meme client, vendeur, caisse, remise, medecin, emplacement) et
     * y deplace les lignes cochees « C » : une ligne n'appartient qu'a une vente, le stock ne sort qu'une fois. Les
     * totaux de la vente assurance sont ramenes aux lignes restantes ; sa part client perd le net des lignes deplacees
     * (le calcul du net l'y avait ajoute). Lien reciproque lg_VENTE_LIEE_ID. Dans la transaction et sous le verrou de
     * la cloture appelante.
     */
    private TPreenregistrement scinderLignesComptant(TPreenregistrement vo, List<TPreenregistrementDetail> lignes,
            TUser tUser) {
        EntityManager emg = getEm();
        List<TPreenregistrementDetail> cochees = rest.service.vente.LigneComptant.lignesComptant(lignes);
        int total = rest.service.vente.LigneComptant.montantTotal(cochees);
        int remise = rest.service.vente.LigneComptant.montantRemise(cochees);
        int tva = rest.service.vente.LigneComptant.montantTva(cochees);
        int account = rest.service.vente.LigneComptant.montantAccount(cochees);
        int remisePara = rest.service.vente.LigneComptant.remisePara(cochees);
        Date maintenant = new Date();

        TPreenregistrement vno = new TPreenregistrement(UUID.randomUUID().toString());
        vno.setLgUSERVENDEURID(vo.getLgUSERVENDEURID() != null ? vo.getLgUSERVENDEURID() : tUser);
        vno.setLgUSERCAISSIERID(tUser);
        vno.setLgUSERID(tUser);
        vno.setPkBrand("");
        vno.setEmplacementVente(vo.getEmplacementVente());
        vno.setMedecin(vo.getMedecin());
        vno.setStrREF(buildRefTmp(LocalDate.now(), ContexteVenteDepot.emplacementDeNumerotation(vo, tUser))
                .getReferenceTemp());
        vno.setLgREMISEID(vo.getLgREMISEID());
        vno.setRemise(vo.getRemise());
        vno.setClient(vo.getClient());
        vno.setStrFIRSTNAMECUSTOMER(vo.getClient() != null ? vo.getClient().getStrFIRSTNAME() : "");
        vno.setStrLASTNAMECUSTOMER(vo.getClient() != null ? vo.getClient().getStrLASTNAME() : "");
        vno.setStrPHONECUSTOME(StringUtils.defaultString(vo.getStrPHONECUSTOME()));
        vno.setStrINFOSCLT("");
        vno.setDtCREATED(maintenant);
        vno.setDtUPDATED(maintenant);
        vno.setLgNATUREVENTEID(vo.getLgNATUREVENTEID());
        vno.setLgTYPEVENTEID(typeVenteFromId(VENTE_COMPTANT_ID));
        vno.setStrTYPEVENTE(KEY_VENTE_NON_ORDONNANCEE);
        vno.setIntPRICE(total);
        vno.setIntACCOUNT(account);
        vno.setIntPRICEOTHER(0);
        vno.setBISCANCEL(false);
        vno.setBWITHOUTBON(false);
        vno.setIntCUSTPART(Math.max(0, total - remise));
        vno.setIntPRICEREMISE(remise);
        vno.setIntREMISEPARA(remisePara);
        vno.setIntSENDTOSUGGESTION(0);
        vno.setMontantTva(tva);
        vno.setCopy(false);
        vno.setChecked(Boolean.TRUE);
        vno.setStrSTATUTVENTE(NON_DIFFERE);
        vno.setStrSTATUT(STATUT_IS_PROGRESS);
        vno.setLgVENTELIEEID(vo.getLgPREENREGISTREMENTID());
        vno.setTPreenregistrementDetailCollection(new ArrayList<>(cochees));
        emg.persist(vno);
        for (TPreenregistrementDetail d : cochees) {
            d.setLgPREENREGISTREMENTID(vno);
            d.setCalculationBasePrice(null);
            d.setDtUPDATED(maintenant);
            emg.merge(d);
        }
        if (vo.getTPreenregistrementDetailCollection() != null) {
            vo.getTPreenregistrementDetailCollection().removeAll(cochees);
        }
        vo.setIntPRICE(Math.max(0, valeur(vo.getIntPRICE()) - total));
        vo.setIntPRICEREMISE(Math.max(0, valeur(vo.getIntPRICEREMISE()) - remise));
        vo.setIntACCOUNT(Math.max(0, valeur(vo.getIntACCOUNT()) - account));
        vo.setMontantTva(Math.max(0, valeur(vo.getMontantTva()) - tva));
        vo.setIntREMISEPARA(Math.max(0, valeur(vo.getIntREMISEPARA()) - remisePara));
        vo.setIntCUSTPART(Math.max(0, valeur(vo.getIntCUSTPART()) - (total - remise)));
        vo.setLgVENTELIEEID(vno.getLgPREENREGISTREMENTID());
        emg.merge(vo);
        emg.flush();
        return vno;
    }

    private boolean gererOrdoncier() {
        try {
            TParameters ordoncier = getEm().find(TParameters.class, "KEY_GERE_ORDONCIER");
            return (Integer.parseInt(ordoncier.getStrVALUE()) == 1);
        } catch (Exception e) {
            return false;
        }
    }

    private int computeSumOfExclusVenteItemFromCa(TPreenregistrement tp) {
        return tp.getTPreenregistrementDetailCollection().stream().filter(
                e -> !e.getBoolACCOUNT() && tp.getLgTYPEVENTEID().getLgTYPEVENTEID().equals(Constant.VENTE_COMPTANT_ID))
                .mapToInt(TPreenregistrementDetail::getIntPRICE).sum();
    }

    private void addReglement(TPreenregistrement tp, MvtTransaction mt, ClotureVenteParams clotureVenteParams) {
        int totalAmountNonCa = computeSumOfExclusVenteItemFromCa(tp);
        Set<VenteReglementDTO> reglements = clotureVenteParams.getReglements();
        LocalDateTime mvtDate = DateCommonUtils.convertDateToLocalDateTime(tp.getDtUPDATED());
        if (CollectionUtils.isNotEmpty(reglements)) {
            List<VenteReglementDTO> reglementsList = reglements.stream()
                    .sorted(Comparator.comparing(VenteReglementDTO::getMontant, Comparator.reverseOrder()))
                    .collect(Collectors.toList());
            if (reglementsList.size() > 2) {
                // Seuls deux règlements sont persistés (first/last) : au-delà, un
                // règlement serait silencieusement perdu. On refuse la clôture.
                throw new IllegalArgumentException(
                        "Nombre de modes de règlement non supporté: " + reglementsList.size() + " (maximum 2)");
            }

            if (reglements.size() > 1) {
                VenteReglementDTO first = reglementsList.get(0);

                VenteReglementDTO last = reglementsList.get(reglementsList.size() - 1);
                int totalUgNet;
                int amountNonCa;
                if (Objects.nonNull(mt.getMontantttcug()) && mt.getMontantttcug().compareTo(0) != 0) {

                    if (first.getMontant() >= mt.getMontantnetug()) {
                        first.setMontantTttcug(mt.getMontantttcug());
                        first.setMontantnetug(mt.getMontantnetug());

                    } else {
                        totalUgNet = mt.getMontantnetug() - first.getMontant();
                        first.setMontantTttcug(first.getMontant());
                        first.setMontantnetug(first.getMontant());
                        last.setMontantnetug(totalUgNet);
                        last.setMontantTttcug(totalUgNet);
                    }

                }
                if (first.getMontant() >= totalAmountNonCa) {
                    first.setAmountNonCa(totalAmountNonCa);
                } else {
                    amountNonCa = totalAmountNonCa - first.getMontant();
                    first.setAmountNonCa(first.getMontant());
                    last.setAmountNonCa(amountNonCa);
                }

                venteReglementService.createVenteReglement(tp, first, findById(first.getTypeReglement()), mvtDate);
                venteReglementService.createVenteReglement(tp, last, findById(last.getTypeReglement()), mvtDate);

            } else {
                VenteReglementDTO seul = reglements.stream().findFirst().get();
                this.venteReglementService.createNew(tp, findById(seul.getTypeReglement()), mt,
                        rest.service.vente.CodeTransactionMobile.aEnregistrer(seul));
            }

        }

    }

    /** Code rendu a l'ecran : il manque les derniers caracteres de la transaction mobile money. */
    static final String CODE_MOBILE_MANQUANT = "CODE_MOBILE";

    /** Suite du plan du 27/12, point 3 ; parametre KEY_CODE_TRANSACTION_MOBILE. */
    private String refusCodeMobile(ClotureVenteParams p) {
        boolean obligatoire = findParamettre(rest.service.vente.CodeTransactionMobile.KEY)
                .map(o -> "1".equals(String.valueOf(o.getStrVALUE()).trim())).orElse(false);
        if (!obligatoire) {
            rest.service.vente.CodeTransactionMobile.oublier(p);
        }
        return rest.service.vente.CodeTransactionMobile.refus(p, obligatoire);
    }

    private void copyVenteReglement(List<VenteReglement> reglements, TPreenregistrement copy) {
        reglements.forEach(v -> this.venteReglementService.createCopyVenteReglement(copy, v));
    }

    /** Code rendu a l'ecran quand une vente modifiee est validee sans aucun changement (demande du 28/10, point 7). */
    static final String CODE_SANS_CHANGEMENT = "SANS_CHANGEMENT";

    private static JSONObject refusSansChangement(JSONObject json) {
        return json.put("success", false).put("codeError", CODE_SANS_CHANGEMENT).put("msg",
                "Aucun changement détecté, retour à la liste des ventes");
    }

    /**
     * Demande du 28/10 (point 7) : la copie d'une vente terminee est-elle identique a sa vente d'origine ? Compare ce
     * que la validation enregistrerait (lignes de la copie, choix envoyes par l'ecran) a la vente d'origine. En cas
     * d'erreur de lecture, la vente est consideree comme modifiee : la validation suit son cours habituel.
     */
    boolean venteSansChangement(TPreenregistrement copie, TPreenregistrement origine, ClotureVenteParams params) {
        try {
            if (copie == null || origine == null || !Boolean.TRUE.equals(copie.getCopy())) {
                return false;
            }
            VenteSansChangement.Etat avant = etatVente(origine);
            for (VenteReglement r : getEm()
                    .createQuery("SELECT o FROM VenteReglement o WHERE o.preenregistrement.lgPREENREGISTREMENTID = ?1",
                            VenteReglement.class)
                    .setParameter(1, origine.getLgPREENREGISTREMENTID()).getResultList()) {
                avant.reglement(r.getTypeReglement() == null ? null : r.getTypeReglement().getLgTYPEREGLEMENTID(),
                        r.getMontant());
            }
            for (TPreenregistrementCompteClientTiersPayent t : getEm().createQuery(
                    "SELECT o FROM TPreenregistrementCompteClientTiersPayent o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1",
                    TPreenregistrementCompteClientTiersPayent.class).setParameter(1, origine.getLgPREENREGISTREMENTID())
                    .getResultList()) {
                avant.tiersPayant(
                        t.getLgCOMPTECLIENTTIERSPAYANTID() == null ? null
                                : t.getLgCOMPTECLIENTTIERSPAYANTID().getLgCOMPTECLIENTTIERSPAYANTID(),
                        t.getIntPERCENT(), params.isSansBon() ? null : t.getStrREFBON());
            }
            avant.differe = findOptionalCmt(origine)
                    .filter(c -> valeur(c.getIntPRICE()) > 0 && !STATUT_DELETE.equals(c.getStrSTATUT())).isPresent();
            avant.payeVente = avant.reglements.values().stream().mapToInt(Integer::intValue).sum();
            VenteSansChangement.Etat apres = etatVente(copie);
            apres.differe = REGL_DIFF.equals(StringUtils.trim(params.getTypeRegleId()));
            apres.payeVente = params.getMontantPaye() == null ? 0 : params.getMontantPaye();
            if (StringUtils.isNotBlank(params.getTypeVenteId())) {
                apres.typeVente = params.getTypeVenteId();
            }
            if (StringUtils.isNotBlank(params.getClientId())) {
                apres.client = params.getClientId();
            }
            if (StringUtils.isNotBlank(params.getAyantDroitId())) {
                apres.ayantDroit = params.getAyantDroitId();
            }
            if (StringUtils.isNotBlank(params.getUserVendeurId())) {
                apres.vendeur = params.getUserVendeurId();
            }
            if (CollectionUtils.isNotEmpty(params.getReglements())) {
                params.getReglements().forEach(r -> apres.reglement(r.getTypeReglement(), r.getMontant()));
            } else {
                apres.reglement(params.getTypeRegleId(), null);
            }
            if (params.getTierspayants() != null) {
                params.getTierspayants().forEach(t -> apres.tiersPayant(t.getCompteTp(), t.getTaux(),
                        params.isSansBon() ? null : t.getNumBon()));
            }
            return VenteSansChangement.identiques(avant, apres);
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "venteSansChangement", e);
            return false;
        }
    }

    private VenteSansChangement.Etat etatVente(TPreenregistrement v) {
        VenteSansChangement.Etat e = new VenteSansChangement.Etat();
        for (TPreenregistrementDetail d : getItems(v)) {
            TFamille f = d.getLgFAMILLEID();
            e.lignes.add(new util.ComparaisonLignesVente.Ligne(f == null ? null : f.getLgFAMILLEID(), "", "",
                    d.getIntQUANTITY() == null ? 0 : d.getIntQUANTITY(),
                    d.getIntPRICEUNITAIR() == null ? 0 : d.getIntPRICEUNITAIR(),
                    d.getIntPRICE() == null ? 0 : d.getIntPRICE()));
        }
        e.typeVente = v.getLgTYPEVENTEID() == null ? null : v.getLgTYPEVENTEID().getLgTYPEVENTEID();
        e.client = v.getClient() == null ? null : v.getClient().getLgCLIENTID();
        e.ayantDroit = v.getAyantDroit() == null ? null : v.getAyantDroit().getLgAYANTSDROITSID();
        e.medecin = v.getMedecin() == null ? null : v.getMedecin().getId();
        e.remise = Objects.toString(v.getLgREMISEID(), "") + "|" + Objects.toString(v.getIntPRICEREMISE(), "0");
        e.vendeur = v.getLgUSERVENDEURID() == null ? null : v.getLgUSERVENDEURID().getLgUSERID();
        return e;
    }

    @Override
    public JSONObject updateVenteClotureComptant(ClotureVenteParams clotureVenteParams) {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        TPreenregistrement tp;
        try {
            final TUser tUser = this.sessionHelperService.getCurrentUser();
            clotureVenteParams.setUserId(tUser);
            if (!checkResumeCaisse(tUser).isPresent()) {
                json.put("success", false);
                json.put("msg", "Désolé votre caisse est fermée. Veuillez l'ouvrir avant de proceder à validation");
                return json;
            }
            String montantsInvalides = controleMontantsCloture(clotureVenteParams);
            if (montantsInvalides != null) {
                return json.put("success", false).put("msg", montantsInvalides).put("codeError", 0);
            }
            String codeMobileManquant = refusCodeMobile(clotureVenteParams);
            if (codeMobileManquant != null) {
                return json.put("success", false).put("msg", codeMobileManquant).put("codeError", CODE_MOBILE_MANQUANT);
            }
            final String venteId = clotureVenteParams.getVenteId();
            /*
             * Verrou pris AVANT tout, et controle « deja cloturee » AVANT la branche des copies : place dans le sinon,
             * une nouvelle validation d'une vente copiee contournait ce controle et rejouait l'annulation de la vente
             * d'origine.
             */
            Object[] etatVente = verrouillerEtLireVente(emg, venteId);
            if (etatVente == null) {
                json.put("success", false);
                json.put("msg", "Vente introuvable");
                return json;
            }
            /* trace de l'envoi (support du 09/12) : comparee au premier si une seconde demande arrive */
            final util.TraceCloture.Envoi envoi = envoiDe(clotureVenteParams);
            if (Constant.STATUT_IS_CLOSED.equals(String.valueOf(etatVente[0]))) {
                return reponseSelonDemandeur(json, "/api/v1/vente/cloturer/vno", venteId, etatVente,
                        clotureVenteParams.getUserId(), envoi);
            }
            /* plan du 14/12, point 8 : client interdit de service (rien n'est encore ecrit) */
            String interditComptant = InterdictionServir.verifier(emg, venteId, clotureVenteParams.getClientId(), null,
                    null);
            if (interditComptant != null) {
                return json.put("success", false).put("msg", interditComptant).put("codeError",
                        InterdictionServir.CODE);
            }
            util.TraceCloture.noter(venteId, envoi);
            tp = emg.find(TPreenregistrement.class, venteId);
            // La vente quitte l'attente : son verrou de rappel n'a plus de raison d'etre
            tp.setStrRAPPELPAR(null);
            tp.setDtRAPPELLE(null);
            String old = tp.getLgTYPEVENTEID().getLgTYPEVENTEID();
            if (!old.equals(clotureVenteParams.getTypeVenteId())) {
                json.put("success", false);
                json.put("msg", "Désolé impossible de transformer une vente au comptant");
                json.put("codeError", 0);
                return json;
            }
            if (tp.getCopy() && venteSansChangement(tp, getEm().find(TPreenregistrement.class, tp.getLgPARENTID()),
                    clotureVenteParams)) {
                return refusSansChangement(json);
            }
            List<TPreenregistrementDetail> lstTPreenregistrementDetail = getItems(tp);
            if (CollectionUtils.isEmpty(lstTPreenregistrementDetail)) {
                json.put("success", false);
                json.put("msg", "Vous devez ajouter des lignes à la vente avant de la finaliser");
                json.put("codeError", 0);
                return json;
            }
            if (refuserVenteDetailInvendable(json, tp, lstTPreenregistrementDetail)) {
                return json;
            }
            /* vente par kit : parametre, type, kit actif et complet, controles par le serveur */
            String refusKit = kitTraceService.refusCloture(tp, lstTPreenregistrementDetail);
            if (refusKit != null) {
                return json.put("success", false).put("msg", refusKit).put("codeError", 0);
            }

            boolean ordonnancier = gererOrdoncier();
            if (ordonnancier) {
                boolean isOrdonnancier = checkOrdonnancier(lstTPreenregistrementDetail);
                if (tp.getMedecin() == null && isOrdonnancier) {
                    json.put("success", false);
                    json.put("msg", "Ajouter le médecin qui prescrit l'ordonnance");
                    json.put("codeError", 1);
                    return json;

                }
                if (tp.getClient() == null && isOrdonnancier) {
                    json.put("success", false);
                    json.put("msg", "Ajouter un client à la vente");
                    json.put("codeError", 2);
                    return json;
                }
            }
            tp.setChecked(Boolean.TRUE);
            TModeReglement modeReglement = findModeReglement(clotureVenteParams.getTypeRegleId());
            Optional<TTypeMvtCaisse> typeMvtCaisse = getOne(KEY_PARAM_MVT_VENTE_NON_ORDONNANCEE);
            int montant = tp.getIntPRICE();
            if (diffAmount(montant, lstTPreenregistrementDetail)) {
                json.put("success", false);
                json.put("msg", "Désolé impossible de terminer la vente. Veuillez recalculer le montant de la vente ");
                json.put("codeError", 0);
                return json;
            }

            boolean isAvoir = checkAvoir(lstTPreenregistrementDetail);
            if (isAvoir && tp.getClient() == null) {
                json.put("success", false);
                json.put("msg", "Ajouter un client à la vente");
                json.put("codeError", 2);
                return json;
            }
            String statut = statutDiff(clotureVenteParams.getTypeRegleId());
            TUser vendeur = userFromId(clotureVenteParams.getUserVendeurId());
            Integer amount = montant - tp.getIntPRICEREMISE();
            String refusMontant = refusMontantRegle(clotureVenteParams, amount);
            if (refusMontant != null) {
                annulerClotureIncomplete();
                return json.put("success", false).put("msg", refusMontant).put("codeError", 0);
            }
            /*
             * Ticket monnaie (lot 3) : tout est controle ici, avant la moindre ecriture ; la part du client est celle
             * du serveur (amount), jamais celle envoyee par le poste. Sans le champ, rien ne change.
             */
            TicketMonnaieService.Creation ticketMonnaie = null;
            if (clotureVenteParams.getMonnaieRemiseEffective() != null) {
                try {
                    ticketMonnaie = ticketMonnaieService.preparer(tUser, amount, clotureVenteParams.getMontantRecu(),
                            clotureVenteParams.getMontantPaye(), clotureVenteParams.getMonnaieRemiseEffective(),
                            clotureVenteParams.getTypeRegleId(), typesReglements(clotureVenteParams),
                            clotureVenteParams.getApprobateurBadge(), clotureVenteParams.getApprobateurPin(),
                            clotureVenteParams.getVenteId(), clotureVenteParams.getPosteAccord());
                } catch (TicketMonnaieService.Refus r) {
                    annulerClotureIncomplete();
                    json.put("success", false).put("msg", r.getMessage()).put("codeError", 0)
                            .put("ticketMonnaieRefuse", true).put("approbationRequise", r.approbationRequise)
                            .put("pinRequis", r.pinRequis);
                    if (r.calcul != null) {
                        json.put("ticketMonnaie", new JSONObject().put("montant", r.calcul.ticket)
                                .put("monnaieDue", r.calcul.monnaieDue).put("monnaieRemise", r.calcul.monnaieRemise));
                    }
                    return json;
                }
            }
            /*
             * Ticket monnaie (lot 6) : tickets du client utilises en reglement (ligne « Ticket monnaie », mode 21).
             * Controle et verrou des tickets avant toute ecriture ; une ligne mode 21 sans ticket est refusee (R3).
             * Sans ligne ni numero, rien ne change.
             */
            TicketMonnaieService.Utilisation utilisationTickets = null;
            int montantTickets = montantTicketMonnaie(clotureVenteParams);
            if (montantTickets > 0 || CollectionUtils.isNotEmpty(clotureVenteParams.getTicketsMonnaie())) {
                try {
                    utilisationTickets = ticketMonnaieService.preparerUtilisation(tUser, VENTE_COMPTANT_ID,
                            clotureVenteParams.getClientId(), amount, montantTickets,
                            clotureVenteParams.getTicketsMonnaie(), clotureVenteParams.getTypeRegleId(),
                            typesReglements(clotureVenteParams));
                } catch (TicketMonnaieService.Refus r) {
                    annulerClotureIncomplete();
                    return json.put("success", false).put("msg", r.getMessage()).put("codeError", 0)
                            .put("ticketMonnaieUtilisationRefusee", true);
                }
            }
            TCompteClient compteClient = findByClientId(clotureVenteParams.getClientId());
            Optional<TParameters> toInAccount = findParamettre("KEY_TAKE_INTO_ACCOUNT");
            TClient client = findClientById(clotureVenteParams.getClientId()).orElse(null);
            if (client != null) {
                tp.setStrFIRSTNAMECUSTOMER(client.getStrFIRSTNAME());
                tp.setStrLASTNAMECUSTOMER(client.getStrLASTNAME());
                tp.setStrPHONECUSTOME(telephoneVente(client));
                tp.setClient(client);
            }

            /*
             * Retours du 09/10 (1) : la vente d'origine n'est annulee qu'une fois tous les controles passes (avant, une
             * cloture refusee laissait l'origine annulee et la copie en cours).
             */
            if (tp.getCopy()) {
                String refusCopie = refusClotureCopie(tp, clotureVenteParams, compteClient);
                if (refusCopie != null) {
                    annulerClotureIncomplete();
                    return json.put("success", false).put("msg", refusCopie).put("codeError", 0);
                }
                TPreenregistrement venteAsupprimer = getEm().find(TPreenregistrement.class, tp.getLgPARENTID());
                verrouillerCautions(venteAsupprimer, tp.getLgUSERID(), null);
                // l'annulation automatique de la vente originale est attribuée à l'utilisateur
                // qui a lancé la modification (porté par la copie), pas au caissier qui clôture
                annulerVenteAnterieur(tp.getLgUSERID(), venteAsupprimer);
                kitTraceService.annulerKits(venteAsupprimer.getLgPREENREGISTREMENTID(), tp.getLgUSERID(),
                        tp.getLgPREENREGISTREMENTID(), true);
                // Point 6 : mouchard des ventes modifiées, écart produit par produit
                venteModifieeService.enregistrerModificationProduits(tp.getLgUSERID(), venteAsupprimer, tp);
                /* plan du 08/11, point 18 : le motif de la modification est valide avec la nouvelle vente */
                motifVenteService.validerModification(venteAsupprimer.getLgPREENREGISTREMENTID(),
                        tp.getLgPREENREGISTREMENTID());
            }
            updateDiffere(clotureVenteParams, tp, compteClient);
            TReglement tReglement = createTReglement(clotureVenteParams.getUserId(), modeReglement, "",
                    tp.getLgPREENREGISTREMENTID(), clotureVenteParams.getBanque(), clotureVenteParams.getLieux(),
                    clotureVenteParams.getCommentaire(), STATUT_IS_CLOSED, "");
            tp.setBWITHOUTBON(false);
            tp.setLgREGLEMENTID(tReglement);
            tp.setLgUSERID(clotureVenteParams.getUserId());
            tp.setLgUSERVENDEURID(vendeur != null ? vendeur : clotureVenteParams.getUserId());
            appliquerConseil(tp, clotureVenteParams);
            tp.setLgUSERCAISSIERID(tp.getLgUSERID());
            tp.setStrREFTICKET(DateConverter.getShortId(10));
            tp.setBISAVOIR(isAvoir);
            tp.setStrSTATUT(STATUT_IS_CLOSED);
            tp.setStrSTATUTVENTE(statut);
            appliquerNatureCloture(tp, clotureVenteParams.getNatureVenteId());
            tp.setIntPRICEOTHER(tp.getIntPRICE());
            updateUgData(clotureVenteParams.getData(), tp);
            if (!tp.getCopy()) {
                tp.setDtUPDATED(new Date());
            }

            tp.setStrREF(buildRef(DateConverter.convertDateToLocalDate(tp.getDtUPDATED()),
                    ContexteVenteDepot.emplacementDeNumerotation(tp, clotureVenteParams.getUserId())).getReference());
            java.util.function.Predicate<Optional<TParameters>> testP = e -> {
                if (e.isPresent()) {
                    return Integer.parseInt(e.get().getStrVALUE().trim()) == 1;
                }
                return false;
            };
            boolean keyAccount = testP.test(toInAccount);
            if (keyAccount) {
                tp.setIntPRICEOTHER(tp.getIntACCOUNT());
            }
            TTypeReglement tTypeReglement = findById(clotureVenteParams.getTypeRegleId());
            addRecette(clotureVenteParams.getMontantPaye(), VENTE_COMPTANT, tp.getLgPREENREGISTREMENTID(),
                    clotureVenteParams.getUserId(), tp.getDtUPDATED());
            MvtTransaction mt = addTransaction(tUser, tp, montant, tp.getIntACCOUNT(), amount,
                    clotureVenteParams.getMontantRecu(), true, CategoryTransaction.CREDIT,
                    TypeTransaction.VENTE_COMPTANT, tTypeReglement, typeMvtCaisse.get(),
                    clotureVenteParams.getMontantPaye(), clotureVenteParams.getMarge(), tp.getIntACCOUNT(),
                    clotureVenteParams.getData());
            addReglement(tp, mt, clotureVenteParams);
            payerEnPoints(tp, clotureVenteParams, tUser);
            org.json.JSONArray ticketsUtilises = null;
            if (utilisationTickets != null) {
                ticketsUtilises = ticketMonnaieService.utiliser(utilisationTickets, tUser,
                        tp.getLgPREENREGISTREMENTID());
            }
            JSONObject ticketCree = null;
            if (ticketMonnaie != null) {
                ticketCree = ticketMonnaieService.creer(ticketMonnaie, tUser, tp.getLgPREENREGISTREMENTID(),
                        tp.getClient() == null ? null : tp.getClient().getLgCLIENTID(), tp.getStrREF());
            }

            kitTraceService.marquerVendus(tp, lstTPreenregistrementDetail, tUser);
            this.mvtProduitService.updateVenteStock(tp, lstTPreenregistrementDetail);
            tp.setCompletionDate(new Date());
            emg.merge(tp);
            daterModificationALaVenteDOrigine(tp);
            afficheurMontantAPayer(ticketCree != null ? clotureVenteParams.getMonnaieRemiseEffective()
                    : clotureVenteParams.getMontantRemis(), " MONNAIE:");

            marquerPoste(tp);
            json.put("success", true).put("msg", "Opération effectuée avec success").put("copy", tp.getCopy())
                    .put("ref", tp.getLgPREENREGISTREMENTID());
            if (ticketCree != null) {
                json.put("ticketMonnaie", ticketCree);
            }
            if (ticketsUtilises != null) {
                json.put("ticketsMonnaieUtilises", ticketsUtilises);
            }
        } catch (FideliteService.PaiementPointsRefuse e) {
            annulerClotureIncomplete();
            json.put("success", false).put("msg", e.getMessage()).put("codeError", 0);
        } catch (Exception e) {
            annulerClotureIncomplete();
            LOG.info(String.format("***************   Erreur a la closture de la vente %s,:: %s ***************",
                    clotureVenteParams, LocalDateTime.now()));
            LOG.log(Level.SEVERE,
                    String.format("Erreur a la closture de la vente %s,:: %s", clotureVenteParams, LocalDateTime.now()),
                    e);

            try {
                json.put("success", false).put("msg", "Erreur: Echec de validation de la vente");
                json.put("codeError", 0);
            } catch (JSONException ex) {
                LOG.log(Level.SEVERE, null, ex);
            }
        }
        return json;
    }

    /**
     * Montant paye avec des points de fidelite : reglement « Points fidelite » seul (montant paye) ou en complement
     * d'un autre mode (montant de ce reglement). 0 sinon.
     */
    static long montantPoints(ClotureVenteParams p) {
        if (p.getReglements() != null) {
            for (VenteReglementDTO r : p.getReglements()) {
                if (FideliteService.TYPE_REGLEMENT.equals(r.getTypeReglement())) {
                    return Math.max(0, r.getMontant());
                }
            }
        }
        if (FideliteService.TYPE_REGLEMENT.equals(p.getTypeRegleId())) {
            return Math.max(0, p.getMontantPaye() == null ? 0 : p.getMontantPaye());
        }
        return 0;
    }

    /** Debit des points du client dans la transaction de la cloture (refus : la vente n'est pas enregistree). */
    /** Lot 6 : montant regle par ticket monnaie (ligne de reglement ou mode unique 21) ; 0 sans ticket. */
    static int montantTicketMonnaie(ClotureVenteParams p) {
        long m = 0;
        if (p.getReglements() != null) {
            for (VenteReglementDTO r : p.getReglements()) {
                if (rest.service.ticketmonnaie.TicketMonnaieRegles.MODE_REGLEMENT.equals(r.getTypeReglement())) {
                    m += Math.max(0, r.getMontant());
                }
            }
        }
        if (m == 0 && rest.service.ticketmonnaie.TicketMonnaieRegles.MODE_REGLEMENT.equals(p.getTypeRegleId())) {
            m = Math.max(1, p.getMontantPaye() == null ? 1 : p.getMontantPaye());
        }
        return (int) Math.min(m, Integer.MAX_VALUE);
    }

    /** Types de reglement envoyes avec la cloture (vide pour une vente a un seul mode). */
    static List<String> typesReglements(ClotureVenteParams p) {
        List<String> types = new ArrayList<>();
        if (p.getReglements() != null) {
            p.getReglements().forEach(r -> types.add(r.getTypeReglement()));
        }
        return types;
    }

    private void payerEnPoints(TPreenregistrement tp, ClotureVenteParams p, TUser u) {
        long montant = montantPoints(p);
        if (montant > 0) {
            String client = tp.getClient() != null ? tp.getClient().getLgCLIENTID() : p.getClientId();
            fideliteService.payerVente(client, tp.getLgPREENREGISTREMENTID(),
                    StringUtils.defaultIfBlank(tp.getStrREFTICKET(), tp.getStrREF()), montant, u.getLgUSERID());
        }
    }

    /**
     * Part prise sur la caution de l'organisme de la ligne : elle n'est jamais entree dans l'encours (ni dans le solde
     * d'un organisme exclu ou depot), elle n'en sort donc pas. Une vente passee a un autre organisme par « Modifier
     * infos client » garde la caution du premier, mais sa part est entree dans l'encours du nouveau : la, elle en sort.
     */
    private static boolean partSurCaution(TPreenregistrement vente, TCompteClientTiersPayant lien) {
        return vente.getCaution() != null && lien != null && vente.getCaution().getTiersPayant().getLgTIERSPAYANTID()
                .equals(lien.getLgTIERSPAYANTID().getLgTIERSPAYANTID());
    }

    /** Ajoute (montant positif) ou retire (negatif) une part tiers payant : encours, ou solde si exclu / depot. */
    private void deplacerPart(TCompteClientTiersPayant lien, int montant) {
        if (lien == null || montant == 0) {
            return;
        }
        TTiersPayant payant = lien.getLgTIERSPAYANTID();
        if (EncoursTiersPayant.suiviParEncours(payant)) {
            EncoursTiersPayant.ajouter(getEm(), lien, montant);
        } else {
            payantExclusService.updateTiersPayantAccount(payant, montant);
        }
    }

    /**
     * Ce que le client doit sur la vente, remise deduite.
     *
     * <p>
     * Vente au comptant : prix - remise. Vente assurance ou carnet : la part client, qui est DEJA nette de la remise
     * (SalesNetComputingServiceImpl). Audit CR-05 et N3 (reproduits le 25/10) : la remise etait retiree une seconde
     * fois de la part client (transaction « reglee » a 0 pour 200 encaisses, dette de differe a 0 pour 201 dus), et une
     * vente assurance couverte a 100 % (part client 0) mettait le prix entier a la charge du client.
     * </p>
     */
    static int partDueParLeClient(TPreenregistrement p) {
        boolean comptant = p.getLgTYPEVENTEID() == null
                || Constant.VENTE_COMPTANT_ID.equals(p.getLgTYPEVENTEID().getLgTYPEVENTEID());
        if (comptant) {
            return valeur(p.getIntPRICE()) - valeur(p.getIntPRICEREMISE());
        }
        return Math.max(0, valeur(p.getIntCUSTPART()));
    }

    private static int valeur(Integer v) {
        return v == null ? 0 : v;
    }

    private void updateDiffere(ClotureVenteParams clotureVenteParams, TPreenregistrement tp,
            TCompteClient compteClient) {
        Optional<TPreenregistrementCompteClient> copie = findOptionalCmt(tp);
        if (clotureVenteParams.getTypeRegleId().equals(REGL_DIFF)) {
            copie.ifPresentOrElse(ctp -> {
                int prix = partDueParLeClient(tp);
                /*
                 * Retours du 09/10 (1), vente differee modifiee : ce qui avait deja ete regle sur la vente d'origine
                 * (prix - reste de la ligne copiee) reste acquis au client qui l'a paye ; le client choisi a la cloture
                 * porte la dette (avant, elle restait sur l'ancien client).
                 */
                boolean memeClient = compteClient == null || ctp.getLgCOMPTECLIENTID() == null || Objects
                        .equals(ctp.getLgCOMPTECLIENTID().getLgCOMPTECLIENTID(), compteClient.getLgCOMPTECLIENTID());
                /*
                 * Audit DIF-02 (reproduit le 25/10) : le « deja regle » etait lu sur la photo prise a l'ouverture de la
                 * modification (prix - reste), qui comprend l'ACOMPTE ; or l'acompte est contre-passe avec la
                 * transaction d'origine : il etait retire deux fois (caisse 0 + dette 2 755 pour une vente de 5 510).
                 * Seuls les reglements reellement faits sur la dette d'origine restent acquis au client.
                 */
                TPreenregistrement origine = tp.getCopy() && StringUtils.isNotBlank(tp.getLgPARENTID())
                        ? getEm().find(TPreenregistrement.class, tp.getLgPARENTID()) : null;
                int dejaRegle = !memeClient || STATUT_IS_CLOSED.equals(ctp.getStrSTATUT()) || origine == null ? 0
                        : montantRegleDiffere(origine);
                int paye = clotureVenteParams.getMontantPaye() == null ? 0 : clotureVenteParams.getMontantPaye();
                ctp.setIntPRICE(prix);
                ctp.setIntPRICERESTE(Math.max(0, prix - paye - dejaRegle));
                if (compteClient != null) {
                    ctp.setLgCOMPTECLIENTID(compteClient);
                }
                ctp.setStrSTATUT(STATUT_IS_CLOSED);
                em.merge(ctp);

            }, () -> addDiffere(compteClient, tp, clotureVenteParams.getMontantPaye(), clotureVenteParams.getUserId()));

        } else {
            /*
             * Retours du 09/10 (1) : la vente modifiee n'est plus reglee en differe : la ligne de dette copiee lors de
             * la modification ne doit plus compter dans le solde du client.
             */
            copie.filter(ctp -> STATUT_IS_PROGRESS.equals(ctp.getStrSTATUT())).ifPresent(ctp -> {
                ctp.setIntPRICE(0);
                ctp.setIntPRICERESTE(0);
                ctp.setStrSTATUT(STATUT_DELETE);
                em.merge(ctp);
            });
        }
    }

    public boolean checkRefBonIsUse(String refBon, TCompteClientTiersPayant oTCompteClientTiersPayant,
            EntityManager emg) {

        try {

            if (!"".equals(refBon)) {
                TPreenregistrementCompteClientTiersPayent op = emg.createQuery(
                        "SELECT t FROM TPreenregistrementCompteClientTiersPayent t WHERE t.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTTIERSPAYANTID = ?1 AND t.strREFBON = ?2 AND t.strSTATUT = ?3",
                        TPreenregistrementCompteClientTiersPayent.class)
                        .setParameter(1, oTCompteClientTiersPayant.getLgCOMPTECLIENTTIERSPAYANTID())
                        .setParameter(2, refBon).setParameter(3, STATUT_IS_CLOSED).getSingleResult();
                return (op != null);

            }
            return false;

        } catch (Exception ex) {
            return false;
        }

    }

    private TPreenregistrementCompteClientTiersPayent getPreenregistrementCompteClientTiersPayent(String idVente,
            String idCompte) {

        TypedQuery<TPreenregistrementCompteClientTiersPayent> q = this.getEm().createQuery(
                "SELECT t FROM TPreenregistrementCompteClientTiersPayent t WHERE t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1 AND t.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTTIERSPAYANTID = ?2",
                TPreenregistrementCompteClientTiersPayent.class).setParameter(1, idVente).setParameter(2, idCompte);
        q.setMaxResults(1);
        return q.getSingleResult();
    }

    public JSONObject createPreenregistrementCompteClientTierspayant(List<TiersPayantParams> tierspayants,
            TPreenregistrement op, final boolean sansBon, TUser u) {
        return createPreenregistrementCompteClientTierspayant(tierspayants, op, sansBon, u,
                new java.util.concurrent.atomic.AtomicReference<>());
    }

    /**
     * Motif de refus de la cloture pour ses tiers payants, null si tous sont valides : lien client / tiers payant
     * introuvable, taux hors de 0 a 100, bon deja utilise chez le meme organisme (hors copie de modification). Le
     * message nomme le bon et l'organisme fautifs, pour que la caissiere corrige en un geste.
     */
    private String refusTiersPayantsCloture(List<TiersPayantParams> tierspayants, TPreenregistrement op) {
        for (TiersPayantParams params : tierspayants) {
            TCompteClientTiersPayant cmptClient = StringUtils.isBlank(params.getCompteTp()) ? null
                    : this.getEm().find(TCompteClientTiersPayant.class, params.getCompteTp());
            if (cmptClient == null) {
                return "Un des tiers payants de la vente n'est plus rattaché au client : actualisez l'écran de vente.";
            }
            TTiersPayant payant = cmptClient.getLgTIERSPAYANTID();
            if (params.getTaux() < 0 || params.getTaux() > 100) {
                return "Le taux de " + payant.getStrFULLNAME() + " doit être compris entre 0 et 100 %.";
            }
            if (!Boolean.TRUE.equals(op.getCopy())
                    && boonDejaUtilise(params.getNumBon(), payant.getLgTIERSPAYANTID())) {
                return "Le numéro de  <span style='color:red;font-weight:800;'> " + params.getNumBon()
                        + " </span> est déjà utilisé par l'assureur :: " + payant.getStrFULLNAME();
            }
        }
        return null;
    }

    /**
     * Lignes tiers payant de la cloture d'une vente assurance ou carnet.
     *
     * <p>
     * Audit CR-03 (reproduit le 25/10) : un bon deja utilise sur le second tiers payant etait refuse APRES que le
     * premier avait ete traite (ligne close, encours augmente), sans retour arriere ; chaque nouvel essai recomptait
     * l'encours. Tous les tiers payants sont donc controles AVANT la premiere ecriture, et l'appelant annule la
     * transaction sur tout refus.
     * </p>
     * <p>
     * Audit CA-03 (reproduit) : le tiers payant exclu ou depot etait garde dans un CHAMP de cet EJB sans etat, que
     * l'instance reutilisait pour les ventes suivantes (ventes ordinaires enregistrees comme exclues). Il est rendu par
     * {@code payantExcluOuDepot}, propre a l'appel.
     * </p>
     */
    private JSONObject createPreenregistrementCompteClientTierspayant(List<TiersPayantParams> tierspayants,
            TPreenregistrement op, final boolean sansBon, TUser u,
            java.util.concurrent.atomic.AtomicReference<TTiersPayant> payantExcluOuDepot) {
        JSONObject json = new JSONObject();
        List<TCompteClientTiersPayant> cmparray = new ArrayList<>();
        List<TiersPayantParams> tierspayantsData = tierspayants;

        try {
            java.util.function.Predicate<TiersPayantParams> p = e -> {
                if (sansBon) {
                    return true;
                }
                return (e.getNumBon() != null && !"".equals(e.getNumBon()));

            };
            boolean canContinue = tierspayants.stream().anyMatch(p);
            if (canContinue) {
                String refus = refusTiersPayantsCloture(tierspayants, op);
                if (refus != null) {
                    return json.put("success", false).put("msg", refus);
                }
                tierspayants.forEach(params -> {
                    TCompteClientTiersPayant cmptClient = this.getEm().find(TCompteClientTiersPayant.class,
                            params.getCompteTp());
                    TTiersPayant payant = cmptClient.getLgTIERSPAYANTID();
                    {
                        TPreenregistrementCompteClientTiersPayent item = getPreenregistrementCompteClientTiersPayent(
                                op.getLgPREENREGISTREMENTID(), cmptClient.getLgCOMPTECLIENTTIERSPAYANTID());
                        item.setDtUPDATED(op.getDtUPDATED());
                        /*
                         * Audit CR-07 (reproduit le 25/10) : la part et le taux envoyes par le poste etaient
                         * enregistres tels quels (part 1 F et taux 1 % acceptes au lieu de 80 %). Le calcul du « net a
                         * payer » les a deja ecrits sur la ligne : ils font foi. Ceux du poste ne servent qu'a defaut
                         * de calcul.
                         */
                        boolean calculeParLeServeur = item.getIntPRICE() != null && item.getIntPRICE() > 0;
                        if (!calculeParLeServeur) {
                            item.setIntPERCENT(params.getTaux());
                            item.setIntPRICE(params.getTpnet());
                        } else if (!Objects.equals(params.getTpnet(), item.getIntPRICE())) {
                            LOG.log(Level.WARNING,
                                    "Cloture {0} : part tiers payant du poste {1} ignoree, calcul serveur {2}",
                                    new Object[] { op.getStrREF(), params.getTpnet(), item.getIntPRICE() });
                        }
                        item.setIntPRICERESTE(item.getIntPRICE());
                        item.setStrREFBON(params.getNumBon());
                        item.setDblQUOTACONSOVENTE(item.getLgCOMPTECLIENTTIERSPAYANTID().getDblQUOTACONSOVENTE() != null
                                ? item.getLgCOMPTECLIENTTIERSPAYANTID().getDblQUOTACONSOVENTE() + item.getIntPRICE()
                                : 0);
                        item.setStrSTATUT(STATUT_IS_CLOSED);
                        item.setLgUSERID(u);
                        if (params.isPrincipal() || (tierspayants.size() == 1) || cmptClient.getBISRO()
                                || (cmptClient.getIntPRIORITY() == 1)) {
                            op.setStrREFBON(params.getNumBon());
                        }
                        this.getEm().merge(item);
                        cmparray.add(cmptClient);
                        if (payant.getToBeExclude() || payant.getIsDepot()) {
                            payantExcluOuDepot.set(payant);
                            payantExclusService.updateTiersPayantAccount(payant, item.getIntPRICE());
                        } else {
                            updateClientAccount(item);
                        }

                    }

                });
                if (json.has("success")) {
                    // une erreur métier (ex. bon déjà utilisé) a été détectée : on la renvoie telle quelle
                    return json;
                }
                if (StringUtils.isBlank(op.getStrREFBON()) && !cmparray.isEmpty()) {
                    cmparray.sort(Comparator.comparing(TCompteClientTiersPayant::getIntPRIORITY));
                    tierspayantsData.stream()
                            .filter(ob -> ob.getCompteTp().equals(cmparray.get(0).getLgCOMPTECLIENTTIERSPAYANTID()))
                            .findFirst().ifPresent(t -> op.setStrREFBON(t.getNumBon()));
                }
            } else {
                json.put("success", false).put("msg", "Veuillez saisir les numéros de bon");
            }

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "createPreenregistrementCompteClientTierspayant", e);
            try {

                json.put("success", false).put("msg", "Erreur:: La validation a échouée");
            } catch (JSONException ex) {
            }
        }
        return json;

    }

    public void cloturerItemsVente(String venteId) {

        CriteriaBuilder cb = this.getEm().getCriteriaBuilder();
        CriteriaUpdate<TPreenregistrementDetail> cq = cb.createCriteriaUpdate(TPreenregistrementDetail.class);
        Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
        cq.set(root.get(TPreenregistrementDetail_.strSTATUT), STATUT_IS_CLOSED)
                .where(cb.equal(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                        .get(TPreenregistrement_.lgPREENREGISTREMENTID), venteId));
        this.getEm().createQuery(cq).executeUpdate();

    }

    public JSONObject clotureravoir(String venteId, TUser tUser) {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            TPreenregistrement preenregistrement = emg.find(TPreenregistrement.class, venteId);
            CriteriaBuilder cb = emg.getCriteriaBuilder();

            // 1) Historise la quantite mise en avoir AVANT de remettre int_AVOIR a zero,
            // afin de pouvoir reafficher les produits dans l'onglet "Avoir cloture".
            CriteriaUpdate<TPreenregistrementDetail> preserve = cb.createCriteriaUpdate(TPreenregistrementDetail.class);
            Root<TPreenregistrementDetail> rp = preserve.from(TPreenregistrementDetail.class);
            preserve.set(rp.get(TPreenregistrementDetail_.intAVOIRINITIAL), rp.get(TPreenregistrementDetail_.intAVOIR))
                    .where(cb.and(cb.equal(rp.get(TPreenregistrementDetail_.bISAVOIR), true),
                            cb.equal(rp.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                                    .get(TPreenregistrement_.lgPREENREGISTREMENTID), venteId)));
            emg.createQuery(preserve).executeUpdate();

            // 2) Cloture : reinitialise les marqueurs d'avoir courant (comportement existant)
            CriteriaUpdate<TPreenregistrementDetail> cq = cb.createCriteriaUpdate(TPreenregistrementDetail.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            cq.set(root.get(TPreenregistrementDetail_.bISAVOIR), false)
                    .set(root.get(TPreenregistrementDetail_.intAVOIR), 0)
                    .set(root.get(TPreenregistrementDetail_.intAVOIRSERVED),
                            root.get(TPreenregistrementDetail_.intQUANTITY))
                    .set(root.get(TPreenregistrementDetail_.intQUANTITYSERVED),
                            root.get(TPreenregistrementDetail_.intQUANTITY))
                    .where(cb.and(cb.equal(root.get(TPreenregistrementDetail_.bISAVOIR), true),
                            cb.equal(root.get(TPreenregistrementDetail_.lgPREENREGISTREMENTID)
                                    .get(TPreenregistrement_.lgPREENREGISTREMENTID), venteId)));
            emg.createQuery(cq).executeUpdate();

            // 3) Trace d'historique sur l'entete + utilisateur ayant valide l'avoir
            preenregistrement.setCompletionDate(new Date());
            preenregistrement.setBISAVOIR(false);
            preenregistrement.setBHASAVOIR(true);
            preenregistrement.setDtCLOTUREAVOIR(new Date());
            if (tUser != null) {
                preenregistrement.setLgUSERID(tUser);
            }
            emg.merge(preenregistrement);
            json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {
            try {
                json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
            } catch (JSONException ex) {
                Logger.getLogger(SalesServiceImpl.class.getName()).log(Level.SEVERE, null, ex);
            }
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    @Override
    public JSONObject closeventeBon(String idVente) {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            TPreenregistrement preenregistrement = emg.find(TPreenregistrement.class, idVente);
            preenregistrement.setDtUPDATED(new Date());
            preenregistrement.setCompletionDate(preenregistrement.getDtUPDATED());
            preenregistrement.setBWITHOUTBON(false);
            emg.merge(preenregistrement);
            json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {
            try {
                json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
            } catch (JSONException ex) {

            }
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    @Override
    public JSONObject addtierspayant(String venteId, SalesParams params) {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            /* audit CR-09 et CR-10 (reproduits le 25/10) : taux hors 0-100 accepte, vente terminee modifiable */
            String motif = controleModificationPanier(venteId);
            if (motif != null) {
                return json.put("success", false).put("msg", motif);
            }
            if (params == null || params.getQte() < 0 || params.getQte() > 100) {
                return json.put("success", false).put("msg",
                        "Le taux du tiers payant doit être compris entre 0 et 100 %.");
            }
            TPreenregistrement preenregistrement = emg.find(TPreenregistrement.class, venteId);
            TCompteClientTiersPayant clientTiersPayant = emg.find(TCompteClientTiersPayant.class,
                    params.getTypeVenteId());
            TPreenregistrementCompteClientTiersPayent clientTiersPayent = new TPreenregistrementCompteClientTiersPayent(
                    UUID.randomUUID().toString());
            clientTiersPayent.setLgUSERID(preenregistrement.getLgUSERID());
            clientTiersPayent.setDblQUOTACONSOVENTE(0.0);
            clientTiersPayent.setDtCREATED(new Date());
            clientTiersPayent.setDtUPDATED(clientTiersPayent.getDtCREATED());
            clientTiersPayent.setLgPREENREGISTREMENTID(preenregistrement);
            clientTiersPayent.setLgCOMPTECLIENTTIERSPAYANTID(clientTiersPayant);
            clientTiersPayent.setIntPRICE(0);
            clientTiersPayent.setIntPRICERESTE(0);
            clientTiersPayent.setIntPERCENT(params.getQte());
            clientTiersPayent.setStrSTATUT(STATUT_IS_PROGRESS);
            clientTiersPayent.setStrSTATUTFACTURE("unpaid");
            emg.persist(clientTiersPayent);
            json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {

            try {
                json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
            } catch (JSONException ex) {

            }
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    @Override
    public JSONObject removetierspayant(String comptClientTpId, String venteId) {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            /*
             * audit CR-10 (reproduit le 25/10) : retirer le tiers payant d'une vente encaissee la sortait de la
             * facturation
             */
            String motif = controleModificationPanier(venteId);
            if (motif != null) {
                return json.put("success", false).put("msg", motif);
            }
            TPreenregistrementCompteClientTiersPayent op = (TPreenregistrementCompteClientTiersPayent) emg.createQuery(
                    "SELECT t FROM TPreenregistrementCompteClientTiersPayent t WHERE t.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTTIERSPAYANTID = ?1 AND t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?2")
                    .setParameter(1, comptClientTpId).setParameter(2, venteId).getSingleResult();
            emg.remove(op);
            json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {

            try {
                json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
            } catch (JSONException ex) {

            }
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    @Override
    public JSONObject removetierspayant(SalesParams params) {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            String motif = controleModificationPanier(params.getVenteId());
            if (motif != null) {
                return json.put("success", false).put("msg", motif);
            }
            TPreenregistrementCompteClientTiersPayent op = (TPreenregistrementCompteClientTiersPayent) emg.createQuery(
                    "SELECT t FROM TPreenregistrementCompteClientTiersPayent t WHERE t.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTTIERSPAYANTID = ?1 AND t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?2")
                    .setParameter(1, params.getTierspayants().get(0).getCompteTp()).setParameter(2, params.getVenteId())
                    .getSingleResult();
            emg.remove(op);

            json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {

            try {
                json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
            } catch (JSONException ex) {

            }
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    @Override
    public JSONObject shownetpayVno(TPreenregistrement p) throws JSONException {
        JSONObject json = new JSONObject();

        try {
            MontantAPaye montantAPaye;
            if (p.getLgREMISEID() == null || "".equals(p.getLgREMISEID()) || "0".equals(p.getLgREMISEID())) {
                montantAPaye = sumVenteSansRemise(getItems(p));
                p.setIntPRICE(montantAPaye.getMontant());
                p.setIntACCOUNT(montantAPaye.getMontantAccount());
                getEm().merge(p);

            } else {
                TRemise remise = p.getRemise();
                montantAPaye = getRemiseVno(p, remise, getItems(p));

            }
            json.put("success", true).put("msg", "Opération effectuée avec success");
            json.put("lgPREENREGISTREMENTID", p.getLgPREENREGISTREMENTID());
            json.put("strREF", p.getStrREF());
            json.put("data", new JSONObject(montantAPaye));
            afficheurMontantAPayer(montantAPaye.getMontantNet(), "NET A PAYER: ");
        } catch (Exception e) {

            json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
        }
        return json;
    }

    @Override
    public JSONObject shownetpayVno(SalesParams params) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            // this.remiseService.addRemise(params);
            if (!params.isCheckUg()) {
                MontantAPaye montantAPaye;
                TPreenregistrement p = emg.find(TPreenregistrement.class, params.getVenteId());
                List<TPreenregistrementDetail> items = getItems(p);
                if (CollectionUtils.isEmpty(items)) {
                    json.put("success", true).put("msg", "Opération effectuée avec success");
                    json.put("data", new JSONObject(new MontantAPaye()));

                    return json;
                }
                if (params.getRemiseId() == null || "".equals(params.getRemiseId())) {
                    montantAPaye = sumVenteSansRemise(items);
                    p.setIntPRICE(montantAPaye.getMontant());
                    p.setIntACCOUNT(montantAPaye.getMontantAccount());
                    p.setIntPRICEOTHER(montantAPaye.getMontant());
                    /*
                     * Audit VC-06 (reproduit le 25/10) : le net etait recalcule SANS remise (plein tarif encaisse) mais
                     * la remise posee plus tot restait sur la vente et etait deduite a la cloture : la base
                     * enregistrait une remise que le client n'avait pas eue. Net sans remise = vente sans remise.
                     */
                    p.setIntPRICEREMISE(0);
                    p.setIntREMISEPARA(0);
                    items.stream().filter(it -> it.getIntPRICEREMISE() != null && it.getIntPRICEREMISE() != 0)
                            .forEach(it -> {
                                it.setIntPRICEREMISE(0);
                                emg.merge(it);
                            });

                } else {
                    TRemise remise = p.getRemise();
                    montantAPaye = getRemiseVno(p, remise, items);

                }
                json.put("success", true).put("msg", "Opération effectuée avec success");
                json.put("data", new JSONObject(montantAPaye));
                json.put("strREF", p.getStrREF());
                json.put("lgPREENREGISTREMENTID", p.getLgPREENREGISTREMENTID());
                emg.merge(p);
                afficheurMontantAPayer(montantAPaye.getMontantNet(), "NET A PAYER: ");

                return json;
            } else {
                return shownetpayVnoCheckUg(params);
            }

        } catch (Exception e) {

            return json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
        }

    }

    @Override
    public JSONObject addRemise(SalesParams params) {
        // Demande 63, point 5 : une vente terminee ou une remise inconnue sont refusees avec un message clair (avant :
        // succes, et la remise devenait nulle) ; « 0 » ou vide = sans remise, comme le calcul du net
        String motif = params == null ? "Aucune donnée n'a été reçue : actualisez l'écran de vente."
                : controleModificationPanier(params.getVenteId());
        if (motif == null && StringUtils.isNotEmpty(params.getRemiseId()) && !"0".equals(params.getRemiseId())
                && getEm().find(TRemise.class, params.getRemiseId()) == null) {
            motif = "Cette remise n'existe pas (ou plus) : choisissez une remise de la liste.";
        }
        if (motif != null) {
            return new JSONObject().put("success", false).put("msg", motif);
        }
        JSONObject json = remiseService.addRemise(params);
        TPreenregistrement p = getEm().find(TPreenregistrement.class, params.getVenteId());
        if (json.optBoolean("success") && p != null && !"VO".equals(p.getStrTYPEVENTE())) {
            // vente au comptant : le net recalcule (meme reponse que net/vno), sans second appel
            JSONObject net = shownetpayVno(p);
            if (net.optBoolean("success") && net.has("data")) {
                json.put("data", net.get("data"));
            }
        }
        return json;
    }

    @Override
    public JSONObject faireDevis(SalesParams params) throws JSONException {
        if (params.getTypeVenteId().equals(VENTE_COMPTANT_ID)) {
            return createPreVente(params);
        }
        return createPreVenteVo(params);

    }

    private MontantAPaye getRemiseVno(TPreenregistrement op, TRemise oTRemise,
            List<TPreenregistrementDetail> lstTPreenregistrementDetail) {
        int intTOTALREMISE;
        int intREMISEPARA = 0;
        int montantNet;
        LongAdder totalRemise = new LongAdder();
        LongAdder totalRemisePara = new LongAdder();
        LongAdder totalAmount = new LongAdder();
        LongAdder marge = new LongAdder();
        LongAdder montantTva = new LongAdder();
        LongAdder montantAccount = new LongAdder();

        lstTPreenregistrementDetail.forEach(x -> {
            totalAmount.add(x.getIntPRICE());

            montantTva.add(x.getMontantTva());
            TFamille famille = x.getLgFAMILLEID();
            int remise = 0;
            // audit 05 PR-01 : pas de remise client sur une ligne en promotion
            if (x.getPromotionProduitId() == null && !StringUtils.isEmpty(famille.getStrCODEREMISE())
                    && !famille.getStrCODEREMISE().equals("2") && !famille.getStrCODEREMISE().equals("3")) {
                TGrilleRemise grilleRemise = remiseService.getGrilleRemiseRemiseFromWorkflow(
                        x.getLgPREENREGISTREMENTID(), famille, oTRemise.getLgREMISEID());
                if (grilleRemise != null) {
                    remise = (int) ((x.getIntPRICE() * grilleRemise.getDblTAUX()) / 100);
                    if (!x.getBoolACCOUNT()) {
                        totalRemisePara.add(remise);
                    }
                    totalRemise.add(remise);
                    x.setLgGRILLEREMISEID(grilleRemise.getLgGRILLEREMISEID());
                }

            }

            x.setIntPRICEREMISE(remise);
            getEm().merge(x);
            if (x.getLgFAMILLEID().getBoolACCOUNT()) {
                int thatMarge = (x.getIntPRICE() - remise - x.getMontantTva())
                        - (x.getIntQUANTITY() * famille.getIntPAF());
                marge.add(thatMarge);
                montantAccount.add(x.getIntPRICE());
                // audit VC-05 (reproduit le 25/10) : la TVA de la ligne, deja ajoutee plus haut, l'etait une seconde
                // fois pour les produits comptes (TVA de la vente 998 pour 499 sur les lignes)

            }

        });
        int montantTotal = totalAmount.intValue();
        intTOTALREMISE = totalRemise.intValue();
        int tva = montantTva.intValue();
        montantNet = montantTotal - intTOTALREMISE;
        /*
         * Audit VC-07 (reproduit le 25/10) : la remise enregistree (327) n'etait pas celle affichee (325), alors que le
         * net encaisse est arrondi a 5 F : prix - remise enregistree (2 943) differait du net paye (2 945). La remise
         * enregistree et affichee est celle qui donne exactement le net arrondi.
         */
        int netArrondi = DateConverter.arrondiModuloOfNumber(montantNet, 5);
        intTOTALREMISE = intTOTALREMISE > 0 ? Math.max(0, montantTotal - netArrondi) : 0;
        op.setIntPRICE(montantTotal);
        op.setIntACCOUNT(montantAccount.intValue());
        op.setIntPRICEREMISE(intTOTALREMISE);
        op.setIntREMISEPARA(intREMISEPARA);
        op.setMontantTva(tva);
        if (intTOTALREMISE > 0 && oTRemise == null) {
            op.setRemise(oTRemise);
        }
        return new MontantAPaye(netArrondi, montantTotal, 0, intTOTALREMISE, marge.intValue(), tva).cmuAmount(0);
    }

    @Override
    public JSONObject produits(String produitId) throws JSONException {
        return produits(produitId, null);
    }

    @Override
    public JSONObject produits(String produitId, String depotId) throws JSONException {
        String emplacementId = emplacementDeConsultation(depotId);
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<SearchDTO> cq = cb.createQuery(SearchDTO.class);
            Root<TFamille> root = cq.from(TFamille.class);
            Join<TFamille, TFamilleStock> fa = root.join("tFamilleStockCollection", JoinType.INNER);
            Predicate predicate = cb.conjunction();
            predicate = cb.and(predicate, cb.equal(root.get(TFamille_.lgFAMILLEID), produitId));
            predicate = cb.and(predicate, cb.equal(fa.get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), emplacementId));
            cq.select(cb.construct(SearchDTO.class, root.get(TFamille_.lgFAMILLEID), root.get(TFamille_.intCIP),
                    root.get(TFamille_.strNAME), root.get("lgZONEGEOID").get("strLIBELLEE"),
                    root.get(TFamille_.intPRICE), fa.get(TFamilleStock_.intNUMBERAVAILABLE), root.get(TFamille_.intPAF),
                    fa.get(TFamilleStock_.intNUMBER), root.get(TFamille_.intNUMBERDETAIL),
                    root.get(TFamille_.codeEanFabriquant))).distinct(true);
            cq.where(predicate);
            Query q = emg.createQuery(cq);
            q.setHint(QueryHints.HINT_CACHEABLE, false);
            q.setMaxResults(1);
            SearchDTO list = (SearchDTO) q.getSingleResult();
            json.put("success", true);
            json.put("data", new JSONObject(list));
        } catch (Exception e) {
            json.put("success", false);
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    @Override
    public JSONObject produits(QueryDTO params, boolean all) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        // Le depot voyage sur le QueryDTO : l'ecran de vente en depot doit lister le stock du depot. Sans depot,
        // c'est l'emplacement de l'operateur, comme avant.
        String emplacementId = emplacementDeConsultation(params.getDepotVenteId());
        params.setEmplacementId(emplacementId);
        try {

            long count = produitsCount(params);
            if (count == 0) {
                json.put("total", count);
                json.put("data", new JSONArray());
                return json;
            }

            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<SearchDTO> cq = cb.createQuery(SearchDTO.class);
            Root<TFamille> root = cq.from(TFamille.class);
            Join<TFamille, TFamilleGrossiste> st = root.join("tFamilleGrossisteCollection", JoinType.INNER);
            Join<TFamille, TFamilleStock> fa = root.join("tFamilleStockCollection", JoinType.INNER);

            cq.select(cb.construct(SearchDTO.class, root.get(TFamille_.lgFAMILLEID), root.get(TFamille_.intCIP),
                    root.get(TFamille_.strNAME), root.get("lgZONEGEOID").get("strLIBELLEE"),
                    root.get(TFamille_.intPRICE), fa.get(TFamilleStock_.intNUMBERAVAILABLE), root.get(TFamille_.intPAF),
                    fa.get(TFamilleStock_.intNUMBER), root.get(TFamille_.boolDECONDITIONNE),
                    root.get(TFamille_.lgFAMILLEPARENTID), root.get(TFamille_.codeEanFabriquant)))
                    .orderBy(ordreRechercheProduits(cb, cq, root, params.getQuery())).distinct(true);
            List<Predicate> predicates = buildSearchProduitPredicats(cb, root, st, fa, params);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));
            Query q = emg.createQuery(cq);
            q.setHint(QueryHints.HINT_CACHEABLE, false);
            if (!all) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }

            List<SearchDTO> list = q.getResultList();
            json.put("total", count);
            json.put("data", new JSONArray(list));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    /** Produits actifs de l'emplacement dont un code est exactement `code` : niveau 0 codes imprimes, 1 references. */
    private List<SearchDTO> produitsAuCodeExact(EntityManager emg, String code, String emplacementId, int niveau) {
        CriteriaBuilder cb = emg.getCriteriaBuilder();
        CriteriaQuery<SearchDTO> cq = cb.createQuery(SearchDTO.class);
        Root<TFamille> root = cq.from(TFamille.class);
        Join<TFamille, TFamilleStock> fa = root.join("tFamilleStockCollection", JoinType.INNER);
        cq.select(cb.construct(SearchDTO.class, root.get(TFamille_.lgFAMILLEID), root.get(TFamille_.intCIP),
                root.get(TFamille_.strNAME), root.get("lgZONEGEOID").get("strLIBELLEE"), root.get(TFamille_.intPRICE),
                fa.get(TFamilleStock_.intNUMBERAVAILABLE), root.get(TFamille_.intPAF), fa.get(TFamilleStock_.intNUMBER),
                root.get(TFamille_.boolDECONDITIONNE), root.get(TFamille_.lgFAMILLEPARENTID),
                root.get(TFamille_.codeEanFabriquant))).distinct(true)
                .orderBy(cb.asc(root.get(TFamille_.strNAME)), cb.asc(root.get(TFamille_.lgFAMILLEID)));
        cq.where(cb.equal(root.get(TFamille_.strSTATUT), "enable"),
                cb.equal(fa.get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), emplacementId),
                niveau == 0 ? codesImprimes(cb, root, code) : codesReference(cb, cq, root, code));
        Query q = emg.createQuery(cq);
        q.setHint(QueryHints.HINT_CACHEABLE, false);
        q.setMaxResults(20);
        return q.getResultList();
    }

    private static Predicate codesImprimes(CriteriaBuilder cb, Root<TFamille> root, String code) {
        return cb.or(cb.equal(root.get(TFamille_.intCIP), code), cb.equal(root.get(TFamille_.intEAN13), code),
                cb.equal(root.get(TFamille_.codeEanFabriquant), code));
    }

    private static Predicate codesReference(CriteriaBuilder cb, CriteriaQuery<?> cq, Root<TFamille> root, String code) {
        Subquery<String> codeGrossiste = cq.subquery(String.class);
        Root<TFamilleGrossiste> fg = codeGrossiste.from(TFamilleGrossiste.class);
        codeGrossiste.select(fg.get("lgFAMILLEGROSSISTEID")).where(cb.equal(fg.get("lgFAMILLEID"), root),
                cb.equal(fg.get("strCODEARTICLE"), code));
        return cb.or(cb.equal(root.<String> get("strPSCODE"), code.toUpperCase(java.util.Locale.ROOT)),
                cb.exists(codeGrossiste));
    }

    private List<Order> ordreRechercheProduits(CriteriaBuilder cb, CriteriaQuery<?> cq, Root<TFamille> root,
            String query) {
        List<Order> ordre = new ArrayList<>();
        if (StringUtils.isNotEmpty(query)) {
            /* liste : codes imprimes exacts, puis codes de reference exacts, puis le reste (ordre alphabetique) */
            ordre.add(cb.asc(cb.selectCase().when(codesImprimes(cb, root, query), 0)
                    .when(codesReference(cb, cq, root, query), 1).otherwise(2)));
        }
        ordre.add(cb.asc(root.get(TFamille_.strNAME)));
        ordre.add(cb.asc(root.get(TFamille_.lgFAMILLEID)));
        return ordre;
    }

    private List<Predicate> buildSearchProduitPredicats(CriteriaBuilder cb, Root<TFamille> root,
            Join<TFamille, TFamilleGrossiste> st, Join<TFamille, TFamilleStock> fa, QueryDTO params) {
        List<Predicate> predicates = new ArrayList<>();
        predicates.add(cb.equal(root.get(TFamille_.strSTATUT), Constant.STATUT_ENABLE));
        predicates.add(cb.equal(fa.get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), params.getEmplacementId()));

        if (StringUtils.contains(params.getQuery(), '%')) {
            /*
             * demande mobile 86 : recherche « contient », chaque mot dans l'un des champs, quel que soit l'ordre. Pas
             * l'identifiant interne : ses chiffres feraient sortir des produits sans rapport (« doli 1000 »).
             */
            for (String mot : util.RechercheClient.mots(params.getQuery())) {
                String motif = "%" + mot + "%";
                predicates.add(cb.or(cb.like(root.get(TFamille_.intCIP), motif),
                        cb.like(st.get("strCODEARTICLE"), motif), cb.like(root.get(TFamille_.strNAME), motif),
                        cb.like(root.get(TFamille_.codeEanFabriquant), motif),
                        cb.like(root.get(TFamille_.intEAN13), motif)));
            }
        } else if (StringUtils.isNotEmpty(params.getQuery())) {
            String search = params.getQuery() + "%";

            predicates.add(cb.or(cb.like(root.get(TFamille_.intCIP), search), cb.like(st.get("strCODEARTICLE"), search),
                    cb.like(root.get(TFamille_.strNAME), search),
                    cb.like(root.get(TFamille_.codeEanFabriquant), search),
                    cb.like(root.get(TFamille_.intEAN13), search), cb.like(root.get(TFamille_.lgFAMILLEID), search)));

        }

        return predicates;
    }

    private long produitsCount(QueryDTO params) {

        try {
            CriteriaBuilder cb = this.getEm().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TFamille> root = cq.from(TFamille.class);
            Join<TFamille, TFamilleGrossiste> st = root.join("tFamilleGrossisteCollection", JoinType.INNER);
            Join<TFamille, TFamilleStock> fa = root.join("tFamilleStockCollection", JoinType.INNER);

            cq.select(cb.countDistinct(root));
            List<Predicate> predicates = buildSearchProduitPredicats(cb, root, st, fa, params);
            cq.where(cb.and(predicates.toArray(Predicate[]::new)));

            Query q = this.getEm().createQuery(cq);
            return (Long) q.getSingleResult();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }

    }

    @Override
    public JSONObject detailsVente(QueryDTO params, boolean all) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        String emplacementId = this.sessionHelperService.getCurrentUser().getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        params.setEmplacementId(emplacementId);
        try {
            long count = detailsVenteCount(params);
            if (count == 0) {
                json.put("total", count);
                json.put("data", new JSONArray());
                return json;
            }
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<TPreenregistrementDetail> cq = cb.createQuery(TPreenregistrementDetail.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> join = root.join("lgPREENREGISTREMENTID",
                    JoinType.INNER);
            Join<TPreenregistrementDetail, TFamille> pf = root.join("lgFAMILLEID", JoinType.INNER);
            Predicate p = cb.conjunction();
            if (StringUtils.isNotEmpty(params.getQuery())) {
                String search = params.getQuery() + "%";
                p = cb.and(p, cb.or(cb.like(pf.get(TFamille_.strDESCRIPTION), search),
                        cb.like(pf.get(TFamille_.intCIP), search), cb.like(pf.get(TFamille_.intEAN13), search)));
            }
            if (params.getStatut() != null && !"".equals(params.getStatut())) {
                p = cb.and(p, cb.equal(join.get(TPreenregistrement_.strSTATUT), params.getStatut()));
            }
            p = cb.and(p, cb.equal(join.get(TPreenregistrement_.lgPREENREGISTREMENTID), params.getVenteId()));
            cq.select(root).orderBy(cb.desc(root.get(TPreenregistrementDetail_.dtUPDATED)));
            cq.where(p);
            Query q = emg.createQuery(cq);
            if (!all) {
                q.setFirstResult(params.getStart());
                q.setMaxResults(params.getLimit());
            }
            List<TPreenregistrementDetail> list = q.getResultList();
            List<VenteDetailsDTO> datas = list.stream().map(VenteDetailsDTO::new).collect(Collectors.toList());
            // Cas 2 du 03/11 : references par tiers-payant, seulement si KEY_PRIX_REF_CAISSE = 1 et vente assurance ;
            // sinon la methode rend la main sans toucher aux lignes.
            if (!list.isEmpty()) {
                prixReferenceService.completerReferencesTp(datas, list.get(0).getLgPREENREGISTREMENTID());
            }
            completerKits(datas);
            json.put("total", count);
            json.put("data", new JSONArray(datas));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return json;
    }

    /** Vente par kit : kits portes par chaque ligne affichee (une lecture, seulement si la vente a un kit). */
    private void completerKits(List<VenteDetailsDTO> datas) {
        if (datas.isEmpty()) {
            return;
        }
        List<String> ids = datas.stream().map(VenteDetailsDTO::getLgPREENREGISTREMENTDETAILID)
                .collect(Collectors.toList());
        Map<String, List<dal.KitVenteLigne>> parLigne = new HashMap<>();
        for (dal.KitVenteLigne l : getEm()
                .createQuery("SELECT l FROM KitVenteLigne l WHERE l.detailId IN :ids ORDER BY l.kitVente.ajouteLe",
                        dal.KitVenteLigne.class)
                .setParameter("ids", ids).getResultList()) {
            parLigne.computeIfAbsent(l.getDetailId(), k -> new ArrayList<>()).add(l);
        }
        for (VenteDetailsDTO d : datas) {
            for (dal.KitVenteLigne l : parLigne.getOrDefault(d.getLgPREENREGISTREMENTDETAILID(),
                    Collections.emptyList())) {
                d.ajouterKit(l.getKitVente().getId(), l.getKitVente().getKit().getLibelle(),
                        l.getKitVente().getKit().getCode(), l.getKitVente().getNombre(), l.getQuantite());
            }
        }
    }

    public long detailsVenteCount(QueryDTO params) {
        try {
            CriteriaBuilder cb = this.getEm().getCriteriaBuilder();
            CriteriaQuery<Long> cq = cb.createQuery(Long.class);
            Root<TPreenregistrementDetail> root = cq.from(TPreenregistrementDetail.class);
            Join<TPreenregistrementDetail, TPreenregistrement> join = root.join("lgPREENREGISTREMENTID",
                    JoinType.INNER);
            Join<TPreenregistrementDetail, TFamille> pf = root.join("lgFAMILLEID", JoinType.INNER);
            Predicate p = cb.conjunction();
            if (StringUtils.isNotEmpty(params.getQuery())) {
                String search = params.getQuery() + "%";
                p = cb.and(p, cb.or(cb.like(pf.get(TFamille_.strDESCRIPTION), search),
                        cb.like(pf.get(TFamille_.intCIP), search), cb.like(pf.get(TFamille_.intEAN13), search)));
            }
            if (params.getStatut() != null && !"".equals(params.getStatut())) {
                p = cb.and(p, cb.equal(join.get(TPreenregistrement_.strSTATUT), params.getStatut()));
            }
            p = cb.and(p, cb.equal(join.get(TPreenregistrement_.lgPREENREGISTREMENTID), params.getVenteId()));
            cq.select(cb.count(root));

            cq.where(p);

            Query q = this.getEm().createQuery(cq);
            return (Long) q.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }

    }

    public List<TCompteClientTiersPayant> findCompteClientTierspayantByClientId(String clientId, EntityManager emg) {
        try {
            TypedQuery<TCompteClientTiersPayant> q = emg.createQuery(
                    "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID=?1  ",
                    TCompteClientTiersPayant.class);
            q.setParameter(1, clientId);
            return q.getResultList();
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    @Override
    public Integer nbreProduitsByVente(String venteId) {
        try {
            Query q = getEm().createQuery(
                    "SELECT COUNT(o) FROM TPreenregistrementDetail o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?1 ");
            q.setParameter(1, venteId);
            return ((Long) q.getSingleResult()).intValue();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    @Override
    public long quantiteProduitsByVente(String venteId) {
        try {
            Object total = getEm().createQuery(
                    "SELECT COALESCE(SUM(o.intQUANTITY), 0) FROM TPreenregistrementDetail o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1")
                    .setParameter(1, venteId).getSingleResult();
            return total instanceof Number ? ((Number) total).longValue() : 0L;
        } catch (Exception e) {
            LOG.log(Level.WARNING, "quantiteProduitsByVente", e);
            return 0L;
        }
    }

    @Override
    public JSONObject updatRemiseVenteDepot(String venteId, int valueRemise) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            TPreenregistrement preenregistrement = emg.find(TPreenregistrement.class, venteId);
            int remise = (int) Math.ceil(((Double.valueOf(preenregistrement.getIntPRICE()) * valueRemise) / 100));
            preenregistrement.setIntPRICEREMISE(remise);
            json.put("success", true).put("montant", preenregistrement.getIntPRICE()).put("remise", remise)
                    .put("montantNet", preenregistrement.getIntPRICE() - remise);

        } catch (Exception e) {
            json.put("success", false).put("msg", "L'opération a échoué");
        }
        return json;
    }

    private Integer calculRemiseDepot(Integer montantVente, Integer valeur) {

        try {
            if (valeur == 0) {
                return valeur;
            }
            Double montant = Math.ceil(((Double.valueOf(montantVente) * valeur) / 100));
            return montant.intValue();
        } catch (Exception e) {
            return 0;
        }
    }

    @Override
    public JSONObject clotureVenteDepot(ClotureVenteParams clotureVenteParams) throws JSONException {
        JSONObject json = new JSONObject();
        if (montantPoints(clotureVenteParams) > 0) {
            /* les ventes en depot ne debitent pas de points : mode refuse plutot qu'une vente payee sans debit */
            return json.put("success", false).put("msg",
                    "Le paiement en points fidélité n'est pas possible pour une vente en dépôt.");
        }
        EntityManager emg = this.getEm();
        try {
            /*
             * plan du 14/12, point 8 (contre-verification Codex) : client interdit de service fourni a la cloture ou
             * deja rattache a la vente en depot ; verifie avant toute ecriture
             */
            String interditDepot = InterdictionServir.verifier(emg, clotureVenteParams.getVenteId(),
                    clotureVenteParams.getClientId(), null, null);
            if (interditDepot != null) {
                return json.put("success", false).put("msg", interditDepot).put("codeError", InterdictionServir.CODE);
            }
            final TUser tUser = clotureVenteParams.getUserId();
            TPreenregistrement tp = emg.find(TPreenregistrement.class, clotureVenteParams.getVenteId());
            tp.setChecked(Boolean.FALSE);
            tp.setCopy(Boolean.FALSE);
            TModeReglement modeReglement = findModeReglement(clotureVenteParams.getTypeRegleId());
            Optional<TTypeMvtCaisse> typeMvtCaisse = getOne(KEY_PARAM_MVT_VENTE_ORDONNANCE);
            List<TPreenregistrementDetail> lstTPreenregistrementDetail = getItems(tp);
            if (refuserVenteDetailInvendable(json, tp, lstTPreenregistrementDetail)) {
                return json;
            }
            boolean isAvoir = checkAvoir(lstTPreenregistrementDetail);
            String statut = statutDiff(clotureVenteParams.getTypeRegleId());
            TUser vendeur = userFromId(clotureVenteParams.getUserVendeurId());
            Optional<TClient> client = findClientById(clotureVenteParams.getClientId());
            TEmplacement emplacement = emg.find(TEmplacement.class, tp.getPkBrand());
            tp.setStrFIRSTNAMECUSTOMER(emplacement.getStrFIRSTNAME());
            tp.setStrLASTNAMECUSTOMER(emplacement.getStrLASTNAME());
            tp.setStrPHONECUSTOME(emplacement.getStrPHONE());
            client.ifPresent(c -> tp.setClient(c));
            TReglement tReglement = createTReglement(clotureVenteParams.getUserId(), modeReglement, "",
                    tp.getLgPREENREGISTREMENTID(), clotureVenteParams.getBanque(), clotureVenteParams.getLieux(),
                    clotureVenteParams.getCommentaire(), STATUT_IS_CLOSED, "");
            tp.setLgREGLEMENTID(tReglement);
            tp.setDtUPDATED(new Date());
            tp.setLgUSERID(clotureVenteParams.getUserId());
            tp.setLgUSERVENDEURID(vendeur != null ? vendeur : clotureVenteParams.getUserId());
            appliquerConseil(tp, clotureVenteParams);
            tp.setLgUSERCAISSIERID(tp.getLgUSERID());
            tp.setStrREFTICKET(DateConverter.getShortId(10));
            tp.setBISAVOIR(isAvoir);
            tp.setStrSTATUT(STATUT_IS_CLOSED);
            tp.setStrSTATUTVENTE(statut);
            tp.setStrREF(buildRef(DateConverter.convertDateToLocalDate(tp.getDtUPDATED()),
                    ContexteVenteDepot.emplacementDeNumerotation(tp, tp.getLgUSERVENDEURID())).getReference());
            tp.setIntACCOUNT(tp.getIntPRICE());
            tp.setIntPRICEOTHER(tp.getIntACCOUNT());
            tp.setCompletionDate(new Date());
            cloturerItemsVente(tp.getLgPREENREGISTREMENTID());
            addTransactionDepot(tUser, tp, findById(MODE_ESP), typeMvtCaisse.get(), clotureVenteParams.getMarge(),
                    client.orElse(null));
            mvtProduitService.updateVenteStockDepot(tp, lstTPreenregistrementDetail, emplacement);
            emg.merge(tp);
            marquerPoste(tp);
            json.put("success", true).put("msg", "Opération effectuée avec success").put("ref",
                    tp.getLgPREENREGISTREMENTID());
        } catch (Exception e) {
            annulerClotureIncomplete();
            LOG.log(Level.SEVERE, null, e);
            json.put("success", false).put("msg", "Erreur: Echec de validation de la vente");
        }
        return json;
    }

    /**
     * Cloture interrompue par une exception : la transaction est marquee pour annulation, la vente reste en cours (cf.
     * commentaire du champ sessionContext).
     */
    /**
     * Montants de la charge de cloture, controles AVANT toute modification de la vente.
     *
     * Constate en officine sur une vente especes + mobile money : quand le champ du montant mobile etait vide a la
     * validation, l'ecran envoyait « null » pour le montant recu et le montant paye ; le serveur plantait APRES le
     * passage de la vente en terminee (NullPointerException sur ces montants) et AVANT le mouvement de caisse. Le refus
     * est desormais immediat, avec un message qui dit quoi corriger.
     *
     * @return message d'erreur, ou {@code null} si les montants sont exploitables
     */
    /**
     * Motif de refus d'une cloture au comptant dont les reglements ne couvrent pas le net, null sinon.
     *
     * <p>
     * Audit VC-14 (reproduit le 25/10) : une cloture declarant 1 F paye pour une vente de 6 950 F etait acceptee
     * (recette de 1 F) ; l'ecran l'empeche, pas le serveur. Hors differe (ou un acompte partiel est normal), le total
     * des reglements (especes, mobile, points...) ou, a defaut, le montant paye doit couvrir le net, a 5 F pres
     * (arrondi).
     * </p>
     */
    static String refusMontantRegle(ClotureVenteParams p, int net) {
        if (p == null || REGL_DIFF.equals(p.getTypeRegleId()) || net <= 0) {
            return null;
        }
        long regle;
        if (p.getReglements() != null && !p.getReglements().isEmpty()) {
            regle = p.getReglements().stream().mapToLong(VenteReglementDTO::getMontant).sum();
        } else {
            regle = p.getMontantPaye() == null ? 0 : p.getMontantPaye();
        }
        if (regle < net - 5) {
            return "Le montant réglé (" + regle + " F) est inférieur au net de la vente (" + net
                    + " F) : vérifiez les montants saisis, ou choisissez le règlement en différé.";
        }
        return null;
    }

    static String controleMontantsCloture(ClotureVenteParams p) {
        if (p == null || p.getMontantRecu() == null || p.getMontantPaye() == null) {
            return "Montant reçu ou montant payé absent : vérifiez le montant en espèces et le montant du mode "
                    + "mobile, puis validez à nouveau";
        }
        if (p.getMontantRecu() < 0 || p.getMontantPaye() < 0) {
            return "Montant reçu ou montant payé négatif : vérifiez les montants saisis, puis validez à nouveau";
        }
        /*
         * Defaut du 20/12 (point 4, soupconne par Codex, confirme par caisse/test-montants-incoherents-cloture-2012.js)
         * : le reste du mouvement est calcule sur le montant recu, la recette sur le montant paye. Un recu inferieur au
         * paye (appel construit : l'ecran envoie toujours paye = recu - monnaie) inventait un differe sans dette client
         * (6 550 payes, 3 930 recus : 2 620 de differe fictif).
         */
        if (p.getMontantRecu() < p.getMontantPaye()) {
            return "Montant reçu inférieur au montant payé : vérifiez le montant en espèces et le montant du mode "
                    + "mobile, puis validez à nouveau";
        }
        return null;
    }

    private void annulerClotureIncomplete() {
        try {
            if (sessionContext != null) {
                sessionContext.setRollbackOnly();
            }
        } catch (IllegalStateException e) {
            LOG.log(Level.WARNING, "Impossible de marquer la cloture pour annulation", e);
        }
    }

    private void updateUgData(MontantAPaye data, TPreenregistrement p) {
        if (data != null) {
            p.setMargeug(data.getMargeUg());
            p.setMontantnetug(data.getMontantNetUg());
            p.setMontantttcug(data.getMontantTtcUg());
            p.setMontantTvaUg(data.getMontantTvaUg());
        }
    }

    @Override
    public JSONObject clotureVenteDepotAgree(ClotureVenteParams clotureVenteParams) throws JSONException {
        JSONObject json = new JSONObject();
        if (montantPoints(clotureVenteParams) > 0) {
            /* les ventes en depot ne debitent pas de points : mode refuse plutot qu'une vente payee sans debit */
            return json.put("success", false).put("msg",
                    "Le paiement en points fidélité n'est pas possible pour une vente en dépôt.");
        }
        EntityManager emg = this.getEm();
        try {
            /*
             * plan du 14/12, point 8 (contre-verification Codex) : client interdit de service fourni a la cloture ou
             * deja rattache a la vente en depot ; verifie avant toute ecriture
             */
            String interditDepot = InterdictionServir.verifier(emg, clotureVenteParams.getVenteId(),
                    clotureVenteParams.getClientId(), null, null);
            if (interditDepot != null) {
                return json.put("success", false).put("msg", interditDepot).put("codeError", InterdictionServir.CODE);
            }
            final TUser tUser = clotureVenteParams.getUserId();
            if (!checkResumeCaisse(tUser).isPresent()) {
                json.put("success", false);
                json.put("msg", "Désolé votre caisse est fermée. Veuillez l'ouvrir avant de proceder à validation");
                return json;
            }
            String montantsInvalides = controleMontantsCloture(clotureVenteParams);
            if (montantsInvalides != null) {
                return json.put("success", false).put("msg", montantsInvalides).put("codeError", 0);
            }
            TPreenregistrement tp = emg.find(TPreenregistrement.class, clotureVenteParams.getVenteId());
            tp.setChecked(Boolean.TRUE);
            tp.setCopy(Boolean.FALSE);
            TModeReglement modeReglement = findModeReglement(clotureVenteParams.getTypeRegleId());
            Optional<TTypeMvtCaisse> typeMvtCaisse = getOne(KEY_PARAM_MVT_VENTE_NON_ORDONNANCEE);
            List<TPreenregistrementDetail> lstTPreenregistrementDetail = getItems(tp);
            if (refuserVenteDetailInvendable(json, tp, lstTPreenregistrementDetail)) {
                return json;
            }

            int montant = tp.getIntPRICE();
            if (diffAmount(montant, lstTPreenregistrementDetail)) {
                json.put("success", false);
                json.put("msg", "Désolé impossible de terminer la vente. Veuillez recalculer le montant de la vente ");
                json.put("codeError", 0);
                return json;
            }
            boolean isAvoir = checkAvoir(lstTPreenregistrementDetail);
            String statut = statutDiff(clotureVenteParams.getTypeRegleId());
            TUser vendeur = userFromId(clotureVenteParams.getUserVendeurId());
            Integer amount = montant - tp.getIntPRICEREMISE();
            TCompteClient compteClient = findByClientId(clotureVenteParams.getClientId());
            TEmplacement emplacement = emg.find(TEmplacement.class, tp.getPkBrand());
            tp.setStrFIRSTNAMECUSTOMER(emplacement.getStrFIRSTNAME());
            tp.setStrLASTNAMECUSTOMER(emplacement.getStrLASTNAME());
            tp.setStrPHONECUSTOME(emplacement.getStrPHONE());
            if (clotureVenteParams.getTypeRegleId().equals(REGL_DIFF)) {
                findClientById(clotureVenteParams.getClientId()).ifPresent(c -> {
                    tp.setClient(c);
                    addDiffere(compteClient, tp, clotureVenteParams.getMontantPaye(), clotureVenteParams.getUserId());
                });
            }
            TReglement tReglement = createTReglement(clotureVenteParams.getUserId(), modeReglement, "",
                    tp.getLgPREENREGISTREMENTID(), clotureVenteParams.getBanque(), clotureVenteParams.getLieux(),
                    clotureVenteParams.getCommentaire(), STATUT_IS_CLOSED, "");
            tp.setBWITHOUTBON(false);
            tp.setLgREGLEMENTID(tReglement);
            tp.setDtUPDATED(new Date());
            tp.setCompletionDate(tp.getDtUPDATED());
            tp.setLgUSERID(clotureVenteParams.getUserId());
            tp.setLgUSERVENDEURID(vendeur != null ? vendeur : clotureVenteParams.getUserId());
            appliquerConseil(tp, clotureVenteParams);
            tp.setLgUSERCAISSIERID(tp.getLgUSERID());
            tp.setStrREFTICKET(DateConverter.getShortId(10));
            tp.setBISAVOIR(isAvoir);
            tp.setStrSTATUT(STATUT_IS_CLOSED);
            tp.setStrSTATUTVENTE(statut);
            tp.setIntPRICE(montant);
            tp.setIntPRICEOTHER(montant);
            updateUgData(clotureVenteParams.getData(), tp);
            tp.setStrREF(buildRef(DateConverter.convertDateToLocalDate(tp.getDtUPDATED()),
                    ContexteVenteDepot.emplacementDeNumerotation(tp, clotureVenteParams.getUserId())).getReference());
            cloturerItemsVente(tp.getLgPREENREGISTREMENTID());
            addRecette(clotureVenteParams.getMontantPaye(), tp.getStrREFTICKET() + "_" + tp.getStrREF(),
                    tp.getLgPREENREGISTREMENTID(), clotureVenteParams.getUserId(), tp.getDtUPDATED());
            MvtTransaction mvtTransaction = addTransaction(tUser, tp, montant, tp.getIntACCOUNT(), amount,
                    clotureVenteParams.getMontantRecu(), true, CategoryTransaction.CREDIT,
                    TypeTransaction.VENTE_COMPTANT, findById(clotureVenteParams.getTypeRegleId()), typeMvtCaisse.get(),
                    clotureVenteParams.getMontantPaye(), clotureVenteParams.getMarge(), tp.getIntACCOUNT(),
                    clotureVenteParams.getData());
            mvtProduitService.updateVenteStockDepot(tp, lstTPreenregistrementDetail, emplacement);
            mvtTransaction.setPreenregistrement(tp);
            emg.persist(mvtTransaction);
            emg.merge(tp);
            addReglement(tp, mvtTransaction, clotureVenteParams);
            marquerPoste(tp);
            json.put("success", true).put("msg", "Opération effectuée avec success").put("ref",
                    tp.getLgPREENREGISTREMENTID());
        } catch (Exception e) {
            annulerClotureIncomplete();
            LOG.log(Level.SEVERE, null, e);

            try {
                json.put("success", false).put("msg", "Erreur: Echec de validation de la vente");
            } catch (JSONException ex) {
                LOG.log(Level.SEVERE, null, ex);
            }
        }
        return json;
    }

    @Override
    public JSONObject shownetpaydepotAgree(SalesParams params) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            TPreenregistrement p = emg.find(TPreenregistrement.class, params.getVenteId());
            MontantAPaye montantAPaye = sumVenteSansRemise(getItems(p));
            p.setIntPRICE(montantAPaye.getMontant());
            Integer montantRemise = calculRemiseDepot(montantAPaye.getMontant(), params.getRemiseDepot());
            p.setIntACCOUNT(montantAPaye.getMontantAccount() - montantRemise);
            json.put("success", true).put("msg", "Opération effectuée avec success");
            json.put("data",
                    new JSONObject(new MontantAPaye(
                            DateConverter.arrondiModuloOfNumber(montantAPaye.getMontant() - montantRemise, 5),
                            montantAPaye.getMontant(), 0, DateConverter.arrondiModuloOfNumber(montantRemise, 5),
                            montantAPaye.getMarge(), montantAPaye.getMontantTva())));
            p.setIntPRICEREMISE(montantRemise);
            emg.merge(p);
        } catch (Exception e) {
            json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
        }
        return json;
    }

    @Override
    public JSONObject shownetpaydepotAgree(TPreenregistrement p) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            MontantAPaye montantAPaye = sumVenteSansRemise(getItems(p));
            p.setIntPRICE(montantAPaye.getMontant());

            Integer remiseValue;
            try {
                remiseValue = Integer.valueOf(p.getLgREMISEID());
            } catch (NumberFormatException e) {
                remiseValue = 0;
            }
            Integer montantRemise = calculRemiseDepot(montantAPaye.getMontant(), remiseValue);
            p.setIntACCOUNT(montantAPaye.getMontantAccount() - montantRemise);
            json.put("success", true).put("msg", "Opération effectuée avec success");
            json.put("data",
                    new JSONObject(new MontantAPaye(
                            DateConverter.arrondiModuloOfNumber(montantAPaye.getMontant() - montantRemise, 5),
                            montantAPaye.getMontant(), 0, DateConverter.arrondiModuloOfNumber(montantRemise, 5),
                            montantAPaye.getMarge(), montantAPaye.getMontantTva())));
            p.setIntPRICEREMISE(montantRemise);
            emg.merge(p);
            afficheurMontantAPayer(montantAPaye.getMontantNet(), "NET A PAYER: ");
        } catch (Exception e) {
            json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
        }
        return json;
    }

    @Override
    public JSONObject updateclient(SalesParams params) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            /*
             * Audit VC-08 (reproduit le 25/10) : le client d'une vente deja encaissee etait remplace, et un identifiant
             * inconnu effacait le client (null). Une vente terminee est refusee. Un identifiant inconnu laisse le
             * client en place : l'application mobile envoie ici le nom du mode de reglement avant chaque encaissement,
             * le refuser bloquerait l'encaissement.
             */
            TPreenregistrement tp = StringUtils.isBlank(params.getVenteId()) ? null
                    : emg.find(TPreenregistrement.class, params.getVenteId());
            if (tp == null) {
                return json.put("success", false).put("msg",
                        "Cette vente n'existe plus : actualisez l'écran de vente.");
            }
            if (!venteEnCours(tp)) {
                return json.put("success", false).put("msg",
                        messageVenteNonModifiable(tp.getStrREF(), tp.getDtUPDATED(), tp.getStrSTATUT()));
            }
            TClient client = findClient(params.getClientId(), emg);
            /* plan du 14/12, point 8 : un client interdit de service n'est pas associe a la vente */
            String interditClient = client == null ? null
                    : InterdictionServir.verifier(emg, null, client.getLgCLIENTID(), null, null);
            if (interditClient != null) {
                return json.put("success", false).put("msg", interditClient).put("codeError", InterdictionServir.CODE);
            }
            if (client == null && StringUtils.isNotBlank(params.getClientId())) {
                return json.put("success", true).put("msg", "Client inconnu : le client de la vente est inchangé.");
            }
            tp.setClient(client);
            json.put("success", true).put("msg", "Opération effectuée avec success");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
        }
        return json;
    }

    private TClient findClient(String clientId, EntityManager emg) {
        /*
         * Identifiant absent : pas d'appel a find. find(null) leve IllegalArgumentException ; meme rattrapee,
         * l'exception marque la transaction JTA pour annulation, et tout ce que la requete ecrit ensuite est perdu sans
         * message.
         */
        if (StringUtils.isBlank(clientId)) {
            return null;
        }
        try {

            return emg.find(TClient.class, clientId);
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public JSONObject findOneproduit(String query, String emplacementId) throws JSONException {
        EntityManager emg = this.getEm();
        JSONObject json = new JSONObject();
        /*
         * 17/12/2026 (« ne pas choisir celui qu'il ne faut pas ») : un code exact est resolu avant toute recherche par
         * debut de code. D'abord les codes imprimes sur la boite (CIP, EAN, EAN fabricant), sinon les codes de
         * reference (code grossiste, PSCODE). Une boite et son propre detail portant le meme code : la boite. Plusieurs
         * produits differents : aucun ajout silencieux, l'ecran fait choisir (ambigu). Sans code exact : inchange.
         */
        if (StringUtils.isNotBlank(query)) {
            try {
                for (int niveau = 0; niveau < 2; niveau++) {
                    List<SearchDTO> exacts = produitsAuCodeExact(emg, query.trim(), emplacementId, niveau);
                    if (exacts.isEmpty()) {
                        continue;
                    }
                    java.util.Set<String> ids = new java.util.HashSet<>();
                    exacts.forEach(x -> ids.add(x.getLgFAMILLEID()));
                    List<SearchDTO> retenus = new ArrayList<>();
                    for (SearchDTO x : exacts) {
                        boolean detailDeLaBoite = x.getLgFAMILLEPARENTID() != null
                                && !x.getLgFAMILLEPARENTID().equals(x.getLgFAMILLEID())
                                && ids.contains(x.getLgFAMILLEPARENTID());
                        if (!detailDeLaBoite
                                && retenus.stream().noneMatch(r -> r.getLgFAMILLEID().equals(x.getLgFAMILLEID()))) {
                            retenus.add(x);
                        }
                    }
                    if (retenus.size() == 1) {
                        json.put("success", true);
                        json.put("data", new JSONObject(retenus.get(0)));
                    } else {
                        json.put("success", false);
                        json.put("ambigu", true);
                        json.put("nombre", retenus.size());
                    }
                    return json;
                }
            } catch (Exception e) {
                LOG.log(Level.WARNING, "findone : resolution exacte impossible, recherche par debut de code", e);
            }
        }
        try {
            CriteriaBuilder cb = emg.getCriteriaBuilder();
            CriteriaQuery<SearchDTO> cq = cb.createQuery(SearchDTO.class);
            Root<TFamille> root = cq.from(TFamille.class);
            Join<TFamille, TFamilleGrossiste> st = root.join("tFamilleGrossisteCollection", JoinType.INNER);
            Join<TFamille, TFamilleStock> fa = root.join("tFamilleStockCollection", JoinType.INNER);
            Predicate predicate = cb.conjunction();
            query = query + "%";
            predicate = cb.and(predicate,
                    cb.or(cb.like(root.get(TFamille_.intCIP), query), cb.like(st.get("strCODEARTICLE"), query),
                            cb.like(root.get(TFamille_.intEAN13), query),
                            // plan du 06/11, point 15 : le PSCODE (reference Ubipharm, enregistre en majuscules) tape
                            // au champ produit
                            cb.like(root.<String> get("strPSCODE"), query.toUpperCase(java.util.Locale.ROOT))));
            predicate = cb.and(predicate, cb.equal(root.get(TFamille_.strSTATUT), "enable"));
            predicate = cb.and(predicate, cb.equal(fa.get("lgEMPLACEMENTID").get("lgEMPLACEMENTID"), emplacementId));
            cq.select(cb.construct(SearchDTO.class, root.get(TFamille_.lgFAMILLEID), root.get(TFamille_.intCIP),
                    root.get(TFamille_.strNAME), root.get("lgZONEGEOID").get("strLIBELLEE"),
                    root.get(TFamille_.intPRICE), fa.get(TFamilleStock_.intNUMBERAVAILABLE), root.get(TFamille_.intPAF),
                    fa.get(TFamilleStock_.intNUMBER), root.get(TFamille_.boolDECONDITIONNE),
                    root.get(TFamille_.lgFAMILLEPARENTID), root.get(TFamille_.codeEanFabriquant)))
                    .orderBy(cb.asc(root.get(TFamille_.strNAME))).distinct(true);
            cq.where(predicate);
            Query q = emg.createQuery(cq);
            q.setMaxResults(1);
            q.setHint(QueryHints.HINT_CACHEABLE, false);
            SearchDTO list = (SearchDTO) q.getSingleResult();
            json.put("success", true);
            json.put("data", new JSONObject(list));
        } catch (Exception e) {
            json.put("success", false);
        }
        return json;
    }

    @Override
    public JSONObject removeClientToVente(String venteId) throws JSONException {
        try {
            /* retours du 10/10 : verrou de la vente, une autre operation sur son client attend la fin de celle-ci */
            TPreenregistrement op = getEm().find(TPreenregistrement.class, venteId,
                    javax.persistence.LockModeType.PESSIMISTIC_WRITE);
            if (op == null) {
                return new JSONObject().put("success", true);
            }
            op.setClient(null);
            op.setAyantDroit(null);
            List<TPreenregistrementCompteClientTiersPayent> list = getTPreenregistrementCompteClientTiersPayent(
                    venteId);
            list.forEach(c -> getEm().remove(c));
            getEm().merge(op);
            return new JSONObject().put("success", true);
        } catch (Exception e) {
            return new JSONObject().put("success", false);
        }
    }

    private List<TPreenregistrementCompteClientTiersPayent> getTPreenregistrementCompteClientTiersPayent(
            String idVente) {
        try {
            TypedQuery<TPreenregistrementCompteClientTiersPayent> q = getEm().createQuery(
                    "SELECT t FROM TPreenregistrementCompteClientTiersPayent t WHERE t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1 ORDER BY t.lgCOMPTECLIENTTIERSPAYANTID.intPRIORITY ASC ",
                    TPreenregistrementCompteClientTiersPayent.class).setParameter(1, idVente);
            return q.getResultList();

        } catch (Exception e) {
            return Collections.emptyList();
        }

    }

    @Override
    public JSONObject modifiertypevente(String venteId, ClotureVenteParams params) throws JSONException {
        try {
            TPreenregistrement p = getEm().find(TPreenregistrement.class, venteId);

            TTypeVente oldType = p.getLgTYPEVENTEID();
            if ((p.getStrTYPEVENTE().equals(VENTE_ASSURANCE)) && (params.getTypeVenteId().equals(VENTE_COMPTANT_ID))) {
                /*
                 * image du 14/11 : vente encore sans client (produit au comptant, « Assurance », retour aussitot) :
                 * rien a retirer, la bascule est immediate, sans question
                 */
                if (params.isViderAssurance()
                        || (p.getClient() == null && getTPreenregistrementCompteClientTiersPayent(venteId).isEmpty())) {
                    return passerAuComptant(venteId);
                }
                /*
                 * demande du 14/11 : le passage au comptant n'est plus refuse ; il se confirme dans le bouton (l'ecran
                 * renvoie viderAssurance), parce qu'il retire le client et ses tiers-payants de la vente
                 */
                return new JSONObject().put("success", false).put("code", "CONFIRMATION_REQUISE")
                        .put("msg", "Passer au comptant retire le client et ses tiers-payants de la vente : confirmez.")
                        .put("typeVenteId", oldType.getLgTYPEVENTEID());
            }
            if (oldType.getLgTYPEVENTEID().equals(params.getTypeVenteId())) {
                return new JSONObject().put("success", true).put("typeVenteId", oldType.getLgTYPEVENTEID());
            }
            String refusKit = refusTypeAvecKit(p, params.getTypeVenteId());
            if (refusKit != null) {
                return new JSONObject().put("success", false).put("code", "KIT").put("msg", refusKit).put("typeVenteId",
                        oldType.getLgTYPEVENTEID());
            }
            TTypeVente newype = getEm().find(TTypeVente.class, params.getTypeVenteId());
            p.setLgTYPEVENTEID(newype);
            p.setStrTYPEVENTE(VENTE_ASSURANCE);
            // audit 05 PR-01 : pas de promotion en assurance ; l'ecran recharge les lignes et le total
            int retirees = retirerPromotions(p);
            getEm().merge(p);
            return new JSONObject().put("success", true).put("typeVenteId", params.getTypeVenteId())
                    .put("promotionsRetirees", retirees).put("intPRICE", p.getIntPRICE());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("success", false).put("msg", "Imposible de modifier la vente ")
                    .put("typeVenteId", VENTE_COMPTANT_ID);
        }
    }

    /**
     * Demande du 14/11 (« basculer sans residu de donnees credit ») : une vente assurance ou carnet passe au comptant.
     * Retire, en une fois et sous le verrou de la vente : les lignes de tiers-payant (parts, bons), le client, l'ayant
     * droit et les noms recopies sur la vente, les prix de reference saisis a la caisse pour cette vente et le
     * tiers-payant « premier » marque sur ses lignes. Les produits, quantites et prix restent.
     */
    private JSONObject passerAuComptant(String venteId) throws JSONException {
        TPreenregistrement op = getEm().find(TPreenregistrement.class, venteId,
                javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (op == null) {
            return new JSONObject().put("success", false)
                    .put("msg", "Cette vente n'existe plus : actualisez l'écran de vente.")
                    .put("typeVenteId", VENTE_COMPTANT_ID);
        }
        getTPreenregistrementCompteClientTiersPayent(venteId).forEach(c -> getEm().remove(c));
        getEm().createQuery("DELETE FROM PrixReferenceSaisie s WHERE s.venteId = :v").setParameter("v", venteId)
                .executeUpdate();
        getEm().createQuery(
                "UPDATE TPreenregistrementDetail d SET d.tpPremierId = NULL WHERE d.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = :v")
                .setParameter("v", venteId).executeUpdate();
        op.setClient(null);
        op.setAyantDroit(null);
        op.setStrFIRSTNAMECUSTOMER(null);
        op.setStrLASTNAMECUSTOMER(null);
        op.setStrPHONECUSTOME(null);
        op.setStrNUMEROSECURITESOCIAL(null);
        op.setStrREFBON(null);
        op.setLgTYPEVENTEID(getEm().find(TTypeVente.class, VENTE_COMPTANT_ID));
        op.setStrTYPEVENTE(VENTE_COMPTANT);
        getEm().merge(op);
        return new JSONObject().put("success", true).put("typeVenteId", VENTE_COMPTANT_ID).put("assuranceVidee", true)
                .put("intPRICE", op.getIntPRICE());
    }

    @Override
    public JSONObject mettreAjourDonneesClientVenteExistante(String venteId, SalesParams params) throws JSONException {
        try {
            /*
             * Retours du 10/10 (bug aleatoire « Cette vente n'a plus de client », « TPundefined ») : la vente est
             * verrouillee le temps du rattachement (deux operations sur son client ne se melangent plus), et le
             * rattachement REMPLACE client et lignes de tiers payant d'un coup : il ne depend plus d'un detachement
             * envoye avant lui (ni doublon de ligne, ni ligne orpheline).
             */
            TPreenregistrement op = getEm().find(TPreenregistrement.class, venteId,
                    javax.persistence.LockModeType.PESSIMISTIC_WRITE);
            if (op == null) {
                return new JSONObject().put("success", false).put("msg",
                        "Cette vente n'existe plus : actualisez l'écran de vente.");
            }
            if (!findClientById(params.getClientId()).isPresent()) {
                return new JSONObject().put("success", false).put("msg", "Ce client n'existe plus.");
            }
            if (params.getTierspayants() == null || params.getTierspayants().isEmpty()
                    || params.getTierspayants().get(0) == null
                    || StringUtils.isBlank(params.getTierspayants().get(0).getCompteTp())) {
                return new JSONObject().put("success", false).put("msg",
                        "Ce client n'a pas de compte tiers payant actif : il n'est pas rattaché.");
            }
            getTPreenregistrementCompteClientTiersPayent(venteId).forEach(c -> getEm().remove(c));
            getEm().flush();
            op.setAyantDroit(null);
            findClientById(params.getClientId()).ifPresent(c -> {
                op.setStrFIRSTNAMECUSTOMER(c.getStrFIRSTNAME());
                op.setStrLASTNAMECUSTOMER(c.getStrLASTNAME());
                op.setStrPHONECUSTOME(telephoneVente(c));
                op.setClient(c);
            });
            if (!op.getLgTYPEVENTEID().getLgTYPEVENTEID().equals(VENTE_AVEC_CARNET)) {
                findAyantDroit(params.getAyantDroitId()).ifPresent(a -> {
                    op.setStrFIRSTNAMECUSTOMER(a.getStrFIRSTNAME());
                    op.setStrLASTNAMECUSTOMER(a.getStrLASTNAME());
                    op.setAyantDroit(a);
                });
            }
            createPreenregistrementTierspayant(params.getTierspayants(), op);
            getEm().merge(op);
            return new JSONObject().put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            /* rien a moitie : la vente garde son client et ses lignes d'avant */
            sessionContext.setRollbackOnly();
            return new JSONObject().put("success", false).put("msg", "Le client n'a pas pu être rattaché à la vente.");
        }
    }

    private TPreenregistrement createPreventeCopy(TUser ooTUser, TPreenregistrement tp) {
        TPreenregistrement newTP = new TPreenregistrement();
        newTP.setLgPREENREGISTREMENTID(UUID.randomUUID().toString());
        newTP.setLgUSERID(ooTUser);
        newTP.setIntPRICEREMISE(tp.getIntPRICEREMISE());
        newTP.setStrSTATUTVENTE(tp.getStrSTATUTVENTE());
        newTP.setIntACCOUNT(tp.getIntACCOUNT());
        newTP.setIntREMISEPARA(tp.getIntREMISEPARA());
        newTP.setIntPRICE(tp.getIntPRICE());
        newTP.setIntPRICEOTHER(tp.getIntPRICEOTHER());
        newTP.setIntCUSTPART(tp.getIntCUSTPART());
        newTP.setMontantTva(tp.getMontantTva());
        newTP.setDtCREATED(tp.getDtCREATED());
        newTP.setDtUPDATED(tp.getDtUPDATED());
        newTP.setCompletionDate(tp.getDtUPDATED());
        newTP.setLgPARENTID(tp.getLgPREENREGISTREMENTID());
        newTP.setLgUSERVENDEURID(tp.getLgUSERVENDEURID());
        newTP.setLgUSERCAISSIERID(tp.getLgUSERCAISSIERID());
        newTP.setBISAVOIR(tp.getBISAVOIR());
        newTP.setBISCANCEL(false);
        newTP.setLgNATUREVENTEID(tp.getLgNATUREVENTEID());
        newTP.setLgREMISEID(tp.getLgREMISEID());
        newTP.setStrREFTICKET(DateConverter.getShortId(10));
        newTP.setLgTYPEVENTEID(tp.getLgTYPEVENTEID());
        newTP.setStrTYPEVENTE(tp.getStrTYPEVENTE());
        newTP.setStrSTATUTVENTE(tp.getStrSTATUTVENTE());
        newTP.setStrFIRSTNAMECUSTOMER(tp.getStrFIRSTNAMECUSTOMER());
        newTP.setStrREFBON(tp.getStrREFBON());
        newTP.setStrPHONECUSTOME(tp.getStrPHONECUSTOME());
        newTP.setStrLASTNAMECUSTOMER(tp.getStrLASTNAMECUSTOMER());
        newTP.setStrNUMEROSECURITESOCIAL(tp.getStrNUMEROSECURITESOCIAL());
        newTP.setStrINFOSCLT(tp.getStrINFOSCLT());
        newTP.setIntSENDTOSUGGESTION(0);
        newTP.setPkBrand(tp.getPkBrand());
        newTP.setClient(tp.getClient());
        newTP.setAyantDroit(tp.getAyantDroit());
        newTP.setMedecin(tp.getMedecin());
        newTP.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        newTP.setLgPREENGISTREMENTANNULEID(tp.getLgPREENREGISTREMENTID());
        newTP.setEmplacementVente(tp.getEmplacementVente());
        newTP.setStrREF(buildRefTmp(LocalDate.now(), ContexteVenteDepot.emplacementDeNumerotation(newTP, ooTUser))
                .getReferenceTemp());
        newTP.setChecked(true);
        newTP.setCopy(true);
        newTP.setMargeug(tp.getMargeug());
        newTP.setMontantnetug(tp.getMontantnetug());
        newTP.setMontantttcug(tp.getMontantttcug());
        newTP.setMontantTvaUg(tp.getMontantTvaUg());

        getEm().persist(newTP);
        return newTP;
    }

    /**
     * Copie de modification EN COURS de la vente, null s'il n'y en a pas. Audit N2 (reproduit le 25/10) : la recherche
     * portait sur lg_PARENT_ID seul, que portent aussi l'annulation de la vente et la contre-passation d'une
     * modification deja cloturee ; elle renvoyait alors l'annulation comme « copie », ou echouait (plusieurs lignes).
     */
    private TPreenregistrement findByParent(String idVente) {
        try {
            TypedQuery<TPreenregistrement> tq = getEm().createQuery(
                    "SELECT o FROM TPreenregistrement o WHERE o.lgPARENTID=?1 AND o.copy = TRUE AND o.strSTATUT = ?2 ORDER BY o.dtCREATED DESC",
                    TPreenregistrement.class);
            tq.setParameter(1, idVente);
            tq.setParameter(2, STATUT_IS_PROGRESS);
            tq.setMaxResults(1);
            return tq.getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    private TPreenregistrement findOneById(String idVente) {
        try {
            return getEm().find(TPreenregistrement.class, idVente);

        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public JSONObject modificationVenteCloturee(String venteId) {
        JSONObject json = new JSONObject();
        TUser u = sessionHelperService.getCurrentUser();
        try {
            JSONObject data = new JSONObject();
            TPreenregistrement tp = StringUtils.isBlank(venteId) ? null
                    : getEm().find(TPreenregistrement.class, venteId);
            /* audit N2 : seule une vente terminee, non annulee, et qui n'est pas elle-meme une annulation se modifie */
            if (tp == null || Boolean.TRUE.equals(tp.getBISCANCEL()) || !STATUT_IS_CLOSED.equals(tp.getStrSTATUT())
                    || estContrePassation(tp)) {
                return json.put("success", false).put("msg",
                        "Seule une vente terminée et non annulée peut être modifiée : actualisez la liste des ventes.");
            }
            /* demandes du 28/10 (point 18) et du 29/10 (point 5) : differe deja regle, vente deja facturee */
            String refus = refusModification(tp);
            if (refus != null) {
                return json.put("success", false).put("code", "REFUS_MODIFICATION").put("msg", refus);
            }
            TPreenregistrement i = findByParent(venteId);
            if (i != null) {
                data.put("lgPREENREGISTREMENTID", i.getLgPREENREGISTREMENTID());
                data.put("strREF", i.getStrREF());
                data.put("intPRICE", i.getIntPRICE());
                data.put("intPRICEREMISE", i.getIntPRICEREMISE());
                return json.put("success", true).put("msg", "Opération effectuée avec success").put("data", data);
            }
            TPreenregistrement newTP = createPreventeCopy(u, tp);
            getItems(tp).forEach(z -> createItemCopy(z, newTP));
            // vente par kit : chaque kit vendu est repris dans la copie, avec sa part de chaque ligne copiee
            getEm().flush();
            kitTraceService.copierKits(venteId, newTP.getLgPREENREGISTREMENTID(), u);
            copyPreenregistrementTp(newTP, venteId, u);
            findOptionalCmt(tp).ifPresent(cp -> addDiffere(newTP, cp));

            data.put("lgPREENREGISTREMENTID", newTP.getLgPREENREGISTREMENTID());
            data.put("strREF", newTP.getStrREF());
            data.put("intPRICE", newTP.getIntPRICE());
            data.put("intPRICEREMISE", newTP.getIntPRICEREMISE());

            tp.setCompletionDate(new Date());
            getEm().merge(tp);

            return json.put("success", true).put("msg", "Opération effectuée avec success").put("data", data);
        } catch (Exception e) {

            return json.put("success", false).put("msg", "Erreur :: l'opération a échouée");
        }
    }

    private TPreenregistrementDetail createItemCopy(TPreenregistrementDetail tp, TPreenregistrement p) {
        TPreenregistrementDetail newTd = new TPreenregistrementDetail();
        newTd.setLgPREENREGISTREMENTDETAILID(UUID.randomUUID().toString());
        newTd.setLgPREENREGISTREMENTID(p);
        newTd.setIntPRICE(tp.getIntPRICE());
        newTd.setIntQUANTITY(tp.getIntQUANTITY());
        newTd.setIntQUANTITYSERVED(tp.getIntQUANTITYSERVED());
        newTd.setMontantTva(tp.getMontantTva());
        newTd.setDtCREATED(new Date());
        newTd.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        newTd.setDtUPDATED(new Date());
        newTd.setBoolACCOUNT(tp.getBoolACCOUNT());
        newTd.setLgFAMILLEID(tp.getLgFAMILLEID());
        newTd.setIntPRICEUNITAIR(tp.getIntPRICEUNITAIR());
        newTd.setValeurTva(tp.getValeurTva());
        newTd.setIntUG(tp.getIntUG());
        newTd.setMontantTvaUg(tp.getMontantTvaUg());
        newTd.setIntPRICEOTHER(tp.getIntPRICEOTHER());
        newTd.setIntPRICEDETAILOTHER(tp.getIntPRICEDETAILOTHER());
        newTd.setIntFREEPACKNUMBER(tp.getIntFREEPACKNUMBER());
        newTd.copierPromotion(tp);
        newTd.setIntPRICEREMISE(tp.getIntPRICEREMISE());
        newTd.setIntAVOIR(tp.getIntAVOIR());
        newTd.setIntAVOIRSERVED(tp.getIntQUANTITYSERVED());
        newTd.setBISAVOIR(tp.getBISAVOIR());
        // cas 1 du 03/11 : la coche « C » suit la ligne dans la copie de modification
        newTd.setComptant(tp.isComptant());
        clonePrixReferenceVente(tp, newTd);
        getEm().persist(newTd);
        return newTd;
    }

    /**
     * Supprime la copie de modification d'une vente clôturée (flux Ventes terminées > Modifier > Retour). La copie
     * n'ayant généré aucun mouvement de stock (créée par simple duplication, le stock ne bouge qu'à la clôture), la
     * suppression est une pure suppression de données : détails, liens tiers-payant, lien compte client, puis
     * l'en-tête. La vente originale est libérée (completionDate remise à zéro) et redevient modifiable. Garde-fous :
     * seule une vente copy=true, rattachée à un parent et encore en cours (is_Process) peut être supprimée.
     */
    @Override
    public JSONObject supprimerCopieVente(String venteId) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement tp = getEm().find(TPreenregistrement.class, venteId);
            if (tp == null || !Boolean.TRUE.equals(tp.getCopy()) || tp.getLgPARENTID() == null
                    || !Constant.STATUT_IS_PROGRESS.equals(tp.getStrSTATUT())) {
                return json.put("success", false).put("msg",
                        "Cette vente n'est pas une copie de modification en cours");
            }
            kitTraceService.supprimerKitsEnCours(venteId);
            getItems(tp).forEach(detail -> getEm().remove(detail));
            getClientTiersPayents(venteId).forEach(lien -> getEm().remove(lien));
            findOptionalCmt(tp).ifPresent(cmt -> getEm().remove(cmt));
            TPreenregistrement original = getEm().find(TPreenregistrement.class, tp.getLgPARENTID());
            if (original != null) {
                original.setCompletionDate(null);
                getEm().merge(original);
            }
            getEm().remove(tp);
            /* plan du 08/11, point 18 : modification abandonnee, son motif ne compte pas */
            motifVenteService.abandonnerModification(tp.getLgPARENTID());
            return json.put("success", true).put("msg", "Copie de modification supprimée");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "supprimerCopieVente " + venteId, e);
            return json.put("success", false).put("msg", "L'opération a échoué");
        }
    }

    private void copyPreenregistrementTp(TPreenregistrement preenregistrement, String oldPreenregistrement, TUser o) {
        List<TPreenregistrementCompteClientTiersPayent> clientTiersPayents = getClientTiersPayents(
                oldPreenregistrement);
        clientTiersPayents.forEach((a) -> {
            TCompteClientTiersPayant oTCompteClientTiersPayant = a.getLgCOMPTECLIENTTIERSPAYANTID();
            TPreenregistrementCompteClientTiersPayent newCmp = new TPreenregistrementCompteClientTiersPayent();
            newCmp.setLgPREENREGISTREMENTCOMPTECLIENTPAYENTID(UUID.randomUUID().toString());
            newCmp.setLgPREENREGISTREMENTID(preenregistrement);
            newCmp.setIntPRICE(a.getIntPRICE());
            newCmp.setLgUSERID(o);
            newCmp.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
            newCmp.setDtCREATED(a.getDtCREATED());
            newCmp.setDtUPDATED(a.getDtUPDATED());
            newCmp.setLgCOMPTECLIENTTIERSPAYANTID(oTCompteClientTiersPayant);
            newCmp.setStrREFBON(a.getStrREFBON());
            newCmp.setDblQUOTACONSOVENTE(a.getDblQUOTACONSOVENTE());
            newCmp.setIntPERCENT(a.getIntPERCENT());
            newCmp.setIntPRICERESTE(a.getIntPRICERESTE());
            newCmp.setStrSTATUTFACTURE(a.getStrSTATUTFACTURE());
            newCmp.setStrLASTTRANSACTION(a.getStrLASTTRANSACTION());
            getEm().persist(newCmp);
            TCompteClient oTCompteClient = oTCompteClientTiersPayant.getLgCOMPTECLIENTID();
            if (oTCompteClient != null && oTCompteClientTiersPayant.getDblPLAFOND() != null
                    && oTCompteClientTiersPayant.getDblPLAFOND() != 0) {
                oTCompteClientTiersPayant
                        .setDblQUOTACONSOMENSUELLE((oTCompteClientTiersPayant.getDblQUOTACONSOMENSUELLE() != null
                                ? oTCompteClientTiersPayant.getDblQUOTACONSOMENSUELLE() : 0) + newCmp.getIntPRICE());
                oTCompteClientTiersPayant.setDtUPDATED(new Date());
                getEm().merge(oTCompteClientTiersPayant);
            }
            if (oTCompteClient != null && oTCompteClient.getDblPLAFOND() != null
                    && oTCompteClient.getDblPLAFOND() != 0) {
                oTCompteClient.setDblQUOTACONSOMENSUELLE((oTCompteClient.getDblQUOTACONSOMENSUELLE() != null
                        ? oTCompteClient.getDblQUOTACONSOMENSUELLE() : 0) + newCmp.getIntPRICE());
                oTCompteClient.setDtUPDATED(new Date());
                getEm().merge(oTCompteClient);
            }
        });

    }

    private void addDiffere(TPreenregistrement newP, TPreenregistrementCompteClient old) {
        TPreenregistrementCompteClient oTPreenregistrementCompteClient = new TPreenregistrementCompteClient(
                UUID.randomUUID().toString());
        oTPreenregistrementCompteClient.setDtCREATED(old.getDtCREATED());
        oTPreenregistrementCompteClient.setDtUPDATED(old.getDtUPDATED());
        oTPreenregistrementCompteClient.setLgCOMPTECLIENTID(old.getLgCOMPTECLIENTID());
        oTPreenregistrementCompteClient.setLgPREENREGISTREMENTID(newP);
        oTPreenregistrementCompteClient.setLgUSERID(newP.getLgUSERID());
        oTPreenregistrementCompteClient.setIntPRICE(old.getIntPRICE());
        oTPreenregistrementCompteClient.setIntPRICERESTE(old.getIntPRICERESTE());
        oTPreenregistrementCompteClient.setStrSTATUT(STATUT_IS_PROGRESS);
        getEm().persist(oTPreenregistrementCompteClient);
    }

    /** A29-3 : ligne de la vente portee par cette assurance, quel que soit le lien (actif ou ancien) qui la porte */
    private TPreenregistrementCompteClientTiersPayent ligneVenteParAssurance(String venteId, String tiersPayantId) {
        List<TPreenregistrementCompteClientTiersPayent> l = getEm().createQuery(
                "SELECT t FROM TPreenregistrementCompteClientTiersPayent t WHERE t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1"
                        + " AND t.lgCOMPTECLIENTTIERSPAYANTID.lgTIERSPAYANTID.lgTIERSPAYANTID = ?2",
                TPreenregistrementCompteClientTiersPayent.class).setParameter(1, venteId).setParameter(2, tiersPayantId)
                .setMaxResults(1).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    /** A29-3 : lien actif du client vers cette assurance (le plus recent s'il y en a plusieurs) */
    private TCompteClientTiersPayant lienActifClient(String clientId, String tiersPayantId) {
        List<TCompteClientTiersPayant> l = getEm().createQuery(
                "SELECT o FROM TCompteClientTiersPayant o WHERE o.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID = ?1"
                        + " AND o.lgTIERSPAYANTID.lgTIERSPAYANTID = ?2 AND o.strSTATUT = ?3 ORDER BY o.dtCREATED DESC",
                TCompteClientTiersPayant.class).setParameter(1, clientId).setParameter(2, tiersPayantId)
                .setParameter(3, Constant.STATUT_ENABLE).setMaxResults(1).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    /**
     * Plan du 17/12, point 6 : apres « Modifier info » du client pendant une modification de vente, seul le taux du
     * tiers payant principal suivait la fiche ; les complementaires gardaient l'ancien taux (30 / 70 corrige en 20 / 80
     * donnait 20 / 70, part client 10 %). Chaque autre ligne de la vente reprend le lien actif du client pour la meme
     * assurance et son taux, comme le principal.
     */
    private void alignerComplementaires(String venteId, String clientId,
            TPreenregistrementCompteClientTiersPayent principal) {
        for (TPreenregistrementCompteClientTiersPayent l : getTPreenregistrementCompteClientTiersPayent(venteId)) {
            TCompteClientTiersPayant lien = l.getLgCOMPTECLIENTTIERSPAYANTID();
            if (l == principal || lien == null || lien.getLgTIERSPAYANTID() == null) {
                continue;
            }
            TCompteClientTiersPayant actif = lienActifClient(clientId, lien.getLgTIERSPAYANTID().getLgTIERSPAYANTID());
            if (actif != null
                    && (actif != lien || !java.util.Objects.equals(actif.getIntPOURCENTAGE(), l.getIntPERCENT()))) {
                l.setLgCOMPTECLIENTTIERSPAYANTID(actif);
                l.setIntPERCENT(actif.getIntPOURCENTAGE());
                getEm().merge(l);
            }
        }
    }

    @Override
    public JSONObject modificationVentetierpayantprincipal(String venteId, ClotureVenteParams params)
            throws JSONException {
        try {
            TPreenregistrement tp = getEm().find(TPreenregistrement.class, venteId);
            /*
             * plan du 17/12, point 6 (decision du 18/12 : « Garder le refus ») : une vente facturee (ou un differe deja
             * regle) ne change plus d'organisme ni de taux, meme par l'appel direct ; meme motif que « Modifier ».
             */
            String refus = refusModification(tp);
            if (refus != null) {
                return new JSONObject().put("success", false).put("code", "REFUS_MODIFICATION").put("msg", refus);
            }
            String clientId = tp.getClient().getLgCLIENTID();
            /*
             * journal appaul du 29/11 (A29-3) : un client garde souvent un ancien lien desactive vers la meme assurance
             * (retiree puis remise ; 335 couples sur appaul) ; le premier lien trouve pouvait etre celui-la, la ligne
             * de la vente n'etait pas trouvee et la reponse « {success:false} » vidait le client a l'ecran (ayant droit
             * ensuite envoye sans identifiant : 405). La ligne de la vente est cherchee par l'assurance, et le nouveau
             * lien est le lien actif du client.
             */
            TPreenregistrementCompteClientTiersPayent clientTiersPayent = ligneVenteParAssurance(venteId,
                    params.getTypeVenteId());
            TCompteClientTiersPayant lienActif = lienActifClient(clientId, params.getAyantDroitId());
            if (clientTiersPayent != null && lienActif != null) {
                clientTiersPayent.setLgCOMPTECLIENTTIERSPAYANTID(lienActif);
                clientTiersPayent.setIntPERCENT(lienActif.getIntPOURCENTAGE());
                getEm().merge(clientTiersPayent);
                alignerComplementaires(venteId, clientId, clientTiersPayent);
            } else {
                LOG.log(Level.WARNING, "vente/tp {0} : ligne de la vente {1}, lien actif {2}", new Object[] { venteId,
                        clientTiersPayent != null ? "trouvee" : "absente", lienActif != null ? "trouve" : "absent" });
            }
            return salesStatsService.chargerClientLorsModificationVnete(venteId);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "vente/tp " + venteId, e);
            return new JSONObject().put("success", false).put("msg",
                    "L'assurance de la vente n'a pas pu être mise à jour : vérifiez-la avant de terminer la vente.");
        }
    }

    void afficheurProduit(String libelle, int qty, int prixUnitaire, int montantTotal) {
        if (afficheurActif()) {
            try {
                Afficheur afficheur = Afficheur.getInstance();
                afficheur.affichage(util.StringUtils.subStringData(libelle.toUpperCase(), 0, 20));
                afficheur.affichage(
                        util.StringUtils.subStringData(qty + "*" + DateConverter.amountFormat(prixUnitaire, '.') + " = "
                                + DateConverter.amountFormat(montantTotal, '.'), 0, 20),
                        "begin");
            } catch (Exception e) {
            }
        }

    }

    private void afficheurMontantAPayer(int montantTotal, String libelle) {
        if (afficheurActif()) {
            try {
                Afficheur afficheur = Afficheur.getInstance();
                afficheur.affichage(util.StringUtils.subStringData(libelle, 0, 20));
                afficheur.affichage(
                        util.StringUtils.subStringData(DateConverter.amountFormat(montantTotal, '.'), 0, 20), "begin");
            } catch (Exception e) {
                LOG.log(Level.SEVERE, null, e);
            }
        }

    }

    private boolean afficheurActif() {

        try {
            TParameters tp = getEm().find(TParameters.class, "KEY_ACTIVATE_DISPLAYER");
            return (tp != null && tp.getStrVALUE().trim().equals("1"));
        } catch (Exception e) {
            return false;
        }

    }

    private Medecin findMedecin(String medecinId) {
        if (StringUtils.isEmpty(medecinId)) {
            return null;
        }
        try {
            return getEm().find(Medecin.class, medecinId);
        } catch (Exception e) {
            return null;
        }
    }

    @Override
    public JSONObject updateMedecin(String idVente, MedecinDTO medecinDTO) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement p = findOneById(idVente);
            Medecin m = medecinService.save(medecinDTO);
            p.setMedecin(m);
            getEm().merge(p);
            return json.put("success", true).put("clientExist", p.getClient() != null).put("medecinId", m.getId());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return json.put("success", false);
        }
    }

    @Override
    public JSONObject updateMedecin(String idVente, String medecinId) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement p = findOneById(idVente);
            Medecin m = getEm().find(Medecin.class, medecinId);
            p.setMedecin(m);
            getEm().merge(p);
            return json.put("success", true).put("clientExist", p.getClient() != null).put("medecinId", m.getId());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return json.put("success", false);
        }
    }

    @Override
    public boolean checkParameterByKey(String key) {
        try {
            TParameters parameters = getEm().find(TParameters.class, key);
            return (Integer.parseInt(parameters.getStrVALUE().trim()) == 1);
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public JSONObject updateClientOrTierpayant(SalesParams salesParams) throws JSONException {
        try {
            /* plan du 19/11, point 7 : rien de change -> rien n'est ecrit (ni copie, ni annulation, ni notification) */
            if (infosClientSansChangement(salesParams)) {
                return refusSansChangement(new JSONObject()).put("msg",
                        "Aucun changement détecté : la vente n'a pas été modifiée.");
            }
            if (!checkResumeCaisse(salesParams.getUserId()).isPresent()) {
                return new JSONObject().put("success", false).put("msg",
                        "Désolé votre caisse est fermée. Veuillez l'ouvrir avant de proceder à l'annulation");

            }
            int taux = getTPreenregistrementCompteClientTiersPayent(salesParams.getVenteId()).stream()
                    .map(TPreenregistrementCompteClientTiersPayent::getIntPERCENT).reduce(0, Integer::sum);
            int newTaux = salesParams.getTierspayants().stream().map(TiersPayantParams::getTaux).reduce(0,
                    Integer::sum);
            if (taux != newTaux) {
                return new JSONObject().put("success", false).put("msg",
                        "Les taux sont différents:  Ancien taux : " + taux + " Nouveau taux: " + newTaux);

            }

            /*
             * Audit N5 (reproduit le 25/10) : sur une vente deja facturee, la ligne « charged » etait supprimee et
             * remplacee par une ligne « unpaid », facturable une seconde fois. La vente facturee est refusee.
             */
            List<TPreenregistrementCompteClientTiersPayent> lignesAvant = getTPreenregistrementCompteClientTiersPayent(
                    salesParams.getVenteId());
            TPreenregistrement venteAvant = getEm().find(TPreenregistrement.class, salesParams.getVenteId());
            // vente sous caution : sa ligne est « paid » des la vente (updateCaution), ce n'est pas une facturation
            boolean sousCaution = venteAvant != null && venteAvant.getCaution() != null;
            if (!sousCaution && lignesAvant.stream()
                    .anyMatch(l -> !DateConverter.STATUT_FACTURE_UNPAID.equals(l.getStrSTATUTFACTURE()))) {
                return new JSONObject().put("success", false).put("msg",
                        "Cette vente a déjà été facturée à l'organisme : son client ou ses tiers payants ne se modifient plus.");
            }
            /* parts AVANT la modification (les lignes sont modifiees sur place : on garde lien et montant) */
            List<Object[]> partsAvant = lignesAvant.stream()
                    .map(l -> new Object[] { l.getLgCOMPTECLIENTTIERSPAYANTID(), valeur(l.getIntPRICE()) })
                    .collect(Collectors.toList());
            TPreenregistrement tp = updateVenteInfosClientOrtierspayant(salesParams);
            /*
             * Audit CA-09 (reproduit le 25/10) : la part restait dans l'encours de l'ancien organisme et n'entrait pas
             * dans celui du nouveau. Elle sort de l'ancien et entre dans le nouveau (encours, ou solde du carnet depot
             * ou de l'organisme exclu).
             */
            partsAvant.stream().filter(p -> !partSurCaution(tp, (TCompteClientTiersPayant) p[0]))
                    .forEach(p -> deplacerPart((TCompteClientTiersPayant) p[0], -((Integer) p[1])));
            getTPreenregistrementCompteClientTiersPayent(tp.getLgPREENREGISTREMENTID()).stream()
                    .filter(l -> !partSurCaution(tp, l.getLgCOMPTECLIENTTIERSPAYANTID()))
                    .forEach(l -> deplacerPart(l.getLgCOMPTECLIENTTIERSPAYANTID(), valeur(l.getIntPRICE())));
            return new JSONObject().put("success", true).put("msg", "Opération effectuée avec succèss").put("refId",
                    tp.getLgPREENREGISTREMENTID());

        } catch (Exception e) {
            LOG.log(Level.SEVERE, "modification des informations client / tiers payant d'une vente", e);
            // L'echec etait annonce a l'utilisateur mais les ecritures deja faites restaient
            // acquises : la vente gardait une modification partielle - un tiers payant remplace
            // avec un taux a zero, par exemple - alors que l'ecran affichait « l'opération a
            // échoué ». La transaction est donc annulee : la vente reste telle qu'elle etait.
            sessionContext.setRollbackOnly();
            return new JSONObject().put("success", false).put("msg", "l'opération a échoué");
        }
    }

    /**
     * Plan du 19/11, point 7 : la demande de « Modifier infos client » reprend-elle exactement la vente (client, ayant
     * droit, lignes de tiers payant) ? En cas d'erreur de lecture : non (la modification suit son cours habituel).
     */
    boolean infosClientSansChangement(SalesParams salesParams) {
        try {
            TPreenregistrement vente = getEm().find(TPreenregistrement.class, salesParams.getVenteId());
            if (vente == null) {
                return false;
            }
            List<InfosClientSansChangement.Ligne> avant = getTPreenregistrementCompteClientTiersPayent(
                    vente.getLgPREENREGISTREMENTID()).stream().map(l -> {
                        TCompteClientTiersPayant c = l.getLgCOMPTECLIENTTIERSPAYANTID();
                        return new InfosClientSansChangement.Ligne(l.getLgPREENREGISTREMENTCOMPTECLIENTPAYENTID(),
                                c == null ? null : c.getLgCOMPTECLIENTTIERSPAYANTID(), l.getStrREFBON(),
                                valeur(l.getIntPERCENT()),
                                c != null && c.getIntPRIORITY() != null && c.getIntPRIORITY() == 1);
                    }).collect(Collectors.toList());
            List<InfosClientSansChangement.Ligne> demande = salesParams.getTierspayants() == null ? null
                    : salesParams
                            .getTierspayants().stream().map(t -> new InfosClientSansChangement.Ligne(t.getItemId(),
                                    t.getCompteTp(), t.getNumBon(), t.getTaux(), t.isPrincipal()))
                            .collect(Collectors.toList());
            return InfosClientSansChangement.sansChangement(
                    vente.getClient() == null ? null : vente.getClient().getLgCLIENTID(),
                    vente.getAyantDroit() == null ? null : vente.getAyantDroit().getLgAYANTSDROITSID(), avant,
                    salesParams.getClientId(), salesParams.getAyantDroitId(), demande);
        } catch (Exception e) {
            LOG.log(Level.FINE, "infosClientSansChangement", e);
            return false;
        }
    }

    @Override
    public JSONObject findVenteForUpdationg(String venteId) throws JSONException {
        try {
            TPreenregistrement tp = findOneById(venteId);
            MvtTransaction m = getTransaction(venteId).get();
            TRemise remise = tp.getRemise();
            VenteRequest request = VenteRequest.builder().lgPREENREGISTREMENTID(venteId)
                    .ayantDroit(new AyantDroitDTO(tp.getAyantDroit())).client(new ClientDTO(tp.getClient()))
                    .dtUPDATED(tp.getDtUPDATED()).intCUSTPART(tp.getIntCUSTPART()).intPRICE(tp.getIntPRICE())
                    .intPRICEREMISE(tp.getIntPRICEREMISE()).strREF(tp.getStrREF()).strREFBON(tp.getStrREFBON())
                    .lgREMISEID((remise != null) ? remise.getLgREMISEID() : null)
                    .lgTYPEVENTEID(tp.getLgTYPEVENTEID().getLgTYPEVENTEID())
                    .strTYPEVENTE(tp.getLgTYPEVENTEID().getStrNAME()).montantPaye(m.getMontantPaye())
                    .montantRegle(m.getMontantRegle()).montantRestant(m.getMontantRestant())
                    .montantCredit(m.getMontantCredit())
                    .tierspayants(getTPreenregistrementCompteClientTiersPayent(venteId).stream()
                            .map(TiersPayantParams::new).collect(Collectors.toList()))
                    .build();
            return new JSONObject().put("data", new JSONObject(request)).put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject().put("data", new JSONObject()).put("success", false);
        }
    }

    private TPreenregistrement updateVenteInfosClientOrtierspayant(SalesParams salesParams) throws Exception {
        TPreenregistrement tp = getEm().find(TPreenregistrement.class, salesParams.getVenteId());

        VenteModification venteModification;
        if (tp.getLgTYPEVENTEID().getLgTYPEVENTEID().equals(VENTE_AVEC_CARNET)) {
            venteModification = updateCompteClientVenteCarner(tp, salesParams);
            updateVenteCarnet(salesParams, tp);

        } else {
            venteModification = clonePreenregistrementTp(tp, salesParams, STATUT_IS_CLOSED);
            updateVente(venteModification, salesParams, tp);
            venteModification.setFinalClient(NumberUtils.formatIntToString(tp.getIntCUSTPART()));
        }
        clientService.updateTiersPayantPriority(tp.getClient(), salesParams.getTierspayants());
        Map<String, Object> donneesMap = new HashMap<>();
        if (!venteModification.isEmpty()) {
            donneesMap.put(NotificationUtils.ITEMS.getId(), new JSONArray().put(new JSONObject(venteModification)));
        }

        donneesMap.put(NotificationUtils.ITEM_KEY.getId(), tp.getStrREF());
        donneesMap.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.MODIFICATION_VENTE.getValue());
        donneesMap.put(NotificationUtils.USER.getId(),
                salesParams.getUserId().getStrFIRSTNAME() + " " + salesParams.getUserId().getStrLASTNAME());
        donneesMap.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
        donneesMap.put(NotificationUtils.MONTANT.getId(), NumberUtils.formatIntToString(tp.getIntPRICE()));
        createNotification("", TypeNotification.MODIFICATION_VENTE, salesParams.getUserId(), donneesMap,
                tp.getLgPREENREGISTREMENTID());
        // Point 6 : mouchard des ventes modifiées (informations client / tiers payant)
        venteModifieeService.enregistrerModificationInfos(salesParams.getUserId(), tp, venteModification);
        return tp;
    }

    public Optional<TPreenregistrementCompteClientTiersPayent> findOptionalCmtByNumBonAndVenteId(String numBon,
            String venteId) {
        try {
            TypedQuery<TPreenregistrementCompteClientTiersPayent> query = getEm().createQuery(
                    "SELECT o FROM TPreenregistrementCompteClientTiersPayent o WHERE o.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID =?1 AND o.strREFBON=?2",
                    TPreenregistrementCompteClientTiersPayent.class);
            query.setMaxResults(1);
            query.setParameter(1, venteId);
            query.setParameter(2, numBon);
            return Optional.ofNullable(query.getSingleResult());
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private TPreenregistrement updateVente(VenteModification venteModification, SalesParams salesParams,
            TPreenregistrement preen) {
        preen.setLgUSERID(salesParams.getUserId());
        TClient client = findClient(salesParams.getClientId(), getEm());
        TAyantDroit oldAyantDroit = preen.getAyantDroit();
        venteModification.setOldAyantDroit(buildAyantDroit(oldAyantDroit));
        preen.setClient(client);
        preen.setStrFIRSTNAMECUSTOMER(client.getStrFIRSTNAME());
        preen.setStrLASTNAMECUSTOMER(client.getStrLASTNAME());
        preen.setStrNUMEROSECURITESOCIAL(client.getStrNUMEROSECURITESOCIAL());
        preen.setStrPHONECUSTOME(telephoneVente(client));
        preen.setStrINFOSCLT("");
        findAyantDroit(salesParams.getAyantDroitId()).ifPresent(a -> {
            preen.setAyantDroit(a);
            preen.setStrFIRSTNAMECUSTOMER(a.getStrFIRSTNAME());
            preen.setStrLASTNAMECUSTOMER(a.getStrLASTNAME());
            preen.setStrNUMEROSECURITESOCIAL(a.getStrNUMEROSECURITESOCIAL());
            venteModification.setFinalAyantDroit(buildAyantDroit(a));
        });

        preen.setCompletionDate(new Date());
        getEm().merge(preen);
        return preen;
    }

    private String buildAyantDroit(TAyantDroit oldAyantDroit) {
        // Une vente peut n'avoir aucun ayant droit. Le mouchard des modifications appelait
        // pourtant cette methode sans controle : la modification entiere echouait alors sur une
        // vente sans ayant droit, pour une simple ligne de journal. Absence = chaine vide.
        if (oldAyantDroit == null) {
            return "";
        }
        return oldAyantDroit.getLgAYANTSDROITSID() + ";" + oldAyantDroit.getStrFIRSTNAME() + " "
                + oldAyantDroit.getStrLASTNAME() + ";" + oldAyantDroit.getStrNUMEROSECURITESOCIAL();
    }

    @Override
    public void annulerVenteAnterieur(TUser ooTUser, TPreenregistrement tp) {
        // ticket monnaie (lot 3, R5) : la vente remplacee rend son ticket intact (contre-passation du jour) ; un
        // ticket deja servi a ete refuse avant, par refusClotureCopie
        ticketMonnaieService.contrePasser(tp.getLgPREENREGISTREMENTID(), ooTUser);
        // lot 7 : les tickets utilises par la vente remplacee retrouvent leur montant
        ticketMonnaieService.recrediter(tp.getLgPREENREGISTREMENTID(), ooTUser);
        EntityManager emg = this.getEm();
        final boolean checked = tp.getChecked();
        Optional<TRecettes> oprectte = findRecette(tp.getLgPREENREGISTREMENTID());
        List<TPreenregistrementDetail> preenregistrementDetails = getItems(tp);
        String idVente = tp.getLgPREENREGISTREMENTID();
        TPreenregistrement clonedPreen = cloneVente(ooTUser, tp);
        LongAdder montantRestant = new LongAdder();
        // audit D5 : toutes les lignes de dette actives de la vente d'origine
        findCmtsActives(tp).forEach(cp -> {
            montantRestant.add(valeur(cp.getIntPRICERESTE()));
            cp.setIntPRICE(0);
            cp.setIntPRICERESTE(0);
            cp.setStrSTATUT(STATUT_DELETE);
            cp.setDtUPDATED(clonedPreen.getDtUPDATED());
            emg.merge(cp);
        });
        MvtTransaction copieMvtTransaction = getTransaction(idVente).orElse(null);
        if (tp.getStrTYPEVENTE().equals(VENTE_ASSURANCE)) {
            clonePreenregistrementTp(clonedPreen, idVente, ooTUser);
            findByVenteId(idVente).ifPresent(venteExclus -> {
                venteExclus.setStatus(Statut.DELETE);
                cloneVenteExclus(venteExclus, clonedPreen, copieMvtTransaction);
                this.getEm().merge(venteExclus);
            });
        }
        if (Objects.nonNull(copieMvtTransaction)) {
            cloneMvtTransaction(ooTUser, copieMvtTransaction, clonedPreen, tp);
        }
        // getTransaction(idVente).ifPresent(tr -> cloneMvtTransaction(ooTUser, tr, clonedPreen, tp));
        copyVenteReglement(this.venteReglementService.getByVenteId(idVente), clonedPreen);

        oprectte.ifPresent(re -> copyRecette(clonedPreen, re, ooTUser));

        getClientTiersPayents(tp.getLgPREENREGISTREMENTID()).forEach(action -> {
            action.setStrSTATUT(STATUT_DELETE);
            emg.merge(action);
            // Le solde du carnet depot est une valeur STOCKEE sur le tiers payant
            // (t_tiers_payant.account), tenue par increments a chaque operation, et non
            // recalculee a l'affichage. Marquer l'ecriture supprimee ne suffisait donc
            // pas : le montant de la vente annulee restait acquis au solde.
            //
            // Modifier une vente de 25 000 en 20 000 laissait ainsi 45 000 au lieu de
            // 20 000. L'annulation simple (annulerVente) faisait deja ce debit ; la
            // modification l'oubliait. Meme condition et meme montant qu'elle.
            TTiersPayant payantDuCompte = action.getLgCOMPTECLIENTTIERSPAYANTID().getLgTIERSPAYANTID();
            if (payantDuCompte.getToBeExclude() || payantDuCompte.getIsDepot()) {
                payantExclusService.updateTiersPayantAccount(payantDuCompte, (-1) * action.getIntPRICE());
            }
        });
        TEmplacement emplacement = ContexteVenteDepot.emplacementDeVente(tp, ooTUser);
        final Typemvtproduit typemvtproduit = checked ? findTypeMvtProduitById(ANNULATION_DE_VENTE)
                : findTypeMvtProduitById(TMVTP_ANNUL_VENTE_DEPOT_EXTENSION);
        preenregistrementDetails.forEach(e -> {
            TPreenregistrementDetail newItem = cloneDetailVente(ooTUser, e, clonedPreen);
            TFamille oFamille = e.getLgFAMILLEID();
            updateNbreVenteApresAnnulation(oFamille, ooTUser, newItem.getIntQUANTITY());
            TFamilleStock familleStock = findStock(oFamille.getLgFAMILLEID(), emplacement);
            int initStock = familleStock.getIntNUMBERAVAILABLE();
            mouvementProduitService.saveMvtProduit(newItem.getIntPRICEUNITAIR(), newItem, typemvtproduit, oFamille,
                    ooTUser, emplacement, newItem.getIntQUANTITY(), initStock, initStock - newItem.getIntQUANTITY(),
                    newItem.getValeurTva(), checked, e.getIntUG());

            updateReelStockApresAnnulation(familleStock, newItem.getIntQUANTITY());
            if (StringUtils.isNotEmpty(tp.getPkBrand())) {
                updateReelStockAnnulationDepot(oFamille, newItem.getIntQUANTITY(), tp.getPkBrand());

            }

        });
        String desc = "Modification de la vente " + tp.getStrREF() + " montant : " + tp.getIntPRICE() + " par "
                + ooTUser.getStrFIRSTNAME() + " " + ooTUser.getStrLASTNAME();
        logService.updateItem(ooTUser, tp.getStrREF(), desc, TypeLog.MODIFICATION_INFO_VENTE, tp,
                clonedPreen.getDtUPDATED());

    }

    public TPreenregistrement cloneVente(TUser ooTUser, TPreenregistrement tp) {
        TPreenregistrement newVente = new TPreenregistrement();
        newVente.setLgPREENREGISTREMENTID(UUID.randomUUID().toString());
        newVente.setLgUSERID(ooTUser);
        newVente.setIntPRICEREMISE((-1) * tp.getIntPRICEREMISE());
        newVente.setStrSTATUTVENTE(tp.getStrSTATUTVENTE());
        newVente.setIntACCOUNT((-1) * tp.getIntACCOUNT());
        newVente.setIntREMISEPARA((-1) * tp.getIntREMISEPARA());
        newVente.setIntPRICE((-1) * tp.getIntPRICE());
        newVente.setIntPRICEOTHER((-1) * tp.getIntPRICEOTHER());
        newVente.setIntCUSTPART((-1) * tp.getIntCUSTPART());
        newVente.setMontantTva((-1) * tp.getMontantTva());
        newVente.setDtCREATED(tp.getDtUPDATED());
        newVente.setDtUPDATED(tp.getDtUPDATED());
        newVente.setCompletionDate(newVente.getDtCREATED());
        newVente.setLgPARENTID(tp.getLgPREENREGISTREMENTID());
        newVente.setStrSTATUT(STATUT_IS_CLOSED);
        newVente.setLgUSERVENDEURID(tp.getLgUSERVENDEURID());
        newVente.setLgUSERCAISSIERID(tp.getLgUSERCAISSIERID());
        newVente.setBISAVOIR(tp.getBISAVOIR());
        newVente.setBISCANCEL(tp.getBISCANCEL());
        newVente.setLgNATUREVENTEID(tp.getLgNATUREVENTEID());
        newVente.setLgREMISEID(tp.getLgREMISEID());
        newVente.setStrREFTICKET(DateConverter.getShortId(10));
        newVente.setLgTYPEVENTEID(tp.getLgTYPEVENTEID());
        newVente.setStrTYPEVENTE(tp.getStrTYPEVENTE());
        newVente.setStrSTATUTVENTE(tp.getStrSTATUTVENTE());
        newVente.setStrFIRSTNAMECUSTOMER(tp.getStrFIRSTNAMECUSTOMER());
        newVente.setStrREFBON(tp.getStrREFBON());
        newVente.setStrPHONECUSTOME(tp.getStrPHONECUSTOME());
        newVente.setStrLASTNAMECUSTOMER(tp.getStrLASTNAMECUSTOMER());
        newVente.setStrNUMEROSECURITESOCIAL(tp.getStrNUMEROSECURITESOCIAL());
        newVente.setStrINFOSCLT(tp.getStrINFOSCLT());
        newVente.setIntSENDTOSUGGESTION(0);
        newVente.setPkBrand(tp.getPkBrand());
        /*
         * Defaut du 20/12 (point 1, soupconne par Codex, confirme par caisse/test-modif-vente-depot-2012.js) : la
         * contre-ecriture d'une vente jouee dans un depot portait l'officine (emplacement de vente NULL). Modifier une
         * vente du depot de 2 565 en 1 710 retirait 2 565 a l'officine et en ajoutait 4 275 au depot. Comme
         * l'annulation simple, la contre-ecriture garde le depot de la vente.
         */
        newVente.setEmplacementVente(tp.getEmplacementVente());
        // comme l'annulation simple : la contre-ecriture figure au releve de la caution, dont la somme = consommation
        newVente.setCaution(tp.getCaution());
        newVente.setClient(tp.getClient());
        newVente.setAyantDroit(tp.getAyantDroit());
        newVente.setLgREGLEMENTID(tp.getLgREGLEMENTID());
        newVente.setLgPREENGISTREMENTANNULEID(tp.getLgPREENREGISTREMENTID());
        newVente.setMedecin(tp.getMedecin());
        newVente.setStrREF(tp.getStrREF());
        tp.setBISCANCEL(true);
        tp.setDtANNULER(tp.getDtUPDATED());
        tp.setLgUSERID(ooTUser);
        newVente.setChecked(false);
        tp.setChecked(false);
        getEm().merge(tp);
        getEm().persist(newVente);
        return newVente;
    }

    public void clonePreenregistrementTp(TPreenregistrement preenregistrement, String oldPreenregistrement, TUser o) {
        List<TPreenregistrementCompteClientTiersPayent> clientTiersPayents = getClientTiersPayents(
                oldPreenregistrement);
        for (TPreenregistrementCompteClientTiersPayent a : clientTiersPayents) {
            TCompteClientTiersPayant compte = a.getLgCOMPTECLIENTTIERSPAYANTID();
            TPreenregistrementCompteClientTiersPayent newItem = new TPreenregistrementCompteClientTiersPayent();
            newItem.setLgPREENREGISTREMENTCOMPTECLIENTPAYENTID(UUID.randomUUID().toString());
            newItem.setLgPREENREGISTREMENTID(preenregistrement);
            newItem.setIntPRICE(a.getIntPRICE() * (-1));
            newItem.setLgUSERID(o);
            newItem.setStrSTATUT(STATUT_DELETE);
            newItem.setDtCREATED(a.getDtUPDATED());
            newItem.setDtUPDATED(a.getDtUPDATED());
            newItem.setLgCOMPTECLIENTTIERSPAYANTID(compte);
            newItem.setStrREFBON(a.getStrREFBON());
            newItem.setDblQUOTACONSOVENTE(a.getDblQUOTACONSOVENTE());
            newItem.setIntPERCENT(a.getIntPERCENT());
            newItem.setIntPRICERESTE(0);
            newItem.setStrSTATUTFACTURE(a.getStrSTATUTFACTURE());
            newItem.setStrLASTTRANSACTION(a.getStrLASTTRANSACTION());
            getEm().persist(newItem);
            Caution caution = preenregistrement.getCaution();
            if (Objects.nonNull(caution)) {
                /*
                 * vente sous caution : sa part revient a la caution, la copie y prend la sienne a sa cloture (avant :
                 * l'ancienne part restait prise, la vente comptait deux fois)
                 */
                this.cautionTiersPayantService.updateCaution(caution, newItem.getIntPRICE());
            }
            if (!partSurCaution(preenregistrement, compte)) {
                // audit CR-02 (reproduit le 25/10) : la part de la vente d'origine etait AJOUTEE une seconde fois a
                // l'encours (1 692 pour une part de 564) ; elle en sort, la copie y apporte la sienne a sa cloture
                EncoursTiersPayant.retirer(getEm(), compte, valeur(a.getIntPRICE()));
            }

        }

    }

    private MvtTransaction cloneMvtTransaction(TUser ooTUser, MvtTransaction cashTransaction, TPreenregistrement newP,
            TPreenregistrement old) {
        cashTransaction.setChecked(Boolean.FALSE);
        getEm().merge(cashTransaction);
        return addTransactionCopy(ooTUser, old.getLgUSERCAISSIERID(), cashTransaction, newP,
                cashTransaction.getCreatedAt(), cashTransaction.getMvtDate());

    }

    private Optional<TPreenregistrementCompteClientTiersPayent> checkChargedCompteClientPreenregistrement(
            String idVente) {

        try {
            /* vente non facturee : cas normal, il etait ecrit comme une erreur grave (capitale, 51 fois en 4 jours) */
            return getEm().createQuery(
                    "SELECT p FROM TPreenregistrementCompteClientTiersPayent p WHERE p.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID=?1 AND p.strSTATUTFACTURE <> 'unpaid'",
                    TPreenregistrementCompteClientTiersPayent.class).setParameter(1, idVente).setMaxResults(1)
                    .getResultList().stream().findFirst();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return Optional.empty();

        }
    }

    private boolean canCancelCompteClientPreenregistrement(TPreenregistrement canceledVente) {
        Collection<TPreenregistrementCompteClientTiersPayent> clientTiersPayents = canceledVente
                .getTPreenregistrementCompteClientTiersPayentCollection();
        if (CollectionUtils.isNotEmpty(clientTiersPayents)) {

            return clientTiersPayents.stream().allMatch(e -> e.getStrSTATUTFACTURE().equals(Constant.STATUT_UNPAID))
                    || Objects.nonNull(canceledVente.getCaution());

        }
        return true;

    }

    private Optional<TCompteClientTiersPayant> findOneCompteClientTiersPayantById(String id) {
        try {
            TCompteClientTiersPayant q = getEm().find(TCompteClientTiersPayant.class, id);
            if (q != null) {
                return Optional.of(q);
            }
            return Optional.empty();
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private Optional<TCompteClientTiersPayant> findCompteClientTiersPayantByClientIdAndTiersPayantId(String clientId,
            String tierspayantId) {
        try {
            TypedQuery<TCompteClientTiersPayant> q = getEm().createQuery(
                    "SELECT t FROM TCompteClientTiersPayant t WHERE t.lgCOMPTECLIENTID.lgCLIENTID.lgCLIENTID = ?1 AND t.lgTIERSPAYANTID.lgTIERSPAYANTID = ?2",
                    TCompteClientTiersPayant.class).setParameter(1, clientId).setParameter(2, tierspayantId);
            q.setMaxResults(1);
            TCompteClientTiersPayant p = q.getSingleResult();
            if (p != null) {
                return Optional.of(p);
            }
            return Optional.empty();
        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private Optional<TPreenregistrementCompteClientTiersPayent> getTPreenregistrementCompteClientTiersPayent(String id,
            String cpId) {
        try {
            TypedQuery<TPreenregistrementCompteClientTiersPayent> q = getEm().createQuery(
                    "SELECT t FROM TPreenregistrementCompteClientTiersPayent t WHERE t.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID = ?1 AND t.lgCOMPTECLIENTTIERSPAYANTID.lgCOMPTECLIENTTIERSPAYANTID = ?2",
                    TPreenregistrementCompteClientTiersPayent.class).setParameter(1, id).setParameter(2, cpId);
            q.setMaxResults(1);
            return Optional.ofNullable(q.getSingleResult());

        } catch (Exception e) {
            return Optional.empty();
        }
    }

    private TPreenregistrementCompteClientTiersPayent createNewPreenregistrementCompteClientTiersPayant(
            VenteModification venteModification, TCompteClientTiersPayant payant, JSONObject json,
            TPreenregistrement old, TUser user, String statut, String numBon) throws Exception {
        TPreenregistrementCompteClientTiersPayent newItem = new TPreenregistrementCompteClientTiersPayent();
        newItem.setLgPREENREGISTREMENTCOMPTECLIENTPAYENTID(UUID.randomUUID().toString());
        newItem.setLgPREENREGISTREMENTID(old);
        newItem.setIntPRICE(json.getInt("montanttp"));
        newItem.setLgUSERID(user);
        newItem.setStrSTATUT(statut);
        newItem.setDtCREATED(old.getDtCREATED());
        newItem.setDtUPDATED(old.getDtUPDATED());
        newItem.setLgCOMPTECLIENTTIERSPAYANTID(payant);
        newItem.setStrREFBON(numBon);
        newItem.setDblQUOTACONSOVENTE(0.0);
        newItem.setIntPERCENT(json.getInt("taux"));
        /*
         * Retour de recette CA-09 (28/10) : le reste du bon etait recopie de lui-meme, donc vide. Ce bon sortait de
         * l'encours de l'ecran « Tiers-payants » (somme des restes) et du reglement. Un bon neuf reste du en entier.
         */
        newItem.setIntPRICERESTE(newItem.getIntPRICE());
        newItem.setStrSTATUTFACTURE("unpaid");
        getEm().persist(newItem);
        TCompteClient oCompteClient = payant.getLgCOMPTECLIENTID();
        if (oCompteClient != null && payant.getDblPLAFOND() != null && payant.getDblPLAFOND() != 0) {
            payant.setDblQUOTACONSOMENSUELLE(
                    (payant.getDblQUOTACONSOMENSUELLE() != null ? payant.getDblQUOTACONSOMENSUELLE() : 0)
                            + newItem.getIntPRICE());
            payant.setDtUPDATED(old.getDtUPDATED());
            getEm().merge(payant);
        }
        if (oCompteClient != null && oCompteClient.getDblPLAFOND() != null && oCompteClient.getDblPLAFOND() != 0) {
            oCompteClient.setDblQUOTACONSOMENSUELLE(
                    (oCompteClient.getDblQUOTACONSOMENSUELLE() != null ? oCompteClient.getDblQUOTACONSOMENSUELLE() : 0)
                            + newItem.getIntPRICE());
            oCompteClient.setDtUPDATED(new Date());
            getEm().merge(oCompteClient);
        }
        venteModification.getFinalTiersPayant().add(buildTpData(newItem));
        return newItem;
    }

    private static final DateTimeFormatter JOUR_COMPTEUR = DateTimeFormatter.ofPattern("yyyyMMdd");
    private static final DateTimeFormatter PREFIXE_NUMERO = DateTimeFormatter.ofPattern("yyMMdd");

    private static String numero(LocalDate date, int valeur) {
        return date.format(PREFIXE_NUMERO) + "_" + StringUtils.leftPad(String.valueOf(valeur), 5, '0');
    }

    /**
     * Compteur du jour d'un emplacement : celui des ventes, ou celui des proformas ({@code devis}). Il est relu sous
     * verrou jusqu'a la fin de la transaction, pour que deux caisses ne prennent jamais le meme numero.
     *
     * <p>
     * La ligne manquante est creee sans jamais en ecraser une autre (la cle est jour + emplacement + devis). Elle part
     * du plus grand numero deja donne ce jour sur cet emplacement : une ligne retiree ou perdue ne fait pas repartir la
     * suite a 1.
     */
    private Reference compteurDuJour(LocalDate date, TEmplacement emplacement, boolean devis) {
        Optional<Reference> o = lireCompteur(date, emplacement, devis);
        if (o.isPresent()) {
            return o.get();
        }
        String colonneDate = devis ? "p.dt_CREATED" : "p.dt_UPDATED";
        getEm().createNativeQuery("INSERT INTO reference (id, emplacement_id, devis, reference, reference_temp,"
                + " last_int_value, last_int_tmp_value) SELECT ?1, ?2, ?3, ?4, ?5,"
                + " COALESCE(MAX(CAST(SUBSTRING(p.str_REF, 8) AS SIGNED)), 0), 0 FROM t_preenregistrement p"
                + " JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID WHERE " + colonneDate + " >= ?6 AND " + colonneDate
                + " < ?7 AND p.str_REF LIKE ?8 AND p.str_STATUT = ?9 AND u.lg_EMPLACEMENT_ID = ?10"
                + " ON DUPLICATE KEY UPDATE id = id").setParameter(1, date.format(JOUR_COMPTEUR))
                .setParameter(2, emplacement.getLgEMPLACEMENTID()).setParameter(3, devis)
                .setParameter(4, numero(date, 0)).setParameter(5, numero(date, 0))
                .setParameter(6, java.sql.Timestamp.valueOf(date.atStartOfDay()))
                .setParameter(7, java.sql.Timestamp.valueOf(date.plusDays(1).atStartOfDay()))
                .setParameter(8, date.format(PREFIXE_NUMERO) + "\\_%")
                .setParameter(9, devis ? Constant.STATUT_IS_DEVIS : STATUT_IS_CLOSED)
                .setParameter(10, emplacement.getLgEMPLACEMENTID()).executeUpdate();
        return lireCompteur(date, emplacement, devis).orElseThrow(
                () -> new IllegalStateException("Compteur du jour introuvable : " + date.format(JOUR_COMPTEUR)));
    }

    private Optional<Reference> lireCompteur(LocalDate date, TEmplacement emplacement, boolean devis) {
        TypedQuery<Reference> query = this.getEm().createNamedQuery("Reference.lastReference", Reference.class);
        query.setParameter("id", date.format(JOUR_COMPTEUR));
        query.setParameter("emplacement", emplacement.getLgEMPLACEMENTID());
        query.setParameter("devis", devis);
        query.setLockMode(LockModeType.PESSIMISTIC_WRITE);
        // J28-7 : l'indication EclipseLink « refresh » etait ignoree par Hibernate (journalisee a chaque vente) ;
        // le verrou PESSIMISTIC_WRITE ci-dessus reste la garde du compteur.
        List<Reference> l = query.getResultList();
        return l.isEmpty() ? Optional.empty() : Optional.of(l.get(0));
    }

    /**
     * Emplacement dont la saisie prend son numero : celui de l'operateur, meme pour une vente sur un depot d'extension
     * (voir {@link ContexteVenteDepot#emplacementDeNumerotation}).
     */
    private TEmplacement emplacementDeNumerotation(SalesParams salesParams) {
        return salesParams.getUserId().getLgEMPLACEMENTID();
    }

    public Reference buildRefTmp(LocalDate dateEvt, TEmplacement emplacement) {
        Reference r = null;
        try {
            r = compteurDuJour(dateEvt, emplacement, false);
            r.setLastIntTmpValue(r.getLastIntTmpValue() + 1);
            r.setReferenceTemp(numero(dateEvt, r.getLastIntTmpValue()));
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return r;
    }

    public Reference buildRef(LocalDate oDate, TEmplacement emplacement) {
        Reference r = compteurDuJour(oDate, emplacement, false);
        r.setLastIntValue(r.getLastIntValue() + 1);
        r.setReference(numero(oDate, r.getLastIntValue()));
        return r;
    }

    public Reference buildRefDevis(LocalDate oDate, TEmplacement emplacement) {
        Reference r = null;
        try {
            r = compteurDuJour(oDate, emplacement, true);
            r.setLastIntValue(r.getLastIntValue() + 1);
            r.setReference(numero(oDate, r.getLastIntValue()));
            r.setLastIntTmpValue(r.getLastIntValue());
            r.setReferenceTemp(r.getReference());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return r;
    }

    private MontantAPaye sumVenteSansRemise(List<TPreenregistrementDetail> list) {
        int montant = 0;
        int montantMarge = 0;
        int montantTva = 0;
        int montantAccount = 0;
        int montantNetUg = 0;
        int montantTtcUg = 0;
        int margeUg = 0;
        int montantCMU = 0;
        for (TPreenregistrementDetail x : list) {
            montant += x.getIntPRICE();

            TFamille famille = x.getLgFAMILLEID();
            if (famille.getBoolACCOUNT()) {
                int marge = ((x.getIntPRICE() - x.getMontantTva()) - (x.getIntQUANTITY() * famille.getIntPAF()));
                montantAccount += x.getIntPRICE();
                montantTva += x.getMontantTva();
                montantMarge += marge;

            }
        }
        return new MontantAPaye(montant, montant, 0, 0, montantMarge, montantTva).montantAccount(montantAccount)
                .margeUg(margeUg).montantNetUg(montantNetUg).montantTtcUg(montantTtcUg).cmuAmount(montantCMU);

    }

    private JSONObject shownetpayVnoCheckUg(SalesParams params) throws JSONException {
        JSONObject json = new JSONObject();
        EntityManager emg = this.getEm();
        try {
            MontantAPaye montantAPaye;
            TPreenregistrement p = emg.find(TPreenregistrement.class, params.getVenteId());
            if (p.getRemise() == null) {
                montantAPaye = sumVenteSansRemise(getItems(p), p);
                p.setIntPRICE(montantAPaye.getMontant());
                p.setIntACCOUNT(montantAPaye.getMontantAccount());
                p.setIntPRICEOTHER(montantAPaye.getMontant());
                p.setIntPRICEREMISE(0);
                p.setIntREMISEPARA(0);
                json.put("success", true).put("msg", "Opération effectuée avec success");
                json.put("data", new JSONObject(montantAPaye));

            } else {
                TRemise remise = p.getRemise();
                montantAPaye = getRemiseVnoCheckUg(p, remise);
                json.put("success", true).put("msg", "Opération effectuée avec success");
                json.put("data", new JSONObject(montantAPaye));

            }
            emg.merge(p);
            afficheurMontantAPayer(montantAPaye.getMontantNet(), "NET A PAYER: ");
        } catch (Exception e) {

            json.put("success", false).put("msg", "Erreur::: L'Opération n'a pas aboutie");
        }
        return json;
    }

    private MontantAPaye getRemiseVnoCheckUg(TPreenregistrement oPreenregistrement, TRemise oTRemise) {
        int intTOTALREMISE;
        Integer intREMISEPARA = 0;
        Integer montantNet = 0;
        LongAdder totalRemise = new LongAdder();
        LongAdder totalRemisePara = new LongAdder();
        LongAdder totalAmount = new LongAdder();
        LongAdder marge = new LongAdder();
        LongAdder montantTva = new LongAdder();
        LongAdder montantAccount = new LongAdder();
        LongAdder montantTtcUg = new LongAdder();
        LongAdder margeUg = new LongAdder();
        LongAdder tvaUg = new LongAdder();
        TEmplacement emplacement = ContexteVenteDepot.emplacementDeVente(oPreenregistrement);
        boolean isVno = oPreenregistrement.getStrTYPEVENTE().equals(DateConverter.VENTE_COMPTANT);
        List<TPreenregistrementDetail> lstTPreenregistrementDetail = getItems(oPreenregistrement);
        lstTPreenregistrementDetail.forEach(x -> {
            totalAmount.add(x.getIntPRICE());
            montantTva.add(x.getMontantTva());
            TFamille famille = x.getLgFAMILLEID();
            Integer remise = 0;
            // audit 05 PR-01 : pas de remise client sur une ligne en promotion
            if (x.getPromotionProduitId() == null && !StringUtils.isEmpty(famille.getStrCODEREMISE())
                    && !famille.getStrCODEREMISE().equals("2") && !famille.getStrCODEREMISE().equals("3")) {
                TGrilleRemise oGrilleRemise = remiseService.getGrilleRemiseRemiseFromWorkflow(
                        x.getLgPREENREGISTREMENTID(), famille, oTRemise.getLgREMISEID());
                if (oGrilleRemise != null) {
                    remise = (int) ((x.getIntPRICE() * oGrilleRemise.getDblTAUX()) / 100);
                    if (!x.getBoolACCOUNT()) {
                        totalRemisePara.add(remise);
                    }
                    totalRemise.add(remise);
                    x.setLgGRILLEREMISEID(oGrilleRemise.getLgGRILLEREMISEID());
                }

            }
            x.setIntPRICEREMISE(remise);
            getEm().merge(x);
            if (x.getLgFAMILLEID().getBoolACCOUNT()) {
                int magre0 = (x.getIntPRICE() - remise - x.getMontantTva())
                        - (x.getIntQUANTITY() * famille.getIntPAF());
                marge.add(magre0);
                montantAccount.add(x.getIntPRICE());
                // audit VC-05 (reproduit le 25/10) : la TVA de la ligne, deja ajoutee plus haut, l'etait une seconde
                // fois pour les produits comptes (TVA de la vente 998 pour 499 sur les lignes)
                if (isVno) {
                    int margeUg0 = ((x.getIntPRICE() - x.getMontantTva()) - (x.getIntQUANTITY() * famille.getIntPAF()));

                    TFamilleStock stock = this.findStock(famille.getLgFAMILLEID(), emplacement);
                    if (stock != null && stock.getIntUG() != null && stock.getIntUG() > 0) {
                        int qtyUg = qtyUg(stock.getIntUG(), x.getIntQUANTITYSERVED());
                        int montant0 = qtyUg * x.getIntPRICEUNITAIR();
                        montantTtcUg.add(qtyUg * x.getIntPRICEUNITAIR());
                        margeUg.add(margeUg(qtyUg, x.getIntQUANTITY(), margeUg0));
                        if (x.getValeurTva() > 0) {
                            Double hortTaxe = montant0 / (1 + (Double.valueOf(x.getValeurTva()) / 100));
                            int montantTvaUg = montant0 - hortTaxe.intValue();
                            x.setMontantTvaUg(montantTvaUg);
                            tvaUg.add(montantTvaUg);
                        }
                    }
                }
            }
        });
        int montantTotal = totalAmount.intValue();
        intTOTALREMISE = totalRemise.intValue();
        int tva = montantTva.intValue();
        montantNet = montantTotal - intTOTALREMISE;
        /*
         * Audit VC-07 (reproduit le 25/10) : la remise enregistree (327) n'etait pas celle affichee (325), alors que le
         * net encaisse est arrondi a 5 F : prix - remise enregistree (2 943) differait du net paye (2 945). La remise
         * enregistree et affichee est celle qui donne exactement le net arrondi.
         */
        int netArrondi = DateConverter.arrondiModuloOfNumber(montantNet, 5);
        intTOTALREMISE = intTOTALREMISE > 0 ? Math.max(0, montantTotal - netArrondi) : 0;
        oPreenregistrement.setIntPRICE(montantTotal);
        oPreenregistrement.setIntACCOUNT(montantAccount.intValue());
        oPreenregistrement.setIntPRICEREMISE(intTOTALREMISE);
        oPreenregistrement.setIntREMISEPARA(intREMISEPARA);
        oPreenregistrement.setMontantTva(tva);
        if (intTOTALREMISE > 0 && oTRemise == null) {
            oPreenregistrement.setRemise(oTRemise);
        }
        return new MontantAPaye(netArrondi, montantTotal, 0, intTOTALREMISE, marge.intValue(), tva)
                .margeUg(margeUg.intValue()).montantTtcUg(montantTtcUg.intValue()).montantTvaUg(tvaUg.intValue())
                .montantNetUg(montantTtcUg.intValue());
    }

    private MontantAPaye sumVenteSansRemise(List<TPreenregistrementDetail> list, TPreenregistrement p) {
        int montant = 0;
        int montantMarge = 0;
        int montantTva = 0;
        int montantAccount = 0;
        int montantNetUg = 0;
        int montantTtcUg = 0;
        int margeUg = 0;
        int tvaug = 0;
        TEmplacement emplacement = ContexteVenteDepot.emplacementDeVente(p);
        boolean isVno = p.getStrTYPEVENTE().equals(DateConverter.VENTE_COMPTANT);
        for (TPreenregistrementDetail x : list) {
            montant += x.getIntPRICE();
            TFamille famille = x.getLgFAMILLEID();
            if (famille.getBoolACCOUNT()) {
                int marge = ((x.getIntPRICE() - x.getMontantTva()) - (x.getIntQUANTITY() * famille.getIntPAF()));
                montantAccount += x.getIntPRICE();
                montantTva += x.getMontantTva();
                montantMarge += marge;
                if (isVno) {
                    TFamilleStock stock = this.findStock(famille.getLgFAMILLEID(), emplacement);
                    if (stock != null && stock.getIntUG() != null && stock.getIntUG() > 0) {
                        int qtyUg = qtyUg(stock.getIntUG(), x.getIntQUANTITYSERVED());
                        int montant2 = qtyUg * x.getIntPRICEUNITAIR();
                        montantTtcUg += montant2;
                        montantNetUg = montantTtcUg;
                        margeUg += margeUg(qtyUg, x.getIntQUANTITY(), marge);
                        if (x.getValeurTva() > 0) {
                            Double HT = montant2 / (1 + (Double.valueOf(x.getValeurTva()) / 100));
                            int montantTvaUg2 = montant2 - HT.intValue();
                            x.setMontantTvaUg(montantTvaUg2);
                            tvaug += montantTvaUg2;
                        }

                    }
                }
            }
        }
        return new MontantAPaye(montant, montant, 0, 0, montantMarge, montantTva).montantTvaUg(tvaug)
                .montantAccount(montantAccount).margeUg(margeUg).montantNetUg(montantNetUg).montantTtcUg(montantTtcUg);
    }

    /**
     * Demande du 28/10 (point 8) : numero de bon genere, AAMMJJ suivi d'un compteur sur 4 chiffres, le premier qui
     * n'est pas deja utilise par ce tiers payant sur une vente cloturee (meme regle que le controle de la cloture).
     * Chiffres seulement : une douchette ne peut pas les deformer.
     */
    @Override
    public String genererNumeroBon(String tiersPayantId) {
        if (StringUtils.isBlank(tiersPayantId)) {
            return null;
        }
        String jour = java.time.LocalDate.now().format(java.time.format.DateTimeFormatter.ofPattern("yyMMdd"));
        List<String> pris = getEm().createQuery(
                "SELECT o.strREFBON FROM TPreenregistrementCompteClientTiersPayent o WHERE o.strREFBON LIKE ?1 AND o.lgCOMPTECLIENTTIERSPAYANTID.lgTIERSPAYANTID.lgTIERSPAYANTID = ?2",
                String.class).setParameter(1, jour + "%").setParameter(2, tiersPayantId).getResultList();
        int suivant = 1;
        for (String n : pris) {
            if (n != null && n.length() == jour.length() + 4 && n.substring(jour.length()).matches("\\d{4}")) {
                suivant = Math.max(suivant, Integer.parseInt(n.substring(jour.length())) + 1);
            }
        }
        for (; suivant <= 9999; suivant++) {
            String numero = jour + StringUtils.leftPad(String.valueOf(suivant), 4, '0');
            if (!boonDejaUtilise(numero, tiersPayantId)) {
                return numero;
            }
        }
        return null;
    }

    @Override
    public JSONObject closePreventeVente(TUser ooTUser, String id) {
        /*
         * Audit VC-02 (reproduit le 25/10) : « Terminer la prevente » ecrivait is_Process sans lire le statut ; sur une
         * vente deja encaissee par un autre poste, la vente sortait de la caisse du jour. Une vente terminee (cloturee,
         * annulee, supprimee) est refusee ; la vente est verrouillee pour que l'encaissement simultane attende.
         */
        TPreenregistrement p = StringUtils.isBlank(id) ? null
                : getEm().find(TPreenregistrement.class, id, javax.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (p == null) {
            return new JSONObject().put("success", false).put("msg",
                    "Cette prévente n'existe plus : actualisez l'écran de vente.");
        }
        if (!venteEnCours(p)) {
            return new JSONObject().put("success", false).put("msg",
                    messageVenteNonModifiable(p.getStrREF(), p.getDtUPDATED(), p.getStrSTATUT()));
        }
        p.setStrSTATUT(Constant.STATUT_IS_PROGRESS);
        p.setLgUSERID(ooTUser);
        p.setCompletionDate(new Date());
        getEm().merge(p);
        /* demande du 28/10 (point 4) : le numero est rendu pour la proposition d'impression du ticket */
        return new JSONObject().put("success", true).put("ref", p.getStrREF());
    }

    /**
     * Retours du 10/10 : la vente n'est pas journalisee ; elle garde le poste et l'adresse d'ou elle a ete encaissee
     * (detail et filtre de « Ventes terminees »). Le poste de saisie est pose a la creation.
     */
    private void marquerPoste(TPreenregistrement tp) {
        tp.marquerPosteEncaissement();
        getEm().merge(tp);
    }

    private TPreenregistrement copyDevis(TPreenregistrement tp) {
        TPreenregistrement newTp = new TPreenregistrement();
        newTp.setLgPREENREGISTREMENTID(UUID.randomUUID().toString());
        newTp.setLgUSERID(tp.getLgUSERID());
        newTp.setIntPRICEREMISE(tp.getIntPRICEREMISE());
        newTp.setStrSTATUTVENTE(tp.getStrSTATUTVENTE());
        newTp.setIntACCOUNT(tp.getIntACCOUNT());
        newTp.setIntREMISEPARA(tp.getIntREMISEPARA());
        newTp.setIntPRICE(tp.getIntPRICE());
        newTp.setIntPRICEOTHER(tp.getIntPRICEOTHER());
        newTp.setIntCUSTPART(tp.getIntCUSTPART());
        newTp.setMontantTva(tp.getMontantTva());
        newTp.setDtCREATED(tp.getDtCREATED());
        newTp.setDtUPDATED(tp.getDtUPDATED());
        newTp.setLgPARENTID(tp.getLgPREENREGISTREMENTID());
        newTp.setLgUSERVENDEURID(tp.getLgUSERVENDEURID());
        newTp.setLgUSERCAISSIERID(tp.getLgUSERCAISSIERID());
        newTp.setBISAVOIR(tp.getBISAVOIR());
        newTp.setBISCANCEL(false);
        newTp.setLgNATUREVENTEID(tp.getLgNATUREVENTEID());
        newTp.setLgREMISEID(tp.getLgREMISEID());
        newTp.setStrREFTICKET(DateConverter.getShortId(10));
        newTp.setLgTYPEVENTEID(tp.getLgTYPEVENTEID());
        newTp.setStrTYPEVENTE(tp.getStrTYPEVENTE());
        newTp.setStrFIRSTNAMECUSTOMER(tp.getStrFIRSTNAMECUSTOMER());
        newTp.setStrREFBON(tp.getStrREFBON());
        newTp.setStrPHONECUSTOME(tp.getStrPHONECUSTOME());
        newTp.setStrLASTNAMECUSTOMER(tp.getStrLASTNAMECUSTOMER());
        newTp.setStrNUMEROSECURITESOCIAL(tp.getStrNUMEROSECURITESOCIAL());
        newTp.setStrINFOSCLT(tp.getStrINFOSCLT());
        newTp.setIntSENDTOSUGGESTION(0);
        newTp.setPkBrand(tp.getPkBrand());
        newTp.setClient(tp.getClient());
        newTp.setAyantDroit(tp.getAyantDroit());
        newTp.setMedecin(tp.getMedecin());
        newTp.setStrSTATUT(tp.getStrSTATUT());
        newTp.setEmplacementVente(tp.getEmplacementVente());
        newTp.setStrREF(buildRefTmp(LocalDate.now(), ContexteVenteDepot.emplacementDeNumerotation(newTp, null))
                .getReferenceTemp());
        newTp.setChecked(Boolean.TRUE);
        newTp.setCopy(Boolean.FALSE);
        newTp.setMargeug(tp.getMargeug());
        newTp.setMontantnetug(tp.getMontantnetug());
        newTp.setMontantttcug(tp.getMontantttcug());
        newTp.setMontantTvaUg(tp.getMontantTvaUg());

        getEm().persist(newTp);
        return newTp;
    }

    @Override
    public JSONObject clonerDevis(TUser ooTUser, String devisId) throws JSONException {
        JSONObject json = new JSONObject();
        try {
            TPreenregistrement p = getEm().find(TPreenregistrement.class, devisId);
            TPreenregistrement newTp = copyDevis(p);
            newTp.setDtCREATED(new Date());
            newTp.setDtUPDATED(newTp.getDtCREATED());
            newTp.setCompletionDate(newTp.getDtCREATED());
            newTp.setLgUSERID(ooTUser);
            List<TPreenregistrementDetail> details = getItems(p);
            details.stream().forEach(e -> {
                TPreenregistrementDetail detail = new TPreenregistrementDetail(e);
                detail.setLgPREENREGISTREMENTDETAILID(UUID.randomUUID().toString());
                detail.setLgPREENREGISTREMENTID(newTp);
                detail.setDtCREATED(newTp.getDtUPDATED());
                detail.setDtUPDATED(newTp.getDtUPDATED());
                getEm().persist(detail);
            });

            List<TPreenregistrementCompteClientTiersPayent> clientTiersPayents = getTPreenregistrementCompteClientTiersPayent(
                    p.getLgPREENREGISTREMENTID());
            clientTiersPayents.stream()
                    .map(clientTiersPayent -> new TPreenregistrementCompteClientTiersPayent(clientTiersPayent))
                    .map(pt -> {
                        pt.setLgPREENREGISTREMENTID(newTp);
                        return pt;
                    }).map(pt -> {
                        pt.setLgPREENREGISTREMENTCOMPTECLIENTPAYENTID(UUID.randomUUID().toString());
                        pt.setDtCREATED(newTp.getDtUPDATED());
                        pt.setDtUPDATED(newTp.getDtUPDATED());
                        return pt;
                    }).forEachOrdered(pt -> {
                        getEm().persist(pt);
                    });
            JSONObject data = new JSONObject();
            data.put("lgPREENREGISTREMENTID", newTp.getLgPREENREGISTREMENTID());
            data.put("strREF", newTp.getStrREF());
            data.put("intPRICE", newTp.getIntPRICE());
            return json.put("success", true).put("msg", "Opération effectuée avec success").put("data", data);
        } catch (JSONException e) {
            LOG.log(Level.SEVERE, "clonerDevis=====>> ", e);
            return null;
        }

    }

    private VenteModification updateCompteClientVenteCarner(TPreenregistrement old, SalesParams salesParams)
            throws Exception {
        TPreenregistrementCompteClientTiersPayent opc = getTPreenregistrementCompteClientTiersPayent(
                old.getLgPREENREGISTREMENTID()).get(0);
        VenteModification venteModification = new VenteModification();
        TCompteClientTiersPayant oldTp = opc.getLgCOMPTECLIENTTIERSPAYANTID();

        String oldBon = opc.getStrREFBON();
        TClient client = old.getClient();
        TiersPayantParams b = salesParams.getTierspayants().get(0);
        TCompteClientTiersPayant payant;
        Optional<TCompteClientTiersPayant> op = findOneCompteClientTiersPayantById(b.getCompteTp());
        if (!op.isPresent()) {
            op = findCompteClientTiersPayantByClientIdAndTiersPayantId(client.getLgCLIENTID(), b.getCompteTp());
        }
        if (op.isPresent()) {
            payant = op.get();
        } else {
            TTiersPayant p = getEm().find(TTiersPayant.class, b.getCompteTp());
            payant = clientService.updateOrCreateClientAssurance(client, p, b.getTaux());
        }

        opc.setStrREFBON(b.getNumBon());
        opc.setLgCOMPTECLIENTTIERSPAYANTID(payant);
        getEm().merge(opc);
        TClient finalClient = payant.getLgCOMPTECLIENTID().getLgCLIENTID();
        if (!client.equals(finalClient)) {
            venteModification.setEmpty(false);
            venteModification.setOldClient(client.getLgCLIENTID() + ";" + client.getStrFIRSTNAME() + " "
                    + client.getStrLASTNAME() + ";" + client.getStrNUMEROSECURITESOCIAL());
            venteModification.setFinalClient(finalClient.getLgCLIENTID() + ";" + finalClient.getStrFIRSTNAME() + " "
                    + finalClient.getStrLASTNAME() + ";" + finalClient.getStrNUMEROSECURITESOCIAL());
        }
        if (!oldTp.equals(payant)) {
            venteModification.setEmpty(false);
            TTiersPayant oldP = oldTp.getLgTIERSPAYANTID();
            TTiersPayant fP = payant.getLgTIERSPAYANTID();
            venteModification.setOldTiersPayant(List.of(oldP.getLgTIERSPAYANTID() + ";" + oldP.getStrFULLNAME() + "/"
                    + oldTp.getStrNUMEROSECURITESOCIAL()));
            venteModification.setFinalTiersPayant(List.of(
                    fP.getLgTIERSPAYANTID() + ";" + fP.getStrFULLNAME() + "/" + payant.getStrNUMEROSECURITESOCIAL()));
        }
        if (!oldBon.equalsIgnoreCase(b.getNumBon())) {
            venteModification.setEmpty(false);
            venteModification.setOldBon(oldBon);
            venteModification.setFinalBon(b.getNumBon());
        }
        return venteModification;

    }

    private String buildTpData(TPreenregistrementCompteClientTiersPayent t) {
        TCompteClientTiersPayant oldTp = t.getLgCOMPTECLIENTTIERSPAYANTID();
        TTiersPayant oldP = oldTp.getLgTIERSPAYANTID();
        String bonMontant = t.getStrREFBON() + ";" + t.getIntPERCENT() + ";"
                + NumberUtils.formatIntToString(t.getIntPRICE());
        return oldP.getLgTIERSPAYANTID() + ";" + oldP.getStrFULLNAME() + "/" + oldTp.getStrNUMEROSECURITESOCIAL() + "/"
                + bonMontant;
    }

    private VenteModification clonePreenregistrementTp(TPreenregistrement old, SalesParams salesParams, String statut)
            throws Exception {
        VenteModification venteModification = new VenteModification();
        venteModification.setEmpty(false);
        List<TPreenregistrementCompteClientTiersPayent> oldDataList = getTPreenregistrementCompteClientTiersPayent(
                old.getLgPREENREGISTREMENTID());
        List<String> oldTiersPayant = new ArrayList<>();
        for (TPreenregistrementCompteClientTiersPayent t : oldDataList) {

            oldTiersPayant.add(buildTpData(t));
        }
        venteModification.setOldMontantClient(NumberUtils.formatIntToString(old.getIntCUSTPART()));
        venteModification.setOldTiersPayant(oldTiersPayant);
        List<TPreenregistrementCompteClientTiersPayent> clonedDatas = new ArrayList<>();
        TClient client = old.getClient();
        venteModification.setOldClient(client.getLgCLIENTID() + ";" + client.getStrFIRSTNAME() + ";"
                + client.getStrLASTNAME() + ";" + client.getStrNUMEROSECURITESOCIAL());
        List<TPreenregistrementDetail> list = getItems(old);
        int montant = old.getIntPRICE();
        int montantVariable = montant;
        List<TiersPayantParams> payantParamses = salesParams.getTierspayants();
        for (TiersPayantParams b : payantParamses) {
            TCompteClientTiersPayant payant;
            Optional<TCompteClientTiersPayant> op = findOneCompteClientTiersPayantById(b.getCompteTp());
            if (!op.isPresent()) {
                op = findCompteClientTiersPayantByClientIdAndTiersPayantId(client.getLgCLIENTID(), b.getCompteTp());
            }
            if (op.isPresent()) {
                payant = op.get();
                if (payant.getBISRO() || (payant.getIntPRIORITY() == 1)) {
                    old.setStrREFBON(b.getNumBon());
                }
                TPreenregistrementCompteClientTiersPayent opc;
                Optional<TPreenregistrementCompteClientTiersPayent> optc = getTPreenregistrementCompteClientTiersPayent(
                        old.getLgPREENREGISTREMENTID(), b.getCompteTp());
                if (optc.isPresent()) {
                    opc = optc.get();
                    opc.setStrREFBON(b.getNumBon());
                    getEm().merge(opc);
                } else {
                    JSONObject json = garderPartDeLaVente(
                            calculVoNetAvecPlafondVente(old, montantVariable, b.getTaux(), list),
                            ligneRemplacee(oldDataList, b, payantParamses.size()), b.getTaux());
                    montantVariable = json.getInt("reste");
                    opc = createNewPreenregistrementCompteClientTiersPayant(venteModification, payant, json, old,
                            salesParams.getUserId(), statut, b.getNumBon());
                }

                clonedDatas.add(opc);
            } else {

                TTiersPayant p = getEm().find(TTiersPayant.class, b.getCompteTp());
                if (payantParamses.size() > 1) {
                    TPreenregistrementCompteClientTiersPayent opc = getEm()
                            .find(TPreenregistrementCompteClientTiersPayent.class, b.getItemId());
                    payant = clientService.updateOrCreateClientAssurance(client, p, b.getTaux(),
                            opc.getLgCOMPTECLIENTTIERSPAYANTID());
                } else {
                    payant = clientService.updateOrCreateClientAssurance(client, p, b.getTaux());
                }

                if (payant.getBISRO() || (payant.getIntPRIORITY() == 1)) {
                    old.setStrREFBON(b.getNumBon());
                }
                JSONObject json = garderPartDeLaVente(
                        calculVoNetAvecPlafondVente(old, montantVariable, b.getTaux(), list),
                        ligneRemplacee(oldDataList, b, payantParamses.size()), b.getTaux());
                montantVariable = json.getInt("reste");
                createNewPreenregistrementCompteClientTiersPayant(venteModification, payant, json, old,
                        salesParams.getUserId(), statut, b.getNumBon());
            }

        }
        ListUtils.removeAll(oldDataList, clonedDatas).forEach(a -> getEm().remove(a));
        return venteModification;
    }

    /** Ligne tiers payant de la vente que remplace le tiers payant saisi (par son identifiant, ou la seule ligne). */
    static Optional<TPreenregistrementCompteClientTiersPayent> ligneRemplacee(
            List<TPreenregistrementCompteClientTiersPayent> lignes, TiersPayantParams saisi, int nbSaisis) {
        if (StringUtils.isNotBlank(saisi.getItemId())) {
            return lignes.stream().filter(l -> saisi.getItemId().equals(l.getLgPREENREGISTREMENTCOMPTECLIENTPAYENTID()))
                    .findFirst();
        }
        return nbSaisis == 1 && lignes.size() == 1 ? Optional.of(lignes.get(0)) : Optional.empty();
    }

    /**
     * Decision du 29/10 (ecart d'1 F) : quand seul l'organisme change, au meme taux, le nouveau bon garde la part de la
     * vente. Elle etait recalculee sur le total, sans prix de reference et arrondie au franc superieur (2 551 a la
     * vente, 2 552 apres) : l'organisme etait facture de plus que la part du client ne le laissait.
     */
    static JSONObject garderPartDeLaVente(JSONObject calcul,
            Optional<TPreenregistrementCompteClientTiersPayent> ancienne, int taux) throws JSONException {
        if (ancienne.isPresent() && ancienne.get().getIntPRICE() != null
                && Objects.equals(ancienne.get().getIntPERCENT(), taux)) {
            calcul.put("montanttp", ancienne.get().getIntPRICE());
        }
        return calcul;
    }

    private TPreenregistrement updateVenteCarnet(SalesParams salesParams, TPreenregistrement prenn) throws Exception {
        prenn.setLgUSERID(salesParams.getUserId());
        TClient client = findClient(salesParams.getClientId(), getEm());
        prenn.setClient(client);
        prenn.setStrFIRSTNAMECUSTOMER(client.getStrFIRSTNAME());
        prenn.setStrLASTNAMECUSTOMER(client.getStrLASTNAME());
        prenn.setStrNUMEROSECURITESOCIAL(client.getStrNUMEROSECURITESOCIAL());
        prenn.setStrPHONECUSTOME(telephoneVente(client));
        prenn.setStrINFOSCLT("");
        prenn.setStrREFBON(salesParams.getTierspayants().get(0).getNumBon());
        getEm().merge(prenn);
        return prenn;
    }

    @Override
    public void updateVenteDate(UpdateVenteParamDTO param) {
        TPreenregistrement p = this.getEm().find(TPreenregistrement.class, param.getVenteId());
        String typeVenteId = p.getLgTYPEVENTEID().getLgTYPEVENTEID();
        if (VENTE_ASSURANCE_ID.equals(typeVenteId) || VENTE_AVEC_CARNET.equals(typeVenteId)) {

            TUser ooTUser = this.sessionHelperService.getCurrentUser();
            Date initiale = p.getDtUPDATED();
            LocalDate toDay = LocalDate.parse(param.getDate());
            LocalDateTime venteDateNew = LocalDateTime.of(toDay, LocalTime.parse(param.getHeure()));
            Date venteDate = DateCommonUtils.convertLocalDateTimeToDate(venteDateNew);
            // Point 6 : mouchard des ventes modifiées (date de vente)
            venteModifieeService.enregistrerModificationDate(ooTUser, p, initiale, venteDate);
            p.setDtCREATED(venteDate);
            p.setDtUPDATED(venteDate);
            p.setLgUSERID(ooTUser);
            getEm().merge(p);
            MvtTransaction mt = findMvtTransactionByVenteId(p.getLgPREENREGISTREMENTID());
            if (mt != null) {
                mt.setMvtDate(toDay);
                mt.setCreatedAt(venteDateNew);
                mt.setUser(ooTUser);
                getEm().merge(mt);

            }
            Collection<TPreenregistrementDetail> details = p.getTPreenregistrementDetailCollection();
            details.forEach(detail -> {
                updatePreenregistrementDetailDate(detail, venteDate);
                updateHMvtProduitDate(findHMvtProduitByPkey(detail.getLgPREENREGISTREMENTDETAILID()), venteDateNew,
                        ooTUser);

            });
            Collection<TPreenregistrementCompteClientTiersPayent> preenregistrementCompteClientTiersPayents = p
                    .getTPreenregistrementCompteClientTiersPayentCollection();
            if (CollectionUtils.isNotEmpty(preenregistrementCompteClientTiersPayents)) {
                preenregistrementCompteClientTiersPayents.forEach(t -> {
                    t.setDtCREATED(venteDate);
                    t.setDtUPDATED(venteDate);
                    t.setLgUSERID(ooTUser);
                    this.getEm().merge(t);
                });
            }
            Collection<TPreenregistrementCompteClient> preenregistrementCompteClientCollection = p
                    .getTPreenregistrementCompteClientCollection();
            if (CollectionUtils.isNotEmpty(preenregistrementCompteClientCollection)) {
                preenregistrementCompteClientCollection.forEach(t -> {
                    t.setDtCREATED(venteDate);
                    t.setDtUPDATED(venteDate);
                    t.setLgUSERID(ooTUser);
                    this.getEm().merge(t);
                });
            }
            p.getVenteReglements().forEach(t -> {
                t.setMvtDate(venteDateNew);
                this.getEm().merge(t);
            });
            // gestion de caisse G6 : la recette suit la nouvelle date, comme la balance ; sinon recette et balance
            // de vente caisse different de son montant, chacune a un jour
            findRecette(p.getLgPREENREGISTREMENTID()).ifPresent(r -> {
                r.setDtCREATED(venteDate);
                r.setDtUPDATED(venteDate);
                this.getEm().merge(r);
            });
            String desc = "Modification de la vente " + p.getStrREF() + " date initiale : "
                    + DateCommonUtils.formatDate(initiale) + " nouvelle date :" + DateCommonUtils.formatDate(venteDate)
                    + " par " + ooTUser.getStrFIRSTNAME() + " " + ooTUser.getStrLASTNAME();
            this.logService.updateItem(ooTUser, p.getLgPREENREGISTREMENTID(), desc,
                    TypeLog.MODIFICATION_DATE_VENTE_CREDIT, p);
            Map<String, Object> donneesMap = new HashMap<>();
            donneesMap.put(NotificationUtils.ITEM_KEY.getId(), p.getStrREF());
            donneesMap.put(NotificationUtils.DATE_INI.getId(), DateCommonUtils.formatDate(initiale));
            donneesMap.put(NotificationUtils.DATE.getId(), DateCommonUtils.formatDate(venteDate));
            donneesMap.put(NotificationUtils.TYPE_NAME.getId(), TypeLog.MODIFICATION_DATE_VENTE_CREDIT.getValue());
            donneesMap.put(NotificationUtils.USER.getId(), ooTUser.getStrFIRSTNAME() + " " + ooTUser.getStrLASTNAME());
            donneesMap.put(NotificationUtils.MVT_DATE.getId(), DateCommonUtils.formatCurrentDate());
            donneesMap.put(NotificationUtils.MONTANT.getId(), NumberUtils.formatIntToString(p.getIntPRICE()));
            createNotification(desc, TypeNotification.MODIFICATION_VENTE, ooTUser, donneesMap,
                    p.getLgPREENREGISTREMENTID());
        }
    }

    private void updatePreenregistrementDetailDate(TPreenregistrementDetail item, Date venteDate) {
        item.setDtCREATED(venteDate);
        item.setDtUPDATED(venteDate);
        this.getEm().merge(item);

    }

    private void updateHMvtProduitDate(HMvtProduit hMvtProduit, LocalDateTime venteDate, TUser tUser) {
        hMvtProduit.setMvtDate(venteDate.toLocalDate());
        hMvtProduit.setCreatedAt(venteDate);
        hMvtProduit.setLgUSERID(tUser);
        this.getEm().merge(hMvtProduit);

    }

    private HMvtProduit findHMvtProduitByPkey(String pkey) {
        try {
            TypedQuery<HMvtProduit> q = getEm().createQuery(
                    "SELECT o FROM HMvtProduit o WHERE (o.preenregistrementDetail.lgPREENREGISTREMENTDETAILID =?1 OR o.pkey=?1) ",
                    HMvtProduit.class);
            q.setParameter(1, pkey);
            return q.getSingleResult();
        } catch (Exception e) {
            return null;
        }
    }

    private int computeVenteAmount(List<TPreenregistrementDetail> details) {
        return details.stream().map(TPreenregistrementDetail::getIntPRICE).reduce(0, Integer::sum);
    }

    private boolean diffAmount(int venteAmount, List<TPreenregistrementDetail> details) {
        return computeVenteAmount(details) != venteAmount;
    }

    private void updateCompteClientTiersPayantEncourAndPlafond(TPreenregistrementCompteClientTiersPayent x) {
        try {
            // CR-04 : addition faite par la base, deux clotures simultanees sur le meme organisme ne s'ecrasent plus
            EncoursTiersPayant.ajouterEnBase(getEm(), x.getLgCOMPTECLIENTTIERSPAYANTID(), x.getIntPRICE());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "updateCompteClientTiersPayantEncourAndPlafond", e);
        }
    }

    private void updateClientAccount(TPreenregistrementCompteClientTiersPayent payent) {
        updateCompteClientTiersPayantEncourAndPlafond(payent);
    }

    @Override
    public JSONObject computeVONet(SalesParams params) {
        MontantAPaye montant = computingService.computeVONet(params);
        JSONObject json = new JSONObject();
        json.put("hasRestructuring", montant.isRestructuring());
        json.put("success", true).put("msg", montant.getMessage());
        json.put("data", new JSONObject(montant));
        afficheurMontantAPayer(montant.getMontantNet(), "NET A PAYER: ");
        return json;
    }

    private JSONObject calculVoNetAvecPlafondVente(TPreenregistrement pr, int montantVariable, int taux,
            List<TPreenregistrementDetail> list) {
        JSONObject tp = new JSONObject();
        try {
            TClient client = pr.getClient();
            int remiseCarnet = 0;
            int totalTp;

            MontantAPaye montantAPaye;
            TRemise remise = SalesNetComputingServiceImpl.remiseAppliquee(pr, client);
            if (remise != null) {
                montantAPaye = getRemiseVno(pr, remise, list);

                remiseCarnet = montantAPaye.getRemise();
            } else {
                montantAPaye = sumVenteSansRemise(list);

            }
            int montantvente = montantAPaye.getMontant();

            if (pr.getLgTYPEVENTEID().getLgTYPEVENTEID().equals(VENTE_AVEC_CARNET)) {

                Integer tpnet = montantvente - remiseCarnet;
                totalTp = tpnet;
                tp.put("montanttp", totalTp);
                tp.put("taux", taux);
                tp.put("reste", 0);

                return tp;

            } else {

                montantVariable = montantvente;
                Double montantTp = montantvente * (Double.valueOf(taux) / 100);
                int tpnet = (int) Math.ceil(montantTp);
                int taux3;

                if (montantVariable > tpnet) {
                    montantVariable -= tpnet;
                    taux3 = taux;
                } else {
                    tpnet = montantVariable;
                    taux3 = (int) Math.ceil((montantTp * 100) / montantvente);
                }

                tp.put("montanttp", tpnet);
                tp.put("taux", taux3);
                tp.put("reste", montantVariable);

            }

            return tp;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new JSONObject();
        }
    }

    private MvtTransaction findMvtTransactionByVenteId(String venteId) {
        try {
            TypedQuery<MvtTransaction> tq = getEm().createQuery(
                    "SELECT o FROM MvtTransaction o WHERE (o.preenregistrement.lgPREENREGISTREMENTID =?1 OR o.pkey=?1) ",
                    MvtTransaction.class);
            tq.setParameter(1, venteId);
            tq.setMaxResults(1);
            return tq.getSingleResult();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return null;
        }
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

    private TTypeVente fromId(String id) {

        return new TTypeVente(id);
    }

    /**
     * Interblocage du 13/12 (essai de pic, 75 clotures refusees sur 150, erreur 1213 dans lireCompteur) : la creation
     * d'une vente prenait le compteur des numeros (buildRefTmp, verrou exclusif) puis, a l'insertion de sa ligne, la
     * fiche du produit (cle etrangere, verrou partage) ; la cloture prend les fiches de ses produits
     * (MvtProduitServiceImpl.verrouillerArticles, verrou exclusif) puis le compteur (buildRef) : ordre inverse, cycle.
     * La fiche est desormais prise ici, en verrou partage (le meme que celui de la cle etrangere, pris plus tot), avant
     * le compteur : fiche puis compteur, dans les deux operations. Rien d'autre ne change (meme ligne, meme numero).
     */
    private void verrouillerProduitAvantNumero(String produitId) {
        if (StringUtils.isBlank(produitId)) {
            return;
        }
        this.em.createNativeQuery("SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID = ?1 LOCK IN SHARE MODE")
                .setParameter(1, produitId).getResultList();
    }

    private Pair<TPreenregistrement, TPreenregistrementDetail> initVente(SalesParams salesParams, boolean comptant) {
        TFamille tf = this.em.find(TFamille.class, salesParams.getProduitId());
        verrouillerProduitAvantNumero(salesParams.getProduitId());
        TTypeVente oTTypeVente = fromId(salesParams.getTypeVenteId());
        TNatureVente oTNatureVente = newNatureVenteFromId(salesParams.getNatureVenteId());
        TRemise oTRemise = remiseFromId(salesParams.getRemiseId());
        /*
         * Journaux du poste caisse 3 (17/08, 19/08) : la liste « Vendeur » est editable, un nom tape sans etre choisi
         * part tel quel et faisait echouer l'ajout du premier article (TransientPropertyValueException). Le vendeur est
         * cherche en base, comme a la cloture : inconnu, c'est la caissiere.
         */
        TUser vendeur = userFromId(salesParams.getUserVendeurId());
        TPreenregistrement op = new TPreenregistrement(UUID.randomUUID().toString());
        op.setLgUSERVENDEURID(vendeur != null ? vendeur : salesParams.getUserId());
        op.setLgUSERCAISSIERID(salesParams.getUserId());
        op.setLgUSERID(salesParams.getUserId());
        op.setIntREMISEPARA(0);
        op.setPkBrand("");
        // Depot d'extension ou la vente se joue. null pour une vente d'officine : toute la chaine retombe alors
        // sur l'emplacement de l'utilisateur de la vente, exactement comme avant.
        op.setEmplacementVente(depotDeVente(salesParams));
        Medecin medecin = findMedecin(salesParams.getMedecinId());
        op.setMedecin(medecin);
        if (!salesParams.isDevis()) {
            op.setStrREF(buildRefTmp(LocalDate.now(), emplacementDeNumerotation(salesParams)).getReferenceTemp());
        } else {

            op.setStrREF(buildRefDevis(LocalDate.now(), emplacementDeNumerotation(salesParams)).getReferenceTemp());
            op.setStrREFTICKET(DateConverter.getShortId(10));
        }
        op.setLgREMISEID(oTRemise != null ? oTRemise.getLgREMISEID() : "");
        op.setRemise(oTRemise);
        op.setStrFIRSTNAMECUSTOMER("");
        op.setStrLASTNAMECUSTOMER("");
        op.setStrPHONECUSTOME("");
        op.setStrINFOSCLT("");
        op.setDtCREATED(new Date());
        op.setDtUPDATED(op.getDtCREATED());
        op.setLgNATUREVENTEID(oTNatureVente);
        op.setLgTYPEVENTEID(oTTypeVente);
        op.setIntPRICE(0);
        op.setIntACCOUNT(0);
        op.setIntPRICEOTHER(0);
        op.setBISCANCEL(false);
        op.setBWITHOUTBON(false);
        op.setIntCUSTPART(0);
        op.setIntPRICEREMISE(0);
        op.setIntSENDTOSUGGESTION(0);
        op.setMontantTva(0);
        op.setCopy(false);
        op.setStrSTATUTVENTE(Constant.NON_DIFFERE);
        op.setStrSTATUT(salesParams.getStatut());

        TPreenregistrementDetail dt = addPreenregistrementItem(op, tf, salesParams.getQte(), salesParams.getQteServie(),
                salesParams.getQteUg(), salesParams.getItemPu(), comptant && !salesParams.isDepot());
        noterLotScanne(dt, salesParams);
        return Pair.of(op, dt);
    }

    /**
     * Retours du 10/10 (lecture GS1) : en mode B, le lot de la boite scannee est note sur la ligne et sera sorti a la
     * cloture. Dans les autres modes (et sans scan), rien n'est note : Prestige sort le lot le plus proche.
     */
    private void noterLotScanne(TPreenregistrementDetail dt, SalesParams params) {
        if (dt != null && StringUtils.isNotBlank(params.getLotScanne())
                && "B".equals(lectureGs1Service.modeControle())) {
            dt.noterLotScanne(params.getLotScanne());
        }
    }

    /**
     * Retours du 10/10 (10) : la nature de vente choisie a l'ecran (Prescription, Conseil, Depot...) est enregistree a
     * la cloture. Elle ne l'etait qu'a l'ajout du premier produit : changee ensuite, la vente gardait l'ancienne et le
     * filtre « nature » des ventes terminees ne la retrouvait pas. « Depot » est une nature comme les autres. Un
     * identifiant vide ou inconnu est ignore.
     */
    void appliquerNatureCloture(TPreenregistrement tp, String natureVenteId) {
        String id = StringUtils.trimToNull(natureVenteId);
        if (id == null) {
            return;
        }
        TNatureVente actuelle = tp.getLgNATUREVENTEID();
        if (actuelle != null && id.equals(actuelle.getLgNATUREVENTEID())) {
            return;
        }
        TNatureVente nature = getEm().find(TNatureVente.class, id);
        if (nature != null) {
            tp.setLgNATUREVENTEID(nature);
        }
    }

    private TNatureVente newNatureVenteFromId(String id) {
        if (id == null || "".equals(id)) {
            return null;
        }
        return new TNatureVente(id);
    }

    private boolean updateCaution(TiersPayantParams params, TPreenregistrement op, TUser u) {
        try {
            TCompteClientTiersPayant cmptClient = this.getEm().find(TCompteClientTiersPayant.class,
                    params.getCompteTp());

            TPreenregistrementCompteClientTiersPayent item = getPreenregistrementCompteClientTiersPayent(
                    op.getLgPREENREGISTREMENTID(), cmptClient.getLgCOMPTECLIENTTIERSPAYANTID());
            item.setStrSTATUTFACTURE(Constant.STATUT_PAID);
            op.setStrREFBON(params.getNumBon());
            item.setDtUPDATED(op.getDtUPDATED());
            item.setIntPERCENT(params.getTaux());
            item.setIntPRICE(params.getTpnet());
            item.setIntPRICERESTE(params.getTpnet());
            item.setStrREFBON(params.getNumBon());
            item.setDblQUOTACONSOVENTE(item.getLgCOMPTECLIENTTIERSPAYANTID().getDblQUOTACONSOVENTE() != null
                    ? item.getLgCOMPTECLIENTTIERSPAYANTID().getDblQUOTACONSOVENTE() + item.getIntPRICE() : 0);
            item.setStrSTATUT(STATUT_IS_CLOSED);
            item.setLgUSERID(u);
            this.getEm().merge(item);
            this.cautionTiersPayantService.updateCaution(op.getCaution(), params.getTpnet());
            return true;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);

        }

        return false;
    }

    @Override
    public void updateVNOClient(String venteId, String clientId) {
        TClient tc = em.find(TClient.class, clientId);
        TPreenregistrement preenregistrement = em.find(TPreenregistrement.class, venteId);
        preenregistrement.setClient(tc);
        preenregistrement.setStrFIRSTNAMECUSTOMER(tc.getStrFIRSTNAME());
        preenregistrement.setStrLASTNAMECUSTOMER(tc.getStrLASTNAME());
        preenregistrement.setStrPHONECUSTOME(tc.getStrTELEPHONE());
        em.merge(preenregistrement);
    }

    /**
     * Retours du 13/10 (point 11) : « Conseil » choisi a la vente (facultatif). Seul un utilisateur connu est retenu ;
     * sans choix, rien n'est efface (une vente reprise garde son conseil).
     */
    private void appliquerConseil(TPreenregistrement tp, ClotureVenteParams params) {
        String id = params == null ? null : org.apache.commons.lang3.StringUtils.trimToNull(params.getUserConseilId());
        if (id != null && em.find(TUser.class, id) != null) {
            tp.setLgUSERCONSEILID(id);
        }
    }
}
