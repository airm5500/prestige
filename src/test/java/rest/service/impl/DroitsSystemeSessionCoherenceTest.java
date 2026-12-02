package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TPrivilege;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Demande du 01/12 (lot B, decision 5) : le super administrateur accorde « Import de BL en masse » (type SYSTEME) a un
 * profil, « qui peut alors importer ». La regle du 25/10 retire de la session d'un non super administrateur tout droit
 * SYSTEME, meme accorde a son profil : elle reste vraie pour tous les autres droits SYSTEME (Centre de support,
 * audit...), seul P_IMPORT_BL_MASSE en est exempte. Son attribution reste reservee au super administrateur
 * (RoleServiceImpl.refusAttribution, type SYSTEME).
 * <p>
 * Regles verifiees sur 5 000 listes tirees au hasard (graine fixe) : super administrateur = liste intacte ; autre
 * profil = liste moins les droits SYSTEME, sauf P_IMPORT_BL_MASSE ; ordre et doublons conserves ; jamais un droit
 * ajoute.
 */
class DroitsSystemeSessionCoherenceTest {

    private static final long GRAINE = 20261201L;
    private static final String[] NOMS = { "P_IMPORT_BL_MASSE", "P_SUPPORT_CENTRE", "P_AUDIT_REGULARISER",
            "P_BT_UPDATE_PRICE_EDIT", "SHOW_VENTE", "P_PROFIL_ADMIN", "P_ME_CONTACTER", "p_import_bl_masse",
            "P_ENTREE_STOCK_BL_LOT" };
    /** Droits SYSTEME gardes en session une fois accordes (import de BL en masse, entree en stock de BL en lot). */
    private static final List<String> EXEMPTES = List.of("P_IMPORT_BL_MASSE", "P_ENTREE_STOCK_BL_LOT");
    private static final String[] TYPES = { "SYSTEME", "systeme", "ADMIN", "CUSTOMER", null, "" };

    private static TPrivilege droit(String nom, String type) {
        TPrivilege p = new TPrivilege(nom + "-id");
        p.setStrNAME(nom);
        p.setStrTYPE(type);
        return p;
    }

    @Test
    @DisplayName("Demande du 02/12 : l'entree en stock de BL en lot, accordee a un profil, reste dans sa session")
    void entreeStockBlLot() {
        List<TPrivilege> autre = new ArrayList<>(List.of(droit("P_ENTREE_STOCK_BL_LOT", "SYSTEME"),
                droit("P_SUPPORT_CENTRE", "SYSTEME"), droit("P_IMPORT_BL_MASSE", "SYSTEME")));
        UserServiceImpl.retirerDroitsSysteme(autre, false);
        assertEquals(List.of("P_ENTREE_STOCK_BL_LOT", "P_IMPORT_BL_MASSE"), noms(autre));
    }

    @Test
    @DisplayName("Exemples : import de BL en masse garde, autres droits SYSTEME retires hors super administrateur")
    void exemples() {
        List<TPrivilege> l = new ArrayList<>(List.of(droit("P_IMPORT_BL_MASSE", "SYSTEME"),
                droit("P_SUPPORT_CENTRE", "SYSTEME"), droit("SHOW_VENTE", "CUSTOMER")));
        List<TPrivilege> autre = new ArrayList<>(l);
        UserServiceImpl.retirerDroitsSysteme(autre, false);
        assertEquals(List.of("P_IMPORT_BL_MASSE", "SHOW_VENTE"), noms(autre));
        List<TPrivilege> sa = new ArrayList<>(l);
        UserServiceImpl.retirerDroitsSysteme(sa, true);
        assertEquals(noms(l), noms(sa));
    }

    private static List<String> noms(List<TPrivilege> l) {
        List<String> n = new ArrayList<>();
        l.forEach(p -> n.add(p.getStrNAME()));
        return n;
    }

    @Test
    @DisplayName("5 000 listes tirees au hasard (graine fixe)")
    void hasard() {
        Random r = new Random(GRAINE);
        int gardes = 0;
        int retires = 0;
        for (int i = 0; i < 5000; i++) {
            List<TPrivilege> l = new ArrayList<>();
            int n = r.nextInt(12);
            for (int k = 0; k < n; k++) {
                l.add(droit(NOMS[r.nextInt(NOMS.length)], TYPES[r.nextInt(TYPES.length)]));
            }
            boolean superAdmin = r.nextInt(3) == 0;
            List<TPrivilege> lu = new ArrayList<>(l);
            UserServiceImpl.retirerDroitsSysteme(lu, superAdmin);
            List<TPrivilege> attendu = new ArrayList<>();
            for (TPrivilege p : l) {
                boolean systeme = "SYSTEME".equalsIgnoreCase(p.getStrTYPE());
                boolean exempte = EXEMPTES.stream().anyMatch(e -> e.equalsIgnoreCase(p.getStrNAME()));
                if (superAdmin || !systeme || exempte) {
                    attendu.add(p);
                    if (!superAdmin && systeme) {
                        gardes++;
                    }
                } else {
                    retires++;
                }
            }
            assertEquals(attendu, lu, "ordre et doublons conserves, rien d'ajoute");
            assertTrue(lu.size() <= l.size());
            if (!superAdmin) {
                assertFalse(
                        lu.stream()
                                .anyMatch(p -> "SYSTEME".equalsIgnoreCase(p.getStrTYPE())
                                        && EXEMPTES.stream().noneMatch(e -> e.equalsIgnoreCase(p.getStrNAME()))),
                        "aucun autre droit SYSTEME");
            }
        }
        assertTrue(gardes > 300 && retires > 3000, gardes + " gardes / " + retires + " retires");
    }
}
