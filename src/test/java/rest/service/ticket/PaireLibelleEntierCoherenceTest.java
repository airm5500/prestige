package rest.service.ticket;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * Retour du 04/12 (ticket monnaie imprime) : la ligne « Nature » s'imprimait « Natur » / « e », la valeur « Monnaie
 * restant due, ce document n'est pas une facture » ne laissant presque plus de place au libelle.
 * <p>
 * Regles d'une paire libelle / valeur :
 * <ul>
 * <li>aucun mot du libelle n'est coupe au milieu (sauf un mot plus large que tout le rouleau) ;</li>
 * <li>rien n'est perdu ni deplace : les lignes de gauche redonnent le libelle, celles de droite la valeur ;</li>
 * <li>chaque ligne tient dans la largeur ;</li>
 * <li>quand le libelle tient dans la place laissee par la valeur, la disposition ne change pas (non-regression) ;</li>
 * <li>libelle et valeur courts : une seule ligne.</li>
 * </ul>
 * 5 000 tirages, graine fixe, plus le cas reel du ticket monnaie.
 */
class PaireLibelleEntierCoherenceTest {

    private static final String[] MOTS = { "Nature", "Monnaie", "restant", "due,", "ce", "document", "n'est", "pas",
            "une", "facture", "Espèces", "reçues", "Ticket", "monnaie", "n°", "Code", "de", "contrôle", "Vente", "Mode",
            "Compte", "Bénéficiaire", "RÈGLEMENT", "DIFFÉRÉ", "TM2612040002", "261204_00008", "5 000 F", "3 730 F",
            "730", "F", "CFA", "Opération", "exceptionnellement", "remboursement" };

    private static String phrase(Random r, int min, int max) {
        int n = min + r.nextInt(max - min + 1);
        List<String> m = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            m.add(MOTS[r.nextInt(MOTS.length)]);
        }
        return String.join(" ", m);
    }

    private static String joindre(List<String[]> lignes, int c) {
        return lignes.stream().map(x -> x[c]).filter(x -> !x.isEmpty()).collect(Collectors.joining(" "));
    }

    private static void verifier(String g, String d, double l) {
        List<String[]> lignes = RenduTicket.dispositionPour(g, d, l);
        String cas = "[" + g + "] / [" + d + "] l=" + l + " -> "
                + lignes.stream().map(Arrays::toString).collect(Collectors.joining(" | "));
        assertTrue(!lignes.isEmpty(), cas);
        // rien n'est perdu : gauche puis droite redonnent libelle et valeur (espaces normalises)
        assertEquals(g.trim().replaceAll("\\s+", " "), joindre(lignes, 0).replaceAll("\\s+", " "), cas);
        assertEquals(d.trim().replaceAll("\\s+", " "), joindre(lignes, 1).replaceAll("\\s+", " "), cas);
        // aucun mot du libelle coupe (sauf mot plus large que le rouleau)
        List<String> morceaux = new ArrayList<>();
        for (String[] x : lignes) {
            if (!x[0].isEmpty()) {
                morceaux.addAll(Arrays.asList(x[0].trim().split(" ")));
            }
        }
        for (String mot : g.trim().split("\\s+")) {
            if (RenduTicket.largeurPour(mot) <= l) {
                assertTrue(morceaux.contains(mot), "mot coupe « " + mot + " » " + cas);
            }
        }
        // chaque ligne tient (valeur seule plus large que le rouleau exceptee)
        for (String[] x : lignes) {
            int w = RenduTicket.largeurPour(x[0]) + (x[1].isEmpty() ? 0 : RenduTicket.largeurPour(x[1]))
                    + (x[0].isEmpty() || x[1].isEmpty() ? 0 : 6);
            boolean motGeant = Arrays.stream((x[0] + " " + x[1]).trim().split(" "))
                    .anyMatch(m -> RenduTicket.largeurPour(m) > l);
            assertTrue(motGeant || w <= l + 0.5, "ligne trop large " + Arrays.toString(x) + " " + cas);
        }
        // non-regression : si chaque mot du libelle tient dans la place laissee par la valeur et que la valeur ne
        // chevauche pas la fin du libelle, disposition d'avant
        double place = Math.max(20, l - RenduTicket.largeurPour(d) - 6);
        List<String> avant = RenduTicket.couperPour(g, place);
        boolean tient = Arrays.stream(g.trim().split("\\s+")).allMatch(m -> RenduTicket.largeurPour(m) <= place)
                && RenduTicket.largeurPour(avant.get(avant.size() - 1)) + 6 + RenduTicket.largeurPour(d) <= l + 0.5;
        if (tient || d.isEmpty()) {
            assertEquals(avant.size(), lignes.size(), cas);
            for (int i = 0; i < avant.size(); i++) {
                assertEquals(avant.get(i), lignes.get(i)[0], cas);
                assertEquals(i == avant.size() - 1 ? d : "", lignes.get(i)[1], cas);
            }
        }
        // court : une ligne
        if (RenduTicket.largeurPour(g) + 6 + RenduTicket.largeurPour(d) <= l) {
            assertEquals(1, lignes.size(), cas);
        }
    }

    @Test
    void natureDuTicketMonnaie() {
        for (double l : new double[] { 136, 180, 204, 230 }) {
            List<String[]> lignes = RenduTicket.dispositionPour("Nature",
                    "Monnaie restant due, ce document n'est pas une facture", l);
            assertEquals("Nature", lignes.get(0)[0], "l=" + l);
            verifier("Nature", "Monnaie restant due, ce document n'est pas une facture", l);
        }
        // les autres lignes du ticket restent sur une ligne
        for (String[] p : new String[][] { { "Ticket monnaie n°", "TM2612040002" }, { "Code de contrôle", "5922" },
                { "Vente", "261204_00008" }, { "Espèces reçues", "5 000 F" }, { "Monnaie due", "3 730 F" },
                { "Monnaie remise", "3 000 F" } }) {
            assertEquals(1, RenduTicket.dispositionPour(p[0], p[1], 204).size(), Arrays.toString(p));
        }
    }

    @Test
    void tiragesAuHasard() {
        Random r = new Random(20261204L);
        for (int i = 0; i < 5000; i++) {
            String g = phrase(r, 1, 4);
            String d = r.nextInt(10) == 0 ? "" : phrase(r, 1, 9);
            double l = 110 + r.nextInt(160);
            verifier(g, d, l);
        }
    }
}
