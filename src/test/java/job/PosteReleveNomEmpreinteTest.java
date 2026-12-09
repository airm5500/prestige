package job;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

/**
 * Demande du 09/12, point 4 : la ligne d'un poste dans « Stabilite du serveur ».
 * <ul>
 * <li>le releve du poste ne s'ecrit jamais sous « ? » : le surveillant releve le poste a chaque battement, meme quand
 * son demarrage n'a pas abouti (base absente, surveillant desactive) ; la ligne « ? » vue dans la copie de capitale
 * (07/12) laissait la vraie ligne du poste sur son ancien etat ;</li>
 * <li>l'empreinte de la machine ne change pas avec son nom, ne revele pas l'identifiant brut, et se lit dans la sortie
 * de « reg query ».</li>
 * </ul>
 */
class PosteReleveNomEmpreinteTest {

    @Test
    void nomDuPosteJamaisPointDInterrogationAvantLeDemarrage() {
        SupportWatchdog w = new SupportWatchdog(); /* demarrage jamais passe : ni base ni session */
        String h = w.getHote();
        assertNotEquals("?", h);
        assertFalse(h.trim().isEmpty());
        assertEquals(PosteLocal.nomReseau(), h);
    }

    @Test
    void empreinteStableSansIdentifiantBrut() {
        String id = "6C4A1F2E-0D3B-4B5A-9E8F-1234567890AB";
        String e = PosteLocal.empreinte(id);
        assertEquals(32, e.length());
        assertTrue(e.matches("[0-9a-f]{32}"), e);
        assertEquals(e, PosteLocal.empreinte(id.toLowerCase()), "casse sans effet");
        assertEquals(e, PosteLocal.empreinte("  " + id + " "), "espaces sans effet");
        assertFalse(e.contains("6c4a1f2e"), "identifiant brut jamais garde");
        assertNotEquals(e, PosteLocal.empreinte("6C4A1F2E-0D3B-4B5A-9E8F-1234567890AC"));
        assertEquals("", PosteLocal.empreinte(""));
        assertEquals("", PosteLocal.empreinte(null));
    }

    @Test
    void guidLuDansLaSortieDeRegQuery() {
        String sortie = "\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography\r\n"
                + "    MachineGuid    REG_SZ    6c4a1f2e-0d3b-4b5a-9e8f-1234567890ab\r\n\r\n";
        assertEquals("6c4a1f2e-0d3b-4b5a-9e8f-1234567890ab", PosteLocal.guid(sortie));
        assertEquals("", PosteLocal.guid("ERREUR : le système n'a pas trouvé la clé"));
        assertEquals("", PosteLocal.guid(null));
    }

    @Test
    void empreinteDeCettemachineConstante() {
        String a = PosteLocal.empreinteMachine();
        assertEquals(a, PosteLocal.empreinteMachine());
        if (System.getProperty("os.name", "").toLowerCase().contains("windows")) {
            assertEquals(32, a.length(), "MachineGuid lisible sans droits d'administrateur");
        }
    }
}
