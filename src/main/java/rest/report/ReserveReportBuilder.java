package rest.report;

import java.io.File;
import java.sql.Connection;
import java.util.Map;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.naming.InitialContext;
import javax.sql.DataSource;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.design.JasperDesign;
import net.sf.jasperreports.engine.xml.JRXmlLoader;

/**
 * Generation des PDF de la gestion des reserves.
 *
 * <p>
 * La connexion provient du POOL DE L'APPLICATION, et non du fichier de configuration lu par {@code dal.JdbConnexion}.
 * Le rapport interroge ainsi rigoureusement la meme base que l'application : impossible qu'il lise une base differente
 * de celle ou les donnees viennent d'etre ecrites.
 *
 * <p>
 * Classe volontairement autonome : les rapports deja en place continuent d'emprunter leur chemin habituel, sans
 * modification ni risque.
 */
public final class ReserveReportBuilder {

    private static final Logger LOG = Logger.getLogger(ReserveReportBuilder.class.getName());

    /** Meme source de donnees que l'unite de persistance de l'application. */
    private static final String JNDI_DATASOURCE = "jdbc/__laborex_pool";

    private ReserveReportBuilder() {
    }

    /**
     * Compile le modele, l'alimente depuis le pool de l'application et ecrit le PDF.
     *
     * @param jrxmlPath
     *            chemin complet du modele .jrxml
     * @param pdfPath
     *            chemin complet du PDF a produire
     */
    public static void build(String jrxmlPath, String pdfPath, Map<String, Object> parameters) throws Exception {
        File modele = new File(jrxmlPath);
        if (!modele.exists()) {
            throw new IllegalStateException("Modele d'impression introuvable : " + jrxmlPath);
        }
        DataSource ds = (DataSource) new InitialContext().lookup(JNDI_DATASOURCE);
        JasperDesign design = JRXmlLoader.load(jrxmlPath);
        JasperReport report = JasperCompileManager.compileReport(design);
        try (Connection cx = ds.getConnection()) {
            JasperPrint print = JasperFillManager.fillReport(report, rest.report.FormatsEditions.avec(parameters), cx);
            JasperExportManager.exportReportToPdfFile(print, pdfPath);
        }
        LOG.log(Level.INFO, "PDF reserve genere : {0}", pdfPath);
    }

    /**
     * Plan du 29/11, point 7 : meme generation, mais le modele est cherche par son nom, d'abord dans le dossier des
     * modeles du poste (il prime, comme pour les autres editions), sinon dans le war (src/main/resources/reports). Les
     * modeles corriges arrivent ainsi avec le war, sans copie a la main dans le dossier du poste.
     *
     * @param repertoire
     *            dossier des modeles du poste (peut etre nul)
     * @param nom
     *            nom du modele, sans l'extension
     * @param pdfPath
     *            chemin complet du PDF a produire
     */
    public static void buildParNom(String repertoire, String nom, String pdfPath, Map<String, Object> parameters)
            throws Exception {
        java.io.InputStream flux = ouvrirModele(repertoire, nom);
        if (flux == null) {
            throw new IllegalStateException("Modele d'impression introuvable : " + nom);
        }
        JasperDesign design;
        try (java.io.InputStream in = flux) {
            design = JRXmlLoader.load(in);
        }
        JasperReport report = JasperCompileManager.compileReport(design);
        DataSource ds = (DataSource) new InitialContext().lookup(JNDI_DATASOURCE);
        try (Connection cx = ds.getConnection()) {
            JasperPrint print = JasperFillManager.fillReport(report, rest.report.FormatsEditions.avec(parameters), cx);
            JasperExportManager.exportReportToPdfFile(print, pdfPath);
        }
        LOG.log(Level.INFO, "PDF reserve genere : {0} (modele {1})", new Object[] { pdfPath, nom });
    }

    /** Flux du modele : fichier du dossier du poste s'il existe, sinon ressource du war ; nul si aucun des deux. */
    static java.io.InputStream ouvrirModele(String repertoire, String nom) throws java.io.IOException {
        if (repertoire != null) {
            File fichier = new File(repertoire + nom + ".jrxml");
            if (fichier.isFile()) {
                return new java.io.FileInputStream(fichier);
            }
        }
        return ReserveReportBuilder.class.getResourceAsStream("/reports/" + nom + ".jrxml");
    }

    /**
     * Compile le modele lu sur un flux, l'alimente depuis un datasource memoire (donnees non persistees, ex. rapport
     * d'importation du panier) et rend le PDF en memoire. Aucune connexion base : le rapport n'interroge rien.
     *
     * @param modele
     *            flux du modele .jrxml (fichier du dossier des modeles ou ressource embarquee)
     * @param parameters
     *            parametres du modele
     * @param dataSource
     *            lignes du rapport
     *
     * @return contenu du PDF
     */
    public static byte[] buildToBytes(java.io.InputStream modele, Map<String, Object> parameters,
            net.sf.jasperreports.engine.JRDataSource dataSource) throws Exception {
        JasperDesign design = JRXmlLoader.load(modele);
        JasperReport report = JasperCompileManager.compileReport(design);
        JasperPrint print = JasperFillManager.fillReport(report, rest.report.FormatsEditions.avec(parameters),
                dataSource);
        byte[] pdf = JasperExportManager.exportReportToPdf(print);
        LOG.log(Level.INFO, "PDF memoire genere : {0} octets", pdf.length);
        return pdf;
    }
}
