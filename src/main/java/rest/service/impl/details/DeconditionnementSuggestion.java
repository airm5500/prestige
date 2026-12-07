package rest.service.impl.details;

import dal.TUser;
import java.util.List;
import java.util.regex.Pattern;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.json.JSONObject;
import rest.service.DeconditionService;
import rest.service.impl.details.SuggestionDeconditionnement.Etat;
import rest.service.impl.details.SuggestionDeconditionnement.Resultat;
import rest.service.v2.dto.DeconditionnementParamsDTO;

/**
 * Gestion des details, lot 5 (05/12/2026) : deconditionnement d'une ligne de l'onglet « Suggestion détail » (un bouton
 * par ligne, Q4). Aucun droit propre (Q7) : etre connecte suffit, comme pour la fiche article.
 * <p>
 * Dans une seule transaction : stocks de la boite puis du detail verrouilles (SELECT ... FOR UPDATE) sur l'emplacement
 * de l'utilisateur, suggestion recalculee sur ces stocks, refus en clair si la ligne a change depuis l'affichage
 * (stock, proposition, anomalie), puis le traitement commun {@code DeconditionService.deconditionner} (memes
 * mouvements, meme valorisation que la fiche article), avec la cle d'idempotence de l'ecran.
 */
@Stateless
public class DeconditionnementSuggestion {

    private static final Pattern CLE = Pattern.compile("[A-Za-z0-9_-]{8,64}");

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private DeconditionService deconditionService;

    @TransactionAttribute(TransactionAttributeType.REQUIRED)
    public JSONObject deconditionner(TUser user, String cle, String detailId, Integer boites, Integer stockBoiteVu,
            Integer stockDetailVu) throws Exception {
        if (cle == null || !CLE.matcher(cle).matches()) {
            throw new DeconditionnementRefuse("Clé d'opération invalide.");
        }
        JSONObject deja = deconditionService.operation(cle, user, detailId);
        if (deja != null) {
            return deja.put("rejoue", true);
        }
        if (detailId == null || boites == null || stockBoiteVu == null || stockDetailVu == null) {
            throw new DeconditionnementRefuse("Requête incomplète : détail, boîtes et stocks affichés sont attendus.");
        }
        String e = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        List<?> l = em.createNativeQuery("SELECT d.str_STATUT AS dstatut, d.bool_DECONDITIONNE AS estdetail,"
                + " d.int_SEUILDETAIL AS seuil, b.lg_FAMILLE_ID AS bid, b.str_STATUT AS bstatut,"
                + " b.int_NUMBERDETAIL AS contenance FROM t_famille d"
                + " LEFT JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID WHERE d.lg_FAMILLE_ID = ?1")
                .setParameter(1, detailId).getResultList();
        if (l.isEmpty()) {
            throw new DeconditionnementRefuse("Produit détail introuvable.");
        }
        Object[] f = (Object[]) l.get(0);
        if (!vrai(f[1])) {
            throw new DeconditionnementRefuse("Ce produit n'est pas un détail : rien à déconditionner.");
        }
        if (!"enable".equals(f[0])) {
            throw new DeconditionnementRefuse("Détail désactivé : rien n'a été déconditionné.");
        }
        String boiteId = (String) f[3];
        /* verrous : boite d'abord, puis detail (meme ordre que DeconditionServiceImpl) */
        int[] sb = boiteId == null ? new int[] { 0, 0 } : stockVerrouille(boiteId, e);
        int[] sd = stockVerrouille(detailId, e);
        Resultat r = SuggestionDeconditionnement
                .calculer(new SuggestionDeconditionnement.Donnees(boiteId != null, "enable".equals(f[4]), entier(f[2]),
                        entier(f[5]), sd[1] == 0 ? null : sd[0], sd[1], sb[1] == 0 ? null : sb[0], sb[1]));
        if (r.etat == Etat.ANOMALIE) {
            throw new DeconditionnementRefuse(r.alerte + " Rien n'a été déconditionné.");
        }
        if (sb[1] == 1 && sd[1] == 1 && (sb[0] != stockBoiteVu || sd[0] != stockDetailVu)) {
            throw new DeconditionnementRefuse("Stock modifié depuis l'affichage (boîte " + stockBoiteVu + " → " + sb[0]
                    + ", détail " + stockDetailVu + " → " + sd[0]
                    + ") : rien n'a été déconditionné, la liste est recalculée.");
        }
        if (r.etat == Etat.SANS_SUGGESTION) {
            throw new DeconditionnementRefuse("Plus de suggestion pour ce détail : "
                    + (SuggestionDeconditionnement.seuil(entier(f[2])) <= 0 ? "seuil 0."
                            : "stock " + sd[0] + " au-dessus du seuil " + entier(f[2]) + ".")
                    + " Rien n'a été déconditionné.");
        }
        if (r.etat == Etat.AUCUNE_BOITE) {
            throw new DeconditionnementRefuse(r.alerte);
        }
        if (!boites.equals(r.proposees)) {
            throw new DeconditionnementRefuse("Nombre de boîtes différent de la proposition (" + boites + " au lieu de "
                    + r.proposees + ") : rien n'a été déconditionné, la liste est recalculée.");
        }
        DeconditionnementParamsDTO p = new DeconditionnementParamsDTO();
        p.setProduitId(detailId);
        p.setQuantity(boites);
        p.setCle(cle);
        p.setSource("suggestion");
        return deconditionService.deconditionner(p, user);
    }

    /** {stock, nombre de lignes} du produit sur l'emplacement, lignes verrouillees. */
    private int[] stockVerrouille(String produitId, String e) {
        List<?> l = em.createNativeQuery("SELECT s.int_NUMBER_AVAILABLE FROM t_famille_stock s"
                + " WHERE s.lg_FAMILLE_ID = ?1 AND s.lg_EMPLACEMENT_ID = ?2 ORDER BY s.lg_FAMILLE_STOCK_ID FOR UPDATE")
                .setParameter(1, produitId).setParameter(2, e).getResultList();
        int somme = 0;
        for (Object o : l) {
            somme += o == null ? 0 : ((Number) o).intValue();
        }
        return new int[] { somme, l.size() };
    }

    private static boolean vrai(Object o) {
        if (o instanceof Boolean) {
            return (Boolean) o;
        }
        return o instanceof Number && ((Number) o).intValue() == 1;
    }

    private static Integer entier(Object o) {
        return o == null ? null : ((Number) o).intValue();
    }
}
