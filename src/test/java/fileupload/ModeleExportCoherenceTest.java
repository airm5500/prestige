package fileupload;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.ByteArrayInputStream;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Sheet;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Export regle par grossiste : fichier = commande, quel que soit le reglage ; fichier habituel inchange. */
public class ModeleExportCoherenceTest {

    private static final LocalDate JOUR = LocalDate.of(2027, 3, 9);
    private static final String[] SEPARATEURS = { ";", ",", "TAB", "|" };
    private static final String PIEGES = "ABZ019 ;,|\t\"'éÉ°/=-";

    private static JSONObject colonne(String donnee, String titre, String texte) {
        return new JSONObject().put("donnee", donnee).put("titre", titre).put("texte", texte);
    }

    private static JSONObject reglage(JSONObject... colonnes) {
        return new JSONObject().put("colonnes", new JSONArray(colonnes));
    }

    private static String mot(Random r, int max) {
        StringBuilder b = new StringBuilder();
        for (int i = r.nextInt(max + 1); i > 0; i--) {
            b.append(PIEGES.charAt(r.nextInt(PIEGES.length())));
        }
        return b.toString();
    }

    private static String chiffres(Random r, int n) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < n; i++) {
            b.append(r.nextInt(10));
        }
        return b.toString();
    }

    private static void refuse(JSONObject reglage, String attendu) {
        try {
            ModeleExport.de(reglage.toString());
            fail("reglage accepte : " + reglage);
        } catch (IllegalArgumentException e) {
            assertTrue(e.getMessage().contains(attendu), e.getMessage());
        }
    }

    /**
     * Le depart de l'ecran donne exactement les octets de l'export d'avant : EAN13, sinon code grossiste, sinon CIP.
     */
    @Test
    public void fichierHabituel() throws Exception {
        List<ModeleExport.Ligne> l = List.of(
                new ModeleExport.Ligne("0123456", "3400900000001", "G1", "A;B", 12, 0, 1, 2),
                new ModeleExport.Ligne("0123457", "", "G2", "C", 1, 3, 1, 2),
                new ModeleExport.Ligne("0123458", null, null, "D", 0, 0, 1, 2));
        assertArrayEquals("3400900000001;12\r\nG2;1\r\n0123458;0\r\n".getBytes(StandardCharsets.UTF_8),
                ModeleExport.de(ModeleExport.HABITUEL).fichier("1", JOUR, l));
    }

    @Test
    public void caracteresPerdus() {
        List<ModeleExport.Ligne> l = List.of(new ModeleExport.Ligne("1", "", "", "CRÈME Ω 50µg Ω ≥", 1, 0, 1, 1));
        JSONObject g = reglage(colonne("CIP", "", ""), colonne("QUANTITE", "", ""), colonne("DESIGNATION", "", ""));
        for (String[] x : new String[][] { { "UTF-8", "CSV", "" }, { "WINDOWS-1252", "CSV", "Ω≥" },
                { "WINDOWS-1252", "EXCEL", "" } }) {
            ModeleExport m = ModeleExport.de(g.put("encodage", x[0]).put("format", x[1]).toString());
            assertEquals(x[2], m.caracteresPerdus(m.tableau("1", JOUR, l)), x[0] + x[1]);
        }
    }

    @Test
    public void reglagesRefuses() {
        refuse(reglage(), "code du produit");
        refuse(reglage(colonne("QUANTITE", "", "")), "code du produit");
        refuse(reglage(colonne("CIP", "", "")), "Quantité");
        refuse(reglage(colonne("INCONNU", "", "")), "Colonne 1");
        refuse(reglage(colonne("CIP", "", ""), colonne("QUANTITE", "a\nb", "")), "Colonne 2");
        refuse(reglage(colonne("CIP", "", ""), colonne("QUANTITE", "", "x".repeat(61))), "60");
        refuse(reglage(colonne("CIP", "", ""), colonne("QUANTITE", "", "")).put("separateur", "x"), "separateur");
        refuse(reglage(colonne("CIP", "", ""), colonne("QUANTITE", "", "")).put("encodage", "UTF-7"), "encodage");
        JSONObject trop = reglage(colonne("CIP", "", ""), colonne("QUANTITE", "", ""));
        for (int i = 0; i < 29; i++) {
            trop.getJSONArray("colonnes").put(colonne("TEXTE", "", ""));
        }
        refuse(trop, "30");
        try {
            ModeleExport.de("null");
            fail();
        } catch (IllegalArgumentException e) {
            assertTrue(e.getMessage().contains("illisible"));
        }
    }

    private static String attendu(String d, String[] p, int[] n, int i, String texte) {
        String gros = p[2].isEmpty() ? p[0] : p[2];
        switch (d) {
        case "CODE_HABITUEL":
            return p[1].matches("[0-9]{13}") || gros.isEmpty() ? p[1] : gros;
        case "CODE_GROSSISTE":
            return gros;
        case "CIP":
            return p[0];
        case "EAN13":
            return p[1];
        case "DESIGNATION":
            return p[3];
        case "QUANTITE":
            return "" + n[0];
        case "UG":
            return "" + n[1];
        case "PRIX_ACHAT":
            return "" + n[2];
        case "PRIX_PUBLIC":
            return "" + n[3];
        case "MONTANT":
            return "" + (long) n[0] * n[2];
        case "NUMERO_LIGNE":
            return "" + (i + 1);
        case "COMMANDE":
            return "26_1";
        case "DATE_COMMANDE":
            return "2027-03-09";
        default:
            return texte;
        }
    }

    /**
     * 3 000 commandes tirees au hasard, CSV ou Excel, relues : chaque case = la commande, montant = quantite x prix.
     */
    @Test
    public void fichierEgalCommande() throws Exception {
        Random r = new Random(20261224L);
        ModeleExport.Donnee[] toutes = ModeleExport.Donnee.values();
        for (int essai = 0; essai < 3000; essai++) {
            List<JSONObject> c = new ArrayList<>();
            c.add(colonne(toutes[r.nextInt(4)].name(), mot(r, 8).replace('\t', ' '), ""));
            c.add(colonne("QUANTITE", "Qté", ""));
            for (int i = r.nextInt(8); i > 0; i--) {
                c.add(r.nextInt(c.size() + 1), colonne(toutes[r.nextInt(toutes.length)].name(),
                        mot(r, 8).replace('\t', ' '), mot(r, 8).replace('\t', ' ')));
            }
            String sep = SEPARATEURS[r.nextInt(4)];
            boolean titres = r.nextBoolean();
            boolean excel = essai % 10 == 0;
            JSONObject g = reglage(c.toArray(new JSONObject[0])).put("separateur", sep).put("entete", titres)
                    .put("format", excel ? "EXCEL" : "CSV").put("formatDate", "aaaa-mm-jj")
                    .put("encodage", r.nextBoolean() ? "UTF-8" : "WINDOWS-1252");
            List<ModeleExport.Ligne> lignes = new ArrayList<>();
            List<List<String>> voulu = new ArrayList<>();
            if (titres) {
                List<String> t = new ArrayList<>();
                c.forEach(x -> t.add(x.getString("titre")));
                voulu.add(t);
            }
            for (int i = 0, max = r.nextInt(12); i < max; i++) {
                String[] p = { chiffres(r, 7), r.nextInt(3) == 0 ? "" : chiffres(r, 13),
                        r.nextInt(3) == 0 ? "" : chiffres(r, 6), mot(r, 25) };
                int[] n = { r.nextInt(100000), r.nextInt(50), r.nextInt(1000000), r.nextInt(1000000) };
                lignes.add(new ModeleExport.Ligne(p[0], p[1], p[2], p[3], n[0], n[1], n[2], n[3]));
                List<String> v = new ArrayList<>();
                for (JSONObject x : c) {
                    v.add(attendu(x.getString("donnee"), p, n, i, x.getString("texte")));
                }
                voulu.add(v);
            }
            ModeleExport m = ModeleExport.de(g.toString());
            byte[] f = m.fichier("26_1", JOUR, lignes);
            assertEquals(voulu,
                    excel ? relireExcel(f, c.size())
                            : relireCsv(new String(f, m.getEncodage()), "TAB".equals(sep) ? '\t' : sep.charAt(0)),
                    "essai " + essai + " " + g);
        }
    }

    private static List<List<String>> relireCsv(String texte, char sep) throws Exception {
        List<List<String>> t = new ArrayList<>();
        try (CSVParser p = CSVFormat.EXCEL.withDelimiter(sep).withIgnoreEmptyLines(false)
                .parse(new StringReader(texte))) {
            for (CSVRecord x : p) {
                List<String> l = new ArrayList<>();
                x.forEach(l::add);
                t.add(l);
            }
        }
        return t;
    }

    private static List<List<String>> relireExcel(byte[] f, int largeur) throws Exception {
        List<List<String>> t = new ArrayList<>();
        try (HSSFWorkbook w = new HSSFWorkbook(new ByteArrayInputStream(f))) {
            Sheet s = w.getSheetAt(0);
            for (int i = 0; i < s.getPhysicalNumberOfRows(); i++) {
                List<String> l = new ArrayList<>();
                for (int j = 0; j < largeur; j++) {
                    Cell c = s.getRow(i).getCell(j);
                    l.add(c.getCellType() == CellType.NUMERIC ? "" + (long) c.getNumericCellValue()
                            : c.getStringCellValue());
                }
                t.add(l);
            }
        }
        return t;
    }
}
