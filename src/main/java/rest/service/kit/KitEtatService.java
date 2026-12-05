package rest.service.kit;

import dal.TUser;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Vente par kit (05/12/2026), lot 5 : etat des ventes par kit (menu « Kits », onglet « État des ventes »). Lecture
 * seule. Chaque kit d'une vente (kit_vente) avec : la vente (reference, ticket, type), le kit et sa version, le nombre,
 * le montant, l'etat (en cours, vendu, annule, remplace), qui l'a ajoute, vendu, annule ou remplace et quand, la vente
 * d'annulation ou de remplacement, le kit d'origine (copie de modification) ; le detail donne les parts du kit dans
 * chaque ligne (produit, quantite, prix unitaire, montant) et la quantite totale de la ligne.
 * <p>
 * Periode Du / Au sur la date de vente (date d'ajout pour un kit encore en cours), emplacement de l'utilisateur.
 */
@Stateless
public class KitEtatService {

    public static final List<String> STATUTS = Arrays.asList("EN_COURS", "VENDU", "ANNULE", "REMPLACE");
    private static final DateTimeFormatter FORMAT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private static final String DATE_KIT = "COALESCE(kv.vendu_le, kv.ajoute_le)";
    private static final String FROM = " FROM kit_vente kv JOIN kit k ON k.id = kv.kit_id"
            + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = kv.lg_PREENREGISTREMENT_ID"
            + " JOIN t_user up ON up.lg_USER_ID = p.lg_USER_ID"
            + " LEFT JOIN t_preenregistrement pa ON pa.lg_PREENREGISTREMENT_ID = kv.vente_annulation_id"
            + " LEFT JOIN kit_vente ko ON ko.id = kv.kit_vente_origine_id"
            + " LEFT JOIN t_preenregistrement po ON po.lg_PREENREGISTREMENT_ID = ko.lg_PREENREGISTREMENT_ID";
    private static final String COLONNES = "SELECT kv.id, kv.lg_PREENREGISTREMENT_ID, p.str_REF, p.str_REF_TICKET,"
            + " p.lg_TYPE_VENTE_ID, k.id AS kit, k.code, k.libelle, k.version, kv.nombre, kv.montant, kv.statut,"
            + " kv.ajoute_par, kv.ajoute_le, kv.vendu_par, kv.vendu_le, kv.annule_par, kv.annule_le,"
            + " kv.vente_annulation_id, pa.str_REF AS ref_liee, kv.kit_vente_origine_id, po.str_REF AS ref_origine,"
            + " (SELECT COUNT(*) FROM kit_vente_ligne l WHERE l.kit_vente_id = kv.id) AS produits,"
            + " (SELECT COALESCE(SUM(l.quantite), 0) FROM kit_vente_ligne l WHERE l.kit_vente_id = kv.id) AS boites";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    private static String date(Object d) {
        if (d instanceof Timestamp) {
            return ((Timestamp) d).toLocalDateTime().format(FORMAT);
        }
        if (d instanceof LocalDateTime) {
            return ((LocalDateTime) d).format(FORMAT);
        }
        return d == null ? "" : String.valueOf(d);
    }

    private static String s(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static long n(Object o) {
        return o == null ? 0 : ((Number) o).longValue();
    }

    private static String typeVente(String id) {
        if ("1".equals(id)) {
            return "Comptant";
        }
        if ("3".equals(id)) {
            return "Carnet";
        }
        return StringUtils.defaultString(id);
    }

    private static String emplacement(TUser u) {
        return u != null && u.getLgEMPLACEMENTID() != null ? u.getLgEMPLACEMENTID().getLgEMPLACEMENTID() : "1";
    }

    private String nom(Map<String, String> cache, Object userId) {
        String id = s(userId);
        if (id.isEmpty()) {
            return "";
        }
        return cache.computeIfAbsent(id, x -> {
            TUser u = em.find(TUser.class, x);
            return u == null ? x
                    : (StringUtils.trimToEmpty(u.getStrFIRSTNAME()) + " " + StringUtils.trimToEmpty(u.getStrLASTNAME()))
                            .trim();
        });
    }

    /** Conditions communes a la liste et aux totaux ; remplit les parametres. */
    private String conditions(Map<Integer, Object> params, LocalDate du, LocalDate au, String emplacementId,
            String statut, String recherche) {
        StringBuilder w = new StringBuilder(" WHERE ").append(DATE_KIT).append(" >= ?1 AND ").append(DATE_KIT)
                .append(" < ?2 AND up.lg_EMPLACEMENT_ID = ?3");
        params.put(1, Timestamp.valueOf(du.atStartOfDay()));
        params.put(2, Timestamp.valueOf(au.plusDays(1).atStartOfDay()));
        params.put(3, emplacementId);
        if ("TOUS".equals(statut)) {
            // tous, y compris en cours
        } else if (STATUTS.contains(statut)) {
            int i = params.size() + 1;
            w.append(" AND kv.statut = ?").append(i);
            params.put(i, statut);
        } else {
            w.append(" AND kv.statut <> 'EN_COURS'");
        }
        if (StringUtils.isNotBlank(recherche)) {
            int i = params.size() + 1;
            w.append(" AND (k.code LIKE ?").append(i).append(" OR k.libelle LIKE ?").append(i)
                    .append(" OR p.str_REF LIKE ?").append(i).append(" OR p.str_REF_TICKET LIKE ?").append(i)
                    .append(')');
            params.put(i, "%" + recherche.trim() + "%");
        }
        return w.toString();
    }

    private static Query parametrer(Query q, Map<Integer, Object> params) {
        params.forEach(q::setParameter);
        return q;
    }

    private JSONObject ligne(Object[] r, Map<String, String> noms) {
        String statut = s(r[11]);
        return new JSONObject().put("id", s(r[0])).put("venteId", s(r[1])).put("venteRef", s(r[2]))
                .put("ticket", s(r[3])).put("typeVente", typeVente(s(r[4]))).put("kitId", n(r[5])).put("code", s(r[6]))
                .put("libelle", s(r[7])).put("version", n(r[8])).put("nombre", n(r[9])).put("montant", n(r[10]))
                .put("statut", statut).put("ajoutePar", nom(noms, r[12])).put("ajouteLe", date(r[13]))
                .put("venduPar", nom(noms, r[14])).put("venduLe", date(r[15])).put("annulePar", nom(noms, r[16]))
                .put("annuleLe", date(r[17])).put("venteLieeId", s(r[18])).put("venteLieeRef", s(r[19]))
                .put("origineId", s(r[20])).put("origineRef", s(r[21])).put("produits", n(r[22]))
                .put("boites", n(r[23])).put("date", date(r[15] != null ? r[15] : r[13]));
    }

    /**
     * Les kits des ventes de la periode. du, au : AAAA-MM-JJ (aujourd'hui par defaut). statut : vide = tous sauf en
     * cours ; TOUS ; ou un etat. Totaux sur toute la periode (pas seulement la page) : kits vendus et leur montant,
     * kits annules, kits remplaces.
     */
    public JSONObject lister(TUser u, String du, String au, String statut, String recherche, int start, int limit) {
        LocalDate d1;
        LocalDate d2;
        try {
            d1 = StringUtils.isBlank(du) ? LocalDate.now() : LocalDate.parse(du.trim());
            d2 = StringUtils.isBlank(au) ? LocalDate.now() : LocalDate.parse(au.trim());
        } catch (DateTimeParseException e) {
            return refus("Période invalide : dates attendues au format AAAA-MM-JJ.");
        }
        if (d2.isBefore(d1)) {
            return refus("Période invalide : la date de fin précède la date de début.");
        }
        int lim = limit <= 0 || limit > 500 ? 50 : limit;
        int deb = Math.max(0, start);
        Map<Integer, Object> params = new HashMap<>();
        String where = conditions(params, d1, d2, emplacement(u), StringUtils.trimToEmpty(statut), recherche);
        Object[] t = (Object[]) parametrer(em.createNativeQuery("SELECT COUNT(*),"
                + " COALESCE(SUM(CASE WHEN kv.statut = 'VENDU' THEN kv.nombre ELSE 0 END), 0),"
                + " COALESCE(SUM(CASE WHEN kv.statut = 'VENDU' THEN kv.montant ELSE 0 END), 0),"
                + " COALESCE(SUM(CASE WHEN kv.statut = 'ANNULE' THEN kv.nombre ELSE 0 END), 0),"
                + " COALESCE(SUM(CASE WHEN kv.statut = 'REMPLACE' THEN kv.nombre ELSE 0 END), 0),"
                + " COUNT(DISTINCT CASE WHEN kv.statut = 'VENDU' THEN kv.lg_PREENREGISTREMENT_ID END)" + FROM + where),
                params).getSingleResult();
        @SuppressWarnings("unchecked")
        List<Object[]> rs = parametrer(em.createNativeQuery(
                COLONNES + FROM + where + " ORDER BY " + DATE_KIT + " DESC, kv.lg_PREENREGISTREMENT_ID, k.code"),
                params).setFirstResult(deb).setMaxResults(lim).getResultList();
        Map<String, String> noms = new HashMap<>();
        JSONArray data = new JSONArray();
        for (Object[] r : rs) {
            data.put(ligne(r, noms));
        }
        return new JSONObject().put("success", true).put("total", n(t[0])).put("data", data)
                .put("totaux",
                        new JSONObject().put("lignes", n(t[0])).put("kitsVendus", n(t[1])).put("montantVendus", n(t[2]))
                                .put("kitsAnnules", n(t[3])).put("kitsRemplaces", n(t[4])).put("ventes", n(t[5])))
                .put("du", d1.toString()).put("au", d2.toString());
    }

    /**
     * Un kit d'une vente et ses parts dans les lignes (produit, quantite, prix unitaire, montant, quantite de la
     * ligne).
     */
    public JSONObject detail(TUser u, String kitVenteId) {
        @SuppressWarnings("unchecked")
        List<Object[]> rs = em.createNativeQuery(COLONNES + FROM + " WHERE kv.id = ?1 AND up.lg_EMPLACEMENT_ID = ?2")
                .setParameter(1, kitVenteId).setParameter(2, emplacement(u)).getResultList();
        if (rs.isEmpty()) {
            return refus("Kit vendu introuvable.");
        }
        JSONObject o = ligne(rs.get(0), new HashMap<>());
        @SuppressWarnings("unchecked")
        List<Object[]> ps = em.createNativeQuery("SELECT l.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, l.quantite,"
                + " l.prix_unitaire, d.int_QUANTITY, l.lg_PREENREGISTREMENT_DETAIL_ID FROM kit_vente_ligne l"
                + " JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID" + " LEFT JOIN t_preenregistrement_detail d"
                + " ON d.lg_PREENREGISTREMENT_DETAIL_ID = l.lg_PREENREGISTREMENT_DETAIL_ID"
                + " WHERE l.kit_vente_id = ?1 ORDER BY f.str_NAME, l.lg_FAMILLE_ID").setParameter(1, kitVenteId)
                .getResultList();
        JSONArray parts = new JSONArray();
        long total = 0;
        for (Object[] p : ps) {
            long q = n(p[3]);
            long pu = n(p[4]);
            total += q * pu;
            parts.put(new JSONObject().put("produitId", s(p[0])).put("cip", s(p[1])).put("libelle", s(p[2]))
                    .put("quantite", q).put("prixUnitaire", pu).put("montant", q * pu)
                    .put("quantiteLigne", p[5] == null ? JSONObject.NULL : n(p[5])).put("ligneId", s(p[6])));
        }
        return new JSONObject().put("success", true).put("data", o.put("parts", parts).put("montantParts", total));
    }
}
