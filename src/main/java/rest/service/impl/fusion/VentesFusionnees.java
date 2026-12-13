package rest.service.impl.fusion;

import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Case « Inclure les fiches fusionnees » des ventes par mois de la fiche article : additionne, annee par annee et mois
 * par mois, les tableaux de la fiche gardee et des fiches qu'elle a absorbees (meme format que
 * GroupeTierspayantController.getListeTSnapshotFamillesell : int_YEAR et un champ par mois, valeurs en texte).
 */
public final class VentesFusionnees {

    private VentesFusionnees() {
    }

    public static JSONArray additionner(List<JSONArray> tableaux) {
        Map<Integer, Map<String, Long>> parAnnee = new TreeMap<>((a, b) -> Integer.compare(b, a));
        for (JSONArray t : tableaux) {
            for (int i = 0; i < t.length(); i++) {
                JSONObject o = t.getJSONObject(i);
                Map<String, Long> mois = parAnnee.computeIfAbsent(o.getInt("int_YEAR"), k -> new TreeMap<>());
                Iterator<String> cles = o.keys();
                while (cles.hasNext()) {
                    String c = cles.next();
                    if (!"int_YEAR".equals(c)) {
                        mois.merge(c, nombre(o.opt(c)), Long::sum);
                    }
                }
            }
        }
        JSONArray r = new JSONArray();
        parAnnee.forEach((annee, mois) -> {
            JSONObject o = new JSONObject().put("int_YEAR", annee);
            mois.forEach((c, v) -> o.put(c, String.valueOf(v)));
            r.put(o);
        });
        return r;
    }

    private static long nombre(Object v) {
        if (v == null) {
            return 0;
        }
        try {
            return Math.round(Double.parseDouble(String.valueOf(v).trim()));
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
