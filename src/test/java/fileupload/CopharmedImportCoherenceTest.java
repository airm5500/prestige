package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.io.StringReader;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Plan du 15/12, point 6 : BL Copharmed (15 colonnes, separateur ;, une ligne d'en-tete). Jeu FABRIQUE (aucune donnee
 * des vrais BL) : TVA « 0% » et « 18% », unites gratuites, codes alternatifs multiples entre guillemets, prix public
 * decimal, quantite 0, plusieurs numeros dans un fichier ; puis 3 000 fichiers tires au hasard (graine fixe).
 * <p>
 * Regles : numero de BL = colonne B ; toutes les lignes gardees ; somme des BL = total du fichier (lignes, unites, HT)
 * ; TVA du BL = somme par taux de l'arrondi de (base HT du taux x taux / 100) ; UG conservees ; jamais de montant
 * negatif ; « 18% » donne le code TVA de 18 ; un code alternatif trop court ou non numerique n'est jamais essaye.
 */
class CopharmedImportCoherenceTest {

    private static final long GRAINE = 20261215L;
    private static final String ENTETE = "Date;Numero Facture;Numero Ligne;Code Interne;Code Cip;Code CIP Alternatif;"
            + "Description;Laboratoire;Quantite Demandee;Quantitee livree;Unite Gratuite;Prix de Cession Hors Taxe;"
            + "Taux Taxe;Prix public;Prix TTC\n";
    private static final Map<Integer, String> TABLE = Map.of(0, "1", 18, "2", 9, "3");

    private static DecoupageBl.Resultat decouper(String texte) throws IOException {
        return DecoupageBl.decouper(new StringReader(texte), NumeroBlImport.COPHARMED);
    }

    private static String ligne(String bl, int n, String cip, String alt, String designation, int dem, int liv, int ug,
            String pa, String taux, String pv) {
        return String.join(";", "15/12/2026", bl, String.valueOf(n), "999" + n, cip, alt, designation, "LABO ESSAI",
                String.valueOf(dem), String.valueOf(liv), String.valueOf(ug), pa, taux, pv, pv) + "\n";
    }

    @Test
    @DisplayName("Jeu fabrique : 4 lignes, TVA 0 % et 18 %, UG, alternatifs, prix public decimal")
    void jeuFabrique() throws IOException {
        String f = ENTETE + ligne("10-900001-00", 1, "9900001", "", "ESSAI SIROP 100ML", 5, 5, 0, "1000", "0%", "1365")
                + ligne("10-900001-00", 2, "9900002", "\"9900012;9900013;\"", "\"ESSAI CREME; TUBE\"", 3, 2, 1, "2500",
                        "18%", "3500.00")
                + ligne("10-900001-00", 3, "9900003", "\"9900014;9900015999999;\"", "ESSAI GEL", 4, 4, 2, "750.5",
                        "18%", "1020")
                + ligne("10-900001-00", 4, "9900004", "", "ESSAI MANQUANT", 6, 0, 0, "1200", "0%", "1600");
        DecoupageBl.Resultat r = decouper(f);
        assertTrue(r.estValide(), String.valueOf(r.getErreurs()));
        assertEquals(1, r.getBls().size());
        DecoupageBl.Bl bl = r.bl("10-900001-00");
        assertEquals(4, bl.getNbLignes());
        assertEquals(5 + 2 + 1 + 4 + 2 + 0, bl.getUnites(), "payees + gratuites");
        List<DecoupageBl.Ligne> l = bl.getLignes();
        assertEquals("ESSAI CREME; TUBE", l.get(1).getDesignation(), "point-virgule entre guillemets");
        assertEquals(1, l.get(1).getUg());
        assertEquals(3500, l.get(1).getPrixVente(), "prix public decimal lu");
        assertEquals(750, l.get(2).getPrixAchat(), "prix d'achat tronque comme l'import d'une commande");
        assertEquals("18", l.get(1).getTaux());
        assertEquals("0", l.get(0).getTaux());
        assertEquals("2", TvaImport.codeTvaId(l.get(1).getTaux(), TABLE), "18 % : code TVA de 18");
        assertEquals("1", TvaImport.codeTvaId(l.get(0).getTaux(), TABLE), "0 % : code TVA de 0");
        long ht = 5L * 1000 + 2L * 2500 + 4L * 750 + 0;
        assertEquals(ht, bl.getMontantHt());
        assertEquals(ht, bl.getMontants().getHt());
        long tva = BigDecimal.valueOf(2L * 2500 + 4L * 750).multiply(BigDecimal.valueOf(18))
                .divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP).longValue();
        assertEquals(Long.valueOf(tva), bl.getMontants().getTva());
        assertEquals(List.of("9900012", "9900013"), CodesAlternatifs.lire(l.get(1).getColonnes().get(5), "9900002"));
        assertEquals(List.of("9900014", "9900015999999"),
                CodesAlternatifs.lire(l.get(2).getColonnes().get(5), "9900003"));
    }

    @Test
    @DisplayName("Numero de BL : colonne B, rangee comme une reference de BL")
    void numero() {
        List<String> c = new ArrayList<>(List.of("15/12/2026", " 10-900001-00 ", "1"));
        assertEquals("10-900001-00", NumeroBlImport.lire(NumeroBlImport.COPHARMED, c));
        c.set(1, "");
        assertNull(NumeroBlImport.lire(NumeroBlImport.COPHARMED, c));
        c.set(1, "123456789012345678901");
        assertNull(NumeroBlImport.lire(NumeroBlImport.COPHARMED, c), "plus de 20 caracteres");
        assertTrue(NumeroBlImport.modeleAvecNumero("COPHARMED"));
        assertFalse(NumeroBlImport.modeleAvecNumero("TEDIS"));
    }

    @Test
    @DisplayName("TVA : le signe pour cent n'est retire que pour Copharmed")
    void pourcent() {
        assertEquals("18", TvaImport.sansPourcent(" 18% "));
        assertEquals("0", TvaImport.sansPourcent("0%"));
        assertEquals("9.5", TvaImport.sansPourcent("9.5 %"));
        assertEquals("18", TvaImport.sansPourcent("18"));
        assertNull(TvaImport.sansPourcent(null));
        assertNull(TvaImport.codeTvaId("18%", TABLE), "autres modeles : « 18% » reste inconnu");
        assertNull(TvaImport.codeTvaId(TvaImport.sansPourcent("abc%"), TABLE));
    }

    @Test
    @DisplayName("Codes alternatifs : chiffres seuls, 7 au moins, sans doublon ni code principal")
    void alternatifs() {
        assertEquals(List.of(), CodesAlternatifs.lire("", "9900001"));
        assertEquals(List.of(), CodesAlternatifs.lire(null, "9900001"));
        assertEquals(List.of(), CodesAlternatifs.lire(";;", "9900001"));
        assertEquals(List.of("9900002"), CodesAlternatifs.lire("9900002;", "9900001"));
        assertEquals(List.of("9900002"), CodesAlternatifs.lire("9900001;9900002;9900002;9;", "9900001"),
                "principal, doublon et code d'un chiffre ecartes");
        assertEquals(List.of("3400930000001"), CodesAlternatifs.lire(" 3400930000001 ;AB12345;12-3456;", "9900001"));
    }

    @Test
    @DisplayName("Lignes refusees : colonne manquante, quantite, UG ou prix illisibles ; numero absent")
    void refus() throws IOException {
        String[] mauvaises = { ligne("10-1", 1, "9900001", "", "X", 1, -1, 0, "10", "0%", "20"),
                ligne("10-1", 1, "9900001", "", "X", 1, 1, -2, "10", "0%", "20"),
                ligne("10-1", 1, "9900001", "", "X", 1, 1, 0, "abc", "0%", "20"),
                ligne("10-1", 1, "9900001", "", "X", 1, 1, 0, "10", "0%", "1,5x"),
                ligne("10-1", 1, "", "", "X", 1, 1, 0, "10", "0%", "20"),
                ligne("", 1, "9900001", "", "X", 1, 1, 0, "10", "0%", "20"),
                "15/12/2026;10-1;1;9;9900001;;X;L;1;1;0;10\n" };
        for (String m : mauvaises) {
            DecoupageBl.Resultat r = decouper(ENTETE + m);
            assertFalse(r.estValide(), m);
            assertTrue(r.getBls().isEmpty());
            assertEquals(2, r.getErreurs().get(0).getNumeroLigne(), "numero de ligne du fichier (en-tete = 1)");
        }
    }

    @Test
    @DisplayName("3 000 fichiers tires au hasard : totaux conserves, TVA par taux, numero unique retrouve")
    void tirages() throws IOException {
        Random r = new Random(GRAINE);
        String[] taux = { "0%", "18%", "9%", "0 %", "18" };
        for (int t = 0; t < 3000; t++) {
            int nbBl = r.nextInt(4) == 0 ? 1 + r.nextInt(3) : 1;
            int nbLignes = 1 + r.nextInt(25);
            StringBuilder f = new StringBuilder(ENTETE);
            Map<String, long[]> attendu = new LinkedHashMap<>(); // lignes, unites, ht, base 9, base 18
            List<String> numeros = new ArrayList<>();
            for (int b = 0; b < nbBl; b++) {
                numeros.add(String.format(Locale.ROOT, "%d0-%06d-00", 1 + r.nextInt(2), r.nextInt(1000000)));
            }
            for (int i = 1; i <= nbLignes; i++) {
                String bl = numeros.get(r.nextInt(nbBl));
                int liv = r.nextInt(5) == 0 ? 0 : 1 + r.nextInt(40);
                int ug = r.nextInt(4) == 0 ? r.nextInt(6) : 0;
                int pa = r.nextInt(30000);
                String paTexte = r.nextBoolean() ? String.valueOf(pa) : pa + "." + r.nextInt(10);
                int pv = pa + r.nextInt(9000);
                String pvTexte = r.nextBoolean() ? String.valueOf(pv) : pv + ".00";
                String tx = taux[r.nextInt(taux.length)];
                String alt = r.nextBoolean() ? "" : "\"" + (9000000 + r.nextInt(999999)) + ";"
                        + (r.nextBoolean() ? (3400930000000L + r.nextInt(99999)) + ";" : "") + "\"";
                f.append(ligne(bl, i, String.valueOf(9000000 + r.nextInt(999999)), alt, "ESSAI " + i,
                        liv + r.nextInt(3), liv, ug, paTexte, tx, pvTexte));
                long[] a = attendu.computeIfAbsent(bl, k -> new long[5]);
                a[0]++;
                a[1] += liv + ug;
                a[2] += (long) liv * pa;
                int v = TvaImport.valeur(TvaImport.sansPourcent(tx));
                if (v == 9) {
                    a[3] += (long) liv * pa;
                } else if (v == 18) {
                    a[4] += (long) liv * pa;
                }
            }
            DecoupageBl.Resultat res = decouper(f.toString());
            assertTrue(res.estValide(), "tirage " + t + " " + res.getErreurs());
            assertEquals(nbLignes, res.getNbLignes());
            assertEquals(attendu.size(), res.getBls().size(), "jamais deux BL de meme numero");
            assertEquals(new ArrayList<>(attendu.keySet()),
                    res.getBls().stream().map(DecoupageBl.Bl::getNumero).collect(java.util.stream.Collectors.toList()),
                    "ordre de premiere ligne");
            for (DecoupageBl.Bl bl : res.getBls()) {
                long[] a = attendu.get(bl.getNumero());
                assertEquals(a[0], bl.getNbLignes());
                assertEquals(a[1], bl.getUnites());
                assertEquals(a[2], bl.getMontantHt());
                assertTrue(bl.getMontantHt() >= 0);
                long tva = arrondi(a[3], 9) + arrondi(a[4], 18);
                assertEquals(Long.valueOf(tva), bl.getMontants().getTva(), "tirage " + t);
            }
            /* import d'une commande (un fichier) : numero retenu seulement s'il est unique */
            NumeroBlImport.NumerosDuFichier n = new NumeroBlImport.NumerosDuFichier();
            try (CSVParser p = new CSVParser(new StringReader(f.toString()), CSVFormat.EXCEL.withDelimiter(';'))) {
                int rang = 0;
                for (CSVRecord rec : p) {
                    if (rang++ > 0) {
                        List<String> c = new ArrayList<>();
                        rec.forEach(c::add);
                        n.ajouter(NumeroBlImport.COPHARMED, c);
                    }
                }
            }
            if (attendu.size() == 1) {
                String seul = attendu.keySet().iterator().next();
                assertEquals(seul, n.unique());
                assertEquals(attendu.get(seul)[2], n.montants().getHt());
            } else {
                assertNull(n.unique());
                assertNull(n.montants());
            }
        }
    }

    private static long arrondi(long base, int taux) {
        return BigDecimal.valueOf(base).multiply(BigDecimal.valueOf(taux))
                .divide(BigDecimal.valueOf(100), 0, RoundingMode.HALF_UP).longValue();
    }
}
