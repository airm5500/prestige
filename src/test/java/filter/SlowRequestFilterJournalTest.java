package filter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import javax.servlet.http.HttpServletRequest;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import rest.service.impl.serveur.JournalJour;
import rest.service.impl.serveur.RequetesLentesJournal;

/**
 * Contre-verification par Codex (16/12), point bloquant 1 : le journal local des requetes lentes est ecrit hors de la
 * requete. Un disque bloque (ici : l'ecriture du journal tenue 3 s par un autre fil) ne retient jamais la requete qui
 * se termine ; la ligne arrive dans le fichier des que le disque repond. Le modele JAX-RS de la route, quand il est
 * connu, donne la route complete sans valeur.
 */
class SlowRequestFilterJournalTest {

    private static HttpServletRequest requete(Map<String, Object> attributs) {
        return (HttpServletRequest) Proxy.newProxyInstance(SlowRequestFilterJournalTest.class.getClassLoader(),
                new Class<?>[] { HttpServletRequest.class }, (o, m, a) -> {
                    switch (m.getName()) {
                    case "getMethod":
                        return "GET";
                    case "getRequestURI":
                        return "/prestige/api/v1/support/serveur/historique";
                    case "getRemoteAddr":
                    case "getLocalAddr":
                        return "127.0.0.1";
                    case "getAttribute":
                        return attributs.get(a[0]);
                    default:
                        return null;
                    }
                });
    }

    @Test
    void unDisqueBloqueNeRetientPasLaRequete(@TempDir Path racine) throws Exception {
        String avant = System.getProperty("com.sun.aas.instanceRoot");
        System.setProperty("com.sun.aas.instanceRoot", racine.toString());
        Field f = JournalJour.class.getDeclaredField("VERROUS");
        f.setAccessible(true);
        @SuppressWarnings("unchecked")
        Map<String, Object> verrous = (Map<String, Object>) f.get(null);
        Object verrou = verrous.computeIfAbsent(RequetesLentesJournal.PREFIXE, k -> new Object());
        CountDownLatch tenu = new CountDownLatch(1);
        Thread disque = new Thread(() -> {
            synchronized (verrou) {
                tenu.countDown();
                try {
                    Thread.sleep(3000);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
        });
        try {
            disque.start();
            tenu.await();
            Map<String, Object> attributs = new java.util.HashMap<>();
            attributs.put(SlowRequestFilter.ATTRIBUT_ROUTE, "api/v1/support/serveur/historique");
            long t0 = System.nanoTime();
            SlowRequestFilter.noterLocal(requete(attributs), null, System.currentTimeMillis() - 1500);
            SlowRequestFilter.noterLocal(requete(attributs), null, System.currentTimeMillis() - 2500);
            long ms = (System.nanoTime() - t0) / 1_000_000;
            assertTrue(ms < 500, "la requete a attendu le disque : " + ms + " ms");
            disque.join();
            Path fichier = JournalJour.fichier(racine.resolve("logs"), RequetesLentesJournal.PREFIXE, LocalDate.now());
            List<String> l = null;
            for (int i = 0; i < 50; i++) {
                if (Files.exists(fichier)) {
                    l = Files.readAllLines(fichier, StandardCharsets.UTF_8);
                    if (l.size() == 2) {
                        break;
                    }
                }
                Thread.sleep(100);
            }
            assertTrue(l != null && l.size() == 2, "les deux lignes arrivent apres le deblocage : " + l);
            JSONObject o = new JSONObject(l.get(0));
            assertEquals("api/v1/support/serveur/historique", o.getString("route"));
            assertTrue(o.getLong("ms") >= 1500 && o.getLong("ms") < 2500, o.toString());
        } finally {
            disque.join();
            if (avant == null) {
                System.clearProperty("com.sun.aas.instanceRoot");
            } else {
                System.setProperty("com.sun.aas.instanceRoot", avant);
            }
        }
    }
}
