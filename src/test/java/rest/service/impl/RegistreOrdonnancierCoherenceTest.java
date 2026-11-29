package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * Plan du 29/11, point 14 : numero du registre de l'ordonnancier, saisi.
 * <ul>
 * <li>saisie : accepte si et seulement si c'est un entier de 1 a 99 999 999 (espaces autour toleres) ; vide = retrait ;
 * tout le reste refuse avec un motif, sur des milliers de saisies tirees au hasard (graine fixe) ;</li>
 * <li>numero propose : le plus grand + 1 (1 pour un registre vide), toujours libre ;</li>
 * <li>edition PDF : le modele ordonnancier_registre porte les memes champs que l'ancien, plus numeroRegistre, et ses
 * colonnes ne se chevauchent pas et tiennent dans la page (en-tete et detail alignes).</li>
 * </ul>
 */
class RegistreOrdonnancierCoherenceTest {

    @Test
    void saisiesTireesAuHasard() {
        Random r = new Random(20261129L);
        String alphabet = "0123456789 -+.,aZ/";
        int acceptes = 0, refuses = 0, vides = 0;
        for (int i = 0; i < 20000; i++) {
            StringBuilder sb = new StringBuilder();
            int n = r.nextInt(11);
            boolean chiffres = r.nextInt(3) > 0;
            for (int k = 0; k < n; k++) {
                sb.append(chiffres ? (char) ('0' + r.nextInt(10)) : alphabet.charAt(r.nextInt(alphabet.length())));
            }
            String saisie = (r.nextBoolean() ? " " : "") + sb + (r.nextBoolean() ? "  " : "");
            String t = saisie.trim();
            if (t.isEmpty()) {
                assertNull(RegistreOrdonnancier.lireNumero(saisie));
                vides++;
                continue;
            }
            boolean attendu = t.matches("\\d{1,9}") && Long.parseLong(t) >= 1 && Long.parseLong(t) <= 99999999L;
            if (attendu) {
                assertEquals(Integer.valueOf(Integer.parseInt(t)), RegistreOrdonnancier.lireNumero(saisie), saisie);
                acceptes++;
            } else {
                IllegalArgumentException e = assertThrows(IllegalArgumentException.class,
                        () -> RegistreOrdonnancier.lireNumero(saisie), saisie);
                assertTrue(e.getMessage().startsWith("N° du registre : "), e.getMessage());
                refuses++;
            }
        }
        assertTrue(acceptes > 3000 && refuses > 3000 && vides > 100, acceptes + " / " + refuses + " / " + vides);
    }

    @Test
    void bornes() {
        assertEquals(Integer.valueOf(1), RegistreOrdonnancier.lireNumero("1"));
        assertEquals(Integer.valueOf(12), RegistreOrdonnancier.lireNumero(" 0012 "));
        assertEquals(Integer.valueOf(99999999), RegistreOrdonnancier.lireNumero("99999999"));
        for (String x : new String[] { "0", "000", "100000000", "-3", "+3", "1.5", "1 2", "12a" }) {
            assertThrows(IllegalArgumentException.class, () -> RegistreOrdonnancier.lireNumero(x), x);
        }
        assertNull(RegistreOrdonnancier.lireNumero(null));
        assertNull(RegistreOrdonnancier.lireNumero("   "));
    }

    @Test
    void numeroProposeToujoursLibre() {
        Random r = new Random(29112026L);
        for (int i = 0; i < 5000; i++) {
            TreeSet<Integer> pris = new TreeSet<>();
            int nb = r.nextInt(30);
            for (int k = 0; k < nb; k++) {
                pris.add(1 + r.nextInt(500));
            }
            int s = RegistreOrdonnancier.suivant(pris.isEmpty() ? null : pris.last());
            assertTrue(!pris.contains(s) && s >= 1, "propose " + s + " parmi " + pris);
            assertEquals(pris.isEmpty() ? 1 : pris.last() + 1, s);
        }
        assertEquals("N° 7 déjà porté par la vente 0042.", RegistreOrdonnancier.messageConflit(7, "0042"));
        assertEquals("N° 7 déjà porté par la vente supprimée.", RegistreOrdonnancier.messageConflit(7, null));
    }

    private static String lire(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8);
    }

    private static List<int[]> colonnes(String bande, String y, String hauteur) {
        List<int[]> l = new ArrayList<>();
        Matcher m = Pattern.compile("x=\"(\\d+)\" y=\"" + y + "\" width=\"(\\d+)\" height=\"" + hauteur + "\"")
                .matcher(bande);
        while (m.find()) {
            if (!"802".equals(m.group(2))) { // le cadre de l'en-tete, pas une colonne
                l.add(new int[] { Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)) });
            }
        }
        l.sort((a, b) -> a[0] - b[0]);
        return l;
    }

    @Test
    void modelePdf() throws Exception {
        String ancien = lire("src/main/resources/reports/ordonnancier.jrxml");
        String nouveau = lire("src/main/resources/reports/ordonnancier_registre.jrxml");
        TreeSet<String> champsAncien = new TreeSet<>(), champsNouveau = new TreeSet<>();
        Matcher m = Pattern.compile("<field name=\"(\\w+)\"").matcher(ancien);
        while (m.find()) {
            champsAncien.add(m.group(1));
        }
        m = Pattern.compile("<field name=\"(\\w+)\"").matcher(nouveau);
        while (m.find()) {
            champsNouveau.add(m.group(1));
        }
        champsAncien.add("numeroRegistre");
        assertEquals(champsAncien, champsNouveau);
        assertTrue(nouveau.contains("name=\"ordonnancier_registre\""));
        assertTrue(nouveau.contains("$F{numeroRegistre}") && nouveau.contains("N° reg."));
        String entete = nouveau.substring(nouveau.indexOf("<columnHeader>"), nouveau.indexOf("</columnHeader>"));
        String detail = nouveau.substring(nouveau.indexOf("<detail>"), nouveau.indexOf("</detail>"));
        List<int[]> ce = colonnes(entete, "0", "20"), cd = colonnes(detail, "1", "14");
        assertEquals(14, ce.size(), "14 colonnes d'en-tete");
        assertEquals(ce.size(), cd.size());
        for (int i = 0; i < ce.size(); i++) {
            assertEquals(ce.get(i)[0], cd.get(i)[0], "en-tete et detail alignes, colonne " + i);
            assertEquals(ce.get(i)[1], cd.get(i)[1], "meme largeur, colonne " + i);
            if (i > 0) {
                assertTrue(ce.get(i)[0] >= ce.get(i - 1)[0] + ce.get(i - 1)[1], "chevauchement colonne " + i);
            }
        }
        int[] derniere = ce.get(ce.size() - 1);
        assertTrue(derniere[0] + derniere[1] <= 802, "dans la page");
        assertTrue(lire("src/main/resources/reports/etats-references.txt").contains("\nordonnancier_registre"));
        assertTrue(lire("src/main/java/rest/SalesStatsRessource.java").contains("\"ordonnancier_registre\""));
        assertTrue(
                Files.exists(Paths.get("src/main/resources/db/migration/V7.6.43__ordonnancier_numero_registre.sql")));
    }
}
