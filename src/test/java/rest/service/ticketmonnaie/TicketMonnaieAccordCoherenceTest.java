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
 * Retour du 03/12 : accord d'un responsable par badge (+ PIN selon KEY_CONNEXION_BADGE_PIN) ou identifiant + PIN.
 * Regles verifiees sur des milliers d'essais tires au hasard (graine fixe) :
 * <ul>
 * <li>accepte si et seulement si : reconnu, code juste quand il est demande, droit, et pas l'operateur ;</li>
 * <li>le code est demande pour l'identifiant toujours, pour le badge seulement si le parametre vaut 1 ;</li>
 * <li>le moyen trace est badge, badge + PIN ou identifiant + PIN, selon la lecture et le parametre ;</li>
 * <li>seuls l'inconnu et le code faux comptent comme echec ; le code a taper n'est ni un echec ni une trace ;</li>
 * <li>sans le bon code, la decision ne depend jamais du droit (rien n'est dit sur les droits d'un compte).</li>
 * </ul>
 */
class TicketMonnaieAccordCoherenceTest {

    @Test
    @DisplayName("Coherence : 50 000 essais, accord si et seulement si toutes les conditions, moyen et echec justes")
    void essais() {
        Random r = new Random(20261203L);
        Map<TicketMonnaieAccord.Motif, Integer> vus = new EnumMap<>(TicketMonnaieAccord.Motif.class);
        int acceptes = 0;
        for (int i = 0; i < 50_000; i++) {
            boolean badge = r.nextBoolean(), reconnu = r.nextInt(5) > 0, param = r.nextBoolean();
            boolean defini = r.nextInt(4) > 0, tape = r.nextInt(4) > 0, juste = r.nextBoolean();
            boolean droit = r.nextInt(4) > 0, meme = r.nextInt(6) == 0;
            String pin = tape ? String.format("%04d", r.nextInt(10_000)) : (r.nextBoolean() ? null : "");
            TicketMonnaieAccord.Decision d = TicketMonnaieAccord.decider(badge, reconnu, param, defini, pin, juste,
                    droit, meme);
            boolean demande = !badge || param;
            boolean attendu = reconnu && (!demande || (defini && tape && juste)) && droit && !meme;
            assertEquals(attendu, d.accepte(), "essai " + i);
            assertEquals(!badge ? TicketMonnaieAccord.Moyen.IDENTIFIANT_PIN
                    : param ? TicketMonnaieAccord.Moyen.BADGE_PIN : TicketMonnaieAccord.Moyen.BADGE, d.moyen);
            if (d.accepte()) {
                acceptes++;
                assertNull(d.motif);
                assertFalse(d.echec());
                continue;
            }
            vus.merge(d.motif, 1, Integer::sum);
            assertEquals(d.motif == TicketMonnaieAccord.Motif.BADGE_INCONNU
                    || d.motif == TicketMonnaieAccord.Motif.IDENTIFIANT_INCONNU
                    || d.motif == TicketMonnaieAccord.Motif.PIN_FAUX, d.echec());
            assertEquals(d.motif != TicketMonnaieAccord.Motif.PIN_REQUIS, d.aTracer());
            if (!reconnu) {
                assertEquals(
                        badge ? TicketMonnaieAccord.Motif.BADGE_INCONNU : TicketMonnaieAccord.Motif.IDENTIFIANT_INCONNU,
                        d.motif);
            }
            if (reconnu && demande && !(defini && tape && juste)) {
                // le droit n'intervient pas tant que le code n'est pas juste
                TicketMonnaieAccord.Decision autre = TicketMonnaieAccord.decider(badge, reconnu, param, defini, pin,
                        juste, !droit, meme);
                assertEquals(d.motif, autre.motif);
            }
            if (!badge && reconnu && !(defini && tape && juste)) {
                assertTrue(d.motif == TicketMonnaieAccord.Motif.PIN_NON_DEFINI
                        || d.motif == TicketMonnaieAccord.Motif.PIN_REQUIS
                        || d.motif == TicketMonnaieAccord.Motif.PIN_FAUX, d.motif.name());
            }
            String msg = TicketMonnaieAccord.message(d, "MEME");
            assertTrue(msg != null && !msg.isEmpty());
            if (!badge && (d.motif == TicketMonnaieAccord.Motif.PIN_FAUX
                    || d.motif == TicketMonnaieAccord.Motif.IDENTIFIANT_INCONNU)) {
                // identifiant inconnu ou code faux : meme message, l'existence du compte n'est pas revelee
                assertEquals("Accord refusé : identifiant ou code PIN incorrect.", msg);
            }
        }
        assertTrue(acceptes > 3_000, "acceptes " + acceptes);
        for (TicketMonnaieAccord.Motif m : TicketMonnaieAccord.Motif.values()) {
            if (m != TicketMonnaieAccord.Motif.TROP_ESSAIS) {
                assertTrue(vus.getOrDefault(m, 0) > 300, "jeu d'essai varie : " + vus);
            }
        }
    }

    @Test
    @DisplayName("Badge seul (parametre a 0) : aucun code demande, meme defini ou faux")
    void badgeSeul() {
        assertTrue(TicketMonnaieAccord.decider(true, true, false, false, null, false, true, false).accepte());
        assertTrue(TicketMonnaieAccord.decider(true, true, false, true, "9999", false, true, false).accepte());
        assertEquals(TicketMonnaieAccord.Moyen.BADGE,
                TicketMonnaieAccord.decider(true, true, false, true, null, false, true, false).moyen);
        assertEquals(TicketMonnaieAccord.Motif.PIN_REQUIS,
                TicketMonnaieAccord.decider(true, true, true, true, null, false, true, false).motif);
        assertEquals(TicketMonnaieAccord.Motif.PIN_NON_DEFINI,
                TicketMonnaieAccord.decider(false, true, false, false, "2580", false, true, false).motif);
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
