package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.util.Date;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * J28-7 : {@link JourHeure#date(String, String)} remplace {@code toolkits.utils.date.getDate(jour, heure)}. Même date
 * rendue pour toute entrée (jour valide, mois ou jour hors bornes, heure 00:00 / 23:59 / quelconque, entrée sans barre,
 * vide, nulle, illisible), mais rien sur la sortie standard. Les cas où l'ancienne méthode rend « maintenant » (entrée
 * illisible) sont comparés à quelques secondes près.
 */
public class JourHeureCoherenceTest {

    private static final long GRAINE = 20261129L;
    private static final int CAS = 20_000;
    private static final long MARGE_MAINTENANT_MS = 5_000;

    private static String deux(int v) {
        return v < 10 ? "0" + v : String.valueOf(v);
    }

    private static String jourAuHasard(Random r) {
        switch (r.nextInt(12)) {
        case 0:
            return null;
        case 1:
            return "";
        case 2:
            return "2026-11-24"; // sans barre : l'ancienne méthode rend « maintenant »
        case 3:
            return "2026/11"; // incomplet
        case 4:
            return "abcd/ef/gh"; // illisible
        case 5:
            return (2000 + r.nextInt(40)) + "/" + (1 + r.nextInt(14)) + "/" + (r.nextInt(34)); // hors bornes, toléré
        default:
            return (2000 + r.nextInt(40)) + "/" + deux(1 + r.nextInt(12)) + "/" + deux(1 + r.nextInt(28));
        }
    }

    private static String heureAuHasard(Random r) {
        switch (r.nextInt(6)) {
        case 0:
            return "00:00";
        case 1:
            return "23:59";
        case 2:
            return null;
        case 3:
            return "xx:yy";
        default:
            return deux(r.nextInt(24)) + ":" + deux(r.nextInt(60));
        }
    }

    @Test
    public void memeDateQueLaBoiteAOutilsSansRienImprimer() {
        Random r = new Random(GRAINE);
        PrintStream sortie = System.out;
        int maintenant = 0, exactes = 0;
        try {
            for (int i = 0; i < CAS; i++) {
                String jour = jourAuHasard(r), heure = heureAuHasard(r);

                ByteArrayOutputStream ancienne = new ByteArrayOutputStream();
                System.setOut(new PrintStream(ancienne, true));
                Date attendu = toolkits.utils.date.getDate(jour, heure);

                ByteArrayOutputStream nouvelle = new ByteArrayOutputStream();
                System.setOut(new PrintStream(nouvelle, true));
                Date obtenu = JourHeure.date(jour, heure);
                System.setOut(sortie);

                assertEquals("", nouvelle.toString(), "rien imprimé pour (" + jour + ", " + heure + ")");
                if (jour != null && jour.split("/").length >= 3) {
                    // témoin du défaut : l'ancienne méthode imprime l'heure, le jour et la date
                    assertTrue(ancienne.size() > 0, "la boîte à outils imprime");
                }
                assertTrue(obtenu != null, "jamais nulle");
                if (Math.abs(attendu.getTime() - System.currentTimeMillis()) < MARGE_MAINTENANT_MS) {
                    maintenant++;
                    assertTrue(Math.abs(obtenu.getTime() - attendu.getTime()) < MARGE_MAINTENANT_MS,
                            "« maintenant » comme l'ancienne pour (" + jour + ", " + heure + ")");
                } else {
                    exactes++;
                    assertEquals(attendu, obtenu, "(" + jour + ", " + heure + ")");
                }
            }
        } finally {
            System.setOut(sortie);
        }
        assertTrue(exactes > CAS / 4 && maintenant > CAS / 20,
                "des cas exacts et des cas « maintenant » : " + exactes + " / " + maintenant);
    }

    @Test
    public void bornesDuJour() {
        Date debut = JourHeure.date("2026/11/24", "00:00"), fin = JourHeure.date("2026/11/24", "23:59");
        assertEquals(23 * 3_600_000L + 59 * 60_000L, fin.getTime() - debut.getTime());
    }
}
