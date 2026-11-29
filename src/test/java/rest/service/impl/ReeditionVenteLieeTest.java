package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 9 : reedition d'une vente combinee depuis « Ventes terminees ». Clic sur la vente a credit
 * (assurance) : son ticket seul ; clic sur la vente comptant : le ticket combine seul. Sans vente liee : la
 * reimpression d'avant, inchangee.
 */
class ReeditionVenteLieeTest {

    @Test
    @DisplayName("Vente liee : assurance = son ticket sans le combine ; comptant = combine seul")
    void venteLiee() {
        assertEquals(GenerateTicketServiceImpl.Reedition.TICKET_ASSURANCE_SANS_COMBINE,
                GenerateTicketServiceImpl.choixReedition(false, true));
        assertEquals(GenerateTicketServiceImpl.Reedition.COMBINE_SEUL,
                GenerateTicketServiceImpl.choixReedition(true, true));
    }

    @Test
    @DisplayName("Sans vente liee : reimpression habituelle")
    void sansVenteLiee() {
        assertEquals(GenerateTicketServiceImpl.Reedition.TICKET_ASSURANCE,
                GenerateTicketServiceImpl.choixReedition(false, false));
        assertEquals(GenerateTicketServiceImpl.Reedition.TICKET_COMPTANT,
                GenerateTicketServiceImpl.choixReedition(true, false));
    }
}
