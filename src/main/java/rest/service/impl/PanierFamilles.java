package rest.service.impl;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Plan du 29/11, point 2 : l'onglet « Suivi panier moyen » de la balance vente / caisse, partie « par famille ».
 *
 * <p>
 * Regles, les memes que la balance :
 * <ul>
 * <li>panier moyen = chiffre TTC / nombre de ventes, division entiere (la balance tronque : 7 501 / 2 = 3 750) ;</li>
 * <li>0 quand il n'y a aucune vente ;</li>
 * <li>une vente qui porte plusieurs familles compte une fois dans chacune ; l'ensemble, lui, compte chaque vente une
 * seule fois : il est repris de la balance de la periode, jamais additionne depuis les familles ;</li>
 * <li>part des ventes = ventes de la famille / ventes de l'ensemble, en pourcentage a une decimale (arrondi au plus
 * proche).</li>
 * </ul>
 * Lignes rangees par chiffre TTC decroissant, puis par libelle.
 */
public final class PanierFamilles {

    private PanierFamilles() {
    }

    /** Une famille lue en base : ventes qui la portent et chiffre TTC de ses lignes. */
    public static final class Famille {
        final String id;
        final String code;
        final String libelle;
        final long ventes;
        final long ttc;

        public Famille(String id, String code, String libelle, long ventes, long ttc) {
            this.id = id;
            this.code = code;
            this.libelle = libelle;
            this.ventes = ventes;
            this.ttc = ttc;
        }
    }

    /** Le panier moyen de la balance : division entiere, 0 sans vente. */
    public static long panier(long ttc, long ventes) {
        return ventes <= 0 ? 0L : ttc / ventes;
    }

    /** La part des ventes en pourcentage, a une decimale ; 0 quand l'ensemble n'a aucune vente. */
    public static double part(long ventes, long ventesEnsemble) {
        if (ventesEnsemble <= 0) {
            return 0D;
        }
        return BigDecimal.valueOf(ventes).multiply(BigDecimal.valueOf(100))
                .divide(BigDecimal.valueOf(ventesEnsemble), 1, RoundingMode.HALF_UP).doubleValue();
    }

    /**
     * La reponse de l'onglet : les familles et l'ensemble (ventes et chiffre TTC de la balance de la meme periode).
     */
    public static JSONObject reponse(List<Famille> familles, long ventesEnsemble, long ttcEnsemble) {
        return reponse(familles, ventesEnsemble, ttcEnsemble, "Sans famille");
    }

    /**
     * Retour du 06/12/2026 : meme reponse pour une autre repartition (emplacement du produit) ; {@code sansLibelle}
     * nomme le groupe des produits qui n'en ont pas (« Sans emplacement »).
     */
    public static JSONObject reponse(List<Famille> familles, long ventesEnsemble, long ttcEnsemble,
            String sansLibelle) {
        List<Famille> triees = new ArrayList<>(familles);
        triees.sort(Comparator.comparingLong((Famille f) -> -f.ttc)
                .thenComparing(f -> f.libelle == null ? "" : f.libelle, String.CASE_INSENSITIVE_ORDER));
        JSONArray lignes = new JSONArray();
        for (Famille f : triees) {
            lignes.put(new JSONObject().put("id", f.id == null ? "" : f.id).put("code", f.code == null ? "" : f.code)
                    .put("libelle", f.libelle == null ? sansLibelle : f.libelle).put("nbreVente", f.ventes)
                    .put("montantTTC", f.ttc).put("panierMoyen", panier(f.ttc, f.ventes))
                    .put("partVentes", part(f.ventes, ventesEnsemble)));
        }
        JSONObject ensemble = new JSONObject().put("nbreVente", ventesEnsemble).put("montantTTC", ttcEnsemble)
                .put("panierMoyen", panier(ttcEnsemble, ventesEnsemble));
        return new JSONObject().put("success", true).put("total", lignes.length()).put("data", lignes).put("ensemble",
                ensemble);
    }
}
