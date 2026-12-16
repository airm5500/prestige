package fileupload;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.persistence.EntityManager;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Contre-verification Codex du 16/12 : lignes de la reconciliation d'une commande, refaites depuis les lignes d'origine
 * du fichier et l'etat des traces en base (la trace fait foi). Partage par la relecture de la reconciliation et par la
 * creation des BL importes, pour que les deux voient les memes lignes restant a traiter.
 */
public final class ReconciliationRestante {

    private ReconciliationRestante() {
    }

    /** Etat des traces de la commande : id -> {id, lg_FAMILLE_ID, association, nom du produit}. */
    @SuppressWarnings("unchecked")
    public static Map<Long, Object[]> etats(EntityManager em, String orderId) {
        Map<Long, Object[]> etats = new HashMap<>();
        List<Object[]> r = em.createNativeQuery("SELECT t.id, t.lg_FAMILLE_ID, t.association, f.str_NAME FROM"
                + " ligne_import_grossiste t LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID"
                + " WHERE t.lg_ORDER_ID = ?1").setParameter(1, orderId).getResultList();
        for (Object[] x : r) {
            etats.put(((Number) x[0]).longValue(), x);
        }
        return etats;
    }

    /**
     * Trace associee par la reconciliation : « Associe » (avec « Defaire »), valeurs d'origine ; trace traitee
     * autrement (creation, ligne a verifier) : retiree ; trace libre : la ligne telle que la fenetre l'a laissee («
     * Ignore », TVA choisie), sinon celle d'origine, a traiter. Les lignes sans trace suivent le fichier, comme avant.
     */
    public static JSONArray lignes(JSONArray origine, JSONArray fichier, Map<Long, Object[]> etats) {
        Map<Long, JSONObject> laissees = new HashMap<>();
        JSONArray sortie = new JSONArray();
        if (fichier != null) {
            for (int i = 0; i < fichier.length(); i++) {
                JSONObject x = fichier.optJSONObject(i);
                if (x != null && x.has("traceId")) {
                    laissees.put(x.optLong("traceId"), x);
                }
            }
        }
        for (int i = 0; i < origine.length(); i++) {
            JSONObject o = origine.optJSONObject(i);
            if (o == null || !o.has("traceId")) {
                continue;
            }
            long id = o.optLong("traceId");
            Object[] e = etats.get(id);
            if (e == null) {
                continue;
            }
            if (e[2] != null) {
                JSONObject a = new JSONObject(String.valueOf(e[2]));
                sortie.put(new JSONObject(o.toString()).put("statut", "associe").put("associeParTrace", true)
                        .put("familleId", String.valueOf(e[1])).put("familleName", e[3] == null ? "" : e[3])
                        .put("version", a.optString("version", "")));
            } else if (e[1] == null) {
                JSONObject l = laissees.get(id);
                sortie.put(l != null ? l : new JSONObject(o.toString()).put("statut", "pending"));
            }
        }
        if (fichier != null) {
            for (int i = 0; i < fichier.length(); i++) {
                JSONObject x = fichier.optJSONObject(i);
                if (x != null && !x.has("traceId")) {
                    sortie.put(x);
                }
            }
        }
        return sortie;
    }

    /** Nombre de lignes restant a traiter (toutes sauf les associees), comme les compte l'ecran. */
    public static int aTraiter(JSONArray lignes) {
        int n = 0;
        for (int i = 0; i < lignes.length(); i++) {
            JSONObject x = lignes.optJSONObject(i);
            if (x == null || !"associe".equals(x.optString("statut"))) {
                n++;
            }
        }
        return n;
    }
}
