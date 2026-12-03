package rest.securite;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Random;
import java.util.Set;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Relecture du 03/12 : enumeration des codes PIN par « Mon compte ». Regles verifiees :
 * <ul>
 * <li>sur 2 000 journees tirees au hasard (graine fixe, 1 a 6 comptes, essais melanges) : un essai est permis si et
 * seulement si le compte a moins de 3 refus « deja pris » et moins de 3 changements ce jour-la ; un enregistrement
 * reussi ne remet jamais le compte a zero ; le lendemain tout repart ; un compte ne gene pas les autres ;</li>
 * <li>rejeu de l'enumeration : 40 collegues ont chacun un code ; un employe qui alterne code libre et code a essayer
 * pendant un an ne trouve que quelques codes (au plus 3 essais pris par jour), loin des 40 en une heure d'avant.</li>
 * </ul>
 */
class LimitePinCompteTest {

    @Test
    @DisplayName("Coherence : 2 000 journees, permis si et seulement si moins de 3 pris et moins de 3 changements")
    void journees() {
        Random r = new Random(20261203L);
        LocalDate[] jour = { LocalDate.of(2026, 12, 3) };
        LimitePinCompte l = new LimitePinCompte(() -> jour[0]);
        int bloques = 0, permis = 0;
        for (int j = 0; j < 2000; j++) {
            jour[0] = jour[0].plusDays(1);
            int comptes = 1 + r.nextInt(6);
            Map<String, int[]> attendu = new HashMap<>();
            for (int e = 0; e < 30; e++) {
                String u = "U" + r.nextInt(comptes);
                int[] a = attendu.computeIfAbsent(u, k -> new int[2]);
                boolean ouvert = a[0] < 3 && a[1] < 3;
                String refus = l.refus(u);
                assertEquals(ouvert, refus == null, "jour " + j + " essai " + e);
                if (!ouvert) {
                    assertEquals(LimitePinCompte.MESSAGE, refus);
                    bloques++;
                    continue;
                }
                permis++;
                if (r.nextBoolean()) {
                    l.pris(u);
                    a[0]++;
                } else {
                    l.change(u);
                    a[1]++;
                }
            }
        }
        assertTrue(bloques > 5_000 && permis > 5_000, bloques + "/" + permis);
    }

    @Test
    @DisplayName("Enumeration rejouee : 40 codes de collegues, un an d'essais alternes, quelques codes trouves au plus")
    void enumeration() {
        Random r = new Random(20261203L);
        Set<Integer> codes = new HashSet<>();
        while (codes.size() < 40) {
            codes.add(r.nextInt(10_000));
        }
        LocalDate[] jour = { LocalDate.of(2026, 12, 3) };
        LimitePinCompte l = new LimitePinCompte(() -> jour[0]);
        Set<Integer> trouves = new HashSet<>();
        int code = 0;
        for (int j = 0; j < 365; j++, jour[0] = jour[0].plusDays(1)) {
            // l'employe essaie code apres code ; un code libre est enregistre (avant : remettait la limite a zero)
            while (code < 10_000 && l.refus("E") == null) {
                if (codes.contains(code)) {
                    l.pris("E");
                    trouves.add(code);
                } else {
                    l.change("E");
                }
                code++;
            }
        }
        // au plus 3 changements par jour : au plus 6 codes essayes par jour, environ 2 200 sur l'annee
        assertTrue(code <= 6 * 365, "codes essayes " + code);
        assertTrue(trouves.size() < 20, "codes trouves " + trouves.size());
        assertNull(new LimitePinCompte(() -> jour[0]).refus("E"));
    }
}
