package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Demande mobile 89 : regles de l'explication d'un ecart, sur 40 000 corps tires au hasard (graine fixe). Un corps est
 * soit refuse (rien a ecrire), soit accepte avec un motif de la liste, un produit confondu seulement pour CONFUSION et
 * un commentaire sur une ligne, de 200 caracteres au plus, jamais tronque.
 */
class ExplicationEcartCoherenceTest {

    private static final String[] MORCEAUX = { "a", "é", "œ", " ", "  ", "\n", "\r\n", "\t", "’", "Œ", "7", "<b>",
            "\u2028", "😀", "👨‍👩‍👧", "\u200d", "ç" };

    private static JSONObject corps(String motif, Object confondu, Object commentaire) {
        return new JSONObject().put("motif", motif).putOpt("detailConfonduId", confondu).putOpt("commentaire",
                commentaire);
    }

    @Test
    void corpsAuHasard() {
        Random r = new Random(8922L);
        List<String> motifs = new ArrayList<>(ExplicationEcart.motifs().keySet());
        motifs.add("confusion");
        motifs.add("INCONNU");
        motifs.add("");
        int acceptes = 0;
        int refuses = 0;
        int longs = 0;
        for (int i = 0; i < 40_000; i++) {
            StringBuilder s = new StringBuilder();
            int n = r.nextInt(4) == 0 ? 190 + r.nextInt(40) : r.nextInt(30);
            for (int k = 0; k < n; k++) {
                s.append(r.nextInt(5) == 0 ? MORCEAUX[r.nextInt(MORCEAUX.length)] : "x");
            }
            String motif = motifs.get(r.nextInt(motifs.size()));
            String confondu = r.nextInt(3) == 0 ? null : r.nextInt(5) == 0 ? "D1" : "D2";
            ExplicationEcart x = ExplicationEcart.lire(corps(motif, confondu, s.toString()), "D1");
            String net = CommentairesInventaire.nettoyer(s.toString());
            boolean tropLong = net != null && net.codePointCount(0, net.length()) > 200;
            boolean refuse = !ExplicationEcart.motifs().containsKey(motif)
                    || "CONFUSION".equals(motif) && "D1".equals(confondu) || tropLong
                    || CommentairesInventaire.seulementCaracteresRetires(s.toString());
            assertEquals(refuse, x.refus != null, i + " " + motif + " " + confondu);
            if (refuse) {
                refuses++;
                longs += tropLong ? 1 : 0;
                assertNotNull(x.codeRefus);
                assertNull(x.motif);
                assertNull(x.commentaire);
                continue;
            }
            acceptes++;
            assertEquals(motif, x.motif);
            assertEquals("CONFUSION".equals(motif) ? confondu : null, x.detailConfondu);
            assertEquals(net, x.commentaire, "jamais tronque");
            if (x.commentaire != null) {
                assertTrue(x.commentaire.length() <= 200);
                assertFalse(x.commentaire.isBlank());
                assertTrue(x.commentaire.chars()
                        .noneMatch(c -> Character.isISOControl(c) || c == 0x2028 || Character.isSurrogate((char) c)));
            }
        }
        assertTrue(acceptes > 5_000 && refuses > 5_000 && longs > 500, acceptes + " " + refuses + " " + longs);
    }

    @Test
    void bornesDuCommentaire() {
        assertNull(ExplicationEcart.lire(corps("AUTRE", null, "é".repeat(200)), "D1").refus);
        ExplicationEcart x = ExplicationEcart.lire(corps("AUTRE", null, "é".repeat(201)), "D1");
        assertEquals("COMMENTAIRE", x.codeRefus);
        assertFalse(x.refus.contains("éé"), "le texte n'est pas repris dans le message");
        for (Object vide : new Object[] { null, JSONObject.NULL, "", "  \n " }) {
            x = ExplicationEcart.lire(corps("AUTRE", null, vide), "D1");
            assertNull(x.refus);
            assertNull(x.commentaire);
        }
        assertEquals("deux lignes", ExplicationEcart.lire(corps("AUTRE", null, " deux\r\nlignes "), "D1").commentaire);
        assertEquals("COMMENTAIRE", ExplicationEcart.lire(corps("AUTRE", null, 12), "D1").codeRefus);
        assertEquals("LIGNE_CONFONDUE", ExplicationEcart.lire(corps("CONFUSION", 12, ""), "D1").codeRefus);
        assertEquals("MOTIF", ExplicationEcart.lire(new JSONObject(), "D1").codeRefus);
    }

    /** Le commentaire d'inventaire (demande 85) garde sa regle : 255 caracteres, tronque au-dela. */
    @Test
    void commentaireInventaireInchange() {
        assertEquals(255, CommentairesInventaire.normaliser("a".repeat(300)).length());
        assertEquals("a".repeat(254), CommentairesInventaire.normaliser("a".repeat(254) + " bcd"));
    }
}
