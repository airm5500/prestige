package rest.service.impl.interactions;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import util.interactions.InteractionsLocales;

/**
 * Lecture d'un fichier d'interactions (decisions du 08/12) : titres de colonnes varies, niveaux ecrits de plusieurs
 * facons, cles rangees (A avant B), lignes refusees. 5 000 lignes tirees avec une graine fixe.
 */
class ImportInteractionsTest {

    @Test
    void colonnesReconnues() {
        assertNotNull(ImportInteractions.format(Arrays.asList("Substance A", "Substance B", "Niveau")));
        ImportInteractions.Format f = ImportInteractions
                .format(Arrays.asList("Conduite à tenir", "Mécanisme", "Gravité", "Type B", "B", "Type A", "A"));
        assertEquals(6, f.a);
        assertEquals(4, f.b);
        assertEquals(2, f.niveau);
        assertEquals(1, f.analyse);
        assertEquals(0, f.conseil);
        ImportInteractions.Format c = ImportInteractions.format(Arrays.asList("Classe", "DCI"));
        assertTrue(c.classes);
        assertNull(ImportInteractions.format(Arrays.asList("Substance A", "Niveau")));
        assertNull(ImportInteractions.format(Arrays.asList("Produit", "Prix")));
    }

    @Test
    void niveaux() {
        String[][] cas = { { "4", "4" }, { "CI", "4" }, { "Contre-indication", "4" }, { "3", "3" }, { "AD", "3" },
                { "Association déconseillée", "3" }, { "2", "2" }, { "pe", "2" }, { "Précaution d'emploi", "2" },
                { "1", "1" }, { "APEC", "1" }, { "À prendre en compte", "1" }, { "", "0" }, { "5", "0" },
                { "grave", "0" } };
        for (String[] c : cas) {
            assertEquals(Integer.parseInt(c[1]), ImportInteractions.gravite(c[0]), c[0]);
        }
    }

    @Test
    void lignesTireesAuHasard() {
        ImportInteractions.Format f = ImportInteractions.format(
                Arrays.asList("Substance A", "Type A", "Substance B", "Type B", "Niveau", "Analyse", "Conseil"));
        String[] noms = { "Ibuprofène", "WARFARINE", "AINS", "Anticoagulants oraux", "Méthotrexate", "", "  ",
                "Sulfate ferreux", "IEC" };
        String[] niveaux = { "4", "CI", "AD", "Précaution d'emploi", "APEC", "1", "", "9" };
        String[] types = { "DCI", "classe", "CLASSE", "", "autre" };
        Random h = new Random(20261208L);
        int lus = 0, refuses = 0, inverses = 0;
        for (int n = 0; n < 5000; n++) {
            String a = noms[h.nextInt(noms.length)], b = noms[h.nextInt(noms.length)];
            String ta = types[h.nextInt(types.length)], tb = types[h.nextInt(types.length)];
            String niv = niveaux[h.nextInt(niveaux.length)];
            String an = h.nextBoolean() ? "" : "analyse " + n, co = h.nextBoolean() ? "" : "conseil " + n;
            List<String> l = new ArrayList<>(Arrays.asList(a, ta, b, tb, niv, an, co));
            if (h.nextInt(10) == 0) {
                l = l.subList(0, 3); // ligne courte
            }
            Object x = ImportInteractions.lire(f, l);
            String ka = InteractionsLocales.cle(a), kb = InteractionsLocales.cle(b);
            int g = l.size() < 5 ? 0 : ImportInteractions.gravite(niv);
            if (ka.isEmpty() || kb.isEmpty() || g == 0) {
                assertNull(x, "ligne " + n);
                refuses++;
                continue;
            }
            InteractionsLocales.Couple c = (InteractionsLocales.Couple) x;
            assertTrue(c.cleA.compareTo(c.cleB) <= 0, "ligne " + n + " : cles rangees");
            // a cle egale (classe et substance homonymes), la classe d'abord (contre-verification du 10/12)
            boolean classeA = "classe".equalsIgnoreCase(ta.trim()), classeB = "classe".equalsIgnoreCase(tb.trim());
            boolean inverse = ka.compareTo(kb) > 0 || (ka.equals(kb) && classeB && !classeA);
            inverses += inverse ? 1 : 0;
            assertEquals(inverse ? kb : ka, c.cleA);
            assertEquals((inverse ? b : a).trim(), c.libelleA);
            assertEquals((inverse ? a : b).trim(), c.libelleB);
            String typeA = inverse ? tb : ta;
            assertEquals("classe".equalsIgnoreCase(typeA) ? "CLASSE" : "DCI", c.typeA, "ligne " + n);
            assertEquals(g, c.gravite);
            assertEquals(an.isEmpty() ? null : an, c.analyse);
            assertEquals(co.isEmpty() ? null : co, c.conseil);
            assertEquals("FICHIER", c.source);
            assertTrue(!c.aRelire);
            lus++;
        }
        assertTrue(lus > 1500 && refuses > 1000 && inverses > 500, lus + " lus, " + refuses + " refuses, " + inverses);
    }
}
