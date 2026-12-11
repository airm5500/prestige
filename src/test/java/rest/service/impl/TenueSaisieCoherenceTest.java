package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 08/12, point 9 : qui tient une vente en saisie. Deux onglets du même navigateur partagent la session HTTP ;
 * l'identifiant d'onglet les distingue. Règles : même session et même onglet = tenue ; même session, autre onglet = pas
 * tenue ; autre session = jamais ; un appel sans onglet (ancien écran) ou une vente tenue sans onglet (avant la mise à
 * jour) se comparent sur la seule session, comme avant. La valeur écrite tient dans la colonne (64) et garde l'onglet
 * entier. Vérifié sur 20 000 cas tirés au hasard (graine fixe), sessions et onglets de longueurs variées.
 */
class TenueSaisieCoherenceTest {

    private static final String LETTRES = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

    private static String tirer(Random r, int min, int max) {
        int n = min + r.nextInt(max - min + 1);
        StringBuilder b = new StringBuilder(n);
        for (int i = 0; i < n; i++) {
            b.append(LETTRES.charAt(r.nextInt(LETTRES.length())));
        }
        return b.toString();
    }

    private static VenteSaisieService.Acteur acteur(String session, String onglet) {
        return new VenteSaisieService.Acteur("U", "P", session, onglet, null);
    }

    @Test
    void casConnus() {
        VenteSaisieService.Acteur a1 = acteur("S1", "o1"), a2 = acteur("S1", "o2"), b = acteur("S2", "o1");
        assertEquals("S1#o1", a1.session);
        assertTrue(VenteSaisieService.tenue("S1#o1", a1));
        assertFalse(VenteSaisieService.tenue("S1#o1", a2), "autre onglet du même navigateur");
        assertFalse(VenteSaisieService.tenue("S1#o1", b), "autre navigateur");
        assertTrue(VenteSaisieService.tenue("S1#o1", acteur("S1", null)), "ancien écran, même session");
        assertTrue(VenteSaisieService.tenue("S1", a2), "vente tenue avant la mise à jour, même session");
        assertFalse(VenteSaisieService.tenue("S2", a1));
        assertFalse(VenteSaisieService.tenue(null, a1));
        assertFalse(VenteSaisieService.tenue("S1#o1", null));
        assertFalse(VenteSaisieService.tenue("S1#o1", acteur(null, "o1")), "sans session, rien n'est tenu");
        assertEquals(null, acteur(null, "o1").session);
    }

    @Test
    void vingtMilleCas() {
        Random r = new Random(20261208L);
        int memeOnglet = 0, autreOnglet = 0, autreSession = 0, compat = 0;
        for (int i = 0; i < 20000; i++) {
            String s1 = tirer(r, 1, 70), o1 = r.nextInt(8) == 0 ? null : tirer(r, 1, 16);
            VenteSaisieService.Acteur tenant = acteur(s1, o1);
            String ecrit = tenant.session;
            // la valeur écrite tient dans saisie_session et garde l'onglet entier
            assertTrue(ecrit.length() <= 64, ecrit);
            if (o1 != null) {
                assertTrue(ecrit.endsWith("#" + o1), ecrit);
            } else {
                assertEquals(s1.length() <= 64 ? s1 : s1.substring(0, 64), ecrit);
            }
            // l'écran qui tient la vente la tient toujours
            assertTrue(VenteSaisieService.tenue(ecrit, tenant), ecrit);
            int cas = r.nextInt(4);
            if (cas == 0) {
                // même session, autre onglet : jamais tenue (sauf vente écrite sans onglet, voir compatibilité)
                String o2 = tirer(r, 1, 16);
                if (o2.equals(o1)) {
                    continue;
                }
                // contre-verification Codex (1) : une session tronquee se compare sur sa partie gardee
                boolean attendu = o1 == null;
                assertEquals(attendu, VenteSaisieService.tenue(ecrit, acteur(s1, o2)), ecrit + " / " + o2);
                autreOnglet++;
            } else if (cas == 1) {
                // autre session : jamais tenue, quel que soit l'onglet
                String s2 = tirer(r, 1, 70);
                if (s2.equals(s1)) {
                    continue;
                }
                String o2 = r.nextBoolean() ? o1 : tirer(r, 1, 16);
                assertFalse(VenteSaisieService.tenue(ecrit, acteur(s2, o2)), ecrit + " / " + s2);
                assertFalse(VenteSaisieService.tenue(ecrit, acteur(s2, null)), ecrit + " / " + s2);
                autreSession++;
            } else if (cas == 2) {
                // appel sans onglet (ancien écran) de la même session : comme avant, tenue, même quand la session a
                // été tronquée pour loger l'onglet (contre-verification Codex, point 1)
                assertTrue(VenteSaisieService.tenue(ecrit, acteur(s1, null)), ecrit);
                compat++;
            } else {
                assertTrue(VenteSaisieService.tenue(ecrit, acteur(s1, o1)), ecrit);
                memeOnglet++;
            }
        }
        assertTrue(memeOnglet > 4000 && autreOnglet > 4000 && autreSession > 4000 && compat > 4000,
                memeOnglet + "/" + autreOnglet + "/" + autreSession + "/" + compat);
    }

    /** Contre-verification Codex (1) : longueurs juste avant et après la troncature, appel sans onglet du titulaire. */
    @Test
    void sessionsAuxLimitesDeLaTroncature() {
        String onglet = "abcdefghijklmnop";
        for (int n = 40; n <= 70; n++) {
            String s = tirer(new Random(n), n, n);
            VenteSaisieService.Acteur tenant = acteur(s, onglet);
            assertTrue(tenant.session.length() <= 64, s);
            assertTrue(VenteSaisieService.tenue(tenant.session, tenant), "titulaire, longueur " + n);
            assertTrue(VenteSaisieService.tenue(tenant.session, acteur(s, null)), "sans onglet, longueur " + n);
            assertFalse(VenteSaisieService.tenue(tenant.session, acteur(s, "zzz")), "autre onglet, longueur " + n);
            assertFalse(VenteSaisieService.tenue(tenant.session, acteur("X" + s, null)),
                    "autre session, longueur " + n);
        }
    }

    /** Contre-verification Codex (3) : l'empreinte de la tenue, donnée à l'écran, ne révèle pas la session. */
    @Test
    void empreinteDeLaTenue() {
        String e = VenteSaisieService.empreinte("S1#o1");
        assertEquals(16, e.length());
        assertTrue(e.matches("[0-9a-f]{16}"), e);
        assertEquals(e, VenteSaisieService.empreinte("S1#o1"));
        assertFalse(e.equals(VenteSaisieService.empreinte("S1#o2")));
        assertFalse(e.contains("S1"));
        assertEquals(VenteSaisieService.empreinte(null), VenteSaisieService.empreinte(""));
    }

    /** Le message de l'écran dépossédé nomme le poste quand il est connu, et dit qu'on ne peut plus rien y écrire. */
    @Test
    void messageDeLEcranDepossede() {
        assertEquals("Cette vente a été reprise sur un autre poste ou un autre onglet (CAISSE2) : elle ne peut plus"
                + " être modifiée ici.", VenteSaisieService.messageTenueAilleurs("CAISSE2"));
        assertFalse(VenteSaisieService.messageTenueAilleurs(null).contains("("));
        assertFalse(VenteSaisieService.messageTenueAilleurs("").contains("("));
    }
}
