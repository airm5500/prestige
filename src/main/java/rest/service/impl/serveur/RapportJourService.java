package rest.service.impl.serveur;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.lang.management.ManagementFactory;
import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Etape D du plan des sondes (16/12) : rapport du jour de ce Payara ({@link RapportJour}), fait a partir de ses
 * journaux locaux et, quand MariaDB tourne sur cette machine, de son journal des requetes lentes. Chaque nuit (00:20,
 * {@link job.GardeMachine}) le rapport de la veille est garde dans {@code logs/rapport-jour-AAAA-MM-JJ.json}
 * ({@link JournalJour#JOURS_GARDES} jours) : il survit a la rotation de gc.log. Le jour en cours est calcule a la
 * demande.
 */
@Stateless
@TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
public class RapportJourService {

    private static final Logger LOG = Logger.getLogger(RapportJourService.class.getName());
    public static final String PREFIXE = "rapport-jour";
    public static final int JOURS_MAX_PERIODE = 31;
    /** Lecture du journal de MariaDB bornee (journal jamais tourne : on ne lit que sa fin). */
    static final long MARIADB_MAX_OCTETS = 256L * 1024 * 1024;

    @EJB
    private ServeurVieService vie;

    public static Path fichierRapport(Path dossier, LocalDate jour) {
        return dossier.resolve(PREFIXE + "-" + jour + ".json");
    }

    /** Rapport d'un jour : garde s'il existe (jour passe), sinon calcule (et garde si le jour est fini). */
    public JSONObject rapport(LocalDate jour) {
        Path dossier = JournalJour.dossier();
        LocalDate aujourdhui = LocalDate.now();
        Path f = fichierRapport(dossier, jour);
        if (jour.isBefore(aujourdhui) && Files.isRegularFile(f)) {
            try {
                return new JSONObject(new String(Files.readAllBytes(f), StandardCharsets.UTF_8)).put("garde", true);
            } catch (IOException | RuntimeException e) {
                LOG.log(Level.FINE, "rapport garde illisible", e);
            }
        }
        JSONObject r = calculer(dossier, jour);
        if (jour.isBefore(aujourdhui)) {
            garder(dossier, jour, r);
        }
        return r.put("garde", false);
    }

    /** Produit et garde le rapport d'un jour fini (tache de nuit). */
    public JSONObject produireEtGarder(LocalDate jour) {
        Path dossier = JournalJour.dossier();
        JSONObject r = calculer(dossier, jour);
        garder(dossier, jour, r);
        JournalJour.purger(dossier, PREFIXE, LocalDate.now(), JournalJour.JOURS_GARDES);
        return r;
    }

    static void garder(Path dossier, LocalDate jour, JSONObject r) {
        /*
         * un fichier temporaire par producteur (retour de Codex du 16/12 : la tache de nuit et une consultation
         * partageaient le meme .tmp) ; remplacement atomique quand le systeme le permet
         */
        Path tmp = null;
        try {
            Files.createDirectories(dossier);
            tmp = Files.createTempFile(dossier, PREFIXE + "-" + jour + "-", ".tmp");
            Files.write(tmp, r.toString().getBytes(StandardCharsets.UTF_8), StandardOpenOption.TRUNCATE_EXISTING);
            try {
                Files.move(tmp, fichierRapport(dossier, jour), java.nio.file.StandardCopyOption.REPLACE_EXISTING,
                        java.nio.file.StandardCopyOption.ATOMIC_MOVE);
            } catch (java.nio.file.AtomicMoveNotSupportedException e) {
                Files.move(tmp, fichierRapport(dossier, jour), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException | RuntimeException e) {
            LOG.log(Level.INFO, "rapport du jour non garde : {0}", e.getClass().getSimpleName());
        } finally {
            if (tmp != null) {
                try {
                    Files.deleteIfExists(tmp);
                } catch (IOException e) {
                    /* deja deplace ou retenu : ignore */
                }
            }
        }
    }

    JSONObject calculer(Path dossier, LocalDate jour) {
        RapportJour.Sources s = sources(dossier, jour);
        mariadb(s, jour);
        return RapportJour.construire(jour, s, LocalDateTime.now());
    }

    /** Sources locales (sans MariaDB) d'un jour. */
    static RapportJour.Sources sources(Path dossier, LocalDate jour) {
        RapportJour.Sources s = new RapportJour.Sources();
        s.machine = job.PosteLocal.nomMachine();
        s.domaine = SondeGelsJournal.domaine();
        s.sonde = JournalJour.lire(dossier, "sonde-gels", jour);
        s.plafondSonde = !s.sonde.isEmpty() && JournalJour.plafondAtteint(dossier, "sonde-gels", jour);
        s.requetesLentes = JournalJour.lire(dossier, RequetesLentesJournal.PREFIXE, jour);
        s.plafondRequetes = JournalJour.plafondAtteint(dossier, RequetesLentesJournal.PREFIXE, jour);
        s.garde = JournalJour.lire(dossier, GardeJournal.PREFIXE, jour);
        /* du plus ancien au plus recent : la derniere adresse lue est la derniere vue (19/12, Codex B.1) */
        for (int i = 7; i >= 1; i--) {
            for (String l : JournalJour.lire(dossier, "sonde-gels", jour.minusDays(i))) {
                try {
                    JSONObject o = new JSONObject(l);
                    String p = o.optString("poste", "");
                    if (!p.isEmpty()) {
                        s.postesConnus.add(p);
                        /* source historique : un homonyme d'une autre source ne masque pas l'absence (Codex B.4) */
                        ("auto".equals(o.optString("posteSource")) ? s.postesConnusAuto : s.postesConnusSaisis).add(p);
                    }
                    /* adresse la plus recente d'un « auto- » : identifiant renouvele (19/12) */
                    String a = RapportJour.adresseRegroupable(o.optString("adresse", ""));
                    if ("auto".equals(o.optString("posteSource")) && !a.isEmpty()) {
                        s.adressesConnues.put(p, a);
                    }
                } catch (RuntimeException e) {
                    /* ligne illisible */
                }
            }
        }
        pauses(s, dossier, jour, ManagementFactory.getRuntimeMXBean().getInputArguments());
        return s;
    }

    /** Fichier du journal du ramasse-miettes : option -Xlog:gc*:file=..., sinon logs/gc.log. */
    static Path journalGc(Path dossier, List<String> options) {
        for (String o : options) {
            /*
             * chemin entre guillemets, ou avec sa lettre de lecteur (retour de Codex du 16/12 : « D:/... » donnait « D
             * »)
             */
            java.util.regex.Matcher m = java.util.regex.Pattern
                    .compile("^-Xlog:gc[^:]*:(?:file=)?(?:\"([^\"]+)\"|((?:[A-Za-z]:)?[^:\"]+))").matcher(o);
            if (o.startsWith("-Xlog:gc") && m.find()) {
                return Paths.get(m.group(1) != null ? m.group(1) : m.group(2)).toAbsolutePath();
            }
        }
        return dossier.resolve("gc.log");
    }

    static void pauses(RapportJour.Sources s, Path dossier, LocalDate jour, List<String> options) {
        Path gc = journalGc(dossier, options);
        Path parent = gc.getParent();
        String nom = gc.getFileName().toString();
        List<Path> fichiers = new ArrayList<>();
        if (parent != null && Files.isDirectory(parent)) {
            try (DirectoryStream<Path> ds = Files.newDirectoryStream(parent, nom + "*")) {
                for (Path p : ds) {
                    /* fichier tourne avant ce jour : rien a y lire */
                    if (Files.getLastModifiedTime(p).toInstant()
                            .isAfter(jour.atStartOfDay(ZoneId.systemDefault()).toInstant())) {
                        fichiers.add(p);
                    }
                }
            } catch (IOException | RuntimeException e) {
                s.gcAbsent = "journal du ramasse-miettes illisible";
                return;
            }
        }
        if (fichiers.isEmpty()) {
            s.gcAbsent = "aucun journal du ramasse-miettes pour ce jour (réglage « Journal du ramasse-miettes »)";
            return;
        }
        ZoneId zone = ZoneId.systemDefault();
        for (Path p : fichiers) {
            try (BufferedReader r = Files.newBufferedReader(p, StandardCharsets.ISO_8859_1)) {
                for (String l = r.readLine(); l != null; l = r.readLine()) {
                    if (l.contains(" Pause ")) {
                        RapportJour.Pause x = RapportJour.pause(l, zone);
                        if (x != null && x.quand.toLocalDate().equals(jour)) {
                            s.pauses.add(x);
                        }
                    }
                }
            } catch (IOException | RuntimeException e) {
                LOG.log(Level.FINE, "gc.log", e);
            }
        }
    }

    /** Journal des requetes lentes de MariaDB, si elle tourne sur cette machine et qu'il est actif. */
    void mariadb(RapportJour.Sources s, LocalDate jour) {
        Map<String, String> v;
        try {
            v = vie == null ? null : vie.variablesMariadb();
        } catch (RuntimeException e) {
            v = null;
        }
        if (v == null || v.isEmpty()) {
            s.mariadbAbsent = "MariaDB injoignable : réglages non lus";
            return;
        }
        if (!CalculReglages.baseLocale(job.PosteLocal.nomMachine())) {
            s.mariadbAbsent = "MariaDB tourne sur une autre machine : son journal est dans le rapport du serveur";
            return;
        }
        String actif = String.valueOf(v.get("slow_query_log")).trim();
        if (!"ON".equalsIgnoreCase(actif) && !"1".equals(actif)) {
            s.mariadbAbsent = "journal des requêtes lentes de MariaDB désactivé (réglage « Journal des requêtes lentes »)";
            return;
        }
        Path f = fichierMariadb(v.get("slow_query_log_file"), v.get("datadir"));
        if (f == null || !Files.isRegularFile(f)) {
            s.mariadbAbsent = "journal des requêtes lentes de MariaDB introuvable";
            return;
        }
        try {
            s.mariadb = RapportJour.lireJournalMariadb(() -> lignes(f), jour, ZoneId.systemDefault());
        } catch (UncheckedIo e) {
            s.mariadbAbsent = "journal des requêtes lentes de MariaDB illisible (droits du dossier de MariaDB)";
        } catch (RuntimeException e) {
            s.mariadbAbsent = "journal des requêtes lentes de MariaDB illisible";
        }
    }

    static Path fichierMariadb(String fichier, String datadir) {
        if (fichier == null || fichier.trim().isEmpty() || "null".equals(fichier)) {
            return null;
        }
        Path p = Paths.get(fichier.trim());
        if (!p.isAbsolute() && datadir != null && !datadir.trim().isEmpty()) {
            p = Paths.get(datadir.trim()).resolve(p);
        }
        return p;
    }

    private static final class UncheckedIo extends RuntimeException {
        private static final long serialVersionUID = 1L;

        UncheckedIo(IOException e) {
            super(e);
        }
    }

    /** Lignes de la fin du fichier (au plus MARIADB_MAX_OCTETS), lues a la volee. */
    static Iterator<String> lignes(Path f) {
        try {
            long taille = Files.size(f);
            InputStream in = Files.newInputStream(f);
            long saut = Math.max(0, taille - MARIADB_MAX_OCTETS);
            while (saut > 0) {
                long n = in.skip(saut);
                if (n <= 0) {
                    break;
                }
                saut -= n;
            }
            BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return new Iterator<String>() {
                String suivante = lire();

                private String lire() {
                    try {
                        String l = r.readLine();
                        if (l == null) {
                            r.close();
                        }
                        return l;
                    } catch (IOException e) {
                        try {
                            r.close();
                        } catch (IOException x) {
                            /* deja ferme */
                        }
                        throw new UncheckedIo(e);
                    }
                }

                @Override
                public boolean hasNext() {
                    return suivante != null;
                }

                @Override
                public String next() {
                    if (suivante == null) {
                        throw new NoSuchElementException();
                    }
                    String l = suivante;
                    suivante = lire();
                    return l;
                }
            };
        } catch (IOException e) {
            throw new UncheckedIo(e);
        }
    }

    /** Resume d'une periode : une ligne par jour et par poste, et les totaux de chaque jour. */
    public JSONObject periode(LocalDate du, LocalDate au) {
        JSONArray jours = new JSONArray(), lignes = new JSONArray();
        for (LocalDate j = du; !j.isAfter(au); j = j.plusDays(1)) {
            JSONObject r = rapport(j);
            jours.put(new JSONObject().put("jour", j.toString()).put("totaux", r.optJSONObject("totaux"))
                    .put("postesSansReleve", r.optJSONArray("postesSansReleve")).put("garde", r.optBoolean("garde")));
            JSONArray p = r.optJSONArray("postes");
            for (int i = 0; p != null && i < p.length(); i++) {
                lignes.put(p.getJSONObject(i).put("jour", j.toString()));
            }
        }
        return new JSONObject().put("du", du.toString()).put("au", au.toString()).put("jours", jours)
                .put("postes", lignes).put("machine", job.PosteLocal.nomMachine())
                .put("domaine", SondeGelsJournal.domaine());
    }
}
