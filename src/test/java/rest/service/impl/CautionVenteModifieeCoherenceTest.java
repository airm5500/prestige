package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Vente modifiee sous caution (suites du 25/12) : la part de la vente remplacee compte comme disponible. Regle :
 * modifier une vente donne la meme part, le meme net et la meme caution que vendre directement le nouveau montant.
 */
class CautionVenteModifieeCoherenceTest {

    private static int rendue(boolean deductible, String autre, boolean annulee, int part) {
        return CautionTiersPayantServiceImpl.partRendue(deductible, "A", autre, annulee, part);
    }

    @Test
    void modifierVautVendreDirectement() {
        Random hasard = new Random(251220);
        for (int essai = 0; essai < 20000; essai++) {
            int versee = hasard.nextInt(20) * 500 + hasard.nextInt(3) * 5;
            int solde = versee;
            int conso = 0;
            int part = CautionTiersPayantServiceImpl.partCaution(solde, 500 * (1 + hasard.nextInt(20)));
            solde -= part;
            conso += part;
            for (int modif = 0; modif < 3; modif++) {
                int montant = 500 * (1 + hasard.nextInt(20));
                int disponible = solde + rendue(true, "A", false, part);
                int nouvelle = CautionTiersPayantServiceImpl.partCaution(disponible, montant);
                assertEquals(CautionTiersPayantServiceImpl.partCaution(versee, montant), nouvelle,
                        "part = vente directe");
                assertNull(CautionTiersPayantServiceImpl.refusVente(disponible, nouvelle));
                assertNotNull(CautionTiersPayantServiceImpl.refusVente(disponible, disponible + 1));
                solde += part - nouvelle;
                conso += nouvelle - part;
                part = nouvelle;
                assertTrue(solde >= 0 && montant - nouvelle >= 0, "ni caution ni net sous 0");
                assertEquals(part, conso);
                assertEquals(versee, solde + conso, "verse = solde + achats");
            }
        }
    }

    @Test
    void rienHorsDeLaMemeCautionDeductible() {
        assertEquals(3000, rendue(true, "A", false, 3000));
        assertEquals(0, rendue(true, "B", false, 3000), "autre organisme");
        assertEquals(0, rendue(true, null, false, 3000), "origine sans caution");
        assertEquals(0, rendue(false, "A", false, 3000), "caution informative");
        assertEquals(0, rendue(true, "A", true, 3000), "origine deja annulee : part deja rendue");
        assertEquals(0, rendue(true, "A", false, -3000), "jamais negative");
    }
}
