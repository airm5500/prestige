package util;

import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * J28-7 (journaux du 28/11, capitale) : le journal du serveur était rempli de lignes sans valeur.
 * <ul>
 * <li>« Ignoring unrecognized query hint [eclipselink.*] » (5 512 lignes) : le fournisseur JPA est Hibernate, les
 * indications EclipseLink sont ignorées et chaque requête le signale ;</li>
 * <li>des dates imprimées sur la sortie standard (1 128 lignes) par {@code toolkits.utils.date.getDate(jour, heure)},
 * remplacé par {@link JourHeure#date(String, String)} qui rend la même date sans rien imprimer.</li>
 * </ul>
 */
public class JournalSansBruitTest {

    private static final Path SOURCES = Paths.get("src", "main");
    private static final Pattern INDICE_ECLIPSELINK = Pattern.compile("setHint\\(\\s*\"eclipselink\\.");
    /** getDate(jour, heure) de la boîte à outils : deux arguments, imprime trois lignes à chaque appel. */
    private static final Pattern DATE_IMPRIMEE = Pattern.compile("(?<![\\w.])date\\.getDate\\(\\s*[^)\\s]");

    private static List<String> occurrences(Pattern p) throws IOException {
        List<String> trouves = new ArrayList<>();
        try (Stream<Path> fichiers = Files.walk(SOURCES)) {
            for (Path f : (Iterable<Path>) fichiers
                    .filter(x -> x.toString().endsWith(".java") || x.toString().endsWith(".jsp"))::iterator) {
                List<String> lignes = Files.readAllLines(f, StandardCharsets.ISO_8859_1);
                for (int i = 0; i < lignes.size(); i++) {
                    String l = lignes.get(i).trim();
                    if (!l.startsWith("//") && !l.startsWith("*") && p.matcher(l).find()) {
                        trouves.add(SOURCES.relativize(f) + ":" + (i + 1));
                    }
                }
            }
        }
        return trouves;
    }

    @Test
    public void aucuneIndicationEclipseLinkSousHibernate() throws IOException {
        List<String> t = occurrences(INDICE_ECLIPSELINK);
        assertTrue(t.isEmpty(), "indications EclipseLink ignorées par Hibernate, chacune journalisée : " + t);
    }

    @Test
    public void aucuneDateImprimeeParLaBoiteAOutils() throws IOException {
        List<String> t = occurrences(DATE_IMPRIMEE);
        assertTrue(t.isEmpty(), "toolkits date.getDate(jour, heure) imprime sur la sortie standard : " + t);
    }
}
