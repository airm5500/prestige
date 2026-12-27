package rest.report;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.stream.Collectors;
import net.sf.jasperreports.engine.JRField;
import net.sf.jasperreports.engine.JRParameter;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JRPrintRectangle;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.data.JRBeanCollectionDataSource;
import net.sf.jasperreports.engine.type.ModeEnum;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Suite du plan du 27/12, point 2 : les nouveaux etats de liste. Pour chacun : toutes les donnees recues sont
 * imprimees, une fois par ligne au moins ; aucun texte n'est coupe ; les totaux sont ceux des lignes ; aucun fond fonce
 * (economie d'encre) ; une liste vide donne quand meme une page. {@code -Dediteur.sortie=dossier} garde les PDF.
 */
class EtatsListes2712JrxmlTest {

    private static final String LONG = "GEL HYDROALCOOLIQUE FLACON POMPE 500 ML USAGE EXTERIEUR";

    private static String net(String t) {
        return t.replace('\u00a0', ' ').replace('\u202f', ' ');
    }

    private static String f(long n) {
        return net(String.format(Locale.FRANCE, "%,d", n));
    }

    private static Map<String, Object> parametres(JasperReport r) {
        Map<String, Object> p = new HashMap<>();
        for (JRParameter x : r.getParameters()) {
            if (!x.isSystemDefined()) {
                p.put(x.getName(),
                        x.getValueClass() == Boolean.class ? (Object) Boolean.TRUE : x.getName().substring(2));
            }
        }
        p.put("P_BARE_CODE", null);
        for (String t : new String[] { "P_TVA_TAUX", "P_TVA_HT", "P_TVA_MONTANT", "P_TVA_TTC" }) {
            p.computeIfPresent(t, (k, v) -> "0\n9\n18");
        }
        for (String t : new String[] { "P_MODES", "P_MONTANTS" }) {
            p.computeIfPresent(t, (k, v) -> "1\n2\n3\n4\n5\n6\n7");
        }
        p.computeIfPresent("P_CRITERES", (k, v) -> "Période du 01/12/2026 au 27/12/2026\nRayon : ANTALGIQUES");
        p.put(JRParameter.REPORT_LOCALE, Locale.FRANCE);
        return FormatsEditions.avec(p);
    }

    private static Object valeur(String nom, int i, Random h) {
        switch (nom) {
        case "libelle":
        case "designation":
        case "nom":
        case "strNAME":
            return i % 9 == 0 ? LONG + " " + i : "PRODUIT " + i;
        case "heure":
        case "lastHour":
            return String.format("%02d:%02d", h.nextInt(24), h.nextInt(60));
        case "date":
        case "dateEntree":
        case "lastDate":
        case "dtCREATED":
            return String.format("%02d/12/2026", 1 + h.nextInt(28));
        case "dateHeure":
            return "27/12/2026 10:4" + h.nextInt(10);
        case "dateJour":
            return "27/12";
        case "touche":
            return h.nextBoolean() ? "Oui" : "Non";
        case "tableau":
            return "II";
        case "grossiste":
            return "LABOREX";
        case "etat":
            return new String[] { "Traitée", "Échec", "Sans objet" }[h.nextInt(3)];
        case "motif":
            return "MOTIF " + i;
        case "matricule":
            return "MAT-ASSURE-" + (1000000 + i);
        case "telephone":
            return "07 00 00 00 " + (10 + i % 90);
        case "sens":
            return "Réserve vers rayon";
        case "emplacement":
            return "R" + i % 40;
        case "ticketNum":
            return "LOT" + (10000 + i);
        default:
            return nom.substring(0, Math.min(3, nom.length())).toUpperCase() + (1000 + i);
        }
    }

    private static List<String> textes(String etat, JasperPrint j) {
        List<String> t = new ArrayList<>();
        j.getPages().forEach(page -> page.getElements().forEach((JRPrintElement e) -> {
            if (e.getModeValue() == ModeEnum.OPAQUE) {
                java.awt.Color c = e.getBackcolor();
                assertTrue(c.getRed() > 230 && c.getGreen() > 235 && c.getBlue() > 240, etat + " : fond trop fonce " + c
                        + " (" + (e instanceof JRPrintRectangle ? "cadre" : "texte") + ")");
            }
            if (e instanceof JRPrintText) {
                JRPrintText x = (JRPrintText) e;
                assertTrue(x.getTextTruncateIndex() == null, etat + " : texte coupe « " + x.getFullText() + " »");
                t.add(net(x.getFullText()));
            }
        }));
        return t;
    }

    @ParameterizedTest
    @ValueSource(strings = { "rp_suggestion_reappro_2", "rp_suggestion_reserve_2", "rp_suggestion_compte_rendu_2",
            "rp_reserve_apres_entree_2", "rp_articles_invendus_2", "rp_saisie_perimes_2", "rp_proforma_2",
            "rp_proforma_facture_2", "rp_inventaire_comptage_2", "rp_inventaire_resultat_2", "rp_inventaire_filtre_2",
            "rp_liste_client_2", "rp_liste_tierspayant_2", "rp_fiche_article_2", "rp_retour_fournisseur_2",
            "rp_liste_caisse_2", "rp_liste_bordereaux_2", "rp_ventes_depots_2" })
    void toutEstImprime(String etat) throws Exception {
        JasperReport r;
        try (InputStream in = getClass().getResourceAsStream("/reports/" + etat + ".jrxml")) {
            assertNotNull(in, etat + " absent des ressources");
            r = JasperCompileManager.compileReport(in);
        }
        /* sans ce reglage, Jasper coupe le texte sans le dire */
        r.setProperty("net.sf.jasperreports.print.keep.full.text", "true");
        Random h = new Random(etat.hashCode());
        String groupe = r.getGroups() == null || r.getGroups().length == 0 ? "" : r.getGroups()[0].getName();
        List<Map<String, Object>> l = new ArrayList<>();
        for (int i = 0; i < 90; i++) {
            Map<String, Object> m = new HashMap<>();
            for (JRField c : r.getFields()) {
                String n = c.getName();
                if (Number.class.isAssignableFrom(c.getValueClass())) {
                    m.put(n, n.startsWith("quantite") || n.startsWith("stock") || n.equals("intQUANTITY")
                            || n.equals("compte") || n.equals("initial")
                                    ? h.nextInt(12)
                                    : h.nextInt(9) == 0 ? 0
                                            : n.contains("aux") || n.contains("Tva") && !n.startsWith("montant")
                                                    || n.equals("tva") ? 18 : 5 * h.nextInt(19999));
                } else if (n
                        .matches("filterId|filterLibelle|rubriqueId|rubriqueCode|rubrique|type|operateurId|groupeId|"
                                + "groupeLibelle|depot|gerant|lgPREENREGISTREMENTID")
                        || n.equals("operateur") && groupe.equals("operateur")) {
                    m.put(n, n.substring(0, 3).toUpperCase() + " " + i / 23);
                } else {
                    m.put(n, valeur(n, i, h));
                }
            }
            l.add(m);
        }
        Map<String, Object> p = parametres(r);
        JasperPrint j = JasperFillManager.fillReport(r, p, new JRBeanCollectionDataSource(l));
        String sortie = System.getProperty("editions.sortie");
        if (sortie != null) {
            JasperExportManager.exportReportToPdfFile(j, new File(sortie, etat + ".pdf").getPath());
        }
        List<String> t = textes(etat, j);
        String tout = String.join("\u0001", t);
        /* champs qui ne servent qu'aux regroupements et aux calculs */
        String muets = "filterId|rubriqueId|operateurId|groupeId|initial|compte|paf";
        for (JRField c : r.getFields()) {
            String n = c.getName();
            /* les anciens resultats d'inventaire n'impriment pas le fournisseur */
            if (n.matches(muets) || n.equals("grossiste") && etat.contains("resultat")
                    || n.equals("prixVente") && etat.contains("filtre")) {
                continue;
            }
            for (Map<String, Object> m : l) {
                Object v = m.get(n);
                String attendu = v instanceof Number ? f(((Number) v).longValue()) : String.valueOf(v);
                assertTrue(tout.contains(attendu) || tout.contains(attendu.toUpperCase()),
                        etat + " : " + n + " = « " + attendu + " » absent");
            }
        }
        for (Map.Entry<String, Object> e : p.entrySet()) {
            if (e.getKey().startsWith("P_") && e.getValue() instanceof String) {
                for (String v : String.valueOf(e.getValue()).split("\n")) {
                    assertTrue(tout.contains(v), etat + " : parametre " + e.getKey() + " absent");
                }
            }
        }
        totaux(etat, l, t);
        /* liste vide : une page, sans « null » */
        JasperPrint vide = JasperFillManager.fillReport(r, parametres(r),
                new JRBeanCollectionDataSource(new ArrayList<>()));
        assertEquals(1, vide.getPages().size(), etat + " vide");
        assertTrue(textes(etat, vide).stream().noneMatch(x -> x.contains("null")), etat + " vide : « null » imprime");
        assertTrue(t.stream().noneMatch(x -> x.contains("null")), etat + " : « null » imprime");
    }

    /** Sans le droit de voir le stock machine : ni ecart, ni total d'ecart (un total nul serait un faux resultat). */
    @org.junit.jupiter.api.Test
    void articlesAlertesSansDroitSansTotalEcart() throws Exception {
        JasperReport r;
        try (InputStream in = getClass().getResourceAsStream("/reports/rp_inventaire_resultat_2.jrxml")) {
            r = JasperCompileManager.compileReport(in);
        }
        Map<String, Object> m = new HashMap<>();
        m.put("cip", "1000001");
        m.put("libelle", "PRODUIT 1");
        m.put("rubriqueId", "1");
        m.put("rubrique", "RAYON");
        m.put("prixVente", 1000);
        m.put("prixAchat", 700);
        m.put("initial", 80);
        m.put("compte", 80);
        for (String libelle : new String[] { "", "Écart" }) {
            Map<String, Object> p = parametres(r);
            p.put("P_LIB_ECART", libelle);
            List<String> t = textes("rp_inventaire_resultat_2",
                    JasperFillManager.fillReport(r, p, new JRBeanCollectionDataSource(List.of(m))));
            assertEquals(libelle.isEmpty() ? 0 : 4,
                    t.stream().filter(x -> x.toLowerCase().contains("écart") && !x.equals("Écart")).count()
                            + (libelle.isEmpty() ? 0 : 1),
                    "libelle « " + libelle + " » : " + t);
            assertEquals(!libelle.isEmpty(), t.contains("0"), "total nul imprime : " + t);
        }
    }

    private static long somme(List<Map<String, Object>> l, String... produit) {
        long s = 0;
        for (Map<String, Object> m : l) {
            long v = 1;
            for (String c : produit) {
                v *= ((Number) m.get(c)).longValue();
            }
            s += v;
        }
        return s;
    }

    private static void totaux(String etat, List<Map<String, Object>> l, List<String> t) {
        List<Long> attendus = new ArrayList<>();
        switch (etat) {
        case "rp_suggestion_reappro_2":
        case "rp_retour_fournisseur_2":
            attendus.add(somme(l, "prixAchat", "quantite"));
            attendus.add(somme(l, "prixVente", "quantite"));
            attendus.add(somme(l, "quantite"));
            attendus.add(90L);
            break;
        case "rp_suggestion_reserve_2":
            attendus.add(somme(l, "proposee"));
            attendus.add(somme(l, "retenue"));
            break;
        case "rp_suggestion_compte_rendu_2":
            attendus.add(somme(l, "deplacee"));
            attendus.add(l.stream().filter(m -> "Traitée".equals(m.get("etat"))).count());
            attendus.add(l.stream().filter(m -> "Échec".equals(m.get("etat"))).count());
            break;
        case "rp_articles_invendus_2":
            attendus.add(somme(l, "prixAchat", "stock"));
            attendus.add(somme(l, "prixVente", "stock"));
            break;
        case "rp_saisie_perimes_2":
            attendus.add(somme(l, "montantAchat"));
            attendus.add(somme(l, "intPRICE"));
            attendus.add(somme(l, "intPRICE") - somme(l, "montantAchat"));
            attendus.add(somme(l, "intQUANTITY"));
            break;
        case "rp_inventaire_comptage_2":
            attendus.add(somme(l, "prixVente", "compte"));
            attendus.add(somme(l, "prixAchat", "compte"));
            break;
        case "rp_inventaire_resultat_2":
            attendus.add(somme(l, "prixVente", "compte"));
            attendus.add(somme(l, "prixAchat", "compte"));
            attendus.add(somme(l, "prixVente", "compte") - somme(l, "prixVente", "initial"));
            attendus.add(somme(l, "prixAchat", "compte") - somme(l, "prixAchat", "initial"));
            break;
        case "rp_liste_tierspayant_2":
            attendus.add(somme(l, "clients"));
            break;
        case "rp_fiche_article_2":
            attendus.add(somme(l, "prixVente"));
            attendus.add(somme(l, "prixAchat"));
            break;
        case "rp_liste_caisse_2":
            /* totaux par operateur : la somme des quatre blocs */
            for (int g = 0; g < 4; g++) {
                String op = "OPE " + g;
                List<Map<String, Object>> bloc = l.stream().filter(m -> op.equals(m.get("operateurId")))
                        .collect(Collectors.toList());
                attendus.add(somme(bloc, "espece"));
                attendus.add(somme(bloc, "mobile"));
                attendus.add(somme(bloc, "montantCredit"));
            }
            break;
        case "rp_liste_bordereaux_2":
            attendus.add(somme(l, "bons"));
            attendus.add(somme(l, "montant"));
            break;
        case "rp_ventes_depots_2":
            attendus.add(somme(l, "montant"));
            break;
        default:
            break;
        }
        for (Long a : attendus) {
            assertTrue(t.contains(f(a)), etat + " : total " + f(a) + " absent");
        }
    }
}
