package rest.service.impl.achats;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/** Regles du livre non facture (25/12), sur des milliers de cas tires au hasard avec une graine fixe. */
public class LivreNonFactureCoherenceTest {

    private static final int CAS = 20_000;

    @Test
    public void montantFacturePlusNonFactureVautLaLigne() {
        Random r = new Random(2512);
        for (int i = 0; i < CAS; i++) {
            int qte = r.nextInt(500), nf = r.nextInt(qte + 1), prix = r.nextInt(200_000);
            long m = LivreNonFacture.montantFacture(qte, nf, prix);
            assertTrue(m >= 0);
            assertEquals((long) qte * prix, m + (long) nf * prix);
            assertNull(LivreNonFacture.refusQuantite(nf, qte));
            assertNotNull(LivreNonFacture.refusQuantite(qte + 1 + r.nextInt(5), qte));
        }
        assertEquals(0, LivreNonFacture.montantFacture(10, 10, 1500));
        assertEquals(15_000, LivreNonFacture.montantFacture(10, 0, 1500));
        assertNotNull(LivreNonFacture.refusQuantite(-1, 10));
    }

    @Test
    public void repriseJamaisPlusQueLeStockNiQueLeReste() {
        Random r = new Random(2513);
        for (int i = 0; i < CAS; i++) {
            int nf = 1 + r.nextInt(100), facture = r.nextInt(nf + 1), reprise = r.nextInt(nf - facture + 1);
            int stock = r.nextInt(140) - 20;
            int reste = LivreNonFacture.reste(nf, facture, reprise);
            assertEquals(nf, reste + facture + reprise);
            int possible = LivreNonFacture.reprenable(reste, stock);
            assertTrue(possible >= 0 && possible <= reste);
            assertTrue(stock < 0 ? possible == 0 : stock - possible >= 0, "stock negatif");
            assertEquals(possible == reste, LivreNonFacture.messageReprise(reste, stock) == null);
        }
        assertEquals("3 boîte(s) en stock peuvent repartir sur 10 ; 7 déjà sortie(s) du stock restent à facturer.",
                LivreNonFacture.messageReprise(10, 3));
    }

    @Test
    public void prixMoyenCorrigeSeulementLesBoitesEnStock() {
        Random r = new Random(2514);
        for (int i = 0; i < CAS; i++) {
            int stock = r.nextInt(300) - 20, q = r.nextInt(100), prevu = 1 + r.nextInt(50_000);
            int facture = r.nextInt(50_000);
            double pmp = 1 + r.nextInt(50_000);
            double apres = LivreNonFacture.prixMoyenApres(stock, pmp, q, prevu, facture);
            assertTrue(apres >= 0);
            if (stock <= 0 || q == 0 || prevu == facture) {
                assertEquals(pmp, apres, 0);
                continue;
            }
            double attendu = stock * pmp + (double) Math.min(stock, q) * (facture - prevu);
            if (attendu >= 0) {
                assertEquals(attendu, apres * stock, stock * 0.5 + 0.001);
            }
            assertTrue(facture > prevu ? apres >= pmp : apres <= pmp);
        }
        /* 10 livrees au prix prevu 1000, 6 vendues, facturees 1200 : les 4 restantes valent 1200 */
        assertEquals(1200, LivreNonFacture.prixMoyenApres(4, 1000, 10, 1000, 1200), 0);
        /* 10 anciennes a 1000 et 10 non facturees : l'ecart se repartit sur les 20 */
        assertEquals(1100, LivreNonFacture.prixMoyenApres(20, 1000, 10, 1000, 1200), 0);
    }

    /** Montant du BL : jamais retire deux fois, jamais negatif, TVA dans les bornes. */
    @Test
    void montantRetireDuBl() {
        java.util.Random r = new java.util.Random(2515);
        for (int i = 0; i < 20000; i++) {
            int prix = 1 + r.nextInt(20000);
            int commandee = 1 + r.nextInt(200);
            int q = r.nextInt(commandee + 1);
            long autres = r.nextInt(3_000_000);
            long attendu = autres + (long) prix * commandee;
            long nonFacture = (long) q * prix;
            assertEquals(nonFacture, LivreNonFacture.htARetirer(attendu, attendu, nonFacture));
            assertEquals(0, LivreNonFacture.htARetirer(attendu - nonFacture, attendu, nonFacture));
            int ht = r.nextInt(5_000_000);
            int retire = LivreNonFacture.htARetirer(ht, attendu, nonFacture);
            assertTrue(retire >= 0 && retire <= ht && retire <= nonFacture);
            int tva = r.nextInt(500_000);
            int taux = r.nextBoolean() ? 18 : 0;
            int tvaRetiree = LivreNonFacture.tvaARetirer(tva, retire, taux);
            assertTrue(tvaRetiree >= 0 && tvaRetiree <= tva);
            assertTrue(tvaRetiree <= retire * 0.18 + 0.5);
            if (taux == 0) {
                assertEquals(0, tvaRetiree);
            }
        }
    }

    /** Une boite n'est revalorisee qu'une fois, quel que soit le decoupage des factures. */
    @Test
    void facturesPartielles() {
        java.util.Random r = new java.util.Random(2516);
        for (int i = 0; i < 20000; i++) {
            int prevu = 1 + r.nextInt(20000);
            int facture = 1 + r.nextInt(20000);
            int entrees = 1 + r.nextInt(60);
            int stock = r.nextInt(80);
            int deja = 0;
            int reste = entrees;
            while (reste > 0) {
                int q = 1 + r.nextInt(reste);
                int b = LivreNonFacture.aValoriser(stock, q, deja);
                assertTrue(b >= 0 && b <= q);
                deja += b;
                reste -= q;
            }
            assertEquals(Math.min(stock, entrees), deja);
            double pmp = LivreNonFacture.prixMoyenApres(stock, prevu, deja, prevu, facture);
            assertTrue(pmp >= Math.min(prevu, facture) && pmp <= Math.max(prevu, facture));
        }
    }

    /** Dix commandees, quatre non facturees : ce qui entre au-dela des six facturees est a regulariser. */
    @Test
    void boitesEntrees() {
        assertEquals(4, LivreNonFacture.entrees(10, 10, 4));
        assertEquals(2, LivreNonFacture.entrees(8, 10, 4));
        assertEquals(0, LivreNonFacture.entrees(6, 10, 4));
        assertEquals(0, LivreNonFacture.entrees(0, 10, 4));
        java.util.Random r = new java.util.Random(2517);
        for (int i = 0; i < 20000; i++) {
            int commandee = 1 + r.nextInt(100);
            int nf = r.nextInt(commandee + 1);
            int recues = r.nextInt(commandee + 1);
            int e = LivreNonFacture.entrees(recues, commandee, nf);
            assertTrue(e >= 0 && e <= nf && e <= recues);
            assertTrue(recues - e <= commandee - nf || e == nf);
        }
    }
}
