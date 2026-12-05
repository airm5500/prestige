package util.contreindication;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Contre-indications a la vente (demande du 05/12/2026) : le dossier du client (ses terrains et allergies) croise avec
 * les produits de la vente. Calcul pur, sans base (ContreIndicationsCoherenceTest).
 * <ul>
 * <li>Une regle vise un terrain et une cible : MOT (mots du libelle, reconnus en debut de mot ; un mot-cle de plusieurs
 * mots doit apparaitre dans l'ordre), DCI (une DCI du produit) ou ARTICLE (le produit lui-meme). Les mots d'exclusion
 * (formes locales) doivent correspondre exactement et ecartent le produit.</li>
 * <li>Une alerte par produit et par regle, quel que soit le nombre de lignes du produit ; triees de la plus grave a la
 * moins grave, puis par produit et par terrain.</li>
 * <li>Mode A : avertissement. Mode B : une contre-indication absolue (gravite 3) bloque la cloture tant qu'elle n'est
 * pas levee.</li>
 * </ul>
 */
public final class ContreIndications {

    public static final int ABSOLUE = 3;
    public static final int DECONSEILLEE = 2;
    public static final int PRECAUTION = 1;
    public static final String MODE_AVERTIR = "A";
    public static final String MODE_BLOQUER = "B";
    public static final String MOT = "MOT";
    public static final String DCI = "DCI";
    public static final String ARTICLE = "ARTICLE";

    private ContreIndications() {
    }

    /** Une regle de l'officine. */
    public static final class Regle {
        public final String id, terrainId, terrain, typeCible, cible, exclure, libelle, message, conduite;
        public final int gravite;
        public final boolean actif, aRelire;
        final List<List<String>> cles, exclusions;

        public Regle(String id, String terrainId, String terrain, String typeCible, String cible, String exclure,
                String libelle, int gravite, String message, String conduite, boolean actif, boolean aRelire) {
            this.id = id;
            this.terrainId = terrainId;
            this.terrain = terrain;
            this.typeCible = typeCible(typeCible);
            this.cible = cible == null ? "" : cible.trim();
            this.exclure = exclure == null ? "" : exclure.trim();
            this.libelle = libelle;
            this.gravite = gravite(gravite);
            this.message = message;
            this.conduite = conduite;
            this.actif = actif;
            this.aRelire = aRelire;
            this.cles = new ArrayList<>();
            for (String c : liste(this.cible)) {
                List<String> m = mots(c);
                if (!m.isEmpty()) {
                    cles.add(m);
                }
            }
            this.exclusions = new ArrayList<>();
            for (String c : liste(this.exclure)) {
                List<String> m = mots(c);
                if (!m.isEmpty()) {
                    exclusions.add(m);
                }
            }
        }
    }

    /** Un produit de la vente : identifiant (lg_FAMILLE_ID), libelle et DCI connues. */
    public static final class Produit {
        public final String id, nom;
        final Set<String> dcis;
        final List<String> mots;

        public Produit(String id, String nom, Collection<String> dcis) {
            this.id = id;
            this.nom = nom == null ? "" : nom.trim();
            this.dcis = dcis == null ? Collections.emptySet() : new HashSet<>(dcis);
            this.mots = mots(this.nom);
        }
    }

    /* ------------------------------------------------------------------ valeurs */

    /** Valeur du parametre : B bloque, toute autre valeur (vide, A, inconnue) avertit. */
    public static String mode(String valeur) {
        return valeur != null && MODE_BLOQUER.equalsIgnoreCase(valeur.trim()) ? MODE_BLOQUER : MODE_AVERTIR;
    }

    /** Gravite bornee a 1..3 (une valeur hors bornes devient la plus proche). */
    public static int gravite(int g) {
        return Math.max(PRECAUTION, Math.min(ABSOLUE, g));
    }

    public static String typeCible(String t) {
        String u = t == null ? "" : t.trim().toUpperCase(Locale.ROOT);
        return DCI.equals(u) || ARTICLE.equals(u) ? u : MOT;
    }

    public static String niveau(int gravite) {
        switch (gravite(gravite)) {
        case ABSOLUE:
            return "Contre-indication";
        case DECONSEILLEE:
            return "Association déconseillée";
        default:
            return "Précaution d'emploi";
        }
    }

    /** En mode B, une contre-indication absolue bloque ; jamais en mode A. */
    public static boolean bloquante(int gravite, String mode) {
        return MODE_BLOQUER.equals(mode(mode)) && gravite(gravite) >= ABSOLUE;
    }

    /** Liste saisie « IBUPROFENE, ADVIL ; NUROFEN » : elements non vides, sans doublon, dans l'ordre. */
    public static List<String> liste(String saisie) {
        Set<String> out = new LinkedHashSet<>();
        for (String s : (saisie == null ? "" : saisie).split("[,;\\r\\n]+")) {
            if (!s.trim().isEmpty()) {
                out.add(s.trim());
            }
        }
        return new ArrayList<>(out);
    }

    /* ------------------------------------------------------------------ reconnaissance */

    /** Libelle en mots majuscules sans accents : « Ibuprofène 400mg cpr » -> [IBUPROFENE, 400MG, CPR]. */
    public static List<String> mots(String libelle) {
        String s = Normalizer.normalize(libelle == null ? "" : libelle, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toUpperCase(Locale.ROOT);
        List<String> out = new ArrayList<>();
        for (String m : s.split("[^A-Z0-9]+")) {
            if (!m.isEmpty()) {
                out.add(m);
            }
        }
        return out;
    }

    static boolean prefixe(List<String> mots, List<String> cle) {
        for (int i = 0; !cle.isEmpty() && i + cle.size() <= mots.size(); i++) {
            boolean ok = true;
            for (int j = 0; j < cle.size() && ok; j++) {
                String m = mots.get(i + j);
                ok = j == cle.size() - 1 ? m.startsWith(cle.get(j)) : m.equals(cle.get(j));
            }
            if (ok) {
                return true;
            }
        }
        return false;
    }

    static boolean exact(List<String> mots, List<String> cle) {
        for (int i = 0; !cle.isEmpty() && i + cle.size() <= mots.size(); i++) {
            if (mots.subList(i, i + cle.size()).equals(cle)) {
                return true;
            }
        }
        return false;
    }

    /** La regle vise-t-elle ce produit (independamment du terrain du client) ? */
    public static boolean vise(Regle r, Produit p) {
        if (r == null || p == null) {
            return false;
        }
        switch (r.typeCible) {
        case ARTICLE:
            return !r.cible.isEmpty() && r.cible.equals(p.id);
        case DCI:
            return !r.cible.isEmpty() && p.dcis.contains(r.cible);
        default:
            for (List<String> e : r.exclusions) {
                if (exact(p.mots, e)) {
                    return false;
                }
            }
            for (List<String> c : r.cles) {
                if (prefixe(p.mots, c)) {
                    return true;
                }
            }
            return false;
        }
    }

    /* ------------------------------------------------------------------ alertes */

    /**
     * Alertes du client pour les produits donnes : regles actives dont le terrain est dans le dossier du client et qui
     * visent un produit. Sans terrain, aucune alerte.
     */
    public static List<JSONObject> alertes(List<Regle> regles, Set<String> terrainsClient, List<Produit> produits,
            String mode) {
        List<JSONObject> out = new ArrayList<>();
        if (regles == null || produits == null || terrainsClient == null || terrainsClient.isEmpty()) {
            return out;
        }
        Set<String> vues = new HashSet<>();
        for (Produit p : produits) {
            for (Regle r : regles) {
                if (!r.actif || !terrainsClient.contains(r.terrainId) || !vise(r, p)) {
                    continue;
                }
                if (!vues.add(p.id + "|" + r.id)) {
                    continue;
                }
                out.add(new JSONObject().put("produitId", p.id).put("nom", p.nom).put("regleId", r.id)
                        .put("terrainId", r.terrainId).put("terrain", r.terrain == null ? "" : r.terrain)
                        .put("cible", r.libelle == null ? "" : r.libelle).put("gravite", r.gravite)
                        .put("niveau", niveau(r.gravite)).put("message", r.message == null ? "" : r.message)
                        .put("conduite", r.conduite == null ? "" : r.conduite).put("aRelire", r.aRelire)
                        .put("bloquante", bloquante(r.gravite, mode)));
            }
        }
        out.sort(Comparator.<JSONObject> comparingInt(o -> -o.getInt("gravite")).thenComparing(o -> o.getString("nom"))
                .thenComparing(o -> o.getString("terrain")).thenComparing(o -> o.getString("regleId")));
        return out;
    }

    /** Cle d'une levee : produit x regle (la vente et le client sont fixes pour un calcul). */
    public static String cleLevee(String produitId, String regleId) {
        return produitId + "|" + regleId;
    }

    /**
     * Marque les alertes levees et rend les bloquantes restantes. {@code levees} : cles {@link #cleLevee}.
     */
    public static List<JSONObject> bloquantesNonLevees(List<JSONObject> alertes, Set<String> levees) {
        List<JSONObject> out = new ArrayList<>();
        for (JSONObject a : alertes) {
            boolean levee = levees != null
                    && levees.contains(cleLevee(a.getString("produitId"), a.getString("regleId")));
            a.put("levee", levee);
            if (a.getBoolean("bloquante") && !levee) {
                out.add(a);
            }
        }
        return out;
    }

    public static JSONArray tableau(List<JSONObject> l) {
        return new JSONArray(l);
    }
}
