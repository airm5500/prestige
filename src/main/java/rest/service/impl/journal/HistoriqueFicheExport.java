package rest.service.impl.journal;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

import org.json.JSONArray;
import org.json.JSONObject;

import rest.report.excel.ClasseurExcel;

/**
 * Demande du 02/12 : bouton « Historique » de la liste des articles, impression et export Excel / CSV.
 * <p>
 * Les trois sorties (PDF, Excel, CSV) et l'ecran lisent les memes lignes ({@link HistoriqueFiche#assembler}) et les
 * memes cinq colonnes : Date, Action, Par, Detail, Fiche. Le detail d'une modification est la liste de ses champs «
 * champ : avant → apres », separes par « ; » ; sans champ, c'est la description. Un auteur absent s'ecrit « inconnu »,
 * comme a l'ecran.
 */
public final class HistoriqueFicheExport {

    public static final String[] ENTETES = { "Date", "Action", "Par", "Détail", "Fiche" };
    public static final String INCONNU = "inconnu";
    public static final String FLECHE = " → ";

    private HistoriqueFicheExport() {
    }

    /** Une ligne de l'historique, telle qu'elle s'ecrit dans les trois sorties. */
    public static String[] cellules(JSONObject l) {
        String auteur = l.optString("auteur", "").trim();
        return new String[] { l.optString("le", ""), l.optString("action", ""), auteur.isEmpty() ? INCONNU : auteur,
                detail(l), l.optString("fiche", "") };
    }

    public static String detail(JSONObject l) {
        JSONArray c = l.optJSONArray("champs");
        if (c == null || c.length() == 0) {
            return l.optString("quoi", "");
        }
        /* plan du 08/12, point 1 : un inventaire ecrit sa description (numero, ecart) avant son champ */
        StringBuilder b = new StringBuilder(l.optBoolean("avecQuoi") ? l.optString("quoi", "") : "");
        for (int i = 0; i < c.length(); i++) {
            JSONObject x = c.getJSONObject(i);
            if (b.length() > 0) {
                b.append(" ; ");
            }
            b.append(x.optString("champ", "")).append(" : ").append(x.optString("avant", "")).append(FLECHE)
                    .append(x.optString("apres", ""));
        }
        return b.toString();
    }

    public static List<String[]> lignes(JSONArray data) {
        List<String[]> l = new ArrayList<>();
        for (int i = 0; data != null && i < data.length(); i++) {
            l.add(cellules(data.getJSONObject(i)));
        }
        return l;
    }

    /** Titre commun : « Historique de la fiche CIP NOM ». */
    public static String titre(String cip, String nom) {
        return ("Historique de la fiche " + (cip == null ? "" : cip.trim()) + " " + (nom == null ? "" : nom.trim()))
                .trim();
    }

    /** CSV (separateur « ; », UTF-8 avec BOM pour Excel) : titre, periode, puis en-tetes et lignes. */
    public static byte[] csv(JSONArray data, String titre, String periode) {
        StringBuilder b = new StringBuilder("﻿");
        b.append(champ(titre)).append("\r\n").append(champ(periode)).append("\r\n");
        ligneCsv(b, ENTETES);
        for (String[] l : lignes(data)) {
            ligneCsv(b, l);
        }
        return b.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static void ligneCsv(StringBuilder b, String[] l) {
        for (int i = 0; i < l.length; i++) {
            if (i > 0) {
                b.append(';');
            }
            b.append(champ(l[i]));
        }
        b.append("\r\n");
    }

    static String champ(String v) {
        return "\"" + (v == null ? "" : v.replace("\"", "\"\"").replace("\r", " ").replace("\n", " ")) + "\"";
    }

    /** Excel : la date reste une date (jj/mm/aaaa hh:mm), les autres colonnes du texte. */
    public static byte[] excel(JSONArray data, String titre, String periode) throws IOException {
        SimpleDateFormat f = new SimpleDateFormat("dd/MM/yyyy HH:mm");
        return new ClasseurExcel<String[]>("Historique").titre(titre).critere(periode)
                .dateHeure(ENTETES[0], l -> lireDate(f, l[0])).texte(ENTETES[1], l -> l[1]).texte(ENTETES[2], l -> l[2])
                .texte(ENTETES[3], l -> l[3]).texte(ENTETES[4], l -> l[4]).construire(lignes(data));
    }

    private static Date lireDate(SimpleDateFormat f, String s) {
        try {
            return f.parse(s);
        } catch (ParseException e) {
            return null;
        }
    }

    /**
     * La fleche « → » n'existe pas dans Helvetica (elle disparaissait du PDF) : elle est ecrite avec la police Symbol
     * (caractere 0xAE, arrowright).
     */
    static com.lowagie.text.Phrase phrase(String v, com.lowagie.text.Font texte, com.lowagie.text.Font symbole) {
        com.lowagie.text.Phrase p = new com.lowagie.text.Phrase();
        String[] morceaux = (v == null ? "" : v).split("→", -1);
        for (int i = 0; i < morceaux.length; i++) {
            if (i > 0) {
                p.add(new com.lowagie.text.Chunk(String.valueOf((char) 0xAE), symbole));
            }
            if (!morceaux[i].isEmpty()) {
                p.add(new com.lowagie.text.Chunk(morceaux[i], texte));
            }
        }
        return p;
    }

    /** PDF A4 paysage : en-tete de l'officine, titre, periode, imprime par, tableau des lignes, nombre de lignes. */
    public static byte[] pdf(JSONArray data, String officine, String titre, String periode, String imprimePar) {
        com.lowagie.text.Document d = new com.lowagie.text.Document(com.lowagie.text.PageSize.A4.rotate(), 24, 24, 24,
                24);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try {
            com.lowagie.text.pdf.PdfWriter.getInstance(d, out);
            d.open();
            com.lowagie.text.Font gras = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 9);
            com.lowagie.text.Font petit = com.lowagie.text.FontFactory.getFont(com.lowagie.text.FontFactory.HELVETICA,
                    7);
            com.lowagie.text.Font tete = com.lowagie.text.FontFactory
                    .getFont(com.lowagie.text.FontFactory.HELVETICA_BOLD, 8);
            com.lowagie.text.Font cell = com.lowagie.text.FontFactory.getFont(com.lowagie.text.FontFactory.HELVETICA,
                    8);
            d.add(new com.lowagie.text.Paragraph(officine == null ? "" : officine, gras));
            d.add(new com.lowagie.text.Paragraph(titre.toUpperCase(java.util.Locale.FRENCH), gras));
            d.add(new com.lowagie.text.Paragraph(periode, petit));
            d.add(new com.lowagie.text.Paragraph("Imprimé par : " + (imprimePar == null ? "" : imprimePar), petit));
            d.add(com.lowagie.text.Chunk.NEWLINE);
            com.lowagie.text.pdf.PdfPTable t = new com.lowagie.text.pdf.PdfPTable(ENTETES.length);
            t.setWidthPercentage(100);
            t.setWidths(new float[] { 11f, 14f, 19f, 40f, 16f });
            t.setHeaderRows(1);
            for (String e : ENTETES) {
                com.lowagie.text.pdf.PdfPCell c = new com.lowagie.text.pdf.PdfPCell(
                        new com.lowagie.text.Phrase(e, tete));
                c.setGrayFill(0.88f);
                c.setPadding(3f);
                t.addCell(c);
            }
            List<String[]> lignes = lignes(data);
            com.lowagie.text.Font symbole = com.lowagie.text.FontFactory.getFont(com.lowagie.text.FontFactory.SYMBOL,
                    8);
            for (String[] l : lignes) {
                for (String v : l) {
                    com.lowagie.text.pdf.PdfPCell c = new com.lowagie.text.pdf.PdfPCell(phrase(v, cell, symbole));
                    c.setPadding(3f);
                    t.addCell(c);
                }
            }
            if (lignes.isEmpty()) {
                com.lowagie.text.pdf.PdfPCell c = new com.lowagie.text.pdf.PdfPCell(
                        new com.lowagie.text.Phrase("Aucune trace pour cette fiche sur la période.", cell));
                c.setColspan(ENTETES.length);
                c.setPadding(3f);
                t.addCell(c);
            }
            d.add(t);
            com.lowagie.text.Paragraph n = new com.lowagie.text.Paragraph(lignes.size() + " ligne(s)", gras);
            n.setSpacingBefore(6f);
            d.add(n);
            d.close();
            return out.toByteArray();
        } catch (com.lowagie.text.DocumentException e) {
            throw new IllegalStateException(e);
        }
    }
}
