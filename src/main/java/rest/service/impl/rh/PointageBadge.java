package rest.service.impl.rh;

/**
 * Plan du 29/11, point 11 : pointage par badge depuis la page de connexion (bouton « Pointage », lecteur de
 * codes-barres branche au poste). Regles pures, verifiees par PointageBadgeCoherenceTest.
 *
 * <ul>
 * <li>lecture : le QR du badge ({@code PRESTIGE-BADGE|1|numero|login|secret}, secret verifie) ou le code-barres du
 * badge (le numero seul : lettres, chiffres, tirets, 40 au plus). Une douchette reglee en clavier americain sur un
 * poste AZERTY tape la rangee du haut sans Maj (&amp; e " ' ...) et inverse A/Q, Z/W, M : le numero est remis en ordre
 * ;</li>
 * <li>memes regles que le pointage par telephone : rien n'est enregistre moins de 2 minutes apres le dernier pointage
 * de l'employe ; le sens est l'inverse du dernier pointage des 16 dernieres heures (entree s'il n'y en a pas).</li>
 * </ul>
 */
public final class PointageBadge {

    private PointageBadge() {
    }

    public static final int DOUBLON_MINUTES = 2;
    public static final int FENETRE_HEURES = 16;
    static final String NUMERO = "[A-Za-z0-9-]{1,40}";
    /** rangee du haut d'un AZERTY tapee par une douchette en QWERTY (meme table que util.BadgeQr) */
    static final String TOUCHES_US = "1234567890-_|aqzwmAQZWM";
    static final String TOUCHES_FR = "&é\"'(-è_çà)°µqawz,QAWZ?";
    /** caracteres qui ne sont jamais dans un numero de badge : leur presence signale la douchette en QWERTY */
    static final String SIGNES_QWERTY = "&é\"'(è_çà)";

    /** Ce qui a ete lu : le numero du badge, et pour un QR le login et le secret. */
    public static final class Lecture {
        public final String numero;
        public final String login;
        public final String secret;
        /**
         * Code-barres seulement : l'autre lecture possible (douchette en QWERTY ou non), ou null. Un numero dont le
         * seul chiffre est 6 se lit « - » en QWERTY et reste un numero valable : le serveur essaie les deux.
         */
        public final String autre;

        Lecture(String numero, String login, String secret) {
            this(numero, login, secret, null);
        }

        Lecture(String numero, String login, String secret, String autre) {
            this.numero = numero;
            this.login = login;
            this.secret = secret;
            this.autre = autre;
        }

        public boolean qr() {
            return secret != null;
        }
    }

    /** La lecture de la douchette, ou null si ce n'est ni un QR de badge ni un numero de badge. */
    public static Lecture lire(String brut) {
        if (brut == null || brut.trim().isEmpty()) {
            return null;
        }
        String v = brut.trim();
        String[] c = util.BadgeQr.champs(v);
        if (c != null) {
            return c[0].matches(NUMERO) ? new Lecture(c[0], c[1], c[2]) : null;
        }
        if (v.toUpperCase().startsWith(util.BadgeQr.PREFIXE) || v.startsWith(util.BadgeQr.PREFIXE_QWERTY)
                || v.startsWith(util.BadgeQr.PREFIXE_QWERTY_MAJ)) {
            /* un QR de badge mal lu n'est pas pris pour un numero */
            return null;
        }
        String n = depuisQwerty(v);
        String converti = convertir(v);
        String autre = n.equals(v) ? converti : v;
        autre = autre.equals(n) || !autre.matches(NUMERO) ? null : autre;
        if (!n.matches(NUMERO)) {
            return autre == null ? null : new Lecture(autre, null, null);
        }
        return new Lecture(n, null, null, autre);
    }

    /** Numero tape par une douchette en QWERTY sur un AZERTY : remis en chiffres et tirets. */
    static String depuisQwerty(String v) {
        boolean qwerty = false;
        for (char x : v.toCharArray()) {
            if (SIGNES_QWERTY.indexOf(x) >= 0) {
                qwerty = true;
                break;
            }
        }
        return qwerty ? convertir(v) : v;
    }

    /** Chaque touche tapee en QWERTY remise a sa place. */
    static String convertir(String v) {
        StringBuilder b = new StringBuilder(v.length());
        for (char x : v.toCharArray()) {
            int i = TOUCHES_FR.indexOf(x);
            b.append(i < 0 ? x : TOUCHES_US.charAt(i));
        }
        return b.toString();
    }

    /** Sens du pointage : l'inverse du dernier pointage de la fenetre (null : aucun), entree sinon. */
    public static String sensSuivant(String dernier) {
        return AnalysePresence.ENTREE.equals(dernier) ? AnalysePresence.SORTIE : AnalysePresence.ENTREE;
    }

    /**
     * Decision a partir du dernier pointage de l'employe (le plus recent par horodatage, null s'il n'y en a pas) : null
     * si ce dernier date de moins de 2 minutes (ou est a venir : doublon) ; sinon le sens du nouveau pointage, inverse
     * du dernier s'il date de moins de 16 heures, entree sinon. Memes regles que le pointage par telephone.
     */
    public static String decider(java.time.LocalDateTime dernier, String dernierSens, java.time.LocalDateTime t) {
        if (dernier != null && dernier.isAfter(t.minusMinutes(DOUBLON_MINUTES))) {
            return null;
        }
        return sensSuivant(dernier != null && !dernier.isBefore(t.minusHours(FENETRE_HEURES)) ? dernierSens : null);
    }

    /** Message affiche apres le pointage. */
    public static String message(String sens, String heure, String nom) {
        return (AnalysePresence.ENTREE.equals(sens) ? "Entrée" : "Sortie") + " enregistrée à " + heure
                + (nom == null || nom.trim().isEmpty() ? "" : " pour " + nom.trim()) + ".";
    }
}
