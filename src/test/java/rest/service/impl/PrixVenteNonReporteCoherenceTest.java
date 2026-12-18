package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 17/12, point 9 : sur des milliers de lignes de BL tirees au hasard (graine fixe), chaque ligne est soit
 * reportee (la fiche prend le prix du BL), soit egale a la fiche, soit tracee avec exactement un motif ; jamais deux a
 * la fois, jamais aucune. La regle de report est celle d'avant (non-regression) : prix modifie en commande, ou BL plus
 * haut hors « tableau ».
 */
class PrixVenteNonReporteCoherenceTest {

    private static final long GRAINE = 20261217L;
    private static final int CAS = 50000;

    /** Regle d'origine, recopiee de cloturerBonLivraison avant le plan du 17/12. */
    private static boolean reporteAvant(boolean prixUni, String intT, int bl, int fiche) {
        int diff = Math.abs(bl - fiche);
        boolean isTableau = (intT != null && !intT.isEmpty()) || diff == 30;
        return prixUni || (!isTableau && Integer.valueOf(bl).compareTo(fiche) > 0);
    }

    @Test
    void chaqueLigneReporteeEgaleOuTraceeAvecUnSeulMotif() {
        Random r = new Random(GRAINE);
        int[] vus = new int[5];
        for (int c = 0; c < CAS; c++) {
            int fiche = r.nextInt(10) == 0 ? 0 : 5 * r.nextInt(4000);
            int tirage = r.nextInt(6);
            int bl = tirage == 0 ? fiche : tirage == 1 ? fiche + 30 : tirage == 2 ? Math.max(0, fiche - 30)
                    : tirage == 3 ? fiche + 5 * (1 + r.nextInt(200)) : Math.max(0, fiche - 5 * (1 + r.nextInt(200)));
            boolean prixUni = r.nextInt(5) == 0;
            String intT = r.nextInt(6) == 0 ? "T" : (r.nextBoolean() ? null : "");
            boolean marque = intT != null && !intT.isEmpty();
            boolean reporte = PrixVenteNonReporte.reporte(prixUni, marque, bl, fiche);
            String motif = PrixVenteNonReporte.motif(prixUni, marque, bl, fiche);
            assertEquals(reporteAvant(prixUni, intT, bl, fiche), reporte, "regle de report inchangee, cas " + c);
            int ficheApres = reporte ? bl : fiche;
            if (bl == fiche) {
                assertNull(motif, "prix egaux : rien a tracer, cas " + c);
                vus[0]++;
            } else if (reporte) {
                assertNull(motif, "reporte : rien a tracer, cas " + c);
                assertEquals(bl, ficheApres);
                vus[1]++;
            } else {
                assertNotNull(motif, "non reporte : un motif, cas " + c);
                assertTrue(ficheApres != bl, "non reporte : la fiche garde un autre prix, cas " + c);
                if (marque) {
                    assertEquals(PrixVenteNonReporte.TABLEAU, motif);
                    vus[2]++;
                } else if (Math.abs(bl - fiche) == 30) {
                    assertEquals(PrixVenteNonReporte.ECART_30, motif);
                    vus[3]++;
                } else {
                    assertTrue(bl < fiche, "BL plus bas, cas " + c);
                    assertEquals(PrixVenteNonReporte.BL_PLUS_BAS, motif);
                    vus[4]++;
                }
                assertTrue(!PrixVenteNonReporte.libelle(motif).isEmpty());
            }
        }
        for (int v : vus) {
            assertTrue(v > 100, "jeu varie : chaque cas est tire");
        }
    }
}
