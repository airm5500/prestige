package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Demande du 28/12 : part reprise d'un autre logiciel sur une periode (balance, recapitulatif d'activite, tableaux de
 * bord), verifiee sur des milliers de cas tires au hasard (graine fixe) contre un calcul independant jour par jour.
 * <ul>
 * <li>mois entier : compte en entier, dans les deux reglages ;</li>
 * <li>mois partiel, reglage « non compte » : pas compte, signale ; « prorata » : montant x jours couverts / jours du
 * mois, arrondi a l'unite mois par mois (demi vers le haut), marque « estime » ;</li>
 * <li>somme = somme des mois ; jamais negatif ; une part ne depasse jamais le mois ; couverture entiere : les deux
 * reglages donnent le meme total ;</li>
 * <li>decoupage d'une periode a une limite de mois : les deux moities font exactement le tout ; au milieu d'un mois
 * (non compte) : le tout = les moities + le mois coupe ;</li>
 * <li>un champ facultatif n'a de total que si tous les mois comptes le portent ;</li>
 * <li>bloc JSON : total « Prestige + repris » = Prestige + repris, Prestige inchange ; saisie simple : champs detailles
 * vides ;</li>
 * <li>saisie detaillee : comptant, credit, TVA entre 0 et le CA TTC, comptant + credit = CA TTC, marge au plus le
 * CA.</li>
 * </ul>
 */
class RepriseSurPeriodeCoherenceTest {

    private static final int CAS = 10000;

    private static List<RepriseSurPeriode.Ligne> tirerLignes(Random r) {
        List<RepriseSurPeriode.Ligne> l = new ArrayList<>();
        for (int an = 2024; an <= 2026; an++) {
            for (int m = 1; m <= 12; m++) {
                if (r.nextInt(3) == 0) {
                    continue;
                }
                long ca = r.nextInt(5) == 0 ? 0 : 1 + (long) r.nextInt(80_000_000);
                Long[] f = new Long[6];
                for (int i = 0; i < 6; i++) {
                    f[i] = r.nextInt(4) == 0 ? null : (long) r.nextInt(i == 1 ? 9000 : 60_000_000);
                }
                l.add(new RepriseSurPeriode.Ligne(String.format("%04d-%02d", an, m), ca, r.nextInt(60_000_000), f));
            }
        }
        return l;
    }

    private static LocalDate jour(Random r) {
        return LocalDate.of(2023, 11, 1).plusDays(r.nextInt(1250));
    }

    /** Calcul independant : jours couverts comptes un par un, arrondi par BigDecimal. */
    private static long[] attendu(LocalDate du, LocalDate au, List<RepriseSurPeriode.Ligne> lignes, boolean prorata,
            List<String> comptes, List<String> partiels) {
        long ca = 0, achats = 0;
        for (RepriseSurPeriode.Ligne l : lignes) {
            YearMonth m = YearMonth.parse(l.mois);
            int jours = 0;
            for (LocalDate d = m.atDay(1); !d.isAfter(m.atEndOfMonth()); d = d.plusDays(1)) {
                if (!d.isBefore(du) && !d.isAfter(au)) {
                    jours++;
                }
            }
            if (jours == 0) {
                continue;
            }
            if (jours == m.lengthOfMonth()) {
                comptes.add(l.mois);
                ca += l.caTtc;
                achats += l.achatsTtc;
            } else {
                partiels.add(l.mois);
                if (prorata) {
                    ca += arrondi(l.caTtc, jours, m.lengthOfMonth());
                    achats += arrondi(l.achatsTtc, jours, m.lengthOfMonth());
                }
            }
        }
        return new long[] { ca, achats };
    }

    private static long arrondi(long v, int jours, int joursMois) {
        return BigDecimal.valueOf(v).multiply(BigDecimal.valueOf(jours))
                .divide(BigDecimal.valueOf(joursMois), 0, RoundingMode.HALF_UP).longValueExact();
    }

    @Test
    void partSurPeriodeContreCalculIndependant() {
        Random r = new Random(20261228L);
        for (int c = 0; c < CAS; c++) {
            List<RepriseSurPeriode.Ligne> lignes = tirerLignes(r);
            LocalDate a = jour(r), b = r.nextInt(5) == 0 ? a : jour(r);
            LocalDate du = a.isBefore(b) ? a : b, au = a.isBefore(b) ? b : a;
            for (boolean prorata : new boolean[] { false, true }) {
                List<String> comptes = new ArrayList<>(), partiels = new ArrayList<>();
                long[] e = attendu(du, au, lignes, prorata, comptes, partiels);
                /* bornes donnees dans le desordre une fois sur deux : meme resultat */
                RepriseSurPeriode.Resultat x = c % 2 == 0 ? RepriseSurPeriode.calculer(du, au, lignes, prorata)
                        : RepriseSurPeriode.calculer(au, du, lignes, prorata);
                assertEquals(e[0], x.caTtc, "CA " + c);
                assertEquals(e[1], x.achatsTtc, "achats " + c);
                assertEquals(comptes, x.comptes, "mois comptes " + c);
                assertEquals(partiels, x.partiels, "mois partiels " + c);
                assertEquals(prorata && !partiels.isEmpty(), x.estime, "estime " + c);
                assertTrue(x.caTtc >= 0 && x.achatsTtc >= 0, "jamais negatif " + c);
                String mention = RepriseSurPeriode.mention(x, prorata);
                assertEquals(!partiels.isEmpty(), !mention.isEmpty(), "mention si et seulement si mois partiel " + c);
                for (String p : partiels) {
                    assertTrue(mention.contains(p), "la mention nomme " + p);
                }
            }
        }
    }

    @Test
    void couvertureEntiereEtDecoupage() {
        Random r = new Random(20261229L);
        for (int c = 0; c < CAS; c++) {
            List<RepriseSurPeriode.Ligne> lignes = tirerLignes(r);
            /* periode faite de mois entiers : les deux reglages donnent le meme total, la somme exacte des mois */
            YearMonth m1 = YearMonth.of(2024, 1).plusMonths(r.nextInt(36));
            YearMonth m2 = m1
                    .plusMonths(r.nextInt(36 - (int) (m1.getYear() * 12L + m1.getMonthValue() - 2024 * 12L - 1)));
            LocalDate du = m1.atDay(1), au = m2.atEndOfMonth();
            RepriseSurPeriode.Resultat nc = RepriseSurPeriode.calculer(du, au, lignes, false);
            RepriseSurPeriode.Resultat pr = RepriseSurPeriode.calculer(du, au, lignes, true);
            long somme = 0;
            for (RepriseSurPeriode.Ligne l : lignes) {
                YearMonth m = YearMonth.parse(l.mois);
                if (!m.isBefore(m1) && !m.isAfter(m2)) {
                    somme += l.caTtc;
                }
            }
            assertEquals(somme, nc.caTtc, "mois entiers : somme exacte " + c);
            assertEquals(nc.caTtc, pr.caTtc, "mois entiers : memes totaux dans les deux reglages " + c);
            assertTrue(nc.partiels.isEmpty() && !pr.estime, "mois entiers : rien de partiel ni d'estime " + c);
            /* decoupage a une limite de mois : additif exact, dans les deux reglages */
            if (!m1.equals(m2)) {
                YearMonth coupe = m1.plusMonths(1 + r.nextInt(
                        (int) (m2.getYear() * 12L + m2.getMonthValue() - m1.getYear() * 12L - m1.getMonthValue())));
                for (boolean p : new boolean[] { false, true }) {
                    RepriseSurPeriode.Resultat t = RepriseSurPeriode.calculer(du, au, lignes, p);
                    RepriseSurPeriode.Resultat g = RepriseSurPeriode.calculer(du, coupe.atDay(1).minusDays(1), lignes,
                            p);
                    RepriseSurPeriode.Resultat d = RepriseSurPeriode.calculer(coupe.atDay(1), au, lignes, p);
                    assertEquals(t.caTtc, g.caTtc + d.caTtc, "decoupage a une limite de mois " + c);
                    assertEquals(t.achatsTtc, g.achatsTtc + d.achatsTtc, "decoupage (achats) " + c);
                }
            }
            /* coupe au milieu d'un mois, non compte : le tout = les moities + le mois coupe */
            YearMonth mm = YearMonth.of(2024, 1).plusMonths(r.nextInt(36));
            int j = 2 + r.nextInt(mm.lengthOfMonth() - 2);
            LocalDate debut = mm.atDay(1).minusMonths(r.nextInt(3)), fin = mm.atEndOfMonth().plusMonths(r.nextInt(3));
            fin = YearMonth.from(fin).atEndOfMonth();
            RepriseSurPeriode.Resultat t = RepriseSurPeriode.calculer(debut, fin, lignes, false);
            RepriseSurPeriode.Resultat g = RepriseSurPeriode.calculer(debut, mm.atDay(j - 1), lignes, false);
            RepriseSurPeriode.Resultat d = RepriseSurPeriode.calculer(mm.atDay(j), fin, lignes, false);
            long moisCoupe = lignes.stream().filter(l -> l.mois.equals(mm.toString())).mapToLong(l -> l.caTtc).sum();
            assertEquals(t.caTtc, g.caTtc + d.caTtc + moisCoupe, "coupe au milieu d'un mois, non compte " + c);
            /* prorata : les deux parts du mois coupe font le mois, a l'arrondi pres (au plus 1 d'ecart) */
            RepriseSurPeriode.Resultat tp = RepriseSurPeriode.calculer(debut, fin, lignes, true);
            RepriseSurPeriode.Resultat gp = RepriseSurPeriode.calculer(debut, mm.atDay(j - 1), lignes, true);
            RepriseSurPeriode.Resultat dp = RepriseSurPeriode.calculer(mm.atDay(j), fin, lignes, true);
            assertTrue(Math.abs(tp.caTtc - gp.caTtc - dp.caTtc) <= 1, "coupe au milieu d'un mois, prorata " + c);
        }
    }

    @Test
    void facultatifsEtBlocJson() {
        Random r = new Random(20261230L);
        for (int c = 0; c < CAS; c++) {
            List<RepriseSurPeriode.Ligne> lignes = tirerLignes(r);
            LocalDate a = jour(r), b = jour(r);
            LocalDate du = a.isBefore(b) ? a : b, au = a.isBefore(b) ? b : a;
            boolean prorata = r.nextBoolean();
            RepriseSurPeriode.Resultat x = RepriseSurPeriode.calculer(du, au, lignes, prorata);
            List<String> comptes = new ArrayList<>(x.comptes);
            if (prorata) {
                comptes.addAll(x.partiels);
            }
            for (int i = 0; i < RepriseSurPeriode.FACULTATIFS.length; i++) {
                final int k = i;
                boolean tous = !comptes.isEmpty() && lignes.stream().filter(l -> comptes.contains(l.mois))
                        .allMatch(l -> l.facultatifs[k] != null);
                assertEquals(tous, x.facultatifs[i] != null, RepriseSurPeriode.FACULTATIFS[i]
                        + " : total si et seulement si tous les mois comptes le portent " + c);
                if (tous && !prorata) {
                    long s = lignes.stream().filter(l -> comptes.contains(l.mois)).mapToLong(l -> l.facultatifs[k])
                            .sum();
                    assertEquals(s, (long) x.facultatifs[i], "somme du facultatif " + c);
                }
            }
            long pca = r.nextInt(3) == 0 ? 0 : r.nextInt(900_000_000), pach = r.nextInt(900_000_000);
            for (String saisie : new String[] { RepriseSurPeriode.SIMPLE, RepriseSurPeriode.DETAILLEE }) {
                JSONObject o = RepriseSurPeriode.json(x, saisie,
                        prorata ? RepriseSurPeriode.PRORATA : RepriseSurPeriode.NON_COMPTE, pca, pach);
                assertEquals(pca, o.getLong("prestigeCa"), "Prestige inchange " + c);
                assertEquals(pach, o.getLong("prestigeAchats"), "Prestige inchange " + c);
                assertEquals(pca + x.caTtc, o.getLong("totalCa"), "Prestige + repris " + c);
                assertEquals(pach + x.achatsTtc, o.getLong("totalAchats"), "Prestige + repris (achats) " + c);
                assertEquals(!x.vide(), o.getBoolean("present"), "present " + c);
                for (String d : new String[] { "comptant", "credit", "marge", "tva" }) {
                    Long v = RepriseSurPeriode.facultatif(x, d);
                    if (RepriseSurPeriode.SIMPLE.equals(saisie) || v == null) {
                        assertTrue(o.isNull(d), "saisie simple ou mois incomplet : " + d + " vide " + c);
                    } else {
                        assertEquals((long) v, o.getLong(d), d + " " + c);
                    }
                }
            }
        }
    }

    @Test
    void reglesDeLaSaisieDetaillee() {
        Random r = new Random(20261231L);
        for (int c = 0; c < CAS; c++) {
            long ca = r.nextInt(6) == 0 ? 0 : r.nextInt(50_000_000);
            Long[] d = new Long[4];
            for (int i = 0; i < 4; i++) {
                int t = r.nextInt(7);
                d[i] = t == 0 ? null : t == 1 ? -1L - r.nextInt(1000)
                        : t == 2 ? ca + 1 + r.nextInt(1000) : (long) r.nextInt((int) ca + 1);
            }
            if (r.nextInt(3) == 0 && d[0] != null && d[0] >= 0 && d[0] <= ca) {
                d[1] = ca - d[0];
            }
            boolean valable = true;
            for (int i = 0; i < 4; i++) {
                if (d[i] != null && ((i != 2 && d[i] < 0) || d[i] > ca)) {
                    valable = false;
                }
            }
            if (d[0] != null && d[1] != null && d[0] + d[1] != ca) {
                valable = false;
            }
            String e = PilotageHistoriqueExterne.controlerDetail(ca, d);
            assertEquals(valable, e == null, c + " : " + ca + " " + java.util.Arrays.toString(d) + " -> " + e);
        }
        assertNull(PilotageHistoriqueExterne.controlerDetail(1000, null), "saisie simple : rien a controler");
        assertNull(PilotageHistoriqueExterne.controlerDetail(1000, new Long[] { null, null, null, null }));
        assertNull(PilotageHistoriqueExterne.controlerDetail(1000, new Long[] { 600L, 400L, -50L, 150L }));
        assertNotNull(PilotageHistoriqueExterne.controlerDetail(1000, new Long[] { 600L, 300L, null, null }));
        assertFalse(PilotageHistoriqueExterne.controlerDetail(0, new Long[] { 0L, 0L, 0L, 0L }) != null,
                "zero accepte");
    }

    /** PDF de la balance : les lignes reprise reprennent le bloc de la vue, a l'unite pres, et rien sans reprise. */
    @Test
    void lignesDuPdfDeLaBalance() {
        Random r = new Random(20261232L);
        for (int c = 0; c < CAS / 5; c++) {
            List<RepriseSurPeriode.Ligne> lignes = tirerLignes(r);
            LocalDate a = jour(r), b = jour(r);
            boolean prorata = r.nextBoolean();
            RepriseSurPeriode.Resultat x = RepriseSurPeriode.calculer(a.isBefore(b) ? a : b, a.isBefore(b) ? b : a,
                    lignes, prorata);
            String saisie = r.nextBoolean() ? RepriseSurPeriode.SIMPLE : RepriseSurPeriode.DETAILLEE;
            long ttc = r.nextInt(900_000_000), net = ttc - r.nextInt(1000), ventes = r.nextInt(20000);
            JSONObject resume = new JSONObject().put("montantTTC", ttc).put("montantNet", net)
                    .put("montantRemise", ttc - net).put("nbreVente", ventes);
            JSONObject o = RepriseSurPeriode.json(x, saisie,
                    prorata ? RepriseSurPeriode.PRORATA : RepriseSurPeriode.NON_COMPTE, net, 0);
            List<rest.service.dto.BalanceEditionLigneDTO> l = EditionBalance.lignesReprise(o, resume);
            int attendu = (x.vide() ? 0 : (RepriseSurPeriode.DETAILLEE.equals(saisie) ? 4 : 2))
                    + (x.partiels.isEmpty() ? 0 : 1);
            assertEquals(attendu, l.size(), "nombre de lignes " + c);
            if (!x.vide()) {
                String texte = l.toString();
                assertNotNull(texte);
                rest.service.dto.BalanceEditionLigneDTO total = l.stream()
                        .filter(d -> EditionBalance.LIBELLE_TOTAL_REPRIS.equals(d.getLibelle())).findFirst().get();
                assertEquals(EditionBalance.n(net + x.caTtc), total.getC4(), "net Prestige + repris " + c);
                assertEquals(EditionBalance.n(ttc + x.caTtc), total.getC2(), "brut Prestige + repris " + c);
                assertEquals(x.facultatifs[1] == null ? "" : EditionBalance.n(ventes + x.facultatifs[1]), total.getC1(),
                        "ventes Prestige + repris " + c);
                assertEquals(EditionBalance.n(x.caTtc), l.get(0).getC4(), "ligne reprise " + c);
                assertEquals(x.estime, l.get(0).getLibelle().contains("estimé"), "estime " + c);
            }
        }
        assertTrue(EditionBalance.lignesReprise(null, new JSONObject()).isEmpty(), "sans bloc : rien");
    }

    /**
     * Retour Codex du 29/12 : au prorata, comptant + credit doit rester egal au CA repris (chaque mois les a saisis
     * egaux) ; une marge negative s'arrondit comme une positive (demi-unite eloignee de zero, comme HALF_UP).
     */
    @Test
    void prorataGardeComptantPlusCreditEtArrondiSymetrique() {
        Random r = new Random(20261233L);
        for (int c = 0; c < CAS; c++) {
            List<RepriseSurPeriode.Ligne> lignes = new ArrayList<>();
            for (int m = 1; m <= 12; m++) {
                long ca = r.nextInt(5) == 0 ? r.nextInt(5) : r.nextInt(80_000_000);
                long comptant = ca == 0 ? 0 : (long) (r.nextDouble() * (ca + 1));
                long marge = r.nextInt(3) == 0 ? -r.nextInt(5_000_000) : r.nextInt(5_000_000);
                lignes.add(new RepriseSurPeriode.Ligne(String.format("2025-%02d", m), ca, r.nextInt(1000), null, null,
                        comptant, ca - comptant, marge, (long) r.nextInt(1000)));
            }
            LocalDate a = LocalDate.of(2025, 1, 1).plusDays(r.nextInt(365)),
                    b = LocalDate.of(2025, 1, 1).plusDays(r.nextInt(365));
            LocalDate du = a.isBefore(b) ? a : b, au = a.isBefore(b) ? b : a;
            RepriseSurPeriode.Resultat x = RepriseSurPeriode.calculer(du, au, lignes, true);
            assertEquals(x.caTtc,
                    (long) RepriseSurPeriode.facultatif(x, "comptant") + RepriseSurPeriode.facultatif(x, "credit"),
                    "comptant + credit = CA repris " + c);
            long marge = 0;
            for (RepriseSurPeriode.Ligne l : lignes) {
                YearMonth m = YearMonth.parse(l.mois);
                LocalDate d = m.atDay(1).isBefore(du) ? du : m.atDay(1),
                        f = m.atEndOfMonth().isAfter(au) ? au : m.atEndOfMonth();
                if (f.isBefore(d)) {
                    continue;
                }
                int jours = (int) (f.toEpochDay() - d.toEpochDay() + 1);
                marge += arrondi(l.facultatifs[4], jours, m.lengthOfMonth());
            }
            assertEquals(marge, (long) RepriseSurPeriode.facultatif(x, "marge"), "marge (negatives comprises) " + c);
        }
        assertEquals(-1, RepriseSurPeriode.part(-1, 15, 30), "demi-unite negative : -0,5 -> -1");
        assertEquals(-484, RepriseSurPeriode.part(-1000, 15, 31));
    }

    @Test
    void partArrondieAuPlusPres() {
        assertEquals(0, RepriseSurPeriode.part(0, 15, 31));
        assertEquals(500, RepriseSurPeriode.part(1000, 15, 30));
        assertEquals(484, RepriseSurPeriode.part(1000, 15, 31)); // 483,87
        assertEquals(1, RepriseSurPeriode.part(1, 16, 31)); // 0,516
        assertEquals(0, RepriseSurPeriode.part(1, 15, 31)); // 0,48
        assertEquals(1000, RepriseSurPeriode.part(1000, 31, 31));
        assertEquals(96_774_193_548L, RepriseSurPeriode.part(100_000_000_000L, 30, 31)); // 96 774 193 548,39
    }
}
