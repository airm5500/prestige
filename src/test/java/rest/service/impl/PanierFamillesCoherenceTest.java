package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 2 : onglet « Suivi panier moyen », partie par famille. Regles verifiees sur des milliers de
 * periodes tirees au hasard (graine fixe) : tickets de 1 a 6 lignes sur 1 a 8 familles, montants differents, lignes a
 * 0, tickets annules (copie negative), quantites superieures a 1.
 * <ul>
 * <li>panier = TTC / ventes, division entiere (regle de la balance), 0 sans vente, jamais negatif ;</li>
 * <li>un ticket sur plusieurs familles compte une fois dans chacune ; l'ensemble le compte une fois ;</li>
 * <li>somme des TTC des familles = TTC de l'ensemble (aucune ligne perdue ni comptee deux fois) ;</li>
 * <li>part des ventes = ventes / ventes de l'ensemble a une decimale, entre 0 et 100 ;</li>
 * <li>ordre : TTC decroissant puis libelle.</li>
 * </ul>
 */
class PanierFamillesCoherenceTest {

    private static final long GRAINE = 20261129L;

    @Test
    void reglesSurDesMilliersDePeriodes() {
        Random r = new Random(GRAINE);
        int verifies = 0;
        for (int cas = 0; cas < 5000; cas++) {
            int nbFamilles = 1 + r.nextInt(8);
            int nbTickets = r.nextInt(40);
            // ticket -> (famille -> TTC de ses lignes)
            Map<String, Long> ttcParFamille = new LinkedHashMap<>();
            Map<String, Set<Integer>> ticketsParFamille = new HashMap<>();
            Set<Integer> ticketsValides = new HashSet<>();
            long ttcEnsemble = 0;
            for (int t = 0; t < nbTickets; t++) {
                boolean annule = r.nextInt(10) == 0;
                int lignes = 1 + r.nextInt(6);
                Map<String, Long> duTicket = new HashMap<>();
                for (int l = 0; l < lignes; l++) {
                    String fam = "F" + r.nextInt(nbFamilles);
                    int quantite = 1 + r.nextInt(4);
                    long prix = r.nextInt(5) == 0 ? 0 : 50 + r.nextInt(20000);
                    duTicket.merge(fam, prix * quantite, Long::sum);
                }
                for (Map.Entry<String, Long> e : duTicket.entrySet()) {
                    // une vente annulee et sa copie negative s'annulent dans le TTC ; ni l'une ni l'autre ne compte
                    long montant = annule ? 0 : e.getValue();
                    ttcParFamille.merge(e.getKey(), montant, Long::sum);
                    ttcEnsemble += montant;
                    ticketsParFamille.computeIfAbsent(e.getKey(), k -> new HashSet<>());
                    if (!annule) {
                        ticketsParFamille.get(e.getKey()).add(t);
                        ticketsValides.add(t);
                    }
                }
            }
            List<PanierFamilles.Famille> familles = new ArrayList<>();
            for (Map.Entry<String, Long> e : ttcParFamille.entrySet()) {
                familles.add(new PanierFamilles.Famille("id" + e.getKey(), e.getKey(), "Famille " + e.getKey(),
                        ticketsParFamille.get(e.getKey()).size(), e.getValue()));
            }
            long ventesEnsemble = ticketsValides.size();
            JSONObject rep = PanierFamilles.reponse(familles, ventesEnsemble, ttcEnsemble);
            JSONArray data = rep.getJSONArray("data");
            JSONObject ens = rep.getJSONObject("ensemble");

            assertEquals(familles.size(), data.length(), "une ligne par famille, cas " + cas);
            assertEquals(ventesEnsemble, ens.getLong("nbreVente"));
            assertEquals(ventesEnsemble == 0 ? 0 : ttcEnsemble / ventesEnsemble, ens.getLong("panierMoyen"),
                    "panier de l'ensemble = regle de la balance, cas " + cas);
            long sommeTtc = 0;
            long sommeVentes = 0;
            long ttcPrecedent = Long.MAX_VALUE;
            String libellePrecedent = "";
            for (int i = 0; i < data.length(); i++) {
                JSONObject l = data.getJSONObject(i);
                long v = l.getLong("nbreVente");
                long ttc = l.getLong("montantTTC");
                long attendu = v == 0 ? 0 : ttc / v;
                assertEquals(attendu, l.getLong("panierMoyen"), "panier = TTC / ventes, cas " + cas);
                assertTrue(l.getLong("panierMoyen") >= 0, "jamais negatif");
                assertTrue(l.getLong("panierMoyen") * v <= ttc && (v == 0 || ttc - l.getLong("panierMoyen") * v < v),
                        "division entiere exacte");
                double part = l.getDouble("partVentes");
                double partAttendue = ventesEnsemble == 0 ? 0 : Math.round(v * 1000.0 / ventesEnsemble) / 10.0;
                assertEquals(partAttendue, part, 1e-9, "part des ventes, cas " + cas);
                assertTrue(part >= 0 && part <= 100);
                assertTrue(v <= ventesEnsemble, "une famille n'a pas plus de ventes que l'ensemble");
                assertTrue(ttc < ttcPrecedent || (ttc == ttcPrecedent
                        && String.CASE_INSENSITIVE_ORDER.compare(libellePrecedent, l.getString("libelle")) <= 0),
                        "ordre TTC decroissant puis libelle");
                ttcPrecedent = ttc;
                libellePrecedent = l.getString("libelle");
                sommeTtc += ttc;
                sommeVentes += v;
                verifies++;
            }
            assertEquals(ttcEnsemble, sommeTtc, "somme des familles = ensemble, cas " + cas);
            assertTrue(sommeVentes >= ventesEnsemble, "un ticket a plusieurs familles compte dans chacune");
        }
        assertTrue(verifies > 15000, "assez de lignes verifiees : " + verifies);
    }

    @Test
    void casLimites() {
        assertEquals(0L, PanierFamilles.panier(5000, 0));
        assertEquals(3750L, PanierFamilles.panier(7501, 2), "troncature comme la balance");
        assertEquals(0D, PanierFamilles.part(3, 0));
        assertEquals(33.3D, PanierFamilles.part(1, 3));
        assertEquals(66.7D, PanierFamilles.part(2, 3));
        assertEquals(100D, PanierFamilles.part(4, 4));
        JSONObject vide = PanierFamilles.reponse(new ArrayList<>(), 0, 0);
        assertEquals(0, vide.getJSONArray("data").length());
        assertEquals(0L, vide.getJSONObject("ensemble").getLong("panierMoyen"));
        // famille sans rattachement : libelle « Sans famille », jamais nul
        List<PanierFamilles.Famille> f = new ArrayList<>();
        f.add(new PanierFamilles.Famille(null, null, null, 2, 900));
        JSONObject l = PanierFamilles.reponse(f, 2, 900).getJSONArray("data").getJSONObject(0);
        assertEquals("Sans famille", l.getString("libelle"));
        assertEquals(450L, l.getLong("panierMoyen"));
        assertEquals(100D, l.getDouble("partVentes"));
    }
}
