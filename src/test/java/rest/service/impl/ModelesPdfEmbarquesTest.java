package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.stream.Collectors;
import net.sf.jasperreports.engine.JRException;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import rest.report.ReportUtil;
import rest.service.dto.BalanceEditionLigneDTO;

/** Journaux d'appaul du 21 au 27/12 : editions en echec, modele absent de l'application ou modele du serveur perime. */
class ModelesPdfEmbarquesTest {

    @ParameterizedTest
    @ValueSource(strings = { "rp_emplacements_comptage", "rp_suggestion_reserve_rayon",
            "rp_fiche_inventaire_ecart_emplacement", "rp_fiche_inventaire_ecart_famille",
            "rp_fiche_inventaire_ecart_manquant", "rp_fiche_inventaire_ecart_surplus",
            "rp_fiche_inventaire_ecart_reserve", "rp_fiche_inventaire_ecart_agent_emplacement",
            "rp_fiche_inventaire_ecart_agent_famille", "rp_fiche_inventaire_ecart_agent_manquant",
            "rp_fiche_inventaire_ecart_agent_surplus", "rp_fiche_inventaire_ecart_agent_reserve" })
    void modelePresentEtCompilable(String nom) {
        assertNotNull(new ReportUtil().compileFromClasspath(nom), nom);
    }

    @Test
    void modeleDuServeurPerimeLEditionReprendAvecCeluiDeLApplication() throws Exception {
        String actuel;
        try (InputStream in = ReportUtil.class.getResourceAsStream("/reports/analyse_inventaire.jrxml")) {
            actuel = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
        String ancien = actuel
                .replace("<field name=\"libelle\" class=\"java.lang.String\"/>",
                        "<field name=\"libelle\" class=\"java.lang.String\"/>"
                                + "<field name=\"emplacement\" class=\"java.lang.String\"/>")
                .replace("$F{libelle}", "$F{emplacement}");
        JasperReport perime = JasperCompileManager
                .compileReport(new ByteArrayInputStream(ancien.getBytes(StandardCharsets.UTF_8)));
        List<BalanceEditionLigneDTO> lignes = Arrays.asList(
                new BalanceEditionLigneDTO("Section", 1, "Ligne une", false, false,
                        new String[] { "1", "2", "3", "4", "5", "6" }),
                new BalanceEditionLigneDTO("Section", 1, "Ligne deux", true, false,
                        new String[] { "7", "8", "9", "10", "11", "12" }));
        JasperPrint attendu = AnalyseInvExportServiceImpl.remplir(new ReportUtil(), "analyse_inventaire",
                new ReportUtil().compileFromClasspath("analyse_inventaire"), new HashMap<>(), lignes);
        JasperPrint rendu = AnalyseInvExportServiceImpl.remplir(new ReportUtil(), "analyse_inventaire", perime,
                new HashMap<>(), lignes);
        assertEquals(attendu.getPages().size(), rendu.getPages().size());
        assertEquals(textes(attendu), textes(rendu));
        assertThrows(JRException.class, () -> AnalyseInvExportServiceImpl.remplir(new ReportUtil(), "modele_inconnu",
                perime, new HashMap<>(), lignes));
    }

    private static List<String> textes(JasperPrint p) {
        return p.getPages().stream().flatMap(x -> x.getElements().stream()).map(e -> e.getKey() + "@" + e.getY())
                .collect(Collectors.toList());
    }
}
