package util.contreindication;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Contre-indications a la vente : coherence du croisement dossier du client x produits, sur des milliers de cas tires
 * avec une graine fixe, contre un calcul independant (expressions regulieres) :
 * <ul>
 * <li>une alerte n'existe que si la regle est active, son terrain est dans le dossier et elle vise le produit ;</li>
 * <li>chaque couple (produit, regle) attendu donne exactement une alerte, meme produit sur plusieurs lignes ;</li>
 * <li>sans terrain : aucune alerte ; tri par gravite decroissante ;</li>
 * <li>bloquante seulement en mode B et pour la gravite 3 ; une levee retire le blocage de son seul couple.</li>
 * </ul>
 */
public class ContreIndicationsCoherenceTest {

    private static final String[] TERRAINS = { "T_DIABETE", "T_HTA", "T_ULCERE", "T_ALL_AINS", "T_ALL_PENI",
            "T_ASTHME" };
    private static final String[] RACINES = { "IBUPROFENE", "ADVIL", "NUROFEN", "DICLOFENAC", "VOLTARENE", "CELESTENE",
            "SOLUPRED", "AMOXICILLINE", "AUGMENTIN", "BACTRIM", "DOLIPRANE", "SMECTA", "PARACETAMOL", "KARDEGIC" };
    private static final String[] FORMES = { "CPR", "GEL", "CREME", "SIROP", "SOL BUV", "COLLYRE", "GELULE", "SUPPO",
            "PDE", "EFFV", "INJ" };
    private static final String[] DCIS = { "DCI_IBU", "DCI_DICLO", "DCI_BETA", "DCI_AMOX", "DCI_PARA" };

    @Test
    public void milliersDeCas() {
        Random rnd = new Random(20261205L);
        int alertesVues = 0, bloquantesVues = 0, sansTerrain = 0;
        for (int cas = 0; cas < 20000; cas++) {
            List<ContreIndications.Regle> regles = regles(rnd);
            List<ContreIndications.Produit> produits = produits(rnd);
            Set<String> terrains = new HashSet<>();
            int nt = rnd.nextInt(4); // 0 : client sans terrain
            for (int i = 0; i < nt; i++) {
                terrains.add(TERRAINS[rnd.nextInt(TERRAINS.length)]);
            }
            String mode = rnd.nextBoolean() ? "A" : (rnd.nextBoolean() ? "B" : (rnd.nextBoolean() ? " b " : "x"));
            List<JSONObject> alertes = ContreIndications.alertes(regles, terrains, produits, mode);

            // attendu, calcule independamment
            Map<String, ContreIndications.Regle> attendu = new HashMap<>();
            Map<String, String> nomDe = new HashMap<>();
            for (ContreIndications.Produit p : produits) {
                nomDe.put(p.id, p.nom);
                for (ContreIndications.Regle r : regles) {
                    if (r.actif && terrains.contains(r.terrainId) && oracle(r, p, dcisDe(p))) {
                        attendu.put(p.id + "|" + r.id, r);
                    }
                }
            }
            Set<String> obtenu = new HashSet<>();
            int precedente = Integer.MAX_VALUE;
            boolean bloquer = "B".equals(mode.trim().toUpperCase(Locale.ROOT));
            for (JSONObject a : alertes) {
                String cle = a.getString("produitId") + "|" + a.getString("regleId");
                assertTrue(obtenu.add(cle), "alerte en double " + cle + " (cas " + cas + ")");
                ContreIndications.Regle r = attendu.get(cle);
                assertTrue(r != null, "alerte inattendue " + cle + " (cas " + cas + ")");
                assertEquals(r.gravite, a.getInt("gravite"));
                assertTrue(a.getInt("gravite") >= 1 && a.getInt("gravite") <= 3);
                assertTrue(a.getInt("gravite") <= precedente, "tri par gravite (cas " + cas + ")");
                precedente = a.getInt("gravite");
                assertEquals(r.terrainId, a.getString("terrainId"));
                assertEquals(nomDe.get(a.getString("produitId")), a.getString("nom"));
                assertEquals(bloquer && r.gravite == 3, a.getBoolean("bloquante"), "bloquante (cas " + cas + ")");
                if (a.getBoolean("bloquante")) {
                    bloquantesVues++;
                }
            }
            assertEquals(attendu.keySet(), obtenu, "alertes manquantes (cas " + cas + ")");
            if (terrains.isEmpty()) {
                assertTrue(alertes.isEmpty());
                sansTerrain++;
            }
            alertesVues += alertes.size();

            // levees : une levee retire son seul couple des bloquantes
            Set<String> levees = new HashSet<>();
            List<JSONObject> avant = ContreIndications.bloquantesNonLevees(alertes, levees);
            if (!avant.isEmpty()) {
                JSONObject l = avant.get(rnd.nextInt(avant.size()));
                levees.add(ContreIndications.cleLevee(l.getString("produitId"), l.getString("regleId")));
                List<JSONObject> apres = ContreIndications.bloquantesNonLevees(alertes, levees);
                assertEquals(avant.size() - 1, apres.size());
                for (JSONObject a : apres) {
                    assertFalse(a.getBoolean("levee"));
                }
                assertTrue(l.getBoolean("levee"));
            }
        }
        // le jeu couvre bien les cas : des alertes, des blocages, des clients sans terrain
        assertTrue(alertesVues > 3000, "alertes vues : " + alertesVues);
        assertTrue(bloquantesVues > 400, "bloquantes vues : " + bloquantesVues);
        assertTrue(sansTerrain > 2000, "sans terrain : " + sansTerrain);
    }

    @Test
    public void exemplesDeReference() {
        ContreIndications.Regle ains = new ContreIndications.Regle("R1", "T_ULCERE", "Ulcère", "MOT",
                "IBUPROFENE, ADVIL, ACIDE ACETYLSALICYLIQUE", "GEL, CREME, GEL DERM", "AINS", 3, "m", "c", true, true);
        assertTrue(ContreIndications.vise(ains, produit("Ibuprofène 400 mg cpr")));
        assertTrue(ContreIndications.vise(ains, produit("ADVILMED 200MG CPR"))); // debut de mot
        assertFalse(ContreIndications.vise(ains, produit("IBUPROFENE GEL 5%"))); // forme locale exclue
        assertTrue(ContreIndications.vise(ains, produit("IBUPROFENE 200 GELULE"))); // GEL exact, pas GELULE
        assertFalse(ContreIndications.vise(ains, produit("PROADVIL"))); // pas en debut de mot
        assertTrue(ContreIndications.vise(ains, produit("ACIDE ACETYLSALICYLIQUE 500")));
        assertFalse(ContreIndications.vise(ains, produit("ACIDE FOLIQUE ACETYLSALICYLIQUE"))); // mots dans l'ordre
        assertEquals("B", ContreIndications.mode(" b "));
        assertEquals("A", ContreIndications.mode(null));
        assertEquals("A", ContreIndications.mode("1"));
        assertEquals(3, ContreIndications.gravite(9));
        assertEquals(1, ContreIndications.gravite(0));
        assertEquals(Arrays.asList("A", "B C"), ContreIndications.liste(" A ;B C,, A\n"));
    }

    /* ------------------------------------------------------------------ jeux tires au hasard */

    private static ContreIndications.Produit produit(String nom) {
        return new ContreIndications.Produit("P", nom, null);
    }

    private static final Map<ContreIndications.Produit, Set<String>> DCIS_DE = new HashMap<>();

    private static Set<String> dcisDe(ContreIndications.Produit p) {
        return DCIS_DE.getOrDefault(p, new HashSet<>());
    }

    private static List<ContreIndications.Regle> regles(Random rnd) {
        List<ContreIndications.Regle> l = new ArrayList<>();
        int n = 1 + rnd.nextInt(8);
        for (int i = 0; i < n; i++) {
            String type = new String[] { "MOT", "MOT", "MOT", "DCI", "ARTICLE", "mot", null }[rnd.nextInt(7)];
            String cible;
            if ("DCI".equals(type)) {
                cible = DCIS[rnd.nextInt(DCIS.length)];
            } else if ("ARTICLE".equals(type)) {
                cible = "P" + rnd.nextInt(6);
            } else {
                StringBuilder b = new StringBuilder();
                int k = 1 + rnd.nextInt(3);
                for (int j = 0; j < k; j++) {
                    String r = RACINES[rnd.nextInt(RACINES.length)];
                    if (rnd.nextInt(4) == 0) {
                        r = r.substring(0, 3 + rnd.nextInt(r.length() - 3)); // prefixe
                    }
                    b.append(j == 0 ? "" : (rnd.nextBoolean() ? ", " : " ; "))
                            .append(rnd.nextBoolean() ? r : r.toLowerCase(Locale.ROOT));
                }
                cible = b.toString();
            }
            String exclure = rnd.nextInt(3) == 0 ? null
                    : FORMES[rnd.nextInt(FORMES.length)] + ", " + FORMES[rnd.nextInt(FORMES.length)];
            int gravite = rnd.nextInt(5); // 0 et 4 hors bornes : ramenes a 1 et 3
            l.add(new ContreIndications.Regle("R" + i, TERRAINS[rnd.nextInt(TERRAINS.length)], "terrain " + i, type,
                    cible, exclure, "lib", gravite, "msg", "cond", rnd.nextInt(6) != 0, rnd.nextBoolean()));
        }
        return l;
    }

    private static List<ContreIndications.Produit> produits(Random rnd) {
        List<ContreIndications.Produit> l = new ArrayList<>();
        int n = 1 + rnd.nextInt(6);
        for (int i = 0; i < n; i++) {
            String id = "P" + rnd.nextInt(6); // meme produit possible sur plusieurs lignes
            String nom = (rnd.nextInt(5) == 0 ? "X" : "") + RACINES[rnd.nextInt(RACINES.length)]
                    + (rnd.nextBoolean() ? "MED" : "") + " " + (100 * (1 + rnd.nextInt(10))) + "MG "
                    + FORMES[rnd.nextInt(FORMES.length)] + (rnd.nextBoolean() ? " B/20" : "");
            if (rnd.nextBoolean()) {
                nom = nom.toLowerCase(Locale.ROOT).replace("e", "é");
            }
            Set<String> d = new HashSet<>();
            if (rnd.nextBoolean()) {
                d.add(DCIS[rnd.nextInt(DCIS.length)]);
            }
            // un meme identifiant garde son nom et ses DCI (comme en base)
            ContreIndications.Produit dejaVu = null;
            for (ContreIndications.Produit p : l) {
                if (p.id.equals(id)) {
                    dejaVu = p;
                }
            }
            ContreIndications.Produit p = dejaVu != null ? new ContreIndications.Produit(id, dejaVu.nom, dcisDe(dejaVu))
                    : new ContreIndications.Produit(id, nom, d);
            DCIS_DE.put(p, dejaVu != null ? dcisDe(dejaVu) : d);
            l.add(p);
        }
        return l;
    }

    /* ------------------------------------------------------------------ calcul independant */

    private static String normal(String s) {
        String n = Normalizer.normalize(s == null ? "" : s, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+", " ").trim();
        return n;
    }

    private static boolean oracle(ContreIndications.Regle r, ContreIndications.Produit p, Set<String> dcis) {
        String type = r.typeCible;
        if ("ARTICLE".equals(type)) {
            return r.cible.equals(p.id);
        }
        if ("DCI".equals(type)) {
            return dcis.contains(r.cible);
        }
        String nom = " " + normal(p.nom) + " ";
        for (String e : r.exclure.split("[,;]")) {
            String x = normal(e);
            if (!x.isEmpty() && nom.contains(" " + x + " ")) {
                return false;
            }
        }
        for (String c : r.cible.split("[,;]")) {
            String x = normal(c);
            if (!x.isEmpty() && Pattern.compile(" " + Pattern.quote(x) + "[A-Z0-9]* ").matcher(nom).find()) {
                return true;
            }
        }
        return false;
    }
}
