package rest.service.ticketmonnaie;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Lot 7 : corrections par un responsable, blocage et deblocage d'un ticket. Regles verifiees sur des milliers de
 * sequences tirees au hasard (graine fixe), melangees aux autres mouvements (utilisation, remboursement, recredit d'une
 * vente annulee) :
 * <ul>
 * <li>dette finale = dette initiale + crees - utilises - rembourses +/- corrections + recredits = somme des soldes
 * ;</li>
 * <li>solde apres = solde avant + sens x montant, toujours entre 0 et le montant initial ;</li>
 * <li>statut : bloque reste bloque ; sinon solde 0 = SOLDE, solde positif = EN_COURS ;</li>
 * <li>un refus ne change ni le solde ni le statut ; un ticket bloque ne se rembourse pas ;</li>
 * <li>blocage et deblocage ne changent jamais le solde ; debloque, le ticket reprend le statut de son solde.</li>
 * </ul>
 */
class TicketMonnaieCorrectionCoherenceTest {

    private static final String[] MOTIFS = { "Erreur de saisie", null, "", "   ", "Contestation du client" };

    @Test
    @DisplayName("Coherence : 3 000 sequences de 1 a 6 tickets, dette = crees - utilises - rembourses +/- corrections")
    void dette() {
        Random r = new Random(20261206L);
        long corrigesAcceptes = 0, refus = 0, blocages = 0;
        for (int k = 0; k < 3_000; k++) {
            int n = 1 + r.nextInt(6);
            int[] initial = new int[n], solde = new int[n];
            String[] statut = new String[n];
            long dette = 0, crees = 0, utilises = 0, rembourses = 0, corrections = 0, recredits = 0;
            // dette initiale : tickets deja entames
            for (int i = 0; i < n; i++) {
                initial[i] = r.nextInt(8) == 0 ? 1 + r.nextInt(5) : 5 * (1 + r.nextInt(200));
                solde[i] = r.nextInt(3) == 0 ? initial[i] : r.nextInt(initial[i] + 1);
                statut[i] = r.nextInt(12) == 0 ? "ANNULE"
                        : r.nextInt(10) == 0 ? "BLOQUE" : solde[i] == 0 ? "SOLDE" : "EN_COURS";
                if ("ANNULE".equals(statut[i])) {
                    solde[i] = 0;
                }
                dette += solde[i];
            }
            long detteInitiale = dette;
            int ops = 1 + r.nextInt(25);
            for (int o = 0; o < ops; o++) {
                int i = r.nextInt(n);
                int avant = solde[i];
                String stAvant = statut[i];
                int choix = r.nextInt(10);
                if (choix <= 3) { // correction
                    int sens = r.nextInt(15) == 0 ? (r.nextBoolean() ? 0 : 2) : (r.nextBoolean() ? 1 : -1);
                    Long montant = r.nextInt(12) == 0 ? (r.nextBoolean() ? null : Long.valueOf(-r.nextInt(50)))
                            : Long.valueOf(1 + r.nextInt(initial[i] + 20));
                    if (r.nextInt(6) == 0 && sens == 1) {
                        montant = (long) (initial[i] - avant); // credit jusqu'au montant initial exactement (0 : refus)
                    }
                    if (r.nextInt(6) == 0 && sens == -1) {
                        montant = (long) avant; // debit jusqu'a 0 exactement (0 : refus)
                    }
                    String motif = MOTIFS[r.nextInt(MOTIFS.length)];
                    TicketMonnaieRegles.Changement c = TicketMonnaieRegles.corriger(stAvant, avant, initial[i], sens,
                            montant, motif);
                    boolean attendu = !"ANNULE".equals(stAvant) && (sens == 1 || sens == -1) && montant != null
                            && montant > 0 && motif != null && !motif.trim().isEmpty() && avant + sens * montant >= 0
                            && avant + sens * montant <= initial[i];
                    assertEquals(attendu, c.accepte(), "acceptation " + stAvant + " " + avant + "/" + initial[i] + " "
                            + sens + "x" + montant + " '" + motif + "'");
                    if (c.accepte()) {
                        assertEquals(avant + sens * montant.intValue(), c.soldeApres);
                        solde[i] = c.soldeApres;
                        statut[i] = c.statutApres;
                        corrections += sens * montant;
                        corrigesAcceptes++;
                    } else {
                        refus++;
                        assertEquals(avant, c.soldeApres);
                        assertEquals(stAvant, c.statutApres);
                    }
                } else if (choix <= 5) { // utilisation en reglement : seulement un ticket en cours
                    if ("EN_COURS".equals(stAvant) && avant > 0) {
                        int m = 1 + r.nextInt(avant);
                        solde[i] = TicketMonnaieRegles.appliquer(avant, initial[i], m, -1);
                        statut[i] = solde[i] == 0 ? "SOLDE" : "EN_COURS";
                        utilises += m;
                        if (r.nextInt(3) == 0) { // vente annulee : recredit
                            solde[i] = TicketMonnaieRegles.soldeApresRecredit(solde[i], m, initial[i]);
                            statut[i] = "EN_COURS";
                            recredits += m;
                        }
                    }
                } else if (choix <= 7) { // remboursement
                    Long m = (long) (1 + r.nextInt(initial[i] + 5));
                    TicketMonnaieRegles.Remboursement rb = TicketMonnaieRegles.rembourser(stAvant, avant, m, 500);
                    if ("BLOQUE".equals(stAvant)) {
                        assertFalse(rb.accepte(), "un ticket bloque ne se rembourse pas");
                    }
                    if (rb.accepte()) {
                        solde[i] = rb.soldeApres;
                        statut[i] = rb.soldeApres == 0 ? "SOLDE" : "EN_COURS";
                        rembourses += m;
                    } else {
                        assertEquals(avant, rb.soldeApres);
                    }
                } else { // blocage ou deblocage
                    boolean bloquer = r.nextBoolean();
                    String motif = MOTIFS[r.nextInt(MOTIFS.length)];
                    TicketMonnaieRegles.Changement c = TicketMonnaieRegles.bloquer(stAvant, avant, bloquer, motif);
                    boolean attendu = !"ANNULE".equals(stAvant) && motif != null && !motif.trim().isEmpty()
                            && (bloquer != "BLOQUE".equals(stAvant));
                    assertEquals(attendu, c.accepte(), "blocage " + stAvant + " " + bloquer + " '" + motif + "'");
                    assertEquals(avant, c.soldeApres, "le blocage ne change jamais le solde");
                    if (c.accepte()) {
                        statut[i] = c.statutApres;
                        assertEquals(bloquer ? "BLOQUE" : (avant == 0 ? "SOLDE" : "EN_COURS"), c.statutApres);
                        blocages++;
                    } else {
                        assertEquals(stAvant, c.statutApres);
                    }
                }
                // creation d'un nouveau ticket de temps en temps (la dette augmente du montant cree)
                if (r.nextInt(20) == 0) {
                    int j = r.nextInt(n);
                    if ("SOLDE".equals(statut[j]) && solde[j] == 0) {
                        initial[j] = 5 * (1 + r.nextInt(200));
                        solde[j] = initial[j];
                        statut[j] = "EN_COURS";
                        crees += initial[j];
                    }
                }
                for (int x = 0; x < n; x++) {
                    assertTrue(solde[x] >= 0 && solde[x] <= initial[x], "solde " + solde[x] + " / " + initial[x]);
                    if (!"BLOQUE".equals(statut[x]) && !"ANNULE".equals(statut[x])) {
                        assertEquals(solde[x] == 0 ? "SOLDE" : "EN_COURS", statut[x], "statut selon le solde");
                    }
                }
            }
            long somme = 0;
            for (int s : solde) {
                somme += s;
            }
            assertEquals(detteInitiale + crees - utilises - rembourses + corrections + recredits, somme,
                    "dette finale = initiale + crees - utilises - rembourses +/- corrections + recredits");
        }
        assertTrue(corrigesAcceptes > 2_000 && refus > 1_000 && blocages > 1_000, "jeu d'essai varie : "
                + corrigesAcceptes + " corrections, " + refus + " refus, " + blocages + " blocages");
    }

    @Test
    @DisplayName("Cas limites : credit jusqu'au montant initial, debit jusqu'a 0, ticket bloque, refus")
    void casLimites() {
        TicketMonnaieRegles.Changement c = TicketMonnaieRegles.corriger("EN_COURS", 300, 500, 1, 200L, "Erreur");
        assertTrue(c.accepte());
        assertEquals(500, c.soldeApres);
        assertEquals("EN_COURS", c.statutApres);
        assertFalse(TicketMonnaieRegles.corriger("EN_COURS", 300, 500, 1, 201L, "Erreur").accepte());
        c = TicketMonnaieRegles.corriger("EN_COURS", 300, 500, -1, 300L, "Erreur");
        assertEquals(0, c.soldeApres);
        assertEquals("SOLDE", c.statutApres);
        assertFalse(TicketMonnaieRegles.corriger("EN_COURS", 300, 500, -1, 301L, "Erreur").accepte());
        c = TicketMonnaieRegles.corriger("SOLDE", 0, 500, 1, 50L, "Erreur");
        assertEquals("EN_COURS", c.statutApres);
        c = TicketMonnaieRegles.corriger("BLOQUE", 300, 500, -1, 300L, "Erreur");
        assertEquals("BLOQUE", c.statutApres);
        assertEquals(0, c.soldeApres);
        assertEquals("SOLDE", TicketMonnaieRegles.bloquer("BLOQUE", 0, false, "Fin").statutApres);
        assertEquals("EN_COURS", TicketMonnaieRegles.bloquer("BLOQUE", 10, false, "Fin").statutApres);
        assertEquals("BLOQUE", TicketMonnaieRegles.bloquer("SOLDE", 0, true, "Litige").statutApres);
        assertEquals(TicketMonnaieRegles.REFUS_CORRECTION_ANNULE,
                TicketMonnaieRegles.corriger("ANNULE", 0, 500, 1, 5L, "x").refus);
        assertEquals(TicketMonnaieRegles.REFUS_MOTIF,
                TicketMonnaieRegles.corriger("EN_COURS", 300, 500, 1, 5L, " ").refus);
        assertEquals(TicketMonnaieRegles.REFUS_MONTANT,
                TicketMonnaieRegles.corriger("EN_COURS", 300, 500, 1, 0L, "x").refus);
        assertEquals(TicketMonnaieRegles.REFUS_MONTANT,
                TicketMonnaieRegles.corriger("EN_COURS", 300, 500, 1, 3_000_000_000L, "x").refus);
        assertEquals(TicketMonnaieRegles.REFUS_CORRECTION_SENS,
                TicketMonnaieRegles.corriger("EN_COURS", 300, 500, 0, 5L, "x").refus);
        assertEquals(TicketMonnaieRegles.REFUS_DEJA_BLOQUE, TicketMonnaieRegles.bloquer("BLOQUE", 5, true, "x").refus);
        assertEquals(TicketMonnaieRegles.REFUS_PAS_BLOQUE,
                TicketMonnaieRegles.bloquer("EN_COURS", 5, false, "x").refus);
        assertEquals(TicketMonnaieRegles.REFUS_MOTIF, TicketMonnaieRegles.bloquer("EN_COURS", 5, true, null).refus);
        assertNull(TicketMonnaieRegles.bloquer("EN_COURS", 5, true, "x").refus);
        assertFalse(TicketMonnaieRegles.rembourser("BLOQUE", 300, 10L, 500).accepte());
    }
}
