package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Plan du 03/12, point 22 : « Évolution du CA ». Règles vérifiées sur des milliers de cas tirés au hasard (graine fixe)
 * : le lundi, la semaine écoulée (lundi au dimanche) ; les autres jours, la semaine en cours jusqu'à aujourd'hui,
 * jamais un jour à venir ; S = somme des jours comptés, S−1 = mêmes jours de la semaine précédente ; taux = (S − S−1) /
 * S−1, absent quand S−1 = 0 ; un jour absent des données compte pour 0 ; le CA de chaque jour est repris tel quel.
 */
public class EvolutionCaCoherenceTest {

    private static final long GRAINE = 20261203L;

    @Test
    public void semaineAfficheeLundiEtAutresJours() {
        // jeudi 03/12/2026 : semaine en cours, du lundi 30/11 au jeudi
        assertEquals(LocalDate.of(2026, 11, 30), EvolutionCa.debut(LocalDate.of(2026, 12, 3)));
        assertEquals(LocalDate.of(2026, 12, 3), EvolutionCa.fin(LocalDate.of(2026, 12, 3)));
        // lundi 07/12/2026 : semaine écoulée, du lundi 30/11 au dimanche 06/12
        assertEquals(LocalDate.of(2026, 11, 30), EvolutionCa.debut(LocalDate.of(2026, 12, 7)));
        assertEquals(LocalDate.of(2026, 12, 6), EvolutionCa.fin(LocalDate.of(2026, 12, 7)));
        // dimanche : toute la semaine en cours
        assertEquals(LocalDate.of(2026, 11, 30), EvolutionCa.debut(LocalDate.of(2026, 12, 6)));
        // changement d'année
        assertEquals(LocalDate.of(2026, 12, 28), EvolutionCa.debut(LocalDate.of(2027, 1, 4)));
        assertEquals(LocalDate.of(2027, 1, 3), EvolutionCa.fin(LocalDate.of(2027, 1, 4)));
    }

    @Test
    public void taux() {
        assertNull(EvolutionCa.taux(1000, 0));
        assertNull(EvolutionCa.taux(0, 0));
        assertEquals(0.0, EvolutionCa.taux(500, 500), 1e-12);
        assertEquals(-1.0, EvolutionCa.taux(0, 800), 1e-12);
        assertEquals(0.25, EvolutionCa.taux(1250, 1000), 1e-12);
        assertEquals(-0.1, EvolutionCa.taux(900, 1000), 1e-12);
    }

    @Test
    public void milliersDeSemainesTireesAuHasard() {
        Random r = new Random(GRAINE);
        LocalDate origine = LocalDate.of(2023, 1, 1);
        for (int i = 0; i < 5000; i++) {
            LocalDate jour = origine.plusDays(r.nextInt(365 * 5));
            if (i < 7) {
                jour = LocalDate.of(2026, 11, 30).plusDays(i); // chaque jour de la semaine au moins une fois
            }
            Map<LocalDate, long[]> donnees = new HashMap<>();
            // trois semaines de données autour : jours absents, zéros, gros et petits montants
            for (LocalDate d = jour.minusDays(21); !d.isAfter(jour.plusDays(7)); d = d.plusDays(1)) {
                int tirage = r.nextInt(10);
                if (tirage == 0) {
                    continue; // jour sans activité : absent du tableau de bord
                }
                long ca = tirage == 1 ? 0 : (long) r.nextInt(5_000_000);
                long clients = ca == 0 ? 0 : 1 + r.nextInt(400);
                donnees.put(d, new long[] { ca, clients });
            }
            if (r.nextInt(8) == 0) { // semaine précédente sans aucune vente
                for (int k = 7; k <= 13; k++) {
                    donnees.remove(EvolutionCa.debut(jour).minusDays(14 - k));
                }
            }
            JSONObject j = EvolutionCa.construire(jour, donnees);
            String cas = "cas " + i + " jour " + jour;
            boolean lundi = jour.getDayOfWeek() == DayOfWeek.MONDAY;
            LocalDate debut = LocalDate.parse(j.getString("debut")), fin = LocalDate.parse(j.getString("fin"));
            assertEquals(DayOfWeek.MONDAY, debut.getDayOfWeek(), cas);
            assertEquals(lundi, j.getBoolean("semaineEcoulee"), cas);
            assertEquals(lundi ? jour.minusDays(1) : jour, fin, cas);
            assertTrue(fin.isBefore(debut.plusDays(7)) && !fin.isBefore(debut), cas);
            assertFalse(fin.isAfter(jour), cas);

            JSONArray jours = j.getJSONArray("jours");
            assertEquals(7, jours.length(), cas);
            long s = 0, s1 = 0, c = 0, c1 = 0;
            int comptes = 0;
            for (int k = 0; k < 7; k++) {
                JSONObject x = jours.getJSONObject(k);
                LocalDate d = LocalDate.parse(x.getString("date"));
                assertEquals(debut.plusDays(k), d, cas);
                assertEquals(d.minusWeeks(1), LocalDate.parse(x.getString("dateAvant")), cas);
                long[] v = donnees.getOrDefault(d, new long[2]), w = donnees.getOrDefault(d.minusWeeks(1), new long[2]);
                assertEquals(w[0], x.getLong("caAvant"), cas);
                assertEquals(w[1], x.getLong("clientsAvant"), cas);
                boolean compte = !d.isAfter(fin);
                assertEquals(compte, x.getBoolean("compte"), cas + " " + d);
                if (!compte) {
                    assertTrue(x.isNull("ca") && x.isNull("clients") && x.isNull("taux"), cas + " jour à venir " + d);
                    continue;
                }
                comptes++;
                assertEquals(v[0], x.getLong("ca"), cas);
                assertEquals(v[1], x.getLong("clients"), cas);
                verifierTaux(v[0], w[0], x, "taux", cas + " " + d);
                verifierTaux(v[1], w[1], x, "tauxClients", cas + " " + d);
                s += v[0];
                s1 += w[0];
                c += v[1];
                c1 += w[1];
            }
            assertEquals(lundi ? 7 : jour.getDayOfWeek().getValue(), comptes, cas);
            assertEquals(s, j.getLong("ca"), cas);
            assertEquals(s1, j.getLong("caAvant"), cas);
            assertEquals(c, j.getLong("clients"), cas);
            assertEquals(c1, j.getLong("clientsAvant"), cas);
            verifierTaux(s, s1, j, "taux", cas + " semaine");
            verifierTaux(c, c1, j, "tauxClients", cas + " semaine");
        }
    }

    private static void verifierTaux(long s, long s1, JSONObject o, String cle, String cas) {
        if (s1 == 0) {
            assertTrue(o.isNull(cle), cas + " " + cle + " sans référence");
            return;
        }
        double t = o.getDouble(cle);
        assertEquals((double) (s - s1) / s1, t, 1e-12, cas + " " + cle);
        assertTrue(t >= -1, cas); // montants positifs : jamais moins de -100 %
        assertEquals(s, Math.round(s1 * (1 + t)), cas + " " + cle + " : S = S-1 × (1 + taux)");
    }
}
