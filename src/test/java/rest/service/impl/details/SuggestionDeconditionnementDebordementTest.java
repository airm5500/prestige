package rest.service.impl.details;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.details.SuggestionDeconditionnement.Etat;
import rest.service.impl.details.SuggestionDeconditionnement.Resultat;

/**
 * Defaut n° 6 (Codex 06/12) : la suggestion de deconditionnement calculait besoin + contenance et boites x contenance
 * en entier (int). Seuil et contenance sont lus en base, sans borne : 50 000 cas tires au hasard (graine fixe) jusqu'a
 * la valeur maximale d'un entier. Regles : une proposition (a deconditionner ou boites insuffisantes) a au moins une
 * boite necessaire, des unites = boites x contenance exactes, un stock apres = stock + unites exact ; a deconditionner,
 * le stock apres depasse strictement le seuil (Q12) ; sinon, anomalie avec sa cause.
 */
class SuggestionDeconditionnementDebordementTest {

    @Test
    void cinquanteMilleCasJusquAuMaximum() {
        Random r = new Random(20261206L);
        int propositions = 0, anomaliesDebordement = 0;
        for (int i = 0; i < 50_000; i++) {
            int seuil = 1 + r.nextInt(r.nextBoolean() ? 1_000 : Integer.MAX_VALUE - 1);
            int contenance = 2 + r.nextInt(r.nextBoolean() ? 100 : Integer.MAX_VALUE - 2);
            int stock = r.nextInt(seuil);
            int boites = r.nextInt(r.nextBoolean() ? 50 : 1_000_000);
            Resultat res = SuggestionDeconditionnement.calculer(
                    new SuggestionDeconditionnement.Donnees(true, true, seuil, contenance, stock, 1, boites, 1));
            String cas = "cas " + i + " : seuil " + seuil + ", contenance " + contenance + ", stock " + stock
                    + ", boites " + boites + " -> " + res.etat + " " + res.alerte;
            long necessaires = ((long) seuil - stock) / contenance + 1;
            long proposees = Math.min(necessaires, boites);
            long unites = proposees * contenance;
            if (unites > Integer.MAX_VALUE || stock + unites > Integer.MAX_VALUE) {
                assertEquals(Etat.ANOMALIE, res.etat, cas);
                assertTrue(res.alerte.contains("trop grande"), cas);
                anomaliesDebordement++;
                continue;
            }
            assertEquals((long) res.necessaires, necessaires, cas);
            if (res.etat == Etat.AUCUNE_BOITE) {
                assertEquals(0, boites, cas);
                continue;
            }
            assertTrue(res.etat == Etat.A_DECONDITIONNER || res.etat == Etat.BOITES_INSUFFISANTES, cas);
            propositions++;
            assertTrue(res.necessaires >= 1 && res.proposees >= 1, cas);
            assertEquals(unites, (long) res.unites, cas);
            assertEquals(stock + unites, (long) res.stockApres, cas);
            if (res.etat == Etat.A_DECONDITIONNER) {
                assertTrue(res.stockApres > seuil, cas);
            } else {
                assertTrue(res.stockApres <= seuil, cas);
            }
        }
        assertTrue(propositions > 5_000 && anomaliesDebordement > 1_000, propositions + " / " + anomaliesDebordement);
    }

    /**
     * Codex 06/12 (2e passage) : chaque champ de la proposition (etat, besoin, necessaires, proposees, unites, stock
     * apres) est compare a un oracle ecrit a part, y compris stock == seuil et aucune boite. Avant, retourner proposees
     * + 1 dans « boîtes insuffisantes » en gardant les bonnes unites passait.
     */
    @Test
    void chaqueChampEgalAlOracle() {
        Random r = new Random(20261207L);
        int insuffisantes = 0, egalSeuil = 0, sansBoite = 0, aDeconditionner = 0;
        for (int i = 0; i < 60_000; i++) {
            int seuil = 1 + r.nextInt(r.nextInt(4) == 0 ? Integer.MAX_VALUE - 1 : 500);
            int contenance = 2 + r.nextInt(r.nextInt(4) == 0 ? Integer.MAX_VALUE - 2 : 60);
            int tirage = r.nextInt(10);
            int stock = tirage == 0 ? seuil : tirage == 1 ? seuil + 1 + r.nextInt(50) : r.nextInt(seuil);
            int boites = r.nextInt(8) == 0 ? 0 : r.nextInt(r.nextBoolean() ? 6 : 1_000);
            Resultat res = SuggestionDeconditionnement.calculer(
                    new SuggestionDeconditionnement.Donnees(true, true, seuil, contenance, stock, 1, boites, 1));
            String cas = "cas " + i + " : seuil " + seuil + ", contenance " + contenance + ", stock " + stock
                    + ", boites " + boites + " -> " + res.etat + " " + res.besoin + "/" + res.necessaires + "/"
                    + res.proposees + "/" + res.unites + "/" + res.stockApres;
            /* oracle : plus petit n tel que stock + n x contenance > seuil, par division reelle */
            if (stock > seuil) {
                assertEquals(Etat.SANS_SUGGESTION, res.etat, cas);
                continue;
            }
            long besoin = (long) seuil - stock;
            long n = (long) Math.floor((double) besoin / contenance) + 1;
            while (stock + (n - 1) * (long) contenance > seuil && n > 1) {
                n--;
            }
            while (stock + n * (long) contenance <= seuil) {
                n++;
            }
            long p = Math.min(n, boites);
            long u = p * contenance;
            if (u > Integer.MAX_VALUE || stock + u > Integer.MAX_VALUE) {
                assertEquals(Etat.ANOMALIE, res.etat, cas);
                continue;
            }
            Etat attendu = boites == 0 ? Etat.AUCUNE_BOITE : p < n ? Etat.BOITES_INSUFFISANTES : Etat.A_DECONDITIONNER;
            assertEquals(attendu, res.etat, cas);
            assertEquals(besoin, (long) res.besoin, cas);
            assertEquals(n, (long) res.necessaires, cas);
            assertEquals(p, (long) res.proposees, cas);
            assertEquals(u, (long) res.unites, cas);
            assertEquals(stock + u, (long) res.stockApres, cas);
            if (stock == seuil) {
                egalSeuil++;
            }
            if (attendu == Etat.BOITES_INSUFFISANTES) {
                insuffisantes++;
                assertTrue(res.alerte.contains(n + " nécessaire(s), " + boites + " disponible(s)"), cas);
            } else if (attendu == Etat.AUCUNE_BOITE) {
                sansBoite++;
            } else {
                aDeconditionner++;
            }
        }
        assertTrue(insuffisantes > 1_000 && egalSeuil > 1_000 && sansBoite > 1_000 && aDeconditionner > 1_000,
                insuffisantes + " / " + egalSeuil + " / " + sansBoite + " / " + aDeconditionner);
    }

    @Test
    void casDuCahier() {
        /* besoin + contenance deborde : avant, 0 boite necessaire et « à déconditionner » */
        Resultat r = SuggestionDeconditionnement.calculer(
                new SuggestionDeconditionnement.Donnees(true, true, Integer.MAX_VALUE, Integer.MAX_VALUE, 0, 1, 5, 1));
        assertEquals(Etat.ANOMALIE, r.etat, r.etat + " " + r.necessaires + " " + r.unites);
        /* cas courant inchange : seuil 10, stock 3, contenance 4 : 2 boites, stock apres 11 */
        Resultat c = SuggestionDeconditionnement
                .calculer(new SuggestionDeconditionnement.Donnees(true, true, 10, 4, 3, 1, 5, 1));
        assertEquals(Etat.A_DECONDITIONNER, c.etat);
        assertEquals(2, (int) c.proposees);
        assertEquals(11, (int) c.stockApres);
    }
}
