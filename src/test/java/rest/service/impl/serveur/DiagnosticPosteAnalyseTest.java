package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.*;

import java.io.File;
import java.nio.file.Files;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

class DiagnosticPosteAnalyseTest {

    private static final String[] TITRES = { "PAYARA", "SYSTEME", "ANTIVIRUS", "RESEAU", "MARIADB LOCALE" };
    private static final String[] MARQUES = { "[ANOMALIE] ", "[A VERIFIER] ", "[INDISPONIBLE] ", "" };
    private static final String[] SECRETS = { "password=Xy7", "  pool propriete Password: abc", "pwd = 1234",
            "jeton=ZZZ", "api_key: k1", "Secret=s" };

    /*
     * Coherence : sur 3000 rapports tires au hasard, anomalies = lignes marquees, parties = titres, aucun secret garde.
     */
    @Test
    void coherenceSurRapportsAuHasard() {
        Random r = new Random(20261212L);
        for (int cas = 0; cas < 3000; cas++) {
            StringBuilder sb = new StringBuilder("﻿Diagnostic Prestige du poste P" + cas + "\r\n");
            int nParties = r.nextInt(6), marquees = 0, secrets = 0, gardees = 1;
            for (int p = 0; p < nParties; p++) {
                sb.append("\r\n=== ").append(TITRES[p % TITRES.length]).append(" ===\r\n");
                int n = r.nextInt(12);
                for (int i = 0; i < n; i++) {
                    if (r.nextInt(8) == 0) {
                        sb.append(SECRETS[r.nextInt(SECRETS.length)]).append("\r\n");
                        secrets++;
                        continue;
                    }
                    String m = MARQUES[r.nextInt(MARQUES.length)];
                    if (!m.isEmpty()) {
                        marquees++;
                    }
                    sb.append(m).append("ligne ").append(p).append('-').append(i)
                            .append(r.nextBoolean() ? "\n" : "\r\n");
                    gardees++;
                }
            }
            JSONObject a = DiagnosticPosteAnalyse.analyser(sb.toString());
            JSONArray parties = a.getJSONArray("parties");
            assertEquals(marquees, a.getJSONArray("anomalies").length(), "cas " + cas);
            assertEquals(secrets, a.getInt("lignesRetirees"), "cas " + cas);
            assertEquals(nParties + 1, parties.length(), "cas " + cas);
            int total = 0;
            for (int i = 0; i < parties.length(); i++) {
                total += parties.getJSONObject(i).getJSONArray("lignes").length();
            }
            assertEquals(gardees, total, "cas " + cas);
            String tout = a.toString() + DiagnosticPosteAnalyse.texteSur(sb.toString());
            for (String s : SECRETS) {
                assertFalse(tout.contains(s.trim()), "secret garde, cas " + cas);
            }
            assertFalse(tout.contains("﻿"));
        }
    }

    @Test
    void bornes() {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < 5000; i++) {
            sb.append("x".repeat(1000)).append('\n');
        }
        JSONObject a = DiagnosticPosteAnalyse.analyser(sb.toString());
        JSONArray l = a.getJSONArray("parties").getJSONObject(0).getJSONArray("lignes");
        assertEquals(DiagnosticPosteAnalyse.MAX_LIGNES, l.length());
        assertEquals(DiagnosticPosteAnalyse.MAX_LONGUEUR, l.getString(0).length());
        assertEquals(0, DiagnosticPosteAnalyse.analyser(null).getJSONArray("parties").length());
        assertEquals(0, DiagnosticPosteAnalyse.analyser("").getJSONArray("anomalies").length());
    }

    @Test
    void anomalieRattacheeASaPartie() {
        JSONObject a = DiagnosticPosteAnalyse
                .analyser("t\n=== RESEAU ===\n[ANOMALIE] Ping 10.0.0.1 : 3 perdus\n=== ANTIVIRUS ===\nok");
        JSONObject x = a.getJSONArray("anomalies").getJSONObject(0);
        assertEquals("RESEAU", x.getString("partie"));
        assertEquals("ANOMALIE", x.getString("nature"));
    }

    @Test
    void dernierRapportEtPurge() throws Exception {
        File d = Files.createTempDirectory("diagposte").toFile();
        long t0 = System.currentTimeMillis();
        for (int i = 0; i < 25; i++) {
            File f = new File(d, "diagnostic-P-" + i + ".txt");
            Files.writeString(f.toPath(), "x" + i);
            f.setLastModified(t0 - 100000L + i * 1000L);
        }
        assertNull(DiagnosticPosteCollecteur.dernier(d, t0 + 10000));
        assertEquals("diagnostic-P-24.txt", DiagnosticPosteCollecteur.dernier(d, t0 - 80000).getName());
        DiagnosticPosteCollecteur.purger(d);
        assertEquals(20, d.listFiles().length);
        assertFalse(new File(d, "diagnostic-P-0.txt").exists());
        assertTrue(new File(d, "diagnostic-P-24.txt").exists());
    }

    /* Retour de Codex : identifiants dans l'adresse JDBC (utilisateur:mot de passe@hote) ou en parametre */
    @Test
    void identifiantsDansLAdresseRetires() {
        String t = "=== PAYARA ===\n  pool propriete url = jdbc:mariadb://root:Sentinelle7@10.0.0.5:3306/laborex\n"
                + "  pool propriete url = jdbc:mysql://10.0.0.5/db?user=x&amp;passwd=Sentinelle8\nok";
        String tout = DiagnosticPosteAnalyse.analyser(t).toString() + DiagnosticPosteAnalyse.texteSur(t);
        assertFalse(tout.contains("Sentinelle7"));
        assertFalse(tout.contains("Sentinelle8"));
        assertTrue(tout.contains("ok"));
    }

    /* Retour de Codex : l'ecran et le fichier telecharge gardent exactement les memes lignes, bornes comprises */
    @Test
    void ecranEgalFichierAuxBornes() {
        Random r = new Random(1212L);
        for (int cas = 0; cas < 200; cas++) {
            StringBuilder sb = new StringBuilder();
            int n = 1500 + r.nextInt(1500);
            for (int i = 0; i < n; i++) {
                if (r.nextInt(10) == 0) {
                    sb.append("x".repeat(395 + r.nextInt(10))).append("password=s\n");
                } else {
                    sb.append("ligne ").append(i).append(" ").append("y".repeat(r.nextInt(500))).append('\n');
                }
            }
            JSONObject a = DiagnosticPosteAnalyse.analyser(sb.toString());
            StringBuilder ecran = new StringBuilder();
            JSONArray parties = a.getJSONArray("parties");
            for (int i = 0; i < parties.length(); i++) {
                JSONArray l = parties.getJSONObject(i).getJSONArray("lignes");
                for (int j = 0; j < l.length(); j++) {
                    ecran.append(l.getString(j)).append("\r\n");
                }
            }
            assertEquals(DiagnosticPosteAnalyse.texteSur(sb.toString()).replaceAll("(?m)^\\s*\\r?\\n", ""),
                    ecran.toString(), "cas " + cas);
        }
    }
}
