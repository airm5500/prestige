package fileupload;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;

/**
 * Plan du 15/12, point 6 : colonne F « Code CIP Alternatif » des BL Copharmed, vide ou de la forme
 * {@code "8004720;8004724;"} (CIP a 7 chiffres ou EAN a 13 chiffres, separes par des points-virgules).
 * <p>
 * Ces codes ne servent que si le CIP de la colonne E n'est pas reconnu : la recherche par code se fait en debut de
 * chaine, donc un code trop court retrouverait n'importe quel produit. Seuls les codes faits uniquement de chiffres, de
 * 7 chiffres au moins, sont gardes, dans l'ordre du fichier, sans doublon et sans le CIP principal.
 */
public final class CodesAlternatifs {

    /** Longueur minimale d'un code retenu (CIP a 7 chiffres). */
    public static final int LONGUEUR_MIN = 7;

    private CodesAlternatifs() {
    }

    /** Codes alternatifs utilisables, dans l'ordre du fichier ; liste vide si rien n'est utilisable. */
    public static List<String> lire(String brut, String principal) {
        if (StringUtils.isBlank(brut)) {
            return Collections.emptyList();
        }
        String p = StringUtils.trimToEmpty(principal);
        Set<String> codes = new LinkedHashSet<>();
        for (String morceau : brut.split("[;,]")) {
            String c = StringUtils.trimToEmpty(morceau);
            if (c.length() >= LONGUEUR_MIN && StringUtils.isNumeric(c) && !c.equals(p)) {
                codes.add(c);
            }
        }
        return new ArrayList<>(codes);
    }
}
