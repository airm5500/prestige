package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayOutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.junit.jupiter.api.Test;
import rest.service.dto.ArticleCsvDTO;

/**
 * Plan du 03/12, point 18 : coherence du fichier « format commande » de la liste des articles vendus. Des milliers de
 * listes tirees au hasard (graine fixe) : quantites positives, nulles et negatives (avoirs), produits avec ou sans EAN
 * 13, avec ou sans code chez le grossiste.
 */
class FormatCommandeCoherenceTest {

    private static final long GRAINE = 20261203L;

    private static String peutEtreVide(Random r, String v) {
        int t = r.nextInt(4);
        return t == 0 ? null : t == 1 ? "" : t == 2 ? "  " : v;
    }

    /** Ecriture de SuggestionRessource.exportToCsv (export d'une suggestion), recopiee telle quelle. */
    private static byte[] commeLaSuggestion(List<ArticleCsvDTO> l) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Writer writer = new OutputStreamWriter(out, "UTF-8");
        try (CSVPrinter printer = CSVFormat.EXCEL.withDelimiter(';').withHeader("CIP", "QTE").print(writer)) {
            for (ArticleCsvDTO f : l) {
                printer.printRecord(f.getCodeCip(), f.getQty());
            }
        }
        return out.toByteArray();
    }

    @Test
    void lesReglesTiennentSurDesMilliersDeListes() throws Exception {
        Random r = new Random(GRAINE);
        int zeros = 0, negatifs = 0, parEan = 0, parGrossiste = 0, parCip = 0;
        for (int t = 0; t < 3000; t++) {
            int n = r.nextInt(40);
            List<FormatCommande.Vendu> vendus = new ArrayList<>();
            Map<String, String[]> codes = new HashMap<>();
            for (int i = 0; i < n; i++) {
                String id = "F" + i;
                int q = r.nextInt(8) == 0 ? 0
                        : r.nextInt(10) == 0 ? -1 - r.nextInt(3) : 1 + r.nextInt(r.nextBoolean() ? 3 : 60);
                vendus.add(new FormatCommande.Vendu(id, "34009" + (100 + i), q));
                if (r.nextInt(10) != 0) {
                    codes.put(id,
                            new String[] {
                                    peutEtreVide(r,
                                            r.nextInt(3) == 0 ? "87791700" + (1000 + i) : "340093000" + (1000 + i)),
                                    peutEtreVide(r, "G" + i) });
                }
            }
            List<ArticleCsvDTO> lignes = FormatCommande.lignes(vendus, codes);
            /* une ligne par produit vendu en quantite positive, dans l'ordre, quantite = quantite vendue */
            int k = 0, somme = 0, sommeLignes = 0;
            for (FormatCommande.Vendu v : vendus) {
                if (v.quantite == 0) {
                    zeros++;
                }
                if (v.quantite < 0) {
                    negatifs++;
                }
                if (v.quantite <= 0) {
                    continue;
                }
                somme += v.quantite;
                ArticleCsvDTO a = lignes.get(k++);
                assertEquals(v.quantite, a.getQty(), "tirage " + t);
                assertTrue(a.getQty() > 0);
                String[] c = codes.get(v.produitId);
                String ean = c == null ? null : c[0], gro = c == null ? null : c[1];
                if (ean != null && ean.trim().length() == 13) {
                    assertEquals(ean, a.getCodeCip());
                    parEan++;
                } else if (gro != null && !gro.trim().isEmpty()) {
                    assertEquals(gro, a.getCodeCip());
                    parGrossiste++;
                } else {
                    assertEquals(v.cip, a.getCodeCip());
                    parCip++;
                }
                assertFalse(a.getCodeCip() == null || a.getCodeCip().trim().isEmpty());
            }
            assertEquals(k, lignes.size(), "tirage " + t);
            for (ArticleCsvDTO a : lignes) {
                sommeLignes += a.getQty();
            }
            assertEquals(somme, sommeLignes, "tirage " + t);

            /* fichier : octet pour octet celui de l'export d'une suggestion ; relu, il redonne les lignes */
            byte[] f = FormatCommande.csv(lignes);
            assertTrue(java.util.Arrays.equals(commeLaSuggestion(lignes), f), "tirage " + t);
            String texte = new String(f, StandardCharsets.UTF_8);
            assertFalse(texte.startsWith("﻿"));
            String[] l = texte.split("\r\n", -1);
            assertEquals("CIP;QTE", l[0]);
            assertEquals(lignes.size() + 2, l.length, "tirage " + t); // en-tete + lignes + fin
            for (int i = 0; i < lignes.size(); i++) {
                assertEquals(lignes.get(i).getCodeCip() + ";" + lignes.get(i).getQty(), l[i + 1]);
            }
        }
        assertTrue(zeros > 100 && negatifs > 100 && parEan > 1000 && parGrossiste > 500 && parCip > 500,
                zeros + "/" + negatifs + "/" + parEan + "/" + parGrossiste + "/" + parCip);
    }

    @Test
    void codeCommeLExportDUneSuggestion() {
        assertEquals("3400930001234", FormatCommande.code("3400930001234", "G", "CIP"));
        /* plan du 27/12, point 3 : FAIR & WHITE, EAN de 12 chiffres non reconnu par le site du grossiste */
        assertEquals("8234795", FormatCommande.code("877917000221", "8234795", "8234795"));
        assertEquals("CIP", FormatCommande.code("877917000221", " ", "CIP"));
        assertEquals("877917000221", FormatCommande.code("877917000221", null, ""));
        assertEquals("G", FormatCommande.code("", "G", "CIP"));
        assertEquals("G", FormatCommande.code(null, "G", "CIP"));
        assertEquals("CIP", FormatCommande.code(" ", " ", "CIP"));
        assertEquals("CIP", FormatCommande.code(null, null, "CIP"));
    }

    @Test
    void grossisteDuFiltreSeulementSIlEstSeul() {
        assertEquals("G1", FormatCommande.grossisteDuFiltre("G1"));
        assertEquals("G1", FormatCommande.grossisteDuFiltre(" G1 "));
        assertEquals(null, FormatCommande.grossisteDuFiltre("G1,G2"));
        assertEquals(null, FormatCommande.grossisteDuFiltre("ALL"));
        assertEquals(null, FormatCommande.grossisteDuFiltre("all"));
        assertEquals(null, FormatCommande.grossisteDuFiltre(""));
        assertEquals(null, FormatCommande.grossisteDuFiltre("  "));
        assertEquals(null, FormatCommande.grossisteDuFiltre(null));
    }
}
