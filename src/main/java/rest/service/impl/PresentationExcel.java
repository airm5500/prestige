package rest.service.impl;

import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.HorizontalAlignment;
import org.apache.poi.ss.usermodel.PrintSetup;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.VerticalAlignment;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.util.CellRangeAddress;

/**
 * Plan du 27/12, point 1.2 : presentation des exports Excel de l'analyse d'inventaire. Toutes les colonnes tiennent sur
 * la largeur d'une page A4 paysage (une longue liste continue sur les pages suivantes, en-tetes repetes) ; en-tete trop
 * long sur deux lignes ; montants et quantites entiers, pourcentages et ratios a deux decimales.
 */
public final class PresentationExcel {

    /** Au-dela, l'en-tete passe sur deux lignes. */
    static final int ENTETE_COURT = 12;
    private static final int LARGEUR_MAX = 45;

    private PresentationExcel() {
    }

    /**
     * L'en-tete coupe en deux lignes a l'espace qui les equilibre le mieux ; inchange s'il est court ou d'un seul mot.
     */
    public static String surDeuxLignes(String entete) {
        if (entete == null || entete.length() <= ENTETE_COURT) {
            return entete;
        }
        int coupe = -1;
        for (int i = entete.indexOf(' '); i >= 0; i = entete.indexOf(' ', i + 1)) {
            if (coupe < 0 || Math.max(i, entete.length() - i) < Math.max(coupe, entete.length() - coupe)) {
                coupe = i;
            }
        }
        return coupe < 0 ? entete : entete.substring(0, coupe) + "\n" + entete.substring(coupe + 1);
    }

    /** Pourcentage ou ratio : deux decimales. Montants (francs) et quantites : entiers. */
    static boolean avecDecimales(String entete) {
        return entete.contains("%") || entete.startsWith("Ratio") || entete.startsWith("Contribution");
    }

    public static void appliquer(Sheet sheet, String[] entetes) {
        Workbook wb = sheet.getWorkbook();
        Font gras = wb.createFont();
        gras.setBold(true);
        CellStyle entete = wb.createCellStyle();
        entete.setFont(gras);
        entete.setWrapText(true);
        entete.setAlignment(HorizontalAlignment.CENTER);
        entete.setVerticalAlignment(VerticalAlignment.CENTER);
        CellStyle entier = wb.createCellStyle();
        entier.setDataFormat(wb.createDataFormat().getFormat("#,##0"));
        CellStyle decimal = wb.createCellStyle();
        decimal.setDataFormat(wb.createDataFormat().getFormat("#,##0.00"));

        DataFormatter formateur = new DataFormatter();
        int[] largeurs = new int[entetes.length];
        Row titres = sheet.getRow(0);
        titres.setHeightInPoints(2 * sheet.getDefaultRowHeightInPoints() + 2);
        for (int i = 0; i < entetes.length; i++) {
            String t = surDeuxLignes(entetes[i]);
            titres.getCell(i).setCellValue(t);
            titres.getCell(i).setCellStyle(entete);
            for (String ligne : t.split("\n")) {
                largeurs[i] = Math.max(largeurs[i], ligne.length() + 1);
            }
        }
        for (int r = 1; r <= sheet.getLastRowNum(); r++) {
            Row row = sheet.getRow(r);
            for (int i = 0; row != null && i < entetes.length; i++) {
                Cell c = row.getCell(i);
                if (c == null) {
                    continue;
                }
                if (c.getCellType() == CellType.NUMERIC) {
                    c.setCellStyle(avecDecimales(entetes[i]) ? decimal : entier);
                }
                largeurs[i] = Math.max(largeurs[i], formateur.formatCellValue(c).length());
            }
        }
        for (int i = 0; i < entetes.length; i++) {
            sheet.setColumnWidth(i, (Math.min(LARGEUR_MAX, largeurs[i]) + 2) * 256);
        }

        sheet.createFreezePane(0, 1);
        sheet.setRepeatingRows(CellRangeAddress.valueOf("1:1"));
        sheet.setFitToPage(true);
        sheet.setAutobreaks(true);
        sheet.setHorizontallyCenter(true);
        sheet.setMargin(Sheet.LeftMargin, 0.4);
        sheet.setMargin(Sheet.RightMargin, 0.4);
        PrintSetup page = sheet.getPrintSetup();
        page.setPaperSize(PrintSetup.A4_PAPERSIZE);
        page.setLandscape(true);
        page.setFitWidth((short) 1);
        page.setFitHeight((short) 0);
    }
}
