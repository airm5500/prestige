package bll.commandeManagement;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Collections;
import java.util.Random;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Export CSV de l'etat de controle des achats (support d'appaul du 07/12) : le nom du fichier vient du numero de BL,
 * qui peut contenir « / » (« GNA/123456 »).
 *
 * <p>
 * Regles, sur des milliers de numeros tires au hasard (graine fixe) : aucun caractere interdit dans un nom de fichier
 * Windows ; meme longueur ; tout autre caractere garde a sa place ; nettoyer deux fois ne change rien ; le fichier
 * s'ecrit dans le dossier d'export, et nulle part ailleurs.
 */
class NomFichierExportCsvTest {

    private static final long GRAINE = 20261207L;
    private static final String INTERDITS = "\\/:*?\"<>|";
    private static final String PERMIS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_. éèàçÉ()#&+,;='";

    private static String auHasard(Random r) {
        int n = 1 + r.nextInt(24);
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < n; i++) {
            int t = r.nextInt(10);
            b.append(t < 2 ? INTERDITS.charAt(r.nextInt(INTERDITS.length()))
                    : t == 2 ? (char) r.nextInt(32) : PERMIS.charAt(r.nextInt(PERMIS.length())));
        }
        return b.toString();
    }

    @Test
    void unNumeroDeBlDonneUnNomDeFichierValide() {
        Random r = new Random(GRAINE);
        for (int i = 0; i < 20000; i++) {
            String numero = i % 5 == 0 ? "GNA/" + r.nextInt(1_000_000) : auHasard(r);
            String nom = orderManagement.nomDeFichier(numero);
            assertEquals(numero.length(), nom.length(), "cas " + i);
            for (int k = 0; k < nom.length(); k++) {
                char avant = numero.charAt(k), apres = nom.charAt(k);
                boolean interdit = avant < 32 || INTERDITS.indexOf(avant) >= 0;
                assertEquals(interdit ? '_' : avant, apres, "cas " + i + ", position " + k + " : " + numero);
            }
            assertEquals(nom, orderManagement.nomDeFichier(nom), "cas " + i + " : deux nettoyages");
        }
        assertEquals("", orderManagement.nomDeFichier(null));
        assertEquals("GNA_641734", orderManagement.nomDeFichier("GNA/641734"));
        assertEquals("ABJ_641734", orderManagement.nomDeFichier("ABJ\\641734"));
        assertEquals("BL 2026-12-07", orderManagement.nomDeFichier("BL 2026-12-07"));
    }

    @Test
    void leFichierSEcritDansLeDossierDExport(@TempDir Path dossier) throws Exception {
        Random r = new Random(GRAINE + 1);
        for (int i = 0; i < 300; i++) {
            String numero = i % 3 == 0 ? "GNA/" + r.nextInt(1_000_000) : auHasard(r);
            String nom = "LIVRAISON_" + orderManagement.nomDeFichier(numero) + ".csv";
            File f = dossier.resolve(nom).toFile();
            assertEquals(dossier.toFile().getCanonicalFile(), f.getCanonicalFile().getParentFile(), "cas " + i);
            Files.write(f.toPath(), Collections.singletonList("123;ligne;1000;" + i), StandardCharsets.UTF_8);
            assertTrue(f.isFile(), "cas " + i + " : " + nom);
            Files.delete(f.toPath());
        }
    }
}
