package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.apache.poi.hssf.usermodel.HSSFWorkbook;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.junit.jupiter.api.Test;

/** Plan du 27/12, point 1.2 : l'export Excel de l'analyse tient sur la largeur d'une page, en-tetes sur deux lignes. */
class PresentationExcelTest {

    private static final String[] ENTETES = { "Emplacement", "V.Achat Machine", "V.Achat Inventaire", "Écart V.Achat",
            "V.Vente Machine", "V.Vente Inventaire", "Écart V.Vente", "% Écart Global", "Ratio V/A" };

    @Test
    void enTetesLonguesSurDeuxLignes() {
        assertEquals("Emplacement", PresentationExcel.surDeuxLignes("Emplacement"));
        assertEquals("V.Achat\nInventaire", PresentationExcel.surDeuxLignes("V.Achat Inventaire"));
        assertEquals("Contribution\nà l'Écart", PresentationExcel.surDeuxLignes("Contribution à l'Écart"));
        assertEquals("Anticonstitutionnel", PresentationExcel.surDeuxLignes("Anticonstitutionnel"));
    }

    @Test
    void miseEnPageEtValeurs() throws Exception {
        Random r = new Random(27122026L);
        DataFormatter f = new DataFormatter(java.util.Locale.US);
        try (HSSFWorkbook wb = new HSSFWorkbook()) {
            Sheet s = wb.createSheet("x");
            Row t = s.createRow(0);
            for (int i = 0; i < ENTETES.length; i++) {
                t.createCell(i).setCellValue(ENTETES[i]);
            }
            double[][] v = new double[2000][ENTETES.length];
            for (int l = 0; l < v.length; l++) {
                Row row = s.createRow(l + 1);
                row.createCell(0).setCellValue("BOX " + l);
                for (int i = 1; i < ENTETES.length; i++) {
                    v[l][i] = i < 7 ? r.nextInt(90000000) - 1000000 : r.nextDouble() * 100;
                    row.createCell(i).setCellValue(v[l][i]);
                }
            }
            PresentationExcel.appliquer(s, ENTETES);
            assertTrue(s.getFitToPage());
            assertEquals(1, s.getPrintSetup().getFitWidth());
            assertEquals(0, s.getPrintSetup().getFitHeight(), "la liste longue continue sur les pages suivantes");
            assertTrue(s.getPrintSetup().getLandscape());
            assertEquals(0, s.getRepeatingRows().getFirstRow());
            assertTrue(t.getCell(2).getCellStyle().getWrapText());
            for (int l = 0; l < v.length; l++) {
                assertEquals(v[l][8], s.getRow(l + 1).getCell(8).getNumericCellValue(), "valeur jamais arrondie");
                assertTrue(f.formatCellValue(s.getRow(l + 1).getCell(7)).matches("\\d+\\.\\d\\d"));
                assertTrue(f.formatCellValue(s.getRow(l + 1).getCell(1)).matches("-?[\\d,]+"));
                for (int i = 0; i < ENTETES.length; i++) {
                    assertTrue(s.getColumnWidth(i) / 256 > f.formatCellValue(s.getRow(l + 1).getCell(i)).length(),
                            "jamais de ###");
                }
            }
        }
    }
}
