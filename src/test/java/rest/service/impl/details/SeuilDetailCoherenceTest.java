package rest.service.impl.details;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Gestion des details, lot 1 : regles du seuil de suggestion de deconditionnement, sur 30 000 saisies tirees au hasard
 * (graine fixe). Un entier de 0 a MAX est accepte et relu a l'identique ; negatif, decimal, texte, espace interieur ou
 * depassement de la borne : refuse et jamais lu ; vide : accepte sans valeur (seuil inchange) ; 0 et une fiche jamais
 * renseignee s'affichent « 0 — Suggestion désactivée ».
 */
class SeuilDetailCoherenceTest {

    private static final String[] TEXTES = { "abc", "dix", "1O", "5 unités", "-", "+", "1e3", "0x10", "½", "١٢", "NULL",
            "--1", "１２" };

    @Test
    void trenteMilleSaisies() {
        Random r = new Random(20261204L);
        int acceptes = 0, refuses = 0, vides = 0, zeros = 0, bornes = 0;
        for (int i = 0; i < 30_000; i++) {
            int genre = r.nextInt(10);
            String saisie;
            Integer attendu; // valeur attendue si acceptee ; null : refus attendu (sauf vide)
            boolean vide = false;
            switch (genre) {
            case 0: // entier valide quelconque
            case 1:
                attendu = r.nextInt(SeuilDetail.MAX + 1);
                saisie = (r.nextBoolean() ? " " : "") + attendu + (r.nextBoolean() ? " " : "");
                break;
            case 2: // petites valeurs, dont 0, 1 et la borne
                attendu = new int[] { 0, 1, 2, 5, 20, SeuilDetail.MAX - 1, SeuilDetail.MAX }[r.nextInt(7)];
                saisie = String.valueOf(attendu);
                break;
            case 3: // negatif
                saisie = "-" + (1 + r.nextInt(SeuilDetail.MAX));
                attendu = null;
                break;
            case 4: // decimal, point ou virgule
                saisie = r.nextInt(1000) + (r.nextBoolean() ? "." : ",") + (1 + r.nextInt(99));
                attendu = null;
                break;
            case 5: // au-dela de la borne, jusqu'au depassement d'un entier
                long l = SeuilDetail.MAX + 1L + (long) (r.nextDouble() * 1e12);
                saisie = String.valueOf(l);
                attendu = null;
                break;
            case 6: // texte
                saisie = TEXTES[r.nextInt(TEXTES.length)];
                attendu = null;
                break;
            case 7: // espace ou signe dans le nombre
                int v = 10 + r.nextInt(900);
                saisie = r.nextBoolean() ? (v / 10) + " " + (v % 10) : "+" + v;
                attendu = null;
                break;
            case 8: // vide ou absent : pas de modification
                saisie = new String[] { null, "", "   " }[r.nextInt(3)];
                attendu = null;
                vide = true;
                break;
            default: // zeros de tete
                attendu = r.nextInt(1000);
                saisie = "00" + attendu;
                break;
            }
            String refus = SeuilDetail.refus(saisie);
            Integer lu = SeuilDetail.lire(saisie);
            if (vide) {
                assertNull(refus, "cas " + i + " « " + saisie + " » : vide accepte");
                assertNull(lu, "cas " + i + " : vide sans valeur");
                vides++;
            } else if (attendu != null) {
                assertNull(refus, "cas " + i + " « " + saisie + " » accepte");
                assertEquals(attendu, lu, "cas " + i + " relu a l'identique");
                assertTrue(lu >= 0 && lu <= SeuilDetail.MAX, "cas " + i + " dans les bornes");
                assertEquals(lu == 0 ? SeuilDetail.DESACTIVE : String.valueOf(lu), SeuilDetail.affichage(lu));
                acceptes++;
                zeros += lu == 0 ? 1 : 0;
                bornes += lu == SeuilDetail.MAX ? 1 : 0;
            } else {
                assertNotNull(refus, "cas " + i + " « " + saisie + " » refuse");
                assertTrue(refus.startsWith(SeuilDetail.LIBELLE), refus);
                assertNull(lu, "cas " + i + " : une saisie refusee n'est jamais lue");
                refuses++;
            }
        }
        // jeux varies : chaque famille de cas est representee
        assertTrue(acceptes > 10_000 && refuses > 10_000 && vides > 2_000 && zeros > 100 && bornes > 100,
                acceptes + " / " + refuses + " / " + vides + " / " + zeros + " / " + bornes);
    }

    @Test
    void ficheJamaisRenseigneeVautZero() {
        assertEquals(0, SeuilDetail.valeur(null));
        assertEquals(0, SeuilDetail.valeur(-3));
        assertEquals(20, SeuilDetail.valeur(20));
        assertEquals(SeuilDetail.DESACTIVE, SeuilDetail.affichage(null));
        assertEquals(SeuilDetail.DESACTIVE, SeuilDetail.affichage(0));
        assertEquals("20", SeuilDetail.affichage(20));
    }

    @Test
    void bornesExactes() {
        assertNull(SeuilDetail.refus(String.valueOf(SeuilDetail.MAX)));
        assertTrue(SeuilDetail.refus(String.valueOf(SeuilDetail.MAX + 1)).contains("au plus"));
        assertNotNull(SeuilDetail.refus("-1"));
        assertNotNull(SeuilDetail.refus("1.5"));
        assertNotNull(SeuilDetail.refus("1,5"));
        assertEquals(Integer.valueOf(0), SeuilDetail.lire("0"));
    }
}
