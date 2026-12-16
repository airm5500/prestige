package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Demande du 16/12 (suivi, point 2) : « Defaire » une association de la reconciliation. Test de coherence sur des
 * milliers de commandes tirees au hasard (graine fixe) : ligne du produit absente ou deja presente (reconnue a
 * l'import), une a cinq associations (quantites de 0 a 60, UG seules, prix differents, prix 0 = prix de la fiche), puis
 * toutes defaites, dans l'ordre inverse ou dans un ordre quelconque.
 * <p>
 * Regles : chaque retrait rend exactement ce que l'association avait ajoute (quantite, UG, montant) ; jamais negatif ;
 * tout defaire dans l'ordre inverse rend la ligne d'avant a l'identique (prix d'achat compris), ou la supprime si c'est
 * une association qui l'avait creee ; dans un ordre quelconque, quantite, UG et montant sont toujours la somme de ce
 * qui reste ; une ligne diminuee depuis est refusee.
 */
class DefaireAssociationCoherenceTest {

    private static final long GRAINE = 20261216L;

    /** Ligne de commande : quantite, UG, montant, prix d'achat ; null = absente. */
    private static int[] associer(int[] ligne, int qty, int ug, int prixAchat, int pafFiche) {
        int pafLigne = prixAchat > 0 ? prixAchat : pafFiche;
        if (ligne == null) {
            /* creation (CommandeServiceImpl.ajouterOuCumuler) */
            return new int[] { qty, ug, qty * pafLigne, pafLigne };
        }
        CumulLigneImport c = CumulLigneImport.existant(ligne[0], ligne[1], ligne[3], 0, ligne[2]).ajouter(qty, ug,
                pafLigne, 0);
        return new int[] { c.getQuantite(), c.getUg(), c.getMontant(), c.getPrixAchat() };
    }

    /** Ce que la trace garde (CommandeServiceImpl.associerLigne). */
    private static final class Trace {
        final int quantite, ug, montant, quantiteApres, ugApres, montantApres, pafAvant;
        final boolean creee;

        Trace(int[] avant, int[] apres) {
            creee = avant == null;
            quantite = apres[0] - (avant == null ? 0 : avant[0]);
            ug = apres[1] - (avant == null ? 0 : avant[1]);
            montant = apres[2] - (avant == null ? 0 : avant[2]);
            quantiteApres = apres[0];
            ugApres = apres[1];
            montantApres = apres[2];
            pafAvant = avant == null ? 0 : avant[3];
        }
    }

    private static DefaireAssociation calculer(int[] ligne, Trace t) {
        return DefaireAssociation.calculer(ligne[0], ligne[1], ligne[2], ligne[3], t.quantite, t.ug, t.montant, t.creee,
                t.quantiteApres, t.ugApres, t.montantApres, t.pafAvant);
    }

    private static int[] defaire(int[] ligne, Trace t) {
        DefaireAssociation r = calculer(ligne, t);
        assertNotNull(r, "retrait refuse a tort");
        return r.isSupprimer() ? null : new int[] { r.getQuantite(), r.getUg(), r.getMontant(), r.getPrixAchat() };
    }

    @Test
    @DisplayName("Associer puis tout defaire dans l'ordre inverse rend la ligne d'avant a l'identique")
    void ordreInverse() {
        Random rnd = new Random(GRAINE);
        for (int n = 0; n < 20000; n++) {
            int pafFiche = 100 + rnd.nextInt(3000);
            int[] depart = rnd.nextInt(3) == 0 ? null
                    : new int[] { rnd.nextInt(61), rnd.nextInt(5), 0, 100 + rnd.nextInt(3000) };
            if (depart != null) {
                depart[2] = depart[0] * depart[3];
            }
            int[] ligne = depart == null ? null : depart.clone();
            List<Trace> traces = new ArrayList<>();
            int k = 1 + rnd.nextInt(5);
            for (int i = 0; i < k; i++) {
                int qty = rnd.nextInt(8) == 0 ? 0 : 1 + rnd.nextInt(60);
                int ug = qty == 0 ? 1 + rnd.nextInt(6) : rnd.nextInt(4);
                int pa = rnd.nextInt(6) == 0 ? 0 : 100 + rnd.nextInt(3000);
                int[] apres = associer(ligne, qty, ug, pa, pafFiche);
                traces.add(new Trace(ligne, apres));
                ligne = apres;
            }
            for (int i = traces.size() - 1; i >= 0; i--) {
                ligne = defaire(ligne, traces.get(i));
                if (ligne != null) {
                    assertTrue(ligne[0] >= 0 && ligne[1] >= 0 && ligne[2] >= 0, "negatif, cas " + n);
                }
            }
            if (depart == null) {
                assertNull(ligne, "ligne creee par l'association non supprimee, cas " + n);
            } else {
                assertNotNull(ligne, "ligne d'avant supprimee, cas " + n);
                assertEquals(depart[0], ligne[0], "quantite, cas " + n);
                assertEquals(depart[1], ligne[1], "UG, cas " + n);
                assertEquals(depart[2], ligne[2], "montant, cas " + n);
                assertEquals(depart[3], ligne[3], "prix d'achat, cas " + n);
            }
        }
    }

    @Test
    @DisplayName("Contre-verification Codex : seule la plus recente se defait ; les autres sont refusees, rien ne bouge")
    void seuleLaPlusRecente() {
        Random rnd = new Random(GRAINE + 1);
        for (int n = 0; n < 20000; n++) {
            int pafFiche = 100 + rnd.nextInt(3000);
            int[] depart = new int[] { 1 + rnd.nextInt(60), rnd.nextInt(5), 0, 100 + rnd.nextInt(3000) };
            depart[2] = depart[0] * depart[3];
            int[] ligne = depart.clone();
            List<Trace> traces = new ArrayList<>();
            int k = 2 + rnd.nextInt(4);
            for (int i = 0; i < k; i++) {
                int qty = rnd.nextInt(8) == 0 ? 0 : 1 + rnd.nextInt(60);
                int ug = qty == 0 ? 1 + rnd.nextInt(6) : rnd.nextInt(4);
                int[] apres = associer(ligne, qty, ug, rnd.nextInt(6) == 0 ? 0 : 100 + rnd.nextInt(3000), pafFiche);
                traces.add(new Trace(ligne, apres));
                ligne = apres;
            }
            List<Trace> restantes = new ArrayList<>(traces);
            Collections.shuffle(restantes, rnd);
            for (Trace t : restantes) {
                if (t != traces.get(traces.size() - 1)) {
                    assertNull(calculer(ligne, t), "association plus ancienne defaite, cas " + n);
                }
            }
            for (int i = traces.size() - 1; i >= 0; i--) {
                ligne = defaire(ligne, traces.get(i));
            }
            assertNotNull(ligne, "ligne reconnue a l'import supprimee, cas " + n);
            assertEquals(depart[0], ligne[0], "quantite, cas " + n);
            assertEquals(depart[1], ligne[1], "UG, cas " + n);
            assertEquals(depart[2], ligne[2], "montant, cas " + n);
            assertEquals(depart[3], ligne[3], "prix d'achat, cas " + n);
        }
    }

    @Test
    @DisplayName("Ligne diminuee depuis l'association : refus, rien n'est retire")
    void ligneDiminuee() {
        Random rnd = new Random(GRAINE + 2);
        for (int n = 0; n < 5000; n++) {
            int qty = 1 + rnd.nextInt(60), pa = 100 + rnd.nextInt(3000);
            int[] apres = associer(null, qty, 0, pa, 500);
            Trace t = new Trace(null, apres);
            int moins = 1 + rnd.nextInt(qty);
            assertNull(calculer(new int[] { apres[0] - moins, apres[1], apres[2] - moins * pa, apres[3] }, t),
                    "cas " + n);
        }
    }

    @Test
    @DisplayName("Contre-verification Codex : association X (5 a 610) puis choix « a verifier » Y (2 a 625) : Defaire X refuse")
    void choixAVerifierApresAssociation() {
        int[] x = associer(null, 5, 0, 610, 615);
        Trace tx = new Trace(null, x);
        int[] y = associer(x, 2, 0, 625, 615);
        /* avant : 2 boites, 1 250 F, prix d'achat 610 au lieu de 625, repris par le BL */
        assertNull(calculer(y, tx));
        /* UG seules ajoutees depuis : refus aussi */
        assertNull(calculer(new int[] { x[0], x[1] + 3, x[2], x[3] }, tx));
    }

    @Test
    @DisplayName("Cas du test d'ecran : P reconnu 3 x 615, U3 4 x 620, U1 5 x 610 defait")
    void casEcran() {
        int[] p = { 3, 0, 3 * 615, 615 };
        int[] a3 = associer(p, 4, 0, 620, 615);
        Trace t3 = new Trace(p, a3);
        int[] a1 = associer(a3, 5, 0, 610, 615);
        Trace t1 = new Trace(a3, a1);
        assertEquals(12, a1[0]);
        assertEquals(3 * 615 + 4 * 620 + 5 * 610, a1[2]);
        int[] d1 = defaire(a1, t1);
        assertEquals(7, d1[0]);
        assertEquals(3 * 615 + 4 * 620, d1[2]);
        assertEquals(615, d1[3]);
        int[] d3 = defaire(d1, t3);
        assertEquals(3, d3[0]);
        assertEquals(3 * 615, d3[2]);
        int[] q = associer(null, 5, 0, 610, 1150);
        assertNull(defaire(q, new Trace(null, q)), "ligne de Q creee par l'erreur : supprimee");
    }
}
