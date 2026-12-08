package util.interactions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Lecture du texte libre Mayite (decisions du 08/12). Cas ecrits a la main, puis 3 000 textes tires avec une graine
 * fixe : phrases avec ou sans cible, accents et majuscules varies, pluriels, separateurs varies, mots de gravite, cible
 * repetee avec des gravites differentes, substance du produit citee : les couples trouves sont exactement ceux du
 * calcul attendu, avec la plus grave gravite par cible.
 */
class TexteInteractionsTest {

    static Map<String, String[]> connus() {
        Map<String, String[]> m = new LinkedHashMap<>();
        m.put("ains", new String[] { "CLASSE", "AINS" });
        m.put("anticoagulants oraux", new String[] { "CLASSE", "Anticoagulants oraux" });
        m.put("warfarine", new String[] { "DCI", "Warfarine" });
        m.put("ibuprofene", new String[] { "DCI", "Ibuprofène" });
        m.put("sulfate ferreux", new String[] { "DCI", "Sulfate ferreux" });
        m.put("methotrexate", new String[] { "DCI", "Méthotrexate" });
        m.put("iec", new String[] { "CLASSE", "IEC" });
        m.put("fluoroquinolone", new String[] { "CLASSE", "Fluoroquinolones" });
        return m;
    }

    @Test
    void casEcritsALaMain() {
        String t = "Contre-indications : insuffisance hépatique sévère, enfant < 12 ans.\n"
                + "Association contre-indiquée avec le MÉTHOTREXATE ; association déconseillée avec les AINS.\n"
                + "Précaution d'emploi : anticoagulants oraux (surveiller l'INR). Ibuprofène : voir AINS.\n"
                + "Les fluoroquinolones : prendre à distance. Le fer, les vitamines.";
        List<TexteInteractions.Trouve> r = TexteInteractions.lire(t, Set.of("ibuprofene"), connus());
        Map<String, Integer> g = new HashMap<>();
        r.forEach(x -> g.put(x.cle, x.gravite));
        assertEquals(Map.of("methotrexate", 4, "ains", 3, "anticoagulants oraux", 2, "fluoroquinolone", 1), g);
        assertTrue(
                r.stream().allMatch(x -> !x.extrait.isEmpty() && x.extrait.length() <= TexteInteractions.EXTRAIT_MAX));
        assertEquals("Association contre-indiquée avec le MÉTHOTREXATE", r.get(0).extrait);
        // « iec » ne se reconnait pas au milieu d'un mot (« associé », « spécifique »)
        assertTrue(TexteInteractions.lire("Spécifique, associée à rien", Set.of(), connus()).isEmpty());
        assertTrue(TexteInteractions.lire(null, Set.of(), connus()).isEmpty());
        assertTrue(TexteInteractions.rubriqueInteractions("Contre indications et Interactions"));
        assertTrue(!TexteInteractions.rubriqueInteractions("Posologie"));
    }

    @Test
    void textesTiresAuHasard() {
        Map<String, String[]> connus = connus();
        List<String> cles = new ArrayList<>(connus.keySet());
        String[][] ecritures = { { "ains", "AINS", "Ains", "A.I.N.S" },
                { "anticoagulants oraux", "Anticoagulants Oraux", "ANTICOAGULANT ORAL" },
                { "warfarine", "Warfarine", "WARFARINE" }, { "ibuprofene", "ibuprofène", "IBUPROFÈNE" },
                { "sulfate ferreux", "Sulfate Ferreux", "sulfates ferreux" },
                { "methotrexate", "méthotrexate", "Méthotrexate" }, { "iec", "IEC", "IEC" },
                { "fluoroquinolone", "fluoroquinolones", "Fluoroquinolone" } };
        String[][] gravites = { { "1", "À prendre en compte avec", "Associé à", "Interaction avec" },
                { "2", "Précaution d'emploi avec", "Prudence avec", "Surveiller si" },
                { "3", "Association déconseillée :", "Déconseillé avec" },
                { "4", "Contre-indiqué avec", "CONTRE-INDICATION :", "Association contre indiquée" } };
        String[] seps = { ".\n", ". ", " ; ", "\n" };
        Random h = new Random(20261208L);
        int trouves = 0, repetes = 0;
        for (int n = 0; n < 3000; n++) {
            String propre = h.nextInt(3) == 0 ? cles.get(h.nextInt(cles.size())) : "";
            StringBuilder t = new StringBuilder();
            Map<String, Integer> attendu = new LinkedHashMap<>();
            int np = h.nextInt(7);
            for (int p = 0; p < np; p++) {
                String[] gr = gravites[h.nextInt(gravites.length)];
                int g = Integer.parseInt(gr[0]);
                StringBuilder ph = new StringBuilder(gr[1 + h.nextInt(gr.length - 1)]).append(' ');
                int nc = h.nextInt(3);
                for (int c = 0; c < nc; c++) {
                    int i = h.nextInt(ecritures.length);
                    String[] e = ecritures[i];
                    String ecrit = e[1 + h.nextInt(e.length - 1)];
                    if (ecrit.equals("A.I.N.S") || ecrit.equals("ANTICOAGULANT ORAL")) {
                        ph.append(c > 0 ? ", " : "").append(ecrit); // ecritures non reconnues (sans couple)
                        continue;
                    }
                    ph.append(c > 0 ? ", " : "").append(ecrit);
                    if (!e[0].equals(propre)) {
                        if (attendu.containsKey(e[0])) {
                            repetes++;
                        }
                        attendu.merge(e[0], g, Math::max);
                    }
                }
                ph.append(" (texte ").append(h.nextInt(100)).append(")");
                t.append(ph).append(seps[h.nextInt(seps.length)]);
            }
            List<TexteInteractions.Trouve> r = TexteInteractions.lire(t.toString(),
                    propre.isEmpty() ? Set.of() : Set.of(propre), connus);
            Map<String, Integer> obtenu = new LinkedHashMap<>();
            for (TexteInteractions.Trouve x : r) {
                obtenu.put(x.cle, x.gravite);
                assertEquals(connus.get(x.cle)[0], x.type);
                assertTrue(InteractionsLocales.cle(x.extrait).length() > 0);
            }
            assertEquals(attendu, obtenu, "texte " + n + " : " + t);
            trouves += obtenu.size();
        }
        assertTrue(trouves > 3000 && repetes > 500, trouves + " couples, " + repetes + " cibles repetees");
    }
}
