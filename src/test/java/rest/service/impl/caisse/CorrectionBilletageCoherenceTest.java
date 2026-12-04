package rest.service.impl.caisse;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.ResumeCaisseDTO;
import dal.TResumeCaisse;
import dal.TUser;
import java.util.Arrays;
import java.util.Date;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.dto.BilletageDTO;

/**
 * Plan du 03/12/2026, point 20 : coherence de la correction du billetage apres cloture. Des milliers de caisses et de
 * suites de corrections tirees au hasard (graine fixe : un echec se rejoue a l'identique), et pour chacune les regles
 * qui doivent toujours tenir :
 * <ul>
 * <li>total = somme des coupures × valeur, identique au total de la cloture (BilletageDTO) ;</li>
 * <li>ecart = billetage − attendu, identique a l'ecart de la Gestion de caisse (ResumeCaisseDTO) ;</li>
 * <li>une correction change l'ecart exactement de (nouveau total − ancien total), l'attendu ne bouge jamais ;</li>
 * <li>au plus 3 corrections ; sans droit, sans commentaire, coupure negative ou billetage identique : refus.</li>
 * </ul>
 */
class CorrectionBilletageCoherenceTest {

    private static final long GRAINE = 20261203L;
    private static final int CAISSES = 5000;

    private static int[] billetage(Random r) {
        int[] c = new int[6];
        for (int i = 0; i < 5; i++) {
            // zero assez souvent, parfois beaucoup de billets
            c[i] = r.nextInt(4) == 0 ? 0 : r.nextInt(r.nextInt(5) == 0 ? 400 : 40);
        }
        c[5] = r.nextInt(3) == 0 ? 0 : 5 * r.nextInt(2000);
        return c;
    }

    private static BilletageDTO dto(int[] c) {
        BilletageDTO d = new BilletageDTO();
        d.setDixMille(c[0]);
        d.setCinqMille(c[1]);
        d.setDeuxMille(c[2]);
        d.setMille(c[3]);
        d.setCinqCent(c[4]);
        d.setAutre(c[5]);
        return d;
    }

    private static ResumeCaisseDTO ecran(int soldeSoir, int billetage, String statut) {
        TUser u = new TUser();
        u.setStrFIRSTNAME("Essai");
        u.setStrLASTNAME("Caisse");
        TResumeCaisse c = new TResumeCaisse();
        c.setLdCAISSEID("c");
        c.setLgUSERID(u);
        c.setDtCREATED(new Date());
        c.setDtUPDATED(new Date());
        c.setIntSOLDEMATIN(0);
        c.setIntSOLDESOIR(soldeSoir);
        c.setStrSTATUT(statut);
        return new ResumeCaisseDTO(c, billetage, 0, false);
    }

    @Test
    void totalEtEcartSuiventLesRegles() {
        Random r = new Random(GRAINE);
        for (int k = 0; k < CAISSES; k++) {
            int[] c = billetage(r);
            int total = CorrectionBilletage.total(c);
            long attenduSomme = 10000L * c[0] + 5000L * c[1] + 2000L * c[2] + 1000L * c[3] + 500L * c[4] + c[5];
            assertEquals(attenduSomme, total, "total = somme des coupures, cas " + k);
            assertTrue(total >= 0, "total jamais negatif, cas " + k);
            assertEquals(dto(c).getTotal(), total, "meme total qu'a la cloture, cas " + k);
            // solde du soir positif, nul ou negatif (anciennes caisses), parfois egal au billetage
            int soldeSoir = r.nextInt(5) == 0 ? total : (r.nextBoolean() ? 1 : -1) * 5 * r.nextInt(300000);
            if (r.nextInt(20) == 0) {
                soldeSoir = 0;
            }
            int ecart = CorrectionBilletage.ecart(total, soldeSoir);
            assertEquals(total - Math.abs(soldeSoir), ecart, "ecart = billetage - attendu, cas " + k);
            for (String statut : new String[] { "is_Process", "is_Closed" }) {
                assertEquals(ecart, ecran(soldeSoir, total, statut).getEcart(),
                        "ecart identique a la Gestion de caisse (" + statut + "), cas " + k);
            }
        }
    }

    @Test
    void suitesDeCorrections() {
        Random r = new Random(GRAINE + 1);
        int refusesLimite = 0;
        int acceptees = 0;
        for (int k = 0; k < CAISSES; k++) {
            int soldeSoir = 5 * r.nextInt(400000);
            int[] courant = billetage(r);
            int attendu = CorrectionBilletage.attendu(soldeSoir);
            int faites = 0;
            int essais = 1 + r.nextInt(6);
            for (int e = 0; e < essais; e++) {
                int[] saisi = r.nextInt(8) == 0 ? courant.clone() : billetage(r);
                boolean droit = r.nextInt(10) != 0;
                String commentaire = r.nextInt(10) == 0 ? (r.nextBoolean() ? "  " : null) : "Recomptage " + e;
                if (r.nextInt(25) == 0) {
                    saisi[r.nextInt(6)] = -1 - r.nextInt(5);
                }
                String refus = CorrectionBilletage.refus(droit, true, faites, commentaire, courant, saisi);
                boolean attenduRefus = !droit || faites >= 3 || commentaire == null || commentaire.trim().length() < 3
                        || Arrays.stream(saisi).anyMatch(x -> x < 0) || Arrays.equals(courant, saisi);
                assertEquals(attenduRefus, refus != null,
                        "refus si et seulement si une regle l'impose, caisse " + k + " essai " + e + " : " + refus);
                if (faites >= 3) {
                    assertNotNull(refus, "jamais plus de 3 corrections");
                    refusesLimite++;
                }
                if (refus == null) {
                    int avant = CorrectionBilletage.total(courant);
                    int apres = CorrectionBilletage.total(saisi);
                    int ecartAvant = CorrectionBilletage.ecart(avant, soldeSoir);
                    int ecartApres = CorrectionBilletage.ecart(apres, soldeSoir);
                    assertEquals(apres - avant, ecartApres - ecartAvant, "l'ecart bouge exactement du billetage");
                    assertEquals(attendu, CorrectionBilletage.attendu(soldeSoir), "l'attendu ne change jamais");
                    courant = saisi;
                    faites++;
                    acceptees++;
                }
            }
            assertTrue(faites <= CorrectionBilletage.MAX_CORRECTIONS, "au plus 3 corrections, caisse " + k);
        }
        assertTrue(refusesLimite > 100 && acceptees > 1000, "jeu d'essai varie : " + refusesLimite + " refus a la"
                + " limite, " + acceptees + " corrections acceptees");
    }

    @Test
    void casLimites() {
        int[] a = { 1, 0, 0, 0, 0, 0 };
        int[] b = { 0, 2, 0, 0, 0, 0 };
        // meme total, coupures differentes : correction recevable (le detail change)
        assertNull(CorrectionBilletage.refus(true, true, 0, "Coupures mal comptees", a, b));
        assertNotNull(CorrectionBilletage.refus(true, false, 0, "Caisse ouverte", a, b), "caisse non cloturee");
        assertNotNull(CorrectionBilletage.refus(true, true, 0, "ok", a, b), "commentaire trop court");
        assertNotNull(CorrectionBilletage.refus(true, true, 0, "x".repeat(501), a, b), "commentaire trop long");
        assertNotNull(
                CorrectionBilletage.refus(true, true, 0, "Billets", a, new int[] { Integer.MAX_VALUE, 0, 0, 0, 0, 0 }),
                "total hors limites");
        assertEquals(0, CorrectionBilletage.ecart(0, 0));
        assertEquals(-25000, CorrectionBilletage.ecart(0, -25000), "solde negatif : attendu = valeur absolue");
    }
}
