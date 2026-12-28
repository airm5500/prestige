package rest.service.impl;

import dal.TUser;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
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
            + " SUM(l.cmd) AS produits, SUM(IF(l.taux > 0, l.cmd, 0)), SUM(l.cmd * l.taux),"
            + " SUM(l.recu), SUM(IF(l.taux > 0, l.recu, 0)), SUM(l.recu * l.taux),"
            + " MAX(c.motif), MAX(DATE_FORMAT(c.created_at, '%d/%m/%Y %H:%i')),"
            + " MAX(CONCAT_WS(' ', cu.str_FIRST_NAME, cu.str_LAST_NAME)), MAX(c.tva_attendue),"
            + " DATE_FORMAT(b.dt_CREATED, '%Y-%m-%d %H:%i') AS entre_le,"
            + " MAX(CONCAT_WS(' ', bu.str_FIRST_NAME, bu.str_LAST_NAME)) AS entre_par, MAX(b.lg_USER_ID) AS entre_par_id"
            + " FROM (SELECT b.lg_BON_LIVRAISON_ID AS bl,"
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
            + " LEFT JOIN t_user bu ON bu.lg_USER_ID = b.lg_USER_ID"
            + " LEFT JOIN t_user cu ON cu.lg_USER_ID = c.user_id GROUP BY b.lg_BON_LIVRAISON_ID";

    /*
     * Bons nes d'un bon valorise PharmaML : ses quantites facturees sont la troisieme facon de compter, comme a la
     * creation. Lues a part (rares) : la requete des bons n'est ni ralentie, ni multipliee par les jointures.
     */
    private static final String FACTUREES_SQL = "SELECT v.lg_BON_LIVRAISON_ID AS bon_facture, v.lg_ID, q.lg_FAMILLE_ID,"
            + " SUM(q.int_QTE_FACTUREE) FROM t_pharmaml_blv v"
            + " JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = v.lg_BON_LIVRAISON_ID"
            + " JOIN t_user u ON u.lg_USER_ID = b.lg_USER_ID JOIN t_pharmaml_blv_ligne q ON q.lg_BLV_ID = v.lg_ID"
            + " WHERE q.lg_FAMILLE_ID IS NOT NULL AND {filtre}"
            + " GROUP BY v.lg_BON_LIVRAISON_ID, v.lg_ID, q.lg_FAMILLE_ID"
            + " ORDER BY v.lg_BON_LIVRAISON_ID, MAX(v.dt_UTILISE) DESC, v.lg_ID";
    private static final String LIGNES_SQL = "SELECT b.lg_BON_LIVRAISON_ID AS bon_ligne, d.lg_FAMILLE_ID,"
            + " COALESCE(d.int_QTE_RECUE, 0) - COALESCE(d.int_QTE_UG, 0), COALESCE(d.int_PAF, 0),"
            + " COALESCE(t.int_VALUE, 0), COALESCE(n.quantite, 0), COALESCE(d.int_QTE_CMDE, 0)"
            + " FROM t_bon_livraison b JOIN t_user u ON u.lg_USER_ID = b.lg_USER_ID"
            + " JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID"
            + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
            + " LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID"
            + " LEFT JOIN t_bl_non_facture n ON n.detail_id = d.lg_BON_LIVRAISON_DETAIL WHERE {filtre}"
            + " AND b.lg_BON_LIVRAISON_ID IN (SELECT v.lg_BON_LIVRAISON_ID FROM t_pharmaml_blv v"
            + " WHERE v.lg_BON_LIVRAISON_ID IS NOT NULL) ORDER BY 1, 2, 4 DESC";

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
        if (!actif()) {
            return inactif();
        }
        JSONArray fiches = new JSONArray();
        JSONObject r = reponse(baseCommande(orderId, blvId, sansFrais(ht, frais), user, fiches), user);
        long[] absentes = fileupload.TauxTvaBl.nonReprises(em, orderId);
        return r.put("fiches", fiches).put("lignesNonReprises", absentes[0]).put("tvaNonReprise", absentes[1]);
    }

    /** TVA attendue d'un bon existant. */
    public JSONObject attendueBon(String bonId, Long ht, TUser user) throws JSONException {
        if (!actif()) {
            return inactif();
        }
        Object[] bon = bon(bonId);
        return bon == null ? inactif() : reponse(baseBon(bon, ht), user);
    }

    /** Lignes d'une commande en cours : {@code tvaFichier} si le fichier importe donne un autre taux que la fiche. */
    public JSONObject avecTauxFichier(JSONObject lignes, String orderId) throws JSONException {
        JSONArray data = lignes.optJSONArray("data");
        Map<String, Integer> taux = data == null || data.length() == 0 ? new HashMap<>()
                : fileupload.TauxTvaBl.deLaCommande(em, orderId);
        for (int i = 0; !taux.isEmpty() && i < data.length(); i++) {
            JSONObject l = data.optJSONObject(i);
            Integer t = l == null ? null : taux.get(l.optString("lg_FAMILLE_ID"));
            if (t != null && (l.isNull("int_TVA") || l.optInt("int_TVA") != t)) {
                l.put("tvaFichier", t);
            }
        }
        return lignes;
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
        return annonce && actif() ? verifier(
                baseCommande(orderId, blvId, sansFrais(ht == null ? null : ht.longValue(), frais), user, null), tva,
                motif, user) : null;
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
        if (v.conforme) {
            return effacer(bonId);
        }
        String ancienne = raison(bonId);
        em.createNativeQuery("INSERT INTO t_bl_tva_controle (bl_id, tva_saisie, tva_attendue, motif, user_id,"
                + " created_at) VALUES (?1, ?2, ?3, ?4, ?5, NOW()) ON DUPLICATE KEY UPDATE"
                + " tva_saisie = VALUES(tva_saisie), tva_attendue = VALUES(tva_attendue), motif = VALUES(motif),"
                + " user_id = VALUES(user_id), created_at = VALUES(created_at)").setParameter(1, bonId)
                .setParameter(2, v.tva).setParameter(3, v.attendue).setParameter(4, v.motif)
                .setParameter(5, user.getLgUSERID()).executeUpdate();
        return ancienne;
    }

    /** Trace d'une modification du bon ; rend l'ancienne raison, pour le journal (null : aucune). */
    public String modifier(String bonId, Verification v, int tvaAvant, int tvaApres, TUser user) {
        if (v != null) {
            return enregistrer(bonId, v, user);
        }
        /* TVA changee sans controle : l'ancienne raison ne l'explique pas, et ne doit jamais reapparaitre */
        return tvaAvant == tvaApres ? null : effacer(bonId);
    }

    /** Raison gardee pour ce bon, effacee ; null si aucune. */
    private String effacer(String bonId) {
        String ancienne = raison(bonId);
        em.createNativeQuery("DELETE FROM t_bl_tva_controle WHERE bl_id = ?1").setParameter(1, bonId).executeUpdate();
        return ancienne;
    }

    private String raison(String bonId) {
        List<?> l = em.createNativeQuery("SELECT motif FROM t_bl_tva_controle WHERE bl_id = ?1").setParameter(1, bonId)
                .getResultList();
        return l.isEmpty() ? null : (String) l.get(0);
    }

    /** Ligne d'une commande ou d'un bon ; quantite : recue, hors unites gratuites. */
    private static final class Ligne {
        private final String produit;
        private final int quantite;
        private final int prix;
        private final int taux;
        private final int nonFacturee;
        private final int commandee;

        Ligne(Object produit, Object quantite, Object prix, Object taux, Object nonFacturee, Object commandee) {
            this.produit = (String) produit;
            this.quantite = (int) entier(quantite);
            this.prix = (int) entier(prix);
            this.taux = (int) entier(taux);
            this.nonFacturee = (int) entier(nonFacturee);
            this.commandee = (int) entier(commandee);
        }
    }

    /**
     * Base des quantites facturees du BLV, la meme a la creation et au recap ; null sans BLV. Un produit absent du BLV
     * garde sa quantite recue. Un produit sur plusieurs lignes : ses boites facturees suivent les quantites commandees
     * de chaque ligne, le reste va a la derniere.
     */
    private static ControleTvaBl.Base baseFacturee(List<Ligne> lignes, Map<String, Integer> facturees) {
        if (facturees == null || facturees.isEmpty()) {
            return null;
        }
        Map<String, Integer> restent = new HashMap<>(facturees);
        Map<String, Integer> aVenir = new HashMap<>();
        for (Ligne l : lignes) {
            aVenir.merge(l.produit, 1, Integer::sum);
        }
        ControleTvaBl.Base base = new ControleTvaBl.Base();
        for (Ligne l : lignes) {
            Integer reste = restent.get(l.produit);
            int quantite = l.quantite;
            if (reste != null) {
                quantite = aVenir.merge(l.produit, -1, Integer::sum) == 0 ? reste : Math.min(reste, l.commandee);
                restent.put(l.produit, reste - quantite);
            }
            if (l.nonFacturee > 0) {
                /* le BLV a pu deja exclure ces boites : on ne les retire qu'une fois */
                quantite = Math.min(quantite, l.quantite - l.nonFacturee);
            }
            base.ajouter(Math.max(0, quantite), l.prix, l.taux);
        }
        return base;
    }

    /** Memes produits que le bon a creer : produit actif, stock actif dans l'emplacement de l'operateur. */
    @SuppressWarnings("unchecked")
    private ControleTvaBl.Base baseCommande(String orderId, String blvId, Long htProduits, TUser user, JSONArray fiches)
            throws JSONException {
        Map<String, Integer> duFichier = fileupload.TauxTvaBl.deLaCommande(em, orderId);
        Set<String> vues = new HashSet<>();
        Map<String, Integer> facturees = new HashMap<>();
        Map<String, Integer> livrees = new HashMap<>();
        if (StringUtils.isNotBlank(blvId)) {
            for (Object[] x : (List<Object[]>) em
                    .createNativeQuery("SELECT lg_FAMILLE_ID, SUM(int_QTE_FACTUREE), SUM(int_QTE_LIVREE)"
                            + " FROM t_pharmaml_blv_ligne WHERE lg_BLV_ID = ?1 AND lg_FAMILLE_ID IS NOT NULL"
                            + " GROUP BY lg_FAMILLE_ID")
                    .setParameter(1, blvId).getResultList()) {
                facturees.put((String) x[0], (int) entier(x[1]));
                livrees.put((String) x[0], (int) entier(x[2]));
            }
        }
        ControleTvaBl.Base commandee = new ControleTvaBl.Base();
        ControleTvaBl.Base recue = new ControleTvaBl.Base();
        List<Ligne> lignes = new ArrayList<>();
        for (Object[] l : (List<Object[]>) em.createNativeQuery("SELECT d.lg_FAMILLE_ID, COALESCE(d.int_NUMBER, 0),"
                + " COALESCE(d.int_QTE_REP_GROSSISTE, 0), COALESCE(d.int_PAF_DETAIL, 0), t.int_VALUE, f.str_NAME"
                + " FROM t_order_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                + " LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID WHERE d.lg_ORDER_ID = ?1"
                + " AND f.str_STATUT = 'enable' AND EXISTS (SELECT 1 FROM t_famille_stock s"
                + " WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = ?2 AND s.str_STATUT = 'enable')"
                + " ORDER BY 1, 4 DESC").setParameter(1, orderId)
                .setParameter(2, user == null || user.getLgEMPLACEMENTID() == null ? null
                        : user.getLgEMPLACEMENTID().getLgEMPLACEMENTID())
                .getResultList()) {
            Integer livree = livrees.get((String) l[0]);
            /* demande du 28/12 : le taux du fichier du grossiste prime sur celui de la fiche, qu'il va corriger */
            Integer fichier = duFichier.get((String) l[0]);
            boolean differe = fichier != null && (l[4] == null || entier(l[4]) != fichier);
            if (differe && fiches != null && vues.add((String) l[0])) {
                fiches.put(new JSONObject().put("nom", l[5]).put("avant", l[4] == null ? JSONObject.NULL : entier(l[4]))
                        .put("apres", fichier));
            }
            Ligne ligne = new Ligne(l[0], livree == null ? l[2] : livree, l[3], fichier == null ? l[4] : fichier, 0,
                    l[1]);
            lignes.add(ligne);
            commandee.ajouter((int) entier(l[1]), ligne.prix, ligne.taux);
            recue.ajouter(ligne.quantite, ligne.prix, ligne.taux);
        }
        /* facture connue : les boites livrees, gratuites comprises, ne la remplacent jamais */
        ControleTvaBl.Base facturee = baseFacturee(lignes, facturees);
        return ControleTvaBl.retenue(htProduits, commandee, facturee == null ? recue : facturee);
    }

    private static ControleTvaBl.Base baseBon(Object[] bon, Long ht, ControleTvaBl.Base facturee) {
        return ControleTvaBl.retenue(sansFrais(ht == null ? Long.valueOf(entier(bon[5])) : ht, entier(bon[8])),
                new ControleTvaBl.Base(entier(bon[9]), entier(bon[10]), entier(bon[11])), facturee == null
                        ? new ControleTvaBl.Base(entier(bon[12]), entier(bon[13]), entier(bon[14])) : facturee);
    }

    /** Bases facturees des bons nes d'un BLV, par bon ; un seul BLV par bon, le dernier utilise. */
    @SuppressWarnings("unchecked")
    private Map<String, ControleTvaBl.Base> basesFacturees(String filtre, Object... valeurs) {
        Map<String, String> blvs = new HashMap<>();
        Map<String, Map<String, Integer>> facturees = new HashMap<>();
        for (Object[] x : (List<Object[]>) requete(FACTUREES_SQL, filtre, valeurs).getResultList()) {
            String bon = (String) x[0];
            if (blvs.computeIfAbsent(bon, k -> (String) x[1]).equals(x[1])) {
                facturees.computeIfAbsent(bon, k -> new HashMap<>()).put((String) x[2], (int) entier(x[3]));
            }
        }
        Map<String, ControleTvaBl.Base> bases = new HashMap<>();
        if (facturees.isEmpty()) {
            return bases;
        }
        Map<String, List<Ligne>> lignes = new HashMap<>();
        for (Object[] x : (List<Object[]>) requete(LIGNES_SQL, filtre, valeurs).getResultList()) {
            lignes.computeIfAbsent((String) x[0], k -> new ArrayList<>())
                    .add(new Ligne(x[1], x[2], x[3], x[4], x[5], x[6]));
        }
        lignes.forEach((bon, l) -> bases.put(bon, baseFacturee(l, facturees.get(bon))));
        return bases;
    }

    private Query requete(String sql, String filtre, Object... valeurs) {
        Query q = em.createNativeQuery(sql.replace("{filtre}", filtre));
        for (int i = 0; i < valeurs.length; i++) {
            q.setParameter(i + 1, valeurs[i]);
        }
        return q;
    }

    private static final String CE_BON = "b.lg_BON_LIVRAISON_ID = ?1";

    private Object[] bon(String bonId) {
        List<?> l = requete(BONS_SQL, CE_BON, bonId).getResultList();
        return l.isEmpty() ? null : (Object[]) l.get(0);
    }

    private ControleTvaBl.Base baseBon(Object[] bon, Long ht) {
        String id = (String) bon[0];
        return baseBon(bon, ht, basesFacturees(CE_BON, id).get(id));
    }

    /* ---------------------------------------------------------------- recap */

    /** Bons de l'annee dont la TVA est a verifier, du plus gros ecart au plus petit : memes bons que le recap. */
    public List<JSONObject> bonsAVerifier(int annee, String emplacementId) throws JSONException {
        return bonsAVerifier(LocalDate.of(annee, 1, 1), RecapTvaServiceImpl.finDesBons(annee, LocalDate.now()), false,
                emplacementId);
    }

    /**
     * Bons dont la TVA est a verifier, sur une periode (fin exclue), par date du bon ou par date d'entree.
     */
    @SuppressWarnings("unchecked")
    public List<JSONObject> bonsAVerifier(LocalDate debut, LocalDate fin, boolean parEntree, String emplacementId)
            throws JSONException {
        List<JSONObject> bons = new ArrayList<>();
        String date = parEntree ? "b.dt_CREATED" : "b.dt_DATE_LIVRAISON";
        String filtre = "b.str_STATUT = 'is_Closed' AND " + date + " >= ?1 AND " + date + " < ?2"
                + " AND u.lg_EMPLACEMENT_ID = ?3";
        Object[] valeurs = { java.sql.Date.valueOf(debut), java.sql.Date.valueOf(fin), emplacementId };
        Map<String, ControleTvaBl.Base> facturees = basesFacturees(filtre, valeurs);
        for (Object[] b : (List<Object[]>) requete(BONS_SQL, filtre, valeurs).getResultList()) {
            ControleTvaBl.Base base = baseBon(b, null, facturees.get((String) b[0]));
            long tva = entier(b[6]);
            String anomalie = ControleTvaBl.anomalie(tva, entier(b[5]), base);
            if (anomalie != null) {
                bons.add(new JSONObject().put("id", b[0]).put("grossiste", texte(b[1])).put("numero", texte(b[2]))
                        .put("date", texte(b[3])).put("commande", texte(b[4])).put("ht", entier(b[5])).put("tva", tva)
                        .put("tvaAttendue", base.tva()).put("ecart", tva - base.tva()).put("ttc", entier(b[7]))
                        .put("taxable", base.getTaxable()).put("anomalie", anomalie).put("motif", texte(b[15]))
                        .put("tvaAttendueSaisie", b[18] == null ? "" : entier(b[18])).put("motifDate", texte(b[16]))
                        .put("motifPar", texte(b[17])).put("entreLe", texte(b[19])).put("entrePar", texte(b[20]))
                        .put("entreParId", texte(b[21])));
            }
        }
        bons.sort((x, y) -> {
            int c = Long.compare(Math.abs(y.optLong("ecart")), Math.abs(x.optLong("ecart")));
            return c != 0 ? c : x.optString("id").compareTo(y.optString("id"));
        });
        return bons;
    }

    /**
     * Demande du 28/12, point 6 : l'alerte des tableaux de bord et les taches portent sur les bons entres depuis ce
     * nombre de jours, aujourd'hui compris.
     */
    public static final int JOURS_ALERTE = 30;

    /** Une TVA gardee avec une raison est traitee : elle ne ressort plus dans l'alerte, les taches ni le bouton. */
    public static boolean aTraiter(JSONObject bon) {
        return StringUtils.isBlank(bon.optString("motif"));
    }

    /** Bons a TVA incoherente encore a traiter (identifiants) ; vide si le controle est desactive. */
    public java.util.Set<String> idsATraiter(LocalDate debut, LocalDate fin, boolean parEntree, String emplacementId)
            throws JSONException {
        java.util.Set<String> ids = new java.util.LinkedHashSet<>();
        if (actif()) {
            for (JSONObject b : bonsAVerifier(debut, fin, parEntree, emplacementId)) {
                if (aTraiter(b)) {
                    ids.add(b.optString("id"));
                }
            }
        }
        return ids;
    }

    /** Compteur de l'alerte ; actif = false : controle desactive, l'alerte ne se montre pas. */
    public JSONObject alerte(String emplacementId) throws JSONException {
        LocalDate demain = LocalDate.now().plusDays(1);
        return new JSONObject().put("success", true).put("actif", actif()).put("jours", JOURS_ALERTE).put("nombre",
                idsATraiter(demain.minusDays(JOURS_ALERTE), demain, true, emplacementId).size());
    }

    /**
     * Tache « BL TVA incoherente » faite : la TVA est gardee, avec sa raison, comme a la saisie du bon.
     *
     * @param tvaVue
     *            TVA que l'utilisateur avait sous les yeux ; si le bon a change depuis, rien n'est garde
     */
    public JSONObject garder(String bonId, Long tvaVue, String motif, TUser user) throws JSONException {
        JSONObject refus = new JSONObject().put("success", false);
        em.createNativeQuery(
                "SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = ?1 FOR UPDATE")
                .setParameter(1, bonId).getResultList();
        /* meme perimetre que la liste des taches : bon entre, de l'emplacement de l'utilisateur, controle actif */
        List<?> lus = requete(BONS_SQL, CE_BON + " AND b.str_STATUT = 'is_Closed' AND u.lg_EMPLACEMENT_ID = ?2", bonId,
                user.getLgEMPLACEMENTID().getLgEMPLACEMENTID()).getResultList();
        if (lus.isEmpty() || !actif()) {
            return refus.put("message", "Bon introuvable.");
        }
        Object[] bon = (Object[]) lus.get(0);
        long tva = entier(bon[6]);
        if (tvaVue != null && tvaVue != tva) {
            return refus.put("message", "La TVA du bon a changé entre-temps. Rien n'a été fait.");
        }
        if (bon[15] != null) {
            return refus.put("message", "Cette tâche est déjà faite.");
        }
        Verification v = verifier(baseBon(bon, null), (int) tva, motif, user);
        if (v.conforme) {
            return refus.put("message", "La TVA du bon correspond maintenant à ses produits : rien à faire.");
        }
        if (v.refusee()) {
            return refus.put("message", v.message());
        }
        enregistrer(bonId, v, user);
        return new JSONObject().put("success", true).put("numero", texte(bon[2])).put("tva", tva)
                .put("tvaAttendue", v.attendue).put("motif", v.motif);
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
                "TVA des produits", "Écart", "Montant TTC", "À vérifier", "TVA des produits à la saisie",
                "Raison donnée", "Par", "Le");
        x.addWidths(7000, 5500, 3200, 5500, 3800, 3800, 4200, 4200, 3800, 3800, 8500, 6500, 12000, 6500, 4500);
        for (JSONObject b : bonsAVerifier(annee, emplacementId)) {
            x.addRow(new Object[] { b.optString("grossiste"), b.optString("numero"), b.optString("date"),
                    b.optString("commande"), b.optLong("ht"), b.optLong("taxable"), b.optLong("tva"),
                    b.optLong("tvaAttendue"), b.optLong("ecart"), b.optLong("ttc"), b.optString("anomalie"),
                    b.opt("tvaAttendueSaisie"), b.optString("motif"), b.optString("motifPar"),
                    b.optString("motifDate") });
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
