package rest.service.impl.serveur;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.Test;

/**
 * Postes « auto- » d'une meme caisse (demande du 19/12) : sur des journees tirees au hasard (graine fixe), les postes
 * de source auto qui partagent une meme adresse IPv4 le meme jour forment une seule ligne « Caisse adresse (auto) ».
 * Regles :
 * <ul>
 * <li>jamais un poste saisi ou machine avec un autre, jamais deux adresses differentes, jamais une adresse IPv6 ou vide
 * ; un identifiant vu a deux adresses le meme jour (DHCP) reste seul ;</li>
 * <li>la ligne regroupee donne l'adresse et les identifiants ; ses gels et releves = somme de ses identifiants, releves
 * vus deux fois comptes une fois ; totaux du jour = somme des lignes ;</li>
 * <li>un ancien « auto- » sans releve ce jour dont l'adresse a envoye des releves sous un autre « auto- » est «
 * identifiant renouvele », jamais « sans releve » ; les autres anciens sans releve restent « sans releve ».</li>
 * </ul>
 */
class RapportJourRegroupementTest {

    private static final String[] IP = { "192.168.1.20", "192.168.1.21", "10.0.0.5", "fe80::1%3", "", "2001:db8::7",
            "192.168.1.22" };

    private static boolean ipv4(String a) {
        return a.matches("(\\d{1,3}\\.){3}\\d{1,3}");
    }

    private static String id(Random h) {
        String c = "abcdefghijklmnopqrstuvwxyz0123456789";
        StringBuilder b = new StringBuilder("auto-");
        for (int i = 0; i < 8; i++) {
            b.append(c.charAt(h.nextInt(c.length())));
        }
        return b.toString();
    }

    private static String ligne(LocalDate jour, String poste, String source, String adresse, String onglet, int seq,
            int gels) {
        JSONArray g = new JSONArray();
        for (int i = 0; i < gels; i++) {
            g.put(new JSONObject().put("dureeMs", 500 + i).put("heure", "10:0" + (i % 10) + ":00").put("cause",
                    "grille"));
        }
        return new JSONObject().put("date", jour + "T10:00:00").put("poste", poste).put("posteSource", source)
                .put("adresse", adresse).put("onglet", onglet).put("sequence", seq)
                .put("chargement", new JSONObject().put("id", onglet + "c").put("numero", 1).put("heure", "09:00:00"))
                .put("cumul", new JSONObject().put("gels", gels)).put("gels", g).toString();
    }

    @Test
    void journeesTireesAuHasard() {
        Random h = new Random(19122026L);
        LocalDate jour = LocalDate.of(2026, 12, 18);
        for (int essai = 0; essai < 3000; essai++) {
            RapportJour.Sources s = new RapportJour.Sources();
            s.machine = "SERVEUR";
            /* identifiant -> adresses du jour ; identifiant -> gels attendus ; releves par poste */
            Map<String, Set<String>> ips = new HashMap<>();
            Map<String, Long> gels = new HashMap<>(), releves = new HashMap<>();
            Map<String, String> source = new HashMap<>();
            int n = 1 + h.nextInt(12), onglet = 0;
            List<String> ids = new ArrayList<>();
            for (int i = 0; i < 1 + h.nextInt(6); i++) {
                ids.add(id(h));
            }
            for (int i = 0; i < n; i++) {
                int t = h.nextInt(10);
                String poste, src, adr = IP[h.nextInt(IP.length)];
                if (t < 6) {
                    poste = ids.get(h.nextInt(ids.size()));
                    src = "auto";
                } else if (t < 9) {
                    poste = "CAISSE " + h.nextInt(3);
                    src = "saisi";
                } else {
                    poste = "SERVEUR";
                    src = "machine";
                }
                source.put(poste, src);
                int k = h.nextInt(4);
                String l = ligne(jour, poste, src, adr, "o" + (onglet++), 1, k);
                s.sonde.add(l);
                if (h.nextInt(6) == 0) {
                    s.sonde.add(l); /* releve vu deux fois */
                }
                ips.computeIfAbsent(poste, x -> new TreeSet<>()).add(adr);
                gels.merge(poste, (long) k, Long::sum);
                releves.merge(poste, 1L, Long::sum);
            }
            /* attendu : groupes par IPv4, identifiants vus a une seule adresse */
            Map<String, TreeSet<String>> groupes = new TreeMap<>();
            Set<String> ipsAuto = new HashSet<>();
            for (Map.Entry<String, Set<String>> e : ips.entrySet()) {
                if (!"auto".equals(source.get(e.getKey()))) {
                    continue;
                }
                for (String a : e.getValue()) {
                    if (ipv4(a)) {
                        ipsAuto.add(a);
                    }
                }
                if (e.getValue().size() == 1 && ipv4(e.getValue().iterator().next())) {
                    groupes.computeIfAbsent(e.getValue().iterator().next(), x -> new TreeSet<>()).add(e.getKey());
                }
            }
            groupes.values().removeIf(g -> g.size() < 2);
            /* anciens identifiants */
            Map<String, String> anciens = new HashMap<>();
            for (int i = 0; i < h.nextInt(4); i++) {
                String a = id(h), adr = IP[h.nextInt(IP.length)];
                anciens.put(a, adr);
                s.postesConnus.add(a);
                if (ipv4(adr)) {
                    s.adressesConnues.put(a, adr);
                }
            }
            if (h.nextBoolean() && !ids.isEmpty()) {
                s.postesConnus.add(ids.get(0)); /* identifiant encore utilise aujourd'hui (ou pas) */
            }
            JSONObject r = RapportJour.construire(jour, s, LocalDateTime.of(2026, 12, 19, 0, 20));
            String ctx = "essai " + essai;
            JSONArray p = r.getJSONArray("postes");
            Map<String, JSONObject> lignes = new HashMap<>();
            long somme = 0;
            for (int i = 0; i < p.length(); i++) {
                lignes.put(p.getJSONObject(i).getString("poste"), p.getJSONObject(i));
                somme += p.getJSONObject(i).getLong("gels");
            }
            assertEquals(r.getJSONObject("totaux").getLong("gels"), somme, ctx + " : totaux = somme des lignes");
            Set<String> regroupes = new HashSet<>();
            for (Map.Entry<String, TreeSet<String>> g : groupes.entrySet()) {
                JSONObject l = lignes.get("Caisse " + g.getKey() + " (auto)");
                assertTrue(l != null, ctx + " : ligne regroupee pour " + g.getKey() + " " + lignes.keySet());
                assertEquals(g.getKey(), l.getString("adresse"), ctx);
                assertEquals(new JSONArray(new ArrayList<>(g.getValue())).toString(),
                        l.getJSONArray("regroupes").toString(), ctx);
                long ge = 0, re = 0;
                for (String x : g.getValue()) {
                    ge += gels.get(x);
                    re += releves.get(x);
                    assertFalse(lignes.containsKey(x), ctx + " : " + x + " encore seul");
                    regroupes.add(x);
                }
                assertEquals(ge, l.getLong("gels"), ctx + " : gels de la caisse");
                assertEquals(re, l.getLong("releves"), ctx + " : releves de la caisse");
            }
            /* tout le reste : une ligne par poste, intacte */
            for (String x : gels.keySet()) {
                if (regroupes.contains(x)) {
                    continue;
                }
                JSONObject l = lignes.get(x);
                assertTrue(l != null, ctx + " : " + x + " absent");
                assertEquals((long) gels.get(x), l.getLong("gels"), ctx + " : gels de " + x);
                assertFalse(l.has("regroupes"), ctx);
            }
            assertEquals(groupes.size() + gels.size() - regroupes.size() + (gels.containsKey("SERVEUR") ? 0 : 1),
                    p.length(), ctx + " : nombre de lignes");
            /* renouveles et sans releve */
            Set<String> sans = new HashSet<>();
            r.getJSONArray("postesSansReleve").forEach(x -> sans.add(String.valueOf(x)));
            Set<String> renouv = new HashSet<>();
            JSONArray rn = r.optJSONArray("postesRenouveles");
            for (int i = 0; rn != null && i < rn.length(); i++) {
                renouv.add(rn.getJSONObject(i).getString("poste"));
                assertTrue(rn.getJSONObject(i).getJSONArray("nouveaux").length() > 0, ctx);
            }
            for (Map.Entry<String, String> a : anciens.entrySet()) {
                if (gels.containsKey(a.getKey())) {
                    continue;
                }
                boolean attendu = ipv4(a.getValue()) && ipsAuto.contains(a.getValue());
                assertEquals(attendu, renouv.contains(a.getKey()), ctx + " : renouvele " + a);
                assertEquals(!attendu, sans.contains(a.getKey()), ctx + " : sans releve " + a);
            }
            for (String x : regroupes) {
                assertFalse(sans.contains(x), ctx + " : poste regroupe dit sans releve");
            }
        }
    }
}
