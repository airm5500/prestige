package commonTasks.dto;

/** Suite du plan du 27/12, point 2 : un produit de la facture de vente (etat rp_facture_vente_2). */
public class LigneFactureVenteDTO {

    private final String code;
    private final String designation;
    private final Integer quantite;
    private final Integer prixUnitaire;
    private final Integer tauxTva;
    private final Integer montantHt;
    private final Integer montantTtc;

    public LigneFactureVenteDTO(String code, String designation, Integer quantite, Integer prixUnitaire,
            Integer tauxTva, Integer montantHt, Integer montantTtc) {
        this.code = code;
        this.designation = designation;
        this.quantite = quantite;
        this.prixUnitaire = prixUnitaire;
        this.tauxTva = tauxTva;
        this.montantHt = montantHt;
        this.montantTtc = montantTtc;
    }

    public String getCode() {
        return code;
    }

    public String getDesignation() {
        return designation;
    }

    public Integer getQuantite() {
        return quantite;
    }

    public Integer getPrixUnitaire() {
        return prixUnitaire;
    }

    public Integer getTauxTva() {
        return tauxTva;
    }

    public Integer getMontantHt() {
        return montantHt;
    }

    public Integer getMontantTtc() {
        return montantTtc;
    }
}
