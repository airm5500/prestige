package rest.service.fne;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Coherence du RNE (recu normalise electronique, modele B2C) d'une vente : sur des milliers de ventes tirees au hasard
 * (graine fixe), les lignes envoyees a la FNE redonnent exactement le montant paye par le client, la TVA de chaque
 * ligne suit son taux, la remise reste entre 0 et 100 % et rien n'est negatif.
 */
class RneCalculCoherenceTest {

    private static final long GRAINE = 20261222L;
    private static final int VENTES = 8000;
    private static final int[] TVA = { 0, 9, 18 };

    @Test
    void lignesRedonnentLeMontantPayeEtLaTva() {
        Random r = new Random(GRAINE);
        int remisees = 0, partielles = 0, gratuites = 0;
        for (int v = 0; v < VENTES; v++) {
            List<RneCalcul.Ligne> lignes = new ArrayList<>();
            int n = 1 + r.nextInt(10);
            int brut = 0;
            for (int i = 0; i < n; i++) {
                int qte = r.nextInt(5) == 0 ? 1 + r.nextInt(12) : 1;
                int pu = (1 + r.nextInt(400)) * 25;
                int prix = pu * qte;
                int remise = r.nextInt(3) == 0 ? prix * r.nextInt(31) / 100 : 0;
                if (r.nextInt(60) == 0) {
                    remise = prix; // ligne offerte
                }
                lignes.add(new RneCalcul.Ligne("CIP" + i, "Produit " + i, qte, prix, remise, TVA[r.nextInt(3)]));
                brut += prix - remise;
                remisees += remise > 0 ? 1 : 0;
                gratuites += remise == prix ? 1 : 0;
            }
            // vente comptant : net arrondi a 5 (vers le haut possible) ; vente assurance : part client seule
            int paye;
            if (r.nextBoolean()) {
                paye = Math.max(0, Math.round(brut / 5f) * 5);
            } else {
                paye = brut * r.nextInt(101) / 100;
                partielles++;
            }
            List<RneCalcul.LigneRne> res = RneCalcul.repartir(lignes, paye);
            assertEquals(lignes.size(), res.size());
            double ttc = 0;
            int somme = 0;
            for (int i = 0; i < res.size(); i++) {
                RneCalcul.LigneRne l = res.get(i);
                RneCalcul.Ligne src = lignes.get(i);
                assertTrue(l.discount >= 0 && l.discount <= 100, "remise hors bornes " + l.discount);
                assertTrue(l.amount >= 0 && l.netTtc >= 0, "negatif");
                assertEquals(src.quantite, l.quantity);
                assertEquals(TaxeEnum.getByValue(src.tva).name(), l.taxe);
                // ce que la FNE recalcule : PU HT x qte x (1 - remise) x (1 + tva)
                double ligneTtc = l.amount * l.quantity * (1 - l.discount / 100.0) * (1 + src.tva / 100.0);
                assertEquals(l.netTtc, ligneTtc, 0.01, "ligne " + i + " vente " + v);
                double ht = l.netTtc / (1 + src.tva / 100.0);
                assertEquals(l.netTtc - ht, l.tva, 0.01, "tva ligne");
                ttc += ligneTtc;
                somme += l.netTtc;
            }
            assertEquals(paye, somme, "somme des lignes = montant paye, vente " + v);
            assertEquals(paye, ttc, 0.05, "total FNE = montant paye, vente " + v);
            assertEquals(paye, RneCalcul.totalTtc(res));
        }
        assertTrue(remisees > 1000 && partielles > 1000 && gratuites > 10, "jeu d'essai trop pauvre");
    }

    @Test
    void moyenDePaiementSelonLeReglement() {
        assertEquals("cash", RneCalcul.moyenPaiement("1", false));
        assertEquals("check", RneCalcul.moyenPaiement("2", false));
        assertEquals("card", RneCalcul.moyenPaiement("3", false));
        assertEquals("transfer", RneCalcul.moyenPaiement("6", false));
        assertEquals("mobile-money", RneCalcul.moyenPaiement("7", false));
        assertEquals("mobile-money", RneCalcul.moyenPaiement("10", false));
        assertEquals("mobile-money", RneCalcul.moyenPaiement("19", false));
        assertEquals("deferred", RneCalcul.moyenPaiement("1", true));
        assertEquals("cash", RneCalcul.moyenPaiement(null, false));
    }
}
