package rest.service.impl.messages;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * 15/12 : regles des messages entre collegues et des toasts, sur des milliers de cas tires au hasard (graine fixe).
 * <ul>
 * <li>duree des toasts : entier de 0 a 600 lu tel quel, tout le reste (absent, vide, texte, negatif, decimal, hors
 * bornes) vaut 45 ; l'ecran refuse exactement ce que la lecture remplacerait par 45 (sauf 45 lui-meme) ; 0 et 1
 * acceptes ;</li>
 * <li>destinataires d'un envoi : sous-ensemble des membres, actifs seulement, jamais l'expediteur, sans doublon, dans
 * l'ordre des membres ; nombre = membres actifs distincts hors expediteur ;</li>
 * <li>visibilite : ses propres echanges toujours ; ceux d'un autre seulement pour qui voit tout ;</li>
 * <li>texte : vide refuse, 1 a 1000 caracteres acceptes, au-dela refuse ; espaces de bord retires ; extrait du toast au
 * plus 200 caracteres, prefixe du texte ;</li>
 * <li>clef de destinataire : « u:id » ou « g:id » relue a l'identique, toute autre forme refusee.</li>
 * </ul>
 */
class MessagesInternesCoherenceTest {

    private static final int CAS = 20000;

    @Test
    void dureeLueEtRefusSontCoherents() {
        Random r = new Random(1512L);
        assertEquals(45, MessagesInternes.duree(null));
        assertEquals(45, MessagesInternes.duree(""));
        assertEquals(0, MessagesInternes.duree("0"));
        assertEquals(1, MessagesInternes.duree("1"));
        assertEquals(45, MessagesInternes.duree("45"));
        assertEquals(600, MessagesInternes.duree("600"));
        assertEquals(45, MessagesInternes.duree("601"));
        assertEquals(45, MessagesInternes.duree("-1"));
        assertEquals(45, MessagesInternes.duree("abc"));
        assertEquals(45, MessagesInternes.duree("1.5"));
        assertEquals(30, MessagesInternes.duree(" 30 "));
        assertNull(MessagesInternes.refusDuree("0"));
        assertNull(MessagesInternes.refusDuree("1"));
        assertNull(MessagesInternes.refusDuree("600"));
        assertNotNull(MessagesInternes.refusDuree("601"));
        assertNotNull(MessagesInternes.refusDuree("-5"));
        assertNotNull(MessagesInternes.refusDuree(""));
        assertNotNull(MessagesInternes.refusDuree(null));
        assertNotNull(MessagesInternes.refusDuree("quarante"));
        String[] bruits = { "", " ", "-", "+", "abc", "1e2", "0x10", "12,5", "4.0", "\t7", "99999", "٣" };
        for (int i = 0; i < CAS; i++) {
            String brut;
            int choix = r.nextInt(4);
            if (choix == 0) {
                brut = String.valueOf(r.nextInt(2000) - 500);
            } else if (choix == 1) {
                brut = bruits[r.nextInt(bruits.length)];
            } else if (choix == 2) {
                brut = String.valueOf(r.nextInt(601));
            } else {
                brut = (r.nextBoolean() ? " " : "") + r.nextInt(700) + (r.nextBoolean() ? " " : "");
            }
            int d = MessagesInternes.duree(brut);
            assertTrue(d >= MessagesInternes.DUREE_MIN && d <= MessagesInternes.DUREE_MAX, brut);
            boolean refuse = MessagesInternes.refusDuree(brut) != null;
            Integer n = null;
            try {
                n = Integer.valueOf(brut.trim());
            } catch (NumberFormatException e) {
                n = null;
            }
            boolean valide = n != null && n >= 0 && n <= 600 && brut.trim().matches("\\d+");
            assertEquals(!valide, refuse, "refus de « " + brut + " »");
            assertEquals(valide ? n : 45, d, "duree de « " + brut + " »");
        }
    }

    @Test
    void destinatairesDUnEnvoi() {
        Random r = new Random(15121L);
        for (int i = 0; i < CAS; i++) {
            int taille = r.nextInt(12);
            List<String> membres = new ArrayList<>();
            for (int k = 0; k < taille; k++) {
                membres.add(r.nextInt(10) == 0 ? null : "U" + r.nextInt(15));
            }
            Set<String> actifs = new HashSet<>();
            for (int k = 0; k < 15; k++) {
                if (r.nextInt(4) > 0) {
                    actifs.add("U" + k);
                }
            }
            String exp = r.nextInt(5) == 0 ? null : "U" + r.nextInt(15);
            List<String> d = MessagesInternes.destinataires(membres, exp, actifs);
            Set<String> attendus = new LinkedHashSet<>();
            for (String m : membres) {
                if (m != null && !m.equals(exp) && actifs.contains(m)) {
                    attendus.add(m);
                }
            }
            assertEquals(new ArrayList<>(attendus), d);
            assertEquals(new HashSet<>(d).size(), d.size(), "doublon");
            assertFalse(exp != null && d.contains(exp), "expediteur destinataire");
            for (String x : d) {
                assertTrue(actifs.contains(x) && membres.contains(x));
            }
        }
        assertTrue(MessagesInternes.destinataires(null, "U1", new HashSet<>()).isEmpty());
        assertTrue(MessagesInternes.destinataires(List.of("U1"), "U1", Set.of("U1")).isEmpty());
        assertEquals(List.of("U2"),
                MessagesInternes.destinataires(List.of("U2", "U2", "U1"), "U1", Set.of("U1", "U2")));
    }

    @Test
    void visibiliteDesEchanges() {
        Random r = new Random(15122L);
        for (int i = 0; i < CAS; i++) {
            String moi = r.nextInt(20) == 0 ? null : "U" + r.nextInt(6);
            String de = r.nextInt(4) == 0 ? (r.nextBoolean() ? null : "") : "U" + r.nextInt(6);
            boolean tout = r.nextBoolean();
            boolean attendu = moi != null && (de == null || de.isEmpty() || de.equals(moi) || tout);
            assertEquals(attendu, MessagesInternes.peutVoir(moi, de, tout), moi + "/" + de + "/" + tout);
        }
        assertTrue(MessagesInternes.peutVoir("A", "A", false));
        assertFalse(MessagesInternes.peutVoir("A", "B", false));
        assertTrue(MessagesInternes.peutVoir("A", "B", true));
    }

    @Test
    void texteEtExtrait() {
        Random r = new Random(15123L);
        assertNotNull(MessagesInternes.refusTexte(null));
        assertNotNull(MessagesInternes.refusTexte("   \n "));
        assertNull(MessagesInternes.refusTexte("a"));
        String alphabet = "abcdeéèàçù ÉÀ\n.,;!?0123456789😀";
        for (int i = 0; i < 3000; i++) {
            int n = r.nextInt(1100);
            StringBuilder sb = new StringBuilder();
            for (int k = 0; k < n; k++) {
                sb.appendCodePoint(alphabet.codePointAt(
                        alphabet.offsetByCodePoints(0, r.nextInt(alphabet.codePointCount(0, alphabet.length())))));
            }
            String brut = (r.nextBoolean() ? "  " : "") + sb + (r.nextBoolean() ? " \n" : "");
            String t = MessagesInternes.texte(brut);
            String refus = MessagesInternes.refusTexte(brut);
            if (t == null) {
                assertNotNull(refus);
                continue;
            }
            assertEquals(t, t.trim());
            int cp = t.codePointCount(0, t.length());
            assertEquals(cp > 1000, refus != null, "longueur " + cp);
            String e = MessagesInternes.extrait(t);
            int ce = e.codePointCount(0, e.length());
            assertTrue(ce <= MessagesInternes.EXTRAIT_TOAST, "extrait " + ce);
            if (cp <= MessagesInternes.EXTRAIT_TOAST) {
                assertEquals(t, e);
            } else {
                assertTrue(e.endsWith("…") && t.startsWith(e.substring(0, e.length() - 1)));
            }
        }
    }

    @Test
    void clefDeDestinataire() {
        Random r = new Random(15124L);
        for (int i = 0; i < CAS; i++) {
            char t = "ugxU:".charAt(r.nextInt(5));
            String id = r.nextInt(10) == 0 ? "" : "ID" + r.nextInt(100000);
            String brut = r.nextInt(8) == 0 ? id : t + ":" + id;
            String[] c = MessagesInternes.clef(brut);
            boolean valide = brut.length() > 2 && brut.charAt(1) == ':' && (t == 'u' || t == 'g') && !id.isEmpty();
            assertEquals(valide, c != null, brut);
            if (c != null) {
                assertEquals(String.valueOf(t), c[0]);
                assertEquals(id, c[1]);
            }
        }
        assertNull(MessagesInternes.clef(null));
        assertNull(MessagesInternes.clef("u:"));
        assertNull(MessagesInternes.clef("u:" + "x".repeat(41)));
    }

    @Test
    void nomDeGroupe() {
        assertNotNull(MessagesInternes.refusNomGroupe("   "));
        assertNull(MessagesInternes.refusNomGroupe("Caisse"));
        assertEquals("Caisse du soir", MessagesInternes.nomGroupe("  Caisse   du\tsoir "));
        assertNotNull(MessagesInternes.refusNomGroupe("x".repeat(81)));
        assertNull(MessagesInternes.refusNomGroupe("x".repeat(80)));
    }

    /** La duree des toasts est un nombre : l'ecran des parametrages ne la montre jamais en interrupteur (0 ou 1). */
    @Test
    void dureeToastJamaisInterrupteur() {
        assertTrue(util.ParametresNumeriques.estNumerique(MessagesInternes.CLE_DUREE));
    }

    /** Demande mobile 87 : 80 premiers points de code, « … » seulement si coupe, jamais un emoji coupe en deux. */
    @Test
    void extraitDesConversations() {
        assertEquals("", MessagesInternes.extraitConversation(null));
        String[] signes = { "a", "é", "œ", "💊", "👩", "\n", " ", "<", "'" };
        Random r = new Random(87L);
        for (int i = 0; i < CAS; i++) {
            int n = i < 200 ? i : r.nextInt(1001);
            StringBuilder b = new StringBuilder();
            for (int k = 0; k < n; k++) {
                b.append(signes[r.nextInt(signes.length)]);
            }
            String t = b.toString();
            String e = MessagesInternes.extraitConversation(t);
            assertEquals(Math.min(n, 81), e.codePointCount(0, e.length()));
            assertEquals(n > 80, e.length() != t.length() || !e.equals(t));
            assertTrue(t.startsWith(n > 80 ? e.substring(0, e.length() - 1) : e));
            /* seuls 81 caracteres sont lus en base : meme extrait que sur le texte entier */
            assertEquals(e,
                    MessagesInternes.extraitConversation(n > 81 ? t.substring(0, t.offsetByCodePoints(0, 81)) : t));
            assertFalse(e.codePoints().anyMatch(c -> c >= 0xD800 && c <= 0xDFFF), "emoji coupe");
        }
    }
}
