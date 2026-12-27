package fileupload;

import java.util.List;

/**
 * Plan du 27/12, point 5 : CIP et EAN 13 a proposer a la creation d'un produit absent, d'apres les codes de sa ligne de
 * BL. UBIPHARM met tantot l'EAN, tantot le CIP dans le code principal ; l'autre code est dans les colonnes « CIP/EAN13
 * » de droite (K, puis L...). Le nombre de chiffres dit lequel est lequel : 13, l'EAN ; 7, le CIP. Regles pures, sans
 * base.
 */
public final class CodesProduit {

    private final String cip;
    private final String ean;

    private CodesProduit(String cip, String ean) {
        this.cip = cip;
        this.ean = ean;
    }

    /**
     * @param principal
     *            code principal de la ligne
     * @param autres
     *            autres codes, dans l'ordre des colonnes du fichier (K d'abord)
     */
    public static CodesProduit de(String principal, List<String> autres) {
        String p = principal == null ? "" : principal.trim();
        if (chiffres(p, 13)) {
            /* aucun CIP dans la ligne : le code du BL reste propose comme CIP, comme avant */
            String c = premier(autres, 7);
            return new CodesProduit(c.isEmpty() ? p : c, p);
        }
        return new CodesProduit(p, premier(autres, 13));
    }

    private static String premier(List<String> codes, int longueur) {
        return codes == null ? "" : codes.stream().filter(c -> c != null && chiffres(c.trim(), longueur))
                .map(String::trim).findFirst().orElse("");
    }

    private static boolean chiffres(String c, int longueur) {
        return c.length() == longueur && c.chars().allMatch(x -> x >= '0' && x <= '9');
    }

    public String getCip() {
        return cip;
    }

    public String getEan() {
        return ean;
    }
}
