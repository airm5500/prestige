package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import javax.persistence.EntityManager;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Journal support du 28/11, capitale (J28-3) : `GET ventestats/{id}` repondait par une erreur 500 « Attempt to generate
 * refresh event with null object » quand la vente n'existait pas (12 fois depuis l'application mobile). La lecture
 * faisait `find` puis `refresh` sans tester l'absence ; Hibernate refuse `refresh(null)`.
 * <p>
 * L'EntityManager est simule : `find` rend la vente si elle existe, null sinon ; `refresh(null)` leve
 * IllegalArgumentException comme Hibernate. Regles verifiees sur 20 000 lectures tirees au hasard (graine fixe) : vente
 * absente = null, sans refresh ; vente presente = la meme instance, rafraichie une fois ; identifiant vide ou null =
 * null ; reponse « introuvable » lisible (success false, message, sans donnees).
 */
class VenteAbsenteTest {

    /** Base simulee : identifiants presents, et journal des refresh faits. */
    private static final class Base {
        final Map<String, Object> ventes = new HashMap<>();
        final List<Object> rafraichies = new ArrayList<>();

        EntityManager em() {
            return (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                    new Class<?>[] { EntityManager.class }, (proxy, m, args) -> {
                        switch (m.getName()) {
                        case "find":
                            return args[1] == null ? null : ventes.get(String.valueOf(args[1]));
                        case "refresh":
                            if (args[0] == null) {
                                throw new IllegalArgumentException(
                                        "Attempt to generate refresh event with null object");
                            }
                            rafraichies.add(args[0]);
                            return null;
                        default:
                            throw new UnsupportedOperationException(m.getName());
                        }
                    });
        }
    }

    @Test
    void venteAbsenteDeCapitale() {
        Base b = new Base();
        assertNull(SalesStatsServiceImpl.lireAJour(b.em(), Object.class, "9203361125175042891"));
        assertTrue(b.rafraichies.isEmpty());
    }

    @Test
    void reponseIntrouvable() throws Exception {
        JSONObject r = SalesStatsServiceImpl.venteIntrouvable();
        assertFalse(r.getBoolean("success"));
        assertTrue(r.getString("msg").contains("introuvable"), r.toString());
        assertFalse(r.has("data"));
    }

    @Test
    void lecturesAuHasard() {
        Random r = new Random(20261128L);
        for (int cas = 0; cas < 20_000; cas++) {
            Base b = new Base();
            int n = r.nextInt(6);
            for (int i = 0; i < n; i++) {
                b.ventes.put(String.valueOf(1000 + r.nextInt(40)), new Object());
            }
            String id = r.nextInt(10) == 0 ? (r.nextBoolean() ? null : "") : String.valueOf(1000 + r.nextInt(40));
            Object attendu = id == null ? null : b.ventes.get(id);
            Object lu = SalesStatsServiceImpl.lireAJour(b.em(), Object.class, id);
            assertSame(attendu, lu, "cas " + cas);
            assertEquals(attendu == null ? 0 : 1, b.rafraichies.size(), "cas " + cas + " : un refresh par vente lue");
            if (attendu != null) {
                assertSame(attendu, b.rafraichies.get(0), "cas " + cas);
            }
        }
    }
}
