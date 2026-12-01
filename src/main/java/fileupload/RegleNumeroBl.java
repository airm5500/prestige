package fileupload;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Regle du numero de BL, demande du 01/12 (mots de l'utilisateur : « on doit pouvoir importer le même BL parce que ce
 * n'est pas définitif […] le numéro de BL dans commande en cours est juste une information ; c'est à partir de création
 * de BL que l'unicité est demise »).
 * <ul>
 * <li>import : un numero porte par une commande en cours est une information ; il s'importe encore (decoche d'office,
 * pour eviter un double import par megarde). Seul un bon de livraison non annule du meme grossiste bloque ;</li>
 * <li>creation du BL (« Créer BL » et creation en lot) : un numero deja porte par un BL non annule du meme grossiste
 * est refuse ; de deux commandes en cours au meme numero, la premiere passee en BL reussit, la seconde est
 * refusee.</li>
 * </ul>
 * Les numeros se comparent par {@link NumeroBlImport#cle} (sans separateur ni casse, zeros de tete ignores pour un
 * numero tout en chiffres).
 */
public final class RegleNumeroBl {

    /** Etats de l'import en masse (codes inchanges ; DEJA_IMPORTE n'est plus bloquant). */
    public static final String A_IMPORTER = "A_IMPORTER";
    public static final String DEJA_IMPORTE = "DEJA_IMPORTE";
    public static final String DEJA_SAISI = "DEJA_SAISI";

    private RegleNumeroBl() {
    }

    /** Etat a l'import : un BL non annule l'emporte sur une commande en cours. */
    public static String etatImport(boolean blNonAnnule, boolean commandeEnCours) {
        if (blNonAnnule) {
            return DEJA_SAISI;
        }
        return commandeEnCours ? DEJA_IMPORTE : A_IMPORTER;
    }

    /** Le numero peut-il etre importe (une commande de plus) ? */
    public static boolean importable(String etat) {
        return A_IMPORTER.equals(etat) || DEJA_IMPORTE.equals(etat);
    }

    /** Coche d'office a l'analyse : seulement un numero nouveau. */
    public static boolean cocheParDefaut(String etat) {
        return A_IMPORTER.equals(etat);
    }

    /** Libelle de l'etat, avec les commandes en cours ou le BL en cause. */
    public static String libelle(String etat, Collection<String> commandesEnCours) {
        if (DEJA_SAISI.equals(etat)) {
            return "Déjà saisi";
        }
        if (DEJA_IMPORTE.equals(etat)) {
            return "Déjà en commande en cours : " + String.join(", ", commandesEnCours);
        }
        return "À importer";
    }

    /** Message du refus a la creation du BL (garde « déjà été utilisé », attendu par l'ecran « Créer BL »). */
    public static String refusCreation(String numero, String blExistant, String commandeDuBl) {
        return "Ce numéro de BL (" + numero + ") a déjà été utilisé pour ce grossiste : bon de livraison " + blExistant
                + (commandeDuBl == null ? "" : " de la commande " + commandeDuBl)
                + ". Un numéro ne sert qu'à un seul BL non annulé.";
    }

    /** La creation est-elle refusee ? Vrai si un des numeros de BL non annules du grossiste a la meme cle. */
    public static boolean creationRefusee(String numero, Collection<String> blNonAnnulesDuGrossiste) {
        return dejaPris(numero, blNonAnnulesDuGrossiste) != null;
    }

    /** Premier numero de BL non annule de meme cle, ou null. */
    public static String dejaPris(String numero, Collection<String> blNonAnnulesDuGrossiste) {
        String cle = NumeroBlImport.cle(numero);
        if (cle == null) {
            return null;
        }
        for (String b : blNonAnnulesDuGrossiste) {
            if (cle.equals(NumeroBlImport.cle(b))) {
                return b;
            }
        }
        return null;
    }

    /**
     * Creation en lot : pour chaque commande (grossiste, numero, dans l'ordre de la liste), la reference de la premiere
     * commande du meme grossiste et du meme numero si elle la precede, sinon null. Seule la premiere est cochee
     * d'office ; la suivante serait refusee une fois la premiere creee.
     */
    public static List<String> doublons(List<String[]> grossisteNumeroReference) {
        Map<String, String> premiere = new HashMap<>();
        List<String> out = new ArrayList<>();
        for (String[] c : grossisteNumeroReference) {
            String cle = NumeroBlImport.cle(c[1]);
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
