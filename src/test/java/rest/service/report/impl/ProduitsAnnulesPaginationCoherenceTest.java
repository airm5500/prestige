package rest.service.report.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Lenteurs du 29/11, produits vendus annules : le nombre, chaque page et l'edition viennent maintenant d'une seule
 * lecture (avant : une requete de comptage puis une requete par page). Regles verifiees sur des milliers de listes et
 * de tailles de page tirees au hasard (graine fixe) : les pages mises bout a bout redonnent la liste entiere, dans
 * l'ordre, sans ligne en double ni perdue ; aucune page ne depasse la taille demandee ; une page au-dela de la fin est
 * vide ; l'edition (toutes les lignes) est la liste entiere ; une taille 0 rend tout, comme l'ancien setMaxResults(0).
 */
class ProduitsAnnulesPaginationCoherenceTest {

    private static final long GRAINE = 20261129L;
    private static final int CAS = 5000;

    @Test
    void lesPagesRecomposentLaListe() {
        Random r = new Random(GRAINE);
        for (int c = 0; c < CAS; c++) {
            int n = r.nextInt(10) == 0 ? 0 : r.nextInt(400);
            List<Integer> lignes = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                lignes.add(i);
            }
            int taille = 1 + r.nextInt(60);
            List<Integer> recomposee = new ArrayList<>();
            Set<Integer> vues = new HashSet<>();
            for (int debut = 0; debut < n; debut += taille) {
                List<Integer> page = StatistiqueProduitServiceImpl.page(lignes, debut, taille, false);
                assertTrue(page.size() <= taille, "page trop longue");
                assertTrue(!page.isEmpty(), "page vide avant la fin");
                for (Integer x : page) {
                    assertTrue(vues.add(x), "ligne " + x + " en double");
                }
                recomposee.addAll(page);
            }
            assertEquals(lignes, recomposee, "liste " + n + " lignes, pages de " + taille);
            assertEquals(0, StatistiqueProduitServiceImpl.page(lignes, n + r.nextInt(50), taille, false).size());
            assertEquals(lignes, StatistiqueProduitServiceImpl.page(lignes, r.nextInt(50), taille, true));
            assertEquals(lignes, StatistiqueProduitServiceImpl.page(lignes, 0, 0, false));
        }
    }
}
