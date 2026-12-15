package fileupload;

import java.math.BigDecimal;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.persistence.EntityManager;

/**
 * Plan du 03/12, point 4 : TVA lue a l'import des BL (DPCI, Ubipharm/Laborex, Tedis). La correspondance se fait sur la
 * valeur ({@code t_code_tva.int_VALUE}), jamais sur l'id : 18 donne le code « TVA 18 », 0 « TVA 0 », 9 « TVA 9 », que
 * le fichier ecrive 18.0 ou 18. Une valeur inconnue (vide, texte, taux non entier, taux absent de la table) laisse la
 * TVA vide : la ligne porte alors le point d'exclamation de la reconciliation et ne se cree pas en masse.
 * <p>
 * Copharmed : rien pour le moment (pas de TVA lue).
 */
public final class TvaImport {

    private TvaImport() {
    }

    /**
     * Taux du fichier en nombre entier de 0 a 100 ; null si la valeur est vide, non numerique ou non entiere. Le point
     * et la virgule decimale sont acceptes, les espaces de bord ignores.
     */
    public static Integer valeur(String brut) {
        if (brut == null) {
            return null;
        }
        String s = brut.trim().replace(',', '.');
        if (s.isEmpty()) {
            return null;
        }
        try {
            BigDecimal d = new BigDecimal(s).stripTrailingZeros();
            if (d.scale() > 0 || d.signum() < 0 || d.compareTo(BigDecimal.valueOf(100)) > 0) {
                return null;
            }
            return d.intValueExact();
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** Taux tel que lu, pour l'affichage et le fichier de verification : null si la valeur n'est pas un nombre. */
    public static Double taux(String brut) {
        if (brut == null) {
            return null;
        }
        try {
            double d = Double.parseDouble(brut.trim().replace(',', '.'));
            return Double.isFinite(d) ? d : null;
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * Plan du 15/12, point 6 : taux Copharmed (colonne M) ecrit avec le signe pour cent (« 0% », « 18% ») ; le signe
     * final est retire, le reste est lu comme les autres modeles. Les autres modeles ne passent pas par ici : chez eux,
     * « 18% » reste un taux inconnu.
     */
    public static String sansPourcent(String brut) {
        if (brut == null) {
            return null;
        }
        String s = brut.trim();
        return s.endsWith("%") ? s.substring(0, s.length() - 1).trim() : s;
    }

    /** Code TVA du taux lu, ou null s'il est inconnu. */
    public static String codeTvaId(String brut, Map<Integer, String> table) {
        Integer v = valeur(brut);
        return v == null || table == null ? null : table.get(v);
    }

    /** Valeur → id des codes TVA actifs ; a valeur egale, le plus petit id. */
    @SuppressWarnings("unchecked")
    public static Map<Integer, String> table(EntityManager em) {
        Map<Integer, String> t = new LinkedHashMap<>();
        try {
            List<Object[]> l = em
                    .createNativeQuery("SELECT int_VALUE, lg_CODE_TVA_ID FROM t_code_tva"
                            + " WHERE str_STATUT = 'enable' AND int_VALUE IS NOT NULL ORDER BY lg_CODE_TVA_ID")
                    .getResultList();
            for (Object[] r : l) {
                t.putIfAbsent(((Number) r[0]).intValue(), String.valueOf(r[1]));
            }
        } catch (RuntimeException e) {
            return Collections.emptyMap();
        }
        return t;
    }
}
