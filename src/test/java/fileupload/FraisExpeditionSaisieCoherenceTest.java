package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Demande du 24/12 : frais d'expedition saisis a la main (« Créer BL », entree en stock), sur des milliers de bons
 * tires au hasard (graine fixe).
 * <ul>
 * <li>bon au HT egal aux lignes + frais : apres n'importe quelle suite de corrections, HT = lignes + derniers frais
 * (les frais ne sont jamais comptes deux fois, les anciens sont retires) ;</li>
 * <li>bon au HT de la facture deja complet (lignes + vrais frais) et frais oublies ou faux : la bonne saisie ne change
 * pas le HT ;</li>
 * <li>un HT sans rapport avec les lignes n'est jamais touche ;</li>
 * <li>saisie admise si et seulement si 0 &lt;= frais &lt;= HT ; 0 est admis ;</li>
 * <li>a saisir : case cochee, commande sans valeur et bon sans montant ; un 0 saisi n'est pas un oubli.</li>
 * </ul>
 */
class FraisExpeditionSaisieCoherenceTest {

    private static final long GRAINE = 20261224L;

    @Test
    @DisplayName("Suite de corrections : HT = lignes + derniers frais, jamais deux fois les frais")
    void suiteDeCorrections() {
        Random r = new Random(GRAINE);
        for (int cas = 0; cas < 5000; cas++) {
            long lignes = 1 + r.nextInt(5_000_000);
            Long frais = r.nextInt(3) == 0 ? null : Long.valueOf(montant(r));
            long ht = FraisExpedition.montantAttendu(lignes, frais);
            int corrections = 1 + r.nextInt(6);
            for (int i = 0; i < corrections; i++) {
                long nouveaux = montant(r);
                ht = FraisExpedition.htApres(ht, lignes, frais, nouveaux);
                frais = nouveaux;
                assertEquals(lignes + nouveaux, ht, "cas " + cas + ", correction " + i);
                assertNull(FraisExpedition.refusSaisie(nouveaux, ht), "frais compris dans le HT : admis");
                /* la meme saisie renvoyee (double clic) ne change rien */
                assertEquals(ht, FraisExpedition.htApres(ht, lignes, frais, nouveaux));
            }
        }
    }

    @Test
    @DisplayName("HT de la facture deja complet : la saisie des vrais frais ne le change pas ; un autre HT non plus")
    void htDeLaFacture() {
        Random r = new Random(GRAINE + 1);
        int complets = 0;
        int autres = 0;
        for (int cas = 0; cas < 5000; cas++) {
            long lignes = 1 + r.nextInt(5_000_000);
            long vrais = 1 + r.nextInt(90_000);
            long faux = montant(r);
            Long avant = r.nextBoolean() ? null : Long.valueOf(faux);
            if (avant == null || avant != vrais) {
                assertEquals(lignes + vrais, FraisExpedition.htApres(lignes + vrais, lignes, avant, vrais),
                        "cas " + cas);
                complets++;
            }
            long autre = r.nextInt(6_000_000);
            if (autre != FraisExpedition.montantAttendu(lignes, avant)) {
                assertEquals(autre, FraisExpedition.htApres(autre, lignes, avant, vrais));
                autres++;
            }
        }
        assertTrue(complets > 4000 && autres > 4000, complets + " / " + autres);
    }

    @Test
    @DisplayName("Saisie admise ssi 0 <= frais <= HT ; oubli distingue d'un 0 saisi")
    void saisieEtOubli() {
        Random r = new Random(GRAINE + 2);
        for (int cas = 0; cas < 5000; cas++) {
            long ht = r.nextInt(200_000);
            long frais = r.nextInt(400_000) - 100_000L;
            assertEquals(frais >= 0 && frais <= ht, FraisExpedition.refusSaisie(frais, ht) == null, frais + " / " + ht);
        }
        assertNull(FraisExpedition.refusSaisie(0, 0));
        assertNotNull(FraisExpedition.refusSaisie(-1, 1000));
        assertNotNull(FraisExpedition.refusSaisie(1001, 1000));
        assertTrue(FraisExpedition.aSaisir(true, null, 0), "oubli");
        assertFalse(FraisExpedition.aSaisir(true, 0L, 0), "0 saisi expres");
        assertFalse(FraisExpedition.aSaisir(true, 17760L, 0), "importes, corriges a 0");
        assertFalse(FraisExpedition.aSaisir(true, null, 500), "montant sur le bon");
        assertFalse(FraisExpedition.aSaisir(false, null, 0), "case non cochee : rien ne change");
    }

    /** 0 une fois sur cinq. */
    private static long montant(Random r) {
        return r.nextInt(5) == 0 ? 0 : 1 + r.nextInt(90_000);
    }
}
