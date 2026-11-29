package rest.report;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JRPrintFrame;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.data.JRMapCollectionDataSource;
import net.sf.jasperreports.engine.design.JasperDesign;
import net.sf.jasperreports.engine.xml.JRXmlLoader;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 7 : editions de la reserve.
 * <ul>
 * <li>« Suggestion reappro reserve » : chaque produit tient sur UNE ligne (CIP, designation, regle appliquee, stock,
 * cible, dispo, proposee, retenue), quelle que soit la longueur de la regle : la police se reduit dans la case, le
 * texte n'est jamais coupe ni renvoye a la ligne. Verifie sur des milliers de lignes tirees au hasard (graine fixe), et
 * l'ancien modele (photo du 29/11) debordait bien sur les memes donnees ;</li>
 * <li>« Compte rendu de traitement » : colonne CODE GEO RESERVE juste apres la designation, valeur de la ligne, tri par
 * code geo reserve (codes vides a la fin), colonnes sans chevauchement sur la largeur de la page ;</li>
 * <li>les modeles se cherchent par leur nom : dossier du poste d'abord, sinon modele du war.</li>
 * </ul>
 */
public class SuggestionReserveJrxmlCoherenceTest {

    private static final long GRAINE = 20261129L;
    private static final int HAUTEUR_LIGNE = 16;

    private static JasperReport compiler(InputStream in) throws Exception {
        assertNotNull(in, "modele absent");
        try (InputStream x = in) {
            return JasperCompileManager.compileReport(x);
        }
    }

    private static Map<String, Object> parametres() {
        Map<String, Object> p = new HashMap<>();
        p.put("P_H_INSTITUTION", "PHARMACIE TEST");
        p.put("P_H_CLT_INFOS", "SUGGESTION REAPPRO RESERVE");
        p.put("P_REF", "SR-RES-TEST");
        p.put("P_SENS", "RAYON -> RESERVE (on range le trop-plein du rayon)");
        return p;
    }

    /** Regle telle que l'ecrit ReserveServiceImpl.calculProposition, parfois precedee de la decision manuelle. */
    private static String regle(Random r) {
        int rayon = 1 + r.nextInt(r.nextBoolean() ? 50 : 9999);
        int seuil = r.nextInt(Math.max(1, rayon));
        int ecart = rayon - seuil;
        String base = "A la creation : rayon " + rayon + ", seuil reserve " + seuil + ". Le rayon depasse le seuil de "
                + ecart + " : on range " + ecart + " en reserve.";
        return r.nextInt(8) == 0 ? "Quantite de " + r.nextInt(500) + " decidee par l'utilisateur. " + base : base;
    }

    private static String designation(Random r) {
        String[] mots = { "PELADOL", "EXTRA", "325MG/50MG/30MGCPR", "B/10", "AMOCLAN", "1000/125MG", "PDRE", "SUSP",
                "BUV", "RHINOFLUIMUCIL", "GTTE", "NAS", "FL10ML", "COTON", "CODEX", "HYDRO", "LABELL", "100G" };
        StringBuilder sb = new StringBuilder();
        int n = 1 + r.nextInt(6);
        for (int i = 0; i < n; i++) {
            sb.append(i == 0 ? "" : " ").append(mots[r.nextInt(mots.length)]);
        }
        return sb.length() > 40 ? sb.substring(0, 40) : sb.toString();
    }

    private static List<Map<String, ?>> lignes(int n) {
        Random r = new Random(GRAINE);
        List<Map<String, ?>> l = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            Map<String, Object> m = new HashMap<>();
            m.put("int_CIP", String.valueOf(1000000 + r.nextInt(8999999)));
            m.put("str_NAME", designation(r));
            m.put("str_FORMULE", regle(r));
            m.put("int_STOCK_RAYON", r.nextInt(1000));
            m.put("int_STOCK_RESERVE", r.nextInt(1000));
            m.put("int_CIBLE", r.nextInt(100));
            m.put("int_DISPONIBLE", r.nextInt(1000));
            m.put("int_QTE_PROPOSEE", r.nextInt(800));
            m.put("int_QTE_RETENUE", r.nextInt(800));
            m.put("str_ETAT", "PROPOSEE");
            l.add(m);
        }
        return l;
    }

    private static void textes(JRPrintElement e, List<JRPrintText> l) {
        if (e instanceof JRPrintText) {
            l.add((JRPrintText) e);
        } else if (e instanceof JRPrintFrame) {
            ((JRPrintFrame) e).getElements().forEach(x -> textes(x, l));
        }
    }

    private static List<JRPrintText> textes(JasperPrint p) {
        List<JRPrintText> l = new ArrayList<>();
        p.getPages().forEach(pg -> pg.getElements().forEach(e -> textes(e, l)));
        return l;
    }

    /** Textes des lignes de detail : ceux qui portent une regle (une par produit). */
    private static List<JRPrintText> regles(JasperPrint p) {
        List<JRPrintText> l = new ArrayList<>();
        for (JRPrintText t : textes(p)) {
            String s = t.getFullText();
            if (s != null && (s.startsWith("A la creation") || s.startsWith("Quantite de "))) {
                l.add(t);
            }
        }
        return l;
    }

    @Test
    public void suggestionReserveUneLigneParProduit() throws Exception {
        JasperReport rapport = compiler(
                getClass().getResourceAsStream("/reports/rp_suggestion_reserve_reserve_ligne.jrxml"));
        List<Map<String, ?>> donnees = lignes(3000);
        JasperPrint p = JasperFillManager.fillReport(rapport, parametres(), new JRMapCollectionDataSource(donnees));
        List<JRPrintText> regles = regles(p);
        assertEquals(donnees.size(), regles.size(), "une regle imprimee par produit");
        for (int i = 0; i < regles.size(); i++) {
            JRPrintText t = regles.get(i);
            assertEquals(donnees.get(i).get("str_FORMULE"), t.getFullText(), "regle de la ligne " + i);
            assertEquals(HAUTEUR_LIGNE, t.getHeight(), "ligne " + i + " sur une seule hauteur : " + t.getFullText());
            assertNull(t.getTextTruncateIndex(), "regle de la ligne " + i + " coupee : " + t.getFullText());
            assertTrue(t.getFontsize() <= 8f && t.getFontsize() >= 4f,
                    "police lisible ligne " + i + " : " + t.getFontsize());
        }
        /* aucune cellule de detail ne s'etire : toutes a 16 de haut, et toutes les valeurs presentes, entieres */
        int cips = 0;
        for (JRPrintText t : textes(p)) {
            String s = t.getFullText();
            if (s != null && s.matches("\\d{7}") && t.getWidth() == 70) {
                cips++;
                assertEquals(HAUTEUR_LIGNE, t.getHeight());
            }
        }
        assertEquals(donnees.size(), cips, "un CIP par produit");
        /* toutes les cellules posees a la hauteur d'une regle (meme page, meme ligne) gardent 16 de haut */
        for (net.sf.jasperreports.engine.JRPrintPage page : p.getPages()) {
            List<JRPrintText> surPage = new ArrayList<>();
            page.getElements().forEach(e -> textes(e, surPage));
            for (JRPrintText rg : surPage) {
                String s = rg.getFullText();
                if (s == null || !(s.startsWith("A la creation") || s.startsWith("Quantite de "))) {
                    continue;
                }
                for (JRPrintText t : surPage) {
                    if (t.getY() == rg.getY()) {
                        assertEquals(HAUTEUR_LIGNE, t.getHeight(), "cellule etiree : " + t.getFullText());
                    }
                }
            }
        }
        for (JRPrintText t : textes(p)) {
            if (t.getWidth() == 180 && t.getHeight() == HAUTEUR_LIGNE) {
                assertNull(t.getTextTruncateIndex(), "designation coupee : " + t.getFullText());
            }
        }
    }

    /** Le defaut de la photo : sur les memes donnees, l'ancien modele renvoyait des regles a la ligne. */
    @Test
    public void ancienModeleDebordait() throws Exception {
        File ancien = new File("D:/CONF/LABOREX/REPORTS/rp_suggestion_reserve_reserve.jrxml");
        Assumptions.assumeTrue(ancien.isFile(), "ancien modele absent de ce poste");
        JasperReport rapport = compiler(Files.newInputStream(ancien.toPath()));
        JasperPrint p = JasperFillManager.fillReport(rapport, parametres(),
                new JRMapCollectionDataSource(lignes(3000)));
        long etirees = regles(p).stream().filter(t -> t.getHeight() > HAUTEUR_LIGNE).count();
        assertTrue(etirees > 0, "l'ancien modele aurait du deborder");
    }

    @Test
    public void compteRenduColonneEtTriParCodeGeoReserve() throws Exception {
        JasperDesign d;
        try (InputStream in = getClass().getResourceAsStream("/reports/rp_suggestion_reserve_compte_rendu_geo.jrxml")) {
            assertNotNull(in, "modele absent");
            d = JRXmlLoader.load(in);
        }
        String sql = d.getQuery().getText().replaceAll("\\s+", " ");
        assertTrue(sql.contains("str_CODE_GEO_ARTICLE_RESERVE"), sql);
        String tri = sql.substring(sql.indexOf("ORDER BY"));
        assertTrue(tri.matches(
                "ORDER BY CASE WHEN COALESCE\\(TRIM\\(f\\.str_CODE_GEO_ARTICLE_RESERVE\\), ''\\) = '' THEN 1 ELSE 0 END,"
                        + " TRIM\\(f\\.str_CODE_GEO_ARTICLE_RESERVE\\) ASC, f\\.str_NAME ASC"),
                tri);
        JasperReport rapport = JasperCompileManager.compileReport(d);
        Random r = new Random(GRAINE);
        List<Map<String, ?>> l = new ArrayList<>();
        for (int i = 0; i < 200; i++) {
            Map<String, Object> m = new HashMap<>();
            m.put("int_CIP", String.valueOf(1000000 + i));
            m.put("str_NAME", designation(r));
            m.put("str_CODE_GEO_RESERVE", i % 7 == 0 ? "" : "R" + (char) ('A' + r.nextInt(6)) + "-" + r.nextInt(40));
            m.put("int_QTE_PROPOSEE", r.nextInt(50));
            m.put("int_QTE_RETENUE", r.nextInt(50));
            m.put("int_QTE_DEPLACEE", r.nextInt(50));
            m.put("str_ETAT", "Traitee");
            m.put("str_MOTIF", "");
            l.add(m);
        }
        JasperPrint p = JasperFillManager.fillReport(rapport, parametres(), new JRMapCollectionDataSource(l));
        List<JRPrintText> t = textes(p);
        JRPrintText entete = t.stream().filter(x -> "CODE GEO RESERVE".equals(x.getFullText())).findFirst()
                .orElse(null);
        JRPrintText designation = t.stream().filter(x -> "DESIGNATION".equals(x.getFullText())).findFirst()
                .orElse(null);
        assertNotNull(entete, "colonne CODE GEO RESERVE absente");
        assertNotNull(designation);
        assertEquals(designation.getX() + designation.getWidth(), entete.getX(), "la colonne suit la designation");
        /* chaque ligne : la valeur du code geo est dans la colonne, sur la ligne de son CIP */
        for (Map<String, ?> m : l) {
            String cip = (String) m.get("int_CIP");
            JRPrintText c = t.stream().filter(x -> cip.equals(x.getFullText())).findFirst().orElse(null);
            assertNotNull(c, "ligne " + cip);
            String geo = (String) m.get("str_CODE_GEO_RESERVE");
            if (!geo.isEmpty()) {
                assertTrue(
                        t.stream().anyMatch(
                                x -> geo.equals(x.getFullText()) && x.getX() == entete.getX() && x.getY() == c.getY()),
                        "code geo de " + cip);
            }
        }
        /* en-tetes : sans chevauchement, sur la largeur de la page (822) */
        List<JRPrintText> entetes = new ArrayList<>(), premiere = new ArrayList<>();
        p.getPages().get(0).getElements().forEach(e -> textes(e, premiere));
        for (JRPrintText x : premiere) {
            if (x.getY() == designation.getY() && x.getHeight() == designation.getHeight()
                    && x.getX() >= designation.getX() - 70) {
                entetes.add(x);
            }
        }
        entetes.sort((a, b) -> Integer.compare(a.getX(), b.getX()));
        int debut = entetes.get(0).getX(), fin = debut;
        for (JRPrintText x : entetes) {
            assertTrue(x.getX() >= fin, "chevauchement a " + x.getFullText());
            fin = x.getX() + x.getWidth();
        }
        assertEquals(822, fin - debut, "largeur des colonnes");
    }

    @Test
    public void modeleChercheDansLeDossierDuPostePuisDansLeWar() throws Exception {
        Path dossier = Files.createTempDirectory("modeles");
        try {
            String rep = dossier.toString() + File.separator;
            try (InputStream in = ReserveReportBuilder.ouvrirModele(rep, "rp_suggestion_reserve_reserve_ligne")) {
                assertNotNull(in, "modele du war");
                assertTrue(new String(in.readAllBytes(), StandardCharsets.UTF_8)
                        .contains("rp_suggestion_reserve_reserve_ligne"));
            }
            Files.write(dossier.resolve("rp_suggestion_reserve_reserve_ligne.jrxml"),
                    "POSTE".getBytes(StandardCharsets.UTF_8));
            try (InputStream in = ReserveReportBuilder.ouvrirModele(rep, "rp_suggestion_reserve_reserve_ligne")) {
                assertEquals("POSTE", new String(in.readAllBytes(), StandardCharsets.UTF_8),
                        "le dossier du poste prime");
            }
            assertNull(ReserveReportBuilder.ouvrirModele(rep, "modele_inexistant_2911"));
            try (InputStream in = ReserveReportBuilder.ouvrirModele(null, "rp_suggestion_reserve_compte_rendu_geo")) {
                assertNotNull(in, "sans dossier : modele du war");
            }
        } finally {
            for (File f : dossier.toFile().listFiles()) {
                f.delete();
            }
            Files.delete(dossier);
        }
        new ByteArrayInputStream(new byte[0]).close();
    }
}
