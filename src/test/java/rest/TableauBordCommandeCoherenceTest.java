package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.dto.ActiviteAnalysesDTO;

/**
 * Tableau de bord du charge de commande (plan du 11/12, point 1), regles verifiees sur des milliers de cas tires au
 * hasard (graine fixe) :
 * <ul>
 * <li>debut de la periode des achats par grossiste : jamais apres le jour, meme mois ; mois = le 1er ; quinzaine = le
 * 1er jusqu'au 15, le 16 ensuite ; toute autre valeur vaut le mois ;</li>
 * <li>saisie des BL : nombre de BL = somme des BL des jours, secondes = somme des temps de saisie des jours (jamais
 * negatifs) ; grossistes et tranches de delai recopies a l'identique, dans le meme ordre ; delai moyen et BL mesures
 * repris du resume (absent : nul et 0) ; aucune donnee de vente ne sort.</li>
 * </ul>
 */
class TableauBordCommandeCoherenceTest {

    private static final Random R = new Random(1112_2026L);
    private static final int CAS = 5000;

    @Test
    void debutDePeriode() {
        LocalDate origine = LocalDate.of(2020, 1, 1);
        String[] periodes = { "mois", "quinzaine", "QUINZAINE", "Mois", "", null, "semaine" };
        for (int i = 0; i < CAS; i++) {
            LocalDate jour = origine.plusDays(R.nextInt(365 * 8));
            String p = periodes[R.nextInt(periodes.length)];
            LocalDate d = TableauBordCommandeRessource.debutPeriode(jour, p);
            assertTrue(!d.isAfter(jour), jour + " " + p);
            assertEquals(jour.getYear(), d.getYear());
            assertEquals(jour.getMonth(), d.getMonth());
            boolean quinzaine = "quinzaine".equalsIgnoreCase(p);
            int attendu = quinzaine && jour.getDayOfMonth() > 15 ? 16 : 1;
            assertEquals(attendu, d.getDayOfMonth(), jour + " " + p);
            if (quinzaine) {
                assertTrue(jour.getDayOfMonth() - d.getDayOfMonth() <= 15, jour + " " + p);
            }
        }
        // bornes
        assertEquals(LocalDate.of(2026, 12, 1),
                TableauBordCommandeRessource.debutPeriode(LocalDate.of(2026, 12, 15), "quinzaine"));
        assertEquals(LocalDate.of(2026, 12, 16),
                TableauBordCommandeRessource.debutPeriode(LocalDate.of(2026, 12, 16), "quinzaine"));
        assertEquals(LocalDate.of(2024, 2, 16),
                TableauBordCommandeRessource.debutPeriode(LocalDate.of(2024, 2, 29), "quinzaine"));
        assertEquals(LocalDate.of(2026, 12, 1),
                TableauBordCommandeRessource.debutPeriode(LocalDate.of(2026, 12, 31), "mois"));
    }

    @Test
    void saisieDesBl() {
        for (int i = 0; i < CAS; i++) {
            ActiviteAnalysesDTO d = new ActiviteAnalysesDTO();
            long bl = 0, sec = 0;
            int nj = R.nextInt(32);
            List<ActiviteAnalysesDTO.Jour> jours = new ArrayList<>();
            for (int k = 0; k < nj; k++) {
                ActiviteAnalysesDTO.Jour j = new ActiviteAnalysesDTO.Jour();
                j.setBl(R.nextInt(4) == 0 ? 0 : R.nextInt(60));
                j.setSaisieBl(j.getBl() == 0 ? 0 : R.nextInt(90_000));
                j.setVentes(R.nextInt(500));
                j.setSaisieVentes(R.nextInt(100_000));
                bl += j.getBl();
                sec += j.getSaisieBl();
                jours.add(j);
            }
            d.setJours(jours);
            List<ActiviteAnalysesDTO.Grossiste> gs = new ArrayList<>();
            for (int k = R.nextInt(6); k > 0; k--) {
                ActiviteAnalysesDTO.Grossiste g = new ActiviteAnalysesDTO.Grossiste();
                g.setNom("G" + k);
                g.setBl(R.nextInt(40));
                g.setLignesParBl(R.nextInt(800) / 10.0);
                g.setSecondesParLigne(R.nextInt(400) / 10.0);
                gs.add(g);
            }
            d.setGrossistes(gs);
            List<ActiviteAnalysesDTO.Tranche> ts = new ArrayList<>();
            for (int k = R.nextInt(5); k > 0; k--) {
                ActiviteAnalysesDTO.Tranche t = new ActiviteAnalysesDTO.Tranche();
                t.setCode("T" + k);
                t.setLibelle("Tranche " + k);
                t.setNombre(R.nextInt(30));
                List<ActiviteAnalysesDTO.RetardGrossiste> rg = new ArrayList<>();
                for (int m = R.nextInt(3); m > 0; m--) {
                    ActiviteAnalysesDTO.RetardGrossiste x = new ActiviteAnalysesDTO.RetardGrossiste();
                    x.setNom("R" + m);
                    x.setBl(R.nextInt(10));
                    x.setDelaiMoyen(R.nextBoolean() ? null : R.nextInt(5000) / 10.0);
                    rg.add(x);
                }
                t.setGrossistes(R.nextInt(5) == 0 ? null : rg);
                ts.add(t);
            }
            d.setRetardBl(ts);
            ActiviteAnalysesDTO.Resume res = null;
            if (R.nextInt(4) != 0) {
                res = new ActiviteAnalysesDTO.Resume();
                res.setDelaiMoyenBl(R.nextBoolean() ? null : R.nextInt(10_000) / 10.0);
                res.setBlMesures(R.nextInt(200));
                res.setAnnulations(R.nextInt(50));
            }
            d.setResume(res);

            JSONObject o = TableauBordCommandeRessource.saisieBl(d);

            assertEquals(bl, o.getLong("bl"));
            assertEquals(sec, o.getLong("secondesSaisie"));
            assertTrue(o.getLong("bl") >= 0 && o.getLong("secondesSaisie") >= 0);
            JSONArray og = o.getJSONArray("grossistes");
            assertEquals(gs.size(), og.length());
            for (int k = 0; k < gs.size(); k++) {
                JSONObject x = og.getJSONObject(k);
                assertEquals(gs.get(k).getNom(), x.getString("nom"));
                assertEquals(gs.get(k).getBl(), x.getLong("bl"));
                assertEquals(gs.get(k).getLignesParBl(), x.getDouble("lignesParBl"), 1e-9);
                assertEquals(gs.get(k).getSecondesParLigne(), x.getDouble("secondesParLigne"), 1e-9);
            }
            JSONArray ot = o.getJSONArray("retardBl");
            assertEquals(ts.size(), ot.length());
            for (int k = 0; k < ts.size(); k++) {
                ActiviteAnalysesDTO.Tranche t = ts.get(k);
                JSONObject x = ot.getJSONObject(k);
                assertEquals(t.getCode(), x.getString("code"));
                assertEquals(t.getLibelle(), x.getString("libelle"));
                assertEquals(t.getNombre(), x.getLong("nombre"));
                int n = t.getGrossistes() == null ? 0 : t.getGrossistes().size();
                assertEquals(n, x.getJSONArray("grossistes").length());
                long somme = 0;
                for (int m = 0; m < n; m++) {
                    ActiviteAnalysesDTO.RetardGrossiste rg = t.getGrossistes().get(m);
                    JSONObject y = x.getJSONArray("grossistes").getJSONObject(m);
                    assertEquals(rg.getNom(), y.getString("nom"));
                    assertEquals(rg.getBl(), y.getLong("bl"));
                    if (rg.getDelaiMoyen() == null) {
                        assertTrue(!y.has("delaiMoyen") || y.isNull("delaiMoyen"));
                    } else {
                        assertEquals(rg.getDelaiMoyen(), y.getDouble("delaiMoyen"), 1e-9);
                    }
                    somme += y.getLong("bl");
                }
                assertTrue(somme >= 0);
            }
            if (res == null || res.getDelaiMoyenBl() == null) {
                assertTrue(o.isNull("delaiMoyenBl"));
            } else {
                assertEquals(res.getDelaiMoyenBl(), o.getDouble("delaiMoyenBl"), 1e-9);
            }
            assertEquals(res == null ? 0 : res.getBlMesures(), o.getLong("blMesures"));
            // aucune donnee de vente ni d'annulation ne sort
            assertEquals(6, o.length(), o.keySet().toString());
        }
    }
}
