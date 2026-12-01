package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.service.impl.serveur.CauseArret.Code;
import rest.service.impl.serveur.CauseArret.Diagnostic;
import rest.service.impl.serveur.CauseArret.EvenementWindows;
import rest.service.impl.serveur.CauseArret.Indices;

/**
 * J30-3 (journaux de la capitale du 30/11) : diagnostics trompeurs d'un arret du serveur.
 * <ul>
 * <li>CAISSE3, 04:47 : le pool a ete modifie a chaud par le script de reglages ; Payara perd alors le mot de passe («
 * No password credential found ») et chaque requete echoue en « Unable to acquire JDBC Connection ». Le diagnostic
 * disait « Connexions a la base saturees » et conseillait d'agrandir le pool : faux, il fallait redemarrer.</li>
 * <li>CAISSE3, 02:16 : « Host ... is blocked because of many connection errors » : MariaDB refuse le poste ; ce n'est
 * pas une saturation, il faut FLUSH HOSTS et relever max_connect_errors.</li>
 * <li>CAISSE2, 07:04 : Windows eteint depuis le menu Demarrer (1074 a 05:04:39, dernier battement 05:04:00) ; le
 * demarrage rapide de Windows n'ecrit pas d'evenement de demarrage : le diagnostic disait « Arret force »
 * (alerte).</li>
 * </ul>
 */
class CauseArretCapitaleTest {

    private static final String PAS_DE_MOT_DE_PASSE = String.join("\n",
            "[2026-11-30T04:44:49.935+0000] [Payara 5.2022.5] [AVERTISSEMENT] [] [javax.enterprise.resource.resourceadapter.com.sun.enterprise.resource.allocator] [[",
            "  RAR5038:Unexpected exception while creating resource for pool laborex_pool. Exception : javax.resource.spi.SecurityException: No password credential found]]",
            "[2026-11-30T04:44:49.935+0000] [Payara 5.2022.5] [ERROR] [] [org.hibernate.engine.jdbc.spi.SqlExceptionHelper] [[",
            "  No password credential found]]",
            "javax.persistence.PersistenceException: org.hibernate.exception.GenericJDBCException: Unable to acquire JDBC Connection");

    private static final String HOTE_BLOQUE = String.join("\n",
            "[2026-11-30T02:16:32.120+0000] [Payara 5.2022.5] [AVERTISSEMENT] [] [javax.enterprise.resource.resourceadapter.com.sun.gjc.spi] [[",
            "Caused by: java.sql.SQLException: null,  message from server: \"Host '192.168.1.20' is blocked because of many connection errors; unblock with 'mariadb-admin flush-hosts'\"",
            "javax.persistence.PersistenceException: org.hibernate.exception.GenericJDBCException: Unable to acquire JDBC Connection");

    private static final String INJOIGNABLE = "javax.persistence.PersistenceException: org.hibernate.exception."
            + "GenericJDBCException: Unable to acquire JDBC Connection\nCaused by: java.sql.SQLNonTransientConnectionException:"
            + " Socket fail to connect to host:address=(host=192.168.1.10)(port=3306)(type=primary). Connection refused";

    private static Indices caisse3() {
        Indices x = new Indices();
        x.dernierSigne = LocalDateTime.of(2026, 11, 30, 4, 46);
        x.redemarrage = LocalDateTime.of(2026, 11, 30, 4, 47, 27);
        x.memoirePct = 31;
        x.disqueLibreMo = 60_000;
        return x;
    }

    @Test
    void poolModifieAChaudNEstPasUneSaturation() {
        Indices x = caisse3();
        x.extraitLog = PAS_DE_MOT_DE_PASSE;
        Diagnostic d = CauseArret.diagnostiquer(x);
        assertNotEquals(Code.BASE_SATUREE, d.code, d.explication);
        assertEquals("POOL_SANS_MOT_DE_PASSE", d.code.name());
        assertTrue(d.conseil.contains("Redémarrer"), d.conseil);
        assertFalse(d.conseil.contains("Agrandir"), d.conseil);
        /* meme avec « Too many connections » plus loin, la cause premiere reste le mot de passe perdu */
        x.extraitLog = PAS_DE_MOT_DE_PASSE + "\nToo many connections";
        assertEquals("POOL_SANS_MOT_DE_PASSE", CauseArret.diagnostiquer(x).code.name());
    }

    @Test
    void posteBloqueParMariadb() {
        Indices x = caisse3();
        x.extraitLog = HOTE_BLOQUE;
        Diagnostic d = CauseArret.diagnostiquer(x);
        assertEquals("BASE_BLOQUEE", d.code.name());
        assertTrue(d.conseil.contains("FLUSH HOSTS") && d.conseil.contains("max_connect_errors"), d.conseil);
    }

    @Test
    void baseInjoignableNEstPasUneSaturation() {
        Indices x = caisse3();
        x.extraitLog = INJOIGNABLE;
        Diagnostic d = CauseArret.diagnostiquer(x);
        assertEquals("BASE_INJOIGNABLE", d.code.name());
        assertFalse(d.conseil.contains("Agrandir"), d.conseil);
        /* MariaDB elle-meme redemarree : c'est la cause, l'echec des connexions n'en est que la suite */
        x.mariadbRedemarree = true;
        assertEquals(Code.MARIADB_ARRETEE, CauseArret.diagnostiquer(x).code);
    }

    @Test
    void vraieSaturationResteUneSaturation() {
        for (String s : new String[] { "Too many connections",
                "RAR5117 : Failed to obtain/create connection from connection pool [ laborex_pool ]. Reason :"
                        + " In-use connections equal max-pool-size and expired max-wait-time. Cannot allocate more connections.",
                "HikariPool-1 - Connection is not available, request timed out after 30000ms." }) {
            Indices x = caisse3();
            x.extraitLog = s + "\nUnable to acquire JDBC Connection";
            Diagnostic d = CauseArret.diagnostiquer(x);
            assertEquals(Code.BASE_SATUREE, d.code, s);
            assertTrue(d.conseil.contains("pool"), d.conseil);
        }
    }

    /** CAISSE2 : Windows eteint depuis le menu Demarrer, demarrage rapide : aucun evenement de demarrage note. */
    private static Indices caisse2() {
        Indices x = new Indices();
        x.dernierSigne = LocalDateTime.of(2026, 11, 30, 5, 4, 0);
        x.redemarrage = LocalDateTime.of(2026, 11, 30, 7, 4, 28);
        x.memoirePct = 27;
        x.disqueLibreMo = 90_000;
        x.windows.add(new EvenementWindows(1074, "User32", LocalDateTime.of(2026, 11, 30, 5, 4, 39),
                "C:\\Windows\\SystemApps\\Microsoft.Windows.StartMenuExperienceHost_cw5n1h2txyewy\\StartMenuExperienceHost.exe"
                        + " (CAISSE2) Autre (non planifié) 0x0 arrêter"));
        return x;
    }

    @Test
    void extinctionSansEvenementDeDemarrage() {
        Diagnostic d = CauseArret.diagnostiquer(caisse2());
        assertEquals(Code.EXTINCTION_MACHINE, d.code, d.explication);
        assertEquals("INFO", d.code.niveau);
        assertTrue(d.explication.contains("1074"), d.explication);
    }

    @Test
    void extinctionPourMisesAJourSansEvenementDeDemarrage() {
        Indices x = caisse2();
        x.windows.set(0, new EvenementWindows(1074, "User32", LocalDateTime.of(2026, 11, 30, 5, 4, 39),
                "C:\\Windows\\servicing\\TrustedInstaller.exe (CAISSE2) Système d'exploitation : Service pack (planifié)"));
        assertEquals(Code.REDEMARRAGE_WINDOWS, CauseArret.diagnostiquer(x).code);
    }

    /** Une demande d'arret bien avant le dernier battement a ete annulee : le serveur a continue de tourner. */
    @Test
    void demandeDArretAnterieureAuDernierBattementNeComptePas() {
        Indices x = caisse2();
        x.windows.set(0, new EvenementWindows(1074, "User32", x.dernierSigne.minusMinutes(4), "explorer.exe"));
        assertEquals(Code.ARRET_FORCE, CauseArret.diagnostiquer(x).code);
    }

    /** Une coupure (41 / 6008) apres la demande d'arret reste une coupure, pas une extinction normale. */
    @Test
    void coupureApresDemandeDArretResteUneAlerte() {
        Indices x = caisse2();
        x.windows.add(
                new EvenementWindows(41, "Microsoft-Windows-Kernel-Power", LocalDateTime.of(2026, 11, 30, 5, 5), ""));
        assertNotEquals("INFO", CauseArret.diagnostiquer(x).code.niveau);
    }

    /**
     * 10 000 jeux d'indices tires au hasard (graine fixe) autour des marqueurs du journal et des evenements Windows :
     * <ul>
     * <li>BASE_SATUREE seulement si le journal porte une vraie marque de saturation, jamais sur le mot de passe perdu
     * ni sur le poste bloque ;</li>
     * <li>un mot de passe perdu n'est jamais conseille en « agrandir le pool » ;</li>
     * <li>une demande d'arret de Windows apres le dernier battement, sans coupure ni erreur plus forte, n'est jamais un
     * ARRET_FORCE ;</li>
     * <li>tout diagnostic a une explication et un conseil.</li>
     * </ul>
     */
    @Test
    void indicesAuHasard() {
        String[] marques = { "No password credential found", "is blocked because of many connection errors",
                "Too many connections", "In-use connections equal max-pool-size", "Connection is not available",
                "Unable to acquire JDBC Connection", "Connection refused", "" };
        Random r = new Random(30_03L);
        int sature = 0, motDePasse = 0, extinction = 0;
        for (int i = 0; i < 10_000; i++) {
            Indices x = caisse3();
            StringBuilder log = new StringBuilder();
            for (String m : marques) {
                if (r.nextInt(4) == 0) {
                    log.append(m).append('\n');
                }
            }
            x.extraitLog = log.toString();
            x.mariadbRedemarree = r.nextInt(6) == 0;
            x.memoirePct = r.nextInt(10) == 0 ? 95 : 40;
            boolean demandeApres = r.nextBoolean(), coupure = r.nextInt(5) == 0, demarrage = r.nextInt(3) == 0;
            if (demandeApres) {
                x.windows.add(new EvenementWindows(r.nextBoolean() ? 1074 : 6006, "User32",
                        x.dernierSigne.plusSeconds(r.nextInt(60)), "explorer.exe"));
            }
            if (coupure) {
                x.windows.add(
                        new EvenementWindows(41, "Microsoft-Windows-Kernel-Power", x.dernierSigne.plusSeconds(70), ""));
            }
            if (demarrage) {
                x.windows.add(new EvenementWindows(6005, "EventLog", x.redemarrage.minusSeconds(30), ""));
            }
            Diagnostic d = CauseArret.diagnostiquer(x);
            String l = x.extraitLog;
            boolean vraieSaturation = l.contains("Too many connections")
                    || l.contains("In-use connections equal max-pool-size")
                    || l.contains("Connection is not available");
            if (d.code == Code.BASE_SATUREE) {
                sature++;
                assertTrue(vraieSaturation, "cas " + i + " : " + l);
                assertFalse(l.contains("No password credential found"), "cas " + i);
                assertFalse(l.contains("is blocked because"), "cas " + i);
            }
            if (l.contains("No password credential found")) {
                motDePasse++;
                assertFalse(d.conseil.contains("Agrandir"), "cas " + i + " : " + d.code);
            }
            if (demandeApres && !coupure && x.memoirePct < 90) {
                assertNotEquals(Code.ARRET_FORCE, d.code, "cas " + i);
                if (d.code == Code.EXTINCTION_MACHINE) {
                    extinction++;
                }
            }
            assertTrue(d.explication != null && !d.explication.isEmpty() && d.conseil != null && !d.conseil.isEmpty(),
                    "cas " + i);
        }
        assertTrue(sature > 100 && motDePasse > 1000 && extinction > 100,
                sature + " saturations, " + motDePasse + " mots de passe, " + extinction + " extinctions");
    }
}
