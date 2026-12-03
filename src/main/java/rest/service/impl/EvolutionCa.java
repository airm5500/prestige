package rest.service.impl;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Plan du 03/12, point 22 : « Évolution du CA » du tableau de bord pharmacien. Le CA net et le nombre de clients de
 * chaque jour viennent du tableau de bord lui-même (BalanceService.getTableauBoardData) ; cette classe ne fait que
 * choisir la semaine et calculer les taux.
 * <ul>
 * <li>le lundi : la semaine écoulée (lundi au dimanche précédents) ;</li>
 * <li>les autres jours : la semaine en cours, du lundi à aujourd'hui (les jours à venir restent vides) ;</li>
 * <li>taux = (S − S−1) / S−1, S−1 portant sur les mêmes jours de la semaine précédente ; aucun taux si S−1 = 0.</li>
 * </ul>
 */
public final class EvolutionCa {

    private EvolutionCa() {
    }

    /** Lundi de la semaine affichée. */
    public static LocalDate debut(LocalDate jour) {
        LocalDate lundi = jour.with(DayOfWeek.MONDAY);
        return jour.getDayOfWeek() == DayOfWeek.MONDAY ? lundi.minusWeeks(1) : lundi;
    }

    /** Dernier jour compté de la semaine affichée : le dimanche écoulé le lundi, aujourd'hui sinon. */
    public static LocalDate fin(LocalDate jour) {
        return jour.getDayOfWeek() == DayOfWeek.MONDAY ? jour.minusDays(1) : jour;
    }

    /** Taux d'évolution ; null si la référence est nulle (pas de division par zéro). */
    public static Double taux(long s, long sMoins1) {
        return sMoins1 == 0 ? null : (double) (s - sMoins1) / sMoins1;
    }

    /**
     * Réponse de l'écran. {@code parJour} : date → {CA net, nombre de clients}, tel que le tableau de bord le donne,
     * sur la semaine affichée et la précédente ; un jour absent compte pour 0.
     */
    public static JSONObject construire(LocalDate jour, Map<LocalDate, long[]> parJour) {
        LocalDate debut = debut(jour), fin = fin(jour);
        JSONArray jours = new JSONArray();
        long ca = 0, caAvant = 0, clients = 0, clientsAvant = 0;
        for (int i = 0; i < 7; i++) {
            LocalDate d = debut.plusDays(i), avant = d.minusWeeks(1);
            long[] v = parJour.getOrDefault(d, new long[2]), w = parJour.getOrDefault(avant, new long[2]);
            boolean compte = !d.isAfter(fin);
            JSONObject j = new JSONObject().put("date", d.toString())
                    .put("libelle",
                            d.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.FRENCH) + " "
                                    + String.format("%02d/%02d", d.getDayOfMonth(), d.getMonthValue()))
                    .put("dateAvant", avant.toString()).put("caAvant", w[0]).put("clientsAvant", w[1])
                    .put("compte", compte);
            if (compte) {
                j.put("ca", v[0]).put("clients", v[1]);
                Double t = taux(v[0], w[0]), tc = taux(v[1], w[1]);
                j.put("taux", t == null ? JSONObject.NULL : t).put("tauxClients", tc == null ? JSONObject.NULL : tc);
                ca += v[0];
                caAvant += w[0];
                clients += v[1];
                clientsAvant += w[1];
            } else {
                j.put("ca", JSONObject.NULL).put("clients", JSONObject.NULL).put("taux", JSONObject.NULL)
                        .put("tauxClients", JSONObject.NULL);
            }
            jours.put(j);
        }
        Double t = taux(ca, caAvant), tc = taux(clients, clientsAvant);
        return new JSONObject().put("success", true).put("jour", jour.toString()).put("debut", debut.toString())
                .put("fin", fin.toString()).put("semaineEcoulee", jour.getDayOfWeek() == DayOfWeek.MONDAY)
                .put("jours", jours).put("ca", ca).put("caAvant", caAvant).put("clients", clients)
                .put("clientsAvant", clientsAvant).put("taux", t == null ? JSONObject.NULL : t)
                .put("tauxClients", tc == null ? JSONObject.NULL : tc);
    }
}
