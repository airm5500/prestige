package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.AddLot;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 5 : ajout d'un lot depuis la fiche article, memes regles de date que la commande en cours. Sur
 * des milliers de saisies tirees au hasard (graine fixe), sous toutes les formes (01/27, 0127, 012027, 010127,
 * 01/01/2027, aaaa-mm-jj envoye par l'ecran) :
 * <ul>
 * <li>accepte si et seulement si la date existe et n'est pas passee ; la date enregistree est celle attendue
 * (mois/annee = dernier jour du mois), au format aaaa-mm-jj ;</li>
 * <li>toutes les formes d'une meme date donnent la meme date enregistree ;</li>
 * <li>refus : motif et champ en cause (date passee, impossible, illisible ; numero de lot vide).</li>
 * </ul>
 */
class FicheArticleAjoutLotCoherenceTest {

    private static final LocalDate AUJOURDHUI = LocalDate.of(2026, 11, 29);

    private static AddLot lot(String numLot, String date) {
        AddLot a = new AddLot();
        a.setProduitId("P1");
        a.setNumLot(numLot);
        a.setDatePeremption(date);
        a.setQuantity(3);
        return a;
    }

    private static String deux(int v) {
        return (v < 10 ? "0" : "") + v;
    }

    @Test
    void formesDeDatesSurDesMilliersDeCas() {
        Random r = new Random(20261129L);
        int acceptes = 0, refuses = 0;
        for (int i = 0; i < 6000; i++) {
            LocalDate d = AUJOURDHUI.plusDays(r.nextInt(3000) - 900);
            LocalDate finMois = YearMonth.from(d).atEndOfMonth();
            String aa = String.valueOf(d.getYear()).substring(2);
            String[][] formes = { { d.toString(), d.toString() },
                    { deux(d.getDayOfMonth()) + "/" + deux(d.getMonthValue()) + "/" + d.getYear(), d.toString() },
                    { deux(d.getDayOfMonth()) + deux(d.getMonthValue()) + aa, d.toString() },
                    { deux(d.getMonthValue()) + "/" + aa, finMois.toString() },
                    { deux(d.getMonthValue()) + aa, finMois.toString() },
                    { deux(d.getMonthValue()) + d.getYear(), finMois.toString() } };
            for (String[] f : formes) {
                AddLot a = lot(" L" + i + " ", f[0]);
                JSONObject refus = FicheArticleRessource.refusLot(a, AUJOURDHUI);
                boolean attenduOk = !LocalDate.parse(f[1]).isBefore(AUJOURDHUI);
                if (attenduOk) {
                    assertNull(refus, f[0] + " doit etre accepte");
                    assertEquals(f[1], a.getDatePeremption(), "date enregistree pour " + f[0]);
                    assertEquals("L" + i, a.getNumLot(), "numero de lot sans espaces");
                    acceptes++;
                } else {
                    assertNotNull(refus, f[0] + " (passee) doit etre refuse");
                    assertEquals("datePeremption", refus.getString("champ"));
                    assertTrue(refus.getString("message").startsWith("Date passée : "), refus.toString());
                    assertEquals(f[0], a.getDatePeremption(), "rien n'est modifie en cas de refus");
                    refuses++;
                }
            }
        }
        assertTrue(acceptes > 1000 && refuses > 1000, "jeu varie : " + acceptes + " / " + refuses);
    }

    @Test
    void aujourdhuiAccepteHierRefuse() {
        assertNull(FicheArticleRessource.refusLot(lot("A", "2026-11-29"), AUJOURDHUI));
        assertNull(FicheArticleRessource.refusLot(lot("A", "11/26"), AUJOURDHUI), "fin du mois courant");
        assertEquals("Date passée : 28/11/2026.",
                FicheArticleRessource.refusLot(lot("A", "2026-11-28"), AUJOURDHUI).getString("message"));
        assertEquals("datePeremption",
                FicheArticleRessource.refusLot(lot("A", "10/26"), AUJOURDHUI).getString("champ"));
    }

    @Test
    void refusAvecMotifEtChamp() {
        for (String impossible : new String[] { "13/27", "320127", "2027-02-30", "31/02/2027" }) {
            JSONObject x = FicheArticleRessource.refusLot(lot("A", impossible), AUJOURDHUI);
            assertNotNull(x, impossible);
            assertEquals("datePeremption", x.getString("champ"));
            assertTrue(x.getString("message").startsWith("Date impossible"), impossible + " : " + x);
        }
        for (String illisible : new String[] { "abc", "1/2/3/4", "27" }) {
            JSONObject x = FicheArticleRessource.refusLot(lot("A", illisible), AUJOURDHUI);
            assertTrue(x.getString("message").startsWith("Date non reconnue"), illisible + " : " + x);
        }
        for (String vide : new String[] { null, "", "  " }) {
            assertEquals("Date de péremption vide.",
                    FicheArticleRessource.refusLot(lot("A", vide), AUJOURDHUI).getString("message"));
            JSONObject x = FicheArticleRessource.refusLot(lot(vide, "01/28"), AUJOURDHUI);
            assertEquals("numLot", x.getString("champ"));
            assertEquals("Numéro de lot vide.", x.getString("message"));
        }
        AddLot sansProduit = lot("A", "01/28");
        sansProduit.setProduitId(" ");
        assertEquals("produit", FicheArticleRessource.refusLot(sansProduit, AUJOURDHUI).getString("champ"));
    }
}
