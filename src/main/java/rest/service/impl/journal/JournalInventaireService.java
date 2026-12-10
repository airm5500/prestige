package rest.service.impl.journal;

import dal.enumeration.TypeLog;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Asynchronous;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;

/**
 * Plan du 08/12, point 1 : une cloture d'inventaire apparait dans l'historique de chaque fiche inventoriee.
 * <p>
 * Rien n'est ecrit pendant la cloture : elle reste une seule transaction ensembliste (retour du 13/09). Une fois la
 * cloture validee, ce service ecrit, a part et en differe, une ligne de journal ({@link TypeLog#IVENTAIRE}) par ligne
 * retenue de l'inventaire (rayon ou reserve) : stock theorique → stock compte, ecart, numero et nom de l'inventaire
 * ({@link JournalInventaire}). Les inventaires clotures avant ce changement ne sont pas repris (decision du 08/12).
 * </p>
 * <p>
 * Une seule ecriture par inventaire : les lignes portent l'inventaire dans str_MODULE_CONCERN, et un inventaire deja
 * journalise n'est pas repris. Le texte journalise ne contient que des quantites et des noms d'inventaire.
 * </p>
 */
@Stateless
public class JournalInventaireService {

    private static final Logger LOG = Logger.getLogger(JournalInventaireService.class.getName());
    private static final int PAQUET = 200;
    static final String TABLE = "dal.TInventaire";

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Apres la cloture validee : ecriture differee, dans sa propre transaction ; un echec ne touche pas la cloture. */
    @Asynchronous
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public void journaliserApresCloture(String inventaireId, String userId, String login) {
        try {
            int n = ecrire(inventaireId, userId, login);
            LOG.log(Level.INFO, "Historique des fiches : inventaire {0}, {1} ligne(s) ecrite(s)",
                    new Object[] { inventaireId, String.valueOf(n) });
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "Historique des fiches : inventaire " + inventaireId + " non journalise", e);
        }
    }

    @SuppressWarnings("unchecked")
    int ecrire(String inventaireId, String userId, String login) {
        List<Object[]> l = em.createNativeQuery("SELECT i.lg_FAMILLE_ID, IFNULL(i.int_NUMBER_INIT, 0),"
                + " IFNULL(i.int_NUMBER, 0), inv.str_NAME, inv.str_TYPE FROM t_inventaire_famille i"
                + " JOIN t_inventaire inv ON inv.lg_INVENTAIRE_ID = i.lg_INVENTAIRE_ID"
                + " WHERE i.lg_INVENTAIRE_ID = ?1 AND i.bool_INVENTAIRE = 1 AND inv.str_STATUT = 'is_Closed'"
                + " AND NOT EXISTS (SELECT 1 FROM t_event_log e WHERE e.str_MODULE_CONCERN = ?1 AND e.typeLog = ?2"
                + " AND e.str_TABLE_CONCERN = ?3) ORDER BY i.lg_INVENTAIRE_FAMILLE_ID").setParameter(1, inventaireId)
                .setParameter(2, TypeLog.IVENTAIRE.ordinal()).setParameter(3, TABLE).getResultList();
        List<Object[]> lignes = new ArrayList<>();
        for (Object[] r : l) {
            int theorique = ((Number) r[1]).intValue();
            int compte = ((Number) r[2]).intValue();
            boolean reserve = "reserve".equals(r[4]);
            lignes.add(new Object[] { UUID.randomUUID().toString(), String.valueOf(r[0]),
                    JournalInventaire.description(inventaireId, (String) r[3], reserve, theorique, compte),
                    JournalInventaire.detail(reserve, theorique, compte) });
        }
        int n = 0;
        for (int i = 0; i < lignes.size(); i += PAQUET) {
            List<Object[]> paquet = lignes.subList(i, Math.min(lignes.size(), i + PAQUET));
            StringBuilder sql = new StringBuilder("INSERT INTO t_event_log (lg_EVENT_LOG_ID, lg_USER_ID, dt_CREATED,"
                    + " dt_UPDATED, str_CREATED_BY, str_STATUT, str_TABLE_CONCERN, str_MODULE_CONCERN, typeLog,"
                    + " str_TYPE_LOG, str_DESCRIPTION, str_DETAIL) VALUES ");
            for (int k = 0; k < paquet.size(); k++) {
                int b = k * 4;
                sql.append(k == 0 ? "" : ", ").append("(?").append(b + 1)
                        .append(", ?u, NOW(), NOW(), ?l, 'enable', ?t, ?m, ?y, ?").append(b + 2).append(", ?")
                        .append(b + 3).append(", ?").append(b + 4).append(")");
            }
            Query q = em.createNativeQuery(sql.toString().replace("?u", "?" + (paquet.size() * 4 + 1))
                    .replace("?l", "?" + (paquet.size() * 4 + 2)).replace("?t", "?" + (paquet.size() * 4 + 3))
                    .replace("?m", "?" + (paquet.size() * 4 + 4)).replace("?y", "?" + (paquet.size() * 4 + 5)));
            for (int k = 0; k < paquet.size(); k++) {
                Object[] x = paquet.get(k);
                for (int c = 0; c < 4; c++) {
                    q.setParameter(k * 4 + c + 1, x[c]);
                }
            }
            q.setParameter(paquet.size() * 4 + 1, userId);
            q.setParameter(paquet.size() * 4 + 2, StringUtils.defaultString(login));
            q.setParameter(paquet.size() * 4 + 3, TABLE);
            q.setParameter(paquet.size() * 4 + 4, inventaireId);
            q.setParameter(paquet.size() * 4 + 5, TypeLog.IVENTAIRE.ordinal());
            n += q.executeUpdate();
        }
        return n;
    }
}
