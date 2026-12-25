package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;

/** Retours du 13/10 (point 11) : recherche client « commence par » / « contient », numero avec ou sans separateurs. */
class RechercheClientTest {

    @Test
    void commenceParParDefaut() {
        assertEquals("KOUA%", RechercheClient.motif("  KOUA ", null));
        assertEquals("KOUA%", RechercheClient.motif("KOUA", "commence"));
    }

    @Test
    void contient() {
        assertEquals("%ASSI%", RechercheClient.motif("ASSI", "contient"));
    }

    @Test
    void unJokerTapeResteUnJokerCommeAvant() {
        assertEquals("%ASSI%", RechercheClient.motif("%ASSI", null));
    }

    @Test
    void numeroAvecOuSansSeparateurs() {
        assertEquals("0708091011", RechercheClient.chiffres("07 08 09 10 11"));
        assertEquals("0708%", RechercheClient.motifChiffres("07.08", null));
        assertEquals("%0910%", RechercheClient.motifChiffres("09-10", "contient"));
        assertNull(RechercheClient.chiffres("KOUASSI"));
        assertNull(RechercheClient.chiffres("12"));
    }

    /** Demande mobile 86. */
    @Test
    void motsEtGroupes() {
        assertEquals(List.of("1000", "doli"), RechercheClient.mots("%1000 doli%doli "));
        assertEquals(List.of(), RechercheClient.mots("% %"));
        assertEquals(List.of(), RechercheClient.mots(null));
        assertEquals(List.of("awa", "07 08 09 10", "kouassi"), RechercheClient.groupes(" awa 07 08  09 10 kouassi"));
        assertEquals(List.of(), RechercheClient.groupes(" "));
    }

    /**
     * Tout ce que l'ancienne recherche « contient » trouvait dans un nom est encore trouve, et l'ordre ne compte plus.
     */
    @Test
    void motsSansOrdreEtSansPerte() {
        String[] m = { "KOUASSI", "AWA", "0708", "09", "N'GUESSAN", "1", "+225", "B-2" };
        Random r = new Random(86L);
        for (int i = 0; i < 20_000; i++) {
            List<String> l = new ArrayList<>();
            for (int k = 1 + r.nextInt(5); k > 0; k--) {
                l.add(m[r.nextInt(m.length)]);
            }
            String saisie = String.join(r.nextBoolean() ? " " : "  ", l);
            List<String> mots = RechercheClient.mots(saisie);
            assertEquals(new TreeSet<>(l), new TreeSet<>(mots));
            assertEquals(String.join(" ", l), String.join(" ", RechercheClient.groupes(saisie)), "aucun mot perdu");
            for (String mot : mots) {
                assertTrue(("X " + saisie + " Y").contains(mot));
            }
            Collections.shuffle(l, r);
            assertEquals(new TreeSet<>(mots), new TreeSet<>(RechercheClient.mots(String.join("%", l))));
        }
    }
}
