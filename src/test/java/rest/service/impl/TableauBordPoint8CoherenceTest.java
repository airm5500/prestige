package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.Random;

import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Plan du 08/12, point 8 (tableau de bord) : regles de calcul, sur des milliers de cas tires au hasard (graine fixe).
 * <ul>
 * <li>periode du top des marges : mois en cours (1er -> jour) ; 2 / 3 mois = derniers mois fermes, contigus, finissant
 * la veille du 1er du mois du jour, jamais apres le jour ;</li>
 * <li>stock, VMJ, couverture : stock = rayon + reserve (negatifs a 0) ; VMJ = prevision / 30 a deux decimales ;
 * couverture = floor(stock / VMJ) jours, -1 si rien ne se vend, absente sans prevision ;</li>
 * <li>CA par semaine : semaine = somme des jours ecoules ; semaine d'avant « a date » = memes jours ; complete = 7
 * jours ; a date <= complete si tout est positif ; evolution = ecart en % a une decimale, absente si la base est 0 ;
 * jours ecoules entre 0 et 7.</li>
 * </ul>
 */
class TableauBordPoint8CoherenceTest {

    private static final Random R = new Random(20261208L);

    @Test
    void periodeTopMarges() {
        LocalDate d0 = LocalDate.of(2020, 1, 1);
        for (int i = 0; i < 20000; i++) {
            LocalDate jour = d0.plusDays(R.nextInt(3650));
            LocalDate[] m = AnalyseMargesService.periodeTopMarges(jour, "mois");
            assertEquals(jour.withDayOfMonth(1), m[0], jour.toString());
            assertEquals(jour, m[1], jour.toString());
            for (int n = 2; n <= 3; n++) {
                LocalDate[] p = AnalyseMargesService.periodeTopMarges(jour, n + "mois");
                String cas = jour + " / " + n;
                assertEquals(jour.withDayOfMonth(1).minusDays(1), p[1], cas);
                assertEquals(1, p[0].getDayOfMonth(), cas);
                assertEquals(n, ChronoUnit.MONTHS.between(YearMonth.from(p[0]), YearMonth.from(p[1])) + 1, cas);
                assertTrue(p[1].isBefore(jour), cas);
            }
            /* valeur inconnue : mois en cours */
            LocalDate[] x = AnalyseMargesService.periodeTopMarges(jour, i % 2 == 0 ? "autre" : null);
            assertEquals(m[0], x[0]);
            assertEquals(m[1], x[1]);
        }
        LocalDate[] janv = AnalyseMargesService.periodeTopMarges(LocalDate.of(2026, 1, 15), "3mois");
        assertEquals(LocalDate.of(2025, 10, 1), janv[0]);
        assertEquals(LocalDate.of(2025, 12, 31), janv[1]);
        LocalDate[] dec = AnalyseMargesService.periodeTopMarges(LocalDate.of(2026, 12, 9), "2mois");
        assertEquals(LocalDate.of(2026, 10, 1), dec[0]);
        assertEquals(LocalDate.of(2026, 11, 30), dec[1]);
    }

    @Test
    void stockVmjCouverture() {
        for (int i = 0; i < 20000; i++) {
            long rayon = R.nextInt(400) - 50;
            long reserve = R.nextInt(5) == 0 ? 0 : R.nextInt(300) - 20;
            Double prevu = R.nextInt(6) == 0 ? null : (R.nextInt(5) == 0 ? 0.0 : R.nextInt(3000) / 10.0);
            JSONObject p = AnalyseMargesService.indicateursStock(new JSONObject(), rayon, reserve, prevu);
            String cas = rayon + " / " + reserve + " / " + prevu;
            /*
             * stock affiche = celui de l'Espace Produit : rayon + reserve, signes (contre-verification Codex, point 1)
             */
            assertEquals(rayon + reserve, p.getLong("stock"), cas);
            long stock = Math.max(0, rayon) + Math.max(0, reserve);
            if (prevu == null) {
                assertTrue(p.isNull("vmj") && p.isNull("couverture"), cas);
                continue;
            }
            double vmj = prevu / 30.0;
            assertEquals(Math.round(vmj * 100) / 100.0, p.getDouble("vmj"), 1e-9, cas);
            int couv = p.getInt("couverture");
            if (vmj <= 0) {
                assertEquals(-1, couv, cas);
            } else {
                assertEquals((int) Math.floor(stock / vmj), couv, cas);
                assertTrue(couv >= 0, cas);
            }
        }
    }

    @Test
    void stockCommeEspaceProduit() {
        assertEquals(7, AnalyseMargesService.indicateursStock(new JSONObject(), -3, 10, 30.0).getLong("stock"));
        /* la couverture garde la regle de la commande : rayon negatif compte pour 0 -> 10 / 1 = 10 jours */
        assertEquals(10, AnalyseMargesService.indicateursStock(new JSONObject(), -3, 10, 30.0).getInt("couverture"));
    }

    @Test
    void caParSemaine() {
        for (int i = 0; i < 20000; i++) {
            long[] cour = new long[7], prec = new long[7];
            for (int k = 0; k < 7; k++) {
                cour[k] = R.nextInt(4) == 0 ? 0 : R.nextInt(2_000_000);
                prec[k] = R.nextInt(4) == 0 ? 0 : R.nextInt(2_000_000);
            }
            int e = R.nextInt(8);
            JSONObject o = TableauBordServiceImpl.comparerSemaines(cour, prec, e);
            long s = 0, a = 0, c = 0;
            for (int k = 0; k < 7; k++) {
                if (k < e) {
                    s += cour[k];
                    a += prec[k];
                }
                c += prec[k];
            }
            String cas = java.util.Arrays.toString(cour) + java.util.Arrays.toString(prec) + e;
            assertEquals(s, o.getLong("semaine"), cas);
            assertEquals(a, o.getLong("precedenteADate"), cas);
            assertEquals(c, o.getLong("precedenteComplete"), cas);
            assertTrue(o.getLong("precedenteADate") <= o.getLong("precedenteComplete"), cas);
            assertEquals(e, o.getInt("joursEcoules"), cas);
            if (a == 0) {
                assertTrue(o.isNull("evolution"), cas);
            } else {
                assertEquals(Math.round((s - a) * 1000.0 / a) / 10.0, o.getDouble("evolution"), 1e-9, cas);
                assertTrue((o.getDouble("evolution") >= 0) == (s >= a) || Math.abs(s - a) * 2000.0 < a, cas);
            }
            if (e == 7) {
                assertEquals(c, o.getLong("precedenteADate"), cas);
            }
            if (e == 0) {
                assertEquals(0, o.getLong("semaine"), cas);
            }
        }
        LocalDate lundi = LocalDate.of(2026, 12, 7);
        for (int k = -10; k < 20; k++) {
            int n = TableauBordServiceImpl.joursEcoules(lundi, lundi.plusDays(k));
            assertEquals(Math.max(0, Math.min(7, k + 1)), n, "jour " + k);
        }
    }
}
