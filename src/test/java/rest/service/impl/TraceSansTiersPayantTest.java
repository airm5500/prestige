package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDateTime;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/** Trace du point 4 : champs techniques seulement, aucune valeur libre ne passe dans le journal. */
public class TraceSansTiersPayantTest {

    private static final LocalDateTime QUAND = LocalDateTime.of(2026, 12, 10, 9, 5, 7);

    @Test
    public void ligneComplete() {
        JSONObject t = new JSONObject().put("refDetruite", false).put("refId", "form-1234").put("refVisible", false)
                .put("visibleId", "form-1290").put("formulaires", 2).put("blocsRef", 0).put("blocsVisible", 1)
                .put("ecrans", 1).put("evenement", "retrait").put("effet", "mieux");
        assertEquals("Vente sans tiers payant trouve (message affiche) : heure 2026-12-10 09:05:07 ; reference"
                + " tpContainerForm : detruite false, id form-1234, visible false ; formulaire visible : id form-1290"
                + " ; formulaires TP 2 ; blocs TP : formulaire vise 0, formulaire visible 1 ; ecrans de vente 1"
                + " ; dernier evenement de la grille retrait ; VENTE_EFFET_CHARGEMENT mieux",
                TraceSansTiersPayant.ligne(t, QUAND));
    }

    @Test
    public void valeursLibresEtChampsInattendusRemplaces() {
        JSONObject t = new JSONObject().put("refId", "KOUASSI Jean <b>").put("visibleId", "MUGEF-CI ELECTRONIQUE")
                .put("blocsRef", "3").put("blocsVisible", -1).put("formulaires", 1.5).put("evenement", "MUGEF")
                .put("effet", "x\ny").put("client", "KOUASSI").put("matricule", "123456").put("refDetruite", "oui");
        String l = TraceSansTiersPayant.ligne(t, QUAND);
        assertFalse(l.contains("KOUASSI") || l.contains("MUGEF") || l.contains("123456") || l.contains("\n")
                || l.contains("<"), l);
        assertTrue(l.contains("detruite ?, id ?") && l.contains("vise ?, formulaire visible ?")
                && l.contains("formulaires TP ?"), l);
        assertEquals(TraceSansTiersPayant.ligne(new JSONObject(), QUAND).length(),
                TraceSansTiersPayant.ligne(null, QUAND).length());
    }

    @Test
    public void milleCasAuHasardJamaisDeTexteLibreNiDeSautDeLigne() {
        Random r = new Random(20261210L);
        String alphabet = "abcXYZ019 _-<>'\"\n\r;:/éÉ%";
        for (int i = 0; i < 5000; i++) {
            StringBuilder b = new StringBuilder("ZZ");
            for (int k = r.nextInt(70); k > 0; k--) {
                b.append(alphabet.charAt(r.nextInt(alphabet.length())));
            }
            String libre = b.toString();
            JSONObject t = new JSONObject().put("refId", libre).put("visibleId", libre).put("evenement", libre)
                    .put("effet", libre).put("blocsRef", r.nextInt(2000) - 500);
            String l = TraceSansTiersPayant.ligne(t, QUAND);
            boolean idValide = libre.matches("(form|panel|container|fieldset|ext-comp)-[0-9]{1,7}");
            assertEquals(idValide, l.contains(libre), "cas " + i);
            assertFalse(l.contains("\n") || l.contains("\r"), "cas " + i);
            int n = t.getInt("blocsRef");
            assertEquals(n >= 0 && n <= 999, l.contains("formulaire vise " + n + ","), "cas " + i);
        }
    }

    @Test
    public void identifiantsNominatifsSansEspaceRefuses() {
        // retour Codex n 3 : seul un identifiant automatique ExtJS (« form-1161 ») passe ; un matricule, un nom ou un
        // code organisme colle ne doit jamais atteindre le journal
        for (String nominatif : new String[] { "CI123456789", "KOUASSI", "Kouassi_Jean", "MUGEF-CI", "ZZAUDIT-TP-P4T",
                "123456" }) {
            String l = TraceSansTiersPayant.ligne(new JSONObject().put("refId", nominatif).put("visibleId", nominatif),
                    QUAND);
            assertFalse(l.contains(nominatif), nominatif + " -> " + l);
        }
        String l = TraceSansTiersPayant.ligne(new JSONObject().put("refId", "form-1161").put("visibleId", "panel-12"),
                QUAND);
        assertTrue(l.contains("id form-1161") && l.contains("id panel-12"), l);
    }

    @Test
    public void plafondTenuSousAppelsSimultanes() throws Exception {
        // retour Codex n 3 : 200 appels simultanes sur la meme session ne donnent jamais plus de 20 traces
        for (int essai = 0; essai < 30; essai++) {
            javax.servlet.http.HttpSession session = sessionLente();
            int fils = 200;
            java.util.concurrent.CyclicBarrier depart = new java.util.concurrent.CyclicBarrier(fils);
            java.util.concurrent.atomic.AtomicInteger acceptees = new java.util.concurrent.atomic.AtomicInteger();
            java.util.concurrent.ExecutorService ex = java.util.concurrent.Executors.newFixedThreadPool(fils);
            for (int i = 0; i < fils; i++) {
                ex.submit(() -> {
                    depart.await();
                    if (TraceSansTiersPayant.autoriser(session)) {
                        acceptees.incrementAndGet();
                    }
                    return null;
                });
            }
            ex.shutdown();
            ex.awaitTermination(30, java.util.concurrent.TimeUnit.SECONDS);
            assertEquals(TraceSansTiersPayant.MAX_PAR_SESSION, acceptees.get(), "essai " + essai);
        }
    }

    /** session simulee dont les attributs sont lus et ecrits avec une petite attente (comme un serveur charge) */
    private static javax.servlet.http.HttpSession sessionLente() {
        java.util.Map<String, Object> attributs = new java.util.concurrent.ConcurrentHashMap<>();
        return (javax.servlet.http.HttpSession) java.lang.reflect.Proxy.newProxyInstance(
                TraceSansTiersPayantTest.class.getClassLoader(),
                new Class<?>[] { javax.servlet.http.HttpSession.class }, (proxy, m, args) -> {
                    switch (m.getName()) {
                    case "getAttribute":
                        Thread.yield();
                        return attributs.get((String) args[0]);
                    case "setAttribute":
                        Thread.yield();
                        attributs.put((String) args[0], args[1]);
                        return null;
                    case "getId":
                        return "essai";
                    case "hashCode":
                        return System.identityHashCode(proxy);
                    case "equals":
                        return proxy == args[0];
                    default:
                        return null;
                    }
                });
    }
}
