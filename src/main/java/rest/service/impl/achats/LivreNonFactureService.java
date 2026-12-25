package rest.service.impl.achats;

import commonTasks.dto.Params;
import dal.MvtTransaction;
import dal.TBonLivraison;
import dal.TBonLivraisonDetail;
import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TGrossiste;
import dal.TMotifRetour;
import dal.TRetourFournisseur;
import dal.TRetourFournisseurDetail;
import dal.TUser;
import dal.enumeration.TypeLog;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import javax.annotation.Resource;
import javax.ejb.EJB;
import javax.ejb.SessionContext;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.LogService;
import rest.service.MvtProduitService;
import rest.service.TransactionService;
import rest.service.impl.HorlogeVeille;
import rest.service.impl.RetourEtats;
import util.Constant;
import util.DateConverter;

/**
 * Livre non facture (regles du 25/12, calculs dans {@link LivreNonFacture}).
 * <ul>
 * <li>declaration sur la ligne d'un BL ouvert : le montant du BL ne compte plus ces boites ;</li>
 * <li>facture recue : un BL de regularisation, a la date de la facture et sans ligne de produit. Les etats d'achats, la
 * TVA deductible et les reglements le lisent donc au mois de la facture, le BL d'origine ne change pas ;</li>
 * <li>reprise par le grossiste : retour fournisseur valide a valeur nulle (rien n'a ete facture, donc pas
 * d'avoir).</li>
 * </ul>
 */
@Stateless
public class LivreNonFactureService {

    static final String FACTURE = "FACTURE";
    static final String REPRISE = "REPRISE";
    private static final String MOTIF_LIVRE_NON_FACTURE = "05";
    private static final int REF_MAX = 20;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @Resource
    private SessionContext contexte;
    @EJB
    private MvtProduitService mvtProduitService;
    @EJB
    private TransactionService transactionService;
    @EJB
    private LogService logService;
    @EJB
    private HorlogeVeille horlogeVeille;

    /* ---------------------------------------------------------------- declaration */

    public JSONObject declarer(String detailId, Integer quantite, TUser user) {
        TBonLivraisonDetail d = detailId == null ? null : em.find(TBonLivraisonDetail.class, detailId);
        if (d == null) {
            return refus("Ligne du bon introuvable.");
        }
        TBonLivraison bon = em.find(TBonLivraison.class, d.getLgBONLIVRAISONID().getLgBONLIVRAISONID(),
                LockModeType.PESSIMISTIC_WRITE);
        em.refresh(bon);
        if (!Constant.STATUT_ENABLE.equals(bon.getStrSTATUT())) {
            return refus("Ce bon est déjà entré en stock : la quantité non facturée ne change plus.");
        }
        if (quantite == null) {
            return refus("Quantité non facturée invalide.");
        }
        int commandee = zero(d.getIntQTECMDE());
        String motif = LivreNonFacture.refusQuantite(quantite, commandee);
        if (motif != null) {
            return refus(motif);
        }
        int prix = zero(d.getIntPAF());
        Object[] avant = declaration(detailId);
        int quantiteAvant = avant == null ? 0 : entier(avant[1]);
        int htAvant = zero(bon.getIntMHT());
        int tvaAvant = zero(bon.getIntTVA());
        Integer resteAvant = bon.getIntMONTANTRESTANT();
        if (quantite != quantiteAvant) {
            /* on repart du montant d'avant toute declaration sur cette ligne */
            int ht = htAvant + (avant == null ? 0 : entier(avant[2]));
            int tva = tvaAvant + (avant == null ? 0 : entier(avant[3]));
            long lignes = montantLignes(bon.getLgBONLIVRAISONID())
                    + fileupload.FraisExpedition.duBon(em, bon.getLgBONLIVRAISONID());
            long sans = lignes + (long) quantiteAvant * prix;
            int htRetire = LivreNonFacture.htARetirer(ht, sans, (long) quantite * prix);
            int tvaRetiree = LivreNonFacture.tvaARetirer(tva, htRetire, tauxTva(d.getLgFAMILLEID()));
            bon.setIntMHT(ht - htRetire);
            bon.setIntTVA(tva - tvaRetiree);
            bon.setIntHTTC(bon.getIntMHT() + bon.getIntTVA());
            Object[] reglement = ModificationBl.reglement(bon.getIntHTTC(), bon.getIntMONTANTREGLE(), bon.getSTATUS(),
                    resteAvant);
            bon.setIntMONTANTRESTANT((Integer) reglement[0]);
            bon.setSTATUS((String) reglement[1]);
            em.flush();
            if (quantite == 0) {
                em.createNativeQuery("DELETE FROM t_bl_non_facture WHERE detail_id = ?1").setParameter(1, detailId)
                        .executeUpdate();
            } else {
                em.createNativeQuery("INSERT INTO t_bl_non_facture (id, detail_id, bl_id, quantite, prix_prevu,"
                        + " ht_retire, tva_retiree, user_id, created_at, updated_at)"
                        + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NOW(), NOW()) ON DUPLICATE KEY UPDATE"
                        + " quantite = VALUES(quantite), prix_prevu = VALUES(prix_prevu), ht_retire = VALUES(ht_retire),"
                        + " tva_retiree = VALUES(tva_retiree), user_id = VALUES(user_id), updated_at = NOW()")
                        .setParameter(1, UUID.randomUUID().toString()).setParameter(2, detailId)
                        .setParameter(3, bon.getLgBONLIVRAISONID()).setParameter(4, quantite).setParameter(5, prix)
                        .setParameter(6, htRetire).setParameter(7, tvaRetiree).setParameter(8, user.getLgUSERID())
                        .executeUpdate();
            }
            TFamille f = d.getLgFAMILLEID();
            logService.updateItem(user, bon.getStrREFLIVRAISON(),
                    StringUtils.left("BL " + bon.getStrREFLIVRAISON() + " : " + f.getIntCIP() + " " + f.getStrNAME()
                            + ", boîtes livrées non facturées " + quantiteAvant + " → " + quantite + ", HT " + htAvant
                            + " → " + bon.getIntMHT(), 250),
                    TypeLog.MODIFICATION_BL, bon);
        }
        return new JSONObject().put("success", true).put("nonFacturee", quantite).put("ht", bon.getIntMHT())
                .put("tva", bon.getIntTVA()).put("ttc", bon.getIntHTTC())
                .put("dejaExclu", quantite > 0 && htAvant == bon.getIntMHT() && quantite != quantiteAvant);
    }

    private Object[] declaration(String detailId) {
        List<?> l = em.createNativeQuery("SELECT id, quantite, ht_retire, tva_retiree FROM t_bl_non_facture"
                + " WHERE detail_id = ?1 FOR UPDATE").setParameter(1, detailId).getResultList();
        return l.isEmpty() ? null : (Object[]) l.get(0);
    }

    /** Montant des lignes du BL, boites non facturees exclues. */
    private long montantLignes(String blId) {
        return ((Number) em
                .createNativeQuery("SELECT IFNULL(SUM(d.int_PAF * (d.int_QTE_CMDE - IFNULL(n.quantite, 0))), 0)"
                        + " FROM t_bon_livraison_detail d LEFT JOIN t_bl_non_facture n"
                        + " ON n.detail_id = d.lg_BON_LIVRAISON_DETAIL WHERE d.lg_BON_LIVRAISON_ID = ?1")
                .setParameter(1, blId).getSingleResult()).longValue();
    }

    private static int tauxTva(TFamille f) {
        return f == null || f.getLgCODETVAID() == null ? 0 : zero(f.getLgCODETVAID().getIntVALUE());
    }

    /* ---------------------------------------------------------------- appels des autres services */

    /** Boites non facturees par ligne d'un BL. */
    public static Map<String, Integer> quantites(EntityManager em, String blId) {
        Map<String, Integer> m = new HashMap<>();
        for (Object o : em.createNativeQuery("SELECT detail_id, quantite FROM t_bl_non_facture WHERE bl_id = ?1")
                .setParameter(1, blId).getResultList()) {
            Object[] r = (Object[]) o;
            m.put((String) r[0], entier(r[1]));
        }
        return m;
    }

    /** Changement de prix d'une ligne de BL ouvert : le prix prevu et le montant retire suivent. */
    public static void prixChange(EntityManager em, String detailId, int prix) {
        em.createNativeQuery("UPDATE t_bl_non_facture SET ht_retire = IF(ht_retire = 0, 0, quantite * ?1),"
                + " prix_prevu = ?1, updated_at = NOW() WHERE detail_id = ?2").setParameter(1, prix)
                .setParameter(2, detailId).executeUpdate();
    }

    /** Entree en stock : seules les boites vraiment entrees sont a regulariser. A appeler apres un flush. */
    public static void entreeEnStock(EntityManager em, String blId) {
        em.createNativeQuery("UPDATE t_bl_non_facture n JOIN t_bon_livraison_detail d"
                + " ON d.lg_BON_LIVRAISON_DETAIL = n.detail_id"
                + " SET n.quantite_entree = LEAST(n.quantite, GREATEST(0, IFNULL(d.int_QTE_RECUE, 0))),"
                + " n.prix_prevu = IFNULL(d.int_PAF, 0), n.updated_at = NOW() WHERE n.bl_id = ?1").setParameter(1, blId)
                .executeUpdate();
    }

    /** BL cree par une facture recue (sans ligne de produit). */
    public static boolean estRegularisation(EntityManager em, String blId) {
        return !em.createNativeQuery("SELECT id FROM t_bl_non_facture_operation WHERE bl_facture_id = ?1 LIMIT 1")
                .setParameter(1, blId).getResultList().isEmpty();
    }

    /** Refus de l'annulation complete d'un BL, ou null. */
    public static String refusAnnulationBl(EntityManager em, String blId) {
        if (estRegularisation(em, blId)) {
            return "Cette facture régularise des produits livrés non facturés : annulez-la depuis le menu"
                    + " « Livré non facturé ».";
        }
        boolean engage = !em
                .createNativeQuery("SELECT o.id FROM t_bl_non_facture_operation o JOIN t_bl_non_facture n"
                        + " ON n.id = o.ligne_id WHERE n.bl_id = ?1 AND o.annule_le IS NULL LIMIT 1")
                .setParameter(1, blId).getResultList().isEmpty();
        return engage ? "Des produits non facturés de ce BL ont déjà été facturés ou repris : annulez d'abord ces"
                + " opérations depuis le menu « Livré non facturé »." : null;
    }

    /** Un retour annule (stock rendu) remet ses boites a regulariser. */
    public static void retourAnnule(EntityManager em, String retourId, String userId) {
        em.createNativeQuery("UPDATE t_bl_non_facture_operation SET annule_le = NOW(), annule_par = ?1"
                + " WHERE retour_id = ?2 AND annule_le IS NULL").setParameter(1, userId).setParameter(2, retourId)
                .executeUpdate();
    }

    /** Retour cree par une reprise : jamais d'avoir. */
    public static boolean estReprise(EntityManager em, String retourId) {
        return !em.createNativeQuery("SELECT id FROM t_bl_non_facture_operation WHERE retour_id = ?1 LIMIT 1")
                .setParameter(1, retourId).getResultList().isEmpty();
    }

    /* ---------------------------------------------------------------- listes */

    private static final String CUMULS = " LEFT JOIN (SELECT ligne_id, SUM(IF(type = 'FACTURE', quantite, 0)) AS facturee,"
            + " SUM(IF(type = 'REPRISE', quantite, 0)) AS reprise FROM t_bl_non_facture_operation"
            + " WHERE annule_le IS NULL GROUP BY ligne_id) c ON c.ligne_id = n.id";
    private static final String RESTE = "(n.quantite_entree - IFNULL(c.facturee, 0) - IFNULL(c.reprise, 0))";
    private static final String FROM = " FROM t_bl_non_facture n"
            + " JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = n.bl_id AND b.str_STATUT = 'is_Closed'"
            + " JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = n.detail_id"
            + " JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
            + " JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
            + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
            + " LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID" + CUMULS;

    /** Boites encore a regulariser, les plus anciennes d'abord ; totaux sur toute la liste filtree. */
    public JSONObject aRegulariser(String grossisteId, String recherche, int start, int limit, String emplacementId) {
        String ou = " WHERE " + RESTE + " > 0" + (StringUtils.isBlank(grossisteId) ? "" : " AND g.lg_GROSSISTE_ID = :g")
                + filtre(recherche, "b.str_REF_LIVRAISON");
        Query somme = em.createNativeQuery("SELECT COUNT(*), IFNULL(SUM(" + RESTE + "), 0), IFNULL(SUM(" + RESTE
                + " * n.prix_prevu), 0)" + FROM + ou);
        parametrer(somme, grossisteId, recherche);
        Object[] s = (Object[]) somme.getSingleResult();
        Query q = em.createNativeQuery("SELECT n.id, b.str_REF_LIVRAISON, DATE_FORMAT(b.dt_DATE_LIVRAISON, '%d/%m/%Y'),"
                + " DATEDIFF(CURDATE(), b.dt_DATE_LIVRAISON), g.lg_GROSSISTE_ID, g.str_LIBELLE, f.int_CIP, f.str_NAME,"
                + " n.quantite_entree, IFNULL(c.facturee, 0), IFNULL(c.reprise, 0), " + RESTE + ", n.prix_prevu,"
                + " IFNULL(t.int_VALUE, 0), IFNULL((SELECT SUM(x.int_NUMBER_AVAILABLE) FROM t_famille_stock x"
                + " WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = :e AND x.str_STATUT = 'enable'), 0)"
                + FROM + ou + " ORDER BY b.dt_DATE_LIVRAISON, g.str_LIBELLE, f.str_NAME, n.id");
        parametrer(q, grossisteId, recherche);
        q.setParameter("e", emplacementId);
        JSONArray data = new JSONArray();
        for (Object o : q.setFirstResult(Math.max(0, start)).setMaxResults(limit > 0 ? limit : 20).getResultList()) {
            Object[] r = (Object[]) o;
            data.put(new JSONObject().put("id", r[0]).put("refBl", r[1]).put("dateBl", r[2]).put("jours", entier(r[3]))
                    .put("grossisteId", r[4]).put("grossiste", r[5]).put("cip", r[6]).put("nom", r[7])
                    .put("quantite", entier(r[8])).put("facturee", entier(r[9])).put("reprise", entier(r[10]))
                    .put("reste", entier(r[11])).put("prixPrevu", entier(r[12])).put("tauxTva", entier(r[13]))
                    .put("stock", entier(r[14])).put("valeur", (long) entier(r[11]) * entier(r[12])));
        }
        return new JSONObject().put("success", true).put("total", entier(s[0]))
                .put("boites", ((Number) s[1]).longValue()).put("valeur", ((Number) s[2]).longValue())
                .put("data", data);
    }

    /** Factures recues et reprises, les plus recentes d'abord, operations annulees comprises. */
    public JSONObject operations(String grossisteId, String recherche, int start, int limit) {
        String from = " FROM t_bl_non_facture_operation p JOIN t_bl_non_facture n ON n.id = p.ligne_id"
                + " JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = n.bl_id"
                + " JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = n.detail_id"
                + " JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
                + " JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                + " LEFT JOIN t_bon_livraison r ON r.lg_BON_LIVRAISON_ID = p.bl_facture_id"
                + " LEFT JOIN t_retour_fournisseur v ON v.lg_RETOUR_FRS_ID = p.retour_id WHERE 1 = 1"
                + (StringUtils.isBlank(grossisteId) ? "" : " AND g.lg_GROSSISTE_ID = :g")
                + filtre(recherche, "CONCAT_WS(' ', b.str_REF_LIVRAISON, r.str_REF_LIVRAISON, v.str_REF_RETOUR_FRS)");
        Query compte = em.createNativeQuery("SELECT COUNT(*)" + from);
        parametrer(compte, grossisteId, recherche);
        Query q = em.createNativeQuery("SELECT p.id, p.type, DATE_FORMAT(p.created_at, '%d/%m/%Y %H:%i'),"
                + " IFNULL(r.str_REF_LIVRAISON, v.str_REF_RETOUR_FRS), DATE_FORMAT(r.dt_DATE_LIVRAISON, '%d/%m/%Y'),"
                + " b.str_REF_LIVRAISON, g.str_LIBELLE, f.int_CIP, f.str_NAME, p.quantite, p.prix_prevu, p.prix,"
                + " p.bl_facture_id, p.annule_le IS NOT NULL" + from + " ORDER BY p.created_at DESC, p.id");
        parametrer(q, grossisteId, recherche);
        JSONArray data = new JSONArray();
        for (Object o : q.setFirstResult(Math.max(0, start)).setMaxResults(limit > 0 ? limit : 20).getResultList()) {
            Object[] r = (Object[]) o;
            data.put(new JSONObject().put("id", r[0]).put("type", r[1]).put("faitLe", r[2]).put("reference", r[3])
                    .put("dateFacture", r[4]).put("refBl", r[5]).put("grossiste", r[6]).put("cip", r[7])
                    .put("nom", r[8]).put("quantite", entier(r[9])).put("prixPrevu", entier(r[10]))
                    .put("prix", entier(r[11])).put("montant", (long) entier(r[9]) * entier(r[11]))
                    .put("factureId", r[12]).put("annule", entier(r[13]) == 1));
        }
        return new JSONObject().put("success", true).put("total", entier(compte.getSingleResult())).put("data", data);
    }

    /** Grossistes ayant au moins une ligne declaree (filtre de l'ecran). */
    public JSONObject grossistes() {
        JSONArray data = new JSONArray();
        for (Object o : em.createNativeQuery("SELECT DISTINCT g.lg_GROSSISTE_ID, g.str_LIBELLE FROM t_bl_non_facture n"
                + " JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = n.bl_id JOIN t_order o"
                + " ON o.lg_ORDER_ID = b.lg_ORDER_ID JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                + " ORDER BY g.str_LIBELLE").getResultList()) {
            Object[] r = (Object[]) o;
            data.put(new JSONObject().put("id", r[0]).put("libelle", r[1]));
        }
        return new JSONObject().put("success", true).put("data", data);
    }

    private static String filtre(String recherche, String reference) {
        return StringUtils.isBlank(recherche) ? ""
                : " AND (" + reference + " LIKE :r OR f.int_CIP LIKE :r OR f.str_NAME LIKE :r)";
    }

    private static void parametrer(Query q, String grossisteId, String recherche) {
        if (StringUtils.isNotBlank(grossisteId)) {
            q.setParameter("g", grossisteId);
        }
        if (StringUtils.isNotBlank(recherche)) {
            q.setParameter("r",
                    "%" + recherche.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
        }
    }

    /* ---------------------------------------------------------------- facture recue */

    /** Une ligne demandee, relue et verrouillee. */
    private static final class Ligne {
        String id;
        TBonLivraisonDetail detail;
        TBonLivraison bon;
        int quantite;
        int prix;
        int prixPrevu;
        int entree;
        int reste;
    }

    /** Corps : {reference, date, tva, lignes : [{id, quantite, prix}]}. */
    public JSONObject facturer(JSONObject corps, TUser user) {
        String ref = StringUtils.upperCase(StringUtils.trimToEmpty(corps.optString("reference")),
                java.util.Locale.FRENCH);
        if (ref.isEmpty() || ref.length() > REF_MAX) {
            return refus("Numéro de facture obligatoire (" + REF_MAX + " caractères au plus).");
        }
        String caracteres = fileupload.RegleNumeroBl.refusCaracteres(ref);
        if (caracteres != null) {
            return refus(caracteres);
        }
        LocalDate date = util.horloge.DatesFutures.jour(corps.optString("date"));
        if (date == null) {
            return refus("Date de la facture obligatoire.");
        }
        String future = util.horloge.DatesFutures.refusJour(date, horlogeVeille.maintenantReel().toLocalDate(),
                "facture");
        if (future != null) {
            return refus(future);
        }
        Integer tva = montant(corps, "tva");
        if (tva == null) {
            return refus("TVA de la facture obligatoire (0 si aucune).");
        }
        List<Ligne> lignes = new ArrayList<>();
        String motif = lire(corps.optJSONArray("lignes"), true, lignes);
        if (motif != null) {
            return refus(motif);
        }
        TGrossiste grossiste = lignes.get(0).bon.getLgORDERID().getLgGROSSISTEID();
        long ht = 0;
        for (Ligne l : lignes) {
            if (!grossiste.equals(l.bon.getLgORDERID().getLgGROSSISTEID())) {
                return refus("Une facture ne concerne qu'un seul grossiste.");
            }
            if (l.bon.getDtDATELIVRAISON() != null && date.isBefore(
                    new java.sql.Timestamp(l.bon.getDtDATELIVRAISON().getTime()).toLocalDateTime().toLocalDate())) {
                return refus("La facture est datée avant le BL " + l.bon.getStrREFLIVRAISON() + ".");
            }
            ht += (long) l.quantite * l.prix;
        }
        if (ht + tva > Integer.MAX_VALUE) {
            return refus("Montant de la facture trop grand.");
        }
        /* meme verrou que la creation d'un BL : deux pieces ne prennent pas le meme numero en meme temps */
        em.createNativeQuery("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE lg_GROSSISTE_ID = ?1 FOR UPDATE")
                .setParameter(1, grossiste.getLgGROSSISTEID()).getResultList();
        if (!em.createNativeQuery("SELECT b.lg_BON_LIVRAISON_ID FROM t_bon_livraison b JOIN t_order o"
                + " ON o.lg_ORDER_ID = b.lg_ORDER_ID WHERE o.lg_GROSSISTE_ID = ?1 AND b.str_STATUT <> ?2"
                + " AND UPPER(TRIM(b.str_REF_LIVRAISON)) = ?3 LIMIT 1").setParameter(1, grossiste.getLgGROSSISTEID())
                .setParameter(2, Constant.STATUT_DELETE).setParameter(3, ref).getResultList().isEmpty()) {
            return refus("Le numéro " + ref + " est déjà celui d'un BL ou d'une facture de ce grossiste.");
        }
        TBonLivraison piece = new TBonLivraison(UUID.randomUUID().toString());
        piece.setStrREFLIVRAISON(ref);
        piece.setDtDATELIVRAISON(java.sql.Timestamp.valueOf(date.atStartOfDay()));
        piece.setIntMHT((int) ht);
        piece.setIntTVA(tva);
        piece.setIntHTTC((int) ht + tva);
        piece.setLgORDERID(lignes.get(0).bon.getLgORDERID());
        piece.setLgUSERID(em.find(TUser.class, user.getLgUSERID()));
        piece.setStrSTATUT(Constant.STATUT_IS_CLOSED);
        piece.setDtCREATED(new Date());
        piece.setDtUPDATED(piece.getDtCREATED());
        em.persist(piece);
        transactionService.addTransactionBL(user, piece);
        em.flush();
        for (Ligne l : lignes) {
            boolean[] corriges = corrigerPrix(l, grossiste, l.prixPrevu, l.prix,
                    l.entree == zero(l.detail.getIntQTECMDE()) && l.quantite == l.entree, true);
            em.flush();
            tracerOperation(l, FACTURE, l.prix, piece.getLgBONLIVRAISONID(), null, corriges, user);
        }
        logService.updateItem(user, ref,
                "Facture " + ref + " reçue pour " + lignes.size() + " ligne(s) livrée(s) non facturée(s), HT " + ht,
                TypeLog.MODIFICATION_BL, piece);
        return new JSONObject().put("success", true).put("factureId", piece.getLgBONLIVRAISONID()).put("ht", ht)
                .put("tva", tva).put("ttc", ht + tva);
    }

    /**
     * Prix facture different du prix prevu (regle 3) : la ligne du BL si elle etait entierement non facturee et l'est
     * en une fois, la valeur du stock (prix d'achat de la fiche s'il est toujours le prix prevu, et prix moyen). Les
     * ventes ne sont pas touchees. A l'annulation d'une facture, seuls les prix qu'elle avait corriges reviennent.
     */
    private boolean[] corrigerPrix(Ligne l, TGrossiste grossiste, int ancien, int nouveau, boolean corrigerLigne,
            boolean corrigerFiche) {
        boolean[] r = new boolean[2];
        if (ancien == nouveau) {
            return r;
        }
        TFamille f = em.find(TFamille.class, l.detail.getLgFAMILLEID().getLgFAMILLEID(),
                LockModeType.PESSIMISTIC_WRITE);
        em.refresh(f);
        if (corrigerLigne) {
            l.detail.setIntPAF(nouveau);
            r[0] = true;
        }
        int stock = ((Number) em
                .createNativeQuery("SELECT IFNULL(SUM(int_NUMBER_AVAILABLE), 0) FROM t_famille_stock"
                        + " WHERE lg_FAMILLE_ID = ?1 AND lg_EMPLACEMENT_ID = ?2 AND str_STATUT = 'enable'")
                .setParameter(1, f.getLgFAMILLEID())
                .setParameter(2, l.bon.getLgUSERID().getLgEMPLACEMENTID().getLgEMPLACEMENTID()).getSingleResult())
                        .intValue();
        if (f.getDblPRIXMOYENPONDERE() != null) {
            f.setDblPRIXMOYENPONDERE(
                    LivreNonFacture.prixMoyenApres(stock, f.getDblPRIXMOYENPONDERE(), l.quantite, ancien, nouveau));
        }
        if (corrigerFiche && zero(f.getIntPAF()) == ancien) {
            f.setIntPAF(nouveau);
            f.setIntPAT(nouveau);
            Integer marque = rest.service.impl.TauxMarque.calculer(f.getIntPRICE(), f.getIntPAF());
            if (marque != null) {
                f.setIntTAUXMARQUE(marque);
            }
            for (TFamilleGrossiste fg : em
                    .createQuery(
                            "SELECT o FROM TFamilleGrossiste o WHERE o.lgFAMILLEID.lgFAMILLEID = ?1"
                                    + " AND o.lgGROSSISTEID.lgGROSSISTEID = ?2 AND o.intPAF = ?3",
                            TFamilleGrossiste.class)
                    .setParameter(1, f.getLgFAMILLEID()).setParameter(2, grossiste.getLgGROSSISTEID())
                    .setParameter(3, ancien).getResultList()) {
                fg.setIntPAF(nouveau);
            }
            r[1] = true;
        }
        f.setDtUPDATED(new Date());
        return r;
    }

    /** Facture saisie par erreur : la piece sort des achats, ses boites redeviennent a regulariser. */
    public JSONObject annulerFacture(String factureId, TUser user) {
        TBonLivraison piece = StringUtils.isBlank(factureId) ? null
                : em.find(TBonLivraison.class, factureId, LockModeType.PESSIMISTIC_WRITE);
        if (piece == null || !estRegularisation(em, factureId)) {
            return refus("Facture introuvable : actualisez la liste.");
        }
        em.refresh(piece);
        if (Constant.STATUT_DELETE.equals(piece.getStrSTATUT())) {
            return refus("Cette facture est déjà annulée.");
        }
        if (zero(piece.getIntMONTANTREGLE()) > 0) {
            return refus("Cette facture est déjà réglée, en tout ou partie : annulez d'abord son règlement.");
        }
        List<?> ops = em
                .createNativeQuery("SELECT p.id, p.ligne_id, p.quantite, p.prix_prevu, p.prix, p.ligne_corrigee,"
                        + " p.fiche_corrigee, n.detail_id FROM t_bl_non_facture_operation p JOIN t_bl_non_facture n"
                        + " ON n.id = p.ligne_id WHERE p.bl_facture_id = ?1 AND p.annule_le IS NULL ORDER BY n.id FOR UPDATE")
                .setParameter(1, factureId).getResultList();
        TGrossiste grossiste = piece.getLgORDERID().getLgGROSSISTEID();
        for (Object o : ops) {
            Object[] r = (Object[]) o;
            Ligne l = new Ligne();
            l.detail = em.find(TBonLivraisonDetail.class, (String) r[7]);
            l.bon = l.detail.getLgBONLIVRAISONID();
            l.quantite = entier(r[2]);
            corrigerPrix(l, grossiste, entier(r[4]), entier(r[3]), entier(r[5]) == 1, entier(r[6]) == 1);
            em.flush();
        }
        em.createNativeQuery("UPDATE t_bl_non_facture_operation SET annule_le = NOW(), annule_par = ?1"
                + " WHERE bl_facture_id = ?2 AND annule_le IS NULL").setParameter(1, user.getLgUSERID())
                .setParameter(2, factureId).executeUpdate();
        piece.setStrSTATUT(Constant.STATUT_DELETE);
        piece.setSTATUS(Constant.STATUT_DELETE);
        piece.setDtUPDATED(new Date());
        em.createQuery("SELECT o FROM MvtTransaction o WHERE o.pkey = ?1", MvtTransaction.class)
                .setParameter(1, factureId).getResultList().forEach(em::remove);
        logService.updateItem(user, piece.getStrREFLIVRAISON(),
                "Facture " + piece.getStrREFLIVRAISON() + " annulée : ses produits redeviennent à régulariser",
                TypeLog.MODIFICATION_BL, piece);
        return new JSONObject().put("success", true);
    }

    /* ---------------------------------------------------------------- reprise */

    /** Corps : {lignes : [{id, quantite}]}. Un retour fournisseur par BL ; tout ou rien. */
    public JSONObject reprendre(JSONObject corps, TUser user) {
        List<Ligne> lignes = new ArrayList<>();
        String motif = lire(corps.optJSONArray("lignes"), false, lignes);
        if (motif != null) {
            return refus(motif);
        }
        String emplacement = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        Map<String, Integer> stocks = new HashMap<>();
        Map<String, List<Ligne>> parBl = new LinkedHashMap<>();
        for (Ligne l : lignes) {
            TFamille f = l.detail.getLgFAMILLEID();
            Integer stock = stocks.get(f.getLgFAMILLEID());
            if (stock == null) {
                List<?> s = em
                        .createNativeQuery("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = ?1"
                                + " AND lg_EMPLACEMENT_ID = ?2 AND str_STATUT = 'enable' LIMIT 1 FOR UPDATE")
                        .setParameter(1, f.getLgFAMILLEID()).setParameter(2, emplacement).getResultList();
                stock = s.isEmpty() ? 0 : entier(s.get(0));
            }
            if (l.quantite > LivreNonFacture.reprenable(l.reste, stock)) {
                return refus(f.getIntCIP() + " " + f.getStrNAME() + " : " + StringUtils.defaultIfBlank(
                        LivreNonFacture.messageReprise(l.reste, stock), l.reste + " boîte(s) au plus."));
            }
            stocks.put(f.getLgFAMILLEID(), stock - l.quantite);
            parBl.computeIfAbsent(l.bon.getLgBONLIVRAISONID(), k -> new ArrayList<>()).add(l);
        }
        TMotifRetour motifRetour = em.find(TMotifRetour.class, MOTIF_LIVRE_NON_FACTURE);
        JSONArray retours = new JSONArray();
        for (List<Ligne> duBl : parBl.values()) {
            TBonLivraison bon = duBl.get(0).bon;
            TRetourFournisseur retour = new TRetourFournisseur(UUID.randomUUID().toString());
            retour.setDtCREATED(new Date());
            retour.setDtDATE(retour.getDtCREATED());
            retour.setDtUPDATED(retour.getDtCREATED());
            retour.setLgUSERID(user);
            retour.setDlAMOUNT(0.0);
            retour.setStrREFRETOURFRS(DateConverter.getShortId(8));
            retour.setStrCOMMENTAIRE("Reprise de produits livrés non facturés (sans avoir)");
            retour.setStrREPONSEFRS("");
            retour.setLgBONLIVRAISONID(bon);
            retour.setLgGROSSISTEID(bon.getLgORDERID().getLgGROSSISTEID());
            retour.setStrSTATUT(RetourEtats.EN_ATTENTE);
            em.persist(retour);
            for (Ligne l : duBl) {
                TRetourFournisseurDetail d = new TRetourFournisseurDetail(UUID.randomUUID().toString());
                d.setLgRETOURFRSID(retour);
                d.setBonLivraisonDetail(l.detail);
                d.setLgFAMILLEID(l.detail.getLgFAMILLEID());
                d.setLgMOTIFRETOUR(motifRetour != null ? motifRetour : em.find(TMotifRetour.class, "01"));
                d.setIntNUMBERRETURN(l.quantite);
                d.setIntNUMBERANSWER(0);
                d.setIntPAF(0); // jamais facture : la valeur du retour est nulle
                d.setIntSTOCK(stocks.get(l.detail.getLgFAMILLEID().getLgFAMILLEID()) + l.quantite);
                d.setStrSTATUT(DateConverter.STATUT_PROCESS);
                d.setDtCREATED(new Date());
                d.setDtUPDATED(d.getDtCREATED());
                em.persist(d);
            }
            em.flush();
            Params p = new Params();
            p.setRef(retour.getLgRETOURFRSID());
            p.setOperateur(user);
            p.setDescription(retour.getStrCOMMENTAIRE());
            p.setRefTwo("");
            JSONObject valide = mvtProduitService.validerRetourFournisseur(p);
            if (!valide.optBoolean("success")) {
                contexte.setRollbackOnly();
                return refus(valide.optString("msg", "Reprise impossible : rien n'est sorti du stock."));
            }
            em.flush();
            for (Ligne l : duBl) {
                tracerOperation(l, REPRISE, 0, null, retour.getLgRETOURFRSID(), new boolean[2], user);
            }
            retours.put(retour.getStrREFRETOURFRS());
        }
        return new JSONObject().put("success", true).put("retours", retours);
    }

    /* ---------------------------------------------------------------- outils */

    /** Lit et verrouille les lignes demandees (dans l'ordre des identifiants : pas d'interblocage). */
    private String lire(JSONArray demandees, boolean avecPrix, List<Ligne> lignes) {
        if (demandees == null || demandees.length() == 0) {
            return "Cochez au moins une ligne.";
        }
        Map<String, JSONObject> parId = new java.util.TreeMap<>();
        for (int i = 0; i < demandees.length(); i++) {
            JSONObject j = demandees.optJSONObject(i);
            if (j == null || StringUtils.isBlank(j.optString("id")) || parId.put(j.optString("id"), j) != null) {
                return "Lignes invalides : actualisez la liste.";
            }
        }
        Set<String> vues = new HashSet<>();
        for (Map.Entry<String, JSONObject> e : parId.entrySet()) {
            List<?> verrou = em
                    .createNativeQuery("SELECT n.detail_id, n.quantite_entree, n.prix_prevu"
                            + " FROM t_bl_non_facture n WHERE n.id = ?1 FOR UPDATE")
                    .setParameter(1, e.getKey()).getResultList();
            if (verrou.isEmpty() || ((Object[]) verrou.get(0))[1] == null) {
                return "Une ligne n'existe plus : actualisez la liste.";
            }
            Object[] n = (Object[]) verrou.get(0);
            Object[] c = (Object[]) em
                    .createNativeQuery("SELECT IFNULL(SUM(IF(type = 'FACTURE', quantite, 0)), 0),"
                            + " IFNULL(SUM(IF(type = 'REPRISE', quantite, 0)), 0) FROM t_bl_non_facture_operation"
                            + " WHERE ligne_id = ?1 AND annule_le IS NULL")
                    .setParameter(1, e.getKey()).getSingleResult();
            Ligne l = new Ligne();
            l.id = e.getKey();
            l.detail = em.find(TBonLivraisonDetail.class, (String) n[0]);
            l.bon = l.detail == null ? null : l.detail.getLgBONLIVRAISONID();
            if (l.bon == null || !Constant.STATUT_IS_CLOSED.equals(l.bon.getStrSTATUT()) || !vues.add(l.id)) {
                return "Le BL de cette ligne a été annulé : actualisez la liste.";
            }
            l.entree = entier(n[1]);
            l.prixPrevu = entier(n[2]);
            l.reste = LivreNonFacture.reste(l.entree, entier(c[0]), entier(c[1]));
            Integer q = montant(e.getValue(), "quantite");
            String nom = l.detail.getLgFAMILLEID().getIntCIP() + " " + l.detail.getLgFAMILLEID().getStrNAME();
            if (q == null || q == 0 || q > l.reste) {
                return nom + " : quantité entre 1 et " + l.reste + ".";
            }
            l.quantite = q;
            if (avecPrix) {
                Integer prix = montant(e.getValue(), "prix");
                if (prix == null || prix == 0) {
                    return nom + " : prix facturé obligatoire.";
                }
                l.prix = prix;
            }
            lignes.add(l);
        }
        return null;
    }

    private void tracerOperation(Ligne l, String type, int prix, String blFactureId, String retourId,
            boolean[] corriges, TUser user) {
        em.createNativeQuery("INSERT INTO t_bl_non_facture_operation (id, ligne_id, type, quantite, prix_prevu, prix,"
                + " bl_facture_id, retour_id, ligne_corrigee, fiche_corrigee, user_id, created_at)"
                + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, NOW())")
                .setParameter(1, UUID.randomUUID().toString()).setParameter(2, l.id).setParameter(3, type)
                .setParameter(4, l.quantite).setParameter(5, l.prixPrevu).setParameter(6, prix)
                .setParameter(7, blFactureId).setParameter(8, retourId).setParameter(9, corriges[0] ? 1 : 0)
                .setParameter(10, corriges[1] ? 1 : 0).setParameter(11, user.getLgUSERID()).executeUpdate();
    }

    /** Entier positif ou nul du corps, ou null (absent, illisible, negatif, trop grand). */
    private static Integer montant(JSONObject j, String cle) {
        try {
            int v = j.isNull(cle) ? -1 : new java.math.BigDecimal(j.get(cle).toString().trim()).intValueExact();
            return v < 0 ? null : v;
        } catch (ArithmeticException | NumberFormatException e) {
            return null;
        }
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    private static int zero(Integer v) {
        return Objects.requireNonNullElse(v, 0);
    }

    private static int entier(Object o) {
        if (o instanceof Boolean) {
            return (Boolean) o ? 1 : 0;
        }
        return o == null ? 0 : ((Number) o).intValue();
    }
}
