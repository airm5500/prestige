package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import javax.persistence.EntityManager;
import javax.persistence.Query;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Decisions du 08/12 : la vente calcule les interactions avec la seule table locale t_interaction. 5 000 ventes tirees
 * avec une graine fixe (0 a 70 lignes, article repete, articles sans DCI, DCI composees avec accents et separateurs
 * varies, DCI desactivee, classes, couples inactifs, a relire, de plusieurs sources, couple A x A, plus de 30
 * articles), comparees a un calcul independant ecrit ici : memes alertes, dans le meme ordre, avec les memes produits,
 * niveaux et conseils. Regles verifiees : jamais de lecture du site, jamais d'ecriture, au plus 5 requetes par vente,
 * une alerte par paire de produits et couple, la plus grave gardee, couple inactif ignore, un produit n'est jamais en
 * interaction avec lui-meme.
 */
class InteractionsLocalesCoherenceTest {

    private static final int VENTES = 5000;

    /** Substances : libelle tel qu'il peut etre ecrit dans t_dci, et sa cle attendue. */
    static final String[][] SUBSTANCES = { { "Ibuprofène", "ibuprofene" }, { "DICLOFENAC", "diclofenac" },
            { "Warfarine", "warfarine" }, { "acénocoumarol", "acenocoumarol" }, { "Ramipril", "ramipril" },
            { "SPIRONOLACTONE", "spironolactone" }, { "Sildénafil", "sildenafil" },
            { "Isosorbide dinitrate", "isosorbide dinitrate" }, { "Clarithromycine", "clarithromycine" },
            { "SIMVASTATINE", "simvastatine" }, { "Sulfate ferreux", "sulfate ferreux" },
            { "Ciprofloxacine", "ciprofloxacine" }, { "Paracétamol", "paracetamol" }, { "Codéine", "codeine" },
            { "Amoxicilline", "amoxicilline" }, { "Acide clavulanique", "acide clavulanique" } };
    static final String[][] CLASSES = { { "ains", "AINS", "ibuprofene", "diclofenac" },
            { "anticoagulants oraux", "Anticoagulants oraux", "warfarine", "acenocoumarol" },
            { "iec", "IEC", "ramipril" }, { "diuretiques epargneurs de potassium", "Diurétiques", "spironolactone" },
            { "derives nitres", "Dérivés nitrés", "isosorbide dinitrate" },
            { "ipde5", "Inhibiteurs PDE5", "sildenafil" }, { "sels de fer", "Sels de fer", "sulfate ferreux" },
            { "fluoroquinolones", "Fluoroquinolones", "ciprofloxacine" },
            { "penicillines", "Pénicillines", "amoxicilline" },
            // classe homonyme d'une substance (contre-verification du 09/12) : la classe « codeine » ne contient pas la
            // codeine ; un article de codeine n'en fait pas partie, un article de paracetamol si
            { "codeine", "Codéine (classe)", "paracetamol" } };
    static final String[] SEPARATEURS = { " + ", "+", " / ", ", ", " et ", " ET " };

    /**
     * Couple simule : {id, typeA, cleA, libA, typeB, cleB, libB, gravite, analyse, conseil, source, aRelire, actif}.
     */
    static final class Base {
        final Map<String, String> parametres = new HashMap<>();
        final List<String> lignes = new ArrayList<>();
        final Map<String, String> noms = new HashMap<>();
        final Map<String, List<String[]>> dcis = new HashMap<>(); // famille -> {nom DCI, statut}
        final List<Object[]> couples = new ArrayList<>();
        int requetes, ecritures;
        boolean booleens;

        EntityManager em() {
            return (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                    new Class<?>[] { EntityManager.class }, (o, m, a) -> {
                        if ("createNativeQuery".equals(m.getName())) {
                            requetes++;
                            return requete((String) a[0]);
                        }
                        throw new UnsupportedOperationException(m.getName());
                    });
        }

        private Query requete(String sql) {
            Map<Integer, Object> p = new HashMap<>();
            return (Query) Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] { Query.class },
                    (o, m, a) -> {
                        switch (m.getName()) {
                        case "setParameter":
                            p.put((Integer) a[0], a[1]);
                            return o;
                        case "executeUpdate":
                            ecritures++;
                            return 1;
                        case "getResultList":
                            return resultat(sql, p);
                        default:
                            throw new UnsupportedOperationException(m.getName());
                        }
                    });
        }

        private List<Object> resultat(String sql, Map<Integer, Object> p) {
            List<Object> r = new ArrayList<>();
            if (sql.contains("FROM t_parameters")) {
                if (parametres.containsKey(p.get(1))) {
                    r.add(parametres.get(p.get(1)));
                }
            } else if (sql.contains("FROM t_preenregistrement_detail")) {
                r.addAll(new LinkedHashSet<>(lignes));
            } else if (sql.contains("FROM t_famille f")) {
                boolean filtre = sql.contains("d.str_STATUT = 'enable'");
                for (Object id : p.values()) {
                    List<String[]> ds = dcis.getOrDefault(id, List.of());
                    boolean une = false;
                    for (String[] d : ds) {
                        if (!filtre || "enable".equals(d[1])) {
                            r.add(new Object[] { id, noms.get(id), d[0] });
                            une = true;
                        }
                    }
                    if (!une) {
                        r.add(new Object[] { id, noms.get(id), null });
                    }
                }
            } else if (sql.contains("FROM t_interaction_classe")) {
                for (Object k : p.values()) {
                    for (String[] c : CLASSES) {
                        for (int i = 2; i < c.length; i++) {
                            if (c[i].equals(k)) {
                                r.add(new Object[] { k, c[0], c[1] });
                            }
                        }
                    }
                }
            } else if (sql.contains("FROM t_interaction")) {
                boolean actifs = sql.contains("bool_ACTIF = 1");
                boolean officine = sql.contains("str_SOURCE <> 'MAYITE'"); // couples de l'officine, meme inactifs
                Set<Object> cles = new LinkedHashSet<>(p.values());
                for (Object[] c : couples) {
                    boolean lu = !actifs || (Integer) c[12] == 1 || (officine && !"MAYITE".equals(c[10]));
                    if (lu && cles.contains(c[2]) && cles.contains(c[5])) {
                        // le pilote MariaDB rend TINYINT(1) en Boolean, TINYINT en Integer : les deux formes sont
                        // servies
                        Object relire = booleens ? (Object) ((Integer) c[11] == 1) : c[11];
                        Object actif = booleens ? (Object) ((Integer) c[12] == 1) : c[12];
                        r.add(new Object[] { c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8], c[9], c[10], relire,
                                actif });
                    }
                }
            } else {
                throw new IllegalStateException(sql);
            }
            return r;
        }
    }

    /** Service dont la lecture du site est comptee (elle ne doit jamais avoir lieu a la vente). */
    static final class Service extends MonographieServiceImpl {
        int lectures;

        @Override
        String lire(String chemin) {
            lectures++;
            return "<html></html>";
        }
    }

    /** Cles de toutes les cles possibles (substances et classes), pour tirer les couples. */
    static List<String[]> membresPossibles() {
        List<String[]> l = new ArrayList<>();
        for (String[] s : SUBSTANCES) {
            l.add(new String[] { "DCI", s[1], s[0] });
        }
        for (String[] c : CLASSES) {
            l.add(new String[] { "CLASSE", c[0], c[1] });
        }
        return l;
    }

    @Test
    void laVenteNeLitQueLaTableLocaleEtDonneLeCalculAttendu() throws Exception {
        Random h = new Random(20261208L);
        List<String[]> possibles = membresPossibles();
        int alertes = 0, coupees = 0, doublonsSource = 0, aRelire = 0, composees = 0, plusDe30 = 0;
        for (int v = 0; v < VENTES; v++) {
            Base b = new Base();
            b.booleens = h.nextBoolean();
            b.parametres.put("KEY_MONOGRAPHIE_ACTIF", h.nextBoolean() ? "1" : "0");
            b.parametres.put("KEY_INTERACTIONS_VENTE", h.nextInt(20) == 0 ? "0" : "1");
            b.parametres.put("KEY_MONOGRAPHIE_URL", "http://127.0.0.1:1/");
            // couples
            int nc = 1 + h.nextInt(25);
            for (int i = 0; i < nc; i++) {
                String[] x = possibles.get(h.nextInt(possibles.size()));
                String[] y = h.nextInt(15) == 0 ? x : possibles.get(h.nextInt(possibles.size()));
                if (x[1].compareTo(y[1]) > 0) {
                    String[] t = x;
                    x = y;
                    y = t;
                }
                String source = new String[] { "MAYITE", "FICHIER", "OFFICINE", "DEPART" }[h.nextInt(4)];
                int g = 1 + h.nextInt(4);
                b.couples.add(new Object[] { String.format("C%03d", i), x[0], x[1], x[2], y[0], y[1], y[2], g,
                        "analyse " + i, h.nextInt(5) == 0 ? null : "conseil " + i, source, h.nextInt(3) == 0 ? 1 : 0,
                        h.nextInt(6) == 0 ? 0 : 1 });
            }
            // articles et lignes
            int n = h.nextInt(10) == 0 ? 31 + h.nextInt(40) : h.nextInt(41);
            Map<String, List<String>> substancesArticle = new LinkedHashMap<>();
            for (int i = 0; i < n; i++) {
                String id = "F" + h.nextInt(80);
                b.lignes.add(id);
                if (b.noms.containsKey(id)) {
                    continue;
                }
                b.noms.put(id, "ART " + id);
                List<String[]> ds = new ArrayList<>();
                List<String> cles = new ArrayList<>();
                int nd = h.nextInt(4) == 0 ? 0 : 1 + (h.nextInt(5) == 0 ? 1 : 0);
                for (int d = 0; d < nd; d++) {
                    boolean active = h.nextInt(12) != 0;
                    String[] s1 = SUBSTANCES[h.nextInt(SUBSTANCES.length)];
                    String nom = s1[0];
                    List<String> k = new ArrayList<>();
                    k.add(s1[1]);
                    if (h.nextInt(4) == 0) {
                        String[] s2 = SUBSTANCES[h.nextInt(SUBSTANCES.length)];
                        nom = s1[0] + SEPARATEURS[h.nextInt(SEPARATEURS.length)] + s2[0];
                        k.add(s2[1]);
                        k.add(cleIndependante(nom));
                        composees++;
                    }
                    ds.add(new String[] { nom, active ? "enable" : "disable" });
                    if (active) {
                        cles.addAll(k);
                    }
                }
                b.dcis.put(id, ds);
                substancesArticle.put(id, cles);
            }
            Service s = new Service();
            Field f = MonographieServiceImpl.class.getDeclaredField("em");
            f.setAccessible(true);
            f.set(s, b.em());

            JSONObject r = s.interactionsVente("V" + v);

            assertEquals(0, s.lectures, "vente " + v + " : le site a ete lu");
            assertEquals(0, b.ecritures, "vente " + v + " : ecriture en base");
            assertTrue(b.requetes <= 5, "vente " + v + " : " + b.requetes + " requetes");
            assertTrue(r.getBoolean("success"));
            if ("0".equals(b.parametres.get("KEY_INTERACTIONS_VENTE"))) {
                assertFalse(r.getBoolean("active"), "vente " + v + " : coupee");
                coupees++;
                continue;
            }
            assertTrue(r.getBoolean("active"), "vente " + v + " : active meme si les monographies sont coupees");
            List<String> distincts = new ArrayList<>(new LinkedHashSet<>(b.lignes));
            // contre-verification du 09/12 (point 1) : plus de plafond a 30 articles, toutes les lignes comptent
            if (distincts.size() > 30) {
                plusDe30++;
            }
            List<JSONObject> attendu = attendu(distincts, b, substancesArticle);
            JSONArray obtenu = r.getJSONArray("alertes");
            assertEquals(attendu.size(), obtenu.length(), "vente " + v + " : nombre d'alertes");
            for (int i = 0; i < attendu.size(); i++) {
                JSONObject e = attendu.get(i), o = obtenu.getJSONObject(i);
                for (String k : new String[] { "produitA", "produitB", "nomA", "nomB", "classeA", "classeB", "niveau",
                        "conseilDispensateur", "analyse", "source", "couple" }) {
                    assertEquals(e.get(k), o.get(k), "vente " + v + ", alerte " + i + " : " + k);
                }
                assertEquals(e.getInt("gravite"), o.getInt("gravite"), "vente " + v + ", alerte " + i);
                assertEquals(e.getBoolean("aRelire"), o.getBoolean("aRelire"), "vente " + v + ", alerte " + i);
                assertFalse(o.getString("produitA").equals(o.getString("produitB")), "un produit avec lui-meme");
                aRelire += o.getBoolean("aRelire") ? 1 : 0;
            }
            alertes += obtenu.length();
            Set<String> vues = new LinkedHashSet<>();
            for (int i = 0; i < obtenu.length(); i++) {
                JSONObject o = obtenu.getJSONObject(i);
                String p = paire(o.getString("produitA"), o.getString("produitB"));
                Object[] c = couple(b, o.getString("couple"));
                assertTrue(vues.add(p + "|" + c[1] + "|" + c[2] + "~" + c[4] + "|" + c[5]),
                        "vente " + v + " : alerte en double");
            }
            doublonsSource += doublons(b);
        }
        assertTrue(
                alertes > 2000 && coupees > 100 && aRelire > 300 && composees > 1000 && plusDe30 > 50
                        && doublonsSource > 100,
                "jeu d'essai trop pauvre : " + alertes + " alertes, " + coupees + " coupees, " + aRelire + " a relire, "
                        + composees + " composees, " + plusDe30 + " > 30, " + doublonsSource + " couples en double");
    }

    /** Calcul independant : toutes les paires de produits x tous les couples, la meilleure par paire et cles. */
    /** Decision du 09/12 : une ligne Mayite est masquee par toute ligne d'une autre source du meme couple. */
    static boolean masqueParLOfficine(Object[] c, List<Object[]> couples) {
        if (!"MAYITE".equals(c[10])) {
            return false;
        }
        for (Object[] d : couples) {
            String ca = c[1] + "|" + c[2], cb = c[4] + "|" + c[5], da = d[1] + "|" + d[2], db = d[4] + "|" + d[5];
            boolean meme = (ca.equals(da) && cb.equals(db)) || (ca.equals(db) && cb.equals(da));
            if (meme && !"MAYITE".equals(d[10])) {
                return true;
            }
        }
        return false;
    }

    static List<JSONObject> attendu(List<String> ids, Base b, Map<String, List<String>> substancesArticle) {
        Map<String, Set<String>> membres = new HashMap<>();
        Map<String, String> libelles = new HashMap<>();
        for (String id : ids) {
            // membres types : « DCI|cle » et « CLASSE|cle » (une classe et une substance de meme nom sont distinctes)
            Set<String> m = new LinkedHashSet<>();
            for (String c : substancesArticle.getOrDefault(id, List.of())) {
                m.add("DCI|" + c);
                for (String[] cl : CLASSES) {
                    for (int i = 2; i < cl.length; i++) {
                        if (cl[i].equals(c)) {
                            m.add("CLASSE|" + cl[0]);
                        }
                    }
                }
            }
            membres.put(id, m);
        }
        Map<String, Object[]> meilleures = new LinkedHashMap<>();
        for (int i = 0; i < ids.size(); i++) {
            for (int j = i + 1; j < ids.size(); j++) {
                Set<String> mi = membres.get(ids.get(i)), mj = membres.get(ids.get(j));
                for (Object[] c : b.couples) {
                    if ((Integer) c[12] != 1 || masqueParLOfficine(c, b.couples)) {
                        continue;
                    }
                    String ta = c[1] + "|" + c[2], tb = c[4] + "|" + c[5];
                    boolean ab = mi.contains(ta) && mj.contains(tb);
                    boolean ba = mi.contains(tb) && mj.contains(ta);
                    if (!ab && !ba) {
                        continue;
                    }
                    String cle = ids.get(i) + "~" + ids.get(j) + "|" + ta + "~" + tb;
                    Object[] avant = meilleures.get(cle);
                    if (avant == null || plusGrave(c, (Object[]) avant[0])) {
                        meilleures.put(cle,
                                new Object[] { c, ab ? ids.get(i) : ids.get(j), ab ? ids.get(j) : ids.get(i) });
                    }
                }
            }
        }
        String[] niveaux = { "", "À prendre en compte", "Précaution d'emploi", "Association déconseillée",
                "Contre-indication" };
        List<JSONObject> out = new ArrayList<>();
        for (Object[] m : meilleures.values()) {
            Object[] c = (Object[]) m[0];
            out.add(new JSONObject().put("produitA", m[1]).put("nomA", b.noms.get(m[1])).put("produitB", m[2])
                    .put("nomB", b.noms.get(m[2])).put("classeA", c[3]).put("classeB", c[6])
                    .put("niveau", niveaux[(Integer) c[7]]).put("gravite", c[7]).put("analyse", c[8])
                    .put("conseilDispensateur", c[9] == null ? "" : c[9]).put("source", c[10])
                    .put("aRelire", (Integer) c[11] == 1).put("couple", c[0]));
        }
        out.sort((p, q) -> {
            int d = Integer.compare(q.getInt("gravite"), p.getInt("gravite"));
            for (String k : new String[] { "nomA", "nomB", "classeA", "classeB" }) {
                d = d != 0 ? d : p.getString(k).compareTo(q.getString(k));
            }
            return d;
        });
        return out;
    }

    static boolean plusGrave(Object[] c, Object[] avant) {
        int g = (Integer) c[7], ga = (Integer) avant[7];
        if (g != ga) {
            return g > ga;
        }
        int r = (Integer) c[11], ra = (Integer) avant[11];
        if (r != ra) {
            return r == 0;
        }
        return ((String) c[0]).compareTo((String) avant[0]) < 0;
    }

    /** Cle d'un nom compose, ecrite sans le code teste : lettres sans accents, le reste en un espace. */
    static String cleIndependante(String s) {
        String a = "àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ", z = "aaaeeeeiioouuucaaaeeeeiioouuuc";
        StringBuilder sb = new StringBuilder();
        for (char ch : s.toCharArray()) {
            int i = a.indexOf(ch);
            char c = Character.toLowerCase(i >= 0 ? z.charAt(i) : ch);
            sb.append((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') ? c : ' ');
        }
        return sb.toString().trim().replaceAll(" +", " ");
    }

    static String paire(String x, String y) {
        return x.compareTo(y) <= 0 ? x + "~" + y : y + "~" + x;
    }

    static Object[] couple(Base b, String id) {
        for (Object[] c : b.couples) {
            if (c[0].equals(id)) {
                return c;
            }
        }
        throw new IllegalStateException(id);
    }

    static int doublons(Base b) {
        Set<String> v = new LinkedHashSet<>();
        int n = 0;
        for (Object[] c : b.couples) {
            n += v.add(c[2] + "~" + c[5]) ? 0 : 1;
        }
        return n;
    }
}
