package rest.service.impl;

import commonTasks.dto.BalanceDTO;
import commonTasks.dto.SummaryDTO;
import java.math.BigDecimal;
import java.util.List;
import org.json.JSONObject;
import rest.service.dto.BalanceEditionLigneDTO;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import rest.service.dto.BalanceVenteItemDTO;
import rest.service.dto.ModeReglementMontantDTO;
import util.Constant;
import util.DateConverter;

/**
 * La ventilation de la balance (retour du 09/09, point 4), verifiee a la main sur des montants choisis.
 */
public class VentilationBalanceTest {

    /**
     * Retour du 15/12 : des parts arrondies une a une donnaient 101 % (ou 100,1 %) au total, « pas presentable ». Quand
     * toutes les parts sont positives, la derniere est le complement a 100.
     */
    @Test
    public void lesPartsFontCent() {
        org.junit.jupiter.api.Assertions.assertArrayEquals(new long[] { 51, 49 },
                BalanceServiceImpl.pourcentages(101, 99), "51 + 50 avant la correction");
        org.junit.jupiter.api.Assertions.assertArrayEquals(new long[] { 67, 33 },
                BalanceServiceImpl.pourcentages(2, 1));
        org.junit.jupiter.api.Assertions.assertArrayEquals(new long[] { 0, 0 }, BalanceServiceImpl.pourcentages(0, 0),
                "chiffre d'affaires nul : pas de division par zero");
        org.junit.jupiter.api.Assertions.assertArrayEquals(new long[] { 100, 0 },
                BalanceServiceImpl.pourcentages(500, 0));
        // journee d'annulations : parts signees, laissees telles quelles
        org.junit.jupiter.api.Assertions.assertArrayEquals(new long[] { 150, -50 },
                BalanceServiceImpl.pourcentages(300, -100));

        SummaryDTO resume = new SummaryDTO();
        resume.setMontantNet(2000);
        BalanceDTO vo = ligne(Constant.VENTE_ASSURANCE, 1333, 1333);
        vo.setMontantTp(667);
        JSONObject v = VentilationBalance.construire(List.of(ligne(Constant.VENTE_COMPTANT, 667, 667), vo), resume,
                null, null);
        long ventes = Math.round(10 * (v.getJSONObject("comptant").getDouble("partVentes")
                + v.getJSONObject("credit").getDouble("partVentes")));
        long montants = Math.round(10 * (v.getJSONObject("comptant").getDouble("partMontant")
                + v.getJSONObject("credit").getDouble("partMontant")
                + v.getJSONObject("partClientCredit").getDouble("partMontant")));
        assertEquals(1000, ventes, "parts des ventes : 33,4 + 66,7 = 100,1 avant la correction");
        assertEquals(1000, montants, "parts du chiffre d'affaires : 33,4 + 33,4 + 33,3 = 100,1 avant la correction");
        // relecture du 15/12 : sans vente au comptant, le reliquat ne doit pas donner une part negative
        resume.setMontantNet(10000);
        BalanceDTO tout = ligne(Constant.VENTE_ASSURANCE, 4, 10000);
        tout.setMontantTp(5005);
        JSONObject w = VentilationBalance.construire(List.of(ligne(Constant.VENTE_COMPTANT, 0, 0), tout), resume, null,
                null);
        double c = w.getJSONObject("comptant").getDouble("partMontant");
        double o = w.getJSONObject("credit").getDouble("partMontant");
        double k = w.getJSONObject("partClientCredit").getDouble("partMontant");
        assertEquals(0.0, c, 0.001, "aucune vente au comptant : 0 %, jamais -0,1 %");
        assertEquals(1000, Math.round(10 * (c + o + k)), "50,1 + 50,0 = 100,1 avant la correction");
        assertTrue(o >= 0 && k >= 0, o + " / " + k);
    }

    private static BalanceDTO ligne(String type, long ventes, long net) {
        BalanceDTO b = new BalanceDTO();
        b.setTypeVente(type);
        b.setNbreVente(ventes);
        b.setMontantNet(net);
        return b;
    }

    private static BalanceVenteItemDTO mouvement(String type, long nombre, long montant) {
        return BalanceVenteItemDTO.builder().typeMvtCaisse(type).nombre(nombre).montantTTC(BigDecimal.valueOf(montant))
                .build();
    }

    private JSONObject exemple() {
        SummaryDTO resume = new SummaryDTO();
        resume.setMontantNet(100000);
        resume.setMontantTp(20000);
        resume.setMontantEsp(60000);
        resume.setMontantMobilePayment(20000);
        resume.setMontantCB(5000);
        resume.setMontantCheque(1500);
        resume.setMontantVirement(7000);
        // ventes a credit : 25 000 net, dont 20 000 pris en charge par les organismes et 5 000 par le client
        BalanceDTO vo = ligne(Constant.VENTE_ASSURANCE, 10, 25000);
        vo.setMontantTp(20000);
        // part client 5 000 : 3 500 payes au comptoir, 1 500 laisses en differe
        vo.setMontantDiff(1500);
        // retour du 20/12 : une vente au comptant laissee en differe (reste du 1 210) compte aussi dans le differe
        // clients
        BalanceDTO vno = ligne(Constant.VENTE_COMPTANT, 30, 75000);
        vno.setMontantDiff(1210);
        List<BalanceDTO> balances = List.of(vno, vo);
        List<ModeReglementMontantDTO> modes = List.of(new ModeReglementMontantDTO("1", "Espèces", false, 60000),
                new ModeReglementMontantDTO("7", "ORANGE", true, 12000),
                new ModeReglementMontantDTO("10", "WAVE", true, 8000),
                new ModeReglementMontantDTO("3", "Carte bancaire", false, 5000));
        List<BalanceVenteItemDTO> mouvements = List.of(mouvement(DateConverter.MVT_ENTREE_CAISSE, 2, 3000),
                mouvement(DateConverter.MVT_SORTIE_CAISSE, 3, 1000), mouvement(DateConverter.MVT_REGLE_TP, 4, 15000),
                mouvement(DateConverter.MVT_FOND_CAISSE, 1, 50000));
        return VentilationBalance.construire(balances, resume, modes, mouvements);
    }

    @Test
    public void partsClientsEtVentes() {
        JSONObject v = exemple();
        assertEquals(40, v.getLong("totalVentes"));
        assertEquals(100000, v.getLong("chiffreAffaires"));
        assertEquals(75.0, v.getJSONObject("comptant").getDouble("partVentes"), 0.001);
        assertEquals(25.0, v.getJSONObject("credit").getDouble("partVentes"), 0.001);
        assertEquals(75.0, v.getJSONObject("comptant").getDouble("partMontant"), 0.001);
        // demande du 10/12 : CREDIT = part des organismes seule, la part du client a sa ligne
        assertEquals(20000, v.getJSONObject("credit").getLong("montant"));
        assertEquals(20.0, v.getJSONObject("credit").getDouble("partMontant"), 0.001);
        assertEquals(5000, v.getJSONObject("partClientCredit").getLong("montant"));
        assertEquals(5.0, v.getJSONObject("partClientCredit").getDouble("partMontant"), 0.001);
    }

    @Test
    public void differeClientsLuDansLeTotalDeLaColonneDiffere() {
        // retour du 20/12 : un seul calcul, celui de la colonne « Differe » de la balance (metaData.montantDiff)
        assertFalse(exemple().has("differeClients"), "aucun second calcul du differe dans la ventilation");
        assertFalse(exemple().has("differeClientCredit"), "aucun second calcul du differe dans la ventilation");
        // reste du des ventes au comptant (1 210, cas du 20/12) + reste du des ventes a credit (1 500)
        BalanceEditionLigneDTO total = totalCaisse(new JSONObject().put("ventilation", exemple()).put("metaData",
                new JSONObject().put("montantDiff", 2710)));
        assertEquals("Différé clients", total.getC3());
        assertEquals(EditionBalance.n(2710), total.getC4());
        // une vente au comptant seule laissee entierement en differe
        assertEquals(EditionBalance.n(1210), totalCaisse(new JSONObject().put("ventilation", exemple()).put("metaData",
                new JSONObject().put("montantDiff", 1210))).getC4());
        // aucun differe : 0 affiche
        assertEquals(EditionBalance.n(0), totalCaisse(
                new JSONObject().put("ventilation", exemple()).put("metaData", new JSONObject().put("montantDiff", 0)))
                        .getC4());
    }

    private static BalanceEditionLigneDTO totalCaisse(JSONObject vue) {
        return EditionBalance.lignes(vue).stream()
                .filter(l -> EditionBalance.LIBELLE_TOTAL_CAISSE.equals(l.getLibelle())).findFirst().orElseThrow();
    }

    @Test
    public void totalCaisseSansFondsNiMouvementsNiVirements() {
        JSONObject t = exemple().getJSONObject("totalCaisse");
        assertEquals(60000 + 20000 + 5000 + 1500, t.getLong("montant"));
        assertEquals(1500, t.getLong("cheques"));
    }

    @Test
    public void modesEtMobile() {
        JSONObject v = exemple();
        // du plus encaisse au moins encaisse
        assertEquals("1", v.getJSONArray("modes").getJSONObject(0).getString("modeId"));
        assertEquals(60.0, v.getJSONObject("especes").getDouble("part"), 0.001);
        JSONObject mobile = v.getJSONObject("mobile");
        assertEquals(20000, mobile.getLong("montant"));
        assertEquals(20.0, mobile.getDouble("part"), 0.001);
        assertEquals(2, mobile.getJSONArray("operateurs").length());
        assertEquals("ORANGE", mobile.getJSONArray("operateurs").getJSONObject(0).getString("libelle"));
        assertEquals(12.0, mobile.getJSONArray("operateurs").getJSONObject(0).getDouble("part"), 0.001);
        assertEquals(20.0, v.getJSONObject("creditCa").getDouble("part"), 0.001);
    }

    @Test
    public void caisse() {
        JSONObject caisse = exemple().getJSONObject("caisse");
        assertEquals(5, caisse.getJSONObject("mouvements").getLong("nombre"));
        assertEquals(2000, caisse.getJSONObject("mouvements").getLong("montant"));
        assertEquals(4, caisse.getJSONObject("reglementsTp").getLong("nombre"));
        assertEquals(15000, caisse.getJSONObject("reglementsTp").getLong("montant"));
        assertEquals(10, caisse.getJSONObject("ventesCredit").getLong("nombre"));
        assertEquals(20000, caisse.getJSONObject("ventesCredit").getLong("montant"));
        assertEquals(50000, caisse.getJSONObject("fondCaisse").getLong("montant"));
    }

    @Test
    public void tvaDansLOrdreDesTaux() {
        commonTasks.dto.TvaDTO t18 = new commonTasks.dto.TvaDTO();
        t18.setTaux(18);
        t18.setMontantTtc(1000);
        commonTasks.dto.TvaDTO t0 = new commonTasks.dto.TvaDTO();
        t0.setTaux(0);
        t0.setMontantTtc(50000);
        commonTasks.dto.TvaDTO t9 = new commonTasks.dto.TvaDTO();
        t9.setTaux(9);
        t9.setMontantTtc(9000);
        org.json.JSONArray tva = VentilationBalance.tva(List.of(t18, t0, t9));
        // retour des tests du 09/09 : 0, 9 puis 18, quel que soit le montant
        assertEquals(0, tva.getJSONObject(0).getInt("taux"));
        assertEquals(9, tva.getJSONObject(1).getInt("taux"));
        assertEquals(18, tva.getJSONObject(2).getInt("taux"));
        assertEquals(83.3, tva.getJSONObject(0).getDouble("part"), 0.001);
    }

    @Test
    public void sansDonnees() {
        JSONObject v = VentilationBalance.construire(List.of(), null, null, null);
        assertEquals(0, v.getLong("totalVentes"));
        assertEquals(0.0, v.getJSONObject("comptant").getDouble("partVentes"), 0.001);
        assertTrue(v.getJSONArray("modes").isEmpty());
        assertEquals(0.0, VentilationBalance.pourcentage(5, 0), 0.001);
        assertEquals(33.3, VentilationBalance.pourcentage(1, 3), 0.001);
    }
}
