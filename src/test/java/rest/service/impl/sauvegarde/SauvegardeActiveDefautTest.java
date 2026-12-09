package rest.service.impl.sauvegarde;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 09/12, point 5 : la sauvegarde automatique est desactivee par defaut. Seule la valeur 1 de
 * KEY_SAUVEGARDE_ACTIVE l'active ; reglage absent, 0, vide ou toute autre valeur : coupee.
 */
class SauvegardeActiveDefautTest {

    @Test
    void seuleLaValeurUnActive() {
        assertEquals(false, SauvegardeService.estActive(null), "reglage absent : coupee");
        assertEquals(false, SauvegardeService.estActive(""));
        assertEquals(false, SauvegardeService.estActive("   "));
        assertEquals(false, SauvegardeService.estActive("0"));
        assertEquals(true, SauvegardeService.estActive("1"));
        assertEquals(true, SauvegardeService.estActive(" 1 "), "espaces de saisie sans effet");
        for (String v : new String[] { "oui", "true", "2", "01", "10", "-1", "on", "O" }) {
            assertEquals(false, SauvegardeService.estActive(v), v);
        }
    }

    /** 5 000 valeurs tirees au hasard (graine fixe) : active si et seulement si la valeur, sans espaces, vaut « 1 ». */
    @Test
    void coherenceSurTiragesAuHasard() {
        Random r = new Random(20261209L);
        String alphabet = "01 aA-";
        for (int i = 0; i < 5000; i++) {
            StringBuilder b = new StringBuilder();
            int n = r.nextInt(4);
            for (int k = 0; k < n; k++) {
                b.append(alphabet.charAt(r.nextInt(alphabet.length())));
            }
            String v = r.nextInt(10) == 0 ? null : b.toString();
            assertEquals(v != null && v.trim().equals("1"), SauvegardeService.estActive(v), "« " + v + " »");
        }
    }
}
