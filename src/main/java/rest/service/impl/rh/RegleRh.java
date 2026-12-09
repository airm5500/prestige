package rest.service.impl.rh;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.List;

/**
 * Regles RH sans base de donnees (plan d'octobre, section 3, lot L11) : planning de la semaine et absences.
 */
public final class RegleRh {

    public static final List<String> TYPES_PLANNING = Arrays.asList("TRAVAIL", "GARDE", "REPOS");
    public static final List<String> TYPES_ABSENCE = Arrays.asList("CONGE", "PERMISSION", "REPOS", "MALADIE", "AUTRE");
    public static final List<String> DEMI_JOURNEES = Arrays.asList("MATIN", "APRES_MIDI");

    private RegleRh() {
    }

    /** Lundi de la semaine du jour donne. */
    public static LocalDate lundi(LocalDate jour) {
        return jour.with(DayOfWeek.MONDAY);
    }

    /** « 8:00 », « 08h30 », « 0830 » -> heure ; null si illisible. */
    public static LocalTime heure(String s) {
        if (s == null || s.trim().isEmpty()) {
            return null;
        }
        String t = s.trim().toLowerCase().replace('h', ':').replace('.', ':');
        if (t.matches("\\d{3,4}")) {
            t = t.substring(0, t.length() - 2) + ":" + t.substring(t.length() - 2);
        }
        if (t.endsWith(":")) {
            t = t + "00";
        }
        if (t.matches("\\d{1,2}")) {
            t = t + ":00";
        }
        try {
            String[] p = t.split(":");
            return LocalTime.of(Integer.parseInt(p[0]), Integer.parseInt(p[1]));
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * Minutes de travail prevues : de debut a fin (fin avant debut = le lendemain, garde de nuit), moins la pause ;
     * jamais negatif.
     */
    public static int minutes(LocalTime debut, LocalTime fin, int pause) {
        if (debut == null || fin == null) {
            return 0;
        }
        long m = ChronoUnit.MINUTES.between(debut, fin);
        if (m <= 0) {
            m += 24 * 60;
        }
        return (int) Math.max(0, m - Math.max(0, pause));
    }

    /** Controle d'une case du planning : message d'erreur, ou null si la saisie est correcte. */
    public static String controlerPlanning(String type, String debut, String fin, int pause) {
        if (!TYPES_PLANNING.contains(type)) {
            return "Type inconnu (travail, garde ou repos).";
        }
        if ("REPOS".equals(type)) {
            return null;
        }
        LocalTime d = heure(debut), f = heure(fin);
        if (d == null || f == null) {
            return "Heures de début et de fin obligatoires (ex. 08:00).";
        }
        if (d.equals(f)) {
            return "Le début et la fin sont identiques.";
        }
        if (pause < 0 || pause >= minutes(d, f, 0)) {
            return "La pause doit être plus courte que la journée.";
        }
        return null;
    }

    /** Noms des jours de la semaine, du lundi (1) au dimanche (7). */
    public static final List<String> JOURS_SEMAINE = Arrays.asList("lundi", "mardi", "mercredi", "jeudi", "vendredi",
            "samedi", "dimanche");

    /**
     * Plan du 08/12, point 3 : controle de l'horaire habituel (une entree par jour travaille : jour 1 a 7, debut, fin,
     * pause). Un jour laisse vide (ni debut ni fin) n'a pas d'horaire. Message d'erreur, ou null.
     */
    public static String controlerHoraires(org.json.JSONArray horaires) {
        java.util.Set<Integer> vus = new java.util.HashSet<>();
        for (int i = 0; i < horaires.length(); i++) {
            org.json.JSONObject h = horaires.optJSONObject(i);
            int jour = h == null ? 0 : h.optInt("jour", 0);
            if (jour < 1 || jour > 7 || !vus.add(jour)) {
                return "Jour de la semaine invalide ou en double.";
            }
            String d = h.optString("debut", "").trim(), f = h.optString("fin", "").trim();
            if (d.isEmpty() && f.isEmpty()) {
                continue;
            }
            String e = controlerPlanning("TRAVAIL", d, f, h.optInt("pause", 0));
            if (e != null) {
                return "Horaire habituel du " + JOURS_SEMAINE.get(jour - 1) + " : " + e;
            }
        }
        return null;
    }

    /** Date d'effet de la premiere version de l'horaire habituel : elle vaut aussi pour le passe. */
    public static final LocalDate ORIGINE_HORAIRES = LocalDate.of(2000, 1, 1);

    /** Contenu comparable d'un horaire habituel : jours remplis, tries (« 1 08:00-17:00 60;... »). */
    public static String contenuHoraires(org.json.JSONArray horaires) {
        java.util.TreeMap<Integer, String> m = new java.util.TreeMap<>();
        for (int i = 0; horaires != null && i < horaires.length(); i++) {
            org.json.JSONObject h = horaires.optJSONObject(i);
            String d = h == null ? "" : h.optString("debut", "").trim(),
                    f = h == null ? "" : h.optString("fin", "").trim();
            if (d.isEmpty() && f.isEmpty()) {
                continue;
            }
            LocalTime td = heure(d), tf = heure(f);
            m.put(h.optInt("jour"), (td == null ? d : td.toString()) + "-" + (tf == null ? f : tf.toString()) + " "
                    + Math.max(0, h.optInt("pause", 0)));
        }
        StringBuilder sb = new StringBuilder();
        m.forEach((j, v) -> sb.append(sb.length() == 0 ? "" : ";").append(j).append(' ').append(v));
        return sb.toString();
    }

    /**
     * Date d'effet d'un horaire habituel enregistre, ou null s'il n'y a rien a ecrire.
     *
     * @param derniere
     *            date d'effet de la derniere version (null : aucune)
     * @param derniereEcriteLe
     *            jour ou cette version a ete ecrite
     */
    public static LocalDate dateEffetHoraires(LocalDate derniere, LocalDate derniereEcriteLe, String actuel,
            String nouveau, LocalDate aujourdhui) {
        if (derniere == null) {
            return nouveau == null || nouveau.isEmpty() ? null : ORIGINE_HORAIRES;
        }
        if (java.util.Objects.equals(actuel, nouveau)) {
            return null;
        }
        /* deja modifie aujourd'hui (ou version future) : la nouvelle saisie remplace cette version */
        if (!derniere.isBefore(aujourdhui) || aujourdhui.equals(derniereEcriteLe)) {
            return derniere;
        }
        return aujourdhui;
    }

    /** Controle d'une absence : message d'erreur, ou null. */
    public static String controlerAbsence(String type, LocalDate debut, LocalDate fin, String demiJournee) {
        if (!TYPES_ABSENCE.contains(type)) {
            return "Type d'absence inconnu.";
        }
        if (debut == null || fin == null) {
            return "Dates de début et de fin obligatoires.";
        }
        if (fin.isBefore(debut)) {
            return "La fin est avant le début.";
        }
        if (demiJournee != null && !demiJournee.isEmpty()) {
            if (!DEMI_JOURNEES.contains(demiJournee)) {
                return "Demi-journée : matin ou après-midi.";
            }
            if (!debut.equals(fin)) {
                return "Une demi-journée ne porte que sur un seul jour.";
            }
        }
        if (ChronoUnit.DAYS.between(debut, fin) > 366) {
            return "Une absence ne dépasse pas un an.";
        }
        return null;
    }

    /** Nombre de jours (calendaires) d'une absence ; une demi-journee compte 0,5. */
    public static double jours(LocalDate debut, LocalDate fin, String demiJournee) {
        if (demiJournee != null && !demiJournee.isEmpty()) {
            return 0.5;
        }
        return ChronoUnit.DAYS.between(debut, fin) + 1;
    }

    /** Deux periodes [d1, f1] et [d2, f2] se chevauchent-elles ? */
    public static boolean chevauche(LocalDate d1, LocalDate f1, LocalDate d2, LocalDate f2) {
        return !d1.isAfter(f2) && !d2.isAfter(f1);
    }
}
