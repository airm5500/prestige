package rest.service.impl;

import fileupload.FichierRefuse;
import fileupload.LignesFichier;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Import des mois repris d'un autre logiciel (decision du 29/12 : CSV, Excel et PDF). Lecture seule : rien n'est ecrit
 * ici. Une ligne de titres nomme les colonnes (dans n'importe quel ordre), puis une ligne par mois. Ce qui est douteux
 * (colonne incertaine, deux montants dans la meme colonne, mois en double, montant mal ecrit) est refuse avec son
 * motif, jamais devine : c'est ce qui rend la lecture d'un PDF sure.
 */
public final class RepriseImport {

    /** Champs lus, dans l'ordre de la saisie : 0 et 1 obligatoires, 4 a 7 en saisie detaillee seulement. */
    static final String[] CLES = { "caTtc", "achatsTtc", "caHt", "nbVentes", "comptant", "credit", "marge", "tva" };
    static final String[] TITRES = { "CA TTC", "Achats TTC", "CA HT", "Nombre de ventes", "Comptant TTC", "Crédit TTC",
            "Marge", "TVA" };
    static final int MOIS_MAX = 600;
    private static final int MOIS = 8, ANNEE = 9, INCONNU = -1, INCERTAIN = -2;
    private static final int IGNOREES_MAX = 20;

    private RepriseImport() {
    }

    /** Un mois du fichier ; {@code erreur} non nul : la ligne ne peut pas etre importee. */
    public static final class Ligne {
        public int numero;
        public String mois;
        public final Long[] v = new Long[8];
        public String erreur;
        /** Comme {@code erreur}, pour les colonnes de la saisie detaillee : sans effet en saisie simple. */
        public String erreurDetail;
        public boolean arrondi;

        private void refuser(int champ, String motif) {
            if (champ < 4) {
                erreur = motif;
            } else {
                erreurDetail = motif;
            }
        }
    }

    public static final class Lecture {
        public String format = "";
        /** Le fichier entier est refuse. */
        public String erreur;
        /** Le fichier entier est refuse en saisie detaillee seulement. */
        public String erreurDetail;
        /** Titre lu dans le fichier pour chaque champ, null si la colonne manque. */
        public final String[] colonnes = new String[8];
        public final List<Ligne> lignes = new ArrayList<>();
        /** Lignes du tableau sans mois ou sans montant. */
        public final List<String> ignorees = new ArrayList<>();
        public final List<String> alertes = new ArrayList<>();
    }

    /** Une case : texte et etendue horizontale (points d'un PDF, ou rang de la colonne). */
    private static final class Case {
        final String texte;
        final float x0, x1;
        int champ = INCONNU;

        Case(String texte, float x0, float x1) {
            this.texte = texte.trim();
            this.x0 = x0;
            this.x1 = x1;
        }
    }

    private static final class Total {
        String annee;
        final BigDecimal[] v = new BigDecimal[8];
    }

    public static Lecture lire(byte[] f) {
        Lecture l = new Lecture();
        try {
            if (f == null || f.length == 0) {
                l.erreur = "Le fichier est vide.";
            } else if (estPdf(f)) {
                l.format = "PDF";
                List<List<Case>> rangs = new ArrayList<>();
                for (ReleveModele.LigneBrute b : ReleveGrossistePdf.lignes(new ByteArrayInputStream(f))) {
                    List<Case> r = new ArrayList<>();
                    b.cellules.forEach(c -> r.add(new Case(c.texte, c.x0, c.x1)));
                    rangs.add(r);
                }
                if (new com.itextpdf.text.pdf.PdfReader(f).getNumberOfPages() > ReleveGrossistePdf.PAGES_MAX
                        || rangs.size() >= ReleveGrossistePdf.LIGNES_MAX) {
                    /* le lecteur s'arrete a cette limite : le reste serait perdu sans le dire */
                    l.erreur = "Ce PDF est trop long pour un tableau mensuel (" + ReleveGrossistePdf.PAGES_MAX
                            + " pages au plus).";
                } else if (rangs.isEmpty()) {
                    l.erreur = "Ce PDF ne contient pas de texte (document scanné ou image) : il ne peut pas être lu."
                            + " Utilisez un fichier Excel ou CSV.";
                } else {
                    analyser(l, rangs, false);
                }
            } else if (LignesFichier.estExcel(f)) {
                l.format = "Excel";
                analyser(l, cases(LignesFichier.excel(f)), true);
            } else {
                l.format = "CSV";
                List<List<Case>> choix = null;
                int meilleur = -1;
                for (char s : new char[] { ';', '\t', '|', ',' }) {
                    List<List<Case>> r;
                    try {
                        r = cases(LignesFichier.csv(f, s));
                    } catch (FichierRefuse e) {
                        throw e;
                    } catch (IOException | IllegalStateException e) {
                        continue; // guillemets impossibles avec ce separateur
                    }
                    int t = titres(r), n = t < 0 ? 0 : reconnus(r.get(t));
                    if (n > meilleur) {
                        meilleur = n;
                        choix = r;
                    }
                }
                analyser(l, choix == null ? Collections.emptyList() : choix, false);
            }
        } catch (FichierRefuse e) {
            /* seule la limite de poids d'un classeur (5 Mo) dit quoi faire */
            l.erreur = e.getMessage().contains("5 Mo") ? e.getMessage() + "."
                    : "Le fichier est trop grand pour un tableau mensuel (une ligne par mois attendue).";
        } catch (IOException | RuntimeException e) {
            l.erreur = "Le fichier n'a pas pu être lu : il est abîmé, protégé, ou n'est ni un CSV, ni un Excel, ni un PDF.";
        }
        if (l.erreur != null) {
            l.lignes.clear();
        }
        return l;
    }

    private static boolean estPdf(byte[] f) {
        return new String(f, 0, Math.min(f.length, 1024), StandardCharsets.ISO_8859_1).contains("%PDF-");
    }

    private static List<List<Case>> cases(List<List<String>> lignes) {
        List<List<Case>> r = new ArrayList<>();
        for (List<String> l : lignes) {
            List<Case> c = new ArrayList<>();
            for (int i = 0; i < l.size(); i++) {
                if (l.get(i) != null && !blanc(l.get(i))) {
                    c.add(new Case(l.get(i), i, i + 0.5f));
                }
            }
            r.add(c);
        }
        return r;
    }

    private static boolean blanc(String t) {
        return espaces(t).trim().isEmpty();
    }

    private static String espaces(String t) {
        return t.replace('\u00a0', ' ').replace('\u202f', ' ').replace('\u2009', ' ');
    }

    private static String norme(String t) {
        return Normalizer.normalize(espaces(t), Normalizer.Form.NFD).replaceAll("\\p{M}+", "").toLowerCase();
    }

    /* ------------------------------------------------------------------ titres */

    /** Champ designe par un titre de colonne, ou INCONNU (titre inconnu, ou ambigu : jamais devine). */
    static int champ(String titre) {
        /* « C.A. T.T.C. » : sigles a points */
        String n = norme(titre).replaceAll("\\b([a-z])\\.(?=[a-z]\\b)", "$1");
        if (n.contains("%") || n.length() > 60) {
            return INCONNU;
        }
        String s = " " + n.replaceAll("[^a-z0-9]+", " ").trim() + " ";
        Set<String> m = new HashSet<>(Arrays.asList(s.trim().split(" ")));
        if (s.matches(".* n ?\\d .*") || s.matches(".* (taux|cumul\\w*|evol\\w*|ecart\\w*|preced\\w*|"
                + "objectif\\w*|moyen\\w*|panier\\w*|budget\\w*|remise\\w*|avoirs?|prevu\\w*|prevision\\w*) .*")) {
            return INCONNU;
        }
        boolean ht = m.contains("ht") || m.contains("htva") || s.contains(" hors t"), ttc = m.contains("ttc");
        boolean achat = m.contains("achat") || m.contains("achats");
        boolean vente = m.contains("vente") || m.contains("ventes");
        boolean ca = m.contains("ca") || m.contains("chiffre") && (m.contains("affaires") || m.contains("affaire"));
        boolean comptant = m.contains("comptant"), credit = m.contains("credit"), marge = m.contains("marge"),
                tva = m.contains("tva");
        boolean date = m.contains("mois") || m.contains("periode") || m.contains("date");
        boolean nombre = m.contains("nb") || m.contains("nbr") || m.contains("nbre") || m.contains("nombre");
        int familles = (achat ? 1 : 0) + (comptant ? 1 : 0) + (credit ? 1 : 0) + (marge ? 1 : 0) + (tva ? 1 : 0);
        boolean montant = familles > 0 || ca || vente || nombre;
        if (date) {
            return montant ? INCONNU : MOIS;
        }
        if (!montant) {
            return m.contains("annee") || m.contains("exercice") ? ANNEE : INCONNU;
        }
        if (familles > 1 || ht && ttc) {
            return INCONNU;
        }
        if (nombre) {
            return familles == 0 && !ca && (vente || m.contains("tickets") || m.contains("ticket")) ? 3 : INCONNU;
        }
        if (achat) {
            return ht || ca || vente ? INCONNU : 1;
        }
        if (comptant || credit) {
            return ht ? INCONNU : comptant ? 4 : 5;
        }
        if (marge) {
            return ca || vente || ttc ? INCONNU : 6;
        }
        if (tva) {
            return ca || vente || ht || ttc ? INCONNU : 7;
        }
        /* « Ventes » seul peut etre un nombre ou un montant : non reconnu */
        return ht ? 2 : ttc || ca ? 0 : INCONNU;
    }

    /** « milliers de FCFA », « kFCFA », « millions » : les montants lus seraient mille fois trop petits. */
    private static final Pattern ECHELLE = Pattern
            .compile("\\b(milliers?|millions?|en (mille|k)|kf|mf|k f|[km] ?f? ?cfa|" + "[km] ?xof|x ?1 ?000)\\b");

    private static boolean echelle(String t) {
        /* « separateur de milliers » decrit l'ecriture des nombres, pas leur unite */
        return ECHELLE.matcher(norme(t).replace('\u00d7', 'x').replaceAll("[^a-z0-9]+", " ")
                .replaceAll("separateurs? (de|des) milliers?", "")).find();
    }

    private static int reconnus(List<Case> r) {
        int n = 0;
        for (Case c : r) {
            n += champ(c.texte) == INCONNU ? 0 : 1;
        }
        return n;
    }

    private static boolean estTitres(List<Case> r) {
        boolean mois = false, montant = false;
        for (Case c : r) {
            int k = champ(c.texte);
            mois |= k == MOIS;
            montant |= k >= 0 && k < 8;
        }
        return mois && montant;
    }

    private static int titres(List<List<Case>> rangs) {
        for (int i = 0; i < rangs.size(); i++) {
            if (estTitres(rangs.get(i))) {
                return i;
            }
        }
        return -1;
    }

    /* ------------------------------------------------------------------ lignes */

    private static void analyser(Lecture l, List<List<Case>> rangs, boolean excel) {
        int i = titres(rangs);
        if (i < 0) {
            l.erreur = "La ligne de titres n'a pas été trouvée. Le tableau doit avoir une ligne par mois et, au-dessus,"
                    + " les titres « Mois », « CA TTC » et « Achats TTC ».";
            return;
        }
        for (int k = 0; k < i; k++) {
            unite(l, rangs.get(k));
        }
        List<Total> totaux = new ArrayList<>();
        boolean premier = true;
        while (i < rangs.size()) {
            int fin = i + 1;
            while (fin < rangs.size() && !estTitres(rangs.get(fin))) {
                fin++;
            }
            if (!tableau(l, rangs, i, fin, excel, premier, totaux)) {
                return;
            }
            premier = false;
            i = fin;
        }
        Map<String, Integer> vus = new HashMap<>();
        l.lignes.forEach(x -> vus.merge(x.mois, 1, Integer::sum));
        for (Ligne x : l.lignes) {
            if (vus.get(x.mois) > 1) {
                x.erreur = "Mois présent " + vus.get(x.mois) + " fois dans le fichier.";
            }
        }
        if (l.lignes.isEmpty()) {
            l.erreur = "Aucun mois avec des montants n'a été trouvé sous la ligne de titres.";
        } else if (l.lignes.size() > MOIS_MAX) {
            l.erreur = "Le fichier a trop de lignes : une seule ligne par mois est attendue.";
        } else {
            controlerTotaux(l, totaux);
        }
    }

    /**
     * Une mention hors du tableau (« Montants en milliers de FCFA ») : signalee une fois, rien n'est coche d'avance.
     */
    private static void unite(Lecture l, List<Case> r) {
        String m = "Le fichier parle de milliers ou de millions : vérifiez que les montants lus sont bien en francs.";
        if (!l.alertes.contains(m) && r.stream().anyMatch(c -> echelle(c.texte))) {
            l.alertes.add(m);
        }
    }

    /** Une ligne de titres et ses lignes (un PDF repete ses titres a chaque page). Faux si le fichier est refuse. */
    private static boolean tableau(Lecture l, List<List<Case>> rangs, int titres, int fin, boolean excel,
            boolean premier, List<Total> totaux) {
        List<Case> tete = rangs.get(titres);
        String[] noms = new String[10];
        for (Case c : tete) {
            c.champ = champ(c.texte);
            if (c.champ == INCONNU) {
                continue;
            }
            if (noms[c.champ] != null) {
                String e = "Deux colonnes pour la même donnée : « " + noms[c.champ] + " » et « " + c.texte
                        + " ». Gardez-en une seule.";
                if (c.champ < 4 || c.champ > 7) {
                    l.erreur = e;
                    return false;
                }
                l.erreurDetail = e;
                c.champ = INCONNU;
                continue;
            }
            noms[c.champ] = c.texte;
            if (c.champ < 8 && echelle(c.texte)) {
                String e = "« " + court(c.texte, 60) + " » : les montants doivent être en francs, pas en milliers ni en"
                        + " millions. Convertissez-les dans le fichier, puis changez le titre.";
                if (c.champ < 4) {
                    l.erreur = e;
                    return false;
                }
                l.erreurDetail = e;
            }
        }
        for (int k = 0; k < 2; k++) {
            if (noms[k] == null) {
                List<String> lus = new ArrayList<>();
                tete.forEach(c -> lus.add(court(c.texte, 40)));
                l.erreur = "Colonne « " + TITRES[k] + " » introuvable. Titres lus : " + String.join(", ", lus) + ".";
                return false;
            }
        }
        for (int k = 0; k < 8; k++) {
            if (!premier && (noms[k] == null) != (l.colonnes[k] == null)) {
                l.erreur = "Les colonnes changent d'un tableau à l'autre dans le fichier.";
                return false;
            }
            l.colonnes[k] = noms[k];
        }
        if ("PDF".equals(l.format)) {
            ranger(tete, rangs.subList(titres + 1, fin));
        } else {
            rangerExact(tete, rangs.subList(titres + 1, fin));
        }
        for (int i = titres + 1; i < fin; i++) {
            int n = l.lignes.size();
            ligne(l, rangs.get(i), i + 1, noms[ANNEE] != null, excel, totaux);
            if (l.lignes.size() > n) {
                anneeDuTitre(l.lignes.get(n), noms);
            }
        }
        return true;
    }

    /** « CA TTC 2024 » ne vaut que pour un mois de 2024 (tableau comparatif). */
    private static void anneeDuTitre(Ligne x, String[] noms) {
        for (int k = 0; k < 8; k++) {
            Matcher a = Pattern.compile("(?<!\\d)20\\d{2}(?!\\d)").matcher(noms[k] == null ? "" : noms[k]);
            if (x.v[k] != null && a.find() && !x.mois.startsWith(a.group())) {
                x.refuser(k, "La colonne « " + noms[k] + " » ne porte pas l'année de ce mois.");
            }
        }
    }

    /**
     * CSV et Excel : la colonne est connue ; une valeur sous aucun titre est incertaine, jamais rapprochee par rang.
     */
    private static void rangerExact(List<Case> tete, List<List<Case>> rangs) {
        Map<Float, Integer> champs = new HashMap<>();
        tete.forEach(c -> champs.put(c.x0, c.champ));
        rangs.forEach(r -> r.forEach(c -> c.champ = champs.getOrDefault(c.x0, INCERTAIN)));
    }

    /**
     * Donne a chaque case la colonne de son titre (PDF). Les cases qui se chevauchent forment une colonne ; elle va au
     * seul titre qu'elle chevauche ou, si le compte y est, au titre de meme rang. Sinon la colonne est incertaine.
     */
    private static void ranger(List<Case> tete, List<List<Case>> rangs) {
        List<Case> toutes = new ArrayList<>();
        for (List<Case> r : rangs) {
            /* un titre de section ou un pied de page ne dessine pas les colonnes */
            if (r.size() > 1) {
                toutes.addAll(r);
            }
        }
        toutes.sort((a, b) -> Float.compare(a.x0, b.x0));
        List<List<Case>> colonnes = new ArrayList<>();
        float bord = Float.NEGATIVE_INFINITY;
        for (Case c : toutes) {
            if (c.x0 >= bord) {
                colonnes.add(new ArrayList<>());
            }
            colonnes.get(colonnes.size() - 1).add(c);
            bord = Math.max(bord, c.x1);
        }
        int[] titre = new int[colonnes.size()];
        for (int i = 0; i < titre.length; i++) {
            float x0 = colonnes.get(i).get(0).x0, x1 = x0;
            for (Case c : colonnes.get(i)) {
                x1 = Math.max(x1, c.x1);
            }
            titre[i] = -1;
            for (int t = 0; t < tete.size(); t++) {
                if (tete.get(t).x0 < x1 && tete.get(t).x1 > x0) {
                    titre[i] = titre[i] == -1 ? t : INCERTAIN;
                }
            }
            if (titre.length == tete.size() && titre[i] != i) {
                titre[i] = titre[i] == -1 ? i : INCERTAIN;
            }
        }
        for (int i = 0; i < titre.length; i++) {
            if (titre[i] == -1) {
                /* aucun titre au-dessus : sur seulement s'il n'en reste qu'un entre les deux colonnes voisines */
                int avant = i == 0 ? -1 : titre[i - 1], apres = i == titre.length - 1 ? tete.size() : titre[i + 1];
                titre[i] = (i == 0 || avant >= 0) && apres - avant == 2 ? avant + 1 : INCERTAIN;
            }
            for (Case c : colonnes.get(i)) {
                c.champ = titre[i] == INCERTAIN ? INCERTAIN : tete.get(titre[i]).champ;
            }
        }
    }

    private static void ligne(Lecture l, List<Case> r, int numero, boolean annee, boolean excel, List<Total> totaux) {
        if (r.isEmpty()) {
            return;
        }
        StringBuilder m = new StringBuilder(), a = new StringBuilder(), tout = new StringBuilder();
        for (Case c : r) {
            tout.append(tout.length() == 0 ? "" : " ").append(c.texte);
            if (c.champ == MOIS) {
                m.append(m.length() == 0 ? "" : " ").append(c.texte);
            } else if (c.champ == ANNEE) {
                a.append(c.texte);
            }
        }
        YearMonth mois = annee ? moisEtAnnee(m.toString(), a.toString()) : mois(m.toString());
        if (mois == null) {
            if (norme(tout.toString()).trim().startsWith("total")) {
                total(r, excel, tout.toString(), totaux);
            } else {
                ignorer(l, numero, tout.toString());
                unite(l, r);
            }
            return;
        }
        Ligne x = new Ligne();
        x.numero = numero;
        x.mois = mois.toString();
        boolean[] vu = new boolean[8];
        boolean montant = false;
        for (Case c : r) {
            if (c.champ == INCERTAIN) {
                x.erreur = "« " + court(c.texte, 40) + " » : colonne incertaine.";
                montant = true;
                continue;
            }
            if (c.champ < 0 || c.champ > 7) {
                if (c.champ == INCONNU) {
                    unite(l, Collections.singletonList(c)); // colonne « Unité »
                }
                continue;
            }
            if (vu[c.champ]) {
                x.refuser(c.champ, "Deux montants dans la colonne " + TITRES[c.champ] + ".");
                continue;
            }
            vu[c.champ] = true;
            try {
                BigDecimal v = montant(c.texte, excel);
                if (v != null) {
                    montant = true;
                    BigDecimal e = v.setScale(0, RoundingMode.HALF_UP);
                    /* controles avant l'arrondi : « -0,49 » deviendrait 0, « 12,75 ventes » deviendrait 13 */
                    if (c.champ == 3 && e.compareTo(v) != 0) {
                        throw new NumberFormatException(c.texte);
                    }
                    if (c.champ != 6 && v.signum() < 0 && e.signum() == 0) {
                        x.refuser(c.champ, TITRES[c.champ] + " négatif : « " + court(c.texte, 40) + " ».");
                    }
                    x.arrondi |= e.compareTo(v) != 0;
                    x.v[c.champ] = e.longValueExact();
                }
            } catch (NumberFormatException | ArithmeticException e) {
                montant = true;
                x.refuser(c.champ, TITRES[c.champ] + " illisible : « " + court(c.texte, 40) + " ».");
            }
        }
        if (montant) {
            l.lignes.add(x);
        } else {
            ignorer(l, numero, tout.toString());
        }
    }

    private static void ignorer(Lecture l, int numero, String texte) {
        if (l.ignorees.size() < IGNOREES_MAX) {
            l.ignorees.add("Ligne " + numero + " : " + court(texte, 80));
        } else if (l.ignorees.size() == IGNOREES_MAX) {
            l.ignorees.add("… et d'autres lignes.");
        }
    }

    private static String court(String t, int n) {
        return t.length() <= n ? t : t.substring(0, n) + "…";
    }

    /* ------------------------------------------------------------------ total du fichier */

    private static void total(List<Case> r, boolean excel, String texte, List<Total> totaux) {
        Total t = new Total();
        Matcher a = Pattern.compile("^total\\D{0,15}(20\\d{2})\\b").matcher(norme(texte).trim());
        /* une annee seulement si elle est ecrite dans la case du libelle, pas dans un montant */
        t.annee = a.find() && r.get(0).texte.contains(a.group(1)) ? a.group(1) : null;
        for (Case c : r) {
            if (c.champ >= 0 && c.champ < 8) {
                try {
                    t.v[c.champ] = t.v[c.champ] == null ? montant(c.texte, excel) : null;
                } catch (NumberFormatException e) {
                    t.v[c.champ] = null;
                }
            }
        }
        if (t.annee == null) {
            totaux.removeIf(o -> o.annee == null);
        }
        totaux.add(t);
    }

    /** Le total ecrit dans le fichier doit etre la somme des mois lus : controle le plus sur d'un PDF. */
    private static void controlerTotaux(Lecture l, List<Total> totaux) {
        if (l.lignes.stream().anyMatch(x -> x.erreur != null)) {
            if (!totaux.isEmpty()) {
                l.alertes.add("Le total du fichier n'a pas pu être vérifié : une ligne au moins est refusée.");
            }
            return;
        }
        int champs = l.lignes.stream().anyMatch(x -> x.erreurDetail != null) ? 4 : 8;
        for (Total t : totaux) {
            for (int k = 0; k < champs; k++) {
                if (t.v[k] == null) {
                    continue;
                }
                long somme = 0, arrondis = 0;
                for (Ligne x : l.lignes) {
                    if (t.annee == null || x.mois.startsWith(t.annee)) {
                        somme += x.v[k] == null ? 0 : x.v[k];
                        arrondis += x.arrondi ? 1 : 0;
                    }
                }
                if (t.v[k].subtract(BigDecimal.valueOf(somme)).abs().compareTo(BigDecimal.valueOf(arrondis)) > 0) {
                    l.alertes.add(TITRES[k] + " : le total " + (t.annee == null ? "" : t.annee + " ")
                            + "écrit dans le fichier (" + t.v[k].toPlainString() + ") n'est pas la somme des mois lus ("
                            + somme + ").");
                }
            }
        }
    }

    /* ------------------------------------------------------------------ mois et montants */

    private static final String[][] NOMS = { { "janvier", "janv", "jan" }, { "fevrier", "fevr", "fev" },
            { "mars", "mar" }, { "avril", "avr" }, { "mai" }, { "juin" }, { "juillet", "juil" }, { "aout" },
            { "septembre", "sept", "sep" }, { "octobre", "oct" }, { "novembre", "nov" }, { "decembre", "dec" } };
    private static final Pattern NOM = Pattern.compile("([a-z]+)\\.?[ /-]*(\\d{4}|\\d{2})");
    private static final Pattern MOIS_AN = Pattern.compile("(\\d{1,2})[/.-](\\d{4})");
    private static final Pattern AN_MOIS = Pattern.compile("(\\d{4})[/.-]?(\\d{2})");
    private static final Pattern JOUR = Pattern.compile("(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4})");
    private static final Pattern JOUR_ISO = Pattern.compile("(\\d{4})-(\\d{2})-(\\d{2})(?:[ t]\\d{2}:\\d{2}.*)?");

    private static int nom(String t) {
        for (int i = 0; i < 12; i++) {
            if (Arrays.asList(NOMS[i]).contains(t)) {
                return i + 1;
            }
        }
        return 0;
    }

    /** Mois ecrit « 2025-03 », « 03/2025 », « mars 2025 », « mars-25 », « 202503 » ou une date du mois ; sinon null. */
    static YearMonth mois(String texte) {
        String t = norme(texte).trim();
        try {
            Matcher m = JOUR_ISO.matcher(t);
            if (m.matches()) {
                return YearMonth.from(LocalDate.of(n(m, 1), n(m, 2), n(m, 3)));
            }
            m = JOUR.matcher(t);
            if (m.matches()) {
                return YearMonth.from(LocalDate.of(n(m, 3), n(m, 2), n(m, 1)));
            }
            m = MOIS_AN.matcher(t);
            if (m.matches()) {
                return YearMonth.of(n(m, 2), n(m, 1));
            }
            m = AN_MOIS.matcher(t);
            if (m.matches()) {
                return YearMonth.of(n(m, 1), n(m, 2));
            }
            m = NOM.matcher(t);
            if (m.matches() && nom(m.group(1)) > 0) {
                return YearMonth.of(m.group(2).length() == 2 ? 2000 + n(m, 2) : n(m, 2), nom(m.group(1)));
            }
        } catch (DateTimeException e) {
            return null;
        }
        return null;
    }

    private static int n(Matcher m, int g) {
        return Integer.parseInt(m.group(g));
    }

    private static YearMonth moisEtAnnee(String m, String a) {
        String t = norme(m).trim(), an = a.trim();
        if (!an.matches("\\d{4}")) {
            return null;
        }
        int k = t.matches("\\d{1,2}") ? Integer.parseInt(t) : nom(t.replace(".", ""));
        if (k >= 1 && k <= 12) {
            return YearMonth.of(Integer.parseInt(an), k);
        }
        YearMonth complet = mois(m);
        return complet != null && complet.getYear() == Integer.parseInt(an) ? complet : null;
    }

    /**
     * Montant ecrit avec ou sans separateur de milliers ; null si vide ou « - » ; NumberFormatException si l'ecriture
     * est douteuse. Dans un Excel ({@code virguleDecimale}), une virgule seule est toujours la decimale du nombre.
     */
    static BigDecimal montant(String texte, boolean virguleDecimale) {
        String t = espaces(texte).trim().replaceAll("(?i)\\s*(f\\s?cfa|cfa|xof|fr?)\\.?$", "").trim();
        if (t.isEmpty() || t.equals("-")) {
            return null;
        }
        boolean negatif = false;
        if (t.matches("\\(.*\\)")) {
            negatif = true;
            t = t.substring(1, t.length() - 1).trim();
        } else if (t.startsWith("-") || t.startsWith("\u2212")) {
            negatif = true;
            t = t.substring(1).trim();
        }
        String n;
        if (t.matches("\\d{1,15}")) {
            n = t;
        } else if (virguleDecimale && t.matches("\\d{1,3},\\d{3}")) {
            /* texte « 1,000 » ou nombre 1,234 : milliers ou decimales, impossible a dire */
            throw new NumberFormatException(texte);
        } else if (virguleDecimale && t.matches("\\d{1,15},\\d+")) {
            n = t.replace(',', '.');
        } else if (t.matches("\\d{1,3}(( \\d{3})+|(\\.\\d{3})+|(,\\d{3})+)")) {
            n = t.replaceAll("\\D", "");
        } else if (t.matches("\\d{1,3}(( \\d{3})+|(\\.\\d{3})+)?,\\d{1,2}") || t.matches("\\d{1,15},\\d{1,2}")) {
            n = t.replaceAll("[ .]", "").replace(',', '.');
        } else if (t.matches("\\d{1,3}(( \\d{3})+|(,\\d{3})+)?\\.\\d{1,2}") || t.matches("\\d{1,15}\\.\\d{1,2}")) {
            n = t.replaceAll("[ ,]", "");
        } else {
            throw new NumberFormatException(texte);
        }
        BigDecimal v = new BigDecimal(n);
        return negatif ? v.negate() : v;
    }

    /* ------------------------------------------------------------------ apercu */

    /**
     * Apercu montre avant tout enregistrement : pour chaque mois, NOUVEAU, REMPLACE (deja repris, autres montants),
     * IDENTIQUE ou ERREUR. {@code existants} : mois -> les huit montants deja en base. Une donnee dont la colonne
     * manque au fichier garde sa valeur en base si le CA TTC ne change pas, comme en saisie.
     */
    static JSONObject apercu(Lecture l, Map<String, Long[]> existants, boolean detaillee, YearMonth courant,
            YearMonth basculement) {
        String refus = l.erreur != null || !detaillee ? l.erreur : l.erreurDetail;
        if (refus != null) {
            return new JSONObject().put("success", false).put("message", refus);
        }
        JSONArray lignes = new JSONArray();
        int champs = detaillee ? 8 : 4;
        for (Ligne x : l.lignes) {
            Long[] avant = existants.get(x.mois);
            Long[] v = x.v.clone();
            for (int k = 2; k < 8; k++) {
                if (k >= champs) {
                    v[k] = null;
                } else if (l.colonnes[k] == null && avant != null && avant[0].equals(v[0])) {
                    v[k] = avant[k];
                }
            }
            String erreur = x.erreur != null ? x.erreur : detaillee && x.erreurDetail != null ? x.erreurDetail
                    : controler(x.mois, v, detaillee, courant, basculement);
            boolean identique = avant != null && Arrays.equals(Arrays.copyOf(v, champs), Arrays.copyOf(avant, champs));
            String note = x.arrondi ? "Centimes arrondis à l'unité." : "";
            if (!detaillee && avant != null && !avant[0].equals(v[0])
                    && (avant[4] != null || avant[5] != null || avant[6] != null || avant[7] != null)) {
                note += (note.isEmpty() ? "" : " ")
                        + "Comptant, crédit, marge et TVA déjà repris seront effacés : le CA TTC change.";
            }
            lignes.put(valeurs(v).put("mois", x.mois).put("numero", x.numero)
                    .put("etat",
                            erreur != null ? "ERREUR"
                                    : avant == null ? "NOUVEAU" : identique ? "IDENTIQUE" : "REMPLACE")
                    .put("message", erreur != null ? erreur : note)
                    .put("avant", avant == null ? JSONObject.NULL : valeurs(avant)));
        }
        JSONArray colonnes = new JSONArray(), sansSuite = new JSONArray();
        for (int k = 0; k < 8; k++) {
            if (l.colonnes[k] != null) {
                (k < champs ? colonnes : sansSuite)
                        .put(new JSONObject().put("champ", TITRES[k]).put("titre", l.colonnes[k]));
            }
        }
        return new JSONObject().put("success", true).put("format", l.format).put("lignes", lignes)
                .put("saisie", detaillee ? RepriseSurPeriode.DETAILLEE : RepriseSurPeriode.SIMPLE)
                .put("colonnes", colonnes).put("colonnesNonImportees", sansSuite)
                .put("ignorees", new JSONArray(l.ignorees)).put("alertes", new JSONArray(l.alertes));
    }

    static String controler(String mois, Long[] v, boolean detaillee, YearMonth courant, YearMonth basculement) {
        String e = PilotageHistoriqueExterne.controler(mois, v[0], v[1], v[2], v[3], courant, basculement);
        return e != null || !detaillee ? e
                : PilotageHistoriqueExterne.controlerDetail(v[0], Arrays.copyOfRange(v, 4, 8));
    }

    private static JSONObject valeurs(Long[] v) {
        JSONObject o = new JSONObject();
        for (int k = 0; k < 8; k++) {
            o.put(CLES[k], v[k] == null ? JSONObject.NULL : v[k]);
        }
        return o;
    }

    /**
     * Relit les lignes confirmees a l'ecran ({mois, montants, remplace, avant}) et les controle toutes, avant toute
     * ecriture. {@code avant} : montants montres dans l'apercu ; s'ils ne sont plus ceux de la base, l'import s'arrete.
     * Exception avec un message affichable au premier probleme.
     */
    static List<Ligne> confirmees(JSONArray a, Map<String, Long[]> existants, boolean detaillee, YearMonth courant,
            YearMonth basculement) {
        if (a == null || a.length() == 0) {
            throw new IllegalArgumentException("Aucun mois à importer.");
        }
        if (a.length() > MOIS_MAX) {
            throw new IllegalArgumentException("Trop de mois à importer.");
        }
        List<Ligne> r = new ArrayList<>();
        Set<String> vus = new HashSet<>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) {
                throw new IllegalArgumentException("Import illisible.");
            }
            Ligne x = new Ligne();
            x.mois = o.optString("mois").trim();
            for (int k = 0; k < (detaillee ? 8 : 4); k++) {
                Object b = o.opt(CLES[k]);
                try {
                    x.v[k] = b == null || JSONObject.NULL.equals(b) ? null
                            : PilotageHistoriqueExterne.entier(String.valueOf(b));
                } catch (NumberFormatException e) {
                    throw new IllegalArgumentException(x.mois + " : montants entiers seulement (" + TITRES[k] + ").");
                }
            }
            String e = controler(x.mois, x.v, detaillee, courant, basculement);
            if (e == null && !vus.add(x.mois)) {
                e = "mois présent deux fois.";
            }
            if (e == null && existants.containsKey(x.mois) && !o.optBoolean("remplace")) {
                e = "ce mois a été repris entre-temps. Relisez le fichier.";
            }
            if (e == null && o.optBoolean("remplace") && !memes(o.optJSONObject("avant"), existants.get(x.mois))) {
                e = "ce mois a été modifié ou retiré entre-temps. Relisez le fichier.";
            }
            if (e != null) {
                throw new IllegalArgumentException(x.mois + " : " + e + " Rien n'a été enregistré.");
            }
            r.add(x);
        }
        return r;
    }

    /** Mois deja repris que l'import va remplacer. */
    static Set<String> aRemplacer(JSONArray a, Map<String, Long[]> existants) {
        Set<String> r = new HashSet<>();
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o != null && existants.containsKey(o.optString("mois").trim())) {
                r.add(o.optString("mois").trim());
            }
        }
        return r;
    }

    private static boolean memes(JSONObject vu, Long[] base) {
        if (vu == null || base == null) {
            return false;
        }
        for (int k = 0; k < 8; k++) {
            if (!String.valueOf(base[k]).equals(vu.isNull(CLES[k]) ? "null" : String.valueOf(vu.opt(CLES[k])))) {
                return false;
            }
        }
        return true;
    }

    /** Modele CSV a remplir : les titres, puis les douze mois qui finissent a {@code dernier}. */
    static String modele(YearMonth dernier, boolean detaillee) {
        StringBuilder b = new StringBuilder("\uFEFFMois");
        int champs = detaillee ? 8 : 4;
        for (int k = 0; k < champs; k++) {
            b.append(';').append(TITRES[k]);
        }
        b.append("\r\n");
        for (int i = 11; i >= 0; i--) {
            YearMonth m = dernier.minusMonths(i);
            b.append(String.format("%02d/%d", m.getMonthValue(), m.getYear()));
            for (int k = 0; k < champs; k++) {
                b.append(';');
            }
            b.append("\r\n");
        }
        return b.toString();
    }
}
