package rest.service.ticket;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Ticket monnaie sur une vente assurance liee (lot 3b, D13) : sur le ticket client combine, la ligne « Monnaie » cede
 * la place a « Monnaie remise », « Monnaie restant due » et « Ticket monnaie n° », lues dans le ticket monnaie (jamais
 * verse - net) ; sans ticket, la ligne « Monnaie » est celle d'aujourd'hui. Les tickets propres a chaque vente liee ne
 * portent ni verse ni monnaie, ni le numero du ticket monnaie.
 */
class TicketCombineTicketMonnaieCoherenceTest {

    private static List<ConversionTicket.Article> articles(Random r, String prefixe) {
        int n = 1 + r.nextInt(4);
        List<ConversionTicket.Article> l = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            int q = 1 + r.nextInt(3);
            int pu = 50 + r.nextInt(20_000);
            l.add(new ConversionTicket.Article(prefixe + " " + i, q, pu, pu * q, "", Collections.emptyList()));
        }
        return l;
    }

    private static int somme(List<ConversionTicket.Article> l) {
        return l.stream().mapToInt(a -> a.montant).sum();
    }

    private static int nombre(String ligne) {
        String v = ligne.split(";", -1)[1].replaceAll("\\D", "");
        return v.isEmpty() ? -1 : Integer.parseInt(v);
    }

    private static List<String> commencant(List<String> l, String debut) {
        return l.stream().filter(x -> x.trim().startsWith(debut)).collect(Collectors.toList());
    }

    @Test
    @DisplayName("Coherence : 3 000 tickets combines, avec ou sans ticket monnaie, la monnaie imprimee une seule fois")
    void monnaieDuTicketCombine() {
        Random r = new Random(20261203L);
        for (int cas = 0; cas < 3_000; cas++) {
            String ici = "cas " + cas;
            TicketCombine.Entree e = new TicketCombine.Entree();
            e.refVo = "VO-" + cas;
            e.refVno = "VNO-" + cas;
            e.articlesVo = articles(r, "ASSUR");
            e.articlesVno = articles(r, "COMPT");
            e.totalVo = somme(e.articlesVo);
            e.totalVno = somme(e.articlesVno);
            int part = e.totalVo * new int[] { 0, 20, 30, 100 }[r.nextInt(4)] / 100;
            e.tiersPayants = Collections.singletonList(new String[] { "ORG", "70", String.valueOf(e.totalVo - part) });
            e.partClientVo = part;
            e.netVno = e.totalVno;
            e.modeReglement = "Espèces";
            int net = e.partClientVo + e.netVno;
            int due = r.nextInt(4) == 0 ? 0 : 5 * (1 + r.nextInt(400));
            e.verse = net + due;
            e.monnaie = due;
            boolean avecTicket = due > 0 && r.nextBoolean();
            int remise = 0, restant = 0;
            if (avecTicket) {
                remise = r.nextInt(3) == 0 ? 0 : 1000 * r.nextInt(1 + due / 1000);
                restant = due - remise;
                if (restant == 0) {
                    restant = 5;
                    remise = due - 5;
                }
                e.ticketMonnaie = "TM2612030" + String.format("%03d", cas % 1000);
                e.monnaieRemise = remise;
                e.monnaieRestantDue = restant;
            }
            List<String> st = TicketCombine.construire(e).subtotal;
            assertEquals(1, commencant(st, "Montant Versé").size(), ici);
            assertEquals(e.verse, nombre(commencant(st, "Montant Versé").get(0)), ici);
            if (avecTicket) {
                assertTrue(commencant(st, "Monnaie:").isEmpty(), ici + " : plus de « Monnaie »");
                assertEquals(1, commencant(st, "Monnaie remise").size(), ici);
                assertEquals(remise, nombre(commencant(st, "Monnaie remise").get(0)), ici);
                assertEquals(restant, nombre(commencant(st, "Monnaie restant due").get(0)), ici);
                assertTrue(commencant(st, "Ticket monnaie n°").get(0).contains(e.ticketMonnaie), ici);
                assertEquals(due, remise + restant, ici + " : remise + restant due = monnaie due");
            } else {
                assertEquals(1, commencant(st, "Monnaie:").size(), ici);
                assertEquals(due, nombre(commencant(st, "Monnaie:").get(0)), ici);
                assertTrue(commencant(st, "Monnaie remise").isEmpty() && commencant(st, "Ticket monnaie").isEmpty(),
                        ici);
            }
            // aucun montant negatif imprime
            st.stream().filter(l -> l.contains("F CFA")).forEach(l -> assertFalse(l.contains("-"), ici + " " + l));
        }
    }

    @Test
    @DisplayName("Ticket propre a une vente liee : ni verse, ni monnaie, ni numero de ticket monnaie")
    void ticketPropreSansMonnaie() {
        List<String> lignes = new ArrayList<>();
        lignes.add("Net à payer: ;     1 205; F CFA;1");
        lignes.add("Règlement: ;     Espèces; ;0");
        lignes.add("Montant Versé: ;     2 000; F CFA;0");
        lignes.add("Monnaie remise: ;     500; F CFA;1");
        lignes.add("Monnaie restant due: ;     295; F CFA;1");
        lignes.add("Ticket monnaie n°: ;     TM2612030001; ;0");
        List<String> r = MonnaieVenteLiee.sansMonnaie(lignes, "VNO-1");
        String t = String.join("\n", r);
        assertFalse(t.contains("Versé") || t.contains("Monnaie") || t.contains("TM2612030001"), t);
        assertTrue(t.contains("Net à payer"), t);
    }
}
