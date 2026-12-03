package rest.service.ticketmonnaie;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Lot 6 (suite) : part ticket monnaie de la balance parapharmacie. Pour chaque vente, la part ticket est la part hors
 * chiffre d'affaires de la ligne « Ticket monnaie », bornee au montant para ; le reste va au mode de la vente. Regles
 * verifiees sur des milliers de journees tirees au hasard (graine fixe), avec annulations :
 * <ul>
 * <li>colonne ticket + colonne du mode = montant para, vente par vente et sur la journee ;</li>
 * <li>la part ticket et le reste ont le signe de la vente (jamais d'especes negatives sur une vente) ;</li>
 * <li>la part ticket ne depasse jamais la part hors CA de la ligne ticket ; ticket superieur au para : reste 0 ;</li>
 * <li>une vente annulee (montants opposes) s'annule dans les deux colonnes.</li>
 * </ul>
 */
class TicketMonnaieBalanceParaCoherenceTest {

    @Test
    @DisplayName("Coherence : 2 000 journees de 1 a 40 ventes, ticket + reste = para, annulations nulles")
    void journees() {
        Random r = new Random(20261203L);
        long ventesAvecTicket = 0, ticketCouvreTout = 0, annulations = 0, sansTicket = 0;
        for (int j = 0; j < 2_000; j++) {
            int n = 1 + r.nextInt(40);
            long totalPara = 0, totalTicket = 0, totalReste = 0;
            for (int k = 0; k < n; k++) {
                int para = r.nextInt(10) == 0 ? 0 : 1 + r.nextInt(60_000);
                long ticket;
                switch (r.nextInt(5)) {
                case 0:
                    ticket = 0;
                    sansTicket++;
                    break;
                case 1:
                    ticket = para + r.nextInt(5_000); // ticket plus grand que la part para
                    break;
                default:
                    ticket = r.nextInt(Math.max(1, para + 1));
                }
                int part = TicketMonnaieRegles.partTicketPara(para, ticket);
                int reste = para - part;
                assertEquals(para, part + reste);
                assertTrue(part >= 0 && reste >= 0, "signe de la vente : " + para + " / " + ticket);
                assertTrue(part <= ticket, "part au plus la part hors CA du ticket");
                if (ticket >= para) {
                    assertEquals(0, reste, "ticket couvrant tout le para : aucune espece");
                    ticketCouvreTout++;
                } else {
                    assertEquals(ticket, part);
                }
                if (ticket > 0) {
                    ventesAvecTicket++;
                }
                totalPara += para;
                totalTicket += part;
                totalReste += reste;
                if (r.nextInt(6) == 0) {
                    // annulation : la vente est contre-passee (montant para et part hors CA opposes)
                    int partA = TicketMonnaieRegles.partTicketPara(-para, -ticket);
                    int resteA = -para - partA;
                    assertEquals(-part, partA, "annulation : part ticket opposee");
                    assertEquals(-reste, resteA, "annulation : reste oppose");
                    assertTrue(partA <= 0 && resteA <= 0);
                    totalPara -= para;
                    totalTicket += partA;
                    totalReste += resteA;
                    annulations++;
                }
            }
            assertEquals(totalPara, totalTicket + totalReste, "journee : colonnes = montant para");
        }
        assertTrue(ventesAvecTicket > 10_000 && ticketCouvreTout > 3_000 && annulations > 2_000 && sansTicket > 3_000,
                "jeu d'essai varie : " + ventesAvecTicket + " / " + ticketCouvreTout + " / " + annulations + " / "
                        + sansTicket);
    }

    @Test
    @DisplayName("Cas limites : zero, ticket nul ou negatif, para negatif, depassements")
    void casLimites() {
        assertEquals(0, TicketMonnaieRegles.partTicketPara(0, 500));
        assertEquals(0, TicketMonnaieRegles.partTicketPara(2925, 0));
        assertEquals(300, TicketMonnaieRegles.partTicketPara(2925, 300));
        assertEquals(2925, TicketMonnaieRegles.partTicketPara(2925, 2925));
        assertEquals(2925, TicketMonnaieRegles.partTicketPara(2925, 9900));
        assertEquals(0, TicketMonnaieRegles.partTicketPara(2925, -300));
        assertEquals(-300, TicketMonnaieRegles.partTicketPara(-2925, -300));
        assertEquals(-2925, TicketMonnaieRegles.partTicketPara(-2925, -9900));
        assertEquals(0, TicketMonnaieRegles.partTicketPara(-2925, 300));
        assertEquals(Integer.MAX_VALUE, TicketMonnaieRegles.partTicketPara(Integer.MAX_VALUE, Long.MAX_VALUE));
        assertEquals(Integer.MIN_VALUE, TicketMonnaieRegles.partTicketPara(Integer.MIN_VALUE, Long.MIN_VALUE));
    }
}
