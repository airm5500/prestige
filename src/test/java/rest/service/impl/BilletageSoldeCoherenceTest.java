package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;

import org.junit.jupiter.api.Test;

import dal.TCaisse;

/**
 * Coherence du solde de caisse lu a l'ouverture de « Ouverture / cloture caisse » (support d'appaul, 07/12).
 *
 * <p>
 * Regles, sur des milliers de cas tires au hasard (graine fixe) :
 * <ul>
 * <li>un solde vide (ancienne donnee) ou une caisse absente vaut 0, sans erreur ;</li>
 * <li>un solde renseigne vaut sa partie entiere, comme avant (0, entier, decimal, grand montant) ;</li>
 * <li>le solde lu n'est jamais negatif quand le solde enregistre ne l'est pas.</li>
 * </ul>
 */
class BilletageSoldeCoherenceTest {

    private static final long GRAINE = 20261207L;
    private static final int CAS = 5000;

    private static TCaisse caisse(Double solde) {
        TCaisse c = new TCaisse();
        c.setIntSOLDE(solde);
        return c;
    }

    @Test
    void unSoldeVideOuUneCaisseAbsenteVautZero() {
        assertEquals(0L, BilletageServiceImpl.solde(null));
        Random r = new Random(GRAINE);
        for (int i = 0; i < CAS; i++) {
            // vide une fois sur deux, puis une caisse renseignee pour verifier qu'aucun etat ne reste
            assertEquals(0L, BilletageServiceImpl.solde(caisse(null)), "cas " + i);
            double s = r.nextInt(4) == 0 ? 0 : r.nextDouble() * 5_000_000;
            assertEquals((long) s, BilletageServiceImpl.solde(caisse(s)), "cas " + i + " : " + s);
        }
    }

    @Test
    void unSoldeRenseigneGardeSaPartieEntiere() {
        Random r = new Random(GRAINE + 1);
        for (int i = 0; i < CAS; i++) {
            double s;
            switch (i % 4) {
            case 0:
                s = 0;
                break;
            case 1:
                s = r.nextInt(100_000);
                break;
            case 2:
                s = r.nextInt(100_000) + r.nextInt(1000) / 1000.0;
                break;
            default:
                s = 1_000_000_000.0 * r.nextDouble();
            }
            long lu = BilletageServiceImpl.solde(caisse(s));
            assertEquals(Double.valueOf(s).longValue(), lu, "cas " + i + " : " + s);
            assertTrue(lu >= 0 && lu <= s && s - lu < 1, "cas " + i + " : " + s + " -> " + lu);
        }
    }
}
