package rest.service.impl.journal;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.enumeration.TypeLog;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.achats.ModificationBl;

/**
 * Demande du 02/12 : historique de la fiche sur une periode, avec impression et export Excel / CSV.
 * <p>
 * Sur 2 000 journaux tires au hasard (graine fixe), avec des periodes variees (sans borne, debut seul, fin seule, un
 * jour, periode vide) :
 * <ul>
 * <li>chaque ligne rendue est dans la periode ; chaque trace produit de la periode est rendue, une seule fois ;</li>
 * <li>la creation tiree de la fiche n'est ajoutee que si aucune creation n'est au journal (meme hors periode) et que la
 * date de la fiche est dans la periode ;</li>
 * <li>sans periode, le resultat est celui de l'ancien assemblage (onglet du 23/11) ;</li>
 * <li>CSV relu = Excel relu = lignes de l'ecran, cellule par cellule ; date Excel = date de l'ecran.</li>
 * </ul>
 */
class HistoriqueFichePeriodeExportCoherenceTest {

    private static final String ID = "ID-FICHE";
    private static final String CIP = "8014527";
    private static final long JOUR = 86_400_000L;

    @Test
    void periodeEtExportsSurDeuxMilleJournaux() throws Exception {
        Random r = new Random(20261202L);
        SimpleDateFormat f = new SimpleDateFormat("dd/MM/yyyy HH:mm");
        TypeLog[] tous = TypeLog.values();
        int ajouteesCreation = 0, vides = 0, exportsRelus = 0;
        for (int i = 0; i < 2_000; i++) {
            Date base = new Date(1_790_000_000_000L - (1_790_000_000_000L % JOUR));
            Date creeLe = new Date(base.getTime() + r.nextInt(60) * JOUR + r.nextInt(86_000) * 1000L);
            Map<String, Integer> parCip = new HashMap<>();
            parCip.put(CIP, 1 + r.nextInt(2));
            List<HistoriqueFiche.Ligne> l = new ArrayList<>();
            int n = r.nextInt(30);
            for (int k = 0; k < n; k++) {
                TypeLog t = tous[r.nextInt(tous.length)];
                String ref = r.nextBoolean() ? ID : CIP;
                Date le = new Date(base.getTime() + r.nextInt(120) * JOUR + r.nextInt(86_000) * 1000L);
                List<ModificationBl.Champ> champs = new ArrayList<>();
                for (int c = r.nextInt(3); c > 0; c--) {
                    champs.add(new ModificationBl.Champ("Champ " + c, "a\"" + r.nextInt(9), "b;" + r.nextInt(9)));
                }
                l.add(new HistoriqueFiche.Ligne(le, t, "Desc " + k,
                        champs.isEmpty() ? null : ModificationBl.detail(champs), ref,
                        r.nextInt(4) == 0 ? null : "U" + k));
            }
            Collections.shuffle(l, r);
            /* periode : 0 sans borne, 1 debut seul, 2 fin seule, 3 un jour, 4 periode quelconque */
            int genre = r.nextInt(5);
            Date du = null, auExclu = null;
            int a = r.nextInt(120), b = a + r.nextInt(40);
            if (genre == 1 || genre == 3 || genre == 4) {
                du = new Date(base.getTime() + a * JOUR);
            }
            if (genre == 2 || genre == 4) {
                auExclu = new Date(base.getTime() + (b + 1) * JOUR);
            }
            if (genre == 3) {
                auExclu = new Date(du.getTime() + JOUR);
            }
            boolean journaliseeAilleurs = r.nextInt(5) == 0;

            JSONArray res = HistoriqueFiche.assembler(ID, creeLe, parCip, l, "AUTEUR", du, auExclu,
                    journaliseeAilleurs);

            int dansPeriode = 0;
            boolean creationAuJournal = journaliseeAilleurs;
            for (HistoriqueFiche.Ligne g : l) {
                if (HistoriqueFiche.TYPES.contains(g.type)) {
                    creationAuJournal |= HistoriqueFiche.estCreation(ID, g);
                    if (HistoriqueFiche.dansPeriode(g.le, du, auExclu)) {
                        dansPeriode++;
                    }
                }
            }
            boolean creationAjoutee = !creationAuJournal && HistoriqueFiche.dansPeriode(creeLe, du, auExclu);
            assertEquals(dansPeriode + (creationAjoutee ? 1 : 0), res.length(), "cas " + i + " : nombre de lignes");
            int creations = 0;
            for (int k = 0; k < res.length(); k++) {
                JSONObject o = res.getJSONObject(k);
                Date le = f.parse(o.getString("le"));
                /*
                 * la date affichee est tronquee a la minute : la borne de debut est un debut de jour, la ligne reste
                 * dans la periode
                 */
                assertTrue(du == null || !le.before(du), "cas " + i + " : apres le debut");
                assertTrue(auExclu == null || le.before(auExclu), "cas " + i + " : avant la fin");
                if ("AUTEUR".equals(o.getString("auteur"))) {
                    creations++;
                }
            }
            assertEquals(creationAjoutee ? 1 : 0, creations, "cas " + i + " : creation tiree de la fiche");
            ajouteesCreation += creationAjoutee ? 1 : 0;
            vides += res.length() == 0 ? 1 : 0;

            if (genre == 0 && !journaliseeAilleurs) {
                assertEquals(HistoriqueFiche.assembler(ID, creeLe, parCip, l, "AUTEUR").toString(), res.toString(),
                        "cas " + i + " : sans periode = assemblage du 23/11");
            }

            if (i % 10 == 0) {
                List<String[]> ecran = HistoriqueFicheExport.lignes(res);
                List<String[]> csv = lireCsv(HistoriqueFicheExport.csv(res, "Titre", "Periode"));
                List<String[]> xls = lireExcel(HistoriqueFicheExport.excel(res, "Titre", "Periode"), f);
                assertEquals(ecran.size(), csv.size(), "cas " + i + " : lignes CSV");
                assertEquals(ecran.size(), xls.size(), "cas " + i + " : lignes Excel");
                for (int k = 0; k < ecran.size(); k++) {
                    assertArrayEquals(ecran.get(k), csv.get(k), "cas " + i + " ligne " + k + " : CSV");
                    assertArrayEquals(ecran.get(k), xls.get(k), "cas " + i + " ligne " + k + " : Excel");
                    JSONObject o = res.getJSONObject(k);
                    assertEquals(
                            o.optString("auteur").isEmpty() ? HistoriqueFicheExport.INCONNU : o.getString("auteur"),
                            ecran.get(k)[2]);
                    JSONArray ch = o.getJSONArray("champs");
                    if (ch.length() > 0) {
                        /* plan du 08/12, point 1 : un inventaire ecrit d'abord sa description, puis ses champs */
                        boolean avecQuoi = o.optBoolean("avecQuoi");
                        assertEquals(ch.length() + (avecQuoi ? 1 : 0), ecran.get(k)[3].split(" ; ").length,
                                "un champ par segment");
                        if (avecQuoi) {
                            assertTrue(ecran.get(k)[3].startsWith(o.getString("quoi") + " ; "), "description en tete");
                        }
                    }
                }
                byte[] pdf = HistoriqueFicheExport.pdf(res, "OFFICINE", "Titre", "Periode", "Moi");
                assertTrue(pdf.length > 500 && new String(pdf, 0, 5, StandardCharsets.ISO_8859_1).equals("%PDF-"));
                exportsRelus++;
            }
        }
        assertTrue(ajouteesCreation > 100 && vides > 50 && exportsRelus == 200,
                ajouteesCreation + " / " + vides + " / " + exportsRelus);
    }

    /** La fleche du detail s'ecrit en police Symbol (absente d'Helvetica, elle disparaissait du PDF). */
    @Test
    void flecheDuPdfEnPoliceSymbol() {
        com.lowagie.text.Font texte = com.lowagie.text.FontFactory.getFont(com.lowagie.text.FontFactory.HELVETICA, 8);
        com.lowagie.text.Font symbole = com.lowagie.text.FontFactory.getFont(com.lowagie.text.FontFactory.SYMBOL, 8);
        com.lowagie.text.Phrase p = HistoriqueFicheExport.phrase("Prix : 1 000 → 1 250 ; Nom : A → B", texte, symbole);
        StringBuilder relu = new StringBuilder();
        int fleches = 0;
        for (Object o : p.getChunks()) {
            com.lowagie.text.Chunk c = (com.lowagie.text.Chunk) o;
            if (c.getFont() == symbole) {
                fleches++;
                relu.append('→');
            } else {
                assertTrue(c.getContent().indexOf('→') < 0, "aucune fleche en Helvetica");
                relu.append(c.getContent());
            }
        }
        assertEquals(2, fleches);
        assertEquals("Prix : 1 000 → 1 250 ; Nom : A → B", relu.toString());
    }

    @Test
    void periodeBornesIncluses() {
        Date d = new Date(1_790_000_000_000L);
        assertTrue(HistoriqueFiche.dansPeriode(d, d, new Date(d.getTime() + 1)));
        assertTrue(!HistoriqueFiche.dansPeriode(d, null, d));
        assertTrue(HistoriqueFiche.dansPeriode(d, null, null));
        assertTrue(!HistoriqueFiche.dansPeriode(null, null, null));
    }

    /** CSV relu : on saute le titre et la periode, puis l'en-tete. */
    static List<String[]> lireCsv(byte[] b) {
        String s = new String(b, StandardCharsets.UTF_8);
        assertTrue(s.startsWith("﻿"), "BOM pour Excel");
        String[] lignes = s.substring(1).split("\r\n");
        assertEquals("\"Date\";\"Action\";\"Par\";\"Détail\";\"Fiche\"", lignes[2]);
        List<String[]> l = new ArrayList<>();
        for (int i = 3; i < lignes.length; i++) {
            l.add(champs(lignes[i]));
        }
        return l;
    }

    private static String[] champs(String ligne) {
        List<String> c = new ArrayList<>();
        StringBuilder b = new StringBuilder();
        boolean dans = false;
        for (int i = 0; i < ligne.length(); i++) {
            char x = ligne.charAt(i);
            if (dans) {
                if (x == '"' && i + 1 < ligne.length() && ligne.charAt(i + 1) == '"') {
                    b.append('"');
                    i++;
                } else if (x == '"') {
                    dans = false;
                } else {
                    b.append(x);
                }
            } else if (x == '"') {
                dans = true;
            } else if (x == ';') {
                c.add(b.toString());
                b.setLength(0);
            }
        }
        c.add(b.toString());
        return c.toArray(new String[0]);
    }

    /** Excel relu : lignes sous l'en-tete « Date » ; la date (cellule date) remise au format de l'ecran. */
    static List<String[]> lireExcel(byte[] b, SimpleDateFormat f) throws Exception {
        List<String[]> l = new ArrayList<>();
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(b))) {
            Sheet s = wb.getSheetAt(0);
            int tete = -1;
            for (Row row : s) {
                Cell c = row.getCell(0);
                if (tete < 0) {
                    if (c != null && c.getCellType() == CellType.STRING && "Date".equals(c.getStringCellValue())) {
                        tete = row.getRowNum();
                        assertEquals("Détail", row.getCell(3).getStringCellValue());
                    }
                    continue;
                }
                if (c != null && c.getCellType() == CellType.STRING
                        && c.getStringCellValue().startsWith("Aucune donn")) {
                    continue; /* classeur vide : message de ClasseurExcel, pas une ligne */
                }
                String[] v = new String[5];
                v[0] = c == null || c.getCellType() == CellType.BLANK ? "" : f.format(c.getDateCellValue());
                for (int k = 1; k < 5; k++) {
                    Cell x = row.getCell(k);
                    v[k] = x == null ? "" : x.getStringCellValue();
                }
                l.add(v);
            }
            assertTrue(tete >= 0, "en-tete trouve");
        }
        return l;
    }
}
