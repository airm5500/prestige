package dal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Premiere connexion (14/12) : le serveur attend la fin des prechauffages (factory JPA, scripts des ecrans) avant de
 * s'ouvrir, sans depasser un plafond pour l'ensemble. Regles : l'attente rend vrai si et seulement si tous les fils
 * sont finis ; elle ne depasse jamais le plafond (a la marge du planificateur pres) ; elle ne dure pas plus que le plus
 * long des fils quand ils finissent avant le plafond.
 */
class AttentePrechauffageCoherenceTest {

    private static Thread fil(long dureeMs) {
        Thread t = new Thread(() -> {
            try {
                Thread.sleep(dureeMs);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });
        t.setDaemon(true);
        t.start();
        return t;
    }

    @Test
    void plafondDuDemarrageRaisonnable() {
        /* la factory prend 3 a 6 s sur ce poste, 20 a 30 s sur un poste d'officine lent : jamais plus d'une minute */
        assertEquals(60_000L, AppContextListener.PLAFOND_ATTENTE_PRECHAUFFAGE_MS);
    }

    @Test
    void filsFinisAvantLePlafond() {
        long debut = System.currentTimeMillis();
        assertTrue(AppContextListener.attendre(5_000, fil(50), fil(120)));
        long duree = System.currentTimeMillis() - debut;
        assertTrue(duree >= 110 && duree < 2_000, "attente " + duree + " ms");
    }

    @Test
    void filTropLongLePlafondOuvreQuandMeme() {
        Thread lent = fil(5_000);
        long debut = System.currentTimeMillis();
        assertFalse(AppContextListener.attendre(200, fil(10), lent));
        long duree = System.currentTimeMillis() - debut;
        assertTrue(duree >= 190 && duree < 1_500, "attente " + duree + " ms");
        assertTrue(lent.isAlive(), "le prechauffage continue apres l'ouverture");
        lent.interrupt();
    }

    @Test
    void aucunFilOuPlafondNul() {
        assertTrue(AppContextListener.attendre(1_000));
        Thread t = fil(1_000);
        assertFalse(AppContextListener.attendre(0, t));
        t.interrupt();
    }

    @Test
    void interruptionArreteLAttenteSansLever() throws Exception {
        Thread lent = fil(5_000);
        boolean[] rendu = { true };
        Thread attente = new Thread(() -> rendu[0] = AppContextListener.attendre(10_000, lent));
        attente.start();
        Thread.sleep(100);
        attente.interrupt();
        attente.join(2_000);
        assertFalse(attente.isAlive());
        assertFalse(rendu[0]);
        lent.interrupt();
    }

    /** Tirages au hasard (graine fixe) : durees des fils et plafond varies, dont plafond atteint et fils deja finis. */
    @Test
    void reglesSurDesTiragesAuHasard() throws Exception {
        Random r = new Random(1412);
        for (int i = 0; i < 60; i++) {
            int n = 1 + r.nextInt(3);
            long plafond = 40 + r.nextInt(160);
            long[] durees = new long[n];
            Thread[] fils = new Thread[n];
            long plusLong = 0;
            for (int k = 0; k < n; k++) {
                durees[k] = r.nextInt(5) == 0 ? 0 : r.nextInt(300);
                plusLong = Math.max(plusLong, durees[k]);
                fils[k] = fil(durees[k]);
            }
            long debut = System.currentTimeMillis();
            boolean finis = AppContextListener.attendre(plafond, fils);
            long duree = System.currentTimeMillis() - debut;
            boolean tousFinis = true;
            for (Thread f : fils) {
                tousFinis &= !f.isAlive();
            }
            /*
             * « finis » vrai => tous finis (un fil fini le reste) ; l'inverse n'est pas controlable sans course : un
             * fil peut finir juste apres le plafond, entre l'attente et ce controle
             */
            assertTrue(!finis || tousFinis, "tirage " + i);
            assertTrue(duree <= plafond + 150, "tirage " + i + " : " + duree + " ms pour un plafond de " + plafond);
            if (plusLong + 60 < plafond) {
                assertTrue(finis, "tirage " + i + " : fils de " + plusLong + " ms, plafond " + plafond);
            }
            if (plusLong > plafond + 100) {
                assertFalse(finis, "tirage " + i + " : fils de " + plusLong + " ms, plafond " + plafond);
            }
            for (Thread f : fils) {
                f.interrupt();
            }
        }
    }
}
