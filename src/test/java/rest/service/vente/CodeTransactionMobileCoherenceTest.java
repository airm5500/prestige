package rest.service.vente;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.VenteReglementDTO;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;
import util.MobileMoney;

/** Suite du plan du 27/12, point 3 : les 4 derniers caracteres d'une transaction mobile money. */
class CodeTransactionMobileCoherenceTest {

    private static final String[] MODES = { "1", "2", "3", "6", "7", "8", "9", "10" };

    private static VenteReglementDTO reglement(String mode, int montant, String code) {
        VenteReglementDTO r = new VenteReglementDTO();
        r.setTypeReglement(mode);
        r.setMontant(montant);
        r.setMontantAttentu(montant);
        r.setMontantVerse(montant);
        r.setCodeTransaction(code);
        return r;
    }

    private static ClotureVenteParams vente(String essai, VenteReglementDTO... l) {
        ClotureVenteParams p = new ClotureVenteParams();
        p.setEssaiCloture(essai);
        p.setReglements(new LinkedHashSet<>(List.of(l)));
        return p;
    }

    private static String mobile() {
        for (String m : MODES) {
            if (MobileMoney.est(m)) {
                return m;
            }
        }
        throw new AssertionError("aucun mode mobile money parmi les modes essayes");
    }

    @Test
    void normalisation() {
        assertEquals("4F9A", CodeTransactionMobile.normaliser("4f9a"));
        assertEquals("4F9A", CodeTransactionMobile.normaliser("MP261227.1012.4f-9a"));
        assertEquals("0042", CodeTransactionMobile.normaliser(" 00 42 "));
        for (String s : new String[] { null, "", "   ", "123", "1-2-3", "..--", "éàç1" }) {
            assertNull(CodeTransactionMobile.normaliser(s), String.valueOf(s));
        }
    }

    @Test
    void refusSeulementPourUnePartMobileSansCodeALEcran() {
        String m = mobile();
        assertNotNull(CodeTransactionMobile.refus(vente("e", reglement(m, 1000, null)), true));
        assertNotNull(CodeTransactionMobile.refus(vente("e", reglement("1", 995, null), reglement(m, 5, null)), true),
                "une petite part mobile suffit");
        assertNull(CodeTransactionMobile.refus(vente("e", reglement(m, 1000, null)), false), "parametre a 0");
        assertNull(CodeTransactionMobile.refus(vente("e", reglement(m, 1000, "12ab")), true));
        assertNull(CodeTransactionMobile.refus(vente("e", reglement("1", 1000, null)), true), "especes seules");
        assertNull(CodeTransactionMobile.refus(vente("e", reglement(m, 0, null)), true), "part nulle");
        assertNull(CodeTransactionMobile.refus(vente(null, reglement(m, 1000, null)), true), "application mobile");
        assertNotNull(CodeTransactionMobile.refus(vente(null, reglement(m, 1000, "12")), true), "code trop court");
        assertNull(CodeTransactionMobile.refus(null, true));
        /* relecture de Codex : parametre a 0, un code fourni est oublie */
        ClotureVenteParams p0 = vente(null, reglement(m, 1000, "TX987654"));
        CodeTransactionMobile.oublier(p0);
        CodeTransactionMobile.oublier(null);
        assertNull(CodeTransactionMobile.aEnregistrer(p0.getReglements().iterator().next()),
                "parametre a 0 : rien d'enregistre");
    }

    /** 5 000 ventes : accepte = chaque part mobile a un code de 4 ; jamais de code sur un autre mode. */
    @Test
    void coherenceSurDesVentesAuHasard() {
        Random h = new Random(20261227L);
        String[] codes = { null, "", "1", "12-3", "1234", "ab12", "MP2612.99zz", "    " };
        for (int i = 0; i < 5000; i++) {
            List<VenteReglementDTO> l = new ArrayList<>();
            int n = 1 + h.nextInt(4);
            for (int k = 0; k < n; k++) {
                l.add(reglement(MODES[h.nextInt(MODES.length)], h.nextInt(5) == 0 ? 0 : 5 * (1 + h.nextInt(4000)),
                        codes[h.nextInt(codes.length)]));
            }
            boolean complet = true;
            for (VenteReglementDTO r : l) {
                String c = CodeTransactionMobile.aEnregistrer(r);
                boolean part = MobileMoney.est(r.getTypeReglement()) && r.getMontant() > 0;
                assertTrue(part || c == null, "code sur un mode qui n'est pas du mobile money");
                assertTrue(c == null || c.matches("[0-9A-Z]{4}"), c);
                complet &= !part || c != null;
            }
            ClotureVenteParams p = vente("e", l.toArray(new VenteReglementDTO[0]));
            if (p.getReglements().size() == l.size()) {
                assertEquals(complet, CodeTransactionMobile.refus(p, true) == null, "vente " + i);
            }
            assertNull(CodeTransactionMobile.refus(p, false));
        }
    }

    /** Vente assurance avec lignes au comptant : le code suit chaque morceau du reglement coupe en deux. */
    @Test
    void codeGardeSurLesDeuxVentesDUnReglementCoupe() {
        Random h = new Random(27L);
        String m = mobile();
        for (int i = 0; i < 2000; i++) {
            int total = 10 + 5 * h.nextInt(4000), comptant = 5 * h.nextInt(total / 5 + 1);
            List<Set<VenteReglementDTO>> deux = LigneComptant.repartirReglements(List.of(reglement(m, total, "ZX81")),
                    comptant);
            int somme = 0;
            for (Set<VenteReglementDTO> s : deux) {
                for (VenteReglementDTO r : s) {
                    somme += r.getMontant();
                    assertTrue(r.getMontant() == 0 || "ZX81".equals(CodeTransactionMobile.aEnregistrer(r)));
                }
            }
            assertEquals(total, somme);
        }
    }
}
