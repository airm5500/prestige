package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 12/12 (ferke) : coherence de la mise en place de la reserve (MiseEnPlaceReserve), sur des milliers de cas
 * tires au hasard (graine fixe). Regles :
 * <ul>
 * <li>stock conserve : fiche R avant + total du principal avant = fiche R apres + total du principal apres ;</li>
 * <li>la fiche R finit a 0, le rayon du principal ne bouge pas, sa reserve augmente exactement du stock de la fiche R
 * ;</li>
 * <li>jamais de stock negatif, jamais de reprise d'une valeur affichee perimee, d'une correspondance non confirmee ou
 * sans principal ; un refus ne deplace rien.</li>
 * </ul>
 */
class MiseEnPlaceReserveCoherenceTest {

    private static final long GRAINE = 20261213L;
    private static final int CAS = 20000;

    private static int tirer(Random r) {
        switch (r.nextInt(6)) {
        case 0:
            return 0;
        case 1:
            return -(1 + r.nextInt(5));
        case 2:
            return 1;
        default:
            return r.nextInt(400);
        }
    }

    @Test
    void stockConserveEtJamaisNegatif() {
        Random r = new Random(GRAINE);
        int acceptes = 0;
        int refuses = 0;
        String[] fiabilites = { MiseEnPlaceReserve.FIABLE, MiseEnPlaceReserve.A_CONFIRMER, MiseEnPlaceReserve.MANUELLE,
                MiseEnPlaceReserve.SANS_PRINCIPAL };
        for (int i = 0; i < CAS; i++) {
            int source = tirer(r);
            int sourceReserve = r.nextInt(10) == 0 ? 1 + r.nextInt(5) : 0;
            int rayon = tirer(r);
            int reserve = tirer(r);
            String fiabilite = fiabilites[r.nextInt(fiabilites.length)];
            boolean sansPrincipal = MiseEnPlaceReserve.SANS_PRINCIPAL.equals(fiabilite);
            boolean confirme = r.nextBoolean();
            /* une fois sur cinq, une des valeurs affichees est perimee (vente entre l'affichage et la validation) */
            boolean perime = r.nextInt(5) == 0;
            Integer sourceVu = perime && r.nextBoolean() ? source + 1 : source;
            Integer rayonVu = perime && r.nextBoolean() ? rayon - 1 : rayon;
            Integer reserveVu = r.nextInt(50) == 0 ? null : reserve;
            boolean vusOk = sourceVu == source && rayonVu == rayon && reserveVu != null && reserveVu == reserve;

            MiseEnPlaceReserve.Resultat c = MiseEnPlaceReserve.calculer(sansPrincipal, fiabilite, confirme, sourceVu,
                    source, sourceReserve, rayonVu, reserveVu, rayon, reserve);

            boolean attendu = !sansPrincipal && (!MiseEnPlaceReserve.A_CONFIRMER.equals(fiabilite) || confirme) && vusOk
                    && source > 0 && sourceReserve == 0 && rayon >= 0 && reserve >= 0;
            assertEquals(attendu, c.accepte(),
                    "cas " + i + " : source " + source + ", reserve source " + sourceReserve + ", rayon " + rayon
                            + ", reserve " + reserve + ", " + fiabilite + ", confirme " + confirme + ", vus " + vusOk);
            if (c.accepte()) {
                acceptes++;
                assertNull(c.refus);
                assertEquals(source, c.quantite, "tout le stock de la fiche R est repris");
                assertEquals(0, c.sourceApres, "la fiche R finit a 0");
                assertEquals(rayon, c.rayonApres, "le rayon du principal ne bouge pas");
                assertEquals(reserve + source, c.reserveApres, "reserve + stock de la fiche R");
                assertEquals((long) source + rayon + reserve, (long) c.sourceApres + c.rayonApres + c.reserveApres,
                        "stock conserve");
                assertTrue(c.quantite > 0 && c.rayonApres >= 0 && c.reserveApres >= 0, "jamais negatif");
            } else {
                refuses++;
                assertNotNull(c.refus);
                assertFalse(c.refus.isEmpty());
                assertEquals(0, c.quantite, "un refus ne deplace rien");
            }
        }
        assertTrue(acceptes > 1000 && refuses > 1000, "jeu varie : " + acceptes + " acceptes, " + refuses);
    }

    @Test
    void cipCandidatsEtFichesReserve() {
        assertTrue(MiseEnPlaceReserve.estFicheReserve("R3232018", "AMOXICILLINE"));
        assertTrue(MiseEnPlaceReserve.estFicheReserve("\t3232019", "RV AMOXICILLINE 500"));
        assertFalse(MiseEnPlaceReserve.estFicheReserve("3232018", "AMOXICILLINE RV"));
        List<String[]> c = MiseEnPlaceReserve.cipsCandidats("R3232018 ");
        assertEquals(1, c.size(), "7 chiffres ne finissant pas par 1 : seulement le CIP sans le R");
        assertEquals("3232018", c.get(0)[0]);
        List<String[]> c2 = MiseEnPlaceReserve.cipsCandidats("R32320181");
        assertEquals("32320181", c2.get(0)[0]);
        assertEquals("3232018", c2.get(1)[0]);
        /* fiche RV a CIP numerique + 1 : seule la base sans le dernier chiffre est essayee, jamais son propre CIP */
        List<String[]> v = MiseEnPlaceReserve.cipsCandidats("32320181");
        assertEquals(1, v.size());
        assertEquals("3232018", v.get(0)[0]);
        assertTrue(MiseEnPlaceReserve.cipsCandidats("1234").isEmpty());
    }

    @Test
    void fiabiliteDesNoms() {
        assertEquals(MiseEnPlaceReserve.FIABLE,
                MiseEnPlaceReserve.fiabilite("RV AMOXICILLINE 500MG GELULE", "AMOXICILLINE 500MG GELULE B/12"));
        assertEquals(MiseEnPlaceReserve.A_CONFIRMER,
                MiseEnPlaceReserve.fiabilite("RV PARACETAMOL UBI 500MG CPR", "PARACETAMOL UBI 120MG/5ML SP"));
        assertEquals(MiseEnPlaceReserve.A_CONFIRMER, MiseEnPlaceReserve.fiabilite("RV DOLIPRANE", "EFFERALGAN"));
        assertEquals(MiseEnPlaceReserve.A_CONFIRMER, MiseEnPlaceReserve.fiabilite("", "EFFERALGAN"));
    }

    @Test
    void lectureDuFichier() {
        List<List<String>> t = MiseEnPlaceReserve.decouperCsv(
                "﻿ID;CIP;Désignation;Code emplacement;" + "Emplacement;Stock rayon;Stock réserve;Prix de vente\r\n"
                        + "123;R3232018;\"AMOX; 500\";R1;RESERVE;12;0;500\r\n" + "\r\n"
                        + ";R80861711;X;R1;RESERVE;1 200;0;1\r\n" + "456;;Y;R1;RESERVE;abc;0;1\r\n");
        MiseEnPlaceReserve.Lecture l = MiseEnPlaceReserve.lire(t);
        assertNull(l.refus);
        assertEquals(3, l.lignes.size());
        assertEquals("123", l.lignes.get(0).id);
        assertEquals("R3232018", l.lignes.get(0).cip);
        assertEquals(Integer.valueOf(12), l.lignes.get(0).stock, "« Stock rayon » prime sur « Stock réserve »");
        assertEquals(Integer.valueOf(1200), l.lignes.get(1).stock);
        assertNull(l.lignes.get(2).stock, "stock illisible : absent, jamais 0");
        MiseEnPlaceReserve.Lecture sans = MiseEnPlaceReserve
                .lire(Arrays.asList(Arrays.asList("Nom", "Stock"), Arrays.asList("X", "1")));
        assertNotNull(sans.refus);
        List<List<String>> virgules = MiseEnPlaceReserve.decouperCsv("CIP,Qté\nR1,3\n");
        assertEquals(Integer.valueOf(3), MiseEnPlaceReserve.lire(virgules).lignes.get(0).stock);
    }
}
