/*
 * Click nbfs://nbhost/SystemFileSystem/Templates/Licenses/license-default.txt to change this license
 * Click nbfs://nbhost/SystemFileSystem/Templates/Classes/Class.java to edit this template
 */
package rest.service.impl;

import commonTasks.dto.AddLot;
import dal.TFamille;
import dal.TLot;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import javax.persistence.TemporalType;
import javax.persistence.Tuple;
import javax.persistence.TypedQuery;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.LotService;
import rest.service.SessionHelperService;
import rest.service.dto.LotDTO;
import util.Constant;
import util.DateCommonUtils;
import util.FunctionUtils;

/**
 *
 * @author Hermann N'ZI
 */
@Stateless
public class LotServiceImpl implements LotService {

    @EJB
    private SessionHelperService sessionHelperService;
    private static final Logger LOG = Logger.getLogger(LotServiceImpl.class.getName());
    private static final String MVT_QUERY = "SELECT f.int_CIP, f.str_NAME, f.int_PAF, f.int_PRICE,g.str_LIBELLE, l.int_NUM_LOT, l.str_REF_LIVRAISON,l.int_NUMBER, l.int_NUMBER_GRATUIT,\n"
            + "l.dt_SORTIE_USINE, l.dt_PEREMPTION\n" + "FROM t_lot l, t_famille f, t_grossiste g\n"
            + "WHERE l.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND f.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID AND DATE(l.dt_CREATED) BETWEEN ?1 AND ?2";

    private static final String MVT_QUERY2 = "SELECT f.int_CIP, f.str_NAME, f.int_PAF, f.int_PRICE,g.str_LIBELLE, l.int_NUM_LOT, l.str_REF_LIVRAISON,l.int_NUMBER, l.int_NUMBER_GRATUIT,\n"
            + "l.dt_SORTIE_USINE, l.dt_PEREMPTION\n" + "FROM t_lot l, t_famille f, t_grossiste g\n"
            + "WHERE l.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND f.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private final String pattern = "dd/MM/YYYY";
    private final DateTimeFormatter formatter = DateTimeFormatter.ofPattern(pattern);

    private static final String GRID_SELECT = "SELECT l.lg_LOT_ID AS c_lot_id, f.int_CIP AS c_cip, "
            + "f.str_NAME AS c_libelle, l.int_NUM_LOT AS c_numlot, l.str_REF_LIVRAISON AS c_refbl, "
            + "l.str_REF_ORDER AS c_refcmde, l.int_NUMBER AS c_number, l.int_NUMBER_GRATUIT AS c_numbergt, "
            + "g.str_LIBELLE AS c_grossiste, l.dt_CREATED AS c_datesortie, l.dt_PEREMPTION AS c_dateperemption, "
            + "te.str_NAME AS c_etiquette, f.lg_FAMILLE_ID AS c_famille_id " + "FROM t_lot l "
            + "JOIN t_famille f ON l.lg_FAMILLE_ID = f.lg_FAMILLE_ID "
            + "LEFT JOIN t_grossiste g ON l.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID "
            + "LEFT JOIN t_typeetiquette te ON l.lg_TYPEETIQUETTE_ID = te.lg_TYPEETIQUETTE_ID "
            + "WHERE l.dt_CREATED >= ?1 AND l.dt_CREATED < ?2 ";

    private static final String GRID_COUNT = "SELECT COUNT(l.lg_LOT_ID) FROM t_lot l "
            + "JOIN t_famille f ON l.lg_FAMILLE_ID = f.lg_FAMILLE_ID "
            + "WHERE l.dt_CREATED >= ?1 AND l.dt_CREATED < ?2 ";

    private static final String GRID_SEARCH_CLAUSE = "AND (f.str_NAME LIKE ?3 OR f.int_CIP LIKE ?3 "
            + "OR l.str_REF_LIVRAISON LIKE ?3 OR l.str_REF_ORDER LIKE ?3) ";

    private static final DateTimeFormatter DISPLAY_FORMAT = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    @Override
    // appEler dans la ressource
    public JSONObject getAllLots(String dtStart, String dtEnd, String searchValue, int start, int limit) {
        return getAllLots(dtStart, dtEnd, searchValue, null, start, limit);
    }

    /** Plan du 29/11, point 15 : lots venus d'un bon de livraison. */
    public static final String ORIGINE_BL = "BL";
    /** Plan du 29/11, point 15 : lots saisis a la main depuis la fiche article (ni BL ni commande). */
    public static final String ORIGINE_MANUEL = "MANUEL";

    /**
     * Plan du 29/11, point 15 : clause SQL du filtre par origine. Un lot saisi depuis la fiche article n'a ni reference
     * de BL ni reference de commande ; un lot de BL porte la reference du BL. Origine vide ou inconnue : aucun filtre.
     */
    static String clauseOrigine(String origine) {
        String o = origine == null ? "" : origine.trim().toUpperCase();
        if (ORIGINE_BL.equals(o)) {
            return "AND COALESCE(TRIM(l.str_REF_LIVRAISON), '') <> '' ";
        }
        if (ORIGINE_MANUEL.equals(o)) {
            return "AND COALESCE(TRIM(l.str_REF_LIVRAISON), '') = '' AND COALESCE(TRIM(l.str_REF_ORDER), '') = '' ";
        }
        return "";
    }

    @Override
    public JSONObject getAllLots(String dtStart, String dtEnd, String searchValue, String origine, int start,
            int limit) {
        LocalDate startDate = (dtStart == null || dtStart.isEmpty()) ? LocalDate.now() : LocalDate.parse(dtStart);
        LocalDate endDate = (dtEnd == null || dtEnd.isEmpty()) ? LocalDate.now() : LocalDate.parse(dtEnd);
        java.sql.Date pStart = java.sql.Date.valueOf(startDate);
        java.sql.Date pEnd = java.sql.Date.valueOf(endDate.plusDays(1));

        String search = (searchValue == null) ? "" : searchValue.trim();
        boolean hasSearch = !search.isEmpty();
        String searchLike = search + "%";

        String filtre = clauseOrigine(origine);
        long total = countLotsForGrid(pStart, pEnd, hasSearch, searchLike, filtre);
        org.json.JSONArray data = fetchLotsForGrid(pStart, pEnd, hasSearch, searchLike, filtre, start, limit);
        return new JSONObject().put("total", total).put("data", data);
    }

    /**
     * Demande du 29/11 (liste des lots) : TOUTES les lignes du resultat affiche, memes filtres et meme ordre que la
     * grille, sans pagination. Lues par l'export CSV / Excel et par la creation d'inventaire.
     */
    @Override
    public JSONArray lotsDuResultat(String dtStart, String dtEnd, String searchValue, String origine) {
        LocalDate startDate = (dtStart == null || dtStart.isEmpty()) ? LocalDate.now() : LocalDate.parse(dtStart);
        LocalDate endDate = (dtEnd == null || dtEnd.isEmpty()) ? LocalDate.now() : LocalDate.parse(dtEnd);
        String search = (searchValue == null) ? "" : searchValue.trim();
        return fetchLotsForGrid(java.sql.Date.valueOf(startDate), java.sql.Date.valueOf(endDate.plusDays(1)),
                !search.isEmpty(), search + "%", clauseOrigine(origine), 0, 0);
    }

    private long countLotsForGrid(java.sql.Date pStart, java.sql.Date pEnd, boolean hasSearch, String searchLike,
            String filtre) {
        try {
            String sql = (hasSearch ? GRID_COUNT + GRID_SEARCH_CLAUSE : GRID_COUNT) + filtre;
            Query query = em.createNativeQuery(sql).setParameter(1, pStart).setParameter(2, pEnd);
            if (hasSearch) {
                query.setParameter(3, searchLike);
            }
            return ((Number) query.getSingleResult()).longValue();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return 0;
        }
    }

    private org.json.JSONArray fetchLotsForGrid(java.sql.Date pStart, java.sql.Date pEnd, boolean hasSearch,
            String searchLike, String filtre, int start, int limit) {
        org.json.JSONArray array = new org.json.JSONArray();
        try {
            String sql = (hasSearch ? GRID_SELECT + GRID_SEARCH_CLAUSE : GRID_SELECT) + filtre
                    + "ORDER BY l.dt_CREATED DESC";
            Query query = em.createNativeQuery(sql).setParameter(1, pStart).setParameter(2, pEnd);
            if (hasSearch) {
                query.setParameter(3, searchLike);
            }
            if (limit > 0) {
                query.setFirstResult(start);
                query.setMaxResults(limit);
            }
            @SuppressWarnings("unchecked")
            List<Object[]> rows = query.getResultList();
            for (Object[] r : rows) {
                int number = toInt(r[6]);
                int gratuit = toInt(r[7]);
                JSONObject json = new JSONObject();
                json.put("lg_LOT_ID", toStr(r[0]));
                json.put("CIP", toStr(r[1]));
                json.put("LIBELLE", toStr(r[2]));
                json.put("NUMLOT", toStr(r[3]));
                json.put("REFBL", toStr(r[4]));
                json.put("REFCMDE", toStr(r[5]));
                json.put("NUMBER", number - gratuit);
                json.put("NUMBERGT", gratuit);
                json.put("GROSSISTE", toStr(r[8]));
                json.put("DATESORTIE", formatDate(r[9]));
                json.put("DATEPEREMPTION", formatDate(r[10]));
                json.put("ETIQUETTE", toStr(r[11]));
                /* demande du 29/11 : le produit du lot, pour l'inventaire des produits du resultat */
                json.put("lg_FAMILLE_ID", toStr(r[12]));
                array.put(json);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
        }
        return array;
    }

    private static int toInt(Object o) {
        return (o instanceof Number) ? ((Number) o).intValue() : 0;
    }

    private static String toStr(Object o) {
        return (o == null) ? "" : String.valueOf(o);
    }

    private static String formatDate(Object o) {
        if (o instanceof java.util.Date) {
            return new Timestamp(((java.util.Date) o).getTime()).toLocalDateTime().format(DISPLAY_FORMAT);
        }
        return "";
    }

    @Override
    public List<LotDTO> getAllLots(String dtStart, String dtEnd, int limit, int start, boolean all) {
        return fetchAllLots(dtStart, dtEnd, limit, start, all).stream().map(this::build).collect(Collectors.toList());

    }

    private List<Tuple> fetchAllLots(String dtStart, String dtEnd, int limit, int start, boolean all) {
        String sql = MVT_QUERY;
        LOG.log(Level.INFO, "sql---  getAllLots {0}", sql);
        try {
            Query query = em.createNativeQuery(sql, Tuple.class).setParameter(1, java.sql.Date.valueOf(dtStart))
                    .setParameter(2, java.sql.Date.valueOf(dtEnd));
            if (!all) {
                query.setFirstResult(start);
                query.setMaxResults(limit);
            }
            return query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new ArrayList<>();
        }
    }

    private List<Tuple> fetchLots() {
        String sql = MVT_QUERY2;
        LOG.log(Level.INFO, "sql---  getAllLots {0}", sql);
        try {
            Query query = em.createNativeQuery(sql, Tuple.class);

            return query.getResultList();

        } catch (Exception e) {
            LOG.log(Level.SEVERE, null, e);
            return new ArrayList<>();
        }
    }

    private LotDTO build(Tuple t) {

        var dtPeremptionTuple = t.get("dt_PEREMPTION", Timestamp.class);
        String dtPeremption = null;
        if (Objects.nonNull(dtPeremptionTuple)) {
            dtPeremption = dtPeremptionTuple.toLocalDateTime().format(formatter);
        }
        return rest.service.dto.LotDTO.builder()
                // .lgFamilleId(t.get("lg_FAMILLE_ID", String.class))
                .intCip(t.get("int_CIP", String.class)).strName(t.get("str_NAME", String.class))
                .intPaf(t.get("int_PAF", Integer.class)).intPrice(t.get("int_PRICE", Integer.class))
                .lgGrossisteId(t.get("str_LIBELLE", String.class)).intNumLot(t.get("int_NUM_LOT", String.class))
                .strRefLivraison(t.get("str_REF_LIVRAISON", String.class)).intNumber(t.get("int_NUMBER", Integer.class))
                .intNumberGratuit(t.get("int_NUMBER_GRATUIT", Integer.class))
                // date de sortie d'usine facultative (lot saisi sans) : elle faisait echouer toute la liste
                .dtSortieUsine(Objects.nonNull(t.get("dt_SORTIE_USINE", Timestamp.class))
                        ? t.get("dt_SORTIE_USINE", Timestamp.class).toLocalDateTime().format(formatter) : null)
                .dtPeremption(dtPeremption)
                // .dtCreated(t.get("dt_CREATED", Timestamp.class).toLocalDateTime().format(formatter))
                // .dtUpdated(t.get("dt_UPDATED", Timestamp.class).toLocalDateTime().format(formatter))
                // .intQtyVendue(t.get("int_QTY_VENDUE", Integer.class))
                // .lgUserId(t.get("lg_USER_ID", String.class))
                .build();
        /*
         * .heureOpreration(t.get("heureOpreration", String.class)) .dateOpreration(t.get("dateOpreration",
         * java.sql.Date.class).toLocalDate() .format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))).build();
         */
    }

    @Override
    public JSONObject getAllLots() {
        // tous les lots (144 000 sur la copie de l'officine) : la conversion par reflexion d'org.json
        // (new JSONObject(bean)) prenait plus de 40 s ; memes cles, valeurs nulles absentes comme avant
        JSONArray data = new JSONArray();
        this.fetchLots().stream().map(this::build).map(LotServiceImpl::toJson).forEach(data::put);
        return FunctionUtils.returnData(data);
    }

    private static JSONObject toJson(LotDTO l) {
        return new JSONObject().putOpt("intCip", l.getIntCip()).putOpt("intPrice", l.getIntPrice())
                .putOpt("intPaf", l.getIntPaf()).putOpt("intNumLot", l.getIntNumLot())
                .putOpt("intNumber", l.getIntNumber()).putOpt("dtCreated", l.getDtCreated())
                .putOpt("dtUpdated", l.getDtUpdated()).putOpt("lgGrossisteId", l.getLgGrossisteId())
                .putOpt("strRefLivraison", l.getStrRefLivraison()).putOpt("dtSortieUsine", l.getDtSortieUsine())
                .putOpt("dtPeremption", l.getDtPeremption()).putOpt("intNumberGratuit", l.getIntNumberGratuit())
                .putOpt("intQtyVendue", l.getIntQtyVendue()).putOpt("lgUserId", l.getLgUserId())
                .putOpt("lgFamilleId", l.getLgFamilleId()).putOpt("strName", l.getStrName());
    }

    @Override
    public TLot trouverLot(String produitId, String lotIdOuNumero) {
        if (lotIdOuNumero == null || lotIdOuNumero.isBlank() || produitId == null) {
            return null;
        }
        List<TLot> lots = em.createQuery(
                "SELECT o FROM TLot o WHERE o.lgFAMILLEID.lgFAMILLEID = ?1 AND (o.lgLOTID = ?2 OR o.intNUMLOT = ?2)"
                        + " ORDER BY o.currentStock DESC, o.dtPEREMPTION",
                TLot.class).setParameter(1, produitId).setParameter(2, lotIdOuNumero.trim()).setMaxResults(1)
                .getResultList();
        return lots.isEmpty() ? null : lots.get(0);
    }

    @Override
    public void sortirLots(String produitId, TLot lotChoisi, int quantite) {
        int reste = quantite;
        if (lotChoisi != null && reste > 0) {
            Number dispo = (Number) em
                    .createNativeQuery("SELECT COALESCE(current_stock, 0) FROM t_lot WHERE lg_LOT_ID = ?1")
                    .setParameter(1, lotChoisi.getLgLOTID()).getResultList().stream().findFirst().orElse(0);
            int pris = Math.min(reste, Math.max(0, dispo.intValue()));
            if (pris > 0) {
                em.createNativeQuery(
                        "UPDATE t_lot SET current_stock = current_stock - ?1, dt_UPDATED = NOW() WHERE lg_LOT_ID = ?2")
                        .setParameter(1, pris).setParameter(2, lotChoisi.getLgLOTID()).executeUpdate();
                reste -= pris;
            }
        }
        if (reste > 0) {
            pickLot(produitId, reste);
        }
    }

    @Override
    public JSONObject lotsEnStock(String produitId) {
        JSONArray data = new JSONArray();
        @SuppressWarnings("unchecked")
        List<Object[]> lots = em
                .createNativeQuery("SELECT lg_LOT_ID, int_NUM_LOT, DATE_FORMAT(dt_PEREMPTION, '%d/%m/%Y'),"
                        + " current_stock, dt_PEREMPTION <= NOW() FROM t_lot WHERE lg_FAMILLE_ID = ?1 AND current_stock > 0"
                        + " AND int_NUM_LOT IS NOT NULL AND int_NUM_LOT <> '' ORDER BY dt_PEREMPTION, dt_CREATED")
                .setParameter(1, produitId).getResultList();
        for (Object[] l : lots) {
            data.put(new JSONObject().put("lgLOTID", l[0]).put("numLot", l[1]).putOpt("peremption", l[2])
                    .put("stock", ((Number) l[3]).intValue())
                    .put("perime", l[4] != null && ((Number) l[4]).intValue() == 1));
        }
        return new JSONObject().put("success", true).put("total", data.length()).put("data", data);
    }

    @Override
    public void pickLot(String produitId, int quantiteVendue) {
        if (quantiteVendue == 0) {
            return;
        }
        if (quantiteVendue < 0) {
            rendreAuxLots(produitId, -quantiteVendue);
            return;
        }
        int remaining = decrementerLots(findOnlyAvaillableStockByProduitId(produitId, quantiteVendue < 0),
                quantiteVendue);
        // Les unites encore non imputees proviennent physiquement de lots deja
        // perimes : on les decremente aussi, sinon leur current_stock fantome
        // les laisse indefiniment dans la visualisation des perimes alors que
        // tout a ete vendu.
        if (remaining > 0) {
            decrementerLots(findExpiredLotsWithStock(produitId), remaining);
        }
    }

    @Override
    public void pickLot(String produitId, int quantiteVendue, List<String> lotsScannes) {
        if (quantiteVendue <= 0 || lotsScannes == null || lotsScannes.isEmpty()) {
            pickLot(produitId, quantiteVendue);
            return;
        }
        int reste = quantiteVendue;
        for (String numero : lotsScannes) {
            if (reste == 0) {
                break;
            }
            List<TLot> lot = em
                    .createQuery("SELECT t FROM TLot t WHERE t.currentStock > 0 AND t.lgFAMILLEID.lgFAMILLEID = ?1"
                            + " AND UPPER(t.intNUMLOT) = ?2 AND (t.dtPEREMPTION IS NULL OR t.dtPEREMPTION > ?3)"
                            + " ORDER BY t.dtPEREMPTION ASC", TLot.class)
                    .setParameter(1, produitId).setParameter(2, numero.trim().toUpperCase())
                    .setParameter(3, java.sql.Timestamp.valueOf(LocalDateTime.now()), TemporalType.TIMESTAMP)
                    .setMaxResults(1).getResultList();
            /* lot inconnu ou epuise : cette boite est sortie comme les autres (lot le plus proche) */
            reste -= 1 - decrementerLots(lot, 1);
        }
        if (reste > 0) {
            pickLot(produitId, reste);
        }
    }

    /**
     * Annulation d'une vente : les boites reviennent dans les lots.
     *
     * <p>
     * Audit VC-11 (reproduit le 25/10) : tout etait credite au premier lot non perime par date de peremption, sans
     * regarder d'ou les boites etaient sorties (vente sortie du lot B, annulation creditee au lot A : A = 2, B = 3 au
     * lieu de A = 0, B = 5). Les boites reviennent d'abord aux lots entames le plus recemment (ceux que la vente vient
     * de debiter), sans depasser leur quantite recue ; le reste eventuel suit la regle historique.
     * </p>
     */
    private void rendreAuxLots(String produitId, int quantite) {
        List<TLot> entames = em.createQuery(
                "SELECT t FROM TLot t WHERE t.lgFAMILLEID.lgFAMILLEID = ?1"
                        + " AND COALESCE(t.currentStock, 0) < COALESCE(t.intNUMBER, 0) ORDER BY t.dtUPDATED DESC",
                TLot.class).setParameter(1, produitId).getResultList();
        int reste = quantite;
        for (TLot lot : entames) {
            if (reste == 0) {
                break;
            }
            int courant = lot.getCurrentStock() == null ? 0 : lot.getCurrentStock();
            int recu = lot.getIntNUMBER() == null ? 0 : lot.getIntNUMBER();
            int rendu = Math.min(reste, recu - courant);
            if (rendu <= 0) {
                continue;
            }
            lot.setCurrentStock(courant + rendu);
            lot.setDtUPDATED(new Date());
            lot.setLgUSERID(sessionHelperService.getCurrentUser());
            em.merge(lot);
            reste -= rendu;
        }
        if (reste > 0) {
            decrementerLots(findOnlyAvaillableStockByProduitId(produitId, true), -reste);
        }
    }

    private int decrementerLots(List<TLot> lots, int quantite) {
        int remaining = quantite;
        for (var lot : lots) {

            if (remaining == 0) {
                break;
            }

            int take = Math.min(remaining, lot.getCurrentStock());

            lot.setCurrentStock(lot.getCurrentStock() - take);

            lot.setDtUPDATED(new Date());
            lot.setLgUSERID(sessionHelperService.getCurrentUser());
            em.merge(lot);
            remaining -= take;

        }
        return remaining;
    }

    private List<TLot> findExpiredLotsWithStock(String produitId) {
        try {
            return em
                    .createQuery("SELECT t FROM TLot t WHERE t.currentStock > 0 AND t.lgFAMILLEID.lgFAMILLEID = ?1"
                            + " AND t.dtPEREMPTION IS NOT NULL AND t.intNUMLOT IS NOT NULL AND t.dtPEREMPTION <= ?2"
                            + " ORDER BY t.dtPEREMPTION ASC", TLot.class)
                    .setParameter(1, produitId)
                    .setParameter(2, java.sql.Timestamp.valueOf(LocalDateTime.now()), TemporalType.TIMESTAMP)
                    .getResultList();
        } catch (Exception e) {
            LOG.log(Level.INFO, null, e);
            return new ArrayList<>();
        }
    }

    private List<TLot> findOnlyAvaillableStockByProduitId(String produitId, boolean checkedLotSansStock) {

        try {
            TypedQuery<TLot> tq = checkedLotSansStock ? em.createNamedQuery("TLot.findByProduitId", TLot.class)
                    : em.createNamedQuery("TLot.findOnlyAvaillableStockByProduitId", TLot.class);
            tq.setParameter("lgFAMILLEID", produitId);
            tq.setParameter("datePeremtion", java.sql.Timestamp.valueOf(LocalDateTime.now()), TemporalType.TIMESTAMP);
            return tq.getResultList();
        } catch (Exception e) {
            LOG.log(Level.INFO, null, e);
            return new ArrayList<>();
        }
    }

    @Override
    public void addLot(AddLot addLot) {
        TFamille famille = em.find(TFamille.class, addLot.getProduitId());
        TLot lot = new TLot(UUID.randomUUID().toString());
        lot.setDtCREATED(new Date());
        lot.setIntNUMBER(addLot.getQuantity());
        lot.setIntNUMBERGRATUIT(0);
        lot.setIntQTYVENDUE(0);
        lot.setIntNUMLOT(addLot.getNumLot());
        lot.setDtUPDATED(lot.getDtCREATED());
        lot.setLgFAMILLEID(famille);
        lot.setLgGROSSISTEID(famille.getLgGROSSISTEID());
        lot.setDtPEREMPTION(DateCommonUtils.convertLocalDateToDate(LocalDate.parse(addLot.getDatePeremption())));
        lot.setLgUSERID(sessionHelperService.getCurrentUser());
        lot.setStrSTATUT(Constant.STATUT_ENABLE);
        lot.setDtSORTIEUSINE(lot.getDtCREATED());
        lot.setCurrentStock(addLot.getQuantity());
        em.persist(lot);
    }

    /**
     * Suppression d'un lot depuis l'ecran des lots / peremptions de la fiche article.
     *
     * Seule la ligne de t_lot est retiree : le stock du produit, tenu par t_famille_stock, n'est pas touche. Retirer un
     * lot saisi par erreur ne doit pas modifier le stock physique, qui se corrige par un inventaire.
     */
    @Override
    public JSONObject supprimerLot(String lotId) {
        JSONObject r = new JSONObject();
        try {
            if (lotId == null || lotId.trim().isEmpty()) {
                return r.put("success", false).put("message", "Identifiant de lot manquant.");
            }
            dal.TLot lot = em.find(dal.TLot.class, lotId);
            if (lot == null) {
                return r.put("success", false).put("message", "Lot introuvable : il a peut-etre deja ete supprime.");
            }
            em.remove(lot);
            em.flush();
            return r.put("success", true);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "supprimerLot", e);
            try {
                return new JSONObject().put("success", false).put("message",
                        "La suppression a echoue. Veuillez consulter les logs du serveur.");
            } catch (Exception ignore) {
                return r;
            }
        }
    }
}
