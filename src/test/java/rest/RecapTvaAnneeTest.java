package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;

/** Annee du recap TVA : controle de saisie de l'API. */
class RecapTvaAnneeTest {

    @Test
    void anneeControlee() {
        int courante = LocalDate.now().getYear();
        assertEquals(courante, StatistiqueTvaRessource.anneeValide(null));
        assertEquals(courante, StatistiqueTvaRessource.anneeValide(" "));
        assertEquals(2024, StatistiqueTvaRessource.anneeValide(" 2024 "));
        assertNull(StatistiqueTvaRessource.anneeValide("1999"));
        assertNull(StatistiqueTvaRessource.anneeValide(String.valueOf(courante + 1)));
        assertNull(StatistiqueTvaRessource.anneeValide("2024-01"));
    }
}
