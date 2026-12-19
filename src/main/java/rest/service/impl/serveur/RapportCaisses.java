package rest.service.impl.serveur;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Rapports du jour des caisses qui ont leur propre Payara, rassembles au serveur (demande du 19/12). Partie sans effet
 * de bord, verifiee par {@code RapportCaissesCoherenceTest} :
 * <ul>
 * <li>liste des caisses a interroger (adresse et port), controlee et sans doublon ;</li>
 * <li>signature des appels entre postes : HMAC-SHA256 de la route et de l'heure avec la cle partagee
 * {@code SUPPORT_RAPPORT_JETON}, lue en base par chaque Payara ; la cle ne circule jamais, une signature vaut 5 minutes
 * ;</li>
 * <li>fusion : une ligne par jour et par poste, sources en double ecartees (meme machine et meme domaine), totaux du
 * jour = somme des totaux des sources retenues, caisse absente signalee sans rien compter.</li>
 * </ul>
 */
public final class RapportCaisses {

    public static final int CAISSES_MAX = 30;
    public static final long SIGNATURE_VALIDITE_S = 300;
    public static final String SOURCE_SERVEUR = "serveur";
    static final String[] TOTAUX = { "gels", "requetesLentes", "operationsLentes", "mariadbLentes", "pausesNotables",
            "minutesCoupure", "redemarrages" };
    private static final Pattern ADRESSE = Pattern.compile("^[A-Za-z0-9]([A-Za-z0-9.-]{0,98}[A-Za-z0-9])?$");
    private static final Pattern LIBELLE = Pattern.compile("^[\\p{L}\\p{N} ._'-]{0,40}$");

    /** Etat d'une caisse interrogee. */
    public enum Etat {
        OK("joignable"), INJOIGNABLE("injoignable"), ANCIENNE("version trop ancienne"), REFUSEE("clé refusée"),
        ERREUR("réponse illisible"), DOUBLON("déjà comptée");

        public final String libelle;

        Etat(String l) {
            libelle = l;
        }
    }

    public static final class Caisse {
        public final String adresse;
        public final int port;
        public final String libelle;
        /** Nom saisi (vide si aucun) : c'est lui qui est garde en base et renvoye a la grille de la liste. */
        public final String nom;

        public Caisse(String adresse, int port, String libelle) {
            this.adresse = adresse;
            this.port = port;
            String n = libelle == null ? "" : libelle.trim();
            /* l'ancienne version gardait le libelle calcule « adresse:port » : ce n'est pas un nom (Codex 4.4) */
            this.nom = n.equalsIgnoreCase(adresse + ":" + port) ? "" : n;
            this.libelle = nom.isEmpty() ? adresse + ":" + port : nom;
        }

        public String source() {
            return "c:" + adresse.toLowerCase(Locale.ROOT) + ":" + port;
        }

        JSONObject json() {
            return new JSONObject().put("adresse", adresse).put("port", port).put("libelle", libelle).put("nom", nom)
                    .put("source", source());
        }
    }

    /** Reponse d'une caisse pour la periode : etat et, s'il est OK, son resume de periode. */
    public static final class Reponse {
        public final Caisse caisse;
        public final Etat etat;
        public final JSONObject periode;
        public final String message;

        public Reponse(Caisse caisse, Etat etat, JSONObject periode, String message) {
            this.caisse = caisse;
            this.etat = etat;
            this.periode = periode;
            this.message = message == null ? "" : message;
        }
    }

    private RapportCaisses() {
    }

    /**
     * Liste saisie a l'ecran : [{adresse, port, libelle}]. Refus (IllegalArgumentException, message pour l'ecran) d'une
     * adresse ou d'un port faux, d'un libelle a caracteres speciaux, de plus de {@link #CAISSES_MAX} caisses ; une
     * caisse en double (meme adresse et meme port) n'est gardee qu'une fois.
     */
    public static List<Caisse> lireListe(JSONArray a) {
        List<Caisse> l = new ArrayList<>();
        Set<String> vus = new HashSet<>();
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) {
                throw new IllegalArgumentException("Ligne " + (i + 1) + " illisible.");
            }
            String adr = o.optString("adresse", "").trim();
            int port = o.optInt("port", -1);
            /* « nom » (relu de la liste) prime sur « libelle » (affiche, ou saisi par un ancien ecran) */
            String lib = (o.has("nom") ? o.optString("nom", "") : o.optString("libelle", "")).trim();
            if (!ADRESSE.matcher(adr).matches() || adr.contains("..")) {
                throw new IllegalArgumentException(
                        "Ligne " + (i + 1) + " : adresse incorrecte (nom de machine ou IP).");
            }
            if (port < 1 || port > 65535) {
                throw new IllegalArgumentException("Ligne " + (i + 1) + " : port entre 1 et 65535.");
            }
            if (!LIBELLE.matcher(lib).matches()) {
                throw new IllegalArgumentException(
                        "Ligne " + (i + 1) + " : nom de 40 caractères au plus, sans symbole.");
            }
            Caisse c = new Caisse(adr, port, lib);
            if (vus.add(c.source())) {
                l.add(c);
            }
        }
        if (l.size() > CAISSES_MAX) {
            throw new IllegalArgumentException(CAISSES_MAX + " caisses au plus.");
        }
        return l;
    }

    /** Corps de l'enregistrement : {"caisses": [...]} obligatoire (un corps sans liste n'efface rien). */
    public static List<Caisse> listeDuCorps(String corps) {
        JSONObject o;
        try {
            o = new JSONObject(corps == null || corps.trim().isEmpty() ? "{}" : corps);
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("Liste des caisses illisible.");
        }
        JSONArray a = o.optJSONArray("caisses");
        if (a == null) {
            throw new IllegalArgumentException("Liste des caisses absente : rien n'est changé.");
        }
        return lireListe(a);
    }

    /**
     * Ce qui passe d'un poste a l'autre (retour de Codex du 19/12) : le compte de l'utilisateur des requetes lentes est
     * retire ; postes, routes avec {id}, nombres et heures restent.
     */
    public static JSONObject sansNominatif(JSONObject o) {
        JSONObject r = o.optJSONObject("rapport");
        JSONObject rl = r == null ? null : r.optJSONObject("requetesLentes");
        JSONArray l = rl == null ? null : rl.optJSONArray("liste");
        for (int i = 0; l != null && i < l.length(); i++) {
            JSONObject x = l.optJSONObject(i);
            if (x != null) {
                x.remove("utilisateur");
            }
        }
        return o;
    }

    /** Reponse d'une caisse exploitable : periode (machine, postes, jours) ou jour (rapport). */
    static boolean complete(String route, JSONObject o) {
        if (o == null || !o.optBoolean("success")) {
            return false;
        }
        if (route.startsWith("jour")) {
            JSONObject r = o.optJSONObject("rapport");
            return r != null && !r.optString("jour", "").isEmpty() && r.optJSONArray("postes") != null
                    && r.optJSONObject("totaux") != null;
        }
        return !o.isNull("machine") && !o.optString("machine", "").isEmpty() && o.optJSONArray("postes") != null
                && o.optJSONArray("jours") != null;
    }

    public static JSONArray versJson(List<Caisse> l) {
        JSONArray a = new JSONArray();
        for (Caisse c : l) {
            a.put(c.json());
        }
        return a;
    }

    /** Texte signe : route (avec ses parametres) et heure en secondes. */
    static String aSigner(String route, long horodatage) {
        return "GET\n" + route + "\n" + horodatage;
    }

    public static String signature(String cle, String route, long horodatage) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(cle.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(mac.doFinal(aSigner(route, horodatage).getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Cle vide = acces ferme ; heure a plus de 5 minutes = refus ; comparaison en temps constant. */
    public static boolean verifier(String cle, String route, String horodatage, String signature, long maintenantS) {
        if (cle == null || cle.trim().isEmpty() || signature == null || horodatage == null) {
            return false;
        }
        long h;
        try {
            h = Long.parseLong(horodatage.trim());
        } catch (NumberFormatException e) {
            return false;
        }
        if (Math.abs(maintenantS - h) > SIGNATURE_VALIDITE_S) {
            return false;
        }
        return MessageDigest.isEqual(signature(cle.trim(), route, h).getBytes(StandardCharsets.UTF_8),
                signature.trim().getBytes(StandardCharsets.UTF_8));
    }

    static String cleSource(JSONObject periode) {
        return periode.optString("machine", "").toLowerCase(Locale.ROOT) + "|"
                + periode.optString("domaine", "").toLowerCase(Locale.ROOT);
    }

    /**
     * Fusion du resume de ce serveur ({@code local}, resultat de {@link RapportJourService#periode}) et des reponses
     * des caisses. Chaque ligne recoit {@code source}, {@code sourceLibelle} et {@code machine}. Une caisse dont la
     * machine et le domaine sont deja comptes (le serveur lui-meme, ou deux adresses pour la meme caisse) passe a
     * DOUBLON et ne compte pas ; dans une source, une ligne (jour, poste) vue deux fois ne compte qu'une fois.
     */
    public static JSONObject fusionner(JSONObject local, List<Reponse> reponses, String du, String au) {
        JSONArray lignes = new JSONArray(), caisses = new JSONArray();
        Map<String, JSONObject> totaux = new java.util.TreeMap<>();
        Set<String> sourcesVues = new HashSet<>();
        sourcesVues.add(cleSource(local));
        ajouter(local, SOURCE_SERVEUR, "Serveur", lignes, totaux);
        for (Reponse r : reponses) {
            Etat etat = r.etat;
            JSONObject c = r.caisse.json().put("message", r.message);
            if (etat == Etat.OK && r.periode != null && !sourcesVues.add(cleSource(r.periode))) {
                etat = Etat.DOUBLON;
            }
            if (etat == Etat.OK && r.periode != null) {
                ajouter(r.periode, r.caisse.source(), r.caisse.libelle, lignes, totaux);
                c.put("machine", r.periode.optString("machine", "")).put("domaine", r.periode.optString("domaine", ""));
            }
            caisses.put(c.put("etat", etat.name()).put("etatLibelle", etat.libelle));
        }
        JSONArray jours = new JSONArray();
        for (Map.Entry<String, JSONObject> e : totaux.entrySet()) {
            jours.put(new JSONObject().put("jour", e.getKey()).put("totaux", e.getValue()));
        }
        return new JSONObject().put("du", du).put("au", au).put("postes", lignes).put("jours", jours)
                .put("caisses", caisses).put("machine", local.optString("machine", ""));
    }

    private static void ajouter(JSONObject periode, String source, String libelle, JSONArray lignes,
            Map<String, JSONObject> totaux) {
        Set<String> vues = new HashSet<>();
        JSONArray p = periode.optJSONArray("postes");
        for (int i = 0; p != null && i < p.length(); i++) {
            JSONObject l = p.optJSONObject(i);
            if (l == null || !vues.add(l.optString("jour") + "|" + l.optString("poste"))) {
                continue;
            }
            lignes.put(new JSONObject(l.toString()).put("source", source).put("sourceLibelle", libelle).put("machine",
                    periode.optString("machine", "")));
        }
        Set<String> joursVus = new HashSet<>();
        JSONArray j = periode.optJSONArray("jours");
        for (int i = 0; j != null && i < j.length(); i++) {
            JSONObject o = j.optJSONObject(i);
            if (o == null || !joursVus.add(o.optString("jour"))) {
                continue;
            }
            JSONObject t = totaux.computeIfAbsent(o.optString("jour"), k -> zero());
            JSONObject s = o.optJSONObject("totaux");
            for (String k : TOTAUX) {
                t.put(k, t.getLong(k) + Math.max(0, s == null ? 0 : s.optLong(k)));
            }
        }
    }

    private static JSONObject zero() {
        JSONObject t = new JSONObject();
        for (String k : TOTAUX) {
            t.put(k, 0L);
        }
        return t;
    }
}
