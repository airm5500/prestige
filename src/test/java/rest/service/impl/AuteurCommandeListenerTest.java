package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;

import dal.TOrder;
import dal.TUser;
import java.util.Random;
import javax.persistence.EntityListeners;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/** Demande du 24/12 : aucune commande enregistree sans auteur. */
class AuteurCommandeListenerTest {

    private final SessionHelperServiceImpl session = new SessionHelperServiceImpl();
    private final AuteurCommandeListener ecouteur = new AuteurCommandeListener();

    @AfterEach
    void effacer() {
        session.setCurrentUser(null);
    }

    @Test
    void laCommandePorteLEcouteur() {
        EntityListeners l = TOrder.class.getAnnotation(EntityListeners.class);
        assertNotNull(l, "TOrder sans ecouteur : une commande sans auteur serait enregistree");
        assertEquals(AuteurCommandeListener.class, l.value()[0]);
    }

    @Test
    void sansAucunUtilisateurLaCreationEstRefusee() {
        TOrder c = new TOrder("X");
        assertThrows(IllegalStateException.class, () -> ecouteur.exigerAuteur(c));
        assertNull(c.getLgUSERID());
    }

    /** 5 000 tirages : auteur transmis garde, sinon celui de la requete, sinon refus ; jamais d'auteur vide. */
    @Test
    void auteurTransmisPuisRequetePuisRefus() {
        Random r = new Random(20261224L);
        for (int i = 0; i < 5000; i++) {
            TUser transmis = r.nextBoolean() ? new TUser("T" + i) : null;
            TUser requete = r.nextBoolean() ? new TUser("R" + i) : null;
            session.setCurrentUser(requete);
            TOrder c = new TOrder("C" + i);
            c.setLgUSERID(transmis);
            if (transmis == null && requete == null) {
                assertThrows(IllegalStateException.class, () -> ecouteur.exigerAuteur(c));
                continue;
            }
            ecouteur.exigerAuteur(c);
            assertSame(transmis != null ? transmis : requete, c.getLgUSERID());
        }
    }
}
