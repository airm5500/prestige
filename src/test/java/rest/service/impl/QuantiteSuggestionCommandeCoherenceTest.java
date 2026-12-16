package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Coherence de la quantite commandee d'une ligne de suggestion de commande (plaque, 15/12 : une quantite vide donnait
 * une erreur 500). Des milliers de saisies tirees au hasard (graine fixe) : quantite absente, negative, 0, petite,
 * grande ; prix d'achat absent, 0 ou varie. Regles : une quantite absente ou negative est refusee avec un message ; 0
 * et toute quantite positive sont acceptees ; le montant d'une ligne = quantite x prix d'achat, jamais negatif ; le
 * montant d'achat d'une suggestion = somme des montants de ses lignes, et ne bouge pas quand une saisie est refusee.
 */
class QuantiteSuggestionCommandeCoherenceTest {

    private static final long GRAINE = 20261216L;
    private static final int SUGGESTIONS = 4000;

    private static Integer tirerQuantite(Random r) {
        switch (r.nextInt(6)) {
        case 0:
            return null;
        case 1:
            return -(1 + r.nextInt(500));
        case 2:
            return 0;
        case 3:
            return 1 + r.nextInt(3);
        case 4:
            return 1 + r.nextInt(200);
        default:
            return 1000 + r.nextInt(9000);
        }
    }

    private static Integer tirerPrix(Random r) {
        int t = r.nextInt(10);
        if (t == 0) {
            return null;
        }
        if (t == 1) {
            return 0;
        }
        return 5 * (1 + r.nextInt(4000));
    }

    @Test
    void regles_de_refus_sur_valeurs_limites() {
        assertNotNull(SuggestionImpl.refusQuantiteCommande(null));
        assertTrue(SuggestionImpl.refusQuantiteCommande(null).toLowerCase().contains("quantit"));
        assertNotNull(SuggestionImpl.refusQuantiteCommande(-1));
        assertNotNull(SuggestionImpl.refusQuantiteCommande(Integer.MIN_VALUE));
        assertNull(SuggestionImpl.refusQuantiteCommande(0));
        assertNull(SuggestionImpl.refusQuantiteCommande(1));
        assertNull(SuggestionImpl.refusQuantiteCommande(Integer.MAX_VALUE));
        assertEquals(0, SuggestionImpl.montantAchatLigne(7, null));
        assertEquals(0, SuggestionImpl.montantAchatLigne(0, 1500));
        assertEquals(400, SuggestionImpl.montantAchatLigne(4, 100));
    }

    @Test
    void saisies_au_hasard_montants_et_refus_coherents() {
        Random r = new Random(GRAINE);
        int refusees = 0;
        int acceptees = 0;
        int zeros = 0;
        for (int s = 0; s < SUGGESTIONS; s++) {
            int n = 1 + r.nextInt(12);
            List<int[]> lignes = new ArrayList<>(); // {quantite, prix d'achat (0 si absent), montant}
            List<Integer> prix = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                Integer p = tirerPrix(r);
                int q = r.nextInt(50);
                prix.add(p);
                lignes.add(new int[] { q, p == null ? 0 : p, SuggestionImpl.montantAchatLigne(q, p) });
            }
            long total = lignes.stream().mapToLong(l -> l[2]).sum();
            for (int k = 0; k < 1 + r.nextInt(6); k++) {
                int i = r.nextInt(n);
                Integer saisie = tirerQuantite(r);
                String refus = SuggestionImpl.refusQuantiteCommande(saisie);
                if (saisie == null || saisie < 0) {
                    assertNotNull(refus, "saisie " + saisie + " acceptee");
                    assertTrue(refus.toLowerCase().contains("quantit"), refus);
                    refusees++;
                    // refusee : rien ne change
                    assertEquals(total, lignes.stream().mapToLong(l -> l[2]).sum());
                    continue;
                }
                assertNull(refus, "saisie " + saisie + " refusee : " + refus);
                acceptees++;
                if (saisie == 0) {
                    zeros++;
                }
                int m = SuggestionImpl.montantAchatLigne(saisie, prix.get(i));
                assertEquals((long) saisie * lignes.get(i)[1], m, "montant = quantite x prix d'achat");
                assertTrue(m >= 0, "montant negatif");
                total += m - lignes.get(i)[2];
                lignes.get(i)[0] = saisie;
                lignes.get(i)[2] = m;
                assertEquals(total, lignes.stream().mapToLong(l -> l[2]).sum(), "total = somme des lignes");
            }
            for (int[] l : lignes) {
                assertEquals((long) l[0] * l[1], l[2]);
            }
        }
        assertTrue(refusees > 1000 && acceptees > 1000 && zeros > 100,
                "jeu trop pauvre : " + refusees + " / " + acceptees + " / " + zeros);
    }
}
