package rest.service.fne;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import org.apache.commons.lang3.StringUtils;

/**
 * Reglages d'un compte FNE et regles de choix, sans base ni etat (testes par CompteFneCoherenceTest). La cle ne sort
 * d'ici que pour l'en-tete d'autorisation : ni toString, ni message, ni API ne la montrent.
 */
public final class CompteFne {

    private static final String FIN_ADRESSE = "/external/invoices/sign";

    private final ModeFne mode;
    private final String url;
    private final String cle;
    private final String pointDeVente;

    public CompteFne(ModeFne mode, String url, String cle, String pointDeVente) {
        this.mode = mode;
        this.url = StringUtils.trimToNull(url);
        this.cle = StringUtils.trimToNull(cle);
        this.pointDeVente = StringUtils.trimToNull(pointDeVente);
    }

    /**
     * Compte Production : chaque reglage saisi a l'ecran, a defaut celui du fichier du serveur. Compte Test : seulement
     * ce qui est saisi a l'ecran, jamais une valeur de Production ni du fichier.
     */
    public static CompteFne resoudre(ModeFne mode, CompteFne saisi, CompteFne fichier) {
        if (mode == ModeFne.TEST) {
            return new CompteFne(mode, saisi.url, saisi.cle, saisi.pointDeVente);
        }
        // la cle du fichier ne sert que sur le serveur du fichier, meme si celui-ci change apres la saisie
        boolean cleDuFichier = saisi.url == null || memeServeur(saisi.url, fichier.url);
        return new CompteFne(mode, StringUtils.defaultString(saisi.url, fichier.url),
                StringUtils.defaultString(saisi.cle, cleDuFichier ? fichier.cle : null),
                StringUtils.defaultString(saisi.pointDeVente, fichier.pointDeVente));
    }

    public ModeFne getMode() {
        return mode;
    }

    /**
     * Cle a garder quand l'adresse change sans nouvelle cle : une cle n'est jamais envoyee a un autre serveur que celui
     * pour lequel elle a ete saisie. Comparaison du protocole, du serveur et du port.
     */
    public static boolean memeServeur(String a, String b) {
        try {
            java.net.URI x = java.net.URI.create(StringUtils.trimToEmpty(a));
            java.net.URI y = java.net.URI.create(StringUtils.trimToEmpty(b));
            return x.getHost() != null && x.getHost().equalsIgnoreCase(y.getHost()) && port(x) == port(y)
                    && x.getScheme().equalsIgnoreCase(y.getScheme());
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static int port(java.net.URI u) {
        return u.getPort() != -1 ? u.getPort() : "https".equalsIgnoreCase(u.getScheme()) ? 443 : 80;
    }

    /** Ce que devient la cle enregistree quand l'utilisateur n'en saisit pas de nouvelle. */
    public enum SortCle {
        GARDER, RETIRER, REFUSER
    }

    /**
     * @param cleActive
     *            une cle est en service pour ce compte (saisie ou du fichier)
     * @param cleSaisie
     *            elle vient de l'ecran, pas du fichier
     * @param urlAvant
     *            adresse en service avant l'enregistrement
     * @param urlApres
     *            adresse en service apres
     * @param retourFichier
     *            l'adresse revient a celle du fichier du serveur : sa cle revient avec elle
     */
    public static SortCle sortCle(boolean cleActive, boolean cleSaisie, String urlAvant, String urlApres,
            boolean retourFichier) {
        if (retourFichier) {
            return cleSaisie ? SortCle.RETIRER : SortCle.GARDER;
        }
        if (!cleActive || (urlAvant == null && urlApres == null)) {
            return SortCle.GARDER;
        }
        if (urlApres == null) {
            // sans adresse, la cle ne serait plus liee a aucun serveur
            return SortCle.RETIRER;
        }
        return urlAvant != null && memeServeur(urlAvant, urlApres) ? SortCle.GARDER : SortCle.REFUSER;
    }

    /** Texte venu de la plateforme, sans la cle si elle y est repetee. */
    public String masquer(String texte) {
        return aCle() ? texte.replace(cle, "***") : texte;
    }

    public boolean estTest() {
        return mode == ModeFne.TEST;
    }

    public String getUrl() {
        return url;
    }

    public String getPointDeVente() {
        return pointDeVente;
    }

    public boolean aCle() {
        return cle != null;
    }

    String autorisation() {
        return "Bearer " + cle;
    }

    /** Reglages absents, en clair ; vide si le compte est complet. */
    public List<String> manquants() {
        List<String> l = new ArrayList<>();
        if (url == null) {
            l.add("adresse");
        }
        if (cle == null) {
            l.add("clé");
        }
        if (pointDeVente == null) {
            l.add("point de vente");
        }
        return l;
    }

    /**
     * Meme cle = meme compte, quelle que soit l'ecriture de l'adresse (port explicite, autre chemin, autre nom) : les
     * essais partiraient en reel.
     */
    public boolean memeCompte(CompteFne autre) {
        return cle != null && cle.equals(autre.cle);
    }

    /** Racine des factures : l'adresse de certification sans « /sign ». */
    String base() {
        return StringUtils.removeEnd(StringUtils.removeEnd(StringUtils.defaultString(url), "/"), "/sign");
    }

    String adresseAvoir(String fneId) {
        return base() + "/" + fneId + "/refund";
    }

    /** Motif de refus d'une adresse saisie ; null si elle convient (vide = pas d'adresse). */
    public static String refusAdresse(String adresse) {
        String a = StringUtils.trimToNull(adresse);
        if (a == null) {
            return null;
        }
        try {
            URI u = new URI(a);
            boolean http = "http".equalsIgnoreCase(u.getScheme()) || "https".equalsIgnoreCase(u.getScheme());
            if (a.length() <= 300 && http && u.getHost() != null && u.getUserInfo() == null && u.getQuery() == null
                    && u.getFragment() == null && StringUtils.removeEnd(u.getPath(), "/").endsWith(FIN_ADRESSE)) {
                return null;
            }
        } catch (java.net.URISyntaxException e) {
            // adresse illisible : meme message
        }
        return "Adresse refusée : elle commence par http:// ou https:// et se termine par " + FIN_ADRESSE + ".";
    }

    @Override
    public String toString() {
        return "CompteFne{" + mode + ", cle " + (cle == null ? "absente" : "renseignee") + '}';
    }
}
