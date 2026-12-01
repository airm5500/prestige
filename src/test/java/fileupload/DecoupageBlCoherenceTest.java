package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.StringReader;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Demande du 01/12 (lot B) : decoupage d'un fichier DPCI ou UBIPHARM en une commande par numero de BL. Exemple du
 * document (lignes de l'export DPCI du 01/12), puis 3 000 fichiers tires au hasard (graine fixe) : 1 a 12 BL, lignes
 * d'un meme BL non contigues, produit repete (paye + gratuit, deux lignes payees), meme produit dans plusieurs BL,
 * codes a 7 et 13 chiffres, taux 0, 9 et 18, designation accentuee ou contenant un point-virgule, quantite 0.
 * <p>
 * Regles : toutes les lignes sont conservees ; somme des BL = total du fichier (lignes, unites, HT) ; jamais deux BL de
 * meme numero ; BL dans l'ordre de leur premiere ligne ; unites gratuites conservees ; jamais de montant negatif ; le
 * montant d'un BL est celui de la commande creee ligne a ligne ({@link CumulLigneImport}) ; une ligne sans numero, une
 * colonne manquante, une quantite non numerique ou negative : refus avec le numero de la ligne, aucun BL.
 */
class DecoupageBlCoherenceTest {

    private static final long GRAINE = 20261201L;

    private static DecoupageBl.Resultat decouper(String texte, String modele) throws IOException {
        return DecoupageBl.decouper(new StringReader(texte), modele);
    }

    @Test
    @DisplayName("Exemple du document : 4 lignes DPCI, 3 BL, une ligne d'UG")
    void exempleDocument() throws IOException {
        String f = "1;CERELAC HONEY MILK 200G;2486427;1150.0;1370.0;9.0;10;0;R40242041;\n"
                + "369;HEMOFER SUSP BUV FL 200ML;8418288;1323.0;1995.0;0.0;6;0;R40241981;\n"
                + "370;HEMOFER SUSP BUV FL 200ML;8418288;0.0;0.0;0.0;1;0;R40241981;\n"
                + "463;PEN SAC PAP MINI 13X6X22 P2000;8418578;13749.0;18030.0;18.0;3;0;R40241980;\n";
        DecoupageBl.Resultat r = decouper(f, "DPCI");
        assertTrue(r.estValide(), String.valueOf(r.getErreurs()));
        assertEquals(3, r.getBls().size());
        assertEquals(List.of("R40242041", "R40241981", "R40241980"),
                List.of(r.getBls().get(0).getNumero(), r.getBls().get(1).getNumero(), r.getBls().get(2).getNumero()));
        DecoupageBl.Bl hemofer = r.bl("R40241981");
        assertEquals(2, hemofer.getNbLignes());
        assertEquals(7, hemofer.getUnites(), "6 payees + 1 gratuite");
        assertEquals(6L * 1323, hemofer.getMontantHt());
        assertEquals(1, hemofer.getLignes().get(1).getUg());
        assertEquals(0, hemofer.getLignes().get(1).getQuantite());
        assertEquals(11500, r.bl("R40242041").getMontantHt());
        assertEquals(3L * 13749, r.bl("R40241980").getMontantHt());
    }

    @Test
    @DisplayName("Un seul BL, BL d'une ligne, modele UBIPHARM avec en-tete")
    void ubipharm() throws IOException {
        String f = "Etab;Facture;Ligne;CIP;Libelle;QteCde;UG;QteLiv;Cession;Public;Ref;TVA\n"
                + "BKE;754695;1;3400000000001;DOLIPRANE 1000;5;1;5;1000;1500;C1;18\n"
                + "BKE;754695;2;1234567;AMOXICILLINE;2;0;2;2000;2600;C1;0\n";
        DecoupageBl.Resultat r = decouper(f, "LABOREX");
        assertTrue(r.estValide(), String.valueOf(r.getErreurs()));
        assertEquals(1, r.getBls().size());
        DecoupageBl.Bl bl = r.getBls().get(0);
        assertEquals("BKE-754695", bl.getNumero());
        assertEquals(2, bl.getNbLignes());
        assertEquals(8, bl.getUnites(), "5 + 1 UG + 2");
        assertEquals(5L * 1000 + 2L * 2000, bl.getMontantHt());
        assertEquals(2, r.getNbLignes(), "en-tete exclu");
    }

    @Test
    @DisplayName("Refus : ligne sans numero, colonne manquante, quantite non numerique, modele sans numero, fichier vide")
    void refus() throws IOException {
        DecoupageBl.Resultat sansNumero = decouper(
                "1;A;2486427;1.0;2.0;0.0;1;0;R1;\n2;B;2486428;1.0;2.0;0.0;1;0;;\n3;C;2486429;1.0;2.0;0.0;1;0;R1;\n",
                "DPCI");
        assertFalse(sansNumero.estValide());
        assertTrue(sansNumero.getBls().isEmpty(), "rien n'est cree");
        assertEquals(2, sansNumero.getErreurs().get(0).getNumeroLigne());
        DecoupageBl.Resultat colonne = decouper("1;A;2486427;1.0;2.0;0.0;1;0;R1;\n2;B;2486428;1.0\n", "DPCI");
        assertEquals(2, colonne.getErreurs().get(0).getNumeroLigne());
        assertTrue(colonne.getErreurs().get(0).getMessage().contains("colonne manquante"));
        DecoupageBl.Resultat qte = decouper("1;A;2486427;1.0;2.0;0.0;dix;0;R1;\n", "DPCI");
        assertTrue(qte.getErreurs().get(0).getMessage().contains("quantité"));
        DecoupageBl.Resultat neg = decouper("1;A;2486427;1.0;2.0;0.0;-3;0;R1;\n", "DPCI");
        assertFalse(neg.estValide());
        assertFalse(decouper("1;A;2486427;1.0;2.0;0.0;1;0;R1;\n", "COPHARMED").estValide());
        assertFalse(decouper("\n\n", "DPCI").estValide());
        assertFalse(decouper("Etab;Facture\n", "LABOREX").estValide(), "en-tete seul");
        DecoupageBl.Resultat ubi = decouper("titre\nBKE;;1;3400000000001;X;1;0;1;10;20;R;0\n", "LABOREX");
        assertEquals(2, ubi.getErreurs().get(0).getNumeroLigne());
        // plus de 50 erreurs : toutes comptees, les 50 premieres detaillees
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 80; i++) {
            b.append(i).append(";A;2486427;1.0;2.0;0.0;x;0;R1;\n");
        }
        DecoupageBl.Resultat beaucoup = decouper(b.toString(), "DPCI");
        assertEquals(80, beaucoup.getNbErreurs());
        assertEquals(DecoupageBl.ERREURS_MAX, beaucoup.getErreurs().size());
    }

    /** Ligne tiree : produit, quantite, prix d'achat, prix public, taux, UG (UBIPHARM), numero. */
    private static final class L {
        String code;
        String designation;
        int qte;
        int pa;
        int pv;
        double tva;
        int ug;
        String etab;
        String facture;
        String numero;
    }

    private static String champ(String s) {
        return s.contains(";") || s.contains("\"") ? "\"" + s.replace("\"", "\"\"") + "\"" : s;
    }

    @Test
    @DisplayName("3 000 fichiers tires au hasard (graine fixe), DPCI et UBIPHARM")
    void hasard() throws IOException {
        Random r = new Random(GRAINE);
        String[] codes = new String[40];
        for (int i = 0; i < codes.length; i++) {
            codes[i] = i % 3 == 0 ? String.valueOf(3400000000000L + r.nextInt(999_999))
                    : String.valueOf(1_000_000 + r.nextInt(8_999_999));
        }
        String[] designations = { "DOLIPRANE 1000", "SIROP µ 125ML", "GEL; ORAL", "CRÈME \"BÉBÉ\"", "PEN SAC P2000" };
        double[] taux = { 0.0, 9.0, 18.0 };
        int refus = 0;
        int valides = 0;
        int ugVues = 0;
        int repetes = 0;
        for (int essai = 0; essai < 3000; essai++) {
            boolean dpci = r.nextBoolean();
            int nbBl = 1 + r.nextInt(12);
            List<String[]> bls = new ArrayList<>();
            Set<String> pris = new HashSet<>();
            while (bls.size() < nbBl) {
                String etab = new String[] { "BKE", "YOP", "abj" }[r.nextInt(3)];
                String fact = String.valueOf(100000 + r.nextInt(900000));
                String num = dpci ? "R4024" + (1000 + r.nextInt(9000)) : etab.toUpperCase(Locale.ROOT) + "-" + fact;
                if (pris.add(num)) {
                    bls.add(new String[] { etab, fact, num });
                }
            }
            int nbLignes = 1 + r.nextInt(r.nextInt(10) == 0 ? 400 : 60);
            List<L> lignes = new ArrayList<>();
            for (int i = 0; i < nbLignes; i++) {
                L l = new L();
                String[] bl = bls.get(r.nextInt(bls.size())); // non contigu
                l.etab = bl[0];
                l.facture = bl[1];
                l.numero = bl[2];
                l.code = codes[r.nextInt(codes.length)];
                l.designation = designations[r.nextInt(designations.length)];
                l.qte = r.nextInt(8) == 0 ? 0 : 1 + r.nextInt(r.nextInt(5) == 0 ? 400 : 30);
                boolean gratuite = dpci && r.nextInt(8) == 0;
                l.pa = gratuite ? 0 : r.nextInt(30) == 0 ? 0 : 50 + r.nextInt(40000);
                l.pv = gratuite ? 0 : l.pa + r.nextInt(20000);
                l.tva = taux[r.nextInt(3)];
                l.ug = dpci ? 0 : r.nextInt(4) == 0 ? r.nextInt(6) : 0;
                lignes.add(l);
            }
            StringBuilder f = new StringBuilder();
            if (!dpci) {
                f.append("Etab;Facture;Ligne;CIP;Libelle;QteCde;UG;QteLiv;Cession;Public;Ref;TVA\n");
            }
            int premiereLigneFichier = dpci ? 1 : 2;
            // defaut injecte dans un fichier sur cinq
            int defaut = r.nextInt(5) == 0 ? r.nextInt(lignes.size()) : -1;
            int typeDefaut = r.nextInt(4);
            for (int i = 0; i < lignes.size(); i++) {
                L l = lignes.get(i);
                String qte = String.valueOf(l.qte);
                String num = dpci ? l.numero : null;
                String etab = l.etab;
                if (i == defaut && typeDefaut == 1) {
                    qte = r.nextBoolean() ? "x" + qte : "-" + (1 + l.qte);
                }
                if (i == defaut && typeDefaut == 0) {
                    num = "  ";
                    etab = "";
                }
                if (dpci) {
                    f.append(i + 1).append(';').append(champ(l.designation)).append(';').append(l.code).append(';')
                            .append(l.pa).append(".0;").append(l.pv).append(".0;").append(l.tva).append(';').append(qte)
                            .append(";0;").append(num).append(';');
                } else {
                    f.append(etab).append(';').append(l.facture).append(';').append(i + 1).append(';').append(l.code)
                            .append(';').append(champ(l.designation)).append(';').append(l.qte).append(';').append(l.ug)
                            .append(';').append(qte).append(';').append(l.pa).append(';').append(l.pv).append(";R;")
                            .append(l.tva);
                }
                if (i == defaut && typeDefaut == 2) {
                    f.setLength(f.lastIndexOf(";", f.lastIndexOf(";", f.lastIndexOf(";") - 1) - 1)); // colonnes coupees
                }
                f.append(i == defaut && typeDefaut == 3 ? "\n\n" : "\n"); // ligne vide : toleree
            }
            String modele = dpci ? "DPCI" : "LABOREX";
            DecoupageBl.Resultat res = decouper(f.toString(), modele);
            if (defaut >= 0 && typeDefaut != 3) {
                refus++;
                assertFalse(res.estValide(), "defaut " + typeDefaut + " ligne " + defaut);
                assertTrue(res.getBls().isEmpty(), "aucun BL quand le fichier est refuse");
                assertEquals(defaut + premiereLigneFichier, res.getErreurs().get(0).getNumeroLigne(),
                        "numero de la ligne en defaut : " + res.getErreurs());
                continue;
            }
            valides++;
            assertTrue(res.estValide(), String.valueOf(res.getErreurs()));
            // attendu, par numero, dans l'ordre de premiere apparition
            Map<String, List<L>> attendu = new LinkedHashMap<>();
            for (L l : lignes) {
                attendu.computeIfAbsent(l.numero, k -> new ArrayList<>()).add(l);
            }
            assertEquals(new ArrayList<>(attendu.keySet()),
                    res.getBls().stream().map(DecoupageBl.Bl::getNumero).collect(java.util.stream.Collectors.toList()),
                    "un BL par numero, dans l'ordre du fichier");
            assertEquals(lignes.size(), res.getNbLignes());
            long totalLignes = 0;
            long totalUnites = 0;
            long totalHt = 0;
            Set<String> numeros = new HashSet<>();
            for (DecoupageBl.Bl bl : res.getBls()) {
                assertTrue(numeros.add(bl.getNumero()), "jamais deux BL de meme numero");
                List<L> att = attendu.get(bl.getNumero());
                assertNotNull(att);
                assertEquals(att.size(), bl.getNbLignes());
                long unites = 0;
                long ht = 0;
                long ug = 0;
                Map<String, CumulLigneImport> parProduit = new HashMap<>();
                for (int i = 0; i < att.size(); i++) {
                    L a = att.get(i);
                    DecoupageBl.Ligne lu = bl.getLignes().get(i);
                    boolean gratuite = dpci && a.pa == 0 && a.pv == 0;
                    int q = gratuite ? 0 : a.qte;
                    int g = gratuite ? a.qte : a.ug;
                    assertEquals(a.code, lu.getCode());
                    assertEquals(a.designation, lu.getDesignation());
                    assertEquals(q, lu.getQuantite());
                    assertEquals(g, lu.getUg());
                    assertEquals(a.pa, lu.getPrixAchat());
                    assertEquals(a.pv, lu.getPrixVente());
                    assertEquals(NumeroBlImport.lire(modele, lu.getColonnes()), bl.getNumero(),
                            "chaque ligne porte le numero de son BL");
                    assertTrue(lu.getMontantHt() >= 0, "jamais de montant negatif");
                    unites += q + g;
                    ht += (long) q * a.pa;
                    ug += g;
                    if (gratuite) {
                        ugVues++;
                    }
                    // commande creee ligne a ligne, un detail par produit (createOrderDetailViaCsv)
                    CumulLigneImport c = parProduit.get(a.code);
                    if (c != null) {
                        repetes++;
                    }
                    parProduit.put(a.code, c == null ? CumulLigneImport.premiere(q, g, a.pa, a.pv, 999, 1999)
                            : c.ajouter(q, g, a.pa, a.pv));
                }
                assertEquals(unites, bl.getUnites());
                assertEquals(ht, bl.getMontantHt(), "HT = somme des quantites payees x prix d'achat");
                assertTrue(bl.getMontantHt() >= 0);
                long montantCommande = 0;
                long quantitesCommande = 0;
                for (CumulLigneImport c : parProduit.values()) {
                    montantCommande += c.getMontant();
                    quantitesCommande += c.getQuantite() + c.getUg();
                }
                assertEquals(bl.getMontantHt(), montantCommande, "montant du BL = montant de la commande creee");
                assertEquals(bl.getUnites(), quantitesCommande, "unites du BL = quantites + UG de la commande");
                assertEquals(ug, bl.getLignes().stream().mapToLong(DecoupageBl.Ligne::getUg).sum(), "UG conservees");
                totalLignes += bl.getNbLignes();
                totalUnites += bl.getUnites();
                totalHt += bl.getMontantHt();
            }
            long fichierUnites = 0;
            long fichierHt = 0;
            for (L l : lignes) {
                boolean gratuite = dpci && l.pa == 0 && l.pv == 0;
                fichierUnites += l.qte + l.ug;
                fichierHt += gratuite ? 0 : (long) l.qte * l.pa;
            }
            assertEquals(lignes.size(), totalLignes, "toutes les lignes sont conservees");
            assertEquals(fichierUnites, totalUnites, "somme des BL = unites du fichier");
            assertEquals(fichierHt, totalHt, "somme des BL = HT du fichier");
        }
        assertTrue(refus > 300 && valides > 2000 && ugVues > 1000 && repetes > 1000,
                refus + " refus, " + valides + " valides, " + ugVues + " UG, " + repetes + " repetes");
    }
}
