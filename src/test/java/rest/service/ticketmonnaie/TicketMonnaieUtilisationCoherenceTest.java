package rest.service.ticketmonnaie;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Lot 6 : utilisation de tickets monnaie en reglement d'une vente. Regles verifiees sur des milliers de cas tires au
 * hasard (graine fixe) :
 * <ul>
 * <li>chaque ticket est debite d'au plus son solde, jamais d'un negatif ;</li>
 * <li>somme des debits = montant demande (le montant n'excede jamais la somme des soldes) ;</li>
 * <li>les tickets sont consommes dans l'ordre donne : un ticket n'est entame que si les precedents sont vides ;</li>
 * <li>somme des modes = net : ticket + autre mode = net, l'autre mode ne devient jamais negatif ;</li>
 * <li>montant nul, negatif ou superieur aux soldes : refus.</li>
 * </ul>
 */
class TicketMonnaieUtilisationCoherenceTest {

    @Test
    @DisplayName("Coherence : 10 000 repartitions sur 1 a 4 tickets, debits = montant, jamais au-dela d'un solde")
    void repartition() {
        Random r = new Random(20261204L);
        for (int k = 0; k < 10_000; k++) {
            int n = 1 + r.nextInt(4);
            int[] soldes = new int[n];
            int total = 0;
            for (int i = 0; i < n; i++) {
                soldes[i] = r.nextInt(6) == 0 ? 1 + r.nextInt(4) : 5 * (1 + r.nextInt(300));
                total += soldes[i];
            }
            int net = r.nextInt(5) == 0 ? total : 5 * (1 + r.nextInt(2_000));
            int montant = TicketMonnaieRegles.utilisable(total, net);
            if (r.nextInt(4) == 0 && montant > 1) {
                montant = 1 + r.nextInt(montant); // utilisation partielle choisie par la caissiere
            }
            String ici = "cas " + k + " soldes " + java.util.Arrays.toString(soldes) + " montant " + montant;
            int[] d = TicketMonnaieRegles.repartir(soldes, montant);
            assertEquals(n, d.length, ici);
            int somme = 0;
            boolean entame = false;
            for (int i = n - 1; i >= 0; i--) {
                assertTrue(d[i] >= 0 && d[i] <= soldes[i], ici);
                // ordre : si un ticket suivant est entame, celui-ci est vide
                if (entame) {
                    assertEquals(soldes[i], d[i], ici + " : ticket " + i + " pas vide avant le suivant");
                }
                entame = entame || d[i] > 0;
                somme += d[i];
            }
            assertEquals(montant, somme, ici);
            assertTrue(montant <= net, ici);
            int autreMode = net - somme;
            assertTrue(autreMode >= 0, ici);
            assertEquals(net, somme + autreMode, ici);
        }
    }

    @Test
    @DisplayName("Refus : montant nul ou negatif, montant au-dela des soldes, solde negatif")
    void refus() {
        assertThrows(IllegalArgumentException.class, () -> TicketMonnaieRegles.repartir(new int[] { 500 }, 0));
        assertThrows(IllegalArgumentException.class, () -> TicketMonnaieRegles.repartir(new int[] { 500 }, -5));
        assertThrows(IllegalArgumentException.class, () -> TicketMonnaieRegles.repartir(new int[] { 500, 200 }, 705));
        assertThrows(IllegalArgumentException.class, () -> TicketMonnaieRegles.repartir(new int[] { -5, 200 }, 100));
        assertThrows(IllegalArgumentException.class, () -> TicketMonnaieRegles.repartir(new int[0], 100));
        assertArrayEquals(new int[] { 500, 200 }, TicketMonnaieRegles.repartir(new int[] { 500, 200 }, 700));
        assertArrayEquals(new int[] { 350, 0 }, TicketMonnaieRegles.repartir(new int[] { 500, 200 }, 350));
        assertArrayEquals(new int[] { 0, 0, 5 }, TicketMonnaieRegles.repartir(new int[] { 0, 0, 5 }, 5));
    }

    @Test
    @DisplayName("Coherence lot 7 : 10 000 ventes annulees, chaque ticket retrouve exactement son solde, jamais au-dela de l'initial")
    void recreditApresAnnulation() {
        Random r = new Random(20261205L);
        for (int k = 0; k < 10_000; k++) {
            int n = 1 + r.nextInt(4);
            int[] initiaux = new int[n], soldes = new int[n];
            int total = 0;
            for (int i = 0; i < n; i++) {
                initiaux[i] = 5 * (1 + r.nextInt(200));
                soldes[i] = r.nextInt(3) == 0 ? initiaux[i] : r.nextInt(initiaux[i] + 1);
                total += soldes[i];
            }
            if (total == 0) {
                continue;
            }
            int montant = 1 + r.nextInt(total);
            int[] d = TicketMonnaieRegles.repartir(soldes, montant);
            String ici = "cas " + k;
            for (int i = 0; i < n; i++) {
                int apresVente = soldes[i] - d[i];
                int apresAnnulation = d[i] == 0 ? apresVente
                        : TicketMonnaieRegles.soldeApresRecredit(apresVente, d[i], initiaux[i]);
                assertEquals(soldes[i], apresAnnulation, ici + " : ticket " + i);
                assertTrue(apresAnnulation <= initiaux[i], ici);
            }
        }
        assertThrows(IllegalArgumentException.class, () -> TicketMonnaieRegles.soldeApresRecredit(300, 5, 300));
        assertThrows(IllegalArgumentException.class, () -> TicketMonnaieRegles.soldeApresRecredit(0, 0, 300));
        assertThrows(IllegalArgumentException.class, () -> TicketMonnaieRegles.soldeApresRecredit(-5, 10, 300));
        assertEquals(300, TicketMonnaieRegles.soldeApresRecredit(0, 300, 300));
    }
}
