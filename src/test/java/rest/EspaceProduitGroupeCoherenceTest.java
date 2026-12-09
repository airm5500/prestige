package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 08/12, point 2 : rappel de l'espace produit filtre par laboratoire ou gamme (« 312 produits du laboratoire
 * Sanofi, 50 premiers affiches »). Regles verifiees sur 20 000 cas tires au hasard, graine fixe :
 * <ul>
 * <li>le rappel commence par le VRAI total, au singulier pour 0 et 1 ;</li>
 * <li>« N premiers affiches » si et seulement si le total depasse les lignes affichees, avec N = lignes affichees
 * ;</li>
 * <li>le laboratoire (ou la gamme) est nomme si et seulement si il est choisi ; le texte n'est rappele qu'avec lui
 * ;</li>
 * <li>sans laboratoire ni gamme, une liste tronquee invite a preciser la recherche.</li>
 * </ul>
 */
class EspaceProduitGroupeCoherenceTest {

    @Test
    void recapitulatif() {
        Random r = new Random(20261208L);
        String[] groupes = { null, "labo", "gamme" };
        for (int i = 0; i < 20_000; i++) {
            long total = r.nextInt(4) == 0 ? r.nextInt(3) : r.nextInt(5000);
            int affiches = (int) Math.min(total, EspaceProduitRessource.MAX_RESULTATS);
            String groupe = groupes[r.nextInt(3)];
            String nom = groupe == null ? null : "LABO " + r.nextInt(1000);
            String texte = r.nextBoolean() ? "dol" + r.nextInt(10) : null;
            String s = EspaceProduitRessource.recapitulatif(total, affiches, groupe, nom, texte);
            String cas = total + "/" + affiches + "/" + groupe + "/" + texte + " : " + s;
            assertTrue(s.startsWith(total + (total > 1 ? " produits" : " produit")), cas);
            assertEquals(total > affiches, s.contains(", " + affiches + " premiers affichés"), cas);
            assertEquals(groupe != null, nom != null && s.contains(nom), cas);
            assertEquals("labo".equals(groupe), s.contains(" du laboratoire "), cas);
            assertEquals("gamme".equals(groupe), s.contains(" de la gamme "), cas);
            assertEquals(groupe != null && texte != null, s.contains("contenant « " + texte + " »"), cas);
            assertEquals(groupe == null && total > affiches, s.endsWith(" : précisez la recherche"), cas);
            assertFalse(s.contains("null"), cas);
        }
    }

    /** Toute combinaison de filtres (texte, DCI, laboratoire, gamme) numerote ses parametres ?1..?n sans trou. */
    @Test
    void parametresSansTrou() {
        Random r = new Random(20261208L);
        for (int i = 0; i < 20_000; i++) {
            java.util.List<String> valeurs = new java.util.ArrayList<>();
            java.util.List<String> marqueurs = new java.util.ArrayList<>();
            for (int k = 0; k < 4; k++) {
                if (r.nextBoolean()) {
                    marqueurs.add(EspaceProduitRessource.parametre(valeurs, "v" + k));
                }
            }
            for (int k = 0; k < marqueurs.size(); k++) {
                assertEquals("?" + (k + 1), marqueurs.get(k), marqueurs.toString());
            }
            assertEquals(marqueurs.size(), valeurs.size());
        }
    }

    @Test
    void exemples() {
        assertEquals("312 produits du laboratoire SANOFI, 50 premiers affichés",
                EspaceProduitRessource.recapitulatif(312, 50, "labo", "SANOFI", null));
        assertEquals("1 produit de la gamme SOLEIL contenant « spf »",
                EspaceProduitRessource.recapitulatif(1, 1, "gamme", "SOLEIL", "spf"));
        assertEquals("0 produit", EspaceProduitRessource.recapitulatif(0, 0, null, null, "zz"));
        assertEquals("120 produits, 50 premiers affichés : précisez la recherche",
                EspaceProduitRessource.recapitulatif(120, 50, null, null, "pa"));
    }
}
