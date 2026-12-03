package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.Random;
import java.util.Set;

import org.junit.jupiter.api.Test;

/**
 * Plan du 08/11, point 14 : code PIN du badge. Regles verifiees :
 * <ul>
 * <li>les 10 000 codes : accepte si et seulement si 4 chiffres, pas quatre fois le meme, pas une suite (montante ou
 * descendante) ; tout le reste (3 ou 5 chiffres, lettres, espaces, vide, null) refuse ;</li>
 * <li>empreinte : jamais le code en clair, meme code + meme sel = meme empreinte, autre sel = autre empreinte ; le bon
 * code est accepte, les 9 999 autres refuses ;</li>
 * <li>decision : parametre absent ou a 0 = badge seul (comme avant) ; a 1 = code a definir, a taper, faux ou juste ;
 * session ouverte seulement si ACCEPTE.</li>
 * </ul>
 */
class BadgePinCoherenceTest {

    /** iterations reduites pour tirer des milliers de cas ; la regle ne depend pas du nombre d'iterations */
    private static final int IT = 50;

    static boolean facileAttendu(String p) {
        Set<Character> c = new HashSet<>();
        for (char x : p.toCharArray()) {
            c.add(x);
        }
        if (c.size() == 1) {
            return true;
        }
        return "0123456789".contains(p) || "9876543210".contains(p);
    }

    @Test
    void lesDixMilleCodes() {
        int acceptes = 0;
        for (int i = 0; i < 10000; i++) {
            String p = String.format("%04d", i);
            boolean attendu = !facileAttendu(p);
            assertEquals(attendu, BadgePin.refusFormat(p) == null, p);
            acceptes += attendu ? 1 : 0;
        }
        /* 10 identiques, 7 montantes, 7 descendantes */
        assertEquals(10000 - 10 - 7 - 7, acceptes);
    }

    @Test
    void formatsRefuses() {
        Random r = new Random(140811);
        for (String p : new String[] { null, "", " ", "123", "12345", "12a4", "١٢٣٤", " 1357", "13 57", "abcd" }) {
            assertNotNull(BadgePin.refusFormat(p), String.valueOf(p));
        }
        for (int i = 0; i < 5000; i++) {
            int n = 1 + r.nextInt(8);
            StringBuilder sb = new StringBuilder();
            for (int k = 0; k < n; k++) {
                sb.append((char) (r.nextBoolean() ? '0' + r.nextInt(10) : 'a' + r.nextInt(26)));
            }
            String p = sb.toString();
            boolean quatreChiffres = p.matches("[0-9]{4}");
            assertEquals(quatreChiffres && !facileAttendu(p), BadgePin.refusFormat(p) == null, p);
        }
    }

    @Test
    void empreintesSurDesMilliersDeCodes() {
        Random r = new Random(8112026);
        Set<String> sels = new HashSet<>();
        for (int i = 0; i < 2000; i++) {
            String p = String.format("%04d", r.nextInt(10000));
            String sel = BadgePin.nouveauSel();
            assertTrue(sels.add(sel), "sel jamais repete");
            String e = BadgePin.empreinte(p, sel, IT);
            assertFalse(e.contains(p) && e.length() < 8, "jamais le code en clair");
            assertEquals(64, e.length());
            assertEquals(e, BadgePin.empreinte(p, sel, IT), "meme code, meme sel : meme empreinte");
            assertNotEquals(e, BadgePin.empreinte(p, BadgePin.nouveauSel(), IT), "autre sel : autre empreinte");
            assertTrue(BadgePin.verifier(p, sel, e, IT));
            String autre = String.format("%04d", (Integer.parseInt(p) + 1 + r.nextInt(9999)) % 10000);
            assertFalse(BadgePin.verifier(autre, sel, e, IT), p + " / " + autre);
            assertFalse(BadgePin.verifier(p, BadgePin.nouveauSel(), e, IT));
            assertFalse(BadgePin.verifier(null, sel, e, IT));
            assertFalse(BadgePin.verifier(p, null, e, IT));
            assertFalse(BadgePin.verifier(p, sel, null, IT));
            assertFalse(BadgePin.verifier(p + "0", sel, e, IT));
        }
    }

    @Test
    void seulLeBonCodeOuvre() {
        String sel = BadgePin.nouveauSel(), bon = "2580";
        String e = BadgePin.empreinte(bon, sel, IT);
        int ouverts = 0;
        for (int i = 0; i < 10000; i++) {
            ouverts += BadgePin.verifier(String.format("%04d", i), sel, e, IT) ? 1 : 0;
        }
        assertEquals(1, ouverts);
        /* avec le vrai nombre d'iterations aussi */
        String vrai = BadgePin.empreinte(bon, sel);
        assertTrue(BadgePin.verifier(bon, sel, vrai));
        assertFalse(BadgePin.verifier("2581", sel, vrai));
    }

    @Test
    void decision() {
        Random r = new Random(14);
        for (int i = 0; i < 20000; i++) {
            boolean demande = r.nextBoolean(), defini = r.nextBoolean(), juste = r.nextBoolean();
            String tape = r.nextInt(4) == 0 ? (r.nextBoolean() ? null : "  ") : String.format("%04d", r.nextInt(10000));
            BadgePin.Etat e = BadgePin.etat(demande, defini, tape, juste);
            BadgePin.Etat attendu = !demande ? BadgePin.Etat.ACCEPTE
                    : !defini ? BadgePin.Etat.PIN_A_DEFINIR : tape == null || tape.trim().isEmpty()
                            ? BadgePin.Etat.PIN_REQUIS : juste ? BadgePin.Etat.ACCEPTE : BadgePin.Etat.PIN_FAUX;
            assertEquals(attendu, e);
            /* jamais ouvert avec le code demande et faux */
            if (demande && defini && tape != null && !tape.trim().isEmpty() && !juste) {
                assertNotEquals(BadgePin.Etat.ACCEPTE, e);
            }
        }
    }

    @Test
    void parametre() {
        assertFalse(BadgePin.demande(null), "absent : badge seul (comme avant)");
        assertFalse(BadgePin.demande("0"));
        assertFalse(BadgePin.demande(""));
        assertFalse(BadgePin.demande("oui"));
        assertTrue(BadgePin.demande("1"));
        assertTrue(BadgePin.demande(" 1 "));
        assertNull(BadgePin.refusFormat("2580"));
    }

    /**
     * Retour du 03/12 : le code PIN seul donne un accord ; il doit dire a qui il appartient. Sur 300 jeux tires au
     * hasard (2 a 12 comptes, codes parfois communs) : les titulaires d'un code sont exactement les comptes qui l'ont,
     * dans l'ordre des lignes ; un code mal forme ou absent n'a aucun titulaire ; un code pris par un autre compte est
     * detecte (regle d'unicite a l'enregistrement), le sien seul ne l'est pas.
     */
    @Test
    void titulaires() {
        Random r = new Random(20261203L);
        int uniques = 0, communs = 0, inconnus = 0;
        for (int jeu = 0; jeu < 300; jeu++) {
            int n = 2 + r.nextInt(11);
            java.util.List<String[]> lignes = new java.util.ArrayList<>();
            java.util.List<String> codes = new java.util.ArrayList<>();
            for (int k = 0; k < n; k++) {
                // un code sur quatre reprend celui d'un compte precedent (code commun d'avant la regle)
                String code = k > 0 && r.nextInt(4) == 0 ? codes.get(r.nextInt(k))
                        : String.format("%04d", r.nextInt(10_000));
                String sel = BadgePin.nouveauSel();
                codes.add(code);
                lignes.add(new String[] { "U" + k, sel, BadgePin.empreinte(code, sel, IT) });
            }
            String essai = r.nextInt(5) == 0 ? String.format("%04d", r.nextInt(10_000)) : codes.get(r.nextInt(n));
            java.util.List<String> attendu = new java.util.ArrayList<>();
            for (int k = 0; k < n; k++) {
                if (codes.get(k).equals(essai)) {
                    attendu.add("U" + k);
                }
            }
            java.util.List<String> vus = BadgePin.titulaires(essai, lignes, IT);
            assertEquals(attendu, vus, "jeu " + jeu);
            uniques += vus.size() == 1 ? 1 : 0;
            communs += vus.size() > 1 ? 1 : 0;
            inconnus += vus.isEmpty() ? 1 : 0;
            // unicite : le code d'un compte est-il pris par un AUTRE compte ?
            int moi = r.nextInt(n);
            java.util.List<String[]> autres = new java.util.ArrayList<>(lignes);
            autres.remove(moi);
            boolean prisAttendu = false;
            for (int k = 0; k < n; k++) {
                prisAttendu |= k != moi && codes.get(k).equals(codes.get(moi));
            }
            assertEquals(prisAttendu, !BadgePin.titulaires(codes.get(moi), autres, IT).isEmpty(), "unicite " + jeu);
            assertTrue(BadgePin.titulaires(null, lignes, IT).isEmpty());
            assertTrue(BadgePin.titulaires("", lignes, IT).isEmpty());
            assertTrue(BadgePin.titulaires(codes.get(0) + "0", lignes, IT).isEmpty());
            assertTrue(BadgePin.titulaires(codes.get(0).substring(1), lignes, IT).isEmpty());
        }
        assertTrue(uniques > 100 && communs > 20 && inconnus > 20, uniques + "/" + communs + "/" + inconnus);
    }
}
