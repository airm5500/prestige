package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Random;
import java.util.Set;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;
import rest.service.impl.InventaireServiceImpl;
import rest.service.impl.ReceptionMobileService;

/**
 * Demande 82 des applications (15/12), regles verifiees sur des milliers de cas tires au hasard (graine fixe) :
 * <ul>
 * <li>B : le cumul de quantite est actif pour 1, oui, o, true, vrai, y, yes (casse et espaces ignores), inactif pour
 * toute autre valeur (absente, vide, 0, non, 2, texte) ;</li>
 * <li>A : addition faite par le serveur ; quantite finale = ancienne + saisie si la ligne etait deja comptee, saisie
 * sinon, jamais negative ; la reponse rend id, ajoute, dejaTraite, et la quantite finale seulement avec le droit de
 * voir le deja compte ; mode absent ou « remplacer » = remplacer, « ajouter » = ajouter, tout autre mode refuse ; cle
 * de 16 a 64 caracteres.</li>
 * </ul>
 */
class Demande82CoherenceTest {

    private static final Random R = new Random(82_1512L);
    private static final Set<String> VRAIES = new HashSet<>(Arrays.asList("1", "oui", "o", "true", "vrai", "y", "yes"));

    @Test
    void parametreCumulTolerant() {
        for (String v : VRAIES) {
            assertTrue(ReceptionMobileService.cumulActif(v), v);
            assertTrue(ReceptionMobileService.cumulActif(" " + v.toUpperCase(Locale.ROOT) + " "), v);
        }
        for (String v : new String[] { null, "", " ", "0", "non", "n", "false", "faux", "2", "01", "10", "-1", "ouii",
                "yes!", "o k" }) {
            assertFalse(ReceptionMobileService.cumulActif(v), String.valueOf(v));
        }
        String alphabet = "01oOuUiIyYeEsStTrRvVaAnN -";
        for (int i = 0; i < 20_000; i++) {
            StringBuilder sb = new StringBuilder();
            int n = R.nextInt(7);
            for (int k = 0; k < n; k++) {
                sb.append(alphabet.charAt(R.nextInt(alphabet.length())));
            }
            String v = sb.toString();
            boolean attendu = VRAIES.contains(v.trim().toLowerCase(Locale.ROOT));
            assertEquals(attendu, ReceptionMobileService.cumulActif(v), "[" + v + "]");
        }
    }

    @Test
    void additionParLeServeur() {
        for (int i = 0; i < 20_000; i++) {
            boolean dejaComptee = R.nextBoolean();
            int ancienne = R.nextInt(4) == 0 ? 0 : R.nextInt(5000);
            int saisie = R.nextInt(5) == 0 ? 0 : 1 + R.nextInt(300);
            int finale = InventaireServiceImpl.quantiteApresAjout(dejaComptee, ancienne, saisie);
            assertEquals(dejaComptee ? ancienne + saisie : saisie, finale);
            assertTrue(finale >= 0 && finale >= saisie);
        }
    }

    @Test
    void reponseSelonLeDroit() {
        for (int i = 0; i < 5_000; i++) {
            long id = 1 + R.nextInt(1_000_000);
            int finale = R.nextInt(10_000);
            int ajoute = R.nextInt(300);
            boolean deja = R.nextBoolean();
            boolean voir = R.nextBoolean();
            JSONObject r = InventaireServiceImpl.reponseAjout(id, finale, ajoute, deja, voir);
            assertEquals(1, r.getInt("success"));
            assertEquals(id, r.getLong("id"));
            assertEquals(ajoute, r.getInt("ajoute"));
            assertEquals(deja, r.getBoolean("dejaTraite"));
            assertEquals(voir, r.has("quantite"), r.toString());
            if (voir) {
                assertEquals(finale, r.getInt("quantite"));
            }
            assertFalse(r.has("int_NUMBER") && !voir, r.toString());
        }
    }

    @Test
    void modeEtCle() {
        assertEquals("remplacer", InventaireServiceImpl.modeSaisie(null));
        assertEquals("remplacer", InventaireServiceImpl.modeSaisie(""));
        assertEquals("remplacer", InventaireServiceImpl.modeSaisie("remplacer"));
        assertEquals("ajouter", InventaireServiceImpl.modeSaisie("ajouter"));
        assertEquals("ajouter", InventaireServiceImpl.modeSaisie(" AJOUTER "));
        for (String m : new String[] { "add", "cumul", "ajout", "remplace", "x" }) {
            assertEquals(null, InventaireServiceImpl.modeSaisie(m), m);
        }
        for (int i = 0; i < 5_000; i++) {
            int n = R.nextInt(80);
            StringBuilder sb = new StringBuilder();
            for (int k = 0; k < n; k++) {
                sb.append((char) ('a' + R.nextInt(26)));
            }
            assertEquals(n >= 16 && n <= 64, InventaireServiceImpl.cleValide(sb.toString()), "longueur " + n);
        }
        assertFalse(InventaireServiceImpl.cleValide(null));
        assertFalse(InventaireServiceImpl.cleValide("                    "));
    }
}
