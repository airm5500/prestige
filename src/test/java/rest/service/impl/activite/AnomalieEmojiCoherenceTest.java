package rest.service.impl.activite;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.dto.AnomalieDTO;
import util.Constant;

/**
 * Journal support du 28/11, capitale (J28-5) : 8 anomalies d'employes perdues. Le fil gardait le libelle du bouton «
 * Creer bon de livraison » des commandes, precede d'un emoji de colis (4 octets en UTF-8). Les connexions de Prestige a
 * MariaDB parlent en utf8 sur 3 octets (jeu par defaut du serveur, reglage de la reserve de chaque poste) : MariaDB
 * refusait la ligne entiere, « Incorrect string value: '\xF0\x9F\x93\xA6 C...' ».
 * <p>
 * Le nettoyage retire les caracteres hors du plan de base (emojis et autres caracteres de 4 octets). Regles verifiees
 * sur 20 000 anomalies tirees au hasard (graine fixe) : aucun caractere de 4 octets dans le code, le message, l'ecran
 * et chaque ligne du fil ; le reste du texte est garde tel quel (accents, symboles de 3 octets comme la fleche) ;
 * bornes respectees (300, 80, 120, 200 caracteres ; fil limite) ; une ligne reduite a un emoji disparait.
 */
class AnomalieEmojiCoherenceTest {

    private static final String COLIS = new String(Character.toChars(0x1F4E6));
    private static final String[] QUATRE_OCTETS = { COLIS, new String(Character.toChars(0x1F5A8)),
            new String(Character.toChars(0x1F4E8)), new String(Character.toChars(0x1F50D)),
            new String(Character.toChars(0x1F600)), new String(Character.toChars(0x2070E)) };
    private static final String[] BMP = { "Créer bon de livraison", "⟳ Revérifier", "↩ Retour", "Net à payer",
            "Péremption proche", "Qté 3", "€ 1 200", "Ordonnance n°12", "✓ Valider", "Œuvre", "123456789" };

    @Test
    void filDeCapitale() {
        AnomalieDTO a = AnomalieRegles.nettoyer(AnomalieDTO.builder().famille("REFUS").code("Commande")
                .message("Création du bon de livraison impossible").ecran("Commande")
                .fil(Arrays.asList("10:07:30  ECRAN Commande", "10:07:31  BOUTON " + COLIS + " Créer bon de livraison"))
                .build());
        assertNotNull(a);
        assertEquals(Arrays.asList("10:07:30 ECRAN Commande", "10:07:31 BOUTON Créer bon de livraison"), a.getFil());
    }

    @Test
    void anomaliesAuHasard() {
        Random r = new Random(20261128L);
        for (int cas = 0; cas < 20_000; cas++) {
            List<String> fil = new ArrayList<>();
            int n = r.nextInt(40);
            for (int i = 0; i < n; i++) {
                fil.add(r.nextInt(8) == 0 ? morceau(r, QUATRE_OCTETS) : texte(r, 1 + r.nextInt(6)));
            }
            AnomalieDTO brute = AnomalieDTO.builder().famille(r.nextBoolean() ? "REFUS" : "logiciel")
                    .code(texte(r, r.nextInt(5))).message(texte(r, 1 + r.nextInt(60))).ecran(texte(r, r.nextInt(6)))
                    .fil(fil).build();
            AnomalieDTO a = AnomalieRegles.nettoyer(brute);
            String attenduMessage = attendu(brute.getMessage(), 300);
            if (attenduMessage == null) {
                assertEquals(null, a, "cas " + cas + " : message vide apres nettoyage");
                continue;
            }
            assertNotNull(a, "cas " + cas);
            assertEquals(attenduMessage, a.getMessage(), "cas " + cas);
            assertEquals(attendu(brute.getCode(), 80), a.getCode(), "cas " + cas);
            assertEquals(attendu(brute.getEcran(), 120), a.getEcran(), "cas " + cas);
            List<String> attenduFil = new ArrayList<>();
            for (String e : fil.subList(Math.max(0, fil.size() - Constant.ANOMALIE_FIL_MAX), fil.size())) {
                String t = attendu(e, 200);
                if (t != null) {
                    attenduFil.add(t);
                }
            }
            assertEquals(attenduFil, a.getFil(), "cas " + cas);
            for (String t : tous(a)) {
                assertTrue(t.codePoints().allMatch(cp -> cp <= 0xFFFF),
                        "cas " + cas + " : 4 octets dans « " + t + " »");
            }
        }
    }

    /** Attendu, ecrit independamment : caracteres de 4 octets retires, espaces resserres, borne ; null si vide. */
    private static String attendu(String s, int max) {
        if (s == null) {
            return null;
        }
        StringBuilder b = new StringBuilder();
        s.codePoints().filter(cp -> cp <= 0xFFFF).forEach(b::appendCodePoint);
        String t = b.toString().replaceAll("\\s+", " ").trim();
        if (t.isEmpty()) {
            return null;
        }
        return t.length() <= max ? t : t.substring(0, max - 3) + "...";
    }

    private static List<String> tous(AnomalieDTO a) {
        List<String> l = new ArrayList<>(a.getFil());
        for (String s : new String[] { a.getMessage(), a.getCode(), a.getEcran() }) {
            if (s != null) {
                l.add(s);
            }
        }
        return l;
    }

    private static String texte(Random r, int morceaux) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < morceaux; i++) {
            b.append(i == 0 ? "" : " ").append(r.nextInt(3) == 0 ? morceau(r, QUATRE_OCTETS) : morceau(r, BMP));
        }
        return b.toString();
    }

    private static String morceau(Random r, String[] t) {
        return t[r.nextInt(t.length)];
    }
}
