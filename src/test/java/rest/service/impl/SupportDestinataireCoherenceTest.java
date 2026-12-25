package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TParameters;
import java.lang.reflect.Proxy;
import java.util.Random;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceException;
import org.junit.jupiter.api.Test;

/**
 * Plan du 24/12, point 7 : destinataire d'une demande au support. Regles : SUPPORT_EMAIL renseigne l'emporte toujours ;
 * vide ou blanc, c'est l'adresse du dicisms.properties, sans espace autour ; AUCUN, dans toutes les casses, coupe
 * l'envoi et n'est jamais pris pour une adresse.
 */
class SupportDestinataireCoherenceTest {

    private static final String[] VIDES = { null, "", " ", "   ", "\t" };

    @Test
    void prioriteDuParametreSurMilleCas() {
        Random r = new Random(2412L);
        for (int i = 0; i < 3000; i++) {
            String fichier = "f" + r.nextInt(10000) + "@exemple.invalid";
            String entoure = r.nextBoolean() ? " " + fichier + " " : fichier;
            boolean vide = r.nextBoolean();
            String parametre = vide ? VIDES[r.nextInt(VIDES.length)] : "p" + r.nextInt(10000) + "@exemple.invalid"
                    + (r.nextInt(3) == 0 ? ";q" + r.nextInt(100) + "@exemple.invalid" : "");
            assertEquals(vide ? fichier : parametre, SupportServiceImpl.destinataireSupport(parametre, entoure));
            assertFalse(SupportServiceImpl.envoiCoupe(parametre), "une adresse ou un vide ne coupe pas l'envoi");
        }
    }

    @Test
    void aucunCoupeDansToutesLesCasses() {
        for (String v : new String[] { "AUCUN", "aucun", "Aucun", " aucun " }) {
            assertTrue(SupportServiceImpl.envoiCoupe(v), v);
        }
        assertFalse(SupportServiceImpl.envoiCoupe("aucun@exemple.invalid"));
    }

    private static EntityManager base(boolean enPanne, TParameters p) {
        return (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (o, m, a) -> {
                    if (enPanne) {
                        throw new PersistenceException("base coupee");
                    }
                    return p;
                });
    }

    /** Relecture du 24/12 : AUCUN illisible ne doit pas passer pour un parametre vide, sinon la demande partirait. */
    @Test
    void parametreIllisibleNestPasVide() {
        assertThrows(PersistenceException.class,
                () -> SupportServiceImpl.lireParametre(base(true, null), "SUPPORT_EMAIL"));
        assertNull(SupportServiceImpl.lireParametre(base(false, null), "SUPPORT_EMAIL"));
        TParameters p = new TParameters();
        p.setStrVALUE("AUCUN");
        assertEquals("AUCUN", SupportServiceImpl.lireParametre(base(false, p), "SUPPORT_EMAIL"));
    }

    @Test
    void rienNullePart() {
        for (String v : VIDES) {
            assertEquals("", SupportServiceImpl.destinataireSupport(v, null));
        }
    }
}
