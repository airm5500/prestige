package rest;

import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;

/**
 * Lance dans une JVM a petite memoire par {@link EcransScriptsPetiteMemoireTest} : assemble le paquet des scripts des
 * ecrans du dossier donne et ecrit « ok <octets> », ou meurt d'un manque de memoire (code de sortie non nul).
 */
public final class ConstruireScriptsPetiteMemoire {

    private ConstruireScriptsPetiteMemoire() {
    }

    public static void main(String[] args) {
        Path racine = Paths.get(args[0]);
        List<Path> f = EcransScriptsRessource.fichiers(racine);
        EcransScriptsRessource.Lot l = EcransScriptsRessource.construire("/prestige/general/app", racine, f,
                EcransScriptsRessource.signature(f), 0);
        System.out.println("ok " + l.brut.length);
    }
}
