package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Etape D du plan des sondes (16/12) : coherence du rapport du jour sur des journees tirees au hasard (graine fixe).
 * Regles :
 * <ul>
 * <li>requetes lentes de Payara : par poste, total, duree totale et pire duree = les lignes du jour, une a une ; somme
 * des postes = total ; les lignes d'un autre jour ou illisibles ne comptent pas ;</li>
 * <li>gels : par poste, somme sur les chargements du plus grand du detail et du cumul (regle du script de ramassage) ;
 * un releve vu deux fois ne compte qu'une fois ; causes et origines somment aux gels ; un gel dans une minute de
 * coupure est d'origine « reseau », et lui seul ;</li>
 * <li>coupures : minutes de coupure distinctes = somme des fenetres de coupure, fenetres disjointes et non contigues
 * ;</li>
 * <li>MariaDB et ramasse-miettes : nombre, somme et maximum du jour ; somme par poste client = total ;</li>
 * <li>demarrages : une ligne par demarrage du jour ; jamais un nombre negatif ;</li>
 * <li>rien de nominatif : un texte saisi glisse dans une ligne de la sonde ou dans une requete SQL n'apparait jamais
 * dans le rapport.</li>
 * </ul>
 */
class RapportJourCoherenceTest {

    private static final DateTimeFormatter D = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss");
    private static final String[] CAUSES = { "retour Ajax", "grille", "mise en page", "controleur", "hors ExtJS", "",
            "bizarre" };
    private static final String SECRET = "DUPONTMARIE";

    private static String hms(LocalTime t) {
        return t.format(DateTimeFormatter.ofPattern("HH:mm:ss"));
    }

    @Test
    void journeesTireesAuHasard() {
        Random h = new Random(20261216L);
        LocalDate jour = LocalDate.of(2026, 12, 15);
        for (int essai = 0; essai < 2000; essai++) {
            RapportJour.Sources s = new RapportJour.Sources();
            String[] postes = new String[1 + h.nextInt(5)];
            for (int i = 0; i < postes.length; i++) {
                postes[i] = new String[] { "caisse1", "CAISSE2", "serveur", "cmd1", "PC-COMPTABLE",
                        "auto-ab12cd34" }[i];
            }
            s.machine = h.nextBoolean() ? postes[0] : "SERVEURHP";

            // ---------- garde : coupures et demarrages
            Set<String> minutesCoupure = new TreeSet<>();
            int demarrages = 0;
            LocalTime t = LocalTime.of(6, 0).plusMinutes(h.nextInt(60));
            boolean enCoupure = false;
            while (t.isBefore(LocalTime.of(23, 0)) && t.isAfter(LocalTime.of(5, 0))) {
                if (h.nextInt(20) == 0) {
                    enCoupure = !enCoupure;
                }
                JSONObject g = new JSONObject().put("date", jour.atTime(t).format(D)).put("type", "mesure")
                        .put("cpuMachine", h.nextInt(100)).put("ramLibreMo", h.nextInt(8000))
                        .put("disqueLibreMo", h.nextInt(90000)).put("disqueEcritureMs", h.nextDouble() * 30)
                        .put("base", enCoupure ? "coupure" : "ok").put("gcPauses", h.nextInt(5))
                        .put("gcMs", h.nextInt(80));
                if (enCoupure) {
                    minutesCoupure.add(t.toString().substring(0, 5));
                }
                s.garde.add(g.toString());
                if (h.nextInt(200) == 0) {
                    s.garde.add(new JSONObject().put("date", jour.atTime(t).format(D)).put("type", "arret").toString());
                    boolean redeploiement = h.nextBoolean();
                    s.garde.add(new JSONObject().put("date", jour.atTime(t.plusSeconds(30)).format(D))
                            .put("type", "demarrage").put("redeploiement", redeploiement).toString());
                    /* un redeploiement sans redemarrage n'est pas un redemarrage (retour de Codex du 16/12) */
                    if (!redeploiement) {
                        demarrages++;
                    }
                }
                t = t.plusMinutes(1);
            }
            /* une ligne d'un autre jour et une illisible : ignorees */
            s.garde.add(new JSONObject().put("date", jour.minusDays(1).atTime(10, 0).format(D)).put("type", "mesure")
                    .put("base", "coupure").toString());
            s.garde.add("{pas du json");

            // ---------- requetes lentes de Payara
            Map<String, long[]> attenduLentes = new HashMap<>();
            int nLentes = h.nextInt(40);
            long totalMs = 0, pire = 0;
            for (int i = 0; i < nLentes; i++) {
                String p = postes[h.nextInt(postes.length)];
                long ms = 1000 + h.nextInt(h.nextInt(10) == 0 ? 120_000 : 5000);
                LocalDateTime d = jour.atTime(LocalTime.ofSecondOfDay(6 * 3600 + h.nextInt(16 * 3600)));
                s.requetesLentes.add(new JSONObject().put("date", d.format(D)).put("methode", "POST")
                        .put("route", "api/v1/vente/net/{id}").put("ms", ms).put("statut", 200)
                        .put("utilisateur", "CAISSIERE").put("poste", p).put("sondeId", "abcd-" + i).toString());
                long[] a = attenduLentes.computeIfAbsent(p.toLowerCase(), k -> new long[3]);
                a[0]++;
                a[1] += ms;
                a[2] = Math.max(a[2], ms);
                totalMs += ms;
                pire = Math.max(pire, ms);
            }
            s.requetesLentes.add(new JSONObject().put("date", jour.plusDays(1).atTime(0, 1).format(D)).put("ms", 9999)
                    .put("poste", postes[0]).toString());

            // ---------- sonde
            Map<String, Long> attenduGels = new HashMap<>();
            List<String[]> gelsDetailles = new ArrayList<>();
            for (String p : postes) {
                int chargements = h.nextInt(4);
                long gelsPoste = 0;
                for (int c = 0; c < chargements; c++) {
                    String ch = "ch" + c + Math.abs(p.hashCode() % 10000);
                    int releves = 1 + h.nextInt(6);
                    long detail = 0, cumul = 0, cumulMax = 0;
                    for (int seq = 1; seq <= releves; seq++) {
                        JSONArray gels = new JSONArray();
                        int n = h.nextInt(4);
                        LocalTime base = LocalTime.ofSecondOfDay(7 * 3600 + h.nextInt(14 * 3600));
                        for (int g = 0; g < n; g++) {
                            boolean veille = h.nextInt(10) == 0, demarrage = h.nextInt(6) == 0;
                            long duree = veille ? 30_001 + h.nextInt(100_000) : 1050 + h.nextInt(28_000);
                            String cause = CAUSES[h.nextInt(CAUSES.length)];
                            LocalTime hg = base.plusSeconds(g * 7L);
                            gels.put(new JSONObject().put("heure", hms(hg)).put("dureeMs", duree)
                                    .put("moment", demarrage ? "demarrage" : "travail").put("cause", cause)
                                    .put("ecran", "vente").put("champ", SECRET));
                            if (!veille && !demarrage) {
                                detail++;
                                gelsDetailles.add(new String[] { p, hms(hg) });
                            }
                        }
                        cumul += n + (h.nextInt(8) == 0 ? h.nextInt(3) : 0);
                        cumulMax = Math.max(cumulMax, cumul);
                        JSONObject l = new JSONObject().put("date", jour.atTime(base).format(D)).put("poste", p)
                                .put("onglet", "ong" + Math.abs(p.hashCode() % 100000)).put("sequence", seq)
                                .put("chargement",
                                        new JSONObject().put("id", ch).put("numero", c).put("heure", "07:00:00"))
                                .put("gels", gels)
                                .put("cumul", new JSONObject().put("gels", h.nextInt(5) == 0 ? 0 : cumul))
                                .put("texteSaisi", SECRET);
                        s.sonde.add(l.toString());
                        if (h.nextInt(10) == 0) {
                            /* meme releve recu deux fois (copie, nouvel envoi) : compte une seule fois */
                            s.sonde.add(l.toString());
                        }
                    }
                    /* reference : comptee independamment du code */
                    long cumulGarde = 0;
                    for (String x : s.sonde) {
                        JSONObject o = new JSONObject(x);
                        if (o.optString("poste").equals(p)
                                && o.getJSONObject("chargement").optString("id").equals(ch)) {
                            cumulGarde = Math.max(cumulGarde, o.getJSONObject("cumul").optLong("gels"));
                        }
                    }
                    gelsPoste += Math.max(detail, cumulGarde);
                }
                if (chargements > 0) {
                    attenduGels.put(p.toLowerCase(), gelsPoste);
                }
            }
            s.sonde.add("{\"plafond\":20971520}");

            // ---------- MariaDB et ramasse-miettes
            int nBase = h.nextInt(15);
            double totalS = 0;
            for (int i = 0; i < nBase; i++) {
                RapportJour.RequeteBase r = new RapportJour.RequeteBase();
                r.debut = jour.atTime(LocalTime.ofSecondOfDay(h.nextInt(86400)));
                r.dureeS = 1 + h.nextDouble() * 6;
                r.client = h.nextBoolean() ? postes[h.nextInt(postes.length)] : "192.168.1.9";
                r.nature = "SELECT t_preenregistrement";
                s.mariadb.add(r);
                totalS += r.dureeS;
            }
            RapportJour.RequeteBase hier = new RapportJour.RequeteBase();
            hier.debut = jour.minusDays(1).atTime(23, 59);
            hier.dureeS = 50;
            s.mariadb.add(hier);
            int nPauses = h.nextInt(60), notables = 0;
            double gcTotal = 0;
            for (int i = 0; i < nPauses; i++) {
                RapportJour.Pause p = new RapportJour.Pause();
                p.quand = jour.atTime(LocalTime.ofSecondOfDay(h.nextInt(86400)));
                p.ms = h.nextInt(5) == 0 ? 100 + h.nextDouble() * 900 : h.nextDouble() * 99.9;
                p.type = "Young";
                s.pauses.add(p);
                gcTotal += p.ms;
                notables += p.ms >= RapportJour.PAUSE_NOTABLE_MS ? 1 : 0;
            }
            s.postesConnus.addAll(Arrays.asList("caisse9", postes[0]));

            JSONObject r = RapportJour.construire(jour, s, jour.atTime(23, 59));
            String texte = r.toString();
            assertFalse(texte.contains(SECRET), "texte saisi dans le rapport");

            // ---------- requetes lentes
            JSONObject rl = r.getJSONObject("requetesLentes");
            assertEquals(nLentes, rl.getInt("total"));
            assertEquals(totalMs, rl.getLong("totalMs"));
            assertEquals(pire, rl.getLong("pireMs"));
            assertEquals(Math.min(nLentes, RapportJour.MAX_LISTE), rl.getJSONArray("liste").length());
            long somme = 0, sommeMs = 0, sommeGels = 0;
            JSONArray tp = r.getJSONArray("postes");
            Set<String> vus = new HashSet<>();
            for (int i = 0; i < tp.length(); i++) {
                JSONObject p = tp.getJSONObject(i);
                assertTrue(vus.add(p.getString("poste").toLowerCase()), "poste en double : " + p);
                long[] a = attenduLentes.getOrDefault(p.getString("poste").toLowerCase(), new long[3]);
                assertEquals(a[0], p.getLong("requetesLentes"), p.toString());
                assertEquals(a[1], p.getLong("requetesLentesMs"));
                assertEquals(a[2], p.getLong("requetesLentesPireMs"));
                somme += p.getLong("requetesLentes");
                sommeMs += p.getLong("requetesLentesMs");
                // gels
                assertEquals((long) attenduGels.getOrDefault(p.getString("poste").toLowerCase(), 0L), p.getLong("gels"),
                        "gels de " + p.getString("poste") + " (essai " + essai + ")");
                long causes = 0, origines = 0;
                for (String k : p.getJSONObject("causes").keySet()) {
                    assertTrue(p.getJSONObject("causes").getLong(k) >= 0);
                    causes += p.getJSONObject("causes").getLong(k);
                }
                for (String k : p.getJSONObject("origines").keySet()) {
                    assertTrue(p.getJSONObject("origines").getLong(k) >= 0);
                    origines += p.getJSONObject("origines").getLong(k);
                }
                assertEquals(p.getLong("gels"), causes, "causes de " + p);
                assertEquals(p.getLong("gels"), origines, "origines de " + p);
                sommeGels += p.getLong("gels");
                for (String k : p.keySet()) {
                    Object v = p.get(k);
                    if (v instanceof Number) {
                        assertTrue(((Number) v).doubleValue() >= 0, k + " negatif");
                    }
                }
                boolean ici = p.getString("poste").equalsIgnoreCase(s.machine);
                assertEquals(ici, p.getBoolean("payara"));
                assertEquals(ici ? minutesCoupure.size() : 0, p.getInt("minutesCoupure"));
                assertEquals(ici ? notables : 0, p.getInt("pausesNotables"));
            }
            assertTrue(vus.contains(s.machine.toLowerCase()), "le poste du Payara a sa ligne");
            assertEquals(nLentes, somme);
            assertEquals(totalMs, sommeMs);
            JSONObject tot = r.getJSONObject("totaux");
            assertEquals(nLentes, tot.getLong("requetesLentes"));
            assertEquals(sommeGels, tot.getLong("gels"));

            // ---------- gels detailles et leur origine
            JSONArray gl = r.getJSONArray("gels");
            assertEquals(Math.min(gelsDetailles.size(), RapportJour.MAX_LISTE), gl.length());
            for (int i = 0; i < gl.length(); i++) {
                JSONObject g = gl.getJSONObject(i);
                boolean coupure = minutesCoupure.contains(g.getString("heure").substring(0, 5));
                assertEquals(coupure, "reseau".equals(g.getString("origine")), g.toString());
                assertTrue(RapportJour.ORIGINES.contains(g.getString("origine")));
            }

            // ---------- coupures
            assertEquals(minutesCoupure.size(), r.getInt("minutesCoupure"));
            JSONArray cp = r.getJSONArray("coupures");
            int sommeMinutes = 0;
            LocalTime fin = null;
            for (int i = 0; i < cp.length(); i++) {
                JSONObject c = cp.getJSONObject(i);
                LocalTime d = LocalTime.parse(c.getString("debutMinute")),
                        f = LocalTime.parse(c.getString("finMinute"));
                assertEquals(c.getInt("minutes"), (int) java.time.Duration.between(d, f).toMinutes() + 1);
                if (fin != null) {
                    assertTrue(d.isAfter(fin.plusMinutes(1)), "fenetres contigues ou chevauchantes");
                }
                fin = f;
                sommeMinutes += c.getInt("minutes");
            }
            assertEquals(minutesCoupure.size(), sommeMinutes);

            // ---------- MariaDB, ramasse-miettes, demarrages
            JSONObject m = r.getJSONObject("mariadb");
            assertEquals(nBase, m.getInt("total"));
            assertEquals(RapportJour.arrondi(totalS, 3), m.getDouble("totalS"), 0.01);
            long parClient = 0;
            for (int i = 0; i < m.getJSONArray("parClient").length(); i++) {
                parClient += m.getJSONArray("parClient").getJSONObject(i).getLong("n");
            }
            assertEquals(nBase, parClient);
            JSONObject gc = r.getJSONObject("ramasseMiettes");
            assertEquals(nPauses, gc.getInt("pauses"));
            assertEquals(notables, gc.getInt("notables"));
            assertEquals(RapportJour.arrondi(gcTotal, 1), gc.getDouble("totalMs"), 0.2);
            assertEquals(demarrages, tot.getInt("redemarrages"));
            assertTrue(r.getJSONArray("postesSansReleve").toList().contains("caisse9"));
        }
    }

    @Test
    void lignesDuJournalDuRamasseMiettes() {
        ZoneId z = ZoneOffset.UTC;
        RapportJour.Pause p = RapportJour.pause(
                "[2026-12-15T11:27:27.123+0000][123456.789s] GC(812) Pause Full (System.gc()) 612M->402M(3072M) 774.123ms",
                z);
        assertNotNull(p);
        assertEquals(LocalDateTime.of(2026, 12, 15, 11, 27, 27), p.quand);
        assertEquals(774.123, p.ms, 0.001);
        assertEquals("Full (System.gc())", p.type);
        p = RapportJour.pause("[2026-12-15T09:13:46.001+0100] GC(9) Pause Remark 900M->880M(3072M) 462,5ms", z);
        assertEquals(LocalDateTime.of(2026, 12, 15, 8, 13, 46), p.quand, "heure ramenee au fuseau du poste");
        assertEquals(462.5, p.ms, 0.001);
        assertEquals("Remark", p.type);
        p = RapportJour.pause(
                "[2026-12-15T10:00:00.000+0000][1.0s] GC(10) Pause Young (Normal) (G1 Evacuation Pause) 50M->10M(3072M) 6.2ms",
                z);
        assertEquals("Young", p.type);
        assertNull(RapportJour.pause("[2026-12-15T10:00:00.000+0000] GC(10) Concurrent Mark Cycle 120.0ms", z));
        assertNull(RapportJour.pause("[2026-12-15T10:00:00.000+0000] Using G1", z));
        assertNull(RapportJour.pause(null, z));
    }

    @Test
    void journalDesRequetesLentesDeMariadbSansLeTexte() {
        ZoneId z = ZoneOffset.UTC;
        long ts = LocalDateTime.of(2026, 12, 15, 11, 48, 3).toEpochSecond(ZoneOffset.UTC);
        List<String> l = Arrays.asList("/usr/sbin/mariadbd, Version: 10.8.5-MariaDB-log. started with:",
                "# Time: 261215 11:48:03", "# User@Host: root[root] @ CAISSE4 [192.168.1.54]",
                "# Thread_id: 1234  Schema: laborex  QC_hit: No",
                "# Query_time: 5.512345  Lock_time: 0.000123  Rows_sent: 10  Rows_examined: 1280000",
                "# Rows_affected: 0  Bytes_sent: 1234", "use laborex;", "SET timestamp=" + ts + ";",
                "SELECT d.* FROM t_preenregistrement_detail d JOIN t_client c ON c.id = d.client",
                "WHERE c.str_FIRST_NAME = '" + SECRET + "';", "# User@Host: root[root] @  [192.168.1.81]",
                "# Query_time: 2.0  Lock_time: 1.5  Rows_sent: 0  Rows_examined: 3", "SET timestamp=" + (ts + 60) + ";",
                "UPDATE `laborex`.`t_rappel_habitude` SET x = 1;", "# User@Host: root[root] @ localhost []",
                "# Query_time: 9.0  Lock_time: 0  Rows_sent: 0  Rows_examined: 0",
                "SET timestamp=" + (ts - 86400) + ";", "SELECT 1 FROM t_hier;",
                "# User@Host: root[root] @ localhost []",
                "# Query_time: 1.1  Lock_time: 0  Rows_sent: 0  Rows_examined: 0", "SET timestamp=" + (ts + 120) + ";",
                "# administrator command: Quit;");
        List<RapportJour.RequeteBase> r = RapportJour.lireJournalMariadb(l, LocalDate.of(2026, 12, 15), z);
        assertEquals(2, r.size(), "requete de la veille et commande d'administration ecartees");
        assertEquals("CAISSE4", r.get(0).client);
        assertEquals(5.512345, r.get(0).dureeS, 1e-6);
        assertEquals(1_280_000L, r.get(0).lignesExaminees);
        assertEquals("SELECT t_preenregistrement_detail", r.get(0).nature);
        assertEquals("192.168.1.81", r.get(1).client, "sans nom de poste : l'adresse");
        assertEquals("UPDATE t_rappel_habitude", r.get(1).nature);
        assertEquals(LocalDateTime.of(2026, 12, 15, 11, 49, 3), r.get(1).debut);
        RapportJour.Sources s = new RapportJour.Sources();
        s.mariadb = r;
        assertFalse(
                RapportJour.construire(LocalDate.of(2026, 12, 15), s, LocalDateTime.now()).toString().contains(SECRET));
        assertEquals("autre", RapportJour.nature("DUPONT"));
    }

    @Test
    void htmlEchappeEtLisible() {
        JSONObject r = RapportJour.construire(LocalDate.of(2026, 12, 15), new RapportJour.Sources(),
                LocalDateTime.now());
        r.getJSONArray("postes").put(new JSONObject().put("poste", "<script>alert(1)</script>"));
        String h = RapportJourHtml.html(Arrays.asList(r), "SERVEUR&1");
        assertFalse(h.contains("<script>"));
        assertTrue(h.contains("&lt;script&gt;"));
        assertTrue(h.contains("SERVEUR&amp;1"));
        assertTrue(h.contains("2026-12-15"));
    }
}
