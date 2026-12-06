package essai;

import org.junit.jupiter.api.extension.AfterAllCallback;
import org.junit.jupiter.api.extension.AfterEachCallback;
import org.junit.jupiter.api.extension.ExtensionContext;

/**
 * Supprime, avec reprise, les dossiers @TempDir du test qui se termine (voir {@link DossiersEssaiTemporaires}).
 * Enregistre pour tous les tests (META-INF/services, junit.jupiter.extensions.autodetection.enabled) ; ces rappels
 * passent avant le nettoyage des dossiers par JUnit.
 */
public final class NettoyageDossiersEssai implements AfterEachCallback, AfterAllCallback {

    @Override
    public void afterEach(ExtensionContext context) {
        DossiersEssaiTemporaires.supprimer(context);
    }

    @Override
    public void afterAll(ExtensionContext context) {
        DossiersEssaiTemporaires.supprimer(context);
    }
}
