package rest.service.impl.taches;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Journaux d'appaul du 26/12 : la liste des taches en attente s'affiche page par page. La liste entiere est deja lue
 * par le service ; ici, le tri demande par l'ecran, la page, et les identifiants que « Vider les tâches » doit traiter
 * (toutes les pages). Sans base, verifie par PageTachesCoherenceTest.
 */
public final class PageTaches {

    private PageTaches() {
    }

    /**
     * @param liste
     *            reponse du service : « data » (toutes les taches), « total », « delai »
     * @param tri
     *            tri d'ExtJS, [{"property":"cip","direction":"ASC"}] ; vide ou illisible : ordre du service
     * @param chercher
     *            identifiant d'une tache : la page rendue est celle qui la contient, si elle existe
     */
    public static JSONObject page(JSONObject liste, int debut, int taille, String tri, String chercher) {
        JSONArray data = liste.optJSONArray("data");
        if (data == null) {
            return liste;
        }
        List<JSONObject> l = new ArrayList<>(data.length());
        JSONArray aVider = new JSONArray();
        for (int i = 0; i < data.length(); i++) {
            JSONObject t = data.getJSONObject(i);
            l.add(t);
            /* un BL se verifie un par un : corrige, ou garde avec la coche */
            if (TachesInternes.EN_ATTENTE.equals(t.optString("statut"))
                    && !TachesInternes.BL_TVA.equals(t.optString("type"))) {
                aVider.put(t.getString("id"));
            }
        }
        trier(l, tri);
        int de = Math.max(0, debut);
        if (chercher != null && !chercher.isEmpty()) {
            for (int i = 0; i < l.size(); i++) {
                if (chercher.equals(l.get(i).optString("id"))) {
                    de = i / taille * taille;
                    break;
                }
            }
        }
        de = Math.min(de, l.size());
        int a = (int) Math.min(l.size(), (long) de + taille);
        return new JSONObject(liste, JSONObject.getNames(liste)).put("data", new JSONArray(l.subList(de, a)))
                .put("total", l.size()).put("debut", de).put("aVider", aVider);
    }

    private static void trier(List<JSONObject> l, String tri) {
        JSONObject t;
        try {
            JSONArray demandes = tri == null || tri.trim().isEmpty() ? new JSONArray() : new JSONArray(tri);
            if (demandes.length() == 0) {
                return;
            }
            t = demandes.getJSONObject(0);
        } catch (org.json.JSONException e) {
            return;
        }
        String champ = t.optString("property");
        Comparator<JSONObject> c = (x, y) -> comparer(x.opt(champ), y.opt(champ));
        l.sort("DESC".equalsIgnoreCase(t.optString("direction")) ? c.reversed() : c);
    }

    /** Vides d'abord, puis les nombres par valeur, puis les textes sans tenir compte des majuscules. */
    static int comparer(Object a, Object b) {
        int ra = rang(a);
        int rb = rang(b);
        if (ra != rb) {
            return Integer.compare(ra, rb);
        }
        if (ra == 0) {
            return 0;
        }
        return ra == 1 ? Double.compare(((Number) a).doubleValue(), ((Number) b).doubleValue())
                : a.toString().compareToIgnoreCase(b.toString());
    }

    private static int rang(Object o) {
        return o == null || o == JSONObject.NULL || o.toString().isEmpty() ? 0 : o instanceof Number ? 1 : 2;
    }
}
