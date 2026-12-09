package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;

import rest.service.ticket.RenduTicket;

/**
 * Plan du 08/12, point 7 : largeur de l'image du ticket. Regles :
 * <ul>
 * <li>largeur demandee : elle seule compte (applications mobiles), ramenee a 58 ou 80 mm ;</li>
 * <li>sans largeur, l'apercu du poste (« reedition », « depot ») prend la largeur de l'imprimante du poste ;</li>
 * <li>sans largeur, les autres types gardent 80 mm, et l'imprimante du poste n'est jamais interrogee ;</li>
 * <li>le resultat est toujours 58 ou 80, et l'image affichee aux deux tiers tient dans la fenetre (440 px utiles).</li>
 * </ul>
 */
class ApercuTicketLargeurCoherenceTest {

    private static final String[] TYPES = { "vno", "vo", "prevente", "modifiee", "reedition", "depot", "autre", null };

    private static int oracle(String type, Integer largeur, int poste) {
        int brut = largeur != null ? largeur : ("reedition".equals(type) || "depot".equals(type) ? poste : 80);
        return brut <= 58 ? 58 : 80;
    }

    @Test
    void casChoisis() {
        assertEquals(58, SalesRessource.largeurImage("reedition", null, () -> 58));
        assertEquals(80, SalesRessource.largeurImage("depot", null, () -> 80));
        assertEquals(80, SalesRessource.largeurImage("vno", null, () -> 58));
        assertEquals(58, SalesRessource.largeurImage("reedition", 58, () -> 80));
        assertEquals(80, SalesRessource.largeurImage("vo", 100, () -> 58));
        assertEquals(58, SalesRessource.largeurImage("prevente", 57, () -> 80));
        assertEquals(58, SalesRessource.largeurImage("depot", null, () -> 0));
    }

    @Test
    void milliersDeCasAuHasard() {
        Random r = new Random(20261208L);
        for (int i = 0; i < 20000; i++) {
            String type = TYPES[r.nextInt(TYPES.length)];
            Integer largeur = r.nextInt(3) == 0 ? null : r.nextInt(200) - 20;
            int poste = r.nextInt(200) - 20;
            AtomicInteger appels = new AtomicInteger();
            int mm = SalesRessource.largeurImage(type, largeur, () -> {
                appels.incrementAndGet();
                return poste;
            });
            String cas = type + " / " + largeur + " / " + poste;
            assertEquals(oracle(type, largeur, poste), mm, cas);
            assertTrue(mm == 58 || mm == 80, cas);
            boolean posteAttendu = largeur == null && ("reedition".equals(type) || "depot".equals(type));
            assertEquals(posteAttendu ? 1 : 0, appels.get(), cas);
            assertTrue(Math.round(RenduTicket.pointsLargeur(mm, 203) / 1.5) <= 440, cas);
        }
    }
}
