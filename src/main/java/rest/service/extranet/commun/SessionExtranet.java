package rest.service.extranet.commun;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Session d'un extranet (option A de l'analyse du 07/11) : l'administrateur se connecte dans son navigateur et colle le
 * ou les cookies dans Prestige. La valeur reste EN MEMOIRE du serveur : elle n'est ni ecrite en base, ni renvoyee par
 * l'API, ni journalisee ; un redeploiement l'efface. {@link #publique()} ne donne que l'etat.
 *
 * <p>
 * Une session par extranet : Ubipharm et TEDIS ne partagent rien. Les cookies renvoyes par l'extranet (Set-Cookie)
 * remplacent les anciens, ce qui suit un eventuel renouvellement.
 */
public final class SessionExtranet {

    public enum Etat {
        NON_CONFIGUREE, A_VERIFIER, VALIDE, EXPIREE
    }

    /** Nom de cookie : jeton HTTP (RFC 6265), sans espace ni separateur. */
    private static final Pattern NOM = Pattern.compile("[A-Za-z0-9!#$%&'*+.^_`|~-]{1,128}");
    /**
     * Valeur : caracteres imprimables sans espace, guillemet, virgule, point-virgule ni antislash (pas d'injection).
     */
    private static final Pattern VALEUR = Pattern
            .compile("[\\x21\\x23-\\x2B\\x2D-\\x3A\\x3C-\\x5B\\x5D-\\x7E]{0,4096}");

    private final SourceExtranet source;
    private final Map<String, String> cookies = new LinkedHashMap<>();
    /** Session par jeton (TEDIS) ; null pour les extranets a cookies. Memoire du serveur seulement. */
    private Jeton jeton;
    private Etat etat = Etat.NON_CONFIGUREE;
    private LocalDateTime definieLe;
    private LocalDateTime derniereReussite;
    private LocalDateTime expireeLe;
    private String definiePar;
    /** COOKIE (colle) ou CONNEXION (connexion automatique avec les identifiants enregistres). */
    private String mode;
    private LocalDateTime derniereConnexion;
    /** Motif du dernier echec de connexion automatique (jamais un secret) ; null apres une reussite. */
    private String echecConnexion;

    /** Jeton de session et serveur qui l'a rendu ; jamais montre ni journalise. */
    static final class Jeton {
        final java.net.URI serveur;
        final String cle;
        final String valeur;

        Jeton(java.net.URI serveur, String cle, String valeur) {
            this.serveur = serveur;
            this.cle = cle;
            this.valeur = valeur;
        }

        @Override
        public String toString() {
            return "Jeton[masque]";
        }
    }

    synchronized Jeton jeton() {
        return jeton;
    }

    synchronized void definirParJeton(Jeton recu) {
        definirParConnexion(java.util.Collections.emptyMap());
        jeton = recu;
    }

    public SessionExtranet(SourceExtranet source) {
        this.source = source;
    }

    public SourceExtranet source() {
        return source;
    }

    /**
     * Remplace la session par les cookies colles (« SESSIONID=abc » ou « a=1; b=2 »).
     *
     * @return null si accepte, sinon le motif du refus (sans jamais recopier la valeur)
     */
    public synchronized String definir(String texte, String utilisateur) {
        if (source.parJeton()) {
            return "Le site " + source + " n'utilise plus de cookie : enregistrez l'identifiant et le mot de passe";
        }
        Map<String, String> lus = analyser(texte);
        if (lus == null) {
            return "Format attendu : NOM=valeur, plusieurs cookies séparés par « ; »";
        }
        cookies.clear();
        cookies.putAll(lus);
        etat = Etat.A_VERIFIER;
        definieLe = LocalDateTime.now();
        definiePar = utilisateur;
        expireeLe = null;
        mode = "COOKIE";
        return null;
    }

    /** Session ouverte par la connexion automatique (cookies recus de l'extranet). */
    synchronized void definirParConnexion(Map<String, String> recus) {
        cookies.clear();
        jeton = null;
        cookies.putAll(recus);
        etat = Etat.A_VERIFIER;
        definieLe = LocalDateTime.now();
        definiePar = "connexion automatique";
        expireeLe = null;
        mode = "CONNEXION";
        derniereConnexion = definieLe;
        echecConnexion = null;
    }

    synchronized void connexionEchouee(String motif) {
        derniereConnexion = LocalDateTime.now();
        echecConnexion = motif;
    }

    /** Nom et valeur de cookie acceptables (memes regles que pour un cookie colle). */
    static boolean cookieValide(String nom, String valeur) {
        return nom != null && valeur != null && NOM.matcher(nom).matches() && VALEUR.matcher(valeur).matches();
    }

    /** Lecture d'un en-tete Cookie colle ; null si un seul element est invalide. */
    static Map<String, String> analyser(String texte) {
        if (texte == null) {
            return null;
        }
        String t = texte.trim();
        if (t.regionMatches(true, 0, "Cookie:", 0, 7)) {
            t = t.substring(7).trim();
        }
        if (t.isEmpty()) {
            return null;
        }
        Map<String, String> m = new LinkedHashMap<>();
        for (String morceau : t.split(";")) {
            String p = morceau.trim();
            if (p.isEmpty()) {
                continue;
            }
            int eg = p.indexOf('=');
            if (eg <= 0) {
                return null;
            }
            String nom = p.substring(0, eg).trim();
            String val = p.substring(eg + 1).trim();
            if (!NOM.matcher(nom).matches() || !VALEUR.matcher(val).matches()) {
                return null;
            }
            m.put(nom, val);
        }
        return m.isEmpty() ? null : m;
    }

    public synchronized void effacer() {
        cookies.clear();
        jeton = null;
        etat = Etat.NON_CONFIGUREE;
        definieLe = null;
        derniereReussite = null;
        expireeLe = null;
        definiePar = null;
        mode = null;
        echecConnexion = null;
    }

    public synchronized boolean utilisable() {
        return (jeton != null || !cookies.isEmpty()) && etat != Etat.EXPIREE;
    }

    /** En-tete Cookie a envoyer ; reserve au transport de ce paquet. */
    synchronized String enTeteCookie() {
        StringBuilder sb = new StringBuilder();
        cookies.forEach((k, v) -> {
            if (sb.length() > 0) {
                sb.append("; ");
            }
            sb.append(k).append('=').append(v);
        });
        return sb.toString();
    }

    /** Cookies renvoyes par l'extranet : on garde le couple nom=valeur, un cookie vide ou expire est retire. */
    synchronized void recevoir(List<String> setCookie) {
        if (setCookie == null || cookies.isEmpty()) {
            return;
        }
        for (String sc : setCookie) {
            String premier = sc.split(";", 2)[0];
            int eg = premier.indexOf('=');
            if (eg <= 0) {
                continue;
            }
            String nom = premier.substring(0, eg).trim();
            String val = premier.substring(eg + 1).trim();
            if (!NOM.matcher(nom).matches() || !VALEUR.matcher(val).matches()) {
                continue;
            }
            String bas = sc.toLowerCase();
            if (val.isEmpty() || bas.contains("max-age=0") || bas.contains("expires=thu, 01 jan 1970")) {
                cookies.remove(nom);
            } else {
                cookies.put(nom, val);
            }
        }
    }

    synchronized void reussite() {
        etat = Etat.VALIDE;
        derniereReussite = LocalDateTime.now();
    }

    /** Reponse recue avec ce jeton : sans effet si la session a ete effacee ou rouverte entre-temps. */
    synchronized void reussite(Jeton utilise) {
        if (jeton == utilise) {
            reussite();
        }
    }

    /** Jeton refuse par l'extranet : un jeton plus recent n'est pas efface. */
    synchronized void expiree(Jeton utilise) {
        if (jeton == utilise) {
            expiree();
        }
    }

    /** Page de connexion detectee : la session est perdue, sa valeur est effacee. */
    public synchronized void expiree() {
        cookies.clear();
        jeton = null;
        etat = Etat.EXPIREE;
        expireeLe = LocalDateTime.now();
    }

    public synchronized Etat etat() {
        return etat;
    }

    /** Ce que l'ecran peut voir : jamais la valeur, ni le nom des cookies. */
    public synchronized JSONObject publique() {
        return new JSONObject().put("source", source.name()).put("etat", etat.name())
                .put("definie", jeton != null || !cookies.isEmpty()).put("nombreCookies", cookies.size())
                .put("definieLe", definieLe == null ? JSONObject.NULL : definieLe.toString())
                .put("definiePar", definiePar == null ? JSONObject.NULL : definiePar)
                .put("derniereReussite", derniereReussite == null ? JSONObject.NULL : derniereReussite.toString())
                .put("expireeLe", expireeLe == null ? JSONObject.NULL : expireeLe.toString())
                .put("mode", mode == null ? JSONObject.NULL : mode)
                .put("derniereConnexion", derniereConnexion == null ? JSONObject.NULL : derniereConnexion.toString())
                .put("echecConnexion", echecConnexion == null ? JSONObject.NULL : echecConnexion);
    }

    @Override
    public String toString() {
        return "SessionExtranet[" + source + ", " + etat + "]";
    }
}
