package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TPreenregistrementDetail;
import java.util.Random;
import org.junit.jupiter.api.Test;

/** Plan du 27/12, point 6 : mention d'avoir et nombre de tickets d'une vente avec avoir. */
class TicketAvoirCoherenceTest {

    private static String mention(Integer quantite, Integer avoir) {
        TPreenregistrementDetail d = new TPreenregistrementDetail();
        d.setIntQUANTITY(quantite);
        d.setIntAVOIR(avoir);
        return GenerateTicketServiceImpl.mentionAvoir(d);
    }

    @Test
    void mentionSeulementSiLaPharmacieDoitUnProduit() {
        assertEquals("EN AVOIR : 1 sur 2", mention(2, 1));
        assertEquals("EN AVOIR : 12 sur 12", mention(12, 12));
        assertNull(mention(2, 0));
        assertNull(mention(1, -1));
        assertNull(mention(1, null));
    }

    @Test
    void totalDeTicketsSurDesMilliersDeVentes() {
        Random r = new Random(20261227L);
        for (int i = 0; i < 10000; i++) {
            int copies = 1 + r.nextInt(3), voulus = r.nextInt(6), organismes = r.nextInt(4);
            int recus = GenerateTicketServiceImpl.exemplairesAvoir(copies, voulus, organismes);
            assertTrue(recus >= copies, "jamais moins qu'une vente ordinaire");
            assertEquals(Math.max(voulus, organismes + copies), organismes + recus, "total de tickets");
        }
        assertEquals(2, GenerateTicketServiceImpl.exemplairesAvoir(1, 2, 0));
        assertEquals(1, GenerateTicketServiceImpl.exemplairesAvoir(1, 2, 1));
        assertEquals(1, GenerateTicketServiceImpl.exemplairesAvoir(1, 0, 0));
    }
}
