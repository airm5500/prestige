package bll.configManagement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TFamille;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClientTiersPayent;
import dal.TPreenregistrementDetail;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import util.DateConverter;

/**
 * Facturation des groupes (capitale, 03/12, 20,5 s) : les lignes des ventes sont lues en une fois avant la boucle, au
 * lieu d'une requete par bon. La remise de chaque ligne de facture doit rester exactement celle de l'ancienne lecture
 * bon par bon. Verifie sur des milliers de factures tirees au hasard (graine fixe) : ventes a une ou plusieurs lignes,
 * aucune ligne, prix nul, codes remise vides / 0 / 1 / 2 / 3 / 5 / absents, taux 0 a 100 %, parts en double, remise de
 * l'organisme a 0, negative, 1 (fiche sans remise) et fractionnaire.
 */
class FacturationGroupeRemiseCoherenceTest {

    private static final String[] CODES = { null, "", "0", "1", "2", "3", "5" };
    private static final int[] TAUX = { 0, 20, 50, 70, 80, 90, 99, 100, 100, 100, 110 };
    private static final double[] REMISES = { 0.0, -0.1, 1.0, 0.1, 0.05, 0.333, 0.075 };

    private static TPreenregistrementDetail ligne(TPreenregistrement vente, String code, int prix) {
        TFamille f = new TFamille();
        f.setStrCODEREMISE(code);
        TPreenregistrementDetail d = new TPreenregistrementDetail();
        d.setLgPREENREGISTREMENTID(vente);
        d.setLgFAMILLEID(f);
        d.setIntPRICE(prix);
        return d;
    }

    @Test
    void memeRemiseQueLaLectureBonParBon() {
        Random r = new Random(5122026L);
        int bonsRemises = 0;
        for (int cas = 0; cas < 5000; cas++) {
            double tauxRemise = REMISES[r.nextInt(REMISES.length)];
            int nbVentes = 1 + r.nextInt(r.nextInt(10) == 0 ? 1200 : 40);
            List<TPreenregistrementDetail> toutesLesLignes = new ArrayList<>();
            List<TPreenregistrementCompteClientTiersPayent> parts = new ArrayList<>();
            for (int v = 0; v < nbVentes; v++) {
                TPreenregistrement vente = new TPreenregistrement("V" + cas + "-" + v);
                int nbLignes = r.nextInt(6);
                for (int l = 0; l < nbLignes; l++) {
                    int prix = r.nextInt(8) == 0 ? 0 : (1 + r.nextInt(400)) * (1 + r.nextInt(50));
                    toutesLesLignes.add(ligne(vente, CODES[r.nextInt(CODES.length)], prix));
                }
                int nbParts = r.nextInt(12) == 0 ? 2 : 1; /* meme vente portee deux fois : lue une fois */
                for (int k = 0; k < nbParts; k++) {
                    TPreenregistrementCompteClientTiersPayent pr = new TPreenregistrementCompteClientTiersPayent();
                    pr.setLgPREENREGISTREMENTID(vente);
                    pr.setIntPERCENT(TAUX[r.nextInt(TAUX.length)]);
                    pr.setIntPRICE(r.nextInt(100000));
                    parts.add(pr);
                }
            }
            /* les lignes de toutes les ventes, dans l'ordre de la base, entremelees */
            Collections.shuffle(toutesLesLignes, r);

            List<String> aLire = GroupeTierspayantController.ventesARemiser(parts, tauxRemise);
            Set<String> aLireSet = new HashSet<>(aLire);
            assertEquals(aLireSet.size(), aLire.size(), "cas " + cas + " : vente lue deux fois");
            List<TPreenregistrementDetail> lues = toutesLesLignes.stream()
                    .filter(d -> aLireSet.contains(d.getLgPREENREGISTREMENTID().getLgPREENREGISTREMENTID()))
                    .collect(Collectors.toList());
            Map<String, List<TPreenregistrementDetail>> parVente = GroupeTierspayantController.grouperParVente(lues);
            /* reference : ce que rendait la requete d'une seule vente (ses lignes, dans l'ordre de la base) */
            Map<String, List<TPreenregistrementDetail>> reference = new java.util.HashMap<>();
            for (TPreenregistrementDetail d : toutesLesLignes) {
                String v = d.getLgPREENREGISTREMENTID().getLgPREENREGISTREMENTID();
                if (!reference.containsKey(v)) {
                    reference.put(v, new ArrayList<>());
                }
                reference.get(v).add(d);
            }

            long brut = 0, remises = 0, nets = 0;
            for (TPreenregistrementCompteClientTiersPayent pr : parts) {
                String id = pr.getLgPREENREGISTREMENTID().getLgPREENREGISTREMENTID();
                /* ancienne lecture : les lignes de la seule vente du bon, dans l'ordre de la base */
                List<TPreenregistrementDetail> bonParBon = reference.getOrDefault(id, Collections.emptyList());
                int avant = DateConverter.getRemise(tauxRemise, pr.getIntPERCENT(), bonParBon);
                int apres = DateConverter.getRemise(tauxRemise, pr.getIntPERCENT(),
                        parVente.getOrDefault(id, Collections.emptyList()));
                assertEquals(avant, apres,
                        "cas " + cas + ", vente " + id + ", taux " + pr.getIntPERCENT() + ", remise " + tauxRemise);
                if (pr.getIntPERCENT() < 100 || tauxRemise <= 0) {
                    assertEquals(0, apres, "cas " + cas + " : remise sur un bon a moins de 100 % ou sans remise");
                } else {
                    assertTrue(aLireSet.contains(id), "cas " + cas + " : vente a remiser non lue");
                    long remisable = bonParBon.stream().filter(d -> {
                        String c = d.getLgFAMILLEID().getStrCODEREMISE();
                        return c != null && !c.isEmpty() && !"2".equals(c) && !"3".equals(c);
                    }).mapToLong(TPreenregistrementDetail::getIntPRICE).sum();
                    assertEquals(Math.round(remisable * tauxRemise), apres, 1,
                            "cas " + cas + " : remise = arrondi(lignes remisables x taux)");
                    if (apres > 0) {
                        bonsRemises++;
                    }
                }
                assertTrue(apres >= 0, "cas " + cas + " : remise negative");
                int net = pr.getIntPRICE() - apres;
                brut += pr.getIntPRICE();
                remises += apres;
                nets += net;
            }
            assertEquals(brut - remises, nets, "cas " + cas + " : somme des nets = brut - remises");
            /* seules les ventes dont la remise depend des lignes sont lues */
            Set<String> attendues = parts.stream().filter(pr -> tauxRemise > 0 && pr.getIntPERCENT() >= 100)
                    .map(pr -> pr.getLgPREENREGISTREMENTID().getLgPREENREGISTREMENTID()).collect(Collectors.toSet());
            assertEquals(attendues, aLireSet, "cas " + cas + " : ventes lues");
        }
        assertTrue(bonsRemises > 1000, "jeu d'essai : trop peu de bons remises (" + bonsRemises + ")");
    }

    @Test
    void partSansTauxNiRemiseNeLitRien() {
        TPreenregistrementCompteClientTiersPayent pr = new TPreenregistrementCompteClientTiersPayent();
        pr.setLgPREENREGISTREMENTID(new TPreenregistrement("V1"));
        pr.setIntPERCENT(null);
        assertTrue(GroupeTierspayantController.ventesARemiser(Collections.singletonList(pr), 0.1).isEmpty());
        pr.setIntPERCENT(100);
        assertTrue(GroupeTierspayantController.ventesARemiser(Collections.singletonList(pr), 0.0).isEmpty());
        assertEquals(Collections.singletonList("V1"),
                GroupeTierspayantController.ventesARemiser(Collections.singletonList(pr), 1.0));
    }
}
