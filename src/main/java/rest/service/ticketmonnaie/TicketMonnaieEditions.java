package rest.service.ticketmonnaie;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Plan du 04/12, point 3 : impression A4 et export CSV / Excel des onglets « Liste », « Inventaire » et « Accords » du
 * menu « Tickets monnaie ». Les lignes viennent des memes reponses que l'ecran (toute la selection, pas la seule page
 * affichee), dans le meme ordre et avec les memes libelles : l'edition se rapproche de l'ecran ligne par ligne.
 */
public final class TicketMonnaieEditions {

    /** Un tableau a editer : titre, colonnes (montants a droite), lignes (montants en Integer). */
    public static final class Tableau {
        public final String titre;
        public final String[] entetes;
        public final float[] largeurs;
        public final boolean[] droite;
        public final List<Object[]> lignes = new ArrayList<>();

        Tableau(String titre, String[] entetes, float[] largeurs, boolean[] droite) {
            this.titre = titre;
            this.entetes = entetes;
            this.largeurs = largeurs;
            this.droite = droite;
        }
    }

    private TicketMonnaieEditions() {
    }

    /** Libelle de l'etat, comme l'ecran. */
    public static String etat(String statut) {
        if (statut == null) {
            return "";
        }
        switch (statut) {
        case "EN_COURS":
            return "En cours";
        case "SOLDE":
            return "Soldé";
        case "ANNULE":
            return "Annulé";
        case "BLOQUE":
            return "Bloqué";
        default:
            return statut;
        }
    }

    private static Integer entier(JSONObject o, String cle) {
        return o.optInt(cle, 0);
    }

    /** Onglet « Liste » : reponse de TicketMonnaieService.lister (toutes les lignes). */
    public static Tableau liste(JSONObject r) {
        Tableau t = new Tableau("Tickets monnaie - liste",
                new String[] { "N°", "Créé le", "État", "Client", "Vente", "Initial", "Utilisé", "Remboursé", "Filtre",
                        "Solde" },
                new float[] { 11, 10, 7, 20, 11, 8, 8, 8, 8, 8 },
                new boolean[] { false, false, false, false, false, true, true, true, true, true });
        JSONArray d = r.optJSONArray("data");
        for (int i = 0; d != null && i < d.length(); i++) {
            JSONObject l = d.getJSONObject(i);
            t.lignes.add(new Object[] { l.optString("numero"), l.optString("le"), etat(l.optString("statut")),
                    l.optString("client"), l.optString("vente"), entier(l, "initial"), entier(l, "utilise"),
                    entier(l, "rembourse"), entier(l, "montantFiltre"), entier(l, "solde") });
        }
        return t;
    }

    /** Onglet « Accords » : reponse de TicketMonnaieAccordService.lister. */
    public static Tableau accords(JSONObject r) {
        Tableau t = new Tableau("Tickets monnaie - accords des responsables",
                new String[] { "Le", "Opération", "Ticket", "Montant", "Opérateur", "Responsable", "Moyen", "Résultat",
                        "Motif du refus", "Poste" },
                new float[] { 11, 9, 10, 7, 12, 12, 9, 7, 12, 11 },
                new boolean[] { false, false, false, true, false, false, false, false, false, false });
        JSONArray d = r.optJSONArray("data");
        for (int i = 0; d != null && i < d.length(); i++) {
            JSONObject l = d.getJSONObject(i);
            t.lignes.add(new Object[] { l.optString("le"), l.optString("operation"), l.optString("ticket"),
                    entier(l, "montant"), l.optString("operateur"), l.optString("responsable"), l.optString("moyen"),
                    l.optString("resultat"), l.optString("motif"), l.optString("poste") });
        }
        return t;
    }

    /** Onglet « Inventaire » : tickets en cours a la date (reponse de TicketMonnaieInventaireService). */
    public static Tableau inventaire(JSONObject r) {
        Tableau t = new Tableau("Tickets monnaie - inventaire",
                new String[] { "N°", "Créé le", "Initial", "Solde", "Alertes" }, new float[] { 14, 14, 10, 10, 40 },
                new boolean[] { false, false, true, true, false });
        JSONArray d = r.optJSONArray("lignes");
        for (int i = 0; d != null && i < d.length(); i++) {
            JSONObject l = d.getJSONObject(i);
            t.lignes.add(new Object[] { l.optString("numero"), l.optString("le"), entier(l, "initial"),
                    entier(l, "solde"), l.optString("alertes") });
        }
        return t;
    }

    /** Alertes de l'inventaire (a verifier, ce ne sont pas des preuves). */
    public static Tableau alertes(JSONObject r) {
        Tableau t = new Tableau("Alertes (à vérifier, ce ne sont pas des preuves)",
                new String[] { "Alerte", "Ticket ou caissier", "Détail" }, new float[] { 20, 20, 60 },
                new boolean[] { false, false, false });
        JSONArray d = r.optJSONArray("alertes");
        for (int i = 0; d != null && i < d.length(); i++) {
            JSONObject l = d.getJSONObject(i);
            t.lignes.add(new Object[] { l.optString("libelle"), l.optString("sujet"), l.optString("detail") });
        }
        return t;
    }

    /** Montant a l'ecran et dans le PDF : separateur des milliers espace, sans « F » (colonne de montants). */
    public static String montant(Object v) {
        long n = v instanceof Number ? ((Number) v).longValue() : 0;
        return String.format(java.util.Locale.ROOT, "%,d", n).replace(',', ' ');
    }

    /** Lignes en texte pour le PDF. */
    public static List<String[]> textes(Tableau t) {
        List<String[]> l = new ArrayList<>();
        for (Object[] x : t.lignes) {
            String[] s = new String[x.length];
            for (int i = 0; i < x.length; i++) {
                s[i] = x[i] instanceof Number ? montant(x[i]) : x[i] == null ? "" : x[i].toString();
            }
            l.add(s);
        }
        return l;
    }

    /**
     * CSV pour Excel en francais : UTF-8 avec BOM, separateur point-virgule, fin de ligne CRLF, montants en entiers
     * bruts, guillemets doubles si besoin.
     */
    public static byte[] csv(Tableau t) {
        StringBuilder sb = new StringBuilder("﻿");
        ligneCsv(sb, t.entetes);
        for (Object[] x : t.lignes) {
            ligneCsv(sb, x);
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static void ligneCsv(StringBuilder sb, Object[] valeurs) {
        for (int i = 0; i < valeurs.length; i++) {
            if (i > 0) {
                sb.append(';');
            }
            sb.append(champCsv(valeurs[i]));
        }
        sb.append("\r\n");
    }

    static String champCsv(Object v) {
        if (v == null) {
            return "";
        }
        if (v instanceof Number) {
            return String.valueOf(((Number) v).longValue());
        }
        String s = v.toString();
        // une valeur qui commence par = + - @ serait lue comme une formule par le tableur
        if (!s.isEmpty() && "=+-@".indexOf(s.charAt(0)) >= 0) {
            s = "'" + s;
        }
        return s.matches("(?s).*[;\"\r\n].*") ? '"' + s.replace("\"", "\"\"") + '"' : s;
    }
}
