package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 13/12 (ferke) : 42 fiches « RV » sur 379 restaient sans produit principal a la mise en place. La recherche
 * est elargie, apres les regles existantes (inchangees) :
 * <ul>
 * <li>meme CIP que la fiche (RV GENCLAV 8467803 = GENCLAV 8467803) ;</li>
 * <li>CIP sans zero de tete (RV IPEPRAZOLE 09001165 = IPEPRAZOLE 9001165) ;</li>
 * <li>CIP voisin, seul le dernier chiffre differe, noms compatibles (RV DOLIPRANE VIT C 3766502 = 3766501) ;</li>
 * <li>nom proche : meme premier mot, memes nombres, ressemblance >= 0,7 (RV NOVALGINE 9990279 = NOVALGINE
 * 3413257).</li>
 * </ul>
 * Le CIP voisin et le nom proche sont toujours « approchants » : la ligne est a confirmer. Jamais un dosage different
 * (DOLIPRANE 300MG n'est pas DOLIPRANE 500MG), jamais un autre premier mot (RV FERVEX SACHET n'est pas CERELAC).
 */
class MiseEnPlacePrincipalTest {

    private static MiseEnPlaceDocuments.Produit p(String id, String cip, String nom) {
        return new MiseEnPlaceDocuments.Produit(id, cip, nom, "enable");
    }

    /** Catalogue tire des cas reels de ferke (13/12). */
    private static MiseEnPlaceDocuments.Index catalogue() {
        MiseEnPlaceDocuments.Index ix = new MiseEnPlaceDocuments.Index();
        ix.ajouter(p("P-GENCLAV", "8467803", "GENCLAV 1G/200MG IM/IV PDRE SPL INJ F/1"));
        ix.ajouter(p("P-IPEP", "9001165", "IPEPRAZOLE 20 MG B/14"));
        ix.ajouter(p("P-DOLIVITC", "3766501", "DOLIPRANE VIT C 500MG/150MG CPR EFFV BT/16"));
        ix.ajouter(p("P-ROIPAR", "8068374", "ROIPAR 1000MG CPR EFFVB/16"));
        ix.ajouter(p("P-NOVAL", "3413257", "NOVALGINE 500MG CPR BT/20"));
        ix.ajouter(p("P-FLAGYL", "3311568", "FLAGYL 500 MG COMP B/14"));
        ix.ajouter(p("P-DOLI500", "3233153", "DOLIPRANE 500MG PDRE SACH B/12"));
        ix.ajouter(p("P-CERELAC", "22790701", "CERELAC BLE SACHET DET"));
        ix.ajouter(p("P-CLAMOX250", "3211128", "CLAMOXYL 250 MG PDRE SP FL/60ML"));
        ix.ajouter(p("P-AMOX", "3232018", "AMOXICILLINE 500MG GELULE B/12"));
        ix.ajouter(p("P-AUTRE", "3766509", "ASPIRINE 500MG CPR B/20"));
        return ix;
    }

    private static MiseEnPlaceDocuments.Trouve trouver(MiseEnPlaceDocuments.Index ix, String id, String cip,
            String nom) {
        MiseEnPlaceDocuments.Produit f = p(id, cip, nom);
        ix.ajouter(f);
        return MiseEnPlaceDocuments.trouver(ix, f);
    }

    @Test
    void casDeFerkeRetrouves() {
        MiseEnPlaceDocuments.Index ix = catalogue();
        MiseEnPlaceDocuments.Trouve g = trouver(ix, "R-GENCLAV", "8467803",
                "RV GENCLAV 1G/200MG IM/IV PDRE SOL INJ F/1");
        assertEquals("P-GENCLAV", g.principal.id);
        assertTrue(g.approchant, "meme CIP : a confirmer (contre-verification Codex)");
        MiseEnPlaceDocuments.Trouve z = trouver(ix, "R-IPEP", "09001165", "RV IPEPRAZOLE  20MG CP B/14");
        assertEquals("P-IPEP", z.principal.id);
        assertTrue(z.approchant);
        MiseEnPlaceDocuments.Trouve v = trouver(ix, "R-DOLIVITC", "3766502",
                "RV DOLIPRANE VIT C 500MG/150MG CPR EFFV B/16");
        assertEquals("P-DOLIVITC", v.principal.id, "CIP voisin, et non ASPIRINE 3766509 (autre premier mot)");
        assertTrue(v.approchant);
        MiseEnPlaceDocuments.Trouve r = trouver(ix, "R-ROIPAR", "R8068373", "RV ROIPAR 1000MG CPR EFFV B/16");
        assertEquals("P-ROIPAR", r.principal.id);
        assertTrue(r.approchant);
        MiseEnPlaceDocuments.Trouve n = trouver(ix, "R-NOVAL", "9990279", "RV NOVALGINE 500 MG COMP B/20");
        assertEquals("P-NOVAL", n.principal.id);
        assertTrue(n.approchant);
        assertEquals("P-FLAGYL", trouver(ix, "R-FLAGYL", "9990291", "RV FLAGYL 500 MG CPR B/14").principal.id);
    }

    @Test
    void jamaisUnAutreProduit() {
        MiseEnPlaceDocuments.Index ix = catalogue();
        assertNull(trouver(ix, "R-DOLI300", "9999838", "RV DOLIPRANE 300MG PDRE SACH B/12").principal,
                "300 MG n'est pas 500 MG");
        assertNull(trouver(ix, "R-FERVEX", "R99900204", "RV FERVEX SACHET AD RESERVE").principal,
                "FERVEX n'est pas CERELAC");
        assertNull(trouver(ix, "R-CLAMOX500", "3230003", "RV CLAMOXYL 500MG PDR SIR FL 60ML").principal,
                "500 MG n'est pas 250 MG");
        /* CIP non numerique : pas de CIP voisin (RZZMEP9 ne prend pas ZZMEP1) */
        MiseEnPlaceDocuments.Index t = new MiseEnPlaceDocuments.Index();
        t.ajouter(p("P1", "ZZMEP1", "ZZAUDIT MEP 1"));
        assertNull(trouver(t, "R9", "RZZMEP9", "RV ZZAUDIT MEP 9").principal);
    }

    @Test
    void reglesExistantesInchangees() {
        MiseEnPlaceDocuments.Index ix = catalogue();
        MiseEnPlaceDocuments.Trouve a = trouver(ix, "R-AMOX", "R3232018", "RV AMOXICILLINE 500MG GELULE");
        assertEquals("P-AMOX", a.principal.id);
        assertEquals("CIP sans le R", a.correspondance);
        assertFalse(a.approchant);
    }

    /** Contre-verification Codex (13/12) : un CIP a zero de tete ne doit rien changer aux regles existantes. */
    @Test
    void zeroDeTeteSansEffetSurLesReglesExistantes() {
        for (String cipFiche : new String[] { "R1234567", "12345671" }) {
            MiseEnPlaceDocuments.Index ix = new MiseEnPlaceDocuments.Index();
            ix.ajouter(p("P-BON", "1234567", "EXEMPLE 500MG CPR B/20"));
            ix.ajouter(p("P-ZERO", "01234567", "AAA EXEMPLE 500MG CPR B/20"));
            MiseEnPlaceDocuments.Trouve t = trouver(ix, "F", cipFiche, "RV EXEMPLE 500MG CPR B/20");
            assertEquals("P-BON", t.principal.id, cipFiche);
            assertEquals(1, t.candidats, cipFiche + " : le CIP 01234567 n'est pas un candidat des regles existantes");
            assertFalse(t.approchant);
        }
    }

    /**
     * Contre-verification Codex (13/12) : les nouvelles regles (meme CIP, zero de tete, CIP voisin, nom proche) sont
     * toujours a confirmer ; un dosage different n'est jamais propose (500MG n'est pas 500MG/150MG).
     */
    @Test
    void nouvellesReglesToujoursAConfirmerEtMemeDosage() {
        MiseEnPlaceDocuments.Index ix = new MiseEnPlaceDocuments.Index();
        ix.ajouter(p("P-GEL", "7654321", "EXEMPLE 500MG GEL B/20"));
        ix.ajouter(p("P-Z", "0765432", "AUTRE 20MG CPR B/14"));
        ix.ajouter(p("P-ASSOC", "7777771", "ASSOC 500MG/150MG CPR B/16"));
        assertTrue(trouver(ix, "F1", "7654321", "RV EXEMPLE 500MG CPR B/20").approchant, "meme CIP : a confirmer");
        assertTrue(trouver(ix, "F2", "00765432", "RV AUTRE 20 MG COMP RESERVE").approchant,
                "zero de tete : a confirmer");
        assertNull(trouver(ix, "F3", "7777772", "RV ASSOC 500MG CPR B/16").principal, "CIP voisin, autre dosage");
        assertNull(trouver(ix, "F4", "99977777", "RV ASSOC 500 MG COMP B/16").principal, "nom proche, autre dosage");
        assertTrue(MiseEnPlaceReserve.nomsCompatibles("RV TOTHEMA AMP BUVABLE RESERVE", "TOTHEMA AMP BUV 10ML B/20"));
        assertTrue(MiseEnPlaceReserve.nomsCompatibles("RV DOLIPRANE VIT C 500MG/150MG CPR EFFV",
                "DOLIPRANE VIT C 500MG/150MG CPR EFFV BT/16"));
        assertFalse(MiseEnPlaceReserve.nomsCompatibles("RV CLAMOXYL 500MG PDR SIR", "CLAMOXYL 250 MG PDRE SP"));
        /* contre-verification Codex (5b) : pourcentages et decimales lus, conditionnement accole accepte */
        assertFalse(MiseEnPlaceReserve.nomsCompatibles("RV EXEMPLE CREME 5%", "EXEMPLE CREME 10% 5G"));
        assertFalse(MiseEnPlaceReserve.nomsCompatibles("RV EXEMPLE 0,5MG CPR", "EXEMPLE 5MG CPR"));
        assertTrue(MiseEnPlaceReserve.nomsCompatibles("RV EXEMPLE 1G/200MGX10", "EXEMPLE 1G/200MG B/10"));
        assertTrue(MiseEnPlaceReserve.nomsCompatibles("RV EXEMPLE 1 G / 200 MG INJ", "EXEMPLE 1G/200MG INJ"));
        assertTrue(MiseEnPlaceReserve.nomsCompatibles("RV EXEMPLE 5 % SP", "EXEMPLE 5% SP F/100ML"));
        assertTrue(MiseEnPlaceReserve.nomsCompatibles("RV EXEMPLE SP", "EXEMPLE SP 10ML B/20"));
        assertTrue(MiseEnPlaceReserve.nomsCompatibles("RV EXEMPLE 5 GOUTTES", "EXEMPLE 5 MG GOUTTES"));
    }

    /**
     * Coherence sur 20 000 catalogues tires au hasard (graine fixe) : le principal n'est jamais une fiche de reserve ni
     * la fiche elle-meme ; une correspondance approchante a toujours le meme premier mot et des nombres compatibles ;
     * quand une regle existante trouve un principal, l'elargissement ne change rien.
     */
    @Test
    void coherenceAuHasard() {
        Random r = new Random(20261213L);
        String[] mots = { "DOLIPRANE", "FLAGYL", "NOVALGINE", "MAALOX", "ZERODOL" };
        String[] doses = { "100", "200", "500", "1000" };
        for (int cas = 0; cas < 20000; cas++) {
            MiseEnPlaceDocuments.Index ix = new MiseEnPlaceDocuments.Index();
            List<MiseEnPlaceDocuments.Produit> principaux = new ArrayList<>();
            int n = 1 + r.nextInt(6);
            for (int i = 0; i < n; i++) {
                String cip = String.valueOf(3000000 + r.nextInt(30));
                String nom = mots[r.nextInt(mots.length)] + " " + doses[r.nextInt(doses.length)] + "MG CPR B/"
                        + (10 + r.nextInt(3));
                MiseEnPlaceDocuments.Produit pr = p("P" + i, r.nextInt(5) == 0 ? "0" + cip : cip, nom);
                ix.ajouter(pr);
                principaux.add(pr);
            }
            String cipF;
            switch (r.nextInt(4)) {
            case 0:
                cipF = "R" + (3000000 + r.nextInt(30));
                break;
            case 1:
                cipF = String.valueOf(3000000 + r.nextInt(30));
                break;
            case 2:
                cipF = "0" + (3000000 + r.nextInt(30));
                break;
            default:
                cipF = "999" + (1000 + r.nextInt(30));
            }
            String nomF = "RV " + mots[r.nextInt(mots.length)] + " " + doses[r.nextInt(doses.length)] + " MG COMP B/"
                    + (10 + r.nextInt(3)) + (r.nextBoolean() ? " RESERVE" : "");
            MiseEnPlaceDocuments.Produit f = p("F", cipF, nomF);
            ix.ajouter(f);
            MiseEnPlaceDocuments.Trouve t = MiseEnPlaceDocuments.trouver(ix, f);
            assertNotNull(t);
            if (t.principal == null) {
                continue;
            }
            assertNotEquals("F", t.principal.id, "jamais la fiche elle-meme");
            assertFalse(t.principal.ficheReserve(), "jamais une fiche de reserve");
            assertTrue(principaux.contains(t.principal));
            if (t.correspondance.startsWith("CIP voisin") || t.correspondance.equals("Nom proche")) {
                assertTrue(t.approchant);
                assertTrue(MiseEnPlaceReserve.nomsCompatibles(nomF, t.principal.nom), nomF + " / " + t.principal.nom);
            }
            /* une regle existante (CIP candidat present parmi les principaux) garde la main */
            for (String[] e : MiseEnPlaceReserve.cipsCandidats(cipF)) {
                if (ix.principauxParCip.containsKey(e[0])) {
                    assertEquals(e[1], t.correspondance, cipF + " : la regle existante doit rester la premiere");
                    assertFalse(t.approchant);
                    break;
                }
            }
        }
    }
}
