package fileupload;

import java.io.IOException;
import java.util.List;

/**
 * Acces public au lecteur de tableaux des fichiers grossiste, pour l'import de la reprise de l'historique (29/12) :
 * memes jeux de caracteres, memes limites. Un nombre decimal d'Excel est rendu avec une virgule, une case en erreur
 * avec « #ERREUR » (jamais prise pour une case vide).
 */
public final class LignesFichier {

    private LignesFichier() {
    }

    public static boolean estExcel(byte[] contenu) {
        return LecteurTableau.estExcel(contenu);
    }

    public static List<List<String>> excel(byte[] contenu) throws IOException {
        return LecteurTableau.excel(contenu, ',', "#ERREUR");
    }

    public static List<List<String>> csv(byte[] contenu, char separateur) throws IOException {
        return LecteurTableau.lire(contenu, separateur, ',');
    }
}
