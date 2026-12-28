package fileupload;

import java.util.regex.Pattern;

/**
 * Plan du 21/12, point 4 (decision de l'officine du 22/12) : Tedis envoie ses avoirs (« BLV_AV-2634489176-GNA.csv »)
 * dans le meme modele que ses BL. Importes comme un BL, ils ajouteraient au stock des produits rendus : ils sont
 * refuses. Site reconstruit du 27/12 : le numero est ecrit « 26000021-AV-GNA » ; les deux formes sont reconnues.
 */
final class AvoirTedis {

    private static final Pattern NUMERO_AVOIR = Pattern.compile("(^|[^A-Z0-9])AV-\\d|\\d-AV-[A-Z]",
            Pattern.CASE_INSENSITIVE);

    static final String MESSAGE = "Ce fichier est un avoir Tedis (AV), pas un bon de livraison."
            + " Il n'a pas été importé : il aurait ajouté au stock des produits rendus au grossiste.";

    private AvoirTedis() {
    }

    /** Vrai si le nom du fichier porte un numero d'avoir ; le chemin eventuel envoye par le navigateur est ignore. */
    static boolean estAvoir(String nomFichier) {
        if (nomFichier == null) {
            return false;
        }
        String nom = nomFichier.substring(Math.max(nomFichier.lastIndexOf('/'), nomFichier.lastIndexOf('\\')) + 1);
        return NUMERO_AVOIR.matcher(nom).find();
    }
}
