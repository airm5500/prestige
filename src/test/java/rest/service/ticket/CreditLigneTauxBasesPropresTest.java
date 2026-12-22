package rest.service.ticket;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * 22/12 : bases propres a chaque organisme sur une ligne du ticket. « P[base] * T[taux%] : part » se verifie a la
 * lecture ; avec l'ancien plafond de 100 % au total, un organisme imprimait « 0 % » ou « 20 % » a cote d'une part
 * calculee a 70 % ou 30 %.
 */
class CreditLigneTauxBasesPropresTest {

    @Test
    void feramaltConfirmeA100PourCentNImprimePlusZero() {
        // 6 345 F : CMU a 100 % de 4 000 passe en premier, MUGEFCI (70 % de 5 000) prend le reste, 2 345
        List<Integer> taux = Arrays.asList(70, 100), bases = Arrays.asList(5000, 4000),
                parts = Arrays.asList(2345, 4000);
        assertEquals(Arrays.asList(100, 0), CreditLigne.tauxAffiches(Arrays.asList(100, 70))); // le defaut
        assertEquals(Arrays.asList(47, 100), CreditLigne.tauxSurBasesPropres(taux, bases, parts));
    }

    @Test
    void feramaltNormalEtTotalAuDelaDe100() {
        assertEquals(Arrays.asList(70, 30), CreditLigne.tauxSurBasesPropres(Arrays.asList(70, 30),
                Arrays.asList(5000, 4000), Arrays.asList(3500, 1200)));
        assertEquals(Arrays.asList(80, 30), CreditLigne.tauxSurBasesPropres(Arrays.asList(80, 30),
                Arrays.asList(4000, 3000), Arrays.asList(3200, 900)));
        assertEquals(Arrays.asList(100, 0), CreditLigne.tauxSurBasesPropres(Arrays.asList(100, 20),
                Arrays.asList(1000, 800), Arrays.asList(1000, 0)));
        assertEquals(Arrays.asList(0), CreditLigne.tauxSurBasesPropres(Collections.singletonList(null),
                Collections.singletonList(null), Collections.singletonList(null)));
    }

    /** Coherence : 20 000 lignes au hasard ; base x taux imprime = part, a un demi-point pres. */
    @Test
    void baseFoisTauxImprimeEgaleLaPart() {
        Random r = new Random(20261222L);
        for (int k = 0; k < 20000; k++) {
            int n = 2 + r.nextInt(2), q = 1 + r.nextInt(4), prix = (20 + r.nextInt(2000)) * 5 * q;
            List<List<Integer>> bases = new ArrayList<>(), taux = new ArrayList<>();
            List<Integer> ordre = new ArrayList<>(), b = new ArrayList<>(), tx = new ArrayList<>(),
                    p = new ArrayList<>();
            for (int t = 0; t < n; t++) {
                b.add((int) (prix / q * (0.3 + 0.7 * r.nextDouble())) * q);
                tx.add(5 * r.nextInt(21));
                bases.add(Collections.singletonList(b.get(t)));
                taux.add(Collections.singletonList(tx.get(t)));
                ordre.add(t);
            }
            Collections.shuffle(ordre, r);
            CreditLigne
                    .partsBornees(bases, taux, Collections.singletonList(prix), Collections.singletonList(ordre), null)
                    .forEach(x -> p.add(x.get(0)));
            List<Integer> vus = CreditLigne.tauxSurBasesPropres(tx, b, p);
            for (int t = 0; t < n; t++) {
                double ecart = Math.abs(b.get(t) * vus.get(t) / 100.0 - p.get(t));
                assertTrue(ecart <= Math.max(1.51, b.get(t) * 0.0051) || vus.get(t) == 1, "ligne " + k);
                assertTrue(vus.get(t) <= tx.get(t) && vus.get(t) >= 0, "taux au-dela du taux applique, ligne " + k);
                assertTrue(p.get(t) == 0 || vus.get(t) > 0, "part sans taux, ligne " + k);
            }
        }
    }
}
