package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.InputStream;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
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
import util.monographie.FichePharmagora;
import util.monographie.InteractionsProduits;

/**
 * Support du 08/12 : la vente ne depend jamais d'un site internet. Les interactions d'une vente se calculent avec les
 * seules fiches deja gardees en base : le site n'est jamais lu, rien n'est ecrit dans le cache, et le resultat est
 * celui que donnent les fiches en base (memes alertes, articles sans fiche = les autres). 5 000 ventes tirees au hasard
 * (graine fixe) : 0 a 40 lignes, produit repete, articles sans correspondance, absents, trouves avec ou sans fiche «
 * interactions », CIP change depuis la recherche, fiche ancienne, plus de 30 articles.
 */
class InteractionsVenteEnBaseCoherenceTest {

    private static final int VENTES = 5000;

    /** Base simulee : parametres, lignes des ventes, articles, correspondances et fiches. */
    static final class Base {
        final Map<String, String> parametres = new HashMap<>();
        final Map<String, List<String>> ventes = new HashMap<>();
        final Map<String, Object[]> articles = new HashMap<>();
        final Map<String, Object[]> correspondances = new HashMap<>(); // famille -> {produit, statut, cip, date}
        final Map<String, String> fiches = new HashMap<>(); // produit|rubrique -> contenu
        int ecritures;

        EntityManager em() {
            return (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                    new Class<?>[] { EntityManager.class }, (o, m, a) -> {
                        if ("createNativeQuery".equals(m.getName())) {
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
            Object x = p.get(1);
            if (sql.contains("FROM t_parameters")) {
                if (parametres.containsKey(x)) {
                    r.add(parametres.get(x));
                }
            } else if (sql.contains("FROM t_preenregistrement_detail")) {
                r.addAll(new LinkedHashSet<>(ventes.getOrDefault(x, List.of())));
            } else if (sql.contains("FROM t_famille")) {
                if (articles.containsKey(x)) {
                    r.add(articles.get(x));
                }
            } else if (sql.contains("FROM t_monographie_produit")) {
                Object[] c = correspondances.get(x);
                if (c != null) {
                    r.add(sql.contains("dt_RECHERCHE") ? c : new Object[] { c[0], c[1], c[2] });
                }
            } else if (sql.contains("FROM t_monographie")) {
                String f = fiches.get(x + "|" + p.get(2));
                if (f != null) {
                    r.add(sql.contains("dt_LECTURE") ? new Object[] { f, new java.util.Date(0) } : f);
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

    private static String doliprane() throws Exception {
        try (InputStream in = InteractionsVenteEnBaseCoherenceTest.class
                .getResourceAsStream("/monographie/qPX_506504_3.html")) {
            return FichePharmagora.lireFiche(new String(in.readAllBytes(), StandardCharsets.ISO_8859_1), 3).toString();
        }
    }

    private static String classe(String nom) {
        return new JSONObject()
                .put("interactions",
                        new JSONArray().put(new JSONObject().put("classe", nom).put("avec", new JSONArray())))
                .toString();
    }

    @Test
    void laVenteNeLitJamaisLeSiteEtDonneLeResultatDesFichesEnBase() throws Exception {
        String[] contenus = { doliprane(), classe("Antivitamines K"), classe("Antiacides"), classe("Divers") };
        Random h = new Random(20261208L);
        int alertesVues = 0, sansFicheVus = 0, coupes = 0;
        for (int v = 0; v < VENTES; v++) {
            Base b = new Base();
            b.parametres.put("KEY_MONOGRAPHIE_ACTIF", "1");
            b.parametres.put("KEY_INTERACTIONS_VENTE", h.nextInt(20) == 0 ? "0" : "1");
            b.parametres.put("KEY_MONOGRAPHIE_URL", "http://127.0.0.1:1/");
            int n = h.nextInt(41);
            List<String> lignes = new ArrayList<>();
            List<InteractionsProduits.Produit> attendus = new ArrayList<>();
            List<String> attendusSansFiche = new ArrayList<>();
            Set<String> vus = new LinkedHashSet<>();
            for (int i = 0; i < n; i++) {
                String id = "F" + h.nextInt(60);
                lignes.add(id);
                if (b.articles.containsKey(id)) {
                    continue;
                }
                String cip = String.valueOf(1000000 + h.nextInt(9000000));
                b.articles.put(id, new Object[] { "ART " + id, cip });
                int cas = h.nextInt(6);
                String produit = "P" + id;
                String fiche = null;
                if (cas == 1) {
                    b.correspondances.put(id, new Object[] { null, "ABSENT", cip, new java.util.Date() });
                } else if (cas == 2) {
                    b.correspondances.put(id, new Object[] { produit, "TROUVE", cip, new java.util.Date() });
                } else if (cas == 3) {
                    b.correspondances.put(id, new Object[] { produit, "TROUVE", "9" + cip, new java.util.Date() });
                    b.fiches.put(produit + "|3", contenus[h.nextInt(contenus.length)]);
                } else if (cas >= 4) {
                    b.correspondances.put(id, new Object[] { produit, "TROUVE", cip, new java.util.Date(0) });
                    fiche = contenus[h.nextInt(contenus.length)];
                    b.fiches.put(produit + "|3", fiche);
                    if (h.nextInt(4) == 0) {
                        b.fiches.put(produit + "|1", classe("Rubrique 1"));
                    }
                }
                if (vus.add(id) && vus.size() <= MonographieServiceImpl.MAX_INTERACTIONS) {
                    if (fiche == null) {
                        attendusSansFiche.add(id);
                    } else {
                        attendus.add(new InteractionsProduits.Produit(id, "ART " + id, new JSONObject(fiche)));
                    }
                }
            }
            b.ventes.put("V", lignes);
            Service s = new Service();
            Field f = MonographieServiceImpl.class.getDeclaredField("em");
            f.setAccessible(true);
            f.set(s, b.em());

            JSONObject r = s.interactionsVente("V");

            assertEquals(0, s.lectures, "vente " + v + " : le site a ete lu");
            assertEquals(0, b.ecritures, "vente " + v + " : ecriture dans le cache");
            assertTrue(r.getBoolean("success"));
            if ("0".equals(b.parametres.get("KEY_INTERACTIONS_VENTE"))) {
                assertFalse(r.getBoolean("active"));
                coupes++;
                continue;
            }
            assertTrue(r.getBoolean("active"));
            assertFalse(r.optBoolean("indisponible"), "vente " + v + " : indisponible sans lecture du site");
            if (vus.size() < 2) {
                assertEquals(0, r.getJSONArray("alertes").length());
                continue;
            }
            JSONArray sf = r.getJSONArray("sansFiche");
            List<String> ids = new ArrayList<>();
            for (int i = 0; i < sf.length(); i++) {
                ids.add(sf.getJSONObject(i).getString("id"));
            }
            assertEquals(attendusSansFiche, ids, "vente " + v + " : articles sans fiche");
            assertEquals(InteractionsProduits.alertes(attendus).toString(), r.getJSONArray("alertes").toString(),
                    "vente " + v + " : alertes");
            assertTrue(ids.size() + attendus.size() <= MonographieServiceImpl.MAX_INTERACTIONS);
            alertesVues += r.getJSONArray("alertes").length();
            sansFicheVus += ids.size();
        }
        assertTrue(alertesVues > 100 && sansFicheVus > 1000 && coupes > 50,
                "jeu d'essai trop pauvre : " + alertesVues + " alertes, " + sansFicheVus + " sans fiche, " + coupes);
    }
}
