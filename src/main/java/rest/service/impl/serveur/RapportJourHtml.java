package rest.service.impl.serveur;

import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Etape D du plan des sondes (16/12) : rapport du jour en page HTML autonome, a telecharger et a lire sans Prestige
 * (rien de nominatif : postes, comptes, chemins sans parametres, nombres et heures).
 */
public final class RapportJourHtml {

    private RapportJourHtml() {
    }

    static String e(Object o) {
        String s = o == null || JSONObject.NULL.equals(o) ? "" : String.valueOf(o);
        StringBuilder b = new StringBuilder(s.length());
        for (char c : s.toCharArray()) {
            switch (c) {
            case '<':
                b.append("&lt;");
                break;
            case '>':
                b.append("&gt;");
                break;
            case '&':
                b.append("&amp;");
                break;
            case '"':
                b.append("&quot;");
                break;
            case '\'':
                b.append("&#39;");
                break;
            default:
                b.append(c);
            }
        }
        return b.toString();
    }

    private static void tableau(StringBuilder b, String titre, JSONArray lignes, String[] cles, String[] entetes) {
        b.append("<h3>").append(e(titre)).append(" (").append(lignes == null ? 0 : lignes.length()).append(")</h3>");
        if (lignes == null || lignes.length() == 0) {
            b.append("<p class=\"vide\">Rien ce jour.</p>");
            return;
        }
        b.append("<table><tr>");
        for (String h : entetes) {
            b.append("<th>").append(e(h)).append("</th>");
        }
        b.append("</tr>");
        for (int i = 0; i < lignes.length(); i++) {
            JSONObject o = lignes.getJSONObject(i);
            b.append("<tr>");
            for (String c : cles) {
                Object v = o.opt(c);
                b.append("<td>").append(e(v instanceof JSONArray ? String.join(", ", liste((JSONArray) v)) : v))
                        .append("</td>");
            }
            b.append("</tr>");
        }
        b.append("</table>");
    }

    private static java.util.List<String> liste(JSONArray a) {
        java.util.List<String> l = new java.util.ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            l.add(String.valueOf(a.opt(i)));
        }
        return l;
    }

    public static String html(List<JSONObject> rapports, String machine) {
        StringBuilder b = new StringBuilder("<!DOCTYPE html><html lang=\"fr\"><head><meta charset=\"utf-8\">")
                .append("<title>Rapport du jour - ").append(e(machine)).append("</title><style>")
                .append("body{font-family:Segoe UI,Arial,sans-serif;font-size:13px;margin:16px;color:#222}")
                .append("table{border-collapse:collapse;margin:4px 0 12px}td,th{border:1px solid #ccc;padding:3px 6px;text-align:left}")
                .append("th{background:#f0f0f0}.vide{color:#777}h2{margin-top:28px;border-bottom:1px solid #999}")
                .append("</style></head><body><h1>Rapport du jour, Payara de ").append(e(machine)).append("</h1>");
        corps(b, rapports);
        return b.append("</body></html>").toString();
    }

    private static StringBuilder entete(String titre) {
        return new StringBuilder("<!DOCTYPE html><html lang=\"fr\"><head><meta charset=\"utf-8\">")
                .append("<title>Rapport du jour - ").append(e(titre)).append("</title><style>")
                .append("body{font-family:Segoe UI,Arial,sans-serif;font-size:13px;margin:16px;color:#222}")
                .append("table{border-collapse:collapse;margin:4px 0 12px}td,th{border:1px solid #ccc;padding:3px 6px;text-align:left}")
                .append("th{background:#f0f0f0}.vide{color:#777}h2{margin-top:28px;border-bottom:1px solid #999}")
                .append("h1.source{margin-top:40px;border-bottom:3px double #555}").append("</style></head><body>");
    }

    /**
     * Rapports du serveur et des caisses a Payara propre (19/12) : une partie par source, dans l'ordre donne ; les
     * caisses absentes sont nommees en tete avec la raison.
     */
    public static String htmlSections(List<String> libelles, List<List<JSONObject>> sections, List<String> absentes,
            String machine) {
        StringBuilder b = entete(machine).append("<h1>Rapports du jour, serveur ").append(e(machine))
                .append(" et caisses</h1>");
        if (absentes != null && !absentes.isEmpty()) {
            b.append("<p class=\"absentes\">Caisses non lues : ").append(e(String.join(" ; ", absentes)))
                    .append("</p>");
        }
        for (int i = 0; i < sections.size(); i++) {
            b.append("<h1 class=\"source\">").append(e(libelles.get(i))).append("</h1>");
            corps(b, sections.get(i));
        }
        return b.append("</body></html>").toString();
    }

    private static void corps(StringBuilder b, List<JSONObject> rapports) {
        for (JSONObject r : rapports) {
            JSONObject t = r.optJSONObject("totaux");
            b.append("<h2>").append(e(r.optString("jour"))).append("</h2><p>");
            if (t != null) {
                b.append("Gels : ").append(t.optLong("gels")).append(" ; opérations lentes de la vente : ")
                        .append(t.optLong("operationsLentes")).append(" ; requêtes lentes de Payara (plus d'1 s) : ")
                        .append(t.optLong("requetesLentes")).append(" ; requêtes lentes de MariaDB : ")
                        .append(t.optLong("mariadbLentes")).append(" ; pauses du ramasse-miettes de plus de 100 ms : ")
                        .append(t.optLong("pausesNotables")).append(" ; minutes de coupure vers la base : ")
                        .append(t.optLong("minutesCoupure")).append(" ; démarrages : ")
                        .append(t.optLong("redemarrages"));
            }
            b.append("</p>");
            JSONArray sans = r.optJSONArray("postesSansReleve");
            if (sans != null && sans.length() > 0) {
                b.append("<p>Postes sans relevé de la sonde ce jour : ").append(e(String.join(", ", liste(sans))))
                        .append("</p>");
            }
            JSONArray rn = r.optJSONArray("postesRenouveles");
            if (rn != null && rn.length() > 0) {
                java.util.List<String> l = new java.util.ArrayList<>();
                for (int i = 0; i < rn.length(); i++) {
                    JSONObject x = rn.getJSONObject(i);
                    l.add(x.optString("poste") + " (" + x.optString("adresse") + ", désormais "
                            + String.join(", ", liste(x.optJSONArray("nouveaux"))) + ")");
                }
                b.append("<p>Identifiants renouvelés : ").append(e(String.join(" ; ", l))).append("</p>");
            }
            JSONArray ps = r.optJSONArray("postes");
            for (int i = 0; ps != null && i < ps.length(); i++) {
                JSONObject x = ps.getJSONObject(i);
                if (x.has("regroupes")) {
                    b.append("<p class=\"regroupe\">").append(e(x.optString("poste"))).append(" regroupe : ")
                            .append(e(String.join(", ", liste(x.getJSONArray("regroupes"))))).append("</p>");
                }
            }
            tableau(b, "Par poste", r.optJSONArray("postes"),
                    new String[] { "poste", "gels", "pireGelMs", "operationsLentes", "requetesLentes",
                            "requetesLentesPireMs", "mariadbLentes", "pausesNotables", "minutesCoupure",
                            "redemarrages" },
                    new String[] { "Poste", "Gels", "Pire gel (ms)", "Opérations lentes", "Requêtes lentes",
                            "Pire requête (ms)", "MariaDB lentes", "Pauses GC > 100 ms", "Minutes de coupure",
                            "Démarrages" });
            tableau(b, "Fenêtres lentes", r.optJSONArray("fenetres"),
                    new String[] { "minute", "gels", "requetesLentes", "mariadb", "pausesMs", "coupure", "postes" },
                    new String[] { "Minute", "Gels", "Requêtes lentes", "MariaDB", "Pauses GC (ms)", "Coupure",
                            "Postes" });
            tableau(b, "Gels et leur origine", r.optJSONArray("gels"),
                    new String[] { "heure", "poste", "ms", "origine", "cause", "ecran", "chemin" },
                    new String[] { "Heure", "Poste", "Durée (ms)", "Origine", "Cause", "Écran", "Appel" });
            JSONObject rl = r.optJSONObject("requetesLentes");
            tableau(b, "Requêtes lentes de Payara", rl == null ? null : rl.optJSONArray("liste"),
                    new String[] { "date", "poste", "utilisateur", "methode", "route", "ms", "statut", "sondeId" },
                    new String[] { "Début", "Poste", "Compte", "Méthode", "Route", "Durée (ms)", "Statut",
                            "Identifiant de la sonde" });
            JSONObject m = r.optJSONObject("mariadb");
            if (m != null && !m.optBoolean("disponible")) {
                b.append("<h3>Requêtes lentes de MariaDB</h3><p class=\"vide\">").append(e(m.optString("raison")))
                        .append("</p>");
            } else {
                tableau(b, "Requêtes lentes de MariaDB", m == null ? null : m.optJSONArray("liste"),
                        new String[] { "date", "client", "dureeS", "verrouS", "lignesExaminees", "nature" },
                        new String[] { "Début", "Poste client", "Durée (s)", "Attente de verrou (s)",
                                "Lignes examinées", "Requête" });
            }
            JSONObject gc = r.optJSONObject("ramasseMiettes");
            if (gc != null && !gc.optBoolean("disponible")) {
                b.append("<h3>Pauses du ramasse-miettes</h3><p class=\"vide\">").append(e(gc.optString("raison")))
                        .append("</p>");
            } else {
                tableau(b, "Pauses du ramasse-miettes de plus de 100 ms", gc == null ? null : gc.optJSONArray("liste"),
                        new String[] { "date", "ms", "type" }, new String[] { "Heure", "Durée (ms)", "Type" });
            }
            tableau(b, "Coupures du réseau vers la base", r.optJSONArray("coupures"),
                    new String[] { "debutMinute", "finMinute", "minutes", "raison" },
                    new String[] { "Début", "Fin", "Minutes", "Raison" });
            tableau(b, "Démarrages et arrêts", r.optJSONArray("redemarrages"), new String[] { "date", "type" },
                    new String[] { "Heure", "Événement" });
            JSONObject mm = r.optJSONObject("machineMesures");
            if (mm != null) {
                b.append("<h3>Machine</h3><p>Processeur : ").append(e(mm.opt("cpuMachineMoyen")))
                        .append(" % en moyenne, ").append(e(mm.opt("cpuMachineMax")))
                        .append(" % au plus ; mémoire libre au plus bas : ").append(e(mm.opt("ramLibreMinMo")))
                        .append(" Mo ; disque libre au plus bas : ").append(e(mm.opt("disqueLibreMinMo")))
                        .append(" Mo ; écriture sur le disque la plus lente : ")
                        .append(e(mm.opt("disqueEcritureMaxMs"))).append(" ms (").append(mm.optLong("mesures"))
                        .append(" mesures)</p>");
            }
        }
    }
}
