package fileupload;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Demande du 16/12 (BL BKE 784055, ligne 22) : une ligne de BL Laborex porte un code principal (colonne D) et jusqu'a
 * cinq autres codes du meme produit (colonnes M a Q). Le code principal de PELADOL EXTRA (3000000786963) etait saisi
 * comme EAN13 de NATUREX SP MENTHE : l'import prenait NATUREX sans rien dire, alors que l'autre code de la ligne
 * (8474708) designait PELADOL EXTRA. Quand les codes d'une meme ligne designent des produits differents, la ligne
 * n'entre pas en stock : elle est « a verifier » et c'est l'officine qui choisit le produit.
 * <p>
 * Regles pures, sans base.
 */
public final class CodesContradictoires {

    /** Premiere des colonnes « autres codes » du fichier Laborex (M, numerotee a partir de 0). */
    public static final int PREMIERE_COLONNE_LABOREX = 12;
    /** Nombre de colonnes « autres codes » du fichier Laborex (M a Q). */
    public static final int NB_COLONNES_LABOREX = 5;

    private CodesContradictoires() {
    }

    /**
     * Autres codes d'une ligne : colonnes {@code debut} a {@code debut + nombre - 1} si elles existent, blancs retires,
     * vides, doublons et code principal ecartes, dans l'ordre du fichier.
     */
    public static List<String> autresCodes(List<String> colonnes, int debut, int nombre, String principal) {
        if (colonnes == null) {
            return Collections.emptyList();
        }
        String p = principal == null ? "" : principal.trim();
        Set<String> l = new LinkedHashSet<>();
        for (int i = debut; i < Math.min(colonnes.size(), debut + nombre); i++) {
            String c = colonnes.get(i) == null ? "" : colonnes.get(i).trim();
            if (!c.isEmpty() && !c.equalsIgnoreCase(p)) {
                l.add(c);
            }
        }
        return new ArrayList<>(l);
    }

    /**
     * Fiches entre lesquelles choisir, ou liste vide si la ligne est coherente.
     * <ul>
     * <li>un autre code qui ne designe aucune fiche ne dit rien ;</li>
     * <li>un autre code dont les fiches comprennent la fiche principale la confirme ;</li>
     * <li>un autre code qui designe une ou des fiches, sans la fiche principale, contredit la ligne.</li>
     * </ul>
     * Candidats : la fiche principale d'abord, puis les fiches des codes contradictoires, sans doublon, dans l'ordre de
     * lecture.
     *
     * @param principale
     *            fiche trouvee par le code principal (non nulle)
     * @param parCode
     *            pour chaque autre code, les fiches actives qui le portent exactement
     */
    public static List<String> candidats(String principale, Map<String, ? extends Set<String>> parCode) {
        if (principale == null || parCode == null) {
            return Collections.emptyList();
        }
        Set<String> candidats = new LinkedHashSet<>();
        for (Set<String> fiches : parCode.values()) {
            if (fiches != null && !fiches.isEmpty() && !fiches.contains(principale)) {
                candidats.addAll(fiches);
            }
        }
        if (candidats.isEmpty()) {
            return Collections.emptyList();
        }
        List<String> l = new ArrayList<>();
        l.add(principale);
        candidats.remove(principale);
        l.addAll(candidats);
        return l;
    }
}
