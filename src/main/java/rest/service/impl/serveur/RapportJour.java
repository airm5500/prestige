package rest.service.impl.serveur;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Etape D du plan des sondes (16/12) : rapport du jour d'un Payara, fait de ses journaux locaux. Regles pures (testees
 * a part, {@code RapportJourCoherenceTest}) ; la lecture des fichiers est dans {@link RapportJourService}.
 * <p>
 * Sources :
 * <ul>
 * <li>gels et operations lentes de la sonde ({@code sonde-gels-*.log}), totaux comptes comme le script de ramassage (le
 * plus grand du detail et du cumul de chaque chargement de page) ;</li>
 * <li>requetes lentes de ce Payara ({@code requetes-lentes-*.log}) ;</li>
 * <li>requetes lentes de MariaDB (journal de MariaDB, quand elle tourne sur cette machine) : heure, duree, poste client
 * et nature de la requete (verbe et premiere table), jamais son texte ;</li>
 * <li>pauses du ramasse-miettes ({@code gc.log}) ;</li>
 * <li>coupures du reseau vers la base, mesures de la machine, demarrages et arrets ({@code garde-*.log}).</li>
 * </ul>
 * Chaque gel detaille est classe : « reseau » s'il tombe dans une minute de coupure, « base » si une requete lente de
 * MariaDB le recouvre, « serveur » si une requete lente de ce Payara venue du meme poste le recouvre, sinon «
 * navigateur ». Une operation lente de la vente l'est par sa plus grande part : temps dans Payara, reseau ou
 * navigateur. Rien de nominatif : des noms de poste et de compte, des chemins sans parametres, des nombres et des
 * heures.
 */
public final class RapportJour {

    public static final String VERSION = "1";
    static final int MAX_LISTE = 300, MAX_ROUTES = 30, MAX_FENETRES = 30;
    public static final long PAUSE_NOTABLE_MS = 100;
    static final List<String> CAUSES = java.util.Arrays.asList("retour Ajax", "grille", "mise en page", "controleur",
            "hors ExtJS", "");
    static final List<String> ORIGINES = java.util.Arrays.asList("navigateur", "reseau", "serveur", "base");
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss", Locale.ROOT);
    private static final Pattern GC = Pattern.compile(
            "^\\[(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,9})?)([+-]\\d{2}:?\\d{2}|Z)?\\].*\\sGC\\(\\d+\\)\\s+Pause\\s+([A-Za-z]+)(.*?)\\s(\\d+(?:[.,]\\d+)?)ms\\s*$");

    private RapportJour() {
    }

    /** Une requete lente de MariaDB : debut, duree, poste client, nature (verbe et table), lignes examinees. */
    public static final class RequeteBase {
        public LocalDateTime debut;
        public double dureeS, verrouS;
        public long lignesExaminees;
        public String client = "", nature = "";
    }

    /** Une pause du ramasse-miettes. */
    public static final class Pause {
        public LocalDateTime quand;
        public double ms;
        public String type = "";
    }

    /** Sources d'une journee, deja lues. */
    public static final class Sources {
        public List<String> sonde = new ArrayList<>(), requetesLentes = new ArrayList<>(), garde = new ArrayList<>();
        public List<RequeteBase> mariadb = new ArrayList<>();
        public List<Pause> pauses = new ArrayList<>();
        /** null : journal lu ; sinon pourquoi il ne l'a pas ete. */
        public String mariadbAbsent, gcAbsent;
        /** Postes vus par la sonde les 7 jours d'avant (postes sans releve ce jour). */
        public Set<String> postesConnus = new HashSet<>();
        /** Derniere adresse vue les 7 jours d'avant pour un poste « auto- » (identifiant renouvele, 19/12). */
        public Map<String, String> adressesConnues = new HashMap<>();
        /**
         * Source historique des postes connus (quatrieme relecture, B.4) : un homonyme d'une autre source ce jour ne
         * masque jamais une absence. Un poste absent des deux ensembles garde l'ancienne recherche par nom.
         */
        public Set<String> postesConnusAuto = new HashSet<>(), postesConnusSaisis = new HashSet<>();
        public boolean plafondSonde, plafondRequetes;
        public String machine = "", domaine = "";
    }

    // ------------------------------------------------------------------ lectures de lignes

    static LocalDateTime date(String s) {
        try {
            return LocalDateTime.parse(s, DATE);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** Heure HH:MM:SS d'une ligne de la sonde, rattachee au jour. */
    static LocalDateTime heure(LocalDate jour, String hms) {
        if (hms == null || !hms.matches("\\d{2}:\\d{2}:\\d{2}")) {
            return null;
        }
        try {
            return jour.atTime(java.time.LocalTime.parse(hms));
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** Une ligne de gc.log (-Xlog:gc*, decoration time) : pause, ou null si la ligne n'en est pas une. */
    public static Pause pause(String ligne, ZoneId zone) {
        Matcher m = GC.matcher(ligne == null ? "" : ligne);
        if (!m.matches()) {
            return null;
        }
        try {
            LocalDateTime t;
            if (m.group(2) == null) {
                t = LocalDateTime.parse(m.group(1));
            } else {
                String dec = m.group(2).equals("Z") ? "Z" : m.group(2).length() == 5
                        ? m.group(2).substring(0, 3) + ":" + m.group(2).substring(3) : m.group(2);
                t = OffsetDateTime.parse(m.group(1) + dec).atZoneSameInstant(zone).toLocalDateTime();
            }
            Pause p = new Pause();
            p.quand = t.withNano(0);
            p.ms = Double.parseDouble(m.group(5).replace(',', '.'));
            String suite = m.group(4) == null ? "" : m.group(4);
            Matcher c = Pattern.compile("^\\s*\\(([A-Za-z. ]{1,40}(?:\\(\\))?)\\)").matcher(suite);
            p.type = m.group(3) + ("Full".equals(m.group(3)) && c.find() ? " (" + c.group(1) + ")" : "");
            return p;
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static final Pattern NATURE = Pattern.compile(
            "^\\s*(?:/\\*.*?\\*/\\s*)?(SELECT|INSERT|UPDATE|DELETE|REPLACE|CALL|CREATE|ALTER|DROP|TRUNCATE|LOAD|OPTIMIZE|ANALYZE|WITH|SHOW|SET)\\b",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final Pattern TABLE = Pattern.compile(
            "\\b(?:FROM|INTO|UPDATE|TABLE|JOIN)\\s+`?([A-Za-z_][A-Za-z0-9_]{0,63})`?(?:\\s*\\.\\s*`?([A-Za-z_][A-Za-z0-9_]{0,63})`?)?",
            Pattern.CASE_INSENSITIVE);

    /**
     * Texte SQL sans chaines (entre apostrophes ou guillemets) ni commentaires (en bloc, --, #) : retour de Codex du
     * 16/12, une valeur placee avant le vrai FROM donnait sa table au lieu de la vraie.
     */
    static String sansValeurs(String sql) {
        StringBuilder b = new StringBuilder(sql.length());
        int n = sql.length();
        for (int i = 0; i < n; i++) {
            char c = sql.charAt(i);
            if (c == '\'' || c == '"') {
                for (i++; i < n; i++) {
                    char x = sql.charAt(i);
                    if (x == '\\') {
                        i++;
                    } else if (x == c) {
                        if (i + 1 < n && sql.charAt(i + 1) == c) {
                            i++;
                        } else {
                            break;
                        }
                    }
                }
                b.append(" '' ");
            } else if (c == '/' && i + 1 < n && sql.charAt(i + 1) == '*') {
                int f = sql.indexOf("*/", i + 2);
                i = f < 0 ? n : f + 1;
                b.append(' ');
            } else if (c == '#' || (c == '-' && i + 1 < n && sql.charAt(i + 1) == '-')) {
                int f = sql.indexOf('\n', i);
                i = f < 0 ? n : f;
                b.append(' ');
            } else {
                b.append(c);
            }
        }
        return b.toString();
    }

    /** Nature d'une requete : verbe et premiere table, jamais une valeur. */
    public static String nature(String sql) {
        sql = sansValeurs(sql == null ? "" : sql);
        Matcher v = NATURE.matcher(sql);
        if (!v.find()) {
            return "autre";
        }
        String verbe = v.group(1).toUpperCase(Locale.ROOT);
        Matcher t = TABLE.matcher(sql);
        if (t.find()) {
            String table = t.group(2) != null ? t.group(2) : t.group(1);
            return verbe + " " + table.toLowerCase(Locale.ROOT);
        }
        return verbe;
    }

    private static final Pattern TEMPS = Pattern
            .compile("#\\s*Query_time:\\s*([0-9.]+)\\s+Lock_time:\\s*([0-9.]+).*?Rows_examined:\\s*(\\d+)");
    private static final Pattern HOTE = Pattern
            .compile("#\\s*User@Host:.*?@\\s*([A-Za-z0-9._-]*)\\s*\\[([0-9A-Fa-f.:]*)\\]");
    private static final Pattern HORODATAGE = Pattern.compile("^SET timestamp=(\\d{9,11});");

    /**
     * Requetes du journal des requetes lentes de MariaDB (format de MariaDB 10.x), pour un jour. Le texte des requetes
     * n'est jamais garde : seulement sa nature.
     */
    public static List<RequeteBase> lireJournalMariadb(Iterable<String> lignes, LocalDate jour, ZoneId zone) {
        List<RequeteBase> l = new ArrayList<>();
        RequeteBase cours = null;
        boolean attendRequete = false;
        StringBuilder sql = new StringBuilder();
        for (String ligne : lignes) {
            if (ligne.startsWith("# User@Host:")) {
                terminer(cours, sql, l, jour);
                cours = new RequeteBase();
                sql.setLength(0);
                attendRequete = false;
                Matcher h = HOTE.matcher(ligne);
                if (h.find()) {
                    cours.client = !h.group(1).isEmpty() ? h.group(1) : h.group(2);
                }
                continue;
            }
            if (cours == null) {
                continue;
            }
            if (ligne.startsWith("#")) {
                Matcher t = TEMPS.matcher(ligne);
                if (t.find()) {
                    try {
                        cours.dureeS = Double.parseDouble(t.group(1));
                        cours.verrouS = Double.parseDouble(t.group(2));
                        cours.lignesExaminees = Long.parseLong(t.group(3));
                    } catch (NumberFormatException e) {
                        /* entree illisible (retour de Codex du 16/12) : ecartee, les autres restent */
                        cours = null;
                    }
                }
                continue;
            }
            Matcher s = HORODATAGE.matcher(ligne);
            if (s.find()) {
                cours.debut = LocalDateTime.ofInstant(Instant.ofEpochSecond(Long.parseLong(s.group(1))), zone);
                attendRequete = true;
                continue;
            }
            if (attendRequete && !ligne.startsWith("use ") && !ligne.startsWith("USE ")) {
                if (sql.length() < 400) {
                    sql.append(ligne).append(' ');
                }
            }
        }
        terminer(cours, sql, l, jour);
        return l;
    }

    private static void terminer(RequeteBase r, StringBuilder sql, List<RequeteBase> l, LocalDate jour) {
        if (r != null && r.debut != null && r.debut.toLocalDate().equals(jour)) {
            String s = sql.toString().trim();
            if (s.startsWith("# administrator command") || s.isEmpty()) {
                return;
            }
            r.nature = nature(s);
            l.add(r);
        }
    }

    // ------------------------------------------------------------------ construction

    private static final class Poste {
        final String nom;
        long releves, gels, gelsDemarrage, pireGelMs, veilles, touchesBloquees, operationsLentes;
        final Map<String, Long> causes = new TreeMap<>(), origines = new TreeMap<>(), originesOps = new TreeMap<>();
        long requetesLentes, requetesLentesMs, requetesLentesPireMs, mariadbLentes;
        double mariadbPireS;
        final Map<String, long[][]> chargements = new HashMap<>();

        Poste(String nom) {
            this.nom = nom;
            for (String c : CAUSES) {
                causes.put(c, 0L);
            }
            for (String o : ORIGINES) {
                origines.put(o, 0L);
                originesOps.put(o, 0L);
            }
            origines.put("inconnue", 0L);
        }
    }

    private static Poste poste(Map<String, Poste> p, String nom) {
        return p.computeIfAbsent(nom == null || nom.isEmpty() ? "inconnu" : nom, Poste::new);
    }

    private static long l(JSONObject o, String c) {
        return o == null ? 0 : Math.max(0, o.optLong(c, 0));
    }

    /** Intervalle [debut, fin] en secondes du jour. */
    private static boolean recouvre(LocalDateTime a, long aMs, LocalDateTime b, long bMs) {
        if (a == null || b == null) {
            return false;
        }
        long a0 = a.toLocalTime().toNanoOfDay() / 1_000_000L, b0 = b.toLocalTime().toNanoOfDay() / 1_000_000L;
        /* les heures sont a la seconde : une seconde de marge de chaque cote */
        return a0 <= b0 + bMs + 1000 && b0 <= a0 + aMs + 1000;
    }

    private static String minute(LocalDateTime t) {
        return t.format(DateTimeFormatter.ofPattern("HH:mm"));
    }

    /** Prefixe de l'adresse IPv4 vue a travers une socket IPv6. */
    private static final java.util.regex.Pattern IPV4_ENCAPSULEE = java.util.regex.Pattern
            .compile("(?:::|(?:0{1,4}:){5})ffff:(.+)");
    private static final java.util.regex.Pattern HEXA = java.util.regex.Pattern
            .compile("([0-9a-f]{1,4}):([0-9a-f]{1,4})");

    /**
     * Adresse sur laquelle des postes « auto- » peuvent etre regroupes (19/12) : IPv4 seulement, ni vide, ni IPv6 (de
     * lien local ou non), ni boucle locale ; « ::ffff:a.b.c.d » vaut a.b.c.d. Vide sinon.
     */
    static String adresseRegroupable(String a) {
        if (a == null) {
            return "";
        }
        String x = a.trim().toLowerCase(java.util.Locale.ROOT);
        /* IPv4 dans IPv6 sous toutes ses formes : ::ffff:, 0:0:0:0:0:ffff:, zeros complets, partie basse en hexa */
        /* ecritures comprimees (0:0::ffff:...) : adresse litterale lue sans resolution de nom */
        if (x.indexOf(':') >= 0 && x.matches("[0-9a-f:.]+") && x.contains("ffff")) {
            try {
                java.net.InetAddress ia = java.net.InetAddress.getByName(x);
                if (ia instanceof java.net.Inet4Address) {
                    x = ia.getHostAddress();
                }
            } catch (java.net.UnknownHostException | RuntimeException e) {
                /* pas une adresse */
            }
        }
        java.util.regex.Matcher m = IPV4_ENCAPSULEE.matcher(x);
        if (m.matches()) {
            x = m.group(1);
            java.util.regex.Matcher h = HEXA.matcher(x);
            if (h.matches()) {
                int hi = Integer.parseInt(h.group(1), 16), lo = Integer.parseInt(h.group(2), 16);
                x = (hi >> 8) + "." + (hi & 255) + "." + (lo >> 8) + "." + (lo & 255);
            }
        }
        if (!x.matches("(\\d{1,3}\\.){3}\\d{1,3}") || x.startsWith("127.") || x.startsWith("0.")) {
            return "";
        }
        for (String o : x.split("\\.")) {
            if (Integer.parseInt(o) > 255) {
                return "";
            }
        }
        return x;
    }

    /** Nom de la ligne d'une caisse regroupee : jamais un nom saisi (les parentheses n'y sont pas permises). */
    static String nomRegroupe(String adresse) {
        return "Caisse " + adresse + " (auto)";
    }

    /**
     * Regroupement des postes « auto- » d'un jour (19/12) : un identifiant de source auto vu a une seule adresse
     * regroupable rejoint les autres identifiants de cette adresse ; une adresse a au moins deux identifiants forme une
     * ligne. Un identifiant vu a deux adresses le meme jour (DHCP) reste seul.
     *
     * @return identifiant -> nom de la ligne regroupee ; adressesAuto recoit les adresses ou un « auto- » a envoye
     */
    static Map<String, String> regroupements(List<String> sonde, LocalDate jour, Set<String> adressesAuto) {
        Map<String, Set<String>> idsParAdresse = new HashMap<>();
        Map<String, String> m = regroupements(sonde, jour, idsParAdresse, new HashSet<>());
        adressesAuto.addAll(idsParAdresse.keySet());
        return m;
    }

    /** Idem ; idsParAdresse recoit, par adresse regroupable, les identifiants « auto- » vus ce jour (tries). */
    static Map<String, String> regroupements(List<String> sonde, LocalDate jour, Map<String, Set<String>> idsParAdresse,
            Set<String> nonAuto) {
        Map<String, Set<String>> ips = new HashMap<>();
        for (String x : sonde) {
            JSONObject o;
            try {
                o = new JSONObject(x);
            } catch (RuntimeException e) {
                continue;
            }
            LocalDateTime t = date(o.optString("date", ""));
            if (t == null || !t.toLocalDate().equals(jour)) {
                continue;
            }
            if (!"auto".equals(o.optString("posteSource"))) {
                /* noms saisis et machine du jour, en minuscules (homonymes d'un « auto- », Codex B.4) */
                if (!o.optString("poste", "").isEmpty()) {
                    nonAuto.add(o.optString("poste").toLowerCase(java.util.Locale.ROOT));
                }
                continue;
            }
            String a = adresseRegroupable(o.optString("adresse", ""));
            ips.computeIfAbsent(o.optString("poste", ""), k -> new HashSet<>()).add(a);
            if (!a.isEmpty()) {
                idsParAdresse.computeIfAbsent(a, k -> new TreeSet<>()).add(o.optString("poste", ""));
            }
        }
        Map<String, Set<String>> parAdresse = new HashMap<>();
        for (Map.Entry<String, Set<String>> e : ips.entrySet()) {
            if (e.getValue().size() == 1 && !e.getValue().iterator().next().isEmpty() && !e.getKey().isEmpty()) {
                parAdresse.computeIfAbsent(e.getValue().iterator().next(), k -> new TreeSet<>()).add(e.getKey());
            }
        }
        Map<String, String> m = new HashMap<>();
        for (Map.Entry<String, Set<String>> e : parAdresse.entrySet()) {
            if (e.getValue().size() >= 2) {
                for (String id : e.getValue()) {
                    m.put(id, nomRegroupe(e.getKey()));
                }
            }
        }
        return m;
    }

    /** Rapport d'une journee. */
    public static JSONObject construire(LocalDate jour, Sources s, LocalDateTime produitLe) {
        Map<String, Poste> postes = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        Map<String, Set<String>> idsParAdresse = new HashMap<>();
        Set<String> nonAuto = new HashSet<>();
        Map<String, String> regroupes = regroupements(s.sonde, jour, idsParAdresse, nonAuto);
        Set<String> adressesAuto = idsParAdresse.keySet();
        /* noms (en minuscules) des postes saisis, machine et requetes lentes du jour */
        if (s.machine != null && !s.machine.isEmpty()) {
            nonAuto.add(s.machine.toLowerCase(java.util.Locale.ROOT));
        }
        for (List<String> l : java.util.Collections.singletonList(s.requetesLentes)) {
            for (String x : l) {
                try {
                    JSONObject o = new JSONObject(x);
                    if (!"auto".equals(o.optString("posteSource")) && !o.optString("poste", "").isEmpty()) {
                        nonAuto.add(o.optString("poste").toLowerCase(java.util.Locale.ROOT));
                    }
                } catch (RuntimeException e) {
                    /* ligne illisible */
                }
            }
        }
        Map<String, Set<String>> membres = new TreeMap<>();
        regroupes.forEach((id, g) -> membres.computeIfAbsent(g, k -> new TreeSet<>()).add(id));

        // ---- garde : coupures, machine, redemarrages
        Set<String> minutesCoupure = new java.util.TreeSet<>();
        JSONArray coupures = new JSONArray(), redemarrages = new JSONArray();
        long mesures = 0, gcPausesGarde = 0, gcMsGarde = 0;
        double cpuMax = -1, cpuSomme = 0, ecritureMax = -1;
        long cpuN = 0, ramMin = Long.MAX_VALUE, disqueMin = Long.MAX_VALUE;
        JSONObject coupureCourante = null;
        boolean arretVu = false;
        List<JSONObject> garde = new ArrayList<>();
        for (String x : s.garde) {
            try {
                garde.add(new JSONObject(x));
            } catch (RuntimeException e) {
                /* ligne illisible */
            }
        }
        garde.sort(Comparator.comparing(o -> o.optString("date", "")));
        for (JSONObject o : garde) {
            LocalDateTime t = date(o.optString("date", ""));
            if (t == null || !t.toLocalDate().equals(jour)) {
                continue;
            }
            String type = o.optString("type", "");
            if ("demarrage".equals(type)) {
                boolean redeploiement = o.optBoolean("redeploiement", false);
                redemarrages.put(new JSONObject().put("date", o.getString("date")).put("type",
                        redeploiement ? "redéploiement sans redémarrage"
                                : arretVu ? "redémarrage" : "démarrage après un arrêt brutal ou hors journée"));
                arretVu = false;
                continue;
            }
            if ("arret".equals(type)) {
                arretVu = true;
                redemarrages.put(new JSONObject().put("date", o.getString("date")).put("type", "arrêt propre"));
                continue;
            }
            if (!"mesure".equals(type)) {
                continue;
            }
            mesures++;
            if (!o.isNull("cpuMachine")) {
                double c = o.optDouble("cpuMachine", 0);
                cpuMax = Math.max(cpuMax, c);
                cpuSomme += c;
                cpuN++;
            }
            if (!o.isNull("ramLibreMo")) {
                ramMin = Math.min(ramMin, o.optLong("ramLibreMo"));
            }
            if (!o.isNull("disqueLibreMo")) {
                disqueMin = Math.min(disqueMin, o.optLong("disqueLibreMo"));
            }
            if (!o.isNull("disqueEcritureMs")) {
                ecritureMax = Math.max(ecritureMax, o.optDouble("disqueEcritureMs", 0));
            }
            gcPausesGarde += l(o, "gcPauses");
            gcMsGarde += l(o, "gcMs");
            if ("coupure".equals(o.optString("base"))) {
                String mn = minute(t);
                minutesCoupure.add(mn);
                if (coupureCourante != null && coupureCourante.optString("finMinute").equals(mn)) {
                    /* deuxieme mesure de la meme minute (redemarrage du gardien) : deja comptee */
                    continue;
                }
                if (coupureCourante != null && coupureCourante.optString("finMinute").equals(precedente(mn))) {
                    coupureCourante.put("finMinute", mn).put("minutes", coupureCourante.getInt("minutes") + 1);
                } else {
                    coupureCourante = new JSONObject().put("debutMinute", mn).put("finMinute", mn).put("minutes", 1)
                            .put("raison", o.optString("raison", ""));
                    coupures.put(coupureCourante);
                }
            } else {
                coupureCourante = null;
            }
        }

        // ---- requetes lentes de Payara
        List<JSONObject> lentes = new ArrayList<>();
        Map<String, long[]> parRoute = new TreeMap<>();
        for (String x : s.requetesLentes) {
            JSONObject o;
            try {
                o = new JSONObject(x);
            } catch (RuntimeException e) {
                continue;
            }
            LocalDateTime t = date(o.optString("date", ""));
            if (t == null || !t.toLocalDate().equals(jour)) {
                continue;
            }
            long ms = l(o, "ms");
            Poste p = poste(postes, o.optString("poste", ""));
            p.requetesLentes++;
            p.requetesLentesMs += ms;
            p.requetesLentesPireMs = Math.max(p.requetesLentesPireMs, ms);
            long[] r = parRoute.computeIfAbsent(o.optString("route", ""), k -> new long[3]);
            r[0]++;
            r[1] += ms;
            r[2] = Math.max(r[2], ms);
            JSONObject e = new JSONObject().put("date", o.optString("date")).put("poste", p.nom)
                    .put("utilisateur", o.optString("utilisateur", "")).put("methode", o.optString("methode", ""))
                    .put("route", o.optString("route", "")).put("ms", ms).put("statut", o.optInt("statut", 0))
                    .put("coupure", minutesCoupure.contains(minute(t)));
            if (o.has("sondeId")) {
                e.put("sondeId", o.optString("sondeId"));
            }
            lentes.add(e);
        }

        // ---- MariaDB
        JSONArray mariadb = new JSONArray();
        Map<String, double[]> parClient = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        double mariadbTotalS = 0, mariadbPireS = 0;
        List<RequeteBase> base = new ArrayList<>(s.mariadb);
        base.removeIf(r -> r.debut == null || !r.debut.toLocalDate().equals(jour));
        base.sort(Comparator.comparing(r -> r.debut));
        for (RequeteBase r : base) {
            mariadbTotalS += r.dureeS;
            mariadbPireS = Math.max(mariadbPireS, r.dureeS);
            double[] c = parClient.computeIfAbsent(r.client.isEmpty() ? "?" : r.client, k -> new double[3]);
            c[0]++;
            c[1] += r.dureeS;
            c[2] = Math.max(c[2], r.dureeS);
        }

        // ---- pauses du ramasse-miettes
        List<Pause> pauses = new ArrayList<>(s.pauses);
        pauses.removeIf(p -> p.quand == null || !p.quand.toLocalDate().equals(jour));
        pauses.sort(Comparator.comparing(p -> p.quand));
        double gcTotal = 0, gcPire = 0;
        long notables = 0;
        for (Pause p : pauses) {
            gcTotal += p.ms;
            gcPire = Math.max(gcPire, p.ms);
            if (p.ms >= PAUSE_NOTABLE_MS) {
                notables++;
            }
        }

        // ---- sonde : gels et operations lentes, regles du script de ramassage
        Set<String> deja = new HashSet<>();
        /*
         * noms (minuscules) ayant un releve ce jour, par source : presence des postes connus (quatrieme relecture B.4)
         */
        Set<String> vusAuto = new HashSet<>(), vusAutres = new HashSet<>();
        JSONArray gelsListe = new JSONArray();
        List<Object[]> gelsTries = new ArrayList<>();
        for (String x : s.sonde) {
            JSONObject o;
            try {
                o = new JSONObject(x);
            } catch (RuntimeException e) {
                continue;
            }
            if (o.length() == 1 && o.has("plafond")) {
                continue;
            }
            LocalDateTime t = date(o.optString("date", ""));
            if (t == null || !t.toLocalDate().equals(jour)) {
                continue;
            }
            JSONObject ch = o.optJSONObject("chargement");
            String chId = ch == null ? "" : ch.optString("id", "");
            long seq = o.optLong("sequence", 0);
            /* poste et source dans la cle : deux postes au meme triplet gardent chacun leur releve (Codex B.3) */
            String ident = !chId.isEmpty() && seq > 0
                    ? o.optString("posteSource", "") + "|" + o.optString("poste", "").toLowerCase(java.util.Locale.ROOT)
                            + "|" + o.optString("onglet", "") + "|" + chId + "|" + seq
                    : x;
            if (!deja.add(ident)) {
                continue;
            }
            String nomPoste = o.optString("poste", ""), posteOrigine = nomPoste;
            ("auto".equals(o.optString("posteSource")) ? vusAuto : vusAutres)
                    .add(posteOrigine.toLowerCase(java.util.Locale.ROOT));
            /*
             * vrai « auto- » homonyme d'un poste saisi ou de la machine (meme nom, casse ignoree) : c'est l'auto qui
             * prend « (auto) », le poste saisi garde son nom partout (historique, requetes lentes ; Codex B.4)
             */
            if ("auto".equals(o.optString("posteSource")) && !regroupes.containsKey(nomPoste)
                    && nonAuto.contains(nomPoste.toLowerCase(java.util.Locale.ROOT))) {
                nomPoste = nomPoste + " (auto)";
            }
            if ("auto".equals(o.optString("posteSource")) && regroupes.containsKey(nomPoste)) {
                nomPoste = regroupes.get(nomPoste);
            }
            Poste p = poste(postes, nomPoste);
            p.releves++;
            /* identifiant d'origine dans la cle : deux « auto- » regroupes gardent leur cumul (Codex B.2) */
            String cle = posteOrigine.toLowerCase(java.util.Locale.ROOT) + "|" + o.optString("onglet", "") + "|" + chId
                    + "|" + (ch == null ? 0 : ch.optLong("numero", 0)) + "|"
                    + (ch == null ? "" : ch.optString("heure", ""));
            /* [0] detail, [1] cumul ; colonnes : gels, gelsDemarrage, veilles, touchesBloquees */
            long[][] pc = p.chargements.computeIfAbsent(cle, k -> new long[2][4]);
            JSONObject cu = o.optJSONObject("cumul");
            pc[1][0] = Math.max(pc[1][0], l(cu, "gels"));
            pc[1][1] = Math.max(pc[1][1], l(cu, "gelsDemarrage"));
            pc[1][2] = Math.max(pc[1][2], l(cu, "veilles"));
            pc[1][3] = Math.max(pc[1][3], l(cu, "touchesBloquees"));
            JSONArray gels = o.optJSONArray("gels");
            for (int i = 0; gels != null && i < gels.length(); i++) {
                JSONObject g = gels.optJSONObject(i);
                long d = l(g, "dureeMs");
                if (d > SondeGelsJournal.SEUIL_VEILLE_MS) {
                    pc[0][2]++;
                    continue;
                }
                if (g != null && "demarrage".equals(g.optString("moment"))) {
                    pc[0][1]++;
                } else {
                    pc[0][0]++;
                    String cause = g == null ? "" : g.optString("cause", "");
                    cause = CAUSES.contains(cause) ? cause : "";
                    p.causes.merge(cause, 1L, Long::sum);
                    gelsTries.add(new Object[] { p, heure(jour, g == null ? null : g.optString("heure")), d, cause,
                            g == null ? "" : g.optString("ecran", ""),
                            g == null ? "" : g.optString("causeChemin", "") });
                }
                p.pireGelMs = Math.max(p.pireGelMs, d);
            }
            JSONObject ec = o.optJSONObject("ecartes");
            pc[0][2] += l(ec, "veilles");
            JSONArray bl = o.optJSONArray("bloquees");
            pc[0][3] += bl == null ? 0 : bl.length();
            long parAction = 0;
            JSONObject ops = o.optJSONObject("operations");
            if (ops != null) {
                for (String a : ops.keySet()) {
                    parAction += l(ops.optJSONObject(a), "lentes");
                }
            }
            JSONArray ol = o.optJSONArray("operationsLentes");
            p.operationsLentes += Math.max(parAction, ol == null ? 0 : ol.length());
            for (int i = 0; ol != null && i < ol.length(); i++) {
                JSONObject op = ol.optJSONObject(i);
                long total = l(op, "totalMs"), serveur = l(op, "serveurMs");
                long navigateur = Math.max(0, total - serveur);
                long dansPayara = op != null && op.has("dureeServeurMs") ? l(op, "dureeServeurMs") : serveur;
                long reseau = op != null && op.has("reseauMs") ? l(op, "reseauMs") : 0;
                String origine = navigateur >= dansPayara && navigateur >= reseau ? "navigateur"
                        : reseau > dansPayara ? "reseau" : "serveur";
                if ("serveur".equals(origine) && op != null) {
                    /* l'operation est notee a sa fin : debut = heure - duree (retour de Codex du 16/12) */
                    LocalDateTime fin = heure(jour, op.optString("heure"));
                    LocalDateTime h = fin == null ? null : fin.minusNanos(total * 1_000_000L);
                    for (RequeteBase r : base) {
                        if (recouvre(h, total, r.debut, (long) (r.dureeS * 1000))) {
                            origine = "base";
                            break;
                        }
                    }
                }
                p.originesOps.merge(origine, 1L, Long::sum);
            }
        }
        /* origine de chaque gel detaille */
        gelsTries.sort(Comparator.comparing(g -> g[1] == null ? "" : g[1].toString()));
        JSONArray tousGels = new JSONArray();
        for (Object[] g : gelsTries) {
            Poste p = (Poste) g[0];
            LocalDateTime h = (LocalDateTime) g[1];
            long d = (Long) g[2];
            /* retour de Codex du 16/12 : la sonde note l'heure ou elle constate la FIN du gel */
            LocalDateTime debutGel = h == null ? null : h.minusNanos(d * 1_000_000L);
            String origine = "navigateur";
            if (h == null) {
                origine = "inconnue";
            } else if (minutesCoupure.contains(minute(h))) {
                origine = "reseau";
            } else {
                for (RequeteBase r : base) {
                    if (recouvre(debutGel, d, r.debut, (long) (r.dureeS * 1000))) {
                        origine = "base";
                        break;
                    }
                }
                if ("navigateur".equals(origine)) {
                    for (JSONObject e : lentes) {
                        if (p.nom.equalsIgnoreCase(e.optString("poste"))
                                && recouvre(debutGel, d, date(e.optString("date")), e.optLong("ms"))) {
                            origine = "serveur";
                            break;
                        }
                    }
                }
            }
            p.origines.merge(origine, 1L, Long::sum);
            if (h != null) {
                tousGels.put(new JSONObject().put("heure", h.toLocalTime().toString()).put("poste", p.nom));
            }
            if (gelsListe.length() < MAX_LISTE) {
                gelsListe.put(new JSONObject().put("heure", h == null ? "" : h.toLocalTime().toString())
                        .put("poste", p.nom).put("ms", d).put("cause", g[3]).put("origine", origine).put("ecran", g[4])
                        .put("chemin", g[5]));
            }
        }
        for (Poste p : postes.values()) {
            for (long[][] pc : p.chargements.values()) {
                p.gels += Math.max(pc[0][0], pc[1][0]);
                p.gelsDemarrage += Math.max(pc[0][1], pc[1][1]);
                p.veilles += Math.max(pc[0][2], pc[1][2]);
                p.touchesBloquees += Math.max(pc[0][3], pc[1][3]);
            }
            long detail = 0;
            for (long v : p.causes.values()) {
                detail += v;
            }
            /* gels connus par le cumul seul (liste plafonnee, releve perdu) : cause et origine inconnues */
            p.causes.merge("", Math.max(0, p.gels - detail), Long::sum);
            long classes = 0;
            for (long v : p.origines.values()) {
                classes += v;
            }
            p.origines.merge("inconnue", Math.max(0, p.gels - classes), Long::sum);
        }
        for (RequeteBase r : base) {
            Poste p = postes.get(r.client);
            if (p != null) {
                p.mariadbLentes++;
                p.mariadbPireS = Math.max(p.mariadbPireS, r.dureeS);
            }
        }
        if (!s.machine.isEmpty()) {
            poste(postes, s.machine);
        }

        // ---- sortie
        JSONObject r = new JSONObject().put("version", VERSION).put("jour", jour.toString())
                .put("produitLe", produitLe.format(DATE)).put("machine", s.machine).put("domaine", s.domaine);
        JSONArray tp = new JSONArray();
        long totGels = 0, totLentes = 0, totOps = 0;
        for (Poste p : postes.values()) {
            boolean ici = p.nom.equalsIgnoreCase(s.machine);
            JSONObject causes = new JSONObject(), origines = new JSONObject(), originesOps = new JSONObject();
            p.causes.forEach((k, v) -> causes.put(k.isEmpty() ? "inconnue" : k, v));
            p.origines.forEach(origines::put);
            p.originesOps.forEach(originesOps::put);
            JSONObject lp = new JSONObject();
            if (membres.containsKey(p.nom)) {
                lp.put("adresse", p.nom.substring("Caisse ".length(), p.nom.length() - " (auto)".length()))
                        .put("regroupes", new JSONArray(new ArrayList<>(membres.get(p.nom))));
            }
            tp.put(lp.put("poste", p.nom).put("payara", ici).put("releves", p.releves).put("gels", p.gels)
                    .put("gelsDemarrage", p.gelsDemarrage).put("pireGelMs", p.pireGelMs).put("causes", causes)
                    .put("origines", origines).put("veilles", p.veilles).put("touchesBloquees", p.touchesBloquees)
                    .put("operationsLentes", p.operationsLentes).put("originesOperations", originesOps)
                    .put("requetesLentes", p.requetesLentes).put("requetesLentesMs", p.requetesLentesMs)
                    .put("requetesLentesPireMs", p.requetesLentesPireMs).put("mariadbLentes", p.mariadbLentes)
                    .put("mariadbPireS", arrondi(p.mariadbPireS, 3)).put("pausesNotables", ici ? notables : 0)
                    .put("minutesCoupure", ici ? minutesCoupure.size() : 0)
                    .put("redemarrages", ici ? compterDemarrages(redemarrages) : 0));
            totGels += p.gels;
            totLentes += p.requetesLentes;
            totOps += p.operationsLentes;
        }
        r.put("postes", tp);
        r.put("totaux", new JSONObject().put("gels", totGels).put("requetesLentes", totLentes)
                .put("operationsLentes", totOps).put("mariadbLentes", base.size()).put("pausesNotables", notables)
                .put("minutesCoupure", minutesCoupure.size()).put("redemarrages", compterDemarrages(redemarrages)));
        Set<String> sans = new java.util.TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        JSONArray renouveles = new JSONArray();
        for (String c : new TreeSet<>(s.postesConnus)) {
            String bas = c.toLowerCase(java.util.Locale.ROOT);
            boolean auto = s.postesConnusAuto.contains(c), saisi = s.postesConnusSaisis.contains(c);
            if (auto || saisi) {
                /* source connue : seul un releve de la meme source ce jour vaut presence (quatrieme relecture B.4) */
                if (auto && (vusAuto.contains(bas) || regroupes.containsKey(c)) || saisi && vusAutres.contains(bas)) {
                    continue;
                }
            } else {
                Poste p = postes.get(c);
                if (regroupes.containsKey(c) || p != null && p.releves > 0) {
                    continue;
                }
            }
            /* identifiant renouvele (19/12) : son adresse a envoye des releves sous un autre « auto- » ce jour */
            String a = adresseRegroupable(s.adressesConnues.get(c));
            if (!a.isEmpty() && adressesAuto.contains(a)) {
                renouveles.put(new JSONObject().put("poste", c).put("adresse", a).put("nouveaux",
                        new JSONArray(idsParAdresse.get(a))));
            } else {
                sans.add(c);
            }
        }
        r.put("postesSansReleve", new JSONArray(sans));
        r.put("postesRenouveles", renouveles);
        r.put("gels", gelsListe);

        lentes.sort(Comparator.comparing(o -> o.optString("date")));
        JSONArray rl = new JSONArray();
        for (JSONObject e : lentes) {
            if (rl.length() >= MAX_LISTE) {
                break;
            }
            rl.put(e);
        }
        JSONArray routes = new JSONArray();
        parRoute.entrySet().stream().sorted((a, b) -> Long.compare(b.getValue()[1], a.getValue()[1])).limit(MAX_ROUTES)
                .forEach(e -> routes.put(new JSONObject().put("route", e.getKey()).put("n", e.getValue()[0])
                        .put("totalMs", e.getValue()[1]).put("pireMs", e.getValue()[2])));
        long lentesMs = 0, lentesPire = 0;
        for (JSONObject e : lentes) {
            lentesMs += e.getLong("ms");
            lentesPire = Math.max(lentesPire, e.getLong("ms"));
        }
        r.put("requetesLentes",
                new JSONObject().put("seuilMs", RequetesLentesJournal.SEUIL_MS).put("total", lentes.size())
                        .put("totalMs", lentesMs).put("pireMs", lentesPire).put("plafondAtteint", s.plafondRequetes)
                        .put("parRoute", routes).put("liste", rl).put("listeTronquee", lentes.size() > rl.length()));

        JSONArray clients = new JSONArray();
        parClient.forEach((k, v) -> clients.put(new JSONObject().put("client", k).put("n", (long) v[0])
                .put("totalS", arrondi(v[1], 3)).put("pireS", arrondi(v[2], 3))));
        for (RequeteBase b : base) {
            if (mariadb.length() >= MAX_LISTE) {
                break;
            }
            mariadb.put(new JSONObject().put("date", b.debut.format(DATE)).put("client", b.client)
                    .put("dureeS", arrondi(b.dureeS, 3)).put("verrouS", arrondi(b.verrouS, 3))
                    .put("lignesExaminees", b.lignesExaminees).put("nature", b.nature)
                    .put("coupure", minutesCoupure.contains(minute(b.debut))));
        }
        r.put("mariadb", new JSONObject().put("disponible", s.mariadbAbsent == null)
                .put("raison", s.mariadbAbsent == null ? "" : s.mariadbAbsent).put("total", base.size())
                .put("totalS", arrondi(mariadbTotalS, 3)).put("pireS", arrondi(mariadbPireS, 3))
                .put("parClient", clients).put("liste", mariadb).put("listeTronquee", base.size() > mariadb.length()));

        JSONArray lp = new JSONArray();
        for (Pause p : pauses) {
            if (p.ms >= PAUSE_NOTABLE_MS && lp.length() < MAX_LISTE) {
                lp.put(new JSONObject().put("date", p.quand.format(DATE)).put("ms", arrondi(p.ms, 1)).put("type",
                        p.type));
            }
        }
        r.put("ramasseMiettes",
                new JSONObject().put("disponible", s.gcAbsent == null)
                        .put("raison", s.gcAbsent == null ? "" : s.gcAbsent).put("pauses", pauses.size())
                        .put("totalMs", arrondi(gcTotal, 1)).put("pireMs", arrondi(gcPire, 1)).put("notables", notables)
                        .put("seuilNotableMs", PAUSE_NOTABLE_MS).put("liste", lp));

        r.put("machineMesures",
                new JSONObject().put("mesures", mesures)
                        .put("cpuMachineMax", cpuMax < 0 ? JSONObject.NULL : arrondi(cpuMax, 1))
                        .put("cpuMachineMoyen", cpuN == 0 ? JSONObject.NULL : arrondi(cpuSomme / cpuN, 1))
                        .put("ramLibreMinMo", ramMin == Long.MAX_VALUE ? JSONObject.NULL : ramMin)
                        .put("disqueLibreMinMo", disqueMin == Long.MAX_VALUE ? JSONObject.NULL : disqueMin)
                        .put("disqueEcritureMaxMs", ecritureMax < 0 ? JSONObject.NULL : arrondi(ecritureMax, 1))
                        .put("gcCollections", gcPausesGarde).put("gcMs", gcMsGarde));
        r.put("coupures", coupures);
        r.put("minutesCoupure", minutesCoupure.size());
        r.put("redemarrages", redemarrages);
        /* toutes les minutes, pas seulement les 300 premiers gels de la liste (retour de Codex du 16/12) */
        r.put("fenetres", fenetres(tousGels, lentes, base, pauses, minutesCoupure));
        r.put("plafondSonde", s.plafondSonde);
        return r;
    }

    private static long compterDemarrages(JSONArray r) {
        long n = 0;
        for (int i = 0; i < r.length(); i++) {
            String type = r.getJSONObject(i).optString("type");
            if (!"arrêt propre".equals(type) && !type.startsWith("redéploiement")) {
                n++;
            }
        }
        return n;
    }

    private static String precedente(String hm) {
        java.time.LocalTime t = java.time.LocalTime.parse(hm);
        return t.getHour() == 0 && t.getMinute() == 0 ? ""
                : t.minusMinutes(1).format(DateTimeFormatter.ofPattern("HH:mm"));
    }

    static double arrondi(double v, int decimales) {
        double f = Math.pow(10, decimales);
        return Math.round(v * f) / f;
    }

    /**
     * Fenetres lentes : minutes ou il s'est passe quelque chose (gel, requete lente de Payara ou de MariaDB, pause de
     * plus de 100 ms, coupure), avec les postes concernes ; les {@link #MAX_FENETRES} plus chargees.
     */
    static JSONArray fenetres(JSONArray gels, List<JSONObject> lentes, List<RequeteBase> base, List<Pause> pauses,
            Set<String> coupures) {
        Map<String, JSONObject> m = new TreeMap<>();
        Map<String, Set<String>> postes = new HashMap<>();
        java.util.function.Function<String, JSONObject> f = k -> m.computeIfAbsent(k,
                x -> new JSONObject().put("minute", x).put("gels", 0).put("requetesLentes", 0).put("mariadb", 0)
                        .put("pausesMs", 0.0).put("coupure", false));
        for (int i = 0; i < gels.length(); i++) {
            JSONObject g = gels.getJSONObject(i);
            String h = g.optString("heure");
            if (h.length() >= 5) {
                JSONObject x = f.apply(h.substring(0, 5));
                x.put("gels", x.getInt("gels") + 1);
                postes.computeIfAbsent(h.substring(0, 5), k -> new java.util.TreeSet<>()).add(g.optString("poste"));
            }
        }
        for (JSONObject e : lentes) {
            LocalDateTime t = date(e.optString("date"));
            if (t != null) {
                JSONObject x = f.apply(minute(t));
                x.put("requetesLentes", x.getInt("requetesLentes") + 1);
                postes.computeIfAbsent(minute(t), k -> new java.util.TreeSet<>()).add(e.optString("poste"));
            }
        }
        for (RequeteBase b : base) {
            JSONObject x = f.apply(minute(b.debut));
            x.put("mariadb", x.getInt("mariadb") + 1);
            if (b.client != null && !b.client.isEmpty()) {
                postes.computeIfAbsent(minute(b.debut), k -> new java.util.TreeSet<>()).add(b.client);
            }
        }
        for (Pause p : pauses) {
            if (p.ms >= PAUSE_NOTABLE_MS) {
                JSONObject x = f.apply(minute(p.quand));
                x.put("pausesMs", arrondi(x.getDouble("pausesMs") + p.ms, 1));
            }
        }
        for (String c : coupures) {
            f.apply(c).put("coupure", true);
        }
        List<JSONObject> l = new ArrayList<>(m.values());
        l.sort((a, b) -> {
            int c = Double.compare(poids(b), poids(a));
            return c != 0 ? c : a.getString("minute").compareTo(b.getString("minute"));
        });
        JSONArray r = new JSONArray();
        for (JSONObject x : l.subList(0, Math.min(MAX_FENETRES, l.size()))) {
            x.put("postes", new JSONArray(postes.getOrDefault(x.getString("minute"), new java.util.TreeSet<>())));
            r.put(x);
        }
        return r;
    }

    private static double poids(JSONObject x) {
        return x.getInt("gels") * 3 + x.getInt("requetesLentes") * 2 + x.getInt("mariadb") * 2
                + (x.getBoolean("coupure") ? 5 : 0) + x.getDouble("pausesMs") / 200.0;
    }
}
