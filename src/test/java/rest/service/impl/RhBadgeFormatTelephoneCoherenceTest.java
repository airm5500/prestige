package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande 79 (Prestige Pointage, 04/12) : le badge du telephone suit le format de la derniere impression faite sur le
 * web. Regles : code-barres imprime → CODE_BARRES ; QR imprime → QR ; jamais imprime (null) → QR, format par defaut du
 * web ; toute autre valeur (colonne retouchee) → QR, comme le web. Une suite d'impressions au hasard : le format servi
 * est toujours celui de la derniere impression (2 000 suites, graine fixe).
 */
class RhBadgeFormatTelephoneCoherenceTest {

    @Test
    void casDeBase() {
        assertEquals("CODE_BARRES", RhBadgeService.formatTelephone("CODE128"));
        assertEquals("QR", RhBadgeService.formatTelephone("QR"));
        assertEquals("QR", RhBadgeService.formatTelephone(null));
        assertEquals("QR", RhBadgeService.formatTelephone(""));
        assertEquals("QR", RhBadgeService.formatTelephone("code128"));
    }

    @Test
    void derniereImpressionAuHasard() {
        Random r = new Random(20261204L);
        for (int i = 0; i < 2000; i++) {
            String garde = null;
            int n = r.nextInt(8);
            for (int k = 0; k < n; k++) {
                garde = r.nextBoolean() ? RhBadgeService.IMPRIME_QR : RhBadgeService.IMPRIME_CODE128;
            }
            String attendu = garde == null || garde.equals("QR") ? "QR" : "CODE_BARRES";
            assertEquals(attendu, RhBadgeService.formatTelephone(garde), "suite " + i + " derniere " + garde);
        }
    }
}
