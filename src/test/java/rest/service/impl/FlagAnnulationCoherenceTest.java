package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TPreenregistrementDetail;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Annulation d'un prélèvement : la part comptée dans le CA revient à la somme des lignes boolACCOUNT. Montant jamais
 * négatif, jamais au-dessus du prix total, égal au total sans hors CA, nul si tout est hors CA.
 */
class FlagAnnulationCoherenceTest {

    private static TPreenregistrementDetail ligne(int prix, Boolean compte) {
        TPreenregistrementDetail d = new TPreenregistrementDetail();
        d.setIntPRICE(prix);
        d.setBoolACCOUNT(compte);
        return d;
    }

    @Test
    void milleCasTiresAuHasard() {
        Random r = new Random(21122026L);
        for (int i = 0; i < 5000; i++) {
            List<TPreenregistrementDetail> lignes = new ArrayList<>();
            int total = 0, attendu = 0, n = 1 + r.nextInt(8);
            int mode = r.nextInt(4); // 0 tout CA, 1 tout hors CA, 2/3 mélange
            for (int k = 0; k < n; k++) {
                int prix = r.nextInt(5) == 0 ? 0 : 5 * (1 + r.nextInt(20000)) * (1 + r.nextInt(3));
                boolean compte = mode == 0 || (mode != 1 && r.nextBoolean());
                lignes.add(ligne(prix, compte));
                total += prix;
                if (compte) {
                    attendu += prix;
                }
            }
            int m = FlagService.montantCompteDansCa(lignes);
            assertEquals(attendu, m);
            assertTrue(m >= 0 && m <= total);
            if (mode == 0) {
                assertEquals(total, m);
            }
            if (mode == 1) {
                assertEquals(0, m);
            }
        }
    }

    @Test
    void exemplesDuTestDEcran() {
        assertEquals(43365, FlagService.montantCompteDansCa(List.of(ligne(43365, true), ligne(14500, false))));
        assertEquals(0, FlagService.montantCompteDansCa(List.of(ligne(6500, false))));
        assertEquals(0, FlagService.montantCompteDansCa(List.of(ligne(100, null))));
        assertEquals(0, FlagService.montantCompteDansCa(List.of()));
    }

    @Test
    void prixAutreSuitLeParametreDeCloture() {
        // KEY_TAKE_INTO_ACCOUNT = 1 : int_PRICE_OTHER = part CA ; = 0 : int_PRICE_OTHER = prix total (SalesServiceImpl,
        // cloture)
        Random r = new Random(2112L);
        for (int i = 0; i < 2000; i++) {
            int prix = 5 * r.nextInt(40000), ca = 5 * r.nextInt(prix / 5 + 1);
            assertEquals(ca, FlagService.prixAutreApresAnnulation(true, ca, prix));
            assertEquals(prix, FlagService.prixAutreApresAnnulation(false, ca, prix));
        }
    }
}
