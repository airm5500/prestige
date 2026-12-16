package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Date;
import java.util.Random;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.CommentairesInventaire;
import rest.service.inventaire.dto.DetailInventaireDTO;

/**
 * Demande 85 (Prestige Inventaire V3 5.3.0, 15/12) : commentaire de ligne dans les routes ws/inventaires/details*.
 * Regles verifiees sur des milliers de cas tires au hasard (graine fixe) :
 * <ul>
 * <li>ligne lue : commentaire = texte enregistre (normalise, 255 points de code au plus), "" sans commentaire, jamais
 * null, rendu sous la cle str_COMMENTAIRE (et sous elle seule) ; le masquage des quantites selon les droits ne le
 * touche jamais, les autres champs restent intacts ;</li>
 * <li>les sept requetes fetchDetails* lisent o.strCOMMENTAIRE dans leur constructeur JPQL (aucune requete de plus) et
 * ce constructeur existe ;</li>
 * <li>connexion : capacites.commentaireLigne = true, ajoute a l'objet capacites sans en retirer une cle (demande 82 :
 * cumulServeur).</li>
 * </ul>
 */
class Demande85CoherenceTest {

    private static final Random R = new Random(85_1512L);
    private static final String ALPHABET = "abcXYZ  éèàçœŒñ«»—✓😀🧪\n\t\r\u2028\u200D\uFE0F\u00A0\u0085\u00AD";

    private static String texteAuHasard() {
        switch (R.nextInt(8)) {
        case 0:
            return null;
        case 1:
            return "";
        case 2:
            return "   \n\t ";
        default:
            int n = R.nextInt(4) == 0 ? 240 + R.nextInt(80) : R.nextInt(40);
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < n; i++) {
                b.appendCodePoint(ALPHABET.codePointAt(
                        ALPHABET.offsetByCodePoints(0, R.nextInt(ALPHABET.codePointCount(0, ALPHABET.length())))));
            }
            return b.toString();
        }
    }

    @Test
    void commentaireDeLaLigneJamaisNulJamaisMasque() throws Exception {
        ObjectMapper jackson = new ObjectMapper();
        int commentees = 0, longues = 0;
        for (int i = 0; i < 20_000; i++) {
            String enregistre = CommentairesInventaire.normaliser(texteAuHasard());
            String attendu = enregistre == null ? "" : enregistre;
            commentees += attendu.isEmpty() ? 0 : 1;
            longues += attendu.codePointCount(0, attendu.length()) == 255 ? 1 : 0;
            long id = 1 + R.nextInt(5_000_000);
            int init = R.nextInt(5) == 0 ? 0 : R.nextInt(3000), saisie = R.nextInt(5) == 0 ? 0 : R.nextInt(3000);
            boolean compte = R.nextBoolean();
            Date maj = R.nextBoolean() ? null : new Date(1_790_000_000_000L + R.nextInt(1_000_000_000));
            DetailInventaireDTO l = new DetailInventaireDTO(id, "P" + i, "CIP" + i, R.nextInt(9000), R.nextInt(9000),
                    init, saisie, compte, maj, enregistre);
            assertNotNull(l.getCommentaire());
            assertEquals(attendu, l.getCommentaire());
            assertTrue(attendu.codePointCount(0, attendu.length()) <= CommentairesInventaire.LONGUEUR_MAX);
            boolean ms = R.nextBoolean(), mc = R.nextBoolean();
            l.masquer(ms, mc);
            assertEquals(attendu, l.getCommentaire(), "le masquage ne touche pas le commentaire");
            if (ms) {
                assertNull(l.getQuantiteInitiale());
            } else {
                assertEquals(Integer.valueOf(init), l.getQuantiteInitiale());
            }
            if (mc) {
                assertNull(l.getQuantiteSaisie());
            } else {
                assertEquals(Integer.valueOf(saisie), l.getQuantiteSaisie());
            }
            assertEquals(Long.valueOf(id), l.getId());
            assertEquals(maj, l.getdtUpdated());
            assertEquals(compte, l.isBoolInventaire());
            if (i % 10 == 0) {
                JsonNode j = jackson.readTree(jackson.writeValueAsString(l));
                assertTrue(j.has("str_COMMENTAIRE"), j.toString());
                assertFalse(j.has("commentaire"), "une seule cle : " + j);
                assertEquals(attendu, j.get("str_COMMENTAIRE").textValue());
            }
        }
        assertTrue(commentees > 5000 && longues > 100, commentees + " commentees, " + longues + " a 255");
    }

    @Test
    void anciensConstructeursSansCommentaire() {
        assertEquals("", new DetailInventaireDTO(1L, "P", "C", 1, 2, 3, 4, true).getCommentaire());
        assertEquals("", new DetailInventaireDTO(1L, "P", "C", 1, 2, 3, 4, new Date(), true).getCommentaire());
        assertEquals("", new DetailInventaireDTO(1L, "P", "C", 1, 2, 3, 4, true, new Date()).getCommentaire());
        assertEquals("", new DetailInventaireDTO(1L, "P", "C", 1, 2, 3, 4, true, null, null).getCommentaire());
    }

    @Test
    void septRequetesLisentLeCommentaireDansLeurConstructeur() throws Exception {
        String source = new String(
                Files.readAllBytes(Paths.get("src/main/java/rest/service/impl/InventaireServiceImpl.java")),
                StandardCharsets.UTF_8);
        Matcher m = Pattern.compile(
                "public List<DetailInventaireDTO> (fetchDetails\\w*)\\(.*?new rest\\.service\\.inventaire\\.dto\\.DetailInventaireDTO\\((.*?)\\) \"",
                Pattern.DOTALL).matcher(source);
        int n = 0;
        while (m.find()) {
            n++;
            String args = m.group(2).replaceAll("\"\\s*\\+\\s*\"", "").replaceAll("[\"\\s+]", "");
            assertEquals("o.lgINVENTAIREFAMILLEID,o.lgFAMILLEID.strNAME,o.lgFAMILLEID.intCIP,o.lgFAMILLEID.intPAF,"
                    + "o.lgFAMILLEID.intPRICE,o.intNUMBERINIT,o.intNUMBER,o.boolINVENTAIRE,o.dtUPDATED,o.strCOMMENTAIRE",
                    args, m.group(1));
        }
        assertEquals(7, n, "sept requetes fetchDetails*");
        assertNotNull(DetailInventaireDTO.class.getConstructor(Long.class, String.class, String.class, int.class,
                int.class, int.class, int.class, boolean.class, Date.class, String.class));
    }

    /**
     * Demande 85 : colonne et connexions en utf8 sur 3 octets. Un commentaire enregistre ne contient jamais de
     * caractere hors du plan de base ni de demi-paire ; le reste du texte est garde dans l'ordre ; un texte fait
     * d'emojis seuls est refuse (le commentaire existant reste), un texte vide retire le commentaire.
     */
    @Test
    void emojisRetiresDuCommentaire() {
        assertEquals("Périmé — lot n°3 ✓ « à revoir »",
                CommentairesInventaire.normaliser("Périmé 😀 — lot n°3 ✓ « à revoir » 🧪"));
        assertEquals("a b", CommentairesInventaire.normaliser("a😀b"));
        assertNull(CommentairesInventaire.normaliser("😀 🧪"));
        assertTrue(CommentairesInventaire.seulementCaracteresRetires("😀 🧪"));
        assertTrue(CommentairesInventaire.seulementCaracteresRetires("\uD83D"));
        assertFalse(CommentairesInventaire.seulementCaracteresRetires(""));
        assertFalse(CommentairesInventaire.seulementCaracteresRetires("  \n\t "));
        assertFalse(CommentairesInventaire.seulementCaracteresRetires(null));
        assertFalse(CommentairesInventaire.seulementCaracteresRetires("ok 😀"));
        /* seconde contre-verification Codex : emojis composes, liants invisibles (U+200D, U+FE0F, U+20E3) retires */
        assertNull(CommentairesInventaire.normaliser("👨\u200D👩\u200D👧\u200D👦"));
        assertTrue(CommentairesInventaire.seulementCaracteresRetires("👨\u200D👩\u200D👧\u200D👦"));
        assertNull(CommentairesInventaire.normaliser("🏳\uFE0F\u200D🌈"));
        assertTrue(CommentairesInventaire.seulementCaracteresRetires("🏳\uFE0F\u200D🌈"));
        assertEquals("\u2764", CommentairesInventaire.normaliser("\u2764\uFE0F"));
        assertEquals("1 ok", CommentairesInventaire.normaliser("1\uFE0F\u20E3 ok"));
        assertEquals("ab", CommentairesInventaire.normaliser("a\u200Bb\uFEFF"));
        assertTrue(CommentairesInventaire.seulementCaracteresRetires("\uDE00"));
        assertEquals("é ".repeat(126) + "éz", CommentairesInventaire.normaliser("😀é".repeat(127) + "z"));
        int refuses = 0, retires = 0;
        for (int i = 0; i < 20_000; i++) {
            String brut = texteAuHasard();
            if (brut != null && R.nextInt(10) == 0) {
                brut = brut + "\uD83D"; // demi-paire isolee
            }
            String c = CommentairesInventaire.normaliser(brut);
            boolean refuse = CommentairesInventaire.seulementCaracteresRetires(brut);
            /* egal a une reference independante (parcours des points de code), y compris null */
            assertEquals(reference(brut), c, brut);
            if (c == null) {
                refuses += refuse ? 1 : 0;
                assertEquals(brut != null && !brut.replaceAll("[\\p{Cntrl}\\u2028\\u2029\\s]", "").isEmpty(), refuse);
                continue;
            }
            assertFalse(refuse);
            assertTrue(c.codePoints().allMatch(cp -> cp <= 0xFFFF && !Character.isSurrogate((char) cp)), c);
            assertTrue(c.length() <= CommentairesInventaire.LONGUEUR_MAX, c);
            assertEquals(c, CommentairesInventaire.normaliser(c), "stable");
            if (brut.length() != brut.replaceAll("[^\\u0000-\\uFFFF]|\\p{Cs}", "").length()) {
                retires++;
            }
        }
        assertTrue(refuses > 10 && retires > 1000, refuses + " refus, " + retires + " textes avec emojis");
    }

    /**
     * Reference independante de la normalisation (seconde contre-verification Codex) : liants invisibles retires ; hors
     * du plan de base, demi-paires, controles C0 et DEL, U+2028/2029 et espaces ASCII = separateur ; separateurs
     * reduits, bords coupes, 255 points de code au plus.
     */
    private static String reference(String brut) {
        if (brut == null) {
            return null;
        }
        StringBuilder b = new StringBuilder();
        brut.codePoints().forEach(cp -> {
            if (Character.getType(cp) == Character.FORMAT || (cp >= 0xFE00 && cp <= 0xFE0F) || cp == 0x20E3) {
                return;
            }
            boolean separateur = cp > 0xFFFF || (cp >= 0xD800 && cp <= 0xDFFF) || cp <= 0x20 || cp == 0x7F
                    || cp == 0x2028 || cp == 0x2029;
            if (!separateur) {
                b.appendCodePoint(cp);
            } else if (b.length() > 0 && b.charAt(b.length() - 1) != ' ') {
                b.append(' ');
            }
        });
        String t = b.toString().trim();
        if (t.isEmpty()) {
            return null;
        }
        if (t.codePointCount(0, t.length()) > CommentairesInventaire.LONGUEUR_MAX) {
            t = t.substring(0, t.offsetByCodePoints(0, CommentairesInventaire.LONGUEUR_MAX)).trim();
        }
        return t;
    }

    @Test
    void capaciteDeLaConnexion() {
        assertEquals("{\"commentaireLigne\":true}",
                AccountResource.capaciteCommentaireLigne(new JSONObject()).getJSONObject("capacites").toString());
        for (int i = 0; i < 5_000; i++) {
            JSONObject json = new JSONObject().put("success", true).put("role", "r" + i);
            JSONObject avant = null;
            if (R.nextBoolean()) {
                avant = new JSONObject().put("cumulServeur", R.nextBoolean());
                if (R.nextBoolean()) {
                    avant.put("autre" + R.nextInt(5), R.nextInt(9));
                }
                json.put("capacites", new JSONObject(avant.toString()));
            }
            JSONObject c = AccountResource.capaciteCommentaireLigne(json).getJSONObject("capacites");
            assertTrue(c.getBoolean("commentaireLigne"));
            assertEquals((avant == null ? 0 : avant.length()) + 1, c.length(), c.toString());
            if (avant != null) {
                for (String k : avant.keySet()) {
                    assertEquals(avant.get(k), c.get(k), k);
                }
            }
            assertEquals(true, json.getBoolean("success"));
            assertEquals("r" + i, json.getString("role"));
        }
    }
}
