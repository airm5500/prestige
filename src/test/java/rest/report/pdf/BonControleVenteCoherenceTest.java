package rest.report.pdf;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.lowagie.text.pdf.PdfReader;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Plan du 21/12, points 1, 2 et 3 : bon de controle d'une vente non validee et numeros « Page x / y ». Regles verifiees
 * sur des ventes tirees au hasard (graine fixe) : total = somme des lignes, nombre de pages suffisant et croissant,
 * edition possible quels que soient les textes.
 */
public class BonControleVenteCoherenceTest {

    private static BonControleVentePdf.Vente vente(Random h, int n) {
        BonControleVentePdf.Vente v = new BonControleVentePdf.Vente();
        v.officine = "OFFICINE D'ESSAI";
        v.titre = "BON DE CONTRÔLE - VENTE EN ATTENTE";
        v.reference = "2612" + n;
        v.date = "22/12/2026 03:00";
        v.vendeur = "Vendeur";
        v.imprimePar = "Essai";
        v.destinataireLibelle = "Client";
        v.destinataire = h.nextBoolean() ? "" : "Client <d'essai>";
        v.lignes = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            BonControleVentePdf.Ligne l = new BonControleVentePdf.Ligne();
            l.cip = String.valueOf(1000000 + h.nextInt(8999999));
            l.designation = h.nextInt(6) == 0
                    ? "DÉSIGNATION TRÈS LONGUE QUI PASSE À LA LIGNE DANS SA COLONNE 1000MG/125MG" : "PRODUIT " + i;
            l.quantite = h.nextInt(40);
            l.prix = h.nextInt(60000);
            l.montant = l.prix * l.quantite;
            v.lignes.add(l);
        }
        return v;
    }

    @Test
    public void totauxEgauxALaSommeDesLignes() {
        Random h = new Random(20261221L);
        for (int essai = 0; essai < 5000; essai++) {
            List<BonControleVentePdf.Ligne> l = vente(h, 1 + h.nextInt(60)).lignes;
            long montant = 0, quantite = 0;
            for (BonControleVentePdf.Ligne x : l) {
                montant += x.montant;
                quantite += x.quantite;
            }
            assertEquals(montant, BonControleVentePdf.totalMontant(l));
            assertEquals(quantite, BonControleVentePdf.totalQuantite(l));
        }
    }

    @Test
    public void nombreDePagesCroissant() throws Exception {
        Random h = new Random(7L);
        int avant = 0;
        for (int n : new int[] { 1, 20, 60, 150, 400 }) {
            PdfReader lu = new PdfReader(BonControleVentePdf.construire(vente(h, n)));
            assertTrue(lu.getNumberOfPages() >= avant, n + " lignes : " + lu.getNumberOfPages());
            avant = lu.getNumberOfPages();
            lu.close();
        }
        assertTrue(avant >= 10, "400 lignes sur plusieurs pages");
    }
}
