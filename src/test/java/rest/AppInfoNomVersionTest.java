package rest;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.Random;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * Page de connexion (support d'appaul du 07/12, demarrage du matin) : le nom et la version de l'application sont lus
 * une fois, et non plus a chaque appel de {@code app/info}.
 *
 * <p>
 * Regles, sur des milliers d'appels tires au hasard (graine fixe) : une seule lecture des ressources tant qu'elle
 * reussit ; une lecture en echec rend « Prestige » sans version et est retentee ; nom vide = « Prestige », version
 * absente = vide, espaces retires.
 */
class AppInfoNomVersionTest {

    private static final long GRAINE = 20261207L;
    private final Supplier<String[]> origine = AppInfoRessource.lecteur;

    @AfterEach
    void remettre() {
        AppInfoRessource.lecteur = origine;
        AppInfoRessource.nomVersion = null;
    }

    private static String[] attendu(String nom, String version) {
        return new String[] { nom == null || nom.trim().isEmpty() ? "Prestige" : nom.trim(),
                version == null ? "" : version.trim() };
    }

    @Test
    void lesRessourcesSontLuesUneFoisPourDesMilliersDAppels() {
        Random r = new Random(GRAINE);
        String[][] jeux = { { "Prestige", "2026-12-07 06:14 UTC" }, { "  Officine  ", " 1.2 " }, { null, null },
                { "", "v" }, { "   ", null } };
        for (int j = 0; j < jeux.length; j++) {
            AppInfoRessource.nomVersion = null;
            String[] jeu = jeux[j];
            AtomicInteger lectures = new AtomicInteger();
            AppInfoRessource.lecteur = () -> {
                lectures.incrementAndGet();
                return jeu.clone();
            };
            int appels = 1000 + r.nextInt(2000);
            for (int i = 0; i < appels; i++) {
                assertArrayEquals(attendu(jeu[0], jeu[1]), AppInfoRessource.nomVersion(), "jeu " + j + ", appel " + i);
            }
            assertEquals(1, lectures.get(), "jeu " + j + " : " + appels + " appels");
        }
    }

    @Test
    void uneLectureEnEchecEstRetenteeSansEtreRetenue() {
        Random r = new Random(GRAINE + 1);
        for (int k = 0; k < 500; k++) {
            AppInfoRessource.nomVersion = null;
            int echecs = r.nextInt(5);
            AtomicInteger lectures = new AtomicInteger();
            AppInfoRessource.lecteur = () -> {
                if (lectures.incrementAndGet() <= echecs) {
                    throw new IllegalStateException("ressources illisibles");
                }
                return new String[] { "Prestige", "V" + echecs };
            };
            for (int i = 0; i < echecs; i++) {
                assertArrayEquals(new String[] { "Prestige", "" }, AppInfoRessource.nomVersion(), "cas " + k);
            }
            for (int i = 0; i < 20; i++) {
                assertArrayEquals(new String[] { "Prestige", "V" + echecs }, AppInfoRessource.nomVersion(), "cas " + k);
            }
            assertEquals(echecs + 1, lectures.get(), "cas " + k);
        }
    }
}
