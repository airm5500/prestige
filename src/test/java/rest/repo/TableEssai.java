package rest.repo;

import dal.AbstractEntity;
import dal.GammeProduit;
import dal.Laboratoire;
import java.lang.reflect.Proxy;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceException;
import javax.persistence.TypedQuery;

/**
 * Table en memoire pour les tests des laboratoires et des gammes : elle applique les regles de la base (cle primaire,
 * libelle unique et code unique selon la collation utf8mb3_general_ci) et sert de gestionnaire d'entites d'essai.
 */
final class TableEssai {

    private TableEssai() {
    }

    /** cle de comparaison de la collation utf8mb3_general_ci : casse, accents et espaces de fin ignores */
    static String collation(String s) {
        String sansAccent = Normalizer.normalize(s, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return sansAccent.toUpperCase(Locale.ROOT).replaceAll("\\s+$", "");
    }

    /** table en memoire : lignes par identifiant ; refuse ce que la base refuserait */
    static final class Table<T extends AbstractEntity> {
        final Map<String, T> lignes = new LinkedHashMap<>();
        final boolean gamme;
        /** produits (t_famille) rattaches a chaque ligne : cle etrangere laboratoire_id ou gamme_id */
        final Map<String, Integer> rattachements = new HashMap<>();

        Table(boolean gamme) {
            this.gamme = gamme;
        }

        static String libelle(Object o) {
            return o instanceof Laboratoire ? ((Laboratoire) o).getLibelle() : ((GammeProduit) o).getLibelle();
        }

        static String code(Object o) {
            return o instanceof GammeProduit ? ((GammeProduit) o).getCode() : null;
        }

        /** validation de la transaction : colonnes obligatoires, et index uniques (libelle, code) selon la collation */
        void valider() {
            for (Map.Entry<String, Integer> r : rattachements.entrySet()) {
                if (r.getValue() > 0 && !lignes.containsKey(r.getKey())) {
                    throw new PersistenceException(
                            "Cannot delete or update a parent row: a foreign key constraint fails (t_famille) "
                                    + r.getKey());
                }
            }
            Map<String, String> libelles = new HashMap<>();
            Map<String, String> codes = new HashMap<>();
            for (T e : lignes.values()) {
                if (e.getId() == null || e.getId().trim().isEmpty() || libelle(e) == null || (gamme && code(e) == null)
                        || e.getStatus() == null || e.getCreatedAt() == null || e.getModifiedAt() == null) {
                    throw new PersistenceException("Column cannot be null : " + e);
                }
                if (libelles.put(collation(libelle(e)), e.getId()) != null) {
                    throw new PersistenceException("Duplicate entry '" + libelle(e) + "' for key libelle");
                }
                if (gamme && codes.put(collation(code(e)), e.getId()) != null) {
                    throw new PersistenceException("Duplicate entry '" + code(e) + "' for key code");
                }
            }
        }
    }

    /** gestionnaire d'entites d'essai branche sur la table */
    @SuppressWarnings("unchecked")
    static <T extends AbstractEntity> EntityManager em(Table<T> table) {
        return (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (proxy, m, a) -> {
                    switch (m.getName()) {
                    case "find":
                        return a[1] == null ? null : table.lignes.get((String) a[1]);
                    case "persist": {
                        T e = (T) a[0];
                        if (table.lignes.containsKey(e.getId())) {
                            throw new PersistenceException("Duplicate entry '" + e.getId() + "' for key PRIMARY");
                        }
                        e.onPrePersist();
                        table.lignes.put(e.getId(), e);
                        return null;
                    }
                    case "merge": {
                        T e = (T) a[0];
                        T gere = table.lignes.get(e.getId());
                        if (gere == null) {
                            e.onPrePersist();
                            table.lignes.put(e.getId(), e);
                            return e;
                        }
                        if (gere != e) {
                            table.lignes.put(e.getId(), e);
                        }
                        e.onPreUpdate();
                        return e;
                    }
                    case "remove": {
                        AbstractEntity e = (AbstractEntity) a[0];
                        if (table.lignes.get(e.getId()) != e) {
                            throw new IllegalArgumentException("Removing a detached instance " + e.getId());
                        }
                        table.lignes.remove(e.getId());
                        return null;
                    }
                    case "flush":
                        table.valider();
                        return null;
                    case "createQuery":
                        return requete(table, (String) a[0]);
                    default:
                        throw new UnsupportedOperationException(m.getName());
                    }
                });
    }

    /**
     * recherche d'un doublon : parametres nommes « libelle », « code » (gamme), et « id » (ligne exclue) ; rend les
     * identifiants des lignes de meme libelle ou de meme code selon la collation
     */
    static <T extends AbstractEntity> TypedQuery<?> requete(Table<T> table, String hql) {
        Map<String, Object> valeurs = new HashMap<>();
        return (TypedQuery<?>) Proxy.newProxyInstance(TypedQuery.class.getClassLoader(),
                new Class<?>[] { TypedQuery.class }, (proxy, m, a) -> {
                    switch (m.getName()) {
                    case "setParameter":
                        valeurs.put(String.valueOf(a[0]), a[1]);
                        return proxy;
                    case "getSingleResult": {
                        /* nombre de produits rattaches a la ligne d'identifiant « id » */
                        if (!hql.contains("TFamille")) {
                            throw new UnsupportedOperationException("getSingleResult " + hql);
                        }
                        return (long) table.rattachements.getOrDefault(String.valueOf(valeurs.get("id")), 0);
                    }
                    case "setMaxResults":
                        return proxy;
                    case "getResultList": {
                        List<String> ids = new ArrayList<>();
                        for (T e : table.lignes.values()) {
                            if (valeurs.containsKey("id") && e.getId().equals(valeurs.get("id"))) {
                                continue;
                            }
                            boolean memeLibelle = valeurs.containsKey("libelle") && collation(Table.libelle(e))
                                    .equals(collation(String.valueOf(valeurs.get("libelle"))));
                            boolean memeCode = valeurs.containsKey("code") && Table.code(e) != null
                                    && collation(Table.code(e)).equals(collation(String.valueOf(valeurs.get("code"))));
                            if (memeLibelle || memeCode) {
                                ids.add(e.getId());
                            }
                        }
                        return ids;
                    }
                    default:
                        throw new UnsupportedOperationException(m.getName() + " " + hql);
                    }
                });
    }
}
