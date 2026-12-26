package rest.service.impl;

import dal.TUser;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.dto.GenericExcelDTO;
import rest.service.tva.ControleTvaBl;

/**
 * TVA des bons de livraison (demande du 26/12) : controle a la saisie (« Créer BL », modification du BL) et liste des
 * bons a verifier du recap TVA. La regle est dans {@link ControleTvaBl}. Un appel qui n'annonce pas le controle
 * (mobile, creation en lot) n'est jamais refuse ; son bon est signale dans le recap.
 */
@Stateless
public class ControleTvaBlService {

    static final String PARAMETRE = "KEY_CONTROLE_TVA_BL";

    /*
     * Quantites facturees : boites commandees hors livre non facture ; recues, sans les unites gratuites ni les boites
     * entrees non facturees. La raison gardee ne vaut que pour la TVA qu'elle explique (tva_saisie = int_TVA).
     */
    private static final String BONS_SQL = "SELECT b.lg_BON_LIVRAISON_ID, g.str_LIBELLE, b.str_REF_LIVRAISON,"
            + " DATE_FORMAT(b.dt_DATE_LIVRAISON, '%Y-%m-%d'), o.str_REF_ORDER, COALESCE(b.int_MHT, 0),"
            + " COALESCE(b.int_TVA, 0), COALESCE(b.int_HTTC, 0), COALESCE(b.int_FRAIS_EXPEDITION, 0),"
            + " SUM(l.cmd), SUM(IF(l.taux > 0, l.cmd, 0)), SUM(l.cmd * l.taux),"
            + " SUM(l.recu), SUM(IF(l.taux > 0, l.recu, 0)), SUM(l.recu * l.taux),"
            + " MAX(c.motif), MAX(DATE_FORMAT(c.created_at, '%d/%m/%Y %H:%i')),"
            + " MAX(CONCAT_WS(' ', cu.str_FIRST_NAME, cu.str_LAST_NAME))" + " FROM (SELECT b.lg_BON_LIVRAISON_ID AS bl,"
            + " (COALESCE(d.int_QTE_CMDE, 0) - COALESCE(n.quantite, 0)) * COALESCE(d.int_PAF, 0) AS cmd,"
            + " (COALESCE(d.int_QTE_RECUE, 0) - COALESCE(d.int_QTE_UG, 0) - COALESCE(n.quantite_entree, 0))"
            + " * COALESCE(d.int_PAF, 0) AS recu, COALESCE(t.int_VALUE, 0) AS taux"
            + " FROM t_bon_livraison b JOIN t_user u ON u.lg_USER_ID = b.lg_USER_ID"
            + " JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID"
            + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
            + " LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID"
            + " LEFT JOIN t_bl_non_facture n ON n.detail_id = d.lg_BON_LIVRAISON_DETAIL WHERE {filtre}) l"
            + " JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = l.bl"
            + " LEFT JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
            + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID"
            + " LEFT JOIN t_bl_tva_controle c ON c.bl_id = b.lg_BON_LIVRAISON_ID AND c.tva_saisie = b.int_TVA"
            + " LEFT JOIN t_user cu ON cu.lg_USER_ID = c.user_id GROUP BY b.lg_BON_LIVRAISON_ID";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    public boolean actif() {
        List<?> l = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                .setParameter(1, PARAMETRE).getResultList();
        return !l.isEmpty() && l.get(0) != null && "1".equals(l.get(0).toString().trim());
    }

    /** Seul endroit a changer pour reserver a un droit la possibilite de garder une TVA hors tolerance. */
    boolean peutGarder(TUser user) {
        return user != null;
    }

    /* ---------------------------------------------------------------- saisie */

    /** TVA attendue d'une commande pas encore livree ; ht : HT saisi, frais compris (null : pas encore saisi). */
    public JSONObject attendueCommande(String orderId, String blvId, Long ht, Long frais, TUser user)
            throws JSONException {
        return actif() ? reponse(baseCommande(orderId, blvId, sansFrais(ht, frais)), user) : inactif();
    }

    /** TVA attendue d'un bon existant. */
    public JSONObject attendueBon(String bonId, Long ht, TUser user) throws JSONException {
        if (!actif()) {
            return inactif();
        }
        Object[] bon = bon(bonId);
        return bon == null ? inactif() : reponse(baseBon(bon, ht), user);
    }

    private static JSONObject inactif() throws JSONException {
        return new JSONObject().put("success", true).put("actif", false);
    }

    private JSONObject reponse(ControleTvaBl.Base base, TUser user) throws JSONException {
        return new JSONObject().put("success", true).put("actif", true).put("tvaAttendue", base.tva())
                .put("taxable", base.getTaxable()).put("peutGarder", peutGarder(user));
    }

    private static Long sansFrais(Long ht, Long frais) {
        return ht == null ? null : Long.valueOf(ht - (frais == null ? 0 : frais));
    }

    /** Controle d'une creation ; null si l'appel ne l'annonce pas ou si le parametre est a 0. */
    public Verification verifierCommande(boolean annonce, String orderId, String blvId, Integer ht, Long frais, int tva,
            String motif, TUser user) {
        return annonce && actif()
                ? verifier(baseCommande(orderId, blvId, sansFrais(ht == null ? null : ht.longValue(), frais)), tva,
                        motif, user)
                : null;
    }

    /**
     * Controle d'une modification : seulement si la TVA ou le HT changent (un ancien bon garde le reste modifiable).
     */
    public Verification verifierBon(boolean annonce, String bonId, int ht, int tva, String motif, TUser user) {
        if (!annonce || !actif()) {
            return null;
        }
        Object[] bon = bon(bonId);
        if (bon == null || (entier(bon[5]) == ht && entier(bon[6]) == tva)) {
            return null;
        }
        return verifier(baseBon(bon, (long) ht), tva, motif, user);
    }

    private Verification verifier(ControleTvaBl.Base base, int tva, String motif, TUser user) {
        Verification v = new Verification();
        v.tva = tva;
        v.attendue = base.tva();
        v.conforme = ControleTvaBl.conforme(tva, v.attendue);
        v.peutGarder = peutGarder(user);
        v.motif = v.conforme || !v.peutGarder ? null : ControleTvaBl.motifValable(motif);
        return v;
    }

    /** Resultat du controle d'une saisie. */
    public static final class Verification {
        private long tva;
        private long attendue;
        private boolean conforme;
        private boolean peutGarder;
        private String motif;

        public boolean refusee() {
            return !conforme && motif == null;
        }

        public JSONObject refus(JSONObject json) throws JSONException {
            return json.put("code", ControleTvaBl.CODE).put("tvaAttendue", attendue).put("peutGarder", peutGarder);
        }

        /** Raison d'une TVA gardee ; null si la TVA est conforme. */
        public String raison() {
            return motif;
        }

        public String message() {
            return ControleTvaBl.question(tva, attendue, peutGarder);
        }
    }

    /**
     * Trace de la TVA gardee ; une TVA corrigee efface l'ancienne raison, rendue pour le journal (null : aucune). A
     * appeler dans la transaction du bon.
     */
    public String enregistrer(String bonId, Verification v, TUser user) {
        if (v == null) {
            return null;
        }
        List<?> l = em.createNativeQuery("SELECT motif FROM t_bl_tva_controle WHERE bl_id = ?1").setParameter(1, bonId)
                .getResultList();
        String ancienne = l.isEmpty() ? null : (String) l.get(0);
        if (v.conforme) {
            em.createNativeQuery("DELETE FROM t_bl_tva_controle WHERE bl_id = ?1").setParameter(1, bonId)
                    .executeUpdate();
            return ancienne;
        }
        em.createNativeQuery("INSERT INTO t_bl_tva_controle (bl_id, tva_saisie, tva_attendue, motif, user_id,"
                + " created_at) VALUES (?1, ?2, ?3, ?4, ?5, NOW()) ON DUPLICATE KEY UPDATE"
                + " tva_saisie = VALUES(tva_saisie), tva_attendue = VALUES(tva_attendue), motif = VALUES(motif),"
                + " user_id = VALUES(user_id), created_at = VALUES(created_at)").setParameter(1, bonId)
                .setParameter(2, v.tva).setParameter(3, v.attendue).setParameter(4, v.motif)
                .setParameter(5, user.getLgUSERID()).executeUpdate();
        return ancienne;
    }

    /** Quantites facturees du BLV (les livrees comprennent les unites gratuites), par produit. */
    @SuppressWarnings("unchecked")
    private Map<String, Integer> facturees(String blvId) {
        Map<String, Integer> m = new HashMap<>();
        if (StringUtils.isNotBlank(blvId)) {
            for (Object[] x : (List<Object[]>) em
                    .createNativeQuery("SELECT lg_FAMILLE_ID, SUM(COALESCE(int_QTE_FACTUREE, int_QTE_LIVREE, 0))"
                            + " FROM t_pharmaml_blv_ligne WHERE lg_BLV_ID = ?1 AND lg_FAMILLE_ID IS NOT NULL"
                            + " GROUP BY lg_FAMILLE_ID")
                    .setParameter(1, blvId).getResultList()) {
                m.put((String) x[0], (int) entier(x[1]));
            }
        }
        return m;
    }

    @SuppressWarnings("unchecked")
    private ControleTvaBl.Base baseCommande(String orderId, String blvId, Long htProduits) {
        Map<String, Integer> facturees = facturees(blvId);
        ControleTvaBl.Base commandee = new ControleTvaBl.Base();
        ControleTvaBl.Base recue = new ControleTvaBl.Base();
        for (Object[] l : (List<Object[]>) em.createNativeQuery("SELECT d.lg_FAMILLE_ID, COALESCE(d.int_NUMBER, 0),"
                + " COALESCE(d.int_QTE_REP_GROSSISTE, 0), COALESCE(d.int_PAF_DETAIL, 0), COALESCE(t.int_VALUE, 0)"
                + " FROM t_order_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                + " LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID WHERE d.lg_ORDER_ID = ?1")
                .setParameter(1, orderId).getResultList()) {
            int prix = (int) entier(l[3]);
            int taux = (int) entier(l[4]);
            Integer facturee = facturees.get((String) l[0]);
            commandee.ajouter((int) entier(l[1]), prix, taux);
            recue.ajouter(facturee == null ? (int) entier(l[2]) : facturee, prix, taux);
        }
        return ControleTvaBl.retenue(htProduits, commandee, recue);
    }

    private static ControleTvaBl.Base baseBon(Object[] bon, Long ht) {
        return ControleTvaBl.retenue(sansFrais(ht == null ? Long.valueOf(entier(bon[5])) : ht, entier(bon[8])),
                new ControleTvaBl.Base(entier(bon[9]), entier(bon[10]), entier(bon[11])),
                new ControleTvaBl.Base(entier(bon[12]), entier(bon[13]), entier(bon[14])));
    }

    private Object[] bon(String bonId) {
        List<?> l = em.createNativeQuery(BONS_SQL.replace("{filtre}", "b.lg_BON_LIVRAISON_ID = ?1"))
                .setParameter(1, bonId).getResultList();
        return l.isEmpty() ? null : (Object[]) l.get(0);
    }

    /* ---------------------------------------------------------------- recap */

    /** Bons de l'annee dont la TVA est a verifier, du plus gros ecart au plus petit : memes bons que le recap. */
    @SuppressWarnings("unchecked")
    public List<JSONObject> bonsAVerifier(int annee, String emplacementId) throws JSONException {
        List<JSONObject> bons = new ArrayList<>();
        Query q = em
                .createNativeQuery(BONS_SQL.replace("{filtre}",
                        "b.str_STATUT = 'is_Closed' AND b.dt_DATE_LIVRAISON >= ?1 AND b.dt_DATE_LIVRAISON < ?2"
                                + " AND u.lg_EMPLACEMENT_ID = ?3"))
                .setParameter(1, java.sql.Date.valueOf(LocalDate.of(annee, 1, 1)))
                .setParameter(2, java.sql.Date.valueOf(RecapTvaServiceImpl.finDesBons(annee, LocalDate.now())))
                .setParameter(3, emplacementId);
        for (Object[] b : (List<Object[]>) q.getResultList()) {
            ControleTvaBl.Base base = baseBon(b, null);
            long tva = entier(b[6]);
            String anomalie = ControleTvaBl.anomalie(tva, entier(b[5]), base);
            if (anomalie != null) {
                bons.add(new JSONObject().put("id", b[0]).put("grossiste", texte(b[1])).put("numero", texte(b[2]))
                        .put("date", texte(b[3])).put("commande", texte(b[4])).put("ht", entier(b[5])).put("tva", tva)
                        .put("tvaAttendue", base.tva()).put("ecart", tva - base.tva()).put("ttc", entier(b[7]))
                        .put("taxable", base.getTaxable()).put("anomalie", anomalie).put("motif", texte(b[15]))
                        .put("motifDate", texte(b[16])).put("motifPar", texte(b[17])));
            }
        }
        bons.sort((x, y) -> {
            int c = Long.compare(Math.abs(y.optLong("ecart")), Math.abs(x.optLong("ecart")));
            return c != 0 ? c : x.optString("id").compareTo(y.optString("id"));
        });
        return bons;
    }

    public JSONObject vue(int annee, String emplacementId) throws JSONException {
        if (!actif()) {
            return inactif();
        }
        List<JSONObject> bons = bonsAVerifier(annee, emplacementId);
        return new JSONObject().put("success", true).put("actif", true).put("annee", annee).put("total", bons.size())
                .put("ecart", bons.stream().mapToLong(b -> b.optLong("ecart")).sum()).put("data", new JSONArray(bons));
    }

    public GenericExcelDTO classeur(int annee, String emplacementId) throws JSONException {
        GenericExcelDTO x = new GenericExcelDTO();
        x.addColumn("Grossiste", "N° du bon", "Date", "Commande", "Montant HT", "HT taxable", "TVA enregistrée",
                "TVA des produits", "Écart", "Montant TTC", "À vérifier", "Raison donnée", "Par", "Le");
        x.addWidths(7000, 5500, 3200, 5500, 3800, 3800, 4200, 4200, 3800, 3800, 8500, 12000, 6500, 4500);
        for (JSONObject b : bonsAVerifier(annee, emplacementId)) {
            x.addRow(new Object[] { b.optString("grossiste"), b.optString("numero"), b.optString("date"),
                    b.optString("commande"), b.optLong("ht"), b.optLong("taxable"), b.optLong("tva"),
                    b.optLong("tvaAttendue"), b.optLong("ecart"), b.optLong("ttc"), b.optString("anomalie"),
                    b.optString("motif"), b.optString("motifPar"), b.optString("motifDate") });
        }
        return x;
    }

    private static long entier(Object o) {
        return o == null ? 0 : ((Number) o).longValue();
    }

    private static String texte(Object o) {
        return Objects.toString(o, "");
    }
}
