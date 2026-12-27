package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** Plan du 27/12, point 5 : CIP et EAN 13 proposes a la creation d'un produit depuis un BL. */
class CodesProduitCoherenceTest {

    private static void verifie(String cip, String ean, String principal, String... autres) {
        CodesProduit c = CodesProduit.de(principal, Arrays.asList(autres));
        assertEquals(cip + "/" + ean, c.getCip() + "/" + c.getEan());
    }

    @Test
    void casDesFichiersRecus() {
        verifie("8834934", "3000001235934", "3000001235934", "8834934");
        verifie("7934473", "3401079344731", "7934473", "3401079344731", "4046114010449");
        verifie("8560744", "3000000571248", "3000000571248", "3700763501079", "8560744");
        verifie("3000000571248", "3000000571248", "3000000571248", "3700763501079");
        verifie("7934473", "", "7934473");
        verifie("AB12", "", " AB12 ", "877917000221", null, "");
        assertEquals("", CodesProduit.de(null, null).getCip());
    }

    @Test
    void reglesSurDesMilliersDeLignes() {
        Random r = new Random(20261227L);
        int echanges = 0, sansCip = 0, eanTrouve = 0;
        for (int t = 0; t < 20000; t++) {
            List<String> tous = new ArrayList<>();
            int n = 1 + r.nextInt(6);
            for (int i = 0; i < n; i++) {
                int longueur = new int[] { 7, 13, 13, 7, 12, 8, 0 }[r.nextInt(7)];
                tous.add(r.ints(longueur, 0, 10).mapToObj(String::valueOf).collect(Collectors.joining()));
            }
            String p = tous.get(0);
            List<String> autres = tous.subList(1, n);
            CodesProduit c = CodesProduit.de(p, autres);
            assertTrue(tous.contains(c.getCip()), "le CIP vient de la ligne");
            assertTrue(c.getEan().isEmpty() || c.getEan().length() == 13 && tous.contains(c.getEan()));
            boolean cipAilleurs = autres.stream().anyMatch(x -> x.length() == 7);
            if (p.length() == 13) {
                assertEquals(p, c.getEan());
                assertEquals(cipAilleurs, c.getCip().length() == 7);
                echanges += cipAilleurs ? 1 : 0;
                sansCip += cipAilleurs ? 0 : 1;
            } else {
                assertEquals(p, c.getCip(), "un code qui n'est pas un EAN reste le CIP");
                assertEquals(autres.stream().anyMatch(x -> x.length() == 13), !c.getEan().isEmpty());
                eanTrouve += c.getEan().isEmpty() ? 0 : 1;
            }
        }
        assertTrue(echanges > 1000 && sansCip > 1000 && eanTrouve > 1000, echanges + "/" + sansCip + "/" + eanTrouve);
    }

    /** Vrais fichiers : aucune ligne qui porte un code de 7 chiffres ne propose un EAN comme CIP. */
    @Test
    void vraisFichiersUbipharm() throws Exception {
        int lignes = 0;
        try (Stream<Path> f = Files.list(Paths.get("src/test/resources/import-bl-ubipharm"))) {
            for (Path x : f.filter(y -> y.toString().endsWith(".csv")).collect(Collectors.toList())) {
                List<String> t = Files.readAllLines(x, StandardCharsets.ISO_8859_1);
                FormatUbipharm d = FormatUbipharm.lire(Arrays.asList(t.get(0).split(";", -1)),
                        x.getFileName().toString());
                for (String l : t.subList(1, t.size())) {
                    if (l.trim().isEmpty()) {
                        continue;
                    }
                    List<String> c = d.colonnes(Arrays.asList(l.split(";", -1)));
                    CodesProduit k = CodesProduit.de(c.get(3), CodesContradictoires.autresCodes(c, 12, 5, c.get(3)));
                    boolean cip = Stream.concat(Stream.of(c.get(3)), c.subList(12, c.size()).stream())
                            .anyMatch(y -> y.trim().matches("[0-9]{7}"));
                    assertEquals(cip, k.getCip().length() == 7, l);
                    lignes++;
                }
            }
        }
        assertTrue(lignes > 3, "lignes lues : " + lignes);
        assertEquals(Collections.emptyList(), CodesContradictoires.autresCodes(null, 12, 5, ""));
    }
}
