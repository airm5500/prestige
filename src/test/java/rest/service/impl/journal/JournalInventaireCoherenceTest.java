package rest.service.impl.journal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.achats.ModificationBl;

/**
 * Plan du 08/12, point 1 : ligne d'historique de fiche ecrite pour chaque produit d'un inventaire cloture. Sur 20 000
 * lignes tirees au hasard (graine fixe), stocks de -50 a 200 000, rayon et reserve. Regles :
 * <ul>
 * <li>le detail se relit en un seul champ « Stock rayon » ou « Stock réserve » : avant = stock theorique, apres = stock
 * compte, a l'unite pres (separateur de milliers retire) ;</li>
 * <li>ecart = compte - theorique, signe explicite (+3, -2), « aucun écart » quand il est nul ;</li>
 * <li>la description porte le numero et le nom de l'inventaire, et l'ecart ; elle tient dans la colonne (2 000) ;</li>
 * <li>un nom d'inventaire tres long est raccourci, jamais le numero ni l'ecart.</li>
 * </ul>
 */
class JournalInventaireCoherenceTest {

    private static int entier(String s) {
        return Integer.parseInt(s.replace(" ", ""));
    }

    @Test
    void vingtMilleLignesDInventaire() {
        Random r = new Random(20261208L);
        int nuls = 0;
        int positifs = 0;
        int negatifs = 0;
        for (int i = 0; i < 20_000; i++) {
            int theorique = r.nextInt(10) == 0 ? -r.nextInt(50) : r.nextInt(i % 7 == 0 ? 200_000 : 300);
            int compte = r.nextInt(5) == 0 ? theorique : Math.max(0, theorique + r.nextInt(41) - 20);
            boolean reserve = r.nextBoolean();
            String numero = String.valueOf(1_000_000L + r.nextInt(900_000_000));
            String nom = i % 500 == 0 ? "Inventaire très long ".repeat(200)
                    : "Inventaire " + (reserve ? "reserve" : "rayon") + " " + i;

            List<ModificationBl.Champ> champs = ModificationBl
                    .lire(JournalInventaire.detail(reserve, theorique, compte));
            assertEquals(1, champs.size(), "un seul champ");
            assertEquals(reserve ? "Stock réserve" : "Stock rayon", champs.get(0).libelle);
            assertEquals(theorique, entier(champs.get(0).avant), "avant = theorique");
            assertEquals(compte, entier(champs.get(0).apres), "apres = compte");

            int ecart = compte - theorique;
            String e = JournalInventaire.ecart(theorique, compte);
            if (ecart == 0) {
                assertEquals("aucun écart", e);
                nuls++;
            } else {
                assertEquals(ecart, entier(e.replace("écart ", "").replace("+", "")), "ecart = compte - theorique");
                assertTrue(e.startsWith(ecart > 0 ? "écart +" : "écart -"), e);
                if (ecart > 0) {
                    positifs++;
                } else {
                    negatifs++;
                }
            }

            String d = JournalInventaire.description(numero, nom, reserve, theorique, compte);
            assertTrue(d.length() <= 2000, "tient dans la colonne");
            assertTrue(d.startsWith("Inventaire " + (reserve ? "réserve" : "rayon") + " n° " + numero), d);
            assertTrue(d.endsWith(" : " + e), d);
        }
        assertTrue(nuls > 1000 && positifs > 1000 && negatifs > 1000, nuls + "/" + positifs + "/" + negatifs);
    }

    @Test
    void casChoisis() {
        assertEquals("Stock rayon : avant 10 → après 13", JournalInventaire.detail(false, 10, 13));
        assertEquals("Stock réserve : avant 1 200 → après 0", JournalInventaire.detail(true, 1200, 0));
        assertEquals("écart +3", JournalInventaire.ecart(10, 13));
        assertEquals("écart -23", JournalInventaire.ecart(120, 97));
        assertEquals("écart +4", JournalInventaire.ecart(0, 4));
        assertEquals("aucun écart", JournalInventaire.ecart(5, 5));
        assertEquals("Inventaire rayon n° 42 « Rayon A » : écart -2",
                JournalInventaire.description("42", "Rayon A", false, 8, 6));
        assertEquals("Inventaire réserve n° 7 : aucun écart", JournalInventaire.description("7", " ", true, 3, 3));
    }
}
