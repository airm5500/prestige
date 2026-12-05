package bll.facture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TFamille;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClientTiersPayent;
import dal.TPreenregistrementDetail;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * Facturation par tiers payant (hors groupe), 05/12 : la remise de l'organisme de chaque bon se calcule pour ce bon
 * seul, a partir des lignes lues en une fois avant la boucle.
 *
 * Regles verifiees sur des milliers de factures tirees au hasard (graine fixe) :
 * <ul>
 * <li>part a 100 %, organisme avec remise, vente sans remise : arrondi(somme des lignes dont l'article a un code remise
 * ni vide, ni 2, ni 3, x taux) ;</li>
 * <li>part a 100 % dont la vente porte deja une remise : 0, jamais la remise du bon precedent (defaut de l'ancien code
 * : la variable n'etait pas remise a zero) ;</li>
 * <li>autre taux : arrondi(part x taux) si l'organisme a une remise ;</li>
 * <li>organisme sans remise : 0 ; jamais negative ; somme des nets = brut - remises ;</li>
 * <li>seules les ventes dont la remise depend des lignes sont lues, chacune une fois.</li>
 * </ul>
 * Jeux varies : 1 a 40 bons (parfois 1 200), 0 a 5 lignes, prix nul, codes remise vides / 0 / 1 / 2 / 3 / 5 / absents,
 * taux 20 a 100 %, remise de vente sur un bon sur quatre, remise de l'organisme 0 / 0,05 / 0,1 / 0,333.
 */
class FactureTiersPayantRemiseCoherenceTest {

    private static final String[] CODES = { null, "", "0", "1", "2", "3", "5" };
    private static final int[] TAUX = { 20, 50, 70, 80, 90, 99, 100, 100, 100, 100 };
    private static final double[] REMISES = { 0.0, 0.1, 0.05, 0.333, 0.1 };

    private static TPreenregistrementDetail ligne(TPreenregistrement vente, String code, int prix) {
        TFamille f = new TFamille();
        f.setStrCODEREMISE(code);
        TPreenregistrementDetail d = new TPreenregistrementDetail();
        d.setLgPREENREGISTREMENTID(vente);
        d.setLgFAMILLEID(f);
        d.setIntPRICE(prix);
        return d;
    }

    private static boolean remisable(TPreenregistrementDetail d) {
        String c = d.getLgFAMILLEID().getStrCODEREMISE();
        return c != null && !c.isEmpty() && !"2".equals(c) && !"3".equals(c);
    }

    @Test
    void remiseDeChaqueBonCalculeePourCeBonSeul() {
        Random r = new Random(5122026L);
        int bonsRemisesLignes = 0, bonsAvecRemiseVenteApresUnBonRemise = 0;
        for (int cas = 0; cas < 5000; cas++) {
            double taux = REMISES[r.nextInt(REMISES.length)];
            int nbBons = 1 + r.nextInt(r.nextInt(10) == 0 ? 1200 : 40);
            List<TPreenregistrementDetail> toutes = new ArrayList<>();
            Map<String, List<TPreenregistrementDetail>> reference = new HashMap<>();
            List<TPreenregistrementCompteClientTiersPayent> parts = new ArrayList<>();
            for (int b = 0; b < nbBons; b++) {
                TPreenregistrement vente = new TPreenregistrement("V" + cas + "-" + b);
                vente.setIntPRICEREMISE(r.nextInt(4) == 0 ? 1 + r.nextInt(900) : 0);
                List<TPreenregistrementDetail> ls = new ArrayList<>();
                int nbLignes = r.nextInt(6);
                for (int l = 0; l < nbLignes; l++) {
                    int prix = r.nextInt(8) == 0 ? 0 : (1 + r.nextInt(400)) * (1 + r.nextInt(50));
                    ls.add(ligne(vente, CODES[r.nextInt(CODES.length)], prix));
                }
                toutes.addAll(ls);
                reference.put(vente.getLgPREENREGISTREMENTID(), ls);
                TPreenregistrementCompteClientTiersPayent op = new TPreenregistrementCompteClientTiersPayent();
                op.setLgPREENREGISTREMENTID(vente);
                op.setIntPERCENT(TAUX[r.nextInt(TAUX.length)]);
                op.setIntPRICE(r.nextInt(8) == 0 ? 0 : r.nextInt(100000));
                parts.add(op);
            }
            Collections.shuffle(toutes, r);

            List<String> aLire = factureManagement.ventesARemiser(parts, taux);
            Set<String> aLireSet = new HashSet<>(aLire);
            assertEquals(aLireSet.size(), aLire.size(), "cas " + cas + " : vente lue deux fois");
            Set<String> attendues = parts.stream()
                    .filter(op -> taux > 0 && op.getIntPERCENT() == 100
                            && op.getLgPREENREGISTREMENTID().getIntPRICEREMISE() == 0)
                    .map(op -> op.getLgPREENREGISTREMENTID().getLgPREENREGISTREMENTID()).collect(Collectors.toSet());
            assertEquals(attendues, aLireSet, "cas " + cas + " : ventes lues");
            Map<String, List<TPreenregistrementDetail>> lues = factureManagement.grouperParVente(toutes.stream()
                    .filter(d -> aLireSet.contains(d.getLgPREENREGISTREMENTID().getLgPREENREGISTREMENTID()))
                    .collect(Collectors.toList()));

            double[] remises = factureManagement.remisesDesBons(parts, taux, lues);
            assertEquals(parts.size(), remises.length);
            double brut = 0, total = 0, nets = 0;
            boolean precedentRemise = false;
            for (int i = 0; i < parts.size(); i++) {
                TPreenregistrementCompteClientTiersPayent op = parts.get(i);
                TPreenregistrement v = op.getLgPREENREGISTREMENTID();
                long attendu;
                if (taux <= 0) {
                    attendu = 0;
                } else if (op.getIntPERCENT() == 100) {
                    if (v.getIntPRICEREMISE() == 0) {
                        attendu = Math.round(reference.get(v.getLgPREENREGISTREMENTID()).stream()
                                .filter(FactureTiersPayantRemiseCoherenceTest::remisable)
                                .mapToDouble(d -> d.getIntPRICE() * taux).sum());
                    } else {
                        attendu = 0;
                        if (precedentRemise) {
                            bonsAvecRemiseVenteApresUnBonRemise++;
                        }
                    }
                } else {
                    attendu = Math.round(op.getIntPRICE() * taux);
                }
                /*
                 * a 1 F pres : la somme des lignes x taux, en virgule flottante, depend de l'ordre des lignes (celui de
                 * la base), et un demi franc peut tomber d'un cote ou de l'autre de l'arrondi
                 */
                assertEquals(attendu, remises[i], 1.0, "cas " + cas + ", bon " + i + " (taux " + op.getIntPERCENT()
                        + " %, remise de vente " + v.getIntPRICEREMISE() + ", remise organisme " + taux + ")");
                assertTrue(remises[i] >= 0, "cas " + cas + " : remise negative");
                if (op.getIntPERCENT() == 100 && attendu > 0) {
                    bonsRemisesLignes++;
                }
                precedentRemise = remises[i] > 0;
                brut += op.getIntPRICE();
                total += remises[i];
                nets += Math.round(op.getIntPRICE() - remises[i]);
            }
            assertEquals(brut - total, nets, 0.0, "cas " + cas + " : somme des nets = brut - remises");
        }
        assertTrue(bonsRemisesLignes > 1000,
                "jeu d'essai : trop peu de bons remises sur leurs lignes (" + bonsRemisesLignes + ")");
        assertTrue(bonsAvecRemiseVenteApresUnBonRemise > 100,
                "jeu d'essai : trop peu de bons a remise de vente apres un bon remise ("
                        + bonsAvecRemiseVenteApresUnBonRemise + ")");
    }

    @Test
    void organismeSansRemiseNeLitRien() {
        TPreenregistrementCompteClientTiersPayent op = new TPreenregistrementCompteClientTiersPayent();
        TPreenregistrement v = new TPreenregistrement("V1");
        v.setIntPRICEREMISE(0);
        op.setLgPREENREGISTREMENTID(v);
        op.setIntPERCENT(100);
        assertTrue(factureManagement.ventesARemiser(Collections.singletonList(op), 0.0).isEmpty());
        assertEquals(Collections.singletonList("V1"),
                factureManagement.ventesARemiser(Collections.singletonList(op), 0.1));
        v.setIntPRICEREMISE(50);
        assertTrue(factureManagement.ventesARemiser(Collections.singletonList(op), 0.1).isEmpty());
    }
}
