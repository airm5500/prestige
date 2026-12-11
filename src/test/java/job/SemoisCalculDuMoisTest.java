package job;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Declenchement du recalcul SEMOIS au demarrage (SemoisService.execute) : il est du des que le dernier calcul n'est pas
 * du mois en cours, annee comprise. Defaut releve le 11/12 (contre-verification Codex) : seul le mois etait compare, un
 * dernier calcul de decembre 2025 passait pour fait en decembre 2026.
 */
class SemoisCalculDuMoisTest {

    @Test
    void casDeReference() {
        LocalDate aujourdhui = LocalDate.of(2026, 12, 11);
        assertEquals(false, SemoisService.calculDuMois(LocalDate.of(2026, 12, 1), aujourdhui), "deja calcule ce mois");
        assertEquals(false, SemoisService.calculDuMois(LocalDate.of(2026, 12, 11), aujourdhui), "calcule aujourd'hui");
        assertEquals(true, SemoisService.calculDuMois(LocalDate.of(2026, 11, 21), aujourdhui), "mois precedent");
        assertEquals(true, SemoisService.calculDuMois(LocalDate.of(2025, 12, 11), aujourdhui),
                "meme mois, annee precedente");
        assertEquals(true, SemoisService.calculDuMois(LocalDate.of(2025, 12, 31), LocalDate.of(2026, 1, 1)),
                "passage d'annee");
        assertEquals(true, SemoisService.calculDuMois(LocalDate.of(2024, 6, 30), aujourdhui), "calcul tres ancien");
    }

    /** Regle : du si et seulement si (annee, mois) du dernier calcul differe de (annee, mois) du jour ; graine fixe. */
    @Test
    void regleSurDixMilleCasTiresAuHasard() {
        Random r = new Random(1112L);
        int dus = 0;
        for (int i = 0; i < 10_000; i++) {
            LocalDate a = LocalDate.of(2020, 1, 1).plusDays(r.nextInt(3650));
            LocalDate d = r.nextInt(4) == 0 ? a.withDayOfMonth(1 + r.nextInt(a.lengthOfMonth()))
                    : a.minusDays(r.nextInt(800));
            boolean attendu = !YearMonth.from(d).equals(YearMonth.from(a));
            assertEquals(attendu, SemoisService.calculDuMois(d, a), d + " -> " + a);
            dus += attendu ? 1 : 0;
        }
        assertEquals(true, dus > 1000 && dus < 9000, "jeu varie : " + dus + " cas dus");
    }
}
