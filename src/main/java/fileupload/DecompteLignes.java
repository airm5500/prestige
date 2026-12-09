package fileupload;

/** Support du 08/12 : nombre de lignes de produit annonce a la fin d'un import de commande. */
final class DecompteLignes {

    private DecompteLignes() {
    }

    /**
     * Lignes de produit d'un fichier dont la premiere ligne (en-tete) est sautee ; un fichier vide en compte 0 (avant :
     * « 0/-1 produits mis a jour »).
     */
    static int apresEntete(int lignesLues) {
        return Math.max(0, lignesLues - 1);
    }
}
