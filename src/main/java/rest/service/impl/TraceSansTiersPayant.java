package rest.service.impl;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Point 4 du 10/12 (defaut suspecte, non reproduit) : trace de diagnostic quand l'ecran de vente affiche « Veuillez
 * ajouter un tiers-payant a la vente ». Une ligne du journal du serveur, faite uniquement d'identifiants techniques de
 * composants et de compteurs : aucun client, matricule, organisme ni contenu de la vente. Tout champ inattendu est
 * ignore, toute valeur hors format est remplacee par « ? ».
 */
public final class TraceSansTiersPayant {

    private static final Pattern ID_COMPOSANT = Pattern.compile("(form|panel|container|fieldset|ext-comp)-[0-9]{1,7}");
    private static final Set<String> EVENEMENTS = Set.of("ajout", "retrait", "aucun");
    private static final Set<String> EFFETS = Set.of("actuel", "simple", "mieux", "defaut");
    private static final DateTimeFormatter HEURE = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    public static final int MAX_PAR_SESSION = 20;

    private TraceSansTiersPayant() {
    }

    /**
     * 20 traces au plus par session : vrai si celle-ci peut etre ecrite (compteur dans la session). Synchronise (retour
     * Codex n 3 : deux appels simultanes depassaient le plafond) ; les traces sont rares, le verrou ne coute rien.
     */
    public static synchronized boolean autoriser(javax.servlet.http.HttpSession session) {
        Integer deja = (Integer) session.getAttribute("traceSansTp");
        int n = deja == null ? 0 : deja;
        if (n >= MAX_PAR_SESSION) {
            return false;
        }
        session.setAttribute("traceSansTp", n + 1);
        return true;
    }

    public static String ligne(JSONObject t, LocalDateTime quand) {
        JSONObject e = t == null ? new JSONObject() : t;
        return "Vente sans tiers payant trouve (message affiche) : heure " + HEURE.format(quand)
                + " ; reference tpContainerForm : detruite " + booleen(e, "refDetruite") + ", id " + id(e.opt("refId"))
                + ", visible " + booleen(e, "refVisible") + " ; formulaire visible : id " + id(e.opt("visibleId"))
                + " ; formulaires TP " + entier(e, "formulaires") + " ; blocs TP : formulaire vise "
                + entier(e, "blocsRef") + ", formulaire visible " + entier(e, "blocsVisible") + " ; ecrans de vente "
                + entier(e, "ecrans") + " ; dernier evenement de la grille " + parmi(e.opt("evenement"), EVENEMENTS)
                + " ; VENTE_EFFET_CHARGEMENT " + parmi(e.opt("effet"), EFFETS);
    }

    private static String booleen(JSONObject e, String cle) {
        Object v = e.opt(cle);
        return v instanceof Boolean ? v.toString() : "?";
    }

    private static String entier(JSONObject e, String cle) {
        Object v = e.opt(cle);
        if (v instanceof Number) {
            long n = ((Number) v).longValue();
            if (n >= 0 && n <= 999 && n == ((Number) v).doubleValue()) {
                return Long.toString(n);
            }
        }
        return "?";
    }

    private static String id(Object v) {
        return v instanceof String && ID_COMPOSANT.matcher((String) v).matches() ? (String) v : "?";
    }

    private static String parmi(Object v, Set<String> admis) {
        return v instanceof String && admis.contains(v) ? (String) v : "?";
    }
}
