package rest.service.impl;

import dal.TEmplacement;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TTypeStockFamille;
import dal.TFamille_;
import dal.TInventaire;
import dal.TInventaireFamille;
import dal.TUser;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.TypedQuery;
import javax.persistence.criteria.CriteriaBuilder;
import javax.persistence.criteria.CriteriaQuery;
import javax.persistence.criteria.Join;
import javax.persistence.criteria.JoinType;
import javax.persistence.criteria.Root;
import javax.persistence.criteria.Predicate;
import org.apache.commons.collections4.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.InventaireService;
import rest.service.SessionHelperService;
import rest.service.inventaire.dto.DetailInventaireDTO;
import rest.service.inventaire.dto.InventaireDTO;
import rest.service.inventaire.dto.RayonDTO;
import rest.service.inventaire.dto.UpdateInventaireDetailDTO;
import util.Constant;
import util.IdGenerator;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Set;
import javax.persistence.Query;

/**
 *
 * @author koben
 */
@Stateless
public class InventaireServiceImpl implements InventaireService {

    private static final Logger LOG = Logger.getLogger(InventaireServiceImpl.class.getName());
    @EJB
    private SessionHelperService sessionHelperService;
    @EJB
    private rest.service.utils.ReportExcelExportService reportExcelExportService;
    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    private static final String INVENTAIRE_QUERY = "INSERT INTO t_inventaire_famille(`lg_INVENTAIRE_ID`,`str_STATUT`,`dt_CREATED`,`boolINVENTAIRE`,`lg_FAMILLE_ID`,`int_NUMBER`,`int_NUMBER_INIT`,`lg_FAMILLE_STOCK_ID`) "
            + " SELECT '{inventaireId}','enable',NOW(),TRUE,  f.`lg_FAMILLE_ID` AS lg_FAMILLE_ID,s.`int_NUMBER_AVAILABLE` ,s.`int_NUMBER_AVAILABLE`,s.`lg_FAMILLE_STOCK_ID` AS lg_FAMILLE_STOCK_ID  FROM t_preenregistrement_detail d JOIN t_preenregistrement p ON d.`lg_PREENREGISTREMENT_ID`=p.`lg_PREENREGISTREMENT_ID` JOIN t_famille f ON f.`lg_FAMILLE_ID`=d.`lg_FAMILLE_ID` JOIN t_famille_stock s ON f.`lg_FAMILLE_ID`=s.`lg_FAMILLE_ID` "
            + " WHERE p.`str_STATUT`='is_Closed' AND p.`b_IS_CANCEL`=1 AND DATE(p.`dt_CREATED`) BETWEEN ?1 AND ?2 AND f.`str_STATUT`='enable' AND s.`lg_EMPLACEMENT_ID`='1' {userClose} GROUP BY  f.`lg_FAMILLE_ID`";

    @Override
    public JSONObject createInventaireFromCanceledList(String dtStart, String dtEnd, String userId, TUser tUser) {
        TInventaire inventaire = createInventaire(tUser, dtStart, dtEnd);
        int response = em
                .createNativeQuery(
                        buildQuery(userId, INVENTAIRE_QUERY.replace("{inventaireId}", inventaire.getLgINVENTAIREID())))
                .setParameter(1, java.sql.Date.valueOf(dtStart)).setParameter(2, java.sql.Date.valueOf(dtEnd))
                .executeUpdate();

        return new JSONObject().put("itemCount", response);
    }

    @Override
    public List<InventaireDTO> fetch(Integer maxResult) {

        try {
            TypedQuery<InventaireDTO> q = em.createQuery(
                    "SELECT new rest.service.inventaire.dto.InventaireDTO( o.lgINVENTAIREID,o.strNAME ) FROM TInventaire o WHERE o.strSTATUT ='enable' ORDER BY  o.dtCREATED DESC",
                    InventaireDTO.class);
            if (Objects.nonNull(maxResult)) {
                q.setMaxResults(maxResult);
            }
            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "fetch", e);
            throw new IllegalStateException("Lecture d'inventaire impossible (fetch)", e);
        }
    }

    @Override
    public List<RayonDTO> fetchRayon(String idInventaire, Integer page, Integer maxResult) {

        try {
            TypedQuery<RayonDTO> q = em.createQuery(
                    "SELECT new rest.service.inventaire.dto.RayonDTO( o.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID,o.lgFAMILLEID.lgZONEGEOID.strCODE,o.lgFAMILLEID.lgZONEGEOID.strLIBELLEE ) FROM TInventaireFamille o   WHERE o.lgINVENTAIREID.lgINVENTAIREID=?1 AND o.boolINVENTAIRE = true  GROUP BY  o.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID ORDER BY  o.lgFAMILLEID.lgZONEGEOID.strLIBELLEE ASC",
                    RayonDTO.class);
            q.setParameter(1, idInventaire);
            if (Objects.nonNull(maxResult) && Objects.nonNull(page)) {
                q.setFirstResult(page);
                q.setMaxResults(maxResult);
            }
            return q.getResultList();
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "fetchRayon", e);
            throw new IllegalStateException("Lecture d'inventaire impossible (fetchRayon)", e);
        }

    }

    /**
     * Demandes des applications mobiles (point 30) : « ANTIBIOTIQUES : 38 / 52 comptés » pour tous les rayons d'un
     * coup, au lieu de deux listes completes par rayon. Memes rayons que {@code fetchRayon} ; un produit est compte une
     * fois par ligne d'inventaire (les grossistes du produit ne le dupliquent pas). Comptes = lignes a inventorier deja
     * saisies, comme {@code detailsTouchedRayon}.
     */
    @Override
    public org.json.JSONArray etatRayons(String idInventaire, boolean avecAuteurs) {
        if (idInventaire == null || em.find(TInventaire.class, idInventaire) == null) {
            return null;
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> lignes = em.createNativeQuery("SELECT z.lg_ZONE_GEO_ID, z.str_CODE, z.str_LIBELLEE,"
                    + " COUNT(DISTINCT CASE WHEN i.bool_INVENTAIRE = 1 THEN i.lg_INVENTAIRE_FAMILLE_ID END),"
                    + " COUNT(DISTINCT CASE WHEN i.bool_INVENTAIRE = 1 AND i.dt_UPDATED IS NOT NULL"
                    + "   THEN i.lg_INVENTAIRE_FAMILLE_ID END),"
                    + " DATE_FORMAT(MAX(CASE WHEN i.bool_INVENTAIRE = 1 THEN i.dt_UPDATED END), '%Y-%m-%dT%H:%i:%s'),"
                    + (avecAuteurs ? " GROUP_CONCAT(DISTINCT CASE WHEN i.bool_INVENTAIRE = 1 THEN u.str_LOGIN END"
                            + " ORDER BY u.str_LOGIN SEPARATOR ',')" : " ''")
                    + " FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID"
                    + " JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
                    + (avecAuteurs ? " LEFT JOIN t_user u ON u.lg_USER_ID = i.str_UPDATED_ID" : "")
                    + " WHERE i.lg_INVENTAIRE_ID = ?1 GROUP BY z.lg_ZONE_GEO_ID, z.str_CODE, z.str_LIBELLEE"
                    // demandes serveur (47) : seulement les rayons qui ont des lignes a compter
                    + " HAVING COUNT(DISTINCT CASE WHEN i.bool_INVENTAIRE = 1 THEN i.lg_INVENTAIRE_FAMILLE_ID END) > 0"
                    + " ORDER BY z.str_LIBELLEE ASC").setParameter(1, idInventaire).getResultList();
            org.json.JSONArray sortie = new org.json.JSONArray();
            for (Object[] r : lignes) {
                int total = ((Number) r[3]).intValue(), comptes = ((Number) r[4]).intValue();
                JSONObject o = new JSONObject().put("rayonId", r[0]).put("code", r[1] == null ? "" : r[1])
                        .put("libelle", r[2] == null ? "" : r[2]).put("totalProduits", total).put("comptes", comptes)
                        .put("restants", total - comptes).put("derniereSaisie", r[5] == null ? JSONObject.NULL : r[5]);
                if (avecAuteurs) {
                    o.put("auteurs", r[6] == null ? new org.json.JSONArray()
                            : new org.json.JSONArray(java.util.Arrays.asList(String.valueOf(r[6]).split(","))));
                }
                sortie.put(o);
            }
            return sortie;
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "etatRayons", e);
            throw new IllegalStateException("Lecture d'inventaire impossible (etatRayons)", e);
        }
    }

    static final int VERSEMENT_MAX_LIGNES = 500;

    /**
     * Demandes des applications mobiles (point 37) : une collecte hors ligne versee en une requete, au lieu d'une
     * lecture puis d'une ecriture par produit. En mode « ajouter », la quantite s'ajoute en base dans la meme
     * instruction (deux terminaux qui versent en meme temps : somme exacte) ; une ligne jamais comptee part de 0 et non
     * du stock theorique. La cle du terminal rend le versement idempotent.
     */
    @Override
    public JSONObject versement(String idInventaire, JSONObject corps, TUser auteur) {
        String cle = corps == null ? "" : StringUtils.trimToEmpty(corps.optString("cle", ""));
        String mode = corps == null ? "" : corps.optString("mode", "");
        JSONArray lignes = corps == null ? null : corps.optJSONArray("lignes");
        if (cle.isEmpty() || cle.length() > 64 || lignes == null
                || !("ajouter".equals(mode) || "remplacer".equals(mode))) {
            return new JSONObject().put("status", 400).put("success", 0).put("code", "REQUETE_INVALIDE").put("message",
                    "Attendu : {cle, mode: ajouter|remplacer, lignes: [{code, quantite}]}.");
        }
        if (lignes.length() > VERSEMENT_MAX_LIGNES) {
            return new JSONObject().put("status", 413).put("success", 0).put("code", "TROP_DE_LIGNES").put("message",
                    VERSEMENT_MAX_LIGNES + " lignes au plus par versement.");
        }
        /*
         * Seconde relecture Codex du 13/12 : l'etat est lu sous le verrou de l'inventaire, avant toute autre lecture :
         * un versement arrive pendant la cloture attend sa fin, puis la voit close (sinon il ecrivait sur une ligne
         * close).
         */
        @SuppressWarnings("unchecked")
        List<Object[]> etat = idInventaire == null ? java.util.Collections.emptyList()
                : em.createNativeQuery(
                        "SELECT str_STATUT, str_NAME FROM t_inventaire WHERE lg_INVENTAIRE_ID = ?1" + " FOR UPDATE")
                        .setParameter(1, idInventaire).getResultList();
        if (etat.isEmpty()) {
            return new JSONObject().put("status", 410).put("success", 0).put("code", "INVENTAIRE_INCONNU");
        }
        String statutVerrouille = String.valueOf(etat.get(0)[0]);
        if (Constant.STATUT_IS_CLOSED.equals(statutVerrouille) || Constant.STATUT_DELETE.equals(statutVerrouille)) {
            return new JSONObject().put("status", 409).put("success", 0).put("code", "INVENTAIRE_CLOTURE")
                    .put("message", "Inventaire « " + etat.get(0)[1] + " » clôturé : rien n'a été enregistré.");
        }
        em.createNativeQuery("DELETE FROM t_inventaire_versement WHERE created_at < NOW() - INTERVAL 30 DAY")
                .executeUpdate();
        String empreinte = empreinte(mode + "|" + lignes.toString());
        // la cle est reservee d'abord : un second envoi simultane attend la fin du premier, puis lit son rapport
        int reservee = em
                .createNativeQuery("INSERT IGNORE INTO t_inventaire_versement (cle, lg_INVENTAIRE_ID,"
                        + " empreinte, rapport, lg_USER_ID, created_at) VALUES (?1, ?2, ?3, '{}', ?4, NOW())")
                .setParameter(1, cle).setParameter(2, idInventaire).setParameter(3, empreinte)
                .setParameter(4, auteur == null ? null : auteur.getLgUSERID()).executeUpdate();
        if (reservee == 0) {
            @SuppressWarnings("unchecked")
            List<Object[]> l = em
                    .createNativeQuery(
                            "SELECT lg_INVENTAIRE_ID, empreinte, rapport FROM t_inventaire_versement WHERE cle = ?1")
                    .setParameter(1, cle).getResultList();
            if (l.isEmpty() || !idInventaire.equals(l.get(0)[0]) || !empreinte.equals(l.get(0)[1])) {
                return new JSONObject().put("status", 409).put("success", 0).put("code", "CLE_REUTILISEE")
                        .put("message", "Cette clé a déjà servi pour un autre versement.");
            }
            return new JSONObject(String.valueOf(l.get(0)[2])).put("status", 200).put("dejaTraite", true);
        }
        JSONArray sortie = new JSONArray();
        int nOk = 0, nInconnu = 0, nAmbigu = 0, nRefuse = 0;
        for (int i = 0; i < lignes.length(); i++) {
            JSONObject e = lignes.optJSONObject(i);
            String code = e == null ? "" : StringUtils.trimToEmpty(e.optString("code", ""));
            JSONObject r = new JSONObject().put("index", i).put("code", code);
            Object q = e == null ? null : e.opt("quantite");
            int quantite = q instanceof Number && ((Number) q).doubleValue() == Math.rint(((Number) q).doubleValue())
                    ? ((Number) q).intValue() : -1;
            r.put("quantite", q == null ? JSONObject.NULL : q);
            if (code.isEmpty() || quantite < 0 || quantite > 1_000_000) {
                sortie.put(
                        r.put("statut", "refuse").put("motif", code.isEmpty() ? "Code absent." : "Quantité invalide."));
                nRefuse++;
                continue;
            }
            // le code tel quel d'abord, puis ses autres formes (49 : GTIN-14 -> EAN-13, EAN-13 34009 -> CIP7)
            List<Object[]> trouvees = new ArrayList<>();
            for (String forme : util.CodeProduit.formes(code)) {
                @SuppressWarnings("unchecked")
                List<Object[]> l = em.createNativeQuery("SELECT i.lg_INVENTAIRE_FAMILLE_ID, f.int_CIP, f.str_NAME,"
                        + " i.str_STATUT FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID"
                        + " WHERE i.lg_INVENTAIRE_ID = ?1 AND i.bool_INVENTAIRE = 1 AND (f.int_CIP = ?2 OR f.int_EAN13 = ?2"
                        + " OR f.code_ean_fabriquant = ?2 OR EXISTS (SELECT 1 FROM t_famille_grossiste g"
                        + " WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_CODE_ARTICLE = ?2))")
                        .setParameter(1, idInventaire).setParameter(2, forme).getResultList();
                if (!l.isEmpty()) {
                    trouvees = l;
                    break;
                }
            }
            if (trouvees.isEmpty()) {
                sortie.put(r.put("statut", "inconnu"));
                nInconnu++;
                continue;
            }
            if (trouvees.size() > 1) {
                JSONArray possibles = new JSONArray();
                trouvees.forEach(t -> possibles.put(new JSONObject().put("id", String.valueOf(t[0]))
                        .put("cip", t[1] == null ? "" : t[1]).put("libelle", t[2] == null ? "" : t[2])));
                sortie.put(r.put("statut", "ambigu").put("lignesPossibles", possibles));
                nAmbigu++;
                continue;
            }
            String ligneId = String.valueOf(trouvees.get(0)[0]);
            if (Constant.STATUT_IS_CLOSED.equals(trouvees.get(0)[3])) {
                sortie.put(r.put("statut", "refuse").put("ligneId", ligneId).put("motif", "Ligne clôturée."));
                nRefuse++;
                continue;
            }
            em.createNativeQuery("ajouter".equals(mode)
                    ? "UPDATE t_inventaire_famille SET int_NUMBER = CASE WHEN dt_UPDATED IS NULL THEN ?1"
                            + " ELSE int_NUMBER + ?1 END, dt_UPDATED = NOW(), str_UPDATED_ID = ?2"
                            + " WHERE lg_INVENTAIRE_FAMILLE_ID = ?3"
                    : "UPDATE t_inventaire_famille SET int_NUMBER = ?1, dt_UPDATED = NOW(), str_UPDATED_ID = ?2"
                            + " WHERE lg_INVENTAIRE_FAMILLE_ID = ?3")
                    .setParameter(1, quantite).setParameter(2, auteur == null ? null : auteur.getLgUSERID())
                    .setParameter(3, ligneId).executeUpdate();
            Object finale = em
                    .createNativeQuery(
                            "SELECT int_NUMBER FROM t_inventaire_famille WHERE lg_INVENTAIRE_FAMILLE_ID = ?1")
                    .setParameter(1, ligneId).getSingleResult();
            sortie.put(r.put("statut", "ok").put("ligneId", ligneId).put("quantiteFinale", finale));
            nOk++;
        }
        JSONObject rapport = new JSONObject().put("success", 1).put("dejaTraite", false).put("mode", mode)
                .put("total", lignes.length()).put("ok", nOk).put("inconnu", nInconnu).put("ambigu", nAmbigu)
                .put("refuse", nRefuse).put("lignes", sortie);
        em.createNativeQuery("UPDATE t_inventaire_versement SET rapport = ?1 WHERE cle = ?2")
                .setParameter(1, rapport.toString()).setParameter(2, cle).executeUpdate();
        // les entites deja chargees dans ce contexte ne doivent pas masquer les ecritures directes
        em.getEntityManagerFactory().getCache().evict(TInventaireFamille.class);
        return rapport.put("status", 200);
    }

    private static String empreinte(String texte) {
        try {
            byte[] h = java.security.MessageDigest.getInstance("SHA-256")
                    .digest(texte.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : h) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * Demandes serveur (50) : auteur de la derniere saisie (str_UPDATED_ID) sur les lignes lues par les routes
     * ws/inventaires/details*, en une seule requete pour toute la page.
     */
    private List<DetailInventaireDTO> avecAuteurs(List<DetailInventaireDTO> lignes) {
        if (lignes == null || lignes.isEmpty()) {
            return lignes;
        }
        List<Long> ids = new ArrayList<>();
        lignes.forEach(l -> ids.add(l.getId()));
        Map<String, Object[]> auteurs = new HashMap<>();
        for (int debut = 0; debut < ids.size(); debut += 1000) {
            List<Long> lot = ids.subList(debut, Math.min(ids.size(), debut + 1000));
            StringBuilder marques = new StringBuilder();
            for (int i = 0; i < lot.size(); i++) {
                marques.append(i == 0 ? "?" : ",?").append(i + 1);
            }
            javax.persistence.Query q = em
                    .createNativeQuery("SELECT i.lg_INVENTAIRE_FAMILLE_ID, u.lg_USER_ID, u.str_LOGIN,"
                            + " TRIM(CONCAT(IFNULL(u.str_FIRST_NAME, ''), ' ', IFNULL(u.str_LAST_NAME, '')))"
                            + " FROM t_inventaire_famille i JOIN t_user u ON u.lg_USER_ID = i.str_UPDATED_ID"
                            + " WHERE i.lg_INVENTAIRE_FAMILLE_ID IN (" + marques + ")");
            for (int i = 0; i < lot.size(); i++) {
                q.setParameter(i + 1, lot.get(i));
            }
            @SuppressWarnings("unchecked")
            List<Object[]> l = q.getResultList();
            l.forEach(r -> auteurs.put(String.valueOf(r[0]), r));
        }
        for (DetailInventaireDTO d : lignes) {
            Object[] a = auteurs.get(String.valueOf(d.getId()));
            if (a != null) {
                d.setAuteur((String) a[1], (String) a[2], (String) a[3]);
            }
        }
        return lignes;
    }

    @Override
    public List<DetailInventaireDTO> fetchDetails(String idInventaire, String idRayon, String query, Integer page,
            Integer maxResult) {
        try {
            StringBuilder jpql = new StringBuilder(
                    "SELECT DISTINCT new rest.service.inventaire.dto.DetailInventaireDTO(" + " o.lgINVENTAIREFAMILLEID,"
                            + " o.lgFAMILLEID.strNAME," + " o.lgFAMILLEID.intCIP," + " o.lgFAMILLEID.intPAF,"
                            + " o.lgFAMILLEID.intPRICE," + " o.intNUMBERINIT," + " o.intNUMBER," + "o.boolINVENTAIRE,"
                            + " o.dtUPDATED," + " o.strCOMMENTAIRE" + ") " + "FROM TInventaireFamille o "
                            + "LEFT JOIN o.lgFAMILLEID.tFamilleGrossisteCollection st "
                            + "WHERE o.lgINVENTAIREID.lgINVENTAIREID = :idInventaire " + " AND o.boolINVENTAIRE=true "
                            + "AND o.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID = :idRayon");

            if (StringUtils.isNotBlank(query)) {
                jpql.append(" AND (" + " o.lgFAMILLEID.intCIP LIKE :search "
                        + " OR LOWER(o.lgFAMILLEID.strNAME) LIKE :searchLower "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.codeEanFabriquant)) LIKE :search "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.intEAN13)) LIKE :search "
                        + " OR st.strCODEARTICLE LIKE :search " + " OR o.lgFAMILLEID.lgFAMILLEID LIKE :search " + ")");
            }

            jpql.append(" ORDER BY o.lgFAMILLEID.strNAME ASC");

            TypedQuery<DetailInventaireDTO> q = em.createQuery(jpql.toString(), DetailInventaireDTO.class);
            q.setParameter("idInventaire", idInventaire);
            q.setParameter("idRayon", idRayon);

            if (StringUtils.isNotBlank(query)) {
                String trimmed = query.trim();
                q.setParameter("search", trimmed + "%");
                q.setParameter("searchLower", trimmed.toLowerCase() + "%");
            }

            if (Objects.nonNull(maxResult) && Objects.nonNull(page)) {
                q.setFirstResult(page);
                q.setMaxResults(maxResult);
            }

            return avecAuteurs(q.getResultList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "fetchDetails", e);
            throw new IllegalStateException("Lecture d'inventaire impossible (fetchDetails)", e);
        }
    }

    @Override
    public List<DetailInventaireDTO> fetchDetailsUntouchedRayon(String idInventaire, String idRayon, String query,
            Integer page, Integer maxResult) {
        try {
            StringBuilder jpql = new StringBuilder(
                    "SELECT DISTINCT new rest.service.inventaire.dto.DetailInventaireDTO(" + " o.lgINVENTAIREFAMILLEID,"
                            + " o.lgFAMILLEID.strNAME," + " o.lgFAMILLEID.intCIP," + " o.lgFAMILLEID.intPAF,"
                            + " o.lgFAMILLEID.intPRICE," + " o.intNUMBERINIT," + " o.intNUMBER," + "o.boolINVENTAIRE,"
                            + " o.dtUPDATED," + " o.strCOMMENTAIRE" + ") " + "FROM TInventaireFamille o "
                            + "LEFT JOIN o.lgFAMILLEID.tFamilleGrossisteCollection st "
                            + "WHERE o.lgINVENTAIREID.lgINVENTAIREID = :idInventaire " + " AND o.boolINVENTAIRE=true "
                            + "AND o.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID = :idRayon " + "AND o.dtUPDATED IS NULL ");

            if (StringUtils.isNotBlank(query)) {
                jpql.append(" AND (" + " o.lgFAMILLEID.intCIP LIKE :search "
                        + " OR LOWER(o.lgFAMILLEID.strNAME) LIKE :searchLower "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.codeEanFabriquant)) LIKE :search "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.intEAN13)) LIKE :search "
                        + " OR st.strCODEARTICLE LIKE :search " + " OR o.lgFAMILLEID.lgFAMILLEID LIKE :search " + ")");
            }

            jpql.append(" ORDER BY o.lgFAMILLEID.strNAME ASC");

            TypedQuery<DetailInventaireDTO> q = em.createQuery(jpql.toString(), DetailInventaireDTO.class);
            q.setParameter("idInventaire", idInventaire);
            q.setParameter("idRayon", idRayon);

            if (StringUtils.isNotBlank(query)) {
                String trimmed = query.trim();
                q.setParameter("search", trimmed + "%");
                q.setParameter("searchLower", trimmed.toLowerCase() + "%");
            }

            if (Objects.nonNull(maxResult) && Objects.nonNull(page)) {
                q.setFirstResult(page);
                q.setMaxResults(maxResult);
            }

            return avecAuteurs(q.getResultList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "fetchDetailsUntouchedRayon", e);
            throw new IllegalStateException("Lecture d'inventaire impossible (fetchDetailsUntouchedRayon)", e);
        }
    }

    @Override
    public List<DetailInventaireDTO> fetchDetailsTouchedRayon(String idInventaire, String idRayon, String query,
            Integer page, Integer maxResult) {
        try {
            StringBuilder jpql = new StringBuilder(
                    "SELECT DISTINCT new rest.service.inventaire.dto.DetailInventaireDTO(" + " o.lgINVENTAIREFAMILLEID,"
                            + " o.lgFAMILLEID.strNAME," + " o.lgFAMILLEID.intCIP," + " o.lgFAMILLEID.intPAF,"
                            + " o.lgFAMILLEID.intPRICE," + " o.intNUMBERINIT," + " o.intNUMBER," + "o.boolINVENTAIRE,"
                            + " o.dtUPDATED," + " o.strCOMMENTAIRE" + ") " + "FROM TInventaireFamille o "
                            + "LEFT JOIN o.lgFAMILLEID.tFamilleGrossisteCollection st "
                            + "WHERE o.lgINVENTAIREID.lgINVENTAIREID = :idInventaire " + " AND o.boolINVENTAIRE=true "
                            + "AND o.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID = :idRayon " + "AND o.dtUPDATED IS NOT NULL ");

            if (StringUtils.isNotBlank(query)) {
                jpql.append(" AND (" + " o.lgFAMILLEID.intCIP LIKE :search "
                        + " OR LOWER(o.lgFAMILLEID.strNAME) LIKE :searchLower "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.codeEanFabriquant)) LIKE :search "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.intEAN13)) LIKE :search "
                        + " OR st.strCODEARTICLE LIKE :search " + " OR o.lgFAMILLEID.lgFAMILLEID LIKE :search " + ")");
            }

            jpql.append(" ORDER BY o.lgFAMILLEID.strNAME ASC");

            TypedQuery<DetailInventaireDTO> q = em.createQuery(jpql.toString(), DetailInventaireDTO.class);
            q.setParameter("idInventaire", idInventaire);
            q.setParameter("idRayon", idRayon);

            if (StringUtils.isNotBlank(query)) {
                String trimmed = query.trim();
                q.setParameter("search", trimmed + "%");
                q.setParameter("searchLower", trimmed.toLowerCase() + "%");
            }

            if (Objects.nonNull(maxResult) && Objects.nonNull(page)) {
                q.setFirstResult(page);
                q.setMaxResults(maxResult);
            }

            return avecAuteurs(q.getResultList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "fetchDetailsTouchedRayon", e);
            throw new IllegalStateException("Lecture d'inventaire impossible (fetchDetailsTouchedRayon)", e);
        }
    }

    @Override
    public List<DetailInventaireDTO> fetchDetailsAll(String idInventaire, String query, Integer page,
            Integer maxResult) {
        try {
            StringBuilder jpql = new StringBuilder(
                    "SELECT DISTINCT new rest.service.inventaire.dto.DetailInventaireDTO(" + " o.lgINVENTAIREFAMILLEID,"
                            + " o.lgFAMILLEID.strNAME," + " o.lgFAMILLEID.intCIP," + " o.lgFAMILLEID.intPAF,"
                            + " o.lgFAMILLEID.intPRICE," + " o.intNUMBERINIT," + " o.intNUMBER," + "o.boolINVENTAIRE,"
                            + " o.dtUPDATED," + " o.strCOMMENTAIRE" + ") " + "FROM TInventaireFamille o "
                            + "LEFT JOIN o.lgFAMILLEID.tFamilleGrossisteCollection st "
                            + "WHERE o.lgINVENTAIREID.lgINVENTAIREID = :idInventaire" + " AND o.boolINVENTAIRE=true ");

            if (StringUtils.isNotBlank(query)) {
                jpql.append(" AND (" + " o.lgFAMILLEID.intCIP LIKE :search "
                        + " OR LOWER(o.lgFAMILLEID.strNAME) LIKE :searchLower "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.codeEanFabriquant)) LIKE :search "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.intEAN13)) LIKE :search "
                        + " OR st.strCODEARTICLE LIKE :search " + " OR o.lgFAMILLEID.lgFAMILLEID LIKE :search " + ")");
            }

            jpql.append(" ORDER BY o.lgFAMILLEID.strNAME ASC");

            TypedQuery<DetailInventaireDTO> q = em.createQuery(jpql.toString(), DetailInventaireDTO.class);
            q.setParameter("idInventaire", idInventaire);

            if (StringUtils.isNotBlank(query)) {
                String trimmed = query.trim();
                q.setParameter("search", trimmed + "%");
                q.setParameter("searchLower", trimmed.toLowerCase() + "%");
            }

            if (Objects.nonNull(maxResult) && Objects.nonNull(page)) {
                q.setFirstResult(page);
                q.setMaxResults(maxResult);
            }

            return avecAuteurs(q.getResultList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "fetchDetailsAll", e);
            throw new IllegalStateException("Lecture d'inventaire impossible (fetchDetailsAll)", e);
        }
    }

    @Override
    public List<DetailInventaireDTO> fetchDetailsAllUntouched(String idInventaire, String query, Integer page,
            Integer maxResult) {
        try {
            StringBuilder jpql = new StringBuilder(
                    "SELECT DISTINCT new rest.service.inventaire.dto.DetailInventaireDTO(" + " o.lgINVENTAIREFAMILLEID,"
                            + " o.lgFAMILLEID.strNAME," + " o.lgFAMILLEID.intCIP," + " o.lgFAMILLEID.intPAF,"
                            + " o.lgFAMILLEID.intPRICE," + " o.intNUMBERINIT," + " o.intNUMBER," + "o.boolINVENTAIRE,"
                            + " o.dtUPDATED," + " o.strCOMMENTAIRE" + ") " + "FROM TInventaireFamille o "
                            + "LEFT JOIN o.lgFAMILLEID.tFamilleGrossisteCollection st "
                            + "WHERE o.lgINVENTAIREID.lgINVENTAIREID = :idInventaire " + "AND o.dtUPDATED IS NULL" // ✅
                            + " AND o.boolINVENTAIRE=true " // filtre
            // “non
            // touché”
            );

            if (StringUtils.isNotBlank(query)) {
                jpql.append(" AND (" + " o.lgFAMILLEID.intCIP LIKE :search "
                        + " OR LOWER(o.lgFAMILLEID.strNAME) LIKE :searchLower "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.codeEanFabriquant)) LIKE :search "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.intEAN13)) LIKE :search "
                        + " OR st.strCODEARTICLE LIKE :search " + " OR o.lgFAMILLEID.lgFAMILLEID LIKE :search " + ")");
            }

            jpql.append(" ORDER BY o.lgFAMILLEID.strNAME ASC");

            TypedQuery<DetailInventaireDTO> q = em.createQuery(jpql.toString(), DetailInventaireDTO.class);
            q.setParameter("idInventaire", idInventaire);

            if (StringUtils.isNotBlank(query)) {
                String trimmed = query.trim();
                q.setParameter("search", trimmed + "%");
                q.setParameter("searchLower", trimmed.toLowerCase() + "%");
            }

            if (Objects.nonNull(maxResult) && Objects.nonNull(page)) {
                q.setFirstResult(page);
                q.setMaxResults(maxResult);
            }

            return avecAuteurs(q.getResultList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "fetchDetailsAllUntouched", e);
            throw new IllegalStateException("Lecture d'inventaire impossible (fetchDetailsAllUntouched)", e);
        }
    }

    @Override
    public List<DetailInventaireDTO> fetchDetailsAllTouched(String idInventaire, String query, Integer page,
            Integer maxResult) {
        try {
            StringBuilder jpql = new StringBuilder(
                    "SELECT DISTINCT new rest.service.inventaire.dto.DetailInventaireDTO(" + " o.lgINVENTAIREFAMILLEID,"
                            + " o.lgFAMILLEID.strNAME," + " o.lgFAMILLEID.intCIP," + " o.lgFAMILLEID.intPAF,"
                            + " o.lgFAMILLEID.intPRICE," + " o.intNUMBERINIT," + " o.intNUMBER," + "o.boolINVENTAIRE,"
                            + " o.dtUPDATED," + " o.strCOMMENTAIRE" + ") " + "FROM TInventaireFamille o "
                            + "LEFT JOIN o.lgFAMILLEID.tFamilleGrossisteCollection st "
                            + "WHERE o.lgINVENTAIREID.lgINVENTAIREID = :idInventaire " + "AND o.dtUPDATED IS NOT NULL" // ✅
                            + " AND o.boolINVENTAIRE=true "
            // filtre
            // “non
            // touché”
            );

            if (StringUtils.isNotBlank(query)) {
                jpql.append(" AND (" + " o.lgFAMILLEID.intCIP LIKE :search "
                        + " OR LOWER(o.lgFAMILLEID.strNAME) LIKE :searchLower "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.codeEanFabriquant)) LIKE :search "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.intEAN13)) LIKE :search "
                        + " OR st.strCODEARTICLE LIKE :search " + " OR o.lgFAMILLEID.lgFAMILLEID LIKE :search " + ")");
            }

            jpql.append(" ORDER BY o.lgFAMILLEID.strNAME ASC");

            TypedQuery<DetailInventaireDTO> q = em.createQuery(jpql.toString(), DetailInventaireDTO.class);
            q.setParameter("idInventaire", idInventaire);

            if (StringUtils.isNotBlank(query)) {
                String trimmed = query.trim();
                q.setParameter("search", trimmed + "%");
                q.setParameter("searchLower", trimmed.toLowerCase() + "%");
            }

            if (Objects.nonNull(maxResult) && Objects.nonNull(page)) {
                q.setFirstResult(page);
                q.setMaxResults(maxResult);
            }

            return avecAuteurs(q.getResultList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "fetchDetailsAllTouched", e);
            throw new IllegalStateException("Lecture d'inventaire impossible (fetchDetailsAllTouched)", e);
        }
    }

    @Override
    public List<DetailInventaireDTO> fetchDetailsAllEcarts(String idInventaire, String query, Integer page,
            Integer maxResult) {
        try {
            StringBuilder jpql = new StringBuilder(
                    "SELECT DISTINCT new rest.service.inventaire.dto.DetailInventaireDTO(" + " o.lgINVENTAIREFAMILLEID,"
                            + " o.lgFAMILLEID.strNAME," + " o.lgFAMILLEID.intCIP," + " o.lgFAMILLEID.intPAF,"
                            + " o.lgFAMILLEID.intPRICE," + " o.intNUMBERINIT," + " o.intNUMBER," + "o.boolINVENTAIRE,"
                            + " o.dtUPDATED," + " o.strCOMMENTAIRE" + ") " + "FROM TInventaireFamille o "
                            + "LEFT JOIN o.lgFAMILLEID.tFamilleGrossisteCollection st "
                            + "WHERE o.lgINVENTAIREID.lgINVENTAIREID = :idInventaire " + "AND o.boolINVENTAIRE=true "
                            + "AND COALESCE(o.intNUMBERINIT, 0) <> COALESCE(o.intNUMBER, 0)");

            if (StringUtils.isNotBlank(query)) {
                jpql.append(" AND (" + " o.lgFAMILLEID.intCIP LIKE :search "
                        + " OR LOWER(o.lgFAMILLEID.strNAME) LIKE :searchLower "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.codeEanFabriquant)) LIKE :search "
                        + " OR TRIM(CONCAT('', o.lgFAMILLEID.intEAN13)) LIKE :search "
                        + " OR st.strCODEARTICLE LIKE :search " + " OR o.lgFAMILLEID.lgFAMILLEID LIKE :search " + ")");
            }

            jpql.append(" ORDER BY o.lgFAMILLEID.strNAME ASC");

            TypedQuery<DetailInventaireDTO> q = em.createQuery(jpql.toString(), DetailInventaireDTO.class);
            q.setParameter("idInventaire", idInventaire);

            if (StringUtils.isNotBlank(query)) {
                String trimmed = query.trim();
                q.setParameter("search", trimmed + "%");
                q.setParameter("searchLower", trimmed.toLowerCase() + "%");
            }

            if (Objects.nonNull(maxResult) && Objects.nonNull(page)) {
                q.setFirstResult(page);
                q.setMaxResults(maxResult);
            }

            return avecAuteurs(q.getResultList());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "fetchDetailsAllEcarts", e);
            throw new IllegalStateException("Lecture d'inventaire impossible (fetchDetailsAllEcarts)", e);
        }
    }

    @Override
    public JSONObject updateQuantiteLigne(Long ligneId, Integer quantite) {
        JSONObject json = new JSONObject();
        if (ligneId == null) {
            return json.put("success", 0).put("errors", "Ligne d'inventaire non identifiee.");
        }
        if (quantite == null || quantite < 0) {
            return json.put("success", 0).put("errors", "Quantite invalide.");
        }
        TInventaireFamille ligne = em.find(TInventaireFamille.class, ligneId);
        if (ligne == null) {
            // L'ancienne page partait en erreur technique dans ce cas ; on rend un refus lisible.
            return json.put("success", 0).put("errors", "Cette ligne d'inventaire n'existe plus.");
        }
        String cloture = refusInventaireCloture(ligne);
        if (cloture != null) {
            // forme de cette route : 200 + success 0 (404/405 y voudrait dire « route absente » pour les terminaux)
            return json.put("success", 0).put("code", "INVENTAIRE_CLOTURE").put("errors", cloture);
        }
        ligne.setIntNUMBER(quantite);
        ligne.setDtUPDATED(new Date());
        // Auteur de la saisie. La colonne restait vide sur ce chemin, ce qui privait le filtre
        // par utilisateur de la fiche de toute matiere : filtrer sur quelqu'un ne rendait rien.
        try {
            TUser auteur = sessionHelperService.getCurrentUser();
            if (auteur != null) {
                ligne.setStrUPDATEDID(auteur.getLgUSERID());
            }
        } catch (Exception e) {
            // L'auteur n'est qu'une trace : son absence ne doit pas empecher d'enregistrer le comptage.
            LOG.log(Level.WARNING, "updateQuantiteLigne : auteur non identifie", e);
        }
        em.merge(ligne);
        return json.put("success", 1).put("int_NUMBER", quantite);
    }

    /** Demande 82 A : mode de la saisie ; absent = remplacer (terminaux actuels) ; null = mode inconnu. */
    public static String modeSaisie(String mode) {
        String m = StringUtils.trimToEmpty(mode).toLowerCase(java.util.Locale.ROOT);
        if (m.isEmpty() || "remplacer".equals(m)) {
            return "remplacer";
        }
        return "ajouter".equals(m) ? "ajouter" : null;
    }

    /** Demande 82 A : cle de la saisie donnee par le terminal, 16 a 64 caracteres sans espace autour. */
    public static boolean cleValide(String cle) {
        String c = StringUtils.trimToEmpty(cle);
        return c.length() >= 16 && c.length() <= 64;
    }

    /** Demande 82 A : meme regle que le versement en lot ; une ligne jamais comptee part de 0, pas du stock. */
    public static int quantiteApresAjout(boolean dejaComptee, int ancienne, int saisie) {
        return dejaComptee ? ancienne + saisie : saisie;
    }

    /** Demande 82 A : la quantite finale n'est rendue qu'avec le droit de voir le deja compte. */
    public static JSONObject reponseAjout(long id, int finale, int ajoute, boolean dejaTraite, boolean voirDejaCompte) {
        JSONObject r = new JSONObject().put("success", 1).put("id", id).put("ajoute", ajoute).put("dejaTraite",
                dejaTraite);
        if (voirDejaCompte) {
            r.put("quantite", finale);
        }
        return r;
    }

    @Override
    public JSONObject ajouterQuantiteLigne(Long ligneId, Integer quantite, String cle, boolean voirDejaCompte) {
        JSONObject json = new JSONObject();
        if (ligneId == null) {
            return json.put("success", 0).put("errors", "Ligne d'inventaire non identifiee.");
        }
        // memes refus que le remplacement (quantite absente ou negative), sans plafond propre a « ajouter »
        if (quantite == null || quantite < 0) {
            return json.put("success", 0).put("errors", "Quantite invalide.");
        }
        if (!cleValide(cle)) {
            return json.put("status", 400).put("success", 0).put("code", "CLE_INVALIDE").put("errors",
                    "Une saisie « ajouter » porte une cle de 16 a 64 caracteres.");
        }
        String c = cle.trim();
        TInventaireFamille ligne = em.find(TInventaireFamille.class, ligneId);
        if (ligne == null) {
            return json.put("success", 0).put("errors", "Cette ligne d'inventaire n'existe plus.");
        }
        String cloture = refusInventaireCloture(ligne);
        if (cloture != null) {
            return json.put("success", 0).put("code", "INVENTAIRE_CLOTURE").put("errors", cloture);
        }
        String auteur = null;
        try {
            TUser u = sessionHelperService.getCurrentUser();
            auteur = u == null ? null : u.getLgUSERID();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "ajouterQuantiteLigne : auteur non identifie", e);
        }
        String inventaireId = ligne.getLgINVENTAIREID() == null ? "" : ligne.getLgINVENTAIREID().getLgINVENTAIREID();
        String empreinte = empreinte("ligne|" + ligneId + "|" + quantite);
        em.createNativeQuery("DELETE FROM t_inventaire_versement WHERE created_at < NOW() - INTERVAL 30 DAY")
                .executeUpdate();
        // la cle est reservee d'abord : un second envoi simultane de la meme saisie attend le premier, puis lit sa
        // reponse
        int reservee = em
                .createNativeQuery("INSERT IGNORE INTO t_inventaire_versement (cle, lg_INVENTAIRE_ID,"
                        + " empreinte, rapport, lg_USER_ID, created_at) VALUES (?1, ?2, ?3, '{}', ?4, NOW())")
                .setParameter(1, c).setParameter(2, inventaireId).setParameter(3, empreinte).setParameter(4, auteur)
                .executeUpdate();
        if (reservee == 0) {
            @SuppressWarnings("unchecked")
            // lecture courante (verrou partage) : l'instantane de la transaction, pris avant que l'envoi simultane de
            // la
            // meme cle soit valide, ne voit pas encore sa reponse et faisait repondre 409 au second terminal
            List<Object[]> l = em
                    .createNativeQuery("SELECT lg_INVENTAIRE_ID, empreinte, rapport"
                            + " FROM t_inventaire_versement WHERE cle = ?1 LOCK IN SHARE MODE")
                    .setParameter(1, c).getResultList();
            JSONObject precedente = l.isEmpty() ? null : new JSONObject(String.valueOf(l.get(0)[2]));
            if (precedente == null || !empreinte.equals(l.get(0)[1]) || !precedente.has("quantite")) {
                return new JSONObject().put("status", 409).put("success", 0).put("code", "CLE_REUTILISEE").put("errors",
                        "Cette cle a deja servi pour une autre saisie.");
            }
            return reponseAjout(ligneId, precedente.getInt("quantite"), quantite, true, voirDejaCompte);
        }
        em.createNativeQuery("UPDATE t_inventaire_famille SET int_NUMBER = CASE WHEN dt_UPDATED IS NULL THEN ?1"
                + " ELSE int_NUMBER + ?1 END, dt_UPDATED = NOW(), str_UPDATED_ID = ?2"
                + " WHERE lg_INVENTAIRE_FAMILLE_ID = ?3").setParameter(1, quantite).setParameter(2, auteur)
                .setParameter(3, ligneId).executeUpdate();
        int finale = ((Number) em
                .createNativeQuery("SELECT int_NUMBER FROM t_inventaire_famille WHERE lg_INVENTAIRE_FAMILLE_ID = ?1")
                .setParameter(1, ligneId).getSingleResult()).intValue();
        em.createNativeQuery("UPDATE t_inventaire_versement SET rapport = ?1 WHERE cle = ?2")
                .setParameter(1, new JSONObject().put("ligne", ligneId).put("quantite", finale).toString())
                .setParameter(2, c).executeUpdate();
        // l'entite chargee plus haut ne doit pas masquer l'ecriture directe
        em.getEntityManagerFactory().getCache().evict(TInventaireFamille.class, ligneId);
        return reponseAjout(ligneId, finale, quantite, false, voirDejaCompte);
    }

    @Override
    public JSONObject criteresInventaire(String inventaireId, String axe, String recherche) {
        JSONArray results = new JSONArray();
        String like = "%" + (StringUtils.isBlank(recherche) ? "" : recherche.trim()) + "%";
        try {
            if ("UTILISATEUR".equalsIgnoreCase(axe)) {
                remplirUtilisateurs(results, inventaireId, like);
            } else {
                remplirCriteres(results, inventaireId, axe, like);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "criteresInventaire", e);
        }
        // Entree "Tous" en tete : c'est elle qui remet le filtre a zero. Les anciennes pages la
        // placaient en fin de liste ; en tete elle est immediatement accessible.
        // Retour du 12/12 (point 1a) : pendant une recherche, la liste ne montre que les resultats de la recherche,
        // comme avant ; « Tous » n'apparait qu'a l'ouverture de la liste sans texte.
        JSONArray avecTous = new JSONArray();
        if (StringUtils.isBlank(recherche)) {
            avecTous.put(entreeCritere(axe, "", "Tous", ""));
        }
        for (int i = 0; i < results.length(); i++) {
            avecTous.put(results.get(i));
        }
        return new JSONObject().put("total", avecTous.length()).put("results", avecTous);
    }

    private void remplirCriteres(JSONArray results, String inventaireId, String axe, String like) {
        String chemin, libelle, code;
        if ("FAMILLE".equalsIgnoreCase(axe)) {
            chemin = "t.lgFAMILLEID.lgFAMILLEARTICLEID";
            libelle = "strLIBELLE";
            code = "strCODEFAMILLE";
        } else if ("GROSSISTE".equalsIgnoreCase(axe)) {
            chemin = "t.lgFAMILLEID.lgGROSSISTEID";
            libelle = "strLIBELLE";
            code = "strCODE";
        } else {
            chemin = "t.lgFAMILLEID.lgZONEGEOID";
            libelle = "strLIBELLEE";
            code = "strCODE";
        }
        // On ne ramene que les valeurs REELLEMENT presentes dans cet inventaire, sur les lignes a compter (47) : la
        // liste de saisie ne montre que celles-la.
        String jpql = "SELECT DISTINCT c FROM TInventaireFamille t JOIN " + chemin + " c"
                + " WHERE t.lgINVENTAIREID.lgINVENTAIREID = ?1 AND t.boolINVENTAIRE = true" + " AND (c." + libelle
                + " LIKE ?2 OR c." + code + " LIKE ?2)" + " ORDER BY c." + libelle;
        @SuppressWarnings("unchecked")
        List<Object> lignes = em.createQuery(jpql).setParameter(1, inventaireId).setParameter(2, like).getResultList();
        for (Object o : lignes) {
            if (o instanceof dal.TFamillearticle) {
                dal.TFamillearticle f = (dal.TFamillearticle) o;
                results.put(entreeCritere(axe, f.getLgFAMILLEARTICLEID(), f.getStrLIBELLE(), f.getStrCODEFAMILLE()));
            } else if (o instanceof dal.TGrossiste) {
                dal.TGrossiste g = (dal.TGrossiste) o;
                results.put(entreeCritere(axe, g.getLgGROSSISTEID(), g.getStrLIBELLE(), g.getStrCODE()));
            } else if (o instanceof dal.TZoneGeographique) {
                dal.TZoneGeographique z = (dal.TZoneGeographique) o;
                results.put(entreeCritere(axe, z.getLgZONEGEOID(), z.getStrLIBELLEE(), z.getStrCODE()));
            }
        }
    }

    /**
     * Utilisateurs ayant saisi sur cet inventaire.
     *
     * <p>
     * La colonne str_UPDATED_ID n'est alimentee que par certains chemins de saisie. Quand elle est vide partout, cadrer
     * la liste la viderait aussi : on retombe alors sur l'ensemble des utilisateurs, comme avant.
     */
    private void remplirUtilisateurs(JSONArray results, String inventaireId, String like) {
        @SuppressWarnings("unchecked")
        List<TUser> saisisseurs = em
                .createQuery("SELECT DISTINCT u FROM TInventaireFamille t, TUser u"
                        + " WHERE t.lgINVENTAIREID.lgINVENTAIREID = ?1 AND t.strUPDATEDID = u.lgUSERID"
                        + " AND (u.strFIRSTNAME LIKE ?2 OR u.strLASTNAME LIKE ?2) ORDER BY u.strFIRSTNAME")
                .setParameter(1, inventaireId).setParameter(2, like).getResultList();
        if (saisisseurs.isEmpty()) {
            @SuppressWarnings("unchecked")
            List<TUser> tous = em
                    .createQuery("SELECT u FROM TUser u WHERE u.strSTATUT = ?1"
                            + " AND (u.strFIRSTNAME LIKE ?2 OR u.strLASTNAME LIKE ?2) ORDER BY u.strFIRSTNAME")
                    .setParameter(1, Constant.STATUT_ENABLE).setParameter(2, like).getResultList();
            saisisseurs = tous;
        }
        for (TUser u : saisisseurs) {
            JSONObject row = new JSONObject();
            row.put("lg_USER_ID", u.getLgUSERID());
            row.put("str_FIRST_NAME", StringUtils.defaultString(u.getStrFIRSTNAME()));
            row.put("str_LAST_NAME", StringUtils.defaultString(u.getStrLASTNAME()));
            // Libelle affiche par la liste deroulante : c'est ce champ concatene qu'elle lit,
            // pas les deux precedents. Sans lui, la liste apparait vide alors que les lignes
            // sont bien renvoyees.
            row.put("str_FIRST_LAST_NAME", (StringUtils.defaultString(u.getStrFIRSTNAME()) + " "
                    + StringUtils.defaultString(u.getStrLASTNAME())).trim());
            results.put(row);
        }
    }

    /** Une entree de filtre, avec les noms de champs que l'ecran attend deja pour cet axe. */
    private JSONObject entreeCritere(String axe, String id, String libelle, String code) {
        JSONObject row = new JSONObject();
        if ("UTILISATEUR".equalsIgnoreCase(axe)) {
            row.put("lg_USER_ID", id);
            row.put("str_FIRST_NAME", libelle);
            row.put("str_LAST_NAME", "");
            row.put("str_FIRST_LAST_NAME", libelle);
            return row;
        }
        if ("FAMILLE".equalsIgnoreCase(axe)) {
            row.put("lg_FAMILLEARTICLE_ID", id);
            row.put("str_LIBELLE", libelle);
        } else if ("GROSSISTE".equalsIgnoreCase(axe)) {
            row.put("lg_GROSSISTE_ID", id);
            row.put("str_LIBELLE", libelle);
        } else {
            row.put("lg_ZONE_GEO_ID", id);
            row.put("str_LIBELLEE", libelle);
        }
        row.put("str_CODE", StringUtils.defaultString(code));
        return row;
    }

    @Override
    public JSONObject retenirLigne(Long ligneId, boolean retenue) {
        JSONObject json = new JSONObject();
        if (ligneId == null) {
            return json.put("success", 0).put("errors", "Ligne d'inventaire non identifiee.");
        }
        TInventaireFamille ligne = em.find(TInventaireFamille.class, ligneId);
        if (ligne == null) {
            return json.put("success", 0).put("errors", "Cette ligne d'inventaire n'existe plus.");
        }
        String cloture = refusInventaireCloture(ligne);
        if (cloture != null) {
            String m = cloture.replace("la quantité n'a pas été enregistrée", "aucune ligne n'a été modifiée");
            return json.put("success", 0).put("code", "INVENTAIRE_CLOTURE").put("errors", m).put("msg", m);
        }
        ligne.setBoolINVENTAIRE(retenue);
        em.merge(ligne);
        return json.put("success", 1).put("errors", retenue ? "Article retenu." : "Article ecarte.");
    }

    /** Demandes serveur (46) : nombre d'elements au plus dans « produits ». */
    public static final int CREATION_PRODUITS_MAX = 500;

    @Override
    public JSONObject creerInventaireProduits(TUser auteur, String nom, String type, List<String> produits, String axe,
            List<String> valeurs) {
        String empl = auteur.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        JSONArray inconnus = new JSONArray();
        JSONArray horsCriteres = new JSONArray();
        // produit retenu -> [ligne de stock, stock] ; l'ordre de la liste est garde, un produit cite deux fois compte
        // une fois
        Map<String, Object[]> retenus = new java.util.LinkedHashMap<>();
        for (String element : produits) {
            String e = StringUtils.trimToEmpty(element);
            String produitId = resoudreProduit(e);
            if (produitId == null) {
                inconnus.put(e);
                continue;
            }
            if (!dansLeCritere(produitId, axe, valeurs)) {
                horsCriteres.put(e);
                continue;
            }
            if (retenus.containsKey(produitId)) {
                continue;
            }
            @SuppressWarnings("unchecked")
            List<Object[]> stock = em
                    .createNativeQuery("SELECT lg_FAMILLE_STOCK_ID, int_NUMBER_AVAILABLE FROM t_famille_stock"
                            + " WHERE lg_FAMILLE_ID = ?1 AND lg_EMPLACEMENT_ID = ?2 LIMIT 1")
                    .setParameter(1, produitId).setParameter(2, empl).getResultList();
            if (stock.isEmpty()) {
                // pas de stock a l'emplacement de l'utilisateur : comme la creation habituelle, le produit n'entre pas
                inconnus.put(e);
                continue;
            }
            retenus.put(produitId, stock.get(0));
        }
        JSONObject json = new JSONObject().put("inconnus", inconnus);
        if (horsCriteres.length() > 0) {
            json.put("horsCriteres", horsCriteres);
        }
        if (retenus.isEmpty()) {
            String m = "Aucun inventaire n'a ete cree : aucun des produits n'a ete retrouve"
                    + (horsCriteres.length() > 0 ? " dans le critere choisi." : ".");
            return json.put("success", 0).put("nombre", m).put("message", m);
        }
        TUser createur = em.find(TUser.class, auteur.getLgUSERID());
        Date maintenant = new Date();
        TInventaire inventaire = new TInventaire(UUID.randomUUID().toString().replace("-", "").substring(0, 20));
        inventaire.setStrNAME(nom);
        inventaire.setStrDESCRIPTION(nom);
        inventaire.setLgUSERID(createur);
        inventaire.setStrTYPE(type.toLowerCase());
        inventaire.setStrSTATUT(Constant.STATUT_ENABLE);
        inventaire.setDtCREATED(maintenant);
        inventaire.setDtUPDATED(maintenant);
        inventaire.setLgEMPLACEMENTID(em.find(TEmplacement.class, empl));
        em.persist(inventaire);
        em.flush();
        // memes colonnes que la procedure proc_inventaire ; lignes retenues d'emblee ; meme transaction
        for (Map.Entry<String, Object[]> r : retenus.entrySet()) {
            em.createNativeQuery("INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER,"
                    + " int_NUMBER_INIT, str_STATUT, dt_CREATED, bool_INVENTAIRE, lg_FAMILLE_STOCK_ID)"
                    + " VALUES (?1, ?2, ?3, ?3, 'enable', NOW(), 1, ?4)")
                    .setParameter(1, inventaire.getLgINVENTAIREID()).setParameter(2, r.getKey())
                    .setParameter(3, r.getValue()[1]).setParameter(4, r.getValue()[0]).executeUpdate();
        }
        return json.put("success", 1).put("lignes", retenus.size())
                .put("nombre", retenus.size() + " article(s) inventorie(s)")
                .put("lgInventaireId", inventaire.getLgINVENTAIREID()).put("libelle", nom);
    }

    /**
     * Produit designe par son identifiant, ou par un code tel que scanne (memes regles que le versement, 37 : CIP,
     * EAN-13, EAN fabricant, code article grossiste ; et les formes du code, 49). Null si inconnu ou ambigu.
     */
    private String resoudreProduit(String element) {
        if (element.isEmpty()) {
            return null;
        }
        @SuppressWarnings("unchecked")
        List<Object> parId = em
                .createNativeQuery(
                        "SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID = ?1" + " AND str_STATUT = 'enable'")
                .setParameter(1, element).getResultList();
        if (!parId.isEmpty()) {
            return String.valueOf(parId.get(0));
        }
        for (String code : util.CodeProduit.formes(element)) {
            @SuppressWarnings("unchecked")
            List<Object> l = em.createNativeQuery("SELECT DISTINCT f.lg_FAMILLE_ID FROM t_famille f"
                    + " WHERE f.str_STATUT = 'enable' AND (f.int_CIP = ?1 OR f.int_EAN13 = ?1 OR f.code_ean_fabriquant = ?1"
                    + " OR EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
                    + " AND g.str_CODE_ARTICLE = ?1)) LIMIT 2").setParameter(1, code).getResultList();
            if (l.size() == 1) {
                return String.valueOf(l.get(0));
            }
            if (l.size() > 1) {
                return null; // ambigu
            }
        }
        return null;
    }

    private boolean dansLeCritere(String produitId, String axe, List<String> valeurs) {
        if (valeurs == null || valeurs.isEmpty()) {
            return true;
        }
        String colonne = "EMPLACEMENT".equals(axe) ? "lg_ZONE_GEO_ID"
                : "FAMILLE".equals(axe) ? "lg_FAMILLEARTICLE_ID" : "GROSSISTE".equals(axe) ? "lg_GROSSISTE_ID" : null;
        if (colonne == null) {
            return true;
        }
        Object v = em.createNativeQuery("SELECT " + colonne + " FROM t_famille WHERE lg_FAMILLE_ID = ?1")
                .setParameter(1, produitId).getSingleResult();
        return v != null && valeurs.contains(String.valueOf(v));
    }

    @Override
    public JSONObject retenirLignes(String inventaireId, List<Long> ligneIds, List<String> produitIds,
            boolean retenue) {
        JSONObject json = new JSONObject();
        Set<Long> aTraiter = new LinkedHashSet<>();
        if (ligneIds != null) {
            aTraiter.addAll(ligneIds);
        }
        // Un produit est designe par son identifiant : on retrouve sa ligne dans cet inventaire.
        if (produitIds != null && !produitIds.isEmpty() && StringUtils.isNotBlank(inventaireId)) {
            @SuppressWarnings("unchecked")
            List<Long> trouvees = em
                    .createQuery("SELECT t.lgINVENTAIREFAMILLEID FROM TInventaireFamille t"
                            + " WHERE t.lgINVENTAIREID.lgINVENTAIREID = ?1 AND t.lgFAMILLEID.lgFAMILLEID IN ?2")
                    .setParameter(1, inventaireId).setParameter(2, produitIds).getResultList();
            aTraiter.addAll(trouvees);
        }
        if (aTraiter.isEmpty()) {
            return json.put("success", 0).put("errors", "Aucun article a traiter.");
        }
        /*
         * Demandes serveur (48) : une ligne d'un AUTRE inventaire que celui indique n'est pas touchee ; un inventaire
         * cloture refuse tout le lot (409 INVENTAIRE_CLOTURE), rien n'est modifie.
         */
        List<TInventaireFamille> lignes = new ArrayList<>();
        for (Long id : aTraiter) {
            TInventaireFamille ligne = em.find(TInventaireFamille.class, id);
            if (ligne == null || (StringUtils.isNotBlank(inventaireId) && (ligne.getLgINVENTAIREID() == null
                    || !inventaireId.equals(ligne.getLgINVENTAIREID().getLgINVENTAIREID())))) {
                continue;
            }
            String cloture = refusInventaireCloture(ligne);
            if (cloture != null) {
                return json.put("success", 0).put("code", "INVENTAIRE_CLOTURE")
                        .put("errors",
                                cloture.replace("la quantité n'a pas été enregistrée", "aucune ligne n'a été modifiée"))
                        .put("msg", cloture.replace("la quantité n'a pas été enregistrée",
                                "aucune ligne n'a été modifiée"));
            }
            lignes.add(ligne);
        }
        int count = 0;
        for (TInventaireFamille ligne : lignes) {
            ligne.setBoolINVENTAIRE(retenue);
            em.merge(ligne);
            count++;
        }
        return json.put("success", count > 0 ? 1 : 0).put("count", count).put("errors",
                count + (retenue ? " article(s) ajoute(s) a l'inventaire." : " article(s) retire(s)."));
    }

    @Override
    public JSONObject articlesUnitaires(String inventaireId, String recherche, String familleArticleId,
            String zoneGeoId, String grossisteId, int start, int limit) {
        JSONArray results = new JSONArray();
        long total = 0;
        try {
            // Memes criteres que la page qu'on remplace, mais le decoupage est demande a la base.
            StringBuilder where = new StringBuilder(
                    " FROM TInventaireFamille t" + " WHERE t.lgINVENTAIREID.lgINVENTAIREID = :inventaire");
            boolean parFamille = StringUtils.isNotBlank(familleArticleId) && !"%%".equals(familleArticleId);
            boolean parZone = StringUtils.isNotBlank(zoneGeoId) && !"%%".equals(zoneGeoId);
            boolean parGrossiste = StringUtils.isNotBlank(grossisteId) && !"%%".equals(grossisteId);
            boolean avecRecherche = StringUtils.isNotBlank(recherche);
            if (parFamille) {
                where.append(" AND t.lgFAMILLEID.lgFAMILLEARTICLEID.lgFAMILLEARTICLEID = :famille");
            }
            if (parZone) {
                where.append(" AND t.lgFAMILLEID.lgZONEGEOID.lgZONEGEOID = :zone");
            }
            if (parGrossiste) {
                where.append(" AND t.lgFAMILLEID.lgGROSSISTEID.lgGROSSISTEID = :grossiste");
            }
            if (avecRecherche) {
                where.append(" AND (t.lgFAMILLEID.strNAME LIKE :recherche OR t.lgFAMILLEID.intCIP LIKE :recherche"
                        + " OR t.lgFAMILLEID.lgFAMILLEARTICLEID.strLIBELLE LIKE :recherche)");
            }

            javax.persistence.Query qc = em.createQuery("SELECT COUNT(t)" + where);
            javax.persistence.Query q = em.createQuery("SELECT t" + where
                    + " ORDER BY t.lgFAMILLEID.lgZONEGEOID.strCODE ASC, t.lgFAMILLEID.strDESCRIPTION ASC");
            for (javax.persistence.Query requete : new javax.persistence.Query[] { qc, q }) {
                requete.setParameter("inventaire", inventaireId);
                if (parFamille) {
                    requete.setParameter("famille", familleArticleId);
                }
                if (parZone) {
                    requete.setParameter("zone", zoneGeoId);
                }
                if (parGrossiste) {
                    requete.setParameter("grossiste", grossisteId);
                }
                if (avecRecherche) {
                    requete.setParameter("recherche", "%" + recherche.trim() + "%");
                }
            }
            total = ((Number) qc.getSingleResult()).longValue();
            if (limit > 0) {
                q.setFirstResult(Math.max(0, start)).setMaxResults(limit);
            }
            @SuppressWarnings("unchecked")
            List<TInventaireFamille> lignes = q.getResultList();
            for (TInventaireFamille l : lignes) {
                TFamille produit = l.getLgFAMILLEID();
                JSONObject row = new JSONObject();
                row.put("lg_INVENTAIRE_FAMILLE_ID", l.getLgINVENTAIREFAMILLEID());
                row.put("lg_FAMILLE_ID", produit.getLgFAMILLEID());
                row.put("str_NAME", StringUtils.defaultString(produit.getStrNAME()));
                row.put("str_DESCRIPTION", StringUtils.defaultString(produit.getStrDESCRIPTION()));
                row.put("int_PRICE", produit.getIntPRICE());
                row.put("int_CIP", StringUtils.defaultString(produit.getIntCIP()));
                row.put("int_PAF", produit.getIntPAF());
                row.put("int_PAT", produit.getIntPAT());
                row.put("is_select", Boolean.TRUE.equals(l.getBoolINVENTAIRE()));
                results.put(row);
            }
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "articlesUnitaires", e);
        }
        return new JSONObject().put("total", total).put("results", results);
    }

    @Override
    public JSONObject supprimerLigne(Long ligneId) {
        JSONObject json = new JSONObject();
        if (ligneId == null) {
            return json.put("success", 0).put("errors", "Ligne d'inventaire non identifiee.");
        }
        TInventaireFamille ligne = em.find(TInventaireFamille.class, ligneId);
        if (ligne == null) {
            return json.put("success", 0).put("errors", "Cette ligne d'inventaire n'existe plus.");
        }
        /* contre-verification du 13/12 : un inventaire cloture se consulte, ses lignes ne se retirent plus */
        String cloture = refusInventaireCloture(ligne);
        if (cloture != null) {
            return json.put("success", 0).put("errors",
                    cloture.replace("la quantité n'a pas été enregistrée", "la ligne n'a pas été retirée"));
        }
        em.remove(ligne);
        return json.put("success", 1).put("errors", "Article retire de l'inventaire.");
    }

    /**
     * Saisie d'une quantite par les terminaux d'inventaire (PUT ws/inventaires/details). Demandes des applications
     * mobiles (8, 27) : ligne inconnue -> 404 lisible (avant : NullPointerException, erreur 500) ; inventaire clos ->
     * 409, rien d'ecrit (avant : la quantite d'un inventaire clos etait modifiee) ; quantite absente ou negative -> 400
     * ; auteur de la saisie enregistre (la colonne restait vide sur ce chemin).
     *
     * @return {status: code HTTP, code, message} ; status 200 : enregistre
     */
    @Override
    public JSONObject updateDetailQuantity(UpdateInventaireDetailDTO updateInventaire) {
        JSONObject r = new JSONObject();
        if (updateInventaire == null || updateInventaire.getQuantite() == null || updateInventaire.getQuantite() < 0) {
            return r.put("status", 400).put("code", "QUANTITE_INVALIDE").put("message", "Quantité invalide.");
        }
        TInventaireFamille inventaireFamille = updateInventaire.getId() == null ? null
                : em.find(TInventaireFamille.class, updateInventaire.getId());
        if (inventaireFamille == null) {
            return r.put("status", 404).put("code", "LIGNE_INCONNUE").put("message",
                    "Cette ligne d'inventaire n'existe plus.");
        }
        String cloture = refusInventaireCloture(inventaireFamille);
        if (cloture != null) {
            return r.put("status", 409).put("code", "INVENTAIRE_CLOTURE").put("message", cloture);
        }
        inventaireFamille.setIntNUMBER(updateInventaire.getQuantite());
        inventaireFamille.setDtUPDATED(new Date());
        try {
            TUser auteur = sessionHelperService.getCurrentUser();
            if (auteur != null) {
                inventaireFamille.setStrUPDATEDID(auteur.getLgUSERID());
            }
        } catch (Exception e) {
            LOG.log(Level.WARNING, "updateDetailQuantity : auteur non identifie", e);
        }
        return r.put("status", 200).put("quantite", inventaireFamille.getIntNUMBER());
    }

    /** Motif du refus de saisir sur cette ligne (null : l'inventaire est ouvert). */
    private static String refusInventaireCloture(TInventaireFamille ligne) {
        TInventaire inv = ligne.getLgINVENTAIREID();
        boolean clos = Constant.STATUT_IS_CLOSED.equals(ligne.getStrSTATUT())
                || (inv != null && (Constant.STATUT_IS_CLOSED.equals(inv.getStrSTATUT())
                        || Constant.STATUT_DELETE.equals(inv.getStrSTATUT())));
        if (!clos) {
            return null;
        }
        String date = inv == null || inv.getDtUPDATED() == null ? ""
                : " le " + new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(inv.getDtUPDATED());
        return "Inventaire « " + (inv == null ? "" : inv.getStrNAME()) + " » clôturé" + date
                + " : la quantité n'a pas été enregistrée.";
    }

    private String buildQuery(String userId, String sql) {
        if (StringUtils.isNotEmpty(userId)) {
            return sql.replace("{userClose}", String.format(" AND p.`lg_USER_ID`=%s ", userId));
        }
        return sql.replace("{userClose}", "");
    }

    private TInventaire createInventaire(TUser tUser, String dtStart, String dtEnd) {
        TInventaire inventaire = new TInventaire(UUID.randomUUID().toString());
        inventaire.setDtCREATED(new Date());
        inventaire.setDtUPDATED(inventaire.getDtCREATED());
        inventaire.setLgEMPLACEMENTID(tUser.getLgEMPLACEMENTID());
        inventaire.setLgUSERID(tUser);
        inventaire.setStrDESCRIPTION("INVENTAIRE PRODUITS ANNULES DU "
                + LocalDate.parse(dtStart).format(DateTimeFormatter.ofPattern("dd/MM/yyyy")) + " AU "
                + LocalDate.parse(dtEnd).format(DateTimeFormatter.ofPattern("dd/MM/yyyy")));
        inventaire.setStrNAME("INVENTAIRE PRODUITS ANNULES");
        inventaire.setStrSTATUT(Constant.STATUT_ENABLE);
        inventaire.setStrTYPE("emplacement");
        em.persist(inventaire);
        return inventaire;
    }

    @Override
    public JSONObject enregistrerCommentaireLigne(Long ligneId, String commentaire) {
        JSONObject r = new JSONObject();
        TInventaireFamille ligne = ligneId == null ? null : em.find(TInventaireFamille.class, ligneId);
        if (ligne == null) {
            return r.put("success", false).put("status", 404).put("errors", "Cette ligne d'inventaire n'existe plus.");
        }
        String cloture = refusInventaireCloture(ligne);
        if (cloture != null) {
            return r.put("success", false).put("status", 409).put("errors",
                    cloture.replace("la quantité n'a pas été enregistrée", "le commentaire n'a pas été enregistré"));
        }
        if (CommentairesInventaire.seulementCaracteresRetires(commentaire)) {
            /* demande 85 : emojis seuls, rien a enregistrer ; le commentaire existant est garde */
            return r.put("success", false).put("status", 400).put("errors",
                    "Les émojis et symboles spéciaux ne sont pas acceptés dans le commentaire.");
        }
        /* le commentaire ne compte pas la ligne : dt_UPDATED (pastille « Compté ») et la quantite restent tels quels */
        String texte = CommentairesInventaire.normaliser(commentaire);
        ligne.setStrCOMMENTAIRE(texte);
        return r.put("success", true).put("status", 200).put("str_COMMENTAIRE", texte == null ? "" : texte);
    }

    /**
     * Cahier des charges du 13/12 : MAJ rapide de la reserve et reserve comptee saisies depuis la ligne.
     *
     * <p>
     * Verrous dans l'ordre de la cloture : l'inventaire (FOR UPDATE, la cloture le prend aussi en premier), puis la
     * ligne. Un inventaire clos ou en cours de cloture refuse (409). Le stock de depart suit la MAJ (depart hors MAJ +
     * quantite transferee) et la quantite comptee prend le rayon apres MAJ quand la repartition change ; une reserve
     * comptee modifiee seule ne touche pas au comptage. Tout vide : la MAJ est retiree, le stock de depart revient, le
     * comptage reste. Rien n'est ecrit en stock ni en mouvement.
     * </p>
     */
    @Override
    public JSONObject enregistrerMajReserve(Long ligneId, Integer rayon, Integer reserve, Integer reserveComptee,
            TUser auteur) {
        JSONObject r = new JSONObject();
        if (ligneId == null) {
            return r.put("success", false).put("status", 404).put("errors", "Cette ligne d'inventaire n'existe plus.");
        }
        List<?> inv = em
                .createNativeQuery(
                        "SELECT lg_INVENTAIRE_ID FROM t_inventaire_famille" + " WHERE lg_INVENTAIRE_FAMILLE_ID = ?1")
                .setParameter(1, ligneId).getResultList();
        if (inv.isEmpty()) {
            return r.put("success", false).put("status", 404).put("errors", "Cette ligne d'inventaire n'existe plus.");
        }
        String inventaireId = String.valueOf(inv.get(0));
        @SuppressWarnings("unchecked")
        List<Object[]> entete = em
                .createNativeQuery("SELECT str_STATUT, str_TYPE, str_NAME, dt_UPDATED"
                        + " FROM t_inventaire WHERE lg_INVENTAIRE_ID = ?1 FOR UPDATE")
                .setParameter(1, inventaireId).getResultList();
        if (entete.isEmpty()) {
            return r.put("success", false).put("status", 404).put("errors", "Cet inventaire n'existe plus.");
        }
        String statut = String.valueOf(entete.get(0)[0]);
        if (Constant.STATUT_IS_CLOSED.equals(statut) || Constant.STATUT_DELETE.equals(statut)) {
            String le = entete.get(0)[3] == null ? ""
                    : " le " + new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(entete.get(0)[3]);
            return r.put("success", false).put("status", 409).put("errors", "Inventaire « " + entete.get(0)[2]
                    + " » clôturé" + le + " : aucune modification possible, la MAJ n'a pas été enregistrée.");
        }
        if ("reserve".equalsIgnoreCase(String.valueOf(entete.get(0)[1]))) {
            return r.put("success", false).put("status", 422).put("errors",
                    "Sur un inventaire de la réserve, la réserve se compte directement dans la quantité.");
        }
        @SuppressWarnings("unchecked")
        List<Object[]> lig = em.createNativeQuery("SELECT i.int_NUMBER_INIT, i.int_MAJ_QTE, i.int_NUMBER,"
                + " (SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = i.lg_FAMILLE_ID"
                + " AND t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable' AND t.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID"
                + " LIMIT 1), i.int_RESERVE_COMPTEE FROM t_inventaire_famille i"
                + " LEFT JOIN t_famille_stock s ON s.lg_FAMILLE_STOCK_ID = i.lg_FAMILLE_STOCK_ID"
                + " WHERE i.lg_INVENTAIRE_FAMILLE_ID = ?1 FOR UPDATE").setParameter(1, ligneId).getResultList();
        Object[] l = lig.get(0);
        if (l[3] == null) {
            return r.put("success", false).put("status", 422).put("errors",
                    "Ce produit n'a pas de stock réserve configuré : pas de MAJ rapide possible.");
        }
        int depart = l[0] == null ? 0 : ((Number) l[0]).intValue();
        Integer ancienne = l[1] == null ? null : ((Number) l[1]).intValue();
        int base = depart - (ancienne == null ? 0 : ancienne);
        int reserveMachine = ((Number) l[3]).intValue();
        String auteurId = auteur == null ? null : auteur.getLgUSERID();
        boolean rienSaisi = rayon == null && reserve == null && reserveComptee == null;
        MajReserveInventaire.Saisie s = rienSaisi ? null
                : MajReserveInventaire.saisir(base, reserveMachine, rayon, reserve, reserveComptee);
        if (s != null && s.refus != null) {
            return r.put("success", false).put("status", 422).put("errors", s.refus);
        }
        if (s == null || (s.quantite == 0 && s.reserveComptee == null)) {
            /* retrait de la MAJ : le stock de depart revient, le comptage reste ce qu'il est */
            /* rayon ressaisi a sa valeur de depart : la repartition change, le comptage suit (rayon apres MAJ) */
            boolean compteSuit = !rienSaisi && ancienne != null && ancienne != 0;
            if (ancienne != null) {
                javax.persistence.Query retrait = em.createNativeQuery("UPDATE t_inventaire_famille SET"
                        + " int_NUMBER_INIT = ?1, int_MAJ_QTE = NULL, int_MAJ_RAYON_VU = NULL, int_MAJ_RESERVE_VU = NULL,"
                        + " int_RESERVE_COMPTEE = NULL, lg_USER_MAJ = NULL, dt_MAJ = NULL"
                        + (compteSuit
                                ? ", int_NUMBER = ?1, dt_UPDATED = NOW(), str_UPDATED_ID = IFNULL(?3, str_UPDATED_ID)"
                                : "")
                        + " WHERE lg_INVENTAIRE_FAMILLE_ID = ?2").setParameter(1, base).setParameter(2, ligneId);
                /*
                 * le 3e parametre n'existe que si le comptage suit : sinon Hibernate refusait la requete et la MAJ
                 * n'etait jamais retiree (defaut trouve par test-inventaire-maj-reserve-1312.js)
                 */
                if (compteSuit) {
                    retrait.setParameter(3, auteurId);
                }
                retrait.executeUpdate();
            }
            if (compteSuit) {
                l[2] = base;
            }
            LOG.log(Level.INFO, "majReserveInventaire ligne={0} retiree user={1}", new Object[] { ligneId, auteurId });
            return r.put("success", true).put("status", 200).put("retiree", true).put("int_NUMBER_INIT", base)
                    .put("int_NUMBER", l[2] == null ? 0 : ((Number) l[2]).intValue())
                    .put("int_STOCK_RESERVE", reserveMachine);
        }
        boolean repartitionChangee = ancienne == null ? s.quantite != 0 : ancienne != s.quantite;
        em.createNativeQuery("UPDATE t_inventaire_famille SET int_NUMBER_INIT = ?1, int_MAJ_QTE = ?2,"
                + " int_MAJ_RAYON_VU = ?3, int_MAJ_RESERVE_VU = ?4, int_RESERVE_COMPTEE = ?5, lg_USER_MAJ = ?6,"
                + " dt_MAJ = NOW()"
                + (repartitionChangee
                        ? ", int_NUMBER = ?1, dt_UPDATED = NOW(), str_UPDATED_ID = IFNULL(?6, str_UPDATED_ID)" : "")
                + " WHERE lg_INVENTAIRE_FAMILLE_ID = ?7").setParameter(1, s.rayonApres).setParameter(2, s.quantite)
                .setParameter(3, base).setParameter(4, reserveMachine).setParameter(5, s.reserveComptee)
                .setParameter(6, auteurId).setParameter(7, ligneId).executeUpdate();
        int compte = repartitionChangee ? s.rayonApres : (l[2] == null ? 0 : ((Number) l[2]).intValue());
        LOG.log(Level.INFO, "majReserveInventaire ligne={0} depart {1}->{2} transfert={3} user={4}",
                new Object[] { ligneId, depart, s.rayonApres, s.quantite, auteurId });
        r.put("success", true).put("status", 200).put("int_NUMBER_INIT", s.rayonApres).put("int_NUMBER", compte)
                .put("int_MAJ_QTE", s.quantite).put("int_RAYON_APRES", s.rayonApres)
                .put("int_RESERVE_DEDUITE", s.reserveDeduite).put("int_STOCK_RESERVE", reserveMachine)
                .put("int_MAJ_RAYON_VU", base).put("compteModifie", repartitionChangee).put("str_MAJ_LIBELLE",
                        MajReserveInventaire.libelle(s.quantite, s.rayonApres, s.reserveDeduite, s.reserveComptee));
        if (s.reserveComptee != null) {
            r.put("int_RESERVE_COMPTEE", s.reserveComptee).put("int_ECART_RESERVE", s.ecartReserve);
        }
        return r;
    }

    @Override
    public String refusModificationInventaire(String inventaireId) {
        TInventaire inv = StringUtils.isBlank(inventaireId) ? null : em.find(TInventaire.class, inventaireId.trim());
        if (inv == null || !(Constant.STATUT_IS_CLOSED.equals(inv.getStrSTATUT())
                || Constant.STATUT_DELETE.equals(inv.getStrSTATUT()))) {
            return null;
        }
        String date = inv.getDtUPDATED() == null ? ""
                : " le " + new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm").format(inv.getDtUPDATED());
        return "Inventaire « " + inv.getStrNAME() + " » clôturé" + date + " : aucune modification possible.";
    }

    @Override
    public boolean refreshStockLigneInventaire(String inventaireId) {
        /*
         * Seconde relecture Codex du 13/12 : l'etat est relu sous le verrou de l'inventaire (celui de la cloture et de
         * la saisie d'une MAJ). Une actualisation dont le controle est passe avant la cloture attend la fin de
         * celle-ci, puis la voit close et n'ecrit rien (sinon le depart d'une ligne close etait reecrit).
         */
        @SuppressWarnings("unchecked")
        List<Object> etat = em
                .createNativeQuery("SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = ?1 FOR UPDATE")
                .setParameter(1, inventaireId).getResultList();
        if (etat.isEmpty() || Constant.STATUT_IS_CLOSED.equals(String.valueOf(etat.get(0)))
                || Constant.STATUT_DELETE.equals(String.valueOf(etat.get(0)))) {
            return false;
        }
        // Determine le type d'inventaire : pour un inventaire reserve, la valeur
        // initiale doit provenir du stock reserve (t_type_stock_famille type 2),
        // pas du stock rayon (t_famille_stock.int_NUMBER_AVAILABLE).
        boolean isReserve = false;
        try {
            TInventaire inv = em.find(TInventaire.class, inventaireId);
            isReserve = inv != null && "reserve".equalsIgnoreCase(inv.getStrTYPE());
        } catch (Exception e) {
            LOG.log(Level.WARNING, "refreshStockLigneInventaire: type inventaire indetermine id={0}", inventaireId);
        }

        String query;
        if (isReserve) {
            query = "UPDATE t_inventaire_famille f SET f.int_NUMBER_INIT="
                    + "(SELECT t.int_NUMBER FROM t_type_stock_famille t " + " WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID "
                    + " AND t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable' "
                    + " AND t.lg_EMPLACEMENT_ID = (SELECT s.lg_EMPLACEMENT_ID FROM t_famille_stock s "
                    + "     WHERE s.lg_FAMILLE_STOCK_ID = f.lg_FAMILLE_STOCK_ID) LIMIT 1) "
                    + "WHERE f.lg_INVENTAIRE_ID=?1 AND f.bool_INVENTAIRE=true";
        } else {
            /*
             * cahier des charges du 13/12 : une MAJ rapide saisie reste dans le stock de depart (machine + transfert)
             */
            query = "UPDATE t_inventaire_famille f SET f.int_NUMBER_INIT=(SELECT s.int_NUMBER_AVAILABLE FROM t_famille_stock s WHERE s.lg_FAMILLE_STOCK_ID= f.lg_FAMILLE_STOCK_ID ) + IFNULL(f.int_MAJ_QTE, 0) WHERE f.lg_INVENTAIRE_ID=?1 AND f.bool_INVENTAIRE=true";
        }
        em.createNativeQuery(query).setParameter(1, inventaireId).executeUpdate();
        return true;
    }

    @Override
    public int create(Set<String> produitIds, String description) {
        return create(produitIds, description, description);
    }

    @Override
    public int create(Set<String> produitIds, String name, String description) {
        if (CollectionUtils.isEmpty(produitIds)) {
            return 0;
        }
        TUser tUser = sessionHelperService.getCurrentUser();
        TEmplacement emplacement = tUser.getLgEMPLACEMENTID();
        /*
         * production du 17/12 : une recherche par produit, apres l'insertion de l'inventaire, declenchait a chaque fois
         * un auto-flush de tout le contexte de persistance (cout quadratique : 5 min 38 s), et l'inventaire insere des
         * le debut gardait la ligne t_user du createur verrouillee (cle etrangere) : ses connexions attendaient 50 s.
         * Les fiches de stock sont lues d'abord, par lots et sans charger d'entites (un contexte de persistance garni
         * de milliers de fiches rendait chaque flush couteux), avant toute ecriture ; l'inventaire et ses lignes sont
         * ensuite inseres d'un trait.
         */
        Map<String, Object[]> stocks = findByProduitIds(produitIds, emplacement.getLgEMPLACEMENTID());
        TInventaire oTInventaire = new TInventaire(IdGenerator.getComplexId());
        oTInventaire.setStrNAME(name);
        oTInventaire.setStrDESCRIPTION(description);
        oTInventaire.setLgUSERID(tUser);
        oTInventaire.setStrTYPE("emplacement");
        oTInventaire.setStrSTATUT(Constant.STATUT_ENABLE);
        oTInventaire.setDtCREATED(new Date());
        oTInventaire.setDtUPDATED(oTInventaire.getDtCREATED());
        oTInventaire.setLgEMPLACEMENTID(emplacement);

        /*
         * retours du 08/10 : un produit sans fiche de stock active a l'emplacement (produit desactive, vendu ailleurs)
         * faisait echouer toute la creation ; il est ecarte, les autres sont inventories. Aucun produit retenu : rien
         * n'est cree.
         */
        int ajoutes = stocks.size();
        if (ajoutes < produitIds.size()) {
            LOG.log(Level.INFO, "Inventaire {0} : {1} produit(s) sans fiche de stock a l''emplacement ecarte(s)",
                    new Object[] { name, produitIds.size() - ajoutes });
        }
        if (ajoutes == 0) {
            return 0;
        }
        em.persist(oTInventaire);
        em.flush();
        /*
         * lignes construites depuis les fiches retenues, et non en retrouvant chaque identifiant recu : la comparaison
         * SQL (collation insensible a la casse et aux espaces finales) peut retenir une fiche que l'identifiant recu ne
         * retrouverait pas a l'identique ; le nombre annonce doit rester celui des lignes creees
         */
        insererLignes(oTInventaire, new ArrayList<>(stocks.values()));
        return ajoutes;
    }

    /* taille des lots d'insertion des lignes (une requete INSERT a plusieurs lignes par lot) */
    private static final int LOT_LIGNES = 500;

    /*
     * lignes de l'inventaire inserees par lots, memes valeurs que saveInventaireFamille (colonnes inserees par
     * Hibernate, dt_UPDATED et str_COMMENTAIRE a NULL) : une insertion par ligne (cle IDENTITY, pas de lot possible
     * avec Hibernate) tenait la transaction, donc le verrou de la ligne t_user du createur, plusieurs secondes de plus.
     */
    private void insererLignes(TInventaire oTInventaire, List<Object[]> lignes) {
        for (int debut = 0; debut < lignes.size(); debut += LOT_LIGNES) {
            List<Object[]> lot = lignes.subList(debut, Math.min(debut + LOT_LIGNES, lignes.size()));
            StringBuilder sql = new StringBuilder(
                    "INSERT INTO t_inventaire_famille (lg_FAMILLE_STOCK_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, str_COMMENTAIRE, lg_FAMILLE_ID, lg_INVENTAIRE_ID) VALUES ");
            for (int i = 0; i < lot.size(); i++) {
                int p = 3 + i * 3;
                sql.append(i == 0 ? "" : ",").append("(?").append(p).append(",?").append(p + 1).append(",?")
                        .append(p + 1).append(",'").append(Constant.STATUT_ENABLE).append("',?1,NULL,TRUE,'',NULL,?")
                        .append(p + 2).append(",?2)");
            }
            Query insertion = em.createNativeQuery(sql.toString());
            insertion.unwrap(org.hibernate.query.NativeQuery.class)
                    .addSynchronizedEntityClass(TInventaireFamille.class);
            insertion.setParameter(1, oTInventaire.getDtCREATED(), javax.persistence.TemporalType.TIMESTAMP);
            insertion.setParameter(2, oTInventaire.getLgINVENTAIREID());
            for (int i = 0; i < lot.size(); i++) {
                Object[] fiche = lot.get(i);
                int p = 3 + i * 3;
                insertion.setParameter(p, fiche[1]);
                insertion.setParameter(p + 1, fiche[2]);
                insertion.setParameter(p + 2, fiche[0]);
            }
            insertion.executeUpdate();
        }
    }

    /* taille des lots de la lecture groupee des fiches de stock (liste IN bornee) */
    private static final int LOT_FICHES_STOCK = 1000;

    /*
     * fiches de stock actives des produits a l'emplacement, lues par lots : produit -> [produit, fiche, stock
     * disponible], sans entite chargee ; un produit sans fiche est absent du resultat. Meme regle que findByProduitId :
     * une seule fiche par produit (la premiere lue).
     */
    private Map<String, Object[]> findByProduitIds(Set<String> produitIds, String emplId) {
        Map<String, Object[]> stocks = new java.util.LinkedHashMap<>();
        List<String> ids = new ArrayList<>(new LinkedHashSet<>(produitIds));
        ids.removeIf(Objects::isNull);
        for (int debut = 0; debut < ids.size(); debut += LOT_FICHES_STOCK) {
            List<String> lot = ids.subList(debut, Math.min(debut + LOT_FICHES_STOCK, ids.size()));
            TypedQuery<Object[]> tp = em.createQuery(
                    "SELECT o.lgFAMILLEID.lgFAMILLEID, o.lgFAMILLESTOCKID, o.intNUMBERAVAILABLE FROM TFamilleStock o WHERE o.lgFAMILLEID.lgFAMILLEID IN :ids AND o.lgEMPLACEMENTID.lgEMPLACEMENTID = :empl AND o.strSTATUT = 'enable'",
                    Object[].class);
            tp.setParameter("ids", lot);
            tp.setParameter("empl", emplId);
            for (Object[] fiche : tp.getResultList()) {
                stocks.putIfAbsent((String) fiche[0], fiche);
            }
        }
        return stocks;
    }

    /*
     * cree un nouvel inventaire a partir des lignes en ecart d'un inventaire source (y compris cloture). Les produits
     * sont repris mais le stock initial est RECALCULE depuis le stock courant de l'emplacement, pour ne pas creer
     * d'ecarts artificiels si le stock a evolue depuis. Methode EJB : la creation entete + lignes est atomique
     * (transaction conteneur).
     */
    @Override
    public JSONObject createInventaireFromEcarts(String sourceInventaireId, TUser tUser) {
        JSONObject json = new JSONObject();
        TInventaire source = em.find(TInventaire.class, sourceInventaireId);
        if (source == null) {
            return json.put("success", false).put("count", 0).put("message", "Inventaire source introuvable.");
        }
        TypedQuery<TFamille> q = em.createQuery(
                "SELECT DISTINCT o.lgFAMILLEID FROM TInventaireFamille o WHERE o.lgINVENTAIREID.lgINVENTAIREID = ?1 AND o.boolINVENTAIRE = TRUE AND COALESCE(o.intNUMBER, 0) <> COALESCE(o.intNUMBERINIT, 0)",
                TFamille.class);
        q.setParameter(1, sourceInventaireId);
        List<TFamille> familles = q.getResultList();
        if (familles.isEmpty()) {
            return json.put("success", false).put("count", 0).put("message",
                    "Aucun écart sur l'inventaire source : aucun inventaire créé.");
        }

        TEmplacement emplacement = tUser.getLgEMPLACEMENTID();
        TInventaire nouveau = new TInventaire(IdGenerator.getComplexId());
        String name = "ECARTS " + source.getStrNAME();
        nouveau.setStrNAME(name);
        nouveau.setStrDESCRIPTION("Inventaire créé à partir des écarts de : " + source.getStrNAME());
        nouveau.setLgUSERID(tUser);
        nouveau.setStrTYPE("emplacement");
        nouveau.setStrSTATUT(Constant.STATUT_ENABLE);
        nouveau.setDtCREATED(new Date());
        nouveau.setDtUPDATED(nouveau.getDtCREATED());
        nouveau.setLgEMPLACEMENTID(emplacement);
        em.persist(nouveau);

        int count = 0, ignores = 0;
        for (TFamille famille : familles) {
            try {
                TFamilleStock familleStock = findByProduitId(famille.getLgFAMILLEID(),
                        emplacement.getLgEMPLACEMENTID());
                if (familleStock == null) {
                    throw new IllegalStateException("aucune fiche de stock active");
                }
                saveInventaireFamille(nouveau, familleStock);
                count++;
            } catch (Exception e) {
                ignores++;
                LOG.log(Level.WARNING, "createInventaireFromEcarts: produit sans stock actif ignoré={0} : {1}",
                        new Object[] { famille.getLgFAMILLEID(), e.getMessage() });
            }
        }
        String message = count + " ligne(s) créée(s) dans l'inventaire \"" + name + "\""
                + (ignores > 0 ? " ; " + ignores + " produit(s) sans stock actif ignoré(s)" : "");
        return json.put("success", true).put("count", count).put("ignored", ignores)
                .put("inventaireId", nouveau.getLgINVENTAIREID()).put("message", message);
    }

    @Override
    public JSONObject updateCommentaire(String inventaireId, String commentaire) {
        JSONObject json = new JSONObject();
        if (StringUtils.isBlank(inventaireId)) {
            return json.put("success", false).put("message", "Inventaire introuvable.");
        }
        String texte = commentaire == null ? "" : commentaire.trim();
        if (texte.isEmpty()) {
            return json.put("success", false).put("message", "Le commentaire ne peut pas etre vide.");
        }
        TInventaire inventaire = em.find(TInventaire.class, inventaireId);
        if (inventaire == null) {
            return json.put("success", false).put("message", "Inventaire introuvable.");
        }
        if (!Constant.STATUT_ENABLE.equalsIgnoreCase(inventaire.getStrSTATUT())) {
            // L'ecran n'ouvre pas l'edition sur une ligne cloturee ; ce controle couvre l'appel direct.
            return json.put("success", false).put("message",
                    "Cet inventaire est cloture : son commentaire ne peut plus etre modifie.");
        }
        inventaire.setStrDESCRIPTION(texte);
        inventaire.setDtUPDATED(new Date());
        em.merge(inventaire);
        return json.put("success", true).put("str_DESCRIPTION", texte);
    }

    @Override
    public int createReserveInventaire(Set<String> produitIds, String description) {
        return createReserveInventaire(produitIds, description, description);
    }

    @Override
    public int createReserveInventaire(Set<String> produitIds, String name, String description) {
        return createReserveInventaireDetaille(produitIds, name, description).optInt("count", 0);
    }

    /**
     * Creation de l'inventaire reserve, stocks charges EN LOT.
     *
     * <p>
     * La version initiale interrogeait la base produit par produit (une requete de fiche de stock plus une requete de
     * stock reserve pour chacun) : sur 344 produits cela representait pres d'un millier d'allers-retours, d'ou les
     * trente secondes constatees. Les deux lectures sont desormais faites une seule fois pour tout le lot, puis
     * distribuees en memoire. Les lignes ecrites sont rigoureusement les memes.
     *
     * <p>
     * Le comportement en cas de produit non traitable est inchange : il est ecarte, les autres sont inventories. La
     * seule difference est qu'on rend maintenant compte du motif, au lieu de le laisser dans les logs.
     */
    @Override
    public JSONObject createReserveInventaireDetaille(Set<String> produitIds, String name, String description) {
        JSONObject compteRendu = new JSONObject();
        JSONArray ignores = new JSONArray();
        compteRendu.put("count", 0);
        compteRendu.put("ignores", ignores);
        if (CollectionUtils.isEmpty(produitIds)) {
            return compteRendu;
        }
        TUser tUser = sessionHelperService.getCurrentUser();
        TEmplacement emplacement = tUser.getLgEMPLACEMENTID();
        String emplId = emplacement.getLgEMPLACEMENTID();

        TInventaire oTInventaire = new TInventaire(IdGenerator.getComplexId());
        oTInventaire.setStrNAME(name);
        oTInventaire.setStrDESCRIPTION(description);
        oTInventaire.setLgUSERID(tUser);
        oTInventaire.setStrTYPE("reserve"); // distingue des inventaires normaux
        oTInventaire.setStrSTATUT(Constant.STATUT_ENABLE);
        oTInventaire.setDtCREATED(new Date());
        oTInventaire.setDtUPDATED(oTInventaire.getDtCREATED());
        oTInventaire.setLgEMPLACEMENTID(emplacement);
        em.persist(oTInventaire);

        Map<String, TFamilleStock> fichesStock = chargerFichesStock(produitIds, emplId);
        Map<String, Integer> stocksReserve = chargerStocksReserve(produitIds, emplId);

        int count = 0;
        int depuisDernierFlush = 0;
        for (String produitId : produitIds) {
            TFamilleStock familleStock = fichesStock.get(produitId);
            if (familleStock == null) {
                // Sans fiche de stock a cet emplacement, il n'y a rien a inventorier pour ce produit.
                ignores.put(ligneIgnoree(produitId, null,
                        "Aucune fiche de stock active pour ce produit dans cet emplacement."));
                continue;
            }
            try {
                Integer stockReserve = stocksReserve.get(produitId);
                saveInventaireFamilleWithQte(oTInventaire, familleStock, stockReserve == null ? 0 : stockReserve);
                count++;
                if (++depuisDernierFlush >= LOT_ECRITURE) {
                    em.flush();
                    depuisDernierFlush = 0;
                }
            } catch (Exception e) {
                LOG.log(Level.WARNING, "createReserveInventaire: impossible de traiter produit={0} : {1}",
                        new Object[] { produitId, e.getMessage() });
                ignores.put(ligneIgnoree(produitId, familleStock, "Echec d'enregistrement : " + e.getMessage()));
            }
        }
        LOG.log(Level.INFO, "createReserveInventaire: {0}/{1} produits, {2} ignore(s), inventaire={3}",
                new Object[] { count, produitIds.size(), ignores.length(), oTInventaire.getLgINVENTAIREID() });
        compteRendu.put("count", count);
        return compteRendu;
    }

    /** Nombre d'insertions entre deux vidages du contexte de persistance. */
    private static final int LOT_ECRITURE = 200;

    /** Taille maximale d'une clause IN, pour ne pas fabriquer de requete demesuree. */
    private static final int LOT_LECTURE = 500;

    /** Decrit un produit ecarte, avec de quoi l'identifier a l'ecran. */
    private JSONObject ligneIgnoree(String produitId, TFamilleStock familleStock, String motif) {
        JSONObject o = new JSONObject();
        o.put("lg_FAMILLE_ID", produitId);
        TFamille famille = familleStock != null ? familleStock.getLgFAMILLEID() : null;
        o.put("int_CIP", famille != null && famille.getIntCIP() != null ? famille.getIntCIP() : "");
        o.put("str_NAME", famille != null && famille.getStrNAME() != null ? famille.getStrNAME() : "");
        o.put("motif", motif);
        return o;
    }

    /** Fiches de stock des produits demandes, en une requete par paquet de {@link #LOT_LECTURE}. */
    private Map<String, TFamilleStock> chargerFichesStock(Set<String> produitIds, String emplId) {
        Map<String, TFamilleStock> parProduit = new HashMap<>();
        for (List<String> paquet : paquets(produitIds)) {
            TypedQuery<TFamilleStock> q = em.createQuery(
                    "SELECT o FROM TFamilleStock o WHERE o.lgFAMILLEID.lgFAMILLEID IN ?1"
                            + " AND o.lgEMPLACEMENTID.lgEMPLACEMENTID = ?2 AND o.strSTATUT = 'enable'",
                    TFamilleStock.class);
            q.setParameter(1, paquet);
            q.setParameter(2, emplId);
            for (TFamilleStock fs : q.getResultList()) {
                // Le chemin unitaire prenait la premiere fiche trouvee : on conserve ce choix.
                parProduit.putIfAbsent(fs.getLgFAMILLEID().getLgFAMILLEID(), fs);
            }
        }
        return parProduit;
    }

    /** Stocks reserve (t_type_stock_famille type 2) des produits demandes, en une requete par paquet. */
    private Map<String, Integer> chargerStocksReserve(Set<String> produitIds, String emplId) {
        Map<String, Integer> parProduit = new HashMap<>();
        for (List<String> paquet : paquets(produitIds)) {
            StringBuilder sql = new StringBuilder("SELECT t.lg_FAMILLE_ID, t.int_NUMBER FROM t_type_stock_famille t"
                    + " WHERE t.lg_EMPLACEMENT_ID = ?1 AND t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable'"
                    + " AND t.lg_FAMILLE_ID IN (");
            for (int i = 0; i < paquet.size(); i++) {
                sql.append(i == 0 ? "?" : ",?").append(i + 2);
            }
            sql.append(")");
            Query q = em.createNativeQuery(sql.toString());
            q.setParameter(1, emplId);
            for (int i = 0; i < paquet.size(); i++) {
                q.setParameter(i + 2, paquet.get(i));
            }
            @SuppressWarnings("unchecked")
            List<Object[]> lignes = q.getResultList();
            for (Object[] l : lignes) {
                if (l[0] != null) {
                    parProduit.putIfAbsent(String.valueOf(l[0]), l[1] == null ? 0 : ((Number) l[1]).intValue());
                }
            }
        }
        return parProduit;
    }

    private List<List<String>> paquets(Set<String> produitIds) {
        List<String> tous = new ArrayList<>(produitIds);
        List<List<String>> decoupe = new ArrayList<>();
        for (int i = 0; i < tous.size(); i += LOT_LECTURE) {
            decoupe.add(tous.subList(i, Math.min(tous.size(), i + LOT_LECTURE)));
        }
        return decoupe;
    }

    /** Retourne le stock reserve (t_type_stock_famille type 2) pour un produit/emplacement. */
    private int findReserveStock(String produitId, String emplId) {
        try {
            Query q = em.createNativeQuery("SELECT t.int_NUMBER FROM t_type_stock_famille t "
                    + "WHERE t.lg_FAMILLE_ID = ?1 AND t.lg_EMPLACEMENT_ID = ?2 "
                    + "AND t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable'");
            q.setParameter(1, produitId);
            q.setParameter(2, emplId);
            q.setMaxResults(1);
            Object result = q.getSingleResult();
            return result == null ? 0 : ((Number) result).intValue();
        } catch (Exception e) {
            LOG.log(Level.WARNING, "findReserveStock: pas de stock reserve pour produit={0} empl={1}",
                    new Object[] { produitId, emplId });
            return 0;
        }
    }

    private void saveInventaireFamilleWithQte(TInventaire oTInventaire, TFamilleStock familleStock, int qte) {
        TInventaireFamille inventaireFamille = new TInventaireFamille();
        inventaireFamille.setDtCREATED(oTInventaire.getDtCREATED());
        inventaireFamille.setLgFAMILLEID(familleStock.getLgFAMILLEID());
        inventaireFamille.setBoolINVENTAIRE(Boolean.TRUE);
        inventaireFamille.setLgFAMILLESTOCKID(familleStock);
        inventaireFamille.setStrSTATUT(Constant.STATUT_ENABLE);
        inventaireFamille.setIntNUMBER(qte);
        inventaireFamille.setIntNUMBERINIT(qte);
        inventaireFamille.setLgINVENTAIREID(oTInventaire);
        inventaireFamille.setStrUPDATEDID("");
        em.persist(inventaireFamille);
    }

    private TFamilleStock findByProduitId(String produitId, String emplId) {
        TypedQuery<TFamilleStock> tp = em.createQuery(
                "SELECT o FROM  TFamilleStock o WHERE o.lgFAMILLEID.lgFAMILLEID=?1 AND o.lgEMPLACEMENTID.lgEMPLACEMENTID=?2 AND o.strSTATUT='enable'",
                TFamilleStock.class);
        tp.setMaxResults(1);
        tp.setParameter(1, produitId);
        tp.setParameter(2, emplId);
        List<TFamilleStock> l = tp.getResultList();
        return l.isEmpty() ? null : l.get(0);

    }

    private void saveInventaireFamille(TInventaire oTInventaire, TFamilleStock familleStock) {
        TInventaireFamille inventaireFamille = new TInventaireFamille();
        inventaireFamille.setDtCREATED(oTInventaire.getDtCREATED());
        inventaireFamille.setLgFAMILLEID(familleStock.getLgFAMILLEID());
        inventaireFamille.setBoolINVENTAIRE(Boolean.TRUE);
        inventaireFamille.setLgFAMILLESTOCKID(familleStock);
        inventaireFamille.setStrSTATUT(Constant.STATUT_ENABLE);
        inventaireFamille.setIntNUMBER(familleStock.getIntNUMBERAVAILABLE());
        inventaireFamille.setIntNUMBERINIT(inventaireFamille.getIntNUMBER());
        inventaireFamille.setLgINVENTAIREID(oTInventaire);
        inventaireFamille.setStrUPDATEDID("");
        em.persist(inventaireFamille);
    }

    @Override
    public JSONObject createInventaireFromCsv(String csvContent, TUser tUser) {
        JSONObject json = new JSONObject();
        if (StringUtils.isBlank(csvContent)) {
            return json.put("success", false).put("count", 0).put("message", "Fichier CSV vide.");
        }
        Set<String> cips = Arrays.stream(csvContent.split("\\r?\\n")).map(String::trim).filter(StringUtils::isNotBlank)
                .map(line -> line.split(";")[0].trim()).filter(StringUtils::isNotBlank)
                .collect(java.util.stream.Collectors.toCollection(LinkedHashSet::new));
        if (cips.isEmpty()) {
            return json.put("success", false).put("count", 0).put("message", "Aucun CIP valide trouvé.");
        }
        StringBuilder cipQuery = new StringBuilder(
                "SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE CAST(f.int_CIP AS CHAR) IN (");
        int idx = 1;
        for (int i = 0; i < cips.size(); i++) {
            cipQuery.append("?").append(i + 1);
            if (i < cips.size() - 1) {
                cipQuery.append(",");
            }
        }
        cipQuery.append(")");
        Query cipNativeQuery = em.createNativeQuery(cipQuery.toString());
        for (String cip : cips) {
            cipNativeQuery.setParameter(idx++, cip);
        }
        List<String> familleIds = cipNativeQuery.getResultList();
        if (familleIds.isEmpty()) {
            return json.put("success", false).put("count", 0).put("message",
                    "Aucun article correspondant aux CIPs importés.");
        }
        TInventaire inventaire = createInventaireFromCsv(tUser, familleIds.size());
        StringBuilder insertQuery = new StringBuilder(
                "INSERT INTO t_inventaire_famille(`lg_INVENTAIRE_ID`,`str_STATUT`,`dt_CREATED`,`bool_INVENTAIRE`,`lg_FAMILLE_ID`,`int_NUMBER`,`int_NUMBER_INIT`,`lg_FAMILLE_STOCK_ID`) ");
        insertQuery.append(
                "SELECT ?1,'enable',NOW(),TRUE,f.lg_FAMILLE_ID,s.int_NUMBER_AVAILABLE,s.int_NUMBER_AVAILABLE,s.lg_FAMILLE_STOCK_ID ");
        insertQuery.append("FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID=f.lg_FAMILLE_ID ");
        insertQuery.append("WHERE f.lg_FAMILLE_ID IN (");
        for (int i = 0; i < familleIds.size(); i++) {
            insertQuery.append("?").append(i + 2);
            if (i < familleIds.size() - 1) {
                insertQuery.append(",");
            }
        }
        insertQuery.append(") AND s.lg_EMPLACEMENT_ID='1'");
        Query insertNativeQuery = em.createNativeQuery(insertQuery.toString()).setParameter(1,
                inventaire.getLgINVENTAIREID());
        idx = 2;
        for (String familleId : familleIds) {
            insertNativeQuery.setParameter(idx++, familleId);
        }
        int inserted = insertNativeQuery.executeUpdate();
        return json.put("success", true).put("count", inserted).put("message", "Inventaire créé avec succès.");
    }

    @Override
    public Set<String> produitIdsFromVentes(List<String> venteIds) {
        if (CollectionUtils.isEmpty(venteIds)) {
            return Set.of();
        }
        TypedQuery<String> q = em.createQuery(
                "SELECT DISTINCT d.lgFAMILLEID.lgFAMILLEID FROM TPreenregistrementDetail d WHERE d.lgPREENREGISTREMENTID.lgPREENREGISTREMENTID IN :ids",
                String.class);
        q.setParameter("ids", venteIds);
        return new LinkedHashSet<>(q.getResultList());
    }

    /*
     * Export Excel des produits d'un inventaire, tous champs : CIP, designation, emplacement, stock machine
     * (int_NUMBER_INIT), stock saisi (int_NUMBER), ecart, prix, valeur d'ecart au prix d'achat, comptage (fait/quand).
     * Lecture seule : utilisable a tout moment, y compris apres cloture.
     */
    @Override
    public byte[] exportInventaireExcel(String inventaireId) throws java.io.IOException {
        TInventaire inventaire = em.find(TInventaire.class, inventaireId);
        String titre = "Produits de l'inventaire " + (inventaire != null
                ? inventaire.getStrNAME() + " du "
                        + new java.text.SimpleDateFormat("dd/MM/yyyy").format(inventaire.getDtCREATED())
                : inventaireId);
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em
                .createNativeQuery("SELECT f.int_CIP, f.str_NAME, z.str_CODE, z.str_LIBELLEE,"
                        + " t.int_NUMBER_INIT, t.int_NUMBER, (t.int_NUMBER - t.int_NUMBER_INIT) AS ecart,"
                        + " COALESCE(f.int_PAF,0), COALESCE(f.int_PRICE,0),"
                        + " (t.int_NUMBER - t.int_NUMBER_INIT) * COALESCE(f.int_PAF,0) AS valeurEcart,"
                        + " t.dt_UPDATED, COALESCE(t.bool_INVENTAIRE,0)" + " FROM t_inventaire_famille t"
                        + " JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID"
                        + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
                        + " WHERE t.lg_INVENTAIRE_ID = ?1 ORDER BY z.str_CODE ASC, f.str_NAME ASC")
                .setParameter(1, inventaireId).getResultList();
        String[] headers = new String[] { "CIP", "Designation", "Code empl.", "Emplacement", "Stock machine",
                "Stock saisi", "Ecart", "Prix achat", "Prix vente", "Valeur ecart (achat)", "Compte", "Date comptage",
                "Inclus dans l'inventaire" };
        java.text.SimpleDateFormat dtFmt = new java.text.SimpleDateFormat("dd/MM/yyyy HH:mm");
        return reportExcelExportService.createExcelReport(titre, headers, rows, (row, r) -> {
            row.createCell(0).setCellValue(r[0] == null ? "" : r[0].toString());
            row.createCell(1).setCellValue(r[1] == null ? "" : r[1].toString());
            row.createCell(2).setCellValue(r[2] == null ? "" : r[2].toString());
            row.createCell(3).setCellValue(r[3] == null ? "" : r[3].toString());
            row.createCell(4).setCellValue(r[4] == null ? 0 : ((Number) r[4]).longValue());
            row.createCell(5).setCellValue(r[5] == null ? 0 : ((Number) r[5]).longValue());
            row.createCell(6).setCellValue(r[6] == null ? 0 : ((Number) r[6]).longValue());
            row.createCell(7).setCellValue(r[7] == null ? 0 : ((Number) r[7]).longValue());
            row.createCell(8).setCellValue(r[8] == null ? 0 : ((Number) r[8]).longValue());
            row.createCell(9).setCellValue(r[9] == null ? 0 : ((Number) r[9]).longValue());
            row.createCell(10).setCellValue(r[10] == null ? "Non" : "Oui");
            row.createCell(11).setCellValue(r[10] == null ? "" : dtFmt.format((Date) r[10]));
            row.createCell(12).setCellValue(r[11] != null && ((Number) r[11]).intValue() != 0 ? "Oui" : "Non");
        });
    }

    private TInventaire createInventaireFromCsv(TUser tUser, int itemCount) {
        TInventaire inventaire = new TInventaire(UUID.randomUUID().toString());
        inventaire.setDtCREATED(new Date());
        inventaire.setDtUPDATED(inventaire.getDtCREATED());
        inventaire.setLgEMPLACEMENTID(tUser.getLgEMPLACEMENTID());
        inventaire.setLgUSERID(tUser);
        inventaire.setStrDESCRIPTION("INVENTAIRE IMPORTE CSV (" + itemCount + " articles)");
        inventaire.setStrNAME("INVENTAIRE CSV");
        inventaire.setStrSTATUT(Constant.STATUT_ENABLE);
        inventaire.setStrTYPE("unitaire");
        em.persist(inventaire);
        return inventaire;
    }

}
