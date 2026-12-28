package rest.service.impl.annulation;

import dal.HMvtProduit;
import dal.TAjustement;
import dal.TAjustementDetail;
import dal.TEmplacement;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TRetourFournisseur;
import dal.TRetourFournisseurDetail;
import dal.TUser;
import dal.enumeration.TypeLog;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.LogService;
import rest.service.MouvementProduitService;
import rest.service.ReserveService;
import rest.service.SuggestionService;
import rest.service.impl.RetourEtats;

/**
 * Plan du 08/12, point 10 : ANNULER UN AJUSTEMENT CLOTURE OU UN RETOUR FOURNISSEUR VALIDE PAR LE MOUVEMENT INVERSE.
 *
 * <p>
 * Avant : un ajustement cloture ne s'annulait pas, et un retour valide « supprime » passait a delete en laissant le
 * stock sorti. Desormais l'annulation rend exactement ce que l'operation a fait, ligne par ligne, a l'emplacement ou
 * elle l'a fait, en relisant le mouvement d'origine (hmvtproduit, pkey = ligne) ; elle laisse un mouvement inverse, une
 * ligne d'historique et une trace (t_annulation_stock). Elle est refusee tout entiere, sans rien modifier, si une seule
 * ligne ne peut pas etre inversee : inventaire cloture depuis, stock insuffisant, avoir recu, reponse du fournisseur,
 * retour complet de BL, deja annulee. Regles pures : {@link RegleAnnulationStock}.
 * </p>
 */
@Stateless
public class AnnulationStockService {

    private static final Logger LOG = Logger.getLogger(AnnulationStockService.class.getName());
    private static final String STATUT_ANNULE = "cancel";
    /** Action de l'historique d'un retour (t_retour_fournisseur_historique). */
    public static final String ACTION_ANNULATION = "ANNULATION";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @Resource
    private SessionContext contexte;
    @EJB
    private MouvementProduitService mouvementProduitService;
    @EJB
    private SuggestionService suggestionService;
    @EJB
    private LogService logService;
    @EJB
    private ReserveService reserveService;

    /** Motifs actifs, dans l'ordre de la liste. */
    public JSONArray motifs() {
        JSONArray data = new JSONArray();
        @SuppressWarnings("unchecked")
        List<Object[]> l = em.createNativeQuery("SELECT id, libelle, texte_libre FROM t_motif_annulation_stock"
                + " WHERE statut = 'enable' ORDER BY priorite, libelle").getResultList();
        for (Object[] m : l) {
            data.put(new JSONObject().put("id", m[0]).put("libelle", m[1]).put("texteLibre",
                    RegleAnnulationStock.vrai(m[2])));
        }
        return data;
    }

    /** Trace d'annulation d'une operation (null : pas annulee) : date, auteur, motif, operation inverse. */
    public JSONObject trace(String type, String operationId) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em.createNativeQuery("SELECT DATE_FORMAT(a.created_at, '%d/%m/%Y %H:%i'),"
                + " CONCAT_WS(' ', u.str_FIRST_NAME, u.str_LAST_NAME), a.motif_libelle, a.commentaire,"
                + " a.operation_inverse_id FROM t_annulation_stock a LEFT JOIN t_user u ON u.lg_USER_ID = a.operateur_id"
                + " WHERE a.type_operation = ?1 AND a.operation_id = ?2").setParameter(1, type)
                .setParameter(2, operationId).getResultList();
        if (l.isEmpty()) {
            return null;
        }
        Object[] a = l.get(0);
        return new JSONObject().put("le", a[0]).put("par", StringUtils.trimToEmpty((String) a[1])).put("motif", a[2])
                .putOpt("commentaire", a[3]).putOpt("inverseId", a[4]);
    }

    private boolean dejaAnnule(String type, String operationId) {
        return ((Number) em
                .createNativeQuery(
                        "SELECT COUNT(*) FROM t_annulation_stock WHERE type_operation = ?1 AND operation_id = ?2")
                .setParameter(1, type).setParameter(2, operationId).getSingleResult()).intValue() > 0;
    }

    /** Motif choisi, ou null s'il manque (inconnu, inactif, ou « Autre » sans texte). */
    private Object[] motif(String motifId, String commentaire) {
        if (StringUtils.isBlank(motifId)) {
            return null;
        }
        @SuppressWarnings("unchecked")
        List<Object[]> l = em.createNativeQuery("SELECT id, libelle, texte_libre FROM t_motif_annulation_stock"
                + " WHERE id = ?1 AND statut = 'enable'").setParameter(1, motifId.trim()).getResultList();
        if (l.isEmpty()) {
            return null;
        }
        Object[] m = l.get(0);
        boolean texteLibre = RegleAnnulationStock.vrai(m[2]);
        if (texteLibre && RegleAnnulationStock.commentaire(commentaire) == null) {
            return null;
        }
        return m;
    }

    private static JSONObject refus(String code, String msg) {
        return new JSONObject().put("success", false).put("code", code).put("msg", msg);
    }

    private static String texteCourt(TFamille f) {
        return f.getIntCIP() + " " + f.getStrNAME();
    }

    /** Derniere date d'inventaire cloture du produit a l'emplacement apres la date donnee (null : aucun). */
    /**
     * Rend aux lots ce que l'operation d'origine a pu en sortir, dans l'ordre ou elle l'a sorti : le lot choisi, puis
     * les lots recus avec le BL (retour), puis les lots numerotes et dates (ceux que la sortie generale debite, non
     * perimes d'abord). Chaque lot est plafonne a sa quantite recue ; ce qui ne trouve pas de place n'est pas invente
     * (aucun lot sans numero n'est credite d'une boite qu'on ne lui a pas prise).
     *
     * @return quantite effectivement rendue aux lots
     */
    @SuppressWarnings("unchecked")
    private int rendreAuxLotsSortis(String produitId, String lotChoisiId, String refBl, String grossisteId,
            boolean suiteNumerotes, int quantite) {
        java.util.Map<String, int[]> lots = new java.util.LinkedHashMap<>();
        java.util.function.Consumer<List<Object[]>> ajouter = l -> l.forEach(r -> lots.putIfAbsent((String) r[0],
                new int[] { ((Number) r[1]).intValue(), ((Number) r[2]).intValue() }));
        String colonnes = "SELECT lg_LOT_ID, COALESCE(current_stock, 0), COALESCE(int_NUMBER, 0) FROM t_lot";
        if (StringUtils.isNotBlank(lotChoisiId)) {
            ajouter.accept(em.createNativeQuery(colonnes + " WHERE lg_LOT_ID = ?1").setParameter(1, lotChoisiId)
                    .getResultList());
        }
        if (StringUtils.isNotBlank(refBl)) {
            ajouter.accept(em
                    .createNativeQuery(colonnes + " WHERE lg_FAMILLE_ID = ?1 AND str_REF_LIVRAISON = ?2"
                            + " AND (?3 IS NULL OR lg_GROSSISTE_ID IS NULL OR lg_GROSSISTE_ID = ?3)"
                            + " ORDER BY dt_PEREMPTION, dt_CREATED")
                    .setParameter(1, produitId).setParameter(2, refBl).setParameter(3, grossisteId).getResultList());
        }
        if (suiteNumerotes) {
            ajouter.accept(em
                    .createNativeQuery(colonnes + " WHERE lg_FAMILLE_ID = ?1 AND dt_PEREMPTION IS NOT NULL"
                            + " AND int_NUM_LOT IS NOT NULL ORDER BY dt_PEREMPTION <= NOW(), dt_PEREMPTION")
                    .setParameter(1, produitId).getResultList());
        }
        List<String> ids = new ArrayList<>(lots.keySet());
        int[] courants = new int[ids.size()], recus = new int[ids.size()];
        for (int i = 0; i < ids.size(); i++) {
            courants[i] = lots.get(ids.get(i))[0];
            recus[i] = lots.get(ids.get(i))[1];
        }
        int[] rendus = RegleAnnulationStock.remiseAuxLots(quantite, courants, recus);
        int total = 0;
        for (int i = 0; i < ids.size(); i++) {
            if (rendus[i] > 0) {
                em.createNativeQuery("UPDATE t_lot SET current_stock = COALESCE(current_stock, 0) + ?1,"
                        + " dt_UPDATED = NOW() WHERE lg_LOT_ID = ?2").setParameter(1, rendus[i])
                        .setParameter(2, ids.get(i)).executeUpdate();
                total += rendus[i];
            }
        }
        return total;
    }

    private String inventaireApres(String familleId, String emplacementId, LocalDateTime depuis) {
        Object d = em
                .createNativeQuery("SELECT DATE_FORMAT(MAX(createdAt), '%d/%m/%Y') FROM hmvtproduit"
                        + " WHERE typeMvt = '04' AND lg_FAMILLE_ID = ?1 AND lg_EMPLACEMENT_ID = ?2 AND createdAt > ?3")
                .setParameter(1, familleId).setParameter(2, emplacementId)
                .setParameter(3, java.sql.Timestamp.valueOf(depuis)).getSingleResult();
        return d == null ? null : d.toString();
    }

    /** Stock rayon du produit a l'emplacement, verrouille jusqu'a la fin de la transaction. */
    private TFamilleStock stockVerrouille(String familleId, String emplacementId) {
        List<?> ids = em
                .createNativeQuery("SELECT lg_FAMILLE_STOCK_ID FROM t_famille_stock WHERE lg_FAMILLE_ID = ?1"
                        + " AND lg_EMPLACEMENT_ID = ?2 AND str_STATUT = 'enable' ORDER BY dt_CREATED DESC LIMIT 1")
                .setParameter(1, familleId).setParameter(2, emplacementId).getResultList();
        if (ids.isEmpty()) {
            return null;
        }
        TFamilleStock s = em.find(TFamilleStock.class, ids.get(0), LockModeType.PESSIMISTIC_WRITE);
        if (s != null) {
            em.refresh(s, LockModeType.PESSIMISTIC_WRITE);
        }
        return s;
    }

    /** Mouvements d'origine d'une ligne (pkey = ligne), des types donnes. */
    private List<HMvtProduit> mouvements(String pkey, String... types) {
        return em
                .createQuery("SELECT h FROM HMvtProduit h WHERE h.pkey = ?1 AND h.typemvtproduit.id IN ?2"
                        + " ORDER BY h.createdAt", HMvtProduit.class)
                .setParameter(1, pkey).setParameter(2, java.util.Arrays.asList(types)).getResultList();
    }

    private void tracer(String type, String operationId, String inverseId, Object[] motif, String commentaire,
            int lignes, int quantite, TUser operateur) {
        em.createNativeQuery("INSERT INTO t_annulation_stock (id, type_operation, operation_id, operation_inverse_id,"
                + " motif_id, motif_libelle, commentaire, lignes, quantite, operateur_id, created_at)"
                + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, NOW())")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, type).setParameter(3, operationId)
                .setParameter(4, inverseId).setParameter(5, motif[0]).setParameter(6, motif[1])
                .setParameter(7, RegleAnnulationStock.commentaire(commentaire)).setParameter(8, lignes)
                .setParameter(9, quantite).setParameter(10, operateur.getLgUSERID()).executeUpdate();
    }

    private static String libelleMotif(Object[] motif, String commentaire) {
        String c = RegleAnnulationStock.commentaire(commentaire);
        return motif[1] + (c == null ? "" : " : " + c);
    }

    // ------------------------------------------------------------------ AJUSTEMENT

    /** Une ligne d'ajustement prete a etre inversee (controles faits). */
    private static final class LigneAjustement {
        TAjustementDetail detail;
        HMvtProduit mouvement;
        TFamilleStock stock;
        int avant;
        int apres;
    }

    /**
     * Annule un ajustement cloture : nouvel ajustement « Annulation de … », cloture aussitot, lignes de signe oppose,
     * mouvements 07 / 08 inverses. L'ajustement d'origine reste dans la liste, marque annule.
     */
    public JSONObject annulerAjustement(TUser operateur, String ajustementId, String motifId, String commentaire) {
        Object[] motif = motif(motifId, commentaire);
        if (motif == null) {
            return refus("MOTIF",
                    "Choisissez le motif de l'annulation (« Autre » : précisez-le). Rien n'a été modifié.");
        }
        TAjustement ajustement = StringUtils.isBlank(ajustementId) ? null
                : em.find(TAjustement.class, ajustementId, LockModeType.PESSIMISTIC_WRITE);
        if (ajustement == null) {
            return refus("INTROUVABLE", "Ajustement introuvable : actualisez la liste.");
        }
        /*
         * Plan du 14/12, point 2 (seconde contre-verification Codex, prouve par test-reserve-mise-en-place-1312, etape
         * 7 bis) : l'ajustement d'une MAJ rapide de la reserve ne s'annule que par l'ecran des MAJ rapides, qui retire
         * aussi les quantites ajoutees aux reserves des fiches principales. Annule ici, il rendait le stock aux fiches
         * R sans le retirer des reserves : stock double.
         */
        if (dal.TAjustement.TYPE_MAJ_RAPIDE.equals(ajustement.getStrTYPE())) {
            return refus("MAJ_RAPIDE", "Cet ajustement vient d'une MAJ rapide de la réserve : annulez-la depuis l'écran"
                    + " des MAJ rapides (les réserves des fiches principales seront reprises). Rien n'a été modifié.");
        }
        Object origine = em
                .createNativeQuery("SELECT lg_AJUSTEMENT_ORIGINE_ID FROM t_ajustement WHERE lg_AJUSTEMENT_ID = ?1")
                .setParameter(1, ajustementId).getSingleResult();
        List<String> raisons = RegleAnnulationStock.refusAjustement(ajustement.getStrSTATUT(),
                dejaAnnule(RegleAnnulationStock.AJUSTEMENT, ajustementId), origine != null);
        if (!raisons.isEmpty()) {
            return refus("ETAT", RegleAnnulationStock.message(raisons));
        }
        List<TAjustementDetail> details = em
                .createQuery("SELECT d FROM TAjustementDetail d WHERE d.lgAJUSTEMENTID.lgAJUSTEMENTID = ?1"
                        + " AND d.strSTATUT = 'enable' ORDER BY d.dtCREATED", TAjustementDetail.class)
                .setParameter(1, ajustementId).getResultList();
        if (details.isEmpty()) {
            return refus("VIDE", "Aucune ligne de cet ajustement n'a modifié le stock : rien à annuler.");
        }
        if (dal.TAjustement.ZONE_RESERVE.equalsIgnoreCase(ajustement.getStrZONE())) {
            return annulerAjustementReserve(operateur, ajustement, details, motif, commentaire);
        }
        List<LigneAjustement> lignes = new ArrayList<>();
        // retour Codex du 08/12 (point 1) : plusieurs lignes du meme produit (une par lot) s'enchainent sur le meme
        // stock
        java.util.Map<String, Integer> courants = new java.util.HashMap<>();
        for (TAjustementDetail d : details) {
            TFamille f = d.getLgFAMILLEID();
            List<HMvtProduit> mvts = mouvements(d.getLgAJUSTEMENTDETAILID(),
                    RegleAnnulationStock.TYPE_AJUSTEMENT_NEGATIF, RegleAnnulationStock.TYPE_AJUSTEMENT_POSITIF);
            if (mvts.size() != 1) {
                raisons.add(texteCourt(f) + " : mouvement d'origine introuvable ; corrigez à la main (ajustement).");
                continue;
            }
            LigneAjustement l = new LigneAjustement();
            l.detail = d;
            l.mouvement = mvts.get(0);
            String type = l.mouvement.getTypemvtproduit().getId();
            int q = l.mouvement.getQteMvt() == null ? 0 : l.mouvement.getQteMvt();
            String empl = l.mouvement.getEmplacement().getLgEMPLACEMENTID();
            String inventaire = inventaireApres(f.getLgFAMILLEID(), empl, l.mouvement.getCreatedAt());
            if (inventaire != null) {
                raisons.add(RegleAnnulationStock.refusInventaire(texteCourt(f), inventaire));
                continue;
            }
            l.stock = stockVerrouille(f.getLgFAMILLEID(), empl);
            if (l.stock == null) {
                raisons.add(texteCourt(f) + " : stock introuvable à l'emplacement de l'ajustement.");
                continue;
            }
            l.avant = courants.getOrDefault(l.stock.getLgFAMILLESTOCKID(),
                    l.stock.getIntNUMBERAVAILABLE() == null ? 0 : l.stock.getIntNUMBERAVAILABLE());
            Integer apres = RegleAnnulationStock.stockApres(l.avant, type, q);
            if (apres == null) {
                raisons.add(RegleAnnulationStock.refusStock(texteCourt(f), l.avant,
                        -RegleAnnulationStock.effetInverse(type, q)));
                continue;
            }
            l.apres = apres;
            courants.put(l.stock.getLgFAMILLESTOCKID(), apres);
            lignes.add(l);
        }
        if (!raisons.isEmpty()) {
            return refus("REFUS", RegleAnnulationStock.message(raisons));
        }
        try {
            Date maintenant = new Date();
            TAjustement inverse = new TAjustement();
            inverse.setLgAJUSTEMENTID(UUID.randomUUID().toString());
            inverse.setLgUSERID(operateur);
            inverse.setStrNAME(StringUtils.left("Annulation de « " + ajustement.getStrNAME() + " »", 100));
            inverse.setStrCOMMENTAIRE(StringUtils.left("Annulation : " + libelleMotif(motif, commentaire), 200));
            inverse.setStrZONE(ajustement.getStrZONE());
            inverse.setDtCREATED(maintenant);
            inverse.setDtUPDATED(maintenant);
            inverse.setStrSTATUT("enable");
            em.persist(inverse);
            int quantite = 0;
            for (LigneAjustement l : lignes) {
                TFamille f = l.detail.getLgFAMILLEID();
                String type = l.mouvement.getTypemvtproduit().getId();
                int q = l.mouvement.getQteMvt();
                int effet = RegleAnnulationStock.effetInverse(type, q);
                TAjustementDetail d = new TAjustementDetail();
                d.setLgAJUSTEMENTDETAILID(UUID.randomUUID().toString());
                d.setLgAJUSTEMENTID(inverse);
                d.setLgFAMILLEID(f);
                d.setIntNUMBER(effet);
                d.setIntNUMBERCURRENTSTOCK(l.avant);
                d.setIntNUMBERAFTERSTOCK(l.apres);
                d.setTypeAjustement(l.detail.getTypeAjustement());
                d.setLot(l.detail.getLot());
                d.setDtCREATED(maintenant);
                d.setDtUPDATED(maintenant);
                d.setStrSTATUT("enable");
                em.persist(d);
                l.stock.setIntNUMBERAVAILABLE(l.apres);
                l.stock.setIntNUMBER(l.apres);
                l.stock.setDtUPDATED(maintenant);
                em.merge(l.stock);
                if (effet > 0 && RegleAnnulationStock.TYPE_AJUSTEMENT_NEGATIF.equals(type)) {
                    // l'ajustement negatif etait sorti du lot choisi puis des lots numerotes et dates (sortirLots) :
                    // les boites reviennent a ces lots seulement, jamais a un lot que la sortie n'a pas pu debiter
                    rendreAuxLotsSortis(f.getLgFAMILLEID(),
                            l.detail.getLot() == null ? null : l.detail.getLot().getLgLOTID(), null, null, true, effet);
                }
                // un ajustement positif n'avait ajoute a aucun lot : son inverse n'en retire a aucun
                TEmplacement empl = l.mouvement.getEmplacement();
                mouvementProduitService.saveMvtProduit(d.getLgAJUSTEMENTDETAILID(),
                        RegleAnnulationStock.typeInverse(type), f, operateur, empl,
                        RegleAnnulationStock.quantiteMouvementInverse(type, q), l.avant, l.apres, 0);
                suggestionService.makeSuggestionAuto(l.stock, f);
                logService.journaliser(operateur, f.getIntCIP(),
                        "Annulation de l'ajustement « " + ajustement.getStrNAME() + " » du produit " + texteCourt(f)
                                + " : quantité rendue [ " + effet + " ] (" + libelleMotif(motif, commentaire) + ")",
                        TypeLog.AJUSTEMENT_DE_PRODUIT, f, "Stock : avant " + l.avant + " → après " + l.apres);
                quantite += Math.abs(effet);
            }
            em.flush();
            em.createNativeQuery("UPDATE t_ajustement SET lg_AJUSTEMENT_ORIGINE_ID = ?1 WHERE lg_AJUSTEMENT_ID = ?2")
                    .setParameter(1, ajustementId).setParameter(2, inverse.getLgAJUSTEMENTID()).executeUpdate();
            tracer(RegleAnnulationStock.AJUSTEMENT, ajustementId, inverse.getLgAJUSTEMENTID(), motif, commentaire,
                    lignes.size(), quantite, operateur);
            return new JSONObject().put("success", true).put("inverseId", inverse.getLgAJUSTEMENTID())
                    .put("lignes", lignes.size()).put("msg", "Ajustement annulé : " + lignes.size()
                            + " ligne(s), le stock a été rendu (ajustement inverse créé).");
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "Annulation de l'ajustement " + ajustementId, e);
            contexte.setRollbackOnly();
            return refus("ERREUR", "L'annulation a échoué : rien n'a été modifié. Réessayez.");
        }
    }

    /** Ajustement de la reserve : chaque ligne est retiree (ou rendue) a la reserve par le service de reserve. */
    private JSONObject annulerAjustementReserve(TUser operateur, TAjustement ajustement,
            List<TAjustementDetail> details, Object[] motif, String commentaire) {
        TUser createur = ajustement.getLgUSERID();
        String empl = createur.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        if (!empl.equals(operateur.getLgEMPLACEMENTID().getLgEMPLACEMENTID())) {
            return refus("EMPLACEMENT", "Cet ajustement de réserve a été fait à l'emplacement « "
                    + createur.getLgEMPLACEMENTID().getStrNAME() + " » : annulez-le depuis cet emplacement.");
        }
        List<String> raisons = new ArrayList<>();
        LocalDateTime cloture = ajustement.getDtUPDATED() == null ? LocalDateTime.now()
                : new java.sql.Timestamp(ajustement.getDtUPDATED().getTime()).toLocalDateTime();
        for (TAjustementDetail d : details) {
            TFamille f = d.getLgFAMILLEID();
            String inventaire = inventaireApres(f.getLgFAMILLEID(), empl, cloture);
            if (inventaire != null) {
                raisons.add(RegleAnnulationStock.refusInventaire(texteCourt(f), inventaire));
                continue;
            }
            int reserve = reserveService.stockReserve(operateur, f.getLgFAMILLEID());
            int q = d.getIntNUMBER() == null ? 0 : d.getIntNUMBER();
            if (reserve - q < 0) {
                raisons.add(RegleAnnulationStock.refusStock(texteCourt(f) + " (réserve)", reserve, q));
            }
        }
        if (!raisons.isEmpty()) {
            return refus("REFUS", RegleAnnulationStock.message(raisons));
        }
        Date maintenant = new Date();
        TAjustement inverse = new TAjustement();
        inverse.setLgAJUSTEMENTID(UUID.randomUUID().toString());
        inverse.setLgUSERID(operateur);
        inverse.setStrNAME(StringUtils.left("Annulation de « " + ajustement.getStrNAME() + " »", 100));
        inverse.setStrCOMMENTAIRE(StringUtils.left("Annulation : " + libelleMotif(motif, commentaire), 200));
        inverse.setStrZONE(ajustement.getStrZONE());
        inverse.setDtCREATED(maintenant);
        inverse.setDtUPDATED(maintenant);
        inverse.setStrSTATUT("enable");
        em.persist(inverse);
        int quantite = 0;
        for (TAjustementDetail d : details) {
            TFamille f = d.getLgFAMILLEID();
            int q = d.getIntNUMBER() == null ? 0 : d.getIntNUMBER();
            JSONObject r = reserveService.ajusterReserve(operateur, f.getLgFAMILLEID(), -q,
                    "Annulation : " + libelleMotif(motif, commentaire));
            if (!r.optBoolean("success", false)) {
                contexte.setRollbackOnly();
                return refus("REFUS", RegleAnnulationStock
                        .message(List.of(texteCourt(f) + " : " + r.optString("message", "réserve insuffisante"))));
            }
            TAjustementDetail nd = new TAjustementDetail();
            nd.setLgAJUSTEMENTDETAILID(UUID.randomUUID().toString());
            nd.setLgAJUSTEMENTID(inverse);
            nd.setLgFAMILLEID(f);
            nd.setIntNUMBER(-q);
            nd.setIntNUMBERCURRENTSTOCK(r.optInt("int_AVANT", 0));
            nd.setIntNUMBERAFTERSTOCK(r.optInt("int_APRES", 0));
            nd.setTypeAjustement(d.getTypeAjustement());
            nd.setDtCREATED(maintenant);
            nd.setDtUPDATED(maintenant);
            nd.setStrSTATUT("enable");
            em.persist(nd);
            logService.journaliser(operateur, f.getIntCIP(),
                    "Annulation de l'ajustement RESERVE « " + ajustement.getStrNAME() + " » du produit " + texteCourt(f)
                            + " : quantité rendue [ " + (-q) + " ] (" + libelleMotif(motif, commentaire) + ")",
                    TypeLog.AJUSTEMENT_DE_PRODUIT, f,
                    "Stock réserve : avant " + r.optInt("int_AVANT", 0) + " → après " + r.optInt("int_APRES", 0));
            quantite += Math.abs(q);
        }
        em.flush();
        em.createNativeQuery("UPDATE t_ajustement SET lg_AJUSTEMENT_ORIGINE_ID = ?1 WHERE lg_AJUSTEMENT_ID = ?2")
                .setParameter(1, ajustement.getLgAJUSTEMENTID()).setParameter(2, inverse.getLgAJUSTEMENTID())
                .executeUpdate();
        tracer(RegleAnnulationStock.AJUSTEMENT, ajustement.getLgAJUSTEMENTID(), inverse.getLgAJUSTEMENTID(), motif,
                commentaire, details.size(), quantite, operateur);
        return new JSONObject().put("success", true).put("inverseId", inverse.getLgAJUSTEMENTID())
                .put("lignes", details.size()).put("msg", "Ajustement de réserve annulé : " + details.size()
                        + " ligne(s), la réserve a été rendue (ajustement inverse créé).");
    }

    // ------------------------------------------------------------------ RETOUR FOURNISSEUR

    /** Une ligne de retour prete a etre inversee (controles faits). */
    private static final class LigneRetour {
        TRetourFournisseurDetail detail;
        int quantite;
        TEmplacement emplacement;
        TFamilleStock stock;
        int avant;
        int apres;
    }

    /**
     * Annule un retour valide : le stock revient a l'emplacement d'ou il est sorti, les lots sont rendus, un mouvement
     * 09 de quantite negative est ecrit, le retour et ses lignes passent a « cancel » (hors de l'avoir).
     */
    public JSONObject annulerRetour(TUser operateur, String retourId, String motifId, String commentaire) {
        Object[] motif = motif(motifId, commentaire);
        if (motif == null) {
            return refus("MOTIF",
                    "Choisissez le motif de l'annulation (« Autre » : précisez-le). Rien n'a été modifié.");
        }
        TRetourFournisseur retour = StringUtils.isBlank(retourId) ? null
                : em.find(TRetourFournisseur.class, retourId, LockModeType.PESSIMISTIC_WRITE);
        if (retour == null) {
            return refus("INTROUVABLE", "Retour introuvable : actualisez la liste.");
        }
        Object[] e = (Object[]) em
                .createNativeQuery("SELECT r.str_REF_AVOIR, r.int_AVOIR_HT, r.dt_AVOIR, r.dt_POINTAGE,"
                        + " r.str_PML_STATUT, COALESCE(r.bool_SANS_SORTIE_STOCK, 0),"
                        + " (SELECT COALESCE(SUM(d.int_NUMBER_ANSWER), 0) FROM t_retour_fournisseur_detail d"
                        + "   WHERE d.lg_RETOUR_FRS_ID = r.lg_RETOUR_FRS_ID),"
                        + " (SELECT b.str_STATUT FROM t_bon_livraison b WHERE b.lg_BON_LIVRAISON_ID = r.lg_BON_LIVRAISON_ID)"
                        + " FROM t_retour_fournisseur r WHERE r.lg_RETOUR_FRS_ID = ?1")
                .setParameter(1, retourId).getSingleResult();
        boolean avoir = RegleAnnulationStock.avoirRecu((String) e[0], (Number) e[1], e[2], e[3]);
        boolean reponse = RegleAnnulationStock.reponseFournisseur((String) e[4], ((Number) e[6]).longValue());
        boolean sansSortie = RegleAnnulationStock.vrai(e[5]);
        boolean blRetire = "delete".equals(e[7]);
        List<String> raisons = RegleAnnulationStock.refusRetour(retour.getStrSTATUT(),
                dejaAnnule(RegleAnnulationStock.RETOUR_FRS, retourId), avoir, reponse, blRetire);
        if (!raisons.isEmpty()) {
            return refus("ETAT", RegleAnnulationStock.message(raisons));
        }
        List<TRetourFournisseurDetail> details = em
                .createQuery("SELECT d FROM TRetourFournisseurDetail d WHERE d.lgRETOURFRSID.lgRETOURFRSID = ?1",
                        TRetourFournisseurDetail.class)
                .setParameter(1, retourId).getResultList();
        List<LigneRetour> lignes = new ArrayList<>();
        java.util.Map<String, Integer> courants = new java.util.HashMap<>();
        if (!sansSortie) {
            for (TRetourFournisseurDetail d : details) {
                if (!"enable".equals(d.getStrSTATUT())) {
                    continue;
                }
                TFamille f = d.getLgFAMILLEID();
                List<HMvtProduit> mvts = mouvements(d.getLgRETOURFRSDETAIL(),
                        RegleAnnulationStock.TYPE_RETOUR_FOURNISSEUR);
                if (mvts.isEmpty()) {
                    if (d.getIntNUMBERRETURN() != null && d.getIntNUMBERRETURN() > 0) {
                        raisons.add(texteCourt(f)
                                + " : mouvement d'origine introuvable ; corrigez à la main (ajustement).");
                    }
                    continue; // ligne refusee par le grossiste : rien n'etait sorti
                }
                LigneRetour l = new LigneRetour();
                l.detail = d;
                l.quantite = mvts.stream().mapToInt(h -> h.getQteMvt() == null ? 0 : h.getQteMvt()).sum();
                l.emplacement = mvts.get(0).getEmplacement();
                if (l.quantite <= 0) {
                    continue;
                }
                if (rest.service.impl.retour.RepartitionRetour.borner(d.getIntQTERESERVE(), l.quantite) > 0
                        && !l.emplacement.getLgEMPLACEMENTID()
                                .equals(operateur.getLgEMPLACEMENTID().getLgEMPLACEMENTID())) {
                    raisons.add(texteCourt(f) + " : des boîtes venaient de la réserve de " + l.emplacement.getStrNAME()
                            + " ; ce retour s'annule depuis cet emplacement.");
                    continue;
                }
                String inventaire = inventaireApres(f.getLgFAMILLEID(), l.emplacement.getLgEMPLACEMENTID(),
                        mvts.get(0).getCreatedAt());
                if (inventaire != null) {
                    raisons.add(RegleAnnulationStock.refusInventaire(texteCourt(f), inventaire));
                    continue;
                }
                l.stock = stockVerrouille(f.getLgFAMILLEID(), l.emplacement.getLgEMPLACEMENTID());
                if (l.stock == null) {
                    raisons.add(texteCourt(f) + " : stock introuvable à l'emplacement du retour.");
                    continue;
                }
                l.avant = courants.getOrDefault(l.stock.getLgFAMILLESTOCKID(),
                        l.stock.getIntNUMBERAVAILABLE() == null ? 0 : l.stock.getIntNUMBERAVAILABLE());
                Integer apres = RegleAnnulationStock.stockApres(l.avant, RegleAnnulationStock.TYPE_RETOUR_FOURNISSEUR,
                        l.quantite);
                if (apres == null) {
                    raisons.add(texteCourt(f) + " : stock hors limites.");
                    continue;
                }
                l.apres = apres;
                courants.put(l.stock.getLgFAMILLESTOCKID(), apres);
                lignes.add(l);
            }
        }
        if (!raisons.isEmpty()) {
            return refus("REFUS", RegleAnnulationStock.message(raisons));
        }
        String refBl = retour.getLgBONLIVRAISONID() == null ? null : retour.getLgBONLIVRAISONID().getStrREFLIVRAISON();
        String grossisteId = retour.getLgGROSSISTEID() == null ? null : retour.getLgGROSSISTEID().getLgGROSSISTEID();
        try {
            Date maintenant = new Date();
            int quantite = 0;
            for (LigneRetour l : lignes) {
                TFamille f = l.detail.getLgFAMILLEID();
                l.stock.setIntNUMBERAVAILABLE(l.apres);
                l.stock.setIntNUMBER(l.apres);
                l.stock.setDtUPDATED(maintenant);
                em.merge(l.stock);
                if (l.detail.getLgLOTID() != null) {
                    // lot indique sur la ligne : la validation n'a debite que ce lot, les boites n'y reviennent que la
                    rendreAuxLotsSortis(f.getLgFAMILLEID(), l.detail.getLgLOTID(), null, null, false, l.quantite);
                } else {
                    // sans lot : la validation a debite les lots recus avec le BL, puis les lots numerotes et dates
                    rendreAuxLotsSortis(f.getLgFAMILLEID(), null, refBl, grossisteId, true, l.quantite);
                }
                // la cle des mouvements est unique (pkey_unq) : le mouvement inverse porte la cle prefixee de la ligne
                mouvementProduitService.saveMvtProduit(0, l.detail.getIntPAF(),
                        RegleAnnulationStock.cleMouvementInverse(l.detail.getLgRETOURFRSDETAIL()),
                        RegleAnnulationStock.TYPE_RETOUR_FOURNISSEUR, f, operateur, l.emplacement, RegleAnnulationStock
                                .quantiteMouvementInverse(RegleAnnulationStock.TYPE_RETOUR_FOURNISSEUR, l.quantite),
                        l.avant, l.apres, 0);
                suggestionService.makeSuggestionAuto(l.stock, f);
                logService.journaliser(operateur, f.getIntCIP(),
                        "Annulation du retour fournisseur " + retour.getStrREFRETOURFRS() + " du produit "
                                + texteCourt(f) + " : quantité rendue [ " + l.quantite + " ] ("
                                + libelleMotif(motif, commentaire) + ")",
                        TypeLog.RETOUR_FOURNISSEUR, f, "Stock : avant " + l.avant + " → après " + l.apres);
                quantite += l.quantite;
            }
            /*
             * 28/12 : les boites prises en reserve y retournent, une fois tous les stocks rendus (operateur du meme
             * emplacement : controle plus haut).
             */
            int enReserve = 0;
            for (LigneRetour l : lignes) {
                int part = rest.service.impl.retour.RepartitionRetour.borner(l.detail.getIntQTERESERVE(), l.quantite);
                if (part == 0) {
                    continue;
                }
                em.flush();
                JSONObject transfert = reserveService.deplacerPourRetour(operateur,
                        l.detail.getLgFAMILLEID().getLgFAMILLEID(), part, false,
                        "Annulation du retour fournisseur " + retour.getStrREFRETOURFRS());
                if (!transfert.optBoolean("success", false)) {
                    throw new IllegalStateException("Reserve non rendue : " + transfert.optString("message"));
                }
                enReserve += part;
            }
            for (TRetourFournisseurDetail d : details) {
                d.setStrSTATUT(STATUT_ANNULE);
                d.setDtUPDATED(maintenant);
                em.merge(d);
            }
            retour.setStrSTATUT(STATUT_ANNULE);
            retour.setDtUPDATED(maintenant);
            em.merge(retour);
            /* livre non facture (25/12) : une reprise annulee remet ses boites a regulariser */
            rest.service.impl.achats.LivreNonFactureService.retourAnnule(em, retourId, operateur.getLgUSERID());
            RetourEtats.tracer(em, retourId, ACTION_ANNULATION, StringUtils.left(libelleMotif(motif, commentaire), 500),
                    operateur.getLgUSERID());
            tracer(RegleAnnulationStock.RETOUR_FRS, retourId, null, motif, commentaire, lignes.size(), quantite,
                    operateur);
            return new JSONObject().put("success", true).put("lignes", lignes.size()).put("quantite", quantite).put(
                    "msg",
                    sansSortie ? "Retour annulé (retour des manquants : aucun stock à rendre)."
                            : "Retour annulé : " + quantite + " boîte(s) rendue(s) au stock"
                                    + (enReserve > 0 ? ", dont " + enReserve + " en réserve" : "") + ".");
        } catch (RuntimeException ex) {
            LOG.log(Level.SEVERE, "Annulation du retour " + retourId, ex);
            contexte.setRollbackOnly();
            return refus("ERREUR", "L'annulation a échoué : rien n'a été modifié. Réessayez.");
        }
    }

    /**
     * Suppression d'un retour qui n'est pas encore sorti du stock (en saisie, en attente, refuse) : comme l'ancien
     * ecran (statut delete, lignes comprises), avec controle de l'etat cote serveur. Un retour valide s'annule.
     */
    public JSONObject supprimerRetour(TUser operateur, String retourId) {
        TRetourFournisseur retour = StringUtils.isBlank(retourId) ? null
                : em.find(TRetourFournisseur.class, retourId, LockModeType.PESSIMISTIC_WRITE);
        if (retour == null) {
            return refus("INTROUVABLE", "Retour introuvable : actualisez la liste.");
        }
        if (!RetourEtats.peutModifierLignes(retour.getStrSTATUT()) || STATUT_ANNULE.equals(retour.getStrSTATUT())
                || "delete".equals(retour.getStrSTATUT())) {
            return refus("ETAT", "enable".equals(retour.getStrSTATUT())
                    ? "Ce retour est validé : le stock est déjà sorti. Annulez-le (le stock sera rendu) au lieu de le supprimer."
                    : "Ce retour ne se supprime plus (" + RetourEtats.libelle(retour.getStrSTATUT()) + ").");
        }
        Date maintenant = new Date();
        em.createQuery("UPDATE TRetourFournisseurDetail d SET d.strSTATUT = 'delete', d.dtUPDATED = ?1"
                + " WHERE d.lgRETOURFRSID.lgRETOURFRSID = ?2").setParameter(1, maintenant).setParameter(2, retourId)
                .executeUpdate();
        retour.setStrSTATUT("delete");
        retour.setDtUPDATED(maintenant);
        em.merge(retour);
        RetourEtats.tracer(em, retourId, "SUPPRESSION", null, operateur.getLgUSERID());
        return new JSONObject().put("success", true).put("msg", "Retour supprimé (rien n'était sorti du stock).");
    }
}
