package rest.service.ticket;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.VenteReglementDTO;
import dal.TFamille;
import dal.TPreenregistrement;
import dal.TPreenregistrementDetail;
import java.lang.reflect.Proxy;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import javax.persistence.EntityManager;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import rest.service.vente.LigneComptant;
import util.NumberUtils;

/**
 * Defaut du 29/12 (clementine) : vente assurance avec remise et une ligne au comptant ; part exacte 4 928, comptant
 * exact 2 694. Ecran, caisse et ticket combine : 7 620 = 4 925 + 2 695 ; le ticket assurance demandait 4 930. Regle
 * (retour du 03/12) : la part imprimee est celle que la caisse encaisse.
 */
class PartClientVenteLieeCoherenceTest {

    private static TPreenregistrement comptant(int prix, int remise) {
        TPreenregistrement v = new TPreenregistrement("VNO");
        v.setIntPRICE(prix);
        v.setIntPRICEREMISE(remise);
        return v;
    }

    /** Ce que la cloture impute a la vente assurance quand le client regle le net de l'ecran (code de la cloture). */
    private static int encaisseSurAssurance(int netEcran, int prixComptant, int remiseComptant) {
        TPreenregistrementDetail d = new TPreenregistrementDetail("L");
        TFamille f = new TFamille("F");
        f.setBoolACCOUNT(true);
        f.setIntPAF(0);
        d.setLgFAMILLEID(f);
        d.setIntQUANTITY(1);
        d.setIntPRICE(prixComptant);
        d.setIntPRICEREMISE(remiseComptant);
        d.setMontantTva(0);
        d.setComptant(true);
        VenteReglementDTO r = new VenteReglementDTO();
        r.setTypeReglement("1");
        r.setMontant(netEcran);
        r.setMontantVerse(netEcran);
        Set<VenteReglementDTO> reglements = new LinkedHashSet<>();
        reglements.add(r);
        ClotureVenteParams vo = new ClotureVenteParams();
        vo.setMontantPaye(netEcran);
        vo.setMontantRecu(netEcran);
        vo.setTypeRegleId("1");
        vo.setReglements(reglements);
        LigneComptant.parametresVenteComptant(vo, List.of(d), "VNO");
        return vo.getMontantPaye();
    }

    @Test
    @DisplayName("Cas de clementine : part 4928, comptant 2835 - 141 -> 4925 imprimé, comme la caisse, et non 4930")
    void casDeClementine() {
        assertEquals(4925, encaisseSurAssurance(7620, 2835, 141));
        assertEquals(4925, TicketCombine.partClientImprimee(4928, comptant(2835, 141)));
    }

    @Test
    @DisplayName("Contre-écriture d'annulation : même montant, négatif")
    void contreEcriture() {
        assertEquals(-4925, TicketCombine.partClientImprimee(-4928, comptant(2835, 141)));
        assertEquals(-4930, TicketCombine.partClientImprimee(-4928, null));
    }

    /** Lecture en base simulee : les ventes donnees, par identifiant. */
    private static EntityManager base(TPreenregistrement... ventes) {
        return (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, (o, m, a) -> {
                    if (!"find".equals(m.getName())) {
                        throw new UnsupportedOperationException(m.getName());
                    }
                    return Arrays.stream(ventes).filter(v -> v.getLgPREENREGISTREMENTID().equals(a[1])).findFirst()
                            .orElse(null);
                });
    }

    @Test
    @DisplayName("Lien lu en base : réciproque seulement ; la contre-écriture suit la vente annulée ; lien absent ou perdu : arrondi seul")
    void lienEnBase() {
        TPreenregistrement vo = new TPreenregistrement("VO");
        vo.setIntCUSTPART(4928);
        vo.setLgVENTELIEEID("VNO");
        TPreenregistrement vno = comptant(2835, 141);
        vno.setLgVENTELIEEID("VO");
        assertEquals(4925, TicketCombine.partClientImprimee(base(vo, vno), vo));
        TPreenregistrement contre = new TPreenregistrement("ANNUL");
        contre.setIntCUSTPART(-4928);
        contre.setLgPARENTID("VO");
        assertEquals(-4925, TicketCombine.partClientImprimee(base(vo, vno, contre), contre));
        TPreenregistrement modifiee = new TPreenregistrement("COPIE");
        modifiee.setIntCUSTPART(4928);
        modifiee.setLgPARENTID("VO");
        assertEquals(4930, TicketCombine.partClientImprimee(base(vo, vno, modifiee), modifiee));
        assertEquals(4930, TicketCombine.partClientImprimee(base(vo), vo));
        vno.setLgVENTELIEEID("AUTRE");
        assertEquals(4930, TicketCombine.partClientImprimee(base(vo, vno), vo));
        vo.setLgVENTELIEEID(null);
        assertEquals(4930, TicketCombine.partClientImprimee(base(vo), vo));
        vo.setIntCUSTPART(null);
        assertEquals(0, TicketCombine.partClientImprimee(base(vo), vo));
    }

    @Test
    @DisplayName("Sans vente liée : arrondi au plus proche, inchangé")
    void sansVenteLiee() {
        for (int part = 0; part < 20_000; part++) {
            assertEquals(NumberUtils.arrondiModuloOfNumber(part, 5).intValue(),
                    TicketCombine.partClientImprimee(part, null), "part " + part);
        }
    }

    @Test
    @DisplayName("20 000 ventes liées (graine fixe) : part imprimée = encaissé sur l'assurance = ticket combiné, à moins de 8 F de la part exacte")
    void ventesLiees() {
        Random r = new Random(20261229L);
        int differents = 0;
        for (int i = 0; i < 20_000; i++) {
            int part = r.nextInt(10) == 0 ? 0 : r.nextInt(100_000);
            int prix = (1 + r.nextInt(4_000)) * 5;
            int remise = prix * r.nextInt(21) / 100;
            /* attendus calcules ici, sans les fonctions d'arrondi de l'application */
            int netEcran = (part + prix - remise + 2) / 5 * 5;
            int comptantEcran = (prix - remise + 4) / 5 * 5;
            int imprimee = TicketCombine.partClientImprimee(part, comptant(prix, remise));
            String cas = part + " / " + prix + " - " + remise + " -> " + imprimee;
            assertEquals(Math.max(0, netEcran - comptantEcran), imprimee, "règle : " + cas);
            assertEquals(encaisseSurAssurance(netEcran, prix, remise), imprimee, "caisse : " + cas);
            assertEquals(TicketCombine.montantsArrondis(part, prix - remise)[0], imprimee, "ticket combiné : " + cas);
            assertTrue(imprimee >= 0 && imprimee % 5 == 0 && Math.abs(imprimee - part) < 8, cas);
            if (imprimee != NumberUtils.arrondiModuloOfNumber(part, 5)) {
                differents++;
            }
        }
        assertTrue(differents > 1_000, "le tirage couvre les cas qui différaient : " + differents);
    }
}
