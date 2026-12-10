package rest.service.impl.journal;

import java.util.Collections;
import java.util.Locale;
import org.apache.commons.lang3.StringUtils;
import rest.service.impl.achats.ModificationBl;

/**
 * Plan du 08/12, point 1 : ligne de l'historique de la fiche pour un produit d'un inventaire cloture.
 * <ul>
 * <li>detail : un champ « Stock rayon » (ou « Stock réserve ») : avant = stock theorique, apres = stock compte ;</li>
 * <li>description : « Inventaire rayon n° 42 « Nom » : écart +3 » ; l'ecart est compte - theorique.</li>
 * </ul>
 * Regles verifiees par {@code JournalInventaireCoherenceTest}.
 */
public final class JournalInventaire {

    /** Longueur de la colonne str_DESCRIPTION. */
    static final int DESCRIPTION_MAXI = 2000;

    private JournalInventaire() {
    }

    /** Quantite avec separateur de milliers (espace), comme les autres traces de la fiche. */
    static String quantite(int n) {
        return String.format(Locale.ROOT, "%,d", n).replace(',', ' ');
    }

    public static String detail(boolean reserve, int theorique, int compte) {
        return ModificationBl
                .detail(Collections.singletonList(new ModificationBl.Champ(reserve ? "Stock réserve" : "Stock rayon",
                        quantite(theorique), quantite(compte))));
    }

    /** « écart +3 », « écart -2 », « aucun écart ». */
    public static String ecart(int theorique, int compte) {
        long e = (long) compte - theorique;
        if (e == 0) {
            return "aucun écart";
        }
        return "écart " + (e > 0 ? "+" : "-") + quantite((int) Math.abs(e));
    }

    public static String description(String numero, String nom, boolean reserve, int theorique, int compte) {
        String debut = "Inventaire " + (reserve ? "réserve" : "rayon") + " n° " + StringUtils.trimToEmpty(numero);
        String fin = " : " + ecart(theorique, compte);
        String n = StringUtils.normalizeSpace(StringUtils.defaultString(nom));
        if (n.isEmpty()) {
            return debut + fin;
        }
        int place = DESCRIPTION_MAXI - debut.length() - fin.length() - 5;
        if (n.length() > place) {
            n = n.substring(0, Math.max(0, place - 1)) + "…";
        }
        return debut + " « " + n + " »" + fin;
    }
}
