package rest.service.impl;

import commonTasks.dto.BalanceDTO;
import commonTasks.dto.SummaryDTO;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONObject;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import rest.service.dto.BalanceEditionLigneDTO;
import util.Constant;

/**
 * Demande du 10/12 : dans la balance vente caisse, « Credit » et « Ventes a credit » ne montrent que la part prise en
 * charge par les organismes ; la part du client a sa propre ligne ; « Total caisse » = especes + mobile money + carte
 * bancaire + cheques. Verifie par les regles sur des milliers de cas tires au hasard (graine fixe) : chaque montant est
 * compte une seule fois, la vue et le PDF portent les memes valeurs.
 */
public class BalanceCreditCaisseCoherenceTest {

    private static final long GRAINE = 20261210L;
    private static final int CAS = 5000;

    private static BalanceDTO ligne(String type, long ventes, long net, long tp) {
        BalanceDTO b = new BalanceDTO();
        b.setTypeVente(type);
        b.setNbreVente(ventes);
        b.setMontantNet(net);
        b.setMontantTp(tp);
        return b;
    }

    /** Un montant : souvent zero, parfois rond, parfois quelconque. */
    private static long montant(Random r, long max) {
        int t = r.nextInt(10);
        if (t == 0) {
            return 0;
        }
        if (t < 3) {
            return (r.nextInt((int) Math.max(1, max / 1000)) + 1) * 1000L;
        }
        return (long) (r.nextDouble() * max);
    }

    @Test
    public void creditEgalPartTiersPayantEtChaqueMontantCompteUneFois() {
        Random r = new Random(GRAINE);
        int avecPartClient = 0;
        int toutTp = 0;
        int sansCredit = 0;
        for (int i = 0; i < CAS; i++) {
            long netComptant = montant(r, 2_000_000);
            long netCredit = montant(r, 3_000_000);
            // part des organismes : de 0 (tout au client) a 100 % du net, plafonds et taux varies
            int taux = new int[] { 0, 50, 70, 80, 90, 100, r.nextInt(101) }[r.nextInt(7)];
            long tp = Math.round(netCredit * taux / 100.0);
            List<BalanceDTO> balances = new ArrayList<>();
            balances.add(ligne(Constant.VENTE_COMPTANT, r.nextInt(200), netComptant, 0));
            boolean credit = netCredit > 0 || r.nextBoolean();
            if (credit) {
                balances.add(ligne(Constant.VENTE_ASSURANCE, 1 + r.nextInt(80), netCredit, tp));
            } else {
                netCredit = 0;
                tp = 0;
                sansCredit++;
            }
            SummaryDTO resume = new SummaryDTO();
            resume.setMontantNet(netComptant + netCredit);
            resume.setMontantTp(tp);
            JSONObject v = VentilationBalance.construire(balances, resume, null, null);

            long c = v.getJSONObject("credit").getLong("montant");
            long pc = v.getJSONObject("partClientCredit").getLong("montant");
            String cas = "cas " + i + " net credit " + netCredit + " tp " + tp;
            assertEquals(tp, c, cas + " : CREDIT = part des organismes");
            assertEquals(netCredit - tp, pc, cas + " : part client = net - part des organismes");
            assertTrue(c >= 0 && pc >= 0, cas + " : jamais negatif");
            assertTrue(c <= netCredit, cas + " : credit <= net des ventes a credit");
            // chaque montant une seule fois : comptant + credit TP + part client = chiffre d'affaires
            assertEquals(v.getLong("chiffreAffaires"), v.getJSONObject("comptant").getLong("montant") + c + pc, cas);
            assertEquals(c, v.getJSONObject("caisse").getJSONObject("ventesCredit").getLong("montant"),
                    cas + " : CAISSE « Ventes a credit » = CREDIT");
            assertEquals(v.getJSONObject("creditCa").getLong("montant"), c, cas + " : meme part TP partout");
            if (tp > 0 && tp < netCredit) {
                avecPartClient++;
            }
            if (tp == netCredit && tp > 0) {
                toutTp++;
            }
        }
        // jeux varies : les trois familles sont bien presentes
        assertTrue(avecPartClient > 500 && toutTp > 200 && sansCredit > 50,
                avecPartClient + " / " + toutTp + " / " + sansCredit);
    }

    @Test
    public void partTiersPayantBorneeAuNet() {
        // donnees incoherentes en base : la part TP ne depasse jamais le net, ni ne devient negative
        assertEquals(1000, VentilationBalance.partTiersPayant(ligne(Constant.VENTE_ASSURANCE, 1, 1000, 1500)));
        assertEquals(0, VentilationBalance.partTiersPayant(ligne(Constant.VENTE_ASSURANCE, 1, 1000, -10)));
        assertEquals(0, VentilationBalance.partTiersPayant(ligne(Constant.VENTE_ASSURANCE, 1, -500, 300)));
        assertEquals(0, VentilationBalance.partTiersPayant(null));
    }

    @Test
    public void totalCaisseEgalQuatreModesEtIdentiqueAuPdf() {
        Random r = new Random(GRAINE + 1);
        for (int i = 0; i < CAS; i++) {
            SummaryDTO s = new SummaryDTO();
            long esp = montant(r, 900_000);
            long mob = montant(r, 400_000);
            long cb = montant(r, 200_000);
            long chq = montant(r, 150_000);
            s.setMontantEsp(esp);
            s.setMontantMobilePayment(mob);
            s.setMontantCB(cb);
            s.setMontantCheque(chq);
            // ni virements, ni fonds, ni entrees, ni sorties, ni reglements dans le total caisse
            s.setMontantVirement(montant(r, 300_000));
            s.setFondCaisse(montant(r, 100_000));
            s.setMontantEntre(montant(r, 50_000));
            s.setMontantSortie(montant(r, 50_000));
            s.setMontantRegleTp(montant(r, 500_000));
            s.setMontantRegDiff(montant(r, 200_000));
            s.setMontantNet(esp + mob + cb + chq + montant(r, 300_000));
            JSONObject v = VentilationBalance.construire(List.of(), s, null, null);
            JSONObject t = v.getJSONObject("totalCaisse");
            assertEquals(esp + mob + cb + chq, t.getLong("montant"), "cas " + i);
            assertEquals(t.getLong("especes") + t.getLong("mobile") + t.getLong("carte") + t.getLong("cheques"),
                    t.getLong("montant"), "cas " + i);
        }
    }

    @Test
    public void pdfPorteLesMemesMontantsQueLaVue() {
        Random r = new Random(GRAINE + 2);
        for (int i = 0; i < 300; i++) {
            long netComptant = montant(r, 500_000);
            long netCredit = 1 + montant(r, 800_000);
            long tp = Math.round(netCredit * (r.nextInt(101) / 100.0));
            SummaryDTO s = new SummaryDTO();
            s.setMontantNet(netComptant + netCredit);
            s.setMontantTp(tp);
            s.setMontantEsp(montant(r, 400_000));
            s.setMontantMobilePayment(montant(r, 300_000));
            s.setMontantCB(montant(r, 100_000));
            s.setMontantCheque(montant(r, 100_000));
            JSONObject v = VentilationBalance.construire(List.of(ligne(Constant.VENTE_COMPTANT, 3, netComptant, 0),
                    ligne(Constant.VENTE_ASSURANCE, 2, netCredit, tp)), s, null, null);
            List<BalanceEditionLigneDTO> lignes = EditionBalance.lignes(new JSONObject().put("ventilation", v));
            assertEquals(EditionBalance.n(tp), valeur(lignes, "CRÉDIT", 3), "cas " + i);
            assertEquals(EditionBalance.n(netCredit - tp), valeur(lignes, EditionBalance.LIBELLE_PART_CLIENT, 3),
                    "cas " + i);
            assertEquals(EditionBalance.n(tp), valeur(lignes, "Ventes à crédit", 2), "cas " + i);
            BalanceEditionLigneDTO total = trouver(lignes, EditionBalance.LIBELLE_TOTAL_CAISSE);
            assertTrue(total.isTotal(), "TOTAL CAISSE en gras");
            assertEquals(EditionBalance.n(v.getJSONObject("totalCaisse").getLong("montant")), total.getC1(),
                    "cas " + i);
        }
    }

    private static BalanceEditionLigneDTO trouver(List<BalanceEditionLigneDTO> lignes, String libelle) {
        return lignes.stream().filter(l -> libelle.trim().equals(l.getLibelle().trim())).findFirst()
                .orElseThrow(() -> new AssertionError("ligne absente du PDF : " + libelle));
    }

    private static String valeur(List<BalanceEditionLigneDTO> lignes, String libelle, int colonne) {
        BalanceEditionLigneDTO l = trouver(lignes, libelle);
        return colonne == 1 ? l.getC1() : (colonne == 2 ? l.getC2() : l.getC3());
    }
}
