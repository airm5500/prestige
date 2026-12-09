package rest.service.impl.rh;

import commonTasks.dto.RhTableauDTO;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * Plan du 08/12, point 3 : suivi des retards. Regles pures, testees (ClassementRetardsCoherenceTest).
 *
 * <ul>
 * <li>jours controles : jours ou l'employe est present ET a un horaire prevu (planning du jour ou, a defaut, horaire
 * habituel) - seuls ces jours peuvent porter un retard ;</li>
 * <li>taux de retard = retards / jours controles, en %, a une decimale ; absent (null) sans jour controle ;</li>
 * <li>retard moyen = minutes de retard / retards, arrondi a la minute ; 0 sans retard ;</li>
 * <li>classement : taux decroissant, puis minutes de retard decroissantes, puis nom ; un employe sans jour controle est
 * classe apres les autres ; deux employes a egalite (taux et minutes) partagent le meme rang.</li>
 * </ul>
 */
public final class ClassementRetards {

    private ClassementRetards() {
    }

    /** Taux de retard en %, une decimale ; null sans jour controle. */
    public static Double taux(int retards, int joursControles) {
        if (joursControles <= 0) {
            return null;
        }
        return Math.round(retards * 1000.0 / joursControles) / 10.0;
    }

    /** Retard moyen en minutes, arrondi ; 0 sans retard. */
    public static int moyenne(int minutesRetard, int retards) {
        return retards <= 0 ? 0 : (int) Math.round((double) minutesRetard / retards);
    }

    /** Complete taux, retard moyen et rang de chaque ligne (l'ordre de la liste n'est pas change). */
    public static void classer(List<RhTableauDTO> lignes) {
        for (RhTableauDTO x : lignes) {
            x.setTauxRetard(taux(x.getRetards(), x.getJoursControles()));
            x.setRetardMoyen(moyenne(x.getMinutesRetard(), x.getRetards()));
        }
        List<RhTableauDTO> tri = new ArrayList<>(lignes);
        tri.sort(ORDRE);
        RhTableauDTO prec = null;
        for (int i = 0; i < tri.size(); i++) {
            RhTableauDTO x = tri.get(i);
            boolean egal = prec != null && java.util.Objects.equals(prec.getTauxRetard(), x.getTauxRetard())
                    && prec.getMinutesRetard() == x.getMinutesRetard();
            x.setRang(egal ? prec.getRang() : i + 1);
            prec = x;
        }
    }

    /** Ordre du classement : taux decroissant (sans taux en dernier), minutes decroissantes, nom. */
    public static final Comparator<RhTableauDTO> ORDRE = Comparator
            .comparing((RhTableauDTO x) -> x.getTauxRetard() == null ? 1 : 0)
            .thenComparing(x -> x.getTauxRetard() == null ? 0.0 : -x.getTauxRetard())
            .thenComparing(x -> -x.getMinutesRetard()).thenComparing(x -> x.getEmploye() == null ? "" : x.getEmploye());

    /**
     * Horaire de reference d'un jour : le planning du jour s'il est saisi, sinon l'horaire habituel du jour de la
     * semaine (seulement si l'employe a pointe ce jour-la : un jour sans pointage ni planning ne devient pas une
     * absence). Null si aucun.
     */
    public static AnalysePresence.Prevu reference(AnalysePresence.Prevu planning,
            Map<DayOfWeek, AnalysePresence.Prevu> habituel, LocalDate jour, boolean pointe) {
        if (planning != null) {
            return planning;
        }
        return pointe && habituel != null ? habituel.get(jour.getDayOfWeek()) : null;
    }
}
