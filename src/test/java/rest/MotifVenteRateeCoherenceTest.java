package rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import commonTasks.dto.VenteRateeDTO;
import commonTasks.dto.VenteRateeFiltres;
import rest.service.impl.VentesRateesServiceImpl;

/**
 * Plan du 20/12, point 3 : motif de vente ratee « Manque dans nos rayons », place juste avant « Autre ».
 *
 * <p>
 * Regles verifiees :
 * <ul>
 * <li>migrations rejouees telles qu'ecrites (V6.9.7 puis V8.9.3, lues dans le depot) : sur une installation neuve, la
 * liste des motifs actifs (ordre de {@code MotifVenteRatee.findActifs} : priorite puis libelle) est celle d'origine
 * avec « Manque dans nos rayons » juste avant « Autre » ;</li>
 * <li>sur des milliers de postes tires au hasard (graine fixe), dont l'ordre des motifs a ete personnalise : seul le
 * nouveau motif s'ajoute (jamais en double, jamais ecrase s'il existait), « Autre » ne passe a 10 que s'il etait encore
 * a 9, aucun autre motif ne bouge, la migration rejouee ne change plus rien ;</li>
 * <li>analyse « Principaux motifs » sur des milliers de registres tires au hasard : chaque motif compte exactement ses
 * demandes et ses quantites, somme des demandes = nombre de demandes, somme des quantites = quantite totale, aucun
 * motif vide ou negatif, libelles accentues et nouveau libelle restitues a l'identique.</li>
 * </ul>
 */
class MotifVenteRateeCoherenceTest {

    private static final Path MIGRATIONS = Paths.get("src", "main", "resources", "db", "migration");
    private static final String CREATION = "V6.9.7__ventes_ratees.sql";
    private static final String AJOUT = "V8.9.3__motif_vente_ratee_manque_rayon.sql";
    private static final String MANQUE = "Manque dans nos rayons";

    /** Une ligne de t_motif_vente_ratee. */
    static final class Motif {
        final String id;
        String libelle;
        int priorite;
        String statut;

        Motif(String id, String libelle, int priorite, String statut) {
            this.id = id;
            this.libelle = libelle;
            this.priorite = priorite;
            this.statut = statut;
        }

        Motif copie() {
            return new Motif(id, libelle, priorite, statut);
        }

        @Override
        public String toString() {
            return id + "|" + libelle + "|" + priorite + "|" + statut;
        }
    }

    private static final Pattern INSERT = Pattern.compile(
            "INSERT\\s+IGNORE\\s+INTO\\s+t_motif_vente_ratee\\s*\\(([^)]*)\\)\\s*VALUES\\s*(.*)",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    /** Un tuple de valeurs : chaines entre apostrophes, NOW(), nombres. */
    private static final Pattern TUPLE = Pattern.compile("\\(((?:'[^']*'|NOW\\(\\)|[^()'])*)\\)");
    private static final Pattern VALEUR = Pattern.compile("\\s*('([^']*)'|[^,]+?)\\s*(,|$)");
    private static final Pattern UPDATE = Pattern.compile(
            "UPDATE\\s+t_motif_vente_ratee\\s+SET\\s+int_PRIORITY\\s*=\\s*(\\d+)(?:\\s*,\\s*dt_UPDATED\\s*=\\s*NOW\\(\\))?"
                    + "\\s+WHERE\\s+lg_MOTIF_ID\\s*=\\s*'([^']*)'\\s+AND\\s+int_PRIORITY\\s*=\\s*(\\d+)\\s*",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL);

    /** Ordres SQL du fichier qui portent sur la table des motifs (commentaires retires). */
    private static List<String> ordres(String fichier) throws IOException {
        String sql = new String(Files.readAllBytes(MIGRATIONS.resolve(fichier)), StandardCharsets.UTF_8);
        sql = sql.replaceAll("(?m)--.*$", "");
        List<String> ordres = new ArrayList<>();
        for (String o : sql.split(";")) {
            String t = o.trim();
            if (t.toLowerCase().contains("t_motif_vente_ratee") && !t.toUpperCase().startsWith("CREATE TABLE")) {
                ordres.add(t);
            }
        }
        return ordres;
    }

    /**
     * Rejoue les ordres d'une migration sur la table en memoire, comme MariaDB : INSERT IGNORE n'ecrase pas une cle
     * existante ; UPDATE ... WHERE id AND priorite ne touche que la ligne qui remplit les deux conditions. Un ordre que
     * ce lecteur ne sait pas rejouer fait echouer le test : il ne peut pas passer en ignorant une partie du fichier.
     */
    static void appliquer(Map<String, Motif> table, List<String> ordres) {
        for (String o : ordres) {
            Matcher ins = INSERT.matcher(o);
            Matcher upd = UPDATE.matcher(o);
            if (ins.matches()) {
                /*
                 * valeurs rangees par NOM de colonne : une liste de colonnes dans un autre ordre reste juste, une
                 * inversion entre colonnes et valeurs se voit
                 */
                List<String> colonnes = new ArrayList<>();
                for (String c : ins.group(1).split(",")) {
                    colonnes.add(c.trim().replace("`", ""));
                }
                Matcher t = TUPLE.matcher(ins.group(2));
                int n = 0;
                while (t.find()) {
                    Map<String, String> v = new LinkedHashMap<>();
                    Matcher val = VALEUR.matcher(t.group(1));
                    int i = 0;
                    while (i < colonnes.size() && val.find()) {
                        v.put(colonnes.get(i++), val.group(2) != null ? val.group(2) : val.group(1).trim());
                    }
                    assertEquals(colonnes.size(), v.size(), "autant de valeurs que de colonnes : " + t.group());
                    n++;
                    table.putIfAbsent(v.get("lg_MOTIF_ID"), new Motif(v.get("lg_MOTIF_ID"), v.get("str_LIBELLE"),
                            Integer.parseInt(v.get("int_PRIORITY")), v.get("str_STATUT")));
                }
                assertTrue(n > 0, "INSERT sans valeurs lisibles : " + o);
            } else if (upd.matches()) {
                Motif m = table.get(upd.group(2));
                if (m != null && m.priorite == Integer.parseInt(upd.group(3))) {
                    m.priorite = Integer.parseInt(upd.group(1));
                }
            } else {
                throw new AssertionError("Ordre non rejouable par le test : " + o);
            }
        }
    }

    /**
     * Ordre de MotifVenteRatee.findActifs : actifs, priorite croissante puis libelle (collation insensible a la casse).
     */
    static List<Motif> actifs(Map<String, Motif> table) {
        return table.values().stream().filter(m -> "enable".equals(m.statut)).sorted(Comparator
                .<Motif> comparingInt(m -> m.priorite).thenComparing(m -> m.libelle, String.CASE_INSENSITIVE_ORDER))
                .collect(Collectors.toList());
    }

    private static Map<String, Motif> copie(Map<String, Motif> table) {
        Map<String, Motif> c = new LinkedHashMap<>();
        table.forEach((k, v) -> c.put(k, v.copie()));
        return c;
    }

    @Test
    @DisplayName("Installation neuve : les 9 motifs d'origine, « Manque dans nos rayons » juste avant « Autre »")
    void installationNeuve() throws IOException {
        Map<String, Motif> table = new LinkedHashMap<>();
        appliquer(table, ordres(CREATION));
        List<String> avant = actifs(table).stream().map(m -> m.libelle).collect(Collectors.toList());
        assertEquals(9, avant.size(), "V6.9.7 pose 9 motifs : " + avant);
        assertEquals("Autre", avant.get(8), "« Autre » ferme la liste d'origine");
        appliquer(table, ordres(AJOUT));
        List<String> apres = actifs(table).stream().map(m -> m.libelle).collect(Collectors.toList());
        List<String> attendu = new ArrayList<>(avant.subList(0, 8));
        attendu.add(MANQUE);
        attendu.add("Autre");
        assertEquals(attendu, apres, "liste des motifs apres V8.9.3");
        Motif m = table.get("MVR_MANQUE_RAYON");
        assertEquals("MVR_MANQUE_RAYON|" + MANQUE + "|9|enable", String.valueOf(m));
        assertEquals(10, table.get("MVR_AUTRE").priorite);
        Map<String, Motif> rejoue = copie(table);
        appliquer(rejoue, ordres(AJOUT));
        assertEquals(String.valueOf(table.values()), String.valueOf(rejoue.values()), "V8.9.3 rejouee : rien ne bouge");
    }

    @Test
    @DisplayName("Postes personnalises (5000 cas, graine fixe) : seul le nouveau motif s'ajoute, rien d'autre ne bouge")
    void postesPersonnalises() throws IOException {
        Random alea = new Random(20261221L);
        List<String> creation = ordres(CREATION);
        List<String> ajout = ordres(AJOUT);
        int justeAvant = 0;
        int autreDeplace = 0;
        int manqueDejaLa = 0;
        for (int cas = 0; cas < 5000; cas++) {
            Map<String, Motif> table = new LinkedHashMap<>();
            appliquer(table, creation);
            /*
             * la moitie des postes garde l'ordre d'origine autour d'« Autre » : priorites des autres motifs hors 9 et
             * 10
             */
            boolean ordreAutourDOrigine = alea.nextBoolean();
            for (Motif m : new ArrayList<>(table.values())) {
                if (alea.nextInt(4) == 0 && !"MVR_AUTRE".equals(m.id)) {
                    m.priorite = ordreAutourDOrigine ? (alea.nextBoolean() ? 1 + alea.nextInt(8) : 11 + alea.nextInt(3))
                            : alea.nextInt(13);
                }
                if (alea.nextInt(10) == 0 && !"MVR_AUTRE".equals(m.id)) {
                    m.statut = "disable";
                }
                if (alea.nextInt(12) == 0) {
                    m.libelle = m.libelle + " (poste)";
                }
            }
            if (!ordreAutourDOrigine && alea.nextInt(3) == 0) {
                table.get("MVR_AUTRE").priorite = alea.nextInt(13); // « Autre » deplace par le poste
            }
            if (!ordreAutourDOrigine && alea.nextInt(8) == 0) {
                table.get("MVR_AUTRE").statut = "disable"; // « Autre » desactive par le poste
            }
            int ajouts = alea.nextInt(3);
            for (int k = 0; k < ajouts; k++) {
                int p = ordreAutourDOrigine ? 1 + alea.nextInt(8) : alea.nextInt(13);
                /* parfois le meme libelle que le nouveau motif sous un autre identifiant (motif local) */
                String libelle = !ordreAutourDOrigine && alea.nextInt(6) == 0 ? MANQUE : "Motif du poste " + k;
                table.put("MVR_POSTE_" + k, new Motif("MVR_POSTE_" + k, libelle, p, "enable"));
            }
            boolean existait = alea.nextInt(8) == 0;
            if (existait) {
                manqueDejaLa++;
                table.put("MVR_MANQUE_RAYON",
                        new Motif("MVR_MANQUE_RAYON", alea.nextBoolean() ? MANQUE : "Absent du rayon", alea.nextInt(13),
                                alea.nextInt(3) == 0 ? "disable" : "enable"));
            }
            Map<String, Motif> avant = copie(table);

            appliquer(table, ajout);

            String contexte = "cas " + cas + " avant " + avant.values() + " apres " + table.values();
            assertEquals(avant.size() + (existait ? 0 : 1), table.size(), "un seul motif ajoute : " + contexte);
            for (Motif a : avant.values()) {
                Motif b = table.get(a.id);
                if ("MVR_AUTRE".equals(a.id)) {
                    int attendue = a.priorite == 9 ? 10 : a.priorite;
                    assertEquals(a.libelle + "|" + attendue + "|" + a.statut,
                            b.libelle + "|" + b.priorite + "|" + b.statut,
                            "« Autre » ne passe a 10 que s'il etait a 9 : " + contexte);
                    if (a.priorite == 9) {
                        autreDeplace++;
                    }
                } else {
                    assertEquals(a.toString(), b.toString(), "motif inchange : " + contexte);
                }
            }
            if (!existait) {
                assertEquals("MVR_MANQUE_RAYON|" + MANQUE + "|9|enable", String.valueOf(table.get("MVR_MANQUE_RAYON")),
                        contexte);
            }
            if (ordreAutourDOrigine && !existait) {
                List<String> ids = actifs(table).stream().map(m -> m.id).collect(Collectors.toList());
                int i = ids.indexOf("MVR_MANQUE_RAYON");
                assertTrue(i >= 0 && i + 1 < ids.size() && "MVR_AUTRE".equals(ids.get(i + 1)),
                        "« Manque dans nos rayons » juste avant « Autre » : " + ids + " " + contexte);
                justeAvant++;
            }
            Map<String, Motif> rejoue = copie(table);
            appliquer(rejoue, ajout);
            assertEquals(String.valueOf(table.values()), String.valueOf(rejoue.values()),
                    "migration rejouee : rien ne bouge, " + contexte);
        }
        assertTrue(justeAvant > 1000 && autreDeplace > 1000 && manqueDejaLa > 300,
                "jeux varies : " + justeAvant + " / " + autreDeplace + " / " + manqueDejaLa);
    }

    /** Le service, avec un registre fourni par le test a la place de la requete en base. */
    static final class ServiceSurRegistre extends VentesRateesServiceImpl {
        private final List<VenteRateeDTO> registre;

        ServiceSurRegistre(List<VenteRateeDTO> registre) {
            this.registre = registre;
        }

        @Override
        public List<VenteRateeDTO> recherche(VenteRateeFiltres f) {
            return registre;
        }
    }

    @Test
    @DisplayName("Analyse « Principaux motifs » (3000 registres, graine fixe) : chaque motif compte ses demandes et quantites")
    void analyseParMotif() {
        List<String> motifs = Arrays.asList("Rupture de stock", "Produit non référencé",
                "Indisponibilité chez le fournisseur", "Délai trop long", "Prix refusé par le client", "Produit arrêté",
                "Ordonnance ou demande incomplète", "Produit non commandé", MANQUE, "Autre", "");
        Random alea = new Random(20261220L);
        int avecManque = 0;
        for (int cas = 0; cas < 3000; cas++) {
            int n = alea.nextInt(41);
            List<VenteRateeDTO> registre = new ArrayList<>();
            Map<String, int[]> attendu = new LinkedHashMap<>();
            int quantiteTotale = 0;
            for (int i = 0; i < n; i++) {
                String motif = motifs.get(alea.nextInt(motifs.size()));
                int qte = 1 + alea.nextInt(9);
                VenteRateeDTO l = new VenteRateeDTO().setId("L" + i).setDesignation("PRODUIT " + alea.nextInt(15))
                        .setFamilleId(alea.nextBoolean() ? "F" + alea.nextInt(15) : null).setQuantite(qte)
                        .setMotif(motif).setCommande(alea.nextInt(3) == 0)
                        .setDate(String.format("%02d/12/2026 %02d:%02d", 15 + alea.nextInt(6), alea.nextInt(24),
                                alea.nextInt(60)))
                        .setUtilisateur("caisse" + alea.nextInt(3));
                l.setConnu(l.getFamilleId() != null);
                registre.add(l);
                int[] a = attendu.computeIfAbsent(motif.isEmpty() ? "(sans motif)" : motif, k -> new int[2]);
                a[0]++;
                a[1] += qte;
                quantiteTotale += qte;
            }
            if (attendu.containsKey(MANQUE)) {
                avecManque++;
            }
            JSONObject analyse = new ServiceSurRegistre(registre).analyse(new VenteRateeFiltres());
            JSONArray parMotif = analyse.getJSONArray("parMotif");
            Map<String, int[]> lu = new LinkedHashMap<>();
            int sommeDemandes = 0;
            int sommeQuantites = 0;
            for (int i = 0; i < parMotif.length(); i++) {
                JSONObject m = parMotif.getJSONObject(i);
                assertTrue(m.getInt("demandes") > 0 && m.getInt("quantite") >= m.getInt("demandes"),
                        "jamais vide ni negatif : " + m);
                assertTrue(
                        lu.put(m.getString("libelle"),
                                new int[] { m.getInt("demandes"), m.getInt("quantite") }) == null,
                        "un motif une seule fois : " + m);
                sommeDemandes += m.getInt("demandes");
                sommeQuantites += m.getInt("quantite");
            }
            String contexte = "cas " + cas;
            assertEquals(attendu.keySet().toString(), lu.keySet().toString(),
                    "libelles, dans l'ordre d'apparition : " + contexte);
            attendu.forEach((k, v) -> assertEquals(v[0] + "/" + v[1], lu.get(k)[0] + "/" + lu.get(k)[1],
                    "demandes/quantite de « " + k + " » : " + contexte));
            JSONObject ind = analyse.getJSONObject("indicateurs");
            assertEquals(n, sommeDemandes, "somme des demandes = nombre de lignes : " + contexte);
            assertEquals(ind.getInt("nbDemandes"), sommeDemandes, contexte);
            assertEquals(quantiteTotale, sommeQuantites, contexte);
            assertEquals(ind.getInt("quantiteTotale"), sommeQuantites, contexte);
        }
        assertTrue(avecManque > 2000, "le nouveau motif figure dans la plupart des registres : " + avecManque);
    }
}
