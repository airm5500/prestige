package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Plan du 17/12, point 2 : stock detail d'une ligne de suggestion (bulle « i »). Regles verifiees sur des milliers de
 * cas tires au hasard (graine fixe) : un detail = une entree de la bulle, dans l'ordre recu ; nom et stock repris tels
 * quels ; total = somme des stocks (stock nul et negatif compris) ; aucun detail = aucun champ (pas d'icone).
 */
class SuggestionStockDetailCoherenceTest {

    private static final long GRAINE = 20261217L;
    private static final int CAS = 10000;

    @Test
    void totalEgalSommeEtDetailsReprisTelsQuels() {
        Random r = new Random(GRAINE);
        int avecZero = 0, avecNegatif = 0, plusieurs = 0;
        for (int c = 0; c < CAS; c++) {
            int n = 1 + r.nextInt(4);
            List<Object[]> details = new ArrayList<>();
            int somme = 0;
            for (int i = 0; i < n; i++) {
                int stock = r.nextInt(10) == 0 ? 0 : (r.nextInt(20) == 0 ? -r.nextInt(5) - 1 : r.nextInt(5000));
                avecZero += stock == 0 ? 1 : 0;
                avecNegatif += stock < 0 ? 1 : 0;
                somme += stock;
                details.add(new Object[] { "DETAIL " + c + "-" + i + (r.nextBoolean() ? " é'\"<b>" : ""), stock });
            }
            plusieurs += n > 1 ? 1 : 0;
            JSONObject json = new JSONObject();
            SuggestionImpl.ajouterStockDetail(json, details);
            assertEquals(somme, json.getInt("int_STOCK_DETAIL"), "total, cas " + c);
            JSONArray liste = json.getJSONArray("detailStock");
            assertEquals(n, liste.length(), "nombre de details, cas " + c);
            int relu = 0;
            for (int i = 0; i < n; i++) {
                assertEquals(details.get(i)[0], liste.getJSONObject(i).getString("nom"), "nom, cas " + c);
                assertEquals(details.get(i)[1], liste.getJSONObject(i).getInt("stock"), "stock, cas " + c);
                relu += liste.getJSONObject(i).getInt("stock");
            }
            assertEquals(json.getInt("int_STOCK_DETAIL"), relu, "somme relue, cas " + c);
        }
        assertTrue(avecZero > 0 && avecNegatif > 0 && plusieurs > 0, "jeu varie");
    }

    @Test
    void sansDetailAucunChamp() {
        JSONObject vide = new JSONObject();
        SuggestionImpl.ajouterStockDetail(vide, null);
        SuggestionImpl.ajouterStockDetail(vide, Collections.emptyList());
        assertFalse(vide.has("int_STOCK_DETAIL") || vide.has("detailStock"));
    }

    /** Plan du 27/12, point 2 : la consommation de chaque detail est rendue telle quelle, mois en cours d'abord. */
    @Test
    void consommationParMoisRepriseTelleQuelle() {
        Random r = new Random(20261227L);
        for (int c = 0; c < CAS; c++) {
            List<Object[]> details = new ArrayList<>();
            int n = 1 + r.nextInt(3);
            for (int i = 0; i < n; i++) {
                details.add(new Object[] { "D" + i, r.nextInt(100),
                        new int[] { r.nextInt(500), r.nextInt(500), 0, r.nextInt(3) } });
            }
            JSONObject json = new JSONObject();
            SuggestionImpl.ajouterStockDetail(json, details);
            for (int i = 0; i < n; i++) {
                JSONArray lue = json.getJSONArray("detailStock").getJSONObject(i).getJSONArray("conso");
                int[] attendue = (int[]) details.get(i)[2];
                assertEquals(SuggestionImpl.MOIS_CONSO_DETAIL, lue.length());
                for (int m = 0; m < attendue.length; m++) {
                    assertEquals(attendue[m], lue.getInt(m), "mois " + m + ", cas " + c);
                }
            }
        }
    }

    /** Chaque date tombe dans le bon mois, passage d'annee compris. */
    @Test
    void rangDuMoisMemeAuPassageDAnnee() {
        Random r = new Random(20261228L);
        for (int c = 0; c < CAS; c++) {
            java.time.LocalDate mois = java.time.LocalDate.of(2024 + r.nextInt(4), 1 + r.nextInt(12), 1);
            int recul = r.nextInt(6);
            java.time.LocalDate vente = mois.minusMonths(recul).withDayOfMonth(1 + r.nextInt(28));
            assertEquals(recul, SuggestionImpl.rangMoisDetail(mois, vente.getYear() * 12 + vente.getMonthValue()),
                    mois + " " + vente);
        }
    }
}
