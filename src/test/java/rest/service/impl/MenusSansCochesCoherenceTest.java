package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

import javax.persistence.EntityManager;
import javax.persistence.Query;

import org.junit.jupiter.api.Test;

import commonTasks.dto.BalanceDTO;
import commonTasks.dto.TableauBaordPhDTO;
import commonTasks.dto.VenteReglementReportDTO;
import rest.service.dto.BalanceParamsDTO;
import rest.service.dto.BalanceVenteItemDTO;
import util.Constant;

/**
 * Menus par paire du 18/12 : pour chaque ecran, un menu « tout compris » et un menu « sans produits coches » (lignes
 * hors chiffre d'affaires du menu « produits », bool_ACCOUNT = 0). Regle commune : tout compris = sans + produits
 * coches, et rien d'autre ne change.
 *
 * <p>
 * Cohérence sur des milliers de cas tires au hasard (graine fixe) :
 * <ul>
 * <li>balance et rapport d'activite ({@code buildVenteBalance}) : brut, achats, modes et marge different exactement de
 * la part des lignes cochees ; nombre de ventes, remise, TVA, tiers payant inchanges ; les especes hors CA ne sont plus
 * mises a part en tout compris (pas de double compte dans le total especes) ; jamais de montant negatif ;</li>
 * <li>tableau de bord ({@code calculerJourTableau}) sur des ventes simulees ligne a ligne (prix, remise, quantite,
 * lignes cochees, ventes entierement cochees, carnet, credit) : C.A net sans = lignes comptees moins leurs remises,
 * tout compris = toutes les lignes moins leurs remises, pour tout type de vente (l'ancien calcul retirait la part
 * comptant des reglements : carnet jamais retire, vente entierement cochee retiree sans etre comptee) ; TTC sans double
 * retrait ;</li>
 * <li>requetes : le jeton {ligneCa} est toujours remplace (bool_ACCOUNT en version sans, rien en tout compris).</li>
 * </ul>
 */
public class MenusSansCochesCoherenceTest {

    private static final int TIRAGES = 5000;

    private static long hasard(Random r, int max) {
        return r.nextInt(max + 1);
    }

    private static BalanceVenteItemDTO agregat(Random r) {
        long compte = hasard(r, 500_000);
        long horsCa = r.nextInt(3) == 0 ? 0 : hasard(r, 200_000); // parfois aucun produit coche
        long achat = hasard(r, 300_000);
        long achatHors = Math.min(achat, hasard(r, 100_000));
        long tva = hasard(r, 20_000);
        long tvaHors = horsCa == 0 ? 0 : Math.min(tva, hasard(r, 8_000));
        return BalanceVenteItemDTO.builder().montantTTCDetatil(BigDecimal.valueOf(compte))
                .montantTTCDetatilReal(BigDecimal.valueOf(compte + horsCa))
                .montantTTCDetatilToRemove(BigDecimal.valueOf(horsCa)).montantUg(BigDecimal.valueOf(hasard(r, 5000)))
                .flagedAmount(BigDecimal.ZERO).montantTva(BigDecimal.valueOf(tva)).montantTvaToRemove(tvaHors)
                .montantAchat(BigDecimal.valueOf(achat)).montantAchatDetatilToRemove(achatHors)
                .montantRemiseDetail(BigDecimal.valueOf(hasard(r, 3000)))
                .montantDiffere(BigDecimal.valueOf(hasard(r, 10_000))).totalVente((int) hasard(r, 40))
                .montantCredit(BigDecimal.valueOf(hasard(r, 50_000)))
                .montantRegle(BigDecimal.valueOf(hasard(r, 400_000))).build();
    }

    private static final String[] MODES = { Constant.MODE_ESP, Constant.MODE_CHEQUE, Constant.MODE_CB,
            Constant.MODE_VIREMENT, Constant.MODE_WAVE, Constant.TYPE_REGLEMENT_ORANGE };

    private static VenteReglementReportDTO reglement(Random r) {
        VenteReglementReportDTO x = new VenteReglementReportDTO();
        x.setTypeReglement(MODES[r.nextInt(MODES.length)]);
        x.setTypeVente(Constant.VENTE_COMPTANT_ID);
        long attendu = hasard(r, 300_000);
        x.setMontantAttentu(attendu);
        x.setMontant(attendu);
        x.setFlagedAmount(0);
        x.setUgNetAmount(0);
        x.setAmountNonCa(r.nextInt(3) == 0 ? 0 : Math.min(attendu, hasard(r, 80_000)));
        return x;
    }

    @Test
    public void balanceToutCompris_egale_sans_plus_produitsCoches() {
        Random r = new Random(18122026L);
        BalanceServiceImpl s = new BalanceServiceImpl();
        int avecCoches = 0;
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
            boolean checkUg = r.nextBoolean();
            long horsCa = items.stream().mapToLong(x -> x.getMontantTTCDetatilToRemove().longValue()).sum();
            long achatHors = items.stream().mapToLong(BalanceVenteItemDTO::getMontantAchatDetatilToRemove).sum();
            long tvaToutes = items.stream().mapToLong(x -> x.getMontantTva().longValue()).sum();
            long tvaHors = items.stream().mapToLong(BalanceVenteItemDTO::getMontantTvaToRemove).sum();
            long nonCa = regs.stream().mapToLong(VenteReglementReportDTO::getAmountNonCa).sum();
            long nonCaEsp = regs.stream().filter(x -> Constant.MODE_ESP.equals(x.getTypeReglement()))
                    .mapToLong(VenteReglementReportDTO::getAmountNonCa).sum();
            avecCoches += horsCa > 0 ? 1 : 0;

            BalanceDTO sans = s.buildVenteBalance(items, checkUg, false, regs, true);
            BalanceDTO tout = s.buildVenteBalance(items, checkUg, false, regs, false);
            BalanceDTO defaut = s.buildVenteBalance(items, checkUg, false, regs);
            String c = "tirage " + i;

            assertEquals(sans.getMontantTTC(), defaut.getMontantTTC(), "sans parametre = sans produits coches, " + c);
            assertEquals(sans.getMontantEsp(), defaut.getMontantEsp(), c);
            assertEquals(sans.getMontantTTC() + horsCa, tout.getMontantTTC(), "brut : tout = sans + coches, " + c);
            assertEquals(sans.getMontantNet() + horsCa, tout.getMontantNet(), "net : tout = sans + coches, " + c);
            assertEquals(sans.getMontantAchat() + achatHors, tout.getMontantAchat(), "achats, " + c);
            assertEquals(sans.getMarge() + horsCa - tvaHors - achatHors, tout.getMarge(), "marge, " + c);
            assertEquals(sans.getTotalModeReglement() + nonCa, tout.getTotalModeReglement(), "modes, " + c);
            assertEquals(sans.getMontantEsp() + nonCaEsp, tout.getMontantEsp(), "especes, " + c);
            assertEquals(nonCaEsp, sans.getMontantEspHorsCa(), "especes hors CA mises a part (sans), " + c);
            assertEquals(0L, tout.getMontantEspHorsCa(), "aucune especes hors CA en tout compris, " + c);
            assertEquals(sans.getMontantEsp() + sans.getMontantEspHorsCa(),
                    tout.getMontantEsp() + tout.getMontantEspHorsCa(), "total especes identique, " + c);
            assertEquals(sans.getNbreVente(), tout.getNbreVente(), "nombre de ventes, " + c);
            assertEquals(sans.getMontantRemise(), tout.getMontantRemise(), "remise, " + c);
            // contre-verification Codex (A2) : la TVA des lignes cochees sort de la version « sans »
            assertEquals(tvaToutes - tvaHors, sans.getMontantTva(), "TVA sans = lignes comptees, " + c);
            assertEquals(sans.getMontantTva() + tvaHors, tout.getMontantTva(), "TVA : tout = sans + coches, " + c);
            assertEquals(sans.getMontantTp(), tout.getMontantTp(), "tiers payant, " + c);
            assertEquals(sans.getMontantDiff(), tout.getMontantDiff(), "differe, " + c);
            assertTrue(tout.getMontantTTC() >= sans.getMontantTTC(), c);
            assertTrue(tout.getMontantEsp() >= 0 && sans.getMontantEsp() >= 0, c);
        }
        assertTrue(avecCoches > TIRAGES / 2, "jeu varie : des cas avec et sans produits coches");
    }

    /** Une ligne de vente simulee. */
    private static final class Ligne {
        final long prix;
        final long remise;
        final boolean comptee;

        Ligne(long prix, long remise, boolean comptee) {
            this.prix = prix;
            this.remise = remise;
            this.comptee = comptee;
        }
    }

    @Test
    public void tableauDeBord_caNet_sans_et_toutCompris_sur_ventes_simulees() {
        Random r = new Random(1812L);
        int ventesToutesCochees = 0, carnetsAvecCoches = 0, ancienEnEcart = 0;
        for (int jour = 0; jour < TIRAGES; jour++) {
            long ttcCompte = 0, net = 0, horsNet = 0, baseSans = 0, baseTout = 0, nonCaComptant = 0, clients = 0;
            int nv = 1 + r.nextInt(6);
            for (int v = 0; v < nv; v++) {
                String type = new String[] { "1", "2", "3" }[r.nextInt(3)];
                int forme = r.nextInt(4); // 0 : toutes comptees ; 1 : mixte ; 2 : toutes cochees ; 3 : mixte
                int nl = 1 + r.nextInt(4);
                boolean auMoinsUneCochee = false;
                for (int l = 0; l < nl; l++) {
                    long qte = 1 + r.nextInt(3);
                    long prix = qte * (100 + hasard(r, 9_900));
                    long remise = r.nextInt(4) == 0 ? hasard(r, (int) (prix / 10)) : 0;
                    boolean comptee = forme == 0 || (forme != 2 && r.nextBoolean());
                    auMoinsUneCochee |= !comptee;
                    Ligne x = new Ligne(prix, remise, comptee);
                    // ce que lit TABLEAU_BOARD_SQL (sans produits coches)
                    ttcCompte += x.comptee ? x.prix : 0;
                    horsNet += x.comptee ? 0 : x.prix - x.remise;
                    net += x.prix - x.remise; // m.montantNet : net de la vente entiere
                    baseSans += x.comptee ? x.prix - x.remise : 0;
                    baseTout += x.prix - x.remise;
                    if ("1".equals(type) && !x.comptee) {
                        nonCaComptant += x.prix; // amount_non_ca : comptant seulement, brut
                    }
                }
                clients++;
                ventesToutesCochees += forme == 2 ? 1 : 0;
                carnetsAvecCoches += "3".equals(type) && auMoinsUneCochee ? 1 : 0;
            }
            TableauBaordPhDTO sans = new TableauBaordPhDTO();
            BalanceServiceImpl.calculerJourTableau(sans, (int) ttcCompte, (int) net, 0, (int) horsNet, 0,
                    (int) nonCaComptant, (int) net);
            TableauBaordPhDTO tout = new TableauBaordPhDTO();
            BalanceServiceImpl.calculerJourTableau(tout, (int) (ttcCompte + horsNet), (int) net, 0, 0, 0, 0, (int) net);
            String c = "jour " + jour;
            // l'ancien calcul (net des ventes jointes moins la part comptant brute des reglements) sur le meme jour
            ancienEnEcart += (net - nonCaComptant) != baseSans ? 1 : 0;
            assertEquals(baseSans, sans.getMontantNet().longValue(), "C.A net sans = lignes comptees - remises, " + c);
            assertEquals(baseTout, tout.getMontantNet().longValue(), "C.A net tout compris = tout - remises, " + c);
            assertEquals(baseTout - baseSans, horsNet, "tout = sans + produits coches, " + c);
            assertEquals(ttcCompte, sans.getMontantTTC().longValue(), "TTC sans double retrait, " + c);
            assertTrue(sans.getMontantNet() >= 0 && tout.getMontantNet() >= sans.getMontantNet(), c);
            assertTrue(clients >= 1, c);
        }
        assertTrue(ventesToutesCochees > 100 && carnetsAvecCoches > 100,
                "jeu varie : ventes entierement cochees et carnets avec produits coches");
        assertTrue(ancienEnEcart > TIRAGES / 4, "le test aurait echoue sur l'ancien calcul : " + ancienEnEcart);
    }

    /** Les requetes envoyees pour une statistique TVA, avec une base simulee qui les garde. */
    private static List<String> requetesTva(boolean sansCoches) throws Exception {
        List<String> sqls = new ArrayList<>();
        EntityManager em = (EntityManager) Proxy.newProxyInstance(MenusSansCochesCoherenceTest.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (proxy, m, args) -> {
                    if ("createNativeQuery".equals(m.getName())) {
                        String sql = (String) args[0];
                        sqls.add(sql);
                        return Proxy.newProxyInstance(MenusSansCochesCoherenceTest.class.getClassLoader(),
                                new Class<?>[] { Query.class }, (q, qm, qa) -> {
                                    switch (qm.getName()) {
                                    case "getSingleResult":
                                        return sql.contains("t_emplacement") ? BigDecimal.ZERO : Integer.valueOf(1);
                                    case "getResultList":
                                        return new ArrayList<>();
                                    default:
                                        return q;
                                    }
                                });
                    }
                    if ("find".equals(m.getName())) {
                        return null;
                    }
                    throw new UnsupportedOperationException(m.getName());
                });
        BalanceServiceImpl s = new BalanceServiceImpl();
        Field f = BalanceServiceImpl.class.getDeclaredField("em");
        f.setAccessible(true);
        f.set(s, em);
        s.statistiqueTvaView(BalanceParamsDTO.builder().dtStart("2026-11-01").dtEnd("2026-11-30").emplacementId("1")
                .sansCoches(sansCoches).build());
        return sqls;
    }

    @Test
    public void jetonLigneCa_toujoursRemplace() throws Exception {
        String sans = requetesTva(true).stream().filter(x -> x.contains("d.valeurTva AS valeurTva")).findFirst()
                .orElseThrow(AssertionError::new);
        String tout = requetesTva(false).stream().filter(x -> x.contains("d.valeurTva AS valeurTva")).findFirst()
                .orElseThrow(AssertionError::new);
        assertFalse(sans.contains("{") || tout.contains("{"), "aucun repere restant");
        assertTrue(sans.contains("AND  d.`bool_ACCOUNT` "), "sans : lignes comptees seulement");
        assertTrue(tout.contains("AND  TRUE "), "tout compris : toutes les lignes");
        assertEquals(sans.replace("AND  d.`bool_ACCOUNT` ", "AND  TRUE "), tout, "seul le filtre change");
        assertTrue(BalanceParamsDTO.builder().build().isSansCoches(), "par defaut : comportement d'avant");
    }
}
