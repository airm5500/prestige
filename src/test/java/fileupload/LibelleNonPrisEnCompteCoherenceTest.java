package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Contre-verification du 07/12, point 5 : le lien « produits non pris en compte » affiche apres l'import d'un BL
 * annoncait le nombre de LIGNES du BL (9) alors que la grille de reconciliation montre les PRODUITS (5, lignes d'UG
 * fusionnees). Regles : le nombre annonce = nombre de lignes de la grille ; le nombre de lignes du BL (contenu du
 * fichier ouvert par le lien) est ajoute seulement s'il differe ; un seul produit : « le produit », jamais « les 1
 * produit » (contre-verification Codex) ; jamais de nombre negatif. Cas de l'officine, puis 5000 listes tirees au
 * hasard (graine fixe).
 */
class LibelleNonPrisEnCompteCoherenceTest {

    private static final long GRAINE = 20261207L;
    private static final Pattern FORME = Pattern
            .compile("^(?:les (\\d+) produits|le produit) non pris en compte(?: \\((\\d+) lignes du BL\\))?$");

    private static JSONObject ligne(String cip, int q, int pa, int pv) {
        return new JSONObject().put("cip", cip).put("libelle", "P " + cip).put("cmde", q).put("cmdeL", q).put("ug", 0)
                .put("prixAchat", pa).put("prixUn", pv);
    }

    @Test
    @DisplayName("Cas du test d'écran : 9 lignes du BL, 5 produits")
    void casEcran() {
        assertEquals("les 5 produits non pris en compte (9 lignes du BL)",
                FusionUgReconciliation.libelleNonPrisEnCompte(5, 9));
    }

    @Test
    @DisplayName("Autant de produits que de lignes : pas de mention des lignes ; un seul produit : « le produit »")
    void sansFusion() {
        assertEquals("les 3 produits non pris en compte", FusionUgReconciliation.libelleNonPrisEnCompte(3, 3));
        assertEquals("le produit non pris en compte", FusionUgReconciliation.libelleNonPrisEnCompte(1, 1));
        assertEquals("le produit non pris en compte (2 lignes du BL)",
                FusionUgReconciliation.libelleNonPrisEnCompte(1, 2));
    }

    @Test
    @DisplayName("Milliers de BL tirés au hasard : nombre annoncé = lignes de la grille, lignes du BL si elles diffèrent")
    void hasard() {
        Random r = new Random(GRAINE);
        String[] codes = { "8530140", "3232018", "37373701", "1000001", "9941502", "" };
        int avecMention = 0, sansMention = 0, seul = 0;
        for (int t = 0; t < 5000; t++) {
            int n = 1 + r.nextInt(12);
            JSONArray bl = new JSONArray();
            for (int i = 0; i < n; i++) {
                boolean ug = r.nextInt(3) == 0;
                int pa = ug ? 0 : 1 + r.nextInt(5000);
                bl.put(ligne(codes[r.nextInt(codes.length)], r.nextInt(41), pa, ug ? 0 : pa + r.nextInt(3000)));
            }
            int grille = FusionUgReconciliation.dpci(bl).length();
            String texte = FusionUgReconciliation.libelleNonPrisEnCompte(grille, bl.length());
            Matcher m = FORME.matcher(texte);
            assertTrue(m.matches(), texte);
            assertEquals(grille, m.group(1) == null ? 1 : Integer.parseInt(m.group(1)),
                    "nombre annoncé = lignes de la grille : " + texte);
            assertTrue(grille >= 1 && grille <= bl.length(), "la grille n'a jamais plus de lignes que le BL");
            assertEquals(grille > 1, texte.startsWith("les "), "pluriel : " + texte);
            assertFalse(texte.startsWith("les 1 ") || texte.startsWith("les 0 "),
                    "jamais « les 1 produit » : " + texte);
            if (grille == 1) {
                seul++;
            }
            if (grille == bl.length()) {
                assertFalse(texte.contains("lignes du BL"), texte);
                sansMention++;
            } else {
                assertEquals(bl.length(), Integer.parseInt(m.group(2)), "lignes du BL : " + texte);
                avecMention++;
            }
        }
        assertTrue(avecMention > 1000 && sansMention > 500 && seul > 100,
                avecMention + " / " + sansMention + " / " + seul);
    }
}
