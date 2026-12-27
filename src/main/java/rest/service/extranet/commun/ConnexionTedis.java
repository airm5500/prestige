package rest.service.extranet.commun;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Regles de connexion du site TEDIS reconstruit (releve du 27/12), sans reseau. La page ne porte plus de formulaire :
 * son programme public donne l'adresse du serveur de donnees, la cle publique du site et le pays ; l'identifiant saisi
 * est transforme en adresse technique, puis le serveur rend un jeton. Adresse et cle sont relues a chaque connexion :
 * rien n'est ecrit en dur, un changement de TEDIS est suivi tout seul.
 */
final class ConnexionTedis {

    /** Seul domaine etranger au site ou les identifiants peuvent partir : le serveur de donnees de TEDIS. */
    private static final String DOMAINE_DONNEES = "gpharma.cloud";
    private static final Pattern PROGRAMME = Pattern
            .compile("<script[^>]+src=\"(/assets/index-[A-Za-z0-9_-]{1,40}\\.js)\"");
    private static final Pattern CLE = Pattern.compile("[A-Za-z0-9._-]{10,2000}");
    private static final Pattern PAYS = Pattern.compile("[A-Za-z]{2,3}");

    /** Reglages publics lus dans le programme du site. */
    static final class Reglages {
        final URI serveur;
        final String cle;
        final String pays;

        Reglages(URI serveur, String cle, String pays) {
            this.serveur = serveur;
            this.cle = cle;
            this.pays = pays;
        }
    }

    private ConnexionTedis() {
    }

    /** Chemin du programme principal de la page ; null s'il est introuvable. */
    static String programme(String page) {
        Matcher m = PROGRAMME.matcher(page == null ? "" : page);
        return m.find() ? m.group(1) : null;
    }

    /** Reglages du programme ; null si l'un manque, est illisible ou designe un serveur etranger a TEDIS. */
    static Reglages reglages(URI site, String programme) {
        String url = valeur(programme, "VITE_GPHARMA_URL"), cle = valeur(programme, "VITE_GPHARMA_CLE"),
                pays = valeur(programme, "VITE_GPHARMA_PAYS");
        if (url == null || cle == null || pays == null || !CLE.matcher(cle).matches()
                || !PAYS.matcher(pays).matches()) {
            return null;
        }
        URI u;
        try {
            u = URI.create(url.replaceAll("/+$", ""));
        } catch (IllegalArgumentException e) {
            return null;
        }
        if (!serveurAdmis(site, u)) {
            return null;
        }
        return new Reglages(u, cle, pays.toUpperCase(Locale.ROOT));
    }

    /** Serveur du site lui-meme (meme schema et domaine), ou serveur de donnees de TEDIS en https. */
    static boolean serveurAdmis(URI site, URI u) {
        if (u.getHost() == null || u.getRawUserInfo() != null || u.getRawQuery() != null
                || u.getRawPath() != null && !u.getRawPath().isEmpty()) {
            return false;
        }
        String h = u.getHost().toLowerCase(Locale.ROOT);
        return ConnexionExtranet.memeDomaine(site, u)
                || "https".equals(u.getScheme()) && u.getPort() == -1 && h.endsWith("." + DOMAINE_DONNEES);
    }

    private static String valeur(String programme, String nom) {
        Matcher m = Pattern.compile("\\b" + nom + ":\"([^\"\\\\]{1,2000})\"")
                .matcher(programme == null ? "" : programme);
        return m.find() ? m.group(1) : null;
    }

    /**
     * Identifiant tel que le site le compare : minuscules, sans espace ni caractere special ; vide si rien ne reste.
     */
    static String identifiant(String saisi) {
        return (saisi == null ? "" : saisi.trim().toLowerCase(Locale.ROOT)).replaceAll("[^a-z0-9._@-]", "");
    }

    /** Adresse technique du compte : 32 premiers caracteres de SHA-256(« PAYS:identifiant »). */
    static String adresse(String pays, String identifiant) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256")
                    .digest((pays + ":" + identifiant).getBytes(StandardCharsets.UTF_8));
            StringBuilder s = new StringBuilder();
            for (int i = 0; i < 16; i++) {
                s.append(String.format("%02x", h[i]));
            }
            return s.append("@en-ligne.invalid").toString();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
