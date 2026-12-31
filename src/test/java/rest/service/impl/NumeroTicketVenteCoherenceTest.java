package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;
import util.TelephoneCi;

/** Plan du 31/12, point 4 : quel numero recoit le ticket, et quand il est note sur la vente. */
class NumeroTicketVenteCoherenceTest {

    private static final String[] VALEURS = { null, "", "  ", "0700000001", "07 00 00 00 02", "+225 0500000003",
            "2722000004", "ABIDJAN", "08473750", "+33612345678" };

    @Test
    void laVenteAvantLaFicheEtJamaisUnNumeroInutilisable() {
        Random r = new Random(3112);
        for (int i = 0; i < 20000; i++) {
            String v = VALEURS[r.nextInt(VALEURS.length)], t = VALEURS[r.nextInt(VALEURS.length)],
                    a = VALEURS[r.nextInt(VALEURS.length)], saisi = VALEURS[r.nextInt(VALEURS.length)];
            NumeroTicketVenteService.Numero n = NumeroTicketVenteService.choisir(v, t, a);
            boolean vv = TelephoneCi.controler(v).isValide(), vt = TelephoneCi.controler(t).isValide(),
                    va = TelephoneCi.controler(a).isValide(), vs = TelephoneCi.controler(saisi).isValide();
            assertEquals(vv ? "VENTE" : vt || va ? "CLIENT" : "", n.source);
            String attendu = vv ? v : vt ? t : va ? a : null;
            assertEquals(attendu == null ? "" : TelephoneCi.controler(attendu).getLocal(), n.numero);
            boolean note = NumeroTicketVenteService.aNoter(n, saisi);
            if (vv || !vs) {
                assertFalse(note, "un numero valide de la vente n'est jamais remplace, un invalide jamais note");
            } else {
                assertEquals(!TelephoneCi.controler(saisi).getLocal().equals(n.numero), note);
            }
        }
        assertTrue(NumeroTicketVenteService.aNoter(NumeroTicketVenteService.choisir("", "", ""), "0700000001"));
    }
}
