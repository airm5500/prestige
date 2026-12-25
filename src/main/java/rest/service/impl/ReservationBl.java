package rest.service.impl;

import java.util.List;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;

/**
 * Demandes mobiles 88 et 90 : regles de la reservation d'un BL en pointage, sans base. Le detenteur est le terminal :
 * sur un terminal partage, le BL passe d'un utilisateur a l'autre ; le meme utilisateur sur un autre terminal est un
 * autre detenteur. Un appareil vide n'est jamais « le meme terminal ».
 */
public final class ReservationBl {

    private static final Pattern EMPREINTE = Pattern.compile("[0-9a-fA-F]{64}");

    private ReservationBl() {
    }

    /** Signal vivant sur un BL ; {@code reserve} : il detient la reservation. */
    public static final class Present {
        final String utilisateurId;
        final String appareil;
        final boolean reserve;

        public Present(String utilisateurId, String appareil, boolean reserve) {
            this.utilisateurId = utilisateurId;
            this.appareil = appareil;
            this.reserve = reserve;
        }

        boolean est(String utilisateur, String app) {
            return memeTerminal(appareil, app)
                    || utilisateurId.equalsIgnoreCase(utilisateur) && memeAppareil(appareil, app);
        }

        /** Signal laisse sur ce terminal par un autre utilisateur : il est remplace quand le BL est accorde. */
        boolean remplacePar(String utilisateur, String app) {
            return memeTerminal(appareil, app) && !utilisateurId.equalsIgnoreCase(utilisateur);
        }
    }

    /** Appareil tel qu'il est enregistre : 80 caracteres au plus, sans espaces de bord. */
    public static String appareil(String brut) {
        return StringUtils.left(StringUtils.defaultString(brut).trim(), 80).trim();
    }

    static boolean memeAppareil(String a, String b) {
        return StringUtils.defaultString(a).equalsIgnoreCase(StringUtils.defaultString(b));
    }

    /** Deux appareils connus et egaux : une application qui n'envoie rien ne ressemble a aucune autre. */
    static boolean memeTerminal(String a, String b) {
        return StringUtils.isNotBlank(a) && memeAppareil(a, b);
    }

    /**
     * Rang du signal qui empeche ce terminal de reserver, -1 si la reservation est accordee. Le detenteur decide seul :
     * son terminal la prolonge, quel que soit l'utilisateur, tout autre est refuse. Sans detenteur, un autre terminal
     * encore present (application d'avant la demande 88) refuse aussi ; le plus ancien est montre.
     *
     * @param presents
     *            signaux de moins de 120 secondes, du plus ancien au plus recent
     */
    public static int bloquant(List<Present> presents, String utilisateur, String app) {
        for (int i = 0; i < presents.size(); i++) {
            if (presents.get(i).reserve) {
                return presents.get(i).est(utilisateur, app) ? -1 : i;
            }
        }
        for (int i = 0; i < presents.size(); i++) {
            if (!presents.get(i).est(utilisateur, app)) {
                return i;
            }
        }
        return -1;
    }

    /**
     * Ecriture refusee : la reservation vivante est celle d'un autre terminal. L'appareil vient du corps, sinon de
     * l'en-tete X-Appareil ; s'il est celui de la reservation, l'ecriture passe quel que soit l'utilisateur. Sans
     * appareil comparable, l'utilisateur decide : le detenteur est accepte, car il serait sinon bloque sur son propre
     * BL, tout autre est refuse.
     *
     * @param reservataire
     *            utilisateur detenteur, null sans reservation vivante
     */
    public static boolean ecritureRefusee(String reservataire, String appareilReserve, String utilisateur,
            String appareilCorps, String appareilEntete) {
        if (reservataire == null) {
            return false;
        }
        String corps = appareil(appareilCorps);
        if (!corps.isEmpty()) {
            return !memeTerminal(appareilReserve, corps);
        }
        /* l'en-tete est une empreinte : il ne se compare pas a l'identifiant du journal du terminal (T-XXXXXX) */
        String entete = appareil(appareilEntete);
        if (estEmpreinte(entete) && estEmpreinte(appareilReserve)) {
            return !memeTerminal(appareilReserve, entete);
        }
        return !reservataire.equalsIgnoreCase(utilisateur);
    }

    static boolean estEmpreinte(String app) {
        return app != null && EMPREINTE.matcher(app).matches();
    }

    /**
     * Message montre tel quel par l'application. Une empreinte sans nom ne dit rien a personne : « un autre appareil ».
     *
     * @param depuis
     *            yyyy-MM-ddTHH:mm:ss
     */
    public static String message(String nomUtilisateur, String nomAppareil, String app, String depuis) {
        String qui = StringUtils.defaultIfBlank(nomUtilisateur, "un autre utilisateur");
        String ou = StringUtils.isNotBlank(nomAppareil) ? "l'appareil " + nomAppareil
                : StringUtils.isBlank(app) || estEmpreinte(app) ? "un autre appareil" : "l'appareil " + app;
        return "Ce BL est déjà ouvert par " + qui + " sur " + ou + " depuis " + StringUtils.substring(depuis, 11, 16)
                + ".";
    }
}
