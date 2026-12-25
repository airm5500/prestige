package fileupload;

import org.apache.commons.csv.CSVRecord;

/**
 * Plan du 21/12, point 4 : les BL Tedis portent desormais la designation (9e colonne) ; null pour les fichiers a 8
 * colonnes, qui restent lus comme avant.
 */
final class DesignationTedis {

    private DesignationTedis() {
    }

    static String lire(CSVRecord ligne) {
        String d = ligne.size() > 8 ? ligne.get(8).trim() : "";
        return d.isEmpty() ? null : d;
    }
}
