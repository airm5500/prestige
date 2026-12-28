package fileupload;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.persistence.EntityManager;

/**
 * Demande du 28/12 : taux de TVA lus dans le fichier d'un BL importe, par produit de la commande. Un produit sur
 * plusieurs lignes aux taux differents n'en a aucun : la fiche fait foi, comme pour un taux absent du fichier ou
 * inconnu de Prestige.
 */
public final class TauxTvaBl {

    private TauxTvaBl() {
    }

    /** Taux a garder pour une ligne ; null pour une ligne d'unites gratuites (son taux ne dit rien du produit). */
    static Integer aGarder(String brut, int quantite, Integer prixAchat) {
        return quantite <= 0 || (prixAchat != null && prixAchat <= 0) ? null : TvaImport.valeur(brut);
    }

    /** Produit → taux, a partir de lignes {produit, taux} ; {@code connus} : taux existant dans Prestige. */
    static Map<String, Integer> retenus(List<Object[]> lignes, Set<Integer> connus) {
        Map<String, Integer> taux = new LinkedHashMap<>();
        Set<String> contredits = new HashSet<>();
        for (Object[] l : lignes) {
            Integer t = ((Number) l[1]).intValue();
            Integer deja = taux.putIfAbsent((String) l[0], t);
            if (deja != null && !deja.equals(t)) {
                contredits.add((String) l[0]);
            }
        }
        taux.keySet().removeAll(contredits);
        taux.values().removeIf(t -> !connus.contains(t));
        return taux;
    }

    /** Taux du fichier par produit de la commande ; vide si elle ne vient pas d'un fichier qui donne la TVA. */
    @SuppressWarnings("unchecked")
    public static Map<String, Integer> deLaCommande(EntityManager em, String orderId) {
        List<Object[]> l = em
                .createNativeQuery("SELECT DISTINCT lg_FAMILLE_ID, taux_tva FROM ligne_import_grossiste"
                        + " WHERE lg_ORDER_ID = ?1 AND lg_FAMILLE_ID IS NOT NULL AND taux_tva IS NOT NULL")
                .setParameter(1, orderId).getResultList();
        return l.isEmpty() ? new HashMap<>() : retenus(l, TvaImport.table(em).keySet());
    }

    /** Parmi eux, les produits de la commande dont la fiche porte un autre taux, ou aucun. */
    @SuppressWarnings("unchecked")
    public static Map<String, Integer> aCorriger(EntityManager em, String orderId) {
        Map<String, Integer> duFichier = deLaCommande(em, orderId);
        if (duFichier.isEmpty()) {
            return duFichier;
        }
        Map<String, Integer> differents = new HashMap<>();
        for (Object[] f : (List<Object[]>) em
                .createNativeQuery("SELECT f.lg_FAMILLE_ID, t.int_VALUE FROM t_famille f"
                        + " LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID WHERE f.lg_FAMILLE_ID IN"
                        + " (SELECT d.lg_FAMILLE_ID FROM t_order_detail d WHERE d.lg_ORDER_ID = ?1)")
                .setParameter(1, orderId).getResultList()) {
            Integer taux = duFichier.get((String) f[0]);
            if (taux != null && (f[1] == null || ((Number) f[1]).intValue() != taux)) {
                differents.put((String) f[0], taux);
            }
        }
        return differents;
    }

    /**
     * Lignes du fichier absentes de la commande (produit non repris) : {nombre, TVA}. Leur TVA manque a celle des
     * produits de la commande, et explique l'ecart avec la facture.
     */
    public static long[] nonReprises(EntityManager em, String orderId) {
        Object[] r = (Object[]) em
                .createNativeQuery("SELECT COUNT(*) AS non_reprises, COALESCE(SUM(quantite * COALESCE(prix_achat, 0)"
                        + " * COALESCE(taux_tva, 0)), 0) FROM ligne_import_grossiste"
                        + " WHERE lg_ORDER_ID = ?1 AND lg_FAMILLE_ID IS NULL")
                .setParameter(1, orderId).getResultList().get(0);
        return new long[] { ((Number) r[0]).longValue(), Math.round(((Number) r[1]).doubleValue() / 100) };
    }

    /** Taux corrige a la main pendant la saisie d'une commande : il y prime sur celui de son fichier. */
    public static void oublier(EntityManager em, String orderId, String familleId) {
        em.createNativeQuery("UPDATE ligne_import_grossiste l JOIN t_order o ON o.lg_ORDER_ID = l.lg_ORDER_ID"
                + " SET l.taux_tva = NULL WHERE l.lg_ORDER_ID = ?1 AND o.str_STATUT = 'is_Process'"
                + " AND l.lg_FAMILLE_ID = ?2 AND l.taux_tva IS NOT NULL").setParameter(1, orderId)
                .setParameter(2, familleId).executeUpdate();
    }
}
