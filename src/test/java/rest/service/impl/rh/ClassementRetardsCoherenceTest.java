package rest.service.impl.rh;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.RhTableauDTO;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Plan du 08/12, point 3 : taux de retard, retard moyen, classement des employes et horaire habituel de reference.
 * Regles verifiees sur des milliers de cas tires avec une graine fixe.
 */
public class ClassementRetardsCoherenceTest {

    private static RhTableauDTO ligne(String nom, int retards, int minutes, int controles) {
        RhTableauDTO x = new RhTableauDTO();
        x.setEmploye(nom);
        x.setRetards(retards);
        x.setMinutesRetard(minutes);
        x.setJoursControles(controles);
        return x;
    }

    @Test
    public void tauxEtMoyenneExemples() {
        assertEquals(25.0, ClassementRetards.taux(5, 20));
        assertEquals(33.3, ClassementRetards.taux(1, 3));
        assertEquals(66.7, ClassementRetards.taux(2, 3));
        assertEquals(0.0, ClassementRetards.taux(0, 7));
        assertEquals(100.0, ClassementRetards.taux(4, 4));
        assertNull(ClassementRetards.taux(0, 0));
        assertEquals(12, ClassementRetards.moyenne(37, 3));
        assertEquals(13, ClassementRetards.moyenne(38, 3));
        assertEquals(0, ClassementRetards.moyenne(0, 0));
    }

    @Test
    public void classementAleatoire() {
        Random r = new Random(20261209L);
        for (int cas = 0; cas < 3000; cas++) {
            List<RhTableauDTO> l = new ArrayList<>();
            int n = 1 + r.nextInt(12);
            for (int i = 0; i < n; i++) {
                int controles = r.nextInt(5) == 0 ? 0 : 1 + r.nextInt(26);
                int retards = controles == 0 ? 0 : r.nextInt(controles + 1);
                /* egalites frequentes : petites valeurs */
                int minutes = retards == 0 ? 0 : retards * (6 + r.nextInt(3));
                l.add(ligne("E" + r.nextInt(1000), retards, minutes, controles));
            }
            List<RhTableauDTO> avant = new ArrayList<>(l);
            ClassementRetards.classer(l);
            assertEquals(avant, l, "l'ordre de la liste n'est pas change");
            for (RhTableauDTO x : l) {
                if (x.getJoursControles() == 0) {
                    assertNull(x.getTauxRetard());
                } else {
                    double t = x.getTauxRetard();
                    assertTrue(t >= 0 && t <= 100);
                    assertTrue(Math.abs(t - 100.0 * x.getRetards() / x.getJoursControles()) <= 0.05 + 1e-9);
                }
                assertTrue(x.getRetardMoyen() >= 0);
                if (x.getRetards() > 0) {
                    assertTrue(Math.abs(x.getRetardMoyen() - (double) x.getMinutesRetard() / x.getRetards()) <= 0.5);
                } else {
                    assertEquals(0, x.getRetardMoyen());
                }
            }
            List<RhTableauDTO> tri = new ArrayList<>(l);
            tri.sort(ClassementRetards.ORDRE);
            assertEquals(1, tri.get(0).getRang());
            for (int i = 1; i < tri.size(); i++) {
                RhTableauDTO a = tri.get(i - 1), b = tri.get(i);
                /* taux decroissant, sans taux en dernier */
                if (a.getTauxRetard() == null) {
                    assertNull(b.getTauxRetard());
                } else if (b.getTauxRetard() != null) {
                    assertTrue(a.getTauxRetard() >= b.getTauxRetard());
                    if (a.getTauxRetard().equals(b.getTauxRetard())) {
                        assertTrue(a.getMinutesRetard() >= b.getMinutesRetard());
                    }
                }
                boolean egal = java.util.Objects.equals(a.getTauxRetard(), b.getTauxRetard())
                        && a.getMinutesRetard() == b.getMinutesRetard();
                assertEquals(egal ? a.getRang() : i + 1, b.getRang(), "rang partage seulement a egalite");
                assertTrue(b.getRang() >= a.getRang());
            }
        }
    }

    @Test
    public void classementExemple() {
        RhTableauDTO a = ligne("Alice", 2, 30, 10), b = ligne("Bruno", 5, 40, 20), c = ligne("Chloe", 2, 30, 10),
                d = ligne("David", 0, 0, 0), e = ligne("Emma", 3, 20, 10);
        List<RhTableauDTO> l = new ArrayList<>(Arrays.asList(a, b, c, d, e));
        ClassementRetards.classer(l);
        /* Emma 30 % ; Bruno 25 % ; Alice et Chloe 20 % (30 min) ; David sans jour controle */
        assertEquals(1, e.getRang());
        assertEquals(2, b.getRang());
        assertEquals(3, a.getRang());
        assertEquals(3, c.getRang());
        assertEquals(5, d.getRang());
        l.sort(ClassementRetards.ORDRE);
        assertEquals(Arrays.asList(e, b, a, c, d), l);
    }

    @Test
    public void horaireDeReference() {
        AnalysePresence.Prevu planning = new AnalysePresence.Prevu("TRAVAIL", LocalTime.of(9, 0), LocalTime.of(18, 0),
                60);
        AnalysePresence.Prevu lundi = new AnalysePresence.Prevu("TRAVAIL", LocalTime.of(8, 0), LocalTime.of(17, 0), 60);
        Map<DayOfWeek, AnalysePresence.Prevu> h = new EnumMap<>(DayOfWeek.class);
        h.put(DayOfWeek.MONDAY, lundi);
        LocalDate lun = LocalDate.of(2026, 12, 7), mar = lun.plusDays(1);
        assertSame(planning, ClassementRetards.reference(planning, h, lun, true), "le planning du jour prime");
        assertSame(planning, ClassementRetards.reference(planning, h, lun, false));
        assertSame(lundi, ClassementRetards.reference(null, h, lun, true), "sans planning : horaire habituel");
        assertNull(ClassementRetards.reference(null, h, lun, false), "sans pointage : pas d'absence inventee");
        assertNull(ClassementRetards.reference(null, h, mar, true), "jour sans horaire habituel");
        assertNull(ClassementRetards.reference(null, null, lun, true));
    }

    /** Retard mesure sur l'horaire habituel = minutes apres le debut, au-dela de la tolerance (0, 1, 5). */
    @Test
    public void retardSurHoraireHabituelAleatoire() {
        Random r = new Random(812L);
        LocalDate lun = LocalDate.of(2026, 12, 7);
        for (int cas = 0; cas < 3000; cas++) {
            int debutMin = 6 * 60 + r.nextInt(5 * 60);
            LocalTime debut = LocalTime.of(debutMin / 60, debutMin % 60);
            LocalTime fin = debut.plusHours(8);
            Map<DayOfWeek, AnalysePresence.Prevu> h = new EnumMap<>(DayOfWeek.class);
            h.put(DayOfWeek.MONDAY, new AnalysePresence.Prevu("TRAVAIL", debut, fin, 30));
            int ecart = r.nextInt(91) - 30;
            int tolerance = new int[] { 0, 1, 5 }[r.nextInt(3)];
            List<AnalysePresence.Pointage> pts = Arrays.asList(
                    new AnalysePresence.Pointage(lun.atTime(debut).plusMinutes(ecart), "ENTREE"),
                    new AnalysePresence.Pointage(lun.atTime(fin), "SORTIE"));
            AnalysePresence.Prevu ref = ClassementRetards.reference(null, h, lun, true);
            assertNotNull(ref);
            AnalysePresence.Journee j = AnalysePresence.analyser(lun, ref, pts, null, tolerance, 12 * 60);
            int attendu = ecart > tolerance ? ecart : 0;
            assertEquals(attendu, j.retard, "debut " + debut + " ecart " + ecart + " tolerance " + tolerance);
            assertEquals(8 * 60 - 30, j.prevu);
        }
    }

    @Test
    public void controleDesHoraires() {
        JSONArray ok = new JSONArray()
                .put(new JSONObject().put("jour", 1).put("debut", "08:00").put("fin", "17:00").put("pause", 60))
                .put(new JSONObject().put("jour", 6).put("debut", "").put("fin", ""))
                .put(new JSONObject().put("jour", 7).put("debut", "20h").put("fin", "8h").put("pause", 0));
        assertNull(RegleRh.controlerHoraires(ok));
        assertNull(RegleRh.controlerHoraires(new JSONArray()));
        assertNotNull(RegleRh.controlerHoraires(
                new JSONArray().put(new JSONObject().put("jour", 8).put("debut", "8").put("fin", "9"))));
        assertNotNull(RegleRh.controlerHoraires(
                new JSONArray().put(new JSONObject().put("jour", 1).put("debut", "8").put("fin", "17"))
                        .put(new JSONObject().put("jour", 1).put("debut", "8").put("fin", "17"))));
        String e = RegleRh.controlerHoraires(
                new JSONArray().put(new JSONObject().put("jour", 2).put("debut", "08:00").put("fin", "")));
        assertTrue(e.startsWith("Horaire habituel du mardi"), e);
        assertNotNull(RegleRh.controlerHoraires(new JSONArray()
                .put(new JSONObject().put("jour", 3).put("debut", "08:00").put("fin", "12:00").put("pause", 240))));
        assertNotNull(RegleRh.controlerHoraires(
                new JSONArray().put(new JSONObject().put("jour", 4).put("debut", "08:00").put("fin", "08:00"))));
    }
}
