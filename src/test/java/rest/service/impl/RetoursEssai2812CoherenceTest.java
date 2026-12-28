package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.dto.EtatControlBon;
import rest.service.filtre.FiltresControleAchat;
import rest.service.impl.taches.TachesInternes;

/** Demande du 28/12, points 2 et 6 : BL a TVA incoherente (filtre, taches), sur des cas tires au hasard. */
class RetoursEssai2812CoherenceTest {

    private static EtatControlBon bon(String id) {
        return EtatControlBon.builder().lgBONLIVRAISONID(id).checked("NON_TRAITE").bonLivraisonDetails(List.of())
                .build();
    }

    @Test
    void leFiltreTvaNeRendQueLesBonsVises() {
        Random r = new Random(28122026L);
        for (int cas = 0; cas < 3000; cas++) {
            List<EtatControlBon> bons = new ArrayList<>();
            Set<String> vises = new HashSet<>();
            int attendus = 0;
            for (int i = 0; i < r.nextInt(30); i++) {
                bons.add(bon("b" + i));
                if (r.nextInt(3) == 0) {
                    vises.add("b" + i);
                }
            }
            for (EtatControlBon b : bons) {
                attendus += vises.contains(b.getLgBONLIVRAISONID()) ? 1 : 0;
            }
            vises.add("absent");
            FiltresControleAchat f = new FiltresControleAchat("", "", vises);
            assertFalse(f.inactif());
            List<EtatControlBon> l = f.appliquer(bons);
            assertEquals(attendus, l.size());
            assertTrue(l.stream().allMatch(b -> vises.contains(b.getLgBONLIVRAISONID())));
        }
        assertEquals(0, new FiltresControleAchat("", "", new HashSet<>()).appliquer(List.of(bon("x"))).size(),
                "aucun bon incoherent : liste vide, pas la liste entiere");
        assertTrue(new FiltresControleAchat("", "").inactif(), "sans le parametre, comme avant");
    }

    @Test
    void identifiantEtMessageDUneTacheBl() {
        assertEquals("abc", TachesInternes.bonVise("TVA:abc"));
        for (String id : new String[] { null, "", "TVA:", "abc", "tva:abc" }) {
            assertNull(TachesInternes.bonVise(id), String.valueOf(id));
        }
        assertTrue(TachesInternes.typeConnu(TachesInternes.BL_TVA));
        assertTrue(TachesInternes.messageTva("N1", "G", 100, 180, "").contains("100 F saisis, 180 F"));
        assertTrue(TachesInternes.messageTva("N1", "G", 100, 180, "facture ").endsWith("TVA gardée : facture"));
    }

    @Test
    void listeDesTachesToutesPresentesLaPlusRecenteDAbord() {
        Random r = new Random(6L);
        for (int cas = 0; cas < 2000; cas++) {
            JSONArray ventes = new JSONArray();
            List<JSONObject> bons = new ArrayList<>();
            int n = r.nextInt(15), m = r.nextInt(15);
            for (int i = 0; i < n + m; i++) {
                JSONObject o = new JSONObject().put("id", "t" + i).put("creeLe",
                        String.format("2026-12-%02d %02d:%02d", 1 + r.nextInt(28), r.nextInt(24), r.nextInt(60)));
                if (i < n) {
                    ventes.put(o);
                } else {
                    bons.add(o);
                }
            }
            JSONArray l = TacheInterneService.parDate(ventes, bons);
            assertEquals(n + m, l.length());
            for (int i = 1; i < l.length(); i++) {
                assertTrue(l.getJSONObject(i - 1).getString("creeLe")
                        .compareTo(l.getJSONObject(i).getString("creeLe")) >= 0);
            }
        }
    }

    @Test
    void uneTvaGardeeEstTraitee() {
        assertTrue(ControleTvaBlService.aTraiter(new JSONObject()));
        assertTrue(ControleTvaBlService.aTraiter(new JSONObject().put("motif", " ")));
        assertFalse(ControleTvaBlService.aTraiter(new JSONObject().put("motif", "facture")));
    }
}
