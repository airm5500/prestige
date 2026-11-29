package rest.service.report.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/**
 * J28-6 : la vente annuelle par produit lit la page et le nombre de produits en une seule requete (colonne
 * {@code total} = COUNT(*) OVER (), la meme sur chaque ligne de la page). Regles verifiees sur des milliers de cas
 * tires au hasard (graine fixe) : le total rendu est toujours le nombre de produits de l'etat ; le comptage a part
 * n'est lu qu'au-dela de la derniere page ; les pages mises bout a bout redonnent chaque produit une fois, dans l'ordre
 * ; jamais de total negatif. Le choix « Tous » des rayons (ALL) ne filtre pas.
 */
public class VenteAnnuelleTotalCoherenceTest {

    private static final long GRAINE = 20261129L;
    private static final int CAS = 20_000;

    /** Une ligne de la requete : produit et colonne total. */
    private static final class Ligne {
        final int produit;
        final Long total;

        Ligne(int produit, Long total) {
            this.produit = produit;
            this.total = total;
        }
    }

    /** Ce que rend la requete pour (start, limit) : la tranche, chaque ligne portant le nombre de groupes. */
    private static List<Ligne> requete(int produits, int start, int limit) {
        List<Ligne> page = new ArrayList<>();
        for (int i = start; i < Math.min(produits, start + limit); i++) {
            page.add(new Ligne(i, (long) produits));
        }
        return page;
    }

    @Test
    public void totalEtPagesConformesAuNombreDeProduits() {
        Random r = new Random(GRAINE);
        int auDela = 0, vides = 0;
        for (int c = 0; c < CAS; c++) {
            int produits = r.nextInt(10) == 0 ? 0 : r.nextInt(r.nextBoolean() ? 30 : 8000);
            int limit = new int[] { 1, 10, 20, 25, 50, 100 }[r.nextInt(6)];
            /* nombre lu a part : celui du moment, qui peut avoir change entre deux clics */
            int maintenant = Math.max(0, produits - r.nextInt(3));
            AtomicInteger comptages = new AtomicInteger();
            List<Integer> vus = new ArrayList<>();
            int pages = (produits + limit - 1) / limit + 1; // une page au-dela de la derniere
            for (int pg = 0; pg < pages && pg < 400; pg++) {
                int start = pg * limit;
                List<Ligne> page = requete(produits, start, limit);
                long t = StatistiqueProduitServiceImpl.total(page, l -> l.total, start, () -> {
                    comptages.incrementAndGet();
                    return maintenant;
                });
                assertTrue(t >= 0, "jamais negatif");
                assertTrue(page.size() <= limit, "page bornee par la limite");
                if (!page.isEmpty()) {
                    assertEquals(produits, t, "total = nombre de produits (" + produits + ", page " + pg + ")");
                } else if (start == 0) {
                    vides++;
                    assertEquals(0, t, "etat vide : 0");
                } else {
                    auDela++;
                    assertEquals(maintenant, t, "au-dela de la derniere page : comptage du moment");
                }
                page.forEach(l -> vus.add(l.produit));
            }
            long attendus = Math.min(produits, 400L * limit);
            assertEquals(attendus, vus.size(), "chaque produit une fois");
            Set<Integer> uniques = new HashSet<>(vus);
            assertEquals(vus.size(), uniques.size(), "aucun doublon d'une page a l'autre");
            for (int i = 0; i < vus.size(); i++) {
                assertEquals(i, (int) vus.get(i), "ordre conserve");
            }
            assertTrue(comptages.get() <= 1, "comptage a part lu au plus une fois (page au-dela de la derniere)");
        }
        assertTrue(auDela > CAS / 4 && vides > CAS / 50, "cas varies : " + auDela + " / " + vides);
    }

    @Test
    public void totalAbsentDeLaLigne() {
        List<Ligne> page = new ArrayList<>();
        page.add(new Ligne(1, null));
        page.add(new Ligne(2, null));
        assertEquals(2, StatistiqueProduitServiceImpl.total(page, l -> l.total, 0, () -> 99));
        assertEquals(0, StatistiqueProduitServiceImpl.total(null, (Ligne l) -> l.total, 0, () -> 99));
    }

    @Test
    public void rayonTousNeFiltrePas() {
        for (String tous : new String[] { null, "", " ", "ALL", "all", " ALL " }) {
            assertFalse(StatistiqueProduitServiceImpl.filtreRayon(tous), "aucun filtre pour « " + tous + " »");
        }
        for (String rayon : new String[] { "15102912", "1", "ALLEE-3" }) {
            assertTrue(StatistiqueProduitServiceImpl.filtreRayon(rayon), "filtre pour " + rayon);
        }
    }
}
