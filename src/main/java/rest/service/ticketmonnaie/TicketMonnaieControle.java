package rest.service.ticketmonnaie;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/**
 * Plan du 04/12, point 2 : code de controle du ticket monnaie papier. Regles seules (aucune base), verifiees par
 * TicketMonnaieControleCoherenceTest.
 * <ul>
 * <li>Chaque ticket papier porte un code a 4 chiffres, tire au hasard a l'impression qui le remet au client (premiere
 * impression, ou DUPLICATA du menu « Tickets monnaie » apres l'accord d'un responsable, qui remplace l'ancien code).
 * Aucun ecran ne l'affiche, aucune API ne le renvoie, aucun journal ne l'ecrit.</li>
 * <li>Seule une empreinte salee (PBKDF2, sel propre au ticket, numero du ticket compris) est gardee en base : le code
 * ne se relit pas, il se verifie.</li>
 * <li>Rembourser exige le numero et le code, tapes ou scannes (le code-barres du ticket porte les deux : numero suivi
 * des 4 chiffres).</li>
 * <li>Apres {@link #ESSAIS_MAX} codes faux, le code est bloque : il faut un DUPLICATA (accord d'un responsable), qui
 * donne un nouveau code et remet le compteur a 0. Un remboursement accepte remet aussi le compteur a 0.</li>
 * <li>Ticket emis avant la mise en service (controle non requis) : comportement d'avant, sans code (decision a prendre,
 * plan du 04/12).</li>
 * </ul>
 */
public final class TicketMonnaieControle {

    /** Codes faux acceptes avant blocage. */
    public static final int ESSAIS_MAX = 5;
    /** Iterations PBKDF2 en service : quelques millisecondes par verification. */
    public static final int ITERATIONS = 20000;
    /** Numero du ticket : TM + aaMMjj + rang du jour sur 4 chiffres (TicketMonnaieService.numero). */
    private static final Pattern SCAN = Pattern.compile("^(TM[0-9]{10})([0-9]{4})$");
    /** Rangee des chiffres d'un clavier AZERTY sans majuscule : 1234567890. */
    private static final String AZERTY = "&é\"'(-è_çà";
    private static final SecureRandom HASARD = new SecureRandom();

    public static final String REFUS_ABSENT = "Saisissez ou scannez le code de contrôle imprimé sur le ticket du client.";
    public static final String REFUS_FORMAT = "Le code de contrôle a 4 chiffres.";
    public static final String REFUS_FAUX = "Code de contrôle faux.";
    public static final String REFUS_NON_IMPRIME = "Ce ticket n'a pas de code de contrôle imprimé : réimprimez-le"
            + " (DUPLICATA, accord d'un responsable).";
    public static final String REFUS_BLOQUE = "Code de contrôle bloqué après " + ESSAIS_MAX + " essais faux :"
            + " réimprimez le ticket (DUPLICATA, accord d'un responsable).";

    /** Resultat de la verification. */
    public enum Verdict {
        /** ticket d'avant la mise en service : pas de code (comportement d'avant) */
        SANS_CODE(true, false),
        /** code juste */
        JUSTE(true, false),
        /** code non saisi */
        ABSENT(false, false),
        /** saisie qui n'est pas 4 chiffres : refusee sans compter d'essai */
        FORMAT(false, false),
        /** aucun code imprime (jamais imprime, ou impression en echec) */
        NON_IMPRIME(false, false),
        /** trop d'essais faux */
        BLOQUE(false, false),
        /** code faux : un essai de plus */
        FAUX(false, true);

        public final boolean accepte;
        public final boolean compteEssai;

        Verdict(boolean accepte, boolean compteEssai) {
            this.accepte = accepte;
            this.compteEssai = compteEssai;
        }
    }

    private TicketMonnaieControle() {
    }

    /** Nouveau code, 0000 a 9999. */
    public static String nouveauCode() {
        return String.format("%04d", HASARD.nextInt(10000));
    }

    public static String nouveauSel() {
        byte[] s = new byte[16];
        HASARD.nextBytes(s);
        return Base64.getEncoder().encodeToString(s);
    }

    public static String empreinte(String sel, String numero, String code) {
        return empreinte(sel, numero, code, ITERATIONS);
    }

    static String empreinte(String sel, String numero, String code, int iterations) {
        char[] entree = (String.valueOf(numero).trim().toUpperCase() + ":" + code).toCharArray();
        PBEKeySpec spec = new PBEKeySpec(entree, Base64.getDecoder().decode(sel), iterations, 256);
        try {
            byte[] h = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
            StringBuilder sb = new StringBuilder();
            for (byte b : h) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException("PBKDF2 indisponible", e);
        } finally {
            spec.clearPassword();
            java.util.Arrays.fill(entree, '\0');
        }
    }

    /** Comparaison a temps constant ; faux si un element manque. */
    static boolean juste(String sel, String empreinte, String numero, String code, int iterations) {
        if (sel == null || empreinte == null || code == null) {
            return false;
        }
        return MessageDigest.isEqual(
                empreinte(sel, numero, code, iterations).getBytes(java.nio.charset.StandardCharsets.US_ASCII),
                empreinte.getBytes(java.nio.charset.StandardCharsets.US_ASCII));
    }

    /**
     * Saisie du code : espaces retires, rangee du haut d'un clavier AZERTY lue comme des chiffres (douchette en AZERTY)
     * ; null si vide.
     */
    public static String normaliser(String saisie) {
        if (saisie == null) {
            return null;
        }
        StringBuilder sb = new StringBuilder();
        for (char c : saisie.trim().toCharArray()) {
            int i = AZERTY.indexOf(c);
            if (!Character.isWhitespace(c)) {
                sb.append(i < 0 ? c : (char) ('0' + (i + 1) % 10));
            }
        }
        return sb.length() == 0 ? null : sb.toString();
    }

    /**
     * Lecture du code-barres du ticket : « numero + code » (TM + 14 chiffres) donne {numero, code} ; toute autre saisie
     * est un numero seul {saisie, null}.
     */
    public static String[] lireScan(String saisie) {
        String s = normaliser(saisie);
        if (s == null) {
            return new String[] { null, null };
        }
        s = s.toUpperCase();
        Matcher m = SCAN.matcher(s);
        return m.matches() ? new String[] { m.group(1), m.group(2) } : new String[] { s, null };
    }

    /** Contenu du code-barres imprime : numero suivi du code. */
    public static String scan(String numero, String code) {
        return numero + code;
    }

    /**
     * Verification du code saisi pour un remboursement.
     *
     * @param requis
     *            ticket emis depuis la mise en service du code
     * @param echecs
     *            codes faux deja tapes depuis le dernier code imprime
     */
    public static Verdict verifier(boolean requis, String sel, String empreinte, int echecs, String numero,
            String saisie) {
        return verifier(requis, sel, empreinte, echecs, numero, saisie, ITERATIONS);
    }

    static Verdict verifier(boolean requis, String sel, String empreinte, int echecs, String numero, String saisie,
            int iterations) {
        if (!requis) {
            return Verdict.SANS_CODE;
        }
        if (sel == null || empreinte == null) {
            return Verdict.NON_IMPRIME;
        }
        if (echecs >= ESSAIS_MAX) {
            return Verdict.BLOQUE;
        }
        String code = normaliser(saisie);
        if (code == null) {
            return Verdict.ABSENT;
        }
        if (!code.matches("[0-9]{4}")) {
            return Verdict.FORMAT;
        }
        return juste(sel, empreinte, numero, code, iterations) ? Verdict.JUSTE : Verdict.FAUX;
    }

    /** Ce que porte une impression du ticket monnaie. */
    public enum Impression {
        /** ticket d'avant la mise en service : pas de ligne de code (comme avant) */
        SANS_LIGNE,
        /** nouveau code tire, imprime en clair et dans le code-barres, empreinte enregistree */
        TIRER,
        /** apercu d'une impression qui tirerait un code : « **** » */
        MASQUE,
        /** reimpression de vente (DUPLICATA sans accord) : « voir l'original » */
        SUR_ORIGINAL
    }

    /**
     * Code a imprimer : un code n'est tire qu'a l'impression qui le remet au client (premiere impression sans code deja
     * pose, ou DUPLICATA du menu avec accord), jamais a l'apercu ni a une reimpression de vente.
     *
     * @param duplicata
     *            reimpression (vente, menu) ou impression deja faite
     * @param nouveauCode
     *            DUPLICATA du menu « Tickets monnaie », apres l'accord d'un responsable
     * @param dejaPose
     *            une empreinte existe deja
     */
    public static Impression impression(boolean requis, boolean apercu, boolean duplicata, boolean nouveauCode,
            boolean dejaPose) {
        if (!requis) {
            return Impression.SANS_LIGNE;
        }
        boolean remet = nouveauCode || (!duplicata && !dejaPose);
        if (!remet) {
            return Impression.SUR_ORIGINAL;
        }
        return apercu ? Impression.MASQUE : Impression.TIRER;
    }

    /** Message de l'ecran ; jamais le code. */
    public static String message(Verdict v, int echecsApres) {
        switch (v) {
        case ABSENT:
            return REFUS_ABSENT;
        case FORMAT:
            return REFUS_FORMAT;
        case NON_IMPRIME:
            return REFUS_NON_IMPRIME;
        case BLOQUE:
            return REFUS_BLOQUE;
        case FAUX:
            return echecsApres >= ESSAIS_MAX ? REFUS_BLOQUE
                    : REFUS_FAUX + " Essais restants : " + (ESSAIS_MAX - echecsApres) + ".";
        default:
            return null;
        }
    }
}
