package rest.service.calculation;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.PrixReferenceType;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import rest.service.calculation.dto.CalculatedShare;
import rest.service.calculation.dto.CalculationInput;
import rest.service.calculation.dto.CalculationResult;
import rest.service.calculation.dto.NatureVente;
import rest.service.calculation.dto.PartLigneTp;
import rest.service.calculation.dto.SaleItemInput;
import rest.service.calculation.dto.TiersPayantInput;
import rest.service.calculation.dto.TiersPayantPrixInput;

/**
 * Demande du 22/12/2026 : montant demande et montant obtenu par chaque tiers-payant sur une ligne. Cas chiffres de
 * l'echange (ligne a 1 000), puis lignes tirees au hasard (graine fixe).
 */
class PartsDeLaLigneCoherenceTest {

    private static TiersPayantInput tp(String id, int taux, int priorite) {
        TiersPayantInput t = new TiersPayantInput();
        t.setClientTiersPayantId("lien-" + id);
        t.setTiersPayantId(id);
        t.setTiersPayantFullName(id);
        t.setTaux(taux / 100.0f);
        t.setPriorite(priorite);
        return t;
    }

    private static TiersPayantPrixInput ref(String id, PrixReferenceType type, int prix, int taux) {
        TiersPayantPrixInput p = new TiersPayantPrixInput();
        p.setCompteTiersPayantId("lien-" + id);
        p.setOptionPrixType(type);
        p.setPrice(prix);
        p.setRate(taux);
        return p;
    }

    private static CalculationInput vente(boolean base, int prix, int qte, String premier, List<TiersPayantInput> tps,
            List<TiersPayantPrixInput> refs) {
        SaleItemInput l = new SaleItemInput();
        l.setSalesLineId("l1");
        l.setQuantity(qte);
        l.setRegularUnitPrice(BigDecimal.valueOf(prix));
        l.setTotalSalesAmount(BigDecimal.valueOf((long) prix * qte));
        l.setPremierCompteTiersPayantId(premier == null ? null : "lien-" + premier);
        l.getPrixAssurances().addAll(refs);
        CalculationInput in = new CalculationInput();
        in.setNatureVente(NatureVente.ASSURANCE);
        in.setDiscountAmount(BigDecimal.ZERO);
        in.setTiersPayants(new ArrayList<>(tps));
        in.setSaleItems(List.of(l));
        in.setTotalSalesAmount(l.getTotalSalesAmount());
        in.setBasePrixReferenceParTiersPayant(base);
        return in;
    }

    private static List<PartLigneTp> lire(CalculationInput in) {
        CalculationResult r = new TiersPayantCalculationService().calculate(in);
        return PartsDeLaLigne.lire(in.getSaleItems().get(0), in.getTiersPayants(), r.getItemShares().get(0),
                in.isBasePrixReferenceParTiersPayant());
    }

    private static void verifier(CalculationInput in, String attendu) {
        StringBuilder s = new StringBuilder();
        lire(in).forEach(p -> s.append(p.getTiersPayantId()).append(' ').append(p.getDemande()).append('/')
                .append(p.getPart()).append(' '));
        assertEquals(attendu, s.toString().trim());
    }

    @Test
    @DisplayName("A a 80 % : B a 20, 80, 90 ou 100 % obtient 200, seul le montant demande change")
    void secondeAuDessusDuReste() {
        for (boolean b : new boolean[] { false, true }) {
            for (int taux : new int[] { 20, 80, 90, 100 }) {
                verifier(
                        vente(b, 1000, 1, null, List.of(tp("A", 80, 1), tp("B", 20, 2)),
                                List.of(ref("B", PrixReferenceType.MIX_TAUX_PRIX, 1000, taux))),
                        "A 800/800 B " + taux * 10 + "/200");
            }
        }
    }

    @Test
    @DisplayName("A a 100 %, B a 100 % : B n'obtient rien ; B passe en premier : c'est A qui n'obtient rien")
    void deuxFoisCent() {
        for (boolean b : new boolean[] { false, true }) {
            List<TiersPayantInput> tps = List.of(tp("A", 100, 1), tp("B", 100, 2));
            verifier(vente(b, 1000, 1, null, tps, List.of()), "A 1000/1000 B 1000/0");
            verifier(vente(b, 1000, 1, "B", tps, List.of()), "A 1000/0 B 1000/1000");
        }
    }

    @Test
    @DisplayName("Deux fois 80 % de 600 sur 1 000 : aucune n'est limitee, le total des taux depasse pourtant 100")
    void referencesDifferentes() {
        verifier(vente(true, 1000, 1, null, List.of(tp("A", 80, 1), tp("B", 80, 2)),
                List.of(ref("A", PrixReferenceType.PRIX_REFERENCE, 600, 0),
                        ref("B", PrixReferenceType.PRIX_REFERENCE, 600, 0))),
                "A 480/480 B 480/480");
    }

    @Test
    @DisplayName("60 000 lignes au hasard : part = demande bornee au reste, somme <= prix, parts = moteur")
    void auHasard() {
        Random h = new Random(22122026L);
        PrixReferenceType[] types = PrixReferenceType.values();
        int limitees = 0;
        for (int n = 0; n < 60000; n++) {
            int prix = 5 + h.nextInt(20000), qte = 1 + h.nextInt(6), nb = 1 + h.nextInt(3);
            boolean base = h.nextBoolean();
            List<TiersPayantInput> tps = new ArrayList<>();
            List<TiersPayantPrixInput> refs = new ArrayList<>();
            for (int i = 0; i < nb; i++) {
                String id = "T" + i;
                tps.add(tp(id, 5 + h.nextInt(96), i + 1));
                if (h.nextInt(3) > 0) {
                    refs.add(ref(id, types[h.nextInt(types.length)], 5 + h.nextInt(prix - 4), 5 + h.nextInt(96)));
                }
            }
            String premier = h.nextInt(3) == 0 ? "T" + h.nextInt(nb) : null;
            CalculationInput in = vente(base, prix, qte, premier, tps, refs);
            CalculationResult r = new TiersPayantCalculationService().calculate(in);
            CalculatedShare s = r.getItemShares().get(0);
            List<PartLigneTp> parts = PartsDeLaLigne.lire(in.getSaleItems().get(0), in.getTiersPayants(), s, base);
            long total = (long) prix * qte;
            // plafond de la ligne : prix de la ligne, ou base commune (regle du minimum, parametre a 0)
            long borne = !base && premier == null && s.getCalculationBasePrice() != null
                    ? (long) s.getCalculationBasePrice() * qte : total;
            String cas = "cas " + n;
            long pris = 0;
            assertEquals(nb, parts.size(), cas);
            List<PartLigneTp> ordre = new ArrayList<>(parts);
            ordre.sort((a, b) -> Boolean.compare(b.getTiersPayantId().equals(premier),
                    a.getTiersPayantId().equals(premier)));
            for (PartLigneTp p : ordre) {
                assertTrue(p.getPart() >= 0 && p.getPart() <= p.getDemande() + 1, cas + " part > demande");
                long attendu = Math.min(p.getDemande(), Math.max(0, borne - pris));
                assertTrue(Math.abs(attendu - p.getPart()) <= 3, cas + " attendu " + attendu + ", lu " + p.getPart());
                pris += p.getPart();
                if (p.getPart() < p.getDemande() - 1) {
                    limitees++;
                }
            }
            assertTrue(pris <= total + nb, cas + " total depasse");
        }
        assertTrue(limitees > 5000, "les cas limites doivent etre tires : " + limitees);
    }
}
