package report;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import net.sf.jasperreports.engine.JRException;
import net.sf.jasperreports.engine.design.JasperDesign;

/**
 * Recapitulatif du reglement de groupe (support d'appaul du 07/12) : le modele {@code rp_recap_reglement_groupe.jrxml}
 * n'etait dans aucun commit. Absent du dossier REPORTS de l'officine, l'edition echouait sans message et le JSP
 * redirigeait vers un PDF inexistant.
 *
 * <p>
 * Regles : le modele du dossier REPORTS reste prioritaire ; absent, celui du WAR ({@code /reports/}) est lu ; absent
 * des deux, une erreur lisible qui nomme le modele. Verifie sur tous les modeles du WAR, dans un ordre tire au hasard
 * (graine fixe), avec un dossier REPORTS tantot vide, tantot garni d'une version differente.
 */
class ModeleEditionRepliTest {

    private static final long GRAINE = 20261207L;

    private static List<String> modelesDuWar() {
        File[] f = new File("src/main/resources/reports").listFiles((d, n) -> n.endsWith(".jrxml"));
        List<String> noms = new ArrayList<>();
        for (File x : f) {
            noms.add(x.getName());
        }
        Collections.sort(noms);
        return noms;
    }

    @Test
    void leRecapitulatifDuReglementDeGroupeSeChargeSansLeDossierReports(@TempDir Path reports) throws Exception {
        JasperDesign d = reportManager.chargerModele(reports.resolve("rp_recap_reglement_groupe.jrxml").toString());
        assertEquals("rp_recap_reglement_groupe", d.getName());
        assertTrue(d.getParametersMap().containsKey("lg_GROUPE"));
        assertTrue(d.getParametersMap().containsKey("P_CODEGRPUPEFACTURE"));
    }

    @Test
    void leDossierReportsResteprioritaireEtLeWarSertDeRepli(@TempDir Path reports) throws Exception {
        List<String> noms = modelesDuWar();
        assertTrue(noms.size() > 50, "modeles du WAR : " + noms.size());
        Collections.shuffle(noms, new Random(GRAINE));
        int locaux = 0;
        Random r = new Random(GRAINE + 1);
        for (String nom : noms) {
            Path chemin = reports.resolve(nom);
            boolean local = r.nextBoolean();
            String attendu;
            if (local) {
                // version de l'officine : meme fichier, nom de rapport change pour la reconnaitre
                String xml = new String(Files.readAllBytes(new File("src/main/resources/reports", nom).toPath()),
                        StandardCharsets.UTF_8);
                attendu = "OFFICINE_" + nom.replace(".jrxml", "");
                String change = xml.replaceFirst("(<jasperReport[^>]*?\\sname=\")[^\"]*\"", "$1" + attendu + "\"");
                Files.write(chemin, change.getBytes(StandardCharsets.UTF_8));
                locaux++;
            } else {
                Files.deleteIfExists(chemin);
                attendu = null;
            }
            JasperDesign d = reportManager.chargerModele(chemin.toString());
            if (local) {
                assertEquals(attendu, d.getName(), nom + " : le dossier REPORTS doit rester prioritaire");
            } else {
                JasperDesign war = net.sf.jasperreports.engine.xml.JRXmlLoader
                        .load(new File("src/main/resources/reports", nom));
                assertEquals(war.getName(), d.getName(), nom + " : repli sur le WAR");
            }
            Files.deleteIfExists(chemin);
        }
        assertTrue(locaux > 0 && locaux < noms.size(), "jeu varie : " + locaux + " locaux sur " + noms.size());
    }

    @Test
    void unModeleAbsentPartoutDonneUneErreurQuiLeNomme(@TempDir Path reports) {
        JRException e = assertThrows(JRException.class,
                () -> reportManager.chargerModele(reports.resolve("zz_modele_inexistant.jrxml").toString()));
        assertTrue(e.getMessage().contains("zz_modele_inexistant.jrxml"), e.getMessage());
    }
}
