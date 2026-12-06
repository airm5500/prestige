package rest.service.impl.details;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Defauts n° 5 et n° 6 (Codex 06/12). Deconditionnement automatique a la vente : 100 000 cas tires au hasard (graine
 * fixe). Regles : refus si la quantite est nulle ou negative, la contenance vide, 0 ou 1, un stock absent ; sinon le
 * nombre de boites n est le plus petit n &ge; 1 tel que stock detail + n x contenance &ge; quantite (comme l'ancienne
 * boucle, quand elle se terminait) ; une operation acceptee ne rend jamais la boite negative ni le detail negatif apres
 * la vente, et ne deborde pas. Debordement (n° 6) : boites x contenance au-dela d'un entier est refuse, meme quand le
 * stock final, lui, tiendrait.
 */
class ControleDeconditionnementVenteCoherenceTest {

    /** L'ancienne boucle, bornee : -1 si elle ne se terminait pas. */
    private static long ancienneBoucle(int qte, int c, int stockDetail) {
        long n = 1, x = (long) stockDetail + c;
        while (qte > x) {
            if (n > 10_000_000L) {
                return -1;
            }
            n++;
            x += c;
        }
        return n;
    }

    @Test
    void centMilleCas() {
        Random r = new Random(20261206L);
        int acceptes = 0, refuses = 0, detailNegatif = 0, plusieursBoites = 0;
        for (int i = 0; i < 100_000; i++) {
            Integer qte = r.nextInt(20) == 0 ? (Integer) null
                    : Integer.valueOf(r.nextInt(r.nextBoolean() ? 30 : 600) - 3);
            Integer c = r.nextInt(25) == 0 ? (Integer) null : Integer.valueOf(r.nextInt(r.nextBoolean() ? 5 : 120) - 1);
            Integer sb = r.nextInt(40) == 0 ? (Integer) null : Integer.valueOf(r.nextInt(40) - 3);
            Integer sd = r.nextInt(40) == 0 ? (Integer) null : Integer.valueOf(r.nextInt(80) - 30);
            String cas = "cas " + i + " : qte " + qte + ", contenance " + c + ", stock boite " + sb + ", stock detail "
                    + sd;
            String refus = ControleDeconditionnement.refusVente(qte, c, sb, sd);
            boolean entrees = qte != null && qte >= 1 && c != null && c > 1 && sb != null && sd != null;
            if (!entrees) {
                assertNotNull(refus, cas);
                refuses++;
                continue;
            }
            long n = ControleDeconditionnement.boitesVente(qte, c, sd);
            assertTrue(n >= 1, cas);
            assertTrue(sd + n * c >= qte, cas + " : " + n + " boite(s) ne suffisent pas");
            assertTrue(n == 1 || sd + (n - 1) * c < qte, cas + " : " + n + " boite(s), une de trop");
            assertEquals(ancienneBoucle(qte, c, sd), n, cas + " : different de l'ancienne boucle");
            boolean attendu = qte <= (long) sb * c && n <= sb;
            if (attendu) {
                assertNull(refus, cas);
                acceptes++;
                assertTrue(sb - n >= 0, cas + " : boite negative");
                assertTrue(sd + n * c - qte >= 0, cas + " : detail negatif apres la vente");
                if (sd < 0) {
                    detailNegatif++;
                }
                if (n > 1) {
                    plusieursBoites++;
                }
            } else {
                assertNotNull(refus, cas);
                assertTrue(!refus.trim().isEmpty(), cas);
                refuses++;
            }
        }
        assertTrue(acceptes > 5_000 && refuses > 5_000 && detailNegatif > 500 && plusieursBoites > 1_000,
                acceptes + " / " + refuses + " / " + detailNegatif + " / " + plusieursBoites);
    }

    @Test
    void casDuCahier() {
        /* contenance 0 et quantite 0 : avant, une boite sortie pour 0 unite */
        assertNotNull(ControleDeconditionnement.refusVente(0, 0, 5, 2));
        /* contenance 0, stock detail negatif : avant, boucle sans fin */
        assertNotNull(ControleDeconditionnement.refusVente(0, 0, 5, -3));
        assertNotNull(ControleDeconditionnement.refusVente(1, 0, 5, -3));
        /* contenance vide : avant, exception */
        assertNotNull(ControleDeconditionnement.refusVente(3, null, 5, 0));
        /* stock detail -20, contenance 10, 1 boite, 5 vendus : avant, 3 boites sorties pour 1 en stock */
        assertEquals(3, ControleDeconditionnement.boitesVente(5, 10, -20));
        assertNotNull(ControleDeconditionnement.refusVente(5, 10, 1, -20));
        assertNull(ControleDeconditionnement.refusVente(5, 10, 3, -20));
        /* cas courant, inchange : 7 vendus, detail vide, contenance 10 : une boite */
        assertNull(ControleDeconditionnement.refusVente(7, 10, 4, 0));
        assertEquals(1, ControleDeconditionnement.boitesVente(7, 10, 0));
        assertEquals(2, ControleDeconditionnement.boitesVente(20, 10, 0));
        assertEquals(3, ControleDeconditionnement.boitesVente(21, 10, 0));
        /* ancien controle garde : 12 vendus, 1 boite de 10 : refus, comme avant */
        assertNotNull(ControleDeconditionnement.refusVente(12, 10, 1, 5));
    }

    /**
     * Codex 06/12 (2e passage) : plusieurs entrees invalides a la fois, le motif est celui de la premiere cause dans
     * l'ordre quantite, contenance, stock boite, stock detail, capacite. Avant, un controle qui verifiait la contenance
     * en premier passait (seule la presence d'un refus etait exigee).
     */
    @Test
    void motifDeLaPremiereCause() {
        Random r = new Random(20261207L);
        int vus = 0;
        for (int i = 0; i < 50_000; i++) {
            Integer qte = r.nextInt(3) == 0 ? (r.nextBoolean() ? null : Integer.valueOf(-r.nextInt(5)))
                    : Integer.valueOf(1 + r.nextInt(500));
            Integer c = r.nextInt(3) == 0 ? (r.nextBoolean() ? null : Integer.valueOf(r.nextInt(2)))
                    : Integer.valueOf(2 + r.nextInt(50));
            Integer sb = r.nextInt(4) == 0 ? null : Integer.valueOf(r.nextInt(20));
            Integer sd = r.nextInt(4) == 0 ? null : Integer.valueOf(r.nextInt(40) - 10);
            String cas = "qte " + qte + ", contenance " + c + ", stock boite " + sb + ", stock detail " + sd;
            String refus = ControleDeconditionnement.refusVente(qte, c, sb, sd);
            String debut;
            if (qte == null || qte < 1) {
                debut = "Quantité vendue invalide (";
            } else if (c == null || c <= 1) {
                debut = "Contenance de la boîte invalide (";
            } else if (sb == null) {
                debut = "Boîte sans stock";
            } else if (sd == null) {
                debut = "Détail sans stock";
            } else if (qte > (long) sb * c) {
                debut = "L'opération a échoué: Le stock est insuffisant";
            } else {
                continue;
            }
            vus++;
            assertNotNull(refus, cas);
            assertTrue(refus.startsWith(debut), cas + " : « " + refus + " » au lieu de « " + debut + "… »");
        }
        assertTrue(vus > 20_000, "" + vus);
    }

    /**
     * Codex 06/12 (2e passage) : grandes valeurs, jusqu'au maximum d'un entier (le tirage de centMilleCas s'arrete a
     * 600 unites). Une operation acceptee sert la quantite, ne rend ni la boite ni le detail negatifs, ne deborde pas
     * et ouvre au plus BOITES_MAX boites ; aucune exception.
     */
    @Test
    void grandesValeurs() {
        Random r = new Random(20261208L);
        int acceptes = 0, grandes = 0;
        for (int i = 0; i < 100_000; i++) {
            int qte = 1 + r.nextInt(r.nextBoolean() ? Integer.MAX_VALUE - 1 : 5_000_000);
            int c = 2 + r.nextInt(r.nextBoolean() ? Integer.MAX_VALUE - 2 : 5_000);
            int sb = r.nextInt(r.nextBoolean() ? Integer.MAX_VALUE : 200_000);
            int sd = r.nextBoolean() ? r.nextInt() : r.nextInt(2_000_000) - 1_000_000;
            String cas = "qte " + qte + ", contenance " + c + ", stock boite " + sb + ", stock detail " + sd;
            String refus = ControleDeconditionnement.refusVente(qte, c, sb, sd);
            if (refus != null) {
                continue;
            }
            long n = ControleDeconditionnement.boitesVente(qte, c, sd);
            acceptes++;
            if (qte > 600) {
                grandes++;
            }
            assertTrue(n >= 1 && n <= ControleDeconditionnement.BOITES_MAX, cas + " : " + n + " boite(s)");
            assertTrue(n == 1 || (long) sd + (n - 1) * c < qte, cas + " : " + n + " boite(s), une de trop");
            assertTrue(sb - n >= 0, cas + " : boite negative");
            assertTrue((long) sd + n * c - qte >= 0, cas + " : detail negatif apres la vente (" + n + " boite(s))");
            assertTrue((long) sd + n * c <= Integer.MAX_VALUE, cas + " : stock detail deborde");
        }
        assertTrue(acceptes > 5_000 && grandes > 5_000, acceptes + " / " + grandes);
        /* frontieres exactes : manque = n x contenance, puis + 1 */
        assertEquals(1, ControleDeconditionnement.boitesVente(10, 10, 0));
        assertEquals(2, ControleDeconditionnement.boitesVente(11, 10, 0));
        assertEquals(500, ControleDeconditionnement.boitesVente(5_000, 10, 0));
        assertEquals(501, ControleDeconditionnement.boitesVente(5_001, 10, 0));
    }

    /** Defaut n° 6 : boites x contenance deborde l'entier alors que stock detail + unites tient. */
    @Test
    void debordementDesUnites() {
        int c = 1_000_000;
        int boites = 3_000; // 3 000 000 000 unites : au-dela d'un entier
        int stockDetail = -1_500_000_000; // stock final 1 500 000 000 : tiendrait dans un entier
        ControleDeconditionnement.Donnees d = new ControleDeconditionnement.Donnees(boites, true, true, true, c, 10_000,
                stockDetail);
        String refus = ControleDeconditionnement.refus(d);
        assertNotNull(refus,
                "unites debordees (" + (long) boites * c + ") acceptees ; unites() vaudrait " + (boites * c));
        Random r = new Random(20261206L);
        for (int i = 0; i < 50_000; i++) {
            int b = 1 + r.nextInt(ControleDeconditionnement.BOITES_MAX);
            int cc = 2 + r.nextInt(r.nextBoolean() ? 100 : Integer.MAX_VALUE - 2);
            int sd = r.nextInt() / (r.nextBoolean() ? 1 : 1000);
            int sbx = b + r.nextInt(100);
            ControleDeconditionnement.Donnees x = new ControleDeconditionnement.Donnees(b, true, true, true, cc, sbx,
                    sd);
            String rf = ControleDeconditionnement.refus(x);
            boolean tient = (long) b * cc <= Integer.MAX_VALUE && (long) sd + (long) b * cc <= Integer.MAX_VALUE;
            assertEquals(tient, rf == null, b + " x " + cc + " + " + sd + " : " + rf);
            if (rf == null) {
                assertEquals((long) b * cc, ControleDeconditionnement.unites(x));
                assertEquals((long) sd + (long) b * cc, ControleDeconditionnement.stockDetailApres(x));
            }
        }
    }
}
