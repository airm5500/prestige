package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import org.junit.jupiter.api.Test;

/**
 * Demande du 01/12 (avis client) : l'adresse par defaut de la page et de l'affiche reprend TOUS les telephones de la
 * fiche officine (str_PHONE puis str_AUTRESPHONES), plus seulement le premier ; un texte saisi identique au texte par
 * defaut est garde vide (il suit alors la fiche officine).
 */
class AvisAdresseOfficineCoherenceTest {

    @Test
    void deuxNumerosDeLaFiche() {
        assertEquals("BP 771 YAMOUSSOUKRO — Tél. 2724361166 / 0708091011",
                AvisClientService.adresseOfficine("BP 771 YAMOUSSOUKRO", "2724361166", "0708091011"));
        assertEquals("BP 771 — Tél. 27 24 36 11 66 / 07 08 09 10 11 / 05 01 02 03 04",
                AvisClientService.adresseOfficine(" BP 771 ", "27 24 36 11 66", "07 08 09 10 11;05 01 02 03 04"));
        assertEquals("Tél. 2724361166", AvisClientService.adresseOfficine("", "2724361166", null));
        assertEquals("BP 771", AvisClientService.adresseOfficine("BP 771", "", ""));
        assertEquals("", AvisClientService.adresseOfficine(null, null, null));
        assertEquals("BP 1 — Tél. 01 / 02", AvisClientService.adresseOfficine("BP 1", "01", "02;01, 02"),
                "doublons écartés");
    }

    @Test
    void texteIdentiqueAuDefautGardeVide() {
        assertEquals("", AvisClientService.texteAffiche("Votre avis nous intéresse", 80, "Votre avis nous intéresse"));
        assertEquals("",
                AvisClientService.texteAffiche("  Votre avis   nous intéresse ", 80, "Votre avis nous intéresse"));
        assertEquals("Votre avis compte",
                AvisClientService.texteAffiche(" Votre avis compte ", 80, "Votre avis nous intéresse"));
        assertEquals("", AvisClientService.texteAffiche("", 80, "x"));
        assertEquals("", AvisClientService.texteAffiche(null, 80, "x"));
        assertEquals("ab", AvisClientService.texteAffiche("ab\ncd", 2, "x"), "une ligne, longueur bornée");
    }

    /**
     * 5 000 fiches tirees au hasard (graine fixe) : chaque numero distinct present une fois, dans l'ordre de la fiche.
     */
    @Test
    void cinqMilleFiches() {
        Random r = new Random(1_2026L);
        String[] seps = { ";", ",", "/", "|", " ; " };
        for (int i = 0; i < 5_000; i++) {
            List<String> nums = new ArrayList<>();
            int n = r.nextInt(5);
            for (int k = 0; k < n; k++) {
                nums.add(String.format("%02d %02d %02d %02d %02d", r.nextInt(100), r.nextInt(100), r.nextInt(100),
                        r.nextInt(100), r.nextInt(100)));
            }
            String premier = nums.isEmpty() ? "" : nums.get(0);
            StringBuilder autres = new StringBuilder();
            for (int k = 1; k < nums.size(); k++) {
                autres.append(k == 1 ? "" : seps[r.nextInt(seps.length)]).append(nums.get(k));
            }
            String postale = r.nextBoolean() ? "BP " + r.nextInt(9999) + " ABIDJAN" : "";
            String a = AvisClientService.adresseOfficine(postale, premier, autres.toString());
            List<String> distincts = new ArrayList<>();
            for (String x : nums) {
                if (!distincts.contains(x)) {
                    distincts.add(x);
                }
            }
            int pos = -1;
            for (String x : distincts) {
                int p = a.indexOf(x);
                assertTrue(p > pos, "cas " + i + " : " + x + " absent ou désordonné dans " + a);
                assertEquals(p, a.lastIndexOf(x), "cas " + i + " : " + x + " en double");
                pos = p;
            }
            assertEquals(!distincts.isEmpty(), a.contains("Tél. "), "cas " + i);
            assertTrue(a.startsWith(postale), "cas " + i);
            assertFalse(a.startsWith(" — ") || a.endsWith(" — "), "cas " + i);
        }
    }
}
