package rest.service.impl.retour;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.RetourEtats;

/**
 * 30/12 : un BL dont des boites sont en retour fournisseur ne s'annule plus en entier. Regle, sur des cas au hasard.
 */
class RetoursDuBlCoherenceTest {

    private static final String[] ETATS = { RetourEtats.VALIDE, RetourEtats.EN_ATTENTE, RetourEtats.SAISIE,
            RetourEtats.REFUSE, RetourEtats.ABANDONNE, RetourEtats.ANNULE, "delete", null };

    @Test
    void refuseSiEtSeulementSiUnRetourCompteEtLesBoitesSontExactes() {
        Random h = new Random(30122026L);
        int refuses = 0;
        int permis = 0;
        for (int cas = 0; cas < 20000; cas++) {
            List<RetoursDuBl.Engage> l = new ArrayList<>();
            int sorties = 0;
            int attente = 0;
            for (int i = h.nextInt(4); i > 0; i--) {
                String etat = ETATS[h.nextInt(ETATS.length)];
                int boites = h.nextInt(6);
                l.add(new RetoursDuBl.Engage("R" + i, etat, h.nextBoolean() ? "26/12/2026" : "", boites));
                sorties += RetourEtats.VALIDE.equals(etat) ? boites : 0;
                attente += RetourEtats.EN_ATTENTE.equals(etat) ? boites : 0;
            }
            String m = RetoursDuBl.message(l);
            if (sorties + attente == 0) {
                assertNull(m);
                permis++;
                continue;
            }
            refuses++;
            assertEquals(sorties > 0, m.contains(sorties + " boîte(s) déjà retournée(s)"), m);
            assertEquals(attente > 0, m.contains(attente + " boîte(s) sur un retour en attente"), m);
            for (RetoursDuBl.Engage e : l) {
                assertEquals(RetourEtats.compteDansPlafond(e.statut) && e.boites > 0, m.contains(e.reference), m);
            }
        }
        assertTrue(refuses > 3000 && permis > 3000, refuses + " / " + permis);
    }

    @Test
    void messageExplicite() {
        assertEquals(
                "Ce BL ne peut pas être annulé : 2 boîte(s) déjà retournée(s) au fournisseur (retour AB12 du 26/12/2026)."
                        + " Pour rendre le reste, utilisez « Retour fournisseur ».",
                RetoursDuBl.message(List.of(new RetoursDuBl.Engage("AB12", RetourEtats.VALIDE, "26/12/2026", 2))));
        assertNull(RetoursDuBl.message(List.of()));
    }
}
