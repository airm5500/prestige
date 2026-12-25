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

    /**
     * Historique au hasard : BL, ventes, factures, puis annulations dans un ordre quelconque. A chaque annulation, le
     * prix moyen rejoue est celui d'un stock ou seules les factures restantes ont existe ; tout annuler rend celui des
     * entrees seules.
     */
    @Test
    void annulationCommeSiLaFactureNavaitPasExiste() {
        java.util.Random r = new java.util.Random(2518);
        for (int i = 0; i < CAS; i++) {
            java.util.List<int[]> histoire = new java.util.ArrayList<>();
            java.util.List<Integer> factures = new java.util.ArrayList<>();
            java.util.List<int[]> lignes = new java.util.ArrayList<>();
            int stock = 0;
            java.util.List<long[]> mvts = new java.util.ArrayList<>();
            for (int t = 1; t <= 4 + r.nextInt(12); t++) {
                int genre = lignes.isEmpty() ? 0 : r.nextInt(3);
                if (genre == 0) {
                    int q = 1 + r.nextInt(12), ug = r.nextInt(3) == 0 ? r.nextInt(q) : 0, prix = 50 + r.nextInt(400);
                    histoire.add(new int[] { 0, t, stock, q, ug, prix });
                    lignes.add(new int[] { t, prix, q - ug, stock + q });
                    mvts.add(new long[] { t, stock, stock + q });
                    stock += q;
                } else if (genre == 1) {
                    int avantVente = stock;
                    stock -= r.nextInt(stock + 1);
                    mvts.add(new long[] { t, avantVente, stock });
                    for (int[] l : lignes) {
                        l[3] = Math.min(l[3], stock);
                    }
                } else {
                    int[] l = lignes.get(r.nextInt(lignes.size()));
                    if (l[2] > 0) {
                        int q = 1 + r.nextInt(l[2]);
                        l[2] -= q;
                        factures.add(histoire.size());
                        histoire.add(
                                new int[] { 1, t, stock, l[3], q, l[1], Math.max(1, l[1] + r.nextInt(81) - 40), l[0] });
                    }
                }
            }
            java.util.Set<Integer> annulees = new java.util.HashSet<>();
            double base = 100, actuel = LivreNonFacture.rejouer(base, etapes(histoire, mvts, annulees));
            java.util.Collections.shuffle(factures, r);
            for (int f : factures) {
                double avec = LivreNonFacture.rejouer(base, etapes(histoire, mvts, annulees));
                annulees.add(f);
                java.util.List<LivreNonFacture.Etape> reste = etapes(histoire, mvts, annulees);
                actuel += LivreNonFacture.rejouer(base, reste) - avec;
                assertEquals(pasAPas(base, histoire, mvts, annulees), actuel, 0.0001);
                for (LivreNonFacture.Etape e : reste) {
                    assertTrue(e.valorisees >= 0 && e.apres >= 0);
                }
            }
            double seules = base;
            for (int[] h : histoire) {
                if (h[0] == 0) {
                    seules = rest.service.impl.PmpReception.calculer(h[2], seules, h[3], h[4], h[5]);
                }
            }
            assertEquals(seules, actuel, 0.0001);
        }
    }

    private static java.util.List<LivreNonFacture.Etape> etapes(java.util.List<int[]> histoire,
            java.util.List<long[]> mvts, java.util.Set<Integer> annulees) {
        java.util.List<LivreNonFacture.Etape> out = new java.util.ArrayList<>();
        for (int k = 0; k < histoire.size(); k++) {
            int[] h = histoire.get(k);
            if (h[0] == 0) {
                out.add(LivreNonFacture.Etape.entree(h[2], h[3], h[4], h[5]));
            } else if (!annulees.contains(k)) {
                LivreNonFacture.Etape e = LivreNonFacture.Etape.facture(h[2], h[3], h[4], h[5], h[6]);
                e.instant = h[1];
                e.ligneEntree = h[7];
                e.mouvements = mvts;
                out.add(e);
            }
        }
        return out;
    }

    /** Calcul de controle, ecrit autrement : valeur du stock, boites corrigees comptees depuis l'entree de la ligne. */
    private static double pasAPas(double base, java.util.List<int[]> histoire, java.util.List<long[]> mvts,
            java.util.Set<Integer> annulees) {
        double pmp = base;
        java.util.List<int[]> corrigees = new java.util.ArrayList<>();
        for (int k = 0; k < histoire.size(); k++) {
            int[] h = histoire.get(k);
            if (h[0] == 0) {
                double valeur = Math.max(0, h[2]) * pmp + (double) (h[3] - h[4]) * h[5];
                pmp = Math.round(valeur / (h[2] + h[3]));
            } else if (!annulees.contains(k)) {
                int ligne = h[7];
                int boites = h[4];
                /* a chaque date depuis l'entree de la ligne : ce qui etait la a cette date et l'est encore */
                for (int date = ligne; date <= h[1]; date++) {
                    int bas = h[2], prises = 0;
                    for (long[] m : mvts) {
                        bas = m[0] >= date && m[0] < h[1] ? Math.min(bas, (int) m[2]) : bas;
                    }
                    for (int[] c : corrigees) {
                        prises += c[0] >= ligne && c[1] <= date ? c[2] : 0;
                    }
                    boites = Math.min(boites, bas - prises);
                }
                boites = Math.max(0, boites);
                corrigees.add(new int[] { h[1], ligne, boites });
                pmp = h[2] <= 0 ? pmp : Math.max(0, Math.round(pmp + (double) boites * (h[6] - h[5]) / h[2]));
            }
        }
        return pmp;
    }

    /**
     * Livraisons et ventes au hasard, puis toutes les factures, dans deux ordres : meme nombre de boites corrigees,
     * jamais plus que le stock, ni que le plus bas stock depuis chaque entree ; sans vente, toutes le sont.
     */
    @Test
    void facturesRecuesDansNImporteQuelOrdre() {
        java.util.Random r = new java.util.Random(2519);
        for (int i = 0; i < CAS; i++) {
            boolean ventes = r.nextBoolean();
            int stock = 0, entrees = 0;
            java.util.List<long[]> mvts = new java.util.ArrayList<>();
            java.util.List<int[]> lignes = new java.util.ArrayList<>();
            for (int t = 1; t <= 2 + r.nextInt(8); t++) {
                boolean vente = ventes && r.nextInt(3) == 0;
                int q = vente ? -r.nextInt(stock + 1) : 1 + r.nextInt(20);
                mvts.add(new long[] { t, stock, stock + q });
                stock += q;
                if (!vente) {
                    lignes.add(new int[] { t, q });
                    entrees += q;
                }
            }
            int[] totaux = new int[2];
            for (int essai = 0; essai < 2; essai++) {
                java.util.Collections.shuffle(lignes, r);
                java.util.List<LivreNonFacture.Etape> etapes = new java.util.ArrayList<>();
                for (int[] l : lignes) {
                    LivreNonFacture.Etape e = LivreNonFacture.Etape.facture(stock, stock, l[1], 1000, 1200);
                    e.instant = 100 + etapes.size();
                    e.ligneEntree = l[0];
                    e.mouvements = mvts;
                    etapes.add(e);
                }
                LivreNonFacture.rejouer(1000, etapes);
                totaux[essai] = etapes.stream().mapToInt(e -> e.valorisees).sum();
                for (int[] l : lignes) {
                    int bas = mvts.stream().filter(m -> m[0] >= l[0]).mapToInt(m -> (int) m[2]).min().getAsInt();
                    assertTrue(etapes.stream().filter(e -> e.ligneEntree <= l[0]).mapToInt(e -> e.valorisees)
                            .sum() <= bas);
                }
            }
            assertEquals(totaux[0], totaux[1]);
            assertTrue(totaux[0] <= stock);
            if (!ventes) {
                assertEquals(entrees, totaux[0]);
            }
        }
    }
}
