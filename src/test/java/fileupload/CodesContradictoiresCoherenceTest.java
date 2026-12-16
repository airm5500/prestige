package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Demande du 16/12 : codes contradictoires d'une ligne de BL Laborex (cas NATUREX SP MENTHE / PELADOL EXTRA du BL BKE
 * 784055). Regles verifiees sur le cas reel, sur des cas limites, puis sur 20 000 lignes tirees au hasard (graine
 * fixe).
 */
class CodesContradictoiresCoherenceTest {

    private static Set<String> fiches(String... ids) {
        return new LinkedHashSet<>(Arrays.asList(ids));
    }

    @Test
    @DisplayName("BL BKE 784055, ligne 22 : 3000000786963 mene a NATUREX, 8474708 a PELADOL : a verifier")
    void casPeladolNaturex() {
        List<String> col = Arrays.asList("BKE", "784055", "22", "3000000786963",
                "PELADOL EXTRA 325MG/50MG/30MG CPR B/10", "200", "0", "200", "327.0", "495.0", "7384", "0.0",
                "4049500749961", "8474708", "", "", "");
        List<String> autres = CodesContradictoires.autresCodes(col, CodesContradictoires.PREMIERE_COLONNE_LABOREX,
                CodesContradictoires.NB_COLONNES_LABOREX, col.get(3));
        assertEquals(Arrays.asList("4049500749961", "8474708"), autres);
        Map<String, Set<String>> parCode = new LinkedHashMap<>();
        parCode.put("4049500749961", fiches());
        parCode.put("8474708", fiches("PELADOL"));
        assertEquals(Arrays.asList("NATUREX", "PELADOL"), CodesContradictoires.candidats("NATUREX", parCode));
    }

    @Test
    @DisplayName("Autres codes : colonnes absentes, vides, blancs, doublons et code principal ecartes")
    void autresCodesLimites() {
        assertEquals(Collections.emptyList(), CodesContradictoires.autresCodes(null, 12, 5, "1"));
        assertEquals(Collections.emptyList(),
                CodesContradictoires.autresCodes(Arrays.asList("a", "b", "c"), 12, 5, "1"));
        List<String> col = new ArrayList<>(Collections.nCopies(12, "x"));
        col.addAll(Arrays.asList(" 123 ", "123", "P1", "", " ", "456"));
        assertEquals(Collections.singletonList("123"), CodesContradictoires.autresCodes(col, 12, 5, " p1 "));
        // la colonne R (17) n'est pas lue
        assertEquals(Collections.singletonList("123"), CodesContradictoires.autresCodes(col, 12, 5, "P1"));
    }

    @Test
    @DisplayName("Ligne coherente : aucun autre code, codes inconnus, ou code qui designe aussi la fiche principale")
    void lignesCoherentes() {
        assertEquals(Collections.emptyList(), CodesContradictoires.candidats("A", new LinkedHashMap<>()));
        Map<String, Set<String>> m = new LinkedHashMap<>();
        m.put("1", fiches());
        m.put("2", fiches("A"));
        m.put("3", fiches("B", "A"));
        assertEquals(Collections.emptyList(), CodesContradictoires.candidats("A", m));
        assertEquals(Collections.emptyList(), CodesContradictoires.candidats(null, m));
    }

    @Test
    @DisplayName("20 000 lignes au hasard : contradiction ssi un code connu ne designe pas la fiche principale")
    void auHasard() {
        Random r = new Random(16122026L);
        int contradictions = 0;
        for (int n = 0; n < 20000; n++) {
            String principale = "F" + r.nextInt(6);
            Map<String, Set<String>> parCode = new LinkedHashMap<>();
            int nbCodes = r.nextInt(6);
            for (int c = 0; c < nbCodes; c++) {
                Set<String> f = new LinkedHashSet<>();
                int nbFiches = r.nextInt(4);
                for (int k = 0; k < nbFiches; k++) {
                    f.add("F" + r.nextInt(6));
                }
                parCode.put("C" + c, f);
            }
            List<String> cand = CodesContradictoires.candidats(principale, parCode);
            boolean attendu = parCode.values().stream().anyMatch(f -> !f.isEmpty() && !f.contains(principale));
            assertEquals(attendu, !cand.isEmpty(), "ligne " + n);
            if (attendu) {
                contradictions++;
                assertEquals(principale, cand.get(0), "fiche principale en premier, ligne " + n);
                assertTrue(cand.size() >= 2, "au moins deux produits a choisir, ligne " + n);
                assertEquals(cand.size(), new LinkedHashSet<>(cand).size(), "sans doublon, ligne " + n);
                Set<String> attendus = new LinkedHashSet<>();
                attendus.add(principale);
                parCode.values().stream().filter(f -> !f.isEmpty() && !f.contains(principale))
                        .forEach(attendus::addAll);
                assertEquals(new ArrayList<>(attendus), cand, "exactement les fiches en cause, ligne " + n);
            }
        }
        assertTrue(contradictions > 2000 && contradictions < 18000, "cas varies : " + contradictions);
    }
}
