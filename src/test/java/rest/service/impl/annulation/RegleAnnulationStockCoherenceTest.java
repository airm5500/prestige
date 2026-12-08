package rest.service.impl.annulation;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 08/12, point 10 : coherence de l'annulation par mouvement inverse, sur des milliers d'operations tirees au
 * hasard (graine fixe). Pour chaque produit : plusieurs lignes, quantites differentes, quantite 1 et grandes, stock a
 * 0, stock juste suffisant, stock insuffisant ; ajustements positifs et negatifs, retours.
 *
 * Regles verifiees :
 * <ul>
 * <li>operation puis annulation : le stock revient exactement a sa valeur, jamais negatif ;</li>
 * <li>suivi des mouvements (stock initial + entrees - sorties) = stock actuel, annulations comprises ;</li>
 * <li>somme des mouvements de l'operation et de son inverse, par sens, nulle ;</li>
 * <li>une ligne qui rendrait le stock negatif est refusee (null), sans rien changer.</li>
 * </ul>
 */
class RegleAnnulationStockCoherenceTest {

    private static final long GRAINE = 20261208L;
    private static final int OPERATIONS = 20000;
    private static final String[] TYPES = { RegleAnnulationStock.TYPE_AJUSTEMENT_NEGATIF,
            RegleAnnulationStock.TYPE_AJUSTEMENT_POSITIF, RegleAnnulationStock.TYPE_RETOUR_FOURNISSEUR };

    /** Quantite du mouvement d'origine selon la convention de son type (07 negative, 08 et 09 positives). */
    private static int quantiteOrigine(Random r, String type) {
        int q = r.nextInt(4) == 0 ? 1 : 1 + r.nextInt(r.nextBoolean() ? 9 : 500);
        return RegleAnnulationStock.TYPE_AJUSTEMENT_NEGATIF.equals(type) ? -q : q;
    }

    /** Suivi des mouvements, comme l'ecran : entrees (08) et sorties (07 negatif, 09 positif). */
    private static int suivi(int initial, Map<String, Integer> sommes) {
        return initial + sommes.getOrDefault("08", 0) + sommes.getOrDefault("07", 0) - sommes.getOrDefault("09", 0);
    }

    @Test
    void operationPuisAnnulationRendExactementLeStock() {
        Random r = new Random(GRAINE);
        int refusees = 0, annulees = 0;
        for (int k = 0; k < OPERATIONS; k++) {
            String type = TYPES[r.nextInt(TYPES.length)];
            int q = quantiteOrigine(r, type);
            int effet = RegleAnnulationStock.effetSurStock(type, q);
            // stock avant l'operation : assez pour qu'elle ait eu lieu (une sortie ne rend jamais le stock negatif)
            int avant = Math.max(0, -effet) + r.nextInt(r.nextBoolean() ? 3 : 1000);
            int apresOperation = avant + effet;
            assertTrue(apresOperation >= 0, "cas " + k);
            // entre l'operation et l'annulation : des ventes ou des entrees ont pu passer
            int vie = r.nextInt(3) == 0 ? -r.nextInt(apresOperation + 1) : r.nextInt(50);
            int actuel = apresOperation + vie;
            Integer apresAnnulation = RegleAnnulationStock.stockApres(actuel, type, q);
            int attendu = actuel - effet;
            if (attendu < 0) {
                assertNull(apresAnnulation, "cas " + k + " : stock negatif accepte " + type + " " + q + " " + actuel);
                refusees++;
                continue;
            }
            annulees++;
            assertEquals(Integer.valueOf(attendu), apresAnnulation, "cas " + k);
            // sans vie entre les deux, on retrouve exactement le stock d'avant l'operation
            if (vie == 0) {
                assertEquals(Integer.valueOf(avant), apresAnnulation, "cas " + k);
            }
            assertEquals(0, effet + RegleAnnulationStock.effetInverse(type, q), "cas " + k);
        }
        assertTrue(refusees > 100 && annulees > 1000, "jeu d'essai varie : " + refusees + " / " + annulees);
    }

    @Test
    void suiviDesMouvementsEgaleStockAvecAnnulations() {
        Random r = new Random(GRAINE + 1);
        for (int produit = 0; produit < 2000; produit++) {
            int initial = r.nextInt(5) == 0 ? 0 : r.nextInt(300);
            int stock = initial;
            Map<String, Integer> sommes = new HashMap<>();
            List<String[]> faites = new ArrayList<>();
            int lignes = 1 + r.nextInt(12);
            for (int i = 0; i < lignes; i++) {
                String type = TYPES[r.nextInt(TYPES.length)];
                int q = quantiteOrigine(r, type);
                int effet = RegleAnnulationStock.effetSurStock(type, q);
                if (stock + effet < 0) {
                    continue; // l'operation elle-meme aurait ete refusee
                }
                stock += effet;
                sommes.merge(type, q, Integer::sum);
                faites.add(new String[] { type, String.valueOf(q) });
                assertEquals(stock, suivi(initial, sommes), "produit " + produit + " ligne " + i);
            }
            // annulations dans le desordre ; une sur deux
            for (String[] op : faites) {
                if (r.nextBoolean()) {
                    continue;
                }
                String type = op[0];
                int q = Integer.parseInt(op[1]);
                Integer apres = RegleAnnulationStock.stockApres(stock, type, q);
                if (apres == null) {
                    assertTrue(stock + RegleAnnulationStock.effetInverse(type, q) < 0);
                    continue; // refusee : rien ne change
                }
                String typeInverse = RegleAnnulationStock.typeInverse(type);
                sommes.merge(typeInverse, RegleAnnulationStock.quantiteMouvementInverse(type, q), Integer::sum);
                stock = apres;
                assertTrue(stock >= 0);
                assertEquals(stock, suivi(initial, sommes), "produit " + produit + " apres annulation " + type);
            }
        }
    }

    @Test
    void typesInverses() {
        assertEquals("08", RegleAnnulationStock.typeInverse("07"));
        assertEquals("07", RegleAnnulationStock.typeInverse("08"));
        assertEquals("09", RegleAnnulationStock.typeInverse("09"));
        assertThrows(IllegalArgumentException.class, () -> RegleAnnulationStock.typeInverse("02"));
        assertThrows(IllegalArgumentException.class, () -> RegleAnnulationStock.typeInverse("04"));
        // ajustement : quantite inverse signee ; retour : quantite retournee negative
        assertEquals(5, RegleAnnulationStock.quantiteMouvementInverse("07", -5));
        assertEquals(-5, RegleAnnulationStock.quantiteMouvementInverse("08", 5));
        assertEquals(-5, RegleAnnulationStock.quantiteMouvementInverse("09", 5));
        // stock juste suffisant, a zero, insuffisant
        assertEquals(Integer.valueOf(0), RegleAnnulationStock.stockApres(5, "08", 5));
        assertNull(RegleAnnulationStock.stockApres(4, "08", 5));
        assertEquals(Integer.valueOf(5), RegleAnnulationStock.stockApres(0, "09", 5));
        assertEquals(Integer.valueOf(5), RegleAnnulationStock.stockApres(0, "07", -5));
    }

    @Test
    void refusDuRetour() {
        assertTrue(RegleAnnulationStock.refusRetour("enable", false, false, false, false).isEmpty());
        assertEquals(1, RegleAnnulationStock.refusRetour("cancel", false, false, false, false).size());
        assertEquals(1, RegleAnnulationStock.refusRetour("enable", true, true, true, true).size());
        for (String s : new String[] { "is_Process", "is_Waiting", "is_Refused", "is_Abandoned", "delete" }) {
            assertFalse(RegleAnnulationStock.refusRetour(s, false, false, false, false).isEmpty(), s);
        }
        assertEquals(3, RegleAnnulationStock.refusRetour("enable", false, true, true, true).size());
        assertTrue(RegleAnnulationStock.avoirRecu("VRI 1", null, null, null));
        assertTrue(RegleAnnulationStock.avoirRecu(null, 0, null, null));
        assertTrue(RegleAnnulationStock.avoirRecu(null, null, new Object(), null));
        assertTrue(RegleAnnulationStock.avoirRecu(null, null, null, new Object()));
        assertFalse(RegleAnnulationStock.avoirRecu("  ", null, null, null));
        assertTrue(RegleAnnulationStock.reponseFournisseur("repondu", 0));
        assertTrue(RegleAnnulationStock.reponseFournisseur(null, 1));
        assertFalse(RegleAnnulationStock.reponseFournisseur("ENVOYE", 0));
    }

    /**
     * Defaut trouve par le test d'ecran : le mouvement inverse reprenait la cle de la ligne de retour, deja portee par
     * le mouvement d'origine ; la cle est unique (pkey_unq) : l'annulation echouait. Cle distincte, 100 car. au plus.
     */
    @Test
    void cleDuMouvementInverseDistincteEtCourte() {
        Random r = new Random(GRAINE + 2);
        for (int i = 0; i < 2000; i++) {
            String ligne = r.nextBoolean() ? java.util.UUID.randomUUID().toString() : String.valueOf(r.nextLong());
            String cle = RegleAnnulationStock.cleMouvementInverse(ligne);
            assertFalse(cle.equals(ligne));
            assertTrue(cle.endsWith(ligne) && cle.length() <= 100, cle);
            assertEquals(cle, RegleAnnulationStock.cleMouvementInverse(ligne));
        }
        assertThrows(IllegalArgumentException.class, () -> RegleAnnulationStock.cleMouvementInverse(" "));
    }

    /** Defaut trouve par le test d'ecran : tinyint(1) lu en Boolean faisait echouer la liste des motifs (500). */
    @Test
    void indicateurBooleenOuNombre() {
        assertTrue(RegleAnnulationStock.vrai(Boolean.TRUE));
        assertFalse(RegleAnnulationStock.vrai(Boolean.FALSE));
        assertTrue(RegleAnnulationStock.vrai(1));
        assertTrue(RegleAnnulationStock.vrai(1L));
        assertFalse(RegleAnnulationStock.vrai(0));
        assertFalse(RegleAnnulationStock.vrai(0L));
        assertFalse(RegleAnnulationStock.vrai(null));
        assertFalse(RegleAnnulationStock.vrai("1"));
    }

    @Test
    void refusDeLAjustement() {
        assertTrue(RegleAnnulationStock.refusAjustement("enable", false, false).isEmpty());
        assertFalse(RegleAnnulationStock.refusAjustement("is_Process", false, false).isEmpty());
        assertFalse(RegleAnnulationStock.refusAjustement("enable", true, false).isEmpty());
        assertFalse(RegleAnnulationStock.refusAjustement("enable", false, true).isEmpty());
        assertTrue(RegleAnnulationStock.message(List.of("a")).endsWith("Rien n'a été modifié."));
        assertTrue(RegleAnnulationStock.message(List.of("a", "b")).contains("\n- b"));
        assertNull(RegleAnnulationStock.commentaire("   "));
        assertEquals(255, RegleAnnulationStock.commentaire("x".repeat(400)).length());
    }
}
