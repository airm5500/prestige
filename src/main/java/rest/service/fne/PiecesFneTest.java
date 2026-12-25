package rest.service.fne;

import java.text.SimpleDateFormat;
import java.util.Collection;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.persistence.EntityManager;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;

/**
 * Pieces certifiees sur le compte FNE de TEST (table fne_piece_test), a part des pieces reelles. L'EntityManager est
 * celui de l'appelant : service, liste des factures ou edition.
 */
public final class PiecesFneTest {

    private static final Logger LOG = Logger.getLogger(PiecesFneTest.class.getName());

    private PiecesFneTest() {
    }

    /** Derniere certification de test d'une facture, et son avoir s'il existe. */
    public static final class Etat {
        public String fneId;
        public String reference;
        public String url;
        public Date date;
        public String reponse;
        public String avoirReference;
        public String avoirUrl;
        public Date avoirDate;

        /** Certifiee en test, sans avoir de test : ni recertifiable en test, ni a ignorer. */
        public boolean enCours() {
            return avoirDate == null;
        }
    }

    static void enregistrer(EntityManager em, String factureId, String type, String fneId, String origineId,
            String reference, String url, String reponse) {
        em.createNativeQuery("INSERT INTO fne_piece_test (facture_id, type, fne_id, origine_id, reference, url, "
                + "reponse, dt) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").setParameter(1, factureId)
                .setParameter(2, type).setParameter(3, fneId).setParameter(4, origineId).setParameter(5, reference)
                .setParameter(6, url).setParameter(7, reponse).setParameter(8, new Date()).executeUpdate();
    }

    static Etat etat(EntityManager em, String factureId) {
        return lire(em, java.util.Collections.singletonList(factureId), true).get(factureId);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Etat> lire(EntityManager em, Collection<String> factures, boolean complet) {
        Map<String, Etat> res = new HashMap<>();
        if (factures == null || factures.isEmpty()) {
            return res;
        }
        StringBuilder in = new StringBuilder();
        for (int i = 1; i <= factures.size(); i++) {
            in.append(i == 1 ? "?" : ",?").append(i);
        }
        // alias obligatoires : Hibernate refuse deux colonnes de meme nom dans une requete native
        Query q = em.createNativeQuery(
                "SELECT v.facture_id AS v_facture, v.fne_id AS v_id, v.reference AS v_ref, v.url AS v_url, v.dt AS v_dt, "
                        + (complet ? "v.reponse" : "NULL") + " AS v_reponse, "
                        + "a.reference AS a_ref, a.url AS a_url, a.dt AS a_dt FROM fne_piece_test v LEFT JOIN fne_piece_test a ON a.type = 'AVOIR' "
                        + "AND a.origine_id = v.fne_id AND a.facture_id = v.facture_id WHERE v.type = 'SALE' "
                        + "AND v.facture_id IN (" + in + ") ORDER BY v.num");
        int i = 1;
        for (String f : factures) {
            q.setParameter(i++, f);
        }
        // la derniere certification l'emporte
        for (Object[] l : (List<Object[]>) q.getResultList()) {
            Etat e = new Etat();
            e.fneId = (String) l[1];
            e.reference = (String) l[2];
            e.url = (String) l[3];
            e.date = (Date) l[4];
            e.reponse = l[5] == null ? null : l[5].toString();
            e.avoirReference = (String) l[6];
            e.avoirUrl = (String) l[7];
            e.avoirDate = (Date) l[8];
            res.put((String) l[0], e);
        }
        return res;
    }

    /** Pour les listes : jamais d'exception, l'affichage des factures ne depend pas des pieces de test. */
    public static Map<String, Etat> pourAffichage(EntityManager em, Collection<String> factures) {
        try {
            return lire(em, factures, false);
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "pieces FNE de test indisponibles", e);
            return new HashMap<>();
        }
    }

    /** Champs fneTest... d'une ligne de liste (vides sans piece de test). */
    public static void completer(JSONObject json, Etat e) {
        SimpleDateFormat f = new SimpleDateFormat("dd/MM/yyyy HH:mm:ss");
        json.put("fneTestReference", e == null ? "" : StringUtils.defaultString(e.reference))
                .put("fneTestUrl", e == null ? "" : StringUtils.defaultString(e.url))
                .put("fneTestDate", e == null ? "" : f.format(e.date))
                .put("fneTestAvoirReference", e == null ? "" : StringUtils.defaultString(e.avoirReference))
                .put("fneTestAvoirUrl", e == null ? "" : StringUtils.defaultString(e.avoirUrl))
                .put("fneTestAvoirDate", e == null || e.avoirDate == null ? "" : f.format(e.avoirDate));
    }

    /**
     * Mention a porter sur l'edition d'une facture : vide en mode Production (facture ordinaire, a certifier) et sans
     * piece de test ; sinon « TEST - SANS VALEUR FISCALE » avec la reference de test.
     */
    public static String mention(EntityManager em, String factureId) {
        try {
            List<?> mode = em.createNativeQuery("SELECT mode FROM fne_mode WHERE id = 1").getResultList();
            if (mode.isEmpty() || !ModeFne.TEST.name().equals(String.valueOf(mode.get(0)))) {
                return "";
            }
            return texteMention(etat(em, factureId));
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "mention FNE de test indisponible", e);
            return "";
        }
    }

    static String texteMention(Etat e) {
        if (e == null) {
            return "";
        }
        return "*** TEST FNE - SANS VALEUR FISCALE (" + StringUtils.defaultString(e.reference)
                + (e.avoirDate == null ? "" : ", avoir " + StringUtils.defaultString(e.avoirReference)) + ") ***";
    }
}
