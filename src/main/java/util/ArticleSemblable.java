package util;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Demande du 02/12 : a la creation d'un article, un article actif au nom ou au code CIP semblable est signale, et la
 * creation demande confirmation (« Créer quand même ? », dans le bouton). Condition de l'utilisateur : « si et
 * seulement si il n'y a pas de cout de lenteur pour l'operation » : la recherche passe par les index de t_famille
 * (prefixes LIKE) et se fait pendant la saisie.
 * <ul>
 * <li>nom semblable : egal sans tenir compte des majuscules, des accents, des espaces ni de la ponctuation (« Doliprane
 * 500 mg cpr » et « DOLIPRANE 500MG CPR ») ; un nom identique est aussi signale ;</li>
 * <li>CIP semblable : egal sans separateur ni zeros de tete, mais pas identique (un CIP identique reste refuse par
 * l'enregistrement, comme avant).</li>
 * </ul>
 * Pas de comparaison approximative (une lettre de difference) : les articles qui ne different que par le dosage ou la
 * presentation seraient signales a tort.
 */
public final class ArticleSemblable {

    private ArticleSemblable() {
    }

    /** Nom sans accents, en majuscules, sans rien d'autre que lettres et chiffres ; null si vide. */
    public static String cleNom(String nom) {
        if (nom == null) {
            return null;
        }
        String s = Normalizer.normalize(nom, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toUpperCase(Locale.ROOT)
                .replaceAll("[^A-Z0-9]", "");
        return s.isEmpty() ? null : s;
    }

    /** CIP en majuscules, sans separateur ni zeros de tete ; null si vide. */
    public static String cleCip(String cip) {
        if (cip == null) {
            return null;
        }
        String s = cip.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "").replaceFirst("^0+", "");
        return s.isEmpty() ? null : s;
    }

    /** CIP tel que l'enregistrement le range : 6 chiffres recoivent leur cle (familleManagement.generateCIP). */
    public static String cipEnregistre(String cip) {
        String c = cip == null ? "" : cip.trim();
        if (c.length() != 6 || !c.chars().allMatch(Character::isDigit)) {
            return c;
        }
        int s = 0;
        for (int i = 1; i <= 6; i++) {
            s += (c.charAt(i - 1) - '0') * (i + 1);
        }
        return c + (s % 11);
    }

    public static boolean nomSemblable(String saisi, String existant) {
        String a = cleNom(saisi);
        return a != null && a.equals(cleNom(existant));
    }

    public static boolean cipIdentique(String saisi, String existant) {
        String e = existant == null ? "" : existant.trim().toUpperCase(Locale.ROOT);
        String s = saisi == null ? "" : saisi.trim().toUpperCase(Locale.ROOT);
        return !s.isEmpty() && (e.equals(s) || e.equals(cipEnregistre(s)));
    }

    public static boolean cipSemblable(String saisi, String existant) {
        if (cipIdentique(saisi, existant)) {
            return false;
        }
        String e = cleCip(existant);
        return e != null && (e.equals(cleCip(saisi)) || e.equals(cleCip(cipEnregistre(saisi))));
    }

    /**
     * Motifs LIKE qui retiennent, par l'index de str_DESCRIPTION (collation sans casse ni accent), tout nom semblable
     * dont les deux premiers caracteres significatifs sont separes par au plus un signe : « AB% » et « A_B% ». Vide si
     * le nom n'a ni lettre ni chiffre.
     */
    public static List<String> motifsNom(String saisi) {
        List<String> l = new ArrayList<>();
        String c = cleNom(saisi);
        if (c == null) {
            return l;
        }
        if (c.length() == 1) {
            l.add(c + "%");
        } else {
            l.add(c.substring(0, 2) + "%");
            l.add(c.charAt(0) + "_" + c.charAt(1) + "%");
        }
        return l;
    }

    /**
     * Motifs LIKE qui retiennent, par l'index de int_CIP, tout CIP semblable sans separateur dans ses deux premiers
     * chiffres : meme debut, ou zeros (ou espace) de tete.
     */
    public static List<String> motifsCip(String saisi) {
        List<String> l = new ArrayList<>();
        String c = cleCip(saisi);
        if (c == null) {
            return l;
        }
        l.add(c.substring(0, Math.min(2, c.length())) + "%");
        l.add("0%");
        l.add(" %");
        return l;
    }

    /** Equivalent de LIKE (motif avec % final et _ ) sous une collation sans casse ni accent : sert aux tests. */
    public static boolean correspond(String valeur, String motif) {
        if (valeur == null) {
            return false;
        }
        String v = Normalizer.normalize(valeur, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toUpperCase(Locale.ROOT);
        String m = motif.toUpperCase(Locale.ROOT);
        StringBuilder re = new StringBuilder();
        for (char ch : m.toCharArray()) {
            re.append(ch == '%' ? ".*" : ch == '_' ? "." : java.util.regex.Pattern.quote(String.valueOf(ch)));
        }
        return v.matches("(?s)" + re);
    }
}
