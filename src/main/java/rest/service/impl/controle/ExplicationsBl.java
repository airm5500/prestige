package rest.service.impl.controle;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.persistence.EntityManager;
import org.json.JSONObject;
import rest.service.impl.ExplicationEcart;

/**
 * Demande mobile 89 : explications des ecarts de pointage d'un BL. Une seule lecture pour l'application mobile, la
 * fenetre « Details » de l'etat de controle des achats et son edition : les trois montrent la meme chose.
 */
public final class ExplicationsBl {

    private ExplicationsBl() {
    }

    /** Explication d'une ligne, avec le produit confondu et l'auteur en clair. */
    public static final class Explication {
        final String detailId, motif, detailConfondu, commentaire, auteur, le, leFr, cipConfondu, produitConfondu;

        Explication(Object[] r) {
            detailId = t(r[0]);
            motif = t(r[1]);
            detailConfondu = r[2] == null ? null : t(r[2]);
            commentaire = t(r[3]);
            auteur = t(r[4]).trim();
            le = t(r[5]);
            leFr = t(r[6]);
            cipConfondu = t(r[7]);
            produitConfondu = t(r[8]);
        }

        /** Forme du contrat mobile. */
        public JSONObject mobile() {
            return new JSONObject().put("detailId", detailId).put("motif", motif)
                    .put("detailConfonduId", detailConfondu == null ? JSONObject.NULL : detailConfondu)
                    .put("commentaire", commentaire).put("auteur", auteur).put("le", le);
        }

        /** Forme de l'ecran web et de l'edition. */
        public JSONObject ecran() {
            return new JSONObject().put("motif", ExplicationEcart.libelle(motif))
                    .put("confondu", (cipConfondu + " " + produitConfondu).trim()).put("commentaire", commentaire)
                    .put("par", auteur).put("le", leFr);
        }
    }

    /* chaque colonne a son nom : Hibernate refuse deux colonnes homonymes dans une requete native */
    private static final String SQL = "SELECT x.lg_BON_LIVRAISON_DETAIL AS ligne, x.motif AS motif,"
            + " c.lg_BON_LIVRAISON_DETAIL AS confondue," + " COALESCE(x.commentaire, '') AS commentaire,"
            + " COALESCE(NULLIF(TRIM(CONCAT(COALESCE(u.str_FIRST_NAME, ''), ' ', COALESCE(u.str_LAST_NAME, ''))), ''),"
            + "  u.str_LOGIN, '') AS auteur, DATE_FORMAT(x.updated_at, '%Y-%m-%dT%H:%i:%s') AS le,"
            + " DATE_FORMAT(x.updated_at, '%d/%m/%Y %H:%i') AS le_fr, COALESCE(f.int_CIP, '') AS cip,"
            + " COALESCE(f.str_NAME, '') AS produit" + " FROM t_reception_explication x"
            + " JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = x.lg_BON_LIVRAISON_DETAIL"
            + " LEFT JOIN t_bon_livraison_detail c ON c.lg_BON_LIVRAISON_DETAIL = x.detail_confondu"
            + "  AND c.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID"
            + " LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = c.lg_FAMILLE_ID"
            + " LEFT JOIN t_user u ON u.lg_USER_ID = x.lg_USER_ID"
            + " WHERE x.lg_BON_LIVRAISON_ID = ?1 ORDER BY x.lg_BON_LIVRAISON_DETAIL";

    /** Identifiant de la ligne de BL → explication, dans l'ordre des lignes. */
    @SuppressWarnings("unchecked")
    public static Map<String, Explication> parLigne(EntityManager em, String blId) {
        Map<String, Explication> m = new LinkedHashMap<>();
        for (Object[] r : (List<Object[]>) em.createNativeQuery(SQL).setParameter(1, blId).getResultList()) {
            Explication e = new Explication(r);
            m.put(e.detailId, e);
        }
        return m;
    }

    private static String t(Object o) {
        return o == null ? "" : String.valueOf(o);
    }
}
