package rest.service.impl.fusion;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;

/**
 * Coherence de la fusion de produits (notice NOTICE_FUSION_PRODUITS.md) : des milliers de paires de fiches tirees au
 * hasard (graine fixe), et pour chacune les regles qui doivent toujours tenir : stock conserve par emplacement, source
 * a zero, mouvements de meme quantite (debut - quantite = fin), chaque lot traite une fois et additionne seulement si
 * le numero existe sur la cible, une seule ligne active par grossiste sur la cible, codes sans espaces, code
 * secondaire.
 */
class FusionPlanCoherenceTest {

    private static final long GRAINE = 20261213L;
    private static final int CAS = 8000;
    private static final String[] EMPLACEMENTS = { "1", "2", "3", "4" };
    private static final String[] GROSSISTES = { "G1", "G2", "G3", "G4", "G5" };

    private static String codeAvecBlancs(Random r, String base) {
        switch (r.nextInt(5)) {
        case 0:
            return " " + base;
        case 1:
            return base + "  ";
        case 2:
            return base.substring(0, 2) + " " + base.substring(2);
        default:
            return base;
        }
    }

    private static FusionPlan.Fiche fiche(Random r, String prefixe, int idx) {
        FusionPlan.Fiche f = new FusionPlan.Fiche();
        for (String e : EMPLACEMENTS) {
            if (r.nextInt(3) > 0) {
                f.stocks.put(e, r.nextInt(4) == 0 ? 0 : r.nextInt(500));
            }
        }
        f.reserve = r.nextInt(3) == 0 ? r.nextInt(40) : 0;
        int nLots = r.nextInt(6);
        for (int i = 0; i < nLots; i++) {
            String num = r.nextInt(6) == 0 ? null : "L" + r.nextInt(8);
            f.lots.add(new FusionPlan.Lot(prefixe + "lot" + idx + "-" + i,
                    num == null ? null : codeAvecBlancs(r, num + "00"), r.nextInt(200)));
        }
        int nCodes = r.nextInt(4);
        Set<String> deja = new HashSet<>();
        for (int i = 0; i < nCodes; i++) {
            String g = GROSSISTES[r.nextInt(GROSSISTES.length)];
            if (!deja.add(g) && r.nextInt(4) > 0) {
                continue;
            }
            String code = r.nextInt(8) == 0 ? null : codeAvecBlancs(r, String.valueOf(1000000 + r.nextInt(30)));
            f.codes.add(new FusionPlan.Code(prefixe + "fg" + idx + "-" + i, g, code));
        }
        f.cip = codeAvecBlancs(r, String.valueOf(9994400 + r.nextInt(5)));
        f.cip2 = r.nextInt(5) == 0 ? "1234567" : null;
        f.ean = r.nextInt(2) == 0 ? codeAvecBlancs(r, "3400930000" + r.nextInt(10)) : null;
        return f;
    }

    private static String dump(java.util.List<FusionPlan.Code> l) {
        StringBuilder b = new StringBuilder();
        for (FusionPlan.Code x : l) {
            b.append('[').append(x.grossisteId).append(':').append(x.code).append(']');
        }
        return b.toString();
    }

    private static boolean propre(String s) {
        return s == null || !s.matches(".*[\\s\\u00A0].*");
    }

    @Test
    void reglesToujoursVraies() {
        Random r = new Random(GRAINE);
        int transferts = 0, additions = 0, remplacements = 0, deplacements = 0, secondaires = 0;
        for (int k = 0; k < CAS; k++) {
            FusionPlan.Fiche s = fiche(r, "s", k), c = fiche(r, "c", k);
            FusionPlan p = FusionPlan.calculer(s, c);

            // stock : conserve par emplacement, source a zero, mouvements coherents
            Map<String, Integer> sa = p.stocksSourceApres(s), ca = p.stocksCibleApres(c);
            Set<String> tous = new TreeSet<>(s.stocks.keySet());
            tous.addAll(c.stocks.keySet());
            for (String e : tous) {
                int avant = s.stocks.getOrDefault(e, 0) + c.stocks.getOrDefault(e, 0);
                int apres = sa.getOrDefault(e, 0) + ca.getOrDefault(e, 0);
                assertEquals(avant, apres, "stock conserve, cas " + k + " empl " + e);
                assertEquals(0, (int) sa.getOrDefault(e, 0), "source a zero, cas " + k);
                assertTrue(ca.getOrDefault(e, 0) >= 0);
            }
            Set<String> vus = new HashSet<>();
            for (FusionPlan.Transfert t : p.transferts) {
                assertTrue(vus.add(t.emplacement), "un seul transfert par emplacement");
                assertTrue(t.quantite > 0, "jamais de mouvement nul");
                assertEquals(t.sourceAvant - t.quantite, t.sourceApres());
                assertEquals(t.cibleAvant + t.quantite, t.cibleApres());
                assertEquals((int) s.stocks.get(t.emplacement), t.sourceAvant);
                assertEquals((int) c.stocks.getOrDefault(t.emplacement, 0), t.cibleAvant);
                transferts++;
            }
            long nonNuls = s.stocks.values().stream().filter(q -> q > 0).count();
            assertEquals(nonNuls, p.transferts.size(), "un transfert par emplacement non nul");
            assertEquals(s.stocks.values().stream().mapToInt(Integer::intValue).sum(), p.quantiteTotale());
            assertEquals(s.reserve, p.reserveTransferee);

            // lots : chacun une fois ; additionne seulement si le numero (sans blancs) existe sur la cible
            assertEquals(s.lots.size(), p.lots.size());
            Map<String, Integer> numerosCible = new HashMap<>();
            for (FusionPlan.Lot l : c.lots) {
                String n = FusionPlan.nettoyer(l.numero);
                if (n != null) {
                    numerosCible.putIfAbsent(n, 0);
                }
            }
            Set<String> lotsVus = new HashSet<>();
            for (FusionPlan.LotAction a : p.lots) {
                assertTrue(lotsVus.add(a.lot.id));
                String n = FusionPlan.nettoyer(a.lot.numero);
                assertEquals(n != null && numerosCible.containsKey(n), a.additionne(), "addition des lots, cas " + k);
                if (a.additionne()) {
                    additions++;
                }
            }

            // codes : une seule ligne active par grossiste sur la cible, codes sans blancs
            Map<String, String> actifsCible = new HashMap<>();
            for (FusionPlan.Code cc : c.codes) {
                actifsCible.putIfAbsent(cc.grossisteId, FusionPlan.nettoyer(cc.code));
            }
            for (FusionPlan.CodeAction a : p.codes) {
                assertTrue(propre(a.codeNettoye), "code sans blancs");
                if (a.deplace()) {
                    assertFalse(actifsCible.containsKey(a.code.grossisteId),
                            "deplace seulement si la cible n'a pas ce grossiste, cas " + k);
                    actifsCible.put(a.code.grossisteId, a.codeNettoye);
                    deplacements++;
                } else {
                    assertTrue(actifsCible.containsKey(a.code.grossisteId));
                    String avant = actifsCible.get(a.code.grossisteId);
                    assertEquals(avant != null ? avant : a.codeNettoye, a.codeCibleApres,
                            "code garde, cas " + k + " src=" + dump(s.codes) + " cib=" + dump(c.codes));
                    assertTrue(propre(a.codeCibleApres));
                    actifsCible.put(a.code.grossisteId, a.codeCibleApres);
                    remplacements++;
                }
            }

            // code secondaire et EAN
            String cs = FusionPlan.nettoyer(s.cip), cc = FusionPlan.nettoyer(c.cip);
            boolean attendu = cs != null && !cs.equals(cc) && FusionPlan.nettoyer(c.cip2) == null;
            assertEquals(attendu, p.cip2CibleApres != null, "code secondaire, cas " + k);
            if (attendu) {
                assertEquals(cs, p.cip2CibleApres);
                secondaires++;
            }
            assertTrue(propre(p.cipSourceNettoye) && propre(p.cip2CibleApres) && propre(p.eanCibleApres));
            if (FusionPlan.nettoyer(c.ean) != null) {
                assertNull(p.eanCibleApres, "EAN de la cible garde");
            } else if (FusionPlan.nettoyer(s.ean) != null) {
                assertNotNull(p.eanCibleApres);
            }
        }
        // jeux varies : chaque branche a bien ete exercee
        assertTrue(
                transferts > 1000 && additions > 100 && remplacements > 100 && deplacements > 100 && secondaires > 100,
                transferts + "/" + additions + "/" + remplacements + "/" + deplacements + "/" + secondaires);
    }

    @Test
    void stockNegatifRefuse() {
        FusionPlan.Fiche s = new FusionPlan.Fiche(), c = new FusionPlan.Fiche();
        s.stocks.put("1", -2);
        assertThrows(IllegalArgumentException.class, () -> FusionPlan.calculer(s, c));
    }

    @Test
    void casReelFerke() {
        // fiche du 29/05 (espace devant le code, stock 3) absorbee par celle du 16/11 (stock 2), meme grossiste
        FusionPlan.Fiche s = new FusionPlan.Fiche(), c = new FusionPlan.Fiche();
        s.stocks.put("1", 3);
        c.stocks.put("1", 2);
        s.cip = " 9994499";
        c.cip = "9994499";
        s.codes.add(new FusionPlan.Code("fgS", "51217123531215794892", " 9994499"));
        c.codes.add(new FusionPlan.Code("fgC", "51217123531215794892", "9994499"));
        FusionPlan p = FusionPlan.calculer(s, c);
        assertEquals(1, p.transferts.size());
        assertEquals(3, p.transferts.get(0).quantite);
        assertEquals(5, p.transferts.get(0).cibleApres());
        assertEquals("9994499", p.cipSourceNettoye);
        assertNull(p.cip2CibleApres, "meme code une fois nettoye : pas de code secondaire");
        assertEquals("9994499", p.codes.get(0).codeCibleApres);
        assertFalse(p.codes.get(0).deplace());
    }

    @Test
    void mentionTientEn60Caracteres() {
        String m = FusionProduitService.mention("9994499", new java.util.Date(0),
                "Prenom-tres-long Nom-encore-plus-long-que-prevu");
        assertTrue(m.length() <= 60, m);
        assertTrue(m.startsWith("Fusionnée dans 9994499 le "));
    }
}
