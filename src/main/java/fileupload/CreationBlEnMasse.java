package fileupload;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Demande du 01/12 (import de BL en masse, lot B) : enchainement de la creation, sans base. Chaque BL coche est cree a
 * part ({@code creerUn}, une transaction par BL) : un BL en echec n'empeche pas les suivants. Le bilan a une ligne par
 * BL coche, dans l'ordre du fichier : IMPORTE, IGNORE (deja importe, deja saisi, absent du fichier) ou ECHEC.
 */
public final class CreationBlEnMasse {

    public static final String IMPORTE = "IMPORTE";
    public static final String IGNORE = "IGNORE";
    public static final String ECHEC = "ECHEC";

    private CreationBlEnMasse() {
    }

    /**
     * @param creerUn
     *            cree la commande d'un BL ; rend {resultat: IMPORTE|IGNORE, ...} ou leve une exception (BL en echec,
     *            rien n'est garde)
     */
    public static JSONObject creer(DecoupageBl.Resultat fichier, List<String> coches,
            Function<DecoupageBl.Bl, JSONObject> creerUn) {
        Set<String> demandes = new LinkedHashSet<>();
        for (String n : coches) {
            String r = NumeroBlImport.ranger(n);
            if (r != null) {
                demandes.add(r);
            }
        }
        JSONArray bilan = new JSONArray();
        int importes = 0;
        int ignores = 0;
        int echecs = 0;
        List<String> vus = new ArrayList<>();
        for (DecoupageBl.Bl bl : fichier.getBls()) {
            if (!demandes.contains(bl.getNumero())) {
                continue;
            }
            vus.add(bl.getNumero());
            JSONObject r;
            try {
                r = creerUn.apply(bl);
                if (r == null) {
                    r = new JSONObject().put("resultat", ECHEC).put("raison", "aucune réponse");
                }
            } catch (RuntimeException e) {
                r = new JSONObject().put("resultat", ECHEC).put("raison", raison(e));
            }
            r.put("numero", bl.getNumero());
            String res = r.optString("resultat");
            if (IMPORTE.equals(res)) {
                importes++;
            } else if (IGNORE.equals(res)) {
                ignores++;
            } else {
                r.put("resultat", ECHEC);
                echecs++;
            }
            bilan.put(r);
        }
        for (String n : demandes) {
            if (!vus.contains(n)) {
                bilan.put(new JSONObject().put("numero", n).put("resultat", IGNORE).put("raison", "absent du fichier"));
                ignores++;
            }
        }
        return new JSONObject().put("success", true).put("bilan", bilan).put("importes", importes)
                .put("ignores", ignores).put("echecs", echecs);
    }

    /** Raison lisible d'un echec : le message le plus profond, sans la pile. */
    static String raison(Throwable e) {
        Throwable t = e;
        String msg = null;
        int garde = 0;
        while (t != null && garde++ < 20) {
            if (t.getMessage() != null && !t.getMessage().isBlank()) {
                msg = t.getMessage();
            }
            t = t.getCause();
        }
        if (msg == null) {
            return "erreur inattendue (" + e.getClass().getSimpleName() + ")";
        }
        msg = msg.replaceAll("\\s+", " ").trim();
        return msg.length() > 200 ? msg.substring(0, 200) + "…" : msg;
    }
}
