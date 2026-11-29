package rest.report;

import commonTasks.dto.FamilleArticleStatDTO;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import net.sf.jasperreports.engine.JRBand;
import net.sf.jasperreports.engine.JRElement;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JRPrintPage;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.data.JRBeanCollectionDataSource;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 2 : panier moyen par famille (statistique famille).
 *
 * Regles verifiees, graine fixe :
 * <ul>
 * <li>panier = montant net TTC / nombre de ventes, arrondi a l'unite (demi vers le haut) ; 0 sans vente ; jamais
 * negatif pour un montant positif ; jamais plus grand que le montant ;</li>
 * <li>sur des ventes tirees au hasard (un ticket porte une ou plusieurs familles) : somme des montants des familles =
 * montant total ; le nombre de ventes du total compte chaque ticket une fois, il ne depasse jamais la somme des
 * familles et lui est egal si aucun ticket ne melange deux familles ; panier du total = total / ventes du total ;</li>
 * <li>etats PDF (jour et periode) : les colonnes « Nb ventes » et « Panier moyen » sont remplies, ligne par ligne, avec
 * les valeurs de l'ecran, et le total avec celles du resume ; aucune colonne ne deborde de la page ni ne chevauche sa
 * voisine.</li>
 * </ul>
 */
public class FamilleArticlePanierCoherenceTest {

    private static final long GRAINE = 20261129L;

    @Test
    public void panierMoyenRespecteSesRegles() {
        Random r = new Random(GRAINE);
        assertEquals(0, FamilleArticleStatDTO.panierMoyen(0, 0));
        assertEquals(0, FamilleArticleStatDTO.panierMoyen(15000, 0), "sans vente, pas de panier");
        assertEquals(0, FamilleArticleStatDTO.panierMoyen(0, 7));
        assertEquals(3, FamilleArticleStatDTO.panierMoyen(5, 2), "2,5 arrondi vers le haut");
        assertEquals(1, FamilleArticleStatDTO.panierMoyen(4, 3), "1,33 arrondi vers le bas");
        assertEquals(5000, FamilleArticleStatDTO.panierMoyen(5000, 1), "une seule vente : le montant");
        for (int i = 0; i < 20000; i++) {
            long m = r.nextInt(4) == 0 ? r.nextInt(100) : (long) r.nextInt(Integer.MAX_VALUE) * (1 + r.nextInt(50));
            long v = r.nextInt(5) == 0 ? 0 : 1 + r.nextInt(r.nextBoolean() ? 10 : 100000);
            long p = FamilleArticleStatDTO.panierMoyen(m, v);
            if (v == 0) {
                assertEquals(0, p);
                continue;
            }
            long ecart = m - p * v; // reste de l'arrondi
            assertTrue(2 * Math.abs(ecart) <= v, "arrondi a l'unite la plus proche : " + m + "/" + v + " -> " + p);
            assertTrue(2 * ecart != v, "un demi s'arrondit vers le haut : " + m + "/" + v + " -> " + p);
            assertTrue(p >= 0 && p <= m, "panier entre 0 et le montant : " + m + "/" + v + " -> " + p);
        }
    }

    @Test
    public void totalCompteChaqueTicketUneFois() {
        Random r = new Random(GRAINE + 1);
        for (int essai = 0; essai < 2000; essai++) {
            int nbFamilles = 1 + r.nextInt(8), nbTickets = r.nextInt(60);
            boolean melange = r.nextBoolean();
            long[] montant = new long[nbFamilles];
            List<Set<Integer>> ticketsParFamille = new ArrayList<>();
            for (int f = 0; f < nbFamilles; f++) {
                ticketsParFamille.add(new HashSet<>());
            }
            long total = 0;
            boolean unTicketMelange = false;
            for (int t = 0; t < nbTickets; t++) {
                int lignes = melange ? 1 + r.nextInt(5) : 1 + r.nextInt(3);
                int familleUnique = r.nextInt(nbFamilles);
                Set<Integer> familles = new HashSet<>();
                for (int l = 0; l < lignes; l++) {
                    int f = melange ? r.nextInt(nbFamilles) : familleUnique;
                    long net = (1 + r.nextInt(3)) * (long) (50 + r.nextInt(40000)); // quantite x prix
                    montant[f] += net;
                    total += net;
                    ticketsParFamille.get(f).add(t);
                    familles.add(f);
                }
                unTicketMelange |= familles.size() > 1;
            }
            long somme = 0, sommeVentes = 0;
            for (int f = 0; f < nbFamilles; f++) {
                long ventes = ticketsParFamille.get(f).size();
                long panier = FamilleArticleStatDTO.panierMoyen(montant[f], ventes);
                assertTrue(ventes == 0 ? panier == 0 && montant[f] == 0 : panier > 0 && panier <= montant[f]);
                somme += montant[f];
                sommeVentes += ventes;
            }
            assertEquals(total, somme, "somme des familles = total");
            long ventesTotal = nbTickets;
            assertTrue(ventesTotal <= sommeVentes, "un ticket a plusieurs familles compte dans chacune");
            assertEquals(!unTicketMelange, ventesTotal == sommeVentes,
                    "egalite si et seulement si aucun ticket ne melange deux familles");
            long panierTotal = FamilleArticleStatDTO.panierMoyen(total, ventesTotal);
            assertEquals(ventesTotal == 0 ? 0 : Math.round((double) total / ventesTotal), panierTotal,
                    "panier du total = total / ventes du total");
        }
    }

    private static JasperReport compiler(String nom) throws Exception {
        try (InputStream in = FamilleArticlePanierCoherenceTest.class
                .getResourceAsStream("/reports/" + nom + ".jrxml")) {
            assertNotNull(in, "modele absent du war : " + nom);
            return JasperCompileManager.compileReport(in);
        }
    }

    private static String chiffres(String t) {
        return t == null ? "" : t.replaceAll("[^0-9-]", "");
    }

    private static void verifierEtat(String nom) throws Exception {
        JasperReport rapport = compiler(nom);
        /* colonnes de la ligne de detail : dans la page, sans chevauchement */
        int largeur = rapport.getPageWidth() - rapport.getLeftMargin() - rapport.getRightMargin();
        for (JRBand bande : rapport.getDetailSection().getBands()) {
            List<int[]> cases = new ArrayList<>();
            for (JRElement e : bande.getElements()) {
                assertTrue(e.getX() >= 0 && e.getX() + e.getWidth() <= largeur,
                        nom + " : case hors page en x=" + e.getX());
                if (e.getY() == 0) {
                    cases.add(new int[] { e.getX(), e.getX() + e.getWidth() });
                }
            }
            cases.sort((a, b) -> a[0] - b[0]);
            for (int i = 1; i < cases.size(); i++) {
                assertTrue(cases.get(i)[0] >= cases.get(i - 1)[1],
                        nom + " : colonnes qui se chevauchent en x=" + cases.get(i)[0]);
            }
        }
        Random r = new Random(GRAINE + nom.length());
        for (int essai = 0; essai < 40; essai++) {
            List<FamilleArticleStatDTO> lignes = new ArrayList<>();
            int n = 1 + r.nextInt(12);
            long ttc = 0;
            Set<Long> ventesDistinctes = new HashSet<>();
            for (int i = 0; i < n; i++) {
                long brut = 1000 + r.nextInt(r.nextBoolean() ? 50000 : 90000000);
                long remise = r.nextInt(5) == 0 ? brut / (2 + r.nextInt(9)) : 0;
                long tva = r.nextBoolean() ? 0 : (brut - remise) / 6;
                long achat = (brut - remise - tva) * (40 + r.nextInt(50)) / 100;
                FamilleArticleStatDTO x = new FamilleArticleStatDTO(String.format("%02d", i),
                        "FAMILLE " + i
                                + (r.nextInt(4) == 0 ? " AU LIBELLE TRES LONG POUR LA CASE DE LA DESIGNATION" : ""),
                        brut, achat, tva, remise, "F" + i);
                /* nombres de ventes distincts d'une ligne a l'autre : chaque valeur se retrouve sans ambiguite */
                long ventes;
                do {
                    ventes = 1 + r.nextInt(r.nextBoolean() ? 9 : 40000);
                } while (!ventesDistinctes.add(ventes));
                x.setNombreVentes(ventes);
                x.setPanierMoyen(FamilleArticleStatDTO.panierMoyen(x.getMontantTTC(), ventes));
                ttc += x.getMontantTTC();
                lignes.add(x);
            }
            long ventesTotal = 1 + r.nextInt(50000);
            long panierTotal = FamilleArticleStatDTO.panierMoyen(ttc, ventesTotal);
            Map<String, Object> p = new HashMap<>();
            p.put("P_H_INSTITUTION", "PHARMACIE TEST");
            p.put("P_H_CLT_INFOS", "STATISTIQUES FAMILLES ARTICLES");
            p.put("montantTTC", ttc);
            p.put("montantHT", 0L);
            p.put("montantAchat", 0L);
            p.put("montantMarge", 0L);
            p.put("pourcentageMarge", 0L);
            p.put("pourcentageTH", 100L);
            p.put("nombreVentes", ventesTotal);
            p.put("panierMoyen", panierTotal);
            JasperPrint impression = JasperFillManager.fillReport(rapport, p, new JRBeanCollectionDataSource(lignes));
            /* textes rendus, par ligne (meme ordonnee) */
            Map<Integer, List<JRPrintText>> parLigne = new HashMap<>();
            int page = 0;
            for (JRPrintPage pg : impression.getPages()) {
                for (JRPrintElement e : pg.getElements()) {
                    if (e instanceof JRPrintText) {
                        parLigne.computeIfAbsent(page * 10000 + e.getY(), k -> new ArrayList<>()).add((JRPrintText) e);
                    }
                }
                page++;
            }
            int colVentes = -1, colPanier = -1;
            for (List<JRPrintText> l : parLigne.values()) {
                for (JRPrintText t : l) {
                    if ("Nb ventes".equals(t.getFullText())) {
                        colVentes = t.getX();
                    } else if ("Panier moyen".equals(t.getFullText())) {
                        colPanier = t.getX();
                    }
                }
            }
            assertTrue(colVentes >= 0 && colPanier > colVentes, nom + " : en-tetes Nb ventes puis Panier moyen");
            for (FamilleArticleStatDTO x : lignes) {
                List<JRPrintText> ligne = null;
                for (List<JRPrintText> l : parLigne.values()) {
                    if (l.stream().anyMatch(t -> x.getLibelle().equals(t.getFullText()))) {
                        ligne = l;
                    }
                }
                assertNotNull(ligne, nom + " : ligne absente " + x.getLibelle());
                final int cv = colVentes, cp = colPanier;
                assertEquals(
                        String.valueOf(x.getNombreVentes()), chiffres(ligne.stream().filter(t -> t.getX() == cv)
                                .findFirst().map(JRPrintText::getFullText).orElse(null)),
                        nom + " : ventes de " + x.getCode());
                assertEquals(
                        String.valueOf(x.getPanierMoyen()), chiffres(ligne.stream().filter(t -> t.getX() == cp)
                                .findFirst().map(JRPrintText::getFullText).orElse(null)),
                        nom + " : panier de " + x.getCode());
                assertEquals(String.valueOf(x.getMontantTTC()),
                        chiffres(ligne.stream()
                                .filter(t -> t.getX() < cv
                                        && chiffres(t.getFullText()).equals(String.valueOf(x.getMontantTTC())))
                                .findFirst().map(JRPrintText::getFullText).orElse(null)),
                        nom + " : montant de " + x.getCode());
            }
            List<JRPrintText> totalLigne = null;
            for (List<JRPrintText> l : parLigne.values()) {
                if (l.stream().anyMatch(t -> "TOTAL".equals(t.getFullText()))) {
                    totalLigne = l;
                }
            }
            assertNotNull(totalLigne, nom + " : ligne TOTAL");
            final int cv = colVentes, cp = colPanier;
            assertEquals(String.valueOf(ventesTotal), chiffres(totalLigne.stream().filter(t -> t.getX() == cv)
                    .findFirst().map(JRPrintText::getFullText).orElse(null)), nom + " : ventes du total");
            assertEquals(String.valueOf(panierTotal), chiffres(totalLigne.stream().filter(t -> t.getX() == cp)
                    .findFirst().map(JRPrintText::getFullText).orElse(null)), nom + " : panier du total");
        }
    }

    @Test
    public void etatDuJourRempliLigneParLigne() throws Exception {
        verifierEtat("rp_statfamilleart_panier");
    }

    @Test
    public void etatDeLaPeriodeRempliLigneParLigne() throws Exception {
        verifierEtat("rp_statfamilleart_periode_panier");
    }
}
