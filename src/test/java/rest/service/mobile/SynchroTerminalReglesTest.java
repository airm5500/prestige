package rest.service.mobile;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Synchronisations des terminaux (05/12/2026) : regles de refus et de resultat, sur des milliers de cas tires au hasard
 * (graine fixe), plus les cas limites.
 */
class SynchroTerminalReglesTest {

    private static final LocalDateTime MAINTENANT = LocalDateTime.of(2026, 12, 5, 10, 0, 0);
    private static final String[] OFFICINES = { "a1b2c3d4e5f60718293a4b5c6d7e8f90", "A1B2C3D4E5F60718293A4B5C6D7E8F90",
            "0f9e8d7c6b5a49382716051423324150", "officine-b", null, "", "  ", "a/b", "x".repeat(41) };

    @Test
    void refusSurDesMilliersDeCas() {
        Random r = new Random(20261205L);
        int refusOfficine = 0, refusAge = 0, passes = 0;
        for (int i = 0; i < 20_000; i++) {
            String locale = OFFICINES[r.nextInt(4)];
            String recue = OFFICINES[r.nextInt(OFFICINES.length)];
            int age = new int[] { 0, 1, 72, -5 }[r.nextInt(4)];
            LocalDateTime saisie = r.nextInt(5) == 0 ? null : MAINTENANT.minusMinutes(r.nextInt(6000) - 60);
            String code = SynchroTerminalRegles.refus(locale, recue, saisie, age, MAINTENANT);
            boolean recuePresente = recue != null && !recue.trim().isEmpty();
            boolean memeOfficine = recuePresente && recue.trim().equalsIgnoreCase(locale)
                    && recue.trim().matches("[A-Za-z0-9-]{1,40}");
            boolean attenduOfficine = recuePresente && !memeOfficine;
            boolean attenduAge = age > 0 && saisie != null && saisie.isBefore(MAINTENANT.minusHours(age));
            if (attenduOfficine) {
                // l'officine prime : le terminal doit garder l'operation pour l'officine d'origine
                assertEquals(SynchroTerminalRegles.CODE_AUTRE_OFFICINE, code, locale + " / " + recue);
                refusOfficine++;
            } else if (attenduAge) {
                assertEquals(SynchroTerminalRegles.CODE_TROP_ANCIENNE, code, saisie + " / " + age);
                refusAge++;
            } else {
                assertNull(code, locale + " / " + recue + " / " + saisie + " / " + age);
                passes++;
            }
        }
        assertTrue(refusOfficine > 1000 && refusAge > 1000 && passes > 1000,
                refusOfficine + " / " + refusAge + " / " + passes);
    }

    @Test
    void sansEnTeteRienNeChange() {
        assertFalse(SynchroTerminalRegles.depuisFile(null, null));
        assertFalse(SynchroTerminalRegles.depuisFile(" ", ""));
        assertTrue(SynchroTerminalRegles.depuisFile("abc", null));
        assertTrue(SynchroTerminalRegles.depuisFile(null, "2026-12-05T08:00:00"));
        // sans X-Officine ni limite d'age : jamais de refus
        assertNull(SynchroTerminalRegles.refus("abc", null, MAINTENANT.minusDays(400), 0, MAINTENANT));
        // migration non passee (pas d'identifiant local) : aucun controle d'officine
        assertNull(SynchroTerminalRegles.refus(null, "autre", null, 0, MAINTENANT));
    }

    @Test
    void ageLimiteExacte() {
        assertNull(SynchroTerminalRegles.refus("a", "a", MAINTENANT.minusHours(1), 1, MAINTENANT));
        assertEquals(SynchroTerminalRegles.CODE_TROP_ANCIENNE,
                SynchroTerminalRegles.refus("a", "a", MAINTENANT.minusHours(1).minusSeconds(1), 1, MAINTENANT));
        assertNull(SynchroTerminalRegles.refus("a", "a", MAINTENANT.minusYears(2), 0, MAINTENANT));
    }

    /** Demande du 05/12 : 72 h par defaut ; 0 reste « aucune limite » quand on le regle expres. */
    @Test
    void ageMaximalLuDuParametre() {
        assertEquals(72, SynchroTerminalRegles.AGE_MAX_DEFAUT_HEURES);
        assertEquals(72, SynchroTerminalRegles.ageMax(null), "parametre absent");
        assertEquals(72, SynchroTerminalRegles.ageMax(""), "vide");
        assertEquals(72, SynchroTerminalRegles.ageMax("  "), "blanc");
        assertEquals(72, SynchroTerminalRegles.ageMax("trois jours"), "illisible");
        assertEquals(72, SynchroTerminalRegles.ageMax("-5"), "negatif");
        assertEquals(72, SynchroTerminalRegles.ageMax("1.5"), "decimal");
        assertEquals(0, SynchroTerminalRegles.ageMax("0"), "0 regle expres : aucune limite");
        assertEquals(1, SynchroTerminalRegles.ageMax("1"));
        assertEquals(24, SynchroTerminalRegles.ageMax(" 24 "));
        assertEquals(72, SynchroTerminalRegles.ageMax("72"));
        assertEquals(720, SynchroTerminalRegles.ageMax("720"));
        // par defaut : 71 h acceptee, 73 h refusee
        int defaut = SynchroTerminalRegles.ageMax(null);
        assertNull(SynchroTerminalRegles.refus("a", "a", MAINTENANT.minusHours(71), defaut, MAINTENANT));
        assertNull(SynchroTerminalRegles.refus("a", "a", MAINTENANT.minusHours(72), defaut, MAINTENANT));
        assertEquals(SynchroTerminalRegles.CODE_TROP_ANCIENNE,
                SynchroTerminalRegles.refus("a", "a", MAINTENANT.minusHours(73), defaut, MAINTENANT));
        // tirage : toute valeur entiere positive ou nulle est lue telle quelle, tout le reste donne 72
        Random r = new Random(72L);
        for (int i = 0; i < 5_000; i++) {
            int n = r.nextInt(2000) - 1000;
            int attendu = n >= 0 ? n : 72;
            assertEquals(attendu, SynchroTerminalRegles.ageMax(String.valueOf(n)), String.valueOf(n));
        }
    }

    @Test
    void heureDeSaisie() {
        ZoneId z = ZoneId.of("Africa/Abidjan");
        LocalDateTime attendu = LocalDateTime.of(2026, 12, 5, 8, 15, 30);
        assertEquals(attendu, SynchroTerminalRegles.saisieLe("2026-12-05T08:15:30", z));
        assertEquals(attendu, SynchroTerminalRegles.saisieLe("2026-12-05T08:15:30.250Z", z));
        assertEquals(attendu, SynchroTerminalRegles.saisieLe("2026-12-05T09:15:30+01:00", z));
        assertEquals(attendu,
                SynchroTerminalRegles.saisieLe(String.valueOf(attendu.atZone(z).toInstant().toEpochMilli()), z));
        assertNull(SynchroTerminalRegles.saisieLe("hier", z));
        assertNull(SynchroTerminalRegles.saisieLe("", z));
    }

    @Test
    void resultatSurDesMilliersDeReponses() {
        Random r = new Random(5122026L);
        int[] statuts = { 200, 201, 204, 400, 401, 404, 409, 423, 500 };
        for (int i = 0; i < 10_000; i++) {
            int statut = statuts[r.nextInt(statuts.length)];
            boolean deja = r.nextBoolean();
            Object succes = new Object[] { true, false, 1, 0, "true", "false", null }[r.nextInt(7)];
            JSONObject o = new JSONObject();
            if (succes != null) {
                o.put("success", succes);
            }
            if (r.nextInt(3) == 0) {
                o.put("code", "CODE_" + r.nextInt(5));
            }
            if (r.nextBoolean()) {
                o.put("msg", "Stock insuffisant " + i);
            }
            boolean borneDeja = r.nextInt(10) == 0;
            if (borneDeja) {
                o.put("deja", true);
            }
            String chemin = r.nextBoolean() ? "v1/vente/add/vno" : "v1/ordonnance-client/enregistrer";
            SynchroTerminalRegles.Resultat res = SynchroTerminalRegles.resultat(statut, o.toString(), deja, chemin);
            boolean refuse = statut >= 300 || Boolean.FALSE.equals(succes) || Integer.valueOf(0).equals(succes)
                    || "false".equals(succes);
            if (refuse) {
                assertEquals(SynchroTerminalRegles.REFUSEE, res.resultat);
                String code = o.optString("code", null);
                assertEquals(code != null ? code : statut >= 300 ? "HTTP_" + statut : "REFUS", res.code);
                if (chemin.startsWith("v1/ordonnance-client")) {
                    assertNull(res.motif, "jamais le texte d'un refus sur une donnee de patient");
                } else {
                    assertEquals(o.optString("msg", null), res.motif);
                }
            } else {
                assertEquals(deja || borneDeja ? SynchroTerminalRegles.DEJA_RECUE : SynchroTerminalRegles.RECUE,
                        res.resultat);
                assertNull(res.code);
                assertNull(res.motif);
            }
        }
    }

    @Test
    void corpsDuRefus() {
        JSONObject a = SynchroTerminalRegles.corpsRefus(SynchroTerminalRegles.CODE_AUTRE_OFFICINE, "Pharmacie B", 0);
        assertEquals("AUTRE_OFFICINE", a.getString("code"));
        assertFalse(a.getBoolean("success"));
        assertTrue(a.getBoolean("garder"));
        assertTrue(a.getString("msgAppli").contains("« Pharmacie B »"));
        JSONObject t = SynchroTerminalRegles.corpsRefus(SynchroTerminalRegles.CODE_TROP_ANCIENNE, null, 72);
        assertFalse(t.getBoolean("garder"));
        assertTrue(t.getString("msg").contains("72 heures"));
        assertTrue(SynchroTerminalRegles.corpsRefus(SynchroTerminalRegles.CODE_TROP_ANCIENNE, null, 1).getString("msg")
                .contains("plus de 1 heure :"));
    }

    @Test
    void appareilTypeEtRoute() {
        assertEquals("abcdef012345", SynchroTerminalRegles.appareil("ABCDEF0123456789".repeat(4)));
        assertNull(SynchroTerminalRegles.appareil("pas-une-empreinte"));
        assertEquals("VENTE", SynchroTerminalRegles.typeOperation("v1/vente/add/vno"));
        assertEquals("ANNULATION_VENTE", SynchroTerminalRegles.typeOperation("/v1/vente/123/annuler"));
        assertEquals("RETOUR_FRS", SynchroTerminalRegles.typeOperation("v1/retourfournisseur/new"));
        assertEquals("RECEPTION_BL", SynchroTerminalRegles.typeOperation("v1/commande/add-lot"));
        assertEquals("ORDONNANCE_CLIENT", SynchroTerminalRegles.typeOperation("v1/ordonnance-client/enregistrer"));
        assertEquals("POINTAGE", SynchroTerminalRegles.typeOperation("v1/rh/moi/pointages"));
        assertEquals("DEMANDE_RH", SynchroTerminalRegles.typeOperation("v1/rh/moi/demandes"));
        assertEquals("AUTRE", SynchroTerminalRegles.typeOperation("v1/xyz"));
        assertEquals("POST v1/vente/add/vno", SynchroTerminalRegles.route("post", "/v1/vente/add/vno"));
        assertEquals(200, SynchroTerminalRegles.route("POST", "v1/" + "x".repeat(400)).length());
        assertNull(SynchroTerminalRegles.cle("x".repeat(65)));
    }
}
