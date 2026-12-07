package rest.service.impl.details;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.details.SuggestionDeconditionnement.Donnees;
import rest.service.impl.details.SuggestionDeconditionnement.Etat;
import rest.service.impl.details.SuggestionDeconditionnement.Resultat;

/**
 * Gestion des details, lot 4 : suggestion de deconditionnement, sur 50 000 lignes tirees au hasard (graine fixe).
 * Regles (cahier, 10.3 a 10.5, et Q12 du 05/12) : seuil 0 ou stock au-dessus du seuil : rien ; sinon necessaires = le
 * plus petit nombre de boites qui porte le stock strictement au-dessus du seuil, proposees = min(necessaires,
 * disponibles), jamais negatives ; si les boites suffisent, apres &gt; seuil sans boite de trop (apres - contenance
 * &le; seuil) ; sinon alerte, et le seuil n'est jamais annonce depasse ; une donnee incoherente donne une anomalie sans
 * proposition.
 */
class SuggestionDeconditionnementCoherenceTest {

    private static Donnees ok(Integer seuil, int stock, int contenance, int dispo) {
        return new Donnees(true, true, seuil, contenance, stock, 1, dispo, 1);
    }

    @Test
    void cinquanteMilleLignes() {
        Random r = new Random(20261205L);
        int[] parEtat = new int[Etat.values().length];
        for (int i = 0; i < 50_000; i++) {
            int seuil = r.nextInt(10) == 0 ? 0 : 1 + r.nextInt(r.nextBoolean() ? 50 : 100_000);
            int contenance = 2 + r.nextInt(r.nextBoolean() ? 20 : 4_999);
            int stock = r.nextInt(5) == 0 ? seuil : r.nextInt(Math.max(1, seuil * 2 + 1));
            int dispo = r.nextInt(6) == 0 ? 0 : r.nextInt(r.nextBoolean() ? 10 : 100_000);
            String cas = "cas " + i + " : seuil " + seuil + ", stock " + stock + ", contenance " + contenance
                    + ", dispo " + dispo;
            Resultat x = SuggestionDeconditionnement.calculer(ok(seuil, stock, contenance, dispo));
            parEtat[x.etat.ordinal()]++;
            if (seuil == 0 || stock > seuil) {
                assertEquals(Etat.SANS_SUGGESTION, x.etat, cas);
                assertNull(x.proposees, cas);
                continue;
            }
            int besoin = seuil - stock;
            assertEquals(besoin, x.besoin.intValue(), cas);
            /* par la definition (Q12) : plus petit n >= 1 tel que stock + n x c > seuil */
            int n = x.necessaires;
            assertTrue(n >= 1, cas);
            assertTrue((long) n * contenance > besoin, cas + " : necessaires " + n + " trop peu");
            assertTrue(n == 1 || (long) (n - 1) * contenance <= besoin, cas + " : necessaires " + n + " de trop");
            assertTrue(x.proposees >= 0 && x.proposees <= n && x.proposees <= dispo,
                    cas + " : proposees " + x.proposees);
            assertEquals(Math.min(n, dispo), x.proposees.intValue(), cas);
            assertEquals(x.proposees * contenance, x.unites.intValue(), cas);
            assertEquals(stock + x.unites, x.stockApres.intValue(), cas);
            if (dispo == 0) {
                assertEquals(Etat.AUCUNE_BOITE, x.etat, cas);
                assertEquals(stock, x.stockApres.intValue(), cas);
                assertTrue(x.alerte.contains("impossible"), cas);
            } else if (dispo < n) {
                assertEquals(Etat.BOITES_INSUFFISANTES, x.etat, cas);
                assertTrue(x.stockApres <= seuil, cas + " : seuil annonce depasse a tort");
                assertTrue(x.alerte.contains("seuil non dépassé"), cas);
            } else {
                assertEquals(Etat.A_DECONDITIONNER, x.etat, cas);
                assertTrue(x.stockApres > seuil, cas + " : seuil non depasse");
                assertTrue(x.stockApres - contenance <= seuil, cas + " : boite de trop");
                assertEquals("", x.alerte, cas);
            }
        }
        for (Etat e : new Etat[] { Etat.A_DECONDITIONNER, Etat.BOITES_INSUFFISANTES, Etat.AUCUNE_BOITE,
                Etat.SANS_SUGGESTION }) {
            assertTrue(parEtat[e.ordinal()] > 1_000, "trop peu de cas " + e + " : " + parEtat[e.ordinal()]);
        }
    }

    @Test
    void casDeReference() {
        /* 10.4 : seuil 20, stock 3, contenance 10, 5 boites -> 2 boites, 23 unites */
        Resultat a = SuggestionDeconditionnement.calculer(ok(20, 3, 10, 5));
        assertEquals(Etat.A_DECONDITIONNER, a.etat);
        assertEquals(17, a.besoin.intValue());
        assertEquals(2, a.necessaires.intValue());
        assertEquals(2, a.proposees.intValue());
        assertEquals(20, a.unites.intValue());
        assertEquals(23, a.stockApres.intValue());
        /* 10.5 : une seule boite -> 1 proposee, 13 unites, alerte */
        Resultat b = SuggestionDeconditionnement.calculer(ok(20, 3, 10, 1));
        assertEquals(Etat.BOITES_INSUFFISANTES, b.etat);
        assertEquals(2, b.necessaires.intValue());
        assertEquals(1, b.proposees.intValue());
        assertEquals(13, b.stockApres.intValue());
        assertTrue(b.alerte.contains("seuil non dépassé"));
        /* egalite avec le seuil : une boite */
        Resultat c = SuggestionDeconditionnement.calculer(ok(20, 20, 10, 5));
        assertEquals(1, c.necessaires.intValue());
        assertEquals(30, c.stockApres.intValue());
        /* Q12 : besoin multiple de la contenance -> une boite de plus, le stock depasse le seuil */
        Resultat j = SuggestionDeconditionnement.calculer(ok(20, 10, 10, 5));
        assertEquals(Etat.A_DECONDITIONNER, j.etat);
        assertEquals(2, j.necessaires.intValue());
        assertEquals(30, j.stockApres.intValue());
        Resultat j0 = SuggestionDeconditionnement.calculer(ok(20, 0, 10, 5));
        assertEquals(3, j0.necessaires.intValue());
        assertEquals(30, j0.stockApres.intValue());
        /* meme cas avec une seule boite : 20 apres = seuil, non depasse, alerte */
        Resultat k = SuggestionDeconditionnement.calculer(ok(20, 10, 10, 1));
        assertEquals(Etat.BOITES_INSUFFISANTES, k.etat);
        assertEquals(20, k.stockApres.intValue());
        assertTrue(k.alerte.contains("seuil non dépassé après l'opération (20 / 20)"), k.alerte);
        /* stock au-dessus du seuil, seuil 0, seuil nul : rien */
        assertEquals(Etat.SANS_SUGGESTION, SuggestionDeconditionnement.calculer(ok(20, 21, 10, 5)).etat);
        assertEquals(Etat.SANS_SUGGESTION, SuggestionDeconditionnement.calculer(ok(0, 0, 10, 5)).etat);
        assertEquals(Etat.SANS_SUGGESTION, SuggestionDeconditionnement.calculer(ok(null, 0, 10, 5)).etat);
        /* aucune boite : impossible, besoin affiche */
        Resultat d = SuggestionDeconditionnement.calculer(ok(20, 3, 10, 0));
        assertEquals(Etat.AUCUNE_BOITE, d.etat);
        assertEquals(2, d.necessaires.intValue());
        assertEquals(0, d.proposees.intValue());
        assertEquals(3, d.stockApres.intValue());
    }

    @Test
    void anomaliesSansProposition() {
        Donnees[] cas = { new Donnees(false, false, 20, null, 3, 1, null, 0),
                new Donnees(true, false, 20, 10, 3, 1, 5, 1), new Donnees(true, true, 20, 1, 3, 1, 5, 1),
                new Donnees(true, true, 20, 0, 3, 1, 5, 1), new Donnees(true, true, 20, null, 3, 1, 5, 1),
                new Donnees(true, true, 20, 10, -2, 1, 5, 1), new Donnees(true, true, 20, 10, 3, 1, -1, 1),
                new Donnees(true, true, 20, 10, 3, 1, null, 0), new Donnees(true, true, 20, 10, 3, 2, 5, 1),
                new Donnees(true, true, 20, 10, 3, 1, 5, 2), new Donnees(true, true, 20, 10, null, 0, 5, 1) };
        String[] mots = { "introuvable", "désactivée", "Contenance", "Contenance", "vide", "négatif", "négatif",
                "sans stock", "double", "double", "sans stock" };
        for (int i = 0; i < cas.length; i++) {
            Resultat x = SuggestionDeconditionnement.calculer(cas[i]);
            assertEquals(Etat.ANOMALIE, x.etat, "anomalie " + i);
            assertNull(x.proposees, "anomalie " + i);
            assertNotNull(x.alerte);
            assertTrue(x.alerte.contains(mots[i]), "anomalie " + i + " : " + x.alerte);
        }
        /* seuil 0 : desactivee, meme avec une donnee incoherente (rien n'est propose ni signale) */
        assertEquals(Etat.SANS_SUGGESTION,
                SuggestionDeconditionnement.calculer(new Donnees(true, true, 0, 1, -5, 1, 5, 1)).etat);
    }
}
