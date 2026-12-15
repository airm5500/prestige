package rest.service.impl.mouvements;

import dal.TUser;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.mouvements.CumulMouvements.Ligne;
import rest.service.impl.mouvements.CumulMouvements.Stock;

/**
 * Demande mobile 81 (15/12) : quantites vendue et entree d'un produit sur une periode, pour le pointage d'un BL
 * ({@code GET v1/commande/bon/{blId}/mouvements}) et le controle de la reserve ({@code GET
 * v1/suggestion-reserve/{id}/mouvements}). Lecture seule.
 *
 * <p>
 * Sources : le suivi des mouvements (hmvtproduit, stock du rayon de l'emplacement : ventes cloturees, annulations,
 * entrees de BL, ajustements, inventaires, perimes, retours fournisseur, deconditionnements) et les mouvements de la
 * reserve (t_mouvement_reserve : transferts reserve / rayon, ajustements et inventaires de la reserve). Regles de
 * classement : {@link CumulMouvements}.
 */
@Stateless
public class MouvementsPeriodeService {

    public static final String THEORIQUE = "THEORIQUE";
    public static final String MACHINE = "MACHINE";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    static ZoneId zone() {
        return ZoneId.systemDefault();
    }

    static LocalDateTime maintenant() {
        return LocalDateTime.now(zone());
    }

    /** Heure du serveur, ISO 8601 avec fuseau (dt_LECTURE du pointage de la reserve). */
    public static String iso(LocalDateTime t) {
        return PeriodeMouvements.iso(t, zone());
    }

    private static LocalDateTime date(Object o) {
        if (o instanceof Timestamp) {
            return ((Timestamp) o).toLocalDateTime();
        }
        if (o instanceof LocalDateTime) {
            return (LocalDateTime) o;
        }
        if (o instanceof java.util.Date) {
            return new Timestamp(((java.util.Date) o).getTime()).toLocalDateTime();
        }
        return null;
    }

    private static int entier(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }

    private static Integer entierOuNul(Object o) {
        return o == null ? null : ((Number) o).intValue();
    }

    /**
     * Mouvements des produits sur l'emplacement, apres {@code depuis} (le plus ancien debut des lignes) et jusqu'a
     * {@code jusqua} : par produit, ceux du suivi (si {@code general}) puis ceux de la reserve.
     */
    @SuppressWarnings("unchecked")
    public Map<String, List<Ligne>> lire(String emplacement, Collection<String> familles, LocalDateTime depuis,
            LocalDateTime jusqua, boolean general) {
        Map<String, List<Ligne>> out = new HashMap<>();
        if (familles.isEmpty() || depuis == null || !depuis.isBefore(jusqua)) {
            return out;
        }
        List<String> ids = new ArrayList<>(new LinkedHashSet<>(familles));
        Timestamp d = Timestamp.valueOf(depuis.withNano(0));
        Timestamp j = Timestamp.valueOf(jusqua);
        if (general) {
            List<Object[]> rows = em
                    .createNativeQuery("SELECT h.lg_FAMILLE_ID, h.typeMvt, h.createdAt, h.qteMvt,"
                            + " h.qteDebut, h.qteFinale, h.pkey FROM hmvtproduit h WHERE h.lg_EMPLACEMENT_ID = ?1"
                            + " AND h.lg_FAMILLE_ID IN ?2 AND h.createdAt > ?3 AND h.createdAt <= ?4")
                    .setParameter(1, emplacement).setParameter(2, ids).setParameter(3, d).setParameter(4, j)
                    .getResultList();
            for (Object[] r : rows) {
                out.computeIfAbsent(String.valueOf(r[0]), k -> new ArrayList<>())
                        .add(Ligne.generale(String.valueOf(r[1]), date(r[2]), entier(r[3]), entier(r[4]), entier(r[5]),
                                r[6] == null ? null : String.valueOf(r[6])));
            }
        }
        List<Object[]> rows = em
                .createNativeQuery("SELECT m.lg_FAMILLE_ID, m.str_TYPE, m.dt_CREATED, m.int_QTE,"
                        + " m.int_STOCK_RAYON_AVANT, m.int_STOCK_RAYON_APRES, m.int_STOCK_RESERVE_AVANT,"
                        + " m.int_STOCK_RESERVE_APRES FROM t_mouvement_reserve m WHERE m.lg_EMPLACEMENT_ID = ?1"
                        + " AND m.lg_FAMILLE_ID IN ?2 AND m.dt_CREATED > ?3 AND m.dt_CREATED <= ?4")
                .setParameter(1, emplacement).setParameter(2, ids).setParameter(3, d).setParameter(4, j)
                .getResultList();
        for (Object[] r : rows) {
            out.computeIfAbsent(String.valueOf(r[0]), k -> new ArrayList<>())
                    .add(Ligne.reserve(r[1] == null ? "" : String.valueOf(r[1]), date(r[2]), entier(r[3]),
                            entierOuNul(r[4]), entierOuNul(r[5]), entierOuNul(r[6]), entierOuNul(r[7])));
        }
        return out;
    }

    /** Une ligne de la reponse : cle de la ligne, produit, debut de sa periode et les trois quantites. */
    public static JSONObject ligne(String cle, String id, String familleId, LocalDateTime depuis, CumulMouvements c) {
        return new JSONObject().put(cle, id).put("lg_FAMILLE_ID", familleId).put("depuis", iso(depuis))
                .put("qteVendue", c.qteVendue()).put("qteEntree", c.qteEntree())
                .put("qteAutresSorties", c.qteAutresSorties());
    }

    private static JSONObject echec(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }

    private static String emplacement(TUser user) {
        return user.getLgEMPLACEMENTID() != null ? user.getLgEMPLACEMENTID().getLgEMPLACEMENTID() : "1";
    }

    /**
     * Pointage d'un BL : une ligne par ligne du BL (ou la seule {@code detailId}), meme a 0 / 0.
     * <ul>
     * <li>THEORIQUE : periode par ligne, de la creation de la ligne (Stock_Init fige) a maintenant ; l'entree de ce BL
     * est exclue (deja dans le theorique) ; {@code depuis} ignore ;</li>
     * <li>MACHINE : de {@code depuis} a maintenant (absent ou futur : maintenant, 0 / 0) ; l'entree du BL est comptee
     * si elle a lieu dans la periode.</li>
     * </ul>
     * Stock du rayon de l'emplacement de l'utilisateur (celui de lg_FAMILLE_QTE_STOCK).
     */
    @SuppressWarnings("unchecked")
    public JSONObject pointageBl(TUser user, String blId, String reference, String depuis, String detailId) {
        String ref = reference == null ? "" : reference.trim().toUpperCase(java.util.Locale.ROOT);
        if (!THEORIQUE.equals(ref) && !MACHINE.equals(ref)) {
            return echec("Référence attendue : THEORIQUE ou MACHINE.");
        }
        if (blId == null || blId.trim().isEmpty()
                || ((Number) em.createNativeQuery("SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = ?1")
                        .setParameter(1, blId).getSingleResult()).intValue() == 0) {
            return echec("BL inconnu.");
        }
        LocalDateTime jusqua = maintenant();
        List<Object[]> lignes = em.createNativeQuery("SELECT d.lg_BON_LIVRAISON_DETAIL, d.lg_FAMILLE_ID, d.dt_CREATED"
                + " FROM t_bon_livraison_detail d WHERE d.lg_BON_LIVRAISON_ID = ?1"
                + " ORDER BY d.dt_CREATED, d.lg_BON_LIVRAISON_DETAIL").setParameter(1, blId).getResultList();
        Set<String> ceBl = new HashSet<>();
        for (Object[] l : lignes) {
            ceBl.add(String.valueOf(l[0]));
        }
        boolean une = detailId != null && !detailId.trim().isEmpty();
        if (une && !ceBl.contains(detailId.trim())) {
            return echec("Ligne inconnue dans ce BL.");
        }
        LocalDateTime depuisMachine = PeriodeMouvements.depuis(depuis, zone(), jusqua);
        List<Object[]> retenues = new ArrayList<>();
        Set<String> familles = new LinkedHashSet<>();
        LocalDateTime plusAncien = jusqua;
        for (Object[] l : lignes) {
            if (une && !detailId.trim().equals(String.valueOf(l[0]))) {
                continue;
            }
            LocalDateTime debut = THEORIQUE.equals(ref) ? date(l[2]) : depuisMachine;
            if (debut == null || debut.isAfter(jusqua)) {
                debut = jusqua; // ligne sans date (ancienne) ou date du futur : periode vide
            }
            retenues.add(new Object[] { l[0], l[1], debut });
            familles.add(String.valueOf(l[1]));
            if (debut.isBefore(plusAncien)) {
                plusAncien = debut;
            }
        }
        Map<String, List<Ligne>> mouvements = lire(emplacement(user), familles, plusAncien, jusqua, true);
        Set<String> exclues = THEORIQUE.equals(ref) ? ceBl : java.util.Collections.emptySet();
        JSONArray out = new JSONArray();
        for (Object[] l : retenues) {
            String famille = String.valueOf(l[1]);
            LocalDateTime debut = (LocalDateTime) l[2];
            CumulMouvements c = CumulMouvements.cumuler(Stock.RAYON,
                    mouvements.getOrDefault(famille, java.util.Collections.emptyList()), debut, jusqua, exclues);
            out.put(ligne("lg_BON_LIVRAISON_DETAIL", String.valueOf(l[0]), famille, debut, c));
        }
        JSONObject r = new JSONObject().put("success", true).put("reference", ref).put("jusqua", iso(jusqua));
        if (MACHINE.equals(ref)) {
            r.put("depuis", iso(depuisMachine));
        }
        return r.put("lignes", out);
    }
}
