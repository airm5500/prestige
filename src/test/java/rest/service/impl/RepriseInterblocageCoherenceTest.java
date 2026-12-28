package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;

import java.sql.SQLException;
import java.util.Random;
import org.junit.jupiter.api.Test;

/** Un interblocage est rejoue, jamais plus de trois essais ; toute autre erreur remonte au premier. */
class RepriseInterblocageCoherenceTest {

    private static RuntimeException interblocage(boolean parCode) {
        return new javax.ejb.EJBException(new javax.persistence.PersistenceException(
                parCode ? new SQLException("Deadlock found", "HY000", 1213) : new SQLException("Deadlock", "40001")));
    }

    @Test
    void essaisEtErreurs() {
        Random r = new Random(28L);
        for (int cas = 0; cas < 60; cas++) {
            int echecs = r.nextInt(5);
            boolean autre = r.nextInt(4) == 0;
            RuntimeException erreur = autre ? new javax.ejb.EJBException(new SQLException("Duplicate", "23000", 1062))
                    : interblocage(r.nextBoolean());
            int[] appels = { 0 };
            RuntimeException vue = null;
            try {
                RepriseInterblocage.executer("essai", () -> {
                    if (appels[0]++ < echecs) {
                        throw erreur;
                    }
                });
            } catch (RuntimeException e) {
                vue = e;
            }
            int limite = autre ? 1 : RepriseInterblocage.ESSAIS;
            assertEquals(Math.min(echecs + 1, limite), appels[0]);
            assertSame(echecs >= limite ? erreur : null, vue);
        }
    }
}
