package rest.service.kit;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Vente par kit (05/12/2026) : regles pures, sans base, verifiees par KitReglesCoherenceTest.
 * <ul>
 * <li>code : 3 a 40 caracteres, lettres, chiffres, tiret, point ou souligne, mis en majuscules ;</li>
 * <li>composants : au moins un produit, chacun une seule fois, quantite 1 a {@value #QUANTITE_MAX}, et au moins deux
 * boites par kit (un kit d'une seule boite n'est qu'un produit) ;</li>
 * <li>disponibilite : min(stock du composant / quantite), jamais negative ;</li>
 * <li>lignes attendues : quantite du composant x nombre de kits ; un kit est complet quand ses lignes valent exactement
 * cela, ni plus ni moins, sans autre produit.</li>
 * </ul>
 */
public final class KitRegles {

    public static final int QUANTITE_MAX = 999;
    public static final int NOMBRE_MAX = 999;
    public static final int LIBELLE_MAX = 150;
    private static final Pattern CODE = Pattern.compile("[A-Z0-9][A-Z0-9._-]{2,39}");

    private KitRegles() {
    }

    /** Code saisi ou scanne : espaces retires aux bords, majuscules. */
    public static String normaliserCode(String code) {
        return code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
    }

    /** Motif du refus du code, ou null s'il est valable (apres normalisation). */
    public static String refusCode(String code) {
        String c = normaliserCode(code);
        if (c.isEmpty()) {
            return "Le code du kit est obligatoire.";
        }
        if (!CODE.matcher(c).matches()) {
            return "Code du kit : 3 à 40 caractères, lettres, chiffres, tiret, point ou souligné, sans espace.";
        }
        return null;
    }

    public static String refusLibelle(String libelle) {
        String l = libelle == null ? "" : libelle.trim();
        if (l.length() < 2) {
            return "Le nom du kit est obligatoire (2 caractères au moins).";
        }
        if (l.length() > LIBELLE_MAX) {
            return "Nom du kit : " + LIBELLE_MAX + " caractères au plus.";
        }
        return null;
    }

    /** Composant tel que recu : produit et quantite par kit. */
    public static final class Composant {
        public final String produitId;
        public final int quantite;

        public Composant(String produitId, int quantite) {
            this.produitId = produitId;
            this.quantite = quantite;
        }

        @Override
        public boolean equals(Object o) {
            if (!(o instanceof Composant)) {
                return false;
            }
            Composant c = (Composant) o;
            return quantite == c.quantite && Objects.equals(produitId, c.produitId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(produitId, quantite);
        }

        @Override
        public String toString() {
            return produitId + "x" + quantite;
        }
    }

    /** Motif du refus de la liste des composants, ou null. */
    public static String refusComposants(List<Composant> composants) {
        if (composants == null || composants.isEmpty()) {
            return "Le kit doit avoir au moins un produit.";
        }
        Set<String> vus = new HashSet<>();
        long boites = 0;
        for (Composant c : composants) {
            if (c == null || c.produitId == null || c.produitId.trim().isEmpty()) {
                return "Un produit du kit n'est pas renseigné.";
            }
            if (!vus.add(c.produitId)) {
                return "Un produit figure deux fois dans le kit : regroupez-le sur une seule ligne.";
            }
            if (c.quantite < 1 || c.quantite > QUANTITE_MAX) {
                return "Quantité par kit : de 1 à " + QUANTITE_MAX + ".";
            }
            boites += c.quantite;
        }
        if (boites < 2) {
            return "Un kit regroupe au moins deux boîtes (un seul produit en une boîte n'est pas un kit).";
        }
        return null;
    }

    /** Memes produits et memes quantites, quel que soit l'ordre (modification sans effet sur les composants). */
    public static boolean memesComposants(List<Composant> a, List<Composant> b) {
        return new HashSet<>(a).equals(new HashSet<>(b)) && a.size() == b.size();
    }

    /** Nombre de kits que le stock permet : min(stock / quantite), stock negatif compte pour 0. */
    public static int disponibilite(List<Integer> stocks, List<Integer> quantites) {
        if (stocks.isEmpty() || stocks.size() != quantites.size()) {
            return 0;
        }
        int min = Integer.MAX_VALUE;
        for (int i = 0; i < stocks.size(); i++) {
            int s = Math.max(0, stocks.get(i) == null ? 0 : stocks.get(i));
            int q = quantites.get(i);
            if (q <= 0) {
                return 0;
            }
            min = Math.min(min, s / q);
        }
        return min;
    }

    /** Motif du refus du nombre de kits, ou null. */
    public static String refusNombre(int nombre) {
        if (nombre < 1 || nombre > NOMBRE_MAX) {
            return "Nombre de kits : de 1 à " + NOMBRE_MAX + ".";
        }
        return null;
    }

    /** Quantite de chaque produit pour ce nombre de kits (ordre des composants). */
    public static Map<String, Integer> lignesAttendues(List<Composant> composants, int nombre) {
        Map<String, Integer> m = new LinkedHashMap<>();
        for (Composant c : composants) {
            m.put(c.produitId, Math.multiplyExact(c.quantite, nombre));
        }
        return m;
    }

    /**
     * Ecarts entre les lignes d'un kit dans la vente (produit -> quantite, plusieurs lignes du meme produit
     * additionnees par l'appelant) et ce que la version du kit exige ; liste vide quand le kit est complet.
     */
    public static List<String> ecarts(List<Composant> composants, int nombre, Map<String, Integer> lignes) {
        List<String> e = new ArrayList<>();
        Map<String, Integer> attendu = lignesAttendues(composants, nombre);
        for (Map.Entry<String, Integer> a : attendu.entrySet()) {
            Integer vu = lignes.get(a.getKey());
            if (!a.getValue().equals(vu)) {
                e.add(a.getKey() + " : " + (vu == null ? 0 : vu) + " au lieu de " + a.getValue());
            }
        }
        for (String p : lignes.keySet()) {
            if (!attendu.containsKey(p)) {
                e.add(p + " : produit étranger au kit");
            }
        }
        return Collections.unmodifiableList(e);
    }

    /** Somme des montants des lignes (montant du kit vendu), sans depassement silencieux. */
    public static int montant(List<Integer> montantsLignes) {
        int s = 0;
        for (Integer m : montantsLignes) {
            s = Math.addExact(s, m == null ? 0 : m);
        }
        return s;
    }

    /**
     * Une seule ligne par produit dans la vente : quantite de la ligne quand la part d'un kit passe de
     * {@code ancienKit} a {@code nouveauKit} (boites hors kit et autres kits inchanges). 0 : la ligne est retiree.
     */
    public static int quantiteLigne(int ligne, int ancienKit, int nouveauKit) {
        if (ancienKit < 0 || nouveauKit < 0 || ancienKit > ligne) {
            throw new IllegalArgumentException("part de kit incoherente : ligne " + ligne + ", part " + ancienKit);
        }
        return Math.addExact(ligne - ancienKit, nouveauKit);
    }

    /** Quantite tapee sur une ligne qui porte des kits : jamais sous la part des kits. */
    public static boolean quantiteLigneAcceptee(int nouvelle, int partKits) {
        return nouvelle >= partKits && nouvelle > 0;
    }

    /** Type de vente autorise : comptant (1) ou carnet (3), jamais assurance (2) ni depot. */
    public static boolean typeVenteAutorise(String typeVenteId) {
        return "1".equals(typeVenteId) || "3".equals(typeVenteId);
    }
}
