package rest.service.impl;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;

/**
 * Plan du 29/11, point 1 : la version de chaque mois passe dont une vente a change, lue dans le journal ecrit par les
 * declencheurs de la migration V7.6.48 (le plus grand identifiant qui cite le mois ; « * » pour ce qui touche tous les
 * mois). Lecteurs : la balance vente / caisse (BalanceVenteRessource) et le CA par emplacement (CaZoneGeoServiceImpl).
 * Sans journal (migration non passee, lecture en echec) : null, et rien n'est repris.
 */
@Stateless
public class VersionsMoisService {

    private static final Logger LOG = Logger.getLogger(VersionsMoisService.class.getName());

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Transaction a part : une lecture en echec ne doit pas faire echouer le calcul de l'ecran. */
    @TransactionAttribute(TransactionAttributeType.REQUIRES_NEW)
    public Map<String, Long> versions() {
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> r = em.createNativeQuery("SELECT mois, MAX(id) FROM t_journal_mois_modifie GROUP BY mois")
                    .getResultList();
            Map<String, Long> v = new HashMap<>();
            for (Object[] l : r) {
                v.put(String.valueOf(l[0]).trim(), ((Number) l[1]).longValue());
            }
            return v;
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "journal des mois modifies illisible, aucun mois repris : {0}", e.getMessage());
            return null;
        }
    }
}
