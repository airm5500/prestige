package util;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Boite noire du watchdog. Le point sensible est la RELECTURE : ce fichier est lu une seule fois, au demarrage qui suit
 * un crash, au moment ou personne ne peut plus verifier quoi que ce soit. Une lecture fausse produit une
 * indisponibilite annoncee fantaisiste, et une lecture qui echoue fait perdre le seul etat connu d'avant l'arret.
 */
class BoiteNoireTest {

    private static final LocalDateTime REPLI = LocalDateTime.of(2000, 1, 1, 0, 0, 0);

    @Test
    @DisplayName("Aller-retour : toutes les mesures survivent a l'ecriture puis a la relecture")
    void allerRetour() {
        LocalDateTime instant = LocalDateTime.of(2026, 8, 17, 14, 32, 5);
        BoiteNoire.Instantane origine = new BoiteNoire.Instantane(instant, 512L, 2048L, 15234L, 3L,
                "GET /api/v1/ventes", 1200L);

        BoiteNoire.Instantane relu = BoiteNoire.lire(BoiteNoire.formater(origine), REPLI);

        assertEquals(instant, relu.horodatage);
        assertEquals(512L, relu.memoireUtiliseeMo);
        assertEquals(2048L, relu.memoireMaxMo);
        assertEquals(15234L, relu.disqueLibreMo);
        assertEquals(3L, relu.requetesEnCours);
        assertEquals("GET /api/v1/ventes", relu.requeteLaPlusLongue);
        assertEquals(1200L, relu.requeteLaPlusLongueMs);
    }

    @Test
    @DisplayName("Ancien format : un temoin ne contenant qu'une date reste lu correctement")
    void ancienFormat() {
        // C'est le fichier laisse sur le serveur par la version precedente : a la premiere montee de version, il est lu
        // avant d'etre reecrit. Mal interprete, il annoncerait une indisponibilite de plusieurs annees.
        BoiteNoire.Instantane relu = BoiteNoire.lire("2026-08-17 14:32:05", REPLI);

        assertEquals(LocalDateTime.of(2026, 8, 17, 14, 32, 5), relu.horodatage);
        assertTrue(relu.sansMesure(), "un ancien temoin ne porte aucune mesure");
        assertEquals(BoiteNoire.INCONNU, relu.memoireUtiliseeMo);
    }

    @Test
    @DisplayName("Temoin illisible ou vide : on retombe sur la date de repli, sans exception")
    void temoinIllisible() {
        assertEquals(REPLI, BoiteNoire.lire("", REPLI).horodatage);
        assertEquals(REPLI, BoiteNoire.lire(null, REPLI).horodatage);
        assertEquals(REPLI, BoiteNoire.lire("n'importe quoi", REPLI).horodatage);
        // Format reconnu mais date corrompue : les autres mesures restent exploitables.
        BoiteNoire.Instantane relu = BoiteNoire.lire("horodatage=xx\nmemoireUtiliseeMo=128\n", REPLI);
        assertEquals(REPLI, relu.horodatage);
        assertEquals(128L, relu.memoireUtiliseeMo);
    }

    @Test
    @DisplayName("Une mesure indisponible n'est pas ecrite plutot que d'etre ecrite fausse")
    void mesureInconnueNonEcrite() {
        BoiteNoire.Instantane partiel = new BoiteNoire.Instantane(LocalDateTime.of(2026, 8, 17, 14, 32, 5), 256L, 1024L,
                BoiteNoire.INCONNU, BoiteNoire.INCONNU, null, BoiteNoire.INCONNU);

        String texte = BoiteNoire.formater(partiel);

        assertFalse(texte.contains("disqueLibreMo"), "une mesure inconnue ne doit pas apparaitre dans le fichier");
        assertFalse(texte.contains("requetesEnCours"));
        BoiteNoire.Instantane relu = BoiteNoire.lire(texte, REPLI);
        assertEquals(BoiteNoire.INCONNU, relu.disqueLibreMo);
        assertNull(relu.requeteLaPlusLongue);
        assertEquals(256L, relu.memoireUtiliseeMo);
    }

    @Test
    @DisplayName("Une URL multiligne est ramenee sur une ligne : le format cle=valeur reste intact")
    void urlMultiligneNeCassePasLeFormat() {
        BoiteNoire.Instantane origine = new BoiteNoire.Instantane(LocalDateTime.of(2026, 8, 17, 14, 32, 5), 1L, 2L, 3L,
                1L, "GET /api/v1/x\ny\r\nz", 10L);

        BoiteNoire.Instantane relu = BoiteNoire.lire(BoiteNoire.formater(origine), REPLI);

        assertEquals("GET /api/v1/x y z", relu.requeteLaPlusLongue);
        assertEquals(10L, relu.requeteLaPlusLongueMs);
    }

    @Test
    @DisplayName("Pourcentage de memoire : calcule, et neutre quand la mesure manque")
    void pourcentageMemoire() {
        assertEquals(25L, new BoiteNoire.Instantane(REPLI, 512L, 2048L, 0L, 0L, null, 0L).pourcentageMemoire());
        assertEquals(BoiteNoire.INCONNU,
                new BoiteNoire.Instantane(REPLI, BoiteNoire.INCONNU, 2048L, 0L, 0L, null, 0L).pourcentageMemoire());
        // Un maximum a zero ne doit pas produire de division par zero.
        assertEquals(BoiteNoire.INCONNU,
                new BoiteNoire.Instantane(REPLI, 10L, 0L, 0L, 0L, null, 0L).pourcentageMemoire());
    }

    /**
     * Journal d'appaul du 21/11 (N6) : le temoin garde la version de Prestige du dernier battement, pour reconnaitre au
     * redemarrage un arret du a une mise a jour. Un temoin d'une version qui ne la notait pas se relit sans version.
     */
    @Test
    @DisplayName("La version du dernier battement se relit ; absente d'un ancien temoin")
    void versionDuDernierBattement() {
        LocalDateTime t = LocalDateTime.of(2026, 11, 21, 7, 6, 0);
        BoiteNoire.Instantane avec = new BoiteNoire.Instantane(t, 512L, 2048L, 90_000L, 3L, "GET /x", 1200L,
                "2026-11-16 03:45 UTC");
        String texte = BoiteNoire.formater(avec);
        assertTrue(texte.contains("version=2026-11-16 03:45 UTC"), texte);
        BoiteNoire.Instantane relu = BoiteNoire.lire(texte, REPLI);
        assertEquals("2026-11-16 03:45 UTC", relu.version);
        assertEquals(t, relu.horodatage);
        assertEquals(512L, relu.memoireUtiliseeMo);
        assertTrue(relu.enTexte().contains("2026-11-16 03:45 UTC"));

        BoiteNoire.Instantane ancien = BoiteNoire
                .lire(BoiteNoire.formater(new BoiteNoire.Instantane(t, 512L, 2048L, 90_000L, 3L, null, 0L)), REPLI);
        assertNull(ancien.version);
        assertNull(BoiteNoire.lire("2026-11-21 07:06:00", REPLI).version);
        assertFalse(
                BoiteNoire.formater(new BoiteNoire.Instantane(t, 1L, 2L, 3L, 0L, null, 0L, "  ")).contains("version="));
    }

    /** Support d'appaul du 08/12 (point 4) : demarrages de la JVM et de l'application ecrits puis relus. */
    @Test
    @DisplayName("Demarrages de la JVM et de l'application : ecrits, relus, absents des anciens temoins")
    void demarragesEcritsEtRelus() {
        LocalDateTime t = LocalDateTime.of(2026, 12, 8, 0, 22, 0), jvm = LocalDateTime.of(2026, 12, 7, 7, 15, 3),
                appli = LocalDateTime.of(2026, 12, 8, 0, 17, 0);
        String ecrit = BoiteNoire.formater(
                new BoiteNoire.Instantane(t, 644L, 2048L, 39056L, 0L, null, -1L, "2026-12-06 23:46 UTC", jvm, appli));
        assertTrue(ecrit.contains("jvmDemarree=2026-12-07 07:15:03")
                && ecrit.contains("applicationDemarree=2026-12-08 00:17:00"), ecrit);
        BoiteNoire.Instantane relu = BoiteNoire.lire(ecrit, REPLI);
        assertEquals(jvm, relu.jvmDemarree);
        assertEquals(appli, relu.applicationDemarree);
        assertEquals("2026-12-06 23:46 UTC", relu.version);
        assertEquals(644L, relu.memoireUtiliseeMo);
        assertTrue(relu.enTexte().contains("demarree le 2026-12-08 00:17:00"), relu.enTexte());
        /* anciens temoins et valeur illisible : inconnus, le reste est lu */
        BoiteNoire.Instantane ancien = BoiteNoire.lire("horodatage=2026-12-08 00:22:00\nversion=V\n", REPLI);
        assertNull(ancien.jvmDemarree);
        assertNull(ancien.applicationDemarree);
        assertNull(BoiteNoire.lire("2026-12-08 00:22:00", REPLI).applicationDemarree);
        BoiteNoire.Instantane abime = BoiteNoire.lire("horodatage=2026-12-08 00:22:00\napplicationDemarree=hier\n",
                REPLI);
        assertNull(abime.applicationDemarree);
        assertEquals(t, abime.horodatage);
        /* sans les demarrages, rien n'est ecrit */
        assertFalse(
                BoiteNoire.formater(new BoiteNoire.Instantane(t, 1L, 2L, 3L, 0L, null, 0L, "V")).contains("Demarree="));
    }

}
