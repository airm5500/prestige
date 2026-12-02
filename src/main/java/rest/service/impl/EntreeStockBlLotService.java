package rest.service.impl;

import dal.TUser;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.CommandeService;

/**
 * Demande du 02/12 : « Ajoute des boutons de coche pour sélectionner des BL ou tout sélectionner pour les faire entrer
 * en une fois », avec le droit {@link #PRIVILEGE} (de type SYSTEME, comme l'import de BL en masse : accorde par defaut
 * au seul super administrateur).
 * <p>
 * Chaque BL coche passe par l'entree en stock d'un BL ({@link CommandeService#cloturerBonLivraison}, memes controles,
 * memes traces), dans sa propre transaction : un BL refuse ou en erreur n'empeche pas les suivants, et ce qui est entre
 * le reste. Un BL deja entre (ou en cours d'entree par une autre demande) est ignore : un double clic, ou deux postes
 * qui envoient le meme BL, ne l'entrent qu'une fois.
 */
@Stateless
@TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
public class EntreeStockBlLotService {

    private static final Logger LOG = Logger.getLogger(EntreeStockBlLotService.class.getName());
    public static final String PRIVILEGE = "P_ENTREE_STOCK_BL_LOT";
    public static final String LIBELLE_DROIT = "Entrée en stock de BL en lot";
    /** BL dont l'entree est en cours sur ce serveur (toutes demandes confondues). */
    private static final Set<String> EN_COURS = ConcurrentHashMap.newKeySet();

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private CommandeService commandeService;

    public JSONObject entrer(JSONArray ids, TUser user) {
        List<String> demandes = EntreeStockEnLot.demandes(ids, EntreeStockEnLot.PLAFOND);
        EntreeStockEnLot.Bilan bilan = new EntreeStockEnLot.Bilan();
        for (String id : demandes) {
            bilan.ajouter(entrerUn(id));
        }
        JSONObject json = bilan.json();
        LOG.log(Level.INFO, "entree en stock de BL en lot : {0} entre(s), {1} ignore(s), {2} en echec, par {3}",
                new Object[] { json.getInt("entres"), json.getInt("ignores"), json.getInt("echecs"),
                        user == null ? "?" : user.getStrLOGIN() });
        return json;
    }

    private JSONObject entrerUn(String id) {
        JSONObject r = new JSONObject().put("blId", id);
        if (!EN_COURS.add(id)) {
            return r.put("resultat", EntreeStockEnLot.IGNORE).put("raison", "Entrée déjà en cours");
        }
        try {
            @SuppressWarnings("unchecked")
            List<Object[]> l = em
                    .createNativeQuery(
                            "SELECT str_REF_LIVRAISON, str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = ?1")
                    .setParameter(1, id).getResultList();
            String statut = l.isEmpty() ? null : (String) l.get(0)[1];
            if (!l.isEmpty()) {
                r.put("reference", l.get(0)[0]);
            }
            String raison = EntreeStockEnLot.raisonIgnore(statut);
            if (raison != null) {
                return r.put("resultat", EntreeStockEnLot.IGNORE).put("raison", raison);
            }
            /*
             * comme « ENTREE EN STOCK » du detail du bon, sans fenetre : les messages d'avoir partent par le canal par
             * defaut (ce que fait la fenetre des avoirs a sa fermeture)
             */
            JSONObject res = commandeService.cloturerBonLivraison(id, false, false, false);
            if (res.optBoolean("success")) {
                return r.put("resultat", EntreeStockEnLot.ENTRE);
            }
            return r.put("resultat", EntreeStockEnLot.ECHEC).put("raison",
                    res.optString("msg", "Entrée en stock refusée"));
        } catch (RuntimeException ex) {
            LOG.log(Level.WARNING, "entree en stock de BL en lot : echec pour le bon " + id, ex);
            return r.put("resultat", EntreeStockEnLot.ECHEC).put("raison",
                    "Erreur à l'entrée en stock (" + ex.getClass().getSimpleName() + ")");
        } finally {
            EN_COURS.remove(id);
        }
    }
}
