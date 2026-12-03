package rest.service.ticketmonnaie;

/**
 * Retour du 03/12 : accord d'un responsable sans son mot de passe, la caisse restant ouverte au nom du caissier. Le
 * responsable scanne son badge RH ; le code PIN est demande en plus si le parametre {@code KEY_CONNEXION_BADGE_PIN}
 * vaut 1, comme a la connexion. Sans badge, il tape seulement son code PIN : le code est unique (refuse a
 * l'enregistrement s'il est deja pris), il dit donc a qui il appartient. Regles pures, sans base : le service
 * ({@link TicketMonnaieAccordService}) fournit les faits lus.
 * <p>
 * Ordre des controles : responsable reconnu, puis code PIN, puis droit d'approuver, puis personne differente de
 * l'operateur. Le code est verifie avant le droit, pour qu'un essai sans code ne dise rien des droits d'un compte.
 */
public final class TicketMonnaieAccord {

    /** Moyen par lequel le responsable a ete reconnu, ecrit dans la trace. */
    public enum Moyen {
        BADGE("badge"), BADGE_PIN("badge + PIN"), PIN("code PIN"),
        /** anciennes traces seulement : l'identifiant n'est plus accepte */
        IDENTIFIANT_PIN("identifiant + PIN");

        public final String libelle;

        Moyen(String libelle) {
            this.libelle = libelle;
        }
    }

    /** Raison d'un refus, ecrite dans la trace. */
    public enum Motif {
        BADGE_INCONNU, PIN_INCONNU, PIN_PARTAGE, PIN_REQUIS, PIN_NON_DEFINI, PIN_FAUX, SANS_DROIT, MEME_PERSONNE,
        TROP_ESSAIS,
        /** anciennes traces seulement : l'identifiant n'est plus accepte */
        IDENTIFIANT_INCONNU;
    }

    /** Issue d'un essai d'accord. */
    public static final class Decision {

        public final Motif motif;
        public final Moyen moyen;

        Decision(Motif motif, Moyen moyen) {
            this.motif = motif;
            this.moyen = moyen;
        }

        public boolean accepte() {
            return motif == null;
        }

        /**
         * Un essai qui compte pour la limite d'essais : badge inconnu, code inconnu ou code faux. Le code a taper n'est
         * pas un echec ; un code commun a plusieurs comptes, un responsable sans droit ou l'operateur lui-meme non plus
         * (le secret etait juste).
         */
        public boolean echec() {
            return motif == Motif.BADGE_INCONNU || motif == Motif.IDENTIFIANT_INCONNU || motif == Motif.PIN_INCONNU
                    || motif == Motif.PIN_FAUX;
        }

        /** Un essai a tracer : tout refus, sauf le code encore a taper (etape normale, pas un refus). */
        public boolean aTracer() {
            return motif != Motif.PIN_REQUIS;
        }
    }

    private static final String AZERTY = "&é\"'(-è_çà";

    private TicketMonnaieAccord() {
    }

    /** Moyen d'un essai : code PIN seul (sans badge), ou badge suivi du code si le parametre le demande. */
    public static Moyen moyen(boolean parPin, boolean pinParametre) {
        return parPin ? Moyen.PIN : pinParametre ? Moyen.BADGE_PIN : Moyen.BADGE;
    }

    /**
     * Accord par badge.
     *
     * @param reconnu
     *            badge valide d'un compte actif
     * @param pinParametre
     *            {@code KEY_CONNEXION_BADGE_PIN} vaut 1
     * @param pinDefini
     *            le responsable a defini son code PIN
     * @param pin
     *            code tape, deja ramene aux chiffres ({@link #pin}) ; null ou vide s'il n'est pas tape
     * @param pinJuste
     *            le code tape est le sien (lu seulement s'il est defini et tape)
     * @param droit
     *            le responsable a le droit d'approuver
     * @param memePersonne
     *            le responsable est l'operateur connecte
     */
    public static Decision deciderBadge(boolean reconnu, boolean pinParametre, boolean pinDefini, String pin,
            boolean pinJuste, boolean droit, boolean memePersonne) {
        Moyen moyen = moyen(false, pinParametre);
        if (!reconnu) {
            return new Decision(Motif.BADGE_INCONNU, moyen);
        }
        if (pinParametre) {
            if (!pinDefini) {
                return new Decision(Motif.PIN_NON_DEFINI, moyen);
            }
            if (pin == null || pin.isEmpty()) {
                return new Decision(Motif.PIN_REQUIS, moyen);
            }
            if (!pinJuste) {
                return new Decision(Motif.PIN_FAUX, moyen);
            }
        }
        return suite(droit, memePersonne, moyen);
    }

    /**
     * Accord par le code PIN seul, sans badge.
     *
     * @param pin
     *            code tape, deja ramene aux chiffres ({@link #pin}) ; null ou vide s'il n'est pas tape
     * @param titulaires
     *            nombre de comptes actifs dont c'est le code : 0 (code inconnu ou mal forme), 1 (le titulaire), plus
     *            (code commun, d'avant la regle d'unicite)
     * @param droit
     *            le titulaire unique a le droit d'approuver
     * @param memePersonne
     *            le titulaire unique est l'operateur connecte
     */
    public static Decision deciderPin(String pin, int titulaires, boolean droit, boolean memePersonne) {
        if (pin == null || pin.isEmpty()) {
            return new Decision(Motif.PIN_REQUIS, Moyen.PIN);
        }
        if (titulaires <= 0) {
            return new Decision(Motif.PIN_INCONNU, Moyen.PIN);
        }
        if (titulaires > 1) {
            return new Decision(Motif.PIN_PARTAGE, Moyen.PIN);
        }
        return suite(droit, memePersonne, Moyen.PIN);
    }

    private static Decision suite(boolean droit, boolean memePersonne, Moyen moyen) {
        if (!droit) {
            return new Decision(Motif.SANS_DROIT, moyen);
        }
        if (memePersonne) {
            return new Decision(Motif.MEME_PERSONNE, moyen);
        }
        return new Decision(null, moyen);
    }

    /**
     * Code tape ramene aux chiffres : la rangee du haut d'un clavier AZERTY sans Maj (&amp; e " ' ( - e _ c a) vaut 1 a
     * 0, comme a la page de connexion. Null si rien n'est tape.
     */
    public static String pin(String tape) {
        if (tape == null) {
            return null;
        }
        StringBuilder sb = new StringBuilder();
        for (char c : tape.trim().toCharArray()) {
            int i = AZERTY.indexOf(c);
            sb.append(i < 0 ? c : (char) ('0' + (i + 1) % 10));
        }
        return sb.length() == 0 ? null : sb.toString();
    }

    /** Message montre dans l'ecran ; ne dit jamais a qui appartient un code. */
    public static String message(Decision d, String memePersonne) {
        if (d.accepte()) {
            return null;
        }
        switch (d.motif) {
        case BADGE_INCONNU:
            return "Accord refusé : badge non reconnu.";
        case PIN_REQUIS:
            return d.moyen == Moyen.PIN ? "Le responsable scanne son badge ou tape son code PIN."
                    : "Badge reconnu : le responsable tape son code PIN.";
        case PIN_NON_DEFINI:
            return "Accord refusé : ce responsable n'a pas défini de code PIN (Mon compte).";
        case PIN_INCONNU:
        case PIN_FAUX:
        case IDENTIFIANT_INCONNU:
            return "Accord refusé : code PIN incorrect.";
        case PIN_PARTAGE:
            return "Accord refusé : ce code PIN est commun à plusieurs comptes. Son titulaire scanne son badge,"
                    + " ou change son code (Mon compte).";
        case SANS_DROIT:
            return "Accord refusé : ce responsable n'a pas le droit d'approuver.";
        case MEME_PERSONNE:
            return memePersonne;
        default:
            return "Accord refusé : trop d'essais.";
        }
    }
}
