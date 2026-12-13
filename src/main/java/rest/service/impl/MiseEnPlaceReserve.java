package rest.service.impl;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Demande du 12/12 (ferke) : regles de la mise en place de la reserve a partir des anciennes fiches de reserve, sans
 * base ni transaction pour etre verifiees seules (MiseEnPlaceReserveCoherenceTest).
 *
 * <p>
 * Avant la gestion de reserve, la reserve d'un produit vivait sur une seconde fiche : CIP precede d'un R (R3232018 pour
 * 3232018) ou fiche nommee « RV … » dont le CIP est celui du produit suivi d'un chiffre (80542311 pour 8054231).
 * Decision du 13/12 : le stock de la fiche R est AJOUTE a la reserve du produit principal ; la fiche R passe a 0. Le
 * stock total de l'officine (principal + fiche R) ne change pas : il n'est jamais depasse et rien ne se perd.
 */
public final class MiseEnPlaceReserve {

    public static final String FIABLE = "SURE";
    public static final String A_CONFIRMER = "A_CONFIRMER";
    public static final String MANUELLE = "MANUELLE";
    public static final String SANS_PRINCIPAL = "SANS_PRINCIPAL";

    private static final Pattern MOTS_RESERVE = Pattern.compile("\\b(RESERVE|RESERV|RESRV|RESV|RES)\\b");
    private static final Pattern NOMBRES = Pattern.compile("\\d+");

    private MiseEnPlaceReserve() {
    }

    /** CIP nettoye : sans tabulation, retour chariot ni espace, en majuscules. */
    public static String cip(String brut) {
        return brut == null ? "" : brut.replaceAll("[\\s\\u00A0]+", "").toUpperCase(Locale.ROOT);
    }

    /** Fiche de reserve d'avant la gestion de reserve : CIP commencant par R, ou designation commencant par « RV ». */
    public static boolean estFicheReserve(String cipBrut, String designation) {
        String c = cip(cipBrut);
        String n = designation == null ? "" : designation.trim().toUpperCase(Locale.ROOT);
        return c.startsWith("R") || n.startsWith("RV ");
    }

    /**
     * CIP a essayer pour retrouver le produit principal, dans l'ordre : sans le R (ou RV) de tete, puis sans le dernier
     * chiffre (fiches « RV » a CIP + 1). Jamais le CIP de la fiche elle-meme.
     */
    public static List<String[]> cipsCandidats(String cipBrut) {
        String c = cip(cipBrut);
        String base = c.replaceFirst("^RV?", "");
        List<String[]> out = new ArrayList<>();
        if (!base.isEmpty() && !base.equals(c)) {
            out.add(new String[] { base, "CIP sans le R" });
        }
        if (base.length() > 1 && (base.endsWith("1") || base.length() >= 8)) {
            String court = base.substring(0, base.length() - 1);
            if (!court.equals(c)) {
                out.add(new String[] { court, "CIP sans le dernier chiffre" });
            }
        }
        return out;
    }

    /** CIP sans zero de tete (09001165 -> 9001165) ; inchange s'il ne reste rien. */
    public static String sansZeros(String cipBrut) {
        String c = cip(cipBrut);
        String s = c.replaceFirst("^0+", "");
        return s.isEmpty() ? c : s;
    }

    /**
     * Demande du 13/12 : deux designations compatibles pour une correspondance approchee (CIP voisin, nom proche) :
     * meme premier mot et nombres compatibles (dosage, conditionnement). RV DOLIPRANE 300MG n'est pas DOLIPRANE 500MG.
     * Contre-verification Codex : quand les deux noms portent un dosage (MG, G, MCG, UI, %), les dosages sont les memes
     * (500MG n'est pas 500MG/150MG) ; les autres nombres (volume, conditionnement) peuvent manquer d'un cote.
     */
    public static boolean nomsCompatibles(String a, String b) {
        String x = nom(a);
        String y = nom(b);
        if (x.isEmpty() || y.isEmpty() || !x.split(" ")[0].equals(y.split(" ")[0])) {
            return false;
        }
        Set<String> nx = nombres(x);
        Set<String> ny = nombres(y);
        if (!(nx.containsAll(ny) || ny.containsAll(nx))) {
            return false;
        }
        Set<String> dx = dosages(a);
        Set<String> dy = dosages(b);
        return dx.isEmpty() || dy.isEmpty() || dx.equals(dy);
    }

    /*
     * contre-verification Codex (5b) : lu sur la designation brute (le nom comparable perd « % » et la virgule),
     * decimales comprises (0,5MG n'est pas 5MG), unite suivie d'un X de conditionnement acceptee (200MGX10)
     */
    private static final Pattern DOSAGE = Pattern.compile("(\\d+(?:[.,]\\d+)?) ?(MCG|MG|UI|G|%)(?![A-WYZ])");

    /** Dosages d'une designation : « 500MG », « 1G », « 0.5MG », « 10% » (nombre et unite). */
    private static Set<String> dosages(String designation) {
        Set<String> out = new HashSet<>();
        if (designation == null) {
            return out;
        }
        String d = Normalizer.normalize(designation, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toUpperCase(Locale.ROOT);
        Matcher m = DOSAGE.matcher(d);
        while (m.find()) {
            out.add(m.group(1).replace(',', '.') + m.group(2));
        }
        return out;
    }

    /** Designation comparable : sans accents, sans « RV » de tete ni mots « RESERVE », ponctuation en espaces. */
    public static String nom(String designation) {
        if (designation == null) {
            return "";
        }
        String n = Normalizer.normalize(designation, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toUpperCase(Locale.ROOT);
        n = n.replaceFirst("^\\s*RV\\s*", "");
        n = MOTS_RESERVE.matcher(n).replaceAll(" ");
        n = n.replaceAll("[^A-Z0-9]+", " ");
        return n.replaceAll("\\s+", " ").trim();
    }

    /** Ressemblance de deux designations (0 a 1), ratio de Ratcliff-Obershelp sur les noms comparables. */
    public static double ressemblance(String a, String b) {
        String x = nom(a);
        String y = nom(b);
        if (x.isEmpty() && y.isEmpty()) {
            return 1d;
        }
        int total = x.length() + y.length();
        return total == 0 ? 0d : 2d * communs(x, y) / total;
    }

    private static int communs(String a, String b) {
        if (a.isEmpty() || b.isEmpty()) {
            return 0;
        }
        int bestI = 0;
        int bestJ = 0;
        int best = 0;
        int[][] l = new int[a.length() + 1][b.length() + 1];
        for (int i = 1; i <= a.length(); i++) {
            for (int j = 1; j <= b.length(); j++) {
                if (a.charAt(i - 1) == b.charAt(j - 1)) {
                    l[i][j] = l[i - 1][j - 1] + 1;
                    if (l[i][j] > best) {
                        best = l[i][j];
                        bestI = i;
                        bestJ = j;
                    }
                }
            }
        }
        if (best == 0) {
            return 0;
        }
        return best + communs(a.substring(0, bestI - best), b.substring(0, bestJ - best))
                + communs(a.substring(bestI), b.substring(bestJ));
    }

    private static Set<String> nombres(String n) {
        Set<String> out = new HashSet<>();
        Matcher m = NOMBRES.matcher(n);
        while (m.find()) {
            out.add(m.group());
        }
        return out;
    }

    /**
     * Fiabilite d'une correspondance trouvee automatiquement : SURE si le premier mot est le meme, si les nombres de
     * l'une sont tous dans l'autre (dosage, conditionnement) et si les noms se ressemblent a 60 % au moins ; sinon a
     * confirmer par l'utilisateur. Exemple a confirmer : RV PARACETAMOL UBI 500MG CPR / PARACETAMOL UBI 120MG/5ML SP.
     */
    public static String fiabilite(String nomFicheR, String nomPrincipal) {
        String a = nom(nomFicheR);
        String b = nom(nomPrincipal);
        if (a.isEmpty() || b.isEmpty()) {
            return A_CONFIRMER;
        }
        boolean premierMot = a.split(" ")[0].equals(b.split(" ")[0]);
        Set<String> na = nombres(a);
        Set<String> nb = nombres(b);
        boolean nombresOk = nb.containsAll(na) || na.containsAll(nb);
        return premierMot && nombresOk && ressemblance(a, b) >= 0.6 ? FIABLE : A_CONFIRMER;
    }

    // ----------------------------------------------------------------------------------------- lecture du fichier

    /** Une ligne lue du fichier : identifiant et/ou CIP, stock (null si absent ou illisible), numero de ligne. */
    public static final class LigneFichier {

        public final int numero;
        public final String id;
        public final String cip;
        public final Integer stock;

        LigneFichier(int numero, String id, String cip, Integer stock) {
            this.numero = numero;
            this.id = id;
            this.cip = cip;
            this.stock = stock;
        }
    }

    /** Resultat de la lecture : lignes lues, ou refus (motif) si l'en-tete ne permet pas de retrouver les produits. */
    public static final class Lecture {

        public final String refus;
        public final List<LigneFichier> lignes;

        Lecture(String refus, List<LigneFichier> lignes) {
            this.refus = refus;
            this.lignes = lignes;
        }
    }

    /**
     * Lit un tableau (CSV deja decoupe en cellules, ou feuille Excel) : la premiere ligne non vide est l'en-tete.
     * Colonnes reconnues : « ID » (identifiant du produit), « CIP », et le stock (« Stock rayon », « Stock », «
     * Quantité », « Qté »). Il faut au moins ID ou CIP.
     */
    public static Lecture lire(List<List<String>> tableau) {
        List<LigneFichier> out = new ArrayList<>();
        int entete = -1;
        for (int i = 0; tableau != null && i < tableau.size(); i++) {
            if (!vide(tableau.get(i))) {
                entete = i;
                break;
            }
        }
        if (entete < 0) {
            return new Lecture("Fichier vide.", out);
        }
        List<String> e = tableau.get(entete);
        int colId = -1;
        int colCip = -1;
        int colStock = -1;
        int prioriteStock = 99;
        for (int c = 0; c < e.size(); c++) {
            String t = nom(e.get(c));
            if (t.equals("ID") || t.equals("IDENTIFIANT") || t.equals("LG FAMILLE ID")) {
                colId = colId < 0 ? c : colId;
            } else if (t.equals("CIP") || t.equals("CODE CIP") || t.equals("INT CIP")) {
                colCip = colCip < 0 ? c : colCip;
            } else {
                int p = t.equals("STOCK RAYON") ? 0 : t.equals("STOCK") ? 1 : t.equals("QUANTITE") || t.equals("QTE")
                        ? 2 : t.startsWith("STOCK") && !t.contains("RESERVE") ? 3 : 99;
                if (p < prioriteStock) {
                    prioriteStock = p;
                    colStock = c;
                }
            }
        }
        if (colId < 0 && colCip < 0) {
            return new Lecture("En-tête sans colonne « ID » ni « CIP » : utilisez l'export des produits d'un"
                    + " emplacement (menu Emplacements).", out);
        }
        for (int i = entete + 1; i < tableau.size(); i++) {
            List<String> l = tableau.get(i);
            if (vide(l)) {
                continue;
            }
            String id = cellule(l, colId).trim();
            String c = cip(cellule(l, colCip));
            Integer stock = colStock < 0 ? null : entier(cellule(l, colStock));
            if (id.isEmpty() && c.isEmpty()) {
                continue;
            }
            out.add(new LigneFichier(i + 1, id, c, stock));
        }
        return new Lecture(null, out);
    }

    private static boolean vide(List<String> l) {
        if (l == null) {
            return true;
        }
        for (String s : l) {
            if (s != null && !s.trim().isEmpty()) {
                return false;
            }
        }
        return true;
    }

    private static String cellule(List<String> l, int c) {
        return c < 0 || c >= l.size() || l.get(c) == null ? "" : l.get(c);
    }

    /** Entier d'une cellule (« 12 », « 12,0 », « 12.0 », « 1 200 ») ; null si ce n'est pas un entier. */
    static Integer entier(String brut) {
        if (brut == null) {
            return null;
        }
        String s = brut.replaceAll("[\\s\\u00A0]+", "").replace(',', '.');
        if (s.isEmpty()) {
            return null;
        }
        try {
            double d = Double.parseDouble(s);
            if (d != Math.rint(d) || Math.abs(d) > Integer.MAX_VALUE) {
                return null;
            }
            return (int) d;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * Decoupe un texte CSV (separateur « ; », « , » ou tabulation, choisi d'apres l'en-tete ; guillemets doubles,
     * guillemet double echappe par un second ; marque d'ordre UTF-8 retiree).
     */
    public static List<List<String>> decouperCsv(String texte) {
        List<List<String>> out = new ArrayList<>();
        if (texte == null) {
            return out;
        }
        String t = texte.startsWith("﻿") ? texte.substring(1) : texte;
        int finEntete = t.indexOf('\n');
        String entete = finEntete < 0 ? t : t.substring(0, finEntete);
        char sep = compter(entete, ';') >= compter(entete, ',')
                ? (compter(entete, ';') >= compter(entete, '\t') ? ';' : '\t')
                : (compter(entete, ',') >= compter(entete, '\t') ? ',' : '\t');
        List<String> ligne = new ArrayList<>();
        StringBuilder cel = new StringBuilder();
        boolean guillemets = false;
        for (int i = 0; i < t.length(); i++) {
            char ch = t.charAt(i);
            if (guillemets) {
                if (ch == '"') {
                    if (i + 1 < t.length() && t.charAt(i + 1) == '"') {
                        cel.append('"');
                        i++;
                    } else {
                        guillemets = false;
                    }
                } else {
                    cel.append(ch);
                }
            } else if (ch == '"') {
                guillemets = true;
            } else if (ch == sep) {
                ligne.add(cel.toString());
                cel.setLength(0);
            } else if (ch == '\n' || ch == '\r') {
                if (ch == '\r' && i + 1 < t.length() && t.charAt(i + 1) == '\n') {
                    i++;
                }
                ligne.add(cel.toString());
                cel.setLength(0);
                out.add(ligne);
                ligne = new ArrayList<>();
            } else {
                cel.append(ch);
            }
        }
        if (cel.length() > 0 || !ligne.isEmpty()) {
            ligne.add(cel.toString());
            out.add(ligne);
        }
        return out;
    }

    private static int compter(String s, char c) {
        int n = 0;
        for (int i = 0; i < s.length(); i++) {
            if (s.charAt(i) == c) {
                n++;
            }
        }
        return n;
    }

    // ------------------------------------------------------------------------------------------------- calcul

    /** Resultat du calcul d'une ligne : soit un refus (motif), soit la quantite reprise et les stocks apres. */
    public static final class Resultat {

        public final String refus;
        public final int quantite;
        public final int rayonApres;
        public final int reserveApres;
        public final int sourceApres;

        private Resultat(String refus, int quantite, int rayonApres, int reserveApres, int sourceApres) {
            this.refus = refus;
            this.quantite = quantite;
            this.rayonApres = rayonApres;
            this.reserveApres = reserveApres;
            this.sourceApres = sourceApres;
        }

        public boolean accepte() {
            return refus == null;
        }

        static Resultat refus(String motif) {
            return new Resultat(motif, 0, 0, 0, 0);
        }
    }

    /**
     * Calcul de la reprise d'une ligne, avec les valeurs vues a l'ecran et les valeurs lues sous verrou.
     *
     * @param sansPrincipal
     *            aucun produit principal choisi
     * @param fiabilite
     *            SURE, A_CONFIRMER ou MANUELLE
     * @param confirme
     *            l'utilisateur a confirme une correspondance a confirmer
     * @param sourceVu
     *            stock de la fiche R affiche
     * @param sourceActuel
     *            stock (rayon) de la fiche R en base
     * @param sourceReserve
     *            reserve propre de la fiche R en base (doit etre nulle)
     * @param rayonVu
     *            rayon du principal affiche
     * @param reserveVu
     *            reserve du principal affichee
     * @param rayonActuel
     *            rayon du principal en base
     * @param reserveActuel
     *            reserve du principal en base (0 si elle n'existe pas encore)
     */
    public static Resultat calculer(boolean sansPrincipal, String fiabilite, boolean confirme, Integer sourceVu,
            int sourceActuel, int sourceReserve, Integer rayonVu, Integer reserveVu, int rayonActuel,
            int reserveActuel) {
        if (sansPrincipal) {
            return Resultat.refus("Aucun produit principal : choisissez-le avant de valider.");
        }
        if (A_CONFIRMER.equals(fiabilite) && !confirme) {
            return Resultat
                    .refus("Correspondance à confirmer : vérifiez le produit principal puis cochez « Confirmé ».");
        }
        if (sourceVu == null || rayonVu == null || reserveVu == null) {
            return Resultat.refus("Valeurs affichées manquantes : rechargez la mise en place.");
        }
        if (sourceActuel != sourceVu || rayonActuel != rayonVu || reserveActuel != reserveVu) {
            return Resultat.refus("Le stock a changé depuis l'affichage (fiche R " + sourceActuel + ", rayon "
                    + rayonActuel + ", réserve " + reserveActuel + ") : vérifiez puis validez de nouveau.");
        }
        if (sourceActuel < 0) {
            return Resultat
                    .refus("Stock négatif sur la fiche R (" + sourceActuel + ") : à corriger par un inventaire.");
        }
        if (sourceActuel == 0) {
            return Resultat.refus("Rien à reprendre : la fiche R est à 0.");
        }
        if (sourceReserve != 0) {
            return Resultat.refus("La fiche R a elle-même une réserve (" + sourceReserve + ") : à traiter d'abord.");
        }
        if (rayonActuel < 0 || reserveActuel < 0) {
            return Resultat.refus("Stock négatif sur le produit principal (rayon " + rayonActuel + ", réserve "
                    + reserveActuel + ") : à corriger par un inventaire.");
        }
        if ((long) reserveActuel + sourceActuel > Integer.MAX_VALUE) {
            return Resultat.refus("Quantité hors limite.");
        }
        return new Resultat(null, sourceActuel, rayonActuel, reserveActuel + sourceActuel, 0);
    }
}
