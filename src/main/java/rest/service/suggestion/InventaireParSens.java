package rest.service.suggestion;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/**
 * Plan du 03/12, point 1 : inventaire créé depuis des suggestions de réserve, selon leur sens.
 * <ul>
 * <li>« réserve → rayon » (catégorie RAYON) : inventaire rayon ;</li>
 * <li>« rayon → réserve » (catégorie RESERVE) : inventaire réserve.</li>
 * </ul>
 * Produits : ceux des suggestions, hors lignes supprimées. Des suggestions de sens différents donnent un inventaire par
 * sens, rayon d'abord.
 */
public final class InventaireParSens {

    public static final String RAYON = "RAYON";
    public static final String RESERVE = "RESERVE";
    private static final String LIGNE_SUPPRIMEE = "SUPPRIMEE";

    private InventaireParSens() {
    }

    /** Une ligne de suggestion : sens de sa suggestion, produit et état de la ligne. */
    public static final class Ligne {
        public final String sens;
        public final String produit;
        public final String etat;

        public Ligne(String sens, String produit, String etat) {
            this.sens = sens;
            this.produit = produit;
            this.etat = etat;
        }

        @Override
        public String toString() {
            return sens + ":" + produit + ":" + etat;
        }
    }

    /** Type d'inventaire ({@code rayon} ou {@code reserve}) pour une catégorie de suggestion. */
    public static String typeInventaire(String categorie) {
        return RAYON.equalsIgnoreCase(categorie == null ? "" : categorie.trim()) ? "rayon" : "reserve";
    }

    /** Sens normalisé : RAYON, ou RESERVE pour toute autre valeur (comportement historique). */
    public static String sens(String categorie) {
        return RAYON.equalsIgnoreCase(categorie == null ? "" : categorie.trim()) ? RAYON : RESERVE;
    }

    /**
     * Produits à inventorier, par sens (RAYON puis RESERVE), sans groupe vide.
     *
     * @param retenus
     *            produits cochés à l'écran ; null : tous les produits des suggestions
     */
    public static Map<String, Set<String>> repartir(Collection<Ligne> lignes, Set<String> retenus) {
        Map<String, Set<String>> groupes = new LinkedHashMap<>();
        groupes.put(RAYON, new LinkedHashSet<>());
        groupes.put(RESERVE, new LinkedHashSet<>());
        if (lignes != null) {
            for (Ligne l : lignes) {
                if (l == null || l.produit == null || LIGNE_SUPPRIMEE.equals(l.etat)) {
                    continue;
                }
                if (retenus != null && !retenus.contains(l.produit)) {
                    continue;
                }
                groupes.get(sens(l.sens)).add(l.produit);
            }
        }
        groupes.values().removeIf(Set::isEmpty);
        return groupes;
    }

    /** Libellé d'un type pour l'utilisateur. */
    public static String libelle(String sens) {
        return RAYON.equals(sens) ? "inventaire rayon" : "inventaire réserve";
    }

    /** Message annonçant ce qui va être créé : « 2 inventaires seront créés : … ». */
    public static String annonce(Map<String, Set<String>> groupes) {
        if (groupes == null || groupes.isEmpty()) {
            return "Aucun produit à inventorier.";
        }
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, Set<String>> e : groupes.entrySet()) {
            int n = e.getValue().size();
            sb.append(sb.length() == 0 ? "" : " et ").append(libelle(e.getKey())).append(" (").append(n)
                    .append(n > 1 ? " produits)" : " produit)");
        }
        return (groupes.size() > 1 ? groupes.size() + " inventaires seront créés, un par sens : "
                : "1 inventaire sera créé : ") + sb + ".";
    }
}
