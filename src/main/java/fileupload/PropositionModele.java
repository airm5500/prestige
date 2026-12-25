package fileupload;

import java.io.IOException;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Configuration des fichiers grossiste : reglage propose sur un fichier d'exemple (separateur, titres, decimale,
 * colonne de chaque rubrique). L'utilisateur corrige et essaie avant d'enregistrer ; une colonne douteuse n'est pas
 * proposee.
 */
public final class PropositionModele {

    private static final Pattern UG = Pattern.compile("\\bu[. ]{0,2}g\\b|gratuit");
    private static final Pattern CODE_PRODUIT = Pattern.compile("\\d{6,8}|\\d{13}");
    private static final Pattern DECIMALE_VIRGULE = Pattern.compile("\\d+,\\d{1,2}|\\d{1,3}(\\.\\d{3})+,\\d+");
    private static final int APERCU = 15;

    private PropositionModele() {
    }

    /** separateur, entete et ligneTitres imposes par l'utilisateur, ou null / 0 : reconnus. */
    public static JSONObject proposer(byte[] contenu, String separateur, Boolean entete, int ligneTitres)
            throws IOException {
        boolean excel = LecteurTableau.estExcel(contenu);
        if (!excel) {
            LecteurTableau.controlerLongueur(LecteurTableau.texte(contenu));
        }
        char s = excel ? ';'
                : StringUtils.isEmpty(separateur) ? LecteurTableau.separateur(LecteurTableau.texte(contenu))
                        : "TAB".equals(separateur) ? '\t' : separateur.charAt(0);
        List<List<String>> l = LecteurTableau.lire(contenu, s, '.');
        int titres = entete == null ? ligneDesTitres(l) : entete ? Math.max(1, ligneTitres) : 0;
        List<String> t = titres > 0 && titres <= l.size() ? l.get(titres - 1) : List.of();
        int largeur = l.stream().mapToInt(List::size).max().orElse(0);
        JSONArray colonnes = new JSONArray();
        Map<String, Integer> vues = new LinkedHashMap<>();
        Map<ModeleFichier.Rubrique, JSONArray> choix = new EnumMap<>(ModeleFichier.Rubrique.class);
        for (int i = 0; i < largeur; i++) {
            String titre = i < t.size() ? StringUtils.normalizeSpace(t.get(i)) : "";
            int occurrence = vues.merge(ModeleFichier.normal(titre), 1, Integer::sum);
            JSONObject c = new JSONObject().put("rang", i + 1).put("titre", titre).put("occurrence", occurrence);
            colonnes.put(c);
            ModeleFichier.Rubrique r = titre.isEmpty() ? null : rubrique(ModeleFichier.normal(titre));
            if (r != null) {
                if (choix.containsKey(r)) {
                    r = r == ModeleFichier.Rubrique.CODE ? ModeleFichier.Rubrique.AUTRES_CODES : null;
                }
                if (r != null && (!choix.containsKey(r)
                        || choix.get(r).length() < CodesContradictoires.NB_COLONNES_LABOREX)) {
                    choix.computeIfAbsent(r, k -> new JSONArray()).put(new JSONObject(c.toString()));
                }
            }
        }
        JSONObject proposees = new JSONObject();
        choix.forEach((r, a) -> proposees.put(r.name(), a));
        boolean virgule = l.stream().skip(titres).limit(200).flatMap(List::stream)
                .anyMatch(v -> v != null && DECIMALE_VIRGULE.matcher(v.trim()).matches());
        JSONArray apercu = new JSONArray();
        l.stream().skip(titres).filter(x -> !LecteurTableau.vide(x)).limit(APERCU)
                .forEach(x -> apercu.put(new JSONArray(x)));
        return new JSONObject()
                .put("reglage",
                        new JSONObject().put("separateur", s == '\t' ? "TAB" : String.valueOf(s))
                                .put("entete", titres > 0).put("ligneTitres", Math.max(1, titres))
                                .put("decimale", virgule ? "," : ".").put("colonnes", proposees))
                .put("colonnes", colonnes).put("apercu", apercu).put("excel", excel);
    }

    /** Premiere ligne d'au moins deux titres reconnus parmi les dix premieres ; 0 : fichier sans titres. */
    private static int ligneDesTitres(List<List<String>> l) {
        for (int i = 0; i < Math.min(10, l.size()); i++) {
            if (l.get(i).stream().anyMatch(v -> CODE_PRODUIT.matcher(StringUtils.trimToEmpty(v)).matches())) {
                return 0;
            }
            if (l.get(i).stream().filter(v -> rubrique(ModeleFichier.normal(v)) != null).count() >= 2) {
                return i + 1;
            }
        }
        return 0;
    }

    /** Rubrique d'un titre normalise ; null : inconnu. Les accents illisibles (« qt? livr?e ») sont toleres. */
    static ModeleFichier.Rubrique rubrique(String t) {
        boolean quantite = t.startsWith("qt") || t.contains("quantit");
        if (UG.matcher(t).find()) {
            return ModeleFichier.Rubrique.UG;
        } else if (t.contains("cip") || t.contains("ean") || t.startsWith("code") && !t.contains("tva")
                && !t.contains("client") && !t.contains("interne") && !t.contains("barre lot")) {
            return ModeleFichier.Rubrique.CODE;
        } else if (quantite) {
            return t.contains("command") || t.contains("demand") ? ModeleFichier.Rubrique.QUANTITE_COMMANDEE
                    : ModeleFichier.Rubrique.QUANTITE;
        } else if (t.contains("prix") || t.startsWith("pu") || t.startsWith("pa ") || t.equals("pa")) {
            return t.contains("total") || t.contains("ttc") ? null
                    : t.contains("public") || t.contains("vente") ? ModeleFichier.Rubrique.PRIX_PUBLIC
                            : t.contains("cession") || t.contains("achat") || t.startsWith("pa")
                                    ? ModeleFichier.Rubrique.PRIX_ACHAT : null;
        } else if (t.contains("perempt") || t.contains("peremption") || t.contains("expir")) {
            return ModeleFichier.Rubrique.PEREMPTION;
        } else if (t.contains("date")) {
            return null;
        } else if (t.contains("lot")) {
            return ModeleFichier.Rubrique.LOT;
        } else if (t.contains("tablissement")) {
            return ModeleFichier.Rubrique.PREFIXE_BL;
        } else if (t.contains("facture") || t.equals("bl") || t.matches(".*\\bbl\\b.*") || t.contains("livraison")) {
            return ModeleFichier.Rubrique.NUMERO_BL;
        } else if (t.contains("ligne")) {
            return ModeleFichier.Rubrique.NUMERO_LIGNE;
        } else if (t.contains("libell") || t.contains("signation") || t.contains("description")
                || t.equals("produit")) {
            return ModeleFichier.Rubrique.DESIGNATION;
        } else if (t.contains("command")) {
            return ModeleFichier.Rubrique.COMMANDE;
        }
        return t.startsWith("tva") || t.startsWith("taux") ? ModeleFichier.Rubrique.TVA : null;
    }
}
