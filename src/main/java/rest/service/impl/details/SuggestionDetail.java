package rest.service.impl.details;

import dal.TUser;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.details.SuggestionDeconditionnement.Donnees;
import rest.service.impl.details.SuggestionDeconditionnement.Etat;
import rest.service.impl.details.SuggestionDeconditionnement.Resultat;

/**
 * Gestion des details, lot 4 (05/12/2026) : onglet « Suggestion détail ». Lecture seule.
 * <ul>
 * <li>Details actifs dont le seuil est &gt; 0 et qui ont un stock sur l'emplacement de l'utilisateur ; stock de la
 * boite lu sur le meme emplacement, jamais additionne avec un autre (decision du 04/12, Q8).</li>
 * <li>Deux listes : les suggestions (a deconditionner, boites insuffisantes, aucune boite) et les anomalies (lien,
 * contenance ou stock incoherents). Stock detail au-dessus du seuil : rien.</li>
 * <li>Calcul : {@link SuggestionDeconditionnement}.</li>
 * </ul>
 */
@Stateless
@TransactionAttribute(TransactionAttributeType.SUPPORTS)
public class SuggestionDetail {

    public static final String SUGGESTIONS = "suggestions";
    public static final String ANOMALIES = "anomalies";
    public static final int PAGE_MAX = 200;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private static final String SQL = "SELECT d.lg_FAMILLE_ID AS did, d.int_CIP AS dcip, d.str_NAME AS dnom,"
            + " d.int_SEUILDETAIL AS seuil, b.lg_FAMILLE_ID AS bid, b.int_CIP AS bcip, b.str_NAME AS bnom,"
            + " b.str_STATUT AS bstatut, b.int_NUMBERDETAIL AS contenance,"
            + " (SELECT SUM(s.int_NUMBER_AVAILABLE) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = :e) AS sd,"
            + " (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = :e) AS nsd,"
            + " (SELECT SUM(s.int_NUMBER_AVAILABLE) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = b.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = :e) AS sb,"
            + " (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = b.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = :e) AS nsb"
            + " FROM t_famille d LEFT JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID"
            + " WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable' AND COALESCE(d.int_SEUILDETAIL, 0) > 0"
            + " AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = :e)";
    private static final String RECHERCHE = " AND (d.int_CIP LIKE :r OR d.str_NAME LIKE :r OR b.int_CIP LIKE :r OR b.str_NAME LIKE :r)";

    /** Une ligne lue et calculee. */
    public static final class Ligne {
        public String detailId, cipDetail, nomDetail, boiteId, cipBoite, nomBoite;
        public Integer seuil, contenance, stockDetail, stockBoite;
        public Resultat r;

        JSONObject json() {
            return new JSONObject().put("detailId", detailId).put("cipDetail", cipDetail).put("nomDetail", nomDetail)
                    .put("boiteId", boiteId == null ? "" : boiteId).put("cipBoite", cipBoite == null ? "" : cipBoite)
                    .put("nomBoite", nomBoite == null ? "" : nomBoite).put("seuil", nul(seuil))
                    .put("contenance", nul(contenance)).put("stockDetail", nul(stockDetail))
                    .put("stockBoite", nul(stockBoite)).put("etat", r.etat.name()).put("alerte", r.alerte)
                    .put("besoin", nul(r.besoin)).put("necessaires", nul(r.necessaires))
                    .put("proposees", nul(r.proposees)).put("unites", nul(r.unites))
                    .put("stockApres", nul(r.stockApres));
        }
    }

    private static Object nul(Integer v) {
        return v == null ? JSONObject.NULL : v;
    }

    private static Integer entier(Object o) {
        return o == null ? null : ((Number) o).intValue();
    }

    private static String texte(Object o) {
        return o == null ? null : o.toString();
    }

    /** Toutes les lignes candidates de l'emplacement, calculees. */
    public List<Ligne> lignes(String emplacement, String rech) {
        boolean avecRecherche = rech != null && !rech.trim().isEmpty();
        Query q = em.createNativeQuery(SQL + (avecRecherche ? RECHERCHE : "")).setParameter("e", emplacement);
        if (avecRecherche) {
            q.setParameter("r", "%" + rech.trim() + "%");
        }
        List<Ligne> l = new ArrayList<>();
        for (Object o : q.getResultList()) {
            Object[] c = (Object[]) o;
            Ligne x = new Ligne();
            x.detailId = texte(c[0]);
            x.cipDetail = texte(c[1]);
            x.nomDetail = texte(c[2]);
            x.seuil = entier(c[3]);
            x.boiteId = texte(c[4]);
            x.cipBoite = texte(c[5]);
            x.nomBoite = texte(c[6]);
            x.contenance = entier(c[8]);
            x.stockDetail = entier(c[9]);
            x.stockBoite = entier(c[11]);
            x.r = SuggestionDeconditionnement.calculer(new Donnees(x.boiteId != null, "enable".equals(texte(c[7])),
                    x.seuil, x.contenance, x.stockDetail, entier(c[10]), x.stockBoite, entier(c[12])));
            l.add(x);
        }
        return l;
    }

    /** Page de l'onglet : {success, filtre, total, nbSuggestions, nbAnomalies, data}. */
    public JSONObject page(TUser user, String filtre, String rech, int start, int limit) {
        String emplacement = user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
        String emplacementNom = user.getLgEMPLACEMENTID().getStrNAME();
        String f = ANOMALIES.equals(filtre) ? ANOMALIES : SUGGESTIONS;
        List<Ligne> toutes = lignes(emplacement, rech);
        List<Ligne> retenues = new ArrayList<>();
        int nbSuggestions = 0, nbAnomalies = 0;
        for (Ligne x : toutes) {
            if (x.r.etat == Etat.ANOMALIE) {
                nbAnomalies++;
                if (ANOMALIES.equals(f)) {
                    retenues.add(x);
                }
            } else if (x.r.etat != Etat.SANS_SUGGESTION) {
                nbSuggestions++;
                if (SUGGESTIONS.equals(f)) {
                    retenues.add(x);
                }
            }
        }
        /* a deconditionner d'abord, puis boites insuffisantes, puis aucune boite ; ensuite par designation */
        retenues.sort(Comparator.<Ligne> comparingInt(x -> x.r.etat.ordinal())
                .thenComparing(x -> x.nomDetail == null ? "" : x.nomDetail).thenComparing(x -> x.detailId));
        int debut = Math.max(0, start), taille = limit <= 0 ? 25 : Math.min(limit, PAGE_MAX);
        JSONArray data = new JSONArray();
        for (int i = debut; i < Math.min(retenues.size(), debut + taille); i++) {
            data.put(retenues.get(i).json());
        }
        return new JSONObject().put("success", true).put("filtre", f).put("emplacement", emplacement)
                .put("emplacementNom", emplacementNom == null ? emplacement : emplacementNom)
                .put("total", retenues.size()).put("nbSuggestions", nbSuggestions).put("nbAnomalies", nbAnomalies)
                .put("data", data);
    }
}
