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
 * grande ; prix d'achat 0 ou varie. Regles : une quantite absente ou negative est refusee avec un message ; 0 et toute
 * quantite positive sont acceptees ; le montant d'une ligne = quantite x prix d'achat, jamais negatif ; le montant
 * d'achat d'une suggestion = somme des montants de ses lignes, et ne bouge pas quand une saisie est refusee.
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

    private static int tirerPrix(Random r) {
        int t = r.nextInt(10);
        if (t == 0) {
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
        assertEquals(0, SuggestionImpl.montantAchatLigne(7, 0));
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
                int p = tirerPrix(r);
                int q = r.nextInt(50);
                prix.add(p);
                lignes.add(new int[] { q, p, SuggestionImpl.montantAchatLigne(q, p) });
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

    /** 16/12 : ajout par le haut, seuil, prix et montant ; bornes exactes. */
    @Test
    void refus_ajout_seuil_prix_et_montant_aux_limites() {
        assertEquals("Saisissez une quantité.", SuggestionImpl.refusQuantiteAjout(null));
        assertNotNull(SuggestionImpl.refusQuantiteAjout(0));
        assertNotNull(SuggestionImpl.refusQuantiteAjout(-1));
        assertNull(SuggestionImpl.refusQuantiteAjout(1));
        assertNotNull(SuggestionImpl.refusValeur(null, "le seuil"));
        assertNotNull(SuggestionImpl.refusValeur(-1, "le prix d'achat"));
        assertNull(SuggestionImpl.refusValeur(0, "le seuil"));
        assertNull(SuggestionImpl.refusMontant(1, Integer.MAX_VALUE));
        assertNotNull(SuggestionImpl.refusMontant(2, Integer.MAX_VALUE));
        assertNotNull(SuggestionImpl.refusMontant(40000, 60000));
        assertNull(SuggestionImpl.refusMontant(35791, 60000));
        assertNull(SuggestionImpl.refusMontant(5, null));
        assertNotNull(SuggestionImpl.refusMontant(2147483648L, 0));
        assertNotNull(SuggestionImpl.refusMontant(2147483648L, null));
        assertNull(SuggestionImpl.refusMontant(Integer.MAX_VALUE, 0));
    }

    /**
     * Regle du montant sur des milliers de couples tires au hasard (graine fixe) : refuse exactement quand quantite x
     * prix d'achat depasse la capacite d'un entier ; accepte, le montant calcule est exact et jamais negatif.
     */
    @Test
    void montant_refuse_exactement_au_dela_de_la_capacite() {
        java.util.Random h = new java.util.Random(20261216L);
        int refuses = 0;
        int acceptes = 0;
        for (int i = 0; i < 20000; i++) {
            int qte = h.nextInt(4) == 0 ? h.nextInt(200000) : h.nextInt(500);
            int paf = h.nextInt(4) == 0 ? h.nextInt(100000) : h.nextInt(20000);
            long exact = (long) qte * paf;
            String refus = SuggestionImpl.refusMontant(qte, paf);
            if (exact > Integer.MAX_VALUE) {
                assertNotNull(refus, qte + " x " + paf);
                refuses++;
            } else {
                assertNull(refus, qte + " x " + paf);
                int m = SuggestionImpl.montantAchatLigne(qte, paf);
                assertEquals(exact, m, qte + " x " + paf);
                assertTrue(m >= 0);
                acceptes++;
            }
        }
        assertTrue(refuses > 200 && acceptes > 10000, "jeu trop pauvre : " + refuses + " / " + acceptes);
    }
}
