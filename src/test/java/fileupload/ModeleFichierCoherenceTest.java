package fileupload;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.StringReader;
import java.math.BigDecimal;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.stream.Collectors;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Configuration des fichiers grossiste (demande du 23/12). Reference : la lecture des modeles fixes. 3 000 fichiers
 * tires au hasard (graine fixe), colonnes melangees, separateur, decimale, titres et jeu de caracteres varies : la
 * lecture reglee rend les memes BL, lignes, quantites, UG et montants que le modele UBIPHARM sur les memes donnees. Une
 * valeur fausse refuse tout le fichier ; une colonne disparue n'est jamais remplacee par sa voisine.
 */
class ModeleFichierCoherenceTest {

    private static final long GRAINE = 20261224L;
    private static final String[] TITRES = { "Etablissement", "N° Facture", "N° ligne", "CIP/EAN13",
            "Libellé du produit", "Qté commandée", "Qte UG", "Qté livrée", "Prix de cession", "Prix public",
            "N° commande", "Tva" };
    private static final String[] RUBRIQUES = { "PREFIXE_BL", "NUMERO_BL", "NUMERO_LIGNE", "CODE", "DESIGNATION",
            "QUANTITE_COMMANDEE", "UG", "QUANTITE", "PRIX_ACHAT", "PRIX_PUBLIC", "COMMANDE", "TVA" };

    private static String quoter(String v, String sep) {
        return v.contains(sep) || v.contains("\"") ? '"' + v.replace("\"", "\"\"") + '"' : v;
    }

    private static List<String[]> donnees(Random r) {
        List<String[]> l = new ArrayList<>();
        int n = 1 + r.nextInt(25);
        int bls = 1 + r.nextInt(4);
        for (int i = 0; i < n; i++) {
            int pa = r.nextInt(12) == 0 ? 0 : 50 + r.nextInt(90000);
            l.add(new String[] { "BKE", "9" + (1000 + r.nextInt(bls)), "" + (i + 1),
                    "" + (1000000 + r.nextInt(8999999)), r.nextInt(5) == 0 ? "CRÈME ; 50 ML, « A »" : "PRODUIT " + i,
                    "" + r.nextInt(40), r.nextInt(3) == 0 ? "" + r.nextInt(6) : "0", "" + r.nextInt(40), pa + ".0",
                    pa == 0 ? "0.0" : pa * 13 / 10 + ".0", "169", r.nextBoolean() ? "18.0" : "0.0" });
        }
        return l;
    }

    private static String resume(DecoupageBl.Resultat r) {
        assertTrue(r.estValide(), String.valueOf(r.getErreurs()));
        return r.getBls().stream()
                .map(b -> b.getNumero() + "=" + b.getNbLignes() + "/" + b.getUnites() + "/" + b.getMontantHt() + ":"
                        + b.getLignes().stream()
                                .map(l -> String.join("|", l.getCode(), l.getDesignation(), "" + l.getQuantite(),
                                        "" + l.getUg(), "" + l.getPrixAchat(), "" + l.getPrixVente(),
                                        "" + TvaImport.valeur(l.getTaux())))
                                .collect(Collectors.joining(",")))
                .collect(Collectors.joining("\n"));
    }

    private static JSONObject reglage(List<Integer> ordre, String sep, boolean entete, int ligne, char decimale) {
        JSONObject c = new JSONObject();
        for (int k = 0; k < ordre.size(); k++) {
            c.put(RUBRIQUES[ordre.get(k)], new JSONArray()
                    .put(new JSONObject().put("titre", TITRES[ordre.get(k)]).put("occurrence", 1).put("rang", k + 1)));
        }
        return new JSONObject().put("separateur", "\t".equals(sep) ? "TAB" : sep).put("entete", entete)
                .put("ligneTitres", ligne).put("lignesIgnorees", 0).put("decimale", "" + decimale).put("colonnes", c);
    }

    private static String fichier(List<String[]> d, List<Integer> ordre, String sep, boolean entete, int ligne,
            char decimale) {
        StringBuilder s = new StringBuilder();
        for (int i = 1; entete && i < ligne; i++) {
            s.append("GROSSISTE ESSAI").append(sep).append("\r\n");
        }
        if (entete) {
            s.append(ordre.stream().map(k -> TITRES[k]).collect(Collectors.joining(sep))).append("\r\n");
        }
        for (String[] l : d) {
            s.append(ordre.stream().map(k -> quoter(k == 8 || k == 9 ? l[k].replace('.', decimale) : l[k], sep))
                    .collect(Collectors.joining(sep))).append("\r\n");
        }
        return s.toString();
    }

    @Test
    @DisplayName("3 000 fichiers : colonnes melangees, lecture reglee = modele UBIPHARM")
    void memeLectureQueLeModeleFixe() throws IOException {
        Random r = new Random(GRAINE);
        for (int t = 0; t < 3000; t++) {
            List<String[]> d = donnees(r);
            StringBuilder ref = new StringBuilder(String.join(";", TITRES)).append(";CIP/EAN13\r\n");
            d.forEach(l -> ref.append(List.of(l).stream().map(v -> quoter(v, ";")).collect(Collectors.joining(";")))
                    .append(";\r\n"));
            String attendu = resume(DecoupageBl.decouper(new StringReader(ref.toString()), "LABOREX", "x.csv"));
            List<Integer> ordre = new ArrayList<>();
            for (int k = 0; k < TITRES.length; k++) {
                ordre.add(k);
            }
            Collections.shuffle(ordre, r);
            String sep = new String[] { ";", ",", "\t", "|" }[r.nextInt(4)];
            boolean entete = r.nextInt(4) > 0;
            int ligne = 1 + r.nextInt(3);
            char dec = r.nextBoolean() ? ',' : '.';
            Charset jeu = r.nextBoolean() ? StandardCharsets.UTF_8 : Charset.forName("windows-1252");
            byte[] contenu = fichier(d, ordre, sep, entete, ligne, dec).getBytes(jeu);
            ModeleFichier m = ModeleFichier.de(reglage(ordre, sep, entete, ligne, dec).toString());
            assertEquals(attendu, resume(m.decouper(contenu)), "fichier " + t);
            if (entete) {
                JSONObject p = PropositionModele.proposer(contenu, null, null, 0).getJSONObject("reglage");
                assertEquals(attendu, resume(ModeleFichier.de(p.toString()).decouper(contenu)), "proposition " + t);
            }
        }
    }

    @Test
    @DisplayName("Fichier Excel : memes lignes que le CSV")
    void excel() throws IOException {
        List<Integer> ordre = List.of(3, 7, 6, 8, 9, 0, 1, 4, 11);
        List<String[]> d = donnees(new Random(7));
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        try (XSSFWorkbook w = new XSSFWorkbook()) {
            Sheet f = w.createSheet();
            Row e = f.createRow(0);
            for (int k = 0; k < ordre.size(); k++) {
                e.createCell(k).setCellValue(TITRES[ordre.get(k)]);
            }
            for (int i = 0; i < d.size(); i++) {
                Row l = f.createRow(i + 1);
                for (int k = 0; k < ordre.size(); k++) {
                    int c = ordre.get(k);
                    if (c == 0 || c == 4) {
                        l.createCell(k).setCellValue(d.get(i)[c]);
                    } else {
                        l.createCell(k).setCellValue(Double.parseDouble(d.get(i)[c]));
                    }
                }
            }
            w.write(o);
        }
        for (char dec : new char[] { '.', ',' }) {
            ModeleFichier m = ModeleFichier.de(reglage(ordre, ";", true, 1, dec).toString());
            assertEquals(resume(m.decouper(fichier(d, ordre, ";", true, 1, dec).getBytes(StandardCharsets.UTF_8))),
                    resume(m.decouper(o.toByteArray())));
        }
    }

    @Test
    @DisplayName("Colonne disparue : UG a 0, quantite ou prix refuses, jamais la colonne voisine")
    void colonneDisparue() {
        List<Integer> tout = List.of(0, 1, 3, 4, 6, 7, 8, 9);
        ModeleFichier m = ModeleFichier.de(reglage(tout, ";", true, 1, '.').toString());
        List<String[]> d = donnees(new Random(3));
        ModeleFichier.Lecture l = m
                .lire(fichier(d, List.of(1, 0, 3, 7, 4, 8, 9), ";", true, 1, '.').getBytes(StandardCharsets.UTF_8));
        assertEquals(0, l.getNbErreurs(), l.refus());
        assertEquals(1, l.getAbsentes().size());
        for (int i = 0; i < d.size(); i++) {
            assertEquals(0, l.getLignes().get(i).getUg());
            assertEquals(Integer.parseInt(d.get(i)[7]), l.getLignes().get(i).getQuantite());
        }
        for (int retiree : new int[] { 0, 1, 3, 7, 8, 9 }) {
            List<Integer> reste = tout.stream().filter(k -> k != retiree).collect(Collectors.toList());
            ModeleFichier.Lecture x = m.lire(fichier(d, reste, ";", true, 1, '.').getBytes(StandardCharsets.UTF_8));
            assertTrue(x.getNbErreurs() > 0 && x.getLignes().isEmpty(), "colonne " + TITRES[retiree]);
        }
    }

    @Test
    @DisplayName("Valeur fausse : fichier refuse en entier, avec le numero de la ligne")
    void valeurFausse() {
        List<Integer> tout = List.of(0, 1, 3, 6, 7, 8, 9);
        ModeleFichier m = ModeleFichier.de(reglage(tout, ";", true, 1, '.').toString());
        Object[][] cas = { { 7, "2,5" }, { 7, "-1" }, { 7, "" }, { 7, "abc" }, { 6, "x" }, { 8, "" }, { 8, "-5" },
                { 9, "12a" }, { 3, "" }, { 1, "" }, { 0, "" }, { 1, "123456789012345678901" } };
        for (Object[] c : cas) {
            List<String[]> d = new ArrayList<>(donnees(new Random(11)).subList(0, 3));
            d.get(1)[(Integer) c[0]] = (String) c[1];
            byte[] f = fichier(d, tout, ";", true, 1, '.').getBytes(StandardCharsets.UTF_8);
            ModeleFichier.Lecture l = m.lire(f);
            assertEquals(1, l.getNbErreurs(), TITRES[(Integer) c[0]] + " " + c[1]);
            assertEquals(3, l.getErreurs().get(0).getNumeroLigne());
            assertFalse(m.decouper(f).estValide());
        }
    }

    @Test
    @DisplayName("Nombres : milliers et decimales des deux ecritures")
    void nombres() {
        Object[][] cas = { { "1 250,50", ',', "1250.50" }, { "1.250", ',', "1250" }, { "1.250,5", ',', "1250.5" },
                { "1,250", '.', "1250" }, { "1,250.5", '.', "1250.5" }, { "1250.0", ',', "1250.0" },
                { "1\u00A0250", '.', "1250" }, { "0", '.', "0" }, { "1250,5", '.', "1250.5" } };
        for (Object[] c : cas) {
            BigDecimal n = ModeleFichier.nombre((String) c[0], (Character) c[1]);
            assertEquals(0, new BigDecimal((String) c[2]).compareTo(n), c[0] + " -> " + n);
        }
        for (String faux : new String[] { "", "12 F", "1.2.3", "9999999999999", "1e5" }) {
            assertNull(ModeleFichier.nombre(faux, '.'), faux);
        }
    }

    private static JSONArray rang(int n) {
        return new JSONArray().put(new JSONObject().put("rang", n));
    }

    @Test
    @DisplayName("Lots, dates, UG a prix nuls, lignes sans code")
    void lotsEtOptions() {
        JSONObject c = new JSONObject().put("CODE", rang(1)).put("QUANTITE", rang(2)).put("PRIX_ACHAT", rang(3))
                .put("PRIX_PUBLIC", rang(4)).put("LOT", rang(5)).put("PEREMPTION", rang(6));
        String[][] dates = { { "jj/mm/aaaa", "29/02/2028", "29/02/2028" }, { "aaaammjj", "20271231", "31/12/2027" },
                { "aaaa-mm-jj", "2027-12-31", "31/12/2027" }, { "jjmmaaaa", "31122027", "31/12/2027" },
                { "mm/aaaa", "02/2027", "28/02/2027" } };
        for (String[] x : dates) {
            JSONObject o = new JSONObject().put("entete", false).put("formatDate", x[0]).put("prixNulsUg", true)
                    .put("ignorerSansCode", true).put("colonnes", c);
            ModeleFichier.Lecture l = ModeleFichier.de(o.toString())
                    .lire(("1234567;5;100;130;L1;" + x[1] + "\n1234567;2;0;0;;\n;TOTAL;500;;;\n")
                            .getBytes(StandardCharsets.UTF_8));
            assertEquals(0, l.getNbErreurs(), l.refus());
            assertEquals(x[2], l.getLignes().get(0).getPeremption());
            assertEquals("L1", l.getLignes().get(0).getLot());
            assertEquals(5, l.getLignes().get(0).getQuantite());
            assertEquals(2, l.getLignes().get(1).getUg());
            assertEquals(0, l.getLignes().get(1).getQuantite());
            assertEquals(1, l.getSansCode());
        }
        ModeleFichier m = ModeleFichier.de(new JSONObject().put("entete", false).put("colonnes", c).toString());
        assertEquals(1, m.lire("1234567;5;100;130;L1;31/02/2027".getBytes(StandardCharsets.UTF_8)).getNbErreurs());
    }

    @Test
    @DisplayName("Reglage incoherent refuse")
    void reglageRefuse() {
        JSONObject[] faux = { new JSONObject(), new JSONObject().put("CODE", rang(1)),
                new JSONObject().put("CODE", rang(1)).put("QUANTITE", rang(1)),
                new JSONObject().put("CODE", rang(1)).put("QUANTITE", rang(2)).put("UG", rang(3)),
                new JSONObject().put("CODE", rang(1)).put("QUANTITE", rang(2)).put("PRIX_PUBLIC", rang(3)),
                new JSONObject().put("CODE", rang(0)).put("QUANTITE", rang(2)) };
        for (JSONObject c : faux) {
            String s = new JSONObject().put("entete", false).put("colonnes", c).toString();
            assertThrows(IllegalArgumentException.class, () -> ModeleFichier.de(s), s);
        }
    }

    /* contre-verification Codex du 24/12 */

    private static JSONObject sansTitres(int largeur, String... rubriques) {
        JSONObject c = new JSONObject();
        for (int k = 0; k < rubriques.length; k++) {
            c.put(rubriques[k], rang(k + 1));
        }
        JSONArray l = new JSONArray();
        for (int k = 1; k <= largeur; k++) {
            l.put(new JSONObject().put("rang", k));
        }
        return new JSONObject().put("entete", false).put("colonnes", c).put("listeColonnes", l);
    }

    private static ModeleFichier.Lecture lire(JSONObject o, String texte) {
        return ModeleFichier.de(o.toString()).lire(texte.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    @DisplayName("Codex 1 : au-dela de 50 000 lignes, refus et jamais de lecture partielle")
    void tropDeLignes() {
        JSONObject o = sansTitres(2, "CODE", "QUANTITE");
        assertEquals(50000, lire(o, "1234567;1\n".repeat(50000)).getLignes().size());
        ModeleFichier.Lecture l = lire(o, "1234567;1\n".repeat(50001));
        assertEquals(0, l.getLignes().size());
        assertEquals(1, l.getNbErreurs());
    }

    @Test
    @DisplayName("Codex 2 : sans titres, un fichier qui n'a plus le meme nombre de colonnes est refuse")
    void largeurChangee() {
        JSONObject o = sansTitres(3, "CODE", "QUANTITE", "QUANTITE_COMMANDEE");
        assertEquals(0, lire(o, "1234567;4;20\n").getNbErreurs());
        assertEquals(1, lire(o, "1234567;20\n").getNbErreurs());
        assertEquals(1, lire(o, "1234567;4;9;20\n").getNbErreurs());
    }

    @Test
    @DisplayName("Codex 3 : montant au-dela de la capacite de la commande refuse, jamais negatif")
    void montantTropGrand() {
        JSONObject o = sansTitres(4, "CODE", "QUANTITE", "PRIX_ACHAT", "PRIX_PUBLIC");
        assertEquals(1, lire(o, "1234567;50000;50000;60000\n").getNbErreurs());
        assertEquals(1, lire(o, "1234567;30000;50000;60000\n1234567;30000;50000;60000\n").getNbErreurs());
        assertEquals(0, lire(o, "1234567;40000;50000;60000\n").getNbErreurs());
        assertEquals(1, lire(sansTitres(2, "CODE", "QUANTITE"), "1234567;900000000\n").getNbErreurs());
    }

    @Test
    @DisplayName("Codex 4 : les prix a decimales sont comptes, pour etre annonces a l'essai")
    void prixDecimaux() {
        JSONObject o = sansTitres(4, "CODE", "QUANTITE", "PRIX_ACHAT", "PRIX_PUBLIC");
        ModeleFichier.Lecture l = lire(o, "1234567;100;1250.99;1500\n1234567;1;100.0;130\n");
        assertEquals(1250, l.getLignes().get(0).getPrixAchat());
        assertEquals(1, l.getPrixDecimaux());
    }

    @Test
    @DisplayName("Codex 11 : espace accepte entre milliers seulement")
    void espaces() {
        for (String faux : new String[] { "1 2", "2 5 0", "12 34", "1 2500", "1234 567" }) {
            assertNull(ModeleFichier.nombre(faux, '.'), faux);
        }
        assertEquals(0, new BigDecimal("1250000.5").compareTo(ModeleFichier.nombre(" 1 250 000,5 ", ',')));
        assertEquals(0, new BigDecimal("1250").compareTo(ModeleFichier.nombre("1\u202F250", '.')));
    }

    @Test
    @DisplayName("Codex 13 : la peremption d'une ligne sans numero de lot n'est pas perdue")
    void peremptionSansLot() {
        JSONObject o = sansTitres(6, "CODE", "QUANTITE", "PRIX_ACHAT", "PRIX_PUBLIC", "LOT", "PEREMPTION");
        assertEquals("31/12/2028", lire(o, "1234567;4;100;130;;31/12/2028\n").getLignes().get(0).getPeremption());
    }

    @Test
    @DisplayName("Codex 10 : fichier au nombre de colonnes demesure refuse")
    void tropDeColonnes() {
        assertEquals(1, lire(sansTitres(2, "CODE", "QUANTITE"), "1234567;1" + ";".repeat(500) + "\n").getNbErreurs());
    }

    @Test
    @DisplayName("Seconde relecture : ligne plus courte ou plus longue que les autres refusee, jamais decalee")
    void ligneIrreguliere() {
        JSONObject o = sansTitres(3, "CODE", "QUANTITE", "QUANTITE_COMMANDEE");
        ModeleFichier.Lecture l = lire(o, "1234567;4;20\n1234567;20\n");
        assertEquals(1, l.getNbErreurs());
        assertEquals(2, l.getErreurs().get(0).getNumeroLigne());
        List<Integer> ordre = List.of(3, 7, 8, 9, 6);
        ModeleFichier m = ModeleFichier.de(reglage(ordre, ";", true, 1, '.').toString());
        String titres = ordre.stream().map(k -> TITRES[k]).collect(Collectors.joining(";")) + "\n";
        assertEquals(1, m.lire((titres + "1234567;4;100;130\n").getBytes(StandardCharsets.UTF_8)).getNbErreurs());
        assertEquals(1, m.lire((titres + "1234567;4;100;130;0;9\n").getBytes(StandardCharsets.UTF_8)).getNbErreurs());
        assertEquals(0, m.lire((titres + "1234567;4;100;130;0;;\n").getBytes(StandardCharsets.UTF_8)).getNbErreurs());
    }

    @Test
    @DisplayName("Seconde relecture : quantites demesurees refusees, sans prix et en UG cumulees")
    void quantitesDemesurees() {
        assertEquals(1, lire(sansTitres(2, "CODE", "QUANTITE"), "1234567;50000\n").getNbErreurs());
        JSONObject o = sansTitres(5, "CODE", "QUANTITE", "PRIX_ACHAT", "PRIX_PUBLIC", "UG");
        assertEquals(1, lire(o, "1234567;0;0;0;99999\n".repeat(2148)).getNbErreurs());
        assertEquals(0, lire(o, "1234567;9999;100;130;10\n").getNbErreurs());
    }

    @Test
    @DisplayName("Seconde relecture : ligne geante refusee avant lecture")
    void ligneGeante() {
        ModeleFichier.Lecture l = lire(sansTitres(2, "CODE", "QUANTITE"), "1".repeat(200000) + ";1\n");
        assertTrue(l.refus().contains("trop longue"), l.refus());
    }
}
