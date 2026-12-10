package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Trace du point 4 : champs techniques seulement, aucune valeur libre ne passe dans le journal. */
public class TraceSansTiersPayantTest {

    private static final LocalDateTime QUAND = LocalDateTime.of(2026, 12, 10, 9, 5, 7);

    @Test
    public void ligneComplete() {
        JSONObject t = new JSONObject().put("refDetruite", false).put("refId", "form-1234").put("refVisible", false)
                .put("visibleId", "form-1290").put("formulaires", 2).put("blocsRef", 0).put("blocsVisible", 1)
                .put("ecrans", 1).put("evenement", "retrait").put("effet", "mieux");
        assertEquals("Vente sans tiers payant trouve (message affiche) : heure 2026-12-10 09:05:07 ; reference"
                + " tpContainerForm : detruite false, id form-1234, visible false ; formulaire visible : id form-1290"
                + " ; formulaires TP 2 ; blocs TP : formulaire vise 0, formulaire visible 1 ; ecrans de vente 1"
                + " ; dernier evenement de la grille retrait ; VENTE_EFFET_CHARGEMENT mieux",
                TraceSansTiersPayant.ligne(t, QUAND));
    }

    @Test
    public void valeursLibresEtChampsInattendusRemplaces() {
        JSONObject t = new JSONObject().put("refId", "KOUASSI Jean <b>").put("visibleId", "MUGEF-CI ELECTRONIQUE")
                .put("blocsRef", "3").put("blocsVisible", -1).put("formulaires", 1.5).put("evenement", "MUGEF")
                .put("effet", "x\ny").put("client", "KOUASSI").put("matricule", "123456").put("refDetruite", "oui");
        String l = TraceSansTiersPayant.ligne(t, QUAND);
        assertFalse(l.contains("KOUASSI") || l.contains("MUGEF") || l.contains("123456") || l.contains("\n")
                || l.contains("<"), l);
        assertTrue(l.contains("detruite ?, id ?") && l.contains("vise ?, formulaire visible ?")
                && l.contains("formulaires TP ?"), l);
        assertEquals(TraceSansTiersPayant.ligne(new JSONObject(), QUAND).length(),
                TraceSansTiersPayant.ligne(null, QUAND).length());
    }

    @Test
    public void milleCasAuHasardJamaisDeTexteLibreNiDeSautDeLigne() {
        Random r = new Random(20261210L);
        String alphabet = "abcXYZ019 _-<>'\"\n\r;:/éÉ%";
        for (int i = 0; i < 5000; i++) {
            StringBuilder b = new StringBuilder("ZZ");
            for (int k = r.nextInt(70); k > 0; k--) {
                b.append(alphabet.charAt(r.nextInt(alphabet.length())));
            }
            String libre = b.toString();
            JSONObject t = new JSONObject().put("refId", libre).put("visibleId", libre).put("evenement", libre)
                    .put("effet", libre).put("blocsRef", r.nextInt(2000) - 500);
            String l = TraceSansTiersPayant.ligne(t, QUAND);
            boolean idValide = libre.matches("[A-Za-z0-9_-]{1,60}");
            assertEquals(idValide, l.contains(libre), "cas " + i);
            assertFalse(l.contains("\n") || l.contains("\r"), "cas " + i);
            int n = t.getInt("blocsRef");
            assertEquals(n >= 0 && n <= 999, l.contains("formulaire vise " + n + ","), "cas " + i);
        }
    }
}
