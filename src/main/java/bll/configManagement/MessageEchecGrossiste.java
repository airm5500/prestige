package bll.configManagement;

import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import util.ErreurExplication;

/**
 * Retour du 28/12 : « Impossible de creer le grossiste » ne disait pas pourquoi. Le message nomme le champ en cause,
 * avec le libelle de l'ecran ; jamais la valeur saisie.
 */
public final class MessageEchecGrossiste {

    private static final Pattern VIDE = Pattern.compile("(?i)column '([^']+)' cannot be null");
    private static final Pattern SANS_VALEUR = Pattern.compile("(?i)field '([^']+)' doesn't have a default value");
    private static final Pattern LONG = Pattern.compile("(?i)data (?:too long|truncated) for column '([^']+)'");
    private static final Pattern HORS_BORNES = Pattern.compile("(?i)out of range value for column '([^']+)'");
    private static final Map<String, String> CHAMPS = new HashMap<>();

    static {
        String[][] c = { { "str_CODE", "Code" }, { "str_LIBELLE", "Nom" }, { "str_DESCRIPTION", "Description" },
                { "str_ADRESSE_RUE_1", "Adresse 1" }, { "str_ADRESSE_RUE_2", "Adresse 2" },
                { "str_CODE_POSTAL", "Code Postal" }, { "str_BUREAU_DISTRIBUTEUR", "Bureau distributeur" },
                { "str_MOBILE", "Mobile" }, { "str_TELEPHONE", "Téléphone" },
                { "int_DELAI_REAPPROVISIONNEMENT", "Délai de réapprovisionnement" },
                { "int_COEF_SECURITY", "Coefficient de sécurité" }, { "int_DATE_BUTOIR_ARTICLE", "Date butoir" },
                { "int_DELAI_REGLEMENT_AUTORISE", "Délai règlement" }, { "dbl_CHIFFRE_DAFFAIRE", "Chiffre d'affaires" },
                { "lg_TYPE_REGLEMENT_ID", "Type règlement" }, { "lg_VILLE_ID", "Ville" },
                { "groupeId", "Groupe grossiste" }, { "str_URL_PHARMAML", "Lien PharmaML" },
                { "str_CODE_RECEPTEUR_PHARMA", "Code récepteur" }, { "idrepartiteur", "Code agence" },
                { "str_ID_RECEPTEUR_PHARMA", "Code client" }, { "str_OFFICINE_ID", "Identifiant officine" } };
        for (String[] x : c) {
            CHAMPS.put(x[0].toLowerCase(), x[1]);
        }
    }

    private MessageEchecGrossiste() {
    }

    public static String de(String debut, Throwable erreur) {
        String m = StringUtils.defaultString(ErreurExplication.causeRacine(erreur) == null ? null
                : ErreurExplication.causeRacine(erreur).getMessage());
        String c = colonne(LONG, m);
        if (c != null) {
            return debut + " : la saisie du champ " + c + " est trop longue. Raccourcissez-la puis enregistrez.";
        }
        c = colonne(HORS_BORNES, m);
        if (c != null) {
            return debut + " : la valeur du champ " + c + " est trop grande.";
        }
        c = colonne(VIDE, m);
        c = c == null ? colonne(SANS_VALEUR, m) : c;
        if (c != null) {
            return debut + " : le champ " + c + " est obligatoire et il est vide.";
        }
        return debut + ". " + ErreurExplication.expliquer(ErreurExplication.causeRacine(erreur));
    }

    private static String colonne(Pattern p, String message) {
        Matcher x = p.matcher(message);
        if (!x.find()) {
            return null;
        }
        String nom = x.group(1).substring(x.group(1).lastIndexOf('.') + 1);
        String libelle = CHAMPS.get(nom.toLowerCase());
        return libelle == null ? "« " + nom + " » de la base (absent de l'écran, à signaler au support)"
                : "« " + libelle + " »";
    }
}
