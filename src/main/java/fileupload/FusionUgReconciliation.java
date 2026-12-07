package fileupload;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Retours du 07/12, point 3 : produits non reconnus d'un BL DPCI, liste de la reconciliation.
 * <p>
 * Chez DPCI, les unites gratuites d'un produit arrivent sur une ligne a part, prix d'achat et prix de vente a 0
 * ({@link CumulLigneImport#estLigneUgDpci}). Pour un produit inconnu, cette ligne sortait comme un deuxieme produit a
 * creer (« ! » prix absent), et sa quantite etait ajoutee a la commande comme des boites payees. Desormais :
 * <ul>
 * <li>une ligne d'UG porte sa quantite dans {@code ug}, jamais dans {@code cmdeL} (boites payees) ;</li>
 * <li>les lignes d'UG d'un code sont ajoutees a la premiere ligne payee du meme code, et retirees de la liste ;</li>
 * <li>un code sans ligne payee garde une seule ligne d'UG (somme des UG), a sa premiere place ;</li>
 * <li>les lignes payees ne sont pas regroupees entre elles (meme code repete : « a verifier », comme avant) ;</li>
 * <li>une ligne sans code n'est jamais fusionnee.</li>
 * </ul>
 * Regles verifiees par {@code FusionUgReconciliationCoherenceTest} : total des boites payees et total des UG inchanges
 * par code ; aucune ligne d'UG ne reste a cote d'une ligne payee du meme code ; ordre conserve.
 */
public final class FusionUgReconciliation {

    private FusionUgReconciliation() {
    }

    /** Ligne d'unites gratuites du modele DPCI : prix d'achat et prix de vente a 0. */
    static boolean ligneUg(JSONObject l) {
        return CumulLigneImport.estLigneUgDpci(l.optDouble("prixAchat", 0d), l.optDouble("prixUn", 0d));
    }

    private static String code(JSONObject l) {
        return l.optString("cip", "").trim();
    }

    /**
     * Liste DPCI des produits non reconnus, lignes d'UG fusionnees. Rend une nouvelle liste ; l'entree n'est pas
     * modifiee.
     */
    public static JSONArray dpci(JSONArray lignes) {
        int n = lignes == null ? 0 : lignes.length();
        List<JSONObject> copies = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            JSONObject l = lignes.optJSONObject(i);
            JSONObject c = l == null ? new JSONObject() : new JSONObject(l.toString());
            if (l != null && ligneUg(c)) {
                /* une ligne d'UG ne porte aucune boite payee : sa quantite livree est en UG */
                c.put("ug", Math.max(c.optInt("ug", 0), 0) + Math.max(c.optInt("cmdeL", 0), 0));
                c.put("cmdeL", 0);
            }
            copies.add(c);
        }
        /* ligne qui recoit les UG de chaque code : la premiere payee, sinon la premiere ligne d'UG */
        Map<String, Integer> receveur = new HashMap<>();
        for (int i = 0; i < n; i++) {
            JSONObject c = copies.get(i);
            String k = code(c);
            if (k.isEmpty()) {
                continue;
            }
            Integer r = receveur.get(k);
            if (r == null || (ligneUg(copies.get(r)) && !ligneUg(c))) {
                receveur.put(k, i);
            }
        }
        JSONArray sortie = new JSONArray();
        boolean[] retiree = new boolean[n];
        for (int i = 0; i < n; i++) {
            JSONObject c = copies.get(i);
            String k = code(c);
            Integer r = k.isEmpty() ? null : receveur.get(k);
            if (r != null && r != i && ligneUg(c)) {
                JSONObject cible = copies.get(r);
                cible.put("ug", cible.optInt("ug", 0) + c.optInt("ug", 0));
                retiree[i] = true;
            }
        }
        for (int i = 0; i < n; i++) {
            if (!retiree[i]) {
                sortie.put(copies.get(i));
            }
        }
        return sortie;
    }
}
