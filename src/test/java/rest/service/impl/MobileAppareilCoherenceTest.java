package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 08/12, point 3 (retour du 09/12) : l'autorisation de pointer porte sur l'appareil. Un compte qui se connecte
 * sur un appareil deja autorise l'est aussi ; sur un appareil retire, il est retire ; sinon il attend.
 */
public class MobileAppareilCoherenceTest {

    private static final String A = MobileServiceImpl.ACTIF, E = MobileServiceImpl.EN_ATTENTE,
            R = MobileServiceImpl.REVOQUE;

    @Test
    public void exemples() {
        assertEquals(E, MobileServiceImpl.statutHerite(null));
        assertEquals(E, MobileServiceImpl.statutHerite(Collections.emptyList()), "nouvel appareil : en attente");
        assertEquals(A, MobileServiceImpl.statutHerite(Arrays.asList(A)), "terminal commun deja autorise");
        assertEquals(A, MobileServiceImpl.statutHerite(Arrays.asList(E, A, E)));
        assertEquals(R, MobileServiceImpl.statutHerite(Arrays.asList(R, R)), "appareil retire : retire pour tous");
        assertEquals(A, MobileServiceImpl.statutHerite(Arrays.asList(R, A)), "ancienne donnee melangee : autorise");
        assertEquals(R, MobileServiceImpl.statutHerite(Arrays.asList(E, R)));
        assertEquals(E, MobileServiceImpl.statutHerite(Arrays.asList(E, E, E)), "apres « deconnecter tous »");
    }

    @Test
    public void aleatoire() {
        Random r = new Random(20261209L);
        String[] s = { A, E, R };
        for (int cas = 0; cas < 5000; cas++) {
            List<String> l = new ArrayList<>();
            int n = r.nextInt(6);
            for (int i = 0; i < n; i++) {
                l.add(s[r.nextInt(3)]);
            }
            String h = MobileServiceImpl.statutHerite(l);
            String attendu = l.contains(A) ? A : l.contains(R) ? R : E;
            assertEquals(attendu, h, l.toString());
            /* l'ordre des comptes ne change rien */
            List<String> m = new ArrayList<>(l);
            Collections.shuffle(m, r);
            assertEquals(h, MobileServiceImpl.statutHerite(m));
        }
    }
}
