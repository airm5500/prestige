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

    /**
     * Retour du 05/12 (« oui, les mêmes valeurs ») : sur les memes ventes, le ticket Z et la balance donnent le meme
     * chiffre d'affaires (sans les produits hors chiffre d'affaires) et le meme total especes (avec l'argent de ces
     * produits). Ventes tirees au hasard : plusieurs lignes, quantites, produits hors CA ou non, vente entierement hors
     * CA, reglement en especes ou autre mode, plusieurs caisses, mouvements de caisse en especes. 5 000 tirages.
     */
    @Test
    void memesValeursQueLaBalance() {
        Random r = new Random(5122026L);
        for (int i = 0; i < 5000; i++) {
            int n = 1 + r.nextInt(5);
            List<TicketZDTO> caisses = new ArrayList<>();
            long caBalance = 0, espVentesBalance = 0, espHorsCaBalance = 0, espMouvements = 0, espZ = 0, horsCaZ = 0;
            for (int k = 0; k < n; k++) {
                TicketZDTO v = new TicketZDTO();
                v.setUserId("c" + k);
                long net = 0, horsCa = 0, espCaisse = 0;
                int ventes = r.nextInt(8);
                for (int s = 0; s < ventes; s++) {
                    long venteCa = 0, venteHorsCa = 0;
                    int lignes = 1 + r.nextInt(4);
                    for (int l = 0; l < lignes; l++) {
                        long prix = (1 + r.nextInt(3)) * (long) r.nextInt(20_000);
                        if (r.nextInt(4) == 0) {
                            venteHorsCa += prix;
                        } else {
                            venteCa += prix;
                        }
                    }
                    net += venteCa + venteHorsCa;
                    horsCa += venteHorsCa;
                    caBalance += venteCa;
                    if (r.nextBoolean()) { // reglee en especes
                        espCaisse += venteCa + venteHorsCa;
                        espVentesBalance += venteCa; // montant attendu - part hors CA
                        espHorsCaBalance += venteHorsCa; // amount_non_ca
                    }
                }
                long mvt = r.nextInt(3) == 0 ? 0 : r.nextInt(100_000) - 30_000;
                espMouvements += mvt;
                v.setChiffreAffaires(TicketZCalculs.chiffreAffairesCaisse(net, horsCa));
                v.setHorsChiffreAffaires(horsCa);
                espZ += espCaisse + mvt;
                horsCaZ += horsCa;
                assertTrue(v.getChiffreAffaires() >= 0 && v.getChiffreAffaires() <= net, "tirage " + i);
                caisses.add(v);
            }
            assertEquals(caBalance, TicketZCalculs.chiffreAffairesGlobal(caisses), "CA, tirage " + i);
            assertEquals(horsCaZ, TicketZCalculs.horsChiffreAffairesGlobal(caisses), "hors CA, tirage " + i);
            assertEquals(espZ, VentilationBalance.totalEspeces(espVentesBalance, espHorsCaBalance, espMouvements),
                    "especes, tirage " + i);
        }
    }

    @Test
    void libellesDemandes() {
        assertEquals("VENTES HORS CHIFFRE D'AFFAIRES", TicketZCalculs.LIBELLE_HORS_CA);
        assertEquals("Espèce(COMPT/CRED)", TicketZCalculs.LIBELLE_ESPECE_VENTES);
        assertEquals("Crédit(ASS/CARN)", TicketZCalculs.LIBELLE_CREDIT);
    }
}
