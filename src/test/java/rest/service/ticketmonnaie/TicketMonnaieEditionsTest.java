package rest.service.ticketmonnaie;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Plan du 04/12, point 3 : les editions (PDF, CSV, Excel) des onglets « Liste », « Inventaire », « Accords » reprennent
 * la reponse de l'ecran ligne par ligne, dans le meme ordre ; montants entiers, somme des soldes = total de l'ecran.
 */
class TicketMonnaieEditionsTest {

    private static final String[] ETATS = { "EN_COURS", "SOLDE", "ANNULE", "BLOQUE" };

    @Test
    void laListeEditeeEstLaListeDeLEcran() {
        Random r = new Random(20261204L);
        for (int k = 0; k < 300; k++) {
            JSONArray data = new JSONArray();
            int n = r.nextInt(60), sommeSoldes = 0;
            for (int i = 0; i < n; i++) {
                int initial = 5 * (1 + r.nextInt(400)), rembourse = r.nextInt(initial + 1),
                        utilise = r.nextInt(initial - rembourse + 1);
                int solde = initial - rembourse - utilise;
                sommeSoldes += solde;
                data.put(new JSONObject().put("numero", "TM261204" + String.format("%04d", i))
                        .put("le", "04/12/2026 10:0" + (i % 10))
                        .put("statut", solde == 0 ? "SOLDE" : ETATS[r.nextInt(4)])
                        .put("client", i % 3 == 0 ? "" : "ZZE2E Nom " + i).put("vente", "V" + i).put("initial", initial)
                        .put("utilise", utilise).put("rembourse", rembourse).put("montantFiltre", 0)
                        .put("solde", solde));
            }
            TicketMonnaieEditions.Tableau t = TicketMonnaieEditions.liste(new JSONObject().put("data", data));
            assertEquals(n, t.lignes.size());
            int somme = 0;
            for (int i = 0; i < n; i++) {
                JSONObject l = data.getJSONObject(i);
                Object[] x = t.lignes.get(i);
                assertEquals(l.getString("numero"), x[0]);
                assertEquals(TicketMonnaieEditions.etat(l.getString("statut")), x[2]);
                assertEquals(l.getString("client"), x[3]);
                assertEquals(l.getInt("initial"), x[5]);
                assertEquals((Integer) x[5] - (Integer) x[6] - (Integer) x[7], x[9],
                        "solde = initial - utilise - rembourse");
                somme += (Integer) x[9];
            }
            assertEquals(sommeSoldes, somme);
            String csv = new String(TicketMonnaieEditions.csv(t), StandardCharsets.UTF_8);
            assertTrue(csv.startsWith("﻿N°;Créé le;État;Client;"));
            assertEquals(n + 1, csv.split("\r\n", -1).length - 1, "une ligne CSV par ticket, plus l'en-tete");
        }
    }

    @Test
    void leCsvSeProtegeDesSeparateursEtDesFormules() {
        assertEquals("\"a;b\"", TicketMonnaieEditions.champCsv("a;b"));
        assertEquals("\"dit \"\"oui\"\"\"", TicketMonnaieEditions.champCsv("dit \"oui\""));
        assertEquals("'=1+1", TicketMonnaieEditions.champCsv("=1+1"));
        assertEquals("'-5", TicketMonnaieEditions.champCsv("-5"));
        assertEquals("-5", TicketMonnaieEditions.champCsv(-5), "un montant reste un nombre");
        assertEquals("", TicketMonnaieEditions.champCsv(null));
        assertEquals("1 234 567", TicketMonnaieEditions.montant(1234567));
        assertEquals("0", TicketMonnaieEditions.montant(null));
    }

    @Test
    void accordsEtInventaireGardentLOrdreEtLesMontants() {
        JSONArray a = new JSONArray();
        for (int i = 0; i < 25; i++) {
            a.put(new JSONObject().put("le", "04/12/2026 1" + i)
                    .put("operation", i % 3 == 0 ? "Duplicata" : "Remboursement").put("ticket", "TM" + i)
                    .put("montant", 100 * i).put("resultat", i % 2 == 0 ? "Accepté" : "Refusé"));
        }
        TicketMonnaieEditions.Tableau t = TicketMonnaieEditions.accords(new JSONObject().put("data", a));
        for (int i = 0; i < 25; i++) {
            assertEquals("TM" + i, t.lignes.get(i)[2]);
            assertEquals(100 * i, t.lignes.get(i)[3]);
            assertEquals(TicketMonnaieEditions.montant(100 * i), TicketMonnaieEditions.textes(t).get(i)[3]);
        }
        JSONObject inv = new JSONObject()
                .put("lignes",
                        new JSONArray().put(new JSONObject().put("numero", "TM1").put("initial", 500).put("solde", 450)
                                .put("alertes", "Remboursé vite")))
                .put("alertes", new JSONArray().put(
                        new JSONObject().put("libelle", "Remboursé vite").put("sujet", "TM1").put("detail", "12 min")));
        assertEquals(450, TicketMonnaieEditions.inventaire(inv).lignes.get(0)[3]);
        assertEquals("TM1", TicketMonnaieEditions.alertes(inv).lignes.get(0)[1]);
    }
}
