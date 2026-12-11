package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 08/12, point 4 : regles d'une MAJ rapide de la reserve, sur des dizaines de milliers de cas tires au hasard
 * (graine fixe) : le total rayon + reserve est toujours atteint, jamais depasse ; aucun stock negatif ; la quantite
 * deplacee est l'ecart du rayon, dans le bon sens ; un stock bouge depuis l'affichage est refuse ; saisir le rayon ou
 * la reserve donne le meme resultat que saisir les deux.
 */
class MajRapideReserveCoherenceTest {

    private static final long GRAINE = 20261208L;
    private static final int CAS = 50000;

    @Test
    void casConnus() {
        MajRapideReserve.Resultat r = MajRapideReserve.calculer(4, 10, 4, 10, 9, null);
        assertTrue(r.accepte());
        assertTrue(r.versRayon);
        assertEquals(5, r.quantite);
        assertEquals(9, r.rayonApres);
        assertEquals(5, r.reserveApres);

        r = MajRapideReserve.calculer(4, 10, 4, 10, null, 14);
        assertTrue(r.accepte());
        assertFalse(r.versRayon);
        assertEquals(4, r.quantite);
        assertEquals(0, r.rayonApres);

        r = MajRapideReserve.calculer(4, 10, 4, 10, 7, 7);
        assertTrue(r.accepte());
        assertEquals(3, r.quantite);

        // total depasse, deux valeurs qui ne font pas le total, rien saisi, rien a changer, stock bouge, negatif
        assertNotNull(MajRapideReserve.calculer(4, 10, 4, 10, 15, null).refus);
        assertNotNull(MajRapideReserve.calculer(4, 10, 4, 10, null, 15).refus);
        assertNotNull(MajRapideReserve.calculer(4, 10, 4, 10, 7, 8).refus);
        assertNotNull(MajRapideReserve.calculer(4, 10, 4, 10, null, null).refus);
        assertNotNull(MajRapideReserve.calculer(4, 10, 4, 10, 4, null).refus);
        assertNotNull(MajRapideReserve.calculer(5, 10, 4, 10, 9, null).refus);
        assertNotNull(MajRapideReserve.calculer(4, 9, 4, 10, 9, null).refus);
        assertNotNull(MajRapideReserve.calculer(4, 10, 4, 10, -1, null).refus);
        assertNotNull(MajRapideReserve.calculer(null, null, -2, 10, 3, null).refus);
        // produit vide : rien a repartir
        assertNotNull(MajRapideReserve.calculer(0, 0, 0, 0, 0, null).refus);
        assertTrue(MajRapideReserve.calculer(0, 1, 0, 1, 1, null).accepte());
    }

    @Test
    void reglesSurCinquanteMilleCas() {
        Random r = new Random(GRAINE);
        int acceptes = 0;
        int refuses = 0;
        for (int i = 0; i < CAS; i++) {
            int rayon = r.nextInt(5) == 0 ? 0 : r.nextInt(200);
            int reserve = r.nextInt(5) == 0 ? 0 : r.nextInt(200);
            int total = rayon + reserve;
            // vu = actuel le plus souvent ; parfois une vente est passee entre-temps
            boolean bouge = r.nextInt(10) == 0;
            int rayonVu = bouge ? rayon + 1 + r.nextInt(3) : rayon;
            Integer rayonCible = r.nextInt(3) == 0 ? null : r.nextInt(total + 20) - 5;
            Integer reserveCible = rayonCible == null || r.nextInt(3) == 0 ? (Integer) (r.nextInt(total + 20) - 5)
                    : null;
            if (rayonCible != null && reserveCible != null && r.nextBoolean()) {
                reserveCible = total - rayonCible; // les deux saisis, coherents
            }
            MajRapideReserve.Resultat res = MajRapideReserve.calculer(rayonVu, reserve, rayon, reserve, rayonCible,
                    reserveCible);
            String cas = "cas " + i + " rayon=" + rayon + " reserve=" + reserve + " vu=" + rayonVu + " cible="
                    + rayonCible + "/" + reserveCible;
            if (!res.accepte()) {
                refuses++;
                assertNotNull(res.refus, cas);
                continue;
            }
            acceptes++;
            // total atteint, jamais depasse ; jamais negatif
            assertEquals(total, res.rayonApres + res.reserveApres, cas);
            assertTrue(res.rayonApres >= 0 && res.reserveApres >= 0, cas);
            // quantite = ecart du rayon, dans le bon sens, jamais nulle
            assertTrue(res.quantite > 0, cas);
            assertEquals(Math.abs(res.rayonApres - rayon), res.quantite, cas);
            assertEquals(res.rayonApres > rayon, res.versRayon, cas);
            assertEquals(reserve - (res.versRayon ? res.quantite : -res.quantite), res.reserveApres, cas);
            // la valeur saisie est respectee
            if (rayonCible != null) {
                assertEquals((int) rayonCible, res.rayonApres, cas);
            }
            if (reserveCible != null) {
                assertEquals((int) reserveCible, res.reserveApres, cas);
            }
            // saisir le rayon seul, la reserve seule ou les deux : meme resultat
            MajRapideReserve.Resultat parRayon = MajRapideReserve.calculer(rayon, reserve, rayon, reserve,
                    res.rayonApres, null);
            MajRapideReserve.Resultat parReserve = MajRapideReserve.calculer(rayon, reserve, rayon, reserve, null,
                    res.reserveApres);
            assertEquals(res.rayonApres, parRayon.rayonApres, cas);
            assertEquals(res.rayonApres, parReserve.rayonApres, cas);
            assertEquals(res.quantite, parReserve.quantite, cas);
        }
        assertTrue(acceptes > CAS / 5, "assez de cas acceptes : " + acceptes);
        assertTrue(refuses > CAS / 10, "assez de cas refuses : " + refuses);
    }

    /** Contre-verification Codex, point 3 : sans les valeurs vues, le controle du stock bouge serait contourne. */
    @Test
    void lesValeursVuesSontObligatoires() {
        assertNotNull(MajRapideReserve.calculer(null, 10, 3, 10, 9, null).refus);
        assertNotNull(MajRapideReserve.calculer(4, null, 4, 9, 9, null).refus);
        assertNotNull(MajRapideReserve.calculer(null, null, 4, 10, 7, 7).refus);
    }

    @Test
    void unStockBougeDepuisLAffichageEstToujoursRefuse() {
        Random r = new Random(GRAINE + 1);
        for (int i = 0; i < 10000; i++) {
            int rayon = r.nextInt(100);
            int reserve = r.nextInt(100);
            int ecart = 1 + r.nextInt(5);
            MajRapideReserve.Resultat a = MajRapideReserve.calculer(rayon + ecart, reserve, rayon, reserve, 0, null);
            MajRapideReserve.Resultat b = MajRapideReserve.calculer(rayon, reserve + ecart, rayon, reserve, 0, null);
            assertFalse(a.accepte(), "rayon vu " + (rayon + ecart) + " / actuel " + rayon);
            assertFalse(b.accepte(), "reserve vue " + (reserve + ecart) + " / actuelle " + reserve);
            assertTrue(a.refus.contains("a changé"), a.refus);
        }
        assertNull(MajRapideReserve.calculer(3, 3, 3, 3, 0, null).refus);
    }
}
