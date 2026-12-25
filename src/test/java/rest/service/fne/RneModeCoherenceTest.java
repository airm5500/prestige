package rest.service.fne;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Date;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Ticket RNE et mode de la FNE (25/12), sur des milliers de cas tires au hasard (graine fixe) : une vente certifiee en
 * Production ne repart jamais ; une vente certifiee en Test repart seulement en Production ; un recu de Test dit deux
 * fois qu'il est sans valeur fiscale, un recu de Production jamais.
 */
public class RneModeCoherenceTest {

    private static final String[] STATUTS = { null, "NON_CERTIFIE", "SANS_OBJET", "CERTIFIE", "AVOIR_CERTIFIE",
            "AVOIR_ECHEC" };
    private static final String[] MODES = { null, "PRODUCTION", "TEST" };

    @Test
    public void renvoiSelonLeMode() {
        Random r = new Random(251226);
        for (int i = 0; i < 5000; i++) {
            String statut = STATUTS[r.nextInt(STATUTS.length)];
            String ligne = MODES[r.nextInt(3)];
            String actif = MODES[r.nextInt(3)];
            boolean deja = RneVenteService.dejaCertifiee(statut, ligne, actif);
            String cas = statut + " " + ligne + " -> " + actif;
            boolean certifiee = statut != null && (statut.equals("CERTIFIE") || statut.startsWith("AVOIR"));
            if (!certifiee) {
                assertFalse(deja, cas);
            } else if (!"TEST".equals(ligne)) {
                assertTrue(deja, cas);
            } else {
                assertEquals(!"PRODUCTION".equals(actif), deja, cas);
            }
        }
    }

    @Test
    public void mentionDuRecu() {
        Random r = new Random(77);
        for (int i = 0; i < 2000; i++) {
            RneRecu.Donnees d = new RneRecu.Donnees();
            d.certifie = r.nextBoolean();
            d.duplicata = r.nextBoolean();
            d.test = r.nextBoolean();
            d.montant = r.nextInt(500000);
            d.date = new Date(0);
            List<RneRecu.Ligne> l = RneRecu.lignes(d);
            assertEquals(d.test ? 2 : 0, l.stream().filter(x -> x.texte.equals(RneRecu.MENTION_TEST)).count());
            if (d.test) {
                assertEquals(RneRecu.MENTION_TEST, l.get(0).texte);
            }
        }
    }
}
