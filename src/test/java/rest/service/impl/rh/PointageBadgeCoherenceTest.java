package rest.service.impl.rh;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 11 : pointage par badge depuis la page de connexion. Regles verifiees sur des milliers de cas
 * tires au hasard (graine fixe) : lecture du numero (code-barres) et du QR, douchette en clavier americain remise en
 * ordre ; decision (doublon a moins de 2 minutes, sens inverse du dernier pointage des 16 dernieres heures), rejouee
 * sur des journees de pointages et comparee aux regles ecrites a part.
 */
class PointageBadgeCoherenceTest {

    private static final long GRAINE = 20261129L;
    private static final String CARACTERES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-";
    private static final String US = "1234567890-_|aqzwmAQZWM";
    private static final String FR = "&é\"'(-è_çà)°µqawz,QAWZ?";

    private static String numero(Random r) {
        StringBuilder b = new StringBuilder();
        int n = 3 + r.nextInt(18);
        for (int i = 0; i < n; i++) {
            b.append(CARACTERES.charAt(r.nextInt(CARACTERES.length())));
        }
        b.setCharAt(r.nextInt(n), (char) ('0' + r.nextInt(10)));
        return b.toString();
    }

    /** ce que tape une douchette en QWERTY sur un poste AZERTY */
    private static String enQwerty(String v) {
        StringBuilder b = new StringBuilder();
        for (char x : v.toCharArray()) {
            int i = US.indexOf(x);
            b.append(i < 0 ? x : FR.charAt(i));
        }
        return b.toString();
    }

    @Test
    void lectureDuCodeBarresEtDuQr() {
        Random r = new Random(GRAINE);
        for (int cas = 0; cas < 5000; cas++) {
            String n = numero(r);
            PointageBadge.Lecture l = PointageBadge
                    .lire((r.nextBoolean() ? " " : "") + n + (r.nextBoolean() ? "\t" : ""));
            assertNotNull(l, n);
            assertEquals(n, l.numero);
            assertFalse(l.qr());
            PointageBadge.Lecture q = PointageBadge.lire(enQwerty(n));
            assertNotNull(q, enQwerty(n));
            assertTrue(n.equals(q.numero) || n.equals(q.autre),
                    "douchette en QWERTY : " + enQwerty(n) + " -> " + q.numero + " / " + q.autre);
            assertTrue(n.equals(l.numero) || n.equals(l.autre));
            String login = "u" + r.nextInt(1000);
            String secret = util.BadgeQr.nouveauSecret();
            String contenu = util.BadgeQr.contenu(n, login, secret);
            PointageBadge.Lecture x = PointageBadge.lire(contenu);
            assertNotNull(x);
            assertTrue(x.qr());
            assertEquals(n, x.numero);
            assertEquals(login, x.login);
            assertEquals(secret, x.secret);
            /* QR coupe ou deforme : jamais pris pour un numero */
            int coupe = contenu.indexOf('|', contenu.indexOf(n) + n.length() - 1);
            assertNull(PointageBadge.lire(contenu.substring(0, coupe + r.nextInt(login.length() + 1))),
                    "QR coupe avant le secret");
            assertNull(PointageBadge.lire(contenu.replace('|', '*')), "QR sans separateurs");
        }
    }

    @Test
    void lecturesRefusees() {
        for (String v : new String[] { null, "", "   ", "AB CD", "A/B", "<script>", "PRESTIGE-BADGE|1|",
                "PRESTIGE-BADGE", "prestige-badge|1|A|b|c", "1234567890123456789012345678901234567890X", "A;B" }) {
            assertNull(PointageBadge.lire(v), String.valueOf(v));
        }
        assertEquals("BDG-0001", PointageBadge.lire("BDG-0001").numero);
        assertEquals("APH26-00012K", PointageBadge.lire(enQwerty("APH26-00012K")).numero);
    }

    /** Regles ecrites a part : rejouees sur des sequences de pointages. */
    @Test
    void decisionSurDesMilliersDeJournees() {
        Random r = new Random(GRAINE + 1);
        LocalDateTime origine = LocalDateTime.of(2026, 11, 1, 6, 0);
        for (int cas = 0; cas < 3000; cas++) {
            List<LocalDateTime> heures = new ArrayList<>();
            List<String> sens = new ArrayList<>();
            LocalDateTime t = origine.plusMinutes(r.nextInt(600));
            int essais = 1 + r.nextInt(30);
            for (int i = 0; i < essais; i++) {
                LocalDateTime dernier = heures.isEmpty() ? null : heures.get(heures.size() - 1);
                String dernierSens = sens.isEmpty() ? null : sens.get(sens.size() - 1);
                String d = PointageBadge.decider(dernier, dernierSens, t);
                if (dernier != null && java.time.Duration.between(dernier, t).getSeconds() < 120) {
                    assertNull(d, "doublon a moins de 2 minutes");
                } else {
                    assertNotNull(d);
                    boolean recent = dernier != null && java.time.Duration.between(dernier, t).toMinutes() <= 16 * 60
                            && !dernier.isBefore(t.minusHours(16));
                    String attendu = recent && "ENTREE".equals(dernierSens) ? "SORTIE" : "ENTREE";
                    assertEquals(attendu, d, dernier + " " + dernierSens + " -> " + t);
                    heures.add(t);
                    sens.add(d);
                }
                /* prochain passage : quelques secondes (double lecture) a plus d'une journee */
                int saut = r.nextInt(5);
                t = t.plusSeconds(saut == 0 ? r.nextInt(150)
                        : saut == 1 ? 60L * r.nextInt(30) : saut == 2 ? 3600L * (1 + r.nextInt(9))
                                : saut == 3 ? 3600L * (15 + r.nextInt(3)) : 86400L + r.nextInt(7200));
            }
            /*
             * proprietes : deux pointages enregistres a moins de 16 h l'un de l'autre n'ont jamais le meme sens si le
             * premier est une entree ; aucun ecart de moins de 2 minutes ; une sortie suit toujours une entree recente
             */
            for (int i = 1; i < heures.size(); i++) {
                long s = java.time.Duration.between(heures.get(i - 1), heures.get(i)).getSeconds();
                assertTrue(s >= 120, "ecart " + s + " s");
                if ("SORTIE".equals(sens.get(i))) {
                    assertEquals("ENTREE", sens.get(i - 1));
                    assertTrue(s <= 16 * 3600, "sortie apres plus de 16 h");
                }
            }
            if (!sens.isEmpty()) {
                assertEquals("ENTREE", sens.get(0), "premier pointage : entree");
            }
        }
    }

    @Test
    void bornesDesRegles() {
        LocalDateTime t = LocalDateTime.of(2026, 11, 29, 8, 0);
        assertEquals("ENTREE", PointageBadge.decider(null, null, t));
        assertNull(PointageBadge.decider(t.minusSeconds(119), "ENTREE", t));
        assertEquals("SORTIE", PointageBadge.decider(t.minusMinutes(2), "ENTREE", t), "2 minutes pile : accepte");
        assertNull(PointageBadge.decider(t.plusMinutes(5), "ENTREE", t), "pointage a venir : doublon");
        assertEquals("SORTIE", PointageBadge.decider(t.minusHours(16), "ENTREE", t), "16 h pile : dans la fenetre");
        assertEquals("ENTREE", PointageBadge.decider(t.minusHours(16).minusSeconds(1), "ENTREE", t));
        assertEquals("ENTREE", PointageBadge.decider(t.minusHours(3), "SORTIE", t));
        assertEquals("ENTREE", PointageBadge.decider(t.minusHours(3), "INCONNU", t));
        assertEquals("Entrée enregistrée à 08:00 pour Awa Koné.",
                PointageBadge.message("ENTREE", "08:00", " Awa Koné "));
        assertEquals("Sortie enregistrée à 17:05.", PointageBadge.message("SORTIE", "17:05", ""));
    }
}
