package rest.service.extranet.tedis;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.jsoup.Jsoup;
import rest.service.extranet.commun.ExtranetException;
import rest.service.extranet.commun.FichiersExtranet;
import rest.service.extranet.commun.Normalisation;
import rest.service.extranet.commun.TransportExtranet;
import rest.service.extranet.tedis.ListeTedis.Colonne;
import rest.service.extranet.tedis.ListeTedis.Genre;
import rest.service.extranet.ubipharm.ListesUbipharmParseur.Ligne;

/**
 * Lecture des listes TEDIS sur le site reconstruit (releve du 27/12) : chaque liste est une operation de lecture du
 * serveur de TEDIS, qui repond en JSON. Toute reponse qui ne ressemble pas au releve (tableau absent, objet attendu,
 * champ obligatoire manquant, total non atteint) arrete la collecte : jamais de liste incomplete. Aucune valeur n'est
 * journalisee.
 */
public final class ListesTedisLecteur {

    /** Au-dela : la liste n'est pas lue (le catalogue comptait 16 940 produits le 08/11). */
    public static final int LIGNES_MAX = 30000;
    /** Au-dela : quinzaines ou commandes en attente ne sont pas toutes lues. */
    static final int SOUS_LISTES_MAX = 60;
    static final int LONGUEUR_CELLULE = 1000;
    /** Taille de extranet_liste_ligne.agence ; le libelle entier reste dans la premiere cellule. */
    static final int AGENCE_MAX = 20;
    /** Lignes demandees par page du catalogue ; le serveur peut en rendre moins, la suite part du nombre recu. */
    static final int PAGE_CATALOGUE = 1000;
    /** Garde-fou : pages lues au plus pour le catalogue. */
    static final int PAGES_MAX = 700;
    /** Profondeur lue : commandes, reclamations (jours) et factures (annees). */
    static final int JOURS_COMMANDES = 90;
    static final int JOURS_RECLAMATIONS = 365;
    static final int ANNEES_FACTURES = 3;
    private static final Pattern IDENTIFIANT = Pattern.compile("[0-9A-Za-z_-]{1,40}");
    private static final Pattern CIP = Pattern.compile("\\d{6,14}");
    private static final Pattern NOMBRE = Pattern.compile("-?\\d+(\\.\\d+)?");
    private static final Pattern JOUR_COLLE = Pattern.compile("\\d{8}");
    private static final Pattern JOUR_ISO = Pattern.compile("\\d{4}-\\d{2}-\\d{2}.*");

    /** Lignes lues. */
    public static final class Resultat {
        public final List<Ligne> lignes;

        Resultat(List<Ligne> lignes) {
            this.lignes = Collections.unmodifiableList(lignes);
        }
    }

    private ListesTedisLecteur() {
    }

    public static Resultat lire(TransportExtranet t, ListeTedis l) throws ExtranetException {
        return lire(t, l, LocalDate.now());
    }

    static Resultat lire(TransportExtranet t, ListeTedis l, LocalDate jour) throws ExtranetException {
        if (t == null || l == null) {
            throw new IllegalArgumentException("transport et liste attendus");
        }
        List<Ligne> lignes = new ArrayList<>();
        switch (l.mode) {
        case CATALOGUE:
            catalogue(t, l, lignes);
            break;
        case RUBRIQUE: {
            String[] agence = agencePrincipale(t);
            lignes.addAll(objets(l,
                    tableau(l,
                            racine(l, t.operation(l.operation,
                                    new JSONObject().put("p_rubrique", l.filtre).put("p_agence_id", id(agence[0])))),
                            "lignes"),
                    agence[1], 0));
            break;
        }
        case PROMOTIONS:
            lignes.addAll(objets(l, tableau(l,
                    racine(l, t.operation(l.operation, new JSONObject().put("p_type", Integer.parseInt(l.filtre)))),
                    "lignes"), null, 0));
            break;
        case COMMANDES:
            lignes.addAll(
                    objets(l, tableau(l, racine(l, t.operation(l.operation, periode(jour, JOURS_COMMANDES))), l.filtre),
                            null, 0));
            break;
        case RECLAMATIONS:
            lignes.addAll(objets(l, liste(l, t.operation(l.operation, periode(jour, JOURS_RECLAMATIONS))), null, 0));
            break;
        case BL_QUINZAINE:
            for (String[] q : choix(l, liste(l, t.operation("en_ligne_quinzaines", new JSONObject())), "libelle")) {
                lignes.addAll(objets(l, tableau(l,
                        racine(l, t.operation(l.operation, new JSONObject().put("p_quinzaine_id", q[0]))), l.filtre),
                        q[1], lignes.size()));
                borner(l, lignes.size());
            }
            break;
        case FACTURES_ANNEES:
            for (int a = jour.getYear(); a > jour.getYear() - ANNEES_FACTURES; a--) {
                lignes.addAll(objets(l, liste(l, t.operation(l.operation, new JSONObject().put("p_annee", a))),
                        String.valueOf(a), lignes.size()));
                borner(l, lignes.size());
            }
            break;
        default:
            for (String[] c : choix(l, liste(l, t.operation("en_ligne_commandes_attente_liste", new JSONObject())),
                    "created_at")) {
                lignes.addAll(objets(l, liste(l, t.operation(l.operation, new JSONObject().put("p_id", id(c[0])))),
                        instant(c[1]), lignes.size()));
                borner(l, lignes.size());
            }
        }
        borner(l, lignes.size());
        return new Resultat(lignes);
    }

    /**
     * Catalogue page par page jusqu'au total annonce : une page vide avant le total, ou un total qui change, arrete la
     * collecte. Un produit deja lu (liste modifiee pendant la lecture) la rend incomplete : refusee aussi.
     */
    private static void catalogue(TransportExtranet t, ListeTedis l, List<Ligne> lignes) throws ExtranetException {
        String[] agence = agencePrincipale(t);
        java.util.Set<String> vus = new java.util.HashSet<>();
        int total = -1;
        for (int page = 0; page < PAGES_MAX; page++) {
            JSONObject r = racine(l,
                    t.operation(l.operation,
                            new JSONObject().put("p_agence_id", id(agence[0])).put("p_q", JSONObject.NULL)
                                    .put("p_famille", JSONObject.NULL).put("p_nature", JSONObject.NULL)
                                    .put("p_laboratoire", JSONObject.NULL).put("p_ids", JSONObject.NULL)
                                    .put("p_disponible", JSONObject.NULL).put("p_tri", "designation")
                                    .put("p_offset", lignes.size()).put("p_limite", PAGE_CATALOGUE)));
            int annonce = r.optInt("total", -1);
            if (annonce < 0) {
                throw inattendue(l, "total des produits absent de la réponse");
            }
            borner(l, annonce);
            if (total >= 0 && annonce != total) {
                throw inattendue(l, "le catalogue a changé pendant la lecture, relancez-la");
            }
            total = annonce;
            JSONArray a = tableau(l, r, "lignes");
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                String cle = o == null ? "" : texte(o.opt("id"));
                if (cle.isEmpty() || !vus.add(cle)) {
                    throw inattendue(l, "produit sans identifiant ou lu deux fois, relancez la lecture");
                }
            }
            lignes.addAll(objets(l, a, agence[1], lignes.size()));
            if (lignes.size() == total) {
                return;
            }
            if (a.length() == 0 || lignes.size() > total) {
                break;
            }
        }
        throw inattendue(l, lignes.size() + " produits reçus sur " + total + " annoncés");
    }

    /* ================================================================ reponses */

    static JSONObject racine(ListeTedis l, String texte) throws ExtranetException {
        try {
            return new JSONObject(texte);
        } catch (JSONException e) {
            throw inattendue(l, "objet attendu dans la réponse");
        }
    }

    /** Reponse faite d'un tableau ; « null » (aucune ligne) vaut un tableau vide, comme sur le site. */
    static JSONArray liste(ListeTedis l, String texte) throws ExtranetException {
        if (texte == null || "null".equals(texte.trim())) {
            return new JSONArray();
        }
        try {
            JSONArray a = new JSONArray(texte);
            borner(l, a.length());
            return a;
        } catch (JSONException e) {
            throw inattendue(l, "tableau attendu dans la réponse");
        }
    }

    static JSONArray tableau(ListeTedis l, JSONObject racine, String cle) throws ExtranetException {
        if (racine.has(cle) && racine.isNull(cle)) {
            return new JSONArray();
        }
        JSONArray a = racine.optJSONArray(cle);
        if (a == null) {
            throw inattendue(l, "tableau « " + cle + " » absent de la réponse");
        }
        borner(l, a.length());
        return a;
    }

    /** {id, nom} de l'agence proposee par defaut au client. */
    static String[] agencePrincipale(TransportExtranet t) throws ExtranetException {
        ListeTedis l = ListeTedis.TEDIS_CATALOGUE;
        JSONObject r = racine(l, t.operation("en_ligne_catalogue_filtres", new JSONObject()));
        String defaut = texte(r.opt("agence_defaut"));
        JSONArray agences = tableau(l, r, "agences");
        for (int i = 0; i < agences.length(); i++) {
            JSONObject a = agences.optJSONObject(i);
            if (a != null && !defaut.isEmpty() && defaut.equals(texte(a.opt("id")))) {
                return new String[] { verifie(l, defaut), borne(Normalisation.texte(a.optString("nom", ""))) };
            }
        }
        throw inattendue(l, "agence du client introuvable");
    }

    /** {identifiant, libelle} de chaque quinzaine ou commande en attente. */
    static List<String[]> choix(ListeTedis l, JSONArray a, String libelle) throws ExtranetException {
        if (a.length() > SOUS_LISTES_MAX) {
            throw inattendue(l, a.length() + " choix, au-delà de " + SOUS_LISTES_MAX);
        }
        List<String[]> r = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            JSONObject o = a.optJSONObject(i);
            if (o == null) {
                throw inattendue(l, "choix " + (i + 1) + " : objet attendu");
            }
            r.add(new String[] { verifie(l, texte(o.opt("id"))), texte(o.opt(libelle)) });
        }
        return r;
    }

    /**
     * Lignes d'un tableau d'objets ; {@code contexte} (agence, quinzaine, annee, commande) en premiere cellule.
     */
    static List<Ligne> objets(ListeTedis l, JSONArray data, String contexte, int depart) throws ExtranetException {
        List<Ligne> r = new ArrayList<>();
        for (int i = 0; i < data.length(); i++) {
            JSONObject o = data.optJSONObject(i);
            if (o == null) {
                throw inattendue(l, "ligne " + (i + 1) + " : objet attendu");
            }
            List<String> cellules = new ArrayList<>();
            if (l.colonneContexte() != null) {
                cellules.add(borne(contexte == null ? "" : contexte));
            }
            String reference = null;
            for (Colonne c : l.colonnes) {
                Object brut = null;
                boolean present = false;
                for (String cle : c.cles) {
                    present |= o.has(cle);
                    if (brut == null && !o.isNull(cle)) {
                        brut = o.opt(cle);
                    }
                }
                if (!present && c.obligatoire) {
                    throw inattendue(l, "champ « " + c.cles[0] + " » absent (ligne " + (i + 1) + ")");
                }
                String v = c.fixe != null ? c.fixe : valeur(brut, c.genre);
                cellules.add(v);
                if (c.genre == Genre.REFERENCE && !v.isEmpty()) {
                    reference = v;
                }
            }
            /* le CIP rattache la ligne au produit, meme quand la liste ne l'affiche pas (commandes en attente) */
            String cip = texte(o.opt("cip1"));
            String court = contexte == null || contexte.length() <= AGENCE_MAX ? contexte
                    : contexte.substring(0, AGENCE_MAX).trim();
            r.add(new Ligne(depart + r.size(), court, reference, CIP.matcher(cip).matches() ? cip : null, cellules,
                    document(l, o)));
        }
        return r;
    }

    /** BL de quinzaine : identifiant obligatoire pour fabriquer les fichiers TXT et CSV ; autres listes : null. */
    static java.util.Map<String, String> document(ListeTedis l, JSONObject o) throws ExtranetException {
        if (l.mode != ListeTedis.Mode.BL_QUINZAINE) {
            return null;
        }
        String s = FichiersExtranet.reference(texte(o.opt("id")));
        if (s == null) {
            throw new ExtranetException(ExtranetException.Nature.REPONSE_INATTENDUE,
                    "TEDIS, " + l.libelle + " : « id » absent ou illisible, liste non gardée");
        }
        return Collections.singletonMap("IDFACTURECLIENT", s);
    }

    /**
     * Valeur affichee : texte sans HTML ; montant sans zeros inutiles ; disponibilite Oui / Non ; jour en ISO ou en
     * JJ/MM/AAAA ; null : vide.
     */
    static String valeur(Object v, Genre g) {
        if (v == null || v == JSONObject.NULL) {
            return g == Genre.DISPO ? "Non" : "";
        }
        if (g == Genre.DISPO) {
            if (v instanceof Boolean) {
                return (Boolean) v ? "Oui" : "Non";
            }
            String s = texte(v);
            return NOMBRE.matcher(s).matches() && new BigDecimal(s).signum() > 0 ? "Oui" : "Non";
        }
        if (g == Genre.OUI) {
            return Boolean.TRUE.equals(v) || v instanceof String && !((String) v).trim().isEmpty() ? "Oui" : "";
        }
        if (g == Genre.TYPE_COMMANDE) {
            return "2".equals(texte(v)) ? "SPÉCIALE" : "NORMALE";
        }
        if (g == Genre.CANAL) {
            return canal(texte(v));
        }
        String s = texte(v);
        if (g == Genre.MONTANT && NOMBRE.matcher(s).matches()) {
            return nombre(new BigDecimal(s));
        }
        if (g == Genre.JOUR || g == Genre.JOUR_FRANCAIS) {
            String j = JOUR_COLLE.matcher(s).matches()
                    ? s.substring(0, 4) + "-" + s.substring(4, 6) + "-" + s.substring(6) : s;
            if (JOUR_ISO.matcher(j).matches()) {
                j = j.substring(0, 10);
                return g == Genre.JOUR ? j : j.substring(8) + "/" + j.substring(5, 7) + "/" + j.substring(0, 4);
            }
        }
        return borne(s);
    }

    /** Texte d'une valeur JSON : nombre sans exposant, HTML et espaces nettoyes ; vide si null. */
    static String texte(Object v) {
        if (v == null || v == JSONObject.NULL) {
            return "";
        }
        if (v instanceof Number) {
            return nombre(new BigDecimal(v.toString()));
        }
        String s = String.valueOf(v);
        if (s.indexOf('<') >= 0) {
            s = Jsoup.parseBodyFragment(s).body().text();
        }
        return Normalisation.texte(s);
    }

    static String nombre(BigDecimal b) {
        return b.signum() == 0 ? "0" : b.stripTrailingZeros().toPlainString();
    }

    /** Canal de la commande, avec les libelles du site. */
    static String canal(String c) {
        switch (c) {
        case "application_mobile":
        case "mobile":
            return "APPLICATION MOBILE";
        case "saisie":
        case "agence":
            return "AGENCE";
        case "telephone":
            return "TÉLÉPHONE";
        case "telemarket":
            return "TÉLÉMARKET";
        default:
            return borne(c.replace('_', ' ').toUpperCase(java.util.Locale.ROOT));
        }
    }

    /* ================================================================ outils */

    /** « 2026-12-27T10:05:33.12+00:00 » : « 27/12/2026 10:05 » (Abidjan est a l'heure universelle). */
    static String instant(String s) {
        try {
            return java.time.OffsetDateTime.parse(s.replace(' ', 'T')).withOffsetSameInstant(java.time.ZoneOffset.UTC)
                    .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"));
        } catch (java.time.format.DateTimeParseException e) {
            return borne(s);
        }
    }

    private static JSONObject periode(LocalDate jour, int jours) {
        return new JSONObject().put("p_debut", jour.minusDays(jours).toString()).put("p_fin", jour.toString());
    }

    /** Identifiant tel que le site l'envoie : nombre s'il en est un sans perte, texte sinon. */
    static Object id(String s) {
        return s.matches("[1-9]\\d{0,14}|0") ? (Object) Long.valueOf(s) : s;
    }

    private static String verifie(ListeTedis l, String id) throws ExtranetException {
        if (!IDENTIFIANT.matcher(id).matches()) {
            throw inattendue(l, "identifiant inattendu");
        }
        return id;
    }

    private static void borner(ListeTedis l, int n) throws ExtranetException {
        if (n > LIGNES_MAX) {
            throw new ExtranetException(ExtranetException.Nature.PAGINATION,
                    l.libelle + " : " + n + " lignes, au-delà de la limite de " + LIGNES_MAX);
        }
    }

    private static String borne(String s) {
        return s.length() > LONGUEUR_CELLULE ? s.substring(0, LONGUEUR_CELLULE) : s;
    }

    private static ExtranetException inattendue(ListeTedis l, String m) {
        return new ExtranetException(ExtranetException.Nature.REPONSE_INATTENDUE, "TEDIS, " + l.libelle + " : " + m);
    }
}
