package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * Demande du 01/12 : coherence de la regle du numero de BL ({@link RegleNumeroBl}), sur des milliers d'operations
 * tirees au hasard (graine fixe) : import, suppression de commande, creation de BL, annulation de BL, sur deux
 * grossistes, avec des numeros ecrits de plusieurs facons (casse, separateurs, zeros de tete).
 */
class RegleNumeroBlCoherenceTest {

    private static final String[] GROSSISTES = { "G1", "G2" };
    /* chaque groupe : memes cles ecrites differemment */
    private static final String[][] NUMEROS = { { "RL553316A", "rl-553316a", "RL 553316 A" },
            { "00123", "123", "0-123" }, { "BL/2026/7", "bl2026 7" }, { "X9" } };

    private static final class Commande {
        final String grossiste;
        final String numero;
        final String ref;
        boolean supprimee;
        boolean close;

        Commande(String grossiste, String numero, String ref) {
            this.grossiste = grossiste;
            this.numero = numero;
            this.ref = ref;
        }
    }

    private static final class Bl {
        final String grossiste;
        final String numero;
        boolean annule;

        Bl(String grossiste, String numero) {
            this.grossiste = grossiste;
            this.numero = numero;
        }
    }

    @Test
    void milliersDOperationsAuHasard() {
        Random r = new Random(20261201L);
        int imports = 0, importsEnDouble = 0, refusImport = 0, creations = 0, refusCreation = 0;
        for (int partie = 0; partie < 300; partie++) {
            List<Commande> commandes = new ArrayList<>();
            List<Bl> bls = new ArrayList<>();
            for (int op = 0; op < 60; op++) {
                String g = GROSSISTES[r.nextInt(GROSSISTES.length)];
                String[] groupe = NUMEROS[r.nextInt(NUMEROS.length)];
                String n = groupe[r.nextInt(groupe.length)];
                int choix = r.nextInt(10);
                if (choix < 4) { // import
                    boolean bl = bls.stream().anyMatch(b -> !b.annule && b.grossiste.equals(g) && memeCle(b.numero, n));
                    boolean enCours = commandes.stream()
                            .anyMatch(c -> !c.supprimee && !c.close && c.grossiste.equals(g) && memeCle(c.numero, n));
                    String etat = RegleNumeroBl.etatImport(bl, enCours);
                    /* seul un BL non annule bloque ; une commande en cours n'est qu'une information */
                    assertEquals(!bl, RegleNumeroBl.importable(etat), etat);
                    assertEquals(!bl && !enCours, RegleNumeroBl.cocheParDefaut(etat));
                    if (RegleNumeroBl.importable(etat)) {
                        commandes.add(new Commande(g, n, "C" + partie + "-" + op));
                        imports++;
                        importsEnDouble += enCours ? 1 : 0;
                    } else {
                        refusImport++;
                    }
                } else if (choix < 5) { // suppression d'une commande en cours
                    commandes.stream().filter(c -> !c.supprimee && !c.close).findAny()
                            .ifPresent(c -> c.supprimee = true);
                } else if (choix < 8) { // creation du BL d'une commande en cours
                    List<Commande> enCours = new ArrayList<>();
                    commandes.stream().filter(c -> !c.supprimee && !c.close).forEach(enCours::add);
                    if (enCours.isEmpty()) {
                        continue;
                    }
                    Commande c = enCours.get(r.nextInt(enCours.size()));
                    List<String> pris = new ArrayList<>();
                    bls.stream().filter(b -> !b.annule && b.grossiste.equals(c.grossiste))
                            .forEach(b -> pris.add(b.numero));
                    boolean refus = RegleNumeroBl.creationRefusee(c.numero, pris);
                    assertEquals(pris.stream().anyMatch(p -> memeCle(p, c.numero)), refus);
                    if (refus) {
                        String b = RegleNumeroBl.dejaPris(c.numero, pris);
                        assertTrue(memeCle(b, c.numero));
                        assertTrue(RegleNumeroBl.refusCreation(c.numero, b, "X").contains("déjà été utilisé"));
                        refusCreation++;
                    } else {
                        bls.add(new Bl(c.grossiste, c.numero));
                        c.close = true;
                        creations++;
                    }
                } else { // annulation d'un BL
                    bls.stream().filter(b -> !b.annule).findAny().ifPresent(b -> b.annule = true);
                }
                /* invariant : jamais deux BL non annules du meme grossiste et du meme numero */
                Set<String> vus = new HashSet<>();
                for (Bl b : bls) {
                    if (!b.annule) {
                        assertTrue(vus.add(b.grossiste + "|" + NumeroBlImport.cle(b.numero)),
                                "BL en double : " + b.numero);
                    }
                }
            }
        }
        /* jeux varies : chaque cas a ete rencontre souvent */
        assertTrue(
                imports > 1000 && importsEnDouble > 200 && refusImport > 200 && creations > 1000 && refusCreation > 200,
                imports + " " + importsEnDouble + " " + refusImport + " " + creations + " " + refusCreation);
    }

    @Test
    void deuxCommandesEnCoursMemeNumeroLaPremiereCreeeLaSecondeRefusee() {
        /* import du meme BL deux fois : deux commandes en cours */
        assertEquals(RegleNumeroBl.A_IMPORTER, RegleNumeroBl.etatImport(false, false));
        String second = RegleNumeroBl.etatImport(false, true);
        assertEquals(RegleNumeroBl.DEJA_IMPORTE, second);
        assertTrue(RegleNumeroBl.importable(second));
        assertFalse(RegleNumeroBl.cocheParDefaut(second));
        assertEquals("Déjà en commande en cours : CMD1, CMD2", RegleNumeroBl.libelle(second, List.of("CMD1", "CMD2")));
        /* creation : la premiere passe, la seconde est refusee */
        List<String> pris = new ArrayList<>();
        assertFalse(RegleNumeroBl.creationRefusee("RL553316A", pris));
        pris.add("RL553316A");
        assertTrue(RegleNumeroBl.creationRefusee("rl-553316a", pris));
        /* une fois le BL cree, l'import est bloque */
        assertFalse(RegleNumeroBl.importable(RegleNumeroBl.etatImport(true, false)));
        assertFalse(RegleNumeroBl.importable(RegleNumeroBl.etatImport(true, true)));
        /* BL annule : le numero se reprend */
        assertFalse(RegleNumeroBl.creationRefusee("RL553316A", List.of()));
        /* numero vide : jamais refuse par la regle (la creation exige une reference par ailleurs) */
        assertFalse(RegleNumeroBl.creationRefusee("  ", List.of("X")));
        assertNull(RegleNumeroBl.dejaPris(null, List.of("X")));
    }

    @Test
    void doublonsDeLaCreationEnLot() {
        Random r = new Random(1201L);
        for (int k = 0; k < 2000; k++) {
            List<String[]> l = new ArrayList<>();
            int n = 1 + r.nextInt(12);
            for (int i = 0; i < n; i++) {
                String[] groupe = NUMEROS[r.nextInt(NUMEROS.length)];
                l.add(new String[] { GROSSISTES[r.nextInt(2)], groupe[r.nextInt(groupe.length)], "C" + i });
            }
            List<String> d = RegleNumeroBl.doublons(l);
            assertEquals(n, d.size());
            Map<String, String> premiere = new HashMap<>();
            for (int i = 0; i < n; i++) {
                String cle = l.get(i)[0] + "|" + NumeroBlImport.cle(l.get(i)[1]);
                String p = premiere.putIfAbsent(cle, l.get(i)[2]);
                /* la premiere n'a pas de doublon ; les suivantes renvoient a la premiere */
                assertEquals(p, d.get(i));
            }
        }
    }

    private static boolean memeCle(String a, String b) {
        String ca = NumeroBlImport.cle(a);
        return ca != null && ca.equals(NumeroBlImport.cle(b));
    }
}
