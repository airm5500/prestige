package fileupload;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.StringReader;
import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.apache.commons.lang3.StringUtils;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.apache.poi.xssf.usermodel.XSSFCell;

/**
 * Configuration des fichiers grossiste (demande du 23/12) : lignes d'un fichier CSV, texte ou Excel, en valeurs brutes.
 * Le jeu de caracteres est reconnu (UTF-8, sinon Windows) ; un fichier Excel est lu sur sa premiere feuille, avec le
 * meme separateur decimal que celui du modele pour que les nombres se lisent comme dans un CSV.
 */
final class LecteurTableau {

    static final int LIGNES_MAX = 50000;
    /** Un classeur Excel est ouvert en entier en memoire : 5 Mo font deja plus de 50 000 lignes. */
    private static final int EXCEL_MAX = 5 * 1024 * 1024;

    private static void controlerLignes(int n) throws FichierRefuse {
        if (n > LIGNES_MAX) {
            throw new FichierRefuse("Le fichier a plus de 50 000 lignes : partagez-le en plusieurs fichiers");
        }
    }

    /** Avant tout decoupage : une ligne geante remplirait la memoire. */
    static void controlerLongueur(String texte) throws FichierRefuse {
        int debut = 0;
        while (debut < texte.length()) {
            int fin = texte.indexOf('\n', debut);
            fin = fin < 0 ? texte.length() : fin;
            if (fin - debut > LONGUEUR_MAX) {
                throw new FichierRefuse("Une ligne du fichier est trop longue : ce n'est pas un fichier de BL");
            }
            debut = fin + 1;
        }
    }

    private static void controlerColonnes(int n) throws FichierRefuse {
        if (n > COLONNES_MAX) {
            throw new FichierRefuse("Le fichier a plus de 200 colonnes : ce n'est pas un fichier de BL");
        }
    }

    private static final int COLONNES_MAX = 200;
    private static final int LONGUEUR_MAX = 100000;
    private static final char[] SEPARATEURS = { ';', '\t', '|', ',' };

    private LecteurTableau() {
    }

    static boolean estExcel(byte[] c) {
        return c != null && c.length > 4 && (c[0] == 'P' && c[1] == 'K' && c[2] == 3 && c[3] == 4
                || (c[0] & 0xFF) == 0xD0 && (c[1] & 0xFF) == 0xCF && (c[2] & 0xFF) == 0x11);
    }

    static String texte(byte[] contenu) {
        String s;
        try {
            s = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(contenu)).toString();
        } catch (CharacterCodingException e) {
            s = new String(contenu, Charset.forName("windows-1252"));
        }
        return s.startsWith("\uFEFF") ? s.substring(1) : s;
    }

    /** Separateur qui donne le plus de colonnes, le meme nombre sur les premieres lignes ; « ; » a defaut. */
    static char separateur(String texte) {
        char choix = ';';
        int meilleur = 1;
        for (char s : SEPARATEURS) {
            try {
                List<List<String>> l = csv(texte, s, 20);
                int min = l.stream().filter(x -> !vide(x)).mapToInt(List::size).min().orElse(0);
                if (min > meilleur) {
                    meilleur = min;
                    choix = s;
                }
            } catch (IOException | IllegalStateException e) {
                // guillemet mal ferme avec ce separateur : pas le bon
            }
        }
        return choix;
    }

    static List<List<String>> lire(byte[] contenu, char separateur, char decimale) throws IOException {
        if (estExcel(contenu)) {
            return excel(contenu, decimale, "");
        }
        String texte = texte(contenu);
        controlerLongueur(texte);
        List<List<String>> l = csv(texte, separateur, LIGNES_MAX + 1);
        controlerLignes(l.size());
        return l;
    }

    static boolean vide(List<String> l) {
        return l.stream().allMatch(StringUtils::isBlank);
    }

    private static List<List<String>> csv(String texte, char separateur, int max) throws IOException {
        List<List<String>> l = new ArrayList<>();
        /* lignes vides gardees : le numero d'une ligne refusee est celui du fichier */
        try (CSVParser p = new CSVParser(new StringReader(texte),
                CSVFormat.EXCEL.withDelimiter(separateur).withIgnoreEmptyLines(false))) {
            for (CSVRecord r : p) {
                controlerColonnes(r.size());
                List<String> c = new ArrayList<>(r.size());
                r.forEach(c::add);
                l.add(c);
                if (l.size() >= max) {
                    break;
                }
            }
        }
        return l;
    }

    /**
     * {@code erreur} : texte rendu pour une case en erreur (« #DIV/0! », « #REF! ») ou une formule jamais calculee ;
     * vide pour les BL, dont la lecture ne change pas.
     */
    static List<List<String>> excel(byte[] contenu, char decimale, String erreur) throws IOException {
        if (contenu.length > EXCEL_MAX) {
            throw new FichierRefuse("Le fichier Excel dépasse 5 Mo : enregistrez-le en CSV");
        }
        List<List<String>> l = new ArrayList<>();
        try (Workbook w = WorkbookFactory.create(new ByteArrayInputStream(contenu))) {
            Sheet f = w.getSheetAt(0);
            controlerLignes(f.getLastRowNum() + 1);
            for (int i = 0; i <= f.getLastRowNum(); i++) {
                Row r = f.getRow(i);
                List<String> c = new ArrayList<>();
                controlerColonnes(r == null ? 0 : r.getLastCellNum());
                for (int k = 0; r != null && k < r.getLastCellNum(); k++) {
                    c.add(enErreur(r.getCell(k)) || !erreur.isEmpty() && jamaisCalculee(r.getCell(k)) ? erreur
                            : cellule(r.getCell(k), decimale));
                }
                l.add(c);
            }
            /* Excel ne garde pas les dernieres cases vides : meme largeur partout, comme un CSV */
            int largeur = l.stream().mapToInt(List::size).max().orElse(0);
            l.stream().filter(x -> !x.isEmpty()).forEach(x -> {
                while (x.size() < largeur) {
                    x.add("");
                }
            });
        } catch (RuntimeException e) {
            throw new IOException("fichier Excel illisible", e);
        }
        return l;
    }

    private static boolean enErreur(Cell c) {
        return c != null && (c.getCellType() == CellType.FORMULA ? c.getCachedFormulaResultType()
                : c.getCellType()) == CellType.ERROR;
    }

    /** Formule ecrite par un logiciel qui ne l'a pas calculee : POI la rendrait 0. */
    private static boolean jamaisCalculee(Cell c) {
        if (!(c instanceof XSSFCell) || c.getCellType() != CellType.FORMULA) {
            return false;
        }
        String v = ((XSSFCell) c).getRawValue();
        return v == null || v.isEmpty() && c.getCachedFormulaResultType() == CellType.NUMERIC;
    }

    private static String cellule(Cell c, char decimale) {
        if (c == null) {
            return "";
        }
        CellType t = c.getCellType() == CellType.FORMULA ? c.getCachedFormulaResultType() : c.getCellType();
        if (t == CellType.NUMERIC) {
            if (DateUtil.isCellDateFormatted(c)) {
                return c.getLocalDateTimeCellValue().format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
            }
            String n = BigDecimal.valueOf(c.getNumericCellValue()).stripTrailingZeros().toPlainString();
            return decimale == ',' ? n.replace('.', ',') : n;
        }
        return t == CellType.STRING ? c.getStringCellValue()
                : t == CellType.BOOLEAN ? String.valueOf(c.getBooleanCellValue()) : "";
    }
}
