package rest.service.impl.serveur;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Iterator;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Sonde des gels de page (gels de la caisse 1 de moaye et de la capitale, 10/12).
 * <p>
 * Le navigateur envoie un resume de ses mesures ; ce journal n'en garde que des champs connus, reconstruits un a un
 * (liste blanche) : nombres bornes, heures, identifiants de champ et d'ecran, chemins d'appel sans parametres. Tout
 * autre champ, et toute valeur qui ne ressemble pas a un identifiant, est ecarte : aucune touche, aucun texte saisi,
 * aucune donnee de patient ne peut arriver dans le fichier, meme si le navigateur en envoyait.
 * <p>
 * Une ligne JSON par envoi dans {@code logs/sonde-gels-AAAA-MM-JJ.log} du domaine ; 20 Mo au plus par jour (une ligne
 * {@code plafond} est ecrite une fois, puis plus rien ce jour-la) ; fichiers de plus de 30 jours effaces.
 */
public final class SondeGelsJournal {

    public static final long PLAFOND_OCTETS = 20L * 1024 * 1024;
    public static final int JOURS_GARDES = 30;
    static final int MAX_LENTES = 200, MAX_GELS = 50, MAX_APPELS = 20, MAX_ECRANS = 40;
    static final long MAX_MS = 600_000L;
    static final int MAX_OPERATIONS_LENTES = 100, MAX_FONCTIONS = 40, MAX_PLUS_LONGUES = 6;
    /** Endurance (13/12) : releves des compteurs du navigateur par resume, et borne de chaque compteur. */
    static final int MAX_COMPTEURS = 12;
    static final long MAX_COMPTEUR = 100_000_000L;
    private static final java.util.List<String> COMPTEURS = java.util.List.of("composants", "magasins", "cache",
            "noeuds", "memoireKo", "ventes", "depuisChargementMin");
    private static final Pattern CHARGEMENT = Pattern.compile("navigate|reload|back_forward|prerender");
    static final java.util.List<String> ACTIONS = java.util.List.of("ajout", "suppression", "modification", "net",
            "attente", "validation");

    private static final Pattern IDENTIFIANT = Pattern.compile("[A-Za-z][A-Za-z0-9_.\\-]{0,79}");
    /*
     * Champ : identifiant d'element d'ExtJS seulement (suffixe -inputEl, -btnEl..., ou numero de composant), pour qu'un
     * mot tape qui ressemblerait a un identifiant (un nom seul, « Espace ») ne puisse jamais passer.
     */
    private static final Pattern CHAMP = Pattern.compile(
            "[A-Za-z][A-Za-z0-9_]{0,60}(-[A-Za-z0-9_]{1,30}){0,4}-(inputEl|btnEl|bodyEl|triggerWrap|el|body|\\d{3,6}(-[A-Za-z]{1,20})?)");
    private static final Pattern HEURE = Pattern.compile("\\d{2}:\\d{2}:\\d{2}");
    /* onglet (12/12) : identifiant tire au hasard par le navigateur, lettres minuscules et chiffres */
    private static final Pattern ONGLET = Pattern.compile("[a-z0-9]{4,20}");
    /*
     * fonction chronometree : « Controleur.methode », « mise en page », « retour Ajax » ou « grille » (sonde 2.0),
     * jamais un texte libre
     */
    private static final String NOM_FONCTION = "mise en page|retour Ajax|grille|[A-Za-z][A-Za-z0-9_]{0,60}\\.[A-Za-z][A-Za-z0-9_]{0,60}";
    private static final Pattern FONCTION = Pattern.compile(NOM_FONCTION);
    /* « 1 200 ms VenteCtr.onQtySpecialKey > mise en page » : duree puis une chaine de trois fonctions au plus */
    private static final Pattern PLUS_LONGUE = Pattern
            .compile("\\d{1,6} ms (" + NOM_FONCTION + ")( > (" + NOM_FONCTION + ")){0,2}");
    /* sonde 2.0 (16/12) : version, identifiant de chargement de page, identifiant de requete, poste sans nom saisi */
    private static final Pattern VERSION = Pattern.compile("\\d{1,2}\\.\\d{1,2}");
    private static final Pattern REQUETE = Pattern.compile("[a-z0-9]{4,20}-\\d{1,9}");
    private static final Pattern POSTE_AUTO = Pattern.compile("auto-[a-z0-9]{8}");
    private static final Pattern UUID = Pattern
            .compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
    /** Cause d'un gel (sonde 2.0) : famille de la fonction qui en a occupe la plus grande part. */
    static final java.util.List<String> CAUSES = java.util.List.of("retour Ajax", "grille", "mise en page",
            "controleur", "hors ExtJS");
    /** Au-dela, un ecart n'est pas un gel mais une mise en veille ou un verrouillage du poste. */
    public static final long SEUIL_VEILLE_MS = 30_000L;
    static final long MAX_VEILLE_MS = 86_400_000L;
    static final int MAX_VEILLES = 20, MAX_BLOQUEES = 20;
    private static final Pattern METHODE = Pattern.compile("GET|POST|PUT|DELETE|PATCH|HEAD");
    private static final Pattern NOM_FICHIER = Pattern.compile("sonde-gels-(\\d{4}-\\d{2}-\\d{2})\\.log");
    private static final String[] TRANCHES = { "total", "moins100", "de100a300", "de300a1000", "plus1000", "pireMs",
            "bloquees" };
    /* cumul depuis le chargement de la page (sonde 2.0) : pour verifier qu'aucun releve n'est perdu */
    private static final String[] CUMULS = { "gels", "gelsDemarrage", "ecartsCaches", "veilles", "touchesBloquees",
            "repetitionsBloquees", "touches", "envois" };
    private static final Object VERROU = new Object();

    private SondeGelsJournal() {
    }

    static long nombre(Object o, String cle) {
        if (!(o instanceof JSONObject)) {
            return 0;
        }
        Object v = ((JSONObject) o).opt(cle);
        if (!(v instanceof Number)) {
            return 0;
        }
        double d = ((Number) v).doubleValue();
        if (Double.isNaN(d) || d < 0) {
            return 0;
        }
        return Math.min(MAX_MS, Math.round(d));
    }

    /**
     * Compteur du navigateur : nombre entier, jamais negatif, borne a MAX_COMPTEUR ; 0 s'il manque ou n'est pas un
     * nombre.
     */
    static long compteur(Object o, String cle) {
        Object v = o instanceof JSONObject ? ((JSONObject) o).opt(cle) : null;
        if (!(v instanceof Number) || Double.isNaN(((Number) v).doubleValue())) {
            return 0;
        }
        return Math.max(0, Math.min(MAX_COMPTEUR, ((Number) v).longValue()));
    }

    static String identifiant(Object o, String cle) {
        String s = o instanceof JSONObject ? ((JSONObject) o).optString(cle, "") : "";
        return IDENTIFIANT.matcher(s).matches() ? s : "";
    }

    static String champ(Object o, String cle) {
        String s = o instanceof JSONObject ? ((JSONObject) o).optString(cle, "") : "";
        return s.length() <= 80 && CHAMP.matcher(s).matches() ? s : "";
    }

    static String heure(Object o) {
        String s = o instanceof JSONObject ? ((JSONObject) o).optString("heure", "") : "";
        return HEURE.matcher(s).matches() ? s : "";
    }

    /**
     * Chemin d'appel : sans hote ni parametres, point d'entree puis deux segments en minuscules (sinon « :x »), UUID
     * remplaces par {id}.
     */
    static String chemin(Object o) {
        String s = o instanceof JSONObject ? ((JSONObject) o).optString("u", "") : "";
        s = s.replaceFirst("^(https?:)?//[^/]*", "");
        int q = s.indexOf('?');
        s = q >= 0 ? s.substring(0, q) : s;
        q = s.indexOf('#');
        s = q >= 0 ? s.substring(0, q) : s;
        /*
         * Retour de Codex du 10/12 : un segment libre (recherche/DUPONT) pouvait porter un texte saisi. On ne garde que
         * le point d'entree (api/v1 ou le premier dossier) suivi de deux segments au plus (ressource, action), chacun
         * en minuscules et tirets (forme des chemins de Prestige), sinon remplace par ":x".
         */
        String[] p = s.split("/");
        java.util.List<String> garde = new java.util.ArrayList<>();
        int debut = -1;
        for (int i = 0; i < p.length; i++) {
            if ("api".equals(p[i]) && i + 1 < p.length && p[i + 1].matches("v\\d{1,2}")) {
                debut = i;
                break;
            }
        }
        int max;
        if (debut >= 0) {
            garde.add("api");
            garde.add(p[debut + 1]);
            debut += 2;
            max = 2;
        } else {
            debut = 0;
            while (debut < p.length && (p[debut].isEmpty() || "..".equals(p[debut]) || ".".equals(p[debut])
                    || "prestige".equals(p[debut]))) {
                debut++;
            }
            max = 2;
        }
        /*
         * sonde 2.0 (16/12, moaye) : un UUID devient {id} et ne compte pas dans les deux segments (avant, un UUID qui
         * commence par une lettre passait tel quel et faussait les regroupements par chemin)
         */
        for (int i = debut, n = 0, ids = 0; i < p.length && n < max; i++) {
            /* {id} deja pose par la sonde 2.0 : garde tel quel (avant, devenu « :x », retour de Codex du 16/12) */
            if (UUID.matcher(p[i]).matches() || "{id}".equals(p[i])) {
                if (ids++ < 2) {
                    garde.add("{id}");
                }
                continue;
            }
            garde.add(p[i].matches("[a-z][a-z0-9_-]{0,40}") ? p[i] : ":x");
            n++;
        }
        return String.join("/", garde);
    }

    /**
     * Ou est passe le temps (12/12) : total des mises en page et les six fonctions les plus longues, noms seulement.
     */
    static JSONObject ouLeTemps(Object o) {
        JSONObject x = o instanceof JSONObject ? ((JSONObject) o).optJSONObject("ouLeTemps") : null;
        JSONObject r = new JSONObject().put("misesEnPageMs", nombre(x, "misesEnPageMs"));
        JSONArray pl = new JSONArray(), lu = x == null ? null : x.optJSONArray("plusLongues");
        for (int i = 0; lu != null && i < lu.length() && pl.length() < MAX_PLUS_LONGUES; i++) {
            String v = lu.optString(i, "");
            if (v.length() <= 220 && PLUS_LONGUE.matcher(v).matches()) {
                pl.put(v);
            }
        }
        return r.put("plusLongues", pl);
    }

    /** Identifiant de requete de la sonde 2.0 (« chargement-numero »), vide s'il n'a pas cette forme. */
    static String requete(Object o) {
        String s = o instanceof JSONObject ? ((JSONObject) o).optString("id", "") : "";
        return s.length() <= 32 && REQUETE.matcher(s).matches() ? s : "";
    }

    /** Duree cote serveur d'un appel, jamais plus que l'appel entier vu du navigateur ; -1 si absente. */
    static long dureeServeur(Object o, long plafond) {
        Object v = o instanceof JSONObject ? ((JSONObject) o).opt("dureeServeurMs") : null;
        if (!(v instanceof Number) || Double.isNaN(((Number) v).doubleValue()) || ((Number) v).doubleValue() < 0) {
            return -1;
        }
        return Math.min(plafond, Math.min(MAX_MS, Math.round(((Number) v).doubleValue())));
    }

    private static JSONArray appels(Object liste, boolean enCours) {
        JSONArray r = new JSONArray();
        if (!(liste instanceof JSONArray)) {
            return r;
        }
        JSONArray a = (JSONArray) liste;
        for (int i = 0; i < a.length() && r.length() < MAX_APPELS; i++) {
            Object x = a.opt(i);
            String m = x instanceof JSONObject ? ((JSONObject) x).optString("m", "").toUpperCase() : "";
            JSONObject y = new JSONObject().put("m", METHODE.matcher(m).matches() ? m : "").put("u", chemin(x));
            if (enCours) {
                y.put("depuisMs", nombre(x, "depuisMs"));
            } else {
                y.put("ms", nombre(x, "ms")).put("statut", Math.min(999, nombre(x, "statut")));
                /* duree dans Payara renvoyee avec l'identifiant de l'appel (API seulement ; absente pour une JSP) */
                long ds = dureeServeur(x, y.getLong("ms"));
                if (ds >= 0) {
                    y.put("dureeServeurMs", ds);
                }
            }
            String id = requete(x);
            if (!id.isEmpty()) {
                y.put("id", id);
            }
            r.put(y);
        }
        return r;
    }

    /**
     * Ligne du journal, reconstruite champ par champ a partir de ce que le navigateur a envoye.
     *
     * @param date
     *            horodatage du serveur (ISO) ; utilisateur : la session ; poste : nom saisi sur la caisse (en-tete
     *            X-Poste, deja nettoye) ou nom reseau, jamais le corps envoye
     */
    public static JSONObject nettoyer(JSONObject recu, String date, String poste, String utilisateur,
            String navigateur) {
        JSONObject r = new JSONObject().put("date", date).put("poste", poste).put("utilisateur", utilisateur)
                .put("navigateur", navigateur);
        String version = recu == null ? "" : recu.optString("version", "");
        r.put("version", VERSION.matcher(version).matches() ? version : "");
        if (recu != null && recu.optBoolean("autreSonde", false)) {
            /* sonde 2.0 : une autre sonde (ancien script Tampermonkey) est sur le poste, celle-ci ne mesure pas */
            r.put("autreSonde", true);
        }
        r.put("ecran", identifiant(recu, "ecran"));
        String onglet = recu == null ? "" : recu.optString("onglet", "");
        r.put("onglet", ONGLET.matcher(onglet).matches() ? onglet : "");
        r.put("sequence", nombre(recu, "sequence"));
        r.put("periodeMs", Math.min(MAX_MS * 100, recu == null ? 0 : Math.max(0, recu.optLong("periodeMs", 0))));
        JSONObject t = new JSONObject(), tr = recu == null ? null : recu.optJSONObject("touches");
        for (String c : TRANCHES) {
            t.put(c, c.equals("pireMs") ? nombre(tr, c)
                    : Math.min(1_000_000L, Math.max(0, tr == null ? 0 : tr.optLong(c, 0))));
        }
        r.put("touches", t);
        JSONObject pe = new JSONObject(), pr = recu == null ? null : recu.optJSONObject("parEcran");
        if (pr != null) {
            Iterator<String> it = pr.keys();
            while (it.hasNext() && pe.length() < MAX_ECRANS) {
                String e = it.next();
                if (IDENTIFIANT.matcher(e).matches() || "?".equals(e)) {
                    JSONObject x = pr.optJSONObject(e);
                    pe.put(e, new JSONObject()
                            .put("touches", Math.min(1_000_000L, Math.max(0, x == null ? 0 : x.optLong("touches"))))
                            .put("lentes", Math.min(1_000_000L, Math.max(0, x == null ? 0 : x.optLong("lentes"))))
                            .put("plus1000", Math.min(1_000_000L, Math.max(0, x == null ? 0 : x.optLong("plus1000"))))
                            .put("pireMs", nombre(x, "pireMs")));
                }
            }
        }
        r.put("parEcran", pe);
        JSONArray lentes = new JSONArray(), lr = recu == null ? null : recu.optJSONArray("lentes");
        for (int i = 0; lr != null && i < lr.length() && lentes.length() < MAX_LENTES; i++) {
            Object x = lr.opt(i);
            lentes.put(new JSONObject().put("heure", heure(x)).put("delaiMs", nombre(x, "delaiMs"))
                    .put("champ", champ(x, "champ")).put("ecran", identifiant(x, "ecran"))
                    .put("ouLeTemps", ouLeTemps(x)));
        }
        r.put("lentes", lentes);
        /*
         * veilles (sonde 2.0, 16/12) : un ecart de plus de 30 s est une mise en veille ou un verrouillage du poste,
         * jamais un gel. Celles que la sonde a classees, puis les « gels » de plus de 30 s envoyes par une sonde plus
         * ancienne, reclasses ici : les fichiers restent comparables d'une version a l'autre.
         */
        JSONArray veilles = new JSONArray(), vr = recu == null ? null : recu.optJSONArray("veilles");
        for (int i = 0; vr != null && i < vr.length() && veilles.length() < MAX_VEILLES; i++) {
            Object x = vr.opt(i);
            veilles.put(new JSONObject().put("heure", heure(x)).put("dureeMs", Math.min(MAX_VEILLE_MS,
                    Math.max(0, x instanceof JSONObject ? ((JSONObject) x).optLong("dureeMs", 0) : 0))));
        }
        long reclassees = 0;
        JSONArray gels = new JSONArray(), gr = recu == null ? null : recu.optJSONArray("gels");
        for (int i = 0; gr != null && i < gr.length() && gels.length() < MAX_GELS; i++) {
            Object x = gr.opt(i);
            JSONObject g = x instanceof JSONObject ? (JSONObject) x : null;
            long duree = nombre(x, "dureeMs");
            if (duree > SEUIL_VEILLE_MS) {
                reclassees++;
                if (veilles.length() < MAX_VEILLES) {
                    veilles.put(new JSONObject().put("heure", heure(x)).put("dureeMs", duree).put("reclassee", true));
                }
                continue;
            }
            String moment = g == null ? "" : g.optString("moment", "");
            String cause = g == null ? "" : g.optString("cause", "");
            cause = CAUSES.contains(cause) ? cause : "";
            JSONObject gl = new JSONObject().put("heure", heure(x)).put("dureeMs", duree)
                    .put("moment", "demarrage".equals(moment) || "travail".equals(moment) ? moment : "")
                    .put("cause", cause)
                    .put("causeChemin",
                            "retour Ajax".equals(cause) && g.optString("causeChemin", "").length() > 0
                                    ? chemin(new JSONObject().put("u", g.optString("causeChemin", ""))) : "")
                    .put("ouLeTemps", ouLeTemps(x)).put("ecran", identifiant(x, "ecran"))
                    .put("champActif", champ(x, "champActif"))
                    .put("noeudsDom", Math.min(10_000_000L, Math.max(0, g == null ? 0 : g.optLong("noeudsDom"))))
                    .put("appelsAvant", appels(g == null ? null : g.opt("appelsAvant"), false))
                    .put("appelsEnCours", appels(g == null ? null : g.opt("appelsEnCours"), true));
            gels.put(gl);
        }
        r.put("gels", gels);
        r.put("veilles", veilles);
        /* ecarts du minuteur ecartes (sonde 2.0) : page cachee, veille ; plus les veilles reclassees ici */
        JSONObject ec = recu == null ? null : recu.optJSONObject("ecartes");
        r.put("ecartes", new JSONObject().put("caches", compteur(ec, "caches")).put("veilles",
                Math.min(MAX_COMPTEUR, compteur(ec, "veilles") + reclassees)));
        /* touches bloquees (sonde 2.0) : episodes, sans la touche */
        JSONArray bl = new JSONArray(), blr = recu == null ? null : recu.optJSONArray("bloquees");
        for (int i = 0; blr != null && i < blr.length() && bl.length() < MAX_BLOQUEES; i++) {
            Object x = blr.opt(i);
            /* repetitions = frappes ecartees des delais ; frappes = toute la rafale (retour de Codex du 16/12) */
            bl.put(new JSONObject().put("heure", heure(x)).put("repetitions", compteur(x, "repetitions"))
                    .put("frappes", compteur(x, "frappes")).put("dureeMs", nombre(x, "dureeMs"))
                    .put("champ", champ(x, "champ")).put("ecran", identifiant(x, "ecran")));
        }
        r.put("bloquees", bl);
        JSONObject cu = recu == null ? null : recu.optJSONObject("cumul"), cul = new JSONObject();
        for (String c : CUMULS) {
            cul.put(c, compteur(cu, c));
        }
        r.put("cumul", cul);
        /* operations de la vente (11/12) : actions connues seulement, nombres bornes */
        JSONObject ops = new JSONObject(), or = recu == null ? null : recu.optJSONObject("operations");
        for (String a : ACTIONS) {
            JSONObject x = or == null ? null : or.optJSONObject(a);
            if (x != null) {
                ops.put(a,
                        new JSONObject().put("n", Math.min(1_000_000L, Math.max(0, x.optLong("n"))))
                                .put("lentes", Math.min(1_000_000L, Math.max(0, x.optLong("lentes"))))
                                .put("totalMs", Math.min(MAX_MS * 1000, Math.max(0, x.optLong("totalMs"))))
                                .put("pireMs", nombre(x, "pireMs")));
            }
        }
        r.put("operations", ops);
        JSONArray opl = new JSONArray(), olr = recu == null ? null : recu.optJSONArray("operationsLentes");
        for (int i = 0; olr != null && i < olr.length() && opl.length() < MAX_OPERATIONS_LENTES; i++) {
            Object x = olr.opt(i);
            String a = x instanceof JSONObject ? ((JSONObject) x).optString("action", "") : "";
            if (!ACTIONS.contains(a)) {
                continue;
            }
            long total = nombre(x, "totalMs"), serveur = Math.min(total, nombre(x, "serveurMs"));
            JSONObject ol = new JSONObject().put("heure", heure(x)).put("action", a).put("totalMs", total)
                    .put("serveurMs", serveur).put("navigateurMs", total - serveur)
                    .put("statut", Math.min(999, nombre(x, "statut"))).put("ecran", identifiant(x, "ecran"));
            /* sonde 2.0 : identifiant de l'appel et duree dans Payara ; reseau = appel vu du navigateur - Payara */
            String id = requete(x);
            if (!id.isEmpty()) {
                ol.put("id", id);
            }
            long ds = dureeServeur(x, serveur);
            if (ds >= 0) {
                ol.put("dureeServeurMs", ds).put("reseauMs", serveur - ds);
            }
            opl.put(ol);
        }
        r.put("operationsLentes", opl);
        /* temps par fonction chronometree (12/12) : noms reconnus seulement, nombres bornes */
        JSONObject pf = new JSONObject(), pfr = recu == null ? null : recu.optJSONObject("parFonction");
        if (pfr != null) {
            Iterator<String> it = pfr.keys();
            while (it.hasNext() && pf.length() < MAX_FONCTIONS) {
                String f = it.next();
                JSONObject x = pfr.optJSONObject(f);
                if (f.length() <= 122 && FONCTION.matcher(f).matches() && x != null) {
                    pf.put(f,
                            new JSONObject().put("appels", Math.min(1_000_000L, Math.max(0, x.optLong("appels"))))
                                    .put("ms", Math.min(MAX_MS * 1000, Math.max(0, x.optLong("ms"))))
                                    .put("pireMs", nombre(x, "pireMs")));
                }
            }
        }
        r.put("parFonction", pf);
        /*
         * endurance (13/12) : compteurs du navigateur (composants ExtJS, magasins, noeuds, memoire...) releves toutes
         * les 10 min, et chargement de la page (type, numero dans la session, session neuve = navigateur relance)
         */
        JSONArray cs = new JSONArray(), csr = recu == null ? null : recu.optJSONArray("compteurs");
        for (int i = 0; csr != null && i < csr.length() && cs.length() < MAX_COMPTEURS; i++) {
            Object x = csr.opt(i);
            JSONObject c = new JSONObject().put("heure", heure(x)).put("ecran", identifiant(x, "ecran"));
            for (String k : COMPTEURS) {
                /* memoireKo : absente quand le navigateur ne la donne pas (Firefox), plutot qu'un 0 trompeur */
                if (!"memoireKo".equals(k) || (x instanceof JSONObject && ((JSONObject) x).has(k))) {
                    c.put(k, compteur(x, k));
                }
            }
            cs.put(c);
        }
        r.put("compteurs", cs);
        JSONObject ch = recu == null ? null : recu.optJSONObject("chargement");
        String type = ch == null ? "" : ch.optString("type", "");
        String idCh = ch == null ? "" : ch.optString("id", "");
        r.put("chargement", new JSONObject().put("id", ONGLET.matcher(idCh).matches() ? idCh : "")
                .put("type", CHARGEMENT.matcher(type).matches() ? type : "").put("numero", compteur(ch, "numero"))
                .put("sessionNeuve", ch != null && ch.optBoolean("sessionNeuve", false)).put("heure", heure(ch)));
        return r;
    }

    /** Famille et version majeure du navigateur, tirees de l'en-tete User-Agent (rien d'autre n'est garde). */
    public static String navigateur(String ua) {
        if (ua == null) {
            return "";
        }
        java.util.regex.Matcher m = Pattern.compile("(Edg|Firefox|OPR|Chrome)/(\\d+)").matcher(ua);
        String r = "";
        while (m.find()) {
            String f = m.group(1);
            if (r.isEmpty() || f.equals("Edg") || f.equals("OPR")) {
                r = (f.equals("Edg") ? "Edge" : f.equals("OPR") ? "Opera" : f) + " " + m.group(2);
            }
        }
        return r;
    }

    /**
     * Nom saisi « Ce poste » : lettres, chiffres, espace, point, tiret, soulignement ; 60 caracteres ; vide sinon.
     * Jamais une adresse reseau : une adresse IPv4 ou IPv6 saisie comme nom est refusee (retour de Codex du 16/12).
     */
    static String nomSaisi(String v) {
        if (v == null || ADRESSE_SAISIE.matcher(v.trim()).matches()) {
            return "";
        }
        String s = v.replaceAll("[^\\p{L}\\p{N} ._\\-]", "").trim();
        return s.length() > 60 ? s.substring(0, 60).trim() : s;
    }

    /** Adresse IPv4 (quatre nombres separes par des points) ou IPv6 (au moins deux « : »), zone %n comprise. */
    private static final Pattern ADRESSE_SAISIE = Pattern
            .compile("(\\d{1,3}\\.){3}\\d{1,3}(:\\d+)?|\\[?[0-9A-Fa-f.]*:[0-9A-Fa-f.]*:[0-9A-Fa-f:.]*\\]?(%\\w+)?");

    /** Requete venue du poste qui fait tourner ce Payara (caisse avec son propre Payara). */
    public static boolean requeteLocale(String distante, String locale) {
        if (distante == null || distante.isEmpty()) {
            return false;
        }
        return distante.equals(locale) || distante.startsWith("127.") || "::1".equals(distante)
                || "0:0:0:0:0:0:0:1".equals(distante);
    }

    /**
     * Nom du poste d'une ligne (sonde 2.0, 16/12) : obligatoire et stable, jamais une adresse reseau. Par ordre : le
     * nom saisi « Ce poste » (en-tete X-Poste, ou corps quand sendBeacon perd l'en-tete), le nom de la machine quand la
     * requete vient du poste meme du Payara, l'identifiant tire une fois par le navigateur (posteAuto), sinon « inconnu
     * ». Avant, un poste sans nom saisi apparaissait sous son adresse IPv4, IPv6 de lien local ou son nom DNS selon la
     * requete.
     *
     * @return { poste, source } avec source parmi saisi, machine, auto, inconnu
     */
    public static String[] poste(String enTete, JSONObject recu, boolean locale, String nomMachine) {
        String saisi = nomSaisi(enTete);
        if (saisi.isEmpty() && recu != null) {
            saisi = nomSaisi(recu.optString("posteSaisi", ""));
        }
        if (!saisi.isEmpty()) {
            return new String[] { saisi, "saisi" };
        }
        String machine = nomSaisi(nomMachine);
        if (locale && !machine.isEmpty()) {
            return new String[] { machine, "machine" };
        }
        String auto = recu == null ? "" : recu.optString("posteAuto", "");
        if (POSTE_AUTO.matcher(auto).matches()) {
            return new String[] { auto, "auto" };
        }
        return new String[] { "inconnu", "inconnu" };
    }

    /** Nom du domaine Payara qui ecrit (dernier dossier de com.sun.aas.instanceRoot), vide hors Payara. */
    public static String domaine() {
        String racine = System.getProperty("com.sun.aas.instanceRoot");
        if (racine == null) {
            return "";
        }
        Path p = Paths.get(racine).getFileName();
        String d = p == null ? "" : p.toString();
        return IDENTIFIANT.matcher(d).matches() ? d : "";
    }

    /** Adresse de la caisse (plusieurs caisses peuvent partager un meme serveur Payara) : forme IP seulement. */
    public static String adresse(String a) {
        return a != null && a.length() <= 45 && a.matches("[0-9.]{7,15}|[0-9A-Fa-f:.%]{2,45}") && a.matches(".*[0-9].*")
                ? a : "";
    }

    public static Path dossier() {
        String racine = System.getProperty("com.sun.aas.instanceRoot");
        return racine == null ? Paths.get("logs") : Paths.get(racine, "logs");
    }

    public static Path fichier(Path dossier, LocalDate jour) {
        return dossier.resolve("sonde-gels-" + jour.format(DateTimeFormatter.ISO_LOCAL_DATE) + ".log");
    }

    /**
     * Ajoute une ligne au fichier du jour. Retourne false si le plafond du jour est atteint (la ligne n'est pas ecrite
     * ; une ligne « plafond » l'est une seule fois).
     */
    public static boolean ecrire(Path dossier, LocalDate jour, String ligne) throws IOException {
        return ecrire(dossier, jour, ligne, PLAFOND_OCTETS);
    }

    static boolean ecrire(Path dossier, LocalDate jour, String ligne, long plafond) throws IOException {
        synchronized (VERROU) {
            Files.createDirectories(dossier);
            Path f = fichier(dossier, jour);
            long taille = Files.exists(f) ? Files.size(f) : 0;
            byte[] o = (ligne + "\n").getBytes(StandardCharsets.UTF_8);
            byte[] marque = ("{\"plafond\":" + plafond + "}\n").getBytes(StandardCharsets.UTF_8);
            /* marqueur deja pose : plus rien ce jour-la, meme une petite ligne (retour de Codex du 10/12) */
            if (finitPar(f, taille, marque)) {
                return false;
            }
            if (taille + o.length > plafond) {
                {
                    Files.write(f, marque, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
                }
                return false;
            }
            Files.write(f, o, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
            return true;
        }
    }

    private static boolean finitPar(Path f, long taille, byte[] fin) throws IOException {
        if (taille < fin.length) {
            return false;
        }
        try (java.nio.channels.SeekableByteChannel c = Files.newByteChannel(f)) {
            java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(fin.length);
            c.position(taille - fin.length);
            while (b.hasRemaining() && c.read(b) > 0) {
                /* lecture de la fin */
            }
            return java.util.Arrays.equals(b.array(), fin);
        }
    }

    /** Efface les fichiers de la sonde de plus de {@link #JOURS_GARDES} jours ; retourne leur nombre. */
    public static int purger(Path dossier, LocalDate aujourdhui) {
        int n = 0;
        if (!Files.isDirectory(dossier)) {
            return 0;
        }
        try (DirectoryStream<Path> ds = Files.newDirectoryStream(dossier, "sonde-gels-*.log")) {
            for (Path p : ds) {
                /* un nom a date impossible ou un fichier verrouille n'arrete pas la purge des autres */
                try {
                    java.util.regex.Matcher m = NOM_FICHIER.matcher(p.getFileName().toString());
                    if (m.matches() && LocalDate.parse(m.group(1)).isBefore(aujourdhui.minusDays(JOURS_GARDES))) {
                        Files.deleteIfExists(p);
                        n++;
                    }
                } catch (IOException | RuntimeException e) {
                    /* fichier suivant */
                }
            }
        } catch (IOException | RuntimeException e) {
            return n;
        }
        return n;
    }
}
