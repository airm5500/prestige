package fileupload;

import java.io.IOException;
import java.math.BigDecimal;
import java.text.Normalizer;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Configuration des fichiers grossiste (demande du 23/12) : modele d'importation decrit par l'utilisateur, sans base.
 * <p>
 * Chaque rubrique (code, quantite, UG, prix…) designe une colonne : par son TITRE quand le fichier a un en-tete, donc
 * ou qu'elle soit ; par son rang sinon. Un titre absent du fichier n'est jamais remplace par la colonne qui a pris sa
 * place (defaut du 23/12) : rubrique indispensable, le fichier est refuse ; facultative, elle vaut 0 ou reste vide.
 * <p>
 * Les lignes sont rendues dans la disposition de reference UBIPHARM ({@link FormatUbipharm}) : l'import d'une commande
 * et l'import en masse les creent donc par le meme chemin que les modeles fixes. Une ligne fausse refuse le fichier
 * entier, avec son numero : rien n'est importe a moitie.
 */
public final class ModeleFichier {

    /** Prefixe de la valeur « modele » des ecrans d'import : PERSO:&lt;identifiant&gt;. */
    public static final String PREFIXE = "PERSO:";
    private static final int QUANTITE_MAX = 99999;
    /** Sans prix d'achat, le montant depend de la fiche : borne plus basse pour qu'il tienne dans un entier. */
    private static final int QUANTITE_MAX_SANS_PRIX = 9999;
    private static final long UNITES_MAX = 10000000L;
    private static final Pattern MILLIERS = Pattern.compile("-?\\d{1,3}([ \\u00A0\\u202F]\\d{3})+([.,]\\d+)?");
    private static final int COLONNES_REFERENCE = CodesContradictoires.PREMIERE_COLONNE_LABOREX;
    private static final Pattern GROUPES_VIRGULE = Pattern.compile("-?\\d{1,3}(,\\d{3})+(\\.\\d+)?");
    private static final Pattern GROUPES_POINT = Pattern.compile("-?\\d{1,3}(\\.\\d{3})+(,\\d+)?");
    private static final Pattern JOUR = Pattern.compile("\\d{2}/\\d{2}/\\d{4}");
    private static final Pattern NOMBRE = Pattern.compile("-?\\d{1,9}(\\.\\d{1,10})?");

    /** Ce qu'une colonne peut porter. */
    public enum Rubrique {
        CODE("Code du produit (CIP ou EAN)"), QUANTITE("Quantité livrée"), PRIX_ACHAT("Prix d'achat"),
        PRIX_PUBLIC("Prix public"), UG("Unités gratuites (UG)"), DESIGNATION("Désignation"),
        QUANTITE_COMMANDEE("Quantité commandée"), NUMERO_BL("Numéro de BL ou de facture"),
        PREFIXE_BL("Établissement (avant le n° de BL)"), TVA("Taux de TVA"), LOT("Numéro de lot"),
        PEREMPTION("Date de péremption"), NUMERO_LIGNE("Numéro de ligne"), COMMANDE("Numéro de commande"),
        AUTRES_CODES("Autres codes du produit");

        private final String libelle;

        Rubrique(String libelle) {
            this.libelle = libelle;
        }

        public String getLibelle() {
            return libelle;
        }
    }

    /** Une colonne : titre et rang d'apparition de ce titre (« CIP/EAN13 » peut revenir) ; rang dans le fichier. */
    private static final class Colonne {
        private final String titre;
        private final int occurrence;
        private final int rang;

        Colonne(String titre, int occurrence, int rang) {
            this.titre = titre;
            this.occurrence = occurrence;
            this.rang = rang;
        }
    }

    private final char separateur;
    private final char decimale;
    private final int ligneTitres;
    private final int ignorees;
    private final String formatDate;
    private final boolean ignorerSansCode;
    private final boolean prixNulsUg;
    /** Nombre de colonnes de l'exemple ; 0 : inconnu. Sans titres, seul moyen de voir qu'une colonne a disparu. */
    private final int largeur;
    private final Map<Rubrique, List<Colonne>> colonnes = new EnumMap<>(Rubrique.class);

    private ModeleFichier(JSONObject o) {
        separateur = caractere(o.optString("separateur", ";"));
        decimale = ",".equals(o.optString("decimale", ".")) ? ',' : '.';
        ligneTitres = o.optBoolean("entete", true) ? Math.max(1, o.optInt("ligneTitres", 1)) : 0;
        ignorees = ligneTitres > 0 ? ligneTitres : Math.max(0, o.optInt("lignesIgnorees", 0));
        formatDate = o.optString("formatDate", "jj/mm/aaaa");
        ignorerSansCode = o.optBoolean("ignorerSansCode", false);
        prixNulsUg = o.optBoolean("prixNulsUg", false);
        JSONArray exemple = o.optJSONArray("listeColonnes");
        largeur = exemple == null ? 0 : exemple.length();
        JSONObject c = o.optJSONObject("colonnes");
        for (Rubrique r : Rubrique.values()) {
            JSONArray a = c == null ? null : c.optJSONArray(r.name());
            List<Colonne> l = new ArrayList<>();
            for (int i = 0; a != null && i < a.length(); i++) {
                JSONObject x = a.optJSONObject(i);
                if (x != null) {
                    l.add(new Colonne(normal(x.optString("titre", "")), Math.max(1, x.optInt("occurrence", 1)),
                            x.optInt("rang", 0)));
                }
            }
            if (!l.isEmpty()) {
                colonnes.put(r, l);
            }
        }
    }

    /** Modele lu sur son reglage ; {@link IllegalArgumentException}, message affichable, si le reglage est faux. */
    public static ModeleFichier de(String reglage) {
        JSONObject o;
        try {
            o = new JSONObject(StringUtils.defaultIfBlank(reglage, "{}"));
        } catch (JSONException e) {
            throw new IllegalArgumentException("Réglage illisible.");
        }
        ModeleFichier m = new ModeleFichier(o);
        m.controler();
        return m;
    }

    private void controler() {
        for (Rubrique r : new Rubrique[] { Rubrique.CODE, Rubrique.QUANTITE }) {
            refuserSi(!a(r), "Indiquez la colonne « " + r.libelle + " ».");
        }
        refuserSi(a(Rubrique.PRIX_PUBLIC) && !a(Rubrique.PRIX_ACHAT),
                "Avec le prix public, indiquez aussi la colonne « Prix d'achat ».");
        for (Rubrique r : new Rubrique[] { Rubrique.UG, Rubrique.LOT, Rubrique.PEREMPTION }) {
            refuserSi(a(r) && !avecPrix(), "Pour lire « " + r.libelle
                    + " », indiquez aussi les colonnes « Prix d'achat » et « Prix public ».");
        }
        refuserSi(prixNulsUg && !avecPrix(),
                "Pour compter en UG les lignes à prix nuls, indiquez les colonnes « Prix d'achat » et « Prix public ».");
        refuserSi(a(Rubrique.PREFIXE_BL) && !a(Rubrique.NUMERO_BL),
                "L'établissement complète un numéro : indiquez aussi la colonne « Numéro de BL ou de facture ».");
        refuserSi(a(Rubrique.PEREMPTION) && !a(Rubrique.LOT),
                "Avec la date de péremption, indiquez aussi la colonne « Numéro de lot ».");
        Map<String, Rubrique> prises = new LinkedHashMap<>();
        colonnes.forEach((r, l) -> {
            refuserSi(r != Rubrique.AUTRES_CODES && l.size() > 1,
                    "Une seule colonne est possible pour « " + r.libelle + " ».");
            refuserSi(l.size() > CodesContradictoires.NB_COLONNES_LABOREX,
                    "Au plus " + CodesContradictoires.NB_COLONNES_LABOREX + " colonnes pour « " + r.libelle + " ».");
            for (Colonne c : l) {
                refuserSi(ligneTitres > 0 ? c.titre.isEmpty() : c.rang < 1, "La colonne choisie pour « " + r.libelle
                        + " » n'a pas de "
                        + (ligneTitres > 0 ? "titre : décochez « Le fichier a une ligne de titres »." : "numéro."));
                Rubrique autre = prises.put(ligneTitres > 0 ? c.titre + "/" + c.occurrence : "" + c.rang, r);
                refuserSi(autre != null, autre == null ? ""
                        : "La même colonne est choisie pour « " + autre.libelle + " » et « " + r.libelle + " ».");
            }
        });
    }

    private static void refuserSi(boolean faux, String message) {
        if (faux) {
            throw new IllegalArgumentException(message);
        }
    }

    private boolean a(Rubrique r) {
        return colonnes.containsKey(r);
    }

    /** Prix d'achat et prix public lus dans le fichier : UG, lots et import en masse possibles. */
    public boolean avecPrix() {
        return a(Rubrique.PRIX_ACHAT) && a(Rubrique.PRIX_PUBLIC);
    }

    public boolean avecPrixAchat() {
        return a(Rubrique.PRIX_ACHAT);
    }

    /** Import en masse : une commande par numero de BL, montants compris. */
    public boolean enMasse() {
        return avecPrix() && a(Rubrique.NUMERO_BL);
    }

    /** Resultat de la lecture : lignes dans l'ordre du fichier, ou erreurs (alors rien n'est importable). */
    public static final class Lecture {
        private final List<DecoupageBl.Ligne> lignes = new ArrayList<>();
        private final List<String> numeros = new ArrayList<>();
        private final List<DecoupageBl.Erreur> erreurs = new ArrayList<>();
        private final List<String> absentes = new ArrayList<>();
        private int nbErreurs;
        private int sansCode;
        private int prixDecimaux;

        public List<DecoupageBl.Ligne> getLignes() {
            return Collections.unmodifiableList(lignes);
        }

        /** Numero de BL de chaque ligne (null : aucun). */
        public List<String> getNumeros() {
            return Collections.unmodifiableList(numeros);
        }

        public List<DecoupageBl.Erreur> getErreurs() {
            return Collections.unmodifiableList(erreurs);
        }

        public int getNbErreurs() {
            return nbErreurs;
        }

        /** Rubriques facultatives reglees dont la colonne manque dans ce fichier. */
        public List<String> getAbsentes() {
            return Collections.unmodifiableList(absentes);
        }

        /** Lignes sans code ignorees, si le modele le demande. */
        public int getSansCode() {
            return sansCode;
        }

        /** Lignes dont un prix a des decimales : la commande garde l'entier, comme avec les modeles fixes. */
        public int getPrixDecimaux() {
            return prixDecimaux;
        }

        private void erreur(int rang, String message) {
            nbErreurs++;
            if (erreurs.size() < DecoupageBl.ERREURS_MAX) {
                erreurs.add(new DecoupageBl.Erreur(rang, message));
            }
        }

        /** Message de refus, premieres erreurs comprises. */
        public String refus() {
            StringBuilder s = new StringBuilder("Fichier refusé, rien n'a été importé.");
            erreurs.stream().limit(5)
                    .forEach(e -> s.append(' ')
                            .append(e.getNumeroLigne() > 0 ? StringUtils.capitalize(e.toString()) : e.getMessage())
                            .append('.'));
            return s.append(nbErreurs > 5 ? " Et " + (nbErreurs - 5) + " autre(s) erreur(s)." : "").toString();
        }
    }

    public Lecture lire(byte[] contenu) {
        Lecture r = new Lecture();
        List<List<String>> l;
        try {
            l = LecteurTableau.lire(contenu, separateur, decimale);
        } catch (FichierRefuse e) {
            r.erreur(0, e.getMessage());
            return r;
        } catch (IOException | IllegalStateException e) {
            r.erreur(0, "Le fichier n'a pas pu être lu : il est abîmé ou n'est ni un CSV, ni un texte, ni un Excel");
            return r;
        }
        int lue = l.stream().skip(ignorees).mapToInt(List::size).max().orElse(0);
        if (ligneTitres == 0 && largeur > 0 && lue > 0 && lue != largeur) {
            r.erreur(0, "Le fichier a " + lue + " colonnes au lieu de " + largeur
                    + " : sa disposition a changé, corrigez le modèle dans le menu Grossiste");
            return r;
        }
        Map<Rubrique, List<Integer>> places = places(l, r);
        if (r.nbErreurs > 0) {
            return r;
        }
        for (int i = ignorees; i < l.size(); i++) {
            if (!LecteurTableau.vide(l.get(i))) {
                ligne(i + 1, l.get(i), places, ligneTitres > 0 ? l.get(ligneTitres - 1).size() : largeur, r);
            }
        }
        /* la commande et ses lignes gardent leurs montants dans des entiers : au-dela, le total deviendrait negatif */
        if (r.lignes.stream().mapToLong(DecoupageBl.Ligne::getMontantHt).sum() > Integer.MAX_VALUE) {
            r.erreur(0,
                    "Le montant du fichier dépasse 2 147 483 647 : vérifiez les colonnes des quantités et des prix");
        }
        if (r.lignes.stream().mapToLong(x -> (long) x.getQuantite() + x.getUg()).sum() > UNITES_MAX) {
            r.erreur(0, "Le fichier dépasse 10 millions d'unités : vérifiez les colonnes des quantités et des UG");
        }
        if (r.lignes.isEmpty() && r.nbErreurs == 0) {
            r.erreur(0, "Le fichier ne contient aucune ligne de produit");
        }
        return r;
    }

    private Map<Rubrique, List<Integer>> places(List<List<String>> lignes, Lecture r) {
        Map<Rubrique, List<Integer>> p = new EnumMap<>(Rubrique.class);
        List<String> titres = new ArrayList<>();
        if (ligneTitres > 0 && lignes.size() >= ligneTitres) {
            lignes.get(ligneTitres - 1).forEach(t -> titres.add(normal(t)));
        }
        colonnes.forEach((rubrique, choisies) -> {
            List<Integer> trouvees = new ArrayList<>();
            for (Colonne c : choisies) {
                int place = ligneTitres == 0 ? c.rang - 1 : place(titres, c);
                if (place >= 0) {
                    trouvees.add(place);
                }
            }
            if (trouvees.isEmpty()) {
                /* prix regles mais absents : jamais remplaces en silence par ceux de la fiche */
                if (rubrique == Rubrique.CODE || rubrique == Rubrique.QUANTITE || rubrique == Rubrique.PRIX_ACHAT
                        || rubrique == Rubrique.PRIX_PUBLIC || rubrique == Rubrique.NUMERO_BL
                        || rubrique == Rubrique.PREFIXE_BL) {
                    r.erreur(0, "La colonne « " + choisies.get(0).titre + " » (" + rubrique.libelle
                            + ") est absente du fichier : corrigez le modèle dans le menu Grossiste");
                } else {
                    r.absentes.add(rubrique.libelle);
                }
            }
            p.put(rubrique, trouvees);
        });
        return p;
    }

    private static int place(List<String> titres, Colonne c) {
        int vues = 0;
        for (int i = 0; i < titres.size(); i++) {
            if (titres.get(i).equals(c.titre) && ++vues == c.occurrence) {
                return i;
            }
        }
        return -1;
    }

    private void ligne(int rang, List<String> l, Map<Rubrique, List<Integer>> places, int attendues, Lecture r) {
        String code = valeur(l, places, Rubrique.CODE);
        if (code.isEmpty()) {
            if (ignorerSansCode) {
                r.sansCode++;
            } else {
                r.erreur(rang, "code produit absent");
            }
            return;
        }
        /* case en moins ou en trop (« ; » dans un libelle…) : les valeurs suivantes seraient decalees */
        boolean courte = ligneTitres == 0 ? attendues > 0 && l.size() < attendues
                : places.values().stream().flatMap(List::stream).anyMatch(p -> p >= l.size());
        if (courte || attendues > 0 && l.stream().skip(attendues).anyMatch(StringUtils::isNotBlank)) {
            r.erreur(rang, l.size() + " colonnes au lieu de " + attendues);
            return;
        }
        Integer qte = entier(valeur(l, places, Rubrique.QUANTITE));
        Integer ug = entier(StringUtils.defaultIfEmpty(valeur(l, places, Rubrique.UG), "0"));
        BigDecimal pa = avecPrixAchat() ? nombre(valeur(l, places, Rubrique.PRIX_ACHAT)) : BigDecimal.ZERO;
        BigDecimal pv = avecPrix() ? nombre(valeur(l, places, Rubrique.PRIX_PUBLIC)) : BigDecimal.ZERO;
        String brute = valeur(l, places, Rubrique.PEREMPTION);
        String peremption = brute.isEmpty() ? null : date(brute);
        String refus = qte == null ? illisible(l, places, Rubrique.QUANTITE)
                : ug == null ? illisible(l, places, Rubrique.UG)
                        : pa == null || pa.signum() < 0 ? illisible(l, places, Rubrique.PRIX_ACHAT)
                                : pv == null || pv.signum() < 0 ? illisible(l, places, Rubrique.PRIX_PUBLIC)
                                        : !brute.isEmpty() && peremption == null
                                                ? illisible(l, places, Rubrique.PEREMPTION) : null;
        String numero = null;
        if (refus == null && a(Rubrique.NUMERO_BL)) {
            String n = valeur(l, places, Rubrique.NUMERO_BL);
            String avant = valeur(l, places, Rubrique.PREFIXE_BL);
            numero = n.isEmpty() || a(Rubrique.PREFIXE_BL) && avant.isEmpty() ? null
                    : NumeroBlImport.ranger(avant.isEmpty() ? n : avant + "-" + n);
            if (numero == null) {
                refus = "numéro de BL absent, incomplet ou de plus de " + NumeroBlImport.LONGUEUR_MAX + " caractères";
            }
        }
        if (refus != null) {
            r.erreur(rang, refus);
            return;
        }
        if (pa.stripTrailingZeros().scale() > 0 || pv.stripTrailingZeros().scale() > 0) {
            r.prixDecimaux++;
        }
        if (prixNulsUg && pa.signum() == 0 && pv.signum() == 0) {
            ug += qte;
            qte = 0;
        }
        String designation = valeur(l, places, Rubrique.DESIGNATION);
        String tva = StringUtils.trimToNull(TvaImport.sansPourcent(valeur(l, places, Rubrique.TVA)));
        tva = tva == null ? null : tva.replace(',', '.');
        String lot = StringUtils.trimToNull(valeur(l, places, Rubrique.LOT));
        /* disposition de reference : Etablissement ; Facture ; Ligne ; Code ; Libelle ; Cde ; UG ; Livree ; prix… */
        List<String> c = new ArrayList<>(COLONNES_REFERENCE + CodesContradictoires.NB_COLONNES_LABOREX);
        Collections.addAll(c, valeur(l, places, Rubrique.PREFIXE_BL), valeur(l, places, Rubrique.NUMERO_BL),
                entierOu(valeur(l, places, Rubrique.NUMERO_LIGNE), rang), code, designation,
                entierOu(valeur(l, places, Rubrique.QUANTITE_COMMANDEE), qte), ug.toString(), qte.toString(),
                pa.toPlainString(), pv.toPlainString(), valeur(l, places, Rubrique.COMMANDE),
                StringUtils.defaultString(tva));
        for (int place : places.getOrDefault(Rubrique.AUTRES_CODES, Collections.emptyList())) {
            c.add(caseDe(l, place));
        }
        r.lignes.add(new DecoupageBl.Ligne(rang, code, designation, qte, ug, pa.intValue(), pv.intValue(), tva, c, lot,
                peremption));
        r.numeros.add(numero);
    }

    private String illisible(List<String> l, Map<Rubrique, List<Integer>> places, Rubrique r) {
        String v = valeur(l, places, r);
        return r.libelle + (v.isEmpty() ? " : case vide" : " : « " + StringUtils.abbreviate(v, 30) + " » n'est pas "
                + (r == Rubrique.PEREMPTION ? "une date au format " + formatDate
                        : r == Rubrique.QUANTITE || r == Rubrique.UG
                                ? "un nombre entier de 0 à " + (avecPrixAchat() ? QUANTITE_MAX : QUANTITE_MAX_SANS_PRIX)
                                : "un prix positif"));
    }

    private static String valeur(List<String> l, Map<Rubrique, List<Integer>> places, Rubrique r) {
        List<Integer> p = places.get(r);
        return p == null || p.isEmpty() ? "" : caseDe(l, p.get(0));
    }

    private static String caseDe(List<String> l, int place) {
        return place < l.size() ? StringUtils.strip(StringUtils.defaultString(l.get(place)).replace('\u00A0', ' '))
                : "";
    }

    /** Decoupage pour l'import en masse : une commande par numero de BL. */
    public DecoupageBl.Resultat decouper(byte[] contenu) {
        if (!enMasse()) {
            return DecoupageBl
                    .refuse("Ce modèle ne donne pas le numéro de BL et les deux prix : il ne s'importe pas en masse.");
        }
        Lecture r = lire(contenu);
        if (r.nbErreurs > 0) {
            return new DecoupageBl.Resultat(Collections.emptyList(), r.erreurs, r.nbErreurs, r.lignes.size());
        }
        Map<String, DecoupageBl.Bl> bls = new LinkedHashMap<>();
        for (int i = 0; i < r.lignes.size(); i++) {
            bls.computeIfAbsent(r.numeros.get(i), DecoupageBl.Bl::new).ajouter(r.lignes.get(i));
        }
        return new DecoupageBl.Resultat(new ArrayList<>(bls.values()), Collections.emptyList(), 0, r.lignes.size());
    }

    /** Titre compare sans accents, casse ni espaces en trop. */
    static String normal(String titre) {
        return Normalizer.normalize(StringUtils.defaultString(titre).replace('\u00A0', ' '), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT).trim().replaceAll("\\s+", " ");
    }

    private static char caractere(String s) {
        return "TAB".equals(s) || "\t".equals(s) ? '\t' : s.length() == 1 && ",;|".contains(s) ? s.charAt(0) : ';';
    }

    private BigDecimal nombre(String brut) {
        return nombre(brut, decimale);
    }

    /**
     * Nombre du fichier : espaces de milliers retires ; l'autre separateur est celui des milliers s'il forme des
     * groupes de trois chiffres (« 1.250 » avec une virgule decimale vaut 1250), sinon la decimale. null : illisible.
     */
    static BigDecimal nombre(String brut, char decimale) {
        String s = StringUtils.strip(StringUtils.defaultString(brut), " \t\u00A0\u202F");
        if (MILLIERS.matcher(s).matches()) {
            s = s.replaceAll("[ \\u00A0\\u202F]", "");
        }
        if (decimale == ',' && GROUPES_POINT.matcher(s).matches()) {
            s = s.replace(".", "");
        } else if (decimale == '.' && GROUPES_VIRGULE.matcher(s).matches()) {
            s = s.replace(",", "");
        }
        s = s.replace(',', '.');
        return NOMBRE.matcher(s).matches() ? new BigDecimal(s) : null;
    }

    /** Entier positif ou nul ; « 2.0 » vaut 2, « 2,5 » est refuse. */
    private Integer entier(String brut) {
        BigDecimal n = nombre(brut);
        try {
            return n == null || n.signum() < 0
                    || n.intValue() > (avecPrixAchat() ? QUANTITE_MAX : QUANTITE_MAX_SANS_PRIX) ? null
                            : n.intValueExact();
        } catch (ArithmeticException e) {
            return null;
        }
    }

    private String entierOu(String brut, int defaut) {
        Integer n = entier(brut);
        return String.valueOf(n == null ? defaut : n);
    }

    /** Date du lot en jj/mm/aaaa ; mois seul : dernier jour du mois. */
    private String date(String brut) {
        if (JOUR.matcher(brut).matches() && !"mm/aaaa".equals(formatDate)) {
            return date(brut, "jj/mm/aaaa"); // sans ambiguite, et forme des dates d'un fichier Excel
        }
        String d = date(brut, formatDate);
        return d == null ? date(brut, "jj/mm/aaaa") : d;
    }

    private static String date(String brut, String formatDate) {
        try {
            LocalDate d;
            if ("mm/aaaa".equals(formatDate)) {
                d = YearMonth.parse(brut.replace('-', '/'), motif("MM/uuuu")).atEndOfMonth();
            } else {
                String m = "aaaammjj".equals(formatDate) ? "uuuuMMdd" : "aaaa-mm-jj".equals(formatDate) ? "uuuu-MM-dd"
                        : "jjmmaaaa".equals(formatDate) ? "ddMMuuuu" : "dd/MM/uuuu";
                d = LocalDate.parse("dd/MM/uuuu".equals(m) ? brut.replace('-', '/').replace('.', '/') : brut, motif(m));
            }
            return d.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        } catch (java.time.DateTimeException e) {
            return null;
        }
    }

    private static DateTimeFormatter motif(String m) {
        return DateTimeFormatter.ofPattern(m).withResolverStyle(ResolverStyle.STRICT);
    }
}
