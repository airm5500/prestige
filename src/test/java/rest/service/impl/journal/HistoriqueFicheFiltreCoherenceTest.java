package rest.service.impl.journal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.enumeration.TypeLog;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.junit.jupiter.api.Test;

/**
 * Plan du 24/12, point 3 : filtre par action de l'historique de la fiche. Sur 3 000 journaux tires au hasard (graine
 * fixe) et autant de choix d'actions :
 * <ul>
 * <li>les lignes filtrees sont exactement celles de l'historique complet dont l'action est choisie, dans le meme ordre
 * ; filtre vide = tout ;</li>
 * <li>la requete (types, partage en lot / hors lot) garde toute ligne que l'assemblage garde, et rien d'autre ;</li>
 * <li>les actions, une a une, se partagent l'historique : somme des filtres = total.</li>
 * </ul>
 */
class HistoriqueFicheFiltreCoherenceTest {

    private static final String ID = "ID-FICHE";

    private static List<String> lignes(JSONArray a) {
        List<String> r = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            r.add(a.getJSONObject(i).getString("action") + "|" + a.getJSONObject(i).getString("quoi"));
        }
        return r;
    }

    @Test
    void codesEtLibelles() {
        Map<String, String> m = HistoriqueFiche.actions();
        assertEquals(m.size(), new HashSet<>(m.values()).size(), "un libelle par code");
        for (TypeLog t : HistoriqueFiche.TYPES) {
            assertTrue(m.containsValue(HistoriqueFiche.action(t)), "action filtrable : " + t);
        }
        assertTrue(m.containsValue("Modification en lot"));
        assertTrue(HistoriqueFiche.filtre(null).isEmpty());
        assertTrue(HistoriqueFiche.filtre(" , ,").isEmpty());
        assertNull(HistoriqueFiche.filtre("IVENTAIRE,INCONNU"));
        assertNull(HistoriqueFiche.filtre("AUTHENTIFICATION"), "un type hors fiche n'est pas un filtre");
        assertEquals(Collections.singleton("Inventaire"), HistoriqueFiche.filtre("IVENTAIRE, IVENTAIRE"));
        assertEquals(HistoriqueFiche.ordinaux(), HistoriqueFiche.ordinaux(null));
        assertEquals(HistoriqueFiche.ordinaux(), HistoriqueFiche.ordinaux(Collections.emptySet()));
    }

    @Test
    void filtreSurTroisMilleJournaux() {
        Random r = new Random(20261224L);
        TypeLog[] tous = TypeLog.values();
        List<String> codes = new ArrayList<>(HistoriqueFiche.actions().keySet());
        int enLot = 0, creations = 0, partiels = 0;
        for (int i = 0; i < 3_000; i++) {
            Date creeLe = new Date(1_790_000_000_000L + r.nextInt(1_000) * 60_000L);
            List<HistoriqueFiche.Ligne> journal = new ArrayList<>();
            for (int k = r.nextInt(40); k > 0; k--) {
                TypeLog t = r.nextInt(3) == 0 ? TypeLog.MODIFICATION_FICHE_PRODUIT : tous[r.nextInt(tous.length)];
                String d = r.nextInt(6) == 0 ? null : (r.nextBoolean() ? TraceLot.PREFIXE + " " : "Essai ") + k;
                journal.add(new HistoriqueFiche.Ligne(new Date(1_790_100_000_000L + k * 60_000L), t, d, null, ID, "U"));
            }
            boolean ailleurs = r.nextInt(4) == 0;
            List<String> choisis = new ArrayList<>();
            for (String c : codes) {
                if (r.nextInt(4) == 0) {
                    choisis.add(c);
                }
            }
            Set<String> choix = HistoriqueFiche.filtre(String.join(",", choisis));
            assertEquals(choisis.size(), choix.size());

            JSONArray complet = HistoriqueFiche.assembler(ID, creeLe, Collections.emptyMap(), journal, "A", null, null,
                    ailleurs);
            assertEquals(lignes(complet), lignes(HistoriqueFiche.assembler(ID, creeLe, Collections.emptyMap(), journal,
                    "A", null, null, ailleurs, Collections.emptySet())), "cas " + i + " : filtre vide = tout");

            /* ce que la requete rend : types demandes, puis condition en lot / hors lot sur la description */
            List<Integer> types = HistoriqueFiche.ordinaux(choix);
            Boolean lot = HistoriqueFiche.enLotSeulement(choix);
            List<HistoriqueFiche.Ligne> requete = new ArrayList<>();
            boolean creation = ailleurs;
            for (HistoriqueFiche.Ligne g : journal) {
                creation |= HistoriqueFiche.estCreation(ID, g);
                boolean prefixe = g.description != null && g.description.startsWith(TraceLot.PREFIXE);
                boolean lue = types.contains(g.type.ordinal())
                        && (lot == null || g.type != TypeLog.MODIFICATION_FICHE_PRODUIT || prefixe == lot);
                assertEquals(
                        HistoriqueFiche.TYPES.contains(g.type) && HistoriqueFiche.retenue(choix, g.type, g.description),
                        lue, "cas " + i + " : " + g.type);
                if (lue) {
                    requete.add(g);
                }
            }
            JSONArray filtre = HistoriqueFiche.assembler(ID, creeLe, Collections.emptyMap(), requete, "A", null, null,
                    creation, choix);
            List<String> attendu = new ArrayList<>();
            for (String l : lignes(complet)) {
                if (choix.isEmpty() || choix.contains(l.substring(0, l.indexOf('|')))) {
                    attendu.add(l);
                }
            }
            assertEquals(attendu, lignes(filtre), "cas " + i + " : " + choix);
            int somme = 0;
            for (String c : codes) {
                somme += HistoriqueFiche.assembler(ID, creeLe, Collections.emptyMap(), journal, "A", null, null,
                        ailleurs, HistoriqueFiche.filtre(c)).length();
            }
            assertEquals(complet.length(), somme, "cas " + i + " : somme des actions = total");
            enLot += Boolean.TRUE.equals(lot) ? 1 : 0;
            creations += choix.contains("Création") ? 1 : 0;
            partiels += filtre.length() > 0 && filtre.length() < complet.length() ? 1 : 0;
        }
        assertFalse(enLot == 0 || creations == 0 || partiels < 500, "cas varies");
    }
}
