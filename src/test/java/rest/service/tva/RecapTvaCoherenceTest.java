package rest.service.tva;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.TvaDTO;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.function.ToLongFunction;
import org.junit.jupiter.api.Test;

/** Recap TVA annuel (plan du 24/12, point 8) : regles verifiees sur des annees tirees au hasard, graine fixe. */
class RecapTvaCoherenceTest {

    private static final int[] TAUX = { 0, 9, 18 };

    private static TvaDTO tva(int taux, long ttc) {
        TvaDTO t = new TvaDTO();
        long ht = (long) Math.ceil(ttc / (1 + taux / 100d));
        t.setTaux(taux);
        t.setMontantTtc(ttc);
        t.setMontantHt(ht);
        t.setMontantTva(ttc - ht);
        return t;
    }

    private static List<List<TvaDTO>> anneeVide() {
        List<List<TvaDTO>> v = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            v.add(new ArrayList<>());
        }
        return v;
    }

    private static long somme(List<LigneTaux> l, String type, int mois, ToLongFunction<LigneTaux> f) {
        return l.stream().filter(x -> x.getType().equals(type) && (mois < 0 || x.getMois() == mois)).mapToLong(f).sum();
    }

    @Test
    void lesDeuxPresentationsSAdditionnentEtSontEgales() {
        Random hasard = new Random(20261224L);
        for (int cas = 0; cas < 3000; cas++) {
            List<List<TvaDTO>> ventes = anneeVide();
            long[] bl = new long[12];
            int moisEcoules = hasard.nextInt(13);
            for (int m = 0; m < moisEcoules; m++) {
                for (int t : TAUX) {
                    if (hasard.nextInt(5) > 0) {
                        /* un mois d'annulations peut etre negatif */
                        ventes.get(m)
                                .add(tva(t, hasard.nextInt(200_000_000) - (hasard.nextInt(20) == 0 ? 199_000_000 : 0)));
                    }
                }
                Collections.shuffle(ventes.get(m), hasard);
                bl[m] = hasard.nextInt(9_000_000);
            }
            RecapTva r = new RecapTva(2025, ventes, bl);
            assertEquals(12, r.getLignes().size());
            List<LigneTaux> pt = r.getParTaux();
            for (LigneRecapTva l : r.getLignes()) {
                int m = l.getMois();
                assertEquals(l.getHt(), l.getExonere() + l.getTaxable());
                assertEquals(l.getTvaAPayer(), l.getExigible() - l.getDeductible());
                assertEquals(bl[m - 1], l.getDeductible());
                assertEquals(l.getHt(), somme(pt, LigneTaux.SOUS_TOTAL, m, LigneTaux::getMontantHt));
                assertEquals(l.getExigible(), somme(pt, LigneTaux.SOUS_TOTAL, m, LigneTaux::getMontantTva));
                assertEquals(l.getHt() + l.getExigible(), somme(pt, LigneTaux.SOUS_TOTAL, m, LigneTaux::getMontantTtc));
                assertEquals(l.getHt(), somme(pt, LigneTaux.TAUX, m, LigneTaux::getMontantHt));
                assertEquals(l.getExonere(),
                        pt.stream()
                                .filter(x -> x.getType().equals(LigneTaux.TAUX) && x.getMois() == m && x.getTaux() == 0)
                                .mapToLong(LigneTaux::getMontantHt).sum());
            }
            total(r, LigneRecapTva::getHt);
            total(r, LigneRecapTva::getExonere);
            total(r, LigneRecapTva::getTaxable);
            total(r, LigneRecapTva::getExigible);
            total(r, LigneRecapTva::getDeductible);
            total(r, LigneRecapTva::getTvaAPayer);
            for (ToLongFunction<LigneTaux> f : List.<ToLongFunction<LigneTaux>> of(LigneTaux::getMontantHt,
                    LigneTaux::getMontantTva, LigneTaux::getMontantTtc)) {
                long general = somme(pt, LigneTaux.TOTAL, 0, f);
                assertEquals(general, somme(pt, LigneTaux.TOTAL_TAUX, 0, f));
                assertEquals(general, somme(pt, LigneTaux.SOUS_TOTAL, -1, f));
                assertEquals(general, somme(pt, LigneTaux.TAUX, -1, f));
            }
            assertEquals(r.getTotal().getHt(), somme(pt, LigneTaux.TOTAL, 0, LigneTaux::getMontantHt));
            assertEquals(r.getTotal().getExigible(), somme(pt, LigneTaux.TOTAL, 0, LigneTaux::getMontantTva));
        }
    }

    private static void total(RecapTva r, ToLongFunction<LigneRecapTva> f) {
        assertEquals(r.getLignes().stream().mapToLong(f).sum(), f.applyAsLong(r.getTotal()));
    }

    @Test
    void tvaAPayerNegativeGardeeTelleQuelle() {
        List<List<TvaDTO>> v = anneeVide();
        v.get(0).add(tva(18, 1180));
        long[] bl = new long[12];
        bl[0] = 500;
        RecapTva r = new RecapTva(2026, v, bl);
        assertEquals(180, r.getLignes().get(0).getExigible());
        assertEquals(-320, r.getLignes().get(0).getTvaAPayer());
        assertEquals(-320, r.getTotal().getTvaAPayer());
    }

    @Test
    void anneeSansDonnees() {
        RecapTva r = new RecapTva(2019, anneeVide(), new long[12]);
        assertTrue(r.isVide());
        assertEquals(12, r.getLignes().size());
        assertEquals(0, r.getTotal().getHt());
        assertEquals(1, r.getParTaux().size());
        /* des bons de livraison sans vente : l'annee n'est pas vide */
        long[] bl = new long[12];
        bl[4] = 10;
        assertFalse(new RecapTva(2019, anneeVide(), bl).isVide());
    }

    @Test
    void tauxRangesEtMoisDansLOrdre() {
        List<List<TvaDTO>> v = anneeVide();
        v.get(1).add(tva(18, 1180));
        v.get(1).add(tva(0, 100));
        v.get(1).add(tva(9, 109));
        List<LigneTaux> l = new RecapTva(2025, v, new long[12]).getParTaux();
        assertEquals("FEVRIER 2025", l.get(0).getLibelle());
        assertEquals(0, l.get(1).getTaux());
        assertEquals(9, l.get(2).getTaux());
        assertEquals(18, l.get(3).getTaux());
        assertEquals(LigneTaux.SOUS_TOTAL, l.get(4).getType());
        assertEquals("TOTAL GENERAL 2025", l.get(l.size() - 1).getLibelle());
    }
}
