package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.junit.jupiter.api.Test;

/** « Créer une facture » : règles de la sélection, sur des milliers de tirages à graine fixe. */
class SelectionFactureCoherenceTest {

    private static List<String> tirer(Random r, List<String> source) {
        List<String> l = new ArrayList<>();
        for (String s : source) {
            if (r.nextInt(3) == 0) {
                l.add(s);
            }
        }
        Collections.shuffle(l, r);
        return l;
    }

    private static List<String> ensemble(Random r) {
        List<String> l = new ArrayList<>();
        for (int i = 0, n = r.nextInt(30); i < n; i++) {
            l.add("id" + i);
        }
        return l;
    }

    @Test
    void cochesUneSeuleFoisDansLOrdre() {
        assertEquals(List.of("b", "a"), new ArrayList<>(SelectionFacture.coches(new JSONArray("[\"b\",\"a\",\"b\"]"))));
        assertTrue(SelectionFacture.coches(new JSONArray()).isEmpty());
    }

    @Test
    void tousSaufEgaleAffichesMoinsDecoches() {
        Random r = new Random(2412);
        for (int t = 0; t < 5000; t++) {
            List<String> tous = ensemble(r), affiches = tirer(r, tous), decoches = tirer(r, tous);
            Set<String> choisis = SelectionFacture.tousSauf(affiches, new JSONArray(decoches));
            for (String id : tous) {
                assertEquals(affiches.contains(id) && !decoches.contains(id), choisis.contains(id));
            }
            assertTrue(affiches.containsAll(choisis));
        }
    }

    @Test
    void ecarterDonneLaMemeSelectionQueTousSauf() {
        Random r = new Random(241224);
        for (int t = 0; t < 5000; t++) {
            List<String> tous = ensemble(r), affiches = tirer(r, tous), decoches = tirer(r, tous);
            Set<String> ecartes = new HashSet<>();
            SelectionFacture.aEcarter(tous, affiches, new JSONArray(decoches)).forEach(x -> ecartes.add((String) x));
            Set<String> gardes = new LinkedHashSet<>(tous);
            gardes.removeAll(ecartes);
            assertEquals(new HashSet<>(SelectionFacture.tousSauf(affiches, new JSONArray(decoches))),
                    new HashSet<>(gardes));
            assertFalse(ecartes.stream().anyMatch(x -> !tous.contains(x)));
        }
    }
}
