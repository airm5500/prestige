package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import commonTasks.dto.BalanceDTO;
import commonTasks.dto.VenteReglementReportDTO;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.dto.BalanceVenteItemDTO;
import util.Constant;

/**
 * Demande du 20/12 (chiffre complet) : le prelevement du « Menu personnel » (part signalee, flaged_amount / montantAcc
 * des ventes prelevees) ne doit plus reduire aucun chiffre de la balance. Avec ou sans « tout afficher », la balance
 * donne le meme chiffre, le vrai : somme des lignes, somme des montants attendus par mode. 5 000 tirages, graine fixe,
 * prelevements de 0 a plus que la vente.
 */
class BalanceChiffreCompletCoherenceTest {

    private static final String[] MODES = { Constant.MODE_ESP, Constant.MODE_CHEQUE, Constant.MODE_CB };

    @Test
    void lePrelevementNeReduitPlusLaBalance() {
        Random r = new Random(20122026L);
        for (int i = 0; i < 5000; i++) {
            List<BalanceVenteItemDTO> items = new ArrayList<>();
            List<VenteReglementReportDTO> regs = new ArrayList<>();
            long ttc = 0;
            long remise = 0;
            long attendu = 0;
            long esp = 0;
            int n = 1 + r.nextInt(5);
            for (int k = 0; k < n; k++) {
                long montant = r.nextInt(4) == 0 ? 0 : 5 * r.nextInt(200_000);
                long rem = montant == 0 ? 0 : r.nextInt((int) Math.min(montant, 5000) + 1);
                long preleve = r.nextInt(3) == 0 ? 0 : (long) (montant * (r.nextBoolean() ? 0.30 : 0.35));
                ttc += montant;
                remise += rem;
                items.add(BalanceVenteItemDTO.builder().montantTTCDetatil(BigDecimal.valueOf(montant))
                        .montantTTCDetatilReal(BigDecimal.valueOf(montant)).montantUg(BigDecimal.ZERO)
                        .flagedAmount(BigDecimal.valueOf(preleve)).montantTva(BigDecimal.ZERO)
                        .montantAchat(BigDecimal.ZERO).montantRemiseDetail(BigDecimal.valueOf(rem))
                        .montantDiffere(BigDecimal.ZERO).totalVente(1).montantCredit(BigDecimal.ZERO)
                        .montantRegle(BigDecimal.valueOf(montant - rem)).build());
                VenteReglementReportDTO v = new VenteReglementReportDTO();
                String mode = MODES[r.nextInt(MODES.length)];
                v.setTypeReglement(mode);
                v.setTypeVente(Constant.VENTE_COMPTANT_ID);
                v.setMontant(montant - rem);
                v.setMontantAttentu(montant - rem);
                v.setFlagedAmount(preleve);
                regs.add(v);
                attendu += montant - rem;
                if (Constant.MODE_ESP.equals(mode)) {
                    esp += montant - rem;
                }
            }
            for (boolean toutAfficher : new boolean[] { false, true }) {
                BalanceDTO b = new BalanceServiceImpl().buildVenteBalance(items, false, toutAfficher, regs);
                String cas = "tirage " + i + " toutAfficher=" + toutAfficher;
                assertEquals(ttc, b.getMontantTTC(), cas);
                assertEquals(ttc - remise, b.getMontantNet(), cas);
                assertEquals(attendu, b.getTotalModeReglement(), cas);
                assertEquals(esp, b.getMontantEsp(), cas);
            }
        }
    }
}
