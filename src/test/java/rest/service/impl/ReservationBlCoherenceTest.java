package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande mobile 88 : regles de la reservation d'un BL. Une journee de pointage est rejouee au hasard (graine fixe) :
 * ouvertures, signaux, liberations, coupures et signaux d'anciennes applications ; a chaque pas, un seul detenteur au
 * plus, et le detenteur n'est jamais refuse tant que son signal est vivant.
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
                    assertTrue(tenant == null || tenant == mien, "accordee alors qu'un autre tient le BL");
                    if (tenant == null) {
                        assertTrue(base.stream().allMatch(s -> s == mien), "accordee malgre un autre terminal present");
                    }
                    Signal s = mien;
                    if (s == null) {
                        s = new Signal(u, app, t);
                        base.add(s);
                    }
                    s.dernier = t;
                    s.reserve = true;
                } else {
                    refusees++;
                    assertFalse(tenant != null && tenant == mien, "detenteur refuse sur son propre BL");
                    Signal montre = base.get(b);
                    assertFalse(montre == mien, "refuse a cause de lui-meme");
                    assertEquals(tenant == null ? base.stream().filter(s -> s != mien).findFirst().get() : tenant,
                            montre, "le 409 montre le detenteur, sinon le plus ancien");
                }
            }
            assertTrue(base.stream().filter(s -> s.reserve).count() <= 1, "deux detenteurs");
        }
        assertTrue(accordees > 10_000 && refusees > 10_000, accordees + " / " + refusees);
    }

    @Test
    void ecritureRefuseeSeulementAUnAutreCouple() {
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
            } else if (!tenant.equals(u)) {
                assertTrue(refus, "autre utilisateur");
            } else if (corps != null && !corps.isBlank()) {
                assertEquals(!corps.equalsIgnoreCase(appTenant), refus, "appareil du corps");
            } else if (entete == null || entete.length() != 64 || appTenant.length() != 64) {
                assertFalse(refus, "appareil non comparable : jamais bloque sur son propre BL");
            } else {
                assertEquals(!entete.equalsIgnoreCase(appTenant), refus, "appareil de l'en-tete");
            }
        }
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
