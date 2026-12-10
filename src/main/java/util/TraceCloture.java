package util;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Trace des envois de cloture de vente (support du 09/12, moaye) : savoir D'OU vient une seconde demande de cloture.
 *
 * <p>
 * Chaque envoi de l'ecran porte un identifiant tire au hasard, son numero d'envoi pour la vente et ce qui l'a declenche
 * (evenement du navigateur et chaine d'appels de l'ecran). Le serveur garde le dernier envoi ACCEPTE de chaque vente ;
 * quand une seconde demande arrive sur une vente deja encaissee, les deux envois sont compares :
 * <ul>
 * <li>meme identifiant : la meme requete est arrivee deux fois, l'ecran n'a envoye qu'une fois - c'est le navigateur ou
 * le poste qui a renvoye ;</li>
 * <li>identifiants differents : l'ecran a envoye deux fois, et le declencheur du second dit par quel chemin.</li>
 * </ul>
 *
 * <p>
 * Rien de nominatif : ni client, ni montant, ni produit. La memoire est bornee (les {@value #CAPACITE} dernieres
 * ventes) et se perd au redemarrage : une premiere demande inconnue est alors dite telle quelle.
 */
public final class TraceCloture {

    static final int CAPACITE = 2000;
    private static final int LONGUEUR_MAX = 300;
    private static final DateTimeFormatter HEURE = DateTimeFormatter.ofPattern("HH:mm:ss.SSS")
            .withZone(ZoneId.systemDefault());

    private static final Map<String, Envoi> DERNIERS = new LinkedHashMap<String, Envoi>(256, 0.75f, true) {
        private static final long serialVersionUID = 1L;

        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Envoi> plusAncien) {
            return size() > CAPACITE;
        }
    };

    private TraceCloture() {
    }

    /** Un envoi de cloture tel que l'ecran l'a decrit, et l'heure ou le serveur l'a recu. */
    public static final class Envoi {
        final String essai;
        final Integer numero;
        final String declencheur;
        final long recuMs;

        public Envoi(String essai, Integer numero, String declencheur, long recuMs) {
            this.essai = propre(essai);
            this.numero = numero;
            this.declencheur = propre(declencheur);
            this.recuMs = recuMs;
        }

        public String getEssai() {
            return essai;
        }

        public Integer getNumero() {
            return numero;
        }

        public String getDeclencheur() {
            return declencheur;
        }

        public long getRecuMs() {
            return recuMs;
        }

        String decrire() {
            return (essai.isEmpty() ? "sans identifiant" : essai) + " #" + (numero == null ? "?" : numero) + " ["
                    + (declencheur.isEmpty() ? "declencheur inconnu" : declencheur) + "] recu a "
                    + HEURE.format(Instant.ofEpochMilli(recuMs));
        }
    }

    /** Texte venu du poste : une ligne, sans caracteres de controle, longueur bornee. */
    static String propre(String texte) {
        if (texte == null) {
            return "";
        }
        String une = texte.replaceAll("[\\p{Cntrl}]", " ").trim();
        return une.length() > LONGUEUR_MAX ? une.substring(0, LONGUEUR_MAX) : une;
    }

    /** Envoi accepte (la vente n'etait pas encore encaissee) : il devient la reference de la vente. */
    public static void noter(String venteId, Envoi envoi) {
        if (venteId == null || envoi == null) {
            return;
        }
        synchronized (DERNIERS) {
            DERNIERS.put(venteId, envoi);
        }
    }

    /** Dernier envoi accepte de la vente, ou {@code null} s'il n'est pas (ou plus) connu. */
    public static Envoi dernier(String venteId) {
        if (venteId == null) {
            return null;
        }
        synchronized (DERNIERS) {
            return DERNIERS.get(venteId);
        }
    }

    /**
     * Categorie de l'origine, courte et sans identifiant : elle entre dans le message de l'evenement du support, qui
     * regroupe les occurrences par message et garde le contenu de la PREMIERE (retour de Codex, point 11). Une
     * categorie par evenement : chaque evenement montre une origine qui vaut pour toutes ses occurrences.
     */
    public static String categorie(Envoi premier, Envoi second) {
        if (second == null || second.essai.isEmpty()) {
            return "sans trace";
        }
        if (premier == null) {
            return "premier envoi inconnu";
        }
        if (premier.essai.isEmpty()) {
            return "premier envoi sans trace";
        }
        return premier.essai.equals(second.essai) ? "renvoi du navigateur" : "second envoi de l'ecran";
    }

    /** Conclusion sur l'origine de la seconde demande. */
    public static String conclure(Envoi premier, Envoi second) {
        if (second == null || second.essai.isEmpty()) {
            return "seconde demande sans trace (ecran d'une version anterieure ?)";
        }
        if (premier == null) {
            return "premier envoi inconnu du serveur (redemarrage depuis la cloture ?)";
        }
        /* retour de Codex (point 11) : premier envoi venu d'un ecran sans trace, on ne peut rien comparer */
        if (premier.essai.isEmpty()) {
            return "premier envoi sans trace (ecran d'une version anterieure ?), second declenche par "
                    + (second.declencheur.isEmpty() ? "un chemin inconnu" : second.declencheur);
        }
        if (premier.essai.equals(second.essai)) {
            return "meme envoi recu deux fois : l'ecran n'a envoye qu'une fois, la requete a ete renvoyee par le"
                    + " navigateur ou le poste";
        }
        return "l'ecran a envoye deux fois : second envoi declenche par "
                + (second.declencheur.isEmpty() ? "un chemin inconnu" : second.declencheur);
    }

    /** Ligne du journal : conclusion, puis les deux envois et leur ecart. */
    public static String decrire(Envoi premier, Envoi second) {
        StringBuilder sb = new StringBuilder(conclure(premier, second));
        sb.append(" ; premier envoi ").append(premier == null ? "inconnu" : premier.decrire());
        if (second != null) {
            sb.append(" ; second envoi ").append(second.decrire());
            if (premier != null) {
                sb.append(" (").append(second.recuMs - premier.recuMs).append(" ms apres)");
            }
        }
        return sb.toString();
    }

    /** Pour les tests : memoire videe. */
    static void vider() {
        synchronized (DERNIERS) {
            DERNIERS.clear();
        }
    }
}
