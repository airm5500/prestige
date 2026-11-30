package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Demande du 29/11 (liste des lots) : export CSV / Excel et inventaire des produits du resultat. Regles verifiees sur
 * des milliers de lots tires au hasard (graine fixe) :
 * <ul>
 * <li>une ligne d'export par lot, dans l'ordre de la grille, une valeur par colonne : relue depuis le CSV, chaque
 * valeur est celle de la grille, meme avec « ; », guillemets, retours a la ligne ou accents ;</li>
 * <li>quantites : celles de la grille (quantite payee et gratuite), jamais negatives si la grille ne l'est pas ;</li>
 * <li>inventaire : chaque produit des lots une seule fois, dans l'ordre des lots, les lots sans produit ignores ;</li>
 * <li>libelle du filtre : dates, origine et recherche du resultat.</li>
 * </ul>
 */
class LotsExportCoherenceTest {

    private static final long GRAINE = 29112026L;
    private static final String[] PIEGES = { "", "A;B", "dit \"bon\"", "ligne\nsuite", "Éléphant àçù", " espace ",
            "x\r\ny", ";", "\"" };

    private static String texte(Random r) {
        return r.nextInt(4) == 0 ? PIEGES[r.nextInt(PIEGES.length)] : "V" + r.nextInt(100000);
    }

    /** Relit une ligne CSV ecrite par enCsv (separateur « ; », guillemets doubles). */
    private static List<String> lire(String ligne) {
        List<String> v = new ArrayList<>();
        StringBuilder c = new StringBuilder();
        boolean dedans = false;
        for (int i = 0; i < ligne.length(); i++) {
            char x = ligne.charAt(i);
            if (dedans) {
                if (x == '"' && i + 1 < ligne.length() && ligne.charAt(i + 1) == '"') {
                    c.append('"');
                    i++;
                } else if (x == '"') {
                    dedans = false;
                } else {
                    c.append(x);
                }
            } else if (x == '"') {
                dedans = true;
            } else if (x == ';') {
                v.add(c.toString());
                c.setLength(0);
            } else {
                c.append(x);
            }
        }
        v.add(c.toString());
        return v;
    }

    @Test
    void exportEtInventaireSurDesMilliersDeLots() {
        Random r = new Random(GRAINE);
        for (int cas = 0; cas < 300; cas++) {
            int n = cas % 25 == 0 ? 0 : 1 + r.nextInt(40);
            JSONArray lots = new JSONArray();
            Set<String> attendus = new LinkedHashSet<>();
            String[] produits = new String[1 + r.nextInt(12)];
            for (int k = 0; k < produits.length; k++) {
                produits[k] = "P" + cas + "-" + k;
            }
            for (int i = 0; i < n; i++) {
                String produit = r.nextInt(15) == 0 ? "" : produits[r.nextInt(produits.length)];
                if (!produit.isEmpty()) {
                    attendus.add(produit);
                }
                lots.put(new JSONObject().put("lg_LOT_ID", "L" + i)
                        .put("CIP", String.valueOf(1000000 + r.nextInt(9000000))).put("ETIQUETTE", texte(r))
                        .put("LIBELLE", texte(r)).put("REFBL", texte(r)).put("NUMLOT", texte(r))
                        .put("GROSSISTE", texte(r)).put("NUMBER", r.nextInt(3) == 0 ? 0 : r.nextInt(500))
                        .put("NUMBERGT", r.nextInt(4) == 0 ? r.nextInt(20) : 0)
                        .put("DATESORTIE", String.format("%02d/%02d/2026", 1 + r.nextInt(28), 1 + r.nextInt(12)))
                        .put("DATEPEREMPTION",
                                r.nextInt(5) == 0 ? ""
                                        : String.format("%02d/%02d/2028", 1 + r.nextInt(28), 1 + r.nextInt(12)))
                        .put("lg_FAMILLE_ID", produit));
            }
            for (int i = 0; i < n; i++) {
                JSONObject l = lots.getJSONObject(i);
                String[] e = LotRessource.ligneExport(l);
                assertEquals(LotRessource.COLONNES_EXPORT.length, e.length, "une valeur par colonne");
                List<String> relue = lire(LotRessource.enCsv(e));
                assertEquals(e.length, relue.size(), "cas " + cas + " lot " + i + " : " + LotRessource.enCsv(e));
                String[] grille = { l.getString("CIP"), l.getString("ETIQUETTE"), l.getString("LIBELLE"),
                        l.getString("REFBL"), l.getString("NUMLOT"), l.getString("GROSSISTE"),
                        String.valueOf(l.getInt("NUMBER")), String.valueOf(l.getInt("NUMBERGT")),
                        l.getString("DATESORTIE"), l.getString("DATEPEREMPTION") };
                for (int k = 0; k < grille.length; k++) {
                    assertEquals(grille[k], relue.get(k),
                            "cas " + cas + " lot " + i + " colonne " + LotRessource.COLONNES_EXPORT[k]);
                }
                assertTrue(Integer.parseInt(relue.get(6)) >= 0 && Integer.parseInt(relue.get(7)) >= 0,
                        "quantites jamais negatives");
            }
            Set<String> ids = LotRessource.produits(lots);
            assertEquals(new ArrayList<>(attendus), new ArrayList<>(ids),
                    "cas " + cas + " : produits sans doublon, ordre des lots");
            assertTrue(ids.size() <= n, "jamais plus de produits que de lots");
        }
        assertTrue(LotRessource.produits(null).isEmpty());
        assertTrue(LotRessource.produits(new JSONArray()).isEmpty());
    }

    @Test
    void libelleDuFiltre() {
        assertEquals("lots entrés du 01/11/2026 au 29/11/2026",
                LotRessource.libelleFiltre("2026-11-01", "2026-11-29", null, ""));
        assertEquals("lots entrés du 01/11/2026 au 29/11/2026, origine BL, « doli »",
                LotRessource.libelleFiltre("2026-11-01", "2026-11-29", " doli ", "bl"));
        assertEquals("lots entrés du 01/01/2026 au 31/01/2026, saisie manuelle fiche article",
                LotRessource.libelleFiltre("2026-01-01", "2026-01-31", "  ", "MANUEL"));
        assertEquals("lots entrés du 01/01/2026 au 31/01/2026",
                LotRessource.libelleFiltre("2026-01-01", "2026-01-31", "", "AUTRE"));
    }
}
