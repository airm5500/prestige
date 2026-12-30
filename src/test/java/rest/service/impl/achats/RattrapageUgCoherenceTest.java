package rest.service.impl.achats;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.PmpReception;

/** Rattrapage des UG : prix moyen, annulation et refus, sur des cas tires au hasard (graine fixe). */
class RattrapageUgCoherenceTest {

    /** Rattraper des UG juste apres l'entree donne le prix moyen de l'entree faite avec elles. */
    @Test
    void memePrixMoyenQuUneEntreeCorrecte() {
        Random h = new Random(20261230);
        for (int i = 0; i < 50000; i++) {
            int stock = h.nextInt(300), payees = 1 + h.nextInt(200), deja = h.nextInt(5), n = 1 + h.nextInt(60);
            int prix = 1 + h.nextInt(40000), pmp = 1 + h.nextInt(40000);
            double sans = PmpReception.calculer(stock, pmp, payees + deja, deja, prix);
            double attendu = PmpReception.calculer(stock, pmp, payees + deja + n, deja + n, prix);
            int apresEntree = stock + payees + deja;
            double r = RattrapageUg.pmp(apresEntree, sans, n, payees, deja + n, prix);
            assertEquals(attendu, r, 1.0, "stock " + stock + " payees " + payees + " n " + n);
            assertTrue(r >= 0 && r <= sans, "des boites gratuites ne renchérissent jamais le stock");
        }
    }

    /** Boites deja comptees : le stock ne change pas, sa valeur baisse du cout des UG. */
    @Test
    void dejaComptees() {
        Random h = new Random(3);
        for (int i = 0; i < 20000; i++) {
            int stock = 2 + h.nextInt(300), n = 1 + h.nextInt(stock - 1), pmp = 1 + h.nextInt(40000);
            assertEquals((double) (stock - n) * pmp / stock, RattrapageUg.pmp(stock - n, pmp, n, 50, n, pmp), 0.51);
        }
    }

    @Test
    void stockVideLePrixVientDeLaLigne() {
        assertEquals(1000, RattrapageUg.pmp(0, 1200, 2, 10, 2, 1200));
        assertEquals(1000, RattrapageUg.pmp(-3, 1200, 2, 10, 2, 1200));
        assertEquals(1200, RattrapageUg.pmp(0, 1200, 2, 0, 2, 1200), "ligne tout en UG : prix moyen garde, jamais 0");
    }

    /**
     * Rattrapage, puis entrees a d'autres prix, ventes et autres rattrapages : l'annuler donne le prix moyen d'un
     * produit temoin qui a tout eu sauf lui.
     */
    @Test
    void annulerCommeSansLeRattrapage() {
        Random h = new Random(7);
        for (int i = 0; i < 30000; i++) {
            int stock = 5 + h.nextInt(200), n = 1 + h.nextInt(60);
            boolean comptees = h.nextInt(4) == 0 && n < stock;
            double pmp = 3000 + h.nextInt(20000);
            double avec = RattrapageUg.pmp(comptees ? stock - n : stock, pmp, n, 10, n, (int) pmp);
            double temoin = pmp;
            double avant = pmp;
            double apres = avec;
            int retirees = comptees ? 0 : n;
            int rayon = stock + retirees;
            List<RattrapageUg.Suite> suites = new ArrayList<>();
            for (int k = h.nextInt(5); k > 0; k--) {
                rayon -= h.nextInt(rayon - retirees);
                int genre = h.nextInt(3), q = 1 + h.nextInt(80), prix = 3000 + h.nextInt(20000);
                if (genre == 0) {
                    int ug = h.nextInt(q + 1);
                    suites.add(RattrapageUg.Suite.entree(rayon, q, ug, prix));
                    avec = PmpReception.calculer(rayon, avec, q, ug, prix);
                    temoin = PmpReception.calculer(rayon - retirees, temoin, q, ug, prix);
                    rayon += q;
                } else if (genre == 1) {
                    int prevu = 3000 + h.nextInt(20000);
                    suites.add(RattrapageUg.Suite.facture(rayon, q, prevu, prix));
                    avec = LivreNonFacture.prixMoyenApres(rayon, avec, q, prevu, prix);
                    temoin = LivreNonFacture.prixMoyenApres(rayon - retirees, temoin, q, prevu, prix);
                } else {
                    boolean seul = h.nextBoolean();
                    int payees = h.nextInt(30), ug = q + h.nextInt(5), horsUg = rayon - (seul ? q : 0);
                    suites.add(RattrapageUg.Suite.rattrapage("r", horsUg, q, payees, ug + n, ug, prix));
                    avec = RattrapageUg.pmp(horsUg, avec, q, payees, ug + n, prix);
                    temoin = RattrapageUg.pmp(horsUg - retirees, temoin, q, payees, ug, prix);
                    rayon += seul ? 0 : q;
                }
            }
            assertEquals(temoin, RattrapageUg.pmpAnnule(avec, avant, apres, retirees, suites), "cas " + i);
        }
    }

    /** Stock 100 a 1 000, 100 UG, 100 boites a 2 000 : sans les UG, 1 500. */
    @Test
    void receptionEntreTemps() {
        assertEquals(1500,
                RattrapageUg.pmpAnnule(1000, 1000, 500, 100, List.of(RattrapageUg.Suite.entree(200, 100, 0, 2000))));
        assertEquals(1000, RattrapageUg.pmpAnnule(667, 1030, 687, 5, List.of()), 1,
                "facture annulee entre-temps : le rapport des UG reste juste");
        assertEquals(800,
                RattrapageUg.pmpAnnule(450, 1000, 500, 100,
                        List.of(RattrapageUg.Suite.rattrapage("b", 180, 20, 50, 20, 20, 1000))),
                "puis 20 UG deja comptees");
        assertEquals(1030,
                RattrapageUg.pmpAnnule(530, 1000, 500, 0, List.of(RattrapageUg.Suite.facture(10, 10, 1000, 1030))),
                "deja comptees, puis facture");
        assertEquals(500, RattrapageUg.pmpAnnule(222, 1000, 667, 5,
                List.of(RattrapageUg.Suite.rattrapage("b", 5, 10, 10, 15, 10, 1000))), "stock hors UG nul");
    }

    @Test
    void refusDeSaisie() {
        assertNotNull(RattrapageUg.refus(0, null, true, 10, 0));
        assertNotNull(RattrapageUg.refus(-2, null, true, 10, 0));
        assertNotNull(RattrapageUg.refus(10000, null, true, 10, 0));
        assertNull(RattrapageUg.refus(5, null, null, 0, 0), "rien compte depuis : ajoutees au stock");
        assertNotNull(RattrapageUg.refus(5, "Inventaire du 12/12/2026", null, 100, 0), "choix obligatoire");
        assertNull(RattrapageUg.refus(5, "Inventaire du 12/12/2026", true, 0, 0));
        assertNull(RattrapageUg.refus(5, "Inventaire du 12/12/2026", false, 5, 0));
        assertNotNull(RattrapageUg.refus(5, "Inventaire du 12/12/2026", false, 5, 1), "plus d'UG que de boites");
    }

    @Test
    void refusDAnnulation() {
        assertNull(RattrapageUg.refusAnnulation(3, true, 3, 3, 13, 3, 10));
        assertNotNull(RattrapageUg.refusAnnulation(3, true, 3, 2, 13, 3, 0), "UG deja vendues");
        assertNotNull(RattrapageUg.refusAnnulation(3, true, 2, 3, 13, 3, 0), "rayon insuffisant");
        assertNull(RattrapageUg.refusAnnulation(3, false, 0, 3, 13, 3, 0), "stock inchange : le rayon ne compte pas");
        assertNotNull(RattrapageUg.refusAnnulation(3, true, 9, 3, 13, 3, 11), "UG deja retournees");
    }
}
