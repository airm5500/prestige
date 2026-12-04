package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Plan du 03/12, point 4 : TVA a l'import des BL, correspondance sur la valeur (t_code_tva.int_VALUE). Cas du document
 * (DPCI et Ubipharm/Laborex : 18.0 / 0.0 / 9.0 ; Tedis : 18 / 0 / 9), puis 5 000 valeurs tirees au hasard (graine fixe)
 * : entier ecrit de plusieurs facons, taux non entier, texte, vide, negatif, au-dela de 100.
 * <p>
 * Regles : un taux entier connu donne le code de meme valeur, jamais un autre ; tout le reste donne null (TVA vide) ;
 * jamais 0 par defaut pour une valeur illisible.
 */
class TvaImportCoherenceTest {

    private static final long GRAINE = 20261203L;
    /* table de laborex_v1_db : 1 = TVA 0, 2 = TVA 18, 3 = TVA 9 */
    private static final Map<Integer, String> TABLE = new HashMap<>();

    static {
        TABLE.put(0, "1");
        TABLE.put(18, "2");
        TABLE.put(9, "3");
    }

    @Test
    @DisplayName("Cas du document : DPCI, Ubipharm/Laborex (18.0, 0.0, 9.0) et Tedis (18, 0, 9)")
    void casDuDocument() {
        assertEquals("2", TvaImport.codeTvaId("18.0", TABLE));
        assertEquals("1", TvaImport.codeTvaId("0.0", TABLE));
        assertEquals("3", TvaImport.codeTvaId("9.0", TABLE));
        assertEquals("2", TvaImport.codeTvaId("18", TABLE));
        assertEquals("1", TvaImport.codeTvaId("0", TABLE));
        assertEquals("3", TvaImport.codeTvaId("9", TABLE));
        assertEquals("2", TvaImport.codeTvaId(" 18,00 ", TABLE));
    }

    @Test
    @DisplayName("Valeur inconnue : TVA vide, jamais 0")
    void valeurInconnue() {
        for (String s : new String[] { null, "", "  ", "abc", "18.5", "-9", "5", "200", "TVA18", "18%", "NaN" }) {
            assertNull(TvaImport.codeTvaId(s, TABLE), "« " + s + " »");
        }
        assertNull(TvaImport.valeur("abc"));
        assertNull(TvaImport.taux("abc"));
        assertEquals(18.0, TvaImport.taux("18"));
    }

    @Test
    @DisplayName("5 000 valeurs tirees au hasard : la valeur decide, jamais l'id ni un defaut")
    void tirages() {
        Random r = new Random(GRAINE);
        for (int i = 0; i < 5000; i++) {
            int v = r.nextInt(130) - 10;
            String brut;
            switch (r.nextInt(5)) {
            case 0:
                brut = String.valueOf(v);
                break;
            case 1:
                brut = v + ".0";
                break;
            case 2:
                brut = " " + v + ",00 ";
                break;
            case 3:
                brut = String.format(Locale.ROOT, "%d.%d", v, 1 + r.nextInt(9)); // non entier
                break;
            default:
                brut = "x" + v;
                break;
            }
            boolean lisible = !brut.startsWith("x") && !brut.matches("-?\\d+\\.[1-9]");
            Integer attendu = lisible && v >= 0 && v <= 100 ? v : null;
            assertEquals(attendu, TvaImport.valeur(brut), brut);
            String id = TvaImport.codeTvaId(brut, TABLE);
            assertEquals(attendu == null ? null : TABLE.get(attendu), id, brut);
            if (id != null) {
                /* le code retenu a exactement la valeur lue */
                assertEquals(attendu,
                        TABLE.entrySet().stream().filter(e -> e.getValue().equals(id)).findFirst().get().getKey());
            }
        }
    }
}
