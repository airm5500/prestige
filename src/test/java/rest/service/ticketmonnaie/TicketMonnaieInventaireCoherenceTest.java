package rest.service.ticketmonnaie;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import rest.service.ticketmonnaie.TicketMonnaieInventaire.Alerte;
import rest.service.ticketmonnaie.TicketMonnaieInventaire.Ligne;
import rest.service.ticketmonnaie.TicketMonnaieInventaire.Mouvement;
import rest.service.ticketmonnaie.TicketMonnaieInventaire.Resultat;
import rest.service.ticketmonnaie.TicketMonnaieInventaire.Ticket;

/**
 * Coherence de l'inventaire des tickets monnaie (lot 5b), sur 2 000 sequences tirees au hasard avec une graine fixe :
 * <ul>
 * <li>encours = somme des soldes des lignes = encours precedent + crees - utilises - rembourses ± corrections -
 * annulations ;</li>
 * <li>solde de chaque ligne = somme de ses mouvements jusqu'a l'arrete, recalculee a part ; aucun ticket solde ni cree
 * apres l'arrete ;</li>
 * <li>un inventaire suivant repart du precedent (encours precedent = encours de l'inventaire precedent) ;</li>
 * <li>un inventaire ne change pas quand des mouvements arrivent apres son arrete ;</li>
 * <li>alertes de plafond et de solde incoherent exactement sur les tickets concernes.</li>
 * </ul>
 */
class TicketMonnaieInventaireCoherenceTest {

    private static final long GRAINE = 20261203L;
    private static final String[] TYPES_DEBIT = { "UTILISATION", "REMBOURSEMENT", "ANNULATION" };

    /** Jeu tire au hasard : tickets, mouvements valides (solde jamais negatif), quelques soldes faux. */
    private static final class Jeu {

        final List<Ticket> tickets = new ArrayList<>();
        final List<Mouvement> mvts = new ArrayList<>();
        final Set<String> faux = new HashSet<>();
        final Map<String, Integer> initial = new HashMap<>();
    }

    private static Jeu tirer(Random r, int nbTickets, long horizon) {
        Jeu j = new Jeu();
        for (int i = 0; i < nbTickets; i++) {
            String id = "t" + i;
            int initial = 5 * (1 + r.nextInt(400));
            long cree = (long) (r.nextDouble() * horizon);
            String caissier = "c" + r.nextInt(4);
            List<Mouvement> m = new ArrayList<>();
            m.add(new Mouvement(id, "CREATION", initial, 1, cree));
            int solde = initial;
            long t = cree;
            int nb = r.nextInt(5);
            for (int k = 0; k < nb; k++) {
                t += 1 + (long) (r.nextDouble() * horizon / 4);
                if (r.nextInt(5) == 0) {
                    // correction : credit ou debit, jamais sous zero
                    int sens = solde == 0 || r.nextBoolean() ? 1 : -1;
                    int mt = sens > 0 ? 1 + r.nextInt(500) : 1 + r.nextInt(solde);
                    m.add(new Mouvement(id, "CORRECTION", mt, sens, t));
                    solde += sens * mt;
                } else if (solde > 0) {
                    String type = TYPES_DEBIT[r.nextInt(TYPES_DEBIT.length)];
                    int mt = r.nextInt(3) == 0 ? solde : 1 + r.nextInt(solde);
                    m.add(new Mouvement(id, type, mt, -1, t));
                    solde -= mt;
                }
            }
            boolean faux = r.nextInt(20) == 0;
            if (faux) {
                j.faux.add(id);
            }
            j.tickets.add(new Ticket(id, String.format("TM%05d", i), initial, faux ? solde + 5 : solde,
                    r.nextInt(10) == 0, r.nextInt(30) == 0, caissier, cree));
            j.mvts.addAll(m);
            j.initial.put(id, initial);
        }
        // ordre quelconque : le calcul ne doit pas dependre de l'ordre de lecture
        java.util.Collections.shuffle(j.mvts, r);
        return j;
    }

    @Test
    void lEncoursEstLaSommeDesLignesEtRepartDeLInventairePrecedent() {
        Random r = new Random(GRAINE);
        long horizon = 1_000_000L;
        int avecLignes = 0, avecPrecedent = 0, alertesFaux = 0;
        for (int k = 0; k < 2_000; k++) {
            Jeu j = tirer(r, r.nextInt(15), horizon);
            int plafond = r.nextInt(4) == 0 ? 0 : 5 * r.nextInt(400);
            long t1 = (long) (r.nextDouble() * horizon * 1.2);
            long t2 = t1 + (long) (r.nextDouble() * horizon);
            Resultat a = TicketMonnaieInventaire.calculer(j.tickets, j.mvts, Long.MIN_VALUE, t1, plafond);
            Resultat b = TicketMonnaieInventaire.calculer(j.tickets, j.mvts, t1, t2, plafond);
            Resultat b0 = TicketMonnaieInventaire.calculer(j.tickets, j.mvts, Long.MIN_VALUE, t2, plafond);
            for (Resultat x : new Resultat[] { a, b, b0 }) {
                assertEquals(x.lignes.stream().mapToLong(l -> l.solde).sum(), x.encours, "encours = somme des lignes");
                assertEquals(x.encours, x.encoursCalcule(), "encours = precedent + mouvements de la periode");
            }
            assertEquals(0, a.encoursPrecedent, "premier inventaire : rien avant");
            assertEquals(a.encours, b.encoursPrecedent, "l'inventaire suivant repart du precedent");
            assertEquals(b0.encours, b.encours, "l'encours ne depend pas de l'inventaire precedent");
            // recalcul a part du solde a l'arrete t2
            Map<String, Long> attendu = new HashMap<>();
            for (Mouvement m : j.mvts) {
                if (m.le <= t2) {
                    attendu.merge(m.ticketId, (long) m.sens * m.montant, Long::sum);
                }
            }
            Set<String> vus = new HashSet<>();
            String avant = "";
            for (Ligne l : b.lignes) {
                assertTrue(vus.add(l.ticketId), "ticket en double");
                assertTrue(l.numero.compareTo(avant) > 0, "lignes triees par numero");
                avant = l.numero;
                assertTrue(l.solde > 0, "aucun ticket solde dans l'inventaire");
                assertTrue(l.creeLe <= t2, "aucun ticket cree apres l'arrete");
                assertEquals(attendu.get(l.ticketId).longValue(), l.solde);
                assertTrue(l.solde <= j.initial.get(l.ticketId) + 500L * 5);
            }
            Set<String> enCours = attendu.entrySet().stream().filter(e -> e.getValue() > 0).map(Map.Entry::getKey)
                    .collect(Collectors.toSet());
            assertEquals(enCours, vus, "tous les tickets en cours, et eux seuls");
            // alertes exactes sur les lignes
            for (Ligne l : b.lignes) {
                Ticket t = j.tickets.stream().filter(x -> x.id.equals(l.ticketId)).findFirst().get();
                assertEquals(plafond > 0 && t.initial > plafond,
                        l.alertes.contains(TicketMonnaieInventaire.ALERTE_PLAFOND));
                assertEquals(j.faux.contains(t.id),
                        l.alertes.contains(TicketMonnaieInventaire.ALERTE_SOLDE_INCOHERENT));
                assertEquals(t.approuve, l.alertes.contains(TicketMonnaieInventaire.ALERTE_APPROUVE));
                if (j.faux.contains(t.id)) {
                    alertesFaux++;
                }
            }
            // un inventaire ne change pas quand des mouvements arrivent apres son arrete
            List<Mouvement> plus = new ArrayList<>(j.mvts);
            for (Ligne l : b.lignes) {
                plus.add(new Mouvement(l.ticketId, "UTILISATION", l.solde, -1, t2 + 1 + r.nextInt(1000)));
            }
            Resultat apres = TicketMonnaieInventaire.calculer(j.tickets, plus, t1, t2, plafond);
            assertEquals(b.encours, apres.encours);
            assertEquals(b.lignes.stream().map(l -> l.numero + "=" + l.solde).collect(Collectors.toList()),
                    apres.lignes.stream().map(l -> l.numero + "=" + l.solde).collect(Collectors.toList()));
            if (!b.lignes.isEmpty()) {
                avecLignes++;
            }
            if (b.encoursPrecedent > 0) {
                avecPrecedent++;
            }
        }
        assertTrue(avecLignes > 1_000 && avecPrecedent > 500 && alertesFaux > 50,
                avecLignes + " " + avecPrecedent + " " + alertesFaux);
    }

    @Test
    void inventaireVideEtTicketSoldeExclu() {
        List<Ticket> t = new ArrayList<>();
        List<Mouvement> m = new ArrayList<>();
        Resultat vide = TicketMonnaieInventaire.calculer(t, m, Long.MIN_VALUE, 1_000, 1_000);
        assertEquals(0, vide.encours);
        assertTrue(vide.lignes.isEmpty() && vide.alertes.isEmpty());
        // T1 2 000 : 800 utilises, 500 rembourses -> 700 ; T2 600 rembourse en entier ; T3 cree apres l'arrete
        t.add(new Ticket("1", "TM1", 2_000, 700, false, false, "c", 100));
        t.add(new Ticket("2", "TM2", 600, 0, false, false, "c", 200));
        t.add(new Ticket("3", "TM3", 450, 450, false, false, "c", 5_000));
        m.add(new Mouvement("1", "CREATION", 2_000, 1, 100));
        m.add(new Mouvement("1", "UTILISATION", 800, -1, 300));
        m.add(new Mouvement("1", "REMBOURSEMENT", 500, -1, 400));
        m.add(new Mouvement("2", "CREATION", 600, 1, 200));
        m.add(new Mouvement("2", "REMBOURSEMENT", 600, -1, 250));
        m.add(new Mouvement("3", "CREATION", 450, 1, 5_000));
        Resultat r = TicketMonnaieInventaire.calculer(t, m, Long.MIN_VALUE, 1_000, 1_000);
        assertEquals(1, r.lignes.size());
        assertEquals("TM1", r.lignes.get(0).numero);
        assertEquals(700, r.encours);
        assertEquals(2_600, r.creations);
        assertEquals(800, r.utilisations);
        assertEquals(1_100, r.remboursements);
        // T1 : au-dessus du plafond de 1 000, et rembourse 300 ms apres sa creation
        assertEquals(List.of(TicketMonnaieInventaire.ALERTE_PLAFOND, TicketMonnaieInventaire.ALERTE_REMBOURSE_VITE),
                r.lignes.get(0).alertes);
        // T2 solde reste signale (rembourse 50 ms apres sa creation), meme hors inventaire
        assertTrue(r.alertes.stream()
                .anyMatch(a -> a.type.equals(TicketMonnaieInventaire.ALERTE_REMBOURSE_VITE) && a.sujet.equals("TM2")));
        assertFalse(r.alertes.stream().anyMatch(a -> a.sujet.equals("TM3")), "T3, cree apres l'arrete, est ignore");
    }

    @Test
    void caissierHorsDeLOrdinaire() {
        List<Ticket> t = new ArrayList<>();
        // a : 10 tickets de 300 ; b et c : 2 tickets de 300 chacun -> a au-dela du double de la moyenne des autres
        for (int i = 0; i < 10; i++) {
            t.add(new Ticket("a" + i, "A" + i, 300, 300, false, false, "a", 10 + i));
        }
        for (int i = 0; i < 2; i++) {
            t.add(new Ticket("b" + i, "B" + i, 300, 300, false, false, "b", 10 + i));
            t.add(new Ticket("c" + i, "C" + i, 300, 300, false, false, "c", 10 + i));
        }
        List<Alerte> l = TicketMonnaieInventaire.caissiers(t, 0, 1_000);
        assertEquals(1, l.size());
        assertEquals("a", l.get(0).sujet);
        // hors periode : rien
        assertTrue(TicketMonnaieInventaire.caissiers(t, 100, 1_000).isEmpty());
        // un seul caissier : pas de comparaison
        assertTrue(TicketMonnaieInventaire.caissiers(t.subList(0, 10), 0, 1_000).isEmpty());
        // egalite exacte au double : pas d'alerte (a : 4 tickets x 300 = 1 200 ... sous le minimum de 5)
        List<Ticket> e = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            e.add(new Ticket("x" + i, "X" + i, 100, 100, false, false, "x", 10));
        }
        for (int i = 0; i < 3; i++) {
            e.add(new Ticket("y" + i, "Y" + i, 100, 100, false, false, "y", 10));
        }
        assertTrue(TicketMonnaieInventaire.caissiers(e, 0, 1_000).isEmpty(), "6 = 2 x 3 : pas au-dela du double");
        e.add(new Ticket("x6", "X6", 100, 100, false, false, "x", 10));
        assertEquals(1, TicketMonnaieInventaire.caissiers(e, 0, 1_000).size(), "7 > 2 x 3");
    }
}
