package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * Retour du 06/12 : emplacement « Default » (identifiant 1) choisi, la liste des ecarts sortait tous les emplacements.
 * Les modeles Jasper filtrent par LIKE ; la valeur passee doit retenir l'element choisi et lui seul, et tout quand rien
 * n'est choisi. Verifie sur des milliers de jeux d'identifiants tires au hasard (graine fixe), avec des identifiants
 * contenus dans d'autres (1 dans 15123121616562828484), des tirets bas et des pourcentages.
 */
class FiltreImpressionCoherenceTest {

    /** LIKE de MariaDB (echappement par antislash), sans tenir compte de la casse comme les identifiants numeriques */
    private static boolean like(String valeur, String motif) {
        StringBuilder re = new StringBuilder();
        for (int i = 0; i < motif.length(); i++) {
            char c = motif.charAt(i);
            if (c == '\\' && i + 1 < motif.length()) {
                re.append(Pattern.quote(String.valueOf(motif.charAt(++i))));
            } else if (c == '%') {
                re.append(".*");
            } else if (c == '_') {
                re.append('.');
            } else {
                re.append(Pattern.quote(String.valueOf(c)));
            }
        }
        return Pattern.compile(re.toString(), Pattern.DOTALL).matcher(valeur).matches();
    }

    private static String identifiant(Random r) {
        switch (r.nextInt(6)) {
        case 0:
            return String.valueOf(1 + r.nextInt(9));
        case 1:
            return String.valueOf(r.nextInt(1000));
        case 2:
            return "Z_" + r.nextInt(50);
        case 3:
            return "Z%" + r.nextInt(50);
        default:
            StringBuilder s = new StringBuilder();
            int n = 12 + r.nextInt(9);
            for (int i = 0; i < n; i++) {
                s.append(r.nextInt(10));
            }
            return s.toString();
        }
    }

    @Test
    void lElementChoisiEtLuiSeul() {
        Random r = new Random(20261206L);
        int cas = 0;
        for (int essai = 0; essai < 3000; essai++) {
            Set<String> ids = new LinkedHashSet<>();
            int n = 2 + r.nextInt(40);
            ids.add("1");
            while (ids.size() < n) {
                ids.add(identifiant(r));
            }
            List<String> liste = new ArrayList<>(ids);
            String choisi = liste.get(r.nextInt(liste.size()));
            String motif = FiltreImpression.motif(choisi);
            List<String> retenus = liste.stream().filter(x -> like(x, motif)).collect(Collectors.toList());
            assertEquals(List.of(choisi), retenus, "choisi " + choisi + ", motif " + motif + ", parmi " + liste);
            /* espaces autour de la valeur recue : meme element */
            assertEquals(List.of(choisi), liste.stream()
                    .filter(x -> like(x, FiltreImpression.motif(" " + choisi + " "))).collect(Collectors.toList()));
            cas++;
        }
        assertTrue(cas == 3000);
    }

    @Test
    void lIdentifiantUnNeRetientQueLui() {
        List<String> ids = List.of("1", "15123121616562828484", "14510223537039359655", "21", "10", "0");
        String motif = FiltreImpression.motif("1");
        assertEquals(List.of("1"), ids.stream().filter(x -> like(x, motif)).collect(Collectors.toList()));
    }

    @Test
    void rienDeChoisiRetientTout() {
        Random r = new Random(6122026L);
        for (String vide : new String[] { null, "", "   ", "%", "%%" }) {
            String motif = FiltreImpression.motif(vide);
            for (int essai = 0; essai < 500; essai++) {
                String id = identifiant(r);
                assertTrue(like(id, motif), "« " + vide + " » doit tout retenir, " + id + " exclu par " + motif);
            }
        }
    }
}
