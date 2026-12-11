package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;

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
}
