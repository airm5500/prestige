package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Plan du 14/12, point 8 : regle de l'interdiction de servir (InterdictionServir.refus), verifiee sur 20 000 ventes
 * tirees au hasard (graine fixe) : client interdit ou non, zero a quatre tiers payants interdits, doublons, noms vides.
 * Proprietes : refus si et seulement si le client est interdit ou au moins un tiers payant l'est ; le message nomme le
 * client (s'il est interdit) et chaque tiers payant interdit, une seule fois ; jamais un tiers payant non interdit.
 */
class InterdictionServirCoherenceTest {

    private static final long GRAINE = 20261214L;
    private static final int VENTES = 20000;
    private static final List<String> NOMS = Arrays.asList("MUGEF-CI", "IPS-CNAM", "ASCOMA", "SAHAM", "ALLIANZ", "GNA",
            "MCI", "LOYALE");

    private static int occurrences(String texte, String mot) {
        int n = 0;
        for (int i = texte.indexOf(mot); i >= 0; i = texte.indexOf(mot, i + 1)) {
            n++;
        }
        return n;
    }

    @Test
    void refusSeulementSiInterdictionEtMessageComplet() {
        Random r = new Random(GRAINE);
        int refus = 0;
        int acceptes = 0;
        for (int v = 0; v < VENTES; v++) {
            boolean client = r.nextInt(4) == 0;
            String nom = r.nextInt(6) == 0 ? (r.nextBoolean() ? "" : null) : "CLIENT" + r.nextInt(1000);
            List<String> tps = new ArrayList<>();
            int n = r.nextInt(5) == 0 ? 0 : r.nextInt(3) == 0 ? r.nextInt(5) : 0;
            for (int i = 0; i < n; i++) {
                tps.add(NOMS.get(r.nextInt(NOMS.size())));
            }
            if (r.nextInt(10) == 0) {
                tps.add("  ");
                tps.add(null);
            }
            Set<String> attendus = new LinkedHashSet<>();
            for (String t : tps) {
                if (t != null && !t.trim().isEmpty()) {
                    attendus.add(t.trim());
                }
            }
            String m = InterdictionServir.refus(client, nom, tps);
            if (!client && attendus.isEmpty()) {
                assertNull(m, "aucune interdiction : pas de refus (vente " + v + ")");
                acceptes++;
                continue;
            }
            refus++;
            assertNotNull(m, "interdiction : refus (vente " + v + ")");
            assertTrue(m.startsWith("Interdiction de servir : "), m);
            assertEquals(client, m.contains("le client "), "client nomme seulement s'il est interdit : " + m);
            if (client && nom != null && !nom.trim().isEmpty()) {
                assertTrue(m.contains(nom.trim()), m);
            }
            for (String t : attendus) {
                assertEquals(1, occurrences(m, t), "chaque tiers payant interdit nomme une fois : " + m);
            }
            for (String autre : NOMS) {
                if (!attendus.contains(autre)) {
                    assertEquals(0, occurrences(m, autre), "jamais un tiers payant non interdit : " + m);
                }
            }
            assertEquals(attendus.size() > 1, m.contains("les tiers payants "), m);
        }
        assertTrue(refus > 3000 && acceptes > 3000,
                "jeu d'essai varie : " + refus + " refus, " + acceptes + " acceptes");
    }
}
