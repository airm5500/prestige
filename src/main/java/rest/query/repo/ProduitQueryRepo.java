/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.query.repo;

import dal.GammeProduit;
import dal.Groupefournisseur;
import dal.Laboratoire;
import dal.enumeration.Statut;
import java.util.Collections;
import java.util.List;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.TypedQuery;
import org.apache.commons.lang3.StringUtils;

/**
 *
 * @author koben
 */
@Stateless
public class ProduitQueryRepo {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    EntityManager getEntityManager() {
        return em;
    }

    public List<Groupefournisseur> findAllGroupeFournisseurs(String query) {
        try {
            TypedQuery<Groupefournisseur> q;
            if (StringUtils.isEmpty(query)) {
                q = getEntityManager().createQuery("SELECT OBJECT(o) FROM Groupefournisseur o ORDER BY o.libelle ASC",
                        Groupefournisseur.class);
                return q.getResultList();
            }
            q = getEntityManager().createQuery(
                    "SELECT OBJECT(o) FROM Groupefournisseur o WHERE O.libelle LIKE ?1 ORDER BY o.libelle ASC",
                    Groupefournisseur.class);

            q.setParameter(1, query + "%");
            return q.getResultList();
        } catch (Exception e) {
            e.printStackTrace(System.err);
            return Collections.emptyList();
        }
    }

    /*
     * Ecrans « Gamme produits » et « Laboratoire produits » : liste et total d'une recherche. Defaut du 09/12 : toute
     * recherche avec un texte echouait (« AND ORDER BY », « o.code » sur un laboratoire qui n'a pas de code) ; l'erreur
     * etait avalee : liste vide et total 0. La liste et le total partagent maintenant le meme filtre : etat actif, et
     * texte sans les espaces autour cherche dans le libelle (et le code pour une gamme).
     */
    private static boolean sansTexte(String query) {
        return StringUtils.isBlank(query);
    }

    private static String filtre(String entite, boolean avecCode, String query) {
        String f = " FROM " + entite + " o WHERE o.status=?1";
        if (sansTexte(query)) {
            return f;
        }
        return f + " AND (o.libelle LIKE ?2" + (avecCode ? " OR o.code LIKE ?2" : "") + ")";
    }

    private static <T> TypedQuery<T> parametres(TypedQuery<T> q, String query) {
        q.setParameter(1, Statut.ENABLE);
        if (!sansTexte(query)) {
            q.setParameter(2, "%" + query.trim() + "%");
        }
        return q;
    }

    private Long compter(String entite, boolean avecCode, String query) {
        try {
            return parametres(
                    getEntityManager().createQuery("SELECT COUNT(o)" + filtre(entite, avecCode, query), Long.class),
                    query).getSingleResult();
        } catch (Exception e) {
            e.printStackTrace(System.err);
            return 0l;
        }
    }

    private <T> List<T> lister(Class<T> classe, boolean avecCode, String query, int start, int limit, boolean all) {
        try {
            TypedQuery<T> q = parametres(getEntityManager().createQuery(
                    "SELECT OBJECT(o)" + filtre(classe.getSimpleName(), avecCode, query) + " ORDER BY o.libelle ASC",
                    classe), query);
            if (!all) {
                q.setFirstResult(start);
                q.setMaxResults(limit);
            }
            return q.getResultList();
        } catch (Exception e) {
            e.printStackTrace(System.err);
            return Collections.emptyList();
        }
    }

    public Long countGammeProduit(String query) {
        return compter("GammeProduit", true, query);
    }

    public Long countLaboratoire(String query) {
        return compter("Laboratoire", false, query);
    }

    public List<GammeProduit> findAllGammeProduit(String query, int start, int limit, boolean all) {
        return lister(GammeProduit.class, true, query, start, limit, all);
    }

    public List<Laboratoire> findAllLaboratoire(String query, int start, int limit, boolean all) {
        return lister(Laboratoire.class, false, query, start, limit, all);
    }

}
