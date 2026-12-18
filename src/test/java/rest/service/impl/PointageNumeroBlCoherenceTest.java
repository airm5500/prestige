package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 17/12, point 8 : recherche du pointage BL par n° de BL, en « contient ». Regle verifiee sur des milliers de
 * cas tires au hasard (graine fixe), avec les caracteres speciaux de LIKE (% _ \) : le motif envoye a MariaDB (LIKE ...
 * ESCAPE '\') trouve un n° si et seulement si ce n° contient le texte saisi (espaces de bord retires) ; une saisie vide
 * ne filtre rien.
 */
class PointageNumeroBlCoherenceTest {

    private static final long GRAINE = 20261217L;
    private static final int CAS = 20000;
    private static final String ALPHABET = "0123456789ABCDEF-/ %_\\abc";

    /** Semantique de LIKE avec ESCAPE '\' (insensible a la casse, comme la collation des n° de BL). */
    static boolean like(String valeur, String motif) {
        return like(valeur.toLowerCase(), 0, motif.toLowerCase(), 0);
    }

    private static boolean like(String v, int i, String m, int j) {
        if (j == m.length()) {
            return i == v.length();
        }
        char c = m.charAt(j);
        if (c == '\\' && j + 1 < m.length()) {
            return i < v.length() && v.charAt(i) == m.charAt(j + 1) && like(v, i + 1, m, j + 2);
        }
        if (c == '%') {
            for (int k = i; k <= v.length(); k++) {
                if (like(v, k, m, j + 1)) {
                    return true;
                }
            }
            return false;
        }
        if (c == '_') {
            return i < v.length() && like(v, i + 1, m, j + 1);
        }
        return i < v.length() && v.charAt(i) == c && like(v, i + 1, m, j + 1);
    }

    private static String tirer(Random r, int max) {
        StringBuilder s = new StringBuilder();
        int n = r.nextInt(max + 1);
        for (int i = 0; i < n; i++) {
            s.append(ALPHABET.charAt(r.nextInt(ALPHABET.length())));
        }
        return s.toString();
    }

    @Test
    void motifTrouveExactementLesNumerosQuiContiennentLaSaisie() {
        Random r = new Random(GRAINE);
        int trouves = 0;
        for (int i = 0; i < CAS; i++) {
            String numero = tirer(r, 14);
            String saisie;
            if (r.nextBoolean() && numero.length() > 1) {
                // morceau du numero : doit etre trouve (sauf espaces de bord retires qui changeraient le morceau)
                int a = r.nextInt(numero.length()), b = a + 1 + r.nextInt(numero.length() - a);
                saisie = numero.substring(a, b);
            } else {
                saisie = tirer(r, 5);
            }
            String motif = PointageBLService.motifNumero(saisie);
            String cherche = saisie.trim();
            if (cherche.isEmpty()) {
                assertNull(motif, "saisie vide : aucun filtre « " + saisie + " »");
                continue;
            }
            boolean attendu = numero.toLowerCase().contains(cherche.toLowerCase());
            assertEquals(attendu, like(numero, motif), "numero « " + numero + " », saisie « " + saisie + " »");
            if (attendu) {
                trouves++;
            }
        }
        // jeu varie : des cas trouves et des cas non trouves
        assertEquals(true, trouves > CAS / 10 && trouves < CAS - CAS / 10, "repartition " + trouves);
    }

    @Test
    void caracteresSpeciauxPrisALaLettre() {
        assertEquals("%12\\%3%", PointageBLService.motifNumero(" 12%3 "));
        assertEquals(false, like("1293", PointageBLService.motifNumero("12%3")));
        assertEquals(true, like("A12%3B", PointageBLService.motifNumero("12%3")));
        assertEquals(false, like("1X3", PointageBLService.motifNumero("1_3")));
        assertEquals(true, like("1_3", PointageBLService.motifNumero("1_3")));
        assertEquals(true, like("AB\\CD", PointageBLService.motifNumero("B\\C")));
        assertNull(PointageBLService.motifNumero(null));
        assertNull(PointageBLService.motifNumero("   "));
    }
}
