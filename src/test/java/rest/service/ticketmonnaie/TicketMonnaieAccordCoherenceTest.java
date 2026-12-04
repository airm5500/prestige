package rest.service.ticketmonnaie;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.EnumMap;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Retour du 03/12 : accord d'un responsable par badge (+ PIN selon KEY_CONNEXION_BADGE_PIN) ou par son code PIN seul.
 * Regles verifiees sur des milliers d'essais tires au hasard (graine fixe) :
 * <ul>
 * <li>badge : accepte si et seulement si reconnu, code juste quand le parametre le demande, droit, pas l'operateur
 * ;</li>
 * <li>code seul : accepte si et seulement si le code a un titulaire et un seul, qui a le droit et n'est pas l'operateur
 * ; aucun titulaire = code inconnu, plusieurs = code commun ;</li>
 * <li>le moyen trace est badge, badge + PIN ou code PIN ; l'identifiant n'est plus jamais un moyen ;</li>
 * <li>badge inconnu, code inconnu et code faux comptent comme echec ; le code a taper n'est ni un echec ni une trace
 * ;</li>
 * <li>sans le bon code, la decision ne depend jamais du droit (rien n'est dit sur les droits d'un compte).</li>
 * </ul>
 */
class TicketMonnaieAccordCoherenceTest {

    @Test
    @DisplayName("Coherence : 60 000 essais, accord si et seulement si toutes les conditions, moyen et echec justes")
    void essais() {
        Random r = new Random(20261203L);
        Map<TicketMonnaieAccord.Motif, Integer> vus = new EnumMap<>(TicketMonnaieAccord.Motif.class);
        int acceptes = 0, acceptesPin = 0;
        for (int i = 0; i < 60_000; i++) {
            boolean badge = r.nextBoolean(), reconnu = r.nextInt(5) > 0, param = r.nextBoolean();
            boolean defini = r.nextInt(4) > 0, tape = r.nextInt(4) > 0, juste = r.nextBoolean();
            boolean droit = r.nextInt(4) > 0, meme = r.nextInt(6) == 0;
            String pin = tape ? String.format("%04d", r.nextInt(10_000)) : (r.nextBoolean() ? null : "");
            int titulaires = r.nextInt(6) == 0 ? 0 : r.nextInt(8) == 0 ? 2 + r.nextInt(3) : 1;
            TicketMonnaieAccord.Decision d = badge
                    ? TicketMonnaieAccord.deciderBadge(reconnu, param, defini, pin, juste, droit, meme)
                    : TicketMonnaieAccord.deciderPin(pin, titulaires, droit, meme);
            boolean attendu = badge ? reconnu && (!param || (defini && tape && juste)) && droit && !meme
                    : tape && titulaires == 1 && droit && !meme;
            assertEquals(attendu, d.accepte(), "essai " + i);
            assertEquals(!badge ? TicketMonnaieAccord.Moyen.PIN
                    : param ? TicketMonnaieAccord.Moyen.BADGE_PIN : TicketMonnaieAccord.Moyen.BADGE, d.moyen);
            assertEquals(d.moyen, TicketMonnaieAccord.moyen(!badge, param));
            assertTrue(d.moyen != TicketMonnaieAccord.Moyen.IDENTIFIANT_PIN);
            assertTrue(d.motif != TicketMonnaieAccord.Motif.IDENTIFIANT_INCONNU);
            if (!badge) {
                if (!tape) {
                    assertEquals(TicketMonnaieAccord.Motif.PIN_REQUIS, d.motif);
                } else if (titulaires == 0) {
                    assertEquals(TicketMonnaieAccord.Motif.PIN_INCONNU, d.motif);
                } else if (titulaires > 1) {
                    // code commun : il n'identifie personne, quel que soit le droit
                    assertEquals(TicketMonnaieAccord.Motif.PIN_PARTAGE, d.motif);
                    assertEquals(d.motif, TicketMonnaieAccord.deciderPin(pin, titulaires, !droit, !meme).motif);
                }
                if (tape && titulaires != 1) {
                    assertEquals(d.motif, TicketMonnaieAccord.deciderPin(pin, titulaires, !droit, meme).motif);
                }
                acceptesPin += d.accepte() ? 1 : 0;
            }
            if (d.accepte()) {
                acceptes++;
                assertNull(d.motif);
                assertFalse(d.echec());
                continue;
            }
            vus.merge(d.motif, 1, Integer::sum);
            assertEquals(d.motif == TicketMonnaieAccord.Motif.BADGE_INCONNU
                    || d.motif == TicketMonnaieAccord.Motif.PIN_INCONNU
                    || d.motif == TicketMonnaieAccord.Motif.PIN_FAUX, d.echec());
            assertEquals(d.motif != TicketMonnaieAccord.Motif.PIN_REQUIS, d.aTracer());
            if (badge && !reconnu) {
                assertEquals(TicketMonnaieAccord.Motif.BADGE_INCONNU, d.motif);
            }
            if (badge && reconnu && param && !(defini && tape && juste)) {
                // le droit n'intervient pas tant que le code n'est pas juste
                TicketMonnaieAccord.Decision autre = TicketMonnaieAccord.deciderBadge(reconnu, param, defini, pin,
                        juste, !droit, meme);
                assertEquals(d.motif, autre.motif);
            }
            String msg = TicketMonnaieAccord.message(d, "MEME");
            assertTrue(msg != null && !msg.isEmpty());
            if (d.motif == TicketMonnaieAccord.Motif.PIN_FAUX || d.motif == TicketMonnaieAccord.Motif.PIN_INCONNU) {
                // code faux ou inconnu : meme message, rien n'est dit sur les comptes
                assertEquals("Accord refusé : code PIN incorrect.", msg);
            }
            assertFalse(msg.contains("identifiant"), msg);
        }
        assertTrue(acceptes > 3_000, "acceptes " + acceptes);
        assertTrue(acceptesPin > 1_500, "acceptes par code seul " + acceptesPin);
        for (TicketMonnaieAccord.Motif m : TicketMonnaieAccord.Motif.values()) {
            if (m != TicketMonnaieAccord.Motif.TROP_ESSAIS && m != TicketMonnaieAccord.Motif.IDENTIFIANT_INCONNU) {
                assertTrue(vus.getOrDefault(m, 0) > 300, "jeu d'essai varie : " + vus);
            }
        }
    }

    @Test
    @DisplayName("Badge seul (parametre a 0) : aucun code demande, meme defini ou faux")
    void badgeSeul() {
        assertTrue(TicketMonnaieAccord.deciderBadge(true, false, false, null, false, true, false).accepte());
        assertTrue(TicketMonnaieAccord.deciderBadge(true, false, true, "9999", false, true, false).accepte());
        assertEquals(TicketMonnaieAccord.Moyen.BADGE,
                TicketMonnaieAccord.deciderBadge(true, false, true, null, false, true, false).moyen);
        assertEquals(TicketMonnaieAccord.Motif.PIN_REQUIS,
                TicketMonnaieAccord.deciderBadge(true, true, true, null, false, true, false).motif);
        assertEquals(TicketMonnaieAccord.Motif.PIN_NON_DEFINI,
                TicketMonnaieAccord.deciderBadge(true, true, false, "2580", false, true, false).motif);
    }

    @Test
    @DisplayName("Code seul : rien tape, inconnu, commun a deux comptes, titulaire sans droit, titulaire = operateur")
    void codeSeul() {
        assertEquals(TicketMonnaieAccord.Motif.PIN_REQUIS, TicketMonnaieAccord.deciderPin(null, 1, true, false).motif);
        assertEquals(TicketMonnaieAccord.Motif.PIN_REQUIS, TicketMonnaieAccord.deciderPin("", 1, true, false).motif);
        assertEquals(TicketMonnaieAccord.Motif.PIN_INCONNU,
                TicketMonnaieAccord.deciderPin("2580", 0, true, false).motif);
        assertEquals(TicketMonnaieAccord.Motif.PIN_PARTAGE,
                TicketMonnaieAccord.deciderPin("2580", 2, true, false).motif);
        assertEquals(TicketMonnaieAccord.Motif.SANS_DROIT,
                TicketMonnaieAccord.deciderPin("2580", 1, false, false).motif);
        assertEquals(TicketMonnaieAccord.Motif.MEME_PERSONNE,
                TicketMonnaieAccord.deciderPin("2580", 1, true, true).motif);
        TicketMonnaieAccord.Decision ok = TicketMonnaieAccord.deciderPin("2580", 1, true, false);
        assertTrue(ok.accepte());
        assertEquals(TicketMonnaieAccord.Moyen.PIN, ok.moyen);
        assertEquals("code PIN", ok.moyen.libelle);
        assertEquals("Le responsable scanne son badge ou tape son code PIN.",
                TicketMonnaieAccord.message(TicketMonnaieAccord.deciderPin(null, 0, false, false), "M"));
        assertFalse(TicketMonnaieAccord.deciderPin("2580", 3, true, false).echec());
        assertTrue(TicketMonnaieAccord.deciderPin("2580", 0, true, false).echec());
    }

    @Test
    @DisplayName("Code tape en AZERTY sans Maj ramene aux chiffres, vide = non tape")
    void pinAzerty() {
        assertEquals("2580", TicketMonnaieAccord.pin("é(_à"));
        assertEquals("1234", TicketMonnaieAccord.pin(" &é\"' "));
        assertEquals("2580", TicketMonnaieAccord.pin("2580"));
        assertEquals("67", TicketMonnaieAccord.pin("-è"));
        assertEquals("9", TicketMonnaieAccord.pin("ç"));
        assertNull(TicketMonnaieAccord.pin("   "));
        assertNull(TicketMonnaieAccord.pin(null));
    }
}
