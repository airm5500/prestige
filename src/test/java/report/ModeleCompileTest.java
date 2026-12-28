package report;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import net.sf.jasperreports.engine.JREmptyDataSource;
import net.sf.jasperreports.engine.JRException;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperReport;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** 28/12 : modele des anciennes impressions garde en memoire, jamais perime. */
class ModeleCompileTest {

    private static String modele(String texte) {
        return "<?xml version=\"1.0\" encoding=\"UTF-8\"?><jasperReport xmlns=\"http://jasperreports.sourceforge.net/jasperreports\""
                + " name=\"essai\" pageWidth=\"200\" pageHeight=\"200\" columnWidth=\"180\" leftMargin=\"10\" rightMargin=\"10\""
                + " topMargin=\"10\" bottomMargin=\"10\"><title><band height=\"20\"><staticText><reportElement x=\"0\" y=\"0\""
                + " width=\"180\" height=\"20\"/><text><![CDATA[" + texte
                + "]]></text></staticText></band></title></jasperReport>";
    }

    private static String imprime(JasperReport r) throws JRException {
        return ((JRPrintText) JasperFillManager.fillReport(r, new HashMap<>(), new JREmptyDataSource()).getPages()
                .get(0).getElements().get(0)).getFullText();
    }

    @Test
    void modeleInchangeCompileUneFois(@TempDir Path d) throws Exception {
        Path f = d.resolve("a.jrxml");
        Files.write(f, modele("AVANT").getBytes(StandardCharsets.UTF_8));
        JasperReport un = reportManager.modeleCompile(f.toString());
        assertSame(un, reportManager.modeleCompile(f.toString()));
        assertEquals("AVANT", imprime(un));
        assertEquals("AVANT", imprime(un));
    }

    @Test
    void modeleRemplaceSurPlaceRepris(@TempDir Path d) throws Exception {
        Path f = d.resolve("a.jrxml");
        Files.write(f, modele("AVANT").getBytes(StandardCharsets.UTF_8));
        JasperReport un = reportManager.modeleCompile(f.toString());
        // meme taille, seule la date change
        Files.write(f, modele("APRES").getBytes(StandardCharsets.UTF_8));
        f.toFile().setLastModified(System.currentTimeMillis() + 5000);
        JasperReport deux = reportManager.modeleCompile(f.toString());
        assertNotSame(un, deux);
        assertEquals("APRES", imprime(deux));
        // retire du dossier et absent du WAR : l'erreur nomme le modele, pas d'ancien etat servi
        Files.delete(f);
        assertEquals("Modele d'edition introuvable : a.jrxml",
                assertThrows(JRException.class, () -> reportManager.modeleCompile(f.toString())).getMessage());
    }

    @Test
    void lesDeuxEtatsDeReapproSeCompilent() throws Exception {
        for (String m : new String[] { "rp_entree_stock_a_2", "rp_entree_stock_b_2" }) {
            assertEquals(m, reportManager.modeleCompile("dossier-absent/" + m + ".jrxml").getName());
        }
    }
}
