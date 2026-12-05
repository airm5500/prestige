package rest.service.impl.details;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.details.ControleDeconditionnement.Donnees;

/**
 * Gestion des details, lot 5 : controles d'un deconditionnement, sur 50 000 cas tires au hasard (graine fixe). Regles :
 * accepte si et seulement si 1 &le; boites &le; plafond, detail et boite trouves, contenance &gt; 1, deux stocks
 * presents et stock boite &ge; boites ; alors boite apres = avant - k (jamais negatif), detail apres = avant + k x
 * contenance, et les unites sont conservees (boites x contenance + detail, avant = apres). Refuse : une cause en clair,
 * toujours.
 */
class ControleDeconditionnementCoherenceTest {

    @Test
    void cinquanteMilleCas() {
        Random r = new Random(20261205L);
        int acceptes = 0, refuses = 0, insuffisants = 0;
        for (int i = 0; i < 50_000; i++) {
            Integer boites = r.nextInt(20) == 0 ? (r.nextBoolean() ? (Integer) null : Integer.valueOf(-r.nextInt(5)))
                    : Integer.valueOf(1 + r.nextInt(r.nextBoolean() ? 10 : 2_000));
            boolean detailTrouve = r.nextInt(50) != 0, estDetail = r.nextInt(50) != 0,
                    boiteTrouvee = r.nextInt(50) != 0;
            Integer contenance = r.nextInt(15) == 0 ? (r.nextBoolean() ? (Integer) null : Integer.valueOf(r.nextInt(2)))
                    : Integer.valueOf(2 + r.nextInt(r.nextBoolean() ? 20 : 4_999));
            Integer stockBoite = r.nextInt(40) == 0 ? (Integer) null
                    : Integer.valueOf(r.nextInt(r.nextBoolean() ? 15 : 5_000));
            Integer stockDetail = r.nextInt(40) == 0 ? (Integer) null
                    : Integer.valueOf(r.nextInt(r.nextBoolean() ? 50 : 100_000));
            Donnees d = new Donnees(boites, detailTrouve, estDetail, boiteTrouvee, contenance, stockBoite, stockDetail);
            String cas = "cas " + i + " : boites " + boites + ", trouve " + detailTrouve + "/" + estDetail + "/"
                    + boiteTrouvee + ", contenance " + contenance + ", stocks " + stockBoite + "/" + stockDetail;
            boolean attendu = boites != null && boites >= 1 && boites <= ControleDeconditionnement.BOITES_MAX
                    && detailTrouve && estDetail && boiteTrouvee && contenance != null && contenance > 1
                    && stockBoite != null && stockDetail != null && stockBoite >= boites;
            String refus = ControleDeconditionnement.refus(d);
            if (!attendu) {
                refuses++;
                assertNotNull(refus, cas + " : accepte a tort");
                assertTrue(refus.length() > 10, cas);
                if (boites != null && boites >= 1 && detailTrouve && estDetail && boiteTrouvee && contenance != null
                        && contenance > 1 && stockBoite != null && stockDetail != null) {
                    insuffisants++;
                    assertTrue(refus.contains("insuffisant") && refus.contains(stockBoite + " disponible(s)")
                            && refus.contains(boites + " demandée(s)"), cas + " : " + refus);
                }
                continue;
            }
            acceptes++;
            assertNull(refus, cas + " : refuse a tort : " + refus);
            int u = ControleDeconditionnement.unites(d);
            int bApres = ControleDeconditionnement.stockBoiteApres(d);
            int dApres = ControleDeconditionnement.stockDetailApres(d);
            assertEquals(boites * contenance, u, cas);
            assertEquals(stockBoite - boites, bApres, cas);
            assertTrue(bApres >= 0, cas + " : stock boite negatif");
            assertEquals(stockDetail + u, dApres, cas);
            assertTrue(dApres >= stockDetail + 2 * boites, cas + " : sortie sans entree");
            assertEquals((long) stockBoite * contenance + stockDetail, (long) bApres * contenance + dApres,
                    cas + " : unites non conservees");
        }
        assertTrue(acceptes > 10_000 && refuses > 5_000 && insuffisants > 1_000,
                acceptes + " acceptes, " + refuses + " refuses, " + insuffisants + " insuffisants");
    }

    @Test
    void casDeReference() {
        /* 2 boites de 10, stocks 5 et 3 : 3 boites et 23 unites apres */
        Donnees a = new Donnees(2, true, true, true, 10, 5, 3);
        assertNull(ControleDeconditionnement.refus(a));
        assertEquals(20, ControleDeconditionnement.unites(a));
        assertEquals(3, ControleDeconditionnement.stockBoiteApres(a));
        assertEquals(23, ControleDeconditionnement.stockDetailApres(a));
        /* stock exactement suffisant : la boite tombe a 0 */
        Donnees b = new Donnees(5, true, true, true, 6, 5, 0);
        assertNull(ControleDeconditionnement.refus(b));
        assertEquals(0, ControleDeconditionnement.stockBoiteApres(b));
        assertEquals(30, ControleDeconditionnement.stockDetailApres(b));
        /* D1 : plus de boites que de stock */
        assertTrue(ControleDeconditionnement.refus(new Donnees(6, true, true, true, 6, 5, 0))
                .startsWith("Stock de la boîte insuffisant : 5 disponible(s), 6 demandée(s)"));
        /* stock boite negatif : 0 disponible affiche, jamais -2 */
        assertTrue(ControleDeconditionnement.refus(new Donnees(1, true, true, true, 6, -2, 0))
                .contains("0 disponible(s)"));
        /* D2 : contenance vide, 0, 1 */
        for (Integer c : new Integer[] { null, 0, 1 }) {
            assertTrue(ControleDeconditionnement.refus(new Donnees(1, true, true, true, c, 5, 0))
                    .startsWith("Contenance de la boîte invalide"), "contenance " + c);
        }
        /* nombre de boites vide, 0, negatif, au-dessus du plafond */
        for (Integer k : new Integer[] { null, 0, -3, ControleDeconditionnement.BOITES_MAX + 1 }) {
            assertTrue(ControleDeconditionnement.refus(new Donnees(k, true, true, true, 10, 5, 0))
                    .startsWith("Nombre de boîtes invalide"), "boites " + k);
        }
        assertTrue(
                ControleDeconditionnement.refus(new Donnees(1, false, false, false, 10, 5, 0)).contains("introuvable"));
        assertTrue(
                ControleDeconditionnement.refus(new Donnees(1, true, false, true, 10, 5, 0)).contains("pas un détail"));
        assertTrue(ControleDeconditionnement.refus(new Donnees(1, true, true, false, 10, 5, 0)).contains("rompu"));
        assertTrue(ControleDeconditionnement.refus(new Donnees(1, true, true, true, 10, null, 0))
                .contains("Boîte sans stock"));
        assertTrue(ControleDeconditionnement.refus(new Donnees(1, true, true, true, 10, 5, null))
                .contains("Détail sans stock"));
        /* debordement de l'entier du stock detail */
        assertTrue(ControleDeconditionnement
                .refus(new Donnees(100_000, true, true, true, 5_000, 100_000, 2_000_000_000)).contains("trop grande"));
    }
}
