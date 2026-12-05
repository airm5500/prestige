package rest.service.mobile;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.Locale;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Synchronisations des terminaux (05/12/2026) : regles sans base ni serveur, verifiees par
 * {@code SynchroTerminalReglesTest}.
 * <p>
 * Un envoi « depuis la file » d'un terminal porte l'en-tete {@code X-Officine} (identifiant de l'officine ou
 * l'operation a ete saisie) ou {@code X-Saisie-Le} (heure de la saisie hors ligne). Sans ces en-tetes, rien ne change :
 * pas de refus, pas de ligne de journal.
 */
public final class SynchroTerminalRegles {

    public static final String EN_TETE_OFFICINE = "X-Officine";
    public static final String EN_TETE_OFFICINE_NOM = "X-Officine-Nom";
    public static final String EN_TETE_SAISIE_LE = "X-Saisie-Le";
    public static final String EN_TETE_APPAREIL = "X-Appareil";
    public static final String EN_TETE_CLIENT_REF = "X-Client-Ref";

    public static final String RECUE = "RECUE";
    public static final String DEJA_RECUE = "DEJA_RECUE";
    public static final String REFUSEE = "REFUSEE";

    /** Operation saisie dans une autre officine : refusee, rien d'ecrit, le terminal la garde. */
    public static final String CODE_AUTRE_OFFICINE = "AUTRE_OFFICINE";
    /** Operation plus ancienne que KEY_SYNCHRO_AGE_MAX_HEURES : refusee, rien d'ecrit. */
    public static final String CODE_TROP_ANCIENNE = "TROP_ANCIENNE";
    /** Refus du serveur sans code propre (reponse {success:false}). */
    public static final String CODE_REFUS = "REFUS";

    /** Statut HTTP des deux refus propres aux synchronisations. */
    public static final int STATUT_REFUS = 409;

    /**
     * Age maximal par defaut (demande du 05/12) : 72 h couvrent une fin de semaine, un pont ou une coupure d'un jour.
     * Valeur livree par V8.3.0 et reprise quand le parametre est absent ou illisible.
     */
    public static final int AGE_MAX_DEFAUT_HEURES = 72;

    private static final Pattern OFFICINE = Pattern.compile("[A-Za-z0-9-]{1,40}");
    private static final Pattern APPAREIL = Pattern.compile("[0-9a-fA-F]{12,64}");
    private static final Pattern CODE = Pattern.compile("[A-Za-z0-9_]{1,30}");
    /** Longueur gardee de l'empreinte de l'appareil (jamais l'empreinte entiere). */
    public static final int LONGUEUR_APPAREIL = 12;

    private SynchroTerminalRegles() {
    }

    /** L'envoi vient de la file d'un terminal (au moins un des deux en-tetes, non vide). */
    public static boolean depuisFile(String officine, String saisieLe) {
        return !vide(officine) || !vide(saisieLe);
    }

    /** Identifiant d'officine recu, nettoye ; null s'il est vide ou mal forme. */
    public static String officine(String v) {
        if (vide(v)) {
            return null;
        }
        String s = v.trim();
        return OFFICINE.matcher(s).matches() ? s.toLowerCase(Locale.ROOT) : null;
    }

    /**
     * Heure de saisie : ISO avec decalage ({@code 2026-12-05T08:15:00Z}, {@code …+00:00}), ISO local
     * ({@code 2026-12-05T08:15:00}, heure du serveur) ou millisecondes depuis 1970. Null si vide ou illisible.
     */
    public static LocalDateTime saisieLe(String v, ZoneId zone) {
        if (vide(v)) {
            return null;
        }
        String s = v.trim();
        try {
            if (s.matches("\\d{10,15}")) {
                return LocalDateTime.ofInstant(Instant.ofEpochMilli(Long.parseLong(s)), zone).withNano(0);
            }
            if (s.endsWith("Z") || s.matches(".*[+-]\\d{2}:?\\d{2}$")) {
                return OffsetDateTime.parse(s).atZoneSameInstant(zone).toLocalDateTime().withNano(0);
            }
            return LocalDateTime.parse(s).withNano(0);
        } catch (DateTimeParseException | NumberFormatException e) {
            return null;
        }
    }

    /**
     * Valeur de KEY_SYNCHRO_AGE_MAX_HEURES : un entier positif ou nul est pris tel quel (0 = aucune limite, regle
     * expres) ; absent, vide, illisible ou negatif : {@link #AGE_MAX_DEFAUT_HEURES}.
     */
    public static int ageMax(String valeur) {
        if (valeur == null || valeur.trim().isEmpty()) {
            return AGE_MAX_DEFAUT_HEURES;
        }
        try {
            int n = Integer.parseInt(valeur.trim());
            return n >= 0 ? n : AGE_MAX_DEFAUT_HEURES;
        } catch (NumberFormatException e) {
            return AGE_MAX_DEFAUT_HEURES;
        }
    }

    /**
     * Refus d'un envoi depuis la file, AVANT toute ecriture ; null s'il passe.
     *
     * @param officineLocale
     *            identifiant de cette base (null : migration non passee, aucun controle)
     * @param officineRecue
     *            en-tete X-Officine brut
     * @param saisie
     *            heure de saisie lue (null : inconnue, aucun controle d'age)
     * @param ageMaxHeures
     *            0 ou moins : aucune limite
     */
    public static String refus(String officineLocale, String officineRecue, LocalDateTime saisie, int ageMaxHeures,
            LocalDateTime maintenant) {
        String locale = officine(officineLocale), recue = officine(officineRecue);
        if (!vide(officineRecue) && locale != null && !locale.equals(recue)) {
            return CODE_AUTRE_OFFICINE;
        }
        if (ageMaxHeures > 0 && saisie != null && saisie.isBefore(maintenant.minusHours(ageMaxHeures))) {
            return CODE_TROP_ANCIENNE;
        }
        return null;
    }

    /** Corps JSON du refus (statut 409) : code reconnaissable, texte a afficher, et ce que le terminal doit faire. */
    public static JSONObject corpsRefus(String code, String nomOfficine, int ageMaxHeures) {
        String nom = vide(nomOfficine) ? "cette officine" : "« " + nomOfficine.trim() + " »";
        JSONObject o = new JSONObject().put("success", false).put("code", code).put("synchronisation", true);
        if (CODE_AUTRE_OFFICINE.equals(code)) {
            String m = "Opération saisie dans une autre officine : elle n'a pas été enregistrée dans " + nom
                    + ". Gardez-la et envoyez-la depuis l'officine où elle a été saisie.";
            return o.put("garder", true).put("msg", m).put("msgAppli", m);
        }
        String m = "Opération saisie il y a plus de " + ageMaxHeures + (ageMaxHeures > 1 ? " heures" : " heure")
                + " : elle n'a pas été enregistrée dans " + nom + ". Faites-la reprendre par l'officine.";
        return o.put("garder", false).put("msg", m).put("msgAppli", m);
    }

    /** 12 premiers caracteres de l'empreinte (hexadecimale) de l'appareil ; null si absente ou mal formee. */
    public static String appareil(String v) {
        if (vide(v) || !APPAREIL.matcher(v.trim()).matches()) {
            return null;
        }
        return v.trim().substring(0, LONGUEUR_APPAREIL).toLowerCase(Locale.ROOT);
    }

    /** Cle X-Client-Ref gardee (64 caracteres au plus, comme mobile_client_ref) ; null sinon. */
    public static String cle(String v) {
        if (vide(v)) {
            return null;
        }
        String s = v.trim();
        return s.length() > MobileClientRefService.LONGUEUR_MAX ? null : s;
    }

    /** Nom d'officine annonce par le terminal (X-Officine-Nom), nettoye comme X-Poste. */
    public static String nom(String v) {
        if (vide(v)) {
            return null;
        }
        String d = v;
        try {
            d = java.net.URLDecoder.decode(v, "UTF-8");
        } catch (Exception e) {
            d = v;
        }
        return util.ContexteRequete.nomPoste(d);
    }

    /** « POST v1/vente/add/vno » : methode et chemin, 200 caracteres au plus. */
    public static String route(String methode, String chemin) {
        String c = chemin == null ? "" : chemin.startsWith("/") ? chemin.substring(1) : chemin;
        String r = (methode == null ? "" : methode.toUpperCase(Locale.ROOT) + " ") + c;
        return r.length() > 200 ? r.substring(0, 200) : r;
    }

    /** Type d'operation lu dans le chemin (liste de docs/notices/SYNCHRONISATIONS_TERMINAUX.md). */
    public static String typeOperation(String chemin) {
        String c = chemin == null ? "" : chemin.startsWith("/") ? chemin.substring(1) : chemin;
        if (c.startsWith("v1/vente/")) {
            return c.endsWith("/annuler") ? "ANNULATION_VENTE" : "VENTE";
        }
        if (c.startsWith("v1/retourfournisseur/")) {
            return "RETOUR_FRS";
        }
        if (c.startsWith("v1/commande/") || c.startsWith("v1/reception/")) {
            return "RECEPTION_BL";
        }
        if (c.startsWith("v1/ajustement")) {
            return "AJUSTEMENT";
        }
        if (patient(c)) {
            return "ORDONNANCE_CLIENT";
        }
        if (c.startsWith("v1/reserve/") || c.startsWith("v1/suggestion-reserve/")) {
            return "RESERVE";
        }
        if (c.startsWith("v1/suggestion-pharmaml/")) {
            return "COMMANDE";
        }
        if (c.startsWith("v1/rh/moi/demandes")) {
            return "DEMANDE_RH";
        }
        if (c.startsWith("v1/rh/") || c.startsWith("v1/borne-pointage/") || c.startsWith("v1/mobile/pointages")) {
            return "POINTAGE";
        }
        if (c.startsWith("v1/paiements-mobile")) {
            return "PAIEMENT";
        }
        if (c.startsWith("v1/ticket-monnaie")) {
            return "TICKET_MONNAIE";
        }
        if (c.startsWith("v1/inventaire")) {
            return "INVENTAIRE";
        }
        return "AUTRE";
    }

    /** Routes dont la cle anti-doublon n'est pas dans mobile_client_ref (le serveur la garde ailleurs). */
    public static boolean clePropre(String type) {
        return "TICKET_MONNAIE".equals(type) || "PAIEMENT".equals(type) || "INVENTAIRE".equals(type);
    }

    /** Routes de donnees de patients : seul le code d'un refus est garde, jamais son texte. */
    public static boolean patient(String chemin) {
        String c = chemin == null ? "" : chemin.startsWith("/") ? chemin.substring(1) : chemin;
        return c.startsWith("v1/ordonnance-client");
    }

    /** Resultat d'un envoi : RECUE, DEJA_RECUE ou REFUSEE, avec code et motif. */
    public static final class Resultat {
        public final String resultat;
        public final String code;
        public final String motif;

        Resultat(String resultat, String code, String motif) {
            this.resultat = resultat;
            this.code = code;
            this.motif = motif;
        }
    }

    /**
     * Resultat lu dans la reponse.
     *
     * @param statut
     *            statut HTTP
     * @param corps
     *            corps de la reponse s'il est du texte (null sinon)
     * @param cleDejaConnue
     *            la cle X-Client-Ref etait deja enregistree avant l'envoi
     * @param chemin
     *            route (pour ne jamais garder le texte d'un refus sur une donnee de patient)
     */
    public static Resultat resultat(int statut, String corps, boolean cleDejaConnue, String chemin) {
        JSONObject o = json(corps);
        boolean refuse = statut < 200 || statut >= 300 || (o != null && faux(o.opt("success")));
        if (!refuse) {
            boolean deja = cleDejaConnue || (o != null && o.optBoolean("deja", false));
            return new Resultat(deja ? DEJA_RECUE : RECUE, null, null);
        }
        String code = o == null ? null : o.optString("code", null);
        if (code == null || !CODE.matcher(code).matches()) {
            code = statut >= 200 && statut < 300 ? CODE_REFUS : "HTTP_" + statut;
        }
        String motif = null;
        if (o != null && !patient(chemin)) {
            for (String k : new String[] { "msgAppli", "msg", "message", "errors" }) {
                Object m = o.opt(k);
                if (m instanceof String && !((String) m).trim().isEmpty()) {
                    motif = ((String) m).trim();
                    break;
                }
            }
        }
        if (motif != null && motif.length() > 255) {
            motif = motif.substring(0, 254) + "…";
        }
        return new Resultat(REFUSEE, code, motif);
    }

    private static boolean faux(Object v) {
        if (v instanceof Boolean) {
            return !((Boolean) v);
        }
        if (v instanceof Number) {
            return ((Number) v).intValue() == 0;
        }
        return v instanceof String && ("false".equalsIgnoreCase((String) v) || "0".equals(v));
    }

    private static JSONObject json(String corps) {
        if (corps == null) {
            return null;
        }
        String s = corps.trim();
        if (!s.startsWith("{") || s.length() > 2_000_000) {
            return null;
        }
        try {
            return new JSONObject(s);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static boolean vide(String v) {
        return v == null || v.trim().isEmpty();
    }
}
