package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Random;

import dal.TCompteClientTiersPayant;
import dal.TTiersPayant;
import dal.TTypeTiersPayant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import util.Constant;

/**
 * Capitale, 02/12 : « Modifier infos client » plantait (NullPointerException) pour un client assure sans lien actif en
 * priorite 1. La fiche reprend alors le lien qui tient lieu d'assurance principale
 * (ClientServiceImpl.principalDeRepli).
 * <p>
 * Regles verifiees sur des milliers de comptes tires au hasard (graine fixe) : le lien rendu est actif ; null si et
 * seulement si aucun lien n'est actif ; un lien actif en priorite 1 est toujours prefere ; sinon le regime obligatoire
 * actif hors carnet ; sinon la plus petite priorite valide (>= 1), les priorites absentes ou inferieures a 1 en dernier
 * ; a egalite, le plus ancien puis le plus petit identifiant ; jamais un lien supprime ou desactive ; l'ordre de la
 * liste ne change pas le lien repris.
 */
class PrincipalDeRepliCoherenceTest {

    private static final String[] STATUTS = { Constant.STATUT_ENABLE, Constant.STATUT_ENABLE, Constant.STATUT_DELETE,
            Constant.STATUT_DISABLE };
    private static final Integer[] PRIORITES = { 1, 2, 3, 4, -1, 0, null };

    private static TTiersPayant organisme(int i, boolean carnet) {
        TTiersPayant t = new TTiersPayant("TP" + i);
        TTypeTiersPayant type = new TTypeTiersPayant(carnet ? Constant.TYPE_TIERS_PAYANT_CARNET_ID : "1");
        t.setLgTYPETIERSPAYANTID(type);
        return t;
    }

    private static TCompteClientTiersPayant lien(int i, String statut, Integer priorite, boolean ro, boolean carnet,
            long cree) {
        TCompteClientTiersPayant l = new TCompteClientTiersPayant("L" + i);
        l.setStrSTATUT(statut);
        l.setIntPRIORITY(priorite);
        l.setBISRO(ro);
        l.setLgTIERSPAYANTID(organisme(i, carnet));
        l.setDtCREATED(new Date(cree));
        return l;
    }

    private static int rangPriorite(TCompteClientTiersPayant l) {
        Integer p = l.getIntPRIORITY();
        return p == null || p < 1 ? Integer.MAX_VALUE : p;
    }

    private static boolean roHorsCarnet(TCompteClientTiersPayant l) {
        return Boolean.TRUE.equals(l.getBISRO()) && !ClientServiceImpl.estCarnet(l.getLgTIERSPAYANTID());
    }

    @Test
    @DisplayName("Cas de la capitale : principale supprimee en priorite 1, autre assurance active en priorite 2")
    void casDeLaCapitale() {
        TCompteClientTiersPayant a = lien(0, Constant.STATUT_DELETE, 1, true, false, 1000);
        TCompteClientTiersPayant b = lien(1, Constant.STATUT_ENABLE, 2, false, false, 2000);
        assertSame(b, ClientServiceImpl.principalDeRepli(List.of(a, b)));
        assertNull(ClientServiceImpl.principalDeRepli(List.of(a)), "aucun lien actif : rien n'est repris");
        assertNull(ClientServiceImpl.principalDeRepli(Collections.emptyList()));
        assertNull(ClientServiceImpl.principalDeRepli(null));
    }

    @Test
    @DisplayName("Regles du lien de repli sur 20 000 comptes tires au hasard (graine fixe)")
    void reglesSurComptesAuHasard() {
        Random r = new Random(20261202L);
        int avecP1 = 0, parRo = 0, parPriorite = 0, vides = 0;
        for (int n = 0; n < 20000; n++) {
            int taille = r.nextInt(6);
            List<TCompteClientTiersPayant> liens = new ArrayList<>();
            for (int i = 0; i < taille; i++) {
                liens.add(lien(i, STATUTS[r.nextInt(STATUTS.length)], PRIORITES[r.nextInt(PRIORITES.length)],
                        r.nextInt(3) == 0, r.nextInt(4) == 0, 1000L * r.nextInt(5)));
            }
            TCompteClientTiersPayant choisi = ClientServiceImpl.principalDeRepli(liens);
            List<TCompteClientTiersPayant> actifs = new ArrayList<>();
            for (TCompteClientTiersPayant l : liens) {
                if (Constant.STATUT_ENABLE.equals(l.getStrSTATUT())) {
                    actifs.add(l);
                }
            }
            if (actifs.isEmpty()) {
                assertNull(choisi, "aucun lien actif : rien n'est repris");
                vides++;
                continue;
            }
            assertNotNull(choisi);
            assertEquals(Constant.STATUT_ENABLE, choisi.getStrSTATUT(), "jamais un lien supprime ou desactive");
            boolean existeP1 = actifs.stream().anyMatch(l -> Integer.valueOf(1).equals(l.getIntPRIORITY()));
            boolean existeRo = actifs.stream().anyMatch(PrincipalDeRepliCoherenceTest::roHorsCarnet);
            if (existeP1) {
                assertEquals(Integer.valueOf(1), choisi.getIntPRIORITY(), "le lien actif en priorite 1 est prefere");
                avecP1++;
            } else if (existeRo) {
                assertTrue(roHorsCarnet(choisi), "sans priorite 1 : le regime obligatoire actif hors carnet");
                for (TCompteClientTiersPayant l : actifs) {
                    if (roHorsCarnet(l)) {
                        assertTrue(rangPriorite(choisi) <= rangPriorite(l), "le RO de plus petite priorite");
                    }
                }
                parRo++;
            } else {
                for (TCompteClientTiersPayant l : actifs) {
                    assertTrue(
                            rangPriorite(choisi) < rangPriorite(l) || rangPriorite(choisi) == rangPriorite(l)
                                    && (choisi.getDtCREATED().before(l.getDtCREATED())
                                            || choisi.getDtCREATED().equals(l.getDtCREATED())
                                                    && choisi.getLgCOMPTECLIENTTIERSPAYANTID()
                                                            .compareTo(l.getLgCOMPTECLIENTTIERSPAYANTID()) <= 0),
                            "plus petite priorite valide, puis le plus ancien, puis le plus petit identifiant");
                }
                parPriorite++;
            }
            List<TCompteClientTiersPayant> melange = new ArrayList<>(liens);
            Collections.shuffle(melange, r);
            TCompteClientTiersPayant autre = ClientServiceImpl.principalDeRepli(melange);
            assertSame(choisi, autre, "l'ordre de la liste ne change pas le lien repris");
        }
        assertTrue(avecP1 > 1000 && parRo > 1000 && parPriorite > 1000 && vides > 100,
                "jeux varies : " + avecP1 + " / " + parRo + " / " + parPriorite + " / " + vides);
    }
}
