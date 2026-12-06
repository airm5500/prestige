package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;

import org.junit.jupiter.api.Test;

/**
 * Coherence du deconditionnement automatique : les deux calculs de DeconditionnementCalcul sont verifies par leurs
 * regles sur 20 000 cas tires au hasard avec une graine fixe (resultat reproductible), et non par quelques exemples.
 * Regles :
 * <ul>
 * <li>boitesNecessaires n'est jamais negatif ;</li>
 * <li>s'il vaut b &gt; 0 : stock + b x detail couvre la vente, et stock + (b - 1) x detail ne la couvre pas (minimum)
 * ;</li>
 * <li>s'il vaut 0 : le stock detail couvre deja la vente ;</li>
 * <li>stockVendable = rayon + boites x detail pour des valeurs valides, jamais negatif ;</li>
 * <li>vente &lt;= stockVendable si et seulement si boitesNecessaires &lt;= stock de boites ;</li>
 * <li>valeurs invalides (detail &lt;= 0, boites &lt; 0) : comportements documentes dans DeconditionnementCalculTest
 * (aucune boite deconditionnee, seules les unites en rayon comptent).</li>
 * </ul>
 */
public class DeconditionnementCoherenceTest {

    private static final long GRAINE = 20261206L;
    private static final int NB_CAS = 20_000;

    private static String cas(int i, int stock, int vente, int detail, int boites) {
        return "cas n°" + i + " : stockDetail=" + stock + " vente=" + vente + " detailsParBoite=" + detail
                + " stockBoites=" + boites;
    }

    @Test
    public void reglesVerifieesSurVingtMilleCasValides() {
        Random r = new Random(GRAINE);
        int casAvecDeconditionnement = 0;
        int casSansDeconditionnement = 0;
        int casVenteImpossible = 0;
        for (int i = 0; i < NB_CAS; i++) {
            int stock = r.nextInt(501); // 0..500
            int vente = 1 + r.nextInt(1000); // 1..1000
            int detail = 1 + r.nextInt(200); // 1..200
            int boites = r.nextInt(51); // 0..50
            String c = cas(i, stock, vente, detail, boites);

            int b = DeconditionnementCalcul.boitesNecessaires(stock, vente, detail);
            assertTrue(b >= 0, "boites necessaires negatif (" + b + ") — " + c);
            if (b > 0) {
                casAvecDeconditionnement++;
                assertTrue((long) stock + (long) b * detail >= vente, b + " boite(s) ne couvrent pas la vente — " + c);
                assertTrue((long) stock + (long) (b - 1) * detail < vente,
                        b + " boite(s) : une de trop, " + (b - 1) + " suffisaient — " + c);
            } else {
                casSansDeconditionnement++;
                assertTrue(stock >= vente, "aucune boite alors que le rayon ne couvre pas la vente — " + c);
            }

            int vendable = DeconditionnementCalcul.stockVendable(stock, boites, detail);
            assertEquals(stock + boites * detail, vendable,
                    "stock vendable different de rayon + boites x detail — " + c);
            assertTrue(vendable >= 0, "stock vendable negatif — " + c);

            boolean venteCouverte = vente <= vendable;
            boolean boitesSuffisantes = b <= boites;
            if (!venteCouverte) {
                casVenteImpossible++;
            }
            assertEquals(venteCouverte, boitesSuffisantes, "vente <= stock vendable (" + venteCouverte
                    + ") mais boites necessaires " + b + " <= stock de boites (" + boitesSuffisantes + ") — " + c);
        }
        // le tirage doit couvrir les trois situations, sinon les regles ci-dessus n'ont rien prouve
        assertTrue(casAvecDeconditionnement > 1000,
                "trop peu de cas avec deconditionnement : " + casAvecDeconditionnement);
        assertTrue(casSansDeconditionnement > 1000,
                "trop peu de cas sans deconditionnement : " + casSansDeconditionnement);
        assertTrue(casVenteImpossible > 100, "trop peu de ventes impossibles : " + casVenteImpossible);
    }

    @Test
    public void valeursInvalidesSurVingtMilleCas() {
        Random r = new Random(GRAINE);
        for (int i = 0; i < NB_CAS; i++) {
            int stock = r.nextInt(501);
            int vente = 1 + r.nextInt(1000);
            int detailInvalide = -r.nextInt(201); // -200..0
            int detailValide = 1 + r.nextInt(200);
            int boites = r.nextInt(51);
            int boitesNegatives = -1 - r.nextInt(50); // -50..-1

            // detail <= 0 : aucune boite deconditionnee (l'ancienne boucle ne terminait pas), seul le rayon compte
            String c1 = cas(i, stock, vente, detailInvalide, boites);
            assertEquals(0, DeconditionnementCalcul.boitesNecessaires(stock, vente, detailInvalide), c1);
            assertEquals(stock, DeconditionnementCalcul.stockVendable(stock, boites, detailInvalide), c1);

            // stock de boites negatif : neutralise, seul le rayon compte, jamais negatif
            String c2 = cas(i, stock, vente, detailValide, boitesNegatives);
            int vendable = DeconditionnementCalcul.stockVendable(stock, boitesNegatives, detailValide);
            assertEquals(stock, vendable, c2);
            assertTrue(vendable >= 0, "stock vendable negatif — " + c2);

            // aucune boite en stock : le stock vendable est le rayon
            String c3 = cas(i, stock, vente, detailValide, 0);
            assertEquals(stock, DeconditionnementCalcul.stockVendable(stock, 0, detailValide), c3);
        }
    }
}
