package fileupload;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

/**
 * Regle du numero de BL, demande du 01/12 (mots de l'utilisateur : « on doit pouvoir importer le même BL parce que ce
 * n'est pas définitif […] le numéro de BL dans commande en cours est juste une information ; c'est à partir de création
 * de BL que l'unicité est demise »).
 * <ul>
 * <li>import : un numero porte par une commande en cours est une information ; il s'importe encore (decoche d'office,
 * pour eviter un double import par megarde). Seul un bon de livraison non annule du meme grossiste et du MEME numero
 * bloque ;</li>
 * <li>creation du BL (« Créer BL » et creation en lot) : un numero deja porte par un BL non annule du meme grossiste
 * est refuse ; de deux commandes en cours au meme numero, la premiere passee en BL reussit, la seconde est
 * refusee.</li>
 * </ul>
 * Meme numero ({@link #cleExacte}) : seuls la casse et les espaces de bord sont ignores, comme « Créer BL » range la
 * reference (trim, majuscules). R7-123 et R7123, 00123 et 123, BKE-765220 et BKE/765220 sont des numeros DIFFERENTS
 * (regle de l'utilisateur, 01/12).
 * <p>
 * Numero semblable ({@link #semblable}) : different, mais egal sans separateur et sans zeros de tete
 * ({@link NumeroBlImport#cle}). Il n'est pas bloquant : il est affiche, et la creation du BL demande confirmation («
 * Créer quand même ? ») ; a l'import, la ligne le signale et reste decochee.
 */
public final class RegleNumeroBl {

    /** Etats de l'import en masse (codes inchanges ; DEJA_IMPORTE n'est plus bloquant). */
    public static final String A_IMPORTER = "A_IMPORTER";
    public static final String DEJA_IMPORTE = "DEJA_IMPORTE";
    public static final String DEJA_SAISI = "DEJA_SAISI";
    /** demande du 01/12 : un BL non annule porte un numero semblable (pas le meme) : information, importable. */
    public static final String SEMBLABLE_SAISI = "SEMBLABLE_SAISI";

    /** Retour du 06/12/2026 : code du refus d'un numero de BL a caractere special (« N°01812420 »). */
    public static final String CODE_CARACTERES = "NUMERO_BL_CARACTERES";

    private RegleNumeroBl() {
    }

    /** Caractere admis dans un numero de BL : lettre sans accent, chiffre, tiret, barre, point, souligne, espace. */
    public static boolean caractereAdmis(char c) {
        return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-' || c == '/'
                || c == '.' || c == '_' || c == ' ';
    }

    /**
     * Retour du 06/12/2026 : motif du refus d'un numero de BL qui porte un caractere special (« N° », « & », « # », « +
     * », accent, apostrophe), ou null s'il est admis (ou vide : l'obligation se controle a part). Ces numeros etaient
     * acceptes, puis le BL ne se retrouvait plus au retour fournisseur (ses produits ne s'affichaient pas). Les BL deja
     * enregistres ne sont pas touches : la regle vaut a la creation et quand le numero change.
     */
    public static String refusCaracteres(String numero) {
        if (numero == null || numero.trim().isEmpty()) {
            return null;
        }
        String n = numero.trim();
        StringBuilder interdits = new StringBuilder();
        for (char c : n.toCharArray()) {
            if (!caractereAdmis(c) && interdits.indexOf(String.valueOf(c)) < 0) {
                interdits.append(interdits.length() == 0 ? "" : " ").append(c);
            }
        }
        return interdits.length() == 0 ? null
                : "Le numéro de BL « " + n + " » contient des caractères non admis (" + interdits
                        + ") : seuls les lettres sans accent, les chiffres, le tiret (-), la barre (/), le point (.),"
                        + " le souligné (_) et l'espace sont acceptés. Exemple : 01812420 au lieu de N°01812420.";
    }

    /** Numero tel que « Créer BL » le range : espaces de bord retires, majuscules ; null si vide. */
    public static String cleExacte(String numero) {
        if (numero == null) {
            return null;
        }
        String n = numero.trim().toUpperCase(Locale.ROOT);
        return n.isEmpty() ? null : n;
    }

    /** Meme numero : egal apres {@link #cleExacte}. */
    public static boolean memeNumero(String a, String b) {
        String ca = cleExacte(a);
        return ca != null && ca.equals(cleExacte(b));
    }

    /** Numero semblable : pas le meme, mais egal sans separateur ni zeros de tete. */
    public static boolean semblable(String a, String b) {
        if (memeNumero(a, b)) {
            return false;
        }
        String ca = NumeroBlImport.cle(a);
        return ca != null && ca.equals(NumeroBlImport.cle(b));
    }

    /**
     * Etat a l'import, par priorite : BL non annule du meme numero (bloquant), commande en cours du meme numero
     * (information), BL non annule d'un numero semblable (information), a importer.
     */
    public static String etatImport(boolean blMemeNumero, boolean commandeEnCours, boolean blSemblable) {
        if (blMemeNumero) {
            return DEJA_SAISI;
        }
        if (commandeEnCours) {
            return DEJA_IMPORTE;
        }
        return blSemblable ? SEMBLABLE_SAISI : A_IMPORTER;
    }

    /** Le numero peut-il etre importe (une commande de plus) ? */
    public static boolean importable(String etat) {
        return A_IMPORTER.equals(etat) || DEJA_IMPORTE.equals(etat) || SEMBLABLE_SAISI.equals(etat);
    }

    /** Coche d'office a l'analyse : seulement un numero nouveau. */
    public static boolean cocheParDefaut(String etat) {
        return A_IMPORTER.equals(etat);
    }

    /** Libelle de l'etat, avec les commandes en cours ou les BL semblables en cause. */
    public static String libelle(String etat, Collection<String> enCause) {
        if (DEJA_SAISI.equals(etat)) {
            return "Déjà saisi";
        }
        if (DEJA_IMPORTE.equals(etat)) {
            return "Déjà en commande en cours : " + String.join(", ", enCause);
        }
        if (SEMBLABLE_SAISI.equals(etat)) {
            return "Numéro semblable déjà saisi : " + String.join(", ", enCause);
        }
        return "À importer";
    }

    /** Message du refus a la creation du BL (garde « déjà été utilisé », attendu par l'ecran « Créer BL »). */
    public static String refusCreation(String numero, String blExistant, String commandeDuBl) {
        return "Ce numéro de BL (" + numero + ") a déjà été utilisé pour ce grossiste : bon de livraison " + blExistant
                + (commandeDuBl == null ? "" : " de la commande " + commandeDuBl)
                + ". Un numéro ne sert qu'à un seul BL non annulé.";
    }

    /** Message de la confirmation demandee a la creation quand un BL au numero semblable existe. */
    public static String questionSemblable(String numero, String blSemblable, String commandeDuBl) {
        return "Un BL au numéro semblable existe déjà chez ce grossiste : " + blSemblable
                + (commandeDuBl == null ? "" : " (commande " + commandeDuBl + ")") + ". Créer quand même le BL "
                + cleExacte(numero) + " ?";
    }

    /** La creation est-elle refusee ? Vrai si un des numeros de BL non annules du grossiste est le meme. */
    public static boolean creationRefusee(String numero, Collection<String> blNonAnnulesDuGrossiste) {
        return dejaPris(numero, blNonAnnulesDuGrossiste) != null;
    }

    /** Premier numero de BL non annule identique ({@link #memeNumero}), ou null. */
    public static String dejaPris(String numero, Collection<String> blNonAnnulesDuGrossiste) {
        for (String b : blNonAnnulesDuGrossiste) {
            if (memeNumero(numero, b)) {
                return b;
            }
        }
        return null;
    }

    /** Premier numero de BL non annule semblable ({@link #semblable}), ou null. */
    public static String semblableA(String numero, Collection<String> blNonAnnulesDuGrossiste) {
        for (String b : blNonAnnulesDuGrossiste) {
            if (semblable(numero, b)) {
                return b;
            }
        }
        return null;
    }

    /**
     * La creation peut-elle se faire ? Refusee si le meme numero est pris ; si seul un numero semblable existe, elle se
     * fait seulement apres confirmation.
     */
    public static boolean creationPermise(String numero, Collection<String> blNonAnnulesDuGrossiste,
            boolean confirmeSemblable) {
        if (creationRefusee(numero, blNonAnnulesDuGrossiste)) {
            return false;
        }
        return confirmeSemblable || semblableA(numero, blNonAnnulesDuGrossiste) == null;
    }

    /**
     * Creation en lot : pour chaque commande (grossiste, numero, dans l'ordre de la liste), la reference de la premiere
     * commande du meme grossiste et du MEME numero si elle la precede, sinon null. Seule la premiere est cochee
     * d'office ; la suivante serait refusee une fois la premiere creee.
     */
    public static List<String> doublons(List<String[]> grossisteNumeroReference) {
        Map<String, String> premiere = new HashMap<>();
        List<String> out = new ArrayList<>();
        for (String[] c : grossisteNumeroReference) {
            String cle = cleExacte(c[1]);
            if (cle == null) {
                out.add(null);
                continue;
            }
            String k = Objects.toString(c[0]) + "|" + cle;
            String p = premiere.putIfAbsent(k, c[2]);
            out.add(p);
        }
        return out;
    }
}
