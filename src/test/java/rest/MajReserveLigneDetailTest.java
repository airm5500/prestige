package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TFamille;
import dal.TInventaire;
import dal.TInventaireFamille;
import java.lang.reflect.Field;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Contre-verification du 13/12 (MAJ de la reserve dans l'inventaire), ligne de detail de la saisie :
 * <ul>
 * <li>les valeurs de la MAJ (rayon et reserve vus, reserve deduite, libelle) revelent le stock machine : elles ne
 * partent qu'avec le droit du stock ou celui de la MAJ ;</li>
 * <li>apres la cloture, la ligne affiche les valeurs appliquees (celles du rapport et de la MAJ « Inventaire X »), et
 * non le depart de comptage ni la reserve vue a la saisie.</li>
 * </ul>
 * Milliers de cas tires au hasard, graine fixe.
 */
class MajReserveLigneDetailTest {

    private static final String[] CLES_MAJ = { "int_MAJ_QTE", "int_RAYON_APRES", "int_RESERVE_DEDUITE",
            "int_MAJ_RAYON_VU", "int_MAJ_RESERVE_VU", "int_RESERVE_COMPTEE", "int_ECART_RESERVE", "str_MAJ_LIBELLE" };

    private static void poser(Object o, String champ, Object valeur) throws Exception {
        Field f = TInventaireFamille.class.getDeclaredField(champ);
        f.setAccessible(true);
        f.set(o, valeur);
    }

    private static TInventaireFamille ligne(Random r, int k, boolean close) throws Exception {
        TFamille f = new TFamille();
        f.setLgFAMILLEID("F" + k);
        f.setIntCIP(String.valueOf(1000000 + k));
        f.setIntPRICE(100 + r.nextInt(5000));
        TInventaire inv = new TInventaire();
        inv.setLgINVENTAIREID("INV");
        inv.setStrTYPE("emplacement");
        inv.setStrSTATUT(close ? "is_Closed" : "enable");
        TInventaireFamille l = new TInventaireFamille();
        l.setLgINVENTAIREFAMILLEID((long) k);
        l.setLgINVENTAIREID(inv);
        l.setLgFAMILLEID(f);
        int rayonVu = r.nextInt(60), reserveVu = r.nextInt(60);
        int q = -rayonVu + r.nextInt(rayonVu + reserveVu + 1);
        l.setIntNUMBERINIT(rayonVu + q);
        l.setIntNUMBER(rayonVu + q);
        poser(l, "intMAJQTE", q);
        poser(l, "intMAJRAYONVU", rayonVu);
        poser(l, "intMAJRESERVEVU", reserveVu);
        if (r.nextBoolean()) {
            poser(l, "intRESERVECOMPTEE", r.nextInt(60));
        }
        return l;
    }

    @Test
    void valeursDeLaMajSeulementAvecUnDesDeuxDroits() throws Exception {
        Random r = new Random(13121);
        int caches = 0, montres = 0;
        for (int k = 0; k < 4000; k++) {
            TInventaireFamille l = ligne(r, k, r.nextInt(4) == 0);
            int[] stocks = { r.nextInt(60), r.nextInt(60), 1, 0, 0, 0 };
            boolean stock = r.nextBoolean(), maj = r.nextBoolean();
            JSONObject j = InventaireRessource.ligneDetailInventaire(l, stock, stocks, maj);
            for (String c : CLES_MAJ) {
                if (!stock && !maj) {
                    assertFalse(j.has(c), "ligne " + k + " sans droit : " + c + " expose");
                }
            }
            if (stock || maj) {
                assertTrue(j.has("str_MAJ_LIBELLE") && j.has("int_MAJ_QTE"), "ligne " + k + " avec droit");
                montres++;
            } else {
                caches++;
            }
            assertTrue(j.has("bool_RESERVE"), "ligne " + k);
            /* l'ancienne signature (sans le droit de la MAJ) n'expose rien sans le droit du stock */
            JSONObject sansDroit = InventaireRessource.ligneDetailInventaire(l, false, stocks);
            for (String c : CLES_MAJ) {
                assertFalse(sansDroit.has(c), "ligne " + k + " (3 arguments, sans droit) : " + c + " expose");
            }
        }
        assertTrue(caches > 500 && montres > 2000, caches + " / " + montres);
    }

    @Test
    void apresLaClotureLaLigneAfficheLesValeursAppliquees() throws Exception {
        Random r = new Random(13122);
        for (int k = 0; k < 4000; k++) {
            TInventaireFamille l = ligne(r, k, true);
            int q = l.getIntMAJQTE();
            if (q == 0) {
                continue;
            }
            /* vente pendant l'inventaire : la MAJ s'applique au stock de la cloture */
            int rayonCloture = Math.max(0, l.getIntMAJRAYONVU() - r.nextInt(5));
            int reserveCloture = l.getIntMAJRESERVEVU();
            int rayonApplique = rayonCloture + q, reserveAppliquee = reserveCloture - q;
            if (rayonApplique < 0 || reserveAppliquee < 0) {
                continue;
            }
            if (l.getIntRESERVECOMPTEE() != null) {
                poser(l, "intECARTRESERVE", l.getIntRESERVECOMPTEE() - reserveAppliquee);
            }
            int[] stocks = { 0, 0, 1, 1, rayonApplique, reserveAppliquee };
            JSONObject j = InventaireRessource.ligneDetailInventaire(l, true, stocks, true);
            String cas = "ligne " + k + " q=" + q + " rayon " + rayonCloture + " reserve " + reserveCloture;
            assertEquals(rayonApplique, j.getInt("int_RAYON_APRES"), cas);
            assertEquals(reserveAppliquee, j.getInt("int_RESERVE_DEDUITE"), cas);
            assertEquals(rest.service.impl.MajReserveInventaire.libelle(q, rayonApplique, reserveAppliquee,
                    l.getIntRESERVECOMPTEE()), j.getString("str_MAJ_LIBELLE"), cas);
            if (l.getIntRESERVECOMPTEE() != null) {
                assertEquals(l.getIntECARTRESERVE().intValue(), j.getInt("int_ECART_RESERVE"), cas);
            }
        }
    }
}
