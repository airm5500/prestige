package rest.service.impl;

import java.util.Date;
import java.util.List;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;

/**
 * Ecriture de la classe ABC sur t_famille, PAR PAQUET, chaque paquet dans sa PROPRE transaction (REQUIRES_NEW). Permet
 * a la reclassification automatique de liberer les verrous au fur et a mesure (pas une seule transaction geante).
 * <p>
 * Plan du 08/12, point 6 : avant d'ecrire la classe, chaque produit qui CHANGE de classe recoit une ligne dans
 * t_famille_classe_abc_histo (classe avant, classe apres, date, origine, utilisateur), dans la meme transaction que la
 * classe : l'une ne va pas sans l'autre. Un produit classe pour la premiere fois recoit une ligne sans classe avant
 * (aucune fleche : c'est un depart, mais on sait depuis quand il a sa classe).
 */
@Stateless
public class AbcReclassWriter {

    public static final String ORIGINE_AUTO = "AUTO";
    public static final String ORIGINE_APPLIQUER = "APPLIQUER";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Reclassement automatique : un paquet, sa propre transaction. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public int applyChunk(String classeId, List<String> ids, Date now) {
        return ecrire(classeId, ids, now, ORIGINE_AUTO, null);
    }

    /** « Appliquer aux fiches » : un paquet dans la transaction de l'appelant (comportement inchange). */
    @TransactionAttribute(TransactionAttributeType.REQUIRED)
    public int applyChunkCourant(String classeId, List<String> ids, Date now, String userId) {
        return ecrire(classeId, ids, now, ORIGINE_APPLIQUER, userId);
    }

    private int ecrire(String classeId, List<String> ids, Date now, String origine, String userId) {
        if (ids == null || ids.isEmpty()) {
            return 0;
        }
        int n = ids.size();
        Query histo = em.createNativeQuery("INSERT INTO t_famille_classe_abc_histo (lg_FAMILLE_ID, str_CLASSE_AVANT,"
                + " str_CLASSE_APRES, dt_CHANGEMENT, str_ORIGINE, lg_USER_ID)"
                + " SELECT f.lg_FAMILLE_ID, COALESCE(c.str_CODE, ''), nv.str_CODE, ?" + (n + 1) + ", ?" + (n + 2)
                + ", ?" + (n + 3)
                + " FROM t_famille f LEFT JOIN t_classe_abc c ON c.lg_CLASSE_ABC_ID = f.lg_CLASSE_ABC_ID"
                + " JOIN t_classe_abc nv ON nv.lg_CLASSE_ABC_ID = ?" + (n + 4) + " WHERE f.lg_FAMILLE_ID IN ("
                + numerotes(n) + ") AND (f.lg_CLASSE_ABC_ID IS NULL OR f.lg_CLASSE_ABC_ID <> ?" + (n + 4) + ")");
        for (int i = 0; i < n; i++) {
            histo.setParameter(i + 1, ids.get(i));
        }
        histo.setParameter(n + 1, now);
        histo.setParameter(n + 2, origine);
        histo.setParameter(n + 3, userId);
        histo.setParameter(n + 4, classeId);
        histo.executeUpdate();
        return em.createQuery(
                "UPDATE TFamille f SET f.lgCLASSEABCID = :cid, f.dtUPDATEDCLASSEABC = :now WHERE f.lgFAMILLEID IN :ids")
                .setParameter("cid", classeId).setParameter("now", now).setParameter("ids", ids).executeUpdate();
    }

    private static String numerotes(int n) {
        StringBuilder b = new StringBuilder();
        for (int i = 1; i <= n; i++) {
            b.append(i == 1 ? "?" : ",?").append(i);
        }
        return b.toString();
    }

    /** Date d'ecriture a la seconde : la ligne d'historique et la fiche portent exactement la meme date. */
    public static Date maintenant() {
        long t = System.currentTimeMillis();
        return new Date(t - t % 1000);
    }
}
