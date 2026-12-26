package rest.service.tva;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/** TVA d'un bon comparee a ses produits (demande du 26/12) : regles verifiees au hasard, graine fixe. */
class ControleTvaBlCoherenceTest {

    private static final int[] TAUX = { 0, 9, 18 };

    @Test
    void tvaAttendueEtToleranceSurDesBonsAuHasard() {
        Random h = new Random(20261226L);
        int hors = 0;
        for (int cas = 0; cas < 5000; cas++) {
            ControleTvaBl.Base b = new ControleTvaBl.Base();
            BigDecimal tva = BigDecimal.ZERO;
            long ht = 0;
            long taxable = 0;
            int lignes = h.nextInt(40);
            for (int i = 0; i < lignes; i++) {
                int q = h.nextInt(60);
                int p = h.nextInt(60_000);
                int t = TAUX[h.nextInt(3)];
                b.ajouter(q, p, t);
                ht += (long) q * p;
                taxable += t == 0 ? 0 : (long) q * p;
                tva = tva.add(BigDecimal.valueOf((long) q * p).multiply(BigDecimal.valueOf(t)).movePointLeft(2));
            }
            long attendue = tva.setScale(0, RoundingMode.HALF_UP).longValue();
            assertEquals(attendue, b.tva());
            assertEquals(ht, b.getHt());
            assertEquals(taxable, b.getTaxable());
            assertTrue(b.tva() >= 0 && 100 * b.tva() <= 18 * taxable + 50);

            long marge = 100 + attendue / 10;
            assertTrue(ControleTvaBl.conforme(attendue, attendue));
            assertTrue(ControleTvaBl.conforme(attendue + marge, attendue));
            assertTrue(ControleTvaBl.conforme(attendue - marge, attendue));
            assertFalse(ControleTvaBl.conforme(attendue + marge + 1, attendue));
            assertFalse(ControleTvaBl.conforme(attendue - marge - 1, attendue));

            long saisie = Math.max(0, attendue + h.nextInt(400_000) - 200_000);
            String a = ControleTvaBl.anomalie(saisie, ht, b);
            assertEquals(ControleTvaBl.conforme(saisie, attendue), a == null);
            if (a != null) {
                hors++;
                assertEquals(saisie == 0, a.startsWith("TVA à zéro"));
                assertEquals(saisie < attendue && saisie > 0, a.equals("TVA trop faible"));
                assertEquals(saisie > 0 && taxable == 0, a.equals("TVA sans produit taxable"));
            }
        }
        assertTrue(hors > 1000, "cas hors tolerance : " + hors);
    }

    @Test
    void leHtDuBonChoisitLesQuantitesFacturees() {
        Random h = new Random(26L);
        for (int cas = 0; cas < 3000; cas++) {
            ControleTvaBl.Base c = new ControleTvaBl.Base();
            ControleTvaBl.Base r = new ControleTvaBl.Base();
            for (int i = 0; i <= h.nextInt(10); i++) {
                int q = 1 + h.nextInt(20);
                int p = 5 + h.nextInt(9000);
                int t = TAUX[h.nextInt(3)];
                c.ajouter(q, p, t);
                r.ajouter(h.nextInt(q + 1), p, t);
            }
            assertSame(c, ControleTvaBl.retenue(c.getHt(), c, r));
            assertSame(c, ControleTvaBl.retenue(null, c, r));
            assertSame(r.getHt() == 0 || r.getHt() == c.getHt() ? c : r, ControleTvaBl.retenue(r.getHt(), c, r));
        }
    }

    @Test
    void cas() {
        ControleTvaBl.Base sans = new ControleTvaBl.Base().ajouter(3, 1000, 0);
        assertEquals("TVA sans produit taxable", ControleTvaBl.anomalie(210_000, 450_735, sans));
        assertNull(ControleTvaBl.anomalie(100, 3000, sans));
        ControleTvaBl.Base b = new ControleTvaBl.Base().ajouter(10, 1000, 18).ajouter(1, 90_000, 0);
        assertEquals(1800, b.tva());
        assertNull(ControleTvaBl.anomalie(2080, 100_000, b));
        assertEquals("TVA trop forte", ControleTvaBl.anomalie(2081, 100_000, b));
        assertEquals("TVA trop faible", ControleTvaBl.anomalie(1519, 100_000, b));
        assertEquals("TVA supérieure à 18 % du HT", ControleTvaBl.anomalie(18_101, 100_000, b));
        assertEquals("TVA à zéro, produits taxables", ControleTvaBl.anomalie(0, 100_000, b));
        /* demi-franc : 5 x 10 x 9 % = 4,5 F */
        assertEquals(5, new ControleTvaBl.Base().ajouter(5, 10, 9).tva());
    }

    @Test
    void motif() {
        assertNull(ControleTvaBl.motifValable(null));
        assertNull(ControleTvaBl.motifValable("  a  b "));
        assertEquals("taux 9 %", ControleTvaBl.motifValable("  taux   9 % "));
        assertEquals(ControleTvaBl.MOTIF_MAX, ControleTvaBl.motifValable("x".repeat(400)).length());
        assertTrue(ControleTvaBl.question(210_000, 0, true).contains("210 000 F"));
        assertFalse(ControleTvaBl.question(210_000, 0, false).contains("gardez"));
    }

    @Test
    void leRecapDeLEcranNeSertQueLaMemeDemande() throws Exception {
        RecapTva r = new RecapTva(2025, java.util.Collections.nCopies(12, List.of()), new long[12]);
        MemoireRecapTva m = new MemoireRecapTva(r, "1", "u", 1000);
        assertSame(r, MemoireRecapTva.relire(m, 2025, "1", "u", 1000));
        assertSame(r, MemoireRecapTva.relire(m, 2025, "1", "u", 1000 + MemoireRecapTva.DUREE_MS));
        assertNull(MemoireRecapTva.relire(m, 2025, "1", "u", 1001 + MemoireRecapTva.DUREE_MS));
        assertNull(MemoireRecapTva.relire(m, 2025, "1", "u", 999));
        assertNull(MemoireRecapTva.relire(m, 2024, "1", "u", 1000));
        assertNull(MemoireRecapTva.relire(m, 2025, "2", "u", 1000));
        assertNull(MemoireRecapTva.relire(m, 2025, "1", "v", 1000));
        assertNull(MemoireRecapTva.relire(null, 2025, "1", "u", 1000));
        assertNull(MemoireRecapTva.relire("autre", 2025, "1", "u", 1000));
        /* la session peut etre mise en attente sur disque par le serveur */
        new java.io.ObjectOutputStream(new java.io.ByteArrayOutputStream()).writeObject(m);
        assertNotNull(m);
    }
}
