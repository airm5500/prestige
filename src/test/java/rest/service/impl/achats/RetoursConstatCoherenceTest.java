package rest.service.impl.achats;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.achats.ConstatLivraisonService.Retour;

/**
 * Demande du 28/12, point 5 : corriger un constat garde les retours deja marques. Sur des milliers de cas (graine fixe)
 * : ni boite retournee perdue, ni creee, jamais plus que la quantite d'une ligne ; refus si et seulement si la
 * correction en perdrait.
 */
class RetoursConstatCoherenceTest {

    private static final String[] MOTIFS = { "ABIME", "PEREMPTION", "LIVRE_NON_FACTURE" };

    @Test
    void correctionSansPerteNiCreation() {
        Random r = new Random(28122026L);
        int refus = 0, acceptes = 0, partages = 0;
        for (int cas = 0; cas < 10000; cas++) {
            List<Retour> retours = new ArrayList<>();
            Map<String, Integer> marque = new HashMap<>();
            for (int i = r.nextInt(5); i > 0; i--) {
                String p = "p" + r.nextInt(3), m = MOTIFS[r.nextInt(3)];
                int n = 1 + r.nextInt(12);
                retours.add(new Retour(p, m, n, "le" + i, "par" + i));
                marque.merge(p + m, n, Integer::sum);
            }
            List<Object[]> lignes = new ArrayList<>();
            Map<String, Integer> place = new HashMap<>();
            for (int i = 1 + r.nextInt(8); i > 0; i--) {
                String p = "p" + r.nextInt(3), m = MOTIFS[r.nextInt(3)];
                int n = 1 + r.nextInt(20);
                lignes.add(new Object[] { p, "cip", "nom", n, m });
                place.merge(p + m, n, Integer::sum);
            }
            boolean perte = marque.entrySet().stream().anyMatch(e -> e.getValue() > place.getOrDefault(e.getKey(), 0));
            String motif = ConstatLivraisonService.retourPerdu(retours, lignes);
            assertEquals(perte, motif != null, "cas " + cas);
            if (perte) {
                refus++;
                continue;
            }
            acceptes++;
            Map<String, Integer> repris = new HashMap<>();
            for (Object[] l : lignes) {
                Retour x = ConstatLivraisonService.reprendre(retours, (String) l[0], (String) l[4], (Integer) l[3]);
                assertTrue(x.quantite >= 0 && x.quantite <= (Integer) l[3], "cas " + cas);
                assertEquals(x.quantite > 0, x.le != null && x.par != null, "date et auteur suivent la quantite");
                if (x.quantite > 0) {
                    partages += repris.containsKey("" + l[0] + l[4]) ? 1 : 0;
                    repris.merge("" + l[0] + l[4], x.quantite, Integer::sum);
                }
            }
            assertEquals(marque, repris, "cas " + cas);
        }
        assertTrue(refus > 500 && acceptes > 500 && partages > 20, refus + " " + acceptes + " " + partages);
    }

    @Test
    void etatDuConstat() {
        assertEquals("ANNULE", ConstatLivraisonService.etat(true, 5, 5));
        assertEquals("EN_ATTENTE", ConstatLivraisonService.etat(false, 5, 0));
        assertEquals("EN_ATTENTE", ConstatLivraisonService.etat(false, 5, 4));
        assertEquals("ENVOYE", ConstatLivraisonService.etat(false, 5, 5));
        assertEquals("EN_ATTENTE", ConstatLivraisonService.etat(false, 0, 0));
    }

    @Test
    void ligneRetireeOuReduite() {
        List<Retour> deux = List.of(new Retour("p", "ABIME", 2, "le", "par"));
        assertNotNull(ConstatLivraisonService.retourPerdu(deux, List.of()));
        assertNotNull(ConstatLivraisonService.retourPerdu(deux,
                List.<Object[]> of(new Object[] { "p", "", "", 1, "ABIME" })));
        assertNotNull(
                ConstatLivraisonService.retourPerdu(deux, List.<Object[]> of(new Object[] { "p", "", "", 9, "PRIX" })));
        assertNull(ConstatLivraisonService.retourPerdu(deux,
                List.<Object[]> of(new Object[] { "p", "", "", 2, "ABIME" })));
    }
}
