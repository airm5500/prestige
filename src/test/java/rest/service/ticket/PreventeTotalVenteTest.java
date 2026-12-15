package rest.service.ticket;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import rest.service.impl.TicketPrevente;

/**
 * Demande mobile 81 (C) : le ticket de prevente assurance ou carnet dessine par le serveur (nouveau modele, image et
 * impression de la caisse) porte « Total vente », dans le bloc des totaux, avant la remise et le net, en 58 et 80 mm.
 * La prevente comptant n'est pas concernee (le net y est le total).
 */
class PreventeTotalVenteTest {

    private static final long GRAINE = 20261215L;

    private static TicketDocument doc(List<String> lignes, int mm) {
        ConversionTicket.Source s = ExemplesTicket.exemple(ModeleTicket.PREVENTE, mm);
        s.datas = lignes;
        return ConversionTicket.convertir(s, new ReglagesTicket(ModeleTicket.PREVENTE));
    }

    /** Paires « libelle = valeur » d'un bloc, sans les marques de gras. */
    private static List<String> paires(TicketDocument d, String bloc) {
        List<String> l = new ArrayList<>();
        TicketDocument.Bloc b = d.existant(bloc);
        for (TicketDocument.Element e : b == null ? Collections.<TicketDocument.Element> emptyList() : b.elements) {
            if (e.genre == TicketDocument.Genre.PAIRE) {
                l.add(RenduTicket.sansMarques(e.a) + " = " + RenduTicket.sansMarques(e.b));
            }
        }
        return l;
    }

    private static String tout(TicketDocument d) {
        StringBuilder t = new StringBuilder();
        for (TicketDocument.Bloc b : d.blocsNonVides()) {
            for (TicketDocument.Element e : b.elements) {
                t.append(RenduTicket.sansMarques(String.valueOf(e.a))).append(" = ")
                        .append(RenduTicket.sansMarques(String.valueOf(e.b))).append('\n');
            }
        }
        return t.toString();
    }

    private static String chiffres(String v) {
        return v.replaceAll("[^0-9]", "");
    }

    @Test
    @DisplayName("Assurance et carnet, 58 et 80 mm : « Total vente » = total de la vente, premier des totaux")
    void totalVenteDessine() {
        Random r = new Random(GRAINE);
        for (int cas = 0; cas < 2000; cas++) {
            String type = r.nextBoolean() ? "2" : "3";
            int total = 100 + r.nextInt(500_000);
            int remise = r.nextInt(4) == 0 ? r.nextInt(total / 10 + 1) : 0;
            int partClient = r.nextInt(total + 1);
            int nb = r.nextInt(3);
            List<TicketPrevente.Organisme> orgs = new ArrayList<>();
            for (int i = 0; i < nb; i++) {
                orgs.add(new TicketPrevente.Organisme("ORG" + i, 10 + r.nextInt(90), (total - partClient) / nb));
            }
            List<String> lignes = new TicketPrevente(type, "R" + cas, "15/12/2026 10:00", "Vendeur", total, remise,
                    partClient, orgs).lignes();
            for (int mm : new int[] { 58, 80 }) {
                TicketDocument d = doc(lignes, mm);
                List<String> totaux = paires(d, TicketDocument.TOTAUX);
                String ctx = "cas " + cas + " type " + type + " " + mm + " mm : " + totaux;
                assertFalse(totaux.isEmpty(), ctx);
                assertTrue(totaux.get(0).startsWith("Total vente = "), ctx);
                assertEquals(String.valueOf(total), chiffres(totaux.get(0).substring("Total vente = ".length())), ctx);
                assertEquals(1, tout(d).split("Total vente", -1).length - 1, ctx + " : une seule fois");
                if (remise > 0) {
                    assertEquals(2, totaux.size(), ctx + " : total puis remise");
                    assertTrue(totaux.get(1).startsWith("* = "), ctx);
                }
                // le net (part client) reste dessine apres les totaux
                List<TicketDocument.Bloc> blocs = d.blocsNonVides();
                int iTotaux = -1, iNet = -1;
                for (int i = 0; i < blocs.size(); i++) {
                    if (blocs.get(i) == d.existant(TicketDocument.TOTAUX)) {
                        iTotaux = i;
                    }
                    if (blocs.get(i) == d.existant(TicketDocument.NET)) {
                        iNet = i;
                    }
                }
                assertTrue(iTotaux >= 0 && iNet > iTotaux, ctx + " : totaux avant le net");
            }
        }
    }

    @Test
    @DisplayName("Comptant : pas de « Total vente » (le net est le total), rendu inchange")
    void comptantInchange() {
        for (int remise : new int[] { 0, 250 }) {
            List<String> lignes = new TicketPrevente("1", "R", "15/12/2026 10:00", "Vendeur", 5_210, remise, 0,
                    Collections.emptyList()).lignes();
            for (int mm : new int[] { 58, 80 }) {
                TicketDocument d = doc(lignes, mm);
                assertFalse(tout(d).contains("Total vente"), mm + " " + tout(d));
                assertEquals(remise > 0 ? Arrays.asList("* = − 250" + (mm == 58 ? " F" : " F CFA"))
                        : Collections.emptyList(), paires(d, TicketDocument.TOTAUX), mm + " mm");
            }
        }
    }
}
