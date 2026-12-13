package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TFamille;
import dal.TFamillearticle;
import dal.TGrossiste;
import dal.TInventaire;
import dal.TInventaireFamille;
import dal.TZoneGeographique;
import java.util.Date;
import java.util.Random;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Retour du 12/12 (points 1f et 1g) : ligne de la page « travaux d'inventaire » (v1/inventaire/detail). Une seule fiche
 * au prix moyen pondere NULL vidait toute la page (exception au calcul de int_MOY_VENTE, page rendue vide). Des
 * milliers de lignes tirees au hasard (graine fixe), une valeur sur cinq NULL, inventaires des trois types, et les
 * regles qui doivent toujours tenir :
 * <ul>
 * <li>aucune exception, quelle que soit la valeur absente ;</li>
 * <li>valeur absente = 0 ; ecart = compte - stock machine ; valeur de l'ecart = ecart x prix ; int_MOY_VENTE = prix
 * moyen pondere x stock machine ;</li>
 * <li>bool_COMPTE (pastille « déjà compté ») vrai si et seulement si la ligne a une date de comptage ;</li>
 * <li>groupe « Sans emplacement / famille / grossiste » quand la fiche n'en a pas.</li>
 * </ul>
 */
class InventaireLigneDetailCoherenceTest {

    private static final long GRAINE = 20261212L;
    private static final int LIGNES = 20000;

    private static Integer peutEtreNull(Random r, int max) {
        return r.nextInt(5) == 0 ? null : r.nextInt(max + 1);
    }

    private static int z(Integer v) {
        return v == null ? 0 : v;
    }

    @Test
    void reglesDeLaLigneSurDesLignesAuHasard() {
        Random r = new Random(GRAINE);
        String[] types = { "emplacement", "famille", "grossiste" };
        int nulls = 0, comptees = 0;
        for (int k = 0; k < LIGNES; k++) {
            TFamille f = new TFamille();
            f.setLgFAMILLEID("F" + k);
            f.setIntCIP(String.valueOf(1000000 + k));
            f.setStrDESCRIPTION("PRODUIT " + k);
            Integer prix = peutEtreNull(r, 50000);
            f.setIntPRICE(prix);
            f.setIntPAF(peutEtreNull(r, 40000));
            f.setIntPAT(peutEtreNull(r, 40000));
            Double pmp = r.nextInt(5) == 0 ? null : (double) r.nextInt(40000);
            f.setDblPRIXMOYENPONDERE(pmp);
            if (r.nextInt(6) != 0) {
                TZoneGeographique zone = new TZoneGeographique("Z" + (k % 7));
                zone.setStrCODE(" Z" + (k % 7) + " ");
                zone.setStrLIBELLEE("RAYON " + (k % 7));
                f.setLgZONEGEOID(zone);
            }
            if (r.nextInt(6) != 0) {
                TFamillearticle fa = new TFamillearticle();
                fa.setStrCODEFAMILLE("FA" + (k % 5));
                fa.setStrLIBELLE("FAMILLE " + (k % 5));
                f.setLgFAMILLEARTICLEID(fa);
            }
            if (r.nextInt(6) != 0) {
                TGrossiste g = new TGrossiste();
                g.setStrCODE("G" + (k % 3));
                g.setStrLIBELLE("GROSSISTE " + (k % 3));
                f.setLgGROSSISTEID(g);
            }
            TInventaire inv = new TInventaire();
            inv.setLgINVENTAIREID("INV");
            inv.setStrTYPE(types[k % 3]);
            TInventaireFamille l = new TInventaireFamille();
            l.setLgINVENTAIREFAMILLEID((long) k);
            l.setLgINVENTAIREID(inv);
            l.setLgFAMILLEID(f);
            Integer init = peutEtreNull(r, 300);
            Integer compte = peutEtreNull(r, 300);
            l.setIntNUMBERINIT(init);
            l.setIntNUMBER(compte);
            boolean comptee = r.nextBoolean();
            l.setDtUPDATED(comptee ? new Date() : null);
            if (prix == null || pmp == null || init == null || compte == null) {
                nulls++;
            }
            comptees += comptee ? 1 : 0;

            JSONObject j = InventaireRessource.ligneDetailInventaire(l, r.nextBoolean());
            String cas = "ligne " + k + " prix=" + prix + " pmp=" + pmp + " init=" + init + " compte=" + compte;
            int ecart = z(compte) - z(init);
            assertEquals(z(prix), j.getInt("int_PRICE"), cas);
            assertEquals(z(init), j.getInt("int_TAUX_MARQUE"), cas);
            assertEquals(z(compte), j.getInt("int_NUMBER_AVAILABLE"), cas);
            assertEquals(ecart, j.getInt("int_QTE_SORTIE"), cas);
            assertEquals(j.getInt("int_NUMBER_AVAILABLE") - j.getInt("int_TAUX_MARQUE"), j.getInt("int_QTE_SORTIE"),
                    cas);
            assertEquals((long) ecart * z(prix), j.getLong("int_QTE_REAPPROVISIONNEMENT"), cas);
            assertEquals((pmp == null ? 0d : pmp) * z(init), j.getDouble("int_MOY_VENTE"), 0.0001, cas);
            assertTrue(j.getInt("int_PAF") >= 0 && j.getInt("int_PAT") >= 0, cas);
            assertEquals(comptee, j.getBoolean("bool_COMPTE"), cas);
            String type = types[k % 3];
            String attendu = "famille".equals(type)
                    ? (f.getLgFAMILLEARTICLEID() == null ? "Sans famille" : f.getLgFAMILLEARTICLEID().getStrLIBELLE())
                    : "grossiste".equals(type)
                            ? (f.getLgGROSSISTEID() == null ? "Sans grossiste" : f.getLgGROSSISTEID().getStrLIBELLE())
                            : (f.getLgZONEGEOID() == null ? "Sans emplacement" : f.getLgZONEGEOID().getStrLIBELLEE());
            assertEquals(attendu, j.getString("groupeby"), cas);
            assertEquals(j.getString("str_CODE"), j.getString("str_CODE").trim(), cas);
        }
        // le tirage couvre bien les cas : valeurs absentes et lignes comptees / non comptees
        assertTrue(nulls > LIGNES / 4, "lignes avec une valeur NULL : " + nulls);
        assertTrue(comptees > LIGNES / 3 && comptees < 2 * LIGNES / 3, "lignes comptees : " + comptees);
    }

    @Test
    void ficheDuDefautSignalePrixMoyenPondereNull() {
        // cas releve : fiche ordinaire, seul dbl_PRIX_MOYEN_PONDERE est NULL
        TFamille f = new TFamille();
        f.setLgFAMILLEID("F");
        f.setIntPRICE(1500);
        f.setIntPAF(1000);
        f.setIntPAT(1000);
        f.setDblPRIXMOYENPONDERE(null);
        TZoneGeographique zone = new TZoneGeographique("Z");
        zone.setStrLIBELLEE("RAYON");
        zone.setStrCODE("R");
        f.setLgZONEGEOID(zone);
        TInventaire inv = new TInventaire();
        inv.setLgINVENTAIREID("INV");
        inv.setStrTYPE("emplacement");
        TInventaireFamille l = new TInventaireFamille();
        l.setLgINVENTAIREFAMILLEID(1L);
        l.setLgINVENTAIREID(inv);
        l.setLgFAMILLEID(f);
        l.setIntNUMBERINIT(4);
        l.setIntNUMBER(3);
        JSONObject j = InventaireRessource.ligneDetailInventaire(l, true);
        assertEquals(0d, j.getDouble("int_MOY_VENTE"));
        assertEquals(-1, j.getInt("int_QTE_SORTIE"));
        assertEquals(-1500, j.getInt("int_QTE_REAPPROVISIONNEMENT"));
        assertEquals(false, j.getBoolean("bool_COMPTE"));
    }
}
