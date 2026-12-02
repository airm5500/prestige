package rest.report;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import net.sf.jasperreports.engine.DefaultJasperReportsContext;
import net.sf.jasperreports.engine.JREmptyDataSource;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.fonts.FontInfo;
import net.sf.jasperreports.engine.fonts.FontUtil;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Polices des etats livrees dans le WAR (journal de la capitale, 01 et 02/12/2026).
 * <p>
 * A la caisse 5, le PDF de la suggestion reserve echouait 7 fois : {@code Font "Century Gothic" is not available to the
 * JVM}. Le titre des modeles est en « Century Gothic », installee sur les autres postes mais pas sur celui-ci. Cette
 * police est sous licence commerciale et ne peut pas etre livree : l'extension de polices du WAR fait passer les
 * familles « Century Gothic » et « Times New Roman » par DejaVu Sans et DejaVu Serif (libres, deja dans le WAR par
 * jasperreports-fonts). Le PDF ne depend plus des polices installees sur le poste, et ses polices y sont integrees.
 * <p>
 * Regle verifiee : toute police nommee dans un modele du WAR est soit une police logique de Java (toujours presente),
 * soit une famille de l'extension de polices. Puis un etat en « Century Gothic », dans les quatre styles, est produit
 * en PDF : chaque style doit y etre integre en DejaVu Sans.
 */
class PolicesEmbarqueesTest {

    /** Polices logiques de Java : presentes sur toute JVM, quel que soit le poste. */
    private static final Set<String> POLICES_JAVA = Set.of("SansSerif", "Serif", "Monospaced", "Dialog", "DialogInput");

    private static final Path MODELES = Paths.get("src", "main", "resources", "reports");
    private static final Pattern POLICE = Pattern.compile("fontName=\"([^\"]+)\"");

    private static FontInfo famille(String nom) {
        return FontUtil.getInstance(DefaultJasperReportsContext.getInstance()).getFontInfo(nom, null);
    }

    /** Police nommee -> modeles qui la nomment. */
    private static Map<String, Set<String>> policesDesModeles() throws Exception {
        Map<String, Set<String>> polices = new TreeMap<>();
        List<Path> fichiers;
        try (Stream<Path> s = Files.list(MODELES)) {
            fichiers = s.filter(p -> p.toString().endsWith(".jrxml")).collect(Collectors.toList());
        }
        for (Path f : fichiers) {
            Matcher m = POLICE.matcher(new String(Files.readAllBytes(f), StandardCharsets.UTF_8));
            while (m.find()) {
                polices.computeIfAbsent(m.group(1), k -> new TreeSet<>()).add(f.getFileName().toString());
            }
        }
        return polices;
    }

    @Test
    @DisplayName("Toute police d'un modele est une police logique de Java ou une famille livree dans le WAR")
    void toutePoliceDesModelesEstLivree() throws Exception {
        Map<String, Set<String>> polices = policesDesModeles();
        assertTrue(polices.containsKey("Century Gothic"), "les modeles de la reserve nomment Century Gothic");
        List<String> absentes = new ArrayList<>();
        polices.forEach((nom, modeles) -> {
            if (!POLICES_JAVA.contains(nom) && famille(nom) == null) {
                absentes.add(nom + " " + modeles);
            }
        });
        assertTrue(absentes.isEmpty(), "polices ni logiques ni livrees dans le WAR : " + absentes);
    }

    @Test
    @DisplayName("Century Gothic et Times New Roman passent par DejaVu Sans et DejaVu Serif, integrees au PDF")
    void famillesRemplaceesParDejaVu() {
        FontInfo gothic = famille("Century Gothic");
        assertNotNull(gothic, "famille Century Gothic absente de l'extension de polices");
        assertTrue(gothic.getFontFamily().getNormalFace().getFile().contains("DejaVuSans"),
                gothic.getFontFamily().getNormalFace().getFile());
        assertTrue(gothic.getFontFamily().isPdfEmbedded(), "Century Gothic doit etre integree au PDF");
        FontInfo times = famille("Times New Roman");
        assertNotNull(times, "famille Times New Roman absente de l'extension de polices");
        assertTrue(times.getFontFamily().getNormalFace().getFile().contains("DejaVuSerif"),
                times.getFontFamily().getNormalFace().getFile());
        assertTrue(times.getFontFamily().isPdfEmbedded(), "Times New Roman doit etre integree au PDF");
    }

    private static String texte(int y, String gras, String italique) {
        return "<staticText><reportElement x=\"0\" y=\"" + y + "\" width=\"500\" height=\"25\"/>"
                + "<textElement><font fontName=\"Century Gothic\" size=\"17\" isBold=\"" + gras + "\" isItalic=\""
                + italique + "\"/></textElement><text><![CDATA[Reserve " + y + "]]></text></staticText>";
    }

    @Test
    @DisplayName("Un etat en Century Gothic sort en PDF avec DejaVu Sans integree, dans les quatre styles")
    void pdfEnCenturyGothicIntegreDejaVu() throws Exception {
        String jrxml = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
                + "<jasperReport xmlns=\"http://jasperreports.sourceforge.net/jasperreports\" name=\"polices\""
                + " pageWidth=\"595\" pageHeight=\"842\" columnWidth=\"555\" leftMargin=\"20\" rightMargin=\"20\""
                + " topMargin=\"20\" bottomMargin=\"20\"><title><band height=\"120\">" + texte(0, "false", "false")
                + texte(30, "true", "false") + texte(60, "false", "true") + texte(90, "true", "true")
                + "</band></title></jasperReport>";
        JasperReport report = JasperCompileManager
                .compileReport(new ByteArrayInputStream(jrxml.getBytes(StandardCharsets.UTF_8)));
        JasperPrint print = JasperFillManager.fillReport(report, new java.util.HashMap<>(), new JREmptyDataSource(1));
        String pdf = new String(JasperExportManager.exportReportToPdf(print), StandardCharsets.ISO_8859_1);
        for (String style : new String[] { "DejaVuSans", "DejaVuSans-Bold", "DejaVuSans-Oblique",
                "DejaVuSans-BoldOblique" }) {
            assertTrue(
                    Pattern.compile("/BaseFont\\s*/[A-Z]{6}\\+" + Pattern.quote(style) + "[\\s/]").matcher(pdf).find(),
                    "police integree absente du PDF : " + style);
        }
    }
}
