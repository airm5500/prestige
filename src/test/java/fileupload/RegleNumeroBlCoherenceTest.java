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
 * tirees au hasard (graine fixe) : import, suppression de commande, creation de BL (confirmee ou non quand un numero
 * semblable existe), annulation de BL, sur deux grossistes, avec des numeros ecrits de plusieurs facons.
 * <p>
 * Regle de l'utilisateur (01/12) : R7-123 et R7123, 00123 et 123 ne sont pas le meme numero. Seuls la casse et les
 * espaces de bord sont ignores. Un numero semblable (memes chiffres et lettres) est signale et demande confirmation.
 */
class RegleNumeroBlCoherenceTest {

    private static final String[] GROSSISTES = { "G1", "G2" };
    /* chaque groupe : numeros semblables ; ecritures du MEME numero : casse et espaces de bord */
    private static final String[][] NUMEROS = {
            { "RL553316A", "rl553316a", " RL553316A ", "RL-553316A", "RL 553316 A" },
            { "00123", "123", "0-123", " 123" }, { "BKE-765220", "BKE/765220", "bke-765220" }, { "X9", "x9" } };

    private static final class Commande {
        final String grossiste;
        final String numero;
        boolean supprimee;
        boolean close;

        Commande(String grossiste, String numero) {
            this.grossiste = grossiste;
            this.numero = numero;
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
    void lesExemplesDeLUtilisateur() {
        assertFalse(RegleNumeroBl.memeNumero("R7-123", "R7123"));
        assertFalse(RegleNumeroBl.memeNumero("r7-123", "r7123"));
        assertFalse(RegleNumeroBl.memeNumero("00123", "123"));
        assertFalse(RegleNumeroBl.memeNumero("BKE-765220", "BKE/765220"));
        assertTrue(RegleNumeroBl.memeNumero("r7123", "R7123"));
        assertTrue(RegleNumeroBl.memeNumero(" R7123 ", "R7123"));
        assertTrue(RegleNumeroBl.semblable("R7-123", "R7123"));
        assertTrue(RegleNumeroBl.semblable("00123", "123"));
        assertTrue(RegleNumeroBl.semblable("BKE-765220", "BKE/765220"));
        assertFalse(RegleNumeroBl.semblable("R7123", "r7123"));
        assertFalse(RegleNumeroBl.semblable("R7123", "R7124"));
        /* creation : meme numero refuse ; semblable seulement apres confirmation */
        List<String> pris = List.of("BKE/765220");
        assertFalse(RegleNumeroBl.creationRefusee("BKE-765220", pris));
        assertEquals("BKE/765220", RegleNumeroBl.semblableA("BKE-765220", pris));
        assertFalse(RegleNumeroBl.creationPermise("BKE-765220", pris, false));
        assertTrue(RegleNumeroBl.creationPermise("BKE-765220", pris, true));
        assertFalse(RegleNumeroBl.creationPermise("bke/765220", pris, true));
        assertEquals(
                "Un BL au numéro semblable existe déjà chez ce grossiste : BKE/765220 (commande CMD1). "
                        + "Créer quand même le BL BKE-765220 ?",
                RegleNumeroBl.questionSemblable("bke-765220", "BKE/765220", "CMD1"));
        /* import : un BL semblable n'est qu'une information */
        String e = RegleNumeroBl.etatImport(false, false, true);
        assertEquals(RegleNumeroBl.SEMBLABLE_SAISI, e);
        assertTrue(RegleNumeroBl.importable(e));
        assertFalse(RegleNumeroBl.cocheParDefaut(e));
        assertEquals("Numéro semblable déjà saisi : BKE/765220", RegleNumeroBl.libelle(e, List.of("BKE/765220")));
    }

    @Test
    void milliersDOperationsAuHasard() {
        Random r = new Random(20261201L);
        int imports = 0, importsEnDouble = 0, importsSemblables = 0, refusImport = 0, creations = 0, refusCreation = 0,
                semblablesConfirmes = 0, semblablesAbandonnes = 0;
        for (int partie = 0; partie < 300; partie++) {
            List<Commande> commandes = new ArrayList<>();
            List<Bl> bls = new ArrayList<>();
            for (int op = 0; op < 60; op++) {
                String g = GROSSISTES[r.nextInt(GROSSISTES.length)];
                String[] groupe = NUMEROS[r.nextInt(NUMEROS.length)];
                String n = groupe[r.nextInt(groupe.length)];
                int choix = r.nextInt(10);
                if (choix < 4) { // import
                    boolean bl = bls.stream()
                            .anyMatch(b -> !b.annule && b.grossiste.equals(g) && RegleNumeroBl.memeNumero(b.numero, n));
                    boolean blSemblable = bls.stream()
                            .anyMatch(b -> !b.annule && b.grossiste.equals(g) && RegleNumeroBl.semblable(b.numero, n));
                    boolean enCours = commandes.stream().anyMatch(c -> !c.supprimee && !c.close && c.grossiste.equals(g)
                            && RegleNumeroBl.memeNumero(c.numero, n));
                    String etat = RegleNumeroBl.etatImport(bl, enCours, blSemblable);
                    /* seul un BL non annule du MEME numero bloque */
                    assertEquals(!bl, RegleNumeroBl.importable(etat), etat);
                    assertEquals(!bl && !enCours && !blSemblable, RegleNumeroBl.cocheParDefaut(etat));
                    if (RegleNumeroBl.importable(etat)) {
                        commandes.add(new Commande(g, n));
                        imports++;
                        importsEnDouble += enCours ? 1 : 0;
                        importsSemblables += blSemblable ? 1 : 0;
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
                    boolean memePris = pris.stream().anyMatch(p -> RegleNumeroBl.memeNumero(p, c.numero));
                    boolean semblablePris = pris.stream().anyMatch(p -> RegleNumeroBl.semblable(p, c.numero));
                    assertEquals(memePris, RegleNumeroBl.creationRefusee(c.numero, pris));
                    boolean confirme = r.nextBoolean();
                    boolean permise = RegleNumeroBl.creationPermise(c.numero, pris, confirme);
                    assertEquals(!memePris && (confirme || !semblablePris), permise);
                    if (memePris) {
                        String b = RegleNumeroBl.dejaPris(c.numero, pris);
                        assertTrue(RegleNumeroBl.memeNumero(b, c.numero));
                        assertTrue(RegleNumeroBl.refusCreation(c.numero, b, "X").contains("déjà été utilisé"));
                        refusCreation++;
                    } else if (!permise) {
                        assertTrue(RegleNumeroBl.semblable(RegleNumeroBl.semblableA(c.numero, pris), c.numero));
                        semblablesAbandonnes++; // « Créer quand même ? » : non, rien n'est cree
                    } else {
                        semblablesConfirmes += semblablePris ? 1 : 0;
                        bls.add(new Bl(c.grossiste, c.numero));
                        c.close = true;
                        creations++;
                    }
                } else { // annulation d'un BL
                    bls.stream().filter(b -> !b.annule).findAny().ifPresent(b -> b.annule = true);
                }
                /* invariant : jamais deux BL non annules du meme grossiste et du MEME numero */
                Set<String> vus = new HashSet<>();
                for (Bl b : bls) {
                    if (!b.annule) {
                        assertTrue(vus.add(b.grossiste + "|" + RegleNumeroBl.cleExacte(b.numero)),
                                "BL en double : " + b.numero);
                    }
                }
            }
        }
        /* jeux varies : chaque cas a ete rencontre souvent */
        assertTrue(imports > 1000 && importsEnDouble > 200 && importsSemblables > 100 && refusImport > 100
                && creations > 1000 && refusCreation > 100 && semblablesConfirmes > 100 && semblablesAbandonnes > 100,
                imports + " " + importsEnDouble + " " + importsSemblables + " " + refusImport + " " + creations + " "
                        + refusCreation + " " + semblablesConfirmes + " " + semblablesAbandonnes);
    }

    @Test
    void deuxCommandesEnCoursMemeNumeroLaPremiereCreeeLaSecondeRefusee() {
        assertEquals(RegleNumeroBl.A_IMPORTER, RegleNumeroBl.etatImport(false, false, false));
        String second = RegleNumeroBl.etatImport(false, true, false);
        assertEquals(RegleNumeroBl.DEJA_IMPORTE, second);
        assertTrue(RegleNumeroBl.importable(second));
        assertFalse(RegleNumeroBl.cocheParDefaut(second));
        assertEquals("Déjà en commande en cours : CMD1, CMD2", RegleNumeroBl.libelle(second, List.of("CMD1", "CMD2")));
        List<String> pris = new ArrayList<>();
        assertFalse(RegleNumeroBl.creationRefusee("RL553316A", pris));
        pris.add("RL553316A");
        assertTrue(RegleNumeroBl.creationRefusee("rl553316a", pris));
        assertFalse(RegleNumeroBl.creationRefusee("RL-553316A", pris)); // semblable, pas le meme
        assertFalse(RegleNumeroBl.importable(RegleNumeroBl.etatImport(true, false, false)));
        assertFalse(RegleNumeroBl.importable(RegleNumeroBl.etatImport(true, true, true)));
        assertFalse(RegleNumeroBl.creationRefusee("RL553316A", List.of()));
        assertFalse(RegleNumeroBl.creationRefusee("  ", List.of("X")));
        assertNull(RegleNumeroBl.dejaPris(null, List.of("X")));
        assertNull(RegleNumeroBl.semblableA(null, List.of("X")));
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
                String cle = l.get(i)[0] + "|" + RegleNumeroBl.cleExacte(l.get(i)[1]);
                String p = premiere.putIfAbsent(cle, l.get(i)[2]);
                assertEquals(p, d.get(i));
            }
        }
    }

    /**
     * Retour du 06/12/2026 : numero a caractere special refuse (« N°01812420 »). Sur 20 000 numeros tires au hasard
     * (graine fixe) dans un alphabet qui melange caracteres admis et speciaux : refuse si et seulement si un caractere
     * n'est pas admis ; le motif cite chaque caractere fautif une fois et jamais un caractere admis ; vide ou blanc :
     * pas de refus (l'obligation se controle a part).
     */
    @Test
    void caracteresSpeciauxRefusesEtSeulementEux() {
        String admis = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-/._ ";
        String speciaux = "°&#+'\"%?!*()@éèàÉç:;,<>€$\\";
        String tous = admis + speciaux;
        Random r = new Random(20261206L);
        int refuses = 0;
        for (int i = 0; i < 20000; i++) {
            int n = 1 + r.nextInt(20);
            StringBuilder b = new StringBuilder();
            for (int k = 0; k < n; k++) {
                b.append(r.nextInt(4) == 0 ? speciaux.charAt(r.nextInt(speciaux.length()))
                        : admis.charAt(r.nextInt(admis.length())));
            }
            String numero = b.toString();
            String coeur = numero.trim();
            Set<Character> fautifs = new HashSet<>();
            for (char c : coeur.toCharArray()) {
                if (admis.indexOf(c) < 0) {
                    fautifs.add(c);
                }
            }
            String motif = RegleNumeroBl.refusCaracteres(numero);
            if (coeur.isEmpty() || fautifs.isEmpty()) {
                assertNull(motif, numero);
                continue;
            }
            refuses++;
            assertTrue(motif != null && motif.contains("caractères non admis"), numero);
            int debutCites = motif.indexOf("admis (") + 7;
            String cites = motif.substring(debutCites, motif.indexOf(") : seuls", debutCites));
            for (char c : fautifs) {
                assertTrue(cites.indexOf(c) >= 0, numero + " : " + c + " non cite");
            }
            for (String x : cites.split(" ")) {
                assertEquals(1, x.length(), cites);
                assertTrue(fautifs.contains(x.charAt(0)), x + " cite a tort");
            }
            assertEquals(fautifs.size(), cites.split(" ").length, cites);
            assertTrue(tous.length() > 0);
        }
        assertTrue(refuses > 5000, "jeu d'essai varie : " + refuses);
        assertNull(RegleNumeroBl.refusCaracteres(null));
        assertNull(RegleNumeroBl.refusCaracteres("   "));
        assertNull(RegleNumeroBl.refusCaracteres("R7/45-12.A_B 9"));
        assertTrue(RegleNumeroBl.refusCaracteres("N°01812420") != null);
        assertTrue(RegleNumeroBl.refusCaracteres("12'34") != null);
    }
}
