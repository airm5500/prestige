package rest.service.ticketmonnaie;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Plan du 04/12, point 2 : coherence du code de controle du ticket monnaie et du remboursement qu'il protege. Milliers
 * de sequences tirees au hasard, graine fixe : remboursements avec le bon code, un code faux, sans code, codes mal
 * formes, DUPLICATA (nouveau code), tickets d'avant la mise en service, plafond a 0 et a 1, quantites variees.
 * <ul>
 * <li>solde = montant initial - somme des remboursements acceptes ; jamais negatif ; SOLDE si et seulement si 0 ;</li>
 * <li>un ticket avec code ne se rembourse qu'avec le code du dernier papier imprime ;</li>
 * <li>un code faux compte un essai, et rien d'autre ; au 5e, meme le bon code est refuse jusqu'au DUPLICATA ;</li>
 * <li>le DUPLICATA rend l'ancien code inutilisable et remet le compteur a 0 ;</li>
 * <li>un ticket emis avant la mise en service se rembourse comme avant, sans code.</li>
 * </ul>
 * Les sequences utilisent 1 iteration PBKDF2 (vitesse) ; les iterations de service sont verifiees a part.
 */
class TicketMonnaieControleCoherenceTest {

    private static final long GRAINE = 20261204L;
    private static final int SEQUENCES = 3_000;

    /** Ticket simule comme en base : solde, statut, empreinte du dernier code imprime, compteur d'essais. */
    private static final class Ticket {
        final String numero;
        final int initial;
        final boolean requis;
        int solde;
        String statut = "EN_COURS";
        String sel, empreinte, codePapier;
        int echecs;
        int rembourse;

        Ticket(String numero, int initial, boolean requis) {
            this.numero = numero;
            this.initial = initial;
            this.solde = initial;
            this.requis = requis;
        }

        /** impression qui remet un code au client (premiere impression, ou DUPLICATA avec accord) */
        void imprimer(String code) {
            if (!requis) {
                return;
            }
            codePapier = code;
            sel = TicketMonnaieControle.nouveauSel();
            empreinte = TicketMonnaieControle.empreinte(sel, numero, code, 1);
            echecs = 0;
        }
    }

    /** Meme enchainement que TicketMonnaieService.rembourser (hors accord du responsable et caisse). */
    private static boolean rembourser(Ticket t, long montant, String saisie) {
        TicketMonnaieRegles.Remboursement rb = TicketMonnaieRegles.rembourser(t.statut, t.solde, montant, 0);
        if (!rb.accepte()) {
            return false;
        }
        TicketMonnaieControle.Verdict v = TicketMonnaieControle.verifier(t.requis, t.sel, t.empreinte, t.echecs,
                t.numero, saisie, 1);
        if (!v.accepte) {
            if (v.compteEssai) {
                t.echecs++;
            }
            assertTrue(TicketMonnaieControle.message(v, t.echecs) != null);
            return false;
        }
        t.solde = rb.soldeApres;
        t.statut = t.solde == 0 ? "SOLDE" : "EN_COURS";
        t.echecs = 0;
        t.rembourse += (int) montant;
        return true;
    }

    private static String code(Random r) {
        return String.format("%04d", r.nextInt(10000));
    }

    private static String autreCode(Random r, String code) {
        String c;
        do {
            c = code(r);
        } while (c.equals(code));
        return c;
    }

    @Test
    void leSoldeSuitLesRemboursementsEtLeCodeLesProtege() {
        Random r = new Random(GRAINE);
        int acceptes = 0, faux = 0, blocages = 0, duplicatas = 0, anciens = 0, absents = 0;
        for (int s = 0; s < SEQUENCES; s++) {
            boolean requis = r.nextInt(5) != 0;
            anciens += requis ? 0 : 1;
            int initial = 5 * (1 + r.nextInt(400));
            Ticket t = new Ticket(String.format("TM261204%04d", s % 10000), initial, requis);
            boolean imprime = r.nextInt(10) != 0;
            if (imprime) {
                t.imprimer(code(r));
            }
            int operations = 1 + r.nextInt(12);
            for (int o = 0; o < operations; o++) {
                int avantSolde = t.solde, avantEchecs = t.echecs;
                long montant = r.nextInt(6) == 0 ? t.solde : 1 + r.nextInt(Math.max(1, initial));
                if (r.nextInt(8) == 0) {
                    montant = r.nextBoolean() ? 0 : -montant;
                }
                int choix = r.nextInt(10);
                if (choix == 0) {
                    // DUPLICATA avec accord : nouveau code, l'ancien papier ne vaut plus rien
                    String ancien = t.codePapier;
                    t.imprimer(autreCode(r, ancien == null ? "" : ancien));
                    duplicatas++;
                    if (requis && ancien != null && t.solde > 0) {
                        int solde = t.solde;
                        assertFalse(rembourser(t, 1, ancien), "ancien code accepte apres le duplicata");
                        assertEquals(solde, t.solde);
                    }
                    continue;
                }
                String saisie;
                if (choix <= 5) {
                    saisie = t.codePapier;
                } else if (choix <= 7) {
                    saisie = autreCode(r, t.codePapier == null ? "" : t.codePapier);
                } else if (choix == 8) {
                    saisie = r.nextBoolean() ? null : "  ";
                    absents++;
                } else {
                    saisie = r.nextBoolean() ? "12a4" : "123";
                }
                boolean bonCode = saisie != null && saisie.equals(t.codePapier);
                boolean montantOk = montant > 0 && montant <= avantSolde && "EN_COURS".equals(t.statut);
                boolean codeOk = !requis
                        || (t.sel != null && avantEchecs < TicketMonnaieControle.ESSAIS_MAX && bonCode);
                boolean fauxAttendu = requis && montantOk && t.sel != null
                        && avantEchecs < TicketMonnaieControle.ESSAIS_MAX && !bonCode && saisie != null
                        && saisie.matches("[0-9]{4}");
                boolean ok = rembourser(t, montant, saisie);
                assertEquals(montantOk && codeOk, ok, "decision du remboursement");
                if (ok) {
                    acceptes++;
                    assertEquals(avantSolde - montant, t.solde);
                    assertEquals(0, t.echecs);
                } else {
                    assertEquals(avantSolde, t.solde, "un refus change le solde");
                    assertEquals(avantEchecs + (fauxAttendu ? 1 : 0), t.echecs, "un essai par code faux, rien d'autre");
                    if (fauxAttendu) {
                        faux++;
                        blocages += t.echecs == TicketMonnaieControle.ESSAIS_MAX ? 1 : 0;
                    }
                }
                assertTrue(t.echecs <= TicketMonnaieControle.ESSAIS_MAX, "compteur au-dela du blocage");
                assertTrue(t.solde >= 0, "solde negatif");
                assertEquals(t.initial - t.rembourse, t.solde, "solde = initial - remboursements");
                assertEquals(t.solde == 0, "SOLDE".equals(t.statut));
            }
        }
        // jeux varies : chaque cas a ete joue
        assertTrue(acceptes > 1000, "acceptes " + acceptes);
        assertTrue(faux > 1000, "faux " + faux);
        // le blocage est joue en detail par auCinquiemeCodeFauxLeBonCodeEstRefuseJusquAuDuplicata
        assertTrue(blocages >= 1, "blocages " + blocages);
        assertTrue(duplicatas > 500 && anciens > 300 && absents > 300);
    }

    @Test
    void auCinquiemeCodeFauxLeBonCodeEstRefuseJusquAuDuplicata() {
        Random r = new Random(GRAINE + 1);
        for (int k = 0; k < 500; k++) {
            Ticket t = new Ticket("TM2612040" + String.format("%03d", k), 1000, true);
            t.imprimer(code(r));
            for (int i = 1; i <= TicketMonnaieControle.ESSAIS_MAX; i++) {
                assertFalse(rembourser(t, 100, autreCode(r, t.codePapier)));
                assertEquals(i, t.echecs);
            }
            assertEquals(TicketMonnaieControle.Verdict.BLOQUE,
                    TicketMonnaieControle.verifier(true, t.sel, t.empreinte, t.echecs, t.numero, t.codePapier, 1));
            assertFalse(rembourser(t, 100, t.codePapier));
            assertEquals(TicketMonnaieControle.ESSAIS_MAX, t.echecs, "le blocage ne compte plus d'essai");
            String ancien = t.codePapier;
            t.imprimer(autreCode(r, ancien));
            assertFalse(rembourser(t, 100, ancien));
            assertTrue(rembourser(t, 100, t.codePapier));
            assertEquals(900, t.solde);
            assertEquals(0, t.echecs);
        }
    }

    @Test
    void sansCodeImprimeAucunRemboursement() {
        assertEquals(TicketMonnaieControle.Verdict.NON_IMPRIME,
                TicketMonnaieControle.verifier(true, null, null, 0, "TM2612040001", "1234"));
        assertEquals(TicketMonnaieControle.Verdict.SANS_CODE,
                TicketMonnaieControle.verifier(false, null, null, 0, "TM2612040001", null));
        assertEquals(TicketMonnaieControle.Verdict.SANS_CODE,
                TicketMonnaieControle.verifier(false, null, null, 99, "TM2612040001", "0000"));
    }

    @Test
    void lEmpreinteNeDitPasLeCodeEtDependDuSelEtDuNumero() {
        Random r = new Random(GRAINE + 2);
        Set<String> empreintes = new HashSet<>();
        for (int k = 0; k < 400; k++) {
            String code = code(r), sel = TicketMonnaieControle.nouveauSel(), num = "TM261204" + (1000 + k);
            String e = TicketMonnaieControle.empreinte(sel, num, code, 1);
            assertEquals(64, e.length());
            assertTrue(empreintes.add(e));
            assertNotEquals(e, TicketMonnaieControle.empreinte(TicketMonnaieControle.nouveauSel(), num, code, 1));
            assertNotEquals(e, TicketMonnaieControle.empreinte(sel, "TM261205" + (1000 + k), code, 1));
            assertEquals(e, TicketMonnaieControle.empreinte(sel, num.toLowerCase(), code, 1), "numero en minuscules");
        }
        // iterations de service : verification juste et fausse
        String sel = TicketMonnaieControle.nouveauSel();
        String e = TicketMonnaieControle.empreinte(sel, "TM2612040007", "0420");
        assertEquals(TicketMonnaieControle.Verdict.JUSTE,
                TicketMonnaieControle.verifier(true, sel, e, 0, "TM2612040007", "0420"));
        assertEquals(TicketMonnaieControle.Verdict.FAUX,
                TicketMonnaieControle.verifier(true, sel, e, 4, "TM2612040007", "0421"));
        assertEquals(TicketMonnaieControle.Verdict.JUSTE,
                TicketMonnaieControle.verifier(true, sel, e, 0, "TM2612040007", "à4é0"), "douchette AZERTY");
    }

    @Test
    void lesCodesSontQuatreChiffresBienRepartis() {
        int[] dizaines = new int[10];
        for (int k = 0; k < 20_000; k++) {
            String c = TicketMonnaieControle.nouveauCode();
            assertTrue(c.matches("[0-9]{4}"), c);
            dizaines[c.charAt(0) - '0']++;
        }
        for (int d : dizaines) {
            assertTrue(d > 1600 && d < 2400, "repartition " + d);
        }
    }

    @Test
    void leScanDonneLeNumeroEtLeCode() {
        Random r = new Random(GRAINE + 3);
        for (int k = 0; k < 2000; k++) {
            String num = String.format("TM%02d%02d%02d%04d", r.nextInt(100), 1 + r.nextInt(12), 1 + r.nextInt(28),
                    r.nextInt(10000));
            String code = code(r);
            assertArrayEquals(new String[] { num, code },
                    TicketMonnaieControle.lireScan(TicketMonnaieControle.scan(num, code)));
            assertArrayEquals(new String[] { num, null },
                    TicketMonnaieControle.lireScan(" " + num.toLowerCase() + " "));
        }
        // douchette en AZERTY : la rangee du haut donne les chiffres
        assertArrayEquals(new String[] { "TM2612040001", "1234" }, TicketMonnaieControle.lireScan("TMé-&éà'ààà&&é\"'"));
        assertArrayEquals(new String[] { null, null }, TicketMonnaieControle.lireScan("   "));
        assertNull(TicketMonnaieControle.normaliser(null));
    }

    @Test
    void unCodeNEstTireQuALImpressionQuiLeRemetAuClient() {
        for (int m = 0; m < 32; m++) {
            boolean requis = (m & 1) != 0, apercu = (m & 2) != 0, duplicata = (m & 4) != 0, nouveau = (m & 8) != 0,
                    pose = (m & 16) != 0;
            TicketMonnaieControle.Impression i = TicketMonnaieControle.impression(requis, apercu, duplicata, nouveau,
                    pose);
            if (!requis) {
                assertEquals(TicketMonnaieControle.Impression.SANS_LIGNE, i, "ticket ancien : comme avant");
                continue;
            }
            // jamais de code tire a l'apercu (ecran) ni a une reimpression de vente
            assertTrue(i != TicketMonnaieControle.Impression.TIRER || (!apercu && (nouveau || !duplicata && !pose)));
            // la premiere impression et le duplicata avec accord remettent un code
            if (!apercu && (nouveau || (!duplicata && !pose))) {
                assertEquals(TicketMonnaieControle.Impression.TIRER, i);
            }
            if (!nouveau && (duplicata || pose)) {
                assertEquals(TicketMonnaieControle.Impression.SUR_ORIGINAL, i, "reimpression de vente sans code");
            }
            if (apercu && (nouveau || !duplicata && !pose)) {
                assertEquals(TicketMonnaieControle.Impression.MASQUE, i);
            }
        }
    }
}
