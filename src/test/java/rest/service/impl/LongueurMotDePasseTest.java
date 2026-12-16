package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Retour du 15/12 : longueur minimale des mots de passe parametrable (KEY_MDP_LONGUEUR_MIN). Coherence : valeur lue
 * toujours dans [4, 64] (8 sinon), refus de l'ecran des parametres exactement quand la lecture retombe sur le defaut
 * faute de valeur valide, et la regle du mot de passe provisoire suit la longueur donnee.
 */
public class LongueurMotDePasseTest {

    @Test
    public void valeursDuParametre() {
        assertEquals(8, LongueurMotDePasse.valeur(null));
        assertEquals(8, LongueurMotDePasse.valeur(""));
        assertEquals(8, LongueurMotDePasse.valeur("abc"));
        assertEquals(8, LongueurMotDePasse.valeur("3"), "sous la borne");
        assertEquals(8, LongueurMotDePasse.valeur("65"), "au-dessus de la borne");
        assertEquals(8, LongueurMotDePasse.valeur("-5"));
        assertEquals(8, LongueurMotDePasse.valeur("10.5"));
        assertEquals(4, LongueurMotDePasse.valeur("4"));
        assertEquals(12, LongueurMotDePasse.valeur(" 12 "));
        assertEquals(64, LongueurMotDePasse.valeur("64"));
        assertEquals(8, LongueurMotDePasse.valeur("0008"), "quatre chiffres refuses");
        assertNull(LongueurMotDePasse.refusParametre("12"));
        assertNotNull(LongueurMotDePasse.refusParametre("0"));
        assertNotNull(LongueurMotDePasse.refusParametre("douze"));
        assertNotNull(LongueurMotDePasse.refusParametre(null));
    }

    @Test
    public void reglesAvecUneAutreLongueur() {
        assertNotNull(MotDePasseProvisoire.refus("dici", "provisoire1", "Nouveau-26", 12), "10 caracteres pour 12");
        assertNull(MotDePasseProvisoire.refus("dici", "provisoire1", "Nouveau-2026", 12), "12 : la borne");
        assertNull(MotDePasseProvisoire.refus("dici", "provisoire1", "abcd", 4), "4 : la borne");
        assertNotNull(MotDePasseProvisoire.refus("dici", "provisoire1", "abc", 4));
        assertNotNull(MotDePasseProvisoire.refus("dici", "provisoire1", " abc ", 4), "espaces ne comptent pas");
        assertTrue(MotDePasseProvisoire.refus("dici", "provisoire1", "court", 12).contains("12"),
                "le message donne la longueur en vigueur");
        assertTrue(LongueurMotDePasse.tropCourt(null, 4));
        assertFalse(LongueurMotDePasse.tropCourt("1234", 4));
    }

    /** Milliers de cas tires au hasard, graine fixe : parametre (valide ou non) puis mot de passe autour du seuil. */
    @Test
    public void tirageAuHasard() {
        Random r = new Random(20261215L);
        String alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_!@ ";
        String[] invalides = { "", " ", "abc", "-1", "0", "3", "65", "100", "999", "1e1", "8.0", "huit", null };
        int acceptes = 0, horsBornes = 0;
        for (int i = 0; i < 20000; i++) {
            String brut;
            int attenduLongueur;
            if (r.nextInt(5) == 0) {
                brut = invalides[r.nextInt(invalides.length)];
                attenduLongueur = 8;
                horsBornes++;
                assertNotNull(LongueurMotDePasse.refusParametre(brut), "valeur refusee " + brut);
            } else {
                attenduLongueur = 4 + r.nextInt(61);
                brut = (r.nextBoolean() ? " " : "") + attenduLongueur;
                assertNull(LongueurMotDePasse.refusParametre(brut), "valeur acceptee " + brut);
            }
            int longueur = LongueurMotDePasse.valeur(brut);
            assertEquals(attenduLongueur, longueur, "cas " + i);
            assertTrue(longueur >= LongueurMotDePasse.MIN && longueur <= LongueurMotDePasse.MAX);

            StringBuilder b = new StringBuilder();
            int n = Math.max(0, longueur - 3 + r.nextInt(7));
            for (int k = 0; k < n; k++) {
                b.append(alphabet.charAt(r.nextInt(alphabet.length())));
            }
            String mdp = b.toString();
            assertEquals(mdp.length() < longueur, LongueurMotDePasse.tropCourt(mdp, longueur), "cas " + i);
            boolean attendu = mdp.trim().length() >= longueur && !mdp.equals("provisoire1")
                    && !mdp.trim().equalsIgnoreCase("dici");
            assertEquals(attendu, MotDePasseProvisoire.refus("dici", "provisoire1", mdp, longueur) == null, "cas " + i);
            acceptes += attendu ? 1 : 0;
        }
        assertTrue(acceptes > 2000 && acceptes < 18000, "jeu varie : " + acceptes);
        assertTrue(horsBornes > 2000, "valeurs invalides tirees : " + horsBornes);
    }
}
