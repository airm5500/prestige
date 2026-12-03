package rest.service.ticketmonnaie;

/**
 * Retour du 03/12 : accord d'un responsable sans son mot de passe, la caisse restant ouverte au nom du caissier. Le
 * responsable scanne son badge RH ; le code PIN est demande en plus si le parametre {@code KEY_CONNEXION_BADGE_PIN}
 * vaut 1, comme a la connexion. Sans badge, il tape son identifiant et son code PIN (toujours demande). Regles pures,
 * sans base : le service ({@link TicketMonnaieAccordService}) fournit les faits lus.
 * <p>
 * Ordre des controles : responsable reconnu, puis code PIN, puis droit d'approuver, puis personne differente de
 * l'operateur. Le code est verifie avant le droit, pour qu'un essai sans code ne dise rien des droits d'un compte.
 */
public final class TicketMonnaieAccord {

    /** Moyen par lequel le responsable a ete reconnu, ecrit dans la trace. */
    public enum Moyen {
        BADGE("badge"), BADGE_PIN("badge + PIN"), IDENTIFIANT_PIN("identifiant + PIN");

        public final String libelle;

        Moyen(String libelle) {
            this.libelle = libelle;
        }
    }

    /** Raison d'un refus, ecrite dans la trace. */
    public enum Motif {
        BADGE_INCONNU, IDENTIFIANT_INCONNU, PIN_REQUIS, PIN_NON_DEFINI, PIN_FAUX, SANS_DROIT, MEME_PERSONNE,
        TROP_ESSAIS;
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
         * Un essai qui compte pour la limite d'essais : responsable inconnu ou code faux. Le code a taper n'est pas un
         * echec ; un responsable sans droit ou l'operateur lui-meme non plus (le secret etait juste).
         */
        public boolean echec() {
            return motif == Motif.BADGE_INCONNU || motif == Motif.IDENTIFIANT_INCONNU || motif == Motif.PIN_FAUX;
        }

        /** Un essai a tracer : tout refus, sauf le code encore a taper (etape normale, pas un refus). */
        public boolean aTracer() {
            return motif != Motif.PIN_REQUIS;
        }
    }

    private static final String AZERTY = "&é\"'(-è_çà";

    private TicketMonnaieAccord() {
    }

    /**
     * @param badge
     *            la lecture est un QR de badge (sinon un identifiant tape)
     * @param reconnu
     *            badge valide d'un compte actif, ou identifiant d'un compte actif
     * @param pinParametre
     *            {@code KEY_CONNEXION_BADGE_PIN} vaut 1 (sans effet sur l'identifiant : le code y est toujours demande)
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
    public static Decision decider(boolean badge, boolean reconnu, boolean pinParametre, boolean pinDefini, String pin,
            boolean pinJuste, boolean droit, boolean memePersonne) {
        boolean pinDemande = !badge || pinParametre;
        Moyen moyen = !badge ? Moyen.IDENTIFIANT_PIN : pinDemande ? Moyen.BADGE_PIN : Moyen.BADGE;
        if (!reconnu) {
            return new Decision(badge ? Motif.BADGE_INCONNU : Motif.IDENTIFIANT_INCONNU, moyen);
        }
        if (pinDemande) {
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

    /** Message montre dans l'ecran ; ne dit jamais si un identifiant existe. */
    public static String message(Decision d, String memePersonne) {
        if (d.accepte()) {
            return null;
        }
        boolean badge = d.moyen != Moyen.IDENTIFIANT_PIN;
        switch (d.motif) {
        case BADGE_INCONNU:
            return "Accord refusé : badge non reconnu.";
        case IDENTIFIANT_INCONNU:
            return "Accord refusé : identifiant ou code PIN incorrect.";
        case PIN_REQUIS:
            return badge ? "Badge reconnu : le responsable tape son code PIN." : "Le responsable tape son code PIN.";
        case PIN_NON_DEFINI:
            return "Accord refusé : ce responsable n'a pas défini de code PIN (Mon compte).";
        case PIN_FAUX:
            return badge ? "Accord refusé : code PIN incorrect." : "Accord refusé : identifiant ou code PIN incorrect.";
        case SANS_DROIT:
            return "Accord refusé : ce responsable n'a pas le droit d'approuver.";
        case MEME_PERSONNE:
            return memePersonne;
        default:
            return "Accord refusé : trop d'essais.";
        }
    }
}
