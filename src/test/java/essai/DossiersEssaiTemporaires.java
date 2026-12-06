package essai;

import java.io.IOException;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.extension.AnnotatedElementContext;
import org.junit.jupiter.api.extension.ExtensionContext;
import org.junit.jupiter.api.io.TempDirFactory;

/**
 * Dossiers @TempDir des tests (declare par junit.jupiter.tempdir.factory.default).
 *
 * <p>
 * Retour du 06/12 : sur un poste Windows, la construction s'arretait sur « Failed to delete temp directory ... The
 * following paths could not be deleted : &lt;root&gt;, src » (ConfigurationWhatsAppWebTest). Un autre programme
 * (antivirus, indexation) tenait un instant un fichier que le test venait d'ecrire ; JUnit ne tente la suppression
 * qu'une fois. Les dossiers sont crees comme avant (dossier temporaire du systeme, prefixe junit) et notes ici ;
 * {@link NettoyageDossiersEssai} les supprime a la fin du test en reprenant tant qu'un fichier est tenu, avant le
 * nettoyage de JUnit, qui ne trouve plus rien a faire.
 * </p>
 */
public final class DossiersEssaiTemporaires implements TempDirFactory {

    /** Delai accorde a un programme qui tient un fichier du dossier. */
    static final long DELAI_MS = 10_000;

    private static final Map<String, List<Path>> CREES = new ConcurrentHashMap<>();

    @Override
    public Path createTempDirectory(AnnotatedElementContext elementContext, ExtensionContext extensionContext)
            throws IOException {
        Path d = Files.createTempDirectory("junit");
        CREES.computeIfAbsent(extensionContext.getUniqueId(), k -> new CopyOnWriteArrayList<>()).add(d);
        return d;
    }

    /** Supprime les dossiers crees pour ce contexte (methode ou classe). */
    static void supprimer(ExtensionContext contexte) {
        List<Path> dossiers = CREES.remove(contexte.getUniqueId());
        if (dossiers != null) {
            for (Path d : dossiers) {
                supprimerAvecReprise(d, DELAI_MS);
            }
        }
    }

    /**
     * Supprime le dossier et son contenu ; un fichier tenu par un autre programme est repris toutes les 100 ms jusqu'au
     * delai. Rend vrai si le dossier n'existe plus. Au-dela du delai, le nettoyage de JUnit signale l'echec comme
     * avant.
     */
    static boolean supprimerAvecReprise(Path dossier, long delaiMs) {
        long fin = System.currentTimeMillis() + delaiMs;
        while (true) {
            if (supprimerUneFois(dossier)) {
                return true;
            }
            if (System.currentTimeMillis() >= fin) {
                return false;
            }
            try {
                Thread.sleep(100);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
    }

    private static boolean supprimerUneFois(Path dossier) {
        if (Files.notExists(dossier)) {
            return true;
        }
        List<IOException> echecs = new ArrayList<>();
        try {
            Files.walkFileTree(dossier, new SimpleFileVisitor<Path>() {
                @Override
                public FileVisitResult visitFile(Path f, BasicFileAttributes a) {
                    effacer(f, echecs);
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult visitFileFailed(Path f, IOException e) {
                    if (!(e instanceof NoSuchFileException)) {
                        echecs.add(e);
                    }
                    return FileVisitResult.CONTINUE;
                }

                @Override
                public FileVisitResult postVisitDirectory(Path d, IOException e) {
                    effacer(d, echecs);
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (IOException e) {
            echecs.add(e);
        }
        return echecs.isEmpty() && Files.notExists(dossier);
    }

    private static void effacer(Path p, List<IOException> echecs) {
        try {
            p.toFile().setWritable(true);
            Files.deleteIfExists(p);
        } catch (IOException e) {
            echecs.add(e);
        }
    }
}
