package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import javax.persistence.EntityManager;

import org.junit.jupiter.api.Test;

import commonTasks.dto.BalanceDTO;
import commonTasks.dto.Params;
import commonTasks.dto.TableauBaordPhDTO;
import commonTasks.dto.VenteReglementReportDTO;
import dal.TParameters;
import rest.service.dto.BalanceParamsDTO;
import rest.service.dto.BalanceVenteItemDTO;
import util.Constant;

/**
 * Unites gratuites : reglage « UG deduites / comptees » des ecrans de chiffre (conception validee le 20/12).
 *
 * <p>
 * Regle : en « UG comptees », la part UG enregistree avec la vente n'est pas retiree ; la difference entre les deux
 * positions est exactement cette part, et rien d'autre ne change. Verifie sur des milliers de cas tires au hasard
 * (graine fixe) :
 * <ul>
 * <li>{@code ugDeduites} : retire seulement si KEY_CHECK_UG = 1 et position par defaut (avecUg = false) ; parametre
 * absent, 0, illisible ou position « comptees » : rien n'est retire ;</li>
 * <li>balance et rapport d'activite ({@code buildVenteBalance}) : brut et net differents exactement de la part UG des
 * ventes, especes de la part UG des reglements comptant ; TVA, remise, achats, nombre de ventes et credit inchanges
 * ;</li>
 * <li>tableau de bord ({@code calculerJourTableau}) : C.A net, TTC et total des modes differents exactement de la part
 * UG du jour ;</li>
 * <li>Ticket Z ({@code chiffreAffairesCaisse}) : la position « UG deduites » retire exactement la part UG ;</li>
 * <li>valeurs par defaut : BalanceParamsDTO.avecUg = false, Params.avecUg et Params.deduireUg = false (comportement
 * d'avant pour tout appelant qui ne les donne pas).</li>
 * </ul>
 */
public class UgDeduitesCoherenceTest {

    private static final int TIRAGES = 5000;

    private static long hasard(Random r, int max) {
        return r.nextInt(max + 1);
    }

    private static BalanceVenteItemDTO agregat(Random r) {
        long compte = hasard(r, 500_000);
        long horsCa = r.nextInt(3) == 0 ? 0 : hasard(r, 100_000);
        long ug = r.nextInt(4) == 0 ? 0 : Math.min(compte, hasard(r, 60_000)); // parfois aucune UG
        long achat = hasard(r, 300_000);
        return BalanceVenteItemDTO.builder().montantTTCDetatil(BigDecimal.valueOf(compte))
                .montantTTCDetatilReal(BigDecimal.valueOf(compte + horsCa))
                .montantTTCDetatilToRemove(BigDecimal.valueOf(horsCa)).montantUg(BigDecimal.valueOf(ug))
                .flagedAmount(BigDecimal.ZERO).montantTva(BigDecimal.valueOf(hasard(r, 20_000))).montantTvaToRemove(0L)
                .montantAchat(BigDecimal.valueOf(achat)).montantAchatDetatilToRemove(Math.min(achat, hasard(r, 50_000)))
                .montantRemiseDetail(BigDecimal.valueOf(Math.min(compte - ug, hasard(r, 3000)))) // remise <= vente
                .montantDiffere(BigDecimal.valueOf(hasard(r, 10_000))).totalVente((int) hasard(r, 40))
                .montantCredit(BigDecimal.valueOf(hasard(r, 50_000)))
                .montantRegle(BigDecimal.valueOf(hasard(r, 400_000))).build();
    }

    private static final String[] MODES = { Constant.MODE_ESP, Constant.MODE_CHEQUE, Constant.MODE_CB,
            Constant.MODE_WAVE };

    private static VenteReglementReportDTO reglement(Random r) {
        VenteReglementReportDTO x = new VenteReglementReportDTO();
        x.setTypeReglement(MODES[r.nextInt(MODES.length)]);
        x.setTypeVente(Constant.VENTE_COMPTANT_ID);
        long attendu = hasard(r, 300_000);
        x.setMontantAttentu(attendu);
        x.setMontant(attendu);
        x.setFlagedAmount(0);
        x.setUgNetAmount(r.nextInt(3) == 0 ? 0 : Math.min(attendu, hasard(r, 40_000)));
        x.setAmountNonCa(r.nextInt(3) == 0 ? 0 : Math.min(attendu, hasard(r, 30_000)));
        return x;
    }

    @Test
    public void balance_comptees_moins_deduites_egale_partUg() {
        Random r = new Random(20122026L);
        BalanceServiceImpl s = new BalanceServiceImpl();
        int avecUg = 0;
        for (int i = 0; i < TIRAGES; i++) {
            List<BalanceVenteItemDTO> items = new ArrayList<>();
            List<VenteReglementReportDTO> regs = new ArrayList<>();
            int n = 1 + r.nextInt(4), m = r.nextInt(6);
            for (int k = 0; k < n; k++) {
                items.add(agregat(r));
            }
            for (int k = 0; k < m; k++) {
                regs.add(reglement(r));
            }
            boolean sansCoches = r.nextBoolean();
            long ug = items.stream().mapToLong(x -> x.getMontantUg().longValue()).sum();
            long ugReglements = regs.stream().mapToLong(VenteReglementReportDTO::getUgNetAmount).sum();
            avecUg += ug > 0 ? 1 : 0;
            BalanceDTO deduites = s.buildVenteBalance(items, true, false, regs, sansCoches);
            BalanceDTO comptees = s.buildVenteBalance(items, false, false, regs, sansCoches);
            String c = "tirage " + i + (sansCoches ? " (sans coches)" : " (tout compris)");

            assertEquals(deduites.getMontantTTC() + ug, comptees.getMontantTTC(),
                    "brut : comptees = deduites + UG, " + c);
            assertEquals(deduites.getMontantNet() + ug, comptees.getMontantNet(),
                    "net : comptees = deduites + UG, " + c);
            long modesD = deduites.getMontantEsp() + deduites.getMontantCheque() + deduites.getMontantCB()
                    + deduites.getMontantWave();
            long modesC = comptees.getMontantEsp() + comptees.getMontantCheque() + comptees.getMontantCB()
                    + comptees.getMontantWave();
            assertEquals(modesD + ugReglements, modesC, "modes : comptees = deduites + UG des reglements, " + c);
            assertEquals(deduites.getMontantTva(), comptees.getMontantTva(), "TVA inchangee, " + c);
            assertEquals(deduites.getMontantRemise(), comptees.getMontantRemise(), "remise inchangee, " + c);
            assertEquals(deduites.getMontantAchat(), comptees.getMontantAchat(), "achats inchanges, " + c);
            assertEquals(deduites.getNbreVente(), comptees.getNbreVente(), "nombre de ventes inchange, " + c);
            assertEquals(deduites.getMontantTp(), comptees.getMontantTp(), "tiers payant inchange, " + c);
            assertTrue(comptees.getMontantTTC() >= 0 && comptees.getMontantNet() >= 0, "jamais negatif, " + c);
        }
        assertTrue(avecUg > TIRAGES / 2, "jeu varie : des tirages avec et sans UG");
    }

    @Test
    public void tableauDeBord_comptees_moins_deduites_egale_partUg() {
        Random r = new Random(2012L);
        for (int i = 0; i < TIRAGES; i++) {
            int ttc = (int) hasard(r, 900_000);
            int net = (int) hasard(r, 900_000);
            int ug = r.nextInt(4) == 0 ? 0 : (int) Math.min(ttc, hasard(r, 80_000));
            int hors = (int) hasard(r, 50_000), flaged = r.nextInt(5) == 0 ? (int) hasard(r, 10_000) : 0;
            int nonCa = (int) hasard(r, 30_000), attendu = (int) hasard(r, 900_000);
            TableauBaordPhDTO d = new TableauBaordPhDTO();
            TableauBaordPhDTO c = new TableauBaordPhDTO();
            BalanceServiceImpl.calculerJourTableau(d, ttc, net, ug, hors, flaged, nonCa, attendu);
            BalanceServiceImpl.calculerJourTableau(c, ttc, net, 0, hors, flaged, nonCa, attendu);
            String t = "tirage " + i;
            assertEquals((long) (d.getMontantNet() + ug), (long) c.getMontantNet(), "C.A net, " + t);
            assertEquals((long) (d.getMontantTTC() + ug), (long) c.getMontantTTC(), "TTC, " + t);
            assertEquals(d.getTotalModeReglement() + ug, c.getTotalModeReglement(), "modes, " + t);
        }
    }

    @Test
    public void ticketZ_deduites_retire_exactement_partUg() {
        Random r = new Random(201226L);
        for (int i = 0; i < TIRAGES; i++) {
            long ca = hasard(r, 2_000_000), ug = r.nextInt(3) == 0 ? 0 : Math.min(ca, hasard(r, 100_000));
            assertEquals(ca - ug, TicketZCalculs.chiffreAffairesCaisse(ca, ug), "tirage " + i);
            assertEquals(ca, TicketZCalculs.chiffreAffairesCaisse(ca, 0), "comptees : CA inchange, tirage " + i);
        }
    }

    /** ugDeduites selon la valeur de KEY_CHECK_UG et la position du bouton. */
    @Test
    public void ugDeduites_seulement_si_parametre_actif_et_position_par_defaut() throws Exception {
        String[] valeurs = { null, "0", "1", " 1 ", "x", "2" };
        boolean[] actif = { false, false, true, true, false, false };
        for (int i = 0; i < valeurs.length; i++) {
            BalanceServiceImpl s = new BalanceServiceImpl();
            String v = valeurs[i];
            EntityManager em = (EntityManager) Proxy.newProxyInstance(UgDeduitesCoherenceTest.class.getClassLoader(),
                    new Class<?>[] { EntityManager.class }, (proxy, m, args) -> {
                        if ("find".equals(m.getName()) && Constant.KEY_CHECK_UG.equals(args[1])) {
                            if (v == null) {
                                return null;
                            }
                            TParameters tp = new TParameters();
                            tp.setStrKEY(Constant.KEY_CHECK_UG);
                            tp.setStrVALUE(v);
                            return tp;
                        }
                        return null;
                    });
            Field f = BalanceServiceImpl.class.getDeclaredField("em");
            f.setAccessible(true);
            f.set(s, em);
            Method ugDeduites = BalanceServiceImpl.class.getDeclaredMethod("ugDeduites", BalanceParamsDTO.class);
            ugDeduites.setAccessible(true);
            assertEquals(actif[i], ugDeduites.invoke(s, BalanceParamsDTO.builder().build()),
                    "position par defaut, KEY_CHECK_UG = " + v);
            assertFalse((Boolean) ugDeduites.invoke(s, BalanceParamsDTO.builder().avecUg(true).build()),
                    "position « comptees », KEY_CHECK_UG = " + v);
        }
    }

    @Test
    public void valeurs_par_defaut_inchangees() {
        assertFalse(BalanceParamsDTO.builder().build().isAvecUg(), "BalanceParamsDTO : UG deduites par defaut");
        assertFalse(new BalanceParamsDTO().isAvecUg(), "BalanceParamsDTO (constructeur) : UG deduites par defaut");
        Params p = new Params();
        assertFalse(p.isAvecUg(), "Params : avecUg absent = false");
        assertFalse(p.isDeduireUg(), "Params : deduireUg absent = false (le Z compte les UG)");
        p.setAvecUg(Boolean.TRUE);
        p.setDeduireUg(Boolean.TRUE);
        assertTrue(p.isAvecUg() && p.isDeduireUg());
    }
}
