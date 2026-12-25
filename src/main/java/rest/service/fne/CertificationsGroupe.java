package rest.service.fne;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.persistence.EntityManager;
import javax.persistence.Query;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Nombre de factures certifiees a la FNE de chaque ligne de la liste des factures de groupe : NB_CERTIFIEES (pieces
 * reelles) et NB_CERTIFIEES_TEST (pieces de test). L'ecran prend celui du mode affiche. Memes regles que l'envoi du
 * groupe (FneServiceImpl.dejaCertifiee) : en reel, certifiee ou avoiree ; en test, certifiee sans avoir de test.
 */
public final class CertificationsGroupe {

    private static final Logger LOG = Logger.getLogger(CertificationsGroupe.class.getName());

    private CertificationsGroupe() {
    }

    /**
     * Deux requetes pour toute la page, quel que soit le nombre de lignes. Jamais d'exception : la liste des factures
     * ne depend pas de la FNE.
     */
    @SuppressWarnings("unchecked")
    public static void completer(EntityManager em, JSONArray groupes) {
        Map<Integer, String> factures = new HashMap<>();
        Set<String> reelles = new HashSet<>();
        Map<String, PiecesFneTest.Etat> tests = new HashMap<>();
        try {
            Set<Integer> ids = new HashSet<>();
            for (int i = 0; i < groupes.length(); i++) {
                ids.addAll(FneServiceImpl.identifiantsDeGroupe(groupes.getJSONObject(i).optString("ids")));
            }
            if (!ids.isEmpty()) {
                // un parametre par identifiant : la page passe par EclipseLink, qui ne developpe pas une liste
                StringBuilder in = new StringBuilder();
                for (int i = 1; i <= ids.size(); i++) {
                    in.append(i == 1 ? "?" : ",?").append(i);
                }
                Query q = em.createNativeQuery("SELECT g.ID AS g_id, g.lg_FACTURES_ID AS g_facture, "
                        + "IF(f.fne_url <> '' OR f.fne_avoir_reference <> '', 1, 0) AS g_certifiee "
                        + "FROM t_groupe_factures g JOIN t_facture f ON f.lg_FACTURE_ID = g.lg_FACTURES_ID "
                        + "WHERE g.ID IN (" + in + ")");
                int i = 1;
                for (Integer id : ids) {
                    q.setParameter(i++, id);
                }
                for (Object[] l : (List<Object[]>) q.getResultList()) {
                    factures.put(((Number) l[0]).intValue(), (String) l[1]);
                    if (((Number) l[2]).intValue() == 1) {
                        reelles.add((String) l[1]);
                    }
                }
                tests = PiecesFneTest.pourAffichage(em, new HashSet<>(factures.values()));
            }
        } catch (RuntimeException e) {
            LOG.log(Level.WARNING, "certifications FNE des groupes indisponibles", e);
            factures.clear();
        }
        for (int i = 0; i < groupes.length(); i++) {
            JSONObject g = groupes.getJSONObject(i);
            compter(g, FneServiceImpl.identifiantsDeGroupe(g.optString("ids")), factures, reelles, tests);
        }
    }

    static void compter(JSONObject groupe, Collection<Integer> ids, Map<Integer, String> factures, Set<String> reelles,
            Map<String, PiecesFneTest.Etat> tests) {
        int reel = 0, test = 0;
        for (Integer id : ids) {
            String f = factures.get(id);
            PiecesFneTest.Etat e = tests.get(f);
            reel += reelles.contains(f) ? 1 : 0;
            test += e != null && e.enCours() ? 1 : 0;
        }
        groupe.put("NB_CERTIFIEES", reel).put("NB_CERTIFIEES_TEST", test);
    }
}
