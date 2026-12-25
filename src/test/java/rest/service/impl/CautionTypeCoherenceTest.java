package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.Caution;
import dal.TTiersPayant;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Caution deductible ou informative (plan du 24/12, point 1), sur des milliers d'operations tirees au hasard (graine
 * fixe) : versements, ajustements, ventes et changements de type.
 */
class CautionTypeCoherenceTest {

    @Test
    void uneNouvelleCautionEstDeductible() {
        assertTrue(new Caution().isDeductible());
    }

    @Test
    void seuleUneCautionDeductiblePaieLesVentes() throws Exception {
        TTiersPayant tp = new TTiersPayant();
        assertFalse(tp.hasCaution());
        Caution c = new Caution();
        poser(tp, c);
        assertTrue(tp.hasCaution());
        c.setDeductible(false);
        assertFalse(tp.hasCaution());
        /* la caution reste lisible (fiche, liste) */
        assertEquals(c, tp.getCaution());
    }

    private static void poser(TTiersPayant tp, Caution c) throws Exception {
        java.lang.reflect.Field f = TTiersPayant.class.getDeclaredField("cautions");
        f.setAccessible(true);
        f.set(tp, new java.util.ArrayList<>(java.util.List.of(c)));
    }

    @Test
    void versementSansTypeToujoursAccepte() {
        /* mobile et anciens postes : comportement d'avant */
        assertNull(CautionTiersPayantServiceImpl.refusVersement(null, null));
        assertNull(CautionTiersPayantServiceImpl.refusVersement(true, null));
        assertNull(CautionTiersPayantServiceImpl.refusVersement(false, null));
    }

    @Test
    void versementDUnAutreTypeRefuse() {
        assertNull(CautionTiersPayantServiceImpl.refusVersement(null, false));
        assertNull(CautionTiersPayantServiceImpl.refusVersement(true, true));
        assertNull(CautionTiersPayantServiceImpl.refusVersement(false, false));
        assertTrue(CautionTiersPayantServiceImpl.refusVersement(true, false).contains("caution déductible"));
        assertTrue(CautionTiersPayantServiceImpl.refusVersement(false, true).contains("caution informative"));
    }

    @Test
    void filtreParType() {
        assertNull(CautionTiersPayantServiceImpl.filtreType(null));
        assertNull(CautionTiersPayantServiceImpl.filtreType(""));
        assertNull(CautionTiersPayantServiceImpl.filtreType("autre"));
        assertEquals(Boolean.TRUE, CautionTiersPayantServiceImpl.filtreType("DEDUCTIBLE"));
        assertEquals(Boolean.FALSE, CautionTiersPayantServiceImpl.filtreType(" informative "));
    }

    @Test
    void clotureRefuseeSurUneCautionDevenueInformative() {
        assertNull(CautionTiersPayantServiceImpl.refusCautionInformative(true));
        assertTrue(CautionTiersPayantServiceImpl.refusCautionInformative(false).contains("Recalculez le net"));
    }

    @Test
    void reglesTenuesSurDesOperationsAuHasard() throws Exception {
        Random hasard = new Random(20261224L);
        for (int cas = 0; cas < 3000; cas++) {
            Caution c = new Caution();
            TTiersPayant tp = new TTiersPayant();
            poser(tp, c);
            c.setDeductible(hasard.nextBoolean());
            int verse = 0;
            int vendu = 0;
            for (int op = 0; op < 25; op++) {
                int montant = 5 * (1 + hasard.nextInt(4000));
                switch (hasard.nextInt(4)) {
                case 0:
                    c.setMontant(c.getMontant() + montant);
                    verse += montant;
                    break;
                case 1:
                    if (CautionTiersPayantServiceImpl.refusAjustement(c.getMontant(), -montant) == null) {
                        c.setMontant(c.getMontant() - montant);
                        verse -= montant;
                    }
                    break;
                case 2:
                    if (tp.hasCaution()) {
                        int part = CautionTiersPayantServiceImpl.partCaution(c.getMontant(), montant);
                        assertNull(CautionTiersPayantServiceImpl.refusVente(c.getMontant(), part));
                        c.setMontant(c.getMontant() - part);
                        c.setConso(c.getConso() + part);
                        vendu += part;
                    }
                    break;
                default:
                    if (CautionTiersPayantServiceImpl.refusChangementType(c.getConso()) == null) {
                        c.setDeductible(!c.isDeductible());
                    } else {
                        assertTrue(c.isDeductible(), "une caution consommee ne peut etre que deductible");
                    }
                }
                assertTrue(c.getMontant() >= 0);
                assertEquals(vendu, c.getConso());
                assertEquals(verse, c.getMontant() + c.getConso(), "verse = solde + achats");
                if (!c.isDeductible()) {
                    assertEquals(0, c.getConso(), "une caution informative n'a jamais d'achat");
                }
            }
        }
    }

    @Test
    void changementDeTypeRefuseDesLaPremiereVente() {
        assertNull(CautionTiersPayantServiceImpl.refusChangementType(0));
        assertNotNull(CautionTiersPayantServiceImpl.refusChangementType(5));
    }
}
