package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.logging.Handler;
import java.util.logging.Level;
import java.util.logging.LogRecord;
import java.util.logging.Logger;

import javax.persistence.EntityManager;
import javax.persistence.NoResultException;
import javax.persistence.PersistenceException;
import javax.persistence.TypedQuery;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import dal.TFamille;
import dal.TOrder;
import dal.TOrderDetail;

/**
 * Reconciliation d'une ligne de BL (support d'appaul du 07/12) : un produit du BL absent de la commande est un cas
 * normal ({@code findByProductAndOrder} rend null et la ligne est creee). Il ne doit plus laisser d'erreur GRAVE au
 * journal ; une vraie panne de lecture, si.
 *
 * <p>
 * Sur des milliers de lignes tirees au hasard (graine fixe) : produit present, absent ou lecture en panne. Regles : la
 * ligne trouvee est rendue telle quelle ; absente ou en panne, null ; une entree GRAVE par panne, aucune pour un
 * produit absent.
 */
class ReconciliationLigneJournalTest {

    private static final long GRAINE = 20261207L;
    private static final int CAS = 3000;

    private final Logger journal = Logger.getLogger(CommandeServiceImpl.class.getName());
    private final List<LogRecord> graves = new ArrayList<>();
    private final Handler capteur = new Handler() {
        @Override
        public void publish(LogRecord r) {
            if (r.getLevel().intValue() >= Level.SEVERE.intValue()) {
                graves.add(r);
            }
        }

        @Override
        public void flush() {
        }

        @Override
        public void close() {
        }
    };
    private boolean parents;

    @BeforeEach
    void capter() {
        parents = journal.getUseParentHandlers();
        journal.setUseParentHandlers(false);
        journal.addHandler(capteur);
    }

    @AfterEach
    void rendre() {
        journal.removeHandler(capteur);
        journal.setUseParentHandlers(parents);
    }

    /** Base simulee : la requete nommee rend la ligne, ne trouve rien, ou tombe en panne. */
    private static CommandeServiceImpl service(Object reponse) {
        TypedQuery<?> requete = (TypedQuery<?>) Proxy.newProxyInstance(TypedQuery.class.getClassLoader(),
                new Class<?>[] { TypedQuery.class }, (proxy, m, args) -> {
                    if ("getSingleResult".equals(m.getName())) {
                        if (reponse instanceof RuntimeException) {
                            throw (RuntimeException) reponse;
                        }
                        return reponse;
                    }
                    return proxy;
                });
        EntityManager em = (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (proxy, m, args) -> {
                    if ("createNamedQuery".equals(m.getName())) {
                        return requete;
                    }
                    throw new UnsupportedOperationException(m.getName());
                });
        return new CommandeServiceImpl() {
            @Override
            public EntityManager getEm() {
                return em;
            }
        };
    }

    @Test
    void unProduitAbsentDeLaCommandeNeLaissePasDErreurGrave() {
        Random r = new Random(GRAINE);
        int pannes = 0;
        for (int i = 0; i < CAS; i++) {
            int cas = r.nextInt(3);
            TOrderDetail ligne = new TOrderDetail();
            Object reponse = cas == 0 ? ligne
                    : cas == 1 ? new NoResultException("absent") : new PersistenceException("base injoignable");
            TOrderDetail lu = service(reponse).findByProductAndOrder(new TOrder(), new TFamille());
            if (cas == 0) {
                assertSame(ligne, lu, "cas " + i);
            } else {
                assertNull(lu, "cas " + i);
            }
            pannes += cas == 2 ? 1 : 0;
            assertEquals(pannes, graves.size(), "cas " + i + " (" + cas + ")");
        }
    }
}
