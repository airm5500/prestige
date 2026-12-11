package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 11/12 : nombre de produits par page du ticket de caisse, parametre KEY_TICKET_PRODUITS_PAR_PAGE (40 par
 * defaut). Regles : un entier de 1 ou plus est pris tel quel (espaces ignores) ; absent, vide, illisible, 0 ou negatif
 * : 40, comme avant. Tirages au hasard, graine fixe.
 */
class ProduitsParPageTicketTest {

    @Test
    void valeurLueOuQuaranteParDefaut() {
        assertEquals(40, GenerateTicketServiceImpl.produitsParPage(null));
        assertEquals(40, GenerateTicketServiceImpl.produitsParPage(""));
        assertEquals(40, GenerateTicketServiceImpl.produitsParPage("  "));
        assertEquals(40, GenerateTicketServiceImpl.produitsParPage("abc"));
        assertEquals(40, GenerateTicketServiceImpl.produitsParPage("12,5"));
        assertEquals(40, GenerateTicketServiceImpl.produitsParPage("0"));
        assertEquals(40, GenerateTicketServiceImpl.produitsParPage("-3"));
        assertEquals(1, GenerateTicketServiceImpl.produitsParPage("1"));
        assertEquals(40, GenerateTicketServiceImpl.produitsParPage("40"));
        assertEquals(25, GenerateTicketServiceImpl.produitsParPage(" 25 "));
        assertEquals(Integer.MAX_VALUE, GenerateTicketServiceImpl.produitsParPage(String.valueOf(Integer.MAX_VALUE)));
        assertEquals(40, GenerateTicketServiceImpl.produitsParPage("2147483648"));
        Random r = new Random(11122026L);
        for (int i = 0; i < 5000; i++) {
            int n = r.nextInt(2001) - 1000;
            assertEquals(n >= 1 ? n : 40, GenerateTicketServiceImpl.produitsParPage(String.valueOf(n)), "valeur " + n);
        }
    }

    /** La valeur se saisit au crayon dans « Gestion des parametrages », jamais en interrupteur, meme a 1. */
    @Test
    void parametreNumeriqueJamaisInterrupteur() {
        org.junit.jupiter.api.Assertions
                .assertTrue(util.ParametresNumeriques.estNumerique(GenerateTicketServiceImpl.CLE_PRODUITS_PAR_PAGE));
    }

    /**
     * Decoupage par produits (lignes de generateData : produit, mentions de promotion et de credit sous le produit,
     * trait et montant total a la fin). Regles verifiees sur 20 000 ventes tirees au hasard (0 a 300 produits, n de 1 a
     * 60) : ceil(P / n) tickets (1 si aucun produit) ; n produits par ticket sauf le dernier, qui en a de 1 a n ; les
     * tickets mis bout a bout redonnent toutes les lignes dans l'ordre ; une mention reste sur le ticket de son produit
     * ; le trait et le total sont sur le dernier ticket ; jamais de ticket sans produit des que la vente en a.
     */
    @Test
    void decoupageParProduits() {
        Random r = new Random(1112026L);
        for (int cas = 0; cas < 20000; cas++) {
            int nbProduits = r.nextInt(5) == 0 ? r.nextInt(3) : r.nextInt(301);
            int n = 1 + r.nextInt(r.nextBoolean() ? 60 : 8);
            List<String> datas = new ArrayList<>();
            List<Integer> produitDeLaLigne = new ArrayList<>();
            for (int p = 0; p < nbProduits; p++) {
                datas.add(" " + (1 + r.nextInt(9)) + "; *;PRODUIT " + p + ";1.000;1.000");
                produitDeLaLigne.add(p);
                int mentions = r.nextInt(6) == 0 ? 1 + r.nextInt(3) : 0;
                for (int m = 0; m < mentions; m++) {
                    datas.add(" ; ;MENTION " + p + "." + m + ";;");
                    produitDeLaLigne.add(p);
                }
            }
            datas.add(";;;;------");
            produitDeLaLigne.add(-1);
            datas.add(";;;;12.500");
            produitDeLaLigne.add(-1);
            int[] bornes = GenerateTicketServiceImpl.bornesPages(datas, n);
            String nom = "cas " + cas + " : " + nbProduits + " produits, n = " + n;
            assertEquals(Math.max(1, (nbProduits + n - 1) / n), bornes.length, nom);
            assertEquals(datas.size(), bornes[bornes.length - 1], nom);
            int debut = 0;
            for (int t = 0; t < bornes.length; t++) {
                org.junit.jupiter.api.Assertions.assertTrue(bornes[t] > debut || (nbProduits == 0 && t == 0), nom);
                long produits = datas.subList(debut, bornes[t]).stream()
                        .filter(GenerateTicketServiceImpl::estLigneProduit).count();
                if (t < bornes.length - 1) {
                    assertEquals(n, produits, nom + ", ticket " + (t + 1));
                } else if (nbProduits > 0) {
                    org.junit.jupiter.api.Assertions.assertTrue(produits >= 1 && produits <= n, nom + ", dernier");
                }
                // une mention est sur le ticket de son produit : la premiere ligne d'un ticket est un produit
                if (t > 0) {
                    org.junit.jupiter.api.Assertions.assertTrue(
                            GenerateTicketServiceImpl.estLigneProduit(datas.get(debut)), nom + ", debut " + (t + 1));
                }
                debut = bornes[t];
            }
            // trait et total sur le dernier ticket
            int dernierDebut = bornes.length > 1 ? bornes[bornes.length - 2] : 0;
            org.junit.jupiter.api.Assertions.assertTrue(dernierDebut <= datas.size() - 2, nom + ", total");
        }
    }
}
