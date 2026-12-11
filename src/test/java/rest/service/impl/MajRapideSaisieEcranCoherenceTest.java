package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Random;
import javax.script.Invocable;
import javax.script.ScriptEngine;
import javax.script.ScriptEngineManager;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

/**
 * Retours du 11/12, points A4, A5 et A7 de l'onglet MAJ RAPIDES.
 * <ul>
 * <li>A4 / A5 : la valeur que l'ecran calcule a chaque frappe (MajRapideGrid.completer, JavaScript) est celle que le
 * serveur retiendra (MajRapideReserve.calculer) : sur des dizaines de milliers de cas tires au hasard (graine fixe),
 * l'ecran refuse exactement ce que le serveur refuse (negatif, decimal, au-dela du total), et quand il accepte, rayon +
 * reserve = total, jamais negatif, et le serveur arrive aux memes stocks.</li>
 * <li>A7 : un code scanne est nettoye (espaces, zeros de tete) avant d'etre compare au CIP et a l'EAN13.</li>
 * </ul>
 */
class MajRapideSaisieEcranCoherenceTest {

    private static final long GRAINE = 20261211L;
    private static final int CAS = 40000;
    private static final String GRILLE = "src/main/webapp/general/app/view/stockmanagement/reserve/MajRapideGrid.js";

    /** Charge MajRapideGrid.js avec un Ext.define factice et rend la fonction statique completer. */
    private static Invocable ecran() throws Exception {
        ScriptEngine js = new ScriptEngineManager().getEngineByName("nashorn");
        Assumptions.assumeTrue(js != null, "moteur JavaScript absent de ce JDK");
        js.eval("var definitions = {}; var Ext = {define: function (n, c) { definitions[n] = c; }};"
                + "function completer(t, c, v) {"
                + " return definitions['testextjs.view.stockmanagement.reserve.MajRapideGrid'].statics.completer(t, c, v); }");
        js.eval(new String(Files.readAllBytes(Paths.get(GRILLE)), StandardCharsets.UTF_8));
        return (Invocable) js;
    }

    private static Integer appel(Invocable js, int total, String champ, Object valeur) throws Exception {
        Object r = js.invokeFunction("completer", total, champ, valeur);
        return r == null ? null : ((Number) r).intValue();
    }

    @Test
    void casConnus() throws Exception {
        Invocable js = ecran();
        assertEquals(Integer.valueOf(14), appel(js, 14, "reserve", 0));
        assertEquals(Integer.valueOf(5), appel(js, 14, "reserve", 9));
        assertEquals(Integer.valueOf(0), appel(js, 14, "rayon", 14));
        assertNull(appel(js, 14, "reserve", 15));
        assertNull(appel(js, 14, "reserve", -1));
        assertNull(appel(js, 14, "reserve", 1.5));
        assertNull(appel(js, 14, "reserve", ""));
        assertNull(appel(js, 0, "rayon", 1));
        assertEquals(Integer.valueOf(0), appel(js, 0, "rayon", 0));
    }

    /** L'ecran et le serveur disent la meme chose, pour une saisie du rayon comme de la reserve. */
    @Test
    void ecranEgalServeur() throws Exception {
        Invocable js = ecran();
        Random rnd = new Random(GRAINE);
        int acceptes = 0;
        int refuses = 0;
        for (int i = 0; i < CAS; i++) {
            int rayon = rnd.nextInt(4) == 0 ? 0 : rnd.nextInt(60);
            int reserve = rnd.nextInt(4) == 0 ? 0 : rnd.nextInt(60);
            int total = rayon + reserve;
            boolean saisitRayon = rnd.nextBoolean();
            int tirage = rnd.nextInt(10);
            Object valeur;
            if (tirage == 0) {
                valeur = -1 - rnd.nextInt(5);
            } else if (tirage == 1) {
                valeur = total + 1 + rnd.nextInt(5);
            } else if (tirage == 2) {
                valeur = rnd.nextInt(total + 1) + 0.5;
            } else {
                valeur = rnd.nextInt(total + 1);
            }
            Integer autre = appel(js, total, saisitRayon ? "rayon" : "reserve", valeur);
            boolean entier = valeur instanceof Integer;
            Integer saisi = entier ? (Integer) valeur : null;
            if (!entier) {
                assertNull(autre, "decimal refuse a l'ecran : " + valeur);
                refuses++;
                continue;
            }
            MajRapideReserve.Resultat r = MajRapideReserve.calculer(rayon, reserve, rayon, reserve,
                    saisitRayon ? saisi : null, saisitRayon ? null : saisi);
            if (autre == null) {
                refuses++;
                assertTrue(!r.accepte(), "l'ecran refuse, le serveur doit refuser : " + rayon + "/" + reserve + " "
                        + (saisitRayon ? "rayon " : "reserve ") + saisi);
                continue;
            }
            assertTrue(autre >= 0 && saisi + autre == total, "rayon + reserve = total, jamais negatif");
            int rayonEcran = saisitRayon ? saisi : autre;
            if (rayonEcran == rayon) {
                /* rien a changer : l'ecran montre les memes valeurs, le serveur le signale sans rien faire */
                assertTrue(!r.accepte() && r.refus.contains("Rien à changer"));
                continue;
            }
            acceptes++;
            assertTrue(r.accepte(), "l'ecran accepte, le serveur aussi : " + r.refus);
            assertEquals(rayonEcran, r.rayonApres);
            assertEquals(total - rayonEcran, r.reserveApres);
            assertEquals(Math.abs(rayonEcran - rayon), r.quantite);
        }
        assertTrue(acceptes > CAS / 3 && refuses > CAS / 10, acceptes + " acceptes, " + refuses + " refuses");
    }

    @Test
    void codeScanne() {
        assertEquals("3400930000017", ReserveServiceImpl.codeNormalise("3400930000017"));
        assertEquals("3400930", ReserveServiceImpl.codeNormalise("0003400930"));
        assertEquals("34009", ReserveServiceImpl.codeNormalise(" 34 009 "));
        assertEquals("ZZMJS1", ReserveServiceImpl.codeNormalise("ZZMJS1"));
        assertNull(ReserveServiceImpl.codeNormalise("abc"));
        assertNull(ReserveServiceImpl.codeNormalise("ZZ-12"));
        assertNull(ReserveServiceImpl.codeNormalise("0000"));
        assertNull(ReserveServiceImpl.codeNormalise(null));
        assertNull(ReserveServiceImpl.codeNormalise("123456789012345678901"));
        assertNotNull(ReserveServiceImpl.codeNormalise("12345678901234567890"));
    }
}
