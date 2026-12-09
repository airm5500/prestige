package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import rest.service.ticket.ModeleTicket;
import rest.service.ticket.ReglagesTicket;
import rest.service.ticket.TicketDocument;

/**
 * Support du 09/12 (moaye) : un ticket decoupe en plusieurs (40 lignes par ticket) porte « Page 1/3 », « Page 2/3 », «
 * Page 3/3 » sous son titre ; un ticket seul n'en porte pas. Regles : numeros de 1 a N dans l'ordre, N identique sur
 * chaque ticket et egal au nombre de tickets, une seule mention par ticket. Tirages au hasard, graine fixe.
 */
class NumeroPageTicketTest {

    private static final List<ModeleTicket> VENTES = Arrays.asList(ModeleTicket.VENTE, ModeleTicket.VENTE_CARNET,
            ModeleTicket.VENTE_ASSURANCE, ModeleTicket.VENTE_DEPOT);

    private static List<String> mentions(ImpressionServiceImpl imp) {
        TicketDocument d = imp.documentNouveau();
        TicketDocument.Bloc titre = d.existant(TicketDocument.TITRE);
        List<String> l = new ArrayList<>();
        if (titre != null) {
            for (TicketDocument.Element e : titre.elements) {
                if (e.a != null && e.a.startsWith("Page ")) {
                    l.add(e.a);
                }
            }
        }
        return l;
    }

    private static List<String> lignes(int n) {
        List<String> l = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            l.add("1; *;PRODUIT " + i + ";1.000;1.000");
        }
        return l;
    }

    @Test
    void chaqueTicketDecoupePorteSonNumeroSurLeTotal() {
        Random r = new Random(9122026L);
        for (int k = 0; k < 1000; k++) {
            ModeleTicket m = VENTES.get(r.nextInt(VENTES.size()));
            int nbLignes = 41 + r.nextInt(400);
            int nbPages = nbLignes / 40 + 1;
            ImpressionServiceImpl imp = new ImpressionServiceImpl();
            imp.modeleNouveau(m, r.nextBoolean() ? 80 : 58, new ReglagesTicket(m));
            imp.setTitle("Ticket N° " + (1000 + k));
            imp.numeroterPages(nbPages);
            List<String> vus = new ArrayList<>();
            for (int p = 0; p < nbPages; p++) {
                imp.buildTicket(lignes(Math.min(40, nbLignes - 40 * p)), Collections.emptyList(),
                        Collections.emptyList(), Collections.emptyList(), Collections.emptyList(), "");
                List<String> mt = mentions(imp);
                assertEquals(1, mt.size(), m + " page " + (p + 1) + " : " + mt);
                vus.add(mt.get(0));
            }
            List<String> attendus = new ArrayList<>();
            for (int p = 1; p <= nbPages; p++) {
                attendus.add("Page " + p + "/" + nbPages);
            }
            assertEquals(attendus, vus, m + ", " + nbLignes + " lignes");
        }
    }

    @Test
    void unTicketSeulNePortePasDeNumero() {
        for (ModeleTicket m : VENTES) {
            for (int n : new int[] { 0, 1, 3, 40 }) {
                ImpressionServiceImpl imp = new ImpressionServiceImpl();
                imp.modeleNouveau(m, 80, new ReglagesTicket(m));
                imp.setTitle("Ticket N° 1");
                imp.buildTicket(lignes(n), Collections.emptyList(), Collections.emptyList(), Collections.emptyList(),
                        Collections.emptyList(), "");
                assertTrue(mentions(imp).isEmpty(), m + " " + n + " lignes : " + mentions(imp));
                assertEquals("", imp.pageTicket());
            }
        }
        /* annonce d'un seul ticket (cas des 40 lignes pile) : pas de « 1/1 » */
        ImpressionServiceImpl imp = new ImpressionServiceImpl();
        imp.modeleNouveau(ModeleTicket.VENTE, 80, new ReglagesTicket(ModeleTicket.VENTE));
        imp.numeroterPages(1);
        imp.buildTicket(lignes(3), Collections.emptyList(), Collections.emptyList(), Collections.emptyList(),
                Collections.emptyList(), "");
        assertTrue(mentions(imp).stream().collect(Collectors.toList()).isEmpty());
    }
}
