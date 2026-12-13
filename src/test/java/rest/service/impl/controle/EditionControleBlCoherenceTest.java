package rest.service.impl.controle;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;
import rest.report.pdf.TableauPdf;

/**
 * Retour du 12/12 (point 3) : edition de controle par BL. Des milliers d'editions tirees au hasard (graine fixe), de 1
 * a 6 bons de 0 a 40 lignes (quantite 0, comptage superieur ou inferieur au stock, lignes controlees ou non), et les
 * regles :
 * <ul>
 * <li>une section par bon, dans l'ordre demande, titre = reference du bon ; total general seulement a partir de 2 bons
 * ;</li>
 * <li>chaque section : les lignes du bon dans l'ordre, puis une ligne de total ; ecart = comptage - stock ligne a ligne
 * ;</li>
 * <li>total d'un bon = somme de ses lignes ; total general = somme des totaux des bons ; controlees &lt;= lignes.</li>
 * </ul>
 */
class EditionControleBlCoherenceTest {

    private static final long GRAINE = 20261212L;

    private static int entier(String s) {
        return Integer.parseInt(s.trim());
    }

    @Test
    void sectionsEtTotauxSurDesEditionsAuHasard() {
        Random r = new Random(GRAINE);
        for (int k = 0; k < 3000; k++) {
            int nbBons = 1 + r.nextInt(6);
            List<EditionControleBl.Bon> bons = new ArrayList<>();
            for (int b = 0; b < nbBons; b++) {
                EditionControleBl.Bon bon = new EditionControleBl.Bon("BL" + k + "-" + b, b % 2 == 0 ? "GROSSISTE" : "",
                        b % 3 == 0 ? "" : "0" + (1 + b) + "/12/2026");
                int n = r.nextInt(41);
                for (int i = 0; i < n; i++) {
                    int stock = r.nextInt(4) == 0 ? 0 : r.nextInt(60);
                    int comptage = r.nextInt(3) == 0 ? stock : r.nextInt(60);
                    bon.lignes.add(new EditionControleBl.Ligne(String.valueOf(1000 + i), "P" + i, 1 + r.nextInt(9000),
                            1 + r.nextInt(12000), stock, comptage, r.nextBoolean(), "", ""));
                }
                bons.add(bon);
            }
            List<TableauPdf.Section> sections = EditionControleBl.sections(bons);
            String cas = "edition " + k;
            assertEquals(nbBons + (nbBons > 1 ? 1 : 0), sections.size(), cas);
            EditionControleBl.Totaux general = EditionControleBl.totalGeneral(bons);
            int lignesG = 0, ecartG = 0;
            long valeurG = 0;
            for (int b = 0; b < nbBons; b++) {
                EditionControleBl.Bon bon = bons.get(b);
                TableauPdf.Section s = sections.get(b);
                assertTrue(s.titre.startsWith("BL N° " + bon.reference), cas + " titre " + s.titre);
                assertEquals(bon.lignes.size() + 1, s.lignes.size(), cas);
                int ecartBon = 0, stockBon = 0, comptageBon = 0, controlees = 0;
                long valeurBon = 0;
                for (int i = 0; i < bon.lignes.size(); i++) {
                    EditionControleBl.Ligne l = bon.lignes.get(i);
                    String[] c = s.lignes.get(i);
                    assertEquals(l.cip, c[0], cas);
                    assertEquals(entier(c[5]) - entier(c[4]), entier(c[6]), cas + " ecart ligne " + i);
                    assertEquals(l.controle ? "Oui" : "Non", c[7], cas);
                    ecartBon += entier(c[6]);
                    stockBon += entier(c[4]);
                    comptageBon += entier(c[5]);
                    controlees += l.controle ? 1 : 0;
                    valeurBon += l.prixAchat * l.ecart();
                }
                String[] total = s.lignes.get(bon.lignes.size());
                assertTrue(total[1].startsWith("Total BL " + bon.reference + " (" + bon.lignes.size() + " ligne"), cas);
                assertEquals(stockBon, entier(total[4]), cas);
                assertEquals(comptageBon, entier(total[5]), cas);
                assertEquals(ecartBon, entier(total[6]), cas);
                assertEquals(comptageBon - stockBon, ecartBon, cas);
                EditionControleBl.Totaux t = EditionControleBl.totaux(bon);
                assertEquals(controlees, t.controlees, cas);
                assertTrue(t.controlees <= t.lignes, cas);
                assertEquals(valeurBon, t.valeurEcartAchat, cas);
                lignesG += bon.lignes.size();
                ecartG += ecartBon;
                valeurG += valeurBon;
            }
            assertEquals(lignesG, general.lignes, cas);
            assertEquals(ecartG, general.ecart, cas);
            assertEquals(valeurG, general.valeurEcartAchat, cas);
            if (nbBons > 1) {
                String[] g = sections.get(nbBons).lignes.get(0);
                assertEquals(lignesG, entier(g[0]), cas);
                assertEquals(ecartG, entier(g[4]), cas);
            }
        }
    }
}
