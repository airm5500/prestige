package util.interactions;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Interactions entre les produits d'une vente, calculees avec la seule table locale t_interaction (support et decisions
 * du 08/12/2026 : la vente ne depend jamais d'un site internet). Calcul pur (InteractionsLocalesCoherenceTest).
 *
 * Un produit a des membres : ses substances (DCI de t_famille_dci, une DCI composee « A + B » donnant aussi A et B) et
 * les classes de ces substances (t_interaction_classe). Un couple (A, B) actif de la table donne une alerte pour chaque
 * paire de produits distincts dont l'un porte A et l'autre B. Une meme paire de produits et un meme couple de cles ne
 * donnent qu'une alerte (la plus grave ; a gravite egale, celle qui n'est pas a relire). Tri : gravite decroissante,
 * puis noms.
 */
public final class InteractionsLocales {

    public static final String DCI = "DCI";
    public static final String CLASSE = "CLASSE";

    /** Libelles des niveaux, de 1 a 4. */
    public static String niveau(int gravite) {
        switch (gravite) {
        case 4:
            return "Contre-indication";
        case 3:
            return "Association déconseillée";
        case 2:
            return "Précaution d'emploi";
        default:
            return "À prendre en compte";
        }
    }

    /** Un membre d'un produit : substance ou classe, cle normalisee et libelle. */
    public static final class Membre {
        public final String type, cle, libelle;

        public Membre(String type, String cle, String libelle) {
            this.type = type;
            this.cle = cle;
            this.libelle = libelle;
        }
    }

    /**
     * Un produit de la vente : identifiant, nom affiche, membres (cle typee -> membre). Une classe et une substance de
     * meme nom restent distinctes (contre-verification du 09/12) : la cle est « type|cle ».
     */
    public static final class Produit {
        public final String id, nom;
        public final Map<String, Membre> membres = new LinkedHashMap<>();

        public Produit(String id, String nom) {
            this.id = id;
            this.nom = nom;
        }
    }

    /** Un couple de la table. */
    public static final class Couple {
        public final String id, typeA, cleA, libelleA, typeB, cleB, libelleB, analyse, conseil, source;
        public final int gravite;
        public final boolean aRelire;

        public Couple(String id, String typeA, String cleA, String libelleA, String typeB, String cleB, String libelleB,
                int gravite, String analyse, String conseil, String source, boolean aRelire) {
            this.id = id;
            this.typeA = typeA;
            this.cleA = cleA;
            this.libelleA = libelleA;
            this.typeB = typeB;
            this.cleB = cleB;
            this.libelleB = libelleB;
            this.gravite = gravite;
            this.analyse = analyse;
            this.conseil = conseil;
            this.source = source;
            this.aRelire = aRelire;
        }
    }

    private InteractionsLocales() {
    }

    /** Booleen lu en base : TINYINT(1) arrive en Boolean par le pilote MariaDB, TINYINT en nombre. */
    public static boolean vrai(Object v) {
        return v instanceof Boolean ? (Boolean) v : v instanceof Number && ((Number) v).intValue() != 0;
    }

    /** Cle d'un libelle : sans accents ni casse, lettres et chiffres separes par un seul espace. */
    public static String cle(String s) {
        String n = Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return n.toLowerCase().replaceAll("[^a-z0-9]+", " ").trim();
    }

    /**
     * Substances d'un nom de DCI : le nom entier, et chaque composant d'une association (« + », « / », « , », « et »
     * entoure d'espaces). Cles non vides, sans doublon.
     */
    public static List<String[]> substances(String nomDci) {
        List<String[]> r = new ArrayList<>();
        Set<String> vues = new LinkedHashSet<>();
        String nom = nomDci == null ? "" : nomDci.trim();
        ajouter(r, vues, nom);
        String[] parts = nom.split("\\s*[+/,]\\s*|\\s+(?i:et)\\s+");
        if (parts.length > 1) {
            for (String p : parts) {
                ajouter(r, vues, p.trim());
            }
        }
        return r;
    }

    private static void ajouter(List<String[]> r, Set<String> vues, String libelle) {
        String c = cle(libelle);
        if (!c.isEmpty() && vues.add(c)) {
            r.add(new String[] { c, libelle });
        }
    }

    /**
     * Membres d'un produit : ses substances, puis les classes de ces substances ({@code classes} : cle de substance ->
     * [cle de classe, libelle de classe]...).
     */
    public static void completer(Produit p, Collection<String> nomsDci, Map<String, List<String[]>> classes) {
        for (String nom : nomsDci) {
            for (String[] s : substances(nom)) {
                p.membres.putIfAbsent(typee(DCI, s[0]), new Membre(DCI, s[0], s[1]));
            }
        }
        List<Membre> subs = new ArrayList<>(p.membres.values());
        for (Membre m : subs) {
            for (String[] c : classes.getOrDefault(m.cle, List.of())) {
                p.membres.putIfAbsent(typee(CLASSE, c[0]), new Membre(CLASSE, c[0], c[1]));
            }
        }
    }

    /** Cle typee d'un membre ou d'un cote de couple : « DCI|cle » ou « CLASSE|cle ». */
    public static String typee(String type, String cle) {
        return (CLASSE.equalsIgnoreCase(type == null ? "" : type.trim()) ? CLASSE : DCI) + "|" + cle;
    }

    /**
     * Rangement d'un couple : cles dans l'ordre alphabetique ; a cle egale (classe et substance homonymes), la classe
     * d'abord. Vrai si (ta, ka) doit passer apres (tb, kb).
     */
    public static boolean inverser(String ta, String ka, String tb, String kb) {
        int d = ka.compareTo(kb);
        return d > 0 || (d == 0 && typee(ta, ka).compareTo(typee(tb, kb)) > 0);
    }

    /** Cles de substances de tous les produits (pour lire les classes en une requete). */
    public static Set<String> clesSubstances(Collection<String> nomsDci) {
        Set<String> r = new LinkedHashSet<>();
        for (String n : nomsDci) {
            for (String[] s : substances(n)) {
                r.add(s[0]);
            }
        }
        return r;
    }

    public static JSONArray alertes(List<Produit> produits, List<Couple> couples) {
        Map<String, List<Couple>> parCle = new HashMap<>();
        for (Couple c : couples) {
            String ta = typee(c.typeA, c.cleA), tb = typee(c.typeB, c.cleB);
            parCle.computeIfAbsent(ta, k -> new ArrayList<>()).add(c);
            if (!ta.equals(tb)) {
                parCle.computeIfAbsent(tb, k -> new ArrayList<>()).add(c);
            }
        }
        List<Produit> distincts = new ArrayList<>();
        Set<String> ids = new LinkedHashSet<>();
        for (Produit p : produits) {
            if (ids.add(p.id)) {
                distincts.add(p);
            }
        }
        Map<String, Object[]> retenues = new LinkedHashMap<>(); // cle -> {couple, produit A, produit B}
        for (int i = 0; i < distincts.size(); i++) {
            Produit a = distincts.get(i);
            for (int j = i + 1; j < distincts.size(); j++) {
                Produit b = distincts.get(j);
                for (String ca : a.membres.keySet()) {
                    for (Couple c : parCle.getOrDefault(ca, List.of())) {
                        String ta = typee(c.typeA, c.cleA), tb = typee(c.typeB, c.cleB);
                        boolean ab = a.membres.containsKey(ta) && b.membres.containsKey(tb);
                        boolean ba = a.membres.containsKey(tb) && b.membres.containsKey(ta);
                        if (!ab && !ba) {
                            continue;
                        }
                        Produit pa = ab ? a : b, pb = ab ? b : a;
                        String cle = a.id + "~" + b.id + "|" + ta + "~" + tb;
                        Object[] avant = retenues.get(cle);
                        if (avant == null || meilleur(c, (Couple) avant[0])) {
                            retenues.put(cle, new Object[] { c, pa, pb });
                        }
                    }
                }
            }
        }
        List<JSONObject> out = new ArrayList<>();
        for (Object[] r : retenues.values()) {
            Couple c = (Couple) r[0];
            Produit pa = (Produit) r[1], pb = (Produit) r[2];
            out.add(new JSONObject().put("produitA", pa.id).put("nomA", pa.nom).put("produitB", pb.id)
                    .put("nomB", pb.nom).put("classeA", c.libelleA).put("classeB", c.libelleB)
                    .put("niveau", niveau(c.gravite)).put("gravite", c.gravite)
                    .put("analyse", c.analyse == null ? "" : c.analyse)
                    .put("conseilDispensateur", c.conseil == null ? "" : c.conseil).put("conseilPrescripteur", "")
                    .put("aRelire", c.aRelire).put("source", c.source).put("couple", c.id));
        }
        out.sort(Comparator.<JSONObject> comparingInt(o -> -o.getInt("gravite")).thenComparing(o -> o.getString("nomA"))
                .thenComparing(o -> o.getString("nomB")).thenComparing(o -> o.getString("classeA"))
                .thenComparing(o -> o.getString("classeB")));
        return new JSONArray(out);
    }

    /** Plus grave ; a gravite egale, celui qui n'est pas a relire ; sinon le plus petit identifiant. */
    static boolean meilleur(Couple c, Couple avant) {
        if (c.gravite != avant.gravite) {
            return c.gravite > avant.gravite;
        }
        if (c.aRelire != avant.aRelire) {
            return !c.aRelire;
        }
        return c.id.compareTo(avant.id) < 0;
    }
}
