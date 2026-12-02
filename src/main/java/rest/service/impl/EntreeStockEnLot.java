package rest.service.impl;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import util.Constant;

/**
 * Demande du 02/12 : regles de l'entree en stock de plusieurs BL en une fois (cases a cocher de « Gestion des entrées
 * »), sans acces a la base : demandes retenues, bons ignores, bilan. Le traitement est dans
 * {@link EntreeStockBlLotService}.
 */
public final class EntreeStockEnLot {

    public static final String ENTRE = "ENTRE";
    public static final String IGNORE = "IGNORE";
    public static final String ECHEC = "ECHEC";
    /** Plafond d'une demande (bien au-dela d'une journee de livraisons) : les BL suivants ne sont pas traites. */
    public static final int PLAFOND = 1000;

    private EntreeStockEnLot() {
    }

    /**
     * Identifiants demandes : non vides, sans espaces de bord, chacun une fois, dans l'ordre, au plus {@code plafond}.
     */
    public static List<String> demandes(JSONArray ids, int plafond) {
        Set<String> l = new LinkedHashSet<>();
        if (ids != null) {
            for (int i = 0; i < ids.length() && l.size() < plafond; i++) {
                Object o = ids.opt(i);
                if (o instanceof String && !((String) o).isBlank()) {
                    l.add(((String) o).trim());
                }
            }
        }
        return new ArrayList<>(l);
    }

    /** Raison d'ignorer un bon selon son statut, ou null s'il peut entrer en stock (statut « enable »). */
    public static String raisonIgnore(String statut) {
        if (statut == null) {
            return "Bon introuvable";
        }
        switch (statut) {
        case Constant.STATUT_ENABLE:
            return null;
        case Constant.STATUT_IS_CLOSED:
            return "Bon déjà entré en stock";
        case Constant.STATUT_DELETE:
            return "Bon supprimé";
        default:
            return "Bon dans un état inattendu (" + statut + ")";
        }
    }

    /** Bilan : une ligne par demande ; les compteurs sont recomptes sur les lignes. */
    public static final class Bilan {

        private final JSONArray lignes = new JSONArray();
        private int entres;
        private int ignores;
        private int echecs;

        public void ajouter(JSONObject ligne) {
            String r = ligne.optString("resultat");
            if (ENTRE.equals(r)) {
                entres++;
            } else if (IGNORE.equals(r)) {
                ignores++;
            } else {
                echecs++;
            }
            lignes.put(ligne);
        }

        public JSONObject json() {
            return new JSONObject().put("success", true).put("entres", entres).put("ignores", ignores)
                    .put("echecs", echecs).put("bilan", lignes);
        }
    }
}
