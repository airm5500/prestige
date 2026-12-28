/*
 * To change this template, choose Tools | Templates
 * and open the template in the editor.
 */
package report;

import java.io.File;
import java.util.Map;

import dal.jconnexion;
import net.sf.jasperreports.engine.JREmptyDataSource;
import net.sf.jasperreports.engine.JRException;
import net.sf.jasperreports.engine.JRExporterParameter;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.JasperRunManager;
import net.sf.jasperreports.engine.design.JasperDesign;
import net.sf.jasperreports.engine.export.JRXlsExporter;
import net.sf.jasperreports.engine.export.JRXlsExporterParameter;
import net.sf.jasperreports.engine.xml.JRXmlLoader;
import toolkits.utils.logger;

/**
 *
 * @author Thierry
 */
public class reportManager {

    private jconnexion ojconnexion;
    private String Path_report_src;
    private String Path_report_pdf;
    private String Path_report_XLS;

    public void loadConnexion(jconnexion ojconnexion) {
        this.setOjconnexion(ojconnexion);

    }

    /**
     * Support d'appaul du 07/12 : modele d'edition lu dans le dossier REPORTS de l'officine (prioritaire) ; absent,
     * dans le WAR ({@code /reports/}). Absent des deux : une erreur qui nomme le modele, au lieu d'un PDF jamais ecrit.
     */
    public static JasperDesign chargerModele(String chemin) throws JRException {
        File fichier = new File(chemin);
        if (fichier.isFile()) {
            return JRXmlLoader.load(fichier);
        }
        try (java.io.InputStream war = reportManager.class.getResourceAsStream("/reports/" + fichier.getName())) {
            if (war != null) {
                return JRXmlLoader.load(war);
            }
        } catch (java.io.IOException e) {
            throw new JRException("Modele d'edition illisible : " + fichier.getName(), e);
        }
        throw new JRException("Modele d'edition introuvable : " + fichier.getName());
    }

    /** Modele compile et etat du fichier au moment de la compilation. */
    private static final class Compile {
        final long date;
        final long taille;
        final JasperReport etat;

        Compile(long date, long taille, JasperReport etat) {
            this.date = date;
            this.taille = taille;
            this.etat = etat;
        }
    }

    private static final java.util.concurrent.ConcurrentMap<String, Compile> COMPILES = new java.util.concurrent.ConcurrentHashMap<>();

    /**
     * 28/12 : le modele etait recompile a chaque impression. Il est garde en memoire et recompile seulement si le
     * fichier du dossier REPORTS change (date ou taille), apparait ou disparait. Un JasperReport compile est immuable :
     * le partager entre impressions est sur.
     */
    public static JasperReport modeleCompile(String chemin) throws JRException {
        File fichier = new File(chemin);
        long date = fichier.lastModified(), taille = fichier.length();
        Compile c = COMPILES.get(chemin);
        if (c == null || c.date != date || c.taille != taille) {
            c = new Compile(date, taille, JasperCompileManager.compileReport(chargerModele(chemin)));
            COMPILES.put(chemin, c);
        }
        return c.etat;
    }

    public reportManager() {
        if (ojconnexion == null) {
            ojconnexion = new jconnexion();
        }
    }

    public void BuildReport(Map parameters) {
        try {

            getOjconnexion().initConnexion();
            getOjconnexion().OpenConnexion();

            JasperReport jasperReport = modeleCompile(this.getPath_report_src());
            //

            // - Execution du rapport
            JasperPrint jasperPrint = JasperFillManager.fillReport(jasperReport,
                    rest.report.FormatsEditions.avec(parameters), getOjconnexion().get_StringConnexion());
            //
            JasperExportManager.exportReportToPdfFile(jasperPrint, this.getPath_report_pdf());

        } catch (JRException e) {
            e.printStackTrace();

        }

        getOjconnexion().CloseConnexion();
    }

    public void BuildReport(Map parameters, jconnexion Ojconnexion) {
        try {

            JasperReport jasperReport = modeleCompile(this.getPath_report_src());
            // - Paramètres à envoyer au rapport

            // - Execution du rapport
            JasperPrint jasperPrint = JasperFillManager.fillReport(jasperReport,
                    rest.report.FormatsEditions.avec(parameters), Ojconnexion.get_StringConnexion());
            // - Création du rapport au format PDF
            JasperExportManager.exportReportToPdfFile(jasperPrint, this.getPath_report_pdf());

        } catch (JRException e) {
            e.printStackTrace();

        }

        getOjconnexion().CloseConnexion();
    }

    public void CompileSubreport(Map parameters, jconnexion Ojconnexion, String path_subreport_src) {
        try {

            JasperDesign jasperDesign = JRXmlLoader.load(path_subreport_src);
            JasperReport jasperReport = JasperCompileManager.compileReport(jasperDesign);
            // - Paramètres à envoyer au rapport

            // - Execution du rapport
            JasperPrint jasperPrint = JasperFillManager.fillReport(jasperReport,
                    rest.report.FormatsEditions.avec(parameters), Ojconnexion.get_StringConnexion());
            // - Création du rapport au format PDF
            // JasperExportManager.exportReportToPdfFile(jasperPrint, this.getPath_report_pdf());

        } catch (JRException e) {
            e.printStackTrace();

        }

        getOjconnexion().CloseConnexion();
    }

    public void BuildReportPDF(Map parameters) {
        try {

            getOjconnexion().initConnexion();
            getOjconnexion().OpenConnexion();

            JasperReport jasperReport = modeleCompile(this.getPath_report_src());
            // - Paramètres à envoyer au rapport

            // - Execution du rapport
            JasperPrint jasperPrint = JasperFillManager.fillReport(jasperReport,
                    rest.report.FormatsEditions.avec(parameters), getOjconnexion().get_StringConnexion());
            // - Création du rapport au format PDF
            JasperExportManager.exportReportToPdfFile(jasperPrint, this.getPath_report_pdf());

        } catch (JRException e) {
            e.printStackTrace();

        }

        getOjconnexion().CloseConnexion();
    }

    public void BuildReportPDF(Map parameters, jconnexion Ojconnexion) {
        try {

            JasperReport jasperReport = modeleCompile(this.getPath_report_src());
            // - Paramètres à envoyer au rapport

            // - Execution du rapport
            JasperPrint jasperPrint = JasperFillManager.fillReport(jasperReport,
                    rest.report.FormatsEditions.avec(parameters), Ojconnexion.get_StringConnexion());
            // - Création du rapport au format PDF
            JasperExportManager.exportReportToPdfFile(jasperPrint, this.getPath_report_pdf());

        } catch (JRException e) {
            e.printStackTrace();

        }

        getOjconnexion().CloseConnexion();
    }

    public void BuildReportXLS(Map parameters) {
        try {

            getOjconnexion().initConnexion();
            getOjconnexion().OpenConnexion();

            File reportFile = new File(this.getPath_report_src());
            String path = reportFile.getAbsolutePath();

            JasperPrint jasperPrint = JasperFillManager.fillReport(path, rest.report.FormatsEditions.avec(parameters),
                    getOjconnexion().get_StringConnexion());
            String result = JasperRunManager.runReportToHtmlFile(this.getPath_report_src(),
                    rest.report.FormatsEditions.avec(parameters), getOjconnexion().get_StringConnexion());
            File destFile = new File(this.getPath_report_XLS());
            JRXlsExporter exporter = new JRXlsExporter();
            exporter.setParameter(JRExporterParameter.JASPER_PRINT, jasperPrint);
            exporter.setParameter(JRExporterParameter.OUTPUT_FILE_NAME, destFile.toString());
            exporter.setParameter(JRXlsExporterParameter.IS_ONE_PAGE_PER_SHEET, Boolean.TRUE);
            exporter.setParameter(JRXlsExporterParameter.IS_DETECT_CELL_TYPE, Boolean.TRUE);

            exporter.setParameter(JRExporterParameter.JASPER_PRINT, jasperPrint);
            // exporter.setParameter(JRXlsExporterParameter.OUTPUT_STREAM, outputByteArray);
            exporter.setParameter(JRXlsExporterParameter.IS_ONE_PAGE_PER_SHEET, Boolean.FALSE);
            exporter.setParameter(JRXlsExporterParameter.IGNORE_PAGE_MARGINS, Boolean.TRUE);
            exporter.setParameter(JRXlsExporterParameter.IS_DETECT_CELL_TYPE, Boolean.TRUE);
            exporter.setParameter(JRXlsExporterParameter.IS_WHITE_PAGE_BACKGROUND, Boolean.FALSE);
            exporter.setParameter(JRXlsExporterParameter.IS_REMOVE_EMPTY_SPACE_BETWEEN_ROWS, Boolean.TRUE);

            exporter.exportReport();

        } catch (Exception er) {
            new logger().OCategory.fatal(er.getMessage());
        }
        getOjconnexion().CloseConnexion();
    }

    public void BuildReportXLS(Map parameters, jconnexion Ojconnexion) {
        try {

            File reportFile = new File(this.getPath_report_src());
            String path = reportFile.getAbsolutePath();

            JasperPrint jasperPrint = JasperFillManager.fillReport(path, rest.report.FormatsEditions.avec(parameters),
                    Ojconnexion.get_StringConnexion());
            String result = JasperRunManager.runReportToHtmlFile(this.getPath_report_src(),
                    rest.report.FormatsEditions.avec(parameters), Ojconnexion.get_StringConnexion());
            File destFile = new File(this.getPath_report_XLS());
            JRXlsExporter exporter = new JRXlsExporter();
            exporter.setParameter(JRExporterParameter.JASPER_PRINT, jasperPrint);
            exporter.setParameter(JRExporterParameter.OUTPUT_FILE_NAME, destFile.toString());
            exporter.setParameter(JRXlsExporterParameter.IS_ONE_PAGE_PER_SHEET, Boolean.TRUE);
            exporter.setParameter(JRXlsExporterParameter.IS_DETECT_CELL_TYPE, Boolean.TRUE);
            exporter.setParameter(JRExporterParameter.JASPER_PRINT, jasperPrint);
            // exporter.setParameter(JRXlsExporterParameter.OUTPUT_STREAM, outputByteArray);
            exporter.setParameter(JRXlsExporterParameter.IS_ONE_PAGE_PER_SHEET, Boolean.FALSE);
            exporter.setParameter(JRXlsExporterParameter.IGNORE_PAGE_MARGINS, Boolean.TRUE);
            exporter.setParameter(JRXlsExporterParameter.IS_DETECT_CELL_TYPE, Boolean.TRUE);
            exporter.setParameter(JRXlsExporterParameter.IS_WHITE_PAGE_BACKGROUND, Boolean.FALSE);
            exporter.setParameter(JRXlsExporterParameter.IS_REMOVE_EMPTY_SPACE_BETWEEN_ROWS, Boolean.TRUE);

            exporter.exportReport();

        } catch (Exception er) {
            new logger().OCategory.fatal(er.getMessage());
        }
        Ojconnexion.CloseConnexion();
    }

    /**
     * @return the ojconnexion
     */
    public jconnexion getOjconnexion() {
        return ojconnexion;
    }

    /**
     * @param ojconnexion
     *            the ojconnexion to set
     */
    public void setOjconnexion(jconnexion ojconnexion) {
        this.ojconnexion = ojconnexion;
    }

    /**
     * @return the Path_report_src
     */
    public String getPath_report_src() {
        return Path_report_src;
    }

    /**
     * @param Path_report_src
     *            the Path_report_src to set
     */
    public void setPath_report_src(String Path_report_src) {
        this.Path_report_src = Path_report_src;
    }

    /**
     * @return the Path_report_pdf
     */
    public String getPath_report_pdf() {
        return Path_report_pdf;
    }

    /**
     * @param Path_report_pdf
     *            the Path_report_pdf to set
     */
    public void setPath_report_pdf(String Path_report_pdf) {
        this.Path_report_pdf = Path_report_pdf;
    }

    /**
     * @return the Path_report_XLS
     */
    public String getPath_report_XLS() {
        return Path_report_XLS;
    }

    /**
     * @param Path_report_XLS
     *            the Path_report_XLS to set
     */
    public void setPath_report_XLS(String Path_report_XLS) {
        this.Path_report_XLS = Path_report_XLS;
    }

    public void BuildReportEmptyDs(Map parameters) {
        try {
            File sourceFile = new File(this.getPath_report_src());
            // JasperDesign jasperDesign = JRXmlLoader.load(this.getPath_report_src());
            // JasperReport jasperDesign = (JasperReport) JRLoader.loadObject(sourceFile);
            JasperReport jasperReport = modeleCompile(this.getPath_report_src());
            // - Paramètres à envoyer au rapport
            // JasperReport jasperReport = (JasperReport) JRLoader.loadObject(sourceFile);
            JasperPrint jasperPrint = JasperFillManager.fillReport(jasperReport,
                    rest.report.FormatsEditions.avec(parameters), new JREmptyDataSource());
            // - Execution du rapport
            // JasperPrint jasperPrint = JasperFillManager.fillReport(jasperReport,
            // rest.report.FormatsEditions.avec(parameters), new
            // JREmptyDataSource());
            // - Création du rapport au format PDF
            JasperExportManager.exportReportToPdfFile(jasperPrint, this.getPath_report_pdf());

        } catch (JRException e) {
            e.printStackTrace();

        }

    }

}
