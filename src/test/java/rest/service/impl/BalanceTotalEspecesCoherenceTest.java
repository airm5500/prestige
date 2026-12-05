package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import commonTasks.dto.SummaryDTO;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.dto.BalanceVenteItemDTO;

/**
 * Demande du 04/12 (balance vente caisse) : total des especes = especes des ventes + especes de TOUS les mouvements de
 * caisse (entrees, sorties negatives, reglements tiers payant et differes, ticket monnaie garde et rembourse), meme
 * regle que le « Total espèce » du ticket Z ; les mouvements regles par un autre mode n'y entrent pas. 5 000 tirages,
 * graine fixe.
 */
class BalanceTotalEspecesCoherenceTest {

    private static final String[] TYPES = { "1", "2", "3", "4", "5", "11", "12" };

    @Test
    void totalEspecesDeLaVentilation() {
        Random r = new Random(4122026L);
        for (int i = 0; i < 5000; i++) {
            SummaryDTO s = new SummaryDTO();
            long ventes = r.nextInt(3) == 0 ? 0 : r.nextInt(3_000_000);
            s.setMontantEsp(ventes);
            long horsCa = r.nextInt(3) == 0 ? 0 : r.nextInt(200_000);
            s.setMontantEspHorsCa(horsCa);
            List<BalanceVenteItemDTO> mvts = new ArrayList<>();
            long esp = 0;
            for (String t : TYPES) {
                if (r.nextBoolean()) {
                    continue;
                }
                long signe = "4".equals(t) || "12".equals(t) ? -1 : 1;
                long total = signe * r.nextInt(400_000);
                long especes = total == 0 ? 0 : signe * (long) (Math.abs(total) * r.nextDouble());
                esp += especes;
                mvts.add(BalanceVenteItemDTO.builder().typeMvtCaisse(t).montantTTC(BigDecimal.valueOf(total))
                        .montantEspeces(r.nextInt(10) == 0 && especes == 0 ? null : BigDecimal.valueOf(especes))
                        .nombre(1 + r.nextInt(9)).build());
            }
            JSONObject v = VentilationBalance.construire(new ArrayList<>(), s, new ArrayList<>(), mvts);
            JSONObject te = v.getJSONObject("caisse").getJSONObject("totalEspeces");
            assertEquals(ventes, te.getLong("ventes"), "tirage " + i);
            assertEquals(esp, te.getLong("mouvements"), "tirage " + i);
            assertEquals(horsCa, te.getLong("horsCa"), "tirage " + i);
            assertEquals(ventes + horsCa + esp, te.getLong("montant"), "tirage " + i);
            assertEquals(te.getLong("montant"), VentilationBalance.totalEspeces(ventes, horsCa, esp));
            long parLigne = 0;
            for (BalanceVenteItemDTO m : mvts) {
                parLigne += BalanceServiceImpl.especesDuMouvement(m);
            }
            assertEquals(esp, parLigne);
        }
    }
}
