package job;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import job.PoolReparation.Action;
import org.junit.jupiter.api.Test;

/**
 * Journal du support de capitale, 07/12 (defaut C) : l'alerte « Pool de connexions irreparable : redemarrer le serveur
 * » ne sortait jamais pendant un incident qui dure.
 * <p>
 * Le test rejoue minute par minute la boucle de {@link PoolReparation#verifier()} (compte des echecs, decision, vidage
 * qui echoue, vidages de l'heure) et compte les alertes notees. Regles : dans un incident, chaque alerte (base
 * injoignable, pool irreparable) sort une fois et une seule, la premiere fois que son action apparait ; un nouvel
 * incident, apres le retour du pool, la fait ressortir. Milliers d'incidents tires au hasard, graine fixe.
 */
class PoolAlerteCoherenceTest {

    /** Une minute : pool en etat ou non, base joignable ou non. */
    static final class Minute {
        final boolean poolOk, base;

        Minute(boolean poolOk, boolean base) {
            this.poolOk = poolOk;
            this.base = base;
        }
    }

    interface Regle {
        boolean alerter(Action a, int echecs, Set<Action> deja);
    }

    /** Regle actuelle du code. */
    static final Regle ACTUELLE = PoolReparation::alerter;
    /** Regle d'avant le 07/12 : seulement quand le compte des echecs vaut exactement 2. */
    static final Regle ANCIENNE = (a, echecs, deja) -> echecs == PoolReparation.ECHECS_AVANT_REPARATION;

    /** Alertes notees (dans l'ordre) en rejouant la boucle de verifier() ; un vidage n'a jamais d'effet. */
    static List<Action> rejouer(List<Minute> minutes, Regle regle) {
        List<Action> notees = new ArrayList<>();
        Set<Action> deja = EnumSet.noneOf(Action.class);
        List<Integer> reparations = new ArrayList<>();
        int echecs = 0;
        for (int m = 0; m < minutes.size(); m++) {
            Minute x = minutes.get(m);
            echecs = x.poolOk ? 0 : echecs + 1;
            if (x.poolOk) {
                deja.clear();
            }
            final int maintenant = m;
            reparations.removeIf(t -> maintenant - t >= 60);
            Action a = PoolReparation.decider(x.poolOk, x.poolOk || x.base, echecs, reparations.size(), true);
            if ((a == Action.ATTENDRE_LA_BASE || a == Action.TROP_DE_REPARATIONS) && regle.alerter(a, echecs, deja)) {
                notees.add(a);
            }
            if (a == Action.VIDER_LE_POOL) {
                reparations.add(m);
            }
        }
        return notees;
    }

    static List<Minute> incident(int sain, int poolSeul, int sansBase, int fin) {
        List<Minute> l = new ArrayList<>();
        for (int i = 0; i < sain; i++) {
            l.add(new Minute(true, true));
        }
        for (int i = 0; i < poolSeul; i++) {
            l.add(new Minute(false, true));
        }
        for (int i = 0; i < sansBase; i++) {
            l.add(new Minute(false, false));
        }
        for (int i = 0; i < fin; i++) {
            l.add(new Minute(true, true));
        }
        return l;
    }

    @Test
    void incidentDeCapitaleLePoolIrreparableEstSignaleUneFois() {
        /* 07/12, 11:03 -> 11:14 : le port de MariaDB repond, le pool refuse, trois vidages echouent */
        List<Minute> capitale = incident(2, 11, 0, 3);
        assertEquals(List.of(Action.TROP_DE_REPARATIONS), rejouer(capitale, ACTUELLE));
        /* l'ancienne regle ne disait rien : c'est le defaut constate */
        assertEquals(List.of(), rejouer(capitale, ANCIENNE));
    }

    @Test
    void baseQuiDevientInjoignableEnCoursDIncidentEstSignalee() {
        List<Minute> l = incident(1, 3, 4, 1); // deux vidages echoues, puis la base ne repond plus
        assertEquals(List.of(Action.ATTENDRE_LA_BASE), rejouer(l, ACTUELLE));
        assertEquals(List.of(), rejouer(l, ANCIENNE));
    }

    @Test
    void casDejaBienTraitesInchanges() {
        /* base injoignable des le debut : une alerte, comme avant */
        List<Minute> l = incident(1, 0, 6, 1);
        assertEquals(List.of(Action.ATTENDRE_LA_BASE), rejouer(l, ACTUELLE));
        assertEquals(rejouer(l, ANCIENNE), rejouer(l, ACTUELLE));
        /* echec isole puis retour : aucune alerte */
        assertEquals(List.of(), rejouer(incident(1, 1, 0, 2), ACTUELLE));
        /* pool repare au premier vidage (2 minutes d'echec) : aucune alerte */
        assertEquals(List.of(), rejouer(incident(1, 2, 0, 2), ACTUELLE));
    }

    /** Minutes (index) ou une alerte est notee. */
    static List<Integer> minutesDAlerte(List<Minute> minutes, Regle regle) {
        List<Integer> l = new ArrayList<>();
        Set<Action> deja = EnumSet.noneOf(Action.class);
        List<Integer> reparations = new ArrayList<>();
        int echecs = 0;
        for (int m = 0; m < minutes.size(); m++) {
            Minute x = minutes.get(m);
            echecs = x.poolOk ? 0 : echecs + 1;
            if (x.poolOk) {
                deja.clear();
            }
            final int maintenant = m;
            reparations.removeIf(t -> maintenant - t >= 60);
            Action a = PoolReparation.decider(x.poolOk, x.poolOk || x.base, echecs, reparations.size(), true);
            if ((a == Action.ATTENDRE_LA_BASE || a == Action.TROP_DE_REPARATIONS) && regle.alerter(a, echecs, deja)) {
                l.add(m);
            }
            if (a == Action.VIDER_LE_POOL) {
                reparations.add(m);
            }
        }
        return l;
    }

    /**
     * Contre-verification Codex du 08/12 (point 1) : une seule minute sans base (MariaDB qui redemarre) ne doit pas
     * annoncer « ventes impossibles » ; l'alerte sort au 2e echec consecutif, comme avant le 07/12.
     */
    @Test
    void baseInjoignableUneSeuleMinuteSansAlerte() {
        assertEquals(List.of(), rejouer(incident(1, 0, 1, 2), ACTUELLE));
        assertEquals(List.of(), rejouer(incident(1, 0, 1, 2), ANCIENNE));
        /* deux minutes sans base : alerte a la 2e minute (index 2), pas a la 1re */
        assertEquals(List.of(2), minutesDAlerte(incident(1, 0, 3, 1), ACTUELLE));
        assertEquals(minutesDAlerte(incident(1, 0, 3, 1), ANCIENNE), minutesDAlerte(incident(1, 0, 3, 1), ACTUELLE));
        /* la base tombe apres plusieurs echecs du pool : alerte des la transition (minute 4) */
        assertEquals(List.of(4), minutesDAlerte(incident(1, 3, 2, 1), ACTUELLE));
    }

    @Test
    void deuxIncidentsSepares() {
        List<Minute> l = incident(1, 8, 0, 2);
        l.addAll(incident(0, 0, 3, 1));
        assertEquals(List.of(Action.TROP_DE_REPARATIONS, Action.ATTENDRE_LA_BASE), rejouer(l, ACTUELLE));
    }

    @Test
    void reglesSurDesMilliersDIncidents() {
        Random r = new Random(20261207L);
        int avecIrreparable = 0, ancienneMuette = 0;
        for (int n = 0; n < 20_000; n++) {
            List<Minute> l = new ArrayList<>();
            int longueur = 1 + r.nextInt(120);
            boolean ok = r.nextBoolean(), base = true;
            for (int i = 0; i < longueur; i++) {
                if (r.nextInt(8) == 0) {
                    ok = !ok;
                }
                if (r.nextInt(6) == 0) {
                    base = !base;
                }
                l.add(new Minute(ok, base));
            }
            List<Action> notees = rejouer(l, ACTUELLE);
            /*
             * Oracle par incident (suite de minutes ou le pool ne sert pas) : l'action de chaque minute est celle de
             * decider() ; chaque action d'alerte rencontree dans l'incident donne UNE alerte, a sa premiere apparition.
             */
            List<Action> attendu = new ArrayList<>();
            List<Action> actions = actionsParMinute(l);
            Set<Action> incident = EnumSet.noneOf(Action.class);
            for (int i = 0; i < l.size(); i++) {
                if (l.get(i).poolOk) {
                    incident.clear();
                    continue;
                }
                Action a = actions.get(i);
                if ((a == Action.ATTENDRE_LA_BASE || a == Action.TROP_DE_REPARATIONS)
                        && echecsAvant(l, i) >= PoolReparation.ECHECS_AVANT_REPARATION && incident.add(a)) {
                    attendu.add(a);
                }
            }
            assertEquals(attendu, notees, "incident n° " + n);
            if (actions.contains(Action.TROP_DE_REPARATIONS)) {
                avecIrreparable++;
                ancienneMuette += rejouer(l, ANCIENNE).contains(Action.TROP_DE_REPARATIONS) ? 0 : 1;
            }
        }
        /*
         * le jeu couvre bien des incidents qui durent ; l'ancienne regle ne signalait le pool irreparable que si trois
         * vidages d'un incident precedent (dans l'heure) tombaient sur le 2e echec : elle restait muette sur des
         * milliers de suites
         */
        org.junit.jupiter.api.Assertions.assertTrue(avecIrreparable > 1000, "incidents longs : " + avecIrreparable);
        org.junit.jupiter.api.Assertions.assertTrue(ancienneMuette > 1000,
                "ancienne regle muette sur " + ancienneMuette + " / " + avecIrreparable);
    }

    /** Echecs consecutifs du pool a la minute i (incluse). */
    static int echecsAvant(List<Minute> l, int i) {
        int n = 0;
        for (int k = i; k >= 0 && !l.get(k).poolOk; k--) {
            n++;
        }
        return n;
    }

    /** Action de decider() pour chaque minute (meme suite d'echecs et de vidages que verifier()). */
    static List<Action> actionsParMinute(List<Minute> minutes) {
        List<Action> l = new ArrayList<>();
        List<Integer> reparations = new ArrayList<>();
        int echecs = 0;
        for (int m = 0; m < minutes.size(); m++) {
            Minute x = minutes.get(m);
            echecs = x.poolOk ? 0 : echecs + 1;
            final int t = m;
            reparations.removeIf(v -> t - v >= 60);
            Action a = PoolReparation.decider(x.poolOk, x.poolOk || x.base, echecs, reparations.size(), true);
            if (a == Action.VIDER_LE_POOL) {
                reparations.add(m);
            }
            l.add(a);
        }
        return l;
    }
}
