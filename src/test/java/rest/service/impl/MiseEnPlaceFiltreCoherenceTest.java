package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import javax.script.Invocable;
import javax.script.ScriptEngine;
import javax.script.ScriptEngineManager;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

/**
 * Demande du 13/12 (ferke) : « Imprimer » et « Rapport Excel » de la mise en place suivent le filtre « Afficher » de
 * l'ecran ; filtre « Échecs » ajoute. La regle du serveur (MiseEnPlaceDocuments.retenue) doit retenir exactement les
 * lignes que l'ecran affiche (MiseEnPlaceGrid.filtrer), pour chaque filtre, sur des milliers de lignes tirees au hasard
 * (graine fixe). Regles propres : « Toutes » retient tout ; les filtres Validées, Échecs et ceux des lignes à valider
 * ne se recoupent pas ; une ligne prete est toujours a valider.
 */
class MiseEnPlaceFiltreCoherenceTest {

    private static final long GRAINE = 20261213L;
    private static final int LOTS = 10;
    private static final int PAR_LOT = 2000;
    private static final String GRILLE = "src/main/webapp/general/app/view/stockmanagement/reserve/MiseEnPlaceGrid.js";
    private static final String[] STATUTS = { "A_VALIDER", "VALIDEE", "ANNULEE", "ECHEC", "REPRISE" };
    private static final String[] FIABILITES = { "SURE", "A_CONFIRMER", "MANUELLE", "SANS_PRINCIPAL" };

    private static Invocable ecran() throws Exception {
        ScriptEngine js = new ScriptEngineManager().getEngineByName("nashorn");
        Assumptions.assumeTrue(js != null, "moteur JavaScript absent de ce JDK");
        js.eval("var definitions = {}; var Ext = {define: function (n, c) { definitions[n] = c; },"
                + " Array: {filter: function (a, f) { var o = []; for (var i = 0; i < a.length; i++) { if (f(a[i])) { o.push(a[i]); } } return o; }}};"
                + " function filtrer(lignes, filtre) { var vus = [];"
                + " var me = {toutes: JSON.parse(lignes), down: function () { return {getValue: function () { return filtre; }}; },"
                + " store: {loadData: function (l) { for (var i = 0; i < l.length; i++) { vus.push(l[i].ligneId); } }}};"
                + " definitions['testextjs.view.stockmanagement.reserve.MiseEnPlaceGrid'].filtrer.call(me);"
                + " return JSON.stringify(vus); }");
        js.eval(new String(Files.readAllBytes(Paths.get(GRILLE)), StandardCharsets.UTF_8));
        return (Invocable) js;
    }

    private static JSONObject ligne(Random r, long id) {
        String statut = STATUTS[r.nextInt(STATUTS.length)];
        String fiab = FIABILITES[r.nextInt(FIABILITES.length)];
        boolean sansPrincipal = "SANS_PRINCIPAL".equals(fiab) || r.nextInt(10) == 0;
        boolean confirme = r.nextBoolean();
        boolean pret = "A_VALIDER".equals(statut) && !sansPrincipal && !("A_CONFIRMER".equals(fiab) && !confirme)
                && r.nextInt(4) > 0;
        return new JSONObject().put("ligneId", id).put("statut", statut).put("fiabilite", fiab)
                .put("confirme", confirme).put("sansPrincipal", sansPrincipal).put("pret", pret);
    }

    @Test
    void serveurEtEcranRetiennentLesMemesLignes() throws Exception {
        Invocable js = ecran();
        Random r = new Random(GRAINE);
        long id = 0;
        int comparees = 0;
        for (int lot = 0; lot < LOTS; lot++) {
            JSONArray lignes = new JSONArray();
            for (int i = 0; i < PAR_LOT; i++) {
                lignes.put(ligne(r, ++id));
            }
            for (Map.Entry<String, String> f : MiseEnPlaceDocuments.FILTRES.entrySet()) {
                List<Long> serveur = new ArrayList<>();
                for (int i = 0; i < lignes.length(); i++) {
                    if (MiseEnPlaceDocuments.retenue(lignes.getJSONObject(i), f.getKey())) {
                        serveur.add(lignes.getJSONObject(i).getLong("ligneId"));
                    }
                }
                JSONArray vus = new JSONArray((String) js.invokeFunction("filtrer", lignes.toString(), f.getKey()));
                List<Long> affiches = new ArrayList<>();
                for (int i = 0; i < vus.length(); i++) {
                    affiches.add(vus.getLong(i));
                }
                assertEquals(serveur, affiches, "filtre « " + f.getValue() + " », lot " + lot);
                comparees += lignes.length();
            }
        }
        assertTrue(comparees >= LOTS * PAR_LOT * 6, "6 filtres comparés (Échecs compris)");
    }

    @Test
    void reglesDesFiltres() {
        Random r = new Random(GRAINE + 1);
        String[] exclusifs = { "VALIDEE", "ECHEC", "PRET" };
        for (int i = 0; i < LOTS * PAR_LOT; i++) {
            JSONObject l = ligne(r, i);
            assertTrue(MiseEnPlaceDocuments.retenue(l, ""), "« Toutes » retient tout");
            int n = 0;
            for (String f : exclusifs) {
                n += MiseEnPlaceDocuments.retenue(l, f) ? 1 : 0;
            }
            assertTrue(n <= 1, "Validées, Échecs et Prêtes ne se recoupent pas : " + l);
            for (String f : new String[] { "PRET", "A_CONFIRMER", "SANS_PRINCIPAL" }) {
                if (MiseEnPlaceDocuments.retenue(l, f)) {
                    assertEquals("A_VALIDER", l.getString("statut"), f + " : toujours une ligne à valider");
                }
            }
            String st = l.getString("statut");
            assertEquals("ECHEC".equals(st) || "REPRISE".equals(st), MiseEnPlaceDocuments.retenue(l, "ECHEC"),
                    "Échecs = échecs à reprendre et échecs repris");
        }
    }
}
