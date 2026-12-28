package rest.report;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import commonTasks.dto.LigneConstatDTO;
import commonTasks.dto.LigneFactureVenteDTO;
import commonTasks.dto.LigneListeAvoirDTO;
import commonTasks.dto.LigneTicketZDTO;
import commonTasks.dto.PaireTicketZDTO;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import net.sf.jasperreports.engine.JRParameter;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.data.JRBeanCollectionDataSource;
import org.junit.jupiter.api.Test;

/**
 * Suite du plan du 27/12 : nouveaux etats PDF. Chaque donnee remise a l'etat est lue sur le PDF, autant de fois que de
 * lignes ; aucun texte n'est coupe ni perdu (zone trop basse pour sa police : texte vide, vu sur « FACTURE »).
 */
class EtatsSuite2712JrxmlTest {

    /** Nom de 72 caracteres en capitales : le plus long trouve sur trois bases. */
    private static final String NOM_LONG = "MADAME KOUAMENAN NEE MOHAMMED WOROKIATOU MARIE-EMMANUELLE GWENDOLYNE MMA";

    private static final String LONG = "GEL HYDROALCOOLIQUE FLACON POMPE 500 ML USAGE EXTERIEUR PEAUX SENSIBLES";

    private static Map<String, Object> params(String... kv) {
        Map<String, Object> p = new HashMap<>();
        p.put(JRParameter.REPORT_LOCALE, Locale.FRANCE);
        p.put("P_H_INSTITUTION", "PHARMACIE EXEMPLE DU GRAND MARCHE");
        p.put("P_AUTRE_DESC", "Dr Titulaire Exemple");
        p.put("P_INSTITUTION_ADRESSE", "01 BP 0000 Abidjan 01 - Tel: 00");
        p.put("P_FOOTER_RC", "RC N° CI-ABJ-0000 - CC N° 0000000 A");
        p.put("P_PRINTED_BY", " Agent Exemple");
        for (int i = 0; i < kv.length; i += 2) {
            p.put(kv[i], kv[i + 1]);
        }
        return p;
    }

    private static List<String> textes(String etat, Map<String, Object> p, List<?> lignes) throws Exception {
        try (InputStream in = EtatsSuite2712JrxmlTest.class.getResourceAsStream("/reports/" + etat + ".jrxml")) {
            assertNotNull(in, etat + " absent des ressources");
            net.sf.jasperreports.engine.JasperReport r = JasperCompileManager.compileReport(in);
            /* sans ce reglage, Jasper coupe le texte sans le dire */
            r.setProperty("net.sf.jasperreports.print.keep.full.text", "true");
            JasperPrint j = JasperFillManager.fillReport(r, p, new JRBeanCollectionDataSource(lignes));
            List<String> t = new ArrayList<>();
            j.getPages().forEach(page -> page.getElements().forEach((JRPrintElement e) -> {
                if (e instanceof JRPrintText) {
                    JRPrintText x = (JRPrintText) e;
                    assertTrue(x.getTextTruncateIndex() == null, etat + " : texte coupe « " + x.getFullText() + " »");
                    t.add(x.getFullText().replace('\u00a0', ' ').replace('\u202f', ' '));
                }
            }));
            return t;
        }
    }

    private static long nb(List<String> t, String v) {
        return t.stream().filter(v::equals).count();
    }

    private static void present(List<String> t, String... valeurs) {
        for (String v : valeurs) {
            assertTrue(t.stream().anyMatch(x -> x.contains(v)), "absent de l'etat : " + v);
        }
    }

    private static String f(long n) {
        return String.format(Locale.FRANCE, "%,d", n).replace('\u00a0', ' ').replace('\u202f', ' ');
    }

    @Test
    void factureDeVente() throws Exception {
        Random h = new Random(2712L);
        List<LigneFactureVenteDTO> l = new ArrayList<>();
        for (int i = 0; i < 70; i++) {
            int q = 1 + h.nextInt(9), pu = 5 * (1 + h.nextInt(9000)), tva = new int[] { 0, 9, 18 }[h.nextInt(3)];
            l.add(new LigneFactureVenteDTO("C" + (100000 + i), i % 10 == 0 ? LONG + " " + i : "PRODUIT " + i, q, pu,
                    tva, Math.round(q * pu * 100f / (100 + tva)), q * pu));
        }
        List<String> t = textes("rp_facture_vente_2",
                params("P_REFERENCE", "261227_00042", "P_DATE", "27/12/2026 10:42", "P_CLIENT", "CLIENT EXEMPLE",
                        "P_TELEPHONE", "01 02", "P_TVA_TAUX", "0 %\n9 %\n18 %", "P_TVA_HT", "1\n2\n3", "P_TVA_MONTANT",
                        "4\n5\n6", "P_TVA_TTC", "7\n8\n9", "P_TOTAL_HT", "999 000 111", "P_TOTAL_TVA", "888 222",
                        "P_TOTAL_REMISE", "777 333", "P_TOTAL_NET", "999 666 444"),
                l);
        present(t, "FACTURE", "261227_00042", "27/12/2026 10:42", "CLIENT EXEMPLE", "01 02", "999 000 111", "888 222",
                "777 333", "999 666 444", "RC N°", "Agent Exemple", "Dr Titulaire", "PHARMACIE EXEMPLE", "01 BP 0000",
                "0 %\n9 %\n18 %", "7\n8\n9");
        for (LigneFactureVenteDTO x : l) {
            assertEquals(1, nb(t, x.getCode()));
            assertEquals(1, nb(t, x.getDesignation()));
            present(t, f(x.getPrixUnitaire()), f(x.getMontantHt()), f(x.getMontantTtc()));
        }
        assertTrue(nb(t, "Désignation") >= 2, "entete repete sur chaque page");
    }

    @Test
    void listeDesAvoirs() throws Exception {
        List<LigneListeAvoirDTO> l = new ArrayList<>();
        for (int v = 0; v < 25; v++) {
            for (int k = 0; k <= v % 4; k++) {
                l.add(new LigneListeAvoirDTO("v" + v, "261227_" + (1000 + v), 1000005 + v, "27/12/2026",
                        "10:" + (10 + v), v % 2 == 0 ? "Au comptant" : "Assurance", "Caissier" + v, "Vendeur" + v,
                        v % 5 == 0 ? ""
                                : (v % 5 == 1 ? NOM_LONG : "Client" + v + " Exemple") + " - Tél. 07000000" + (10 + v),
                        "C" + v + "-" + k, k == 0 ? LONG + v : "PRODUIT " + v + "-" + k, 2500 + v, 3 + k, 1 + k));
            }
        }
        List<String> t = textes("rp_liste_avoirs_2",
                params("P_TITRE", "LISTE DES AVOIRS", "P_CRITERES", "Du 20/12/2026 au 27/12/2026", "P_TOTAL_VENTES",
                        "1 025 vente(s) - 125 000 300 F CFA", "P_TOTAL_BOITES", "12 321"),
                l);
        present(t, "LISTE DES AVOIRS", "Du 20/12/2026 au 27/12/2026", "1 025 vente(s) - 125 000 300 F CFA, 12 321 bo",
                "PHARMACIE EXEMPLE", "RC N°");
        for (LigneListeAvoirDTO x : l) {
            assertEquals(1, nb(t, x.getCip()));
            assertEquals(1, nb(t, x.getProduit()));
            present(t, "Vente " + x.getReference(), f(x.getMontant()) + " F", "à " + x.getHeure(),
                    "Caissier : " + x.getCaissier(), "Vendeur : " + x.getVendeur(), x.getTypeVente(),
                    "Client : " + (x.getClient().isEmpty() ? "non renseigné" : x.getClient()), f(x.getPrixUnitaire()));
        }
    }

    /** Aucun avoir sur la periode, facture sans ligne : une page lisible, pas une erreur. */
    @Test
    void sansAucuneLigne() throws Exception {
        for (String etat : new String[] { "rp_liste_avoirs_2", "rp_facture_vente_2", "rp_constat_livraison",
                "rp_ticketz_apercu" }) {
            List<String> t = textes(etat,
                    params("P_TITRE", "LISTE DES AVOIRS", "P_TOTAL_VENTES", "0", "P_TOTAL_BOITES", "0"),
                    new ArrayList<>());
            present(t, "PHARMACIE EXEMPLE");
            assertTrue(!etat.equals("rp_liste_avoirs_2") || t.stream().noneMatch(x -> x.contains("null")),
                    etat + " vide : " + t);
        }
    }

    @Test
    void constatDeLivraison() throws Exception {
        List<LigneConstatDTO> l = new ArrayList<>();
        for (int i = 1; i <= 60; i++) {
            l.add(new LigneConstatDTO(i, "C" + (200000 + i), i % 9 == 0 ? LONG + i : "PRODUIT " + i, 7000 + i,
                    "Périmé ou péremption trop courte"));
        }
        List<String> t = textes("rp_constat_livraison",
                params("P_NUMERO", "CL-00012", "P_GROSSISTE", "GROSSISTE EXEMPLE", "P_TRANSMIS_LE", "27/12/2026",
                        "P_LIVREUR", "Livreur Exemple", "P_BL", "BL-77", "P_COMMENTAIRE", "Colis ouvert", "P_AUTEUR",
                        "Auteur Exemple", "P_ANNULE", "", "P_TOTAL", "60 produit(s)"),
                l);
        present(t, "CL-00012", "GROSSISTE EXEMPLE", "27/12/2026", "Livreur Exemple", "BL-77", "Colis ouvert",
                "Auteur Exemple", "60 produit(s)");
        for (LigneConstatDTO x : l) {
            assertEquals(1, nb(t, x.getCip()));
            assertEquals(1, nb(t, x.getNom()));
            present(t, f(x.getQuantite()));
        }
        assertEquals(60, nb(t, "Périmé ou péremption trop courte"));
    }

    @Test
    void apercuDuTicketZ() throws Exception {
        for (int n : new int[] { 1, 2, 3, 12, 31 }) {
            List<List<LigneTicketZDTO>> caissiers = new ArrayList<>();
            List<LigneTicketZDTO> l = new ArrayList<>();
            for (int o = 1; o <= n; o++) {
                List<LigneTicketZDTO> carte = new ArrayList<>();
                /* cartes de longueurs differentes : la plus courte laisse des cases vides */
                for (int k = 0; k < 2 + (o * 3) % 7; k++) {
                    carte.add(new LigneTicketZDTO("Operateur " + o, "Mode " + o + "-" + k, f(100000L * o + k), k == 1));
                }
                caissiers.add(carte);
                l.addAll(carte);
            }
            List<String> t = textes(
                    "rp_ticketz_apercu", params("P_PERIODE", "Du 27/12/2026 au 27/12/2026", "P_FILTRES", "",
                            "P_TOTAL_LIBELLES", "Total especes", "P_TOTAL_MONTANTS", "12 345 678"),
                    PaireTicketZDTO.deuxParRang(caissiers));
            present(t, "Du 27/12/2026", "Total especes", "12 345 678");
            for (LigneTicketZDTO x : l) {
                assertEquals(1, nb(t, x.getLibelle()), n + " caissiers : " + x.getLibelle());
                present(t, x.getMontant(), x.getOperateur());
            }
            assertTrue(t.stream().noneMatch(x -> x.contains("null")), n + " caissiers");
        }
    }

    /** 28/12 (demande de l'officine) : deux caissiers par rang, a la meme hauteur, sur toute la largeur de la page. */
    @Test
    void ticketZDeuxCaissiersParRang() throws Exception {
        List<List<LigneTicketZDTO>> caissiers = new ArrayList<>();
        for (int o = 1; o <= 3; o++) {
            caissiers.add(java.util.Collections
                    .singletonList(new LigneTicketZDTO("Operateur " + o, "Mode " + o, f(1000L * o), false)));
        }
        try (InputStream in = getClass().getResourceAsStream("/reports/rp_ticketz_apercu.jrxml")) {
            JasperPrint j = JasperFillManager.fillReport(JasperCompileManager.compileReport(in), params(),
                    new JRBeanCollectionDataSource(PaireTicketZDTO.deuxParRang(caissiers)));
            Map<String, JRPrintElement> e = new HashMap<>();
            j.getPages().get(0).getElements().forEach((JRPrintElement x) -> {
                if (x instanceof JRPrintText) {
                    e.put(((JRPrintText) x).getFullText(), x);
                }
            });
            assertEquals(e.get("Operateur 1").getY(), e.get("Operateur 2").getY());
            assertEquals(e.get("Mode 1").getY(), e.get("Mode 2").getY());
            assertTrue(e.get("Operateur 2").getX() >= e.get("Operateur 1").getX() + 267);
            assertEquals(595 - 23, e.get(f(2000)).getX() + e.get(f(2000)).getWidth());
            assertEquals(e.get("Operateur 1").getX(), e.get("Operateur 3").getX());
            assertTrue(e.get("Operateur 3").getY() > e.get("Mode 1").getY());
        }
    }

    /**
     * Chaque montant est sur la ligne de son libelle, dans la colonne et sous le nom de son caissier, page comprise.
     */
    @Test
    void ticketZChaqueMontantSousSonCaissier() throws Exception {
        Random alea = new Random(2812);
        for (int essai = 0; essai < 60; essai++) {
            List<List<LigneTicketZDTO>> caissiers = new ArrayList<>();
            int n = 1 + alea.nextInt(14);
            for (int o = 0; o < n; o++) {
                List<LigneTicketZDTO> carte = new ArrayList<>();
                /* memes libelles d'un caissier a l'autre, comme en vrai : seule la place les distingue */
                for (int k = 0; k < 1 + alea.nextInt(20); k++) {
                    carte.add(new LigneTicketZDTO("C.CAISSIER" + o, "Mode " + k, "#" + (essai * 1000 + o * 50 + k),
                            alea.nextBoolean()));
                }
                caissiers.add(carte);
            }
            JasperPrint j;
            try (InputStream in = getClass().getResourceAsStream("/reports/rp_ticketz_apercu.jrxml")) {
                j = JasperFillManager.fillReport(JasperCompileManager.compileReport(in), params(),
                        new JRBeanCollectionDataSource(PaireTicketZDTO.deuxParRang(caissiers)));
            }
            Map<String, String> lu = new HashMap<>();
            j.getPages().forEach(page -> {
                List<JRPrintText> textes = new ArrayList<>();
                page.getElements().forEach((JRPrintElement e) -> {
                    if (e instanceof JRPrintText) {
                        textes.add((JRPrintText) e);
                    }
                });
                textes.stream().filter(m -> m.getFullText().startsWith("#")).forEach(m -> {
                    boolean droite = m.getX() > 595 / 2;
                    JRPrintText libelle = textes.stream().filter(x -> x.getFullText().startsWith("Mode ")
                            && x.getY() == m.getY() && x.getX() > 595 / 2 == droite).findFirst().orElseThrow();
                    JRPrintText nom = textes.stream()
                            .filter(x -> x.getFullText().startsWith("C.CAISSIER") && x.getY() < m.getY()
                                    && x.getX() > 595 / 2 - 15 == droite)
                            .max(java.util.Comparator.comparingInt(JRPrintText::getY)).orElseThrow();
                    lu.put(m.getFullText(), nom.getFullText() + "/" + libelle.getFullText());
                });
            });
            Map<String, String> attendu = new HashMap<>();
            caissiers
                    .forEach(c -> c.forEach(x -> attendu.put(x.getMontant(), x.getOperateur() + "/" + x.getLibelle())));
            assertEquals(attendu, lu, "essai " + essai);
        }
    }

    /**
     * 28/12 : « CHIFFRE D'AFFAIRES TOTAL GLOBAL » passait sur deux lignes, et chaque montant suivant se lisait en face
     * du libelle precedent. Libelles et montants sont deux textes paralleles : meme hauteur, donc meme nombre de
     * lignes.
     */
    @Test
    void totauxDuTicketZEnFaceDeLeurMontant() throws Exception {
        String[] libelles = { "CHIFFRE D'AFFAIRES TOTAL GLOBAL", "TOTAL ESP", "TOTAL CRÉDIT(ASS/CARN)",
                "TOTAL MONNAIES DUES (TICKET)", "TOTAL MONNAIES REMBOURSÉES", "VENTES HORS CHIFFRE D'AFFAIRES",
                "Total espèce hors ticket monnaie", "TOTAL DIFFERE" };
        for (String libelle : libelles) {
            try (InputStream in = getClass().getResourceAsStream("/reports/rp_ticketz_apercu.jrxml")) {
                JasperPrint j = JasperFillManager.fillReport(
                        JasperCompileManager.compileReport(in), params("P_TOTAL_LIBELLES", libelle + "\nTOTAL OM",
                                "P_TOTAL_MONTANTS", "-1 234 567 890\n12 345 678"),
                        new JRBeanCollectionDataSource(new ArrayList<>()));
                List<Float> hauteurs = new ArrayList<>();
                j.getPages().forEach(page -> page.getElements().forEach((JRPrintElement e) -> {
                    if (e instanceof JRPrintText && ((JRPrintText) e).getFullText().contains("\n")) {
                        hauteurs.add(((JRPrintText) e).getTextHeight());
                    }
                }));
                assertEquals(2, hauteurs.size(), libelle);
                assertEquals(hauteurs.get(0), hauteurs.get(1), 0.01f, libelle);
            }
        }
    }
}
