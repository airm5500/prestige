package rest.service.ticketmonnaie;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Coherence des regles du ticket monnaie (lot 1 de l'analyse du 02/12/2026) : 10 000 cas tires au hasard avec une
 * graine fixe, et pour chacun les regles qui doivent toujours tenir.
 * <ul>
 * <li>ticket = due - remise ; 0 &lt; ticket &lt;= due ; remise &lt;= due ; jamais de negatif ;</li>
 * <li>approbation exigee si ticket &gt; plafond par ticket ou cumul + ticket &gt; plafond de session ;</li>
 * <li>plafond absent ou 0 : aucun ticket ;</li>
 * <li>solde apres = solde avant +/- montant ; solde = initial - utilisations - remboursements +/- corrections ;</li>
 * <li>utilisable = min(solde, reste a payer).</li>
 * </ul>
 */
class TicketMonnaieReglesCoherenceTest {

    private static final long GRAINE = 20261203L;
    private static final int CAS = 10_000;
    private static final int PLAFOND = 1_000;
    private static final int PLAFOND_SESSION = 5_000;

    /** montant au franc pres, petit, rond ou gros, selon le tirage */
    private static int montant(Random r) {
        switch (r.nextInt(4)) {
        case 0:
            return 1 + r.nextInt(999);
        case 1:
            return 25 * (1 + r.nextInt(400));
        case 2:
            return 5 * r.nextInt(2_000);
        default:
            return r.nextInt(2_000_000);
        }
    }

    @Test
    void leTicketVautLaMonnaieDueMoinsLaMonnaieRemise() {
        Random r = new Random(GRAINE);
        int acceptes = 0, approbations = 0, refus = 0;
        for (int k = 0; k < CAS; k++) {
            int part = montant(r);
            int recu = part + (r.nextInt(5) == 0 ? -r.nextInt(500) : montant(r) % 20_000);
            int due = recu - part;
            int remise = r.nextInt(6) == 0 ? due : (due <= 0 ? 0 : r.nextInt(due + 1));
            if (r.nextInt(25) == 0) {
                remise = due + 1 + r.nextInt(100);
            }
            if (r.nextInt(40) == 0) {
                remise = -1 - r.nextInt(50);
            }
            int cumul = r.nextInt(7_000);
            int plafond = r.nextInt(30) == 0 ? 0 : PLAFOND;
            TicketMonnaieRegles.Calcul c = TicketMonnaieRegles.calculer(part, recu, remise, plafond, PLAFOND_SESSION,
                    cumul);
            String cas = "cas " + k + " part " + part + " recu " + recu + " remise " + remise + " cumul " + cumul
                    + " plafond " + plafond;
            assertTrue(c.ticket >= 0, cas);
            assertTrue(c.monnaieDue >= 0, cas);
            if (due < 0) {
                assertEquals(TicketMonnaieRegles.REFUS_RECU_INSUFFISANT, c.refus, cas);
            } else if (remise < 0) {
                assertEquals(TicketMonnaieRegles.REFUS_REMISE_NEGATIVE, c.refus, cas);
            } else if (remise > due) {
                assertEquals(TicketMonnaieRegles.REFUS_REMISE_SUPERIEURE, c.refus, cas);
            } else if (remise == due) {
                assertEquals(TicketMonnaieRegles.REFUS_SANS_TICKET, c.refus, cas);
                assertEquals(0, c.ticket, cas);
            } else if (plafond == 0) {
                assertEquals(TicketMonnaieRegles.REFUS_PLAFOND_ABSENT, c.refus, cas);
            } else {
                assertNull(c.refus, cas);
                assertEquals(due - remise, c.ticket, cas);
                assertTrue(c.ticket > 0 && c.ticket <= due, cas);
                assertEquals(due, c.monnaieDue, cas);
                assertEquals(c.ticket > PLAFOND || cumul + c.ticket > PLAFOND_SESSION, c.approbationRequise, cas);
                acceptes++;
                approbations += c.approbationRequise ? 1 : 0;
            }
            refus += c.accepte() ? 0 : 1;
        }
        // jeu d'essai varie : chaque branche est vraiment exercee
        assertTrue(acceptes > 1_000 && approbations > 200 && refus > 1_000,
                "acceptes " + acceptes + " approbations " + approbations + " refus " + refus);
    }

    @Test
    void casLimites() {
        // exemple du cahier : part 7 650, recu 10 000, remise 1 000 : ticket 1 350, au-dela du plafond de 1 000
        TicketMonnaieRegles.Calcul c = TicketMonnaieRegles.calculer(7_650, 10_000, 1_000, PLAFOND, PLAFOND_SESSION, 0);
        assertEquals(2_350, c.monnaieDue);
        assertEquals(1_350, c.ticket);
        assertTrue(c.approbationRequise);
        // 1 000 tout juste : pas d'approbation ; 1 005 : approbation
        assertFalse(TicketMonnaieRegles.calculer(9_000, 10_000, 0, PLAFOND, PLAFOND_SESSION, 0).approbationRequise);
        assertTrue(TicketMonnaieRegles.calculer(8_995, 10_000, 0, PLAFOND, PLAFOND_SESSION, 0).approbationRequise);
        // session : 4 650 + 350 = 5 000 tout juste ; 4 655 + 350 depasse
        assertFalse(TicketMonnaieRegles.calculer(9_650, 10_000, 0, PLAFOND, PLAFOND_SESSION, 4_650).approbationRequise);
        assertTrue(TicketMonnaieRegles.calculer(9_650, 10_000, 0, PLAFOND, PLAFOND_SESSION, 4_655).approbationRequise);
        // du 0 (recu = part) : rien a rendre, pas de ticket ; tout conserve
        assertEquals(TicketMonnaieRegles.REFUS_SANS_TICKET,
                TicketMonnaieRegles.calculer(5_000, 5_000, 0, PLAFOND, PLAFOND_SESSION, 0).refus);
        assertEquals(350, TicketMonnaieRegles.calculer(9_650, 10_000, 0, PLAFOND, PLAFOND_SESSION, 0).ticket);
        // part client 0 (tout pris en charge) : la monnaie due est le recu
        assertEquals(500, TicketMonnaieRegles.calculer(0, 500, 0, PLAFOND, PLAFOND_SESSION, 0).ticket);
        // gros montants : pas de debordement
        assertTrue(TicketMonnaieRegles.calculer(0, Integer.MAX_VALUE, 0, PLAFOND, PLAFOND_SESSION,
                Integer.MAX_VALUE).approbationRequise);
    }

    @Test
    void unRecuAberrantEstRefuse() {
        // 10 000 F de monnaie due ou plus : erreur de frappe (code-barres dans le champ) ; en dessous : accepte
        Random r = new Random(GRAINE + 3);
        for (int k = 0; k < CAS; k++) {
            long part = r.nextInt(500_000);
            long recu = part + (r.nextInt(3) == 0 ? r.nextInt(2_000_000_000) : r.nextInt(20_000));
            assertEquals(recu - part >= 10_000, TicketMonnaieRegles.recuAberrant(recu - part),
                    "part " + part + " recu " + recu);
        }
        assertFalse(TicketMonnaieRegles.recuAberrant(9_995));
        assertTrue(TicketMonnaieRegles.recuAberrant(10_000));
        assertTrue(TicketMonnaieRegles.recuAberrant(2_008_005_347L));
    }

    @Test
    void lesParametresSontLusStrictement() {
        assertEquals(0, TicketMonnaieRegles.plafond(null));
        assertEquals(0, TicketMonnaieRegles.plafond(""));
        assertEquals(0, TicketMonnaieRegles.plafond("abc"));
        assertEquals(0, TicketMonnaieRegles.plafond("-5"));
        assertEquals(0, TicketMonnaieRegles.plafond("1000.5"));
        assertEquals(1_000, TicketMonnaieRegles.plafond(" 1000 "));
        assertFalse(TicketMonnaieRegles.actif(null));
        assertFalse(TicketMonnaieRegles.actif("0"));
        assertFalse(TicketMonnaieRegles.actif("true"));
        assertFalse(TicketMonnaieRegles.actif(""));
        assertTrue(TicketMonnaieRegles.actif("1"));
    }

    @Test
    void leSoldeSuitLesMouvementsEtNeDevientJamaisNegatif() {
        Random r = new Random(GRAINE + 1);
        int refusSolde = 0, refusPlafond = 0;
        for (int k = 0; k < CAS; k++) {
            int initial = 5 * (1 + r.nextInt(400));
            int solde = initial;
            int utilise = 0, rembourse = 0, corrige = 0;
            List<String> trace = new ArrayList<>();
            int n = 1 + r.nextInt(8);
            for (int i = 0; i < n; i++) {
                int choix = r.nextInt(4);
                int m = r.nextInt(10) == 0 ? 0 : 1 + r.nextInt(initial + 50);
                int sens = choix == 3 ? (r.nextBoolean() ? 1 : -1) : (choix == 2 ? 1 : -1);
                trace.add(choix + ":" + sens * m);
                long attendu = (long) solde + (long) sens * m;
                if (m <= 0) {
                    final int s = solde, mm = m, se = sens;
                    assertThrows(IllegalArgumentException.class,
                            () -> TicketMonnaieRegles.appliquer(s, initial, mm, se));
                    continue;
                }
                if (attendu < 0 || attendu > initial) {
                    final int s = solde, mm = m, se = sens;
                    IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                            () -> TicketMonnaieRegles.appliquer(s, initial, mm, se), "suite " + trace);
                    if (attendu < 0) {
                        assertEquals(TicketMonnaieRegles.REFUS_SOLDE_INSUFFISANT, e.getMessage());
                        refusSolde++;
                    } else {
                        refusPlafond++;
                    }
                    continue;
                }
                int apres = TicketMonnaieRegles.appliquer(solde, initial, m, sens);
                assertEquals(attendu, apres, "suite " + trace);
                solde = apres;
                if (choix == 0) {
                    utilise += m;
                } else if (choix == 1) {
                    rembourse += m;
                } else {
                    // choix 2 : annulation d'une utilisation (credit) ; choix 3 : correction
                    corrige += sens * m;
                }
                assertTrue(solde >= 0 && solde <= initial, "suite " + trace);
                assertEquals(initial - utilise - rembourse + corrige, solde, "suite " + trace);
            }
        }
        assertTrue(refusSolde > 100 && refusPlafond > 100, "refus solde " + refusSolde + " plafond " + refusPlafond);
    }

    @Test
    void lUtilisableNeDepassePasLeSoldeNiLeReste() {
        Random r = new Random(GRAINE + 2);
        for (int k = 0; k < CAS; k++) {
            int solde = r.nextInt(5) == 0 ? 0 : r.nextInt(3_000);
            int reste = r.nextInt(5) == 0 ? 0 : r.nextInt(10_000);
            int u = TicketMonnaieRegles.utilisable(solde, reste);
            assertEquals(Math.min(solde, reste), u, "solde " + solde + " reste " + reste);
            assertTrue(u >= 0 && u <= solde && u <= reste);
            // somme des modes = net : ticket + autre mode = reste
            assertEquals(reste, u + (reste - u));
        }
        assertEquals(0, TicketMonnaieRegles.utilisable(-5, 100));
    }

    /**
     * Lot 4 : suites de remboursements partiels tires au hasard. Le solde n'est jamais negatif, la somme des
     * remboursements ne depasse jamais l'initial, solde = initial - remboursements, et le ticket passe SOLDE a 0.
     * Approbation : plafond absent ou 0 = toujours ; sinon au-dela du plafond seulement.
     */
    @Test
    void lesRemboursementsPartielsNeRendentJamaisLeSoldeNegatif() {
        Random r = new Random(GRAINE + 3);
        int refusDepasse = 0, refusMontant = 0, refusStatut = 0, soldes = 0, approbations = 0;
        for (int k = 0; k < CAS / 10; k++) {
            int initial = 1 + r.nextInt(r.nextBoolean() ? 1_000 : 20_000);
            int plafond = r.nextInt(4) == 0 ? 0 : 25 * r.nextInt(80);
            int solde = initial, rembourse = 0;
            String statut = "EN_COURS";
            StringBuilder trace = new StringBuilder("initial " + initial + " plafond " + plafond + " :");
            for (int pas = 0; pas < 12; pas++) {
                Long m;
                switch (r.nextInt(6)) {
                case 0:
                    m = (long) solde;
                    break;
                case 1:
                    m = (long) solde + 1 + r.nextInt(500);
                    break;
                case 2:
                    m = r.nextInt(3) == 0 ? null : (long) -r.nextInt(100);
                    break;
                default:
                    m = (long) 1 + r.nextInt(Math.max(solde, 1));
                }
                trace.append(' ').append(m);
                TicketMonnaieRegles.Remboursement rb = TicketMonnaieRegles.rembourser(statut, solde, m, plafond);
                if (!"EN_COURS".equals(statut)) {
                    assertFalse(rb.accepte(), trace.toString());
                    assertTrue(rb.refus.startsWith(TicketMonnaieRegles.REFUS_STATUT), trace.toString());
                    refusStatut++;
                    continue;
                }
                if (m == null || m <= 0) {
                    assertEquals(TicketMonnaieRegles.REFUS_MONTANT, rb.refus, trace.toString());
                    refusMontant++;
                    continue;
                }
                if (m > solde) {
                    assertTrue(rb.refus != null && rb.refus.startsWith(TicketMonnaieRegles.REFUS_SOLDE_DEPASSE),
                            trace.toString());
                    assertEquals(solde, rb.soldeApres);
                    refusDepasse++;
                    continue;
                }
                assertNull(rb.refus, trace.toString());
                assertEquals(plafond <= 0 || m > plafond, rb.approbationRequise, trace.toString());
                if (rb.approbationRequise) {
                    approbations++;
                }
                assertEquals(TicketMonnaieRegles.appliquer(solde, initial, m.intValue(), -1), rb.soldeApres);
                solde = rb.soldeApres;
                rembourse += m;
                if (solde == 0) {
                    statut = "SOLDE";
                    soldes++;
                }
                assertTrue(solde >= 0 && rembourse <= initial, trace.toString());
                assertEquals(initial - rembourse, solde, trace.toString());
            }
        }
        assertTrue(refusDepasse > 100 && refusMontant > 50 && refusStatut > 100 && soldes > 100 && approbations > 100,
                refusDepasse + " " + refusMontant + " " + refusStatut + " " + soldes + " " + approbations);
        for (String st : new String[] { "SOLDE", "ANNULE", "BLOQUE" }) {
            assertFalse(TicketMonnaieRegles.rembourser(st, 500, 100L, 1_000).accepte(), st);
        }
        assertFalse(TicketMonnaieRegles.rembourser("EN_COURS", 500, 0L, 1_000).accepte());
        assertTrue(TicketMonnaieRegles.rembourser("EN_COURS", 500, 500L, 1_000).accepte());
        assertFalse(TicketMonnaieRegles.rembourser("EN_COURS", 500, 1_000L, 0).approbationRequise
                && TicketMonnaieRegles.rembourser("EN_COURS", 500, 1_000L, 0).accepte());
        assertTrue(TicketMonnaieRegles.rembourser("EN_COURS", 500, 300L, 0).approbationRequise);
        assertFalse(TicketMonnaieRegles.rembourser("EN_COURS", 500, 300L, 300).approbationRequise);
        assertTrue(TicketMonnaieRegles.rembourser("EN_COURS", 500, 301L, 300).approbationRequise);
    }
}
