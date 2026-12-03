package rest.service.ticketmonnaie;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;
import rest.service.ticketmonnaie.TicketMonnaieListe.Filtre;
import rest.service.ticketmonnaie.TicketMonnaieListe.Ligne;
import rest.service.ticketmonnaie.TicketMonnaieListe.Mouvement;

/**
 * Coherence de la liste du menu « Tickets monnaie » (lot 5) : 2 000 jeux tires au hasard avec une graine fixe.
 * <ul>
 * <li>total du filtre = somme des mouvements retenus par le filtre, recalculee a part ;</li>
 * <li>un ticket figure au plus une fois ; l'initial et le solde ne sont comptes qu'une fois par ticket ;</li>
 * <li>REGLEMENT et HORS_REGLEMENT ne retiennent que les tickets qui ont un mouvement de leur nature ;</li>
 * <li>TOUS (par mouvement) = tickets ayant au moins un mouvement ; par date de creation = tous les tickets ;</li>
 * <li>exemple du cahier : 2 000 ; 800 utilises ; 500 rembourses ; solde 700 : present dans les deux filtres.</li>
 * </ul>
 */
class TicketMonnaieListeCoherenceTest {

    private static final long GRAINE = 20261205L;
    private static final String[] TYPES = { "CREATION", "UTILISATION", "REMBOURSEMENT", "CORRECTION", "ANNULATION" };

    @Test
    void lesTotauxDeChaqueFiltreSontLaSommeDeSesMouvements() {
        Random r = new Random(GRAINE);
        int retenusR = 0, retenusH = 0;
        for (int k = 0; k < 2_000; k++) {
            Map<String, int[]> tickets = new LinkedHashMap<>();
            int nb = r.nextInt(12);
            for (int i = 0; i < nb; i++) {
                int initial = 1 + r.nextInt(3_000);
                tickets.put("t" + i, new int[] { initial, r.nextInt(initial + 1) });
            }
            List<Mouvement> mvts = new ArrayList<>();
            int nm = r.nextInt(30);
            for (int i = 0; i < nm; i++) {
                String id = nb == 0 || r.nextInt(15) == 0 ? "inconnu" : "t" + r.nextInt(nb);
                String type = TYPES[r.nextInt(TYPES.length)];
                mvts.add(new Mouvement(id, type, 1 + r.nextInt(1_500), r.nextBoolean() ? 1 : -1));
            }
            for (Filtre f : Filtre.values()) {
                for (boolean parMouvement : new boolean[] { true, false }) {
                    List<Ligne> l = TicketMonnaieListe.lignes(tickets, mvts, f, parMouvement);
                    TicketMonnaieListe.Totaux t = TicketMonnaieListe.totaux(l);
                    Set<String> vus = new HashSet<>();
                    long initial = 0, solde = 0;
                    for (Ligne x : l) {
                        assertTrue(vus.add(x.ticketId), "ticket en double");
                        initial += tickets.get(x.ticketId)[0];
                        solde += tickets.get(x.ticketId)[1];
                    }
                    assertEquals(initial, t.initial, "initial une fois par ticket");
                    assertEquals(solde, t.solde);
                    assertEquals(l.size(), t.nombre);
                    // recalcul a part, depuis les mouvements bruts
                    Set<String> attendus = new HashSet<>();
                    long somme = 0;
                    for (Mouvement m : mvts) {
                        if (!tickets.containsKey(m.ticketId)) {
                            continue;
                        }
                        boolean garde = f == Filtre.TOUS || (f == Filtre.REGLEMENT ? "UTILISATION".equals(m.type)
                                : "REMBOURSEMENT".equals(m.type) || "CORRECTION".equals(m.type));
                        if (!garde) {
                            continue;
                        }
                        attendus.add(m.ticketId);
                        if (f == Filtre.TOUS) {
                            somme += "UTILISATION".equals(m.type) || "REMBOURSEMENT".equals(m.type) ? m.montant
                                    : "CORRECTION".equals(m.type) ? -m.sens * m.montant : 0;
                        } else {
                            somme += "CORRECTION".equals(m.type) ? m.sens * m.montant : m.montant;
                        }
                    }
                    if (f == Filtre.TOUS && !parMouvement) {
                        // par date de creation, tous les tickets figurent ; les sans mouvement comptent 0
                        assertEquals(tickets.keySet(), vus);
                    } else {
                        assertEquals(attendus, vus, f + " " + parMouvement);
                    }
                    assertEquals(somme, t.montantFiltre, f + " " + parMouvement);
                    if (f == Filtre.REGLEMENT) {
                        retenusR += l.size();
                    } else if (f == Filtre.HORS_REGLEMENT) {
                        retenusH += l.size();
                    }
                }
            }
        }
        assertTrue(retenusR > 1_000 && retenusH > 1_000, retenusR + " " + retenusH);
    }

    @Test
    void lExempleDuCahierFigureDansLesDeuxFiltresSansDoublerLInitial() {
        Map<String, int[]> tickets = new LinkedHashMap<>();
        tickets.put("T", new int[] { 2_000, 700 });
        List<Mouvement> mvts = new ArrayList<>();
        mvts.add(new Mouvement("T", "CREATION", 2_000, 1));
        mvts.add(new Mouvement("T", "UTILISATION", 800, -1));
        mvts.add(new Mouvement("T", "REMBOURSEMENT", 500, -1));
        TicketMonnaieListe.Totaux r = TicketMonnaieListe
                .totaux(TicketMonnaieListe.lignes(tickets, mvts, Filtre.REGLEMENT, true));
        TicketMonnaieListe.Totaux h = TicketMonnaieListe
                .totaux(TicketMonnaieListe.lignes(tickets, mvts, Filtre.HORS_REGLEMENT, true));
        TicketMonnaieListe.Totaux t = TicketMonnaieListe
                .totaux(TicketMonnaieListe.lignes(tickets, mvts, Filtre.TOUS, true));
        assertEquals(800, r.montantFiltre);
        assertEquals(500, h.montantFiltre);
        assertEquals(1, r.nombre);
        assertEquals(1, h.nombre);
        assertEquals(2_000, t.initial);
        assertEquals(1_300, t.montantFiltre);
        assertEquals(700, t.solde);
        assertEquals(Filtre.TOUS, Filtre.lire("n'importe quoi"));
        assertEquals(Filtre.REGLEMENT, Filtre.lire(" reglement "));
    }
}
