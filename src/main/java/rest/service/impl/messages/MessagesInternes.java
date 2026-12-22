package rest.service.impl.messages;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * 15/12 : regles des messages entre collegues et des toasts (onglet « Messages » de « Tâches en attente »), sans base :
 * duree des toasts, texte d'un message, destinataires d'un groupe, droit de voir les echanges d'un autre.
 * <p>
 * Le texte d'un message n'est jamais journalise : aucune methode d'ici ne l'ecrit ailleurs que dans sa valeur de
 * retour.
 */
public final class MessagesInternes {

    /** Parametre de la duree d'affichage des toasts, en secondes. */
    public static final String CLE_DUREE = "KEY_NOTIFICATION_DUREE_TOAST";
    public static final int DUREE_DEFAUT = 45;
    /** 0 : le toast reste jusqu'a ce qu'on le ferme ou le clique. */
    public static final int DUREE_MIN = 0;
    public static final int DUREE_MAX = 600;
    /** Longueur maximale d'un message (colonne texte). */
    public static final int LONGUEUR_MAX = 1000;
    /** Longueur d'un nom de groupe (colonne nom). */
    public static final int NOM_GROUPE_MAX = 80;
    /** Extrait montre dans un toast. */
    public static final int EXTRAIT_TOAST = 200;
    /** Demande mobile 87 : debut du dernier message montre dans la liste des conversations. */
    public static final int EXTRAIT_CONVERSATION = 80;
    /** Taches signalees par toast : creees depuis au plus ce nombre d'heures. */
    public static final int FENETRE_TACHES_HEURES = 24;

    private MessagesInternes() {
    }

    /** Duree lue en base : entier de DUREE_MIN a DUREE_MAX, sinon DUREE_DEFAUT (absent, texte, hors bornes). */
    public static int duree(String brut) {
        Integer n = entier(brut);
        return n != null && n >= DUREE_MIN && n <= DUREE_MAX ? n : DUREE_DEFAUT;
    }

    /** Refus d'une duree saisie dans l'ecran des parametres ; null si elle convient (rien n'est enregistre sinon). */
    public static String refusDuree(String brut) {
        Integer n = entier(brut);
        if (n == null || n < DUREE_MIN || n > DUREE_MAX) {
            return "La durée des toasts est un nombre entier de secondes, de " + DUREE_MIN
                    + " (jusqu'à la fermeture) à " + DUREE_MAX + " : rien n'est enregistré.";
        }
        return null;
    }

    private static Integer entier(String brut) {
        if (brut == null) {
            return null;
        }
        String t = brut.trim();
        if (!t.matches("\\d{1,4}")) {
            return null;
        }
        return Integer.valueOf(t);
    }

    /** Texte d'un message tel qu'il est enregistre : espaces de bord retires ; null s'il est vide. */
    public static String texte(String brut) {
        if (brut == null) {
            return null;
        }
        String t = brut.replace("\r\n", "\n").trim();
        return t.isEmpty() ? null : t;
    }

    /** Refus d'un texte (vide ou trop long) ; null s'il convient. */
    public static String refusTexte(String brut) {
        String t = texte(brut);
        if (t == null) {
            return "Le message est vide : rien n'est envoyé.";
        }
        if (t.codePointCount(0, t.length()) > LONGUEUR_MAX) {
            return "Le message dépasse " + LONGUEUR_MAX + " caractères : rien n'est envoyé.";
        }
        return null;
    }

    /** Nom de groupe enregistre (espaces reduits) ; null s'il est vide. */
    public static String nomGroupe(String brut) {
        if (brut == null) {
            return null;
        }
        String t = brut.trim().replaceAll("\\s+", " ");
        return t.isEmpty() ? null : t;
    }

    /** Refus d'un nom de groupe ; null s'il convient. */
    public static String refusNomGroupe(String brut) {
        String t = nomGroupe(brut);
        if (t == null) {
            return "Donnez un nom au groupe.";
        }
        if (t.length() > NOM_GROUPE_MAX) {
            return "Le nom du groupe dépasse " + NOM_GROUPE_MAX + " caractères.";
        }
        return null;
    }

    /** Extrait d'un texte pour un toast : au plus EXTRAIT_TOAST caracteres, points de suspension si coupe. */
    public static String extrait(String texte) {
        if (texte == null) {
            return "";
        }
        if (texte.codePointCount(0, texte.length()) <= EXTRAIT_TOAST) {
            return texte;
        }
        int fin = texte.offsetByCodePoints(0, EXTRAIT_TOAST - 1);
        return texte.substring(0, fin) + "…";
    }

    /**
     * Demande mobile 87 : les 80 premiers points de code du dernier message d'une conversation, suivis de « … » si le
     * message est plus long. Un emoji n'est jamais coupe en deux.
     */
    public static String extraitConversation(String texte) {
        if (texte == null) {
            return "";
        }
        if (texte.codePointCount(0, texte.length()) <= EXTRAIT_CONVERSATION) {
            return texte;
        }
        return texte.substring(0, texte.offsetByCodePoints(0, EXTRAIT_CONVERSATION)) + "…";
    }

    /**
     * Destinataires d'un envoi : les membres donnes, actifs seulement, sans l'expediteur, chacun une seule fois, dans
     * l'ordre donne. Un message a un collegue passe par la meme regle (liste d'un seul membre).
     */
    public static List<String> destinataires(Collection<String> membres, String expediteur, Set<String> actifs) {
        Set<String> vus = new LinkedHashSet<>();
        if (membres != null) {
            for (String m : membres) {
                if (m != null && !m.equals(expediteur) && actifs != null && actifs.contains(m)) {
                    vus.add(m);
                }
            }
        }
        return new ArrayList<>(vus);
    }

    /**
     * Droit de lire les echanges de l'utilisateur « de » : soi-meme toujours ; ceux d'un autre, seulement pour le
     * pharmacien, l'administrateur et le super administrateur (voitTout).
     */
    public static boolean peutVoir(String moi, String de, boolean voitTout) {
        if (moi == null) {
            return false;
        }
        return de == null || de.isEmpty() || de.equals(moi) || voitTout;
    }

    /** Clef d'un destinataire choisi a l'ecran : « u:<id> » (collegue) ou « g:<id> » (groupe). */
    public static String[] clef(String brut) {
        if (brut == null || brut.length() < 3 || brut.charAt(1) != ':') {
            return null;
        }
        char t = brut.charAt(0);
        String id = brut.substring(2).trim();
        if ((t != 'u' && t != 'g') || id.isEmpty() || id.length() > 40) {
            return null;
        }
        return new String[] { String.valueOf(t), id };
    }
}
