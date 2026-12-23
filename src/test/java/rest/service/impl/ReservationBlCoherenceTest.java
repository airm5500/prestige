package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demandes mobiles 88 et 90 : regles de la reservation d'un BL, dont le detenteur est le terminal. Une journee de
 * pointage est rejouee au hasard (graine fixe) : ouvertures, signaux, liberations, coupures et signaux d'anciennes
 * applications ; a chaque pas, un seul detenteur au plus, et le detenteur n'est jamais refuse tant que son signal est
 * vivant.
 */
class ReservationBlCoherenceTest {

    private static final String F1 = "a1".repeat(32);
    private static final String F2 = "b2".repeat(32);

    /** Signal tel que la base le garde. */
    private static final class Signal {
        final String u;
        final String app;
        final long depuis;
        long dernier;
        boolean reserve;

        Signal(String u, String app, long t) {
            this.u = u;
            this.app = app;
            this.depuis = t;
            this.dernier = t;
        }
    }

    @Test
    void unSeulDetenteurAChaqueInstant() {
        Random r = new Random(8822L);
        String[] us = { "1", "2", "3" };
        String[] apps = { F1, F2, "T-AB12CD" };
        List<Signal> base = new ArrayList<>();
        long t = 0;
        int accordees = 0;
        int refusees = 0;
        int reprises = 0;
        for (int i = 0; i < 200_000; i++) {
            t += r.nextInt(12) == 0 ? 60 + r.nextInt(120) : r.nextInt(25);
            final long limite = t - ReceptionMobileService.VERROU_SECONDES;
            base.removeIf(s -> s.dernier < limite);
            String u = us[r.nextInt(3)];
            String app = apps[r.nextInt(3)];
            Signal mien = base.stream().filter(s -> s.u.equals(u) && s.app.equals(app)).findFirst().orElse(null);
            Signal tenant = base.stream().filter(s -> s.reserve).findFirst().orElse(null);
            int action = r.nextInt(10);
            if (action == 0) {
                base.remove(mien);
            } else if (action == 1) {
                if (mien == null) {
                    base.add(new Signal(u, app, t));
                } else {
                    mien.dernier = t;
                }
            } else {
                base.sort((a, b) -> Long.compare(a.depuis, b.depuis));
                List<ReservationBl.Present> presents = new ArrayList<>();
                base.forEach(s -> presents.add(new ReservationBl.Present(s.u, s.app, s.reserve)));
                int b = ReservationBl.bloquant(presents, u, app);
                if (b < 0) {
                    accordees++;
                    assertTrue(tenant == null || tenant.app.equals(app), "accordee alors qu'un autre terminal tient");
                    if (tenant == null) {
                        assertTrue(base.stream().allMatch(s -> s.app.equals(app)), "accordee malgre un autre terminal");
                    } else if (tenant != mien) {
                        reprises++;
                    }
                    for (int k = presents.size() - 1; k >= 0; k--) {
                        Signal s = base.get(k);
                        assertEquals(s.app.equals(app) && !s.u.equals(u), presents.get(k).remplacePar(u, app));
                        if (presents.get(k).remplacePar(u, app)) {
                            base.remove(k);
                        }
                    }
                    Signal s = mien;
                    if (s == null) {
                        s = new Signal(u, app, t);
                        base.add(s);
                    }
                    s.dernier = t;
                    s.reserve = true;
                    assertEquals(1, base.stream().filter(x -> x.app.equals(app)).count(), "un seul par terminal");
                } else {
                    refusees++;
                    assertFalse(tenant != null && tenant.app.equals(app), "terminal refuse sur son propre BL");
                    Signal montre = base.get(b);
                    assertFalse(montre.app.equals(app), "refuse a cause de lui-meme");
                    assertEquals(
                            tenant == null ? base.stream().filter(s -> !s.app.equals(app)).findFirst().get() : tenant,
                            montre, "le 409 montre le detenteur, sinon le plus ancien autre terminal");
                }
            }
            assertTrue(base.stream().filter(s -> s.reserve).count() <= 1, "deux detenteurs");
        }
        assertTrue(accordees > 10_000 && refusees > 10_000 && reprises > 1_000,
                accordees + " / " + refusees + " / " + reprises);
    }

    @Test
    void ecritureRefuseeSeulementAUnAutreTerminal() {
        Random r = new Random(884L);
        String[] us = { "1", "2" };
        String[] apps = { null, "", "  ", F1, F2, F1.toUpperCase(), "T-AB12CD", "T-XX" };
        for (int i = 0; i < 20_000; i++) {
            String tenant = r.nextInt(5) == 0 ? null : us[r.nextInt(2)];
            String appTenant = apps[3 + r.nextInt(5)];
            String u = us[r.nextInt(2)];
            String corps = apps[r.nextInt(8)];
            String entete = apps[r.nextInt(8)];
            boolean refus = ReservationBl.ecritureRefusee(tenant, appTenant, u, corps, entete);
            if (tenant == null) {
                assertFalse(refus, "sans reservation : comme avant");
            } else if (corps != null && !corps.isBlank()) {
                assertEquals(!corps.equalsIgnoreCase(appTenant), refus,
                        "appareil du corps, quel que soit l'utilisateur");
            } else if (entete == null || entete.length() != 64 || appTenant.length() != 64) {
                assertEquals(!tenant.equals(u), refus, "appareil non comparable : l'utilisateur decide, comme avant");
            } else {
                assertEquals(!entete.equalsIgnoreCase(appTenant), refus, "appareil de l'en-tete");
            }
        }
    }

    @Test
    void appareilVideJamaisLeMemeTerminal() {
        for (String vide : new String[] { null, "", "  " }) {
            for (String autre : new String[] { null, "", "  ", F1, "T-AB12CD" }) {
                assertFalse(ReservationBl.memeTerminal(vide, autre));
                assertFalse(ReservationBl.memeTerminal(autre, vide));
            }
            assertTrue(ReservationBl.ecritureRefusee("1", "", "2", vide, vide), "autre utilisateur, sans appareil");
            assertTrue(ReservationBl.ecritureRefusee("1", F1, "2", vide, vide), "autre utilisateur, sans appareil");
            assertFalse(ReservationBl.ecritureRefusee("1", F1, "1", vide, vide), "detenteur, sans appareil");
        }
        List<ReservationBl.Present> ancienne = List.of(new ReservationBl.Present("1", "", false));
        assertEquals(0, ReservationBl.bloquant(ancienne, "2", ""), "deux applications anciennes restent distinctes");
        assertEquals(0, ReservationBl.bloquant(ancienne, "2", F1));
        assertFalse(ancienne.get(0).remplacePar("2", ""));
        assertTrue(ReservationBl.ecritureRefusee("1", "T-AB12CD", "2", "", F1), "journal et empreinte : incomparables");
        assertTrue(ReservationBl.ecritureRefusee("1", F1, "2", "T-AB12CD", F1), "le corps l'emporte sur l'en-tete");
    }

    @Test
    void messageLisible() {
        String d = "2026-12-22T09:05:59";
        assertEquals("Ce BL est déjà ouvert par Awa Koné sur l'appareil Comptoir 1 depuis 09:05.",
                ReservationBl.message("Awa Koné", "Comptoir 1", F1, d));
        assertEquals("Ce BL est déjà ouvert par Awa Koné sur l'appareil T-AB12CD depuis 09:05.",
                ReservationBl.message("Awa Koné", null, "T-AB12CD", d));
        assertEquals("Ce BL est déjà ouvert par Awa Koné sur un autre appareil depuis 09:05.",
                ReservationBl.message("Awa Koné", "", F1, d));
        assertEquals("Ce BL est déjà ouvert par un autre utilisateur sur un autre appareil depuis 09:05.",
                ReservationBl.message("", null, "", d));
    }

    @Test
    void appareilBorne() {
        assertEquals("", ReservationBl.appareil(null));
        assertEquals("T-1", ReservationBl.appareil("  T-1 "));
        assertEquals(80, ReservationBl.appareil("x".repeat(200)).length());
    }
}
