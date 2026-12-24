package util;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;

/**
 * Audit du 24/12 : « Créer une facture » ne facture que la sélection de la liste affichée, chaque élément une fois.
 */
public final class SelectionFacture {

    private SelectionFacture() {
    }

    /** Identifiants cochés, sans doublon, dans l'ordre des clics. */
    public static Set<String> coches(JSONArray selection) {
        Set<String> ids = new LinkedHashSet<>();
        for (int i = 0; i < selection.length(); i++) {
            ids.add(selection.getString(i));
        }
        return ids;
    }

    /** « Tous sélectionner » : la liste affichée (toutes les pages, recherche comprise) moins les éléments décochés. */
    public static Set<String> tousSauf(Collection<String> affiches, JSONArray decoches) {
        Set<String> ids = new LinkedHashSet<>(affiches);
        ids.removeAll(coches(decoches));
        return ids;
    }

    /** Éléments à écarter d'un ensemble pour ne garder que « tousSauf » : le reste de l'ensemble. */
    public static JSONArray aEcarter(List<String> ensemble, Collection<String> affiches, JSONArray decoches) {
        Set<String> ecartes = new LinkedHashSet<>(ensemble);
        ecartes.removeAll(tousSauf(affiches, decoches));
        return new JSONArray(ecartes);
    }
}
