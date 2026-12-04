package rest.report;

import commonTasks.dto.VenteDTO;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JRPrintFrame;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.data.JRBeanCollectionDataSource;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Edition PDF de « Vente terminées » (demande du 04/12) : modele ventes_terminees rempli avec des ventes tirees au
 * hasard (graine fixe). Regles : une ligne imprimee par vente, dans l'ordre ; chaque case = la donnee de la vente
 * (client compris, vide sans client) ; type VNO / VO ecrit COMPTANT / ASSURANCE ; date et heure ensemble ; total du
 * montant = somme des montants, total du differe = somme des differes, nombre de ventes = taille de la liste ; un
 * montant absent compte pour 0 ; jamais de total negatif.
 */
public class VentesTermineesJrxmlTest {

    private static JasperReport rapport;

    @BeforeAll
    static void compiler() throws Exception {
        try (InputStream in = VentesTermineesJrxmlTest.class.getResourceAsStream("/reports/ventes_terminees.jrxml")) {
            assertNotNull(in, "modele absent des ressources");
            rapport = JasperCompileManager.compileReport(in);
        }
    }

    private static final String[] NOMS = { "KOUASSI AMANI", "DE LA FONTAINE-MONTMORENCY & <FILS> AKISSI MARIE-PAULE",
            "N'GUESSAN", "É.ÉLODIE", "TRAORE" };

    private static VenteDTO vente(Random r, int i) {
        VenteDTO v = new VenteDTO();
        v.setStrREF(String.format("%09d", i));
        v.setStrTYPEVENTE(r.nextInt(3) == 0 ? "VO" : "VNO");
        v.setClientFullName(r.nextInt(3) == 0 ? null : NOMS[r.nextInt(NOMS.length)] + " " + i);
        v.setIntPRICE(r.nextInt(10) == 0 ? null : r.nextInt(6) == 0 ? 0 : 1 + r.nextInt(250_000));
        v.setIntPRICERESTE(r.nextInt(4) == 0 ? null : r.nextInt(2) == 0 ? 0 : r.nextInt(80_000));
        v.setDtUPDATED(String.format("%02d/12/2026", 1 + r.nextInt(28)));
        v.setHeure(String.format("%02d:%02d", r.nextInt(24), r.nextInt(60)));
        v.setUserVendeurName("VENDEUR " + r.nextInt(5));
        v.setUserCaissierName("CAISSIER " + r.nextInt(5));
        v.setPosteSaisie(r.nextInt(4) == 0 ? null : "POSTE " + r.nextInt(9));
        return v;
    }

    private static void elements(JRPrintElement e, List<JRPrintText> sortie) {
        if (e instanceof JRPrintText) {
            sortie.add((JRPrintText) e);
        } else if (e instanceof JRPrintFrame) {
            ((JRPrintFrame) e).getElements().forEach(x -> elements(x, sortie));
        }
    }

    private static long nombre(String t) {
        String c = t == null ? "" : t.replaceAll("[^0-9-]", "");
        return c.isEmpty() ? -1 : Long.parseLong(c);
    }

    private static String texte(JRPrintText t) {
        return t.getFullText() == null ? "" : t.getFullText();
    }

    @Test
    public void lignesEtTotauxSurDesVentesTireesAuHasard() throws Exception {
        Random r = new Random(20261204L);
        for (int essai = 0; essai < 150; essai++) {
            int n = essai == 0 ? 0 : 1 + r.nextInt(essai < 10 ? 3 : 70);
            List<VenteDTO> ventes = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                ventes.add(vente(r, essai * 1000 + i));
            }
            Map<String, Object> parametres = new HashMap<>();
            parametres.put("P_H_INSTITUTION", "PHARMACIE TEST");
            parametres.put("P_H_CLT_INFOS", "VENTES TERMINEES DU 01/12/2026 AU 04/12/2026");
            parametres.put("P_PERIODE", n + " vente(s)");
            JasperPrint impression = JasperFillManager.fillReport(rapport, parametres,
                    new JRBeanCollectionDataSource(ventes));
            List<JRPrintText> textes = new ArrayList<>();
            impression.getPages().forEach(p -> p.getElements().forEach(e -> elements(e, textes)));
            Map<String, List<String>> parCle = new HashMap<>();
            for (JRPrintText t : textes) {
                if (t.getKey() != null) {
                    parCle.computeIfAbsent(t.getKey(), k -> new ArrayList<>()).add(texte(t));
                }
            }
            String cas = "essai " + essai + " (" + n + " ventes)";
            List<String> refs = parCle.getOrDefault("strREF", new ArrayList<>());
            assertEquals(n, refs.size(), cas + " : une ligne par vente");
            long montant = 0, differe = 0;
            for (int i = 0; i < n; i++) {
                VenteDTO v = ventes.get(i);
                String l = cas + ", ligne " + i;
                assertEquals(v.getStrREF(), refs.get(i), l + " : reference, dans l'ordre");
                assertEquals(v.getClientFullName() == null ? "" : v.getClientFullName(),
                        parCle.get("clientFullName").get(i), l + " : client");
                assertEquals("VO".equals(v.getStrTYPEVENTE()) ? "ASSURANCE" : "COMPTANT",
                        parCle.get("strTYPEVENTE").get(i), l + " : type");
                assertEquals(v.getIntPRICE() == null ? -1 : v.getIntPRICE(), nombre(parCle.get("intPRICE").get(i)),
                        l + " : montant (vide si absent)");
                assertEquals(v.getIntPRICERESTE() == null ? -1 : v.getIntPRICERESTE(),
                        nombre(parCle.get("intPRICERESTE").get(i)), l + " : differe (vide si absent)");
                assertEquals(v.getDtUPDATED() + " " + v.getHeure(), parCle.get("dtUPDATED").get(i),
                        l + " : date et heure");
                assertEquals(v.getUserVendeurName(), parCle.get("userVendeurName").get(i), l + " : vendeur");
                assertEquals(v.getUserCaissierName(), parCle.get("userCaissierName").get(i), l + " : caissier");
                assertEquals(v.getPosteSaisie() == null ? "" : v.getPosteSaisie(), parCle.get("posteSaisie").get(i),
                        l + " : poste");
                montant += v.getIntPRICE() == null ? 0 : v.getIntPRICE();
                differe += v.getIntPRICERESTE() == null ? 0 : v.getIntPRICERESTE();
            }
            assertEquals(1, parCle.getOrDefault("totalMontant", new ArrayList<>()).size(), cas + " : un seul total");
            long totalMontant = nombre(parCle.get("totalMontant").get(0));
            long totalDiffere = nombre(parCle.get("totalDiffere").get(0));
            if (n == 0) {
                assertTrue(totalMontant <= 0 && totalDiffere <= 0, cas + " : liste vide, totaux nuls ou vides");
            } else {
                assertEquals(montant, totalMontant, cas + " : total montant = somme des lignes");
                assertEquals(differe, totalDiffere, cas + " : total differe = somme des lignes");
            }
            assertTrue(totalMontant >= -1 && totalDiffere >= -1, cas + " : jamais de total negatif");
            boolean compte = textes.stream().anyMatch(t -> texte(t).equals("TOTAL (" + n + " vente(s))"));
            assertTrue(compte, cas + " : nombre de ventes au total");
        }
    }
}
