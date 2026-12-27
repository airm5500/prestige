package fileupload;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.apache.commons.lang3.StringUtils;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Configuration des fichiers grossiste (demande du 23/12), partie export : fichier de commande decrit par l'utilisateur
 * (donnees, ordre, titres, separateur), sans base. Sans reglage, l'export habituel (code ; quantite) ne passe pas par
 * cette classe ; {@link #HABITUEL} en donne la copie exacte, point de depart de l'ecran.
 */
public final class ModeleExport {

    private static final int COLONNES_MAX = 30;
    private static final int TEXTE_MAX = 60;

    /** Reglage qui redonne le fichier habituel, a l'octet pres. */
    public static final String HABITUEL = "{\"format\":\"CSV\",\"separateur\":\";\",\"entete\":false,"
            + "\"encodage\":\"UTF-8\",\"formatDate\":\"jj/mm/aaaa\",\"colonnes\":["
            + "{\"donnee\":\"CODE_HABITUEL\",\"titre\":\"Code\",\"texte\":\"\"},"
            + "{\"donnee\":\"QUANTITE\",\"titre\":\"Quantité\",\"texte\":\"\"}]}";

    /** Ce qu'une colonne peut porter ; titre : celui qui est propose. */
    public enum Donnee {
        CODE_HABITUEL("Code habituel (EAN13, sinon code grossiste, sinon CIP)", "Code"),
        CODE_GROSSISTE("Code chez ce grossiste (sinon CIP)", "Code article"), CIP("CIP", "CIP"),
        EAN13("EAN13 (vide si absent)", "EAN13"), DESIGNATION("Désignation", "Désignation"),
        QUANTITE("Quantité commandée", "Quantité"), UG("Unités gratuites (UG)", "UG"),
        PRIX_ACHAT("Prix d'achat", "Prix achat"), PRIX_PUBLIC("Prix public", "Prix public"),
        MONTANT("Montant (quantité × prix d'achat)", "Montant"), NUMERO_LIGNE("Numéro de ligne", "Ligne"),
        COMMANDE("Numéro de commande", "Commande"), DATE_COMMANDE("Date de la commande", "Date"),
        TEXTE("Texte fixe (code client, colonne vide…)", "");

        private final String libelle;
        private final String titre;

        Donnee(String libelle, String titre) {
            this.libelle = libelle;
            this.titre = titre;
        }

        public String getLibelle() {
            return libelle;
        }

        public String getTitre() {
            return titre;
        }
    }

    private static final Set<Donnee> CODES = Collections
            .unmodifiableSet(EnumSet.of(Donnee.CODE_HABITUEL, Donnee.CODE_GROSSISTE, Donnee.CIP, Donnee.EAN13));

    /** Un produit de la commande. */
    public static final class Ligne {
        private final String cip;
        private final String ean;
        private final String codeGrossiste;
        private final String designation;
        private final int quantite;
        private final int ug;
        private final int prixAchat;
        private final int prixPublic;

        public Ligne(String cip, String ean, String codeGrossiste, String designation, int quantite, int ug,
                int prixAchat, int prixPublic) {
            this.cip = StringUtils.defaultString(cip);
            this.ean = StringUtils.defaultString(ean);
            this.codeGrossiste = StringUtils.defaultString(codeGrossiste);
            this.designation = StringUtils.defaultString(designation);
            this.quantite = quantite;
            this.ug = ug;
            this.prixAchat = prixAchat;
            this.prixPublic = prixPublic;
        }
    }

    private static final class Colonne {
        private final Donnee donnee;
        private final String titre;
        private final String texte;

        Colonne(Donnee donnee, String titre, String texte) {
            this.donnee = donnee;
            this.titre = titre;
            this.texte = texte;
        }
    }

    private static final Map<String, String> DATES = new LinkedHashMap<>();
    static {
        DATES.put("jj/mm/aaaa", "dd/MM/yyyy");
        DATES.put("aaaammjj", "yyyyMMdd");
        DATES.put("aaaa-mm-jj", "yyyy-MM-dd");
        DATES.put("jjmmaaaa", "ddMMyyyy");
    }

    private final boolean excel;
    private final char separateur;
    private final boolean entete;
    private final Charset encodage;
    private final DateTimeFormatter date;
    private final List<Colonne> colonnes = new ArrayList<>();

    private ModeleExport(JSONObject o) {
        excel = "EXCEL".equals(parmi(o, "format", "CSV", "EXCEL"));
        String s = parmi(o, "separateur", ";", ",", "TAB", "|");
        separateur = "TAB".equals(s) ? '\t' : s.charAt(0);
        entete = o.optBoolean("entete", false);
        encodage = "UTF-8".equals(parmi(o, "encodage", "UTF-8", "WINDOWS-1252")) ? StandardCharsets.UTF_8
                : Charset.forName("windows-1252");
        date = DateTimeFormatter.ofPattern(DATES.get(parmi(o, "formatDate", DATES.keySet().toArray(new String[0]))));
        JSONArray a = o.optJSONArray("colonnes");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONObject c = a.optJSONObject(i);
            Donnee d = c == null ? null : donnee(c.optString("donnee"));
            if (d == null) {
                throw new IllegalArgumentException("Colonne " + (i + 1) + " : information inconnue.");
            }
            colonnes.add(new Colonne(d, texte(c.optString("titre"), i), texte(c.optString("texte"), i)));
        }
        if (colonnes.size() > COLONNES_MAX) {
            throw new IllegalArgumentException("Le fichier ne peut pas dépasser " + COLONNES_MAX + " colonnes.");
        }
        if (colonnes.stream().noneMatch(c -> CODES.contains(c.donnee))) {
            throw new IllegalArgumentException(
                    "Ajoutez une colonne avec le code du produit : sans elle, le grossiste ne peut pas lire la commande.");
        }
        if (colonnes.stream().noneMatch(c -> c.donnee == Donnee.QUANTITE)) {
            throw new IllegalArgumentException("Ajoutez la colonne « Quantité commandée ».");
        }
    }

    /** {@link IllegalArgumentException}, message affichable, si le reglage est faux. */
    public static ModeleExport de(String reglage) {
        try {
            return new ModeleExport(new JSONObject(StringUtils.defaultIfBlank(reglage, "{}")));
        } catch (JSONException e) {
            throw new IllegalArgumentException("Le réglage reçu est illisible.", e);
        }
    }

    private static Donnee donnee(String cle) {
        for (Donnee d : Donnee.values()) {
            if (d.name().equals(cle)) {
                return d;
            }
        }
        return null;
    }

    /** Valeur parmi celles permises ; absente : la premiere. */
    private static String parmi(JSONObject o, String cle, String... permises) {
        String v = o.optString(cle, permises[0]);
        for (String p : permises) {
            if (p.equals(v)) {
                return v;
            }
        }
        throw new IllegalArgumentException("Le réglage reçu est illisible (" + cle + ").");
    }

    private static String texte(String brut, int rang) {
        String t = StringUtils.defaultString(brut);
        if (t.length() > TEXTE_MAX || t.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException(
                    "Colonne " + (rang + 1) + " : " + TEXTE_MAX + " caractères au plus, sur une seule ligne.");
        }
        return t;
    }

    public String getExtension() {
        return excel ? "xls" : "csv";
    }

    public boolean isExcel() {
        return excel;
    }

    public Charset getEncodage() {
        return encodage;
    }

    /** Titres (s'il y en a), puis une ligne par produit ; nombres en Integer / Long, le reste en texte. */
    public List<List<Object>> tableau(String reference, LocalDate jour, List<Ligne> lignes) {
        List<List<Object>> t = new ArrayList<>();
        if (entete) {
            List<Object> titres = new ArrayList<>();
            colonnes.forEach(c -> titres.add(c.titre));
            t.add(titres);
        }
        int n = 0;
        for (Ligne l : lignes) {
            n++;
            List<Object> r = new ArrayList<>();
            for (Colonne c : colonnes) {
                r.add(valeur(c, l, n, reference, jour));
            }
            t.add(r);
        }
        return t;
    }

    private Object valeur(Colonne c, Ligne l, int numero, String reference, LocalDate jour) {
        String grossisteOuCip = StringUtils.defaultIfEmpty(l.codeGrossiste, l.cip);
        switch (c.donnee) {
        case CODE_HABITUEL:
            return StringUtils.defaultString(rest.service.impl.FormatCommande.code(l.ean, l.codeGrossiste, l.cip));
        case CODE_GROSSISTE:
            return grossisteOuCip;
        case CIP:
            return l.cip;
        case EAN13:
            return l.ean;
        case DESIGNATION:
            return l.designation;
        case QUANTITE:
            return l.quantite;
        case UG:
            return l.ug;
        case PRIX_ACHAT:
            return l.prixAchat;
        case PRIX_PUBLIC:
            return l.prixPublic;
        case MONTANT:
            return (long) l.quantite * l.prixAchat;
        case NUMERO_LIGNE:
            return numero;
        case COMMANDE:
            return StringUtils.defaultString(reference);
        case DATE_COMMANDE:
            return jour == null ? "" : date.format(jour);
        default:
            return c.texte;
        }
    }

    public byte[] fichier(String reference, LocalDate jour, List<Ligne> lignes) throws IOException {
        List<List<Object>> t = tableau(reference, jour, lignes);
        ByteArrayOutputStream sortie = new ByteArrayOutputStream();
        if (!excel) {
            try (Writer w = new OutputStreamWriter(sortie, encodage);
                    CSVPrinter p = CSVFormat.EXCEL.withDelimiter(separateur).print(w)) {
                for (List<Object> r : t) {
                    p.printRecord(r);
                }
            }
            return sortie.toByteArray();
        }
        try (Workbook classeur = new HSSFWorkbook()) {
            Sheet feuille = classeur.createSheet("Commande");
            for (int i = 0; i < t.size(); i++) {
                Row rang = feuille.createRow(i);
                for (int j = 0; j < t.get(i).size(); j++) {
                    Object v = t.get(i).get(j);
                    Cell cellule = rang.createCell(j);
                    if (v instanceof Number) {
                        cellule.setCellValue(((Number) v).doubleValue());
                    } else {
                        /* codes en texte : zeros de tete gardes */
                        cellule.setCellValue(String.valueOf(v));
                    }
                }
            }
            classeur.write(sortie);
        }
        return sortie.toByteArray();
    }

    /** Caracteres de ces lignes que l'encodage choisi ne sait pas ecrire (ils deviendraient « ? »). */
    public String caracteresPerdus(List<List<Object>> tableau) {
        java.nio.charset.CharsetEncoder e = encodage.newEncoder();
        StringBuilder b = new StringBuilder();
        if (!excel) {
            tableau.stream().flatMap(List::stream).map(String::valueOf).filter(v -> !e.canEncode(v))
                    .flatMapToInt(String::codePoints).distinct()
                    .filter(c -> !e.canEncode(new String(Character.toChars(c)))).distinct().limit(10)
                    .forEach(b::appendCodePoint);
        }
        return b.toString();
    }

    /** Lignes sans code dans une des colonnes de code choisies (EAN13 absent de la fiche). */
    public long sansCode(List<Ligne> lignes) {
        return lignes.stream().filter(l -> colonnes.stream().filter(c -> CODES.contains(c.donnee))
                .anyMatch(c -> valeur(c, l, 1, "", null).toString().trim().isEmpty())).count();
    }
}
