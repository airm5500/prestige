package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import dal.enumeration.TypeTransaction;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Defaut soupconne par Codex le 20/12 (point 2), confirme par caisse/test-ticketz-annulation-lendemain-2012.js : une
 * vente differee annulee un autre jour cree, a la date d'annulation, une contre-ecriture au reste NEGATIF que la
 * balance compte (valeurs signees) ; le ticket Z l'ignorait. A J+1, le Z ne suivait pas la balance ; sur J..J+1, il
 * gardait le differe d'une vente annulee.
 *
 * <p>
 * Regle : pour un mouvement de vente en especes du parcours normal (type de mouvement de caisse 9 au comptant, 8 a
 * credit), le differe porte au Z est le reste du mouvement, signe : une vente et son annulation se compensent.
 */
class TicketZDiffereAnnulationTest {

    private static final String MVT_VENTE_COMPTANT = "9";
    private static final String MVT_VENTE_CREDIT = "8";

    @Test
    void annulationUnAutreJourRetireLeDiffere() {
        assertEquals(-9810,
                GenerateTicketServiceImpl.differeEspeces(TypeTransaction.VENTE_COMPTANT, MVT_VENTE_COMPTANT, -9810));
        assertEquals(-6240,
                GenerateTicketServiceImpl.differeEspeces(TypeTransaction.VENTE_COMPTANT, MVT_VENTE_COMPTANT, -6240));
        assertEquals(-675,
                GenerateTicketServiceImpl.differeEspeces(TypeTransaction.VENTE_CREDIT, MVT_VENTE_CREDIT, -675));
    }

    @Test
    void venteEtSonAnnulationSeCompensent() {
        Random r = new Random(20122026L);
        for (int i = 0; i < 3000; i++) {
            int reste = 5 * (1 + r.nextInt(5000));
            TypeTransaction t = r.nextBoolean() ? TypeTransaction.VENTE_COMPTANT : TypeTransaction.VENTE_CREDIT;
            String mvt = t == TypeTransaction.VENTE_COMPTANT ? MVT_VENTE_COMPTANT : MVT_VENTE_CREDIT;
            long vente = GenerateTicketServiceImpl.differeEspeces(t, mvt, reste);
            long annulation = GenerateTicketServiceImpl.differeEspeces(t, mvt, -reste);
            assertEquals(reste, vente, "vente " + t + " reste " + reste);
            assertEquals(0, vente + annulation, "vente + annulation, " + t + " reste " + reste);
        }
    }

    /**
     * Contre-verification Codex du 20/12 : le mouvement de type 2 garde exactement l'ancien calcul (aucune aggravation
     * pour un reste negatif).
     */
    @Test
    void mouvementDeType2InchangeParLaCorrection() {
        assertEquals(1200, GenerateTicketServiceImpl.differeEspeces(TypeTransaction.VENTE_COMPTANT, "2", 600));
        assertEquals(-600, GenerateTicketServiceImpl.differeEspeces(TypeTransaction.VENTE_COMPTANT, "2", -600));
        assertEquals(-600, GenerateTicketServiceImpl.differeEspeces(TypeTransaction.VENTE_CREDIT, "2", -600));
    }

    @Test
    void temoinsSansReste() {
        assertEquals(0,
                GenerateTicketServiceImpl.differeEspeces(TypeTransaction.VENTE_COMPTANT, MVT_VENTE_COMPTANT, 0));
        assertEquals(0,
                GenerateTicketServiceImpl.differeEspeces(TypeTransaction.VENTE_COMPTANT, MVT_VENTE_COMPTANT, null));
        assertEquals(1210,
                GenerateTicketServiceImpl.differeEspeces(TypeTransaction.VENTE_COMPTANT, MVT_VENTE_COMPTANT, 1210));
    }
}
