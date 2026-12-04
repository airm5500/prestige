package rest.service.impl;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.apache.commons.lang3.StringUtils;
import rest.service.dto.ArticleCsvDTO;

/**
 * Fichier « format commande » : celui de l'export d'une suggestion (v1/suggestion/csv) : en-tete CIP;QTE, separateur
 * point-virgule, UTF-8 sans BOM, une ligne par produit.
 * <p>
 * Plan du 03/12, point 18 : la liste des articles vendus (recap) l'exporte aussi, avec la quantite vendue.
 */
public final class FormatCommande {

    /** En-tete du fichier, identique a celui de l'export d'une suggestion. */
    public static final String[] ENTETE = { "CIP", "QTE" };

    private FormatCommande() {
    }

    /**
     * Code d'un produit dans le fichier, regle de l'export d'une suggestion : l'EAN 13 s'il est renseigne, sinon le
     * code du produit chez le grossiste, sinon son CIP.
     */
    public static String code(String ean13, String codeGrossiste, String cip) {
        if (StringUtils.isNotBlank(ean13)) {
            return ean13;
        }
        if (StringUtils.isNotBlank(codeGrossiste)) {
            return codeGrossiste;
        }
        return cip;
    }

    /**
     * Grossiste dont on prend le code : celui du filtre s'il y en a un seul de coche ; plusieurs (filtre multiple, ids
     * separes par des virgules), aucun ou « ALL » : null, c'est alors le grossiste principal de chaque produit.
     */
    public static String grossisteDuFiltre(String filtre) {
        if (StringUtils.isBlank(filtre) || "ALL".equalsIgnoreCase(filtre.trim()) || filtre.contains(",")) {
            return null;
        }
        return filtre.trim();
    }

    /** Une ligne vendue de la liste : produit et quantite vendue. */
    public static final class Vendu {
        public final String produitId;
        public final String cip;
        public final int quantite;

        public Vendu(String produitId, String cip, int quantite) {
            this.produitId = produitId;
            this.cip = cip;
            this.quantite = quantite;
        }
    }

    /**
     * Lignes du fichier, dans l'ordre de la liste : une par produit vendu en quantite positive (une quantite nulle ou
     * negative, apres avoirs, ne se commande pas).
     *
     * @param codes
     *            par produit : { EAN 13, code chez le grossiste }
     */
    public static List<ArticleCsvDTO> lignes(List<Vendu> vendus, Map<String, String[]> codes) {
        if (vendus == null) {
            return Collections.emptyList();
        }
        List<ArticleCsvDTO> l = new ArrayList<>();
        for (Vendu v : vendus) {
            if (v.quantite <= 0) {
                continue;
            }
            String[] c = codes == null ? null : codes.get(v.produitId);
            l.add(new ArticleCsvDTO(code(c == null ? null : c[0], c == null ? null : c[1], v.cip), v.quantite));
        }
        return l;
    }

    /** Contenu du fichier (meme ecriture que SuggestionRessource.exportToCsv). */
    public static byte[] csv(List<ArticleCsvDTO> lignes) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Writer writer = new OutputStreamWriter(out, StandardCharsets.UTF_8);
        try (CSVPrinter printer = CSVFormat.EXCEL.withDelimiter(';').withHeader(ENTETE).print(writer)) {
            for (ArticleCsvDTO a : lignes) {
                printer.printRecord(a.getCodeCip(), a.getQty());
            }
        }
        return out.toByteArray();
    }
}
