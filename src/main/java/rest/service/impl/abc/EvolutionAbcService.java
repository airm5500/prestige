package rest.service.impl.abc;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.json.JSONObject;

/**
 * Plan du 08/12, point 6 : evolution de la classe ABC de plusieurs produits en une requete (une page de suggestion, de
 * commande ou de l'ecran ABC, ou une fiche). Lecture seule.
 */
@Stateless
public class EvolutionAbcService {

    private static final Logger LOG = Logger.getLogger(EvolutionAbcService.class.getName());
    /** Au-dela, les identifiants en trop sont ignores (une page n'en porte jamais autant). */
    public static final int MAXI = 1000;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    public JSONObject lire(List<String> ids) {
        JSONObject resultat = new JSONObject();
        Set<String> uniques = new LinkedHashSet<>();
        if (ids != null) {
            for (String id : ids) {
                if (id != null && !id.trim().isEmpty() && uniques.size() < MAXI) {
                    uniques.add(id.trim());
                }
            }
        }
        if (uniques.isEmpty()) {
            return resultat;
        }
        List<String> l = new ArrayList<>(uniques);
        Date debut = debutSuivi();
        Date aujourdhui = new Date();
        StringBuilder marques = new StringBuilder();
        for (int i = 1; i <= l.size(); i++) {
            marques.append(i == 1 ? "?" : ",?").append(i);
        }
        Query q = em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.lg_CLASSE_ABC_ID, f.dt_UPDATED_CLASSE_ABC,"
                + " h.str_CLASSE_AVANT, h.str_CLASSE_APRES, h.dt_CHANGEMENT, h.str_ORIGINE FROM t_famille f"
                + " LEFT JOIN t_famille_classe_abc_histo h ON h.id = (SELECT h2.id FROM t_famille_classe_abc_histo h2"
                + " WHERE h2.lg_FAMILLE_ID = f.lg_FAMILLE_ID ORDER BY h2.dt_CHANGEMENT DESC, h2.id DESC LIMIT 1)"
                + " WHERE f.lg_FAMILLE_ID IN (" + marques + ")");
        for (int i = 0; i < l.size(); i++) {
            q.setParameter(i + 1, l.get(i));
        }
        @SuppressWarnings("unchecked")
        List<Object[]> lignes = q.getResultList();
        for (Object[] r : lignes) {
            String classe = rest.service.dto.ClasseAbc.lettre(r[1] == null ? null : String.valueOf(r[1]));
            EvolutionAbc e = EvolutionAbc.calculer(classe, r[3] == null ? null : String.valueOf(r[3]),
                    r[4] == null ? null : String.valueOf(r[4]), date(r[5]), r[6] == null ? null : String.valueOf(r[6]),
                    date(r[2]), debut, aujourdhui);
            resultat.put(String.valueOf(r[0]), new JSONObject().put("classe", classe).put("sens", e.sens)
                    .put("texte", e.texte).put("infobulle", e.infobulle));
        }
        return resultat;
    }

    private static Date date(Object o) {
        return o instanceof Date ? new Date(((Date) o).getTime()) : null;
    }

    private Date debutSuivi() {
        try {
            Object v = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'ABC_HISTO_DEBUT'")
                    .getResultList().stream().findFirst().orElse(null);
            return v == null ? null : new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.ROOT).parse(String.valueOf(v));
        } catch (Exception e) {
            LOG.log(Level.FINE, "ABC_HISTO_DEBUT illisible", e);
            return null;
        }
    }
}
