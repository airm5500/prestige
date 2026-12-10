package rest.query.repo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.GammeProduit;
import dal.Laboratoire;
import dal.enumeration.Statut;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.persistence.EntityManager;
import javax.persistence.TypedQuery;
import org.hibernate.SessionFactory;
import org.hibernate.boot.MetadataSources;
import org.hibernate.boot.registry.StandardServiceRegistry;
import org.hibernate.boot.registry.StandardServiceRegistryBuilder;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Ecrans « Laboratoire produits » et « Gamme produits » : recherche (GET v1/laboratoireproduits et v1/gammeproduits).
 * <p>
 * Defaut du 09/12 : toute recherche avec un texte echouait (requete mal formee « AND ORDER BY », et « o.code » sur un
 * laboratoire qui n'a pas de code) ; l'erreur etait avalee, l'ecran affichait une liste vide et un total de 0.
 * </p>
 * <p>
 * Test de COHERENCE sur 2 000 cas tires au hasard (graine fixe) : laboratoire ou gamme, texte nul, vide, blanc, avec
 * accents, apostrophe, chiffres, casse melangee, espaces autour ; debut et taille de page variables ; liste paginee ou
 * entiere. Chaque requete est analysee par le vrai analyseur de Hibernate (meme version que l'application, sans base).
 * Regles : aucune requete refusee ; la liste et le total portent exactement le meme filtre (meme FROM, meme WHERE,
 * memes valeurs) ; chaque parametre de la requete a une valeur ; seul l'etat actif est lu ; le texte est cherche sans
 * les espaces autour ; texte blanc = aucun filtre de texte ; page appliquee si et seulement si la liste n'est pas
 * entiere ; le total rendu est celui de la base (jamais un 0 de repli).
 * </p>
 */
class LaboratoireGammeRechercheCoherenceTest {

    private static StandardServiceRegistry registre;
    private static SessionFactory usine;

    @BeforeAll
    static void demarrer() {
        /* aucun acces a une base : le dialecte est donne, les metadonnees JDBC ne sont pas lues */
        registre = new StandardServiceRegistryBuilder()
                .applySetting("hibernate.dialect", "org.hibernate.dialect.MySQL57Dialect")
                .applySetting("hibernate.temp.use_jdbc_metadata_defaults", "false")
                .applySetting("hibernate.hbm2ddl.auto", "none").build();
        usine = new MetadataSources(registre).addAnnotatedClass(Laboratoire.class).addAnnotatedClass(GammeProduit.class)
                .buildMetadata().buildSessionFactory();
    }

    @AfterAll
    static void arreter() {
        if (usine != null) {
            usine.close();
        }
        StandardServiceRegistryBuilder.destroy(registre);
    }

    /** une requete telle que l'application l'a construite : texte, valeurs, page, et ce qui a ete lu */
    static final class Trace {
        String hql;
        RuntimeException refus;
        final Map<Integer, Object> valeurs = new HashMap<>();
        Integer debut;
        Integer taille;
        boolean lue;
    }

    /** depot de recherche dont le gestionnaire d'entites analyse chaque requete et rend un total et une liste connus */
    static final class Depot extends ProduitQueryRepo {
        final List<Trace> traces = new ArrayList<>();
        long totalBase;
        final EntityManager reel = usine.createEntityManager();

        @Override
        EntityManager getEntityManager() {
            return (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                    new Class<?>[] { EntityManager.class }, (proxy, m, a) -> {
                        if (!"createQuery".equals(m.getName()) || a.length != 2) {
                            throw new UnsupportedOperationException(m.getName());
                        }
                        Trace t = new Trace();
                        t.hql = (String) a[0];
                        traces.add(t);
                        try {
                            reel.createQuery(t.hql, (Class<?>) a[1]);
                        } catch (RuntimeException e) {
                            t.refus = e;
                            throw e;
                        }
                        return requete(t);
                    });
        }

        private TypedQuery<?> requete(Trace t) {
            return (TypedQuery<?>) Proxy.newProxyInstance(TypedQuery.class.getClassLoader(),
                    new Class<?>[] { TypedQuery.class }, (proxy, m, a) -> {
                        switch (m.getName()) {
                        case "setParameter":
                            t.valeurs.put((Integer) a[0], a[1]);
                            return proxy;
                        case "setFirstResult":
                            t.debut = (Integer) a[0];
                            return proxy;
                        case "setMaxResults":
                            t.taille = (Integer) a[0];
                            return proxy;
                        case "getSingleResult":
                            t.lue = true;
                            return totalBase;
                        case "getResultList":
                            t.lue = true;
                            return Collections.emptyList();
                        default:
                            throw new UnsupportedOperationException(m.getName());
                        }
                    });
        }
    }

    private static final String[] MOTS = { "sanofi", "PFIZER", "L'Oréal", "Bioderma", "laboratoire 3", "ÉLÉA",
            "gamme-01", "a", "zz", "Ça", "Dr. Smith", "1234" };

    private static String texte(Random r) {
        switch (r.nextInt(8)) {
        case 0:
            return null;
        case 1:
            return "";
        case 2:
            return new String[] { " ", "   ", "\t" }[r.nextInt(3)];
        default:
            String m = MOTS[r.nextInt(MOTS.length)];
            if (r.nextBoolean()) {
                m = m.substring(r.nextInt(Math.max(1, m.length() - 1)));
            }
            return (r.nextInt(4) == 0 ? "  " : "") + m + (r.nextInt(4) == 0 ? " " : "");
        }
    }

    private static final Pattern FILTRE = Pattern.compile("(?is)\\bFROM\\b(.*?)(\\bORDER\\s+BY\\b.*)?$");
    private static final Pattern PARAM = Pattern.compile("\\?(\\d+)");

    private static String filtre(String hql) {
        Matcher m = FILTRE.matcher(hql);
        assertTrue(m.find(), hql);
        return m.group(1).replaceAll("\\s+", " ").trim();
    }

    @Test
    @DisplayName("2 000 cas : requete acceptee, meme filtre pour la liste et le total, total de la base")
    void deuxMilleCas() {
        Random r = new Random(20261209L);
        int avecTexte = 0, sansTexte = 0, entieres = 0, labos = 0;
        for (int i = 0; i < 2000; i++) {
            Depot d = new Depot();
            d.totalBase = 1 + r.nextInt(5000);
            boolean labo = r.nextBoolean();
            String q = texte(r);
            int debut = r.nextInt(3) * 20 + (r.nextInt(5) == 0 ? 7 : 0);
            int taille = new int[] { 1, 20, 50, 9999 }[r.nextInt(4)];
            boolean tout = r.nextInt(6) == 0;
            labos += labo ? 1 : 0;
            entieres += tout ? 1 : 0;
            String cas = "cas " + i + " " + (labo ? "labo" : "gamme") + " [" + q + "] " + debut + "/" + taille
                    + (tout ? " tout" : "");

            Long total = labo ? d.countLaboratoire(q) : d.countGammeProduit(q);
            List<?> liste = labo ? d.findAllLaboratoire(q, debut, taille, tout)
                    : d.findAllGammeProduit(q, debut, taille, tout);

            assertEquals(2, d.traces.size(), cas + " : une requete pour le total, une pour la liste");
            Trace tt = d.traces.get(0), tl = d.traces.get(1);
            assertTrue(tt.refus == null && tl.refus == null, cas + " : requete refusee par Hibernate : "
                    + (tt.refus != null ? tt.hql + " -> " + tt.refus : tl.hql + " -> " + tl.refus));
            assertTrue(tt.lue && tl.lue, cas + " : requetes executees");
            assertEquals(d.totalBase, total, cas + " : total rendu = total de la base");
            assertTrue(liste.isEmpty(), cas);

            /* meme filtre : FROM ... WHERE ... identiques, memes valeurs */
            assertEquals(filtre(tl.hql), filtre(tt.hql), cas + " : liste et total sur le meme filtre");
            assertEquals(tl.valeurs, tt.valeurs, cas + " : liste et total avec les memes valeurs");
            assertTrue(filtre(tt.hql).startsWith(labo ? "Laboratoire " : "GammeProduit "), cas + " : " + tt.hql);
            assertFalse(tt.hql.toUpperCase().contains("ORDER BY"), cas + " : pas de tri sur un total : " + tt.hql);
            assertTrue(tl.hql.matches("(?is).*ORDER\\s+BY\\s+o\\.libelle\\s+ASC\\s*"),
                    cas + " : liste triee par libelle : " + tl.hql);

            /* chaque parametre de la requete a une valeur, et rien d'autre */
            for (Trace t : d.traces) {
                Matcher m = PARAM.matcher(t.hql);
                java.util.Set<Integer> attendus = new java.util.TreeSet<>();
                while (m.find()) {
                    attendus.add(Integer.valueOf(m.group(1)));
                }
                assertEquals(attendus, new java.util.TreeSet<>(t.valeurs.keySet()), cas + " : parametres de " + t.hql);
            }

            /* etat actif seul */
            assertTrue(tt.valeurs.containsValue(Statut.ENABLE), cas + " : seuls les actifs");
            assertTrue(tt.hql.contains("o.status"), cas);

            /* texte : sans les espaces autour, cherche dans le libelle (et le code pour une gamme) */
            boolean blanc = q == null || q.trim().isEmpty();
            List<Object> motifs = new ArrayList<>();
            for (Object v : tt.valeurs.values()) {
                if (v instanceof String) {
                    motifs.add(v);
                }
            }
            if (blanc) {
                sansTexte++;
                assertTrue(motifs.isEmpty(), cas + " : texte blanc, aucun filtre de texte : " + tt.valeurs);
                assertFalse(tt.hql.contains("LIKE"), cas + " : " + tt.hql);
            } else {
                avecTexte++;
                assertEquals(1, motifs.size(), cas + " : un seul motif : " + tt.valeurs);
                assertEquals("%" + q.trim() + "%", motifs.get(0), cas + " : motif de recherche");
                assertTrue(tt.hql.contains("o.libelle LIKE"), cas + " : recherche dans le libelle : " + tt.hql);
                assertEquals(!labo, tt.hql.contains("o.code LIKE"),
                        cas + " : code cherche pour une gamme seulement : " + tt.hql);
            }

            /* page */
            if (tout) {
                assertTrue(tl.debut == null && tl.taille == null, cas + " : liste entiere, sans page");
            } else {
                assertEquals(Integer.valueOf(debut), tl.debut, cas + " : debut de page");
                assertEquals(Integer.valueOf(taille), tl.taille, cas + " : taille de page");
            }
            assertTrue(tt.debut == null && tt.taille == null, cas + " : total sans page");
        }
        assertTrue(avecTexte > 1000 && sansTexte > 300 && entieres > 200 && labos > 800 && labos < 1200,
                "repartition des cas : " + avecTexte + " avec texte, " + sansTexte + " sans, " + entieres
                        + " entieres, " + labos + " labos");
    }
}
