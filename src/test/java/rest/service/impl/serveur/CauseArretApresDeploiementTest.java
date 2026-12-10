package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;
import rest.service.impl.serveur.CauseArret.Code;
import rest.service.impl.serveur.CauseArret.EvenementWindows;
import rest.service.impl.serveur.CauseArret.Indices;

/**
 * Support d'appaul du 08/12, point 4 : cinq « Arret brutal du serveur : Arret force, sans erreur visible » la nuit
 * (SERVEUR 23:50, CAISSE22 a 55 vers 00:22-00:24). Sur chaque poste, Prestige avait ete redeploye quelques minutes
 * avant (« prestige was successfully deployed » a 00:13-00:17), puis le serveur a ete arrete de force et relance :
 * c'est le redemarrage de la mise a jour. La version notee au dernier battement est deja la nouvelle (le redeploiement
 * a eu lieu avant), la regle « version changee » (21/11, N6) ne le voyait pas.
 *
 * Regle : le temoin note le demarrage de la JVM et celui de l'application. Application demarree plus de 5 min apres la
 * JVM (redeploiement a chaud) et au plus 30 min avant le dernier battement : sans indice plus fort (Java, memoire,
 * disque, machine arretee ou redemarree), la cause est MISE_A_JOUR (INFO, historique du serveur, sans incident). Sinon,
 * le diagnostic est exactement celui d'avant.
 */
class CauseArretApresDeploiementTest {

    private static final LocalDateTime SIGNE = LocalDateTime.of(2026, 12, 8, 0, 22);
    private static final LocalDateTime REDEMARRAGE = LocalDateTime.of(2026, 12, 8, 0, 28, 13);
    private static final LocalDateTime JVM = LocalDateTime.of(2026, 12, 7, 7, 15);
    private static final String V06 = "2026-12-06 23:46 UTC";

    /**
     * Retour de Codex du 09/12 : seul l'arret force sans aucun indice est remplace. Un arret inattendu du service
     * (7031/7034), une memoire a 90 % ou un defaut de la base restent des pannes, meme juste apres un deploiement.
     */
    private static final Set<Code> REMPLACABLES = EnumSet.of(Code.ARRET_FORCE);

    private static Indices caisse44() {
        Indices x = new Indices();
        x.dernierSigne = SIGNE;
        x.redemarrage = REDEMARRAGE;
        x.memoirePct = 31;
        x.disqueLibreMo = 39_056;
        x.versionAvant = V06;
        x.versionApres = V06;
        return x;
    }

    /** CAISSE44 : redeploye a 00:17, dernier battement 00:22, arrete de force, relance a 00:28. */
    @Test
    void redemarrageApresDeploiement() {
        Indices x = caisse44();
        x.jvmDemarreeAvant = JVM;
        x.applicationDemarreeAvant = LocalDateTime.of(2026, 12, 8, 0, 17);
        CauseArret.Diagnostic d = CauseArret.diagnostiquer(x);
        assertEquals(Code.MISE_A_JOUR, d.code);
        assertEquals("INFO", d.code.niveau);
        assertTrue(d.explication.contains("00:17") && d.explication.contains("5 min"), d.explication);
    }

    /** Variantes : deploiement 1 min, 12 min, 30 min avant le dernier battement. */
    @Test
    void ecartsDansLaFenetre() {
        for (int ecart : new int[] { 0, 1, 12, 30 }) {
            Indices x = caisse44();
            x.jvmDemarreeAvant = JVM;
            x.applicationDemarreeAvant = SIGNE.minusMinutes(ecart);
            assertEquals(Code.MISE_A_JOUR, CauseArret.diagnostiquer(x).code, "ecart " + ecart);
        }
    }

    /** Deploiement trop ancien, demarrage normal (application et JVM ensemble), indices absents : arret force. */
    @Test
    void horsDeLaRegleRienNeChange() {
        LocalDateTime[][] cas = {
                /* deploye 31 min et 3 h avant */
                { JVM, SIGNE.minusMinutes(31) }, { JVM, SIGNE.minusHours(3) },
                /* demarrage a froid : application 3 min apres la JVM (deploiement au lancement) */
                { SIGNE.minusMinutes(10), SIGNE.minusMinutes(7) },
                /* exactement 5 min apres la JVM : encore le lancement */
                { SIGNE.minusMinutes(20), SIGNE.minusMinutes(15) },
                /* inconnus (ancien temoin) */
                { null, SIGNE.minusMinutes(5) }, { JVM, null }, { null, null },
                /* horloge incoherente : application apres le dernier battement */
                { JVM, SIGNE.plusMinutes(2) } };
        for (LocalDateTime[] c : cas) {
            Indices x = caisse44();
            x.jvmDemarreeAvant = c[0];
            x.applicationDemarreeAvant = c[1];
            assertEquals(Code.ARRET_FORCE, CauseArret.diagnostiquer(x).code, c[0] + " / " + c[1]);
        }
    }

    /** Une vraie panne reste une panne, meme juste apres un deploiement. */
    @Test
    void lesIndicesFortsGardentLaMain() {
        Indices x = caisse44();
        x.jvmDemarreeAvant = JVM;
        x.applicationDemarreeAvant = SIGNE.minusMinutes(5);
        x.extraitLog = "java.lang.OutOfMemoryError: Java heap space";
        assertEquals(Code.MEMOIRE, CauseArret.diagnostiquer(x).code);
        x = caisse44();
        x.jvmDemarreeAvant = JVM;
        x.applicationDemarreeAvant = SIGNE.minusMinutes(5);
        x.windows.add(new EvenementWindows(41, "Microsoft-Windows-Kernel-Power", SIGNE.plusMinutes(2), ""));
        x.windows.add(new EvenementWindows(12, "Microsoft-Windows-Kernel-General", SIGNE.plusMinutes(3), ""));
        assertEquals(Code.COUPURE_COURANT, CauseArret.diagnostiquer(x).code);
        x = caisse44();
        x.jvmDemarreeAvant = JVM;
        x.applicationDemarreeAvant = SIGNE.minusMinutes(5);
        x.rapportJvm = true;
        assertEquals(Code.PLANTAGE_JVM, CauseArret.diagnostiquer(x).code);
        x = caisse44();
        x.jvmDemarreeAvant = JVM;
        x.applicationDemarreeAvant = SIGNE.minusMinutes(5);
        x.windows.add(
                new EvenementWindows(7031, "Service Control Manager", SIGNE.plusMinutes(1), "Payara Server domain1"));
        assertEquals(Code.ARRET_SERVICE, CauseArret.diagnostiquer(x).code, "service arrete de facon inattendue");
        x = caisse44();
        x.jvmDemarreeAvant = JVM;
        x.applicationDemarreeAvant = SIGNE.minusMinutes(5);
        x.memoirePct = 92;
        assertEquals(Code.MEMOIRE_PROBABLE, CauseArret.diagnostiquer(x).code, "memoire a 92 %");
        x = caisse44();
        x.jvmDemarreeAvant = JVM;
        x.applicationDemarreeAvant = SIGNE.minusMinutes(5);
        x.extraitLog = "Too many connections";
        assertEquals(Code.BASE_SATUREE, CauseArret.diagnostiquer(x).code, "base saturee");
    }

    /**
     * 20 000 jeux d'indices tires au hasard (graine fixe) : avec un redeploiement recent, la cause est MISE_A_JOUR si
     * et seulement si, sans lui, elle aurait ete remplacable ; sinon elle est identique. Sans redeploiement recent
     * (trop ancien, demarrage a froid, inconnu), le diagnostic est exactement celui sans ces champs.
     */
    @Test
    void indicesAuHasard() {
        Random r = new Random(20261208L);
        int misesAJour = 0, gardees = 0;
        for (int i = 0; i < 20_000; i++) {
            long graine = r.nextLong();
            Code sans = CauseArret.diagnostiquer(tirer(new Random(graine), null, null)).code;
            int ancien = 31 + r.nextInt(600);
            Code tropAncien = CauseArret.diagnostiquer(tirer(new Random(graine), JVM, SIGNE.minusMinutes(ancien))).code;
            LocalDateTime froid = SIGNE.minusMinutes(5 + r.nextInt(60));
            Code aFroid = CauseArret
                    .diagnostiquer(tirer(new Random(graine), froid, froid.plusMinutes(r.nextInt(6)))).code;
            CauseArret.Diagnostic recent = CauseArret
                    .diagnostiquer(tirer(new Random(graine), JVM, SIGNE.minusMinutes(r.nextInt(31))));
            assertEquals(sans, tropAncien, "cas " + i);
            assertEquals(sans, aFroid, "cas " + i);
            if (REMPLACABLES.contains(sans)) {
                assertEquals(Code.MISE_A_JOUR, recent.code, "cas " + i + " : " + sans);
                misesAJour++;
            } else {
                assertEquals(sans, recent.code, "cas " + i);
                gardees++;
            }
            assertNotEquals(null, recent.explication);
            assertTrue(!recent.explication.isEmpty() && recent.conseil != null && !recent.conseil.isEmpty());
        }
        assertTrue(misesAJour > 2_000 && gardees > 2_000, misesAJour + " / " + gardees);
    }

    private static Indices tirer(Random r, LocalDateTime jvm, LocalDateTime appli) {
        Indices x = new Indices();
        x.dernierSigne = SIGNE;
        x.redemarrage = REDEMARRAGE;
        x.versionAvant = V06;
        x.versionApres = V06;
        x.jvmDemarreeAvant = jvm;
        x.applicationDemarreeAvant = appli;
        x.rapportJvm = r.nextInt(12) == 0;
        x.vidageMemoire = r.nextInt(15) == 0;
        x.mariadbRedemarree = r.nextInt(6) == 0;
        x.memoirePct = r.nextInt(5) == 0 ? 90 + r.nextInt(11) : r.nextInt(90);
        x.disqueLibreMo = r.nextInt(10) == 0 ? r.nextInt(300) : 300 + r.nextInt(200_000);
        String[] logs = { "", "", "", "java.lang.OutOfMemoryError: Metaspace", "Too many connections",
                "-XX:+HeapDumpOnOutOfMemoryError", "No space left on device", "INFO demarrage",
                "No password credential found", "Unable to acquire JDBC Connection" };
        x.extraitLog = logs[r.nextInt(logs.length)];
        List<EvenementWindows> w = new ArrayList<>();
        int[] ids = { 41, 6008, 1074, 6006, 7031, 7034, 6005, 12, 9999 };
        String[] donnees = { "", "Payara Server domain1", "MariaDB", "C:\\Windows\\system32\\TrustedInstaller.exe",
                "explorer.exe" };
        for (int k = r.nextInt(4); k > 0; k--) {
            int id = ids[r.nextInt(ids.length)];
            w.add(new EvenementWindows(id, id == 12 ? "Microsoft-Windows-Kernel-General" : "X",
                    SIGNE.plusMinutes(r.nextInt(12) - 4), donnees[r.nextInt(donnees.length)]));
        }
        x.windows = w;
        return x;
    }
}
