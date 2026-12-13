package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 13/12 (ferke) : montant de reglement de carnet depot eloigne des habitudes du depot. Regles verifiees sur
 * des milliers de cas tires au hasard (graine fixe) : - au moins 3 reglements precedents : alerte si et seulement si
 * montant > 3 x le plus gros ; - moins de 3 : alerte si et seulement si solde > 0 et montant >= moitie du solde ; -
 * montant nul ou negatif : jamais d'alerte (le serveur le refuse par ailleurs) ; - le message cite le montant, et le
 * plus gros reglement ou le solde, formates comme a l'ecran.
 */
class MontantReglementCarnetCoherenceTest {

    private static final long GRAINE = 20261213L;

    @Test
    void regleSurDesMilliersDeCas() {
        Random r = new Random(GRAINE);
        int alertesHistorique = 0, alertesSolde = 0, sansAlerte = 0;
        for (int i = 0; i < 20000; i++) {
            int n = r.nextInt(25);
            List<Long> derniers = new ArrayList<>();
            long plusGros = 0;
            for (int k = 0; k < n; k++) {
                long m = 1000L * (1 + r.nextInt(r.nextBoolean() ? 300 : 20000));
                derniers.add(m);
                plusGros = Math.max(plusGros, m);
            }
            Collections.shuffle(derniers, r);
            long solde = r.nextInt(10) == 0 ? 0 : 1000L * r.nextInt(500000);
            long montant;
            switch (r.nextInt(5)) {
            case 0:
                montant = 3 * plusGros + (r.nextBoolean() ? 0 : 1); /* juste a la limite */
                break;
            case 1:
                montant = solde / 2 + (r.nextInt(3) - 1); /* autour de la moitie du solde */
                break;
            case 2:
                montant = -r.nextInt(5000); /* nul ou negatif */
                break;
            default:
                montant = 1000L * r.nextInt(40000);
            }
            String alerte = MontantReglementCarnet.alerte(montant, solde, derniers);
            boolean attendu;
            if (montant <= 0) {
                attendu = false;
            } else if (n >= 3) {
                attendu = montant > 3 * plusGros;
            } else {
                attendu = solde > 0 && 2 * montant >= solde;
            }
            assertEquals(attendu, alerte != null,
                    "cas " + i + " : montant " + montant + ", solde " + solde + ", derniers " + derniers);
            if (alerte != null) {
                assertTrue(alerte.contains(util.NumberUtils.formatLongToString(montant)), alerte);
                if (n >= 3) {
                    alertesHistorique++;
                    assertTrue(alerte.contains(util.NumberUtils.formatLongToString(plusGros)), alerte);
                    assertTrue(alerte.contains(n + " derniers"), alerte);
                } else {
                    alertesSolde++;
                    assertTrue(alerte.contains(util.NumberUtils.formatLongToString(solde)), alerte);
                }
            } else {
                sansAlerte++;
            }
        }
        /* le tirage couvre bien les trois issues */
        assertTrue(alertesHistorique > 1000 && alertesSolde > 200 && sansAlerte > 1000,
                alertesHistorique + " / " + alertesSolde + " / " + sansAlerte);
    }

    @Test
    void casDeFerke() {
        /* 18/11 : 2 250 000 au lieu des 160 000 a 230 000 habituels, solde 3 318 722 : alerte, « 6 fois » */
        List<Long> kagbolo = Arrays.asList(190000L, 180000L, 160000L, 185000L, 351200L);
        String a = MontantReglementCarnet.alerte(2250000L, 3318722L, kagbolo);
        assertNotNull(a);
        assertTrue(a.contains("6 fois"), a);
        /* versements habituels : aucune alerte */
        assertNull(MontantReglementCarnet.alerte(230000L, 1446350L, kagbolo));
        assertNull(MontantReglementCarnet.alerte(1053600L, 1446350L, kagbolo)); /* 3 x 351 200 : pas au-dela */
        /* depot sans historique : moitie du solde */
        assertNull(MontantReglementCarnet.alerte(499999L, 1000000L, Collections.emptyList()));
        assertNotNull(MontantReglementCarnet.alerte(500000L, 1000000L, Arrays.asList(10000L, 20000L)));
        assertNull(MontantReglementCarnet.alerte(500000L, 0L, null));
        /* un seul reglement precedent, meme petit, ne suffit pas a juger : on regarde le solde */
        assertNull(MontantReglementCarnet.alerte(400000L, 1000000L, Collections.singletonList(1000L)));
    }
}
