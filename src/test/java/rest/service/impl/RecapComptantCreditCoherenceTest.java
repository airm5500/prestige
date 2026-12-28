package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.RecapActiviteDTO;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Rapport d'activite : comptant + credit = net, parts = 100 %, sur des valeurs variees (net nul ou negatif compris).
 */
class RecapComptantCreditCoherenceTest {

    private static RecapActiviteDTO recap(long net, long credit) {
        RecapActiviteDTO r = new RecapActiviteDTO();
        r.setMontantNet(net);
        r.setMontantCredit(credit);
        r.repartirComptantCredit();
        return r;
    }

    @Test
    void appaulDu24Decembre() {
        RecapActiviteDTO r = recap(6718573, 1681959);
        assertEquals(5036614, r.getMontantComptant());
        assertEquals(75, r.getPourcentageComptant());
        assertEquals(25, r.getPourcentageCredit());
    }

    @Test
    void sommesEtParts() {
        Random h = new Random(2812L);
        for (int i = 0; i < 5000; i++) {
            long net = i % 50 == 0 ? 0 : h.nextInt(20_000_000) - (i % 7 == 0 ? 10_000_000 : 0);
            long credit = net == 0 ? 0 : Math.round(net * h.nextDouble());
            RecapActiviteDTO r = recap(net, credit);
            assertEquals(net, r.getMontantComptant() + r.getMontantCredit());
            assertEquals(net == 0 ? 0 : 100, r.getPourcentageComptant() + r.getPourcentageCredit());
            assertTrue(r.getPourcentageCredit() >= 0 && r.getPourcentageCredit() <= 100);
        }
    }
}
