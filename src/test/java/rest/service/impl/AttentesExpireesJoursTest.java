package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Ventes en attente expirées (demande du 29/11) : serveur éteint plusieurs jours, toutes les attentes des jours non
 * traités sont reprises au passage suivant, au plus 31 jours en arrière ; jamais passé : la veille seule.
 */
class AttentesExpireesJoursTest {

    private static final LocalDate LUNDI = LocalDate.of(2026, 11, 30);

    @Test
    void weekEndEteint_vendrediSamediDimancheTraites() {
        /* dernier passage vendredi 00:10 (il a traité jeudi) : vendredi, samedi et dimanche sont repris lundi */
        assertEquals(LocalDate.of(2026, 11, 27),
                SalesStatsServiceImpl.debutAttentesExpirees(LocalDate.of(2026, 11, 27), LUNDI));
    }

    @Test
    void casLimites() {
        assertEquals(LUNDI.minusDays(1), SalesStatsServiceImpl.debutAttentesExpirees(null, LUNDI),
                "jamais passé : la veille");
        assertEquals(LUNDI.minusDays(1), SalesStatsServiceImpl.debutAttentesExpirees(LUNDI.minusDays(1), LUNDI),
                "passé hier");
        assertEquals(LUNDI, SalesStatsServiceImpl.debutAttentesExpirees(LUNDI, LUNDI), "déjà passé aujourd'hui : rien");
        assertEquals(LUNDI.minusDays(31), SalesStatsServiceImpl.debutAttentesExpirees(LUNDI.minusDays(200), LUNDI),
                "plafond");
    }

    @Test
    void regles_surDesMilliersDeCas() {
        Random r = new Random(29112026L);
        for (int i = 0; i < 20_000; i++) {
            LocalDate jour = LocalDate.of(2026, 1, 1).plusDays(r.nextInt(700));
            LocalDate dernier = r.nextInt(10) == 0 ? null : jour.minusDays(r.nextInt(80) - 2);
            LocalDate d = SalesStatsServiceImpl.debutAttentesExpirees(dernier, jour);
            assertFalse(d.isAfter(jour), "jamais après aujourd'hui");
            assertFalse(d.isBefore(jour.minusDays(SalesStatsServiceImpl.JOURS_RATTRAPAGE_MAX)), "plafond");
            if (dernier == null) {
                assertEquals(jour.minusDays(1), d);
            } else if (!dernier.isBefore(jour)) {
                assertEquals(jour, d, "déjà fait aujourd'hui : période vide");
            } else {
                /* aucun jour entre le dernier passage et hier n'est oublié (dans la limite du plafond) */
                assertTrue(!d.isAfter(dernier) || dernier.isBefore(jour.minusDays(31)), dernier + " / " + d);
                assertTrue(!d.isAfter(jour.minusDays(1)), "la veille est toujours traitée");
            }
        }
    }
}
