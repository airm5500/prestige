package commonTasks.dto;

/** Suite du plan du 27/12, point 6 : un produit d'un constat de livraison (etat rp_constat_livraison). */
public class LigneConstatDTO {

    private final Integer rang;
    private final String cip;
    private final String nom;
    private final Integer quantite;
    private final String motif;

    public LigneConstatDTO(int rang, String cip, String nom, int quantite, String motif) {
        this.rang = rang;
        this.cip = cip;
        this.nom = nom;
        this.quantite = quantite;
        this.motif = motif;
    }

    public Integer getRang() {
        return rang;
    }

    public String getCip() {
        return cip;
    }

    public String getNom() {
        return nom;
    }

    public Integer getQuantite() {
        return quantite;
    }

    public String getMotif() {
        return motif;
    }
}
