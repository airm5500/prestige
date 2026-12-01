package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * J30-3 (journaux de la capitale du 30/11) : l'alerte POOL_ATTENTE disait « le pool est plein, agrandir max-pool-size »
 * apres 50 071 ms, alors que les compteurs du meme releve montraient 1 connexion utilisee, 3 libres et personne en
 * file. Deux erreurs :
 * <ul>
 * <li>un ECHEC d'obtention (base injoignable, poste bloque par MariaDB, mot de passe perdu par le pool) etait compte
 * comme une attente ; un echec rapide (reglage J30-2 : aucun essai) ne donnait meme plus d'alerte du tout ;</li>
 * <li>une attente avec des places libres et une file vide n'est pas une saturation du pool : c'est la creation de la
 * connexion (reseau, base) qui est lente.</li>
 * </ul>
 */
class PoolEchecCoherenceTest {

    private static Map<String, Object> stats(int utilisees, int libres, int file) {
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("numconnused", String.valueOf(utilisees));
        s.put("numconnfree", String.valueOf(libres));
        s.put("waitqueuelength", String.valueOf(file));
        return s;
    }

    private static final String MOT_DE_PASSE = "java.sql.SQLException: Error in allocating a connection. Cause:"
            + " No password credential found";
    private static final String BLOQUE = "java.sql.SQLException: Erreur lors de l'allocation d'une connexion. Cause :"
            + " Connection could not be allocated because: null,  message from server: \"Host '192.168.1.20' is blocked"
            + " because of many connection errors; unblock with 'mariadb-admin flush-hosts'\"";
    private static final String REFUSEE = "java.sql.SQLNonTransientConnectionException: Socket fail to connect to"
            + " host:address=(host=192.168.1.10)(port=3306)(type=primary). Connection refused: connect";
    private static final String ACCES = "java.sql.SQLInvalidAuthorizationSpecException: Access denied for user"
            + " 'prestige'@'192.168.1.20' (using password: YES)";
    private static final String PLEIN = "java.sql.SQLException: Error in allocating a connection. Cause: In-use"
            + " connections equal max-pool-size and expired max-wait-time. Cannot allocate more connections.";

    /** Le releve de la capitale : 50 s, 1 utilisee, 3 libres, file vide. */
    @Test
    void attenteAvecPlacesLibresNEstPasUnPoolPlein() {
        SupportPoolMonitor.Alerte a = SupportPoolMonitor.evaluerAttente(50_071, 2000, stats(1, 3, 0));
        assertNotNull(a);
        assertFalse(a.detail.contains("max-pool-size"), a.detail);
        assertFalse(a.message.contains("pool de connexions fait attendre"), a.message);
        assertEquals("BASE_CONNEXION_LENTE", a.code);
        assertTrue(a.detail.contains("50071 ms") && a.detail.contains("numconnfree = 3"), a.detail);
    }

    /** Pool vraiment plein : l'alerte d'avant, inchangee. */
    @Test
    void poolReellementPlein() {
        SupportPoolMonitor.Alerte a = SupportPoolMonitor.evaluerAttente(4500, 2000, stats(32, 0, 7));
        assertEquals("POOL_ATTENTE", a.code);
        assertTrue(a.detail.contains("max-pool-size"), a.detail);
        a = SupportPoolMonitor.evaluerAttente(4500, 2000, PLEIN, stats(32, 0, 7));
        assertEquals("POOL_ATTENTE", a.code);
        assertTrue(a.detail.contains("max-pool-size"), a.detail);
    }

    @Test
    void echecsClassesParCause() {
        Object[][] cas = { { MOT_DE_PASSE, "POOL_SANS_MOT_DE_PASSE", "redémarrer" },
                { BLOQUE, "BASE_BLOQUEE", "FLUSH HOSTS" }, { REFUSEE, "BASE_INJOIGNABLE", "MariaDB" },
                { ACCES, "BASE_ACCES_REFUSE", "mot de passe" },
                { "java.lang.IllegalStateException: autre", "POOL_ECHEC", "autre" } };
        for (Object[] c : cas) {
            /* echec rapide (aucun essai, reglage J30-2) comme echec lent : l'alerte part, avec la bonne cause */
            for (long ms : new long[] { 9, 60_000 }) {
                SupportPoolMonitor.Alerte a = SupportPoolMonitor.evaluerAttente(ms, 2000, (String) c[0],
                        stats(1, 3, 0));
                assertNotNull(a, c[1] + " " + ms);
                assertEquals(c[1], a.code, (String) c[0]);
                assertEquals(dal.ApplicationEvent.NIVEAU_ERROR, a.niveau);
                assertTrue(a.detail.toLowerCase().contains(((String) c[2]).toLowerCase()), a.detail);
                assertFalse(a.detail.contains("max-pool-size"), a.detail);
            }
        }
    }

    /**
     * Reparation automatique (ecran Stabilite du serveur, tuile « Pool de connexions », et alerte du vidage) : la cause
     * de l'echec est dite ; « connexions mortes » seulement quand rien de plus precis n'est connu.
     */
    @Test
    void reparationAutomatiqueDitLaCause() {
        assertEquals("", PoolReparation.causeLisible(null));
        assertTrue(PoolReparation.causeLisible(REFUSEE).contains("injoignable"), PoolReparation.causeLisible(REFUSEE));
        assertTrue(PoolReparation.causeLisible(MOT_DE_PASSE).contains("mot de passe"));
        String r = PoolReparation.raisonEchec(MOT_DE_PASSE);
        assertTrue(r.contains("Redémarrer") && !r.contains("connexions mortes"), r);
        r = PoolReparation.raisonEchec(BLOQUE);
        assertTrue(r.contains("FLUSH HOSTS") && !r.contains("connexions mortes") && !r.contains(". null Erreur"), r);
        assertTrue(PoolReparation.raisonEchec(null).contains("connexions mortes"));
        r = PoolReparation.raisonEchec("java.sql.SQLException: Connection reset");
        assertTrue(r.contains("connexions mortes") && r.contains("Connection reset"), r);
    }

    /** Indice lu dans la fin du server.log au redemarrage : meme regle que le diagnostic (CauseArret). */
    @Test
    void indiceDuJournalAuRedemarrage() {
        String injoignable = "GenericJDBCException: Unable to acquire JDBC Connection";
        assertTrue(SupportWatchdog.detecterSigne(MOT_DE_PASSE + "\n" + injoignable).contains("mot de passe"));
        assertTrue(SupportWatchdog.detecterSigne(BLOQUE + "\n" + injoignable).contains("FLUSH HOSTS"));
        assertFalse(SupportWatchdog.detecterSigne(injoignable).contains("sature"));
        assertTrue(SupportWatchdog.detecterSigne(PLEIN + "\n" + injoignable).contains("sature"));
        assertTrue(SupportWatchdog.detecterSigne("Too many connections").contains("sature"));
        assertTrue(SupportWatchdog.detecterSigne("java.lang.OutOfMemoryError").contains("OutOfMemoryError"));
        assertNull(SupportWatchdog.detecterSigne("rien"));
    }

    /**
     * 20 000 mesures tirees au hasard (graine fixe) : duree, seuil, echec ou non et sa cause, compteurs presents ou
     * absents.
     * <ul>
     * <li>un echec alerte toujours, quelle que soit sa duree, et jamais en POOL_ATTENTE sauf « max-pool-size » ;</li>
     * <li>sans echec, rien sous le seuil ; au-dela, POOL_ATTENTE seulement si les compteurs ne montrent pas de place
     * libre avec une file vide ;</li>
     * <li>le conseil « max-pool-size » n'apparait que dans POOL_ATTENTE ; la duree mesuree figure dans le detail.</li>
     * </ul>
     */
    @Test
    void mesuresAuHasard() {
        String[] erreurs = { null, null, null, MOT_DE_PASSE, BLOQUE, REFUSEE, ACCES, PLEIN };
        Random r = new Random(30_031L);
        int alertes = 0, plein = 0, lentes = 0, echecs = 0;
        for (int i = 0; i < 20_000; i++) {
            long ms = r.nextInt(10) == 0 ? -1 : (long) r.nextInt(80_000);
            int seuil = 500 + r.nextInt(4000);
            String erreur = erreurs[r.nextInt(erreurs.length)];
            int libres = r.nextInt(4), file = r.nextInt(3) == 0 ? r.nextInt(9) : 0;
            Map<String, Object> s = r.nextInt(5) == 0 ? new LinkedHashMap<>() : stats(r.nextInt(33), libres, file);
            SupportPoolMonitor.Alerte a = SupportPoolMonitor.evaluerAttente(ms, seuil, erreur, s);
            if (ms < 0) {
                assertNull(a, "cas " + i);
                continue;
            }
            if (erreur != null) {
                echecs++;
                assertNotNull(a, "cas " + i);
                assertEquals(erreur == PLEIN, "POOL_ATTENTE".equals(a.code), "cas " + i + " " + a.code);
            } else if (ms < seuil) {
                assertNull(a, "cas " + i);
                continue;
            } else {
                boolean placeLibre = s.containsKey("numconnfree") && libres > 0 && file == 0;
                assertEquals(placeLibre ? "BASE_CONNEXION_LENTE" : "POOL_ATTENTE", a.code, "cas " + i);
                if (placeLibre) {
                    lentes++;
                }
            }
            alertes++;
            if ("POOL_ATTENTE".equals(a.code)) {
                plein++;
            }
            assertEquals("POOL_ATTENTE".equals(a.code), a.detail.contains("max-pool-size"), "cas " + i);
            assertTrue(a.detail.contains(ms + " ms"), "cas " + i);
        }
        assertTrue(alertes > 5000 && plein > 1000 && lentes > 500 && echecs > 5000,
                alertes + " / " + plein + " / " + lentes + " / " + echecs);
    }
}
