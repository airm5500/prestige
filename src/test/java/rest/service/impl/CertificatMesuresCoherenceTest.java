package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Demande du 04/12 (certificat de la fiche client) : pour le jour choisi, le certificat porte la DERNIERE mesure du
 * jour de chaque parametre (et de chaque bras pour la tension), jamais une mesure d'un autre jour ; IMC = poids /
 * taille² du jour (arrondi a 0,1) ; titre « tension » des qu'une tension est mesuree ce jour-la. 3 000 jeux tires au
 * hasard (graine fixe) : plusieurs mesures par jour, jours voisins, bras manquants, parametres absents.
 */
class CertificatMesuresCoherenceTest {

    private static final String[][] SIMPLES = { { "POIDS", "Poids", "kg", "1", "50" },
            { "TAILLE", "Taille", "cm", "0", "60" }, { "GLYCEMIE", "Glycémie", "g/L", "2", "20" },
            { "TEMPERATURE", "Température", "°C", "1", "70" },
            { "FREQ_CARDIAQUE", "Fréquence cardiaque", "bpm", "0", "40" } };

    @Test
    void derniereMesureDuJourSeulement() {
        Random r = new Random(20261204L);
        String[] jours = { "2026-12-03", "2026-12-04", "2026-12-05" };
        for (int i = 0; i < 3000; i++) {
            String jour = jours[1];
            List<CertificatMesures.Mesure> mesures = new ArrayList<>();
            Map<String, String> attendu = new HashMap<>();
            Double poids = null, taille = null;
            int n = r.nextInt(14);
            for (int k = 0; k < n; k++) {
                String j = jours[r.nextInt(3)];
                String quand = j + "T" + String.format("09:%02d", k * 4);
                if (r.nextInt(3) == 0) {
                    String cote = new String[] { "D", "G", "" }[r.nextInt(3)];
                    double sys = 100 + r.nextInt(80), dia = 60 + r.nextInt(30);
                    mesures.add(new CertificatMesures.Mesure("TENSION", "Tension artérielle", "mmHg", "tension", 0, 30,
                            sys, dia, cote, quand));
                    if (j.equals(jour)) {
                        attendu.put("T" + cote, (int) sys + "/" + (int) dia + " mmHg");
                    }
                } else {
                    String[] p = SIMPLES[r.nextInt(SIMPLES.length)];
                    int dec = Integer.parseInt(p[3]);
                    double v = Math
                            .round((p[0].equals("TAILLE") ? 140 + r.nextInt(60) : 1 + r.nextInt(120) + r.nextDouble())
                                    * Math.pow(10, dec))
                            / Math.pow(10, dec);
                    mesures.add(new CertificatMesures.Mesure(p[0], p[1], p[2], "simple", dec, Integer.parseInt(p[4]), v,
                            null, "", quand));
                    if (j.equals(jour)) {
                        attendu.put(p[0], CertificatMesures.valeurTexte(v, dec));
                        if (p[0].equals("POIDS")) {
                            poids = v;
                        } else if (p[0].equals("TAILLE")) {
                            taille = v;
                        }
                    }
                }
            }
            JSONObject c = CertificatMesures.construire(mesures, jour);
            String ctx = "jeu " + i;
            assertEquals(attendu.getOrDefault("TD", null),
                    c.isNull("tensionDroite") ? null : c.getString("tensionDroite"), ctx);
            assertEquals(attendu.getOrDefault("TG", null),
                    c.isNull("tensionGauche") ? null : c.getString("tensionGauche"), ctx);
            assertEquals(attendu.getOrDefault("T", null),
                    c.isNull("tensionSansBras") ? null : c.getString("tensionSansBras"), ctx);
            boolean tension = attendu.containsKey("TD") || attendu.containsKey("TG") || attendu.containsKey("T");
            assertEquals(tension ? CertificatMesures.TITRE_TENSION : CertificatMesures.TITRE_PARAMETRES,
                    c.getString("titre"), ctx);
            assertEquals(attendu.containsKey("FREQ_CARDIAQUE") ? attendu.get("FREQ_CARDIAQUE") + " bts/mn" : null,
                    c.isNull("pouls") ? null : c.getString("pouls"), ctx);
            JSONArray lignes = c.getJSONArray("lignes");
            Map<String, String> lus = new HashMap<>();
            int dernierOrdre = -1;
            for (int k = 0; k < lignes.length(); k++) {
                JSONObject l = lignes.getJSONObject(k);
                assertFalse(lus.containsKey(l.getString("code")), ctx + " : une ligne par parametre");
                lus.put(l.getString("code"), l.getString("texte"));
                int ordre = l.getString("code").equals("IMC") ? 1000 : Integer.parseInt(java.util.Arrays.stream(SIMPLES)
                        .filter(s -> s[0].equals(l.getString("code"))).findFirst().get()[4]);
                assertTrue(ordre >= dernierOrdre, ctx + " : ordre des parametres");
                dernierOrdre = ordre;
            }
            for (String code : new String[] { "POIDS", "TAILLE", "GLYCEMIE", "TEMPERATURE" }) {
                assertEquals(attendu.containsKey(code), lus.containsKey(code), ctx + " " + code);
                if (attendu.containsKey(code)) {
                    assertTrue(lus.get(code).startsWith(attendu.get(code)), ctx + " " + code);
                }
            }
            assertFalse(lus.containsKey("FREQ_CARDIAQUE"), ctx + " : le pouls n'est pas une ligne a part");
            Double imc = NormeClinique.imc(poids, taille);
            assertEquals(imc != null, lus.containsKey("IMC"), ctx + " IMC");
            if (imc != null) {
                assertEquals(CertificatMesures.valeurTexte(imc, 1) + " kg/m²", lus.get("IMC"), ctx);
                double m = taille / 100.0;
                assertEquals(Math.round(poids / (m * m) * 10.0) / 10.0, imc, 1e-9);
            }
            boolean aucune = mesures.stream().noneMatch(x -> x.jour().equals(jour));
            assertEquals(aucune, c.getBoolean("vide"), ctx);
        }
    }

    @Test
    void formatFrancais() {
        assertEquals("1,74", CertificatMesures.valeurTexte(1.74, 2));
        assertEquals("83", CertificatMesures.valeurTexte(83, 0));
        assertEquals("70,5", CertificatMesures.valeurTexte(70.5, 1));
    }
}
