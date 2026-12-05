package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.dto.TicketZDTO;

/**
 * Demande du 04/12 (ticket Z) : par caisse, point caissiere reel = especes hors ticket monnaie + solde du ticket
 * monnaie, et il est egal au « Total espèce » d'avant (aucun montant ne change, seul le detail s'ajoute) ; totaux :
 * chiffre d'affaires global = somme des caisses, monnaies dues et remboursees positives, dues - remboursees = somme des
 * soldes. 5 000 tirages, graine fixe, avec zeros, caisses sans ticket monnaie et sorties negatives.
 */
class TicketZCalculsCoherenceTest {

    private static long tire(Random r, int max) {
        return r.nextInt(4) == 0 ? 0 : r.nextInt(max);
    }

    static TicketZDTO caisse(Random r) {
        TicketZDTO v = new TicketZDTO();
        v.setTotalEsp(tire(r, 500_000));
        v.setTotalEntreeEsp(tire(r, 50_000));
        v.setTotalReglementEsp(tire(r, 200_000));
        v.setTotalSortieEsp(-tire(r, 80_000));
        v.setTotalTicketMonnaieConserve(tire(r, 20_000));
        v.setTotalTicketMonnaieRembourse(-tire(r, 15_000));
        v.setChiffreAffaires(tire(r, 2_000_000));
        return v;
    }

    @Test
    void reglesParCaisseEtTotaux() {
        Random r = new Random(20261205L);
        for (int i = 0; i < 5000; i++) {
            List<TicketZDTO> caisses = new ArrayList<>();
            int n = 1 + r.nextInt(6);
            long ca = 0, dues = 0, remb = 0, soldes = 0, points = 0;
            for (int k = 0; k < n; k++) {
                TicketZDTO v = caisse(r);
                v.setUserId("c" + k);
                caisses.add(v);
                long avant = v.getTotalEsp() + v.getTotalEntreeEsp() + v.getTotalReglementEsp() + v.getTotalSortieEsp()
                        + v.especesTicketMonnaie();
                assertEquals(avant, TicketZCalculs.pointCaissiere(v), "tirage " + i);
                assertEquals(TicketZCalculs.pointCaissiere(v),
                        TicketZCalculs.especesHorsTicketMonnaie(v) + TicketZCalculs.soldeTicketMonnaie(v));
                assertEquals(v.getTotalTicketMonnaieConserve() != 0 || v.getTotalTicketMonnaieRembourse() != 0,
                        TicketZCalculs.aTicketMonnaie(v));
                ca += v.getChiffreAffaires();
                dues += v.getTotalTicketMonnaieConserve();
                remb -= v.getTotalTicketMonnaieRembourse();
                soldes += TicketZCalculs.soldeTicketMonnaie(v);
                points += TicketZCalculs.pointCaissiere(v);
            }
            assertEquals(ca, TicketZCalculs.chiffreAffairesGlobal(caisses));
            assertEquals(dues, TicketZCalculs.monnaiesDues(caisses));
            assertEquals(remb, TicketZCalculs.monnaiesRemboursees(caisses));
            assertTrue(TicketZCalculs.monnaiesDues(caisses) >= 0 && TicketZCalculs.monnaiesRemboursees(caisses) >= 0);
            assertEquals(soldes, TicketZCalculs.monnaiesDues(caisses) - TicketZCalculs.monnaiesRemboursees(caisses));
            long horsTm = 0;
            for (TicketZDTO v : caisses) {
                horsTm += TicketZCalculs.especesHorsTicketMonnaie(v);
            }
            assertEquals(points, horsTm + soldes);
        }
    }

    @Test
    void libellesDemandes() {
        assertEquals("Espèce(COMPT/CRED)", TicketZCalculs.LIBELLE_ESPECE_VENTES);
        assertEquals("Crédit(ASS/CARN)", TicketZCalculs.LIBELLE_CREDIT);
    }
}
