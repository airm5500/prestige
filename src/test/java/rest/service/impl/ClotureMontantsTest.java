package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.ClotureVenteParams;
import org.junit.jupiter.api.Test;

/** Controle des montants de la charge de cloture, fait avant toute modification de la vente. */
class ClotureMontantsTest {

    private static ClotureVenteParams charge(Integer recu, Integer paye) {
        ClotureVenteParams p = new ClotureVenteParams();
        p.setMontantRecu(recu);
        p.setMontantPaye(paye);
        return p;
    }

    @Test
    void montantsRenseignesAcceptes() {
        assertNull(SalesServiceImpl.controleMontantsCloture(charge(1320, 1320)));
        assertNull(SalesServiceImpl.controleMontantsCloture(charge(1500, 1320)));
        assertNull(SalesServiceImpl.controleMontantsCloture(charge(0, 0)));
    }

    @Test
    void montantRecuNulRefuse() {
        // cas constate en officine : champ mobile money vide -> montantRecu NaN -> null
        String message = SalesServiceImpl.controleMontantsCloture(charge(null, 1320));
        assertNotNull(message);
        assertTrue(message.contains("mode mobile"));
    }

    @Test
    void montantPayeNulRefuse() {
        assertNotNull(SalesServiceImpl.controleMontantsCloture(charge(1320, null)));
    }

    @Test
    void montantsNegatifsRefuses() {
        assertNotNull(SalesServiceImpl.controleMontantsCloture(charge(-5, 1320)));
        assertNotNull(SalesServiceImpl.controleMontantsCloture(charge(1320, -5)));
    }

    /**
     * Defaut soupconne par Codex le 20/12 (point 4), confirme par caisse/test-montants-incoherents-cloture-2012.js :
     * montant recu inferieur au montant paye (appel construit : l'ecran envoie toujours paye = recu - monnaie). Le
     * reste du mouvement, calcule sur le recu, inventait un differe sans dette client (6 550 payes, 3 930 recus : 2 620
     * de differe fictif).
     */
    @Test
    void montantRecuInferieurAuPayeRefuse() {
        assertNotNull(SalesServiceImpl.controleMontantsCloture(charge(3930, 6550)));
        assertNotNull(SalesServiceImpl.controleMontantsCloture(charge(2360, 3930)));
        assertNotNull(SalesServiceImpl.controleMontantsCloture(charge(0, 5)));
    }

    /** Regle : accepte si et seulement si recu et paye sont renseignes, positifs ou nuls, et recu >= paye. */
    @Test
    void coherenceSurDesMilliersDeCas() {
        java.util.Random r = new java.util.Random(20122026L);
        for (int i = 0; i < 5000; i++) {
            int paye = 5 * r.nextInt(4000);
            int recu = r.nextBoolean() ? paye + 5 * r.nextInt(500) : 5 * r.nextInt(4000);
            boolean accepte = SalesServiceImpl.controleMontantsCloture(charge(recu, paye)) == null;
            org.junit.jupiter.api.Assertions.assertEquals(recu >= paye, accepte, "recu " + recu + ", paye " + paye);
        }
    }

    @Test
    void chargeAbsenteRefusee() {
        assertNotNull(SalesServiceImpl.controleMontantsCloture(null));
    }
}
