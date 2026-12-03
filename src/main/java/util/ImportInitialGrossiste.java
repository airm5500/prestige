package util;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Plan du 03/12, point 6 : import initial depuis la fiche article. Le choix d'un grossiste est obligatoire pour les
 * modes qui creent des produits (basculement, nouvelle installation, fusion avec ou sans stock) ; il devient le
 * grossiste principal des produits CREES par l'import. Un produit existant que la fusion met a jour garde son grossiste
 * (decision de l'utilisateur du 03/12 : « créés seulement »). Les modes « Mise à jour UBIPHARM » et « Importation DCI »
 * ne touchent pas au grossiste : le champ y est masque.
 */
public final class ImportInitialGrossiste {

    /** Valeurs du champ « Type d'action » de l'ecran. */
    public static final Set<String> MODES_AVEC_GROSSISTE = Collections.unmodifiableSet(new HashSet<>(
            Arrays.asList("BASCULEMENT", "INSTALLATION", "UPDATEDATAWITHSTOCK", "UPDATEDATAWITHOUTSTOCK")));

    private ImportInitialGrossiste() {
    }

    /** Le mode exige-t-il le choix d'un grossiste ? */
    public static boolean exige(String mode) {
        return mode != null && MODES_AVEC_GROSSISTE.contains(mode.trim().toUpperCase(Locale.ROOT));
    }

    /**
     * Grossiste d'un produit existant mis a jour par la fusion : avec un grossiste choisi, son grossiste actuel (il ne
     * change pas) ; sans choix, la colonne du fichier, comme avant.
     */
    public static String grossisteDuProduitMisAJour(String choisi, String actuel, String colonne) {
        String c = choisi == null ? "" : choisi.trim();
        return c.isEmpty() || actuel == null ? colonne : actuel;
    }

    /** Grossiste d'un produit cree : le grossiste choisi s'il y en a un, sinon celui d'avant (fichier ou defaut). */
    public static String grossisteDuProduitCree(String choisi, String sansChoix) {
        String c = choisi == null ? "" : choisi.trim();
        return c.isEmpty() ? sansChoix : c;
    }
}
