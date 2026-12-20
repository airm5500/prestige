package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import commonTasks.dto.BalanceDTO;
import rest.service.dto.BalanceParamsDTO;
import commonTasks.dto.GenericDTO;
import commonTasks.dto.SummaryDTO;
import rest.service.MagasinService;

/**
 * Balance Depot, choix « Tous les depots » (retour du 20/12) : le resume global doit etre le cumul des resumes de
 * chaque depot, case par case. Avant correction, treize cases visibles du « Resume global detaille » restaient a 0 (montant
 * differe, differe regle, HT, TVA, remise, panier moyen, ratios, reglements TP, virement, fonds de caisse, entrees,
 * sorties).
 *
 * <p>
 * Regles verifiees sur 2 000 tirages (graine fixe), de 0 a 4 depots, montants varies, depot sans vente compris : chaque
 * montant cumule = somme des depots ; panier moyen = TTC cumule / ventes cumulees (0 sans vente) ; ratios recalcules
 * sur les cumuls, arrondis a deux decimales, 0 quand le diviseur est nul ; les lignes de la grille cumulees gardent
 * leur somme.
 */
public class BalanceTousDepotsCoherenceTest {

    /** Cases sommables du resume, telles que la vue les publie dans metaData. */
    private static final String[] SOMMES = { "montantTTC", "montantNet", "montantRemise", "montantEsp", "montantCheque",
            "montantVirement", "montantCB", "montantTp", "montantDiff", "nbreVente", "fondCaisse", "montantRegDiff",
            "montantMobilePayment", "montantRegleTp", "montantEntre", "montantAchat", "montantSortie", "marge",
            "montantTva", "montantHT", "montantPointsFidelite", "montantTicketMonnaieUtilise",
            "montantTicketMonnaieConserve", "montantTicketMonnaieRembourse", "montantEspMouvements", "totalEspeces",
            "montantEspHorsCa" };

    private static SummaryDTO resume(Random r) {
        SummaryDTO s = new SummaryDTO();
        boolean vide = r.nextInt(6) == 0;
        long ttc = vide ? 0 : 1000 + r.nextInt(900_000);
        long tva = vide ? 0 : r.nextInt((int) (ttc / 5) + 1);
        long remise = vide ? 0 : r.nextInt(5_000);
        s.setMontantTTC(ttc);
        s.setMontantTva(tva);
        s.setMontantHT(ttc - tva);
        s.setMontantRemise(remise);
        s.setMontantNet(ttc - remise);
        s.setNbreVente(vide ? 0 : 1 + r.nextInt(60));
        s.setMarge(vide ? 0 : r.nextInt(200_000));
        s.setMontantAchat(r.nextInt(3) == 0 ? 0 : r.nextInt(700_000));
        s.setMontantEsp(vide ? 0 : r.nextInt(300_000));
        s.setMontantCheque(r.nextInt(4) == 0 ? r.nextInt(50_000) : 0);
        s.setMontantVirement(r.nextInt(4) == 0 ? r.nextInt(50_000) : 0);
        s.setMontantCB(r.nextInt(4) == 0 ? r.nextInt(50_000) : 0);
        s.setMontantTp(vide ? 0 : r.nextInt(200_000));
        s.setMontantDiff(vide ? 0 : r.nextInt(80_000));
        s.setFondCaisse(r.nextInt(2) == 0 ? 0 : 5_000 * (1 + r.nextInt(10)));
        s.setMontantRegDiff(r.nextInt(30_000));
        s.setMontantMobilePayment(r.nextInt(90_000));
        s.setMontantRegleTp(r.nextInt(3) == 0 ? r.nextInt(400_000) : 0);
        s.setMontantEntre(r.nextInt(20_000));
        s.setMontantSortie(r.nextInt(20_000));
        s.setMontantPointsFidelite(r.nextInt(3_000));
        s.setMontantTicketMonnaieUtilise(r.nextInt(2_000));
        s.setMontantTicketMonnaieConserve(r.nextInt(2_000));
        s.setMontantTicketMonnaieRembourse(r.nextInt(2_000));
        s.setMontantEspMouvements(r.nextInt(40_000) - 20_000);
        s.setMontantEspHorsCa(r.nextInt(10_000));
        s.setTotalEspeces(s.getMontantEsp() + s.getMontantEspHorsCa() + s.getMontantEspMouvements());
        s.setPanierMoyen(s.getNbreVente() > 0 ? ttc / s.getNbreVente() : 0);
        return s;
    }

    private static BalanceDTO ligne(String id, String type, Random r) {
        BalanceDTO b = new BalanceDTO();
        b.setBalanceId(id);
        b.setTypeVente(type);
        b.setMontantTTC(r.nextInt(400_000));
        b.setMontantNet(r.nextInt(400_000));
        b.setMarge(r.nextInt(100_000));
        b.setNbreVente(r.nextInt(30));
        b.setMontantPaye(r.nextInt(300_000));
        b.setMontantEsp(r.nextInt(300_000));
        b.setMontantTp(r.nextInt(100_000));
        return b;
    }

    /** Service dont la balance d'un depot est donnee par le tirage, et la liste des depots par un faux service. */
    private static BalanceServiceImpl service(Map<String, GenericDTO> parDepot) throws Exception {
        BalanceServiceImpl s = new BalanceServiceImpl() {
            @Override
            public GenericDTO getBalanceVenteCaisseData(BalanceParamsDTO p) {
                return parDepot.get(p.getEmplacementId());
            }
        };
        JSONArray depots = new JSONArray();
        for (String id : parDepot.keySet()) {
            depots.put(new JSONObject().put("lgEMPLACEMENTID", id).put("strNAME", "DEPOT " + id));
        }
        MagasinService magasins = (MagasinService) Proxy.newProxyInstance(MagasinService.class.getClassLoader(),
                new Class<?>[] { MagasinService.class }, (o, m, a) -> {
                    if ("findAllDepots".equals(m.getName())) {
                        return new JSONObject().put("data", depots);
                    }
                    throw new UnsupportedOperationException(m.getName());
                });
        Field f = BalanceServiceImpl.class.getDeclaredField("magasinService");
        f.setAccessible(true);
        f.set(s, magasins);
        return s;
    }

    private static double ratio(long a, long b) {
        return b > 0 ? BigDecimal.valueOf(Double.valueOf(a) / b).setScale(2, RoundingMode.HALF_UP).doubleValue() : 0.0;
    }

    @Test
    public void leResumeTousDepotsCumuleChaqueCaseDesDepots() throws Exception {
        Random r = new Random(20122026L);
        int ecarts = 0;
        String premier = null;
        for (int tirage = 0; tirage < 2000; tirage++) {
            int n = r.nextInt(5);
            Map<String, GenericDTO> parDepot = new HashMap<>();
            Map<String, Long> attendu = new HashMap<>();
            Map<String, long[]> lignes = new HashMap<>();
            for (int d = 0; d < n; d++) {
                GenericDTO g = new GenericDTO();
                SummaryDTO s = resume(r);
                g.setSummary(s);
                List<BalanceDTO> bl = new ArrayList<>();
                for (String[] t : new String[][] { { "1", "VNO" }, { "2", "VO" } }) {
                    if (r.nextBoolean()) {
                        BalanceDTO b = ligne(t[0], t[1], r);
                        bl.add(b);
                        long[] c = lignes.computeIfAbsent(t[0], k -> new long[7]);
                        c[0] += b.getMontantTTC();
                        c[1] += b.getMontantNet();
                        c[2] += b.getMarge();
                        c[3] += b.getNbreVente();
                        c[4] += b.getMontantPaye();
                        c[5] += b.getMontantEsp();
                        c[6] += b.getMontantTp();
                    }
                }
                g.setBalances(bl);
                parDepot.put("E2E-D" + d, g);
                JSONObject vue = new JSONObject(s);
                for (String c : SOMMES) {
                    attendu.merge(c, vue.optLong(c), Long::sum);
                }
            }
            JSONObject tous = service(parDepot).getBalanceForAllDepots(
                    BalanceParamsDTO.builder().dtStart("2026-12-01").dtEnd("2026-12-20").emplacementId("ALL").build());
            JSONObject meta = tous.getJSONObject("metaData");
            List<String> faux = new ArrayList<>();
            for (String c : SOMMES) {
                long a = attendu.getOrDefault(c, 0L);
                if (meta.optLong(c) != a) {
                    faux.add(c + " " + meta.optLong(c) + " au lieu de " + a);
                }
            }
            long ttc = attendu.getOrDefault("montantTTC", 0L);
            long nb = attendu.getOrDefault("nbreVente", 0L);
            long achat = attendu.getOrDefault("montantAchat", 0L);
            if (meta.optLong("panierMoyen") != (nb > 0 ? ttc / nb : 0)) {
                faux.add("panierMoyen " + meta.optLong("panierMoyen"));
            }
            if (meta.optDouble("ratioVA") != ratio(ttc, achat)) {
                faux.add("ratioVA " + meta.optDouble("ratioVA") + " au lieu de " + ratio(ttc, achat));
            }
            if (meta.optDouble("rationAV") != ratio(achat, ttc)) {
                faux.add("rationAV " + meta.optDouble("rationAV") + " au lieu de " + ratio(achat, ttc));
            }
            /* lignes de la grille : cumul par type de vente, inchange */
            JSONArray data = tous.getJSONArray("data");
            for (int i = 0; i < data.length(); i++) {
                JSONObject l = data.getJSONObject(i);
                long[] c = lignes.get(l.getString("balanceId"));
                if (c == null || l.getLong("montantTTC") != c[0] || l.getLong("montantNet") != c[1]
                        || l.getLong("marge") != c[2] || l.getLong("nbreVente") != c[3]
                        || l.getLong("montantPaye") != c[4] || l.getLong("montantEsp") != c[5]
                        || l.getLong("montantTp") != c[6]) {
                    faux.add("ligne " + l.getString("balanceId"));
                }
            }
            if (data.length() != lignes.size()) {
                faux.add("nombre de lignes " + data.length() + " au lieu de " + lignes.size());
            }
            if (!faux.isEmpty()) {
                ecarts++;
                if (premier == null) {
                    premier = "tirage " + tirage + " (" + n + " depots) : " + faux;
                }
            }
        }
        assertEquals(0, ecarts, "tirages en ecart sur 2000 ; premier : " + premier);
    }

    /** Cas cite par Codex : un depot a 2 710 de differe, l'autre a 2 200 ; « Tous les depots » doit montrer 4 910. */
    @Test
    public void differeDeDeuxDepotsCumule() throws Exception {
        Map<String, GenericDTO> parDepot = new HashMap<>();
        long[] diff = { 2710, 2200 };
        long[] regle = { 500, 0 };
        for (int d = 0; d < 2; d++) {
            GenericDTO g = new GenericDTO();
            SummaryDTO s = new SummaryDTO();
            s.setMontantDiff(diff[d]);
            s.setMontantRegDiff(regle[d]);
            g.setSummary(s);
            parDepot.put("E2E-D" + d, g);
        }
        JSONObject meta = service(parDepot).getBalanceForAllDepots(
                BalanceParamsDTO.builder().dtStart("2026-12-20").dtEnd("2026-12-20").emplacementId("ALL").build())
                .getJSONObject("metaData");
        assertEquals(4910L, meta.optLong("montantDiff"));
        assertEquals(500L, meta.optLong("montantRegDiff"));
    }
}
