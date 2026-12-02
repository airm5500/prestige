package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

import org.junit.jupiter.api.Test;

import rest.service.dto.BonsDTO;

/**
 * Demande du 02/12 : recapitulatif des bons par groupe (une ligne par tiers payant, total du groupe, total general).
 * Regles verifiees sur 5 000 listes tirees au hasard (graine fixe) : chaque bon compte une fois, dans le groupe de son
 * organisme (« SANS GROUPE » sinon) ; nombre et montant d'un organisme = ses bons ; somme des organismes = total du
 * groupe ; somme des groupes = total general = somme des bons ; jamais negatif ; « SANS GROUPE » en dernier, le reste
 * en ordre alphabetique.
 */
class RecapBonsParGroupeCoherenceTest {

    private static final String[] GROUPES = { "", null, "ASCOMA", "GRAS SAVOYE", "WILLIS", "ZENITH" };
    private static final String[] TPS = { "MCI", "SANLAM", "ALLIANZ", "MUGEFCI", "IPS-CNAM", "SAHAM", "ATLANTIQUE" };

    private static BonsDTO bon(String groupe, String tp, int montant) {
        return BonsDTO.builder().groupeLibelle(groupe).tiersPayantLibelle(tp).intPRICE(montant).build();
    }

    @Test
    void recapitulatifParGroupeRespecteSesRegles() {
        Random r = new Random(20261202L);
        for (int cas = 0; cas < 5000; cas++) {
            int n = r.nextInt(60);
            List<BonsDTO> bons = new ArrayList<>();
            /* un organisme appartient a un seul groupe */
            Map<String, String> groupeDe = new HashMap<>();
            for (String tp : TPS) {
                groupeDe.put(tp, GROUPES[r.nextInt(GROUPES.length)]);
            }
            long somme = 0;
            for (int i = 0; i < n; i++) {
                String tp = TPS[r.nextInt(TPS.length)];
                int montant = r.nextInt(10) == 0 ? 0 : 1 + r.nextInt(250_000);
                bons.add(bon(groupeDe.get(tp), tp, montant));
                somme += montant;
            }
            Map<String, Map<String, long[]>> recap = ListDesBonServiceImpl.recapitulatif(bons);

            long nbGeneral = 0, montantGeneral = 0;
            String precedent = null;
            for (Map.Entry<String, Map<String, long[]>> g : recap.entrySet()) {
                if (precedent != null) {
                    assertTrue(ListDesBonServiceImpl.ORDRE_GROUPES.compare(precedent, g.getKey()) < 0,
                            "ordre des groupes, cas " + cas);
                    assertTrue(!ListDesBonServiceImpl.SANS_GROUPE.equals(precedent),
                            "SANS GROUPE en dernier, cas " + cas);
                }
                precedent = g.getKey();
                long nbGroupe = 0, montantGroupe = 0;
                for (Map.Entry<String, long[]> tp : g.getValue().entrySet()) {
                    String attenduGroupe = groupeDe.get(tp.getKey()) == null || groupeDe.get(tp.getKey()).isEmpty()
                            ? ListDesBonServiceImpl.SANS_GROUPE : groupeDe.get(tp.getKey());
                    assertEquals(attenduGroupe, g.getKey(), "groupe de l'organisme, cas " + cas);
                    long nb = bons.stream().filter(b -> tp.getKey().equals(b.getTiersPayantLibelle())).count();
                    long montant = bons.stream().filter(b -> tp.getKey().equals(b.getTiersPayantLibelle()))
                            .mapToLong(BonsDTO::getIntPRICE).sum();
                    assertEquals(nb, tp.getValue()[0], "nombre de bons de " + tp.getKey() + ", cas " + cas);
                    assertEquals(montant, tp.getValue()[1], "montant de " + tp.getKey() + ", cas " + cas);
                    assertTrue(tp.getValue()[0] > 0 && tp.getValue()[1] >= 0, "jamais vide ni negatif, cas " + cas);
                    nbGroupe += tp.getValue()[0];
                    montantGroupe += tp.getValue()[1];
                }
                long nbAttendu = bons.stream()
                        .filter(b -> g.getKey().equals(b.getGroupeLibelle() == null || b.getGroupeLibelle().isEmpty()
                                ? ListDesBonServiceImpl.SANS_GROUPE : b.getGroupeLibelle()))
                        .count();
                assertEquals(nbAttendu, nbGroupe, "nombre de bons du groupe = somme des organismes, cas " + cas);
                nbGeneral += nbGroupe;
                montantGeneral += montantGroupe;
            }
            assertEquals(n, nbGeneral, "chaque bon compte une fois, cas " + cas);
            assertEquals(somme, montantGeneral, "total general = somme des bons, cas " + cas);
        }
    }

    @Test
    void listeVideDonneUnRecapitulatifVide() {
        assertTrue(ListDesBonServiceImpl.recapitulatif(new ArrayList<>()).isEmpty());
    }
}
