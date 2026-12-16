package fileupload;

/**
 * Demande du 16/12 (suivi, point 2) : retrait d'une association de la reconciliation sur sa ligne de commande. L'
 * association a ajoute a la ligne {@code quantite}, {@code ug} et {@code montant} (regles de {@link CumulLigneImport})
 * ; « Defaire » les retire exactement. La ligne est supprimee si l'association l'avait creee et qu'elle revient a zero.
 * Le prix d'achat d'avant est remis si la ligne n'a pas change depuis l'association ; sinon il reste (il ne depend que
 * de la premiere ligne payee). Refus (null) si le retrait rendrait la ligne negative (modifiee depuis).
 */
public final class DefaireAssociation {

    private final boolean supprimer;
    private final int quantite;
    private final int ug;
    private final int montant;
    private final int prixAchat;

    private DefaireAssociation(boolean supprimer, int quantite, int ug, int montant, int prixAchat) {
        this.supprimer = supprimer;
        this.quantite = quantite;
        this.ug = ug;
        this.montant = montant;
        this.prixAchat = prixAchat;
    }

    /**
     * @param quantiteActuelle
     *            quantite de la ligne de commande maintenant (relue sous verrou)
     * @param quantiteApres
     *            quantite de la ligne juste apres l'association
     *
     * @return le nouvel etat de la ligne, ou null (refus : la ligne a ete diminuee depuis)
     */
    public static DefaireAssociation calculer(int quantiteActuelle, int ugActuelle, int montantActuel,
            int prixAchatActuel, int quantiteAjoutee, int ugAjoutee, int montantAjoute, boolean ligneCreee,
            int quantiteApres, int prixAchatAvant) {
        int q = quantiteActuelle - quantiteAjoutee;
        int u = ugActuelle - ugAjoutee;
        int m = montantActuel - montantAjoute;
        if (q < 0 || u < 0 || m < 0) {
            return null;
        }
        if (ligneCreee && q == 0 && u == 0) {
            return new DefaireAssociation(true, 0, 0, 0, 0);
        }
        boolean inchangee = quantiteActuelle == quantiteApres;
        int pa = inchangee && !ligneCreee ? prixAchatAvant : prixAchatActuel;
        return new DefaireAssociation(false, q, u, m, pa);
    }

    public boolean isSupprimer() {
        return supprimer;
    }

    public int getQuantite() {
        return quantite;
    }

    public int getUg() {
        return ug;
    }

    public int getMontant() {
        return montant;
    }

    public int getPrixAchat() {
        return prixAchat;
    }
}
