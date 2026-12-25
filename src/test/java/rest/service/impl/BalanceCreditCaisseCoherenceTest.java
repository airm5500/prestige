package rest.service.impl;

import commonTasks.dto.BalanceDTO;
import commonTasks.dto.SummaryDTO;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONObject;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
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
        int contrepasses = 0;
        for (int i = 0; i < CAS; i++) {
            long netComptant = montant(r, 2_000_000);
            long netCredit = montant(r, 3_000_000);
            // part des organismes : de 0 (tout au client) a 100 % du net, plafonds et taux varies
            int taux = new int[] { 0, 50, 70, 80, 90, 100, r.nextInt(101) }[r.nextInt(7)];
            long tp = Math.round(netCredit * taux / 100.0);
            // jour d'annulations seules : le net et la part des organismes sont contrepasses
            boolean annulations = r.nextInt(7) == 0;
            if (annulations) {
                netCredit = -netCredit;
                tp = -tp;
            }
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
            // meme signe que le net (vente ou contrepassation), jamais au-dela du net en valeur absolue
            assertTrue(Long.signum(c) == 0 || Long.signum(c) == Long.signum(netCredit), cas + " : signe du credit");
            assertTrue(Long.signum(pc) == 0 || Long.signum(pc) == Long.signum(netCredit), cas + " : signe part client");
            assertTrue(Math.abs(c) <= Math.abs(netCredit), cas + " : |credit| <= |net des ventes a credit|");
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
            if (netCredit < 0 && tp < 0 && tp > netCredit) {
                contrepasses++;
            }
        }
        // jeux varies : les trois familles sont bien presentes
        assertTrue(avecPartClient > 500 && toutTp > 200 && sansCredit > 50 && contrepasses > 100,
                avecPartClient + " / " + toutTp + " / " + sansCredit + " / " + contrepasses);
    }

    /**
     * Retour Codex du 10/12 (point 1) : une annulation contrepasse le net ET la part des organismes. Une VO de 10 000
     * (7 000 organisme) close a J et annulee a J+1 : sur J+1 seul, -7 000 organisme, -3 000 client, -10 000 de CA ; sur
     * J et J+1, tout s'annule.
     */
    @Test
    public void annulationContrepasseLaPartDesOrganismes() {
        SummaryDTO s = new SummaryDTO();
        s.setMontantNet(-10000);
        s.setMontantTp(-7000);
        JSONObject jPlus1 = VentilationBalance.construire(List.of(ligne(Constant.VENTE_ASSURANCE, 0, -10000, -7000)), s,
                null, null);
        assertEquals(-7000, jPlus1.getJSONObject("credit").getLong("montant"));
        assertEquals(-3000, jPlus1.getJSONObject("partClientCredit").getLong("montant"));
        assertEquals(-7000, jPlus1.getJSONObject("caisse").getJSONObject("ventesCredit").getLong("montant"));
        assertEquals(jPlus1.getJSONObject("creditCa").getLong("montant"),
                jPlus1.getJSONObject("credit").getLong("montant"));
        // J et J+1 ensemble : la vente et son annulation s'annulent
        SummaryDTO deux = new SummaryDTO();
        deux.setMontantNet(0);
        deux.setMontantTp(0);
        JSONObject jEtJPlus1 = VentilationBalance.construire(List.of(ligne(Constant.VENTE_ASSURANCE, 1, 0, 0)), deux,
                null, null);
        assertEquals(0, jEtJPlus1.getJSONObject("credit").getLong("montant"));
        assertEquals(0, jEtJPlus1.getJSONObject("partClientCredit").getLong("montant"));
        // jour mixte : 3 ventes (30 000, dont 21 000 organismes) et l'annulation de la veille (-10 000 / -7 000)
        SummaryDTO mixte = new SummaryDTO();
        mixte.setMontantNet(20000);
        mixte.setMontantTp(14000);
        JSONObject jm = VentilationBalance.construire(List.of(ligne(Constant.VENTE_ASSURANCE, 3, 20000, 14000)), mixte,
                null, null);
        assertEquals(14000, jm.getJSONObject("credit").getLong("montant"));
        assertEquals(6000, jm.getJSONObject("partClientCredit").getLong("montant"));
    }

    @Test
    public void partTiersPayantSigneeCommeLeMouvement() {
        // la part des organismes est celle des mouvements, signee (annulations comprises), sans bornage qui
        // deplacerait un montant vers la part client : CREDIT reste egal a « Part tiers payant »
        assertEquals(1500, VentilationBalance.partTiersPayant(ligne(Constant.VENTE_ASSURANCE, 1, 1000, 1500)));
        assertEquals(-7000, VentilationBalance.partTiersPayant(ligne(Constant.VENTE_ASSURANCE, 0, -10000, -7000)));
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
            BalanceDTO vo = ligne(Constant.VENTE_ASSURANCE, 2, netCredit, tp);
            // differe laisse par les clients : une partie (parfois nulle, parfois toute) de la part client
            long differe = r.nextInt(3) == 0 ? 0
                    : (r.nextInt(4) == 0 ? netCredit - tp : (long) (r.nextDouble() * (netCredit - tp)));
            vo.setMontantDiff(differe);
            // retour du 20/12 : reste du des ventes au comptant (parfois nul, parfois tout le net comptant)
            long differeComptant = r.nextInt(3) == 0 ? 0
                    : (r.nextInt(4) == 0 ? netComptant : (long) (r.nextDouble() * netComptant));
            BalanceDTO vno = ligne(Constant.VENTE_COMPTANT, 3, netComptant, 0);
            vno.setMontantDiff(differeComptant);
            JSONObject v = VentilationBalance.construire(List.of(vno, vo), s, null, null);
            // retour du 20/12 : le resume lit le total de la colonne « Differe » (somme des lignes, comme le serveur)
            long totalColonne = vno.getMontantDiff() + vo.getMontantDiff();
            List<BalanceEditionLigneDTO> lignes = EditionBalance.lignes(new JSONObject().put("ventilation", v)
                    .put("metaData", new JSONObject().put("montantDiff", totalColonne)));
            assertEquals(EditionBalance.n(tp), valeur(lignes, "CRÉDIT", 3), "cas " + i);
            assertEquals(EditionBalance.n(netCredit - tp), valeur(lignes, EditionBalance.LIBELLE_PART_CLIENT, 3),
                    "cas " + i);
            assertEquals(EditionBalance.n(tp), valeur(lignes, "Ventes à crédit", 2), "cas " + i);
            BalanceEditionLigneDTO total = trouver(lignes, EditionBalance.LIBELLE_TOTAL_CAISSE);
            assertTrue(total.isTotal(), "TOTAL CAISSE en gras");
            assertEquals(EditionBalance.n(v.getJSONObject("totalCaisse").getLong("montant")), total.getC1(),
                    "cas " + i);
            assertFalse(v.has("differeClients"), "aucun second calcul du differe, cas " + i);
            assertEquals(differe + differeComptant, totalColonne, "cas " + i);
            assertTrue(differe <= v.getJSONObject("partClientCredit").getLong("montant"), "differe <= part client");
            assertTrue(differeComptant <= netComptant, "differe comptant <= net comptant");
            // Demande du 11/12 : le differe clients en face du TOTAL CAISSE, sur la meme ligne
            assertEquals(EditionBalance.LIBELLE_DIFFERE_CLIENT, total.getC3(), "cas " + i);
            assertEquals("Différé clients", total.getC3(), "retour du 20/12 : libellé sans « (ventes à crédit) »");
            assertEquals(EditionBalance.n(totalColonne), total.getC4(), "cas " + i);
            assertEquals(1,
                    lignes.stream().filter(x -> EditionBalance.LIBELLE_DIFFERE_CLIENT.equals(x.getLibelle())).count()
                            + lignes.stream().filter(x -> EditionBalance.LIBELLE_DIFFERE_CLIENT.equals(x.getC3()))
                                    .count(),
                    "differe affiche une seule fois, cas " + i);
        }
    }

    /**
     * Retour du 15/12 (plaque, journee du 12/12) : le tableau du haut du PDF affichait 56 225 sur la ligne CREDIT alors
     * que l'indicateur CREDIT disait 50 177. La ligne CREDIT ne porte que la part des organismes ; la part du client
     * (avec ses especes et son mobile money) a sa propre ligne, et le total ne change pas.
     */
    @Test
    public void tableauDuHautCreditEgalPartDesOrganismes() {
        JSONObject vno = new JSONObject().put("typeVente", "VNO").put("nbreVente", 137).put("montantTTC", 732130)
                .put("montantRemise", 0).put("montantNet", 732130).put("montantEsp", 622040)
                .put("montantMobilePayment", 110090).put("montantTp", 0);
        JSONObject vo = new JSONObject().put("typeVente", "VO").put("nbreVente", 5).put("montantTTC", 56725)
                .put("montantRemise", 500).put("montantNet", 56225).put("montantEsp", 3045)
                .put("montantMobilePayment", 3005).put("montantTp", 50177);
        JSONObject resume = new JSONObject().put("nbreVente", 142).put("montantTTC", 788855).put("montantRemise", 500)
                .put("montantNet", 788355).put("montantEsp", 625085).put("montantMobilePayment", 113095);
        List<BalanceEditionLigneDTO> haut = EditionBalance
                .lignes(new JSONObject().put("data", new org.json.JSONArray().put(vno).put(vo)).put("metaData", resume))
                .stream().filter(l -> EditionBalance.S_BALANCE.equals(l.getSection()))
                .collect(java.util.stream.Collectors.toList());
        BalanceEditionLigneDTO credit = trouver(haut, "CRÉDIT");
        assertEquals("5", credit.getC1(), "nombre de ventes a credit");
        assertEquals(EditionBalance.n(50177), credit.getC2(), "brut de la ligne CREDIT");
        assertEquals(EditionBalance.n(0), credit.getC3(), "remise de la ligne CREDIT");
        assertEquals(EditionBalance.n(50177), credit.getC4(), "net de la ligne CREDIT = part des organismes");
        assertEquals(EditionBalance.n(0), credit.getC5(), "aucune espece sur la part des organismes");
        assertEquals(EditionBalance.n(0), credit.getC6(), "aucun mobile money sur la part des organismes");
        BalanceEditionLigneDTO client = trouver(haut, EditionBalance.LIBELLE_PART_CLIENT);
        assertEquals("", client.getC1(), "pas de nombre de ventes sur la part client");
        assertEquals(EditionBalance.n(6548), client.getC2());
        assertEquals(EditionBalance.n(500), client.getC3());
        assertEquals(EditionBalance.n(6048), client.getC4());
        assertEquals(EditionBalance.n(3045), client.getC5());
        assertEquals(EditionBalance.n(3005), client.getC6());
        BalanceEditionLigneDTO total = trouver(haut, "TOTAL");
        assertEquals(EditionBalance.n(788355), total.getC4(), "le total reste le chiffre d'affaires");
        assertEquals(EditionBalance.n(732130 + 50177 + 6048), total.getC4(), "comptant + credit + part client = total");
        assertEquals(4, haut.size(), "COMPTANT, CREDIT, part client, TOTAL");
        // sans part client (tout est pris en charge) : pas de ligne en plus
        vo.put("montantTTC", 50177).put("montantRemise", 0).put("montantNet", 50177).put("montantEsp", 0)
                .put("montantMobilePayment", 0);
        long sansClient = EditionBalance
                .lignes(new JSONObject().put("data", new org.json.JSONArray().put(vno).put(vo)).put("metaData", resume))
                .stream().filter(l -> EditionBalance.S_BALANCE.equals(l.getSection())).count();
        assertEquals(3, sansClient, "pas de ligne part client quand elle est nulle");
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
