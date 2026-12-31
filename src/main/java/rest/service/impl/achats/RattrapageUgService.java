package rest.service.impl.achats;

import dal.TBonLivraison;
import dal.TBonLivraisonDetail;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TGrossiste;
import dal.TLot;
import dal.TParameters;
import dal.TUser;
import dal.enumeration.TypeLog;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.LogService;
import rest.service.MouvementProduitService;
import rest.service.RefusMetier;
import rest.service.impl.LotsBonLivraison;
import rest.service.impl.RetourEtats;
import util.Constant;

/**
 * Rattrapage des unites gratuites oubliees a l'entree en stock d'un BL (demande du 30/12). La ligne du BL, le stock du
 * rayon, la quantite UG (int_UG), le lot et le prix moyen prennent l'etat qu'aurait laisse l'entree avec ces UG ; un
 * mouvement « UG RATTRAPEE » (type 15) porte la hausse du stock. Boites deja comptees depuis l'entree (inventaire,
 * ajustement) : seule la quantite UG change. Calculs et refus dans {@link RattrapageUg}.
 */
@Stateless
public class RattrapageUgService {

    /** Cle du mouvement d'annulation (hmvtproduit.pkey est unique). */
    static final String PREFIXE_ANNULATION = "ANNUL-";
    private static final int BONS_MAX = 50;
    private static final int LOT_MAX = 40;
    private static final String[] AUCUN = { "", "0" };

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private MouvementProduitService mouvementProduitService;
    @EJB
    private LogService logService;

    /* ---------------------------------------------------------------- lectures */

    /** BL entres en stock, du plus recent au plus ancien : par numero de BL, ou par produit (code ou nom). */
    @SuppressWarnings("unchecked")
    public JSONObject bons(String recherche, String emplacementId) {
        String r = StringUtils.trimToEmpty(recherche);
        /* produits d'abord : 5 fois plus rapide que de chercher dans chaque BL */
        String filtre = r.isEmpty() ? ""
                : "(SELECT y.lg_BON_LIVRAISON_ID id FROM t_bon_livraison y WHERE y.str_REF_LIVRAISON LIKE ?2"
                        + " UNION SELECT x.lg_BON_LIVRAISON_ID FROM t_famille f JOIN t_bon_livraison_detail x"
                        + " ON x.lg_FAMILLE_ID = f.lg_FAMILLE_ID WHERE f.int_CIP LIKE ?3 OR f.int_EAN13 = ?4"
                        + " OR f.str_NAME LIKE ?2) c JOIN ";
        javax.persistence.Query q = em.createNativeQuery(
                "SELECT b.lg_BON_LIVRAISON_ID, b.str_REF_LIVRAISON, DATE_FORMAT(b.dt_DATE_LIVRAISON, '%d/%m/%Y'),"
                        + " g.str_LIBELLE, (SELECT COUNT(*) FROM t_bon_livraison_detail d"
                        + " WHERE d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID),"
                        + " (SELECT IFNULL(SUM(d.int_QTE_UG), 0) FROM t_bon_livraison_detail d"
                        + " WHERE d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID) FROM " + filtre + "t_bon_livraison b"
                        + (r.isEmpty() ? "" : " ON b.lg_BON_LIVRAISON_ID = c.id")
                        + " JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
                        + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                        + " LEFT JOIN t_user u ON u.lg_USER_ID = b.lg_USER_ID WHERE b.str_STATUT = 'is_Closed'"
                        + " AND IFNULL(u.lg_EMPLACEMENT_ID, ?1) = ?1"
                        + " AND EXISTS (SELECT 1 FROM t_bon_livraison_detail d"
                        + " WHERE d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID)"
                        + " ORDER BY b.dt_DATE_LIVRAISON DESC, b.dt_CREATED DESC LIMIT " + (BONS_MAX + 1))
                .setParameter(1, emplacementId);
        if (!r.isEmpty()) {
            q.setParameter(2, "%" + r + "%").setParameter(3, r + "%").setParameter(4, r);
        }
        List<Object[]> l = q.getResultList();
        JSONArray data = new JSONArray();
        for (Object[] o : l.subList(0, Math.min(l.size(), BONS_MAX))) {
            data.put(new JSONObject().put("id", o[0]).put("reference", texte(o[1])).put("date", texte(o[2]))
                    .put("grossiste", texte(o[3])).put("produits", entier(o[4])).put("ug", entier(o[5])));
        }
        return new JSONObject().put("success", true).put("data", data).put("suite", l.size() > BONS_MAX);
    }

    /** Produits d'un BL entre en stock, avec ce qu'il faut pour saisir les UG oubliees. */
    @SuppressWarnings("unchecked")
    public JSONObject lignes(String blId, String emplacementId) {
        String refus = refusBon(StringUtils.isBlank(blId) ? null : em.find(TBonLivraison.class, blId), emplacementId);
        if (refus != null) {
            return new JSONObject().put("success", false).put("msg", refus);
        }
        List<Object[]> l = em.createNativeQuery("SELECT d.lg_BON_LIVRAISON_DETAIL, f.lg_FAMILLE_ID, f.int_CIP,"
                + " f.str_NAME, IFNULL(d.int_QTE_CMDE, 0), IFNULL(d.int_QTE_RECUE, 0), IFNULL(d.int_QTE_UG, 0),"
                + " IFNULL(s.int_NUMBER_AVAILABLE, 0), IFNULL(s.int_UG, 0),"
                + " COALESCE(m.createdAt, b.dt_UPDATED, b.dt_CREATED, b.dt_DATE_LIVRAISON), DATE_FORMAT(COALESCE(m.createdAt, b.dt_UPDATED, b.dt_CREATED, b.dt_DATE_LIVRAISON), '%d/%m/%Y')"
                + " FROM t_bon_livraison_detail d"
                + " JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID"
                + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                + " LEFT JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable'"
                + " AND s.lg_EMPLACEMENT_ID = ?2"
                + " LEFT JOIN hmvtproduit m ON m.pkey = d.lg_BON_LIVRAISON_DETAIL AND m.typeMvt = '01'"
                + " WHERE d.lg_BON_LIVRAISON_ID = ?1" + " ORDER BY f.str_NAME, d.lg_BON_LIVRAISON_DETAIL")
                .setParameter(1, blId).setParameter(2, emplacementId).getResultList();
        Map<String, Date> entrees = new HashMap<>();
        l.forEach(o -> entrees.merge((String) o[1], o[9] == null ? new Date(0) : (Date) o[9],
                (a, b) -> a.before(b) ? a : b));
        Map<String, String[]> comptees = dejaComptees(entrees, emplacementId);
        Map<String, List<TLot>> lots = new HashMap<>();
        for (TLot t : lotsDuBon(em.find(TBonLivraison.class, blId), entrees.keySet())) {
            lots.computeIfAbsent(t.getLgFAMILLEID().getLgFAMILLEID(), k -> new ArrayList<>()).add(t);
        }
        JSONArray data = new JSONArray();
        Set<Object> vues = new HashSet<>();
        for (Object[] o : l) {
            if (!vues.add(o[0])) {
                continue; // stock en double dans la base
            }
            List<TLot> siens = lots.getOrDefault((String) o[1], List.of());
            TLot lot = lotPropose(siens);
            data.put(new JSONObject().put("detailId", o[0]).put("produitId", o[1]).put("cip", texte(o[2]))
                    .put("nom", texte(o[3])).put("commande", entier(o[4])).put("recu", entier(o[5]) - entier(o[6]))
                    .put("ug", entier(o[6])).put("stock", entier(o[7])).put("stockUg", entier(o[8]))
                    .put("entreLe", texte(o[10])).put("dejaComptees", comptees.getOrDefault((String) o[1], AUCUN)[0])
                    .put("comptages", Integer.parseInt(comptees.getOrDefault((String) o[1], AUCUN)[1]))
                    .put("lot", lot == null ? "" : StringUtils.trimToEmpty(lot.getIntNUMLOT()))
                    .put("peremption", lot == null || lot.getDtPEREMPTION() == null ? "" : jour(lot).toString())
                    .put("lots", siens.size()));
        }
        return new JSONObject().put("success", true).put("data", data);
    }

    @SuppressWarnings("unchecked")
    public JSONObject historique(String recherche, String emplacementId, int start, int limit) {
        String r = StringUtils.trimToEmpty(recherche);
        String corps = " FROM t_ug_rattrapage u JOIN t_famille f ON f.lg_FAMILLE_ID = u.famille_id"
                + " LEFT JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = u.bl_id"
                + " LEFT JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
                + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
                + " LEFT JOIN t_user a ON a.lg_USER_ID = u.user_id LEFT JOIN t_user c ON c.lg_USER_ID = u.annule_par"
                + " WHERE u.emplacement_id = ?1"
                + (r.isEmpty() ? "" : " AND (b.str_REF_LIVRAISON LIKE ?2 OR f.int_CIP LIKE ?3 OR f.str_NAME LIKE ?2)");
        javax.persistence.Query q = em.createNativeQuery("SELECT u.id, DATE_FORMAT(u.created_at, '%d/%m/%Y %H:%i'),"
                + " b.str_REF_LIVRAISON, g.str_LIBELLE, f.int_CIP, f.str_NAME, u.quantite, u.avec_stock, u.stock_avant,"
                + " u.stock_apres, u.ug_avant, u.ug_apres, TRIM(CONCAT(IFNULL(a.str_FIRST_NAME, ''), ' ',"
                + " IFNULL(a.str_LAST_NAME, ''))), DATE_FORMAT(u.annule_le, '%d/%m/%Y %H:%i'),"
                + " TRIM(CONCAT(IFNULL(c.str_FIRST_NAME, ''), ' ', IFNULL(c.str_LAST_NAME, ''))), b.str_STATUT" + corps
                + " ORDER BY u.ordre DESC").setParameter(1, emplacementId);
        javax.persistence.Query n = em.createNativeQuery("SELECT COUNT(*)" + corps).setParameter(1, emplacementId);
        if (!r.isEmpty()) {
            q.setParameter(2, "%" + r + "%").setParameter(3, r + "%");
            n.setParameter(2, "%" + r + "%").setParameter(3, r + "%");
        }
        JSONArray data = new JSONArray();
        for (Object[] o : (List<Object[]>) q.setFirstResult(Math.max(0, start))
                .setMaxResults(limit < 1 || limit > 500 ? 50 : limit).getResultList()) {
            boolean blAnnule = !Constant.STATUT_IS_CLOSED.equals(o[15]);
            data.put(new JSONObject().put("id", o[0]).put("faitLe", texte(o[1])).put("refBl", texte(o[2]))
                    .put("grossiste", texte(o[3])).put("cip", texte(o[4])).put("nom", texte(o[5]))
                    .put("quantite", entier(o[6])).put("avecStock", entier(o[7]) == 1).put("stockAvant", entier(o[8]))
                    .put("stockApres", entier(o[9])).put("ugAvant", entier(o[10])).put("ugApres", entier(o[11]))
                    .put("auteur", texte(o[12])).put("annuleLe", texte(o[13])).put("annulePar", texte(o[14]))
                    .put("blAnnule", blAnnule).put("annulable", o[13] == null && !blAnnule));
        }
        return new JSONObject().put("success", true).put("total", entier(n.getSingleResult())).put("data", data);
    }

    /* ---------------------------------------------------------------- rattrapage */

    /**
     * Tout ou rien. Corps : {blId, lignes: [{detailId, ugVues, comptages, quantite, avecStock, lot, peremption}]} ;
     * ugVues = UG de la ligne affichees a l'ecran : un double envoi, ou une saisie faite entre-temps ailleurs, est
     * refuse.
     */
    public JSONObject rattraper(JSONObject corps, TUser user) {
        String blId = corps.optString("blId", "");
        String emplacementId = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        Set<String> choisies = new HashSet<>();
        JSONArray saisies = corps.optJSONArray("lignes");
        for (int i = 0; saisies != null && i < saisies.length(); i++) {
            JSONObject s = saisies.optJSONObject(i);
            choisies.add(s == null ? "" : s.optString("detailId", ""));
        }
        verrouiller(blId, choisies, emplacementId);
        TBonLivraison bon = StringUtils.isBlank(blId) ? null : em.find(TBonLivraison.class, blId);
        if (bon != null) {
            em.refresh(bon);
        }
        refuserSi(refusBon(bon, emplacementId));
        if (saisies == null || saisies.isEmpty()) {
            throw new RefusMetier("Saisissez au moins une quantité d'unités gratuites.");
        }
        List<Object[]> lignes = new ArrayList<>();
        Set<String> vues = new HashSet<>();
        for (int i = 0; i < saisies.length(); i++) {
            JSONObject s = saisies.optJSONObject(i);
            TBonLivraisonDetail d = s == null ? null : em.find(TBonLivraisonDetail.class, s.optString("detailId", ""));
            if (d == null || !blId.equals(d.getLgBONLIVRAISONID().getLgBONLIVRAISONID())
                    || !vues.add(d.getLgBONLIVRAISONDETAIL())) {
                throw new RefusMetier("Ligne du BL introuvable : actualisez l'écran.");
            }
            em.refresh(d);
            lignes.add(new Object[] { d, s });
        }
        /* meme ordre de verrouillage que la vente : par produit */
        lignes.sort(Comparator.comparing(o -> ((TBonLivraisonDetail) o[0]).getLgFAMILLEID().getLgFAMILLEID()));
        int boites = 0;
        for (Object[] o : lignes) {
            boites += rattraperLigne(bon, (TBonLivraisonDetail) o[0], (JSONObject) o[1], user, emplacementId);
        }
        return new JSONObject().put("success", true).put("produits", lignes.size()).put("boites", boites);
    }

    private int rattraperLigne(TBonLivraison bon, TBonLivraisonDetail d, JSONObject s, TUser user,
            String emplacementId) {
        TFamille f = em.find(TFamille.class, d.getLgFAMILLEID().getLgFAMILLEID(), LockModeType.PESSIMISTIC_WRITE);
        em.refresh(f);
        String nom = f.getStrNAME() + " : ";
        if (rest.service.impl.fusion.FusionProduitService.ficheAbsorbee(em, Set.of(f.getLgFAMILLEID())) != null) {
            throw new RefusMetier(nom + "cette fiche a été fusionnée dans une autre : ses boîtes sont sur la fiche"
                    + " gardée, rattrapage impossible ici.");
        }
        TFamilleStock stock = stock(f, user);
        int ugLigne = zero(d.getIntQTEUG());
        if (s.optInt("ugVues", -1) != ugLigne) {
            throw new RefusMetier(nom + "les unités gratuites de cette ligne ont changé entre-temps (" + ugLigne
                    + " maintenant). Actualisez l'écran avant de recommencer.");
        }
        int n = quantite(s);
        Date entree = entree(d, bon, emplacementId, nom);
        String[] comptage = dejaComptees(Map.of(f.getLgFAMILLEID(), entree), emplacementId)
                .getOrDefault(f.getLgFAMILLEID(), AUCUN);
        String comptees = StringUtils.trimToNull(comptage[0]);
        if (Integer.parseInt(comptage[1]) != s.optInt("comptages", 0)) {
            throw new RefusMetier(
                    nom + comptees + " : ce comptage n'était pas affiché. Actualisez l'écran, puis dites si"
                            + " ces boîtes sont déjà comptées.");
        }
        Boolean choix = s.opt("avecStock") instanceof Boolean ? s.getBoolean("avecStock") : null;
        int rayon = zero(stock.getIntNUMBERAVAILABLE());
        int ugStock = zero(stock.getIntUG());
        String refus = RattrapageUg.refus(n, comptees, choix, Math.max(0, rayon) + reserve(f, emplacementId), ugStock);
        refuserSi(refus == null ? null : nom + refus);
        boolean avecStock = !Boolean.FALSE.equals(choix);

        int payees = zero(d.getIntQTERECUE()) - ugLigne;
        double pmpAvant = f.getDblPRIXMOYENPONDERE() != null && f.getDblPRIXMOYENPONDERE() > 0
                ? f.getDblPRIXMOYENPONDERE() : zero(f.getIntPAF());
        double pmpApres = RattrapageUg.pmp(avecStock ? rayon : rayon - n, pmpAvant, n, payees, ugLigne + n,
                zero(d.getIntPAF()));
        f.setDblPRIXMOYENPONDERE(pmpApres);

        String id = UUID.randomUUID().toString();
        TLot lot = null;
        if (avecStock) {
            lot = lot(bon, f, user, n, StringUtils.trimToEmpty(s.optString("lot", "")), peremption(s, f, nom), nom);
            stock.setIntNUMBERAVAILABLE(rayon + n);
            stock.setIntNUMBER(stock.getIntNUMBERAVAILABLE());
            /* prix d'achat nul : ces boites n'ont rien coute */
            mouvementProduitService.saveMvtProduit(zero(d.getIntPRIXVENTE()), 0, id, Constant.UG_RATTRAPEE, f, user,
                    user.getLgEMPLACEMENTID(), n, rayon, rayon + n, 0);
        }
        stock.setIntUG(ugStock + n);
        stock.setDtUPDATED(new Date());
        /* comme a l'entree : la quantite recue de la ligne comprend les UG */
        d.setIntQTEUG(ugLigne + n);
        d.setIntQTERECUE(zero(d.getIntQTERECUE()) + n);
        em.flush();
        em.createNativeQuery("INSERT INTO t_ug_rattrapage (id, bl_id, detail_id, famille_id, emplacement_id, quantite,"
                + " avec_stock, stock_avant, stock_apres, ug_avant, ug_apres, lot_id, pmp_avant, pmp_apres, user_id,"
                + " created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, NULLIF(?12, ''), ?13, ?14, ?15, NOW())")
                .setParameter(1, id).setParameter(2, bon.getLgBONLIVRAISONID())
                .setParameter(3, d.getLgBONLIVRAISONDETAIL()).setParameter(4, f.getLgFAMILLEID())
                .setParameter(5, emplacementId).setParameter(6, n).setParameter(7, avecStock ? 1 : 0)
                .setParameter(8, rayon).setParameter(9, avecStock ? rayon + n : rayon).setParameter(10, ugStock)
                .setParameter(11, ugStock + n).setParameter(12, lot == null ? "" : lot.getLgLOTID())
                .setParameter(13, pmpAvant).setParameter(14, pmpApres).setParameter(15, user.getLgUSERID())
                .executeUpdate();
        journal(user, bon, f, d, "RATTRAPAGE UG", n, avecStock);
        return n;
    }

    /* ---------------------------------------------------------------- annulation */

    /**
     * BL et ligne d'un rattrapage, lus hors transaction : dans celle de l'annulation, cette lecture figerait
     * l'instantane avant les verrous (REPEATABLE READ) et un retour valide au meme instant ne serait pas vu.
     */
    @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
    public String[] cible(String id, String emplacementId) {
        List<?> l = em
                .createNativeQuery("SELECT bl_id, detail_id FROM t_ug_rattrapage WHERE id = ?1 AND emplacement_id = ?2")
                .setParameter(1, id).setParameter(2, emplacementId).getResultList();
        return l.isEmpty() ? null
                : new String[] { (String) ((Object[]) l.get(0))[0], (String) ((Object[]) l.get(0))[1] };
    }

    /**
     * @param cible
     *            resultat de {@link #cible}
     */
    public JSONObject annuler(String id, String[] cible, TUser user) {
        if (cible == null) {
            throw new RefusMetier("Rattrapage introuvable : actualisez l'écran.");
        }
        String emplacementId = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String blId = cible[0];
        verrouiller(blId, Set.of(cible[1]), emplacementId);
        /* le produit est tenu avant son rattrapage : deux annulations du meme produit se suivent, sans interblocage */
        Object[] r = (Object[]) em
                .createNativeQuery("SELECT detail_id, quantite, avec_stock, lot_id, pmp_avant, pmp_apres, annule_le,"
                        + " ordre, created_at, stock_apres FROM t_ug_rattrapage WHERE id = ?1 FOR UPDATE")
                .setParameter(1, id).getSingleResult();
        if (r[6] != null) {
            throw new RefusMetier("Ce rattrapage est déjà annulé.");
        }
        TBonLivraison bon = em.find(TBonLivraison.class, blId);
        if (bon != null) {
            em.refresh(bon);
        }
        if (bon == null || !Constant.STATUT_IS_CLOSED.equals(bon.getStrSTATUT())) {
            throw new RefusMetier("Ce BL a été annulé : ses unités gratuites sont déjà ressorties du stock avec lui.");
        }
        TBonLivraisonDetail d = em.find(TBonLivraisonDetail.class, (String) r[0]);
        em.refresh(d);
        TFamille f = em.find(TFamille.class, d.getLgFAMILLEID().getLgFAMILLEID(), LockModeType.PESSIMISTIC_WRITE);
        em.refresh(f);
        TFamilleStock stock = stock(f, user);
        int n = entier(r[1]);
        boolean avecStock = entier(r[2]) == 1;
        int rayon = zero(stock.getIntNUMBERAVAILABLE());
        int ugStock = zero(stock.getIntUG());
        String refus = RattrapageUg.refusAnnulation(n, avecStock, rayon, ugStock, zero(d.getIntQTERECUE()),
                zero(d.getIntQTEUG()), retournees(d.getLgBONLIVRAISONDETAIL()));
        refuserSi(refus == null ? null : f.getStrNAME() + " : " + refus);

        rendrePrixMoyen(f, emplacementId, r);
        if (avecStock) {
            stock.setIntNUMBERAVAILABLE(rayon - n);
            stock.setIntNUMBER(stock.getIntNUMBERAVAILABLE());
            mouvementProduitService.saveMvtProduit(zero(d.getIntPRIXVENTE()), 0, PREFIXE_ANNULATION + id,
                    Constant.UG_RATTRAPEE, f, user, user.getLgEMPLACEMENTID(), -n, rayon, rayon - n, 0);
            rendreLot((String) r[3], n);
        }
        stock.setIntUG(ugStock - n);
        stock.setDtUPDATED(new Date());
        d.setIntQTEUG(zero(d.getIntQTEUG()) - n);
        d.setIntQTERECUE(zero(d.getIntQTERECUE()) - n);
        em.flush();
        em.createNativeQuery("UPDATE t_ug_rattrapage SET annule_le = NOW(), annule_par = ?1 WHERE id = ?2")
                .setParameter(1, user.getLgUSERID()).setParameter(2, id).executeUpdate();
        journal(user, bon, f, d, "ANNULATION RATTRAPAGE UG", n, avecStock);
        return new JSONObject().put("success", true).put("boites", n);
    }

    @SuppressWarnings("unchecked")
    private void rendrePrixMoyen(TFamille f, String emplacementId, Object[] r) {
        int n = entier(r[1]);
        boolean avecStock = entier(r[2]) == 1;
        List<RattrapageUg.Suite> suites = new ArrayList<>();
        /*
         * entrees, rattrapages et factures suivants encore actifs ; une entree de la meme seconde le suit si elle part
         * de son stock. Le stock d'alors est diminue des boites rattrapees depuis annulees, qui y etaient encore (celui
         * des factures l'est deja).
         */
        String suivant = " AND (%1$s > ?3 OR %1$s = ?3 AND %2$s >= ?6)";
        for (Object[] o : (List<Object[]>) em.createNativeQuery("SELECT z.genre, z.s - IF(z.genre = 'F', 0,"
                + " IFNULL((SELECT SUM(a.quantite) FROM t_ug_rattrapage a WHERE a.famille_id = ?1"
                + " AND a.emplacement_id = ?2 AND a.avec_stock = 1 AND a.annule_le >= z.t"
                + " AND (a.created_at < z.t OR a.ordre < z.ordre)), 0)), z.q, z.a, z.b, z.c, z.prix, z.id FROM ("
                + "SELECT 'E' genre, h.createdAt t, h.qteDebut s, h.qteMvt q, IFNULL(d.int_QTE_UG, 0) - IFNULL((SELECT"
                + " SUM(x.quantite) FROM t_ug_rattrapage x WHERE x.detail_id = h.pkey AND x.annule_le IS NULL), 0) a,"
                + " 0 b, 0 c, h.prixAchat prix, NULL id, 0 ordre FROM hmvtproduit h LEFT JOIN t_bon_livraison_detail d"
                + " ON d.lg_BON_LIVRAISON_DETAIL = h.pkey WHERE h.lg_FAMILLE_ID = ?1 AND h.lg_EMPLACEMENT_ID = ?2"
                + " AND h.typeMvt = '01'" + String.format(suivant, "h.createdAt", "h.qteDebut")
                + " UNION ALL SELECT 'R', u.created_at, u.stock_avant - IF(u.avec_stock, 0, u.quantite), u.quantite,"
                + " d.int_QTE_RECUE - d.int_QTE_UG, d.int_QTE_UG - IFNULL((SELECT SUM(y.quantite) FROM t_ug_rattrapage y"
                + " WHERE y.detail_id = u.detail_id AND y.annule_le IS NULL AND y.ordre > u.ordre), 0),"
                + " IF(u.detail_id = ?5, 1, 0), d.int_PAF, u.id, u.ordre FROM t_ug_rattrapage u"
                + " JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = u.detail_id WHERE u.famille_id = ?1"
                + " AND u.emplacement_id = ?2 AND u.annule_le IS NULL AND u.ordre > ?4"
                + " UNION ALL SELECT 'F', p.created_at, p.stock, p.valorisees, p.prix_prevu, 0, 0, p.prix, p.id, 0"
                + " FROM t_bl_non_facture_operation p JOIN t_bl_non_facture n ON n.id = p.ligne_id"
                + " JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = n.detail_id WHERE d.lg_FAMILLE_ID = ?1"
                + " AND p.type = 'FACTURE' AND p.annule_le IS NULL AND p.stock IS NOT NULL"
                + " AND (p.created_at > ?3 OR p.created_at = ?3 AND IF(?8 = 1, p.stock >= ?6, ABS(p.pmp_avant - ?7) < 0.005))"
                + ") z ORDER BY z.t, z.ordre, z.s").setParameter(1, f.getLgFAMILLEID()).setParameter(2, emplacementId)
                .setParameter(3, r[8]).setParameter(4, r[7]).setParameter(5, r[0]).setParameter(6, r[9])
                .setParameter(7, r[5]).setParameter(8, avecStock ? 1 : 0).getResultList()) {
            String genre = String.valueOf(o[0]);
            int stock = entier(o[1]);
            int q = entier(o[2]);
            int prix = entier(o[6]);
            RattrapageUg.Suite suite = "E".equals(genre) ? RattrapageUg.Suite.entree(stock, q, entier(o[3]), prix)
                    : "F".equals(genre) ? RattrapageUg.Suite.facture(stock, q, entier(o[3]), prix)
                            : RattrapageUg.Suite.rattrapage((String) o[7], stock, q, entier(o[3]), entier(o[4]),
                                    entier(o[4]) - entier(o[5]) * n, prix);
            suite.factureId = "F".equals(genre) ? (String) o[7] : null;
            suites.add(suite);
        }
        double actuel = f.getDblPRIXMOYENPONDERE() == null ? 0 : f.getDblPRIXMOYENPONDERE();
        f.setDblPRIXMOYENPONDERE(RattrapageUg.pmpAnnule(actuel, ((Number) r[4]).doubleValue(),
                ((Number) r[5]).doubleValue(), avecStock ? n : 0, suites));
        if (avecStock) {
            /*
             * livre non facture : ces boites etaient dans le stock lu par les factures passees depuis ; sans elles, le
             * rejeu de l'annulation d'une facture (LivreNonFactureService) retire le bon montant
             */
            em.createNativeQuery("UPDATE t_bl_non_facture_operation p JOIN t_bl_non_facture n ON n.id = p.ligne_id"
                    + " JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = n.detail_id"
                    + " SET p.stock = GREATEST(0, p.stock - ?1) WHERE d.lg_FAMILLE_ID = ?2 AND p.type = 'FACTURE'"
                    + " AND p.stock IS NOT NULL AND p.created_at >= ?3").setParameter(1, n)
                    .setParameter(2, f.getLgFAMILLEID()).setParameter(3, r[8]).executeUpdate();
        }
        for (RattrapageUg.Suite s : suites) {
            if (s.rattrapageId != null) {
                em.createNativeQuery("UPDATE t_ug_rattrapage SET pmp_avant = ?1, pmp_apres = ?2 WHERE id = ?3")
                        .setParameter(1, s.avant).setParameter(2, s.apres).setParameter(3, s.rattrapageId)
                        .executeUpdate();
            } else if (s.factureId != null) {
                em.createNativeQuery(
                        "UPDATE t_bl_non_facture_operation SET pmp_avant = ?1, pmp_apres = ?2 WHERE id = ?3")
                        .setParameter(1, s.avant).setParameter(2, s.apres).setParameter(3, s.factureId).executeUpdate();
            }
        }
    }

    /** Le lot perd ces UG ; vide, il est mis hors service (jamais supprime). Le reste ne descend pas sous zero. */
    private void rendreLot(String lotId, int n) {
        TLot lot = lotId == null ? null : em.find(TLot.class, lotId, LockModeType.PESSIMISTIC_WRITE);
        if (lot == null) {
            return;
        }
        em.refresh(lot);
        lot.setIntNUMBER(Math.max(0, zero(lot.getIntNUMBER()) - n));
        lot.setIntNUMBERGRATUIT(Math.max(0, zero(lot.getIntNUMBERGRATUIT()) - n));
        lot.setCurrentStock(Math.max(0, zero(lot.getCurrentStock()) - n));
        lot.setDtUPDATED(new Date());
        if (lot.getIntNUMBER() == 0) {
            lot.setStrSTATUT(LotsBonLivraison.HORS_SERVICE);
        }
    }

    /* ---------------------------------------------------------------- outils */

    /**
     * Le BL, ses lignes, puis chaque produit choisi et son stock : meme ordre que l'annulation du BL, la validation
     * d'un retour et la vente. Tout est tenu avant la premiere lecture simple, dont l'instantane est alors a jour.
     */
    @SuppressWarnings("unchecked")
    private void verrouiller(String blId, Set<String> details, String emplacementId) {
        em.createNativeQuery(
                "SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = ?1 FOR UPDATE")
                .setParameter(1, blId).getResultList();
        List<Object[]> l = em.createNativeQuery("SELECT lg_BON_LIVRAISON_DETAIL, lg_FAMILLE_ID"
                + " FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = ?1 ORDER BY lg_BON_LIVRAISON_DETAIL"
                + " FOR UPDATE").setParameter(1, blId).getResultList();
        l.stream().filter(o -> details.contains((String) o[0])).map(o -> (String) o[1]).distinct().sorted()
                .forEach(f -> {
                    em.createNativeQuery("SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID = ?1 FOR UPDATE")
                            .setParameter(1, f).getResultList();
                    em.createNativeQuery("SELECT lg_FAMILLE_STOCK_ID FROM t_famille_stock WHERE lg_FAMILLE_ID = ?1"
                            + " AND lg_EMPLACEMENT_ID = ?2 FOR UPDATE").setParameter(1, f)
                            .setParameter(2, emplacementId).getResultList();
                });
    }

    private static String refusBon(TBonLivraison bon, String emplacementId) {
        if (bon == null) {
            return "BL introuvable : actualisez la liste.";
        }
        TUser auteur = bon.getLgUSERID();
        if (auteur != null && auteur.getLgEMPLACEMENTID() != null
                && !emplacementId.equals(auteur.getLgEMPLACEMENTID().getLgEMPLACEMENTID())) {
            return "Le BL " + bon.getStrREFLIVRAISON() + " appartient à un autre emplacement.";
        }
        if (Constant.STATUT_DELETE.equals(bon.getStrSTATUT())) {
            return "Le BL " + bon.getStrREFLIVRAISON() + " a été annulé.";
        }
        return Constant.STATUT_IS_CLOSED.equals(bon.getStrSTATUT()) ? null
                : "Le BL " + bon.getStrREFLIVRAISON() + " n'est pas encore entré en stock :"
                        + " saisissez les unités gratuites dans « Gestion des entrées ».";
    }

    private TFamilleStock stock(TFamille f, TUser user) {
        TFamilleStock s = mouvementProduitService.findStock(f.getLgFAMILLEID(), user.getLgEMPLACEMENTID());
        if (s == null) {
            throw new RefusMetier(f.getStrNAME() + " : ce produit n'a pas de stock actif dans votre emplacement.");
        }
        em.refresh(s, LockModeType.PESSIMISTIC_WRITE);
        return s;
    }

    private static int quantite(JSONObject s) {
        try {
            return new java.math.BigDecimal(String.valueOf(s.opt("quantite")).trim()).intValueExact();
        } catch (ArithmeticException | NumberFormatException e) {
            return 0;
        }
    }

    /** Date d'entree en stock de la ligne ; refuse une ligne entree dans un autre emplacement. */
    private Date entree(TBonLivraisonDetail d, TBonLivraison bon, String emplacementId, String nom) {
        List<?> l = em
                .createNativeQuery(
                        "SELECT createdAt, lg_EMPLACEMENT_ID FROM hmvtproduit WHERE pkey = ?1 AND typeMvt = '01'")
                .setParameter(1, d.getLgBONLIVRAISONDETAIL()).getResultList();
        if (l.isEmpty()) {
            return java.util.stream.Stream.of(bon.getDtUPDATED(), bon.getDtCREATED(), bon.getDtDATELIVRAISON())
                    .filter(Objects::nonNull).findFirst().orElse(new Date(0));
        }
        Object[] o = (Object[]) l.get(0);
        if (!emplacementId.equals(o[1])) {
            throw new RefusMetier(nom + "ce produit est entré dans le stock d'un autre emplacement.");
        }
        return (Date) o[0];
    }

    /**
     * Produits comptes depuis leur entree : dernier inventaire et dernier ajustement, en clair, et nombre de comptages
     * (un de plus depuis l'affichage : le choix de l'utilisateur est a refaire).
     */
    @SuppressWarnings("unchecked")
    private Map<String, String[]> dejaComptees(Map<String, Date> entrees, String emplacementId) {
        Map<String, String[]> faits = new HashMap<>();
        Map<String, Integer> nombres = new HashMap<>();
        if (!entrees.isEmpty()) {
            Date debut = entrees.values().stream().min(Comparator.naturalOrder()).get();
            for (Object[] o : (List<Object[]>) em.createNativeQuery("SELECT h.lg_FAMILLE_ID, h.typeMvt, h.createdAt,"
                    + " DATE_FORMAT(h.createdAt, '%d/%m/%Y'), h.qteFinale, h.qteFinale - h.qteDebut FROM hmvtproduit h"
                    + " WHERE h.lg_FAMILLE_ID IN (?1) AND h.lg_EMPLACEMENT_ID = ?2 AND h.createdAt >= ?3"
                    + " AND h.typeMvt IN ('04', '07', '08') ORDER BY h.createdAt").setParameter(1, entrees.keySet())
                    .setParameter(2, emplacementId).setParameter(3, debut).getResultList()) {
                if (((Date) o[2]).before(entrees.get((String) o[0]))) {
                    continue;
                }
                boolean inventaire = "04".equals(o[1]);
                nombres.merge((String) o[0], 1, Integer::sum);
                faits.computeIfAbsent((String) o[0], k -> new String[2])[inventaire ? 0 : 1] = inventaire
                        ? "Inventaire du " + o[3] + " (" + entier(o[4]) + " comptées)"
                        : "Ajustement de " + (entier(o[5]) > 0 ? "+" : "") + entier(o[5]) + " le " + o[3];
            }
        }
        Map<String, String[]> out = new HashMap<>();
        faits.forEach((k, v) -> out.put(k, new String[] {
                java.util.Arrays.stream(v).filter(Objects::nonNull).collect(java.util.stream.Collectors.joining(", ")),
                String.valueOf(nombres.get(k)) }));
        return out;
    }

    private int reserve(TFamille f, String emplacementId) {
        return entier(em
                .createNativeQuery(
                        "SELECT IFNULL(MAX(int_NUMBER), 0) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = ?1"
                                + " AND lg_TYPE_STOCK_ID = '2' AND str_STATUT = 'enable' AND lg_EMPLACEMENT_ID = ?2")
                .setParameter(1, f.getLgFAMILLEID()).setParameter(2, emplacementId).getSingleResult());
    }

    /** Boites de la ligne en retour fournisseur valide ou en attente (memes retours que le plafond d'une ligne). */
    private int retournees(String detailId) {
        return entier(em
                .createNativeQuery("SELECT IFNULL(SUM(d.int_NUMBER_RETURN), 0) FROM t_retour_fournisseur_detail d"
                        + " JOIN t_retour_fournisseur r ON r.lg_RETOUR_FRS_ID = d.lg_RETOUR_FRS_ID"
                        + " WHERE d.bonLivraisonDetail_id = ?1 AND r.str_STATUT IN (?2, ?3)"
                        + " AND IFNULL(r.bool_SANS_SORTIE_STOCK, 0) = 0")
                .setParameter(1, detailId).setParameter(2, RetourEtats.VALIDE).setParameter(3, RetourEtats.EN_ATTENTE)
                .getSingleResult());
    }

    private List<TLot> lotsDuBon(TBonLivraison bon, Collection<String> produits) {
        if (produits.isEmpty()) {
            return List.of();
        }
        return LotsBonLivraison.actifs(em
                .createQuery("SELECT o FROM TLot o WHERE o.strREFLIVRAISON = :ref"
                        + " AND o.lgGROSSISTEID.lgGROSSISTEID = :g AND o.lgFAMILLEID.lgFAMILLEID IN :p"
                        + " ORDER BY o.intNUMBER DESC, o.dtCREATED", TLot.class)
                .setParameter("ref", bon.getStrREFLIVRAISON())
                .setParameter("g", bon.getLgORDERID().getLgGROSSISTEID().getLgGROSSISTEID()).setParameter("p", produits)
                .getResultList());
    }

    /** Lot du BL propose : non perime, avec du stock de preference. */
    private static TLot lotPropose(List<TLot> lots) {
        return lots.stream().filter(t -> t.getDtPEREMPTION() == null || jour(t).isAfter(LocalDate.now()))
                .min(Comparator.comparing(t -> zero(t.getCurrentStock()) > 0 ? 0 : 1)).orElse(null);
    }

    private LocalDate peremption(JSONObject s, TFamille f, String nom) {
        String v = StringUtils.trimToEmpty(s.optString("peremption", ""));
        if (v.isEmpty()) {
            TParameters p = em.find(TParameters.class, Constant.KEY_ACTIVATE_PEREMPTION_DATE);
            if (p != null && "1".equals(StringUtils.trim(p.getStrVALUE()))
                    && Boolean.TRUE.equals(f.getBoolCHECKEXPIRATIONDATE())) {
                throw new RefusMetier(nom + "saisissez la date de péremption des unités gratuites.");
            }
            return null;
        }
        try {
            LocalDate jour = LocalDate.parse(v);
            if (!jour.isAfter(LocalDate.now())) {
                throw new RefusMetier(nom + "la date de péremption est passée.");
            }
            return jour;
        } catch (DateTimeParseException e) {
            throw new RefusMetier(nom + "date de péremption illisible.");
        }
    }

    /** Lot du BL portant ce numero et cette date, augmente ; sinon un nouveau lot du BL. */
    private TLot lot(TBonLivraison bon, TFamille f, TUser user, int n, String numero, LocalDate peremption,
            String nom) {
        if (numero.length() > LOT_MAX) {
            throw new RefusMetier(nom + "numéro de lot trop long (" + LOT_MAX + " caractères au plus).");
        }
        for (TLot l : lotsDuBon(bon, List.of(f.getLgFAMILLEID()))) {
            if (StringUtils.trimToEmpty(l.getIntNUMLOT()).equalsIgnoreCase(numero)
                    && Objects.equals(l.getDtPEREMPTION() == null ? null : jour(l), peremption)) {
                em.refresh(l, LockModeType.PESSIMISTIC_WRITE);
                l.setIntNUMBER(zero(l.getIntNUMBER()) + n);
                l.setIntNUMBERGRATUIT(zero(l.getIntNUMBERGRATUIT()) + n);
                l.setCurrentStock(zero(l.getCurrentStock()) + n);
                l.setDtUPDATED(new Date());
                return l;
            }
        }
        TGrossiste grossiste = bon.getLgORDERID().getLgGROSSISTEID();
        TLot l = new TLot(UUID.randomUUID().toString());
        l.setLgUSERID(user);
        l.setLgFAMILLEID(f);
        l.setLgGROSSISTEID(grossiste);
        l.setStrREFLIVRAISON(bon.getStrREFLIVRAISON());
        l.setStrREFORDER(bon.getLgORDERID().getStrREFORDER());
        l.setIntNUMLOT(numero.isEmpty() ? null : numero);
        l.setDtPEREMPTION(peremption == null ? null : java.sql.Date.valueOf(peremption));
        l.setIntNUMBER(n);
        l.setIntNUMBERGRATUIT(n);
        l.setCurrentStock(n);
        l.setIntQTYVENDUE(0);
        l.setStrSTATUT(statutLot(peremption));
        l.setDtCREATED(new Date());
        l.setDtSORTIEUSINE(l.getDtCREATED());
        l.setDtUPDATED(l.getDtCREATED());
        em.persist(l);
        return l;
    }

    /** Meme regle que l'ajout d'un lot a la reception. */
    private String statutLot(LocalDate peremption) {
        TParameters p = peremption == null ? null : em.find(TParameters.class, Constant.KEY_MONTH_PERIME);
        int mois = p == null ? 0
                : org.apache.commons.lang3.math.NumberUtils.toInt(StringUtils.trim(p.getStrVALUE()), 0);
        return peremption != null && !peremption.isAfter(LocalDate.now().plusMonths(mois))
                ? Constant.STATUT_ENCOURS_PEREMPTION : Constant.STATUT_ENABLE;
    }

    private void journal(TUser user, TBonLivraison bon, TFamille f, TBonLivraisonDetail d, String action, int n,
            boolean avecStock) {
        logService.updateItem(user, bon.getStrREFLIVRAISON(),
                action + " Num BL : " + bon.getStrREFLIVRAISON() + " PRODUIT : " + f.getIntCIP() + " " + f.getStrNAME()
                        + " QUANTITE " + n + (avecStock ? "" : " (déjà comptées, stock inchangé)") + " PAR "
                        + user.getStrFIRSTNAME() + " " + user.getStrLASTNAME(),
                TypeLog.QUANTITE_UG, d);
    }

    private static void refuserSi(String motif) {
        if (motif != null) {
            throw new RefusMetier(motif);
        }
    }

    private static LocalDate jour(TLot l) {
        return new java.sql.Date(l.getDtPEREMPTION().getTime()).toLocalDate();
    }

    private static int zero(Integer v) {
        return v == null ? 0 : v;
    }

    private static int entier(Object v) {
        return v instanceof Boolean ? ((Boolean) v ? 1 : 0) : v == null ? 0 : ((Number) v).intValue();
    }

    private static String texte(Object v) {
        return v == null ? "" : String.valueOf(v);
    }
}
