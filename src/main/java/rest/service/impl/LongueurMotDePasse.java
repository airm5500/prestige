package rest.service.impl;

import javax.persistence.EntityManager;

/**
 * Retour du 15/12 (plan du 15/12, point 2) : la longueur minimale des mots de passe est un parametre de l'officine
 * (KEY_MDP_LONGUEUR_MIN, ecran « Gestion des parametrages »), 8 par defaut. Elle vaut pour tous les chemins qui fixent
 * un mot de passe : Mon compte, mot de passe provisoire a la connexion, creation d'un utilisateur et reinitialisation
 * par un administrateur.
 * <p>
 * La cle ne contient pas « MOT_DE_PASSE » : ParametresSecrets la prendrait pour un secret (valeur masquee a l'ecran,
 * illisible). Une valeur absente, non entiere ou hors bornes vaut 8 ; l'ecran des parametres la refuse. Aucun mot de
 * passe n'est jamais trace ici.
 */
public final class LongueurMotDePasse {

    public static final String CLE = "KEY_MDP_LONGUEUR_MIN";
    public static final int DEFAUT = 8;
    public static final int MIN = 4;
    public static final int MAX = 64;

    private LongueurMotDePasse() {
    }

    /** Valeur brute du parametre convertie : entier de MIN a MAX, sinon DEFAUT. */
    public static int valeur(String brut) {
        Integer n = entier(brut);
        return n != null && n >= MIN && n <= MAX ? n : DEFAUT;
    }

    /** Refus d'une valeur saisie dans l'ecran des parametres ; null si elle convient. */
    public static String refusParametre(String brut) {
        Integer n = entier(brut);
        if (n == null || n < MIN || n > MAX) {
            return "La longueur minimale des mots de passe est un nombre entier de " + MIN + " à " + MAX
                    + " : rien n'est enregistré.";
        }
        return null;
    }

    /** Longueur en vigueur, lue en base (DEFAUT si le parametre manque ou est illisible). */
    public static int lire(EntityManager em) {
        try {
            Object v = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                    .setParameter(1, CLE).getSingleResult();
            return valeur(v == null ? null : String.valueOf(v));
        } catch (RuntimeException e) {
            return DEFAUT;
        }
    }

    /** Vrai si le mot de passe est trop court pour la longueur donnee (null compte comme vide). */
    public static boolean tropCourt(String motDePasse, int longueur) {
        return motDePasse == null || motDePasse.length() < longueur;
    }

    /** Message de refus d'un mot de passe trop court. */
    public static String message(int longueur) {
        return "Le mot de passe doit compter au moins " + longueur + " caractères";
    }

    private static Integer entier(String brut) {
        if (brut == null) {
            return null;
        }
        String t = brut.trim();
        if (!t.matches("\\d{1,3}")) {
            return null;
        }
        return Integer.valueOf(t);
    }
}
