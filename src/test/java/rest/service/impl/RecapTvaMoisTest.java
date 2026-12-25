package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import javax.persistence.EntityManager;
import javax.persistence.Query;
import org.junit.jupiter.api.Test;
import rest.service.BalanceService;
import rest.service.dto.BalanceParamsDTO;

/**
 * Recap TVA (seconde relecture du 24/12, point 11) : les ventes et la TVA deductible couvrent les memes mois, ecoules
 * ou en cours ; un bon date dans un mois a venir n'y entre pas.
 */
class RecapTvaMoisTest {

    private final Map<Integer, Object> bornes = new HashMap<>();
    private final List<BalanceParamsDTO> lus = new ArrayList<>();

    private static void poser(Object cible, String champ, Object valeur) throws Exception {
        Field f = cible.getClass().getDeclaredField(champ);
        f.setAccessible(true);
        f.set(cible, valeur);
    }

    /** Requete native factice : retient ses parametres et rend une liste vide. */
    private EntityManager base() {
        Query[] q = new Query[1];
        q[0] = (Query) Proxy.newProxyInstance(Query.class.getClassLoader(), new Class<?>[] { Query.class },
                (p, m, a) -> {
                    if ("setParameter".equals(m.getName())) {
                        bornes.put((Integer) a[0], a[1]);
                        return q[0];
                    }
                    return List.of();
                });
        return (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (p, m, a) -> q[0]);
    }

    private RecapTvaServiceImpl service() throws Exception {
        RecapTvaServiceImpl s = new RecapTvaServiceImpl();
        poser(s, "em", base());
        poser(s, "balanceService", Proxy.newProxyInstance(BalanceService.class.getClassLoader(),
                new Class<?>[] { BalanceService.class }, (p, m, a) -> {
                    lus.add((BalanceParamsDTO) a[0]);
                    return List.of();
                }));
        return s;
    }

    @Test
    void ventesEtDeductiblesSurLesMemesMois() throws Exception {
        Random alea = new Random(20261225L);
        for (int i = 0; i < 2000; i++) {
            LocalDate jour = LocalDate.of(2020, 1, 1).plusDays(alea.nextInt(2600));
            int annee = jour.getYear() - alea.nextInt(3);
            lus.clear();
            service().recap(annee, "1", true, jour);
            int mois = annee < jour.getYear() ? 12 : jour.getMonthValue();
            assertEquals(mois, lus.size());
            assertEquals(java.sql.Date.valueOf(LocalDate.of(annee, 1, 1)), bornes.get(1));
            assertEquals(java.sql.Date.valueOf(YearMonth.of(annee, mois).plusMonths(1).atDay(1)), bornes.get(2),
                    "bon exclu apres le dernier mois des ventes, annee " + annee + " vue le " + jour);
        }
    }
}
