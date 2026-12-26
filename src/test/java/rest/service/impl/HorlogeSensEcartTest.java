package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TParameters;
import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import javax.persistence.EntityManager;
import javax.persistence.Query;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import util.horloge.DatesFutures;
import util.horloge.DecisionHorloge;
import util.horloge.DecisionHorloge.Cause;
import util.horloge.MesureSimulee;
import util.horloge.ReferenceTemps;
import util.horloge.SuiviHorloge;

/**
 * Constat du 26/12 (campagne jouée après minuit) : l'écart mesuré par {@link ReferenceTemps} est « serveur moins
 * Internet », la décision ({@link DecisionHorloge}) attend « Internet moins serveur », et la veille le transmettait
 * sans changer le signe. L'erreur de l'horloge était doublée au lieu d'être corrigée : serveur en retard de 51 s, heure
 * retenue en retard de 1 min 43 s ; à 00:00:45 un BL daté du jour était refusé « dans le futur ».
 * <p>
 * Toute la chaîne est jouée : mesure, entrée de la décision, heure retenue, date réelle, heure enregistrée en base,
 * messages de l'écran.
 */
class HorlogeSensEcartTest {

    private static final long GRAINE = 20261226L;
    private static final int CAS = 5000;
    private static final long S = 1000L, MIN = 60 * S, H = 60 * MIN, J = 24 * H;

    private final Map<String, String> parametres = new HashMap<>();
    private Object[] repere = new Object[3];
    /** écritures : requête et paramètres */
    private final List<Map<Integer, Object>> estimationsEcrites = new ArrayList<>();
    private final List<Map<Integer, Object>> ouverturesEcrites = new ArrayList<>();

    @AfterEach
    void retirer() {
        System.clearProperty(HorlogeVeille.PROPRIETE_ESSAIS);
        MesureSimulee.retirer();
    }

    private Query requete(String sql) {
        Map<Integer, Object> p = new HashMap<>();
        return (Query) Proxy.newProxyInstance(getClass().getClassLoader(), new Class<?>[] { Query.class },
                (proxy, m, a) -> {
                    switch (m.getName()) {
                    case "setParameter":
                        p.put((Integer) a[0], a[1]);
                        return proxy;
                    case "getResultList":
                        return Collections.singletonList(repere);
                    case "getSingleResult":
                        return 0L;
                    case "executeUpdate":
                        if (sql.startsWith("UPDATE horloge_repere SET estimation_ms")) {
                            estimationsEcrites.add(p);
                        } else if (sql.startsWith("UPDATE horloge_repere SET regularisation = ?1")) {
                            ouverturesEcrites.add(p);
                        }
                        return 1;
                    default:
                        throw new UnsupportedOperationException(m.getName());
                    }
                });
    }

    private EntityManager base() {
        return (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class<?>[] { EntityManager.class }, (proxy, m, a) -> {
                    switch (m.getName()) {
                    case "find":
                        String v = parametres.get(String.valueOf(a[1]));
                        if (v == null) {
                            return null;
                        }
                        TParameters t = new TParameters();
                        t.setStrVALUE(v);
                        return t;
                    case "createNativeQuery":
                        return requete((String) a[0]);
                    default:
                        throw new UnsupportedOperationException(m.getName());
                    }
                });
    }

    private static void poser(Object cible, String champ, Object valeur) {
        try {
            Field f = cible.getClass().getDeclaredField(champ);
            f.setAccessible(true);
            f.set(cible, valeur);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException(e);
        }
    }

    private HorlogeVeille veille() {
        HorlogeVeille v = new HorlogeVeille();
        poser(v, "em", base());
        return v;
    }

    private static LocalDateTime local(long ms) {
        return LocalDateTime.ofInstant(Instant.ofEpochMilli(ms), ZoneId.systemDefault());
    }

    private static long ms(LocalDateTime l) {
        return l.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
    }

    /** L'heure lue pendant l'appel, corrigée de l'avance d'Internet, encadre l'heure réelle rendue. */
    private void heureReelleJuste(long avanceInternetMs, String cas) {
        MesureSimulee.internetEnAvanceDe(avanceInternetMs);
        HorlogeVeille v = veille();
        long avant = System.currentTimeMillis();
        long reel = ms(v.maintenantReel());
        long apres = System.currentTimeMillis();
        assertTrue(reel >= avant + avanceInternetMs && reel <= apres + avanceInternetMs,
                cas + " : heure réelle fausse de " + (reel - avant - avanceInternetMs) + " ms (Internet en avance de "
                        + avanceInternetMs + " ms)");
    }

    @Test
    void serveurEnRetardDe51Secondes() {
        heureReelleJuste(51_300, "serveur en retard");
    }

    @Test
    void serveurEnAvanceDe51Secondes() {
        heureReelleJuste(-51_300, "serveur en avance");
    }

    @Test
    void serveurALHeure() {
        heureReelleJuste(0, "serveur à l'heure");
    }

    /** L'heure enregistrée en base (horloge_repere.estimation_ms) est la même que celle rendue aux écrans. */
    @Test
    void lHeureEnregistreeEnBaseEstCelleDInternet() {
        for (long avance : new long[] { 51_300, -51_300, 20 * MIN, -20 * MIN, 3 * H, -3 * H }) {
            estimationsEcrites.clear();
            MesureSimulee.internetEnAvanceDe(avance);
            HorlogeVeille v = veille();
            long avant = System.currentTimeMillis();
            v.veiller();
            long apres = System.currentTimeMillis();
            assertEquals(1, estimationsEcrites.size());
            long ecrite = (Long) estimationsEcrites.get(0).get(1);
            assertTrue(ecrite >= avant + avance && ecrite <= apres + avance,
                    "avance " + avance + " : écart " + (ecrite - avant - avance));
        }
    }

    private static long avanceTiree(Random r) {
        switch (r.nextInt(5)) {
        case 0:
            return r.nextInt(240_001) - 120_000L; // ± 2 min, à la milliseconde
        case 1:
            return (r.nextInt(121) - 60) * MIN + (r.nextInt(3) - 1) * S; // autour du seuil de 30 min
        case 2:
            return (r.nextInt(481) - 240) * H; // ± 10 jours
        case 3:
            return (long) ((r.nextDouble() - 0.5) * 2 * 170 * 365) * J; // ± 170 ans (horloge en 2189)
        default:
            return r.nextInt(2 * 86_400_000) - 86_400_000L; // ± 1 jour, à la milliseconde
        }
    }

    /**
     * Cohérence (graine fixe) : pour tout écart, positif, nul ou négatif, heure retenue = heure d'Internet ; sens de la
     * décision = sens de la mesure affichée par l'écran ; blocage au-delà de 30 minutes, dans les deux sens.
     */
    @Test
    void heureRetenueEgaleHeureDInternetPourToutEcart() {
        Random r = new Random(GRAINE);
        HorlogeVeille v = veille();
        int retards = 0, avances = 0, bloques = 0;
        for (int i = 0; i < CAS; i++) {
            long avance = avanceTiree(r);
            ReferenceTemps.Mesure m = MesureSimulee.internetEnAvanceDe(avance);
            DecisionHorloge.Entree e = v.entree(new Object[3]);
            Long stockee = r.nextInt(4) == 0 ? null : e.maintenantMs + avanceTiree(r);
            SuiviHorloge.Passage p = new SuiviHorloge().passer(e, 0, stockee);
            String cas = "cas " + i + " : Internet en avance de " + avance + " ms";
            assertEquals(Long.valueOf(e.maintenantMs + avance), p.estimationMs, cas);
            assertEquals(Long.valueOf(-m.ecartMs), e.ecartInternetMs, cas);
            assertEquals(Math.abs(avance) > 30 * MIN, p.resultat.causes.contains(Cause.ECART), cas);
            retards += avance > 0 ? 1 : 0;
            avances += avance < 0 ? 1 : 0;
            bloques += p.resultat.bloque ? 1 : 0;
        }
        assertTrue(retards > CAS / 3 && avances > CAS / 3 && bloques > CAS / 5 && bloques < CAS * 4 / 5,
                retards + " / " + avances + " / " + bloques);
    }

    /**
     * Paramètres d'essai : ils dérèglent l'horloge simulée, jamais l'heure d'Internet. KEY_HORLOGE_ESSAI_MURALE_MIN
     * avance le serveur ; KEY_HORLOGE_ESSAI_DECALAGE (secondes) met le serveur en avance s'il est positif, comme dans
     * l'écran (HorlogeService).
     */
    @Test
    void parametresDEssaiDansLeMemeSensQueLaMesure() {
        System.setProperty(HorlogeVeille.PROPRIETE_ESSAIS, "true");
        Random r = new Random(GRAINE + 1);
        HorlogeVeille v = veille();
        for (int i = 0; i < CAS / 5; i++) {
            long avance = r.nextInt(240_001) - 120_000L;
            int murale = r.nextInt(3) == 0 ? 0 : r.nextInt(4001) - 2000,
                    decalage = r.nextInt(3) == 0 ? 0 : r.nextInt(7201) - 3600;
            parametres.put(HorlogeVeille.CLE_ESSAI_MURALE, String.valueOf(murale));
            parametres.put(HorlogeVeille.CLE_ESSAI_DECALAGE, String.valueOf(decalage));
            v.oublier();
            MesureSimulee.internetEnAvanceDe(avance);
            long avant = System.currentTimeMillis();
            DecisionHorloge.Entree e = v.entree(new Object[3]);
            long apres = System.currentTimeMillis();
            long retenue = DecisionHorloge.decider(e).estimationRetenueMs;
            String cas = "cas " + i + " : avance " + avance + ", murale " + murale + " min, décalage " + decalage
                    + " s";
            assertTrue(e.maintenantMs >= avant + murale * MIN && e.maintenantMs <= apres + murale * MIN, cas);
            assertTrue(retenue >= avant + avance - decalage * S && retenue <= apres + avance - decalage * S, cas);
        }
    }

    /** Sens affiché : la ligne « ECART » de l'écran et le message de blocage disent la même chose. */
    @Test
    void lEcranEtLeBlocageDisentLeMemeSens() {
        for (long avance : new long[] { 45 * MIN, -45 * MIN, 5 * H, -5 * H, 3 * J, -3 * J }) {
            MesureSimulee.internetEnAvanceDe(avance);
            HorlogeService s = new HorlogeService();
            poser(s, "em", base());
            poser(s, "veille", veille());
            JSONObject etat = s.etat();
            String sens = avance > 0 ? "en retard de " : "en avance de ";
            assertEquals(-avance / S, etat.getLong("ecartSecondes"));
            JSONArray an = etat.getJSONArray("anomalies"), me = etat.getJSONObject("blocage").getJSONArray("messages");
            String ecran = null;
            for (int i = 0; i < an.length(); i++) {
                if ("ECART".equals(an.getJSONObject(i).getString("code"))) {
                    ecran = an.getJSONObject(i).getString("message");
                }
            }
            assertNotNull(ecran);
            assertTrue(ecran.contains(sens), ecran);
            assertEquals(1, me.length());
            assertTrue(me.getString(0).contains(sens), "écran : " + ecran + " ; blocage : " + me.getString(0));
            /* même durée dans les deux messages */
            String duree = ecran.substring(ecran.indexOf(sens) + sens.length(), ecran.indexOf(" sur l'heure"));
            assertTrue(me.getString(0).contains(sens + duree + " sur l'heure"), ecran + " ; " + me.getString(0));
        }
    }

    /** Autour de minuit : un document daté du jour réel est accepté, celui du lendemain réel est refusé. */
    @Test
    void autourDeMinuit() {
        LocalDate jour = LocalDate.of(2026, 12, 26);
        /* heure du serveur, avance d'Internet (s), jour réel attendu */
        Object[][] cas = { { jour.atTime(0, 0, 45), 51L, jour }, // constat du 26/12
                { jour.atTime(0, 0, 10), 0L, jour }, { jour.minusDays(1).atTime(23, 59, 30), 51L, jour },
                { jour.minusDays(1).atTime(23, 59, 0), 51L, jour.minusDays(1) },
                { jour.atTime(0, 0, 45), -51L, jour.minusDays(1) }, { jour.atTime(0, 0, 51), -51L, jour },
                { jour.minusDays(1).atTime(23, 59, 30), -51L, jour.minusDays(1) },
                { jour.minusDays(1).atTime(23, 59, 9), 51L, jour } };
        HorlogeVeille v = veille();
        for (Object[] c : cas) {
            verifierMinuit(v, (LocalDateTime) c[0], (Long) c[1] * S, (LocalDate) c[2]);
        }
        Random r = new Random(GRAINE + 2);
        for (int i = 0; i < CAS / 5; i++) {
            LocalDateTime serveur = jour.atStartOfDay().plusSeconds(r.nextInt(3601) - 1800);
            long avance = (r.nextInt(3601) - 1800) * S;
            verifierMinuit(v, serveur, avance, serveur.plusSeconds(avance / S).toLocalDate());
        }
    }

    private void verifierMinuit(HorlogeVeille v, LocalDateTime serveur, long avance, LocalDate jourReel) {
        MesureSimulee.internetEnAvanceDe(avance);
        DecisionHorloge.Entree e = v.entree(new Object[3]);
        e.maintenantMs = ms(serveur); // l'écart est relatif : seule l'heure du serveur est placée autour de minuit
        LocalDateTime reel = local(new SuiviHorloge().passer(e, 0, null).estimationMs);
        String cas = "serveur " + serveur + ", Internet en avance de " + avance / S + " s, retenu " + reel;
        assertEquals(serveur.plusSeconds(avance / S), reel, cas);
        assertNull(DatesFutures.refusJour(jourReel, reel.toLocalDate(), "livraison"), cas);
        assertNotNull(DatesFutures.refusJour(jourReel.plusDays(1), reel.toLocalDate(), "livraison"), cas);
        assertNull(DatesFutures.refusInstant(reel, reel, "vente"), cas);
        assertNotNull(DatesFutures.refusInstant(jourReel.plusDays(1).atTime(LocalTime.MIN), reel, "vente"), cas);
    }

    /**
     * Régularisation à date passée : elle ne couvre qu'un serveur en retard (jusqu'à 7 jours), et son délai de 24 h
     * court en heure réelle. Avec le signe inversé, c'était le contraire : le retard restait bloqué et l'avance
     * passait.
     */
    @Test
    void laRegularisationCouvreLeRetardJamaisLAvance() {
        for (long ecart : new long[] { 2 * H, 2 * J, 7 * J - MIN }) {
            for (int sens : new int[] { 1, -1 }) {
                long avance = sens * ecart, reel = System.currentTimeMillis() + avance;
                MesureSimulee.internetEnAvanceDe(avance);
                repere = new Object[] { null, 1, reel - 23 * H };
                DecisionHorloge.Resultat r = veille().etatActuel().resultat;
                assertTrue(r.regularisationEnCours, "ouverte depuis 23 h réelles : en cours, avance " + avance);
                assertEquals(sens < 0, r.bloque, "avance d'Internet " + avance + " : " + r.causes);
                repere = new Object[] { null, 1, reel - 25 * H };
                r = veille().etatActuel().resultat;
                assertTrue(r.regularisationExpiree, "ouverte depuis 25 h réelles : expirée, avance " + avance);
                assertTrue(r.bloque);
            }
        }
    }

    /** L'ouverture de la régularisation est datée de l'heure d'Internet. */
    @Test
    void lOuvertureDeLaRegularisationEstDateeDeLHeureReelle() {
        for (long avance : new long[] { 2 * J, -2 * J, 51_300 }) {
            ouverturesEcrites.clear();
            MesureSimulee.internetEnAvanceDe(avance);
            long avant = System.currentTimeMillis();
            veille().regulariser(true, "essai", "poste", "profil : essai");
            long apres = System.currentTimeMillis();
            long o = (Long) ouverturesEcrites.get(0).get(2);
            assertTrue(o >= avant + avance && o <= apres + avance, "avance " + avance + " : " + (o - avant - avance));
        }
    }

    /**
     * Internet coupé après une mesure : horloge remise à l'heure, aucun faux blocage (l'erreur doublée en créait un).
     */
    @Test
    void horlogeRemiseALHeureSansInternetApresUnRetardDe20Minutes() {
        MesureSimulee.internetEnAvanceDe(20 * MIN);
        SuiviHorloge s = new SuiviHorloge();
        DecisionHorloge.Entree e = veille().entree(new Object[3]);
        long serveur = e.maintenantMs;
        assertFalse(s.passer(e, 0, null).resultat.bloque);
        DecisionHorloge.Entree f = new DecisionHorloge.Entree();
        f.maintenantMs = serveur + 20 * MIN + MIN; // remise à l'heure, une minute plus tard
        SuiviHorloge.Passage p = s.passer(f, MIN * 1_000_000L, null);
        assertFalse(p.resultat.bloque, String.valueOf(p.resultat.causes));
        assertEquals(Long.valueOf(f.maintenantMs), p.estimationMs);
    }
}
