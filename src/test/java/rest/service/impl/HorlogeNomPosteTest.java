package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.json.JSONObject;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import util.horloge.DecisionHorloge;

/**
 * Retours du 07/12, point 4 : chaque caisse a son propre Payara ; la fenetre de blocage nomme le poste qui l'heberge
 * (nom de la machine), au lieu de « serveur ». Nom court seulement : ni domaine, ni adresse, ni caractere etranger.
 */
class HorlogeNomPosteTest {

    @Test
    @DisplayName("Nom de la machine : variable COMPUTERNAME d'abord, sinon le nom d'hôte, en nom court")
    void nomCourt() {
        assertEquals("CAISSE5", HorlogeService.nomPoste("CAISSE5", () -> "autre"));
        assertEquals("caisse5", HorlogeService.nomPoste(null, () -> "caisse5.officine.local"));
        assertEquals("caisse5", HorlogeService.nomPoste("   ", () -> "caisse5"));
        assertEquals("POSTE-2_Bx", HorlogeService.nomPoste("POSTE-2_B<x> é", () -> null),
                "caractères hors lettres, chiffres, - et _ retirés");
        assertEquals(63, HorlogeService.nomPoste(new String(new char[80]).replace('\0', 'A'), () -> null).length());
    }

    @Test
    @DisplayName("Adresse IP ou nom vide : aucun nom (la fenêtre garde « serveur »)")
    void sansNom() {
        assertNull(HorlogeService.nomPoste(null, () -> "192.168.1.5"));
        assertNull(HorlogeService.nomPoste("", () -> ""));
        assertNull(HorlogeService.nomPoste(null, () -> null));
        assertNull(HorlogeService.nomPoste(null, () -> "::1"));
    }

    @Test
    @DisplayName("Blocage : la réponse porte le nom du poste de ce Payara")
    void blocage() {
        DecisionHorloge.Entree e = new DecisionHorloge.Entree();
        e.maintenantMs = 1_800_000_000_000L;
        e.estimationMs = e.maintenantMs + 12 * 3_600_000L;
        DecisionHorloge.Resultat r = DecisionHorloge.decider(e);
        assertTrue(r.bloque, "horloge reculée de 12 h : bloquée");
        JSONObject b = HorlogeService.blocage(new HorlogeVeille.Instantane(r, e.maintenantMs));
        assertEquals(HorlogeService.nomPoste(), b.optString("poste", null));
        assertTrue(b.getString("poste").matches("[A-Za-z0-9_-]{1,63}"), b.toString());
    }
}
