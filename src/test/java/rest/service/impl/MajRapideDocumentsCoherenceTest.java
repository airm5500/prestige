package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 11/12 (MAJ rapides enregistrees) : controle d'une ligne enregistree au fil de la saisie, sur des dizaines
 * de milliers de cas tires au hasard (graine fixe), confronte au calcul de la validation (MajRapideReserve) :
 * <ul>
 * <li>toute ligne que la validation accepte s'enregistre (jamais un enregistrement refuse puis une validation acceptee)
 * ;</li>
 * <li>une ligne acceptee a l'enregistrement n'a jamais de saisie negative, au-dela du total, ni deux saisies qui ne
 * font pas le total ;</li>
 * <li>une saisie vide (brouillon) s'enregistre ; des valeurs vues absentes ou negatives jamais.</li>
 * </ul>
 */
class MajRapideDocumentsCoherenceTest {

    private static final long GRAINE = 20261211L;
    private static final int CAS = 60000;

    @Test
    void casConnus() {
        assertNull(MajRapideDocuments.refusSaisie(4, 10, null, null));
        assertNull(MajRapideDocuments.refusSaisie(4, 10, 14, null));
        assertNull(MajRapideDocuments.refusSaisie(4, 10, null, 0));
        assertNull(MajRapideDocuments.refusSaisie(4, 10, 9, 5));
        assertNull(MajRapideDocuments.refusSaisie(0, 0, 0, 0));
        assertNotNull(MajRapideDocuments.refusSaisie(4, 10, 15, null));
        assertNotNull(MajRapideDocuments.refusSaisie(4, 10, null, -1));
        assertNotNull(MajRapideDocuments.refusSaisie(4, 10, 7, 8));
        assertNotNull(MajRapideDocuments.refusSaisie(null, 10, 3, null));
        assertNotNull(MajRapideDocuments.refusSaisie(4, -1, 3, null));
        // decimale tapee (1.5) : lue comme Integer.MIN_VALUE, refusee
        assertNotNull(MajRapideDocuments.refusSaisie(4, 10, Integer.MIN_VALUE, null));
        assertNotNull(MajRapideDocuments.refusSaisie(Integer.MIN_VALUE, 10, 3, null));
        // grands nombres : pas de depassement de capacite dans la somme
        assertNotNull(MajRapideDocuments.refusSaisie(Integer.MAX_VALUE, Integer.MAX_VALUE, Integer.MAX_VALUE, 1));
        assertNull(MajRapideDocuments.refusSaisie(Integer.MAX_VALUE, 1, Integer.MAX_VALUE, 1));
    }

    @Test
    void enregistrementEtValidationConcordent() {
        Random r = new Random(GRAINE);
        int acceptesValidation = 0, brouillons = 0, refuses = 0;
        for (int i = 0; i < CAS; i++) {
            int rayonVu = r.nextInt(8) == 0 ? 0 : r.nextInt(60);
            int reserveVu = r.nextInt(5) == 0 ? 0 : r.nextInt(60);
            int total = rayonVu + reserveVu;
            Integer rayon = tirage(r, total);
            Integer reserve = tirage(r, total);
            String refus = MajRapideDocuments.refusSaisie(rayonVu, reserveVu, rayon, reserve);
            MajRapideReserve.Resultat v = MajRapideReserve.calculer(rayonVu, reserveVu, rayonVu, reserveVu, rayon,
                    reserve);
            if (v.accepte()) {
                acceptesValidation++;
                assertNull(refus, "accepte par la validation, refuse a l'enregistrement : " + rayonVu + "/" + reserveVu
                        + " -> " + rayon + "/" + reserve);
            }
            if (refus == null) {
                for (Integer x : new Integer[] { rayon, reserve }) {
                    assertTrue(x == null || (x >= 0 && x <= total), "saisie hors de 0.." + total + " : " + x);
                }
                if (rayon != null && reserve != null) {
                    assertEquals(total, rayon + reserve, "deux saisies qui ne font pas le total");
                }
                if (rayon == null && reserve == null) {
                    brouillons++;
                }
            } else {
                refuses++;
                boolean horsBornes = (rayon != null && (rayon < 0 || rayon > total))
                        || (reserve != null && (reserve < 0 || reserve > total))
                        || (rayon != null && reserve != null && rayon + reserve != total);
                assertTrue(horsBornes, "refus sans raison : " + rayonVu + "/" + reserveVu + " -> " + rayon + "/"
                        + reserve + " : " + refus);
            }
        }
        // les trois familles de cas sont bien representees
        assertTrue(acceptesValidation > CAS / 10, "acceptes " + acceptesValidation);
        assertTrue(brouillons > CAS / 20, "brouillons " + brouillons);
        assertTrue(refuses > CAS / 10, "refuses " + refuses);
    }

    @Test
    void valeursVuesInvalidesToujoursRefusees() {
        Random r = new Random(GRAINE + 1);
        for (int i = 0; i < CAS / 6; i++) {
            Integer rayonVu = r.nextBoolean() ? null : -1 - r.nextInt(50);
            Integer reserveVu = r.nextInt(60);
            if (r.nextBoolean()) {
                Integer t = rayonVu;
                rayonVu = reserveVu;
                reserveVu = t;
            }
            assertNotNull(MajRapideDocuments.refusSaisie(rayonVu, reserveVu, tirage(r, 30), tirage(r, 30)));
        }
    }

    /** Saisie tiree : vide, 0, le total, dans les bornes, negative ou au-dela du total. */
    private static Integer tirage(Random r, int total) {
        switch (r.nextInt(7)) {
        case 0:
        case 1:
            return null;
        case 2:
            return 0;
        case 3:
            return total;
        case 4:
            return -1 - r.nextInt(5);
        case 5:
            return total + 1 + r.nextInt(5);
        default:
            return total == 0 ? 0 : r.nextInt(total + 1);
        }
    }
}
