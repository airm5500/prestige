package rest.service.impl;

import java.util.Random;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import org.junit.jupiter.api.Test;

/** Demande du 10/12 (compte dici) : regle du nouveau mot de passe choisi a la premiere connexion. */
public class MotDePasseProvisoireTest {

    @Test
    public void reglesDuNouveauMotDePasse() {
        assertNotNull(MotDePasseProvisoire.refus("dici", "provisoire1", null));
        assertNotNull(MotDePasseProvisoire.refus("dici", "provisoire1", "court"));
        assertNotNull(MotDePasseProvisoire.refus("dici", "provisoire1", "       a"), "espaces ne comptent pas");
        assertNotNull(MotDePasseProvisoire.refus("dici", "provisoire1", "provisoire1"), "identique au provisoire");
        assertNotNull(MotDePasseProvisoire.refus("dicidici", "provisoire1", "DICIDICI"), "identique a l'identifiant");
        assertNull(MotDePasseProvisoire.refus("dici", "provisoire1", "Nouveau-2026"));
        assertNull(MotDePasseProvisoire.refus("dici", "provisoire1", "12345678"), "8 caracteres : la borne");
    }

    @Test
    public void tirageAuHasard() {
        Random r = new Random(20261210L);
        String alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_!@ ";
        int acceptes = 0;
        for (int i = 0; i < 5000; i++) {
            StringBuilder b = new StringBuilder();
            int n = r.nextInt(16);
            for (int k = 0; k < n; k++) {
                b.append(alphabet.charAt(r.nextInt(alphabet.length())));
            }
            String nouveau = b.toString(), provisoire = r.nextInt(10) == 0 ? nouveau : "provisoire1";
            boolean attendu = nouveau.trim().length() >= MotDePasseProvisoire.LONGUEUR_MIN
                    && !nouveau.equals(provisoire) && !nouveau.trim().equalsIgnoreCase("dici");
            assertEquals(attendu, MotDePasseProvisoire.refus("dici", provisoire, nouveau) == null, "cas " + i);
            acceptes += attendu ? 1 : 0;
        }
        org.junit.jupiter.api.Assertions.assertTrue(acceptes > 500 && acceptes < 4500, "jeu varie : " + acceptes);
    }
}
