package rest.service.impl.serveur;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Lecture du rapport du collecteur de poste (outils/diagnostic/collecter-poste.ps1) : parties, anomalies en tete. Une
 * ligne qui ressemble a un secret est retiree, meme si le collecteur n'en ecrit pas.
 */
public final class DiagnosticPosteAnalyse {

    public static final int MAX_LIGNES = 2000;
    public static final int MAX_LONGUEUR = 400;
    private static final Pattern SECRET = Pattern
            .compile("(?i)(pass(word|wd)?|pwd|secret|token|jeton|api[_-]?key)\\s*[=:]|://[^/\\s:@]+:[^/\\s@]*@");
    private static final Pattern ANOMALIE = Pattern.compile("\\[(ANOMALIE|A VERIFIER|INDISPONIBLE)\\]");

    private DiagnosticPosteAnalyse() {
    }

    public static boolean secret(String ligne) {
        return SECRET.matcher(ligne).find();
    }

    /** Lignes gardees, les memes pour l'ecran et pour le fichier : secret retire sur la ligne entiere, puis borne. */
    static List<String> lignesSures(String texte, int[] retirees) {
        List<String> lignes = new ArrayList<>();
        for (String l : (texte == null ? "" : texte).split("\\r?\\n")) {
            l = l.replace("\uFEFF", "");
            if (secret(l)) {
                retirees[0]++;
                continue;
            }
            if (l.trim().isEmpty()) {
                continue;
            }
            if (lignes.size() >= MAX_LIGNES) {
                break;
            }
            lignes.add(l.length() > MAX_LONGUEUR ? l.substring(0, MAX_LONGUEUR) : l);
        }
        return lignes;
    }

    public static JSONObject analyser(String texte) {
        JSONArray parties = new JSONArray();
        JSONArray anomalies = new JSONArray();
        JSONObject courante = new JSONObject().put("titre", "ENTETE").put("lignes", new JSONArray());
        int[] compte = { 0 };
        List<String> lignes = lignesSures(texte, compte);
        int retirees = compte[0];
        for (String l : lignes) {
            String t = l.trim();
            if (t.startsWith("=== ") && t.endsWith(" ===") && t.length() > 8) {
                if (courante.getJSONArray("lignes").length() > 0 || !"ENTETE".equals(courante.getString("titre"))) {
                    parties.put(courante);
                }
                courante = new JSONObject().put("titre", t.substring(4, t.length() - 4).trim()).put("lignes",
                        new JSONArray());
                continue;
            }
            if (t.isEmpty()) {
                continue;
            }
            courante.getJSONArray("lignes").put(l);
            java.util.regex.Matcher m = ANOMALIE.matcher(t);
            if (m.find()) {
                anomalies.put(new JSONObject().put("partie", courante.getString("titre")).put("nature", m.group(1))
                        .put("ligne", t));
            }
        }
        if (courante.getJSONArray("lignes").length() > 0 || !"ENTETE".equals(courante.getString("titre"))) {
            parties.put(courante);
        }
        return new JSONObject().put("parties", parties).put("anomalies", anomalies).put("lignesRetirees", retirees);
    }

    /** Texte du fichier a telecharger : exactement les lignes de l'ecran, titres des parties compris. */
    public static String texteSur(String texte) {
        StringBuilder sb = new StringBuilder();
        for (String l : lignesSures(texte, new int[1])) {
            sb.append(l).append("\r\n");
        }
        return sb.toString();
    }
}
