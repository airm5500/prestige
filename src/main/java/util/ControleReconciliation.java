package util;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Plan du 03/12, point 3b : controle des lignes a reconcilier apres l'import d'un BL, sans base.
 * <ul>
 * <li>{@link #anomalies} : informations manquantes ou incorrectes (point d'exclamation rouge) ; tant qu'il en reste, le
 * produit ne se cree pas en masse ;</li>
 * <li>{@link #doublonsDuFichier} : une ligne dont le code (ou, a defaut, le nom) reprend celui d'une ligne precedente
 * de la liste ; creer les deux ferait un doublon, la seconde est donc « a verifier ».</li>
 * </ul>
 * Les produits semblables deja en base sont cherches par {@link ArticleSemblable} (meme detection qu'a la creation d'un
 * article).
 */
public final class ControleReconciliation {

    public static final String CODE_ABSENT = "Code absent";
    public static final String DESIGNATION_ABSENTE = "Désignation absente";
    public static final String TVA_INCONNUE = "TVA inconnue";
    public static final String PA_ABSENT = "Prix d'achat absent";
    public static final String PV_ABSENT = "Prix de vente absent";
    public static final String PA_SUPERIEUR = "Prix d'achat supérieur au prix de vente";

    private ControleReconciliation() {
    }

    /** Liste vide si la ligne peut etre creee telle quelle. */
    public static List<String> anomalies(String code, String designation, String codeTvaId, int prixAchat,
            int prixVente) {
        List<String> l = new ArrayList<>();
        if (code == null || code.trim().isEmpty()) {
            l.add(CODE_ABSENT);
        }
        if (designation == null || designation.trim().isEmpty()) {
            l.add(DESIGNATION_ABSENTE);
        }
        if (codeTvaId == null || codeTvaId.trim().isEmpty()) {
            l.add(TVA_INCONNUE);
        }
        if (prixAchat <= 0) {
            l.add(PA_ABSENT);
        }
        if (prixVente <= 0) {
            l.add(PV_ABSENT);
        }
        if (prixAchat > 0 && prixVente > 0 && prixAchat > prixVente) {
            l.add(PA_SUPERIEUR);
        }
        return l;
    }

    /**
     * Pour chaque ligne, le rang (a partir de 0) de la premiere ligne precedente de meme code (CIP semblable ou
     * identique) ou de meme nom ; -1 sinon.
     */
    public static int[] doublonsDuFichier(List<String> codes, List<String> designations) {
        int n = codes.size();
        int[] r = new int[n];
        Map<String, Integer> parCode = new HashMap<>();
        Map<String, Integer> parNom = new HashMap<>();
        for (int i = 0; i < n; i++) {
            r[i] = -1;
            String c = ArticleSemblable.cleCip(codes.get(i));
            String d = ArticleSemblable.cleNom(designations.get(i));
            if (c != null && parCode.containsKey(c)) {
                r[i] = parCode.get(c);
            } else if (d != null && parNom.containsKey(d)) {
                r[i] = parNom.get(d);
            }
            if (c != null) {
                parCode.putIfAbsent(c, i);
            }
            if (d != null) {
                parNom.putIfAbsent(d, i);
            }
        }
        return r;
    }
}
