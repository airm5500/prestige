package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Random;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Plan du 23/12, point 3 : fichiers UBIPHARM sans « Etablissement » ni « Qte UG ». Les quatre fichiers recus le 23/12,
 * puis 3 000 factures tirees au hasard (graine fixe) ecrites dans les deux dispositions : memes BL, memes lignes, memes
 * montants, memes autres codes.
 */
class FormatUbipharmCoherenceTest {

    private static final String AVEC = "Etablissement;N° Facture;N° ligne;CIP/EAN13;Libellé du produit;Qté commandée;"
            + "Qté UG;Qté livrée;Prix de cession;Prix public;N° commande;Tva;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13\r\n";
    private static final String SANS = "N° Facture;N° ligne;CIP/EAN13;Libellé du produit;Qté commandée;Qté livrée;"
            + "Prix de cession;Prix public;N° commande;Tva;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13\r\n";

    private static DecoupageBl.Resultat fichier(String nom) throws IOException {
        try (InputStream in = FormatUbipharmCoherenceTest.class.getResourceAsStream("/import-bl-ubipharm/" + nom)) {
            return DecoupageBl.decouper(new InputStreamReader(in, StandardCharsets.UTF_8), "LABOREX", nom);
        }
    }

    private static void verifier(String nom, String numero, int lignes, long unites, long ht) throws IOException {
        DecoupageBl.Resultat r = fichier(nom);
        assertTrue(r.estValide(), nom + " : " + r.getErreurs());
        assertEquals(1, r.getBls().size(), nom);
        DecoupageBl.Bl bl = r.getBls().get(0);
        assertEquals(numero, bl.getNumero());
        assertEquals(lignes, bl.getNbLignes(), nom);
        assertEquals(unites, bl.getUnites(), nom);
        assertEquals(ht, bl.getMontantHt(), nom);
        bl.getLignes().forEach(l -> assertEquals(0, l.getUg(), nom));
    }

    @Test
    @DisplayName("Les fichiers recus le 23/12 : numero, lignes, unites, montant")
    void fichiersRecus() throws IOException {
        verifier("FACTURE-BKE-787599.csv", "BKE-787599", 1, 2, 2L * 1532);
        verifier("FACTURE-VRI-719058.csv", "VRI-719058", 1, 2, 2L * 3613);
        verifier("FACTURE-YOP-260846.csv", "YOP-260846", 2, 3, 2L * 34105 + 8668);
        DecoupageBl.Resultat r = fichier("FACTURE-YOP-261289.csv");
        assertTrue(r.estValide(), String.valueOf(r.getErreurs()));
        assertEquals(7, r.bl("YOP-261289").getNbLignes());
        DecoupageBl.Ligne dicetel = r.bl("YOP-261289").getLignes().get(0);
        assertEquals(5, dicetel.getQuantite());
        assertEquals("3272383", dicetel.getCode());
        assertEquals(5L * 2773, dicetel.getMontantHt());
        assertEquals("3400932723836", dicetel.getColonnes().get(CodesContradictoires.PREMIERE_COLONNE_LABOREX));
    }

    @Test
    @DisplayName("3 000 factures : les deux dispositions donnent le meme BL")
    void memeResultatDansLesDeuxDispositions() throws IOException {
        Random h = new Random(20261223L);
        String[] sites = { "BKE", "VRI", "YOP", "GNA", "ABJ" };
        for (int f = 0; f < 3000; f++) {
            String site = sites[h.nextInt(sites.length)];
            String facture = String.valueOf(100000 + h.nextInt(900000));
            StringBuilder avec = new StringBuilder(AVEC);
            StringBuilder sans = new StringBuilder(SANS);
            int n = 1 + h.nextInt(12);
            for (int i = 1; i <= n; i++) {
                int cmde = h.nextInt(60);
                int livree = h.nextInt(4) == 0 ? h.nextInt(cmde + 1) : cmde;
                double pa = h.nextInt(90000) + (h.nextBoolean() ? 0.5 : 0);
                String debut = facture + ";" + i + ";" + (1000000 + h.nextInt(8999999)) + ";\"PRODUIT "
                        + (h.nextInt(5) == 0 ? "; A " : "É ") + i + "   \";" + cmde + ";";
                String fin = livree + String.format(Locale.ROOT, ";%.1f;%.1f;", pa, pa * 1.5) + h.nextInt(99999) + ";"
                        + (h.nextBoolean() ? "0.0" : "18.0") + ";" + (3400930000000L + h.nextInt(9999999)) + ";;;;\r\n";
                avec.append(site).append(';').append(debut).append("0;").append(fin);
                sans.append(debut).append(fin);
            }
            DecoupageBl.Resultat a = DecoupageBl.decouper(new StringReader(avec.toString()), "LABOREX", "renomme.csv");
            DecoupageBl.Resultat s = DecoupageBl.decouper(new StringReader(sans.toString()), "LABOREX",
                    "FACTURE-" + site + "-" + facture + (h.nextInt(4) == 0 ? "(1)" : "") + ".csv");
            assertTrue(a.estValide() && s.estValide(), a.getErreurs() + " / " + s.getErreurs());
            DecoupageBl.Bl ba = a.getBls().get(0);
            DecoupageBl.Bl bs = s.getBls().get(0);
            assertEquals(ba.getNumero(), bs.getNumero());
            assertEquals(ba.getMontantHt(), bs.getMontantHt());
            assertEquals(ba.getUnites(), bs.getUnites());
            List<List<String>> ca = new ArrayList<>();
            List<List<String>> cs = new ArrayList<>();
            ba.getLignes().forEach(l -> ca.add(l.getColonnes()));
            bs.getLignes().forEach(l -> cs.add(l.getColonnes()));
            assertEquals(ca, cs);
        }
    }

    /** Colonnes du grossiste : titre, et valeur de la disposition complete. */
    private static final String[] TITRES = { "Etablissement", "N° Facture", "N° ligne", "CIP/EAN13",
            "Libellé du produit", "Qté commandée", "Qté UG", "Qté livrée", "Prix de cession", "Prix public",
            "N° commande", "Tva", "CIP/EAN13" };

    @Test
    @DisplayName("Demande du 23/12 : 3 000 fichiers, colonne UG presente, absente ou deplacee : lue des qu'elle est la")
    void ugLueOuQuElleSoit() throws IOException {
        Random h = new Random(231220261L);
        for (int f = 0; f < 3000; f++) {
            boolean site = h.nextBoolean();
            boolean gratuites = h.nextInt(3) > 0;
            /* la colonne des autres codes reste la derniere ; les autres changent de place une fois sur deux */
            List<Integer> ordre = new ArrayList<>();
            for (int k = 0; k < 12; k++) {
                if ((k != 0 || site) && (k != 6 || gratuites)) {
                    ordre.add(k);
                }
            }
            if (h.nextBoolean()) {
                java.util.Collections.shuffle(ordre, h);
            }
            ordre.add(12);
            String titreUg = new String[] { "Qté UG", "Qte UG", "UG", "Unités gratuites", "Qt\uFFFD UG" }[h.nextInt(5)];
            StringBuilder t = new StringBuilder();
            ordre.forEach(k -> t.append(k == 6 ? titreUg : TITRES[k]).append(';'));
            t.append("\r\n");
            String facture = String.valueOf(100000 + h.nextInt(900000));
            int n = 1 + h.nextInt(8);
            int[][] attendu = new int[n][];
            for (int i = 0; i < n; i++) {
                int livree = 1 + h.nextInt(50);
                int ug = h.nextInt(3) == 0 ? 0 : h.nextInt(livree + 1);
                int pa = 100 + h.nextInt(90000);
                attendu[i] = new int[] { livree, gratuites ? ug : 0, pa, pa + 500 };
                String celluleUg = ug == 0 && h.nextBoolean() ? "" : ug + (h.nextInt(4) == 0 ? ".0" : "");
                String[] v = { "BKE", facture, String.valueOf(i + 1), String.valueOf(1000000 + i), "PRODUIT " + i,
                        String.valueOf(livree + 1), celluleUg, String.valueOf(livree), pa + ".0", (pa + 500) + ".0",
                        "16949", i % 2 == 0 ? "0.0" : "18.0", "340093" + i };
                ordre.forEach(k -> t.append(v[k]).append(';'));
                t.append("\r\n");
            }
            DecoupageBl.Resultat r = DecoupageBl.decouper(new StringReader(t.toString()), "LABOREX",
                    "FACTURE-BKE-" + facture + ".csv");
            assertTrue(r.estValide(), r.getErreurs() + "\n" + t);
            assertEquals("BKE-" + facture, r.getBls().get(0).getNumero());
            List<DecoupageBl.Ligne> lignes = r.getBls().get(0).getLignes();
            assertEquals(n, lignes.size());
            for (int i = 0; i < n; i++) {
                DecoupageBl.Ligne l = lignes.get(i);
                assertEquals(String.valueOf(1000000 + i), l.getCode(), t.toString());
                assertEquals(attendu[i][0], l.getQuantite(), t.toString());
                assertEquals(attendu[i][1], l.getUg(), t.toString());
                assertEquals((long) attendu[i][0] * attendu[i][2], l.getMontantHt(), t.toString());
                assertEquals(attendu[i][3] + ".0", l.getColonnes().get(9), t.toString());
                assertEquals(i % 2 == 0 ? "0.0" : "18.0", l.getColonnes().get(11), t.toString());
                assertEquals("340093" + i, l.getColonnes().get(CodesContradictoires.PREMIERE_COLONNE_LABOREX));
            }
        }
    }

    private static DecoupageBl.Ligne ligne(String entete, String ligne) throws IOException {
        DecoupageBl.Resultat r = DecoupageBl.decouper(new StringReader(entete + "\r\n" + ligne + "\r\n"), "LABOREX",
                "FACTURE-BKE-787599.csv");
        assertTrue(r.estValide(), String.valueOf(r.getErreurs()));
        return r.getBls().get(0).getLignes().get(0);
    }

    @Test
    @DisplayName("Titres ambigus : UG ecrite autrement, EAN avant le CIP, UG commandee et livree")
    void titresAmbigus() throws IOException {
        for (String titre : new String[] { "Qté U G", "Qté U.G", "Qté U.G.", "u.g.", "Bonus" }) {
            assertEquals(3, ligne(AVEC.trim().replace("Qté UG", titre),
                    "BKE;787599;1;3000001;VEGAXEM;5;3;5;1532.0;2315.0;16949;0.0").getUg(), titre);
        }
        assertEquals(3, ligne(SANS.trim().replace("Qté livrée;", "Qté livrée;Qté U G;"),
                "787599;1;3000001;VEGAXEM;5;5;3;1532.0;2315.0;16949;0.0").getUg());
        /* un autre code a la place de l'UG : jamais lu comme une quantite gratuite */
        assertEquals(0, ligne(AVEC.trim().replace("Qté UG", "EAN secondaire"),
                "BKE;787599;1;3000001;VEGAXEM;5;3272383;5;1532.0;2315.0;16949;0.0").getUg());
        DecoupageBl.Ligne l = ligne(
                "N° Facture;N° ligne;EAN secondaire;CIP;Libellé;Qté commandée;Qté livrée;Prix de cession;Prix public;N° commande;Tva",
                "787599;1;3400930000001;3000001;VEGAXEM;5;5;1532.0;2315.0;16949;0.0");
        assertEquals("3000001", l.getCode());
        assertEquals("3400930000001", l.getColonnes().get(CodesContradictoires.PREMIERE_COLONNE_LABOREX));
        assertEquals(2, ligne(
                "N° Facture;N° ligne;CIP;Libellé;Qté commandée;Qté UG commandée;Qté UG livrée;Qté livrée;Prix de cession;Prix public",
                "787599;1;3000001;VEGAXEM;10;5;2;10;1532.0;2315.0").getUg());
    }

    @Test
    @DisplayName("Colonne UG illisible : refus qui cite sa vraie colonne, jamais une quantite fausse")
    void ugIllisible() throws IOException {
        String entete = SANS.replace("Qté livrée;", "Qté livrée;Qté UG;");
        DecoupageBl.Resultat r = DecoupageBl.decouper(
                new StringReader(entete + "787599;1;3000001235934;VEGAXEM;2;2;abc;1532.0;2315.0;16949;0.0\r\n"),
                "LABOREX", "FACTURE-BKE-787599.csv");
        assertFalse(r.estValide());
        assertTrue(r.getErreurs().get(0).getMessage().contains("colonne G"), String.valueOf(r.getErreurs()));
    }

    @Test
    @DisplayName("Etablissement jamais invente : nom perdu ou autre facture, refus explicite")
    void etablissementInconnu() throws IOException {
        String ligne = "787599;1;3000001235934;VEGAXEM;2;2;1532.0;2315.0;16949;0.0;8834934;;;;\r\n";
        for (String nom : new String[] { null, "", "bl.csv", "FACTURE-VRI-719058.csv" }) {
            DecoupageBl.Resultat r = DecoupageBl.decouper(new StringReader(SANS + ligne), "LABOREX", nom);
            assertFalse(r.estValide(), String.valueOf(nom));
            assertTrue(r.getErreurs().get(0).getMessage().contains("nom d'origine"), String.valueOf(r.getErreurs()));
        }
        /* nom trop court ou plus long que la facture : le hasard d'un debut commun ne prouve rien */
        for (String nom : new String[] { "FACTURE-BKE-787.csv", "FACTURE-BKE-7875.csv", "FACTURE-BKE-7875991.csv" }) {
            assertFalse(DecoupageBl.decouper(new StringReader(SANS + ligne), "LABOREX", nom).estValide(), nom);
        }
        /* un seul chiffre perdu par le grossiste : cas reel FACTURE-BKE-73967.csv pour la facture 739673 */
        assertEquals("BKE-787599",
                DecoupageBl.decouper(new StringReader(SANS + ligne), "LABOREX", "FACTURE-BKE-78759.csv").getBls().get(0)
                        .getNumero());
        DecoupageBl.Resultat chemin = DecoupageBl.decouper(new StringReader(SANS + ligne), "LABOREX",
                "C:\\Users\\poste\\facture-bke-787599-verif1.csv");
        assertEquals("BKE-787599", chemin.getBls().get(0).getNumero());
    }

    @Test
    @DisplayName("Refus : la colonne citee est celle du fichier recu")
    void lettreDeLaColonne() throws IOException {
        DecoupageBl.Resultat s = DecoupageBl.decouper(
                new StringReader(SANS + "787599;1;3000001235934;VEGAXEM;2;x;1532.0;2315.0;16949;0.0\r\n"), "LABOREX",
                "FACTURE-BKE-787599.csv");
        assertTrue(s.getErreurs().get(0).getMessage().contains("colonne F"), String.valueOf(s.getErreurs()));
        DecoupageBl.Resultat a = DecoupageBl.decouper(
                new StringReader(AVEC + "BKE;787599;1;3000001235934;VEGAXEM;2;0;x;1532.0;2315.0;16949;0.0\r\n"),
                "LABOREX", "FACTURE-BKE-787599.csv");
        assertTrue(a.getErreurs().get(0).getMessage().contains("colonne H"), String.valueOf(a.getErreurs()));
    }
}
