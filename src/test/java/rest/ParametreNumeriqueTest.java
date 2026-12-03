package rest;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

/** Retour du 03/12 : les plafonds du ticket monnaie ne se basculent pas comme un interrupteur, les activations oui. */
class ParametreNumeriqueTest {

    @Test
    void plafondsNumeriquesActivationsBooleennes() {
        assertTrue(ParametreRessource.estNumerique("KEY_TICKET_MONNAIE_PLAFOND"));
        assertTrue(ParametreRessource.estNumerique("KEY_TICKET_MONNAIE_PLAFOND_SESSION"));
        assertTrue(ParametreRessource.estNumerique("KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT"));
        assertFalse(ParametreRessource.estNumerique("KEY_TICKET_MONNAIE_CREATION_ACTIF"));
        assertFalse(ParametreRessource.estNumerique("KEY_TICKET_MONNAIE_UTILISATION_ACTIF"));
        assertFalse(ParametreRessource.estNumerique("KEY_ACTIVATION_PLAFOND_VENTE"));
        assertFalse(ParametreRessource.estNumerique("KEY_CONNEXION_BADGE_PIN"));
        assertFalse(ParametreRessource.estNumerique(null));
        assertFalse(ParametreRessource.estNumerique(""));
    }
}
