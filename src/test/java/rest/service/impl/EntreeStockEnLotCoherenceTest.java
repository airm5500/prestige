package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import util.Constant;

/**
 * Demande du 02/12 : entree en stock de plusieurs BL en une fois (cases a cocher de « Gestion des entrées »). Regles
 * verifiees sur des milliers de cas tires au hasard (graine fixe) :
 * <ul>
 * <li>demandes : chaque identifiant non vide une seule fois, dans l'ordre de la premiere apparition, espaces de bord
 * retires, jamais plus que le plafond ;</li>
 * <li>etat du bon : seul un bon « enable » s'entre ; clos, supprime ou introuvable est ignore avec sa raison ;</li>
 * <li>bilan : une ligne par demande, entres + ignores + echecs = demandes, chaque compteur = nombre de lignes de ce
 * resultat, jamais negatif.</li>
 * </ul>
 */
class EntreeStockEnLotCoherenceTest {

    private static final long GRAINE = 20261202L;

    @Test
    void demandesDedoublonneesDansLOrdre() {
        Random r = new Random(GRAINE);
        for (int cas = 0; cas < 5000; cas++) {
            int n = r.nextInt(40);
            JSONArray ids = new JSONArray();
            Set<String> attendu = new LinkedHashSet<>();
            for (int i = 0; i < n; i++) {
                int t = r.nextInt(10);
                if (t == 0) {
                    ids.put("   ");
                } else if (t == 1) {
                    ids.put(JSONObject.NULL);
                } else {
                    String id = "BL" + r.nextInt(15);
                    String bord = r.nextBoolean() ? " " : "";
                    ids.put(bord + id + bord);
                    attendu.add(id);
                }
            }
            List<String> d = EntreeStockEnLot.demandes(ids, 1000);
            assertEquals(new ArrayList<>(attendu), d, "cas " + cas);
        }
    }

    @Test
    void plafondDesDemandes() {
        Random r = new Random(GRAINE + 1);
        for (int cas = 0; cas < 2000; cas++) {
            int n = r.nextInt(80);
            int plafond = 1 + r.nextInt(30);
            JSONArray ids = new JSONArray();
            for (int i = 0; i < n; i++) {
                ids.put("BL" + i);
            }
            List<String> d = EntreeStockEnLot.demandes(ids, plafond);
            assertEquals(Math.min(n, plafond), d.size(), "cas " + cas);
            for (int i = 0; i < d.size(); i++) {
                assertEquals("BL" + i, d.get(i));
            }
        }
        assertEquals(List.of(), EntreeStockEnLot.demandes(null, 10));
    }

    @Test
    void etatDuBon() {
        assertNull(EntreeStockEnLot.raisonIgnore(Constant.STATUT_ENABLE));
        assertEquals("Bon déjà entré en stock", EntreeStockEnLot.raisonIgnore(Constant.STATUT_IS_CLOSED));
        assertEquals("Bon supprimé", EntreeStockEnLot.raisonIgnore(Constant.STATUT_DELETE));
        assertEquals("Bon introuvable", EntreeStockEnLot.raisonIgnore(null));
        assertEquals("Bon dans un état inattendu (autre)", EntreeStockEnLot.raisonIgnore("autre"));
    }

    @Test
    void bilanSurDesMilliersDeLots() {
        Random r = new Random(GRAINE + 2);
        String[] resultats = { EntreeStockEnLot.ENTRE, EntreeStockEnLot.IGNORE, EntreeStockEnLot.ECHEC };
        for (int cas = 0; cas < 5000; cas++) {
            EntreeStockEnLot.Bilan b = new EntreeStockEnLot.Bilan();
            int n = r.nextInt(50);
            int[] attendu = new int[3];
            for (int i = 0; i < n; i++) {
                int k = r.nextInt(3);
                attendu[k]++;
                b.ajouter(new JSONObject().put("blId", "BL" + i).put("resultat", resultats[k]).put("raison",
                        k == 0 ? "" : "raison " + i));
            }
            JSONObject j = b.json();
            assertTrue(j.getBoolean("success"));
            assertEquals(attendu[0], j.getInt("entres"), "cas " + cas);
            assertEquals(attendu[1], j.getInt("ignores"), "cas " + cas);
            assertEquals(attendu[2], j.getInt("echecs"), "cas " + cas);
            assertEquals(n, j.getInt("entres") + j.getInt("ignores") + j.getInt("echecs"));
            JSONArray l = j.getJSONArray("bilan");
            assertEquals(n, l.length());
            for (int i = 0; i < n; i++) {
                assertEquals("BL" + i, l.getJSONObject(i).getString("blId"));
            }
        }
    }
}
