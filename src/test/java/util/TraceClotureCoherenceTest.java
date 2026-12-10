package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * Trace des doubles demandes de cloture (support du 09/12, moaye) : regles de la conclusion, memoire bornee, texte venu
 * du poste nettoye. Milliers de cas tires avec une graine fixe.
 */
class TraceClotureCoherenceTest {

    private static final long GRAINE = 912L;

    @AfterEach
    void vider() {
        TraceCloture.vider();
    }

    private static String essai(Random r) {
        return Long.toString(r.nextLong() & Long.MAX_VALUE, 36);
    }

    @Test
    void conclusionSelonLesDeuxEnvois() {
        Random r = new Random(GRAINE);
        int renvois = 0, doublesEcran = 0, inconnus = 0, sansTrace = 0;
        for (int i = 0; i < 5000; i++) {
            String venteId = "V" + i;
            long t0 = 1_800_000_000_000L + r.nextInt(1_000_000);
            String e1 = essai(r);
            TraceCloture.Envoi premier = new TraceCloture.Envoi(e1, 1, "keydown:Enter ; doCloture", t0);
            int cas = r.nextInt(4);
            boolean connu = cas != 2;
            if (connu) {
                TraceCloture.noter(venteId, premier);
            }
            TraceCloture.Envoi second;
            if (cas == 0) {
                second = new TraceCloture.Envoi(e1, 1, "keydown:Enter ; doCloture", t0 + r.nextInt(2000));
            } else if (cas == 3) {
                second = new TraceCloture.Envoi(r.nextBoolean() ? null : "", null, null, t0 + r.nextInt(2000));
            } else {
                second = new TraceCloture.Envoi(essai(r) + "x", 2, "click ; doCloture < onTicket",
                        t0 + r.nextInt(2000));
            }
            TraceCloture.Envoi lu = TraceCloture.dernier(venteId);
            String conclusion = TraceCloture.conclure(lu, second);
            String ligne = TraceCloture.decrire(lu, second);
            assertTrue(ligne.startsWith(conclusion), ligne);
            if (cas == 3) {
                assertTrue(conclusion.startsWith("seconde demande sans trace"), conclusion);
                sansTrace++;
            } else if (!connu) {
                assertNull(lu);
                assertTrue(conclusion.startsWith("premier envoi inconnu"), conclusion);
                assertTrue(ligne.contains("premier envoi inconnu ;") || ligne.contains("premier envoi inconnu"), ligne);
                inconnus++;
            } else if (cas == 0) {
                assertTrue(conclusion.startsWith("meme envoi recu deux fois"), conclusion);
                /* un seul identifiant, cite pour chacun des deux envois */
                assertEquals(2, ligne.split(e1, -1).length - 1, ligne);
                assertTrue(ligne.contains("(" + (second.getRecuMs() - t0) + " ms apres)"), ligne);
                renvois++;
            } else {
                assertTrue(conclusion.startsWith("l'ecran a envoye deux fois"), conclusion);
                assertTrue(conclusion.contains("click ; doCloture < onTicket"), conclusion);
                assertTrue(ligne.contains(e1) && ligne.contains(second.getEssai()), ligne);
                assertTrue(ligne.contains("#1") && ligne.contains("#2"), ligne);
                doublesEcran++;
            }
        }
        assertTrue(renvois > 1000 && doublesEcran > 1000 && inconnus > 1000 && sansTrace > 1000,
                renvois + "/" + doublesEcran + "/" + inconnus + "/" + sansTrace);
    }

    @Test
    void leDernierEnvoiAccepteFaitReference() {
        Random r = new Random(GRAINE + 1);
        for (int i = 0; i < 2000; i++) {
            String venteId = "R" + r.nextInt(50);
            TraceCloture.Envoi e = new TraceCloture.Envoi(essai(r), 1 + r.nextInt(3), "click", i);
            TraceCloture.noter(venteId, e);
            assertSame(e, TraceCloture.dernier(venteId));
        }
        TraceCloture.noter(null, new TraceCloture.Envoi("a", 1, "b", 0));
        TraceCloture.noter("X", null);
        assertNull(TraceCloture.dernier(null));
        assertNull(TraceCloture.dernier("X"));
    }

    @Test
    void memoireBorneeAuxDernieresVentes() {
        int total = TraceCloture.CAPACITE + 1500;
        List<String> ventes = new ArrayList<>();
        for (int i = 0; i < total; i++) {
            String v = "M" + i;
            ventes.add(v);
            TraceCloture.noter(v, new TraceCloture.Envoi("e" + i, 1, "keydown", i));
        }
        int connues = 0;
        for (int i = 0; i < total; i++) {
            TraceCloture.Envoi e = TraceCloture.dernier(ventes.get(i));
            if (i < total - TraceCloture.CAPACITE) {
                assertNull(e, ventes.get(i));
            } else {
                assertEquals("e" + i, e.getEssai());
                connues++;
            }
        }
        assertEquals(TraceCloture.CAPACITE, connues);
    }

    @Test
    void texteDuPosteSurUneLigneEtBorne() {
        Random r = new Random(GRAINE + 2);
        for (int i = 0; i < 3000; i++) {
            StringBuilder sb = new StringBuilder();
            int n = r.nextInt(800);
            for (int k = 0; k < n; k++) {
                int c = r.nextInt(10) == 0 ? r.nextInt(32) : 32 + r.nextInt(95);
                sb.append((char) c);
            }
            TraceCloture.Envoi e = new TraceCloture.Envoi(sb.toString(), 1, sb.toString(), 0);
            for (String t : new String[] { e.getEssai(), e.getDeclencheur(), TraceCloture.decrire(null, e) }) {
                assertTrue(t.chars().noneMatch(Character::isISOControl), t);
            }
            assertTrue(e.getEssai().length() <= 300 && e.getDeclencheur().length() <= 300);
        }
        assertEquals("", new TraceCloture.Envoi(null, null, null, 0).getEssai());
    }

    /*
     * retour de Codex (point 11) : un premier envoi venu d'un ecran sans trace n'est pas « l'ecran a envoye deux fois »
     */
    @Test
    void premierEnvoiSansTraceNommeTelQuel() {
        Random r = new Random(GRAINE + 3);
        for (int i = 0; i < 2000; i++) {
            TraceCloture.Envoi premier = new TraceCloture.Envoi(r.nextBoolean() ? null : "", null, null, i);
            TraceCloture.Envoi second = new TraceCloture.Envoi(essai(r), 1 + r.nextInt(3), "keydown:Enter", i + 5);
            String conclusion = TraceCloture.conclure(premier, second);
            assertTrue(conclusion.startsWith("premier envoi sans trace"), conclusion);
            assertEquals("premier envoi sans trace", TraceCloture.categorie(premier, second));
        }
    }

    /* retour de Codex (point 11) : la categorie entre dans le message du support, un evenement par origine */
    @Test
    void categorieSelonLesDeuxEnvois() {
        Random r = new Random(GRAINE + 4);
        for (int i = 0; i < 3000; i++) {
            String e1 = essai(r);
            TraceCloture.Envoi premier = new TraceCloture.Envoi(e1, 1, "keydown", i);
            assertEquals("renvoi du navigateur",
                    TraceCloture.categorie(premier, new TraceCloture.Envoi(e1, 1, "keydown", i + 1)));
            assertEquals("second envoi de l'ecran",
                    TraceCloture.categorie(premier, new TraceCloture.Envoi(e1 + "b", 2, "click", i + 1)));
            assertEquals("premier envoi inconnu",
                    TraceCloture.categorie(null, new TraceCloture.Envoi(e1, 1, "click", i)));
            assertEquals("sans trace", TraceCloture.categorie(premier, new TraceCloture.Envoi(null, null, null, i)));
        }
    }
}
