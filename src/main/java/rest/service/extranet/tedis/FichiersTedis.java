package rest.service.extranet.tedis;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.extranet.commun.ExtranetException;
import rest.service.extranet.commun.TransportExtranet;

/**
 * Fichiers TXT et CSV d'un BL TEDIS. Depuis le 27/12, ils ne sont plus fabriques par le serveur mais par la page, a
 * partir du detail du BL : Prestige applique exactement les memes regles (ordre, CIP, prix de cession, quantite, TVA,
 * prix public, lot, peremption, designation, UG ; separateurs et fins de ligne de l'ancien extranet), pour que l'import
 * des BL reste identique.
 */
public final class FichiersTedis {

    private static final Pattern NOMBRE_TEXTE = Pattern.compile("^-?\\d+([.,]\\d+)?$");

    private FichiersTedis() {
    }

    public static byte[] fichier(TransportExtranet t, String idBl, String format) throws ExtranetException {
        String texte = t.operation("en_ligne_bl_detail",
                new JSONObject().put("p_facture_id", ListesTedisLecteur.id(idBl)));
        JSONArray lignes;
        try {
            lignes = "null".equals(texte.trim()) ? new JSONArray() : new JSONArray(texte);
        } catch (JSONException e) {
            throw inattendue("détail illisible");
        }
        if (lignes.length() == 0) {
            throw inattendue("aucune ligne pour ce BL : relisez la liste");
        }
        return contenu(lignes, format).getBytes(StandardCharsets.UTF_8);
    }

    static String contenu(JSONArray lignes, String format) throws ExtranetException {
        boolean txt = "TXT".equals(format);
        StringBuilder s = new StringBuilder();
        for (int i = 0; i < lignes.length(); i++) {
            JSONObject o = lignes.optJSONObject(i);
            if (o == null) {
                throw inattendue("ligne " + (i + 1) + " illisible");
            }
            List<String> c = new ArrayList<>();
            for (String v : cellules(i + 1, o)) {
                c.add(txt ? v.replaceAll("[\\t\\r\\n]", " ") : csv(v));
            }
            /* « \r\r\n » : fin de ligne du TXT de TEDIS, telle quelle */
            s.append(String.join(txt ? "\t" : ";", c)).append(txt ? "\r\r\n" : "\r\n");
        }
        return s.toString();
    }

    private static List<String> cellules(int ordre, JSONObject o) throws ExtranetException {
        for (String cle : new String[] { "quantite", "prix_cession_ht", "designation" }) {
            if (o.isNull(cle)) {
                throw inattendue("champ « " + cle + " » absent (ligne " + ordre + ")");
            }
        }
        JSONArray e = o.optJSONArray("export");
        List<String> r = new ArrayList<>();
        r.add(String.valueOf(ordre));
        r.add(premier(element(e, 1), o.opt("cip1"), o.opt("code")));
        r.add(brut(o.opt("prix_cession_ht")));
        r.add(brut(o.opt("quantite")));
        Object tva = element(e, 4);
        r.add(vide(tva) ? taux(o.opt("taux_tva")) : brut(tva));
        r.add(brut(o.opt("prix_public_ttc")));
        r.add(brut(o.opt("numero_lot")));
        Object peremption = element(e, 7);
        r.add(vide(peremption) ? brut(o.opt("date_peremption")).replace("-", "") : brut(peremption));
        r.add(brut(o.opt("designation")));
        r.add(brut(o.opt("quantite_gratuite")));
        return r;
    }

    private static Object element(JSONArray a, int i) {
        return a == null || i >= a.length() ? null : a.opt(i);
    }

    private static boolean vide(Object v) {
        return v == null || v == JSONObject.NULL;
    }

    private static String premier(Object... v) {
        for (Object x : v) {
            if (!vide(x)) {
                return brut(x);
            }
        }
        return "";
    }

    /** Valeur ecrite comme le ferait la page : nombre sans zero inutile, texte tel quel, vide si absent. */
    private static String brut(Object v) {
        return vide(v) ? ""
                : v instanceof Number ? ListesTedisLecteur.nombre(new BigDecimal(v.toString())) : v.toString();
    }

    /** Taux rendu en fraction (0.18) : pourcentage (18), quatre decimales au plus ; 0 si absent. */
    private static String taux(Object v) {
        try {
            return vide(v) ? "0" : ListesTedisLecteur.nombre(
                    new BigDecimal(v.toString().trim()).movePointRight(2).setScale(4, java.math.RoundingMode.HALF_UP));
        } catch (NumberFormatException e) {
            return "0";
        }
    }

    private static String csv(String v) {
        String s = !v.isEmpty() && "=+-@".indexOf(v.charAt(0)) >= 0 && !NOMBRE_TEXTE.matcher(v).matches() ? "'" + v : v;
        return s.matches("(?s).*[;\"\\r\\n].*") ? "\"" + s.replace("\"", "\"\"") + "\"" : s;
    }

    private static ExtranetException inattendue(String m) {
        return new ExtranetException(ExtranetException.Nature.REPONSE_INATTENDUE, "TEDIS, fichier du BL : " + m);
    }
}
