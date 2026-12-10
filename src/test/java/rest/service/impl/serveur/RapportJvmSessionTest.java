package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Support du 08/12 (domain3) : une relance ratee faute de memoire de la machine ecrit un hs_err_pid (« There is
 * insufficient memory for the Java Runtime Environment to continue ») apres la fin de la session tombee ; il etait
 * rattache a cette session (cause PLANTAGE_JVM au lieu de la vraie cause). Le rapport donne la duree de vie de la JVM
 * (« elapsed time ») : date du rapport - duree = demarrage de la JVM qui a plante. Si elle a demarre apres le dernier
 * signe de vie de la session, ce n'est pas le rapport de cette session.
 */
class RapportJvmSessionTest {

    private static final LocalDateTime SIGNE = LocalDateTime.of(2026, 12, 8, 14, 10);

    private static String rapport(String duree) {
        return "#\n# There is insufficient memory for the Java Runtime Environment to continue.\n"
                + "# Native memory allocation (malloc) failed to allocate 1048576 bytes\n#\n"
                + "---------------  S U M M A R Y ------------\n\n"
                + "Time: Tue Dec  8 14:31:02 2026 Afr elapsed time: " + duree + "\n";
    }

    @Test
    void releveLaDureeDeVieDesFormatsJdk8A17() {
        assertEquals(3.0, CauseArret.dureeDeVieJvm(rapport("3 seconds (0d 0h 0m 3s)")));
        assertEquals(2.456789, CauseArret.dureeDeVieJvm(rapport("2.456789 seconds (0d 0h 0m 2s)")), 1e-9);
        assertEquals(93784.0, CauseArret.dureeDeVieJvm(rapport("93784 seconds (1d 2h 3m 4s)")));
        assertNull(CauseArret.dureeDeVieJvm("# rapport tronque, sans ligne Time"));
        assertNull(CauseArret.dureeDeVieJvm(null));
    }

    @Test
    void relanceRateeApresLaSessionNestPasRattachee() {
        /* session tombee a 14:10 ; relance a 14:31, plantage au bout de 2 s */
        assertFalse(CauseArret.rapportJvmDeLaSession(SIGNE.plusMinutes(21), rapport("2 seconds (0d 0h 0m 2s)"), SIGNE));
    }

    @Test
    void plantageDeLaSessionResteRattache() {
        /* JVM demarree la veille, plantage 1 min apres le dernier battement */
        assertTrue(
                CauseArret.rapportJvmDeLaSession(SIGNE.plusMinutes(1), rapport("86460 seconds (1d 0h 1m 0s)"), SIGNE));
    }

    @Test
    void sansDureeLisibleLaRegleDAvantSApplique() {
        assertTrue(CauseArret.rapportJvmDeLaSession(SIGNE.plusMinutes(21), "rapport sans ligne Time", SIGNE));
        assertTrue(CauseArret.rapportJvmDeLaSession(SIGNE.minusMinutes(4), null, SIGNE));
        assertFalse(CauseArret.rapportJvmDeLaSession(SIGNE.minusMinutes(6), null, SIGNE));
        assertFalse(
                CauseArret.rapportJvmDeLaSession(SIGNE.minusMinutes(6), rapport("86400 seconds (1d 0h 0m 0s)"), SIGNE));
    }

    /**
     * Retour de Codex (point 15) : passage a l'heure d'ete a Paris le 29/03/2026 (02:00 -> 03:00). Dernier battement a
     * 01:59 (heure d'hiver, 00:59 UTC), rapport ecrit a 03:01 (heure d'ete, 01:01 UTC) par une JVM vieille de 600 s :
     * elle tournait depuis 00:51 UTC, avant le battement ; c'est bien le rapport de la session.
     */
    @Test
    void passageALHeureDEteComparaisonSurLesInstants() {
        java.time.ZoneId paris = java.time.ZoneId.of("Europe/Paris");
        LocalDateTime signe = LocalDateTime.of(2026, 3, 29, 1, 59);
        java.time.Instant ecrit = LocalDateTime.of(2026, 3, 29, 3, 1).atZone(paris).toInstant();
        assertTrue(CauseArret.rapportJvmDeLaSession(ecrit, rapport("600.000000 seconds (0d 0h 10m 0s)"), signe, paris));
        /* relance ratee a 03:01 heure d'ete, JVM vieille de 30 s : demarree apres le battement */
        assertFalse(CauseArret.rapportJvmDeLaSession(ecrit, rapport("30.000000 seconds (0d 0h 0m 30s)"), signe, paris));
        /* fuseau sans changement d'heure (Abidjan) : meme resultat que la regle en heures locales */
        java.time.ZoneId abidjan = java.time.ZoneId.of("Africa/Abidjan");
        assertFalse(CauseArret.rapportJvmDeLaSession(SIGNE.plusMinutes(21).atZone(abidjan).toInstant(),
                rapport("2 seconds (x)"), SIGNE, abidjan));
        assertTrue(CauseArret.rapportJvmDeLaSession(SIGNE.plusMinutes(1).atZone(abidjan).toInstant(),
                rapport("86460 seconds (x)"), SIGNE, abidjan));
    }

    /** Coherence, graine fixe : rattache si et seulement si la JVM du rapport vivait au dernier signe de vie. */
    @Test
    void coherenceSurDesMilliersDeCas() {
        Random r = new Random(812);
        for (int k = 0; k < 5000; k++) {
            long apresSigneS = r.nextInt(7200) - 300; /* rapport ecrit de -5 min a +2 h autour du signe */
            long vieS = r.nextInt(5) == 0 ? r.nextInt(60) : r.nextInt(200000);
            LocalDateTime modifie = SIGNE.plusSeconds(apresSigneS);
            boolean attendu = !modifie.minusSeconds(vieS).isAfter(SIGNE);
            assertEquals(attendu, CauseArret.rapportJvmDeLaSession(modifie, rapport(vieS + " seconds (x)"), SIGNE),
                    "rapport " + apresSigneS + " s apres le signe, JVM vieille de " + vieS + " s");
        }
    }
}
